/**
 * Turning signed distance fields into dense painterly splats: no capture, no training.
 *
 * A painter describes a shape as a distance, then paints it. `paintSurface` lays three coats: dark broad strokes that leave no gaps,
 * a body of strokes that follow the form, and a few bright ones on top. Shadow is worked out from the same distance and painted in.
 */
import { KIND, cross, dice, dot, facing, fbm3, matQ, mix3, mulQ, spinQ, unit } from './cloud.js';
import type { Cloud, SplatOptions, Vec3 } from './cloud.js';
import type { Site, Being, Look, Val } from '../src/types.js';
import { STUFF, filed } from '../src/vocab.js';

/** What a painter is given. Positions are metres in the form's own frame: origin at the middle of its foot, y up, front toward -z. */
export interface Brush {
  readonly cloud: Cloud;
  /** Width, height, depth, metres. */
  readonly size: Vec3;
  /** Integer; the same body always paints the same way. */
  readonly seed: number;
  /** 0.3 on a small phone, 1 on a desktop. Painters scale spacing by 1/sqrt of it. */
  readonly density: number;
  /** Direction to the sun in the form's frame, for baked shadow. */
  readonly sun: Vec3;
  readonly params: Readonly<Record<string, Val>>;
  readonly state: string;
  /** Colour 0..1 of a stuff in this world; the body's own stuff when unnamed. */
  stuff(name?: string): Vec3;
  /** Starts a part that moves on its own about a pivot (metres), and returns its object number. Everything painted next belongs to it. */
  part(name: string, pivot?: Vec3): number;
}
export type Painter = (b: Brush) => void;
export type Painters = Readonly<Record<string, Painter>>;
export type { Site, Being, Look };

// ── a brush for one body ────────────────────────────────────────────────────────────────

export interface BrushOptions {
  readonly cloud: Cloud;
  readonly size: Vec3;
  readonly seed: number;
  readonly density: number;
  /** Direction to the sun in the world. */
  readonly sun: Vec3;
  /** The body's own stuff. */
  readonly stuff: string;
  /** The world's colours, 0..255. */
  readonly colours: Look['stuff'];
  readonly params?: Readonly<Record<string, Val>>;
  readonly state?: string;
  /** Where its foot stands and which way it faces (1024ths of a turn, 0 north, 256 east). Leave both out for a body that will be posed. */
  readonly at?: Vec3;
  readonly turn?: number;
  readonly uni?: number;
  /** Hands out object numbers. Called once for the body and once for each part. */
  readonly next: () => number;
}
export interface OpenBrush extends Brush {
  /** The first is always the body itself. */
  readonly parts: readonly { readonly obj: number; readonly name: string; readonly pivot: Vec3 }[];
  /** Call when the painter has finished: moves what was painted to where the body stands. */
  done(): void;
}
/** Turns a point about the upright axis by 1024ths of a turn, clockwise from above: what faced north faces east at 256. */
export function turnPoint(p: Vec3, turn: number): Vec3 {
  const a = (turn / 1024) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c];
}
/** Builds the brush a painter is given. Everything it paints lands in `cloud`, numbered by `next`, and is put in place by `done`. */
export function makeBrush(o: BrushOptions): OpenBrush {
  const { cloud } = o, turn = o.turn ?? 0, at = o.at ?? [0, 0, 0], from = cloud.n;
  const parts: { obj: number; name: string; pivot: Vec3 }[] = [];
  const colour = (name: string): Vec3 | undefined => { const c = o.colours[name] ?? filed(STUFF, name); return c && [c[0] / 255, c[1] / 255, c[2] / 255]; };
  const own = colour(o.stuff) ?? colour('slate') ?? [0.42, 0.45, 0.5];
  const part = (name: string, pivot: Vec3 = [0, 0, 0]): number => { const obj = o.next(); parts.push({ obj, name, pivot }); cloud.pen.obj = obj; return obj; };
  cloud.pen.uni = o.uni ?? 0;
  part('body');
  return {
    cloud, size: o.size, seed: o.seed | 0, density: o.density, sun: turnPoint(unit(o.sun), -turn), params: o.params ?? {}, state: o.state ?? '', parts, part,
    stuff: (name) => (name === undefined ? own : colour(name) ?? own),
    done() {
      if (turn || at[0] || at[1] || at[2]) {
        const q = spinQ([0, 1, 0], (-turn / 1024) * Math.PI * 2);
        const put = (p: Vec3): Vec3 => { const r = turnPoint(p, turn); return [r[0] + at[0], r[1] + at[1], r[2] + at[2]]; };
        for (let i = from; i < cloud.n; i++) {
          cloud.pos.set(put([cloud.pos[i * 3]!, cloud.pos[i * 3 + 1]!, cloud.pos[i * 3 + 2]!]), i * 3);
          cloud.quat.set(mulQ(q, [cloud.quat[i * 4]!, cloud.quat[i * 4 + 1]!, cloud.quat[i * 4 + 2]!, cloud.quat[i * 4 + 3]!]), i * 4);
        }
        for (const p of parts) p.pivot = put(p.pivot);
      }
      cloud.pen.obj = 0; cloud.pen.uni = 0;
    },
  };
}

// ── shapes: a distance in metres, negative inside ───────────────────────────────────────
// Things that stand (box, cylinder, cone, gable) are placed by the middle of their foot; round things by their centre.

export type Sdf = (x: number, y: number, z: number) => number;
const O: Vec3 = [0, 0, 0];
/** A turn whose x runs exactly along `d`, facing as near to `n` as that allows. For lines, whose direction matters more than their face. */
const running = (d: Vec3, n: Vec3): readonly [number, number, number, number] => { const u = unit(d), k = dot(n, u); return facing([n[0] - k * u[0], n[1] - k * u[1], n[2] - k * u[2] + 1e-6], u); };
const { sqrt, abs, max, min, round: near } = Math;
const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);

/** A box of full width, height and depth; `r` rounds its edges. */
export const box = (w: number, h: number, d: number, at: Vec3 = O, r = 0): Sdf => (x, y, z) => {
  const a = abs(x - at[0]) - w / 2 + r, b = abs(y - at[1] - h / 2) - h / 2 + r, c = abs(z - at[2]) - d / 2 + r, i = max(a, b, c);
  return i <= 0 ? i - r : sqrt((a > 0 ? a * a : 0) + (b > 0 ? b * b : 0) + (c > 0 ? c * c : 0)) - r;
};
/** An upright cylinder; `top` is its radius up there when it tapers. */
export const cylinder = (r: number, h: number, at: Vec3 = O, top = r): Sdf => {
  const k = h / sqrt(h * h + (r - top) ** 2);
  return (x, y, z) => {
    const v = y - at[1], q = sqrt((x - at[0]) ** 2 + (z - at[2]) ** 2), a = (q - r - (top - r) * clamp(v / h)) * k, b = abs(v - h / 2) - h / 2;
    return a <= 0 || b <= 0 ? max(a, b) : sqrt(a * a + b * b);
  };
};
/** An upright cone, point up. */
export const cone = (r: number, h: number, at: Vec3 = O): Sdf => cylinder(r, h, at, 0);
export const ellipsoid = (rx: number, ry: number, rz: number, at: Vec3 = O): Sdf => (x, y, z) => {
  const a = (x - at[0]) / rx, b = (y - at[1]) / ry, c = (z - at[2]) / rz, k = sqrt(a * a + b * b + c * c), g = sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
  return g < 1e-6 ? -min(rx, ry, rz) : (k * (k - 1)) / g;
};
export const ball = (r: number, at: Vec3 = O): Sdf => (x, y, z) => sqrt((x - at[0]) ** 2 + (y - at[1]) ** 2 + (z - at[2]) ** 2) - r;
/** A ring of radius R and thickness r about an axis: 'y' lies flat, 'z' stands facing you. */
export const torus = (R: number, r: number, at: Vec3 = O, axis: 'x' | 'y' | 'z' = 'y'): Sdf => (x, y, z) => {
  const a = x - at[0], b = y - at[1], c = z - at[2], h = axis === 'y' ? b : axis === 'z' ? c : a, q = sqrt(a * a + b * b + c * c - h * h) - R;
  return sqrt(q * q + h * h) - r;
};
/** A round bar between two points, `r` thick at a and `r2` at b. */
export const capsule = (a: Vec3, b: Vec3, r: number, r2 = r): Sdf => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) / l);
    return sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2) - r - (r2 - r) * t;
  };
};
/** A pitched roof, or any three-cornered prism: `w` wide at its foot, ridge along z. */
export const gable = (w: number, h: number, d: number, at: Vec3 = O): Sdf => {
  const l = sqrt(h * h + (w * w) / 4), nx = h / l, ny = w / 2 / l;
  return (x, y, z) => { const v = y - at[1]; return max((abs(x - at[0]) - w / 2) * nx + v * ny, -v, abs(z - at[2]) - d / 2); };
};

/** All of these. */
export const union = (...f: readonly Sdf[]): Sdf => {
  const [a, b, c] = f;
  if (f.length === 1 && a) return a;
  if (f.length === 2 && a && b) return (x, y, z) => min(a(x, y, z), b(x, y, z));
  if (f.length === 3 && a && b && c) return (x, y, z) => min(a(x, y, z), b(x, y, z), c(x, y, z));
  return (x, y, z) => { let d = Infinity; for (const g of f) { const v = g(x, y, z); if (v < d) d = v; } return d; };
};
const smin = (a: number, b: number, k: number): number => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
/** All of these, run together like clay over `k` metres. */
export const smooth = (k: number, ...f: readonly Sdf[]): Sdf => (x, y, z) => { let d = f[0]!(x, y, z); for (let i = 1; i < f.length; i++) d = smin(d, f[i]!(x, y, z), k); return d; };
/** The first with the others taken out. */
export const cut = (a: Sdf, ...b: readonly Sdf[]): Sdf => { const all = union(...b); return (x, y, z) => max(a(x, y, z), -all(x, y, z)); };
/** The first with the second scooped out, its lip softened over `k` metres. */
export const smoothCut = (k: number, a: Sdf, b: Sdf): Sdf => (x, y, z) => -smin(-a(x, y, z), b(x, y, z), k);
/** Only where both are. */
export const both = (a: Sdf, b: Sdf): Sdf => (x, y, z) => max(a(x, y, z), b(x, y, z));
/** A skin `t` thick instead of a solid. */
export const shell = (f: Sdf, t: number): Sdf => (x, y, z) => abs(f(x, y, z)) - t / 2;
export const move = (f: Sdf, by: Vec3): Sdf => (x, y, z) => f(x - by[0], y - by[1], z - by[2]);
/** Turned about an axis through `at`, radians, right-handed. */
export const rotate = (f: Sdf, axis: 'x' | 'y' | 'z', radians: number, at: Vec3 = O): Sdf => {
  const c = Math.cos(radians), s = Math.sin(radians), [i, j, k] = at;
  if (axis === 'y') return (x, y, z) => { const a = x - i, b = z - k; return f(a * c - b * s + i, y, a * s + b * c + k); };
  if (axis === 'x') return (x, y, z) => { const a = y - j, b = z - k; return f(x, a * c + b * s + j, b * c - a * s + k); };
  return (x, y, z) => { const a = x - i, b = y - j; return f(a * c + b * s + i, b * c - a * s + j, z); };
};
/** Copies in rows about the middle: `step` metres apart, `count` of them each way. A step of 0 leaves that way alone. */
export const repeat = (f: Sdf, step: Vec3, count: Vec3): Sdf => {
  const fold = (v: number, s: number, n: number): number => { if (!s) return v; const e = (n - 1) / 2; return v - s * (clamp(near(v / s + e), 0, n - 1) - e); };
  return (x, y, z) => f(fold(x, step[0], count[0]), fold(y, step[1], count[1]), fold(z, step[2], count[2]));
};
/** Copies in a circle about the upright axis. Draw the one that stands toward +x. */
export const around = (f: Sdf, count: number): Sdf => {
  const c: number[] = [], s: number[] = [];
  for (let i = 0; i < count; i++) { c.push(Math.cos((i / count) * 2 * Math.PI)); s.push(Math.sin((i / count) * 2 * Math.PI)); }
  return (x, y, z) => { const i = (near((Math.atan2(z, x) / (2 * Math.PI)) * count) + count) % count; return f(x * c[i]! + z * s[i]!, y, z * c[i]! - x * s[i]!); };
};
/** Weathered: the surface wanders in and out by `by` metres, in lumps `size` metres across. */
export const rough = (f: Sdf, by: number, size: number, seed = 0): Sdf => (x, y, z) => { const d = f(x, y, z); return d > by * 4 ? d - by : d + by * (2 * fbm3(x / size + seed, y / size, z / size, 2) - 1); };

// ── from shapes to strokes ──────────────────────────────────────────────────────────────

export interface Spot { readonly p: Vec3; readonly n: Vec3 }
/** Which way is out. */
export function outward(f: Sdf, x: number, y: number, z: number, e = 0.01): Vec3 {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  return unit([a - b - c + d, c + d - a - b, b + d - a - c]);
}
/** Points spread evenly over a surface, none nearer another than `spacing`. Empty space is skipped in big steps, so `f` must not claim to be far when it is near. */
export function sampleSurface(f: Sdf, lo: Vec3, hi: Vec3, spacing: number, seed: number, tries = 5): Spot[] {
  const g = spacing, r = dice(seed), out: Spot[] = [], close = g * g, e = g * 0.12, tol = g * 0.08;
  const size = [Math.ceil((hi[0] - lo[0]) / g), Math.ceil((hi[1] - lo[1]) / g), Math.ceil((hi[2] - lo[2]) / g)] as const;
  const SLOTS = 16384, head = new Int32Array(SLOTS).fill(-1), next: number[] = [];
  const slot = (a: number, b: number, c: number): number => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (SLOTS - 1);
  const free = (x: number, y: number, z: number): boolean => {
    const a = Math.floor(x / g), b = Math.floor(y / g), c = Math.floor(z / g);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (let q = head[slot(a + i, b + j, c + k)]!; q >= 0; q = next[q]!) {
      const p = out[q]!.p; if ((p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2 < close) return false;
    }
    const s = slot(a, b, c); next.push(head[s]!); head[s] = out.length;
    return true;
  };
  const cell = (x0: number, y0: number, z0: number): void => {
    const m = f(x0 + g / 2, y0 + g / 2, z0 + g / 2);
    if (abs(m) > g) return;
    const c = outward(f, x0 + g / 2, y0 + g / 2, z0 + g / 2, e);
    for (let t = 0; t < tries; t++) {
      let x = x0 + r() * g, y = y0 + r() * g, z = z0 + r() * g, n = c, d = f(x, y, z);
      for (let k = 0; k < 4; k++) {
        x -= d * n[0]; y -= d * n[1]; z -= d * n[2]; d = f(x, y, z);
        if (abs(d) < tol) break;
        n = outward(f, x, y, z, e);
      }
      if (abs(d) >= tol || !free(x, y, z)) continue;
      out.push({ p: [x, y, z], n: outward(f, x, y, z, e) });
    }
  };
  // Blocks of 8, 4, 2 and 1 cells: a block is opened only if the surface could pass through it.
  const block = (i: number, j: number, k: number, w: number): void => {
    if (i >= size[0] || j >= size[1] || k >= size[2]) return;
    const x = lo[0] + i * g, y = lo[1] + j * g, z = lo[2] + k * g;
    if (w === 1) { cell(x, y, z); return; }
    const h = (w * g) / 2;
    if (abs(f(x + h, y + h, z + h)) > h * 2.2) return;
    const u = w / 2;
    for (let c = 0; c < 8; c++) block(i + (c & 1) * u, j + ((c >> 1) & 1) * u, k + (c >> 2) * u, u);
  };
  for (let k = 0; k < size[2]; k += 8) for (let j = 0; j < size[1]; j += 8) for (let i = 0; i < size[0]; i += 8) block(i, j, k, 8);
  return out;
}
/** Sky light left at a point, 0..1: what stands within a few `reach` takes some away. */
export function skyLight(f: Sdf, p: Vec3, n: Vec3, reach = 0.35): number {
  let o = 0, w = 1;
  for (let i = 1; i <= 4; i++) { const h = (reach * i * 1.25); o += (w * max(0, h - f(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h))) / reach; w *= 0.55; }
  return clamp(1 - o * 0.32, 0.28);
}
/** Sun left at a point, 0..1: walks toward the sun until something is in the way. */
export function sunLight(f: Sdf, p: Vec3, n: Vec3, sun: Vec3, step = 0.15, far = 30): number {
  if (dot(n, sun) < -0.25) return 0;
  const x = p[0] + n[0] * step * 0.5, y = p[1] + n[1] * step * 0.5, z = p[2] + n[2] * step * 0.5;
  let v = 1;
  for (let i = 0, t = step; i < 28 && t < far; i++) {
    const d = f(x + sun[0] * t, y + sun[1] * t, z + sun[2] * t);
    if (d < 0.003) return 0;
    v = min(v, (9 * d) / t); t += max(step * 0.5, d);
  }
  return clamp(v);
}

/** One coat of paint. Lengths are in units of the spacing asked for. */
export interface Coat {
  /** Distance between strokes. */
  readonly gap: number;
  /** Radius of a stroke. 0.9 of the gap leaves almost no holes. */
  readonly wide: number;
  /** Length over width. */
  readonly aspect: number;
  readonly alpha: number;
  /** How far it stands off the surface. */
  readonly lift: number;
  /** How much brightness wanders from stroke to stroke. */
  readonly wander: number;
  readonly hard: number;
  readonly under?: boolean;
  readonly over?: boolean;
}
export const COATS: readonly Coat[] = [
  { gap: 1.9, wide: 0.9, aspect: 1.5, alpha: 1, lift: -0.12, wander: 0.08, hard: 12, under: true },
  { gap: 1, wide: 0.72, aspect: 3, alpha: 0.95, lift: 0.04, wander: 0.13, hard: 9 },
  { gap: 1.7, wide: 0.34, aspect: 6, alpha: 0.85, lift: 0.13, wander: 0.2, hard: 4, over: true },
];
/** Two coats instead of three, for small or distant things. */
export const COATS_THIN: readonly Coat[] = [COATS[0]!, { ...COATS[1]!, gap: 1.15, wide: 0.8 }];
export type Paint = Vec3 | ((p: Vec3, n: Vec3, coat: Coat) => Vec3);
export interface SurfaceOptions {
  /** Metres between strokes at density 1. 0.4 for land, 0.2 for a house, 0.05 for something held. */
  readonly spacing: number;
  readonly colour: Paint;
  /** Which way strokes run. Absent: down and across. */
  readonly flow?: Vec3 | ((p: Vec3, n: Vec3) => Vec3);
  /** Paint only here. */
  readonly keep?: (p: Vec3, n: Vec3) => boolean;
  readonly coats?: readonly Coat[];
  /** What casts shadow on it. Absent: itself, standing on the ground at y = 0. */
  readonly shade?: Sdf;
  readonly glow?: number;
  readonly sway?: number;
  /** Added to the brush's seed, so two like things on one body differ. */
  readonly seed?: number;
}
const SHADOW: Vec3 = [0.2, 0.19, 0.33];
/** Paints the surface of a shape inside a box, in coats of strokes that follow `flow` and bend no further than the surface does. */
export function paintSurface(b: Brush, f: Sdf, lo: Vec3, hi: Vec3, o: SurfaceOptions): void {
  const r = dice(b.seed * 7919 + (o.seed ?? 0) * 104729 + 1), base = o.spacing / sqrt(b.density), j = (): number => r() * 2 - 1;
  const shade: Sdf = o.shade ?? ((x, y, z) => min(f(x, y, z), y + 0.02)), sunShade = o.shade ?? f, far = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const flow = o.flow ?? ([0.25, -1, 0.15] as const), colour = o.colour;
  for (const c of o.coats ?? COATS) {
    const spacing = base * c.gap, a = c.under ? 0.04 : 0.09, e = c.under ? 0.12 : 0.3;
    const stroke = ({ p, n }: Spot, first: boolean): void => {
      if (o.keep && !o.keep(p, n)) return;
      const d = typeof flow === 'function' ? flow(p, n) : flow, dl = Math.hypot(d[0], d[1], d[2]) || 1;
      const q = facing([n[0] + a * j(), n[1] + a * j(), n[2] + a * j()], [d[0] / dl + e * j(), d[1] / dl + e * j(), d[2] / dl + e * j()]), m = matQ(q);
      // A stroke is flat. Where the surface turns, its ends would stick out as spikes or come out the other side, so it is shortened until they do not.
      const fit = (axis: 0 | 1, long: number): number => {
        let l = long;
        for (let k = 0; k < 6; k++) {
          const x = m[axis] * l * 2.1, y = m[3 + axis]! * l * 2.1, z = m[6 + axis]! * l * 2.1, u = f(p[0] + x, p[1] + y, p[2] + z), v = f(p[0] - x, p[1] - y, p[2] - z);
          if (max(u, v) <= 0.36 * l && min(u, v) > -0.5 * l) break;
          l *= 0.7;
        }
        return l;
      };
      const w = spacing * c.wide * (1 + 0.22 * j()), long = w * sqrt(c.aspect), wide = w / sqrt(c.aspect), sy = fit(1, wide), sx = min(fit(0, long), sy * max(3, c.aspect * 1.4));
      let rgb = typeof colour === 'function' ? colour(p, n, c) : colour;
      const lit = sunLight(sunShade, p, n, b.sun, base * 0.7, far), v = 1 + c.wander * j(), warm = 0.035 * j();
      if (c.under) rgb = mix3(rgb, SHADOW, 0.34);
      if (c.over) rgb = mix3(rgb, [1, 0.97, 0.88], 0.1 + 0.12 * lit);
      const up = c.lift * min(base, sy * 2);
      b.cloud.push([p[0] + n[0] * up, p[1] + n[1] * up, p[2] + n[2] * up], q, [sx, sy, min(sx, sy) * 0.12], [rgb[0] * v + warm, rgb[1] * v, rgb[2] * v - warm], c.alpha,
        { kind: KIND.STROKE, hard: c.hard, ao: 255 * skyLight(shade, p, n, max(0.04, base * 1.5)), sun: 15 * lit, rand: r.u32() & 255, glow: o.glow ?? 0, sway: o.sway ?? 0 });
      // Where one had to be cut small, others are laid beside it to cover what it was meant to.
      if (!first || c.over) return;
      for (let k = min(5, Math.round((0.6 * w * w) / (sx * sy)) - 1); k > 0; k--) {
        const s = 1.25 * long * j(), t = 1.25 * wide * j();
        let x = p[0] + m[0] * s + m[1] * t, y = p[1] + m[3] * s + m[4] * t, z = p[2] + m[6] * s + m[7] * t, g = n;
        for (let i = 0; i < 2; i++) { g = outward(f, x, y, z, spacing * 0.1); const h = f(x, y, z); x -= h * g[0]; y -= h * g[1]; z -= h * g[2]; }
        if (abs(f(x, y, z)) < spacing * 0.1) stroke({ p: [x, y, z], n: outward(f, x, y, z, spacing * 0.1) }, false);
      }
    };
    for (const spot of sampleSurface(f, lo, hi, spacing, r.u32())) stroke(spot, true);
  }
}
/** A colour that drifts between two over patches `size` metres across. */
export const mottled = (a: Vec3, b: Vec3, size: number, seed = 0): ((p: Vec3) => Vec3) => (p) => mix3(a, b, clamp((fbm3(p[0] / size + seed, p[1] / size, p[2] / size, 3) - 0.28) * 2.2));

// ── things that are not surfaces ────────────────────────────────────────────────────────

/** One brush mark: where, which way it faces, which way it runs, half-length and half-width in metres. Seen from its front only. */
export function dab(b: Brush, p: Vec3, n: Vec3, along: Vec3, long: number, wide: number, colour: Vec3, o: SplatOptions & { readonly alpha?: number } = {}): void {
  b.cloud.push(p, facing(n, along), [long / 1.8, wide / 1.8, wide * 0.08], colour, o.alpha ?? 1, { kind: KIND.STROKE, hard: 8, ...o });
}
export interface ClumpOptions extends SplatOptions {
  /** Radius of one splat. */
  readonly size: number;
  readonly colour: Vec3 | ((dir: Vec3, r: () => number) => Vec3);
  readonly alpha?: number;
  /** 1 fills it evenly; higher crowds the outside. */
  readonly shell?: number;
  readonly seed?: number;
}
/** A soft mass: smoke, moss, the inside of a crown. Shaded as one thing, bright above and dark beneath. */
export function clump(b: Brush, centre: Vec3, radii: Vec3, n: number, o: ClumpOptions): void {
  const r = dice(b.seed * 31 + (o.seed ?? 0) * 7907 + Math.round(centre[0] * 512) * 13 + Math.round(centre[1] * 512) * 101 + Math.round(centre[2] * 512) * 1009), power = 1 / (o.shell ?? 5);
  const { size, colour, alpha, shell: _shell, seed: _seed, ...rest } = o;
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, a = r() * 2 * Math.PI, w = sqrt(1 - u * u), d: Vec3 = [w * Math.cos(a), u, w * Math.sin(a)], t = r() ** power, s = size * (0.7 + 0.6 * r());
    const c = typeof colour === 'function' ? colour(d, r) : colour, v = 0.72 + 0.28 * clamp(d[1] * 0.7 + 0.5) + 0.1 * (r() - 0.5);
    b.cloud.push([centre[0] + d[0] * radii[0] * t, centre[1] + d[1] * radii[1] * t, centre[2] + d[2] * radii[2] * t], facing([d[0] + 0.5 * (r() - 0.5), d[1] + 0.3, d[2] + 0.5 * (r() - 0.5)], [r() - 0.5, -0.4, r() - 0.5]),
      [s * 1.3, s * 0.85, s * 0.5], [c[0] * v, c[1] * v, c[2] * v], alpha ?? 0.92,
      { kind: KIND.CORE, hard: 6, ao: 255 * (0.5 + 0.5 * clamp(d[1] * 0.5 + 0.5)), sun: 15 * clamp(dot(d, b.sun) * 0.6 + 0.55, 0.12), rand: r.u32() & 255, ...rest });
  }
}
export interface FoliageOptions {
  /** Colour in shadow and in sun. */
  readonly dark: Vec3; readonly light: Vec3;
  /** Half the length of a leaf stroke, metres. */
  readonly leaf?: number;
  /** Leaves to a square metre at density 1. */
  readonly many?: number;
  readonly sway?: number;
  readonly seed?: number;
  /** Which way leaves run. Absent: outward and down. */
  readonly hang?: number;
}
/** A crown of leaves: a dark soft heart, then leaf strokes all over it that catch the light on the sun's side. Seen well from every side. */
export function foliage(b: Brush, centre: Vec3, radii: Vec3, o: FoliageOptions): void {
  const r = dice(b.seed * 37 + (o.seed ?? 0) * 6151 + Math.round(centre[0] * 512) + Math.round(centre[1] * 512) * 97 + Math.round(centre[2] * 512) * 911), mean = (radii[0] + radii[1] + radii[2]) / 3;
  const area = 4 * Math.PI * mean * mean, sway = o.sway ?? 70, hang = o.hang ?? 0.5, thin = b.density ** 0.3;
  const leaf = (o.leaf ?? 0.09) / thin, heart = Math.max(10, Math.round(26 * b.density ** 0.5 * clamp(area / 8, 0.4, 2.5)));
  clump(b, centre, [radii[0] * 0.6, radii[1] * 0.6, radii[2] * 0.6], heart, { size: mean * 0.24, colour: mix3(o.dark, SHADOW, 0.25), hard: 9, alpha: 1, shell: 3, sway: sway * 0.5, seed: o.seed ?? 0 });
  const n = Math.round(area * (o.many ?? 60) * b.density ** 0.7);
  for (let i = 0; i < n; i++) {
    const u = 1 - (2 * (i + r())) / n, a = i * 2.399963 + r() * 0.8, w = sqrt(max(0, 1 - u * u)), d: Vec3 = [w * Math.cos(a), u, w * Math.sin(a)];
    const lump = 0.86 + 0.3 * fbm3(d[0] * 2.3 + b.seed % 97, d[1] * 2.3 + (o.seed ?? 0), d[2] * 2.3, 2) + 0.07 * (r() - 0.5);
    const p: Vec3 = [centre[0] + d[0] * radii[0] * lump, centre[1] + d[1] * radii[1] * lump, centre[2] + d[2] * radii[2] * lump];
    const toSun = clamp(dot(d, b.sun) * 0.55 + 0.45), t = clamp(toSun * 1.1 - 0.12 + (lump - 1) * 1.6 + 0.35 * (r() - 0.5)), s = leaf * (0.7 + 0.7 * r());
    const c = mix3(o.dark, o.light, t);
    b.cloud.push(p, facing([d[0] + 0.7 * (r() - 0.5), d[1] + 0.35 + 0.5 * (r() - 0.5), d[2] + 0.7 * (r() - 0.5)], [d[0] + 0.9 * (r() - 0.5), -hang + 0.4 * (r() - 0.5), d[2] + 0.9 * (r() - 0.5)]),
      [s, s * 0.52, s * 0.12], c, 0.96, { kind: KIND.CORE, hard: 10, ao: 255 * (0.5 + 0.45 * clamp(d[1] * 0.5 + 0.5) + 0.3 * (lump - 0.86)), sun: 15 * clamp(toSun * 1.1 - 0.1 + 0.3 * (r() - 0.5)), sway: sway * (0.7 + 0.6 * r()), rand: r.u32() & 255 });
  }
}
/** A point of a smooth curve through others, 0..1 along it. */
export function along(points: readonly Vec3[], t: number): Vec3 {
  const n = points.length - 1, f = clamp(t) * n, i = min(n - 1, Math.floor(f)), u = f - i, P = (k: number): Vec3 => points[clamp(k, 0, n)]!, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
  const q = (k: 0 | 1 | 2): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
  return n < 1 ? points[0]! : [q(0), q(1), q(2)];
}
export interface StrandOptions {
  /** Radius at the root and at the tip, metres. */
  readonly r: number; readonly tip?: number;
  readonly colour: Vec3; readonly tipColour?: Vec3;
  /** 0..255 at the root and at the tip. */
  readonly sway?: number; readonly tipSway?: number;
  /** How many strokes. Absent: enough to be smooth. */
  readonly n?: number;
  readonly hard?: number; readonly glow?: number; readonly ao?: number; readonly sun?: number;
}
/** A curved line of strokes through points: a reed, a hair, a rope, a rib. The same from every side. */
export function strand(b: Brush, points: readonly Vec3[], o: StrandOptions): void {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1], points[i]![2] - points[i - 1]![2]);
  const n = o.n ?? max(2, Math.ceil((length / max(o.r * 7, 0.1)) * sqrt(b.density))), tip = o.tip ?? o.r, half = length / n / 2, s0 = o.sway ?? 0, s1 = o.tipSway ?? s0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = along(points, t), q = along(points, t + 0.4 / n), q0 = along(points, t - 0.4 / n), d: Vec3 = [q[0] - q0[0], q[1] - q0[1], q[2] - q0[2]], w = (o.r + (tip - o.r) * t) * 0.62;
    // Lit as if round: it faces halfway between the sky and the sun.
    b.cloud.push(p, running(d, [b.sun[0], b.sun[1] + 0.6, b.sun[2]]), [half * 0.72, w, w], mix3(o.colour, o.tipColour ?? o.colour, t), 1,
      { kind: KIND.CORE, hard: o.hard ?? 11, sway: s0 + (s1 - s0) * t * t, glow: o.glow ?? 0, ao: o.ao ?? 150 + 105 * t, sun: o.sun ?? 8 + 7 * t });
  }
}
export interface SheetOptions {
  /** Metres between strokes at density 1. */
  readonly spacing: number;
  readonly colour: Vec3 | ((u: number, v: number) => Vec3);
  readonly sway?: number | ((u: number, v: number) => number);
  readonly glow?: number; readonly alpha?: number; readonly hard?: number;
}
/** Cloth, sail, banner, leaf: a surface given as a point for each (u, v) in 0..1, thin and lit on both sides. */
export function sheet(b: Brush, at: (u: number, v: number) => Vec3, o: SheetOptions): void {
  const gap = o.spacing / sqrt(b.density), size = (p: Vec3, q: Vec3): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const nu = max(2, Math.ceil((size(at(0, 0.5), at(0.5, 0.5)) + size(at(0.5, 0.5), at(1, 0.5))) / gap)), nv = max(2, Math.ceil((size(at(0.5, 0), at(0.5, 0.5)) + size(at(0.5, 0.5), at(0.5, 1))) / gap));
  const r = dice(b.seed * 17 + nu * 131 + nv);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = (i + 0.5 + 0.35 * (r() - 0.5)) / nu, v = (j + 0.5 + 0.35 * (r() - 0.5)) / nv, h = 0.5 / nu, k = 0.5 / nv, p = at(u, v), a = at(u + h, v), a0 = at(u - h, v), c = at(u, v + k), c0 = at(u, v - k);
    const du: Vec3 = [a[0] - a0[0], a[1] - a0[1], a[2] - a0[2]], dv: Vec3 = [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]], n = unit(cross(du, dv)), lit = dot(n, b.sun), face: Vec3 = lit < 0 ? [-n[0], -n[1], -n[2]] : n;
    const rgb = typeof o.colour === 'function' ? o.colour(u, v) : o.colour, w = 0.93 + 0.14 * r(), lu = Math.hypot(...du), lv = Math.hypot(...dv);
    b.cloud.push(p, facing(face, dv), [lv * 0.62, lu * 0.62, min(lu, lv) * 0.08], [rgb[0] * w, rgb[1] * w, rgb[2] * w], o.alpha ?? 1,
      { kind: KIND.CORE, hard: o.hard ?? 9, sway: typeof o.sway === 'function' ? o.sway(u, v) : o.sway ?? 0, glow: o.glow ?? 0, ao: 215, sun: 6 + 9 * abs(lit), rand: r.u32() & 255 });
  }
}
/** A light you can see: a bright heart in a soft halo `r` metres across. `flicker` 0..255 for flame. */
export function glow(b: Brush, at: Vec3, r: number, colour: Vec3, flicker = 0, strength = 1): void {
  const put = (s: number, a: number, white: number): void => { b.cloud.push(at, [0, 0, 0, 1], [r * s, r * s, r * s], mix3(colour, [1, 0.98, 0.92], white), a * strength, { kind: KIND.GLOW, glow: 255, sway: flicker }); };
  put(0.5, 0.16, 0); put(0.2, 0.4, 0.15); put(0.075, 1, 0.7);
}
/** Loose stones scattered over a disc, sunk a little into the ground. */
export function rubble(b: Brush, centre: Vec3, radius: number, n: number, size: number, colour: Vec3, seed = 0): void {
  const r = dice(b.seed * 53 + seed * 3571 + 9);
  for (let i = 0; i < n; i++) {
    const a = r() * 2 * Math.PI, q = radius * sqrt(r()), s = size * (0.45 + 0.9 * r() * r()), x = centre[0] + q * Math.cos(a), z = centre[2] + q * Math.sin(a), y = centre[1] + s * 0.22, k = 0.85 + 0.3 * r(), t = r() * Math.PI, c: Vec3 = [colour[0] * k, colour[1] * k, colour[2] * k];
    const run: Vec3 = [Math.cos(t), 0, Math.sin(t)];
    b.cloud.push([x, y, z], facing([0, 1, 0], run), [s * 0.52, s * 0.4, s * 0.3], mix3(c, SHADOW, 0.3), 1, { kind: KIND.CORE, hard: 12, ao: 130, sun: 7 });
    for (let j = 0; j < 2; j++) { const n2 = unit([b.sun[0] * 0.5 + r() - 0.5, 0.9, b.sun[2] * 0.5 + r() - 0.5]); dab(b, [x + n2[0] * s * 0.36, y + s * 0.3 * n2[1], z + n2[2] * s * 0.36], n2, run, s * 0.62, s * 0.4, c, { hard: 9, ao: 230 }); }
  }
}
export interface WaterOptions {
  /** Metres between strokes at density 1, near the middle. */
  readonly spacing: number;
  readonly colour: Vec3;
  /** 0 none, 1 white: where water meets something. */
  readonly foam?: (x: number, z: number) => number;
  readonly keep?: (x: number, z: number) => boolean;
  /** Strokes grow with distance from the middle by this much a metre, so a wide sea costs little. */
  readonly spread?: number;
}
/** A sheet of water at y = `at[1]`, `radius` metres out. It moves and catches the sun by itself. */
export function water(b: Brush, at: Vec3, radius: number, o: WaterOptions): void {
  const r = dice(b.seed * 29 + 5), grow = o.spread ?? 0;
  let ring = 0, gap = o.spacing / sqrt(b.density);
  while (ring < radius) {
    const n = max(1, Math.round((2 * Math.PI * (ring + gap / 2)) / (gap * 1.5))), turn = r() * 7;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + 0.7 * (r() - 0.5)) / n) * 2 * Math.PI, q = ring + gap * (0.5 + 0.6 * (r() - 0.5)), x = at[0] + q * Math.cos(a), z = at[2] + q * Math.sin(a);
      if (q > radius || (o.keep && !o.keep(x, z))) continue;
      const foam = clamp(o.foam?.(x, z) ?? 0), s = gap * (0.85 + 0.4 * r()), patch = fbm3(x * 0.09, 3, z * 0.13, 2), c = mix3(mix3(o.colour, [o.colour[0] * 0.55, o.colour[1] * 0.66, o.colour[2] * 0.76], clamp(patch * 1.6 - 0.35)), [0.93, 0.96, 0.95], foam * (0.5 + 0.5 * r()));
      b.cloud.push([x, at[1] + 0.02 * r(), z], facing([0.03 * (r() - 0.5), 1, 0.03 * (r() - 0.5)], [1, 0, 0.3 * (r() - 0.5)]), [s * 1.25, s * 0.55, 0.01], c, foam > 0.4 ? 0.8 : 0.9, { kind: KIND.STROKE, hard: 0, sway: 40, rand: r.u32() & 255 });
    }
    ring += gap; gap = (o.spacing + ring * grow) / sqrt(b.density);
  }
}
/** Haze that drifts: ground mist, smoke, a bank of cloud. */
export function mist(b: Brush, centre: Vec3, radii: Vec3, n: number, size: number, colour: Vec3, alpha = 0.22, lit = 90): void {
  clump(b, centre, radii, n, { size, colour, alpha, kind: KIND.GAUSS, hard: 0, sway: 200, glow: lit, shell: 2.4 });
}
