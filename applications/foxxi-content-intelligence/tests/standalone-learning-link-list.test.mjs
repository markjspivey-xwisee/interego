import test from 'node:test';
import assert from 'node:assert/strict';
import { StandaloneLearningLinks } from '../src/standalone-learning-links.ts';
import { standaloneLinkHandler } from '../src/standalone-learning-link-routes.ts';

test('scoped list pages stably and never returns course pins, outcomes, owner keys or another publisher links', async () => {
  const snapshot = { links: {}, attempts: {} };
  const links = new StandaloneLearningLinks({ async transact(fn) { return fn(snapshot); } }, async () => true);
  const first = { tenant: 'synthetic-one', owner: 'did:web:first.invalid' };
  const others = [{ ...first, owner: 'did:web:second.invalid' }, { ...first, tenant: 'synthetic-two' }];
  const allowed = [];
  for (let i = 0; i < 27; i++) allowed.push(await links.create(first, 'private-course-pin'));
  for (const outsider of others) await links.create(outsider, 'private-course-pin');
  await links.revoke(first, allowed[4]);
  await links.launch(allowed[0]);
  const origin = 'https://fixture.invalid';
  const handler = enabled => standaloneLinkHandler({
    enabled, origin, links,
    async authenticateAuthor(request, verified) { return request.headers.get('x-test-author') ? { scope: first, verified } : null; },
    async resolvePublishedRevision() { return null; },
    async allowLaunch() { return false; }, async startEngine() { throw new Error('No engine for list'); },
  });
  const call = (enabled, auth, payload = {}) => handler(enabled)(new Request(origin + '/agent/learning-links/list', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { 'x-test-author': 'fixture' } : {}) },
    body: JSON.stringify(payload),
  }));
  assert.equal((await call(false, true)).status, 404);
  assert.equal((await call(true, false)).status, 401);
  assert.equal((await call(true, true, { after: '../bad' })).status, 400);
  const front = await call(true, true, { tenant: 'synthetic-two', owner: 'did:web:second.invalid' });
  assert.equal(front.headers.get('Cache-Control'), 'no-store');
  const page1 = await front.json();
  const page2 = await (await call(true, true, { after: page1.next })).json();
  assert.equal(page1.links.length, 25);
  assert.equal(page1.next, page1.links.at(-1).linkId);
  assert.equal(page2.next, null);
  const all = [...page1.links, ...page2.links];
  assert.deepEqual(all.map(link => link.linkId), allowed.sort());
  assert.deepEqual(Object.keys(all[0]).sort(), ['href', 'linkId', 'revoked', 'version']);
  assert.equal(all.filter(link => link.revoked).length, 1);
  assert.ok(all.every(link => link.href === origin + '/learning-link/' + link.linkId));
  for (const outsider of others) assert.equal((await links.list(outsider)).links.length, 1);
});
