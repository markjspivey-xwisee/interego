// CLAIMS: too much order is a catastrophe the world can fall into; people cause it by building too
// many bells; difference is what ends it; and ending it early costs less than letting it break.
import { begin, step, L } from '../engine/world.mjs';
import { makeLand, coinWord } from '../engine/land.mjs';
import { seeded, rnd } from '../engine/num.mjs';
import { learn } from '../engine/tongue.mjs';
import { claim, finish, mean } from './lib.mjs';
const bells = (S, land, n) => { for (let i = 0; i < n; i++) { const p = land.places[i]; S.marvels.push({ id: 'z' + i, k: 'bell', x: p.x, y: p.y, p: i, name: 'x', st: 'Asserted', born: 0, until: 1e9, w: ['x', 'y'] }); } };
const T = 14000; let quiet = 0, rung = 0; const q = [], b9 = [];
for (let k = 0; k < 6; k++) {
  for (const n of [0, 9]) {
    const S = begin({ v: 1, name: 'x', seed: 'unison' + k }), land = makeLand(S.seed); bells(S, land, n);
    let had = 0, m = 0, c = 0;
    for (let t = 0; t < T; t++) { for (const e of step(S).notes) if (e.k === 'unison') had = 1; if (t > 2000 && t % 60 === 0) { m += S.brink; c++; } }
    if (n) { rung += had; b9.push(m / c); } else { quiet += had; q.push(m / c); }
  }
}
claim('Left alone, a valley does not fall into Unison', quiet === 0, `${quiet} of 6 valleys in ${(T / 3600).toFixed(1)} hours; brink ${mean(q).toFixed(2)} of ${L.unisonOn}`);
claim('A bell in every place drives it towards the brink', mean(b9) > 1.4 * mean(q), `brink ${mean(q).toFixed(2)} without bells, ${mean(b9).toFixed(2)} with nine; ${rung} of 6 fell into Unison`);
const early = [], late = [], sizeE = [], sizeL = [];
for (let k = 0; k < 6; k++) for (const help of [true, false]) {
  const S = begin({ v: 1, name: 'x', seed: 'break' + k }), land = makeLand(S.seed), r = seeded('h' + k);
  for (const b of S.beings) for (let m = 0; m < 6; m++) learn(b.lex, 'one' + 'aeiouy'[m], m, 900, 14);
  bells(S, land, 9); S.brink = 0.8; S.unison = { since: 0 };
  let t = 0, big = 0, after = 40;
  for (; t < 11000 && after > 0; t++) {
    if (help && t % 40 === 0 && S.unison) {
      const o = S.beings[Math.floor(rnd(r) * S.beings.length)];
      learn(o.lex, coinWord(r, land.sounds), Math.floor(rnd(r) * 6), 900, 14);
      if (t % 200 === 0) S.marvels = S.marvels.filter((m, i) => i || m.k !== 'bell');
    }
    const fx = step(S); if (!S.unison) { after--; for (const s of fx.surges) big = Math.max(big, s.size); }
  }
  (help ? early : late).push(t - 40); (help ? sizeE : sizeL).push(big);
}
claim('Difference ends the Unison sooner', mean(early) < 0.7 * mean(late), `${(mean(early) / 60).toFixed(0)} min with strangers' words brought in, ${(mean(late) / 60).toFixed(0)} min or more without, 6 valleys`);
claim('Ending it sooner makes the Breaking smaller', mean(sizeE) < 0.7 * mean(sizeL), `largest surge at the Breaking: ${Math.round(mean(sizeE))} early, ${Math.round(mean(sizeL))} late`);
finish();
