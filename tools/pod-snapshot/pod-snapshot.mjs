#!/usr/bin/env node
import { createSnapshot, restoreSnapshot, verifySnapshot } from './snapshot.mjs';

const usage = 'Usage: pod-snapshot.mjs backup INVENTORY OUTPUT_FOLDER | verify ARCHIVE | restore ARCHIVE OUTPUT_FOLDER. Passphrase is read from redirected stdin, never from argv.';
try {
  const [operation, input, output, ...extra] = process.argv.slice(2);
  if (!(input && !extra.length && ((operation === 'verify' && output === undefined) ||
      (['backup', 'restore'].includes(operation) && output)))) throw new Error(usage);
  if (process.stdin.isTTY) throw new Error('Pipe in the passphrase from a trusted password prompt or secret manager.');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4098) throw new Error('Backup passphrase input too long');
    chunks.push(chunk);
  }
  const secret = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)).replace(/\r?\n$/, '');
  const result = operation === 'backup' ? await createSnapshot(input, output, secret)
    : operation === 'verify' ? await verifySnapshot(input, secret) : await restoreSnapshot(input, output, secret);
  process.stdout.write(JSON.stringify(result) + '\n');
} catch (error) {
  // I/O errors may include the caller's local paths but never print inventory or passphrase.
  const message = error instanceof SyntaxError ? 'Invalid snapshot or inventory JSON'
    : error instanceof Error ? error.message : 'Snapshot operation failed';
  process.stderr.write(message + '\n');
  process.exitCode = 1;
}
