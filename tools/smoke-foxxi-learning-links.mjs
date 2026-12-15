import { access, mkdir, mkdtemp, readFile, realpath, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Wallet } from 'ethers';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';

const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));
const preflightOnly = process.argv.includes('--railway-off-check');
const hosted = preflightOnly || process.argv.includes('--railway-loopback');
const localBrowser = process.argv.includes('--browser');
const browserOff = process.argv.includes('--browser-off');
if (hosted && (localBrowser || browserOff)) throw new Error('Browser fixture is local only');
const localSqlite = !preflightOnly && (hosted || localBrowser || process.argv.includes('--sqlite'));
const mounted = localSqlite || process.argv.includes('--pilot');
const hostedMount = '/var/lib/foxxi-xcl';
if (hosted) {
  const sha = process.env.FOXXI_CANARY_COMMIT_SHA;
  const deadline = Number(process.env.FOXXI_CANARY_DEADLINE_UNIX);
  const now = Math.floor(Date.now() / 1000);
  if (process.platform !== 'linux' || process.env.FOXXI_CANARY_HOSTED_LOOPBACK !== 'true' ||
      process.env.RAILWAY_PROJECT_ID !== 'b88ceabb-7461-4949-81d7-3d29132e7806' ||
      process.env.RAILWAY_ENVIRONMENT_NAME !== 'foxxi-xcl-canary' ||
      process.env.RAILWAY_ENVIRONMENT_ID !== '706bc4c1-2722-4fa4-87b2-348373053720' ||
      process.env.RAILWAY_SERVICE_NAME !== 'foxxi-xcl-canary' ||
      process.env.RAILWAY_SERVICE_ID !== 'b7c6fdcb-a3b6-41e6-9b8f-29f13e2a793f' ||
      process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_TCP_PROXY_DOMAIN || process.env.RAILWAY_TCP_PROXY_PORT ||
      !/^[0-9a-f]{40}$/.test(sha ?? '') || process.env.RAILWAY_GIT_COMMIT_SHA !== sha ||
      !Number.isSafeInteger(deadline) || deadline <= now || deadline - now > 1800 ||
      process.env.RAILWAY_VOLUME_MOUNT_PATH !== hostedMount) throw new Error('Canary launch controls refused');
  const mounts = await readFile('/proc/self/mountinfo', 'utf8');
  const mountedExactly = mounts.split('\n').some(line => line.split(' - ')[0]?.split(' ')[4] === hostedMount);
  if (!mountedExactly || (await realpath(hostedMount)) !== hostedMount) throw new Error('Dedicated volume unavailable');
}
if (hosted || process.argv.includes('--require-no-native-i2idlx')) {
  for (const output of ['site-ts/app.html', 'dist-ts/native-verification.json', 'app/build-ts']) {
    const path = 'applications/foxxi-content-intelligence/i2idlx/' + output;
    let present = true;
    try { await access(path); }
    catch (error) { if (error?.code === 'ENOENT') present = false; else throw error; }
    if (present) throw new Error('Loopback canary must omit native I2IDLX build outputs');
  }
}
const fixtureRoot = hosted && localSqlite ? hostedMount : localSqlite ? await mkdtemp(join(tmpdir(), 'foxxi-native-private-')) : null;
const directory = fixtureRoot ? join(fixtureRoot, 'synthetic-native') : null;
if (directory) await mkdir(directory, { mode: 0o700 });
const publicUrl = mounted ? 'https://bridge.fixture.invalid' : 'http://127.0.0.1:' + port;
const publisher = 'did:ethr:' + new Wallet('0x' + '22'.repeat(32)).address;
const artifacts = ['v1', 'v2'].map(v => {
  const hash = text => createHash('sha256').update(text).digest('hex');
  const json = JSON.stringify({ courseId: 'mounted-native-' + v, title: 'Synthetic course', masteryScore: 0.5, authoredBy: publisher,
    scos: [{ id: 'intro', title: 'Intro', body: localBrowser ? 'Synthetic ' + v : 'Synthetic', assessment: [{ question: 'What timer?', answerHash: hash(localBrowser && v === 'v2' ? '42 seconds' : '37 seconds') }] }] });
  return { selection: v, artifact: v, sha256: hash(json), json };
});
const child = spawn(process.execPath, ['--import', 'tsx',
  'applications/foxxi-content-intelligence/tests/standalone-scorm-native-http.fixture.mjs'], {
  stdio: hosted ? 'ignore' : 'inherit',
  env: {
    PATH: process.env.PATH, ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    ...(localBrowser ? { FOXXI_LOCAL_BROWSER_FIXTURE: 'true', FOXXI_BROWSER_CHANNEL: 'msedge', FOXXI_FIXTURE_OPENSSL: process.env.FOXXI_FIXTURE_OPENSSL } : browserOff ? { FOXXI_LOCAL_BROWSER_OFF: 'true', FOXXI_BROWSER_CHANNEL: 'msedge' } : {}),
    NODE_ENV: 'test', NODE_NO_WARNINGS: '1', PORT: String(port),
    FOXXI_LRS_BACKEND: 'memory', FOXXI_TENANT_POD_URL: 'http://127.0.0.1:9/container-smoke/',
    FOXXI_AUTHORITATIVE_SOURCE: 'did:web:container-smoke.test',
    FOXXI_BRIDGE_PRIVATE_KEY: '0x' + '11'.repeat(32),
    FOXXI_ADMIN_KEY_SEED: 'synthetic-container-smoke-seed', FOXXI_AUDIENCE: 'both',
    BRIDGE_DEPLOYMENT_URL: publicUrl, INTEREGO_BUILD_SHA: 'foxxi-learning-link-native-fixture',
    ...(mounted ? {
      FOXXI_LINK_PILOT_ENABLED: 'true',
      ...(localSqlite ? { FOXXI_LINK_PILOT_ISOLATED_SERVICE: 'true' } : { FOXXI_LINK_PILOT_STORAGE_BEARER: 'local-fixture-only' }),
      FOXXI_LINK_PILOT_CONFIG: JSON.stringify({ fictional: true, tenant: 'synthetic-native', publisher,
        ...(localSqlite ? { storageDirectory: directory } : { privateStorage: 'https://pilot.fixture.invalid/synthetic-native/learning-links.json' }),
        storageReceipt: 'local-only', artifacts }),
    } : {}),
  },
});
const kill = setTimeout(() => child.kill(), 60_000);
const [status] = await once(child, 'exit');
clearTimeout(kill);
if (directory && status === 0 && localSqlite) {
  // The bridge child has exited; open its actual volume ledger from a new process context.
  const { DatabaseSync } = await import('node:sqlite');
  const reopened = new DatabaseSync(join(directory, 'standalone-learning-links.sqlite'), { readOnly: true });
  try {
    const state = JSON.parse(reopened.prepare('SELECT body FROM link_state WHERE id=1').get().body);
    const attempts = Object.values(state.attempts);
    if (!attempts.some(a => a.revision.version === 1 && a.outcome?.completed === true && a.outcome.score === 1) ||
        Object.keys(state.authorNonces ?? {}).length < 3) throw new Error('Canary volume readback disagrees');
  } finally { reopened.close(); }
}
if (preflightOnly && status === 0) console.log('Foxxi canary default-off loopback guard passed.');
if (hosted && status === 0 && !preflightOnly) {
  console.log(JSON.stringify({ foxxiCanary: 'pass', commit: process.env.FOXXI_CANARY_COMMIT_SHA,
    signedAuthor: true, replayRefused: true, anonymousReportDenied: true, stableReplacement: true,
    nativeScore100: true, sqliteReopen: true, nativeI2idlx: false, externalBrowser: false }));
}
if (directory && !hosted) {
  await rm(join(directory, 'standalone-learning-links.sqlite'), { force: true });
  await rm(join(directory, 'standalone-learning-links.sqlite-journal'), { force: true });
  await rmdir(directory);
  await rmdir(fixtureRoot);
}
process.exitCode = status ?? 1;
