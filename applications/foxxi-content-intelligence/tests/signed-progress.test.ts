import { test, expect } from 'vitest';
import { signedProgressInput } from '../src/signed-progress.js';
import type { VerifyPrivateCaller } from '../src/private-performance-auth.js';
const purpose = 'foxxi.scorm.own-progress';
const payload = { purpose, course_id: 'fixture-cobalt', section_id: 'launch-check' };
const approved = (did: string, p = payload): VerifyPrivateCaller => async () => ({ ok: true, callerDid: did, payload: p });
test.each(['did:ethr:guest', 'did:ethr:wallet', 'did:web:own-pod-agent'])('uses only verified own principal %s', async did => {
  expect(await signedProgressInput({ course_id: 'unsigned' }, approved(did))).toEqual({
    ok: true, did, courseId: 'fixture-cobalt', sectionId: 'launch-check',
  });
});
test('unsigned and insufficiently scoped proof is denied', async () => {
  for (const status of [401, 403]) {
    const result = await signedProgressInput({}, async () => ({ ok: false, status, error: 'denied' }));
    expect(result).toEqual({ ok: false, status, error: 'denied' });
  }
});
test('declines other subjects, learner kind steering, assigned-catalog upgrades and other-purpose proofs', async () => {
  for (const key of ['learner_did', 'subject_did', 'learner_pod_url', 'learner_kind', 'catalog_kind']) {
    expect(await signedProgressInput({}, approved('did:ethr:self', { ...payload, [key]: 'other' }))).toMatchObject({ ok: false, status: 403 });
  }
  expect(await signedProgressInput({}, approved('did:ethr:self', { ...payload, purpose: 'other' }))).toMatchObject({ ok: false, status: 400 });
});

import { makePrivatePerformanceVerifier } from '../src/private-performance-auth.js';
test('the existing own-pod verifier admits matching wallet and scoped agent, not unscoped agent or other pod', async () => {
  const wallet = 'did:ethr:0x1111111111111111111111111111111111111111';
  const agent = 'did:web:own-pod-agent';
  const pod = 'https://fixture.invalid/own/';
  const check = (did: string, scope: string[], signed: Record<string, unknown> = payload) =>
    makePrivatePerformanceVerifier({
      recover: () => ({ ok: true, agentId: did, signer: wallet.slice(9) }),
      verify: async () => ({ ok: true, callerDid: did, payload: signed }),
      ownPod: () => pod,
      canonicalPod: value => value,
      samePod: (a, b) => a === b,
      credential: async () => ({ pod, scope }),
    });
  expect(await signedProgressInput({}, check(wallet, []))).toMatchObject({ ok: true, did: wallet });
  expect(await signedProgressInput({}, check(agent, ['discover']))).toMatchObject({ ok: true, did: agent });
  expect(await signedProgressInput({}, check(agent, []))).toMatchObject({ ok: false, status: 403 });
  expect(await signedProgressInput({}, check(wallet, [], { ...payload, subject_pod_url: 'https://fixture.invalid/other/' }))).toMatchObject({ ok: false, status: 403 });
});
