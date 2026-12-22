// CLAIM: a Still cannot sing, but keeping time for a choir makes a rite more likely.
import { begin, step, act } from '../engine/world.mjs';
import { makeLand, gap } from '../engine/land.mjs';
import { order } from '../engine/num.mjs';
import { claim, finish, mean, paired } from './lib.mjs';
const dr = [], rites = [], raw = [];
for (let k = 0; k < 40; k++) {
  const S0 = begin({ v: 1, name: 'x', seed: 'choir' + k }), land = makeLand(S0.seed);
  for (let t = 0; t < 700 + 37 * k; t++) step(S0);
  const best = land.places.map((p, i) => [S0.places[i].rite < 0 ? 0 : S0.beings.filter(b => gap(b, p) <= 5).length, i]).sort((a, b) => b[0] - a[0])[0];
  if (best[0] < 4) continue;
  const p = land.places[best[1]];
  const run = help => {
    const S = structuredClone(S0); let sum = 0, n = 0, got = 0;
    act(S, land, { k: 'arrive', did: 'x', name: 'x' }); S.stills.x.x = p.x; S.stills.x.y = p.y;
    if (help) act(S, land, { k: 'beat', did: 'x', period: 4, steady: 90 });
    for (let t = 0; t < 75; t++) {
      for (const e of step(S).notes) if (e.k === 'raised' && e.p === best[1]) got = 1;
      const c = S.beings.filter(b => gap(b, p) <= 5); if (t > 15 && c.length > 2) { sum += order(c.map(b => b.ph)); n++; }
    }
    return [sum / (n || 1), got];
  };
  const a = run(false), b = run(true); dr.push(b[0] - a[0]); rites.push(b[1] - a[1]); raw.push([...a, ...b]);
}
const p1 = paired(dr), p2 = paired(rites), c = i => mean(raw.map(r => r[i]));
claim('Keeping time brings a choir into step', mean(dr) > 0.05 && p1 < 0.01, `order ${c(0).toFixed(2)} alone, ${c(2).toFixed(2)} with a beat, p=${p1.toFixed(4)}, ${dr.length} choirs`);
claim('Keeping time raises more marvels', mean(rites) > 0 && p2 < 0.05, `a marvel within 75 breaths: ${(100 * c(1)).toFixed(0)}% alone, ${(100 * c(3)).toFixed(0)}% with a beat, p=${p2.toFixed(4)}`);
finish();
