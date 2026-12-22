// The log: a chain of entries, each naming the hash of the one before.
//
// act   something happened: a Still's signed act, a mind's act, or the river from upstream
// seal  the host's signed word on what the whole world hashed to at a tick
// law   the engine changed here; replay starts again from the state named

import { canon, digest } from '../engine/hash.mjs';
import { verify } from './did.mjs';

const without = (e, ...keys) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k)));
export const entryHash = e => digest(without(e, 'hash'));
export const sealText = e => canon(without(e, 'hash', 'sig'));
export const actText = a => canon(a);

/** Does this entry follow, and did whoever it names really sign it? Returns null, or what is wrong. */
export async function checkEntry(e, prev, host) {
  if (e.prev !== prev) return 'the chain is broken at entry ' + e.seq;
  if (entryHash(e) !== e.hash) return 'entry ' + e.seq + ' does not match its own hash';
  if (e.k === 'seal' || e.k === 'law') return (await verify(host, sealText(e), e.sig)) ? null : 'the host did not sign seal ' + e.seq;
  // The one thing a host may do on a Still's behalf is notice that they have left.
  if (e.k === 'act' && String(e.a.did || '').startsWith('did:key:') && !e.sig) return e.a.k === 'gone' ? null : 'act ' + e.seq + ' has no signature';
  if (e.k === 'act' && String(e.a.did || '').startsWith('did:key:')) return (await verify(e.a.did, actText(e.a), e.sig)) ? null : 'act ' + e.seq + ' was not signed by ' + e.a.did;
  return null;
}
