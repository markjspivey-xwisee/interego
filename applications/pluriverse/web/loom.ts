/**
 * Loom: every universe as a thread, and the hands to part and join them.
 *
 * Every thread starts from one light, because every world here starts from one identical commit. Time goes up. Where a universe parted from another its thread leaves in
 * amber; where two became one they run together in indigo. At the end of each thread hangs the place itself, small: the same splats that are walked in, fewer of them.
 */
import type { Card, Landed } from '../src/engine.js';
import type { Strand } from '../src/multiverse.js';
import type { Act, Dot, Fact, Hex, Place, Preview, UniverseId } from '../src/types.js';
import { TICKS, scanOf } from '../src/vocab.js';
import { Refusal } from '../src/bytes.js';
import { weight } from '../src/scans.js';
import { Cloud, KIND, coarser, dice, facing, fbm3, litCopy, mix3, mulQ, quatM, unit } from '../splat/cloud.js';
import type { Vec3 } from '../splat/cloud.js';
import { lampsOf, lightOf, paintPlace, poseAll } from '../splat/paint.js';
import type { Painting } from '../splat/paint.js';
import { condense } from '../splat/renderer.js';
import type { Light, ObjectState } from '../splat/renderer.js';
import type { App, Pane, Quality, Road } from './app.js';
import { takeAway } from './hands.js';
import type { Child, Ui } from './ui.js';

// ── where everything hangs ──────────────────────────────────────────────────────────────

/** Half the width of an island, and how far it floats above the end of its thread. */
const R = 10, HANG = 15;
/** How far the threads of a family reach up and outward for each step of its time. */
interface Shape { readonly rise: number; readonly out: number; /** From one column of threads to the next. */ readonly column: number }
const TALL: Shape = { rise: 1.34, out: 0.36, column: 25 }, WIDE: Shape = { rise: 0.68, out: 0.42, column: 33 };
interface Hung {
  readonly s: Strand; readonly family: number; readonly column: number;
  /** Radians: which way out from the middle its family leans. The island turns its south to whoever stands there. */
  readonly way: number;
  /** Where its thread begins and ends, in steps of its family's time, and its island. */
  readonly from: number; readonly to: number; readonly at: Vec3;
}
interface Laid { /** The one light all threads come from: low enough that every one of them rises out of it, seen from any side. */ readonly source: Vec3; readonly hung: ReadonlyMap<UniverseId, Hung>; readonly families: readonly (readonly UniverseId[])[]; point(u: UniverseId, commit: Hex | null): Vec3; along(h: Hung, step: number): Vec3 }

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const smooth = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/**
 * Universes that share a past stand together as one family, and the families stand round the light they all began from. Within a family each thread keeps to a column of its
 * own, which `kept` remembers: a new one is put where it crosses least, and those there already stay where they are.
 */
export function layOut(strands: readonly Strand[], depthOf: (h: Hex) => number, shape: Shape, kept: Map<UniverseId, number> = new Map()): Laid {
  const by = new Map(strands.map((s) => [s.u, s])), root = new Map<UniverseId, UniverseId>(strands.map((s) => [s.u, s.u]));
  const top = (u: UniverseId): UniverseId => { let x = u; while (root.get(x) !== x) x = root.get(x)!; return x; };
  for (const s of strands) for (const j of s.joins) if ((j.kind === 'fork' || j.kind === 'converge') && by.has(j.from)) { const a = top(j.from), b = top(s.u); if (a !== b) root.set(b, a); }
  const groups = new Map<UniverseId, Strand[]>(); for (const s of strands) { const k = top(s.u), g = groups.get(k); if (g) g.push(s); else groups.set(k, [s]); }
  // In the order they began, wherever one is: what has been seen in one place is found there again. It is the eye that goes round.
  const families = [...groups.values()];
  const hung = new Map<UniverseId, Hung>(), steps: ((d: number) => number)[] = [], drafts = families.map((g, f) => {
    // Long stretches in which one voice speaks alone are drawn in; what is kept is every moment something parted or met.
    const marks = new Set<number>([0]), ends = g.map((s) => {
      const own = s.knots.map((k) => k.depth), left = s.joins.filter((j) => by.has(j.from)).map((j) => depthOf(j.at)), first = own[0] ?? Math.max(0, ...left) + 0.5, last = own[own.length - 1] ?? first + 0.4;
      for (const d of [first, last, ...left]) marks.add(d);
      return { s, first, last, left };
    });
    const at = [...marks].sort((a, b) => a - b), sum = [0]; for (let i = 1; i < at.length; i++) sum.push(sum[i - 1]! + 8.5 * Math.log2(1 + at[i]! - at[i - 1]!));
    const most = sum[sum.length - 1]!, k = most > 120 ? 120 / most : 1;
    const step = (d: number): number => { let i = at.length - 1; while (i > 0 && at[i]! > d) i--; const a = at[i]!, b = at[i + 1]; return k * (b === undefined ? sum[i]! + 8.5 * Math.log2(1 + d - a) : sum[i]! + ((d - a) / (b - a)) * (sum[i + 1]! - sum[i]!)); };
    steps.push(step);
    const put: { s: Strand; col: number; from: number; to: number; isle: number }[] = [];
    for (const { s, first, last } of [...ends.filter((e) => kept.has(e.s.u)), ...ends.filter((e) => !kept.has(e.s.u))]) {
      const from = step(first), to = step(last), isle = to + HANG / shape.rise, parents = uniqOf(s.joins.filter((j) => j.kind === 'fork' || j.kind === 'converge').map((j) => j.from)).flatMap((u) => put.find((p) => p.s.u === u) ?? []), roots = s.joins.flatMap((j) => { const p = parents.find((q) => q.s.u === j.from); return p ? [{ col: p.col, at: step(depthOf(j.at)) }] : []; }), mean = parents.length ? parents.reduce((n, p) => n + p.col, 0) / parents.length : 0;
      const was = kept.get(s.u); let best = was ?? 0, least = Infinity;
      if (was === undefined) for (let i = 0; i <= 16; i++) {
        const col = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.5 + Math.round(mean * 2) / 2; let cost = Math.abs(col - mean) * 0.7 + Math.abs(col) * 0.5; const low = Math.min(from, ...roots.filter((q) => Math.abs(q.col - col) < 0.8).map((q) => q.at));
        for (const p of put) {
          const dx = ((col - p.col) * shape.column) / 24, dy = ((isle - p.isle) * shape.rise) / 25; if (dx * dx + dy * dy < 1) cost += 12 * (1 - (dx * dx + dy * dy)) + 4;
          const over = Math.min(isle, p.isle + R) - Math.max(low, p.from); if (Math.abs(col - p.col) < 0.8 && over > 0) cost += 2 + over * 0.12;
        }
        if (cost < least - 1e-9) { least = cost; best = col; }
      }
      kept.set(s.u, best); put.push({ s, col: best, from, to, isle });
    }
    const lo = Math.min(...put.map((p) => p.col)), hi = Math.max(...put.map((p) => p.col));
    return { f, put, mid: (lo + hi) / 2, wide: (hi - lo) * shape.column + 46, high: put.reduce((n, p) => n + p.isle, 0) / put.length };
  });
  const round = drafts.reduce((n, d) => n + d.wide, 0), ring = drafts.length < 2 ? 0 : Math.max(38, round / (2 * Math.PI));
  let turned = -(drafts[0]?.wide ?? 0) / 2;
  const frames = drafts.map((d) => { const way = drafts.length < 2 ? 0 : ((turned + d.wide / 2) / round) * 2 * Math.PI, r0 = drafts.length < 2 ? 0 : Math.max(9, ring - d.high * shape.out); turned += d.wide; return { ...d, way, r0 }; });
  const place = (f: number, col: number, step: number): Vec3 => {
    const d = frames[f]!, x = (col - d.mid) * shape.column * smooth(0.25 + step / 40), z = d.r0 + step * shape.out - Math.abs(col - d.mid) * 5, c = Math.cos(d.way), s = Math.sin(d.way);
    return [x * c + z * s, 6 + step * shape.rise, z * c - x * s];
  };
  for (const d of frames) for (const p of d.put) hung.set(p.s.u, { s: p.s, family: d.f, column: p.col, way: d.way, from: p.from, to: p.to, at: add(place(d.f, p.col, p.to), [0, HANG, 0]) });
  const along = (h: Hung, step: number): Vec3 => place(h.family, h.column, step);
  return {
    hung, families: families.map((g) => g.map((s) => s.u)), along, source: [0, -10 - 0.42 * Math.max(0, ...frames.map((d) => d.r0)), 0],
    point(u, commit) { const h = hung.get(u); if (!h) return [0, 0, 0]; return along(h, commit === null ? h.to : Math.min(h.to, Math.max(h.from, steps[h.family]!(depthOf(commit))))); },
  };
}
const uniqOf = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

// ── a place, small ──────────────────────────────────────────────────────────────────────

/** What of an island can come and go by itself: the land and all that is settled on it, what is still soft, what is only mist, and two sides of whatever is disputed. */
const PARTS = 5;
type Baked = readonly Cloud[];
const FINE: Readonly<Record<Quality, readonly [density: number, cell: number]>> = { low: [0.07, 1.25], medium: [0.12, 0.85], high: [0.2, 0.6] };

/** The middle of what stands in a place, and how much of it to take: a miniature shows where the people are, not the empty shore. */
function crop(place: Place): { readonly x: number; readonly z: number; readonly r: number } {
  const at = [...place.sites, ...place.beings].map((s) => [s.at[0] / 1000, s.at[2] / 1000] as const), most = (place.ground.n * place.ground.cell) / 2000 - 1;
  if (at.length === 0) return { x: 0, z: 0, r: Math.min(30, most) };
  const mid = (i: 0 | 1): number => { const v = at.map((p) => p[i]).sort((a, b) => a - b); return v[v.length >> 1]!; }, x0 = mid(0), z0 = mid(1), far = at.map((p) => Math.hypot(p[0] - x0, p[1] - z0)).sort((a, b) => a - b);
  const r = Math.min(most, Math.max(20, far[Math.floor((far.length - 1) * 0.86)]! + 5)), hold = (v: number): number => Math.max(-(most - r), Math.min(most - r, v));
  return { x: hold(x0), z: hold(z0), r };
}
/** Paints a place, takes a round of it, sets it on rock and paints its own light into it. Yields between pieces, so the page goes on. */
export function* bake(place: Place, quality: Quality): Generator<void, Baked> {
  const { x: cx, z: cz, r } = crop(place), [density, cell] = FINE[quality], inside = (at: readonly [number, number, number], more = 0): boolean => Math.hypot(at[0] / 1000 - cx, at[2] / 1000 - cz) < r - 1 + more;
  const small: Place = { ...place, sites: place.sites.filter((s) => inside(s.at)), beings: place.beings.filter((b) => inside(b.at, -1)).slice(0, 14) }, work = paintPlace(small, { density });
  let p: Painting; for (;;) { const x = work.next(); p = x.value; if (x.done) break; yield; }
  const states = new Map<number, ObjectState>(); poseAll({ setObject: (obj, s) => { states.set(obj, { ...states.get(obj), ...s }); } }, p, small, { t: 0, eye: [0, 0, 0], sea: place.ground.sea + place.dials.tide * 0.45 });
  yield;
  // Which part each body goes into, where it stands, and how much larger than life it has to be to be seen from here.
  const whole = new Map<string, { readonly part: number; readonly at: Vec3; readonly k: number }>();
  for (const w of [...small.sites, ...small.beings]) {
    const site = 'stuff' in w, side = site && w.side && w.side.of > 1 ? w.side.i : -1, key = side >= 0 ? `${w.id}~${side}` : w.id, long = site ? Math.max(...w.size) / 1000 : 1.7, sure = site ? w.focus : 1000;
    whole.set(key, { part: side >= 0 ? 3 + (side & 1) : sure < 280 ? 2 : sure < 560 ? 1 : 0, at: [w.at[0] / 1000, w.at[1] / 1000, w.at[2] / 1000], k: Math.min(2.5, Math.max(1.2, 2.55 - long * 0.12)) });
  }
  const g = place.ground, sea = (g.sea + place.dials.tide * 0.45) / 1000, half = g.n / 2, heightAt = (x: number, z: number): number => { const i = Math.min(g.n - 1, Math.max(0, Math.floor((x * 1000) / g.cell + half))), j = Math.min(g.n - 1, Math.max(0, Math.floor((z * 1000) / g.cell + half))); return Math.max(g.base[j * g.n + i]! / 1000, sea); };
  const src = p.cloud, out = new Cloud(src.n), wet = new Set<number>();
  for (let i = 0; i < src.n; i++) {
    const obj = src.obj[i]!, body = p.whose(obj), st = states.get(obj); if (!body || src.rgba[i * 4 + 3] === 0 || body.kind === 'sky' || (st?.alpha ?? 1) < 0.25) continue;
    const a = i * 3, b = i * 4, m = st?.m; let q: Vec3 = [src.pos[a]!, src.pos[a + 1]!, src.pos[a + 2]!], turn = [src.quat[b]!, src.quat[b + 1]!, src.quat[b + 2]!, src.quat[b + 3]!] as const, k = 1, part = 0;
    if (m) { q = [m[0]! * q[0] + m[1]! * q[1] + m[2]! * q[2] + m[3]!, m[4]! * q[0] + m[5]! * q[1] + m[6]! * q[2] + m[7]!, m[8]! * q[0] + m[9]! * q[1] + m[10]! * q[2] + m[11]!]; turn = mulQ(quatM([m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!]), turn); }
    const w = whole.get(body.key); if (w) { part = w.part; k = w.k; q = [w.at[0] + (q[0] - w.at[0]) * k, w.at[1] + (q[1] - w.at[1]) * k, w.at[2] + (q[2] - w.at[2]) * k]; }
    const far = Math.hypot(q[0] - cx, q[2] - cz) / r, die = src.rand[i]! / 255; if (far > 1.02 - die * 0.05 && (body.kind !== 'site' || far > 1.12)) continue;
    const water = body.kind === 'water', n = out.push(q, turn, [src.scale[a]! * k, src.scale[a + 1]! * k, src.scale[a + 2]! * k], [src.rgba[b]! / 255, src.rgba[b + 1]! / 255, src.rgba[b + 2]! / 255], src.rgba[b + 3]! / 255,
      { kind: src.kind[i] as 0 | 1 | 2 | 3, hard: water ? 4 : Math.max(1, src.hard[i]!), obj: part + (water ? 8 : 0), rand: src.rand[i]!, glow: src.glow[i]!, sway: src.sway[i]! * 0.12, ao: src.ao[i]!, sun: src.sun[i]! });
    if (water) wet.add(n);
  }
  yield;
  const few = coarser(out, cell); yield;
  // Its own hour and its own colours. A place that lies in the dark is lifted until it can be made out.
  const light = lightOf(place, place.dials.hour), lamps = lampsOf(small), lit = litCopy(few, light); let mean = 0, count = 0;
  for (let i = 0; i < few.n; i++) {
    if (few.kind[i] === KIND.GLOW) { for (let j = 0; j < 3; j++) lit.rgba[i * 4 + j] = few.rgba[i * 4 + j]!; continue; }
    const q: Vec3 = [few.pos[i * 3]!, few.pos[i * 3 + 1]!, few.pos[i * 3 + 2]!], c = [lit.rgba[i * 4]!, lit.rgba[i * 4 + 1]!, lit.rgba[i * 4 + 2]!] as [number, number, number];
    if (few.obj[i]! >= 8) for (let j = 0; j < 3; j++) c[j] = c[j]! * 0.72 + 255 * 0.3 * light.skyLow[j as 0];
    for (const l of lamps) { const d = Math.hypot(l.at[0] - q[0], l.at[1] - q[1], l.at[2] - q[2]) / (l.radius * 1.5); if (d < 1) for (let j = 0; j < 3; j++) c[j]! += few.rgba[i * 4 + j]! * l.colour[j as 0] * (1 - d) * (1 - d) * 1.5; }
    for (let j = 0; j < 3; j++) lit.rgba[i * 4 + j] = Math.min(255, c[j]!);
    mean += 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; count++;
  }
  mean /= Math.max(1, count) * 255;
  const lift = Math.min(2.6, Math.max(0.9, 0.45 / Math.max(0.05, mean))), size = R / r, y0 = heightAt(cx, cz), parts = Array.from({ length: PARTS }, () => new Cloud(1024));
  for (let i = 0; i < lit.n; i++) {
    const a = i * 3, b = i * 4, light1 = lit.kind[i] === KIND.GLOW, water = lit.obj[i]! >= 8, rgb: Vec3 = light1 ? [lit.rgba[b]! / 255, lit.rgba[b + 1]! / 255, lit.rgba[b + 2]! / 255] : [Math.min(1, (lit.rgba[b]! / 255) * lift / 1.35), Math.min(1, (lit.rgba[b + 1]! / 255) * lift / 1.35), Math.min(1, (lit.rgba[b + 2]! / 255) * lift / 1.35)];
    const at: Vec3 = [(lit.pos[a]! - cx) * size, (lit.pos[a + 1]! - y0) * size, (lit.pos[a + 2]! - cz) * size];
    parts[lit.obj[i]! & 7]!.push(at, [lit.quat[b]!, lit.quat[b + 1]!, lit.quat[b + 2]!, lit.quat[b + 3]!], [lit.scale[a]! * size, lit.scale[a + 1]! * size, lit.scale[a + 2]! * size], rgb, lit.rgba[b + 3]! / 255, { kind: lit.kind[i] as 0 | 1 | 2 | 3, hard: lit.hard[i]!, rand: lit.rand[i]!, glow: 255, sway: lit.sway[i]! });
    if (water && (lit.rand[i]! & 15) === 0) parts[0]!.push([at[0], at[1] + 0.06, at[2]], [0, 0, 0, 1], [0.05, 0.02, 0.05], [1, 0.95, 0.82], 0.75, { kind: KIND.GLOW, glow: 255, sway: 60, rand: lit.rand[i]! });
  }
  under(parts[0]!, (a) => (heightAt(cx + Math.cos(a) * r * 0.97, cz + Math.sin(a) * r * 0.97) - y0) * size, place.seed >>> 0, place.look.stuff[place.look.ground] ?? [120, 112, 104], place.look.stuff['rock'] ?? [118, 112, 106], light.sunColour);
  return parts;
}
/** A universe with nowhere to stand in it yet, or of which only the name has come: a slate-grey stone, and haze where the ground would be. */
function blank(u: UniverseId): Baked {
  const parts = Array.from({ length: PARTS }, () => new Cloud(512)), c = parts[0]!, d = dice(parseInt(u.slice(0, 8), 16)), slate: Vec3 = [0.3, 0.34, 0.39];
  under(c, () => 0, parseInt(u.slice(0, 6), 16), [106, 116, 128], [106, 116, 128], [0.8, 0.86, 1]);
  for (let i = 0; i < 260; i++) { const a = d() * 6.2832, r = Math.sqrt(d()) * R * 0.96, k = 0.8 + d() * 0.5; c.push([Math.cos(a) * r, d() * 0.15, Math.sin(a) * r], facing([0, 1, 0], [d() - 0.5, 0, d() - 0.5]), [1.2 * k, 0.42 * k, 0.05], [slate[0] * k, slate[1] * k, slate[2] * k], 0.95, { kind: KIND.STROKE, hard: 5, glow: 255 }); }
  for (let i = 0; i < 26; i++) { const a = d() * 6.2832, r = Math.sqrt(d()) * R * 0.8; parts[2]!.push([Math.cos(a) * r, 0.8 + d() * 2.6, Math.sin(a) * r], ROUND, [1.8, 0.7, 1.8], [0.5, 0.56, 0.62], 0.2, { kind: KIND.GAUSS, glow: 200, sway: 40 }); }
  return parts;
}
/** The rock an island hangs on: beds of stone, drawn in to the point its thread comes up by. */
function under(c: Cloud, rim: (a: number) => number, from: number, ground: Vec3, stone: Vec3, sun0: Vec3): void {
  const d = dice(from), of = (v: Vec3, k: number): Vec3 => [(v[0] / 255) * k, (v[1] / 255) * k, (v[2] / 255) * k];
  const earth = of(ground, 0.62), rock = mix3(of(stone, 0.62), [0.2, 0.24, 0.32], 0.42), key = unit([-0.55, 0.35, 0.75]), warm = mix3(sun0, [1, 0.92, 0.8], 0.6), deep = 8.6, seed = from % 997;
  const shell = (a: number, v: number): Vec3 => { const rough = 0.86 + 0.3 * fbm3(Math.cos(a) * 2.1 + seed, v * 3.1, Math.sin(a) * 2.1, 3), r = R * 0.985 * Math.pow(Math.max(0, 1 - v), 0.72) * (v < 0.04 ? 1 : rough); return [Math.cos(a) * r, rim(a) * (1 - v) - deep * Math.pow(v, 0.82) * (0.8 + 0.35 * fbm3(Math.cos(a) * 1.3, seed, Math.sin(a) * 1.3, 2)), Math.sin(a) * r]; };
  for (let i = 0; i < 90; i++) { const a = d() * 6.2832, v = 0.06 + d() * 0.8, q = shell(a, v); const s = 1.35 * (1 - v * 0.8); c.push([q[0] * 0.66, q[1] * 0.8 - 0.4, q[2] * 0.66], [0, 0, 0, 1], [s, s * 0.7, s], [0.05, 0.06, 0.09], 1, { kind: KIND.CORE, hard: 8, glow: 255 }); }
  for (const [n, long, wide] of [[330, 1.35, 0.5], [420, 0.72, 0.2]] as const) for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 * 13 + d() * 0.3, v = Math.pow(d(), 1.25) * 0.97, q = shell(a, v), e = 0.03, u1 = shell(a + e, v), v1 = shell(a, Math.min(1, v + e)), t: Vec3 = add(u1, q, -1), s: Vec3 = add(v1, q, -1), nrm = unit([s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]), face: Vec3 = nrm[0] * q[0] + nrm[2] * q[2] < 0 ? [-nrm[0], -nrm[1], -nrm[2]] : nrm;
    const bed = 0.72 + 0.5 * fbm3(3, (q[1] + seed) * 0.85, q[0] * 0.1, 2), sun = Math.max(0, face[0] * key[0] + face[1] * key[1] + face[2] * key[2]), body = mix3(earth, rock, smooth(v * 5)), k = bed * (0.34 + 0.95 * sun) * (1 - 0.55 * v);
    const rgb = mix3([body[0] * k * warm[0], body[1] * k * warm[1], body[2] * k * warm[2]], [0.05, 0.075, 0.12], 0.18 + 0.3 * v);
    c.push(add(q, face, 0.06), facing(face, add(t, s, (d() - 0.5) * 0.5)), [long * (0.7 + d() * 0.6) * (1 - v * 0.55), wide * (0.7 + d() * 0.6) * (1 - v * 0.3), 0.05], rgb, 0.96, { kind: KIND.STROKE, hard: 7, glow: 255 });
  }
}

// ── threads ─────────────────────────────────────────────────────────────────────────────

const PALE: Vec3 = [0.93, 0.84, 0.66], AMBER: Vec3 = [1, 0.56, 0.08], INDIGO: Vec3 = [0.42, 0.47, 1], SLATE: Vec3 = [0.5, 0.6, 0.72], VIOLET: Vec3 = [0.68, 0.5, 1], ROUND: readonly [number, number, number, number] = [0, 0, 0, 1];
const HUE = { fork: AMBER, converge: INDIGO, contact: SLATE, carry: VIOLET } as const;
/** From one point to another, leaving and arriving the way threads run here: upward. */
function bend(a: Vec3, b: Vec3, up: number, n = 40): Vec3[] {
  const p: Vec3 = add(a, [0, up, 0]), q: Vec3 = add(b, [0, -up, 0]);
  return Array.from({ length: n + 1 }, (_, i): Vec3 => { const t = i / n, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t] as const; return [0, 1, 2].map((k) => a[k as 0] * w[0] + p[k as 0] * w[1] + q[k as 0] * w[2] + b[k as 0] * w[3]) as unknown as Vec3; });
}
/**
 * A thread is several finer ones wound round each other, in light. `rand` runs from one end to the other, so as it comes out of its dissolve it is drawn from where it
 * began to where it ends.
 */
function spin(c: Cloud, path: readonly Vec3[], obj: number, hue: (t: number) => Vec3, o: { readonly fibres?: number; readonly wide?: number; readonly strength?: number; readonly step?: number } = {}): void {
  const { fibres = 3, wide = 0.42, strength = 1, step = 1.05 } = o, far = [0]; for (let i = 1; i < path.length; i++) { const a = path[i - 1]!, b = path[i]!; far.push(far[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
  const long = far[far.length - 1]!; if (long < 0.01) return; const n = Math.max(2, Math.ceil(long / step)); let k = 0;
  for (let i = 0; i <= n; i++) {
    const at = (i / n) * long; while (k < far.length - 2 && far[k + 1]! < at) k++;
    const a = path[k]!, b = path[k + 1]!, t = (at - far[k]!) / Math.max(1e-6, far[k + 1]! - far[k]!), p = mix3(a, b, t), along = unit(add(b, a, -1)), side = unit([along[1], -along[0], 0.001]), other: Vec3 = [along[1] * side[2] - along[2] * side[1], along[2] * side[0] - along[0] * side[2], along[0] * side[1] - along[1] * side[0]], colour = hue(i / n), rand = Math.round((i / n) * 250);
    for (let f = 0; f < fibres; f++) {
      const w = at * 0.34 + (f / fibres) * 6.2832, r = fibres === 1 ? 0 : wide * (0.75 + 0.25 * Math.sin(at * 0.11 + f * 2)), q = add(add(p, side, Math.cos(w) * r), other, Math.sin(w) * r), lean = unit(add(add(along, side, -Math.sin(w) * r * 0.34), other, Math.cos(w) * r * 0.34));
      c.push(q, facing(side, lean), [step * 0.62, 0.085, 0.085], colour, 0.62 * strength, { kind: KIND.GLOW, glow: 255, obj, rand, sway: 26 });
    }
    if (i % 2 === 0) c.push(p, facing(side, along), [step * 1.9, wide * 1.5, wide * 1.5], colour, 0.075 * strength, { kind: KIND.GLOW, glow: 255, obj, rand, sway: 0 });
  }
}
/** A commit: a bead of light on its thread. A run somebody played burns brighter, with a ring round it. */
function knot(c: Cloud, at: Vec3, obj: number, hue: Vec3, play: boolean, rand: number, big = 1): void {
  const s = (play ? 0.42 : 0.2) * big, o = { kind: KIND.GLOW, glow: 255, obj, rand } as const;
  c.push(at, ROUND, [s, s, s], mix3(hue, [1, 0.98, 0.9], play ? 0.8 : 0.5), 0.95, o); c.push(at, ROUND, [s * 3.4, s * 3.4, s * 3.4], hue, play ? 0.32 : 0.14, o);
  if (play) for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832; c.push([at[0] + Math.cos(a) * 1.15, at[1], at[2] + Math.sin(a) * 1.15], facing([0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]), [0.3, 0.06, 0.06], [1, 0.95, 0.8], 0.7, o); }
}

// ── the pane ────────────────────────────────────────────────────────────────────────────

const FOV = 0.72, SEEN_DOWN = 0.4;
const NIGHT: Light = { sun: unit([-0.5, 0.75, 0.45]), sunColour: [0.9, 0.86, 0.78], sky: [0.5, 0.56, 0.68], ground: [0.16, 0.18, 0.24], fog: [0.036, 0.055, 0.078], fogK: 0.0021, skyHigh: [0.022, 0.032, 0.055], skyLow: [0.04, 0.062, 0.086], wind: 0.25, lamps: [] };
interface Tagged { readonly tag: HTMLButtonElement; at: Vec3; w: number; h: number; slot: number }
interface Isle extends Tagged { readonly u: UniverseId; readonly obj: number; key: string; dirty: boolean; there: boolean; from: Vec3; to: Vec3; way: number; moved: number; born: number; lit: number; set: string; words: string }
interface Thread { readonly obj: number; readonly of: readonly UniverseId[]; born: number; set: string }
interface Eye { yaw: number; pitch: number; dist: number; x: number; y: number; z: number }
interface Box { x0: number; y0: number; x1: number; y1: number }
const meets = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);
const clock = (ticks: number): string => { const s = Math.round(ticks / TICKS); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`; };

// ── two becoming one ────────────────────────────────────────────────────────────────────

const part = ({ h }: Ui, title: string, open: boolean, ...body: Child[]): HTMLElement => h('details', { class: 'part', open }, h('summary', {}, title), ...body);
/** The first few, and the rest behind a tap. */
const some = ({ h }: Ui, lines: readonly string[], cls: string, first1 = 6): Child => {
  const list = h('ul', {}, ...lines.slice(0, first1).map((l) => h('li', { class: `${cls} says` }, l))); if (lines.length <= first1) return list;
  let at = first1; const more = h('button', { type: 'button', class: 'word', onclick: () => { list.append(...lines.slice(at, at += 40).map((l) => h('li', { class: `${cls} says` }, l))); if (at >= lines.length) more.remove(); else more.textContent = left(); } }), left = (): string => `${(lines.length - at).toLocaleString('en')} more`; more.textContent = left();
  return h('div', {}, list, more);
};
/** What a world would now live under, in a sentence. */
const turned = (f: Fact, claim: string): string => {
  const o = f.o, n = typeof o === 'number' ? o : 0, tide = typeof o === 'object' && o !== null && !Array.isArray(o) ? o as { readonly rise?: unknown; readonly seconds?: unknown } : {};
  switch (f.p) {
    case 'light': return n > 0 ? `Light will walk here, at ${n} metres a second. What you see will be out of date.` : 'Light will arrive at once here.';
    case 'firm': return n > 0 ? `Nothing unsworn will hold. A thing will bear weight when ${n === 1 ? 'somebody swears' : `${n} swear`} to it.` : 'Things will hold here whether or not anybody swears to them.';
    case 'word': return n > 0 ? `Nobody will be able to stand behind more than ${n === 1 ? 'one thing' : `${n} things`} at once.` : 'One name will go to as many things as you like.';
    case 'tide': return typeof tide.rise === 'number' ? `The sea will rise ${tide.rise} metres and fall again${typeof tide.seconds === 'number' ? `, every ${clock(tide.seconds * TICKS)}` : ''}.` : `${claim}.`;
    case 'day': return n > 0 ? `A day will last ${clock(n * TICKS)}.` : 'The sun will stop.';
    case 'fade': return n > 0 ? 'Trails nobody walks will fade.' : 'Trails will never fade.';
    case 'weather': return typeof o === 'string' ? `The weather will be ${o}.` : `${claim}.`;
    case 'wind': return n > 0 ? 'A wind will blow.' : 'The air will be still.';
    default: return `${claim}.`;
  }
};
const PHYSICS: ReadonlySet<string> = new Set(['light', 'firm', 'word', 'tide', 'day', 'fade', 'weather', 'wind']);
/** What is worth reading first: what somebody wrote, before where it stands and how wide it is. */
const DULL: ReadonlySet<string> = new Set(['at', 'turn', 'size', 'look', 'form', 'stuff', 'within', 'kind', 'start', 'span', 'path', 'relief', 'salt', 'lies', 'wears', 'worn', 'light-of', 'stuff-of', 'vouched']);
const FIRST = ['inversion', 'says', 'burden', 'wants', 'state', 'name', 'custom', 'tells'];
const sorted = (fs: readonly Fact[]): readonly Fact[] => { const k = (f: Fact): number => (DULL.has(f.p) ? 99 : FIRST.indexOf(f.p) < 0 ? 50 : FIRST.indexOf(f.p)); return fs.map((f, i) => [f, i] as const).sort(([x, i], [y, j]) => k(x) - k(y) || i - j).map(([f]) => f); };
/** Paths that feet have worn, and which moment a stone was left open on. They come over too, and nobody has to read them. */
const TRACES: ReadonlySet<string> = new Set(['worn', 'leads-to']);
/** What it would come to if one universe came into another. It is told in the same words on the Loom and at a stone in the place. `yes` does it, with whatever was allowed. */
export function bringing(app: App, u: UniverseId, v: UniverseId): { readonly title: string; readonly body: readonly Child[]; /** What there is to say once it is done. */ readonly after: string; yes(): Landed } {
  const { plv, ui } = app, { h } = ui, p: Preview = plv.preview(u, v), a = plv.card(u), b = plv.card(v), wa = plv.words(u), wb = plv.words(v), physics = p.turns.filter((f) => PHYSICS.has(f.p)), other = p.turns.filter((f) => !PHYSICS.has(f.p)), allowed = new Set<Dot>(), turns = new Set(p.turns.map((f) => f.k));
  const gained = [...other, ...sorted(p.gained.filter((f) => !turns.has(f.k) && !TRACES.has(f.p)))], lost = sorted(p.lost.map((x) => x.fact).filter((f) => !TRACES.has(f.p)));
  const asks = p.asks.map((x) => { const box = h('input', { type: 'checkbox', onchange: () => { if (box.checked) allowed.add(x.dot); else allowed.delete(x.dot); tally(); } }); return { x, box }; }), told = h('p', { class: 'meta', role: 'status' }), tally = (): void => { told.textContent = allowed.size === 0 ? 'All of it is left out unless you allow it.' : `${allowed.size} of ${asks.length} allowed.`; }; tally();
  const all = asks.length > 3 ? h('button', { type: 'button', class: 'word', onclick: () => { const on1 = allowed.size < asks.length; for (const { x, box } of asks) { box.checked = on1; if (on1) allowed.add(x.dot); else allowed.delete(x.dot); } all!.textContent = on1 ? 'Leave all of it out' : 'Allow all of it'; tally(); } }, 'Allow all of it') : null;
  const first = [...physics.map((f) => turned(f, wb.claim(f))), ...p.names.map((x) => x.says)], quiet = gained.length + lost.length + p.opened.length + p.healed.length === 0;
  return {
    title: `If ${b.name} came into ${a.name}`,
    body: [
      ...(first.length > 0 ? first : [p.strangers ? 'Two histories with nothing in common would become one.' : `The days, the tides and the light of ${a.name} stay as they are.`]).map((x) => h('p', { class: 'lede' }, x)),
      h('p', { class: 'note' }, a.mine ? `Both histories become one in ${a.name}. ${b.name} stays as it is.` : `You do not keep ${a.name}, so this happens in a branch of your own. Both of these stay as they are.`),
      quiet ? h('p', { class: 'note' }, `${first.length > 0 ? 'Nothing else changes.' : 'They say the same things.'} What comes over is who said them, and the paths that feet have worn.`) : null,
      asks.length > 0 ? h('div', { class: 'part' }, h('h3', {}, `What ${b.name} asks to change about how things are read`), told, h('div', { class: 'pick' }, ...asks.slice(0, 40).map(({ x, box }) => h('label', {}, box, h('span', {}, `Allow: ${x.says.replace(/^Asks (for|that) /, (_, w: string) => (w === 'for' ? '' : 'that '))}`)))), all) : null,
      p.opened.length > 0 ? part(ui, `${many(p.opened.length, 'thing')} would be told two ways`, true, h('p', { class: 'note' }, 'Both accounts are kept, side by side, until somebody settles them.'), some(ui, p.opened.map((x) => x.says), 'opens', 4)) : null,
      p.healed.length > 0 ? part(ui, `${many(p.healed.length, 'dispute')} would be over`, true, some(ui, p.healed.map((x) => x.says), 'heals', 4)) : null,
      gained.length > 0 ? part(ui, `${many(gained.length, 'claim')} would be gained`, p.opened.length === 0, some(ui, gained.map((f) => `${wb.claim(f)}.`), 'gain')) : null,
      lost.length > 0 ? part(ui, `${many(lost.length, 'claim')} would no longer stand`, false, some(ui, lost.map((f) => `${wa.claim(f)}.`), 'loss')) : null,
      p.newKeys.length > 0 ? h('p', { class: 'meta' }, `${many(p.newKeys.length, 'new voice')} would be heard: ${listed(p.newKeys.slice(0, 8).map((k) => plv.who(k).name))}${p.newKeys.length > 8 ? ' and others' : ''}.`) : null,
    ],
    after: `The two are one now. ${p.opened.length > 0 ? 'What they disagree about stands side by side.' : p.held.length > 0 ? 'What was told two ways in both of them still is.' : 'They agree about everything.'}`,
    yes: () => plv.converge(u, v, allowed.size > 0 ? { ratify: [...allowed] } : {}),
  };
}

export interface LoomPane extends Pane {
  /** What it would come to if one universe came into another, with the button that does it. */
  preview(into: UniverseId, from: UniverseId): void;
}
export function makeLoom(app: App): LoomPane {
  const { plv, ui, host } = app, { h } = ui, now = (): number => performance.now();
  const el = h('section', { class: 'pane', 'aria-label': 'Loom' }), tags = h('div', { style: 'position:absolute;inset:0;pointer-events:none' });
  const count = h('button', { type: 'button', class: 'word more', title: 'See all of them at once', onclick: () => { chosen = null; whole = true; aim(true); } });
  const key = h('p', { class: 'meta', style: 'color:#c9c5b8;margin-top:-4px' }, h('span', { style: 'color:#f5a21c' }, 'amber'), ' where one parted, ', h('span', { style: 'color:#949eff' }, 'blue'), ' where two became one');
  const head = h('div', { style: 'position:absolute;left:0;top:0;padding:var(--t) 0 6px var(--l);text-shadow:0 0 10px #0c1218,0 0 4px #0c1218;max-width:100%' }, h('div', { class: 'row', style: 'gap:0 20px' }, count,
    h('button', { type: 'button', class: 'word more', onclick: () => openList() }, 'List'), h('button', { type: 'button', class: 'word more', onclick: () => { void takeIn().catch(ui.wrong); } }, 'Take one in'), h('button', { type: 'button', class: 'word more', onclick: () => openCompany() }, 'Company')), key);
  el.append(tags, head);

  /** Where every thread begins. It has a name too, when there is room for one. */
  const origin: Tagged = { tag: h('button', { type: 'button', class: 'tag', hidden: true, onclick: () => openOrigin() }, h('small', {}, 'where they all begin')), at: [0, 0, 0], w: 0, h: 0, slot: 0 };
  tags.append(origin.tag);

  // ── what is drawn ──
  const scene = new Cloud(120_000), numbers = new Map<string, number>(), isles = new Map<UniverseId, Isle>(), threads = new Map<string, Thread>(), baked = new Map<string, Baked>();
  const columns = new Map<UniverseId, number>();
  let next = 1, laid: Laid | null = null, strands: readonly Strand[] = [], met: readonly (readonly [UniverseId, UniverseId])[] = [], woven = '', shown = false, first = true, chosen: readonly UniverseId[] | null = null, whole = false, work: { readonly isle: Isle; readonly run: Generator<void, void> } | null = null, changed = true, wide = false;
  const number = (k: string, n = 1): number => { let v = numbers.get(k); if (v === undefined) { numbers.set(k, v = next); next += n; } return v; };
  const depthOf = (id: Hex): number => (plv.store.commits.has(id) ? plv.store.depth(id) : 0);

  /** Stars, and the one light every thread begins in. */
  const heavens = (): void => {
    const d = dice(7), far = number('stars'), one = number('one');
    for (let i = 0; i < 420; i++) { const a = d() * 6.2832, y = d() * 2 - 1, r = 420 + d() * 500, k = Math.sqrt(1 - y * y), s = 0.32 + d() * d() * 0.75; scene.push([Math.cos(a) * k * r, y * r * 0.8 + 40, Math.sin(a) * k * r], ROUND, [s, s, s], mix3([0.6, 0.72, 1], [1, 0.86, 0.66], d()), 0.35 + d() * 0.5, { kind: KIND.GLOW, glow: 255, obj: far, sway: d() < 0.4 ? 90 : 0 }); }
    for (const [s, a] of [[0.7, 1], [2, 0.45], [6, 0.13]] as const) scene.push([0, 0, 0], ROUND, [s, s, s], [1, 0.94, 0.8], a, { kind: KIND.GLOW, glow: 255, obj: one, sway: 0 });
  };
  heavens();

  /** Every thread, every knot and every place where threads part or meet. */
  const weave = (at: Laid): void => {
    const c = new Cloud(12_000), old = new Set([...threads.values()].map((t) => t.obj)), had = new Set(threads.keys()), keep = new Map<string, Thread>(), begun = now();
    const thread = (k: string, of: readonly UniverseId[]): number => { const t = threads.get(k) ?? { obj: number(`thread ${k}`), of, born: begun + (first ? 200 : 0), set: '' }; keep.set(k, t); return t.obj; };
    for (const { s, from, to, at: isle } of at.hung.values()) {
      const me = at.hung.get(s.u)!, own = thread(s.u, [s.u]), kin = s.joins.filter((j) => (j.kind === 'fork' || j.kind === 'converge') && at.hung.has(j.from)), founding = kin.filter((j) => j.into === (s.knots[0]?.commit ?? s.tips[0])), hue = founding[0] ? HUE[founding[0].kind] : PALE, foot = add(isle, [0, -8.4, 0]);
      if (founding.length === 0) spin(c, bend(at.source, at.along(me, from), 6 - at.source[1] * 0.45), own, () => PALE, { fibres: 2, strength: 0.8 });
      // Where it is spoken from more than one place it runs apart again until somebody ties it.
      const past = s.tips.map((t) => reach(t, s)), split = s.tips.length > 1, common = split ? s.knots.filter((k) => past.every((p) => p.has(k.commit))) : s.knots, parts = split ? at.point(s.u, common[common.length - 1]?.commit ?? s.knots[0]?.commit ?? null) : at.along(me, to);
      const line: Vec3[] = [], steps = 40; for (let i = 0; i <= steps; i++) line.push(at.along(me, from + (to - from) * (i / steps)));
      if (split) while (line.length > 2 && line[line.length - 1]![1] > parts[1]) line.pop(); else line.push(...bend(parts, foot, 2.2, 10).slice(1));
      spin(c, line, own, (t) => mix3(hue, PALE, smooth(t * 3.2)), { fibres: s.how === 'converge' ? 4 : 3 });
      const arm = (i: number): Vec3 => { const n = s.tips.length, x = (i - (n - 1) / 2) * 6.5; return add(foot, [Math.cos(me.way) * x, -0.5, -Math.sin(me.way) * x]); };
      if (split) s.tips.slice(0, 5).forEach((_, i) => spin(c, bend(parts, arm(i), 4, 20), own, (t) => mix3(PALE, [1, 0.72, 0.3], smooth(t)), { fibres: 2 }));
      const most = 48, every = Math.max(1, Math.ceil(s.knots.length / most));
      s.knots.forEach((k, i) => {
        if (i % every !== 0 && !k.play && i !== s.knots.length - 1) return;
        const side = split ? past.findIndex((p) => p.has(k.commit)) : -1, lone = split && !past.every((p) => p.has(k.commit));
        const p = lone ? add(parts, add(arm(Math.max(0, side)), parts, -1), Math.min(1, Math.max(0.35, (k.depth - depthOf(common[common.length - 1]?.commit ?? k.commit)) / 3))) : at.point(s.u, k.commit);
        knot(c, p, own, mix3(hue, PALE, 0.7), k.play, Math.round((i / Math.max(1, s.knots.length)) * 240), i === s.knots.length - 1 ? 1.35 : 1);
      });
      for (const j of s.joins) {
        const other = at.hung.get(j.from); if (!other) continue; const a = at.point(j.from, plv.store.commits.has(j.at) ? j.at : null), b = at.point(s.u, j.into), k = `${s.u} ${j.from} ${j.into} ${j.kind}`, obj = thread(k, [s.u, j.from]), near = other.family === me.family, strong = j.kind === 'fork' || j.kind === 'converge';
        const path = near ? bend(a, b, Math.max(5, Math.min(16, Math.abs(b[1] - a[1]) * 0.55 + 3))) : bend(a, b, 34, 60);
        spin(c, path, obj, (t) => mix3(PALE, HUE[j.kind], smooth(t * 2.6)), strong ? { fibres: 3, strength: 1.15 } : { fibres: 1, strength: 0.8 });
        knot(c, a, obj, HUE[j.kind], false, 0, 1.5); knot(c, b, obj, HUE[j.kind], false, 250, 1.7);
      }
    }
    // Two that have come to say the same thing: a line as fine as a hair, from one to the other.
    for (const [a, b] of met) { const x = at.hung.get(a), y = at.hung.get(b); if (x && y) spin(c, bend(add(x.at, [0, 3, 0]), add(y.at, [0, 3, 0]), 7), thread(`met ${a} ${b}`, [a, b]), () => [1, 0.97, 0.88], { fibres: 1, strength: 1.2, step: 0.8 }); }
    scene.replace(old, c); threads.clear(); for (const [k, t] of keep) threads.set(k, t);
    for (const k of had) if (!keep.has(k)) app.renderer.setObject(number(`thread ${k}`), { dissolve: 1 });
    changed = true;
  };
  /** Commits of a strand's own that a tip stands on. */
  const reach = (tip: Hex, s: Strand): ReadonlySet<Hex> => { const own = new Set(s.knots.map((k) => k.commit)), seen = new Set<Hex>(), at = [tip]; while (at.length) { const id = at.pop()!; if (seen.has(id) || !own.has(id)) continue; seen.add(id); at.push(...(plv.store.commits.get(id)?.parents ?? [])); } return seen; };

  const measure = (): void => {
    const graph = plv.loom(), then = now(); strands = graph.strands; met = graph.met;
    laid = layOut(strands, depthOf, wide ? WIDE : TALL, columns);
    origin.at = laid.source; app.renderer.setObject(number('one'), { m: [1, 0, 0, 0, 0, 1, 0, origin.at[1], 0, 0, 1, 0] });
    const names = new Map<string, number>(); for (const s of strands) names.set(s.name, (names.get(s.name) ?? 0) + 1);
    for (const x of laid.hung.values()) {
      const u = x.s.u; let i = isles.get(u);
      if (!i) {
        const tag = h('button', { type: 'button', class: 'tag', hidden: true, onclick: () => choose(u) }); tags.append(tag);
        // Somebody else's universe comes in out of the dark. One begun here is simply there, where its thread ends.
        const drift = !first && !plv.card(u).mine && !ui.reducedMotion;
        isles.set(u, i = { u, obj: number(`isle ${u}`, PARTS), key: '', dirty: true, there: false, at: x.at, from: drift ? add(x.at, [Math.cos(x.way) * 105 - Math.sin(x.way) * 60, 62, -Math.sin(x.way) * 105 - Math.cos(x.way) * 60]) : x.at, to: x.at, way: x.way, moved: then, born: 0, lit: 0, set: '', tag, w: 0, h: 0, slot: 0, words: '' });
        if (drift) i.moved = then + 300;
      } else { if (dist(i.to, x.at) > 0.01) { i.from = i.at; i.to = x.at; i.moved = then; } i.way = x.way; i.dirty = true; }
      const c = plv.card(u), small = [u === app.u ? 'you are here' : c.mine ? 'yours' : '', (names.get(c.name) ?? 0) > 1 && !c.mine ? plv.who(c.keepers[0]?.key ?? '').mark : '', x.s.tips.length > 1 ? `spoken from ${x.s.tips.length} places` : '', x.s.tips.length === 0 ? 'only its name' : ''].filter(Boolean).join(', '), words = `${c.name}\n${small}`;
      if (words !== i.words) { i.words = words; i.w = 0; i.tag.replaceChildren(c.name, ...(small ? [h('small', {}, small)] : [])); }
    }
    const pattern = JSON.stringify([[...laid.hung.values()].map((x) => [x.s.u, x.s.tips, x.at.map(Math.round), x.s.knots.length, x.s.joins.length]), met]);
    if (pattern !== woven) { woven = pattern; weave(laid); if (!first && !free) aim(true); }
    count.textContent = many(strands.length, 'universe'); first = false;
  };
  const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  /** Paints the next island that has changed, a little in each frame: where you are first, then whatever hangs nearest the eye. */
  const paintNext = (until: number): void => {
    if (!work) {
      const eye = eyeAt(), due = [...isles.values()].filter((i) => i.dirty).sort((a, b) => Number(b.u === app.u) - Number(a.u === app.u) || dist(a.to, eye) - dist(b.to, eye))[0];
      if (!due) return; due.dirty = false; work = { isle: due, run: paintIsle(due) };
    }
    try { while (now() < until) if (work.run.next().done) { work = null; return; } } catch (e) { work = null; if (!(e instanceof Refusal)) reportError(e); }
  };
  /** Scans the painters have been given. An island that was drawn without one of them is drawn again. */
  const hung = new Set<Hex>(), scansOn = (p: Place): readonly Hex[] => [...new Set([...p.sites.map((s) => s.params['scan']), ...p.beings.map((b) => b.look['scan'])].flatMap((v) => { const s = scanOf(v); return s ? [s.hash] : []; }))];
  app.onScan((hash, is) => { if (is && !hung.has(hash)) { hung.add(hash); for (const i of isles.values()) i.dirty = true; } });
  function* paintIsle(i: Isle): Generator<void, void> {
    let place: Place | null = null;
    try { place = plv.place(i.u, i.u === app.u ? app.place : undefined); } catch (e) { if (!(e instanceof Refusal)) throw e; }
    const from = place ? scansOn(place) : []; for (const x of from) if (!hung.has(x)) void app.hang(x);
    const k = place ? [place.id, place.hash, place.sites.map((s) => `${s.focus}${s.side?.i ?? ''}`).join(), from.filter((x) => hung.has(x)).join()].join('|') : `blank ${i.u}`; if (k === i.key) return;
    yield;
    let b = baked.get(k); if (!b) { b = place ? yield* bake(place, app.quality) : blank(i.u); baked.set(k, b); if (baked.size > 60) baked.delete(baked.keys().next().value!); }
    const c = new Cloud(1024); b.forEach((p, n) => { const from = c.n; c.append(p); c.obj.fill(i.obj + n, from, c.n); });
    const fresh = i.key === '', objs = new Set(Array.from({ length: PARTS }, (_, n) => i.obj + n)); if (fresh) scene.append(c); else scene.replace(objs, c);
    i.key = k; i.there = true; if (fresh) i.born = now(); i.set = ''; changed = true;
  }

  // ── the eye ──
  const eye: Eye = { yaw: 0, pitch: SEEN_DOWN, dist: 200, x: 0, y: 50, z: 0 }, goal: Eye = { ...eye };
  let drift = 0, diving: { readonly u: UniverseId; readonly at: number } | null = null, spinning = 0, touched = 0, free = false, room: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  const axes = (e: Eye): { readonly right: Vec3; readonly up: Vec3; readonly back: Vec3 } => { const c = Math.cos(e.yaw), s = Math.sin(e.yaw), p = Math.cos(e.pitch), q = Math.sin(e.pitch); return { right: [c, 0, -s], up: [-s * q, p, -c * q], back: [s * p, q, c * p] }; };
  const size = (): { readonly w: number; readonly h: number } => { const f = el.offsetParent ?? el.parentElement; return { w: f?.clientWidth || innerWidth, h: f?.clientHeight || innerHeight }; };
  /** What of the canvas is left to look at: below the words at the top, above the bar, and beside or above an open sheet. */
  const clear = (): Box => {
    const { w, h: high } = size(), at = el.getBoundingClientRect(), sheet = document.querySelector<HTMLElement>('#sheets .sheet:not([hidden]):not(.going)'), b: Box = { x0: 0, y0: headHigh, x1: at.width || w, y1: at.height || high };
    if (sheet) { if (sheet.offsetWidth < w * 0.8) b.x1 = Math.min(b.x1, w - sheet.offsetWidth); else b.y1 = Math.min(b.y1, high - sheet.offsetHeight); }
    head.hidden = b.y1 - b.y0 < 380; if (head.hidden) b.y0 = 0; if (b.y1 - b.y0 < 90) b.y1 = b.y0 + 90; return b;
  };
  let centre = { x: 0, y: 0 }, headHigh = 90;
  const eyeAt = (e: Eye = eye): Vec3 => { const { right, up, back } = axes(e), k = (2 * e.dist * Math.tan(FOV / 2)) / size().h; return add(add(add([e.x, e.y, e.z], back, e.dist), right, -centre.x * k), up, centre.y * k); };
  /** Puts the eye where all these can be seen, each with room round it for its name. */
  const fit = (points: readonly (readonly [Vec3, number])[], yaw: number, pitch: number): Eye => {
    const { h: high } = size(), b = clear(), f = high / 2 / Math.tan(FOV / 2), e: Eye = { yaw, pitch, dist: 120, x: 0, y: 0, z: 0 }, { right, up, back } = axes(e), dotp = (a: Vec3, c: Vec3): number => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    const all = points.length ? points : [[[0, 0, 0], 40] as const], mid = all.reduce<Vec3>((s, [p]) => add(s, p, 1 / all.length), [0, 0, 0]); [e.x, e.y, e.z] = mid;
    const W = Math.max(60, b.x1 - b.x0 - 24), H = Math.max(60, b.y1 - b.y0 - 24);
    for (let n = 0; n < 24; n++) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [p, r] of all) { const d = add(p, [e.x, e.y, e.z], -1), z = Math.max(8, e.dist - dotp(d, back)), x = (dotp(d, right) * f) / z, y = (-dotp(d, up) * f) / z, q = (r * f) / z; x0 = Math.min(x0, x - q); x1 = Math.max(x1, x + q); y0 = Math.min(y0, y - q * 0.75); y1 = Math.max(y1, y + q * 1.15); }
      const k = e.dist / f, dx = ((x0 + x1) / 2) * k, dy = (-(y0 + y1) / 2) * k; [e.x, e.y, e.z] = add(add([e.x, e.y, e.z], right, dx * 0.9), up, dy * 0.9);
      e.dist = Math.min(900, Math.max(24, e.dist * (1 + (Math.max((x1 - x0) / W, (y1 - y0) / H) - 1) * 0.8)));
    }
    return e;
  };
  const wrap = (a: number, near: number): number => a - Math.round((a - near) / (2 * Math.PI)) * 2 * Math.PI;
  /** Turns the eye to what matters now: what is chosen, else the family you are in, else everything. */
  const aim = (move: boolean): void => {
    if (!laid) return; const home = laid.hung.get(app.u) ?? [...laid.hung.values()][0]; if (!home) return;
    let to: Eye;
    if (chosen) {
      const at = chosen.flatMap((u) => laid!.hung.get(u) ?? []); if (at.length === 0) return;
      const alone = at.length === 1, way = alone ? at[0]!.way : at.length === 2 && at[0]!.family !== at[1]!.family ? Math.atan2(at[0]!.at[0] + at[1]!.at[0], at[0]!.at[2] + at[1]!.at[2]) : at[0]!.way;
      to = fit(at.map((x) => [x.at, alone ? 13 : 14] as const), way + (alone ? 0.18 : 0), alone ? 0.36 : SEEN_DOWN);
    } else {
      const all = whole || (wide && laid.families.length < 7), points = [...laid.hung.values()].filter((x) => all || x.family === home.family).map((x) => [x.at, 13] as const);
      to = fit([...points, [laid.source, all ? 6 : 1]], home.way + (all ? 0.22 : 0), all ? (wide ? 0.33 : 0.62) : SEEN_DOWN);
    }
    free = false; room = clear(); Object.assign(goal, to, { yaw: wrap(to.yaw, eye.yaw) }); spinning = 0; if (!move || ui.reducedMotion) Object.assign(eye, goal);
  };

  // ── hands ──
  const canvas = document.getElementById('world') as HTMLCanvasElement, fingers = new Map<number, { x: number; y: number }>();
  let down: { readonly x: number; readonly y: number } | null = null, span = 0;
  const where = (e: { readonly clientX: number; readonly clientY: number }): { x: number; y: number } => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const nearestTo = (x: number, y: number, reachPx: number): Isle | null => {
    let best: Isle | null = null, least = Infinity; const at = eyeAt(), f = size().h / 2 / Math.tan(FOV / 2);
    for (const i of isles.values()) { const p = app.renderer.project(i.at); if (!p.shown) continue; const deep = dist(at, i.at), r = Math.max(reachPx, (R * f) / deep), d = Math.hypot(p.x - x, p.y - y) / r; if (d < 1.05 && d * deep < least) { least = d * deep; best = i; } }
    return best;
  };
  /** Nearer by a factor, toward what is under the fingers. Close enough over an island, you come down in it. */
  const nearer = (k: number, x: number, y: number): void => {
    if (diving) return; touched = now(); free = true; const i = k > 1 ? nearestTo(x, y, 90) : null;
    if (i) { const t = 1 - Math.pow(1 / k, 1.7); goal.x += (i.at[0] - goal.x) * t; goal.y += (i.at[1] - goal.y) * t; goal.z += (i.at[2] - goal.z) * t; }
    goal.dist = Math.min(620, Math.max(17, goal.dist / k));
    if (i && goal.dist < 25 && dist([goal.x, goal.y, goal.z], i.at) < 7) descend(i.u);
  };
  const descend = (u: UniverseId): void => {
    if (diving) return; const c = plv.card(u); if (c.places.length === 0) { goal.dist = 34; ui.tell(plv.acts(u).find((a) => a.act === 'walk')?.need ?? `There is nowhere in ${c.name} to stand yet.`, { tone: 'refused' }); return; }
    ui.closeSheet(); goal.dist = 11; goal.pitch = 0.5; diving = { u, at: now() + (ui.reducedMotion ? 0 : 520) };
  };
  const on: readonly (readonly [string, (e: never) => void])[] = [
    ['pointerdown', (e: PointerEvent) => { const p = where(e); fingers.set(e.pointerId, p); try { canvas.setPointerCapture(e.pointerId); } catch { /* It has gone already. */ } spinning = 0; touched = now(); down = fingers.size === 1 ? p : null; if (fingers.size === 2) span = gap(); }],
    ['pointermove', (e: PointerEvent) => {
      const was = fingers.get(e.pointerId); if (!was) return; const p = where(e), dx = p.x - was.x, dy = p.y - was.y; touched = now();
      if (down && Math.hypot(p.x - down.x, p.y - down.y) > 8) down = null;
      if (fingers.size === 1) { if (!down) { free = true; const k = dx * -0.0062; goal.yaw += k; eye.yaw += k; goal.pitch = Math.min(1.3, Math.max(0.06, goal.pitch + dy * 0.004)); eye.pitch = goal.pitch; spinning = k * 0.5 + spinning * 0.5; } fingers.set(e.pointerId, p); return; }
      const { right, up } = axes(goal), k = (goal.dist * Math.tan(FOV / 2)) / size().h; [goal.x, goal.y, goal.z] = add(add([goal.x, goal.y, goal.z], right, -dx * k), up, dy * k);
      fingers.set(e.pointerId, p); const s = gap(), m = middle(); if (span > 10 && s > 10) nearer(s / span, m.x, m.y); span = s;
    }],
    ['pointerup', (e: PointerEvent) => { const p = where(e); fingers.delete(e.pointerId); if (fingers.size === 1) { spinning = 0; } if (down) { const i = nearestTo(p.x, p.y, 26); if (i) choose(i.u); else if (chosen) { ui.closeSheet(); } } down = null; if (now() - touched > 90) spinning = 0; }],
    ['pointercancel', (e: PointerEvent) => { fingers.delete(e.pointerId); down = null; }],
    ['wheel', (e: WheelEvent) => { e.preventDefault(); const p = where(e); nearer(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 24 : 1))) * 0.0026), p.x, p.y); }],
    ['keydown', (e: KeyboardEvent) => {
      const k = e.key, b = clear(), turn = { ArrowLeft: -0.28, ArrowRight: 0.28 }[k], tip = { ArrowUp: 0.14, ArrowDown: -0.14 }[k];
      if (turn !== undefined) goal.yaw += turn; else if (tip !== undefined) goal.pitch = Math.min(1.3, Math.max(0.06, goal.pitch + tip)); else if (k === '+' || k === '=') nearer(1.25, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); else if (k === '-') nearer(0.8, 0, 0); else return;
      e.preventDefault(); touched = now(); free = true;
    }],
  ];
  const gap = (): number => { const [a, b] = [...fingers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const middle = (): { x: number; y: number } => { const [a, b] = [...fingers.values()]; return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a ?? { x: 0, y: 0 }; };

  // ── a frame ──
  let before = 0, labelled = 0, roomAt = 0, rested = 0;
  const frame = (t: number): void => {
    const dt = Math.min(0.25, Math.max(0.001, (t - before) / 1000)); before = t; if (!laid) return;
    const turned = size().w / Math.max(1, size().h) > 0.95; if (turned !== wide) { wide = turned; measure(); aim(true); }
    const b = clear(), s = size(); if (!free && t - roomAt > 250) { roomAt = t; if (Math.abs(b.x1 - room.x1) + Math.abs(b.y1 - room.y1) + Math.abs(b.y0 - room.y0) > 6) aim(true); }
    const want = { x: (b.x0 + b.x1) / 2 - s.w / 2, y: (b.y0 + b.y1) / 2 - s.h / 2 }, k = 1 - Math.exp(-dt * (diving ? 7 : 4.2)), k2 = 1 - Math.exp(-dt * 8);
    centre = { x: centre.x + (want.x - centre.x) * k2, y: centre.y + (want.y - centre.y) * k2 };
    if (fingers.size === 0) { if (Math.abs(spinning) > 1e-4) { goal.yaw += spinning; spinning *= Math.exp(-dt * 3.2); } }
    // Left alone it sways a little, enough to be seen in the round.
    const idle = !ui.reducedMotion && now() - touched > 2500 ? smooth((now() - touched - 2500) / 3000) * 0.05 * Math.sin(t / 5200) : 0;
    for (const x of ['yaw', 'pitch', 'x', 'y', 'z'] as const) eye[x] += (goal[x] - eye[x]) * k; eye.dist *= Math.pow(goal.dist / eye.dist, k); drift += (idle - drift) * k;
    if (diving && now() >= diving.at) { const { u } = diving; diving = null; void app.enter(u).catch((e: unknown) => { ui.wrong(e); if (shown) aim(true); }); if (!shown) return; }
    // A third of a frame at most, however long frames are here.
    // A long piece is followed by a rest as long, so that what the eye sees keeps moving.
    if (fingers.size === 0 && now() > rested) { const a = now(); paintNext(a + Math.max(6, Math.min(80, dt * 330))); if (now() - a > 30) rested = now() * 2 - a; }
    if (changed) { app.renderer.setCloud(scene); changed = false; }
    const near = chosen ? new Set(chosen) : null, clock1 = now();
    for (const th of threads.values()) {
      const grown = ui.reducedMotion ? 1 : smooth((clock1 - th.born) / 1700), dim = near && !th.of.some((u) => near.has(u)) ? 0.3 : 1, set = `${grown.toFixed(3)} ${dim}`; if (set === th.set) continue;
      th.set = set; app.renderer.setObject(th.obj, { dissolve: 1 - grown, alpha: dim });
    }
    for (const i of isles.values()) {
      const on1 = i.there ? (ui.reducedMotion ? 1 : Math.min(1, (clock1 - i.born) / 1500)) : 0, go = ui.reducedMotion ? 1 : smooth((clock1 - i.moved) / 2600), lit = near?.has(i.u) ? 1 : 0;
      i.at = go >= 1 ? i.to : mix3(i.from, i.to, go); i.lit += (lit - i.lit) * k2;
      const set = `${on1.toFixed(3)} ${go.toFixed(3)} ${i.way.toFixed(3)} ${i.lit.toFixed(2)}`, still = set === i.set; i.set = set;
      const c = Math.cos(i.way), sn = Math.sin(i.way), m = [c, 0, sn, i.at[0], 0, 1, 0, i.at[1], -sn, 0, c, i.at[2]], beat = 0.5 + 0.46 * Math.sin(t / 900 + i.obj);
      if (!still) for (let n = 0; n < 3; n++) app.renderer.setObject(i.obj + n, { ...condense(on1, n === 0 ? 1 : n === 1 ? 0.6 : 0.36), m, highlight: i.lit * 0.16 });
      for (let n = 3; n < PARTS; n++) app.renderer.setObject(i.obj + n, { ...(still ? {} : { m }), dissolve: 1 - on1 * (n === 3 ? beat : 1 - beat), focus: 0.8 });
    }
    const e: Eye = { ...eye, yaw: eye.yaw + drift }, from = eyeAt(e), { back } = axes(e); app.renderer.render({ eye: from, at: add(from, back, -1), fov: FOV }, NIGHT, t / 1000);
    if (t - labelled > 30) { labelled = t; name(b, from); }
    if (companyBody?.isConnected && t - companyAt > 1000) { companyAt = t; tellCompany(); }
  };
  /** Names go where there is room: first what is chosen, where you are and what is yours, then whatever is nearest. One that would lie over another waits. */
  const name = (b: Box, from: Vec3): void => {
    const f = size().h / 2 / Math.tan(FOV / 2), taken: Box[] = head.hidden ? [] : [{ x0: 0, y0: 0, x1: Math.max(count.parentElement!.offsetWidth, key.offsetWidth) + 36, y1: headHigh }], out: { i: Tagged; x: number; y: number; r: number; deep: number; rank: number }[] = [], time = now();
    const see = (i: Tagged, r: number, first1: number, there: boolean): void => { const p = app.renderer.project(i.at), deep = dist(from, i.at); if (there && p.shown && p.x > b.x0 - 10 && p.x < b.x1 + 10 && p.y > b.y0 - 10 && p.y < b.y1 + 10) out.push({ i, x: p.x, y: p.y, r: (r * f) / deep, deep, rank: first1 * 1e4 + deep - (i.tag.hidden ? 0 : 12) }); else i.tag.hidden = true; };
    for (const i of isles.values()) see(i, R, chosen?.includes(i.u) ? 0 : i.u === app.u ? 1 : 2, time - i.moved > 900);
    see(origin, 3, 3, !chosen);
    out.sort((p, q) => p.rank - q.rank);
    const disc = ({ x, y, r }: { x: number; y: number; r: number }): Box => ({ x0: x - r * 0.72, y0: y - r * 0.4, x1: x + r * 0.72, y1: y + r * 0.42 }), discs = out.filter((o) => o.i !== origin).map(disc);
    if (chosen) taken.push(...out.filter((o) => o.rank < 9000).map(disc));
    for (const o of out) {
      const { i, x, y, r, deep, rank } = o;
      // What hangs behind another island, or only just shows round it, goes without a name until it comes out.
      if (rank > 9000 && out.some((q) => q.deep < deep - 4 && q.i !== origin && Math.abs(q.x - x) < q.r * 0.75 && Math.abs(q.y - y) < q.r * 0.55)) { i.tag.hidden = true; continue; }
      if (!i.w) { i.tag.hidden = false; i.w = i.tag.offsetWidth; i.h = i.tag.offsetHeight; }
      const across = i.w, high = i.h, spots: readonly (readonly [number, number])[] = [[x - across / 2, y + r * 0.86], [x - across / 2, y - r * 0.62 - high], [x + r * 0.95, y - high / 2], [x - r * 0.95 - across, y - high / 2]]; let put: Box | null = null;
      for (const over of rank < 2e4 ? [discs, []] : [discs]) for (const n of [i.slot, 0, 1, 2, 3]) {
        if (put) break; const at = spots[n]!, x0 = Math.max(b.x0 + 4, Math.min(b.x1 - 4 - across, at[0])), box: Box = { x0, y0: at[1], x1: x0 + across, y1: at[1] + high };
        if (Math.abs(x0 - at[0]) <= across * 0.4 && box.y0 >= b.y0 && box.y1 <= b.y1 && !taken.some((q) => meets(q, box)) && !over.some((q) => meets(q, box))) { put = box; i.slot = n; }
      }
      i.tag.hidden = !put; if (put) { taken.push(put); i.tag.style.transform = `translate(${Math.round(put.x0)}px,${Math.round(put.y0)}px)`; }
    }
  };

  // ── what is said of a universe ──
  let switching = false, companyBody: HTMLElement | null = null, companyAt = 0;
  /** A sheet about these universes. While it is open the eye stays with them. */
  const lay = (title: string, us: readonly UniverseId[], body: readonly Child[], foot: readonly Child[] = []): void => {
    switching = true; try { ui.sheet(title, body, { foot, onClose: () => { if (switching || !shown) return; chosen = null; aim(true); } }); } finally { switching = false; }
    // On a phone a sheet about a place leaves room to see it.
    const at = us.length ? document.querySelector<HTMLElement>('#sheets .sheet:not([hidden]):not(.going)') : null; if (at && at.offsetWidth > size().w * 0.8) at.style.maxHeight = '62%';
    chosen = us.length ? us : null; whole = false; aim(true);
  };
  const nameOf = (u: UniverseId): string => strands.find((s) => s.u === u)?.name ?? 'a universe not met here';
  const linkTo = (u: UniverseId): Child => (isles.has(u) ? h('button', { type: 'button', class: 'name', onclick: () => choose(u) }, nameOf(u)) : nameOf(u));
  const joined = (us: readonly UniverseId[]): Child[] => us.flatMap((u, i): Child[] => [i === 0 ? '' : i === us.length - 1 ? ' and ' : ', ', linkTo(u)]);
  const refused = (e: unknown): void => ui.wrong(e);
  /** One of the engine's acts, with what stands in its way where something does. */
  const doing = (a: Act, kind: 'plain' | 'main' | 'quiet' = 'plain', label = a.label, run?: () => void | Promise<void>): Child[] => {
    const b = ui.button(label, run ?? (() => app.act(a)), { kind, title: a.means }); if (!a.ready) b.setAttribute('aria-disabled', 'true');
    return [b, a.ready || !a.need ? null : h('p', { class: 'need' }, a.need)];
  };
  const choose = (u: UniverseId): void => { try { openCard(u); } catch (e) { refused(e); } };

  function openCard(u: UniverseId): void {
    const c = plv.card(u), s = strands.find((x) => x.u === u), acts = plv.acts(u), of = (k: Act['act']): readonly Act[] => acts.filter((a) => a.act === k), walks = of('walk'), others = strands.filter((x) => x.u !== u), main = walks[0], fork = of('fork')[0], share = of('share')[0];
    const how = c.how === 'fork' ? ['Parted from ', ...joined(c.from), '.'] : c.how === 'converge' ? [...joined(c.from), ' became one here.'] : ['It began by itself, from nothing but the grammar every world shares.'];
    const keepers = c.mine && c.keepers.length === 1 ? ['Kept by you.'] : ['Kept by ', ...c.keepers.flatMap((k, i): Child[] => [i === 0 ? '' : i === c.keepers.length - 1 ? ' and ' : ', ', k.name, ' ', h('span', { class: 'mark' }, plv.who(k.key).mark), k.present || c.missing > 0 ? '' : ' (named as keeper, has never spoken here)']), '.'];
    const counts = [many(c.commits, 'commit'), many(c.facts, 'claim'), c.open ? many(c.open, 'open paradox', 'open paradoxes') : '', c.held ? `${c.held} let stand` : '', c.missing ? `${c.missing} commits still to come` : ''].filter(Boolean);
    const runs = strands.flatMap((x) => (kin(u, x.u) || x.u === u ? x.knots.filter((k) => k.play).map((k) => ({ ...k, u: x.u, name: x.name })) : []));
    const history = [...(s?.knots ?? [])].reverse(), view = c.mine && c.asks > 0 ? plv.view(u) : null, elsewhere = c.mine && share ? share : null;
    lay(c.name, [u], [
      c.why ? h('p', { class: 'says' }, c.why) : null,
      h('p', { class: 'note' }, ...how, ' ', ...keepers),
      c.sealed ? h('p', { class: 'note' }, 'The keys of its voices are public phrases, so this page holds it still. Change anything in it and a branch of your own begins.') : c.public ? h('p', { class: 'note' }, 'Its keys are public. Anyone can change it.') : null,
      h('p', { class: 'meta' }, u === app.u ? 'You are here. ' : '', `${counts.join(', ')}.`),
      (s?.tips.length ?? 0) > 1 ? h('p', { class: 'note' }, `It has been spoken from ${s!.tips.length} places at once and is not tied together yet. The next thing its keeper says here ties it.`) : null,
      view ? h('div', { class: 'part' }, h('h3', {}, 'What others ask to change about how it is read'), h('ul', { class: 'list' }, ...view.asks.slice(0, 12).map((a) => h('li', {}, h('p', { class: 'says' }, a.says), h('div', { class: 'row' }, ui.button('Allow it', () => { app.land(plv.say(u, [{ op: 'ratify', u, dots: [a.dot] }], { note: 'Allowed.' }), 'It counts here now.'); openCard(u); })))))) : null,
      h('div', { class: 'acts' }, ...walks.slice(1).flatMap((a) => doing(a)), ...acts.filter((a) => a.act === 'say' || a.act === 'propose').flatMap((a) => doing(a)),
        u !== app.u && app.session ? ui.button('Open a way to it where I stand', () => { app.openRift(u); }, { title: 'A rift is raised beside you, and this universe shows through it.' }) : null),
      others.length > 0 ? part(ui, 'With another universe', true, h('p', { class: 'note' }, 'Compare them, bring one into the other, or let two strangers touch.'), h('ul', { class: 'list' }, ...ranked(u, others).map((x) => h('li', {}, h('button', { type: 'button', class: 'word', style: 'display:block;width:100%;text-decoration:none', onclick: () => { try { openPair(u, x.u); } catch (e) { refused(e); } } }, h('span', { class: 'says' }, x.name), h('span', { class: 'meta', style: 'display:block' }, relation(u, x.u))))))) : null,
      runs.length > 0 ? part(ui, `${many(runs.length, 'run')} walked here and nearby`, false, h('ul', { class: 'list' }, ...runs.slice(-20).reverse().map((r) => runLine(u, r)))) : null,
      history.length > 0 ? part(ui, `Its own ${many(history.length, 'commit')}`, false, h('p', { class: 'note' }, 'Nothing said is ever taken out. To go back, begin a branch from an earlier moment.'), historyOf(u, history)) : null,
      part(ui, 'Hand it on', false, h('div', { class: 'acts' },
        ui.button('Copy this universe', () => openCopy(u)), c.places.length > 0 ? ui.button('Take this place as splats', () => takeAway(app, u), { title: 'A file that splat viewers and other tools open.' }) : null, ...(elsewhere ? doing(elsewhere) : share ? doing(share) : []),
        host.pod ? ui.button('Keep it in my pod', async () => { const r = await host.pod!.publish(plv.publishArgs(u)); ui.tell(r.says, { tone: r.ok ? 'good' : 'refused' }); }) : null)),
    ], [...(main ? doing(main, 'main', walks.length > 1 ? main.label : main.label) : []), ...(fork ? doing(fork) : [])]);
  }
  function openOrigin(): void {
    const kinds = laid?.families.length ?? 0;
    lay('Where they all begin', [], [h('p', { class: 'lede' }, 'Every universe starts from one commit, and it is the same one everywhere.'),
      h('p', { class: 'says' }, 'It says only what has to hold wherever anything is said at all: nothing lies inside itself, nobody dies before they are born, what led to a thing did not come after it. It names no world and no people.'),
      h('p', { class: 'note' }, `That is why two strangers can be read side by side, and brought together, without anyone having planned it. ${kinds > 1 ? `The ${many(strands.length, 'universe')} here come from ${kinds} beginnings that knew nothing of each other.` : ''}`)]);
  }
  const family = (u: UniverseId): number => laid?.hung.get(u)?.family ?? -1;
  const kin = (a: UniverseId, b: UniverseId): boolean => a !== b && family(a) === family(b);
  /** Those it parted from and those that parted from it come first, then the rest of its family, then strangers. */
  const ranked = (u: UniverseId, xs: readonly Strand[]): readonly Strand[] => { const near = (x: Strand): number => { const me = strands.find((s) => s.u === u); return me?.joins.some((j) => j.from === x.u) || x.joins.some((j) => j.from === u) ? 0 : kin(u, x.u) ? 1 : 2; }; return [...xs].sort((a, b) => near(a) - near(b) || a.lane - b.lane); };
  const relation = (u: UniverseId, v: UniverseId): string => {
    const a = strands.find((s) => s.u === u), b = strands.find((s) => s.u === v), j = [...(a?.joins ?? []).filter((x) => x.from === v), ...(b?.joins ?? []).filter((x) => x.from === u)].map((x) => x.kind);
    if (met.some(([x, y]) => (x === u && y === v) || (x === v && y === u))) return 'they say the same thing now';
    if (a?.joins.some((x) => x.from === v && x.kind === 'fork')) return 'what it parted from'; if (b?.joins.some((x) => x.from === u && x.kind === 'fork')) return 'parted from it';
    return j.includes('converge') ? 'already brought together once' : j.includes('contact') ? 'strangers who have touched' : j.includes('carry') ? 'something was carried between them' : kin(u, v) ? 'they share a past' : 'a stranger: they share only the grammar';
  };
  const historyOf = (u: UniverseId, all: readonly Strand['knots'][number][]): HTMLElement => {
    const line = (k: Strand['knots'][number]): HTMLElement => h('li', {}, h('p', { class: 'says' }, k.note || 'Said without a word about why.'), h('p', { class: 'meta' }, plv.who(k.author).name, ' ', h('span', { class: 'id' }, k.commit.slice(0, 8)), k.play ? ', in a run' : ''),
      ui.button('Begin a branch from here', async () => {
        const got = await ui.ask('A branch from an earlier moment', [{ id: 'name', label: 'What is it called?', need: true }, { id: 'why', label: 'What is otherwise there?' }], 'Begin it', `It has everything ${nameOf(u)} had up to "${k.note.slice(0, 80)}", and nothing that came after.`);
        if (got) await app.enter(plv.fork(u, { name: got['name']!, ...(got['why'] ? { why: got['why'] } : {}), at: [k.commit] }));
      }, { kind: 'quiet' }));
    const list = h('ul', { class: 'list' }, ...all.slice(0, 8).map(line)); let at = 8; const more = all.length > 8 ? h('button', { type: 'button', class: 'word', onclick: () => { list.append(...all.slice(at, at += 30).map(line)); if (at >= all.length) more?.remove(); } }, 'Earlier ones') : null;
    return h('div', {}, list, more);
  };
  type Ran = Strand['knots'][number] & { readonly u: UniverseId; readonly name: string };
  /** A run: check that it leads where it says, and take the same steps in another universe to see where the two part. */
  const runLine = (u: UniverseId, r: Ran): HTMLElement => {
    const said = h('p', { class: 'note', role: 'status' }), play = plv.store.commits.get(r.commit)?.play, same = async (onto: UniverseId): Promise<void> => {
      said.textContent = 'Walking it again…'; await new Promise((ok) => setTimeout(ok, 30));
      const t = plv.transplant(r.commit, onto), w = plv.words(onto), n = nameOf(onto);
      said.textContent = t.why ?? (t.same ? `The same steps in ${n} come to the same ending. Nothing that differs there was in their way.` : `The same steps in ${n} part from it after ${clock(t.partsAt ?? 0)}. ${t.differs.slice(0, 3).map((d) => `${w.capital(w.name(d.s))}, ${w.label(d.p)}: ${d.here || 'nothing'} here, ${d.there || 'nothing'} there.`).join(' ')}`);
    };
    return h('li', {}, h('p', { class: 'says' }, r.note || 'A run.'), h('p', { class: 'meta' }, `${plv.who(r.author).name}, in ${r.name}`, play ? `, ${clock(play.ticks)}` : ''), h('div', { class: 'row' },
      ui.button('Check it', async () => { said.textContent = 'Replaying…'; await new Promise((ok) => setTimeout(ok, 30)); const v = plv.verify(r.commit); said.textContent = v.result === 'same' ? `Replayed ${(play?.ticks ?? 0).toLocaleString('en')} ticks: same ending, ${v.claimed.slice(0, 4)}…. This shows these inputs lead here. It does not show who chose them.` : v.why; }),
      r.u !== u ? ui.button(`The same steps in ${nameOf(u)}`, () => same(u)) : strands.some((x) => kin(u, x.u)) ? ui.button('The same steps elsewhere', async () => { const got = await ui.ask('The same steps in another universe', [{ id: 'to', label: 'In which?', need: true, options: strands.filter((x) => kin(u, x.u)).map((x) => ({ value: x.u, label: x.name })) }], 'Walk them there', 'Every step is taken again exactly as it was, and you are told where the two runs part.'); if (got) await same(got['to']!); }) : null), said);
  };

  // ── two universes ──
  function openPair(u: UniverseId, v: UniverseId): void {
    const acts = plv.acts(u).filter((a) => a.on === v), touch = acts.find((a) => a.act === 'contact'), bring = acts.find((a) => a.act === 'converge'), a = plv.card(u), b = plv.card(v), d = plv.compare(u, v), wa = plv.words(u), wb = plv.words(v);
    const line = (w: typeof wa) => (f: Fact): string => `${w.claim(f)}.`;
    lay(`${a.name} and ${b.name}`, [u, v], [
      h('p', { class: 'lede' }, touch ? 'They share no past, only the grammar both began from.' : d.same ? 'They have come to say the same thing.' : `They say ${many(d.shared, 'thing')} in common. ${many(d.onlyA.length, 'claim')} only in ${a.name}, ${d.onlyB.length.toLocaleString('en')} only in ${b.name}.`),
      touch ? h('p', { class: 'note' }, touch.means) : null,
      !d.same && !touch ? part(ui, `Only in ${a.name}`, false, d.onlyA.length ? some(ui, sorted(d.onlyA).map(line(wa)), 'loss') : h('p', { class: 'note' }, 'Nothing.')) : null,
      !d.same && !touch ? part(ui, `Only in ${b.name}`, false, d.onlyB.length ? some(ui, sorted(d.onlyB).map(line(wb)), 'gain') : h('p', { class: 'note' }, 'Nothing.')) : null,
      d.paradoxA.length + d.paradoxB.length > 0 && !touch ? h('p', { class: 'meta' }, `${many(d.paradoxA.length, 'paradox', 'paradoxes')} only in ${a.name}, ${d.paradoxB.length} only in ${b.name}.`) : null,
      bring && !bring.ready ? h('p', { class: 'need' }, bring.need) : null,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'word', onclick: () => openPair(v, u) }, `The other way round: from ${b.name}`), h('button', { type: 'button', class: 'word', onclick: () => choose(u) }, `Back to ${a.name}`)),
    ], [
      ...(touch ? doing(touch, 'main', 'Let them touch', () => touching(touch, u, v)) : []),
      ...(bring?.ready ? [ui.button(touch ? 'What if they became one?' : `See what ${a.name} would gain`, () => openPreview(u, v), { kind: touch ? 'quiet' : 'main' })] : []),
    ]);
  }
  async function touching(a: Act, u: UniverseId, v: UniverseId): Promise<void> {
    const had = new Set(plv.cards().flatMap((c) => c.places.map((p) => `${c.u} ${p.id}`)));
    await app.act(a);
    const at = plv.card(u).mine ? u : app.u, seam = plv.card(at).places.find((p) => !had.has(`${at} ${p.id}`)); if (!shown || !seam) return;
    refresh(); lay(seam.name, [at, v], [h('p', { class: 'lede' }, `${seam.name} is where ${nameOf(at)} and ${nameOf(v)} touch.`), h('p', { class: 'says' }, 'It lies in neither and answers to both. What either world never said about itself, the other says there: its light, its tides, what it takes for a thing to hold.')],
      [ui.button(`Walk in ${seam.name}`, () => app.enter(at, seam.id), { kind: 'main' }), ui.button('Stay on the Loom', () => { ui.closeSheet(); }, { kind: 'quiet' })]);
  }
  function openPreview(u: UniverseId, v: UniverseId): void {
    const x = bringing(app, u, v);
    lay(x.title, [u, v], x.body, [
      ui.button('Bring them together', () => { const r = x.yes(); app.land(r, x.after); refresh(); if (shown) choose(r.u); }, { kind: 'main' }),
      ui.button('Leave them apart', () => openPair(u, v), { kind: 'quiet' }),
    ]);
  }

  // ── handing on and taking in ──
  function openCopy(u: UniverseId): void {
    const c = plv.card(u), m = plv.manifest([u]), standing = (): UniverseId => plv.clean(u, `${c.name}, as it stands`);
    const give = async (w: UniverseId): Promise<void> => {
      const text = plv.copyText([w]); if (await host.copy(text)) { ui.tell(`Copied: ${Math.max(1, Math.round(text.length / 1024)).toLocaleString('en')} KB of text. Whoever pastes it into Take one in has ${m.scans.files === 0 ? 'the whole of it' : `all that is said in it, and can ask you for the ${m.scans.files === 1 ? 'scan' : 'scans'}`}.`, { tone: 'good' }); return; }
      lay(`${nameOf(w)}, as text`, [w], [h('p', { class: 'note' }, 'This page could not reach the clipboard. Select it all and copy it by hand.'), h('textarea', { class: 'raw', readonly: true, rows: '10', 'aria-label': 'The universe as text', value: text, onfocus: (e: Event) => (e.target as HTMLTextAreaElement).select() })]);
    };
    lay(`Copy ${c.name}`, [u], [
      h('p', { class: 'lede' }, `It carries its whole past: ${many(m.commits, 'commit')} by ${many(m.keys, 'voice')}.`),
      m.universes.length > 1 ? h('p', { class: 'note' }, `With it go the universes it came from: ${listed(m.universes.filter((n) => n !== c.name))}.`) : null,
      m.scans.says !== '' ? h('div', { class: 'part' }, h('h3', {}, m.scans.files === 1 ? 'A scan that stays behind' : 'Scans that stay behind'), h('p', { class: 'note' }, m.scans.says),
        plv.shared().includes(u) ? null : h('p', { class: 'note' }, `Your page hands over ${m.scans.files === 1 ? 'the file' : 'the files'} only while ${c.name} is being given out, and it is not.`), plv.shared().includes(u) ? null : h('div', { class: 'row' }, ui.button('Give it out', async () => { await app.give(u, 'whoever is here'); if (plv.shared().includes(u)) openCopy(u); }))) : null,
      m.alarms.length > 0 ? h('div', { class: 'part' }, h('h3', { class: 'no' }, 'Look at these before you hand it to anyone'), some(ui, m.alarms, 'opens', 8)) : null,
      m.takenBack.length > 0 ? h('div', { class: 'part' }, h('h3', {}, 'Taken back since, and still in the history'), h('p', { class: 'note' }, 'Whoever has the copy can read these.'), some(ui, m.takenBack, 'struck', 5)) : h('p', { class: 'note' }, 'Nothing in it has been taken back.'),
    ], [ui.button('Copy all of it', () => give(u), { kind: 'main' }), m.takenBack.length > 0 ? ui.button('Copy only what stands', async () => { const w = standing(); refresh(); await give(w); }, { title: 'Begins a new universe, under your key, that says what still stands and nothing else, and copies that.' }) : null]);
  }
  async function takeIn(text?: string): Promise<void> {
    let given = text;
    if (given === undefined) {
      const found = host.pod ? await host.pod.find().catch(() => []) : [], got = await ui.ask('Take in a universe', [...(found.length > 0 ? [{ id: 'pod', label: 'From your pod', options: [{ value: '', label: 'None of these' }, ...found.map((t, i) => ({ value: String(i), label: `Number ${i + 1}, ${Math.round(t.length / 1024)} KB` }))] }] : []), { id: 'text', label: 'Paste what you were given', long: true, need: found.length === 0 }], 'Take it in', 'Every signature is checked. It comes in beside what is here and changes nothing until you let them touch or bring them together.');
      if (!got) return; given = got['pod'] ? found[Number(got['pod'])] : got['text']; if (!given) return;
    }
    const had = new Set(plv.cards().map((c) => c.u)), r = plv.takeIn(given), fresh = plv.cards().filter((c) => !had.has(c.u)), n = r.added.commits, trouble = [r.parked.length ? `${many(r.parked.length, 'commit')} wait for a past that did not come with them` : '', r.refused.length ? `${r.refused.length} refused: ${r.refused[0]!.why}` : ''].filter(Boolean).join('. ');
    refresh();
    if (n + r.added.heads + r.added.charters === 0) { ui.tell(trouble || 'You have all of that already.', trouble ? { tone: 'refused' } : {}); return; }
    const came = n === 0 ? 'You had all of its past already.' : `${many(n, 'new commit')}, every one checked.`;
    ui.tell(`${fresh.length > 0 ? `${listed(fresh.slice(0, 3).map((c) => c.name))}${fresh.length > 3 ? ' and others' : ''}. ` : ''}${came}${trouble ? ` ${trouble}.` : ''}`, { tone: trouble ? 'refused' : 'good' });
    const last = fresh[fresh.length - 1]; if (last) { chosen = [last.u]; whole = false; aim(true); setTimeout(() => { if (shown && chosen?.[0] === last.u) choose(last.u); }, ui.reducedMotion ? 0 : 3600); }
  }
  /** Where an asking stands, in words. The universe may still be on its way here. */
  const whereIs = (u: UniverseId, place: string): string => { const c = plv.cards().find((x) => x.u === u), p = c?.places.find((x) => x.id === place); return c ? `${p ? `${p.name}, in ` : ''}${c.name}` : 'a universe that is on its way to you'; };
  const cap1 = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
  /** Asks the others on a channel to step in where you stand. They can only begin from what they are given, so it is given with it. */
  async function askOut(r: Road): Promise<void> {
    if (!await app.callMe()) return;
    for (const c of app.company) c.together.withdraw();
    if (app.session?.changed) app.keep();
    const s = app.session; if (!s) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.');
    const given = plv.shared().includes(s.u), alarms = given ? [] : plv.manifest([s.u]).alarms, others = new Set(r.peer.stats().here.flatMap((x) => (x.by && x.by !== plv.me.pub ? [x.by] : []))).size, most = Math.min(3, others);
    const got = await ui.ask('Walk together', most > 1 ? [{ id: 'want', label: 'You set out when', need: true, value: '1', options: ['one of them has said yes', 'two of them have', 'three of them have'].slice(0, most).map((label, i) => ({ value: String(i + 1), label })) }] : [], 'Ask them',
      `They are asked to step in beside you in ${whereIs(s.u, s.place.id)}. It is one world for all of you from then on, and each keeps what they themselves have done.${given ? '' : ` They are given ${plv.card(s.u).name} for it, with all of its past.`}${alarms.length > 0 ? ` Look at this first: something in it looks like a secret. ${alarms.slice(0, 5).join(' ')}` : ''}`);
    if (!got) return; const now1 = app.session; if (!now1 || now1.u !== s.u || now1.place.id !== s.place.id) throw new Refusal('moved-on', 'You are somewhere else by now.', 'Ask again from here.');
    if (!given) plv.share(s.u, true);
    r.together.ask(now1, Number(got['want'] ?? '1')); r.peer.hello(); companySaid = ''; tellCompany();
  }
  const told1 = (): void => { companySaid = ''; tellCompany(); };
  /** Those who walk, or would: on one channel. */
  const walkLines = (r: Road): Child[] => {
    const w = app.along, here = r.peer.stats().here.some((x) => x.by !== undefined && x.by !== plv.me.pub), names = (xs: readonly { readonly name: string }[]): string => listed(xs.map((x) => x.name));
    if (w) return r.together.walk !== w ? [] : [h('div', { class: 'acts' }, h('p', { class: 'says' }, `You are walking with ${names(w.walkers.filter((x) => !x.you && x.here))} in ${whereIs(w.u, w.place.id)}. Time goes on there while you read.`), ui.button('Go back to them', () => app.go('walk'), { kind: 'main' }))];
    const asks = r.together.asks(), mine = asks.find((a) => a.yours);
    return [
      ...asks.filter((a) => !a.yours).map((a) => h('div', { class: 'acts' }, h('p', { class: 'says' }, `${cap1(a.name)} asks who will walk with them in ${whereIs(a.u, a.place)}.`),
        a.joined ? h('p', { class: 'note' }, a.need === null ? 'You have said you will come. It begins in a moment.' : `You have said you will come. ${a.need} It is on its way.`) : null,
        a.joined ? ui.button('Stay here after all', () => { r.together.withdraw(); told1(); }, { kind: 'quiet' }) : ui.button('Go with them', async () => { await app.come(r, a.id); told1(); }, { kind: 'main' }))),
      mine ? h('div', { class: 'acts' }, h('p', { class: 'says' }, `You have asked who will walk with you in ${whereIs(mine.u, mine.place)}.`), h('p', { class: 'note' }, mine.coming.length === 0 ? 'Nobody has said yes yet. You go there by yourself as soon as somebody has.' : `${cap1(names(mine.coming))} will come. ${mine.want - mine.coming.length} more, and you set out.`),
        mine.coming.length > 0 ? ui.button('Set out now', () => { r.together.begin(); }, { kind: 'main' }) : null, ui.button('Ask no longer', () => { r.together.withdraw(); told1(); }, { kind: 'quiet' }))
        : here && !asks.some((a) => a.joined) && app.session ? h('div', { class: 'acts' }, ui.button('Walk together', () => askOut(r), { kind: asks.length > 0 ? 'quiet' : 'main' }), h('p', { class: 'need' }, `Ask them to step in beside you in ${whereIs(app.session.u, app.session.place.id)}.`)) : null,
    ];
  };
  const companyLines = (): Child[] => {
    const here = app.company.map((r) => ({ r, n: r.name, s: r.peer.stats() })), given = plv.shared(), parts = app.along ? [] : app.parts(), owing = app.along ? null : app.owing(), files = new Map(plv.scans(given).map((x) => [x.hash, x.bytes])), scans = { files: files.size, bytes: [...files.values()].reduce((a, b) => a + b, 0) }, spoilt = app.scans.refused().length;
    return [
      here.length === 0 ? h('p', { class: 'says' }, 'This page has no way to hear anyone at the moment. Copy a universe and hand it over instead.') : null,
      owing ? h('div', { class: 'part' }, h('p', { class: 'says' }, `Your part of the walk with ${listed(owing)} is in ${nameOf(app.u)}, and they cannot have it yet.`), h('div', { class: 'acts' }, ui.button(`Give it to ${listed(owing)}`, async () => { await app.give(app.u, listed(owing)); told1(); }, { kind: 'main' }))) : null,
      ...parts.map((p) => h('div', { class: 'part' }, h('p', { class: 'says' }, `${cap1(p.name)}’s part of a walk you were in is here, in ${nameOf(p.u)}. ${cap1(nameOf(app.u))} does not hold it yet.`), h('div', { class: 'acts' }, ui.button('See the two together', () => openPreview(app.u, p.u))))),
      ...here.map(({ r, n, s }) => h('div', { class: 'part' }, h('h3', {}, n), s.here.length === 0 ? h('p', { class: 'note' }, 'Nobody has answered yet.')
        : h('ul', { class: 'list' }, ...s.here.map((x) => h('li', {}, h('div', { class: 'spread' }, h('p', { class: 'says' }, x.by === plv.me.pub ? 'You, somewhere else' : x.name || 'someone', ' ', h('span', { class: 'mark' }, x.by ? plv.who(x.by).mark : '')), h('span', { class: `meta ${x.inStep ? 'ok' : 'wait'}` }, x.inStep ? 'in step' : s.waiting > 0 ? `waiting for ${s.waiting}` : 'catching up')), h('p', { class: 'meta' }, x.universes.length ? `Gives out ${listed(x.universes.slice(0, 5).map((y) => y.name))}${x.universes.length > 5 ? ' and others' : ''}.` : 'Gives nothing out.')))),
        s.refused.length > 0 ? h('p', { class: 'need no' }, `${s.refused.length} things that came were refused: ${s.refused[0]!.why}`) : null, ...walkLines(r),
        host.channels.some((c) => c.channel === r.channel) ? null : h('div', { class: 'row' }, ui.button('Leave this channel', async () => { if (app.along && r.together.walk === app.along && !await app.goAlone('You are about to leave the channel you walk over.')) return; app.quit(r); told1(); }, { kind: 'quiet' })))),
      h('div', { class: 'part' }, h('h3', {}, 'What you give out'), h('p', { class: 'note' }, given.length === 0 ? 'Nothing yet. Nobody is given anything until you say so.' : 'Whoever is here is given these, with all of their past, and whatever is said in them next.'), scans.files > 0 ? h('p', { class: 'note' }, `${scans.files === 1 ? 'The file of one scan goes' : `The files of ${scans.files} scans go`} with them, ${weight(scans.bytes)}, to whoever asks while you are here.`) : null, spoilt > 0 ? h('p', { class: 'note' }, `${spoilt === 1 ? 'A file that was sent for a scan was' : `${spoilt} files that were sent for scans were`} not what had been asked for, and ${spoilt === 1 ? 'was' : 'were'} thrown away.`) : null,
        h('div', { class: 'pick' }, ...strands.filter((x) => x.tips.length > 0 && (given.includes(x.u) || plv.card(x.u).mine)).map((x) => { const box = h('input', { type: 'checkbox', checked: given.includes(x.u), onchange: () => { try { plv.share(x.u, box.checked); } catch (e) { refused(e); } } }); return h('label', {}, box, h('span', {}, x.name)); }))),
    ];
  };
  let companySaid = '';
  /** Who is here changes by itself. It is written again only when it has. */
  const tellCompany = (): void => { const said = JSON.stringify([app.company.map((c) => [c.name, c.peer.stats().here, c.peer.stats().waiting, c.together.asks(), c.together.walk === app.along]), app.along?.walkers.map((x) => x.here), app.u, app.parts(), app.owing(), plv.shared(), strands.length]); if (!companyBody || said === companySaid) return; companySaid = said; const at = document.activeElement; if (at instanceof HTMLInputElement && companyBody.contains(at) && companyBody.childElementCount > 0) at.blur(); companyBody.replaceChildren(...companyLines().filter((x): x is Node => x instanceof Node)); };
  function openCompany(): void {
    companyBody = h('div', { class: 'those' }); companySaid = '';
    lay('Company', [], [h('p', { class: 'note' }, 'Anyone on the same channel is given what you give out, and you are given what they do. Nobody in the middle keeps any of it, and there is nobody to ask. Everything that comes is checked, and stands beside what is yours.'), companyBody],
      host.relay ? [ui.button('Join a relay', async () => { const got = await ui.ask('Join a relay', [{ id: 'at', label: 'Its address', need: true, hint: 'It begins with wss://, or with ws:// when it runs on this machine. A relay repeats to everyone else what each one sends, and knows nothing more.' }], 'Join'); if (!got) return; const r = await host.relay!(got['at']!); app.join(r.name, r.channel); companySaid = ''; tellCompany(); ui.tell(`Joined ${r.name}.`, { tone: 'good' }); })] : []);
    for (const c of app.company) c.peer.hello(); tellCompany();
  }
  function openList(): void {
    const at = laid; if (!at) return;
    lay('Every universe here', [], at.families.map((g) => h('ul', { class: 'list' }, ...g.map((u) => { const c: Card = plv.card(u); return h('li', {}, h('button', { type: 'button', class: 'word', style: 'display:block;width:100%;text-decoration:none', onclick: () => choose(u) }, h('span', { class: 'says' }, c.name), h('span', { class: 'meta', style: 'display:block' }, [u === app.u ? 'you are here' : '', c.mine ? 'yours' : `kept by ${listed(c.keepers.map((k) => k.name))}`, c.how === 'fork' ? `parted from ${listed(c.from.map(nameOf))}` : c.how === 'converge' ? `${listed(c.from.map(nameOf))} became one` : 'began by itself', many(c.facts, 'claim')].filter(Boolean).join(', ')))); }))));
  }

  // ── coming and going ──
  /** Everything the renderer was told about these objects is gone when another pane has shown its own cloud. */
  const again = (): void => { app.renderer.setCloud(scene); for (let i = 0; i < 16; i++) { app.renderer.setUniverse(i, 1, [1, 1, 1], null); app.renderer.setWeather(null, i); } app.renderer.setMark(null); for (const i of isles.values()) i.set = ''; for (const t of threads.values()) t.set = ''; changed = false; };
  const refresh = (): void => { if (!shown) return; measure(); };
  let said = '';
  return {
    el, refresh, frame, preview(into, from) { refresh(); openPreview(into, from); },
    show() {
      if (shown) return; shown = true; said = canvas.getAttribute('aria-label') ?? ''; canvas.setAttribute('aria-label', 'Every universe as an island on a thread. Arrow keys turn it, plus and minus come nearer; the List has them all in words.');
      for (const [k, f] of on) canvas.addEventListener(k, f as EventListener, { passive: false }); fingers.clear(); chosen = null; whole = false; diving = null; touched = now(); wide = size().w / Math.max(1, size().h) > 0.95; companyBody = null;
      again(); measure(); for (const i of isles.values()) if (i.there) { i.at = i.to; i.moved = 0; } head.hidden = false; headHigh = head.offsetHeight || headHigh; origin.w = 0; const b = clear(), s = size(); centre = { x: (b.x0 + b.x1) / 2 - s.w / 2, y: (b.y0 + b.y1) / 2 - s.h / 2 }; aim(false);
      // One comes up out of the place one was in, and sees what it hangs on.
      const here = laid?.hung.get(app.u); if (here && !ui.reducedMotion) { [eye.x, eye.y, eye.z] = here.at; eye.dist = 42; eye.pitch = 0.62; }
    },
    hide() { if (!shown) return; shown = false; canvas.setAttribute('aria-label', said); for (const [k, f] of on) canvas.removeEventListener(k, f as EventListener); fingers.clear(); for (const i of isles.values()) i.tag.hidden = true; origin.tag.hidden = true; },
  };
}
