/**
 * Arithmetic that gives the same answer on every machine. Integers, tables and stateless dice.
 * Nothing under src/ may call Math.sin, cos, tan, exp, log, pow, atan2, cbrt or random. No test looks for them: what tests compare is where a run ends.
 */

/** Scale of the inner table. Finer than what sin1024 returns, so bearings near an axis are still told apart. */
const FINE = 1_000_000;

/**
 * Sines of a quarter turn in millionths, from the power series in integers. The angle is held
 * in 2^24ths of a radian; every product stays below 2^53, so a double holds it exactly.
 */
const QUARTER: readonly number[] = ((): number[] => {
  const one = 16_777_216, halfPi = 26_353_589;
  const out: number[] = [];
  for (let i = 0; i <= 256; i++) {
    const a = Math.floor((halfPi * i + 128) / 256), aa = Math.floor((a * a) / one);
    let term = a, sum = a;
    for (let k = 2; k <= 12; k += 2) {
      term = Math.floor((term * aa) / one);
      term = -Math.floor(term / (k * (k + 1)));
      sum += term;
    }
    out.push(Math.min(FINE, Math.floor((sum * FINE + one / 2) / one)));
  }
  return out;
})();
const fine = (a: number): number => {
  const i = a & 1023, j = i & 511, q = QUARTER[j <= 256 ? j : 512 - j] ?? 0;
  return i < 512 ? q : -q;
};
const SINE: Int16Array = Int16Array.from({ length: 1024 }, (_, i) => {
  const v = fine(i);
  return v < 0 ? -Math.floor((500 - v) / 1000) : Math.floor((v + 500) / 1000);
});

/** 1024 steps to a turn; result in thousandths. */
export function sin1024(a: number): number { return SINE[a & 1023] ?? 0; }
export function cos1024(a: number): number { return SINE[(a + 256) & 1023] ?? 0; }

/** Bearing of (x, z) as 0..1023: 0 is -z (north), 256 is +x (east). */
export function bearing(x: number, z: number): number {
  if (x === 0 && z === 0) return 0;
  // Turn into the first quarter, search it, and turn back.
  let ahead = -z, side = x, quarter = 0;
  while (ahead <= 0 || side < 0) { const t = ahead; ahead = side; side = -t; quarter++; }
  // The largest step whose upper half-way line is not past the point, so the answer is the nearest step.
  let lo = 0, hi = 256;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (side * (fine(m + 256) + fine(m + 257)) > ahead * (fine(m) + fine(m + 1))) lo = m + 1; else hi = m;
  }
  return (quarter * 256 + lo) & 1023;
}

/** Floor of the square root of a non-negative integer below 2^52. */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}
export function dist(ax: number, az: number, bx: number, bz: number): number {
  const x = ax - bx, z = az - bz;
  return isqrt(x * x + z * z);
}

/** One step of murmur3. */
export function mix(h: number, k: number): number {
  k = Math.imul(k, 0xcc9e2d51); k = (k << 15) | (k >>> 17);
  h ^= Math.imul(k, 0x1b873593); h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}
const finish = (h: number): number => {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
/** 32-bit tag of a string. */
export function tag(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = mix(h, s.charCodeAt(i));
  return finish(mix(h, s.length));
}
/** 0..n-1. Depends only on what is asked, never on how many times anyone asked before. */
export function die(seed: number, stream: number, tick: number, who: number, n: number): number {
  return n < 2 ? 0 : finish(mix(mix(mix(seed | 0, stream), tick), who)) % n;
}

/** Height of the lattice at a corner, 0..1000. */
const corner = (seed: number, i: number, j: number): number => finish(mix(mix(mix(seed | 0, 0x6e6f), i), j)) % 1001;
/** The square last asked about, for each octave: seed, i, j and its four corners. Land is read in rows, so the next question is nearly always about the same square. */
const last = new Int32Array(8 * 7);
function wave(octave: number, seed: number, x: number, z: number, size: number): number {
  const i = Math.floor(x / size), j = Math.floor(z / size), o = octave * 7, key = seed | 0;
  if (last[o] !== key || last[o + 1] !== i || last[o + 2] !== j || (last[o + 3] ?? 0) < 0) {
    last[o] = key; last[o + 1] = i; last[o + 2] = j;
    last[o + 3] = corner(key, i, j); last[o + 4] = corner(key, i + 1, j); last[o + 5] = corner(key, i, j + 1); last[o + 6] = corner(key, i + 1, j + 1);
  }
  const u = Math.floor(((x - i * size) * 1024) / size), v = Math.floor(((z - j * size) * 1024) / size);
  const su = (u * u * (3072 - 2 * u)) >> 20, sv = (v * v * (3072 - 2 * v)) >> 20;
  const a = last[o + 3] ?? 0, b = last[o + 4] ?? 0, c = last[o + 5] ?? 0, d = last[o + 6] ?? 0;
  const top = a * 1024 + (b - a) * su, low = c * 1024 + (d - c) * su;
  return (top * 1024 + (low - top) * sv + 524_288) >> 20;
}
last.fill(-1);
/** Smooth value noise, thousandths (0..1000, about 500 in the middle), at mm coordinates with a feature size in mm. */
export function noise(seed: number, x: number, z: number, size: number): number { return wave(7, seed, x, z, size); }
/** Noise upon noise, each octave half the size and half the weight of the last. 0..1000. Seven octaves at most. */
export function fbm(seed: number, x: number, z: number, size: number, octaves: number): number {
  let sum = 0, all = 0, w = 1 << Math.max(0, octaves - 1), s = size;
  for (let o = 0; o < Math.min(7, octaves); o++) {
    sum += w * wave(o, mix(seed | 0, o), x, z, Math.max(1, s));
    all += w; w = Math.max(1, w >> 1); s = Math.floor(s / 2);
  }
  return all === 0 ? 500 : Math.floor(sum / all);
}
