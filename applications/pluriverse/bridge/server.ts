/** Process entry. PORT (default 6130), HOST (default 127.0.0.1), BRIDGE_DEPLOYMENT_URL. */
import { readFileSync } from 'node:fs';
import { createVerticalBridge } from '../../_shared/vertical-bridge/index.js';
import { installProcessSafetyNet } from '../../_shared/vertical-bridge/route-errors.js';
import { pluriverseAffordances } from '../affordances.js';
import { createPluriverseHandlers } from './handlers.js';

installProcessSafetyNet((msg) => { process.stderr.write(`[pluriverse-bridge] ${msg}\n`); });

const port = Number(process.env['PORT'] ?? 6130);
const host = process.env['HOST'] ?? '127.0.0.1';
const app = createVerticalBridge({
  verticalName: 'pluriverse',
  affordances: pluriverseAffordances,
  handlers: createPluriverseHandlers(),
  deploymentUrl: process.env['BRIDGE_DEPLOYMENT_URL'] ?? `http://${host}:${port}`,
});
/** The words the published graphs use, as they are at their own address. */
app.get('/ns/plv', (_req, res) => { res.type('text/turtle').send(readFileSync(new URL('../ontology/plv.ttl', import.meta.url), 'utf8')); });
app.listen(port, host, () => { process.stdout.write(`pluriverse bridge http://${host}:${port}\n`); });
