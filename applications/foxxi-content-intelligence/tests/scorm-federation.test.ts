import express from 'express';
import { createHash, generateKeyPairSync, randomBytes, sign, verify, type KeyObject } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attachScormFederation } from '../src/scorm-federation.js';
import { scormArtifactZip } from '../src/scorm-artifacts.js';

const origin = 'https://foxxi.example.test';
const audience = 'meridian-sandbox-worker';
const tenant = 'meridian-sandbox';
const id = 'beacon-course';
const path = '/agent/scorm/federation/v1/courses/' + id;
const now = 1_800_000_000;
const our = generateKeyPairSync('ed25519');
const their = generateKeyPairSync('ed25519');
const other = generateKeyPairSync('ed25519');
const unknown = generateKeyPairSync('ed25519');
const zip = scormArtifactZip({
  courseId: id, title: 'Fictional beacon course', masteryScore: 0.8,
  scos: [{ id: 'launch', title: 'Launch check', body: 'Cobalt, 37 seconds.' }],
});
const sha256 = createHash('sha256').update(zip).digest('hex');
const publicPem = (key: KeyObject) => key.export({ type: 'spki', format: 'pem' }).toString();
const privatePem = our.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const clients = [
  { id: audience, tenant, kid: 'meridian-1', publicKeyPem: publicPem(their.publicKey), courses: [id] },
  { id: 'other-worker', tenant: 'other-tenant', kid: 'other-1', publicKeyPem: publicPem(other.publicKey), courses: ['other-course'] },
];
const courses = [
  { tenant, id, sha256 },
  { tenant: 'other-tenant', id: 'other-course', sha256: 'f'.repeat(64) },
];
let dir: string;
const app = express();
const server = createServer(app);
let address: string;
const withSettings = (configuration: unknown) => ({
  origin, config: JSON.stringify(configuration), packageDirectory: dir, signingKeyPem: privatePem,
});

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'foxxi-federation-'));
  await writeFile(join(dir, sha256 + '.zip'), zip);
  attachScormFederation(app, withSettings({ signingKid: 'foxxi-1', clients, courses }), () => now);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const bound = server.address();
  if (!bound || typeof bound === 'string') throw new Error('Required TCP listener');
  address = 'http://127.0.0.1:' + bound.port;
});

afterAll(async () => {
  if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (dir) await rm(dir, { recursive: true, force: true });
});

function requestToken(target: string, fields: Record<string, unknown> = {}, key = their.privateKey, hdr: Record<string, unknown> = {}): string {
  const header = { typ: 'foxxi-scorm-request+jwt', alg: 'EdDSA', kid: 'meridian-1', ...hdr };
  const claims = {
    iss: audience, tenant, aud: origin, iat: now, exp: now + 45, method: 'GET',
    path: target, course: id, jti: randomBytes(24).toString('base64url'), ...fields,
  };
  const signed = [header, claims].map((value) => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.');
  return signed + '.' + sign(null, Buffer.from(signed), key).toString('base64url');
}
const get = (target: string, token?: string, options: RequestInit = {}) => fetch(address + target, {
  redirect: 'error', ...options, headers: { ...(options.headers ?? {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
});

describe('private Foxxi SCORM distribution over HTTP', () => {
  it('signs a client-bound manifest and delivers the exact authorized package with separate proofs', async () => {
    const r = await get(path + '/manifest', requestToken(path + '/manifest'));
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(r.headers.get('Content-Type')).toMatch(/^application\/jwt/);
    const [h, p, sig, extra] = (await r.text()).split('.');
    if (!h || !p || !sig || extra !== undefined) throw new Error('Expected a three-part signed manifest');
    expect(verify(null, Buffer.from(h + '.' + p), our.publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({
      typ: 'foxxi-scorm-manifest+jwt', alg: 'EdDSA', kid: 'foxxi-1',
    });
    const receipt = JSON.parse(Buffer.from(p, 'base64url').toString());
    expect(receipt).toEqual({
      iss: origin, aud: audience, tenant, course: id, iat: now, exp: now + 60,
      sha256, bytes: zip.length, mediaType: 'application/zip', packageUrl: origin + path + '/scorm.zip',
    });
    const zipPath = new URL(receipt.packageUrl).pathname;
    const download = await get(zipPath, requestToken(zipPath), { headers: { Range: 'bytes=0-8' } });
    expect(download.status).toBe(200);
    expect(download.headers.get('Cache-Control')).toBe('private, no-store');
    expect(download.headers.get('Content-Range')).toBeNull();
    expect(Buffer.from(await download.arrayBuffer())).toEqual(zip);
  });

  it.each([
    { aud: 'https://different.example.test' }, { tenant: 'other-tenant' }, { course: 'other-course' },
    { method: 'POST' }, { path: path + '/scorm.zip' }, { exp: now }, { exp: now + 61 },
    { iat: now + 6 }, { iat: now - 61 }, { jti: 'short' }, { iss: 'unprovisioned' },
  ])('denies signed requests outside their binding or lifetime: %j', async (fields) => {
    const target = path + '/manifest';
    expect((await get(target, requestToken(target, fields))).status).toBe(404);
  });

  it('denies missing proofs, unknown signers, wrong types and method or path aliases', async () => {
    const target = path + '/manifest';
    expect((await get(target)).status).toBe(404);
    expect((await get(path + '/scorm.zip')).status).toBe(404);
    expect((await get(target, requestToken(target, {}, unknown.privateKey))).status).toBe(404);
    expect((await get(target, requestToken(target, {}, their.privateKey, { typ: 'JWT' }))).status).toBe(404);
    expect((await get(target, requestToken(target, {}, their.privateKey, { alg: 'none' }))).status).toBe(404);
    expect((await get(target + '?token=example', requestToken(target))).status).toBe(404);
    expect((await get(target, requestToken(target), { method: 'HEAD' })).status).toBe(404);
    expect((await get('/agent/scorm/course/' + id + '/scorm.zip')).status).toBe(404);
  });

  it('rejects an otherwise valid consumer of a different tenant and a course outside its grant', async () => {
    const target = path + '/manifest';
    const wrong = requestToken(target, { iss: 'other-worker', tenant: 'other-tenant' }, other.privateKey, { kid: 'other-1' });
    expect((await get(target, wrong)).status).toBe(404);
    const otherPath = path.replace(id, 'other-course') + '/scorm.zip';
    expect((await get(otherPath, requestToken(otherPath, { course: 'other-course' }))).status).toBe(404);
  });

  it('accepts only one of two simultaneous uses of the same request proof', async () => {
    const target = path + '/manifest';
    const token = requestToken(target);
    const results = await Promise.all([get(target, token), get(target, token)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
  });

  it('does not sign or serve changed bytes; rejects symlinks', async () => {
    const target = path + '/scorm.zip';
    const file = join(dir, sha256 + '.zip');
    try {
      await writeFile(file, Buffer.alloc(zip.length));
      expect((await get(target, requestToken(target))).status).toBe(503);
      expect((await get(path + '/manifest', requestToken(path + '/manifest'))).status).toBe(503);
      await rm(file);
      await writeFile(join(dir, 'fixture.zip'), zip);
      await symlink('fixture.zip', file);
      expect((await get(target, requestToken(target))).status).toBe(503);
    } finally {
      await rm(file, { force: true });
      await writeFile(file, zip);
    }
  });

  it('refuses malformed tenant grants and shared partner keys before mounting routes', () => {
    expect(() => attachScormFederation(express(), withSettings({
      signingKid: 'foxxi-1', courses, clients: [{ ...clients[0], courses: ['other-course'] }],
    }))).toThrow('Invalid federation client grant');
    expect(() => attachScormFederation(express(), withSettings({
      signingKid: 'foxxi-1', courses, clients: [...clients, { ...clients[0], id: 'another-client' }],
    }))).toThrow('distinct Ed25519 public key');
  });
});
