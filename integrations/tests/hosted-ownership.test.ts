/** Native hosted policy exercised through the real installed signed-domain
 * interpreter/resolver. Descriptor signature results/CIDs below are explicit
 * fixture verifier doubles; none of these tests is a hosted execution receipt.
 */
import { describe, it, expect } from 'vitest';
import { Parser } from 'n3';
import { wrapAsTriG } from '../../packages/solid/src/client.js';
import { nativeOwnershipQueue, nativeOwnershipDocuments, nativeAuditJobId, nativeActionAuthorization, NATIVE_AUDIT_WORKLOAD } from '../operational-ownership/native-queue.js';
import { fixtureStore } from '../../examples/application-simulation/fixture-store.js';
import { canonicalJson, parseSignedJsonDocument, prepareApplicationAction, resolveApplicationActionEvidence, signedJsonGraph, type Json, type PrepareActionInput, type ApplicationState } from '../application-runtime/application-lab-runtime.js';
import application from '../application-runtime/resource-composition.js';
import { ResourceCompositions, type ResourceWriteContext } from '../../deploy/mcp-relay/resource-compositions.js';

const owner = 'did:example:owner', bob = 'did:example:bob', outsider = 'did:example:outsider';
const id = 'urn:fixture:hosted-ownership', time = '2026-11-30T15:00:00.000Z';
const charter = { id, owner, delegates: [owner, bob], dutySince: time };
const cid = 'bafkreifffffffffffffffffffffffffffffffffffffffffffffffffffff';
function setup() {
  const store = fixtureStore(nativeOwnershipQueue(charter));
  let serial = 0;
  function proof(kind: 'request' | 'result' | 'authority', document: Record<string, Json>, signer = owner) {
    const graph = id + ':' + kind, content = signedJsonGraph(graph, kind === 'authority' ? 'hosted-ownership-action-authorization' : 'hosted-ownership-audit-' + kind, document);
    const url = 'https://pod.example/simulation/context-graphs/native-proof-' + (++serial) + '.ttl';
    const evidenceCid = 'fixture-evidence-' + content.digest;
    store.descriptors.set(url, { url, cid: evidenceCid, content: content.graphContent, authorship: {
      authorshipVerified: true, contentBinding: 'bound', descriptorBinding: { bound: true, basis: 'fixture' },
      effectiveTrustLevel: 'CryptographicallyVerified', signedBy: signer, verificationMethod: signer + '#key' } });
    store.heads.set(graph, { forked: false, head: { descriptorUrl: url, cid: evidenceCid } });
    return { url, digest: content.digest, document };
  }
  const request = (sourceCid = cid, extra: Record<string, Json> = {}) => {
    const jobId = nativeAuditJobId(id, sourceCid, 'partition-audit');
    const document = { schema: 'interego.hosted-ownership-audit-request/v1', responsibilityGraphIri: id + ':state',
      workload: NATIVE_AUDIT_WORKLOAD, jobId, duty: 'partition-audit', dutySince: time,
      source: { cid: sourceCid, descriptorUrl: 'https://pod.example/simulation/context-graphs/research.ttl',
        graphIri: 'urn:fixture:research', contentSha256: '1'.repeat(64) },
      audit: { root: [0, 0, 3, 1], expectedNodes: 1391, expectedCutIdeals: 23527 }, ...extra };
    return { ...proof('request', document), jobId, sourceCid };
  };
  async function prepare(local: string, actor: string, payload: Record<string, Json> = {}) {
    const resolved = await store.resolve(actor), actionIri = id + ':' + local;
    if (!Object.hasOwn(payload, 'authority')) {
      const auth = nativeActionAuthorization(id, local, actor, resolved.state.data.authorizationDigest as string | null, payload,
        { observedHead: resolved.stateHead.cid, stateVersion: resolved.state.version });
      payload = { ...payload, authority: proof('authority', parseSignedJsonDocument(auth.graphContent).document, actor).url };
    }
    const evidence = await resolveApplicationActionEvidence(resolved, { actionIri, payload }, store.reads);
    const input: PrepareActionInput = { actionIri, actor, now: time, expectedHead: resolved.stateHead.cid, payload, evidence };
    return { resolved, input };
  }
  async function step(local: string, actor: string, payload: Record<string, Json> = {}) {
    const { resolved, input } = await prepare(local, actor, payload);
    store.record(resolved, input);
    const after = await store.resolve(actor);
    expect(after.replay.complete).toBe(true);
    return after;
  }
  async function enqueue(r = request()) {
    if ((await store.resolve(owner)).state.data.assignment === 'pending') await step('accept', owner);
    await step('enqueue', owner, { proof: r.url, jobId: r.jobId, sourceCid: r.sourceCid, duty: 'partition-audit' });
    return r;
  }
  async function claim(r: ReturnType<typeof request>, token = 'urn:claim:first', actor = owner) {
    await step('claim', actor, { proof: r.url, jobId: r.jobId, claimToken: token });
    return token;
  }
  function result(r: ReturnType<typeof request>, token: string, actor = owner, extra: Record<string, Json> = {}) {
    return proof('result', { schema: 'interego.hosted-ownership-audit-result/v1', responsibilityGraphIri: id + ':state',
      jobId: r.jobId, claimToken: token, requestDigest: r.digest, sourceCid: r.sourceCid, duty: 'partition-audit', workload: NATIVE_AUDIT_WORKLOAD,
      dutySince: time, executedBy: actor, evidenceClass: 'same-owner-hosted-computation', independentSignedOutcomeCycles: 0, crossAgentAcceptance: false,
      measurement: { schema: 'interego-poset-partition-audit/v1', n: 7, d: 5, candidateRelations: 16384,
        root: [0, 0, 3, 1], nodes: 1391, cutIdeals: 23527, checks: { nodes: { expected: 1391, actual: 1391, passed: true } }, passed: true }, ...extra }, actor);
  }
  return { store, proof, request, prepare, step, enqueue, claim, result };
}

describe('native hosted ownership queue on the existing signed-domain runtime', () => {
  it('supplies flat Turtle to a publisher that adds the named-graph container', () => {
    const docs = nativeOwnershipDocuments(charter);
    const auth = nativeActionAuthorization(id, 'accept', owner, null, {});
    for (const document of [docs.contract, docs.definition, docs.genesis, auth]) {
      const wrapped = wrapAsTriG('@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .\n<urn:fixture:descriptor> rdf:type <urn:fixture:Descriptor> .',
        document.turtleContent, 'urn:fixture:publication');
      expect(() => new Parser({ format: 'application/trig' }).parse(wrapped)).not.toThrow();
      expect(parseSignedJsonDocument(wrapped).computedDigest).toBe(document.digest);
    }
  });

  it('bootstraps exact native documents and rejects unapproved nominees', () => {
    const docs = nativeOwnershipDocuments(charter);
    expect(parseSignedJsonDocument(docs.contract.graphContent).document.runtimeIri).toBe('urn:interego:runtime:signed-domain:v1');
    expect(parseSignedJsonDocument(docs.genesis.graphContent).document).toMatchObject({ applicationId: id, version: 0, data: { assignment: 'pending', delegate: owner, acceptedAt: null } });
    const ref = { descriptorUrl: 'https://pod.example/d.ttl', cid: 'fixture-cid', documentDigest: 'a'.repeat(64) };
    const catalog = parseSignedJsonDocument(docs.catalog({ contract: ref, definition: ref, genesis: ref }).graphContent);
    expect(catalog.digestVerified).toBe(true);
    expect(catalog.document.applications).toHaveLength(1);
    expect(() => nativeOwnershipQueue({ ...charter, delegates: ['https://example/agent'] })).toThrow(/charter/);
  });

  it('queues once for event and schedule, claims, finishes, and cold-replays the retained self-attested result', async () => {
    const f = setup(), r = await f.enqueue();
    await expect(f.step('enqueue', owner, { proof: r.url, jobId: r.jobId, sourceCid: r.sourceCid, duty: 'partition-audit' })).rejects.toThrow(/guard/);
    const changedId = f.request(cid, { jobId: 'urn:job:changed-id' });
    await expect(f.step('enqueue', owner, { proof: changedId.url, jobId: 'urn:job:changed-id', sourceCid: cid, duty: 'partition-audit' })).rejects.toThrow(/guard/);
    const token = await f.claim(r), result = f.result(r, token);
    const completed = await f.step('finish', owner, { proof: result.url, jobId: r.jobId, claimToken: token });
    expect(completed.state.data).toMatchObject({ current: null, charter: { dutySince: time }, independentSignedOutcomeCycles: 0,
      jobs: [{ status: 'receipt-retained', result: { documentDigest: result.digest } }] });
    const cold = await f.store.resolve(outsider);
    expect(cold.replay.complete).toBe(true);
    expect(cold.state).toEqual(completed.state);
    await expect(f.claim(r, 'urn:claim:duplicate')).rejects.toThrow(/guard/);
  });

  it('refuses unauthorized, unbound, stale or mismatched signed requests and extra actor inputs', async () => {
    const f = setup(), r = f.request();
    await expect(f.step('enqueue', outsider, { proof: r.url, jobId: r.jobId, sourceCid: cid, duty: 'partition-audit' })).rejects.toThrow(/guard|signer/);
    const signed = f.store.descriptors.get(r.url)!;
    f.store.descriptors.set(r.url, { ...signed, authorship: { ...signed.authorship, contentBinding: 'declared' } });
    await expect(f.enqueue(r)).rejects.toThrow(/trust|bound|verified/);
    f.store.descriptors.set(r.url, signed);
    f.request('bafkreiggggggggggggggggggggggggggggggggggggggggggggggggggg');
    await expect(f.enqueue(r)).rejects.toThrow(/current graph head/);
    const fresh = f.request();
    await expect(f.step('enqueue', owner, { proof: fresh.url, jobId: fresh.jobId, sourceCid: 'wrong', duty: 'partition-audit' })).rejects.toThrow(/guard/);
    await expect(f.step('enqueue', owner, { proof: fresh.url, jobId: fresh.jobId, sourceCid: cid, duty: 'partition-audit', actor: outsider })).rejects.toThrow(/input/);
    const forged = f.proof('request', fresh.document, outsider);
    await expect(f.step('enqueue', owner, { proof: forged.url, jobId: fresh.jobId, sourceCid: cid, duty: 'partition-audit' })).rejects.toThrow(/signer/);
  });

  it('owner recovery fences the exact prior claim and cannot reuse any retired token', async () => {
    const f = setup(), r = await f.enqueue(), old = await f.claim(r);
    await expect(f.step('recover', bob, { priorToken: old })).rejects.toThrow(/guard/);
    await expect(f.step('recover', owner, { priorToken: 'urn:claim:other' })).rejects.toThrow(/guard/);
    await f.step('recover', owner, { priorToken: old });
    await expect(f.claim(r, old)).rejects.toThrow(/guard/);
    const token = await f.claim(r, 'urn:claim:second');
    const stale = f.result(r, old);
    await expect(f.step('finish', owner, { proof: stale.url, jobId: r.jobId, claimToken: old })).rejects.toThrow(/guard/);
    const result = f.result(r, token);
    await f.step('finish', owner, { proof: result.url, jobId: r.jobId, claimToken: token });
    expect((await f.store.resolve(owner)).state.data.claims).toHaveLength(2);
  });

  it('replacement and revocation preserve queued work and original duty age, rejecting old completion', async () => {
    const f = setup(), r = await f.enqueue(), token = await f.claim(r);
    await expect(f.step('replace', owner, { delegate: outsider })).rejects.toThrow(/option|allowed/);
    const replaced = await f.step('replace', owner, { delegate: bob });
    expect(replaced.state.data).toMatchObject({ assignment: 'pending', delegate: bob, current: null, charter: { dutySince: time }, jobs: [{ status: 'queued' }] });
    await expect(f.step('accept', owner)).rejects.toThrow(/guard/);
    await f.step('accept', bob);
    const stale = f.result(r, token);
    await expect(f.step('finish', owner, { proof: stale.url, jobId: r.jobId, claimToken: token })).rejects.toThrow(/guard/);
    const newToken = await f.claim(r, 'urn:claim:bob', bob);
    await f.step('revoke', owner);
    const result = f.result(r, newToken, bob);
    await expect(f.step('finish', bob, { proof: result.url, jobId: r.jobId, claimToken: newToken })).rejects.toThrow(/guard/);
    expect((await f.store.resolve(owner)).state.data.charter).toMatchObject({ dutySince: time });
  });

  it('binds result facts to exact request and refuses independent-evidence inflation or a missing measurement', async () => {
    const f = setup(), r = await f.enqueue(), token = await f.claim(r);
    const invalid: Record<string, Json>[] = [{ requestDigest: 'wrong' }, { independentSignedOutcomeCycles: 1 }, { crossAgentAcceptance: true }, { measurement: null }];
    for (const extra of invalid) {
      const result = f.result(r, token, owner, extra);
      await expect(f.step('finish', owner, { proof: result.url, jobId: r.jobId, claimToken: token })).rejects.toThrow(/guard/);
    }
  });

  it('requires a real actor-bound authorization proof and rejects replay or payload substitution', async () => {
    const f = setup();
    const first = await f.prepare('accept', owner);
    const firstAuthUrl = String(first.input.payload!.authority);
    const firstAuthDoc = parseSignedJsonDocument(f.store.descriptors.get(firstAuthUrl)!.content!).document;
    f.store.record(first.resolved, first.input);
    await f.step('replace', owner, { delegate: owner });
    const replayed = f.proof('authority', firstAuthDoc, owner);
    await expect(f.step('accept', owner, { authority: replayed.url })).rejects.toThrow(/guard/);
    const live = await f.store.resolve(owner);
    const stolenActor = f.proof('authority', { schema: 'interego.hosted-ownership-action-authorization/v1', applicationId: id,
      actionIri: id + ':accept', actor: owner, priorAuthorizationDigest: live.state.data.authorizationDigest ?? null, payload: {} }, bob);
    await expect(f.step('accept', owner, { authority: stolenActor.url })).rejects.toThrow(/guard/);
    const genuine = await f.prepare('replace', owner, { delegate: owner });
    await expect(f.step('replace', owner, { delegate: bob, authority: String(genuine.input.payload!.authority) })).rejects.toThrow(/guard/);
  });

  it('retains an explicitly failed measurement without describing the audit as independently passed', async () => {
    const f = setup(), r = await f.enqueue(), token = await f.claim(r);
    const failed = f.result(r, token, owner, { measurement: { schema: 'interego-poset-partition-audit/v1', n: 7, d: 5,
      candidateRelations: 16384, root: [0, 0, 3, 1], nodes: 1392,
      checks: { nodes: { expected: 1391, actual: 1392, passed: false } }, passed: false } });
    const state = await f.step('finish', owner, { proof: failed.url, jobId: r.jobId, claimToken: token });
    expect(state.state.data.jobs).toMatchObject([{ status: 'receipt-retained', result: { document: { measurement: { passed: false } } } }]);
    expect(state.state.data.independentSignedOutcomeCycles).toBe(0);
  });

  it('existing generic hosted invocation loses the result CAS when revocation wins during publish', async () => {
    const f = setup(), r = await f.enqueue(), token = await f.claim(r), result = f.result(r, token);
    const resolved = await f.store.resolve(owner);
    const registry = new ResourceCompositions([application]);
    let injectRevocation = true;
    const context: ResourceWriteContext = {
      reads: { ...f.store.reads, discover: f.store.reads.discoverCatalogs }, principal: owner,
      identityUrl: 'https://identity.example', now: time,
      async publish(request) {
        if (injectRevocation) { injectRevocation = false; await f.step('revoke', owner); }
        const latest = await f.store.resolve(owner);
        if (latest.stateHead.cid !== request.expectedHead) return { error: 'precondition_failed', published: false, committed: false };
        const document = parseSignedJsonDocument(request.graphContent).document as unknown as ApplicationState;
        throw Error('Unexpected publication after revocation: ' + document.version);
      },
    };
    const view = await registry.render(resolved.catalogDescriptor.url, context, resolved.catalogDescriptor);
    const control = view!.controls.find(c => c.action === id + ':finish' && String(c.label).startsWith('Submit:'))!;
    expect(control).toBeTruthy();
    const authorized = await f.prepare('finish', owner, { proof: result.url, jobId: r.jobId, claimToken: token });
    const response = await registry.invoke(String(control.descriptorUrl), String(control.action), authorized.input.payload, context);
    expect(response).toMatchObject({ committed: false });
    const after = await f.store.resolve(owner);
    expect(after.state.data).toMatchObject({ assignment: 'revoked', current: null, jobs: [{ status: 'queued', result: null }] });
    const prepared = await f.prepare('finish', owner, { proof: result.url, jobId: r.jobId, claimToken: token });
    expect(() => prepareApplicationAction(prepared.resolved, prepared.input)).toThrow(/guard/);
  });
});
