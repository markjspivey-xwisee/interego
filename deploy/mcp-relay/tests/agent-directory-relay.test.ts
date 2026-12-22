#!/usr/bin/env tsx
/**
 * A directory card published, replaced and withdrawn through the real relay, and what its address
 * answers after each.
 *
 * `agent-directory.test.ts` fakes the publish, and `agent-directory-published.test.ts` calls the
 * library's publish directly. Neither runs `handlePublishContext` with the arguments the directory
 * sends it: signed authorship, a fixed descriptor id, `auto_supersede_prior`. This boots `server.ts`
 * against a fake identity server and an in-memory pod and calls the tools over `/tool/:name`.
 *
 * Run from deploy/mcp-relay/:  npx tsx tests/agent-directory-relay.test.ts
 */
import express from 'express';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listenLoopback } from './listen-loopback.js';

const here = dirname(fileURLToPath(import.meta.url));
const USER_ID = 'u-pk-c0ffee123456';
const PUBLIC = 'https://relay.example';

let pass = 0, fail = 0;
function ok(cond: boolean, name: string, detail = ''): void {
  if (cond) { pass++; console.log(`  ok   ${name}`); return; }
  fail++; console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>(r => { probe.listen(0, '127.0.0.1', () => r()); });
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>(r => { probe.close(() => r()); });
  return port;
}

async function main(): Promise<void> {
  const identityApp = express();
  identityApp.use(express.json());
  identityApp.post('/tokens/verify', (_q, s) => {
    s.json({ valid: true, userId: USER_ID, agentId: `mcp-client-${USER_ID}`, scope: 'ReadWrite' });
  });
  identityApp.use((_q, s) => { s.status(404).json({ error: 'not part of this fixture' }); });

  const stored = new Map<string, string>();
  const podApp = express();
  podApp.use(express.text({ type: () => true, limit: '20mb' }));
  podApp.use((q, s) => {
    const key = decodeURIComponent(q.path);
    if (q.method === 'PUT' || q.method === 'POST' || q.method === 'PATCH') {
      if (!key.endsWith('/')) stored.set(key, typeof q.body === 'string' ? q.body : '');
      s.status(201).end();
      return;
    }
    if (q.method === 'DELETE') { stored.delete(key); s.status(205).end(); return; }
    const hit = stored.get(key);
    if (hit === undefined) { s.status(404).end(); return; }
    s.type(key.endsWith('.trig') ? 'application/trig' : 'text/turtle').status(200);
    if (q.method === 'HEAD') s.end(); else s.send(hit);
  });

  const identity = await listenLoopback(identityApp);
  const pod = await listenLoopback(podApp);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const keyFile = join(tmpdir(), `agent-directory-relay-key-${process.pid}.json`);
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: join(here, '..'),
    env: {
      ...process.env, PORT: String(port), CSS_URL: `${pod.base}/`, IDENTITY_URL: identity.base,
      PUBLIC_BASE_URL: PUBLIC, RELAY_AGENT_KEY_FILE: keyFile,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let childErr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (c: string) => { childErr = (childErr + c).slice(-1_500); });
  const killChild = (): void => { child.kill(); };
  process.once('exit', killChild);

  const tool = async (name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const res = await fetch(`${base}/tool/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer any-token-the-fixture-accepts' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    try { return JSON.parse(text) as Record<string, unknown>; } catch { return { unparseable: text.slice(0, 300), status: res.status }; }
  };
  const card = async (): Promise<{ status: number; body: string }> => {
    const res = await fetch(`${base}/ns/${USER_ID}/agent-card`, { headers: { Accept: 'text/turtle' }, signal: AbortSignal.timeout(30_000) });
    return { status: res.status, body: await res.text() };
  };
  const indexFile = `/agent-directory/${USER_ID}.jsonld`;
  const indexed = (): boolean => [...stored.keys()].some(key => key.endsWith(indexFile));
  const listed = async (): Promise<number> =>
    ((await fetch(`${base}/directory/agents`).then(r => r.json())) as { total: number }).total;

  try {
    let up = false;
    for (let i = 0; i < 240 && !up; i++) {
      await new Promise(r => { setTimeout(r, 250).unref(); });
      try { up = (await fetch(`${base}/health`, { signal: AbortSignal.timeout(2_000) })).status < 500; } catch { /* still booting */ }
    }
    ok(up, 'the relay boots against the fixtures', childErr);
    if (!up) return;

    const first = await tool('publish_agent_card', { name: 'Georgio', description: 'Reviews drafts.', capabilities: [{ name: 'Review' }] });
    ok(first['published'] === true && first['persisted'] === true, 'publish_agent_card commits through the relay\'s own publish', JSON.stringify(first).slice(0, 400));
    ok(first['cardIri'] === `${PUBLIC}/ns/${USER_ID}/agent-card`, 'the card is on the caller\'s own namespace', String(first['cardIri']));
    const firstCard = await card();
    ok(firstCard.status === 200 && firstCard.body.includes('Reviews drafts.'), 'the card address answers the published card', `${firstCard.status} ${firstCard.body.slice(0, 300)}`);
    ok(await listed() === 1 && indexed(), 'the card is listed and has its index file');

    const second = await tool('publish_agent_card', { name: 'Georgio', description: 'Summarizes sources.' });
    const secondCard = await card();
    ok(second['published'] === true && secondCard.body.includes('Summarizes sources.') && !secondCard.body.includes('Reviews drafts.'),
      'replacing the card replaces what its address answers', `${JSON.stringify(second).slice(0, 200)} ${secondCard.status} ${secondCard.body.slice(0, 300)}`);

    const gone = await tool('withdraw_agent_card', {});
    ok(gone['withdrawn'] === true, 'withdraw_agent_card commits through the same path', JSON.stringify(gone).slice(0, 400));
    ok(await listed() === 0 && !indexed(), 'the withdrawn card is not listed and its index file is gone');
    const after = await card();
    ok(after.status === 200 && after.body.includes('Withdrawn from the agent directory.') && !after.body.includes('Summarizes sources.'),
      'the card address answers the withdrawal, not the card it replaced', `${after.status} ${after.body.slice(0, 400)}`);
    const again = await tool('withdraw_agent_card', {});
    ok(again['error'] === 'no_such_agent', 'a second withdrawal finds nothing to withdraw', JSON.stringify(again).slice(0, 200));
  } finally {
    child.kill();
    process.removeListener('exit', killChild);
    await identity.close();
    await pod.close();
    for (const f of [keyFile, keyFile.replace(/\.json$/, '-ecdsa.json')]) {
      try { rmSync(f, { force: true }); } catch { /* the child may never have written it */ }
    }
  }
}

main()
  .catch((err: unknown) => { ok(false, 'the suite ran to completion', err instanceof Error ? err.message : String(err)); })
  .then(() => {
    console.log(`\nagent-directory-relay: ${pass} passed, ${fail} failed`);
    process.exit(fail > 0 || pass === 0 ? 1 : 0);
  })
  .catch(() => process.exit(1));
