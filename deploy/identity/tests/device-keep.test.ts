import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { applyKeep, applyLeave, devicesOf, KeepCodes, KeepError, keepCeremonyMark, keepRequestHash, keepRequestPayload, KeepProofs, KeepSpent, keepTab, keepTabHash, parseKeepClients,
  parseKeepRequest, SpentLeaves, type DeviceOwner } from '../device-keep.js';
import { playKeyThumbprint, publicPlayKey } from '../provisional-play.js';

const APP = 'https://play.example';
const clients = parseKeepClients(JSON.stringify({ [APP]: { name: 'Emberwake', returnPath: '/keep', maxDevices: 2 } }));
const now = () => Math.floor(Date.now() / 1000);
function deviceKey() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicPlayKey(pair.publicKey.export({ format: 'jwk' }));
  const proof = (text: string) => sign('sha256', Buffer.from(text, 'utf8'), { key: pair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { jwk, thumbprint: playKeyThumbprint(jwk), proof };
}
function request(d = deviceKey(), over: Record<string, unknown> = {}) {
  const state = randomBytes(24).toString('base64url'); const expiresAt = now() + 100; const remove = (over.remove as string[] | undefined) ?? [];
  return { audience: APP, publicKeyJwk: d.jwk, state, expiresAt, remove, proof: d.proof(keepRequestPayload(APP, d.thumbprint, state, expiresAt, remove)), ...over };
}
const owner: DeviceOwner = { userId: 'u-pk-0123456789ab', ownerDid: 'did:web:id.example:users:u-pk-0123456789ab', webId: 'https://id.example/users/u-pk-0123456789ab/profile#me',
  name: 'Mark', documentUrl: 'https://pods.example/u-pk-0123456789ab/device-keys' };
const reason = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof KeepError ? `${e.status} ${e.code}` : (e as Error).message; } return 'no error'; };

test('configuration: an origin, a name, a return path and a device limit; anything else stops identity at start', () => {
  assert.deepEqual([...clients.entries()], [[APP, { name: 'Emberwake', returnPath: '/keep', maxDevices: 2 }]]);
  assert.equal(parseKeepClients(undefined).size, 0);
  assert.equal(parseKeepClients(JSON.stringify({ 'http://127.0.0.1:8961': { name: 'Local', returnPath: '/keep' } })).get('http://127.0.0.1:8961')!.maxDevices, 8);
  for (const bad of [{ 'http://play.example': { name: 'X', returnPath: '/keep' } }, { [APP]: { name: '<b>', returnPath: '/keep' } },
    { [APP]: { name: 'X', returnPath: '//evil.example' } }, { [APP]: { name: 'X', returnPath: '/keep?x=1' } }, { [APP]: { name: 'X', returnPath: '/keep', maxDevices: 0 } },
    { [`${APP}/path`]: { name: 'X', returnPath: '/keep' } }]) assert.throws(() => parseKeepClients(JSON.stringify(bad)), JSON.stringify(bad));
  assert.throws(() => parseKeepClients('[]'));
});

test('a request must be signed by the device key, for a configured application, with a short expiry', () => {
  const d = deviceKey(); const r = request(d);
  assert.equal(parseKeepRequest(r, clients, now()).thumbprint, d.thumbprint);
  assert.equal(reason(() => parseKeepRequest({ ...r, audience: 'https://other.example' }, clients, now())), '400 unknown_application');
  assert.equal(reason(() => parseKeepRequest({ ...r, state: r.state.slice(1) }, clients, now())), '401 invalid_device_proof');
  assert.equal(reason(() => parseKeepRequest({ ...r, publicKeyJwk: deviceKey().jwk }, clients, now())), '401 invalid_device_proof');
  assert.equal(reason(() => parseKeepRequest({ ...r, state: 'short' }, clients, now())), '400 invalid_keep_request');
  assert.equal(reason(() => parseKeepRequest({ ...r, publicKeyJwk: { ...d.jwk, d: 'secret' } }, clients, now())), '400 invalid_public_key');
  assert.equal(reason(() => parseKeepRequest(request(d, { expiresAt: now() + 500 }), clients, now())), '401 keep_request_expired');
  assert.equal(reason(() => parseKeepRequest(r, clients, now() + 101)), '401 keep_request_expired');
  // removals: other devices' thumbprints, signed with the request; never the device itself
  const other = deviceKey().thumbprint; const withRemove = request(d, { remove: [other] });
  withRemove.proof = d.proof(keepRequestPayload(APP, d.thumbprint, withRemove.state, withRemove.expiresAt, [other]));
  assert.deepEqual(parseKeepRequest(withRemove, clients, now()).remove, [other]);
  assert.equal(reason(() => parseKeepRequest({ ...withRemove, remove: [] }, clients, now())), '401 invalid_device_proof');
  assert.equal(reason(() => parseKeepRequest({ ...withRemove, remove: [d.thumbprint] }, clients, now())), '400 invalid_keep_request');
  assert.notEqual(keepRequestHash(parseKeepRequest(r, clients, now())), keepRequestHash(parseKeepRequest(request(d), clients, now())));
});

test('codes are sealed, bound and short-lived; a code from another key or issuer does not open', () => {
  const key = randomBytes(32); const codes = new KeepCodes(key, 'https://id.example');
  const code = codes.seal({ userId: owner.userId, audience: APP, thumbprint: 'tp', state: 's', remove: [] });
  assert.equal(codes.open(code).userId, owner.userId);
  assert.equal(reason(() => new KeepCodes(randomBytes(32), 'https://id.example').open(code)), '401 invalid_keep_code');
  assert.equal(reason(() => new KeepCodes(key, 'https://other.example').open(code)), '401 invalid_keep_code');
  const [body, sig] = code.slice(5).split('.'); const forged = JSON.parse(Buffer.from(body!, 'base64url').toString()); forged.userId = 'u-pk-someoneelse';
  assert.equal(reason(() => codes.open(`ikc1_${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${sig}`)), '401 invalid_keep_code');
  assert.equal(reason(() => new KeepCodes(key, 'https://id.example', () => now() + 121).open(code)), '401 keep_code_expired');
  assert.throws(() => new KeepCodes(randomBytes(16), 'https://id.example'));
});

test('a passkey proof for a request is taken once, and only while fresh', () => {
  let t = 1_000; const proofs = new KeepProofs(120_000, () => t);
  proofs.record('h1', 'u-pk-a'); assert.equal(proofs.take('h1'), 'u-pk-a'); assert.equal(proofs.take('h1'), undefined);
  proofs.record('h2', 'u-pk-a'); t += 120_001; assert.equal(proofs.take('h2'), undefined);
  // the mark binds the request to a tab's secret: same request, another tab, another mark
  const secret = 's'.repeat(43); const mark = keepCeremonyMark('r'.repeat(43), keepTabHash(secret));
  assert.match(mark, /^[A-Za-z0-9_-]{43}$/); assert.notEqual(mark, keepCeremonyMark('r'.repeat(43), keepTabHash('t'.repeat(43))));
  assert.notEqual(mark, keepCeremonyMark('q'.repeat(43), keepTabHash(secret)));
  assert.throws(() => keepTab('short'), (e: unknown) => e instanceof KeepError && e.code === 'invalid_keep_tab'); assert.equal(keepTab(secret), secret);
  // a spent code answers as before until it expires
  let s = 100; const spent = new KeepSpent<string>(() => s);
  spent.put('n1', 220, 'first'); assert.equal(spent.get('n1'), 'first'); assert.equal(spent.get('n2'), undefined); s = 220; assert.equal(spent.get('n1'), undefined);
});

test('the device list: add is idempotent, removals stay within the application, the limit holds, unreadable entries are dropped', () => {
  const a = deviceKey(); const b = deviceKey(); const c = deviceKey();
  const one = applyKeep(null, owner, { audience: APP, key: a.jwk, thumbprint: a.thumbprint, remove: [], maxDevices: 2 });
  assert.equal(one.changed, true); assert.deepEqual(devicesOf(one.document, APP).map(d => d.thumbprint), [a.thumbprint]);
  assert.equal(one.document.keys[0]!['@id'], `${owner.documentUrl}#key-${a.thumbprint}`); assert.equal(one.document.keys[0]!.controller, owner.ownerDid);
  assert.equal(JSON.stringify(one.document).includes('"d"'), false);
  assert.equal(applyKeep(one.document, owner, { audience: APP, key: a.jwk, thumbprint: a.thumbprint, remove: [], maxDevices: 2 }).changed, false);
  const other = applyKeep(one.document, owner, { audience: 'https://else.example', key: b.jwk, thumbprint: b.thumbprint, remove: [], maxDevices: 2 }).document;
  const two = applyKeep(other, owner, { audience: APP, key: b.jwk, thumbprint: b.thumbprint, remove: [], maxDevices: 2 }).document;
  assert.equal(devicesOf(two, APP).length, 2);
  assert.equal(reason(() => applyKeep(two, owner, { audience: APP, key: c.jwk, thumbprint: c.thumbprint, remove: [], maxDevices: 2 })), '409 too_many_devices');
  const swapped = applyKeep(two, owner, { audience: APP, key: c.jwk, thumbprint: c.thumbprint, remove: [a.thumbprint, b.thumbprint], maxDevices: 2 });
  assert.deepEqual(swapped.removed.sort(), [a.thumbprint, b.thumbprint].sort());
  assert.deepEqual(devicesOf(swapped.document, APP).map(d => d.thumbprint), [c.thumbprint]);
  assert.deepEqual(devicesOf(swapped.document, 'https://else.example').map(d => d.thumbprint), [b.thumbprint], 'another application\'s device is not removed');
  const left = applyLeave(swapped.document, owner, APP, c.thumbprint); assert.equal(left.changed, true); assert.equal(devicesOf(left.document, APP).length, 0);
  assert.equal(applyLeave(left.document, owner, APP, c.thumbprint).changed, false);
  const tampered = { keys: [{ ...one.document.keys[0]!, thumbprint: b.thumbprint }, { audience: APP }] };
  assert.equal(applyLeave(tampered, owner, APP, 'x').document.keys.length, 0, 'an entry whose thumbprint is not its key\'s is not carried');
});

test('a signed leave is used once', () => {
  const spent = new SpentLeaves(); const exp = now() + 60;
  assert.equal(spent.use('p1', exp), true); assert.equal(spent.use('p1', exp), false); assert.equal(spent.use('p2', exp), true);
});
