/** Start only as the isolated image's explicit command. Production server.ts is unchanged.
 * "command" consumes one signed envelope on stdin and exits. No owner HTTP surface. */
import express from 'express';
import {qaStorage,confirmHead,provision,authorQa} from '../src/private-citation-enrollment.mjs';
import {preparePrivateStage,installPrivateReader,validateStage} from '../src/private-citation-stage.mjs';

const env = process.env;
async function run() {
  const mode = process.argv[2];
  if (!['reader','command','preflight','enroll','author'].includes(mode ?? '') ||
      env.FOXXI_NATIVE_CITATION_RUNTIME !== '1' || env.FOXXI_REQUIRE_AUTH !== 'true' ||
      !env.FOXXI_ADMIN_KEY_SEED || !env.FOXXI_CITATION_SCOPE || env.FOXXI_LINKED_CHAT === '1') throw Error();
  const config = JSON.parse(env.FOXXI_CITATION_SCOPE);
  validateStage(config,Date.now());
  if (env.FOXXI_ADMIN_WEB_ID !== config.operator.webId ||
      env.FOXXI_TENANT_POD_URL !== config.tenantPod ||
      env.FOXXI_AUTHORITATIVE_SOURCE !== 'did:web:' + new URL(config.tenantPod).hostname ||
      env.BRIDGE_DEPLOYMENT_URL !== config.identityIssuer ||
      env.FOXXI_DASHBOARD_ORIGIN !== config.viewerOrigin) throw Error();
  const input = async (limit:number) => {
    let body = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      body += chunk;
      if (body.length > limit) throw Error();
    }
    return JSON.parse(body);
  };
  if (mode === 'author') {
    // Do not surface free-form library diagnostics, course text, sessions or wallet inputs.
    console.warn = console.error = console.log = () => {};
    const receipt = await authorQa(config,env,await input(80_000));
    process.stdout.write(JSON.stringify(receipt) + '\n');
    return;
  }
  if (env.FOXXI_QA_AUTHOR_WRITE) throw Error();
  if (mode === 'enroll') {
    const receipt = await provision(config,env,await input(80_000));
    process.stdout.write(JSON.stringify(receipt) + '\n');
    return;
  }
  if (env.FOXXI_LRS_BACKEND !== 'interego' || !env.FOXXI_WALLET_SEED || !env.FOXXI_BRIDGE_PRIVATE_KEY ||
      env.FOXXI_LRS_NATIVE_REQUIRE_SIGNED_HEAD !== '1' || !env.FOXXI_LRS_NATIVE_POD_URL) throw Error();
  const native = new URL(env.FOXXI_LRS_NATIVE_POD_URL);
  const pod = new URL(config.tenantPod);
  if (native.origin !== pod.origin || native.href !== pod.origin + '/citation-lrs/' ||
      config.tenantPod === native.href || env.FOXXI_LRS_NATIVE_HEAD_URL || env.FOXXI_LRS_NATIVE_ARTIFACT_CONTAINER) throw Error();
  // Validate isolation before initializing any of the product's storage clients.
  // Normal NativeInteregoLrsDatabase.ready() tests write authority with a commit.
  // The reader has a read-only pod capability and must never invoke that probe.
  const storage = qaStorage(config,env);
  const authorRead = await storage.reader();
  const {createConfiguredNativeLrsDatabase} = await import('../src/statement-store.js');
  const db = createConfiguredNativeLrsDatabase();
  await confirmHead(config,db.client);
  if (mode === 'preflight') {
    await storage.readEnrollment();
    validateStage(config,Date.now());
    process.stdout.write('{"head":"verified","enrollment":"verified","consentChecked":false}\n');
    return;
  }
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
  const stage = preparePrivateStage(config,{
    nativeFor:(requested:string)=>requested===tenant ? store : null,
    readSection: storage.readSection,
    readPersistedSource:(url:string,type:string,name:string) => {
      if (url !== config.ownPod || type !== 'foxxi:Course' || name !== 'shared-lattice') throw Error();
      return persistedLatticeArtifacts(url,type,name,async (target,init) => {
        if (target !== config.ownPod + 'foxxi-lattice/shared-lattice.holon.json' ||
            (init?.method ?? 'GET') !== 'GET') throw Error();
        return authorRead(target,init);
      });
    },
  });
  if (mode === 'command') {
    const receipt = await stage.command(await input(40_000));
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
