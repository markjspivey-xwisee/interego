/** Founding, forking, converging and carrying between universes. */
import { Refusal, by, grammarCommit, makeCharter, makeCommit, makeHead, newKeys, short, uniq, visitorId } from './bytes.js';
import type { Bundle, Cause, Charter, Commit, Driver, Dot, Fact, Hex, Id, Keys, Law, Op, Paradox, PlayRecord, Preview, Pubkey, Say, UniverseId, View, World } from './types.js';
import type { Store } from './store.js';
import { join } from './store.js';
import { FORM, GRAMMAR, LIMITS, PREDICATES, WORLD, isRef } from './vocab.js';
import { inside, readable, sameVal, stillSaid, viewOf } from './view.js';
import { canon } from './lens.js';
import { compile, lookSaid } from './place.js';
import { walks } from './quests.js';
import { middle, nearest, open, reach } from './ground.js';
import { STANDS, accountOf, again, backers, lapse, worldOf } from './settle.js';
export { Refusal } from './bytes.js';

export interface SayMeta {
  readonly note?: string; readonly cause?: Cause; readonly driver?: Driver; readonly director?: Pubkey; readonly play?: PlayRecord; readonly links?: Commit['links'];
  /** Further parents: heads whose sayings these ops name. What you say of a world you walked rests on where that world stood. */
  readonly also?: readonly Hex[];
}
type Links = NonNullable<Commit['links']>;

const known = (store: Store, u: UniverseId): Charter => {
  const c = store.charters.get(u);
  if (!c) throw new Refusal('unknown-universe', 'This device has not met that universe.', 'Take it in first, or choose one from the Loom.');
  return c;
};
const standing = (store: Store, u: UniverseId): readonly Hex[] => {
  const at = store.heads(u);
  if (at.length === 0) throw new Refusal('nothing-here', `Nothing of ${known(store, u).name} has reached this device yet, only its name.`, 'Ask whoever sent it for the rest.');
  return at;
};
/** Adds what this module made. It was checked when it was made, so a refusal here means the store itself will not have it. Whoever begins again what they once let go of wants it. */
const add = (store: Store, b: Partial<Bundle>): void => { for (const c of b.charters ?? []) store.forgotten.delete(c.id); const r = store.ingest(b).refused[0]; if (r) throw new Refusal('not-taken', r.why, r.next); };
const salted = (salt: string | undefined): string => salt ?? newKeys('salt').pub.slice(0, 32);
const parts = <T>(xs: readonly T[], n: number): (readonly T[])[] => { const out: (readonly T[])[] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

/** A new universe over the grammar commit and nothing else. */
export function found(store: Store, keys: Keys, o: { readonly name: string; readonly why?: string; readonly keepers?: readonly Pubkey[]; readonly quorum?: number; readonly salt?: string; readonly public?: true }): Charter {
  const g = grammarCommit(), charter = makeCharter({ name: o.name, keepers: uniq([...(o.keepers ?? []), keys.pub]), quorum: o.quorum ?? 1, how: 'root', salt: salted(o.salt), ...(o.why !== undefined ? { why: o.why } : {}), ...(o.public ? { public: o.public } : {}) }, keys);
  add(store, { charters: [charter], commits: [g], heads: [makeHead({ u: charter.id, heads: [g.id], seq: 0 }, keys)] });
  return charter;
}
/** A universe that shares all of another's past up to `at` (its heads by default) and nothing after. To go back, fork from an earlier moment: nothing said is ever taken out. */
export function fork(store: Store, keys: Keys, u: UniverseId, o: { readonly name: string; readonly why?: string; readonly at?: readonly Hex[]; readonly salt?: string; readonly public?: true }): Charter {
  const c = known(store, u), now = standing(store, u), at = o.at === undefined ? now : store.frontier(o.at);
  if (at.length === 0) throw new Refusal('no-moment', 'A branch has to leave from some moment.', 'Name one, or leave it out to branch from now.');
  for (const h of at) if (!now.some((x) => store.before(h, x))) throw new Refusal('not-its-past', `That moment is not in the past of ${c.name}.`, `Choose one of the knots on the strand of ${c.name}.`);
  const charter = makeCharter({ name: o.name, keepers: [keys.pub], quorum: 1, how: 'fork', from: [{ u, heads: at }], salt: salted(o.salt), ...(o.why !== undefined ? { why: o.why } : {}), ...(o.public ? { public: o.public } : {}) }, keys);
  add(store, { charters: [charter], heads: [makeHead({ u: charter.id, heads: at, seq: 0 }, keys)] });
  return charter;
}
/** Whether this key can move this universe. Nobody can move one that is held still. */
export function keeps(store: Store, pub: Pubkey, u: UniverseId): boolean { return !store.sealed(u) && (store.charters.get(u)?.keepers.includes(pub) ?? false); }

const named = (o: Op): readonly Dot[] => (o.op === 'hold' || o.op === 'ratify' ? o.dots : o.over ?? []);
/** Commits on a universe you keep and adds your head. Parents are frontier(heads(u) + also). Throws a Refusal if you do not keep it. */
export function say(store: Store, keys: Keys, u: UniverseId, ops: readonly Op[], meta: SayMeta = {}): Commit {
  const c = known(store, u);
  if (store.sealed(u)) throw new Refusal('sealed', 'This world came with the page. Its keys are public, so nobody can move it.', 'Fork it: your branch shares all of its past, and moves.');
  if (!keeps(store, keys.pub, u)) throw new Refusal('not-yours', `You do not keep ${c.name}, so you cannot change it.`, 'Fork it, and change the branch.');
  const { also = [], links = [], ...rest } = meta, own = standing(store, u);
  for (const h of also) if (!store.commits.has(h)) throw new Refusal('unknown-commit', `Nobody here holds the commit ${h.slice(0, 12)}.`, 'Take in the history it belongs to first.');
  let parents = store.frontier([...own, ...also]);
  if (ops.length === 0 && meta.play === undefined && links.length === 0 && parents.length < 2 && parents.every((h) => own.includes(h))) throw new Refusal('nothing-said', 'That says nothing new.', 'Say something, or leave it.');
  const past = store.closure(parents), grammar = grammarCommit().id;
  for (const o of ops) for (const d of named(o)) {
    const at = d.slice(0, 64);
    if (at === grammar && o.op !== 'hold') throw new Refusal('the-grammar', 'The laws every world shares cannot be taken back or replaced.', 'Say a law of your own beside them.');
    // It would change nothing here, and whoever said it would think it had.
    if (!past.has(at)) throw new Refusal('not-in-its-past', `That names a saying ${c.name} has not heard: ${d.slice(0, 12)}.`, 'Name the history it comes from in `also`, or converge with it first.');
    if (store.commits.get(at)?.ops[Number(d.slice(65))] === undefined) throw new Refusal('no-such-saying', `There is no such saying: ${d.slice(0, 12)}${d.slice(64)}.`, 'Look at the world again.');
  }
  // Which side is whose, so that a strand can be told from what flowed into it.
  const theirs = also.length === 0 ? [] : store.frontier(also).filter((h) => !own.some((x) => store.before(h, x)));
  const joined: Links = theirs.length === 0 ? [] : [...own.map((to) => ({ rel: 'extends' as const, to })), ...theirs.map((to) => ({ rel: 'merges' as const, to }))];
  const cites = [...links, ...joined.filter((j) => !links.some((l) => l.rel === j.rel && l.to === j.to))].slice(0, LIMITS.over), knit: Commit[] = [];
  while (parents.length > LIMITS.parents) {
    // More strands than one knot can hold: tie them in bunches first.
    const ties = parts(parents, LIMITS.parents).map((p) => (p.length === 1 ? p[0] as Hex : (knit.push(makeCommit({ parents: p, ops: [], note: 'Strands tied together.' }, keys)), (knit[knit.length - 1] as Commit).id)));
    parents = uniq(ties);
  }
  const commit = makeCommit({ parents, ops, ...rest, ...(cites.length > 0 ? { links: cites } : {}) }, keys);
  add(store, { commits: [...knit, commit], heads: [makeHead({ u, heads: [commit.id], seq: store.nextSeq(u) }, keys)] });
  return commit;
}

const less = <T extends { readonly k: string }>(a: readonly T[], b: View): readonly T[] => a.filter((f) => !b.fact(f.k));
const hard = (v: View): readonly Paradox[] => v.paradoxes.filter((p) => !p.soft);
const COUNT = ['no names', 'one name', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** Whose names each account of a dispute would gain or lose. `me`: who is told of it. */
function namesOver(a: View, b: View, me: Id | undefined): Preview['names'] {
  const w = inside(b).words, out: Preview['names'][number][] = [], seen = new Set<string>(), met = (who: Id): boolean => !b.of(who, 'state').some((f) => f.m === 'Asserted' && f.in === undefined && f.o === 'unmet');
  for (const p of hard(b)) for (const k of p.facts) {
    const f = b.fact(k);
    if (!f || f.m !== 'Asserted' || p.about === undefined || f.s !== p.about || seen.has(k)) continue;
    seen.add(k);
    const was = (backers(a, f.s).get(k) ?? []).filter(met), now = (backers(b, f.s).get(k) ?? []).filter(met), come = now.filter((x) => !was.includes(x)), go = was.filter((x) => !now.includes(x));
    if (come.length + go.length === 0) continue;
    const it = accountOf(b, f, now.filter((x) => x !== me)), will = `${it} will have ${COUNT[now.length] ?? String(now.length)}`, list = (xs: readonly Id[]): string => w.capital(xs.map((x) => (x === me ? 'your name' : `the name of ${w.name(x)}`)).sort((x, y) => Number(y === 'your name') - Number(x === 'your name')).join(' and '));
    out.push({ on: f.s, fact: k, come, go, count: now.length, says: `${come.length > 0 ? `${list(come)} ${come.length > 1 ? 'come' : 'comes'} with it${go.length > 0 ? `, and ${list(go).replace(/^\w/, (c) => c.toLowerCase())} ${go.length > 1 ? 'do' : 'does'} not stay` : ''}` : `${list(go)} ${go.length > 1 ? 'do' : 'does'} not stay, since one of the two has let go of it`}: ${will}.` });
  }
  return out;
}
/** The present year a world gives, where it gives one and no other. */
const nowOf = (v: View): number | undefined => { const ys = [...new Set(v.of(WORLD, 'now').flatMap((f) => (f.m === 'Asserted' && f.in === undefined && typeof f.o === 'number' ? [f.o] : [])))]; return ys.length === 1 ? ys[0] : undefined; };
/**
 * What it would mean for a world, as it is in `a`, to allow something asked for in `b`. Null: nothing at all, since it speaks only of what that world has no word of. Undefined: what is
 * asked says so already. Whatever touches the world itself, or a word that every world has, is never nothing.
 */
function bearing(a: View, b: View, o: Op | undefined): string | null | undefined {
  const w = inside(b).words, here = (s: Id): boolean => s === WORLD || inside(b).find(s) === WORLD || a.of(s).length + a.to(s).length > 0, of = (xs: readonly Id[]): string => { const names = uniq(xs.map((x) => w.name(x))), n = names.length - 3; return `It bears on what is said here of ${n > 0 ? `${names.slice(0, 3).join(', ')} and ${n === 1 ? 'one other' : `${n} others`}` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] as string}` : names[0] as string}.`; };
  if (!o || (o.op !== 'hold' && o.op !== 'ratify' && (o.over ?? []).length > 0)) return undefined;
  if (o.op === 'law') {
    const l = o.law, ps = l.k === 'never' ? [l.a[0], l.b[0]] : l.k === 'order' ? [l.p, l.q, ...(l.via === undefined ? [] : [l.via])] : [l.p], used = uniq(a.facts.filter((f) => ps.includes(f.p)).map((f) => f.s));
    return used.length > 0 ? of(used) : ps.some((p) => PREDICATES.has(p)) ? 'Nothing said here goes against it.' : null;
  }
  if (o.op === 'hold') { const about = uniq(o.dots.flatMap((d) => { const k = inside(b).keyOf(d), f = k === undefined ? undefined : a.fact(k) ?? b.fact(k); return f && here(f.s) ? [f.s] : []; })); return about.length === 0 ? null : of(about); }
  if (o.op === 'same') { const about = [o.a, o.b].filter(here); return about.length === 0 ? null : of(about); }
  if (o.op !== 'say' || o.axiom !== true) return undefined;
  if (o.s !== WORLD) return here(o.s) ? of([o.s]) : PREDICATES.has(o.p) ? undefined : null;
  const mine = a.of(WORLD, o.p).find((f) => f.m === 'Asserted' && f.in === undefined && !sameVal(f.o, o.o));
  return mine ? `Here it is otherwise: ${inside(a).words.claim(mine)}.`.replace(/([.!?]["”])\.$/, '$1') : 'Nothing here says otherwise. Once it is a founding claim, only whoever keeps this world can change it.';
}
/** What is asked for in `b` and not yet in `a`, with what allowing it would mean. */
function askedOf(store: Store, a: View, b: View): Pick<Preview, 'asks' | 'quiet'> {
  const asked = new Set(a.asks.map((x) => x.dot)), all = b.asks.filter((x) => !asked.has(x.dot)).map((x) => ({ x, bears: bearing(a, b, store.commits.get(x.dot.slice(0, 64))?.ops[Number(x.dot.slice(65))]) }));
  return { asks: all.map(({ x, bears }) => (typeof bears === 'string' ? { ...x, bears } : x)), quiet: all.filter((x) => x.bears === null).map((x) => x.x.dot) };
}
/** What another universe asks for that means nothing to this one, as it would be with those heads: rules about words that only the other uses. */
export const quietly = (store: Store, into: UniverseId, heads: readonly Hex[]): readonly Dot[] => askedOf(store, viewOf(store, into), viewOf(store, into, heads)).quiet;
/** What would happen if `from` converged into `into`. Changes nothing. `me`: who is told of it, whose own name is called theirs. */
export function preview(store: Store, into: UniverseId, from: UniverseId, me?: Id): Preview {
  const mine = standing(store, into), theirs = standing(store, from), heads = join(store, mine, theirs), a = viewOf(store, into), plain = viewOf(store, into, heads), asked = askedOf(store, a, plain), keepers = store.charters.get(into)?.keepers ?? [];
  // What comes with it without a word is let in here as well: a world's own rule brings the disputes that it has there.
  const by1 = keepers.find((k) => visitorId(k) === me) ?? keepers[0], b = by1 === undefined || asked.quiet.length === 0 ? plain : viewOf(store, into, heads, { by: by1, dots: asked.quiet }), after = inside(b);
  const had = new Map(hard(a).map((p) => [p.id, p])), has = new Map(hard(b).map((p) => [p.id, p])), gained = less(b.facts, a);
  // A dispute that has only gained a side has not been healed.
  const grown = (p: Paradox): boolean => hard(b).some((q) => q.kind === p.kind && q.about === p.about && p.facts.length > 0 && q.facts.length > p.facts.length && p.facts.every((k) => q.facts.includes(k)));
  const ours = store.closure(mine), other = store.closure(theirs), keys = (ids: Iterable<Hex>): string[] => uniq([...ids].flatMap((id) => store.commits.get(id)?.author ?? [])), heard = new Set(keys(ours)), grammar = grammarCommit().id;
  const here = nowOf(a), there = nowOf(viewOf(store, from)), years = here !== undefined && there !== undefined && here !== there && [here, there].every((y) => b.of(WORLD, 'now').some((f) => f.o === y && f.m === 'Asserted')) ? { here, there } : null, ofYears = (p: Paradox): boolean => p.about === WORLD && p.facts.some((k) => b.fact(k)?.p === 'now');
  return {
    heads, gained,
    lost: less(a.facts, b).map((fact) => ({ fact, by: uniq(fact.dots.flatMap((d) => after.endedBy(d)))[0] ?? null })),
    // What the two say differently comes before what one of them only no longer says, and before all of it which year it is: everybody's being there hangs on that.
    opened: b.open.filter((p) => !had.has(p.id)).sort((x, y) => Number(x.kind === 'ghost') - Number(y.kind === 'ghost') || Number(ofYears(y)) - Number(ofYears(x))),
    healed: a.open.filter((p) => !has.has(p.id) && !grown(p)),
    held: [...has.values()].filter((p) => had.has(p.id)),
    turns: gained.filter((f) => f.s === WORLD && f.m === 'Asserted' && f.in === undefined && !a.of(WORLD, f.p).some((g) => g.m === 'Asserted' && g.in === undefined)),
    ...asked, years,
    newKeys: keys(other).filter((k) => !heard.has(k)),
    names: namesOver(a, b, me),
    strangers: ![...other].some((id) => id !== grammar && ours.has(id)), way: wayBetween(store, into, from),
  };
}
/** What would be told two ways: where the two differ, and apart from that what one side only stopped saying, which is told as the other goes on saying it. */
export const twoWays = (opened: readonly Paradox[]): { readonly differ: readonly Paradox[]; readonly stopped: readonly string[] } => ({ differ: opened.filter((p) => p.kind !== 'ghost'), stopped: opened.filter((p) => p.kind === 'ghost').map(stillSaid) });
/** The way that opens where two become one that no way leads between, or null. Without it all that came would lie where nobody walking could ever get to. Two that share a past can be so too, where each has places of its own alone. */
export function wayBetween(store: Store, into: UniverseId, from: UniverseId): Preview['way'] {
  const mine = store.closure(standing(store, into)), grammar = grammarCommit().id, kin = [...store.closure(standing(store, from))].some((id) => id !== grammar && mine.has(id));
  const [a, b] = [into, from].map((u) => { const { world } = worldAt(store, u), at = frontOf(world); return at === undefined ? null : { at, name: world.text(at, 'name', readable(at)) }; });
  if (a && b && kin) {
    if (a.at === b.at || worldAt(store, into).world.get(b.at, 'kind') === 'place') return null;
    const both = viewOf(store, into, join(store, standing(store, into), standing(store, from))); if (walks(worldOf(both, canon(store, both)), a.at, b.at)) return null;
  }
  return a && b && a.at !== b.at ? { from: a.at, to: b.at, names: [a.name, b.name] } : null;
}
/** That way as it is said, and a story of one step that leads over it once. A number begins its name, so that of the stories told first it is the first. */
function opened(way: NonNullable<Preview['way']>, into: string, from: string, at: readonly [number, number]): Op[] {
  const id = `0:way-to-${slug(way.names[1]) || short(way.to).slice(0, 12)}`, put = (s: Id, p: string, o: Say['o']): Op => ({ op: 'say', s, p, o });
  return [
    put(way.from, 'leads', { to: { ref: way.to }, name: way.names[1], at }),
    put(id, 'kind', 'thread'), put(id, 'name', 'A way that was not there before'), put(id, 'first', true), put(id, 'within', { ref: way.from }), put(id, 'says', `${from} has come into ${into}, and one can walk from the one to the other.`.slice(0, LIMITS.text)),
    put(id, 'step', [{ text: `It has come here with ${from}, and the way there is new.`, done: [{ same: ['?place', way.to] }], at: { ref: way.to } }]),
  ];
}
/**
 * Where that way begins, in metres: a few steps behind where one arrives, so that whoever comes there finds it before anything has to be crossed. It has to be ground that can be walked to by
 * the laws of both together: what one world lets stand unasked may be boards without a name to the other, and nobody can be led over those.
 */
function footOf(world: World, view: View, place: Id): readonly [number, number] {
  const said = world.get(place, 'start'), [x, z] = Array.isArray(said) && said.length === 2 ? said.map(Number) as [number, number] : [0, 0], far = Math.sqrt(x * x + z * z), wish = (far > 1 ? [x, z].map((v) => Math.round((v + (v * 7) / far) * 10) / 10) : [0, 7]) as [number, number];
  const p = compile(world, place, view), g = p.ground, holds = (i: number): true | null => p.dials.firm === 0 || (p.sites[i]?.names.length ?? 0) >= p.dials.firm || null, high = g.sea + p.dials.tide;
  const stands = (c: number, sea: number): boolean => open(g, ...middle(g, c), sea, holds), near = reach(g, nearest(g, p.start[0], p.start[2], (c) => stands(c, g.sea)), g.sea, holds);
  // Nor under such boards, or beside them, where one would seem to be sent onto them.
  const clear = (c: number): boolean => [c, c - 1, c + 1, c - g.n, c + g.n].every((k) => g.kind[k] !== 3 || holds(g.owner[k] ?? -1) === true);
  const c = [high, g.sea].reduce((had, sea) => (had !== -1 ? had : nearest(g, wish[0] * 1000, wish[1] * 1000, (k) => near[k] === 1 && clear(k) && stands(k, sea))), -1); if (c === -1) return wish;
  const [mx, mz] = middle(g, c); return Math.abs(mx - wish[0] * 1000) <= g.cell / 2 && Math.abs(mz - wish[1] * 1000) <= g.cell / 2 ? wish : [mx / 1000, mz / 1000];
}
/** Unites two histories. Where they share no past a way opens between the places one comes to first. The commit's parents are both sets of heads; conflicts appear as paradoxes. `ratify`: asks of theirs that you accept. `ops`: what else is said in the same breath. */
export function converge(store: Store, keys: Keys, into: UniverseId, from: UniverseId, meta: SayMeta & { readonly ratify?: readonly Dot[]; readonly ops?: readonly Op[] } = {}): Commit {
  const c = known(store, into), other = known(store, from), mine = standing(store, into), theirs = standing(store, from), { ratify = [], ops: more = [], ...rest } = meta;
  if (theirs.every((h) => mine.some((x) => store.before(h, x)))) throw new Refusal('nothing-new', `${c.name} already holds everything ${other.name} says.`, 'Wait until something new is said there, or fork it.');
  const way = wayBetween(store, into, from), both = way ? viewOf(store, into, join(store, mine, theirs), { by: keys.pub, dots: uniq(ratify) }) : null, ops: Op[] = [...parts(uniq(ratify), LIMITS.over).map((dots): Op => ({ op: 'ratify', u: into, dots })), ...(way && both ? opened(way, c.name, other.name, footOf(worldOf(both, canon(store, both)), both, way.from)) : []), ...more];
  return say(store, keys, into, ops, { note: `Brought together with ${other.name}.`.slice(0, LIMITS.text), cause: 'love', ...rest, also: [...theirs, ...(rest.also ?? [])], links: [...(rest.links ?? []), { rel: 'merges', to: from }] });
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const worldAt = (store: Store, u: UniverseId): { readonly view: View; readonly world: World } => { const view = viewOf(store, u); return { view, world: worldOf(view, canon(store, view)) }; };
/** Where somebody arriving in a world would stand: a place with an arrival, and among those the one with most in it. */
export const frontOf = (w: World): Id | undefined => {
  const inIt = new Map<Id, number>();
  for (const f of w.facts) if (f.p === 'within' && typeof f.o === 'object' && f.o !== null && 'ref' in f.o) { const at = f.o.ref as Id; inIt.set(at, (inIt.get(at) ?? 0) + 1); }
  return [...w.kind('place')].sort((a, b) => Number(w.get(b, 'start') !== undefined) - Number(w.get(a, 'start') !== undefined) || (inIt.get(b) ?? 0) - (inIt.get(a) ?? 0) || by(a, b))[0];
};
/** What of a body is its own, and not of where it stands or who swears to it. */
const BODY: readonly string[] = ['kind', 'name', 'says', 'form', 'stuff', 'size', 'turn', 'look', 'state', 'bears', 'roof'];
/** What a place between two worlds has a half of from each, and so never the one alone. */
const SIGHT: readonly string[] = ['light-of', 'stuff-of'];
/** Where the bodies stand that a place between two worlds has from each of them: how far out from the line, how far south, and how wide one may be there, in metres. */
const PLOTS: readonly (readonly [out: number, south: number, wide: number])[] = [[7, -10, 6.5], [17, -19, 14], [19, 8, 9], [10, -25, 9]];
/**
 * Two worlds that share no ancestor touch: names correspondences (`same`) and cites the other, without taking on its history.
 * With `seam`, also founds a place of its own in u that lies in neither world: its west half has the ground, the sky and some of the things of u's front place, and
 * its east half those of the other's. Its dials are both worlds' dials where only one of them speaks. There is a rift to each side, and a fire on the line that takes
 * wood from both. Neither world's own places change.
 */
export function contact(store: Store, keys: Keys, u: UniverseId, other: UniverseId, o: { readonly same?: readonly (readonly [Id, Id])[]; readonly seam?: { readonly name: string } }, meta: SayMeta = {}): Commit {
  const us = known(store, u), them = known(store, other), here = worldAt(store, u), there = worldAt(store, other), ops: Op[] = [], pairs = (o.same ?? []).filter(([a, b]) => a !== b);
  if (u === other) throw new Refusal('one-world', 'A world cannot meet itself.', 'Choose another.');
  for (const [a, b] of o.same ?? []) {
    if (here.view.of(a).length === 0) throw new Refusal('unknown-entry', `Nothing in ${us.name} goes by ${a}.`, `Name something of ${us.name} first, then what it is called in ${them.name}.`);
    if (there.view.of(b).length === 0) throw new Refusal('unknown-entry', `Nothing in ${them.name} goes by ${b}.`, `Name something of ${us.name} first, then what it is called in ${them.name}.`);
    // Making one thing of two of our own is another matter than knowing ours by their name for it.
    if (a !== b && here.view.of(b).length > 0) throw new Refusal('two-of-ours', `${us.name} already has something of its own that goes by ${b}.`, 'Choose another, or merge the two on purpose with `same`.');
  }
  for (const [a, b] of pairs) ops.push({ op: 'same', a, b });
  if (ops.length === 0 && !o.seam) throw new Refusal('nothing-said', 'Two worlds touch at something: a thing they both have, or a place between them.', 'Name what they share, or give the seam a name.');
  if (o.seam) ops.push(...seam(o.seam.name));
  return say(store, keys, u, ops, {
    note: `Touched ${them.name}.`.slice(0, LIMITS.text), cause: 'love', ...meta,
    links: [...(meta.links ?? []), { rel: 'references', to: other }, ...standing(store, other).slice(0, LIMITS.parents).map((to) => ({ rel: 'references' as const, to }))],
  });

  function seam(name: string): Op[] {
    const doors = [{ c: us, ...here }, { c: them, ...there }].map((x) => {
      const place = frontOf(x.world);
      if (place === undefined) throw new Refusal('no-place', `${x.c.name} has no place to stand in yet, so nothing can open on it.`, 'Describe a place there, or name what the two worlds share and leave the seam for later.');
      return { ...x, place };
    });
    const id = ((): Id => { const s = `seam:${slug(name) || short(name)}`; return here.view.of(s).length === 0 ? s : `${s}-${short([u, other, name, here.view.hash]).slice(0, 6)}`; })();
    const out: Op[] = [], put = (s: Id, p: string, v: Say['o'], because?: readonly Dot[]): void => { out.push({ op: 'say', s, p, o: v, ...(because && because.length > 0 ? { because: because.slice(0, LIMITS.over) } : {}) }); };
    put(id, 'kind', 'place'); put(id, 'name', name); put(id, 'says', `Where ${us.name} and ${them.name} touch. It lies in neither, and answers to both.`); put(id, 'span', 64); put(id, 'start', [-1.8, 20]); put(id, 'turn', 0);
    const [west, east] = doors.map((x) => lookSaid(x.world, x.place)) as [ReturnType<typeof lookSaid>, ReturnType<typeof lookSaid>], { ground, stuff, ...light } = west;
    put(id, 'ground', ground as Say['o']); put(id, 'stuff-of', stuff as Say['o']); put(id, 'light-of', { ...light, beyond: east } as Say['o']); put(id, 'relief', { kind: 'plain', high: 0.5, rough: 0.2 });
    for (const d of PREDICATES.values()) {
      if (d.chapter !== 'physics' || SIGHT.includes(d.p) || !d.of.includes(WORLD) || !d.of.includes('place')) continue;
      const a = here.world.get(WORLD, d.p), b = there.world.get(WORLD, d.p);
      if (a === undefined ? b !== undefined : b === undefined) put(id, d.p, (a ?? b) as Say['o']);
    }
    doors.forEach((x, i) => {
      const side = i === 0 ? -1 : 1, door = `${id}.${i === 0 ? 'here' : 'there'}`, thing = `${id}.${i === 0 ? 'ours' : 'theirs'}`, wood = `${id}.wood-${i === 0 ? 'west' : 'east'}`;
      put(door, 'kind', 'site'); put(door, 'name', `The way to ${x.c.name}`.slice(0, LIMITS.text)); put(door, 'form', 'rift'); put(door, 'within', { ref: id }); put(door, 'at', [side * 11, -2]); put(door, 'turn', side < 0 ? 150 : 210);
      put(door, 'leads-to', { universe: x.c.name, keeper: x.c.by, place: { ref: x.place }, ...(i === 0 ? { home: true } : {}) });
      put(wood, 'kind', 'thing'); put(wood, 'name', `kindling from ${x.c.name}`.slice(0, LIMITS.text)); put(wood, 'form', 'bundle'); put(wood, 'stuff', 'timber'); put(wood, 'carried', true); put(wood, 'within', { ref: id }); put(wood, 'at', [side * 3.2, 6]);
      // What stands in its front place comes before what stands elsewhere in it, what most agree on before the rest, and what is large before what is small. No two are of one form while there is another.
      const formOf = (s: Id): string => x.world.text(s, 'form', ''), at = (s: Id): boolean => { const w = x.world.get(s, 'within'); return isRef(w) && w.ref === x.place; };
      const bodies = x.world.kind('site').filter((s) => { const f = FORM.get(formOf(s)); return f !== undefined && (f.group === 'built' || f.group === 'grown') && f.foot !== 'deck' && f.foot !== 'gate' && f.name !== 'fire' && x.world.get(s, 'name') !== undefined; });
      const sized = (s: Id): readonly number[] => { const said = x.world.get(s, 'size'), n = FORM.get(formOf(s))?.size ?? [0, 0, 0]; return Array.isArray(said) && said.length === 3 ? said.map(Number) : n; }, wide = (s: Id): number => Math.max(sized(s)[0] ?? 0, sized(s)[2] ?? 0), bulk = (s: Id): number => Math.round(sized(s).reduce((m, v) => m * v, 1) * 1000);
      bodies.sort((a, b) => Number(at(b)) - Number(at(a)) || x.world.focusOf(b) - x.world.focusOf(a) || bulk(b) - bulk(a) || by(a, b));
      const used = new Set<Id>(), forms = new Set<string>();
      PLOTS.forEach(([out1, south, most], n) => {
        const fits = bodies.filter((s) => !used.has(s) && wide(s) <= most), body = fits.find((s) => !forms.has(formOf(s))) ?? fits[0]; if (body === undefined) return;
        const id1 = n === 0 ? thing : `${thing}-${n + 1}`; used.add(body); forms.add(formOf(body));
        for (const p of BODY) for (const v of x.world.all(body, p)) put(id1, p, v, i === 0 ? here.view.of(body, p).filter((f) => f.m === 'Asserted').flatMap((f) => f.dots) : undefined);
        put(id1, 'within', { ref: id }); put(id1, 'at', [side * out1, south]);
      });
    });
    // Something to do there that takes both of them.
    const fire = `${id}.fire`, lay = `${id}.kindle`, tale = `${id}.first-fire`, a = `${id}.wood-west`, b = `${id}.wood-east`;
    put(fire, 'kind', 'site'); put(fire, 'name', 'the fire on the line'); put(fire, 'form', 'fire'); put(fire, 'state', 'out'); put(fire, 'says', 'It lies half in each world, and does not catch with wood from one side alone.'); put(fire, 'within', { ref: id }); put(fire, 'at', [0, 2]);
    put(lay, 'kind', 'deed'); put(lay, 'name', 'Light it with wood from both sides'); put(lay, 'says', 'It burns with both or not at all.'); put(lay, 'by', 'love'); put(lay, 'takes', 6); put(lay, 'reach', 3);
    put(lay, 'on', [['?it', 'form', 'fire'], { same: ['?it', fire] }]); put(lay, 'needs-that', [['?it', 'state', 'out'], { has: a }, { has: b }]); put(lay, 'costs', [{ gone: a }, { gone: b }]);
    put(lay, 'does', [{ set: ['?it', 'state', 'lit'] }, { say: `It catches. ${us.name} and ${them.name} have no past in common, and now they have this.` }]);
    put(lay, 'refuses', 'It does not catch with wood from one side alone. Take the kindling that lies on each side of the line, and come back with both.');
    put(tale, 'kind', 'thread'); put(tale, 'name', 'The first fire'); put(tale, 'says', 'Nobody has ever been here. Whatever is done first is done by you.'); put(tale, 'stakes', 'It stays dark between them.');
    put(tale, 'step', [
      { text: `Take the kindling that lies to the west. It is from ${us.name}.`, done: ['?me', 'did', `take:${a}`], at: { ref: a } },
      { text: `Go over the line and take the kindling that lies to the east. It is from ${them.name}.`, done: ['?me', 'did', `take:${b}`], at: { ref: b } },
      { text: 'Light the fire that lies on the line, with wood from both sides.', done: [fire, 'state', 'lit'], at: { ref: fire } },
    ]);
    return out;
  }
}

/** Re-says an entity (or some facts) of one universe in another, citing where it came from. */
export function carry(store: Store, keys: Keys, from: UniverseId, to: UniverseId, what: { readonly entity: Id } | { readonly facts: readonly string[] }, meta: SayMeta = {}): Commit {
  const source = known(store, from), target = known(store, to), there = viewOf(store, from), here = viewOf(store, to), v = inside(there);
  if (from === to) throw new Refusal('one-world', 'It is already in this world.', 'Choose another world to carry it to.');
  const facts = 'entity' in what
    // Who swore to it there has not sworn to it here, unless they are here too.
    ? there.of(what.entity).filter((f) => f.p !== 'vouched' || (typeof f.o === 'object' && f.o !== null && 'ref' in f.o && here.of(f.o.ref as Id).length > 0))
    : what.facts.map((k) => { const f = there.fact(k); if (!f) throw new Refusal('unknown-claim', `${source.name} does not say that now.`, 'Look at it again, and choose from what stands.'); return f; });
  const first = facts[0];
  if (!first) throw new Refusal('unknown-entry', `${source.name} says nothing of that.`, 'Choose something it has.');
  const fresh = less([...new Map(facts.map((f) => [f.k, f])).values()], here);
  if (fresh.length === 0) throw new Refusal('already-there', `${target.name} already says all of that.`, 'There is nothing to carry.');
  const ops: Op[] = fresh.map((f) => again(v, f, { axiom: undefined, because: f.dots.slice(0, LIMITS.over) })), origin = uniq(fresh.flatMap((f) => f.dots.map((d) => d.slice(0, 64))));
  return say(store, keys, to, ops, {
    note: `Carried ${v.words.name(first.s)} here from ${source.name}.`.slice(0, LIMITS.text), cause: 'love', ...meta,
    links: [...(meta.links ?? []), { rel: 'reuses', to: from }, ...origin.slice(0, 64).map((id) => ({ rel: 'reuses' as const, to: id }))],
  });
}

const KEEPS = 'The laws it keeps, and what it lets stand.';
/**
 * A new universe holding only what still stands, said once under your key, with no past: nothing taken back travels with it. Asked again of the same moment, it is the one
 * that was made then, for as long as nothing has been said in that.
 */
export function clean(store: Store, keys: Keys, u: UniverseId, name: string): Charter {
  const old = known(store, u), at = standing(store, u), view = viewOf(store, u), v = inside(view), lapsed = new Set(lapse(view)), facts = view.facts.filter((f) => !lapsed.has(f.k));
  const why = `What still stood of ${old.name}, and nothing that was taken back.`.slice(0, LIMITS.text);
  let charter: Charter;
  for (let n = 0; ; n++) {
    // Made of the private key as well: whoever is given it could otherwise find out which past was left behind.
    const salt = short(['stands', keys.priv, u, uniq(at), n]);
    charter = makeCharter({ name, why, keepers: [keys.pub], quorum: 1, how: 'root', salt }, keys);
    if (!store.charters.has(charter.id) || store.heads(charter.id).length === 0) { charter = found(store, keys, { name, why, salt }); break; }
    if ([...store.closure(store.heads(charter.id))].every((id) => { const c = store.commits.get(id); return c?.parents.length === 0 || c?.note === STANDS || c?.note === KEEPS; })) return charter;
  }
  const dot = new Map<string, Dot>();
  for (const now of inTurn(view, facts)) for (const batch of fitted(now.map(({ f, on }): readonly [string, Op] => {
    const why = on.flatMap((k) => dot.get(k) ?? []).slice(0, LIMITS.over);
    return [f.k, { ...again(v, f, { over: undefined, because: undefined }), ...(why.length > 0 ? { because: why } : {}) }];
  }))) { const c = say(store, keys, charter.id, batch.map((x) => x[1]), { note: STANDS }); batch.forEach((x, i) => dot.set(x[0], `${c.id}/${i}`)); }
  const last: Op[] = ownLaws(view).map((law) => ({ op: 'law', law }));
  for (const p of view.paradoxes) if (p.held && p.facts.length > 0 && p.facts.length <= LIMITS.over && p.facts.every((k) => dot.has(k))) last.push({ op: 'hold', dots: p.facts.map((k) => dot.get(k) as Dot) });
  for (const batch of fitted(last.map((o) => ['', o] as const))) say(store, keys, charter.id, batch.map((x) => x[1]), { note: KEEPS });
  return charter;
}
/** The laws a world has beside those every world has. */
export function ownLaws(view: View): readonly Law[] { const shared = new Set(GRAMMAR.map((l) => short(l))); return view.laws.filter((l) => !shared.has(short(l))); }
/**
 * Claims in turns: reasons before what rests on them, so that each can be named when it is relied on. `on` is what a claim still rests on, by key.
 * What rests on itself, by however long a way round, is given without its reasons.
 */
export function inTurn(view: View, facts: readonly Fact[]): readonly (readonly { readonly f: Fact; readonly on: readonly string[] }[])[] {
  const v = inside(view), here = new Set(facts.map((f) => f.k)), rests = new Map(facts.map((f) => { const under = v.rests(f.k); return [f.k, uniq(under.some((x) => x === null) ? [] : under.flatMap((x) => x ?? [])).filter((k) => k !== f.k && here.has(k))]; }));
  const done = new Set<string>(), out: { readonly f: Fact; readonly on: readonly string[] }[][] = [];
  for (let left = [...facts]; left.length > 0;) {
    const ready = left.filter((f) => (rests.get(f.k) ?? []).every((k) => done.has(k))), last = ready.length === 0 || out.length >= 200;
    const now = last ? left : ready;
    out.push(now.map((f) => ({ f, on: last ? [] : rests.get(f.k) ?? [] })));
    for (const f of now) done.add(f.k);
    left = last ? [] : left.filter((f) => !done.has(f.k));
  }
  return out;
}
/** Ops in as many commits as they need. */
function fitted(ops: readonly (readonly [string, Op])[]): (readonly (readonly [string, Op])[])[] {
  const out: (readonly [string, Op])[][] = [];
  let size = Infinity;
  for (const x of ops) {
    // Counted in letters, and a letter can be up to three bytes, so a third of the room is never too much.
    const n = JSON.stringify(x[1]).length + 1;
    if (size + n > LIMITS.commitBytes / 3 - 2000 || (out[out.length - 1]?.length ?? 0) >= LIMITS.ops) { out.push([]); size = 0; }
    out[out.length - 1]?.push(x); size += n;
  }
  return out;
}

/** Facts only in a, only in b, and paradoxes only in each: the difference between two universes. */
export function compare(store: Store, a: UniverseId, b: UniverseId): { readonly onlyA: readonly Fact[]; readonly onlyB: readonly Fact[]; readonly paradoxA: readonly Paradox[]; readonly paradoxB: readonly Paradox[]; readonly shared: number; readonly same: boolean } {
  known(store, a); known(store, b);
  const va = viewOf(store, a), vb = viewOf(store, b), onlyA = less(va.facts, vb), pa = hard(va), pb = hard(vb);
  return {
    onlyA, onlyB: less(vb.facts, va), paradoxA: pa.filter((p) => !pb.some((q) => q.id === p.id)), paradoxB: pb.filter((p) => !pa.some((q) => q.id === p.id)),
    shared: va.facts.length - onlyA.length, same: va.hash === vb.hash,
  };
}

/** Whether a saying is part of what can be done, or must be, rather than of what is. */
const lawful = (o: Op | undefined): boolean => o?.op === 'law' || (o?.op === 'say' && (PREDICATES.get(o.p)?.chapter === 'laws' || (o.p === 'kind' && (o.o === 'deed' || o.o === 'law'))));
/** Whose work a deed or a law is said to be, by what lies in a commit's past: law, unless somebody has said. That past never changes, so it is looked up once. */
const works = new WeakMap<Commit, ReadonlyMap<string, Cause>>();
function workOf(store: Store, c: Commit, id: string): Cause {
  let said = works.get(c);
  if (!said) {
    const m = new Map<string, Cause>(), stands = new Map<Dot, readonly [string, Cause]>();
    for (const h of store.inOrder(store.past(c.id))) (store.commits.get(h)?.ops ?? []).forEach((o, i) => {
      if (o.op === 'say' || o.op === 'unsay') for (const d of o.over ?? []) stands.delete(d);
      if (o.op === 'say' && o.p === 'by' && (o.o === 'chance' || o.o === 'law' || o.o === 'love')) stands.set(`${h}/${i}`, [o.s, o.o]);
    });
    for (const [s, o] of stands.values()) m.set(s, o);
    works.set(c, said = m);
  }
  return said.get(id) ?? 'law';
}
/**
 * Which of the three made this commit, read from its shape and not from its label: love if any op rests on, or a second parent unites, somebody else's
 * work; law if a run with no one driving made it, or every op rests on a deed or law; otherwise chance. A deed or law that is said to be the work of one of the
 * three gives that to what follows from it. `whose`: the others whose work it takes up. A declared cause that disagrees is shown beside it.
 *
 * A deed somebody else wrote is there to be used: to rest on nothing but that is to follow a law, and not to take up their work.
 */
export function causeOf(store: Store, c: Commit): { readonly cause: Cause; readonly because: string; readonly whose?: readonly Pubkey[]; readonly declared?: Cause } {
  const grammar = grammarCommit().id, by1 = (id: Hex): Pubkey | undefined => (id === grammar ? undefined : store.commits.get(id)?.author), others = (id: Hex): boolean => { const a = by1(id); return a !== undefined && a !== c.author; };
  const found = ((): readonly [Cause, string, (readonly (Pubkey | undefined)[])?] => {
    if (c.play && !c.play.cast.some((m) => m.driver !== 'rule')) return ['law', 'Nobody drove this. The world did it by its own rules.'];
    const at = (d: Dot): Op | undefined => store.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))], why = c.ops.map((o) => (o.op === 'say' ? o.because ?? [] : []));
    const on = why.flatMap((ds) => ds.filter((d) => others(d.slice(0, 64)) && !lawful(at(d))));
    if (on.length > 0) return ['love', 'It rests on something somebody else said.', on.map((d) => by1(d.slice(0, 64)))];
    const up = (c.links ?? []).filter((l) => l.rel !== 'extends' && l.rel !== 'forks' && l.rel !== 'merges' && others(l.to));
    if (up.length > 0) return ['love', 'It takes up something somebody else made.', up.map((l) => by1(l.to))];
    if (c.parents.some((p) => others(p) && (c.parents.length > 1 || (c.links ?? []).some((l) => l.rel === 'merges' && l.to === p)))) return ['love', 'It brings together what different people said.'];
    if (why.length > 0 && why.every((ds) => ds.some((d) => lawful(at(d))))) {
      const of = new Set(why.flatMap((ds) => ds.flatMap((d) => { const o = at(d); return lawful(o) && o?.op === 'say' ? [workOf(store, c, o.s)] : []; }))), [one] = of;
      return of.size === 1 && one !== undefined && one !== 'law' ? [one, `All of it follows from something that is said to be the work of ${one}.`] : ['law', 'All of it follows from a deed or a law of this world.'];
    }
    // What goes on from others' words without giving any of them as its reason is no less chance, but it does not come from nowhere.
    return ['chance', c.parents.some((p) => p !== grammar) ? 'Nothing that was said before is given as the reason for it.' : 'It rests on nothing anybody said before.'];
  })();
  const whose = uniq((found[2] ?? []).filter((x) => x !== undefined));
  return { cause: found[0], because: found[1], ...(whose.length > 0 ? { whose } : {}), ...(c.cause !== undefined && c.cause !== found[0] ? { declared: c.cause } : {}) };
}

/** The graph the Loom draws. */
export interface Strand {
  readonly u: UniverseId; readonly name: string; readonly why: string; readonly how: Charter['how']; readonly keepers: readonly Pubkey[];
  /** Column order, stable: 0 is oldest. */
  readonly lane: number;
  readonly knots: readonly { readonly commit: Hex; readonly depth: number; readonly note: string; readonly author: Pubkey; readonly cause: Cause; readonly play: boolean }[];
  /** Where it left its parent(s), and where others flowed into it. */
  readonly joins: readonly { readonly from: UniverseId; readonly at: Hex; readonly into: Hex; readonly kind: 'fork' | 'converge' | 'contact' | 'carry' }[];
  /** Commits it stands on now. More than one: a strand spoken from two places, not yet knit. */
  readonly tips: readonly Hex[];
}
/**
 * What a universe has said since it began: from its tips back, without what it left behind and without what others brought into it. Goes no further back
 * than its own first saying, so that a hundred branches of a long history cost little more than one.
 */
function since(store: Store, tips: readonly Hex[], left: readonly Hex[]): Commit[] {
  const grammar = grammarCommit().id, mark = new Map<Hex, number>(), at: Hex[][] = [], out: Commit[] = [];
  let pending = 0;
  const put = (id: Hex, flag: 1 | 2): void => {
    const had = mark.get(id) ?? 0, now = had | flag;
    if (had === now || !store.commits.has(id)) return;
    mark.set(id, now);
    if (now === 1) pending++; else if (had === 1) pending--;
    if (had === 0) { const d = store.depth(id), l = at[d]; if (l) l.push(id); else at[d] = [id]; }
  };
  for (const t of tips) put(t, 1);
  for (const h of left) put(h, 2);
  // Everything after a commit lies deeper than it, so by the time it is reached all that can be said of it has been.
  for (let d = at.length - 1; d >= 0 && pending > 0; d--) for (const id of at[d] ?? []) {
    const c = store.commits.get(id) as Commit, own = mark.get(id) === 1;
    if (own) { pending--; if (id !== grammar) out.push(c); }
    const theirs = own ? (c.links ?? []).flatMap((l) => (l.rel === 'merges' ? [l.to] : [])) : [];
    for (const p of c.parents) if (!theirs.includes(p)) put(p, own ? 1 : 2);
    // Where the other side had gone on from here and this side had not, only the citation still says where this side stood.
    if (own) for (const l of c.links ?? []) if (l.rel === 'extends') put(l.to, 1);
  }
  return out;
}
const JOINS = { merges: 'converge', references: 'contact', reuses: 'carry' } as const;
/** Every universe as a thread. Cheap: it reads no claims, so a stranger's bundle cannot stall it. */
export function loom(store: Store): { readonly strands: readonly Strand[] } {
  const all = [...store.charters.values()], owner = new Map<Hex, UniverseId>(), causes = new Map<Hex, Cause>();
  const left = (c: Charter): readonly Hex[] => (c.from ?? []).flatMap((f) => f.heads).filter((h) => store.commits.has(h)), began = new Map(all.map((c) => [c.id, left(c).reduce((n, h) => Math.max(n, store.depth(h) + 1), 0)]));
  // A branch comes after what it left, and among the rest the one that began earliest comes first.
  const lanes = new Map<UniverseId, number>(), waiting = new Map(all.map((c) => [c.id, uniq((c.from ?? []).map((f) => f.u)).filter((u) => store.charters.has(u)).length])), next = new Map<UniverseId, UniverseId[]>();
  for (const c of all) for (const u of uniq((c.from ?? []).map((f) => f.u))) { const l = next.get(u); if (l) l.push(c.id); else next.set(u, [c.id]); }
  const first = (a: Charter, b: Charter): number => (began.get(a.id) ?? 0) - (began.get(b.id) ?? 0) || by(a.id, b.id), ready = all.filter((c) => waiting.get(c.id) === 0).sort(first);
  for (let c = ready.shift(); c; c = ready.shift()) {
    lanes.set(c.id, lanes.size);
    const freed = (next.get(c.id) ?? []).filter((id) => { const n = (waiting.get(id) ?? 1) - 1; waiting.set(id, n); return n === 0; }).flatMap((id) => store.charters.get(id) ?? []);
    if (freed.length > 0) ready.splice(0, ready.length, ...[...ready, ...freed].sort(first));
  }
  const own = all.sort((a, b) => (lanes.get(a.id) ?? 0) - (lanes.get(b.id) ?? 0)).map((c) => {
    const tips = store.heads(c.id), knots = since(store, tips, left(c));
    for (const k of knots) if (!owner.has(k.id)) owner.set(k.id, c.id);
    knots.sort((a, b) => store.depth(a.id) - store.depth(b.id) || by(a.id, b.id));
    return { c, tips, knots };
  });
  return {
    strands: own.map(({ c, tips, knots }, lane): Strand => {
      const joins: Strand['joins'][number][] = [], start = knots[0]?.id ?? tips[0];
      for (const f of c.from ?? []) if (start !== undefined && f.heads[0] !== undefined) joins.push({ from: f.u, at: f.heads[0], into: start, kind: c.how === 'fork' ? 'fork' : 'converge' });
      for (const k of knots) for (const rel of ['merges', 'references', 'reuses'] as const) {
        const to = (k.links ?? []).filter((l) => l.rel === rel).map((l) => l.to), worlds = to.filter((x) => store.charters.has(x)), at = to.filter((x) => !store.charters.has(x) && store.commits.has(x));
        // Whoever did not say which world they brought in has still brought in somebody's.
        const from = worlds.length > 0 ? worlds : uniq(at.flatMap((x) => owner.get(x) ?? [])).filter((u) => u !== c.id);
        for (const u of from) joins.push({ from: u, at: at.find((x) => owner.get(x) === u) ?? at[0] ?? store.heads(u)[0] ?? k.id, into: k.id, kind: JOINS[rel] });
      }
      return {
        u: c.id, name: c.name, why: c.why ?? '', how: c.how, keepers: c.keepers, lane, tips, joins,
        knots: knots.map((k) => {
          let cause = causes.get(k.id);
          if (!cause) causes.set(k.id, cause = causeOf(store, k).cause);
          return { commit: k.id, depth: store.depth(k.id), note: k.note ?? '', author: k.author, cause, play: k.play !== undefined };
        }),
      };
    }),
  };
}
