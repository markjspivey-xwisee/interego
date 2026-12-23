// The world: one pure step, the same in the host and in every player's browser.
//
//   step(S, entries) → fx      S is plain data. fx is for drawing and never feeds back.
//
// Nothing here reads a clock, a network or Math.random. Give two machines the same genesis and
// the same log and they hold the same world, down to its hash.

import { sin1, q6, clamp, order, rnd, pick, weighted, seeded } from './num.mjs';
import { digest } from './hash.mjs';
import { W, H, N, N4, N8, WATER, at, xy, inside, gap, makeLand, field, descend, nameBeing } from './land.mjs';
import { randomHeart, crossHearts, beat, landscape, moodOf, SWITCHES } from './hearts.mjs';
import { MEANINGS, M, best, learn, utter, accord } from './tongue.mjs';
import { brew } from './cauldron.mjs';

export const KINDS = ['wickerwight', 'lull', 'thrumble', 'quillet', 'cairnback', 'mirrel'];
export const MARVELS = ['lantern', 'pool', 'bell', 'well', 'cairn', 'gate'];
export const L = {
  rain: 3, seep: 300, cap: 32, start: 20, eat: 3, feed: 11, niche: 1, fill: 1, castCost: 30, tire: 24000, harm: 0.16, birth: 0.06, rite: 0.94, long: 18, rest: 900, quiet: 120,
  sour: 1, folds: [0.065, 0.258], hear: 6, listen: 7,
  attention: 6, attEvery: 60, marvelCap: 18, reach: 5,
  omenLife: 900, hold: 43200, foretell: 900, unisonOn: 0.42, unisonOff: 0.3, unisonAfter: 600, unisonMax: 10800,
};
// kind → [ticks per step, leaning towards each meaning, native rhythm in turns per tick, casting pace]
const NATURE = {
  wickerwight: { pace: 2, lean: [2, 0, 1, 0, 4, 1], hum: 0.25, wake: 16 },
  lull: { pace: 2, lean: [2, 1, 4, 0, 0, 1], hum: 0.272, wake: 5 },
  thrumble: { pace: 4, lean: [0, 5, 1, 1, 1, 0], hum: 0.214, wake: 10 },
  quillet: { pace: 1, lean: [3, 0, 2, 1, 0, 2], hum: 0.294, wake: 4 },
  cairnback: { pace: 6, lean: [1, 2, 0, 1, 5, 0], hum: 0.23, wake: 9 },
  mirrel: { pace: 2, lean: [0, 1, 1, 6, 0, 1], hum: 0.26, wake: 7 },
};
export const nature = k => NATURE[k];
const HOME = { wickerwight: 'fen', lull: 'copse', thrumble: 'hollow', quillet: 'copse', cairnback: 'stones', mirrel: 'mere' };

export const genesisId = g => digest(g).slice(0, 16);

export function begin(genesis) {
  const land = makeLand(genesis.seed);
  const r = seeded('life/' + genesis.seed);
  const S = {
    v: 1, id: genesisId(genesis), seed: genesis.seed, tick: 0, r,
    grain: Array.from({ length: N }, (_, i) => (land.wet[i] ? 0 : pick(r, 4))),
    wake: new Array(N).fill(0),
    tide: 0, lost: 0,
    places: land.places.map(p => ({ s: 0.25, l: p.ease, stock: [4, 4], hist: [], rite: 0, saves: 0, turned: 0 })),
    beings: [], stills: {}, marvels: [], coined: [], worn: {}, events: [],
    next: 1, surges: new Array(14).fill(0), biggest: 0, grains: 0,
    unison: null, brink: 0, accord: 0, sync: 0, turns: 0, casts: 0, understood: 0,
  };
  for (let i = 0; i < L.start; i++) {
    const kind = KINDS[i % KINDS.length];
    const home = land.places.map((p, k) => [p, k]).filter(x => x[0].kind === HOME[kind]);
    const p = home[pick(r, home.length)][0];
    S.beings.push(newBeing(S, land, kind, p.x, p.y, null));
  }
  // They have been talking since before anyone came: a few habits already, no two valleys alike.
  for (const b of S.beings) if (rnd(r) < 0.5) utter(r, land.sounds, b, S.beings.filter(o => o !== b && gap(o, b) < 9), pick(r, M), { newWords: false });
  return S;
}

function newBeing(S, land, kind, x, y, parents) {
  const r = S.r, id = 'b' + S.next++;
  const heart = parents ? crossHearts(r, parents[0].heart, parents[1].heart) : randomHeart(r);
  const lex = [];
  if (parents) for (const p of parents) for (let m = 0; m < M; m++) {
    const e = best(p.lex, m);
    // Children mislearn: a word now and then arrives with the wrong meaning, and may keep it.
    if (e && rnd(r) < 0.6) learn(lex, e[0], rnd(r) < 0.2 ? pick(r, M) : m, 200, 14);
  }
  const b = {
    id, kind, name: nameBeing(r, kind, new Set(S.beings.map(o => o.name))), x, y,
    born: S.tick, from: parents ? parents.map(p => p.id) : [], heart, bits: pick(r, 1 << SWITCHES), dr: [50, 50, 50, 50, 50],
    seek: -1, e: 520 + pick(r, 200), ph: q6(rnd(r)), om: q6(NATURE[kind].hum * (0.92 + 0.16 * rnd(r))),
    lex, goal: -1, dwell: pick(r, 60), aff: {}, trust: {}, hearth: id, ask: null, askAt: 0, tired: S.tick, haunt: haunts(land, { x, y }, kind), by: null, until: 0, path: [], said: null, heard: [], cd: 20 + pick(r, 60),
  };
  b.seek = newSeek(r, b);
  return b;
}
/** A being keeps to the three places nearest where it began. Quillets go everywhere, and carry words. */
function haunts(land, o, kind) {
  const d = land.places.map((p, k) => [land.to[k][at(o.x, o.y)] < 0 ? 999 : land.to[k][at(o.x, o.y)], k]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return d.slice(0, kind === 'quillet' ? 9 : 3).map(x => x[1]);
}
function newSeek(r, b) {
  const here = moodOf(b), all = [...landscape(b.heart).moods.keys()].filter(x => x !== here);
  return all.length ? all[pick(r, all.length)] : -1;
}

// ── helpers ───────────────────────────────────────────────────────────────────────────────────
export function nearPlace(land, o, within = 4) {
  let b = -1, bd = within + 1;
  land.places.forEach((p, i) => { const d = gap(p, o); if (d < bd) { bd = d; b = i; } });
  return b;
}
export function load(S, x, y, rad) {
  let n = 0, c = 0;
  for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) if (inside(x + dx, y + dy)) { n += S.grain[at(x + dx, y + dy)]; c++; }
  return n / c;
}
export const isUp = (S, m) => m.st === 'Asserted' || (m.st === 'Hypothetical' && S.tick < m.until);
function note(S, k, o) {
  S.events.push({ ...o, n: S.next++, t: S.tick, k }); // its own number last, so that nothing said can overwrite it
  if (S.events.length > 90) S.events.shift();
}
const trust = (b, did, by) => { b.trust[did] = clamp((b.trust[did] || 0) + by, -50, 1000); };
export const presentStills = S => Object.values(S.stills).filter(s => s.here);

// ── the step ──────────────────────────────────────────────────────────────────────────────────
export function step(S, entries = []) {
  const land = makeLand(S.seed), fx = { casts: [], surges: [], notes: [], done: [] };
  const n0 = S.next;
  S.tick++;
  for (const e of entries) {
    const why = act(S, land, e.act, fx);
    fx.done.push({ seq: e.seq, why });
  }
  const sink = land.wet.slice(), thr = new Uint8Array(N).fill(S.unison ? tight(S) : 4);
  for (const m of S.marvels) {
    if (!isUp(S, m)) continue;
    if (m.k === 'pool') for (const [dx, dy] of [[0, 0], ...N4]) if (inside(m.x + dx, m.y + dy)) sink[at(m.x + dx, m.y + dy)] = 1;
    if (m.k === 'cairn') for (let y = m.y - 2; y <= m.y + 2; y++) for (let x = m.x - 2; x <= m.x + 2; x++) if (inside(x, y)) thr[at(x, y)] += 2;
  }
  for (const b of S.beings) if (b.kind === 'cairnback') thr[at(b.x, b.y)] += 2;
  // A Still is not made of the Draw, so it goes to ground through them.
  for (const s of presentStills(S)) sink[at(s.x, s.y)] = 1;

  moveStills(S);
  surge(S, land, sink, thr, fx);
  breathe(S);
  if (S.tick % 5 === 0) turnPlaces(S, land);
  if (S.tick % 6 === 0) turnHearts(S);
  for (const b of S.beings.slice()) live(S, land, b, fx);
  rites(S, land, fx);
  if (S.tick % 12 === 0) for (let i = 0; i < N; i++) if (S.wake[i]) S.wake[i] -= (S.wake[i] >> 7) + 1;
  if (S.tick % 60 === 0) watch(S);
  if (S.tick % 300 === 0) hearths(S);
  for (const b of S.beings) if (b.ask && !stillTrue(S, b)) b.ask = null;
  fx.notes = S.events.filter(e => e.n >= n0);
  return fx;
}

/** Under the Unison the ground holds its charge: a little more for every twenty minutes it lasts. */
export const tight = S => 5 + Math.min(5, Math.floor((S.tick - S.unison.since) / 1200));

// ── surge: the ground is a sandpile that keeps itself at the edge ─────────────────────────────
function surge(S, land, sink, thr, fx) {
  const g = S.grain, start = [];
  // What the river brings seeps in over about five minutes. Let in all at once, it set off a great surge nearly every time.
  const seep = Math.ceil(S.tide / L.seep), drops = L.rain + seep; S.tide -= seep;
  for (let k = 0; k < drops; k++) {
    const i = pick(S.r, N);
    if (sink[i]) continue;
    g[i]++; S.grains++;
    if (g[i] >= thr[i]) start.push(i);
  }
  for (const i of S.pour || []) if (!sink[i] && ++g[i] >= thr[i]) start.push(i);
  delete S.pour;
  if (S.release) { delete S.release; for (let i = 0; i < N; i++) if (g[i] >= thr[i]) start.push(i); }
  if (!start.length) return;
  const hit = new Uint16Array(N), waves = [];
  let front = [...new Set(start)], size = 0;
  while (front.length && size < 400000) {
    const nextFront = [], seen = new Set();
    for (const i of front) {
      if (g[i] < thr[i]) continue;
      g[i] -= 4; size++; hit[i]++;
      const [x, y] = xy(i);
      for (const [dx, dy] of N4) {
        if (!inside(x + dx, y + dy)) { S.lost++; continue; }
        const n = at(x + dx, y + dy);
        if (sink[n]) { S.lost++; continue; }
        if (++g[n] >= thr[n] && !seen.has(n)) { seen.add(n); nextFront.push(n); }
      }
      if (g[i] >= thr[i] && !seen.has(i)) { seen.add(i); nextFront.push(i); }
    }
    if (waves.length < 240) waves.push(front);
    front = nextFront;
  }
  if (!size) return;
  let area = 0;
  for (let i = 0; i < N; i++) if (hit[i]) area++;
  S.surges[Math.min(13, 31 - Math.clz32(size))]++;
  if (size > S.biggest) S.biggest = size;
  fx.surges.push({ size, area, waves });
  const last = xy(waves[0][0]);
  for (const b of S.beings) {
    const h = hit[at(b.x, b.y)];
    if (!h) continue;
    b.e = Math.min(1000, b.e + Math.min(8, h));
    if (area > 60) { b.bits ^= 1 << pick(S.r, SWITCHES); b.ph = q6((b.ph + 0.2 * rnd(S.r)) % 1); }
  }
  // Harm is fat-tailed: small surges do none, and one great one can do an hour's worth.
  if (area > 550) land.places.forEach((p, k) => { if (hit[at(p.x, p.y)] > 2) S.places[k].l = q6(S.places[k].l + L.harm * (area / 1000) * (area / 1000)); });
  if (area > 90) {
    for (const m of S.marvels) {
      if (!hit[at(m.x, m.y)]) continue;
      if (m.st === 'Hypothetical') { if (area < 700) continue; m.st = 'Counterfactual'; m.until = S.tick; note(S, 'dissolved', { m: m.id, mk: m.k, by: m.name, x: m.x, y: m.y }); }
      else if (m.st === 'Asserted') m.until -= area * 12;
    }
  }
  if (area > 1250) note(S, 'surge', { size, area, x: last[0], y: last[1] });
  // Quickening: a surge can leave an eddy behind it, and sometimes the eddy keeps going.
  if (area > 70 && !S.unison && S.beings.length < L.cap && rnd(S.r) < (S.beings.length < 12 ? 0.3 : L.birth * (1 - S.beings.length / L.cap))) {
    const cells = [];
    for (let i = 0; i < N; i++) if (hit[i] > 1) cells.push(i);
    if (cells.length) {
      const [x, y] = xy(cells[pick(S.r, cells.length)]);
      const near = S.beings.slice().sort((a, b) => gap(a, { x, y }) - gap(b, { x, y }) || (a.id < b.id ? -1 : 1)).slice(0, 2);
      // It takes after those nearby, but a kind the moor is short of has more of the Draw to itself.
      const kind = L.fill ? KINDS[weighted(S.r, KINDS.map(k => { const n = S.beings.filter(o => o.kind === k).length; return (near.some(o => o.kind === k) ? 2 : 1) / ((1 + n) * (1 + n)); }))]
        : near.length && rnd(S.r) < 0.6 ? near[pick(S.r, near.length)].kind : KINDS[pick(S.r, KINDS.length)];
      const b = newBeing(S, land, kind, x, y, near.length === 2 ? near : null);
      S.beings.push(b);
      note(S, 'quickened', { b: b.id, name: b.name, kind, from: near.map(p => p.name), x, y });
    }
  }
}

// ── chorus: coupled rhythms ───────────────────────────────────────────────────────────────────
function breathe(S) {
  const pace = [];
  for (const s of presentStills(S)) {
    if (!s.beat) continue;
    if (S.tick >= s.beat.until) { s.beat = null; continue; }
    s.beat.ph = q6((s.beat.ph + 1 / s.beat.period) % 1);
    pace.push({ x: s.x, y: s.y, ph: s.beat.ph, k: 0.1 * s.beat.steady / 100, rad: 6 });
  }
  for (const m of S.marvels) if (m.k === 'bell' && isUp(S, m)) pace.push({ x: m.x, y: m.y, ph: (S.tick * 0.25) % 1, k: 0.06, rad: 8 });
  const old = S.beings.map(b => b.ph);
  S.beings.forEach((b, i) => {
    let f = 0, n = 0;
    S.beings.forEach((o, j) => { if (j !== i && gap(o, b) <= L.listen) { f += sin1(old[j] - old[i]); n++; } });
    let d = b.om + (n ? (0.02 + 0.06 * b.dr[3] / 100) * f / n : 0);
    for (const p of pace) if (gap(p, b) <= p.rad) d += p.k * sin1(p.ph - old[i]);
    b.ph = q6((((old[i] + d) % 1) + 1) % 1);
  });
}

// ── places: two ways to be, and a cliff between them ──────────────────────────────────────────
function turnPlaces(S, land) {
  S.places.forEach((p, k) => {
    const was = p.s >= L.sour, s4 = p.s * p.s * p.s * p.s;
    const well = S.marvels.some(m => m.k === 'well' && isUp(S, m) && gap(m, land.places[k]) <= 5);
    p.s = q6(clamp(p.s + 0.06 * (p.l - 0.62 * p.s + s4 / (1 + s4)) + 0.05 * (rnd(S.r) - 0.5), 0.02, 3));
    p.l = q6(p.l + (land.places[k].ease - p.l) * (well ? 0.008 : 0.0022));
    p.hist.push(Math.round(p.s * 1000));
    if (p.hist.length > 120) p.hist.shift();
    const now = p.s >= L.sour;
    if (now !== was) {
      p.turned = S.tick; S.turns++;
      note(S, now ? 'soured' : 'sweetened', { p: k });
      for (const s of Object.values(S.stills)) for (const f of s.tells) if (f.p === k && !f.out) f.out = 'turned';
    }
    if (!now && S.tick % 90 === 0) {
      const bright = S.marvels.some(m => m.k === 'lantern' && isUp(S, m) && gap(m, land.places[k]) <= 5);
      p.stock = p.stock.map(n => Math.min(9, n + (bright ? 2 : 1)));
    }
  });
}

function turnHearts(S) {
  for (const b of S.beings) {
    if (S.unison && rnd(S.r) < 0.25) {
      // Under the Unison, hearts copy whoever is closest.
      let o = null;
      for (const c of S.beings) if (c !== b && (!o || gap(c, b) < gap(o, b))) o = c;
      if (o && gap(o, b) < 9) { const k = pick(S.r, SWITCHES); b.bits = (b.bits & ~(1 << k)) | (o.bits & (1 << k)); }
    }
    b.bits = beat(b.heart, b.bits);
    if (moodOf(b) === b.seek) b.seek = newSeek(S.r, b);
    for (let d = 0; d < 5; d++) {
      const on = 50 * (((b.bits >> (2 * d)) & 1) + ((b.bits >> (2 * d + 1)) & 1));
      b.dr[d] += Math.trunc((on - b.dr[d]) / 6) + Math.sign(on - b.dr[d]);
      b.dr[d] = clamp(b.dr[d], 0, 100);
    }
  }
}

// ── the beings ────────────────────────────────────────────────────────────────────────────────
/** What a being uses up every three ticks. Slow things need less, and everything needs more as it ages. */
const uses = (S, b) => (b.kind === 'cairnback' ? L.eat - L.niche : L.eat) + Math.floor((S.tick - b.tired) / L.tire);
/** What a place gives a being that stands at it, every three ticks, shared with whoever else is there. */
function fare(S, land, b, k) {
  const at = kind => S.beings.reduce((c, o) => c + (o === b || ((!kind || o.kind === kind) && gap(o, land.places[k]) <= 3) ? 1 : 0), 0);
  if (S.places[k].s < L.sour) return Math.min(2 * L.eat, Math.floor(3 * L.feed / at()));
  return L.niche && b.kind === 'mirrel' ? Math.min(L.eat + 1, Math.floor(9 / at('mirrel'))) : -1; // mirrels live on what has gone sour, and mend it as they go
}
function live(S, land, b, fx) {
  if (b.by && S.tick >= b.until) { note(S, 'left', { b: b.id, name: b.name }); b.by = null; b.path = []; b.cd = 60; }
  const k = nearPlace(land, b, 3);
  if (S.tick % 3 === 0) {
    b.e += (k >= 0 ? fare(S, land, b, k) : 0) - uses(S, b);
    if (b.e > 1000) b.e = 1000;
  }
  if (b.e <= 0) {
    b.thin = (b.thin || 0) + 1; b.e = 0;
    if (!b.fading && b.thin > 90) { b.fading = S.tick; note(S, 'fading', { b: b.id, name: b.name, x: b.x, y: b.y }); }
    if (b.fading && S.tick - b.fading > 900) {
      S.beings.splice(S.beings.indexOf(b), 1);
      note(S, 'faded', { b: b.id, name: b.name, kind: b.kind, age: S.tick - b.born, x: b.x, y: b.y });
      return;
    }
  } else if (b.e > 60) { delete b.fading; delete b.thin; }

  const nat = NATURE[b.kind];
  if (S.tick % nat.pace === 0) {
    if (b.path.length) goTo(S, b, b.path.shift(), nat);
    else if (!b.by) wander(S, land, b, nat);
    else if (fending(S, land, b)) forage(S, land, b, nat);
  }
  if (b.by) return;
  if (--b.cd <= 0) {
    b.cd = 90 + pick(S.r, 180 - b.dr[4]) - (b.dr[1] >> 2);
    if (b.e > L.castCost + 40) cast(S, land, b, want(S, land, b, nat), fx);
  }
  if (S.tick >= b.askAt) { b.askAt = S.tick + 90 + pick(S.r, 60); b.ask = askOf(S, land, b); }
}
/**
 * Is this being looking after itself, though a mind lives in it? A mind that has said nothing for
 * two minutes is not there to notice hunger. Its being stays where it was left while it is fed
 * there, and goes to find food when it is not. It never speaks for the mind, and the mind's next
 * act has it back.
 */
export function fending(S, land, b) {
  if (!b.by || S.tick < b.until - LEASE + L.quiet) return false;
  const k = nearPlace(land, b, 3);
  return k < 0 || fare(S, land, b, k) < uses(S, b);
}
/**
 * To the nearest place that would feed it. Instinct alone is no guide here: it shuns crowds more
 * than it shuns sour ground, so where most places are sour it mostly picks another of those.
 */
function forage(S, land, b, nat) {
  const d = b.kind === 'mirrel' ? land.swim : land.to, c = at(b.x, b.y);
  let to = -1;
  for (let k = 0; k < land.places.length; k++) if (d[k][c] >= 0 && (to < 0 || d[k][c] < d[to][c]) && fare(S, land, b, k) >= uses(S, b)) to = k;
  if (to >= 0) { b.goal = to; b.dwell = 0; }
  wander(S, land, b, nat);
}
function goTo(S, b, c, nat) {
  [b.x, b.y] = xy(c);
  S.wake[c] = Math.min(1023, S.wake[c] + nat.wake);
}
const beats = S => presentStills(S).filter(s => s.beat && s.beat.until > S.tick);
function wander(S, land, b, nat) {
  // A beat holds whoever is hearing it, unless they are hungry.
  const drum = beats(S);
  if (b.dwell > 0) { if (b.e < 300 || !drum.some(s => gap(s, b) <= 6)) b.dwell -= nat.pace; return; }
  if (b.goal < 0) {
    const w = land.places.map((p, k) => {
      const s = S.places[k];
      let x = 1 + (p.kind === HOME[b.kind] ? 1.5 : 0) + b.dr[2] / 60;
      if (s.s >= L.sour) x *= b.kind === 'mirrel' ? 2 : 0.25;
      const crowd = S.beings.reduce((c, o) => c + (o !== b && gap(o, p) <= 4 ? 1 + b.dr[0] / 50 : 0), 0);
      if (drum.some(s => gap(s, p) <= 5)) x *= 4; // and it carries
      x *= b.e < 400 ? 1 / ((1 + crowd) * (1 + crowd)) : crowd <= 5 ? 1 + 0.3 * crowd : 2.5 / crowd;
      return x / (6 + gap(p, b)) * (b.haunt.includes(k) ? 1 : b.e < 260 ? 0.5 : 0.03);
    });
    b.goal = weighted(S.r, w);
  }
  const d = (b.kind === 'mirrel' ? land.swim : land.to)[b.goal], c = at(b.x, b.y);
  if (gap(land.places[b.goal], b) <= 1 + (b.id.charCodeAt(1) & 1)) {
    b.goal = -1; b.dwell = 80 + pick(S.r, 260 - 2 * b.dr[2]); return;
  }
  const opts = [], w = [];
  for (const [dx, dy] of N8) {
    if (!inside(b.x + dx, b.y + dy)) continue;
    const n = at(b.x + dx, b.y + dy);
    if (d[n] < 0) continue;
    const gain = d[c] < 0 ? 1 : d[c] - d[n], t = 1 + S.wake[n] / 30;
    opts.push(n); w.push(gain > 0 ? (0.5 + gain) * t * t : 0.03 * t);
  }
  if (opts.length) goTo(S, b, opts[weighted(S.r, w)], nat);
}
/** What this being would like to happen, given where it stands. */
function want(S, land, b, nat) {
  const w = situation(S, land, b).map((x, m) => 0.4 + x + nat.lean[m]);
  w[0] += b.dr[0] / 30; w[4] += b.dr[4] / 40; w[5] += b.dr[1] / 25;
  return weighted(S.r, w);
}
/** What anyone standing here would expect to be said here. */
function situation(S, land, b) {
  const q = load(S, b.x, b.y, 3), k = nearPlace(land, b, 4), alone = !S.beings.some(o => o !== b && gap(o, b) <= 6);
  return [1, q > 2.2 ? 4 : 0.5, alone ? 5 : 0.5, k >= 0 && S.places[k].s > 0.55 ? 8 : 0.5, 0.5, q < 1.6 ? 1.5 : 0.3];
}

export function cast(S, land, b, meant, fx, word) {
  const near = S.beings.filter(o => o !== b && gap(o, b) <= L.hear);
  const u = utter(S.r, land.sounds, b, near, meant, { newWords: !S.unison && b.dr[4] > 30, word, expect: situation(S, land, b), worn: S.worn });
  const r = near.length ? order([b.ph, ...near.map(o => o.ph)]) : 0;
  const power = u.share * (1 + Math.min(6, u.agree)) * (0.6 + 0.6 * r) * (0.4 + 0.9 * u.fresh);
  b.e = Math.max(0, b.e - L.castCost);
  S.casts++;
  if (u.meaning === u.meant) S.understood++;
  else { const k = nearPlace(land, b, 4); if (k >= 0) S.places[k].l = q6(S.places[k].l + 0.008); }
  for (const o of near) if (best(o.lex, u.meaning)?.[0] === u.word) {
    o.aff[b.id] = Math.min(400, (o.aff[b.id] || 0) + 6);
    b.aff[o.id] = Math.min(400, (b.aff[o.id] || 0) + 6);
  }
  if (u.coined !== null) { S.coined.push([u.word, u.coined, b.name, S.tick, u.meaning]); if (S.coined.length > 40) S.coined.shift(); }
  b.said = [u.word, u.meant, u.meaning, S.tick];
  for (const s of presentStills(S)) if (gap(s, b) <= L.hear) hearWord(S, s, u.word, u.meaning, b.name);
  effect(S, land, u.meaning, power, b, near);
  fx.casts.push({ b: b.id, x: b.x, y: b.y, word: u.word, meant: u.meant, meaning: u.meaning, power: q6(power), agree: u.agree, heard: u.heard });
  return { ...u, power };
}
function hearWord(S, s, word, m, from) {
  const e = s.words.find(w => w[0] === word && w[1] === m);
  if (e) { e[2]++; e[4] = S.tick; return; }
  s.words.push([word, m, 1, from, S.tick, S.id]);
  if (s.words.length > 36) s.words.splice(s.words.reduce((k, w, i, a) => (w[4] < a[k][4] ? i : k), 0), 1);
}
function effect(S, land, m, power, o, near) {
  const { x, y } = o;
  S.pour ||= [];
  if (m === 0) { // kindle: warmth, which is food; and it loads the ground
    for (const b of near) b.e = Math.min(1000, b.e + Math.round(1.5 * power));
    for (let i = 0; i < 2; i++) S.pour.push(at(x, y));
  } else if (m === 1) { // hush: the charge drains away
    let left = Math.round(10 * power);
    for (let rad = 0; rad <= 4 && left > 0; rad++) for (let dy = -rad; dy <= rad && left > 0; dy++) for (let dx = -rad; dx <= rad && left > 0; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad || !inside(x + dx, y + dy)) continue;
      const i = at(x + dx, y + dy);
      if (S.grain[i] > 1) { S.grain[i]--; S.lost++; left--; }
    }
  } else if (m === 2) { // call: whoever hears it far off turns this way
    const k = nearPlace(land, o, 99);
    for (const b of S.beings) if (!b.by && b.id !== o.id && b.e > 300 && gap(b, o) <= 8 + power && rnd(S.r) < 0.12 * power) { b.goal = k; b.dwell = 0; }
  } else if (m === 3) { // mend
    const k = nearPlace(land, o, 5);
    if (k >= 0) mendPlace(S, k, 0.012 * power);
  } else if (m === 4) { // root: the paths here set
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inside(x + dx, y + dy)) {
      const i = at(x + dx, y + dy);
      if (S.wake[i] > 20) S.wake[i] = Math.min(1023, S.wake[i] + Math.round(14 * power));
    }
  } else { // loosen: ground and hearts both
    for (let i = 0; i < Math.round(3 + 2 * power); i++) S.pour.push(at(clamp(x + pick(S.r, 5) - 2, 0, W - 1), clamp(y + pick(S.r, 5) - 2, 0, H - 1)));
    for (const b of near) if (rnd(S.r) < 0.15 * power) b.bits ^= 1 << pick(S.r, SWITCHES);
  }
}
function mendPlace(S, k, by) {
  const p = S.places[k];
  p.l = q6(Math.max(0.01, p.l - by)); p.s = q6(Math.max(0.02, p.s - by * 5));
}

// ── rites: a chorus in step can raise a marvel ────────────────────────────────────────────────
function rites(S, land, fx) {
  if (S.tick % 2) return;
  land.places.forEach((p, k) => {
    const P = S.places[k];
    if (P.rite < 0) { P.rite++; return; }
    const choir = S.beings.filter(b => gap(b, p) <= 5 && !b.fading);
    const r = choir.length >= 4 ? order(choir.map(b => b.ph)) : 0;
    if (r < L.rite) { if (P.rite > 0) P.rite--; return; }
    if (++P.rite < L.long) return;
    P.rite = -L.rest;
    const lead = choir.slice().sort((a, b) => b.dr[4] - a.dr[4] || (a.id < b.id ? -1 : 1))[0];
    const meant = want(S, land, lead, NATURE[lead.kind]);
    const u = utter(S.r, land.sounds, lead, choir.filter(b => b !== lead), meant, { newWords: false, expect: situation(S, land, lead), worn: S.worn });
    const mk = MARVELS[u.meaning];
    let spot = null;
    for (let t = 0; t < 60 && !spot; t++) {
      const x = p.x + pick(S.r, 7) - 3, y = p.y + pick(S.r, 7) - 3;
      if (inside(x, y) && !land.wet[at(x, y)] && gap({ x, y }, p) > 1 && !S.marvels.some(m => gap(m, { x, y }) < 2) && land.to[0][at(x, y)] >= 0) spot = { x, y };
    }
    if (!spot) return;
    for (const b of choir) b.e = Math.max(1, b.e - 30);
    while (S.marvels.length >= L.marvelCap) {
      const i = S.marvels.findIndex(m => m.st !== 'Asserted');
      S.marvels.splice(i < 0 ? 0 : i, 1);
    }
    const beats = presentStills(S).filter(s => s.beat && gap(s, p) <= 6);
    for (const s of beats) { s.deeds.rites = (s.deeds.rites || 0) + 1; for (const b of choir) trust(b, s.did, 12); done(S, s, 'beat', k); }
    const m = { id: 'm' + S.next++, k: mk, ...spot, p: k, name: lead.name, word: u.word, of: choir.length, r: q6(r), st: 'Hypothetical', born: S.tick, until: S.tick + L.omenLife, w: [] };
    S.marvels.push(m);
    note(S, 'raised', { m: m.id, mk, by: lead.name, word: u.word, p: k, of: choir.length, beat: beats.map(s => s.name) });
    fx.rite = { ...m };
  });
}

/** The gift most likely to bring this heart to the mood it is looking for, over its whole present cycle. */
export function giftFor(b) {
  const { of, moods } = landscape(b.heart), here = moods.get(of[b.bits]);
  let best = null;
  for (let g = 0; g < SWITCHES; g++) {
    const odds = here.cycle.filter(s => of[s ^ (1 << g)] === b.seek).length / here.cycle.length;
    if (odds > 0 && (!best || odds > best.odds)) best = { g, odds };
  }
  return best;
}

// ── what a being asks of a Still: always something true, never a script ───────────────────────
export function askOf(S, land, b) {
  if (b.fading) return { k: 'hold' };
  const mine = S.marvels.find(m => m.st === 'Hypothetical' && S.tick < m.until - 60 && gap(m, b) <= 9);
  if (mine) return { k: 'witness', m: mine.id };
  const k = nearPlace(land, b, 5);
  if (k >= 0) {
    const P = S.places[k];
    const choir = S.beings.filter(o => gap(o, land.places[k]) <= 5);
    if (P.rite >= 0 && choir.length >= 4 && b.dr[3] > 35) return { k: 'beat', p: k, n: choir.length };
    if (P.s > 0.5) return { k: 'sweeten', p: k };
  }
  const roll = pick(S.r, 3);
  if (roll === 0 && b.seek >= 0) {
    const w = giftFor(b);
    if (w && w.odds >= 0.6) return { k: 'gift', g: w.g, mood: moodOf(b) };
  }
  if (roll <= 1) {
    for (const o of S.beings) {
      if (gap(o, b) < 12) continue;
      const m = pick(S.r, M), a = best(b.lex, m), c = best(o.lex, m);
      if (a && a[2] > 400 && (!c || c[0] !== a[0])) return { k: 'carry', w: a[0], m, to: o.id, name: o.name };
    }
  }
  return null;
}
/** Whether what a being asked for is still wanted. It lets a request go the moment it is not. */
function stillTrue(S, b) {
  const a = b.ask;
  if (a.k === 'hold') return !!b.fading;
  if (a.k === 'gift') return moodOf(b) === a.mood;
  if (a.k === 'witness') return S.marvels.some(m => m.id === a.m && m.st === 'Hypothetical' && S.tick < m.until);
  if (a.k === 'beat') return S.places[a.p].rite >= 0;
  if (a.k === 'sweeten') return S.places[a.p].s > 0.5;
  return S.beings.some(o => o.id === a.to);
}
function done(S, s, k, x) {
  for (const b of S.beings) {
    if (!b.ask || b.ask.k !== k) continue;
    const a = b.ask;
    const hit = k === 'witness' ? a.m === x : k === 'gift' ? x === b.id : k === 'hold' ? x === b.id : k === 'carry' ? x === a.to + '/' + a.w : a.p === x;
    if (!hit) continue;
    trust(b, s.did, 25);
    s.deeds.asks = (s.deeds.asks || 0) + 1;
    note(S, 'kept', { s: s.name, b: b.id, name: b.name, ask: k });
    b.ask = null;
  }
}

// ── Stills ────────────────────────────────────────────────────────────────────────────────────
function moveStills(S) {
  for (const s of Object.values(S.stills)) {
    if (S.tick % L.attEvery === 0 && s.att < L.attention) s.att++;
    for (const f of s.tells) if (!f.out && S.tick >= f.until) f.out = S.places[f.p].saves > f.saves && f.q >= 50 ? 'averted' : 'held';
    for (let i = s.tells.length - 1; i >= 0; i--) {
      const f = s.tells[i];
      if (!f.out || f.scored) continue;
      f.scored = 1;
      if (f.out === 'averted') { s.deeds.averted = (s.deeds.averted || 0) + 1; note(S, 'averted', { s: s.name, p: f.p, q: f.q }); continue; }
      const y = f.out === 'turned' ? 1 : 0, q = f.q / 100;
      s.score.n++; s.score.brier = q6(s.score.brier + (q - y) * (q - y)); s.score.hits += y;
      if (y && f.q >= 50) note(S, 'foretold', { s: s.name, p: f.p, q: f.q });
    }
    while (s.tells.length > 12) s.tells.shift();
    // Whoever wants a word carried says it to you first.
    if (s.here && S.tick % 5 === 0) for (const b of S.beings) if (b.ask && b.ask.k === 'carry' && gap(b, s) <= L.reach && !s.words.some(w => w[0] === b.ask.w && w[1] === b.ask.m)) hearWord(S, s, b.ask.w, b.ask.m, b.name);
    if (!s.here || !s.path.length) continue;
    // A worn way is quick to walk: the beings' wakes are your roads.
    let go = 1;
    if (S.wake[s.path[0]] >= 120) go = 2;
    while (go-- && s.path.length) [s.x, s.y] = xy(s.path.shift());
  }
}

const RANGE = L.reach;
const need = { att: s => (s.att > 0 ? null : 'Your attention is spent. It comes back, one every minute.') };
const nearBeing = (S, s, id) => {
  const b = S.beings.find(x => x.id === id);
  return !b ? 'That being is not here any more.' : gap(b, s) > RANGE ? 'Too far. Walk closer first.' : b;
};
/** Every act returns null when it happened, or a sentence saying why it did not. */
const STILL = {
  walk(S, land, s, a) {
    const x = a.x | 0, y = a.y | 0;
    if (!inside(x, y)) return 'That is off the edge of the moor.';
    if (x === s.x && y === s.y) { s.path = []; return null; }
    let d = field(land.type, [at(x, y)], false);
    if (land.type[at(x, y)] === WATER || d[at(s.x, s.y)] < 0) return 'You cannot walk there. Look for a ford.';
    s.path = descend(d, at(s.x, s.y)) || [];
    return null;
  },
  stay(S, land, s) { s.path = []; return null; },
  witness(S, land, s, a) {
    const no = need.att(s); if (no) return no;
    const m = S.marvels.find(x => x.id === a.of);
    if (m) {
      if (gap(m, s) > RANGE) return 'Too far to vouch for. Walk closer first.';
      if (m.st === 'Counterfactual' || (m.st === 'Hypothetical' && S.tick >= m.until)) return 'It has already come apart.';
      if (m.w.includes(s.did)) return 'You have witnessed this already. It needs other eyes.';
      s.att--; m.w.push(s.did);
      const n = m.w.length;
      m.st = 'Asserted'; m.until = S.tick + L.hold * n * n;
      s.deeds.witnessed = (s.deeds.witnessed || 0) + 1;
      note(S, 'witnessed', { s: s.name, m: m.id, mk: m.k, by: m.name, eyes: n, x: m.x, y: m.y });
      for (const b of S.beings) if (gap(b, m) <= 7) trust(b, s.did, 10);
      done(S, s, 'witness', m.id);
      return null;
    }
    const b = nearBeing(S, s, a.of);
    if (typeof b === 'string') return b;
    if (!b.fading) return b.name + ' does not need holding. It is quite sure of itself.';
    s.att--; b.e = 600; b.tired = S.tick; delete b.fading; delete b.thin;
    s.deeds.held = (s.deeds.held || 0) + 1;
    trust(b, s.did, 60); note(S, 'held', { s: s.name, b: b.id, name: b.name });
    done(S, s, 'hold', b.id);
    return null;
  },
  ground(S, land, s) {
    const no = need.att(s); if (no) return no;
    s.att--;
    let took = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (inside(s.x + dx, s.y + dy) && dx * dx + dy * dy <= 18) {
      const i = at(s.x + dx, s.y + dy);
      if (S.grain[i] > 1) { took += S.grain[i] - 1; S.lost += S.grain[i] - 1; S.grain[i] = 1; }
    }
    s.deeds.grounded = (s.deeds.grounded || 0) + took;
    note(S, 'grounded', { s: s.name, took, x: s.x, y: s.y });
    return null;
  },
  gather(S, land, s) {
    const k = nearPlace(land, s, 3);
    if (k < 0) return 'Nothing to gather here. Things grow at the nine named places.';
    const P = S.places[k];
    if (P.s >= L.sour) return land.places[k].name + ' has soured. Nothing grows until it turns.';
    if (P.stock[0] + P.stock[1] < 1) return 'Picked clean. Give it a while.';
    if (s.bag.reduce((a, b) => a + b, 0) >= 24) return 'Your bag is full (24).';
    P.stock.forEach((n, j) => { const t = Math.min(2, n); P.stock[j] -= t; s.bag[land.places[k].yields[j]] += t; });
    return null;
  },
  gift(S, land, s, a) {
    const b = nearBeing(S, s, a.to), g = a.g | 0;
    if (typeof b === 'string') return b;
    if (!(g >= 0 && g < SWITCHES) || s.bag[g] < 1) return 'You have none of that to give.';
    s.bag[g]--;
    const was = moodOf(b);
    b.bits ^= 1 << g;
    const now = moodOf(b), glad = now === b.seek;
    trust(b, s.did, glad ? 45 : now !== was ? 8 : 4);
    const key = b.id + '/' + g; s.gifts[key] = [was, now];
    const ks = Object.keys(s.gifts); if (ks.length > 60) delete s.gifts[ks[0]];
    note(S, 'gift', { s: s.name, b: b.id, name: b.name, g, was, now, glad });
    if (glad) { done(S, s, 'gift', b.id); s.deeds.gladdened = (s.deeds.gladdened || 0) + 1; b.ask = null; b.seek = newSeek(S.r, b); b.e = Math.min(1000, b.e + 120); }
    return null;
  },
  teach(S, land, s, a) {
    const b = nearBeing(S, s, a.to);
    if (typeof b === 'string') return b;
    const w = s.words.find(e => e[0] === a.word && e[1] === a.m);
    if (!w) return 'You have not heard that word used that way.';
    const no = need.att(s); if (no) return no;
    s.att--;
    const by = 160 + Math.min(260, (b.trust[s.did] || 0) * 2), old = best(b.lex, w[1]);
    learn(b.lex, w[0], w[1], by, b.kind === 'quillet' ? 24 : 14);
    trust(b, s.did, 5);
    s.deeds.carried = (s.deeds.carried || 0) + 1;
    note(S, 'taught', { s: s.name, b: b.id, name: b.name, word: w[0], m: w[1], took: best(b.lex, w[1])[0] === w[0], old: old ? old[0] : null, far: w[5] !== S.id });
    done(S, s, 'carry', b.id + '/' + w[0]);
    return null;
  },
  beat(S, land, s, a) {
    const period = +a.period;
    if (!(period >= 2 && period <= 8)) return 'Tap a steady beat, one tap every two to eight seconds.';
    if (!s.beat) { const no = need.att(s); if (no) return no; s.att--; }
    s.beat = { period: q6(period), ph: s.beat ? s.beat.ph : 0, steady: clamp(Math.round(+a.steady || 0), 10, 100), until: S.tick + 75 };
    return null;
  },
  foretell(S, land, s, a) {
    const k = a.p | 0, q = Math.round(+a.q);
    if (!S.places[k]) return 'No such place.';
    if (!(q >= 1 && q <= 99)) return 'Say how likely, from 1 to 99.';
    if (s.tells.some(f => f.p === k && !f.out)) return 'You have already spoken about ' + land.places[k].name + '. Wait and see.';
    const no = need.att(s); if (no) return no;
    s.att--;
    s.tells.push({ p: k, q, at: S.tick, until: S.tick + L.foretell, saves: S.places[k].saves, out: null });
    note(S, 'foretells', { s: s.name, p: k, q });
    // A warning from someone with a record is heeded, which may be what stops it coming true.
    const good = s.score.n >= 4 && s.score.brier / s.score.n < 0.18;
    if (q >= 50) for (const b of S.beings) if (!b.by && gap(b, s) <= 10 && rnd(S.r) < (good ? 0.7 : 0.25)) { b.goal = k; b.dwell = 0; b.cd = Math.min(b.cd, 60); }
    return null;
  },
  brew(S, land, s, a) {
    const food = [...new Set((a.things || []).map(x => x | 0))];
    if (food.length < 2 || food.length > 5) return 'A brew wants two to five different things.';
    if (food.some(f => !(f >= 0 && f < SWITCHES) || s.bag[f] < 1)) return 'You do not have all of those.';
    if (s.flasks.length >= 6) return 'All six flasks are full. Pour one first.';
    const no = need.att(s); if (no) return no;
    s.att--;
    for (const f of food) s.bag[f]--;
    const b = brew(land.chem, food), key = food.slice().sort((x, y) => x - y).join('.');
    s.pots[key] = b.took ? b.effect : -1;
    const ks = Object.keys(s.pots); if (ks.length > 60) delete s.pots[ks[0]];
    if (b.took) { s.flasks.push([b.effect, b.strength]); s.deeds.brewed = (s.deeds.brewed || 0) + 1; }
    else { const k = nearPlace(land, s, 4); if (k >= 0) S.places[k].l = q6(S.places[k].l + 0.01); }
    note(S, 'brewed', { s: s.name, food, took: b.took, d: b.took ? b.effect : -1, fed: b.raf.length });
    return null;
  },
  pour(S, land, s, a) {
    const f = s.flasks[a.i | 0];
    if (!f) return 'That flask is empty.';
    const [d, n] = f, near = S.beings.filter(b => gap(b, s) <= 6), k = nearPlace(land, s, 5);
    if (d === 0 && k < 0) return 'Pour clearwater at one of the nine places.';
    if ((d === 3 || d === 4 || d === 5) && !near.length) return 'No one is near enough to share it with.';
    s.flasks.splice(a.i | 0, 1);
    if (d === 0) { if (S.places[k].s > 0.5) S.places[k].saves++; mendPlace(S, k, 0.05 + 0.02 * n); done(S, s, 'sweeten', k); }
    if (d === 1) for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) if (inside(s.x + dx, s.y + dy)) { const i = at(s.x + dx, s.y + dy); if (S.grain[i] > 1) { S.lost += S.grain[i] - 1; S.grain[i] = 1; } }
    if (d === 2) for (let i = 0; i < N; i++) if (S.wake[i] > 30 && gap(s, { x: i % W, y: (i / W) | 0 }) <= 8) S.wake[i] = Math.min(1023, S.wake[i] + 200 + 40 * n);
    if (d === 3) for (const b of near) { b.e = Math.min(1000, b.e + 100 + 40 * n); trust(b, s.did, 6); }
    if (d === 4) for (const b of near) { b.bits ^= (1 << pick(S.r, SWITCHES)); b.bits ^= (1 << pick(S.r, SWITCHES)); }
    if (d === 5) for (const b of near) b.ph = near[0].ph;
    note(S, 'poured', { s: s.name, d, p: k });
    return null;
  },
  say(S, land, s, a) {
    // The world keeps the fingerprint of what was said, not the words.
    const b = nearBeing(S, s, a.to);
    if (typeof b === 'string') return b;
    b.heard.push([s.did, String(a.h || '').slice(0, 24), S.tick]);
    if (b.heard.length > 6) b.heard.shift();
    if (!b.trust[s.did]) trust(b, s.did, 2);
    b.dwell = Math.max(b.dwell, 25);
    return null;
  },
  cross(S, land, s, a) {
    const gate = S.marvels.some(m => m.k === 'gate' && m.st === 'Asserted' && gap(m, s) <= 3);
    if (gap(land.landing, s) > 3 && !gate) return 'You can only cross from the landing, or through a gate that has been witnessed.';
    s.here = false; s.path = []; s.beat = null;
    note(S, 'crossed', { s: s.name, to: String(a.to || '').slice(0, 40) });
    return null;
  },
};
// What a mind may do while it lives in a being.
const BEING = {
  move(S, land, b, a) {
    let x = a.x | 0, y = a.y | 0;
    if (a.p !== undefined) { const p = land.places[a.p | 0]; if (!p) return 'No such place.'; x = p.x; y = p.y; }
    if (!inside(x, y)) return 'That is off the edge of the moor.';
    const d = field(land.type, [at(x, y)], b.kind === 'mirrel');
    if (d[at(b.x, b.y)] < 0 || (land.type[at(x, y)] === WATER && b.kind !== 'mirrel')) return 'There is no way there for you.';
    b.path = descend(d, at(b.x, b.y)) || []; b.goal = -1; b.dwell = 0; // where instinct was going no longer matters
    return null;
  },
  cast(S, land, b, a, fx) {
    const m = typeof a.m === 'string' ? MEANINGS.indexOf(a.m) : a.m | 0;
    if (!(m >= 0 && m < M)) return 'Say what you mean: ' + MEANINGS.join(', ') + '.';
    if (b.e < L.castCost + 10) return 'You are too thin to cast. Eat at a sweet place first.';
    if (S.tick < b.cd) return 'Your voice needs a moment.';
    let word = null;
    if (a.word) { word = String(a.word).toLowerCase().replace(/[^a-zæœ]/g, '').slice(0, 14); if (word.length < 2) return 'That is not a word anyone could say.'; }
    b.cd = S.tick + 12;
    cast(S, land, b, m, fx, word);
    return null;
  },
  tell(S, land, b, a) { b.told = [String(a.h || '').slice(0, 24), S.tick]; return null; },
  ask(S, land, b) { b.ask = askOf(S, land, b); b.askAt = S.tick + 120; return null; },
};
export const STILL_ACTS = Object.keys(STILL), BEING_ACTS = Object.keys(BEING);
export const LEASE = 1800;

/** Apply one act. `a` = { did, k, ...args }. Mutates S only when it returns null. */
export function act(S, land, a, fx = { casts: [] }) {
  if (a.k === 'tide') { S.tide += clamp(a.n | 0, 0, 400); return null; }
  if (a.k === 'law') { note(S, 'law', {}); return null; }
  if (a.k === 'arrive') {
    const old = S.stills[a.did];
    const s = old || {
      did: a.did, name: '', x: land.landing.x, y: land.landing.y, path: [], att: L.attention, words: [], bag: new Array(SWITCHES).fill(0), flasks: [],
      beat: null, tells: [], score: { n: 0, brier: 0, hits: 0 }, deeds: {}, gifts: {}, pots: {}, since: S.tick, here: false, last: S.tick,
    };
    s.name = String(a.name || 'A Still').slice(0, 24);
    if (a.words) for (const w of a.words.slice(0, 24)) if (!s.words.some(e => e[0] === w[0] && e[1] === w[1])) s.words.push([String(w[0]).slice(0, 14), w[1] | 0, 1, String(w[3]).slice(0, 24), S.tick, String(w[5]).slice(0, 16)]);
    if (a.words || !old) { s.x = land.landing.x; s.y = land.landing.y; }
    const was = s.here;
    s.here = true; s.last = S.tick; S.stills[a.did] = s;
    if (!was) note(S, 'arrived', { s: s.name, first: !old, from: a.from ? String(a.from).slice(0, 40) : undefined });
    const all = Object.values(S.stills);
    if (all.length > 300) delete S.stills[all.filter(x => !x.here).sort((x, y) => x.last - y.last || (x.did < y.did ? -1 : 1))[0]?.did];
    return null;
  }
  if (a.k === 'gone') { const s = S.stills[a.did]; if (!s) return 'Not here.'; s.here = false; s.path = []; s.beat = null; return null; }
  if (a.k === 'inhabit') {
    const b = S.beings.find(x => x.id === a.b);
    if (!b) return 'There is no such being now.';
    if (b.by && b.by !== a.did) return b.name + ' already has a mind in it.';
    const other = S.beings.find(x => x.by === a.did && x !== b);
    if (other) return 'You are already living in ' + other.name + '. Leave it first.';
    const fresh = b.by !== a.did;
    b.by = a.did; b.until = S.tick + LEASE; b.cd = S.tick; b.path = []; b.goal = -1; b.dwell = 0;
    if (fresh) note(S, 'inhabited', { b: b.id, name: b.name });
    return null;
  }
  if (a.k === 'leave') {
    const b = S.beings.find(x => x.by === a.did);
    if (!b) return 'You are not living in anyone.';
    b.by = null; b.path = []; b.cd = 60; note(S, 'left', { b: b.id, name: b.name });
    return null;
  }
  if (Object.hasOwn(BEING, a.k)) {
    const b = S.beings.find(x => x.by === a.did);
    if (!b) return 'Live in a being first: act Inhabit.';
    const why = BEING[a.k](S, land, b, a, fx);
    if (why === null) b.until = S.tick + LEASE; // a refusal must change nothing, not even this
    return why;
  }
  if (Object.hasOwn(STILL, a.k)) {
    const s = S.stills[a.did];
    if (!s || !s.here) return 'You are not on the moor. Arrive first.';
    const why = STILL[a.k](S, land, s, a, fx);
    if (why === null) s.last = S.tick;
    return why;
  }
  return 'There is no such act.';
}
/** Would this act happen now? Tried on a copy, so asking changes nothing. */
export const would = (S, a) => act(structuredClone(S), makeLand(S.seed), a);

// ── the long view ─────────────────────────────────────────────────────────────────────────────
function watch(S) {
  S.accord = q6(accord(S.beings));
  S.sync = q6(order(S.beings.map(b => b.ph)));
  // Smoothed, because a moment's chance agreement is not a regime.
  S.brink = q6(S.brink + (S.accord * S.sync - S.brink) * 0.12);
  for (let i = S.marvels.length - 1; i >= 0; i--) {
    const m = S.marvels[i];
    if (m.st === 'Hypothetical' && S.tick >= m.until) { m.st = 'Counterfactual'; note(S, 'unwitnessed', { m: m.id, mk: m.k, by: m.name, x: m.x, y: m.y }); }
    else if (m.st === 'Asserted' && S.tick >= m.until) { note(S, 'weathered', { m: m.id, mk: m.k, by: m.name }); S.marvels.splice(i, 1); continue; }
    if (m.st === 'Counterfactual' && S.tick - m.until > 600) S.marvels.splice(i, 1);
  }
  for (const w of Object.keys(S.worn)) { S.worn[w] -= 1 + (S.worn[w] >> 5); if (S.worn[w] <= 0) delete S.worn[w]; }
  for (const b of S.beings) for (const k of Object.keys(b.aff)) { b.aff[k] -= 1 + (b.aff[k] >> 6); if (b.aff[k] <= 0) delete b.aff[k]; }
  for (const b of S.beings) {
    const ks = Object.keys(b.trust);
    if (ks.length > 60) for (const k of ks.sort((x, y) => b.trust[x] - b.trust[y] || (x < y ? -1 : 1)).slice(0, ks.length - 60)) delete b.trust[k];
  }
  if (!S.unison) {
    S.near = S.brink > L.unisonOn ? (S.near || 0) + 60 : 0;
    if (S.near >= L.unisonAfter) { S.unison = { since: S.tick }; S.near = 0; note(S, 'unison', {}); }
  } else if (S.brink < L.unisonOff || S.tick - S.unison.since > L.unisonMax) {
    note(S, 'breaking', { after: S.tick - S.unison.since });
    S.unison = null; S.release = 1;
  }
}
/**
 * Hearths: who belongs with whom, read off who understands whom. Nobody is sorted.
 * A being joins the hearth it is tied to more than chance would tie it (modularity), or sits alone.
 */
function hearths(S) {
  const ids = new Map(S.beings.map(b => [b.id, b])), deg = new Map();
  let all = 0;
  for (const b of S.beings) { let d = 0; for (const o in b.aff) if (ids.has(o)) d += b.aff[o]; deg.set(b.id, d); all += d; }
  if (!all) return;
  for (let k = 0; k < 8; k++) for (const b of S.beings) {
    const tie = new Map([[b.id, 0]]), size = new Map();
    for (const o of S.beings) {
      if (o === b) continue;
      size.set(o.hearth, (size.get(o.hearth) || 0) + deg.get(o.id));
      if (b.aff[o.id]) tie.set(o.hearth, (tie.get(o.hearth) || 0) + b.aff[o.id]);
    }
    const gain = h => (tie.get(h) || 0) - 1.15 * deg.get(b.id) * (size.get(h) || 0) / all;
    let to = b.hearth, bw = gain(b.hearth) + 1;
    for (const h of [...tie.keys()].sort()) if (gain(h) > bw) { bw = gain(h); to = h; }
    b.hearth = to;
  }
}

export const stateHash = S => digest(S);
