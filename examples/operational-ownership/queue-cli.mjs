/** Trusted local invocation only. No listener, timer, shell execution or network client. */
import { readFile } from 'node:fs/promises';
import { openAuditQueue, reportDecision } from './audit-queue.mjs';

const [command, factoryRoot, dbPath, manifestPath] = process.argv.slice(2);
if (process.argv.length !== 6 || !['submit', 'work', 'inspect'].includes(command))
  throw Error('Usage: node queue-cli.mjs submit|work|inspect FACTORY_ROOT DB_PATH MANIFEST_PATH');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
// This CLI deliberately consumes an operator-verified fixed snapshot. It is not
// an unattended adapter that checks current remote authority at every write.
const queue = await openAuditQueue({ factoryRoot, dbPath, manifest, snapshotOnly: true });
try {
  const result = command === 'submit' ? queue.submit(manifest.producer)
    : command === 'work' ? await queue.work(manifest.consumer, 'bounded-local-auditor')
      : queue.read(manifest.observer);
  console.log(JSON.stringify(command === 'inspect' ? { receipt: result, notification: reportDecision(result) } : result));
} finally { queue.close(); }
