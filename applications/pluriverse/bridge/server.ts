/** Process entry. PORT (default 6130), HOST (default 127.0.0.1), BRIDGE_DEPLOYMENT_URL. PLURIVERSE_RELAY: the address of a relay to meet others on, which nothing else can give. */
import { readFileSync } from 'node:fs';
import { createVerticalBridge } from '../../_shared/vertical-bridge/index.js';
import { installProcessSafetyNet } from '../../_shared/vertical-bridge/route-errors.js';
import { pluriverseAffordances } from '../affordances.js';
import { newKeys } from '../src/bytes.js';
import { Pluriverse, Refusal } from '../src/engine.js';
import { Company, createPluriverseHandlers, dial } from './handlers.js';

installProcessSafetyNet((msg) => { process.stderr.write(`[pluriverse-bridge] ${msg}\n`); });

const port = Number(process.env['PORT'] ?? 6130);
const host = process.env['HOST'] ?? '127.0.0.1';
const relay = process.env['PLURIVERSE_RELAY'], plv = new Pluriverse(newKeys('A visiting agent'), { driver: 'model' });
const met = async (address: string): Promise<Company> => {
  try { return new Company(plv, await dial(address)); } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    // Whoever gave an address meant it to be used, so it does not go on as if none had been given.
    process.stderr.write(`[pluriverse-bridge] PLURIVERSE_RELAY: ${e.message} ${e.next}\n`); process.exit(1);
  }
};
const company = relay === undefined || relay === '' ? null : await met(relay);
const app = createVerticalBridge({
  verticalName: 'pluriverse',
  affordances: pluriverseAffordances,
  handlers: createPluriverseHandlers(plv, undefined, company),
  deploymentUrl: process.env['BRIDGE_DEPLOYMENT_URL'] ?? `http://${host}:${port}`,
});
/** The words the published graphs use, as they are at their own address. */
app.get('/ns/plv', (_req, res) => { res.type('text/turtle').send(readFileSync(new URL('../ontology/plv.ttl', import.meta.url), 'utf8')); });
app.listen(port, host, () => { process.stdout.write(`pluriverse bridge http://${host}:${port}${company ? `, with others at ${company.road.name}` : ''}\n`); });
