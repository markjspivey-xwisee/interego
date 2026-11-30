/** L3 local composition. Reuses Factory's durable claims and fences, never adds a scheduler.
 * Snapshot verification and actor authentication belong to the trusted caller. This local
 * interface is not an authenticated network endpoint or a signed-domain outcome issuer.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditPartition } from './poset-audit.mjs';

export const FACTORY_COMMIT = '2d3b7c8b37cefac996048794d4402c3eec5e5899';
export const AUDIT_KIND = 'poset-partition-audit.v1';
const pins = {
  'factory.mjs': '67fed582fe5a590496e0ad78148635df66251db7f4c0ca11206f9d7827e1bd78',
  'sqlite.mjs': 'e125a5a445631ab33431edea9dc9c16e9d5936dab0d802fd9fb8518a024464cc',
};
export const hash = value => createHash('sha256').update(value).digest('hex');
function ordered(value) {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(ordered);
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, ordered(value[k])]));
  throw Error('Plain finite JSON required');
}
// Match Factory's exact wire encoding, including JSON's numeric-property order.
export const canonical = value => JSON.stringify(ordered(value));
const token = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,127}$/.test(value);
function reference(ref) {
  if (!ref || typeof ref.graphIri !== 'string' || !ref.graphIri.startsWith('urn:')
    || typeof ref.descriptorUrl !== 'string' || !/^https?:\/\/[^\s]+$/.test(ref.descriptorUrl)
    || typeof ref.cid !== 'string' || !/^b[a-z2-7]{20,}$/.test(ref.cid)
    || !/^[a-f0-9]{64}$/.test(ref.contentSha256)) throw Error('Exact source reference required');
}
/** Called only after the connector verified current head, authorship and content binding.
 * The returned scope is a local grant, never an assertion that another agent accepted it.
 */
export function validateManifest(m) {
  if (!m || m.schema !== 'interego.ownership-audit-input/v1') throw Error('Invalid audit manifest');
  reference(m.responsibility); reference(m.source);
  if (!token(m.owner) || !token(m.producer) || !token(m.consumer) || !token(m.observer)
    || new Set([m.producer, m.consumer, m.observer]).size !== 3 || !token(m.duty)) throw Error('Invalid local actor scope');
  if (m.assignment !== 'accepted-by-authenticated-coordinator' || m.allowedOperation !== AUDIT_KIND)
    throw Error('Responsibility is not active for this audit');
  if (typeof m.dutySince !== 'string' || !Number.isFinite(Date.parse(m.dutySince))) throw Error('Original duty time required');
  if (!m.audit || Object.keys(m.audit).some(k => !['root', 'expectedNodes', 'expectedCutIdeals'].includes(k)))
    throw Error('Only the bounded enumeration audit is supported');
  // Validate the root and numeric bounds without running it at intake.
  if (!Array.isArray(m.audit.root) || m.audit.root.length !== 4 || m.audit.root.some((v, i) => !Number.isSafeInteger(v) || v < 0 || v >= 2 ** i)
    || !Number.isSafeInteger(m.audit.expectedNodes) || m.audit.expectedNodes < 0 || m.audit.expectedNodes > 16384
    || (m.audit.expectedCutIdeals !== undefined && (!Number.isSafeInteger(m.audit.expectedCutIdeals)
      || m.audit.expectedCutIdeals < 0 || m.audit.expectedCutIdeals > 524288))) throw Error('Invalid bounded audit parameters');
  return m;
}
export function jobId(m) {
  validateManifest(m);
  // An event and a scheduled sweep for the same artifact converge on one job.
  // Corrected assertions under the same source CID conflict at Factory intake.
  return hash(canonical([m.responsibility.graphIri, m.duty, m.source.cid, AUDIT_KIND]));
}
export async function openAuditQueue({ factoryRoot, dbPath, manifest, authorize, snapshotOnly = false }) {
  validateManifest(manifest);
  if (typeof authorize !== 'function' && snapshotOnly !== true)
    throw Error('Supply a current-assignment authorizer or explicitly select a fixed verified snapshot');
  const frozen = JSON.parse(canonical(manifest));
  const root = resolve(factoryRoot);
  for (const [file, pin] of Object.entries(pins)) {
    const source = (await readFile(join(root, 'src', file), 'utf8')).replace(/\r\n/g, '\n');
    if (hash(source) !== pin) throw Error('Factory source pin mismatch: ' + file);
  }
  const { factory, ownership, registry } = await import(pathToFileURL(join(root, 'src/factory.mjs')).href);
  const { sqliteStore } = await import(pathToFileURL(join(root, 'src/sqlite.mjs')).href);
  const store = sqliteStore(resolve(dbPath));
  const scope = { owner: frozen.owner, kind: AUDIT_KIND };
  const grants = ownership([
    { actor: frozen.producer, action: 'submit', ...scope },
    { actor: frozen.consumer, action: 'dispatch', ...scope },
    { actor: frozen.observer, action: 'read', ...scope },
  ]);
  const requireActive = (actor, action) => {
    if (typeof authorize === 'function' && authorize({ actor, action, manifest: frozen }) !== true)
      throw Error('Responsibility revoked, replaced or stale');
  };
  const workloads = registry([[AUDIT_KIND, {
    validate(value) { validateManifest(value); if (canonical(value) !== canonical(frozen)) throw Error('Audit scope changed'); },
    run(value) {
      requireActive(frozen.consumer, 'audit');
      const measurement = auditPartition(value.audit);
      return { schema: 'interego.ownership-audit-result/v1', responsibility: value.responsibility,
        source: value.source, duty: value.duty, dutySince: value.dutySince, measurement,
        evidenceClass: 'independent-enumeration-same-owner-local-process',
        independentSignedOutcomeCycles: 0, crossAgentAcceptance: false };
    },
  }]]);
  // Factory awaits the handler before finishing. Check at the actual synchronous
  // fenced write, not inside the handler before that await can yield to revocation.
  const guardedStore = { ...store, finish(lease, result) {
    requireActive(frozen.consumer, 'commit');
    return store.finish(lease, result);
  } };
  const core = factory({ store: guardedStore, workloads, permissions: grants, leaseMs: 60_000 });
  return Object.freeze({
    submit(actor) { requireActive(actor, 'submit'); return core.submit(actor, { ...scope, id: jobId(frozen), payload: frozen }); },
    async work(actor, worker) { requireActive(actor, 'dispatch'); return core.dispatchOnce(actor, worker, { ...scope, id: jobId(frozen) }); },
    read(actor) { return core.read(actor, scope, jobId(frozen)); },
    close() { store.close(); },
  });
}
/** Stable report key survives process restarts. The caller retains an actual delivery
 * receipt separately; this decision never marks a report delivered by itself.
 */
export function reportDecision(receipt, previouslyDeliveredKey = null) {
  if (!receipt || !['succeeded', 'failed'].includes(receipt.status)) return { report: false, reason: 'pending' };
  if (receipt.status === 'succeeded' && hash(canonical(receipt.result)) !== receipt.outputHash) throw Error('Receipt digest mismatch');
  const key = hash(canonical([receipt.owner, receipt.kind, receipt.id, receipt.status, receipt.outputHash]));
  return { report: key !== previouslyDeliveredKey, key,
    reason: key === previouslyDeliveredKey ? 'unchanged' : receipt.status === 'failed' || !receipt.result?.measurement?.passed ? 'audit-failure' : 'new-audit',
    delivery: 'unconfirmed' };
}
