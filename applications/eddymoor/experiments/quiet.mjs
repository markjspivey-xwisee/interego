// CLAIM: a being does not starve because the mind living in it went quiet.
// A mind comes in and says nothing more, and all but two of the valley's places go sour, the being's
// own among them. The comparisons are the rule this replaced, where it stood and waited, and the same
// beings with no mind in them, on instinct.
import { execFile } from 'node:child_process';
import { begin, step, L } from '../engine/world.mjs';
import { gap, makeLand } from '../engine/land.mjs';
import { claim, finish, mean, paired, say } from './lib.mjs';
const VALLEYS = 8, BEINGS = 8, WATCH = 1800;
if (process.argv[2]) {
  const [seed, how] = process.argv.slice(2); if (how === 'waits') L.quiet = Infinity;
  const V = begin({ v: 1, name: seed, seed }), land = makeLand(V.seed); for (let t = 0; t < 12000; t++) step(V, []);
  const home = b => land.places.findIndex(p => gap(p, b) <= 3), out = [];
  for (const b of V.beings.filter(b => b.e > 300 && !b.fading && home(b) >= 0).slice(0, BEINGS)) {
    const S = structuredClone(V), k = home(b); let empty = 0;
    S.places.forEach((p, i) => { if (i !== (k + 3) % 9 && i !== (k + 6) % 9) Object.assign(p, { s: 3, l: 5 }); });
    for (let t = 0; t < WATCH; t++) {
      step(S, t || how === 'instinct' ? [] : [{ seq: 1, act: { did: 'did:mind:quiet', k: 'inhabit', b: b.id } }]);
      if (!(S.beings.find(x => x.id === b.id)?.e > 0)) empty++;
    }
    out.push([S.beings.some(x => x.id === b.id) ? 1 : 0, empty / WATCH]);
  }
  say(JSON.stringify(out));
} else {
  const HOW = ['fends', 'waits', 'instinct'], jobs = [], out = {}; for (let k = 1; k <= VALLEYS; k++) for (const h of HOW) jobs.push(['q' + k, h]);
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await new Promise((ok, no) => execFile(process.execPath, [new URL(import.meta.url).pathname, ...j], (e, so) => { if (e) return no(e); out[j.join()] = JSON.parse(so); ok(); })); }));
  const [F, W, I] = HOW.map(h => Array.from({ length: VALLEYS }, (_, i) => out[`q${i + 1},${h}`])), empty = v => mean(v.map(x => x[1]));
  const vs = X => paired(X.map((x, i) => empty(x) - empty(F[i]))), all = X => { const a = X.flat(); return `${a.reduce((s, x) => s + x[0], 0)} of ${a.length} alive and ${(100 * empty(a)).toFixed(0)}% of the time with nothing left`; };
  const better = X => mean(X.map(empty)) > mean(F.map(empty)) && vs(X) < 0.05;
  claim('A being does not starve because the mind in it went quiet', better(W) && better(I), `half an hour after most places soured: ${all(F)} as it is; ${all(W)} when it stood and waited, p=${vs(W).toFixed(4)}; ${all(I)} on instinct, p=${vs(I).toFixed(4)}. ${VALLEYS} valleys.`);
  finish();
}
