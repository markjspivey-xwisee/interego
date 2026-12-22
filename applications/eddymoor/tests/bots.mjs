// Robot Stills and robot minds, for tests: they try everything, sensibly and otherwise.
import { rnd, pick } from '../engine/num.mjs';
import { STILL_ACTS } from '../engine/world.mjs';
import { makeLand, gap } from '../engine/land.mjs';
import { digest } from '../engine/hash.mjs';

export function randomAct(S, r, did) {
  const land = makeLand(S.seed), s = S.stills[did];
  if (!s || !s.here) return { k: 'arrive', did, name: did };
  const near = S.beings.filter(b => gap(b, s) <= 5), b = near[pick(r, near.length || 1)], k = STILL_ACTS[pick(r, STILL_ACTS.length)];
  const place = land.places[pick(r, 9)];
  const a = { did, k };
  if (k === 'walk') { a.x = rnd(r) < 0.8 ? place.x : pick(r, 70) - 3; a.y = rnd(r) < 0.8 ? place.y : pick(r, 44) - 2; }
  if (k === 'witness') a.of = (S.marvels.find(m => gap(m, s) <= 5) || near.find(o => o.fading) || b || { id: 'none' }).id;
  if (k === 'gift') { a.to = b?.id; a.g = b?.ask?.k === 'gift' ? b.ask.g : pick(r, 11); }
  if (k === 'teach') { const w = s.words[pick(r, s.words.length || 1)]; a.to = b?.id; a.word = w?.[0]; a.m = w?.[1]; }
  if (k === 'beat') { a.period = 1 + 8 * rnd(r); a.steady = pick(r, 120); }
  if (k === 'foretell') { a.p = pick(r, 10); a.q = pick(r, 101); }
  if (k === 'brew') a.things = s.bag.map((n, i) => (n ? i : -1)).filter(i => i >= 0).slice(0, 2 + pick(r, 4));
  if (k === 'pour') a.i = pick(r, 3);
  if (k === 'say') { a.to = b?.id; a.h = digest('hello').slice(0, 24); }
  if (k === 'cross') { if (rnd(r) < 0.9) return { did, k: 'stay' }; a.to = 'elsewhere'; }
  return a;
}
export function mindAct(S, r, did) {
  const b = S.beings.find(x => x.by === did);
  if (!b) return { did, k: 'inhabit', b: S.beings[pick(r, S.beings.length)]?.id };
  const k = ['move', 'cast', 'tell', 'ask', 'leave', 'inhabit'][pick(r, 20)] || 'cast';
  return { did, k, p: pick(r, 9), m: pick(r, 6), word: rnd(r) < 0.3 ? 'ouzel' : undefined, h: 'x', b: b.id };
}
