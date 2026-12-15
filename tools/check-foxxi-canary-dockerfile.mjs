import { readFile, writeFile } from 'node:fs/promises';
const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const base = await read('../deploy/Dockerfile.foxxi-bridge');
const offline = 'RUN --network=none node tools/smoke-foxxi-container.mjs';
const live = 'CMD ["npx", "tsx", "applications/foxxi-content-intelligence/bridge/server.ts"]';
for (const expected of [offline, live]) {
  if (base.split(expected).length !== 2) throw new Error('Production Dockerfile changed; review canary substitutions');
}
const upperStart = '# The pinned upper-ontology sources, already verified on the runner.';
const runtimeStart = 'EXPOSE 6080';
const upper = base.indexOf(upperStart);
const runtime = base.indexOf(runtimeStart, upper);
const cut = base.slice(upper, runtime);
if (upper < 0 || runtime <= upper || !cut.includes('FROM scratch AS upper-seed') ||
    !cut.includes('FROM bridge-base AS i2idlx-builder') ||
    !cut.includes('FROM bridge-base AS runtime') ||
    (cut.match(/^COPY --from=i2idlx-builder /gm) ?? []).length !== 3) {
  throw new Error('Production glossary packaging changed; review canary exclusions');
}
const fixtureBase = base.slice(0, upper) +
  '# The no-domain synthetic SCORM/SQLite canary does not build or validate native I2IDLX assets.\n' +
  'FROM bridge-base AS runtime\n\n' + base.slice(runtime);
const canary = '# Generated canary counterpart: node tools/check-foxxi-canary-dockerfile.mjs --write\n' + fixtureBase
  .replace(offline, '# Railway rejects RUN --network=none. The guarded startup runs loopback-only default-off and native checks.')
  .replace(live, 'CMD ["sh", "tools/foxxi-railway-canary-start.sh"]');
const target = '../deploy/Dockerfile.foxxi-bridge-canary';
if (process.argv.includes('--write')) await writeFile(new URL(target, import.meta.url), canary);
else if (await read(target) !== canary) throw new Error('Canary Dockerfile differs from reviewed production counterpart');
console.log('Foxxi canary Dockerfile exact counterpart verified; production offline build check preserved.');
