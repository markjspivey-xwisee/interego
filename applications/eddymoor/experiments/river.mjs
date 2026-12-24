// CLAIM: valleys joined by the river do not flood each other.
// Every five minutes an eighth of the charge a valley loses goes to the one downstream, round a ring of
// three, as the live reaches do it. It seeps in. The comparisons are the rule this replaced, where it
// landed all at once, and the same valleys with no river.
import { execFile } from 'node:child_process';
import { begin, step, L } from '../engine/world.mjs';
import { claim, finish, mean, paired, say } from './lib.mjs';
const RINGS = 8, FIRST = 3600, WATCH = 10800;
if (process.argv[2]) {
  const [ring, how] = process.argv.slice(2); if (how === 'lump') L.seep = 1;
  const V = ['a', 'b', 'c'].map(x => begin({ v: 1, name: x, seed: 'river' + ring + x })), was = V.map(S => S.lost);
  let great = 0, faded = 0, sour = 0;
  for (let t = 1; t <= FIRST + WATCH; t++) {
    const flow = how !== 'none' && t % 300 === 0 ? V.map((S, i) => { const n = Math.min(300, Math.round((S.lost - was[i]) / 8)); was[i] = S.lost; return n; }) : null;
    V.forEach((S, i) => {
      const fx = step(S, flow ? [{ seq: 0, act: { k: 'tide', n: flow[(i + 2) % 3] } }] : []);
      if (t <= FIRST) return;
      great += fx.surges.filter(s => s.area > 1250).length; faded += fx.notes.filter(n => n.k === 'faded').length;
    });
  }
  for (const S of V) sour += S.places.filter(p => p.s >= L.sour).length;
  say(JSON.stringify([great, faded, sour].map(x => x / 3)));
} else {
  const HOW = ['seeps', 'lump', 'none'], jobs = [], out = {}; for (let k = 1; k <= RINGS; k++) for (const h of HOW) jobs.push([String(k), h]);
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await new Promise((ok, no) => execFile(process.execPath, [new URL(import.meta.url).pathname, ...j], (e, so) => { if (e) return no(e); out[j.join()] = JSON.parse(so); ok(); })); }));
  const [A, B, C] = HOW.map(h => Array.from({ length: RINGS }, (_, i) => out[`${i + 1},${h}`])), of = (X, i) => mean(X.map(x => x[i])).toFixed(1), p = paired(A.map((x, i) => B[i][0] - x[0]));
  const tell = X => `${of(X, 0)} great surges, ${of(X, 1)} beings lost and ${of(X, 2)} of nine places sour`;
  claim('Valleys joined by the river do not flood each other', mean(A.map(x => x[0])) < 6 && mean(A.map(x => x[0])) < mean(B.map(x => x[0])) && p < 0.05, `in each valley over three hours: ${tell(A)} as it is; ${tell(B)} when it landed all at once, p=${p.toFixed(4)}; ${tell(C)} with no river. ${RINGS} rings of three.`);
  finish();
}
