/**
 * Gaussian splats in memory: a structure of arrays, how it is packed for the GPU, sorted, merged, morphed and written to files.
 *
 * Right-handed, metres, y up, the eye looks down -z: the frame glTF, three.js and .spz use. No DOM, so it runs in Node and in a worker.
 */
import { Refusal } from '../src/bytes.js';
import { LIMITS } from '../src/vocab.js';

/**
 * GAUSS is haze, smoke and cloud. CORE is a blob with an opaque middle: leaves, cloth, limbs. STROKE is a flat brush mark seen only
 * from its front. GLOW adds light and hides nothing.
 */
export const KIND = { GAUSS: 0, CORE: 1, STROKE: 2, GLOW: 3 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];   // x y z w
export interface SplatOptions {
  kind?: Kind;
  /** 0..15, how sharply it ends. A STROKE with 0 is water: it moves, and it catches the sun. Absent: 6 for CORE and STROKE, else 0. */
  hard?: number;
  obj?: number; uni?: number;
  /** 0..255, the order splats come and go in when a thing dissolves. Absent: taken from where the splat is. */
  rand?: number;
  /** 0..255: lit by itself, not by the sun. */
  glow?: number;
  /** 0..255: how far wind moves it. On a GAUSS it is drift, on a GLOW wandering and flicker. */
  sway?: number;
  /** 0..255, light from the sky that reaches it. */
  ao?: number;
  /** 0..15, light from the sun that reaches it. */
  sun?: number;
}

// ── arithmetic ──────────────────────────────────────────────────────────────────────────

/** Dice from a seed: 0 <= x < 1, or a whole 32-bit number from u32. The same on every machine. */
export interface Dice { (): number; u32(): number }
export function dice(seed: number): Dice {
  let a = seed >>> 0;
  const u32 = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  return Object.assign(() => u32() / 4294967296, { u32 });
}
export function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(z | 0, 0xcb1ab31f);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}
const spot = new Float32Array(3), spotBits = new Int32Array(spot.buffer);
/**
 * The same point, or one a hair's breadth from it, for a stroke that must never be left out. While a thing is half agreed on, the renderer leaves out a fifth of its unsettled strokes
 * and lets each of the others settle in its own time, by lots drawn from the bits of where it lies. An eye is one stroke, so by those lots many would have only one. The few marks
 * that somebody is known by are put where the lots fall well: they are always there, and they are settled from half focus on. Nothing between here and the screen may move them.
 */
export function firm(p: Vec3): Vec3 {
  for (let i = 0; i < 4096; i++) {
    const x = p[0] + (i & 7) * 1e-5, y = p[1] + (i >> 3) * 1e-5; spot[0] = x; spot[1] = y; spot[2] = p[2];
    const h = hash3(spotBits[0]!, spotBits[1]!, spotBits[2]!); if ((h & 255) <= 20 && h >>> 24 >= 77) return [x, y, p[2]];
  }
  return p;
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Smooth value noise, 0..1, one feature a unit. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), a = x - xi, b = y - yi, c = z - zi;
  const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c);
  const near = lerp(lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v);
  const far = lerp(lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v);
  return lerp(near, far, w) / 4294967296;
}
/** Noise over several sizes, 0..1. */
export function fbm3(x: number, y: number, z: number, octaves = 4): number {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < octaves; i++) { s += a * noise3(x, y, z); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s / n;
}
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => { const l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const normQ = (q: Quat): Quat => { const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
export const mulQ = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
/** Turning by an angle about an axis, right-handed. */
export function spinQ(axis: Vec3, radians: number): Quat { const a = unit(axis), s = Math.sin(radians / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(radians / 2)]; }
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];
/** Row-major. Its columns are the turned axes. */
export function matQ([x, y, z, w]: Quat): Mat3 {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}
export function quatM(m: Mat3): Quat {
  const t = m[0] + m[4] + m[8];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return normQ([(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]); }
  if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return normQ([s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]); }
  if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return normQ([(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]); }
  const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
  return normQ([(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]);
}
/** The turn that points a splat's own z out along a normal and its x along a stroke. */
export function facing(normal: Vec3, along: Vec3): Quat {
  const n = unit(normal);
  let d = dot(along, n), t: Vec3 = [along[0] - d * n[0], along[1] - d * n[1], along[2] - d * n[2]];
  if (dot(t, t) < 1e-8) { const a: Vec3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; d = dot(a, n); t = [a[0] - d * n[0], a[1] - d * n[1], a[2] - d * n[2]]; }
  t = unit(t);
  const b = cross(n, t);
  return quatM([t[0], b[0], n[0], t[1], b[1], n[1], t[2], b[2], n[2]]);
}

// ── the cloud ───────────────────────────────────────────────────────────────────────────

type Column = Float32Array | Uint8Array | Uint16Array;
const COLUMNS = { pos: 3, quat: 4, scale: 3, rgba: 4, obj: 1, rand: 1, uni: 1, glow: 1, sway: 1, ao: 1, hard: 1, sun: 1, kind: 1 } as const;
type Name = keyof typeof COLUMNS;
const NAMES = Object.keys(COLUMNS) as Name[];
const byte = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));

export class Cloud {
  n = 0;
  pos: Float32Array; quat: Float32Array;
  /** One-sigma radii, metres. */
  scale: Float32Array;
  rgba: Uint8Array;
  obj: Uint16Array; rand: Uint8Array; uni: Uint8Array; glow: Uint8Array; sway: Uint8Array; ao: Uint8Array; hard: Uint8Array; sun: Uint8Array; kind: Uint8Array;
  /** Object and universe of whatever is pushed next, unless it says otherwise. */
  readonly pen = { obj: 0, uni: 0 };
  /** Ranges written over since the cloud was made. A renderer keeps its place in this list and sends only what is new. */
  readonly edits: { readonly from: number; readonly to: number }[] = [];
  constructor(capacity = 1024) {
    const c = Math.max(1, capacity);
    this.pos = new Float32Array(c * 3); this.quat = new Float32Array(c * 4); this.scale = new Float32Array(c * 3); this.rgba = new Uint8Array(c * 4);
    this.obj = new Uint16Array(c); this.rand = new Uint8Array(c); this.uni = new Uint8Array(c); this.glow = new Uint8Array(c); this.sway = new Uint8Array(c);
    this.ao = new Uint8Array(c); this.hard = new Uint8Array(c); this.sun = new Uint8Array(c); this.kind = new Uint8Array(c);
  }
  /** Metres, unit quaternion, one-sigma radii in metres, colour 0..1, alpha 0..1. Returns where it went. */
  push(p: Vec3, q: Quat, s: Vec3, rgb: Vec3, alpha: number, o: SplatOptions = {}): number {
    if (this.n === this.obj.length) this.reserve(this.n * 2);
    const i = this.n++, a = i * 3, b = i * 4;
    this.pos[a] = p[0]; this.pos[a + 1] = p[1]; this.pos[a + 2] = p[2];
    this.quat[b] = q[0]; this.quat[b + 1] = q[1]; this.quat[b + 2] = q[2]; this.quat[b + 3] = q[3];
    this.scale[a] = s[0]; this.scale[a + 1] = s[1]; this.scale[a + 2] = s[2];
    this.rgba[b] = byte(rgb[0] * 255); this.rgba[b + 1] = byte(rgb[1] * 255); this.rgba[b + 2] = byte(rgb[2] * 255); this.rgba[b + 3] = byte(alpha * 255);
    this.obj[i] = o.obj ?? this.pen.obj; this.uni[i] = o.uni ?? this.pen.uni;
    this.rand[i] = o.rand ?? hash3(p[0] * 1024, p[1] * 1024, p[2] * 1024) & 255;
    this.glow[i] = byte(o.glow ?? 0); this.sway[i] = byte(o.sway ?? 0); this.ao[i] = byte(o.ao ?? 255);
    const kind = o.kind ?? KIND.GAUSS;
    this.kind[i] = kind; this.hard[i] = Math.min(15, byte(o.hard ?? (kind === KIND.CORE || kind === KIND.STROKE ? 6 : 0))); this.sun[i] = Math.min(15, byte(o.sun ?? 15));
    return i;
  }
  /** Room for at least this many. */
  reserve(capacity: number): void {
    if (capacity <= this.obj.length) return;
    const bigger = new Cloud(capacity);
    for (const k of NAMES) bigger[k].set(this[k].subarray(0, this.n * COLUMNS[k]) as never);
    Object.assign(this, Object.fromEntries(NAMES.map((k) => [k, bigger[k]])));
  }
  append(c: Cloud): void {
    if (this.n + c.n > this.obj.length) this.reserve(Math.max(this.n * 2, this.n + c.n));
    for (const k of NAMES) this[k].set(c[k].subarray(0, c.n * COLUMNS[k]) as never, this.n * COLUMNS[k]);
    this.n += c.n;
  }
  /** Copies one splat of another cloud over one of this. */
  private take(i: number, c: Cloud, j: number): void {
    for (const k of NAMES) { const w = COLUMNS[k], to: Column = this[k], from: Column = c[k]; for (let x = 0; x < w; x++) to[i * w + x] = from[j * w + x]!; }
  }
  /** The splats at these indices, in this order, as a new cloud. */
  gather(at: ArrayLike<number>): Cloud {
    const r = new Cloud(at.length); r.n = at.length;
    for (let i = 0; i < at.length; i++) r.take(i, this, at[i]!);
    return r;
  }
  /** Say that a range was written over directly, so it reaches the screen. */
  touch(from = 0, to = this.n): void { if (to > from) this.edits.push({ from, to }); }
  /** Takes out every splat of these objects and puts `by` in the places they leave. Slots left over go dark and are used next time. */
  replace(gone: ReadonlySet<number>, by: Cloud): void {
    let j = 0, first = -1, last = -1;
    for (let i = 0; i < this.n; i++) {
      if (!gone.has(this.obj[i]!)) continue;
      if (j < by.n) this.take(i, by, j++); else { this.rgba[i * 4 + 3] = 0; this.scale.fill(1e-4, i * 3, i * 3 + 3); }
      if (first < 0) first = i;
      last = i;
    }
    if (first >= 0) this.touch(first, last + 1);
    if (j < by.n) { const rest = new Uint32Array(by.n - j); for (let i = 0; i < rest.length; i++) rest[i] = j + i; this.append(by.gather(rest)); }
  }
}

// ── the GPU's copy ──────────────────────────────────────────────────────────────────────

/** Natural logs of the smallest and largest radius a packed splat can have. */
export const LN_MIN = -9, LN_MAX = 5;
/** Texels across. Two to a splat, and 2048 is safe on every WebGL2 device. */
export const TEXELS = 2048;
export const WORDS = 8;

/** Smallest three: two bits say which part is largest, ten bits each for the others. */
export function packQ(x: number, y: number, z: number, w: number): number {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z), aw = Math.abs(w);
  const m = ax >= ay && ax >= az && ax >= aw ? 0 : ay >= az && ay >= aw ? 1 : az >= aw ? 2 : 3;
  const s = (m === 0 ? x : m === 1 ? y : m === 2 ? z : w) < 0 ? -Math.SQRT1_2 : Math.SQRT1_2;
  const b = (v: number): number => { const k = Math.round((v * s + 0.5) * 1023); return k < 0 ? 0 : k > 1023 ? 1023 : k; };
  const p = m === 0 ? y : x, q = m <= 1 ? z : y, r = m === 3 ? z : w;
  return ((m << 30) | (b(p) << 20) | (b(q) << 10) | b(r)) >>> 0;
}
export function unpackQ(v: number): Quat {
  const m = v >>> 30, c = [v >>> 20, v >>> 10, v].map((k) => ((k & 1023) / 1023 - 0.5) * Math.SQRT2);
  c.splice(m, 0, Math.sqrt(Math.max(0, 1 - c.reduce((s, k) => s + k * k, 0))));
  return [c[0]!, c[1]!, c[2]!, c[3]!];
}
const logRadius = (s: number): number => { const k = Math.round(((Math.log(s > 1e-9 ? s : 1e-9) - LN_MIN) / (LN_MAX - LN_MIN)) * 1023); return k < 0 ? 0 : k > 1023 ? 1023 : k; };
/**
 * 32 bytes a splat, written into `out` from word `from * 8`.
 * [x y z f32 | obj16 rand8 uni8] [rgba8 | quaternion 2+10+10+10 | kind2 ln(sz)10 ln(sy)10 ln(sx)10 | glow8 sway8 ao8 hard4 sun4]
 */
export function pack(c: Cloud, out: Uint32Array, from = 0, to = c.n): void {
  const f = new Float32Array(out.buffer, out.byteOffset, out.length);
  for (let i = from; i < to; i++) {
    const o = i * WORDS, a = i * 4, b = i * 3;
    f[o] = c.pos[b]!; f[o + 1] = c.pos[b + 1]!; f[o + 2] = c.pos[b + 2]!;
    out[o + 3] = c.obj[i]! | (c.rand[i]! << 16) | (c.uni[i]! << 24);
    out[o + 4] = c.rgba[a]! | (c.rgba[a + 1]! << 8) | (c.rgba[a + 2]! << 16) | (c.rgba[a + 3]! << 24);
    out[o + 5] = packQ(c.quat[a]!, c.quat[a + 1]!, c.quat[a + 2]!, c.quat[a + 3]!);
    out[o + 6] = (c.kind[i]! << 30) | (logRadius(c.scale[b + 2]!) << 20) | (logRadius(c.scale[b + 1]!) << 10) | logRadius(c.scale[b]!);
    out[o + 7] = c.glow[i]! | (c.sway[i]! << 8) | (c.ao[i]! << 16) | ((c.hard[i]! & 15) << 24) | ((c.sun[i]! & 15) << 28);
  }
}
export function packed(c: Cloud): Uint32Array { const w = new Uint32Array(c.n * WORDS); pack(c, w); return w; }

// ── order ───────────────────────────────────────────────────────────────────────────────

/** What a sort is given. `xf`: twelve numbers an object, a row-major 3x4. `hide`: 1 for objects not drawn. `gone`: 1 for universes not drawn. */
export interface SortInput { readonly pos: Float32Array; readonly obj: Uint16Array; readonly uni: Uint8Array; readonly n: number; readonly xf: Float32Array; readonly hide: Uint8Array; readonly gone: Uint8Array; /** For each object, how many metres nearer than it is it is put in order. */ readonly fore: Float32Array; readonly x: number; readonly y: number; readonly z: number }
/** Indices of what is drawn, farthest first. The array is reused by the next call. */
export type Sorter = (s: SortInput) => Uint32Array;
/**
 * Counting sort by distance from the eye, so turning the head never changes the order. The key is the bits of a float: they rise with
 * its value and evenly with its logarithm, which gives the same relative precision near and far.
 * The renderer sends the text of this function to a worker, so it may name nothing outside itself.
 */
export function makeSorter(): Sorter {
  const count = new Uint32Array(65536), ends = new Float32Array(2), endBits = new Int32Array(ends.buffer);
  let far = new Float32Array(0), bits = new Int32Array(far.buffer), which = new Uint32Array(0), order = new Uint32Array(0);
  return ({ pos, obj, uni, n, xf, hide, gone, fore, x, y, z }) => {
    if (far.length < n) { far = new Float32Array(n * 2); bits = new Int32Array(far.buffer); which = new Uint32Array(n * 2); order = new Uint32Array(n * 2); }
    count.fill(0);
    let m = 0, max = 0;
    const near = 0.0025;
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const k = obj[i]!;
      if (hide[k] === 1 || gone[uni[i]! & 15] === 1) continue;
      const o = k * 12, X = pos[j]!, Y = pos[j + 1]!, Z = pos[j + 2]!;
      const dx = xf[o]! * X + xf[o + 1]! * Y + xf[o + 2]! * Z + xf[o + 3]! - x, dy = xf[o + 4]! * X + xf[o + 5]! * Y + xf[o + 6]! * Z + xf[o + 7]! - y, dz = xf[o + 8]! * X + xf[o + 9]! * Y + xf[o + 10]! * Z + xf[o + 11]! - z;
      let d = dx * dx + dy * dy + dz * dz + near; const f = fore[k]!;
      if (f > 0) { const l = Math.sqrt(d); d = l > 2 * f ? (l - f) * (l - f) : d * 0.25; }
      if (d > max) max = d;
      far[m] = d; which[m++] = i;
    }
    ends[0] = max; ends[1] = near;
    const top = endBits[0]!, k = 65535 / Math.max(1, top - endBits[1]!);
    for (let i = 0; i < m; i++) { const q = ((top - bits[i]!) * k) | 0, c = q < 0 ? 0 : q; bits[i] = c; count[c]!++; }
    for (let i = 0, s = 0; i < 65536; i++) { const c = count[i]!; count[i] = s; s += c; }
    for (let i = 0; i < m; i++) order[count[bits[i]!]!++] = which[i]!;
    return order.subarray(0, m);
  };
}

// ── merging splats ──────────────────────────────────────────────────────────────────────

/** Turn and radii of a symmetric 3x3 [xx xy xz yy yz zz], widest first, so the thin axis is z. Jacobi's method. */
function principal(c: readonly number[]): { q: Quat; s: Vec3 } {
  const A = [c[0]!, c[1]!, c[2]!, c[1]!, c[3]!, c[4]!, c[2]!, c[4]!, c[5]!], V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let turn = 0; turn < 24; turn++) {
    const a = Math.abs(A[1]!), b = Math.abs(A[2]!), d = Math.abs(A[5]!), p = d > a && d > b ? 1 : 0, q = a >= b && a >= d ? 1 : 2, m = A[p * 3 + q]!;
    if (Math.abs(m) < 1e-14 * (Math.abs(A[0]!) + Math.abs(A[4]!) + Math.abs(A[8]!))) break;
    const h = (A[q * 4]! - A[p * 4]!) / (2 * m), t = (h >= 0 ? 1 : -1) / (Math.abs(h) + Math.sqrt(h * h + 1)), k = 1 / Math.sqrt(t * t + 1), s = t * k;
    for (const M of [A, V]) for (let r = 0; r < 3; r++) { const u = M[r * 3 + p]!, v = M[r * 3 + q]!; M[r * 3 + p] = k * u - s * v; M[r * 3 + q] = s * u + k * v; }
    for (let r = 0; r < 3; r++) { const u = A[p * 3 + r]!, v = A[q * 3 + r]!; A[p * 3 + r] = k * u - s * v; A[q * 3 + r] = s * u + k * v; }
  }
  const e = [0, 1, 2].sort((i, j) => A[j * 4]! - A[i * 4]!), axis = (i: number): Vec3 => [V[e[i]!]!, V[3 + e[i]!]!, V[6 + e[i]!]!], r = (i: number): number => Math.sqrt(Math.max(1e-12, A[e[i]! * 4]!));
  const x = axis(0), y = axis(1), z = cross(x, y);
  return { q: quatM([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]), s: [r(0), r(1), r(2)] };
}
/** One splat with the mean, spread, colour and total paint of many. */
function mergeInto(out: Cloud, c: Cloud, at: readonly number[]): void {
  let W = 0, best = at[0]!, most = -1, glow = 0, ao = 0, sway = 0, hard = 0, sun = 0;
  const mu = [0, 0, 0], rgb = [0, 0, 0], C = [0, 0, 0, 0, 0, 0], up = [0, 0, 0];
  const parts = at.map((i) => {
    const s: Vec3 = [c.scale[i * 3]!, c.scale[i * 3 + 1]!, c.scale[i * 3 + 2]!], area = s[0] * s[1] * s[2] / Math.min(...s), w = (c.rgba[i * 4 + 3]! / 255) * area + 1e-12;
    const m = matQ([c.quat[i * 4]!, c.quat[i * 4 + 1]!, c.quat[i * 4 + 2]!, c.quat[i * 4 + 3]!]);
    W += w; if (w > most) { most = w; best = i; }
    for (let k = 0; k < 3; k++) { mu[k]! += w * c.pos[i * 3 + k]!; rgb[k]! += (w * c.rgba[i * 4 + k]!) / 255; up[k]! += w * m[k * 3 + 2]!; }
    glow += w * c.glow[i]!; ao += w * c.ao[i]!; sway += w * c.sway[i]!; hard += w * c.hard[i]!; sun += w * c.sun[i]!;
    return { i, w, s, m };
  });
  for (let k = 0; k < 3; k++) { mu[k]! /= W; rgb[k]! /= W; }
  for (const { i, w, s, m } of parts) {
    const d = [c.pos[i * 3]! - mu[0]!, c.pos[i * 3 + 1]! - mu[1]!, c.pos[i * 3 + 2]! - mu[2]!];
    let j = 0;
    for (let a = 0; a < 3; a++) for (let b = a; b < 3; b++, j++) {
      let v = d[a]! * d[b]!;
      for (let k = 0; k < 3; k++) v += m[a * 3 + k]! * m[b * 3 + k]! * s[k]! * s[k]!;
      C[j]! += (w / W) * v;
    }
  }
  const r = principal(C), m = matQ(r.q), out2 = m[2] * up[0]! + m[5] * up[1]! + m[8] * up[2]! < 0 ? mulQ(r.q, [1, 0, 0, 0]) : r.q;
  out.push([mu[0]!, mu[1]!, mu[2]!], out2, r.s, [rgb[0]!, rgb[1]!, rgb[2]!], Math.min(1, W / (r.s[0] * r.s[1])),
    { obj: c.obj[best]!, uni: c.uni[best]!, rand: c.rand[best]!, kind: c.kind[best]! as Kind, glow: glow / W, ao: ao / W, sway: sway / W, hard: hard / W, sun: sun / W });
}
/**
 * Which cell each splat falls in, numbered as they are first met; -1 for one that cannot be seen. A splat of another object, universe or kind is in another cell.
 * An open table of whole numbers, since a capture has a million splats and a name for every cell would cost more than the merging.
 */
function cellsOf(c: Cloud, cell: number): { readonly of: Int32Array; readonly n: number } {
  let size = 1024; while (size < c.n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), first = new Uint32Array(c.n), of = new Int32Array(c.n).fill(-1), at = (i: number, k: number): number => Math.floor(c.pos[i * 3 + k]! / cell), sort = (i: number): number => c.kind[i]! * 2 + (c.hard[i] === 0 ? 1 : 0);
  let n = 0;
  for (let i = 0; i < c.n; i++) {
    if (c.rgba[i * 4 + 3] === 0) continue;
    const x = at(i, 0), y = at(i, 1), z = at(i, 2), k = sort(i);
    for (let slot = (hash3(x, y, z) ^ Math.imul(c.obj[i]! * 1024 + c.uni[i]! * 8 + k, 0x9e3779b1)) & (size - 1); ; slot = (slot + 1) & (size - 1)) {
      const m = table[slot]!;
      if (m < 0) { table[slot] = n; first[n] = i; of[i] = n++; break; }
      const j = first[m]!;
      if (at(j, 0) === x && at(j, 1) === y && at(j, 2) === z && c.obj[j] === c.obj[i] && c.uni[j] === c.uni[i] && sort(j) === k) { of[i] = m; break; }
    }
  }
  return { of, n };
}
/** The same scene with fewer splats: everything in a cell becomes one. Never merges across objects, universes or kinds. */
export function coarser(c: Cloud, cell: number): Cloud {
  const { of, n } = cellsOf(c, cell), from = new Uint32Array(n + 1), at = new Uint32Array(c.n), out = new Cloud(n);
  for (const m of of) if (m >= 0) from[m + 1]!++;
  for (let m = 0; m < n; m++) from[m + 1]! += from[m]!;
  const next = from.slice(0, n);
  for (let i = 0; i < c.n; i++) { const m = of[i]!; if (m >= 0) at[next[m]!++] = i; }
  for (let m = 0; m < n; m++) mergeInto(out, c, Array.from(at.subarray(from[m]!, from[m + 1]!)));
  return out;
}
/** At most so many splats, and as near to that as whole cells allow. What is there already is left as it is when it will do. */
export function thinned(c: Cloud, most: number): Cloud {
  const seen = live(c);
  if (seen.n <= most) return seen;
  const { lo, hi } = boundsOf(seen), wide = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6);
  let fine = wide / 8192, coarse = wide;
  // Cells of several objects never merge, so there may be more things than the splats allowed. Then it is as thin as it can be.
  for (let k = 0; k < 8 && cellsOf(seen, coarse).n > most; k++) coarse *= 2;
  for (let k = 0; k < 14 && coarse / fine > 1.01; k++) { const mid = Math.sqrt(fine * coarse), n = cellsOf(seen, mid).n; if (n > most) fine = mid; else { coarse = mid; if (n > most * 0.97) break; } }
  return coarser(seen, coarse);
}

// ── turning one cloud into another ──────────────────────────────────────────────────────

/** Pairs every splat of a with one of b by cutting both at the same quantile of their longest axis: near enough to least travel, and fast. */
function pair(A: Cloud, B: Cloud, ia: Uint32Array, ib: Uint32Array, out: (readonly [number, number])[]): void {
  if (ia.length <= 1 || ib.length <= 1) { for (const i of ia) out.push([i, ib[0]!]); if (ia.length === 1) for (const j of ib.subarray(1)) out.push([ia[0]!, j]); return; }
  let axis = 0, widest = -1;
  for (let k = 0; k < 3; k++) {
    let lo = Infinity, hi = -Infinity;
    for (const i of ia) { const v = A.pos[i * 3 + k]!; if (v < lo) lo = v; if (v > hi) hi = v; }
    for (const i of ib) { const v = B.pos[i * 3 + k]!; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo > widest) { widest = hi - lo; axis = k; }
  }
  ia.sort((i, j) => A.pos[i * 3 + axis]! - A.pos[j * 3 + axis]! || i - j); ib.sort((i, j) => B.pos[i * 3 + axis]! - B.pos[j * 3 + axis]! || i - j);
  const m = ia.length >> 1, n = ib.length >> 1;
  pair(A, B, ia.subarray(0, m), ib.subarray(0, n), out); pair(A, B, ia.subarray(m), ib.subarray(n), out);
}
/** Which splat becomes which, object by object, so a tower becomes a tower. -1: it has no partner and grows or shrinks where it is. */
export function morphPlan(A: Cloud, B: Cloud): (readonly [number, number])[] {
  const group = (c: Cloud): Map<number, number[]> => { const m = new Map<number, number[]>(); for (let i = 0; i < c.n; i++) { const k = c.obj[i]!, a = m.get(k); if (a) a.push(i); else m.set(k, [i]); } return m; };
  const a = group(A), b = group(B), out: (readonly [number, number])[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k), y = b.get(k);
    if (x && y) pair(A, B, Uint32Array.from(x), Uint32Array.from(y), out);
    else if (x) for (const i of x) out.push([i, -1]);
    else for (const j of y ?? []) out.push([-1, j]);
  }
  return out;
}
/** The cloud a part of the way along a plan, 0..1. */
export function morphAt(A: Cloud, B: Cloud, plan: readonly (readonly [number, number])[], t: number): Cloud {
  const out = new Cloud(plan.length);
  const optionsOf = (c: Cloud, i: number): SplatOptions => ({ kind: c.kind[i]! as Kind, hard: c.hard[i]!, obj: c.obj[i]!, uni: c.uni[i]!, rand: c.rand[i]!, glow: c.glow[i]!, sway: c.sway[i]!, ao: c.ao[i]!, sun: c.sun[i]! });
  for (const [i, j] of plan) {
    const a = i < 0 ? j : i, b = j < 0 ? i : j, P = i < 0 ? B : A, Q = j < 0 ? A : B, w = i < 0 ? t : j < 0 ? 1 - t : 1;
    if (w < 0.01) continue;
    const s = P.quat[a * 4]! * Q.quat[b * 4]! + P.quat[a * 4 + 1]! * Q.quat[b * 4 + 1]! + P.quat[a * 4 + 2]! * Q.quat[b * 4 + 2]! + P.quat[a * 4 + 3]! * Q.quat[b * 4 + 3]! < 0 ? -1 : 1;
    const v = (x: Float32Array | Uint8Array, y: Float32Array | Uint8Array, stride: number, k: number, sign = 1): number => lerp(x[a * stride + k]!, sign * y[b * stride + k]!, t);
    const r = (k: number): number => Math.pow(P.scale[a * 3 + k]!, 1 - t) * Math.pow(Q.scale[b * 3 + k]!, t) * w;
    out.push([v(P.pos, Q.pos, 3, 0), v(P.pos, Q.pos, 3, 1), v(P.pos, Q.pos, 3, 2)], normQ([v(P.quat, Q.quat, 4, 0, s), v(P.quat, Q.quat, 4, 1, s), v(P.quat, Q.quat, 4, 2, s), v(P.quat, Q.quat, 4, 3, s)]),
      [r(0), r(1), r(2)], [v(P.rgba, Q.rgba, 4, 0) / 255, v(P.rgba, Q.rgba, 4, 1) / 255, v(P.rgba, Q.rgba, 4, 2) / 255], (v(P.rgba, Q.rgba, 4, 3) / 255) * w,
      P.rand[a]! / 256 < t ? optionsOf(Q, b) : optionsOf(P, a));
  }
  return out;
}

// ── chunks ──────────────────────────────────────────────────────────────────────────────

/** A run of splats of one object in one universe: the unit of storing, sending and comparing. */
export interface Chunk { readonly obj: number; readonly uni: number; readonly start: number; readonly count: number; readonly lo: Vec3; readonly hi: Vec3 }
/** Puts a cloud in an order that depends only on what is in it, and cuts it into runs of at most `size`. */
export function chunk(c: Cloud, size = 256, reach = 128): { readonly cloud: Cloud; readonly chunks: readonly Chunk[] } {
  const spread = (v: number): number => { v &= 1023; v = (v | (v << 16)) & 0x30000ff; v = (v | (v << 8)) & 0x300f00f; v = (v | (v << 4)) & 0x30c30c3; return (v | (v << 2)) & 0x9249249; };
  const key = new Uint32Array(c.n), order = new Uint32Array(c.n), w = packed(c);
  for (let i = 0; i < c.n; i++) {
    const q = (k: number): number => Math.max(0, Math.min(1023, Math.floor(((c.pos[i * 3 + k]! + reach) / (2 * reach)) * 1024)));
    key[i] = spread(q(0)) | (spread(q(1)) << 1) | (spread(q(2)) << 2); order[i] = i;
  }
  // The last ties are broken by the records themselves, not by where they stood, so two people who painted in different orders agree.
  const record = (a: number, b: number): number => { for (let k = 0; k < WORDS; k++) { const d = w[a * WORDS + k]! - w[b * WORDS + k]!; if (d) return d; } return 0; };
  order.sort((a, b) => c.uni[a]! - c.uni[b]! || c.obj[a]! - c.obj[b]! || key[a]! - key[b]! || record(a, b) || a - b);
  const cloud = c.gather(order), chunks: Chunk[] = [];
  for (let s = 0; s < cloud.n;) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let e = s;
    for (; e < cloud.n && e - s < size && cloud.obj[e] === cloud.obj[s] && cloud.uni[e] === cloud.uni[s]; e++) {
      const r = 3 * Math.max(cloud.scale[e * 3]!, cloud.scale[e * 3 + 1]!, cloud.scale[e * 3 + 2]!);
      for (let k = 0; k < 3; k++) { const v = cloud.pos[e * 3 + k]!; lo[k] = Math.min(lo[k]!, v - r); hi[k] = Math.max(hi[k]!, v + r); }
    }
    chunks.push({ obj: cloud.obj[s]!, uni: cloud.uni[s]!, start: s, count: e - s, lo: [lo[0]!, lo[1]!, lo[2]!], hi: [hi[0]!, hi[1]!, hi[2]!] });
    s = e;
  }
  return { cloud, chunks };
}
/** sha256 of a chunk's packed records, with the universe left out: the same thing in two universes has one name. */
export async function chunkId(words: Uint32Array, c: Chunk): Promise<string> {
  const w = words.slice(c.start * WORDS, (c.start + c.count) * WORDS);
  for (let i = 3; i < w.length; i += WORDS) w[i]! &= 0x00ffffff;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', w))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ── files ───────────────────────────────────────────────────────────────────────────────

/** Degree-0 spherical harmonic: the factor between a stored coefficient and a colour. */
const SH = 0.28209479177387814;
const refuse = (reason: string, says: string, next: string): never => { throw new Refusal(reason, says, next); };
const live = (c: Cloud): Cloud => { const at: number[] = []; for (let i = 0; i < c.n; i++) if (c.rgba[i * 4 + 3] !== 0) at.push(i); return at.length === c.n ? c : c.gather(at); };
const quatAt = (c: Cloud, i: number): Quat => normQ([c.quat[i * 4]!, c.quat[i * 4 + 1]!, c.quat[i * 4 + 2]!, c.quat[i * 4 + 3]!]);

/**
 * What stands square to a low sun, or close by a lamp, is lit so strongly that its folds would all go one bright colour. The strongest of that light is held
 * back, and goes paler and not only brighter. The renderer's shader has the same in its own words. `high`: how high the sun is, 0..1. `near`: what lamps give.
 */
export function reined(l: Vec3, high: number, near: number): Vec3 {
  const strong = Math.max(...l), t = Math.min(1, Math.max(0, (high - 0.2) / 0.3)), rein = Math.max(1 - t * t * (3 - 2 * t), Math.min(1, 2 * near)); if (strong <= 0.75 || rein <= 0) return l;
  const each = l.map((v) => (v < 0.75 ? v : 1.17 - 0.42 * Math.exp((0.75 - v) / 0.42))), most = Math.max(...each) / strong;
  return l.map((v, k) => lerp(v, (each[k]! + v * most) / 2, rein)) as unknown as Vec3;
}
/** Other viewers have no sun: this gives a copy with the light painted in, for files that leave. */
export function litCopy(c: Cloud, light: { readonly sun: Vec3; readonly sunColour: Vec3; readonly sky: Vec3; readonly ground: Vec3; readonly lamps?: readonly { readonly at: Vec3; readonly radius: number; readonly colour: Vec3 }[] }): Cloud {
  const at = new Uint32Array(c.n), near = [0, 0, 0]; for (let i = 0; i < c.n; i++) at[i] = i;
  const out = c.gather(at), sun = unit(light.sun);
  for (let i = 0; i < c.n; i++) {
    const m = matQ(quatAt(c, i)), n: Vec3 = [m[2], m[5], m[8]], d = dot(n, sun), s = (c.kind[i] === KIND.STROKE ? Math.max(0, d) : Math.max(0, d * 0.6 + 0.4)) * (c.sun[i]! / 15), g = c.glow[i]! / 255;
    near.fill(0);
    for (const l of light.lamps ?? []) {
      const e: Vec3 = [l.at[0] - c.pos[i * 3]!, l.at[1] - c.pos[i * 3 + 1]!, l.at[2] - c.pos[i * 3 + 2]!], q = dot(e, e) / (l.radius * l.radius); if (q >= 1) continue;
      const w = ((1 - q) * (1 - q) / (1 + 6 * q)) * (0.55 + 0.45 * dot(n, unit(e))) * (0.4 + 0.6 * (c.ao[i]! / 255)); for (let k = 0; k < 3; k++) near[k]! += l.colour[k]! * w;
    }
    const all = reined([0, 1, 2].map((k) => lerp(light.ground[k]!, light.sky[k]!, n[1] * 0.5 + 0.5) * (c.ao[i]! / 255) + light.sunColour[k]! * s + near[k]!) as unknown as Vec3, sun[1], Math.max(near[0]!, near[1]!));
    for (let k = 0; k < 3; k++) out.rgba[i * 4 + k] = byte(c.rgba[i * 4 + k]! * lerp(all[k as 0 | 1 | 2], 1.35, g));
  }
  return out;
}
/** Half a turn about x, in place: between this engine's frame and the y-down frame most captured .ply files use. */
export function flip(c: Cloud): Cloud {
  for (let i = 0; i < c.n; i++) {
    c.pos[i * 3 + 1]! *= -1; c.pos[i * 3 + 2]! *= -1;
    const [x, y, z, w] = quatAt(c, i); c.quat.set([w, -z, y, -x], i * 4);
  }
  c.touch();
  return c;
}

/**
 * A copy in plain Gaussians, which is all that other viewers know: a mark with an opaque heart is widened until it covers what it covered here, and light, which
 * only adds, is laid on thinner. The number of whoever a splat belongs to stays with it.
 */
export function plainCopy(c: Cloud): Cloud {
  const at = new Uint32Array(c.n); for (let i = 0; i < c.n; i++) at[i] = i;
  const out = c.gather(at);
  for (let i = 0; i < c.n; i++) {
    const x = (c.hard[i]! / 15) * 0.75, wider = Math.sqrt(4 * (x * x + ((1 - x) * (1 - x)) / 4 + 0.886 * x * (1 - x)));
    for (let k = 0; k < 3; k++) out.scale[i * 3 + k]! *= k === 2 && c.kind[i] === KIND.STROKE ? 1 : wider;
    if (c.kind[i] === KIND.GLOW) out.rgba[i * 4 + 3] = byte(c.rgba[i * 4 + 3]! * 0.6);
    out.kind[i] = KIND.GAUSS; out.hard[i] = 0;
  }
  return out;
}

/** What a reader will take on, whoever the file comes from: more is refused before any room is made for it. The page's own user may bring this much; a scan from somebody else may hold LIMITS.scanSplats. */
export const MOST_SPLATS = 2_500_000;
const tooMany = (n: number, most: number): void => { if (n > most) refuse('too-large', `This file says it holds ${String(n)} splats, and ${most} is the most that can be read here.`, 'Thin it first with the tool it was made in.'); };

/** antimatter15's .splat: 32 bytes a splat, no header. */
export function writeSplat(cloud: Cloud): Uint8Array {
  const c = live(cloud), u = new Uint8Array(c.n * 32), v = new DataView(u.buffer);
  for (let i = 0; i < c.n; i++) {
    const o = i * 32, q = quatAt(c, i);
    for (let k = 0; k < 3; k++) { v.setFloat32(o + k * 4, c.pos[i * 3 + k]!, true); v.setFloat32(o + 12 + k * 4, c.scale[i * 3 + k]!, true); }
    for (let k = 0; k < 4; k++) { u[o + 24 + k] = c.rgba[i * 4 + k]!; u[o + 28 + k] = byte(q[(k + 3) % 4]! * 128 + 128); }
  }
  return u;
}
export function readSplat(b: Uint8Array, most = MOST_SPLATS): Cloud {
  const n = b.length / 32, v = new DataView(b.buffer, b.byteOffset, b.length), f = (o: number): number => v.getFloat32(o, true), q = (o: number): number => (v.getUint8(o) - 128) / 128;
  if (n === 0 || !Number.isInteger(n)) refuse('format', 'This is not a .splat file: its length is not a multiple of 32 bytes.', 'Check that the whole file arrived, or give a .ply or .spz.');
  tooMany(n, most);
  // It has no mark of its own to know it by, so it is known by making sense.
  let sane = 0; const look = Math.min(n, 512);
  for (let k = 0; k < look; k++) { const o = Math.floor((k * n) / look) * 32; if ([0, 4, 8].every((x) => Math.abs(f(o + x)) < 1e6) && [12, 16, 20].every((x) => f(o + x) >= 0 && f(o + x) < 1e5)) sane++; }
  if (sane < look / 2) refuse('format', 'This is not a file of splats that this page knows.', 'Give a binary .ply of Gaussians, a .splat or an .spz.');
  const c = new Cloud(n);
  for (let i = 0, o = 0; i < n; i++, o += 32) c.push([f(o), f(o + 4), f(o + 8)], normQ([q(o + 29), q(o + 30), q(o + 31), q(o + 28)]), [f(o + 12), f(o + 16), f(o + 20)], [b[o + 24]! / 255, b[o + 25]! / 255, b[o + 26]! / 255], b[o + 27]! / 255);
  return c;
}

/** The .ply the original 3DGS code writes. `tags` adds one more property that names object, universe and kind; most tools drop it. */
export function writePly(cloud: Cloud, tags = true): Uint8Array {
  const c = live(cloud), names = 'x y z nx ny nz f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ');
  const head = new TextEncoder().encode(['ply', 'format binary_little_endian 1.0', 'element vertex ' + c.n, ...names.map((p) => 'property float ' + p), ...(tags ? ['property uint object_id'] : []), 'end_header', ''].join('\n'));
  const step = names.length * 4 + (tags ? 4 : 0), out = new Uint8Array(head.length + c.n * step), v = new DataView(out.buffer);
  out.set(head);
  for (let i = 0; i < c.n; i++) {
    const a = Math.max(1 / 510, Math.min(1 - 1 / 510, c.rgba[i * 4 + 3]! / 255)), q = quatAt(c, i), rgb = (k: number): number => (c.rgba[i * 4 + k]! / 255 - 0.5) / SH, s = (k: number): number => Math.log(Math.max(1e-9, c.scale[i * 3 + k]!));
    let o = head.length + i * step;
    for (const x of [c.pos[i * 3]!, c.pos[i * 3 + 1]!, c.pos[i * 3 + 2]!, 0, 0, 0, rgb(0), rgb(1), rgb(2), Math.log(a / (1 - a)), s(0), s(1), s(2), q[3], q[0], q[1], q[2]]) { v.setFloat32(o, x, true); o += 4; }
    if (tags) v.setUint32(o, c.obj[i]! | (c.uni[i]! << 16) | (c.kind[i]! << 24), true);
  }
  return out;
}
const PLY_TYPES: Readonly<Record<string, readonly [number, (v: DataView, o: number) => number]>> = (() => {
  const i1 = [1, (v: DataView, o: number) => v.getInt8(o)] as const, u1 = [1, (v: DataView, o: number) => v.getUint8(o)] as const, i2 = [2, (v: DataView, o: number) => v.getInt16(o, true)] as const, u2 = [2, (v: DataView, o: number) => v.getUint16(o, true)] as const;
  const i4 = [4, (v: DataView, o: number) => v.getInt32(o, true)] as const, u4 = [4, (v: DataView, o: number) => v.getUint32(o, true)] as const, f4 = [4, (v: DataView, o: number) => v.getFloat32(o, true)] as const, f8 = [8, (v: DataView, o: number) => v.getFloat64(o, true)] as const;
  return { char: i1, int8: i1, uchar: u1, uint8: u1, short: i2, int16: i2, ushort: u2, uint16: u2, int: i4, int32: i4, uint: u4, uint32: u4, float: f4, float32: f4, double: f8, float64: f8 };
})();
interface Element { readonly name: string; readonly n: number; step: number; from: number; readonly props: Map<string, { readonly off: number; readonly read: (v: DataView, o: number) => number }> }
/**
 * Reads by property name, so any tool's order will do. Light that depends on where you stand is dropped. Also takes the packed kind PlayCanvas and SuperSplat
 * write, where each 256 splats share a box they are measured in.
 */
export function readPly(b: Uint8Array, most = MOST_SPLATS): Cloud {
  const text = new TextDecoder('latin1').decode(b.subarray(0, 65536)), end = text.search(/(?:^|\n)end_header[ \t]*\r?\n/);
  if (!/^ply\s/.test(text) || end < 0) refuse('format', 'This is not a .ply file.', 'Give a binary .ply of Gaussians, a .splat or an .spz.');
  if (!/\nformat\s+binary_little_endian\s/.test(text)) refuse('format', 'This .ply is written as text or big-endian.', 'Save it again as binary little-endian.');
  const v = new DataView(b.buffer, b.byteOffset, b.length), elements: Element[] = [], head = text.slice(0, end).split(/\r?\n/);
  let from = text.indexOf('\n', text.indexOf('end_header', end)) + 1;
  if (head.length > 1000) refuse('format', 'The beginning of this .ply is far too long.', 'Save it again as Gaussians only.');
  for (const line of head) {
    const t = line.trim().split(/\s+/), now = elements[elements.length - 1];
    if (t[0] === 'element') { if (!/^\d{1,12}$/.test(t[2] ?? '')) refuse('format', 'This .ply does not say how many of something it has.', 'Save it again, or fetch the file again.'); elements.push({ name: t[1] ?? '', n: Number(t[2]), step: 0, from: 0, props: new Map() }); }
    if (t[0] !== 'property' || !now) continue;
    const type = Object.hasOwn(PLY_TYPES, t[1] ?? '') ? PLY_TYPES[t[1] ?? ''] : undefined;
    // What comes after the points may be anything: it is not read.
    if (!type) { if (elements.some((e) => e.name === 'vertex') && now.name !== 'vertex') { now.step = NaN; continue; } return refuse('format', `This .ply has a property this reader does not know: ${line.trim().slice(0, 80)}.`, 'Save it again as Gaussians only, with plain numbers for each.'); }
    now.props.set(t[2] ?? '', { off: now.step, read: type[1] }); now.step += type[0];
  }
  for (const e of elements) { e.from = from; from += e.n * e.step; }
  const points = elements.find((e) => e.name === 'vertex'), chunks = elements.find((e) => e.name === 'chunk');
  if (!points || points.n === 0 || !points.props.size) return refuse('format', 'This .ply has no points in it.', 'Give a .ply of Gaussians.');
  tooMany(points.n, most);
  if (points.from + points.n * points.step > b.length) refuse('format', 'This .ply ends before its last point.', 'Fetch the file again.');
  const n = points.n, reader = (e: Element, name: string, otherwise: number): ((i: number) => number) => { const p = e.props.get(name); return p ? (i) => p.read(v, e.from + i * e.step + p.off) : () => otherwise; };
  if (points.props.has('packed_position')) {
    if (!chunks || chunks.n < Math.ceil(n / 256) || chunks.from + chunks.n * chunks.step > b.length || !['min_x', 'max_x', 'min_scale_x', 'max_scale_x'].every((p) => chunks.props.has(p))) return refuse('format', 'This packed .ply is damaged.', 'Export it again, uncompressed if you can.');
    const c = new Cloud(n), at = ['position', 'rotation', 'scale', 'color'].map((x) => reader(points, 'packed_' + x, 0)) as [(i: number) => number, (i: number) => number, (i: number) => number, (i: number) => number];
    const range = (name: string, otherwise: readonly [number, number]): ((k: 0 | 1 | 2, i: number, t: number) => number) => { const colour = name === 'rgb', axes = colour ? 'rgb' : 'xyz', before = colour ? '' : name, lo = [...axes].map((x) => reader(chunks, `min_${before}${x}`, otherwise[0])), hi = [...axes].map((x) => reader(chunks, `max_${before}${x}`, otherwise[1])); return (k, i, t) => lerp(lo[k]!(i >> 8), hi[k]!(i >> 8), t); };
    const place = range('', [0, 0]), size = range('scale_', [0, 0]), tone = range('rgb', [0, 1]), wide = (w: number, k: 0 | 1 | 2): number => (k === 0 ? (w >>> 21) / 2047 : k === 1 ? ((w >>> 11) & 1023) / 1023 : (w & 2047) / 2047);
    for (let i = 0; i < n; i++) {
      const p = at[0](i), s = at[2](i), t = at[3](i), r = unpackQ(at[1](i));
      c.push([place(0, i, wide(p, 0)), place(1, i, wide(p, 1)), place(2, i, wide(p, 2))], normQ([r[1], r[2], r[3], r[0]]), [Math.exp(size(0, i, wide(s, 0))), Math.exp(size(1, i, wide(s, 1))), Math.exp(size(2, i, wide(s, 2)))], [tone(0, i, (t >>> 24) / 255), tone(1, i, ((t >>> 16) & 255) / 255), tone(2, i, ((t >>> 8) & 255) / 255)], (t & 255) / 255);
    }
    return c;
  }
  const has = (p: string): boolean => points.props.has(p), get = (name: string, otherwise: number): ((i: number) => number) => reader(points, name, otherwise);
  if (!['x', 'y', 'z'].every(has) || !(has('scale_0') || has('red'))) refuse('format', 'This .ply holds no Gaussians that this reader knows.', 'Give one with a place, a size and a colour for each: what training tools write, and what SuperSplat exports.');
  const x = get('x', 0), y = get('y', 0), z = get('z', 0), s = [0, 1, 2].map((k) => get('scale_' + k, -4.6)), q = [0, 1, 2, 3].map((k) => get('rot_' + k, k === 0 ? 1 : 0)), dc = has('f_dc_0'), tone = dc ? [0, 1, 2].map((k) => get('f_dc_' + k, 0)) : ['red', 'green', 'blue'].map((k) => get(k, 255)), alpha = get('opacity', 9), id = has('object_id') ? get('object_id', 0) : null;
  const c = new Cloud(n), colour = (k: number, i: number): number => (dc ? 0.5 + SH * tone[k]!(i) : tone[k]!(i) / 255);
  for (let i = 0; i < n; i++) {
    const o = id ? id(i) : -1;
    c.push([x(i), y(i), z(i)], normQ([q[1]!(i), q[2]!(i), q[3]!(i), q[0]!(i)]), [Math.exp(s[0]!(i)), Math.exp(s[1]!(i)), Math.exp(s[2]!(i))], [colour(0, i), colour(1, i), colour(2, i)], 1 / (1 + Math.exp(-alpha(i))),
      o < 0 ? {} : { obj: o & 65535, uni: (o >>> 16) & 255, kind: ((o >>> 24) & 3) as Kind });
  }
  return c;
}

const through = async (b: Uint8Array, s: CompressionStream): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
/** Niantic's .spz, version 3: about 13 bytes a splat, on three painted places, and every .spz reader takes it. */
export async function writeSpz(cloud: Cloud, bits = 12): Promise<Uint8Array> {
  const c = live(cloud), n = c.n, d = new Uint8Array(16 + n * 20), v = new DataView(d.buffer);
  v.setUint32(0, 0x5053474e, true); v.setUint32(4, 3, true); v.setUint32(8, n, true); d[13] = bits;
  const A = 16 + n * 9, C = A + n, E = C + n * 3, Q = E + n * 3;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const f = Math.max(-8388608, Math.min(8388607, Math.round(c.pos[i * 3 + k]! * (1 << bits)))), o = 16 + i * 9 + k * 3;
      d[o] = f; d[o + 1] = f >> 8; d[o + 2] = f >> 16;
      d[C + i * 3 + k] = byte((((c.rgba[i * 4 + k]! / 255 - 0.5) / SH) * 0.15 + 0.5) * 255);
      d[E + i * 3 + k] = byte((Math.log(Math.max(c.scale[i * 3 + k]!, 1e-9)) + 10) * 16);
    }
    d[A + i] = c.rgba[i * 4 + 3]!;
    const q = quatAt(c, i);
    let m = 0; for (let k = 1; k < 4; k++) if (Math.abs(q[k]!) > Math.abs(q[m]!)) m = k;
    const turned = q[m]! < 0 ? 1 : 0;
    let w = m; for (let k = 0; k < 4; k++) if (k !== m) w = w * 1024 + ((((q[k]! < 0 ? 1 : 0) ^ turned) << 9) | Math.min(511, Math.floor((511 * Math.abs(q[k]!)) / Math.SQRT1_2 + 0.5)));
    v.setUint32(Q + i * 4, w, true);
  }
  return through(d, new CompressionStream('gzip'));
}
/** Unpacks no more than is needed. The first sixteen bytes say how much that is, and nothing after it is ever unpacked: a small file that swells without end costs no more than an honest one. */
async function unpacked(b: Uint8Array, need: (head: DataView) => number): Promise<Uint8Array> {
  const from = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  let all = new Uint8Array(16), n = 0, known = false;
  try {
    while (n < all.length) {
      const { done, value } = await from.read(); if (done) break;
      let at = 0;
      while (at < value.length && n < all.length) {
        const k = Math.min(all.length - n, value.length - at); all.set(value.subarray(at, at + k), n); n += k; at += k;
        if (!known && n === 16) { known = true; const bigger = new Uint8Array(Math.max(16, need(new DataView(all.buffer)))); bigger.set(all); all = bigger; }
      }
    }
  } catch (e) { if (e instanceof Refusal) throw e; refuse('format', 'This .spz is damaged.', 'Fetch the file again.'); } finally { void from.cancel().catch(() => undefined); }
  if (!known || n < all.length) refuse('format', 'This .spz is cut short, or is not one.', 'Fetch the file again.');
  return all;
}
/** Reads versions 2 and 3. Version 4 is packed with zstd, which browsers cannot open yet. */
export async function readSpz(b: Uint8Array, most = MOST_SPLATS): Promise<Cloud> {
  if (b[0] === 0x4e && b[1] === 0x47) refuse('format', 'This .spz is version 4, which is packed in a way a browser cannot open.', 'Convert it to version 3, or give the .ply.');
  if (b[0] !== 0x1f || b[1] !== 0x8b) refuse('format', 'This is not an .spz file.', 'Give an .spz of version 2 or 3, a .ply or a .splat.');
  let version = 0, n = 0;
  const d = await unpacked(b, (h) => {
    version = h.getUint32(4, true); n = h.getUint32(8, true);
    if (h.getUint32(0, true) !== 0x5053474e || version < 2 || version > 3 || h.getUint8(13) > 23 || n === 0) refuse('format', 'This .spz is damaged or of a version this reader does not know.', 'Convert it to version 3.');
    tooMany(n, most);
    return 16 + n * (version === 3 ? 20 : 19);
  }), v = new DataView(d.buffer);
  const one = 1 / (1 << d[13]!), A = 16 + n * 9, C = A + n, E = C + n * 3, Q = E + n * 3, c = new Cloud(n);
  const fixed = (o: number): number => (((d[o]! | (d[o + 1]! << 8) | (d[o + 2]! << 16)) << 8) >> 8) * one, rgb = (o: number): number => 0.5 + (SH * (d[o]! / 255 - 0.5)) / 0.15, s = (o: number): number => Math.exp(d[o]! / 16 - 10);
  for (let i = 0; i < n; i++) {
    const q = [0, 0, 0, 0];
    if (version === 3) {
      let w = v.getUint32(Q + i * 4, true), sum = 0; const m = w >>> 30;
      for (let k = 3; k >= 0; k--) if (k !== m) { const a = ((w & 511) / 511) * Math.SQRT1_2; q[k] = (w >>> 9) & 1 ? -a : a; sum += a * a; w >>>= 10; }
      q[m] = Math.sqrt(Math.max(0, 1 - sum));
    } else { for (let k = 0; k < 3; k++) q[k] = d[Q + i * 3 + k]! / 127.5 - 1; q[3] = Math.sqrt(Math.max(0, 1 - q[0]! * q[0]! - q[1]! * q[1]! - q[2]! * q[2]!)); }
    c.push([fixed(16 + i * 9), fixed(19 + i * 9), fixed(22 + i * 9)], normQ([q[0]!, q[1]!, q[2]!, q[3]!]), [s(E + i * 3), s(E + i * 3 + 1), s(E + i * 3 + 2)], [rgb(C + i * 3), rgb(C + i * 3 + 1), rgb(C + i * 3 + 2)], d[A + i]! / 255);
  }
  return c;
}

// ── a scan ──────────────────────────────────────────────────────────────────────────────

/** The corners of the box all its splats stand in, by their middles. */
export function boundsOf(c: Cloud): { readonly lo: Vec3; readonly hi: Vec3 } {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < c.n; i++) for (let k = 0; k < 3; k++) { const v = c.pos[i * 3 + k]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  return { lo: [lo[0]!, lo[1]!, lo[2]!], hi: [hi[0]!, hi[1]!, hi[2]!] };
}
/** How wide one splat may be beside the whole, and how many times over all of them together may cover the box they stand in. Painted bodies come to a tenth of this. */
const WIDEST = 0.2, COATS = 40;
/**
 * Only what can be drawn and is worth drawing: nothing that is no number, nothing unseen, no crumbs far from everything else, no splat wider than a fifth of the whole,
 * and no more paint than a screen can bear. Whatever a stranger wrote, what comes out of here costs what an honest scan costs.
 */
export function tamed(c: Cloud): Cloud {
  const keep: number[] = [];
  for (let i = 0; i < c.n; i++) {
    let ok = c.rgba[i * 4 + 3]! > 2;
    for (let k = 0; k < 3 && ok; k++) ok = Math.abs(c.pos[i * 3 + k]!) < 1e7 && c.scale[i * 3 + k]! >= 0 && c.scale[i * 3 + k]! < Infinity;
    for (let k = 0; k < 4 && ok; k++) ok = Math.abs(c.quat[i * 4 + k]!) <= 1.01;
    if (ok) keep.push(i);
  }
  // Nearly all of a capture lies together, and a few specks lie far out where the cameras saw sky. Beyond as much again as the whole is wide, it is a speck.
  const step = Math.max(1, Math.floor(keep.length / 20_000)), lo = [0, 0, 0], hi = [0, 0, 0]; let wide = 0;
  for (let k = 0; k < 3; k++) {
    const xs = new Float32Array(Math.ceil(keep.length / step)); for (let i = 0; i < xs.length; i++) xs[i] = c.pos[keep[i * step]! * 3 + k]!;
    xs.sort(); lo[k] = xs[Math.floor(xs.length * 0.01)] ?? 0; hi[k] = xs[Math.floor(xs.length * 0.99)] ?? 0; wide = Math.max(wide, hi[k]! - lo[k]!);
  }
  const near = keep.filter((i) => [0, 1, 2].every((k) => { const v = c.pos[i * 3 + k]!; return v >= lo[k]! - wide && v <= hi[k]! + wide; }));
  if (near.length === 0) return refuse('format', 'There is nothing in this file that can be seen.', 'Give another file, or fetch it again.');
  const out = c.gather(near), b = boundsOf(out), edge = Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]);
  if (!(edge > 1e-6)) return refuse('format', 'Everything in this file is at one spot.', 'Give another file, or fetch it again.');
  let paint = 0;
  for (let i = 0; i < out.n; i++) {
    const s = [0, 1, 2].map((k) => Math.min(edge * WIDEST, Math.max(edge * 1e-5, out.scale[i * 3 + k]!)));
    out.scale.set(s, i * 3); paint += Math.PI * s[0]! * s[1]! * s[2]! / Math.min(...s);
  }
  const over = paint / (6 * edge * edge * COATS);
  if (over > 1) for (let i = 0; i < out.n * 3; i++) out.scale[i]! /= Math.sqrt(over);
  return out;
}
/** Turns each splat's thinnest side out, away from the middle of the whole, so that light falls on a scan as on anything else. A captured splat has no front of its own. */
function faced(c: Cloud): Cloud {
  const { lo, hi } = boundsOf(c), mid = [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * 0.35, (lo[2] + hi[2]) / 2];
  for (let i = 0; i < c.n; i++) {
    const s = [c.scale[i * 3]!, c.scale[i * 3 + 1]!, c.scale[i * 3 + 2]!], m = matQ(quatAt(c, i)), thin = s[2]! <= s[0]! && s[2]! <= s[1]! ? 2 : s[1]! <= s[0]! ? 1 : 0, a = (thin + 1) % 3, b = (thin + 2) % 3;
    const col = (k: number): Vec3 => [m[k]!, m[3 + k]!, m[6 + k]!], z = col(thin), out = z[0] * (c.pos[i * 3]! - mid[0]!) + z[1] * (c.pos[i * 3 + 1]! - mid[1]!) + z[2] * (c.pos[i * 3 + 2]! - mid[2]!) < 0;
    // The other two change places with it when it is turned about, which keeps the frame right-handed.
    const [u, v] = out ? [b, a] : [a, b], x = col(u), y = col(v), w: Vec3 = out ? [-z[0], -z[1], -z[2]] : z;
    c.quat.set(quatM([x[0], y[0], w[0], x[1], y[1], w[1], x[2], y[2], w[2]]), i * 4); c.scale.set([s[u]!, s[v]!, s[thin]!], i * 3);
  }
  return c;
}
/** Moves it so that it stands on the ground in the middle, and makes its longest side `edge` metres long. */
function stood(c: Cloud, edge: number): Cloud {
  const { lo, hi } = boundsOf(c), k = edge / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), at = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  for (let i = 0; i < c.n; i++) for (let j = 0; j < 3; j++) { c.pos[i * 3 + j] = (c.pos[i * 3 + j]! - at[j]!) * k; c.scale[i * 3 + j]! *= k; }
  return c;
}
/** Longest side of what is written down, metres. How big a thing is, is said by its `size` and not by its file; at this length the file loses nothing worth having. */
const WRITTEN = 8;

export type Layout = 'ply' | 'splat' | 'spz';
export function layoutOf(b: Uint8Array): Layout {
  if (b[0] === 0x70 && b[1] === 0x6c && b[2] === 0x79) return 'ply';
  if ((b[0] === 0x1f && b[1] === 0x8b) || (b[0] === 0x4e && b[1] === 0x47 && b[2] === 0x53 && b[3] === 0x50)) return 'spz';
  return 'splat';
}
/** Any file of splats somebody here has. Told by what is in it, whatever it is called. */
export async function readAny(b: Uint8Array): Promise<Cloud> { const kind = layoutOf(b); return kind === 'ply' ? readPly(b) : kind === 'spz' ? readSpz(b) : readSplat(b); }

export interface Capture {
  /** The file to keep and to name: an .spz, y up, standing on the ground, within LIMITS. */
  readonly bytes: Uint8Array;
  /** What is in it, as anybody else will see it. Splats: `cloud.n`. */
  readonly cloud: Cloud;
  readonly from: { readonly layout: Layout; readonly splats: number; /** Left out: unseen, not numbers, or far from everything else. */ readonly crumbs: number };
  /** Width, height and depth in the units of the file it came from. A phone's are metres; most others mean nothing. */
  readonly size: Vec3;
}
/**
 * A file somebody brought, made into one that can be handed on. `over`: turn it over, half a turn about x. Left out, it does what is usual for such a file: most .ply
 * and .splat files are y-down, and .spz files are y-up. The page shows what came of it, and asks. Gives the page its turn between steps.
 */
export async function capture(file: Uint8Array, o: { readonly over?: boolean; readonly splats?: number } = {}): Promise<Capture> {
  const rest = (): Promise<void> => new Promise((ok) => { setTimeout(ok, 0); }), layout = layoutOf(file), most = Math.min(o.splats ?? LIMITS.scanSplats, LIMITS.scanSplats);
  const all = await readAny(file); await rest();
  // Whose a splat was and what sort of mark it was means nothing elsewhere.
  all.obj.fill(0); all.uni.fill(0); all.kind.fill(KIND.GAUSS); all.hard.fill(0);
  const seen = tamed(all); if (o.over ?? layout !== 'spz') flip(seen);
  const { lo, hi } = boundsOf(seen); await rest();
  const thin = stood(thinned(seen, most), WRITTEN); await rest();
  const bytes = await writeSpz(thin);
  if (bytes.length > LIMITS.scanBytes) refuse('too-large', 'This is more than a scan may hold, however it is packed.', 'Thin it first with the tool it was made in.');
  return { bytes, cloud: await openScan(bytes), from: { layout, splats: all.n, crumbs: all.n - seen.n }, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}
/** Opens a scan, whoever it is from. It is an .spz within LIMITS or it is refused, and it takes no more room or time than an honest one of the most splats allowed. */
export async function openScan(b: Uint8Array): Promise<Cloud> {
  if (b.length > LIMITS.scanBytes) refuse('too-large', 'This file is longer than a scan may be.', 'Ask whoever made it for a thinner one.');
  const c = faced(stood(tamed(await readSpz(b, LIMITS.scanSplats)), WRITTEN));
  // The light it was taken in is in its colours. Falling on it twice, light would leave it in the dark, so dark colours are raised, and the sun here adds less to it
  // than to a painted thing. A soft heart, not haze: a finger finds it.
  for (let i = 0; i < c.n * 4; i++) if (i % 4 !== 3) { const v = c.rgba[i]! / 255; c.rgba[i] = byte(255 * v * (1 + 0.85 * (1 - v))); }
  c.kind.fill(KIND.CORE); c.hard.fill(0); c.sun.fill(6); c.ao.fill(255); c.glow.fill(0); c.sway.fill(0);
  return c;
}
/** One of those, made to stand in a body's box, metres: as large as fits, its sides kept in proportion. For someone alive the height decides, since arms may be held out. */
export function fitted(c: Cloud, size: Vec3, byHeight = false): Cloud {
  const { lo, hi } = boundsOf(c), wide = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], ratio = (k: 0 | 1 | 2): number => size[k] / Math.max(wide[k]!, 1e-4);
  const all = new Uint32Array(c.n); for (let i = 0; i < c.n; i++) all[i] = i;
  return stood(c.gather(all), (byHeight ? ratio(1) : Math.min(ratio(0), ratio(1), ratio(2))) * Math.max(...wide));
}
