// CLAIMS: places really have two states and a memory; before they turn, they shiver, so foretelling is a skill.
import { execFile } from 'node:child_process';
import { begin, step } from '../engine/world.mjs';
import { claim, finish, auc, mean, paired, say } from './lib.mjs';
export function signs(hist) {
  // What a Still can read off the trace: how high it sits, how much it shakes, how slowly it recovers.
  const h = hist.slice(-80), n = h.length; if (n < 60) return null;
  const mx = (n - 1) / 2, my = mean(h); let sxy = 0, sxx = 0;
  h.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) ** 2; });
  const d = h.map((v, i) => v - my - (sxy / sxx) * (i - mx));
  let v0 = 0, c1 = 0; for (let i = 0; i < n; i++) { v0 += d[i] * d[i]; if (i) c1 += d[i] * d[i - 1]; }
  return { level: my, shake: Math.sqrt(v0 / n), slow: c1 / v0 };
}
const VALLEYS = 28, SIGNS = ['level', 'shake', 'slow'];
if (process.argv[2]) {
  // One valley, left alone for seven hours: what each sign said, and whether the place soured within 15 minutes.
  const S = begin({ v: 1, name: 'x', seed: process.argv[2] }), trail = S.places.map(() => []); let turns = 0;
  for (let t = 1; t <= 26000; t++) {
    const fx = step(S);
    if (t % 300 === 0) S.places.forEach((p, i) => { if (p.s < 0.8) { const g = signs(p.hist); if (g) trail[i].push([t, g]); } });
    for (const e of fx.notes) if (e.k === 'soured') { turns++; trail[e.p].filter(x => t - x[0] <= 900).forEach(x => (x[1].hit = 1)); }
  }
  say(JSON.stringify([turns, trail.flat().map(([, g]) => [g.hit || 0, ...SIGNS.map(q => g[q])])]));
} else {
  // Hysteresis, on the place equation itself.
  const settle = (s, l) => { for (let i = 0; i < 6000; i++) { const q = s ** 4; s += 0.06 * (l - 0.62 * s + q / (1 + q)); } return s; };
  let up = null, down = null, s = 0.1;
  for (let l = 0.02; l < 0.4; l += 0.004) { s = settle(s, l); if (up === null && s > 1) up = l; }
  for (let l = 0.4; l > 0; l -= 0.004) { s = settle(s, l); if (down === null && s < 1) down = l; }
  claim('A place has a memory: it sours at one load and sweetens only at a far lower one', up !== null && down !== null && up > 2.5 * down, `sours at ${up?.toFixed(3)}, sweetens at ${down?.toFixed(3)}`);

  const jobs = Array.from({ length: VALLEYS }, (_, k) => 'last' + k), out = [];
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await new Promise((ok, no) => execFile(process.execPath, [new URL(import.meta.url).pathname, j], { maxBuffer: 1 << 26 }, (e, so) => { if (e) return no(e); out.push(JSON.parse(so)); ok(); })); }));
  const turns = out.reduce((c, o) => c + o[0], 0), all = out.flatMap(o => o[1]), score = (rows, i) => auc(rows.filter(r => r[0]).map(r => r[i + 1]), rows.filter(r => !r[0]).map(r => r[i + 1]));
  // Scored valley by valley as well, so that one eventful valley cannot carry the result.
  const each = i => out.filter(o => o[1].some(r => r[0])).map(o => score(o[1], i) - 0.5);
  const tell = (name, i) => { const e = each(i), p = paired(e); claim(name, turns > 20 && mean(e) > 0 && p < 0.01, `telling "within 15 min" from "not", where 0.5 is guessing: ${score(all, i).toFixed(2)}, p=${p.toFixed(4)}, ${turns} sourings in ${e.length} of ${VALLEYS} valleys`); };
  tell('Places shake more before they turn', 1);
  tell('Places settle more slowly before they turn', 2);
  say(`NOTE   Plain height on the trace is the best sign of the three: ${score(all, 0).toFixed(2)}`);
  finish();
}
