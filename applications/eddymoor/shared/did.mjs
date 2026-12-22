// did:key identities on P-256, the same in a browser and in Node, with no dependencies.
// A browser's key is made non-extractable and never leaves it; the did is the public half.

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
const subtle = () => globalThis.crypto.subtle;

export function b58(bytes) {
  let n = 0n, s = '';
  for (const b of bytes) n = n * 256n + BigInt(b);
  while (n > 0n) { s = ALPHA[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b) break; s = '1' + s; }
  return s;
}
export function unb58(s, len) {
  let n = 0n;
  for (const c of s) { const i = ALPHA.indexOf(c); if (i < 0) throw new Error('not base58'); n = n * 58n + BigInt(i); }
  const out = new Uint8Array(len);
  for (let i = len - 1; i >= 0; i--) { out[i] = Number(n & 255n); n >>= 8n; }
  if (n) throw new Error('too long');
  return out;
}
export const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

function pow(b, e) { let r = 1n; b %= P; while (e > 0n) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n; } return r; }
export const IS_DID = /^did:key:zDn[1-9A-HJ-NP-Za-km-z]{45,50}$/;

/** did:key for an uncompressed P-256 point (65 bytes). */
export function didOf(raw) {
  const k = new Uint8Array(35);
  k[0] = 0x80; k[1] = 0x24; k[2] = raw[64] & 1 ? 3 : 2;
  k.set(raw.subarray(1, 33), 3);
  return 'did:key:z' + b58(k);
}
function pointOf(did) {
  if (!IS_DID.test(did)) throw new Error('not a P-256 did:key');
  const k = unb58(did.slice(9), 35);
  if (k[0] !== 0x80 || k[1] !== 0x24 || (k[2] !== 2 && k[2] !== 3)) throw new Error('not a P-256 did:key');
  let x = 0n;
  for (let i = 3; i < 35; i++) x = x * 256n + BigInt(k[i]);
  const y2 = (((x * x % P) * x - 3n * x + B) % P + P) % P;
  let y = pow(y2, (P + 1n) / 4n);
  if (x >= P || y * y % P !== y2) throw new Error('not a point on the curve');
  if ((y & 1n) !== BigInt(k[2] & 1)) y = P - y;
  const raw = new Uint8Array(65);
  raw[0] = 4; raw.set(k.subarray(3), 1);
  for (let i = 64; i > 32; i--) { raw[i] = Number(y & 255n); y >>= 8n; }
  return raw;
}
const keys = new Map();
async function keyOf(did) {
  let k = keys.get(did);
  if (!k) {
    k = await subtle().importKey('raw', pointOf(did), ALG, false, ['verify']);
    if (keys.size > 2000) keys.clear();
    keys.set(did, k);
  }
  return k;
}
export async function newKey(extractable = false) {
  const pair = await subtle().generateKey(ALG, extractable, ['sign', 'verify']);
  return { did: didOf(new Uint8Array(await subtle().exportKey('raw', pair.publicKey))), key: pair.privateKey };
}
export const exportKey = k => subtle().exportKey('jwk', k);
export async function importKey(jwk) {
  const pub = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
  const p = await subtle().importKey('jwk', pub, ALG, true, ['verify']);
  return { did: didOf(new Uint8Array(await subtle().exportKey('raw', p))), key: await subtle().importKey('jwk', jwk, ALG, false, ['sign']) };
}
const enc = new TextEncoder();
export const sign = async (key, text) => b64u(await subtle().sign(SIG, key, enc.encode(text)));
export async function verify(did, text, sig) {
  try { return await subtle().verify(SIG, await keyOf(did), unb64u(sig), enc.encode(text)); } catch { return false; }
}
