/** Start only as the isolated image's explicit command. Production server.ts is unchanged.
 * "command" consumes one signed envelope on stdin and exits. No owner HTTP surface. */
import express from 'express';
import {preparePrivateStage,installPrivateReader,validateStage} from '../src/private-citation-stage.mjs';

const env = process.env;
async function run() {
  const mode = process.argv[2];
  if (!['reader','command'].includes(mode ?? '') || env.FOXXI_NATIVE_CITATION_RUNTIME !== '1' ||
      env.FOXXI_REQUIRE_AUTH !== 'true' || env.FOXXI_LRS_BACKEND !== 'interego' ||
      !env.FOXXI_ADMIN_KEY_SEED || !env.FOXXI_WALLET_SEED || !env.FOXXI_BRIDGE_PRIVATE_KEY ||
      env.FOXXI_LRS_NATIVE_REQUIRE_SIGNED_HEAD !== '1' ||
      !env.FOXXI_LRS_NATIVE_POD_URL || !env.FOXXI_CITATION_SCOPE ||
      env.FOXXI_LINKED_CHAT === '1') throw Error();
  const config = JSON.parse(env.FOXXI_CITATION_SCOPE);
  validateStage(config,Date.now());
  const native = new URL(env.FOXXI_LRS_NATIVE_POD_URL);
  const pod = new URL(config.tenantPod);
  if (native.origin !== pod.origin || native.href !== pod.origin + '/citation-lrs/' ||
      config.tenantPod === native.href || env.FOXXI_TENANT_POD_URL !== config.tenantPod ||
      env.FOXXI_ADMIN_WEB_ID !== config.operator.webId ||
      env.FOXXI_DASHBOARD_ORIGIN !== config.viewerOrigin ||
      env.BRIDGE_DEPLOYMENT_URL !== config.identityIssuer ||
      env.FOXXI_AUTHORITATIVE_SOURCE !== 'did:web:' + pod.hostname ||
      env.FOXXI_LRS_NATIVE_HEAD_URL || env.FOXXI_LRS_NATIVE_ARTIFACT_CONTAINER) throw Error();
  // Validate isolation before initializing any of the product's storage clients.
  // Normal NativeInteregoLrsDatabase.ready() tests write authority with a commit.
  // The reader has a read-only pod capability and must never invoke that probe.
  const {createConfiguredNativeLrsDatabase} = await import('../src/statement-store.js');
  const db = createConfiguredNativeLrsDatabase();
  const tenant = config.tenant;
  const store = mode === 'command' ? db.forTenant(tenant) : {
    async getResource(kind:string,id:string) {
      if (!['foxxi-graph-source-assignment-v1','foxxi-graph-source-publication-v1',
        'foxxi-graph-placement-v1','foxxi-citation-version-v1'].includes(kind)) throw Error();
      const head = await db.readHead([db.key(tenant,kind,id)]);
      return db.read(head,tenant,kind,id);
    },
    async updateResource(): Promise<never> { throw Error(); },
  };
  const {persistedLatticeArtifacts} = await import('../src/foundation-shared-lattice.js');
  const {deriveAdminKeyPair} = await import('../src/tenant-publisher.js');
  const {fetchFreshCitationSection} = await import('../src/tenant-fetcher.js');
  const tenantConfig = {podUrl:config.tenantPod,authoritativeSource:env.FOXXI_AUTHORITATIVE_SOURCE,
    forceClosed:true,adminKeyPair:deriveAdminKeyPair(env.FOXXI_ADMIN_KEY_SEED)};
  const stage = preparePrivateStage(config,{
    nativeFor:(requested:string)=>requested===tenant ? store : null,
    readSection:(kind: Parameters<typeof fetchFreshCitationSection>[1]) =>
      fetchFreshCitationSection(tenantConfig as Parameters<typeof fetchFreshCitationSection>[0],kind),
    readPersistedSource:(url:string,type:string,name:string) => {
      if (url !== config.ownPod || type !== 'foxxi:Course' || name !== 'shared-lattice') throw Error();
      return persistedLatticeArtifacts(url,type,name,async (target,init) => {
        if (target !== config.ownPod + 'foxxi-lattice/shared-lattice.holon.json' ||
            (init?.method ?? 'GET') !== 'GET') throw Error();
        return fetch(target,{...init,cache:'no-store',redirect:'error',credentials:'omit',
          signal:AbortSignal.timeout(4000)});
      });
    },
  });
  if (mode === 'command') {
    let body = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      body += chunk;
      if (body.length > 40_000) throw Error();
    }
    const receipt = await stage.command(JSON.parse(body));
    if (!receipt) throw Error();
    process.stdout.write(JSON.stringify(receipt) + '\n');
    return;
  }
  const app = express();
  installPrivateReader(app,stage,env.FOXXI_CITATION_GATEWAY_TOKEN);
  const server = app.listen(6080);
  const stop = () => { server.close(); server.closeAllConnections(); };
  setTimeout(stop,Math.max(0,config.end-Date.now())).unref();
  process.once('SIGTERM',stop);
}
run().catch(()=>{ process.stderr.write('Citation stage unavailable\n'); process.exitCode = 1; });
