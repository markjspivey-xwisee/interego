import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ethers } from 'ethers';
import { NativeCitation } from '../src/components/NativeCitation.js';
import { mintSessionTokenWithSigner } from '../src/auth/session-token.js';
import { nativeCitationTarget, readNativeCitation } from '../src/native-citation.js';

const origin = 'https://dashboard.invalid';
const href = origin + '/citations/course_12/rev-one/intro/p_2';
const target = origin + '/api/foxxi/citations/v1/course_12/rev-one/intro/p_2';
function response(data: BodyInit, status = 200, cache = 'private, no-store', type = 'application/json; charset=utf-8', url = target) {
  const r = new Response(data, { status, headers: { 'cache-control': cache, 'content-type': type } });
  Object.defineProperty(r, 'url', { value: url });
  return r;
}
const request = () => readNativeCitation(origin, href, 'abc', new AbortController().signal);

test('requires an exact canonical HTTPS origin and four opaque locator fields', () => {
  assert.equal(nativeCitationTarget(origin, href), target);
  for (const rejected of [href + '/', href + '?', href + '#', href + '?x=1', href + '#fragment',
    href.replace('/intro/', '/%69ntro/'), href.replace('/intro/', '/x/../intro/'), href + 'x'.repeat(129),
    href.replace('https://', 'https://user@'), href.replace('https://', 'http://'), href.replace('dashboard', 'other'),
    href.replace('rev-one/', ''), href.replace('/intro/', '/a:b/'), href.replace('/intro/', '/a//b/')]) {
    assert.equal(nativeCitationTarget(origin, rejected), null);
  }
  for (const invalid of ['', origin + '/', origin + ':443', origin + '/other', 'http://dashboard.invalid']) {
    assert.equal(nativeCitationTarget(invalid, href), null);
  }
});

test('invalid locators, malformed bearers and aborted sessions never make a request', async t => {
  const spy = t.mock.method(globalThis, 'fetch', async () => { throw Error('unexpected request'); });
  assert.equal(await readNativeCitation(origin, href + '?wrong', 'abc', new AbortController().signal), null);
  assert.equal(await readNativeCitation(origin, href, 'abc bad', new AbortController().signal), null);
  assert.equal(await readNativeCitation(origin, href, 'abc', AbortSignal.abort()), null);
  assert.equal(spy.mock.calls.length, 0);
});

test('rejects cacheable, malformed, redirected, oversized and non-excerpt responses', async t => {
  const good = JSON.stringify({ excerpt: 'one' });
  const responses = [
    response(good, 404), response(good, 206), response(good, 200, 'no-store'),
    response(good, 200, 'private'), response(good, 200, 'private, no-store, public'),
    response(good, 200, 'private, no-store', 'text/plain'),
    response(good, 200, 'private, no-store', 'application/json', target + 'x'),
    response(new Uint8Array([0xff])), response('not-json'), response('{}'),
    response(JSON.stringify({ excerpt: 'x', course: 'unwanted' })), response(JSON.stringify({ excerpt: ' ' })),
    response(JSON.stringify({ excerpt: 'x'.repeat(1601) })), response(' '.repeat(16384) + good),
  ];
  const redirected = response(good);
  Object.defineProperty(redirected, 'redirected', { value: true });
  responses.push(redirected);
  let current = responses[0];
  t.mock.method(globalThis, 'fetch', async () => current);
  for (current of responses) assert.equal(await request(), null);
  current = response(JSON.stringify({ excerpt: 'x'.repeat(1600) }));
  assert.equal((await request())?.length, 1600);
});

test('ordinary wallet token keeps its existing nonce format', async () => {
  const wallet = ethers.Wallet.createRandom();
  const ordinary = await mintSessionTokenWithSigner(wallet, 'did:ethr:' + wallet.address);
  assert.match(JSON.parse(Buffer.from(ordinary, 'base64url').toString()).nonce, /^[a-f0-9]{16}$/);
});

test('the native view signs each exact pin, clears on identity and page changes and discards late responses', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: href, pretendToBeVisual: true });
  const wallet = ethers.Wallet.createRandom();
  class Provider extends EventEmitter {
    reject = false;
    async request({ method, params }: { method: string; params?: string[] }) {
      if (this.reject) throw Error('user cancelled');
      if (method === 'eth_chainId') return '0x1';
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [wallet.address];
      if (method === 'personal_sign') return wallet.signMessage(ethers.getBytes(params![0]!));
      throw Error('unexpected wallet operation');
    }
  }
  const provider = new Provider();
  const globals = { window: dom.window, document: dom.window.document, ethereum: provider, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const k of Object.keys(globals)) {
      if (previous[k]) Object.defineProperty(globalThis, k, previous[k]);
      else Reflect.deleteProperty(globalThis, k);
    }
  });
  const excerpt = '  <img src="never"> A fictional passage\nwith a line break.';
  const payload = JSON.stringify({ excerpt });
  const calls: { url: string; init: RequestInit }[] = [];
  let release!: (r: Response) => void;
  let next: () => Promise<Response> = async () => response(payload);
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return next();
  });
  const click = async (pending = false) => {
    await act(async () => { document.querySelector('button')!.click(); });
    const busy = () => document.querySelector('button')?.textContent === 'Cancel';
    for (let i = 0; i < 200 && busy() && !(pending && release); i++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
    assert.equal(busy(), pending);
  };
  const empty = () => {
    assert.equal(document.querySelector('mark'), null);
    assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
    assert.equal(provider.listenerCount('accountsChanged'), 0);
  };
  await act(async () => root.render(React.createElement(NativeCitation, { origin })));
  assert.equal(calls.length, 0);
  provider.reject = true;
  await click();
  empty();
  assert.equal(calls.length, 0);
  provider.reject = false;
  await click();
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, target);
  assert.equal(init.method, 'GET');
  assert.equal(init.mode, 'same-origin');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.body, undefined);
  const headers = new Headers(init.headers);
  assert.deepEqual([...headers.keys()].sort(), ['accept', 'authorization']);
  const token = JSON.parse(Buffer.from(headers.get('Authorization')!.slice(7), 'base64url').toString());
  assert.equal(token.sub, 'did:ethr:' + wallet.address);
  assert.equal(Date.parse(token.exp) - Date.parse(token.iat), 300_000);
  assert.equal(token.nonce.slice(0, -16), 'citation:' + href + ':');
  assert.match(token.nonce.slice(-16), /^[a-f0-9]{16}$/);
  const message = 'Foxxi session\n  sub: ' + token.sub + '\n  iat: ' + token.iat + '\n  exp: ' + token.exp + '\n  nonce: ' + token.nonce;
  assert.equal(ethers.verifyMessage(message, token.sig), wallet.address);
  assert.equal(document.querySelector('mark')?.textContent, excerpt);
  assert.equal(document.querySelector('img'), null);
  await act(async () => { provider.emit('accountsChanged', []); });
  empty();
  await click();
  assert.equal(document.querySelector('mark')?.textContent, excerpt);
  await act(async () => { window.dispatchEvent(new dom.window.Event('pagehide')); });
  empty();
  next = () => new Promise(resolve => { release = resolve; });
  await click(true);
  assert.equal(calls.length, 3);
  await act(async () => { window.dispatchEvent(new dom.window.Event('storage')); });
  assert.equal(calls[2].init.signal?.aborted, true);
  await act(async () => { release(response(payload)); });
  empty();
  let expire!: () => void;
  const realTimeout = window.setTimeout.bind(window);
  t.mock.method(window, 'setTimeout', (fn: () => void, ms: number) => {
    if (ms === 300_000) expire = fn;
    return realTimeout(fn, ms);
  });
  next = async () => response(payload);
  await click();
  assert.equal(document.querySelector('mark')?.textContent, excerpt);
  await act(async () => { expire(); });
  empty();
  next = async () => response(payload, 404);
  await click();
  assert.equal(document.querySelector('[role="status"]')?.textContent, 'This passage is unavailable.');
  empty();
});
