// Every claim the world makes about itself is an experiment that can come out the other way.
import { seeded, rnd } from '../engine/num.mjs';
export const results = [];
export const say = (...a) => process.stdout.write(a.join(' ') + '\n');
export function claim(name, holds, evidence) {
  results.push({ name, holds, evidence });
  say((holds ? 'HOLDS  ' : 'FAILS  ') + name + '\n         ' + evidence);
}
export const finish = () => { if (results.some(r => !r.holds)) process.exitCode = 1; };
export const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
export const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
/** Two-sided sign-flip permutation test on paired differences. */
export function paired(d, n = 4000) {
  const r = seeded('paired'), m = Math.abs(mean(d));
  let k = 0;
  for (let i = 0; i < n; i++) if (Math.abs(mean(d.map(x => (rnd(r) < 0.5 ? x : -x)))) >= m - 1e-12) k++;
  return (k + 1) / (n + 1);
}
export function auc(pos, neg) {
  let w = 0;
  for (const p of pos) for (const q of neg) w += p > q ? 1 : p === q ? 0.5 : 0;
  return w / (pos.length * neg.length);
}
