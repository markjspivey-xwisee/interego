// CLAIMS: hearts sit at the edge of chaos; moods hold against small knocks; the gift a being asks for works.
import { seeded, pick } from '../engine/num.mjs';
import { randomHeart, beat, landscape, giftLeads, SWITCHES } from '../engine/hearts.mjs';
import { begin, step, act } from '../engine/world.mjs';
import { makeLand } from '../engine/land.mjs';
import { claim, finish, mean } from './lib.mjs';
const r = seeded('hearts'), pop = x => { let n = 0; while (x) { n += x & 1; x >>= 1; } return n; };
const spread = [], moods = [], stay = [];
for (let k = 0; k < 1500; k++) {
  const h = randomHeart(r), m = landscape(h), s = pick(r, 1024), g = pick(r, SWITCHES);
  spread.push(pop(beat(h, s) ^ beat(h, s ^ (1 << g)))); moods.push(m.moods.size);
  let c = s; for (let i = 0; i < 40; i++) c = beat(h, c);
  if (m.moods.size > 1) stay.push(giftLeads({ heart: h, bits: c }).filter(x => x === m.of[c]).length / SWITCHES);
}
claim('Hearts are critical: one flipped switch neither dies out nor takes over', Math.abs(mean(spread) - 1) < 0.08, `a single flip becomes ${mean(spread).toFixed(3)} on the next beat (1 is critical), 1,500 hearts`);
claim('Moods are real basins: several per heart, and most gifts do not move them', mean(moods) > 1.8 && mean(stay) > 0.5 && mean(stay) < 0.95, `${mean(moods).toFixed(1)} moods a heart; ${(100 * mean(stay)).toFixed(0)}% of single gifts leave a mood where it was`);
let right = 0, any = 0, asked = 0, tried = 0;
for (let k = 0; k < 6; k++) {
  const S = begin({ v: 1, name: 'x', seed: 'present' + k }), land = makeLand(S.seed);
  act(S, land, { k: 'arrive', did: 'x', name: 'x' }); const s = S.stills.x; s.here = false;
  for (let t = 0; t < 2500; t++) {
    step(S);
    for (const b of S.beings) if (b.ask?.k === 'gift' && S.tick % 7 === 0) {
      const give = (T, g) => { const c = T.beings.find(o => o.id === b.id), y = T.stills.x; y.here = true; y.x = c.x; y.y = c.y; y.bag[g] = 1; act(T, land, { k: 'gift', did: 'x', to: b.id, g }); return T.events.at(-1).glad || T.events.some(e => e.k === 'gift' && e.t === T.tick && e.glad); };
      const mini = () => ({ ...S, r: S.r.slice(), beings: S.beings.map(o => (o === b ? structuredClone(b) : o)), stills: structuredClone(S.stills), events: [] });
      asked++; if (give(mini(), b.ask.g)) right++;
      tried++; if (give(mini(), (b.ask.g + 1 + (S.tick % 9)) % 10)) any++;
    }
  }
}
claim('A being that asks for something is telling the truth', right / asked > 0.6 && right / asked > 2.5 * (any / tried), `the asked-for gift gladdens ${(100 * right / asked).toFixed(0)}% of the time (${asked}), another gift ${(100 * any / tried).toFixed(0)}%`);
finish();
