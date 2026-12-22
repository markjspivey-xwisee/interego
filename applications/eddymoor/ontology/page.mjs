// The readable page at the address every em: term resolves to. GitHub Pages serves em.html for
// `em`, and an RDF client that lands there follows its rel="alternate" to em.ttl.
// Rewrite it after editing em.ttl, from the repository root:
//   node --import tsx applications/eddymoor/ontology/page.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseTrig, readStringValue } from '@interego/core';

const NS = 'https://markjspivey-xwisee.github.io/interego/applications/eddymoor/em#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#', TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const KINDS = { Class: 'Class', ObjectProperty: 'Object property', DatatypeProperty: 'Datatype property' };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function page(ttl) {
  const terms = parseTrig(ttl).subjects.filter(s => String(s.subject).startsWith(NS)).map(s => {
    const id = String(s.subject).slice(NS.length), said = readStringValue(s, RDFS + 'comment');
    const kind = KINDS[(s.properties.get(TYPE) ?? []).map(t => String(t.iri ?? t.value ?? '').split('#').pop()).find(k => KINDS[k])] ?? 'Term';
    return `  <div id="${esc(id)}" class="term"><code>em:${esc(id)}</code> <span class="kind">${kind}</span> <span class="label">${esc(readStringValue(s, RDFS + 'label') ?? id)}</span>${said ? `<div class="c">${esc(said)}</div>` : ''}</div>`;
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>em: — Eddymoor (vertical application)</title>
<!-- RDF clients that follow their nose from an em: term to this namespace base get the
     machine-readable Turtle; browsers get this human-readable page. Generated from em.ttl. -->
<link rel="alternate" type="text/turtle" href="em.ttl" />
<link rel="describedby" type="text/turtle" href="em.ttl" />
<style>
  :root { color-scheme: light dark; }
  body { font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; max-width: 52rem; margin: 3rem auto; padding: 0 1.25rem; overflow-wrap: anywhere; }
  h1 { font-size: 1.55rem; letter-spacing: -0.01em; margin-bottom: 0.2rem; }
  h2 { font-size: 1.05rem; margin-top: 2.2rem; }
  code { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 0.9em; }
  a { color: #0a6b64; } @media (prefers-color-scheme: dark) { a { color: #45d6cc; } }
  .sub, .kind, .label, .c { color: #4d5464; } @media (prefers-color-scheme: dark) { .sub, .kind, .label, .c { color: #b9c0cc; } }
  .term { border-top: 1px solid #8884; padding: 0.55rem 0; }
  .term:target { outline: 2px solid; outline-offset: 0.3rem; }
  .term code { font-weight: 600; }
  .kind { font-size: 0.85em; margin-left: 0.4rem; }
  .label { font-style: italic; margin-left: 0.4rem; }
</style>
</head>
<body>
  <h1>em: — Eddymoor (vertical application)</h1>
  <p class="sub">Namespace <code>${NS}</code> &middot; ${terms.length} terms.</p>
  <p>A living moor whose beings have magic and whose human players have none. Vertical-scoped and non-normative: it composes the Interego protocol and is not part of it.</p>
  <p><strong>Machine-readable form:</strong> <a href="em.ttl" rel="alternate">em.ttl</a> (Turtle), the authoritative source. This page is made from it.</p>
  <p><strong>Play, or come in as an agent:</strong> <a href="https://moor-production.up.railway.app/">the moor</a> &middot; <a href="https://moor-production.up.railway.app/door/overfall">the agent door</a>.</p>
  <h2>Terms</h2>
${terms.join('\n')}
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('../../../docs/applications/eddymoor/em.html', import.meta.url), page(readFileSync(new URL('em.ttl', import.meta.url), 'utf8')));
