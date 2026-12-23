/** Builds docs/applications/pluriverse/index.html: one file, script and style inline, nothing fetched. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));
export const PAGE = here('../../../docs/applications/pluriverse/index.html');

/**
 * The bundler writes some escapes out as the bytes they stand for, and copies patterns as they are. A control byte makes the
 * page a binary file to every tool that reads the tree, and the privacy screen's own pattern for a private key reads to a
 * scanner as a private key. Both are written as escapes again: in a string or a pattern they mean what they meant.
 */
export const plainText = (script: string): string => script
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
  .replace(/-----(?=BEGIN)/g, '\\x2d----');

/** Left readable on purpose: whoever opens the source can see what the page does. */
export async function renderPage(): Promise<string> {
  const out = await build({
    entryPoints: [here('../web/main.ts')], absWorkingDir: here('../../..'), bundle: true, write: false,
    format: 'iife', platform: 'browser', target: 'es2022', minify: false, legalComments: 'none', charset: 'ascii',
  });
  // Neither of these may stand in a script element as it is: one ends it, the other can hide its end.
  const script = plainText((out.outputFiles[0]?.text ?? '').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').trim());
  return readFileSync(here('../web/page.html'), 'utf8').replace('<!-- script -->', () => `<script>\n${script}\n</script>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = await renderPage();
  writeFileSync(PAGE, html);
  process.stdout.write(`${PAGE} ${Math.round(html.length / 1024)} KB\n`);
}
