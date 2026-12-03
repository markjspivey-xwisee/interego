import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createSnapshot, restoreSnapshot, verifySnapshot } from './snapshot.mjs';

const secret = 'fixture phrase only, not a user secret';
const cli = fileURLToPath(new URL('./pod-snapshot.mjs', import.meta.url));
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'interego-byos-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const src = join(root, 'source'), out = join(root, 'archive-folder'), target = join(root, 'recovery');
  await Promise.all([src, out, target].map(x => mkdir(x)));
  const bytes = Buffer.from('@prefix ex: <https://fixture.invalid/ns#> .\r\nex:entry ex:says "Hello 世界".\r\n');
  const pair = generateKeyPairSync('ed25519');
  const signature = sign(null, bytes, pair.privateKey);
  await writeFile(join(src, 'record.ttl'), bytes);
  await writeFile(join(src, 'record.sig'), signature);
  const inv = [
    {iri:'https://fixture.invalid/pod/record.ttl', mediaType:'text/turtle', file:'record.ttl'},
    {iri:'https://fixture.invalid/pod/record.sig', mediaType:'application/octet-stream', file:'record.sig'},
    {iri:'urn:graph:exact-alias', mediaType:'text/turtle', file:'record.ttl'}
  ];
  const inventory = join(src, 'inventory.json');
  await writeFile(inventory, JSON.stringify(inv));
  return {root, src, out, target, bytes, signature, pair, inv, inventory};
}
function run(args, pass = secret) {
  return spawnSync(process.execPath, [cli, ...args], { input: pass + '\n', encoding: 'utf8' });
}
test('CLI backup, verify and restore retain exact IRIs, bytes and an independently verified signature', async t => {
  const f = await fixture(t);
  const create = run(['backup', f.inventory, f.out]);
  assert.equal(create.status, 0, create.stderr);
  const backup = JSON.parse(create.stdout);
  const verifyRun = run(['verify', backup.path]);
  assert.equal(verifyRun.status, 0, verifyRun.stderr);
  assert.deepEqual(JSON.parse(verifyRun.stdout), {resources:3, sha256:backup.sha256});
  const restore = run(['restore', backup.path, f.target]);
  assert.equal(restore.status, 0, restore.stderr);
  const result = JSON.parse(restore.stdout);
  const records = JSON.parse(await readFile(result.inventory, 'utf8'));
  assert.deepEqual(records.map(x => [x.iri, x.mediaType]), f.inv.map(x => [x.iri, x.mediaType]));
  assert.equal(records[0].file, records[2].file);
  const content = await readFile(join(result.directory, records[0].file));
  const proof = await readFile(join(result.directory, records[1].file));
  assert.deepEqual(content, f.bytes);
  assert.deepEqual(proof, f.signature);
  assert.equal(verify(null, content, f.pair.publicKey, proof), true);
  const envelope = await readFile(backup.path, 'utf8');
  assert.ok(!envelope.includes('fixture.invalid') && !envelope.includes('Hello'));
  assert.deepEqual(await readdir(f.out), [backup.path.split(/[\\/]/).at(-1)]);
});
test('wrong passphrase, altered ciphertext, and truncated archive never write recovery output', async t => {
  const f = await fixture(t);
  const backup = await createSnapshot(f.inventory, f.out, secret);
  await assert.rejects(restoreSnapshot(backup.path, f.target, 'not the fixture phrase'), /authentication failed/);
  const raw = await readFile(backup.path, 'utf8');
  const doc = JSON.parse(raw);
  doc.ciphertext = (doc.ciphertext[0] === 'A' ? 'B' : 'A') + doc.ciphertext.slice(1);
  const corrupt = join(f.out, 'corrupt.ie-pod');
  await writeFile(corrupt, JSON.stringify(doc));
  await assert.rejects(restoreSnapshot(corrupt, f.target, secret), /authentication failed/);
  await writeFile(corrupt, raw.slice(0, -19));
  await assert.rejects(restoreSnapshot(corrupt, f.target, secret), SyntaxError);
  assert.deepEqual(await readdir(f.target), []);
});
test('duplicate IRI, missing file and path escape fail without writing a backup', async t => {
  const f = await fixture(t);
  for (const [records, expected] of [
    [[f.inv[0], f.inv[0]], /Duplicate/],
    [[{...f.inv[0], file:'missing.ttl'}], /ENOENT/],
    [[{...f.inv[0], file:'../record.ttl'}], /relative to the inventory/]
  ]) {
    await writeFile(f.inventory, JSON.stringify(records));
    await assert.rejects(createSnapshot(f.inventory, f.out, secret), expected);
    assert.deepEqual(await readdir(f.out), []);
  }
});
test('independent writers make separate encrypted archives; existing files and restored data are preserved', async t => {
  const f = await fixture(t);
  const sentinel = join(f.out, 'existing.ie-pod');
  await writeFile(sentinel, 'untouched');
  const [one, two] = await Promise.all([createSnapshot(f.inventory, f.out, secret), createSnapshot(f.inventory, f.out, secret)]);
  assert.notEqual(one.path, two.path);
  assert.notEqual(one.sha256, two.sha256);
  assert.equal(await readFile(sentinel, 'utf8'), 'untouched');
  assert.equal((await verifySnapshot(one.path, secret)).resources, 3);
  const [a, b] = await Promise.all([restoreSnapshot(one.path, f.target, secret), restoreSnapshot(two.path, f.target, secret)]);
  assert.notEqual(a.directory, b.directory);
  assert.equal((await readdir(f.target)).length, 2);
});

test('near-limit inventory remains usable after restore and a second backup', async t => {
  const f = await fixture(t);
  const list = Array.from({ length: 256 }, (_, index) => ({
    iri: 'urn:fixture:' + index + ':' + '\\'.repeat(1990), mediaType: 'text/turtle', file: 'record.ttl',
  }));
  const compact = JSON.stringify(list);
  assert.ok(Buffer.byteLength(compact) < 1024 * 1024);
  await writeFile(f.inventory, compact);
  const created = run(['backup', f.inventory, f.out]);
  assert.equal(created.status, 0, created.stderr);
  const restored = run(['restore', JSON.parse(created.stdout).path, f.target]);
  assert.equal(restored.status, 0, restored.stderr);
  const recovered = JSON.parse(restored.stdout);
  assert.ok((await readFile(recovered.inventory)).length > 1024 * 1024);
  const repeated = run(['backup', recovered.inventory, f.out]);
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.equal(JSON.parse(repeated.stdout).resources, 256);
});
