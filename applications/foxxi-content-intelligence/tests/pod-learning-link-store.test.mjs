import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PodLearningLinkStore, LearningLinkStorageUnavailable } from '../src/pod-learning-link-store.ts';
import { StandaloneLearningLinks } from '../src/standalone-learning-links.ts';

test('disk-backed HTTP fixture survives restart and rejects concurrent stale writes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'foxxi-links-cas-'));
  const file = join(dir, 'fixture.json');
  let value = null;
  let seq = 0;
  let conflicts = 0;
  let gate = null;
  let writes = Promise.resolve();
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      const snapshot = value;
      const revision = seq;
      if (gate) {
        const wait = gate;
        if (++wait.arrivals === 2) { gate = null; wait.release(); }
        await wait.promise;
      }
      if (snapshot === null) { res.writeHead(404).end(); return; }
      res.writeHead(200, { ETag: '"r' + revision + '"' }).end(snapshot);
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    writes = writes.then(async () => {
      const match = value === null ? req.headers['if-none-match'] === '*' : req.headers['if-match'] === '"r' + seq + '"';
      if (!match) { conflicts++; res.writeHead(412).end(); return; }
      await writeFile(file, body, 'utf8');
      value = body;
      seq++;
      res.writeHead(204).end();
    });
    await writes;
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = 'http://127.0.0.1:' + server.address().port + '/private/links.json';
    const service = () => new StandaloneLearningLinks(new PodLearningLinkStore(origin, fetch), async () => true);
    const owner = { tenant: 'synthetic', owner: 'did:test:author' };
    const id = await service().create(owner, 'v1');
    gate = { arrivals: 0 };
    gate.promise = new Promise(resolve => { gate.release = resolve; });
    const [first, second] = await Promise.all([service().launch(id), service().launch(id)]);
    assert.ok(conflicts >= 1);
    assert.notEqual(first.registration, second.registration);
    value = await readFile(file, 'utf8');
    await service().replace(owner, id, 'v2', 1);
    await service().recordEngineOutcome(first.registration, { completed: true, passed: true, score: 1 });
    const report = await service().report(owner, id);
    assert.equal(report.length, 2);
    assert.equal(report.find(x => x.registration === first.registration).version, 1);
    assert.equal(report.find(x => x.registration === first.registration).outcome.score, 1);
    assert.equal((await service().launch(id)).version, 2);
  } finally {
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    await rm(dir, { recursive: true });
  }
});

test('missing strong ETag or unreadable snapshot fails closed and never PUTs', async () => {
  for (const res of [
    () => new Response('{}'),
    () => new Response('malformed', { headers: { ETag: '"r1"' } }),
    () => new Response(null, { status: 403 }),
  ]) {
    let calls = 0;
    const store = new PodLearningLinkStore('https://fixture.invalid/links.json', async () => { calls++; return res(); });
    await assert.rejects(store.transact(() => 0), LearningLinkStorageUnavailable);
    assert.equal(calls, 1);
  }
});

test('oversized streamed snapshot is cancelled and never written', async () => {
  let cancelled = false;
  let calls = 0;
  const body = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(1024 * 1024)); },
    cancel() { cancelled = true; },
  });
  const store = new PodLearningLinkStore('https://fixture.invalid/links.json', async () => {
    calls++;
    return new Response(body, { headers: { ETag: '"r1"' } });
  });
  await assert.rejects(store.transact(() => 0), /Snapshot exceeds limit/);
  assert.equal(cancelled, true);
  assert.equal(calls, 1);
});
