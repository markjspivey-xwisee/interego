// Isolated deployment harness. It never connects to the main Foxxi app,
// Interego pods, learner stores or logs, or a remote package source.
import express from 'express';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attachScormFederation } from './scorm-federation.ts';

const { FOXXI_SCORM_FEDERATION_CONFIG, FOXXI_SCORM_FEDERATION_SIGNING_KEY_PEM,
  CANARY_PUBLIC_URL, CANARY_FICTIONAL_PACKAGE_B64, CANARY_FICTIONAL_PACKAGE_SHA256,
  CANARY_CANDIDATE_SOURCE } = process.env;
if (!FOXXI_SCORM_FEDERATION_CONFIG || !FOXXI_SCORM_FEDERATION_SIGNING_KEY_PEM
    || !CANARY_PUBLIC_URL || !CANARY_FICTIONAL_PACKAGE_B64
    || !/^[a-f0-9]{64}$/.test(CANARY_FICTIONAL_PACKAGE_SHA256 ?? '')
    || !/^[a-f0-9]{40}$/.test(CANARY_CANDIDATE_SOURCE ?? '')) process.exit(78);
const bytes = Buffer.from(CANARY_FICTIONAL_PACKAGE_B64, 'base64');
if (bytes.length > 50_000 || createHash('sha256').update(bytes).digest('hex') !== CANARY_FICTIONAL_PACKAGE_SHA256) process.exit(78);
const packageDirectory = await mkdtemp(join(tmpdir(), 'foxxi-fixture-'));
await writeFile(join(packageDirectory, CANARY_FICTIONAL_PACKAGE_SHA256 + '.zip'), bytes, { mode: 0o400, flag: 'wx' });
const app = express();
app.disable('x-powered-by');
app.get('/health', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ ok: true, isolated: true, source: CANARY_CANDIDATE_SOURCE });
});
attachScormFederation(app, { origin: CANARY_PUBLIC_URL, config: FOXXI_SCORM_FEDERATION_CONFIG,
  packageDirectory, signingKeyPem: FOXXI_SCORM_FEDERATION_SIGNING_KEY_PEM });
app.listen(Number(process.env.PORT ?? 6080), '0.0.0.0');
