/** Optional Interego monorepo mount. Start with tsx from the checked-out source. */
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { createVerticalBridge } from '../../_shared/vertical-bridge/index.js';
import { ontologyServingMiddleware } from '../../_shared/ontology-serve/index.js';
import { vpAffordances, vpOntology } from '../affordances.js';
import { authorized, plannerHandlers } from './adapter.js';

const token = process.env.VISUAL_BRIDGE_TOKEN ?? '';
if (!authorized(token, 'Bearer ' + token) || token === process.env.INTEREGO_BEARER) {
  throw new Error('Set VISUAL_BRIDGE_TOKEN to a long random value (32–256 URL-safe characters).');
}
if (!isAbsolute(process.env.VISUAL_STATE_DIR ?? '')) {
  throw new Error('Set VISUAL_STATE_DIR to an absolute, private directory for this owner.');
}
const port = Number(process.env.VISUAL_BRIDGE_PORT ?? '6116');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid VISUAL_BRIDGE_PORT');
const host = '127.0.0.1';
const authority = host + ':' + port;
const address = 'http://' + authority;
const mount = ontologyServingMiddleware({
  mountPath: '/ns/vp',
  ontologyIri: vpOntology,
  namespace: vpOntology + '#',
  ontologyTurtle: () => readFileSync(new URL('../ontology/vp.ttl', import.meta.url), 'utf8'),
});

const app = createVerticalBridge({
  verticalName: 'visual-planning',
  affordances: vpAffordances,
  handlers: plannerHandlers(vpAffordances),
  deploymentUrl: address,
  middleware(server) {
    // The shared framework owns /health and registers it before middleware.
    server.use((req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== address)) {
        res.status(403).end();
        return;
      }
      if (!authorized(token, req.headers.authorization)) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        res.status(401).end();
        return;
      }
      next();
    });
    mount(server);
  },
});
app.listen(port, host, () => process.stderr.write('Visual planner listening on ' + address + '/mcp\n'));
