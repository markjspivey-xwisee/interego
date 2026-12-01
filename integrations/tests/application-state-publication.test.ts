/** Real publisher wrapping/encryption and the installed application interpreter.
 * Only the CSS transport and descriptor signature-verifier verdicts are doubles.
 * These local tests neither authenticate a hosted caller nor publish remotely.
 */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Parser } from 'n3';
import { ContextDescriptor, computeCid, deriveEncryptionKeyPair, type IRI } from '@interego/core';
import type { FetchFn } from '@interego/solid';
import { publish, fetchGraphContent, wrapAsTriG } from '../../packages/solid/src/client.js';
import { fixtureStore } from '../../examples/application-simulation/fixture-store.js';
import { nativeOwnershipQueue, nativeActionAuthorization } from '../operational-ownership/native-queue.js';
import { parseSignedJsonDocument, signedJsonGraph, type Json } from '../application-runtime/application-lab-runtime.js';
import application from '../application-runtime/resource-composition.js';
import { ResourceCompositions, type ResourceWriteContext } from '../../deploy/mcp-relay/resource-compositions.js';

function memoryPod() {
  const resources = new Map<string, { body: string; type: string }>();
  const fetch: FetchFn = async (url, init = {}) => {
    if (init.method === 'PUT') {
      resources.set(url, { body: init.body ?? '', type: init.headers?.['Content-Type'] ?? 'text/turtle' });
      return { ok: true, status: 201, statusText: 'Created', headers: { get: () => null }, text: async () => '', json: async () => ({}) };
    }
    const resource = resources.get(url);
    return { ok: !!resource, status: resource ? 200 : 404, statusText: resource ? 'OK' : 'Not Found',
      headers: { get: h => h.toLowerCase() === 'content-type' ? resource?.type ?? null : null },
      text: async () => resource?.body ?? '', json: async () => JSON.parse(resource?.body ?? '{}') as unknown };
  };
  return { resources, fetch };
}

describe('application state publication through the real substrate writer', () => {
  it('keeps the standalone representation stable and gives wrapping publishers flat Turtle with the same JSON digest', () => {
    const signed = signedJsonGraph('urn:test:state', 'application-state', { a: 1 });
    // This is the pre-fix standalone wire representation, deliberately retained.
    expect(signed.graphContent).toBe([
      '@prefix ia: <urn:interego:application:> .', '', '<urn:test:state> {',
      '  <urn:test:state> a ia:SignedJsonDocument ;',
      '    ia:format "canonical-json/v1" ;', '    ia:documentType "application-state" ;',
      `    ia:sha256 "${signed.digest}" ;`, '    ia:jsonBase64 "eyJhIjoxfQ==" .', '}', '',
    ].join('\n'));
    expect(() => new Parser({ format: 'text/turtle' }).parse(signed.turtleContent)).not.toThrow();
    expect(() => new Parser({ format: 'application/trig' }).parse(signed.graphContent)).not.toThrow();
    expect(parseSignedJsonDocument(signed.turtleContent)).toMatchObject({ digestVerified: true, declaredDigest: signed.digest, document: { a: 1 } });
    expect(parseSignedJsonDocument(signed.graphContent)).toMatchObject({ digestVerified: true, declaredDigest: signed.digest, graphIri: 'urn:test:state' });
  });

  it('reproduces nested-graph failure with the old writer input and stores valid RDF with flat input through publish/fetchGraphContent', async () => {
    const pod = memoryPod(), graph = 'urn:test:publication-state';
    const signed = signedJsonGraph(graph, 'application-state', { text: 'Braces { and }\n@prefix inside JSON is data.', version: 1 });
    const descriptor = (suffix: string) => ContextDescriptor.create(('urn:iep:test:publication-' + suffix) as IRI).describes(graph as IRI)
      .temporal({ validFrom: '2026-11-30T15:00:00.000Z' }).build();
    const old = await publish(descriptor('old'), signed.graphContent, 'https://pod.example/publication/', { fetch: pod.fetch });
    const nested = await fetchGraphContent(old.graphUrl, { fetch: pod.fetch });
    expect(() => new Parser({ format: 'application/trig' }).parse(nested.content!)).toThrow();
    const current = await publish(descriptor('flat'), signed.turtleContent, 'https://pod.example/publication/', { fetch: pod.fetch });
    const served = await fetchGraphContent(current.graphUrl, { fetch: pod.fetch });
    const quads = new Parser({ format: 'application/trig' }).parse(served.content!);
    expect(quads.filter(q => q.graph.value === graph)).toHaveLength(5);
    expect(parseSignedJsonDocument(served.content!)).toMatchObject({ graphIri: graph, declaredDigest: signed.digest,
      digestVerified: true, document: { text: 'Braces { and }\n@prefix inside JSON is data.', version: 1 } });
  });

  it.each(['standalone', 'legacy-nested'] as const)('cold-replays %s native history without rewriting it and publishes valid encrypted successors', async mode => {
    const owner = 'did:example:publication-owner', id = 'urn:test:native-publication', now = '2026-11-30T15:00:00.000Z';
    const store = fixtureStore(nativeOwnershipQueue({ id, owner, delegates: [owner], dutySince: now }));
    const fixture = await store.resolve(owner), pod = memoryPod();
    const genesis = store.descriptors.get(fixture.stateHead.descriptorUrl)!;
    if (mode === 'legacy-nested') {
      // Construct the legacy fixture BEFORE the new writer is invoked. This is
      // the actual old publisher's wrap, not a permissive production reader.
      store.descriptors.set(genesis.url, { ...genesis, content: wrapAsTriG(
        '@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .\n<urn:fixture:legacy> rdf:type <urn:fixture:Descriptor> .',
        genesis.content!, store.graphs.state) });
    }
    const initial = await store.resolve(owner);
    const historicalGenesis = store.descriptors.get(initial.stateHead.descriptorUrl)!.content!;
    const genesisDigest = parseSignedJsonDocument(historicalGenesis).declaredDigest;
    expect(parseSignedJsonDocument(historicalGenesis)).toMatchObject({ digestVerified: true, declaredDigest: parseSignedJsonDocument(genesis.content!).declaredDigest });
    if (mode === 'legacy-nested') expect(() => new Parser({ format: 'application/trig' }).parse(historicalGenesis)).toThrow();
    else expect(() => new Parser({ format: 'application/trig' }).parse(historicalGenesis)).not.toThrow();
    const encryption = deriveEncryptionKeyPair(randomBytes(32).toString('hex'));
    let serial = 0, writes = 0;
    let legacyTransitionsRemaining = mode === 'legacy-nested' ? 1 : 0;
    const registry = new ResourceCompositions([application]);
    const context: ResourceWriteContext = {
      reads: { ...store.reads, discover: store.reads.discoverCatalogs }, principal: owner,
      identityUrl: 'https://identity.example', now,
      async publish(request) {
        const prior = await store.resolve(owner);
        expect(request.expectedHead).toBe(prior.stateHead.cid);
        expect(request.graphIri).toBe(store.graphs.state);
        // This assertion targets the real integration seam, not another serializer.
        expect(() => new Parser({ format: 'text/turtle' }).parse(request.graphContent)).not.toThrow();
        const descriptor = ContextDescriptor.create(('urn:iep:test:transition-' + (++serial)) as IRI)
          .describes(request.graphIri as IRI).supersedes(prior.stateHead.descriptorUrl as IRI)
          .temporal({ validFrom: now }).build();
        // In the legacy case the first transition is a retained historical
        // receipt produced by the old standalone-input publisher path. Later
        // transitions use the corrected writer; history must still replay.
        const legacyEncoding = legacyTransitionsRemaining-- > 0;
        const publisherInput = legacyEncoding ? signedJsonGraph(request.graphIri, 'application-state',
          parseSignedJsonDocument(request.graphContent).document).graphContent : request.graphContent;
        const published = await publish(descriptor, publisherInput, prior.podUrl, { fetch: pod.fetch,
          visibility: 'private', encrypt: { recipients: [encryption.publicKey], senderKeyPair: encryption } });
        const served = await fetchGraphContent(published.graphUrl, { fetch: pod.fetch, recipientKeyPair: encryption });
        expect(served.encrypted).toBe(true);
        expect(pod.resources.get(published.graphUrl)!.body).not.toContain('ia:jsonBase64');
        if (legacyEncoding) expect(() => new Parser({ format: 'application/trig' }).parse(served.content!)).toThrow();
        else {
          const quads = new Parser({ format: 'application/trig' }).parse(served.content!);
          expect(quads.filter(q => q.graph.value === request.graphIri)).toHaveLength(5);
        }
        const envelope = parseSignedJsonDocument(served.content!);
        expect(envelope.digestVerified).toBe(true);
        expect(envelope.graphIri).toBe(request.graphIri);
        const turtle = pod.resources.get(published.descriptorUrl)!.body, cid = computeCid(turtle);
        store.descriptors.set(published.descriptorUrl, { url: published.descriptorUrl, cid, turtle, content: served.content!,
          authorship: { authorshipVerified: true, contentBinding: 'bound', descriptorBinding: { bound: true, basis: 'fixture-verifier' },
            effectiveTrustLevel: 'CryptographicallyVerified', signedBy: owner, verificationMethod: owner + '#key' } });
        store.heads.set(store.graphs.state, { forked: false, head: { descriptorUrl: published.descriptorUrl, cid } });
        store.history.push({ descriptorUrl: published.descriptorUrl, cid, supersedes: [prior.stateHead.descriptorUrl] });
        writes++;
        return { published: true, descriptorUrl: published.descriptorUrl };
      },
    };
    async function invoke(local: 'accept' | 'revoke') {
      const before = await store.resolve(owner);
      const authorization = nativeActionAuthorization(id, local, owner, before.state.data.authorizationDigest as string | null, {});
      const authUrl = before.podUrl + 'context-graphs/action-authority-' + (++serial) + '.ttl';
      const authCid = 'fixture-authority-' + authorization.digest;
      store.descriptors.set(authUrl, { url: authUrl, cid: authCid, content: authorization.graphContent,
        authorship: { authorshipVerified: true, contentBinding: 'bound', descriptorBinding: { bound: true, basis: 'fixture-verifier' },
          effectiveTrustLevel: 'CryptographicallyVerified', signedBy: owner, verificationMethod: owner + '#key' } });
      store.heads.set(id + ':authority', { forked: false, head: { descriptorUrl: authUrl, cid: authCid } });
      const view = await registry.render(before.catalogDescriptor.url, context, before.catalogDescriptor);
      const control = view!.controls.find(c => c.action === id + ':' + local && String(c.label).startsWith('Submit:'))!;
      expect(control).toBeTruthy();
      return registry.invoke(String(control.descriptorUrl), String(control.action), { authority: authUrl }, context);
    }
    expect(await invoke('accept')).toMatchObject({ status: 'committed', committed: true });
    const accepted = await store.resolve(owner);
    const historicalReceipt = store.descriptors.get(accepted.stateHead.descriptorUrl)!;
    const retainedReceipt = { cid: historicalReceipt.cid, content: historicalReceipt.content };
    if (mode === 'legacy-nested') {
      expect(() => new Parser({ format: 'application/trig' }).parse(historicalReceipt.content!)).toThrow();
      expect(parseSignedJsonDocument(historicalReceipt.content!).digestVerified).toBe(true);
    }
    expect(await invoke('revoke')).toMatchObject({ status: 'committed', committed: true });
    const cold = await store.resolve(owner);
    expect(cold.state.data.assignment).toBe('revoked');
    expect(cold.state.version).toBe(2);
    expect(cold.replay).toMatchObject({ complete: true, transitions: 2, chainLength: 3 });
    expect(writes).toBe(2);
    expect(store.descriptors.get(initial.stateHead.descriptorUrl)!.content).toBe(historicalGenesis);
    expect(parseSignedJsonDocument(historicalGenesis).declaredDigest).toBe(genesisDigest);
    expect(store.descriptors.get(accepted.stateHead.descriptorUrl)).toMatchObject(retainedReceipt);
    expect(() => new Parser({ format: 'application/trig' }).parse(cold.stateDescriptor.content!)).not.toThrow();
  });
});
