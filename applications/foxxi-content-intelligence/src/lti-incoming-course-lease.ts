import type { PlatformRegistration } from './lti13.js';

const MAX_LEASE_MS = 3 * 60 * 60_000;

export interface IncomingCourseLease {
  readonly platform: PlatformRegistration;
  readonly courseId: string;
  readonly resourceLinkId: string;
  readonly expiresAt: number;
}

export function parseIncomingCourseLease(raw: string | undefined, now = Date.now()): IncomingCourseLease | undefined {
  if (!raw || Buffer.byteLength(raw) > 16_384) return undefined;
  try {
    const input: Record<string, unknown> = JSON.parse(raw);
    const value = (key: string, pattern: RegExp) => {
      const v = input[key];
      if (typeof v !== 'string' || !pattern.test(v)) throw new Error('invalid course lease');
      return v;
    };
    const url = (key: string) => {
      const v = new URL(value(key, /^https:\/\/[^\s]{1,2000}$/));
      if (v.port || v.username || v.password || v.hash || v.search) throw new Error('invalid lease URL');
      return v;
    };
    const issuer = value('issuer', /^https:\/\/[^\s]{1,2000}$/);
    const origin = url('issuer').origin;
    const endpoint = (key: string) => {
      const u = url(key);
      if (u.origin !== origin) throw new Error('lease endpoints must share the issuer origin');
      return u.href;
    };
    const expiresAt = Date.parse(value('expiresAt', /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/));
    if (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt - now > MAX_LEASE_MS) return undefined;
    return {
      expiresAt,
      courseId: value('courseId', /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/),
      resourceLinkId: value('resourceLinkId', /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/),
      platform: {
        issuer,
        client_id: value('clientId', /^[A-Za-z0-9_.:-]{1,160}$/),
        deployment_id: value('deploymentId', /^[A-Za-z0-9_.:-]{1,160}$/),
        jwks_url: endpoint('jwksUrl'),
        auth_login_url: endpoint('authLoginUrl'),
        auth_token_url: endpoint('authTokenUrl'),
      },
    };
  } catch { return undefined; }
}

export function permitsIncomingCourseLaunch(
  lease: IncomingCourseLease, messageType: unknown, resourceLink: unknown, now = Date.now(),
): boolean {
  if (now >= lease.expiresAt || messageType !== 'LtiResourceLinkRequest') return false;
  if (!resourceLink || typeof resourceLink !== 'object' || Array.isArray(resourceLink)) return false;
  return (resourceLink as Record<string, unknown>).id === lease.resourceLinkId;
}
