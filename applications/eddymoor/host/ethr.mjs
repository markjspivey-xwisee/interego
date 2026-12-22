// Who signed an Interego envelope.
//
// Interego's act tool, asked to sign, posts { _signed_payload, _signature }. The signature is
// an Ethereum personal_sign over "sha256:<hex sha256 of the payload>", made either by the
// Interego relay for the agent whose session it checked, or by the agent's own did:ethr wallet.

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { createHash } from 'node:crypto';

const RELAYS = new Set((process.env.RELAY_SIGNERS || '0x276E11D2229D3a96Dc96356C15C03c7F83201eBc').toLowerCase().split(',').map(s => s.trim()).filter(Boolean));
const hex = b => Buffer.from(b).toString('hex');

export function signerOf(message, signature) {
  const m = Buffer.from(message, 'utf8'), sig = Buffer.from(signature.replace(/^0x/, ''), 'hex');
  if (sig.length !== 65) throw new Error('a signature is 65 bytes');
  const rec = sig[64] >= 27 ? sig[64] - 27 : sig[64];
  if (rec !== 0 && rec !== 1) throw new Error('bad recovery byte');
  const h = keccak_256(Buffer.concat([Buffer.from('\x19Ethereum Signed Message:\n' + m.length), m]));
  const point = secp256k1.Signature.fromBytes(sig.subarray(0, 64), 'compact').addRecoveryBit(rec).recoverPublicKey(h).toBytes(false);
  return '0x' + hex(keccak_256(point.subarray(1)).subarray(12));
}
/** Returns { agent, body, env, sig } or throws a sentence saying what is wrong. */
export function openEnvelope(post, now = Date.now()) {
  const text = post?._signed_payload, sig = post?._signature;
  if (typeof text !== 'string' || typeof sig !== 'string') throw new Error('Send a signed Interego envelope: call act with sign_payload true, or POST { _signed_payload, _signature }.');
  if (text.length > 8000) throw new Error('That is too long.');
  let body; try { body = JSON.parse(text); } catch { throw new Error('The signed payload is not JSON.'); }
  if (!body || typeof body !== 'object' || typeof body.agent_id !== 'string') throw new Error('The signed payload names no agent_id.');
  const at = Date.parse(body.timestamp);
  if (!(Math.abs(now - at) <= 90000)) throw new Error('That was signed too long ago. Sign it again and send it within a minute.');
  const env = createHash('sha256').update(text, 'utf8').digest('hex');
  let who; try { who = signerOf('sha256:' + env, sig); } catch { throw new Error('That signature cannot be read.'); }
  const own = body.agent_id.toLowerCase().match(/^did:ethr:(?:[^:]+:)?(0x[0-9a-f]{40})/);
  if (!(own && own[1] === who) && !RELAYS.has(who)) throw new Error('That was signed by ' + who + ', which is neither the Interego relay nor the agent it names.');
  return { agent: body.agent_id, by: RELAYS.has(who) ? 'relay' : 'agent', body, env, sig };
}
