import express from 'express';
import type { Server } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { attachLti13Routes, es256Keys, jwsSignEs256, LTI_CLAIMS } from '../src/lti13.js';
import { parseIncomingCourseLease, permitsIncomingCourseLaunch } from '../src/lti-incoming-course-lease.js';

const issuer = 'https://lms.example.test';
const tool = 'https://tool.example.test';
const keys = es256Keys('one-course-fixture', 'synthetic-platform');
const supplied = () => ({
  issuer, clientId: 'fictional-client', deploymentId: 'fictional-deployment',
  jwksUrl: issuer + '/jwks', authLoginUrl: issuer + '/auth', authTokenUrl: issuer + '/token',
  resourceLinkId: 'fictional-link', courseId: 'fictional-course', expiresAt: new Date(Date.now() + 60_000).toISOString(),
});
let server: Server | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  if (server) await new Promise<void>((done) => server!.close(() => done()));
  server = undefined;
});

it('does not arm a malformed, cross-origin, expired or long-lived grant', () => {
  for (const value of [
    { ...supplied(), jwksUrl: 'https://different.example.test/jwks' },
    { ...supplied(), expiresAt: new Date(Date.now() - 1000).toISOString() },
    { ...supplied(), expiresAt: new Date(Date.now() + 4 * 60 * 60_000).toISOString() },
    { ...supplied(), courseId: '*' },
  ]) expect(parseIncomingCourseLease(JSON.stringify(value))).toBeUndefined();
});

it('does not authorize use at or after the lease deadline', () => {
  const now = Date.now();
  const lease = parseIncomingCourseLease(JSON.stringify(supplied()), now)!;
  expect(permitsIncomingCourseLaunch(lease, 'LtiResourceLinkRequest', { id: lease.resourceLinkId }, lease.expiresAt)).toBe(false);
});

it('routes one signed fictional course to the player without offering a content picker', async () => {
  const app = express();
  const grant = supplied();
  const player = vi.fn(async () => ({ ok: true as const, redirect: tool + '/play' }));
  attachLti13Routes(app, {
    selfBaseUrl: tool, tenantDid: 'did:web:tool.example.test', keySeed: 'synthetic-test',
    dashboardUrl: tool + '/dashboard', platformsConfig: '',
    incomingCourseLease: JSON.stringify(grant), onResourceLaunch: player,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', resolve));
  const address = server!.address();
  if (!address || typeof address === 'string') throw new Error('no local fixture port');
  const base = 'http://127.0.0.1:' + address.port;
  const http = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => String(url) === grant.jwksUrl
    ? Promise.resolve(Response.json({ keys: [keys.jwk] })) : http(url, init));
  const launch = async (link: string, messageType = 'LtiResourceLinkRequest') => {
    const init = await http(base + '/lti/login?' + new URLSearchParams({
      iss: issuer, client_id: grant.clientId, login_hint: 'synthetic', target_link_uri: tool + '/lti/launch',
    }), { redirect: 'manual' });
    expect(init.status).toBe(302);
    const next = new URL(init.headers.get('location')!);
    const idToken = jwsSignEs256({}, {
      iss: issuer, aud: grant.clientId, sub: 'synthetic-learner', nonce: next.searchParams.get('nonce'),
      exp: Math.floor(Date.now() / 1000) + 30,
      [LTI_CLAIMS.deploymentId]: grant.deploymentId,
      [LTI_CLAIMS.version]: '1.3.0', [LTI_CLAIMS.messageType]: messageType,
      [LTI_CLAIMS.targetLinkUri]: tool + '/lti/launch',
      [LTI_CLAIMS.resourceLink]: { id: link },
      [LTI_CLAIMS.custom]: { foxxi_course_id: 'ignored-external-selector' },
    }, keys);
    return http(base + '/lti/launch', {
      method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ state: next.searchParams.get('state')!, id_token: idToken }),
    });
  };
  const allowed = await launch(grant.resourceLinkId);
  expect(allowed.status).toBe(302);
  expect(allowed.headers.get('location')).toBe(tool + '/play');
  expect((await launch('other-fictional-link')).status).toBe(403);
  expect((await launch(grant.resourceLinkId, 'LtiDeepLinkingRequest')).status).toBe(403);
  expect(player).toHaveBeenCalledTimes(1);
  expect(player).toHaveBeenCalledWith(expect.objectContaining({ custom: { foxxi_course_id: grant.courseId } }));
});
