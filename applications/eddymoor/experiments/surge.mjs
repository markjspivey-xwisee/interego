// CLAIM: magic comes in surges with no typical size, and a Still who grounds a place really shields it.
import { begin, step, act } from '../engine/world.mjs';
import { makeLand } from '../engine/land.mjs';
import { claim, finish, mean, paired } from './lib.mjs';

// The surge size distribution: power law with a cutoff, against an exponential with the same mean.
const S = begin({ v: 1, name: 'x', seed: 'surge' }), sizes = [];
for (let t = 0; t < 2000; t++) step(S);
for (let t = 0; t < 24000; t++) for (const s of step(S).surges) sizes.push(s.size);
const max = Math.max(...sizes), lo = 4, hi = 512, x = sizes.filter(s => s >= lo && s <= hi);
let bestA = 0, bestL = -Infinity;
for (let a = 0.6; a < 2.2; a += 0.01) {
  let z = 0; for (let k = lo; k <= hi; k++) z += k ** -a;
  const ll = -a * x.reduce((c, v) => c + Math.log(v), 0) - x.length * Math.log(z);
  if (ll > bestL) { bestL = ll; bestA = a; }
}
let expL = -Infinity;
for (let lam = 0.0005; lam < 0.2; lam *= 1.05) {
  let z = 0; for (let k = lo; k <= hi; k++) z += Math.exp(-lam * k);
  expL = Math.max(expL, -lam * x.reduce((c, v) => c + v, 0) - x.length * Math.log(z));
}
claim('Surges have no typical size (power law beats exponential over two decades)', bestL - expL > 100 && bestA > 0.9 && bestA < 1.6 && max > 1000,
  `${sizes.length} surges, exponent ${bestA.toFixed(2)}, log-likelihood ratio ${(bestL - expL).toFixed(0)}, largest ${max}`);

// Grounding, paired: the same world with and without someone earthing one place every 100 breaths.
const diffs = [], raw = [];
for (let k = 0; k < 14; k++) {
  const run = help => {
    const S = begin({ v: 1, name: 'x', seed: 'ground' + k }), land = makeLand(S.seed), p = land.places[k % 9];
    act(S, land, { k: 'arrive', did: 'x', name: 'x' }); const s = S.stills.x; s.x = p.x; s.y = p.y;
    if (!help) s.here = false;
    let hits = 0;
    for (let t = 1; t <= 3000; t++) {
      if (help && t % 100 === 1) { s.att = 3; act(S, land, { k: 'ground', did: 'x' }); }
      for (const g of step(S).surges) if (g.area > 40) hits += g.waves.some(w => w.some(i => Math.abs(i % 64 - p.x) <= 3 && Math.abs(((i / 64) | 0) - p.y) <= 3)) ? 1 : 0;
    }
    return hits;
  };
  const a = run(false), b = run(true); diffs.push(a - b); raw.push([a, b]);
}
const p = paired(diffs);
claim('A Still grounding a place spares it surges', mean(diffs) > 0 && p < 0.05, `surges reaching the place per 50 min: ${mean(raw.map(r => r[0])).toFixed(0)} alone, ${mean(raw.map(r => r[1])).toFixed(0)} grounded, p=${p.toFixed(4)}, 14 paired valleys`);
finish();
