// CLAIM: the beings' paths are made by the paths themselves. CLAIM: brews take off at a threshold.
import { begin, step } from '../engine/world.mjs';
import { makeLand, gap } from '../engine/land.mjs';
import { makeChemistry, brew } from '../engine/cauldron.mjs';
import { seeded, pick } from '../engine/num.mjs';
import { claim, finish, mean, paired } from './lib.mjs';
const gini = a => { const s = a.slice().sort((x, y) => x - y), n = s.length, t = s.reduce((x, y) => x + y, 0); return s.reduce((c, v, i) => c + (2 * (i + 1) - n - 1) * v, 0) / (n * t); };
const d = [], raw = [];
for (let k = 0; k < 12; k++) {
  const run = follow => {
    const S = begin({ v: 1, name: 'x', seed: 'way' + k }), land = makeLand(S.seed), steps = new Array(2560).fill(0);
    for (let t = 0; t < 9000; t++) {
      const was = S.beings.map(b => [b, b.x, b.y]);
      step(S);
      for (const [b, x, y] of was) if (b.x !== x || b.y !== y) steps[b.y * 64 + b.x]++;
      if (!follow) S.wake.fill(0);
    }
    // Only open ground: near a place everyone converges whether or not there are wakes.
    return gini(steps.filter((_, i) => !land.wet[i] && land.places.every(p => gap(p, { x: i % 64, y: (i / 64) | 0 }) > 3)));
  };
  const a = run(false), b = run(true); d.push(b - a); raw.push([a, b]);
}
claim('Wakes gather into ways because beings follow wakes', mean(d) > 0 && paired(d) < 0.02, `how unevenly open ground is walked (Gini): ${mean(raw.map(r => r[0])).toFixed(3)} with wakes wiped, ${mean(raw.map(r => r[1])).toFixed(3)} with wakes, p=${paired(d).toFixed(4)}`);
const r = seeded('pot'), took = n => { let ok = 0; for (let i = 0; i < 4000; i++) { const f = new Set(); while (f.size < n) f.add(pick(r, 10)); if (brew(makeChemistry(r), [...f]).took) ok++; } return ok / 4000; };
const c = [2, 3, 4, 5].map(took);
claim('Brews take off as the pot gets more varied (autocatalytic closure)', c[0] < 0.2 && c[3] > 0.7, `chance a brew lives with 2, 3, 4, 5 things: ${c.map(x => (100 * x).toFixed(0) + '%').join(', ')}`);
finish();
