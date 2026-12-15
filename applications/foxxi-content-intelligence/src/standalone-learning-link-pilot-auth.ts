import { createHash } from 'node:crypto';
import type { LearningLinkStore } from './standalone-learning-links.js';

export type PilotScope = Readonly<{ tenant: string; owner: string }>;
type Verify = (envelope: unknown) => Promise<{ ok: true; callerDid: string; payload: Record<string, unknown> } | { ok: false }>;
const ROUTE = /^\/agent\/learning-links\/(create|replace|revoke|report|export|list)$/;
const NONCE = /^[A-Za-z0-9_-]{24,96}$/;
const WINDOW = 90_000;

/** Broker-independent policy: only this exact DID and public operation may use an envelope. */
export function pilotAuthorAuth(scope: PilotScope, store: LearningLinkStore, verify: Verify, now = Date.now) {
  return async (request: Request, envelope: Record<string, unknown>) => {
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST' || !ROUTE.test(path)) return null;
    const checked = await verify(envelope);
    if (!checked.ok || checked.callerDid !== scope.owner) return null;
    const data = checked.payload;
    const token = data.nonce;
    const time = typeof data.timestamp === 'string' ? Date.parse(data.timestamp) : NaN;
    if (data.operation !== 'POST ' + path || typeof token !== 'string' || !NONCE.test(token) ||
        !Number.isFinite(time) || Math.abs(now() - time) > WINDOW) return null;
    const nonce = createHash('sha256').update(scope.tenant + '\\n' + scope.owner + '\\n' + token).digest('hex');
    const ok = await store.transact(state => {
      const nonces = state.authorNonces ??= {};
      const current = now();
      for (const [key, until] of Object.entries(nonces)) if (until < current) delete nonces[key];
      if (Object.hasOwn(nonces, nonce) || Object.keys(nonces).length >= 2048) return false;
      nonces[nonce] = time + WINDOW;
      return true;
    });
    return ok ? { scope, verified: data } : null;
  };
}
