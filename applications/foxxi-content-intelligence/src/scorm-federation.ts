import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import type { Express } from 'express';
import { rateLimit } from 'express-rate-limit';

// This distribution is separate from the public authored-course commons.
// A partner is provisioned with a pinned key and exact tenant/course grants,
// never with Foxxi author, learner, or operator authority.
const prefix = '/agent/scorm/federation/v1/courses';
const requestType = 'foxxi-scorm-request+jwt';
const manifestType = 'foxxi-scorm-manifest+jwt';
const maxBytes = 25 * 1024 * 1024;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
const shaPattern = /^[a-f0-9]{64}$/;
const segment = /^[a-zA-Z0-9_-]+$/;
const noncePattern = /^[a-zA-Z0-9_-]{22,128}$/;
const ttl = 60;
const maxNonces = 4096;
type Json = Record<string, unknown>;

function object(value: unknown): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
  return value as Json;
}

function string(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Invalid federation field');
  return value;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new Error('Invalid federation list');
  return value;
}

function httpsOrigin(value: string): string {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.href !== u.origin + '/') throw new Error('Expected an HTTPS origin');
  return u.origin;
}

function encode(value: Json): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function jwtPart(encoded: string): Buffer {
  const decoded = Buffer.from(encoded, 'base64url');
  if (!segment.test(encoded) || decoded.toString('base64url') !== encoded) throw new Error('Invalid encoding');
  return decoded;
}

interface Course {
  tenant: string;
  id: string;
  sha256: string;
}

interface Client {
  tenant: string;
  key: KeyObject;
  courses: Set<string>;
}

const courseKey = (tenant: string, course: string) => tenant + '/' + course;

/** Per-process admission guard shared by both routes before proof verification and file I/O. */
export function createScormFederationRateLimit(limit = 240) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    keyGenerator: () => 'scorm-federation',
    identifier: 'scorm-federation-total',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.set({
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.sendStatus(429);
    },
  });
}

export function attachScormFederation(
  app: Express,
  settings: { origin: string; config: string; packageDirectory: string; signingKeyPem: string },
  clock: () => number = () => Math.floor(Date.now() / 1000),
): void {
  const issuer = httpsOrigin(settings.origin);
  if (!settings.packageDirectory.startsWith('/') || Buffer.byteLength(settings.config) > 128_000) {
    throw new Error('Invalid private federation configuration');
  }
  const config = object(JSON.parse(settings.config));
  const signingKid = string(config.signingKid, idPattern);
  const signingKey = createPrivateKey(settings.signingKeyPem.replace(/\\n/g, '\n'));
  if (signingKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected a dedicated Ed25519 signing key');
  const courses = new Map<string, Course>();
  for (const row of list(config.courses)) {
    const x = object(row);
    const tenant = string(x.tenant, idPattern);
    const id = string(x.id, idPattern);
    const key = courseKey(tenant, id);
    if (courses.has(key)) throw new Error('Duplicate federation course');
    courses.set(key, { tenant, id, sha256: string(x.sha256, shaPattern) });
  }
  const clients = new Map<string, Client>();
  const keyFingerprints = new Set([createPublicKey(signingKey).export({ format: 'der', type: 'spki' }).toString('base64')]);
  for (const row of list(config.clients)) {
    const x = object(row);
    const id = string(x.id, idPattern);
    const kid = string(x.kid, idPattern);
    const tenant = string(x.tenant, idPattern);
    const key = createPublicKey(string(x.publicKeyPem, /^-----BEGIN PUBLIC KEY-----[\s\S]{1,2000}-----END PUBLIC KEY-----\s*$/));
    const fingerprint = key.export({ format: 'der', type: 'spki' }).toString('base64');
    if (key.asymmetricKeyType !== 'ed25519' || keyFingerprints.has(fingerprint)) {
      throw new Error('Every partner key must be a distinct Ed25519 public key');
    }
    keyFingerprints.add(fingerprint);
    const allowed = new Set(list(x.courses).map((c) => string(c, idPattern)));
    if (clients.has(courseKey(id, kid)) || [...allowed].some((c) => !courses.has(courseKey(tenant, c)))) {
      throw new Error('Invalid federation client grant');
    }
    clients.set(courseKey(id, kid), { tenant, key, courses: allowed });
  }
  const nonces = new Map<string, number>();
  let activeReads = 0;

  function authorize(header: string | undefined, path: string, courseId: string): { clientId: string; course: Course } | undefined {
    try {
      if (!header || header.length > 4096 || !header.startsWith('Bearer ')) return;
      const parts = header.slice(7).split('.');
      if (parts.length !== 3) return;
      const [h, p, signature] = parts as [string, string, string];
      const hdr = object(JSON.parse(jwtPart(h).toString('utf8')));
      if (hdr.typ !== requestType || hdr.alg !== 'EdDSA' || Object.keys(hdr).length !== 3) return;
      const keyId = string(hdr.kid, idPattern);
      const claims = object(JSON.parse(jwtPart(p).toString('utf8')));
      const clientId = string(claims.iss, idPattern);
      const client = clients.get(courseKey(clientId, keyId));
      const sig = jwtPart(signature);
      if (!client || sig.length !== 64 || !verify(null, Buffer.from(h + '.' + p), client.key, sig)) return;
      const now = clock();
      const { iat, exp } = claims;
      const jti = string(claims.jti, noncePattern);
      if (claims.aud !== issuer || claims.tenant !== client.tenant || claims.course !== courseId
          || claims.method !== 'GET' || claims.path !== path || !client.courses.has(courseId)
          || typeof iat !== 'number' || typeof exp !== 'number' || !Number.isSafeInteger(iat) || !Number.isSafeInteger(exp)
          || iat > now + 5 || iat < now - ttl || exp <= now || exp <= iat || exp - iat > ttl || exp > now + ttl) return;
      const course = courses.get(courseKey(client.tenant, courseId));
      if (!course) return;
      // Do not evict a live nonce to admit a new request. Expired entries are safe to prune.
      for (const [nonce, deadline] of nonces) if (deadline <= now) nonces.delete(nonce);
      const nonce = clientId + '/' + jti;
      if (nonces.has(nonce) || nonces.size >= maxNonces) return;
      nonces.set(nonce, exp);
      return { clientId, course };
    } catch {
      return;
    }
  }

  async function readPackage(sha256: string): Promise<Buffer> {
    const file = await open(join(settings.packageDirectory, sha256 + '.zip'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > maxBytes) throw new Error('Invalid package size');
      const bytes = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) throw new Error('Incomplete package');
        offset += bytesRead;
      }
      if ((await file.stat()).size !== bytes.length || createHash('sha256').update(bytes).digest('hex') !== sha256) {
        throw new Error('Package integrity check failed');
      }
      return bytes;
    } finally {
      await file.close();
    }
  }

  const limitFederationRequests = createScormFederationRateLimit();
  for (const kind of ['manifest', 'scorm.zip'] as const) {
    app.get(prefix + '/:id/' + kind, limitFederationRequests, async (req, res) => {
      res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      const id = req.params.id;
      if (typeof id !== 'string' || !idPattern.test(id)) { res.sendStatus(404); return; }
      const path = prefix + '/' + id + '/' + kind;
      // There is no query-string credential, path alias, HEAD, or signed redirect.
      if (req.method !== 'GET' || req.originalUrl !== path) { res.sendStatus(404); return; }
      const result = authorize(req.get('Authorization'), path, id);
      if (!result) { res.sendStatus(404); return; }
      if (activeReads >= 4) { res.sendStatus(503); return; }
      activeReads++;
      try {
        const { clientId, course } = result;
        const bytes = await readPackage(course.sha256);
        if (kind === 'scorm.zip') {
          // End explicitly so no Express freshness or Range negotiation can substitute a partial ZIP.
          res.type('application/zip').set({ 'Content-Disposition': 'attachment; filename="course-scorm.zip"', 'Content-Length': String(bytes.length) });
          res.end(bytes);
          return;
        }
        const now = clock();
        const h = encode({ typ: manifestType, alg: 'EdDSA', kid: signingKid });
        const p = encode({
          iss: issuer, aud: clientId, iat: now, exp: now + ttl, tenant: course.tenant, course: course.id,
          mediaType: 'application/zip', bytes: bytes.length, sha256: course.sha256,
          packageUrl: issuer + prefix + '/' + course.id + '/scorm.zip',
        });
        const input = h + '.' + p;
        res.type('application/jwt').send(input + '.' + sign(null, Buffer.from(input), signingKey).toString('base64url'));
      } catch {
        if (!res.headersSent) res.sendStatus(503);
      } finally {
        activeReads--;
      }
    });
  }
}
