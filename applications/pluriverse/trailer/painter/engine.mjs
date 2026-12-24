/* eslint-disable no-console -- a command-line script: what it prints is its answer */
// Where everything is. All that touches the engine goes through ENGINE: the folder this trailer lies in, or PLV_ENGINE=/path/to/applications/pluriverse for another build.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RIG = path.dirname(fileURLToPath(import.meta.url)), TRAILER = path.dirname(RIG), BUILD = path.join(TRAILER, 'build');
export const ENGINE = process.env.PLV_ENGINE ?? path.dirname(TRAILER);
/** The built page, which shot 04 films. */
export const PAGE = process.env.PLV_PAGE ?? path.join(ENGINE, '../../docs/applications/pluriverse/index.html');
process.env.PLV_FILM ??= path.join(BUILD, 'painter/film.node');
/** Where the tools are installed that the engine itself is built with: the nearest node_modules above it that has them, else above this folder. */
export const TOOLS = (() => { for (const from of [ENGINE, RIG]) for (let d = from; d !== path.dirname(d); d = path.dirname(d)) if (fs.existsSync(path.join(d, 'node_modules/esbuild'))) return d; throw new Error('esbuild is not installed: run npm ci at the root of the repository.'); })();
const need = createRequire(path.join(TOOLS, 'package.json'));
export const tool = (name) => need(name);
/** Chromium: CHROMIUM=/path/to/it, or the headless one in PLAYWRIGHT_BROWSERS_PATH, or the one Playwright brings. */
export const chromium = (args = []) => { const at = [process.env.CHROMIUM, process.env.PLAYWRIGHT_BROWSERS_PATH && path.join(process.env.PLAYWRIGHT_BROWSERS_PATH, 'chromium_headless_shell')].find((p) => p && fs.existsSync(p)); return tool('playwright').chromium.launch({ ...(at ? { executablePath: at } : {}), args }); };
/** What Chromium needs to draw WebGL2 on the processor. */
export const SOFT = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
/** The Loom paints its islands for a page that has to be quick. For film the fineness it calls `high` can be set (shot.loom.fine); nothing else about it is touched. */
const fineLoom = { name: 'loom', setup(b) { b.onLoad({ filter: /\/web\/loom\.ts$/ }, (a) => { const t = fs.readFileSync(a.path, 'utf8'), was = /high: (\[[^\]]*\]) \}/; if (!was.test(t)) console.error('note: web/loom.ts no longer says how fine it paints where the rig looks for it; its islands are as the page has them.'); return { contents: t.replace(was, 'get high() { return globalThis.PLV_LOOM_FINE ?? $1; } }'), loader: 'ts' }; }); } };
/** Bundles a file of the rig with the engine in it. PLV/ is the engine. */
export async function bundle(entry, o = {}) {
  const r = await tool('esbuild').build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node', target: 'es2022', absWorkingDir: TOOLS, logLevel: 'error', tsconfigRaw: '{}', nodePaths: [path.join(TOOLS, 'node_modules')], alias: { PLV: ENGINE }, plugins: [fineLoom], sourcemap: 'inline', sourcesContent: false, banner: { js: "import { createRequire as cr__ } from 'node:module'; const require = cr__(import.meta.url);" }, ...o });
  return r.outputFiles[0].text;
}
/** Builds the rig's stage, with the engine in it, into one file, and says which. The name is the hash of what is in it. */
export async function stageFile(entry = path.join(RIG, 'src/main.ts')) {
  const dir = path.join(BUILD, 'painter/built'); fs.mkdirSync(dir, { recursive: true });
  const text = await bundle(entry), crypto = await import('node:crypto'), name = path.join(dir, crypto.createHash('sha256').update(text).digest('hex').slice(0, 16) + '.mjs');
  if (!fs.existsSync(name)) { fs.writeFileSync(name + '.' + process.pid, text); fs.renameSync(name + '.' + process.pid, name); }
  return name;
}
/** The same, opened. */
export const stage = async (entry) => import(pathToFileURL(await stageFile(entry)).href);
