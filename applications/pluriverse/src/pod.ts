/** A universe as Interego descriptors: what is published to a pod, and how it is read back. */
import { escapeTurtleLiteral, parseTrig, turtleIriRef } from '@interego/core/rdf';
import { Refusal, by, canonical, didKey, sha256, uniq } from './bytes.js';
import type { Bundle, Commit, Fact, Head, Hex, Id, Paradox, Pubkey, UniverseId } from './types.js';
import type { Store } from './store.js';
import { readBundle } from './fed.js';
import { inside, viewOf } from './view.js';

export const PLV_NS = 'https://markjspivey-xwisee.github.io/interego/applications/pluriverse/plv#';
export const PLV_IRI = 'https://markjspivey-xwisee.github.io/interego/applications/pluriverse/plv';
/** Where the lattice names its nodes. A name, the same everywhere, and nothing is fetched from it here. */
const LATTICE = 'https://relay.interego.xwisee.com/ns/pgsl/atom/';
/** Interego's own words for how sure a claim is. */
const MODES = 'https://markjspivey-xwisee.github.io/interego/ns/iep#';
/** How many of one sort are described in full. The counts always give the whole number, and the bundle has them all. */
const MANY = 40;
/** What a relay takes in one request, with room for what carries it. */
const ROOM = 4_000_000;

/** urn:plv:universe:<id>. Shared by everyone who speaks of that universe. */
export function universeIri(u: UniverseId): string { return `urn:plv:universe:${u}`; }
/** urn:plv:head:<universe>:<keeper>: one graph per keeper, so nobody's head supersedes another's. */
export function headIri(h: Head): string { return `urn:plv:head:${h.u}:${h.by}`; }
const commitIri = (id: Hex): string => `urn:plv:commit:${id}`;
/**
 * The commit as an atom of the content-addressed lattice, by the same formula @interego/pgsl uses. The atom holds the commit's canonical body, the text its id
 * is the hash of and its author signed; so whoever has the atom can check the id, and the same commit is the same atom on every pod.
 */
export function latticeIri(c: Commit): string {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (k !== 'id' && k !== 'sig') body[k] = v;
  return LATTICE + sha256(`atom:${canonical(body)}`).slice(0, 40);
}

const iri = (s: string): string => { const r = turtleIriRef(s); if (r === null) throw new Refusal('no-address', `${s.slice(0, 60)} cannot be an address.`, 'Report this: nothing the engine names should be able to get here.'); return r; };
/** Half of a letter that needs two cannot be written in UTF-8. In the bundle JSON spells it out; in what only describes it, it is marked as lost. */
const words = (s: string): string => `"${escapeTurtleLiteral(s.replace(/\p{Surrogate}/gu, '\ufffd'))}"`;
type Line = readonly [predicate: string, ...objects: readonly string[]];
const node = (s: string, type: string, lines: readonly Line[]): string => `${iri(s)} a ${type}${lines.filter((l) => l.length > 1).map(([p, ...o]) => ` ;\n  ${p} ${o.join(', ')}`).join('')} .\n`;
const some = (p: string, v: string | undefined): Line => (v === undefined || v === '' ? [p] : [p, words(v)]);

/** A universe in Turtle: charter, heads, counts, open paradoxes, and the signed bundle as canonical JSON. The JSON is what was signed; the Turtle describes it. */
export function universeTurtle(store: Store, u: UniverseId): string {
  const c = store.charters.get(u);
  if (!c) throw new Refusal('unknown-universe', 'This device has not met that universe.', 'Take it in first, or choose one from the Loom.');
  const tips = store.heads(u);
  if (tips.length === 0) throw new Refusal('nothing-here', `Nothing of ${c.name} has reached this device yet, only its name.`, 'Ask whoever sent it for the rest.');
  const b = store.bundle([u]), view = viewOf(store, u), say = inside(view).words, me = universeIri(u), voices = new Set<Pubkey>([...c.keepers, c.by]), claims = new Map<string, Fact>();
  const voice = (k: Pubkey): string => { voices.add(k); return iri(didKey(k)); }, claimIri = (k: string): string => `urn:plv:claim:${k}`, placeIri = (id: Id): string => `urn:plv:place:${u}:${id}`;
  const paradoxIri = (p: Paradox): string => `urn:plv:paradox:${p.id}`;
  const open = view.open.slice(0, MANY), runs = b.commits.filter((x) => x.play?.u === u), kept = runs.slice(-MANY);
  const kinds = view.facts.filter((f) => f.p === 'kind' && f.o === 'place' && f.m === 'Asserted' && f.in === undefined), places = uniq([...kinds.map((f) => f.s), ...kept.map((x) => x.play?.place ?? '')]);
  for (const p of open) for (const k of p.facts) { const f = view.fact(k); if (f) claims.set(k, f); }

  const parts: string[] = [];
  // Parentage is said in this vocabulary's own words, which it places under PROV's: a relay copies some of PROV's into the part it leaves unsealed.
  parts.push(node(me, 'plv:Universe', [
    ['dct:conformsTo', iri(`${PLV_NS}UniverseShape`)],
    ['dct:title', words(c.name)], some('dct:description', c.why),
    ['plv:began', { root: 'plv:Root', fork: 'plv:Fork', converge: 'plv:Convergence' }[c.how]],
    ['plv:from', ...uniq((c.from ?? []).map((f) => iri(universeIri(f.u))))], ['plv:leftAt', ...uniq((c.from ?? []).flatMap((f) => f.heads.map((h) => iri(commitIri(h)))))],
    ['plv:founder', voice(c.by)], ['plv:keeper', ...c.keepers.map(voice)], ['plv:quorum', String(c.quorum)], ['plv:keysArePublic', String(c.public === true)],
    ['plv:head', ...uniq(b.heads.map((h) => iri(headIri(h))))], ['plv:standsAt', ...tips.map((h) => iri(commitIri(h)))],
    ['plv:commits', String(b.commits.length)], ['plv:missing', String(store.missing(u).length)], ['plv:voices', String(new Set(b.commits.map((x) => x.author)).size)], ['plv:claims', String(view.facts.length)],
    ['plv:openParadoxes', String(view.open.length)], ['plv:heldParadoxes', String(view.paradoxes.filter((p) => p.held).length)], ['plv:asks', String(view.asks.length)], ['plv:playthroughs', String(runs.length)],
    ['plv:viewHash', words(view.hash)],
    ['plv:openParadox', ...open.map((p) => iri(paradoxIri(p)))], ['plv:place', ...places.map((p) => iri(placeIri(p)))], ['plv:playthrough', ...kept.map((x) => iri(`urn:plv:run:${x.id}`))],
    ['plv:bundle', words(canonical(b))],
  ]));
  // A keeper may have spoken from two places at once. Both are one keeper's word on one universe, so both are in one graph.
  for (const who of uniq(b.heads.map((h) => h.by))) {
    const theirs = b.heads.filter((h) => h.by === who), first = theirs[0];
    if (first) parts.push(node(headIri(first), 'plv:Head', [['plv:headOf', iri(me)], ['plv:signedBy', voice(who)], ['plv:includes', ...uniq(theirs.flatMap((h) => h.heads)).map((h) => iri(commitIri(h)))], ['plv:seq', String(theirs.reduce((n, h) => Math.max(n, h.seq), 0))]]));
  }
  for (const id of uniq([...tips, ...kept.map((x) => x.id)])) {
    const x = store.commits.get(id) as Commit;
    parts.push(node(commitIri(id), 'plv:Commit', [['plv:id', words(id)], ['plv:signedBy', voice(x.author)], ['plv:parent', ...x.parents.map((p) => iri(commitIri(p)))], some('plv:note', x.note), ['plv:atom', iri(latticeIri(x))]]));
  }
  for (const p of open) parts.push(node(paradoxIri(p), 'plv:Paradox', [['plv:paradoxKind', words(p.kind)], ['plv:says', words(p.says)], some('plv:about', p.about === undefined ? undefined : say.name(p.about)), ['plv:between', ...p.facts.filter((k) => claims.has(k)).map((k) => iri(claimIri(k)))]]));
  for (const [k, f] of [...claims].sort((x, y) => by(x[0], y[0]))) parts.push(node(claimIri(k), 'plv:Claim', [
    ['plv:says', words(say.claim(f))], ['plv:subject', words(f.s)], ['plv:predicate', words(f.p)], ['plv:value', words(canonical(f.o))], ['plv:modality', iri(MODES + f.m)],
    some('plv:scope', f.in), ...(typeof f.t?.[0] === 'number' ? [['plv:fromYear', String(f.t[0])] as const] : []), ...(typeof f.t?.[1] === 'number' ? [['plv:untilYear', String(f.t[1])] as const] : []), ['plv:saidBy', ...f.who.map(voice)],
  ]));
  for (const id of places) parts.push(node(placeIri(id), 'plv:Place', [['dct:title', words(say.name(id))], ['plv:entity', words(id)]]));
  for (const x of kept) if (x.play) parts.push(node(`urn:plv:run:${x.id}`, 'plv:Playthrough', [['plv:keptIn', iri(commitIri(x.id))], ['plv:playedAt', iri(placeIri(x.play.place))], ['plv:year', String(x.play.year)], ['plv:ticks', String(x.play.ticks)], ['plv:engine', words(x.play.engine)], ['plv:beganAs', words(x.play.from)], ['plv:endedAs', words(x.play.to)]]));
  for (const k of uniq(voices)) parts.push(node(didKey(k), 'plv:Voice', [['plv:key', words(k)]]));

  return `# A universe, described. What its people signed is the JSON under plv:bundle: check that, and believe the rest as far as you believe whoever wrote this.\n`
    + `# The words are explained at ${PLV_IRI}\n`
    + `@prefix plv: ${iri(PLV_NS)} .\n@prefix dct: ${iri('http://purl.org/dc/terms/')} .\n\n${parts.join('\n')}`;
}
/**
 * Arguments for the `publish_context` tool of an Interego relay. Always visibility 'private', never share_with: left out, a relay's default is 'shared', which
 * seals to every agent on the pod. The relay does the sealing, so it can read what passes; that is not end to end. The universe id and the keeper's key stay
 * readable in the graph's address, so the name, the why and any summary go inside the graph only.
 *
 * `me` is the keeper whose graph this is. Someone who keeps nothing of it, or did not say, gets a copy under its founder's address, or under that of whichever keeper has spoken.
 *
 * A keeper writes at one address from every device, and what is written last stands there alone. So whoever publishes asks for the head there first (get_current_head), takes in
 * what it holds, and gives its cid as `if_match`. Where there is none yet, or several, no cid can say so, and it names what it has read: see findPod in web/host.ts.
 *
 * It says of itself that it is hypothetical. A relay that is told nothing writes down that all of it is held to be so, and this is a world somebody made up.
 */
export function publishArgs(store: Store, u: UniverseId, me?: Pubkey): Record<string, unknown> {
  const graph_content = universeTurtle(store, u), heads = store.headsBy(u), whose = [me, store.charters.get(u)?.by, ...[...heads.keys()].sort(by)].find((k) => k !== undefined && heads.has(k)), head = whose === undefined ? undefined : heads.get(whose)?.[0];
  if (!head) throw new Refusal('nothing-here', 'Nobody who keeps that universe has said where it stands.', 'Ask whoever sent it for the rest.');
  const args = { graph_iri: headIri(head), graph_content, visibility: 'private', modal_status: 'Hypothetical' };
  if (new TextEncoder().encode(JSON.stringify(args)).length > ROOM) throw new Refusal('too-large', 'This universe is larger than a relay takes in one piece.', 'Copy it as text and keep that, or begin a clean copy that holds only what still stands.');
  return args;
}
/**
 * The same, saying which versions it comes in the place of, each by its address. A relay lifts that out of the content, and told not to look for others
 * (`auto_supersede_prior: false`) puts nothing out of sight but these: what somebody else wrote there meanwhile stays.
 */
export function inPlaceOf(args: Record<string, unknown>, urls: readonly string[]): Record<string, unknown> {
  return urls.length === 0 ? args : { ...args, graph_content: `${String(args['graph_content'])}\n@prefix iep: ${iri(MODES)} .\n${iri(String(args['graph_iri']))} iep:supersedes ${urls.map(iri).join(', ')} .\n` };
}
/** The bundle inside published content, or inside what was made for a pod's publish tool, or null. Untrusted until ingested. */
export function bundleIn(content: string): Bundle | null {
  try {
    const made: unknown = content.trimStart().startsWith('{') && content.includes('"graph_content"') ? JSON.parse(content) : null, graph = typeof made === 'object' && made !== null && 'graph_content' in made && typeof made.graph_content === 'string' ? made.graph_content : content;
    for (const s of parseTrig(graph).subjects) for (const [p, os] of s.properties) if (p === `${PLV_NS}bundle`) for (const o of os) if (o.kind === 'literal') return readBundle(o.value);
  } catch { /* Sealed to somebody else, or never one of ours. */ }
  return null;
}
