// CLAIMS: dialects form with nobody setting them; understanding is what makes a spell strong;
// carrying a word from far away is worth something.
import { begin, step, cast } from '../engine/world.mjs';
import { makeLand, gap } from '../engine/land.mjs';
import { alike, best, learn } from '../engine/tongue.mjs';
import { claim, finish, mean, paired } from './lib.mjs';
const near = [], far = [], ratio = [], lone = [], heard = [], carry = [];
for (let k = 0; k < 10; k++) {
  const S = begin({ v: 1, name: 'x', seed: 'tongue' + k }), land = makeLand(S.seed), n = [], f = [];
  for (let t = 1; t <= 12000; t++) {
    const fx = step(S);
    for (const c of fx.casts) if (c.heard >= 3) (c.agree / c.heard >= 0.6 ? heard : c.agree / c.heard <= 0.2 ? lone : []).push(c.power);
    if (t > 4000 && t % 400 === 0) for (const a of S.beings) for (const b of S.beings) if (a.id < b.id) { const d = gap(a, b); if (d < 8) n.push(alike(a.lex, b.lex)); else if (d > 22) f.push(alike(a.lex, b.lex)); }
  }
  near.push(mean(n)); far.push(mean(f)); ratio.push(mean(n) - mean(f));
  // Carry a word: teach a crowd a strong word from the far side, against saying their own worn one.
  const p = land.places.map(p => [S.beings.filter(b => gap(b, p) <= 5).length, p]).sort((a, b) => b[0] - a[0])[0][1];
  const crowd = S.beings.filter(b => gap(b, p) <= 5);
  if (crowd.length < 3) continue;
  const say = foreign => {
    const T = structuredClone(S), c = T.beings.filter(b => crowd.some(o => o.id === b.id)), sp = c[0];
    let m = 0, w = -1; for (let i = 0; i < 6; i++) { const e = best(sp.lex, i), u = e ? T.worn[e[0]] || 0 : 0; if (u > w) { w = u; m = i; } }
    if (foreign) for (const b of c) learn(b.lex, 'ouzel', m, 420, 24);
    sp.e = 900;
    return cast(T, land, sp, m, { casts: [] }, foreign ? 'ouzel' : undefined).power;
  };
  carry.push(say(true) - say(false));
}
const p1 = paired(ratio), p2 = paired(carry);
claim('Dialects: neighbours share more words than strangers do', mean(ratio) > 0.5 && p1 < 0.02, `of six meanings, ${mean(near).toFixed(2)} shared within 8 paces, ${mean(far).toFixed(2)} beyond 22, p=${p1.toFixed(4)}, 10 valleys`);
claim('A spell is as strong as its listeners agree', mean(heard) > 2 * mean(lone), `mean power ${mean(heard).toFixed(2)} when most understand (${heard.length}), ${mean(lone).toFixed(2)} when few do (${lone.length})`);
claim('A fresh foreign word, taught to a crowd, outdoes their worn one', mean(carry) > 0 && p2 < 0.05, `power gained ${mean(carry).toFixed(2)}, p=${p2.toFixed(4)}, ${carry.length} crowds`);
finish();
