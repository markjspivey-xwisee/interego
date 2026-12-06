/**
 * Keep a device for an application ("Keep this player"). An application that lets people use it with a key held in their
 * browser (a non-extractable P-256 key, as for provisional Play) can have that key kept under the person's Interego owner:
 * the person proves themselves with a passkey on this server's own origin, and identity lists the device's PUBLIC key in the
 * owner's pod at `<pod>/device-keys`, a public JSON-LD document that only identity writes. The application then checks a key
 * against that document, as it checks an agent against `<pod>/agents`. No secret, token or passkey reaches the application,
 * and no private key leaves the device. Off unless DEVICE_KEEP_CLIENTS names the application. See DEVICE-KEEP.md.
 */
import * as crypto from 'node:crypto';
import { isBase64Url, isGuestReturnPath, playKeyThumbprint, playOrigin, publicPlayKey, verifyPlayProof, type PublicPlayKey } from './provisional-play.js';

export type KeepClient = { name: string; returnPath: string; maxDevices: number };
export class KeepError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
const fail = (status: number, code: string): never => { throw new KeepError(status, code); };

/** The most devices one owner may keep for one application, when its entry names none. */
export const DEFAULT_MAX_DEVICES = 8;
/** How long a request, a code and a leave stay good, in seconds. */
export const KEEP_WINDOW_SECONDS = 120;

/**
 * DEVICE_KEEP_CLIENTS: JSON `{ "<https origin>": { "name": "Emberwake", "returnPath": "/keep", "maxDevices": 8 } }`.
 * http is allowed for loopback origins only (tests). A malformed value stops identity at start rather than being ignored.
 */
export function parseKeepClients(raw: string | undefined): ReadonlyMap<string, KeepClient> {
  if (!raw || !raw.trim()) return new Map();
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid DEVICE_KEEP_CLIENTS');
  const clients = new Map<string, KeepClient>();
  for (const [audience, value] of Object.entries(parsed as Record<string, unknown>)) {
    playOrigin(audience);
    const v = value as Partial<KeepClient> | null;
    if (!v || typeof v !== 'object') throw new Error('Invalid device keep application');
    if (typeof v.name !== 'string' || !/^[\p{L}\p{N} .'&:-]{1,40}$/u.test(v.name)) throw new Error('Invalid device keep application name');
    if (!isGuestReturnPath(v.returnPath)) throw new Error('Invalid device keep return path');
    const max = v.maxDevices ?? DEFAULT_MAX_DEVICES;
    if (!Number.isInteger(max) || max < 1 || max > 32) throw new Error('Invalid device keep device limit');
    clients.set(audience, { name: v.name, returnPath: v.returnPath, maxDevices: max });
  }
  return clients;
}

/** A device's public P-256 key (as provisional Play reads one: no private part), or a 400 of this module's own. */
export function devicePublicKey(value: unknown): PublicPlayKey {
  try { return publicPlayKey(value); } catch { return fail(400, 'invalid_public_key'); }
}

export const keepRequestPayload = (audience: string, thumbprint: string, state: string, expiresAt: number, remove: readonly string[]): string =>
  ['interego-keep-request-v1', audience, thumbprint, state, String(expiresAt), remove.join(',')].join('\n');
export const keepExchangePayload = (issuer: string, code: string): string => `interego-keep-exchange-v1\n${issuer}\n${code}`;
export const keepLeavePayload = (issuer: string, audience: string, userId: string, thumbprint: string, expiresAt: number): string =>
  ['interego-keep-leave-v1', issuer, audience, userId, thumbprint, String(expiresAt)].join('\n');

export interface KeepRequest {
  audience: string; publicKeyJwk: PublicPlayKey; thumbprint: string; state: string; expiresAt: number; remove: string[]; proof: string;
}
/**
 * A request as the application's page sent it (in `/keep#req=`): a configured audience, the device's public key, a state of
 * 20 to 128 base64url characters, an expiry within the window, at most 8 thumbprints of other devices to remove, and the
 * device key's signature over keepRequestPayload. It proves possession of the key, not who the person is.
 */
export function parseKeepRequest(value: unknown, clients: ReadonlyMap<string, KeepClient>, now: number): KeepRequest {
  const v = value as Partial<KeepRequest> & { remove?: unknown } | null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(400, 'invalid_keep_request');
  const audience = typeof v.audience === 'string' ? v.audience : '';
  if (!clients.has(audience)) return fail(400, 'unknown_application');
  const key = devicePublicKey(v.publicKeyJwk);
  const thumbprint = playKeyThumbprint(key);
  const remove = v.remove === undefined ? [] : v.remove;
  if (!Array.isArray(remove) || remove.length > 8 || !remove.every(t => isBase64Url(t, 32) && t !== thumbprint)
    || new Set(remove).size !== remove.length) return fail(400, 'invalid_keep_request');
  if (!isBase64Url(v.state) || v.state.length < 20 || v.state.length > 128) return fail(400, 'invalid_keep_request');
  if (!Number.isInteger(v.expiresAt) || Number(v.expiresAt) <= now || Number(v.expiresAt) > now + KEEP_WINDOW_SECONDS) return fail(401, 'keep_request_expired');
  if (!verifyPlayProof(key, keepRequestPayload(audience, thumbprint, v.state, Number(v.expiresAt), remove as string[]), v.proof))
    return fail(401, 'invalid_device_proof');
  return { audience, publicKeyJwk: key, thumbprint, state: v.state, expiresAt: Number(v.expiresAt), remove: remove as string[], proof: v.proof as string };
}
/** The hash a passkey ceremony is bound to: one request, one ceremony. */
export const keepRequestHash = (r: KeepRequest): string => crypto.createHash('sha256')
  .update(JSON.stringify([r.audience, r.thumbprint, r.state, r.expiresAt, r.remove, r.proof])).digest('base64url');

/**
 * What a ceremony is marked with: the request AND the browser tab that asked for it. The request alone is not enough, because
 * whoever wrote the link knows it. The page makes a secret no one else has, sends only its SHA-256 with /keep/options, and
 * shows the secret itself to /keep/approve; a caller who knows the request but not the tab's secret finds no proof.
 */
export const keepTabHash = (secret: string): string => crypto.createHash('sha256').update(secret, 'utf8').digest('base64url');
export const keepCeremonyMark = (requestHash: string, tabHash: string): string => crypto.createHash('sha256')
  .update(`interego-device-keep-mark-v1.${requestHash}.${tabHash}`).digest('base64url');
const TAB = /^[A-Za-z0-9_-]{43}$/;
export const keepTab = (v: unknown): string => typeof v === 'string' && TAB.test(v) ? v : fail(400, 'invalid_keep_tab');

export interface KeepCodeClaims { v: 1; iss: string; userId: string; audience: string; thumbprint: string; state: string; remove: string[]; exp: number; n: string }
/**
 * The code the person's browser carries back to the application: sealed by identity (HMAC with a key derived from
 * TOKEN_SIGNING_KEY for this use only), good for 120 s, bound to the owner, the application, the device key and the state.
 * It is not a bearer credential: exchanging it also takes the device key's signature over it.
 */
export class KeepCodes {
  private readonly key: Buffer;
  constructor(signingKey: Uint8Array, private readonly issuer: string, private readonly now: () => number = () => Math.floor(Date.now() / 1000)) {
    if (signingKey.byteLength < 32) throw new Error('Device keep signing key must be at least 32 bytes');
    this.key = Buffer.from(crypto.hkdfSync('sha256', signingKey, Buffer.alloc(0), Buffer.from('interego-device-keep-code-v1'), 32));
  }
  seal(c: Omit<KeepCodeClaims, 'v' | 'iss' | 'exp' | 'n'>): string {
    const claims: KeepCodeClaims = { v: 1, iss: this.issuer, ...c, exp: this.now() + KEEP_WINDOW_SECONDS, n: crypto.randomBytes(12).toString('base64url') };
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `ikc1_${body}.${crypto.createHmac('sha256', this.key).update(body).digest('base64url')}`;
  }
  open(code: unknown): KeepCodeClaims {
    if (typeof code !== 'string' || code.length > 4096) return fail(400, 'invalid_keep_code');
    const m = /^ikc1_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(code);
    if (!m) return fail(401, 'invalid_keep_code');
    const expected = crypto.createHmac('sha256', this.key).update(m[1]!).digest();
    if (!crypto.timingSafeEqual(expected, Buffer.from(m[2]!, 'base64url'))) return fail(401, 'invalid_keep_code');
    let c: KeepCodeClaims; try { c = JSON.parse(Buffer.from(m[1]!, 'base64url').toString('utf8')); } catch { return fail(401, 'invalid_keep_code'); }
    if (c.v !== 1 || c.iss !== this.issuer || !Number.isInteger(c.exp)) return fail(401, 'invalid_keep_code');
    if (c.exp <= this.now()) return fail(401, 'keep_code_expired');
    return c;
  }
}

/**
 * Codes already exchanged, in this process: a code changes the device list once. Exchanging it again (a retry, or a replay
 * after the device was removed or left) answers what the first exchange answered and changes nothing.
 */
export class KeepSpent<T> {
  private readonly spent = new Map<string, { exp: number; result: T }>();
  constructor(private readonly now: () => number = () => Math.floor(Date.now() / 1000)) {}
  get(nonce: string): T | undefined { const e = this.spent.get(nonce); return e && e.exp > this.now() ? e.result : undefined; }
  put(nonce: string, exp: number, result: T): void {
    const t = this.now();
    for (const [k, e] of this.spent) if (e.exp <= t) this.spent.delete(k);
    if (this.spent.size >= 5000) this.spent.delete(this.spent.keys().next().value!);
    this.spent.set(nonce, { exp, result });
  }
}

/** Passkey ceremonies bound to a keep request, in this process (both requests of one person reach the same instance). */
export class KeepProofs {
  private readonly proofs = new Map<string, { userId: string; at: number }>();
  constructor(private readonly ttlMs = KEEP_WINDOW_SECONDS * 1000, private readonly now: () => number = Date.now) {}
  record(hash: string, userId: string): void {
    const t = this.now();
    for (const [k, p] of this.proofs) if (t - p.at > this.ttlMs) this.proofs.delete(k);
    if (this.proofs.size >= 1000) this.proofs.delete(this.proofs.keys().next().value!);
    this.proofs.set(hash, { userId, at: t });
  }
  /** The owner who proved themselves for this request, once. */
  take(hash: string): string | undefined {
    const p = this.proofs.get(hash); this.proofs.delete(hash);
    return p && this.now() - p.at <= this.ttlMs ? p.userId : undefined;
  }
}

/** A device entry of `<pod>/device-keys`. */
export interface DeviceKeyEntry {
  '@id': string; '@type': 'sec:JsonWebKey2020'; controller: string; publicKeyJwk: PublicPlayKey; thumbprint: string; audience: string; created: string;
}
export interface DeviceKeyDocument {
  '@context': Record<string, unknown>; '@id': string; userId: string; controller: string; owner: { '@id': string; name: string };
  updated: string; keys: DeviceKeyEntry[];
}
export const DEVICE_KEYS_CONTEXT = {
  sec: 'https://w3id.org/security#', dct: 'http://purl.org/dc/terms/', foaf: 'http://xmlns.com/foaf/0.1/', xsd: 'http://www.w3.org/2001/XMLSchema#',
  controller: { '@id': 'sec:controller', '@type': '@id' }, owner: { '@id': 'dct:creator', '@type': '@id' }, name: 'foaf:name',
  userId: 'dct:identifier', keys: { '@id': 'sec:verificationMethod', '@container': '@set' }, publicKeyJwk: { '@id': 'sec:publicKeyJwk', '@type': '@json' },
  thumbprint: 'dct:identifier', audience: { '@id': 'dct:audience', '@type': '@id' }, created: { '@id': 'dct:created', '@type': 'xsd:dateTime' },
  updated: { '@id': 'dct:modified', '@type': 'xsd:dateTime' },
} as const;
export interface DeviceOwner { userId: string; ownerDid: string; webId: string; name: string; documentUrl: string }

/** What a stored document holds that this server wrote: entries it can read; anything else is dropped on the next write. */
function entries(prev: unknown): DeviceKeyEntry[] {
  const keys = (prev as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys)) return [];
  return keys.filter((k): k is DeviceKeyEntry => {
    try { return !!k && typeof k.audience === 'string' && typeof k.created === 'string' && typeof k.thumbprint === 'string'
      && playKeyThumbprint(publicPlayKey(k.publicKeyJwk)) === k.thumbprint; } catch { return false; }
  });
}
function document(owner: DeviceOwner, keys: DeviceKeyEntry[], now: Date): DeviceKeyDocument {
  return { '@context': DEVICE_KEYS_CONTEXT, '@id': owner.documentUrl, userId: owner.userId, controller: owner.ownerDid,
    owner: { '@id': owner.webId, name: owner.name }, updated: now.toISOString(), keys };
}
/**
 * The document with this device kept for this application and the listed other devices of the same application removed.
 * Keeping a device already listed changes nothing (an exchange sent again is answered the same). Past the application's
 * limit: 409 too_many_devices (remove one first, which this same request may do).
 */
export function applyKeep(prev: unknown, owner: DeviceOwner, input: { audience: string; key: PublicPlayKey; thumbprint: string; remove: readonly string[]; maxDevices: number; now?: Date }): { document: DeviceKeyDocument; changed: boolean; removed: string[] } {
  const now = input.now ?? new Date();
  const before = entries(prev);
  const removed = before.filter(k => k.audience === input.audience && input.remove.includes(k.thumbprint)).map(k => k.thumbprint);
  let keys = before.filter(k => !(k.audience === input.audience && input.remove.includes(k.thumbprint)));
  const listed = keys.some(k => k.audience === input.audience && k.thumbprint === input.thumbprint);
  if (!listed) {
    if (keys.filter(k => k.audience === input.audience).length >= input.maxDevices) return fail(409, 'too_many_devices');
    keys = [...keys, { '@id': `${owner.documentUrl}#key-${input.thumbprint}`, '@type': 'sec:JsonWebKey2020', controller: owner.ownerDid,
      publicKeyJwk: input.key, thumbprint: input.thumbprint, audience: input.audience, created: now.toISOString() }];
  }
  const changed = !listed || removed.length > 0 || !prev || (prev as { owner?: { name?: string } }).owner?.name !== owner.name;
  return { document: document(owner, keys, now), changed, removed };
}
/** The document without this device of this application. */
export function applyLeave(prev: unknown, owner: DeviceOwner, audience: string, thumbprint: string, now = new Date()): { document: DeviceKeyDocument; changed: boolean } {
  const before = entries(prev);
  const keys = before.filter(k => !(k.audience === audience && k.thumbprint === thumbprint));
  return { document: document(owner, keys, now), changed: keys.length !== before.length };
}
/** The devices of one application, as an answer gives them. */
export const devicesOf = (doc: DeviceKeyDocument, audience: string) =>
  doc.keys.filter(k => k.audience === audience).map(k => ({ thumbprint: k.thumbprint, created: k.created }));

/** Leaves already answered, so one signed leave is used once (in this process; a leave sent again removes nothing more). */
export class SpentLeaves {
  private readonly spent = new Map<string, number>();
  use(proof: string, expiresAt: number, now = Math.floor(Date.now() / 1000)): boolean {
    for (const [k, exp] of this.spent) if (exp <= now) this.spent.delete(k);
    if (this.spent.has(proof)) return false;
    if (this.spent.size >= 10000) this.spent.delete(this.spent.keys().next().value!);
    this.spent.set(proof, expiresAt); return true;
  }
}
