import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { approvedCoursePins } from '../src/approved-course-pins.ts';

const blue = { tenant: 'blue', owner: 'did:test:publisher' };
const red = { ...blue, tenant: 'red' };
const bytes = v => Buffer.from(JSON.stringify(v));
const sha = v => createHash('sha256').update(v).digest('hex');
const first = bytes({ courseId: 'same-course-id', title: 'First rendition' });
const second = bytes({ courseId: 'same-course-id', title: 'Second rendition' });
const one = { ...blue, selection: 'lesson-v1', artifact: 'fixture/one', sha256: sha(first) };
const two = { ...blue, selection: 'lesson-v2', artifact: 'fixture/two', sha256: sha(second) };

test('scope and configured artifact bind each approved revision, independent of mutable course ID', async () => {
  const content = new Map([[one.artifact, first], [two.artifact, second]]);
  const requested = [];
  const policy = approvals => approvedCoursePins({
    approvals,
    readApprovedArtifact: async (key, maxBytes) => {
      assert.equal(maxBytes, 4 * 1024 * 1024);
      requested.push(key);
      return content.get(key) ?? null;
    },
    parseCourse: raw => JSON.parse(Buffer.from(raw).toString()),
  });
  const a = policy([one, two]);
  assert.equal(await a.resolvePublishedRevision(red, one.selection), null);
  assert.equal(await a.resolvePublishedRevision(blue, 'same-course-id'), null);
  assert.deepEqual(requested, []);
  const p1 = await a.resolvePublishedRevision(blue, one.selection);
  const p2 = await a.resolvePublishedRevision(blue, two.selection);
  assert.ok(p1 && p2 && p1 !== p2);
  assert.equal(await a.mayPublish(red, p1), false);
  assert.equal(await a.mayPublish(blue, p1), true);
  const recovered = policy([one, two]);
  assert.equal((await recovered.openPinned(p1)).title, 'First rendition');
  assert.equal((await recovered.openPinned(p2)).title, 'Second rendition');
  content.set(one.artifact, second);
  assert.equal(await recovered.openPinned(p1), null);
  assert.equal(await recovered.resolvePublishedRevision(blue, one.selection), null);
  assert.equal(await recovered.mayPublish(blue, p1), false);
  assert.equal(await recovered.openPinned(p1 + 'd'), null);
  assert.equal((await recovered.openPinned(p2)).title, 'Second rendition');
});

test('duplicate approvals, absent artifacts, and excessive bodies fail closed', async () => {
  const methods = { readApprovedArtifact: async () => null, parseCourse: () => assert.fail('must not parse') };
  assert.throws(() => approvedCoursePins({ ...methods, approvals: [one, one] }), /Duplicate/);
  assert.equal(await approvedCoursePins({ ...methods, approvals: [one] }).resolvePublishedRevision(blue, one.selection), null);
  const oversized = Buffer.alloc(4 * 1024 * 1024 + 1);
  const big = { ...one, sha256: sha(oversized) };
  const resolver = approvedCoursePins({ ...methods, approvals: [big], readApprovedArtifact: async () => oversized });
  assert.equal(await resolver.resolvePublishedRevision(blue, one.selection), null);
});


test('same public link opens the approved immutable revision; in-flight result stays on v1', async () => {
  const { StandaloneLearningLinks } = await import('../src/standalone-learning-links.ts');
  const { standaloneLinkHandler } = await import('../src/standalone-learning-link-routes.ts');
  const fixtures = new Map([[one.artifact, first], [two.artifact, second]]);
  const pins = approvedCoursePins({
    approvals: [one, two],
    readApprovedArtifact: async key => fixtures.get(key) ?? null,
    parseCourse: raw => JSON.parse(Buffer.from(raw).toString()),
  });
  const state = { links: {}, attempts: {} };
  const links = new StandaloneLearningLinks({ async transact(update) { return update(state); } }, pins.mayPublish);
  const opened = [];
  const origin = 'https://fixture.invalid';
  const route = standaloneLinkHandler({
    enabled: true, origin, links,
    async authenticateAuthor(request, verified) { return request.headers.get('x-synthetic-author') === 'yes' ? { scope: blue, verified } : null; },
    resolvePublishedRevision: pins.resolvePublishedRevision,
    async allowLaunch() { return true; },
    async startEngine(launch) {
      const course = await pins.openPinned(launch.courseId);
      if (!course) throw new Error('Approved content is not available');
      opened.push({
        title: course.title,
        complete: () => links.recordEngineOutcome(launch.registration, { completed: true, passed: true, score: 1 }),
      });
      return { playPath: '/learning-play/opaque_fixture_1234' };
    },
  });
  const post = (path, body, headers) => route(new Request(origin + path, {
    method: 'POST', headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));
  const admin = (verb, data) => post('/agent/learning-links/' + verb, data, { 'x-synthetic-author': 'yes' });
  const publish = await admin('create', { course: one.selection });
  assert.equal(publish.status, 201);
  const { linkId, href } = await publish.json();
  const launch = () => post(new URL(href).pathname + '/launch');
  assert.equal((await launch()).status, 303);
  const replace = await admin('replace', { linkId, expectedVersion: 1, course: two.selection });
  assert.equal(replace.status, 200);
  assert.equal((await replace.json()).href, href);
  assert.equal((await launch()).status, 303);
  assert.deepEqual(opened.map(a => a.title), ['First rendition', 'Second rendition']);
  assert.equal(await opened[0].complete(), true);
  assert.equal(await opened[0].complete(), false);
  const { attempts } = await (await admin('report', { linkId })).json();
  assert.deepEqual(attempts.map(a => [a.version, a.outcome?.score ?? null]), [[1, 1], [2, null]]);
  fixtures.set(two.artifact, first);
  assert.equal((await launch()).status, 503);
  assert.equal(opened.length, 2);
});
