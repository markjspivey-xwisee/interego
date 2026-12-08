import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { seedAll, seedMirrors, sha256 } from './seed-pinned-upper.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const rel = ['evidence', 'upper', 'sources', 'dul.ttl'];
const pin = JSON.parse(readFileSync(join(root, 'evidence', 'upper', 'manifest.json'), 'utf8'))
  .sources.find(({ key }) => key === 'dul');
const fetchNever = () => { assert.fail('the DUL seed must not require a network fetch'); };
const opts = { fetchImpl: fetchNever, log: () => {}, attempts: 1 };

function fixture(t, candidate = pin) {
  const base = mkdtempSync(join(tmpdir(), 'i2idlx-dul-seed-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const source = join(base, ...rel);
  mkdirSync(dirname(source), { recursive: true });
  mkdirSync(join(base, 'typescript'));
  copyFileSync(join(root, ...rel), source);
  const gufo = Buffer.from('synthetic gufo cache fixture');
  const out = join(base, '.cache', 'upper');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'gufo.source'), gufo);
  writeFileSync(join(base, 'evidence', 'upper', 'manifest.json'), JSON.stringify({
    sources: [candidate, { key: 'gufo', url: 'https://purl.org/nemo/gufo', sha256: sha256(gufo) }],
  }));
  writeFileSync(join(base, 'typescript', 'refresh-upper-data.json'), '{}');
  return { base, source, out: join(base, '.cache', 'upper') };
}

test('checked-in DUL preserves the existing upstream hash and byte sequence', () => {
  assert.equal(sha256(readFileSync(join(root, ...rel))), pin.sha256);
});

test('Docker and CI modes restore the identical pinned DUL file offline', async (t) => {
  const { base, source, out } = fixture(t);
  await seedMirrors(base, opts);
  assert.deepEqual(readFileSync(join(out, 'dul.source')), readFileSync(source));
  writeFileSync(join(out, 'dul.source'), 'wrong cached bytes');
  const report = await seedAll(base, out, opts);
  assert.equal(report.complete, true);
  assert.deepEqual(report.seeded.map(({ key }) => key), ['dul']);
  assert.deepEqual(readFileSync(join(out, 'dul.source')), readFileSync(source));
});

test('a modified checked-in file is refused in both modes', async (t) => {
  const { base, source, out } = fixture(t);
  writeFileSync(source, 'not licensed or pinned data');
  await assert.rejects(seedMirrors(base, opts), /refusing to write bytes with SHA-256/);
  const report = await seedAll(base, out, opts);
  assert.equal(report.complete, false);
  assert.deepEqual(report.missing, ['dul']);
  assert.throws(() => readFileSync(join(out, 'dul.source')), { code: 'ENOENT' });
});

test('the cache cannot silently rebind a local snapshot to a new publisher IRI', async (t) => {
  const { base } = fixture(t, { ...pin, url: 'https://example.invalid/other.ttl' });
  await assert.rejects(seedMirrors(base, opts), /the local source is for/);
});
