// CLAIM: a being does not starve because the mind living in it went quiet.
// Each being's own place goes sour just after a mind comes in and says nothing more. The comparisons
// are the rule this replaced, where it stood and waited, and the same beings with no mind in them.
import { execFile } from 'node:child_process';
import { begin, step, L } from '../engine/world.mjs';
import { gap, makeLand } from '../engine/land.mjs';
import { claim, finish, mean, paired, say } from './lib.mjs';
const VALLEYS = 8, BEINGS = 8, WATCH = 3000;
if (process.argv[2]) {
  const [seed, how] = process.argv.slice(2); if (how === 'waits') L.quiet = Infinity;
  const V = begin({ v: 1, name: seed, seed }), land = makeLand(V.seed); for (let t = 0; t < 12000; t++) step(V, []);
  const home = b => land.places.findIndex(p => gap(p, b) <= 3), lived = [];
  for (const b of V.beings.filter(b => b.e > 300 && !b.fading && home(b) >= 0).slice(0, BEINGS)) {
    const S = structuredClone(V); Object.assign(S.places[home(b)], { s: 3, l: 2 });
    for (let t = 0; t < WATCH; t++) step(S, t || how === 'instinct' ? [] : [{ seq: 1, act: { did: 'did:mind:quiet', k: 'inhabit', b: b.id } }]);
    lived.push(S.beings.some(x => x.id === b.id) ? 1 : 0);
  }
  say(JSON.stringify(lived));
} else {
  const HOW = ['fends', 'waits', 'instinct'], jobs = [], out = {}; for (let k = 1; k <= VALLEYS; k++) for (const h of HOW) jobs.push(['q' + k, h]);
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await new Promise((ok, no) => execFile(process.execPath, [new URL(import.meta.url).pathname, ...j], (e, so) => { if (e) return no(e); out[j.join()] = JSON.parse(so); ok(); })); }));
  const [F, W, I] = HOW.map(h => Array.from({ length: VALLEYS }, (_, i) => out[`q${i + 1},${h}`])), p = paired(F.map((f, i) => mean(f) - mean(W[i]))), f = x => { const a = x.flat(); return `${a.reduce((s, y) => s + y, 0)} of ${a.length}`; };
  claim('A being does not starve because the mind in it went quiet', mean(F.map(mean)) > mean(W.map(mean)) && p < 0.05, `alive ${WATCH / 60} minutes after its place soured: ${f(F)} as it is, ${f(W)} when it stood and waited, ${f(I)} with no mind in it. p=${p.toFixed(4)}, ${VALLEYS} valleys.`);
  finish();
}
