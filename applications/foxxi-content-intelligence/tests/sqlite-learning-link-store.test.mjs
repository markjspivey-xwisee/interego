import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteLearningLinkStore } from '../src/sqlite-learning-link-store.ts';
import { StandaloneLearningLinks } from '../src/standalone-learning-links.ts';

test('private SQLite snapshot serializes two connections and persists a scoped result across reopen', async () => {
  const root = await mkdtemp(join(tmpdir(), 'foxxi-sqlite-'));
  const directory = join(root, 'synthetic-native');
  await mkdir(directory, { mode: 0o700 });
  let a, b;
  try {
    const scope = { tenant: 'synthetic-native', owner: 'did:web:test.invalid' };
    a = new SqliteLearningLinkStore(directory);
    b = new SqliteLearningLinkStore(directory);
    const x = new StandaloneLearningLinks(a, async () => true);
    const y = new StandaloneLearningLinks(b, async () => true);
    const id = await x.create(scope, 'one');
    const [first, second] = await Promise.all([x.launch(id), y.launch(id)]);
    assert.notEqual(first.registration, second.registration);
    await assert.rejects(a.transact(state => { state.attempts = {}; throw new Error('test rollback'); }), /test rollback/);
    await y.recordEngineOutcome(first.registration, { completed: true, passed: true, score: 1 }, first);
    a.close(); a = undefined;
    b.close();
    b = new SqliteLearningLinkStore(directory);
    const z = new StandaloneLearningLinks(b, async () => true);
    const report = await z.report(scope, id);
    assert.equal(report.length, 2);
    assert.equal(report[0].outcome.score, 1);
    await assert.rejects(z.report({ ...scope, tenant: 'unrelated' }, id));
    assert.throws(() => new SqliteLearningLinkStore('relative'), /unavailable/);
  } finally {
    a?.close(); b?.close();
    await rm(join(directory, 'standalone-learning-links.sqlite'), { force: true });
    await rmdir(directory);
    await rmdir(root);
  }
});
