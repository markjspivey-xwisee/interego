import test from 'node:test';
import assert from 'node:assert/strict';
import { StandaloneLearningLinks } from '../src/standalone-learning-links.ts';
import { standaloneScormEngine } from '../src/standalone-scorm-engine.ts';

test('server-owned launch binds completion to the pinned revision and retries storage without regrading', async () => {
  const owner = { tenant: 'a', owner: 'fixture' };
  const snapshot = { links: {}, attempts: {} };
  const links = new StandaloneLearningLinks({ async transact(fn) { return fn(snapshot); } }, async () => true);
  const id = await links.create(owner, 'pinned-v1');
  const original = await links.launch(id);
  let checks = 0;
  let writes = 0;
  const scorm = standaloneScormEngine({
    async openPinned(pin) { return pin === 'pinned-v1' ? { answer: '37 seconds' } : null; },
    engine: {
      start(course) { return { ok: true, play: course }; },
      async advance(course, answers) {
        checks++;
        const passed = answers[0] === course.answer;
        return { ok: true, done: true, completed: true, passed, score: Number(passed) };
      },
    },
    async recordBoundOutcome(launch, outcome) {
      assert.deepEqual(launch, original);
      if (++writes === 1) throw new Error('storage retry');
      await links.recordEngineOutcome(launch.registration, outcome, launch);
    },
  });
  await assert.rejects(links.recordEngineOutcome(original.registration, { completed: true, passed: true, score: 1 }, { ...original, version: 2 }));
  const issued = await scorm.startEngine(original);
  const opaque = issued.playPath.split('/').at(-1);
  await links.replace(owner, id, 'pinned-v2', 1);
  assert.equal((await scorm.submit(original.registration, [])).status, 404);
  await assert.rejects(scorm.submit(opaque, ['37 seconds']), /storage retry/);
  assert.equal((await scorm.submit(opaque, ['wrong'])).score, 1);
  assert.equal((await scorm.submit(opaque, ['wrong'])).score, 1);
  assert.equal(writes, 2);
  assert.equal(checks, 1);
  const report = await links.report(owner, id);
  assert.equal(report[0].version, 1);
  assert.equal(report[0].outcome.score, 1);
});
