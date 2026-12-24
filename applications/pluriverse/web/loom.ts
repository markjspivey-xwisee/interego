/**
 * Loom: every universe as a thread, and the hands to part and join them.
 *
 * Every thread starts from one light, because every world here starts from one identical commit. Time goes up. Where a universe parted from another its thread leaves in
 * amber; where two became one they run together in indigo. At the end of each thread hangs the place itself, small: the same splats that are walked in, fewer of them.
 */
import type { Card, Landed } from '../src/engine.js';
import type { Strand } from '../src/multiverse.js';
import type { Act, Dot, Fact, Hex, Id, Place, PlayRecord, Preview, Pubkey, UniverseId } from '../src/types.js';
import type { Pluriverse } from '../src/engine.js';
import { TICKS, WORLD, scanOf } from '../src/vocab.js';
import { Refusal, uniq } from '../src/bytes.js';
import { gist, sentence, whole } from '../src/codex.js';
import { bringsAbout, changes } from '../src/deeds.js';
import { twoWays } from '../src/multiverse.js';
import { astray, outright } from '../src/replay.js';
import type { Progress } from '../src/replay.js';
import type { Ask } from '../src/together.js';
import { writeBundle } from '../src/fed.js';
import { bundleIn } from '../src/pod.js';
import { nowhere } from '../src/next.js';
import { beginsAt, losing, lostBySettling } from '../src/quests.js';
import { readMeeting } from '../src/meet.js';
import { again } from '../src/settle.js';
import { inside } from '../src/view.js';
import { PACKS } from '../packs/index.js';
import { weight } from '../src/scans.js';
import { Cloud, KIND, coarser, dice, facing, fbm3, litCopy, mix3, mulQ, quatM, unit } from '../splat/cloud.js';
import type { Vec3 } from '../splat/cloud.js';
import { keyOf, lampsOf, lightOf, paintPlace, poseAll } from '../splat/paint.js';
import type { Painting } from '../splat/paint.js';
import { condense } from '../splat/renderer.js';
import type { Light, ObjectState } from '../splat/renderer.js';
import type { App, Pane, Quality, Road } from './app.js';
import { beginWorld, landed } from './codexpane.js';
import { takeAway } from './hands.js';
import type { Child, Ui } from './ui.js';

// ── where everything hangs ──────────────────────────────────────────────────────────────

/** Half the width of an island, and how far it floats above the end of its thread. */
const R = 10, HANG = 15;
/** How far the threads of a family reach up and outward for each step of its time. */
interface Shape { readonly rise: number; readonly out: number; /** From one column of threads to the next. */ readonly column: number }
const TALL: Shape = { rise: 1.85, out: 0.36, column: 25 }, WIDE: Shape = { rise: 0.68, out: 0.42, column: 33 };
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
    const site = 'stuff' in w, side = site && w.side && w.side.of > 1 ? w.side.i : -1, key = keyOf(w), long = site ? Math.max(...w.size) / 1000 : 1.7, sure = site ? w.focus : 1000;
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
interface Tagged { readonly tag: HTMLButtonElement; readonly go: () => void; at: Vec3; /** The button, and the height of what is written in it. */ w: number; h: number; text: number; slot: number; /** A line from the name to what it names, for when there is no room right beside it, and a mark to tap where there is room for neither. */ tie: HTMLElement; mark: HTMLButtonElement }
/** Something on a thread that can be asked about: a commit, or where one universe left another or came into it. */
interface Bead { readonly at: Vec3; readonly u: UniverseId; readonly commit: Hex; readonly join: Strand['joins'][number] | null }
interface Isle extends Tagged { readonly u: UniverseId; readonly obj: number; /** What it is painted from; empty while it is only a dark shape. */ key: string; dirty: boolean; there: boolean; from: Vec3; to: Vec3; way: number; moved: number; born: number; lit: number; set: string; words: string }
interface Thread { readonly obj: number; readonly of: readonly UniverseId[]; born: number; set: string }
interface Eye { yaw: number; pitch: number; dist: number; x: number; y: number; z: number }
interface Box { x0: number; y0: number; x1: number; y1: number }
const meets = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);
const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const clock = (ticks: number): string => { const s = Math.round(ticks / TICKS); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`; };

// ── who is given what ───────────────────────────────────────────────────────────────────

/** Whom a universe reaches once it is given out: every way out of this page, and everybody heard on it by name. It is one gift for all of them, so this is said before it is given. */
export function reaches(app: Pick<App, 'company' | 'plv'>, roads: readonly Road[] = app.company): { /** Those there now, or nothing. */ readonly who: string; readonly many: boolean; readonly says: string } {
  const { plv } = app, where = roads.map((r) => r.name.replace(/^(?:Your|Others) /, (x) => x.toLowerCase())), at = new Map<string, string>();
  for (const r of roads) if (r.channel.up?.() !== false) for (const x of r.peer.stats().here) if (x.by !== plv.me.pub) at.set(x.by || ` ${x.name}`, x.by ? plv.who(x.by).name : x.name || 'someone');
  // A name that two of them have, or that nobody chose, does not say who it is. The key does.
  const names = [...at], who = listed(names.map(([k, n]) => (k.startsWith(' ') ? `somebody who goes by ${n} and has not shown their key` : /^(someone|a walker)$/i.test(n) ? `whoever signs as ${plv.who(k).mark}` : names.some(([j, m]) => j !== k && m === n) ? `${n} ${plv.who(k).mark}` : n)));
  if (roads.length === 0) return { who, many: names.length > 1, says: 'This page can hear nobody yet. Whoever comes to a channel with you is given it.' };
  return { who, many: names.length > 1, says: `It goes to everyone who is on ${roads.length === 1 ? 'this channel' : 'a channel'} with you: ${listed(where)}. ${who ? `That is ${who} now, and whoever comes later.` : 'Nobody else is there now. Whoever comes is given it.'}` };
}

/** A place and its universe, as they are spoken of. */
export const whereIs = (plv: Pluriverse, u: UniverseId, place: string): string => { const c = plv.cards().find((x) => x.u === u), p = c?.places.find((x) => x.id === place); return c ? `${p ? `${p.name}, in ` : ''}${c.name}` : 'a universe that is on its way to you'; };
/** What an asking of yours still waits for. */
export const waits = (a: Ask): string => { const n = (x: number): string => ['nobody', 'one', 'two', 'three'][x] ?? String(x), left = a.want - a.coming.length; return a.coming.length === 0 ? `Nobody has said yes yet. You set out as soon as ${a.want === 1 ? 'somebody has' : `${n(a.want)} of them have`}.` : `${listed(a.coming.map((x) => x.name)).replace(/^./, (c) => c.toUpperCase())} will come.${left > 0 ? ` ${n(left).replace(/^./, (c) => c.toUpperCase())} more, and you set out.` : ' You set out in a moment.'}`; };
/** What an asking that you said yes to still waits for. */
export const comes = (a: Ask): string => `You have said you will come. ${a.need !== null ? `${a.need} It is on its way.` : a.want > Math.max(1, a.coming.length) ? 'It begins as soon as enough of you have said yes.' : 'It begins in a moment.'}`;
/** Asks the others on a channel to step in where you stand. They can only begin from what they are given, so it is given with it. Says whether they were asked. */
export async function askOut(app: App, r: Road): Promise<boolean> {
  const { ui, plv } = app, cap1 = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
  if (!await app.callMe()) return false;
  for (const c of app.company) c.together.withdraw();
  if (app.session?.changed) app.keep();
  const s = app.session; if (!s) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.');
  const given = plv.shared().includes(s.u), alarms = given ? [] : plv.manifest([s.u]).alarms, others = new Set(r.peer.stats().here.flatMap((x) => (x.by && x.by !== plv.me.pub ? [x.by] : []))).size, most = Math.min(3, others);
  const to = reaches(app, [r]), { name } = plv.card(s.u);
  const got = await ui.ask('Walk together', most > 1 ? [{ id: 'want', label: 'You set out when', need: true, value: '1', options: ['one of them has said yes', 'two of them have', 'three of them have'].slice(0, most).map((label, i) => ({ value: String(i + 1), label })) }] : [], 'Ask them',
    `${to.who ? `${cap1(to.who)} ${to.many ? 'are' : 'is'}` : 'Whoever comes is'} asked to step in beside you in ${whereIs(plv, s.u, s.place.id)}. It is one world for all of you from then on, and each keeps what they themselves have done.${given ? '' : ` ${name} is given out for it at once, with all of its past, whether or not they say yes. ${to.says} That stops when you ask no longer, or when the walk is over. Whoever has it by then keeps it.`}${alarms.length > 0 ? ` Look at this first: something in it looks like a secret. ${alarms.slice(0, 5).join(' ')}` : ''}`);
  if (!got) return false; const now1 = app.session; if (!now1 || now1.u !== s.u || now1.place.id !== s.place.id) throw new Refusal('moved-on', 'You are somewhere else by now.', 'Ask again from here.');
  r.together.ask(now1, Number(got['want'] ?? '1'), !given); r.peer.hello(); return true;
}

// ── what a replay shows ─────────────────────────────────────────────────────────────────

/** Does somebody's run again while the page goes on being drawn. A long one takes a while, and whoever sent it chose how long it is. `gone`: whether nobody waits for it any more. */
export async function rechecked(plv: Pluriverse, commit: Hex, tell: (at: Progress) => void, gone: () => boolean): Promise<ReturnType<Pluriverse['verify']> | null> {
  const run = plv.verifying(commit);
  for (;;) {
    await new Promise((ok) => setTimeout(ok)); if (gone()) return null;
    for (const until = performance.now() + 12; performance.now() < until;) { const r = run.next(); if (r.done) return r.value; tell(r.value); }
  }
}
/** What came of doing somebody's run again, and what had to be taken on their word. The same wherever a run can be checked. */
export function replayed({ h }: Ui, v: ReturnType<Pluriverse['verify']>, play: PlayRecord, author: Pubkey): Child[] {
  const fine = v.result === 'same', cast = play.cast.filter((m) => m.driver !== 'rule' && (m.by === undefined || m.by === author)), by = cast.some((m) => m.driver === 'model') ? cast.some((m) => m.driver === 'person') ? 'people and models' : 'a model' : cast.length > 0 ? 'a person' : 'nobody, the world went by its own rules';
  // Who drove is told once, in the sentence above. A name whose key has not signed is another matter, and comes first; and so is somebody of that world whom the author walked.
  const known = v.unproved.filter(outright), trust = v.unproved.filter((x) => !outright(x) && (!x.startsWith('Who chose') || x.includes('has not signed'))).sort((a, b) => Number(b.includes('has not signed')) - Number(a.includes('has not signed')));
  return [
    h('p', { class: fine ? 'ok' : v.result === 'different' ? 'no' : 'wait' }, fine ? `Replayed ${play.ticks.toLocaleString('en')} ticks: same ending, ${play.to.slice(0, 4)}…` : v.why),
    fine ? h('p', { class: 'note' }, `This shows these inputs lead here. It does not show who chose them; the author says: ${by}.`) : null,
    ...known.map((x) => h('p', { class: astray(x) ? 'no' : 'note' }, x)),
    ...trust.slice(0, 6).map((x) => h('p', { class: 'note' }, `Taken on trust: ${x}`)), trust.length > 6 ? h('details', {}, h('summary', {}, `${trust.length - 6} more taken on trust`), ...trust.slice(6).map((x) => h('p', { class: 'note' }, x))) : null,
  ];
}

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
/** A claim as a line of a list: whoever's words it ends in have ended it already. */
const ended = (s: string): string => (/[.!?…”"]$/.test(s) ? s : `${s}.`);
/** The places there are, by universe, as they are before something is done. */
export const placesNow = (plv: Pluriverse): ReadonlyMap<UniverseId, readonly Id[]> => new Map(plv.cards().map((c) => [c.u, c.places.map((p) => p.id)]));
/**
 * The place that something done to `u` has begun, and that is now in `at`. What is done to a world that is not one's own begins a branch, or goes on in the one there is, and all the
 * places of `u` are in that too. The new one is in neither.
 */
export const begun = (plv: Pluriverse, had: ReturnType<typeof placesNow>, u: UniverseId, at: UniverseId): { readonly id: Id; readonly name: string } | undefined => { const old = [...had.get(u) ?? [], ...had.get(at) ?? []]; return plv.card(at).places.find((p) => !old.includes(p.id)); };
/** What it would come to if one universe came into another. It is told in the same words on the Loom and at a stone in the place. `yes` does it, with whatever was allowed. */
export function bringing(app: App, u: UniverseId, v: UniverseId): { readonly title: string; readonly body: readonly Child[]; yes(): Landed; /** Goes where it landed and says what has become of the two, and of whatever went by it, with a way to say that again. */ land(r: Landed): void } {
  // What is not one's own goes on in the branch one has of it, and is held against that.
  const { plv, ui } = app, { h } = ui, p: Preview = plv.preview(u, v), a = plv.card(u), b = plv.card(v), own = a.mine ? u : plv.beside(u) ?? u, here = plv.view(own), wa = plv.words(own), wb = plv.words(v), physics = p.turns.filter((f) => PHYSICS.has(f.p)), other = p.turns.filter((f) => !PHYSICS.has(f.p)), allowed = new Set<Dot>(), turns = new Set(p.turns.map((f) => f.k));
  const [more, gone] = [gist(plv.view(v), p.gained.filter((f) => !turns.has(f.k))), gist(here, p.lost.map((x) => x.fact))], gained = [...other, ...more.told], lost = gone.told, smaller = (n: number): Child => (n > 0 ? h('p', { class: 'meta' }, `And ${many(n, 'smaller thing')}: where things stand, what people are dressed in, how it all works.`) : null);
  // Whatever comes or goes whole is named, though nothing was ever written about it, with who put it there and who took it out.
  const off = new Map(p.lost.map((x) => [x.fact.k, x.by])), goes = whole(p.lost.map((x) => x.fact), [...here.facts.filter((f) => !off.has(f.k)), ...p.gained]), comes = whole(p.gained, here.facts).filter((f) => f.o !== 'law' && f.o !== 'thread');
  const by1 = (ks: readonly Pubkey[]): string => { const ns = uniq(ks.map((k) => { const x = plv.who(k); return x.kind === 'you' ? 'you' : x.name; })); return listed(ns.length > 3 ? [...ns.slice(0, 2), 'others'] : ns); }, out = (f: Fact): string => { const d = off.get(f.k), c = d ? plv.store.commits.get(d.slice(0, 64)) : undefined; return c ? `, taken out by ${by1([c.author])}` : ''; };
  const went = goes.map((f) => `${wa.capital(wa.name(f.s))}: put here by ${by1(f.who)}${out(f)}.`), came = comes.map((f) => `${wb.capital(wb.name(f.s))}: put there by ${by1(f.who)}.`);
  /** All that comes or goes is counted, and how much of it is told one by one. */
  const count = (all: number, told: number, becomes: string): string => (told === 0 ? `${many(all, 'smaller claim')} ${becomes}` : `${many(all, 'claim')} ${becomes}${told < all ? `, ${told} of them worth reading` : ''}`);
  // What speaks only of things this world has no word of is one line, and is let in unless somebody would rather not.
  const hush = new Set(p.quiet), box0 = h('input', { type: 'checkbox', checked: true }), n0 = p.quiet.length;
  const asks = p.asks.filter((x) => !hush.has(x.dot)).map((x) => { const box = h('input', { type: 'checkbox', onchange: () => { if (box.checked) allowed.add(x.dot); else allowed.delete(x.dot); tally(); } }); return { x, box }; }), told = h('p', { class: 'meta', role: 'status' }), tally = (): void => { told.textContent = allowed.size === 0 ? 'All of it is left out unless you allow it.' : `${allowed.size} of ${asks.length} allowed.`; }; tally();
  const all = asks.length > 3 ? h('button', { type: 'button', class: 'word', onclick: () => { const on1 = allowed.size < asks.length; for (const { x, box } of asks) { box.checked = on1; if (on1) allowed.add(x.dot); else allowed.delete(x.dot); } all!.textContent = on1 ? 'Leave all of it out' : 'Allow all of it'; tally(); } }, 'Allow all of it') : null;
  const years = p.years ? [`It is the year ${p.years.here} in ${a.name}, and ${p.years.there} in ${b.name}. Everything stays in the year of the world it came from, until somebody settles which year it is.`] : [];
  const first = [...years, ...physics.map((f) => turned(f, wb.claim(f))), ...p.names.map((x) => x.says)], { differ, stopped } = twoWays(p.opened);
  // What a law does is news, and its name alone does not tell it.
  const laws = p.gained.flatMap((f) => { if (f.p !== 'does' || f.m !== 'Asserted' || !plv.world(v).kind('law').includes(f.s)) return []; const s = sentence(plv.world(v), plv.view(v), plv.canon(v), f).text; return s.startsWith('Then ') ? [`“${wb.capital(wb.name(f.s))}”: ${s}`] : s.includes('Then ') ? [s] : []; });
  const tales = p.gained.flatMap((f) => (f.p === 'kind' && f.o === 'thread' && f.m === 'Asserted' ? [`“${wb.capital(wb.name(f.s))}”`] : []));
  const quiet = gained.length + lost.length + goes.length + comes.length + laws.length + tales.length + p.opened.length + p.healed.length === 0, rest = Math.max(0, more.smaller - laws.length - tales.length), small = rest + gone.smaller;
  // The days and the tides stay as they are only where nothing that comes, goes or is disputed speaks of them. What one of its people says of them is theirs, and turns nothing.
  const spots = new Set(plv.world(u).kind('place')), dial = (f: Fact): boolean => PHYSICS.has(f.p) && f.m !== 'Hypothetical', moved = [...p.gained, ...p.lost.map((x) => x.fact)].filter((f) => dial(f) && f.in === undefined && !turns.has(f.k)), torn = new Set(p.opened.flatMap((x) => x.facts)), wide = moved.filter((f) => f.s === WORLD), two = new Set(wide.filter((f) => torn.has(f.k)).map((f) => f.p)), all1 = [...two].map((q) => `the ${wa.label(q)}`), spot = moved.filter((f) => spots.has(f.s)), some1 = uniq(spot.map((f) => wa.name(f.s))), does = p.gained.some((f) => changes(bringsAbout(f.p, f.o)).some((q) => PHYSICS.has(q)));
  // One value in another's place is no dispute.
  const other1 = uniq(wide.map((f) => f.p)).filter((q) => !two.has(q)).flatMap((q) => { const g = p.gained.find((f) => f.p === q && f.s === WORLD && f.m === 'Asserted'), l = p.lost.find((x) => x.fact.p === q && x.fact.s === WORLD)?.fact; return g && l ? [`${wa.capital(`the ${wa.label(q)}`)} would be ${wb.value(g.o, q)}, and not ${wa.value(l.o, q)}.`] : g ? [turned(g, wb.claim(g))] : l ? [`It would no longer be said here: ${ended(wa.claim(l))}`] : []; });
  // A dispute that ends may be what a story is about. Whoever is in the middle of it is told so before, as where they settle it by hand.
  const s0 = app.session, did = s0?.u === u ? s0.sim.state.did[s0.who] ?? [] : [], ends = s0?.u === u ? uniq(p.healed.flatMap((x) => { const on = plv.view(u).fact(x.facts[0] ?? '')?.s, t = on === undefined ? null : lostBySettling(on, s0.who, s0.place.id, s0.world, did, nowhere(s0.world, s0.who, did)); return t ? [losing(t, 'this')] : []; })) : [];
  const news = [...first, ...other1], steady = all1.length > 0 ? `${a.name} would be told two ways about ${listed(all1)}.` : some1.length > 0 ? `${wa.capital(listed(uniq(spot.map((f) => `the ${wa.label(f.p)}`))))} would be otherwise in ${some1.length > 4 ? `${some1.slice(0, 4).join(', ')} and elsewhere` : listed(some1)}.` : does ? `The days, the tides and the light of ${a.name} stay as they are until somebody or something turns them: what comes over can.` : `The days, the tides and the light of ${a.name} stay as they are.`;
  return {
    title: `If ${b.name} came into ${a.name}`,
    body: [
      ...(news.length > 0 ? news : [p.strangers ? 'Two histories with nothing in common would become one.' : steady])
        .flatMap((x, i) => [h('p', { class: 'lede' }, x), i === 0 && p.way ? h('p', { class: 'lede' }, `A way will open from ${wa.name(p.way.from)} to ${wb.name(p.way.to)}, and you can walk from the one world into the other.`) : null]),
      h('p', { class: 'note' }, a.mine ? `Both histories become one in ${a.name}. ${b.name} stays as it is.` : `You do not keep ${a.name}, so this happens in a branch of your own. Both of these stay as they are.`),
      quiet ? h('p', { class: 'note' }, small > 0 ? `${news.length > 0 ? 'Nothing else changes but' : 'They say the same things but for'} ${many(small, 'small thing')}, such as where something stands.` : news.length > 0 ? 'Nothing else changes.' : 'They say the same things. What comes over is who said them.') : null,
      went.length > 0 ? part(ui, `${many(went.length, 'entry', 'entries')} would be gone from here`, true, some(ui, went, 'loss')) : null,
      came.length > 0 ? part(ui, `${many(came.length, 'entry', 'entries')} would be new here`, came.length <= 6, some(ui, came, 'gain')) : null,
      differ.length > 0 ? part(ui, `${many(differ.length, 'thing')} would be told two ways`, true, h('p', { class: 'note' }, 'Both accounts are kept, side by side, until somebody settles them.'), some(ui, differ.map((x) => x.says), 'opens', 4)) : null,
      stopped.length > 0 ? part(ui, `${many(stopped.length, 'thing')} one side has stopped saying`, false, h('p', { class: 'note' }, 'The other side still says so. Both stand until somebody settles them.'), some(ui, stopped, 'opens', 4)) : null,
      p.healed.length > 0 ? part(ui, `${many(p.healed.length, 'dispute')} would be over`, true, some(ui, p.healed.map((x) => x.says), 'heals', 4), ...ends.map((x) => h('p', { class: 'note wait' }, x))) : null,
      asks.length > 0 ? h('div', { class: 'part' }, h('h3', {}, `What ${b.name} asks to change about how things are read`), told, h('div', { class: 'pick' }, ...asks.slice(0, 40).map(({ x, box }) => h('label', {}, box, h('span', {}, x.says.replace(/^Asks (for|that|to) /, (_, w: string) => (w === 'to' ? 'Allow it to ' : w === 'for' ? 'Allow: ' : 'Allow: that ')), x.bears === undefined ? null : h('span', { class: 'meta', style: 'display:block' }, x.bears))))), all) : null,
      n0 > 0 ? h('div', { class: 'pick' }, h('label', {}, box0, h('span', {}, `${n0 === 1 ? 'One rule' : many(n0, 'rule')} about things only ${b.name} speaks of ${n0 === 1 ? 'comes' : 'come'} with it. ${n0 === 1 ? 'It changes' : 'They change'} nothing that is said here.`))) : null,
      !quiet && gained.length + rest > 0 ? part(ui, count(p.gained.length, gained.length, 'would be gained'), p.opened.length === 0, some(ui, gained.map((f) => ended(wb.claim(f))), 'gain'), smaller(rest)) : null,
      tales.length > 0 ? part(ui, `${tales.length === 1 ? 'A story' : many(tales.length, 'story', 'stories')} would come with it`, tales.length < 4, h('p', { class: 'note' }, `${tales.length === 1 ? 'It' : 'They'} can be followed here, and what comes about at the end of ${tales.length === 1 ? 'it' : 'one'} comes about here.`), some(ui, tales, 'gain')) : null,
      laws.length > 0 ? part(ui, `${many(laws.length, 'law')} would come with it`, laws.length < 4, some(ui, laws, 'gain')) : null,
      !quiet && p.lost.length > 0 ? part(ui, count(p.lost.length, lost.length, 'would no longer stand'), false, some(ui, lost.map((f) => ended(wa.claim(f))), 'loss'), smaller(gone.smaller)) : null,
      p.newKeys.length > 0 ? h('p', { class: 'meta' }, `${many(p.newKeys.length, 'new voice')} would be heard: ${p.newKeys.length > 8 ? `${p.newKeys.slice(0, 8).map((k) => plv.who(k).name).join(', ')} and others` : listed(p.newKeys.map((k) => plv.who(k).name))}.`) : null,
    ],
    yes: () => plv.converge(u, v, { ratify: [...(box0.checked ? p.quiet : []), ...allowed] }),
    land: (r) => {
      const said = `The two are one now. ${p.opened.length > 0 ? 'What they disagree about stands side by side.' : p.held.length > 0 ? 'What was told two ways in both of them still is.' : 'They agree about everything.'}`; if (goes.length === 0) { app.land(r, said); return; }
      const gone1 = new Set(goes.map((f) => f.s)), names = goes.map((f) => wa.name(f.s)), v0 = inside(here), back = p.lost.filter((x) => gone1.has(x.fact.s)).map((x) => again(v0, x.fact, { axiom: undefined, because: undefined }));
      app.land(r); ui.tell(`${said} Gone from here: ${names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : listed(names)}.`, { tone: 'good', act: { label: 'Put back what went', run: () => { try { landed(app, plv.say(r.u, back), 'What went is said again, under your name.'); } catch (e) { ui.wrong(e); } } } });
    },
  };
}

export interface LoomPane extends Pane {
  /** What it would come to if one universe came into another, with the button that does it. */
  preview(into: UniverseId, from: UniverseId): void;
  /** Who can be heard, and what is given to them. */
  company(): void;
  /** Tells again of what has come and has not been looked at, for whoever loaded the page before they could answer. */
  arrivals(): void;
  /** Tells of universes that have come from somebody, or of one that more has come of. `yours`: the one of your own to hold the last of them against. */
  came(us: readonly UniverseId[], more: boolean, yours: UniverseId | null): void;
}
/** What has come from somebody and has not been looked at, by id. True: the word of it was put away, and only the Loom still says so. */
const CAME = 'came';
export function makeLoom(app: App): LoomPane {
  const { plv, ui, host } = app, { h } = ui, now = (): number => performance.now();
  const el = h('section', { class: 'pane', 'aria-label': 'Loom' }), tags = h('div', { style: 'position:absolute;inset:0;pointer-events:none' });
  const count = h('button', { type: 'button', class: 'word more', onclick: () => { ui.closeSheet(); chosen = null; aim(true); } });
  /** Written down with what is half written, so that it is known after a reload too. */
  const came = (): Readonly<Record<UniverseId, boolean>> => { try { const v: unknown = JSON.parse(app.halves.get(CAME) ?? '{}'); return typeof v === 'object' && v !== null ? v as Record<UniverseId, boolean> : {}; } catch { return {}; } };
  const cameAre = (all: Readonly<Record<UniverseId, boolean>>): void => { const us = Object.entries(all).filter(([u]) => plv.store.charters.has(u)); app.halves.put(CAME, us.length > 0 ? JSON.stringify(Object.fromEntries(us)) : null); };
  const looked = (u: UniverseId): void => { const all = came(); if (all[u] !== undefined) cameAre(Object.fromEntries(Object.entries(all).filter(([x]) => x !== u))); };
  /** It stands until somebody has answered it. */
  const tellOf = (u: UniverseId, says: string): void => { ui.tell(says, { tone: 'good', stay: true, brief: `${plv.card(u).name} has come.`, seen: () => { cameAre(Object.fromEntries(Object.entries(came()).map(([x]) => [x, true]))); }, act: { label: 'See it on the Loom', run: () => { app.go('loom'); choose(u); } } }); };
  const cameOver = (us: readonly UniverseId[], more: boolean, yours: UniverseId | null): void => {
    const u = us[us.length - 1]; if (u === undefined) return; cameAre({ ...came(), ...Object.fromEntries(us.map((x) => [x, false])) }); app.reveal('loom');
    const who = `${listed(us.slice(-3).map((x) => plv.card(x).name))}${us.length > 3 ? ' and others' : ''}`, says = more && us.length === 1 ? `More has come of ${who}.` : `${who} ${us.length === 1 ? 'has' : 'have'} come.`; if (yours === null) { tellOf(u, says); return; }
    ui.tell(says, { tone: 'good', stay: true, brief: says, seen: () => { cameAre(Object.fromEntries(Object.entries(came()).map(([x]) => [x, true]))); }, act: { label: us.length === 1 ? `Compare it with ${plv.card(yours).name}` : `Compare the last with ${plv.card(yours).name}`, run: () => { try { app.go('loom'); refresh(); looked(u); openPair(yours, u); } catch (e) { refused(e); } } } });
  };
  /** What a newcomer wants to know of all this first: how many worlds there are to go to, and which. */
  const worlds = h('p', { class: 'meta loom-head', style: 'color:#e8e2d2;margin:-2px 0 0' });
  const key = h('p', { class: 'meta loom-key', style: 'color:#c9c5b8;margin:2px 0 0' }, h('span', { style: 'color:#f5a21c' }, 'amber'), ' where one parted, ', h('span', { style: 'color:#949eff' }, 'blue'), ' where two became one. Tap a knot to read why.');
  const head = h('div', { style: 'position:absolute;left:0;top:0;padding:var(--t) 0 6px var(--l);text-shadow:0 0 10px #0c1218,0 0 4px #0c1218;max-width:min(100%,38rem);pointer-events:none' }, h('div', { class: 'row', style: 'gap:0 clamp(8px,3.4vw,20px);pointer-events:auto;width:max-content;max-width:100%' }, count,
    h('button', { type: 'button', class: 'word more', onclick: () => openList() }, 'List'), h('button', { type: 'button', class: 'word more', onclick: () => openTake() }, 'Take one in'), h('button', { type: 'button', class: 'word more', onclick: () => { void beginWorld(app).catch(ui.wrong); } }, 'Begin a world'), h('button', { type: 'button', class: 'word more', onclick: () => openCompany() }, 'Company')), worlds, key);
  /** Round the knot that is being told of. */
  const ring = h('div', { hidden: true, 'aria-hidden': 'true', style: 'position:absolute;left:-13px;top:-13px;width:26px;height:26px;border:1.5px solid #e8e2d2;border-radius:50%' });
  tags.append(ring); el.append(tags, head);

  /** A name over the picture, on a soft dark ground of its own. A finger that comes down on one may go on to turn the Loom, so taps are told apart with the canvas's own hands; a click is for keys and readers. */
  const HALO = 'pointer-events:auto;touch-action:none;background:radial-gradient(closest-side,#0a1017e0 0%,#0a1017a8 58%,#0a101700 100%)';
  const label = (go: () => void, ...inside: Child[]): Tagged => { const t: Tagged = { tag: h('button', { type: 'button', class: 'tag', hidden: true, style: HALO, onclick: () => { if (now() - tapped > 700) go(); } }, ...inside), go, at: [0, 0, 0], w: 0, h: 0, text: 0, slot: 0,
    tie: h('div', { hidden: true, 'aria-hidden': 'true', style: 'position:absolute;left:0;top:-.75px;height:1.5px;transform-origin:0 50%;background:#e8e2d2b8;box-shadow:0 0 4px #0c1218' }),
    mark: h('button', { type: 'button', class: 'tag', style: 'pointer-events:auto;touch-action:none;width:44px;height:44px;padding:0;place-items:center', onclick: () => { if (now() - tapped > 700) go(); } }, h('span', { 'aria-hidden': 'true', style: 'width:11px;height:11px;border:2px solid #e8e2d2;border-radius:50%;background:#0c1218b0;box-shadow:0 0 5px #0c1218' })) };
    t.mark.style.display = 'none'; tags.append(t.tie, t.mark, t.tag); names.set(t.tag, t).set(t.mark, t); return t; };
  /** Puts a name away, with its line and its mark. */
  const away = (i: Tagged): void => { i.tag.hidden = i.tie.hidden = true; i.mark.style.display = 'none'; };
  const names = new Map<Element, Tagged>(); let tapped = -1e9;
  /** Where every thread begins. It has a name too, when there is room for one. */
  const origin = label(() => openOrigin(), h('small', {}, 'where they all begin'));

  // ── what is drawn ──
  const scene = new Cloud(120_000), numbers = new Map<string, number>(), isles = new Map<UniverseId, Isle>(), threads = new Map<string, Thread>(), baked = new Map<string, Baked>();
  const columns = new Map<UniverseId, number>(), called = new Map<UniverseId, string>();
  /** Points along the threads, for keeping names off them, and the knots on them. */
  let lines: readonly Vec3[] = [], beads: readonly Bead[] = [];
  let next = 1, laid: Laid | null = null, strands: readonly Strand[] = [], met: readonly (readonly [UniverseId, UniverseId])[] = [], woven = '', shown = false, first = true, chosen: readonly UniverseId[] | null = null, work: { readonly isle: Isle; readonly run: Generator<void, void> } | null = null, changed = true, wide = false;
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
    const run: Vec3[] = [], on1: Bead[] = [], spin1: typeof spin = (c, path, ...rest) => { for (let i = 1; i < path.length; i += 2) run.push(path[i]!); spin(c, path, ...rest); };
    const c = new Cloud(12_000), old = new Set([...threads.values()].map((t) => t.obj)), had = new Set(threads.keys()), keep = new Map<string, Thread>(), begun = now();
    const thread = (k: string, of: readonly UniverseId[]): number => { const t = threads.get(k) ?? { obj: number(`thread ${k}`), of, born: begun + (first ? 200 : 0), set: '' }; keep.set(k, t); return t.obj; };
    for (const { s, from, to, at: isle } of at.hung.values()) {
      const me = at.hung.get(s.u)!, own = thread(s.u, [s.u]), kin = s.joins.filter((j) => (j.kind === 'fork' || j.kind === 'converge') && at.hung.has(j.from)), founding = kin.filter((j) => j.into === (s.knots[0]?.commit ?? s.tips[0])), hue = founding[0] ? HUE[founding[0].kind] : PALE, foot = add(isle, [0, -8.4, 0]);
      if (founding.length === 0) spin1(c, bend(at.source, at.along(me, from), 6 - at.source[1] * 0.45), own, () => PALE, { fibres: 2, strength: 0.8 });
      // Where it is spoken from more than one place it runs apart again until somebody ties it.
      const past = s.tips.map((t) => reach(t, s)), split = s.tips.length > 1, common = split ? s.knots.filter((k) => past.every((p) => p.has(k.commit))) : s.knots, parts = split ? at.point(s.u, common[common.length - 1]?.commit ?? s.knots[0]?.commit ?? null) : at.along(me, to);
      const line: Vec3[] = [], steps = 40; for (let i = 0; i <= steps; i++) line.push(at.along(me, from + (to - from) * (i / steps)));
      if (split) while (line.length > 2 && line[line.length - 1]![1] > parts[1]) line.pop(); else line.push(...bend(parts, foot, 2.2, 10).slice(1));
      spin1(c, line, own, (t) => mix3(hue, PALE, smooth(t * 3.2)), { fibres: s.how === 'converge' ? 4 : 3 });
      const arm = (i: number): Vec3 => { const n = s.tips.length, x = (i - (n - 1) / 2) * 6.5; return add(foot, [Math.cos(me.way) * x, -0.5, -Math.sin(me.way) * x]); };
      if (split) s.tips.slice(0, 5).forEach((_, i) => spin1(c, bend(parts, arm(i), 4, 20), own, (t) => mix3(PALE, [1, 0.72, 0.3], smooth(t)), { fibres: 2 }));
      const most = 48, every = Math.max(1, Math.ceil(s.knots.length / most));
      s.knots.forEach((k, i) => {
        if (i % every !== 0 && !k.play && i !== s.knots.length - 1) return;
        const side = split ? past.findIndex((p) => p.has(k.commit)) : -1, lone = split && !past.every((p) => p.has(k.commit));
        const p = lone ? add(parts, add(arm(Math.max(0, side)), parts, -1), Math.min(1, Math.max(0.35, (k.depth - depthOf(common[common.length - 1]?.commit ?? k.commit)) / 3))) : at.point(s.u, k.commit);
        knot(c, p, own, mix3(hue, PALE, 0.7), k.play, Math.round((i / Math.max(1, s.knots.length)) * 240), i === s.knots.length - 1 ? 1.35 : 1); on1.push({ at: p, u: s.u, commit: k.commit, join: null });
      });
      for (const j of s.joins) {
        const other = at.hung.get(j.from); if (!other) continue; const a = at.point(j.from, plv.store.commits.has(j.at) ? j.at : null), b = at.point(s.u, j.into), k = `${s.u} ${j.from} ${j.into} ${j.kind}`, obj = thread(k, [s.u, j.from]), near = other.family === me.family, strong = j.kind === 'fork' || j.kind === 'converge';
        const path = near ? bend(a, b, Math.max(5, Math.min(16, Math.abs(b[1] - a[1]) * 0.55 + 3))) : bend(a, b, 34, 60);
        spin1(c, path, obj, (t) => mix3(PALE, HUE[j.kind], smooth(t * 2.6)), strong ? { fibres: 3, strength: 1.15 } : { fibres: 1, strength: 0.8 });
        knot(c, a, obj, HUE[j.kind], false, 0, 1.5); knot(c, b, obj, HUE[j.kind], false, 250, 1.7); for (const p of [a, b]) on1.push({ at: p, u: s.u, commit: j.into, join: j });
      }
    }
    // Two that have come to say the same thing: a line as fine as a hair, from one to the other.
    for (const [a, b] of met) { const x = at.hung.get(a), y = at.hung.get(b); if (x && y) spin(c, bend(add(x.at, [0, 3, 0]), add(y.at, [0, 3, 0]), 7), thread(`met ${a} ${b}`, [a, b]), () => [1, 0.97, 0.88], { fibres: 1, strength: 1.2, step: 0.8 }); }
    lines = run; beads = on1; scene.replace(old, c); threads.clear(); for (const [k, t] of keep) threads.set(k, t);
    for (const k of had) if (!keep.has(k)) app.renderer.setObject(number(`thread ${k}`), { dissolve: 1 });
    changed = true;
  };
  /** Commits of a strand's own that a tip stands on. */
  const reach = (tip: Hex, s: Strand): ReadonlySet<Hex> => { const own = new Set(s.knots.map((k) => k.commit)), seen = new Set<Hex>(), at = [tip]; while (at.length) { const id = at.pop()!; if (seen.has(id) || !own.has(id)) continue; seen.add(id); at.push(...(plv.store.commits.get(id)?.parents ?? [])); } return seen; };

  const measure = (): void => {
    const graph = plv.loom(), then = now(); strands = graph.strands; met = graph.met;
    // Of a world of the page's own, one more that only its name has come of, as from an older copy of this page, is nothing to go to. What grew from it holds its past, and says where it is from.
    const hollow = new Map(strands.filter((s) => s.tips.length === 0 && s.u !== app.u).flatMap((s) => { const k = s.keepers[0], plain = plv.store.charters.get(s.u)?.name ?? s.name, own = strands.filter((x) => x.u !== s.u && plv.store.sealed(x.u) && plv.store.charters.get(x.u)?.name === plain); return own.length === 0 ? [] : [[s.u, k === undefined || own.some((x) => x.keepers[0] === k) ? `another printing of ${plain}` : `another ${plain} (${plv.who(k).mark})`] as const]; })); strands = strands.filter((s) => !hollow.has(s.u)); met = met.filter(([a, b]) => !hollow.has(a) && !hollow.has(b));
    laid = layOut(strands, depthOf, wide ? WIDE : TALL, columns);
    origin.at = laid.source; app.renderer.setObject(number('one'), { m: [1, 0, 0, 0, 0, 1, 0, origin.at[1], 0, 0, 1, 0] });
    // Two of one name are told apart by whose they are.
    const twice = new Map<string, number>(); for (const s of strands) twice.set(s.name, (twice.get(s.name) ?? 0) + 1);
    called.clear(); for (const [u, name] of hollow) called.set(u, name); for (const s of strands) {
      const k = s.keepers[0], alike = twice.get(s.name)! > 1 && k !== plv.me.pub && !plv.store.sealed(s.u) ? strands.filter((x) => x.u !== s.u && x.name === s.name) : [];
      // A world that came with the page keeps its name. The same world as an earlier or a later copy of the page has it says that it is that.
      called.set(s.u, k === undefined || alike.length === 0 ? s.name : alike.some((x) => plv.store.sealed(x.u) && x.keepers[0] === k) ? `${s.name}, another printing` : `${s.name}, by ${plv.who(k).mark}`);
    }
    for (const x of laid.hung.values()) {
      const u = x.s.u; let i = isles.get(u);
      if (!i) {
        // Somebody else's universe comes in out of the dark. One begun here is simply there, where its thread ends.
        const drift = !first && !plv.card(u).mine && !ui.reducedMotion;
        const obj = number(`isle ${u}`, PARTS), mine: Isle = { ...label(() => choose(u)), u, obj, key: '', dirty: true, there: true, at: x.at, from: drift ? add(x.at, [Math.cos(x.way) * 105 - Math.sin(x.way) * 60, 62, -Math.sin(x.way) * 105 - Math.cos(x.way) * 60]) : x.at, to: x.at, way: x.way, moved: then, born: then, lit: 0, set: '', words: '' };
        names.set(mine.tag, mine); isles.set(u, i = mine); if (drift) i.moved = then + 300;
        // Until it has been painted it hangs there as a dark shape, so that all of them are seen at once.
        blank(u).forEach((p, n) => { const from = scene.n; scene.append(p); scene.obj.fill(obj + n, from, scene.n); }); changed = true;
      } else { if (dist(i.to, x.at) > 0.01) { i.from = i.at; i.to = x.at; i.moved = then; } i.way = x.way; i.dirty = true; }
      const c = plv.card(u), small = [u === app.u ? 'you are here' : c.mine ? 'yours' : '', (called.get(u) ?? c.name).slice(c.name.length).replace(/^, /, ''), x.s.tips.length > 1 ? `spoken from ${x.s.tips.length} places` : '', x.s.tips.length === 0 ? 'only its name' : ''].filter(Boolean).join(', '), words = `${c.name}\n${small}`;
      if (words !== i.words) { i.words = words; i.w = 0; i.mark.title = c.name; i.mark.setAttribute('aria-label', c.name); i.tag.replaceChildren(c.name, ...(small ? [h('small', {}, small)] : [])); }
    }
    const pattern = JSON.stringify([[...laid.hung.values()].map((x) => [x.s.u, x.s.tips, x.at.map(Math.round), x.s.knots.length, x.s.joins.length]), met]);
    if (pattern !== woven) { woven = pattern; weave(laid); if (!first && !free) aim(true); }
    count.textContent = `See all ${strands.length}`; count.title = 'Stand back until every universe can be seen';
    // What somebody was given comes first, until they have looked at it.
    looked(app.u); const given = came(), came1 = strands.filter((x) => given[x.u] !== undefined).map((x) => plv.card(x.u).name), new1 = came1.length === 0 ? '' : `${listed(came1.slice(0, 3))}${came1.length > 3 ? ' and others' : ''} ${came1.length === 1 ? 'has' : 'have'} come. `;
    const roots = toVisit().map((s) => s.name); worlds.textContent = new1 + (roots.length === 0 ? '' : roots.length === 1 ? `A world to visit: ${roots[0]!}.` : `${COUNTS[roots.length] ?? roots.length} worlds to visit: ${listed(roots)}.`);
    first = false;
  };
  /** The worlds that came with the page and began by themselves, in the order they came. */
  const toVisit = (): readonly Strand[] => PACKS.flatMap((p) => strands.find((s) => s.name === p.title && s.how === 'root' && plv.store.sealed(s.u)) ?? []);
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
    scene.replace(new Set(Array.from({ length: PARTS }, (_, n) => i.obj + n)), c); i.key = k; i.set = ''; changed = true;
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
    // On a low window the lines of words go and the buttons stay. Only a sheet that covers most of the picture takes the buttons too, and it can be closed.
    const low = b.y1 < 430, under = sheet !== null && b.x1 >= (at.width || w) && b.y1 < 470; if (key.hidden !== low) key.hidden = worlds.hidden = low; if (head.hidden !== under) head.hidden = under;
    b.y0 = headHigh = under ? 0 : head.offsetHeight; if (b.y1 - b.y0 < 90) b.y1 = b.y0 + 90; return b;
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
  /** From which side they are all seen best: as near as may be, and few of them, or of their names, in one another's way. Found once for each shape the Loom has. */
  let side = { of: '', yaw: 0 };
  const bestSide = (points: readonly (readonly [Vec3, number])[], pitch: number, least: number): number => {
    const { w, h: high } = size(), of = `${w} ${high} ${woven}`; if (side.of === of) return side.yaw;
    const f = high / 2 / Math.tan(FOV / 2), dotp = (a: Vec3, c: Vec3): number => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]; let yaw = 0, best = Infinity;
    for (let n = 0; n < 48; n++) {
      const e = fit(points, (n / 48) * 2 * Math.PI, pitch), { right, up, back } = axes(e), at = points.slice(0, -1).map(([p]) => { const d = add(p, [e.x, e.y, e.z], -1), z = Math.max(8, e.dist - dotp(d, back)); return [(dotp(d, right) * f) / z, (-dotp(d, up) * f) / z] as const; });
      let bad = (e.dist / least) * 1.5; at.forEach((a, i) => { for (let j = 0; j < i; j++) { const b = at[j]!, dx = Math.abs(a[0] - b[0]) / (wide ? 122 : 96), dy = Math.abs(a[1] - b[1]) / 60; if (dx < 1 && dy < 1) bad += (1 - dx) * (1 - dy) * 2; } });
      if (bad < best) { best = bad; yaw = e.yaw; }
    }
    side = { of, yaw }; return yaw;
  };
  const wrap = (a: number, near: number): number => a - Math.round((a - near) / (2 * Math.PI)) * 2 * Math.PI;
  /** Turns the eye to what matters now: what is chosen, else everything. */
  const aim = (move: boolean): void => {
    if (!laid) return; const home = laid.hung.get(app.u) ?? [...laid.hung.values()][0]; if (!home) return;
    let to: Eye;
    if (chosen) {
      const at = chosen.flatMap((u) => laid!.hung.get(u) ?? []); if (at.length === 0) return;
      const alone = at.length === 1, way = alone ? at[0]!.way : at.length === 2 && at[0]!.family !== at[1]!.family ? Math.atan2(at[0]!.at[0] + at[1]!.at[0], at[0]!.at[2] + at[1]!.at[2]) : at[0]!.way;
      to = fit(at.map((x) => [x.at, alone ? 13 : 14] as const), way + (alone ? 0.18 : 0), alone ? 0.36 : SEEN_DOWN);
    } else {
      const points = [...[...laid.hung.values()].map((x) => [x.at, 11] as const), [laid.source, 2] as const], pitch = wide ? 0.33 : 0.5;
      to = fit(points, bestSide(points, pitch, 200), pitch);
    }
    free = false; early = new Set(); retried = 0; room = clear(); Object.assign(goal, to, { yaw: wrap(to.yaw, eye.yaw) }); spinning = 0; if (!move || ui.reducedMotion) Object.assign(eye, goal);
  };

  // ── hands ──
  const canvas = document.getElementById('world') as HTMLCanvasElement, fingers = new Map<number, { x: number; y: number }>();
  let down: { readonly x: number; readonly y: number } | null = null, pressed: Tagged | null = null, span = 0;
  const where = (e: { readonly clientX: number; readonly clientY: number }): { x: number; y: number } => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const nearestTo = (x: number, y: number, reachPx: number): Isle | null => {
    let best: Isle | null = null, least = Infinity; const at = eyeAt(), f = size().h / 2 / Math.tan(FOV / 2);
    for (const i of isles.values()) { const p = app.renderer.project(i.at); if (!p.shown) continue; const deep = dist(at, i.at), r = Math.max(reachPx, (R * f) / deep), d = Math.hypot(p.x - x, p.y - y) / r; if (d < 1.05 && d * deep < least) { least = d * deep; best = i; } }
    return best;
  };
  const beadAt = (x: number, y: number, within: number): { readonly bead: Bead; readonly d: number } | null => {
    let got: { bead: Bead; d: number } | null = null, least = Infinity;
    for (const bead of beads) { const p = app.renderer.project(bead.at); if (!p.shown) continue; const d = Math.hypot(p.x - x, p.y - y), k = d - (bead.join ? 7 : 0); if (d < within && k < least) { least = k; got = { bead, d }; } }
    return got;
  };
  /** What a finger came down on: the name, then a parting or a joining right under it, then an island, then any knot near by, then whatever is nearest. */
  const tap = (x: number, y: number, on1: Tagged | null): void => {
    if (on1) { tapped = now(); on1.go(); return; }
    const b = beadAt(x, y, 24), i = nearestTo(x, y, 0);
    if (b && (!i || (b.bead.join && b.d < 11))) tellBead(b.bead); else { const j = i ?? nearestTo(x, y, 26); if (j) choose(j.u); else { marked = null; if (chosen) ui.closeSheet(); } }
  };
  /** The knot that is being told of, and until when. */
  let marked: { readonly bead: Bead; readonly until: number } | null = null;
  const brief = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t);
  /** What happened at a knot, and which of the three ways a world changes brought it. */
  const tellBead = ({ at, u, commit, join: j }: Bead): void => {
    const c = plv.store.commits.get(commit), here = nameOf(u), there = j ? nameOf(j.from) : '', from = plv.store.charters.get(u), first1 = strands.find((s) => s.u === u)?.knots[0]?.commit === commit;
    const what = !j ? `${c ? cap1(plv.who(c.author).name) : 'Someone'}, in ${here}: ${c?.note ? `“${brief(c.note, 150)}”` : 'nothing about why.'}`
      : j.kind === 'fork' ? `${here} parted from ${there} here.${from?.why ? ` ${ended(brief(from.why, 150))}` : ''}` : j.kind === 'converge' ? (from?.how === 'converge' && first1 ? `${listed((from.from ?? []).map((x) => nameOf(x.u)))} became one here, as ${here}.` : `What ${there} says came into ${here} here.`)
      : j.kind === 'contact' ? `${there} and ${here} touched here.` : `Something of ${there} was carried into ${here} here.`;
    const text = j?.kind === 'fork' && from?.why ? what : `${what} ${plv.cause(commit)}`; marked = { bead: { at, u, commit, join: j }, until: now() + 6000 + text.length * 55 };
    ui.tell(text, { act: { label: `Open ${here}`, run: () => choose(u) } });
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
    ['pointerdown', (e: PointerEvent) => { const p = where(e), on1 = (e.target as Element).closest?.('button'); pressed = fingers.size === 0 && on1 ? names.get(on1) ?? null : null; fingers.set(e.pointerId, p); try { canvas.setPointerCapture(e.pointerId); } catch { /* It has gone already. */ } spinning = 0; touched = now(); down = fingers.size === 1 ? p : null; if (fingers.size === 2) span = gap(); }],
    ['pointermove', (e: PointerEvent) => {
      const was = fingers.get(e.pointerId); if (!was) return; const p = where(e), dx = p.x - was.x, dy = p.y - was.y; touched = now();
      if (down && Math.hypot(p.x - down.x, p.y - down.y) > 8) down = null;
      if (fingers.size === 1) { if (!down) { free = true; const k = dx * -0.0062; goal.yaw += k; eye.yaw += k; goal.pitch = Math.min(1.3, Math.max(0.06, goal.pitch + dy * 0.004)); eye.pitch = goal.pitch; spinning = k * 0.5 + spinning * 0.5; } fingers.set(e.pointerId, p); return; }
      const { right, up } = axes(goal), k = (goal.dist * Math.tan(FOV / 2)) / size().h; [goal.x, goal.y, goal.z] = add(add([goal.x, goal.y, goal.z], right, -dx * k), up, dy * k);
      fingers.set(e.pointerId, p); const s = gap(), m = middle(); if (span > 10 && s > 10) nearer(s / span, m.x, m.y); span = s;
    }],
    ['pointerup', (e: PointerEvent) => { const p = where(e); fingers.delete(e.pointerId); if (fingers.size === 1) { spinning = 0; } if (down) tap(p.x, p.y, pressed); down = null; pressed = null; if (now() - touched > 90) spinning = 0; }],
    ['pointercancel', (e: PointerEvent) => { fingers.delete(e.pointerId); down = null; pressed = null; }],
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
    const turned = size().w / Math.max(1, size().h) > 0.95; if (turned !== wide) { wide = turned; for (const i of names.values()) i.w = 0; measure(); aim(true); }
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
    if (companyBody?.isConnected && t - companyAt > 1000 && performance.now() - pressedAt > 900) { companyAt = t; tellCompany(); }
  };
  /** Names that go first because they found no room when they went last. */
  let early: ReadonlySet<Tagged> = new Set(), retried = 0;
  /** How many points of thread lie in each small square of the picture. A name keeps off them where it can. */
  const CELL = 14; let grid = new Uint8Array(0), cols = 0;
  const crossed = (b: Box): number => { let n = 0; for (let y = Math.max(0, Math.floor(b.y0 / CELL)); y <= b.y1 / CELL; y++) for (let x = Math.max(0, Math.floor(b.x0 / CELL)); x <= Math.min(cols - 1, b.x1 / CELL); x++) n += grid[y * cols + x] ?? 0; return n; };
  /** Further off, all round, for a name that finds no room beside its island. */
  const FURTHER = [30, 58, 88] as const, AROUND = [[0, -1], [0, 1], [1, 0], [-1, 0], [0.75, -0.8], [-0.75, -0.8], [0.75, 0.8], [-0.75, 0.8]] as const;
  /** Where what is new lies over the picture. No name is put under it. */
  const noted = (): readonly Box[] => { const e = document.querySelector('#news.on'); if (!e) return []; const r = e.getBoundingClientRect(), at = el.getBoundingClientRect(); return [{ x0: r.left - at.left, y0: r.top - at.top, x1: r.right - at.left, y1: r.bottom - at.top }]; };
  /** Names go where there is room, beside the island they belong to if it can be, and tied to it by a line if not: first what is chosen, where you are, then whatever is nearest. None lies on another name or another island; what has no room for its name has a mark to tap. */
  const name = (b: Box, from: Vec3): void => {
    const f = size().h / 2 / Math.tan(FOV / 2), taken: Box[] = [...(head.hidden ? [] : [{ x0: 0, y0: 0, x1: head.offsetWidth, y1: headHigh }]), ...noted()], out: { i: Tagged; x: number; y: number; r: number; deep: number; rank: number }[] = [], time = now();
    const see = (i: Tagged, r: number, first1: number, there: boolean): void => { const p = app.renderer.project(i.at), deep = dist(from, i.at); if (there && p.shown && p.x > b.x0 - 10 && p.x < b.x1 + 10 && p.y > b.y0 - 10 && p.y < b.y1 + 10) out.push({ i, x: p.x, y: p.y, r: (r * f) / deep, deep, rank: first1 * 1e4 + deep - (i.tag.hidden ? 0 : 12) }); else away(i); };
    cols = Math.ceil(size().w / CELL) + 1; const cells = cols * (Math.ceil(size().h / CELL) + 1); if (grid.length !== cells) grid = new Uint8Array(cells); else grid.fill(0);
    for (const q of lines) { const p = app.renderer.project(q); if (!p.shown || p.x < 0 || p.y < 0 || p.x >= size().w || p.y >= size().h) continue; const k = Math.floor(p.y / CELL) * cols + Math.floor(p.x / CELL); if (grid[k]! < 3) grid[k]!++; }
    if (marked && time > marked.until) marked = null; const m = marked && app.renderer.project(marked.bead.at); ring.hidden = !m?.shown; if (m?.shown) ring.style.transform = `translate(${Math.round(m.x)}px,${Math.round(m.y)}px)`;
    const visit = new Set(toVisit().map((s) => s.u)); for (const i of isles.values()) see(i, R, chosen?.includes(i.u) ? 0 : i.u === app.u ? 1 : visit.has(i.u) || plv.store.charters.get(i.u)?.keepers.includes(plv.me.pub) ? 1.5 : 2, time - i.moved > 900);
    see(origin, 3, 3, !chosen);
    const disc = ({ x, y, r }: { x: number; y: number; r: number }): Box => ({ x0: x - r * 0.72, y0: y - r * 0.4, x1: x + r * 0.72, y1: y + r * 0.42 }), known = out.filter((o) => o.i !== origin), discs = known.map(disc);
    if (chosen) taken.push(...out.filter((o) => o.rank < 9000).map(disc));
    type Seen = (typeof out)[number];
    /** All of them put in turn, those in `early` before others of their rank, and how many found no room. */
    const put = (early: ReadonlySet<Tagged>): { readonly at: ReadonlyMap<Tagged, { readonly box: Box; readonly slot: number }>; readonly missed: readonly Tagged[] } => {
      const at = new Map<Tagged, { box: Box; slot: number }>(), full = [...taken], missed: Tagged[] = [], order = (o: Seen): number => o.rank - (o.rank >= 15e3 && early.has(o.i) ? 4e3 : 0);
      for (const o of [...out].sort((p, q) => order(p) - order(q))) {
        const { i, x, y, r, deep, rank } = o;
        // What hangs behind another island, or only just shows round it, goes without a name until it comes out.
        if (rank > 9000 && out.some((q) => q.deep < deep - 4 && q.i !== origin && Math.abs(q.x - x) < q.r * 0.5 && Math.abs(q.y - y) < q.r * 0.36)) continue;
        if (!i.w) { i.tag.hidden = false; Object.assign(i.tag.style, wide ? { whiteSpace: '', maxWidth: '' } : { whiteSpace: 'normal', textWrap: 'balance', maxWidth: '7.4rem' }); i.w = i.tag.offsetWidth; i.h = i.tag.offsetHeight; i.text = Math.max(20, i.h - 8); if (i.h <= 44) i.text = 22; }
        // Over it, under it, beside it, then further off. A name stays where it is unless somewhere else is a good deal better.
        const w = i.w, high = i.h, up = r * 0.6 + i.text / 2, low = r * 0.86 + i.text / 2, out1 = r * 0.8 + w / 2 - 6, own = disc(o); let best: Box | null = null, least = Infinity, slot = i.slot;
        const spots: readonly (readonly [number, number])[] = [[0, -up], [0, low], [out1, 0], [-out1, 0], [w * 0.3, -up], [-w * 0.3, -up], [w * 0.3, low], [-w * 0.3, low], [out1 * 0.8, -up * 0.75], [-out1 * 0.8, -up * 0.75], [out1 * 0.8, low * 0.75], [-out1 * 0.8, low * 0.75], [0, -up - 24], [0, low + 24], [w * 0.35, -up - 24], [-w * 0.35, -up - 24], [w * 0.35, low + 24], [-w * 0.35, low + 24], ...FURTHER.flatMap((k) => AROUND.map(([ax, ay]) => [ax * (r * 0.8 + w / 2 - 6 + k * 0.7), ay * (r * 0.6 + i.text / 2 + k)] as const))];
        spots.forEach(([dx, dy], n) => {
          const x0 = Math.max(b.x0 + 4, Math.min(b.x1 - 4 - w, x + dx - w / 2)), y0 = Math.max(b.y0 + 2, Math.min(b.y1 - 2 - high, y + dy - high / 2)), box: Box = { x0, y0, x1: x0 + w, y1: y0 + high }, off = Math.abs(x0 + w / 2 - x - dx) + Math.abs(y0 + high / 2 - y - dy);
          if (off > 60 || full.some((q) => meets(q, box))) return;
          const words: Box = { x0: x0 + 8, x1: x0 + w - 8, y0: y0 + (high - i.text) / 2, y1: y0 + (high + i.text) / 2 };
          if (discs.some((q, k) => known[k] !== o && meets(q, words))) return;
          const bad = Math.min(n, 18) * 2 + (n < 18 ? 0 : 8 + Math.hypot(dx, dy) * 0.25) + off * 0.6 + crossed(words) * 1.1 + (meets(own, words) ? 5 : 0) - (n === i.slot ? 12 : 0);
          if (bad < least) { least = bad; best = box; slot = n; }
        });
        const got = best as Box | null; if (got) { full.push(got); at.set(i, { box: got, slot }); } else missed.push(i);
      }
      return { at, missed };
    };
    let done = put(early);
    // Where some found no room, others may have taken what little there was for them. Every so often they are let go first, and that is kept if it leaves fewer out.
    if (done.missed.length > 0 && time - retried > 400) { retried = time; const more = new Set([...early, ...done.missed]), then = put(more); if (then.missed.length < done.missed.length) { done = then; early = more; } }
    for (const { i, x, y, r } of out) {
      const g = done.at.get(i); i.tag.hidden = !g; i.mark.style.display = g || i === origin ? 'none' : 'grid';
      if (!g) { i.tie.hidden = true; i.mark.style.transform = `translate(${Math.round(x - 22)}px,${Math.round(y - 22)}px)`; continue; }
      i.slot = g.slot; i.tag.style.transform = `translate(${Math.round(g.box.x0)}px,${Math.round(g.box.y0)}px)`;
      // From the nearest edge of what is written to the edge of the island. A name that lies right by it needs none.
      const inset = (g.box.y1 - g.box.y0 - i.text) / 2, px = Math.max(g.box.x0 + 8, Math.min(g.box.x1 - 8, x)), py = Math.max(g.box.y0 + inset, Math.min(g.box.y1 - inset, y)), far1 = Math.hypot(x - px, y - py), long = far1 - r * 0.45;
      i.tie.hidden = i === origin || long < Math.max(14, r * 0.8); if (!i.tie.hidden) { i.tie.style.width = `${Math.round(long)}px`; i.tie.style.transform = `translate(${Math.round(px)}px,${Math.round(py)}px) rotate(${Math.atan2(y - py, x - px).toFixed(3)}rad)`; }
    }
  };

  // ── what is said of a universe ──
  let switching = false, companyBody: HTMLElement | null = null, companyAt = 0;
  /** A sheet about these universes. While it is open the eye stays with them. */
  const lay = (title: string, us: readonly UniverseId[], body: readonly Child[], foot: readonly Child[] = []): void => {
    switching = true; try { ui.sheet(title, body, { foot, onClose: () => { if (switching || !shown) return; chosen = null; aim(true); } }); } finally { switching = false; }
    // On a phone a sheet about a place leaves room to see it.
    const at = us.length ? document.querySelector<HTMLElement>('#sheets .sheet:not([hidden]):not(.going)') : null; if (at && at.offsetWidth > size().w * 0.8) at.style.maxHeight = '62%';
    chosen = us.length ? us : null; marked = null; aim(true);
  };
  const nameOf = (u: UniverseId): string => called.get(u) ?? 'a universe not met here';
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
    looked(u);
    const c = plv.card(u), s = strands.find((x) => x.u === u), acts = plv.acts(u), of = (k: Act['act']): readonly Act[] => acts.filter((a) => a.act === k), walks = of('walk'), others = strands.filter((x) => x.u !== u), begins = c.places.length > 0 ? beginsAt(plv.world(u)) : null, main = walks.find((a) => a.on === begins) ?? walks[0], fork = of('fork')[0], share = of('share')[0];
    const parting = s?.joins.find((j) => (j.kind === 'fork' || j.kind === 'converge') && j.into === s.knots[0]?.commit);
    const how = c.how === 'fork' ? ['Parted from ', ...joined(c.from), '.'] : c.how === 'converge' ? [...joined(c.from), ' became one here.'] : ['It began by itself, from nothing but the grammar every world shares.'];
    const keepers = c.mine && c.keepers.length === 1 ? ['Kept by you.'] : ['Kept by ', ...c.keepers.flatMap((k, i): Child[] => [i === 0 ? '' : i === c.keepers.length - 1 ? ' and ' : ', ', ...(k.key === plv.me.pub ? ['you'] : [k.name, ' ', h('span', { class: 'mark' }, plv.who(k.key).mark)]), k.present || c.missing > 0 ? '' : ' (named as keeper, not yet heard here)']), '.'];
    const counts = [many(c.commits, 'commit'), many(c.facts, 'claim'), c.open ? many(c.open, 'open paradox', 'open paradoxes') : '', c.held ? `${c.held} let stand` : '', c.missing ? `${c.missing} commits still to come` : ''].filter(Boolean);
    const runs = strands.flatMap((x) => (kin(u, x.u) || x.u === u ? x.knots.filter((k) => k.play).map((k) => ({ ...k, u: x.u, name: x.name })) : []));
    const history = [...(s?.knots ?? [])].reverse(), view = c.mine && c.asks > 0 ? plv.view(u) : null, elsewhere = c.mine && share ? share : null;
    lay(c.name, [u], [
      c.how === 'root' && c.inversion && c.inversion !== c.why ? h('p', { class: 'says' }, c.inversion) : null, c.why ? h('p', { class: 'says' }, c.why) : null,
      h('p', { class: 'note' }, ...how, parting && !c.why ? ` ${plv.cause(parting.into)}` : '', ' ', ...keepers),
      c.sealed ? h('p', { class: 'note' }, 'The keys of its voices are public phrases, so this page holds it still. Change anything in it and a branch of your own begins.') : c.public ? h('p', { class: 'note' }, 'Its keys are public. Anyone can change it.') : null,
      h('p', { class: 'meta' }, u === app.u ? 'You are here. ' : '', `${counts.join(', ')}.`),
      (s?.tips.length ?? 0) > 1 ? h('p', { class: 'note' }, `It has been spoken from ${s!.tips.length} places at once and is not tied together yet. The next thing its keeper says here ties it.`) : null,
      h('div', { class: 'acts' }, ...walks.filter((a) => a !== main).flatMap((a) => doing(a)), ...acts.filter((a) => a.act === 'say' || a.act === 'propose').flatMap((a) => doing(a)),
        u !== app.u && app.session ? ui.button('Open a way to it where I stand', () => { app.openRift(u); }, { title: 'A rift is raised beside you, and this universe shows through it.' }) : null),
      others.length > 0 ? part(ui, 'With another universe', true, h('p', { class: 'note' }, 'Compare them, bring one into the other, or let two strangers touch.'), h('ul', { class: 'list' }, ...ranked(u, others).map((x) => h('li', {}, h('button', { type: 'button', class: 'word', style: 'display:block;width:100%;text-decoration:none', onclick: () => { try { openPair(u, x.u); } catch (e) { refused(e); } } }, h('span', { class: 'says' }, x.name), h('span', { class: 'meta', style: 'display:block' }, relation(u, x.u))))))) : null,
      view ? askedOf(u, view.asks) : null,
      runs.length > 0 ? part(ui, `${many(runs.length, 'run')} walked here and nearby`, false, h('ul', { class: 'list' }, ...runs.slice(-20).reverse().map((r) => runLine(u, r)))) : null,
      history.length > 0 ? part(ui, `${cap1(many(history.length, 'commit'))} of its own`, false, h('p', { class: 'note' }, 'Nothing said is ever taken out. To go back, begin a branch from an earlier moment.'), historyOf(u, history)) : null,
      part(ui, 'Hand it on', false, h('div', { class: 'acts' },
        ui.button('Copy this universe', () => openCopy(u)), c.places.length > 0 ? ui.button('Take this place as splats', () => takeAway(app, u), { title: 'A file that splat viewers and other tools open.' }) : null, ...(elsewhere ? doing(elsewhere) : share ? doing(share) : []),
        host.pod ? ui.button('Keep it in my pod', async () => { const r = await host.pod!.publish(plv.publishArgs(u), (there) => { plv.takeIn(there); return plv.publishArgs(u); }); ui.tell(r.says, { tone: r.ok ? 'good' : 'refused' }); }) : null),
        c.commits === 0 ? null : h('p', { class: 'note' }, `This universe is an Interego descriptor: signed commits in a graph that any pod can hold and any agent can read. ${host.pod ? 'Keep it in my pod puts it in yours, where your other devices and your agents find it.' : 'Opened inside Claude, with an Interego connector, this page also puts it straight into your pod, where your other devices and your agents find it.'}`),
        c.commits === 0 ? null : h('div', { class: 'acts' }, ui.button('Copy it as a descriptor', () => descriptor(u), { title: 'As Turtle, with every signed commit in it. Take one in reads it back.' }))),
      c.sealed || u === app.u ? null : part(ui, 'Let go of it', false, h('p', { class: 'note' }, `It is taken off this device, with every branch of it that you do not keep. Nobody who is here with you can give it back to you unasked. ${c.mine ? 'You keep this one: unless you gave it to somebody or saved it, it is lost for good.' : 'Whoever has it still has it, and you can take it in again from a copy.'}`),
        h('div', { class: 'acts' }, ui.button('Let go of it', async () => {
          if (c.mine && !await ui.ask(`Let go of ${c.name}?`, [], 'Let go of it', 'What you made in it goes with it. If nobody else has it, nothing can bring it back.')) return;
          const n = plv.forget(u, app.u).length; ui.closeSheet(); refresh(); ui.tell(n > 1 ? `${c.name} is gone from here, and ${many(n - 1, 'branch', 'branches')} of it.` : `${c.name} is gone from here.`);
        }, { kind: 'danger' }))),
    ], [...(main ? doing(main, 'main', walks.length > 1 ? main.label : main.label) : []), ...(fork ? doing(fork) : [])]);
  }
  /** The keepers of a universe who stand behind a change to how it is read, and how many of them it takes. */
  const agreed = (u: UniverseId, dot: Dot): { readonly who: ReadonlySet<Pubkey>; readonly takes: number } => {
    const c = plv.store.charters.get(u), who = new Set<Pubkey>(), by1 = plv.store.commits.get(dot.slice(0, 64))?.author; if (by1 !== undefined) who.add(by1);
    for (const id of plv.store.closure(plv.store.heads(u))) { const k = plv.store.commits.get(id); if (k?.ops.some((o) => o.op === 'ratify' && o.u === u && o.dots.includes(dot))) who.add(k.author); }
    for (const k of who) if (!c?.keepers.includes(k)) who.delete(k); return { who, takes: c?.quorum ?? 1 };
  };
  const wants = (n: number): string => `${cap1(COUNTS[n]?.toLowerCase() ?? String(n))} more of its keepers must allow it.`;
  /** Something others ask to change, with what it still takes. One keeper's word may not be enough. */
  const asked = (u: UniverseId, a: { readonly dot: Dot; readonly says: string }): HTMLElement => {
    const { who, takes } = agreed(u, a.dot), left = Math.max(1, takes - who.size);
    return h('li', {}, h('p', { class: 'says' }, a.says), ...(who.has(plv.me.pub) ? [h('p', { class: 'note' }, `You have allowed it. ${wants(left)}`)] : [
      takes > 1 ? h('p', { class: 'note' }, `It takes ${takes} of its keepers. ${who.size === 0 ? 'None has allowed it yet.' : `${listed([...who].map((k) => plv.who(k).name))} ${who.size === 1 ? 'has' : 'have'} allowed it.`}`) : null,
      h('div', { class: 'row' }, ui.button('Allow it', () => {
        const l = plv.say(u, [{ op: 'ratify', u, dots: [a.dot] }], { note: 'Allowed.' }), now1 = agreed(u, a.dot), waits = plv.view(u).asks.some((x) => x.dot === a.dot);
        app.land(l, waits ? `You have allowed it. ${wants(Math.max(1, now1.takes - now1.who.size))}` : 'It counts here now.'); openCard(u);
      }))]));
  };
  /** What others ask to change, a few at a time. It comes after what is there to be done and seen. */
  const askedOf = (u: UniverseId, asks: ReturnType<Pluriverse['view']>['asks']): HTMLElement => {
    const list = h('ul', { class: 'list' }, ...asks.slice(0, 4).map((a) => asked(u, a))); let at = 4; const left = (): string => `${many(asks.length - at, 'more', 'more')}`;
    const more = asks.length > at ? h('button', { type: 'button', class: 'word', onclick: () => { list.append(...asks.slice(at, at += 12).map((a) => asked(u, a))); if (at >= asks.length) more?.remove(); else if (more) more.textContent = left(); } }, left()) : null;
    return part(ui, `${many(asks.length, 'change')} others ask for in how it is read`, asks.length < 4, list, more);
  };
  function openOrigin(): void {
    const kinds = laid?.families.length ?? 0;
    lay('Where they all begin', [], [h('p', { class: 'lede' }, 'Every universe starts from one commit, and it is the same one everywhere.'),
      h('p', { class: 'says' }, 'It says only what has to hold wherever anything is said at all: nothing lies inside itself, nobody dies before they are born, what led to a thing did not come after it. It names no world and no people.'),
      h('p', { class: 'note' }, `That is why two strangers can be read side by side, and brought together, without anyone having planned it. ${kinds > 1 ? `The ${many(strands.length, 'universe')} here come from ${kinds} beginnings that knew nothing of each other.` : ''}`)]);
  }
  /** Whether the two have a past in common, by their histories: a thread that joins two on the picture may be somebody's merge of one into a branch of the other. */
  const kin = (a: UniverseId, b: UniverseId): boolean => a !== b && plv.store.heads(a).length > 0 && plv.store.heads(b).length > 0 && !plv.strangers(a, b);
  /** Those it parted from and those that parted from it come first, then the rest of its family, then strangers. */
  const ranked = (u: UniverseId, xs: readonly Strand[]): readonly Strand[] => { const near = (x: Strand): number => { const me = strands.find((s) => s.u === u); return me?.joins.some((j) => j.from === x.u) || x.joins.some((j) => j.from === u) ? 0 : kin(u, x.u) ? 1 : 2; }; return [...xs].sort((a, b) => near(a) - near(b) || a.lane - b.lane); };
  const relation = (u: UniverseId, v: UniverseId): string => {
    const a = strands.find((s) => s.u === u), b = strands.find((s) => s.u === v), j = [...(a?.joins ?? []).filter((x) => x.from === v), ...(b?.joins ?? []).filter((x) => x.from === u)].map((x) => x.kind);
    if (met.some(([x, y]) => (x === u && y === v) || (x === v && y === u))) return 'they say the same thing now';
    if (a?.joins.some((x) => x.from === v && x.kind === 'fork')) return 'what it parted from'; if (b?.joins.some((x) => x.from === u && x.kind === 'fork')) return 'parted from it';
    return j.includes('converge') ? 'already brought together once' : j.includes('contact') ? 'strangers who have touched' : j.includes('carry') ? 'something was carried between them' : kin(u, v) ? 'they share a past' : 'a stranger: they share only the grammar';
  };
  const historyOf = (u: UniverseId, all: readonly Strand['knots'][number][]): HTMLElement => {
    const line = (k: Strand['knots'][number]): HTMLElement => h('li', {}, h('p', { class: 'says' }, k.note || 'Said without a word about why.'), h('p', { class: 'meta' }, plv.who(k.author).name, k.play ? ', walking there' : '', `. ${plv.cause(k.commit)} `, h('span', { class: 'id', title: 'Its mark in the history' }, k.commit.slice(0, 8))),
      ui.button('Begin a branch from here', async () => {
        const got = await ui.ask('A branch from an earlier moment', [{ id: 'name', label: 'What is it called?', need: true }, { id: 'why', label: 'What is otherwise there?' }], 'Begin it', `It has everything ${nameOf(u)} had up to "${k.note.slice(0, 80)}", and nothing that came after.`, `${u} ${k.commit}`);
        if (got) await app.enter(plv.fork(u, { name: got['name']!, ...(got['why'] ? { why: got['why'] } : {}), at: [k.commit] }));
      }, { kind: 'quiet' }));
    const list = h('ul', { class: 'list' }, ...all.slice(0, 8).map(line)); let at = 8; const more = all.length > 8 ? h('button', { type: 'button', class: 'word', onclick: () => { list.append(...all.slice(at, at += 30).map(line)); if (at >= all.length) more?.remove(); } }, 'Earlier ones') : null;
    return h('div', {}, list, more);
  };
  type Ran = Strand['knots'][number] & { readonly u: UniverseId; readonly name: string };
  /** A run: check that it leads where it says, and take the same steps in another universe to see where the two part. */
  const runLine = (u: UniverseId, r: Ran): HTMLElement => {
    const said = h('div', { class: 'note', role: 'status' }), play = plv.store.commits.get(r.commit)?.play, same = async (onto: UniverseId): Promise<void> => {
      said.textContent = 'Walking it again…'; await new Promise((ok) => setTimeout(ok, 30));
      const t = plv.transplant(r.commit, onto), w = plv.words(onto), n = nameOf(onto);
      said.textContent = t.why ?? (t.same ? `The same steps in ${n} come to the same ending. Nothing that differs there was in their way.` : `The same steps in ${n} part from it after ${clock(t.partsAt ?? 0)}. ${t.differs.slice(0, 3).map((d) => `${w.capital(w.name(d.s))}, ${w.label(d.p)}: ${d.here || 'nothing'} here, ${d.there || 'nothing'} there.`).join(' ')}`);
    };
    return h('li', {}, h('p', { class: 'says' }, r.note || 'A run.'), h('p', { class: 'meta' }, `${plv.who(r.author).name}, in ${r.name}`, play ? `, ${clock(play.ticks)}` : ''), h('div', { class: 'row' },
      ui.button('Check it', async () => { said.textContent = 'Replaying…'; const v = await rechecked(plv, r.commit, ({ ticks, of }) => { said.textContent = `Replaying${play && of > play.ticks ? ' this and the walks before it' : ''}… ${clock(ticks)} of ${clock(of)}`; }, () => !said.isConnected); if (!v) return; if (play) said.replaceChildren(...replayed(ui, v, play, r.author).filter((x): x is Node => x instanceof Node)); else said.textContent = v.why; }),
      r.u !== u ? ui.button(`The same steps in ${nameOf(u)}`, () => same(u)) : strands.some((x) => kin(u, x.u)) ? ui.button('The same steps elsewhere', async () => { const got = await ui.ask('The same steps in another universe', [{ id: 'to', label: 'In which?', need: true, options: strands.filter((x) => kin(u, x.u)).map((x) => ({ value: x.u, label: x.name })) }], 'Walk them there', 'Every step is taken again exactly as it was, and you are told where the two runs part.', `${u} ${r.commit}`); if (got) await same(got['to']!); }) : null), said);
  };

  // ── two universes ──
  function openPair(u: UniverseId, v: UniverseId): void {
    const acts = plv.acts(u).filter((a) => a.on === v), touch = acts.find((a) => a.act === 'contact'), bring = acts.find((a) => a.act === 'converge'), a = plv.card(u), b = plv.card(v), d = plv.compare(u, v), wa = plv.words(u), wb = plv.words(v);
    const only = (w: typeof wa, of: UniverseId, facts: readonly Fact[], cls: string): readonly Child[] => { const g = gist(plv.view(of), facts), met = whole(facts, plv.view(of === u ? v : u).facts).map((f) => w.name(f.s)); return facts.length === 0 ? [h('p', { class: 'note' }, 'Nothing.')] : [met.length > 0 ? h('p', { class: 'says' }, `Told of in this one and not in the other: ${met.length > 12 ? `${met.slice(0, 12).join(', ')} and ${met.length - 12} more` : listed(met)}.`) : null, g.told.length > 0 ? some(ui, g.told.map((f) => ended(w.claim(f))), cls) : null, g.smaller > 0 ? h('p', { class: 'meta' }, `${g.told.length > 0 ? 'And ' : ''}${many(g.smaller, 'smaller thing')}: where things stand, what people are dressed in, how it all works.`) : null]; };
    lay(`${a.name} and ${b.name}`, [u, v], [
      h('p', { class: 'lede' }, touch ? 'They share no past, only the grammar both began from.' : d.same ? 'They have come to say the same thing.' : `They say ${many(d.shared, 'thing')} in common. ${many(d.onlyA.length, 'claim')} only in ${a.name}, ${d.onlyB.length.toLocaleString('en')} only in ${b.name}.`),
      touch ? h('p', { class: 'note' }, touch.means) : null,
      !d.same && !touch ? part(ui, `Only in ${a.name}`, false, ...only(wa, u, d.onlyA, 'loss')) : null,
      !d.same && !touch ? part(ui, `Only in ${b.name}`, false, ...only(wb, v, d.onlyB, 'gain')) : null,
      d.paradoxA.length + d.paradoxB.length > 0 && !touch ? h('p', { class: 'meta' }, `${many(d.paradoxA.length, 'paradox', 'paradoxes')} only in ${a.name}, ${d.paradoxB.length} only in ${b.name}.`) : null,
      bring && !bring.ready ? h('p', { class: 'need' }, bring.need) : null,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'word', onclick: () => openPair(v, u) }, `The other way round: from ${b.name}`), h('button', { type: 'button', class: 'word', onclick: () => choose(u) }, `Back to ${a.name}`)),
    ], [
      ...(touch ? doing(touch, 'main', 'Let them touch', () => touching(touch, u, v)) : []),
      ...(bring?.ready ? [ui.button(touch ? 'What if they became one?' : `See what ${a.name} would gain`, () => openPreview(u, v), { kind: touch ? 'quiet' : 'main' })] : []),
    ]);
  }
  async function touching(a: Act, u: UniverseId, v: UniverseId): Promise<void> {
    const had = placesNow(plv); await app.act(a);
    const at = plv.card(u).mine ? u : app.u, seam = begun(plv, had, u, at); if (!shown || !seam) return;
    refresh(); lay(seam.name, [at, v], [h('p', { class: 'lede' }, `${seam.name} is where ${nameOf(at)} and ${nameOf(v)} touch.`), h('p', { class: 'says' }, 'It lies in neither and answers to both. What either world never said about itself, the other says there: its light, its tides, what it takes for a thing to hold.')],
      [ui.button(`Walk in ${seam.name}`, () => app.enter(at, seam.id), { kind: 'main' }), ui.button('Stay on the Loom', () => { ui.closeSheet(); }, { kind: 'quiet' })]);
  }
  function openPreview(u: UniverseId, v: UniverseId): void {
    const x = bringing(app, u, v);
    lay(x.title, [u, v], x.body, [
      ui.button('Bring them together', () => { const r = x.yes(); x.land(r); refresh(); if (shown) choose(r.u); }, { kind: 'main' }),
      ui.button('Leave them apart', () => openPair(u, v), { kind: 'quiet' }),
    ]);
  }

  // ── handing on and taking in ──
  /** The universe as what is published to a pod: a graph that describes it, with the signed commits inside. It is copied, and nothing is sent. */
  async function descriptor(u: UniverseId): Promise<void> {
    const text = String(plv.publishArgs(u)['graph_content']), kb = `${Math.max(1, Math.round(text.length / 1024)).toLocaleString('en')} KB`, name = `${nameOf(u).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'universe'}.ttl`;
    if (await host.copy(text)) { ui.tell(`Copied ${nameOf(u)} as an Interego descriptor, ${kb} of Turtle. A pod can hold it as it is, and Take one in reads it back.`, { tone: 'good' }); return; }
    await app.file(name, text, { what: `${nameOf(u)}, as an Interego descriptor`, said: `This page could not reach the clipboard, so it is saved as ${name}, ${kb}. Take one in reads it back.` });
  }
  function openCopy(u: UniverseId): void {
    // A walk of one's own in a world of one's own starts where it was left. What is given to a friend starts where it was written to.
    const home = plv.written(u), walk = home !== u; const c = plv.card(u), m = plv.manifest([u]), standing = (): UniverseId => plv.clean(u, `${c.name}, as it stands`);
    const kb = (text: string): string => `${Math.max(1, Math.round(text.length / 1024)).toLocaleString('en')} KB`, short = plv.exportShort([u]), left = short.leans?.of ?? [], whole = plv.copyText([u]).length;
    const whoever = m.scans.files === 0 ? '' : ` They can ask you for the ${m.scans.files === 1 ? 'scan' : 'scans'}.`, page = !host.zips && location.protocol.startsWith('http') ? ` (${location.origin}${location.pathname})` : '';
    const give = async (w: UniverseId): Promise<void> => {
      const text = `${nameOf(w)}, a universe in Pluriverse. Open Pluriverse${page}, choose Everything, then the Loom, then Take one in, and paste all of this there.\n\n${writeBundle(plv.exportShort([w]))}`;
      if (await host.copy(text)) { ui.tell(`Copied, ${kb(text)}. It begins with a line that tells whoever gets it what to do.${whoever}`, { tone: 'good' }); return; }
      lay(`${nameOf(w)}, as text`, [w], [h('p', { class: 'note' }, 'This page could not reach the clipboard. Select it all and copy it by hand.'), h('textarea', { class: 'raw', readonly: true, rows: '10', 'aria-label': 'The universe as text', value: text, onfocus: (e: Event) => (e.target as HTMLTextAreaElement).select() }), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'word', onclick: () => openCopy(w) }, `Back to copying ${nameOf(w)}`))]);
    };
    /** A file always holds all of it, so that it can be read by a page that came with other worlds, or none. */
    const keep = async (w: UniverseId): Promise<void> => {
      const text = plv.copyText([w]), name = `${nameOf(w).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'universe'}.json`;
      await app.file(name, text, { what: `${nameOf(w)}, as text`, said: `${name}, ${kb(text)}, with all of its past. Whoever gets it drops it on this page, or chooses it under Take one in.${whoever}`, note: `It is ${kb(text)}, with all of its past. Whoever gets it pastes it under Take one in, in the Loom.${whoever}` });
    };
    lay(`Copy ${c.name}`, [u], [
      walk ? h('p', { class: 'says' }, `This is ${nameOf(home)} with what you did on your walks there. Whoever has it begins where you left off. To let them begin at the beginning, give them ${nameOf(home)}.`) : null,
      h('p', { class: 'lede' }, `It carries its whole past: ${many(m.commits, 'commit')} by ${many(m.keys, 'voice')}.`),
      c.mine && !app.named ? h('div', { class: 'part' }, h('p', { class: 'note' }, 'It does not say yet who wrote it.'), h('div', { class: 'row' }, ui.button('Say who wrote it', async () => { if (await app.callMe()) { plv.signed(u); openCopy(u); } }))) : null,
      h('p', { class: 'note' }, left.length > 0 ? `As text it is ${kb(writeBundle(short))}, and leaves out ${listed(left)}, which every copy of this page has. As a file it is ${Math.max(1, Math.round(whole / 1024)).toLocaleString('en')} KB and leaves out nothing.` : `It is ${Math.max(1, Math.round(whole / 1024)).toLocaleString('en')} KB, as text or as a file.`),
      ...[m.universes.filter((n) => n !== c.name && !left.includes(n))].map((xs) => (xs.length > 0 ? h('p', { class: 'note' }, `With it ${xs.length === 1 ? 'goes the universe' : 'go the universes'} it came from: ${listed(xs)}.`) : null)),
      m.scans.says !== '' ? h('div', { class: 'part' }, h('h3', {}, m.scans.files === 1 ? 'A scan that stays behind' : 'Scans that stay behind'), h('p', { class: 'note' }, m.scans.says),
        plv.shared().includes(u) ? null : h('p', { class: 'note' }, `Your page hands over ${m.scans.files === 1 ? 'the file' : 'the files'} only while ${c.name} is being given out, and it is not.`), plv.shared().includes(u) ? null : h('div', { class: 'row' }, ui.button('Give it out', async () => { await app.give(u); if (plv.shared().includes(u)) openCopy(u); }))) : null,
      m.alarms.length > 0 ? h('div', { class: 'part' }, h('h3', { class: 'no' }, 'Look at these before you hand it to anyone'), some(ui, m.alarms, 'opens', 8)) : null,
      m.takenBack.length > 0 ? h('div', { class: 'part' }, h('h3', {}, 'Taken back since, and still in the history'), h('p', { class: 'note' }, 'Whoever has the copy can read these.'), some(ui, m.takenBack, 'struck', 5), h('p', { class: 'note' }, 'A copy of only what stands leaves these out. It will say that all of this is yours, and no longer who said what.')) : h('p', { class: 'note' }, 'Nothing in it has been taken back.'),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'word', onclick: () => choose(u) }, `Back to ${c.name}`)),
    ], [walk ? ui.button(`Copy ${nameOf(home)} instead`, () => openCopy(home), { kind: 'main' }) : null, ui.button(walk ? 'Copy all of this' : 'Copy all of it', () => give(u), walk ? {} : { kind: 'main' }), ui.button('Save it as a file', () => keep(u)), m.takenBack.length > 0 ? ui.button('Copy only what stands', async () => { const w = standing(); refresh(); await give(w); }, { title: 'Begins a new universe, under your key, that says what still stands and nothing else, and copies that.' }) : null]);
  }
  function openTake(): void {
    const box = h('textarea', { id: 'take-text', rows: '5', autocomplete: 'off', spellcheck: 'false' }), pod = h('div', {}), pick = h('input', { type: 'file', multiple: true, accept: '.json,.txt,.ttl,.trig,.md,application/json,text/plain,text/turtle', hidden: true, onchange: () => { const files = [...(pick.files ?? [])]; pick.value = ''; void readFiles(files).catch(ui.wrong); } });
    lay('Take one in', [], [
      h('p', { class: 'note' }, 'Every signature is checked. It comes in beside what is here, and changes nothing until you let them touch or bring them together.'),
      h('div', { class: 'row' }, ui.button('Choose a file', () => { pick.click(); }), pick), h('p', { class: 'note' }, 'You can also drop one anywhere on this page.'),
      h('div', { class: 'field' }, h('label', { for: 'take-text' }, 'Or paste what you were given'), box), pod,
    ], [ui.button('Take it in', async () => { if (box.value.trim() === '') throw new Refusal('nothing-given', 'Nothing has been pasted yet.', 'Paste the text you were given, or choose a file.'); await takeIn(box.value); }, { kind: 'main' })]);
    if (host.pod) void fromPod(host.pod, pod);
  }
  /** What the reader keeps in their pod, by name. It may take a while to be read, and the rest of the sheet does not wait for it. */
  async function fromPod(at: NonNullable<App['host']['pod']>, into: HTMLElement): Promise<void> {
    const say = (...xs: Child[]): void => { into.replaceChildren(...xs.filter((x): x is Node => x instanceof Node)); }, title = h('h3', {}, 'In your pod');
    say(title, h('p', { class: 'note', role: 'status' }, 'Looking there now.'));
    try {
      const { kept, shut } = await at.find(), seen = kept.flatMap((k) => { const b = bundleIn(k.text), c = b?.charters.find((x) => x.id === k.u) ?? b?.charters[b.charters.length - 1]; return b && c ? [{ ...k, c, b }] : []; }), closed = shut + kept.length - seen.length;
      say(title, seen.length === 0 && closed === 0 ? h('p', { class: 'note' }, 'You have not kept a universe there yet.') : null, seen.length > 0 ? h('ul', { class: 'list' }, ...seen.map(({ text, when, c, b }) => {
        const by1 = c.keepers[0] ?? c.by, mine = b.heads.find((x) => x.u === c.id)?.by, date = when ? new Date(when) : null;
        return h('li', {}, h('p', { class: 'says' }, String(c.name).slice(0, 120)), h('p', { class: 'meta' }, [by1 === plv.me.pub ? 'yours' : `kept by ${plv.who(by1).name} ${plv.who(by1).mark}`, mine !== undefined && mine !== by1 ? `as ${plv.who(mine).name} had it` : '', `${Math.max(1, Math.round(text.length / 1024)).toLocaleString('en')} KB`, date && Number.isFinite(date.getTime()) ? date.toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }) : ''].filter(Boolean).join(', ')), h('div', { class: 'row' }, ui.button('Take this in', () => takeIn(text))));
      })) : null, closed > 0 ? h('p', { class: 'note' }, `${many(closed, 'more is', 'more are')} there and could not be opened from here.`) : null);
    } catch (e) { say(title, h('p', { class: 'need no' }, e instanceof Refusal ? `${e.message} ${e.next}`.trim() : 'Your pod could not be read just now.')); }
  }
  async function readFiles(files: readonly File[]): Promise<void> { for (const f of files) { if (f.size > 64e6) throw new Refusal('too-large', `${f.name} is too large to be a universe.`, 'Choose another file.'); await takeIn(await f.text()); } }
  /** The worlds that come with the page are read one after another. What goes on from one of them has to wait until it is here. */
  const packsRead = async (): Promise<void> => { const till = now() + 12_000; while (now() < till && !PACKS.every((p) => plv.cards().some((c) => c.name === p.title && c.sealed))) await new Promise((ok) => setTimeout(ok, 200)); };
  async function takeIn(given: string): Promise<void> {
    if (/"leans"\s*:/.test(given)) await packsRead();
    const had = new Map(plv.cards().map((c) => [c.u, plv.store.heads(c.u).join()])), r = plv.takeIn(given), now1 = plv.cards(), fresh = now1.filter((c) => !had.has(c.u)), n = r.added.commits, trouble = [r.parked.length ? `${many(r.parked.length, 'commit')} ${r.parked.length === 1 ? 'waits' : 'wait'} for a past that did not come with ${r.parked.length === 1 ? 'it' : 'them'}` : '', r.refused.length ? `${r.refused.length} refused: ${r.refused[0]!.why}` : ''].filter(Boolean).join('. ').replace(/\.$/, '');
    if (r.lacks) { refresh(); throw new Refusal('leans', `It goes on from ${listed(r.lacks)} as another copy of this page has ${r.lacks.length === 1 ? 'it' : 'them'}, and that is not what is here.`, 'Ask whoever sent it to save it as a file: a file leaves out nothing.'); }
    refresh();
    if (n + r.added.heads + r.added.charters === 0) { ui.tell(trouble || 'You have all of that already.', trouble ? { tone: 'refused' } : {}); return; }
    const past = n === 0 ? 'You had all of its past already.' : `${many(n, 'new commit')}, every one checked.`;
    // What was here already and has grown by it is named as well.
    const grown = fresh.length > 0 ? [] : now1.filter((c) => had.get(c.u) !== plv.store.heads(c.u).join()), met = [...fresh, ...grown];
    if (fresh.length > 0) cameAre({ ...came(), ...Object.fromEntries(fresh.map((c) => [c.u, false])) }); const newest = fresh[fresh.length - 1], shows = met[met.length - 1], says = `${met.length > 0 ? `${listed(met.slice(0, 3).map((c) => c.name))}${met.length > 3 ? ' and others' : ''}. ` : ''}${past}${trouble ? ` ${trouble}.` : ''}`;
    if (newest && !shown && !trouble) tellOf(newest.u, says); else { ui.tell(says, { tone: trouble ? 'refused' : 'good' }); if (newest && !shown) tellOf(newest.u, `${newest.name} has come.`); }
    if (fresh.length > 0) app.reveal('loom'); if (shown) measure();
    if (shows && shown) { ui.closeSheet(); chosen = [shows.u]; aim(true); setTimeout(() => { if (shown && chosen?.[0] === shows.u) choose(shows.u); }, ui.reducedMotion || !newest ? 0 : 3600); }
  }
  /** Where an asking stands, in words. The universe may still be on its way here. */
  const cap1 = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
  const told1 = (): void => { companySaid = ''; tellCompany(); };
  /** Those who walk, or would: on one channel. */
  const walkLines = (r: Road): Child[] => {
    const w = app.along, here = r.channel.up?.() !== false && r.peer.stats().here.some((x) => x.by !== undefined && x.by !== plv.me.pub), names = (xs: readonly { readonly name: string }[]): string => listed(xs.map((x) => x.name));
    if (w) return r.together.walk !== w ? [] : [h('div', { class: 'acts' }, h('p', { class: 'says' }, `You are walking with ${names(w.walkers.filter((x) => !x.you && x.here))} in ${whereIs(plv, w.u, w.place.id)}. Time goes on there while you read.`), ui.button('Go back to them', () => app.go('walk'), { kind: 'main' }))];
    const asks = r.together.asks(), mine = asks.find((a) => a.yours);
    return [
      ...asks.filter((a) => !a.yours).map((a) => h('div', { class: 'acts' }, h('p', { class: 'says' }, `${cap1(a.name)} asks who will walk with them in ${whereIs(plv, a.u, a.place)}.`),
        a.cannot !== null ? h('p', { class: 'note' }, a.cannot) : a.joined ? h('p', { class: 'note' }, comes(a)) : null,
        a.cannot !== null ? null : a.joined ? ui.button('Stay here after all', () => { r.together.withdraw(); told1(); }, { kind: 'quiet' }) : ui.button('Go with them', async () => { await app.come(r, a.id); told1(); }, { kind: 'main' }))),
      mine ? h('div', { class: 'acts' }, h('p', { class: 'says' }, `You have asked who will walk with you in ${whereIs(plv, mine.u, mine.place)}.`), h('p', { class: 'note' }, waits(mine)),
        mine.coming.length > 0 ? ui.button('Set out now', () => { r.together.begin(); }, { kind: 'main' }) : null, ui.button('Ask no longer', () => { r.together.withdraw(); told1(); }, { kind: 'quiet' }))
        : here && !asks.some((a) => a.joined) && app.session ? h('div', { class: 'acts' }, ui.button('Walk together', async () => { await askOut(app, r); told1(); }, { kind: asks.length > 0 ? 'quiet' : 'main' }), h('p', { class: 'need' }, `Ask them to step in beside you in ${whereIs(plv, app.session.u, app.session.place.id)}.`)) : null,
      r.channel.up?.() !== false && r.peer.stats().here.length > 0 && r.peer.stats().here.every((x) => x.by === plv.me.pub) ? h('p', { class: 'note' }, 'That is you, in another window with the same key. To walk together, open this page in another browser or on another device, or have somebody else come.') : null,
    ];
  };
  const companyLines = (): Child[] => {
    // Over a channel that is down nobody can be heard, whoever was heard a moment ago.
    const here = app.company.map((r) => { const s = r.peer.stats(); return { r, n: r.name, s: r.channel.up?.() === false ? { ...s, here: [] } : s }; }), given = plv.shared(), parts = app.along ? [] : app.parts(), owing = app.along ? null : app.owing(), files = new Map(plv.scans(given).map((x) => [x.hash, x.bytes])), scans = { files: files.size, bytes: [...files.values()].reduce((a, b) => a + b, 0) }, spoilt = app.scans.refused().length, lent = [...new Set(app.company.flatMap((r) => r.together.lending() ?? []))];
    return [
      here.length === 0 ? h('p', { class: 'says' }, 'This page has no way to hear anyone at the moment. Copy a universe and hand it over instead.') : null,
      owing ? h('div', { class: 'part' }, h('p', { class: 'says' }, `Your part of the walk with ${listed(owing)}${plv.card(app.u).mine ? ` is in ${nameOf(app.u)}, and they` : ' is only here, and they'} cannot have it until you give it out.`), h('div', { class: 'acts' }, ui.button('Give it out', async () => { if (app.session?.changed && !app.along) app.keep(); await app.give(app.u); told1(); }, { kind: 'main' }))) : null,
      ...parts.map((p) => h('div', { class: 'part' }, h('p', { class: 'says' }, `${cap1(p.name)}’s part of a walk you were in is here, in ${nameOf(p.u)}. ${cap1(nameOf(app.u))} does not hold it yet.`), h('div', { class: 'acts' }, ui.button('See the two together', () => openPreview(app.u, p.u))))),
      ...here.map(({ r, n, s }) => h('div', { class: 'part' }, h('h3', {}, cap1(n)), r.channel.up?.() === false ? h('p', { class: 'need no', role: 'status' }, r.channel.why?.() ?? 'This relay cannot be reached. Trying again.') : s.here.length === 0 ? h('p', { class: 'note' }, 'Nobody is here yet.') : null,
        s.here.length === 0 ? null : h('ul', { class: 'list' }, ...s.here.map((x) => {
          const busy = x.universes.length > 0 || given.length > 0 || r.together.lending() !== null, step = !busy ? null : h('span', { class: `meta ${x.inStep ? 'ok' : 'wait'}` }, x.inStep ? 'in step' : s.waiting > 0 ? `waiting for ${s.waiting}` : 'catching up'), left = seen.get(`${roadOf(r)} ${x.by}`)?.stopped ?? new Map<UniverseId, number>();
          return h('li', {}, h('div', { class: 'spread' }, h('p', { class: 'says' }, x.by === plv.me.pub ? 'You, somewhere else' : (x.by ? plv.who(x.by).name : x.name) || 'someone', ' ', x.by ? (x.by !== plv.me.pub && plv.who(x.by).name.includes(plv.who(x.by).mark) ? null : h('span', { class: 'mark' }, plv.who(x.by).mark)) : h('span', { class: 'meta' }, 'has not shown their key')), step), h('p', { class: 'meta' }, x.universes.length ? `Gives out ${listed(x.universes.slice(0, 5).map((y) => called.get(y.u) ?? y.name))}${x.universes.length > 5 ? ' and others' : ''}.` : 'Gives nothing out.'),
            ...[...left].filter(([u]) => plv.store.heads(u).length > 0).slice(0, 5).map(([u, at]) => h('p', { class: 'meta' }, `No longer gives out ${nameOf(u)}. What you have of it is as of ${hour(at)}.`)));
        })),
        ...[...seen].filter(([k, x]) => k.startsWith(`${roadOf(r)} `) && !s.here.some((y) => k === `${roadOf(r)} ${y.by}`) && Date.now() - x.last < 12 * 3600e3).slice(-6).map(([, x]) => h('p', { class: 'meta' }, `${cap1(x.name)} was here until ${hour(x.last)}.`)),
        s.refused.length > 0 ? h('p', { class: 'need no' }, `${s.refused.length === 1 ? 'One thing that came was' : `${s.refused.length} things that came were`} refused: ${s.refused[0]!.why}`) : null, ...walkLines(r),
        host.channels.some((c) => c.channel === r.channel) ? null : h('div', { class: 'row' }, r.at !== undefined && readMeeting(r.at) !== null ? ui.button('Show the link', () => { app.meet(r); }) : null, ui.button('Leave this channel', async () => { if (app.along && r.together.walk === app.along && !await app.goAlone('You are about to leave the channel you walk over.')) return; app.quit(r); told1(); }, { kind: 'quiet' })))),
      h('div', { class: 'part' }, h('h3', {}, 'What you give out'), h('p', { class: 'note' }, given.length === 0 ? (lent.length > 0 ? `Only ${listed(lent.map(nameOf))}, for your walk together, and until it is over.` : 'Nothing yet. Nobody is given anything until you say so.') : 'Whoever is here is given these, with all of their past, and whatever is said in them next.'), scans.files > 0 ? h('p', { class: 'note' }, `${scans.files === 1 ? 'The file of one scan goes' : `The files of ${scans.files} scans go`} with them, ${weight(scans.bytes)}, to whoever asks while you are here.`) : null, spoilt > 0 ? h('p', { class: 'note' }, `${spoilt === 1 ? 'A file that was sent for a scan was' : `${spoilt} files that were sent for scans were`} not what had been asked for, and ${spoilt === 1 ? 'was' : 'were'} thrown away.`) : null,
        h('div', { class: 'pick' }, ...strands.filter((x) => x.tips.length > 0 && (given.includes(x.u) || plv.card(x.u).mine)).map((x) => { const box = h('input', { type: 'checkbox', 'aria-label': nameOf(x.u), checked: given.includes(x.u), onchange: () => { void (async () => { if (box.checked) await app.give(x.u); else { plv.share(x.u, false); for (const r of app.company) r.peer.hello(); ui.tell(`${nameOf(x.u)} is given out no longer. Whoever has it keeps what they have.`); } })().catch(refused).finally(() => { box.checked = plv.shared().includes(x.u); told1(); }); } }); return h('label', {}, box, h('span', {}, nameOf(x.u))); }))),
    ];
  };
  let companySaid = '', /** When a finger last came down on it: what is under a finger is not drawn afresh before it has been pressed. */ pressedAt = -1e9;
  /** Who has been here while this page was open, when they were last heard, and what they gave out and do so no longer. */
  const seen = new Map<string, { readonly name: string; readonly last: number; readonly gives: readonly UniverseId[]; readonly stopped: ReadonlyMap<UniverseId, number> }>();
  /** Two rooms go by the same name, and are told apart by their links. */
  const roadOf = (r: Road): string => r.at ?? r.name;
  const hour = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const lookRound = (): void => {
    for (const r of app.company) if (r.channel.up?.() !== false) for (const x of r.peer.stats().here) {
      if (x.by === '' || x.by === plv.me.pub) continue; const k = `${roadOf(r)} ${x.by}`, had = seen.get(k), gives = x.universes.map((y) => y.u), stopped = new Map(had?.stopped);
      for (const u of had?.gives ?? []) if (!gives.includes(u)) stopped.set(u, had!.last); for (const u of gives) stopped.delete(u);
      seen.delete(k); seen.set(k, { name: plv.who(x.by).name, last: Date.now(), gives, stopped }); if (seen.size > 60) seen.delete(seen.keys().next().value!);
    }
  };
  setInterval(lookRound, 2000);
  /** Who is here changes by itself. It is written again only when it has. */
  const tellCompany = (): void => { const said = JSON.stringify([[...seen].map(([k, x]) => [k, [...x.stopped]]), app.company.map((c) => [c.name, c.channel.up?.(), c.together.lending(), c.peer.stats().here.map((x) => ({ ...x, last: 0 })), c.peer.stats().waiting, c.together.asks(), c.together.walk === app.along]), app.along?.walkers.map((x) => x.here), app.u, app.parts(), app.owing(), plv.shared(), strands.length]); if (!companyBody || said === companySaid) return; companySaid = said; const at = document.activeElement; if (at instanceof HTMLInputElement && companyBody.contains(at) && companyBody.childElementCount > 0) at.blur(); companyBody.replaceChildren(...companyLines().filter((x): x is Node => x instanceof Node)); };
  function openCompany(): void {
    companyBody = h('div', { class: 'those', onpointerdown: () => { pressedAt = performance.now(); } }); companySaid = '';
    lay('Company', [], [h('p', { class: 'note' }, 'Anyone on the same channel is given what you give out, and you are given what they do. Between your own tabs nothing leaves this device. Whoever runs anything else that carries it, a relay for one, can read what passes through, and could keep it. Only in a room that you have a link to is it sealed, so that they cannot. Everything that comes is checked, and stands beside what is yours.'), companyBody],
      host.relay ? [ui.button('Meet somebody', () => { app.meet(); }, { kind: 'main' }), ui.button('Join a relay', async () => { const met: { r?: Road; off?: boolean } = {}; const got = await ui.ask('Join a relay', [{ id: 'at', label: 'Its address', need: true, unkept: true, ...(app.relayed === null ? {} : { value: app.relayed }), hint: 'It begins with wss://, or with ws:// when it runs on this machine and the browser lets this page reach it. A relay repeats to everyone else what each one sends. Whoever runs it can read all of that, and could keep it. A link that somebody sent you does here too, and what is said there is sealed.' }], 'Join', undefined, undefined, async (x) => { const r = await app.reach(x['at']!, () => met.off === true); if (r) met.r = r; }), { r } = met; if (!got || !r) { met.off = true; return; } companySaid = ''; tellCompany(); ui.tell(`Joined ${r.name}.`, { tone: 'good' }); })] : []);
    for (const c of app.company) c.peer.hello(); lookRound(); tellCompany();
  }
  function openList(): void {
    const at = laid; if (!at) return; const visit = toVisit(), held = strands.filter((s) => plv.card(s.u).mine).map((s) => s.u).sort((a, b) => Number(b === app.u) - Number(a === app.u)), rank = (g: readonly UniverseId[]): number => { const n = visit.findIndex((s) => g.includes(s.u)); return n < 0 ? 99 : n; };
    const entry = (u: UniverseId, head1: boolean): HTMLElement => {
      const c: Card = plv.card(u), says = head1 ? c.inversion || c.why : c.why, notes = [u === app.u ? 'you are here' : '', c.mine ? 'yours' : '', c.how === 'fork' ? `parted from ${listed(c.from.map(nameOf))}` : c.how === 'converge' ? `${listed(c.from.map(nameOf))} became one` : ''].filter(Boolean).join(', ');
      return h('button', { type: 'button', class: 'word', style: 'display:block;width:100%;text-decoration:none', onclick: () => choose(u) }, h('span', { style: head1 ? 'display:block;font:400 1.375rem/1.3 var(--serif)' : 'display:block;font:400 1.125rem/1.35 var(--serif)' }, nameOf(u)), says ? h('span', { class: 'note', style: 'display:block' }, says) : null, notes ? h('span', { class: 'meta', style: 'display:block' }, cap1(notes)) : null);
    };
    lay('Every universe here', [], [
      visit.length > 1 ? h('p', { class: 'lede' }, `There are ${COUNTS[visit.length]?.toLowerCase() ?? visit.length} worlds to visit, ${listed(visit.map((s) => s.name))}, and others that grew out of them.`) : null,
      held.length > 0 ? h('section', { class: 'part' }, h('h3', {}, 'What you keep'), h('ul', { class: 'list' }, ...held.map((u) => h('li', {}, entry(u, false))))) : null, held.length > 0 ? h('section', { class: 'part' }, h('h3', {}, 'All of them, by what they grew from')) : null,
      ...[...at.families].sort((a, b) => rank(a) - rank(b)).map((g) => { const root = visit.find((s) => g.includes(s.u))?.u ?? g.find((u) => plv.store.charters.get(u)?.how === 'root') ?? g[0]!, rest = g.filter((u) => u !== root); return h('section', { class: 'part' }, entry(root, true), rest.length > 0 ? h('ul', { class: 'list', style: 'margin-left:18px' }, ...rest.map((u) => h('li', {}, entry(u, false)))) : null); }),
    ]);
  }

  // ── coming and going ──
  /** Everything the renderer was told about these objects is gone when another pane has shown its own cloud. */
  const again = (): void => { app.renderer.setCloud(scene); for (let i = 0; i < 16; i++) { app.renderer.setUniverse(i, 1, [1, 1, 1], null); app.renderer.setWeather(null, i); } app.renderer.setMark(null); for (const i of isles.values()) i.set = ''; for (const t of threads.values()) t.set = ''; changed = false; };
  const refresh = (): void => { if (!shown) return; measure(); };
  // A universe can be let go of, or pasted, wherever one is on the page. Any other kind of file is left to whoever builds.
  const ours = (files: readonly File[]): boolean => files.length > 0 && files.every((f) => /\.(json|txt|ttl|trig|md)$/i.test(f.name));
  document.addEventListener('drop', (e) => { const files = [...(e.dataTransfer?.files ?? [])]; if (!ours(files)) return; e.preventDefault(); e.stopPropagation(); void readFiles(files).catch(refused); }, { capture: true });
  document.addEventListener('paste', (e) => { const on1 = e.target as Element | null, text = e.clipboardData?.getData('text/plain') ?? ''; if (on1?.closest?.('input,textarea,[contenteditable]') || !/"plv"\s*:\s*1\b/.test(text)) return; e.preventDefault(); void takeIn(text).catch(refused); });
  let said = '';
  return {
    el, refresh, frame, preview(into, from) { refresh(); openPreview(into, from); }, company() { refresh(); openCompany(); },
    came: cameOver,
    arrivals() { const us = Object.entries(came()).filter(([u, told]) => !told && u !== app.u && plv.store.charters.has(u)).map(([u]) => u), u = us[us.length - 1]; if (u !== undefined) tellOf(u, `${listed(us.slice(-3).map((x) => plv.card(x).name))}${us.length > 3 ? ' and others' : ''} ${us.length === 1 ? 'has' : 'have'} come, and you have not looked at ${us.length === 1 ? 'it' : 'them'} yet.`); },
    show() {
      if (shown) return; shown = true; said = canvas.getAttribute('aria-label') ?? ''; canvas.setAttribute('aria-label', 'Every universe as an island on a thread. Arrow keys turn it, plus and minus come nearer; the List has them all in words.');
      for (const [k, f] of on) { canvas.addEventListener(k, f as EventListener, { passive: false }); if (k !== 'keydown') tags.addEventListener(k, f as EventListener, { passive: false }); } fingers.clear(); chosen = null; marked = null; side.of = ''; diving = null; touched = now(); wide = size().w / Math.max(1, size().h) > 0.95; companyBody = null;
      again(); measure(); for (const i of isles.values()) if (i.there) { i.at = i.to; i.moved = 0; } head.hidden = false; origin.w = 0; ring.hidden = true; const b = clear(), s = size(); centre = { x: (b.x0 + b.x1) / 2 - s.w / 2, y: (b.y0 + b.y1) / 2 - s.h / 2 }; aim(false);
      // One comes up out of the place one was in, and sees what it hangs on.
      const here = laid?.hung.get(app.u); if (here && !ui.reducedMotion) { [eye.x, eye.y, eye.z] = here.at; eye.dist = 42; eye.pitch = 0.62; }
    },
    hide() { if (!shown) return; shown = false; canvas.setAttribute('aria-label', said); for (const [k, f] of on) { canvas.removeEventListener(k, f as EventListener); tags.removeEventListener(k, f as EventListener); } fingers.clear(); for (const i of names.values()) away(i); },
  };
}
