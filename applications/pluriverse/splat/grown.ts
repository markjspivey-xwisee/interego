/**
 * Painters for land, water, sky, weather and everything that grows.
 *
 * Land is painted from the same heights feet walk on, in three coats: broad dark strokes that leave no holes, a body of strokes that
 * run along the contour where it is gentle and down the fall where it is steep, and a few bright ones on top. Then what lies on it.
 * Each kind of ground is a country of its own: what its colours do, which way its strokes run, and what grows or lies there.
 */
import { Cloud, KIND, dice, dot, facing, fbm3, mix3, noise3, unit } from './cloud.js';
import type { Dice, Vec3 } from './cloud.js';
import { along, ellipsoid, glow, mist, paintSurface, rough, strand } from './brush.js';
import type { Brush, Painter, Painters, Sdf } from './brush.js';
import { away, isHere, outline } from '../src/ground.js';
import { FORM, filed } from '../src/vocab.js';
import type { Place, RGB } from '../src/types.js';

const { sqrt, abs, max, min, floor, ceil, round, sin, cos, PI } = Math;
const TAU = 2 * PI;
const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
/** 0 at a, 1 at b, eased. */
const ease = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const tone = (c: Vec3, k: number, warm = 0): Vec3 => [c[0] * k + warm, c[1] * k, c[2] * k - warm];
const of255 = (c: RGB | undefined, or: Vec3 = [0.4, 0.44, 0.5]): Vec3 => (c ? [c[0] / 255, c[1] / 255, c[2] / 255] : or);
const flatNoise = (x: number, z: number, size: number, salt = 0, octaves = 2): number => fbm3(x / size + salt * 17.3, salt * 5.1, z / size - salt * 9.7, octaves);
const SHADE: Vec3 = [0.17, 0.17, 0.3];

/** One flat mark. long and wide are one-sigma radii. */
function mark(b: Brush, p: Vec3, n: Vec3, run: Vec3, long: number, wide: number, rgb: Vec3, o: { alpha?: number; hard?: number; ao?: number; sun?: number; sway?: number; glow?: number; rand?: number } = {}): void {
  b.cloud.push(p, facing(n, run), [long, wide, min(long, wide) * 0.1], rgb, o.alpha ?? 1,
    { kind: KIND.STROKE, hard: o.hard ?? 9, ao: o.ao ?? 230, sun: o.sun ?? 14, sway: o.sway ?? 0, glow: o.glow ?? 0, ...(o.rand === undefined ? {} : { rand: o.rand }) });
}
/** One solid grain or blade, the same from every side. */
function grain(b: Brush, p: Vec3, n: Vec3, run: Vec3, s: Vec3, rgb: Vec3, o: { alpha?: number; hard?: number; ao?: number; sun?: number; sway?: number; glow?: number } = {}): void {
  b.cloud.push(p, facing(n, run), s, rgb, o.alpha ?? 1, { kind: KIND.CORE, hard: o.hard ?? 11, ao: o.ao ?? 220, sun: o.sun ?? 13, sway: o.sway ?? 0, glow: o.glow ?? 0 });
}

// ── reading the land ────────────────────────────────────────────────────────────────────

interface Terrain {
  /** Half the width of the place, metres. */
  readonly half: number;
  /** Low water, high water, metres. Both far down where there is no sea. */
  readonly sea: number; readonly high: number; readonly dry: boolean;
  /** Lowest and highest ground above water. */
  readonly low: number; readonly peak: number;
  /** Height in metres, here and beyond the edge, where the land or the sea floor goes on. */
  y(x: number, z: number): number;
  /** Rise per metre toward +x and +z, over a baseline of e metres. */
  slope(x: number, z: number, e?: number): readonly [number, number];
  /** 0..1, how trodden. */
  worn(x: number, z: number): number;
  /** Wears cells further: index and footfalls so far. */
  tread(cells: Iterable<readonly [number, number]>): void;
  /** Which way feet go here. */
  way(x: number, z: number): readonly [number, number];
  /** 0..1: sky and sun left by what stands about. */
  open(x: number, z: number): number; lit(x: number, z: number): number;
  /** Inside a pool or a hearth that is here, which paints its own bed. */
  drowned(x: number, z: number): boolean;
  /** Under the boards of a deck that lies close over the ground: nothing grows here, and little is seen. */
  decked(x: number, z: number): boolean;
  /** 0..1, how near this is to where people go. */
  near(x: number, z: number): number;
}
const DEEP = -9;
const known = new WeakMap<Place, Terrain>();
/** How high the land lies at a spot, metres, going on past the edge as it is painted there. Null until the place has been painted. */
export const landHigh = (place: Place, x: number, z: number): number | null => known.get(place)?.y(x, z) ?? null;
function terrainOf(place: Place, sun: Vec3): Terrain {
  const had = known.get(place); if (had) return had;
  const g = place.ground, n = g.n, cell = g.cell / 1000, half = (n * cell) / 2, H = new Float32Array(n * n), dry = g.sea < -100_000;
  const sea = dry ? -1000 : g.sea / 1000, high = dry ? -1000 : sea + place.dials.tide / 1000;
  let low = Infinity, peak = -Infinity;
  for (let c = 0; c < H.length; c++) { const h = g.base[c]! / 1000; H[c] = h; if (h > high) { if (h < low) low = h; if (h > peak) peak = h; } }
  if (low > peak) { low = 0; peak = 1; }
  const read = (A: Float32Array, x: number, z: number): number => {
    const u = clamp((x + half) / cell - 0.5, 0, n - 1.001), v = clamp((z + half) / cell - 0.5, 0, n - 1.001), i = floor(u), j = floor(v), a = u - i, c = v - j, k = j * n + i;
    return (A[k]! * (1 - a) + A[k + 1]! * a) * (1 - c) + (A[k + n]! * (1 - a) + A[k + n + 1]! * a) * c;
  };
  const soft = (A: Float32Array, times: number): Float32Array => {
    let a: Float32Array = A, t: Float32Array = new Float32Array(A.length);
    for (let k = 0; k < times; k++) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = j * n + i, l = i ? c - 1 : c, r = i < n - 1 ? c + 1 : c, u = j ? c - n : c, d = j < n - 1 ? c + n : c; t[c] = (a[c]! * 2 + a[l]! + a[r]! + a[u]! + a[d]!) / 6; } [a, t] = [t, a === A ? new Float32Array(A.length) : a]; }
    return a;
  };
  const each = (x0: number, x1: number, z0: number, z1: number, f: (c: number, x: number, z: number) => void): void => {
    for (let j = max(0, floor((z0 + half) / cell)); j <= min(n - 1, floor((z1 + half) / cell)); j++) for (let i = max(0, floor((x0 + half) / cell)); i <= min(n - 1, floor((x1 + half) / cell)); i++) f(j * n + i, (i + 0.5) * cell - half, (j + 0.5) * cell - half);
  };

  // Where feet go: what the ground calls a path, and which way each path runs.
  const worn = new Float32Array(n * n), near = new Float32Array(n * n), segs: { ax: number; az: number; dx: number; dz: number; l2: number }[] = [];
  for (let c = 0; c < worn.length; c++) if (g.kind[c] === 4) worn[c] = 1;
  for (const s of place.sites) if (s.form === 'crop' && isHere(s)) { const hw = s.size[0] / 2000, hd = s.size[2] / 2000, a = (s.turn * TAU) / 1024, x = s.at[0] / 1000, z = s.at[2] / 1000; each(x - hw - hd, x + hw + hd, z - hw - hd, z + hw + hd, (c, px, pz) => { const u = px - x, v = pz - z; if (abs(u * cos(a) + v * sin(a)) < hw && abs(v * cos(a) - u * sin(a)) < hd) worn[c] = 0.85; }); }
  for (const p of place.paths) for (let k = 1; k < p.points.length; k++) { const a = p.points[k - 1]!, q = p.points[k]!, dx = (q[0] - a[0]) / 1000, dz = (q[1] - a[1]) / 1000; segs.push({ ax: a[0] / 1000, az: a[1] / 1000, dx, dz, l2: dx * dx + dz * dz || 1 }); }
  const call = (x: number, z: number, r: number, w: number): void => each(x - r, x + r, z - r, z + r, (c, a, d) => { const k = w * clamp(1 - Math.hypot(a - x, d - z) / r); if (k > near[c]!) near[c] = k; });
  call(place.start[0] / 1000, place.start[2] / 1000, 22, 1.4);
  for (const s of place.sites) call(s.at[0] / 1000, s.at[2] / 1000, 9 + s.size[0] / 1000, 1);
  for (let c = 0; c < worn.length; c++) if (worn[c]! > 0) near[c] = 1;

  // What stands about takes some of the sky from its foot, and some of the sun from the ground behind it.
  const open = new Float32Array(n * n).fill(1), lit = new Float32Array(n * n).fill(1), sy = max(0.35, sun[1]), sx = sun[0] / sy, sz = sun[2] / sy;
  for (const s of place.sites) {
    const f = FORM.get(s.form); if (!isHere(s) || !f || f.group === 'sign' || s.form === 'pool' || s.form === 'fire' || s.focus < 200) continue;
    const o = outline(s), x = s.at[0] / 1000, z = s.at[2] / 1000, r = (o.r || Math.hypot(o.hw, o.hd)) / 1000, h = min(12, s.size[1] / 1000), leafy = s.form === 'tree' || s.form === 'grove', deck = f.foot === 'deck', tufts = f.foot === 'none' && !leafy, long = h * 1.3, clear = s.stuff === 'glass' || s.stuff === 'crystal';
    each(x - r - long, x + r + long, z - r - long, z + r + long, (c, a, d) => {
      const e = away(o, a * 1000, d * 1000) / 1000, dark = tufts || clear ? 0.2 : leafy ? (s.form === 'grove' ? 0.42 : 0.3) : 0.6, k = 1 - dark * (1 - ease(0, leafy ? 2.4 : 0.5 + h * 0.18, e));
      if (k < open[c]!) open[c] = k;
      if (tufts) return;
      const up = deck ? s.size[1] / 1000 : h;
      for (let i = 0; i < 6; i++) {
        const t = deck ? up : (h * (i + 0.5)) / 6, q = away(o, (a + sx * t) * 1000, (d + sz * t) * 1000);
        if (q > 0 || (leafy && t < h * 0.35)) continue;
        const v = s.form === 'grove' ? 0.25 + 0.75 * ease(0.42, 0.62, flatNoise(a, d, 2.2, 3)) : clear ? 0.7 : 0.12;
        if (v < lit[c]!) lit[c] = v; break;
      }
    });
  }
  const pools = place.sites.filter((s) => (s.form === 'pool' || s.form === 'fire') && isHere(s) && s.focus >= 200).map((s) => ({ x: s.at[0] / 1000, z: s.at[2] / 1000, c: cos((s.turn * TAU) / 1024), s: sin((s.turn * TAU) / 1024), a: s.size[0] / 2000, b: s.size[2] / 2000 }));
  // Boards that are whole and firm hide what is close under them. A stair is as high as its foot at one end, and one looks through a deck that is short of names.
  const decks = place.sites.filter((s) => FORM.get(s.form)?.foot === 'deck' && s.form !== 'stair' && isHere(s) && s.focus >= 400 && !s.thin && s.params['broken'] === undefined && s.params['ruin'] === undefined).map((s) => ({ o: outline(s), top: (s.at[1] + s.size[1]) / 1000 }));
  const W = soft(worn, 2), N = soft(near, 3), O = soft(open, 1), L = soft(lit, 1), B = soft(H, 14);

  // Beyond the edge the land goes on the way it was going, then into hills of its own; where the edge is under water, so is what follows.
  const salt = (place.seed % 977) + 3;
  const beyond = (x: number, z: number): number => {
    const d = max(abs(x), abs(z)) / half, m = (d - 1) * half, u = (x / d) * 0.999, v = (z / d) * 0.999, edge = read(H, u, v), calm = read(B, u, v);
    const land = dry ? 1 : ease(high - 0.2, high + 1.6, calm), t = ease(0, 70, m);
    const hills = (flatNoise(x, z, 150, salt, 3) - 0.36) * min(62, 3 + m * 0.17) + (flatNoise(x, z, 40, salt + 1) - 0.5) * min(7, m * 0.08);
    return lerp(edge, lerp(sea + DEEP, max(calm * 0.8 + hills, dry ? -1000 : high + 0.4 + hills * 0.25), land), t);
  };
  const y = (x: number, z: number): number => (abs(x) > half || abs(z) > half ? beyond(x, z) : read(H, x, z));
  const t: Terrain = {
    half, sea, high, dry, low, peak, y,
    slope: (x, z, e = 0.6) => [(y(x + e, z) - y(x - e, z)) / (2 * e), (y(x, z + e) - y(x, z - e)) / (2 * e)],
    worn: (x, z) => (abs(x) > half || abs(z) > half ? 0 : read(W, x, z)),
    tread: (cells) => {
      for (const [c, falls] of cells) { const k = clamp(0.25 + falls / 9); for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const i = (c % n) + u, j = floor(c / n) + v, q = k * (u || v ? 0.72 : 1); if (i >= 0 && j >= 0 && i < n && j < n && W[j * n + i]! < q) W[j * n + i] = q; } }
    },
    way: (x, z) => {
      let best = 9, wx = 0, wz = 0;
      for (const s of segs) { const k = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2), q = (x - s.ax - s.dx * k) ** 2 + (z - s.az - s.dz * k) ** 2; if (q < best) { best = q; wx = s.dx; wz = s.dz; } }
      const l = Math.hypot(wx, wz) || 1; return [wx / l, wz / l];
    },
    open: (x, z) => (abs(x) > half || abs(z) > half ? 1 : read(O, x, z)), lit: (x, z) => (abs(x) > half || abs(z) > half ? 1 : read(L, x, z)),
    drowned: (x, z) => pools.some((p) => { const u = x - p.x, v = z - p.z; return ((u * p.c + v * p.s) / p.a) ** 2 + ((v * p.c - u * p.s) / p.b) ** 2 < 1; }),
    decked: (x, z) => decks.some((k) => away(k.o, x * 1000, z * 1000) === 0 && k.top - y(x, z) < 1.2),
    near: (x, z) => (abs(x) > half || abs(z) > half ? 0 : read(N, x, z)),
  };
  known.set(place, t);
  return t;
}

// ── countries ───────────────────────────────────────────────────────────────────────────

/** What a stroke of ground knows about where it lies. */
interface Lie {
  readonly x: number; readonly y: number; readonly z: number;
  /** Steepness, and which way it falls. */
  readonly steep: number; readonly fx: number; readonly fz: number;
  /** 0 at the lowest dry ground, 1 at the peak. */
  readonly tall: number;
  readonly worn: number;
  /** 0 dry, 1 where the tide has just been; and how far under low water, metres. */
  readonly wet: number; readonly under: number;
  /** 0 on the land, 1 on the shore: ground the sea has worked. */
  readonly shore: number;
}
interface Country {
  /** The colour of a stroke. coat: 0 the ground coat, 1 the body, 2 the lights. */
  ink(l: Lie, coat: number, r: Dice): Vec3;
  /** Direction strokes run, in radians, and how much it is heeded against slope and contour, 0..1. */
  run?(l: Lie): readonly [number, number];
  readonly aspect?: number;
  /** What lies on it. */
  dress(d: Dressing): void;
}
interface Dressing { readonly b: Brush; readonly t: Terrain; readonly r: Dice; lie(x: number, z: number): Lie; ink(x: number, z: number, coat?: number): Vec3; /** Tries spots until `room * share` splats are spent. */ sow(share: number, want: (l: Lie) => number, put: (l: Lie, p: Vec3) => void): void }

/** A cracked sheet: distance to the nearest crack, which way it runs, and a number for the piece. */
function crazed(x: number, z: number, size: number, salt: number): { readonly edge: number; readonly dx: number; readonly dz: number; readonly id: number } {
  const u = x / size, v = z / size, i0 = floor(u), j0 = floor(v); let a = 9, c = 9, ax = 0, az = 0, cx = 0, cz = 0, id = 0;
  for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
    const px = i + 0.12 + 0.76 * noise3(i * 7.13 + 0.5, salt, j * 3.77 + 0.5), pz = j + 0.12 + 0.76 * noise3(i * 5.31 + 0.5, salt + 9, j * 9.19 + 0.5), q = (px - u) ** 2 + (pz - v) ** 2;
    if (q < a) { c = a; cx = ax; cz = az; a = q; ax = px; az = pz; id = noise3(i * 3.3 + 0.5, salt + 4, j * 8.1 + 0.5); } else if (q < c) { c = q; cx = px; cz = pz; }
  }
  const dx = cx - ax, dz = cz - az, l = Math.hypot(dx, dz) || 1;
  return { edge: ((c - a) / (2 * l)) * size, dx: -dz / l, dz: dx / l, id };
}
/** A tussock: a few dabs whose dry-brush ends are its blades, dark at the root and light at the tip. */
function tussock(b: Brush, p: Vec3, r: Dice, tall: number, root: Vec3, tip: Vec3, blades = 7, lean = 0.35): void {
  for (let i = 0; i < blades; i++) {
    const a = r() * TAU, h = tall * (0.55 + 0.6 * r()), w = h * (0.055 + 0.05 * r()), l = lean * (0.4 + r()), run = unit([cos(a) * l, 1, sin(a) * l]), k = (i + 0.4 * r()) / blades, q = tall * 0.22;
    const at: Vec3 = [p[0] + cos(a) * q * r() + run[0] * h * 0.45, p[1] - 0.03 + run[1] * h * 0.45, p[2] + sin(a) * q * r() + run[2] * h * 0.45];
    grain(b, at, [cos(a + 1.5) * 0.7 + b.sun[0] * 0.4, 0.55, sin(a + 1.5) * 0.7 + b.sun[2] * 0.4], run, [h * 0.27, w * 0.36, w * 0.18], tone(mix3(root, tip, 0.15 + 0.85 * k), 0.9 + 0.22 * r()), { ao: 120 + 120 * k, sun: 8 + 6 * k, sway: 70 + 90 * k, hard: 7 });
  }
}
function pebble(b: Brush, p: Vec3, r: Dice, s: number, c: Vec3): void {
  const a = r() * TAU, run: Vec3 = [cos(a), 0, sin(a)], k = 0.78 + 0.4 * r();
  grain(b, [p[0], p[1] + s * 0.18, p[2]], [0.12 * (r() - 0.5), 1, 0.12 * (r() - 0.5)], run, [s * 0.5, s * (0.3 + 0.12 * r()), s * 0.3], tone(c, k * 0.62), { ao: 150, sun: 7, hard: 12 });
  mark(b, [p[0] + b.sun[0] * s * 0.12, p[1] + s * 0.44, p[2] + b.sun[2] * s * 0.12], [b.sun[0] * 0.3, 1, b.sun[2] * 0.3], run, s * 0.36, s * 0.2, tone(c, k * 1.08, 0.015), { hard: 8, ao: 240 });
}
function fleck(b: Brush, p: Vec3, r: Dice, s: number, c: Vec3, lift = 0.02, lit = 0): void {
  const a = r() * TAU; mark(b, [p[0], p[1] + lift, p[2]], [0.2 * (r() - 0.5), 1, 0.2 * (r() - 0.5)], [cos(a), 0, sin(a)], s, s * (0.4 + 0.4 * r()), c, { hard: 10, glow: lit });
}
/** Weed, shells and small wood, left in a line by the last high water. */
function wrack(d: Dressing, share: number, weed: Vec3, shell: Vec3): void {
  if (d.t.dry) return;
  const { b, t, r } = d, line = t.high + 0.02;
  d.sow(share, (l) => max(0.7 * clamp(1 - abs(l.y - line - 0.09 * (flatNoise(l.x, l.z, 5, 8) - 0.5)) / 0.09), 0.05 * clamp(1 - abs(l.y - (t.sea + t.high) / 2) / 0.5)), (l, p) => {
    const a = Math.atan2(l.fx, -l.fz) + 0.9 * (r() - 0.5);
    if (r() < 0.72) for (let i = 0; i < 3; i++) mark(b, [p[0] + 0.3 * (r() - 0.5), p[1] + 0.03 + 0.02 * i, p[2] + 0.3 * (r() - 0.5)], [0, 1, 0], [cos(a + r() - 0.5), 0.1 * (r() - 0.5), sin(a + r() - 0.5)], 0.16 + 0.16 * r(), 0.028 + 0.03 * r(), tone(weed, 0.7 + 0.7 * r()), { hard: 5, ao: 190 });
    else if (r() < 0.75) fleck(b, p, r, 0.045 + 0.03 * r(), tone(shell, 0.9 + 0.2 * r()), 0.04);
    else strand(b, [p, add(p, [cos(a) * 0.45, 0.07, sin(a) * 0.45]), add(p, [cos(a) * 0.95, 0.04, sin(a) * 0.95])], { r: 0.03, tip: 0.014, colour: [0.6, 0.55, 0.48], n: 3 });
  });
}
/** A stroke in the crack nearest to p, `off` metres away. It lies on the slope it is in: laid level it would stand out of a hillside like a shard of slate. */
function crack(d: Dressing, l: Lie, p: Vec3, c: { readonly dx: number; readonly dz: number }, off: number, long: number, wide: number, rgb: Vec3, o: { hard?: number; ao?: number; glow?: number }): Vec3 {
  const x = p[0] - c.dz * off, z = p[2] + c.dx * off, q: Vec3 = [x, d.t.y(x, z) + 0.012, z], gx = -l.fx * l.steep, gz = -l.fz * l.steep;
  mark(d.b, q, [-gx, 1, -gz], [c.dx, gx * c.dx + gz * c.dz, c.dz], long, wide, rgb, o); return q;
}
/** Stones the sea has rounded and sorted, thickest where the waves break at high water. */
function shingle(d: Dressing, share: number, c: Vec3, size = 0.2, spread = 0.35): void {
  if (d.t.dry) return;
  const { b, t, r } = d, rust: Vec3 = [0.56, 0.4, 0.32], blue: Vec3 = [0.4, 0.45, 0.52];
  d.sow(share, (l) => clamp(1 - abs(l.y - t.high + 0.12) / spread) * ease(0.42, 0.62, flatNoise(l.x, l.z, 9, 5)), (l, p) => { const n = 2 + floor(3 * r()); for (let i = 0; i < n; i++) { const x = p[0] + 0.8 * (r() - 0.5), z = p[2] + 0.8 * (r() - 0.5), k = r(); pebble(b, [x, t.y(x, z), z], r, size * (0.35 + 0.9 * r() * r()), k < 0.2 ? rust : k < 0.45 ? blue : mix3(c, [0.86, 0.84, 0.8], 0.4 * r())); } void l; });
}

const COUNTRIES: Readonly<Record<string, (base: Vec3, stuff: (n: string) => Vec3, salt: number) => Country>> = {
  grass: (base, stuff, salt) => {
    const deep = mix3(base, [0.08, 0.25, 0.2], 0.6), sun = mix3(base, [0.72, 0.74, 0.3], 0.42), straw = mix3(base, [0.86, 0.74, 0.42], 0.66), sand = stuff('sand'), earth = mix3(stuff('peat'), sand, 0.45), rock = stuff('rock');
    return {
      ink(l, coat, r) {
        const big = flatNoise(l.x, l.z, 26, salt), mid = flatNoise(l.x, l.z, 6.5, salt + 1), k = clamp((big - 0.5) * 1.7 + (mid - 0.5) * 1.5 + 0.42 + (l.tall - 0.4) * 0.3 + (coat === 2 ? 0.22 : 0));
        let c = k < 0.5 ? mix3(deep, base, k * 2) : mix3(base, sun, k * 2 - 1);
        c = mix3(c, straw, clamp((flatNoise(l.x, l.z, 15, salt + 2) - 0.52) * 3.4 + (l.tall - 0.55) * 0.5) * 0.75);
        c = mix3(c, mix3(rock, earth, 0.4 + 0.5 * r()), ease(0.42, 0.75, l.steep));
        return mix3(c, tone(mix3(earth, sand, 0.3 + 0.25 * mid), 1.02), l.worn);
      },
      dress(d) {
        const { b, t, r } = d, bloom: readonly Vec3[] = [[0.93, 0.9, 0.82], [0.92, 0.76, 0.32], [0.72, 0.5, 0.72]];
        d.sow(0.72, (l) => (l.shore > 0.6 ? 0 : (1 - l.worn) * (0.4 + 0.6 * ease(0.4, 0.62, flatNoise(l.x, l.z, 7, salt + 4)) + 0.5 * ease(0.05, 0.4, l.worn) * (1 - l.worn)) * (0.4 + 0.6 * t.near(l.x, l.z)) * ease(0.8, 0.5, l.steep)), (l, p) => {
          const c = d.ink(l.x, l.z), dryness = ease(0.45, 0.65, flatNoise(l.x, l.z, 11, salt + 5));
          tussock(b, p, r, lerp(0.3, 0.75, r() * (0.4 + 0.6 * dryness)), tone(c, 0.72), mix3(mix3(c, [0.8, 0.84, 0.4], 0.6), straw, dryness * 0.7), 6);
        });
        d.sow(0.1, (l) => (l.shore > 0.3 ? 0 : (1 - l.worn) * ease(0.6, 0.7, flatNoise(l.x, l.z, 8, salt + 6))), (l, p) => { const c = bloom[floor(flatNoise(l.x, l.z, 14, salt + 7) * 2.99)]!; for (let i = 0; i < 6; i++) { const x = p[0] + 1.3 * (r() - 0.5), z = p[2] + 1.3 * (r() - 0.5); fleck(b, [x, t.y(x, z), z], r, 0.008 + 0.007 * r(), tone(c, 0.9 + 0.2 * r()), 0.1 + 0.16 * r()); } });
        d.sow(0.06, (l) => l.worn * 0.7 * (1 - l.worn * 0.5), (l, p) => pebble(b, p, r, 0.06 + 0.1 * r(), mix3(rock, sand, r())));
        shingle(d, 0.12, rock); wrack(d, 0.05, [0.3, 0.27, 0.16], [0.92, 0.88, 0.82]);
      },
    };
  },
  sand: (base, stuff, salt) => {
    const pale = mix3(base, [1, 0.95, 0.82], 0.45), gold = mix3(base, [0.82, 0.6, 0.34], 0.36), cool = mix3(base, [0.68, 0.53, 0.42], 0.5), marram = mix3(stuff('grass'), [0.7, 0.68, 0.44], 0.55), rock = stuff('rock');
    const ripple = (l: Lie): number => sin((l.x * 0.86 + l.z * 0.5 + 6 * flatNoise(l.x, l.z, 14, salt, 1)) * 1.7);
    return {
      aspect: 4.4,
      // Wind lays sand in ripples, and the ripples bend.
      run: (l) => { const n = flatNoise(l.x, l.z, 14, salt, 1), u = 0.86 + (6 * (flatNoise(l.x + 0.7, l.z, 14, salt, 1) - n)) / 0.7, v = 0.5 + (6 * (flatNoise(l.x, l.z + 0.7, 14, salt, 1) - n)) / 0.7; return [Math.atan2(u, -v), 0.85 * ease(0.4, 0.1, l.steep)]; },
      ink(l, coat, r) {
        const big = flatNoise(l.x, l.z, 22, salt + 1), w = ripple(l) * (0.5 + 0.5 * flatNoise(l.x, l.z, 13, salt + 2));
        let c = big < 0.5 ? mix3(cool, base, clamp(big * 2.4 - 0.2)) : mix3(base, gold, clamp((big - 0.5) * 2.6));
        c = mix3(c, w > 0 ? pale : tone(cool, 0.9), abs(w) * (coat === 0 ? 0.2 : 0.42));
        if (l.tall > 0.45) c = mix3(c, mix3(marram, base, 0.25), ease(0.52, 0.72, flatNoise(l.x, l.z, 9, salt + 3) + (l.tall - 0.5) * 0.35) * 0.42 * (1 - l.worn));
        c = mix3(c, mix3(rock, c, 0.4 * r()), ease(0.5, 0.8, l.steep) * 0.6);
        return mix3(c, mix3(tone(cool, 0.92), pale, 0.3), l.worn * 0.75);
      },
      dress(d) {
        const { b, r } = d;
        d.sow(0.5, (l) => (l.shore > 0.25 ? 0 : (1 - l.worn) * ease(0.5, 0.68, flatNoise(l.x, l.z, 9, salt + 3) + (l.tall - 0.5) * 0.35)), (_l, p) => tussock(b, p, r, 0.75, tone(marram, 0.75), mix3(marram, [0.92, 0.86, 0.6], 0.6), 8, 0.62));
        d.sow(0.05, (l) => l.worn * 0.8, (l, p) => { const [x, z] = d.t.way(l.x, l.z); mark(b, add(p, [0, 0.012, 0]), [0, 1, 0], [x, 0, z], 0.1, 0.045, tone(cool, 0.62), { hard: 8, alpha: 0.8 }); });
        shingle(d, 0.27, mix3(rock, base, 0.3), 0.24, 0.42); wrack(d, 0.18, [0.29, 0.25, 0.15], [0.97, 0.92, 0.86]);
      },
    };
  },
  stone: (base, stuff, salt) => {
    const pale = mix3(base, [0.86, 0.84, 0.8], 0.42), dark = mix3(base, [0.24, 0.24, 0.32], 0.55), rust = mix3(base, [0.62, 0.42, 0.3], 0.4), moss = mix3(stuff('grass'), dark, 0.3), size = 3.1;
    return {
      aspect: 2.2,
      run: (l) => { const c = crazed(l.x, l.z, size, salt); return [Math.atan2(c.dz, c.dx) + (c.edge > 0.5 ? c.id * 3 : 0), 0.9]; },
      ink(l, coat, r) {
        const c = crazed(l.x + 0.7 * flatNoise(l.x, l.z, 2, salt), l.z, size, salt), v = c.id;
        let k = v < 0.4 ? mix3(dark, base, 0.35 + v * 1.6) : v < 0.62 ? mix3(base, rust, (v - 0.4) * 3) : mix3(base, pale, (v - 0.5) * 2);
        if (c.edge < 0.26) k = mix3(k, coat === 2 ? pale : tone(dark, 0.7), 0.7);
        k = mix3(k, moss, ease(0.54, 0.7, flatNoise(l.x, l.z, 8, salt + 1)) * (c.edge < 0.5 ? 0.85 : 0.4) * (1 - l.worn));
        return mix3(k, tone(mix3(pale, base, 0.4), 0.98 + 0.08 * r()), l.worn * 0.65);
      },
      dress(d) {
        const { b, r, t } = d;
        d.sow(0.34, (l) => 0.15 + 0.6 * ease(0.4, 0.1, crazed(l.x, l.z, size, salt).edge) * ease(0.5, 0.62, flatNoise(l.x, l.z, 6, salt + 3)), (l, p) => { const c = crazed(l.x, l.z, size, salt); crack(d, l, p, c, c.edge, 0.13 + 0.15 * r(), 0.016 + 0.014 * r(), mix3(d.ink(l.x, l.z), tone(dark, 0.62), 0.6), { hard: 3, ao: 190 }); });
        d.sow(0.24, (l) => (1 - l.worn) * 0.8 * ease(0.55, 0.7, flatNoise(l.x, l.z, 8, salt + 1)), (_l, p) => tussock(b, p, r, 0.22, tone(moss, 0.7), mix3(moss, [0.8, 0.8, 0.5], 0.45), 6, 0.6));
        d.sow(0.3, (l) => (1 - l.worn) * (0.1 + ease(0.52, 0.7, flatNoise(l.x, l.z, 5, salt + 4))), (_l, p) => { for (let i = 0; i < 3; i++) { const x = p[0] + r() - 0.5, z = p[2] + r() - 0.5; pebble(b, [x, t.y(x, z), z], r, 0.08 + 0.3 * r() * r() * r(), mix3(base, r() < 0.5 ? pale : dark, 0.5 * r())); } });
        d.sow(0.05, () => 0.3, (_l, p) => { const c: Vec3 = r() < 0.5 ? [0.82, 0.66, 0.28] : [0.78, 0.82, 0.74]; for (let i = 0; i < 4; i++) fleck(b, add(p, [0.3 * (r() - 0.5), 0, 0.3 * (r() - 0.5)]), r, 0.05 + 0.06 * r(), c, 0.015); });
        shingle(d, 0.05, base, 0.3, 0.5); wrack(d, 0.06, [0.22, 0.24, 0.12], [0.9, 0.88, 0.82]);
      },
    };
  },
  ash: (base, stuff, salt) => {
    const pale = mix3(base, [0.82, 0.8, 0.8], 0.42), dark = mix3(base, [0.12, 0.1, 0.14], 0.68), rose = mix3(base, [0.56, 0.34, 0.32], 0.35), hot = stuff('ember'), size = 5.2;
    const live = (l: Lie): number => ease(0.6, 0.74, flatNoise(l.x, l.z, 17, salt + 5)) * (1 - l.shore);
    return {
      aspect: 3.6,
      run: (l) => [0.5 + 2.2 * flatNoise(l.x, l.z, 24, salt), 0.7 * ease(0.4, 0.15, l.steep)],
      ink(l, coat) {
        const big = flatNoise(l.x, l.z, 16, salt + 1), drift = sin(l.x * 0.5 - l.z * 0.8 + 5 * flatNoise(l.x, l.z, 12, salt + 2));
        let c = mix3(dark, base, clamp(big * 2 - 0.35)); c = mix3(c, pale, clamp(drift * 0.6 + (big - 0.4)) * (coat === 0 ? 0.35 : 0.75)); c = mix3(c, rose, ease(0.55, 0.75, flatNoise(l.x, l.z, 10, salt + 3)) * 0.6);
        if (live(l) > 0 && crazed(l.x, l.z, size, salt).edge < 0.4) c = mix3(c, tone(dark, 0.6), live(l));
        return mix3(c, tone(dark, 1.15), l.worn * 0.6);
      },
      dress(d) {
        const { b, r } = d, char: Vec3 = [0.1, 0.09, 0.11];
        d.sow(0.2, (l) => live(l) * 1.4 * ease(0.8, 0.2, crazed(l.x, l.z, size, salt).edge), (l, p) => { const c = crazed(l.x, l.z, size, salt), q = crack(d, l, p, c, c.edge * 0.9, 0.16 + 0.14 * r(), 0.022, mix3(hot, [0.9, 0.2, 0.06], 0.7 * r()), { hard: 5, glow: 150 + 90 * r() }); if (r() < 0.3) b.cloud.push(add(q, [0, 0.08, 0]), [0, 0, 0, 1], [0.32, 0.1, 0.32], hot, 0.1, { kind: KIND.GLOW, glow: 255 }); });
        // What was heather: low tufts of burnt twigs, thin and many. One stem alone, thick enough to see from afar, is a blade stuck in the ground from close by.
        d.sow(0.34, (l) => 0.03 + 0.8 * ease(0.52, 0.7, flatNoise(l.x, l.z, 12, salt + 7)), (l, p) => {
          const under = d.ink(l.x, l.z), root = mix3(under, char, 0.55), tip = mix3(under, [0.5, 0.42, 0.4], 0.55), big = 0.14 + 0.2 * r() * r();
          for (let i = 0; i < 6; i++) { const a = (i + 0.7 * r()) * (TAU / 6), h = big * (0.6 + 0.6 * r()), out = big * (0.35 + 0.5 * r()), foot = add(p, [cos(a) * 0.05, -0.02, sin(a) * 0.05]); strand(b, [foot, add(foot, [cos(a) * out * 0.4, h * 0.65, sin(a) * out * 0.4]), add(foot, [cos(a + 0.4) * out, h, sin(a + 0.4) * out])], { r: 0.012, tip: 0.005, colour: root, tipColour: tip, n: 2, hard: 6, tipSway: 40 }); }
        });
        d.sow(0.36, (l) => 0.12 + 0.6 * ease(0.5, 0.66, flatNoise(l.x, l.z, 7, salt + 8)), (_l, p) => pebble(b, p, r, 0.06 + 0.32 * r() * r() * r(), r() < 0.6 ? [0.22, 0.2, 0.23] : pale));
        wrack(d, 0.05, char, pale); shingle(d, 0.05, [0.24, 0.23, 0.27], 0.22);
      },
    };
  },
  snow: (base, stuff, salt) => {
    const blue = mix3(base, [0.52, 0.64, 0.86], 0.5), warm = mix3(base, [1, 0.94, 0.86], 0.6), violet = mix3(base, [0.62, 0.6, 0.82], 0.42), rock = stuff('rock'), ice: Vec3 = [0.56, 0.72, 0.78];
    return {
      aspect: 4,
      run: (l) => [2.1 + 1.6 * (flatNoise(l.x, l.z, 28, salt) - 0.5), 0.75 * ease(0.45, 0.15, l.steep)],
      ink(l, coat, r) {
        const drift = sin(l.x * 0.42 + l.z * 0.75 + 4.5 * flatNoise(l.x, l.z, 11, salt + 1)), big = flatNoise(l.x, l.z, 19, salt + 2);
        let c = drift < 0 ? mix3(base, big < 0.5 ? blue : violet, -drift * (coat === 0 ? 0.9 : 0.75)) : mix3(base, warm, drift * 0.8);
        c = mix3(c, tone(rock, 0.8 + 0.4 * r()), ease(0.5, 0.72, l.steep + 0.25 * (flatNoise(l.x, l.z, 3, salt + 3) - 0.5)));
        c = mix3(c, ice, l.shore * 0.6);
        return mix3(c, mix3(blue, [0.5, 0.48, 0.5], 0.42), l.worn * 0.85);
      },
      dress(d) {
        const { b, r } = d;
        d.sow(0.3, (l) => (1 - l.worn) * (0.06 + 0.7 * ease(0.55, 0.7, flatNoise(l.x, l.z, 9, salt + 5))), (_l, p) => tussock(b, p, r, 0.42, [0.42, 0.34, 0.24], [0.8, 0.68, 0.44], 5, 0.5));
        d.sow(0.2, () => 0.6, (_l, p) => { b.cloud.push(add(p, [0, 0.04, 0]), [0, 0, 0, 1], [0.012, 0.012, 0.012], [1, 1, 1], 0.9, { kind: KIND.GLOW, glow: 220, sway: 30 }); });
        d.sow(0.25, (l) => l.worn, (l, p) => { const [x, z] = d.t.way(l.x, l.z), s = r() < 0.5 ? 0.13 : -0.13; mark(b, add(p, [-z * s, 0.015, x * s]), [0, 1, 0], [x, 0, z], 0.13, 0.055, mix3(blue, [0.36, 0.42, 0.6], 0.5), { hard: 10, ao: 170, sun: 5 }); });
        d.sow(0.2, (l) => 0.08 + ease(0.35, 0.6, l.steep), (_l, p) => { const s = 0.1 + 0.4 * r() * r(); pebble(b, p, r, s, rock); fleck(b, add(p, [0, s * 0.46, 0]), r, s * 0.32, base, 0); });
        shingle(d, 0.05, rock, 0.2);
      },
    };
  },
  peat: (base, stuff, salt) => {
    const black = mix3(base, [0.09, 0.07, 0.09], 0.65), rust = mix3(base, [0.55, 0.28, 0.13], 0.55), olive = mix3(stuff('grass'), [0.36, 0.33, 0.13], 0.6), heather = mix3(base, [0.5, 0.27, 0.42], 0.6), sky: Vec3 = [0.34, 0.38, 0.42];
    const bog = (l: Lie): number => ease(0.58, 0.68, flatNoise(l.x, l.z, 7, salt + 4)) * ease(0.3, 0.1, l.steep) * (1 - l.worn) * (1 - l.shore);
    return {
      aspect: 2.8,
      ink(l, coat, r) {
        const big = flatNoise(l.x, l.z, 18, salt), mid = flatNoise(l.x, l.z, 5, salt + 1), k = clamp((big - 0.5) * 2 + (mid - 0.5) * 1.6 + 0.5);
        let c = k < 0.35 ? mix3(black, base, k / 0.35) : k < 0.65 ? mix3(base, rust, (k - 0.35) * 2.6) : mix3(rust, olive, (k - 0.65) * 2.8);
        c = mix3(c, heather, ease(0.55, 0.7, flatNoise(l.x, l.z, 12, salt + 2)) * 0.75); if (coat === 2) c = mix3(c, [0.72, 0.6, 0.36], 0.28 * r());
        return mix3(mix3(c, tone(black, 0.7), bog(l)), tone(mix3(black, base, 0.65), 1.05), l.worn);
      },
      dress(d) {
        const { b, t, r } = d;
        d.sow(0.13, (l) => bog(l) * 1.5, (_l, p) => b.cloud.push([p[0], p[1] + 0.05, p[2]], facing([0, 1, 0], [1, 0, r() - 0.5]), [0.5 + 0.3 * r(), 0.26, 0.01], sky, 0.86, { kind: KIND.STROKE, hard: 0, sway: 40 }));
        d.sow(0.55, (l) => (1 - l.worn) * (1 - bog(l)) * (0.15 + ease(0.42, 0.62, flatNoise(l.x, l.z, 6, salt + 6))), (l, p) => { const pick = flatNoise(l.x, l.z, 9, salt + 7), c = pick < 0.45 ? rust : pick < 0.56 ? olive : heather; tussock(b, p, r, 0.42 + 0.2 * r(), tone(mix3(c, black, 0.5), 0.9), mix3(c, pick < 0.56 ? [0.88, 0.68, 0.36] : [0.78, 0.5, 0.66], 0.5), 7, 0.55); });
        d.sow(0.14, (l) => ease(0.52, 0.62, flatNoise(l.x, l.z, 9, salt + 8)) * (1 - l.worn), (_l, p) => { for (let i = 0; i < 3; i++) { const x = p[0] + 0.7 * (r() - 0.5), z = p[2] + 0.7 * (r() - 0.5), y = t.y(x, z), h = 0.35 + 0.25 * r(), l = 0.1 * (r() - 0.3); strand(b, [[x, y, z], [x + l, y + h, z]], { r: 0.008, colour: [0.4, 0.38, 0.2], n: 1, tipSway: 80 }); /* A tuft of cotton, blown to one side: a ragged head and not a ball. */ for (const [e, up, c] of [[0, 0.02, 0.8], [0.022, 0.034, 0.92], [0.05, 0.028, 0.98]] as const) grain(b, [x + l + e, y + h + up, z + e * 0.4], [0.2, 1, 0], [1, 0.25 - e * 8, 0.3], [0.034 - e * 0.2, 0.017, 0.02], [c, c * 0.985, c * 0.94], { hard: 7, sway: 120 }); } });
        shingle(d, 0.08, stuff('rock')); wrack(d, 0.1, [0.2, 0.18, 0.1], [0.8, 0.78, 0.7]);
      },
    };
  },
  tile: (base, stuff, salt) => {
    const pale = mix3(base, [0.9, 0.76, 0.62], 0.42), dark = mix3(base, [0.24, 0.13, 0.15], 0.5), stone = stuff('stone'), slip = mix3(base, [0.3, 0.42, 0.46], 0.62), moss = mix3(stuff('grass'), dark, 0.35);
    // Laid in arcs, the way a mason with a string and a peg lays a court.
    const lay = (x: number, z: number): { u: number; v: number; a: number; q: number; id: number; band: boolean } => { const px = x + 19, pz = z - 27, q = Math.hypot(px, pz), a = Math.atan2(pz, px), row = floor(q / 0.95), w = 1.35, u = (a * q) / w + (row & 1) * 0.5, col = floor(u); return { u: u - col, v: q / 0.95 - row, a, q, id: noise3(col * 5.7 + 0.5, salt, row * 9.3 + 0.5), band: row % 9 === 0 }; };
    return {
      aspect: 1.7,
      run: (l) => [lay(l.x, l.z).a + PI / 2, 1],
      ink(l, coat, r) {
        const c = lay(l.x, l.z); let k = c.band ? mix3(slip, stone, 0.5 * c.id) : c.id < 0.4 ? mix3(dark, base, 0.4 + c.id) : c.id > 0.62 ? mix3(base, pale, (c.id - 0.55) * 2) : mix3(base, stone, 0.25 * r());
        if (coat === 0) k = tone(mix3(k, dark, 0.6), 0.8);
        k = mix3(k, stone, ease(0.56, 0.72, flatNoise(l.x, l.z, 13, salt + 1)) * 0.5); k = mix3(k, moss, ease(0.6, 0.74, flatNoise(l.x, l.z, 6, salt + 2)) * 0.7 * (1 - l.worn));
        return mix3(mix3(k, tone(pale, 1.02), l.worn * 0.5), tone(stone, 0.85), ease(0.4, 0.7, l.steep));
      },
      dress(d) {
        const { b, r } = d;
        d.sow(0.6, () => 0.9, (l, p) => { const c = lay(l.x, l.z), side = r() < 0.6, k = side ? (c.v < 0.5 ? -c.v : 1 - c.v) * 0.95 : (c.u < 0.5 ? -c.u : 1 - c.u) * 1.35, dir: Vec3 = side ? [cos(c.a), 0, sin(c.a)] : [-sin(c.a), 0, cos(c.a)], run: Vec3 = side ? [-dir[2], 0, dir[0]] : [cos(c.a), 0, sin(c.a)]; const x = p[0] + dir[0] * k, z = p[2] + dir[2] * k; mark(b, [x, d.t.y(x, z) + 0.02, z], [0, 1, 0], run, side ? 0.34 : 0.2, 0.022, tone(dark, 0.55), { hard: 9, ao: 150 }); });
        d.sow(0.22, (l) => (1 - l.worn) * ease(0.56, 0.7, flatNoise(l.x, l.z, 6, salt + 2)), (_l, p) => tussock(b, p, r, 0.2, tone(moss, 0.75), mix3(moss, [0.82, 0.8, 0.46], 0.45), 5, 0.6));
        shingle(d, 0.06, stone); wrack(d, 0.05, [0.24, 0.24, 0.14], [0.9, 0.86, 0.8]);
      },
    };
  },
  salt: (base, _stuff, salt) => {
    const white = mix3(base, [0.86, 0.83, 0.77], 0.75), grey = mix3(base, [0.5, 0.53, 0.62], 0.72), rose = mix3(base, [0.8, 0.5, 0.48], 0.72), brine = mix3(base, [0.36, 0.62, 0.64], 0.8), ochre = mix3(base, [0.7, 0.5, 0.28], 0.66), size = 6.4;
    const pan = (l: Lie): number => ease(0.56, 0.66, flatNoise(l.x, l.z, 13, salt + 3)) * ease(0.22, 0.08, l.steep) * (1 - l.worn);
    return {
      aspect: 2.6,
      run: (l) => { const c = crazed(l.x, l.z, size, salt); return [Math.atan2(c.dz, c.dx), c.edge < 0.7 ? 1 : 0.55]; },
      ink(l, coat, r) {
        const c = crazed(l.x, l.z, size, salt), big = flatNoise(l.x, l.z, 24, salt + 1);
        let k = mix3(grey, white, clamp(big * 1.5 - 0.2 + 0.4 * c.id)); k = mix3(k, rose, ease(0.54, 0.74, flatNoise(l.x, l.z, 30, salt + 2)) * 0.8); k = mix3(k, ochre, ease(0.58, 0.72, flatNoise(l.x, l.z, 19, salt + 6)) * 0.5);
        k = mix3(k, mix3(brine, rose, c.id), pan(l) * 0.85); if (c.edge < 0.62) k = mix3(k, coat === 0 ? grey : tone(white, 1.02), 0.8); else k = tone(k, 0.86 + 0.14 * c.id);
        return tone(mix3(k, tone(mix3(grey, ochre, 0.35 + 0.2 * r()), 0.92), l.worn * 0.8), 0.86);
      },
      dress(d) {
        const { b, t, r } = d;
        // The rims stand up a finger's height, and catch the light on one side.
        d.sow(0.46, (l) => 0.9 * ease(0.9, 0.1, crazed(l.x, l.z, size, salt).edge) * (1 - l.worn * 0.8) * (1 - 0.7 * l.shore), (l, p) => { const c = crazed(l.x, l.z, size, salt), x = p[0] - c.dz * c.edge, z = p[2] + c.dx * c.edge, y = t.y(x, z), run: Vec3 = [c.dx, 0, c.dz], s = c.dz * b.sun[0] - c.dx * b.sun[2] > 0 ? 1 : -1, w = 0.26 + 0.22 * r(); mark(b, [x - s * c.dz * 0.06, y + 0.015, z + s * c.dx * 0.06], [-s * c.dz * 0.6, 1, s * c.dx * 0.6], run, w, 0.05, mix3(grey, [0.5, 0.52, 0.64], 0.45), { hard: 7, ao: 170, sun: 5 }); mark(b, [x + s * c.dz * 0.03, y + 0.05, z - s * c.dx * 0.03], [s * c.dz * 0.7, 1, -s * c.dx * 0.7], run, w, 0.045, white, { hard: 7, ao: 255 }); });
        d.sow(0.16, (l) => pan(l) * (1 - l.shore) * 1.2, (_l, p) => b.cloud.push([p[0], p[1] + 0.035, p[2]], facing([0, 1, 0], [1, 0, 0.6 * (r() - 0.5)]), [0.55 + 0.4 * r(), 0.3, 0.01], mix3(brine, rose, r() * 0.7), 0.7, { kind: KIND.STROKE, hard: 0, sway: 40 }));
        d.sow(0.12, () => 0.5, (_l, p) => { const n = 2 + floor(r() * 3); for (let i = 0; i < n; i++) { const s = 0.03 + 0.07 * r(); grain(b, add(p, [0.3 * (r() - 0.5), s * 0.5, 0.3 * (r() - 0.5)]), [r() - 0.5, 1, r() - 0.5], [1, 0, r() - 0.5], [s * 0.6, s * 0.5, s * 0.5], tone(white, 0.9 + 0.15 * r()), { hard: 14 }); } });
        d.sow(0.06, (l) => ease(0.6, 0.7, flatNoise(l.x, l.z, 11, salt + 8)) * (1 - l.worn), (_l, p) => tussock(b, p, r, 0.26, [0.42, 0.24, 0.24], [0.74, 0.4, 0.36], 6, 0.7));
        shingle(d, 0.06, grey, 0.16); wrack(d, 0.05, [0.4, 0.3, 0.24], white);
      },
    };
  },
};
const easts = new WeakMap<Place, Place>();
/** A place between two worlds as its east half has it, or null where a place is all of one world. */
export function eastOf(place: Place): Place | null {
  const { beyond } = place.look; if (!beyond) return null;
  const had = easts.get(place); if (had) return had;
  const east = { ...place, look: beyond }, land = known.get(place); if (!land) return east;
  known.set(east, land); easts.set(place, east); return east;
}
/** Where the line between the two halves runs: how far east of the middle it is, so far south. */
const lineAt = (z: number): number => 2.6 * (flatNoise(0.5, z, 9, 71) - 0.5) + 0.9 * (flatNoise(3.5, z, 2.6, 72) - 0.5);
/** The ground of a place. Where two worlds meet each lays its own, up to the line and no farther. */
function countryOf(place: Place): Country {
  const east = eastOf(place), west = countryIn(place); if (!east) return west;
  const other = countryIn(east), side = (l: Lie): Country => (l.x > lineAt(l.z) ? other : west);
  return {
    aspect: ((west.aspect ?? 3.2) + (other.aspect ?? 3.2)) / 2, ink: (l, coat, r) => side(l).ink(l, coat, r), run: (l) => side(l).run?.(l) ?? [0, 0],
    dress(d) { for (const c of [west, other]) c.dress({ ...d, sow: (share, want, put) => d.sow(share / 2, (l) => (side(l) === c ? want(l) : 0), put) }); },
  };
}
/** Grounds a world made up for itself are painted by whichever of these their colour is nearest to. */
function countryIn(place: Place): Country {
  const c = of255(place.look.stuff[place.look.ground]), stuff = (n: string): Vec3 => of255(place.look.stuff[n]);
  const near = (): string => { const s = max(...c) - min(...c), l = (c[0] + c[1] + c[2]) / 3; return l > 0.8 ? 'snow' : s < 0.09 ? (l < 0.45 ? 'ash' : 'stone') : c[1] >= c[0] ? 'grass' : l < 0.34 ? 'peat' : 'sand'; };
  return (filed(COUNTRIES, place.look.ground) ?? COUNTRIES[near()]!)(c, stuff, (place.seed % 89) + 1);
}

/** Everything about a spot, and the colour it is given: the country's own, then what the sea has done to it. */
function reader(place: Place, t: Terrain, land: Country): { lie(x: number, z: number, e?: number): Lie; ink(l: Lie, coat: number, r: Dice): Vec3; run(l: Lie): readonly [number, number] } {
  const water = of255(place.look.water), ground = place.look.ground, sand = of255(place.look.stuff[ground === 'grass' ? 'sand' : ground]), beach = ground === 'grass' ? mix3(sand, of255(place.look.stuff['rock']), 0.22) : sand, salt = (place.seed % 61) + 2;
  return {
    lie(x, z, e) {
      const y = t.y(x, z), [gx, gz] = t.slope(x, z, e), steep = Math.hypot(gx, gz), w = 0.5 * (flatNoise(x, z, 7, salt) - 0.5), trod = t.worn(x, z);
      return { x, y, z, steep, fx: steep > 1e-4 ? -gx / steep : 1, fz: steep > 1e-4 ? -gz / steep : 0, tall: clamp((y - t.low) / max(2.5, t.peak - t.low)), worn: trod <= 0 ? 0 : ease(0.3, 0.62, trod + 0.55 * (flatNoise(x, z, 1.6, salt + 1) - 0.5)),
        wet: t.dry ? 0 : ease(t.high + 0.12, t.high - 0.28, y + w * 0.35), under: t.dry ? 0 : max(0, t.sea - y), shore: t.dry ? 0 : ease(t.high + 0.95, t.high + 0.2, y + w) };
    },
    ink(l, coat, r) {
      let c = land.ink(l, coat, r);
      if (l.shore > 0 && ground === 'grass') c = mix3(c, tone(beach, 0.92 + 0.16 * flatNoise(l.x, l.z, 3, salt + 3)), l.shore);
      // Wet ground is darker, bluer and more itself.
      if (l.wet > 0) c = mix3(c, [c[0] * 0.56, c[1] * 0.6, c[2] * 0.66], l.wet * (0.75 + 0.25 * flatNoise(l.x, l.z, 2.4, salt + 4)));
      return l.under > 0 ? mix3(c, tone(water, 0.55), ease(0, 2.2, l.under)) : c;
    },
    run(l) {
      // Along the contour where it is gentle, down the fall where it is steep; angles are doubled to mix them, since a stroke has no front.
      const fall = Math.atan2(l.fz, l.fx), down = ease(0.16, 0.42, l.steep), drift = 5 * flatNoise(l.x, l.z, 30, salt + 6, 1), heed = clamp(l.steep * 9), said = land.run?.(l), k = said ? said[1] * (1 - l.shore * 0.6) : 0;
      let a = 0, b = 0; const mix = (angle: number, w: number): void => { a += w * cos(2 * angle); b += w * sin(2 * angle); };
      mix(fall, (1 - k) * heed * down); mix(fall + PI / 2, (1 - k) * heed * (1 - down)); mix(drift, (1 - k) * (1 - heed) + 0.05); if (said) mix(said[0], k);
      if (l.worn > 0.2) { const [x, z] = t.way(l.x, l.z); if (x || z) mix(Math.atan2(z, x), l.worn * 1.4); }
      const q = Math.atan2(b, a) / 2; return [cos(q), sin(q)];
    },
  };
}

// ── laying it down ──────────────────────────────────────────────────────────────────────

/** Points over a square of half-width `half`, each at least gap(x, z) from the rest. Tried in shuffled order over a fine lattice, so no rows show and no holes are left. */
function* spreading(half: number, least: number, most: number, gap: (x: number, z: number) => number, r: Dice, put: (x: number, z: number) => void): Generator<void, void> {
  const step = least * 0.62, n = ceil((2 * half) / step), bin = most, m = ceil((2 * half) / bin) + 2, head = new Int32Array(m * m).fill(-1), px: number[] = [], pz: number[] = [], next: number[] = [];
  const total = n * n; let stride = floor(total * 0.6180339) | 1; const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a); while (gcd(stride, total) !== 1) stride += 2;
  for (let k = 0, c = floor(r() * total); k < total; k++, c = (c + stride) % total) {
    if (k % 256 === 255) yield;
    const x = ((c % n) + r()) * step - half, z = (floor(c / n) + r()) * step - half; if (abs(x) > half || abs(z) > half) continue;
    const g = gap(x, z); if (g <= 0) continue;
    const reach = min(g, most), i = floor((x + half) / bin) + 1, j = floor((z + half) / bin) + 1; let free = true;
    for (let v = j - 1; v <= j + 1 && free; v++) for (let u = i - 1; u <= i + 1 && free; u++) for (let q = v < 0 || u < 0 || v >= m || u >= m ? -1 : head[v * m + u]!; q >= 0; q = next[q]!) if ((px[q]! - x) ** 2 + (pz[q]! - z) ** 2 < reach * reach) { free = false; break; }
    if (!free) continue;
    next.push(head[j * m + i]!); head[j * m + i] = px.length; px.push(x); pz.push(z); put(x, z);
  }
}
/** The same at one go. */
function spread(half: number, least: number, most: number, gap: (x: number, z: number) => number, r: Dice, put: (x: number, z: number) => void): void { const all = spreading(half, least, most, gap, r, put); while (!all.next().done); }
/** What share of sun reaches this far along the ground: hills shade what is behind them. */
function sunOver(t: Terrain, x: number, y: number, z: number, sun: Vec3): number {
  let v = 1; for (let d = 1.5; d < 34; d *= 1.55) { const over = t.y(x + sun[0] * d, z + sun[2] * d) - (y + 0.15 + sun[1] * d); if (over > 0) v = min(v, 1 - clamp(over / (0.12 * d))); } return v;
}
/** Splats a place of this many metres across is given at density 1. */
const allowance = (span: number): number => 28500 * min(1, (span / 120) ** 1.25);

/** Metres across one patch. The land is laid in patches, each an object of its own, so that the ones about the eye can give way to finer paint. */
const PATCH = 3.2;
const patchOf = (x: number, z: number): string => `lay${floor(x / PATCH)},${floor(z / PATCH)}`;
/**
 * Paints the land inside the place, up to about 30,000 splats at density 1 for one 120 m across. World metres: the brush must be one with no `at`.
 * Its parts are the patches, named `lay<i>,<j>`; Underfoot is given them. All of them are ground. With `only`, no other patch is painted: `unlike` names them.
 */
export function* paintGround(b: Brush, place: Place, only?: ReadonlySet<string>): Generator<void, void> {
  const patches = new Map<string, number>(), onto = (x: number, z: number): void => { const k = patchOf(x, z); b.cloud.pen.obj = patches.get(k) ?? (patches.set(k, b.part(k)), patches.get(k)!); }, left = (x: number, z: number): boolean => only !== undefined && !only.has(patchOf(x, z));
  const t = terrainOf(place, b.sun), land = countryOf(place), eye = reader(place, t, land), r = dice(place.seed ^ 0x6c0), area = 4 * t.half * t.half, all = allowance(2 * t.half) * b.density;
  // Shares of the paint for the three coats and for what lies on the ground.
  const sun: Vec3 = b.sun, closer = (x: number, z: number): number => { const deep = t.dry ? 0 : t.sea - t.y(x, z); return (1.12 - 0.36 * min(1.1, t.near(x, z))) * (1 + 1.4 * ease(0.2, 2, deep)); };
  // Shuffled points a gap apart settle at about 0.68 to a gap squared, and the sea floor is given fewer.
  let need = 0; for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) need += closer(((i + 0.5) / 20 - 1) * t.half, ((j + 0.5) / 20 - 1) * t.half) ** -2 / 1600;
  const gaps = [0.16, 0.42, 0.15].map((s) => max(0.3, sqrt((0.66 * area * need) / (all * s))));
  for (const [coat, g] of gaps.entries()) yield* spreading(t.half, g * 0.7, g * 2.4, (x, z) => { const y = t.y(x, z); return coat === 2 && y < t.sea - 0.1 ? 0 : g * min(2.4, closer(x, z)); }, r, (x, z) => {
    const below = t.decked(x, z); if (left(x, z) || t.drowned(x, z) || (below && coat > 0)) return; const l = eye.lie(x, z, max(0.45, g * 0.4)); if (coat === 0 && l.under > 5.5 && r() < 0.5) return;
    const g1 = g * min(2.4, closer(x, z)), run = eye.run(l), a = 0.32 * (r() - 0.5), dx = run[0] * cos(a) - run[1] * sin(a), dz = run[0] * sin(a) + run[1] * cos(a), asp = coat === 0 ? 1.45 : (land.aspect ?? 3.2) * (coat === 2 ? 1.9 : 1) * (0.8 + 0.4 * r());
    const [gx, gz] = t.slope(x, z, max(0.45, g * 0.4)), n = unit([-gx + 0.05 * (r() - 0.5), 1, -gz + 0.05 * (r() - 0.5)]), w = g1 * (coat === 0 ? 0.98 : coat === 1 ? 0.74 : 0.34) * (0.85 + 0.3 * r()); let sx = w * sqrt(asp), sy = w / sqrt(asp);
    // A flat stroke across a hollow or a brow is cut shorter until it lies on the ground.
    const y1 = l.y, off = (u: number, v: number): number => abs(t.y(x + u, z + v) - y1 - gx * u - gz * v);
    for (let k = 0; k < 4 && off(dx * sx * 1.6, dz * sx * 1.6) + off(-dx * sx * 1.6, -dz * sx * 1.6) > 0.16 + sx * 0.08; k++) sx *= 0.72;
    for (let k = 0; k < 3 && off(-dz * sy * 1.6, dx * sy * 1.6) + off(dz * sy * 1.6, -dx * sy * 1.6) > 0.16 + sy * 0.08; k++) sy *= 0.75;
    const shut = (u: number, v: number): boolean => t.drowned(u, v) || (!below && t.decked(u, v));
    for (let k = 0; k < 6 && (shut(x + dx * sx * 1.8, z + dz * sx * 1.8) || shut(x - dx * sx * 1.8, z - dz * sx * 1.8)); k++) sx *= 0.7;
    for (let k = 0; k < 6 && (shut(x - dz * sy * 1.8, z + dx * sy * 1.8) || shut(x + dz * sy * 1.8, z - dx * sy * 1.8)); k++) sy *= 0.7;
    sx = min(sx, sy * 7);
    const hollow = (t.y(x + 1.6, z) + t.y(x - 1.6, z) + t.y(x, z + 1.6) + t.y(x, z - 1.6)) / 4 - y1, open = t.open(x, z), lit = t.lit(x, z) * (0.3 + 0.7 * sunOver(t, x, y1, z, sun));
    let c = eye.ink(l, coat, r); const v = 1 + (coat === 0 ? 0.08 : coat === 1 ? 0.13 : 0.12) * (2 * r() - 1), warm = 0.03 * (r() - 0.5);
    if (coat === 0) c = mix3(c, SHADE, 0.3); if (coat === 2) c = mix3(c, [1, 0.97, 0.88], 0.08 + 0.08 * lit);
    c = mix3(c, SHADE, 0.32 * (1 - open)); onto(x, z);
    mark(b, [x, y1 + (coat === 0 ? -0.05 : coat === 1 ? 0.015 : 0.04), z], n, [dx, gx * dx + gz * dz, dz], sx, sy, tone(c, v, warm), { alpha: coat === 0 ? 1 : coat === 1 ? 0.96 : 0.8, hard: coat === 0 ? 12 : coat === 1 ? 8 : 4, ao: 255 * clamp((0.94 - hollow * 0.55) * (0.45 + 0.55 * open), 0.3), sun: 15 * lit, rand: r.u32() & 255 });
  });
  // Each kind of thing is sown in its turn, a few at a time.
  const beds: Generator<void, void>[] = []; land.dress(dressing(b, t, eye, r, all * 0.27, 0, 0, t.half, onto, left, beds)); for (const bed of beds) yield* bed;
}
/**
 * The patches where two places laid out on one grid do not lie alike: higher here than there, trodden, in the shade of something the other has not, or of another colour
 * altogether. `wet`: land lies otherwise where the sea comes, so that the water over it is not the same either. Null where they are not of one size.
 */
export function unlike(a: Place, b: Place, sun: Vec3): { readonly patches: ReadonlySet<string>; readonly wet: boolean } | null {
  const g = a.ground, k = b.ground; if (g.n !== k.n || g.cell !== k.cell) return null;
  const s = terrainOf(a, sun), t = terrainOf(b, sun), patches = new Set<string>(), cell = g.cell / 1000, soil = (p: Place): string => JSON.stringify([p, eastOf(p)].map((x) => x && [x.seed, x.look.ground, x.look.stuff[x.look.ground]])), all = soil(a) !== soil(b), low = max(s.high, t.high) + 0.15;
  let wet = s.sea !== t.sea || s.high !== t.high;
  for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) {
    const x = (i + 0.5) * cell - s.half, z = (j + 0.5) * cell - s.half, y0 = s.y(x, z), y1 = t.y(x, z), rise = abs(y0 - y1) > 0.05; if (rise && min(y0, y1) < low) wet = true;
    const name = patchOf(x, z); if (patches.has(name)) continue;
    if (all || rise || abs(s.worn(x, z) - t.worn(x, z)) > 0.2 || abs(s.open(x, z) - t.open(x, z)) > 0.12 || abs(s.lit(x, z) - t.lit(x, z)) > 0.25 || s.drowned(x, z) !== t.drowned(x, z) || s.decked(x, z) !== t.decked(x, z)) patches.add(name);
  }
  return { patches, wet: wet && !(s.dry && t.dry) };
}
function dressing(b: Brush, t: Terrain, eye: ReturnType<typeof reader>, r: Dice, room: number, cx: number, cz: number, half: number, onto?: (x: number, z: number) => void, left: (x: number, z: number) => boolean = () => false, beds?: Generator<void, void>[]): Dressing {
  const from = b.cloud, lie = (x: number, z: number): Lie => eye.lie(x, z);
  return { b, t, r, lie, ink: (x, z, coat = 1) => eye.ink(lie(x, z), coat, r),
    sow(share, want, put) { const bed = sowing(share, want, put); if (beds) beds.push(bed); else while (!bed.next().done); },
  };
  function* sowing(share: number, want: (l: Lie) => number, put: (l: Lie, p: Vec3) => void): Generator<void, void> {
    const stop = from.n + room * share; const tries = room * share * 6; let spared = 0, each = 4;
    for (let i = 0; i < tries && from.n + spared < stop; i++) {
      if (i % 128 === 127) yield;
      const x = cx + (2 * r() - 1) * half, z = cz + (2 * r() - 1) * half, k = r(); if (t.drowned(x, z) || t.decked(x, z)) continue; if (t.y(x, z) < t.sea - 0.3) continue;
      const l = lie(x, z); if (l.wet > 0.9 && l.y < t.sea) continue;
      // What is left out is counted, so that what is painted stands no closer than it would among the rest.
      if (k < want(l)) { if (left(x, z)) { spared += each; continue; } onto?.(x, z); const first = from.n, dim = t.open(x, z), lit = t.lit(x, z); put(l, [x, l.y, z]); each += (from.n - first - each) * 0.2; if (dim < 0.98 || lit < 0.98) for (let q = first; q < from.n; q++) { from.ao[q] = from.ao[q]! * (0.4 + 0.6 * dim); from.sun[q] = round(from.sun[q]! * lit); } }
    }
  }
}

// ── underfoot ───────────────────────────────────────────────────────────────────────────

/** How many patches of fine paint each way, with the eye in the middle one. */
const WIDE = 5;
/**
 * The ground within a few steps of the eye, in paint four times as fine as the rest. As the eye comes to a patch it is painted, comes up over the broad
 * strokes, and those then give way to it; behind the eye it goes back. The same patch is always the same. It keeps a fixed number of splats and objects
 * of the cloud it is given, all of them ground.
 */
export class Underfoot {
  private readonly slots: { readonly obj: number; key: string; x: number; z: number }[] = [];
  private readonly broad = new Map<string, number>();
  private dimmed = new Map<string, number>();
  private readonly each: number;
  /** `parts` are those of the brush paintGround was given. */
  constructor(private readonly o: { readonly cloud: Cloud; place: Place; readonly density: number; readonly sun: Vec3; readonly uni?: number; readonly next: () => number; readonly parts: readonly { readonly obj: number; readonly name: string }[] }) {
    this.each = round(340 * max(0.35, o.density));
    for (const p of o.parts) if (p.name.startsWith('lay')) this.broad.set(p.name, p.obj);
    for (let i = 0; i < WIDE * WIDE; i++) { const n = o.next(); this.slots.push({ obj: n, key: '', x: 0, z: 0 }); for (let k = 0; k < this.each; k++) o.cloud.push([0, -900, 0], [0, 0, 0, 1], [1e-4, 1e-4, 1e-4], [0, 0, 0], 0, { obj: n, uni: o.uni ?? 0 }); }
  }
  get objects(): readonly number[] { return this.slots.map((s) => s.obj); }
  /**
   * Call as the eye moves; paints at most `most` patches, the nearest first. `set` is told how much of each one, and of the broad patches near it, shows, and which patch it is.
   * True when the cloud changed, so setCloud is due.
   */
  follow(eye: Vec3, set: (obj: number, s: { readonly alpha: number }, patch: string) => void, most = 2): boolean {
    const i0 = floor(eye[0] / PATCH), j0 = floor(eye[2] / PATCH), reach = (WIDE - 1) / 2, want = new Map<string, readonly [number, number]>(), t = terrainOf(this.o.place, this.o.sun);
    // From high up there is nothing to gain by it.
    const low = ease(11, 6, eye[1] - max(t.y(eye[0], eye[2]), t.sea)), far = (x: number, z: number): number => Math.hypot(x - eye[0], z - eye[2]);
    if (low > 0) for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) want.set(`lay${i0 + i},${j0 + j}`, [(i0 + i + 0.5) * PATCH, (j0 + j + 0.5) * PATCH]);
    const idle = this.slots.filter((s) => !want.delete(s.key)); let left = most, changed = false;
    for (const [key, [x, z]] of [...want].sort((a, b) => far(...a[1]) - far(...b[1]))) { const s = idle.pop(); if (!s || left-- <= 0) break; s.key = key; s.x = x; s.z = z; this.paint(s); changed = true; }
    const dim = new Map<string, number>(), out = PATCH * reach;
    for (const s of this.slots) {
      const d = s.key === '' ? 99 : far(s.x, s.z), shows = low * ease(out, out - 2, d); set(s.obj, { alpha: shows }, s.key);
      const under = this.broad.get(s.key), gone = low * ease(out - 1.4, out - 3.6, d); if (under !== undefined && gone > 0) { dim.set(s.key, under); set(under, { alpha: 1 - gone }, s.key); }
    }
    for (const [key, obj] of this.dimmed) if (!dim.has(key)) set(obj, { alpha: 1 }, key);
    this.dimmed = dim;
    return changed;
  }
  /** The ground is another place's from now on, laid out alike but for these patches, which are other objects by now. Those are painted again as follow is next called. */
  onto(place: Place, patches: ReadonlyMap<string, number>): void {
    this.o.place = place; for (const [k, obj] of patches) { this.broad.set(k, obj); this.dimmed.delete(k); }
    for (const s of this.slots) if (patches.has(s.key)) s.key = '';
  }
  /** The ground has changed under these cells: their patches are painted again as follow is next called. */
  again(cells: Iterable<number>): void {
    const g = this.o.place.ground, m = g.cell / 1000, hit = new Set<string>();
    for (const c of cells) for (const u of [-0.5, 1.5]) for (const v of [-0.5, 1.5]) hit.add(patchOf(((c % g.n) + u - g.n / 2) * m, (floor(c / g.n) + v - g.n / 2) * m));
    for (const s of this.slots) if (hit.has(s.key)) s.key = '';
  }
  private paint(s: { readonly obj: number; readonly x: number; readonly z: number }): void {
    const { place, sun, density, cloud } = this.o, t = terrainOf(place, sun), land = countryOf(place), eye = reader(place, t, land), fine = new Cloud(this.each + 64), r = dice(place.seed + round(s.x * 64) * 7919 + round(s.z * 64) * 104729);
    fine.pen.obj = s.obj; fine.pen.uni = this.o.uni ?? 0;
    const b: Brush = { cloud: fine, size: [PATCH, 1, PATCH], seed: place.seed, density, sun, params: {}, state: '', stuff: (n) => of255(place.look.stuff[n ?? place.look.ground]), part: () => s.obj };
    for (const [coat, share] of [[0, 0.15], [1, 0.38], [2, 0.09]] as const) {
      const side = round(sqrt(this.each * share)), g = PATCH / side, asp = coat === 0 ? 1.4 : (land.aspect ?? 3) * (coat === 2 ? 2 : 1), w = g * [0.95, 0.72, 0.36][coat]!;
      for (let k = 0; k < side * side; k++) {
        const x = s.x + ((k % side) + 0.1 + 0.8 * r()) * g - PATCH / 2, z = s.z + (floor(k / side) + 0.1 + 0.8 * r()) * g - PATCH / 2; if (t.drowned(x, z) || (coat > 0 && t.decked(x, z))) continue;
        const l = eye.lie(x, z, 0.4), run = eye.run(l), a = 0.5 * (r() - 0.5), dx = run[0] * cos(a) - run[1] * sin(a), dz = run[0] * sin(a) + run[1] * cos(a), gx = -l.fx * l.steep, gz = -l.fz * l.steep, open = t.open(x, z), lit = t.lit(x, z) * (0.3 + 0.7 * sunOver(t, x, l.y, z, sun)), v = 0.8 + 0.4 * r();
        let c = eye.ink(l, coat, r); if (coat === 0) c = mix3(c, SHADE, 0.24); if (coat === 2) c = mix3(c, [1, 0.97, 0.86], 0.16); c = mix3(c, SHADE, 0.32 * (1 - open));
        mark(b, [x, l.y + 0.02 * coat - 0.02, z], [-gx, 1, -gz], [dx, gx * dx + gz * dz, dz], w * sqrt(asp) * v, (w / sqrt(asp)) * v, tone(c, 0.88 + 0.24 * r(), 0.03 * (r() - 0.5)), { alpha: coat === 0 ? 1 : 0.92, hard: [12, 8, 5][coat]!, ao: 240 * open, sun: 15 * lit });
        // A stroke turned away from the eye is not drawn, and just over the brow of a slope that left a hole to look through. What is under the first coat has thickness.
        if (coat === 0 && l.steep > 0.12) b.cloud.push([x, l.y - 0.12, z], facing([-gx, 1, -gz], [dx, gx * dx + gz * dz, dz]), [w * 0.8, w * 0.6, 0.05], tone(c, 0.92), 1, { kind: KIND.CORE, hard: 12, ao: 240 * open, sun: 15 * lit });
      }
    }
    land.dress(dressing(b, t, eye, r, this.each - fine.n, s.x, s.z, PATCH / 2));
    fine.n = min(fine.n, this.each);
    cloud.replace(new Set([s.obj]), fine);
  }
}

/**
 * Feet have been here: a trail that was not there when the place was painted. `cells` gives cell index and footfalls so far. The strokes already on
 * those cells take the colour of trodden ground and the blades there lie down, so nothing is added and nothing can cover it. `ground` is the numbers
 * of paintGround's parts. Called before paintGround, with an empty cloud, the place is painted worn from the start. True when the cloud changed, so
 * setCloud is due; tell Underfoot too (`again`).
 */
export function tread(cloud: Cloud, place: Place, sun: Vec3, cells: Iterable<readonly [cell: number, falls: number]>, ground: ReadonlySet<number>): boolean {
  const t = terrainOf(place, sun), eye = reader(place, t, countryOf(place)), g = place.ground, size = g.cell / 1000, was = new Map<number, number>(), at = (x: number, z: number): number => floor((z + t.half) / size) * g.n + floor((x + t.half) / size);
  const fresh = [...cells].filter(([c, falls]) => falls > 0 && g.kind[c] !== 1 && g.kind[c] !== 3); if (!fresh.length) return false;
  // Wear spreads a little into the cells about it.
  for (const [c] of fresh) for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const k = c + v * g.n + u; if (k >= 0 && k < g.n * g.n) was.set(k, 0); }
  for (const c of was.keys()) was.set(c, t.worn(((c % g.n) + 0.5) * size - t.half, (floor(c / g.n) + 0.5) * size - t.half));
  t.tread(fresh);
  const r = dice(place.seed ^ 0x77e); let from = cloud.n, to = 0;
  for (let i = 0; i < cloud.n; i++) {
    if (!ground.has(cloud.obj[i]!)) continue;
    const x = cloud.pos[i * 3]!, z = cloud.pos[i * 3 + 2]!, w0 = was.get(at(x, z)); if (w0 === undefined) continue;
    const w = t.worn(x, z), k = clamp((w - w0) / max(0.05, 1 - w0)); if (k < 0.04) continue;
    if (cloud.kind[i] === KIND.STROKE) { const c = eye.ink({ ...eye.lie(x, z), worn: 1 }, 1, r), v = 0.92 + 0.16 * r(); for (let j = 0; j < 3; j++) cloud.rgba[i * 4 + j] = clamp(lerp(cloud.rgba[i * 4 + j]! / 255, c[j]! * v, k)) * 255; }
    else cloud.rgba[i * 4 + 3] = cloud.rgba[i * 4 + 3]! * (1 - k);
    from = min(from, i); to = i + 1;
  }
  cloud.touch(from, to);
  return to > from;
}

// ── water ───────────────────────────────────────────────────────────────────────────────

/** How many heights of tide have a line of foam of their own. */
const LINES = 7;
/**
 * The sea, from the shore to the horizon, painted as it stands at low water. All of it belongs to the brush's own object, which is lifted with the
 * tide; the lines of foam are parts called `foam0`, `foam1`..., one for each of several heights, which stay where they are and take turns to show.
 * `seaPose` says how much. Paints nothing where there is no sea.
 */
export function* paintWater(b: Brush, place: Place): Generator<void, void> {
  const t = terrainOf(place, b.sun); if (t.dry) return;
  const r = dice(place.seed ^ 0x3ea), water = of255(place.look.water), deep = tone(water, 0.6, -0.012), shoal = mix3(water, mix3(of255(place.look.stuff[place.look.ground === 'grass' ? 'sand' : place.look.ground]), [0.62, 0.86, 0.8], 0.5), 0.5), mean = t.sea + (t.high - t.sea) * 0.22, d = sqrt(b.density), half = t.half;
  const hue = (x: number, z: number, s: number, depth: number): Vec3 => mix3(mix3(shoal, water, ease(0.1, 2.6, depth)), deep, ease(0.8, 5, depth) * (0.35 + 0.6 * ease(0.3, 0.7, flatNoise(x, z, 24 + s * 6, 4))));
  // A floor under the waves in their own colour, only darker, so nothing shows through between them.
  const floorOf = (x: number, z: number, s: number, dirX: number, dirZ: number): void => mark(b, [x, t.sea - 0.45, z], [0, 1, 0], [dirX, 0, dirZ], s * 1.25, s * 0.8, tone(hue(x, z, s, mean - t.y(x, z)), 0.72 + 0.1 * r()), { hard: 11, ao: 235, sun: 11 });
  const wave = (x: number, z: number, s: number, asp: number, dirX: number, dirZ: number, depth: number, a: number): void => {
    const c = hue(x, z, s, depth);
    b.cloud.push([x, t.sea + 0.02 * r(), z], facing([0.03 * (r() - 0.5), 1, 0.03 * (r() - 0.5)], [dirX, 0, dirZ]), [s * sqrt(asp), s / sqrt(asp), 0.01], tone(c, 0.93 + 0.14 * r()), a, { kind: KIND.STROKE, hard: 0, sway: 40, ao: 245, rand: r.u32() & 255 });
  };
  // Splats are drawn from the farthest to the nearest by their middles, so a broad wave whose middle is nearer than the boards over it would be drawn on
  // top of them. Around a deck the water is laid in strokes small enough never to be, whatever the sharpness, and in broader ones the farther off it is.
  const decks = place.sites.filter((s) => FORM.get(s.form)?.foot === 'deck' && isHere(s) && s.focus > 0).map((s) => ({ o: outline(s), x: s.at[0] / 1000, z: s.at[2] / 1000, r: Math.hypot(s.size[0], s.size[2]) / 2000 }));
  const apart = (x: number, z: number, from = 0): number => { let q = 99; for (let i = from; i < decks.length; i++) { const k = decks[i]!; if (abs(x - k.x) < k.r + 12 && abs(z - k.z) < k.r + 12) q = min(q, away(k.o, x * 1000, z * 1000) / 1000); } return q; };
  const broad = (s: number, x: number, z: number): boolean => decks.length > 0 && apart(x, z) < min(9, 2.3 * s);
  for (const [i, k] of decks.entries()) {
    for (const [from, to, g] of [[0, 1, 0.5], [1, 2.4, 0.8], [2.4, 4.6, 1.25], [4.6, 9, 2]] as const) {
      const side = k.r + to, n = ceil((2 * side) / g);
      for (let c = 0; c < n * n; c++) {
        if (c % 1024 === 1023) yield;
        const x = k.x - side + ((c % n) + r()) * g, z = k.z - side + (floor(c / n) + r()) * g, q = away(k.o, x * 1000, z * 1000) / 1000; if (q < from || q >= to || apart(x, z, i + 1) <= q) continue;
        const depth = mean - t.y(x, z); if (t.y(x, z) > t.high + 0.12 || !broad((abs(x) > half || abs(z) > half ? 1.9 : 0.8 + 1.1 * ease(0.2, 4, depth)) / d, x, z)) continue;
        wave(x, z, g * 0.86, 2.7, 0.96, 0.28 + 0.4 * (r() - 0.5), depth, lerp(0.97, 0.62, ease(1.3, 0.1, depth)));
      }
    }
  }
  yield* spreading(half, 1.3 / d, 3 / d, (x, z) => { const y = t.y(x, z); return y > mean - 0.9 || broad(2.75 / d, x, z) ? 0 : (y > t.sea - 2.5 ? 2 : 2.7) / d; }, r, (x, z) => floorOf(x, z, 2.2 / d, 1, 0.2));
  yield* spreading(half, 0.62 / d, 1.9 / d, (x, z) => { const y = t.y(x, z), s = (0.8 + 1.1 * ease(0.2, 4, mean - y)) / d; return y > t.high + 0.12 || broad(s, x, z) ? 0 : s; }, r, (x, z) => {
    const y = t.y(x, z), depth = mean - y, near = ease(2.4, 0.3, depth), [gx, gz] = t.slope(x, z, 1.4), l = Math.hypot(gx, gz) || 1, s = (0.8 + 1.1 * ease(0.2, 4, depth)) / d;
    // Near the shore waves turn to run along it.
    const a = r() - 0.5, ux = lerp(0.96, -gz / l, near) + 0.3 * a, uz = lerp(0.28, gx / l, near);
    wave(x, z, s * 0.86, 2.7, ux, uz, depth, lerp(0.93, 0.62, ease(1.3, 0.1, depth)));
  });
  // Out to the horizon, in rings that widen as they go.
  let q = half * 0.96, gap = 1.9 / d;
  while (q < 1900) {
    const n = ceil((TAU * q) / (gap * 1.7)), turn = r() * 7;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + 0.6 * (r() - 0.5)) / n) * TAU, w = q + gap * 0.7 * (r() - 0.5), x = w * cos(a), z = w * sin(a); if ((abs(x) < half && abs(z) < half) || broad(gap, x, z)) continue;
      const y = t.y(x, z); if (y > t.high + 0.3) continue;
      const swell = ease(half * 3, half, w), dx = lerp(-sin(a), 0.96, swell), dz = lerp(cos(a), 0.28, swell);
      floorOf(x, z, gap * 1.05, -sin(a), cos(a)); wave(x, z, gap * 0.95, w > half * 3 ? 3.4 : 2.7, dx, dz, mean - y, 0.93);
    }
    q += gap; gap = max(gap, (1.9 + (q - half) * 0.088) / d); yield;
  }
  // Foam: for each height, a mark wherever that height crosses the land.
  const lines = t.high > t.sea ? LINES : 1, g = place.ground, cell = g.cell / 1000, step = 1.15 / d, foam = mix3([0.95, 0.97, 0.95], shoal, 0.16);
  for (let k = 0; k < lines; k++) {
    const h = t.sea + (lines > 1 ? ((t.high - t.sea) * k) / (lines - 1) : 0), taken = new Set<number>(); b.part('foam' + k);
    for (let j = 1; j < g.n - 1; j++) for (let i = 1; i < g.n - 1; i++) {
      if (i === 1 && j % 8 === 0) yield;
      const x0 = (i + 0.5) * cell - half, z0 = (j + 0.5) * cell - half, y = t.y(x0, z0) - h, y1 = t.y(x0 + cell, z0) - h, y2 = t.y(x0, z0 + cell) - h; if (y * y1 >= 0 && y * y2 >= 0) continue;
      const u = y * y1 < 0 ? y / (y - y1) : 0, v = y * y1 < 0 ? 0 : y / (y - y2), x = x0 + u * cell, z = z0 + v * cell, key = floor(x / step) * 4096 + floor(z / step); if (taken.has(key)) continue; taken.add(key);
      const [gx, gz] = t.slope(x, z, 0.9), l = Math.hypot(gx, gz); if (l < 0.012 || t.decked(x, z)) continue;
      const nx = gx / l, nz = gz / l, out = min(2.6, 0.13 / l), brk = flatNoise(x, z, 5, k + 9);
      // Three thin curls and never one broad slab, for this is what one stands beside at the water's edge.
      const lace = (off: number, s: number, w: number, alpha: number): void => { for (let q = -1; q < 2; q++) { const a = 0.9 * (r() - 0.5), u = q * s * 0.62 + 0.2 * (r() - 0.5), v = off + 0.3 * w * (r() - 0.5) + (q === 0 ? 0 : 0.05 + 0.4 * w * r()); mark(b, [x - nx * v - nz * u, h + 0.05 + 0.03 * r(), z - nz * v + nx * u], [-gx * 0.3, 1, -gz * 0.3], [-nz + a * nx, 0, nx + a * nz], s * (0.36 + 0.16 * r()), w * (0.4 + 0.3 * r()), tone(foam, 0.92 + 0.08 * r()), { alpha: alpha * (0.7 + 0.25 * r()), hard: 4, ao: 255, sun: 11, glow: 14 }); } };
      if (brk > 0.3) lace(0, step * 0.72, 0.18 + 0.2 * brk, 0.95);
      if (brk > 0.46) lace(out * 0.8, step * (0.5 + 0.4 * r()), 0.12, 0.8);
      if (brk > 0.52) lace(out * 1.7 + 0.5 * r(), step * 0.5, 0.08, 0.7);
    }
  }
}
/** What an object number is told each frame. The shape of the renderer's ObjectState, as far as these need it. */
export interface PartPose { readonly m?: readonly number[]; readonly alpha?: number }
const shifted = (x: number, y: number, z: number): readonly number[] => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
/** Where the water's parts are when the sea stands at `sea` mm (seaAt gives it): `body` rises, and the nearest lines of foam show, breathing with the swell. */
export function seaPose(place: Place, sea: number, seconds: number, name: string): PartPose {
  if (name === 'body') return { m: shifted(0, (sea - place.ground.sea) / 1000, 0) };
  const k = Number(name.slice(4)), tide = place.dials.tide, wash = sin(seconds * 0.8) * 0.5 + 0.3 * sin(seconds * 0.47 + 1);
  if (tide <= 0) return { alpha: 0.75 + 0.22 * wash };
  const at = ((sea - place.ground.sea) / tide) * (LINES - 1) + 0.16 * wash + 0.1;
  return { alpha: max(0, 1 - abs(at - k)) ** 0.8 };
}

// ── what lies beyond ────────────────────────────────────────────────────────────────────

/** Land past the edge of the place, out to about 900 m, with its woods and banks of haze: up to about 5,000 splats. World metres; it never moves. */
export function* paintFar(b: Brush, place: Place): Generator<void, void> {
  const t = terrainOf(place, b.sun), land = countryOf(place), eye = reader(place, t, land), r = dice(place.seed ^ 0xfa2), d = sqrt(b.density), half = t.half, air = of255(place.look.fog), salt9 = (place.seed % 613) + 5;
  // Fine at the edge, where somebody may stand with the eye behind them over the land beyond: a broad stroke there would lie across them to the waist.
  let q = half * 0.99, gap = 0.85 / d; const woods: Vec3[] = [];
  while (q < 900) {
    const n = ceil((8 * q) / (gap * 1.25)), turn = r();
    for (let i = 0; i < n; i++) {
      // Round the square of the place first, and rounder farther out.
      if (i % 128 === 127) yield; const s = ((i + turn + 0.6 * (r() - 0.5)) / n) * TAU, w = q + gap * 0.6 * (r() - 0.5), square = ease(half * 3, half, q), k = lerp(1, 1 / max(abs(cos(s)), abs(sin(s))), square), x = w * k * cos(s), z = w * k * sin(s);
      if (abs(x) < half && abs(z) < half) continue;
      const l = eye.lie(x, z, gap * 0.8), over = t.dry ? 9 : l.y - t.sea; if (over < -0.6) continue;
      const [gx, gz] = t.slope(x, z, gap * 0.8), run = eye.run(l), lit = sunOver(t, x, l.y, z, b.sun), c = eye.ink(l, 0, r), v = 0.92 + 0.18 * r();
      const far = ease(half * 1.5, half * 3, q), ux = lerp(run[0], -sin(s), far), uz = lerp(run[1], cos(s), far); mark(b, [x, l.y - gap * 0.03, z], [-gx, 1, -gz], [ux, gx * ux + gz * uz, uz], gap * 1.12, gap * 0.74, tone(c, v), { hard: 11, ao: 225, sun: 15 * (0.25 + 0.75 * lit) });
      if (gap < 9 && r() < 0.42) mark(b, [x + gap * (r() - 0.5), t.y(x, z) + 0.05, z + gap * (r() - 0.5)], [-gx, 1, -gz], [run[0], gx * run[0] + gz * run[1], run[1]], gap * 0.7, gap * 0.2, tone(eye.ink(l, 2, r), 1.05), { hard: 5, alpha: 0.85, sun: 15 * lit });
      const name = (x > 0 ? place.look.beyond : undefined)?.ground ?? place.look.ground;
      if ((name === 'grass' || name === 'peat' || name === 'snow') && over > 1.2 && l.steep < 0.6 && q > half * 1.06 && flatNoise(x, z, 38, 31) > 0.52 && r() < 0.1 + 0.012 * gap * gap && woods.length < 80 * b.density) woods.push([x, l.y, z]);
    }
    q += gap; gap = max(gap, min(0.85 + (q - half) * 0.24, 2.25 + (q - half) * 0.13) / d);
  }
  const east = eastOf(place), leaves = (p: Place): readonly [Vec3, Vec3] => { const leaf = of255(p.look.stuff['leaf']); return [mix3(leaf, [0.08, 0.18, 0.17], 0.6), p.look.ground === 'snow' ? mix3(leaf, [0.86, 0.9, 0.95], 0.6) : mix3(leaf, [0.72, 0.66, 0.26], 0.35)]; }, west = leaves(place), other = east && leaves(east);
  for (const p of woods) {
    yield; const [dark, light] = (p[0] > 0 ? other : null) ?? west, away1 = max(abs(p[0]), abs(p[2])) - half, s = (1.9 + 1.4 * r()) * (1 + away1 * 0.008), q1 = Math.hypot(p[0], p[2]), home: Vec3 = [-p[0] / q1, 0, -p[2] / q1], hue = r();
    grain(b, [p[0], p[1] + s * 0.75, p[2]], [0, 1, 0], [1, 0, 0], [s * 0.42, s * 0.4, s * 0.4], tone(dark, 1), { hard: 9, ao: 150, sun: 4 });
    // Clumps of leaf set round a dome, seen from inside the place.
    for (let k = 0; k < 11; k++) { const e = (k / 11) * PI + 0.3 * (r() - 0.5), q = 0.35 + 0.6 * sqrt(r()), u = cos(e) * q, v = 0.3 + sin(e) * q * 1.15, n = unit([home[0] - home[2] * u + b.sun[0] * 0.4, v - 0.4, home[2] + home[0] * u + b.sun[2] * 0.4]), lit = clamp(dot(n, b.sun) * 0.6 + 0.34 * v); grain(b, [p[0] + home[0] * s * 0.5 - home[2] * u * s, p[1] + s * v, p[2] + home[2] * s * 0.5 + home[0] * u * s], n, [-home[2] * u + 0.4 * (r() - 0.5), 0.5 - v, home[0] * u + 0.4 * (r() - 0.5)], [s * 0.27, s * 0.18, s * 0.1], tone(mix3(dark, light, lit * (0.6 + 0.5 * hue)), 0.88 + 0.24 * r()), { hard: 9, ao: 150 + 80 * v, sun: 4 + 11 * lit }); }
  }
  // Isles far out, never come to: a ridge line, and strokes that fall from it to the water, paler the farther off.
  if (!t.dry) for (let k = 0, n = 3 + floor(3 * r()), a = r() * TAU; k < n; k++, a += (TAU / n) * (0.7 + 0.6 * r())) {
    const w = half * 2 + 60 + 230 * r(), x0 = w * cos(a), z0 = w * sin(a); if (t.y(x0, z0) > t.sea - 3) continue;
    const wide = w * (0.13 + 0.16 * r()), tall = wide * (0.2 + 0.2 * r()), sx = -sin(a), sz = cos(a), body = eye.ink(eye.lie(0, 0, 4), 0, r), rock = of255(place.look.stuff['rock']), turf = of255(place.look.stuff['grass']);
    const ridge = (u: number): number => tall * (1 - abs(u) ** 1.7) * (0.35 + 0.95 * flatNoise(u * 2.2, k * 7, 1, salt9, 3)), many = round(170 * b.density);
    for (let i = 0; i < many; i++) {
      const u = 2 * ((i + r()) / many) - 1, h = ridge(u), v = 1 - r() ** 1.4, tilt = (ridge(u + 0.04) - ridge(u - 0.04)) / (0.08 * wide), s = min(tall * 0.2, 0.42 * h + 0.6), y = t.sea + max(0.25, h * v - s * 0.7), lit = clamp(0.5 + (sx * b.sun[0] + sz * b.sun[2]) * (tilt > 0 ? -0.5 : 0.5) + 0.3 * (r() - 0.5));
      grain(b, [x0 + sx * u * wide - cos(a) * (1 - v) * 3, y, z0 + sz * u * wide - sin(a) * (1 - v) * 3], [-cos(a), 0.3, -sin(a)], v > 0.75 ? [sx, tilt, sz] : [sx * 0.5 * (r() - 0.5), 1, sz * 0.5 * (r() - 0.5)], [s * 0.85, s * (v > 0.75 ? 0.34 : 0.42), 0.3], tone(mix3(mix3(rock, body, 0.5), v > 0.55 ? turf : SHADE, 0.32), 0.62 + 0.55 * lit), { hard: 8, ao: 235, sun: 4 + 11 * lit });
    }
  }
  // Air pooling in the low places.
  const banks = round(26 * b.density);
  for (let i = 0; i < banks; i++) { const a = r() * TAU, w = half * (1.5 + 3 * r()), x = w * cos(a), z = w * sin(a), y = max(t.y(x, z), t.dry ? -1000 : t.high); b.cloud.push([x, y + 1.5 + w * 0.012, z], facing([0, 1, 0], [-sin(a), 0, cos(a)]), [w * 0.2, 9, 1.6 + w * 0.01], mix3(x > 0 && place.look.beyond ? of255(place.look.beyond.fog) : air, [1, 1, 1], 0.15), 0.16, { kind: KIND.GAUSS, sway: 12, glow: 60 }); }
}

// ── sky ─────────────────────────────────────────────────────────────────────────────────

/** How far off the clouds are painted. They are carried along with the eye, so they never come nearer. Far enough to stand behind what is in the place, near enough that the air does not swallow them. */
const VAULT = 78;
/** Banks of cloud, up to about 1,700 splats. Shift its object to the eye each frame (`skyPose`): the sky keeps its distance. */
export function paintSky(b: Brush, place: Place): void {
  const r = dice(place.seed ^ 0x5c1), w = place.dials.weather;
  const banks = ({ clear: 8, mist: 5, rain: 15, ash: 13, snow: 12, embers: 11 } as Readonly<Record<string, number>>)[w] ?? 8, heavy = w === 'rain' || w === 'ash' || w === 'embers', per = (1450 / banks) * b.density;
  const inks = (look: Place['look']): readonly [Vec3, Vec3] => { const sun = of255(look.sun), low = of255(look.skyLow), blue = mix3(of255(look.shade), of255(look.skyHigh), 0.5), top = mix3([1, 0.985, 0.955], sun, 0.4); return [heavy ? mix3(top, blue, 0.5) : top, heavy ? tone(blue, 0.78) : mix3(blue, low, 0.42)]; }, west = inks(place.look), east = place.look.beyond && inks(place.look.beyond);
  for (let k = 0; k < banks; k++) {
    const a = (k + 0.75 * r()) * (TAU / banks), [bright, dark] = (cos(a) > 0 ? east : undefined) ?? west, up = 0.17 + 0.3 * r() ** 1.5, wide = (13 + 17 * r()) * (heavy ? 1.3 : 1), tall = wide * (0.2 + 0.13 * r()), cx = cos(a) * VAULT, cz = sin(a) * VAULT, cy = VAULT * up, side: Vec3 = [-sin(a), 0, cos(a)], back: Vec3 = unit([-cos(a), -up, -sin(a)]);
    const at = (u: number, v: number, near: number): Vec3 => add([cx + side[0] * u, cy + v, cz + side[2] * u], back, near);
    // A bank is a row of heads on a flat foot. Each is laid in from the back: shade first, then arcs of light round the side the sun is on.
    // Neither a ruled line nor a slab: the foot sags and lifts, and here and there the bank thins to nothing.
    const sag = r() * 9, foot = (u: number): number => tall * (0.16 * sin(u / wide * 2.6 + sag) + 0.12 * sin(u / wide * 6.1 + sag * 2.3));
    const many = 6 + floor(4 * r()), heads = Array.from({ length: many }, (_, i) => { const u = ((i + 0.5 + 0.6 * (r() - 0.5)) / many) * 2 - 1, R = tall * (0.36 + 0.66 * sqrt(max(0, 1 - u * u)) * (0.62 + 0.55 * r())); return { u: u * wide, v: R * (0.55 + 0.35 * r()) + foot(u * wide), R, z: 3 * r() }; }).sort((p, q) => p.z - q.z), total = heads.reduce((n, h) => n + h.R, 0), sunSide = clamp((b.sun[0] * side[0] + b.sun[2] * side[2]) * 1.4, -1, 1);
    for (const h of heads) {
      const n = max(8, round((per * 0.8 * h.R) / total));
      for (let i = 0; i < 4; i++) b.cloud.push(at(h.u + h.R * 0.6 * (r() - 0.5), h.v * 0.8 + h.R * 0.35 * (r() - 0.5), h.z), facing(back, side), [h.R * 0.46, h.R * 0.36, 0.2], mix3(dark, bright, 0.42 + 0.2 * r()), 0.6, { kind: KIND.GAUSS, glow: 80, sun: 9, sway: 0 });
      for (let i = 0; i < n; i++) {
        const e = r() * TAU, q = sqrt(r()), cu = cos(e) * q, sv = sin(e) * q; if (sv < -0.3 && r() < 0.35) continue;
        const lit = clamp(0.5 + 0.42 * sv + 0.34 * cu * sunSide + 0.25 * (q - 0.6) * (sv > 0 ? 1 : -1) + 0.28 * (r() - 0.5)), s = h.R * (0.15 + 0.15 * r()), run = add([side[0] * -sv, cu, side[2] * -sv], side, 0.25 * (r() - 0.5));
        b.cloud.push(at(h.u + cu * h.R * 1.08, h.v + sv * h.R * 0.92, h.z + 1.2 + 0.8 * r()), facing(add(back, side, 0.2 * (r() - 0.5)), run), [s * 1.5, s * 0.8, 0.05], mix3(dark, bright, lit), 0.72, { kind: KIND.CORE, hard: 3, glow: 95, ao: 255, sun: 4 + 11 * lit, rand: r.u32() & 255 });
      }
    }
    // Its foot, long and level, and shreds that the wind has pulled off.
    const n = round(per * 0.2);
    for (let i = 0; i < n; i++) { const u = (2 * r() - 1) * wide * 1.12, torn = r() < 0.45, q = r() * r(); b.cloud.push(at(torn ? u * 1.25 : u, foot(u) + (torn ? tall * (1.4 * r() - 0.35) : tall * (0.1 - 0.42 * q)), 4.6), facing(back, add(side, [0, 1, 0], 0.4 * (r() - 0.5))), [wide * (torn ? 0.07 + 0.06 * r() : 0.045 + 0.05 * r()), tall * (torn ? 0.035 : 0.075 + 0.05 * r()), 0.05], mix3(dark, bright, torn ? 0.7 : 0.22 + 0.3 * r()), torn ? 0.4 : 0.5 * (1 - 0.6 * q), { kind: KIND.CORE, hard: 1, glow: 95, ao: 255, sun: 8 }); }
  }
}
/**
 * The line where two worlds meet, on the ground: a ragged seam that shines a little, with sparks that rise from it, and stones of both worlds that lie along it.
 * It goes out past the edge of the place on both sides, thinner the farther it is.
 */
export function paintLine(b: Brush, place: Place): void {
  const t = terrainOf(place, b.sun), r = dice(place.seed ^ 0x11e), east = eastOf(place) ?? place, half = t.half, d = b.density, rocks = [place, east].map((p) => of255(p.look.stuff['rock'])), glow: Vec3 = mix3(mix3(of255(place.look.glow), of255(east.look.glow), 0.5), [1, 1, 1], 0.35);
  const at = (x: number, z: number, up: number): Vec3 => [x, t.y(x, z) + up, z];
  for (let z = -half * 3; z < half * 1.6; z += (abs(z) < half ? 0.17 : 0.5) / max(0.4, d)) {
    const x = lineAt(z), z1 = z + 0.2, lean = unit([lineAt(z1) - x, 0, 0.2]), out = abs(z) > half ? 1.7 : 1, w = 0.6 + 0.8 * flatNoise(1.5, z, 3, 73);
    // Dark either side, as at the edge of a torn page, and bright in the tear.
    mark(b, at(x + 0.14 * (r() - 0.5), z, 0.12), [0, 1, 0], lean, 0.3 * out, 0.13 * w * out, tone(mix3(rocks[0]!, rocks[1]!, 0.5), 0.45), { hard: 5, alpha: 0.75, sun: 4, ao: 150 });
    b.cloud.push(at(x, z, 0.16), facing([0, 1, 0], lean), [0.26 * out, 0.04 * w * out, 0.01], glow, 0.95, { kind: KIND.STROKE, hard: 4, glow: 235, sway: 0 });
  }
  for (let i = 0; i < 150 * d; i++) { const z = (2 * r() - 1) * half, s = 0.012 + 0.02 * r() * r(), h = r(); b.cloud.push(at(lineAt(z) + 0.5 * (r() - 0.5) * (1 + h), z, 0.1 + 2.6 * h * h), [0, 0, 0, 1], [s, s, s], glow, 0.8, { kind: KIND.GLOW, glow: 255, sway: 150 }); }
  for (let i = 0; i < 46 * d; i++) { const z = (2 * r() - 1) * half, e = r() < 0.5 ? 0 : 1, s = 0.08 + 0.16 * r() * r(), x = lineAt(z) + (e ? 1 : -1) * (0.3 + 0.7 * r()); pebble(b, at(x, z, 0), r, s, rocks[e]!); }
}
export const skyPose = (eye: Vec3): PartPose => ({ m: shifted(eye[0], eye[1], eye[2]) });

// ── weather ─────────────────────────────────────────────────────────────────────────────

/** Metres after which falling things repeat, across and up. */
const REPEAT = 8, RISE = 7;
const SPEEDS: Readonly<Record<string, readonly [fall: number, drift: number]>> = { rain: [11, 0.9], snow: [0.85, 0.6], ash: [0.5, 0.7], embers: [-0.7, 0.8] };
/**
 * What the air is full of. Falling things are painted as three parts, `fall0`..`fall2`, each a block that repeats every few metres, so `weatherPose` can
 * slide them past for ever and nothing is seen to begin again. Mist stands in the place itself and belongs to the brush's own object. Clear: nothing.
 */
export function paintWeather(b: Brush, place: Place): void {
  const w = place.dials.weather, r = dice(place.seed ^ 0x3a7), t = terrainOf(place, b.sun), air = of255(place.look.fog);
  if (w === 'mist' || w === 'rain') {
    const n = round((w === 'mist' ? 170 : 40) * b.density);
    for (let i = 0; i < n; i++) { const x = (2 * r() - 1) * t.half, z = (2 * r() - 1) * t.half, y = max(t.y(x, z), t.high), a = r() * PI; b.cloud.push([x, y + 0.5 + 2.2 * r() * r(), z], facing([0, 1, 0], [cos(a), 0, sin(a)]), [4 + 5 * r(), 2.5 + 2 * r(), 0.5 + 0.6 * r()], mix3(air, [1, 1, 1], 0.2), w === 'mist' ? 0.2 : 0.1, { kind: KIND.GAUSS, sway: 60, glow: 70 }); }
  }
  const speed = filed(SPEEDS, w); if (!speed) return;
  const slant = (speed[1] * (0.4 + place.dials.wind / 400)) / max(0.6, abs(speed[0])), hot = of255(place.look.stuff['ember'], [1, 0.55, 0.2]), own = round((w === 'rain' ? 40 : w === 'embers' ? 12 : 30) * b.density);
  for (let k = 0; k < 3; k++) {
    b.part('fall' + k);
    for (let i = 0; i < own; i++) {
      const x0 = (r() - 0.5) * REPEAT, y0 = r() * RISE, z0 = (r() - 0.5) * REPEAT, s = r(), c = r();
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let q = 0; q < 2; q++) {
        const p: Vec3 = [x0 + u * REPEAT, y0 + q * RISE, z0 + v * REPEAT];
        if (w === 'rain') grain(b, p, [1, 0, 0.3], [slant, -1, slant * 0.5], [0.13 + 0.1 * s, 0.0042, 0.0042], [0.84, 0.9, 0.96], { alpha: 0.42, hard: 3, glow: 60 });
        else if (w === 'snow') grain(b, p, [0, 1, 0], [1, 0, c], [0.014 + 0.016 * s, 0.013 + 0.012 * s, 0.012], [0.99, 1, 1], { alpha: 0.92, hard: 4, sway: 160, glow: 40 });
        else if (w === 'ash') grain(b, p, unit([c - 0.5, 0.6, s - 0.5]), [1, 0, c], [0.016 + 0.018 * s, 0.01 + 0.01 * c, 0.003], c < 0.5 ? [0.72, 0.7, 0.7] : [0.3, 0.28, 0.3], { alpha: 0.9, hard: 8, sway: 190 });
        else b.cloud.push(p, [0, 0, 0, 1], [0.012 + 0.014 * s, 0.012 + 0.014 * s, 0.012 + 0.014 * s], mix3(hot, [1, 0.85, 0.5], c * 0.6), 0.95, { kind: KIND.GLOW, glow: 255, sway: 120 });
      }
    }
  }
}
/** Where a part painted by paintWeather is for an eye here, this many seconds in. */
export function weatherPose(place: Place, eye: Vec3, seconds: number, name: string): PartPose {
  const speed = filed(SPEEDS, place.dials.weather); if (name === 'body' || !speed) return { m: shifted(0, 0, 0) };
  const k = Number(name.slice(4)), blow = speed[1] * (0.4 + place.dials.wind / 400), rate = 1 + 0.22 * (k - 1), wrap = (v: number, near: number, size: number): number => v + size * round((near - v) / size);
  return { m: shifted(wrap(blow * seconds * rate + k * 3.7, eye[0], REPEAT), wrap(-speed[0] * seconds * rate - RISE * 0.9, eye[1] - RISE * 0.9, RISE), wrap(blow * 0.5 * seconds * rate + k * 5.1, eye[2], REPEAT)) };
}

// ── things that grow ────────────────────────────────────────────────────────────────────

const word = (b: Brush, k: string, or: string): string => { const v = b.params[k]; return typeof v === 'string' ? v : or; };
const count = (b: Brush, k: string, or: number): number => { const v = b.params[k]; return typeof v === 'number' && v > 0 ? min(400, v) : or; };
/** A colour the lore gave this one thing, or its stuff. */
const own = (b: Brush): Vec3 => { const c = b.params['colour']; return Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every((v) => typeof v === 'number') ? of255(c as unknown as RGB) : b.stuff(); };

/** Bark round a curved limb: a dark core, then strokes that run along it. Thin limbs are lines. */
function limb(b: Brush, pts: readonly Vec3[], r0: number, r1: number, dark: Vec3, light: Vec3, r: Dice, o: { grain?: number; sway?: number; tipSway?: number; flare?: number; glow?: number } = {}): void {
  let length = 0; for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1], pts[i]![2] - pts[i - 1]![2]);
  const s0 = o.sway ?? 0, s1 = o.tipSway ?? s0;
  strand(b, pts, { n: min(16, max(3, ceil(length / (4 * (r0 + r1))))), r: r0 * 0.92, tip: r1 * 0.92, colour: tone(dark, 0.8), tipColour: r0 > 0.05 ? tone(dark, 0.9) : mix3(dark, light, 0.5), sway: s0, tipSway: s1, ao: 170, sun: 8, glow: o.glow ?? 0 });
  if (r0 < 0.045) return;
  const step = (o.grain ?? 0.2) / sqrt(b.density), rows = max(2, ceil(length / step));
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows, y = t * length, p = along(pts, t), q = along(pts, min(1, t + 0.02)), q0 = along(pts, max(0, t - 0.02)), run = unit([q[0] - q0[0], q[1] - q0[1], q[2] - q0[2]]);
    const rad = lerp(r0, r1, t) * (1 + (o.flare ?? 0) * Math.exp(-y / (r0 * 1.6))), side = unit(facingSide(run)), up: Vec3 = [run[1] * side[2] - run[2] * side[1], run[2] * side[0] - run[0] * side[2], run[0] * side[1] - run[1] * side[0]], n = max(3, ceil((TAU * rad) / (step * 0.42)));
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5 * (i & 1) + 0.4 * (r() - 0.5)) / n) * TAU + y * 0.35, c = cos(a), s = sin(a), m: Vec3 = [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s], ridge = 0.94 + 0.12 * noise3(a * 2.2, y * 2.3, r0 * 40), lit = clamp(dot(m, b.sun) * 0.6 + 0.5);
      mark(b, add(p, m, rad * ridge), m, add(run, side, 0.3 * (r() - 0.5)), step * 0.62, min(step * 0.24, rad * 0.55), tone(mix3(dark, light, clamp(0.1 + lit * 0.62 + 0.45 * (r() - 0.35))), 1), { hard: 7, ao: 150 + 80 * ridge * min(1, 0.4 + y), sun: 3 + 11 * lit, sway: lerp(s0, s1, t), glow: o.glow ?? 0 });
    }
  }
}
const facingSide = (d: Vec3): Vec3 => (abs(d[1]) > 0.9 ? [1, 0, -d[0]] : [d[2], 0, -d[0]]);

interface Leaf { readonly deep: Vec3; readonly mid: Vec3; readonly high: Vec3; readonly rim: Vec3 }
/** Four colours of leaf from one: cool in the shade, warm where the sun is, yellow at the very edge. */
const leafOf = (c: Vec3, turned = 0): Leaf => { const m = mix3(c, [0.76, 0.46, 0.16], turned); return { deep: mix3(m, [0.1, 0.24, 0.27], 0.62), mid: mix3(m, [0.24, 0.46, 0.27], 0.35), high: mix3(m, [0.76, 0.8, 0.32], 0.42), rim: mix3(m, [0.97, 0.9, 0.52], 0.62) }; };
interface Mass { readonly c: Vec3; readonly rx: number; readonly ry: number }
/** Masses of leaves that make one crown: a dark heart to each, strokes laid like shingles over it, and loose leaves breaking its edge. Leaves inside a neighbour are left out. */
function crown(b: Brush, masses: readonly Mass[], leaf: Leaf, size: number, room: number, r: Dice, sway = 60): void {
  let area = 0, top = -Infinity, foot = Infinity; for (const m of masses) { area += m.rx * (m.rx + 2 * m.ry); top = max(top, m.c[1] + m.ry); foot = min(foot, m.c[1] - m.ry); }
  masses.forEach((m, at) => {
    const n = round((room * m.rx * (m.rx + 2 * m.ry)) / area), hue = r() - 0.5, big = size / b.density ** 0.3;
    const hearts = max(3, min(9, round(n * 0.07))); for (let i = 0; i < hearts; i++) { const a = r() * TAU, u = 2 * r() - 1, w = sqrt(1 - u * u) * 0.4; grain(b, [m.c[0] + cos(a) * w * m.rx, m.c[1] + u * m.ry * 0.38, m.c[2] + sin(a) * w * m.rx], [cos(a), u, sin(a)], [1, 0.2, 0], [m.rx * 0.155, m.ry * 0.17, m.rx * 0.155], tone(mix3(leaf.deep, leaf.mid, 0.4), 0.9 + 0.25 * r()), { ao: 200, sun: 6, sway: sway * 0.6, hard: 11 }); }
    const buried = (p: Vec3): boolean => masses.some((q, k) => k !== at && ((p[0] - q.c[0]) / q.rx) ** 2 + ((p[1] - q.c[1]) / q.ry) ** 2 + ((p[2] - q.c[2]) / q.rx) ** 2 < 0.62);
    for (let i = 0; i < n; i++) {
      const u = 1 - (2 * (i + r())) / n, a = i * 2.399963 + r(), w = sqrt(max(0, 1 - u * u)), v: Vec3 = [w * cos(a), u, w * sin(a)], lump = 0.86 + 0.28 * fbm3(v[0] * 2.6 + at * 3, v[1] * 2.6, v[2] * 2.6, 2), loose = r() < 0.2, k = lump * (loose ? 1.05 + 0.14 * r() : 1), p: Vec3 = [m.c[0] + v[0] * m.rx * k, m.c[1] + v[1] * m.ry * k, m.c[2] + v[2] * m.rx * k];
      if (buried(p)) continue;
      const height = (p[1] - foot) / (top - foot), sun = clamp(dot(v, b.sun) * 0.62 + 0.36), t = clamp(sun * 0.95 + 0.34 * (height - 0.5) + (lump - 1) * 1.7 + 0.34 * (r() - 0.5));
      let c = t < 0.42 ? mix3(leaf.deep, leaf.mid, t / 0.42) : t < 0.8 ? mix3(leaf.mid, leaf.high, (t - 0.42) / 0.38) : mix3(leaf.high, leaf.rim, (t - 0.8) * 2.2); c = [c[0] * (1 + 0.16 * hue), c[1], c[2] * (1 - 0.2 * hue)];
      const s = big * (0.65 + 0.7 * r()), run: Vec3 = [v[0] * 0.8 + 0.9 * (r() - 0.5), -0.75 + 0.5 * (r() - 0.5), v[2] * 0.8 + 0.9 * (r() - 0.5)], ao = 255 * clamp(0.72 + 0.24 * height + 0.5 * (lump - 0.9)), through = round(34 * clamp(0.5 - dot(v, b.sun)) * (0.4 + height)), lit = 15 * clamp(sun * 1.25 - 0.12 + 0.25 * (r() - 0.5));
      if (loose) grain(b, p, [v[0] + r() - 0.5, v[1] + 0.4, v[2] + r() - 0.5], run, [s * 0.78, s * 0.3, s * 0.08], c, { ao, sun: lit, sway: sway * 1.4, hard: 9, glow: through });
      else mark(b, p, [v[0] + 0.5 * (r() - 0.5), v[1] + 0.25 + 0.4 * (r() - 0.5), v[2] + 0.5 * (r() - 0.5)], run, s * 1.2, s * 0.56, c, { ao, sun: lit, sway, hard: 7, glow: through });
    }
  });
}
const barkOf = (b: Brush): readonly [Vec3, Vec3] => { const c = b.stuff('bark'); return [mix3(c, [0.2, 0.15, 0.2], 0.42), mix3(c, [0.86, 0.75, 0.6], 0.5)]; };

/** A tree of a kind at a point, `room` splats of it. */
function growTree(b: Brush, kind: string, at: Vec3, W: number, H: number, room: number, r: Dice, turned: number, grown: Vec3): void {
  const [dark, light] = barkOf(b), leaf = leafOf(grown, turned), lean = (r() - 0.5) * 0.12 * H, la = r() * TAU, lx = cos(la) * lean, lz = sin(la) * lean, P = (x: number, y: number, z: number): Vec3 => [at[0] + x + lx * (y / H), at[1] + y, at[2] + z + lz * (y / H)], small = room < 700, bark = small ? 0.34 : 0.2, thick = H * 0.034 + 0.05;
  if (kind === 'pine') {
    limb(b, [P(0, -0.1, 0), P(0, H * 0.5, 0), P(0, H * 0.97, 0)], thick * 0.9, 0.02, dark, light, r, { flare: 0.5, grain: bark * 1.4, tipSway: 30 });
    const tiers = max(7, round(sqrt(room) * 0.42)), needles = room * 0.86, cool: Leaf = { deep: mix3(leaf.deep, [0.03, 0.09, 0.14], 0.5), mid: mix3(leaf.mid, [0.07, 0.21, 0.21], 0.62), high: mix3(leaf.high, [0.2, 0.36, 0.27], 0.68), rim: mix3(leaf.rim, [0.44, 0.56, 0.36], 0.7) };
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y = H * lerp(0.17, 0.97, t ** 0.92), rad = (W / 2) * (1 - t) ** 0.85 * (0.86 + 0.26 * r()) + 0.12, share = (needles * (rad + 0.15) * 2) / (tiers * (W / 2 + 0.6)), boughs = max(4, round(4 + 5 * (1 - t))), turn = r() * TAU, each = max(3, round(share / boughs));
      for (let k = 0; k < boughs; k++) {
        const a = turn + ((k + 0.4 * (r() - 0.5)) / boughs) * TAU, long = rad * (0.78 + 0.35 * r()), dx = cos(a), dz = sin(a), drop = long * (0.42 + 0.14 * r()), sun = clamp((dx * b.sun[0] + dz * b.sun[2]) * 0.6 + 0.48);
        for (let m = 0; m < each; m++) {
          const u = sqrt((m + r()) / each), wide = (1 - u * 0.75) * long * 0.42, v = (2 * r() - 1) * wide, py = y - drop * u ** 1.5 + 0.12 * long * sin(u * 3), s = (0.11 + 0.1 * long) * (0.7 + 0.5 * r()) * (room < 700 ? 1.5 : 1) / b.density ** 0.3, over = r(), lit = clamp(sun * 0.8 + 0.5 * (u - 0.5) + 0.5 * (over - 0.5) + 0.2 * t);
          const c = lit < 0.4 ? mix3(cool.deep, cool.mid, lit / 0.4) : lit < 0.8 ? mix3(cool.mid, cool.high, (lit - 0.4) / 0.4) : mix3(cool.high, cool.rim, (lit - 0.8) * 3);
          grain(b, P(dx * u * long - dz * v, py + 0.07 * long * (over - 0.7), dz * u * long + dx * v), [dx * 0.55 + 0.3 * (r() - 0.5), 1, dz * 0.55 + 0.3 * (r() - 0.5)], [dx - dz * v * 0.8, -0.55 * u - 0.25, dz + dx * v * 0.8], [s * 1.2, s * 0.3, s * 0.1], c, { ao: 255 * clamp(0.5 + 0.5 * u + 0.15 * t), sun: 15 * lit, sway: 30 + 60 * u, hard: 8 });
        }
      }
    }
    return;
  }
  if (kind === 'palm') {
    const bend = 0.2 * H, ba = r() * TAU, top = P(cos(ba) * bend, H * 0.86, sin(ba) * bend), mid = P(cos(ba) * bend * 0.35, H * 0.42, sin(ba) * bend * 0.35);
    limb(b, [P(0, -0.1, 0), mid, top], thick * 0.8, thick * 0.5, dark, light, r, { flare: 0.7, grain: bark * 0.8 });
    const fronds = small ? 9 : 15, pairs = max(5, round((room * 0.8) / fronds / 2.3));
    for (let i = 0; i < fronds; i++) {
      const a = (i * 2.399963) + 0.3 * r(), lift = 0.75 - 1.15 * (i / fronds), long = W * 0.56 * (0.85 + 0.3 * r()), dx = cos(a), dz = sin(a), pts: Vec3[] = [top, add(top, [dx * long * 0.42, long * (0.3 * lift + 0.13), dz * long * 0.42]), add(top, [dx * long * 0.8, long * (0.32 * lift - 0.14), dz * long * 0.8]), add(top, [dx * long * 0.98, long * (0.22 * lift - 0.48), dz * long * 0.98])];
      strand(b, pts, { r: 0.028, tip: 0.008, colour: mix3(light, leaf.high, 0.5), n: 5, tipSway: 110 });
      for (let k = 0; k < pairs; k++) for (const side of [-1, 1]) { const t = 0.1 + (0.9 * (k + 0.5 * r())) / pairs, p = along(pts, t), s = long * 0.22 * sin(PI * (0.12 + 0.82 * t)), sun = clamp((dx * b.sun[0] + dz * b.sun[2]) * 0.4 + 0.5 + 0.2 * side * (dz * b.sun[0] - dx * b.sun[2]) + 0.35 * (r() - 0.5)), run: Vec3 = [-dz * side + dx * 0.9, -0.75 - 0.6 * r(), dx * side + dz * 0.9]; grain(b, add(p, unit(run), s * 0.62), [dx * 0.2, 1, dz * 0.2], run, [s * 0.56, s * 0.13 + 0.014, 0.008], sun < 0.5 ? mix3(leaf.deep, leaf.mid, sun * 2) : mix3(leaf.mid, leaf.rim, (sun - 0.5) * 1.5), { sway: 60 + 90 * t, ao: 190, sun: 15 * sun, hard: 9 }); }
    }
    for (let i = 0; i < 5; i++) { const a = r() * TAU; grain(b, add(top, [cos(a) * 0.16, -0.14, sin(a) * 0.16]), [cos(a), 0.6, sin(a)], [0, 1, 0], [0.08, 0.075, 0.07], [0.42, 0.28, 0.14]); }
    return;
  }
  if (kind === 'bare') {
    // Each fork shares its thickness among its branches, so the tree looks as if it could stand.
    const last = small ? 4 : 5; const fork = (p: Vec3, dir: Vec3, long: number, rad: number, deep: number): void => {
      const bow: Vec3 = [(r() - 0.5) * 0.35, 0.16, (r() - 0.5) * 0.35], mid = add(p, add(dir, bow, 0.5), long * 0.5), end = add(p, unit(add(dir, bow)), long), t = deep / last;
      limb(b, [p, mid, end], rad, rad * 0.66, mix3(dark, [0.3, 0.28, 0.33], 0.4 * t), mix3(light, [0.66, 0.62, 0.62], 0.4 * t), r, { grain: bark, sway: 40 * t * t, tipSway: 60 * t * t, flare: deep === 0 ? 0.7 : 0 });
      if (deep >= last || rad < 0.007) return;
      const n = deep === 0 ? 3 : r() < 0.3 ? 3 : 2, turn = r() * TAU;
      for (let i = 0; i < n; i++) { const a = turn + (i / n) * TAU + 0.6 * (r() - 0.5), w = i === 0 ? 0.32 : 0.62 + 0.35 * r(), s = facingSide(dir), e: Vec3 = unit(s), f: Vec3 = [dir[1] * e[2] - dir[2] * e[1], dir[2] * e[0] - dir[0] * e[2], dir[0] * e[1] - dir[1] * e[0]]; fork(end, unit([dir[0] + w * (e[0] * cos(a) + f[0] * sin(a)), dir[1] + w * (e[1] * cos(a) + f[1] * sin(a)) + 0.06, dir[2] + w * (e[2] * cos(a) + f[2] * sin(a))]), long * (i === 0 ? 0.8 : 0.72), rad * (i === 0 ? 0.74 : 0.56), deep + 1); }
    };
    fork(P(0, -0.1, 0), [lx / H, 1, lz / H], H * 0.27, thick * 0.95, 0);
    return;
  }
  const willow = kind === 'willow', fork = H * (willow ? 0.34 : 0.27), trunkTop = P((r() - 0.5) * 0.2, fork, (r() - 0.5) * 0.2), n = small ? 4 + floor(3 * r()) : 11 + floor(5 * r()), masses: Mass[] = [], mx = W * (small ? 0.27 : 0.205), wood = small ? 0.12 : 0.2;
  limb(b, [P(0, -0.12, 0), P((r() - 0.5) * 0.24, fork * 0.5, (r() - 0.5) * 0.24), trunkTop], thick * 1.1, thick * 0.78, dark, light, r, { flare: 0.75, grain: bark });
  masses.push({ c: P(0, H * 0.66, 0), rx: mx * 1.5, ry: H * 0.2 });
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, up = lerp(-0.42, 0.95, u) , w = sqrt(max(0.1, 1 - up * up * 0.9)), a = i * 2.399963 + r() * 0.7 + la, k = mx * (0.7 + 0.55 * r()) * (up > 0.6 ? 0.85 : 1);
    masses.push({ c: P(cos(a) * w * (W / 2 - mx * 0.82), H * (willow ? 0.72 : 0.63) + up * H * (willow ? 0.14 : 0.25), sin(a) * w * (W / 2 - mx * 0.82)), rx: k, ry: k * (0.66 + 0.14 * r()) });
  }
  for (const m of masses.slice(1)) { const rad = thick * (0.3 + 0.24 * r()); limb(b, [add(trunkTop, [0, -fork * 0.12, 0]), add(trunkTop, [(m.c[0] - trunkTop[0]) * 0.35, (m.c[1] - trunkTop[1]) * 0.5, (m.c[2] - trunkTop[2]) * 0.35]), m.c], rad, rad * 0.3, dark, light, r, { grain: bark * 1.3, tipSway: 20 }); }
  if (!willow) { crown(b, masses, leaf, (small ? 0.07 : 0.06) + 0.014 * W, room * (1 - wood), r); return; }
  crown(b, masses, leaf, 0.17, room * 0.56, r, 50);
  // Withies: long lines of narrow leaves that fall almost to the ground and swing together.
  const lines = round((room * 0.52) / 8);
  for (let i = 0; i < lines; i++) {
    const a = i * 2.399963, w = (W / 2) * (0.5 + 0.56 * sqrt(r())), y0 = H * (0.88 - 0.2 * (w / (W / 2)) ** 2), y1 = lerp(H * 0.07, H * 0.42, r() ** 1.5), sun = clamp((cos(a) * b.sun[0] + sin(a) * b.sun[2]) * 0.55 + 0.45 + 0.3 * (r() - 0.5)), c0 = mix3(leaf.mid, leaf.high, sun), c1 = mix3(leaf.high, leaf.rim, sun * 0.8);
    for (let k = 0; k < 8; k++) { const t = (k + r()) / 8, q = w * (1 + 0.13 * sin(t * 2.4)); grain(b, P(cos(a) * q + 0.07 * (r() - 0.5), lerp(y0, y1, t), sin(a) * q + 0.07 * (r() - 0.5)), [cos(a) + r() - 0.5, 0.4, sin(a) + r() - 0.5], [0.16 * (r() - 0.5), -1, 0.16 * (r() - 0.5)], [(y0 - y1) * 0.056 + 0.03, 0.026 + 0.018 * r(), 0.012], tone(t < 0.5 ? mix3(leaf.deep, c0, 0.3 + t * 1.4) : mix3(c0, c1, t * 2 - 1), 0.9 + 0.2 * r()), { sway: 30 + 190 * t * t, ao: 140 + 90 * t, sun: 13 * sun, hard: 8 }); }
  }
}
const KINDS = ['broad', 'pine', 'bare', 'willow', 'palm'] as const;
const kindOf = (b: Brush, r: Dice): string => { const k = word(b, 'kind', ''); if (/^(bare|dead|burnt|dry|winter)$/.test(b.state)) return 'bare'; return (KINDS as readonly string[]).includes(k) ? k : r() < 0.97 ? 'broad' : 'pine'; };
const autumn = (b: Brush): number => (b.state === 'turned' || b.state === 'autumn' ? 0.7 : 0);

const tree: Painter = (b) => { const r = dice(b.seed), k = kindOf(b, r); growTree(b, k, [0, 0, 0], (b.size[0] + b.size[2]) / 2, b.size[1], (k === 'bare' ? 1500 : k === 'pine' ? 2150 : k === 'willow' ? 1350 : 1680) * b.density ** 0.8, r, autumn(b) + 0.16 * r(), own(b)); };

const grove: Painter = (b) => {
  const r = dice(b.seed), [W, H, D] = b.size, kind = kindOf(b, r), want = round(count(b, 'count', clamp(round((W * D) / 15), 5, 34))), at: { x: number; z: number; s: number }[] = [], leaf = own(b), gap = sqrt((W * D) / want) * 0.72, turned = autumn(b);
  for (let i = 0; i < want * 30 && at.length < want; i++) { const x = (r() - 0.5) * W * 0.94, z = (r() - 0.5) * D * 0.94; if ((x / W) ** 2 + (z / D) ** 2 > 0.24 || at.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (gap * (1 - i / (want * 40))) ** 2)) continue; at.push({ x, z, s: 0.62 + 0.5 * r() }); }
  const each = max(130, min(640, 5200 / want)) * b.density ** 0.8;
  for (const p of at) { const k = kind === 'broad' && r() < 0.16 ? 'bare' : kind; growTree(b, k === 'bare' && kind === 'broad' ? 'broad' : k, [p.x, 0, p.z], min(gap * 1.7, W * 0.4, H * 0.62) * (0.8 + 0.4 * p.s), H * p.s * 0.92, each, r, turned + 0.34 * r() * r(), tone(leaf, 0.9 + 0.2 * r(), 0.03 * (r() - 0.5))); }
  // Under them: leaf litter, fern and dead wood.
  const litter = round(min(420, W * D * 1.4) * b.density), under = leafOf(leaf), brown: Vec3 = [0.42, 0.29, 0.17];
  for (let i = 0; i < litter; i++) { const a = r() * TAU, q = sqrt(r()) * 0.5, x = cos(a) * q * W, z = sin(a) * q * D; if (r() < 0.5) mark(b, [x, 0.03 + 0.02 * r(), z], [0.3 * (r() - 0.5), 1, 0.3 * (r() - 0.5)], [cos(a * 5), 0, sin(a * 5)], 0.14 + 0.16 * r(), 0.07 + 0.05 * r(), tone(mix3(brown, under.mid, r() * 0.7), 0.7 + 0.5 * r()), { ao: 170, sun: 6, hard: 6 }); else tussock(b, [x, 0, z], r, 0.24 + 0.22 * r(), under.mid, under.high, 4, 0.5); }
};

const hedge: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), leaf = leafOf(own(b), autumn(b)), n = max(3, round(W / (D * 0.85))), masses: Mass[] = [], [dark, light] = barkOf(b);
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (W - D * 0.7); masses.push({ c: [x, H * (0.36 + 0.03 * r()), (r() - 0.5) * D * 0.14], rx: D * 0.56, ry: H * 0.38 }, { c: [x + 0.3 * D * (r() - 0.5), H * (0.68 + 0.09 * r()), (r() - 0.5) * D * 0.16], rx: D * (0.48 + 0.1 * r()), ry: H * 0.3 }); }
  for (let i = 0; i < n; i++) { const x = ((i + r()) / n - 0.5) * W * 0.94; limb(b, [[x, -0.05, 0], [x + 0.1, H * 0.25, 0.05], [x + 0.3 * (r() - 0.5), H * 0.55, 0]], 0.05, 0.02, dark, light, r); }
  crown(b, masses, leaf, 0.1, 170 * W * b.density ** 0.8 * sqrt(H / 1.8), r, 35);
  const bloom = b.stuff('petal'); for (let i = 0; i < W * 9 * b.density; i++) { const u = (r() - 0.5) * W * 0.95, a = r() * PI, y = H * (0.5 + 0.44 * sin(a)), z = cos(a) * D * 0.58; if (flatNoise(u, 0, 1.4, 5) < 0.5) continue; grain(b, [u, y, z], [0, sin(a), cos(a)], [1, 0, 0], [0.035, 0.03, 0.015], mix3(bloom, [1, 0.96, 0.92], 0.55 + 0.4 * r()), { sway: 50, sun: 14 }); }
};

const reeds: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), root = mix3(c, [0.2, 0.34, 0.2], 0.72), dry = mix3(c, [0.93, 0.8, 0.52], 0.45), brown: Vec3 = [0.36, 0.22, 0.14], n = round(min(520, W * D * 13) * b.density);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, q = sqrt(r()) * 0.5, x = cos(a) * q * W, z = sin(a) * q * D; if (flatNoise(x, z, 1.3, b.seed % 31) < 0.4) continue;
    const h = H * (0.5 + 0.5 * r()) * (1.06 - q * 0.6), l = h * (0.03 + 0.13 * r()), la = 0.7 + 1.1 * (r() - 0.5), dx = cos(la) * l, dz = sin(la) * l, k = 0.82 + 0.36 * r(), top: Vec3 = [x + dx, h, z + dz];
    strand(b, [[x, -0.12, z], [x + dx * 0.25, h * 0.55, z + dz * 0.25], top], { r: 0.017, tip: 0.008, colour: tone(root, k), tipColour: tone(dry, k), n: 3, tipSway: 220, hard: 9, sun: 10 });
    if (r() < 0.62) { const e = r() * TAU, s = h * (0.26 + 0.2 * r()), y = h * (0.2 + 0.4 * r()); grain(b, [x + cos(e) * s * 0.4 + dx * 0.2, y + s * 0.62, z + sin(e) * s * 0.4 + dz * 0.2], [cos(e), -0.3, sin(e)], [cos(e) * 0.4, 1.05, sin(e) * 0.4], [s * 0.46, 0.017, 0.006], tone(mix3(root, dry, 0.3 + 0.6 * r()), k), { sway: 120, ao: 180, sun: 10 }); }
    if (r() < 0.3) grain(b, add(top, [dx * 0.04, 0.05, dz * 0.04]), [1, 0, 0], [dx, h * 0.8, dz], [0.07, 0.02, 0.02], r() < 0.55 ? tone(brown, k) : mix3(dry, [1, 0.95, 0.84], 0.4), { sway: 225, hard: 7 });
  }
  for (let i = 0; i < n * 0.3; i++) { const a = r() * TAU, q = sqrt(r()) * 0.5; mark(b, [cos(a) * q * W, 0.02, sin(a) * q * D], [0, 1, 0], [cos(a + 1), 0, sin(a + 1)], 0.28, 0.08, tone(root, 0.7 + 0.4 * r()), { ao: 140, sun: 5, hard: 5 }); }
};

const flowers: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), leaf = leafOf(b.stuff('leaf')), n = round(min(300, W * D * 10) * b.density), kinds: readonly Vec3[] = [c, mix3(c, [1, 0.96, 0.9], 0.7), mix3(c, [0.96, 0.72, 0.26], 0.75), mix3(c, [0.42, 0.34, 0.74], 0.7)];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, q = sqrt(r()) * 0.5, x = cos(a) * q * W, z = sin(a) * q * D, bed = flatNoise(x, z, 1.7, b.seed % 41), h = H * (0.45 + 0.75 * r()) * (1 - q * 0.5), l = 0.12 * h, dx = l * cos(a * 3), dz = l * sin(a * 3), p: Vec3 = [x + dx, h, z + dz], hue = kinds[floor(clamp((bed - 0.3) * 2.6 + 0.3 * (r() - 0.5), 0, 0.999) * kinds.length)]!, s = (0.034 + 0.03 * r()) * sqrt(H / 0.5);
    strand(b, [[x, 0, z], [x + dx * 0.3, h * 0.6, z + dz * 0.3], p], { r: 0.008, colour: leaf.mid, tipColour: leaf.high, n: 1, tipSway: 90, sway: 45 });
    // Petals round a heart; seen from the side, a cup.
    const face = unit([b.sun[0] * 0.5 + 1.5 * (r() - 0.5), 0.8, b.sun[2] * 0.5 + 1.5 * (r() - 0.5)]), e1 = unit(facingSide(face)), e2: Vec3 = [face[1] * e1[2] - face[2] * e1[1], face[2] * e1[0] - face[0] * e1[2], face[0] * e1[1] - face[1] * e1[0]], petals = 5, v = 0.86 + 0.24 * r();
    for (let k = 0; k < petals; k++) { const e = (k / petals) * TAU + a, run = add(add(add([0, 0, 0], e1, cos(e)), e2, sin(e)), face, 0.28); grain(b, add(p, run, s * 0.7), face, run, [s * 0.5, s * 0.36, s * 0.07], tone(mix3(hue, [1, 1, 1], 0.12 * (k & 1)), v), { sway: 95, sun: 13, hard: 10, glow: 20 }); }
    grain(b, add(p, face, s * 0.28), face, [1, 0, 0], [s * 0.24, s * 0.24, s * 0.12], mix3([0.94, 0.74, 0.22], hue, 0.15), { sway: 95, hard: 11 });
  }
  for (let i = 0; i < n * 1.3; i++) { const a = r() * TAU, q = sqrt(r()) * 0.52; tussock(b, [cos(a) * q * W, 0, sin(a) * q * D], r, H * 0.85, tone(leaf.mid, 0.8), leaf.high, 3, 0.4); }
};

const crop: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), cut = /^(cut|reaped|harvested|bare)$/.test(b.state), young = /^(young|green|sown)$/.test(b.state), tall = H * (cut ? 0.16 : young ? 0.45 : 1), stalk = young ? mix3(c, b.stuff('leaf'), 0.75) : mix3(c, [0.62, 0.52, 0.28], 0.4), ear = young ? mix3(stalk, [0.76, 0.8, 0.4], 0.4) : mix3(c, [1, 0.88, 0.56], 0.34), earth = mix3(b.stuff('peat'), b.stuff('sand'), 0.28), rows = max(2, round(W / 0.5)), budget = 2300 * b.density * min(1.5, sqrt((W * D) / 108)), along1 = max(6, round((budget * 1.3) / rows / 5.4));
  for (let i = 0; i < rows; i++) {
    const x = ((i + 0.5) / rows - 0.5) * W, soil = round((D / 0.8) * sqrt(b.density));
    for (let k = 0; k < soil; k++) { const z = ((k + r()) / soil - 0.5) * D; mark(b, [x, 0.05, z], [0, 1, 0], [0.05, 0, 1], 0.44, 0.13, tone(earth, 0.85 + 0.2 * r()), { hard: 8, ao: 190, sun: 9 }); if (r() < 0.7) mark(b, [x + 0.31 * W / rows / 0.62, 0.012, z], [0, 1, 0], [0.05, 0, 1], 0.42, 0.1, tone(earth, 0.56), { hard: 6, ao: 130, sun: 4 }); }
    for (let k = 0; k < along1; k++) {
      const z = ((k + r()) / along1 - 0.5) * D, px = x + 0.12 * (r() - 0.5), wave = flatNoise(px, z, 3.2, b.seed % 23), h = tall * (0.8 + 0.34 * wave + 0.12 * r()), lx = h * (0.04 + 0.12 * wave), lz = h * 0.08 * (r() - 0.4), k1 = 0.84 + 0.34 * wave + 0.12 * (r() - 0.5);
      grain(b, [px + lx * 0.2, h * 0.36, z + lz * 0.2], [r() - 0.5, 0, r() - 0.5], [lx * 0.6, h, lz], [h * 0.23, 0.026, 0.018], tone(mix3(stalk, earth, 0.24), k1), { sway: 45, ao: 120, sun: 6, hard: 6 }); if (cut) continue;
      grain(b, [px + lx * 0.6, h * 0.7, z + lz * 0.6], [r() - 0.5, 0, r() - 0.5], [lx, h * 0.9, lz], [h * 0.21, 0.015, 0.012], tone(stalk, k1), { sway: 120, ao: 180, sun: 11, hard: 7 });
      for (let q = 0; q < 4; q++) grain(b, [px + lx + 0.16 * (r() - 0.5), h * (0.84 + 0.18 * r()), z + lz + 0.2 * (r() - 0.5)], [b.sun[0], 0, b.sun[2]], [0.22 + lx, 0.85, 0.1 + lz], [0.052, 0.013, 0.012], tone(ear, k1 + 0.1 * r()), { sway: 190, sun: 14, hard: 8 });
    }
  }
};

const rocks: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), pale = mix3(c, [0.94, 0.89, 0.82], 0.55), dark = mix3(c, [0.4, 0.38, 0.5], 0.55), rust = mix3(c, [0.68, 0.46, 0.3], 0.42), moss = mix3(b.stuff('grass'), [0.42, 0.46, 0.2], 0.4), n = round(clamp(count(b, 'count', 4), 1, 12)), parts: Sdf[] = [];
  const lumps = Array.from({ length: n }, (_, i) => { const k = i === 0 ? 1 : 0.32 + 0.34 * r(), a = r() * TAU, q = i === 0 ? 0.06 : 0.5 - k * 0.3; return { k, x: cos(a) * W * q, z: sin(a) * D * q }; });
  for (const { k, x, z } of lumps) {
    // A boulder, split by a few flat faces along its grain.
    const rx = W * 0.4 * k, ry = H * 0.62 * k, rz = D * 0.38 * k, round1 = ellipsoid(rx, ry * 1.15, rz, [x, ry * 0.45, z]), planes = Array.from({ length: 6 }, (_, i) => { const a = r() * TAU, v = unit([cos(a), i < 2 ? 1.4 + r() : 0.25 * (r() - 0.2), sin(a)]); return { v, d: (0.6 + 0.16 * r()) * sqrt((v[0] * rx) ** 2 + (v[1] * ry * 1.15) ** 2 + (v[2] * rz) ** 2) }; });
    parts.push((px, py, pz) => { let m = round1(px, py, pz); for (const q of planes) { const e = (px - x) * q.v[0] + (py - ry * 0.45) * q.v[1] + (pz - z) * q.v[2] - q.d; if (e > m) m = e; } return m; });
  }
  const f = rough((x, y, z) => { let m = Infinity; for (const p of parts) m = min(m, p(x, y, z)); return m; }, 0.05 * min(W, 3), 0.42 * sqrt(W / 3), b.seed % 53), wide = 1 / b.density ** 0.1;
  paintSurface(b, f, [-W * 0.62, -0.2, -D * 0.62], [W * 0.62, H * 1.15, D * 0.62], { spacing: 0.055 * sqrt(W * D) * wide, glow: 62, keep: (p) => p[1] > -0.08, flow: (_p, n1) => [0.5 + n1[2], -0.55 + 0.4 * n1[0], 0.35 - n1[0]],
    colour: (p, n1, coat) => { const bed = noise3(p[0] * 0.7, p[1] * 5 + p[0] * 0.8, p[2] * 0.7), v = fbm3(p[0] * 1.3 + b.seed % 19, p[1] * 1.3, p[2] * 1.3, 3); let k = mix3(dark, c, clamp(v * 2 - 0.35 + 0.3 * n1[1])); k = mix3(k, pale, clamp((bed - 0.5) * 1.6 + 0.4 * n1[1])); k = mix3(k, rust, ease(0.55, 0.7, fbm3(p[0] * 0.9, p[1] * 0.9 + 4, p[2] * 0.9, 2)) * 0.6); if (n1[1] > 0.5) k = mix3(k, moss, ease(0.47, 0.62, fbm3(p[0] * 1.6, 7, p[2] * 1.6, 2)) * ease(0.5, 0.85, n1[1]) * 0.8); return coat.over ? mix3(k, pale, 0.25) : k; } });
  for (let i = 0; i < 24 * b.density; i++) { const a = r() * TAU, q = 0.44 + 0.12 * r(); if (r() < 0.55) pebble(b, [cos(a) * W * q, 0, sin(a) * D * q], r, 0.07 + 0.2 * r() * r(), mix3(c, pale, r())); else tussock(b, [cos(a) * W * q, 0, sin(a) * D * q], r, 0.26, tone(moss, 0.7), mix3(moss, [0.8, 0.78, 0.46], 0.5), 4, 0.6); }
};

/** A six-sided shaft with a cut point, its faces painted one by one so each takes the light whole. */
function shaft(b: Brush, foot: Vec3, dir: Vec3, long: number, rad: number, c: Vec3, r: Dice, shine: number, gap: number): void {
  const d = unit(dir), e = unit(facingSide(d)), f: Vec3 = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], turn = r() * TAU, body = long * 0.8, deep = mix3(c, [0.16, 0.14, 0.42], 0.55), high = mix3(c, [1, 1, 1], 0.55);
  strand(b, [foot, add(foot, d, long * 0.55), add(foot, d, long * 0.92)], { r: rad * 0.72, tip: rad * 0.34, colour: deep, tipColour: mix3(c, deep, 0.3), n: max(3, ceil(long / (rad * 3))), glow: shine * 0.7, hard: 8 });
  for (let i = 0; i < 6; i++) {
    const a = turn + (i / 6) * TAU, n: Vec3 = add(add([0, 0, 0], e, cos(a)), f, sin(a)), t: Vec3 = add(add([0, 0, 0], e, -sin(a)), f, cos(a)), lit = clamp(dot(n, b.sun) * 0.55 + 0.5), hue = 0.75 + 0.4 * noise3(i * 3.1, long * 9, rad * 77), w = rad * 0.56, rows = max(2, round(body / gap));
    for (let k = 0; k < rows; k++) { const u = (k + 0.5 + 0.4 * (r() - 0.5)) / rows, v = (r() - 0.5) * w * 0.5, fade = ease(0, 0.9, u); mark(b, add(add(add(foot, d, u * body), n, rad * 0.88), t, v), n, add(d, t, 0.05 * (r() - 0.5)), min(gap * 0.82, (body * 0.5) / rows + 0.02), w * 0.56, tone(mix3(mix3(deep, c, 0.25 + 0.6 * fade), high, lit * 0.55 * (0.5 + fade * 0.5)), hue), { hard: 11, glow: shine * (0.45 + 0.55 * fade), ao: 130 + 120 * fade, sun: 15 * lit }); }
    // The point: a leaning face, and a bright line where two faces meet.
    const slope = unit(add(n, d, 0.9)); mark(b, add(add(foot, d, body + long * 0.075), n, rad * 0.48), slope, unit(add(d, n, -0.9)), long * 0.05 + rad * 0.1, rad * 0.26, tone(mix3(c, high, 0.3 + 0.7 * lit), hue), { hard: 11, glow: shine, sun: 15 * lit });
    const m = unit(add(n, t, 0.577)); if (dot(m, b.sun) > -0.35) for (let k = 0; k < 2; k++) mark(b, add(add(foot, d, body * (0.35 + 0.42 * k + 0.1 * r())), m, rad * 1.01), m, d, body * 0.2, rad * 0.055 + 0.006, high, { hard: 6, glow: min(255, shine * 1.4), alpha: 0.9 });
  }
}
const crystal: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), n = round(clamp(count(b, 'count', 11), 1, 30)), out = b.state === 'out' || b.state === 'dead' || b.state === 'dark', shine = out ? 0 : 120, gap = 0.2 * sqrt(H / 4) / sqrt(b.density);
  for (let i = 0; i < n; i++) { const k = i === 0 ? 1 : lerp(0.74, 0.2, i / n) * (0.85 + 0.3 * r()), a = i * 2.399963 + r() * 0.5, w = i === 0 ? 0.06 : 0.24 + 0.55 * (i / n), q = i === 0 ? 0 : 0.1 + 0.18 * (i / n), long = H * k; shaft(b, [cos(a) * W * q, -0.12, sin(a) * D * q], [cos(a) * w, 1, sin(a) * w], long, min(W, D) * (0.055 + 0.075 * k), mix3(c, [c[2], c[0] * 0.8, 1], 0.28 * r()), r, shine, gap); }
  for (let i = 0; i < 26 * b.density; i++) { const a = r() * TAU, q = 0.26 + 0.28 * r(); if (r() < 0.5) shaft(b, [cos(a) * W * q, -0.03, sin(a) * D * q], [cos(a) * 0.6, 1, sin(a) * 0.6], 0.12 + 0.26 * r(), 0.03 + 0.03 * r(), c, r, shine, 0.4); else pebble(b, [cos(a) * W * q, 0, sin(a) * D * q], r, 0.08 + 0.12 * r(), mix3(b.stuff('rock'), c, 0.3)); }
  if (!out) { glow(b, [0, H * 0.42, 0], H * 0.75, c, 0, 0.55); for (let i = 0; i < 9 * b.density; i++) b.cloud.push([(r() - 0.5) * W * 1.1, H * (0.1 + 0.95 * r()), (r() - 0.5) * D * 1.1], [0, 0, 0, 1], [0.018, 0.018, 0.018], mix3(c, [1, 1, 1], 0.6), 0.85, { kind: KIND.GLOW, glow: 255, sway: 120 }); }
};

const thorn: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), dark = mix3(c, [0.1, 0.07, 0.16], 0.72), light = mix3(c, [0.95, 0.86, 0.9], 0.42), n = round(clamp(count(b, 'count', 9), 2, 24));
  for (let i = 0; i < n; i++) {
    const a = i * 2.399963 + 0.5 * r(), k = i === 0 ? 1 : 0.95 - 0.55 * (i / n) + 0.1 * r(), w = (i === 0 ? 0.24 : 0.4 + 0.12 * r()), dx = cos(a) * W * w, dz = sin(a) * D * w, h = H * k, hook = 0.55 + 0.5 * r(), rad = min(W, D) * 0.052 * (0.55 + 0.6 * k), pts: Vec3[] = [[dx * 0.12, -0.15, dz * 0.12], [dx * 0.78, h * 0.34, dz * 0.78], [dx * 1.0, h * 0.72, dz * 1.0], [dx * (1 - hook * 0.55), h, dz * (1 - hook * 0.55)]];
    limb(b, pts, rad, 0.012, dark, light, r, { flare: 0.9, grain: 0.17, tipSway: 6 });
    // The tip still has some light in it, and smaller spines stand along its back.
    strand(b, [along(pts, 0.82), along(pts, 0.92), along(pts, 1)], { r: rad * 0.24, tip: 0.006, colour: c, tipColour: mix3(c, [1, 1, 1], 0.6), glow: 150, n: 3 });
    const barbs = round((5 + 4 * k) * min(1, 0.5 + b.density * 0.5)); for (let q = 0; q < barbs; q++) { const t = 0.14 + (0.74 * (q + 0.5 * r())) / barbs, p = along(pts, t), s = h * 0.075 * (1.25 - t) * (0.7 + 0.7 * r()) + 0.05, e = a + (q % 2 ? 0.9 : -0.9) * (0.4 + r()), v: Vec3 = [cos(e), 0.55, sin(e)], rr = lerp(rad, 0.012, t); strand(b, [add(p, v, rr * 0.5), add(p, v, rr + s * 0.5), add(p, [v[0], v[1] + 0.35, v[2]], rr + s)], { r: rr * 0.34 + 0.01, tip: 0.004, colour: dark, tipColour: light, n: 2 }); }
  }
  for (let i = 0; i < 30 * b.density; i++) { const a = r() * TAU, q = 0.1 + 0.34 * r(); mark(b, [cos(a) * W * q, 0.03, sin(a) * D * q], [cos(a) * 0.5, 1, sin(a) * 0.5], [cos(a), 0, sin(a)], 0.2, 0.05, tone(dark, 0.8 + 0.5 * r()), { ao: 150, sun: 7 }); }
};

const fungus: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), c = own(b), n = round(clamp(count(b, 'count', 6), 1, 20)), pale = mix3(c, [1, 0.96, 0.88], 0.62), dark = mix3(c, [0.24, 0.12, 0.26], 0.55), bright = mix3(c, [0.62, 0.96, 0.86], 0.55), d = b.density;
  for (let i = 0; i < n; i++) {
    const k = i === 0 ? 1 : 0.24 + 0.42 * r(), a = i * 2.399963 + r(), q = i === 0 ? 0.03 : 0.24 + 0.2 * r(), x = cos(a) * W * q, z = sin(a) * D * q, h = H * k * 0.74, cap = W * 0.47 * k, rise = H * k * 0.24, lx = 0.1 * h * (r() - 0.5), lz = 0.1 * h * (r() - 0.5), top: Vec3 = [x + lx, h, z + lz], rad = cap * 0.2 + 0.015, gap = clamp(0.16 * sqrt(cap), 0.05, 0.22) / sqrt(d);
    limb(b, [[x, -0.06, z], [x + lx * 1.2, h * 0.5, z + lz * 1.2], [top[0], h + rise * 0.3, top[2]]], rad, rad * 0.66, mix3(pale, dark, 0.45), pale, r, { flare: 0.45, grain: gap * 1.6, glow: 30 });
    // The cap: rings of strokes that run from the crown to a rolled lip.
    const rings = max(3, ceil((cap * 1.25) / gap));
    for (let u = 0; u < rings; u++) { const t = (u + 0.5) / rings, e = t * PI * 0.52, rr = cap * sin(e) ** 0.86, y = h + rise * cos(e) + (t > 0.9 ? -rise * 0.06 : 0), m = max(4, ceil((TAU * rr) / (gap * 0.62))); for (let v = 0; v < m; v++) { const g = ((v + 0.5 * (u & 1) + 0.3 * r()) / m) * TAU, nx = cos(g), nz = sin(g), n1 = unit([nx * sin(e) * rise * 1.6, cos(e) * cap + 0.05, nz * sin(e) * rise * 1.6]), lit = clamp(dot(n1, b.sun) * 0.6 + 0.45), spot = noise3((nx * rr * 6) / cap + i * 9, t * 5, (nz * rr * 6) / cap) > 0.68; mark(b, [top[0] + nx * rr, y, top[2] + nz * rr], n1, [nx * cap, -rise * 1.2 * t, nz * cap], gap * 0.8, gap * 0.34, spot ? mix3(pale, bright, 0.25) : tone(mix3(mix3(c, pale, 0.35 * (1 - t) + 0.25 * lit), dark, 0.5 * t * t), 0.86 + 0.28 * r()), { hard: 8, sun: 15 * lit, glow: spot ? 90 : 14 }); } }
    // Gills beneath, where the light is kept.
    const gills = max(10, round((26 + 30 * k) * sqrt(d))); for (let v = 0; v < gills; v++) { const g = (v / gills) * TAU; for (const s of [0.4, 0.72]) grain(b, [top[0] + cos(g) * cap * s, h + rise * (0.1 - 0.1 * s), top[2] + sin(g) * cap * s], [-sin(g), 0, cos(g)], [cos(g), -0.16, sin(g)], [cap * 0.13, rise * 0.075 + 0.006, cap * 0.022], mix3(bright, dark, 0.25 + 0.4 * r()), { glow: 130 + 60 * r(), ao: 120, sun: 2, hard: 7 }); }
    glow(b, [top[0], h - rise * 0.1, top[2]], cap * 1.5, bright, 0, 0.42);
  }
  for (let i = 0; i < 12 * d; i++) b.cloud.push([(r() - 0.5) * W, H * r() * 0.8, (r() - 0.5) * D], [0, 0, 0, 1], [0.014, 0.014, 0.014], bright, 0.8, { kind: KIND.GLOW, glow: 255, sway: 150 });
};

/** How dark a fire's own colour has to be before it gives no light at all. */
const UNSEEN = 0.2;
/** The colours of a flame, from the one it is said to have: what its edge, its body and its heart are. Only an orange one is red at the edge, as wood fires are; `seen` is false for one that gives no light. */
export function flameOf(c: Vec3): { readonly edge: Vec3; readonly body: Vec3; readonly heart: Vec3; readonly seen: boolean } {
  const top = max(c[0], c[1], c[2]), low = min(c[0], c[1], c[2]), wood = c[0] === top && c[2] === low ? clamp(1 - abs((c[1] - low) / max(0.01, top - low) - 0.46) / 0.3) : 0;
  // Thinner in the other two colours at the edge, so a pale flame has an edge as well.
  const deep = c.map((v) => (v / max(0.01, top)) ** 1.7 * top * 0.8) as unknown as Vec3;
  return { edge: mix3(deep, [0.93, 0.24, 0.05], wood * 0.85), body: mix3(c, [1, 0.56, 0.12], wood * 0.5), heart: mix3(c, mix3([1, 1, 1], [1, 0.93, 0.62], wood), 0.62), seen: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] > UNSEEN };
}
const fire: Painter = (b) => {
  const [W, H, D] = b.size, r = dice(b.seed), d = b.density, hot = own(b), { edge, body, heart, seen } = flameOf(hot), lit = !/^(out|cold|dead|unlit)$/.test(b.state), char: Vec3 = [0.12, 0.1, 0.11], stone = b.stuff('rock'), logs = 6;
  for (let i = 0; i < 11; i++) { const a = ((i + 0.3 * r()) / 11) * TAU; pebble(b, [cos(a) * W * 0.46, 0, sin(a) * D * 0.46], r, W * (0.15 + 0.07 * r()), tone(stone, 0.75)); }
  for (let i = 0; i < 40 * d; i++) { const a = r() * TAU, q = 0.38 * sqrt(r()); mark(b, [cos(a) * q * W, 0.03 + 0.03 * r(), sin(a) * q * D], [0, 1, 0], [cos(a * 3), 0, sin(a * 3)], 0.1, 0.05, lit && seen && r() < 0.6 ? mix3(body, edge, r()) : lit && !seen ? tone(hot, 0.7 + 0.6 * r()) : tone([0.5, 0.48, 0.48], 0.5 + 0.6 * r()), { glow: lit && seen ? 170 * r() : 0, ao: 170, sun: 6 }); }
  for (let i = 0; i < logs; i++) { const a = (i / logs) * TAU + 0.4 * r(), s = lit ? 1 : 0.55; limb(b, [[cos(a) * W * 0.42, 0.05, sin(a) * D * 0.42], [cos(a) * W * 0.2, H * 0.16 * s, sin(a) * D * 0.2], [-cos(a) * W * 0.04, H * 0.3 * s, -sin(a) * D * 0.04]], W * 0.055, W * 0.04, char, lit && seen ? mix3([0.36, 0.3, 0.28], body, 0.3) : [0.36, 0.34, 0.35], r, { grain: 0.13 }); }
  if (!lit) return;
  if (!seen) {
    // It burns, and there is no flame to see: a dark heart, air that shakes over it, and smoke.
    for (let i = 0; i < 18 * sqrt(d); i++) { const t = r(), a = r() * TAU, q = 0.17 * (1 - 0.7 * t) * sqrt(r()); b.cloud.push([cos(a) * q * W, H * (0.1 + 0.34 * t), sin(a) * q * D], facing([cos(a), 0, sin(a)], [0.3 * (r() - 0.5), 1, 0.3 * (r() - 0.5)]), [H * 0.09, W * 0.05 * (1.2 - t), W * 0.05], tone(hot, 0.8), 0.62 - 0.4 * t, { kind: KIND.CORE, hard: 2, ao: 90, sun: 0, sway: 130 }); }
    for (let i = 0; i < 14 * sqrt(d); i++) { const t = (i + r()) / (14 * sqrt(d)), a = r() * TAU; b.cloud.push([cos(a) * W * 0.16, H * (0.35 + 1.05 * t), sin(a) * D * 0.16], facing([cos(a), 0, sin(a)], [0.5 * sin(i * 2), 1, 0.5 * cos(i * 3)]), [H * 0.085, W * 0.018, W * 0.018], [0.86, 0.87, 0.92], 0.26 * (1 - 0.6 * t), { kind: KIND.CORE, hard: 1, ao: 255, sun: 6, sway: 240, glow: 60 }); }
    mist(b, [0.1 * H, H * 1.5, 0.06 * H], [W * 0.26, H * 0.95, D * 0.26], round(14 * d), W * 0.24, mix3(hot, [0.2, 0.18, 0.21], 0.5), 0.13, 0); return;
  }
  // Tongues laid on like paint, so a flame keeps its colour before a pale wall: dark and wide outside, narrow and pale within, each leaning in as it climbs.
  const tongues = round(24 * sqrt(d));
  for (let i = 0; i < tongues; i++) {
    const k = i / tongues, a = i * 2.399963, q = 0.25 * (1 - k) * (0.7 + 0.5 * r()), h = H * lerp(0.42, 1.05, r()) * lerp(1, 0.6, k * k), x = cos(a) * q * W, z = sin(a) * q * D, w = W * lerp(0.07, 0.04, k), inner = clamp(k * 1.5 - 0.35);
    for (let s = 0; s < 4; s++) { const t = (s + 0.3 + 0.4 * r()) / 4, g = 1 - t * 0.8, c = mix3(mix3(edge, body, clamp(inner * 2 + 0.3 * (1 - t))), heart, clamp(inner * 2 - 1.1 + 0.5 * (1 - t))); b.cloud.push([x * g + 0.07 * W * sin(t * 6 + a), H * 0.07 + h * t * 0.94, z * g + 0.07 * D * cos(t * 5 + a)], facing([cos(a), 0, sin(a)], [0.3 * sin(a * 7 + t * 3), 1, 0.3 * cos(a * 5 + t * 4)]), [h * 0.13, w * (1.1 - 0.85 * t), w * (1.1 - 0.85 * t)], c, (0.8 - 0.42 * t) * (0.62 + 0.38 * inner), { kind: KIND.CORE, hard: 3, glow: 255, sway: 60 + 150 * t }); }
  }
  // The light inside it, which adds to what is behind and so is palest where the flame is thickest.
  for (let i = 0; i < 9; i++) { const t = i / 8, a = i * 2.4; b.cloud.push([0.05 * W * cos(a) * (1 - t), H * (0.13 + 0.46 * t), 0.05 * D * sin(a) * (1 - t)], facing([0, 0, -1], [0.12 * sin(a), 1, 0]), [H * 0.085, W * (0.075 - 0.05 * t), W * (0.075 - 0.05 * t)], mix3(heart, body, 0.5 * t), 0.62 - 0.34 * t, { kind: KIND.GLOW, glow: 255, sway: 30 + 50 * t }); }
  glow(b, [0, H * 0.34, 0], H * 0.95, mix3(body, edge, 0.35), 70, 0.42);
  for (let i = 0; i < 18 * d; i++) { const t = r(); b.cloud.push([(r() - 0.5) * W * (0.4 + t), H * (0.7 + 1.5 * t), (r() - 0.5) * D * (0.4 + t)], [0, 0, 0, 1], [0.012, 0.012, 0.012], mix3(body, heart, r()), 0.95 * (1 - t * 0.6), { kind: KIND.GLOW, glow: 255, sway: 150 }); }
  mist(b, [0.12 * H, H * 2, 0.08 * H], [W * 0.34, H * 0.85, D * 0.34], round(9 * d), W * 0.26, [0.4, 0.38, 0.4], 0.09, 20);
};

const pool: Painter = (b) => {
  const [W, , D] = b.size, r = dice(b.seed), c = own(b), deep = tone(c, 0.46), reed = b.stuff('reed'), moss = mix3(b.stuff('grass'), [0.2, 0.27, 0.16], 0.45), stone = b.stuff('rock'), d = b.density, rim = (a: number): number => 0.86 + 0.14 * sin(a * 2 + b.seed) + 0.07 * sin(a * 5 + b.seed * 2);
  const inside = (x: number, z: number): number => Math.hypot(x / (W / 2), z / (D / 2)) / rim(Math.atan2(z / D, x / W)), gap = 0.055 * sqrt(W * D) / sqrt(d);
  // Its bed shows only at the rim, where the water is thin.
  spread(max(W, D) / 2 + 0.6, gap * 1.1, gap * 2, (x, z) => { const q = inside(x, z); return q > 0.8 && q < 1.3 ? gap * 1.5 : 0; }, r, (x, z) => mark(b, [x, 0.012, z], [0, 1, 0], [-z / D, 0, x / W], gap * 1.9, gap * 1.1, tone(mix3(moss, [0.34, 0.27, 0.2], r() * 0.7), 0.8 + 0.3 * r()), { hard: 11, ao: 220, sun: 10 }));
  for (const coat of [0, 1]) spread(max(W, D) / 2, gap * 0.7, gap * 1.2, (x, z) => (inside(x, z) < 1 ? gap : 0), r, (x, z) => { const e = inside(x, z); b.cloud.push([x, 0.05 + 0.02 * coat, z], facing([0.012 * (r() - 0.5), 1, 0.012 * (r() - 0.5)], [1, 0, 0.3 * (r() - 0.5)]), [gap * (coat ? 1.1 : 1.5), gap * (coat ? 0.4 : 0.95), 0.004], tone(mix3(deep, mix3(c, moss, 0.4), ease(0.4, 0.95, e)), 0.92 + 0.2 * r()), coat ? 0.7 : 0.96, { kind: KIND.STROKE, hard: 0, sway: 0, ao: 245 }); });
  // The bank: mud, moss, a few stones, and what likes wet feet.
  const bank = round(120 * d);
  for (let i = 0; i < bank; i++) {
    const a = ((i + r()) / bank) * TAU, q = rim(a) * (0.94 + 0.16 * r()), x = (cos(a) * q * W) / 2, z = (sin(a) * q * D) / 2, k = r();
    mark(b, [x, 0.05 + 0.03 * r(), z], [-cos(a) * 0.35, 1, -sin(a) * 0.35], [-sin(a), 0, cos(a)], 0.24, 0.1, tone(mix3(moss, [0.36, 0.28, 0.2], r() * 0.8), 0.75 + 0.4 * r()), { ao: 200, sun: 11 });
    if (k < 0.18) pebble(b, [x, 0.03, z], r, 0.14 + 0.26 * r() * r(), stone); else if (k < 0.42 && flatNoise(x, z, 1.6, b.seed % 17) > 0.45) for (let j = 0; j < 4; j++) { const h = 0.35 + 0.6 * r(), l = 0.25 * (r() - 0.5); strand(b, [[x, 0, z], [x + l * 0.3, h * 0.6, z + 0.1 * (r() - 0.5)], [x + l, h, z + l * 0.4]], { r: 0.011, tip: 0.004, colour: mix3(reed, moss, 0.85), tipColour: mix3(reed, moss, 0.45), n: 2, tipSway: 170 }); }
  }
  const pads = round(W * D * 0.5); for (let i = 0; i < pads; i++) { const a = 1 + 2.2 * r(), q = 0.35 + 0.4 * r(), x = (cos(a) * q * W) / 2, z = (sin(a) * q * D) / 2, s = 0.09 + 0.08 * r(); grain(b, [x, 0.065, z], [0.05 * (r() - 0.5), 1, 0.05 * (r() - 0.5)], [cos(a * 9), 0, sin(a * 9)], [s, s * 0.86, 0.006], tone(mix3(moss, [0.42, 0.56, 0.3], 0.6), 0.85 + 0.3 * r()), { hard: 14, sun: 13 }); if (r() < 0.22) for (let k = 0; k < 5; k++) { const e = (k / 5) * TAU; grain(b, [x + cos(e) * 0.045, 0.11, z + sin(e) * 0.045], [cos(e), 0.5, sin(e)], [cos(e), 0.9, sin(e)], [0.05, 0.026, 0.01], [0.96, 0.9, 0.9], { hard: 10 }); } }
};

/** A painter for every form of the group 'grown'. */
export const GROWN: Painters = { tree, grove, hedge, reeds, flowers, crop, rocks, crystal, thorn, fungus, fire, pool };
