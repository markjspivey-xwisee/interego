import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';

const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));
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
    BRIDGE_DEPLOYMENT_URL: 'http://127.0.0.1:' + port, INTEREGO_BUILD_SHA: 'foxxi-learning-link-native-fixture',
  },
});
const kill = setTimeout(() => child.kill(), 60_000);
const [status] = await once(child, 'exit');
clearTimeout(kill);
process.exitCode = status ?? 1;
