// Live the whole of a reach again and see whether its host told the truth.
//
//   node host/verify.mjs https://host/r/overfall
//
// Fetches the genesis and the log, checks every link of the chain and every signature, runs
// the engine in this folder from the beginning, and compares every sealed hash.

import readline from 'node:readline';
import { Readable } from 'node:stream';
import { begin, step, stateHash, genesisId } from '../engine/world.mjs';
import { checkEntry } from '../shared/chain.mjs';
import { LAWS } from './reach.mjs';

export async function check(url, { say = () => {} } = {}) {
  const get = async p => { const r = await fetch(url + p); if (!r.ok) throw new Error(p + ' answered ' + r.status); return r; };
  const g = await (await get('/genesis')).json(), first = await (await get('')).json();
  let S = begin(g), prev = genesisId(g), seals = 0, acts = 0, laws = g.laws, from = 0;
  const bad = [];
  if (first.id !== prev) bad.push('the reach is not the one its genesis describes');
  const entries = [];
  for await (const line of readline.createInterface({ input: Readable.fromWeb((await get('/log')).body) })) if (line) entries.push(JSON.parse(line));
  // If the engine was changed along the way, replay can only start at the last change that led to this one.
  const turn = entries.findLastIndex(e => e.k === 'law');
  let pending = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i], why = await checkEntry(e, prev, g.host);
    if (why) { bad.push(why); break; }
    prev = e.hash;
    if (i < turn) continue;
    if (i === turn) {
      S = await (await get('/epoch-' + e.t + '.json')).json(); from = e.t; laws = e.laws;
      if (stateHash(S) !== e.h) { bad.push('the state at the change of laws is not the one that was signed'); break; }
      continue;
    }
    if (laws !== LAWS) { bad.push('this reach runs other laws (' + laws.slice(0, 12) + ') than this folder (' + LAWS.slice(0, 12) + ')'); break; }
    if (e.k === 'act') { pending.push(e); acts++; continue; }
    if (e.k !== 'seal') continue;
    let j = 0;
    while (S.tick < e.t) { const now = []; while (j < pending.length && pending[j].t === S.tick + 1) now.push({ act: pending[j++].a }); for (const d of step(S, now).done) if (d.why) bad.push('an act in the log could not have happened at breath ' + S.tick + ': ' + d.why); }
    pending = pending.slice(j);
    if (stateHash(S) !== e.h) { bad.push('at breath ' + e.t + ' the world was not what the host sealed'); break; }
    if (++seals % 200 === 0) say(`breath ${e.t}: ${seals} seals good`);
  }
  return { url, name: g.name, host: g.host, entries: entries.length, acts, seals, from, to: S.tick, bad };
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv[2]) {
  const say = t => process.stdout.write(t + '\n');
  const r = await check(process.argv[2].replace(/\/$/, ''), { say });
  say(r.bad.length ? 'NOT SOUND\n  ' + r.bad.join('\n  ') : `SOUND: ${r.name} replayed from breath ${r.from} to ${r.to}. ${r.entries} log entries chained and signed, ${r.acts} acts, ${r.seals} sealed states all matched.`);
  process.exitCode = r.bad.length ? 1 : 0;
}
