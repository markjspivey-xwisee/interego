import { describe, it, expect } from 'vitest';
import { prepareApplicationAction, resolveApplicationActionEvidence, signedJsonGraph,
  type Json, type PrepareActionInput } from '../integrations/application-runtime/application-lab-runtime.js';
import { fixtureStore } from '../examples/application-simulation/fixture-store.js';
import { durableOwnership, ownershipView, type OwnershipCharter } from '../examples/application-simulation/durable-ownership.js';

const charter: OwnershipCharter = {
  id: 'urn:example:ownership:service', area: 'service reliability',
  owner: 'did:example:owner', deploymentVerifier: 'did:example:ci',
  measurementVerifier: 'did:example:monitor', deliveryVerifier: 'did:example:inbox',
  metric: 'error-count', protocol: 'same-traffic-24h-v1',
  direction: 'lower', minimumImprovement: 5, phaseSlaHours: 24,
};
const alice = 'did:example:alice', bob = 'did:example:bob';
const time = '2026-11-29T18:00:00.000Z', later = '2026-12-01T18:00:00.000Z';

function setup() {
  const store = fixtureStore(durableOwnership(charter));
  let serial = 0;
  let clock = time;
  // Explicit fixture-only signature-verification/CID doubles. The exact graph
  // bytes and JSON document digests are computed by the real runtime.
  function proof(kind: 'shipment' | 'measurement' | 'delivery', data: Record<string, Json>, signer?: string) {
    const graph = charter.id + ':evidence:' + kind;
    const signed = signedJsonGraph(graph, 'ownership-' + kind, { area: charter.area, ...data });
    const url = 'https://pod.example/simulation/context-graphs/proof-' + (++serial) + '.ttl';
    const cid = 'fixture-evidence-' + signed.digest;
    const did = signer ?? ({ shipment: charter.deploymentVerifier,
      measurement: charter.measurementVerifier, delivery: charter.deliveryVerifier }[kind]);
    store.descriptors.set(url, { url, cid, content: signed.graphContent, authorship: {
      authorshipVerified: true, contentBinding: 'bound', descriptorBinding: { bound: true, basis: 'fixture' },
      effectiveTrustLevel: 'CryptographicallyVerified', signedBy: did, verificationMethod: did + '#key',
    } });
    store.heads.set(graph, { forked: false, head: { descriptorUrl: url, cid } });
    return { url, digest: signed.digest };
  }
  async function prepare(local: string, actor: string, payload: Record<string, Json> = {}, now = clock) {
    const resolved = await store.resolve(actor);
    const actionIri = charter.id + ':' + local;
    const evidence = await resolveApplicationActionEvidence(resolved, { actionIri, payload }, store.reads);
    const input: PrepareActionInput = { actionIri, actor, now, expectedHead: resolved.stateHead.cid, payload, evidence };
    return { resolved, input };
  }
  async function step(local: string, actor: string, payload: Record<string, Json> = {}, now = clock) {
    const { resolved, input } = await prepare(local, actor, payload, now);
    const successor = store.record(resolved, input);
    clock = now;
    const after = await store.resolve(actor);
    expect(after.replay.complete).toBe(true);
    expect(after.state).toEqual(successor);
    return after;
  }
  async function enroll() {
    await step('nominate', charter.owner, { delegate: alice });
    await step('accept', alice);
    const p = proof('measurement', { kind: 'baseline', metric: charter.metric, protocol: charter.protocol,
      windowId: 'baseline', value: 100 });
    return step('establish-baseline', alice, { proof: p.url, windowId: 'baseline', value: 100 });
  }
  async function shipment(changeId: string, actor: string) {
    await step('plan', actor, { changeId, intent: 'Improve reliability' });
    const p = proof('shipment', { changeId, status: 'shipped', artifactDigest: changeId + ':digest' });
    return step('record-shipment', actor, { proof: p.url, artifactDigest: changeId + ':digest' });
  }
  async function observation(changeId: string, actor: string, windowId: string, value: number) {
    const p = proof('measurement', { changeId, kind: 'post-change', metric: charter.metric,
      protocol: charter.protocol, artifactDigest: changeId + ':digest', windowId, value });
    await step('record-observation', actor, { proof: p.url, windowId, value });
    return p;
  }
  async function report(changeId: string, actor: string, measurementDigest: string) {
    const p = proof('delivery', { changeId, status: 'delivered', recipient: charter.owner, measurementDigest });
    return step('record-report', actor, { proof: p.url });
  }
  return { store, proof, step, prepare, enroll, shipment, observation, report };
}

describe('durable delegate ownership over the existing Application Lab', () => {
  it('binds ownership, rejects the old delegate, preserves work and deadlines, then measures two completed cycles', async () => {
    const f = setup();
    await expect(f.step('nominate', alice, { delegate: alice })).rejects.toThrow(/guard/i);
    await expect(f.step('nominate', charter.owner, { delegate: charter.measurementVerifier })).rejects.toThrow(/guard/i);
    await f.enroll();
    const change1 = 'urn:change:one', change2 = 'urn:change:two';
    const before = await f.shipment(change1, alice);
    const handed = await f.step('replace', charter.owner, { delegate: bob }, later);
    expect(handed.state.data.current).toEqual(before.state.data.current);
    expect(handed.state.data.phaseSince).toBe(before.state.data.phaseSince);
    expect(ownershipView(handed, later)).toMatchObject({ assignment: 'pending', nextDuty: 'accept', overdue: true });
    await expect(f.step('accept', alice)).rejects.toThrow(/guard/i);
    const accepted = await f.step('accept', bob, {}, later);
    expect(ownershipView(accepted, later)).toMatchObject({ delegate: bob, nextDuty: 'record-observation', overdue: true });

    const p = f.proof('measurement', { changeId: change1, kind: 'post-change', metric: charter.metric,
      protocol: charter.protocol, artifactDigest: change1 + ':digest', windowId: 'one', value: 90 });
    await expect(f.step('record-observation', alice, { proof: p.url, windowId: 'one', value: 90 })).rejects.toThrow(/guard/i);
    await f.step('record-observation', bob, { proof: p.url, windowId: 'one', value: 90 }, later);
    const unreported = await f.store.resolve(bob);
    expect(ownershipView(unreported, later)).toMatchObject({ nextDuty: 'record-report', completedCycles: 0, impact: null });
    const first = await f.report(change1, bob, p.digest);
    expect(ownershipView(first, later)).toMatchObject({ completedCycles: 1, impact: 10,
      results: [{ changeId: change1, incremental: 10, cumulative: 10, result: 'improved' }] });
    await expect(f.step('plan', bob, { changeId: change1, intent: 'duplicate' })).rejects.toThrow(/guard/i);

    await f.shipment(change2, bob);
    const q = await f.observation(change2, bob, 'two', 95);
    const second = await f.report(change2, bob, q.digest);
    expect(ownershipView(second, later)).toMatchObject({ completedCycles: 2, impact: 5,
      results: [{ changeId: change1, incremental: 10, cumulative: 10, result: 'improved' },
        { changeId: change2, incremental: -5, cumulative: 5, result: 'regressed' }] });
    // New resolver invocation reconstructs the same responsibility from all historical links.
    const cold = await f.store.resolve('did:example:auditor');
    expect(cold.replay.complete).toBe(true);
    expect(ownershipView(cold, later)).toEqual(ownershipView(second, later));
  });

  it('refuses forged, stale, mismatched or self-authored evidence, stale heads and revoked delegates', async () => {
    const f = setup();
    await f.enroll();
    const changeId = 'urn:change:test';
    await f.step('plan', alice, { changeId, intent: 'Test receipts' });
    const shipment = { changeId, status: 'shipped', artifactDigest: 'sha256:one' };
    const self = f.proof('shipment', shipment, alice);
    await expect(f.step('record-shipment', alice, { proof: self.url, artifactDigest: 'sha256:one' })).rejects.toThrow(/signer/i);
    const honest = f.proof('shipment', shipment);
    await expect(f.step('record-shipment', alice, { proof: honest.url, artifactDigest: 'sha256:wrong' })).rejects.toThrow(/guard/i);
    const fresh = f.proof('shipment', shipment);
    await expect(f.step('record-shipment', alice, { proof: honest.url, artifactDigest: 'sha256:one' })).rejects.toThrow(/current graph head/i);
    const { resolved, input } = await f.prepare('record-shipment', alice, { proof: fresh.url, artifactDigest: 'sha256:one' });
    expect(() => prepareApplicationAction(resolved, { ...input, expectedHead: 'stale' })).toThrow(/stale/i);
    expect(() => prepareApplicationAction(resolved, { ...input, evidence: input.evidence!.map(e => ({ ...e })) })).toThrow(/not produced by the verifier/i);
    await f.step('record-shipment', alice, { proof: fresh.url, artifactDigest: 'sha256:one' });
    const wrong = f.proof('measurement', { kind: 'post-change', changeId, metric: charter.metric,
      protocol: charter.protocol, artifactDigest: 'sha256:wrong', windowId: 'test', value: 80 });
    await expect(f.step('record-observation', alice, { proof: wrong.url, windowId: 'test', value: 80 })).rejects.toThrow(/guard/i);
    const good = f.proof('measurement', { kind: 'post-change', changeId, metric: charter.metric,
      protocol: charter.protocol, artifactDigest: 'sha256:one', windowId: 'test', value: 80 });
    await expect(f.step('record-observation', alice, { proof: good.url, windowId: 'test', value: 1 })).rejects.toThrow(/guard/i);
    await f.step('revoke', charter.owner);
    await expect(f.step('record-observation', alice, { proof: good.url, windowId: 'test', value: 80 })).rejects.toThrow(/guard/i);
    expect(ownershipView(await f.store.resolve(), later)).toMatchObject({ assignment: 'revoked', completedCycles: 0, impact: null });
  });

  it('requires independent verifiers and a valid measurement policy', () => {
    expect(() => durableOwnership({ ...charter, measurementVerifier: charter.owner })).toThrow(/distinct/i);
    expect(() => durableOwnership({ ...charter, minimumImprovement: 0 })).toThrow(/invalid/i);
    expect(() => durableOwnership({ ...charter, phaseSlaHours: Infinity })).toThrow(/invalid/i);
  });
});
