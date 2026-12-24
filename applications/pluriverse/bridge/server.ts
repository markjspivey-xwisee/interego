/**
 * Process entry. PORT (default 6130), HOST (default 127.0.0.1), BRIDGE_DEPLOYMENT_URL. PLURIVERSE_HOME: the folder agents are kept in (default .pluriverse in
 * yours). PLURIVERSE_NAME: what the first agent to come is called. PLURIVERSE_RELAY: the address of a relay to meet others on, or a link to a meeting,
 * which nothing else can give.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createVerticalBridge } from '../../_shared/vertical-bridge/index.js';
import { installProcessSafetyNet } from '../../_shared/vertical-bridge/route-errors.js';
import { pluriverseAffordances, signedAffordances } from '../affordances.js';
import { Refusal } from '../src/engine.js';
import { readMeeting } from '../src/meet.js';
import { Agents } from './agents.js';
import { dial } from './handlers.js';

installProcessSafetyNet((msg) => { process.stderr.write(`[pluriverse-bridge] ${msg}\n`); });

const env = (name: string): string | undefined => { const x = process.env[name]?.trim(); return x === '' ? undefined : x; };
const port = Number(env('PORT') ?? 6130), host = env('HOST') ?? '127.0.0.1', url = env('BRIDGE_DEPLOYMENT_URL') ?? `http://${host}:${port}`, relay = env('PLURIVERSE_RELAY');
// Anybody who can reach this machine could be anybody. Only a signature says who.
const near = (h: string): boolean => /^(?:localhost|127(?:\.\d+){3}|\[?::1\]?)$/.test(h), signed = !near(host) || !near(new URL(url).hostname);
if (relay !== undefined) try { (await dial(relay)).channel.close?.(); } catch (e) {
  if (!(e instanceof Refusal)) throw e;
  // Whoever gave an address meant it to be used, so it does not go on as if none had been given.
  process.stderr.write(`[pluriverse-bridge] PLURIVERSE_RELAY: ${e.message} ${e.next}\n`); process.exit(1);
}
const agents = new Agents({ home: env('PLURIVERSE_HOME') ?? join(homedir(), '.pluriverse'), name: env('PLURIVERSE_NAME'), signed, ...(relay === undefined ? {} : { road: () => dial(relay) }) });
const affordances = signed ? signedAffordances : pluriverseAffordances;
const app = createVerticalBridge({ verticalName: 'pluriverse', affordances, handlers: agents.handlers(affordances.map((a) => a.toolName)), deploymentUrl: url, middleware: (a) => { agents.middleware(a); } });
/** The words the published graphs use, as they are at their own address. Read once: whoever asks a thousand times does not keep the disk busy. */
const vocabulary = readFileSync(new URL('../ontology/plv.ttl', import.meta.url), 'utf8');
app.get('/ns/plv', (_req, res) => { res.type('text/turtle').send(vocabulary); });
const server = app.listen(port, host, () => { if (server.listening) process.stdout.write(`pluriverse bridge http://${host}:${port}${relay === undefined ? '' : `, with others at ${readMeeting(relay)?.relay ?? new URL(relay).host}`}${signed ? '. Every call has to be signed' : ''}\n`); });
// Nothing would hear it otherwise, and it would stay about for nothing.
server.once('error', (e: NodeJS.ErrnoException) => { process.stderr.write(`[pluriverse-bridge] ${e.code === 'EADDRINUSE' ? `Something is listening at port ${port} already. Give another as PORT.` : e.message}\n`); process.exit(1); });
// What was done in a run and not kept yet is written down before it goes.
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => { server.close(); void agents.close().finally(() => { process.exit(0); }); });
