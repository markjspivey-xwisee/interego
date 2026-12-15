import test from 'node:test';
import assert from 'node:assert/strict';
import { StandaloneLearningLinks } from '../src/standalone-learning-links.ts';
import { standaloneLinkHandler } from '../src/standalone-learning-link-routes.ts';
import { csvCell } from '../src/standalone-learning-link-export.ts';

test('CSV keeps untrusted formula text inert and quotes delimiters', () => {
  for (const value of ['=1+1', '+SUM(1)', '-SUM(1)', '@A1', '\t=1+1', '\r\n@x', '\uFF1D1+1']) {
    assert.match(csvCell(value), /^"'/);
  }
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell(0), '"0"');
});

test('export is default-off, scoped to signed owner, and keeps late result on v1 with v2 pending', async () => {
  const snapshot = { links: {}, attempts: {} };
  const scope = { tenant: 'synthetic-export', owner: 'did:web:fixture.invalid' };
  const links = new StandaloneLearningLinks({ async transact(fn) { return fn(snapshot); } }, async () => true);
  const id = await links.create(scope, '=fictional-v1');
  const v1 = await links.launch(id);
  await links.replace(scope, id, 'fictional-v2', 1);
  const v2 = await links.launch(id);
  await links.recordEngineOutcome(v1.registration, { completed: true, passed: false, score: 0 }, v1);
  const origin = 'https://fixture.invalid';
  const handler = enabled => standaloneLinkHandler({
    enabled, origin, links,
    async authenticateAuthor(request, verified) {
      const who = request.headers.get('x-synthetic-author');
      if (!who) return null;
      return { scope: who === 'owner' ? scope : { ...scope, tenant: 'unrelated' }, verified };
    },
    async resolvePublishedRevision() { return null; },
    async allowLaunch() { return false; }, async startEngine() { throw new Error('No engine in export'); },
  });
  const read = (fn, author) => fn(new Request(origin + '/agent/learning-links/export', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(author ? { 'x-synthetic-author': author } : {}) },
    body: JSON.stringify({ linkId: id }),
  }));
  assert.equal((await read(handler(false), 'owner')).status, 404);
  assert.equal((await read(handler(true))).status, 401);
  assert.equal((await read(handler(true), 'different-tenant')).status, 404);
  const out = await read(handler(true), 'owner');
  assert.equal(out.status, 200);
  assert.equal(out.headers.get('cache-control'), 'no-store');
  assert.equal(out.headers.get('x-content-type-options'), 'nosniff');
  assert.match(out.headers.get('content-type'), /^text\/csv/);
  assert.match(out.headers.get('content-disposition'), /^attachment/);
  const lines = (await out.text()).trimEnd().split('\r\n');
  assert.equal(lines[1], ['"' + v1.registration + '"', '"\'=fictional-v1"', '"1"', '"true"', '"true"', '"false"', '"0"'].join(','));
  assert.equal(lines[2], ['"' + v2.registration + '"', '"fictional-v2"', '"2"', '"false"', '""', '""', '""'].join(','));
});
