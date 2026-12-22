// Hearts: Kauffman's random Boolean networks.
//
// A being's heart is ten switches, each wired to two others (K = 2, the critical case). Left
// alone it falls into a cycle and stays there: that cycle is a mood. There are only 1,024
// states, so a heart's whole landscape, every mood and every road into it, is known exactly.
// A gift is one flipped switch. Most gifts change nothing for long. The right one, at the
// right moment, tips the heart into another basin.

import { pick, rnd } from './num.mjs';

export const SWITCHES = 10;
export const DRIVES = ['warm', 'bold', 'roam', 'sing', 'make'];
const STATES = 1 << SWITCHES;

/** One gene is [inputA, inputB, truth table as four bits]. */
export function randomHeart(r) {
  const g = [];
  for (let i = 0; i < SWITCHES; i++) {
    let a = pick(r, SWITCHES), b = pick(r, SWITCHES);
    if (b === a) b = (a + 1 + pick(r, SWITCHES - 1)) % SWITCHES;
    g.push([a, b, pick(r, 16)]);
  }
  return g;
}
export function crossHearts(r, x, y) {
  return x.map((gene, i) => {
    const g = (rnd(r) < 0.5 ? gene : y[i]).slice();
    if (rnd(r) < 0.05) g[pick(r, 2)] = pick(r, SWITCHES);
    if (rnd(r) < 0.05) g[2] ^= 1 << pick(r, 4);
    return g;
  });
}
export function beat(genes, bits) {
  let out = 0;
  for (let i = 0; i < SWITCHES; i++) {
    const g = genes[i];
    const k = (((bits >> g[0]) & 1) << 1) | ((bits >> g[1]) & 1);
    if ((g[2] >> k) & 1) out |= 1 << i;
  }
  return out;
}

const cache = new Map();
/** Every state's mood: { of: Int16Array state→mood id, moods: Map id→{id,cycle,size,feel} }. */
export function landscape(genes) {
  const key = genes.join('|');
  let m = cache.get(key);
  if (m) return m;
  const of = new Int16Array(STATES).fill(-1), nxt = new Int16Array(STATES), mark = new Int16Array(STATES);
  for (let s = 0; s < STATES; s++) nxt[s] = beat(genes, s);
  const moods = new Map();
  for (let s = 0; s < STATES; s++) {
    if (of[s] >= 0) continue;
    const road = [];
    let c = s;
    while (of[c] < 0 && mark[c] === 0) { mark[c] = 1; road.push(c); c = nxt[c]; }
    let id = of[c];
    if (id < 0) {
      const cycle = road.slice(road.indexOf(c));
      id = Math.min(...cycle);
      const feel = DRIVES.map((_, d) => {
        let n = 0;
        for (const st of cycle) n += ((st >> (2 * d)) & 1) + ((st >> (2 * d + 1)) & 1);
        return Math.round(100 * n / (2 * cycle.length));
      });
      moods.set(id, { id, cycle, size: 0, feel });
    }
    for (const x of road) { of[x] = id; mark[x] = 0; }
  }
  for (let s = 0; s < STATES; s++) moods.get(of[s]).size++;
  m = { of, moods };
  if (cache.size > 4000) cache.clear();
  cache.set(key, m);
  return m;
}
export const moodOf = b => landscape(b.heart).of[b.bits];

const FEEL = ['tender', 'fierce', 'restless', 'tuneful', 'busy'];
/** A mood's name comes from what its cycle actually does, never from a list of personalities. */
export function moodName(feel) {
  const on = feel.map((v, i) => [v, i]).filter(x => x[0] >= 45).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  if (on.length === 0) return 'hushed';
  if (on.length === 5) return 'brimming';
  if (on.length === 1) return FEEL[on[0][1]];
  return FEEL[on[0][1]] + ' and ' + FEEL[on[1][1]];
}
/** Where each of the ten gifts would lead this heart, right now. */
export function giftLeads(b) {
  const { of } = landscape(b.heart);
  return Array.from({ length: SWITCHES }, (_, g) => of[b.bits ^ (1 << g)]);
}
