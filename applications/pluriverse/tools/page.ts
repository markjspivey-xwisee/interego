/** Builds docs/applications/pluriverse/index.html: one file, script and style inline, nothing fetched. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));
export const PAGE = here('../../../docs/applications/pluriverse/index.html');

/** Left readable on purpose: whoever opens the source can see what the page does. */
export async function renderPage(): Promise<string> {
  const out = await build({
    entryPoints: [here('../web/main.ts')], absWorkingDir: here('../../..'), bundle: true, write: false,
    format: 'iife', platform: 'browser', target: 'es2022', minify: false, legalComments: 'none', charset: 'ascii',
  });
  // Neither of these may stand in a script element as it is: one ends it, the other can hide its end.
  const script = (out.outputFiles[0]?.text ?? '').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').trim();
  return readFileSync(here('../web/page.html'), 'utf8').replace('<!-- script -->', () => `<script>\n${script}\n</script>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = await renderPage();
  writeFileSync(PAGE, html);
  process.stdout.write(`${PAGE} ${Math.round(html.length / 1024)} KB\n`);
}
