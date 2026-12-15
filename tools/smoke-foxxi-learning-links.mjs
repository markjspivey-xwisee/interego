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
const mounted = process.argv.includes('--pilot');
const publicUrl = mounted ? 'https://bridge.fixture.invalid' : 'http://127.0.0.1:' + port;
const publisher = 'did:ethr:' + new Wallet('0x' + '22'.repeat(32)).address;
const artifacts = ['v1', 'v2'].map(v => {
  const hash = text => createHash('sha256').update(text).digest('hex');
  const json = JSON.stringify({ courseId: 'mounted-native-' + v, title: 'Synthetic course', masteryScore: 0.5, authoredBy: publisher,
    scos: [{ id: 'intro', title: 'Intro', body: 'Synthetic', assessment: [{ question: 'What timer?', answerHash: hash('37 seconds') }] }] });
  return { selection: v, artifact: v, sha256: hash(json), json };
});
const child = spawn(process.execPath, ['--import', 'tsx',
  'applications/foxxi-content-intelligence/tests/standalone-scorm-native-http.fixture.mjs'], {
  stdio: 'inherit',
  env: {
    PATH: process.env.PATH, ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    NODE_ENV: 'test', NODE_NO_WARNINGS: '1', PORT: String(port),
    FOXXI_LRS_BACKEND: 'memory', FOXXI_TENANT_POD_URL: 'http://127.0.0.1:9/container-smoke/',
    FOXXI_AUTHORITATIVE_SOURCE: 'did:web:container-smoke.test',
    FOXXI_BRIDGE_PRIVATE_KEY: '0x' + '11'.repeat(32),
    FOXXI_ADMIN_KEY_SEED: 'synthetic-container-smoke-seed', FOXXI_AUDIENCE: 'both',
    BRIDGE_DEPLOYMENT_URL: publicUrl, INTEREGO_BUILD_SHA: 'foxxi-learning-link-native-fixture',
    ...(mounted ? {
      FOXXI_LINK_PILOT_ENABLED: 'true', FOXXI_LINK_PILOT_STORAGE_BEARER: 'local-fixture-only',
      FOXXI_LINK_PILOT_CONFIG: JSON.stringify({ fictional: true, tenant: 'synthetic-native', publisher,
        privateStorage: 'https://pilot.fixture.invalid/synthetic-native/learning-links.json', storageReceipt: 'local-only', artifacts }),
    } : {}),
  },
});
const kill = setTimeout(() => child.kill(), 60_000);
const [status] = await once(child, 'exit');
clearTimeout(kill);
process.exitCode = status ?? 1;
