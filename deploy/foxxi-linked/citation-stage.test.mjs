// Run with node --test deploy/foxxi-linked/citation-stage.test.mjs.
// Checks the actual build validator and shell renderer, plus Nginx policy.
// The image's nginx -t and real HTTPS checks remain independent release gates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const origin = 'https://foxxi.qa.test';
const check = (settings = {}) => spawnSync(process.execPath, ['validate-vite.mjs'], {
  cwd, env: { VITE_FOXXI_LINKED_CHAT: '0', ...settings }, encoding: 'utf8',
});
const native = { VITE_FOXXI_NATIVE_CITATION_ORIGIN: origin };
const legacy = { VITE_FOXXI_LINKED_CHAT: '1', VITE_FOXXI_LINKED_PROVIDER_ORIGIN: 'https://ask.qa.test' };
const token = 'a5'.repeat(32); // synthetic test value only, never used to start a service
const enabled = { FOXXI_NATIVE_CITATION_RUNTIME: '1', FOXXI_CITATION_GATEWAY_TOKEN: token };
function render(settings, dns = '127.0.0.11') {
  const result = spawnSync('/bin/sh', ['render-citation.sh', dns], {
    cwd, env: { PATH: '/usr/bin:/bin', ...settings }, encoding: 'utf8',
  });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  return result.stdout;
}

test('ordinary and legacy linked builds retain no native marker', () => {
  for (const settings of [{}, legacy, { ...legacy, VITE_FOXXI_PROTECTED_CITATION_BRIDGE: origin }]) {
    const result = check(settings);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
  }
  assert.equal(check({ VITE_FOXXI_LINKED_CHAT: '1' }).status, 1);
  assert.equal(check({ VITE_FOXXI_LINKED_PROVIDER_ORIGIN: origin }).status, 1);
  const ask = read('private.inc.in');
  assert.match(ask, /proxy_pass http:\/\/\$foxxi_graph_stage_upstream\/api\/linked-course\/v1\/ask;/);
  assert.doesNotMatch(ask, /foxxi_citation_bridge|X-Foxxi-Citation-Gateway/);
});

test('one native HTTPS origin selects the isolated dashboard', () => {
  for (const host of ['foxxi.qa.test', 'foxxi.qa.test:8443']) {
    const result = check({ VITE_FOXXI_NATIVE_CITATION_ORIGIN: 'https://' + host });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, host);
  }
});

test('reject mixed mode and alternate destinations', () => {
  for (const conflict of [legacy, { VITE_FOXXI_LINKED_PROVIDER_ORIGIN: origin },
    { VITE_FOXXI_PROTECTED_CITATION_BRIDGE: origin }, { VITE_FOXXI_BRIDGE_URL: 'https://elsewhere.test' }]) {
    assert.equal(check({ ...native, ...conflict }).status, 1);
  }
});

test('reject unsafe and noncanonical native origins before Nginx interpolation', () => {
  for (const value of [origin + '/', origin + '#fragment', origin + '?q', origin + ':0', origin + ':443',
    'http://foxxi.qa.test', 'https://user@foxxi.qa.test', 'https://bad$host.test', 'https://bad;host.test',
    'https://-bad.test', 'https://foxxi-dashboard.interego.xwisee.com', 'https://foxxi.qa.invalid', 'https://foxxi.qa.test' + '\n']) {
    assert.equal(check({ VITE_FOXXI_NATIVE_CITATION_ORIGIN: value }).status, 1);
  }
});

test('no native route by default, with a conflicting runtime, or without private DNS', () => {
  for (const settings of [{}, { FOXXI_CITATION_GATEWAY_TOKEN: token },
    { ...enabled, FOXXI_NATIVE_CITATION_RUNTIME: 'true' }, { ...enabled, FOXXI_LINKED_STAGE_RUNTIME: '1' }]) {
    assert.equal(render(settings), '');
  }
  assert.equal(render(enabled, ''), '');
});

test('gateway accepts exactly 64 lowercase hexadecimal characters', () => {
  for (const value of ['', token.slice(1), token + '0', token.toUpperCase(), token.slice(1) + 'g',
    token.slice(1) + '\n', token.slice(1) + '"']) {
    assert.equal(render({ ...enabled, FOXXI_CITATION_GATEWAY_TOKEN: value }), '');
  }
  const conf = render(enabled);
  assert.ok(conf.includes('proxy_set_header X-Foxxi-Citation-Gateway "' + token + '";'));
  assert.ok(conf.includes('resolver 127.0.0.11 valid=10s;'));
  assert.doesNotMatch(conf, /@@FOXXI_/);
});

test('native server allows only canonical four-part locators and same-origin authenticated GET', () => {
  const server = read('citation-stage.conf');
  const api = render(enabled);
  for (const [source, prefix] of [[api, '/api/foxxi/citations/v1/'], [server, '/citations/']]) {
    const expression = source.split('\n').find(line => line.includes('location ~ "^' + prefix)).split('"')[1];
    const match = new RegExp(expression);
    assert.ok(match.test(prefix + 'S_1/R-2/Sec/P3'));
    for (const invalid of ['s/r/sec', 's/r/sec/p/', 's//r/sec/p', 's/r/sec/p?x', 's/r/sec/%70',
      's/r/sec/p/edit', 's/r/sec/' + 'x'.repeat(129)]) assert.ok(!match.test(prefix + invalid));
  }
  for (const directive of ['if ($request_method != GET)', 'if ($request_uri != $uri)',
    'if ($http_host != "@@FOXXI_HOST@@")', 'if ($http_x_forwarded_proto != "https")',
    'location / { return 404; }']) assert.ok(server.includes(directive));
  for (const directive of ['if ($http_sec_fetch_site != "same-origin")', 'if ($origin_check != $expected_origin)',
    'if ($http_authorization !~ "^Bearer ', 'proxy_pass_request_headers off;', 'proxy_pass_request_body off;',
    'proxy_set_header Authorization $http_authorization;', 'proxy_set_header Host foxxi-graph-bridge.railway.internal:6080;',
    'proxy_hide_header Set-Cookie;', 'proxy_hide_header X-Foxxi-Citation-Gateway;', 'proxy_cache off;',
    'proxy_buffering off;', 'proxy_next_upstream off;']) assert.ok(api.includes(directive));
  assert.equal(api.match(/proxy_pass /g).length, 1);
  assert.doesNotMatch(server + api, /linked-course|\/ask|\/lti|\/owner|\/login|graph-federation/);
});

test('citation HTML and API inherit privacy headers, suppress logs and bar third-party assets', () => {
  const server = read('citation-stage.conf');
  for (const directive of ['access_log off;', 'error_log /dev/null crit;', '"private, no-store" always;',
    '"no-referrer" always;', "font-src 'self'", "frame-ancestors 'none'", "connect-src 'self'",
    "script-src 'self'", "default-src 'none'"]) assert.ok(server.includes(directive));
  assert.doesNotMatch(render(enabled), /add_header|access_log|error_log/);
  assert.doesNotMatch(read('../Dockerfile.foxxi-dashboard'), /FOXXI_CITATION_GATEWAY_TOKEN/);
  assert.match(read('24-foxxi-linked-private.sh'), /chmod 600 "\$target"/);
});
