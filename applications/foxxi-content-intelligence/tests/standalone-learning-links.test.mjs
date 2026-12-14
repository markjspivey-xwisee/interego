import test from 'node:test';
import assert from 'node:assert/strict';
import { StandaloneLearningLinks, LinkUnavailable } from '../src/standalone-learning-links.ts';

const owner = { tenant: 'tenant-a', owner: 'did:a' };
const setup = () => {
  let serialized = JSON.stringify({ links: {}, attempts: {} });
  const store = { async transact(update) { const snapshot = JSON.parse(serialized); const out = update(snapshot); serialized = JSON.stringify(snapshot); return out; } };
  const open = () => new StandaloneLearningLinks(store, async (scope, course) => scope.tenant === owner.tenant && scope.owner === owner.owner && /^owned-v[12]$/.test(course));
  return { open };
};
test('stable ID after replacement and reconstructed service; outcome stays on launched revision', async () => {
  const {open} = setup();
  const id = await open().create(owner, 'owned-v1');
  const first = await open().launch(id);
  await open().replace(owner, id, 'owned-v2', 1);
  const second = await open().launch(id);
  assert.equal(first.version, 1);
  assert.equal(second.version, 2);
  assert.notEqual(first.registration, second.registration);
  const outcome = { completed: true, passed: true, score: 1 };
  assert.equal(await open().recordEngineOutcome(first.registration, outcome), true);
  assert.equal(await open().recordEngineOutcome(first.registration, outcome), false);
  assert.deepEqual(await open().report(owner, id), [{ ...first, outcome }, { ...second, outcome: null }]);
});
test('ownership, tenant scope, unpublished targets and stale replacement are rejected', async () => {
  const {open} = setup();
  const id = await open().create(owner, 'owned-v1');
  await assert.rejects(open().report({ ...owner, tenant: 'tenant-b' }, id), LinkUnavailable);
  await assert.rejects(open().revoke({ ...owner, owner: 'did:b' }, id), LinkUnavailable);
  await assert.rejects(open().replace(owner, id, 'foreign-v1', 1), LinkUnavailable);
  await open().replace(owner, id, 'owned-v2', 1);
  await assert.rejects(open().replace(owner, id, 'owned-v1', 1), LinkUnavailable);
});
test('revocation stops new launches but preserves reporting and in-flight outcome', async () => {
  const {open} = setup();
  const id = await open().create(owner, 'owned-v1');
  const old = await open().launch(id);
  await open().revoke(owner, id);
  await assert.rejects(open().launch(id), LinkUnavailable);
  await assert.rejects(open().recordEngineOutcome(old.registration, { completed: true, passed: true, score: 2 }), TypeError);
  assert.equal(await open().recordEngineOutcome(old.registration, { completed: true, passed: false, score: 0.2 }), true);
  assert.equal((await open().report(owner, id)).length, 1);
});
