/** Builds docs/applications/pluriverse/index.html: one file, script and style inline, nothing fetched. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Metafile } from 'esbuild';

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

const root = here('../../../');
/** The packages with something in a bundle, by the folder each is installed in. '' is this repository, for what is its own. */
const packagesIn = (meta: Metafile): readonly string[] => [...new Set(Object.values(meta.outputs).flatMap((o) => Object.entries(o.inputs)).flatMap(([file, { bytesInOutput: n }]) => {
  if (n === 0 || file.startsWith('(disabled)')) return [];
  return [/^(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(file)?.[0] ?? ''];
}))].sort();

/**
 * What those who wrote the code in the page ask to have kept with it: each package by name, its copyright line and its terms, read from the licence file it came with.
 * Terms that are word for word the same are given once. A package with no licence file stops the build: nobody has said that it may be handed on.
 */
export function notices(meta: Metafile): string {
  const terms = new Map<string, { readonly who: string[]; readonly text: string }>();
  for (const dir of packagesIn(meta)) {
    const at = join(root, dir), file = readdirSync(at).filter((f) => /^(?:licen[cs]e|copying)(?:\.|$)/i.test(f)).sort()[0];
    if (file === undefined) throw new Error(`${dir} is in the page and has no licence file. Leave it out, or find out on what terms it may be handed on.`);
    const about = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8')) as { readonly name: string; readonly license?: string }, name = dir === '' ? 'Interego, with Pluriverse' : about.name;
    // Without its title and its copyright lines, a licence is its terms. The page is written in plain letters, and a comment may not end early.
    const all = readFileSync(join(at, file), 'utf8').replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\r/g, '').replace(/\*\//g, '* /').split('\n').map((l) => l.trimEnd());
    const by = all.filter((l) => /^\s*copyright\s+(?:\(c\)|\u00a9|\d)/i.test(l)).map((l) => l.trim()), text = all.filter((l) => !by.includes(l.trim()) && !/^\s*(?:the )?mit license(?: \(mit\))?\s*$/i.test(l)).join('\n').trim(), key = text.replace(/\s+/g, ' '), had = terms.get(key);
    const who = `${name} (${about.license ?? 'its licence is below'})${by.length === 0 ? '' : `\n    ${by.join('\n    ')}`}`;
    if (had) had.who.push(who); else terms.set(key, { who: [who], text });
  }
  const said = `This script has in it the code of these packages, each on the terms given under it.\n\n${[...terms.values()].map((t) => `${t.who.join('\n')}\n\n${t.text}`).join('\n\n----\n\n')}`;
  return `/*!\n${said.split('\n').map((l) => (l === '' ? ' *' : ` * ${l}`)).join('\n')}\n */`.replace(/[^\x00-\x7f]/g, (c) => `(U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')})`);
}

/** Left readable on purpose: whoever opens the source can see what the page does. */
export async function renderPage(): Promise<string> {
  const out = await build({
    entryPoints: [here('../web/main.ts')], absWorkingDir: here('../../..'), bundle: true, write: false,
    format: 'iife', platform: 'browser', target: 'es2022', minify: false, legalComments: 'none', charset: 'ascii', metafile: true,
  });
  // Neither of these may stand in a script element as it is: one ends it, the other can hide its end.
  const script = plainText(`${notices(out.metafile)}\n${out.outputFiles[0]?.text ?? ''}`.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').trim());
  return readFileSync(here('../web/page.html'), 'utf8').replace('<!-- script -->', () => `<script>\n${script}\n</script>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = await renderPage();
  writeFileSync(PAGE, html);
  process.stdout.write(`${PAGE} ${Math.round(html.length / 1024)} KB\n`);
}
