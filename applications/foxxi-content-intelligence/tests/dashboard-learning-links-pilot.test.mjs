import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getAddress, verifyMessage, Wallet } from 'ethers';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { LearningLinksPilot, PilotAttributionStatus } from '../dashboard-app/src/author/LearningLinksPilot.tsx';
import { pilotConfig, isPilotOwner, commandArgs, downloadPilotCsv, sendPilotCommand, validatedLink, validatedList, validatedReport, summarizePilotAttempts } from '../dashboard-app/src/author/learning-links-pilot.ts';

const wallet = new Wallet('0x' + '22'.repeat(32));
const owner = 'did:ethr:' + getAddress(wallet.address);
const origin = 'https://127.0.0.1:64444';
const env = { DEV: true, VITE_FOXXI_LOCAL_LINK_PILOT: 'true', VITE_FOXXI_LOCAL_LINK_PUBLISHER: owner, VITE_FOXXI_LOCAL_LINK_ORIGIN: origin };
const id = '92bcdee2-4727-490d-979c-93fa30e70482';
const nonce = () => 'fed7d7b0-0e48-4db9-8804-eac78a8f8aea';
const config = pilotConfig(env);

test('actual panel is hidden by default; production, external, demo, connected-key and wrong wallet denied', () => {
  assert.equal(renderToStaticMarkup(React.createElement(LearningLinksPilot, { identity: { userId: 'x', signingMode: 'extension', extensionAddress: wallet.address } })), '');
  assert.equal(pilotConfig({ ...env, DEV: false }), null);
  assert.equal(pilotConfig({ ...env, VITE_FOXXI_LOCAL_LINK_PILOT: undefined }), null);
  assert.equal(pilotConfig({ ...env, VITE_FOXXI_LOCAL_LINK_ORIGIN: 'https://foxxi.invalid:64444' }), null);
  assert.equal(config.owner, owner);
  assert.equal(isPilotOwner(config, { userId: 'demo', extensionAddress: wallet.address }), false);
  assert.equal(isPilotOwner(config, { userId: 'x', signingMode: 'extension', extensionAddress: wallet.address, connectedPrivateKey: 'must not read' }), false);
  assert.equal(isPilotOwner(config, { userId: 'x', signingMode: 'extension', extensionAddress: '0x' + '5'.repeat(40) }), false);
  assert.equal(isPilotOwner(config, { userId: 'x', signingMode: 'extension', extensionAddress: wallet.address }), true);
});

test('requests use signed exact method/path and allowlisted fields, no session grant or redirect', async () => {
  let signaturePrompts = 0;
  const signer = { address: wallet.address,
    async signMessage(message) { signaturePrompts++; return wallet.signMessage(message); },
    async session() { throw new Error('must not request reusable grant'); },
  };
  const command = { action: 'replace', course: 'v2', linkId: id, expectedVersion: 1, agent_id: 'forged', operation: 'forged', timestamp: 'forged' };
  const result = await sendPilotCommand(config, signer, command, async (url, options) => {
    assert.equal(url, origin + '/agent/learning-links/replace');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const envelope = JSON.parse(options.body);
    assert.equal(envelope._session, undefined);
    const payload = JSON.parse(envelope._signed_payload);
    assert.equal(payload.agent_id, owner);
    assert.equal(payload.operation, 'POST /agent/learning-links/replace');
    assert.equal(payload.nonce, nonce());
    assert.equal(payload.timestamp === 'forged', false);
    assert.equal(verifyMessage('sha256:' + createHash('sha256').update(envelope._signed_payload).digest('hex'), envelope._signature), wallet.address);
    return Response.json({ href: origin + '/learning-link/' + id, version: 2 });
  }, nonce);
  assert.equal(signaturePrompts, 1);
  assert.equal(validatedLink(config, result, id).version, 2);
  assert.throws(() => commandArgs({ action: 'unknown' }, nonce()), /Unknown/);
  assert.throws(() => commandArgs({ action: 'create', course: 'other-tenant' }, nonce()), /fictional/);
});

test('scope denial and UI-safe failures; report distinguishes no result from scored failure', async () => {
  let signs = 0;
  const signer = { address: wallet.address, async signMessage(message) { signs++; return wallet.signMessage(message); } };
  await assert.rejects(sendPilotCommand(config, { ...signer, address: '0x' + '5'.repeat(40) }, { action: 'report', linkId: id }), /not the configured/);
  assert.equal(signs, 0);
  for (const [status, error] of [[403, /did not authorize/], [404, /unavailable/], [429, /Too many/], [500, /temporarily unavailable/]]) {
    await assert.rejects(sendPilotCommand(config, signer, { action: 'report', linkId: id },
      async () => Response.json({ error: 'do not render request internals' }, { status }), nonce), error);
  }
  assert.throws(() => validatedLink(config, { linkId: id, href: 'https://wrong.invalid', version: 1 }), /invalid learning link/);
  assert.deepEqual(validatedReport({ attempts: [{ version: 1, outcome: null }, { version: 2, outcome: { completed: true, passed: false, score: 0 } }] }),
    [{ version: 1, outcome: null }, { version: 2, outcome: { completed: true, passed: false, score: 0 } }]);
});

test('CSV owner client signs exact export path and rejects non-CSV responses', async () => {
  const signer = { address: wallet.address, signMessage: message => wallet.signMessage(message) };
  const pdf = async () => new Response('not csv', { headers: { 'content-type': 'application/pdf' } });
  await assert.rejects(downloadPilotCsv(config, signer, id, pdf, nonce), /invalid export/);
  const file = await downloadPilotCsv(config, signer, id, async (url, options) => {
    assert.equal(url, origin + '/agent/learning-links/export');
    const signed = JSON.parse(JSON.parse(options.body)._signed_payload);
    assert.equal(signed.operation, 'POST /agent/learning-links/export');
    assert.equal(signed.linkId, id);
    return new Response('example', { headers: { 'content-type': 'text/csv; charset=utf-8' } });
  }, nonce);
  assert.equal(await file.text(), 'example');
});

test('owner list signs validated cursor only and refuses other-origin links', async () => {
  const signer = { address: wallet.address, signMessage: message => wallet.signMessage(message) };
  const data = await sendPilotCommand(config, signer, { action: 'list', after: id, tenant: 'other', owner: 'other' },
    async (url, options) => {
      assert.equal(url, origin + '/agent/learning-links/list');
      const payload = JSON.parse(JSON.parse(options.body)._signed_payload);
      assert.equal(payload.after, id);
      assert.equal(payload.tenant, undefined);
      assert.equal(payload.owner, undefined);
      return Response.json({ links: [{ linkId: id, href: origin + '/learning-link/' + id, version: 2, revoked: true }], next: null });
    }, nonce);
  assert.equal(validatedList(config, data).links[0].revoked, true);
  assert.throws(() => commandArgs({ action: 'list', after: 'forged' }, nonce()), /cursor/);
  assert.throws(() => validatedList(config, { links: [{ ...data.links[0], href: 'https://wrong.invalid' }], next: null }), /invalid learning link/);
});

test('owner report makes clear it cannot identify a learner or correlate repeat launches', () => {
  const dashboard = createRequire(new URL('../dashboard-app/package.json', import.meta.url));
  const markup = dashboard('react-dom/server').renderToStaticMarkup(dashboard('react').createElement(PilotAttributionStatus));
  assert.match(markup, /Anonymous, per launch/);
  assert.match(markup, /cannot tell if two launches came from the same person/);
  assert.match(markup, /Verified learner tracking is not available/);
  assert.doesNotMatch(markup, /<input|<form|<a\s/);
});
test('summaries preserve independent outcome flags, zero scores, and original revision', () => {
  const attempts = validatedReport({ attempts: [
    { version: 2, outcome: null },
    { version: 1, outcome: { completed: false, passed: false, score: 0 } },
    { version: 2, outcome: { completed: false, passed: true, score: 1 } },
    { version: 1, outcome: { completed: true, passed: true, score: 1 } },
    { version: 2, outcome: { completed: true, passed: false, score: 0 } }
  ] });
  assert.deepEqual(summarizePilotAttempts(attempts), [
    { version: 1, launches: 2, noResult: 0, completed: 1, passed: 1 },
    { version: 2, launches: 3, noResult: 1, completed: 1, passed: 1 }
  ]);
  assert.equal(attempts[1].outcome.score, 0);
  assert.deepEqual(summarizePilotAttempts([]), []);
});