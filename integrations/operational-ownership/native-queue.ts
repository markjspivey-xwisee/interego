/** L3 queue policy composed entirely from the deployed signed-domain/v1 dialect.
 * The existing hosted automation computes. This contract verifies signed facts,
 * assignment and fences; it does not execute code or claim independent evidence.
 */
import { SIGNED_DOMAIN_RUNTIME, canonicalJson, sha256Hex, signedJsonGraph,
  type ApplicationAction, type Json } from '../application-runtime/application-lab-runtime.js';
import type { RulePack } from '../../examples/application-simulation/rule-packs.js';

export interface NativeOwnershipCharter {
  id: string; owner: string; delegates: readonly string[]; dutySince: string;
}
export const NATIVE_AUDIT_WORKLOAD = 'poset-partition-audit.v1';
const all = (...guards: Json[]): Json => ({ op: 'all', guards });
const eq = (left: Json, right: Json): Json => ({ op: 'eq', left, right });
const ne = (left: Json, right: Json): Json => ({ op: 'ne', left, right });
const not = (guard: Json): Json => ({ op: 'not', guard });
const none = (path: string, where: Json): Json => ({ op: 'none', path, where });
const exists = (path: string, where: Json): Json => ({ op: 'exists', path, where });
const set = (path: string, value: Json): Record<string, Json> => ({ op: 'set', path: '$state.' + path, value });
const append = (path: string, by: string, value: Json): Record<string, Json> => ({ op: 'appendUnique', path: '$state.' + path, by, value });
const update = (where: Json, patch: Json): Record<string, Json> => ({ op: 'updateAllWhere', path: '$state.jobs', where, set: patch });
const input = (name: string, type: 'iri' | 'string', options?: readonly Json[]) => ({ name, type, required: true, ...(options ? { options } : {}) });
const proof = { descriptorUrl: '$evidence.proof.descriptorUrl', cid: '$evidence.proof.cid',
  documentDigest: '$evidence.proof.documentDigest', signedBy: '$evidence.proof.signedBy', document: '$evidence.proof.document' };
const doc = '$evidence.proof.document.';

/** publish_context supplies the named-graph container itself. Keep standalone
 * TriG for inspection, and supply only Turtle triples to that existing writer.
 */
function nativeDocument(graphIri: string, type: string, document: Record<string, Json>) {
  const signed = signedJsonGraph(graphIri, type, document);
  return { ...signed, turtleContent: signed.graphContent
    .replace(/\n<[^>]+> \{\n/, '\n').replace(/\n\}\n$/, '\n') };
}

export function nativeOwnershipQueue(c: NativeOwnershipCharter): RulePack {
  if (!/^urn:[^\s<>"\\]+$/.test(c.id) || !/^did:[a-z0-9]+:[^\s]+$/i.test(c.owner)
    || !Array.isArray(c.delegates) || c.delegates.length < 1 || c.delegates.length > 16
    || new Set(c.delegates).size !== c.delegates.length || !c.delegates.includes(c.owner)
    || c.delegates.some(d => !/^did:[a-z0-9]+:[^\s]+$/i.test(d))
    || !/^\d{4}-\d\d-\d\dT/.test(c.dutySince) || !Number.isFinite(Date.parse(c.dutySince))) throw Error('Invalid bounded native ownership charter');
  const action = (local: string, fields: Omit<ApplicationAction, 'actionIri'>): ApplicationAction => ({
    actionIri: c.id + ':' + local, method: 'POST', target: SIGNED_DOMAIN_RUNTIME, ...fields,
  });
  const owner = eq('$actor', '$state.charter.owner');
  const active = all(eq('$state.assignment', 'active'), eq('$actor', '$state.delegate'));
  const byJob = eq('$item.jobId', '$payload.jobId');
  const currentJob = eq('$item.jobId', '$state.current.jobId');
  const under = (path: string, key: string, maximum: number) => not({ op: 'countDistinct', path, itemPath: key, gte: maximum });
  const evidence = (type: 'request' | 'result', current = true) => [{ input: 'proof', role: 'audit-' + type,
    documentType: 'hosted-ownership-audit-' + type, graphIri: c.id + ':' + type,
    signedBy: [...c.delegates], requireCurrentHead: current }];
  const request = all(eq(doc + 'schema', 'interego.hosted-ownership-audit-request/v1'),
    eq(doc + 'responsibilityGraphIri', c.id + ':state'), eq(doc + 'workload', NATIVE_AUDIT_WORKLOAD),
    eq(doc + 'dutySince', '$state.charter.dutySince'), eq(doc + 'jobId', '$payload.jobId'),
    eq(doc + 'source.cid', '$payload.sourceCid'), eq(doc + 'duty', '$payload.duty'),
    ne('$payload.sourceCid', ''), ne('$payload.duty', ''));
  const releaseCurrent = [update(currentJob, { status: 'queued', claimToken: null }), set('current', null)];
  const actions = [
    action('enqueue', { label: 'Queue source-bound bounded audit',
      inputs: [input('proof', 'iri'), input('jobId', 'iri'), input('sourceCid', 'string'), input('duty', 'string')], evidence: evidence('request'),
      guard: all(active, request, under('$state.jobs', 'jobId', 32),
        none('$state.jobs', eq('$item.jobId', '$payload.jobId')),
        none('$state.jobs', all(eq('$item.sourceCid', '$payload.sourceCid'), eq('$item.duty', '$payload.duty'), eq('$item.workload', NATIVE_AUDIT_WORKLOAD)))),
      effects: [append('jobs', 'jobId', { jobId: '$payload.jobId', sourceCid: '$payload.sourceCid', duty: '$payload.duty',
        workload: NATIVE_AUDIT_WORKLOAD, request: proof, status: 'queued', queuedAt: '$now', claimToken: null, result: null })],
    }),
    action('claim', { label: 'Claim the exact queued audit',
      inputs: [input('proof', 'iri'), input('jobId', 'iri'), input('claimToken', 'iri')], evidence: evidence('request', false),
      guard: all(active, eq('$state.current', null), under('$state.claims', 'claimToken', 64),
        none('$state.claims', eq('$item.claimToken', '$payload.claimToken')),
        exists('$state.jobs', all(byJob, eq('$item.status', 'queued'),
          eq('$item.request.cid', '$evidence.proof.cid'), eq('$item.request.documentDigest', '$evidence.proof.documentDigest')))),
      effects: [set('current', { jobId: '$payload.jobId', claimToken: '$payload.claimToken', actor: '$actor', request: proof, claimedAt: '$now' }),
        update(byJob, { status: 'running', claimToken: '$payload.claimToken' }),
        append('claims', 'claimToken', { claimToken: '$payload.claimToken', jobId: '$payload.jobId', actor: '$actor', claimedAt: '$now' })],
    }),
    action('finish', { label: 'Retain the signed hosted computation receipt',
      inputs: [input('proof', 'iri'), input('jobId', 'iri'), input('claimToken', 'iri')], evidence: evidence('result'),
      guard: all(active, eq('$state.current.jobId', '$payload.jobId'), eq('$state.current.claimToken', '$payload.claimToken'),
        eq('$state.current.actor', '$actor'), eq(doc + 'schema', 'interego.hosted-ownership-audit-result/v1'),
        eq(doc + 'responsibilityGraphIri', c.id + ':state'), eq(doc + 'jobId', '$payload.jobId'),
        eq(doc + 'claimToken', '$payload.claimToken'), eq(doc + 'requestDigest', '$state.current.request.documentDigest'),
        eq(doc + 'sourceCid', '$state.current.request.document.source.cid'), eq(doc + 'duty', '$state.current.request.document.duty'),
        eq(doc + 'workload', NATIVE_AUDIT_WORKLOAD), eq(doc + 'dutySince', '$state.charter.dutySince'),
        eq(doc + 'evidenceClass', 'same-owner-hosted-computation'), eq(doc + 'independentSignedOutcomeCycles', 0),
        eq(doc + 'crossAgentAcceptance', false), eq(doc + 'executedBy', '$actor'),
        eq(doc + 'measurement.schema', 'interego-poset-partition-audit/v1'),
        eq(doc + 'measurement.n', 7), eq(doc + 'measurement.d', 5),
        eq(doc + 'measurement.candidateRelations', 16384),
        eq(doc + 'measurement.root', '$state.current.request.document.audit.root'),
        eq(doc + 'measurement.checks.nodes.expected', '$state.current.request.document.audit.expectedNodes'),
        eq(doc + 'measurement.checks.nodes.actual', doc + 'measurement.nodes'),
        { op: 'any', guards: [eq(doc + 'measurement.passed', true), eq(doc + 'measurement.passed', false)] },
        eq('$evidence.proof.signedBy', '$actor'),
        exists('$state.jobs', all(byJob, eq('$item.status', 'running'), eq('$item.claimToken', '$payload.claimToken')))),
      effects: [update(byJob, { status: 'receipt-retained', result: proof, finishedAt: '$now' }), set('current', null)],
    }),
    action('recover', { label: 'Owner fences an abandoned claim', inputs: [input('priorToken', 'iri')],
      guard: all(owner, ne('$state.current', null), eq('$state.current.claimToken', '$payload.priorToken')),
      effects: [...releaseCurrent],
    }),
    action('revoke', { label: 'Revoke execution responsibility', guard: all(owner, ne('$state.assignment', 'revoked')),
      effects: [...releaseCurrent, set('assignment', 'revoked'), set('revokedAt', '$now')],
    }),
    action('replace', { label: 'Nominate an approved delegate without resetting work or age',
      inputs: [input('delegate', 'iri', c.delegates)], guard: owner,
      effects: [...releaseCurrent, set('assignment', 'pending'), set('delegate', '$payload.delegate'), set('nominatedAt', '$now')],
    }),
    action('accept', { label: 'Accept the existing responsibility', guard: all(eq('$state.assignment', 'pending'), eq('$actor', '$state.delegate')),
      effects: [set('assignment', 'active'), set('acceptedAt', '$now')],
    }),
  ];
  // The deployed replay verifier does not bind a bare receipt.actor to its
  // publishing descriptor's signer. Every action therefore consumes a separate
  // signer-bound, exact-payload authorization, hash-linked to the prior action.
  // These are relay-attested caller signatures, not owner-held client proofs.
  const authenticatedActions = actions.map(a => {
    const boundPayload = Object.fromEntries((a.inputs ?? []).map(i => [i.name, '$payload.' + i.name]));
    return { ...a, inputs: [...(a.inputs ?? []), input('authority', 'iri')],
      evidence: [...(a.evidence ?? []), { input: 'authority', role: 'action-authorization',
        documentType: 'hosted-ownership-action-authorization', graphIri: c.id + ':authority', signedBy: [...c.delegates] }],
      guard: all(a.guard ?? true, eq('$evidence.authority.signedBy', '$actor'),
        eq('$evidence.authority.document.schema', 'interego.hosted-ownership-action-authorization/v1'),
        eq('$evidence.authority.document.applicationId', c.id), eq('$evidence.authority.document.actionIri', a.actionIri),
        eq('$evidence.authority.document.actor', '$actor'),
        eq('$evidence.authority.document.priorAuthorizationDigest', '$state.authorizationDigest'),
        eq('$evidence.authority.document.payload', boundPayload)),
      effects: [...(a.effects ?? []), set('authorizationDigest', '$evidence.authority.documentDigest')],
    };
  });
  return { contract: { schema: 'interego.application.contract/v1', version: '1.0.0', applicationId: c.id, runtimeIri: SIGNED_DOMAIN_RUNTIME, actions: authenticatedActions },
    initialData: { charter: { id: c.id, owner: c.owner, delegates: [...c.delegates], dutySince: c.dutySince, workload: NATIVE_AUDIT_WORKLOAD },
      assignment: 'pending', delegate: c.owner, acceptedAt: null, current: null, jobs: [], claims: [],
      authorizationDigest: null,
      evidenceClass: 'same-owner-hosted-computation', independentSignedOutcomeCycles: 0, crossAgentAcceptance: false } };
}

/** Bootstrap exact signed artifacts using ordinary publish_context; no service restart.
 * Publish contract, definition and genesis, read their actual descriptors/CIDs, then
 * call catalog(actualRefs). Each publication must retain private visibility.
 */
export function nativeOwnershipDocuments(c: NativeOwnershipCharter) {
  const pack = nativeOwnershipQueue(c);
  const graphs = { contract: c.id + ':contract', definition: c.id + ':definition', state: c.id + ':state', catalog: c.id + ':catalog', request: c.id + ':request', result: c.id + ':result', authority: c.id + ':authority' };
  const docs = {
    contract: nativeDocument(graphs.contract, 'application-contract', pack.contract as unknown as Record<string, Json>),
    definition: nativeDocument(graphs.definition, 'application-definition', { schema: 'interego.application.definition/v1', id: c.id,
      title: 'Hosted operational ownership audit queue', stateGraphIri: graphs.state, contractGraphIri: graphs.contract }),
    genesis: nativeDocument(graphs.state, 'application-state', { schema: 'interego.application.state/v1', applicationId: c.id, version: 0, data: pack.initialData }),
  };
  type Artifact = { descriptorUrl: string; cid: string; documentDigest: string; graphIri?: string };
  return { pack, graphs, ...docs,
    catalog(refs: { contract: Artifact; definition: Artifact; genesis: Artifact }) {
      return nativeDocument(graphs.catalog, 'application-catalog', { schema: 'interego.application.catalog/v1', id: graphs.catalog, version: 1,
        applications: [{ applicationId: c.id, definitionDescriptorUrl: refs.definition.descriptorUrl, definitionGraphIri: graphs.definition,
          contractGraphIri: graphs.contract, stateGraphIri: graphs.state,
          manifestCids: { contract: refs.contract, definition: refs.definition, genesisState: refs.genesis } }] });
    },
  };
}

/** Stable semantic ID; the native duplicate guard independently checks the tuple. */
export function nativeAuditJobId(id: string, sourceCid: string, duty: string) {
  return 'urn:sha256:' + sha256Hex(canonicalJson([id, sourceCid, duty, NATIVE_AUDIT_WORKLOAD]));
}

/** Build the facts the existing authenticated caller must actually publish.
 * observedHead/stateVersion aid review; the enforced replay binding is the
 * predecessor authorization digest, advanced in the same CAS state action.
 */
export function nativeActionAuthorization(id: string, local: string, actor: string, priorAuthorizationDigest: string | null,
  payload: Record<string, Json>, observation?: { observedHead: string; stateVersion: number }) {
  if (!['accept', 'enqueue', 'claim', 'finish', 'recover', 'replace', 'revoke'].includes(local)
    || priorAuthorizationDigest !== null && !/^[a-f0-9]{64}$/.test(priorAuthorizationDigest)
    || Object.hasOwn(payload, 'authority')) throw Error('Invalid exact action authorization');
  return nativeDocument(id + ':authority', 'hosted-ownership-action-authorization', {
    schema: 'interego.hosted-ownership-action-authorization/v1', applicationId: id, actionIri: id + ':' + local,
    actor, priorAuthorizationDigest, payload, ...(observation ?? {}),
  });
}
