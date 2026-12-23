/**
 * What the history says at some heads: facts and paradoxes, as a pure function of the commit set and of who keeps the universe.
 *
 * Some ops change how other people's words are read: `law`, `hold`, the axiom flag, and any `over` naming a law or an axiom. They take effect in u
 * only when a keeper of u said them, or a keeper in u's lineage before the parting, or `quorum` keepers ratified their dot. Otherwise the op is
 * inert, an axiom counts as a plain claim, and the dot is listed in View.asks. The grammar's laws always hold and count as axioms.
 *
 * Three more are guarded alike, since each of them undoes a rule of the world without naming it. `same`, which reads what is said of one thing as said of another.
 * A dial that @world was founded on: whatever a guest says of it that is not already so by those who keep the world, of the whole of it or of one place or person, for all time or for
 * some years, everywhere or in one telling, said or denied; the taking back of what a keeper says of it; and a deed, a law or the end of a story that would turn it. And an entry that a keeper
 * made a law, or whose story ends in one of these: what it does and needs is not said again otherwise, nor any of it taken back, by a guest. Such a claim is not among the facts until it is allowed; whoever keeps the universe reads
 * it in asks. What is only supposed turns nothing, and may be said by anybody.
 * A world published whole, whose keys are public, has no guests: whatever stood in it when a branch was begun, whoever wrote it, was settled by its being published.
 *
 * What a walker is called is theirs to say, or a keeper's: from anybody else it is only something that is told. An oath is not a claim like another either. That a walker vouches for something counts when that walker's own key has said so, or when a keeper, settling a dispute, says
 * it again of the account the walker swore to. From anybody else it is read as Hypothetical: it is shown, and it holds nothing up. What the people written into a
 * world swear to is part of the writing, and anybody may write it.
 *
 * Three things follow from that. An axiom falls only in the universe its overturning names (`ratify`), and only once `quorum` of its keepers stand behind
 * it: whoever said it, if they keep u, and whoever ratified it. A dial of @world is turned by as many. Where they allow a claim that goes against a founding one at every moment the founding
 * one speaks of, the founding one falls, whether or not the claim named it; where it speaks of some years only, both stand, and the one that was allowed is read first in those years.
 * An `over` naming a `hold` in force is guarded as one naming a law is. And what was said before
 * a parting is judged by the universe it was said in: whoever begins a branch gains no say over what they had already said as a guest.
 */
import { Refusal, WALKER, by, canonical, grammarCommit, sha256, short, uniq, visitorId } from './bytes.js';
import { bearing, dist } from './fixed.js';
import type { Dot, Fact, Hex, Id, Law, Modal, Op, Paradox, ParadoxKind, Pubkey, Say, Span, UniverseId, Val, View, World } from './types.js';
import type { Store } from './store.js';
import { GRAMMAR, PREDICATES, WORLD, asOf, filed, isRef, scanOf } from './vocab.js';
import { ENDS, bringsAbout, changes, flatEffects } from './deeds.js';
import type { Effect } from './types.js';

export interface ViewOptions {
  /** '*': everyone may do everything. For tests, and for reading a history that belongs to nobody. */
  readonly u?: UniverseId | '*';
  readonly keepers?: readonly Pubkey[];
  readonly quorum?: number;
  /** Its keys are public: it was published whole, and nobody is a guest in it. */
  readonly public?: boolean;
  /**
   * Universes this one came from, with the heads it left them at. What was settled there, by those who could, before the parting, is settled here.
   * `since`: where that universe itself began, if it was a branch of another.
   */
  readonly lineage?: readonly { readonly u: UniverseId; readonly heads: readonly Hex[]; readonly keepers: readonly Pubkey[]; readonly quorum: number; readonly since?: readonly Hex[]; readonly public?: boolean }[];
  /** What one who keeps it is about to allow, read as if they had. */
  readonly vote?: Vote;
}
export interface Vote { readonly by: Pubkey; readonly dots: readonly Dot[] }

// ── values ──────────────────────────────────────────────────────────────────────────────

const LINK = /\[\[([a-z0-9@][a-z0-9:_~.-]{0,119})(\|[^\][]*)?\]\]/g;
/** Entities a value names: {ref} at any depth, and [[id]] in text. */
export function refsIn(v: Val): readonly string[] {
  const out = new Set<string>();
  const walk = (x: Val): void => {
    if (typeof x === 'string') { if (x.includes('[[')) for (const m of x.matchAll(LINK)) out.add(m[1] as string); }
    else if (isRef(x)) out.add(x.ref);
    else if (Array.isArray(x)) for (const y of x as readonly Val[]) walk(y);
    else if (typeof x === 'object' && x !== null) for (const y of Object.values(x)) walk(y as Val);
  };
  walk(v);
  return [...out];
}
/** Only {ref}: what a claim depends on, and not what its prose happens to mention. */
const pointed = (v: Val, into: Id[] = []): Id[] => {
  if (isRef(v)) into.push(v.ref);
  else if (Array.isArray(v)) for (const x of v as readonly Val[]) pointed(x, into);
  else if (typeof v === 'object' && v !== null) for (const x of Object.values(v)) pointed(x as Val, into);
  return into;
};
/** The value as it is compared: in what part someone took part does not make two people of them. */
const plain = (v: Val): Val => {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return (v as readonly Val[]).map(plain);
  if (isRef(v)) return { ref: v.ref };
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x as Val)]));
};
/** Whether two values say the same thing. */
export function sameVal(a: Val, b: Val): boolean { return a === b || (typeof a === 'object' && typeof b === 'object' && canonical(plain(a)) === canonical(plain(b))); }
const renamed = (v: Val, find: (id: Id) => Id): Val => {
  if (typeof v === 'string') return v.includes('[[') ? v.replace(LINK, (_, id: string, words: string | undefined) => `[[${find(id)}${words ?? ''}]]`) : v;
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return (v as readonly Val[]).map((x) => renamed(x, find));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'ref' && typeof x === 'string' ? find(x) : isRef(v) ? (x as Val) : renamed(x as Val, find)]));
};

const always = (t: Span | undefined): boolean => t === undefined || (t[0] === null && t[1] === null);
const from = (t: Span | undefined): number => t?.[0] ?? -Infinity, until = (t: Span | undefined): number => t?.[1] ?? Infinity;
/** How it is told that one side took back what the other goes on saying. */
const ONE = 'By one account, ', NONE = ' By another, nobody says so any more.';
/** What one side goes on saying, where all the other did was to take it back. */
export const stillSaid = (p: Paradox): string => { const s = p.says.startsWith(ONE) && p.says.endsWith(NONE) ? p.says.slice(ONE.length, -NONE.length) : p.says; return `${s.slice(0, 1).toUpperCase()}${s.slice(1)}`; };
/** Whether every moment of the second is in the first. */
const covers = (a: Span | undefined, b: Span | undefined): boolean => from(a) <= from(b) && until(b) <= until(a);
/** Whether two spans share a moment. */
export function overlap(a: Span | undefined, b: Span | undefined): boolean { return from(a) < until(b) && from(b) < until(a); }
export function holdsAt(t: Span | undefined, year: number): boolean { return from(t) <= year && year < until(t); }

type Claim = Pick<Say, 's' | 'p' | 'o' | 't' | 'in' | 'm'>;
/** Content key of a claim, ignoring who said it. */
export function factKey(f: Claim): string { return short({ s: f.s, p: f.p, o: f.o, t: always(f.t) ? undefined : f.t, in: f.in, m: f.m ?? 'Asserted' }); }
/** Every visible dot of the facts in a slot: what a replacement must name in `over`. */
export function dotsOf(facts: readonly Fact[]): string[] { return uniq(facts.flatMap((f) => f.dots)); }

/** A claim read once: its key, what it is compared by, and whom it names. */
interface Read { readonly k: string; readonly v: string; readonly s: Id; readonly o: Val; readonly m: Modal; readonly in?: Id; readonly names: readonly Id[] }
const readOf = (o: Say): Read => ({ k: factKey(o), v: canonical(plain(o.o)), s: o.s, o: o.o, m: o.m ?? 'Asserted', ...(o.in !== undefined ? { in: o.in } : {}), names: refsIn(o.o) });

// ── the reading of a history ────────────────────────────────────────────────────────────

/** One act of saying. */
interface Saying { readonly dot: Dot; readonly by: Pubkey; readonly at: Hex; readonly op: Op; readonly read: Read | null }
interface Said extends Saying { readonly op: Say; readonly read: Read }
const isSaid = (x: Saying): x is Said => x.read !== null;
/** What each commit says. A commit never changes and a store never lets one go, so each is taken apart once, and an edit costs little more than what it says. */
const taken = new WeakMap<Store, Map<Hex, readonly Saying[]>>();
/** Who may do what, in one universe of a lineage. `within` null: everything. */
interface Realm { readonly u: UniverseId; readonly keepers: ReadonlySet<Pubkey>; readonly quorum: number; readonly within: ReadonlySet<Hex> | null; readonly since: ReadonlySet<Hex>; readonly whole: boolean }

/**
 * What a reader of paradoxes needs beyond the paradoxes themselves. Kept beside a view and never part of it.
 */
export interface Inside {
  readonly store: Store;
  readonly keepers: ReadonlySet<Pubkey>;
  /** The name an entity goes by here, after `same`. */
  find(id: Id): Id;
  /** Whether a dot is in this history and still says what it said. Undefined: it is not in this history. */
  stands(dot: Dot): boolean | undefined;
  /** The sayings and takings-back that ended one. */
  endedBy(dot: Dot): readonly Dot[];
  /** Content key of any saying in this history, standing or not. */
  keyOf(dot: Dot): string | undefined;
  /** What a claim is compared by. */
  valueOf(f: Fact): string;
  /** Whether enough of those who keep this universe let one of its sayings through. */
  allowed(k: string): boolean;
  /** Every saying of a claim that whoever said it has not taken back themselves, standing or since said again. */
  voices(k: string): readonly { readonly dot: Dot; readonly by: Pubkey; readonly at: Hex; readonly op: Say }[];
  /**
   * For each saying of a claim, the keys of the claims it rests on that are here. null: it rests on nothing, or on something outside this history, and
   * stands by itself. Empty: all it rested on is gone.
   */
  rests(k: string): readonly (readonly string[] | null)[];
  /** For a paradox about a question everyone emptied: what had been said in answer to it. */
  readonly erased: ReadonlyMap<string, readonly Say[]>;
  /** For a paradox: the smallest sets among these claims that cannot all be held; `most` of them, or all there are. */
  apart(p: Paradox, among: ReadonlySet<string>, most?: number): readonly (readonly string[])[];
  /**
   * Circles among these claims, each as short as any through one of its links. A view names the shortest there are, and when those have been broken a longer
   * one may be left: whoever holds a tangle some one way has to ask again of what is held.
   */
  circles(among: ReadonlySet<string>): readonly (readonly string[])[];
  /** Whether anybody, at any time in this history, gave these words as the account of it, as so or as possible. Whoever then denies that account has not said them. */
  once(s: Id, account: Val): boolean;
  /**
   * The present year of the history an entry came from, where histories that count different years were brought together. Null where only one year is said to be the
   * present, and for whatever was first spoken of in several of them, or since.
   */
  yearOf(s: Id): number | null;
  readonly words: Words;
}
const insides = new WeakMap<View, Inside>();
export function inside(v: View): Inside {
  const i = insides.get(v);
  if (!i) throw new Refusal('not-a-view', 'That is a copy of a view and not one read from a history.', 'Read it again with viewOf.');
  return i;
}

const push = <K, X>(m: Map<K, X[]>, k: K, x: X): void => { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); };
const EVERYONE: ReadonlySet<Hex> = new Set();
/** What makes an entry a law of a world, and what that law then does; and of a story, what has to be done and how it ends. How it is named and told is not part of it. */
const RULE: ReadonlySet<string> = new Set(['kind', 'step', ...ENDS, ...[...PREDICATES.values()].flatMap((p) => (p.chapter === 'laws' ? [p.p] : []))]);
const isDial = (p: string): boolean => PREDICATES.get(p)?.chapter === 'physics';
/** Whom a claim says has sworn. */
const swears = (o: Op): Id | undefined => (o.op !== 'say' || o.p !== 'vouched' ? undefined : typeof o.o === 'string' ? o.o : isRef(o.o) ? o.o.ref : undefined);
const LAWFUL: readonly string[] = uniq(GRAMMAR.map((l) => canonical(l)));

const views = new WeakMap<Store, Map<string, View>>();
/** Views kept, and claims in all of them together: enough for every universe of a large world, and for the last few states of a very large one. */
const KEPT = 32, CLAIMS = 60_000;
export function view(store: Store, heads: readonly Hex[], opts: ViewOptions = {}): View {
  const u = opts.u ?? '*', charter = u === '*' ? undefined : store.charters.get(u);
  const keepers = uniq(opts.keepers ?? charter?.keepers ?? []), quorum = opts.quorum ?? charter?.quorum ?? 1, at = store.frontier(heads), lineage = opts.lineage ?? [], whole = opts.public ?? charter?.public === true;
  // A moment it was left at may be named before anybody has sent it, and what was said up to then is read otherwise once it is here.
  const unmet = lineage.flatMap((l) => [...l.heads, ...(l.since ?? [])]).filter((h) => !store.commits.has(h)), key = canonical([u, at, u === '*' ? null : [keepers, quorum, lineage, unmet, whole], ...(opts.vote ? [[opts.vote.by, opts.vote.dots]] : [])]);
  let had = views.get(store);
  if (!had) views.set(store, had = new Map());
  let v = had.get(key);
  if (v) had.delete(key); else v = read(store, at, u, keepers, quorum, lineage, whole, opts.vote);
  had.set(key, v);
  let claims = 0;
  for (const x of had.values()) claims += x.facts.length;
  for (const [k, x] of had) { if ((had.size <= KEPT && claims <= CLAIMS) || k === key) break; had.delete(k); claims -= x.facts.length; }
  return v;
}

function read(store: Store, heads: readonly Hex[], u: UniverseId | '*', keepers: readonly Pubkey[], quorum: number, lineage: NonNullable<ViewOptions['lineage']>, whole: boolean, vote?: Vote): View {
  const free = u === '*', here = store.closure(heads), ids = [...here].sort(by), grammar = grammarCommit().id;

  // Who may do what.
  const pastOf = (hs: readonly Hex[]): Set<Hex> => store.closure(hs.filter((h) => store.commits.has(h)));
  const realms: Realm[] = [];
  if (!free) {
    const before = new Set<Hex>();
    for (const l of lineage) {
      const within = pastOf(l.heads);
      for (const x of within) before.add(x);
      realms.push({ u: l.u, keepers: new Set(l.keepers), quorum: l.quorum, within, since: l.since ? pastOf(l.since) : EVERYONE, whole: l.public === true });
    }
    realms.push({ u, keepers: new Set(keepers), quorum, within: null, since: before, whole });
  }

  let apartBy = taken.get(store);
  if (!apartBy) taken.set(store, apartBy = new Map());
  const sayings = apartBy, says: Said[] = [], overs: Saying[] = [], sames: Saying[] = [], decrees: Saying[] = [], votes = realms.map(() => new Map<Dot, Set<Pubkey>>()), voted = new Map<Dot, Hex[]>();
  for (const id of ids) {
    let xs = sayings.get(id);
    if (!xs) { const c = store.commits.get(id); sayings.set(id, xs = (c?.ops ?? []).map((op, i): Saying => ({ dot: `${id}/${i}`, by: c?.author ?? '', at: id, op, read: op.op === 'say' ? readOf(op) : null }))); }
    for (const x of xs) {
      const op = x.op;
      if (isSaid(x)) says.push(x);
      else if (op.op === 'same') sames.push(x);
      else if (op.op === 'law' || op.op === 'hold') { if (id !== grammar) decrees.push(x); }
      else if (op.op === 'ratify') {
        realms.forEach((r, n) => {
          if (r.u !== op.u || !r.keepers.has(x.by) || (r.within && !r.within.has(id))) return;
          for (const d of op.dots) { const s = votes[n]?.get(d); if (s) s.add(x.by); else votes[n]?.set(d, new Set([x.by])); push(voted, d, id); }
        });
      }
      if (op.op !== 'hold' && op.op !== 'ratify' && op.over && op.over.length > 0) overs.push(x);
    }
  }
  const last = votes[votes.length - 1];
  if (vote && last && realms[realms.length - 1]?.keepers.has(vote.by)) for (const d of vote.dots) last.set(d, new Set([...(last.get(d) ?? []), vote.by]));
  /** The saying a dot names, if it is part of this history. A vote is not a saying. */
  const at = (d: Dot): Saying | undefined => { const id = d.slice(0, 64), x = here.has(id) ? sayings.get(id)?.[Number(d.slice(65))] : undefined; return x?.dot === d && x.op.op !== 'ratify' ? x : undefined; };
  const powers = new Map<Dot, boolean>();
  const within = (r: (typeof realms)[number], x: Saying): boolean => (!r.within || r.within.has(x.at)) && !r.since.has(x.at);
  /** Whether as many as it takes of those who keep a universe are for it, counting whoever said it. */
  const agreed = (x: Saying): boolean => realms.some((r, n) => { const said = votes[n]?.get(x.dot); return (said?.size ?? 0) + (within(r, x) && r.keepers.has(x.by) && !said?.has(x.by) ? 1 : 0) >= r.quorum; });
  /** Whether it was asked for and let through. */
  const allowed = (x: Saying): boolean => realms.some((_, n) => (votes[n]?.get(x.dot)?.size ?? 0) > 0) && agreed(x);
  /** Whether a law, a hold, an axiom flag or an `over` naming a law is in force here. */
  const may = (x: Saying): boolean => {
    if (free) return true;
    let ok = powers.get(x.dot);
    if (ok === undefined) powers.set(x.dot, ok = realms.some((r, n) => ((!r.within || r.within.has(x.at)) && !r.since.has(x.at) && r.keepers.has(x.by)) || (votes[n]?.get(x.dot)?.size ?? 0) >= r.quorum));
    return ok;
  };
  /** Whether whoever said it keeps the universe it is said for. */
  const behind = (x: Saying, r: Realm): boolean => (x.op.op === 'say' || x.op.op === 'unsay') && x.op.ratify === r.u && (!r.within || r.within.has(x.at)) && r.keepers.has(x.by);
  /** Whether the world is settled as x has it: by one who may, or because x stood in a world that was published whole. */
  const settled = (x: Saying): boolean => may(x) || realms.some((r) => r.whole && (!r.within || r.within.has(x.at)) && !r.since.has(x.at));
  /** Whether enough keepers stand behind overturning an axiom, in the universe it is overturned for. */
  const overturns = (x: Saying): boolean => free || realms.some((r, n) => { const said = votes[n]?.get(x.dot); return (said?.size ?? 0) + (behind(x, r) && !said?.has(x.by) ? 1 : 0) >= r.quorum; });
  /** Whether enough keepers stand behind a rule of the whole world as x has it: by saying it, or by agreeing to it. */
  const enough = (x: Saying): boolean => agreed(x) || realms.some((r) => r.whole && within(r, x));
  const isAxiom = (x: Saying): boolean => x.op.op === 'say' && x.op.axiom === true && may(x);

  // What replaced or took back what. The rules first: who may undo one hangs on nothing but who they are, and what may be done to a plain claim hangs on the rules.
  const kills = new Map<Dot, Saying[]>(), inert: [by: Saying, on: Saying][] = [], ruling = (t: Saying): boolean => (t.op.op === 'say' ? isAxiom(t) : t.op.op !== 'unsay' && may(t));
  const each = (fn: (x: Saying, d: Dot, t: Saying) => void): void => { for (const x of overs) for (const d of (x.op as { readonly over: readonly Dot[] }).over) { const t = at(d); if (t && t.at !== grammar) fn(x, d, t); } };
  each((x, d, t) => { if (ruling(t)) { if (t.op.op === 'say' ? overturns(x) : may(x)) push(kills, d, x); else inert.push([x, t]); } });
  const live = (d: Dot): boolean => !kills.has(d);

  // Two names for one thing: the first in order stands for both.
  const up = new Map<Id, Id>();
  const find = (id: Id): Id => { let x = id; for (let y = up.get(x); y !== undefined; y = up.get(x)) x = y; if (x !== id && up.get(id) !== x) up.set(id, x); return x; };
  for (const x of sames) if (live(x.dot) && x.op.op === 'same' && settled(x)) { const a = find(x.op.a), b = find(x.op.b); if (a !== b) up.set(a < b ? b : a, a < b ? a : b); }

  // What this world was founded on, and what a guest has said that would bend it. To say again what a keeper says bends nothing.
  const founded = new Map<string, Said[]>(), rules = new Map<Id, Said>(), bent = new Map<Dot, Said>(), sure = ({ op: { m } }: Said): boolean => (m ?? 'Asserted') === 'Asserted';
  const first = new Map<string, Said[]>(), wide = (x: Said): boolean => find(x.op.s) === WORLD && x.op.in === undefined, contrary = (x: Said, f: Said): boolean => sameVal(f.op.o, x.op.o) !== sure(x);
  /** One keeper can found a world on something. To found it on something else after that takes as many as it takes to overturn it. */
  const founds = (x: Said): boolean => wide(x) && isAxiom(x) && !(first.get(x.op.p) ?? []).some((f) => f.at !== x.at && live(f.dot) && contrary(x, f) && overlap(x.op.t, f.op.t) && store.before(f.at, x.at));
  /** Whether it is as those who keep this universe have it. A dial of the whole world takes as many of them as a founding claim does. */
  const ours = (x: Saying): boolean => (isSaid(x) && isDial(x.op.p) && find(x.op.s) === WORLD ? enough(x) || founds(x) : settled(x));
  if (!free) {
    const dials = says.filter((x) => isDial(x.op.p));
    for (const x of dials) if (wide(x) && sure(x) && isAxiom(x)) push(first, x.op.p, x);
    const ended = new Set(overs.flatMap((x) => (settled(x) ? (x.op as { readonly over: readonly Dot[] }).over : []))), stands = (x: Said): boolean => live(x.dot) && (isAxiom(x) || !ended.has(x.dot));
    // To allow what goes against a founding claim is to overturn it, though whoever asked had not named it. What was founded after that is not touched by it.
    if (first.size > 0) for (const x of dials) if (wide(x) && x.op.m !== 'Hypothetical' && allowed(x) && stands(x)) for (const f of first.get(x.op.p) ?? []) {
      if (f !== x && live(f.dot) && contrary(x, f) && covers(x.op.t, f.op.t) && (voted.get(x.dot) ?? []).some((h) => store.before(f.at, h))) push(kills, f.dot, x);
    }
    for (const x of dials) if (first.has(x.op.p) && sure(x) && ours(x) && stands(x)) push(founded, x.op.p, x);
    // Once nobody who keeps it says anything of a dial for the whole world, it is no longer a rule of it.
    for (const [p, xs] of founded) if (!xs.some(wide)) founded.delete(p);
    // Where a rule holds for some years, to say that it is another year is to turn it.
    if ([...founded.values()].some((xs) => xs.some((x) => !always(x.op.t)))) for (const x of says) if (x.op.p === 'now' && wide(x) && sure(x) && ours(x) && stands(x)) push(founded, 'now', x);
    /** What a claim about a founding dial goes against, if it is not already so. Without a word of its own a place goes as the world does. */
    const turns = ({ op: { s: id, p, o, t, in: said, m } }: Said, all: readonly Said[]): Said | undefined => {
      const s = find(id), scope = said === undefined ? undefined : find(said), world = all.filter(wide), near = all.filter((f) => find(f.op.s) === s), at = (i: Id | undefined): Said[] => near.filter((f) => (f.op.in === undefined ? undefined : find(f.op.in)) === i);
      if (m === 'Counterfactual') return [...near, ...world].find((f) => sameVal(f.op.o, o) && overlap(f.op.t, t));
      const own = at(scope), so = own.length > 0 ? own : near.length > 0 ? at(undefined) : world, against = so.find((f) => !sameVal(f.op.o, o) && overlap(f.op.t, t));
      // Whoever rewrites some years of a rule says the rest of it again as it was.
      if (!against && (so.length > 0 ? so : world).concat(first.get(p) ?? []).some((f) => sameVal(f.op.o, o) && covers(f.op.t, t)) && (so.length > 0 || near.length === 0)) return undefined;
      return against ?? so[0] ?? near[0] ?? world[0];
    };
    /** The founding dial that what a deed, a law or a story comes to would turn. */
    const turned = (x: Said): Said | undefined => {
      if (founded.size === 0 || !ENDS.includes(x.op.p) || !sure(x)) return undefined;
      for (const p of changes(bringsAbout(x.op.p, x.op.o))) { const f = founded.get(p); if (f) return f.find(wide); }
      return undefined;
    };
    for (const x of says) if (x.op.p === 'kind' && x.op.o === 'law' && sure(x) && !rules.has(find(x.op.s)) && settled(x)) rules.set(find(x.op.s), x);
    const doing = says.flatMap((x) => { const of = turned(x); return of ? [{ x, of, ours: settled(x) }] : []; }), known = new Set(doing.flatMap((d) => (d.ours && !ended.has(d.x.dot) ? [d.x.read.k] : []))), wants = new Map<Id, Said>();
    for (const { x, of, ours } of doing) { const s = find(x.op.s); if (ours) { if (!ended.has(x.dot) && !rules.has(s)) rules.set(s, x); } else if (!known.has(x.read.k) && !wants.has(s)) wants.set(s, of); }
    /** Whether it came with what a keeper let through: the same person had said it of the same deed by then. What anybody else adds is still asked for. */
    const came = (x: Said, r: Said): boolean => r.op.p !== 'kind' && x.by === r.by && (voted.get(r.dot) ?? []).some((h) => store.before(x.at, h));
    // Half a deed is another deed: what it costs waits with what it does, and one end of a story with the other.
    const bends = (x: Said): Said | undefined => {
      const { s, p, m } = x.op, all = founded.get(p);
      if (m === 'Hypothetical') return undefined;
      const rule = RULE.has(p) ? rules.get(find(s)) : undefined;
      return (all && turns(x, all)) ?? (rule && came(x, rule) ? undefined : rule) ?? (ENDS.includes(p) ? wants.get(find(s)) : undefined);
    };
    const on = says.flatMap((x) => { const of = bends(x); return of ? [{ x, of, ours: ours(x) }] : []; }), theirs = new Set(on.flatMap(({ x, ours }) => (ours && stands(x) ? [x.read.k] : [])));
    for (const { x, of, ours } of on) if (!ours && !theirs.has(x.read.k)) bent.set(x.dot, of);
  }
  /** Whether a guest would undo part of a law, or what a keeper says of a founding dial. How a law is named and told anybody may say better. */
  const undoes = (x: Saying, t: Saying): boolean => isSaid(t) && ((founded.has(t.op.p) && sure(t) && ours(t) && !(find(t.op.s) === WORLD ? enough(x) : settled(x)))
    || (rules.has(find(t.op.s)) && settled(t) && !settled(x) && !(isSaid(x) && !RULE.has(t.op.p) && x.op.p === t.op.p && find(x.op.s) === find(t.op.s))));
  each((x, d, t) => {
    if (ruling(t) || bent.has(x.dot)) return;
    if (!undoes(x, t)) push(kills, d, x); else if (!isSaid(x) || x.read.k !== t.read?.k) inert.push([x, t]);
  });
  /** The commits whose word put an end to a claim. An overturning that waited for its keepers is their act, and happens where they were when they agreed. */
  const hands = (x: Saying, d: Dot): readonly Hex[] => {
    const t = at(d);
    if (free || !t || !isAxiom(t)) return [x.at];
    const theirs = voted.get(x.dot) ?? [];
    return theirs.length === 0 || realms.some((r) => behind(x, r)) ? [x.at, ...theirs] : theirs;
  };

  const laws: string[] = [...LAWFUL], holds: { readonly keys: Set<string>; readonly dots: ReadonlySet<Dot> }[] = [], asks: { readonly x: Saying; readonly on: Saying | null }[] = [], held: Saying[] = [];
  for (const x of sames) if (live(x.dot) && !settled(x)) asks.push({ x, on: null });
  for (const x of decrees) if (live(x.dot)) { if (!may(x)) asks.push({ x, on: null }); else if (x.op.op === 'law') laws.push(canonical(x.op.law)); else held.push(x); }
  for (const [x, on] of inert) if (live(x.dot) && live(on.dot)) asks.push({ x, on });

  // Whose word an oath is. Of somebody known here by several names, one of them a walker's, the walker's key.
  const keyed = new Map<Id, Id[]>(), judged = new Map<Dot, boolean>();
  for (const id of uniq([...up.keys(), ...up.values()])) if (id.startsWith(WALKER)) push(keyed, find(id), id);
  const walkers = (o: Op): readonly Id[] | undefined => { const w = swears(o); return w === undefined ? undefined : keyed.get(find(w)) ?? (w.startsWith(WALKER) ? [w] : undefined); };
  /** The oaths a claim says again for whoever swore them: of the same thing, or of the one of two that their account went to, and on no other grounds than theirs. */
  const follows = (x: Said): readonly Said[] => {
    const who = find(swears(x.op) as Id), why = x.op.because ?? [], split = (): boolean => (sayings.get(x.at) ?? []).some((y) => isSaid(y) && y.op.s === x.op.s && y.op.p !== 'vouched' && (y.op.over ?? []).some((d) => why.includes(d)));
    const on = (x.op.over ?? []).flatMap((d) => { const y = at(d), w = y && swears(y.op); return y && isSaid(y) && w !== undefined && find(w) === who && y.read.m === 'Asserted' && (find(y.op.s) === find(x.op.s) || split()) ? [y] : []; });
    return on.some((y) => (y.op.because ?? []).length > 0) === why.length > 0 && why.every((d) => on.some((y) => y.op.because?.includes(d))) ? on : [];
  };
  /** Whether an oath is the word of whoever is said to have sworn it. One can stand on another a long way back, so this keeps its own list of what is left to look at. */
  const sworn = (x: Said): boolean => {
    const todo: Said[] = [x];
    for (let y = todo.pop(); y; y = todo.pop()) {
      if (judged.has(y.dot)) continue;
      const ws = walkers(y.op), on = !ws || ws.includes(visitorId(y.by)) ? null : may(y) ? follows(y) : [], next = on?.filter((z) => !judged.has(z.dot)) ?? [];
      if (on === null) judged.set(y.dot, true); else if (next.length > 0) todo.push(y, ...next); else judged.set(y.dot, on.some((z) => judged.get(z.dot)));
    }
    return judged.get(x.dot) === true;
  };

  const mine = new Map<Dot, Read>(), other = (id: Id): boolean => up.has(id);
  /** A claim as it reads here, with every name replaced by the one that stands for it. */
  const readHere = (x: Said): Read => {
    const r = x.read, hearsay = r.m === 'Asserted' && (x.op.p === 'vouched' ? !sworn(x) : x.op.p === 'name' && r.in === undefined && r.s.startsWith(WALKER) && r.s !== visitorId(x.by) && !settled(x));
    if (!hearsay && (up.size === 0 || !(other(r.s) || (r.in !== undefined && other(r.in)) || r.names.some(other)))) return r;
    let m = mine.get(x.dot);
    if (!m) {
      const s = find(r.s), v = renamed(r.o, find), scope = r.in === undefined ? undefined : find(r.in);
      mine.set(x.dot, m = readOf({ op: 'say', p: x.op.p, s, o: v, ...(x.op.t ? { t: x.op.t } : {}), ...(scope !== undefined ? { in: scope } : {}), m: hearsay ? 'Hypothetical' : r.m }));
    }
    return m;
  };

  // Facts: what is said, once, however many say it.
  type Draft = { -readonly [K in keyof Fact]: Fact[K] } & { dots: Dot[]; because: (readonly Dot[])[]; who: Pubkey[] };
  /** A claim, what it is compared by, its sayings that stand, and those of others that were since said again. */
  interface Entry { readonly f: Draft; readonly v: string; readonly now: Said[]; then: Said[] | null; rests: (readonly string[] | null)[] | null }
  const erased = new Map<string, readonly Say[]>(), made = new Map<string, Entry>(), dead: Said[] = [];
  for (const x of says) {
    const waits = bent.get(x.dot);
    if (waits) { if (live(x.dot)) asks.push({ x, on: waits }); continue; }
    if (!live(x.dot)) { dead.push(x); continue; }
    const r = readHere(x), o = x.op;
    let e = made.get(r.k);
    if (e) { e.f.dots.push(x.dot); e.now.push(x); } else {
      const f: Draft = { k: r.k, s: r.s, p: o.p, o: r.o, m: r.m, axiom: false, dots: [x.dot], because: [], who: [x.by] };
      if (!always(o.t)) f.t = o.t as Span;
      if (r.in !== undefined) f.in = r.in;
      made.set(r.k, e = { f, v: r.v, now: [x], then: null, rests: null });
    }
    if (o.axiom) { if (may(x)) e.f.axiom = true; else asks.push({ x, on: null }); }
    // A guest settled what somebody had sworn to. The oath goes along once a keeper agrees that it was settled.
    else if (r.m !== x.read.m && o.p === 'vouched' && !may(x) && follows(x).some(sworn)) asks.push({ x, on: null });
  }
  // Said again by somebody else, or settled over: the first who said it has not unsaid it.
  for (const x of dead) {
    const k = readHere(x).k, e = made.get(k);
    if (e && !(kills.get(x.dot) ?? []).some((y) => y.by === x.by && !(isSaid(y) && readHere(y).k === k))) { if (e.then) e.then.push(x); else e.then = [x]; }
  }
  const keyOf = (d: Dot): string | undefined => { const x = at(d); return x && isSaid(x) ? readHere(x).k : undefined; };
  const voices = (k: string): readonly Said[] => { const e = made.get(k); return e ? (e.then ? [...e.now, ...e.then] : e.now) : []; }, resting: Entry[] = [];
  for (const e of made.values()) {
    if (e.now.length > 1 || e.then) { e.f.dots.sort(by); e.f.who = uniq(voices(e.f.k).map((x) => x.by)); }
    if (!e.now.some((x) => x.op.because && x.op.because.length > 0)) continue;
    const under: (readonly string[] | null)[] = [], named: { readonly dot: Dot; readonly on: readonly Dot[] }[] = [];
    for (const x of e.now) {
      const on = x.op.because ?? [], keys = new Set<string>(), over = x.op.over;
      if (on.length > 0) named.push({ dot: x.dot, on: uniq(on.map((d) => { const n = live(d) ? undefined : keyOf(d); return n === undefined ? d : made.get(n)?.f.dots[0] ?? d; })) });
      let alone = true, gone = false;
      for (const d of on) {
        if (over?.includes(d)) continue;
        const y = at(d);
        // It rests on something outside this history, or on a law, or on what waits to be allowed: that is not taken from under it here.
        if (!y || ((!isSaid(y) || bent.has(d)) && live(d))) { alone = true; gone = false; keys.clear(); break; }
        alone = false;
        const n = isSaid(y) ? readHere(y).k : '';
        if (made.has(n)) keys.add(n); else gone = true;
      }
      under.push(alone && !gone ? null : [...keys].sort(by));
    }
    e.f.because = named.sort((a, b) => by(a.dot, b.dot)).map((x) => x.on);
    e.rests = under; resting.push(e);
  }
  const facts: Fact[] = [...made.values()].map((e) => e.f).sort((a, b) => by(a.k, b.k)), bySubject = new Map<Id, Fact[]>();
  for (const f of facts) push(bySubject, f.s, f);
  for (const x of held) {
    const names = (x.op as { readonly dots: readonly Dot[] }).dots;
    holds.push({ keys: new Set(names.flatMap((d) => keyOf(d) ?? [])), dots: new Set(names) });
  }

  let told: Set<string> | undefined;
  const once = (s: Id, o: Val): boolean => { told ??= new Set(says.flatMap((x) => { const r = readHere(x); return x.op.p === 'says' && x.op.m !== 'Counterfactual' ? [`${r.s}\n${r.v}`] : []; })); return told.has(`${find(s)}\n${canonical(plain(o))}`); };
  const lawful = uniq(laws), lawList = lawful.map((l) => JSON.parse(l) as Law), words = wordsFor(find, (s) => bySubject.get(s) ?? [], once);
  const found = new Paradoxes({ facts, laws: lawList, value: (k) => (made.get(k) as Entry).v, find, words, holds });
  found.slots(); found.orders(); found.circles(); found.nevers(); found.space(); found.promises();
  ghosts(); hollows(); unfounded();
  const paradoxes = [...found.out.values()].sort((a, b) => by(a.id, b.id)), open = paradoxes.filter((p) => !p.held && !p.soft);
  const hash = sha256(canonical([facts.map((f) => f.k), lawful, open.map((p) => p.id), paradoxes.filter((p) => p.held && !p.soft).map((p) => p.id)]));

  /** One hand took a claim back while another, not knowing, rewrote it. */
  function ghosts(): void {
    const quarrels: { readonly f: Fact; readonly kept: readonly Hex[]; readonly gone: ReadonlyMap<string, readonly Hex[]> }[] = [];
    for (const [d, ks] of kills) {
      if (ks.length < 2) continue;
      const kept = ks.filter((x) => x.op.op === 'say' && live(x.dot)), gone = kept.length === 0 ? [] : ks.filter((x) => x.op.op === 'unsay');
      if (gone.length === 0) continue;
      // However many times one commit takes a thing back, it is one hand.
      const hs = new Map(gone.map((x) => { const h = hands(x, d); return [h.join(), h] as const; }));
      for (const y of kept) { const f = made.get(keyOf(y.dot) ?? '')?.f; if (f) quarrels.push({ f, kept: hands(y, d), gone: hs }); }
    }
    if (quarrels.length === 0) return;
    const before = store.among(quarrels.flatMap((q) => [...q.kept, ...[...q.gone.values()].flat()])), known = (as: readonly Hex[], bs: readonly Hex[]): boolean => as.some((a) => bs.some((b) => before(a, b) || before(b, a)));
    for (const { f, kept, gone } of quarrels) if ([...gone.values()].some((h) => !known(h, kept))) found.raise('ghost', [f], { about: f.s, says: `${ONE}${still(f).replace(/^(?:An?|The) (?=\S)/, (a) => a.toLowerCase()).replace(/(?<![.!?]")$/, '.')}${NONE}` });
  }
  /** What one side goes on saying. A name that went with the rest is still what a thing was called, and what somebody wrote stands as their own words. */
  function still(f: Fact): string {
    const now = words.name(f.s), was = facts.some((x) => x.p === 'name' && find(x.s) === f.s) || f.s === WORLD ? [] : uniq(dead.flatMap(({ op: { s, p, o, in: scope } }) => (p === 'name' && scope === undefined && typeof o === 'string' && find(s) === f.s ? [o] : [])));
    const who = was.length === 1 ? (was[0] as string).replace(/^The /, 'the ') : now, v = words.value(f.o, f.p), plain = f.m === 'Asserted' && f.in === undefined;
    if (plain && f.p === 'state' && typeof f.o === 'string') return `${who} is “${f.o}”${words.years(f.t)}`;
    if (plain && f.p !== 'name' && v.startsWith('"')) return `${who}: ${v}`;
    const said = words.said(f); return said.startsWith(now) ? `${who}${said.slice(now.length)}` : said;
  }
  /** A question with one answer, and none left: each of several hands left something in it, and between them they took out everything. */
  function hollows(): void {
    const slots = new Map<string, Said[]>();
    for (const x of dead) if (found.one.has(x.op.p)) {
      const r = readHere(x);
      if (!(bySubject.get(r.s) ?? []).some((f) => f.p === x.op.p && f.in === r.in)) push(slots, canonical([r.s, x.op.p, r.in ?? null]), x);
    }
    const empty = [...slots].sort((a, b) => by(a[0], b[0])).flatMap(([slot, ds]) => {
      const ends = ds.map((d) => ({ at: d.at, by: uniq((kills.get(d.dot) ?? []).flatMap((k) => hands(k, d.dot))) })), all = uniq(ends.flatMap((e) => e.by));
      return all.length < 2 ? [] : [{ slot, ds, ends, all }];
    });
    if (empty.length === 0) return;
    const before = store.among(empty.flatMap((x) => [...x.all, ...x.ends.map((e) => e.at)]));
    for (const { slot, ds, ends, all } of empty) {
      const top = all.filter((x) => !all.some((y) => y !== x && before(x, y)));
      if (top.length < 2) continue;
      // One keeper's word may not have been enough, but it says what they meant to leave. Keepers who agree to take something out leave no hole.
      const leftSome = (c: Hex): boolean => ends.some((e) => before(e.at, c) && !e.by.some((h) => before(h, c)));
      if (!top.every(leftSome)) continue;
      const first = ds[0] as Said, s = readHere(first).s, dots = ds.map((d) => d.dot).sort(by);
      const id = found.raise('hollow', [], { about: s, key: slot, dots, says: `${words.capital(words.name(s))}: ${words.label(first.op.p)}. Each of ${top.length} hands took out another's answer, and none is left.` });
      const said = new Map<string, Say>();
      for (const d of [...ds].sort((a, b) => by(readHere(a).k, readHere(b).k) || by(a.dot, b.dot))) { const r = readHere(d); if (!said.has(r.k)) said.set(r.k, claimOf(d)); }
      erased.set(id, [...said.values()]);
    }
  }
  /** Something it rested on is gone, and nobody says it on any other ground. */
  function unfounded(): void {
    for (const { f, now, rests } of resting) {
      if (f.m !== 'Asserted' || !rests || rests.some((x) => x === null)) continue;
      const lost = now.map((x) => (x.op.because ?? []).find((d) => !(x.op.over ?? []).includes(d) && !made.has(keyOf(d) ?? '')));
      const one = lost.some((d) => d === undefined) ? undefined : at(lost[0] as Dot);
      if (one) found.raise('unfounded', [f], { about: f.s, soft: true, says: `${words.claim(f)}. It rests on something since taken back${isSaid(one) ? `: ${words.claim(claimOf(one))}` : ''}.` });
    }
  }
  /** What was said, under the names used here. */
  function claimOf(x: Said): Say { const r = readHere(x), { in: _, m: __, ...rest } = x.op; return { ...rest, s: r.s, o: r.o, ...(r.m === 'Asserted' ? {} : { m: r.m }), ...(r.in !== undefined ? { in: r.in } : {}) }; }

  let to: Map<Id, Fact[]> | undefined;
  const v: View = {
    u, heads, facts, paradoxes, open, hash, laws: lawList,
    asks: askedFor(),
    fact: (k) => made.get(k)?.f,
    of: (s, p) => { const l = bySubject.get(find(s)) ?? []; return p === undefined ? l : l.filter((f) => f.p === p); },
    to: (o) => {
      if (!to) { to = new Map(); for (const f of facts) for (const r of refsIn(f.o)) push(to, r, f); }
      return to.get(find(o)) ?? [];
    },
  };
  /** What each asks, in the order they are said in. One saying can ask for several things, and whoever allows it is told of all of them. */
  function askedFor(): View['asks'] {
    const out = new Map<Dot, string[]>();
    for (const { x, on } of asks.sort((a, b) => by(a.x.dot, b.x.dot))) {
      const says = out.get(x.dot) ?? [], one = asking(x, on);
      // What it would put in place of a founding claim is told along with that.
      if (on && bent.get(x.dot) !== on && bent.has(x.dot) && isSaid(on) && founded.get(on.op.p)?.includes(on) && isSaid(x) && x.op.p === on.op.p) { out.set(x.dot, says); continue; }
      if (!says.includes(one)) says.push(one);
      out.set(x.dot, says);
    }
    return [...out].map(([dot, says]) => ({ dot, says: says.map((s, i) => (i === 0 ? s : s.replace(/^Asks/, 'It also asks'))).join(' ').replace(/([.!?]["”])\./g, '$1') }));
  }
  /** What a deed, a law or a story would do to the dials this world was founded on. */
  function turning(x: Said): string {
    const it = (e: Effect): string[] => { const [t, how] = 'set' in e ? [e.set, 'becomes'] : 'also' in e ? [e.also, 'becomes'] : 'add' in e ? [e.add, 'changes by'] : 'drop' in e ? [e.drop, ''] : [null, '']; return t && founded.has(t[1]) ? [`the ${words.label(t[1])} ${how === '' ? 'is done away with' : `${how} ${words.value(t[2] as Val, t[1])}`}`] : []; };
    return uniq(flatEffects(bringsAbout(x.op.p, x.op.o)).flatMap(it)).join(', and ');
  }
  /** What somebody who reads this world would call what is asked about: only some of what turns a world is a law. */
  function sort(x: Saying): string { const k = isSaid(x) ? (bySubject.get(find(x.op.s)) ?? []).find((f) => f.p === 'kind')?.o : undefined; return k === 'thread' ? 'a story' : k === 'deed' ? 'a deed' : 'a law'; }
  function asking(x: Saying, on: Saying | null): string {
    if (on && bent.get(x.dot) === on && isSaid(x)) {
      const what = turning(x), said = what === '' ? words.claim(claimOf(x)) : `${words.capital(words.name(x.op.s))}: ${what}`, waits = isSaid(on) && founded.has(on.op.p), deed = waits && on.op.p !== x.op.p;
      if (!waits) return `Asks to change ${isSaid(on) && on.op.p !== 'kind' ? 'something that turns a rule this world was founded on' : `${sort(on)} of this world`}: ${said}.`;
      if (deed) return what === '' ? `Asks for the rest of something that turns a rule this world was founded on: ${said}.` : `Asks for something that turns a rule this world was founded on. ${said}.`;
      return wide(x) && isAxiom(on) ? `Asks to overturn a founding claim: ${words.claim(claimOf(on))}. In its place: ${said}.` : `Asks for a rule of its own beside one this world was founded on: ${said}.`;
    }
    if (on && isSaid(on) && !isAxiom(on) && founded.has(on.op.p)) return `Asks to take back a rule of this world: ${words.claim(claimOf(on))}.`;
    if (on && isSaid(on) && !isAxiom(on)) return `Asks to take back ${sort(on)} of this world, or some of it: ${words.capital(words.name(on.op.s))}.`;
    if (on && isSaid(on)) return `Asks to overturn a founding claim: ${words.claim(claimOf(on))}.`;
    if (on?.op.op === 'law') return `Asks to do away with a law: ${words.law(on.op.law)}`;
    if (on?.op.op === 'same') return `Asks that ${words.name(on.op.a)} and ${words.name(on.op.b)} be two things again.`;
    if (on) return 'Asks to reopen a paradox that was left standing.';
    if (x.op.op === 'same') return `Asks that ${words.name(x.op.a)} and ${words.name(x.op.b)} be one thing under two names.`;
    if (x.op.op === 'law') return `Asks for a law: ${words.law(x.op.law)}`;
    if (isSaid(x) && !x.op.axiom) return `Asks that an oath go with the account it was given to: ${words.claim({ ...claimOf(x), m: 'Asserted' })}.`;
    if (isSaid(x)) return `Asks that this be a founding claim: ${words.claim(claimOf(x))}.`;
    const kept = x.op.op === 'hold' ? uniq(x.op.dots.flatMap((d) => keyOf(d) ?? [])).flatMap((k) => made.get(k)?.f ?? []) : [];
    return `Asks that a paradox be left standing${kept.length > 0 ? `: ${kept.slice(0, 3).map((f) => words.claim(f)).join('; ')}` : ''}.`;
  }
  const presents = says.flatMap((x) => (x.op.p === 'now' && wide(x) && sure(x) && live(x.dot) && typeof x.op.o === 'number' ? [{ at: x.at, year: x.op.o }] : [])), several = new Set(presents.map((x) => x.year)).size > 1, era = new Map<Id, number | null>(), eras = new Map<Hex, number | null>();
  /** The one present year said before a commit or after it. */
  const eraOf = (id: Hex): number | null => {
    let y = eras.get(id);
    if (y === undefined) { const near = new Set(presents.flatMap((n) => (store.before(n.at, id) || store.before(id, n.at) ? [n.year] : []))); eras.set(id, y = near.size === 1 ? [...near][0] as number : null); }
    return y;
  };
  const yearOf = (id: Id): number | null => {
    const s = find(id); if (!several || s === WORLD) return null;
    let y = era.get(s);
    if (y === undefined) {
      const all = (bySubject.get(s) ?? []).filter((f) => f.m === 'Asserted'), kinds = all.filter((f) => f.p === 'kind'), near = new Set((kinds.length > 0 ? kinds : all).flatMap((f) => f.dots).flatMap((d) => eraOf(d.slice(0, 64)) ?? []));
      era.set(s, y = near.size === 1 ? [...near][0] as number : null);
    }
    return y;
  };
  insides.set(v, {
    store, keepers: new Set(keepers), find, keyOf, words, erased, once, yearOf,
    stands: (d) => (at(d) ? live(d) : undefined),
    endedBy: (d) => (kills.get(d) ?? []).map((x) => x.dot).sort(by),
    valueOf: (f) => made.get(f.k)?.v ?? canonical(plain(f.o)),
    allowed: (k) => !free && made.get(k)?.now.some(allowed) === true,
    voices,
    rests: (k) => made.get(k)?.rests ?? [],
    circles: (among) => found.around(among),
    apart: (p, among, most = Infinity) => found.apart.get(p.id)?.(among, most) ?? [],
  });
  return v;
}

type Line = NonNullable<ViewOptions['lineage']>[number];
/**
 * What a universe came from. `all`: every moment its past was somebody else's, to the root. `line`: each universe on the way, as it was left. `whole`: that
 * everything on the way is here, so there is nothing more to learn of it.
 */
interface Descent { readonly all: readonly Hex[]; readonly line: ReadonlyMap<string, Line>; readonly whole: boolean }
const descents = new WeakMap<Store, Map<UniverseId, Descent>>();
/** A charter names what it came from by its hash, so a line of them never comes round to itself. It can be any length: whoever is sent one has not chosen it. */
function descentOf(store: Store, u: UniverseId): Descent {
  let known = descents.get(store);
  if (!known) descents.set(store, known = new Map());
  const now = new Map<UniverseId, Descent>(), had = known, of = (x: UniverseId): Descent | undefined => had.get(x) ?? now.get(x), here = (h: Hex): boolean => store.commits.has(h), todo = [u];
  for (let x = todo[todo.length - 1]; x !== undefined; x = todo[todo.length - 1]) {
    if (of(x)) { todo.pop(); continue; }
    const c = store.charters.get(x), from = c?.from ?? [], next = from.filter((f) => !of(f.u)).map((f) => f.u);
    if (next.length > 0) { todo.push(...next); continue; }
    todo.pop();
    const ups = from.map((f) => of(f.u) as Descent), named = uniq([...from.flatMap((f) => f.heads), ...ups.flatMap((y) => y.all)]), met = named.every(here), line = new Map(ups.length === 1 ? ups[0]?.line : ups.flatMap((y) => [...y.line]));
    from.forEach((f, i) => {
      const p = store.charters.get(f.u), since = ups[i]?.all ?? [], k = `${f.u} ${f.heads.join(' ')}`;
      if (!p || line.has(k)) return;
      // One that was left as it was begun settled nothing: no word in its own past can name it, since its name is made of that past.
      const before = since.every(here) && f.heads.every(here) ? store.closure(since) : null;
      if (!before || !f.heads.every((h) => before.has(h))) line.set(k, { u: f.u, heads: f.heads, keepers: p.keepers, quorum: p.quorum, since, ...(p.public ? { public: true } : {}) });
    });
    // A charter on the way that is not here yet may still come, or a commit, and then there is more to say. Of what is all here the latest are enough.
    const whole = c !== undefined && met && ups.every((y) => y.whole);
    (whole ? had : now).set(x, { all: met ? store.frontier(named) : named, line, whole });
  }
  return of(u) as Descent;
}

/** The view of a universe at its heads (or at some earlier ones), with its keepers, quorum and lineage to the root. view(fork(u)).hash === view(u).hash at the moment of forking. */
export function viewOf(store: Store, u: UniverseId, at?: readonly Hex[], vote?: Vote): View {
  const charter = store.charters.get(u);
  if (!charter) throw new Refusal('unknown-universe', 'This device has not met that universe.', 'Take it in first, or choose one from the Loom.');
  const lineage = [...descentOf(store, u).line].sort((a, b) => by(a[0], b[0])).map((x) => x[1]);
  return view(store, at ?? store.heads(u), { u, keepers: charter.keepers, quorum: charter.quorum, ...(charter.public ? { public: true } : {}), lineage, ...(vote ? { vote } : {}) });
}

// ── numbers as somebody would say them ─────────────────────────────────────────────────

export const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const num = (n: number): string => (Number.isInteger(n) && n >= 1 && n <= 12 ? COUNT[n] as string : String(Math.round(n * 1000) / 1000));
export const some = (n: number, one: string, many = `${one}s`): string => `${n === 0 ? 'no' : num(n)} ${n === 1 ? one : many}`;
export const metres = (n: number): string => (n < 1 && n > 0 ? some(Math.round(n * 100), 'centimetre') : some(Math.round(n * 10) / 10, 'metre'));
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const way = (x: number, z: number): string => WINDS[Math.floor((bearing(Math.round(x * 1000), Math.round(z * 1000)) + 64) / 128) % 8] as string;
export const far = (x: number, z: number): number => Math.round(dist(0, 0, Math.round(x * 1000), Math.round(z * 1000)) / 100) / 10;
export const pair = (v: Val | undefined): readonly [number, number] | undefined => { if (!Array.isArray(v)) return undefined; const [x, z] = v as readonly Val[]; return typeof x === 'number' && typeof z === 'number' ? [x, z] : undefined; };
/** Width, height and depth, the way a carpenter would say it. */
export const measure = ([w, h, d]: readonly number[]): string => {
  const [a = 0, c = 0, e = 0] = [w, h, d], cm = a < 1 && c < 1 && e < 1, at = (n: number): number => (cm ? Math.round(n * 100) : Math.round(n * 10) / 10), plain = [a, c, e].every((n) => Number.isInteger(at(n)) && at(n) <= 12), k = (n: number): string => (plain ? num(at(n)) : String(at(n))), unit = `${cm ? 'centimetre' : 'metre'}${at(a) === 1 ? '' : 's'}`;
  return a === e ? `${k(a)} ${unit} across and ${k(c)} high` : `${k(a)} ${unit} by ${k(e)}, and ${k(c)} high`;
};
/** Where a place is on the map of what it lies in. Under a mile is no distance to print. */
export const lying = ([x, z]: readonly [number, number], unit: string): string => { const d = far(x, z); return d < 0.3 ? 'in the middle' : d < 1 ? `a little ${way(x, z)} of the middle` : `${num(Math.round(d))} ${Math.round(d) === 1 ? unit.slice(0, -1) : unit} ${way(x, z)} of the middle`; };
export const standing = (p: readonly [number, number]): string => (far(p[0], p[1]) < 1 ? 'in the middle' : `${metres(Math.round(far(p[0], p[1])))} ${way(p[0], p[1])} of the middle`);
export const facing = (deg: number): string => WINDS[Math.floor(((((Math.round(deg) % 360) + 360) % 360) + 22.5) / 45) % 8] as string;
/** A claim that is only numbers, as somebody would say it: where a thing stands, which way it faces, how big it is. Undefined for every other claim. */
export const measured = (p: string | undefined, v: Val): string | undefined => {
  const at = p === 'at' || p === 'lies' ? pair(v) : undefined;
  if (at) return p === 'at' ? standing(at) : lying(at, 'miles');
  if (p === 'turn' && typeof v === 'number') return facing(v);
  return p === 'size' && Array.isArray(v) && v.length === 3 && (v as readonly Val[]).every((n) => typeof n === 'number') ? measure(v as readonly number[]) : undefined;
};
/** The same to the last figure, for two that would otherwise read alike. */
export const exactly = (p: string | undefined, v: Val): string => {
  const at = p === 'at' || p === 'lies' ? pair(v) : undefined, unit = p === 'lies' ? 'mile' : 'metre', side = (n: number, a: string, b: string): string[] => (n === 0 ? [] : [`${Math.abs(n)} ${unit}${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? a : b}`]);
  if (at) { const both = [...side(at[0], 'east', 'west'), ...side(at[1], 'south', 'north')]; return both.length === 0 ? 'in the very middle' : `${both.join(' and ')} of the middle`; }
  if (p === 'size' && Array.isArray(v)) return `${(v as readonly Val[]).map(String).join(' by ')} metres, wide, high and deep`;
  return p === 'turn' ? `${String(v)} degrees round from north` : String(v);
};

/** What a name is the name of ends where one of these begins: the hills over the bay are hills, and the peg where he stops is a peg. */
export const HEAD = / (?:of|at|in|on|by|with|from|for|to|under|over|outside|inside|within|without|above|below|behind|before|after|between|through|upon|off|that|which|who|whom|whose|where|when|while|why|how|nobody|nothing|there|he|she|it|they|we|you|I)(?: .*)?$/;
const SEVERAL: ReadonlySet<string> = new Set('teeth feet men women people folk children geese mice two three four five six seven eight nine ten eleven twelve both'.split(' '));
/** Whether a name is the name of several. Whoever is one person never is, whatever they are called. */
export const severalOf = (kind: string, title: string): boolean => {
  const last = /(\S+)$/.exec(title.replace(HEAD, ''))?.[1]?.toLowerCase() ?? '', folk = kind === 'faction' && /(?:folk|men|people)$/.test(last);
  if (kind === 'people') return true;
  if (!['good', 'species'].includes(kind) && !(['faction', 'site', 'thing', 'place', 'region', 'faith'].includes(kind) && /^the /i.test(title))) return folk;
  return folk || SEVERAL.has(last) || (/[^suiao']s$/.test(last) && !/^(?:news|thanks)$/.test(last));
};

// ── words ───────────────────────────────────────────────────────────────────────────────

/** How a paradox, a law or a claim is said to a person. */
export interface Words {
  /** What an entity is called, or its id made readable. */
  name(id: Id): string;
  capital(s: string): string;
  /** How a predicate is said of somebody: "lives in", and of a people "live in". */
  turn(id: Id, p: string): string | undefined;
  /** How one is said to be at a place, where its world has said: on a shore, at a crossing. */
  at(id: Id): string | undefined;
  /** The same claim's answer, to go on from "is" or "lives": on the hill, in the yard. For every other claim it is the value. */
  goes(v: Val, p: string, beside?: readonly Val[]): string;
  /** He, she, it or they, as the world says; and where it says nothing, they for whoever has a mind of their own. */
  they(id: Id): string;
  /** What a predicate asks after. */
  label(p: string): string;
  /** `beside`: what else is said to be the answer. Two spots that would be told in the same words are told to the last figure. */
  value(v: Val, p?: string, beside?: readonly Val[]): string;
  /** The same, to begin a sentence with. */
  claim(f: Claim): string;
  said(f: Claim): string;
  law(l: Law): string;
  /** "in Karrow", "according to the Roll". */
  scope(id: Id): string;
  years(t: Span | undefined): string;
}
/** How a predicate is said in a sentence: of one thing, and of what is only said. */
const TURNS: Readonly<Record<string, readonly [is: string, said: string]>> = {
  'kind': ['is a', 'to be'], 'name': ['is called', 'to be called'], 'called': ['is also called', 'to be called'], 'part-of': ['is part of', 'to be part of'],
  'within': ['is', 'to be'], 'lies': ['lies', 'to lie'], 'form': ['has the shape of a', 'to have the shape of'], 'stuff': ['is made of', 'to be'],
  'at': ['stands', 'to stand'], 'turn': ['faces', 'to face'], 'size': ['measures', 'to measure'], 'state': ['is', 'to be'], 'owner': ['belongs to', 'to belong to'],
  'maker': ['was made by', 'to have been made by'], 'bears': ['reads', 'to read'], 'vouched': ['is vouched for by', 'to be vouched for by'], 'scan': ['is drawn from', 'to be drawn from'], 'leads-to': ['opens on', 'to open on'],
  'species': ['is one of', 'to be one of'], 'eats': ['eats', 'to eat'], 'lives': ['lives', 'to live'], 'needs': ['needs', 'to need'], 'speaks': ['speaks', 'to speak'],
  'wants': ['wants', 'to want'], 'tells': ['says', 'to say'], 'custom': ['keeps a custom:', 'to keep a custom:'], 'mood': ['feels', 'to feel'], 'burden': ['is weighed down by', 'to be weighed down by'], 'asks-of': ['asks for', 'to ask for'],
  'believes': ['believes', 'to believe'], 'fears': ['fears', 'to fear'], 'follows': ['follows', 'to follow'], 'denies': ['denies', 'to deny'], 'teller': ['is told by', 'to be told by'],
  'parent': ['comes from', 'to come from'], 'of-tongue': ['is a word in', 'to be a word in'], 'sense': ['means', 'to mean'], 'root': ['comes from', 'to come from'], 'spelt': ['is said', 'to be said'],
  'when': ['happened in', 'to have happened in'], 'ended': ['ended in', 'to have ended in'], 'who': ['had a part in it for', 'to have had a part in it for'], 'led-to': ['led to', 'to have led to'],
  'born': ['was born in', 'to have been born in'], 'died': ['died in', 'to have died in'], 'built': ['was begun in', 'to have been begun in'], 'fell': ['fell in', 'to have fallen in'],
  'holds': ['holds', 'to hold'], 'rival': ['is the rival of', 'to be the rival of'], 'ruler': ['is ruled by', 'to be ruled by'], 'member': ['is one of', 'to be one of'],
  'makes': ['makes', 'to make'], 'lacks': ['lacks', 'to lack'], 'worth': ['is worth', 'to be worth'], 'counts-by': ['counts by', 'to count by'], 'takes': ['takes', 'to take'],
  'by': ['is the work of', 'to be the work of'], 'binds': ['binds', 'to bind'], 'knows': ['knows', 'to know'], 'child-of': ['is a child of', 'to be a child of'], 'wed': ['wed', 'to have wed'],
  'owes': ['owes', 'to owe'], 'carrying': ['carries', 'to carry'], 'weather': ['has', 'to have'], 'ground': ['has a ground of', 'to have a ground of'],
};
/** The same turn of a people, or of a kind or a good that goes by the name of many: gulls live where one gull lives. */
const ofMany = (turn: string): string => turn.replace(/^\S+/, (v) => ({ is: 'are', has: 'have', was: 'were', lies: 'lie' })[v] ?? (v.endsWith('ies') ? `${v.slice(0, -3)}y` : v.endsWith('s') ? v.slice(0, -1) : v));
/** Predicates whose label is a question or a verb, said as the name of what is asked. */
const ASKED: Readonly<Record<string, string>> = {
  'zero': 'first year', 'day-of': 'day of the year', 'slack': 'margin of years', 'on': 'list of what it can be done to', 'needs-that': 'list of what it needs', 'costs': 'cost', 'does': 'effect', 'refuses': 'refusal',
  'costless-because': 'reason for being free', 'each': 'hour', 'every': 'interval', 'broken': 'penalty', 'wears': 'dress', 'first': 'place in the telling', 'after': 'ending', 'lost': 'bad ending', 'roof': 'shelter from rain',
  'carried': 'lightness', 'many': 'number', 'firm': 'count of names a thing needs', 'word': 'count of things one may stand behind', 'fade': 'time for a trail to fade', 'relief': 'lie of the land', 'light-of': 'colours', 'stuff-of': 'materials', 'step': 'steps', 'inversion': 'inversion', 'now': 'present year',
};
const PLACES: ReadonlySet<string> = new Set(['place', 'region', 'site']);
/** Cut between two words where there are two, and never after a comma. */
const cutTo = (s: string, n: number): string => { if (s.length <= n) return s; const t = s.slice(0, n - 3), end = t.lastIndexOf(' '); return `${(s[n - 3] === ' ' || end < n / 2 ? t : t.slice(0, end)).replace(/[\s,;:.]+$/, '')}...`; };
/** He and him, she and her, it, or they and them, as a world says of somebody. */
export const pronounOf = (world: Pick<World, 'text'>, id: Id): readonly [is: string, them: string] => { const p = world.text(id, 'pronoun', '').trim().toLowerCase(); return p === 'he' ? ['he', 'him'] : p === 'she' ? ['she', 'her'] : p === 'it' ? ['it', 'it'] : ['they', 'them']; };
export const readable = (id: Id): string => id.replace(/~[0-9a-f-]+$/, '').replace(/^.*:(?=[^:]*[a-z0-9])/, '').replace(/[-_.~:]+/g, ' ').trim() || id;

/** `once`: whether anybody, at any time in this history, gave those words as so of it, or as possible. */
function wordsFor(find: (id: Id) => Id, about: (s: Id) => readonly Fact[], once: (s: Id, o: Val) => boolean): Words {
  const names = new Map<Id, string>(), crowds = new Map<Id, boolean>();
  const crowd = (s: Id): boolean => {
    let c = crowds.get(s);
    if (c === undefined) { crowds.set(s, c = severalOf(only(s, 'kind') ?? '', w.name(s))); }
    return c;
  };
  const only = (s: Id, p: string): string | undefined => {
    const said = uniq(about(s).filter((f) => f.p === p && f.m === 'Asserted' && f.in === undefined && typeof f.o === 'string' && f.o.trim() !== '').map((f) => f.o as string));
    return said.length === 1 ? said[0] : undefined;
  };
  const w: Words = {
    capital: (s) => s.slice(0, 1).toUpperCase() + s.slice(1),
    name: (id) => {
      const s = find(id);
      if (s === WORLD) return 'this world';
      let n = names.get(s);
      if (n === undefined) {
        const known = only(s, 'name'), id = readable(s), kind = only(s, 'kind');
        names.set(s, n = known !== undefined ? cutTo(known.replace(/^The /, 'the '), 80) : s.startsWith(WALKER) ? `a walker (${s.slice(WALKER.length, WALKER.length + 4)})` : kind === 'person' || kind === 'god' ? id.split(' ').map(w.capital).join(' ') : id.includes(' ') && !id.startsWith('the ') ? `the ${id}` : id.startsWith('the ') ? id : w.capital(id));
      }
      return n;
    },
    turn: (id, p) => { const t = Object.hasOwn(TURNS, p) ? TURNS[p]?.[0] : undefined; return t !== undefined && crowd(find(id)) ? ofMany(t) : t; },
    label: (p) => filed(ASKED, p) ?? PREDICATES.get(p)?.label ?? p.replace(/-/g, ' '),
    value: (v, p, beside = []) => {
      const plain = measured(p, v);
      if (plain !== undefined) return beside.some((o) => measured(p, o) === plain && !sameVal(o, v)) ? exactly(p, v) : plain;
      if (v === null) return 'nothing';
      if (typeof v === 'boolean') return v ? 'yes' : 'no';
      if (typeof v === 'number') return String(v);
      if (typeof v === 'string') {
        const t = v.replace(LINK, (_, id: string, words: string | undefined) => (words ? words.slice(1) : w.name(id))).trim(), row = p === undefined ? undefined : PREDICATES.get(p);
        return p === 'name' || p === 'called' || row?.type === 'word' || (/^[a-z][a-z -]*$/.test(t) && t.length < 24) ? cutTo(t, 60) : `"${cutTo(t, 70)}"`;
      }
      if (isRef(v)) { const as = asOf(v); return as === undefined ? w.name(v.ref) : `${w.name(v.ref)} (${as})`; }
      if (Array.isArray(v)) {
        // A list of steps or of what comes to pass is told by the words in it, and not by how it is written down.
        const told = (v as readonly Val[]).flatMap((x) => { const o = x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Readonly<Record<string, Val>>) : {}, t = o['text'] ?? o['say']; return typeof t === 'string' && t.trim() !== '' ? [t] : []; }), one = told[0];
        if (one !== undefined) return `${w.value(one)}${told.length > 1 ? `, and ${told.length - 1} more` : ''}`;
        return cutTo((v as readonly Val[]).map((x) => w.value(x)).join(', '), 60) || 'nothing';
      }
      const scan = p === 'scan' ? scanOf(v) : null;
      if (scan) return `a scan of ${scan.splats} splats (${scan.hash.slice(0, 8)})`;
      const o = v as Readonly<Record<string, Val>>, field = p === undefined ? undefined : PREDICATES.get(p)?.plain, text = field === undefined ? undefined : o[field];
      if (typeof text === 'string') return w.value(text);
      return cutTo(Object.keys(o).sort(by).map((k) => `${k} ${w.value(o[k] as Val)}`).join(', '), 60) || 'nothing';
    },
    goes: (v, p, beside) => ((p === 'within' || p === 'lives') && isRef(v) ? `${w.at(v.ref) ?? 'in'} ${w.value(v, p)}` : (p === 'at' || p === 'lies') && measured(p, v) === undefined ? `at ${w.value(v, p)}` : w.value(v, p, beside)),
    they: (id) => { const s = find(id), o = only(s, 'pronoun')?.trim().toLowerCase() ?? ''; return crowd(s) ? 'they' : ['he', 'she', 'it', 'they'].includes(o) ? o : ['person', 'god', 'faction'].includes(only(s, 'kind') ?? '') ? 'they' : 'it'; },
    at: (id) => { const o = only(find(id), 'preposition'), x = typeof o === 'string' ? o.trim().toLowerCase() : ''; return ['in', 'on', 'at', 'under', 'over', 'by'].includes(x) ? x : undefined; },
    scope: (id) => (id === WORLD ? 'here' : `${PLACES.has(only(find(id), 'kind') ?? '') ? w.at(id) ?? 'in' : 'according to'} ${w.name(id)}`),
    years: (t) => {
      if (always(t) || !t) return '';
      const [a, b] = t;
      return a === null ? ` until ${b}` : b === null ? ` from ${a} on` : b === a + 1 ? ` in ${a}` : ` from ${a} to ${b}`;
    },
    claim: (f) => w.capital(w.said(f)),
    said: (f) => {
      const turn = w.turn(f.s, f.p), who = w.name(f.s), v = w.goes(f.o, f.p, about(f.s).filter((g) => g.p === f.p).map((g) => g.o));
      // What a deed or a story is called may be a sentence, so it stands in marks, with what is said of it after it.
      const act = turn === undefined && ['deed', 'law', 'thread'].includes(only(find(f.s), 'kind') ?? '');
      const said = f.p === 'says' ? `${who}: ${v}` : f.p === 'who' ? `${v} had a part in ${who}` : turn !== undefined ? `${who} ${turn}${turn.endsWith(' a') && /^[aeiou]/.test(v) ? 'n' : ''} ${v}` : act ? `the ${w.label(f.p)} of “${who}”: ${v}` : `${own(who)} ${w.label(f.p)} ${Array.isArray(f.o) && f.o.length > 1 && w.label(f.p).endsWith('s') ? 'are' : 'is'} ${v}`;
      // What was never so is told in the words of whoever says so: "There was no war." Words that somebody has given as so are the ones denied, even where the denial now stands in their place.
      const theirs = f.m === 'Counterfactual' && f.p === 'says' && !once(f.s, f.o);
      const sure = theirs ? `of ${said}` : f.m === 'Hypothetical' ? `it may be that ${said}` : f.m === 'Counterfactual' ? `it is not so that ${said}` : said;
      return `${f.in === undefined ? '' : `${w.scope(f.in)}, `}${sure}${w.years(f.t)}`;
    },
    law: (l) => {
      switch (l.k) {
        case 'one': return `a thing has only one answer to "${w.label(l.p)}".`;
        case 'order': return l.via === undefined ? `"${w.label(l.p)}" never comes after "${w.label(l.q)}".` : `along "${w.label(l.via)}", "${w.label(l.p)}" never comes after "${w.label(l.q)}".`;
        case 'acyclic': return `following "${w.label(l.p)}" never leads back to where it began.`;
        case 'never': return l.why !== undefined && l.why.trim() !== '' ? l.why : `nothing is at once ${w.label(l.a[0])} ${w.value(l.a[1], l.a[0])} and ${w.label(l.b[0])} ${w.value(l.b[1], l.b[0])}.`;
        case 'solid': return 'two solid things never share the same space.';
      }
    },
  };
  return w;
}
const own = (s: string): string => (s.endsWith('s') ? `${s}'` : `${s}'s`);
/** "both timber and stone", "timber, stone and glass", "timber, stone and 998 others". */
const together = (xs: readonly string[]): string => {
  const [a, b] = xs;
  if (xs.length <= 1) return a ?? 'nothing';
  if (xs.length === 2) return `both ${a} and ${b}`;
  return xs.length <= 4 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} others`;
};
const listed = (xs: readonly string[]): string => together(xs).replace(/^both /, '');

// ── paradoxes ───────────────────────────────────────────────────────────────────────────

type Apart = (among: ReadonlySet<string>, most: number) => readonly (readonly string[])[];
/** Past this many entries in all, moments that differ only in who else was there are reported together. */
const MOST = 8192;
const CIRCLE = 200;
/** The pairs, one from each side, that cannot both be held. They are never all written down unless somebody asks for all: two crowds have a great many. */
const pairsOf = (as: readonly Fact[], bs: readonly Fact[], clash: (a: Fact, b: Fact) => boolean, among: ReadonlySet<string>, most: number): (readonly string[])[] => {
  const out: (readonly string[])[] = [], theirs = bs.filter((b) => among.has(b.k));
  for (const a of as) if (among.has(a.k)) for (const b of theirs) if (clash(a, b)) { out.push([a.k, b.k]); if (out.length >= most) return out; }
  return out;
};
/** Those of each side that some one of the other cannot be held beside. Each looks only as far as the first. */
const parties = (as: readonly Fact[], bs: readonly Fact[], clash: (a: Fact, b: Fact) => boolean): readonly [readonly Fact[], readonly Fact[]] => {
  const hit = new Set<Fact>(), mine = as.filter((a) => { const b = bs.find((x) => clash(a, x)); if (b) hit.add(b); return b !== undefined; });
  return [mine, mine.length === 0 ? [] : bs.filter((b) => hit.has(b) || mine.some((a) => clash(a, b)))];
};

class Paradoxes {
  readonly out = new Map<string, Paradox>();
  readonly apart = new Map<string, Apart>();
  /** Predicates with one answer. */
  readonly one: ReadonlySet<string>;
  /** Asserted claims, by predicate. */
  private readonly asserted = new Map<string, Fact[]>();
  /** Where links go round in more ways than one. */
  private readonly tangles: (readonly Fact[])[] = [];
  constructor(private readonly from: { readonly facts: readonly Fact[]; readonly laws: readonly Law[]; readonly value: (k: string) => string; readonly find: (id: Id) => Id; readonly words: Words; readonly holds: readonly { readonly keys: ReadonlySet<string>; readonly dots: ReadonlySet<Dot> }[] }) {
    this.one = new Set(from.laws.flatMap((l) => (l.k === 'one' ? [l.p] : [])));
    for (const f of from.facts) if (f.m === 'Asserted') push(this.asserted, f.p, f);
  }
  /** Files a paradox and returns its id. `key` tells apart two that name the same claims. */
  raise(kind: ParadoxKind, fs: readonly Fact[], o: { readonly about?: Id; readonly says: string; readonly soft?: true; readonly key?: string; readonly dots?: readonly Dot[]; readonly apart?: Apart }): string {
    const facts = uniq(fs.map((f) => f.k)), id = short(o.key === undefined ? [kind, facts] : [kind, facts, o.key]);
    if (this.out.has(id)) return id;
    const dots = o.dots ?? dotsOf(fs), holds = this.from.holds;
    const held = facts.length > 0 ? holds.some((h) => facts.every((k) => h.keys.has(k))) : dots.length > 0 && holds.some((h) => dots.every((d) => h.dots.has(d)));
    this.out.set(id, { id, kind, facts, dots, held, soft: o.soft === true, ...(o.about !== undefined ? { about: o.about } : {}), says: o.says });
    if (!o.soft) this.apart.set(id, o.apart ?? ((among: ReadonlySet<string>) => (facts.length > 1 && facts.every((k) => among.has(k)) ? [facts] : [])));
    return id;
  }
  private v(f: Fact): string { return this.from.value(f.k); }
  private within(scope: Id | undefined, said: string): string { const w = this.from.words; return w.capital(scope === undefined ? said : `${w.scope(scope)}, ${said}`); }

  /** Several answers where there is one, and the same thing both said and denied. */
  slots(): void {
    const slot = new Map<string, Fact[]>(), against = new Map<string, Fact[]>(), denied = new Set<string>(), at = (f: Fact): string => `${f.s}\n${f.p}\n${f.in ?? ''}`;
    for (const f of this.from.facts) {
      if (f.m === 'Asserted') { if (this.one.has(f.p)) push(slot, at(f), f); } else if (f.m === 'Counterfactual') { const k = `${at(f)}\n${this.v(f)}`; denied.add(k); push(against, k, f); }
    }
    for (const fs of slot.values()) if (fs.length > 1) for (const now of moments(fs)) if (now.some((f) => this.v(f) !== this.v(now[0] as Fact))) this.clash(now);
    if (denied.size === 0) return;
    for (const f of this.from.facts) if (f.m === 'Asserted') { const k = `${at(f)}\n${this.v(f)}`; if (denied.has(k)) push(against, k, f); }
    for (const fs of against.values()) {
      const met = (a: Fact, b: Fact): boolean => overlap(a.t, b.t), [y, n] = parties(fs.filter((f) => f.m === 'Asserted'), fs.filter((f) => f.m !== 'Asserted'), met), first = y[0];
      if (!first) continue;
      const said = this.from.words.claim({ ...first, t: undefined, in: undefined });
      this.raise('denial', [...y, ...n], {
        about: first.s, says: this.within(first.in, `${said}: this is both said and denied.`),
        apart: (among, most) => pairsOf(y, n, met, among, most),
      });
    }
  }
  private clash(fs: readonly Fact[]): void {
    const f = fs[0] as Fact, w = this.from.words, seen = new Set<string>(), answers: string[] = [];
    for (const x of fs) if (!seen.has(this.v(x))) { seen.add(this.v(x)); answers.push(answers.length < 5 ? w.goes(x.o, x.p, fs.map((y) => y.o)) : ''); }
    // Two answers can read alike and still differ: then the difference is what has to be said.
    const alike = new Set(answers.slice(0, 5)).size < Math.min(5, answers.length), who = w.name(f.s), turn = Object.hasOwn(TURNS, f.p) ? TURNS[f.p] : undefined;
    // Whole tables of colours or cloths are no sentence. That there are two of them is.
    const table = fs.every((x) => typeof x.o === 'object' && x.o !== null && !Array.isArray(x.o) && !isRef(x.o) && Object.keys(x.o).length > 3);
    const said = table ? `there are ${answers.length === 2 ? 'two' : answers.length} accounts of ${own(who)} ${w.label(f.p)}` : alike ? `${own(who)} ${w.label(f.p)} is given in ${answers.length} ways that begin alike` : turn ? `${who} ${(w.turn(f.s, 'state') as string)} said ${turn[1]} ${together(answers)}` : `${own(who)} ${w.label(f.p)} is said to be ${together(answers)}`;
    const start = Math.max(...fs.map((x) => from(x.t))), end = Math.min(...fs.map((x) => until(x.t)));
    this.raise(fs.some((x) => x.axiom) ? 'axiom' : 'clash', fs, {
      about: f.s, says: this.within(f.in, `${said}${w.years([Number.isFinite(start) ? start : null, Number.isFinite(end) ? end : null])}.`),
      // Claims come in order of their keys, so each pair is looked at from one side only.
      apart: (among, most) => pairsOf(fs, fs, (a, b) => a.k < b.k && this.v(a) !== this.v(b) && overlap(a.t, b.t), among, most),
    });
  }

  /** Something that comes after what it must come before. */
  orders(): void {
    const at = (s: Id, scope: Id | undefined): string => `${s}\n${scope ?? ''}`, w = this.from.words;
    const numbers = new Map<string, Map<string, Fact[]>>();
    const by1 = (p: string): Map<string, Fact[]> => {
      let m = numbers.get(p);
      if (!m) { numbers.set(p, m = new Map()); for (const f of this.asserted.get(p) ?? []) if (typeof f.o === 'number') push(m, at(f.s, f.in), f); }
      return m;
    };
    /** Those of p that come after some q while both are so, and those q; along a link, only while the link holds too. */
    const late = (ps: readonly Fact[], qs: readonly Fact[], along?: readonly Fact[]): { readonly ps: readonly Fact[]; readonly qs: readonly Fact[]; wrong(a: Fact, b: Fact): boolean } | null => {
      const n = (f: Fact): number => f.o as number, least = qs.reduce((x, f) => Math.min(x, n(f)), Infinity), after = ps.filter((f) => n(f) > least);
      if (after.length === 0) return null;
      const held = along && !along.some((e) => e.t === undefined) ? spells(along) : null;
      // Three spans that meet two by two have a moment in common, so it is enough to ask whether the link held at some moment of the other two.
      const wrong = (a: Fact, b: Fact): boolean => {
        if (n(a) <= n(b) || a === b) return false;
        const start = Math.max(from(a.t), from(b.t)), end = Math.min(until(a.t), until(b.t));
        return start < end && (held === null || meets(held, start, end));
      };
      const [x, y] = parties(after, qs, wrong);
      return x.length === 0 ? null : { ps: x, qs: y, wrong };
    };
    for (const l of this.from.laws) {
      if (l.k !== 'order') continue;
      const P = by1(l.p), Q = by1(l.q);
      if (l.via === undefined) {
        if (l.p === l.q) continue;
        for (const [k, all] of P) {
          const bad = late(all, Q.get(k) ?? []), a = bad?.ps[0], b = a && bad?.qs.find((x) => bad.wrong(a, x));
          if (!bad || !a || !b) continue;
          this.raise('time', [...bad.ps, ...bad.qs], {
            about: a.s, says: this.within(a.in, `${w.claim({ ...a, in: undefined })}, which is after ${w.they(b.s)} ${w.they(b.s) === 'they' ? ofMany(turnOf(b.p)) : turnOf(b.p)} ${b.o}.`),
            apart: (among, most) => pairsOf(bad.ps, bad.qs, bad.wrong, among, most),
          });
        }
        continue;
      }
      // A link said for several stretches of years, or in several parts, is one link.
      const links = new Map<string, Fact[]>();
      for (const e of this.asserted.get(l.via) ?? []) if (isRef(e.o) && e.o.ref !== e.s) push(links, `${at(e.s, e.in)}\n${e.o.ref}`, e);
      for (const es of links.values()) {
        const e0 = es[0] as Fact, [first, then] = l.back ? [toOf(e0), e0.s] : [e0.s, toOf(e0)];
        const bad = late(P.get(at(first, e0.in)) ?? [], Q.get(at(then, e0.in)) ?? [], es), a = bad?.ps[0], b = a && bad?.qs.find((x) => bad.wrong(a, x));
        if (!bad || !a || !b) continue;
        const three = (e: Fact, x: Fact, y: Fact): boolean => overlap(e.t, x.t) && overlap(e.t, y.t) && bad.wrong(x, y), e = es.find((x) => three(x, a, b)) as Fact;
        this.raise('time', [...es.filter((x) => x === e || (overlap(x.t, a.t) && overlap(x.t, b.t)) || bad.ps.some((y) => overlap(x.t, y.t) && bad.qs.some((z) => three(x, y, z)))), ...bad.ps, ...bad.qs], {
          about: e.s, says: this.within(e.in, `${w.claim({ ...e, in: undefined, t: undefined })}. Yet ${w.said({ ...a, in: undefined })}, and ${w.said({ ...b, in: undefined })}.`),
          apart: (among, most) => {
            const out: (readonly string[])[] = [];
            for (const x of es) if (among.has(x.k)) for (const [y, z] of pairsOf(bad.ps, bad.qs, (y, z) => three(x, y, z), among, most - out.length)) { out.push([x.k, y as string, z as string]); if (out.length >= most) return out; }
            return out;
          },
        });
      }
    }
  }

  /** Something that, followed, comes back to itself. */
  circles(): void {
    for (const l of this.from.laws) {
      if (l.k !== 'acyclic') continue;
      const scopes = new Map<string, Fact[]>();
      for (const f of this.asserted.get(l.p) ?? []) if (isRef(f.o)) push(scopes, f.in ?? '', f);
      for (const edges of scopes.values()) for (const knot of knots(edges)) {
        const cs = circlesIn(knot);
        for (const c of cs) this.circle(c, c.length);
        if (cs.length > 1 || (cs[0]?.length ?? 0) > CIRCLE) this.tangles.push(knot);
      }
    }
  }
  /** Circles left among some of the claims. */
  around(among: ReadonlySet<string>): readonly (readonly string[])[] {
    return this.tangles.flatMap((knot) => circlesIn(knot.filter((f) => among.has(f.k)), true)).map((c) => c.map((f) => f.k));
  }
  private circle(fs: readonly Fact[], n: number): void {
    const f = fs[0] as Fact, w = this.from.words, seen = uniq(fs.map((x) => x.s)), into = ['within', 'lives'].includes(f.p) ? 'in ' : '', turn = (s: Id): string => w.turn(s, f.p) ?? w.label(f.p);
    const said = n === 1 ? `${w.name(f.s)} ${turn(f.s)} ${into}itself` : n > 4 ? `${listed(seen.map((s) => w.name(s)))} go round in a circle: each ${turnOf(f.p)} ${into}the next` : `${fs.map((x) => `${w.name(x.s)} ${turn(x.s)} ${w.goes(x.o, x.p)}`).join(', ')}: that goes round in a circle`;
    // A tangle is many circles; when only some of it is looked at, only the circles among those count.
    this.raise('cycle', fs, { about: f.s, says: this.within(f.in, `${said}.`), ...(fs.length > CIRCLE ? { apart: (among: ReadonlySet<string>, most: number) => knots(fs.filter((x) => among.has(x.k))).flatMap((k) => rounds(k, most).map((c) => c.map((x) => x.k))) } : fs.length === 1 ? { apart: (among: ReadonlySet<string>) => (among.has(f.k) ? [[f.k]] : []) } : {}) });
  }

  /** Two things a law of this world keeps apart, in one. */
  nevers(): void {
    const { find, words: w } = this.from, wanted = (v: Val): string => canonical(plain(renamed(v, find)));
    for (const l of this.from.laws) {
      if (l.k !== 'never') continue;
      const va = wanted(l.a[1]), vb = wanted(l.b[1]), alone = l.a[0] === l.b[0] && va === vb, sides = new Map<string, [Fact[], Fact[]]>();
      const file = (p: string, v: string, i: 0 | 1): void => { for (const f of this.asserted.get(p) ?? []) if (this.v(f) === v) { const k = `${f.s}\n${f.in ?? ''}`, x = sides.get(k); if (x) x[i].push(f); else sides.set(k, i ? [[], [f]] : [[f], []]); } };
      file(l.a[0], va, 0);
      if (!alone) file(l.b[0], vb, 1);
      for (const [as, bs] of sides.values()) {
        const met = (a: Fact, b: Fact): boolean => overlap(a.t, b.t), [x, y] = alone ? [as, []] : parties(as, bs, met), f = x[0], g = f && y.find((b) => met(f, b));
        if (!f) continue;
        const why = l.why !== undefined && l.why.trim() !== '' ? ` ${w.capital(l.why.trim())}${/[.!?]$/.test(l.why.trim()) ? '' : '.'}` : '';
        this.raise('rule', [...x, ...y], {
          about: f.s, key: canonical(l), says: `${this.within(f.in, (g ? [f, g] : [f]).map((z) => w.said({ ...z, in: undefined })).join(', and '))}.${why || ` ${w.capital(w.law(l))}`}`,
          apart: (among, most) => (alone ? x.filter((a) => among.has(a.k)).slice(0, most).map((a) => [a.k]) : pairsOf(x, y, met, among, most)),
        });
      }
    }
  }

  /** Two solid things in one space. */
  space(): void {
    for (const l of this.from.laws) {
      if (l.k !== 'solid') continue;
      const scopes = new Map<string, { readonly f: Fact; readonly b: readonly number[] }[]>(), w = this.from.words;
      for (const f of this.asserted.get(l.p) ?? []) { const b = (f.o as { readonly box?: Val } | null)?.box; if (Array.isArray(b) && b.length === 6 && b.every((x: unknown) => typeof x === 'number')) push(scopes, f.in ?? '', { f, b: b as readonly number[] }); }
      for (const all of scopes.values()) {
        all.sort((a, b) => (a.b[0] as number) - (b.b[0] as number) || by(a.f.k, b.f.k));
        type Box = (typeof all)[number];
        /** Each two that overlap, once, from one end of the world to the other, until told to stop. */
        const sweep = (xs: readonly Box[], tell: (a: Fact, b: Fact) => boolean): void => {
          for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
            const { f, b } = xs[i] as Box, { f: g, b: c } = xs[j] as Box;
            if ((c[0] as number) >= (b[3] as number)) break;
            if (f.s !== g.s && (b[0] as number) < (c[3] as number) && (b[1] as number) < (c[4] as number) && (c[1] as number) < (b[4] as number) && (b[2] as number) < (c[5] as number) && (c[2] as number) < (b[5] as number) && overlap(f.t, g.t) && !tell(f, g)) return;
          }
        };
        const pairs: (readonly [Fact, Fact])[] = [], piled = new Set<Fact>();
        sweep(all, (a, b) => { piled.add(a); piled.add(b); if (pairs.length <= MOST) pairs.push([a, b]); return true; });
        if (pairs.length <= MOST) { for (const [a, b] of pairs) this.raise('space', [a, b], { about: by(a.s, b.s) < 0 ? a.s : b.s, says: this.within(a.in, `${listed(uniq([a.s, b.s]).map((s) => w.name(s)))} stand in the same space.`) }); continue; }
        const first = (pairs[0] as readonly [Fact, Fact])[0], everyone = uniq([...piled].map((f) => f.s));
        this.raise('space', [...piled], {
          about: first.s, says: this.within(first.in, `${listed(everyone.map((s) => w.name(s)))} are piled into the same space.`),
          apart: (among, most) => { const out: (readonly string[])[] = []; if (most > 0) sweep(all.filter((x) => among.has(x.f.k)), (a, b) => out.push([a.k, b.k]) < most); return out; },
        });
      }
    }
  }

  /** Something named that nobody has described. A promise, and not an error. */
  promises(): void {
    const { find, words: w } = this.from, known = new Set<Id>([WORLD]), named = new Map<Id, Fact[]>();
    for (const f of this.from.facts) known.add(f.s);
    // What a door opens on is described in the world behind it.
    for (const [p, fs] of this.asserted) if (p !== 'leads-to') for (const f of fs) for (const id of new Set(pointed(f.o))) if (!known.has(find(id))) push(named, find(id), f);
    for (const [id, fs] of named) {
      const said = uniq(fs.map((f) => f.s)).map((s) => w.name(s));
      this.raise('dangling', fs, { about: id, key: id, soft: true, says: `${w.capital(w.name(id))} is spoken of by ${listed(said)}, and nobody has said what it is.` });
    }
  }
}
/** How a predicate goes in the middle of a sentence, before the answer. */
const turnOf = (p: string): string => { const t = Object.hasOwn(TURNS, p) ? (TURNS[p] as readonly [string, string])[0] : `reached "${p}" in`; return t; };

/** The largest sets of claims that all hold at one moment. Past a size, whatever is joined by overlaps, together. */
function moments(fs: readonly Fact[]): (readonly Fact[])[] {
  if (fs.every((f) => f.t === undefined)) return [fs];
  const starts = [...new Set(fs.map((f) => from(f.t)))].sort((a, b) => a - b), out: Fact[][] = [];
  let size = 0;
  for (let i = 0; i < starts.length && size <= MOST; i++) {
    const y = starts[i] as number, next = starts[i + 1], now = fs.filter((f) => from(f.t) <= y && y < until(f.t));
    if (next !== undefined && now.every((f) => until(f.t) > next)) continue;
    size += now.length;
    if (now.length > 1) out.push(now);
  }
  if (size <= MOST) return out;
  const joined: Fact[][] = [];
  let end = -Infinity, last: Fact[] = [];
  for (const f of [...fs].sort((a, b) => from(a.t) - from(b.t) || by(a.k, b.k))) {
    if (last.length === 0 || from(f.t) >= end) joined.push(last = [f]); else last.push(f);
    end = Math.max(end, until(f.t));
  }
  return joined.filter((g) => g.length > 1);
}
const toOf = (f: Fact): Id => (f.o as { readonly ref: Id }).ref;
/** The stretches of years in which any of these is so, in order and apart from each other. */
function spells(fs: readonly Fact[]): readonly (readonly [number, number])[] {
  const out: [number, number][] = [];
  for (const [a, b] of fs.map((f) => [from(f.t), until(f.t)] as const).sort((x, y) => x[0] - y[0] || x[1] - y[1])) { const last = out[out.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out;
}
/** Whether any of these stretches has a moment from start up to end. */
function meets(xs: readonly (readonly [number, number])[], start: number, end: number): boolean {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if ((xs[m] as readonly [number, number])[1] <= start) lo = m + 1; else hi = m; }
  return lo < xs.length && (xs[lo] as readonly [number, number])[0] < end;
}
/** Edges that lie on some circle, by the tangle they belong to. Iterative: a chain can be as long as a history. */
function knots(edges: readonly Fact[]): Fact[][] {
  const next = new Map<Id, Fact[]>(), order = new Map<Id, number>(), low = new Map<Id, number>(), group = new Map<Id, number>(), stack: Id[] = [];
  for (const e of edges) push(next, e.s, e);
  let n = 0, groups = 0;
  for (const root of next.keys()) {
    if (order.has(root)) continue;
    const walk: { readonly id: Id; i: number }[] = [{ id: root, i: 0 }];
    order.set(root, n); low.set(root, n++); stack.push(root);
    while (walk.length > 0) {
      const top = walk[walk.length - 1] as { readonly id: Id; i: number }, e = next.get(top.id)?.[top.i++];
      if (e) {
        const to = toOf(e);
        if (!order.has(to)) { order.set(to, n); low.set(to, n++); stack.push(to); walk.push({ id: to, i: 0 }); }
        else if (!group.has(to)) low.set(top.id, Math.min(low.get(top.id) as number, order.get(to) as number));
        continue;
      }
      walk.pop();
      const up = walk[walk.length - 1];
      if (up) low.set(up.id, Math.min(low.get(up.id) as number, low.get(top.id) as number));
      if (low.get(top.id) === order.get(top.id)) { for (let x = stack.pop(); x !== undefined; x = stack.pop()) { group.set(x, groups); if (x === top.id) break; } groups++; }
    }
  }
  const out = new Map<number, Fact[]>();
  // Within a tangle of more than one, every edge lies on a circle; alone, only a thing that leads to itself does.
  for (const e of edges) if (group.get(e.s) === group.get(toOf(e))) push(out, group.get(e.s) as number, e);
  return [...out.values()];
}
/**
 * The circles in a tangle, each of them so at some one moment: for every link the shortest through it, or, past a size, everything that goes round together.
 * `apart`: always one by one. A tangle too large and too long told for that is taken as if all of it were so at once.
 */
function circlesIn(tangle: readonly Fact[], apart = false): readonly (readonly Fact[])[] {
  const starts = [...new Set(tangle.map((f) => from(f.t)))].sort((a, b) => a - b), seen = new Set<string>(), out: (readonly Fact[])[] = [];
  const whole = starts.length === 1 || starts.length * tangle.length * Math.min(tangle.length, CIRCLE) > 4_000_000;
  for (const y of whole ? starts.slice(0, 1) : starts) for (const k of knots(whole ? tangle : tangle.filter((f) => from(f.t) <= y && y < until(f.t)))) for (const c of k.length > CIRCLE && !apart ? [k] : rounds(k)) {
    const id = c.map((f) => f.k).sort(by).join(' ');
    if (!seen.has(id)) { seen.add(id); out.push(c); }
  }
  return out;
}
/** For each edge of a tangle, a shortest circle through it, each once. */
function rounds(edges: readonly Fact[], most = Infinity): Fact[][] {
  const next = new Map<Id, Fact[]>(), seen = new Set<string>(), out: Fact[][] = [];
  for (const e of edges) push(next, e.s, e);
  // One way on from everything in it: it is one circle, however long.
  const only = next.size === edges.length;
  for (const e of only ? edges.slice(0, 1) : edges) {
    if (out.length >= most) break;
    const came = new Map<Id, Fact | null>([[toOf(e), null]]), todo: Id[] = [toOf(e)];
    for (let i = 0; i < todo.length && !came.has(e.s); i++) for (const g of next.get(todo[i] as Id) ?? []) if (!came.has(toOf(g))) { came.set(toOf(g), g); todo.push(toOf(g)); }
    if (!came.has(e.s)) continue;
    const back: Fact[] = [];
    for (let g = came.get(e.s); g; g = came.get(g.s)) back.push(g);
    const c = [e, ...back.reverse()], k = c.map((f) => f.k).sort(by).join(' ');
    if (!seen.has(k)) { seen.add(k); out.push(c); }
  }
  return out;
}
