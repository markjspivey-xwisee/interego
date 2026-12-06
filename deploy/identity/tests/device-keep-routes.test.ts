import { after, before, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { createServer as createProbe, type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { assertion, attest, softPasskey } from './soft-authenticator.js';
import { closeServer, stopChild } from './teardown.js';
import { inlineScripts } from './inline-scripts.js';
import { keepRequestPayload } from '../device-keep.js';
import { playKeyThumbprint, publicPlayKey } from '../provisional-play.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Route fixtures exercise deliberately untyped JSON responses.
type RecordValue = Record<string, any>;
const APP = 'https://play.example';
// The stand-in pod: documents with strong ETags, conditional PUT, container listings, DELETE. A container with nothing in it is 404.
const docs = new Map<string, { body: string; type: string; etag: string }>(); let rev = 0;
const writes: Array<{ path: string; ifMatch?: string; ifNoneMatch?: string }> = [];
let identity: ChildProcess | undefined; let store: Server | undefined; let base = ''; let podBase = ''; let output = '';
async function freePort(): Promise<number> {
  const probe = createProbe(); await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve)); const port = (probe.address() as AddressInfo).port;
  await new Promise<void>(resolve => probe.close(() => resolve())); return port;
}
async function startIdentity(keepClients: string | undefined) {
  await stopChild(identity); output = '';
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: new URL(base).port, BASE_URL: base, CSS_URL: podBase, CSS_PUBLIC_URL: 'https://pods.example.com/', RELAY_URL: 'http://127.0.0.1:9',
    WEBAUTHN_RP_ORIGINS: base, TOKEN_SIGNING_KEY: randomBytes(32).toString('base64'), JANITOR_INTERVAL_MS: '0', UNCONFIRMED_SETTLE_MS: '0' };
  delete env['DEVICE_KEEP_CLIENTS']; if (keepClients !== undefined) env['DEVICE_KEEP_CLIENTS'] = keepClients;
  identity = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env, stdio: ['ignore', 'pipe', 'pipe'] });
  identity.stdout!.on('data', chunk => { output = (output + String(chunk)).slice(-20_000); }); identity.stderr!.on('data', chunk => { output = (output + String(chunk)).slice(-20_000); });
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (identity.exitCode !== null) throw new Error(output);
    try { const health = await (await fetch(base + '/health')).json() as RecordValue; if (health.accountIndex.complete) break; } catch { /* startup */ }
    if (Date.now() > deadline) throw new Error('Identity fixture did not become ready: ' + output); await new Promise(resolve => setTimeout(resolve, 100));
  }
}
before(async () => {
  base = `http://localhost:${await freePort()}`;
  store = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://pods').pathname); const chunks: Buffer[] = []; for await (const c of request) chunks.push(Buffer.from(c));
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (path.endsWith('/')) {
        const kids = new Set([...docs.keys()].filter(k => k.startsWith(path) && k !== path).map(k => k.slice(path.length).split('/')[0]! + (k.slice(path.length).includes('/') ? '/' : '')));
        if (path !== '/' && !kids.size) { response.writeHead(404).end(); return; }
        response.writeHead(200, { 'content-type': 'text/turtle' }); response.end(request.method === 'HEAD' ? '' : `@prefix ldp: <http://www.w3.org/ns/ldp#> . <> a ldp:Container${kids.size ? '; ldp:contains ' + [...kids].map(k => `<${k}>`).join(', ') : ''} .`); return;
      }
      const d = docs.get(path); if (!d) { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'content-type': d.type, etag: d.etag }); response.end(request.method === 'HEAD' ? '' : d.body); return;
    }
    if (request.method === 'PUT') {
      if (path.endsWith('/')) { response.writeHead(201).end(); return; }
      const d = docs.get(path); const ifMatch = request.headers['if-match'] as string | undefined; const ifNoneMatch = request.headers['if-none-match'] as string | undefined;
      writes.push({ path, ...(ifMatch ? { ifMatch } : {}), ...(ifNoneMatch ? { ifNoneMatch } : {}) });
      if ((ifMatch && d?.etag !== ifMatch) || (ifNoneMatch === '*' && d)) { response.writeHead(412).end(); return; }
      docs.set(path, { body: Buffer.concat(chunks).toString(), type: String(request.headers['content-type'] ?? ''), etag: `"r${++rev}"` }); response.writeHead(d ? 205 : 201).end(); return;
    }
    if (request.method === 'DELETE') { response.writeHead(docs.delete(path) ? 205 : 404).end(); return; }
    response.writeHead(405).end();
  });
  await new Promise<void>(resolve => store!.listen(0, '127.0.0.1', resolve)); podBase = `http://127.0.0.1:${(store!.address() as AddressInfo).port}/`;
});
after(async () => { await stopChild(identity); await closeServer(store); });

async function post(path: string, body: unknown, options: { origin?: string; token?: string } = {}) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(options.origin === undefined ? {} : { origin: options.origin }),
    ...(options.token ? { authorization: 'Bearer ' + options.token } : {}) }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as RecordValue };
}
function deviceKey() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' }); const jwk = publicPlayKey(pair.publicKey.export({ format: 'jwk' }));
  return { jwk, thumbprint: playKeyThumbprint(jwk), proof: (text: string) => sign('sha256', Buffer.from(text, 'utf8'), { key: pair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url') };
}
function request(d: ReturnType<typeof deviceKey>, remove: string[] = []) {
  const state = randomBytes(24).toString('base64url'); const expiresAt = Math.floor(Date.now() / 1000) + 100;
  return { audience: APP, publicKeyJwk: d.jwk, state, expiresAt, remove, proof: d.proof(keepRequestPayload(APP, d.thumbprint, state, expiresAt, remove)) };
}
/** What the keep page holds in its tab: a secret, whose hash alone goes to /keep/options. */
const tabOf = () => { const secret = randomBytes(32).toString('base64url'); return { secret, hash: createHash('sha256').update(secret, 'utf8').digest('base64url') }; };
const T = tabOf();
const passkey = softPasskey(); let counter = 0;
/** The page's steps: options, the ceremony through the existing routes, approve. */
async function ceremony(req: RecordValue, create?: string) {
  const options = await post('/keep/options', { req, tab: T.hash }, { origin: base }); assert.equal(options.status, 200, JSON.stringify(options.body));
  if (create) {
    const ro = await post('/auth/webauthn/register-options', { name: create, keep: options.body.hash }, { origin: base }); assert.equal(ro.status, 200, JSON.stringify(ro.body));
    const registered = await post('/auth/webauthn/register', { response: attest(passkey, ro.body.challenge, base, 'localhost') }, { origin: base });
    assert.equal(registered.status, 200, JSON.stringify(registered.body)); assert.deepEqual(registered.body, { verified: true, keep: true }, 'no session is issued to the keep page');
  } else {
    const signedIn = await post('/auth/webauthn/authenticate', { response: assertion(passkey, options.body.options.challenge, base, 'localhost', ++counter) }, { origin: base });
    assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body)); assert.deepEqual(signedIn.body, { verified: true, keep: true });
  }
  // Whoever wrote the link knows the request, and can send identity's Origin from a server: without the tab's secret there
  // is no proof to take, and trying takes nothing from the tab that has it.
  assert.equal((await post('/keep/approve', { req, tab: tabOf().secret }, { origin: base })).body.error, 'keep_passkey_required', 'the request alone does not approve');
  assert.equal((await post('/keep/approve', { req, tab: T.hash }, { origin: base })).body.error, 'keep_passkey_required', 'nor does the hash that went over the wire');
  assert.equal((await post('/keep/approve', { req }, { origin: base })).body.error, 'invalid_keep_tab');
  const approved = await post('/keep/approve', { req, tab: T.secret }, { origin: base }); assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const fragment = new URLSearchParams(new URL(approved.body.redirect).hash.slice(1));
  assert.ok(approved.body.redirect.startsWith(`${APP}/keep#code=`)); assert.equal(fragment.get('state'), req.state);
  return fragment.get('code')!;
}
const exchange = (d: ReturnType<typeof deviceKey>, code: string, proofKey = d) => post('/keep/exchange', { code, publicKeyJwk: d.jwk, proof: proofKey.proof(`interego-keep-exchange-v1\n${base}\n${code}`) });
const deviceDoc = (userId: string) => JSON.parse(docs.get(`/${userId}/device-keys`)!.body) as RecordValue;

test('off unless DEVICE_KEEP_CLIENTS names an application: no page, no routes, a keep mark on a ceremony is ignored', async () => {
  await startIdentity(undefined);
  assert.equal((await fetch(base + '/keep')).status, 404); assert.equal((await fetch(base + '/.well-known/device-keep')).status, 404);
  assert.equal((await fetch(base + '/keep/options', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: '{}' })).status, 404);
  const other = softPasskey(); const ro = await post('/auth/webauthn/register-options', { name: 'Plain', keep: 'A'.repeat(43) }, { origin: base });
  const registered = await post('/auth/webauthn/register', { response: attest(other, ro.body.challenge, base, 'localhost') }, { origin: base });
  assert.equal(registered.status, 200); assert.ok(typeof registered.body.token === 'string', 'an ordinary registration still gets its session');
  await assert.rejects(startIdentity('{"https://play.example":{"name":"X","returnPath":"no-slash"}}'), 'a malformed setting stops identity at start');
});

test('keep, a second device with the same passkey, remove one with the passkey, leave with the device key', async () => {
  await startIdentity(JSON.stringify({ [APP]: { name: 'Emberwake', returnPath: '/keep', maxDevices: 3 } }));
  const meta = await (await fetch(base + '/.well-known/device-keep')).json() as RecordValue;
  assert.deepEqual(meta.applications, [{ audience: APP, name: 'Emberwake', returnPath: '/keep', maxDevices: 3 }]);
  // the page: hash-only CSP, no framing, exactly one inline script, whose hash the policy names
  const page = await fetch(base + '/keep'); const html = await page.text(); const csp = page.headers.get('content-security-policy') ?? '';
  assert.equal(page.headers.get('x-frame-options'), 'DENY'); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /connect-src 'self'/);
  const scripts = inlineScripts(html); assert.equal(scripts.length, 1);
  assert.ok(csp.includes(`'sha256-${createHash('sha256').update(scripts[0]!, 'utf8').digest('base64')}'`));
  const a = deviceKey(); const b = deviceKey(); const reqA = request(a);
  // guards before any ceremony
  assert.equal((await post('/keep/options', { req: reqA, tab: T.hash }, { origin: APP })).status, 403, 'only identity\'s own page starts a ceremony');
  assert.equal((await post('/keep/options', { req: reqA }, { origin: base })).body.error, 'invalid_keep_tab', 'a ceremony is started for a tab');
  assert.equal((await post('/keep/approve', { req: reqA, tab: T.secret }, { origin: base })).body.error, 'keep_passkey_required');
  // a plain sign-in ceremony is not a keep proof, and a keep ceremony is not a session
  const codeA = await ceremony(reqA, 'Mark');
  assert.equal((await post('/keep/approve', { req: reqA, tab: T.secret }, { origin: base })).body.error, 'keep_passkey_required', 'one ceremony approves one request once');
  assert.equal((await exchange(b, codeA)).body.error, 'wrong_device', 'a code is bound to the device key that asked');
  assert.equal((await exchange(a, codeA, b)).body.error, 'invalid_device_proof');
  const keptA = await exchange(a, codeA); assert.equal(keptA.status, 200, JSON.stringify(keptA.body));
  const userId = keptA.body.userId as string;
  assert.equal(userId, passkey.userId); assert.equal(keptA.body.name, 'Mark'); assert.equal(keptA.body.podUrl, `https://pods.example.com/${userId}/`);
  assert.equal(keptA.body.devicesUrl, `https://pods.example.com/${userId}/device-keys`); assert.deepEqual(keptA.body.devices.map((d: RecordValue) => d.thumbprint), [a.thumbprint]);
  const first = writes.filter(w => w.path === `/${userId}/device-keys`); assert.deepEqual(first, [{ path: `/${userId}/device-keys`, ifNoneMatch: '*' }], 'created only where there was none');
  const doc = deviceDoc(userId); assert.equal(doc.controller, `did:web:${new URL(base).host}:users:${userId}`); assert.equal(doc.owner.name, 'Mark');
  assert.equal(doc.keys[0].publicKeyJwk.x, a.jwk.x); assert.equal(doc.keys[0].audience, APP); assert.equal(JSON.stringify(doc).includes(passkey.id), false, 'no passkey in the public list');
  assert.equal((await exchange(a, codeA)).body.devices.length, 1, 'exchanging again adds nothing');
  // second device: the same passkey, usernameless
  const keptB = await exchange(b, await ceremony(request(b))); assert.equal(keptB.status, 200, JSON.stringify(keptB.body));
  assert.equal(keptB.body.userId, userId); assert.equal(keptB.body.devices.length, 2);
  assert.ok(writes.filter(w => w.path === `/${userId}/device-keys`).at(-1)!.ifMatch, 'later writes are conditional on what was read');
  // remove A from B, with the passkey
  const codeRemove = await ceremony(request(b, [a.thumbprint]));
  const removed = await exchange(b, codeRemove); assert.deepEqual(removed.body.removed, [a.thumbprint]);
  assert.deepEqual(deviceDoc(userId).keys.map((k: RecordValue) => k.thumbprint), [b.thumbprint]);
  // A's own code is still inside its 120 s: replaying it answers as before and does not put the removed device back
  const replayA = await exchange(a, codeA); assert.equal(replayA.status, 200); assert.deepEqual(replayA.body, keptA.body, 'a second exchange answers what the first did');
  assert.deepEqual(deviceDoc(userId).keys.map((k: RecordValue) => k.thumbprint), [b.thumbprint], 'a spent code does not restore a removed device');
  // B leaves with its own key: no passkey; the same signed leave works once
  const expiresAt = Math.floor(Date.now() / 1000) + 60; const leave = { userId, audience: APP, publicKeyJwk: b.jwk, expiresAt,
    proof: b.proof(['interego-keep-leave-v1', base, APP, userId, b.thumbprint, String(expiresAt)].join('\n')) };
  assert.equal((await post('/keep/leave', { ...leave, proof: a.proof(['interego-keep-leave-v1', base, APP, userId, b.thumbprint, String(expiresAt)].join('\n')) })).body.error, 'invalid_device_proof');
  const left = await post('/keep/leave', leave); assert.equal(left.status, 200, JSON.stringify(left.body)); assert.equal(left.body.removed, true);
  assert.equal((await post('/keep/leave', leave)).status, 409);
  assert.equal(deviceDoc(userId).keys.length, 0);
  // nor does B's last code put B back after it left, or repeat its removal list
  assert.equal((await exchange(b, codeRemove)).status, 200); assert.equal(deviceDoc(userId).keys.length, 0, 'a spent code does not restore a device that left');
  // an ordinary sign-in with the same passkey still gets its session
  const challenge = await post('/challenges', { purpose: 'webauthn-authenticate' }, { origin: base });
  const plain = await post('/auth/webauthn/authenticate', { response: assertion(passkey, challenge.body.nonce, base, 'localhost', ++counter) }, { origin: base });
  assert.equal(plain.status, 200); assert.ok(typeof plain.body.token === 'string');
  // deleting the account deletes its device list
  await exchange(a, await ceremony(request(a))); assert.equal(deviceDoc(userId).keys.length, 1);
  const deleted = await post('/users/me/delete', {}, { token: plain.body.token }); assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  for (let i = 0; i < 40 && docs.has(`/${userId}/device-keys`); i++) await new Promise(resolve => setTimeout(resolve, 50));   // sent once the deletion is answered
  assert.equal(docs.has(`/${userId}/device-keys`), false);
  const codeAfter = await post('/keep/options', { req: request(a), tab: T.hash }, { origin: base }); assert.equal(codeAfter.status, 200);
});

test('a code expires, a request past its window is refused, and the device limit holds', async () => {
  await startIdentity(JSON.stringify({ [APP]: { name: 'Emberwake', returnPath: '/keep', maxDevices: 1 } }));
  const late = request(deviceKey()); late.expiresAt = Math.floor(Date.now() / 1000) + 500;
  assert.equal((await post('/keep/options', { req: late, tab: T.hash }, { origin: base })).body.error, 'keep_request_expired');
  const other = softPasskey(); const one = deviceKey(); const two = deviceKey();
  const reqOne = request(one); const opt = await post('/keep/options', { req: reqOne, tab: T.hash }, { origin: base });
  const ro = await post('/auth/webauthn/register-options', { name: 'Solo', keep: opt.body.hash }, { origin: base });
  assert.equal((await post('/auth/webauthn/register', { response: attest(other, ro.body.challenge, base, 'localhost') }, { origin: base })).body.keep, true);
  const approved = await post('/keep/approve', { req: reqOne, tab: T.secret }, { origin: base }); const code = new URLSearchParams(new URL(approved.body.redirect).hash.slice(1)).get('code')!;
  assert.equal((await exchange(one, code)).status, 200);
  const reqTwo = request(two); const opt2 = await post('/keep/options', { req: reqTwo, tab: T.hash }, { origin: base });
  assert.equal((await post('/auth/webauthn/authenticate', { response: assertion(other, opt2.body.options.challenge, base, 'localhost', 1) }, { origin: base })).body.keep, true);
  const approved2 = await post('/keep/approve', { req: reqTwo, tab: T.secret }, { origin: base }); const code2 = new URLSearchParams(new URL(approved2.body.redirect).hash.slice(1)).get('code')!;
  assert.equal((await exchange(two, code2)).body.error, 'too_many_devices');
  assert.equal((await exchange(two, code2.slice(0, -2) + 'AA')).body.error, 'invalid_keep_code');
});
