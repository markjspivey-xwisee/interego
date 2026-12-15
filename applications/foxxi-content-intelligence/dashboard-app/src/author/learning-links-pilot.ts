import { getAddress } from 'ethers';
import type { SigningIdentity } from '../auth/signer.js';
import type { MessageSigner } from '../auth/session-token.js';
import { signAgentRequestAs } from '../auth/signed-request.js';

export class PilotUiError extends Error {}
export type PilotConfig = Readonly<{ origin: string; owner: string }>;
type Env = Readonly<Record<string, string | boolean | undefined>>;
export type PilotSelection = 'v1' | 'v2';
export type PilotCommand =
  | { action: 'list'; after?: string }
  | { action: 'create'; course: PilotSelection }
  | { action: 'replace'; course: PilotSelection; linkId: string; expectedVersion: number }
  | { action: 'report' | 'revoke' | 'export'; linkId: string };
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
  if (action !== 'create' && action !== 'replace' && action !== 'report' && action !== 'revoke' && action !== 'export' && action !== 'list') throw new PilotUiError('Unknown pilot operation');
  if (action === 'list' && command.after !== undefined && !uuid.test(command.after)) throw new PilotUiError('Invalid list cursor');
  if (!uuid.test(nonce)) throw new PilotUiError('Invalid pilot nonce');
  if (action !== 'create' && action !== 'list' && !uuid.test(command.linkId)) throw new PilotUiError('Invalid learning link');
  if ((action === 'create' || action === 'replace') && command.course !== 'v1' && command.course !== 'v2') throw new PilotUiError('Invalid fictional course');
  if (action === 'replace' && (!Number.isSafeInteger(command.expectedVersion) || command.expectedVersion < 1 || command.expectedVersion >= Number.MAX_SAFE_INTEGER)) throw new PilotUiError('Invalid revision');
  return {
    operation: 'POST /agent/learning-links/' + action, nonce,
    ...(action !== 'create' && action !== 'list' ? { linkId: command.linkId } : {}),
    ...(action === 'list' && command.after ? { after: command.after } : {}),
    ...(action === 'create' || action === 'replace' ? { course: command.course } : {}),
    ...(action === 'replace' ? { expectedVersion: command.expectedVersion } : {}),
  };
}

async function pilotResponse(config: PilotConfig, signer: MessageSigner, command: PilotCommand,
  send: typeof fetch = fetch, nonce = () => crypto.randomUUID()): Promise<Response> {
  if (!isPilotOwner(config, { userId: '', signingMode: 'extension', extensionAddress: signer.address })) throw new PilotUiError('This wallet is not the configured pilot publisher.');
  const args = commandArgs(command, nonce());
  // No audience argument: don't request any reusable session-key grant.
  const envelope = await signAgentRequestAs(signer, args);
  const res = await send(config.origin + '/agent/learning-links/' + command.action, {
    method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: command.action === 'export' ? 'text/csv' : 'application/json' }, body: JSON.stringify(envelope),
  });
  if (res.status === 401 || res.status === 403) throw new PilotUiError('The bridge did not authorize this publisher. Check the selected wallet.');
  if (res.status === 404) throw new PilotUiError('This pilot or link is unavailable, or its revision changed.');
  if (res.status === 429) throw new PilotUiError('Too many requests. Try again in a minute.');
  if (!res.ok) throw new PilotUiError('The pilot is temporarily unavailable.');
  return res;
}

export async function sendPilotCommand(config: PilotConfig, signer: MessageSigner, command: PilotCommand,
  send: typeof fetch = fetch, nonce = () => crypto.randomUUID()): Promise<Record<string, unknown>> {
  if (command.action === 'export') throw new PilotUiError('Use the CSV export action.');
  const res = await pilotResponse(config, signer, command, send, nonce);
  const data = await res.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new PilotUiError('The bridge returned an unexpected response.');
  return data;
}

export async function downloadPilotCsv(config: PilotConfig, signer: MessageSigner, linkId: string,
  send: typeof fetch = fetch, nonce = () => crypto.randomUUID()): Promise<Blob> {
  const res = await pilotResponse(config, signer, { action: 'export', linkId }, send, nonce);
  if (!/^text\/csv(?:\s*;|$)/i.test(res.headers.get('content-type') ?? '') || !res.body) {
    throw new PilotUiError('The bridge returned an invalid export.');
  }
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 2 * 1024 * 1024) {
        await reader.cancel();
        throw new PilotUiError('The bridge returned an oversized export.');
      }
      chunks.push(Uint8Array.from(part.value).buffer);
    }
  } finally { reader.releaseLock(); }
  return new Blob(chunks, { type: 'text/csv;charset=utf-8' });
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

export type PilotListEntry = PilotLink & { revoked: boolean };
export function validatedList(config: PilotConfig, data: Record<string, unknown>) {
  if (!Array.isArray(data.links) || data.links.length > 25 ||
    !(data.next === null || (typeof data.next === 'string' && uuid.test(data.next)))) throw new PilotUiError('Invalid learning link list.');
  const links: PilotListEntry[] = data.links.map(entry => {
    if (!entry || typeof entry !== 'object' || typeof entry.revoked !== 'boolean') throw new PilotUiError('Invalid learning link state.');
    return { ...validatedLink(config, entry), revoked: entry.revoked };
  });
  if (data.next !== null && links.at(-1)?.linkId !== data.next) throw new PilotUiError('Invalid next link cursor.');
  return { links, next: data.next };
}

/** Summarize returned attempts, not learners. Completion and passing are independent flags. */
export function summarizePilotAttempts(attempts: readonly PilotAttempt[]) {
  const totals = new Map<number, {
    version: number; launches: number; noResult: number; completed: number; passed: number
  }>();
  for (const { version, outcome } of attempts) {
    let row = totals.get(version);
    if (!row) {
      row = { version, launches: 0, noResult: 0, completed: 0, passed: 0 };
      totals.set(version, row);
    }
    row.launches++;
    if (!outcome) row.noResult++;
    else {
      if (outcome.completed) row.completed++;
      if (outcome.passed) row.passed++;
    }
  }
  return [...totals.values()].sort((a, b) => a.version - b.version);
}
