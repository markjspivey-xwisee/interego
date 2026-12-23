// What a reach publishes is read back here by Interego's own parsers, not by ours.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { alternateTurtleHref, extractAffordancesFromTurtle, parseTrig } from '@interego/core';
import { parseManifest } from '@interego/solid';

const load = (f: string) => import(new URL(f, import.meta.url).href);
/** The engine and the host are plain .mjs with no declarations, so what comes out of them has no type here. */
type Loose = Awaited<ReturnType<typeof load>>;
const { serve } = await load('../host/server.mjs');
const { modalOf } = await load('../host/turtle.mjs');
const { ACTIONS, NS } = await load('../affordances.mjs');
const { newKey, sign } = await load('../shared/did.mjs');
const { actText } = await load('../shared/chain.mjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eddymoor-rdf-'));
let s: Loose, base = '', R: Loose;
const text = async (p: string) => { const r = await fetch(base + p); expect(r.status, p).toBe(200); return r.text(); };
beforeAll(async () => {
  s = await serve({ data: dir, reaches: [{ slug: 'up', name: 'Up', seed: 'u', past: 9000 }], clock: 1000 }); base = 'http://127.0.0.1:' + s.port; R = s.all[0];
  for (let i = 0; i < 400 && !R.ready; i++) await new Promise(r => setTimeout(r, 50));
}, 40000);
afterAll(async () => { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('a reach, read as Interego reads a pod', () => {
  it('lists every marvel in a manifest the solid client parses', async () => {
    const rows = parseManifest(await text('/r/up/.well-known/context-graphs')) as Loose[];
    expect(rows.length).toBe(R.S.marvels.length + 1);
    expect(R.S.marvels.length).toBeGreaterThan(0);
    for (const row of rows) { expect(['Asserted', 'Hypothetical', 'Counterfactual']).toContain(row.modalStatus); expect(row.trustLevel).toBe('SelfAsserted'); expect(row.facetTypes).toContain('Semiotic'); }
  });
  it('publishes descriptors the core parser reads, with the modal status the world gives', async () => {
    for (const m of R.S.marvels.slice(-4)) {
      const t = await text(`/r/up/marvels/${m.id}.ttl`), doc: Loose = parseTrig(t), subj = doc.subjects.find((x: Loose) => String(x.subject?.value ?? x.subject ?? x.iri).endsWith(`${m.id}.ttl`));
      expect(subj, 'the descriptor is a subject').toBeTruthy();
      expect(t).toContain('iep:modalStatus iep:' + modalOf(R.S, m));
    }
    expect(() => parseTrig(fs.readFileSync(new URL('../ontology/em.ttl', import.meta.url), 'utf8'))).not.toThrow();
  });
  it('turns Hypothetical into Asserted when a person witnesses, and nothing else does', async () => {
    const me = await newKey(true); let n = Date.now();
    const go = async (a: Loose) => { const act = { did: me.did, w: R.id, n: ++n, ...a }; return (await fetch(`${base}/r/up/act`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ act, sig: await sign(me.key, actText(act)) }) })).json() as Promise<Loose>; };
    const m = R.S.marvels.find((x: Loose) => x.st === 'Hypothetical' && x.until > R.S.tick + 60); if (!m) return expect(R.S.marvels.every((x: Loose) => x.st !== 'Asserted'), 'with nobody here, nothing is Asserted').toBe(true);
    expect(await text(`/r/up/marvels/${m.id}.ttl`)).toContain('iep:modalStatus iep:Hypothetical');
    await go({ k: 'arrive', name: 'Idony Overy' });
    Object.assign(R.S.stills[me.did], { x: m.x, y: m.y }); // carried there, to keep the test short
    expect((await go({ k: 'witness', of: m.id })).why).toBeNull();
    const t = await text(`/r/up/marvels/${m.id}.ttl`);
    expect(t).toContain('iep:modalStatus iep:Asserted'); expect(t).toContain(`em:witnessedBy <${me.did}>`);
  });
  it('declares its acts as affordances the core extractor finds, each with a target', async () => {
    const found = extractAffordancesFromTurtle(await text('/door/up/api')) as Loose[];
    for (const a of ACTIONS) expect(JSON.stringify(found), a.verb).toContain(NS + a.cls);
    expect(found.length).toBe(ACTIONS.length);
  });
});
describe('the vocabulary', () => {
  const ttl = fs.readFileSync(new URL('../ontology/em.ttl', import.meta.url), 'utf8');
  it('is published byte for byte where its IRI points', () => {
    expect(fs.readFileSync(new URL('../../../docs/applications/eddymoor/em.ttl', import.meta.url), 'utf8')).toBe(ttl);
  });
  it('has a page at that IRI which leads a machine to the Turtle, a reader to every term, and has not drifted', async () => {
    const html = fs.readFileSync(new URL('../../../docs/applications/eddymoor/em.html', import.meta.url), 'utf8');
    expect(alternateTurtleHref(html)).toBe('em.ttl');
    const declared = [...ttl.matchAll(/^em:([A-Za-z_]\w*) a owl:/gm)].map(m => String(m[1])).sort();
    expect([...html.matchAll(/ id="([^"]+)"/g)].map(m => String(m[1])).sort()).toEqual(declared);
    expect(html, 'run node --import tsx applications/eddymoor/ontology/page.mjs').toBe((await load('../ontology/page.mjs')).page(ttl));
  });
  it('declares every em: term the host writes, and declares none it does not', async () => {
    const said = [await text('/r/up/about.ttl'), await text('/door/up/api'), ...await Promise.all(R.S.marvels.map((m: Loose) => text(`/r/up/marvels/${m.id}.ttl`))), await text('/door/up'), fs.readFileSync(new URL('../host/turtle.mjs', import.meta.url), 'utf8')].join('\n').replaceAll(NS, 'em:').replaceAll('${NS}', 'em:');
    const used = new Set([...said.matchAll(/(?<![\w-])em:([A-Za-z_][\w]*)/g)].map(m => String(m[1]))), declared = new Set([...ttl.matchAll(/^em:([A-Za-z_]\w*) a owl:/gm)].map(m => String(m[1])));
    expect([...used].filter(t => !declared.has(t))).toEqual([]);
    expect([...declared].filter(t => !used.has(t) && !['Lantern', 'Pool', 'Bell', 'Well', 'Cairn', 'Gate'].includes(t))).toEqual([]);
  });
});
