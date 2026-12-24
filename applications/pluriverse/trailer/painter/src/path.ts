/** Where the camera is, where it looks and how it is held, from the keys of a shot. */
export type V = [number, number, number];
/** A point: metres in the world; or on a body, `up` metres over its feet, `off` metres to its right, up and ahead of it; or over a spot of ground. */
export type Point = V | { on: string; up?: number; off?: V; /** The body's way it faces turns `off` with it. Default true. */ turns?: boolean; /** Seconds over which its steps are smoothed out. Default .5 */ smooth?: number; /** Stays where the body was at this second of the shot. */ hold?: number } | { ground: [number, number]; up?: number } | { mid: Point[] };
/** [second, value, 'stop'?]: with 'stop' the move comes to rest there. */
export type Key<T> = [number, T] | [number, T, 'stop'];
export type Ease = 'none' | 'in' | 'out' | 'in-out';

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const smooth = (t: number): number => { const x = clamp(t); return x * x * (3 - 2 * x); };

/** A smooth curve through the keys: it goes through every one of them, and its speed does not jump. */
export function along(keys: readonly Key<readonly number[]>[], t: number, ease: Ease = 'none'): number[] {
  const n = keys.length, p = (i: number): readonly number[] => keys[i]![1], at = (i: number): number => keys[i]![0];
  if (n === 1 || t <= at(0)) { if (n === 1 || ease === 'in' || ease === 'in-out' || t <= at(0)) return [...p(0)]; }
  if (t >= at(n - 1)) return [...p(n - 1)];
  let i = 0; while (i < n - 2 && t > at(i + 1)) i++;
  const h = at(i + 1) - at(i), u = (t - at(i)) / h, D = p(i).length;
  const slope = (j: number, d: number): number => {
    if (keys[j]![2] === 'stop' || (j === 0 && (ease === 'in' || ease === 'in-out')) || (j === n - 1 && (ease === 'out' || ease === 'in-out'))) return 0;
    if (n === 2) return ease === 'none' ? (p(1)[d]! - p(0)[d]!) / h : (1.5 * (p(1)[d]! - p(0)[d]!)) / h;
    if (j === 0) return (p(1)[d]! - p(0)[d]!) / (at(1) - at(0)); if (j === n - 1) return (p(j)[d]! - p(j - 1)[d]!) / (at(j) - at(j - 1));
    const a = at(j) - at(j - 1), b = at(j + 1) - at(j), s0 = (p(j)[d]! - p(j - 1)[d]!) / a, s1 = (p(j + 1)[d]! - p(j)[d]!) / b; return (s0 * b + s1 * a) / (a + b);
  };
  const u2 = u * u, u3 = u2 * u; return Array.from({ length: D }, (_, d) => (2 * u3 - 3 * u2 + 1) * p(i)[d]! + (u3 - 2 * u2 + u) * h * slope(i, d) + (3 * u2 - 2 * u3) * p(i + 1)[d]! + (u3 - u2) * h * slope(i + 1, d));
}
export const value = (keys: number | readonly Key<number>[] | undefined, t: number, or: number, ease: Ease = 'none'): number => (keys === undefined ? or : typeof keys === 'number' ? keys : along(keys.map((k) => [k[0], [k[1]], ...(k[2] ? [k[2]] : [])] as Key<readonly number[]>), t, ease)[0]!);

const hash = (n: number): number => { let h = Math.imul(n | 0, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** A smooth wander, -1..1, about one turn a unit; the same for the same seed. */
function wander(t: number, seed: number): number { const i = Math.floor(t), f = t - i, g = (j: number): number => (hash(seed * 7919 + i + j) - 0.5) * 2, w = [((1 - f) ** 3) / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6]; return 1.6 * (w[0]! * g(-1) + w[1]! * g(0) + w[2]! * g(1) + w[3]! * g(2)); }
/** How a camera moves that somebody holds: breath, weight shifting, and a little tremor. Radians and metres, at `much` 1 an operator who is standing still. */
export function sway(t: number, seed: number, much: number): { yaw: number; pitch: number; roll: number; at: V } {
  const w = (rate: number, k: number): number => wander(t * rate + k * 17.3, seed + k), r = Math.PI / 180;
  return { yaw: much * r * (0.32 * w(0.45, 1) + 0.09 * w(1.7, 2) + 0.018 * w(6.5, 3)), pitch: much * r * (0.24 * w(0.38, 4) + 0.08 * w(1.9, 5) + 0.018 * w(7.1, 6)), roll: much * r * (0.22 * w(0.31, 7) + 0.05 * w(1.3, 8)), at: [much * 0.012 * w(0.36, 9), much * (0.007 * w(0.42, 10) + 0.002 * w(1.6, 11)), much * 0.012 * w(0.29, 12)] };
}

/** Points that fill a square, a line and a disc evenly however many are taken: the same for every picture, so nothing shimmers. */
export const spread = (i: number, n: number): { moment: number; x: number; y: number; lens: readonly [number, number] } => {
  const frac = (v: number): number => v - Math.floor(v), order = n < 2 ? 0 : Math.floor(frac(i * 0.61803398875 + 0.31) * n), a = i * 2.39996322973, r = Math.sqrt((i + 0.5) / n);
  void order; const step = [1, 3, 5, 7, 11, 13, 17, 19].filter((k) => gcd(k, n) === 1).sort((p, q) => Math.abs(p / n - 0.382) - Math.abs(q / n - 0.382))[0] ?? 1;
  return { moment: (((i * step) % n) + 0.5) / n, x: frac(0.5 + i * 0.7548776662466927) - 0.5, y: frac(0.5 + i * 0.5698402909980532) - 0.5, lens: [r * Math.cos(a), r * Math.sin(a)] };
};
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
