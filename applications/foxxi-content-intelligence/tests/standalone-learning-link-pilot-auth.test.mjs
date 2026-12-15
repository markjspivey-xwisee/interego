import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotAuthorAuth } from '../src/standalone-learning-link-pilot-auth.ts';

test('pilot scopes signed fields, method, nonce and tenant before route dispatch', async () => {
  const now = Date.parse('2026-12-15T02:00:00Z');
  const scope = { tenant: 'synthetic-test', owner: 'did:web:pilot.invalid' };
  const state = { links: {}, attempts: {} };
  const store = { async transact(fn) { return fn(state); } };
  const command = { operation: 'POST /agent/learning-links/create', nonce: 'synthetic_nonce_abcdefghijkl',
    timestamp: new Date(now).toISOString(), course: 'v1' };
  const request = new Request('https://pilot.invalid/agent/learning-links/create', { method: 'POST' });
  const auth = () => pilotAuthorAuth(scope, store, async body =>
    ({ ok: true, callerDid: body.did ?? scope.owner, payload: body.signed ?? command }), () => now);
  assert.equal(await auth()(request, { did: 'did:web:other.invalid' }), null);
  assert.equal(await auth()(request, { signed: { ...command, operation: 'POST /agent/learning-links/revoke' } }), null);
  assert.equal(await auth()(request, { signed: { ...command, timestamp: '2026-12-14T02:00:00Z' } }), null);
  assert.deepEqual(await auth()(request, { course: 'forged', tenant: 'foreign' }), { scope, verified: command });
  assert.equal(await auth()(request, {}), null, 'new adapter uses same durable nonce ledger');
});
