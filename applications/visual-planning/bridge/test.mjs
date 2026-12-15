import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vpAffordances, vpGraph, vpOntology } from '../affordances.ts';
import { authorized, requestFor, plannerHandlers, unpack, workerEnvironment } from './adapter.ts';

const [run, status, feedback] = vpAffordances;
const episode = 'abc12300'.repeat(4);

test('the manifest covers the three Python tools and the private vocabulary', () => {
  assert.deepEqual(vpAffordances.map(a => a.toolName), ['visual_run', 'visual_status', 'visual_feedback']);
  assert.deepEqual(vpAffordances.map(a => a.targetTemplate), ['{base}/vp/run', '{base}/vp/status', '{base}/vp/feedback']);
  assert.equal(vpGraph, 'urn:graph:interego:visual-planning:v1');
  const ttl = readFileSync(new URL('../ontology/vp.ttl', import.meta.url), 'utf8');
  assert.ok(ttl.includes('<' + vpOntology + '#>'));
  for (const term of ['Planner', 'Episode', 'Capability', 'stateDigest', 'state', 'protocol',
    'revision', 'lastEpisode', 'episode', 'scenario', 'outcome', 'probes', 'actions',
    'evidenceDigest', 'feedback', 'source', 'verifiedEpisodes', 'offers']) {
    assert.ok(ttl.includes('vp:' + term + ' a owl:'), term);
  }
});

test('only an exact bearer header for a configured long token is accepted', () => {
  const token = 'A1_-'.repeat(12);
  assert.equal(authorized(token, 'Bearer ' + token), true);
  for (const bad of [undefined, '', token, 'bearer ' + token, 'Bearer ' + token + ' ', 'Bearer ' + token.toLowerCase()]) {
    assert.equal(authorized(token, bad), false);
  }
  for (const bad of ['', 'short', 'x'.repeat(257), token + ' space']) {
    assert.equal(authorized(bad, 'Bearer ' + bad), false);
  }
});

test('the child receives only the local profile and explicitly enabled relay configuration', () => {
  const env = {
    VISUAL_STATE_DIR: '/private/profile', INTEREGO_BEARER: 'remote', VISUAL_BRIDGE_TOKEN: 'local',
    EXAMPLE_OTHER_SECRET: 'unrelated', PYTHONPATH: 'external', VISUAL_RELAY_MODE: 'offline',
  };
  assert.deepEqual(workerEnvironment(env), { VISUAL_STATE_DIR: env.VISUAL_STATE_DIR });
  assert.deepEqual(workerEnvironment({ ...env, VISUAL_RELAY_MODE: 'direct' }), {
    VISUAL_STATE_DIR: env.VISUAL_STATE_DIR, VISUAL_RELAY_MODE: 'direct', INTEREGO_BEARER: 'remote',
  });
});

test('one JSON record preserves goal text and accepts the inclusive limits', () => {
  const goal = 'plan $(echo "hello")\ntrack | & > %USERPROFILE%';
  for (const options of [
    { goal, kind: 'plan', variant: 'mirror', seed: 0, horizon: 1, probe_budget: 0 },
    { goal, kind: 'track', variant: 'ambiguous', seed: 2147483647, horizon: 6, probe_budget: 4 },
    { goal: '🪐'.repeat(400), kind: 'auto' },
  ]) {
    const raw = requestFor(run, options);
    assert.equal(raw.split('\n').length, 2);
    assert.deepEqual(JSON.parse(raw), { tool: 'visual_run', arguments: options });
  }
  assert.deepEqual(JSON.parse(requestFor(status, {})), { tool: 'visual_status', arguments: {} });
  for (const rating of ['useful', 'incorrect']) {
    assert.deepEqual(JSON.parse(requestFor(feedback, { id: episode, rating })).arguments, { id: episode, rating });
  }
});

test('bad inputs fail before the worker starts', async () => {
  let started = false;
  const handlers = plannerHandlers(vpAffordances, async () => { started = true; });
  assert.equal(handlers.constructor, undefined);
  for (const bad of [null, [], {}, { goal: '' }, { goal: ' ' }, { goal: 1 }, { goal: 'x'.repeat(401) },
    { goal: ' '.repeat(16384) + 'track' }, { goal: 'track', path: './file' },
    JSON.parse('{"goal":"track","__proto__":{}}'), Object.create({ goal: 'track' })]) {
    await assert.rejects(handlers.visual_run(bad));
  }
  for (const [key, bad] of Object.entries({
    kind: ['execute', false], variant: ['unknown', null], seed: [-1, 2147483648, true, '0', NaN],
    horizon: [0, 1.5, 7], probe_budget: [-1, 5, Infinity],
  })) {
    for (const value of bad) await assert.rejects(handlers.visual_run({ goal: 'plan', [key]: value }));
  }
  await assert.rejects(handlers.visual_status({ owner: 'alternate' }));
  await assert.rejects(handlers.visual_feedback({ id: episode, rating: 'ok' }));
  await assert.rejects(handlers.visual_feedback({ id: 'xx', rating: 'incorrect' }));
  await assert.rejects(handlers.visual_feedback({ id: episode }));
  assert.equal(started, false);
});

test('the parser rejects malformed responses and suppresses raw diagnostic text', () => {
  assert.deepEqual(unpack('{"result":{"a":0}}\n'), { a: 0 });
  for (const raw of ['invalid private', '[]', 'null', '{}', '{}{}', '{"error":"private","result":2}']) {
    assert.throws(() => unpack(raw), e => e instanceof Error && !e.message.includes('private'));
  }
});

test('concurrent calls fail fast and the bridge recovers after a worker failure', async () => {
  let calls = 0;
  const handlers = plannerHandlers(vpAffordances, async raw => {
    if (++calls === 1) throw new Error('fixture failure');
    return JSON.parse(raw).tool;
  });
  const first = handlers.visual_status({});
  await assert.rejects(handlers.visual_run({ goal: 'plan' }), /busy/);
  await assert.rejects(first, /fixture failure/);
  assert.equal(await handlers.visual_status({}), 'visual_status');
  assert.equal(await handlers.visual_run({ goal: 'plan' }), 'visual_run');
  assert.equal(calls, 3);
});

test('real worker persists a simulated run and explicit feedback across processes', {
  skip: process.env.VISUAL_TEST_WORKER !== '1',
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-bridge-'));
  const saved = { ...process.env };
  try {
    for (const key of Object.keys(process.env)) {
      if (/^(INTEREGO_|VISUAL_)/i.test(key) && key.toUpperCase() !== 'VISUAL_PYTHON') delete process.env[key];
    }
    process.env.VISUAL_STATE_DIR = dir;
    const handlers = plannerHandlers(vpAffordances);
    const initial = await handlers.visual_status({});
    assert.equal(initial.memory.graph, vpGraph);
    assert.equal(initial.memory.mode, 'local');
    assert.equal(initial.memory.episodes, 0);
    const { episode: result } = await handlers.visual_run({ goal: 'plan', kind: 'plan', variant: 'base', seed: 17 });
    assert.match(result.id, /^[a-f0-9]{32}$/);
    assert.equal(result.verified, false);
    await handlers.visual_feedback({ id: result.id, rating: 'useful' });
    const final = await handlers.visual_status({});
    assert.equal(final.memory.episodes, 1);
    assert.equal(final.recent[0].feedback, 'useful');
    assert.equal(final.recent[0].id, result.id);
  } finally {
    delete process.env.VISUAL_STATE_DIR;
    Object.assign(process.env, saved);
    rmSync(dir, { recursive: true, force: true });
  }
});
