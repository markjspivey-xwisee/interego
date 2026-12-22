// CLAIM: six kinds keep sharing a valley because a surge tends to leave whatever the moor is short of.
// The comparison is the rule this replaced, where a new being simply took after its neighbours.
import { execFile } from 'node:child_process';
import { begin, step, KINDS, L } from '../engine/world.mjs';
import { claim, finish, mean, paired, say } from './lib.mjs';
const HOURS = 24, VALLEYS = 8;
if (process.argv[2]) {
  const [seed, fill] = [process.argv[2], +process.argv[3]]; L.fill = fill;
  const S = begin({ v: 1, name: seed, seed }), gone = [], top = [];
  for (let t = 1; t <= HOURS * 3600; t++) { step(S, []); if (t > HOURS * 1800 && t % 300 === 0) { const c = KINDS.map(k => S.beings.filter(b => b.kind === k).length); gone.push(c.filter(x => !x).length); top.push(Math.max(...c) / S.beings.length); } }
  say(JSON.stringify([mean(gone), mean(top)]));
} else {
  const jobs = [], out = {}; for (let k = 1; k <= VALLEYS; k++) for (const n of [1, 0]) jobs.push(['h' + k, n]);
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await new Promise((ok, no) => execFile(process.execPath, [new URL(import.meta.url).pathname, ...j.map(String)], (e, so) => { if (e) return no(e); out[j.join()] = JSON.parse(so); ok(); })); }));
  const A = [], B = []; for (let k = 1; k <= VALLEYS; k++) { A.push(out[`h${k},1`]); B.push(out[`h${k},0`]); }
  const p = paired(A.map((a, i) => B[i][0] - a[0])), f = (x, i) => mean(x.map(v => v[i]));
  claim('Six kinds share a valley because surges leave what the moor is short of', f(B, 0) > f(A, 0) && p < 0.05, `kinds missing at any moment in the second half of a day: ${f(A, 0).toFixed(2)} as it is, ${f(B, 0).toFixed(2)} when new beings copy their neighbours, p=${p.toFixed(4)}, ${VALLEYS} valleys; commonest kind holds ${(100 * f(A, 1)).toFixed(0)}% and ${(100 * f(B, 1)).toFixed(0)}%`);
  finish();
}
