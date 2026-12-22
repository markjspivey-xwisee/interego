// Days at a time:  node experiments/soak.mjs <hours> <seed> [stills]
import { begin, step, stateHash, L } from '../engine/world.mjs';
import { seeded, pick } from '../engine/num.mjs';
import { randomAct } from '../tests/bots.mjs';
import { say } from './lib.mjs';
const [hours, seed, n] = [+process.argv[2] || 24, process.argv[3] || 'soak', +process.argv[4] || 0];
for (const k in JSON.parse(process.env.LAWS || '{}')) L[k] = JSON.parse(process.env.LAWS)[k];
const S = begin({ v: 1, name: seed, seed }), r = seeded('bots'), ev = {}, days = [], why = {};
let q = [], seq = 0, t0 = performance.now(), worst = 0;
for (let t = 1; t <= hours * 3600; t++) {
  const log = [];
  for (let i = 0; i < n; i++) if (pick(r, 8) === 0) log.push({ seq: seq++, act: randomAct(S, r, 'did:key:z' + i) });
  const a = performance.now(), fx = step(S, log); worst = Math.max(worst, performance.now() - a);
  for (const d of fx.done) if (d.why) why[d.why.split(' ').slice(-3).join(' ')] = (why[d.why.split(' ').slice(-3).join(' ')] || 0) + 1;
  for (const e of fx.notes) ev[e.k] = (ev[e.k] || 0) + 1;
  if (t % 60 === 0) q.push([S.beings.length, S.accord, S.brink, S.places.filter(p => p.s >= 1).length, S.marvels.filter(m => m.st === 'Asserted').length, S.unison ? 1 : 0, Object.keys(S.worn).length]);
  if (t % 43200 === 0) { days.push([0, 1, 2, 3, 4, 5, 6].map(i => (q.reduce((c, x) => c + x[i], 0) / q.length).toFixed(2)).join('/')); q = []; }
}
say(seed, n + ' stills', ((performance.now() - t0) / hours / 3600).toFixed(3) + ' ms/tick worst ' + worst.toFixed(0), 'kinds', new Set(S.beings.map(b => b.kind)).size, 'state', (JSON.stringify(S).length / 1024).toFixed(0) + 'KB', stateHash(S).slice(0, 8), 'understood', (S.understood / S.casts).toFixed(3), 'hearths', [...S.beings.reduce((m, b) => m.set(b.hearth, (m.get(b.hearth) || 0) + 1), new Map()).values()].sort((a, b) => b - a).join('+'));
say('   half-days beings/accord/brink/sour/asserted/unison/words:', days.join('  '));
say('   per day', Object.entries(ev).map(([k, v]) => k + ' ' + (v * 24 / hours).toFixed(1)).join(', '));
if (process.argv[5]) say('   refused', JSON.stringify(why));
