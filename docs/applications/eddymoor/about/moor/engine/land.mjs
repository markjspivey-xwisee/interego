// A reach of the moor, drawn from its seed: ground, water, nine places, its own sounds.

import { next32, pick, rnd, seeded, clamp } from './num.mjs';
import { makeChemistry } from './cauldron.mjs';

export const W = 64, H = 40, N = W * H;
export const GRASS = 0, HEATH = 1, MARSH = 2, STONE = 3, WATER = 4, FORD = 5;
export const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const xy = i => [i % W, (i / W) | 0];
export const at = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const gap = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const NAMES = {
  mere: ['The Slow Mere', 'Otter Mere', 'Pewter Mere', 'Hollin Mere', 'The Blind Mere'],
  fen: ['Candle Fen', 'Plover Fen', 'The Soft Fen', 'Marl Fen', 'Bittern Fen'],
  stones: ['Knock Stones', 'The Nine Aunts', 'Cold Settle', 'The Leaning Stones', 'Hob Rigg'],
  copse: ['Magpie Copse', 'Alder Stand', 'The Low Hanger', 'Wren Copse', 'Thorn Carr'],
  hollow: ['Echo Bottom', 'The Sump', 'Sallow Hollow', 'Widow’s Lap', 'Tinker’s Dip'],
};
// What each kind of place grows, as indices into THINGS.
const YIELD = { mere: [5, 1], fen: [0, 9], stones: [7, 4], copse: [2, 8], hollow: [3, 6] };
const ORDER = ['mere', 'fen', 'stones', 'copse', 'hollow', 'fen', 'copse', 'stones', 'hollow'];

function noise(r) {
  const g = Array.from({ length: 17 * 17 }, () => rnd(r));
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const k = (a, b) => g[((b % 17) + 17) % 17 * 17 + ((a % 17) + 17) % 17];
    return (k(xi, yi) * (1 - u) + k(xi + 1, yi) * u) * (1 - v) + (k(xi, yi + 1) * (1 - u) + k(xi + 1, yi + 1) * u) * v;
  };
}

/** Steps from every cell to a target, wading where it must. -1 where there is no way. */
export function field(type, targets, wade) {
  const d = new Int32Array(N).fill(-1);
  const rings = [targets.slice()];
  for (const t of targets) d[t] = 0;
  for (let k = 0; k < rings.length; k++) {
    for (const c of rings[k] || []) {
      if (d[c] !== k) continue;
      const [x, y] = xy(c);
      for (const [dx, dy] of N8) {
        const nx = x + dx, ny = y + dy;
        if (!inside(nx, ny)) continue;
        const n = at(nx, ny);
        if (type[n] === WATER && !wade) continue;
        const cost = (dx && dy ? 3 : 2) + (type[n] === WATER ? 5 : type[n] === MARSH ? 1 : 0);
        if (d[n] < 0 || d[n] > k + cost) { d[n] = k + cost; (rings[k + cost] ||= []).push(n); }
      }
    }
    if (rings[k]) rings[k] = null;
  }
  return d;
}
/** The way from one cell to another along a field, as a list of cells. */
export function descend(d, from) {
  const path = [];
  let c = from;
  while (d[c] > 0 && path.length < 400) {
    const [x, y] = xy(c);
    let best = -1;
    for (const [dx, dy] of N8) {
      if (!inside(x + dx, y + dy)) continue;
      const n = at(x + dx, y + dy);
      if (d[n] >= 0 && d[n] < d[c] && (best < 0 || d[n] < d[best])) best = n;
    }
    if (best < 0) return null;
    path.push(best); c = best;
  }
  return d[c] === 0 ? path : null;
}

const made = new Map();
export function makeLand(seed) {
  if (made.has(seed)) return made.get(seed);
  for (let salt = 0; ; salt++) {
    const land = tryLand(seed, salt);
    if (land) { if (made.size > 12) made.clear(); made.set(seed, land); return land; }
  }
}

function tryLand(seed, salt) {
  const r = seeded('land/' + seed + '/' + salt);
  const n1 = noise(r), n2 = noise(r), n3 = noise(r);
  const height = new Float64Array(N), type = new Uint8Array(N);
  // The river runs top to bottom and wanders.
  let rx = W * (0.3 + 0.4 * rnd(r)), drift = 0;
  const river = [];
  for (let y = 0; y < H; y++) {
    drift = clamp(drift + (rnd(r) - 0.5) * 0.9 + (W / 2 - rx) * 0.004, -1.2, 1.2);
    rx = clamp(rx + drift, 8, W - 9);
    river.push(rx);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = at(x, y), far = Math.abs(x - river[y]);
    const h = 0.55 * n1(x / 11, y / 11) + 0.3 * n2(x / 5, y / 5) + 0.15 * n3(x / 2.3, y / 2.3);
    height[i] = h * Math.min(1, 0.35 + far / 14);
    type[i] = far < 1.1 ? WATER : height[i] < 0.27 ? MARSH : height[i] > 0.62 ? STONE : height[i] > 0.47 ? HEATH : GRASS;
  }
  // Nine places, spread as evenly as a few hundred tries can make them.
  const places = [], used = new Set();
  for (const kind of ORDER) {
    let best = null, bs = -1;
    for (let k = 0; k < 160; k++) {
      const x = 4 + pick(r, W - 8), y = 4 + pick(r, H - 8), t = type[at(x, y)];
      if (t === WATER || Math.abs(x - river[y]) < 3) continue;
      let near = 99;
      for (const p of places) near = Math.min(near, gap(p, { x, y }));
      const suits = (kind === 'fen' && t === MARSH) || (kind === 'stones' && (t === STONE || t === HEATH)) || (kind === 'copse' && t === GRASS) || (kind === 'hollow' && t !== STONE) || kind === 'mere';
      const s = Math.min(near, 13) + (suits ? 4 : 0) + rnd(r);
      if (s > bs) { bs = s; best = { x, y }; }
    }
    if (!best) return null;
    let name;
    do name = NAMES[kind][pick(r, NAMES[kind].length)]; while (used.has(name));
    used.add(name);
    places.push({ kind, name, x: best.x, y: best.y, yields: YIELD[kind], ease: 0.03 + 0.09 * rnd(r) });
  }
  const mere = places[0];
  for (let y = mere.y - 4; y <= mere.y + 4; y++) for (let x = mere.x - 5; x <= mere.x + 5; x++) {
    if (!inside(x, y)) continue;
    const dx = (x - mere.x - 2.6) / 2.6, dy = (y - mere.y) / 2.2;
    if (dx * dx + dy * dy < 1 && !(x === mere.x && y === mere.y)) type[at(x, y)] = WATER;
  }
  for (const p of places) if (type[at(p.x, p.y)] === WATER) type[at(p.x, p.y)] = GRASS;
  // Fords: where the river may be crossed on foot.
  const fords = [];
  for (const f of [0.2, 0.52, 0.84]) {
    const y0 = clamp(Math.round(H * f + (rnd(r) - 0.5) * 4), 1, H - 2);
    for (let x = 0; x < W; x++) if (type[at(x, y0)] === WATER && Math.abs(x - river[y0]) < 3) type[at(x, y0)] = FORD;
    fords.push({ x: Math.round(river[y0]), y: y0 });
  }
  const dry = field(type, [at(mere.x, mere.y)], false);
  if (places.some(p => dry[at(p.x, p.y)] < 0)) return null;
  // The landing, where Stills come in: solid ground near the edge, as close as the edge allows to
  // two places, so that nobody's first sight of the moor is an empty corner.
  let landing = null, far = 1e9;
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    if (Math.min(x, y, W - 1 - x, H - 1 - y) > 5 || dry[at(x, y)] < 0 || type[at(x, y)] === MARSH || type[at(x, y)] === FORD) continue;
    const [one, two] = places.map(p => gap(p, { x, y })).sort((p, q) => p - q);
    if (one >= 5 && one + two < far) { far = one + two; landing = { x, y }; }
  }
  if (!landing) return null;
  const wet = Uint8Array.from(type, t => (t === WATER || t === FORD ? 1 : 0));
  return {
    seed, type, height, places, fords, landing, wet,
    to: places.map(p => field(type, [at(p.x, p.y)], false)),
    swim: places.map(p => field(type, [at(p.x, p.y)], true)),
    sounds: makeSounds(seeded('sounds/' + seed)),
    chem: makeChemistry(seeded('chem/' + seed)),
  };
}

// Each reach sounds like itself, so a carried word is audibly foreign.
function makeSounds(r) {
  const take = (a, n) => { const s = a.slice(), o = []; while (o.length < n) o.push(s.splice(pick(r, s.length), 1)[0]); return o; };
  return {
    on: take(['v', 'th', 'l', 'm', 'br', 's', 'dr', 'h', 'w', 'n', 'gl', 'sk', 'f', 'y', 'tr', 'p'], 8),
    mid: take(['a', 'e', 'i', 'o', 'u', 'ae', 'oa', 'ie'], 5),
    off: take(['l', 'n', 'r', 'sk', 'm', 'th', 'sh', 'ck', 'nd', 'll', ''], 6),
  };
}
export function coinWord(r, s, from) {
  const syl = () => s.on[pick(r, s.on.length)] + s.mid[pick(r, s.mid.length)] + s.off[pick(r, s.off.length)];
  if (from) {
    // A new word is usually an old word misheard: change one end of it.
    const cut = 2 + pick(r, Math.max(1, from.length - 3));
    const w = rnd(r) < 0.6 ? from.slice(0, cut) + s.mid[pick(r, s.mid.length)] + s.off[pick(r, s.off.length)] : s.on[pick(r, s.on.length)] + from.slice(from.length - cut);
    if (w !== from && w.length > 2 && w.length < 12) return w;
  }
  return syl() + (rnd(r) < 0.55 ? syl() : '');
}
const CALLED = {
  wickerwight: [['Os', 'Wi', 'Ra', 'Tam', 'Hes'], ['ier', 'thy', 'ddle', 'sel', 'per']],
  lull: [['Mu', 'Lo', 'Su', 'Oo', 'Nu'], ['ma', 'lly', 'veen', 'na', 'sha']],
  thrumble: [['Gor', 'Bom', 'Dun', 'Hum', 'Bar'], ['dle', 'bus', 'nock', 'mer', 'row']],
  quillet: [['Pi', 'Ti', 'Qui', 'Ke', 'Ji'], ['pkin', 'ttle', 'p', 'stle', 'bbet']],
  cairnback: [['Gri', 'Sto', 'Hod', 'Mor', 'Cla'], ['th', 'der', 'dock', 'tar', 'ggan']],
  mirrel: [['Ne', 'Isa', 'Ri', 'Syl', 'Wa'], ['ry', 'lle', 'ven', 'ley', 'tersby']],
};
export function nameBeing(r, kind, taken) {
  const [a, b] = CALLED[kind];
  for (let k = 0; k < 60; k++) {
    const n = a[pick(r, a.length)] + b[pick(r, b.length)] + (k > 25 ? b[pick(r, b.length)] : '');
    if (!taken.has(n)) return n;
  }
  return a[0] + b[0] + (next32(r) % 97);
}
