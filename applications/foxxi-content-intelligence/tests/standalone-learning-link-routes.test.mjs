import test from 'node:test';
import assert from 'node:assert/strict';
import { StandaloneLearningLinks } from '../src/standalone-learning-links.ts';
import { standaloneLinkHandler } from '../src/standalone-learning-link-routes.ts';

const origin = 'https://fixture.invalid';
function setup(enabled) {
  const snapshot = { links: {}, attempts: {} };
  const links = new StandaloneLearningLinks({ async transact(f) { return f(snapshot); } }, async (scope, course) => scope.owner === 'did:fixture' && course.startsWith('pinned:'));
  const starts = [];
  const handler = standaloneLinkHandler({
    enabled, origin, links,
    async authenticateAuthor(request, verified) {
      const tenant = request.headers.get('x-fixture-signed-tenant');
      return tenant ? { scope: { tenant, owner: 'did:fixture' }, verified } : null;
    },
    async resolvePublishedRevision(scope, course) { return /^v[12]$/.test(course) && scope.tenant === 'a' ? 'pinned:' + course : null; },
    async allowLaunch(request) { return request.headers.get('x-fixture-limit') !== 'stop'; },
    async startEngine(launch) { starts.push(launch); return { playPath: '/learning-play/opaque_demo_play_id_01' }; },
  });
  const request = (path, options) => handler(new Request(origin + path, options));
  const author = (action, data, tenant = 'a') => request('/agent/learning-links/' + action, {
    method: 'POST', body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', ...(tenant ? { 'x-fixture-signed-tenant': tenant } : {}) },
  });
  return { snapshot, starts, links, request, author };
}

test('disabled by default; no author action reaches storage', async () => {
  const s = setup();
  assert.equal((await s.author('create', { course: 'v1' })).status, 404);
  assert.deepEqual(s.snapshot.links, {});
});
test('synthetic author creates, replaces and reports; learner preview is inert, launch and outcome share one revision', async () => {
  const s = setup(true);
  assert.equal((await s.author('create', { course: 'v1' }, null)).status, 401);
  assert.equal((await s.author('create', { course: 'private/course' })).status, 404);
  const created = await s.author('create', { course: 'v1', tenant: 'b' });
  assert.equal(created.status, 201);
  const first = await created.json();
  const url = new URL(first.href).pathname;
  const landing = await s.request(url);
  assert.equal(landing.status, 200);
  assert.equal(landing.headers.get('referrer-policy'), 'same-origin');
  assert.match(await landing.text(), /Start learning/);
  assert.equal(s.starts.length, 0);
  assert.deepEqual(s.snapshot.attempts, {});
  assert.equal((await s.request(url + '/launch', { method: 'POST', headers: { origin: 'https://elsewhere.invalid' } })).status, 403);
  assert.equal((await s.request(url + '/launch', { method: 'POST', headers: { origin, 'x-fixture-limit': 'stop' } })).status, 429);
  const launch = await s.request(url + '/launch', { method: 'POST', headers: { origin } });
  assert.equal(launch.status, 303);
  assert.equal(launch.headers.get('location'), '/learning-play/opaque_demo_play_id_01');
  const replaced = await s.author('replace', { linkId: first.linkId, course: 'v2', expectedVersion: 1 });
  assert.equal((await replaced.json()).href, first.href);
  assert.equal((await s.author('report', { linkId: first.linkId }, 'b')).status, 404);
  await s.links.recordEngineOutcome(s.starts[0].registration, { completed: true, passed: true, score: 1 });
  const { attempts } = await (await s.author('report', { linkId: first.linkId })).json();
  assert.deepEqual(attempts, [{ ...s.starts[0], outcome: { completed: true, passed: true, score: 1 } }]);
  await s.request(url + '/launch', { method: 'POST', headers: { origin } });
  assert.equal(s.starts[1].courseId, 'pinned:v2');
  assert.equal((await s.author('revoke', { linkId: first.linkId })).status, 200);
  assert.equal((await s.request(url + '/launch', { method: 'POST', headers: { origin } })).status, 404);
  assert.equal((await s.request('/agent/learning-links/outcome', { method: 'POST' })).status, 404);
});
