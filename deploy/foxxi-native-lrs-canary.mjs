/** Test-only host: one isolated real CSS/PGSL pod plus the unchanged Foxxi runtime. */
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { deriveEncryptionKeyPair } from '@interego/core';

const origin = new URL(process.env.CANARY_PUBLIC_URL || '');
const port = Number(process.env.PORT || 6080);
if (origin.protocol !== 'https:' || !origin.hostname.endsWith('.up.railway.app') ||
    origin.href !== origin.origin + '/' || !Number.isSafeInteger(port) || port < 1 ||
    port > 65535 || [3456, 6081, 8080].includes(port)) throw new Error('Invalid isolated canary ingress');

const children = new Set();
let proxy;
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  proxy?.close();
  for (const c of children) c.kill('SIGTERM');
  setTimeout(() => {
    for (const c of children) c.kill('SIGKILL');
    process.exit(code);
  }, 1500);
}
process.once('SIGTERM', () => stop(0));
process.once('SIGINT', () => stop(0));
function start(label, cmd, args, options = {}) {
  const c = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
  children.add(c);
  c.on('error', () => { console.error(label + ' failed to start'); stop(1); });
  c.on('exit', () => { children.delete(c); if (!stopping) { console.error(label + ' exited'); stop(1); } });
  return c;
}
async function waitHTTP(url, init = {}, valid = r => r.ok) {
  for (let i = 0; i < 60 && !stopping; i++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(1500), redirect: 'error' });
      const accepted = valid(r);
      await r.body?.cancel();
      if (accepted) return;
    } catch { /* local service still starting */ }
    await delay(500);
  }
  throw new Error('Isolated backing service did not become ready');
}

const owner = 'urn:interego:test:meridian-foxxi-lrs-canary';
const freshKey = () => randomBytes(32).toString('hex');
const privateKey = freshKey();
const capability = freshKey();
const auth = Buffer.from('Bearer ' + capability);
const ownerPublicKey = deriveEncryptionKeyPair(privateKey, owner).publicKey;
const cssPath = '/native-css/integrations/pgsl-css-accessor';
const css = 'http://127.0.0.1:3456';
const gate = 'http://127.0.0.1:8080';

try {
  start('native CSS', '/entrypoint-canary-css.sh', [], {
    cwd:cssPath, env: { ...process.env, PORT:'3456', CSS_BASE_URL:css+'/', REDIS_ADDR:'' },
  });
  await waitHTTP(css + '/');
  start('native CSS gate', process.execPath, ['/app/deploy/css-gate/server.mjs'], {
    env: { ...process.env, PORT:'8080', CSS_INTERNAL_URL:css, CSS_HOST_HEADER:'127.0.0.1:3456',
      PUBLIC_BASE_URL:origin.origin, WRITE_SECRET:capability,
      IDENTITY_URL:'', RELAY_VERIFY_URL:'', RELAY_INTROSPECTION_SECRET:'' },
  });
  await waitHTTP(gate + '/', { method:'OPTIONS' }, r => r.ok && r.headers.get('Interego-Native-Commit') === '1');
  // Keep synthetic course data on the private loopback gate. Public ingress still
  // routes only Foxxi and the existing authenticated native-LRS path.
  const fixturePod = new URL('meridian-sandbox-fixture/', gate + '/');
  const provisioned = await fetch(fixturePod, {
    method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: {
      Authorization: 'Bearer ' + capability,
      'If-None-Match': '*',
      Link: '<http://www.w3.org/ns/ldp#BasicContainer>; rel="type"',
      'Content-Type': 'text/turtle',
    },
    body: '',
  });
  const provisionStatus = provisioned.status;
  await provisioned.body?.cancel();
  if (![200, 201, 204, 412].includes(provisionStatus)) {
    throw new Error('Private fixture pod provision returned HTTP ' + provisionStatus);
  }
  await waitHTTP(fixturePod, {headers: {Authorization: 'Bearer ' + capability, Accept: 'text/turtle'}});
  proxy = createServer((req, res) => {
    if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      res.writeHead(400).end(); return;
    }
    const raw = Buffer.from(req.headers.authorization || '');
    const allowed = raw.length === auth.length && timingSafeEqual(raw, auth);
    const path = new URL(req.url, origin).pathname;
    const native = path === '/foxxi/lrs/native' || path.startsWith('/foxxi/lrs/native/');
    const method = req.method || '';
    const publicLti =
      ((method === 'GET' || method === 'HEAD') && (path === '/health' || path === '/lti/.well-known/jwks.json')) ||
      ((method === 'GET' || method === 'POST') && (path === '/lti/login' || /^\/lti\/play\/[A-Za-z0-9_-]{32}$/.test(path))) ||
      (method === 'POST' && path === '/lti/launch');
    if ((native && !allowed) || (allowed && path !== '/' && !native) || (!allowed && !publicLti)) {
      res.writeHead(404).end(); return;
    }
    const target = allowed ? 8080 : 6081;
    const forward = request({ hostname:'127.0.0.1', port:target, method:req.method, path:req.url, headers:req.headers },
      upstream => { res.writeHead(upstream.statusCode || 502, upstream.headers); upstream.pipe(res); });
    forward.on('error', () => { if (!res.headersSent) res.writeHead(503); res.end(); });
    req.on('aborted', () => forward.destroy());
    req.pipe(forward);
  });
  await new Promise((resolve,reject) => {
    proxy.once('error',reject);
    proxy.listen(port,'0.0.0.0',resolve);
  });
  start('Foxxi native LRS canary', process.execPath, ['--import','tsx','applications/foxxi-content-intelligence/bridge/server.ts'], {
    cwd:'/app', env: { ...process.env, PORT:'6081', BRIDGE_DEPLOYMENT_URL:origin.origin,
      FOXXI_DASHBOARD_ORIGIN:origin.origin, FOXXI_TENANT_POD_URL:fixturePod.href,
      FOXXI_CSS_INTERNAL_URL:gate + '/', FOXXI_AUTHORITATIVE_SOURCE:owner,
      FOXXI_LRS_BACKEND:'interego', FOXXI_LRS_NATIVE_POD_URL:origin.href,
      FOXXI_LRS_NATIVE_OWNER:owner, FOXXI_LRS_NATIVE_CAPABILITY:capability,
      FOXXI_LRS_NATIVE_PRIVATE_KEY:privateKey, FOXXI_LRS_NATIVE_OWNER_PUBLIC_KEY:ownerPublicKey,
      FOXXI_LRS_FORWARDING_TARGETS:'', FOXXI_POD_WRITE_SECRET:capability, FOXXI_MESH_PODS:'', FOXXI_FEDERATION_PODS:'',
      FOXXI_LTI_KEY_SEED:freshKey(),
      FOXXI_TEST_MERIDIAN_SBX101:'1',
      FOXXI_LTI_PLATFORMS:[
        'https://meridian-learning-267175657593.us-east1.run.app',
        'foxxi-meridian-sbx101-20261211','foxxi-meridian-sbx101-20261211',
        'https://meridian-learning-267175657593.us-east1.run.app/.well-known/jwks.json',
        'https://meridian-learning-267175657593.us-east1.run.app/lti/oidc/auth',
        'https://meridian-learning-267175657593.us-east1.run.app/lti/oauth2/token',
      ].join('||'),
    },
  });
} catch (error) {
  console.error('Isolated native LRS boot failed: ' + error.name);
  stop(1);
}
