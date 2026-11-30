import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { AUDIT_KIND, hash, canonical, jobId, openAuditQueue, reportDecision } from './audit-queue.mjs';

// These are trusted local test fixtures. No remote signature, hosted worker,
// cross-agent acceptance or signed outcome cycle is simulated as a real result.
const factoryRoot = process.env.FACTORY_ROOT;
assert.ok(typeof factoryRoot === 'string' && isAbsolute(factoryRoot), 'Set FACTORY_ROOT to the pinned local Factory checkout');
const cli = fileURLToPath(new URL('./queue-cli.mjs', import.meta.url));
function manifest() {
  return {
    schema: 'interego.ownership-audit-input/v1', owner: 'fixture-owner',
    producer: 'fixture-coordinator', consumer: 'fixture-auditor', observer: 'fixture-observer',
    duty: 'partition-audit', assignment: 'accepted-by-authenticated-coordinator',
    allowedOperation: AUDIT_KIND, dutySince: '2026-11-30T15:56:35.967Z',
    responsibility: {
      graphIri: 'urn:fixture:ownership', descriptorUrl: 'https://fixture.example/ownership.ttl',
      cid: 'bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', contentSha256: '1'.repeat(64),
    },
    source: {
      graphIri: 'urn:fixture:partition', descriptorUrl: 'https://fixture.example/partition.ttl',
      cid: 'bafkreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', contentSha256: '2'.repeat(64),
    },
    audit: { root: [0, 0, 3, 1], expectedNodes: 1391, expectedCutIdeals: 23527 },
  };
}
function sandbox(t) {
  const base = resolve(tmpdir());
  const dir = mkdtempSync(join(base, 'interego-ownership-audit-test-'));
  t.after(() => {
    // Every test closes SQLite before this sole removal hook runs. Verify the
    // exact temporary target rather than composing a recursive shell command.
    assert.equal(dirname(resolve(dir)), base);
    assert.ok(resolve(dir).startsWith(base + sep));
    rmSync(dir, { recursive: true, force: true });
  });
  return { dir, dbPath: join(dir, 'audit.sqlite'), manifestPath: join(dir, 'manifest.json') };
}
const run = (command, paths) => JSON.parse(execFileSync(process.execPath,
  [cli, command, factoryRoot, paths.dbPath, paths.manifestPath],
  { encoding: 'utf8', timeout: 15_000, windowsHide: true }));

test('cold local producer, consumer and observer preserve one actual audit receipt across duplicate deliveries', async t => {
  const paths = sandbox(t), m = manifest();
  writeFileSync(paths.manifestPath, JSON.stringify(m));
  const submitted = run('submit', paths);
  assert.equal(submitted.created, true);
  assert.equal(submitted.receipt.status, 'queued');
  // A later event delivery or scheduled sweep uses the same semantic job key.
  const duplicate = run('submit', paths);
  assert.equal(duplicate.created, false);
  assert.deepEqual(duplicate.receipt, submitted.receipt);
  const receipt = run('work', paths);
  assert.equal(receipt.status, 'succeeded');
  assert.equal(receipt.attempts, 1);
  assert.equal(receipt.result.measurement.nodes, 1391);
  assert.equal(receipt.result.measurement.cutIdeals, 23527);
  assert.equal(receipt.result.measurement.passed, true);
  assert.equal(receipt.result.independentSignedOutcomeCycles, 0);
  assert.equal(receipt.result.crossAgentAcceptance, false);
  assert.equal(receipt.result.dutySince, m.dutySince);
  assert.equal(hash(canonical(receipt.result)), receipt.outputHash);
  const observed = run('inspect', paths);
  assert.deepEqual(observed.receipt, receipt);
  assert.equal(observed.notification.delivery, 'unconfirmed');
  assert.equal(run('work', paths), null);
  assert.deepEqual(run('inspect', paths).receipt, receipt);
  assert.deepEqual(run('submit', paths), { created: false, receipt });
});

test('changed assertions conflict under the same artifact key; new source and new duty get new keys', async t => {
  const paths = sandbox(t), m = manifest();
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m, snapshotOnly: true });
  try { queue.submit(m.producer); } finally { queue.close(); }
  const changed = structuredClone(m);
  changed.audit.expectedNodes++;
  assert.equal(jobId(changed), jobId(m));
  const next = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: changed, snapshotOnly: true });
  try { assert.throws(() => next.submit(changed.producer), /different input/); } finally { next.close(); }
  const changedSource = structuredClone(m);
  changedSource.source.cid = 'bafkreiccccccccccccccccccccccccccccccccccccccccccccccccccccc';
  assert.notEqual(jobId(changedSource), jobId(m));
  assert.notEqual(jobId({ ...m, duty: 'different-duty' }), jobId(m));
});

test('local actor grants separate submission, dispatch and observation', async t => {
  const paths = sandbox(t), m = manifest();
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m, snapshotOnly: true });
  try {
    assert.throws(() => queue.submit(m.consumer), /Not authorized/);
    assert.throws(() => queue.submit('unrecognized-actor'), /Not authorized/);
    queue.submit(m.producer);
    await assert.rejects(queue.work(m.producer, 'wrong-worker'), /Not authorized/);
    assert.throws(() => queue.read(m.consumer), /Not authorized/);
    assert.equal(queue.read(m.observer).status, 'queued');
  } finally { queue.close(); }
});

test('an abandoned expired claim recovers in a fresh process and its stale fence cannot finish', async t => {
  const paths = sandbox(t), m = manifest();
  writeFileSync(paths.manifestPath, JSON.stringify(m));
  const first = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m, snapshotOnly: true });
  try { first.submit(m.producer); } finally { first.close(); }
  const sqliteUrl = pathToFileURL(join(factoryRoot, 'src', 'sqlite.mjs')).href;
  const now = Date.now();
  const claimCode = `
    import { sqliteStore } from ${JSON.stringify(sqliteUrl)};
    const s = sqliteStore(process.argv[1]);
    const lease = s.claim({owner: process.argv[2], kind: process.argv[3], id: process.argv[4],
      worker: 'abandoned-process', fence: 'old-fixture-fence', now: Number(process.argv[5])-2000,
      until: Number(process.argv[5])-1000});
    if (!lease) process.exit(2);
    console.log(JSON.stringify(lease));
    process.exit(0); // deliberately exits after durable claim, without finishing
  `;
  const oldLease = JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', claimCode, paths.dbPath, m.owner, AUDIT_KIND, jobId(m), String(now)],
    { encoding: 'utf8', timeout: 5000, windowsHide: true }));
  const receipt = run('work', paths);
  assert.equal(receipt.status, 'succeeded');
  assert.equal(receipt.attempts, 2);
  const { sqliteStore } = await import(sqliteUrl);
  const store = sqliteStore(paths.dbPath);
  try {
    assert.throws(() => store.finish(oldLease, { now: Date.now(), status: 'succeeded',
      result: '{"stale":true}', outputHash: '0'.repeat(64) }), /Lease lost/);
    assert.deepEqual(store.read({ owner: m.owner, kind: AUDIT_KIND, id: jobId(m) }), receipt);
  } finally { store.close(); }
});

test('revocation before dispatch refuses a new claim and preserves the queued job', async t => {
  const paths = sandbox(t), m = manifest();
  let active = true;
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m, authorize: () => active });
  try {
    queue.submit(m.producer);
    active = false;
    await assert.rejects(queue.work(m.consumer, 'revoked-worker'), /revoked, replaced or stale/);
    assert.equal(queue.read(m.observer).status, 'queued');
    assert.equal(queue.read(m.observer).attempts, 0);
    assert.throws(() => queue.submit(m.producer), /revoked, replaced or stale/);
  } finally { queue.close(); }
});

test('a refused audit can retain only a sanitized failure when that commit is separately authorized', async t => {
  const paths = sandbox(t), m = manifest(), calls = [];
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m,
    authorize({ action }) { calls.push(action); return action !== 'audit'; } });
  try {
    queue.submit(m.producer);
    const receipt = await queue.work(m.consumer, 'bounded-fixture-worker');
    assert.equal(receipt.status, 'failed');
    assert.equal(receipt.attempts, 1);
    assert.equal(receipt.outputHash, null);
    assert.equal(Object.hasOwn(receipt, 'result'), false);
    assert.ok(calls.includes('audit'));
    assert.ok(calls.includes('commit'));
    assert.equal(await queue.work(m.consumer, 'another-worker'), null);
    assert.equal(reportDecision(receipt).reason, 'audit-failure');
  } finally { queue.close(); }
});

test('commit denial leaves a recoverable claim without a terminal write', async t => {
  const paths = sandbox(t), m = manifest(), calls = [];
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m,
    authorize({ action }) { calls.push(action); return action !== 'commit'; } });
  try {
    queue.submit(m.producer);
    await assert.rejects(queue.work(m.consumer, 'denied-commit-worker'), /revoked, replaced or stale/);
    const receipt = queue.read(m.observer);
    assert.equal(receipt.status, 'running');
    assert.equal(receipt.attempts, 1);
    assert.equal(receipt.outputHash, null);
    assert.equal(Object.hasOwn(receipt, 'result'), false);
    assert.ok(calls.includes('audit'));
    assert.ok(calls.includes('commit'));
    assert.deepEqual(reportDecision(receipt), { report: false, reason: 'pending' });
  } finally { queue.close(); }
});

test('revocation after handler execution but before the awaited fenced write cannot commit a result', async t => {
  const paths = sandbox(t), m = manifest(), calls = [];
  let active = true;
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m,
    authorize({ action }) { calls.push(action); return active; } });
  try {
    queue.submit(m.producer);
    const pending = queue.work(m.consumer, 'race-fixture-worker');
    // The synchronous pure handler has returned; Factory's await has yielded.
    assert.ok(calls.includes('audit'));
    assert.equal(calls.includes('commit'), false);
    active = false;
    await assert.rejects(pending, /revoked, replaced or stale/);
    assert.ok(calls.includes('commit'));
    const receipt = queue.read(m.observer);
    assert.equal(receipt.status, 'running');
    assert.equal(receipt.attempts, 1);
    assert.equal(receipt.outputHash, null);
    assert.equal(Object.hasOwn(receipt, 'result'), false);
  } finally { queue.close(); }
});

test('opening a queue requires current authorization or an explicitly selected verified snapshot', async t => {
  const paths = sandbox(t);
  await assert.rejects(openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: manifest() }),
    /current-assignment authorizer or explicitly select a fixed verified snapshot/);
  assert.throws(() => readFileSync(paths.dbPath), { code: 'ENOENT' });
});

test('report decisions bind actual results and suppress unchanged reports only after a retained delivery key', async t => {
  const paths = sandbox(t), m = manifest();
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m, snapshotOnly: true });
  let receipt;
  try {
    assert.deepEqual(reportDecision(null), { report: false, reason: 'pending' });
    queue.submit(m.producer);
    assert.deepEqual(reportDecision(queue.read(m.observer)), { report: false, reason: 'pending' });
    receipt = await queue.work(m.consumer, 'bounded-fixture-worker');
  } finally { queue.close(); }
  const decision = reportDecision(receipt);
  assert.equal(decision.report, true);
  assert.equal(decision.reason, 'new-audit');
  assert.equal(decision.delivery, 'unconfirmed');
  assert.equal(reportDecision(receipt, decision.key).report, false);
  assert.equal(reportDecision(receipt, decision.key).reason, 'unchanged');
  const altered = structuredClone(receipt);
  altered.result.measurement.nodes++;
  assert.throws(() => reportDecision(altered), /Receipt digest mismatch/);
});

test('a measured discrepancy is reported as an audit failure, never a successful research outcome', async t => {
  const paths = sandbox(t), m = manifest();
  m.audit.expectedNodes++;
  const queue = await openAuditQueue({ factoryRoot, dbPath: paths.dbPath, manifest: m, snapshotOnly: true });
  try {
    queue.submit(m.producer);
    const receipt = await queue.work(m.consumer, 'bounded-fixture-worker');
    assert.equal(receipt.status, 'succeeded'); // execution succeeded; domain claim failed
    assert.equal(receipt.result.measurement.passed, false);
    assert.equal(reportDecision(receipt).reason, 'audit-failure');
    assert.equal(receipt.result.independentSignedOutcomeCycles, 0);
  } finally { queue.close(); }
});

test('unrecognized Factory bytes are refused before import or SQLite creation', async t => {
  const paths = sandbox(t), untrusted = join(paths.dir, 'untrusted-factory');
  mkdirSync(join(untrusted, 'src'), { recursive: true });
  writeFileSync(join(untrusted, 'src', 'factory.mjs'), 'throw new Error("must never be imported");\n');
  await assert.rejects(openAuditQueue({ factoryRoot: untrusted, dbPath: paths.dbPath, manifest: manifest(), snapshotOnly: true }),
    /Factory source pin mismatch: factory.mjs/);
  assert.throws(() => readFileSync(paths.dbPath), { code: 'ENOENT' });
});
