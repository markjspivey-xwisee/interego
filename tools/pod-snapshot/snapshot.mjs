import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { lstat, mkdir, open, realpath, rename, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const FORMAT = 'interego-pod-snapshot-v1';
const MAX_PAYLOAD = 16 * 1024 * 1024;
const MAX_ARCHIVE = 32 * 1024 * 1024;
const MAX_RESOURCES = 256;
// A 256-entry restored inventory can exceed 1 MiB after JSON escaping and pretty printing.
const MAX_INVENTORY = 4 * 1024 * 1024;
const aad = Buffer.from(FORMAT + ':scrypt-32768-8-1:aes-256-gcm');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fits = (str, min, max) => typeof str === 'string' && str.length >= min && str.length <= max;
const need = (ok, message) => { if (!ok) throw new Error(message); };

function plain(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function keys(value, names) {
  return plain(value) && Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key));
}
function identifier(value) {
  need(fits(value, 1, 2048) && !/[\s\u0000-\u001f\u007f]/u.test(value), 'Invalid resource IRI');
  const iri = new URL(value);
  need(['http:', 'https:', 'urn:', 'did:', 'ipfs:'].includes(iri.protocol) && !iri.username && !iri.password, 'Invalid resource IRI');
  return value; // Do not normalize the signed or canonical identifier.
}
function b64(value, expected) {
  need(typeof value === 'string' && value.length <= MAX_ARCHIVE, 'Invalid encoding');
  const bytes = Buffer.from(value, 'base64');
  need(bytes.toString('base64') === value && (expected === undefined || bytes.length === expected), 'Invalid encoding');
  return bytes;
}
function media(value) {
  need(fits(value, 3, 255) && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:;[\x20-\x7e]+)?$/i.test(value), 'Invalid media type');
  return value;
}
function checkSecret(secret) {
  need(fits(secret, 12, 1024), 'Supply a backup passphrase of 12 to 1,024 characters');
}
function count(records) {
  need(Array.isArray(records) && records.length > 0 && records.length <= MAX_RESOURCES, 'Invalid snapshot resource count');
  return records.length;
}
async function boundedFile(path, limit) {
  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    need(info.isFile() && info.size <= limit, 'File exceeds the snapshot limit or is not regular');
    const bytes = Buffer.alloc(info.size + 1);
    let used = 0;
    while (used < bytes.length) {
      const { bytesRead } = await handle.read(bytes, used, bytes.length - used, null);
      if (!bytesRead) break;
      used += bytesRead;
    }
    need(used === info.size, 'File length changed while reading');
    return bytes.subarray(0, used);
  } finally { await handle.close(); }
}
async function key(secret, salt) {
  return scrypt(secret, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}
function envelope(records) {
  return { format: FORMAT, resources: records.map(({ iri, mediaType, bytes }) =>
    ({ iri, mediaType, sha256: sha(bytes), content: bytes.toString('base64') })) };
}
function validate(payload) {
  need(keys(payload, ['format', 'resources']) && payload.format === FORMAT, 'Unknown payload format');
  count(payload.resources);
  let size = 0;
  const seen = new Set();
  return payload.resources.map(r => {
    need(keys(r, ['iri', 'mediaType', 'sha256', 'content']), 'Invalid snapshot resource');
    const iri = identifier(r.iri);
    need(!seen.has(iri), 'Duplicate resource IRI');
    seen.add(iri);
    const bytes = b64(r.content);
    size += bytes.length;
    need(size <= MAX_PAYLOAD && sha(bytes) === r.sha256, 'Snapshot resource digest or size mismatch');
    return { iri, mediaType: media(r.mediaType), sha256: r.sha256, bytes };
  });
}
async function inventory(file) {
  const root = await realpath(dirname(file));
  const records = JSON.parse((await boundedFile(file, MAX_INVENTORY)).toString('utf8'));
  count(records);
  let left = MAX_PAYLOAD;
  const result = [];
  for (const r of records) {
    need(keys(r, ['iri', 'mediaType', 'file']), 'Inventory entries must have iri, mediaType, file');
    need(fits(r.file, 1, 1024) && !isAbsolute(r.file) && !/[:\u0000]/u.test(r.file)
      && r.file.split(/[\\/]/).every(part => part && part !== '..' && part !== '.'), 'Inventory files must be relative to the inventory directory');
    const path = await realpath(resolve(root, r.file));
    const rel = relative(root, path);
    need(rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel), 'Resource is outside the inventory directory');
    need((await stat(path)).isFile(), 'Resource is not a regular file');
    const bytes = await boundedFile(path, left);
    left -= bytes.length;
    result.push({ iri: r.iri, mediaType: r.mediaType, bytes });
  }
  const payload = envelope(result);
  validate(payload);
  return payload;
}
async function seal(payload, secret) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await key(secret, salt), iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return Buffer.from(JSON.stringify({
    format: FORMAT, salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64')
  }) + '\n');
}
async function unseal(bytes, secret) {
  const doc = JSON.parse(bytes.toString('utf8'));
  need(keys(doc, ['format', 'salt', 'iv', 'tag', 'ciphertext']) && doc.format === FORMAT, 'Unknown archive format');
  const decipher = createDecipheriv('aes-256-gcm', await key(secret, b64(doc.salt, 16)), b64(doc.iv, 12));
  decipher.setAAD(aad);
  decipher.setAuthTag(b64(doc.tag, 16));
  let clear;
  try { clear = Buffer.concat([decipher.update(b64(doc.ciphertext)), decipher.final()]); }
  catch { throw new Error('Snapshot authentication failed: wrong passphrase or damaged archive'); }
  return validate(JSON.parse(clear.toString('utf8')));
}
async function writeNew(path, bytes) {
  const handle = await open(path, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); }
  finally { await handle.close(); }
}
async function fresh(path) {
  try { await lstat(path); } catch (err) { if (err.code === 'ENOENT') return; throw err; }
  throw new Error('Refusing to replace a destination that already exists');
}
async function directory(path) {
  const dir = await realpath(path);
  need((await stat(dir)).isDirectory(), 'Select an existing output directory');
  return dir;
}
export async function createSnapshot(inventoryFile, outputDir, secret) {
  checkSecret(secret);
  const root = await directory(outputDir);
  const payload = await inventory(inventoryFile);
  const archive = await seal(payload, secret);
  need(archive.length <= MAX_ARCHIVE, 'Archive exceeds the snapshot limit');
  const name = 'interego-' + randomUUID() + '.ie-pod';
  const stage = join(root, '.' + name + '.partial');
  const final = join(root, name);
  let committed = false;
  let ownStage = false;
  try {
    await fresh(stage);
    // A random staging name isolates this writer; verify bytes through the actual destination.
    const handle = await open(stage, 'wx', 0o600);
    ownStage = true;
    try { await handle.writeFile(archive); await handle.sync(); } finally { await handle.close(); }
    const reloaded = await boundedFile(stage, MAX_ARCHIVE);
    need(sha(reloaded) === sha(archive), 'Archive readback mismatch');
    await unseal(reloaded, secret);
    await fresh(final);
    await rename(stage, final);
    committed = true;
    const proof = await verifySnapshot(final, secret);
    need(proof.sha256 === sha(archive), 'Published archive readback mismatch');
    return { path: final, ...proof };
  } finally { if (ownStage && !committed) await rm(stage, { force: true }); }
}
export async function verifySnapshot(file, secret) {
  checkSecret(secret);
  const bytes = await boundedFile(file, MAX_ARCHIVE);
  const records = await unseal(bytes, secret);
  return { resources: records.length, sha256: sha(bytes) };
}
export async function restoreSnapshot(file, outputDir, secret) {
  checkSecret(secret);
  const archive = await boundedFile(file, MAX_ARCHIVE);
  const resources = await unseal(archive, secret); // No destination writes before whole archive verification.
  const root = await directory(outputDir);
  const name = 'interego-restore-' + randomUUID();
  const stage = join(root, '.' + name + '.partial');
  const final = join(root, name);
  await mkdir(stage, { mode: 0o700 });
  let committed = false;
  try {
    const index = [];
    const written = new Set();
    for (const { iri, mediaType, sha256, bytes } of resources) {
      const file = sha256 + '.blob'; // Never derive paths from archive IRIs.
      const path = join(stage, file);
      if (!written.has(file)) {
        await writeNew(path, bytes);
        need(sha(await boundedFile(path, bytes.length)) === sha256, 'Restored file readback mismatch');
        written.add(file);
      }
      index.push({ iri, mediaType, file });
    }
    const indexBytes = Buffer.from(JSON.stringify(index, null, 2) + '\n');
    need(indexBytes.length <= MAX_INVENTORY, 'Restored inventory exceeds the snapshot limit');
    await writeNew(join(stage, 'inventory.json'), indexBytes);
    need((await boundedFile(join(stage, 'inventory.json'), indexBytes.length)).equals(indexBytes), 'Restored inventory readback mismatch');
    await fresh(final);
    await rename(stage, final);
    committed = true;
    return { directory: final, inventory: join(final, 'inventory.json'), resources: resources.length, sha256: sha(archive) };
  } finally { if (!committed) await rm(stage, { recursive: true, force: true }); }
}
