// Arithmetic every machine agrees on.
//
// The world is replayed in browsers and in Node, and their states are compared by hash, so
// nothing here may differ between JavaScript engines. IEEE + - * / and Math.sqrt are exact
// everywhere; Math.sin, Math.exp and Math.pow are not, so the engine never calls them.

const TAU = 6.283185307179586;

/** Sine of an angle given in turns (1 = a full circle). */
export function sin1(t) {
  t -= Math.floor(t);
  let s = 1;
  if (t >= 0.5) { t -= 0.5; s = -1; }
  if (t > 0.25) t = 0.5 - t;
  const x = t * TAU, x2 = x * x;
  return s * x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72))));
}
export const cos1 = t => sin1(t + 0.25);
export const q6 = x => Math.round(x * 1e6) / 1e6;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Order parameter of a set of phases: 0 is scatter, 1 is one voice. */
export function order(phases) {
  if (!phases.length) return 0;
  let a = 0, b = 0;
  for (const p of phases) { a += cos1(p); b += sin1(p); }
  return Math.sqrt(a * a + b * b) / phases.length;
}

// sfc32: the generator's four words live in the world's own state, so chance is replayed too.
export function next32(r) {
  const t = (((r[0] + r[1]) | 0) + r[3]) | 0;
  r[3] = (r[3] + 1) | 0;
  r[0] = r[1] ^ (r[1] >>> 9);
  r[1] = (r[2] + (r[2] << 3)) | 0;
  r[2] = (r[2] << 21) | (r[2] >>> 11);
  r[2] = (r[2] + t) | 0;
  return t >>> 0;
}
export const rnd = r => next32(r) / 4294967296;
export const pick = (r, n) => Math.floor(rnd(r) * n);
export function seeded(text) {
  const r = [0, 0, 0, 1];
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    r[i % 3] = (r[i % 3] ^ h) | 0;
  }
  for (let i = 0; i < 20; i++) next32(r);
  return r;
}
/** Index chosen in proportion to its weight. */
export function weighted(r, w) {
  let sum = 0;
  for (const x of w) sum += x;
  if (!(sum > 0)) return pick(r, w.length);
  let t = rnd(r) * sum;
  for (let i = 0; i < w.length; i++) { t -= w[i]; if (t < 0) return i; }
  return w.length - 1;
}
