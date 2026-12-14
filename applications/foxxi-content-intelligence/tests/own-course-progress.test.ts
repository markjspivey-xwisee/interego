import { test } from 'vitest';
import assert from 'node:assert/strict';
import { scopedProgress } from '../src/own-course-progress.js';
const actor = { homePage: 'https://fixture.invalid/', name: 'fixture-learner' };
const lesson = 'https://fixture.invalid/demo/lesson';
const course = 'https://fixture.invalid/demo';
function st(id: string, activityId: string, overrides: object = {}) {
  return { id, timestamp: '2026-12-14T00:00:00Z', actor: { objectType: 'Agent', account: actor },
    object: { objectType: 'Activity', id: activityId }, verb: { id: 'http://adlnet.gov/expapi/verbs/passed' },
    result: { completion: true, score: { raw: 7, max: 9 } }, ...overrides };
}
const project = (statements: unknown[], activityId = lesson) =>
  scopedProgress({ actor, activityId, statements, trustsGrade: x => x.id !== 'unsigned' });

test('course rollup cannot answer a lesson or another learner', () => {
  const rows = [st('course', course), st('a', lesson, { actor: { objectType: 'Agent', account: { ...actor, name: 'another' } } }),
    st('b', lesson, { actor: { objectType: 'Agent', account: { ...actor, homePage: 'https://elsewhere.invalid/' } } })];
  assert.deepEqual(project(rows), { completion: null, score: null });
  assert.deepEqual(project(rows, course), { completion: { statementId: 'course' }, score: { statementId: 'course', raw: 7, max: 9 } });
});
test('preserves a distinct actual grade and ignores unverified grading', () => {
  assert.deepEqual(project([st('lesson', lesson)]), { completion: { statementId: 'lesson' }, score: { statementId: 'lesson', raw: 7, max: 9 } });
  assert.deepEqual(project([st('unsigned', lesson)]), { completion: { statementId: 'unsigned' }, score: null });
});
test('zero counts as a score and unrelated statements do not grade', () => {
  const zero = st('zero', lesson, { result: { score: { scaled: 0 } } });
  assert.deepEqual(project([zero]), { completion: null, score: { statementId: 'zero', scaled: 0 } });
  assert.equal(project([st('question', lesson, { verb: { id: 'http://adlnet.gov/expapi/verbs/interacted' } })]).score, null);
});
