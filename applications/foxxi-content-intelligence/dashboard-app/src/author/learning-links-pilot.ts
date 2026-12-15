import { getAddress } from 'ethers';
import type { SigningIdentity } from '../auth/signer.js';
import type { MessageSigner } from '../auth/session-token.js';
import { signAgentRequestAs } from '../auth/signed-request.js';

export class PilotUiError extends Error {}
export type PilotConfig = Readonly<{ origin: string; owner: string }>;
type Env = Readonly<Record<string, string | boolean | undefined>>;
export type PilotSelection = 'v1' | 'v2';
export type PilotCommand =
  | { action: 'create'; course: PilotSelection }
  | { action: 'replace'; course: PilotSelection; linkId: string; expectedVersion: number }
  | { action: 'report' | 'revoke'; linkId: string };
export type PilotLink = { linkId: string; href: string; version: number };
export type PilotAttempt = { version: number; outcome: { completed: boolean; passed: boolean; score: number } | null };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function pilotConfig(env: Env): PilotConfig | null {
  if (env.DEV !== true || env.VITE_FOXXI_LOCAL_LINK_PILOT !== 'true') return null;
  try {
    const owner = String(env.VITE_FOXXI_LOCAL_LINK_PUBLISHER ?? '');
    const origin = String(env.VITE_FOXXI_LOCAL_LINK_ORIGIN ?? '');
    const url = new URL(origin);
    if (!/^did:ethr:0x[0-9a-fA-F]{40}$/.test(owner) || 'did:ethr:' + getAddress(owner.slice(9)) !== owner ||
        url.protocol !== 'https:' || url.hostname !== '127.0.0.1' || !url.port || origin !== url.origin) return null;
    return { origin, owner };
  } catch { return null; }
}

export function isPilotOwner(config: PilotConfig | null, identity: SigningIdentity): boolean {
  // Deliberately never call signerFor: its non-extension branches handle keys or demo wallets.
  if (!config || identity.signingMode !== 'extension' || identity.connectedPrivateKey || !identity.extensionAddress) return false;
  try { return 'did:ethr:' + getAddress(identity.extensionAddress) === config.owner; }
  catch { return false; }
}

export function commandArgs(command: PilotCommand, nonce: string) {
  const { action } = command;
  if (action !== 'create' && action !== 'replace' && action !== 'report' && action !== 'revoke') throw new PilotUiError('Unknown pilot operation');
  if (!uuid.test(nonce)) throw new PilotUiError('Invalid pilot nonce');
  if (action !== 'create' && !uuid.test(command.linkId)) throw new PilotUiError('Invalid learning link');
  if ((action === 'create' || action === 'replace') && command.course !== 'v1' && command.course !== 'v2') throw new PilotUiError('Invalid fictional course');
  if (action === 'replace' && (!Number.isSafeInteger(command.expectedVersion) || command.expectedVersion < 1 || command.expectedVersion >= Number.MAX_SAFE_INTEGER)) throw new PilotUiError('Invalid revision');
  return {
    operation: 'POST /agent/learning-links/' + action, nonce,
    ...(action !== 'create' ? { linkId: command.linkId } : {}),
    ...(action === 'create' || action === 'replace' ? { course: command.course } : {}),
    ...(action === 'replace' ? { expectedVersion: command.expectedVersion } : {}),
  };
}

export async function sendPilotCommand(config: PilotConfig, signer: MessageSigner, command: PilotCommand,
  send: typeof fetch = fetch, nonce = () => crypto.randomUUID()): Promise<Record<string, unknown>> {
  if (!isPilotOwner(config, { userId: '', signingMode: 'extension', extensionAddress: signer.address })) throw new PilotUiError('This wallet is not the configured pilot publisher.');
  const args = commandArgs(command, nonce());
  // No audience argument: don't request any reusable session-key grant.
  const envelope = await signAgentRequestAs(signer, args);
  const res = await send(config.origin + '/agent/learning-links/' + command.action, {
    method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(envelope),
  });
  if (res.status === 401 || res.status === 403) throw new PilotUiError('The bridge did not authorize this publisher. Check the selected wallet.');
  if (res.status === 404) throw new PilotUiError('This pilot or link is unavailable, or its revision changed.');
  if (res.status === 429) throw new PilotUiError('Too many requests. Try again in a minute.');
  if (!res.ok) throw new PilotUiError('The pilot is temporarily unavailable.');
  const data = await res.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new PilotUiError('The bridge returned an unexpected response.');
  return data;
}

export function validatedLink(config: PilotConfig, data: Record<string, unknown>, expectedId?: string): PilotLink {
  const linkId = expectedId ?? data.linkId;
  if (typeof linkId !== 'string' || !uuid.test(linkId) || data.href !== config.origin + '/learning-link/' + linkId ||
      typeof data.version !== 'number' || !Number.isSafeInteger(data.version) || data.version < 1) throw new PilotUiError('The bridge returned an invalid learning link.');
  return { linkId, href: data.href, version: data.version };
}

export function validatedReport(data: Record<string, unknown>): PilotAttempt[] {
  if (!Array.isArray(data.attempts) || data.attempts.length > 1000) throw new PilotUiError('The bridge returned an invalid or oversized report.');
  return data.attempts.map(attempt => {
    if (!attempt || !Number.isSafeInteger(attempt.version) || attempt.version < 1) throw new PilotUiError('Invalid reported revision.');
    const outcome = attempt.outcome;
    if (outcome !== null && (!outcome || typeof outcome.completed !== 'boolean' || typeof outcome.passed !== 'boolean' ||
      !Number.isFinite(outcome.score) || outcome.score < 0 || outcome.score > 1)) throw new PilotUiError('Invalid reported outcome.');
    return { version: attempt.version, outcome: outcome ? { completed: outcome.completed, passed: outcome.passed, score: outcome.score } : null };
  });
}
