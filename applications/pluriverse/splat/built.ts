/**
 * Painters for everything people build.
 *
 * Built things are laid, not modelled: stones go down in courses, boards side by side, thatch in layers from the eave up, each one a stroke or
 * two over a dark coat that shows in the joints. A skin is a surface measured in metres, so the same courses run round a tower or along a wall.
 *
 * Parts, for whoever moves them: `light` holds whatever shines by itself, `smoke` what rises, `sails` turn about z, `wheel` and `wheels` about x,
 * `dish` about y, `bell` swings about z, `sail` is cloth on a mast. Each has its pivot. Shared looks: ruin and broken 0..1, roof a stuff.
 */
import { COATS_THIN, both, box, capsule, cone, cylinder, ellipsoid, gable, glow, mist, move, paintSurface, rotate, rough, rubble, sheet, skyLight, smooth, strand, sunLight, union } from './brush.js';
import type { Brush, Painter, Painters, Sdf } from './brush.js';
import { KIND, cross, dice, facing, fbm3, mix3, noise3, unit } from './cloud.js';
import type { Dice, SplatOptions, Vec3 } from './cloud.js';

const { PI, sin, cos, sqrt, abs, max, min, ceil, floor, round, hypot } = Math;
const TAU = PI * 2, UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];
const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const times = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

// ── what a body says of itself ──────────────────────────────────────────────────────────

const text = (b: Brush, k: string): string | undefined => { const v = b.params[k]; return typeof v === 'string' ? v : undefined; };
const amount = (b: Brush, ...ks: readonly string[]): number => { for (const k of ks) { const v = b.params[k]; if (v === true) return 0.6; if (typeof v === 'number') return clamp(v); } return 0; };
const COLD: ReadonlySet<string> = new Set(['out', 'dark', 'cold', 'dead', 'empty', 'off', 'still', 'unlit', 'abandoned', 'ruined', 'stopped']);
const isLit = (b: Brush): boolean => !COLD.has(b.state);
/** Which of these stuffs a body is made of. A brush gives colours, not names, so it is known by its colour. */
const madeOf = (b: Brush, ...names: readonly string[]): boolean => { const c = b.stuff(); return names.some((n) => { const d = b.stuff(n); return d[0] === c[0] && d[1] === c[1] && d[2] === c[2]; }); };
const IRON: Vec3 = [0.2, 0.2, 0.23], DARK: Vec3 = [0.1, 0.085, 0.11], MOSS: Vec3 = [0.33, 0.4, 0.2], FLAME: Vec3 = [1, 0.66, 0.3], ROPE: Vec3 = [0.66, 0.55, 0.37];
const vary = (r: Dice, c: Vec3, by: number, warm = 0.025): Vec3 => { const v = 1 + by * (2 * r() - 1), h = warm * (2 * r() - 1); return [c[0] * v + h, c[1] * v, c[2] * v - h]; };

// ── a kit: a brush, its dice, how coarse to be, and what throws shade ───────────────────

interface Kit { readonly b: Brush; readonly r: Dice; /** Everything laid is this much bigger than life, so a wide wall or a small phone costs no more. */ readonly g: number; readonly solid: Sdf; readonly sky: Sdf; /** Longest stroke of a timber: short for things made to be looked at closely. */ readonly seg: number }
/** `solid` is a rough stand-in for the whole, only for shade. `big` is how many times larger than usual the body is, by area. */
function kit(b: Brush, solid: Sdf, big = 1, ground = 0, seg = 0.6): Kit {
  return { b, seg, r: dice(b.seed * 9973 + 17), g: sqrt(max(1, big) / b.density), solid, sky: (x, y, z) => min(solid(x, y, z), y - ground + 0.03) };
}
type Mark = SplatOptions & { readonly alpha?: number };
/** One stroke, shaded: half-length and half-width in metres. `lit` is where its light is measured, for one that lies under the surface. */
function mark(k: Kit, p: Vec3, n: Vec3, run: Vec3, long: number, wide: number, c: Vec3, o: Mark = {}, from: Vec3 = p): void {
  // Where a thing is too small for a stroke's margins there is nothing to paint.
  if (!(long > 0.002 && wide > 0.002)) return;
  const lit = o.glow ? 0 : sunLight(k.solid, from, n, k.b.sun, 0.14, 16);
  k.b.cloud.push(p, facing(n, run), [long / 1.85, wide / 1.85, wide * 0.06], c, o.alpha ?? 1, { kind: KIND.STROKE, hard: 11, ao: o.glow ? 255 : 70 + 185 * skyLight(k.sky, from, n, 0.17), sun: 15 * lit, ...o });
}

// ── skins ───────────────────────────────────────────────────────────────────────────────

interface Place { readonly p: Vec3; readonly n: Vec3; readonly u: Vec3; readonly v: Vec3 }
/** A surface w metres round and h metres up. `fit` is the share of its width left at a height, for things that narrow. */
interface Skin { readonly w: number; readonly h: number; readonly at: (s: number, t: number) => Place; readonly fit?: (t: number) => number; readonly loop?: boolean; /** How far in there is anything to paint on, metres. */ readonly deep?: number }
type Hole = (s: number, t: number) => boolean;
/** A flat skin from a corner; out is u x v. */
function flat(o: Vec3, u: Vec3, v: Vec3, w: number, h: number): Skin {
  const n = unit(cross(u, v));
  return { w, h, at: (s, t) => ({ p: [o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t], n, u, v }) };
}
const OUT: readonly Vec3[] = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
/** One wall of a box seen from outside, running left to right: 0 front, 1 right, 2 back, 3 left. */
function side(i: number, hw: number, hd: number, y: number, h: number, c: Vec3 = [0, 0, 0]): Skin {
  const n = OUT[i & 3]!, u: Vec3 = [n[2], 0, -n[0]], half = i & 1 ? hd : hw, off = i & 1 ? hw : hd;
  return { ...flat([c[0] + n[0] * off - u[0] * half, c[1] + y, c[2] + n[2] * off - u[2] * half], u, UP, half * 2, h), deep: min(hw, hd) * 0.5 };
}
const lid = (hw: number, hd: number, y: number, c: Vec3 = [0, 0, 0]): Skin => flat([c[0] + hw, c[1] + y, c[2] - hd], [-1, 0, 0], [0, 0, 1], hw * 2, hd * 2);
/** Turned on a wheel: `line` runs from foot to head as (radius, height). The front is halfway along it, the seam at the back. `inner` faces the middle. */
function lathe(line: readonly (readonly [number, number])[], c: Vec3 = [0, 0, 0], inner = false, from = 0): Skin {
  const ends = [0]; let R = 0.01;
  for (let i = 1; i < line.length; i++) ends.push(ends[i - 1]! + hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  for (const [r] of line) R = max(R, r);
  const h = ends[ends.length - 1]!, find = (t: number): readonly [number, number, number, number] => {
    let i = 1; while (i < line.length - 1 && ends[i]! < t) i++;
    const a = line[i - 1]!, z = line[i]!, l = ends[i]! - ends[i - 1]! || 1, q = clamp((t - ends[i - 1]!) / l);
    return [a[0] + (z[0] - a[0]) * q, a[1] + (z[1] - a[1]) * q, (z[0] - a[0]) / l, (z[1] - a[1]) / l];
  };
  const turn = inner ? 1 : -1;
  return { w: TAU * R, h, loop: true, deep: inner ? 9 : R * 0.35, fit: (t) => find(t)[0] / R, at: (s, t) => {
    const [r, y, dr, dy] = find(t), a = from - PI / 2 + turn * (s / R - PI), ca = cos(a), sa = sin(a);
    return { p: [c[0] + r * ca, c[1] + y, c[2] + r * sa], n: [-turn * dy * ca, turn * dr, -turn * dy * sa], u: [-turn * sa, 0, turn * ca], v: [dr * ca, dy, dr * sa] };
  } };
}
const rect = (s: number, t: number, w: number, h: number): Hole => (x, y) => abs(x - s) < w / 2 && y > t && y < t + h;
const arched = (s: number, t: number, w: number, h: number): Hole => (x, y) => abs(x - s) < w / 2 && y > t && (y < t + h - w / 2 || hypot(x - s, y - t - h + w / 2) < w / 2);
const any = (...h: readonly (Hole | null | undefined)[]): Hole => { const l = h.filter((x): x is Hole => !!x); return (s, t) => l.some((f) => f(s, t)); };
/** The stretches of a line that are not in a hole. */
function spans(length: number, blocked: (x: number) => boolean, step = 0.07): [number, number][] {
  const out: [number, number][] = [], n = max(2, ceil(length / step)); let from = -1;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * length, no = blocked(clamp(x, 0.001, length - 0.001));
    if (!no && from < 0) from = x; else if (no && from >= 0) { if (x - from > step) out.push([from, x]); from = -1; }
  }
  if (from >= 0 && length - from > step) out.push([from, length]);
  return out;
}

interface Put extends Mark { /** Off the surface, metres. */ readonly up?: number; /** Strokes run up it instead of along. */ readonly rise?: boolean; readonly slant?: number; /** How far it may tip. */ readonly tip?: number }
/** One stroke on a skin. */
function put(k: Kit, f: Skin, s: number, t: number, long: number, wide: number, c: Vec3, o: Put = {}): void {
  const { up = 0.01, rise, slant = 0, tip = 0, ...rest } = o, { p, n, u, v } = f.at(s, t), run = rise ? plus(v, u, slant) : plus(u, v, slant);
  mark(k, plus(p, n, up), tip ? plus(plus(n, u, tip * (k.r() - 0.5)), v, tip * (k.r() - 0.5)) : n, run, long, wide, c, rest, up < 0 ? p : undefined);
}
interface CoatOptions { readonly gap?: number; readonly hole?: Hole; readonly sink?: number; readonly rise?: boolean; readonly by?: number; readonly long?: number; readonly mark?: Mark }
/** A plain coat. Laid under other things it is what shows between them; laid on top it is plaster or paint. */
function coat(k: Kit, f: Skin, c: Vec3 | ((p: Vec3, s: number, t: number) => Vec3), o: CoatOptions = {}): void {
  const edge = f.loop ? 0.62 : 0.84, gap = min((o.gap ?? 0.34) * k.g, f.w / 3), sink = min(o.sink ?? 0.16, f.deep ?? 9), long = o.long ?? 1.5, a = o.rise ? 1 : long, e = o.rise ? long : 1, rows = max(1, round(f.h / (gap * e))), dt = f.h / rows;
  for (let j = 0; j < rows; j++) {
    const t = (j + 0.5) * dt, fit = f.fit?.(t) ?? 1, open = f.loop && !o.hole;
    for (const [from, to] of open ? [[0, f.w] as const] : spans(f.w, (s) => o.hole?.(s, t) ?? false)) {
      const n = max(f.loop ? 5 : 1, round(((to - from) * fit) / (gap * a))), ds = (to - from) / n;
      for (let i = 0; i < n; i++) {
        const x = from + (i + 0.5 + (n > 2 ? 0.16 * (k.r() - 0.5) : 0) + (j & 1 && f.loop ? 0.5 : 0)) * ds, y = t + dt * 0.14 * (k.r() - 0.5), hs = ds * fit * 0.66, place = f.at(x, y); let ht = dt * 0.68;
        const rgb = typeof c === 'function' ? c(place.p, x, y) : c;
        // Drawn in at the edges, so nothing pokes out past a corner.
        if (o.hole) for (let q = 0; q < 4 && (o.hole(x, y + ht * 0.85) || o.hole(x, y - ht * 0.85)); q++) ht *= 0.72;
        const put_ = o.rise ? [ht, hs] : [hs, ht];
        put(k, f, clamp(x, from + hs * edge, to - hs * edge), clamp(y, ht * 0.66, f.h - ht * 0.66), put_[0]!, put_[1]!, vary(k.r, rgb, o.by ?? 0.07), { up: -sink, rise: o.rise ?? false, slant: 0.24 * (k.r() - 0.5), tip: 0.08, ...o.mark });
      }
    }
  }
}
interface StoneOptions { readonly h: number; readonly l: number; readonly c: Vec3; readonly joint?: Vec3; readonly hole?: Hole; readonly by?: number; /** 0 dressed, 1 rubble. */ readonly wild?: number; readonly moss?: number; readonly bare?: boolean }
/** Stones laid in courses, no joint over a joint: a body, and light along its upper edge. */
function stones(k: Kit, f: Skin, o: StoneOptions): void {
  const { r, g } = k, wild = o.wild ?? 0.5, joint = o.joint ?? mix3(times(o.c, 0.62), [0.2, 0.18, 0.24], 0.3);
  if (!o.bare) coat(k, f, joint, { gap: max(o.h, 0.2) * 1.25 / sqrt(g) * min(g, 1.6), ...(o.hole ? { hole: o.hole } : {}), sink: 0.18 });
  const rows = max(1, round(f.h / (o.h * g))), warm: Vec3 = [o.c[0] * 1.1, o.c[1] * 1.02, o.c[2] * 0.88], cool: Vec3 = [o.c[0] * 0.85, o.c[1] * 0.88, o.c[2] * 0.96];
  const cuts = [0]; for (let j = 1; j <= rows; j++) cuts.push(cuts[j - 1]! + 1 + wild * 0.5 * (r() - 0.5));
  const all = cuts[rows]!;
  for (let j = 0; j < rows; j++) {
    const t0 = (cuts[j]! / all) * f.h, t1 = (cuts[j + 1]! / all) * f.h, t = (t0 + t1) / 2, hh = (t1 - t0) / 2, fit = f.fit?.(t) ?? 1, open = f.loop && !o.hole;
    for (const [from, to] of open ? [[0, f.w] as const] : spans(f.w, (s) => o.hole?.(s, t) ?? false)) {
      let x = from + (f.loop ? r() * o.l : 0), first = true; const end = to + (open ? x - from : 0);
      while (x < end - 0.02) {
        let w = ((o.l * g) / max(0.05, fit)) * (0.72 + 0.56 * r() * (0.4 + wild)); if (first && j & 1) w *= 0.55; first = false;
        if (end - x - w < o.l * g * 0.35 / max(0.05, fit)) w = end - x;
        const s = x + w / 2, half = (w * fit) / 2, d = r(), { p } = f.at(s, t);
        let c = vary(r, d < 0.24 ? warm : d < 0.46 ? cool : o.c, o.by ?? 0.1);
        const damp = clamp(0.9 - (p[1] - 0.02) * 1.1) * 0.35 + (o.moss ?? 0) * clamp(fbm3(p[0] * 0.9 + 7, p[1] * 0.9, p[2] * 0.9, 2) * 3 - 1.1);
        c = mix3(c, times(MOSS, 0.75 + 0.4 * r()), clamp(damp, 0, 0.75));
        const up = 0.006 + 0.03 * wild * r(), slant = wild * 0.12 * (r() - 0.5), tip = 0.1 + 0.2 * wild;
        // Two overlapping strokes make a squarer stone than one.
        if (half > hh * 1.15) { const q = half * 0.36; for (const e of [-1, 1]) put(k, f, s + (e * q) / fit, t, half * 0.68, hh * 1.1, e < 0 ? c : times(c, 1.03), { up, slant, tip: tip * 0.4, hard: 12 }); }
        else put(k, f, s, t, max(half, hh) * 1.12, min(half, hh) * 1.12, c, { up, slant, tip, hard: 12, rise: hh > half });
        if (g < 1.45 || r() < 0.5) put(k, f, s - (half * 0.1) / fit, t + hh * 0.42, half * 0.8, hh * 0.3, mix3(c, [1, 0.95, 0.84], 0.2), { up: up + 0.018, slant: slant + 0.05 * (r() - 0.5), tip: 0.3, alpha: 0.8, hard: 6 });
        x += w;
      }
      if (f.loop && o.hole && from === 0) put(k, f, 0, t, o.l * g * 0.4, hh * 1.1, vary(r, o.c, 0.1), { up: 0.02, hard: 12 });
    }
  }
}
interface BoardOptions { readonly w: number; readonly c: Vec3; readonly hole?: Hole; /** Boards run along instead of up. */ readonly along?: boolean; readonly by?: number; readonly up?: number; readonly nails?: boolean; readonly long?: number; readonly worn?: (p: Vec3) => number; readonly bare?: boolean; /** Leaves out this share of them. */ readonly lost?: number }
/** Boards side by side, dark between, grey where they are worn. */
function boards(k: Kit, f: Skin, o: BoardOptions): void {
  const { r, g } = k, across = o.along ? f.h : f.w, length = o.along ? f.w : f.h, n = max(1, round(across / (o.w * g))), w = across / n, seg = (o.long ?? k.seg * 1.5) * g;
  if (!o.bare) coat(k, f, times(o.c, 0.6), { gap: max(0.2, w * 1.3) / g, sink: 0.1, ...(o.hole ? { hole: o.hole } : {}), rise: !o.along, long: 1.9 });
  for (let i = 0; i < n; i++) {
    if (o.lost && r() < o.lost) continue;
    const q = (i + 0.5) * w, tone = vary(r, o.c, o.by ?? 0.18, 0.02), up = (o.up ?? 0.01) + 0.014 * r(), lean = 0.012 * (r() - 0.5);
    for (const [a, z] of spans(length, (x) => (o.along ? o.hole?.(x, q) : o.hole?.(q, x)) ?? false)) {
      const m = max(1, round((z - a) / seg)), l = (z - a) / m;
      for (let j = 0; j < m; j++) {
        const x = a + (j + 0.5) * l, at = o.along ? f.at(x, q) : f.at(q, x), c = o.worn ? mix3(tone, [0.72, 0.68, 0.6], o.worn(at.p)) : tone, inner = j > 0 && j < m - 1, hl = (l / 2) * (inner ? 1.3 : 1.12);
        put(k, f, o.along ? x : q, o.along ? q : x, hl, w * 0.55, vary(r, c, 0.05, 0.01), { up, rise: !o.along, slant: lean, tip: 0.05, hard: 13 });
        if (g < 1.5 && r() < 0.6) { const e = w * 0.24 * (r() < 0.5 ? -1 : 1), y = x + 0.25 * l * (r() - 0.5); put(k, f, o.along ? y : q + e, o.along ? q + e : y, l * 0.32, w * 0.1, mix3(c, r() < 0.5 ? [0.95, 0.86, 0.7] : [0.12, 0.08, 0.07], 0.3), { up: up + 0.012, rise: !o.along, alpha: 0.75, hard: 5 }); }
      }
      if (g < 1.7 && z - a > w * 3) for (const [x, e] of [[a, 1], [z, -1]] as const) put(k, f, o.along ? x + e * w * 0.44 : q, o.along ? q : x + e * w * 0.44, w * 0.6, w * 0.52, vary(r, tone, 0.05, 0.01), { up: up + 0.002, rise: !o.along, hard: 14 });
      if (o.nails && g < 1.3) for (const x of [a + 0.09, z - 0.09]) put(k, f, o.along ? x : q, o.along ? q : x, 0.02, 0.02, IRON, { up: up + 0.014, hard: 14 });
    }
  }
}
interface TileOptions { readonly kind: 'thatch' | 'tile' | 'slate' | 'shingle'; readonly c: Vec3; readonly hole?: Hole }
const roofKind = (stuff: string): TileOptions['kind'] => (/thatch|reed|grass|leaf|grain|hide|feather|peat/.test(stuff) ? 'thatch' : /tile|brick|clay|bronze/.test(stuff) ? 'tile' : /timber|bark/.test(stuff) ? 'shingle' : 'slate');
/** A roof covering, laid from the eave up, each course over the one below it. */
function tiles(k: Kit, f: Skin, o: TileOptions): void {
  const { r, g } = k, straw = o.kind === 'thatch', [step, w] = straw ? [0.36, 0.17] : o.kind === 'tile' ? [0.27, 0.2] : o.kind === 'slate' ? [0.25, 0.26] : [0.27, 0.19];
  coat(k, f, times(o.c, 0.55), { gap: 0.3, sink: 0.14, rise: true, ...(o.hole ? { hole: o.hole } : {}) });
  const rows = max(2, round(f.h / (step * g))), dt = f.h / rows;
  for (let j = 0; j < rows; j++) {
    const t = j * dt, fit = f.fit?.(t + dt * 0.4) ?? 1, sag = straw ? 0.12 : 0.03;
    for (const [from, to] of f.loop && !o.hole ? [[0, f.w] as const] : spans(f.w, (s) => o.hole?.(s, t + dt / 2) ?? false)) {
      const n = max(1, round(((to - from) * fit) / (w * g))), ds = (to - from) / n;
      for (let i = 0; i < n; i++) {
        const s = from + (i + 0.5 + (straw ? 0.6 * (r() - 0.5) : 0.06 * (r() - 0.5)) + (j & 1 && f.loop ? 0.5 : 0)) * ds, low = t + (straw ? 0.2 : 0.05) * dt * (r() - 0.5) + sag * dt * sin(s * 1.7 + j), patch = fbm3(s * 0.5 + j * 0.13 + k.b.seed % 31, t * 0.5, 4, 2);
        let c = vary(r, mix3(times(o.c, 0.78), times(o.c, 1.18), clamp(patch * 2.4 - 0.7)), straw ? 0.13 : 0.12, 0.03);
        if (!straw && r() < 0.07) c = mix3(c, MOSS, 0.5);
        const hl = dt * (straw ? 0.98 : 0.74), hw = (ds * fit * (straw ? 0.62 : 0.56)), mid = clamp(low + hl * 0.72, hl * 0.6, f.h - hl * 0.45), x = clamp(s, from + (hw / fit) * 0.7, to - (hw / fit) * 0.7);
        put(k, f, x, mid, hl, hw, c, { up: 0.03, rise: true, slant: straw ? 0.24 * (r() - 0.5) : 0.03 * (r() - 0.5), tip: straw ? 0.25 : 0.1, hard: straw ? 7 : 13 });
        // The lower edge of each catches light; under it is a line of dark.
        if (straw ? r() < 0.4 : g < 1.6) put(k, f, x, low + dt * (straw ? 0.35 : 0.13), straw ? hl * 0.55 : hw * 0.75, straw ? hw * 0.22 : dt * 0.08, mix3(c, [1, 0.93, 0.78], 0.24), { up: 0.05, rise: straw, alpha: 0.8, hard: 5 });
      }
      const m = max(1, round(((to - from) * fit) / (0.62 * g))), dm = (to - from) / m;
      if (j > 0) for (let i = 0; i < m; i++) put(k, f, from + (i + 0.5) * dm, t + dt * 0.02 + sag * dt * sin((from + (i + 0.5) * dm) * 1.7 + j), dm * fit * 0.58, dt * (straw ? 0.11 : 0.09), times(o.c, 0.34), { up: 0.034, alpha: straw ? 0.6 : 0.8, hard: 5 });
    }
  }
}

// ── single pieces ───────────────────────────────────────────────────────────────────────

interface BeamOptions { readonly up?: Vec3; readonly long?: number; readonly mark?: Mark; readonly ends?: boolean }
/** A squared timber or a bar between two points: a heart near the colour of its faces, four faces, two ends. */
function beam(k: Kit, a: Vec3, z: Vec3, w: number, h: number, c: Vec3, o: BeamOptions = {}): void {
  const { r } = k, l = hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]), d = unit(plus(z, a, -1)), hint = o.up ?? (abs(d[1]) > 0.8 ? [0, 0, -1] as const : UP), across = unit(cross(d, hint)), top = cross(across, d), n = max(1, round(l / (min(o.long ?? k.seg, k.seg * 1.8) * max(1, k.g)))), half = l / n / 2;
  const q = facing(top, d), tone = vary(r, c, 0.1, 0.015);
  for (let i = 0; i < n; i++) {
    const p = plus(a, d, (i + 0.5) * 2 * half);
    if (min(w, h) > 0.07) k.b.cloud.push(p, q, [half * 0.38, w * 0.2, h * 0.2], times(tone, 0.9), 1, { kind: KIND.CORE, hard: 13, ao: 200, sun: 9, ...o.mark });
    for (const [n2, off, wide, lit] of [[top, h / 2, w, 1.08], [across, w / 2, h, 1], [times(across, -1), w / 2, h, 0.98], [times(top, -1), h / 2, w, 0.7]] as const)
  { const long = min(l / 2, half * (n > 1 ? 1.5 : 1)); mark(k, plus(plus(a, d, clamp((i + 0.5) * 2 * half, min(l / 2, long * 1.06), max(l / 2, l - long * 1.06))), n2, off), n2, plus(d, across, 0.02 * (r() - 0.5)), long, wide * 0.55, vary(r, times(tone, lit), 0.07, 0.01), { hard: 13, ...o.mark }); }
  }
  // A stroke ends in a point; a timber does not. A short broad one squares each end.
  if (min(w, h) > 0.055 && l > max(w, h) * 2.5 && k.g < 1.8) for (const e of [-1, 1]) for (const [n2, off, wide] of [[top, h / 2, w], [across, w / 2, h], [times(across, -1), w / 2, h]] as const) mark(k, plus(plus(e < 0 ? a : z, d, -e * wide * 0.3), n2, off + 0.004), n2, cross(n2, d), wide * 0.5, wide * 0.32, vary(r, tone, 0.06, 0.01), { hard: 14, ...o.mark });
  if (o.ends !== false) for (const e of [-1, 1]) mark(k, plus(e < 0 ? a : z, d, e * 0.004), times(d, e), top, h * 0.54, w * 0.54, times(c, 1.15), { hard: 13, ...o.mark });
}
/** One thin board, square at its ends: `n` is its face, `up` the way it runs, `p` its middle. */
function slat(k: Kit, p: Vec3, n: Vec3, up: Vec3, long: number, wide: number, c: Vec3, o: Mark = {}): void {
  const m = max(2, round(long / (wide * 1.4 * max(1, k.g)))), hl = min(long / 2, (long / m) * 0.86), tone = vary(k.r, c, 0.12, 0.015);
  for (let i = 0; i < m; i++) mark(k, plus(p, up, clamp(((i + 0.5) / m) * long, hl * 0.92, long - hl * 0.92) - long / 2), n, up, hl, wide * 0.54, vary(k.r, tone, 0.05, 0.01), { hard: 14, ...o });
}
/** A boulder, a sack, a loaf: a dark heart and strokes all over it. */
function lump(k: Kit, at: Vec3, rad: Vec3, c: Vec3, o: { readonly n?: number; readonly turn?: number; readonly by?: number; readonly rough?: number; readonly mark?: Mark } = {}): void {
  const { r } = k, n = max(5, round((o.n ?? 11) / max(1, k.g) ** 0.8)), turn = o.turn ?? r() * TAU, ct = cos(turn), st = sin(turn), rot = (v: Vec3): Vec3 => [v[0] * ct - v[2] * st, v[1], v[0] * st + v[2] * ct], tone = vary(r, c, o.by ?? 0.14);
  k.b.cloud.push(at, facing(UP, rot([1, 0, 0])), [rad[0] * 0.44, rad[2] * 0.44, rad[1] * 0.44], times(tone, 0.5), 1, { kind: KIND.CORE, hard: 13, ao: 120, sun: 3, ...o.mark });
  const size = sqrt((4 * PI) / n) * 0.62;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n; if (y < -0.75) continue;
    const a = i * 2.39996 + r() * 0.6, s = sqrt(1 - y * y), d: Vec3 = [s * cos(a), y, s * sin(a)], w = 1 + (o.rough ?? 0.16) * (r() - 0.5);
    const nn = unit(rot([d[0] / rad[0], d[1] / rad[1], d[2] / rad[2]])), p = plus(at, rot([d[0] * rad[0] * w, d[1] * rad[1] * w, d[2] * rad[2] * w])), run: Vec3 = rot([-d[2] + 0.4 * (r() - 0.5), 0.35 * (r() - 0.5), d[0]]);
    const m = cbrt3(rad) * size; mark(k, p, nn, run, m * 1.35, min(m * 0.95, max(rad[1], 0.02) * 1.1), vary(r, mix3(tone, [1, 0.95, 0.85], clamp(d[1]) * 0.12), 0.08, 0.012), { hard: 10, ...o.mark });
  }
}
const cbrt3 = (v: Vec3): number => Math.cbrt(v[0] * v[1] * v[2]);
/** A rope or chain that hangs between two points. */
function hung(k: Kit, a: Vec3, z: Vec3, sag: number, rr: number, c: Vec3, sway = 40): void {
  const m: Vec3 = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2 - sag, (a[2] + z[2]) / 2];
  strand(k.b, [a, m, z], { r: rr, colour: c, sway: 0, tipSway: 0, n: max(4, ceil((hypot(z[0] - a[0], z[2] - a[2]) + sag) / max(rr * 9, 0.12 * k.g))) , ao: 190, sun: 10 }); void sway;
}
/** Turns of rope about an upright post. */
function lashing(k: Kit, at: Vec3, rr: number, turns: number, c: Vec3 = ROPE): void {
  for (let i = 0; i < turns; i++) for (let j = 0; j < 5; j++) { const a = (j / 5) * TAU + i, n: Vec3 = [cos(a), 0.15, sin(a)]; mark(k, plus(plus(at, n, rr), UP, i * 0.045), n, [-sin(a), 0.12, cos(a)], rr * 0.85, 0.026, vary(k.r, c, 0.15), { hard: 12 }); }
}
/** Moss, grass or weed at the foot of something. */
function tufts(k: Kit, at: Vec3, spread: Vec3, n: number, tall = 0.22): void {
  for (let i = 0; i < n / max(1, k.g); i++) { const x = at[0] + spread[0] * (2 * k.r() - 1), z = at[2] + spread[2] * (2 * k.r() - 1), h = tall * (0.5 + k.r()), l = 0.12 * (k.r() - 0.5); strand(k.b, [[x, at[1], z], [x + l, at[1] + h * 0.6, z + l], [x + l * 2.4, at[1] + h, z - l]], { r: 0.017, tip: 0.005, n: 2, colour: [0.27, 0.36, 0.17], tipColour: [0.6, 0.62, 0.32], tipSway: 90 }); }
}
/** Things that shine are kept for last and painted as one part, so they can be put out without painting the body again. */
function shine(k: Kit, pivot: Vec3, f: readonly (() => void)[]): void { if (f.length) { k.b.part('light', pivot); for (const g of f) g(); } }
/** Smoke going up from a chimney. */
function smoke(k: Kit, at: Vec3, tall: number, r: number, c: Vec3 = [0.78, 0.78, 0.8]): void {
  k.b.part('smoke', at);
  for (let i = 0; i < 5; i++) { const t = i / 4; mist(k.b, [at[0] + t * tall * 0.3, at[1] + t * tall, at[2] + t * tall * 0.12], [r * (0.7 + 1.6 * t), r * (1 + t), r * (0.7 + 1.6 * t)], 3, r * (0.75 + 1.2 * t), c, 0.24 * (1 - t * 0.75), 90); }
}

// ── openings ────────────────────────────────────────────────────────────────────────────

interface WindowOptions { readonly frame: Vec3; readonly lit: boolean; readonly shutters?: Vec3 | undefined; readonly round?: boolean; readonly bars?: number; readonly sill?: Vec3 }
/** A window let into a skin. Returns how to light it. */
function pane(k: Kit, f: Skin, s: number, t: number, w: number, h: number, o: WindowOptions): (() => void)[] {
  const q = f.at(s, t + h / 2), on = (x: number, y: number, up: number): Vec3 => plus(f.at(s + x, t + y).p, f.at(s + x, t + y).n, up), rows = h > w * 1.3 ? 2 : 1, tall = o.round ? h - w * 0.32 : h;
  for (let i = 0; i < rows * 2; i++) for (const e of [-1, 1]) put(k, f, s + e * w * 0.3, t + (h * (i + 0.5)) / rows / 2, (h / rows) * 0.36, w * 0.36, o.lit ? [0.5, 0.3, 0.16] : [0.12, 0.13, 0.19], { up: -0.2, rise: true, hard: 12, ao: 120, sun: 0 });
  if (!o.lit) { put(k, f, s - w * 0.18, t + h * 0.62, h * 0.26, w * 0.1, [0.5, 0.6, 0.68], { up: -0.07, rise: true, slant: 0.5, alpha: 0.55, ao: 220 }); put(k, f, s + w * 0.16, t + h * 0.4, h * 0.2, w * 0.06, [0.5, 0.6, 0.68], { up: -0.07, rise: true, slant: 0.5, alpha: 0.4, ao: 220 }); }
  const fw = max(0.07, w * 0.11), m = { long: 0.8 };
  beam(k, on(-w / 2, -0.02, 0.015), on(-w / 2, tall, 0.015), fw, 0.09, o.frame, { ...m, up: q.n, ends: false }); beam(k, on(w / 2, -0.02, 0.015), on(w / 2, tall, 0.015), fw, 0.09, o.frame, { ...m, up: q.n, ends: false });
  if (o.round) for (let i = 0; i < 5; i++) { const a = PI * (0.1 + i * 0.2), c = on((-cos(a) * w) / 2, tall - w * 0.05 + sin(a) * w * 0.38, 0.045); mark(k, c, q.n, plus(times(q.u, sin(a)), q.v, cos(a)), w * 0.2, fw * 0.6, vary(k.r, o.frame, 0.1), { hard: 13 }); }
  else beam(k, on(-w / 2 - fw, h, 0.02), on(w / 2 + fw, h, 0.02), 0.1, fw * 1.1, o.frame, m);
  beam(k, on(-w / 2 - fw * 1.3, -0.05, 0.05), on(w / 2 + fw * 1.3, -0.05, 0.05), 0.16, 0.07, o.sill ?? times(o.frame, 1.2), m);
  for (let i = 1; i <= (o.bars ?? 1); i++) { const x = w * (i / ((o.bars ?? 1) + 1) - 0.5); put(k, f, s + x, t + h / 2, h * 0.52, 0.018, times(o.frame, 0.8), { up: -0.02, rise: true, hard: 13 }); }
  put(k, f, s, t + h * 0.55, w * 0.5, 0.018, times(o.frame, 0.8), { up: -0.02, hard: 13 });
  if (o.shutters) for (const e of [-1, 1]) {
    const sw = w * 0.52, x = s + e * (w / 2 + fw * 0.6 + sw / 2);
    for (let i = 0; i < 3; i++) slat(k, on(x - s + (i - 1) * sw * 0.33, h / 2, 0.05), q.n, UP, h * 1.06, sw * 0.36, o.shutters);
    for (const y of [0.18, 0.82]) put(k, f, x, t + h * y, sw * 0.48, 0.03, times(o.shutters, 0.68), { up: 0.066, hard: 14 });
  }
  if (!o.lit) return [];
  return [() => {
    for (let i = 0; i < rows; i++) for (const e of [-1, 1]) put(k, f, s + e * w * 0.23, t + (h * (i + 0.5)) / rows, (h / rows) * 0.55, w * 0.25, vary(k.r, [1, 0.73, 0.38], 0.16), { up: -0.1, rise: true, glow: 235, hard: 12 });
    glow(k.b, plus(q.p, q.n, 0.05), max(w, h) * 0.95, [1, 0.68, 0.33], 20, 0.42);
  }];
}
interface DoorOptions { readonly c: Vec3; readonly frame: Vec3; readonly round?: boolean; /** Standing open, with whatever is inside. */ readonly open?: boolean; readonly lit?: boolean; readonly stone?: boolean }
/** A door of boards on iron hinges, in its frame, with a step worn in the middle. */
function door(k: Kit, f: Skin, s: number, w: number, h: number, o: DoorOptions): (() => void)[] {
  const { r } = k, q = f.at(s, h / 2), on = (x: number, y: number, up: number): Vec3 => { const a = f.at(s + x, y); return plus(a.p, a.n, up); }, tall = o.round ? h - w * 0.4 : h, lights: (() => void)[] = [];
  for (let i = 0; i < 6; i++) for (const e of [-1, 1]) put(k, f, s + e * w * 0.28, (h * (i + 0.5)) / 6, w * 0.34, h * 0.12, o.open ? DARK : times(o.c, 0.5), { up: o.open ? -1.3 : -0.2, hard: 12, ao: 90, sun: 0 });
  const n = max(3, round(w / 0.17));
  const leaf = (x: (a: number, y: number, up: number) => Vec3, nn: Vec3, uu: Vec3, width: number, m: number): void => {
    for (let i = 0; i < m; i++) { const a = (i + 0.5) / m, top = o.round ? tall + (h - tall) * sqrt(max(0, 1 - ((a - 0.5) * 2) ** 2)) * (m === n ? 1 : 0.8) : h; const tone = vary(r, o.c, 0.14, 0.02); for (let j = 0; j < 5; j++) mark(k, x(a * width, top * (0.1 + 0.2 * j) + 0.01, 0.003 * j), nn, UP, top * 0.17, (width / m) * 0.56, vary(r, tone, 0.05, 0.01), { hard: 13 }); }
    for (const y of [0.22, 0.74]) { mark(k, x(width * 0.42, h * y, 0.02), nn, uu, width * 0.42, 0.032, IRON, { hard: 13 }); mark(k, x(width * 0.86, h * y, 0.022), nn, UP, 0.07, 0.03, IRON, { hard: 12 }); }
  };
  if (o.open) {
    if (o.lit) lights.push(() => { for (let i = 0; i < 4; i++) for (const e of [-2, -1, 0, 1, 2]) put(k, f, s + e * w * 0.2, (h * (i + 0.5)) / 4, w * 0.2, h * 0.16, times(mix3([0.92, 0.5, 0.2], [0.4, 0.19, 0.13], i / 3.2), 1 - 0.18 * abs(e)), { up: -0.45, glow: 170, hard: 8 }); for (const e of [-1, 1]) mark(k, on(e * w * 0.27, h * 0.45, -0.25), q.n, UP, h * 0.46, 0.06, [0.16, 0.08, 0.07], { glow: 40 }); glow(k.b, on(0, h * 0.35, 0.1), w * 0.9, FLAME, 40, 0.4); });
    // Swung back flat against the wall on either side.
    for (const e of [-1, 1]) leaf((a, y, up) => on(e * (w / 2 + 0.1 + a), y, 0.07 + up), q.n, q.u, w * 0.48, max(2, round(n / 2)));
  } else {
    leaf((a, y, up) => on(a - w / 2, y, -0.05 + up), q.n, q.u, w, n);
    const a = on(w * 0.36, h * 0.47, 0.0); for (let i = 0; i < 4; i++) { const t = (i / 4) * TAU; mark(k, plus(plus(a, q.u, cos(t) * 0.05), UP, sin(t) * 0.05), q.n, plus(times(q.u, -sin(t)), UP, cos(t)), 0.045, 0.014, [0.5, 0.42, 0.26], { hard: 13 }); }
  }
  const fw = 0.13;
  if (o.stone) for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const y = (tall * (i + 0.5)) / 4, l = i & 1 ? 0.17 : 0.24; mark(k, on(e * (w / 2 + l * 0.6), y, 0.045), q.n, q.u, l, (tall / 8) * 1.05, vary(r, o.frame, 0.12), { hard: 13 }); }
  else for (const e of [-1, 1]) beam(k, on(e * (w / 2 + fw / 2), 0, 0.03), on(e * (w / 2 + fw / 2), tall, 0.03), fw, 0.14, o.frame, { up: q.n, long: 0.9 });
  if (o.round) for (let i = 0; i < 7; i++) { const a = PI * ((i + 0.5) / 7), rr = w / 2 + 0.12; mark(k, on(-cos(a) * rr, tall + sin(a) * (h - tall + 0.12), 0.05), q.n, plus(times(q.u, -cos(a)), UP, sin(a)), 0.17, (PI * rr) / 14 * 1.12, vary(r, o.frame, 0.13), { hard: 13 }); }
  else beam(k, on(-w / 2 - fw * 1.4, h + 0.07, 0.04), on(w / 2 + fw * 1.4, h + 0.07, 0.04), 0.16, 0.16, o.frame, { long: 0.9 });
  const foot = on(0, 0, 0.18), st = k.b.stuff('stone');
  k.b.cloud.push([foot[0], foot[1] + 0.03, foot[2]], facing(UP, q.u), [w * 0.32, 0.1, 0.035], times(st, 0.6), 1, { kind: KIND.CORE, hard: 14, ao: 150, sun: 6 });
  for (const e of [-1, 0, 1]) mark(k, plus(on(e * w * 0.34, 0.1, 0.17), UP, -0.008 * (1 - abs(e))), UP, q.u, w * 0.26, 0.17, vary(r, times(st, e ? 1 : 1.2), 0.07), { hard: 13 });
  return lights;
}

/** Something to throw the shade of a pitched roof: two slabs `thick` deep, `w` across and `d` along its ridge. */
const slabs = (w: number, rise: number, d: number, y: number, thick = 0.15, turn = 0): Sdf => { const a = gable(w, rise, d, [0, y, 0]), z = gable(w, rise, d + 9, [0, y - thick, 0]); return turn ? (x, h, q) => max(a(q, h, x), -z(q, h, x)) : (x, h, q) => max(a(x, h, q), -z(x, h, q)); };

// ── roofs ───────────────────────────────────────────────────────────────────────────────

interface RoofOptions { readonly c?: Vec3; /** Which way the ridge runs, 0 along z, 1 along x. */ readonly turn?: number; readonly y: number; /** Half the span and half the length, eaves and all. */ readonly half: number; readonly long: number; readonly rise: number; readonly kind: TileOptions['kind']; readonly colour: Vec3; readonly wood: Vec3; readonly hole?: ((q: number) => Hole) | undefined; readonly horns?: boolean }
/** Two slopes meeting at a ridge, thick at the eaves, dark beneath, with boards along the gables. */
function pitched(k: Kit, o: RoofOptions): void {
  const { r } = k, c = o.c ?? [0, 0, 0], R: Vec3 = o.turn ? [1, 0, 0] : [0, 0, 1], A: Vec3 = o.turn ? [0, 0, 1] : [1, 0, 0], l = hypot(o.half, o.rise), straw = o.kind === 'thatch', thick = straw ? 0.2 : 0.07, ridge: Vec3 = [c[0], c[1] + o.y + o.rise, c[2]];
  for (const e of [-1, 1]) {
    const out = times(A, e), v = unit(plus(times(out, -o.half), UP, o.rise)), n = unit(plus(times(out, o.rise), UP, o.half)), u = cross(v, n), eave = plus([c[0], c[1] + o.y, c[2]], out, o.half), hole = o.hole?.(e);
    const f = flat(plus(eave, u, -o.long), u, v, o.long * 2, l), h = hole ? { hole } : {};
    tiles(k, f, { kind: o.kind, c: o.colour, ...h });
    coat(k, flat(plus(plus(eave, u, o.long - 0.04), n, -thick), times(u, -1), v, o.long * 2 - 0.08, l - 0.45), times(o.wood, 0.55), { gap: 0.4, sink: 0, rise: true, ...(hole ? { hole: (s: number, t: number) => hole(o.long * 2 - s, t) } : {}) });
    const m = max(2, round((o.long * 2) / (0.2 * k.g)));
    for (let i = 0; i < m; i++) { const s = ((i + 0.5) / m) * o.long * 2; if (hole?.(s, 0.1)) continue; const p = f.at(s, 0).p; mark(k, plus(plus(p, n, -thick * 0.45), out, 0.01), unit(plus(out, UP, -0.25)), straw ? plus(DOWN, u, 0.4 * (r() - 0.5)) : u, straw ? 0.15 : 0.2 * k.g, straw ? 0.06 * k.g : 0.06, vary(r, times(straw ? o.colour : o.wood, 0.78), 0.18), { hard: straw ? 6 : 12 }); }
    for (const g of [-1, 1]) {
      const face = times(R, g), a = plus(plus(eave, R, g * o.long), n, -thick * 0.5), z = plus(plus(ridge, R, g * o.long), n, -thick * 0.5);
      if (hole?.(g * u[0] + g * u[2] > 0 ? o.long * 2 - 0.1 : 0.1, l * 0.8)) continue;
      if (straw) { const q = round(l / (0.2 * k.g)); for (let i = 0; i < q; i++) { const p = plus(a, v, ((i + 0.5) / q) * l); mark(k, plus(p, face, 0.02), unit(plus(face, n, 0.35)), plus(v, n, 0.25 * (r() - 0.5)), 0.17 * k.g, 0.1, vary(r, times(o.colour, 0.92), 0.15), { hard: 7 }); } }
      const s = o.horns ? 0.5 : straw ? -0.05 : 0.02; beam(k, plus(plus(a, n, straw ? -0.16 : -0.02), face, straw ? -0.05 : 0.03), plus(plus(plus(z, n, straw ? -0.16 : -0.02), face, straw ? -0.05 : 0.03), v, s), 0.06, 0.17, o.wood, { up: n, long: 0.9 });
    }
  }
  const m = max(2, round((o.long * 2) / ((straw ? 0.34 : 0.3) * k.g)));
  for (let i = 0; i < m; i++) {
    const s = ((i + 0.5) / m) * 2 - 1, p = plus(ridge, R, s * o.long); if (o.hole?.(1)((s + 1) * o.long, l - 0.1) || o.hole?.(-1)((1 - s) * o.long, l - 0.1)) continue;
    const cc = vary(r, times(o.colour, straw ? 0.86 : 0.82), 0.1);
    k.b.cloud.push(plus(p, UP, 0.0), facing(UP, R), [(o.long / m) * 0.6, 0.075, 0.05], times(cc, 0.75), 1, { kind: KIND.CORE, hard: 12, ao: 220, sun: 12 });
    for (const e of [-1, 1]) mark(k, plus(plus(p, UP, straw ? 0.03 : 0.05), A, e * (straw ? 0.13 : 0.07)), unit(plus(times(A, e * o.rise), UP, o.half)), straw ? A : R, straw ? 0.2 : (o.long / m) * 1.1, straw ? (o.long / m) * 1.1 : 0.1, vary(r, cc, 0.08), { hard: straw ? 8 : 13 });
    if (straw && i % 2 === 0) for (const e of [-1, 1]) mark(k, plus(plus(p, UP, -0.12), A, e * 0.27), unit(plus(times(A, e * o.rise), UP, o.half)), plus(R, A, i % 4 ? 0.8 : -0.8), 0.2, 0.018, [0.42, 0.3, 0.18], { hard: 13, up: 0.02 } as Mark);
  }
}

// ── walls ───────────────────────────────────────────────────────────────────────────────

type Style = 'stone' | 'brick' | 'timber' | 'plate' | 'plaster';
const styleOf = (b: Brush): Style => (madeOf(b, 'stone', 'rock', 'slate', 'waystone', 'salt', 'ash') ? 'stone' : madeOf(b, 'brick', 'clay', 'tile') ? 'brick' : madeOf(b, 'timber', 'bark', 'reed') ? 'timber' : madeOf(b, 'metal', 'iron', 'bronze') ? 'plate' : 'plaster');
/** A face of wall in whatever the body is made of. */
function walling(k: Kit, f: Skin, style: Style, c: Vec3, hole?: Hole): void {
  const h = hole ? { hole } : {};
  if (style === 'stone') stones(k, f, { h: 0.25, l: 0.44, c, wild: 0.55, ...h });
  else if (style === 'brick') stones(k, f, { h: 0.135, l: 0.3, c, wild: 0.08, joint: mix3(c, [0.62, 0.56, 0.5], 0.45), ...h });
  else if (style === 'timber') boards(k, f, { w: 0.2, c, along: true, ...h });
  else if (style === 'plate') boards(k, f, { w: 0.55, c, nails: true, by: 0.08, ...h });
  else {
    const seed = k.b.seed % 53, under = mix3(c, [0.5, 0.34, 0.26], 0.42);
    coat(k, f, under, { gap: 0.4, ...h });
    coat(k, f, (p) => mix3(mix3(c, times(c, 0.8), clamp(fbm3(p[0] * 0.8 + seed, p[1] * 1.3, p[2] * 0.8, 3) * 2.6 - 0.9)), [0.42, 0.4, 0.28], clamp(0.75 - p[1]) * 0.42), { gap: 0.21, sink: -0.012, long: 1.5, by: 0.05, ...h });
  }
}
/** Four walls of a box, each its own skin. */
function boxed(k: Kit, hw: number, hd: number, y: number, h: number, f: (s: Skin, i: number) => void, c: Vec3 = [0, 0, 0]): void { for (let i = 0; i < 4; i++) f(side(i, hw, hd, y, h, c), i); void k; }
/** A dressed block of stone, or a small box of anything. */
function block(k: Kit, c: Vec3, hw: number, h: number, hd: number, colour: Vec3, o: { readonly fine?: number; readonly moss?: number; readonly wild?: number } = {}): void {
  const fine = o.fine ?? 0.34;
  boxed(k, hw, hd, 0, h, (f) => stones(k, f, { h: min(fine * 0.75, h), l: fine * 1.5, c: colour, wild: o.wild ?? 0.25, moss: o.moss ?? 0 }), c);
  stones(k, lid(hw, hd, h, c), { h: fine * 1.2, l: fine * 1.6, c: times(colour, 1.08), wild: o.wild ?? 0.25, moss: o.moss ?? 0 });
}
/** Ivy that has climbed a wall: leaves out from it, thick below and ragged above. */
function ivy(k: Kit, f: Skin, s: number, t: number, w: number, h: number, n: number): void {
  const { r } = k, seed = k.b.seed % 71;
  for (let i = 0; i < n / k.g; i++) {
    const x = s + (r() - 0.5) * w, y = t + r() * h; if (fbm3(x * 1.3 + seed, y * 0.9, 2, 2) < 0.36 + 0.3 * ((y - t) / h) + 0.5 * abs((x - s) / w)) continue;
    if (y > f.h) continue;
    const q = f.at(((x % f.w) + f.w) % f.w, y), z = r(), c = mix3([0.13, 0.22, 0.11], [0.4, 0.5, 0.2], z), p = plus(q.p, q.n, 0.05 + 0.1 * z);
    mark(k, p, unit([q.n[0] + 0.9 * (r() - 0.5), q.n[1] + 0.7 * r(), q.n[2] + 0.9 * (r() - 0.5)]), [r() - 0.5, -0.9, r() - 0.5], 0.1 * k.g ** 0.6, 0.075 * k.g ** 0.6, c, { kind: KIND.CORE, hard: 11, sway: 22 });
  }
}

const SHUTTERS: readonly Vec3[] = [[0.25, 0.4, 0.42], [0.5, 0.24, 0.18], [0.3, 0.38, 0.22], [0.55, 0.45, 0.25]];
const roofOf = (b: Brush, ...usual: readonly string[]): string => text(b, 'roof') ?? usual[abs(b.seed >> 3) % usual.length]!;

/** A house: footings, walls of its stuff (plaster is framed in timber), a door and windows, a roof with eaves, a chimney. */
const house: Painter = (b) => {
  const [w, h, d] = b.size, seed = dice(b.seed + 5), ruin = amount(b, 'ruin', 'broken'), lit = isLit(b) && ruin < 0.3, turn = seed() < 0.45 ? 1 : 0, eave = min(0.38, w * 0.08), hw = w / 2 - eave, hd = d / 2 - eave;
  const half = turn ? hd : hw, long = turn ? hw : hd, wood = mix3(b.stuff('timber'), [0.26, 0.18, 0.13], 0.35), what = roofOf(b, 'thatch', 'tile', 'thatch', 'slate', 'timber'), kind = roofKind(what), yw = h * (0.5 + 0.06 * seed()), rise = h * 0.95 - yw, pitch = rise / half, style = styleOf(b), c = b.stuff(), stone = b.stuff('stone');
  const solid: Sdf = ruin > 0.5 ? box(hw * 2 - 0.1, 0.35, hd * 2 - 0.1) : union(box(hw * 2, yw, hd * 2), slabs((half + eave) * 2, rise + eave * pitch, long * 2 + eave, yw - eave * pitch, 0.2, turn)), k = kit(b, solid, (w * h + h * d + w * d) / 74);
  const { r } = k, lights: (() => void)[] = [], shut = mix3(SHUTTERS[floor(seed() * 4)]!, wood, 0.25), gone = (q: number): number => fbm3(q * 0.7 + b.seed % 19, 1, 1, 2);
  const doorAt = (seed() - 0.5) * hw * 0.9, dh = min(2, yw * 0.88), dw = min(1.05, hw * 0.6);
  for (let i = 0; i < 4; i++) {
    const end = (i & 1) === turn, f = side(i, hw, hd, 0, end ? yw + rise : yw), mid = f.w / 2, holes: Hole[] = [];
    if (end) holes.push((s, t) => t > yw + (half - abs(s - mid)) * pitch - 0.13);
    if (ruin > 0) holes.push((s, t) => t > 0.5 + (end ? yw + rise : yw) * clamp(1.5 - ruin * 1.1 - 0.9 * gone(s + i * 7) * ruin * 1.6));
    const outside = any(...holes), wins: [number, number, number, number, boolean][] = [];
    if (i === 0) { const o = doorAt > 0 ? -1 : 1, x = doorAt + o * (dw / 2 + (hw - o * doorAt - dw / 2) / 2), room = hw - abs(x) - 0.32; if (room > 0.24) wins.push([mid + x, yw * 0.42, min(0.8, room * 1.5), yw * 0.38, seed() < 0.8]); }
    else { const m = max(1, round(f.w / 2.6)); for (let j = 0; j < m; j++) if (i !== 2 || seed() < 0.75) wins.push([((j + 0.5) / m) * f.w + 0.2 * (seed() - 0.5), yw * 0.42, 0.72, yw * 0.38, seed() < 0.65]); }
    if (end && rise > 1.1) wins.push([mid, yw + rise * 0.16, 0.5, 0.55, seed() < 0.4]);
    const live = wins.filter(([s, t, ww, hh]) => !outside(s - ww / 2, t + hh) && !outside(s + ww / 2, t + hh)), keepDoor = i === 0 && !outside(mid + doorAt, dh);
    for (const [s, t, ww, hh] of live) holes.push(rect(s, t, ww, hh));
    if (keepDoor) holes.push(rect(mid + doorAt, 0, dw, dh));
    walling(k, f, style, c, any(...holes));
    if (ruin > 0) coat(k, flat(plus(f.at(f.w, 0).p, f.at(0, 0).n, -0.22), times(f.at(0, 0).u, -1), UP, f.w, f.h), times(c, 0.55), { gap: 0.4, sink: 0, hole: (s, t) => outside(f.w - s, t) });
    // Footings stand a little proud.
    stones(k, side(i, hw + 0.05, hd + 0.05, -0.22, 0.54), { h: 0.3, l: 0.5, c: stone, wild: 0.7, moss: 0.5, bare: true, ...(i === 0 ? { hole: rect(mid + 0.05 + doorAt, 0.2, dw + 0.1, 3) } : {}) });
    const at = (s: number, t: number, up = 0.03): Vec3 => plus(f.at(s, t).p, f.at(s, t).n, up), stud = (a: readonly [number, number], z: readonly [number, number], q = 0.15): void => { if (!outside(a[0], a[1] - 0.05) && !outside(z[0], z[1] - 0.08)) beam(k, at(a[0], a[1]), at(z[0], z[1]), 0.09, q, wood, { up: f.at(0, 0).n, ends: false, long: 0.75 }); };
    if (style === 'plaster') {
      const bays = max(2, round(f.w / 1.7)), clear = (s: number): boolean => !live.some((q) => q[1] < yw && abs(s - q[0]) < q[2] / 2 + 0.16) && !(i === 0 && abs(s - mid - doorAt) < dw / 2 + 0.2);
      stud([0.02, yw - 0.06], [f.w - 0.02, yw - 0.06], 0.18);
      for (let j = 0; j <= bays; j++) { const s = clamp((j / bays) * f.w, 0.08, f.w - 0.08); if (clear(s)) stud([s, 0.3], [s, yw - 0.12]); if (j < bays && (j === 0 || j === bays - 1)) { const a = s + 0.1, z = s + min(0.75, (f.w / bays) * 0.5); const e = j ? [f.w - 0.1, f.w - 0.75] as const : [a, z] as const; if (clear((e[0] + e[1]) / 2) && clear(e[1])) stud([e[0], yw * 0.45], [e[1], yw - 0.14], 0.12); } }
      if (end) { stud([mid - 0.5, yw + rise * 0.1], [mid - 0.5, yw + (half - 0.5) * pitch - 0.1], 0.11); stud([mid + 0.5, yw + rise * 0.1], [mid + 0.5, yw + (half - 0.5) * pitch - 0.1], 0.11); }
    } else if (style === 'timber' || style === 'plate') for (const s of [0.05, f.w - 0.05]) stud([s, 0.3], [s, yw], 0.18);
    for (const [s, t, ww, hh, on] of live) lights.push(...pane(k, f, s, t, ww, hh, { frame: style === 'plaster' ? wood : times(wood, 1.15), lit: lit && on, shutters: t < yw && ww > 0.55 && s - ww > 0.05 && s + ww < f.w - 0.05 && !(i === 0 && abs(s - mid - doorAt) < dw / 2 + ww + 0.25) ? shut : undefined, bars: 1 }));
    if (keepDoor) lights.push(...door(k, f, mid + doorAt, dw, dh, { c: mix3(shut, wood, 0.35), frame: style === 'stone' || style === 'brick' ? times(stone, 1.1) : wood, stone: style === 'stone' || style === 'brick' }));
  }
  const bare = (q: number): Hole | undefined => (ruin > 0 ? (s, t) => fbm3(s * 0.55 + q * 9 + b.seed % 13, t * 0.6, 3, 2) < 0.25 + ruin * 0.55 : undefined);
  if (ruin <= 0.5) pitched(k, { turn, y: yw - eave * pitch + 0.05, half: half + eave, long: long + eave, rise: rise + eave * pitch, kind, colour: b.stuff(what), wood, ...(ruin > 0 ? { hole: (q: number) => bare(q)! } : {}) });
  if (ruin > 0) {
    const R = (x: number, y: number, z: number): Vec3 => (turn ? [z, y, x] : [x, y, z]);
    // While the roof is up, posts hold it where the wall has gone. Past that its timbers lie where they came down.
    if (ruin > 0.5) for (let i = 0; i < 7; i++) { const z = ((i + 0.5) / 7 - 0.5) * 1.8 * long, e = r() < 0.5 ? -1 : 1, steep = r(); beam(k, R(e * half * 0.97, 0.5 + 0.12 * r(), z), R(-e * half * (0.1 + 0.6 * steep), 0.08, z + 0.9 * (r() - 0.5)), 0.12, 0.14, vary(r, mix3(wood, [0.42, 0.4, 0.38], 0.35), 0.12)); if (i % 3 === 0) for (let j = 0; j < 9; j++) mark(k, R(e * half * (0.1 + 0.6 * r()), 0.05 + 0.05 * r(), z + (r() - 0.5)), unit([r() - 0.5, 2, r() - 0.5]), [r() - 0.5, 0, r() - 0.5], 0.2, 0.12, vary(r, b.stuff(what), 0.16), { hard: 12 }); }
    else for (let i = 0; i < 5; i++) { const z = ((i + 0.5) / 5 - 0.5) * 2 * long; for (const e of [-1, 1]) beam(k, R(e * half * 0.94, 0, z), R(e * half * 0.94, yw, z), 0.13, 0.13, times(wood, 0.85)); for (const e of [-1, 1]) if (r() > ruin * 0.5) beam(k, R(e * half, yw, z), R(r() < 0.6 ? 0 : e * half * r() * ruin, yw + rise * (r() < 0.6 ? 1 : 0.75), z), 0.12, 0.14, times(wood, 0.8)); }
    rubble(b, [hw * 0.5, 0, -hd * 0.7], hw * 0.5, round((16 * ruin) / k.g), 0.32, stone); rubble(b, [-hw * 0.7, 0, hd * 0.6], hw * 0.4, round((12 * ruin) / k.g), 0.32, stone, 4); tufts(k, [0, 0, -hd - 0.1], [hw, 0, 0.12], 16);
  }
  // The chimney goes up through one slope, near an end.
  if (ruin < 0.95) {
    const e = seed() < 0.5 ? -1 : 1, a = (long - 0.55) * (seed() < 0.5 ? -1 : 1), across = half * 0.36 * e, y0 = ruin ? 0 : yw + rise * 0.45, top = (h + 0.22) * (ruin > 0.5 ? 1.25 - ruin * 0.7 : 1), at: Vec3 = turn ? [a, y0, across] : [across, y0, a], brick = style === 'brick' ? c : mix3(stone, b.stuff('brick'), 0.35);
    boxed(k, 0.3, 0.27, 0, top - y0, (f) => stones(k, f, { h: 0.18, l: 0.3, c: brick, wild: 0.4 }), at); block(k, [at[0], top - 0.05, at[2]], 0.36, 0.12, 0.33, times(brick, 0.9), { fine: 0.3 });
    if (ruin <= 0.5) for (const q of [-0.12, 0.12]) strand(b, [[at[0] + q, top + 0.05, at[2]], [at[0] + q, top + 0.28, at[2]]], { r: 0.09, n: 1, colour: b.stuff('clay') });
    if (lit) { shine(k, [0, yw / 2, 0], lights.splice(0)); smoke(k, [at[0], top + 0.4, at[2]], 1.9, 0.18); }
  }
  shine(k, [0, yw / 2, 0], lights);
};

const tower: Painter = (b) => {
  const [w, h] = b.size, seed = dice(b.seed + 9), ruin = amount(b, 'ruin', 'broken'), said = text(b, 'roof'), top = ruin > 0.25 ? 'broken' : said === 'flat' || said === 'broken' || said === 'lantern' || said === 'cone' ? said : said ? 'cone' : seed() < 0.7 ? 'cone' : 'flat';
  const c = b.stuff(), wood = times(b.stuff('timber'), 0.8), r0 = w * 0.44, r1 = w * 0.365, H = h * (top === 'flat' ? 0.88 : top === 'broken' ? 0.9 : top === 'lantern' ? 0.68 : 0.66), rr = w * 0.44, roofH = h - H - (top === 'cone' ? 0.55 : 0), solid = union(cylinder(r0, H, [0, 0, 0], r1), cylinder(rr, 0.6, [0, H - 0.6, 0]), top === 'cone' ? cone(w / 2, roofH, [0, H, 0]) : cylinder(rr, 0.7, [0, H, 0]));
  const k = kit(b, solid, (w * h) / 44), style = styleOf(b), f = lathe([[r0 * 1.09, -0.2], [r0, 0.55], [r1 + (r0 - r1) * 0.35, H * 0.5], [r1, H - 0.62]]), lit = isLit(b) && top !== 'broken', lights: (() => void)[] = [], mid = f.w / 2, dw = min(1.05, r0 * 0.62), dh = min(2.1, H * 0.35);
  const broken: Hole | undefined = top === 'broken' ? (s, t) => t > H * (0.97 - (0.25 + 0.45 * max(ruin, 0.35)) * clamp(0.5 + 0.75 * sin((s / f.w) * TAU + b.seed % 6) + 0.6 * (noise3(s * 1.3, 1, 2) - 0.5))) : undefined;
  const wins: [number, number, number, number][] = [], levels = max(1, floor((H - dh - 0.9) / 2));
  for (let i = 0; i < levels; i++) { const y = dh + 0.6 + (i * (H - dh - 1.6)) / levels, twist = i * 0.8 + seed() * 0.4; for (let j = 0; j < 3; j++) { const s = (mid + ((twist + (j * TAU) / 3) / TAU) * f.w) % f.w; wins.push([s, y, 0.36, 0.95]); } }
  wins.push([mid, dh + 0.75, 0.42, 1.0]);
  const live = wins.filter(([s, t, , hh]) => s > 0.5 && s < f.w - 0.5 && !broken?.(s, t + hh + 0.2) && !(s !== mid && abs(s - mid) < 0.9 && t < dh + 1.9));
  walling(k, f, style === 'timber' ? 'timber' : style, c, any(broken, arched(mid, 0, dw, dh), ...live.map(([s, t, a, z]) => arched(s, t, a, z))));
  const frame = style === 'stone' ? times(c, 1.12) : times(b.stuff('stone'), 1.05);
  for (const [s, t, a, z] of live) lights.push(...pane(k, f, s, t, a, z, { frame, lit: lit && seed() < 0.7, round: true, bars: 0 }));
  lights.push(...door(k, f, mid, dw, dh, { c: wood, frame, round: true, stone: true }));
  if (seed() < 0.55) ivy(k, f, seed() * f.w, 0, 2.6, H * 0.5, 420);
  if (top !== 'broken') {
    // Corbels carry the head out past the wall.
    stones(k, lathe([[r1 * 1.05, H * 0.5], [r1 * 1.05, H * 0.5 + 0.18]]), { h: 0.18, l: 0.4, c: times(frame, 1.02), bare: true, wild: 0.2 });
    const m = max(8, round(TAU * r1 / 0.55)); for (let i = 0; i < m; i++) { const a = (i / m) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; beam(k, plus([0, H - 0.72, 0], n, r1 - 0.03), plus([0, H - 0.62, 0], n, rr - 0.02), 0.17, 0.22, times(frame, 0.92), { long: 2 }); }
    coat(k, lathe([[r1, H - 0.56], [rr, H - 0.52]]), DARK, { gap: 0.3, sink: 0 });
    stones(k, lathe([[rr, H - 0.52], [rr, H + (top === 'flat' ? 0.1 : 0)]]), { h: 0.26, l: 0.42, c: frame, wild: 0.3 });
  }
  if (top === 'cone') {
    const what = said && said !== 'cone' ? said : ['slate', 'tile', 'timber'][abs(b.seed) % 3]!, R = w / 2, cc = b.stuff(what);
    coat(k, lathe([[r1, H + 0.02], [R, H - 0.08]]), times(wood, 0.45), { gap: 0.35, sink: 0 });
    tiles(k, lathe([[R, H - 0.06], [R * 0.72, H + roofH * 0.2], [R * 0.3, H + roofH * 0.68], [0.04, H + roofH]]), { kind: roofKind(what), c: cc });
    strand(b, [[0, h - 0.7, 0], [0, h + 0.55, 0]], { r: 0.035, tip: 0.02, colour: IRON, n: 3 }); lump(k, [0, h - 0.5, 0], [0.1, 0.12, 0.1], b.stuff('bronze'), { n: 6 });
    if (seed() < 0.75) sheet(b, (u, v) => [0.04 + u * 0.95, h + 0.5 - v * 0.38 * (1 - u * 0.6) - u * 0.14, 0.1 * sin(u * 7) * u], { spacing: 0.13, hard: 12, colour: b.stuff('cloth'), sway: (u) => u * 70 });
  } else if (top === 'flat') {
    coat(k, lathe([[rr - 0.3, H - 0.1], [0.05, H - 0.1]], [0, 0, 0], false), times(c, 0.6), { gap: 0.5, sink: 0 });
    const m = max(6, round((TAU * rr) / 1.05)); for (let i = 0; i < m; i++) { const a = ((i + 0.5) / m) * TAU, n: Vec3 = [cos(a), 0, sin(a)], t: Vec3 = [-sin(a), 0, cos(a)], q = (PI * rr) / m * 0.62; for (const y of [0.24, 0.58]) { const p = plus([0, H + y, 0], n, rr - 0.17); beam(k, plus(p, t, -q), plus(p, t, q), 0.36, 0.34, vary(k.r, frame, 0.1), { long: 1 }); } }
    strand(b, [[0, H, 0], [0, h + 0.4, 0]], { r: 0.05, tip: 0.03, colour: wood, n: 5 }); sheet(b, (u, v) => [0.05 + u * 1.2, h + 0.3 - v * 0.7 - u * 0.1, 0.13 * sin(u * 6) * u], { spacing: 0.16, hard: 12, colour: b.stuff('cloth'), sway: (u) => u * 80 });
  } else if (top === 'lantern') {
    const lr = r1 * 0.72, y = H + 0.1, lh = (h - H) * 0.5, cap = y + lh, glass = b.stuff('glass');
    boards(k, lathe([[rr + 0.12, H], [lr, H + 0.02]]), { w: 0.25, c: wood, up: 0.02 });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, q = (j: number): Vec3 => [cos(j) * (rr + 0.04), H, sin(j) * (rr + 0.04)], z = a + TAU / 14; strand(b, [q(a), plus(q(a), UP, 0.85)], { r: 0.028, n: 2, colour: IRON }); for (const t of [0.45, 0.85]) strand(b, [plus(q(a), UP, t), plus(q(z), UP, t)], { r: 0.022, n: 1, colour: IRON }); }
    stones(k, lathe([[lr * 1.05, H], [lr * 1.05, H + 0.45]]), { h: 0.22, l: 0.35, c: frame, wild: 0.2 });
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU, n: Vec3 = [cos(a), 0, sin(a)], p = plus([0, y + 0.3, 0], n, lr); beam(k, p, plus(p, UP, lh - 0.3), 0.1, 0.1, times(b.stuff('bronze'), 0.8), { long: 1 }); const g = ((i + 1) / 8) * TAU, gn: Vec3 = [cos(g), 0, sin(g)]; for (const e of [0.35, 0.72]) b.cloud.push(plus([0, y + lh * e + 0.1, 0], gn, lr * 0.96), facing(gn, UP), [lh * 0.2, lr * 0.23, 0.01], glass, 0.3, { kind: KIND.CORE, hard: 9, glow: lit ? 160 : 40 }); }
    coat(k, lathe([[lr, cap], [lr * 1.35, cap - 0.03]]), DARK, { gap: 0.3, sink: 0 });
    tiles(k, lathe([[lr * 1.38, cap - 0.02], [lr * 0.8, cap + (h - cap) * 0.5], [0.05, h]]), { kind: 'slate', c: mix3(b.stuff('slate'), b.stuff('bronze'), 0.35) }); lump(k, [0, h, 0], [0.14, 0.17, 0.14], b.stuff('bronze'), { n: 8 }); strand(b, [[0, h, 0], [0, h + 0.6, 0]], { r: 0.025, colour: IRON, n: 2 });
    if (lit) lights.push(() => { const p: Vec3 = [0, y + lh * 0.55, 0]; b.cloud.push(p, [0, 0, 0, 1], [0.16, 0.3, 0.16], [1, 0.93, 0.72], 1, { kind: KIND.CORE, hard: 10, glow: 255 }); glow(b, p, 3.2, [1, 0.82, 0.48], 0, 1); });
  } else {
    coat(k, lathe([[r0 * 0.8, 0], [r1 * 0.82, H]], [0, 0, 0], true), times(c, 0.5), { gap: 0.42, sink: 0, ...(broken ? { hole: (s: number, t: number) => broken(f.w - (s / (TAU * r0 * 0.8)) * f.w, t) } : {}) });
    const n = round((TAU * r1) / (0.42 * k.g)); for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * f.w; let t = f.h; while (t > 0.5 && broken!(s, t)) t -= 0.12; const q = f.at(s, t); lump(k, plus([q.p[0], q.p[1] + 0.05, q.p[2]], [-q.n[0], 0, -q.n[2]], 0.2), [0.27 * k.g, 0.16, 0.24], c, { n: 7 }); }
    for (let i = 0; i < 3; i++) { const a = seed() * TAU, y = H * (0.42 + 0.14 * i); beam(k, [cos(a) * r1 * 0.9, y, sin(a) * r1 * 0.9], [-cos(a) * r1 * 0.2, y - 0.2, -sin(a) * r1 * 0.2], 0.16, 0.2, times(wood, 0.8)); }
    rubble(b, [w * 0.3, 0, w * 0.28], w * 0.2, round(22 / k.g), 0.42, c); rubble(b, [-w * 0.38, 0, -w * 0.1], w * 0.14, round(12 / k.g), 0.34, c, 3); tufts(k, [0, 0, -r0 - 0.1], [r0, 0, 0.1], 14);
  }
  tufts(k, [0, 0, -r0 - 0.12], [r0 * 0.8, 0, 0.08], 10);
  shine(k, [0, H / 2, 0], lights);
};

/** A straight wall. Its ends are square, so another may be set against it. */
const wall: Painter = (b) => {
  const [w, h, d] = b.size, ruin = amount(b, 'ruin', 'broken'), style = styleOf(b), c = b.stuff(), k = kit(b, box(w, h * (1 - ruin * 0.4), d), (w * h) / 24), coping = ruin < 0.15, H = coping ? h - 0.2 : h, seed = b.seed % 41;
  const height = (x: number): number => (ruin ? H * clamp(1.06 - ruin * (0.35 + 1.15 * fbm3(x * 0.42 + seed, 2, 2, 3)) - ruin * 0.35 * noise3(x * 2.1, 5, seed), 0.08) : H);
  const hd = d / 2 - (coping ? 0.06 : 0);
  for (const i of [0, 1, 2, 3]) { const f = side(i, w / 2, hd, 0, H), x = (s: number): number => (i === 0 ? w / 2 - s : i === 2 ? s - w / 2 : i === 1 ? w / 2 : -w / 2); if (style === 'stone' || style === 'brick') stones(k, f, { h: style === 'brick' ? 0.16 : 0.3, l: style === 'brick' ? 0.34 : 0.56, c, wild: style === 'brick' ? 0.1 : 0.75, moss: 0.35 + ruin * 0.4, ...(ruin ? { hole: (s: number, t: number) => t > height(x(s)) } : {}) }); else walling(k, f, style, c, ruin ? (s, t) => t > height(x(s)) : undefined); }
  const n = round(w / (0.52 * k.g)), stone = style === 'stone' ? times(c, 1.06) : b.stuff('stone');
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w, y = height(x);
    if (coping) beam(k, [x - (w / n) * 0.49, y + 0.1 + 0.02 * k.r(), 0], [x + (w / n) * 0.49, y + 0.1 + 0.02 * k.r(), 0], d + 0.02, 0.2, vary(k.r, stone, 0.12), { long: 3, ends: i === 0 || i === n - 1 });
    else for (const z of [-0.26, 0.2]) lump(k, [x, y - 0.03, z * d], [0.3 * k.g, 0.15, d * 0.3], c, { n: 8 });
  }
  if (ruin > 0.1) { for (const e of [-1, 1]) for (let i = 0; i < 4; i++) rubble(b, [w * (k.r() - 0.5) * 0.85, 0, e * (d / 2 + 0.1)], 0.42, round((9 * ruin) / k.g) + 1, 0.34, c, i * 2 + e); }
  if (ruin > 0 || b.seed & 1) ivy(k, side(0, w / 2, hd, 0, h * (1 - ruin * 0.5)), w * (0.2 + 0.6 * k.r()), 0, min(3, w * 0.4), h * 0.9, 260);
  for (const e of [-1, 1]) tufts(k, [0, 0, e * (d / 2 + 0.03)], [w * 0.48, 0, 0.06], 24, 0.26);
};

/** A skin tipped or turned about a point. */
const turned = (f: Skin, by: (v: Vec3) => Vec3, at: Vec3 = [0, 0, 0]): Skin => ({ ...f, at: (s, t) => { const q = f.at(s, t); return { p: plus(by(plus(q.p, at, -1)), at), n: by(q.n), u: by(q.u), v: by(q.v) }; } });
const spinX = (a: number) => (v: Vec3): Vec3 => [v[0], v[1] * cos(a) - v[2] * sin(a), v[1] * sin(a) + v[2] * cos(a)];
const spinY = (a: number) => (v: Vec3): Vec3 => [v[0] * cos(a) + v[2] * sin(a), v[1], v[2] * cos(a) - v[0] * sin(a)];
const spinZ = (a: number) => (v: Vec3): Vec3 => [v[0] * cos(a) - v[1] * sin(a), v[0] * sin(a) + v[1] * cos(a), v[2]];
/** A round bar, lit as round. */
function rod(k: Kit, a: Vec3, z: Vec3, r: number, c: Vec3, n = max(1, ceil(hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]) / max(0.45, r * 9) / max(1, k.g)))): void {
  const q = 0.25 / (n + 0.5); strand(k.b, [mix3(a, z, q), mix3(a, z, 1 - q)], { r, colour: c, n, ao: 215, sun: 12, hard: 13 });
}
/** A pole with its bark or its grain showing. */
function pole(k: Kit, a: Vec3, z: Vec3, r: number, c: Vec3, top = r): void {
  const d = unit(plus(z, a, -1)), l = hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]), x = unit(cross(d, abs(d[1]) > 0.8 ? [0, 0, -1] : UP)), y = cross(x, d), n = max(1, round(l / (k.seg * 1.15 * max(1, k.g)))), m = r > 0.15 ? 8 : r > 0.09 ? 6 : 4;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, q = plus(a, d, l * t), rr = r + (top - r) * t; k.b.cloud.push(q, facing(y, d), [(l / n) * 0.2, rr * 0.4, rr * 0.4], times(c, 0.9), 1, { kind: KIND.CORE, hard: 13, ao: 205, sun: 9 });
    for (let j = 0; j < m; j++) { const g = ((j + (i & 1) * 0.5) / m) * TAU, o: Vec3 = plus(times(x, cos(g)), y, sin(g)), hl = min(l / 2, (l / n) * 0.7); mark(k, plus(plus(a, d, clamp(l * t, min(l / 2, hl * 1.08), max(l / 2, l - hl * 1.08))), o, rr), o, d, hl, (rr * PI * 1.15) / m, vary(k.r, c, 0.13), { hard: 12 }); }
  }
  for (const [p, o, rr] of [[a, times(d, -1), r], [z, d, top]] as const) if (rr > 0.06) mark(k, plus(p, o, 0.005), o, x, rr * 1.05, rr * 1.05, times(c, 1.2), { hard: 13 });
}

// ── halls, gates, small roofed things ───────────────────────────────────────────────────

const hall: Painter = (b) => {
  const [w, h, d] = b.size, ruin = amount(b, 'ruin', 'broken'), lit = isLit(b) && ruin < 0.3, seed = dice(b.seed + 3), what = roofOf(b, 'thatch', 'timber', 'slate'), hw = w / 2 - 1.25, hd = d / 2 - 0.75, yw = h * 0.42, half = w / 2, eave = yw - 0.42, rise = h - 0.35 - eave, pitch = rise / half;
  const solid: Sdf = ruin > 0.5 ? box(hw * 2 - 0.1, 0.35, hd * 2 - 0.1) : union(box(hw * 2, yw, hd * 2), slabs(w, rise, d, eave, 0.25)), k = kit(b, solid, (w * h + h * d + w * d) / 125), c = b.stuff(), style = styleOf(b), wood = mix3(style === 'timber' ? c : b.stuff('timber'), [0.3, 0.19, 0.12], 0.3), stone = b.stuff('stone'), lights: (() => void)[] = [], g = max(1, k.g);
  const dw = min(2.4, hw * 0.9), dh = min(yw * 0.92, 2.9);
  for (let i = 0; i < 4; i++) {
    const end = !(i & 1), f = side(i, hw, hd, 0, end ? yw + hw * pitch : yw), mid = f.w / 2, holes: Hole[] = [];
    if (end) holes.push((s, t) => t > eave + (half - abs(s - mid)) * pitch - 0.24);
    if (ruin) holes.push((s, t) => t > f.h * clamp(1.5 - ruin * (0.6 + 1.5 * fbm3(s * 0.4 + i * 5, 1, b.seed % 17, 2))));
    const gone = any(...holes), wins: number[] = []; if (!end) { const m = max(2, round(f.w / 3)); for (let j = 0; j < m; j++) wins.push(((j + 0.5) / m) * f.w); }
    const live = wins.filter((s) => !gone(s, yw * 0.82));
    for (const s of live) holes.push(rect(s, yw * 0.5, 0.6, yw * 0.32));
    if (i === 0) holes.push(rect(mid, 0, dw, dh));
    // Upright planks, as a hall has.
    if (style === 'timber') boards(k, f, { w: 0.3, c, hole: any(...holes), long: 1.1 }); else walling(k, f, style, c, any(...holes));
    if (ruin) coat(k, flat(plus(f.at(f.w, 0).p, f.at(0, 0).n, -0.3), times(f.at(0, 0).u, -1), UP, f.w, f.h), times(c, 0.55), { gap: 0.5, sink: 0, hole: (s, t) => gone(f.w - s, t) });
    stones(k, side(i, hw + 0.08, hd + 0.08, -0.22, 0.6), { h: 0.34, l: 0.6, c: stone, wild: 0.7, moss: 0.5, bare: true, ...(i === 0 ? { hole: rect(mid + 0.08, 0.2, dw + 0.1, 3) } : {}) });
    const at = (s: number, t: number, up = 0.05): Vec3 => plus(f.at(s, t).p, f.at(s, t).n, up), n = f.at(0, 0).n, bays = max(2, round(f.w / 3)), stud = (s0: number, t0: number, s1: number, t1: number, q: number): void => { if (!gone(s0, t0 - 0.1) && !gone(s1, t1 - 0.15)) beam(k, at(s0, t0), at(s1, t1), 0.16, q, wood, { up: n, ends: false, long: 0.9 }); };
    for (let j = 0; j <= bays; j++) { const s = clamp((j / bays) * f.w, 0.12, f.w - 0.12); if (i !== 0 || abs(s - mid) > dw / 2 + 0.2) stud(s, 0.35, s, yw - 0.1, 0.26); }
    stud(0.02, yw - 0.1, f.w - 0.02, yw - 0.1, 0.28); if (end) { stud(mid, dh + 0.5, mid, eave + half * pitch - 0.5, 0.24); for (const e of [-1, 1]) stud(mid + e * hw * 0.55, yw, mid + e * 0.1, yw + hw * pitch * 0.72, 0.2); }
    for (const s of live) lights.push(...pane(k, f, s, yw * 0.5, 0.6, yw * 0.32, { frame: wood, lit: lit && seed() < 0.75, bars: 1 }));
    if (i === 0 && !gone(mid, dh)) lights.push(...door(k, f, mid, dw, dh, { c: mix3(wood, b.stuff('leather'), 0.4), frame: times(wood, 1.12), open: true, lit }));
    if (end && !gone(mid, yw + 1)) { // A carved round over the door.
      const y = yw + hw * pitch * 0.3, cc = b.stuff('bronze'); for (let j = 0; j < 14; j++) { const a = (j / 14) * TAU, q = plus(plus(at(mid, y, 0.2), f.at(0, 0).u, cos(a) * 0.46), UP, sin(a) * 0.46); mark(k, q, n, plus(times(f.at(0, 0).u, -sin(a)), UP, cos(a)), 0.13, 0.07, vary(k.r, cc, 0.14), { hard: 13 }); if (j % 2) mark(k, plus(plus(at(mid, y, 0.18), f.at(0, 0).u, cos(a) * 0.22), UP, sin(a) * 0.22), n, plus(times(f.at(0, 0).u, cos(a)), UP, sin(a)), 0.22, 0.045, vary(k.r, cc, 0.1), { hard: 13 }); }
      mark(k, at(mid, y, 0.22), n, UP, 0.12, 0.12, times(cc, 1.25), { hard: 13 });
    }
  }
  // Posts stand clear of the walls and carry the eaves.
  const m = max(3, round(d / 2.8)); for (let i = 0; i < m; i++) for (const e of [-1, 1]) {
    const z = ((i + 0.5) / m - 0.5) * (d - 0.8), x = e * (half - 0.42); if (ruin > 0.5 && k.r() < ruin * 0.6) continue;
    beam(k, [x, 0.22, z], [x, eave + 0.28, z], 0.27, 0.27, wood, { long: 0.8 }); block(k, [x, 0, z], 0.24, 0.24, 0.24, stone, { fine: 0.45 });
    beam(k, [x, eave - 0.5, z], [x - e * 0.55, eave + 0.32, z], 0.12, 0.15, wood, { long: 1 });
  }
  if (!ruin) for (const e of [-1, 1]) beam(k, [e * (half - 0.42), eave + 0.27, -d / 2 + 0.3], [e * (half - 0.42), eave + 0.27, d / 2 - 0.3], 0.2, 0.22, wood, { long: 1.1 });
  const hole = ruin ? (e: number): Hole => (s, t) => fbm3(s * 0.32 + e * 9 + b.seed % 13, t * 0.4, 3, 2) < 0.22 + ruin * 0.55 : undefined;
  if (ruin <= 0.5) pitched(k, { y: eave, half, long: d / 2 - 0.1, rise, kind: roofKind(what), colour: b.stuff(what), wood, horns: true, ...(hole ? { hole } : {}) });
  if (ruin) {
    if (ruin > 0.5) for (let i = 0; i < 11; i++) { const z = ((i + 0.5) / 11 - 0.5) * d * 0.86, e = k.r() < 0.5 ? -1 : 1, s = k.r(); beam(k, [e * hw * 0.98, 0.62 + 0.15 * k.r(), z], [-e * hw * (0.7 * s), 0.1, z + 1.6 * (k.r() - 0.5)], 0.18, 0.22, vary(k.r, mix3(wood, [0.42, 0.4, 0.38], 0.4), 0.12), { long: 1 }); }
    else for (let i = 0; i < 7; i++) for (const e of [-1, 1]) if (k.r() > ruin * 0.4) beam(k, [e * half * 0.95, eave, ((i + 0.5) / 7 - 0.5) * d * 0.95], [k.r() < 0.7 ? 0 : e * k.r() * 2, eave + rise * (k.r() < 0.7 ? 1 : 0.7) - 0.15, ((i + 0.5) / 7 - 0.5) * d * 0.95], 0.18, 0.22, times(wood, 0.85), { long: 1 }); rubble(b, [hw * 0.6, 0, -hd * 0.6], 1.6, round((26 * ruin) / g), 0.4, stone); tufts(k, [0, 0, -hd - 0.4], [hw, 0, 0.2], 22, 0.35); }
  else { // A louvre on the ridge lets the hearth breathe.
    const y = eave + rise - 0.12, z = d * 0.12; boxed(k, 0.42, 0.65, 0, 0.55, (f) => boards(k, f, { w: 0.13, c: wood, along: true }), [0, y, z]); pitched(k, { c: [0, y + 0.5, z], y: 0, half: 0.62, long: 0.85, rise: 0.42, kind: 'shingle', colour: wood, wood });
    for (const e of [-1, 1]) sheet(b, (u, v) => [e * (dw / 2 + 0.75) + (u - 0.5) * 0.62, dh + 0.25 - v * 1.75 - (v > 0.82 ? abs(u - 0.5) * -0.5 * (v - 0.82) * 5 : 0), -hd - 0.17 - 0.05 * sin(v * 5 + e)], { spacing: 0.09, hard: 13, colour: (u, v) => (abs(u - 0.5) > 0.36 || abs(v - 0.45) < 0.05 || hypot((u - 0.5) * 1.4, (v - 0.25) * 2.4) < 0.24 ? b.stuff('grain') : b.stuff('cloth')), sway: (_u, v) => v * 26 });
  }
  shine(k, [0, yw / 2, 0], lights); if (lit) smoke(k, [0, h + 0.5, d * 0.12], 2.6, 0.3);
};

/** Two piers and what they carry. The way through is the middle, clear for its full width. */
const gate: Painter = (b) => {
  const [w, h, d] = b.size, style = styleOf(b), c = b.stuff(), ruin = amount(b, 'ruin', 'broken'), pw = max(0.45, w * 0.15), inner = w / 2 - pw, hd = d / 2, wood = times(b.stuff('timber'), 0.85), lights: (() => void)[] = [];
  if (style === 'timber') {
    const k = kit(b, union(cylinder(pw * 0.3, h * 0.95, [-(w / 2 - pw / 2), 0, 0]), cylinder(pw * 0.3, h * 0.95, [w / 2 - pw / 2, 0, 0]), box(w, 0.28, 0.24, [0, h * 0.83, 0])), (w * h) / 36), y = h * 0.84, q = pw * 0.62;
    for (const e of [-1, 1]) { const x = e * (w / 2 - pw / 2); pole(k, [x, -0.2, 0], [x - e * 0.08, h * 0.97, 0], q * 0.55, c, q * 0.46); block(k, [x, 0, 0], pw / 2, 0.42, min(hd, pw * 0.6), b.stuff('stone'), { fine: 0.3, moss: 0.5 }); lashing(k, [x - e * 0.07, y - 0.12, 0], q * 0.52, 6); beam(k, [x - e * 0.05, y - 0.95, 0], [x - e * 0.9, y - 0.1, 0], 0.13, 0.17, wood); }
    beam(k, [-w / 2 - 0.35, y + 0.05, 0], [w / 2 + 0.35, y + 0.05, 0], 0.3, 0.34, c, { long: 0.9 }); beam(k, [-w / 2 + 0.1, y - 0.62, 0], [w / 2 - 0.1, y - 0.62, 0], 0.16, 0.22, wood, { long: 0.9 });
    // The cap turns up at its ends.
    const f = (s: number): number => y + 0.42 + 0.35 * (abs(s) / (w / 2)) ** 3; for (let i = 0; i < 9; i++) { const a = (i / 9 - 0.5) * (w + 0.9), z = ((i + 1) / 9 - 0.5) * (w + 0.9); beam(k, [a, f(a), 0], [z, f(z), 0], 0.55, 0.16, times(c, 1.12), { long: 3, ends: i === 0 || i === 8 }); }
    for (const e of [-0.28, 0.28]) hung(k, [e * w, y - 0.7, 0.05], [e * w, y - 1.25, 0.05], 0.02, 0.018, ROPE); for (let i = 0; i < 7; i++) { const x = (i / 6 - 0.5) * inner * 1.7; sheet(b, (u, v) => [x + (u - 0.5) * 0.17, y - 0.72 - v * 0.55, -0.1 + 0.03 * sin(v * 4 + i)], { spacing: 0.1, colour: i % 2 ? b.stuff('cloth') : [0.86, 0.82, 0.72], sway: (_u, v) => v * 60 }); }
    tufts(k, [0, 0, 0], [w * 0.5, 0, hd], 10); return;
  }
  const cy = min(h * 0.72, h - 0.9) - inner * 0.5, spring = max(h * 0.32, cy), R = inner, rise = min(h - 0.75 - spring, R), open: Hole = (x, y) => abs(x) < R && (y < spring || ((x / R) ** 2 + ((y - spring) / rise) ** 2 < 1)), solid = union(box(pw, h, d, [-(w / 2 - pw / 2), 0, 0]), box(pw, h, d, [w / 2 - pw / 2, 0, 0]), box(w, h - spring - rise, d, [0, spring + rise, 0])), k = kit(b, solid, (w * h) / 36), stone = style === 'plate' ? times(c, 1.05) : times(style === 'plaster' ? b.stuff('stone') : c, 1.1);
  const top = (x: number): number => (ruin ? h * clamp(1.05 - ruin * 1.1 * fbm3(x * 0.6 + b.seed % 23, 3, 1, 2) - (abs(x) < R * 0.6 && ruin > 0.5 ? 0.5 : 0), 0.3) : h - 0.35);
  for (const i of [0, 2]) { const f = side(i, w / 2, hd - 0.05, -0.15, h - 0.2); walling(k, f, style, c, (s, t) => { const x = s - w / 2, y = t - 0.15; return open(x, y) || y > top(i === 0 ? -x : x); }); }
  for (const i of [1, 3]) walling(k, side(i, w / 2 - 0.02, hd - 0.05, -0.15, h - 0.2), style, c, (_s, t) => t - 0.15 > top(i === 1 ? w / 2 : -w / 2));
  // Inside the way: two jambs and the belly of the arch.
  for (const e of [-1, 1]) walling(k, side(e < 0 ? 1 : 3, R, hd - 0.05, -0.15, spring + 0.15).w > 0 ? flat([e * R, -0.15, e * (hd - 0.05)], [0, 0, -e], UP, d - 0.1, spring + 0.15) : side(1, R, hd, 0, 1), style, times(c, 0.92));
  const m = max(7, round((PI * (R + rise)) / 2 / (0.42 * k.g))), standing = ruin <= 0.5;
  for (let i = 0; i < m; i++) {
    const a = PI * ((i + 0.5) / m), x = -cos(a) * R, y = spring + sin(a) * rise, n = unit([cos(a) / R, -sin(a) / rise, 0]), hl = (PI * (R + rise)) / 4 / m; if (y > top(x) || (!standing && abs(x) < R * 0.75)) continue;
    for (let j = 0; j < 3; j++) mark(k, [x, y, ((j - 1) / 3) * d * 0.92], n, [0, 0, 1], d * 0.2, hl * 1.1, vary(k.r, times(stone, 0.8), 0.12), { hard: 12 });
    // Wedge stones stand proud on both faces, the key the tallest.
    const key = i === (m - 1) / 2 ? 0.42 : 0.31; for (const e of [-1, 1]) mark(k, [x - n[0] * key * 0.62, y - n[1] * key * 0.62, e * (hd + 0.02)], [0, 0, e], n, key, hl * 1.08, vary(k.r, stone, 0.13), { hard: 13 });
  }
  if (!ruin) {
    const q = max(5, round(w / 0.75)); beam(k, [-w / 2 - 0.08, h - 0.42, 0], [w / 2 + 0.08, h - 0.42, 0], d + 0.12, 0.2, stone, { long: 0.6 });
    for (let i = 0; i < q; i++) { if (i % 2 && q > 5) { continue; } const x = ((i + 0.5) / q - 0.5) * w; block(k, [x, h - 0.33, 0], (w / q) * 0.47, 0.4, d * 0.46, stone, { fine: 0.4 }); }
    for (const e of [-1, 1]) block(k, [e * (w / 2 - pw / 2), -0.1, 0], pw / 2 + 0.05, 0.6, hd + 0.03, stone, { fine: 0.38, moss: 0.4 });
    // The teeth of a portcullis, drawn up, and a lamp on each pier.
    if (style !== 'plate') for (let i = 0; i < 9; i++) { const x = ((i + 0.5) / 9 - 0.5) * 2 * R * 0.98, y = spring + rise * sqrt(max(0, 1 - (x / R) ** 2)); rod(k, [x, y + 0.1, 0.1], [x, y - 0.42, 0.1], 0.04, IRON, 1); mark(k, [x, y - 0.44, 0.06], [0, 0, -1], UP, 0.12, 0.035, times(IRON, 1.5), { hard: 13 }); }
    for (const e of [-1, 1]) { const x = e * (w / 2 - pw / 2), y = min(spring + 0.15, 2.6), p: Vec3 = [x, y - 0.02, -hd - 0.3]; rod(k, [x, y + 0.32, -hd], [x, y + 0.32, -hd - 0.32], 0.02, IRON); rod(k, [x, y + 0.32, -hd - 0.3], [x, y + 0.14, -hd - 0.3], 0.012, IRON); for (const u of [-1, 1]) for (const v of [-1, 1]) rod(k, [x + u * 0.08, y - 0.14, p[2] + v * 0.08], [x + u * 0.08, y + 0.1, p[2] + v * 0.08], 0.011, IRON, 1); mark(k, [x, y + 0.13, p[2]], UP, [1, 0, 0], 0.13, 0.13, IRON, { kind: KIND.CORE }); if (isLit(b)) lights.push(() => { b.cloud.push(p, [0, 0, 0, 1], [0.04, 0.06, 0.04], [1, 0.8, 0.45], 1, { kind: KIND.CORE, hard: 10, glow: 255 }); glow(b, p, 0.75, FLAME, 40, 0.8); }); }
  } else for (const e of [-1, 1]) { rubble(b, [e * (w / 2 - pw * 0.6), 0, -hd * 0.9], 0.8, round((14 * ruin) / k.g) + 4, 0.42, c, e); const n = round(pw / 0.4); for (let i = 0; i <= n; i++) { const x = e * (w / 2 - (i / n) * pw); lump(k, [x, top(x) - 0.05, 0.2], [0.3, 0.17, d * 0.3], c, { n: 7 }); lump(k, [x, top(x) - 0.05, -0.3], [0.3, 0.17, d * 0.3], c, { n: 7 }); } }
  if (b.seed & 1) ivy(k, side(0, w / 2, hd, 0, h * 0.8), b.seed & 2 ? pw * 0.5 : w - pw * 0.5, 0, pw * 1.4, h * 0.75, 260);
  for (const e of [-1, 1]) tufts(k, [e * (w / 2 - pw / 2), 0, -hd - 0.04], [pw / 2, 0, 0.05], 8);
  shine(k, [0, spring, 0], lights);
};

const well: Painter = (b) => {
  const [w, h] = b.size, r = w * 0.45, c = b.stuff(), wood = b.stuff('timber'), rim = min(0.85, h * 0.36), k = kit(b, union(both(cylinder(r, rim), (x, _y, z) => r * 0.7 - hypot(x, z)), slabs(r * 1.9, h * 0.27, w, h * 0.72, 0.1, 1)), (w * w) / 3.2);
  stones(k, lathe([[r * 1.06, -0.12], [r, rim - 0.1]]), { h: 0.19, l: 0.34, c, wild: 0.7, moss: 0.6 });
  stones(k, lathe([[r * 0.72, rim - 1.2], [r * 0.72, rim]], [0, 0, 0], true), { h: 0.24, l: 0.4, c: times(c, 0.6), wild: 0.5 });
  const n = max(8, round((TAU * r) / 0.36)); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, nn: Vec3 = [cos(a), 0, sin(a)], t: Vec3 = [-sin(a), 0, cos(a)], q = (PI * r) / n * 0.96, p = plus([0, rim - 0.05, 0], nn, r * 0.88); beam(k, plus(p, t, -q), plus(p, t, q), r * 0.36, 0.13, vary(k.r, times(c, 1.12), 0.1), { long: 2 }); }
  for (let i = 0; i < 5; i++) { const a = i * 2.4, q = r * 0.4 * sqrt(i / 5); b.cloud.push([q * cos(a), rim - 0.5, q * sin(a)], facing(UP, [1, 0, 0.3]), [r * 0.24, r * 0.2, 0.01], mix3(b.stuff('water'), DARK, 0.35), 1, { kind: KIND.STROKE, hard: 0 }); }
  const y = h * 0.72; for (const e of [-1, 1]) { beam(k, [e * r * 0.92, 0, 0], [e * r * 0.92, y + 0.1, 0], 0.12, 0.13, wood); beam(k, [e * r * 0.92, y - 0.35, 0], [e * r * 0.92, y + 0.02, -r * 0.62], 0.07, 0.08, wood); beam(k, [e * r * 0.92, y - 0.35, 0], [e * r * 0.92, y + 0.02, r * 0.62], 0.07, 0.08, wood); }
  pole(k, [-r * 1.0, y - 0.36, 0], [r * 1.0, y - 0.36, 0], 0.075, times(wood, 1.15)); for (let i = 0; i < 8; i++) { const x = (i - 3.5) * 0.045; for (let j = 0; j < 4; j++) { const a = (j / 4) * TAU + 0.4, o: Vec3 = [0.1, cos(a), sin(a)]; mark(k, plus([x, y - 0.36, 0], o, 0.085), o, [0.2, -sin(a), cos(a)], 0.085, 0.026, vary(k.r, ROPE, 0.14)); } }
  rod(k, [r * 1.0, y - 0.36, 0], [r * 1.12, y - 0.36, 0], 0.022, IRON); rod(k, [r * 1.12, y - 0.36, 0], [r * 1.12, y - 0.62, -0.12], 0.022, IRON); rod(k, [r * 1.12, y - 0.62, -0.12], [r * 1.26, y - 0.62, -0.12], 0.03, wood);
  rod(k, [0.05, y - 0.4, -0.06], [0.05, rim + 0.38, -0.06], 0.016, ROPE); const by = rim + 0.1; boards(k, lathe([[0.12, by], [0.15, by + 0.26]], [0.05, 0, -0.06]), { w: 0.085, c: wood, up: 0.004 }); for (const q of [0.06, 0.2]) for (let j = 0; j < 6; j++) { const a = (j / 6) * TAU, o: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus([0.05, by + q, -0.06], o, 0.15), o, [-sin(a), 0, cos(a)], 0.09, 0.016, IRON, { hard: 13 }); } strand(b, [[-0.09, by + 0.25, -0.06], [0.05, by + 0.42, -0.06], [0.19, by + 0.25, -0.06]], { r: 0.012, colour: IRON, n: 5 });
  const what = roofOf(b, 'timber', 'thatch', 'tile'); pitched(k, { turn: 1, y, half: r * 0.95, long: w / 2 + 0.06, rise: h - y - 0.03, kind: roofKind(what), colour: b.stuff(what), wood });
  tufts(k, [0, 0, -r], [r, 0, 0.12], 10); tufts(k, [0, 0, r], [r, 0, 0.12], 8);
};

const mill: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), style = styleOf(b), wood = b.stuff('timber'), seed = dice(b.seed + 2), H = h * 0.68, r0 = w * 0.44, r1 = w * 0.29, ruin = amount(b, 'ruin', 'broken'), lit = isLit(b) && !ruin, k = kit(b, union(cylinder(r0, H, [0, 0, 0], r1), ellipsoid(r1 * 1.1, h - H, r1 * 1.25, [0, H, 0])), (w * h) / 45), lights: (() => void)[] = [];
  const f = lathe([[r0 * 1.05, -0.15], [r0 * 0.96, h * 0.08], [(r0 + r1) / 2, H * 0.55], [r1, H]]), mid = f.w / 2, dh = min(2, H * 0.36), wins = ([[0.03, 0.44], [-0.17, 0.3], [0.21, 0.36], [0.45, 0.42], [-0.32, 0.6], [0.0, 0.71]] as const).map(([a, t]) => [mid + a * f.w, t * H, 0.5, 0.62] as const).filter(([, t]) => t > dh + 0.35 && t < H - 1);
  const more = ([[-0.2, 0.17], [0.24, 0.17]] as const).map(([a, t]) => [mid + a * f.w, t * H + 0.2, 0.6, 0.75] as const), all = [...wins, ...more];
  walling(k, f, style, c, any(arched(mid, 0.12, 0.95, dh), ...all.map(([s, t, x, y]) => rect(s, t, x, y))));
  for (const [s, t, x, y] of all) lights.push(...pane(k, f, s, t, x, y, { frame: times(wood, 0.9), lit: lit && seed() < 0.7 }));
  lights.push(...door(k, f, mid, 0.95, dh, { c: mix3(wood, SHUTTERS[abs(b.seed) % 4]!, 0.5), frame: b.stuff('stone'), round: true, stone: true }));
  stones(k, lathe([[r0 * 1.1, -0.2], [r0 * 1.05, 0.5]]), { h: 0.3, l: 0.5, c: b.stuff('stone'), wild: 0.7, moss: 0.5, bare: true, hole: rect((r0 * 1.1 * TAU) / 2, 0.2, 1.1, 2) });
  // A stage runs round it, to reach the sails from.
  const sy = H * 0.52, sr = r0 * 0.98, wall = (r0 + r1) / 2; boards(k, lathe([[sr, sy], [wall * 0.96, sy + 0.01]]), { w: 0.24, c: wood, up: 0.01 }); coat(k, lathe([[wall * 0.96, sy - 0.08], [sr, sy - 0.07]]), times(wood, 0.5), { gap: 0.4, sink: 0 });
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU, n: Vec3 = [cos(a), 0, sin(a)], z = ((i + 1.5) / 12) * TAU, m: Vec3 = [cos(z), 0, sin(z)]; beam(k, plus([0, sy - 0.65, 0], n, wall + 0.1), plus([0, sy - 0.05, 0], n, sr - 0.1), 0.09, 0.1, wood, { long: 1.2, ends: false }); rod(k, plus([0, sy, 0], n, sr - 0.05), plus([0, sy + 0.85, 0], n, sr - 0.05), 0.035, wood); for (const q of [0.45, 0.85]) rod(k, plus([0, sy + q, 0], n, sr - 0.05), plus([0, sy + q, 0], m, sr - 0.05), 0.028, wood, 2); }
  // The cap turns to the wind; its keel runs toward the sails.
  const cap = roofOf(b, 'timber', 'thatch', 'slate'), ch = h - H + 0.05, L = r1 * 1.32, W = r1 * 1.14;
  coat(k, lathe([[r1 * 0.9, H + 0.02], [W, H]]), DARK, { gap: 0.3, sink: 0 }); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, z = ((i + 1) / 16) * TAU; beam(k, [cos(a) * W, H + 0.05, sin(a) * L], [cos(z) * W, H + 0.05, sin(z) * L], 0.12, 0.17, wood, { long: 2, ends: false }); }
  const dome = lathe([[1, 0], [0.96, 0.25], [0.8, 0.55], [0.5, 0.84], [0.04, 1]]), S = (v: Vec3): Vec3 => [v[0] * W, v[1] * ch, v[2] * L], cover: Skin = { w: dome.w * W, h: dome.h * ch * 1.05, loop: true, fit: (t) => dome.fit!(t / ch / 1.05), at: (s, t) => { const q = dome.at(s / W, t / ch / 1.05); return { p: plus([0, H + 0.1, 0], S(q.p)), n: unit([q.n[0] / W, q.n[1] / ch, q.n[2] / L]), u: unit(S(q.u)), v: unit(S(q.v)) }; } }; tiles(k, cover, { kind: roofKind(cap), c: b.stuff(cap) });
  lump(k, [0, h + 0.12, 0], [0.1, 0.13, 0.1], b.stuff('bronze'), { n: 6 }); beam(k, [0, H + 0.5, L * 0.9], [0, H * 0.45, w * 0.62], 0.13, 0.15, wood); tufts(k, [0, 0, -r0 - 0.1], [r0 * 0.7, 0, 0.1], 10);
  const hub: Vec3 = [0, H + ch * 0.28, -L - 0.42]; pole(k, [0, hub[1], -L * 0.6], [0, hub[1], hub[2] + 0.1], 0.17, times(wood, 0.8), 0.13);
  shine(k, [0, H / 2, 0], lights);
  b.part('sails', hub); lump(k, hub, [0.2, 0.2, 0.17], IRON, { n: 9 });
  const reach = min(hub[1] - 0.5, w * 0.82), sail = b.stuff('cloth'), tone = mix3(sail, [0.9, 0.84, 0.7], b.seed & 4 ? 0.8 : 0.25);
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + 0.35 + (seed() - 0.5) * 0.02, X = (r: number, q: number, z = 0): Vec3 => [hub[0] + cos(a) * r - sin(a) * q, hub[1] + sin(a) * r + cos(a) * q, hub[2] + z], torn = ruin ? 0.3 + 0.7 * seed() * (1 - ruin * 0.6) : 1, sw = reach * 0.23;
    beam(k, X(0, 0), X(reach, 0), 0.11, 0.13, wood, { up: [0, 0, -1], long: 0.9 });
    for (let j = 0; j <= 7; j++) { const r = reach * (0.2 + (0.78 * j) / 7); rod(k, X(r, -0.12, 0.04), X(r, sw, 0.04 + 0.1), 0.026, times(wood, 1.1), 1); }
    for (const q of [sw * 0.5, sw]) rod(k, X(reach * 0.2, q, 0.04 + 0.1 * q), X(reach * 0.98, q, 0.04 + 0.1 * q), 0.024, times(wood, 1.1));
    sheet(b, (u, v) => X(reach * (0.21 + 0.76 * u * torn), 0.05 + (sw - 0.08) * v, -0.03 + 0.09 * v - 0.05 * sin(u * PI * 3.5)), { spacing: 0.17, hard: 12, colour: (u, v) => times(tone, 0.94 + 0.1 * noise3(u * 9 + i * 7, v * 3, 1)), sway: 5 });
  }
};

const shrine: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), lit = isLit(b), hw = w / 2, hd = d / 2, y0 = h * 0.15, y1 = h * 0.68, bw = hw * 0.72, bd = hd * 0.7, k = kit(b, union(box(w, y0 * 0.55, d), box(w * 0.84, y0, d * 0.8), slabs(w, h - y1 - 0.18, d, y1 + 0.1), box(bw * 2, y1 - y0, bd * 1.2, [0, y0, bd * 0.4])), (w * h) / 5.6), wood = b.stuff('timber'), lights: (() => void)[] = [], cc = times(c, 1.06);
  block(k, [0, -0.12, 0], hw, y0 * 0.55 + 0.12, hd, times(c, 0.95), { fine: 0.34, moss: 0.6, wild: 0.6 }); block(k, [0, y0 * 0.55, 0.06], hw * 0.84, y0 * 0.45, hd * 0.8, c, { fine: 0.32, moss: 0.3, wild: 0.4 });
  const f = side(0, bw, bd * 0.35, y0, y1 - y0), niche = arched(f.w / 2, 0.42, bw * 1.15, (y1 - y0) * 0.72);
  stones(k, f, { h: 0.19, l: 0.32, c: cc, wild: 0.25, hole: niche }); for (const i of [1, 2, 3]) stones(k, side(i, bw, i === 2 ? bd : (bd * 1.35) / 2, y0, y1 - y0, i === 2 ? [0, 0, 0] : [0, 0, bd * 0.325]), { h: 0.22, l: 0.36, c: cc, wild: 0.4, moss: 0.3 });
  const nz = bd * 0.35, ny = y0 + 0.42, nh = (y1 - y0) * 0.72, nw = bw * 0.575; for (let i = 0; i < 6; i++) for (const e of [-1, 0, 1]) mark(k, [e * nw * 0.62, ny + (nh * (i + 0.5)) / 6, -nz + 0.4], [0, 0, -1], [1, 0, 0], nw * 0.42, nh * 0.11, vary(k.r, mix3(b.stuff('slate'), [0.2, 0.26, 0.4], 0.5), 0.15), { hard: 12, ao: 190 });
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) mark(k, [e * nw, ny + (nh * (i + 0.5)) / 5, -nz + 0.2], [-e, 0, 0], UP, nh * 0.13, 0.2, vary(k.r, times(cc, 0.75), 0.1), { ao: 170 }); mark(k, [0, ny + 0.005, -nz + 0.18], UP, [1, 0, 0], nw * 1.05, 0.2, times(cc, 1.05), { hard: 13 });
  for (let i = 0; i < 9; i++) { const a = PI * ((i + 0.5) / 9), q = nw + 0.09; mark(k, [cos(a) * q, ny + nh - nw + sin(a) * q, -nz - 0.03], [0, 0, -1], [cos(a), sin(a), 0], 0.12, 0.085, vary(k.r, times(c, 1.18), 0.1), { hard: 13 }); }
  // A small figure stands in it, worn smooth.
  const kind = abs(b.seed) % 3, fy = ny + 0.02, gold = b.stuff('bronze'); if (kind < 2) { lump(k, [0, fy + 0.16, -nz + 0.24], [0.11, 0.19, 0.09], gold, { n: 12 }); lump(k, [0, fy + 0.4, -nz + 0.24], [0.066, 0.075, 0.066], times(gold, 1.15), { n: 8 }); if (kind) for (let i = 0; i < 9; i++) { const a = PI * (i / 8); mark(k, [cos(a) * 0.17, fy + 0.38 + sin(a) * 0.17, -nz + 0.32], [0, 0, -1], [cos(a), sin(a), 0], 0.06, 0.014, times(gold, 1.3), { hard: 13 }); } } else for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; mark(k, [cos(a) * 0.17, fy + 0.3 + sin(a) * 0.17, -nz + 0.26], [0, 0, -1], [-sin(a), cos(a), 0], 0.055, 0.032, vary(k.r, gold, 0.12), { hard: 13 }); }
  for (const e of [-1, 1]) { const x = e * (hw * 0.74), z = -hd * 0.62; pole(k, [x, y0, z], [x, y1, z], 0.095, times(c, 1.12), 0.082); for (const y of [y0 + 0.05, y1 - 0.05]) block(k, [x, y - 0.06, z], 0.14, 0.12, 0.14, times(c, 1.1), { fine: 0.3, wild: 0.05 }); }
  beam(k, [-hw * 0.86, y1 + 0.07, -hd * 0.62], [hw * 0.86, y1 + 0.07, -hd * 0.62], 0.24, 0.16, times(c, 1.05), { long: 0.5 }); for (const e of [-1, 1]) beam(k, [e * hw * 0.78, y1 + 0.07, -hd * 0.62], [e * hw * 0.78, y1 + 0.07, hd * 0.75], 0.16, 0.15, c, { long: 0.5 });
  const what = roofOf(b, 'slate', 'tile', 'stone'); pitched(k, { y: y1 + 0.1, half: hw, long: hd * 0.98, rise: h - y1 - 0.18, kind: roofKind(what), colour: b.stuff(what), wood });
  const gf = flat([hw * 0.8, y1 + 0.14, -hd * 0.7], [-1, 0, 0], UP, hw * 1.6, h - y1 - 0.2); stones(k, gf, { h: 0.16, l: 0.3, c: cc, wild: 0.2, hole: (s, t) => t > (0.8 * hw - abs(s - 0.8 * hw)) * ((h - y1 - 0.18) / hw) }); mark(k, [0, y1 + 0.32, -hd * 0.74], [0, 0, -1], UP, 0.1, 0.1, gold, { hard: 13 });
  // What people leave.
  const sy = y0, gifts: Vec3 = [0, sy, -hd * 0.42]; for (const [x, z, q] of [[-0.42, 0, 0.09], [0.44, 0.05, 0.075]] as const) { const p = plus(gifts, [x * hw, 0, z]); lathe3(k, p, [[0.03, 0], [q, 0.05], [q * 1.1, 0.09]], b.stuff('clay')); for (let i = 0; i < 4; i++) lump(k, plus(p, [0.04 * cos(i * 2), 0.1, 0.04 * sin(i * 2)]), [0.03, 0.03, 0.03], i & 1 ? [0.8, 0.35, 0.2] : [0.86, 0.68, 0.24], { n: 5 }); }
  for (let i = 0; i < 9; i++) { const x = (k.r() - 0.5) * hw * 1.3, z = -hd * (0.66 + 0.2 * k.r()), y = y0 * 0.55; strand(b, [[x, y, z], [x + 0.05, y + 0.12, z - 0.03]], { r: 0.008, colour: [0.3, 0.4, 0.2], n: 1 }); lump(k, [x + 0.05, y + 0.14, z - 0.03], [0.04, 0.03, 0.04], [b.stuff('petal'), [0.9, 0.82, 0.5], [0.75, 0.75, 0.86]][i % 3] as unknown as Vec3, { n: 5 }); }
  for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * hw * 1.4; sheet(b, (u, v) => [x + (u - 0.5) * 0.07 + v * 0.02, y1 - 0.01 - v * (0.24 + 0.1 * (i % 2)), -hd * 0.62 - 0.13], { spacing: 0.045, hard: 13, colour: [b.stuff('cloth'), [0.86, 0.8, 0.68], [0.3, 0.45, 0.5]][i % 3] as unknown as Vec3, sway: (_u, v) => 70 * v }); }
  for (const [x, z, q] of [[-0.2, 0.08, 0.15], [0.19, 0.06, 0.11], [0.27, 0.16, 0.18]] as const) { const p: Vec3 = [x, fy, -nz + z]; rod(k, p, plus(p, UP, q), 0.022, [0.93, 0.88, 0.76], 1); if (lit) lights.push(() => { const t = plus(p, UP, q + 0.035); b.cloud.push(t, [0, 0, 0, 1], [0.009, 0.02, 0.009], [1, 0.85, 0.5], 1, { kind: KIND.CORE, hard: 8, glow: 255, sway: 6 }); glow(b, t, 0.34, FLAME, 40, 0.75); }); }
  if (lit) lights.push(() => { glow(b, [0, ny + nh * 0.45, -nz + 0.1], nw * 1.5, FLAME, 20, 0.5); });
  tufts(k, [0, 0, -hd], [hw, 0, 0.06], 10); shine(k, [0, ny, 0], lights);
};
/** Something small thrown on a wheel. */
function lathe3(k: Kit, at: Vec3, line: readonly (readonly [number, number])[], c: Vec3, glaze = 0): void {
  const f = lathe(line, at), n = f.w > 0.6 ? 7 : 5, m = max(1, round(f.h / 0.16));
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const t = ((j + 0.5) / m) * f.h, fit = f.fit!(t); put(k, f, ((i + (j & 1) * 0.5) / n) * f.w, t, (f.h / m) * 0.62, ((f.w * fit) / n) * 0.62, vary(k.r, c, 0.08), { up: 0, rise: true, hard: 13 }); }
  if (glaze) put(k, f, f.w * 0.56, f.h * 0.6, f.h * 0.16, f.w * 0.03, [1, 0.98, 0.9], { up: 0.006, rise: true, hard: 9, alpha: glaze });
  const e = line[line.length - 1]!; mark(k, plus(at, UP, e[1] - 0.006), UP, [1, 0, 0], e[0] * 0.9, e[0] * 0.9, times(c, 0.3), { hard: 13 });
}

// ── decks: their boards lie exactly where a walker's feet are ───────────────────────────

/** Boards laid across a deck, each its own width and colour, some sprung at one end. `at` is false where there are none. */
function decking(k: Kit, w: number, d: number, y: number, c: Vec3, at: (z: number) => boolean): void {
  // What holds you is drawn whole at any sharpness: the boards do not grow with the rest, or their strokes would pass over one another.
  const g = min(1.3, k.g), n = round(d / (0.27 * g)), bd = d / n;
  for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) / n - 0.5) * d; if (!at(z)) continue;
    const ragged = !at(z - bd * 1.6) || !at(z + bd * 1.6), l = w / 2 + 0.07 * k.r() - (ragged ? w * 0.45 * k.r() : 0), off = ragged ? (k.r() - 0.5) * w * 0.35 : 0.04 * (k.r() - 0.5), tone = vary(k.r, mix3(c, [0.62, 0.58, 0.52], 0.12 + 0.25 * k.r()), 0.13), yaw = ragged ? 0.12 * (k.r() - 0.5) : 0.012 * (k.r() - 0.5), run = unit([1, 0, yaw]), m = max(2, round((2 * l) / (0.8 * g)));
    for (let j = 0; j < m; j++) { const hl = (l / m) * 1.42, x = clamp(((j + 0.5) / m) * 2 * l - l, -l + hl * 0.9, l - hl * 0.9) + off, worn = 0.22 * clamp(1 - abs(x) / (w * 0.32)); mark(k, [x, y - 0.004 - 0.008 * k.r(), z + x * yaw], UP, run, hl, bd * 0.52, vary(k.r, mix3(tone, [0.78, 0.72, 0.62], worn), 0.05, 0.01), { hard: 14 }); }
    for (const e of [-1, 1]) { mark(k, [off + e * (l - bd * 0.4), y - 0.003, z + e * l * yaw], UP, run, bd * 0.56, bd * 0.5, times(tone, 1.04), { hard: 14 }); mark(k, [off + e * (l + 0.01), y - 0.05, z + e * l * yaw], [e, 0, 0], [0, 0, 1], bd * 0.5, 0.055, times(tone, 0.85), { hard: 14 }); if (k.g < 1.4) mark(k, [e * (w / 2 - 0.2), y + 0.008, z], UP, [0, 0, 1], 0.022, 0.022, IRON, { hard: 14 }); }
    // Under each board its own shade, broader than the board, so no water shows between one and the next.
    for (const e of [-1, 0, 1]) mark(k, [off + e * l * 0.6, y - 0.045, z + e * l * 0.6 * yaw], UP, run, l * 0.42, bd * 0.95, times(tone, 0.6), { hard: 14 }, [off, y, z]);
    // Faces of the boards, seen from the side they end at.
    if (ragged) for (const e of [-1, 1]) mark(k, [off, y - 0.05, z + e * bd * 0.5], [0, 0, e], [1, 0, 0], l * 0.9, 0.05, times(tone, 0.8), { hard: 13 });
  }
}
/** What a deck of h metres stands on: the ground may fall away under it, so its legs go down well past the foot. */
const DEEP = 2.6;
/** How wide a deck is drawn, m. The ground that holds is in squares of half a metre, so one can stand a little past the width it was given: the boards and the rails go out as far. */
const decked = (w: number): number => max(1.2, w) + 0.5;

/** How far in from the edge the long beams of a deck lie, m. Farther in, whoever looked along the boards would see their ends stand up through them. */
const SILL = 0.03;

const bridge: Painter = (b) => {
  const [w0, h, d] = b.size, w = decked(w0), broken = min(0.9, amount(b, 'broken', 'ruin')), style = styleOf(b), c = b.stuff(), gap = (d / 2) * broken, on = (z: number): boolean => abs(z) >= gap, wood = times(c, 0.78), k = kit(b, box(w, 0.2, d, [0, h - 0.24, 0]), (w * d) / 40, -DEEP), hw = w / 2;
  if (style === 'stone' || style === 'brick') {
    const ends = 0.6, span = d - ends * 2, arcs = max(1, round(span / 7)), sw = span / arcs, foot = -DEEP, R = sw / 2 - 0.35, rise = min(h - 0.45 - foot, R * 1.15) * 0.92, spring = h - 0.45 - rise, open: Hole = (z, y) => { for (let i = 0; i < arcs; i++) { const q = z - (-span / 2 + (i + 0.5) * sw); if (abs(q) < R && (y < spring || (q / R) ** 2 + ((y - spring) / rise) ** 2 < 1)) return true; } return false; };
    for (const i of [1, 3]) stones(k, side(i, hw, d / 2, foot, h - foot), { h: 0.26, l: 0.5, c, wild: 0.5, moss: 0.35, hole: (s, t) => { const z = i === 1 ? d / 2 - s : s - d / 2, y = t + foot; return open(z, y) || (broken > 0 && abs(z) < gap + 0.35 * sin(y * 5) - 0.12 * y); } });
    for (let i = 0; i < arcs; i++) { const z0 = -span / 2 + (i + 0.5) * sw, m = round((PI * (R + rise)) / 2 / (0.42 * k.g)); for (let j = 0; j < m; j++) { const a = PI * ((j + 0.5) / m), z = z0 + cos(a) * R, y = spring + sin(a) * rise, n = unit([0, -sin(a) / rise, -cos(a) / R]), hl = (PI * (R + rise)) / 4 / m; if (abs(z) < gap + 0.2) continue; for (let q = 0; q < 4; q++) mark(k, [((q + 0.5) / 4 - 0.5) * w, y, z], n, [1, 0, 0], w * 0.16, hl * 1.12, vary(k.r, times(c, 0.72), 0.12), { hard: 12 }); for (const e of [-1, 1]) mark(k, [e * (hw + 0.02), y - n[1] * 0.18, z - n[2] * 0.18], [e, 0, 0], n, 0.29, hl * 1.08, vary(k.r, times(c, 1.14), 0.12), { hard: 13 }); } }
    // Cobbles, worn pale down the middle, and a low wall along each side.
    stones(k, lid(hw - 0.24, d / 2, h - 0.012), { h: 0.24, l: 0.3, c: times(c, 1.02), wild: 0.7, hole: (_s, t) => !on(t - d / 2) });
    const n = round(d / (0.72 * k.g)); for (let i = 0; i < n; i++) { const z = ((i + 0.5) / n - 0.5) * d; if (!on(z) || (broken > 0 && abs(z) < gap + 0.9 && k.r() < 0.6)) continue; for (const e of [-1, 1]) { const x = e * (hw - 0.13); beam(k, [x, h + 0.22, z - (d / n) * 0.5], [x, h + 0.22, z + (d / n) * 0.5], 0.22, 0.44, vary(k.r, c, 0.08), { long: 2, ends: !on(z - d / n) || !on(z + d / n) || i === 0 || i === n - 1 }); beam(k, [x, h + 0.5, z - (d / n) * 0.48], [x, h + 0.5, z + (d / n) * 0.48], 0.3, 0.13, vary(k.r, times(c, 1.14), 0.08), { long: 2, ends: false }); } }
    if (broken) for (const e of [-1, 1]) for (let i = 0; i < 8; i++) lump(k, [(k.r() - 0.5) * w, h - 0.2 - 0.4 * k.r(), e * (gap + 0.15 * k.r())], [0.25, 0.17, 0.2], times(c, 0.9), { n: 7 });
    return;
  }
  decking(k, w, d, h, c, on);
  const bays = max(2, round(d / 3.4)), low = -DEEP;
  for (const e of [-1, 1]) for (const [a, z] of broken ? [[-d / 2, -gap - 0.1], [gap + 0.1, d / 2]] as const : [[-d / 2, d / 2]] as const) if (z - a > 0.4) beam(k, [e * (hw - SILL), h - 0.2, a], [e * (hw - SILL), h - 0.2, z], 0.13, 0.24, wood, { long: 0.7 / k.g });
  for (let i = 0; i <= bays; i++) {
    const z = (i / bays - 0.5) * (d - 0.5), gone = !on(z), lean = broken ? 0.1 * (k.r() - 0.5) : 0; if (gone && k.r() < 0.35) continue;
    const top = gone ? h - 0.5 - 1.1 * k.r() : h - 0.1;
    for (const e of [-1, 1]) { pole(k, [e * (hw + 0.12), low, z], [e * (hw - 0.1) + lean, top, z + lean], 0.13, wood, 0.11); if (!gone) { beam(k, [e * (hw + 0.05), h - 0.4, z], [e * (hw + 0.05), h + 1.02, z], 0.1, 0.12, c); lashing(k, [e * (hw + 0.02), h - 0.26, z], 0.13, 4); } }
    if (!gone) { beam(k, [-hw - 0.15, h - 0.42, z], [hw + 0.15, h - 0.42, z], 0.18, 0.2, wood, { long: 1 }); if (h > 0.9 && (i > 0 && i < bays)) for (const e of [-1, 1]) beam(k, [e * hw, h - 0.6, z + 0.1 * e], [-e * hw, max(low, h - 0.6 - w * 0.75), z + 0.1 * e], 0.07, 0.13, wood, { long: 1 }); }
  }
  // Two lines of rope for a rail, and a third where hands have been.
  for (let i = 0; i < bays; i++) { const a = (i / bays - 0.5) * (d - 0.5), z = ((i + 1) / bays - 0.5) * (d - 0.5); for (const e of [-1, 1]) { const x = e * (hw + 0.05); if (on(a) && on(z) && !(a < 0 && z > 0 && broken)) { beam(k, [x, h + 0.98, a], [x, h + 0.98, z], 0.1, 0.06, times(c, 1.12), { long: 1 }); hung(k, [x, h + 0.62, a], [x, h + 0.62, z], 0.1, 0.022, ROPE); } else if (on(a) !== on(z)) { const s = on(a) ? a : z, q = on(a) ? 1 : -1; hung(k, [x, h + 0.9, s], [x + 0.1 * e, h - 1.1, s + q * 0.5], 0.1, 0.022, ROPE); } } }
  if (broken) for (const e of [-1, 1]) for (let i = 0; i < 2; i++) { const x = (k.r() - 0.5) * w * 0.7; beam(k, [x, h - 0.05, e * (gap + 0.25)], [x + 0.2, h - 0.8 - 0.5 * k.r(), e * max(0, gap - 0.35 - 0.3 * k.r())], 0.24, 0.05, c, { up: [0, 0, 1] }); }
};

const pier: Painter = (b) => {
  const [w0, h, d] = b.size, w = decked(w0), c = b.stuff(), broken = min(0.9, amount(b, 'broken', 'ruin')), gap = (d / 2) * broken, on = (z: number): boolean => !broken || abs(z) >= gap, k = kit(b, box(w, 0.2, d, [0, h - 0.24, 0]), (w * d) / 34, -DEEP), hw = w / 2, wet = mix3(c, [0.2, 0.2, 0.16], 0.45);
  decking(k, w, d, h, c, on);
  const bays = max(2, round(d / 2.8));
  for (const e of [-1, 1]) for (const [a, z] of broken ? [[-d / 2, -gap], [gap, d / 2]] as const : [[-d / 2, d / 2]] as const) if (z - a > 0.4) beam(k, [e * (hw - SILL), h - 0.19, a], [e * (hw - SILL), h - 0.19, z], 0.13, 0.22, times(c, 0.75), { long: 0.7 / k.g });
  for (let i = 0; i <= bays; i++) {
    const z = (i / bays - 0.5) * (d - 0.4), tall = (i + abs(b.seed)) % 2 === 0; if (!on(z) && k.r() < 0.4) continue;
    for (const e of [-1, 1]) {
      const x = e * (hw + 0.06), top = on(z) ? h + (tall ? 0.85 : 0.22) : h - 0.6; pole(k, [x + e * 0.1, -DEEP - 0.4, z], [x, h - 0.7, z], 0.145, wet, 0.135); pole(k, [x, h - 0.8, z], [x, top, z], 0.135, c, 0.12);
      if (on(z) && tall) { lashing(k, [x, h + 0.5, z], 0.135, 4); if (i + 2 <= bays && on(((i + 2) / bays - 0.5) * d)) hung(k, [x, h + 0.62, z], [x, h + 0.62, ((i + 2) / bays - 0.5) * (d - 0.4)], 0.34, 0.03, ROPE); }
      for (let j = 0; j < 7 / k.g; j++) { const a = k.r() * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus([x + e * 0.05, h - 0.95 - 0.7 * k.r(), z], n, 0.15), n, DOWN, 0.1, 0.045, j % 3 ? [0.24, 0.32, 0.17] : [0.72, 0.7, 0.64], { hard: 9 }); }
    }
    if (on(z)) beam(k, [-hw - 0.1, h - 0.42, z], [hw + 0.1, h - 0.42, z], 0.16, 0.18, times(c, 0.72), { long: 1 });
  }
  // The sea end: a ladder down, a coil of line, a crate that has been there a while.
  const z = -d / 2; for (const e of [-1, 1]) beam(k, [e * 0.24, h + 0.35, z - 0.07], [e * 0.24, h - 2.2, z - 0.07], 0.06, 0.07, c); for (let i = 0; i < 7; i++) rod(k, [-0.24, h + 0.1 - i * 0.32, z - 0.08], [0.24, h + 0.1 - i * 0.32, z - 0.08], 0.024, times(c, 1.1), 1);
  const s = b.seed & 1 ? 1 : -1, coil: Vec3 = [s * (hw - 0.38), h, z + 0.75]; for (let q = 0; q < 3; q++) for (let j = 0; j < 9; j++) { const a = (j / 9) * TAU + q, n: Vec3 = [cos(a), 0, sin(a)]; k.b.cloud.push(plus(plus(coil, n, 0.21 - q * 0.02), UP, 0.03 + q * 0.05), facing(UP, [-sin(a), 0.05, cos(a)]), [0.055, 0.02, 0.02], vary(k.r, ROPE, 0.14), 1, { kind: KIND.CORE, hard: 13, ao: 180 + q * 30, sun: 13 }); }
  const at: Vec3 = [-s * (hw - 0.36), h, z + 1.5]; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const n = OUT[i]!, u: Vec3 = [n[2], 0, -n[0]]; slat(k, plus(plus(at, n, 0.24), UP, 0.08 + j * 0.15), n, u, 0.5, 0.14, times(c, 1.05)); } for (let j = 0; j < 3; j++) slat(k, plus(at, [(j - 1) * 0.16, 0.47, 0]), UP, [0, 0, 1], 0.5, 0.155, times(c, 1.15));
};

const stair: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), style = styleOf(b), k = kit(b, (x, y, z) => max(abs(x) - w / 2, abs(z) - d / 2, (y - h * clamp((d / 2 - 0.25 - z) / (d - 0.5)) + 0.34) * 0.8, -y), (w * d + h * d) / 56), hw = w / 2, run = d - 0.5, n = max(2, round(h / 0.19)), tr = run / n, ruin = amount(b, 'broken', 'ruin'), wooden = style === 'timber', ramp = (z: number): number => h * clamp((d / 2 - 0.25 - z) / run);
  // Each tread lies at the height the slope has halfway across it.
  const steps = [...Array(n).keys()].map((i) => ({ z: d / 2 - 0.25 - (i + 0.5) * tr, y: (h * (i + 0.5)) / n })); steps.push({ z: -d / 2 + 0.12, y: h });
  steps.forEach(({ z, y }, i) => {
    const last = i === n, deep = last ? 0.3 : tr, rise = h / n, m = max(3, round(w / ((wooden ? 0.9 : 0.62) * k.g))), chip = ruin && k.r() < ruin * 0.5;
    for (let j = 0; j < m; j++) {
      const x = ((j + 0.5 + (i & 1 ? 0.2 : -0.2) * (j > 0 && j < m - 1 ? 1 : 0)) / m - 0.5) * w, mid = clamp(1 - abs(x) / (w * 0.36)), dip = wooden ? 0.004 : 0.022 * mid, tone = vary(k.r, mix3(c, [0.8, 0.76, 0.68], (wooden ? 0.15 : 0.3) * mid), 0.09); if (chip && k.r() < 0.45) continue;
      mark(k, [x, y - dip, z], [0, 1, 0.02], [1, 0, 0], (w / m) * 0.58, deep * 0.6, times(tone, 1.08), { hard: 14 }); mark(k, [x, y - dip + 0.006, z + deep * 0.42], unit([0, 1, 0.5]), [1, 0, 0], (w / m) * 0.55, 0.035, mix3(tone, [1, 0.96, 0.86], 0.28), { hard: 12 });
      if (!wooden || j % 2) mark(k, [x + 0.1, y - rise * 0.52 - dip, z + deep / 2 + (wooden ? -0.05 : 0)], [0, 0, 1], [1, 0, 0], (w / m) * 0.58, rise * 0.55, times(tone, wooden ? 0.5 : 0.76), { hard: 13 });
    }
    if (!wooden && k.r() < 0.4) mark(k, [(k.r() < 0.5 ? -1 : 1) * hw * 0.85, y + 0.004, z - deep * 0.3], UP, [1, 0, 0.2], 0.13, 0.06, times(MOSS, 0.9), { hard: 8 });
  });
  const cut = (s: number, t: number, i: number): boolean => t > ramp(i === 1 ? d / 2 - s : s - d / 2) + 0.04;
  if (wooden) {
    for (const e of [-1, 1]) { beam(k, [e * (hw - 0.02), -0.12, d / 2 - 0.2], [e * (hw - 0.02), h - 0.12, -d / 2 + 0.22], 0.09, 0.3, times(c, 0.85), { long: 1 }); const m = max(2, round(d / 2.4)); let was: Vec3 | null = null; for (let i = 0; i <= m; i++) { const z = d / 2 - 0.3 - (i / m) * (d - 0.5), y = ramp(z); pole(k, [e * (hw - 0.02), -0.6, z], [e * (hw - 0.02), y - 0.1, z], 0.085, times(c, 0.75)); beam(k, [e * hw, y - 0.1, z], [e * hw, y + 0.95, z], 0.08, 0.09, c); const t: Vec3 = [e * hw, y + 0.92, z]; if (was) { beam(k, was, t, 0.09, 0.06, times(c, 1.15), { long: 1 }); beam(k, plus(was, DOWN, 0.42), plus(t, DOWN, 0.42), 0.05, 0.05, c, { long: 1 }); } was = t; } }
  } else {
    for (const i of [1, 3]) stones(k, side(i, hw, d / 2, -0.3, h + 0.3), { h: 0.27, l: 0.52, c: times(c, 0.95), wild: 0.6, moss: 0.4, hole: (s, t) => cut(s, t - 0.3, i) });
    stones(k, side(2, hw, d / 2, -0.3, 0.3), { h: 0.3, l: 0.5, c }); stones(k, side(0, hw, d / 2, -0.3, h + 0.26), { h: 0.3, l: 0.52, c, wild: 0.6, moss: 0.3 });
    // A kerb up each side.
    const q = round(d / (0.66 * k.g)); for (let i = 0; i < q; i++) { if (ruin && k.r() < ruin * 0.7) continue; const z0 = d / 2 - (i / q) * d, z1 = d / 2 - ((i + 1) / q) * d; for (const e of [-1, 1]) beam(k, [e * (hw - 0.02), ramp(z0) + 0.1, z0 - 0.02], [e * (hw - 0.02), ramp(z1) + 0.1, z1 + 0.02], 0.2, 0.3, vary(k.r, times(c, 1.06), 0.1), { long: 2, ends: i === 0 || i === q - 1 }); }
    for (const e of [-1, 1]) for (const [z, y] of [[d / 2 - 0.12, 0], [-d / 2 + 0.12, h]] as const) { block(k, [e * (hw - 0.02), y - 0.1, z], 0.17, 0.75, 0.17, times(c, 1.05), { fine: 0.3 }); lump(k, [e * (hw - 0.02), y + 0.76, z], [0.15, 0.13, 0.15], times(c, 1.1), { n: 9 }); }
  }
  if (ruin) rubble(b, [0, 0, d / 2 - 0.3], hw, round((20 * ruin) / k.g), 0.3, c);
};

// ── rings, cloth, trade ─────────────────────────────────────────────────────────────────

const ruin: Painter = (b) => {
  const [w, h] = b.size, R = w / 2, thick = 0.75, r = R - thick, c = b.stuff(), seed = b.seed % 37, gap = max(1.05, w / 8 + 0.05), arc = asin1(gap / R);
  // How much is still standing, by which way you look: high at the back and to one side.
  const H = (a: number): number => { const q = abs(turnOf(a)); if (q < arc) return 0; return h * clamp(0.12 + 0.62 * fbm3(cos(a) * 1.9 + seed, sin(a) * 1.9, 3, 3) + 0.46 * clamp(cos(a + 1.2 + seed) * 0.5 + 0.5) - (q < arc + 0.35 ? 0.1 : 0), 0.14, 1); };
  const turnOf = (a: number): number => { let q = a + PI / 2; while (q > PI) q -= TAU; while (q < -PI) q += TAU; return q; };
  const k = kit(b, (x, y, z) => { const q = hypot(x, z), a = Math.atan2(z, x); return max(q - R, r - q, (y - H(a)) * 0.5); }, (w * h) / 38), out = lathe([[R, -0.15], [R - 0.05, h]]), inn = lathe([[r, -0.15], [r + 0.02, h]], [0, 0, 0], true), wins = [0.9, -1.5, 2.4].map((q) => ({ a: -PI / 2 + q + 0.2 * noise3(seed, q, 1), y: h * 0.24, w: 0.7, h: h * 0.42 })).filter((q) => H(q.a) > q.y + q.h + 0.35);
  const blocked = (a: number, y: number, rad: number): boolean => y > H(a) || wins.some((q) => { let e = a - q.a; while (e > PI) e -= TAU; while (e < -PI) e += TAU; return arched(0, q.y, q.w, q.h)(e * rad, y); });
  const oa = (s: number): number => -PI / 2 - (s / out.w - 0.5) * TAU, ia = (s: number): number => -PI / 2 + (s / inn.w - 0.5) * TAU;
  stones(k, out, { h: 0.28, l: 0.5, c, wild: 0.7, moss: 0.55, hole: (s, t) => blocked(oa(s), t - 0.15, R) }); stones(k, inn, { h: 0.29, l: 0.52, c: times(c, 0.95), wild: 0.7, moss: 0.4, hole: (s, t) => blocked(ia(s), t - 0.15, r) });
  const m = round((TAU * R) / (0.5 * k.g)); for (let i = 0; i < m; i++) { const a = ((i + 0.5) / m) * TAU, y = H(a), n: Vec3 = [cos(a), 0, sin(a)]; if (y < 0.1) continue; for (const q of [R - 0.17, r + 0.17]) lump(k, plus([0, y - 0.05, 0], n, q), [0.24 * k.g, 0.15, 0.25 * k.g], times(c, 1.04), { n: 8, turn: a, rough: 0.3 }); }
  for (const q of wins) for (let i = 0; i < 9; i++) { const n: Vec3 = [cos(q.a), 0, sin(q.a)], u: Vec3 = [-n[2], 0, n[0]], top = q.y + q.h - q.w / 2, a = PI * ((i + 0.5) / 9), p = (rad: number, s: number, y: number): Vec3 => plus(plus([0, y, 0], n, rad), u, s); for (const [rad, e] of [[R + 0.02, 1], [r - 0.02, -1]] as const) mark(k, p(rad, cos(a) * (q.w / 2 + 0.12), top + sin(a) * (q.w / 2 + 0.12)), times(n, e), plus(times(u, cos(a)), UP, sin(a)), 0.17, 0.1, vary(k.r, times(c, 1.15), 0.12), { hard: 13 }); for (const e of [-1, 1]) if (i < 4) mark(k, p((R + r) / 2, (e * q.w) / 2, q.y + ((i + 0.5) / 4) * (top - q.y)), times(u, -e), n, 0.4, 0.17, vary(k.r, times(c, 0.8), 0.1)); mark(k, p((R + r) / 2, cos(a) * (q.w / 2), top + sin(a) * (q.w / 2)), plus(times(u, -cos(a)), UP, -sin(a)), n, 0.4, 0.1, vary(k.r, times(c, 0.7), 0.1)); if (i === 0) mark(k, p((R + r) / 2, 0, q.y), UP, u, q.w * 0.55, 0.38, times(c, 1.1)); }
  // The two ends of the wall where the way in is.
  for (const e of [-1, 1]) { const a = -PI / 2 + e * (arc + 0.03), n: Vec3 = [cos(a), 0, sin(a)], y = H(a + e * 0.05); stones(k, flat(plus([0, -0.15, 0], n, e > 0 ? r : R), times(n, e), UP, thick, y + 0.1), { h: 0.28, l: 0.42, c: times(c, 1.04), wild: 0.4, moss: 0.3 }); }
  const seedy = k.r; for (let i = 0; i < 6; i++) { const a = -PI / 2 + arc + 0.3 + seedy() * (TAU - 2 * arc - 0.6), q = i % 2 ? R + 0.15 : r - 0.35; rubble(b, [cos(a) * q, 0, sin(a) * q], 0.7, round(9 / k.g) + 2, 0.4, c, i); }
  // A column that came down across the floor, close under the wall.
  const a = PI / 2 + (b.seed & 1 ? 0.7 : -0.7), at: Vec3 = [cos(a) * (r - 0.75), 0.26, sin(a) * (r - 0.75)], along2: Vec3 = [-sin(a), 0, cos(a)]; for (let i = 0; i < 3; i++) { const p = plus(at, along2, (i - 1) * 0.86 + 0.1 * i); pole(k, plus(p, along2, -0.36), plus(plus(p, along2, 0.36), [0.05 * i, 0.03 * i, 0]), 0.27, times(c, 1.12)); }
  tufts(k, [0, 0, 0], [r * 0.65, 0, r * 0.65], 46, 0.3); for (let i = 0; i < 16; i++) { const q = -PI / 2 + arc + (i / 16) * (TAU - 2 * arc); tufts(k, [cos(q) * (R + 0.08), 0, sin(q) * (R + 0.08)], [0.3, 0, 0.3], 5, 0.3); }
  ivy(k, out, (0.5 + 0.18 * (b.seed & 1 ? 1 : -1)) * out.w, 0, 3.4, h * 0.85, 420);
};
const asin1 = (v: number): number => Math.asin(clamp(v, -1, 1));

const tent: Painter = (b) => {
  const [w, h] = b.size, R = w / 2 - 0.12, c = b.stuff(), pale = mix3(c, [0.9, 0.85, 0.72], 0.8), k = kit(b, cone(R, h * 0.94), (w * h) / 9.5), lit = isLit(b), n = 10, two = b.seed % 3 !== 0, wood = b.stuff('timber'), torn = amount(b, 'ruin', 'broken');
  // Cloth sags between the poles and is let down in scallops from the shoulder.
  const at = (u: number, v: number): Vec3 => { const a = -PI / 2 + u * TAU, bay = abs(((u * n) % 1) - 0.5) * 2, r = R * (v < 0.72 ? 0.05 + (0.93 * (v / 0.72)) ** 1.18 : 0.98 + 0.05 * ((v - 0.72) / 0.28)) * (1 - 0.05 * (1 - bay) * sin(min(1, v / 0.8) * PI)); return [r * cos(a), v < 0.72 ? h * (0.95 - 0.62 * (v / 0.72)) - 0.05 * (1 - bay) * v : h * 0.33 * (1 - (v - 0.72) / 0.28) + 0.02, r * sin(a)]; };
  const open = 0.075, wide = (TAU * R) / (0.13 * k.g), nv = round((h * 1.35) / (0.17 * k.g));
  for (let j = 0; j < nv; j++) for (let i = 0, v = (j + 0.5) / nv, fit = v < 0.72 ? 0.08 + 0.92 * (v / 0.72) : 1, nu = max(12, round(wide * fit)); i < nu; i++) {
    const u = (i + 0.5 + 0.3 * (k.r() - 0.5)) / nu, front = u < 0.5 ? u : u - 1; if (v > 0.42 && abs(front) < open * min(1, (v - 0.42) * 2.4)) continue; if (torn && noise3(u * 9, v * 5, b.seed % 11) < torn * 0.5) continue;
    const p = at(u, v), p1 = at(u + 0.01, v), p2 = at(u, v + 0.02), du = unit(plus(p1, p, -1)), dv = unit(plus(p2, p, -1)), nn = unit(cross(du, dv)), stripe = two && floor(u * n) % 2 === 0, seam = abs(((u * n) % 1) - 0.5) > 0.44, tone = times(stripe ? pale : c, (seam ? 0.78 : 1) * (0.93 + 0.12 * noise3(u * 40, v * 9, 1)));
    mark(k, p, nn, dv, (h * 1.35) / nv * 0.72, ((TAU * R * fit) / nu) * 0.64, vary(k.r, mix3(tone, [0.4, 0.33, 0.26], clamp((v - 0.86) * 4) * 0.4), 0.05), { hard: 12, sway: v > 0.72 ? 8 : 4 });
  }
  // A scalloped fringe hangs where roof meets wall.
  for (let i = 0; i < n * 5; i++) { const u = (i + 0.5) / (n * 5), a = -PI / 2 + u * TAU, o: Vec3 = [cos(a), 0.1, sin(a)], p = at(u, 0.72); if (min(u, 1 - u) < open) continue; mark(k, plus(plus(p, o, 0.06), UP, -0.07 * (i % 5 === 2 ? 1.2 : 1)), o, DOWN, 0.13, ((TAU * R) / (n * 5)) * 0.56, vary(k.r, floor(u * n) % 2 ? pale : times(c, 0.9), 0.07), { hard: 13, sway: 14 }); }
  for (let i = 0; i < 4; i++) for (const e of [-1, 0, 1]) mark(k, [e * R * 0.16, h * (0.06 + 0.12 * i), -R * (0.72 - 0.13 * i)], [0, 0, -1], [1, 0, 0], R * 0.14, h * 0.08, lit ? [0.42, 0.24, 0.15] : [0.17, 0.13, 0.13], { ao: 160, sun: 0, glow: lit ? 60 : 0 });
  // The door cloth is tied back.
  for (const e of [-1, 1]) sheet(b, (u, v) => { const x = e * R * (0.05 + 0.3 * max(0, v) ** 0.8 + 0.12 * u * (1 - 0.5 * v)); return [x, h * 0.55 * (1 - v) + 0.04, -R * (0.6 + 0.4 * v) - 0.05 - 0.04 * sin(u * 9)]; }, { spacing: 0.085, colour: (u) => times(e > 0 ? c : pale, 0.85 + 0.2 * abs(sin(u * 8))), hard: 13 });
  rod(k, [0, 0, 0], [0, h * 1.03, 0], 0.045, wood); lump(k, [0, h * 1.04, 0], [0.06, 0.07, 0.06], b.stuff('bronze'), { n: 6 }); sheet(b, (u, v) => [0.03 + u * 0.55, h * 1.0 - v * 0.2 * (1 - u) - u * 0.08, 0.05 * sin(u * 8)], { spacing: 0.08, colour: c, sway: (u) => u * 60 });
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; if (min(u, 1 - u) < 0.08) continue; const p = at(u, 0.72), a = -PI / 2 + u * TAU, q: Vec3 = [cos(a) * (w / 2 + 0.3), 0.05, sin(a) * (w / 2 + 0.3)]; hung(k, plus(p, UP, 0.02), q, 0.03, 0.013, ROPE); rod(k, plus(q, [cos(a) * 0.04, 0.12, sin(a) * 0.04]), plus(q, [-cos(a) * 0.03, -0.1, -sin(a) * 0.03]), 0.025, wood, 1); }
  if (lit) shine(k, [0, 0.6, 0], [() => { const p: Vec3 = [0.12, h * 0.36, -R * 0.35]; b.cloud.push(p, [0, 0, 0, 1], [0.04, 0.06, 0.04], [1, 0.82, 0.5], 1, { kind: KIND.CORE, hard: 10, glow: 255 }); glow(b, p, 0.95, FLAME, 40, 0.65); }]);
};

const stall: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), cloth = b.stuff('cloth'), pale: Vec3 = [0.9, 0.85, 0.73], k = kit(b, union(box(w * 0.92, 0.85, d * 0.5, [0, 0, -d * 0.16]), slabs(w, 0.05, d, h - 0.3, 0.06)), (w * h) / 6.8, 0, 0.4), hw = w / 2 - 0.1, hd = d / 2 - 0.1, r = k.r;
  for (const x of [-hw, hw]) { beam(k, [x, 0, -hd], [x, h * 0.8, -hd], 0.08, 0.08, c); beam(k, [x, 0, hd], [x, h * 0.95, hd], 0.08, 0.08, c); beam(k, [x, h * 0.8, -hd], [x, h * 0.95, hd], 0.06, 0.07, c); beam(k, [x, h * 0.55, hd], [x, h * 0.9, hd - 0.5], 0.05, 0.05, c); }
  // The awning, striped, dipping between its rails, with a scalloped edge.
  const n = 7, at = (u: number, v: number): Vec3 => [(u - 0.5) * w * 1.04, h * (0.98 - 0.17 * v) - 0.07 * sin(v * PI), (0.5 - v) * d * 1.08]; sheet(b, at, { spacing: 0.13, colour: (u) => (floor(u * n) % 2 ? pale : cloth), sway: 7, hard: 12 });
  for (let i = 0; i < n * 3; i++) { const u = (i + 0.5) / (n * 3), p = at(u, 1); for (const e of [-1, 1]) mark(k, plus(p, [0, -0.09, -0.01 + e * 0.004]), [0, 0, e], DOWN, 0.13, (w / n) * 0.19, vary(r, floor(u * n) % 2 ? pale : cloth, 0.06), { hard: 13, sway: 20 }); }
  // Counter: a boarded front and a sloping top in trays.
  const f = side(0, hw * 0.96, hd * 0.92, 0.06, 0.76); boards(k, f, { w: 0.17, c, along: true, nails: true }); for (const i of [1, 3]) boards(k, side(i, hw * 0.96, hd * 0.46, 0.06, 0.76, [0, 0, -hd * 0.46]), { w: 0.17, c: times(c, 0.95), along: true });
  boards(k, flat([hw, 0.84, -hd * 1.02], [-1, 0, 0], [0, 0.18, 0.98], hw * 2, hd * 1.05), { w: 0.16, c: times(c, 1.12), along: true }); beam(k, [-hw - 0.02, 0.84, -hd * 1.02], [hw + 0.02, 0.84, -hd * 1.02], 0.07, 0.08, times(c, 1.1));
  const goods: readonly Vec3[] = [[0.78, 0.26, 0.18], [0.86, 0.62, 0.2], [0.5, 0.58, 0.24], [0.58, 0.3, 0.46], [0.85, 0.75, 0.52], [0.36, 0.42, 0.5]], bins = 5, start = abs(b.seed) % 6;
  for (let i = 0; i < bins; i++) { const x = ((i + 0.5) / bins - 0.5) * hw * 1.88, col = goods[(start + i * (1 + (b.seed & 1))) % 6]!, kind = (i + start) % 3, bw = hw / bins * 0.82; for (const e of [-1, 1]) beam(k, [x + e * bw, 0.87, -hd * 0.94], [x + e * bw, 1.0, -hd * 0.2], 0.022, 0.09, times(c, 0.9), { long: 2, ends: false }); for (let a = 0; a < 3; a++) for (let z = 0; z < 4; z++) { const p: Vec3 = [x + (a - 1) * bw * 0.6 + 0.02 * r(), 0.91 + z * 0.032 + 0.015 * r(), -hd * (0.88 - z * 0.19)]; if (kind === 0) lump(k, p, [0.062, 0.058, 0.062], col, { n: 6, by: 0.2 }); else if (kind === 1) lump(k, p, [0.05, 0.045, 0.095], col, { n: 6, by: 0.2 }); else if ((a + z) % 2 === 0) lathe3(k, plus(p, DOWN, 0.04), [[0.045, 0], [0.065, 0.08], [0.03, 0.15], [0.038, 0.17]], col, 0.8); } }
  // Behind: a rail with things hanging, a sack, a crate, a scale.
  rod(k, [-hw, h * 0.78, hd * 0.6], [hw, h * 0.78, hd * 0.6], 0.02, c); for (let i = 0; i < 6; i++) { const x = ((i + 0.5) / 6 - 0.5) * hw * 1.8, q = goods[(i + start) % 6]!; if (i % 2) sheet(b, (u, v) => [x + (u - 0.5) * 0.24, h * 0.78 - v * 0.5, hd * 0.6 + 0.02 * sin(u * 9)], { spacing: 0.055, hard: 13, colour: (u) => times(q, abs(u - 0.5) > 0.36 ? 1.3 : 0.95), sway: (_u, v) => v * 26 }); else for (let j = 0; j < 4; j++) lump(k, [x + 0.03 * (j % 2), h * 0.78 - 0.1 - j * 0.075, hd * 0.6], [0.04, 0.045, 0.04], times(goods[4]!, 1.02), { n: 5 }); }
  lump(k, [hw * 0.5, 0.26, hd * 0.55], [0.23, 0.3, 0.21], b.stuff('hide'), { n: 14 }); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const q = OUT[i]!, p: Vec3 = [-hw * 0.5, 0.1 + j * 0.17, hd * 0.6]; slat(k, plus(p, q, 0.22), q, [q[2], 0, -q[0]], 0.46, 0.15, times(c, 1.05)); }
  const sc: Vec3 = [hw * 0.72, 1.0, -hd * 0.25], br = b.stuff('bronze'); rod(k, sc, plus(sc, UP, 0.36), 0.016, br, 1); rod(k, plus(sc, [-0.17, 0.33, 0]), plus(sc, [0.17, 0.36, 0]), 0.012, br, 1); for (const e of [-1, 1]) { mark(k, plus(sc, [e * 0.17, 0.14 + e * 0.015, 0]), UP, [1, 0, 0], 0.075, 0.075, times(br, 1.2), { kind: KIND.CORE, hard: 12 }); rod(k, plus(sc, [e * 0.17, 0.34 + e * 0.015, 0]), plus(sc, [e * 0.17, 0.15 + e * 0.015, 0]), 0.004, IRON, 1); }
};

// ── lamps, bells, ovens, furniture ──────────────────────────────────────────────────────

/** Where a lamp's light hangs, metres, and how big it is. On a tall post it is slung low on an arm, where a hand can reach it and whoever lights it can see it. */
export const lanternOf = (w: number, h: number): { readonly x: number; readonly y: number; readonly r: number; readonly th: number; readonly top: number } => (h > 4.4 ? { x: 0.62, y: 2.2, r: 0.27, th: 0.3, top: 3.2 } : { x: 0, y: h * 0.77, r: min(0.17, w * 0.42), th: h * 0.075, top: h });
/** The colour a lamp burns: a lamp of a strong colour has glass of that colour. */
export const lampGlass = (c: Vec3): Vec3 | null => { const top = max(...c), low = min(...c); return top > 0.35 && (top - low) / top > 0.55 ? [c[0] / top, c[1] / top, c[2] / top] : null; };
const lamp: Painter = (b) => {
  const [w, h] = b.size, { x: X, y, r, th, top } = lanternOf(w, h), tall = X > 0, own = lampGlass(b.stuff()), c = times(own && tall ? mix3(b.stuff(), b.stuff('iron'), 0.25) : b.stuff(), 0.8), hi = mix3(c, [0.8, 0.8, 0.82], 0.3), k = kit(b, cylinder(0.05, h * 0.7), 1, 0, 0.2), stone = b.stuff('stone'), ruin = amount(b, 'broken', 'ruin');
  block(k, [0, -0.08, 0], w * 0.5, 0.2, w * 0.5, stone, { fine: 0.26, wild: 0.15 });
  lathe3(k, [0, 0.12, 0], [[w * 0.36, 0], [w * 0.3, 0.1], [w * 0.16, 0.2], [w * 0.19, 0.27], [w * 0.13, 0.34]], c);
  pole(k, [0, 0.4, 0], [0, tall ? h - 0.1 : y - 0.1, 0], tall ? 0.075 : 0.045, c, tall ? 0.04 : 0.034); for (const t of tall ? [0.12, 0.24, 0.46, 0.7] : [0.3, 0.62]) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus([0, h * t, 0], n, 0.055), n, [-sin(a), 0, cos(a)], 0.045, 0.028, hi, { hard: 13 }); }
  if (tall) { // An arm and its brace, a line up to the masthead to run it up by, and white bands for whoever steers by it.
    beam(k, [-0.12, top + 0.2, 0], [X + 0.12, top + 0.2, 0], 0.07, 0.07, c); beam(k, [0.04, top - 0.35, 0], [X - 0.12, top + 0.17, 0], 0.045, 0.05, c); rod(k, [X, top + 0.18, 0], [X, top, 0], 0.012, IRON, 1);
    beam(k, [-0.34, h - 0.35, 0], [0.34, h - 0.35, 0], 0.055, 0.055, hi); rod(k, [0.3, h - 0.38, 0], [X, top + 0.24, 0], 0.008, ROPE, 5); lump(k, [0, h, 0], [0.09, 0.1, 0.09], b.stuff('bronze'), { n: 7 });
    for (const t of [0.42, 0.6, 0.78]) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus([0, h * t, 0], n, 0.07), n, UP, 0.2, 0.045, [0.9, 0.88, 0.82], { hard: 12 }); }
  } else // Two scrolls carry the lantern.
  for (const e of [-1, 1]) strand(b, [0, 1, 2, 3, 4, 5, 6, 7].map((i): Vec3 => { const t = i / 7, a = t * 4.6; return [e * (0.02 + 0.15 * sin(a * 0.5) * (1 - 0.35 * t)), y - 0.42 + 0.34 * t + 0.03 * sin(a), 0]; }), { r: 0.014, colour: hi, n: 12 });
  const at = (a: number, t: number, q = 1): Vec3 => { const rr = r * (0.7 + 0.3 * t) * q; return [X + cos(a) * rr, y + th * 2 * t - 0.02, sin(a) * rr]; };
  mark(k, [X, y - 0.03, 0], UP, [1, 0, 0], r, r, hi, { kind: KIND.CORE, hard: 13 }); for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TAU, z = ((i + 1.5) / 6) * TAU; rod(k, at(a, 0), at(a, 1), 0.012, c, 2); rod(k, at(a, 1), at(z, 1), 0.013, c, 1); rod(k, at(a, 0), at(z, 0), 0.013, c, 1); }
  tilesCone(k, [X, y + th * 2 - 0.02, 0], r * 1.35, top - y - th * 2 - 0.05, c); lump(k, [X, top, 0], [0.028, 0.045, 0.028], b.stuff('bronze'), { n: 5 });
  const lit = isLit(b) && !ruin, burns: Vec3 = own ? mix3([1, 0.72, 0.38], own, 0.8) : [1, 0.72, 0.38], glass = lit ? (own ? mix3(own, [1, 0.8, 0.6], 0.15) : [1, 0.82, 0.5] as const) : mix3(own ? times(own, 0.75) : b.stuff('glass'), [0.4, 0.44, 0.48], own ? 0.15 : 0.4);
  if (!lit) for (let i = 0; i < 6; i++) { if (ruin && i % 2) continue; const a = (i + 1) / 6 * TAU, n: Vec3 = [cos(a), 0, sin(a)]; b.cloud.push(at(a, 0.5, 0.9), facing(n, UP), [th * 0.5, r * 0.26, 0.004], glass, 0.4, { kind: KIND.CORE, hard: 10, ao: 230 }); }
  else shine(k, [X, y + th, 0], [() => { const p: Vec3 = [X, y + th * 0.85, 0], s = r / 0.17; for (let i = 0; i < 6; i++) { const a = (i + 1) / 6 * TAU; b.cloud.push(at(a, 0.5, 0.88), facing([cos(a), 0, sin(a)], UP), [th * 0.5, r * 0.27, 0.004], glass, 0.4, { kind: KIND.CORE, hard: 8, glow: 230 }); } b.cloud.push(p, [0, 0, 0, 1], [0.03 * s, 0.06 * s, 0.03 * s], own ? mix3(own, [1, 0.95, 0.78], 0.55) : [1, 0.95, 0.78], 1, { kind: KIND.CORE, hard: 9, glow: 255 }); glow(b, p, 1.3 * s, burns, 25, 0.7); }]);
};
/** A small cap of sheet metal, in ribs. */
function tilesCone(k: Kit, at: Vec3, r: number, h: number, c: Vec3): void { const n = 9, l = hypot(r, h); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, o: Vec3 = [cos(a), 0, sin(a)], nn = unit(plus(times(o, h), UP, r)), run = unit(plus(times(o, -r), UP, h)); mark(k, plus(plus(at, o, r * 0.62), UP, h * 0.38), nn, run, l * 0.46, (PI * r) / n * 0.85, vary(k.r, times(c, 1.1), 0.1), { hard: 12 }); mark(k, plus(plus(at, o, r * 0.25), UP, h * 0.75), nn, run, l * 0.3, (PI * r) / n * 0.5, vary(k.r, times(c, 1.2), 0.1), { hard: 12 }); } mark(k, plus(at, UP, -0.004), DOWN, [1, 0, 0], r, r, times(c, 0.6), { hard: 13 }); }

const bell: Painter = (b) => {
  const [w, h, d] = b.size, wood = b.stuff('timber'), c = b.stuff(), hw = w / 2 - 0.2, hd = d / 2 - 0.08, top = h * 0.84, k = kit(b, slabs(w * 0.95, h * 0.14, d, top + 0.05, 0.08), (w * h) / 8.6, 0, 0.45);
  for (const e of [-1, 1]) {
    block(k, [e * hw, -0.1, 0], 0.2, 0.26, d / 2, b.stuff('stone'), { fine: 0.3, moss: 0.4 }); for (const z of [-1, 1]) beam(k, [e * hw, 0.14, z * hd * 0.9], [e * hw * 0.93, top, z * hd * 0.24], 0.13, 0.14, wood);
    beam(k, [e * hw, h * 0.3, -hd * 0.78], [e * hw, h * 0.3, hd * 0.78], 0.09, 0.11, wood); beam(k, [e * hw * 0.95, h * 0.62, -hd * 0.5], [e * hw * 0.95, h * 0.62, hd * 0.5], 0.09, 0.1, wood); beam(k, [e * hw * 0.93, top - 0.42, 0], [e * hw * 0.45, top - 0.02, 0], 0.08, 0.1, wood); lashing(k, [e * hw * 0.93, top - 0.16, 0], 0.16, 3);
  }
  beam(k, [-hw - 0.18, top, 0], [hw + 0.18, top, 0], 0.19, 0.2, wood); const what = roofOf(b, 'timber', 'slate', 'thatch'); pitched(k, { turn: 1, y: top + 0.05, half: d * 0.52, long: w / 2, rise: h - top - 0.06, kind: roofKind(what), colour: b.stuff(what), wood });
  // Cracked, it still hangs, split from the lip. Broken any other way it is down: on its side under the frame with a piece out of it, and its rope cut.
  const down = /^(broken|fallen|cut|ruined|smashed|shattered|silenced)$/.test(b.state) || amount(b, 'ruin', 'broken') >= 0.3, split = down || /^(cracked|split)$/.test(b.state) || b.params['cracked'] === true, tongue = b.params['tongue'] !== false;
  const R = min(w * 0.19, 0.46), H = R * 1.75, crown = top - 0.2;
  if (down) {
    strand(b, [[R * 1.1, crown + 0.1, 0], [R * 1.14, crown - 0.3, 0.03], [R * 1.08, crown - 0.62, 0.05]], { r: 0.018, colour: ROPE, n: 6, tipSway: 90 }); for (let i = 0; i < 5; i++) rod(k, [R * 1.08, crown - 0.6, 0.05], [R * 1.08 + 0.07 * cos(i * 1.3), crown - 0.72, 0.05 + 0.07 * sin(i * 1.3)], 0.006, ROPE, 1);
    strand(b, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i): Vec3 => [hw * 0.72 + (0.24 - 0.012 * i) * cos(i * 1.15), 0.05 + 0.012 * i, -hd * 1.1 + (0.2 - 0.01 * i) * sin(i * 1.15)]), { r: 0.018, colour: ROPE, n: 18, sway: 0, tipSway: 0 });
    beam(k, [-R * 1.15, top - 0.15, 0], [R * 1.15, top - 0.19, 0], 0.13, 0.12, times(wood, 0.8)); rod(k, [-0.07, top - 0.2, 0], [-0.09, top - 0.36, 0.02], 0.025, IRON, 1);
  } else { // The rope is made fast to one leg, out of the way.
    hung(k, [R * 1.1, crown - 0.02, 0], [hw * 0.95, h * 0.33, -hd * 0.7], 0.12, 0.018, ROPE); lashing(k, [hw, h * 0.33, -hd * 0.72], 0.1, 4);
  }
  const from = b.cloud.n, y = crown - 0.06 - H;
  if (!down) { b.part('bell', [0, top - 0.06, 0]); beam(k, [-R * 1.15, top - 0.15, 0], [R * 1.15, top - 0.15, 0], 0.13, 0.12, times(wood, 0.8)); for (const e of [-1, 1]) rod(k, [e * 0.07, crown + 0.05, 0], [e * 0.07, crown - 0.08, 0], 0.025, IRON, 1); }
  // A crack goes up from the lip, crooked; where a piece is gone the inside shows.
  const f = lathe([[R, y], [R * 0.86, y + H * 0.12], [R * 0.68, y + H * 0.42], [R * 0.58, y + H * 0.72], [R * 0.42, y + H * 0.92], [R * 0.08, y + H]]), rows = 6, seam = f.w * 0.54, bend = (t: number): number => seam + 0.05 * f.w * sin((t / f.h) * 9 + 1), torn: Hole = (s, t) => down && abs(s - bend(t)) < f.w * 0.17 * (1 - t / (f.h * 0.52));
  for (let j = 0; j < rows; j++) { const n = max(8, round(15 / k.g ** 0.5)), t = ((j + 0.5) / rows) * f.h, fit = f.fit!(t); for (let i = 0; i < n; i++) { const s = ((i + (j & 1) * 0.5) / n) * f.w; if (torn(s, t)) continue; const q = f.at(s, t), green = clamp(noise3(q.p[0] * 9, q.p[1] * 5, q.p[2] * 9) * 2.2 - 1.05); put(k, f, s, t, (f.h / rows) * 0.7, ((f.w * fit) / n) * 0.66, vary(k.r, mix3(times(c, 1.05), [0.34, 0.52, 0.44], green * 0.75), 0.1), { up: 0, rise: true, hard: 13 }); } }
  for (const [t, q] of [[0.045, 1.25], [0.2, 0.75], [0.7, 0.72]] as const) for (let i = 0; i < 14; i++) if (!torn((i / 14) * f.w, t * f.h)) put(k, f, (i / 14) * f.w, t * f.h, (f.w * f.fit!(t * f.h)) / 24, 0.022, times(c, q), { up: 0.018, hard: 13 });
  if (!down) put(k, f, f.w * 0.57, f.h * 0.42, f.h * 0.24, R * 0.075, [1, 0.92, 0.7], { up: 0.02, rise: true, alpha: 0.7, hard: 6 }); mark(k, [0, y + 0.03, 0], DOWN, [1, 0, 0], R * 0.92, R * 0.92, times(c, 0.25), { hard: 13 }); if (tongue && !down) { rod(k, [0, y + H * 0.4, 0], [0, y - 0.06, 0], 0.025, IRON, 2); lump(k, [0, y - 0.05, 0], [0.065, 0.075, 0.065], IRON, { n: 7 }); }
  if (split) for (let i = 0, n = 9; i < n; i++) { const t = f.h * (down ? 0.44 + 0.4 * ((i + 0.5) / n) : (0.72 * (i + 0.5)) / n), s = bend(t), wide = 0.02 * (1 - (0.8 * i) / n) + 0.004; put(k, f, s, t, f.h * 0.055, wide, [0.05, 0.045, 0.05], { up: 0.03, rise: true, slant: i % 2 ? 0.5 : -0.4, hard: 14, ao: 90 }); put(k, f, s + wide * 1.5, t, f.h * 0.05, 0.007, mix3(c, [1, 0.86, 0.6], 0.5), { up: 0.034, rise: true, slant: i % 2 ? 0.5 : -0.4, hard: 13 }); }
  if (!down) return;
  // It lies on its side where it fell, across the way in, so its shape and what is missing from it are both seen.
  const lie = 1.8, over = (p: Vec3): Vec3 => { const u = p[1] - y; return [p[0] * cos(lie) - u * sin(lie) + H * 0.45, R * 0.95 + p[0] * sin(lie) + u * cos(lie), p[2] - R * 0.5]; }, half = lie / 2, cl = b.cloud;
  for (let i = from; i < cl.n; i++) { const a = i * 3, q = i * 4, p = over([cl.pos[a]!, cl.pos[a + 1]!, cl.pos[a + 2]!]), s = sin(half), cc = cos(half), [x0, y0, z0, w0] = [cl.quat[q]!, cl.quat[q + 1]!, cl.quat[q + 2]!, cl.quat[q + 3]!]; cl.pos.set(p, a); cl.quat.set([cc * x0 - s * y0, cc * y0 + s * x0, cc * z0 + s * w0, cc * w0 - s * z0], q); cl.sun[i] = round(cl.sun[i]! * 0.7); cl.ao[i] = min(255, round(cl.ao[i]! * 1.2)); }
  for (const [x, z, s] of [[R * 1.5, -R * 1.7, 0.3], [-R * 1.3, -R * 2.1, 0.17], [R * 0.6, -R * 2.6, 0.11]] as const) { mark(k, [x, 0.05 + s * 0.12, z], unit([0.3, 1, -0.25]), [1, 0, s * 2], s, s * 0.62, mix3(times(c, 1.1), [0.34, 0.52, 0.44], 0.25), { hard: 14 }); mark(k, [x, 0.03, z], UP, [1, 0, s * 2], s * 1.05, s * 0.68, times(c, 0.35), { hard: 12 }); }
  if (tongue) { rod(k, [-R * 0.4, 0.06, -R * 2.3], [R * 0.25, 0.07, -R * 2], 0.025, IRON, 2); lump(k, [R * 0.3, 0.08, -R * 1.97], [0.075, 0.07, 0.07], IRON, { n: 7 }); }
  rubble(b, [0, 0, -R], R * 1.6, 7, 0.09, b.stuff('stone'));
};

const kiln: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), R = w * 0.47, lit = isLit(b), dome = h * 0.7, k = kit(b, union(cylinder(R, h * 0.28), ellipsoid(R * 0.98, dome - h * 0.2, R * 0.98, [0, h * 0.26, 0])), (w * h) / 7.8), f = lathe([[R * 1.02, -0.1], [R, h * 0.28], [R * 0.93, h * 0.42], [R * 0.72, h * 0.57], [R * 0.42, h * 0.67], [R * 0.2, h * 0.7]]), mid = f.w / 2, mw = R * 0.8, mh = h * 0.29, my = 0.42, mouth = arched(mid, my + 0.1, mw, mh), soot = (s: number, t: number): number => clamp(1.2 - hypot((s - mid) / 0.75, (t - my - mh * 1.25) / 0.5));
  stones(k, f, { h: 0.12, l: 0.27, c, wild: 0.12, joint: mix3(c, [0.55, 0.5, 0.46], 0.5), hole: mouth });
  for (let i = 0; i < 16; i++) { const s = mid + (k.r() - 0.5) * 0.9, t = my + mh + 0.12 + 0.5 * k.r(); put(k, f, s, t, 0.17, 0.09, [0.16, 0.13, 0.13], { up: 0.025, rise: true, alpha: 0.55 * soot(s, t) + 0.12, hard: 4 }); }
  // Bands of iron hold it against the heat.
  for (const t of [h * 0.31, h * 0.52]) { const n = 20, fit = f.fit!(t + 0.1); for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * f.w; if (!mouth(s, t + 0.1) && !mouth(s, t)) put(k, f, s, t + 0.1, ((f.w * fit) / n) * 0.85, 0.036, times(IRON, 1.15), { up: 0.03, hard: 14 }); } }
  const q = f.at(mid, my + 0.2), z = q.p[2]; for (let i = 0; i < 5; i++) for (const e of [-1, 0, 1]) mark(k, [e * mw * 0.32, my + (mh * (i + 0.5)) / 5, z + 0.45], [0, 0, -1], [1, 0, 0], mw * 0.24, mh * 0.13, lit ? times([0.55, 0.2, 0.1], 1 - i * 0.14) : DARK, { ao: 150, sun: 0, glow: lit ? 120 : 0 });
  for (let i = 0; i < 11; i++) { const a = PI * ((i + 0.5) / 11), rr = mw / 2 + 0.1, top = my + mh - mw / 2, s = mid - cos(a) * rr, t = top + 0.1 + sin(a) * rr; put(k, f, s, t, 0.13, (PI * rr) / 22 * 1.15, vary(k.r, times(c, 1.12), 0.14), { up: 0.05, slant: -cos(a) / max(0.12, sin(a)), rise: true, hard: 14 }); }
  beam(k, [-mw * 0.72, my - 0.02, z - 0.1], [mw * 0.72, my - 0.02, z - 0.1], 0.3, 0.1, b.stuff('stone')); for (const e of [-1, 1]) block(k, [e * mw * 0.52, 0, z - 0.08], 0.1, my - 0.06, 0.1, times(c, 0.9), { fine: 0.2 });
  // Its door leans beside the mouth.
  for (let i = 0; i < 4; i++) slat(k, [mw * 0.95 + (i - 1.5) * 0.12, my * 0.95, z + 0.02 + 0.1 * (i / 3)], unit([0.25, 0.12, -1]), [0, 1, 0.12], mh * 0.95, 0.12, times(IRON, 1.5));
  stones(k, lathe([[R * 0.24, h * 0.66], [R * 0.2, h * 0.95]]), { h: 0.12, l: 0.22, c: times(c, 0.9), wild: 0.1 }); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus([0, h * 0.965, 0], n, R * 0.18), UP, [-sin(a), 0, cos(a)], 0.1, 0.07, vary(k.r, times(c, 1.05), 0.1), { hard: 13 }); } mark(k, [0, h * 0.95, 0], UP, [1, 0, 0], R * 0.13, R * 0.13, DARK);
  // Split logs one side, pots from the last firing on the other.
  const wood = b.stuff('timber'); for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) { const y = 0.08 + j * 0.14, a = -2.55 + (i + j * 0.5) * 0.16, p: Vec3 = [cos(a) * (R + 0.02), y, sin(a) * (R + 0.02)], o: Vec3 = [cos(a), 0, sin(a)]; pole(k, plus(p, o, -0.1), plus(p, o, 0.24), 0.07, i % 2 ? wood : times(b.stuff('bark'), 1.1)); }
  for (const [a, s] of [[-0.62, 1.1], [-0.4, 0.8], [-0.5, 0.65]] as const) lathe3(k, [cos(a) * (R + 0.14 + (s < 0.7 ? 0.2 : 0)), 0, sin(a) * (R + 0.14)], [[0.07 * s, 0], [0.13 * s, 0.12 * s], [0.12 * s, 0.22 * s], [0.06 * s, 0.3 * s], [0.08 * s, 0.33 * s]], mix3(b.stuff('clay'), [0.3, 0.42, 0.45], s < 0.9 ? 0.5 : 0), 0.7);
  if (lit) { shine(k, [0, my + 0.1, z], [() => { for (let i = 0; i < 16; i++) { const x = (k.r() - 0.5) * mw * 0.8, zz = z + 0.12 + 0.28 * k.r(); b.cloud.push([x, my + 0.05 + 0.05 * k.r(), zz], [0, 0, 0, 1], [0.045, 0.03, 0.04], mix3([1, 0.35, 0.08], [1, 0.8, 0.35], k.r()), 1, { kind: KIND.CORE, hard: 10, glow: 235 }); } for (let i = 0; i < 6; i++) { const x = (k.r() - 0.5) * mw * 0.6; b.cloud.push([x, my + 0.17 + 0.09 * k.r(), z + 0.26], [0, 0, 0, 1], [0.045, 0.1, 0.03], [1, 0.62, 0.2], 0.75, { kind: KIND.GLOW, glow: 255, sway: 50 }); } glow(b, [0, my + 0.16, z + 0.08], mw * 1.0, [1, 0.5, 0.18], 90, 0.85); }]); smoke(k, [0, h * 1.03, 0], 1.7, 0.17, [0.6, 0.58, 0.58]); }
};

const table: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), k = kit(b, box(w, 0.06, d, [0, h - 0.06, 0]), 1, 0, 0.26), hw = w / 2, hd = d / 2, n = max(3, round(d / 0.22)), r = k.r, style = b.seed & 1;
  const f = lid(hw, hd, h - 0.004); boards(k, f, { w: d / n, c: times(c, 1.12), along: true, up: 0, worn: (p) => 0.18 * clamp(1 - hypot(p[0] / hw, p[2] / hd)) }); for (const e of [-1, 1]) { beam(k, [-hw, h - 0.035, e * (hd - 0.02)], [hw, h - 0.035, e * (hd - 0.02)], 0.05, 0.06, c); beam(k, [e * (hw - 0.02), h - 0.035, -hd + 0.05], [e * (hw - 0.02), h - 0.035, hd - 0.05], 0.06, 0.062, times(c, 0.95)); }
  for (const e of [-1, 1]) { const x = e * hw * 0.74; if (style) { for (const z of [-1, 1]) beam(k, [x, 0, z * hd * 0.82], [x, h - 0.06, -z * hd * 0.5], 0.075, 0.1, c); } else { beam(k, [x, 0.04, -hd * 0.8], [x, 0.04, hd * 0.8], 0.1, 0.08, c); beam(k, [x, 0.06, 0], [x, h - 0.09, 0], 0.1, 0.26, c); beam(k, [x, h - 0.1, -hd * 0.78], [x, h - 0.1, hd * 0.78], 0.08, 0.07, c); } }
  beam(k, [-hw * 0.84, h * 0.42, 0], [hw * 0.84, h * 0.42, 0], 0.06, 0.1, times(c, 0.95)); for (const e of [-1, 1]) lump(k, [e * hw * 0.85, h * 0.42, 0], [0.03, 0.035, 0.035], times(c, 0.8), { n: 5 });
  // One corner is in use; the rest is left for whatever is set down.
  const s = b.seed & 2 ? 1 : -1, q: Vec3 = [s * hw * 0.78, h, hd * 0.5]; lathe3(k, q, [[0.04, 0], [0.045, 0.06], [0.04, 0.12], [0.045, 0.125]], b.stuff('clay'), 0.6); lathe3(k, plus(q, [-s * 0.2, 0, 0.05]), [[0.04, 0], [0.1, 0.03], [0.12, 0.06]], times(b.stuff('timber'), 1.3)); lump(k, plus(q, [-s * 0.2, 0.065, 0.05]), [0.07, 0.04, 0.055], [0.74, 0.52, 0.28], { n: 7 });
  for (let i = 0; i < 6; i++) { const x = (r() - 0.5) * w * 0.8, z = (r() - 0.5) * d * 0.7; mark(k, [x, h + 0.003, z], UP, [r() - 0.5, 0, r() - 0.5], 0.05 + 0.05 * r(), 0.006, times(c, 0.45), { hard: 12 }); }
};

const shelves: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), hw = w / 2, hd = d / 2, n = max(2, round(h / 0.52)), k = kit(b, union(box(w, h, 0.05, [0, 0, hd - 0.05]), box(0.06, h, d, [-hw + 0.03, 0, 0]), box(0.06, h, d, [hw - 0.03, 0, 0])), (w * h) / 7.8, 0, 0.38), r = k.r, bays = max(1, round(w / 1.5)), lit = isLit(b);
  boards(k, side(0, hw - 0.04, hd - 0.05, 0, h, [0, 0, 0]).w ? flat([hw - 0.04, 0.04, hd - 0.06], [-1, 0, 0], UP, w - 0.08, h - 0.08) : lid(1, 1, 1), { w: 0.21, c: times(c, 0.72), bare: false }); boards(k, side(2, hw, hd, 0, h), { w: 0.24, c: times(c, 0.8) });
  for (const e of [-1, 1]) { beam(k, [e * (hw - 0.03), 0, -hd + 0.03], [e * (hw - 0.03), h, -hd + 0.03], 0.07, 0.07, c); beam(k, [e * (hw - 0.03), 0, hd - 0.03], [e * (hw - 0.03), h, hd - 0.03], 0.06, 0.06, c); boards(k, side(e > 0 ? 1 : 3, hw, hd - 0.03, 0.02, h - 0.04), { w: 0.18, c }); }
  for (let i = 1; i < bays; i++) beam(k, [(i / bays - 0.5) * w, 0, -hd + 0.05], [(i / bays - 0.5) * w, h, -hd + 0.05], 0.05, 0.06, c);
  beam(k, [-hw - 0.05, h - 0.03, 0], [hw + 0.05, h - 0.03, 0], d + 0.03, 0.08, times(c, 1.08), { long: 0.7 }); beam(k, [-hw, 0.05, -hd + 0.03], [hw, 0.05, -hd + 0.03], 0.05, 0.1, c);
  const tones: readonly Vec3[] = [[0.8, 0.3, 0.22], [0.92, 0.72, 0.3], [0.3, 0.58, 0.6], [0.5, 0.36, 0.62], [0.42, 0.58, 0.32], [0.86, 0.82, 0.72], [0.3, 0.42, 0.66], [0.85, 0.5, 0.55]], glints: (() => void)[] = [], front = -hd + 0.12;
  for (let j = 0; j < n; j++) {
    const y = 0.1 + (j * (h - 0.2)) / n, room = (h - 0.2) / n - 0.08, m = round((w * 1.2) / k.g); for (let i = 0; i < m; i++) { const l = w / m; slat(k, [((i + 0.5) / m - 0.5) * (w - 0.1), y, 0], UP, [1, 0, 0], l * 1.02, d * 0.92, times(c, 1.05)); } beam(k, [-hw + 0.05, y - 0.02, -hd + 0.02], [hw - 0.05, y - 0.02, -hd + 0.02], 0.03, 0.05, times(c, 1.18));
    let x = -hw + 0.13; while (x < hw - 0.12) {
      const pick = r(), t = tones[floor(r() * 8)]!, big = 0.7 + 0.5 * r(), z = front + 0.1 * r();
      if (pick < 0.3) { const q = min(room, 0.26 * big) / 0.26; lathe3(k, [x + 0.07 * q, y, z], [[0.045 * q, 0], [0.072 * q, 0.07 * q], [0.066 * q, 0.15 * q], [0.03 * q, 0.2 * q], [0.04 * q, 0.24 * q]], t, 0.9); x += 0.17 * q + 0.02; }
      else if (pick < 0.55) { const q = 2 + floor(r() * 4); for (let i = 0; i < q; i++) { const bh = min(room, 0.2 + 0.09 * r()), tone = tones[floor(r() * 8)]!, lean = i === q - 1 ? 0.12 : 0; mark(k, [x + 0.025 + i * 0.052, y + bh / 2, z], [0, 0, -1], [lean, 1, 0], bh * 0.54, 0.029, times(tone, 0.78), { hard: 14 }); mark(k, [x + 0.025 + i * 0.052, y + bh * 0.72, z - 0.006], [0, 0, -1], [1, 0, 0], 0.022, 0.008, [0.95, 0.8, 0.45], { hard: 13 }); mark(k, [x + 0.025 + i * 0.052, y + bh, z + 0.06], UP, [0, 0, 1], 0.07, 0.024, [0.85, 0.8, 0.68], { hard: 13 }); } x += q * 0.052 + 0.05; }
      else if (pick < 0.78) { const q = min(room * 0.9, 0.23 * big), p: Vec3 = [x + 0.05, y, z]; for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4, o: Vec3 = [cos(a), 0, sin(a)]; b.cloud.push(plus(plus(p, o, 0.02), UP, q * 0.4), facing(o, UP), [q * 0.24, 0.024, 0.005], t, 0.82, { kind: KIND.CORE, hard: 11, glow: lit ? 90 : 25, ao: 230 }); } rod(k, plus(p, UP, q * 0.75), plus(p, UP, q), 0.013, times(t, 0.8), 1); glints.push(() => { b.cloud.push(plus(p, [0.012, q * 0.5, -0.045]), [0, 0, 0, 1], [0.008, 0.028, 0.008], [1, 0.98, 0.9], 0.9, { kind: KIND.GLOW, glow: 255 }); glow(b, plus(p, UP, q * 0.4), 0.11, mix3(t, [1, 1, 1], 0.25), 0, 0.42); }); x += 0.125; }
      else if (pick < 0.9) { for (let i = 0; i < 3; i++) lump(k, [x + 0.055 + (i % 2) * 0.09, y + 0.04 + (i === 2 ? 0.07 : 0), z + (i === 1 ? 0.03 : 0)], [0.05, 0.042, 0.05], t, { n: 6 }); x += 0.22; }
      else { const q = min(0.2, room); for (const [nn, off, wd] of [[[0, 0, -1], 0.07, 0.22], [[1, 0, 0], 0.11, 0.14], [[-1, 0, 0], 0.11, 0.14]] as const) mark(k, plus([x + 0.11, y + q * 0.35, z + 0.05], nn, off), nn, UP, q * 0.38, wd / 2, vary(r, times(c, 1.3), 0.08), { hard: 14 }); mark(k, [x + 0.11, y + q * 0.7, z + 0.05], UP, [1, 0, 0], 0.115, 0.075, times(c, 1.5), { hard: 14 }); mark(k, [x + 0.11, y + q * 0.4, z - 0.025], [0, 0, -1], [1, 0, 0], 0.02, 0.02, [0.95, 0.8, 0.4], { hard: 13 }); x += 0.27; }
      x += 0.015 + 0.05 * r() * r() + (k.g > 1.4 ? 0.1 : 0);
    }
  }
  if (lit) shine(k, [0, h / 2, 0], glints);
};

const loom: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), k = kit(b, box(w, 0.1, 0.1, [0, h - 0.1, 0]), (w * h) / 4, 0, 0.34), hw = w / 2 - 0.08, hd = d / 2, r = k.r, cloth = b.stuff('cloth'), pale: Vec3 = [0.88, 0.83, 0.7], third: Vec3 = b.seed & 1 ? [0.25, 0.42, 0.5] : [0.75, 0.55, 0.22], z = (y: number): number => hd * 0.35 - (y / h) * 0.12;
  for (const e of [-1, 1]) { beam(k, [e * hw, 0, hd * 0.35], [e * hw, h, z(h)], 0.1, 0.12, c); beam(k, [e * hw, 0.05, -hd + 0.05], [e * hw, 0.05, hd - 0.05], 0.1, 0.1, c); beam(k, [e * hw, 0.08, hd * 0.92], [e * hw, h * 0.55, z(h * 0.55) + 0.05], 0.07, 0.08, c); beam(k, [e * hw, h * 0.42, z(h * 0.4)], [e * hw, h * 0.42, -hd * 0.28], 0.05, 0.06, c, { ends: true }); }
  pole(k, [-w / 2, h - 0.08, z(h)], [w / 2, h - 0.08, z(h)], 0.075, times(c, 1.12)); pole(k, [-w / 2 + 0.02, h * 0.42, -hd * 0.3], [w / 2 - 0.02, h * 0.42, -hd * 0.3], 0.028, times(c, 1.2)); beam(k, [-hw, 0.3, hd * 0.35], [hw, 0.3, hd * 0.35], 0.07, 0.09, c);
  // Woven from the top down; what is left of the warp hangs to a row of clay weights.
  const cw = hw * 1.72, done = h * (0.42 + 0.14 * r()), low = h - 0.14 - done, kind = abs(b.seed >> 2) % 3, rows = round(done / (0.058 * k.g)), cols = round(cw / (0.115 * k.g));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const v = (j + 0.5) / rows, u = (i + 0.5) / cols, y = h - 0.14 - v * done, x = (u - 0.5) * cw, band = floor(v * 9), q = kind === 0 ? band % 3 === 1 ? (abs(((u * 6) % 1) - 0.5) * 2 > (v * 9) % 1 ? third : pale) : band % 3 ? cloth : pale : kind === 1 ? (abs(((u * 5) % 1) - 0.5) + abs(((v * 5) % 1) - 0.5) < 0.32 ? pale : abs(u - 0.5) > 0.44 ? third : cloth) : (floor(u * 8) + floor(v * 8)) % 2 ? cloth : floor(v * 8) % 3 ? pale : third; for (const e of [-1, 1]) mark(k, [x, y, z(y) - 0.075 + e * 0.004], [0, 0, e], [1, 0, 0], (cw / cols) * 0.62, (done / rows) * 0.62, vary(r, q, 0.08), { hard: 12, sway: 2 }); }
  const m = round(26 / k.g ** 0.5); for (let i = 0; i < m; i++) { const x = ((i + 0.5) / m - 0.5) * cw, fore = i % 2, a: Vec3 = [x, low, z(low) - 0.075], q: Vec3 = [x, h * 0.42, fore ? -hd * 0.24 : z(h * 0.4) - 0.06], e: Vec3 = [x, 0.24, fore ? -hd * 0.1 : hd * 0.3]; if (low > h * 0.42) { rod(k, a, q, 0.0065, [0.93, 0.9, 0.8], 1); rod(k, q, e, 0.0065, [0.9, 0.86, 0.75], 1); } else rod(k, a, e, 0.0065, [0.93, 0.9, 0.8], 1); if (i % 2 === 0) { const p = plus(e, UP, -0.07), clay = vary(r, b.stuff('clay'), 0.14); lump(k, p, [0.05, 0.062, 0.035], clay, { n: 6 }); } }
  // A shuttle left in the shed, a basket of wool, a stool.
  k.b.cloud.push([cw * 0.2, low - 0.05, z(low) - 0.12], facing([0, 0, -1], [1, 0.12, 0]), [0.075, 0.018, 0.014], times(c, 1.6), 1, { kind: KIND.CORE, hard: 13 }); const bk: Vec3 = [-hw * 0.55, 0, -hd * 0.62]; lathe3(k, bk, [[0.12, 0], [0.17, 0.1], [0.18, 0.2]], b.stuff('reed')); [cloth, pale, third, cloth].forEach((q, i) => lump(k, plus(bk, [0.075 * cos(i * 1.9), 0.21, 0.075 * sin(i * 1.9)]), [0.07, 0.065, 0.07], q, { n: 8 }));
  const st: Vec3 = [hw * 0.35, 0.4, -hd * 0.7]; mark(k, plus(st, UP, 0.03), UP, [1, 0, 0], 0.2, 0.16, times(c, 1.2), { hard: 13 }); beam(k, plus(st, [-0.18, 0, 0]), plus(st, [0.18, 0, 0]), 0.28, 0.05, c); for (const [x, q] of [[-1, -1], [1, -1], [0, 1]] as const) beam(k, plus(st, [x * 0.12, 0, q * 0.08]), [st[0] + x * 0.17, 0, st[2] + q * 0.13], 0.04, 0.045, c);
};

// ── stones ──────────────────────────────────────────────────────────────────────────────

/** Rough stone of any shape, with lichen on its shoulders and moss at its foot. */
function rock(k: Kit, f: Sdf, lo: Vec3, hi: Vec3, c: Vec3, spacing: number, seed = 0): void {
  const q = k.b.seed % 61 + seed; paintSurface(k.b, f, lo, hi, { spacing, seed, coats: COATS_THIN, flow: (p, n) => [0.25 + n[2] * 0.5, -1, 0.2 - n[0] * 0.5], shade: (x, y, z) => min(f(x, y, z), y + 0.03), colour: (p, n) => { const v = fbm3(p[0] * 1.6 + q, p[1] * 1.1, p[2] * 1.6, 3), l = fbm3(p[0] * 3.1, p[1] * 3.1 + q, p[2] * 3.1, 2); let r = mix3(times(c, 0.74), times(c, 1.2), clamp(v * 2.2 - 0.6)); if (l > 0.62) r = mix3(r, l > 0.72 ? [0.78, 0.62, 0.3] : [0.74, 0.76, 0.66], 0.5); return mix3(r, MOSS, clamp(0.65 - p[1] * 1.5 + (n[1] > 0.6 ? 0.25 : 0)) * 0.7); } });
}
/** A standing stone's shape: broad below, leaning, its head broken off at a slant. */
const menhir = (w: number, h: number, d: number, seed: number): Sdf => { const r = dice(seed), lean = 0.09 * (r() - 0.5), tip = 0.5 * (r() - 0.5), waist = 0.1 * r(), body: Sdf = (x, y, z) => { const t = clamp(y / h), hw = (w / 2) * (1 - 0.32 * t * t - waist * sin(t * PI)), hd = (d / 2) * (1 - 0.3 * t), a = abs(x - lean * y) - hw + 0.09, b2 = abs(z + lean * 0.6 * y) - hd + 0.09, top = y - h + 0.1 + abs(x * tip) + 0.16 * (x / (w / 2)) ** 2, i = max(a, b2, top); return (i <= 0 ? i : hypot(max(a, 0), max(b2, 0), max(top, 0))) - 0.09; }; return rough(body, 0.055, 0.5, seed % 97); };
/** A sign cut in stone, chisel stroke by chisel stroke: which one is settled by what it says, so the same word always looks the same. `f` is the face it is cut in. */
function glyph(k: Kit, f: Sdf | null, at: Vec3, n: Vec3, size: number, said: string, c: Vec3, lit: boolean): (() => void)[] {
  let q = 7; for (const ch of said) q = (q * 31 + ch.charCodeAt(0)) | 0; const r = dice(q), u = unit(cross(n, UP)), v = cross(u, n), lines: (readonly [number, number, number, number])[] = [[0, -0.5, 0, 0.5]];
  const arms = 2 + floor(r() * 3); for (let i = 0; i < arms; i++) { const y = -0.35 + 0.75 * r(), e = r() < 0.5 ? -1 : 1, t = 0.32 * (r() - 0.35); lines.push([0, y, e * 0.33, y + t]); if (r() < 0.45) lines.push([0, y, -e * 0.33, y + t]); if (r() < 0.35) lines.push([e * 0.33, y + t, e * 0.33, y + t - 0.24]); }
  const ry = r() < 0.5 ? 0.62 : -0.1; if (r() < 0.65) for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, z = ((i + 1) / 10) * TAU; lines.push([cos(a) * 0.2, ry + sin(a) * 0.2, cos(z) * 0.2, ry + sin(z) * 0.2]); }
  const dabs: { p: Vec3; d: Vec3 }[] = [], gap = 0.085;
  for (const [x0, y0, x1, y1] of lines) { const m = max(1, round(hypot(x1 - x0, y1 - y0) / gap)), d = plus(times(u, x1 - x0), v, y1 - y0); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m; let p = plus(plus(at, u, (x0 + (x1 - x0) * t) * size), v, (y0 + (y1 - y0) * t) * size); if (f) { p = plus(p, n, 0.4); for (let s = 0; s < 24; s++) { const e = f(p[0], p[1], p[2]); if (e < 0.004) break; p = plus(p, n, -e * 0.8); } } dabs.push({ p, d }); } }
  const all = (up: number, wide: number, col: Vec3, o: Mark, off = 0): void => { for (const { p, d } of dabs) mark(k, plus(plus(plus(p, n, up), u, off), v, -off), n, d, size * gap * 1.15, wide, vary(k.r, col, 0.07), { hard: 13, ...o }); };
  all(0.035, size * 0.055, mix3(c, [1, 0.96, 0.86], 0.45), {}, size * 0.03); all(0.055, size * 0.042, times(c, 0.42), { ao: 190, sun: 5 });
  return lit ? [() => { all(0.07, size * 0.024, [0.62, 0.86, 1], { glow: 230 }); glow(k.b, plus(at, n, 0.15), size * 0.8, [0.45, 0.7, 1], 15, 0.3); }] : [];
}

const stone: Painter = (b) => {
  const [w, h, d] = b.size, c = b.stuff(), f = menhir(w * 0.94, h, d * 0.94, b.seed), k = kit(b, f, h / 3), said = b.params['mark'] ?? b.params['bears'], name = said === true ? b.state || 'a' : typeof said === 'string' || typeof said === 'number' ? String(said) : '';
  rock(k, f, [-w * 0.75, 0, -d], [w * 0.75, h + 0.2, d], c, 0.115 * sqrt(max(1, (w * h) / 3.6)));
  if (name) { let z = -d; const y = h * 0.6; for (let i = 0; i < 60 && f(0, y, z) > 0.01; i++) z += f(0, y, z) * 0.6; shine(k, [0, y, z], glyph(k, f, [0, y, z], [0, 0, -1], min(w * 0.62, 0.75), name, c, b.state === 'lit' || b.state === 'awake' || typeof b.params['glow'] === 'number')); }
  rubble(b, [0, 0, 0], w * 0.75, round(9 / k.g), 0.2, c); tufts(k, [0, 0, 0], [w * 0.62, 0, d * 0.7], 24, 0.28);
};

const stones_: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), said = b.params['count'], n = clamp(typeof said === 'number' ? round(said) : 9, 3, 24), seed = dice(b.seed + 1), R = w / 2 - 0.62, ruin = amount(b, 'ruin', 'broken'), k = kit(b, () => 9), gap = asin1(min(0.9, max(1, w / 8) / R)) + 0.1, sw = min(1.25, ((TAU - 2 * gap) * R) / n * 0.62), lintels = b.seed % 3 === 0 && n >= 8, spacing = 0.2 * sqrt(max(1, (n * h * sw) / 30)), tops: { a: number; h: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = -PI / 2 + gap + ((i + 0.5) / n) * (TAU - 2 * gap), fallen = ruin > 0 && seed() < ruin * 0.6, sh = lintels ? h * 0.8 : h * (0.68 + 0.32 * seed()), sd = 0.62 + 0.14 * seed(), f0 = menhir(sw, sh, sd, b.seed + i * 131), at: Vec3 = [cos(a) * R, 0, sin(a) * R], face = -a + PI / 2;
    // Each is painted where it stands, broad side to the middle.
    const f1 = rotate(f0, 'y', face), f = move(fallen ? rotate(rotate(f0, 'x', 1.45, [0, 0.3, 0]), 'y', face, [0, 0, 0]) : f1, fallen ? [at[0], 0.1, at[2]] : at), q = fallen ? sh * 1.02 : sw * 0.72;
    rock(k, f, [at[0] - q, 0, at[2] - q], [at[0] + q, (fallen ? sw : sh) + 0.25, at[2] + q], times(vary(k.r, c, 0.1), 1), spacing, i + 1); tops.push({ a, h: fallen ? 0 : sh }); tufts(k, at, [sw * 0.7, 0, sw * 0.7], 9, 0.3);
  }
  if (lintels) for (let i = 0; i + 1 < n; i += 2) { const p = tops[i]!, q = tops[i + 1]!; if (!p.h || !q.h) continue; const y = h * 0.78, A: Vec3 = [cos(p.a) * R, y, sin(p.a) * R], Z: Vec3 = [cos(q.a) * R, y, sin(q.a) * R], d2 = unit(plus(Z, A, -1)), m: Vec3 = times(plus(A, Z), 0.5), l = hypot(Z[0] - A[0], Z[2] - A[2]) / 2 + sw * 0.55, f = rough((x, yy, z) => { const s = abs((x - m[0]) * d2[0] + (z - m[2]) * d2[2]) - l, t = abs((z - m[2]) * d2[0] - (x - m[0]) * d2[2]) - 0.36, u = abs(yy - y - h * 0.1) - h * 0.1; return max(s, t, u); }, 0.05, 0.5, i); rock(k, f, [m[0] - l - 0.2, y - 0.1, m[2] - l - 0.2], [m[0] + l + 0.2, y + h * 0.22, m[2] + l + 0.2], c, spacing, 40 + i); }
  // A flat stone in the middle, and grass trodden round it.
  if (!(b.seed & 2)) { lump(k, [0, 0.03, 0], [0.75, 0.07, 0.55], times(c, 0.95), { n: 12, turn: 0.4 }); } tufts(k, [0, 0, 0], [R * 0.6, 0, R * 0.6], 34, 0.26);
};

const cairn: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), R = w * 0.47, k = kit(b, cone(R, h), (w * h) / 1.7), r = k.r, g = min(1.35, k.g), worn = madeOf(b, 'leather', 'cloth'); let y = 0;
  // A heap of worn-out leather is soles: each lies flat, pointing out, broad at the ball and narrow at the waist, with some thrown on top any way up.
  if (worn) {
    const sole = (p: Vec3, up: Vec3, to: Vec3, s: number, tone: Vec3): void => { const run = unit(to), at = (t: number): Vec3 => plus(p, run, t * s); mark(k, at(0.3), up, run, 0.36 * s, 0.2 * s, tone, { hard: 13 }); mark(k, at(-0.05), up, run, 0.3 * s, 0.125 * s, tone, { hard: 13 }); mark(k, at(-0.42), up, run, 0.2 * s, 0.155 * s, times(tone, 0.72), { hard: 14 }); };
    for (const [t, q, up] of [[0.08, 0.72, 0.1], [0.25, 0.58, 0.12], [0.43, 0.42, 0.12], [0.6, 0.28, 0.1], [0.75, 0.16, 0.08]] as const) lump(k, [0, h * t, 0], [R * q, h * up, R * q], times(c, 0.4), { n: 24 });
    const s0 = 0.5 * g; for (let j = 0; y < h * 0.95; j++) { const t = y / h, rr = R * (1 - t ** 1.25) * (1 + 0.06 * sin(j * 1.7)), m = max(3, round((TAU * rr) / (s0 * 0.52))); for (let i = 0; i < m; i++) { const a = ((i + 0.5 * (j & 1) + 0.5 * (r() - 0.5)) / m) * TAU, o: Vec3 = [cos(a), 0, sin(a)], odd = r(), tone = mix3(times(c, 0.75 + 0.75 * r()), odd < 0.12 ? [0.62, 0.3, 0.22] : odd < 0.26 ? [0.74, 0.62, 0.44] : odd < 0.36 ? [0.3, 0.34, 0.4] : c, 0.55), q = max(0.05, rr - s0 * 0.35 + 0.12 * (r() - 0.5)), s = s0 * (0.8 + 0.35 * r()); sole([o[0] * q, y + 0.05, o[2] * q], unit([o[0] * 0.75, 1, o[2] * 0.75]), [o[0] + 0.7 * (r() - 0.5), -0.75, o[2] + 0.7 * (r() - 0.5)], s, tone); if (r() < 0.6) lump(k, [o[0] * (q + s * 0.12), y - 0.02, o[2] * (q + s * 0.12)], [s * 0.34, 0.035, s * 0.14], times(tone, 0.55), { n: 3, turn: a }); } y += 0.145 * g; }
    for (let i = 0; i < 16 / g; i++) { const a = r() * TAU, q = R * (1.02 + 0.3 * r()); sole([cos(a) * q, 0.05, sin(a) * q], [0.15 * (r() - 0.5), 1, 0.15 * (r() - 0.5)], [r() - 0.5, 0, r() - 0.5], s0 * 0.9, times(c, 0.8 + 0.5 * r())); }
  } else for (let j = 0; y < h * 0.86; j++) { const t = y / h, rr = R * (1 - t) ** 0.85, sz = (0.17 - 0.05 * t) * g, m = max(1, round((TAU * max(0.02, rr - sz * 0.5)) / (sz * 1.75))), lift = sz * 0.82; for (let i = 0; i < m; i++) { const a = ((i + 0.5 * (j & 1) + 0.25 * (r() - 0.5)) / m) * TAU, q = m > 1 ? rr - sz * 0.55 : 0, tone = mix3(times(c, 0.8 + 0.36 * r()), [0.5, 0.44, 0.38], 0.4 * r()); lump(k, [cos(a) * q, y + lift * 0.5, sin(a) * q], [sz * (0.95 + 0.35 * r()), lift * 0.5, sz * (0.75 + 0.2 * r())], y < 0.12 ? mix3(tone, MOSS, 0.35) : tone, { n: 9, turn: a + PI / 2 + 0.6 * (r() - 0.5) }); } y += lift * 0.86; }
  if (!worn) { lump(k, [0.02, y + 0.09, 0], [0.13, 0.12, 0.11], times(c, 1.15), { n: 11 }); rubble(b, [0, 0, 0], w * 0.56, round(8 / k.g), 0.16, c); } tufts(k, [0, 0, 0], [R, 0, R], 14, 0.2);
  // Someone tied a strip of cloth to a stick in the top of it.
  if (b.seed % 3) { rod(k, [0.05, y - 0.15, 0.03], [0.13, y + 0.62, 0.05], 0.013, b.stuff('timber')); for (let i = 0; i < 3; i++) sheet(b, (u, v) => [0.12 + u * (0.42 - 0.13 * i), y + 0.56 - i * 0.17 - v * 0.055 - u * (0.05 + 0.08 * i), 0.05 + 0.05 * sin(u * 7 + i * 2)], { spacing: 0.036, hard: 13, colour: [b.stuff('cloth'), [0.86, 0.8, 0.66], times(b.stuff('cloth'), 0.7)][i] as unknown as Vec3, sway: (u) => u * 110 }); }
};

const statue: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), ruin = amount(b, 'ruin', 'broken'), base = h * 0.27, H = h - base, s = H / 2.6, r = dice(b.seed + 4), kind = abs(b.seed) % 4, headless = ruin > 0.3, gold = madeOf(b, 'bronze', 'metal', 'iron');
  const P = (x: number, y: number, z: number): Vec3 => [x * s, base + y * s, z * s], turn = 0.2 * (r() - 0.5);
  // Robes to the ground, a cloak off the shoulders, folds cut deep.
  const robe0 = smooth(0.12 * s, cylinder(0.46 * s, 1.35 * s, P(0, 0, 0), 0.25 * s), ellipsoid(0.36 * s, 0.42 * s, 0.24 * s, P(0, 1.62, 0)), ellipsoid(0.42 * s, 0.17 * s, 0.22 * s, P(0, 1.9, 0))), robe: Sdf = (x, y, z) => robe0(x, y, z) + 0.026 * s * sin(Math.atan2(z, x) * 13 + y * 0.8) * clamp((base + 1.5 * s - y) / s), cloak = both(cylinder(0.54 * s, 1.95 * s, P(0, 0.03, 0.1), 0.38 * s), (_x, _y, z) => 0.06 * s - z);
  const arm = (e: number, el: Vec3, ha: Vec3): Sdf => smooth(0.05 * s, capsule(P(e * 0.36, 1.86, 0), el, 0.125 * s, 0.1 * s), capsule(el, ha, 0.12 * s, 0.065 * s), ellipsoid(0.065 * s, 0.075 * s, 0.065 * s, ha));
  const L = kind === 0 ? arm(1, P(0.52, 1.45, -0.16), P(0.5, 1.5, -0.45)) : kind === 1 ? arm(1, P(0.62, 2.1, -0.05), P(0.52, 2.55, -0.18)) : arm(1, P(0.46, 1.42, -0.12), P(0.12, 1.48, -0.36)), R2 = kind === 0 || kind === 3 ? arm(-1, P(-0.46, 1.42, -0.12), P(-0.12, 1.48, -0.36)) : arm(-1, P(-0.5, 1.42, 0.02), P(-0.46, 1.08, -0.18));
  const head0 = smooth(0.04 * s, ellipsoid(0.155 * s, 0.2 * s, 0.18 * s, P(0, 2.34, -0.03)), cylinder(0.09 * s, 0.3 * s, P(0, 1.98, 0)), ellipsoid(0.03 * s, 0.06 * s, 0.05 * s, P(0, 2.32, -0.2))), hood = smooth(0.05 * s, ellipsoid(0.2 * s, 0.25 * s, 0.2 * s, P(0, 2.37, 0.05)), cylinder(0.29 * s, 0.3 * s, P(0, 1.92, 0.05), 0.16 * s)), head = kind === 2 ? head0 : union(head0, both(hood, (_x, _y, z) => -0.07 * s - z)), fall: Sdf = headless ? () => 9 : head;
  const f = rotate(smooth(0.05 * s, robe, cloak, L, R2, fall), 'y', turn), k = kit(b, union(f, box(w * 0.7, base, w * 0.7)), h / 3.6), tone = gold ? c : times(c, 1.12), rain = b.seed % 29;
  paintSurface(b, f, [-w * 0.55, base, -w * 0.5], [w * 0.55, h + 0.05, w * 0.5], { spacing: 0.082 * s ** 0.8, coats: COATS_THIN, flow: [0.06, -1, 0.03], shade: union(f, box(w * 0.7, base, w * 0.7)), colour: (p, n) => { const v = noise3(p[0] * 5 + rain, p[1] * 1.1, p[2] * 5), under = n[1] < -0.15 ? 0.72 : 1, q = times(mix3(times(tone, 0.72), times(tone, 1.14), v), under); return gold ? mix3(q, [0.36, 0.55, 0.47], clamp(v * 1.9 - 0.8)) : mix3(q, n[1] > 0.55 ? [0.6, 0.62, 0.45] : [0.35, 0.36, 0.33], n[1] > 0.55 ? 0.35 : clamp(v - 0.65)); } });
  const T = spinY(turn), Q = (x: number, y: number, z: number): Vec3 => { const p = T([x * s, 0, z * s]); return [p[0], base + y * s, p[2]]; };
  if (!headless && kind !== 2) for (const e of [-1, 1]) mark(k, Q(e * 0.06, 2.36, -0.215), [0, 0, -1], [1, 0, 0], 0.032 * s, 0.016 * s, times(tone, 0.35), { hard: 13 });
  if (kind === 0) { pole(k, Q(0.5, 0, -0.45), Q(0.5, 2.75, -0.45), 0.035 * s, times(tone, 0.95)); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; mark(k, plus(Q(0.5, 2.8, -0.47), [cos(a) * 0.12 * s, sin(a) * 0.12 * s, 0]), [0, 0, -1], [-sin(a), cos(a), 0], 0.05 * s, 0.025 * s, tone, { hard: 13 }); mark(k, plus(Q(0.5, 2.8, -0.43), [cos(a) * 0.12 * s, sin(a) * 0.12 * s, 0]), [0, 0, 1], [-sin(a), cos(a), 0], 0.05 * s, 0.025 * s, tone, { hard: 13 }); } }
  else if (kind === 1) { const p = Q(0.52, 2.72, -0.18); lump(k, p, [0.09 * s, 0.13 * s, 0.09 * s], b.stuff('light'), { n: 10, ...(isLit(b) ? { mark: { glow: 150 } } : {}) }); if (isLit(b)) shine(k, p, [() => glow(b, p, 0.6 * s, FLAME, 25, 0.5)]); }
  else for (const e of [-1, 1]) mark(k, Q(e * 0.11, 1.56, -0.47), unit([e * 0.25, 0.75, -0.6]), [1, e * 0.2, 0], 0.12 * s, 0.15 * s, times(tone, 1.2), { hard: 14 });
  // Plinth: a step, a die with something written on it, a cornice.
  const pw = w * 0.36; block(k, [0, -0.12, 0], w * 0.5, base * 0.24 + 0.12, w * 0.5, times(gold ? b.stuff('stone') : c, 0.96), { fine: 0.38, moss: 0.6, wild: 0.4 }); const st = gold ? b.stuff('stone') : c;
  boxed(k, pw, pw, 0, base * 0.6, (q) => stones(k, q, { h: base * 0.3, l: 0.44, c: st, wild: 0.08, moss: 0.25 }), [0, base * 0.24, 0]); block(k, [0, base * 0.84, 0], pw + 0.07, base * 0.16, pw + 0.07, times(st, 1.08), { fine: 0.32, wild: 0.08 });
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - (j === 3 ? 3 : 0); i++) mark(k, [pw * 0.62 - i * pw * 0.23, base * (0.7 - j * 0.1), -pw - 0.035], [0, 0, -1], [1, 0, 0], pw * 0.085, 0.011, times(st, 0.38), { hard: 13 });
  if (headless) { rubble(b, [w * 0.35, 0, -w * 0.3], 0.35, 6, 0.2, c); lump(k, [-w * 0.42, 0.14, -w * 0.4], [0.15 * s, 0.14 * s, 0.19 * s], tone, { n: 14 }); }
  tufts(k, [0, 0, 0], [w * 0.52, 0, w * 0.52], 20, 0.2);
};

const fence: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), k = kit(b, () => 9, w / 8, 0, 0.5), r = k.r, kind = abs(b.seed) % 3, ruin = amount(b, 'ruin', 'broken'), n = max(2, round(w / (kind === 2 ? 2 : 1.6))), grey = mix3(c, [0.56, 0.53, 0.48], 0.35), wr = (i: number): number => (i / n - 0.5) * (w - 0.16);
  for (let i = 0; i <= n; i++) { const lean = (ruin * 0.5 + 0.04) * (r() - 0.5); pole(k, [wr(i), -0.25, 0], [wr(i) + lean, h * (0.95 + 0.1 * r()), lean * 0.7], kind === 1 ? 0.045 : 0.07, grey, 0.06); }
  if (kind === 0) for (let i = 0; i < n; i++) for (const y of [0.34, 0.62, 0.88]) { if (r() < ruin * 0.6) continue; const drop = r() < ruin * 0.5 ? h * 0.35 : 0; beam(k, [wr(i) - 0.12, h * y + 0.03 * (r() - 0.5), -0.05], [wr(i + 1) + 0.12, h * y - drop + 0.03 * (r() - 0.5), -0.05], 0.05, 0.11, grey, { long: 0.7 }); }
  else if (kind === 1) { // Wattle: rods woven in and out of the stakes.
    const rows = round((h * 0.88) / (0.062 * k.g)); for (let i = 0; i < n * 3; i++) { const x = ((i + 0.5) / (n * 3) - 0.5) * (w - 0.1); rod(k, [x, -0.1, 0], [x, h * 1.02, 0], 0.028, grey, 2); } for (let j = 0; j < rows; j++) { const y = 0.05 + (j / rows) * h * 0.88; for (let i = 0; i < n * 3; i++) { if (r() < ruin * 0.6 * (y / h)) continue; const x = ((i + 0.5) / (n * 3) - 0.5) * (w - 0.1), e = (i + j) % 2 ? 1 : -1, l = w / n / 3; for (const q of [-1, 1]) mark(k, [x, y + 0.02 * (r() - 0.5), e * 0.035 + q * 0.02], unit([0, 0.35, q]), [1, 0.05 * (r() - 0.5), 0], l * 0.66, 0.036, vary(r, j % 5 === 2 ? b.stuff('bark') : mix3(b.stuff('reed'), c, 0.5), 0.17), { hard: 12 }); } } }
  else { for (const y of [0.3, 0.76]) for (let i = 0; i < n; i++) beam(k, [wr(i), h * y, 0.03], [wr(i + 1), h * y, 0.03], 0.045, 0.08, grey, { ends: false, long: 0.8 }); const m = round(w / (0.17 * k.g)); for (let i = 0; i < m; i++) { if (r() < ruin * 0.5) continue; const x = ((i + 0.5) / m - 0.5) * (w - 0.06), top = h * (0.94 + 0.08 * r()), lean = (0.03 + ruin * 0.3) * (r() - 0.5), pw = (w / m) * 0.7, tone = vary(r, grey, 0.14); for (const e of [-1, 1]) { slat(k, [x + (lean * top) / 2, top / 2 - 0.02, -0.015 + e * 0.014], [0, 0, e], unit([lean, 1, 0]), top * 0.94, pw, tone); mark(k, [x + lean * top, top - 0.035, -0.015 + e * 0.015], [0, 0, e], UP, 0.09, pw * 0.4, times(tone, 1.1), { hard: 14 }); } } }
  tufts(k, [0, 0, 0], [w / 2, 0, 0.12], 40, 0.26);
};

const sign: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), k = kit(b, () => 9, 1, 0, 0.2), r = k.r, kind = b.params['points'] !== undefined ? 0 : abs(b.seed) % 3, grey = mix3(c, [0.56, 0.53, 0.48], 0.2), ink: Vec3 = [0.16, 0.13, 0.12], pale = mix3(c, [0.9, 0.82, 0.66], 0.55), said = text(b, 'bears') ?? text(b, 'mark') ?? String(b.seed), lean = 0.06 * (r() - 0.5);
  // Of metal it is a plate: cast, cut with its words, and set sloping on a stone where you look down to read it.
  if (kind !== 0 && madeOf(b, 'bronze', 'metal', 'iron')) {
    const st = b.stuff('stone'), H = min(1.15, h * 0.5), pw = min(0.62, w * 0.55), n = unit([0, 0.62, -0.78]), up = unit([0, 0.78, 0.62]), mid: Vec3 = [0, H + 0.24, -pw * 0.3], put = (x: number, y: number, out: number): Vec3 => plus(plus([mid[0] + x, mid[1], mid[2]], up, y), n, out), hy = pw * 0.62;
    block(k, [0, -0.15, 0], pw * 1.15, 0.33, pw * 0.95, st, { fine: 0.24, moss: 0.5, wild: 0.3 }); block(k, [0, 0.18, 0], pw * 0.82, H - 0.2, pw * 0.6, times(st, 1.08), { fine: 0.26, moss: 0.15, wild: 0.2 }); lump(k, [0, H + 0.08, pw * 0.2], [pw * 0.72, 0.2, pw * 0.36], times(st, 0.9), { n: 18 });
    const m = 7; for (let i = 0; i < m; i++) { const y = ((i + 0.5) / m - 0.5) * 2 * hy; mark(k, put(0, y, 0), n, [1, 0, 0], pw * 1.02, (hy / m) * 1.6, mix3(c, [1, 0.86, 0.5], 0.12 + 0.4 * (i / m) + 0.12 * r()), { hard: 14 }); }
    for (const e of [-1, 1]) { mark(k, put(e * pw, 0, 0.012), n, up, hy * 1.05, 0.032, mix3(c, [1, 0.9, 0.62], 0.55), { hard: 13 }); mark(k, put(0, e * hy, 0.012), n, [1, 0, 0], pw * 1.05, 0.032, mix3(c, [1, 0.9, 0.62], 0.6), { hard: 13 }); for (const q of [-1, 1]) lump(k, put(e * pw * 0.9, q * hy * 0.86, 0.02), [0.03, 0.03, 0.03], times(c, 0.7), { n: 4 }); }
    const words = said.split(/\s+/).slice(0, 14), lines = min(4, max(2, Math.ceil(words.length / 3))); for (let j = 0; j < lines; j++) { const row = words.slice(Math.floor((j * words.length) / lines), Math.floor(((j + 1) * words.length) / lines)), len = row.reduce((a, x) => a + x.length + 1, -1), step = min(0.105, (pw * 1.62) / max(1, len)); let x = -((len - 1) * step) / 2; for (const word of row) { for (let i = 0; i < word.length; i++) { const p = put(x, hy * (0.62 - (1.24 * (j + 0.5)) / lines + 0.02), 0.016); mark(k, p, n, plus(up, [1, 0, 0], 0.5 * (r() - 0.5)), (hy / lines) * 0.4, 0.012, ink, { hard: 13 }); if (r() < 0.7) mark(k, plus(p, up, (r() - 0.5) * 0.05), n, [1, 0, 0], step * 0.4, 0.01, ink, { hard: 13 }); x += step; } x += step; } }
    tufts(k, [0, 0, 0], [pw * 1.2, 0, pw], 14, 0.2); return;
  }
  pole(k, [0, -0.2, 0], [lean, h * (kind === 2 ? 1.02 : 0.98), 0], 0.055, grey, 0.048); rubble(b, [0, 0, 0], 0.22, 9, 0.12, b.stuff('stone')); tufts(k, [0, 0, 0], [0.22, 0, 0.16], 12, 0.22);
  // Letters: short strokes in lines, as many as there are words to say.
  const write = (p: Vec3, n: Vec3, u: Vec3, wide: number, tall: number, lines: number, col: Vec3): void => { for (let j = 0; j < lines; j++) { const m = 5 + floor(r() * 3), y = tall * (0.5 - (j + 0.5) / lines); for (let i = 0; i < m - (j === lines - 1 ? 2 : 0); i++) { const x = ((i + 0.5) / m - 0.5) * wide, q = plus(plus(p, u, x), UP, y); mark(k, plus(q, n, 0.03), n, r() < 0.5 ? UP : plus(u, UP, r() - 0.5), (tall / lines) * 0.33, 0.011, col, { hard: 13 }); if (r() < 0.75) mark(k, plus(plus(q, n, 0.032), u, 0.012), n, plus(u, UP, r() - 0.5), (wide / m) * 0.36, 0.01, col, { hard: 13 }); } } };
  if (kind === 0) for (let i = 0; i < 2 + (b.seed & 1); i++) { const y = h * (0.86 - i * 0.17), e = i % 2 ? -1 : 1, yaw = 0.25 * (r() - 0.5), u: Vec3 = unit([e, 0.02, yaw]), n = unit(cross(u, UP)), l = w * (0.42 + 0.08 * r()), mid = plus([lean, y, 0], u, l * 0.62), tone = i % 2 ? pale : mix3(c, b.stuff('cloth'), 0.4); for (const s of [-1, 1]) { const nn = times(n, s), p = plus(mid, nn, 0.07); for (const q of [-1, 1]) slat(k, plus(p, UP, q * 0.043), nn, u, l * 1.5, 0.09, tone); for (const q of [-1, 1]) mark(k, plus(plus(p, u, l * 0.78), UP, q * 0.03), nn, plus(u, UP, -q * 0.7), 0.075, 0.035, tone, { hard: 14 }); write(plus(p, u, -0.02), nn, times(u, -s), l * 1.1, 0.12, 1, i % 2 ? ink : [0.93, 0.9, 0.8]); } }
  else {
    const y = h * (kind === 1 ? 0.74 : 0.66), bh = h * 0.27, z = kind === 1 ? -0.075 : 0; if (kind === 2) { beam(k, [-w * 0.1, h * 0.93, 0], [w * 0.52, h * 0.93, 0], 0.05, 0.06, grey); beam(k, [lean, h * 0.78, 0], [w * 0.24, h * 0.91, 0], 0.035, 0.04, grey); for (const x of [0.12, 0.44]) rod(k, [w * x, h * 0.91, 0], [w * x, y + bh / 2, 0], 0.008, IRON, 1); }
    const cx = kind === 2 ? w * 0.28 : lean * 0.7, bw = kind === 2 ? w * 0.46 : w * 0.94; for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) slat(k, [cx, y + ((i + 0.5) / 4 - 0.5) * bh, z + s * 0.022], [0, 0, s], [1, 0, 0], bw, bh / 4 * 1.02, pale); for (const e of [-1, 1]) { mark(k, [cx + e * (bw / 2 - 0.02), y, z + s * 0.03], [0, 0, s], UP, bh * 0.52, 0.022, times(c, 0.75), { hard: 14 }); mark(k, [cx, y + e * (bh / 2 - 0.01), z + s * 0.031], [0, 0, s], [1, 0, 0], bw * 0.5, 0.02, times(c, 0.75), { hard: 14 }); } }
    if (kind === 1) { write([cx, y, z - 0.025], [0, 0, -1], [-1, 0, 0], bw * 0.8, bh * 0.76, 3, ink); pitched(k, { turn: 1, c: [cx, 0, z * 0.5], y: y + bh * 0.52, half: 0.12, long: bw * 0.56, rise: 0.07, kind: 'shingle', colour: c, wood: c }); } else for (const s of [-1, 1]) glyph(k, null, [cx, y - 0.02, z + s * 0.03 - s * 0.03], [0, 0, s], bh * 0.62, said, b.stuff('cloth'), false);
  }
};

// ── things that float ───────────────────────────────────────────────────────────────────

/** The lines of a hull: how wide it is and how high its edge runs, bow at -z. u goes -1 at the bow to 1 at the stern. */
interface Lines { readonly w: number; readonly l: number; readonly wide: (u: number) => number; readonly edge: (u: number) => number; readonly keel: (u: number) => number; readonly round: number }
const hullAt = (h: Lines, e: number, z: number, q: number, inset = 0): Vec3 => { const u = clamp((2 * z) / h.l, -1, 1), k = h.keel(u); return [e * max(0, (h.wide(u) - inset) * clamp(q, 0, 1) ** h.round), k + (h.edge(u) - k) * q + inset * 0.6 * (1 - q), z]; };
/** Strakes along a hull, each lapping the one below. */
function planking(k: Kit, h: Lines, e: number, w: number, c: (q: number, z: number) => Vec3, inside = false, hole?: (z: number, q: number) => boolean): void {
  const deep = h.edge(0) - h.keel(0), girth = hypot(h.wide(0), deep) * 1.1, rows = max(3, round(girth / (w * k.g))), n = round(h.l / (0.62 * k.g)), inset = inside ? 0.06 : 0;
  for (let j = 0; j < rows; j++) { const q = (j + 0.5) / rows; for (let i = 0; i < n; i++) {
    const z = ((i + 0.5 + (j & 1) * 0.5) / n - 0.5) * h.l; if (abs(z) > h.l / 2 - 0.05 || hole?.(z, q)) continue;
    const p = hullAt(h, e, z, q, inset), a = hullAt(h, e, z + 0.08, q, inset), a0 = hullAt(h, e, z - 0.08, q, inset), t = hullAt(h, e, z, min(1, q + 0.04), inset), t0 = hullAt(h, e, z, max(0, q - 0.04), inset), run = unit(plus(a, a0, -1)), up = plus(t, t0, -1); let nn = unit(cross(run, up)); if (nn[0] * e < 0) nn = times(nn, -1); if (inside) nn = times(nn, -1);
    const wide = max(0.03, hypot(...plus(hullAt(h, e, z, (j + 1) / rows, inset), hullAt(h, e, z, j / rows, inset), -1)) / 2), tone = vary(k.r, c(q, z), 0.1, 0.015), end = h.l / 2 - abs(z), long = min((h.l / n) * 0.72, end * 1.05 + 0.04);
    mark(k, plus(p, nn, -0.06), nn, run, long * 0.8, wide * 1.15, times(tone, 0.6), { hard: 12 }, p); mark(k, plus(p, nn, 0.006), nn, run, long, wide * 1.08, tone, { hard: 13 }); if (k.g < 1.8) mark(k, plus(plus(p, up, hypot(...up) > 0 ? (-wide * 0.86) / hypot(...up) : 0), nn, 0.014), nn, run, long * 0.95, wide * 0.13, times(tone, 0.45), { hard: 9, alpha: 0.85 });
  } }
}
/** The rail along the top of a hull's side. */
function gunwale(k: Kit, h: Lines, e: number, w: number, t: number, c: Vec3, lift = 0, on: (z: number) => boolean = () => true): void { const n = max(6, round(h.l / (0.55 * max(1, k.g)))); for (let i = 0; i < n; i++) { const a = hullAt(h, e, (i / n - 0.5) * h.l, 1), z = hullAt(h, e, ((i + 1) / n - 0.5) * h.l, 1); if (on((a[2] + z[2]) / 2)) beam(k, plus(a, UP, lift), plus(z, UP, lift), w, t, c, { ends: false, long: 1 }); } }

const boat: Painter = (b) => {
  const [w, h, l] = b.size, c = b.stuff(), sail = b.params['sail'], broken = amount(b, 'broken', 'ruin'), paint = mix3(SHUTTERS[abs(b.seed) % 4]!, c, 0.25), k = kit(b, () => 9, (w * l) / 8.3, -1, 0.45), pale = mix3(c, [0.8, 0.72, 0.58], 0.35), wood = times(c, 1.1);
  const hull: Lines = { w, l, round: 0.55, wide: (u) => (w / 2 - 0.04) * (u < 0 ? 1 - abs(u) ** 2.3 : 1 - 0.42 * u ** 2.6), edge: (u) => h * (0.62 + (u < 0 ? 0.36 : 0.16) * u * u), keel: (u) => (u < -0.7 ? h * 1.2 * (-u - 0.7) ** 1.6 : 0) + 0.02 };
  const gone = broken ? (z: number, q: number): boolean => noise3(z * 1.4 + b.seed % 9, q * 2.4, 2) < broken * 0.6 && q > 0.25 : undefined;
  for (const e of [-1, 1]) { planking(k, hull, e, 0.13, (q) => (q > 0.84 ? paint : q < 0.36 ? times(c, 0.62) : c), false, gone); planking(k, hull, e, 0.17, () => times(pale, 0.8), true, gone); gunwale(k, hull, e, 0.09, 0.055, wood, 0.02, (z) => !gone?.(z, 0.95)); }
  const bow = hullAt(hull, 0, -l / 2, 1); beam(k, [0, 0, -l * 0.41], [0, h * 0.35, -l * 0.48], 0.07, 0.1, wood, { up: [0, 0, -1] }); beam(k, [0, h * 0.3, -l * 0.475], [0, h * 1.04, -l * 0.5], 0.07, 0.1, wood, { up: [0, 0, -1] }); beam(k, [0, 0.0, -l * 0.42], [0, 0.0, l * 0.49], 0.07, 0.07, times(c, 0.6), { ends: false });
  // The transom, and the ring a line goes through.
  const tw = hull.wide(1), ty = hull.edge(1); for (const s of [-1, 1]) for (let i = 0; i < (broken > 0.4 ? 2 : 4); i++) { const q = (i + 0.5) / 4; slat(k, [0, 0.05 + (ty - 0.05) * q, l / 2 - 0.03 + s * 0.02], [0, 0, s], [1, 0, 0], 2 * tw * q ** 0.55, ((ty - 0.05) / 4) * 1.05, s > 0 && i === 3 ? paint : c); }
  for (let i = 0; i < 8; i++) { const t = i / 7, z = (t - 0.5) * l * 0.8; for (const e of [-1, 1]) for (const [q0, q1] of [[0.25, 0.6], [0.6, 0.96]] as const) beam(k, hullAt(hull, e, z, q0, 0.09), hullAt(hull, e, z, q1, 0.09), 0.045, 0.045, times(c, 0.85), { ends: false }); }
  for (let i = 0; i < 4; i++) slat(k, [(i - 1.5) * 0.15, 0.17, 0.1], UP, [0, 0, 1], l * 0.62, 0.14, times(pale, 0.85));
  for (const [z, y] of [[-0.2, 0.44], [0.14, 0.42], [0.42, 0.47]] as const) { const hw = hull.wide(z * 2) * 0.93; for (const q of [-1, 1]) slat(k, [0, h * y, z * l + q * 0.075], UP, [1, 0, 0], hw * 2, 0.15, wood); mark(k, [0, h * y - 0.03, z * l - 0.155], [0, 0, -1], [1, 0, 0], hw, 0.03, times(c, 0.8), { hard: 13 }); }
  // Oars shipped along the thwarts, a coil in the bow, a bailer, a net.
  const oars = typeof b.params['oars'] === 'number' ? 0 : 1; if (oars) for (const e of [-1, 1]) { const x = e * w * 0.18; pole(k, [x, h * 0.47, l * 0.4], [x + e * 0.05, h * 0.62, -l * 0.26], 0.026, pale); for (const s of [-1, 1]) mark(k, [x + e * 0.06, h * 0.64 + s * 0.008, -l * 0.33], [0, s, 0], [0, 0.05, 1], 0.32, 0.065, mix3(pale, paint, 0.25), { hard: 14 }); }
  for (let q = 0; q < 2; q++) for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; b.cloud.push(plus([0, h * 0.42 + q * 0.04, -l * 0.31], n, 0.15 - q * 0.02), facing(UP, [-sin(a), 0, cos(a)]), [0.045, 0.017, 0.017], vary(k.r, ROPE, 0.14), 1, { kind: KIND.CORE, hard: 13 }); } hung(k, [0, h * 0.44, -l * 0.33], plus(bow, [0, 0.06, 0.02]), 0.05, 0.016, ROPE);
  for (let i = 0; i < 10; i++) lump(k, [(k.r() - 0.5) * w * 0.4, 0.24 + 0.07 * k.r(), l * (0.26 + 0.1 * k.r())], [0.09, 0.05, 0.08], i % 4 ? [0.36, 0.42, 0.4] : [0.76, 0.5, 0.26], { n: 6 });
  if (sail) {
    const H = max(3.1, l * 0.72), z = -l * 0.12, cloth = typeof sail === 'string' && STUFFS.has(sail) ? b.stuff(sail) : mix3(b.stuff('cloth'), [0.9, 0.84, 0.7], b.seed & 1 ? 0.75 : 0.1); pole(k, [0, 0.1, z], [0, H, z], 0.052, wood, 0.034); for (const e of [-1, 1]) hung(k, [0, H * 0.95, z], hullAt(hull, e, z + 0.35, 1), 0.02, 0.01, ROPE); hung(k, [0, H * 0.95, z], plus(bow, UP, 0.08), 0.02, 0.01, ROPE);
    b.part('sail', [0, 0, z]); const y0 = h * 1.0, y1 = H * 0.93, reach = l * 0.5; rod(k, [0, y0, z + 0.03], [0.1, y0 - 0.05, z + reach], 0.026, wood); rod(k, [0, y0 + (y1 - y0) * 0.72, z + 0.03], [0.06, H * 1.08, z + reach * 0.62], 0.022, wood);
    // A gaff sail, sewn in cloths, drawing a little.
    sheet(b, (u, v) => { const top = u * 0.62 * reach, foot = u * reach, zz = foot + (top - foot) * v, yt = y0 + (y1 - y0) * 0.72 + u * (H * 1.06 - (y0 + (y1 - y0) * 0.72)), y = y0 + 0.03 + (yt - y0 - 0.03) * v; return [0.3 * sin(u * PI) * sin(0.35 + v * 2.3) + 0.08 * u, y, z + 0.05 + zz]; }, { spacing: 0.13, hard: 12, sway: (u) => 4 + 9 * u, colour: (u, v) => times(cloth, (abs(((u * 6) % 1) - 0.5) > 0.43 ? 0.82 : 1) * (0.92 + 0.12 * noise3(u * 7, v * 9, 1))) });
  }
};
const STUFFS: ReadonlySet<string> = new Set(['cloth', 'leather', 'hide', 'leaf', 'petal', 'reed', 'snow', 'salt', 'light', 'feather', 'ember', 'slate', 'plaster', 'grain']);

const ship: Painter = (b) => {
  const [w, h, l] = b.size, c = b.stuff(), broken = amount(b, 'broken', 'ruin'), lit = isLit(b) && broken < 0.3, deck = h * 0.215, hw = w / 2, k = kit(b, union(box(w * 0.86, deck - 0.05, l * 0.72, [0, 0, 0.2])), (w * l) / 62, -1, 0.75), dark = times(c, 0.6), trim = mix3(b.stuff('bronze'), b.stuff('grain'), 0.4), paint = SHUTTERS[abs(b.seed) % 4]!, wood = times(c, 1.12), lights: (() => void)[] = [];
  const hull: Lines = { w, l, round: 0.42, wide: (u) => (hw - 0.05) * (u < 0 ? 1 - abs(u) ** 2.7 : 1 - 0.36 * u ** 2.4), edge: (u) => deck + 0.72 + (u < 0 ? 0.95 * u * u : 0) + 1.55 * clamp((u - 0.42) * 9), keel: (u) => (u < -0.62 ? 5.4 * (-u - 0.62) ** 1.7 : 0) };
  const gone = broken ? (z: number, q: number): boolean => q > 0.18 && noise3(z * 0.55 + b.seed % 9, q * 2.2, 2) < broken * 0.68 : undefined;
  for (const e of [-1, 1]) {
    planking(k, hull, e, 0.3, (q, z) => (q > 0.9 ? paint : q < 0.34 ? mix3(dark, [0.2, 0.26, 0.24], 0.4) : abs(q - 0.64) < 0.045 ? times(dark, 0.8) : z > l * 0.21 && q > 0.72 ? mix3(c, paint, 0.35) : c), false, gone); planking(k, { ...hull, keel: () => deck }, e, 0.36, () => times(c, 0.75), true, gone);
    gunwale(k, hull, e, 0.17, 0.12, wood, 0.03, (z) => !gone?.(z, 0.95)); for (const q of [0.62, 0.78]) { const n = 14; for (let i = 1; i < n - 1; i++) { const z0 = (i / n - 0.5) * l, z1 = ((i + 1) / n - 0.5) * l; if (!gone?.((z0 + z1) / 2, q)) beam(k, plus(hullAt(hull, e, z0, q), [e * 0.04, 0, 0]), plus(hullAt(hull, e, z1, q), [e * 0.04, 0, 0]), 0.1, 0.13, dark, { ends: false, long: 1.3 }); } }
    if (broken) for (let i = 0; i < 11; i++) { const z = ((i + 0.5) / 11 - 0.5) * l * 0.88; let was = hullAt(hull, e, z, 0.05, 0.1); for (const q of [0.35, 0.65, 0.98]) { const p = hullAt(hull, e, z, q, 0.1); beam(k, was, p, 0.16, 0.18, times(c, 0.7), { ends: q > 0.9 }); was = p; } }
  }
  const z0 = -l / 2, zs = l / 2, step = 0.21 * l; beam(k, [0, 0.55, z0 + 1.35], [0, hull.edge(-1) + 0.5, z0 - 0.02], 0.2, 0.3, dark, { up: [0, 0, -1] }); beam(k, [0, 0.0, z0 + 3], [0, 0.0, zs - 0.1], 0.24, 0.24, dark, { long: 1.3 });
  // Decks: the waist, and a raised one aft with the cabin under it.
  const on = (x: number, z: number): boolean => abs(x) > hull.wide((2 * z) / l) - 0.1, aft = deck + 1.5; boards(k, lid(hw, l / 2, deck), { w: 0.26, c: mix3(c, [0.72, 0.66, 0.56], 0.35), hole: (s, t) => on(hw - s, t - l / 2) || t - l / 2 > step + 0.1 || (broken > 0 && noise3(s, t * 0.6, 3) < broken * 0.45), long: 1.2 }); boards(k, flat([hw, aft, step], [-1, 0, 0], [0, 0, 1], w, l / 2 - step), { w: 0.26, c: mix3(c, [0.72, 0.66, 0.56], 0.3), hole: (s, t) => on(hw - s, t + step), long: 1.2 });
  const bulk = hull.wide((2 * step) / l) - 0.08, bf = flat([bulk, deck, step], [-1, 0, 0], UP, bulk * 2, 1.5); boards(k, bf, { w: 0.22, c, hole: any(rect(bulk, 0, 0.8, 1.3), rect(bulk * 0.42, 0.55, 0.5, 0.5), rect(bulk * 1.58, 0.55, 0.5, 0.5)) }); lights.push(...door(k, bf, bulk, 0.8, 1.3, { c: paint, frame: dark })); for (const q of [0.42, 1.58]) lights.push(...pane(k, bf, bulk * q, 0.55, 0.5, 0.5, { frame: dark, lit }));
  for (let i = 0; i < 7; i++) { const x = (i / 6 - 0.5) * bulk * 1.9; if (abs(x) < 0.4) continue; rod(k, [x, aft, step + 0.05], [x, aft + 0.72, step + 0.05], 0.035, trim, 1); } beam(k, [-bulk, aft + 0.74, step + 0.05], [bulk, aft + 0.74, step + 0.05], 0.1, 0.08, wood);
  // The stern: a flat face with a row of lit panes and a carved head.
  const tw = hull.wide(1), ty = hull.edge(1), tf = flat([-tw, 0.6, zs - 0.03], [1, 0, 0], UP, tw * 2, ty - 0.55), cut = (s: number, t: number): boolean => abs(s - tw) > tw * clamp((t + 0.6) / ty) ** 0.42 - 0.03, wy = deck + 0.62 - 0.6; boards(k, tf, { w: 0.27, c, along: true, hole: (s, t) => cut(s, t) || [-0.62, 0, 0.62].some((q) => rect(tw + q * tw, wy, 0.62, 0.72)(s, t)) || (broken > 0 && noise3(s * 1.2, t, 4) < broken * 0.4) }); for (const q of [-0.62, 0, 0.62]) lights.push(...pane(k, tf, tw + q * tw, wy, 0.62, 0.72, { frame: trim, lit, bars: 2 })); for (const [t, q] of [[wy - 0.2, 0.9], [wy + 0.98, 0.95], [ty - 0.62, 1]] as const) beam(k, plus(tf.at(tw - tw * q, t).p, [0, 0, 1], 0.05), plus(tf.at(tw + tw * q, t).p, [0, 0, 1], 0.05), 0.12, 0.13, trim, { long: 0.8 });
  beam(k, [0, -0.02, zs + 0.13], [0, ty - 0.9, zs + 0.1], 0.13, 0.42, dark, { up: [0, 0, 1] }); const lan: Vec3 = [0, ty + 0.55, zs + 0.05]; rod(k, [0, ty, zs - 0.05], [0, ty + 0.35, zs + 0.05], 0.04, IRON); lump(k, plus(lan, UP, 0.23), [0.17, 0.07, 0.17], trim, { n: 7 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; rod(k, plus(lan, [cos(a) * 0.12, -0.18, sin(a) * 0.12]), plus(lan, [cos(a) * 0.14, 0.18, sin(a) * 0.14]), 0.016, trim, 1); } if (lit) lights.push(() => { b.cloud.push(lan, [0, 0, 0, 1], [0.07, 0.1, 0.07], [1, 0.85, 0.52], 1, { kind: KIND.CORE, hard: 9, glow: 255 }); glow(b, lan, 1.5, FLAME, 30, 0.8); });
  // Hatch, casks, a boat's worth of rope, the wheel.
  for (let i = 0; i < 4; i++) slat(k, [(i - 1.5) * 0.35, deck + 0.24, 0.2], UP, [0, 0, 1], 1.7, 0.34, dark); for (const e of [-1, 1]) { beam(k, [e * 0.76, deck + 0.12, -0.7], [e * 0.76, deck + 0.12, 1.1], 0.1, 0.26, c); beam(k, [-0.76, deck + 0.12, 0.2 + e * 0.9], [0.76, deck + 0.12, 0.2 + e * 0.9], 0.1, 0.26, c); }
  for (const [x, z] of [[-1.5, 2.2], [-1.45, 2.95], [1.55, -1.9]] as const) { boards(k, lathe([[0.24, 0], [0.31, 0.36], [0.25, 0.72]], [x, deck, z]), { w: 0.17, c: times(c, 0.95), bare: true }); for (const y of [0.14, 0.58]) for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus([x, deck + y, z], n, 0.3), n, [-sin(a), 0, cos(a)], 0.13, 0.025, IRON, { hard: 13 }); } mark(k, [x, deck + 0.71, z], UP, [1, 0, 0], 0.23, 0.23, times(c, 1.2), { hard: 14 }); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, p: Vec3 = [cos(a) * 0.42, aft + 0.85 + sin(a) * 0.42, step + 1.5]; for (const s of [-1, 1]) mark(k, plus(p, [0, 0, s * 0.03]), [0, 0, s], [-sin(a), cos(a), 0], 0.14, 0.04, wood, { hard: 13 }); if (i % 2) rod(k, [0, aft + 0.85, step + 1.5], [cos(a) * 0.58, aft + 0.85 + sin(a) * 0.58, step + 1.5], 0.02, wood, 1); } beam(k, [0, aft, step + 1.62], [0, aft + 0.95, step + 1.62], 0.16, 0.16, dark);
  // Masts, yards, and what holds them up. Straight lines cost one stroke a metre.
  const line = (a: Vec3, z: Vec3, r = 0.017): void => rod(k, a, z, r, [0.3, 0.25, 0.2], max(1, round(hypot(...plus(z, a, -1)) / (1.1 * max(1, k.g))))), masts: readonly (readonly [number, number, number])[] = [[-l * 0.24, h * 0.9, 0.86], [l * 0.045, h, 1], [l * 0.33, h * 0.8, 0.6]], furled = text(b, 'sail') === 'furled' || b.params['sail'] === false || broken > 0 || /still|moored|aground|out|anchored/.test(b.state), sail = b.params['sail'], cloth = mix3(typeof sail === 'string' && STUFFS.has(sail) ? b.stuff(sail) : b.stuff('cloth'), [0.92, 0.87, 0.75], typeof sail === 'string' && STUFFS.has(sail) ? 0 : 0.78), sails: (() => void)[] = [];
  masts.forEach(([z, top, big], i) => {
    const foot = z > step ? aft : deck, snapped = broken > 0.3 && i !== 1 ? foot + (top - foot) * 0.36 : top; pole(k, [0, foot - 0.3, z], [0, snapped, z + (snapped - foot) * 0.025], 0.17 * big ** 0.5, wood, snapped === top ? 0.08 : 0.15); lashing(k, [0, foot + (top - foot) * 0.3, z + 0.06], 0.17, 4);
    if (snapped !== top) { beam(k, [0.2, snapped - 0.2, z], [e2(i) * hw * 1.05, foot + 0.75, z + 1.7], 0.2, 0.2, wood); return; }
    const Y = (t: number): number => foot + (top - foot) * t, X = z + (top - foot) * 0.012;
    for (const e of [-1, 1]) { const rail = hullAt(hull, e, z + 0.5, 1), cap: Vec3 = [e * 0.12, Y(0.66), X]; for (let q = 0; q < 4; q++) line(plus(rail, [0, 0, (q - 1.2) * 0.42]), cap); if (k.g < 1.8) for (let q = 1; q < 7; q++) { const t = q / 8, a = mix3(plus(rail, [0, 0, -0.5]), cap, t), d = mix3(plus(rail, [0, 0, 0.75]), cap, t); line(a, d, 0.012); } line([0, Y(0.97), X], hullAt(hull, e, z + 1.5, 1)); }
    // A top for the watch.
    if (i < 2) { for (let q = 0; q < 10; q++) { const a = (q / 10) * TAU, o: Vec3 = [cos(a), 0, sin(a)], p: Vec3 = [0, Y(0.66), X]; mark(k, plus(plus(p, o, 0.32), UP, 0.03), UP, o, 0.26, 0.15, c, { hard: 13 }); mark(k, plus(plus(p, o, 0.32), UP, -0.03), DOWN, o, 0.26, 0.15, dark, { hard: 13 }); mark(k, plus(plus(p, o, 0.5), UP, 0.16), o, UP, 0.15, 0.13, c, { hard: 14 }); } }
    const yards: readonly (readonly [number, number])[] = i === 2 ? [[0.36, 0.62]] : [[0.32, 1], [0.7, 0.72]];
    yards.forEach(([t, wide], j) => {
      const yy = Y(t + 0.24), hy = hw * 1.28 * wide * big ** 0.5, zz = X - 0.24; pole(k, [-hy, yy, zz], [hy, yy, zz], 0.07, wood, 0.07); for (const e of [-1, 1]) { line([e * hy * 0.95, yy, zz], [0, Y(min(0.98, t + 0.36)), X]); line([e * hy * 0.98, yy, zz], hullAt(hull, e, min(z + 3.2, l * 0.46), 1), 0.012); }
      const drop = (top - foot) * (j ? 0.3 : 0.31) * (i === 2 ? 0.85 : 1);
      if (furled) for (let q = 0; q < 11; q++) { const x = ((q + 0.5) / 11 - 0.5) * hy * 1.86; lump(k, [x, yy - 0.09, zz - 0.09], [hy * 0.11, 0.12 + 0.02 * (q % 2), 0.13], cloth, { n: 7, turn: 0 }); if (q % 2) mark(k, [x, yy - 0.05, zz - 0.23], [0, 0, -1], UP, 0.14, 0.02, ROPE, { hard: 13 }); }
      else sails.push(() => { const mark4 = kindOf(b.seed); sheet(b, (u, v) => { const half = hy * (0.92 + 0.1 * v), belly = sin(min(1, 0.12 + v) * PI * 0.92) * sin(u * PI) * hy * 0.42; return [(u - 0.5) * 2 * half, yy - 0.06 - v * drop - 0.16 * sin(u * PI) * -v * 0.8, zz - 0.06 - belly]; }, { spacing: 0.3, hard: 12, sway: (u, v) => 5 * sin(u * PI) * v, colour: (u, v) => { const seam = abs(((u * 7) % 1) - 0.5) > 0.44 ? 0.86 : 1, m = i === 1 && j === 0 && mark4(u, v) ? b.stuff('cloth') : cloth; return times(m, seam * (0.93 + 0.1 * noise3(u * 6, v * 8, i + j))); } }); for (const e of [-1, 1]) line([e * hy * 1.0, yy - 0.05 - drop, zz - 0.1], hullAt(hull, e, z - 0.6, 1), 0.012); });
    });
    sheet(b, (u, v) => [0.05 + u * 0.95 * big, top + 0.12 - v * 0.26 * (1 - u * 0.7) - u * 0.12, X + 0.1 * sin(u * 7) * u], { spacing: 0.14, colour: b.stuff('cloth'), hard: 12, sway: (u) => u * 80 });
  });
  const sp: Vec3 = [0, hull.edge(-1) + 1.35, z0 - l * 0.13]; pole(k, [0, hull.edge(-1) - 0.2, z0 + 1], sp, 0.13, wood, 0.07); if (broken > 0.3) hung(k, sp, [0.4, hull.edge(-0.6) + 0.3, -l * 0.3], 0.7, 0.02, ROPE); else { line(sp, [0, h * 0.86, -l * 0.24 + 0.1]); line(plus(sp, [0, -0.35, 1.0]), [0, h * 0.62, -l * 0.24]); } if (!furled) sails.push(() => sheet(b, (u, v) => { const a = plus(sp, [0, 0.1, 0.4]), t: Vec3 = [0, h * 0.72, -l * 0.24 - 0.2], q: Vec3 = [hw * 0.42, hull.edge(-0.5) + 0.7, -l * 0.27]; const p = mix3(a, q, u), z = mix3(p, t, v); return [z[0] + 0.35 * sin(u * PI) * sin(v * 2.6), z[1], z[2]]; }, { spacing: 0.27, hard: 12, colour: times(cloth, 0.97), sway: 6 }));
  for (let i = 0; i < 5; i++) lump(k, [0, hull.edge(-1) + 0.15 - i * 0.2, z0 - 0.18 + i * 0.09], [0.12, 0.13, 0.13], i ? mix3(trim, paint, 0.4) : trim, { n: 8 });
  // An anchor at the cat-head.
  const an = plus(hullAt(hull, 1, -l * 0.36, 0.72), [0.16, 0, 0]); rod(k, plus(an, UP, 0.55), plus(an, DOWN, 0.5), 0.045, IRON); rod(k, plus(an, [0, 0.42, -0.3]), plus(an, [0, 0.42, 0.3]), 0.04, dark); strand(b, [plus(an, [0, -0.2, -0.42]), plus(an, [0, -0.52, -0.2]), plus(an, [0, -0.55, 0.2]), plus(an, [0, -0.2, 0.42])], { r: 0.045, colour: IRON, n: 7 }); line(plus(an, UP, 0.55), plus(hullAt(hull, 1, -l * 0.38, 1), UP, 0.05), 0.03);
  shine(k, [0, deck, zs], lights); if (sails.length) { b.part('sail', [0, deck, 0]); for (const f of sails) f(); }
};
const e2 = (i: number): number => (i ? -1 : 1);
/** What a great sail is painted with. */
const kindOf = (seed: number): ((u: number, v: number) => boolean) => { const q = abs(seed) % 4; return (u, v) => (q === 0 ? abs(hypot((u - 0.5) * 1.5, v - 0.5) - 0.24) < 0.06 : q === 1 ? floor(u * 7) % 2 === 0 : q === 2 ? abs(v - 0.5 - abs(u - 0.5)) < 0.1 : hypot((u - 0.5) * 1.5, v - 0.5) < 0.2); };

// ── wheels and machines ─────────────────────────────────────────────────────────────────

/** A spoked wheel standing in the y-z plane. */
function wheel(k: Kit, at: Vec3, R: number, w: number, spokes: number, c: Vec3, tyre: Vec3, hub: Vec3): void {
  const n = max(12, round((TAU * R) / (0.2 * max(1, k.g)))), sp = PI * R / n; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, o: Vec3 = [0, sin(a), cos(a)], t: Vec3 = [0, cos(a), -sin(a)], tone = vary(k.r, c, 0.12); mark(k, plus(at, o, R), o, t, sp * 1.25, w * 0.55, vary(k.r, tyre, 0.12), { hard: 13 }); mark(k, plus(at, o, R * 0.84), times(o, -1), t, sp * 1.2, w * 0.5, times(tone, 0.8), { hard: 13 }); for (const e of [-1, 1]) mark(k, plus(plus(at, o, R * 0.92), [e, 0, 0], w / 2), [e, 0, 0], t, sp * 1.2, R * 0.095, tone, { hard: 13 }); }
  for (let i = 0; i < spokes; i++) { const a = ((i + 0.3) / spokes) * TAU, o: Vec3 = [0, sin(a), cos(a)]; beam(k, plus(at, o, R * 0.1), plus(at, o, R * 0.86), w * 0.55, max(0.035, R * 0.07), c, { up: [1, 0, 0], ends: false, long: 0.7 }); }
  pole(k, plus(at, [-w * 0.95, 0, 0]), plus(at, [w * 0.95, 0, 0]), R * 0.15, hub);
}

const cart: Painter = (b) => {
  const [w, h, l] = b.size, c = b.stuff(), R = min(h * 0.4, l * 0.24), k = kit(b, box(w * 0.62, 0.1, l * 0.62, [0, R * 1.18, l * 0.14]), (w * l) / 4.2, 0, 0.38), hw = w * 0.31, y = R * 1.18, z0 = -l * 0.14, z1 = l / 2 - 0.06, paint = mix3(c, SHUTTERS[abs(b.seed) % 4]!, 0.35), ruin = amount(b, 'broken', 'ruin'), rise = min(0.42, h - y - 0.05), axle: Vec3 = [0, R, l * 0.16], load = abs(b.seed >> 1) % 4;
  boards(k, lid(hw, (z1 - z0) / 2, y + 0.05, [0, 0, (z0 + z1) / 2]), { w: 0.15, c: times(c, 1.05), bare: true }); coat(k, flat([-hw, y - 0.03, z0], [1, 0, 0], [0, 0, 1], hw * 2, z1 - z0), times(c, 0.5), { gap: 0.25, sink: 0 }); for (const e of [-1, 1]) beam(k, [e * hw * 0.7, y - 0.05, -l / 2 + 0.05], [e * hw * 0.7, y - 0.05, z1], 0.08, 0.1, c);
  // Shafts run forward for whatever pulls it, resting on a prop.
  for (const e of [-1, 1]) beam(k, [e * hw * 0.72, y - 0.04, z0], [e * hw * 0.8, y + 0.04, -l / 2], 0.06, 0.075, times(c, 1.1)); rod(k, [-hw * 0.8, y + 0.02, -l / 2 + 0.06], [hw * 0.8, y + 0.02, -l / 2 + 0.06], 0.028, times(c, 1.1)); rod(k, [hw * 0.8, y, -l / 2 + 0.2], [hw * 0.8, 0, -l / 2 + 0.1], 0.03, c);
  for (const e of [-1, 1]) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { if (ruin && k.r() < ruin * 0.5) continue; slat(k, [e * (hw + 0.02 + s * 0.016), y + 0.14 + i * rise * 0.44, (z0 + z1) / 2], [s, 0, 0], [0, 0, 1], z1 - z0, rise * 0.42, paint); } for (const [z, s] of [[z0, -1], [z0, 1], [z1, -1], [z1, 1]] as const) for (let i = 0; i < 2; i++) slat(k, [0, y + 0.14 + i * rise * 0.44, z + s * 0.016], [0, 0, s], [1, 0, 0], hw * 2, rise * 0.42, times(paint, 0.95));
  for (const e of [-1, 1]) for (const t of [0, 0.5, 1]) beam(k, [e * (hw + 0.05), y - 0.06, z0 + (z1 - z0) * t], [e * (hw + 0.09), y + rise + 0.1, z0 + (z1 - z0) * t], 0.05, 0.06, c);
  const top = y + rise * 0.75, mz = (z0 + z1) / 2, hz = (z1 - z0) / 2; if (load === 0) for (let i = 0; i < 150 / k.g; i++) { const u = k.r() * 2 - 1, v = k.r() * 2 - 1, d = 1 - max(u * u, v * v), n = unit([u * 0.8, 0.9, v * 0.8]); mark(k, [u * hw * 0.98, top - 0.02 + d * 0.36 + 0.05 * k.r(), mz + v * hz * 0.98], n, [k.r() - 0.5, 0.2 * (k.r() - 0.5), k.r() - 0.5], 0.15, 0.026, vary(k.r, times(b.stuff('grain'), 0.75 + 0.45 * k.r()), 0.1), { hard: 11, sway: 3 }); }
  else if (load === 1) for (let i = 0; i < 6; i++) lump(k, [(i % 2 ? 1 : -1) * hw * 0.48, y + 0.23 + (i > 3 ? 0.24 : 0), mz + ((i >> 1) % 2 ? 0.42 : -0.38) * hz * 1.1 + 0.05 * (i % 2)], [hw * 0.48, 0.17, hz * 0.4], mix3(b.stuff('hide'), [0.8, 0.72, 0.56], 0.4), { n: 15 });
  else if (load === 2) for (let i = 0; i < 4; i++) { const p: Vec3 = [(i % 2 ? 1 : -1) * hw * 0.48, y + 0.06, mz + (i > 1 ? 0.46 : -0.46) * hz], r = hw * 0.4; boards(k, lathe([[r * 0.8, 0], [r, 0.24], [r * 0.82, 0.48]], p), { w: 0.11, c: times(c, 1.05), bare: true }); for (const q of [0.09, 0.39]) for (let j = 0; j < 7; j++) { const a = (j / 7) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus(plus(p, n, r * 0.96), UP, q), n, [-sin(a), 0, cos(a)], r * 0.55, 0.018, IRON, { hard: 13 }); } mark(k, plus(p, UP, 0.47), UP, [1, 0, 0], r * 0.8, r * 0.8, times(c, 1.25), { hard: 14 }); }
  else for (let i = 0; i < 26; i++) lump(k, [(k.r() - 0.5) * hw * 1.7, y + 0.12 + 0.24 * k.r(), mz + (k.r() - 0.5) * hz * 1.8], [0.085, 0.075, 0.085], [[0.8, 0.45, 0.16], [0.62, 0.66, 0.28], [0.72, 0.3, 0.2]][i % 3] as unknown as Vec3, { n: 6 });
  rod(k, [-w / 2 + 0.03, R, axle[2]], [w / 2 - 0.03, R, axle[2]], 0.04, IRON); b.part('wheels', axle); const ww = 0.075; for (const e of [-1, 1]) { if (ruin > 0.4 && e < 0) continue; wheel(k, [e * (w / 2 - ww), R, axle[2]], R, ww, 8, times(c, 1.05), IRON, times(c, 0.8)); }
};

const dish: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), ruin = amount(b, 'ruin', 'broken'), R = w / 2, deep = R * 0.34, tilt = clamp(typeof b.params['tilt'] === 'number' ? (b.params['tilt'] as number) : 0.75, 0, 1.3), hub: Vec3 = [0, h - R * (0.92 * sin(tilt) + 0.12) - 0.1, 0.15], rust: Vec3 = [0.55, 0.32, 0.2], k = kit(b, box(w * 0.3, hub[1] - 0.5, w * 0.3), (w * w) / 25), lit = isLit(b), dark = times(c, 0.55);
  // A stand of braced legs on a stone pad, a ladder, a cabinet.
  block(k, [0, -0.15, 0.1], w * 0.3, 0.33, w * 0.3, b.stuff('stone'), { fine: 0.5, wild: 0.1, moss: 0.3 }); const foot = w * 0.23, y1 = hub[1] - 0.45, leg = (i: number, t: number): Vec3 => { const a = PI / 4 + (i * PI) / 2, q = foot * (1 - 0.58 * t) * 1.2; return [cos(a) * q, 0.18 + (y1 - 0.18) * t, 0.12 + sin(a) * q]; };
  for (let i = 0; i < 4; i++) { beam(k, leg(i, 0), leg(i, 1), 0.1, 0.1, c); const bays = 3; for (let j = 0; j < bays; j++) { rod(k, leg(i, j / bays), leg(i + 1, (j + 1) / bays), 0.024, dark); rod(k, leg(i + 1, j / bays), leg(i, (j + 1) / bays), 0.024, dark); rod(k, leg(i, (j + 1) / bays), leg(i + 1, (j + 1) / bays), 0.032, c); } lump(k, leg(i, 0), [0.11, 0.05, 0.11], IRON, { n: 6 }); }
  pole(k, [0, y1 - 0.12, 0.12], [0, y1 + 0.28, 0.12], 0.32, dark); const zl = foot * 1.0 + 0.32; for (const e of [-1, 1]) rod(k, [e * 0.17, 0.2, 0.1 + zl], [e * 0.17, y1 + 0.1, 0.1 + zl * 0.5], 0.022, c); for (let i = 1; i < 9; i++) { const t = i / 9, z = 0.1 + zl * (1 - 0.5 * t), y = 0.2 + (y1 - 0.1) * t; rod(k, [-0.17, y, z], [0.17, y, z], 0.016, c, 1); }
  const cab: Vec3 = [-w * 0.2, 0.18, -w * 0.18]; boxed(k, 0.25, 0.17, 0, 0.85, (f) => boards(k, f, { w: 0.25, c: mix3(c, [0.35, 0.45, 0.4], 0.5), by: 0.06 }), cab); mark(k, plus(cab, UP, 0.86), UP, [1, 0, 0], 0.29, 0.2, c, { hard: 14 }); for (let i = 0; i < 3; i++) mark(k, plus(cab, [0.12 - i * 0.12, 0.62, -0.18]), [0, 0, -1], UP, 0.032, 0.032, i ? [0.8, 0.78, 0.7] : [0.75, 0.3, 0.2], { hard: 14 }); hung(k, plus(cab, [0.1, 0.8, 0.1]), [0, y1, 0.1], 0.2, 0.02, IRON);
  if (lit) { const p = plus(cab, [0.12, 0.74, -0.2]); shine(k, p, [() => { b.cloud.push(p, [0, 0, 0, 1], [0.018, 0.018, 0.012], [0.5, 1, 0.6], 1, { kind: KIND.CORE, hard: 12, glow: 255 }); glow(b, p, 0.3, [0.35, 1, 0.5], 60, 0.7); }]); }
  b.part('dish', hub); const by = spinX(-tilt), T = (v: Vec3): Vec3 => plus(by(v), hub), line = [0, 0.12, 0.28, 0.46, 0.64, 0.82, 1].map((q) => [max(0.02, q * R), deep * q * q + 0.12] as const), inner = turned(lathe(line, hub, true), by, hub), outer = turned(lathe(line.map(([a, y]) => [a, y - 0.05] as const), hub), by, hub), gores = 16;
  const kk: Kit = { ...k, solid: () => 9, sky: () => 9 }, gone = ruin ? (s: number, t: number, W: number): boolean => noise3((s / W) * 7, t * 1.5, b.seed % 9) < ruin * 0.5 : () => false;
  // Panels in rings, each at its own slight angle, so the bowl glitters unevenly.
  for (const [f, back] of [[inner, false], [outer, true]] as const) { const rings = round(f.h / (0.3 * k.g)); for (let j = 0; j < rings; j++) { const t = ((j + 0.5) / rings) * f.h, fit = f.fit!(t), n = max(8, round((f.w * fit) / (0.34 * k.g))); for (let i = 0; i < n; i++) { const s = ((i + 0.5 * (j & 1)) / n) * f.w; if (gone(back ? f.w - s : s, t, f.w)) continue; const q = f.at(s, t), sun = clamp(q.n[0] * b.sun[0] + q.n[1] * b.sun[1] + q.n[2] * b.sun[2]), wear = noise3(q.p[0] * 1.8, q.p[1] * 1.8, q.p[2] * 1.8); mark(kk, q.p, plus(plus(q.n, q.u, 0.07 * (k.r() - 0.5)), q.v, 0.07 * (k.r() - 0.5)), q.u, ((f.w * fit) / n) * 0.66, (f.h / rings) * 0.64, vary(k.r, back ? times(c, 0.85) : mix3(mix3(times(c, 1.14), rust, clamp(wear * 2 - 1.25)), [0.96, 0.97, 1], 0.28 * sun), 0.07, 0.01), { hard: 13, ao: back ? 215 : 185 + 70 * (t / f.h) }); if (!back && k.g < 1.6 && k.r() < 0.5) mark(kk, plus(q.p, q.n, 0.012), q.n, q.v, (f.h / rings) * 0.5, 0.01, times(c, 0.5), { hard: 12, alpha: 0.8 }); } } }
  for (let i = 0; i < gores; i++) { const a = (i / gores) * TAU, z = ((i + 1) / gores) * TAU, rim = (q: number, d = 0): Vec3 => T([cos(q) * R, deep + 0.12 + d, sin(q) * R]); beam(kk, rim(a), rim(z), 0.07, 0.09, times(c, 0.9), { ends: false, long: 1.2 }); if (i % 2 === 0) { const mid = T([cos(a) * R * 0.55, deep * 0.3 - 0.12, sin(a) * R * 0.55]); rod(kk, T([cos(a) * 0.2, -0.12, sin(a) * 0.2]), mid, 0.028, dark); rod(kk, mid, rim(a, -0.03), 0.026, dark); } }
  pole(kk, T([0, -0.3, 0]), T([0, 0.14, 0]), 0.24, dark); const eye = T([0, R * 0.92, 0]); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + PI / 2; rod(kk, T([cos(a) * R * 0.8, deep * 0.64 + 0.14, sin(a) * R * 0.8]), eye, 0.026, c); } pole(kk, T([0, R * 0.84, 0]), T([0, R * 1.02, 0]), 0.13, IRON, 0.09); mark(kk, T([0, R * 0.83, 0]), by(DOWN), [1, 0, 0], 0.12, 0.12, b.stuff('bronze'), { hard: 13 });
};

const dome: Painter = (b) => {
  const [w, h] = b.size, R = w / 2, glass = b.stuff('glass'), own = b.stuff(), frame = madeOf(b, 'glass', 'crystal') ? mix3(b.stuff('metal'), b.stuff('bronze'), 0.35) : own, k = kit(b, () => 9, (w * w) / 160, 0, 0.8), ruin = amount(b, 'ruin', 'broken'), base = min(0.9, h * 0.12), rise = h - base - 0.35, r = R - 0.36, ribs = 14, torn = (a: number, t: number): boolean => ruin > 0 && fbm3(cos(a) * 1.7 + b.seed % 19, t * 3.1, sin(a) * 1.7, 2) < 0.2 + ruin * 0.38, half = max(1, w / 8), stone = b.stuff('stone'), doorA = asin1((half + 0.05) / R);
  const at = (a: number, t: number, q = 1): Vec3 => { const e = t * PI * 0.5; return [cos(a) * cos(e) * r * q, base + sin(e) * rise * q, sin(a) * cos(e) * r * q]; }, off = (a: number): number => { let q = a + PI / 2; while (q > PI) q -= TAU; while (q < -PI) q += TAU; return abs(q); }, dh = min(2.7, h * 0.36);
  // The wall it stands on, inside and out, with a wide sill for pots.
  const o = lathe([[R, -0.15], [R - 0.04, base]]), i2 = lathe([[R - 0.72, -0.15], [R - 0.72, base]], [0, 0, 0], true), gap = (f: Skin, q: number): Hole => (s) => abs(s / f.w - 0.5) * TAU < q; stones(k, o, { h: 0.27, l: 0.55, c: stone, wild: 0.25, moss: 0.3, hole: gap(o, doorA) }); stones(k, i2, { h: 0.27, l: 0.55, c: times(stone, 0.95), wild: 0.25, hole: gap(i2, asin1(half / (R - 0.72))) });
  const n = round((TAU * R) / (0.62 * k.g)); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, p: Vec3 = [cos(a), 0, sin(a)], t: Vec3 = [-sin(a), 0, cos(a)], q = (PI * R) / n; if (off(a) < doorA + 0.03) continue; beam(k, plus(plus([0, base + 0.02, 0], p, R - 0.38), t, -q), plus(plus([0, base + 0.02, 0], p, R - 0.38), t, q), 0.8, 0.12, vary(k.r, times(stone, 1.12), 0.08), { long: 2, ends: false }); }
  for (let i = 0; i < ribs; i++) { const a = -PI / 2 + ((i + 0.5) / ribs) * TAU, from = off(a) < doorA + 0.12 ? asin1((dh - base) / rise) / (PI / 2) : 0; let was = at(a, from); const m = 7; for (let j = 1; j <= m; j++) { const t = from + (1 - from) * (j / m), p = at(a, t); if (torn(a, t) && (t > 0.3 || ruin > 0.8)) break; beam(k, was, p, 0.13, 0.12, frame, { up: [cos(a), 0.5, sin(a)], ends: false, long: 1.3 }); was = p; } }
  const rings = [0.2, 0.4, 0.6, 0.79]; for (const t of rings) for (let i = 0; i < ribs * (t > 0.7 ? 1 : 2); i++) { const c2 = ribs * (t > 0.7 ? 1 : 2), a = -PI / 2 + (i / c2) * TAU, z = -PI / 2 + ((i + 1) / c2) * TAU; if (at(0, t)[1] < dh && off((a + z) / 2) < doorA + 0.1) continue; if (torn(a, t) || torn(z, t)) continue; beam(k, at(a, t), at(z, t), 0.07, 0.08, frame, { ends: false, long: 1.6 }); }
  // Glass: broad thin panes that let the far side show, some catching the sky, some patched.
  const bands = 8; for (let j = 0; j < bands; j++) { const t = (j + 0.5) / bands, m = max(5, round(ribs * 2 * cos(t * PI * 0.5))); for (let i = 0; i < m; i++) { const a = -PI / 2 + ((i + 0.5) / m) * TAU, p = at(a, t, 0.995); if (p[1] < dh + 0.25 && off(a) < doorA + 0.12) continue; if (torn(a, t) || (ruin && k.r() < ruin * 0.4)) continue; const nn = unit([p[0] / r / r, (p[1] - base) / rise / rise, p[2] / r / r]), up = unit(plus(at(a, t + 0.03), at(a, t - 0.03), -1)), ph = (rise * 1.35) / bands, pw = (TAU * r * cos(t * PI * 0.5)) / m, d = k.r(), sky = clamp(nn[1]); b.cloud.push(p, facing(nn, up), [ph * 0.29, pw * 0.27, 0.006], mix3(mix3(glass, [0.5, 0.72, 0.78], 0.4 * k.r()), [0.92, 0.96, 1], 0.4 * sky), d < 0.1 ? 0.5 : 0.17 + 0.13 * k.r(), { kind: KIND.CORE, hard: 13, ao: 245, sun: 12, glow: 24 }); if (d > 0.62) b.cloud.push(plus(p, nn, 0.03), facing(nn, plus(up, cross(nn, up), 0.45)), [ph * 0.22, pw * 0.028, 0.004], [1, 1, 0.98], 0.45, { kind: KIND.STROKE, hard: 7, ao: 255, sun: 15 }); } }
  // The way in: a porch with its doors folded back.
  const zf = -sqrt(R * R - half * half) - 0.1, zb = -(R - 0.9); for (const e of [-1, 1]) { beam(k, [e * half, 0, zf], [e * half, dh - 0.35, zf], 0.17, 0.17, frame); beam(k, [e * half, 0, zb], [e * half, dh - 0.3, zb], 0.13, 0.13, frame); beam(k, [e * half, dh - 0.32, zf], [e * half, dh - 0.32, zb - 0.5], 0.1, 0.12, frame, { ends: false }); for (const [q, z] of [[0, zf - 0.02], [0.55, zf - 0.32]] as const) beam(k, [e * (half + q), 0.08, z], [e * (half + q), dh - 0.42, z], 0.05, 0.07, times(frame, 0.8)); for (let i = 0; i < 4; i++) b.cloud.push([e * (half + 0.28), 0.35 + i * 0.5, zf - 0.17], facing(unit([e * -0.45, 0, -1]), UP), [0.15, 0.14, 0.004], glass, 0.35, { kind: KIND.CORE, hard: 13, ao: 240, glow: 20 }); }
  for (const z of [zf, zb]) { const m = 9; for (let i = 0; i < m; i++) { const a = PI * (i / m), q = PI * ((i + 1) / m), H2 = dh - 0.35; beam(k, [cos(a) * half, H2 + sin(a) * 0.62, z], [cos(q) * half, H2 + sin(q) * 0.62, z], 0.13, 0.13, frame, { ends: false, up: [0, 0, -1] }); } for (let i = -1; i < 2; i++) if (z === zf) rod(k, [i * half * 0.45, dh - 0.35, z], [i * half * 0.45, dh - 0.35 + 0.62 * sqrt(1 - (i * 0.45) ** 2), z], 0.022, frame, 1); beam(k, [-half, dh - 0.35, z], [half, dh - 0.35, z], 0.08, 0.09, frame, { ends: false }); }
  for (let i = 0; i < 5; i++) mark(k, [(i / 4 - 0.5) * half * 1.7, 0.015, zf + 0.3 + 0.25 * (i % 2)], UP, [1, 0, 0], half * 0.32, 0.27, vary(k.r, times(stone, 1.1), 0.1), { hard: 13 });
  if (ruin) for (let i = 0; i < 26 * ruin; i++) { const a = k.r() * TAU, q = r * 0.9 * sqrt(k.r()); mark(k, [cos(a) * q, 0.04, sin(a) * q], unit([k.r() - 0.5, 2, k.r() - 0.5]), [k.r() - 0.5, 0, k.r() - 0.5], 0.14, 0.07, mix3(glass, [0.9, 0.96, 1], 0.5), { hard: 14, alpha: 0.7 }); }
  if (ruin < 0.4) { lathe3(k, [0, h - 0.42, 0], [[r * 0.14, 0], [r * 0.12, 0.12], [0.1, 0.2], [0.06, 0.3]], frame); rod(k, [0, h - 0.15, 0], [0, h + 0.55, 0], 0.03, frame); lump(k, [0, h + 0.1, 0], [0.11, 0.12, 0.11], b.stuff('bronze'), { n: 8 }); }
  const pots = 9; for (let i = 0; i < pots; i++) { const a = -PI / 2 + doorA + 0.35 + (i / (pots - 1)) * (TAU - 2 * doorA - 0.7), q = R - 0.42, p: Vec3 = [cos(a) * q, base + 0.08, sin(a) * q]; if (k.r() < 0.3) continue; lathe3(k, p, [[0.09, 0], [0.14, 0.2]], b.stuff('clay')); for (let j = 0; j < 9; j++) { const x = 0.24 * (k.r() - 0.5), z = 0.24 * (k.r() - 0.5); strand(b, [plus(p, UP, 0.18), plus(p, [x, 0.36, z]), plus(p, [x * 2, 0.4 + 0.18 * k.r(), z * 2])], { r: 0.025, tip: 0.012, n: 2, colour: [0.24, 0.38, 0.18], tipColour: [0.5, 0.62, 0.28], tipSway: 10 }); } }
  if (ruin) rubble(b, [r * 0.4, 0, r * 0.3], 1.6, round(20 * ruin), 0.3, stone); if (isLit(b) && ruin < 0.4) { const p: Vec3 = [0, h * 0.62, 0]; rod(k, [0, h - 0.4, 0], p, 0.012, IRON); shine(k, p, [() => { b.cloud.push(p, [0, 0, 0, 1], [0.09, 0.09, 0.09], [1, 0.9, 0.65], 1, { kind: KIND.CORE, hard: 10, glow: 255 }); glow(b, p, 2.6, [1, 0.8, 0.5], 10, 0.55); }]); }
};

const mast: Painter = (b) => {
  const [w, h] = b.size, c = b.stuff(), red: Vec3 = mix3(b.stuff('cloth'), c, 0.15), white: Vec3 = [0.86, 0.85, 0.82], k = kit(b, () => 9, h / 16, 0, 0.7), hw = w / 2 - 0.05, ruin = amount(b, 'broken', 'ruin'), top = ruin ? h * (1 - 0.45 * ruin) : h, wide = (y: number): number => hw * (1 - 0.68 * (y / h)), bays = round(h / 0.95), P = (i: number, y: number): Vec3 => { const a = PI / 4 + (i * PI) / 2, q = wide(y) * 1.25; return [cos(a) * q, y, sin(a) * q]; }, painted = b.seed & 1, tone = (y: number): Vec3 => (painted ? (floor((y / h) * 7) % 2 ? white : red) : mix3(c, [0.5, 0.3, 0.2], 0.25 * noise3(1, y, 2)));
  block(k, [0, -0.12, 0], w * 0.5 + 0.06, 0.32, w * 0.5 + 0.06, b.stuff('stone'), { fine: 0.4, wild: 0.1 });
  for (let j = 0; j < bays; j++) { const y0 = 0.2 + (j / bays) * (h - 0.5), y1 = 0.2 + ((j + 1) / bays) * (h - 0.5); if (y0 > top) break; const q = tone(y0); for (let i = 0; i < 4; i++) { beam(k, P(i, y0), P(i, y1), 0.055, 0.055, q, { ends: false, long: 0.8 }); rod(k, P(i, y0), P(i + 1, y1), 0.013, times(q, 0.9), 1); rod(k, P(i + 1, y0), P(i, y1), 0.013, times(q, 0.9), 1); rod(k, P(i, y1), P(i + 1, y1), 0.017, q, 1); } }
  // A ladder up one side, a stage two thirds up, a cable clipped to a leg.
  for (const e of [-1, 1]) rod(k, [e * 0.13, 0.2, hw + 0.05], [e * 0.1, min(top, h * 0.66), wide(h * 0.66) + 0.07], 0.012, c); const rungs = round((h * 0.64) / 0.42 / max(1, k.g)); for (let i = 1; i < rungs; i++) { const y = 0.2 + (i / rungs) * h * 0.64; if (y < top) rod(k, [-0.12, y, wide(y) + 0.06], [0.12, y, wide(y) + 0.06], 0.009, c, 1); } rod(k, P(2, 0.4), P(2, top * 0.95), 0.022, IRON);
  const sy = h * 0.66; if (sy < top) { const q = 0.62; for (let i = 0; i < 5; i++) { slat(k, [(i - 2) * 0.24, sy + 0.03, 0], UP, [0, 0, 1], q * 2, 0.23, times(c, 0.85)); mark(k, [(i - 2) * 0.24, sy - 0.02, 0], DOWN, [0, 0, 1], q, 0.13, times(c, 0.45), { hard: 13 }); } for (let i = 0; i < 4; i++) { const a: Vec3 = [i % 3 ? q : -q, sy, i < 2 ? -q : q], z: Vec3 = [(i + 1) % 4 % 3 ? q : -q, sy, (i + 1) % 4 < 2 ? -q : q]; rod(k, a, plus(a, UP, 0.85), 0.02, c, 1); for (const y of [0.45, 0.85]) rod(k, plus(a, UP, y), plus(z, UP, y), 0.014, c, 1); } }
  // Arms with their glass, a small dish or two, a wind vane.
  for (const [t, l] of [[0.8, 0.95], [0.88, 0.72]] as const) { const y = h * t; if (y > top) continue; beam(k, [-l, y, 0], [l, y, 0], 0.06, 0.07, c, { long: 0.9 }); for (const e of [-1, 1]) { rod(k, [0, y + 0.42, 0], [e * l * 0.9, y + 0.03, 0], 0.009, IRON, 1); for (let i = 0; i < 4; i++) for (const s of [0, 1]) b.cloud.push([e * l * 0.93, y - 0.09 - i * 0.055, 0], facing(UP, [1, 0, s]), [0.03, 0.03, 0.011], i % 2 ? b.stuff('glass') : [0.5, 0.36, 0.3], 1, { kind: KIND.CORE, hard: 12 }); } }
  if (h * 0.74 < top) for (const e of [-1, 1]) { const p: Vec3 = [e * (wide(h * 0.74) + 0.17), h * (0.73 + e * 0.02), -0.05], f = turned(lathe([[0.02, 0.02], [0.17, 0.05], [0.26, 0.12]], p, true), e > 0 ? spinZ(-PI / 2) : spinZ(PI / 2), p), g = turned(lathe([[0.02, 0], [0.17, 0.03], [0.26, 0.1]], p), e > 0 ? spinZ(-PI / 2) : spinZ(PI / 2), p); for (const [q, dim] of [[f, 1.15], [g, 0.7]] as const) for (let i = 0; i < 9; i++) for (const t of [0.3, 0.75]) put(k, q, ((i + t) / 9) * q.w, q.h * t, (q.w * q.fit!(q.h * t)) / 15, q.h * 0.27, times(white, dim), { up: 0, hard: 13 }); }
  if (ruin) { beam(k, [0.1, top, 0], [1.3, top - 1.6, 0.4], 0.07, 0.07, c); rubble(b, [0, 0, 0.6], 0.5, 6, 0.2, b.stuff('stone')); return; }
  rod(k, [0, h - 0.5, 0], [0, h - 0.06, 0], 0.03, c, 1); const p: Vec3 = [0, h + 0.03, 0]; lump(k, plus(p, DOWN, 0.13), [0.12, 0.05, 0.12], IRON, { n: 6 }); lump(k, plus(p, UP, 0.17), [0.1, 0.04, 0.1], IRON, { n: 6 }); for (let i = 0; i < 4; i++) { const a = i * 1.57; rod(k, plus(p, [cos(a) * 0.09, -0.1, sin(a) * 0.09]), plus(p, [cos(a) * 0.09, 0.14, sin(a) * 0.09]), 0.008, IRON, 1); }
  const col: Vec3 = b.seed & 2 ? [1, 0.32, 0.2] : [1, 0.86, 0.55]; if (isLit(b)) shine(k, p, [() => { b.cloud.push(p, [0, 0, 0, 1], [0.06, 0.08, 0.06], mix3(col, [1, 1, 1], 0.35), 1, { kind: KIND.CORE, hard: 10, glow: 255 }); glow(b, p, 2.4, col, 0, 0.95); }]); else b.cloud.push(p, [0, 0, 0, 1], [0.06, 0.08, 0.06], times(col, 0.35), 1, { kind: KIND.CORE, hard: 12 });
};

const shifted = (f: Skin, by: Vec3): Skin => ({ ...f, at: (s, t) => { const q = f.at(s, t); return { ...q, p: plus(q.p, by) }; } });

const engine: Painter = (b) => {
  const [w, h, l] = b.size, c = b.stuff(), brass = b.stuff('bronze'), paint = mix3(SHUTTERS[abs(b.seed) % 4]!, c, 0.25), on = isLit(b) && amount(b, 'broken', 'ruin') < 0.4, hw = w / 2, hd = l / 2, R = min(h * 0.27, w * 0.24), bx = -hw * 0.38, by = 0.42 + R, k = kit(b, union(box(w, 0.32, l), capsule([bx, by, -hd * 0.62], [bx, by, hd * 0.62], R * 0.96)), (w * l) / 20, 0, 0.5), dark = times(c, 0.55), rust: Vec3 = [0.5, 0.29, 0.18], old = amount(b, 'broken', 'ruin', 'rust'), skin = (q: Vec3, p: Vec3): Vec3 => mix3(q, rust, clamp(noise3(p[0] * 2.3 + b.seed % 7, p[1] * 2.3, p[2] * 2.3) * 2 - 1.5 + old * 1.3));
  // A bed of stone, a frame of beams bolted to it.
  block(k, [0, -0.15, 0], hw, 0.35, hd, b.stuff('stone'), { fine: 0.55, wild: 0.12, moss: 0.2 }); for (const x of [-hw * 0.76, -hw * 0.02, hw * 0.4, hw * 0.86]) beam(k, [x, 0.29, -hd * 0.94], [x, 0.29, hd * 0.94], 0.15, 0.18, dark, { long: 0.9 });
  // The boiler lies along it: plates in rings, rivets at every seam.
  const L = l * 0.74, z0 = -L / 2, ends = R * 0.3, body = lathe([[R * 0.3, -ends], [R * 0.8, -ends * 0.6], [R, 0], [R, L], [R * 0.8, L + ends * 0.6], [R * 0.3, L + ends]]), bf = shifted(turned(body, spinX(PI / 2)), [bx, by, z0]), nz = round(body.h / (0.31 * k.g)), nr = round(body.w / (0.3 * k.g)), rings = 4;
  for (const under of [true, false]) for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) { const t = ((j + 0.5) / nz) * body.h, s = ((i + (j & 1) * 0.5) / nr) * body.w, q = bf.at(s, t), fit = body.fit!(t); put(k, bf, s, t, ((body.w * fit) / nr) * 0.68, (body.h / nz) * 0.66, vary(k.r, times(skin(paint, q.p), under ? 0.6 : 1), 0.08), { up: under ? -0.07 : 0.004, hard: 13 }); }
  for (let j = 0; j <= rings; j++) { const t = (body.h - L) / 2 + (j / rings) * L; for (let i = 0; i < nr; i++) { put(k, bf, ((i + 0.5) / nr) * body.w, t, (body.w / nr) * 0.62, 0.045, times(brass, 0.95 + 0.15 * k.r()), { up: 0.03, hard: 13 }); if (k.g < 1.5) for (const e of [-0.09, 0.09]) put(k, bf, ((i + 0.25) / nr) * body.w, t + e, 0.018, 0.018, times(paint, 1.35), { up: 0.025, hard: 14 }); } }
  for (const q of [0.16, 0.84]) for (const e of [-1, 1]) beam(k, [bx + e * R * 0.72, 0.3, z0 + L * q], [bx + e * R * 0.5, by - R * 0.72, z0 + L * q], 0.24, 0.16, dark);
  // Fire door at the front, gauges over it.
  const zf = z0 - ends - 0.02, fire: Vec3 = [bx, by - R * 0.1, zf]; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; mark(k, plus(fire, [cos(a) * R * 0.44, sin(a) * R * 0.44, -0.03]), [0, 0, -1], [-sin(a), cos(a), 0], R * 0.14, 0.055, vary(k.r, IRON, 0.15), { hard: 13 }); } for (let i = 0; i < 4; i++) mark(k, plus(fire, [0, (i / 3 - 0.5) * R * 0.55, -0.01]), [0, 0, -1], [1, 0, 0], R * 0.36, R * 0.1, on ? [0.4, 0.15, 0.08] : DARK, { hard: 13 }); for (let i = 0; i < 4; i++) mark(k, plus(fire, [(i / 3 - 0.5) * R * 0.6, 0, -0.035]), [0, 0, -1], UP, R * 0.36, 0.02, IRON, { hard: 13 }); beam(k, plus(fire, [R * 0.44, 0, -0.06]), plus(fire, [R * 0.62, 0, -0.06]), 0.05, 0.09, brass);
  for (const e of [-1, 1]) { const g: Vec3 = [bx + e * R * 0.36, by + R * 0.68, z0 - ends * 0.55]; mark(k, plus(g, [0, 0, -0.03]), [0, 0, -1], UP, 0.115, 0.115, brass, { hard: 14 }); mark(k, plus(g, [0, 0, -0.045]), [0, 0, -1], UP, 0.088, 0.088, [0.93, 0.91, 0.82], { hard: 14 }); mark(k, plus(g, [0.02 * e, 0.02, -0.055]), [0, 0, -1], [e * 0.6, 1, 0], 0.055, 0.009, [0.6, 0.12, 0.1], { hard: 13 }); }
  // Funnel, steam dome, valve, and the pipes between.
  const fx: Vec3 = [bx, by + R * 0.9, z0 + L * 0.14], fh = h - fx[1]; for (const [r0, r1, y0, y1] of [[0.2, 0.17, 0, fh * 0.75], [0.17, 0.29, fh * 0.75, fh]] as const) { const f = lathe([[r0, y0], [r1, y1]], fx); boards(k, f, { w: 0.15, c: dark, by: 0.1, bare: true, long: 0.6 }); } for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, n: Vec3 = [cos(a), 0, sin(a)]; mark(k, plus(plus(fx, UP, fh - 0.03), n, 0.3), n, [-sin(a), 0, cos(a)], 0.13, 0.04, brass, { hard: 13 }); } mark(k, plus(fx, UP, fh - 0.02), UP, [1, 0, 0], 0.26, 0.26, DARK, { hard: 13 });
  lathe3(k, [bx, by + R * 0.88, z0 + L * 0.52], [[0.26, 0], [0.27, 0.22], [0.2, 0.36], [0.05, 0.42]], brass, 0.7); const px = hw * 0.12; strand(b, [[bx, by + R + 0.3, z0 + L * 0.52], [bx + R * 0.9, by + R + 0.34, z0 + L * 0.52], [px, by + R * 0.4, z0 + L * 0.52], [px, 0.95, z0 + L * 0.42]], { r: 0.065, colour: brass, n: 11, sun: 13, ao: 220 }); strand(b, [[bx - R * 0.6, by + R * 0.7, z0 + L * 0.85], [bx - R * 1.15, by + R * 0.3, z0 + L * 0.85], [bx - R * 1.18, 0.35, z0 + L * 0.85]], { r: 0.04, colour: b.stuff('metal'), n: 9 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; mark(k, [px + 0.02 + cos(a) * 0.14, by + R * 0.42 + sin(a) * 0.14, z0 + L * 0.52 - 0.1], [0, 0, -1], [-sin(a), cos(a), 0], 0.065, 0.022, [0.7, 0.22, 0.16], { hard: 13 }); }
  // The cylinder, its rod, the crank, and the shaft the great wheel turns on.
  const W = min(h * 0.45, hd * 0.74), wx = hw * 0.68, wy = max(W + 0.08, h * 0.47), wz = hd * 0.2, cy: Vec3 = [px + 0.05, wy * 0.62, -hd * 0.42]; const cylf = shifted(turned(lathe([[0.05, -0.02], [0.22, 0], [0.22, 0.72], [0.05, 0.74]]), spinX(PI / 2)), [cy[0], cy[1], cy[2] - 0.36]); for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) put(k, cylf, ((i + 0.5 * (j & 1)) / 9) * cylf.w, ((j + 0.5) / 4) * cylf.h, 0.12, 0.13, vary(k.r, b.stuff('metal'), 0.09), { up: 0, hard: 13 }); for (const q of [-0.36, 0.36]) for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; mark(k, plus(cy, [cos(a) * 0.24, sin(a) * 0.24, q]), [cos(a), sin(a), 0], [-sin(a), cos(a), 0], 0.1, 0.045, brass, { hard: 13 }); } beam(k, [cy[0], 0.3, cy[2]], [cy[0], cy[1] - 0.2, cy[2]], 0.26, 0.4, dark);
  const crank: Vec3 = [cy[0], wy + W * 0.28, wz - W * 0.18]; rod(k, plus(cy, [0, 0, 0.36]), plus(cy, [0, (crank[1] - cy[1]) * 0.35, 0.9]), 0.035, b.stuff('metal')); beam(k, plus(cy, [0, (crank[1] - cy[1]) * 0.35, 0.85]), crank, 0.05, 0.1, b.stuff('metal')); beam(k, [cy[0], wy - 0.06, wz + 0.05], plus(crank, [0, 0.04, -0.02]), 0.07, 0.16, IRON, { up: [1, 0, 0] }); pole(k, [cy[0] - 0.12, wy, wz], [hw * 0.98, wy, wz], 0.065, b.stuff('metal'));
  for (const x of [cy[0] + 0.12, hw * 0.93]) { for (const e of [-1, 1]) beam(k, [x, 0.32, wz + e * 0.42], [x, wy - 0.06, wz + e * 0.07], 0.11, 0.13, dark); lump(k, [x, wy, wz], [0.1, 0.13, 0.13], brass, { n: 8 }); }
  // A governor: two balls that swing out as it runs.
  const gv: Vec3 = [cy[0], cy[1] + 0.25, cy[2] - 0.12]; rod(k, gv, plus(gv, UP, 0.52), 0.018, brass, 1); for (const e of [-1, 1]) { rod(k, plus(gv, UP, 0.5), plus(gv, [e * (on ? 0.2 : 0.09), 0.26, 0]), 0.011, brass, 1); lump(k, plus(gv, [e * (on ? 0.21 : 0.1), 0.24, 0]), [0.05, 0.05, 0.05], brass, { n: 6 }); }
  if (on) shine(k, fire, [() => { for (let i = 0; i < 6; i++) b.cloud.push(plus(fire, [(k.r() - 0.5) * R * 0.5, (k.r() - 0.6) * R * 0.42, 0.0]), [0, 0, 0, 1], [0.07, 0.05, 0.02], mix3([1, 0.36, 0.1], [1, 0.8, 0.36], k.r()), 1, { kind: KIND.CORE, hard: 10, glow: 235 }); glow(b, plus(fire, [0, 0, -0.1]), R * 0.95, [1, 0.5, 0.2], 80, 0.75); }]);
  if (on) smoke(k, [fx[0], h + 0.15, fx[2]], 2.1, 0.24, [0.82, 0.82, 0.83]);
  b.part('wheel', [wx, wy, wz]); wheel(k, [wx, wy, wz], W, 0.17, 6, mix3(paint, [0.5, 0.16, 0.12], 0.6), b.stuff('metal'), brass);
};

export const BUILT: Painters = { house, tower, wall, hall, gate, well, mill, shrine, bridge, pier, stair, ruin, tent, stall, lamp, bell, kiln, table, shelves, loom, statue, stone, stones: stones_, cairn, fence, sign, boat, ship, cart, dish, dome, mast, engine };
