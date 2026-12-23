/** The eye that goes with whoever walks, and the views it is given of what matters. It knows the ground and nothing of the page, so it can be tried without one. */
import type { Vec3 } from '../splat/cloud.js';
import type { Camera } from '../splat/renderer.js';
import { cellAt, heightAt } from '../src/ground.js';
import type { Id, Place, Site } from '../src/types.js';

export const ROUND = Math.PI * 2;
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** How much of the way to go in this many seconds, to have gone two thirds of it in `s`. */
export const toward = (dt: number, s: number): number => 1 - Math.exp(-dt / s);
export const smooth = (k: number): number => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
/** The short way round from one bearing to another. */
export const off = (to: number, from: number): number => { const d = (to - from) % ROUND; return d > Math.PI ? d - ROUND : d < -Math.PI ? d + ROUND : d; };
/** Which way a camera looks, 0 north, and how far up. */
const bearings = (c: Camera): readonly [number, number] => { const x = c.at[0] - c.eye[0], y = c.at[1] - c.eye[1], z = c.at[2] - c.eye[2]; return [Math.atan2(x, -z), Math.atan2(y, Math.hypot(x, z))]; };
const across = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/** Big enough to walk round, and to stop the eye. */
export const bulky = (w: Site): boolean => Math.max(w.size[0], w.size[2]) > 3200;

/** How near the eye may come to the middle of whoever it follows on its way past them, metres. */
const BERTH = 1.7;
/** Along the way from one point to another, but round whoever stands in it and not through them. */
export function round(a: Vec3, b: Vec3, k: number, feet: Vec3): Vec3 {
  const p = across(a, b, k), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz); if (l < 0.01) return p;
  const u = clamp(((feet[0] - a[0]) * dx + (feet[2] - a[2]) * dz) / (l * l), 0, 1), side = ((feet[0] - a[0]) * dz - (feet[2] - a[2]) * dx) / l, near = across(a, b, u);
  if (u <= 0.02 || u >= 0.98 || Math.abs(side) >= BERTH || near[1] > feet[1] + 2.8 || near[1] < feet[1] - 1) return p;
  // It has swung out all the way where it is nearest them, and not at all at either end.
  const out = (BERTH - Math.abs(side)) * (side > 0 ? -1 : 1) * smooth(k < u ? k / u : (1 - k) / (1 - u));
  return [p[0] + (dz / l) * out, p[1], p[2] - (dx / l) * out];
}

/** What the eye may not go into: how high the ground is, and how high whatever is built there. Metres. */
export interface Solid { floor(x: number, z: number, from: number): number; wall(x: number, z: number): number; readonly sea: number }
/** The ground of a place, for the eye. `stands`: whether a thing is still where it was laid out. `beyond`: how high the land lies past the edge. Decks well overhead are looked under. */
export function solidOf(place: Place, sea: number, stands: (id: Id) => boolean, beyond: (x: number, z: number) => number | null = () => null): Solid {
  const g = place.ground, half = (g.n * g.cell) / 2000 - 0.3, to = (v: number): number => clamp(v, -half, half) * 1000, never = (): boolean => false;
  return {
    sea,
    floor(x, z, from) { const past = Math.abs(x) > half || Math.abs(z) > half ? beyond(x, z) : null; if (past !== null) return past; const px = to(x), pz = to(z), c = cellAt(g, px, pz), deck = (g.y[c] ?? 0) / 1000; return g.kind[c] === 3 && deck <= from + 0.7 ? Math.max(deck, heightAt(g, px, pz, never) / 1000) : heightAt(g, px, pz, never) / 1000; },
    wall(x, z) { const c = cellAt(g, to(x), to(z)), w = g.kind[c] === 2 ? place.sites[g.owner[c] ?? -1] : undefined; return w && bulky(w) && stands(w.id) ? (w.at[1] + w.size[1]) / 1000 : -Infinity; },
  };
}

/** How far the ground or a wall stands up into the straight line between two points, metres: 0 or less when nothing is in the way. */
export function between(land: Solid, a: Vec3, b: Vec3, from: number): number {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.ceil(l / 0.4)); let most = -Infinity;
  for (let i = 1; i < n; i++) { const p = across(a, b, i / n); most = Math.max(most, land.floor(p[0], p[2], from) - p[1], land.wall(p[0], p[2]) - p[1]); }
  return most;
}

/** Where the feet of whoever is followed are, which way they go, and how the picture is to be cut. */
export interface Followed {
  readonly feet: Vec3; readonly up: number; /** Which way they are going. */ readonly going: number | null; readonly pace: number; readonly indoors: boolean; readonly aside: number;
  /** Where the feet are to be: 0 the middle of the picture, 1 its foot. */ readonly low: number; readonly fov: number; readonly dt: number; readonly now: number;
}
/**
 * The eye that follows. It never goes into the ground or through a wall: what is in its way draws it in at once, and it goes back out slowly. It does not bob,
 * roll or hurry. It comes round behind whoever walks, but only when it has been left alone a while.
 */
export class Eye {
  /** Radians: the way it looks, 0 north, and how far down. */
  yaw = 0; pitch = 0.22;
  /** Where the feet of whoever is followed are to stand on the picture: 0 its middle, 1 its foot. */
  private low = 0.55;
  /** Metres back, as chosen by hand. */
  far = 5.4;
  /** When it was last turned by hand. */
  touched = -1e9;
  private pivot: Vec3 | null = null; private arm = 5.4; private lift = 0; private aside = 0;
  /** What it has been given to look at for a while. `from` is the picture it set out from, and `gone` how much of the way it has gone since, of `span` seconds. */
  private view: Camera | null = null; private from: Camera | null = null; private gone = 1; private span = 1; private last: Camera | null = null; private what = '';
  /** Metres between the eye and the one it follows, now. */
  get near(): number { return this.arm; }
  /** 0 while it follows whoever walks, 1 once it is wholly given to something else. */
  get away(): number { return this.view ? this.gone : 0; }
  /** Whether it is on its way from one picture to another. It may come past whoever it follows then, however far off it is to follow them from. */
  get passing(): boolean { return this.from !== null; }
  look(dx: number, dy: number, now: number): void { this.yaw = (this.yaw + dx) % ROUND; this.pitch = clamp(this.pitch + dy, -0.45, 1.25); this.touched = now; }
  zoom(k: number): void { this.far = clamp(this.far * k, 2.2, 15); }
  /** Stands behind somebody who faces this way, at once. */
  behind(turn: number, pitch = 0.22): void { this.yaw = turn; this.pitch = pitch; this.pivot = null; this.lift = 0; this.arm = this.far; this.view = null; this.from = null; this.last = null; }
  /** Comes round slowly to face something, unless a hand has turned it since. */
  toFace(yaw: number, dt: number): void { this.yaw += clamp(off(yaw, this.yaw) * 1.7, -0.75, 0.75) * dt; }
  /** Everything was moved by this much: the picture is to stay as it was. */
  shift(by: Vec3): void {
    const go = (p: Vec3): Vec3 => [p[0] + by[0], p[1] + by[1], p[2] + by[2]], all = (c: Camera | null): Camera | null => c && { ...c, eye: go(c.eye), at: go(c.at) };
    if (this.pivot) this.pivot = go(this.pivot); this.view = all(this.view); this.from = all(this.from); this.last = all(this.last);
  }
  /**
   * Gives it something to look at, or null to let it go back to whoever it follows, which it then does from the way it was looking. `what` tells one thing from the
   * next: the same one may be given again every frame, if it moves. `cut`: at once, for whoever does not want to be moved about.
   */
  hold(view: Camera | null, what = '', cut = false): void {
    const was = this.view, l = this.last; if (!view && !was) return;
    if (!view && was && this.gone > 0.5) { const [yaw, dip] = bearings(was); this.yaw = yaw; this.pitch = clamp(-dip, 0.12, 0.4); }
    if (!view || !was || what !== this.what) { const to = view?.eye ?? this.pivot; this.from = cut ? null : l; this.gone = cut || !l ? 1 : 0; this.span = l && to ? clamp(0.8 + Math.hypot(l.eye[0] - to[0], l.eye[1] - to[1], l.eye[2] - to[2]) / 55, 0.9, 2.2) : 1; }
    this.view = view; this.what = what;
  }

  private axes(yaw: number): readonly [Vec3, Vec3, number] { const cy = Math.cos(this.pitch); return [[-Math.sin(yaw) * cy, Math.sin(this.pitch), Math.cos(yaw) * cy], [Math.cos(yaw), 0, Math.sin(yaw)], cy]; }
  /** How far back it may go when it looks this way, metres: three lines from the shoulders back to where it would be, and the first thing one of them meets. */
  private clearing(yaw: number, p: Vec3, want: number, land: Solid): number {
    const [back, side] = this.axes(yaw); let clear = want;
    for (const s of [0, 0.34, -0.34]) {
      let out = false;
      for (let k = 0.25; k <= clear + 0.3; k += 0.2) {
        const x = p[0] + back[0] * k + side[0] * s, y = p[1] + this.lift * (k / want) + back[1] * k, z = p[2] + back[2] * k + side[2] * s;
        if (land.wall(x, z) > y - 0.15) { if (out || s === 0) { clear = Math.max(0.5, k - 0.4); break; } } else out = true;
      }
    }
    return clear;
  }
  /** The nearest way to look from which it has room behind whoever it follows, when a post or a wall holds it up against them. Null when it has room, or there is none to be had. */
  roomier(land: Solid): number | null {
    const p = this.pivot; if (!p || this.arm > this.far * 0.45) return null;
    for (let i = 1; i <= 18; i++) { const yaw = this.yaw + (i % 2 === 0 ? -1 : 1) * Math.ceil(i / 2) * 0.17; if (this.clearing(yaw, p, this.far, land) >= this.far * 0.75) return yaw; }
    return null;
  }

  follow(o: Followed, land: Solid): Camera {
    const { dt, feet } = o, to: Vec3 = [feet[0], feet[1] + o.up, feet[2]], was = this.pivot;
    const p: Vec3 = was && Math.hypot(was[0] - to[0], was[2] - to[2]) < 9 ? [mix(was[0], to[0], toward(dt, 0.09)), mix(was[1], to[1], toward(dt, 0.2)), mix(was[2], to[2], toward(dt, 0.09))] : to;
    this.pivot = p;
    if (o.going !== null && o.now - this.touched > 1300) {
      const d = off(o.going, this.yaw), pull = clamp((o.now - this.touched - 1300) / 900, 0, 1);
      // Whoever walks straight at the eye is not swung round after: nothing is worse to look at.
      this.yaw += clamp(Math.sin(clamp(d, -Math.PI, Math.PI)) * 1.15, -0.95, 0.95) * clamp(o.pace / 3, 0, 1) * pull * dt;
      this.pitch = mix(this.pitch, clamp(this.pitch, 0.1, 0.4), toward(dt, 1.6) * pull);
    }
    const want = o.indoors ? Math.min(this.far, 2.7) : this.far, [back, side, cy] = this.axes(this.yaw), clear = this.clearing(this.yaw, p, want, land);
    this.arm = clear < this.arm ? mix(this.arm, clear, toward(dt, 0.045)) : Math.min(clear, this.arm + Math.max(0.6, (clear - this.arm) * 2) * dt);
    // Over a rise it goes up rather than in, until the feet can be seen: a stroke of paint reaches past the ground it lies on.
    const flat = cy * this.arm, base = p[1] + back[1] * this.arm, foot = p[1] - o.up + 0.12; let need = 0;
    for (let k = 0.45; k <= this.arm + 0.01; k += Math.min(0.4, this.arm / 8)) {
      const u = k / this.arm, y = mix(foot, base, u), x = p[0] + back[0] * k, z = p[2] + back[2] * k, floor = Math.max(land.floor(x, z, feet[1]), land.sea) + 0.16 + 0.24 * Math.min(1, k / 2.5);
      need = Math.max(need, (floor - y) / u);
    }
    need = clamp(need, 0, this.arm * 1.5);
    this.lift = mix(this.lift, need, toward(dt, need > this.lift ? 0.07 : 0.5));
    const eye: [number, number, number] = [p[0] + back[0] * this.arm, base + this.lift, p[2] + back[2] * this.arm];
    eye[1] = Math.max(eye[1], Math.max(land.floor(eye[0], eye[2], feet[1]), land.sea) + 0.28);
    // A sheet at the side covers part of the picture, and whoever walks stays in the middle of the rest.
    this.aside = mix(this.aside, o.aside, toward(dt, 0.25));
    const s = this.aside * this.arm;
    // It looks past whoever walks, not at them: just so far up that their feet come to the foot of the picture, and what is ahead of them has the rest.
    this.low = mix(this.low, o.low, toward(dt, 0.3));
    const half = Math.atan(this.low * Math.tan(o.fov / 2)), level = Math.atan2(o.up + back[1] * want, cy * want), steep = Math.atan2(eye[1] - (p[1] - o.up), Math.max(0.2, flat));
    // Raised a little, it goes on looking ahead. Raised far, it looks down as much, or whoever walks would be under the foot of the picture.
    const raised = Math.max(0, steep - Math.atan2(o.up + back[1] * this.arm, Math.max(0.2, flat))), down = clamp(level - half, this.pitch - 0.5, this.pitch + 0.25) + raised - 0.15 * Math.min(raised, 0.25), cd = Math.cos(down), from: Vec3 = [eye[0] + side[0] * s, eye[1], eye[2] + side[2] * s];
    return this.turned({ eye: from, at: [from[0] - (back[0] / cy) * cd * 6, from[1] - Math.sin(down) * 6, from[2] - (back[2] / cy) * cd * 6], fov: o.fov }, o, land);
  }
  /** The picture it will come to when nobody moves and nothing more is asked of it. It is not moved itself. */
  settled(o: Followed, land: Solid): Camera {
    const e = Object.assign(Object.create(Eye.prototype) as Eye, this); e.view = null; e.from = null; let c = e.follow({ ...o, dt: 9, going: null }, land); for (let i = 0; i < 2; i++) c = e.follow({ ...o, dt: 9, going: null }, land); return c;
  }
  /** On the way to what it has been given to look at, or back from it. */
  private turned(c: Camera, o: Followed, land: Solid): Camera {
    const to = this.view ?? c, { from } = this; this.gone = Math.min(1, this.gone + o.dt / this.span); if (this.gone >= 1) this.from = null; if (!from || this.gone >= 1) return this.last = to;
    const k = smooth(this.gone), eye = round(from.eye, to.eye, k, o.feet), [y0, d0] = bearings(from), [y1, d1] = bearings(to), yaw = y0 + off(y1, y0) * k, dip = mix(d0, d1, k), high = Math.max(eye[1], Math.max(land.floor(eye[0], eye[2], o.feet[1]), land.sea) + 0.35);
    return this.last = { eye: [eye[0], high, eye[2]], at: [eye[0] + Math.sin(yaw) * Math.cos(dip) * 6, high + Math.sin(dip) * 6, eye[2] - Math.cos(yaw) * Math.cos(dip) * 6], fov: mix(from.fov, to.fov, k) };
  }

  /**
   * Comes in behind somebody, looking as nearly `yaw` as it can and still see: their feet, whatever they have come for, and nobody's head in front of it all.
   * `things` are small bodies that stand about: where, how wide and how high, metres.
   */
  comeIn(yaw: number, pitch: number, o: Followed, land: Solid, to: Vec3 | null, things: readonly { readonly at: Vec3; readonly wide: number; readonly tall: number }[], aspect: number): void {
    let best = { yaw, bad: Infinity };
    for (let i = 0; i <= 14; i++) {
      const y = yaw + (i % 2 === 0 ? -1 : 1) * Math.ceil(i / 2) * 0.17; this.behind(y, pitch); let c = this.follow({ ...o, dt: 9, going: null }, land); c = this.follow({ ...o, dt: 9, going: null }, land);
      const bad = Math.abs(off(y, yaw)) * 0.45 + (1 - this.arm / this.far) * 1.4 + (this.lift / this.arm) * 0.8 + Math.max(0, between(land, c.eye, [o.feet[0], o.feet[1] + 0.2, o.feet[2]], o.feet[1])) * 2 + (to ? unseen(c, to, land, o.feet[1], aspect) : 0)
        + things.reduce((k, t) => k + inTheWay(c.eye, [o.feet[0], o.feet[1] + 1.1, o.feet[2]], t) * 1.1 + (to && Math.hypot(t.at[0] - to[0], t.at[2] - to[2]) > t.wide + 0.4 ? inTheWay(c.eye, [to[0], to[1] + 0.9, to[2]], t) * 0.7 : 0), 0);
      if (bad < best.bad) best = { yaw: y, bad };
    }
    this.behind(best.yaw, pitch);
  }
}
/** How badly a point can be seen in a picture: out of it, behind the ground, or not at all. */
function unseen(c: Camera, to: Vec3, land: Solid, from: number, aspect: number): number {
  const yaw = bearings(c)[0], d = Math.abs(off(Math.atan2(to[0] - c.eye[0], c.eye[2] - to[2]), yaw)), wide = Math.atan(Math.tan(c.fov / 2) * aspect);
  return clamp((d - wide * 0.8) * 2, 0, 1.2) + (Math.hypot(to[0] - c.eye[0], to[2] - c.eye[2]) < 45 && between(land, c.eye, [to[0], to[1] + 1.2, to[2]], from) > 0 ? 0.5 : 0);
}
/** 1 when a body stands right in the line from the eye to a point, or the eye is inside it; 0 when it is well clear. */
function inTheWay(eye: Vec3, to: Vec3, t: { readonly at: Vec3; readonly wide: number; readonly tall: number }): number {
  const dx = to[0] - eye[0], dz = to[2] - eye[2], l = dx * dx + dz * dz || 1, u = clamp(((t.at[0] - eye[0]) * dx + (t.at[2] - eye[2]) * dz) / l, 0, 1); if (u > 0.94) return 0;
  const d = Math.hypot(t.at[0] - eye[0] - dx * u, t.at[2] - eye[2] - dz * u), y = mix(eye[1], to[1], u); return y > t.at[1] + t.tall + 0.15 ? 0 : smooth((t.wide + 0.5 - d) / 0.5);
}

/** How much somebody who stands right before the eye fills of a picture of something else, 0..1, though they hide nothing that was asked for. */
function looming(eye: Vec3, yaw: number, t: { readonly at: Vec3; readonly tall: number }): number {
  const dx = t.at[0] - eye[0], dz = t.at[2] - eye[2], far = Math.hypot(dx, dz), ahead = dx * Math.sin(yaw) - dz * Math.cos(yaw); return ahead < far * 0.5 || t.at[1] + t.tall < eye[1] - far ? 0 : 1 - smooth((far - 2) / 5);
}

/**
 * The spots of a thing that a picture of it has to have in it, metres: its two ends at the ground, its top, or a point 5 m up where it is taller, and one low
 * in its middle, for the top of a thing over somebody's head is not the thing. `several`: it is one of a few in one picture. Then the point may be 8 m up, the
 * middle is left out, and the ends of a long one may run out of the picture: they are told apart by how they lie, and small they are only lines.
 */
export function spotsOf(w: Pick<Site, 'at' | 'size' | 'turn'>, several: boolean, aspect: number): readonly Vec3[] {
  const [x, y, z] = [w.at[0] / 1000, w.at[1] / 1000, w.at[2] / 1000], [hw, hh, hd] = [w.size[0] / 2000, w.size[1] / 1000, w.size[2] / 2000], t = (w.turn * ROUND) / 1024, along = hw >= hd, r0 = Math.max(along ? hw : hd, several ? 0 : 0.9), r = several && r0 > 8 ? Math.max(5, r0 * (aspect < 1 ? 0.38 : 0.8)) : r0, dx = along ? Math.cos(t) : -Math.sin(t), dz = along ? Math.sin(t) : Math.cos(t);
  return [[x + dx * r, y, z + dz * r], [x - dx * r, y, z - dz * r], [x, y + Math.min(hh, several ? 8 : 5), z], ...(several ? [] : [[x, y + Math.min(hh, 3) * 0.4, z] as Vec3])];
}

/** The part of the picture that is free, in halves of it: -1 its left or its foot, 1 its right or its top. */
export interface Free { readonly left: number; readonly right: number; readonly foot: number; readonly top: number }
/**
 * A view with all of these in it, as near as may be: from the side it is asked for, or as little round from there as lets everything be seen over the ground
 * and past the walls. `aspect` is width over height, `least` the nearest it may come to the middle of them.
 */
export function framing(land: Solid, points: readonly Vec3[], o: { readonly yaw: number; readonly pitch: number; readonly fov: number; readonly aspect: number; readonly free: Free; readonly least: number; readonly from: number; readonly things?: readonly { readonly at: Vec3; readonly wide: number; readonly tall: number; /** How much it matters that it is not in the way. */ readonly much?: number }[]; /** How far round it may go, radians. */ readonly round?: number; /** What it costs to look down more steeply than asked, for each radian of it. */ readonly steep?: number; /** What it is worth to stand near, against looking from where one came. */ readonly near?: number; /** The way to look that meets somebody's face. More than sixty degrees off it a face has hardly an eye left, and that costs. */ readonly face?: number }): Camera {
  const n = points.length || 1, mid: Vec3 = [points.reduce((k, p) => k + p[0], 0) / n, points.reduce((k, p) => k + p[1], 0) / n, points.reduce((k, p) => k + p[2], 0) / n], th = Math.tan(o.fov / 2), tw = th * o.aspect, { free } = o, round = o.round ?? Math.PI;
  let best: { readonly c: Camera; readonly bad: number } | null = null;
  for (let i = 0; i < 25; i++) for (const more of [0, 0.14, 0.3, 0.5]) {
    const turn = (i % 2 === 0 ? -1 : 1) * Math.ceil(i / 2) * 0.26; if (Math.abs(turn) > round) continue;
    const yaw = o.yaw + turn, dip = Math.min(1.2, o.pitch + more), F: Vec3 = [Math.sin(yaw) * Math.cos(dip), -Math.sin(dip), -Math.cos(yaw) * Math.cos(dip)], R: Vec3 = [Math.cos(yaw), 0, Math.sin(yaw)], U: Vec3 = [Math.sin(yaw) * Math.sin(dip), Math.cos(dip), -Math.cos(yaw) * Math.sin(dip)];
    const on = (p: Vec3, v: Vec3): number => (p[0] - mid[0]) * v[0] + (p[1] - mid[1]) * v[1] + (p[2] - mid[2]) * v[2], rel = points.map((p) => [on(p, R), on(p, U), on(p, F)] as const);
    // As far back as it takes for the two that are farthest apart, across and up, to come inside the edges together.
    let d = Math.max(o.least, ...rel.map((p) => 0.8 - p[2])); const edges = [[0, free.left * tw, free.right * tw], [1, free.foot * th, free.top * th]] as const;
    for (const [axis, lo, hi] of edges) for (const p of rel) for (const q of rel) d = Math.max(d, (p[axis] - q[axis] - hi * p[2] + lo * q[2]) / (hi - lo));
    const at = edges.map(([axis, lo, hi]) => (Math.max(...rel.map((p) => p[axis] - hi * (p[2] + d))) + Math.min(...rel.map((p) => p[axis] - lo * (p[2] + d)))) / 2) as [number, number];
    const eye: Vec3 = [0, 1, 2].map((k) => mid[k as 0] + R[k as 0] * at[0] + U[k as 0] * at[1] - F[k as 0] * d) as unknown as Vec3, floor = Math.max(land.floor(eye[0], eye[2], o.from), land.sea) + 0.35;
    const bad = Math.abs(turn) * (o.near ? 0.2 : 0.5) + (o.face === undefined ? 0 : Math.max(0, Math.abs(off(yaw, o.face)) - 1.05) * 1.6) + Math.log2(d / o.least) * (o.near ?? 0) + more * (o.steep ?? 0.7) + Math.max(0, floor - eye[1]) * 3 + (land.wall(eye[0], eye[2]) > eye[1] ? 4 : 0) + points.reduce((k, p) => k + clamp(between(land, eye, p, o.from) * 3 + 0.2, 0, 1.5), 0) + (o.things ?? []).reduce((k, t) => k + Math.max(...points.map((p) => (Math.hypot(t.at[0] - p[0], t.at[2] - p[2]) < t.wide + 0.3 ? 0 : inTheWay(eye, p, t)))) * (t.much ?? 0.8) + (points.some((p) => Math.hypot(t.at[0] - p[0], t.at[2] - p[2]) < 1.2) ? 0 : looming(eye, yaw, t)), 0);
    const c: Camera = { eye: [eye[0], Math.max(eye[1], floor), eye[2]], at: [eye[0] + F[0] * 6, Math.max(eye[1], floor) + F[1] * 6, eye[2] + F[2] * 6], fov: o.fov }; if (!best || bad < best.bad) best = { c, bad };
  }
  return (best as { readonly c: Camera }).c;
}
