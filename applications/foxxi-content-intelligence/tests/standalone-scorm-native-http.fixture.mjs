import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';

// Run in a credential-free environment exactly like tools/smoke-foxxi-container.mjs.
// The bridge starts its own default-off listener; the disposable fixture mounts
// the Learning Links routes on a different loopback listener. No remote I/O.
const mounted = process.env.FOXXI_LINK_PILOT_ENABLED === 'true';
const isolatedUrl = 'https://pilot.fixture.invalid/synthetic-native/learning-links.json';
let podBody;
let podRevision = 0;
if (process.env.NODE_ENV !== 'test' ||
    process.env.FOXXI_LRS_BACKEND !== 'memory' ||
    process.env.FOXXI_TENANT_POD_URL !== 'http://127.0.0.1:9/container-smoke/' ||
    process.env.FOXXI_BRIDGE_PRIVATE_KEY !== '0x' + '11'.repeat(32) ||
    process.env.BRIDGE_DEPLOYMENT_URL !== (mounted ? 'https://bridge.fixture.invalid' : 'http://127.0.0.1:' + process.env.PORT)) {
  throw new Error('Run only in the credential-free loopback fixture environment');
}
const deadline = setTimeout(() => { console.error('Native HTTP fixture timed out'); process.exit(1); }, 45_000);

const listen = Server.prototype.listen;
Server.prototype.listen = function (port, ...rest) {
  if (typeof port !== 'number') throw new Error('Unexpected fixture server bind');
  if (typeof rest[0] === 'string') rest.shift();
  return listen.call(this, port, '127.0.0.1', ...rest);
};
const rawFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const to = new URL(input instanceof Request ? input.url : input);
  if (mounted && to.href === isolatedUrl) {
    const headers = new Headers(options?.headers);
    if (headers.get('authorization') !== 'Bearer local-fixture-only') return Promise.resolve(new Response(null, { status: 403 }));
    const etag = '"pilot-' + podRevision + '"';
    if (options?.method !== 'PUT') return Promise.resolve(podBody === undefined ? new Response(null, { status: 404 }) :
      new Response(podBody, { headers: { ETag: etag } }));
    if (podBody === undefined ? headers.get('if-none-match') !== '*' : headers.get('if-match') !== etag) {
      return Promise.resolve(new Response(null, { status: 412 }));
    }
    podBody = options.body; podRevision++;
    return Promise.resolve(new Response(null, { status: 204 }));
  }
  if (to.protocol !== 'http:' || to.hostname !== '127.0.0.1') throw new Error('Fixture fetch escaped loopback');
  return rawFetch(input, { ...options, redirect: 'manual' });
};
const browserTls = process.env.FOXXI_LOCAL_BROWSER_FIXTURE === 'true' ?
  await (await import('./standalone-scorm-browser-tls.fixture.mjs')).localBrowserTls(process.env.PORT) : null;
if (browserTls) process.env.BRIDGE_DEPLOYMENT_URL = browserTls.origin;
const [{ createFoxxiStandaloneScormEngine }, { StandaloneLearningLinks }, { standaloneLinkHandler }] = await Promise.all([
  import('../bridge/server.ts'), import('../src/standalone-learning-links.ts'),
  import('../src/standalone-learning-link-routes.ts'),
]);
const owner = { tenant: 'fixture', owner: 'did:web:fixture.invalid' };
const state = { links: {}, attempts: {} };
const links = new StandaloneLearningLinks({ async transact(action) { return action(state); } }, async () => true);
const course = (revision) => ({
  courseId: 'native-fixture-' + revision, title: 'Synthetic Foxxi Native Engine', masteryScore: 0.5, authoredBy: owner.owner,
  scos: [{ id: 'intro', title: 'Intro', body: 'Synthetic launch timing.', assessment: [{ question: 'What timer?', answerHash: createHash('sha256').update('37 seconds').digest('hex') }] }],
});
const pins = new Map([['v1', course('v1')], ['v2', course('v2')]]);
const player = createFoxxiStandaloneScormEngine(links, async pin => pins.get(pin) ?? null);
const urls = [];
let dispatch;
const server = createServer(async (req, res) => {
  let body;
  if (req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    body = Buffer.concat(chunks);
  }
  const reqUrl = new URL(req.url, urls[0]);
  try {
    let reply;
    if (reqUrl.pathname.startsWith('/learning-play/')) {
      reply = Response.json(await player.submit(reqUrl.pathname.split('/').at(-1), JSON.parse(body.toString() || '[]')));
    } else {
      reply = await dispatch(new Request(reqUrl, { method: req.method, headers: req.headers, ...(body ? { body } : {}) }));
    }
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch (err) { res.writeHead(500).end('Fixture failure'); console.error(err); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
urls.push(origin);
dispatch = standaloneLinkHandler({
  enabled: true, origin, links, startEngine: player.startEngine,
  async authenticateAuthor(req, verified) { return req.headers.get('authorization') === 'Bearer fixture' ? { scope: owner, verified } : null; },
  async resolvePublishedRevision(scope, selected) { return scope.tenant === owner.tenant && pins.has(selected) ? selected : null; },
  async allowLaunch() { return true; },
});
const author = (verb, payload) => fetch(origin + '/agent/learning-links/' + verb, { method: 'POST', headers: {
  authorization: 'Bearer fixture', 'content-type': 'application/json',
}, body: JSON.stringify(payload) });
try {
  const create = await author('create', { course: 'v1' });
  assert.equal(create.status, 201);
  const link = await create.json();
  assert.equal((await fetch(link.href)).status, 200);
  assert.equal(Object.keys(state.attempts).length, 0);
  const start = await fetch(link.href + '/launch', { method: 'POST', redirect: 'manual', headers: { origin } });
  assert.equal(start.status, 303);
  const replace = await author('replace', { linkId: link.linkId, course: 'v2', expectedVersion: 1 });
  assert.equal((await replace.json()).href, link.href);
  const attempt = await fetch(new URL(start.headers.get('location'), origin), { method: 'POST', body: JSON.stringify(['37 seconds']) });
  assert.equal(attempt.status, 200);
  const ended = await attempt.json();
  assert.equal(ended.done, true);
  assert.equal(ended.completed, true);
  assert.equal(ended.passed, true);
  assert.equal(ended.score, 1);
  const report = await (await author('report', { linkId: link.linkId })).json();
  assert.equal(report.attempts[0].version, 1);
  assert.equal(report.attempts[0].outcome.completed, true);
  const second = await fetch(link.href + '/launch', { method: 'POST', redirect: 'manual', headers: { origin } });
  assert.equal(second.status, 303);
  const v2 = await (await author('report', { linkId: link.linkId })).json();
  assert.equal(v2.attempts[1].version, 2);
  assert.equal(v2.attempts[1].outcome, null);

  if (mounted) {
    const local = 'http://127.0.0.1:' + process.env.PORT;
    const api = local + '/agent/learning-links/';
    const origin = process.env.BRIDGE_DEPLOYMENT_URL;
    const { Wallet } = await import('ethers');
    const wallet = new Wallet('0x' + '22'.repeat(32));
    const call = async (op, fields) => {
      const signed = JSON.stringify({ ...fields, operation: 'POST /agent/learning-links/' + op,
        agent_id: 'did:ethr:' + wallet.address.toLowerCase(), timestamp: new Date().toISOString(), nonce: randomUUID() });
      const signature = await wallet.signMessage('sha256:' + createHash('sha256').update(signed).digest('hex'));
      const envelope = { _signed_payload: signed, _signature: signature };
      return { envelope, response: await fetch(api + op, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(envelope) }) };
    };
    const created = await call('create', { course: 'v1' });
    assert.equal(created.response.status, 201, await created.response.clone().text());
    const { href, linkId } = await created.response.json();
    const path = new URL(href).pathname;
    const replay = await fetch(api + 'create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(created.envelope) });
    assert.equal(replay.status, 401);
    if (process.env.FOXXI_LOCAL_BROWSER_FIXTURE === 'true') {
      if (process.env.RAILWAY_ENVIRONMENT_ID) throw new Error('Browser fixture is local only');
      const { scormArtifactZip } = await import('../src/scorm-artifacts.ts');
      const { default: AdmZip } = await import('adm-zip');
      const pinned = JSON.parse(process.env.FOXXI_LINK_PILOT_CONFIG).artifacts;
      for (const item of pinned) {
        const pack = new AdmZip(scormArtifactZip(JSON.parse(item.json)));
        assert.ok(pack.getEntry('imsmanifest.xml'));
        assert.ok(pack.getEntries().some(entry => entry.entryName.endsWith('.html')));
      }
      const { browserLearner } = await import('./standalone-scorm-browser.fixture.mjs');
      try { await browserLearner({ local, origin, href, linkId, call, routes: browserTls.routes, origins: browserTls.origins }); }
      catch (error) { console.error(error); process.exit(1); }
    } else {
    const started = await fetch(local + path + '/launch', { method: 'POST', headers: { Origin: origin } });
    assert.equal(started.status, 303);
    const play = local + started.headers.get('location');
    const page = await fetch(play);
    assert.match(await page.text(), /What timer/);
    const replaced = await call('replace', { course: 'v2', linkId, expectedVersion: 1 });
    assert.equal((await replaced.response.json()).href, href);
    const answer = await fetch(play, { method: 'POST', headers: { Origin: origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'answer0=37+seconds' });
    assert.match(await answer.text(), /Score: 100%/);
    const outsider = await fetch(api + 'report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ linkId }) });
    assert.equal(outsider.status, 401);
    assert.equal((await fetch(local + '/standalone-learning-links.sqlite')).status, 404);
    const report = await call('report', { linkId });
    const reports = await report.response.json();
    assert.equal(reports.attempts[0].version, 1);
    assert.equal(reports.attempts[0].outcome.score, 1);
    }
    const listed = await call('list', {});
    assert.equal(listed.response.status, 200);
    assert.deepEqual(await listed.response.json(), { links: [{ linkId, href, version: 2, revoked: false }], next: null });
    const unsignedList = await fetch(api + 'list', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(unsignedList.status, 401);
    const exported = await call('export', { linkId });
    assert.equal(exported.response.status, 200);
    assert.match(exported.response.headers.get('content-type'), /^text\/csv/);
    assert.match(await exported.response.text(), /"1","true","true","true","1"/);
    const unsignedExport = await fetch(api + 'export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ linkId }) });
    assert.equal(unsignedExport.status, 401);
    console.log('Mounted pilot: real verified signature, replay refusal and browser-form 100% native outcome passed.');
  } else {
    const off = await fetch('http://127.0.0.1:' + process.env.PORT + '/learning-link/' + link.linkId);
    assert.equal(off.status, 404);
    if (process.env.FOXXI_LOCAL_BROWSER_OFF === 'true') {
      const { browserDefaultOff } = await import('./standalone-scorm-browser.fixture.mjs');
      try { await browserDefaultOff(off.url); } catch (error) { console.error(error); process.exit(1); }
    }
  }
  console.log('Native Foxxi learning links: HTTP replacement, v1 SCORM completion and v2 launch passed.' + (mounted ? '' : ' Default-off bridge returned 404.'));
} finally {
  server.close();
  browserTls?.server.close();
}
clearTimeout(deadline);
process.exit(0);
