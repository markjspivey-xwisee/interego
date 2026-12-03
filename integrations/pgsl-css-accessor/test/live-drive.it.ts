import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { CodecRegistry } from '../../../packages/pgsl-store/src/codec.js';
import { rdfCodec } from '../../../packages/pgsl-store/src/codec-rdf.js';
import { LdpStore } from '../../../packages/pgsl-store/src/ldp.js';
import { GoogleDriveLivePayloads } from '../../../packages/pgsl-store/src/live-payload.js';
import { InMemoryFdb } from '../../../packages/pgsl-store/src/mem-fdb.js';
import { representationDigest } from '../../../packages/pgsl-store/src/resource.js';
import { openStore } from '../../../packages/pgsl-store/src/store.js';

const prefix = 'https://pod.invalid/owner/context-graphs/';
const graph = prefix + 'demo-graph.envelope.jose.json';
const media = 'application/jose+json';
function fixture() {
  const objects = new Map<string, Buffer>();
  let outage = false;
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fixture');
    assert.equal(init?.redirect, 'error');
    if (outage) return new Response(null, { status: 503 });
    if (init?.method === 'POST') {
      assert.equal(url.pathname, '/upload/drive/v3/files');
      assert.equal(url.searchParams.get('uploadType'), 'multipart');
      const boundary = new Headers(init.headers).get('content-type')!.split('boundary=')[1]!;
      const body = Buffer.from(init.body as Uint8Array);
      const sep = Buffer.from('\r\n--' + boundary);
      const split = body.indexOf(sep);
      const metadata = body.subarray(0, split).toString();
      assert.match(metadata, /"parents":\["appDataFolder"\]/);
      assert.ok(!metadata.includes('pod.invalid'));
      const start = body.indexOf('\r\n\r\n', split + sep.length) + 4;
      const id = 'fixture_' + String(objects.size + 1);
      objects.set(id, body.subarray(start, body.lastIndexOf(sep)));
      return Response.json({ id });
    }
    assert.equal(url.searchParams.get('alt'), 'media');
    const id = url.pathname.split('/').at(-1)!;
    const body = objects.get(id);
    return body ? new Response(new Uint8Array(body)) : new Response(null, { status: 404 });
  };
  const key = randomBytes(32);
  const db = new InMemoryFdb();
  const codecs = new CodecRegistry().register(rdfCodec);
  const vault = () => new GoogleDriveLivePayloads('owner_vault', key, async () => 'fixture', request);
  const open = () => new LdpStore(openStore(db), codecs, {
    payloads: vault(), selects: (pod, path, type) => pod === 'owner' && path.startsWith(prefix) &&
      path.endsWith('.envelope.jose.json') && type === media,
  });
  return { db, codecs, objects, open, vault, setOutage: (value: boolean) => { outage = value; } };
}
test('live graph bytes are served from Drive on read and after adapter restart; manifests are local', async () => {
  const f = fixture();
  const ldp = f.open();
  const expected = Buffer.from('the exact synthetic graph envelope\r\n');
  await ldp.writeStream('owner', graph, (async function* () { yield expected.subarray(0, 10); yield expected.subarray(10); })(), media);
  const manifest = prefix + 'manifest.ttl';
  await ldp.writeResource('owner', manifest, Buffer.from('<urn:x> <urn:p> <urn:y> .'), 'text/turtle');
  assert.equal(f.objects.size, 1);
  assert.equal([...f.objects.values()][0]!.includes(expected), false);
  const restarted = f.open();
  const read = await restarted.readResource('owner', graph);
  assert.equal(Buffer.from(read!.bytes).equals(expected), true);
  assert.equal(read!.bodyDigest, representationDigest(expected));
  const chunks = [];
  for await (const chunk of restarted.readStream('owner', graph)) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).equals(expected), true);
  await assert.rejects(restarted.readResource('owner', graph, expected.length - 1), /read limit/);
  f.objects.clear();
  await assert.rejects(restarted.readResource('owner', graph), /404/);
  assert.ok(await restarted.readResource('owner', manifest));
  assert.ok(await restarted.stat('owner', graph)); // an unavailable body is not a missing head
  assert.equal((await restarted.listContainer('owner', prefix)).includes(graph), true);
});
test('failed upload does not move an existing head; stale conditional write cannot replace it', async () => {
  const f = fixture(), ldp = f.open(), first = Buffer.from('first');
  const created = await ldp.commitResource('owner', graph, first, media, {expectedRevision:null});
  assert.equal(created.status, 'committed');
  if (created.status !== 'committed') throw new Error('fixture failed to commit');
  f.setOutage(true);
  await assert.rejects(ldp.commitResource('owner', graph, Buffer.from('next'), media, {expectedRevision:created.revision}), /503/);
  assert.equal((await ldp.stat('owner', graph))!.revision, created.revision);
  f.setOutage(false);
  assert.equal((await ldp.commitResource('owner', graph, Buffer.from('stale'), media, {expectedRevision:null})).status, 'conflict');
  assert.equal((await ldp.readResource('owner', graph))!.bodyDigest, representationDigest(first));
});
test('native stage and reference commit preserve live locator; tampered Drive objects are refused', async () => {
  const f = fixture(), ldp = f.open(), bytes = Buffer.from('staged exact bytes');
  const staged = await ldp.stageResources('owner', [{path:graph,bytes,contentType:media}]);
  assert.equal(staged.status, 'staged');
  assert.equal((await ldp.stageResources('owner', [{path:graph,bytes,contentType:media}])).status, 'staged');
  assert.equal(f.objects.size, 1);
  const dest = prefix + 'linked-graph.envelope.jose.json';
  assert.equal((await ldp.commitResourceFrom('owner', dest, graph, {
    expectedRevision: null, bodyDigest: representationDigest(bytes), size: bytes.length, contentType: media,
  })).status, 'committed');
  assert.deepEqual(Buffer.from((await f.open().readResource('owner', dest))!.bytes), bytes);
  const stored = [...f.objects.values()][0]!;
  stored[stored.length - 1] = stored[stored.length - 1]! ^ 1;
  await assert.rejects(f.open().readResource('owner', dest));
  await assert.rejects(ldp.stageResources('owner', [{path:graph,bytes,contentType:media}]));
});

test('isolated PostgreSQL restart retains a Drive-backed head', {
  skip: !process.env.INTEREGO_LIVE_DRIVE_TEST_PG_URL,
}, async () => {
  const url = new URL(process.env.INTEREGO_LIVE_DRIVE_TEST_PG_URL!);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/interego_drive_fixture');
  const { openPgStore } = await import('../../../packages/pgsl-store/src/pg-store.js');
  const f = fixture(), bytes = Buffer.from('restart keeps the same external address');
  const first = await openPgStore({ connectionString: url.href });
  const pod = 'owner';
  try {
    const ldp = new LdpStore(openStore(first), f.codecs, {
      payloads: f.vault(), selects: (_pod, path) => path === graph,
    });
    await ldp.writeResource(pod, graph, bytes, media);
  } finally { await first.close?.(); }
  const second = await openPgStore({ connectionString: url.href });
  try {
    const ldp = new LdpStore(openStore(second), f.codecs, {
      payloads: f.vault(), selects: (_pod, path) => path === graph,
    });
    assert.equal(Buffer.from((await ldp.readResource(pod, graph))!.bytes).equals(bytes), true);
    f.objects.clear();
    await assert.rejects(ldp.readResource(pod, graph), /404/);
  } finally { await second.close?.(); }
});
