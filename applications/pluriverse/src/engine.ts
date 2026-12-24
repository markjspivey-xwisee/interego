/** One object that does everything. The page, the command line and the bridge act through this. What only reads, they also take from the modules beneath it. */
import { screenForSensitiveContent } from '@interego/privacy';
import type {
  Act, Bundle, Canon, CastMember, Charter, Commit, Driver, Hex, Id, IngestReport, Intent, Keys, Lens, Modal, Dot, Fact, Offered, Op, Opening, Pack, Paradox, Percept, Place, Preview, Proposal, Pubkey, Reading, Role,
  Say, SettleArg, Settling, Sim, SimBeing, SimEvent, Span, Trial, UniverseId, Val, View, World,
} from './types.js';
import { NAMELESS, Refusal, WALKER, by, canonical, commitId, grammarCommit, makeCalled, likeliest, makeCommit, plainly, readKeys, sha256, short, uniq, voiceOf, writeKeys } from './bytes.js';
import { Store } from './store.js';
import { Peer, readBundle, writeBundle } from './fed.js';
import type { Channel } from './fed.js';
import { loadPack, loading, through } from './pack.js';
import type { LoadedPack } from './pack.js';
import { carry, causeOf, clean, compare, contact, converge, fork, found, frontOf, keeps, loom, preview, quietly, say, wayBetween } from './multiverse.js';
import type { SayMeta, Strand } from './multiverse.js';
import { book, codex, firstSaid, kin, readBook, reading, timeline, why } from './codex.js';
import type { Changes, CodexChapter, Why } from './codex.js';
import { openings } from './openings.js';
import { apart, scansIn } from './scans.js';
import type { Claimed } from './scans.js';
import { again, calledIn, readings, scopesOf, settle, tellings, waysToSettle, worldOf } from './settle.js';
import { EVEN, canon } from './lens.js';
import { factKey, holdsAt, inside, overlap, sameVal, viewOf } from './view.js';
import type { Words } from './view.js';
import { compile, placesOf } from './place.js';
import { cellAt, middle, nearest, open, seaAt } from './ground.js';
import { wayBack } from './next.js';
import type { Held } from './next.js';
import { createSim, ledgerOf, visitorId } from './sim.js';
import { OWN, parseDeed } from './deeds.js';
import { astray, castable, checking, lacking, project, record, stage, transplant, trial, unsigned } from './replay.js';
import type { Progress, Verdict } from './replay.js';
import { Together } from './together.js';
import type { Ground, Terms } from './together.js';
import { ROLES, asSaid, byModel, byRule, gate, promptFor, questionOf, readAnswer, stillOffered } from './council.js';
import type { Table } from './council.js';
import { bundleIn, publishArgs } from './pod.js';
import { coin, tongueOf } from './tongue.js';
import { CHAPTERS, CHAPTER_OF_KIND, FORM, LIMITS, PREDICATES, WORLD, isRef } from './vocab.js';
export { Refusal } from './bytes.js';

export interface Card {
  readonly u: UniverseId; readonly name: string; readonly why: string; readonly how: 'root' | 'fork' | 'converge';
  /** You began it, or keep it and have said something in it. Anybody can name you as a keeper of theirs. */
  readonly mine: boolean;
  /** present: has signed a head here. One who has not is "named as keeper, has never spoken here". */
  readonly keepers: readonly { readonly key: Pubkey; readonly name: string; readonly present: boolean }[];
  readonly from: readonly UniverseId[]; readonly inversion: string;
  /** Its keys are public: this page holds it still (sealed), or anyone can change it. */
  readonly public: boolean; readonly sealed: boolean;
  /** Whether others may be given it. False until you say so. */
  readonly shared: boolean;
  readonly commits: number; readonly missing: number;
  readonly facts: number; readonly open: number; readonly held: number; readonly asks: number; readonly hash: string;
  readonly places: readonly { readonly id: Id; readonly name: string; readonly bodies: number }[];
}
/**
 * Where something landed. `forked`: in the branch begun for you, because you do not keep the universe you touched. `beside`: you founded it, and what you did on foot is kept beside it, in the
 * branch your walks there have. commit is null when nothing changed.
 */
export interface Landed { readonly u: UniverseId; readonly commit: Commit | null; readonly forked: boolean; readonly beside?: true }
/** A walk that is only tried: where one was before it, the world it is walked in, and where the branch that walks there have stood. Hand it back to end the trial. */
export interface Tried { readonly was: UniverseId; readonly u: UniverseId; readonly heads: readonly Hex[] }
export interface Slot {
  readonly t?: Span; readonly in?: Id; readonly m?: Modal; readonly because?: readonly Dot[];
  /** Key of the one fact being rewritten. */
  readonly was?: string;
}
export type Look = { readonly year?: number; readonly reading?: Reading; readonly through?: Id };
export interface Who { readonly name: string; /** First and last four hex, always shown beside a name that is not yours. */ readonly mark: string; readonly kind: 'you' | 'voice' | 'named by you' | 'says so' }
/** Where a `leads-to` goes. `to` is null when this device has not met that universe; `name` and `keeper` say whom to ask. */
export interface Door { readonly to: UniverseId | null; readonly name: string; readonly keeper: Pubkey; readonly place: Id | null }

type About = { readonly entity: Id } | { readonly paradox: string } | { readonly opening: string } | { readonly fact: string };
type Expects = Act['expects'];
type Expect = Expects[number];
type Input = Readonly<Record<string, string>>;

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && uniq(a).join() === uniq(b).join();
const parts = <T>(xs: readonly T[], n: number): (readonly T[])[] => { const out: (readonly T[])[] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const uniqInOrder = (xs: readonly string[]): string[] => [...new Set(xs)];
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const bare = (s: string): string => plainly(s).replace(/^(?:the|an?) /, '');
const always = (t: Span | undefined): boolean => t === undefined || (t[0] === null && t[1] === null);
/** What is left of a span outside another. */
const outside = (t: Span | undefined, cut: Span | undefined): Span[] => {
  const [a, b] = t ?? [null, null], [x, y] = cut ?? [null, null], out: Span[] = [];
  if (x !== null && (a === null || a < x)) out.push([a, b === null || b > x ? x : b]);
  if (y !== null && (b === null || b > y)) out.push([a === null || a < y ? y : a, b]);
  return out;
};
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);
const fieldsOf = (v: Val | undefined): Readonly<Record<string, Val>> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, Val>> : {});
/** A name as it may be shown: on one line, without the marks nobody can see or that turn the rest about. */
const tidy = (s: string, most = 60): string => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0]/gu, (c) => (/\s/.test(c) ? ' ' : '')).replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim().slice(0, most);
/** Letters of other alphabets, and signs, that are drawn like a Latin one: each pair is the letter and what looks like it. */
const DRAWN: ReadonlyMap<string, string> = new Map(['aаαɑ', 'bвьβ', 'cсϲ', 'dԁ', 'eеєεё', 'gɡ', 'hнһ', 'kкκ', 'liіїı1|!ιӏ', 'mм', 'nпηո', 'oоοσ0օ', 'pрρ', 'sѕ5$', 'tтτ', 'uυսц', 'vѵν', 'wѡԝω', 'xхχ', 'yуγүყ', 'jј', 'qԛ'].flatMap((l) => [...l].map((x) => [x, l.charAt(0)] as const)));
/** What a name comes to for whoever only glances at it. Two names of which this is the same would be read as one. */
const like = (s: string): string => {
  const said = drawn(s).replace(/^the /, ''), out = said.replace(/[^\p{L}\p{M}\p{N}]/gu, '').replace(/rn/g, 'm').replace(/vv/g, 'w');
  return out === '' ? said : out;
};
/** A name with every letter as the Latin one it is drawn like, and all else as it is. */
const drawn = (s: string): string => [...tidy(s, LIMITS.id).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')].map((x) => DRAWN.get(x) ?? x).join('');
/** The same for one that ends a word with a mark that is also drawn like a letter: it is read both ways. */
const faces = (s: string): readonly string[] => uniq([like(s), like(s.replace(/[!|\uff01\uff5c\u01c3]+(?![\p{L}\p{N}])/gu, ''))]);
/** Whether a name would be read as one of these. */
const seenIn = (names: ReadonlySet<string>, s: string): boolean => faces(s).some((x) => names.has(x)), alikeTo = (a: string, b: string): boolean => seenIn(new Set(faces(b)), a);
/** Whether a name has something in it like the mark that is put here after a name to tell a key: two short runs of its figures with dots between, or in brackets. */
const marked = (s: string): boolean => /[0-9a-fols]{2,}\s*(?:\.{2,}|[·•⋯‧]+)\s*[0-9a-fols]{2,}|[([{<]\s*[0-9a-fols]{3,}[^\p{L}\p{N}]{0,5}[0-9a-fols]{3,}\s*[)\]}>]/u.test(drawn(s));
const YOURS: ReadonlySet<string> = new Set(['your', 'yours', 'my', 'mine'].map(like));
/** The same for what a universe is called, whosever it says it is. */
const unowned = (s: string): string => { const words = tidy(s, LIMITS.id).replace(/\s*\([^)]*\)\s*$/, '').split(/[\s,]+/), left = words.filter((w) => !seenIn(YOURS, w)); return (left.length === 0 ? words : left).join(' '); };
/** What is put after the name of a world for the branch in which its author walks it. Whoever else reads it is told who that was. */
const WALKED = /, as you walked it(?=$| \(\d+\)$)/;
/** The same however it is written, with stops after it or in letters of another alphabet: what comes before it, and the number after it. */
const walkedName = (s: string): { readonly of: string; readonly nth: string } | null => {
  const all = tidy(s, LIMITS.id), nth = /\s*(\(\d+\))[\s\p{P}\p{S}]*$/u.exec(all), said = nth ? all.slice(0, nth.index) : all;
  for (let i = said.indexOf(' '); i !== -1; i = said.indexOf(' ', i + 1)) if (alikeTo(said.slice(i + 1), 'as you walked it')) return { of: said.slice(0, i).replace(/[\s,;:]+$/, ''), nth: nth?.[1] === undefined ? '' : ` ${nth[1]}` };
  return null;
};
/** Words by which somebody is spoken of here who has no name, or needs none. */
const TAKEN: ReadonlySet<string> = new Set(['you', 'yourself', 'your', 'me', 'i', 'we', 'us', 'they', 'them', 'someone', 'someone else', 'somebody', 'somebody else', 'nobody', 'no one', 'everybody', 'everyone', 'anybody', 'anyone'].map(like));
const placeIn = (v: Val | undefined): Id | null => (typeof v === 'string' ? v : isRef(v) ? v.ref : null);
/** Kinds whose telling or bounds a claim can hold in. */
const SCOPES: readonly string[] = ['place', 'region', 'people', 'person', 'faction', 'faith', 'god', 'text', 'tongue'];
const ACCOUNTS: ReadonlySet<Paradox['kind']> = new Set(['clash', 'axiom', 'denial']);
/** Ticks a proposal is tried for: a minute. */
const TRIAL = 1200;
/** How many offers of others are laid before whoever decides, at once. */
const OTHERS = 12;
/** An offer that stands: the commit it was made in, those of its claims that are still only possible, and the seat of your council it is from, if it is from one. */
interface Standing { readonly c: Commit; readonly ops: readonly Offered[]; readonly keys: ReadonlySet<string>; readonly seat: Role | undefined }
/** What a run leaves room for beside its log when it is kept: the claims it makes, and its cast. */
const LOG_BYTES = Math.floor(LIMITS.commitBytes * 0.6);

export class Pluriverse {
  readonly store = new Store();
  private self: Keys;
  private seen: Lens;
  /** The lens counted by. One that counts everybody alike is the even one, whatever it is called. */
  private eyes: Lens = EVEN;
  private readonly offered: Set<UniverseId>;
  private readonly listeners = new Set<() => void>();
  private readonly peers: Peer[] = [];
  /** Who asks and who walks on each channel: somebody asked along is given the universe it is in for as long as that lasts. */
  private readonly walks = new Map<Channel, Together>();
  private busy = 0; private moved = false;
  /** Worked out once for each world, and forgotten with it. */
  private readonly drawn = new WeakMap<World, { readonly places: Map<Id, Place>; readonly books: Map<string, CodexChapter[]>; readonly rules: Map<string, readonly Proposal[]>; readonly asks: Map<string, Opening | null>; openings?: Opening[] }>();
  private readonly known = new Map<UniverseId, { readonly view: View; readonly canon: Canon; readonly missing: number; readonly present: number; readonly card: Card }>();
  private readonly pasts = new Map<string, ReadonlySet<Hex>>();
  private called: { readonly size: number; readonly names: ReadonlyMap<Id, readonly { readonly by: Pubkey; readonly name: string }[]> } | null = null;
  private readonly agents = new Map<string, Keys>();

  /** `driver` and `director` label the being you drive and every commit made here. Default: a person. null: nobody has said, and nothing is claimed of it. */
  constructor(me: Keys, private readonly opts: { readonly lens?: Lens; readonly driver?: Driver | null; readonly director?: Pubkey; readonly share?: readonly UniverseId[]; /** What was let go of here before: see forget. */ readonly forgotten?: readonly UniverseId[] } = {}) {
    for (const u of opts.forgotten ?? []) this.store.forgotten.add(u);
    this.self = me; this.seen = opts.lens ?? EVEN; this.offered = new Set(opts.share ?? []);
    this.setEyes();
  }
  get me(): Keys { return this.self; }
  /** Called after anything changes, whoever changed it. */
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private changed(from?: Peer): void {
    if (this.busy > 0) { this.moved = true; return; }
    this.known.clear(); this.pasts.clear();
    for (const p of this.peers) if (p !== from) p.hello();
    for (const fn of [...this.listeners]) fn();
  }
  /** Several changes told of as one. */
  private whole<T>(fn: () => T): T {
    this.busy++;
    try { return fn(); } finally { if (--this.busy === 0 && this.moved) { this.moved = false; this.changed(); } }
  }
  get lens(): Lens { return this.seen; }
  /** Changes how you read. Nobody else's copy moves, and nothing is said. */
  setLens(l: Lens): void { this.seen = l; this.setEyes(); this.changed(); }
  private setEyes(): void { const l = this.seen; this.eyes = l.other === EVEN.other && Object.values(l.weights).every((w) => w === EVEN.other) ? EVEN : { ...l }; }

  /** Who drives the being you are. null: nobody has said. */
  get driver(): Driver | null { return this.opts.driver === null ? null : this.opts.driver ?? 'person'; }
  who(pub: Pubkey): Who {
    const mark = `${pub.slice(0, 4)}…${pub.slice(-4)}`;
    if (pub === this.self.pub) return { name: this.self.name, mark, kind: 'you' };
    const phrase = voiceOf(pub);
    if (phrase !== undefined) return { name: phrase, mark, kind: 'voice' };
    const agent = ROLES.find((r) => this.seat(r).pub === pub);
    if (agent) return { name: agent.name, mark, kind: 'named by you' };
    const said = this.names().get(visitorId(pub)) ?? [], mine = said.find((x) => x.by === this.self.pub), theirs = said.find((x) => x.by === pub);
    if (mine) return { name: tidy(mine.name), mark, kind: 'named by you' };
    // Somebody you walked with has said a name for that, if for nothing else yet.
    if (!theirs) this.hear();
    const name = tidy(theirs?.name ?? this.store.names.get(pub)?.name ?? this.walked.get(pub) ?? this.met.get(pub) ?? '');
    // Anybody may take any name. One that is yours already, or a voice's of the worlds here, or a seat's of your council, or a word that is used here for you or for nobody in particular, is told apart by its key.
    return { name: name === '' ? 'someone' : alikeTo(name, this.self.name) || seenIn(this.voices, name) || seenIn(TAKEN, name.replace(/(\S)\s*[([{].*$/, '$1')) || marked(name) || ROLES.some((r) => alikeTo(name, r.name)) ? `${name} (${mark})` : name, mark, kind: 'says so' };
  }
  /** What those who are or were on a channel with you call themselves. It names a key only until somebody has written a name for it. */
  private readonly met = new Map<Pubkey, string>();
  private hear(): void {
    for (const p of this.peers) for (const [k, n] of p.names()) if (this.met.get(k) !== n) { if (this.met.size >= 500) this.met.clear(); this.met.set(k, n); this.known.clear(); }
  }
  /** What others called themselves when they set out with you: only as you or they have written it down. */
  private walked: ReadonlyMap<Pubkey, string> = new Map();
  /** The names of the voices that wrote the worlds here. */
  private voices: ReadonlySet<string> = new Set();
  /** What a universe is called here. A branch begun without a name is yours only to whoever began it, and goes by their key while nobody has a name for them. */
  title(u: UniverseId): string {
    const { name: said, by: k, public: whole } = this.charter(u), called = tidy(said, LIMITS.id) || 'A world without a name', first = /^(\S+)\s+(?=\S)/.exec(called);
    // A charter can say of itself that it is everybody's. Only one that came with the page is.
    if ((whole && this.store.sealed(u)) || k === this.self.pub) return called;
    const w = this.who(k), known = w.name !== 'someone' && !this.shipped().keys.has(k), walked = walkedName(called), name = walked ? `${walked.of}, as ${known ? w.name : 'somebody else'} walked it${walked.nth}` : called;
    const yours = first && alikeTo(first[1] ?? '', 'your') ? first[0] : undefined, whose = (/^(.{1,60}?)['’]s?\s/.exec(name) ?? /,\s*by\s+(.{1,60})$/i.exec(name))?.[1], odd = marked(called);
    if (yours === undefined && whose === undefined && !odd && (walked !== null || !seenIn(this.shipped().names, unowned(called)))) return name;
    // A name can say that a world is somebody's, or be that of one everybody has or you have, and only whoever began it knows whose it is.
    if (yours === undefined) return known && !odd && whose !== undefined && alikeTo(whose, w.name) ? name : `${name}, by ${known ? w.name : w.mark}`;
    return known ? `${cap(w.name)}’s ${name.slice(yours.length)}` : `${name.slice(yours.length)}, by ${w.mark}`;
  }
  private wholes: { readonly size: number; readonly names: ReadonlySet<string>; readonly keys: ReadonlySet<Pubkey> } = { size: -1, names: new Set(), keys: new Set() };
  /** What the worlds are called that are the same for everybody, and those you began yourself, branches too. `keys`: whose voices wrote the first, which anybody can sign with. */
  private shipped(): { readonly names: ReadonlySet<string>; readonly keys: ReadonlySet<Pubkey> } {
    const { store } = this, { charters } = store;
    if (this.wholes.size !== charters.size) {
      const came = [...charters.values()].filter((c) => store.sealed(c.id));
      this.wholes = { size: charters.size, names: new Set([...came, ...[...charters.values()].filter((c) => c.by === this.self.pub)].flatMap((c) => faces(unowned(c.name)))), keys: new Set([...store.closure(came.flatMap((c) => store.heads(c.id)))].flatMap((id) => store.commits.get(id)?.author ?? [])) };
    }
    return this.wholes;
  }
  /** Every name anybody has given a key, newest first. */
  private names(): NonNullable<typeof this.called>['names'] {
    if (this.called?.size === this.store.commits.size) return this.called.names;
    const names = new Map<Id, { by: Pubkey; name: string; far: number }[]>(), walked = new Map<Pubkey, string>();
    for (const c of this.store.commits.values()) if (c.play?.part !== undefined) for (const m of c.play.cast) if (m.by !== undefined && m.name !== undefined && (c.author === m.by || c.author === this.self.pub)) walked.set(m.by, m.name);
    this.walked = walked;
    this.voices = new Set(uniq([...this.store.commits.values()].map((c) => c.author)).flatMap((k) => { const v = voiceOf(k); return v === undefined ? [] : faces(v); }));
    for (const c of this.store.commits.values()) for (const o of c.ops) if (o.op === 'say' && o.p === 'name' && typeof o.o === 'string' && o.s.startsWith('walker:')) {
      const l = names.get(o.s), x = { by: c.author, name: o.o, far: this.store.depth(c.id) };
      if (l) l.push(x); else names.set(o.s, [x]);
    }
    for (const l of names.values()) l.sort((a, b) => b.far - a.far || by(a.by, b.by) || by(a.name, b.name));
    this.called = { size: this.store.commits.size, names };
    return names;
  }
  /** What you call yourself, from the next commit on. */
  rename(name: string): void {
    const said = name.replace(/\s+/g, ' ').trim();
    if (said === '' || said.length > LIMITS.id) throw new Refusal('needs-words', said === '' ? 'A name has to have something in it.' : `That is ${said.length} letters long.`, `Give one of 1 to ${LIMITS.id} letters.`);
    this.self = Object.freeze({ ...this.self, name: said }); this.changed();
  }

  load(pack: Pack): LoadedPack { const l = loadPack(this.store, pack); this.changed(); return l; }
  /** The same a little at a time, so that a page can go on drawing. Nothing of it is here before it is finished. */
  *loading(pack: Pack): Generator<void, LoadedPack> { const l = yield* loading(this.store, pack); this.changed(); return l; }
  /** `now`: the year it is there. Left out, the present is the latest year anybody speaks of. */
  begin(o: { readonly name: string; readonly inversion: string; readonly question?: string; readonly place?: string; readonly now?: number }): UniverseId {
    for (const [x, what] of [[o.name, 'name'], [o.inversion, 'inversion']] as const) if (x.trim() === '') throw new Refusal('needs-words', `A world begins with ${what === 'name' ? 'a name' : 'one thing turned over'}.`, what === 'name' ? 'Give it one.' : 'Say in a sentence what is otherwise here, and never turned back.');
    const at: Op[] = [];
    if (o.place !== undefined && o.place.trim() !== '') { const id = this.idFor('place', o.place, () => false); at.push({ op: 'say', s: id, p: 'kind', o: 'place' }, { op: 'say', s: id, p: 'name', o: o.place.trim() }, { op: 'say', s: id, p: 'start', o: [0, 0] }); }
    const ops: Op[] = [{ op: 'say', s: WORLD, p: 'inversion', o: o.inversion.trim(), axiom: true }, ...(o.question === undefined || o.question.trim() === '' ? [] : [{ op: 'say', s: WORLD, p: 'question', o: o.question.trim() } as const]), ...(o.now === undefined ? [] : [{ op: 'say', s: WORLD, p: 'now', o: o.now } as const]), ...at];
    commitId({ parents: [], ops }, this.self.pub);
    return this.whole(() => {
      const u = found(this.store, this.self, { name: o.name.trim(), why: o.inversion.trim() }).id;
      say(this.store, this.self, u, ops, { ...this.label(), note: 'The first thing said.' }); this.changed();
      return u;
    });
  }
  /** Oldest first, a branch after what it left. */
  cards(): Card[] {
    this.hear(); const { strands } = loom(this.store), crowd = strands.length > CROWD;
    return strands.map(({ u }) => (crowd && !this.store.sealed(u) && !this.store.took(u, this.self.pub) ? this.glimpse(u) : this.card(u)));
  }
  /** The card of one among very many that somebody else made: what it is called is told at once, and what is in it is only counted when somebody looks. */
  private glimpse(u: UniverseId): Card {
    const had = this.known.get(u)?.card; if (had) return had;
    const c = this.charter(u), { store } = this, by1 = store.headsBy(u); let full: Card | null = null;
    const whole = (): Pick<Card, 'inversion' | 'commits' | 'facts' | 'open' | 'held' | 'asks' | 'hash' | 'places'> => (full ??= store.charters.has(u) ? this.card(u) : null) ?? { inversion: '', commits: 0, facts: 0, open: 0, held: 0, asks: 0, hash: '', places: [] };
    return {
      u, name: this.title(u), why: c.why ?? '', how: c.how, mine: false, keepers: c.keepers.map((key) => ({ key, name: this.who(key).name, present: by1.has(key) })), from: uniq((c.from ?? []).map((f) => f.u)),
      public: c.public === true, sealed: false, shared: this.offered.has(u), missing: store.missing(u).length,
      get inversion() { return whole().inversion; }, get commits() { return whole().commits; }, get facts() { return whole().facts; }, get open() { return whole().open; }, get held() { return whole().held; }, get asks() { return whole().asks; }, get hash() { return whole().hash; }, get places() { return whole().places; },
    };
  }
  card(u: UniverseId): Card {
    this.hear();
    const c = this.charter(u), view = this.view(u), count = this.canon(u), missing = this.store.missing(u).length, by1 = this.store.headsBy(u), had = this.known.get(u);
    if (had && had.view === view && had.canon === count && had.missing === missing && had.present === by1.size) return had.card;
    const world = this.world(u), card: Card = {
      u, name: this.title(u), why: c.why ?? '', how: c.how, mine: this.store.took(u, this.self.pub), keepers: c.keepers.map((key) => ({ key, name: this.who(key).name, present: by1.has(key) })),
      from: uniq((c.from ?? []).map((f) => f.u)), inversion: world.text(WORLD, 'inversion'), public: c.public === true, sealed: this.store.sealed(u), shared: this.offered.has(u),
      commits: [...this.past(this.store.heads(u))].length, missing, facts: view.facts.length, open: view.open.length, held: view.paradoxes.filter((p) => p.held).length, asks: view.asks.length, hash: view.hash, places: placesOf(world),
    };
    this.known.set(u, { view, canon: count, missing, present: by1.size, card });
    return card;
  }
  /** `met`: universes whose views have come to the same hash. A branch in which nothing has been said yet has not met what it left; it has not left it. */
  loom(): { readonly strands: readonly Strand[]; readonly met: readonly (readonly [UniverseId, UniverseId])[] } {
    const { strands } = loom(this.store), here = new Map<string, UniverseId[]>(), met: (readonly [UniverseId, UniverseId])[] = [];
    for (const s of strands) if (s.tips.length > 0) { const h = this.view(s.u).hash, l = here.get(h); if (l) l.push(s.u); else here.set(h, [s.u]); }
    for (const l of here.values()) l.forEach((a, i) => { for (const b of l.slice(i + 1)) if (!sameSet(this.store.heads(a), this.store.heads(b))) met.push([a, b]); });
    return { strands: strands.map((s) => ({ ...s, name: this.title(s.u) })), met };
  }

  private charter(u: UniverseId): NonNullable<ReturnType<Store['charters']['get']>> {
    const c = this.store.charters.get(u);
    if (!c) throw new Refusal('unknown-universe', 'This device has not met that universe.', 'Take it in first, or choose one from the Loom.');
    return c;
  }
  view(u: UniverseId): View { return viewOf(this.store, u); }
  /** The names and claims of a universe in plain words. */
  words(u: UniverseId): Words { return inside(this.view(u)).words; }
  canon(u: UniverseId): Canon { return canon(this.store, this.view(u), this.eyes); }
  readings(u: UniverseId): { readonly count: number; readonly best: Reading; readonly others: readonly Reading[] } { return readings(this.view(u), this.canon(u), this.charter(u).keepers); }
  world(u: UniverseId, o: Look = {}): World {
    return worldOf(this.view(u), this.canon(u), { reading: o.reading ?? this.readings(u).best, ...(o.year === undefined ? {} : { year: o.year }), ...(o.through === undefined ? {} : { through: o.through }) });
  }
  private kept(world: World): NonNullable<ReturnType<typeof this.drawn.get>> { let k = this.drawn.get(world); if (!k) this.drawn.set(world, k = { places: new Map(), books: new Map(), rules: new Map(), asks: new Map() }); return k; }
  place(u: UniverseId, place?: Id, o?: Look): Place { return this.compiled(this.world(u, o), this.view(u), place); }
  private compiled(world: World, view: View, place?: Id): Place {
    const id = place ?? frontOf(world), { places } = this.kept(world);
    // A world of which most is still to come is no empty one, and nobody should be asked to begin it again.
    if (id === undefined && world.u !== '*' && this.store.missing(world.u).length > 0) throw new Refusal('nothing-here', `${this.title(world.u)} has not all arrived, and what is here has nowhere to stand.`, 'Take in the whole of it again, from whoever gave it.');
    if (id === undefined) throw new Refusal('no-place', 'There is nowhere in this world to stand yet.', 'Begin a place: a name, and what the ground is.');
    let p = places.get(id);
    if (!p) { places.set(id, p = compile(world, id, view)); for (const k of places.keys()) { if (places.size <= 6) break; places.delete(k); } }
    return p;
  }
  codex(u: UniverseId, telling?: Id): CodexChapter[] {
    const world = this.world(u, telling === undefined ? {} : { through: telling }), { books } = this.kept(world);
    let b = books.get('');
    if (!b) books.set('', b = codex(world, this.view(u), this.canon(u), telling));
    return b;
  }
  timeline(u: UniverseId): ReturnType<typeof timeline> { return timeline(this.world(u), this.view(u)); }
  kin(u: UniverseId, id: Id): ReturnType<typeof kin> { return kin(this.view(u), id); }
  /** Scopes in use, for reading as someone else tells it. */
  tellings(u: UniverseId): readonly { readonly id: Id; readonly name: string }[] { const view = this.view(u), w = inside(view).words; return scopesOf(view).map((id) => ({ id, name: cap(w.name(id)) })); }
  /** The book that can be changed and given back: every claim, with its marks. */
  book(u: UniverseId): string { return book(this.world(u), this.view(u), this.canon(u), this.charter(u).name); }
  /** The book people read: prose in chapter order, with whoever said it named, yourself too, no working parts, and no endings. Whoever keeps the world is named under its title, and the day where `day` gives one. */
  reading(u: UniverseId, day?: string): string {
    const called = (pub: Pubkey): string => { const { name } = this.who(pub); return name === 'someone' ? '' : name; }, c = this.charter(u), kept = c.public ? [] : c.keepers.map(called).filter((n) => n !== '');
    const from = [...(kept.length > 0 ? [`Kept by ${kept.length < 2 ? kept.join('') : `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1] as string}`}`] : []), ...(day === undefined ? [] : [`${kept.length > 0 ? 'written' : 'Written'} out on ${day}`])].join(', ');
    return reading(this.world(u), this.view(u), this.canon(u), this.title(u), called, from === '' ? '' : `${from}.`);
  }
  /** What a book, written in and handed back, would change. */
  readBook(u: UniverseId, text: string): Changes { return readBook(text, this.view(u), (kind, name, taken) => this.idFor(kind, name, taken)); }
  coin(u: UniverseId, tongue: Id, sense: string, kind?: 'word' | 'person' | 'place'): string {
    const t = tongueOf(this.world(u), tongue);
    if (!t) throw new Refusal('no-such-tongue', `Nothing here says how words are made in ${tongue}.`, 'Say that it is a tongue, and give it sounds and a shape.');
    return coin(t, sense, kind);
  }
  why(u: UniverseId, about: { readonly entity: Id } | { readonly fact: string }): readonly Why[] { return why(this.store, this.view(u), this.canon(u), about); }
  openings(u: UniverseId): Opening[] { const world = this.world(u), k = this.kept(world); return [...(k.openings ??= openings(this.store, world, this.view(u), this.canon(u)))]; }
  compare(a: UniverseId, b: UniverseId): ReturnType<typeof compare> { return compare(this.store, a, b); }
  waysToSettle(u: UniverseId, paradox: Paradox['id']): ReturnType<typeof waysToSettle> { const view = this.view(u); return waysToSettle(view, this.paradox(view, paradox)); }
  private paradox(view: View, id: string, u?: UniverseId): Paradox {
    const p = view.paradoxes.find((x) => x.id === id), moved = p || u === undefined ? null : this.movedOn(u, { paradox: id });
    if (moved !== null) throw new Refusal('moved-on', 'That is no longer open in your own branch.', moved);
    if (!p) throw new Refusal('moved-on', 'That paradox is not here any more.', 'Look at the world again: somebody may have settled it already.');
    return p;
  }
  private readonly doings = new Map<string, readonly string[]>();
  /** What somebody has done in the walks that are kept in a universe, as a run marks it: deeds, and deeds to something. What came before it was put back to how it was written is not among it. */
  doneBy(u: UniverseId, who: Id): readonly string[] {
    const heads = this.store.heads(u), key = canonical([heads, who]), had = this.doings.get(key); if (had) return had;
    const all = this.store.inOrder(this.store.closure(heads)).flatMap((id) => this.store.commits.get(id) ?? []), from = all.reduce((n, c, i) => (c.note === RESTORED ? i + 1 : n), 0);
    const marks = uniq(all.slice(from).flatMap((c) => c.play?.did.flatMap(([w, deed, on]) => (w !== who ? [] : on === null ? [deed] : [deed, `${deed}:${on}`])) ?? []));
    if (this.doings.size > 64) this.doings.clear(); this.doings.set(key, marks); return marks;
  }
  /** Where a rift, a waystone or anything else that opens on another universe goes from here, or null when it opens on none. */
  door(u: UniverseId, on: Id): Door | null {
    const o = this.world(u).get(on, 'leads-to');
    return o === undefined ? null : this.doorOf(this.store, o);
  }
  private doorOf(store: Store, o: Val): Door | null {
    const { universe, keeper, place, u } = fieldsOf(o);
    if (typeof universe !== 'string' || typeof keeper !== 'string') return null;
    const named = typeof u === 'string' ? store.charters.get(u) : undefined;
    return { to: named?.name === universe && named.keepers.includes(keeper) ? named.id : through(store, { universe, keeper }), name: universe, keeper, place: placeIn(place) };
  }

  // ── what can be done ──────────────────────────────────────────────────────────────────

  /**
   * What can be done now, by you, to a universe or something in it. Page buttons, bridge tools and agents are all made from this list.
   * Every act that is ready succeeds when done; every one that is not refuses with the same words as `need`.
   */
  acts(u: UniverseId, about?: About): readonly Act[] {
    const view = this.view(u), w = inside(view).words;
    if (about === undefined) return this.actsOn(u, view, w);
    const moved = this.movedOn(u, about), held = (as: readonly Act[]): readonly Act[] => (moved === null ? as : as.map((a) => (a.act === 'walk' || !a.ready ? a : { ...a, ready: false, need: moved })));
    if ('entity' in about) return view.of(about.entity).length === 0 && about.entity !== WORLD ? (view.to(about.entity).length > 0 ? [this.beginning(u, w, about.entity)] : []) : held(this.actsOnEntry(u, view, w, about.entity));
    if ('paradox' in about) { const p = view.paradoxes.find((x) => x.id === about.paradox); return p ? this.settlings(u, view, w, p) : []; }
    if ('fact' in about) { const f = view.fact(about.fact); return f ? held(this.actsOnClaim(u, view, w, f)) : []; }
    const o = this.openings(u).find((x) => x.id === about.opening) ?? ROLES.map((r) => this.question(u, r.id)).find((x) => x?.id === about.opening);
    return o ? this.answersTo(u, view, w, o) : [];
  }
  /** What is written on a universe you do not keep lands in your branch of it. Where what an act is about has gone from there, who asks is sent to look there, and not back here. */
  private movedOn(u: UniverseId, about: About): string | null {
    const { to, view } = this.stand(u);
    if (to === null || to === u) return null;
    const gone = 'paradox' in about ? !view.paradoxes.some((p) => p.id === about.paradox) : 'fact' in about ? !view.fact(about.fact) : 'entity' in about ? about.entity !== WORLD && view.of(about.entity).length === 0 && this.view(u).of(about.entity).length > 0 : false;
    return gone ? `What you say here goes into your own branch, and that has moved on from this already. Look there: ${this.title(to)}, ${to.slice(0, 12)}.` : null;
  }
  /** An act, ready unless something is in the way. */
  private act(a: Omit<Act, 'ready' | 'need' | 'expects'> & { readonly expects?: Expects }, need?: string | null): Act {
    const { expects = [], ...rest } = a;
    return { ...rest, ready: need == null, ...(need == null ? {} : { need }), expects };
  }
  private actsOn(u: UniverseId, view: View, w: Words): Act[] {
    const c = this.charter(u), here = this.store.heads(u).length > 0, world = this.world(u), places = placesOf(world), out: Act[] = [], empty = here ? null : `Nothing of ${c.name} has reached this device yet, only its name. Ask whoever sent it for the rest.`;
    for (const p of places) out.push(this.act({ act: 'walk', u, on: p.id, label: `Walk ${w.at(p.id) === 'on' ? 'on' : 'in'} ${w.name(p.id)}`, means: `You stand ${w.at(p.id) ?? 'in'} ${w.name(p.id)}, and it goes on around you.` }));
    if (places.length === 0) out.push(this.act({ act: 'walk', u, label: 'Walk here', means: 'You stand in it, and it goes on around you.' }, empty ?? 'There is nowhere in this world to stand yet. Begin a place first: a name, and what the ground is.'));
    const home = this.written(u), begins = (to: UniverseId, from: UniverseId): Act => { const { name } = this.charter(to); return this.act({ act: 'converge', u: to, on: from, label: `Let ${from === u ? 'this' : 'your walk'} be how ${from === u ? 'it' : name} begins`, means: `From now on ${name} begins the way your walk has left it, for you and for whoever you give it to.` }, this.nothingNew(to, from)); };
    if (home !== u) out.push(begins(home, u));
    out.push(this.act({ act: 'fork', u, label: 'Fork it', means: `You begin a universe that has all of ${c.name}'s past and goes its own way from here.`, expects: [{ id: 'name', label: 'What is it called?', required: true }, { id: 'why', label: 'What is otherwise there?', required: false }] }, empty));
    out.push(this.act({ act: 'say', u, label: 'Begin an entry', means: 'Something is in this world that was not, under your name.', expects: ENTRY }, empty));
    out.push(this.act({ act: 'propose', u, label: 'Ask the council', means: 'What they notice is written in as only possible, until you take it up. They may have nothing to say.', expects: [{ id: 'role', label: 'Whom do you ask?', required: true, options: ROLES.map((r) => ({ value: r.id, label: r.name })) }] }, empty));
    const to = this.branch(u) ?? u, walked = this.aside(u) ? this.beside(u) : null;
    for (const s of loom(this.store).strands) if (s.u !== u) {
      if (walked === s.u) { out.push(begins(u, s.u)); continue; }
      const there = this.store.heads(s.u).length > 0, strange = here && there && this.strangers(u, s.u);
      out.push(this.act({ act: 'converge', u, on: s.u, label: `Bring in ${s.name}`, means: `Both histories become one here. What only one side has changed since they parted is changed. Where both have spoken since, what ${c.name} and ${s.name} disagree about stands side by side until somebody settles it.` }, empty ?? this.nothingNew(u, s.u, to)));
      if (strange) out.push(this.contacting(u, s.u, c.name, s.name, places.length > 0));
    }
    const on = this.offered.has(u);
    out.push(this.act({ act: 'share', u, on: on ? 'off' : 'on', label: on ? 'Stop giving it out' : 'Let others be given it', means: on ? 'Nobody is given it from you any more. Whoever has it keeps it.' : 'Anyone you are in company with is given it, with all of its past.' }));
    return out;
  }
  private contacting(u: UniverseId, other: UniverseId, us: string, them: string, somewhere: boolean): Act {
    const seam = somewhere && placesOf(this.world(other)).length > 0;
    return this.act({ act: 'contact', u, on: other, label: `Touch ${them}`, means: `${us} and ${them} share no past. ${seam ? 'A place begins that lies in neither and answers to both' : 'One thing is known to be the same in both'}, and neither takes on the other's history.`,
      expects: [...(seam ? [{ id: 'seam', label: 'What is the place between them called?', required: true }] : []), { id: 'ours', label: `Something of ${us}`, required: !seam }, { id: 'theirs', label: `What it is called in ${them}`, required: !seam }] });
  }
  /** Why there is nothing to bring in, or null when there is something. */
  private nothingNew(into: UniverseId, from: UniverseId, to: UniverseId = this.branch(into) ?? into): string | null {
    const a = this.title(into), b = this.title(from), theirs = this.store.heads(from);
    if (theirs.length === 0) return `Nothing of ${b} has reached this device yet, only its name. Ask whoever sent it for the rest.`;
    const past = this.past([...this.store.heads(to), ...this.store.heads(into)]);
    return theirs.every((h) => past.has(h)) ? `${to === into ? a : this.title(to)} already holds everything ${b} says. Wait until something new is said there, or fork it.` : null;
  }
  private past(heads: readonly Hex[]): ReadonlySet<Hex> { const k = heads.join(); let p = this.pasts.get(k); if (!p) { const all = this.store.closure(heads); all.delete(grammarCommit().id); this.pasts.set(k, p = all); } return p; }
  /** Whether two histories have nothing in common but the grammar. */
  strangers(a: UniverseId, b: UniverseId): boolean { const x = this.past(this.store.heads(a)), y = this.past(this.store.heads(b)); return x.size > 0 && y.size > 0 && ![...(x.size < y.size ? x : y)].some((h) => (x.size < y.size ? y : x).has(h)); }

  private actsOnEntry(u: UniverseId, view: View, w: Words, id: Id): Act[] {
    const world = this.world(u), name = w.name(id), kind = world.text(id, 'kind'), out: Act[] = [], door = this.door(u, id), stone = world.get(id, 'form') === 'waystone';
    if (door) {
      const place = door.to === null ? undefined : placesOf(this.world(door.to)).find((p) => p.id === door.place)?.id ?? frontOf(this.world(door.to)), ask = `Nobody here has met ${door.name}. Ask ${this.who(door.keeper).name} for it, and take it in.`;
      out.push(this.act({ act: 'walk', u: door.to ?? u, ...(place === undefined ? {} : { on: place }), label: `Go through to ${door.name}`, means: `You stand in ${door.name}.` }, door.to === null ? ask : place === undefined ? `There is nowhere in ${door.name} to stand yet. Go there in the Codex, and begin a place.` : null));
    } else { const at = this.home(world, id); if (at !== undefined) out.push(this.act({ act: 'walk', u, on: at, label: at === id ? `Walk ${w.at(at) === 'on' ? 'on' : 'in'} ${name}` : `Go to where ${name} is`, means: `You stand ${w.at(at) ?? 'in'} ${w.name(at)}.` })); }
    if (stone) {
      out.push(this.act({ act: 'fork', u, on: id, label: 'Hold a moment', means: `This moment is kept as a universe of its own, and ${name} opens on it.`, expects: [{ id: 'name', label: `What is it called? ${HELD}, unless you say.`, required: false }] }));
      if (door?.to != null) out.push(this.act({ act: 'converge', u, on: door.to, label: 'Bring the two together', means: `${this.title(u)} and ${door.name} become one history. What only one side has changed since they parted is changed. Where both have spoken since, both stay, side by side.` }, this.nothingNew(u, door.to)));
    }
    for (const x of this.oaths(u, view, world, w, id)) out.push(this.act({ act: 'vouch', u, on: x.side === null ? id : `#${x.side}`, label: x.label, means: x.means }, x.need));
    const asks = askable(id === WORLD ? WORLD : kind), scopes = scopesOf(view);
    if (asks.length > 0) out.push(this.act({ act: 'say', u, on: id, label: id === WORLD ? 'Say something of this world' : `Say something of ${name}`, means: `It is so of ${name}, under your name. Where there can be only one answer, yours replaces the one before.`, expects: [
      { id: 'p', label: 'What about it?', required: true, options: asks.map((p) => ({ value: p.p, label: cap(p.label) })) }, { id: 'o', label: 'What is so?', required: true },
      ...(scopes.length > 0 ? [{ id: 'in', label: 'In whose telling, or where?', required: false, options: scopes.map((s) => ({ value: s, label: cap(w.scope(s)) })) }] : []),
    ] }));
    if (id !== WORLD) {
      out.push(this.act({ act: 'unsay', u, on: id, label: `Take ${name} out`, means: `Nothing is said of ${name} any more. The history keeps it, and it can be said again.` }));
      const to = loom(this.store).strands.filter((s) => s.u !== u && s.tips.length > 0 && this.toCarry(u, s.u, id) > 0);
      // The first of a list is chosen already: so what this one parted from comes first, then what is one's own.
      const near = (x: UniverseId): number => (this.charter(u).from?.some((f) => f.u === x) ? 0 : keeps(this.store, this.self.pub, x) ? 1 : 2); to.sort((a, b) => near(a.u) - near(b.u));
      out.push(this.act({ act: 'carry', u, on: id, label: `Carry ${name} to another universe`, means: `It is said there again, under your name, with where it came from.`, expects: [{ id: 'to', label: 'To which?', required: true, options: to.map((s) => ({ value: s.u, label: s.name })) }] },
        to.length > 0 ? null : this.store.charters.size < 2 ? 'There is no other universe here. Fork this one, or take one in.' : `Every other universe here already says all of that of ${name}. Say something new of it first.`));
    }
    return out;
  }
  /** How much of an entry another universe does not say yet. */
  private toCarry(from: UniverseId, to: UniverseId, id: Id): number {
    const { to: at, view: there } = this.stand(to);
    return at === from ? 0 : this.view(from).of(id).filter((f) => !there.fact(f.k) && (f.p !== 'vouched' || (isRef(f.o) && there.of(f.o.ref).length > 0))).length;
  }
  /** The place something is in, or the place it is. */
  private home(world: World, id: Id): Id | undefined {
    const seen = new Set<Id>();
    for (let x: Id | null = id; x !== null && !seen.has(x);) { if (world.get(x, 'kind') === 'place') return x; seen.add(x); const w: Val | undefined = world.get(x, 'within') ?? world.get(x, 'lives'); x = isRef(w) ? w.ref : null; }
    return undefined;
  }
  private beginning(u: UniverseId, w: Words, id: Id): Act { return this.act({ act: 'say', u, on: `+${id}`, label: `Say what ${w.name(id)} is`, means: 'What has only been spoken of has an entry, and everything that speaks of it leads there.', expects: ENTRY }); }

  /** What a thing is drawn as is one of what can be drawn. */
  private shapes(p?: string): { readonly options?: readonly { readonly value: string; readonly label: string }[] } { return p === 'form' ? { options: [...FORM.keys()].map((value) => ({ value, label: value })) } : {}; }
  private settlings(u: UniverseId, view: View, w: Words, p: Paradox): Act[] {
    if (p.kind === 'dangling') return p.about === undefined ? [] : [this.beginning(u, w, p.about)];
    const scopes = this.scopes(view, w), moved = this.movedOn(u, { paradox: p.id });
    // Whoever gives an account comes first among those who might be telling it.
    const told = tellings(view, p), tells = (f: Fact, s: Id): number => ((told[p.facts.indexOf(f.k)] ?? '').includes(w.name(s)) ? 2 : f.who.some((x) => this.who(x).name === w.name(s)) ? 1 : 0);
    return waysToSettle(view, p).map((way) => this.act({
      act: 'settle', u, on: p.id, how: way.how, ...(way.side === undefined ? {} : { side: way.side }), label: way.label, means: way.means,
      expects: way.how === 'braid' && !p.facts.slice(1).every((k) => { const f = view.fact(k); return f !== undefined && calledIn(view, f) !== undefined; }) ? [{ id: 'name', label: 'What is the other one called?', required: false }] : way.how === 'retcon' ? [{ id: 'o', label: 'What was really so?', required: true, ...this.shapes(view.fact(p.facts[0] ?? '')?.p) }] : way.how === 'stand' ? [{ id: 'why', label: 'Why are they kept against each other?', required: false }]
        : way.how === 'bridge' ? p.facts.flatMap((k, i): Expect[] => { const f = view.fact(k); return f ? [{ id: `scope${i}`, label: `Where is this so, or in whose telling? ${told[i] ?? ''}`, required: true, options: [...scopes].sort((a, b) => tells(f, b.value) - tells(f, a.value)) }] : []; }) : [],
    }, moved ?? (way.how === 'bridge' && scopes.length < p.facts.length ? `There are ${p.facts.length} accounts, and only ${scopes.length === 0 ? 'none' : scopes.length} of the entries here could be telling them. Begin an entry for whoever tells each one.` : null)));
  }
  private scopes(view: View, w: Words): { readonly value: string; readonly label: string }[] {
    const used = scopesOf(view), rest = uniq(view.facts.filter((f) => f.p === 'kind' && f.m === 'Asserted' && typeof f.o === 'string' && SCOPES.includes(f.o)).map((f) => f.s)).filter((s) => !used.includes(s));
    return [...used, ...rest].map((s) => ({ value: s, label: cap(w.scope(s)) }));
  }
  private actsOnClaim(u: UniverseId, view: View, w: Words, f: Fact): Act[] {
    const mine = f.who.includes(this.self.pub), others = f.who.filter((k) => k !== this.self.pub).length, first = !mine && firstSaid(view, f).some((x) => x.by === this.self.pub);
    // Yes comes first: a world takes shape by people agreeing about it.
    const out: Act[] = [mine && others > 0 ? this.act({ act: 'unsay', u, on: `=${f.k}`, label: 'Take my word back', means: `You no longer say so. ${others === 1 ? 'One other does' : `${others} others do`}, and it stands.` })
      : this.act({ act: 'say', u, on: `=${f.k}`, label: 'I say so too', means: `${w.claim(f)}. You say it as well, in your own voice, and it is that much surer.` }, mine ? 'You have said so already. Now it wants somebody else.' : first ? 'These are your own words, from when the two went by one name. Now it wants somebody else.' : null),
      this.act({ act: 'say', u, on: `#${f.k}`, label: 'Say it otherwise', means: `Yours stands in place of: ${w.claim(f)}. That stays in the history.`, expects: [{ id: 'o', label: cap(w.label(f.p)), required: true, ...this.shapes(f.p) }] }),
      this.act({ act: 'unsay', u, on: `#${f.k}`, label: 'Take it back', means: `No longer: ${w.claim(f)}. ${others > 0 ? 'Nobody says it here any more, whoever said it. ' : ''}The history keeps it.` })];
    for (const x of this.oaths(u, view, this.world(u), w, f.s)) if (x.side === f.k) out.push(this.act({ act: 'vouch', u, on: `#${f.k}`, label: x.label, means: x.means }, x.need));
    for (const p of view.paradoxes) if (p.facts.includes(f.k)) out.push(...this.settlings(u, view, w, p));
    return out;
  }
  private answersTo(u: UniverseId, view: View, w: Words, o: Opening): Act[] {
    const out: Act[] = [], on = `?${o.id}`;
    if (o.asks) out.push(this.act({ act: 'say', u, on, label: 'Answer it', means: 'p' in o.asks ? `It is written into the entry of ${w.name(o.asks.s)}, under your name.` : 'It begins an entry, under your name.', expects: [...('p' in o.asks ? [] : [{ id: 'name', label: 'What is it called?', required: true }]), { id: 'says', label: o.says, required: true }] }));
    if (o.kind === 'paradox') for (const p of view.open) if ((p.about ?? view.fact(p.facts[0] ?? '')?.s ?? WORLD) === o.about) out.push(...this.settlings(u, view, w, p));
    if (o.kind === 'promise') out.push(this.beginning(u, w, o.about));
    if (o.custom) {
      const here = [{ value: o.about, label: `Everybody at ${w.name(o.about)}` }, ...this.peoplesOf(this.world(u), o.about).map((s) => ({ value: s, label: cap(w.name(s)) }))];
      out.push(this.act({ act: 'say', u, on, label: 'It is a custom', means: 'It is written down as what people do here, and those who live here do it.', expects: [{ id: 'of', label: 'Whose custom is it?', required: false, options: here }, { id: 'says', label: 'How do they put it?', required: false }] }));
    }
    if (o.kind === 'crossover') {
      const twins = this.twins(view, o.about);
      if (twins.length > 0) out.push(this.act({ act: 'say', u, on, label: 'They are one', means: `Everything said of either is said of the one, and whatever does not agree stands side by side.`, expects: [{ id: 'with', label: `Which is the same as ${w.name(o.about)}?`, required: true, options: twins.map((s) => ({ value: s, label: this.told(view, w, s) })) }] }));
    }
    if (view.of(o.about).length > 0 || o.about === WORLD) out.push(...this.actsOnEntry(u, view, w, o.about).filter((a) => a.act === 'say' || (a.act === 'vouch' && o.kind === 'one-voice')));
    if (o.kind !== 'promise' && o.kind !== 'custom') out.push(this.act({ act: 'say', u, label: 'Begin an entry about it', means: 'Something is in this world that was not, under your name.', expects: ENTRY }));
    const seats = ROLES.filter((r) => this.byRule(u, r).some((p) => p.opening.about === o.about));
    out.push(this.act({ act: 'propose', u, on, label: 'Ask the council about it', means: 'What they notice is written in as only possible, until you take it up.', expects: [{ id: 'role', label: 'Whom do you ask?', required: true, options: seats.map((r) => ({ value: r.id, label: r.name })) }] },
      seats.length > 0 ? null : 'By rule alone, nobody on the council sees anything to say about this. Answer it yourself, or put it to one of them with a model behind it.'));
    return out;
  }
  /** Peoples with somebody in a place. */
  private peoplesOf(world: World, place: Id): Id[] { return uniq(world.kind('person').filter((s) => this.home(world, s) === place).flatMap((s) => world.all(s, 'member').flatMap((v) => (isRef(v) && world.get(v.ref, 'kind') === 'people' ? [v.ref] : [])))); }
  /** Other entries of the same kind that go by the same name. */
  private twins(view: View, id: Id): Id[] {
    const text = (s: Id, p: string): string => { const o = view.of(s, p).find((f) => f.m === 'Asserted' && f.in === undefined)?.o; return typeof o === 'string' ? bare(o) : ''; }, name = text(id, 'name'), kind = text(id, 'kind');
    return name === '' ? [] : uniq(view.facts.filter((f) => f.p === 'name').map((f) => f.s)).filter((s) => s !== id && text(s, 'name') === name && text(s, 'kind') === kind);
  }
  private told(view: View, w: Words, s: Id): string { const o = view.of(s, 'says').find((f) => f.m !== 'Counterfactual')?.o; return `${cap(w.name(s))}${typeof o === 'string' ? `: ${w.value(o, 'says')}` : ` (${s})`}`; }

  /** What there is to swear to in an entry: each account of it, or the whole of it; and what stands in the way, said as the simulation says it. */
  private oaths(u: UniverseId, view: View, world: World, w: Words, id: Id): readonly { readonly side: string | null; readonly label: string; readonly means: string; readonly need: string | null }[] {
    const me = visitorId(this.self.pub), kind = world.text(id, 'kind'), name = w.name(id);
    if (id === WORLD || !(PREDICATES.get('vouched')?.of ?? []).includes(kind)) return [];
    const mine = view.facts.filter((f) => f.p === 'vouched' && f.m === 'Asserted' && isRef(f.o) && f.o.ref === me), sworn = new Set<string>(), v = inside(view);
    // One name on two accounts of a thing is two names given.
    for (const f of mine) for (const why of f.because.length < f.dots.length ? [undefined, ...f.because] : f.because) sworn.add(`${f.s} ${why === undefined ? '' : v.keyOf(why[0] ?? '') ?? ''}`);
    const things = uniq([...sworn].map((x) => x.split(' ')[0] ?? '')), home = this.home(world, id), dial = [world.get(me, 'word'), home === undefined ? undefined : world.get(home, 'word'), world.get(WORLD, 'word')].find((x) => typeof x === 'number'), most = typeof dial === 'number' ? dial : 0;
    const need = (side: string | null): string | null => (id === me ? 'You cannot be your own witness. Ask somebody who has met you.' : (side === null ? things.includes(id) : sworn.has(`${id} ${side}`)) ? 'Your name is on it already.'
      : most > 0 && sworn.size >= most ? `You stand behind ${listed(things.slice(0, 3).map((x) => w.name(x)))}. Take your name off ${things.length > 1 ? 'one of them' : 'it'} first.` : null);
    const sides = view.paradoxes.filter((p) => !p.soft && ACCOUNTS.has(p.kind)).flatMap((p) => p.facts.flatMap((k) => view.fact(k) ?? [])).filter((f) => f.s === id && f.m === 'Asserted');
    if (sides.length === 0) return [{ side: null, label: `Stand behind ${name}`, means: `You swear that ${name} is as it is told, under your own name.`, need: need(null) }];
    return [...new Map(sides.map((f) => [f.k, f])).values()].slice(0, LIMITS.rivals).map((f) => ({ side: f.k, label: `Stand behind it: ${w.said(f)}`, means: `You swear to this account of ${name}, and to no other.`, need: need(f.k) }));
  }

  /** Does one act, with what it expects. Refuses, with what the act says it needs, when it is not ready. `walking`: it is done on a walk, which matters to a settling. */
  async do(a: Act, input: Input = {}, o: { readonly walking?: boolean } = {}): Promise<Landed> {
    if (!a.ready) throw new Refusal('not-ready', `${a.label}: that cannot be done yet.`, a.need ?? 'Look at what can be done again.');
    const given = (id: string): string | undefined => { const x = Object.hasOwn(input, id) ? input[id] : undefined; return typeof x === 'string' && x.trim() !== '' ? x.trim() : undefined; };
    for (const e of a.expects) {
      const x = given(e.id);
      if (x === undefined) { if (e.required) throw new Refusal('needs-words', `${e.label.replace(/[?.]*$/, '')}: that was left empty.`, e.options ? 'Choose one of those offered.' : 'Say something there.'); continue; }
      if (e.options && !e.options.some((o) => o.value === x)) throw new Refusal('no-such-choice', `${x.slice(0, 60)} is not one of the answers to: ${e.label}`, `Choose one of: ${e.options.slice(0, 12).map((o) => o.value).join(', ')}${e.options.length > 12 ? ' and others' : ''}.`);
    }
    const { u, on } = a, need = (id: string): string => given(id) as string, still: Landed = { u, commit: null, forked: false }, view = this.view(u);
    switch (a.act) {
      case 'walk': return still;
      case 'share': this.share(u, on !== 'off'); return still;
      case 'fork': return on === undefined ? { u: this.fork(u, { name: need('name'), ...(given('why') === undefined ? {} : { why: need('why') }) }), commit: null, forked: false } : this.hold(u, on, given('name') === undefined ? {} : { name: need('name') });
      case 'converge': return this.converge(u, on ?? '');
      case 'contact': {
        const other = on ?? '', ours = given('ours'), theirs = given('theirs');
        if ((ours === undefined) !== (theirs === undefined)) throw new Refusal('needs-words', 'What the two worlds share has a name in each.', 'Give both, or neither.');
        return this.contact(u, other, { ...(given('seam') === undefined ? {} : { seam: { name: need('seam') } }), ...(ours === undefined || theirs === undefined ? {} : { same: [[this.named(view, ours), this.named(this.view(other), theirs)]] }) });
      }
      case 'vouch': { if (on === undefined || !on.startsWith('#')) return this.vouch(u, on ?? ''); const f = this.claim(view, on.slice(1)); return this.vouch(u, f.s, f.k); }
      case 'unsay': if (on?.startsWith('=')) return this.disagree(u, on.slice(1)); return this.unsay(u, on?.startsWith('#') ? { fact: on.slice(1) } : { entity: on ?? '' });
      case 'carry': return this.carry(u, need('to'), on ?? '');
      case 'settle': {
        const p = this.paradox(view, on ?? ''), about = view.fact(p.facts[a.side ?? 0] ?? '')?.p ?? '';
        return this.settle(u, p.id, a.how ?? 'stand', { ...(a.side === undefined ? {} : { side: a.side }), ...(a.how === 'retcon' ? { o: this.value(view, about, need('o')) } : {}), ...(a.how === 'bridge' ? { scopes: p.facts.map((_, i) => need(`scope${i}`)) } : {}), ...(given('why') === undefined ? {} : { why: need('why') }), ...(a.how === 'braid' && given('name') !== undefined ? { name: need('name') } : {}) }, o);
      }
      case 'propose': {
        const about = on?.startsWith('?') ? this.opening(u, on.slice(1)) : undefined, role = need('role'), found = await this.propose(u, role, undefined, about);
        return this.offer(u, found);
      }
      case 'say': {
        if (on === undefined) { const { u: at, commit, forked } = this.add(u, { kind: need('kind'), name: need('name'), ...(given('says') === undefined ? {} : { says: need('says') }) }); return { u: at, commit, forked }; }
        if (on.startsWith('+')) return this.entry(u, on.slice(1), need('kind'), need('name'), given('says'));
        if (on.startsWith('=')) return this.agree(u, on.slice(1));
        if (on.startsWith('#')) { const f = this.claim(view, on.slice(1)); return this.put(u, f.s, f.p, this.value(view, f.p, need('o')), { was: f.k }); }
        if (!on.startsWith('?')) return this.put(u, on, need('p'), this.value(view, need('p'), need('o')), given('in') === undefined ? {} : { in: need('in') });
        const open1 = this.opening(u, on.slice(1));
        if (open1.asks) return this.reply(u, open1, need('says'), given('name'));
        if (!open1.custom) return this.say(u, [{ op: 'same', a: open1.about, b: need('with') }], { note: `${cap(inside(view).words.name(open1.about))} and ${inside(view).words.name(need('with'))} are one.`.slice(0, LIMITS.text), cause: 'love' });
        const { deed, on: to } = open1.custom, called = this.world(u).text(deed, 'name', OWN.find((d) => d.id === deed)?.name ?? deed);
        return this.say(u, [{ op: 'say', s: given('of') ?? open1.about, p: 'custom', o: { deed, ...(to === null ? {} : { on: to }), says: given('says') ?? `Everybody here does it: ${called.slice(0, 1).toLowerCase()}${called.slice(1)}.` } }], { note: open1.says, cause: 'love' });
      }
    }
  }
  /** Something this world leaves open, or something a seat of the council asks. */
  opening(u: UniverseId, id: string): Opening { const o = this.openings(u).find((x) => x.id === id) ?? ROLES.map((r) => this.question(u, r.id)).find((x) => x?.id === id); if (!o) throw new Refusal('moved-on', 'Nobody is asking that here any more.', 'Look at what the world asks now.'); return o; }
  private claim(view: View, k: string): Fact { const f = view.fact(k); if (!f) throw new Refusal('moved-on', 'That is not said here any more.', 'Look at the world again, and choose from what stands.'); return f; }
  /** Every entry that has this name, or is called this by anybody. Of names that differ only in how they are typed, the one that is spelled just so goes first, where only one is. */
  goingBy(view: View, name: string): readonly Id[] {
    const all = view.facts.filter((f) => (f.p === 'name' || f.p === 'called') && typeof f.o === 'string' && bare(f.o) === bare(name)), exact = uniq(all.filter((f) => f.o === name.trim()).map((f) => f.s)); return exact.length === 1 ? exact : uniq(all.map((f) => f.s));
  }
  /** The entry somebody means by an id, or by a name only one entry has. */
  named(view: View, text: string): Id {
    const said = text.replace(/^\[\[|(?:\|[^\]]*)?\]\]$/g, '').trim();
    if (view.of(said).length > 0) return said;
    const found = this.goingBy(view, said);
    if (found.length === 1) return found[0] as Id;
    throw new Refusal('unknown-entry', found.length === 0 ? `Nothing here goes by ${said.slice(0, 60)}.` : `${found.length} entries here go by ${said.slice(0, 60)}.`, found.length === 0 ? `Begin an entry for it first, or use the name of one that is here.${((n) => (n === null ? '' : ` The nearest is ${n}.`))(likeliest(said, view.facts.flatMap((f) => (f.p === 'name' && typeof f.o === 'string' ? [f.o] : []))))}` : `Use one of these instead: ${found.slice(0, 6).join(', ')}.`);
  }
  /** What a person typed, as the kind of value a question takes. */
  value(view: View, p: string, text: string): Val {
    const row = PREDICATES.get(p), bad = (what: string): never => { throw new Refusal('not-an-answer', `${cap(row?.label ?? p)}: ${JSON.stringify(text.slice(0, 40))} is not ${what}.`, row?.asks ?? 'Say it another way.'); };
    const numbers = (n: number): number[] => { const xs = text.replace(/[[\]()]/g, ' ').split(/[\s,x]+/).filter(Boolean).map(Number); return xs.length === n && xs.every(Number.isFinite) ? xs : bad(`${n} numbers`); };
    switch (row?.type) {
      case 'number': { const n = Number(text); return text.trim() !== '' && Number.isFinite(n) ? n : bad('a number'); }
      case 'yes': return /^(?:yes|y|true|1)$/i.test(text) ? true : /^(?:no|n|false|0)$/i.test(text) ? false : bad('yes or no');
      case 'ref': return { ref: this.named(view, text) };
      case 'point': return numbers(2);
      case 'size': return numbers(3);
      case 'word':
        if (p === 'form' && !FORM.has(text.trim().toLowerCase())) throw new Refusal('no-such-form', `Nothing here can draw ${text.trim().slice(0, 40)}.`, `Give one of these forms, and say the rest in stuff, size and look: ${[...FORM.keys()].join(', ')}.`);
        return p === 'form' ? text.trim().toLowerCase() : /^\S+$/.test(text) ? text : bad('one word');
      case 'json': {
        if (/^\s*[[{]/.test(text)) try { return JSON.parse(text) as Val; } catch { return bad('written as it has to be'); }
        return row.plain === undefined ? bad('a list or a set of named fields') : { [row.plain]: text };
      }
      default: return text;
    }
  }

  // ── saying ────────────────────────────────────────────────────────────────────────────

  private label(): SayMeta { return { ...(this.opts.driver === null ? {} : { driver: this.opts.driver ?? 'person' }), ...(this.opts.director === undefined ? {} : { director: this.opts.director }) }; }
  /** `u` if you keep it, else the branch begun for you when you touched it, or null when none has been. */
  private branch(u: UniverseId): UniverseId | null { this.charter(u); return keeps(this.store, this.self.pub, u) ? u : this.beside(u); }
  /** Whether a world is one you wrote from nothing, and not a branch of anything. That somebody else names you as a keeper of theirs does not make you its author. */
  private founded(u: UniverseId): boolean { const c = this.charter(u); return c.how === 'root' && c.public !== true && c.by === this.self.pub && keeps(this.store, this.self.pub, u); }
  /**
   * Whether what you do on foot in a world is kept beside it although you may write in it: one that you founded, and one that somebody else began and named you in, who need never have asked
   * you. A branch you made to go its own way is walked in as it is.
   */
  private aside(u: UniverseId): boolean { const c = this.charter(u); return keeps(this.store, this.self.pub, u) && c.public !== true && (c.how === 'root' || c.by !== this.self.pub); }
  /** The one branch of `u` that is begun without asking and stands for good, or null: where you touched a world that is not yours, or walked one that is. */
  beside(u: UniverseId): UniverseId | null {
    const far = (hs: readonly Hex[]): number => hs.reduce((n, h) => Math.max(n, this.store.commits.has(h) ? this.store.depth(h) : 0), 0);
    return [...this.store.charters.values()].filter((c) => this.stands(c, u) && this.store.heads(c.id).length > 0)
      .map((c) => ({ id: c.id, far: far(c.from?.[0]?.heads ?? []) })).sort((a, b) => a.far - b.far || by(a.id, b.id))[0]?.id ?? null;
  }
  /**
   * A branch begun because you touched something is known by this. It is made of your private key, so it is the same wherever you hold that, and nobody else can work it out. One you fork on
   * purpose has a salt that nobody could, you included.
   */
  private salt(u: UniverseId): string { return short(['yours', this.self.priv, u]); }
  private alone(c: Charter): boolean { return c.how === 'fork' && c.keepers.length === 1 && c.keepers[0] === this.self.pub; }
  /** Whether a charter is the branch of `u` that was begun for you. Anybody can name you beside themselves as a keeper of theirs, so only one that you alone keep is. Some from before were known by your public key. */
  private stands(c: Charter, u: UniverseId): boolean { return this.alone(c) && c.from?.[0]?.u === u && [this.salt(u), short(['yours', this.self.pub, u])].includes(c.salt); }
  /** The world as you wrote it, where `u` is only what your walks there have made of it; else `u`. Give this to whoever is to find it as you did. */
  written(u: UniverseId): UniverseId { const c = this.charter(u), from = c.how === 'fork' ? c.from?.[0]?.u : undefined; return from !== undefined && this.store.charters.has(from) && this.stands(c, from) && this.founded(from) && this.beside(from) === u ? from : u; }
  /** A name none of your universes has yet, so that a door that names one opens on one. */
  private free(name: string): string {
    const had = new Set([...this.store.charters.values()].filter((c) => this.store.took(c.id, this.self.pub)).map((c) => c.name)), cut = name.slice(0, LIMITS.id - 6);
    let n = 2, out = cut;
    while (had.has(out)) out = `${cut} (${n++})`;
    return out;
  }
  private begun(s: Store, u: UniverseId): UniverseId {
    // It is known again by what is written in it, so nothing goes into that which another device of yours might not know, such as what somebody is called there.
    const own = this.founded(u), { name: called, by: whose, how } = this.charter(u), name = WALKED.test(called) ? this.lasting(u) : called, told = how !== 'root' && whose !== this.self.pub ? name.replace(/^your\s+(?=\S)/i, 'somebody’s ') : name;
    const to = fork(s, this.self, u, { name: this.free(own ? `${name.slice(0, LIMITS.id - 20)}, as you walked it` : `Your ${name.replace(/^(?:your|the|an?) (?=\S)/i, '')}`), why: (own ? `What walking in ${name} has come to. ${name} itself stands as it was written.` : `Begun by touching ${told}.`).slice(0, LIMITS.text), salt: this.salt(u) }).id;
    // Where a trial begins it, that is written down first, so that leaving off knows what came of it, on whatever device.
    if (this.trials.has(u)) say(s, this.self, to, [], { ...this.label(), note: TRIED, links: s.heads(to).map((x) => ({ rel: 'references' as const, to: x })) });
    return to;
  }
  /**
   * Your own universe here: `u` if you keep it; else the branch begun for you the first time you touched it (never one you forked on purpose); else a new one,
   * "Your <name>". To touch a world you do not keep is to begin another.
   */
  mine(u: UniverseId): { readonly u: UniverseId; readonly forked: boolean } {
    const at = this.branch(u);
    if (at !== null) return { u: at, forked: at !== u };
    return this.whole(() => { const mine = this.begun(this.store, u); this.changed(); return { u: mine, forked: true }; });
  }
  /** What an act on `u` is reckoned against: `u`, and with it your branch of it if one was begun. */
  private stand(u: UniverseId): { readonly to: UniverseId | null; readonly view: View } {
    const to = this.branch(u);
    return { to, view: to === null || to === u ? this.view(u) : viewOf(this.store, to, this.store.frontier([...this.store.heads(to), ...this.store.heads(u)])) };
  }
  /** Done on a copy first, and taken over whole when nothing in it was refused: a refusal leaves no half-begun universe behind. */
  private trying<T extends { readonly u: UniverseId }>(us: readonly UniverseId[], fn: (s: Store) => T): T {
    const copy = new Store();
    copy.ingest(this.store.bundle(us));
    // The branch that is begun for you goes by the same id each time. Whoever let go of it and touches that world again begins it again.
    const made = fn(copy); this.store.forgotten.delete(made.u); const refused = this.store.ingest(copy.bundle([made.u])).refused[0];
    if (refused) throw new Refusal('not-taken', refused.why, refused.next);
    return made;
  }
  /** Does something in mine(u), or in the branch beside it, beginning that only if it can be done. `make` gives null when there is nothing to do. */
  private land(u: UniverseId, meta: SayMeta, make: (s: Store, to: UniverseId, meta: SayMeta) => Commit | null, others: readonly UniverseId[] = [], at: UniverseId | null = this.branch(u)): Landed {
    const full = (to: UniverseId): SayMeta => ({ ...this.label(), ...meta, also: [...(to === u ? [] : this.store.heads(u)), ...(meta.also ?? [])] });
    return this.whole(() => {
      if (at !== null) { const commit = make(this.store, at, full(at)); if (commit === null) return { u, commit, forked: false }; this.changed(); return { u: at, commit, forked: at !== u }; }
      let commit: Commit | null = null;
      const nothing = new Refusal('nothing', '', '');
      try {
        const made = this.trying([u, ...others], (s) => { const to = this.begun(s, u); commit = make(s, to, full(to)); if (commit === null) throw nothing; return { u: to }; });
        this.changed(); return { u: made.u, commit, forked: true };
      } catch (e) { if (e === nothing) return { u, commit: null, forked: false }; throw e; }
    });
  }
  /**
   * Keeps a run, and what else is done on foot. A walk never spends what its author wrote: in a world you founded it is kept beside it, in the one branch your walks there have. A walk that
   * began from the world as it was written puts that branch back to that first, and the walk before it stays in the history.
   */
  private tread(u: UniverseId, make: (to: UniverseId) => Landed, begin: () => Landed, ops: readonly Op[] = []): Landed {
    if (!this.aside(u)) return make(u);
    return this.whole(() => {
      const at = this.beside(u); if (at !== null) this.restore(at, { spent: replaced(ops) });
      const r = at === null ? begin() : make(at);
      return r.commit === null ? { ...r, u } : { ...r, forked: true, beside: true };
    });
  }
  private keeping(u: UniverseId, heads: readonly Hex[], ops: readonly Op[], note: string | undefined, play: NonNullable<Commit['play']>, afresh: boolean): Landed {
    const meta: SayMeta = { ...(note === undefined ? {} : { note }), play, also: heads }, own = this.aside(u);
    return this.whole(() => {
      // Begun from a world as somebody else wrote it, it puts one's branch of that back to how it was written first, as `tread` does beside one's own.
      const mine = afresh && !own ? this.branch(u) : null; if (mine !== null && mine !== u) this.restore(mine, { spent: replaced(ops) });
      let before = this.view(u);
      const r = this.tread(u, (to) => { if (!own) before = this.view(this.branch(to) ?? to); return this.saying(to, ops, meta); }, () => this.land(u, meta, (s, to, m) => say(s, this.self, to, ops, m), [], null), ops);
      if (r.commit) { this.past1(r.u, r.commit, before, heads, u); this.level(r.u, new Set([r.commit.id])); }
      return r;
    });
  }
  /**
   * A run says again what stood where it began. Where the branch it is kept in has gone past some of that since, it does not stand up again beside what came of it: the run keeps its words, as
   * it must, and what is spent of them is taken back after it.
   */
  private past1(at: UniverseId, run: Commit, before: View, heads: readonly Hex[], u: UniverseId): void {
    const then = viewOf(this.store, u, heads), now = this.view(at), v = inside(now), old: Dot[] = [];
    run.ops.forEach((o, i) => { const d = `${run.id}/${i}`, k = o.op === 'say' ? v.keyOf(d) : undefined; if (k !== undefined && v.stands(d) && then.fact(k) && !before.fact(k)) old.push(d); });
    this.unsaid(at, old, PASSED);
  }
  /** Takes sayings back, as bookkeeping and not as somebody's word. */
  private unsaid(at: UniverseId, dots: readonly Dot[], note: string, also: readonly Hex[] = []): void {
    const ops = parts(uniq(dots), LIMITS.over).map((over1): Op => ({ op: 'unsay', over: over1, ratify: at })); if (ops.length === 0) return;
    for (const some of parts(ops, LIMITS.ops)) say(this.store, this.self, at, some, { ...this.label(), note, also });
    this.changed();
  }
  /** What a branch was begun from, as it stands now where that is one's own to follow: the world beside which one walks, or the one that was touched. */
  private under(at: UniverseId): { readonly of: UniverseId | null; readonly begins: readonly Hex[] } | null {
    const home = this.written(at), c = this.charter(at), from = c.how === 'fork' ? c.from?.[0] : undefined; if (!from || !from.heads.every((h) => this.store.commits.has(h))) return null;
    const of = home === at ? this.stands(c, from.u) && this.store.charters.has(from.u) ? from.u : null : home;
    return { of, begins: this.store.frontier([...from.heads, ...(of === null ? [] : this.store.heads(of))]) };
  }
  /**
   * Puts a branch back to how it was written, for whoever wants to walk it from the beginning. What came of being there is taken back: runs, moments held, and accounts settled between. What was
   * built by hand stays, wherever it was built, and stands as it was built, whatever a walk has done to it since. The history keeps all of it. `u` in what comes back is where to walk.
   */
  fresh(u: UniverseId): Landed { const at = this.aside(u) ? this.beside(u) : this.branch(u); return at === null ? { u, commit: null, forked: false } : this.restore(at); }
  /**
   * Begins a walk that is only tried, in the world as it was written, and says where that is. What stood in the branch that earlier walks have is put aside until `leaveOff`, which puts it back,
   * or `keepTried`, which lets the trial take its place.
   */
  attempt(u: UniverseId): Tried {
    const home = this.written(u), own = this.aside(home), at = own ? this.beside(home) : this.branch(u), heads = at === null ? [] : this.store.heads(at);
    // The world it is done in is not the one it comes back to: whoever stood beside their world stands there again. Where no branch is yet, the trial is written down in the one it begins.
    if (at !== null) this.restore(at, { note: TRIED, mark: heads }); else this.trials.add(own ? home : u);
    return { was: u, u: own ? home : at ?? u, heads };
  }
  /** Worlds in which a trial goes on and no branch had been begun when it did. */
  private readonly trials = new Set<UniverseId>();
  /** Where the trial is that somebody hands back, and the commit it began with. */
  private triedIn(t: Tried): { readonly at: UniverseId; readonly from: Commit } | null {
    const c = this.charter(t.u), of = c.how === 'fork' ? c.from?.[0]?.u : undefined, root = of !== undefined && this.stands(c, of) ? of : t.u;
    for (const at of [t.u, ...[...this.store.charters.values()].filter((x) => this.stands(x, root)).map((x) => x.id)]) {
      if (this.store.heads(at).length === 0 || this.store.sealed(at)) continue;
      const open1 = this.untried(at), from = open1.find((x) => t.heads.length > 0 && sameSet(citedBy(x), t.heads)) ?? open1[0]; if (from) return { at, from };
    }
    return null;
  }
  /**
   * Ends a trial. Only what the trial did is taken back: earlier walks stand as they stood before it, and so does whatever was built by hand meanwhile, and a walk that came from elsewhere.
   * Returns where one was.
   */
  leaveOff(t: Tried): UniverseId {
    this.trials.delete(t.u);
    const x = this.triedIn(t); if (x) this.whole(() => { this.restore(x.at, { note: PUT_BACK, trial: x.from }); this.level(x.at); });
    return t.was;
  }
  /** Lets a trial count after all, as a walk from the beginning does. */
  keepTried(t: Tried): void {
    this.trials.delete(t.u);
    const x = this.triedIn(t); if (x) { say(this.store, this.self, x.at, [], { ...this.label(), note: KEPT, links: [{ rel: 'references', to: x.from.id }] }); this.changed(); }
  }
  /** Trials that nobody ended: the page was closed in the middle of one. Each is left off, so that it keeps nothing. Returns the branches it was so in. */
  putBack(): readonly UniverseId[] {
    const out: UniverseId[] = [];
    for (const c of [...this.store.charters.values()]) if (this.alone(c) && this.untried(c.id).length > 0) { this.leaveOff({ was: c.id, u: c.id, heads: [] }); out.push(c.id); }
    return out;
  }
  /** The beginnings of trials in a branch that nothing after them has ended, oldest first. Whatever ends one ends those that were begun within it. */
  private untried(at: UniverseId): Commit[] {
    const { store } = this, mine = store.inOrder(store.closure(store.heads(at))).flatMap((id) => { const c = store.commits.get(id); return c && c.author === this.self.pub && (c.note === TRIED || c.note === PUT_BACK || c.note === KEPT) ? [c] : []; }), begun = new Set(mine.flatMap((c) => (c.note === TRIED ? [c.id] : [])));
    return mine.filter((c, i) => c.note === TRIED && !mine.slice(i + 1).some((x) => { const of = citedBy(x).filter((y) => begun.has(y)); return x.note !== TRIED && store.before(c.id, x.id) && (of.length === 0 || of.some((y) => store.before(y, c.id))); }));
  }
  /**
   * Makes a branch read as it would if nobody had walked in it: what came of walks is taken back, and what they replaced is said again. `spent`: sayings that whatever comes next replaces itself.
   * `trial`: only what came of the trial that began with this, and every other walk stays. `mark`: heads to name in a note of it, even when there is nothing to change.
   */
  private restore(at: UniverseId, o: { readonly spent?: ReadonlySet<Dot>; readonly note?: string; readonly trial?: Commit; readonly mark?: readonly Hex[] } = {}): Landed {
    const { store } = this, still: Landed = { u: at, commit: null, forked: false }, up = this.under(at); if (!up) return still;
    const also = up.of === null ? [] : store.heads(up.of), tips = store.frontier([...store.heads(at), ...also]), view = viewOf(store, at, tips), v = inside(view), { view: was, left, hand, theirs } = unwalked(store, at, view, [...up.begins, ...(o.trial ? citedBy(o.trial).filter((x) => store.commits.has(x)) : [])], this.self.pub, o.trial?.id), before = inside(was), mark = o.mark ?? (o.trial ? [o.trial.id] : undefined);
    const spent = o.spent ?? new Set<Dot>(), next = (f: Fact): boolean => f.dots.some((d) => spent.has(d)), founding = (f: Fact): { readonly ratify?: UniverseId } => (f.axiom ? { ratify: at } : {});
    // What an Undo would have said again, had nobody walked, was never said, so nothing can take its place or rest on it.
    const heard = (ds: readonly Dot[]): Dot[] => ds.filter((d) => store.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))]?.op === 'say').slice(0, LIMITS.over);
    // Whoever wrote something of a thing that a walk made has made it theirs: it stays, with what it is and what it is called.
    const told = new Set(was.facts.flatMap((f) => (f.dots.some((d) => hand.has(d.slice(0, 64))) ? [f.s, ...refsOf(f.o)] : []))), orphan = (id: Id): boolean => told.has(id) && !was.of(id, 'kind').length && view.of(id, 'kind').length > 0;
    const needed = (f: Fact): boolean => orphan(f.s) && (f.s.startsWith(WALKER) ? f.p === 'kind' || f.p === 'name' : !refsOf(f.o).some((r) => r.startsWith(WALKER)));
    const ops: Op[] = was.facts.filter((f) => !view.fact(f.k) && !next(f)).map((f) => ({ ...again(before, f, { over: heard(f.dots) }), ...founding(f) })).map(({ because, ...o }) => { const why = heard(because ?? []); return { ...o, ...(why.length > 0 ? { because: why } : {}) }; });
    for (const f of view.facts) {
      const w = was.fact(f.k), dots = f.dots.filter((d) => theirs(d) && !spent.has(d));
      // Whoever swears for a thing says again all that is said of it, and what was also written by hand stands on that alone.
      if (dots.length > 0 && (w ? next(w) || f.dots.some((d) => !theirs(d)) : !needed(f))) for (const d of parts(dots, LIMITS.over)) ops.push({ op: 'unsay', over: d, ...founding(f) });
    }
    ops.push(...upheld(view, was, at));
    // What is not a claim: accounts let stand, two names for one thing, a law.
    for (const id of left) store.commits.get(id)?.ops.forEach((x, i) => { const d = `${id}/${i}`; if ((x.op === 'hold' || x.op === 'same' || x.op === 'law') && v.stands(d)) ops.push({ op: 'unsay', over: [d] }); });
    if (ops.length === 0 && mark === undefined) return still;
    return this.whole(() => {
      let commit: Commit | null = null;
      for (const some of ops.length === 0 ? [[]] : parts(ops, LIMITS.ops)) commit = say(store, this.self, at, some, { ...this.label(), note: o.note ?? RESTORED, also, ...(mark === undefined ? {} : { links: mark.map((to) => ({ rel: 'references' as const, to })) }) });
      this.changed(); return { u: at, commit, forked: false };
    });
  }
  /**
   * Where a walk and somebody's hand have answered one question without knowing of each other, what was written goes first. And what was put back for a walk from the beginning is not said on
   * when what it was put back from has been written otherwise elsewhere. `only`: the runs to look at, where the rest was looked at before.
   */
  private level(at: UniverseId, only?: ReadonlySet<Hex>): void {
    const { store } = this, up = this.under(at); if (!up) return;
    const heads = store.heads(at), base = store.closure(up.begins), knew = new Map<Hex, ReadonlySet<Hex>>(), knows = (id: Hex): ReadonlySet<Hex> => { let k = knew.get(id); if (!k) { const p = store.commits.get(id)?.play; knew.set(id, k = p ? store.closure(p.heads.filter((h) => store.commits.has(h))) : store.past(id)); } return k; };
    const walk = (id: Hex): boolean => leavesNothing(store, at, store.commits.get(id), this.self.pub), all = store.closure(heads), walked = [...(only ?? all)].filter((id) => !base.has(id) && walk(id)); if (walked.length === 0) return;
    // Most of the time nobody has written anything a walk did not know of, and then there is nothing to weigh.
    if (![...all].some((id) => (store.commits.get(id)?.ops.length ?? 0) > 0 && !walk(id) && walked.some((w) => !knows(w).has(id)))) return;
    const view = this.view(at), { view: was, theirs } = unwalked(store, at, view, up.begins, this.self.pub), one = onesOf(view), old: Dot[] = [], firm = upheld(view, was, at);
    for (const f of view.facts) for (const d of f.dots) {
      const id = d.slice(0, 64); if (!theirs(d) || (only && !only.has(id))) continue;
      if (books(store, store.commits.get(id), this.self.pub)) { if (!was.fact(f.k)) old.push(d); continue; }
      const later = (g: Fact): boolean => g.k !== f.k && g.dots.some((x) => !theirs(x) && !knows(id).has(x.slice(0, 64)));
      const rivals = one.has(f.p) ? was.of(f.s, f.p).filter((g) => g.in === f.in && g.m === f.m && overlap(g.t, f.t)) : [], there = f.p === 'carrying' ? refsOf(f.o).flatMap((r) => was.of(r, 'at')) : [];
      if (!was.fact(f.k) && (rivals.some(later) || there.some(later) || (was.of(f.s).length === 0 && view.of(f.s, 'kind').length === 0 && !f.s.startsWith(WALKER)))) old.push(d);
    }
    if (firm.length > 0) { for (const some of parts(firm, LIMITS.ops)) say(store, this.self, at, some, { ...this.label(), note: PASSED }); this.changed(); }
    this.unsaid(at, old, PASSED);
  }
  /**
   * What is built by hand or at the desk goes to the world as it was written, wherever it was done from, and shows at once in the branch beside it. What only the walk has is changed there.
   */
  private build<T extends Landed>(u: UniverseId, make: (u: UniverseId) => T): T {
    const home = this.written(u), at = home === u ? this.aside(u) ? this.beside(u) : null : u;
    if (at === null) return make(u);
    return this.whole(() => {
      let r: T | null = null;
      try { r = make(home); } catch (e) { if (!(e instanceof Refusal) || home === u) throw e; }
      if (r === null || (r.commit === null && home !== u)) return make(u);
      if (r.commit) this.abreast(at, home);
      return { ...r, u };
    });
  }
  /** Brings what has been written in a world since into the branch beside it. Where the walk had changed the same thing, what was written goes before. */
  private abreast(at: UniverseId, home: UniverseId): void {
    const { store } = this, had = store.closure(store.heads(at)), news = [...store.closure(store.heads(home))].flatMap((id) => (had.has(id) ? [] : store.commits.get(id) ?? [])); if (news.length === 0) return;
    const now = this.view(home), v = inside(now), all = viewOf(store, at, store.frontier([...store.heads(at), ...store.heads(home)])), w = inside(all), one = new Set(all.laws.flatMap((l) => (l.k === 'one' ? [l.p] : []))), slots = new Map<string, readonly [Id, string, Id | undefined]>();
    const add = (o: Pick<Say, 's' | 'p' | 'in'>): void => { slots.set(canonical([o.s, o.p, o.in ?? null]), [o.s, o.p, o.in]); };
    for (const c of news) for (const o of c.ops) { if (o.op === 'say') add(o); if (o.op === 'say' || o.op === 'unsay') for (const d of o.over ?? []) { const x = store.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))]; if (x?.op === 'say') add(x); } }
    const ops: Op[] = [], done = new Set<string>();
    for (const [s, p, scope] of slots.values()) {
      const out = now.of(v.find(s)).length === 0, old = all.of(w.find(s), out ? undefined : p).filter((f) => f.m === 'Asserted' && (out || (f.in === scope && one.has(p))) && !now.fact(f.k) && !done.has(f.k)); if (old.length === 0) continue;
      const kept = out ? undefined : now.of(v.find(s), p).find((f) => f.in === scope && f.m === 'Asserted'), dots = old.flatMap((f) => f.dots), founding = old.some((f) => f.axiom) ? { ratify: at } : {};
      for (const f of old) done.add(f.k);
      for (const d of parts(uniq(dots), LIMITS.over)) ops.push(kept ? { ...again(v, kept), over: d, ...founding } : { op: 'unsay', over: d, ...founding });
    }
    parts(ops, LIMITS.ops).concat(ops.length === 0 ? [[]] : []).forEach((some) => { say(store, this.self, at, some, { ...this.label(), note: `${SINCE[0]}${this.charter(home).name}${SINCE[1]}`, links: [{ rel: 'references', to: ABREAST }], also: store.heads(home) }); });
    this.changed();
  }
  /** Lands in mine(u). When that is a branch, its commit also has the heads of the universe that was read as parents, so what it names is in its past. */
  say(u: UniverseId, ops: readonly Op[], meta: SayMeta = {}): Landed {
    return this.build(u, (at) => this.saying(at, at === u ? ops : ops.map((o) => ('ratify' in o && o.ratify === u ? { ...o, ratify: at } : o.op === 'ratify' && o.u === u ? { ...o, u: at } : o)), meta));
  }
  private saying(u: UniverseId, ops: readonly Op[], meta: SayMeta = {}): Landed {
    if (ops.length === 0 && meta.play === undefined && (meta.also ?? []).length === 0 && (meta.links ?? []).length === 0) throw new Refusal('nothing-said', 'That says nothing new.', 'Say something, or leave it.');
    return this.land(u, meta, (s, to, m) => say(s, this.self, to, [...ops, ...this.renamed(u, ops, meta)], m));
  }
  /** Your own name again, where you are known by one you no longer use. Never beside a run: what a run claims is what came of it and nothing else. */
  private renamed(u: UniverseId, ops: readonly Op[], meta: SayMeta): Op[] {
    const me = visitorId(this.self.pub);
    if (meta.play !== undefined || ops.some((o) => o.op === 'say' && o.s === me && o.p === 'name')) return [];
    const had = this.stand(u).view.of(me, 'name').filter((f) => f.m === 'Asserted' && f.in === undefined && f.who.includes(this.self.pub));
    return had.length === 0 || had.some((f) => f.o === this.self.name) ? [] : over({ op: 'say', s: me, p: 'name', o: this.self.name }, had.flatMap((f) => f.dots));
  }
  private idFor(kind: string, name: string, taken: (id: Id) => boolean): Id {
    const plain = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, ''), stem = plain(name) || plain(kind) || 'entry', tail = sha256(canonical([this.self.pub, kind, name]));
    for (let n = 4; n <= tail.length; n++) { const id = `${stem}~${(n <= 16 ? short([this.self.pub, kind, name]) : tail).slice(0, n)}`; if (!taken(id)) return id; }
    throw new Refusal('already-there', `${name} has been begun already.`, 'Write in the entry that is there.');
  }
  /** Begins an entry. Its id is the plain letters of the name (or the kind, when there are none), then ~ and four hex of short([me, kind, name]), longer if taken: two people's Karrows are two places until someone says they are one. */
  add(u: UniverseId, e: { readonly kind: string; readonly name: string; readonly says?: string; readonly more?: readonly (readonly [p: string, o: Val])[] }): Landed & { readonly id: Id } {
    const near = this.stand(u).view, home = this.written(u), there = home === u ? near : this.view(home), id = this.idFor(e.kind.trim(), e.name.trim(), (x) => [near, there].some((v) => v.of(x).length > 0 || v.to(x).length > 0));
    return { ...this.entry(u, id, e.kind, e.name, e.says, e.more), id };
  }
  private entry(u: UniverseId, id: Id, kind: string, name: string, says?: string, more: readonly (readonly [p: string, o: Val])[] = []): Landed {
    if (name.trim() === '') throw new Refusal('needs-words', 'An entry begins with a name.', 'Give it one. It can be given another later.');
    if (!/^[a-z][a-z0-9-]*$/.test(kind.trim())) throw new Refusal('not-a-kind', `${JSON.stringify(kind.slice(0, 40))} is not a kind of thing.`, `Use one small word, such as ${['place', 'person', 'event', 'thing'].join(', ')}.`);
    if (this.stand(u).view.of(id).length > 0) throw new Refusal('moved-on', `Somebody has said what ${name} is already.`, 'Read the entry, and write in it.');
    return this.say(u, [{ op: 'say', s: id, p: 'kind', o: kind.trim() }, { op: 'say', s: id, p: 'name', o: name.trim() }, ...(says === undefined || says.trim() === '' ? [] : [{ op: 'say', s: id, p: 'says', o: says.trim() } as const]), ...more.map(([p, o]): Op => ({ op: 'say', s: id, p, o }))], { note: `${cap(name.trim())}: begun.`.slice(0, LIMITS.text) });
  }
  /**
   * Says (s, p, o). With `was`: rewrites that fact and no other. Otherwise, for a one-valued p: replaces what was said in the same scope and modal where
   * the years overlap, and says again any part of an old span that sticks out. For a many-valued p: adds.
   */
  put(u: UniverseId, s: Id, p: string, o: Val, slot: Slot = {}, meta: SayMeta = {}): Landed { return this.build(u, (at) => this.putting(at, s, p, o, slot, meta)); }
  private putting(u: UniverseId, s: Id, p: string, o: Val, slot: Slot = {}, meta: SayMeta = {}): Landed {
    const { view } = this.stand(u), v = inside(view), still: Landed = { u, commit: null, forked: false }, because = slot.because === undefined || slot.because.length === 0 ? {} : { because: uniq(slot.because) };
    const make = (t: Span | undefined, scope: Id | undefined, m: Modal, axiom: boolean): Say => ({ op: 'say', s, p, o, ...(t === undefined || always(t) ? {} : { t }), ...(scope === undefined ? {} : { in: scope }), ...(m === 'Asserted' ? {} : { m }), ...(axiom ? { axiom: true as const } : {}), ...because });
    const put = (new1: Say, old: readonly Fact[], rest: readonly Op[] = []): Landed => this.land(u, meta, (st, to, m) => {
      const ops = [...over(new1, uniq(old.flatMap((f) => f.dots)), foundingBy(old, to)), ...rest];
      return say(st, this.self, to, [...ops, ...this.renamed(u, ops, meta)], { ...m, note: m.note ?? `${v.words.claim(new1)}.`.replace(/([.!?]")\.$/, '$1').slice(0, LIMITS.text) });
    });
    if (slot.was !== undefined) {
      const was = this.claim(view, slot.was), now = make(slot.t ?? was.t, slot.in ?? was.in, slot.m ?? was.m, was.axiom);
      return factKey(now) === was.k ? still : put(now, [was]);
    }
    const scope = slot.in === undefined ? undefined : v.find(slot.in), m = slot.m ?? 'Asserted', plain = make(slot.t, slot.in, m, false);
    const had = view.fact(factKey({ ...plain, s: v.find(s) })), only = had !== undefined && this.walkedIn(u, had);
    if (had && !only && !this.rivals(view, v.find(s), p, plain, scope, m).some((f) => !sameVal(f.o, o))) return still;
    if (!view.laws.some((l) => l.k === 'one' && l.p === p)) return put(plain, only ? [had] : []);
    const old = this.rivals(view, v.find(s), p, plain, scope, m), said = new Set<string>(), rest: Op[] = [];
    // An old answer still holds for the years the new one says nothing of.
    for (const f of old) for (const t of outside(f.t, slot.t)) { const x = again(v, f, { t, axiom: undefined }), k = factKey(x); if (!said.has(k)) { said.add(k); rest.push(x); } }
    return put(make(slot.t, slot.in, m, old.some((f) => f.axiom)), old, rest);
  }
  /** Whether a claim stands only because a walk has come to it: whoever then says it by hand has written it, and it no longer goes when the walk does. */
  private walkedIn(u: UniverseId, f: Fact): boolean {
    const { store } = this, seen = new Set<Dot>(), only = (x: Fact): boolean => x.dots.every((d) => {
      const c = store.commits.get(d.slice(0, 64)); if (seen.has(d) || leavesNothing(store, u, c, this.self.pub)) return true; seen.add(d);
      // What an Undo said again is whose it was before.
      const [first] = c ? undoneBy(store, c) : [], was = first && viewOf(store, u, first.parents).fact(x.k); return was !== undefined && only(was);
    });
    return only(f);
  }
  private rivals(view: View, s: Id, p: string, now: Say, scope: Id | undefined, m: Modal): readonly Fact[] { return view.of(s, p).filter((f) => f.in === scope && f.m === m && overlap(f.t, now.t)); }
  /**
   * Gives several answers in one commit, each in place of whatever was asserted before it of the same subject and predicate: a thing moved, turned and sized in
   * one go is one act, and one Undo. `here`: what is said of them for that place alone gives way as well, since it would be read first.
   */
  rewrite(u: UniverseId, says: readonly { readonly s: Id; readonly p: string; readonly o: Val; readonly m?: Modal }[], here?: Id, meta: SayMeta = {}): Landed { return this.build(u, (at) => this.rewriting(at, says, here, meta)); }
  private rewriting(u: UniverseId, says: readonly { readonly s: Id; readonly p: string; readonly o: Val; readonly m?: Modal }[], here: Id | undefined, meta: SayMeta): Landed {
    const { view } = this.stand(u), v = inside(view);
    const all = says.map(({ s, p, o, m = 'Asserted' }) => ({ s, p, o, m, old: view.of(v.find(s), p).filter((f) => f.m === 'Asserted' && (f.in === undefined || f.in === here)) })).filter((x) => x.m !== 'Asserted' || x.old.length !== 1 || !sameVal((x.old[0] as Fact).o, x.o) || this.walkedIn(u, x.old[0] as Fact));
    if (all.length === 0) return { u, commit: null, forked: false };
    return this.land(u, meta, (st, to, m) => {
      const ops = all.flatMap(({ s, p, o, m: how, old }) => over({ op: 'say', s, p, o, ...(how === 'Asserted' ? {} : { m: how }), ...(old.some((f) => f.axiom) ? { axiom: true as const } : {}) }, old.flatMap((f) => f.dots), foundingBy(old, to)));
      return say(st, this.self, to, [...ops, ...this.renamed(u, ops, meta)], m);
    });
  }
  /** Takes back one fact, or everything said about an entity. The history keeps it. */
  unsay(u: UniverseId, what: { readonly fact: string } | { readonly entity: Id }, meta: SayMeta = {}): Landed { return this.build(u, (at) => this.unsaying(at, what, meta)); }
  private unsaying(u: UniverseId, what: { readonly fact: string } | { readonly entity: Id }, meta: SayMeta): Landed {
    const { view } = this.stand(u), w = inside(view).words;
    if ('entity' in what && what.entity === WORLD) throw new Refusal('the-world', 'A world cannot be taken out of itself.', 'Take back one thing said of it, or fork from before it was said.');
    const facts = 'fact' in what ? [this.claim(view, what.fact)] : view.of(what.entity);
    if (facts.length === 0) throw new Refusal('unknown-entry', 'Nothing is said of that here.', 'Look at the world again, and choose from what stands.');
    return this.land(u, meta, (s, to, m) => say(s, this.self, to, parts(uniq(facts.flatMap((f) => f.dots)), LIMITS.over).map((d): Op => ({ op: 'unsay', over: d, ...foundingBy(facts, to, d) })), { ...m, note: m.note ?? `Taken back: ${'fact' in what ? w.said(facts[0] as Fact) : w.name(what.entity)}.`.slice(0, LIMITS.text) }));
  }
  /** Says a claim again as it stands, in your own voice and resting on nobody else's. The thing comes that much more into focus. */
  agree(u: UniverseId, facts: string | readonly string[], meta: SayMeta = {}): Landed {
    return this.build(u, (at) => {
      const { view } = this.stand(at), v = inside(view), all = (typeof facts === 'string' ? [facts] : facts).map((k) => this.claim(view, k)), fresh = all.filter((f) => !f.who.includes(this.self.pub));
      if (fresh.length === 0) throw new Refusal('already-said', 'You have said so already.', 'Once is enough: a second time adds nothing. Now it wants somebody else.');
      return this.saying(at, fresh.map((f) => again(v, f, { axiom: undefined, because: undefined })), { ...meta, note: meta.note ?? `Agreed: ${fresh.map((f) => v.words.claim(f)).join('. ')}.`.slice(0, LIMITS.text) });
    });
  }
  /** Takes your own voice off a claim, and leaves it to whoever else says it. */
  disagree(u: UniverseId, facts: string | readonly string[], meta: SayMeta = {}): Landed {
    return this.build(u, (at) => {
      const { view } = this.stand(at), w = inside(view).words, all = (typeof facts === 'string' ? [facts] : facts).map((k) => this.claim(view, k)), mine = all.flatMap((f) => f.dots.filter((d) => this.store.commits.get(d.slice(0, 64))?.author === this.self.pub));
      if (mine.length === 0) throw new Refusal('never-said', 'You have not said that.', 'Say it otherwise, if it is not so.');
      return this.land(at, meta, (s, to, m) => say(s, this.self, to, parts(uniq(mine), LIMITS.over).map((d): Op => ({ op: 'unsay', over: d, ...foundingBy(all, to, d) })), { ...m, note: m.note ?? `No longer said by me: ${all.map((f) => w.said(f)).join('; ')}.`.slice(0, LIMITS.text) }));
    });
  }
  /**
   * Says the opposite of these commits in one more: what they said is taken back, and what they replaced is said again. The history keeps all of it. Where a walk has gone over what they said
   * there may be nothing to change now, and it is written down all the same, for whoever begins again.
   */
  undo(u: UniverseId, commits: readonly Commit[]): Landed {
    const last = commits[commits.length - 1], still: Landed = { u, commit: null, forked: false }; if (!last) return still;
    return this.build(u, (at) => {
      const heads = this.store.heads(at), ops = opposite(this.store, at, heads, commits), under = (): boolean => { const up = this.under(at), had = up && unwalked(this.store, at, this.view(at), up.begins, this.self.pub); return had !== null && had.left.size > 0 && opposite(had.in, at, heads, commits.flatMap((c) => had.in.commits.get(c.id) ?? [])).length > 0; };
      return ops.length === 0 && !under() ? { ...still, u: at } : this.saying(at, ops, { note: undoing(last), links: commits.slice(0, LIMITS.over).map((c) => ({ rel: 'redefines' as const, to: c.id })) });
    });
  }
  /** Writes into a world you keep who is writing it, by the name you go by now. Nothing where it is not yours, or says so already. */
  signed(u: UniverseId): void {
    const me = visitorId(this.self.pub), { view } = this.stand(u), mine = view.of(me, 'name').filter((f) => f.m === 'Asserted' && f.in === undefined && f.who.includes(this.self.pub));
    if (!keeps(this.store, this.self.pub, u) || mine.some((f) => f.o === this.self.name)) return;
    this.saying(u, [...(view.of(me).some((f) => f.p === 'kind') ? [] : [{ op: 'say', s: me, p: 'kind', o: 'person' } as const]), ...over({ op: 'say', s: me, p: 'name', o: this.self.name }, mine.flatMap((f) => f.dots))], { note: 'Who writes here.' });
  }
  /** Swears to an entity: says its claims again under your own key and that you vouch for it. `side`: the key of the account sworn to; its rivals are not said again, and your name rests on it alone. */
  vouch(u: UniverseId, entity: Id, side?: string): Landed {
    const { view } = this.stand(u), v = inside(view), world = this.standing(u, view), me = visitorId(this.self.pub), about = view.of(entity);
    if (about.length === 0) throw new Refusal('unknown-entry', 'Nothing is said of that here.', 'Say what it is before you swear to it.');
    const oaths = this.oaths(u, view, world, v.words, entity), told = oaths.filter((x) => x.side !== null), now = side ?? told.find((x) => world.facts.some((f) => f.k === x.side))?.side ?? null, oath = oaths.find((x) => x.side === now) ?? (side === undefined ? oaths[0] : undefined);
    if (oaths.length === 0) throw new Refusal('not-to-be-sworn-to', `${cap(v.words.name(entity))} is not something one swears to.`, 'Stand behind a thing, a place, a person or something that happened.');
    if (!oath) throw new Refusal('no-such-side', `Nobody disputes ${v.words.name(entity)} that way here.`, 'Stand behind it as it is.');
    if (oath.need !== null) throw new Refusal('not-ready', `You cannot stand behind ${v.words.name(entity)} now.`, oath.need);
    const sworn = now === null ? undefined : view.fact(now), against = new Set(view.paradoxes.filter((p) => !p.soft && now !== null && p.facts.includes(now)).flatMap((p) => p.facts)), held = new Set(world.facts.map((f) => f.k));
    const ops: Op[] = view.of(me).some((f) => f.p === 'kind') ? [] : [{ op: 'say', s: me, p: 'kind', o: 'person' }, { op: 'say', s: me, p: 'name', o: this.self.name }];
    ops.push({ op: 'say', s: entity, p: 'vouched', o: { ref: me }, ...(sworn ? { because: sworn.dots.slice(0, LIMITS.over) } : {}) });
    for (const f of about) if (f.m === 'Asserted' && f.in === undefined && f.p !== 'vouched' && f.p !== 'worn' && holdsAt(f.t, world.yearOf(f.s)) && (f.k === now || (!against.has(f.k) && held.has(f.k)))) ops.push(again(v, f, { axiom: undefined, because: undefined }));
    return this.saying(u, ops, { note: `Stood behind ${v.words.name(entity)}.`.slice(0, LIMITS.text), cause: 'law' });
  }
  /** A view read by its best reading: your branch and what it was begun from, when they are read together. */
  private standing(u: UniverseId, view: View): World { const c = canon(this.store, view, this.eyes); return worldOf(view, c, { reading: readings(view, c, this.charter(this.branch(u) ?? u).keepers).best }); }
  /** `walking`: it was chosen on a walk, by whoever stood there, and goes when the walk does. At the desk it is written like anything else, and so is a new account wherever it was given. */
  settle(u: UniverseId, paradox: Paradox['id'], how: Settling, arg: SettleArg = {}, o: { readonly walking?: boolean } = {}): Landed {
    const { view } = this.stand(u), p = this.paradox(view, paradox, u), w = inside(view).words, one = view.fact(p.facts[arg.side ?? 0] ?? ''), rival = one !== undefined && ACCOUNTS.has(p.kind);
    // Whoever reads the history is told how it was settled, and not only what there was to settle.
    const note = rival && how === 'choose' ? `Settled: ${w.claim(one)}. What else was said of it stays in the history.` : rival && how === 'retcon' && arg.o !== undefined ? `Told anew: ${w.claim({ ...one, o: arg.o })}.`
      : ((label: string): string => `${SETTLED.test(`${label}: `) ? '' : 'Settled: '}${label}: ${p.says}`)(waysToSettle(view, p).find((x) => x.how === how && (x.side === undefined || arg.side === undefined || x.side === arg.side))?.label ?? 'Settled');
    const foot = o.walking === true && how !== 'retcon', kept = (at: UniverseId | null): Landed => this.land(u, { note: note.slice(0, LIMITS.text), links: [{ rel: 'references', to: foot ? ON_FOOT : AT_DESK }] }, (s, to, m) => say(s, this.self, to, settle(view, p, how, arg, to), m), [], at);
    return foot ? this.tread(u, (to) => kept(to === u ? this.branch(u) : to), () => kept(null)) : kept(this.branch(u));
  }
  fork(u: UniverseId, o: { readonly name: string; readonly why?: string; readonly at?: readonly Hex[]; readonly ops?: readonly Op[] }): UniverseId {
    const { ops = [], ...rest } = o;
    if (o.name.trim() === '') throw new Refusal('needs-words', 'A universe has to have a name.', 'Give it one: what you would call it to somebody who has never been there.');
    return this.whole(() => {
      const made = ops.length === 0 ? fork(this.store, this.self, u, rest).id : this.trying([u], (s) => { const to = fork(s, this.self, u, rest).id; say(s, this.self, to, ops, this.label()); return { u: to }; }).u;
      this.changed(); return made;
    });
  }
  /**
   * Holds a moment at a waystone: keeps `u` as it now stands as a universe of its own, a branch you can come back to, and has the stone open on it from here and
   * on this side from there. `u` in what comes back is where you go on; `held` is the moment. Bringing the two together closes the stone again.
   */
  hold(u: UniverseId, stone: Id, o: { readonly name?: string; readonly place?: Id } = {}): Landed & { readonly held: UniverseId } {
    let held = '';
    const go = (to: UniverseId): Landed => { const { held: h, ...r } = this.holding(to, stone, o); held = h; return r; };
    return { ...this.tread(u, go, () => { this.standsWaiting(u, stone); return go(this.begun(this.store, u)); }), held };
  }
  private standsWaiting(u: UniverseId, stone: Id): void {
    const { view } = this.stand(u), w = inside(view).words;
    if (this.standing(u, view).get(stone, 'form') !== 'waystone') throw new Refusal('not-a-waystone', `${cap(w.name(stone))} cannot hold a moment.`, 'Find a waystone, or fork this universe under a name of its own.');
  }
  private holding(u: UniverseId, stone: Id, o: { readonly name?: string; readonly place?: Id }): Landed & { readonly held: UniverseId } {
    this.standsWaiting(u, stone);
    const { view } = this.stand(u), world = this.standing(u, view), w = inside(view).words;
    const name = this.free(o.name?.trim() || HELD), place = o.place ?? this.home(world, stone), to = (universe: string, more: Readonly<Record<string, Val>> = {}): Val => ({ universe, keeper: this.self.pub, ...(place === undefined ? {} : { place: { ref: place } }), ...more });
    return this.whole(() => {
      const kept = this.putting(u, stone, 'leads-to', to(name), {}, { note: `${STONE}${w.name(stone)}.`.slice(0, LIMITS.text) }), at = kept.commit as Commit;
      const n = at.ops.findIndex((x) => x.op === 'say' && x.p === 'leads-to');
      const held = this.fork(kept.u, { name, why: `A moment held at ${w.name(stone)}, in ${this.charter(kept.u).name}.`.slice(0, LIMITS.text), ops: [{ op: 'say', s: stone, p: 'leads-to', o: to(this.charter(kept.u).name, { u: kept.u }), over: [`${at.id}/${n}`] }] });
      return { ...kept, held };
    });
  }
  /** What a waystone says of two universes that are now to be one: a door from a place to itself. */
  private closed(store: Store, view: View, a: UniverseId, b: UniverseId): readonly Fact[] {
    const mine = new Set([a, b]);
    return view.facts.filter((f) => f.p === 'leads-to' && view.of(f.s, 'form').some((x) => x.o === 'waystone') && mine.has(this.doorOf(store, f.o)?.to ?? ''));
  }
  /** What a universe is called for whoever reads it, and not only for whoever began it: what is written into a history is read by everybody. */
  private lasting(u: UniverseId): string {
    const { name, by: k } = this.charter(u), said = k === this.self.pub ? this.title(u).replace(WALKED, () => `, as ${this.self.name === NAMELESS ? 'somebody' : this.self.name} walked it`) : this.title(u), yours = /^your\s+(?=\S)/i.exec(said)?.[0];
    return k === this.self.pub && yours !== undefined ? `${cap(this.self.name)}’s ${said.slice(yours.length)}` : said || name;
  }
  /** Refuses a universe that is known here by its name alone. */
  private arrived(u: UniverseId): void {
    this.charter(u);
    if (this.store.heads(u).length === 0) throw new Refusal('nothing-here', `Nothing of ${this.title(u)} has reached this device yet, only its name.`, this.peers.length > 0 ? 'It may still be on its way. Give it a moment, and try again.' : 'Ask whoever sent it for the rest.');
  }
  /**
   * What would happen if `from` converged into `into`, or into your branch of it. Changes nothing. What counts as founding depends on who keeps a universe, so a branch
   * not yet begun is begun in a copy and reckoned there. One that has fallen behind catches up in the same breath, and what it gains by that is told too.
   */
  preview(into: UniverseId, from: UniverseId): Preview {
    let s = this.store, to = this.branch(into), other = from;
    this.arrived(from);
    if (to === null || (to !== into && this.nothingNew(into, from) === null && this.nothingNew(to, into) === null)) {
      s = new Store();
      s.ingest(this.store.bundle(uniq([into, from, ...(to === null ? [] : [to])])));
      if (to === null) to = this.begun(s, into); else converge(s, this.self, other = fork(s, this.self, into, { name: this.charter(from).name }).id, from, {});
    }
    const p = { ...preview(s, to, other, visitorId(this.self.pub)), ...(other === from ? {} : { strangers: this.strangers(to, from), way: wayBetween(s, to, from) }) }, before = viewOf(s, to), after = viewOf(s, to, p.heads), gone = this.closed(s, after, to, from);
    if (gone.length === 0) return p;
    const shut = new Set(gone.map((f) => f.k)), open = (x: Paradox): boolean => x.facts.filter((k) => !shut.has(k)).length > 1 || !x.facts.some((k) => shut.has(k));
    return { ...p, gained: p.gained.filter((f) => !shut.has(f.k)), lost: [...p.lost, ...gone.flatMap((f) => (before.fact(f.k) ? [{ fact: f, by: null }] : []))], opened: p.opened.filter(open), held: p.held.filter(open), healed: [...p.healed, ...p.held.filter((x) => !x.held && !open(x))] };
  }
  /** Brings one universe into another. `ratify`: which of the changes it asks for are allowed. Not given: only those that mean nothing to this one, since they speak of what it has no word of. */
  converge(into: UniverseId, from: UniverseId, o: { readonly note?: string; readonly ratify?: readonly Dot[] } = {}): Landed {
    this.arrived(from);
    const nothing = this.nothingNew(into, from);
    if (nothing !== null) throw new Refusal('nothing-new', 'There is nothing to bring in.', nothing);
    return this.land(into, { note: o.note ?? `Brought together with ${this.lasting(from)}.`.slice(0, LIMITS.text) }, (s, to, m) => {
      const at = s.frontier([...s.heads(to), ...s.heads(from), ...(m.also ?? [])]), after = viewOf(s, to, at), gone = uniq(this.closed(s, after, to, from).flatMap((f) => f.dots));
      return converge(s, this.self, to, from, { ...m, ratify: o.ratify ?? quietly(s, to, at), ops: parts(gone, LIMITS.over).map((d): Op => ({ op: 'unsay', over: d })) });
    }, [from]);
  }
  contact(u: UniverseId, other: UniverseId, o: { readonly same?: readonly (readonly [Id, Id])[]; readonly seam?: { readonly name: string } }): Landed {
    return this.build(u, (at) => this.land(at, {}, (s, to, m) => contact(s, this.self, to, other, o, m), [other]));
  }
  carry(from: UniverseId, to: UniverseId, entity: Id): Landed { return this.build(to, (u) => this.land(u, {}, (s, at, m) => carry(s, this.self, from, at, { entity }, m), [from])); }
  clean(u: UniverseId, name: string): UniverseId { return this.whole(() => { const c = clean(this.store, this.self, u, name); this.changed(); return c.id; }); }

  // ── walking ───────────────────────────────────────────────────────────────────────────

  /** `afresh`: a walk from the beginning of a world that somebody else wrote. The first thing kept of it puts one's branch of that back to how it was written. */
  play(u: UniverseId, o: Look & { readonly afresh?: true; readonly place?: Id; readonly as?: Id; readonly cast?: readonly CastMember[]; readonly clock?: number } = {}): Session {
    // Where the cast has somebody in it whom another key drove, as in a walk that is taken up again after the page was closed, only your own part is kept.
    // Whom you listen to can change which account you walk in, and that is written down. How far each thing has come into focus is yours alone, so the run does not read it.
    const heads = this.store.heads(u), view = this.view(u), look = this.world(u, o), even = worldOf(view, canon(this.store, view, EVEN), { reading: look.reading, year: look.year, ...(o.through === undefined ? {} : { through: o.through }) });
    const place = this.compiled(even, view, o.place), me = visitorId(this.self.pub), cast = o.cast ?? [], who = o.as ?? cast.find((m) => m.driver !== 'rule')?.who ?? me, driver = this.opts.driver === null ? undefined : this.opts.driver ?? 'person', by1 = driver === undefined ? {} : { driver };
    if (who !== me && !who.startsWith(WALKER) && !['person', 'creature'].includes(even.text(who, 'kind'))) throw new Refusal('nobody', `Nobody here goes by ${who.slice(0, 60)}.`, 'Walk as yourself, or as somebody who lives in this world.');
    if (driver === 'rule') throw new Refusal('not-driven', 'Whoever goes by rule is moved by the world, and not from outside.', 'Say who decides here: a person, or a model. To let time go by with nobody there, pass it.');
    // Whatever this universe has nothing to say of stays behind.
    const known = (x: Id): boolean => view.of(x).length > 0;
    const stood = cast.map((m): CastMember => ({ ...(m.who === who && m.driver === 'rule' ? { ...(({ driver: _, ...rest }) => rest)(m), ...by1 } : m), ...(m.at === undefined ? {} : { at: ashore(place, m.at) }), ...(m.carries === undefined ? {} : { carries: m.carries.filter(known) }) }));
    const all = stood.some((m) => m.who === who) ? stood : [...stood, { who, ...by1, ...(who === me ? { name: this.self.name } : {}) }];
    const other = all.find((m) => m.driver !== 'rule' && m.who.startsWith(WALKER) && m.who !== visitorId(m.by ?? this.self.pub));
    if (other) throw new Refusal('not-yours', `${other.name ?? 'That walker'} walks with a key of their own, and this is not it.`, 'Walk as yourself, or as somebody who lives in this world.');
    castable(place, even, all);
    const sim = createSim(place, even, { cast: all, clock: o.clock ?? 0 }), seen = look === even ? place : this.compiled(look, view, place.id);
    return new Run(this, u, heads, seen.hash === place.hash ? seen : place, seen.hash === place.hash ? look : even, sim, who, keeps(this.store, this.self.pub, u) && !this.aside(u), (ops, note, play) => this.keeping(u, heads, ops, note, play, o.afresh === true), all.some((m) => m.by !== undefined && m.by !== this.self.pub) ? who : undefined);
  }
  verify(commit: Hex): Verdict {
    const c = this.verifying(commit);
    for (;;) { const r = c.next(); if (r.done) return r.value; }
  }
  /** The same a little at a time: it yields how far it has come, and whoever has a page to draw goes on when there is time, or leaves it. */
  *verifying(commit: Hex): Generator<Progress, Verdict> {
    const c = this.store.commits.get(commit);
    if (!c) throw new Refusal('unknown-commit', `Nobody here holds the commit ${commit.slice(0, 12)}.`, 'Take in the history it belongs to first.');
    return yield* checking(this.store, c, (k) => { const { name, kind } = this.who(k); return kind === 'you' ? name : name === 'someone' ? NAMELESS : name; });
  }
  /**
   * What a kept run made surer, in a line, or null. To use a thing somebody else spoke of is to stand on their word for it, so whoever walks somewhere settles what they walked among without
   * having said a thing about it. Only what they did something with is told of: what they looked at, or the world did by itself while they were there, they have not used.
   */
  attested(u: UniverseId, commit: Hex): string | null {
    const c = this.store.commits.get(commit); if (!c?.play) return null;
    const world = (heads: readonly Hex[]): World => { const v = viewOf(this.store, u, heads), k = canon(this.store, v, this.eyes); return worldOf(v, k, { reading: readings(v, k, this.charter(u).keepers).best }); };
    const was = world(c.parents), now = world([c.id]), { sites, beings } = this.place(u, c.play.place);
    const used = new Set(c.play.did.flatMap(([who, deed, on]) => (on === null || PASSING.has(parseDeed(deed).base) || (c.play?.part !== undefined && who !== c.play.part) ? [] : [on])));
    const up = uniq([...sites, ...beings].map((x) => x.id)).filter((s) => used.has(s) && was.focusOf(s) > 0 && now.focusOf(s) >= was.focusOf(s) + 50);
    if (up.length === 0) return null;
    const names = uniq(up.map((s) => now.text(s, 'name', s))), last = names.map((n) => n.split(' ').pop() ?? n), one = up.length === 1, noun = !one && new Set(last).size === 1 && /^[a-z]+[^s]$/.test(last[0] ?? '') ? `${last[0]}s` : null, count = COUNT[up.length] ?? String(up.length);
    return `${cap(one ? names[0] as string : noun !== null ? `${count} ${noun}` : up.length <= 3 && names.length === up.length ? listed(names) : `${count} things here`)} ${one ? 'is' : 'are'} easier to make out, now that you have used ${one ? 'it' : 'them'}.`;
  }
  private run(commit: Hex): NonNullable<Commit['play']> {
    const c = this.store.commits.get(commit);
    if (!c?.play) throw new Refusal('not-a-run', c ? 'Nobody walked anywhere in that commit.' : `Nobody here holds the commit ${commit.slice(0, 12)}.`, 'Choose one of the runs on the Loom.');
    return c.play;
  }
  transplant(commit: Hex, onto: UniverseId): ReturnType<typeof transplant> { this.charter(onto); return transplant(this.store, this.run(commit), onto); }
  /** Says you replayed somebody's run to the same end: a commit with no ops that cites it. Refused unless verify says `same`. */
  attest(u: UniverseId, commit: Hex): Landed {
    this.run(commit);
    const c = this.store.commits.get(commit) as Commit, r = this.verify(commit);
    if (r.result !== 'same') throw new Refusal('not-the-same', r.why, r.result === 'cannot-check' ? 'Get what is missing, and check it again.' : 'Ask whoever made it how it came about. Nothing was said.');
    if (c.author === this.self.pub) throw new Refusal('your-own', 'That is your own run, and your word for it is in it already.', 'Ask somebody else to replay it.');
    // To vouch for it would be to vouch for what it began from.
    const wrong = r.unproved.find(astray);
    if (wrong !== undefined) throw new Refusal('goes-on-from-another', wrong, 'Look at the walk before it. Nothing was said.');
    const absent = unsigned(this.store, c).map((m) => m.name ?? m.who);
    if (absent.length > 0) throw new Refusal('not-signed', `It says ${absent.slice(0, 3).join(' and ')} walked in it, and ${absent.length === 1 ? 'that key has' : 'those keys have'} signed no part of it.`, 'Wait until they have kept their own part. Nothing was said.');
    const { to } = this.stand(u), had = [...this.past([...this.store.heads(u), ...(to === null ? [] : this.store.heads(to))])].some((id) => { const x = this.store.commits.get(id); return x?.author === this.self.pub && x.ops.length === 0 && (x.links ?? []).some((l) => l.rel === 'references' && l.to === commit); });
    if (had) throw new Refusal('already-said', 'You have said so already.', 'Once is enough: a second time adds nothing.');
    return this.saying(u, [], { note: `Replayed ${commit.slice(0, 12)}, and came to the same ending.`, links: [{ rel: 'references', to: commit }] });
  }
  /**
   * Time passing with nobody here: the residents, stepped by rule. Two keepers who each pass the same ticks from the same heads say identical claims.
   * Nothing is kept until keep(). It goes on from where the last run kept in that place ended, and reads everyone alike, whatever your lens.
   */
  pass(u: UniverseId, ticks: number, place?: Id): { readonly news: readonly SimEvent[]; readonly clock: number; keep(): Landed } {
    if (!Number.isInteger(ticks) || ticks < 1 || ticks > LIMITS.playTicks) throw new Refusal('too-long', `${String(ticks)} ticks cannot be passed at once.`, `Pass 1 to ${LIMITS.playTicks}, and keep it before you pass more.`);
    const heads = this.store.heads(u), view = this.view(u), count = canon(this.store, view, EVEN), world = worldOf(view, count, { reading: readings(view, count, this.charter(u).keepers).best }), at = this.compiled(world, view, place);
    const last = this.store.inOrder(this.store.closure(heads)).reverse().map((id) => this.store.commits.get(id)?.play).find((p) => p?.place === at.id), sim = createSim(at, world, { clock: last ? last.clock + last.ticks : 0 }), news: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) news.push(...sim.step());
    let kept = false;
    return {
      news, clock: sim.state.tick,
      keep: () => {
        if (kept) throw new Refusal('over', 'That time has been kept already.', 'Pass some more from where it left off.');
        const ops = project(sim, view);
        if (ops.length === 0) return { u, commit: null, forked: false };
        const r = this.saying(u, ops, { note: `Time passed in ${at.name}, with nobody there.`.slice(0, LIMITS.text), play: record(sim, u, heads), also: heads, driver: 'rule', cause: 'law' });
        kept = true; return r;
      },
    };
  }

  // ── the council ───────────────────────────────────────────────────────────────────────

  council(u: UniverseId): readonly Role[] { this.charter(u); return ROLES; }
  private role(id: string): Role { const r = ROLES.find((x) => x.id === id); if (!r) throw new Refusal('no-such-role', `Nobody on the council is called ${id.slice(0, 40)}.`, `Ask one of ${ROLES.map((x) => x.id).join(', ')}.`); return r; }
  /** Each seat signs with a key of its own, made from yours: the same on every device that has yours, and no one else's to use. */
  private seat(role: Role): Keys {
    let k = this.agents.get(role.id);
    if (!k) { const text = writeKeys({ ...this.self, name: role.name, priv: sha256(`pluriverse council: ${role.id} ${this.self.priv}`) }); this.agents.set(role.id, k = readKeys(text)); }
    return k;
  }
  private table(u: UniverseId, role: Role): Table {
    const view = this.view(u), world = this.world(u);
    return {
      store: this.store, u, view, world, canon: this.canon(u), director: this.opts.director ?? this.self.pub, keys: this.seat(role),
      // Dry at the highest tide, on open ground that no way goes over, and not so near the edge that part of it would be outside.
      room: (place, x, z, wide) => {
        let p: Place; try { p = this.compiled(world, view, place); } catch (e) { if (e instanceof Refusal) return true; throw e; }
        const { ground: g, dials } = p, r = Math.round(wide * 500) + 700, high = seaAt(g, dials, dials.tidePeriod >> 1).y;
        for (let dx = -r; dx <= r; dx += g.cell) for (let dz = -r; dz <= r; dz += g.cell) { const c = cellAt(g, Math.round(x * 1000) + dx, Math.round(z * 1000) + dz); if (c < 0 || (g.kind[c] ?? 2) !== 0 || (g.base[c] ?? 0) < high + 200) return false; }
        return true;
      },
    };
  }
  private byRule(u: UniverseId, r: Role): readonly Proposal[] { const { rules } = this.kept(this.world(u)); let ps = rules.get(r.id); if (!ps) rules.set(r.id, ps = byRule(r, this.table(u, r))); return ps; }
  /** What a seat would ask, for when it has nothing to say: something that a few words answer. Where it has no such question left, the first of what this world leaves open that is its to ask about. */
  question(u: UniverseId, role: string): Opening | undefined {
    const r = this.role(role), { asks } = this.kept(this.world(u)); let q = asks.get(r.id);
    if (q === undefined) asks.set(r.id, q = questionOf(r, this.table(u, r)));
    return q ?? this.openings(u).find((o) => r.chapters.includes(o.chapter));
  }
  /** Writes down what somebody answers to such a question, as theirs: to an entry that is here, or as a new one of the name they give it. */
  reply(u: UniverseId, o: Opening, said: string, name?: string): Landed {
    const text = said.trim(), { asks } = o;
    if (text === '') throw new Refusal('needs-words', 'There is no answer there yet.', 'Say something.');
    if (!asks) throw new Refusal('not-an-answer', 'A few words do not settle that one.', 'Look at what can be done about it, and choose.');
    if ('p' in asks) {
      // What those who live there call it is told as theirs, where one people is said to live there. The question is kept with the answer, since that says how it was meant.
      const { view } = this.stand(u), homes = asks.p === 'called' ? uniq(view.to(asks.s).filter((f) => f.p === 'lives' && f.m === 'Asserted' && f.in === undefined && view.of(f.s, 'kind').some((k) => k.o === 'people')).map((f) => f.s)) : [], whose = homes.length === 1 && view.of(asks.s, 'kind').some((k) => k.o === 'place') ? { in: homes[0] as Id } : {};
      return this.put(u, asks.s, asks.p, this.value(view, asks.p, text), whose, { note: `${o.says} ${text}`.slice(0, LIMITS.text) });
    }
    if (name === undefined || name.trim() === '') throw new Refusal('needs-words', 'What it is called was left out.', 'Give it a name. It can be given another later.');
    if (asks.s !== undefined) return this.build(u, (at) => this.entry(at, asks.s as Id, asks.kind, name, text));
    return this.add(u, { kind: asks.kind, name, says: text, ...(asks.within === undefined ? {} : { more: [[asks.kind === 'species' || asks.kind === 'people' ? 'lives' : 'within', { ref: asks.within }]] }) });
  }
  /** What a proposal would say, in sentences. */
  asSaid(u: UniverseId, p: Proposal): string[] { return asSaid(this.table(u, this.role(p.role)), p); }
  /** With `ask`, one proposal for an opening, or for the first that is this seat's to answer. Without, whatever the seat notices by rule, which may be nothing. */
  async propose(u: UniverseId, role: string, ask?: (prompt: string) => Promise<string>, opening?: Opening): Promise<Proposal[]> {
    const r = this.role(role), t = this.table(u, r);
    if (!ask) return this.byRule(u, r).filter((p) => opening === undefined || p.opening.about === opening.about);
    const all = opening === undefined ? this.openings(u) : [], o = opening ?? all.find((x) => r.chapters.includes(x.chapter)) ?? all[0];
    if (!o) throw new Refusal('nothing-open', 'This world asks nothing at the moment.', 'Say something in it first, or put a question of your own.');
    return [await byModel(r, t, o, ask)];
  }
  prompt(u: UniverseId, role: string, opening: Opening, most?: number): string { const r = this.role(role); return promptFor(r, this.table(u, r), opening, most); }
  answer(u: UniverseId, role: string, opening: Opening, text: string): Proposal { const r = this.role(role); return readAnswer(r, this.table(u, r), opening, text); }
  /** The place stepped by its residents alone, with and without a proposal. */
  trial(u: UniverseId, p: Proposal, place?: Id): Trial {
    const at = place ?? frontOf(this.world(u));
    if (at === undefined) throw new Refusal('no-place', 'There is nowhere in this world to try it in.', 'Begin a place first.');
    return trial(this.store, u, p.ops, at, TRIAL);
  }
  /** Where a claim is still offered here and no more than that: by the seat it is from, or by you, who put it back after leaving it. */
  private offeredAt(view: View, seat: Pubkey, o: Omit<Offered, 'op'>): readonly Dot[] { return (view.fact(factKey({ ...o, m: 'Hypothetical' }))?.dots ?? []).filter((d) => { const by1 = this.store.commits.get(d.slice(0, 64))?.author; return by1 === seat || by1 === this.self.pub; }); }
  /** Every saying here of these claims as only possible. */
  private supposed(view: View, ops: readonly Offered[]): readonly Dot[] { return uniq(ops.flatMap((o) => view.fact(factKey({ ...o, m: 'Hypothetical' }))?.dots ?? [])); }
  private readonly offers = new WeakMap<View, readonly Standing[]>();
  private readonly laid = new WeakMap<View, { own?: readonly Proposal[]; others?: readonly Proposal[] }>();
  /**
   * What is written in here as only possible and nobody has said is so, by the commit that offered it. The same claims offered twice, or by two, are one offer, and it is your own
   * council's where that is one of the two. What the voices of the worlds here wrote as a perhaps is part of their telling, and what you wrote yourself you know of.
   */
  private offersIn(u: UniverseId): readonly Standing[] {
    const view = this.view(u), had = this.offers.get(view); if (had) return had;
    const seats = new Map(ROLES.map((r) => [this.seat(r).pub, r])), first = new Map<string, Standing>(), by1 = new Map<string, Standing[]>();
    const all = this.store.inOrder(this.store.closure(this.store.heads(u))).flatMap((id): Standing[] => {
      const c = this.store.commits.get(id); if (!c || c.author === this.self.pub || voiceOf(c.author) !== undefined) return [];
      const ops = c.ops.flatMap((o): Offered[] => (o.op === 'say' && o.m === 'Hypothetical' && this.offeredAt(view, c.author, o).length > 0 && !view.fact(factKey({ ...o, m: 'Asserted' })) ? [o] : []));
      return ops.length === 0 ? [] : [{ c, ops, keys: new Set(ops.map((o) => factKey(o))), seat: seats.get(c.author) }];
    });
    for (const x of [...all.filter((x) => x.seat), ...all.filter((x) => !x.seat)]) { const k = uniq(x.keys).join(); if (!first.has(k)) { first.set(k, x); for (const key of x.keys) by1.set(key, [...(by1.get(key) ?? []), x]); } }
    const made = [...first.values()].filter((x) => !(by1.get([...x.keys][0] ?? '') ?? []).some((y) => y.keys.size > x.keys.size && (y.seat || !x.seat) && [...x.keys].every((k) => y.keys.has(k))));
    this.offers.set(view, made); return made;
  }
  private lay(u: UniverseId): { own?: readonly Proposal[]; others?: readonly Proposal[] } { const view = this.view(u); let m = this.laid.get(view); if (!m) this.laid.set(view, m = {}); return m; }
  /**
   * What your own council has written in here as only possible, and nobody has taken up or taken back. A seat is known by its key, which only you have. Its name, whom a commit
   * says it was written for and what it says wrote it are words that anybody can sign.
   */
  waiting(u: UniverseId): readonly Proposal[] { return this.lay(u).own ??= this.offersIn(u).flatMap(({ c, ops, seat }) => (seat ? [stillOffered(seat, this.table(u, seat), c, ops)] : [])); }
  /**
   * What others, or their agents, have written in here as only possible. Your council does not offer it a second time, so it is laid before you: with whose key offered it, and before
   * the seat that would have looked there. At most a dozen, and one of each key before a second of any. `offersOfOthers` counts them all.
   */
  fromOthers(u: UniverseId): readonly Proposal[] {
    const m = this.lay(u); if (m.others) return m.others;
    const nth = new Map<Pubkey, number>(), rows = this.offersIn(u).filter((x) => !x.seat).map((x) => { const n = nth.get(x.c.author) ?? 0; nth.set(x.c.author, n + 1); return { ...x, n }; }).sort((a, b) => a.n - b.n), world = this.world(u);
    return m.others = rows.slice(0, OTHERS).map(({ c, ops }) => {
      const s = ops[0]?.s ?? WORLD, kind = ops.find((o) => o.s === s && o.p === 'kind')?.o ?? world.get(s, 'kind'), touches = [CHAPTER_OF_KIND.get(String(kind)), ...ops.map((o) => PREDICATES.get(o.p)?.chapter)], r = touches.flatMap((t) => ROLES.find((x) => t !== undefined && x.chapters.includes(t)) ?? [])[0] ?? ROLES[0] as Role;
      return { ...stillOffered(r, this.table(u, r), c, ops), director: c.director ?? c.author };
    });
  }
  /** How many offers of others stand here. */
  offersOfOthers(u: UniverseId): number { return this.offersIn(u).filter((x) => !x.seat).length; }
  /** Whether a key is yours, or a seat's of your council, which is as good. What a commit says of whom it speaks for is so only then. Otherwise it is what somebody signed. */
  isMine(pub: Pubkey): boolean { return pub === this.self.pub || ROLES.some((r) => this.seat(r).pub === pub); }
  /** Who offered something, for reading: by the name that key goes by, and whom it says it speaks for. */
  offeredBy(p: Proposal): string {
    const w = this.who(p.by), d = p.director === p.by ? undefined : this.who(p.director), named = (x: Who): string => (x.name === 'someone' ? `somebody whose key is ${x.mark}` : x.kind === 'says so' && !x.name.includes(x.mark) ? `${x.name} (${x.mark})` : x.name);
    return this.isMine(p.by) ? w.name : `${named(w)}${d === undefined ? '' : `, who says it is for ${d.kind === 'you' ? 'you' : named(d)}`}`;
  }
  /**
   * What of a proposal is waiting here, and may be taken up, tried or left; and the seat it is from, where that is one of yours. Another key's words are never written in as if that key
   * had said them: what it offered here itself can be answered, and nothing else.
   */
  private seated(u: UniverseId, p: Proposal): { readonly seat: Keys | null; readonly ops: readonly Offered[] } {
    const seat = this.seat(this.role(p.role)); if (p.by === seat.pub) return { seat, ops: p.ops };
    const view = this.view(u), ops = this.isMine(p.by) ? [] : p.ops.filter((o) => this.offeredAt(view, p.by, o).length > 0);
    if (ops.length === 0 && this.store.commits.get(p.id)?.author === p.by) throw new Refusal('moved-on', 'That is not waiting here any more.', 'Look at what the council says now.');
    if (ops.length === 0) throw new Refusal('not-your-council', 'Another key made that proposal, and it is not waiting here. Its words cannot be written in as if that key had said them.', 'Look at what the council says now, or bring in the universe it was offered in.');
    return { seat: null, ops };
  }
  /** Takes back what was offered here, all of it that is still only possible, whoever else offers the same. The history keeps that it was offered. */
  leave(u: UniverseId, p: Proposal): Landed {
    const { ops } = this.seated(u, p), view = this.view(u), over1 = ops.some((o) => this.offeredAt(view, p.by, o).length > 0) ? this.supposed(view, ops) : [];
    if (over1.length === 0) throw new Refusal('moved-on', 'That is not waiting here any more.', 'Look at what the council says now.');
    return this.say(u, parts(over1, LIMITS.over).map((over2): Op => ({ op: 'unsay', over: over2 })), { note: `Left: ${p.title}`.slice(0, LIMITS.text) });
  }
  /** A branch of yours in which a proposal is so, to be looked at before anything is decided. */
  suppose(u: UniverseId, p: Proposal): UniverseId {
    const { ops } = this.seated(u, p);
    return this.fork(u, { name: `If so: ${p.title.length <= 93 ? p.title : `${p.title.slice(0, 92).replace(/\s+\S*$/, '')}…`}`, why: (p.why || p.title).slice(0, LIMITS.text), ops: ops.map(({ m: _, ...o }): Op => ({ ...o, op: 'say' })) });
  }
  /** Writes proposals in as what they are: said by the seat that made them, under its own key, as only possible. What is there already is not said twice. */
  private offer(u: UniverseId, ps: readonly Proposal[]): Landed { return this.build(u, (at) => this.offering(at, ps)); }
  private offering(u: UniverseId, ps: readonly Proposal[]): Landed {
    const { view } = this.stand(u), fresh = ps.map((p) => ({ p, ops: p.ops.filter((o) => !view.fact(factKey(o))) })).filter((x) => x.ops.length > 0);
    if (fresh.length === 0) return { u, commit: null, forked: false };
    return this.land(u, {}, (s, to, m) => {
      const said = fresh.map(({ p, ops }) => this.byAgent(s, { ...p, ops }, [...s.heads(to), ...(m.also ?? [])]));
      return say(s, this.self, to, [], { ...m, note: `Heard from the council: ${fresh.map((x) => x.p.title).join('; ')}.`.slice(0, LIMITS.text), also: [...(m.also ?? []), ...said.map((c) => c.id)] });
    });
  }
  private byAgent(s: Store, p: Proposal, heads: readonly Hex[]): Commit {
    const c = makeCommit({ parents: s.frontier(heads).slice(0, LIMITS.parents), ops: p.ops.map((o): Op => ({ ...o, m: 'Hypothetical' })), note: p.title, driver: p.driver, director: this.opts.director ?? this.self.pub }, this.seat(this.role(p.role))), refused = s.ingest({ commits: [c] }).refused[0];
    if (refused) throw new Refusal('not-taken', refused.why, refused.next);
    return c;
  }
  /** Takes up a proposal: says each claim again as Asserted, over the agent's Hypothetical and because of it. What a model takes up is written in as only possible, until a person takes it up. */
  adopt(u: UniverseId, p: Proposal): Landed { return this.build(u, (at) => this.adopting(at, p)); }
  private adopting(u: UniverseId, p: Proposal): Landed {
    const role = this.role(p.role), { seat, ops: said1 } = this.seated(u, p), { view } = this.stand(u);
    const offered = said1.every((o) => this.offeredAt(view, p.by, o).length > 0);
    // It is judged again as the world now is. What was judged before it was written in has passed already.
    if (!offered) { const fail = gate(p.ops, this.table(u, role), p.by).reasons.find((r) => !r.ok); if (fail) throw new Refusal('not-through-the-gate', fail.says, fail.next ?? 'Ask for another.'); }
    if (this.opts.driver === 'model') return seat ? this.offer(u, [p]) : { u, commit: null, forked: false };
    return this.land(u, { note: `Taken up: ${p.title}`.slice(0, LIMITS.text), cause: 'love' }, (s, to, m) => {
      const said = offered ? null : this.byAgent(s, p, [...s.heads(to), ...(m.also ?? [])]);
      // It stands in place of the offer wherever that was made: by one key on two devices, or by two agents.
      const ops = said1.map((o, i): Op => { const dots = said ? [`${said.id}/${i}`] : this.supposed(view, [o]), mine = said ? dots : this.offeredAt(view, p.by, o).slice(0, 1), { m: _, ...rest } = o; return { ...rest, over: uniq([...(o.over ?? []), ...mine, ...dots]).slice(0, LIMITS.over), because: uniq([...mine, ...(o.because ?? [])]).slice(0, LIMITS.over) }; });
      return say(s, this.self, to, ops, { ...m, also: [...(m.also ?? []), ...(said ? [said.id] : [])] });
    });
  }

  // ── handing it on ─────────────────────────────────────────────────────────────────────

  /** Lets others be given a universe, or stops. Nothing is offered until you say so. */
  share(u: UniverseId, on: boolean): void { this.charter(u); if (this.offered.has(u) === on) return; if (on) this.offered.add(u); else this.offered.delete(u); this.changed(); }
  shared(): readonly UniverseId[] { return uniq(this.offered).filter((u) => this.store.charters.has(u)); }
  /** What handing these over would carry: every commit in their past, by whom, what was taken back since, and anything that looks like a secret. */
  manifest(us: readonly UniverseId[]): { readonly commits: number; readonly keys: number; readonly universes: readonly string[]; readonly takenBack: readonly string[]; readonly alarms: readonly string[]; /** Files that stay behind, and the sentence that says so: empty when there are none. */ readonly scans: { readonly files: number; readonly bytes: number; readonly says: string } } {
    const b = this.store.bundle(us), grammar = grammarCommit().id, own = b.commits.filter((c) => c.id !== grammar), insides = us.map((u) => inside(this.view(u))), back = new Set<string>(), alarms = new Set<string>();
    const look = (text: string, where: string): void => { for (const f of screenForSensitiveContent(text)) alarms.add(`${f.description}, in ${where}: ${f.redacted}`); };
    const words = (v: Val): string[] => (typeof v === 'string' ? [v] : typeof v === 'object' && v !== null ? Object.values(v).flatMap((x) => words(x as Val)) : []);
    for (const c of b.charters) look([c.name, c.why ?? ''].join('\n'), `the charter of ${c.name}`);
    for (const c of own) {
      look(c.note ?? '', 'a note');
      c.ops.forEach((o, i) => {
        if (o.op !== 'say') { if (o.op === 'hold') look(o.why ?? '', 'a reason given'); return; }
        const dot = `${c.id}/${i}`, v = insides.find((x) => x.stands(dot) !== undefined);
        if (v?.stands(dot) === false && !insides.some((x) => x.stands(dot) === true || x.voices(factKey(o)).some((y) => x.stands(y.dot) === true))) back.add(`${v.words.claim(o)}.`.replace(/([.!?]["”])\.$/, '$1'));
        for (const t of words(o.o)) look(t, `what is said of ${v?.words.name(o.s) ?? o.s}`);
      });
    }
    return { commits: own.length, keys: new Set(own.map((c) => c.author)).size, universes: b.charters.map((c) => c.name).sort(by), takenBack: [...back], alarms: [...alarms], scans: this.leftBehind(us) };
  }
  /** Every scan something in these universes is drawn from. Left out: in those you share, which are the ones you may be asked for. */
  scans(us: readonly UniverseId[] = uniq([...this.shared(), ...[...this.walks.values()].flatMap((t) => t.lending() ?? [])])): readonly Claimed[] { return us.flatMap((u) => scansIn(this.view(u))); }
  private leftBehind(us: readonly UniverseId[]): { readonly files: number; readonly bytes: number; readonly says: string } {
    const all = this.scans(us), files = new Map(all.map((s) => [s.hash, s.bytes]));
    return { files: files.size, bytes: [...files.values()].reduce((a, b) => a + b, 0), says: apart(all) };
  }
  /** Which of the three ways a world changes brought a commit, chance, law or love, and why that one, in a line. */
  cause(id: Hex): string {
    const c = this.store.commits.get(id); if (!c) return 'It has not reached this device.';
    const k = causeOf(this.store, c), names = uniqInOrder((k.whose ?? []).map((x) => this.who(x).name)).filter((n) => n !== 'someone'), because = names.length > 0 && names.length <= 3 ? k.because.replace('somebody else', listed(names)) : k.because;
    // That nobody gave a reason is no chance. The word is for what is said to be its work.
    if (k.cause === 'chance' && !because.startsWith('All of it')) return `No reason was given for it.${k.declared ? ` Whoever wrote it calls it ${k.declared}.` : ''}`;
    return `By ${k.cause}: ${because.slice(0, 1).toLowerCase()}${because.slice(1)}${k.declared ? ` Whoever wrote it calls it ${k.declared}.` : ''}`;
  }
  export(us: readonly UniverseId[], runs?: readonly Hex[]): Bundle { return this.signedNames(this.store.bundle(us, runs)); }
  /** The same, with what those who speak in it call themselves. Each has signed that themselves, so nobody is named by another, and what you call yourself goes only where you have said something. */
  private signedNames(b: Bundle): Bundle {
    const { store, self } = this, keys = uniq([...b.commits.map((c) => c.author), ...b.charters.flatMap((c) => [c.by, ...c.keepers])]), had = store.names.get(self.pub);
    if (keys.includes(self.pub) && self.name !== NAMELESS && self.name !== '' && voiceOf(self.pub) === undefined && had?.name !== self.name.slice(0, LIMITS.id)) store.names.set(self.pub, makeCalled(self, (had?.n ?? -1) + 1));
    const names = keys.flatMap((k) => store.names.get(k) ?? []); return names.length === 0 ? b : { ...b, names };
  }
  /**
   * The same, without what every page has already: the grammar, and the worlds that came with the page as far as this goes on from them. What it leans on is named in it, so whoever takes
   * it in where that is not held is told what is missing. A world that came with the page is given whole, since there is nothing else to give of it.
   */
  exportShort(us: readonly UniverseId[]): Bundle {
    const { store } = this, b = this.signedNames(store.bundle(us)), grammar = grammarCommit().id; if (us.some((u) => store.sealed(u))) return b;
    const all = new Set(b.commits.map((c) => c.id)), from = new Set(b.charters.map((c) => c.id)), still = [...store.charters.values()].filter((c) => store.sealed(c.id) && (from.has(c.id) || store.heads(c.id).every((h) => all.has(h))));
    const held = store.closure([...(store.commits.has(grammar) ? [grammar] : []), ...still.flatMap((c) => store.heads(c.id))]), gone = new Set(still.map((c) => c.id)), out = b.commits.filter((c) => held.has(c.id)).map((c) => c.id);
    return { ...b, charters: b.charters.filter((c) => !gone.has(c.id)), commits: b.commits.filter((c) => !held.has(c.id)), leans: { on: [...store.frontier(out), ...[...gone].filter((u) => from.has(u)).sort(by)], of: still.map((c) => c.name).sort(by) } };
  }
  copyText(us: readonly UniverseId[], runs?: readonly Hex[]): string { return writeBundle(this.export(us, runs)); }
  import(b: Partial<Bundle>, o?: { readonly max?: number }): IngestReport {
    // Whoever takes something in by hand wants it, whatever they thought of it before.
    if (Array.isArray(b?.charters)) for (const c of b.charters) this.store.forgotten.delete(c?.id);
    const calls = this.store.names.size, r = this.store.ingest(b, o), news = r.added.charters + r.added.heads + r.added.commits > 0;
    if (news && r.left === 0) this.whole(() => { this.changed(); this.follow(); }); else if (news || this.store.names.size !== calls) this.changed();
    return r;
  }
  /** Brings the branches where your walks are abreast of what was said elsewhere: on another device of yours, or by somebody who keeps the world with you. Nothing is said where nothing is behind. */
  private follow(): void {
    for (const c of [...this.store.charters.values()]) {
      const home = this.alone(c) ? c.from?.[0]?.u : undefined; if (home === undefined || !this.store.charters.has(home) || !this.stands(c, home) || this.store.heads(c.id).length === 0) continue;
      const now = [...this.store.heads(c.id), ...this.store.heads(home)].join(); if (this.level1.get(c.id) === now) continue;
      if (this.written(c.id) === home) this.abreast(c.id, home);
      this.level(c.id); this.level1.set(c.id, [...this.store.heads(c.id), ...this.store.heads(home)].join());
    }
  }
  /** Where each of those stood when it was last looked at. */
  private readonly level1 = new Map<UniverseId, string>();
  /**
   * Lets go of a universe, and of every branch of it that you do not keep. Only this device forgets: nobody on a channel can give it back, and whoever has it can still be asked for a copy.
   * `here`: where somebody stands, which is not taken from under them. Returns all that went. store.forgotten names what was let go of, and a page that remembers it hands it back as `forgotten`.
   */
  forget(u: UniverseId, here?: UniverseId): readonly UniverseId[] {
    const { store } = this, name = this.title(u), of = new Map<UniverseId, UniverseId[]>(), go = new Set([u]);
    if (store.sealed(u)) throw new Refusal('sealed', `${name} came with the page, and would come back with it.`, 'Leave it be. It asks nothing of you.');
    for (const c of store.charters.values()) for (const f of c.from ?? []) { const l = of.get(f.u); if (l) l.push(c.id); else of.set(f.u, [c.id]); }
    for (const x of go) for (const c of of.get(x) ?? []) if (!store.took(c, this.self.pub)) go.add(c);
    if (here !== undefined && go.has(here)) throw new Refusal('standing-there', `You are in ${this.title(here)} yourself.`, 'Walk in another universe first, and let go of it from there.');
    const [needed] = store.forget([...go]);
    if (needed !== undefined) throw new Refusal('rested-on', `Something else here rests on ${this.title(needed)}, and would not read the same without it.`, 'Let go of what came of it first, or keep both.');
    for (const x of go) this.offered.delete(x);
    this.called = null; this.changed();
    return [...go].sort(by);
  }
  /** A universe out of pasted text: a copied one, or a published graph with one in it. */
  takeIn(text: string): IngestReport & { /** The worlds it leans on, where those are not here, or not in the printing it was written against. */ readonly lacks?: readonly string[] } {
    let b: Bundle | null = null;
    try { b = readBundle(text); } catch (e) {
      b = e instanceof Refusal && e.reason === 'no-bundle' ? bundleIn(text) : null;
      if (!b) throw e;
    }
    const { leans } = b, grammar = grammarCommit(), { store } = this;
    if (leans?.on.includes(grammar.id) && !store.commits.has(grammar.id)) this.import({ commits: [grammar] });
    const r = this.import(b);
    return leans?.on.some((x) => !store.commits.has(x) && !store.charters.has(x)) ? { ...r, lacks: leans.of } : r;
  }
  /** Joins a channel. Announces every later change to what is shared. */
  company(channel: Channel): Peer {
    const name = (): string => this.self.name, peer: Peer = new Peer(this.store, channel, { share: () => { const u = this.walks.get(channel)?.lending(); return u == null ? this.shared() : [...this.shared(), u]; }, me: { pub: this.self.pub, priv: this.self.priv, get name() { return name(); } }, onChange: () => { this.changed(peer); this.whole(() => { this.follow(); }); } });
    this.peers.push(peer);
    return peer;
  }
  /**
   * Joins a channel to walk with whoever else is on it: see together.ts. Which universe they are in, and what somebody lacks of it, comes and goes by company(), so
   * join that to the same channel.
   */
  together(channel: Channel): Together {
    const { store } = this, begin = (t: Ground & Partial<Pick<Terms, 'clock' | 'cast'>>, who?: Id): ReturnType<typeof stage>['sim'] => stage(store, { clock: 0, cast: [], ...t }, who).sim;
    let last: { readonly key: string; readonly place: Place } | null = null;
    const t: Together = new Together(channel, {
      me: () => this.self, driver: this.opts.driver === null ? undefined : this.opts.driver ?? 'person', shares: (u) => this.offered.has(u), lacks: (at) => lacking(store, at), ashore,
      place: (at) => { const key = canonical(at); return (last?.key === key ? last : last = { key, place: begin(at).place }).place; },
      begin: (t, who) => {
        const sim = begin(t, who);
        return new Run(this, t.u, t.heads, sim.place, sim.world, sim, who, keeps(store, this.self.pub, t.u) && !this.aside(t.u), (ops, note, play) => this.keeping(t.u, t.heads, ops, note, play, false), who);
      },
    });
    this.walks.set(channel, t);
    return t;
  }
  publishArgs(u: UniverseId): Record<string, unknown> { return publishArgs(this.store, u, this.self.pub); }
}
const HELD = 'The morning you waited';
/** More universes than this are not all read before any of them can be listed. */
const CROWD = 60;
/** What the engine writes over its own bookkeeping in the branch where walks are kept. Such a commit is known again by it, so these are not to be reworded. */
const RESTORED = 'From the beginning: as it was written.', TRIED = 'Only to try it: as it was written.', PUT_BACK = 'As it was before it was tried.', KEPT = 'Tried, and kept after all.', PASSED = 'What has been gone past since is not said again.';
const SINCE = ['What has been written in ', ' since.'] as const, STONE = 'Held a moment at ';
/**
 * Signs the engine puts on commits of its own making, as citations of something nobody can have said. A name can come to any words, and a note is made of names, so what a commit is must not
 * be read from its note. `ON_FOOT`, `AT_DESK`: where a choice between accounts was made. `ABREAST`: a branch was brought abreast of the world it is walked beside.
 */
const ON_FOOT = sha256('pluriverse: chosen on a walk'), AT_DESK = sha256('pluriverse: chosen at the desk'), ABREAST = sha256('pluriverse: brought abreast');
const signedWith = (c: Commit, sign: Hex): boolean => c.links?.some((l) => l.rel === 'references' && l.to === sign) === true;
const citedBy = (c: Commit): readonly Hex[] => (c.links ?? []).flatMap((l) => (l.rel === 'references' ? [l.to] : []));
/** How a settling is told in the history: see settle. Those that gave a new account are not here, since that is somebody's own words. */
const SETTLED = /^(?:Settled|Told anew|Let it stand|Say again|Give a new answer|Give a new account|Keep it|Let it go|There were always two|Each is true somewhere|Take it back|Keep|Give up|Another year for): /, CHOSEN = /^(Settled|Let it stand|Say again|Keep it|Let it go|There were always two|Each is true somewhere|Take it back|Keep|Give up|Another year for): /;
const chosen = new WeakMap<Commit, boolean>();
/** Whether a commit from before settlings were signed is one: it is told as one, nothing it speaks of goes by those words itself, and it names what was in dispute where it was made. */
const chosenOnce = (store: Store, at: UniverseId, c: Commit): boolean => {
  const told = CHOSEN.exec(c.note ?? '')?.[1]; if (told === undefined) return false;
  let had = chosen.get(c);
  if (had === undefined) {
    const view = viewOf(store, at, c.parents), { words } = inside(view), dots = new Set(c.ops.flatMap((o) => ('over' in o ? o.over ?? [] : o.op === 'hold' ? o.dots : [])));
    const names = c.ops.flatMap((o) => (o.op === 'say' ? [words.name(o.s), ...(o.p === 'name' && typeof o.o === 'string' ? [o.o] : [])] : [])), taken = view.facts.filter((f) => f.dots.some((d) => dots.has(d))), keys = new Set(taken.map((f) => f.k));
    had = ![...names, ...taken.map((f) => words.name(f.s))].some((n) => bare(n) === bare(told)) && view.paradoxes.some((p) => p.facts.some((k) => keys.has(k)));
    chosen.set(c, had);
  }
  return had;
};
const UNDONE = 'Undone: ', undoing = (last: Commit): string => `${UNDONE}${last.note ?? 'the last thing said'}`.slice(0, LIMITS.text);
/** What a commit said the opposite of, oldest first: nothing where it is no Undo. One from before they cited it is told by its words, and by what it took back. */
const undoneBy = (store: Store, c: Commit): readonly Commit[] => {
  const cited = (c.links ?? []).flatMap((l) => (l.rel === 'redefines' ? store.commits.get(l.to) ?? [] : [])); if (cited.length > 0) return cited;
  if (c.note?.startsWith(UNDONE) !== true) return [];
  const last = store.inOrder(store.closure(c.parents)).reverse().find((id) => { const x = store.commits.get(id); return x !== undefined && x.author === c.author && undoing(x) === c.note; }); if (last === undefined) return [];
  return store.inOrder(new Set([last, ...c.ops.flatMap((o) => (o.op === 'unsay' ? o.over.map((d) => d.slice(0, 64)) : []))])).flatMap((id) => store.commits.get(id) ?? []);
};
/** What would have to be said, in a universe that stands at these heads, to say the opposite of some of its commits. Nothing where it has not heard them. */
const opposite = (store: Store, u: UniverseId, heads: readonly Hex[], commits: readonly Commit[]): Op[] => {
  const [first] = commits, all1 = store.closure(heads); if (!first || !commits.every((c) => all1.has(c.id))) return [];
  const before = viewOf(store, u, first.parents), now = viewOf(store, u, heads), v = inside(now), keyOf = (o: Say): string => factKey({ ...o, s: v.find(o.s) }), all = commits.flatMap((c) => c.ops.flatMap((o, i) => (o.op === 'say' ? [{ k: keyOf(o), dot: `${c.id}/${i}`, o }] : [])));
  const taken = new Set(commits.flatMap((c) => c.ops.flatMap((o) => (o.op === 'say' || o.op === 'unsay' ? o.over ?? [] : [])))), own = new Set<Dot>(all.map((x) => x.dot)), keys = new Set(all.map((x) => x.k)), done = new Set(commits.map((c) => c.id));
  // Said again by an Undo of what came after, or by putting back what a walk had done to it, it is still what these said.
  if (keys.size > 0) for (const id of store.inOrder([...all1].filter((x) => !done.has(x) && store.before(first.id, x)))) {
    const c = store.commits.get(id) as Commit; if (!c.ops.some((o) => o.op === 'say' && keys.has(keyOf(o)))) continue;
    const [from] = undoneBy(store, c), was = from ? viewOf(store, u, from.parents) : undefined; if (!was && !books(store, c, c.author)) continue;
    c.ops.forEach((o, i) => {
      const k = o.op === 'say' ? keyOf(o) : ''; if (o.op !== 'say' || !keys.has(k)) return;
      const of = was ? was.fact(k)?.dots ?? [] : (o.over ?? []).filter((d) => { const x = store.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))]; return x?.op === 'say' && keyOf(x) === k; });
      if (of.length > 0 && (of.every((d) => own.has(d)) || (before.fact(k) && of.some((d) => own.has(d))))) own.add(`${id}/${i}`);
    });
  }
  // What stood before and has only their word for it now is said again in place of theirs.
  const again1 = before.facts.flatMap((f) => { const n = now.fact(f.k); return n ? n.dots.every((d) => own.has(d)) ? [{ f, over: n.dots.slice(0, LIMITS.over) }] : [] : f.dots.some((d) => taken.has(d)) ? [{ f, over: [] }] : []; }), spent = new Set(again1.flatMap((x) => x.over));
  const dots = [...own].filter((d) => v.stands(d) === true && !spent.has(d)), founding = all.some(({ o }) => o.axiom === true);
  return [...again1.map(({ f, over }): Op => again(inside(before), f, { over })), ...parts(dots, LIMITS.over).map((d): Op => ({ op: 'unsay', over: d, ...(founding ? { ratify: u } : {}) }))];
};
const refsOf = (v: Val): readonly Id[] => (isRef(v) ? [v.ref] : Array.isArray(v) ? (v as readonly Val[]).flatMap(refsOf) : typeof v === 'object' && v !== null ? Object.values(v as Readonly<Record<string, Val>>).flatMap(refsOf) : []);
const onesOf = (v: View): ReadonlySet<string> => new Set(v.laws.flatMap((l) => (l.k === 'one' ? [l.p] : [])));
/** Whether a commit brought a branch abreast of its world. From before that was signed, one is known by its words, which name a world that is here. */
const since1 = (store: Store, c: Commit): boolean => signedWith(c, ABREAST) || (c.note?.startsWith(SINCE[0]) === true && c.note.endsWith(SINCE[1]) && ((name: string) => [...store.charters.values()].some((x) => x.name === name))(c.note.slice(SINCE[0].length, -SINCE[1].length)));
/** Whether a commit only says again, or no longer, what is said elsewhere: nobody's word, and no walk's. */
const books = (store: Store, c: Commit | undefined, me: Pubkey): boolean => c?.author === me && c.play === undefined && c.note !== undefined && (c.note === RESTORED || c.note === TRIED || c.note === PASSED || since1(store, c));
/**
 * Whether a commit in `at` says what came of your being there, and not what somebody wrote: a run you had a part in, a moment held, a choice made there between accounts, or the bookkeeping of
 * these. What somebody else has done or chosen is part of what they gave you.
 */
const leavesNothing = (store: Store, at: UniverseId, c: Commit | undefined, me: Pubkey): boolean => {
  if (c === undefined || (c.author !== me && c.play?.cast.some((m) => m.by === me) !== true)) return false;
  if (c.play !== undefined || books(store, c, me) || c.note === PUT_BACK || signedWith(c, ON_FOOT)) return true;
  if (c.ops.length === 0 || signedWith(c, AT_DESK)) return false;
  if (c.ops.some((o) => o.op === 'say' && o.p === 'leads-to' && fieldsOf(o.o)['keeper'] === c.author && (c.note?.startsWith(STONE) === true || typeof fieldsOf(o.o)['u'] === 'string')) && !c.ops.some((o) => o.op === 'say' && o.p === 'kind')) return true;
  return c.ops.some((o) => o.op === 'hold') || chosenOnce(store, at, c);
};
/** What somebody wrote while a walk, not knowing of it, took away what it was written over: said again, now that both are known, so that nobody has to be asked which of the two is so. */
const upheld = (view: View, was: View, at: UniverseId): Op[] => {
  const v = inside(view), known = new Set(was.paradoxes.map((p) => p.id)), keys = uniq(view.paradoxes.flatMap((p) => (p.kind === 'ghost' && !known.has(p.id) ? p.facts : []))), out: Op[] = [];
  for (const k of keys) { const f = view.fact(k); if (f && was.fact(k)) out.push({ ...again(v, f, { over: f.dots.slice(0, LIMITS.over) }), ...foundingBy([f], at) }); }
  return out;
};
/** What was brought into a branch from another universe on purpose: whatever that says, your own walks there too, has been built in here. */
const broughtIn = (store: Store, ids: Iterable<Hex>, me: Pubkey): ReadonlySet<Hex> => {
  const out = new Set<Hex>();
  for (const id of ids) {
    const c = store.commits.get(id), from = c?.author === me ? (c.links ?? []).flatMap((l) => (l.rel === 'merges' && store.charters.has(l.to) ? [l.to] : [])) : []; if (!c || from.length === 0) continue;
    const theirs = store.closure(from.flatMap((u) => store.heads(u))), had = store.closure([...c.parents.filter((p) => !theirs.has(p)), ...from.flatMap((u) => (store.charters.get(u)?.from ?? []).flatMap((f) => f.heads.filter((h) => store.commits.has(h))))]);
    for (const x of store.closure(c.parents.filter((p) => theirs.has(p)))) if (!had.has(x)) out.add(x);
  }
  return out;
};
/**
 * A universe as it would read if nobody had walked in it since `base`: the same history, in which what came of walks says nothing. Whatever somebody wrote over what a walk had made, they wrote
 * over what that had taken the place of, and whatever they undid is undone as it would be there. `trial`: only walks that began after this commit are left out. `left`: the commits left out.
 * `hand`: the ones since `base` that stay. `theirs`: whether a saying is a walk's, or only says one of a walk's again. `in`: the history so read.
 */
function unwalked(store: Store, at: UniverseId, view: View, base: readonly Hex[], me: Pubkey, trial?: Hex): { readonly view: View; readonly left: ReadonlySet<Hex>; readonly hand: ReadonlySet<Hex>; readonly theirs: (d: Dot) => boolean; readonly in: Store } {
  const old = store.closure(base), left = new Set<Hex>(), hand = new Set<Hex>(), back = new Set<Dot>(), copy = new Store(), v = inside(view), one = onesOf(view), instead = new Map<Dot, readonly Dot[]>(), hits: { readonly dot: Dot; readonly o: Say; readonly k: string; readonly by: Hex }[] = [];
  const opOf = (d: Dot): Op | undefined => copy.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))], real = (ds: readonly Dot[]): Dot[] => uniq(ds.flatMap((d) => instead.get(d) ?? [d])), keyOf = (o: Say): string => factKey({ ...o, s: v.find(o.s) });
  for (const [u, c] of store.charters) copy.charters.set(u, c);
  for (const [id, c] of store.commits) copy.commits.set(id, c);
  const since = store.inOrder([...store.closure(view.heads)].filter((x) => !old.has(x))), given = broughtIn(store, since, me);
  // Whatever walks have had to do with, so that an Undo that has nothing to do with it need not be reckoned again. A walk that made two things one, or let accounts stand, can bear on any.
  const trodden = new Set<Id>(); let any = false;
  const about = (c: Commit): readonly Id[] => c.ops.flatMap((o) => [...(o.op === 'say' ? [o.s, ...refsOf(o.o)] : []), ...('over' in o ? (o.over ?? []).flatMap((d) => { const x = store.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))]; return x?.op === 'say' ? [x.s, ...refsOf(x.o)] : []; }) : [])]).map((s) => v.find(s));
  const tread = (c: Commit): void => { for (const s of about(c)) trodden.add(s); any ||= c.ops.some((o) => o.op === 'same' || o.op === 'hold' || o.op === 'law'); };
  for (const id of since) {
    const c = store.commits.get(id) as Commit, past = store.past(id);
    if ((trial === undefined || past.has(trial)) && !given.has(id) && leavesNothing(store, at, c, me)) {
      tread(c);
      // What was written in the world itself goes before what was built beside it, and that much of bringing the two abreast is not bookkeeping.
      left.add(id); copy.commits.set(id, { ...c, ops: since1(store, c) ? c.ops.map((o): Op => ({ op: 'unsay', over: 'over' in o ? (o.over ?? []).filter((d) => !left.has(d.slice(0, 64))) : [], ...('ratify' in o && o.ratify !== undefined ? { ratify: o.ratify } : {}) })) : [] });
      c.ops.forEach((o, i) => {
        const ds = 'over' in o ? real(o.over ?? []) : [], k = o.op === 'say' ? keyOf(o) : '';
        instead.set(`${id}/${i}`, uniq([...ds, ...(o.op === 'say' ? hits.filter((h) => h.k === k && past.has(h.by)).map((h) => h.dot) : [])]));
        for (const d of ds) { const x = opOf(d); if (x?.op === 'say') hits.push({ dot: d, o: x, k: keyOf(x), by: id }); }
      });
      continue;
    }
    hand.add(id); if (left.size === 0) continue;
    const seen = hits.filter((h) => past.has(h.by)), undone = undoneBy(store, c); if (undone.length + c.ops.length === 0) continue;
    if (undone.length > 0) {
      if (!any && ![c, ...undone].some((x) => about(x).some((s) => trodden.has(s)))) continue;
      // What an Undo took back and said again was reckoned where a walk had been. Here it is reckoned where none has.
      const want = opposite(copy, at, c.parents, undone.flatMap((x) => copy.commits.get(x.id) ?? [])), nothing: Op = { op: 'unsay', over: [] };
      const ops = c.ops.map((o, i): Op => {
        if (o.op !== 'say') return o.op === 'unsay' ? nothing : o;
        const k = keyOf(o), n = want.findIndex((x) => x.op === 'say' && keyOf(x) === k); if (n !== -1) { want.splice(n, 1); return o; }
        if (o.s === visitorId(c.author) && o.p === 'name' && (o.over ?? []).length > 0) return { ...o, over: real(o.over ?? []) };
        back.add(`${id}/${i}`); instead.set(`${id}/${i}`, []); return nothing;
      });
      want.forEach((o, i) => { if (o.op === 'say') hits.push({ dot: `${id}/${ops.length + i}`, o, k: keyOf(o), by: id }); });
      tread(c); copy.commits.set(id, { ...c, ops: [...ops, ...want] }); for (const x of undone) tread(x); continue;
    }
    const out = new Set(c.ops.flatMap((o) => (o.op === 'unsay' ? real(o.over).flatMap((d) => { const x = opOf(d); return x?.op === 'say' && x.p === 'kind' ? [v.find(x.s)] : []; }) : [])));
    for (const o of c.ops) if (o.op === 'say') out.delete(v.find(o.s));
    // What a walk had replaced or taken away was out of sight for whoever wrote this. They answered it all the same: with another answer, by saying where it is, or by taking the whole thing out.
    const more = (o: Say): Dot[] => seen.filter((h) => (v.find(h.o.s) === v.find(o.s) && h.o.p === o.p && one.has(o.p) && h.o.in === o.in && (h.o.m ?? 'Asserted') === (o.m ?? 'Asserted') && overlap(h.o.t, o.t)) || (o.p === 'at' && h.o.p === 'carrying' && refsOf(h.o.o).includes(o.s))).map((h) => h.dot);
    const ops = c.ops.map((o): Op => {
      if (o.op === 'say') { const { over: a, because: b, ...rest } = o, over1 = uniq([...real(a ?? []), ...more(o)]), why = b === undefined ? [] : real(b); return { ...rest, ...(over1.length > 0 ? { over: over1 } : {}), ...(why.length > 0 ? { because: why } : {}) }; }
      if (o.op === 'unsay') return { ...o, over: uniq([...real(o.over), ...(out.size > 0 ? seen.filter((h) => out.has(v.find(h.o.s))).map((h) => h.dot) : [])]) };
      if (o.op === 'hold') return { ...o, dots: real(o.dots) };
      return 'over' in o && o.over ? { ...o, over: real(o.over) } : o;
    });
    if (canonical(ops) !== canonical(c.ops)) { tread(c); copy.commits.set(id, { ...c, ops }); }
  }
  return { view: left.size === 0 ? view : hand.size === 0 ? viewOf(store, at, base) : viewOf(copy, at, view.heads), left, hand, theirs: (d) => left.has(d.slice(0, 64)) || back.has(d), in: copy };
}
/** Deeds that leave nothing behind them. To turn to what is told two ways is not to have settled it, and what is chosen then has a commit of its own. */
const PASSING: ReadonlySet<string> = new Set(['look', 'talk', 'settle', 'converge']);
const ENTRY: Expects = [{ id: 'kind', label: 'What sort of thing is it?', required: true, options: uniq([...CHAPTER_OF_KIND.keys()]).map((k) => ({ value: k, label: k })) }, { id: 'name', label: 'What is it called?', required: true }, { id: 'says', label: 'What would you tell a newcomer about it?', required: false }];
/** What may be said of a kind of thing in a line. Names given, trails and doors come of doing something, and not of saying it. */
const askable = (kind: string): readonly { readonly p: string; readonly label: string }[] => CHAPTERS.flatMap((c) => c.predicates).filter((p) => (p.of.includes(kind) || (p.of.includes('*') && kind !== WORLD)) && !['vouched', 'worn', 'leads-to', 'carrying'].includes(p.p) && (p.type !== 'json' || p.plain !== undefined));
/** Overturning a founding claim takes the word of those who keep the universe it is done in. */
const foundingBy = (old: readonly Fact[], to: UniverseId, dots?: readonly Dot[]): { readonly ratify?: UniverseId } => (old.some((f) => f.axiom && (dots === undefined || f.dots.some((d) => dots.includes(d)))) ? { ratify: to } : {});
/** A claim over some sayings, in as many ops as it takes to name them all. */
const over = (now: Say, dots: readonly Dot[], more: { readonly ratify?: UniverseId } = {}): Op[] => (dots.length === 0 ? [now] : parts(uniq(dots), LIMITS.over).map((d) => ({ ...now, over: d, ...more })));
/** The sayings that some ops take the place of. */
const replaced = (ops: readonly Op[]): ReadonlySet<Dot> => new Set(ops.flatMap((o) => (o.op === 'say' || o.op === 'unsay' ? o.over ?? [] : [])));
/** The nearest ground there that can be stood on, for somebody who comes from a place where theirs could be. */
function ashore(place: Place, at: readonly [number, number, number]): readonly [number, number, number] {
  const g = place.ground, firm = (): boolean => true, fits = (x: number, z: number): boolean => open(g, x, z, g.sea, firm);
  if (fits(at[0], at[2])) return at;
  const c = nearest(g, at[0], at[2], (k) => fits(...middle(g, k)));
  if (c === -1) return place.start;
  const [x, z] = middle(g, c);
  return [x, g.y[c] ?? 0, z];
}

/** One run through one place. Headless: the page draws it, an agent drives it, a test replays it. */
export interface Session {
  readonly u: UniverseId; readonly heads: readonly Hex[]; readonly place: Place; readonly world: World; readonly sim: Sim;
  /** The being you drive. */
  readonly who: Id;
  /** Queues an intent for the next tick. Of several for one being, the last counts. */
  act(intent: Intent, who?: Id): void;
  tick(n?: number): SimEvent[];
  /** Ticks until `who` is still with nothing queued, or max ticks have gone. For whoever decides in turns and not in frames. */
  settleDown(max?: number, who?: Id): SimEvent[];
  perceive(who?: Id): Percept;
  /** Whether anything happened that would be worth keeping: in a universe you keep, anything at all; in one you do not, only what whoever you drive has done. */
  readonly changed: boolean;
  /** Whether it holds nearly all that one commit can. Keep it and go on from there: soon after this, tick() refuses. */
  readonly full: boolean;
  /**
   * Turns the run into a signed, checkable commit on your universe and ends this session. commit is null, and u unchanged, when nothing changed. Past
   * LIMITS.logEntries or playTicks it must be kept in parts: the page keeps before that.
   */
  finish(note?: string): Landed;
  /** What the next session needs to go on from here without a jump: the clock, and everyone where they now stand with what they carry and have done. */
  onward(): { readonly place: Id; readonly as: Id; readonly clock: number; readonly cast: readonly CastMember[] };
}
class Run implements Session {
  private readonly queue = new Map<Id, Intent>();
  private readonly did: string[] = [];
  private over = false;
  private size = 0; private measured = 0;
  private known = { key: '', yes: false };
  constructor(private readonly plv: Pluriverse, readonly u: UniverseId, readonly heads: readonly Hex[], readonly place: Place, readonly world: World, readonly sim: Sim, readonly who: Id, private readonly own: boolean, private readonly land: (ops: readonly Op[], note: string | undefined, play: ReturnType<typeof record>) => Landed, /** Where others walk too: whose doings are kept here. */ private readonly part?: Id) {}
  private ours(who: Id): boolean { return this.part === undefined || who === this.part; }

  private live(): void { if (this.over) throw new Refusal('over', 'This run has been kept, and is over.', 'Begin another from where it left off.'); }
  private body(who: Id): SimBeing {
    const b = this.sim.state.beings.find((x) => x.id === who);
    if (!b) throw new Refusal('nobody', `Nobody here goes by ${who.slice(0, 60)}.`, `Those here are ${listed(this.sim.state.beings.slice(0, 12).map((x) => x.id))}.`);
    return b;
  }
  act(intent: Intent, who: Id = this.who): void {
    this.live(); this.body(who);
    if ((this.sim.cast.find((m) => m.who === who) ?? { driver: 'rule' }).driver === 'rule') throw new Refusal('not-driven', `${cap(this.sim.world.text(who, 'name', who))} is not driven from outside in this run.`, 'Begin a run in which it is, or act as whoever you do drive.');
    this.queue.set(who, intent);
  }
  tick(n = 1): SimEvent[] {
    this.live();
    const out: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
      if (this.sim.state.tick - this.sim.clock >= LIMITS.playTicks || this.sim.log.length + this.queue.size > LIMITS.logEntries || this.weight() > LOG_BYTES) throw new Refusal('too-long', 'This run is as long as one can be.', 'Keep it, and go on from where you stand.');
      const now = [...this.queue].sort((a, b) => by(a[0], b[0]));
      this.queue.clear();
      for (const e of this.sim.step(now)) {
        out.push(e);
        if (e.kind === 'did' && e.deed !== undefined && !PASSING.has(e.deed) && this.ours(e.who) && this.sim.cast.some((m) => m.who === e.who && m.driver !== 'rule')) { const x = (e.what ?? e.text ?? '').replace(/^(?:Done: |You )/, '').replace(/\.(?: .*)?$/, ''); if (x !== '') this.did.push(x.slice(0, 1).toLowerCase() + x.slice(1)); }
      }
    }
    return out;
  }
  /** Letters in the log so far, more or less. A deed is written twice: as what was wanted, and as what was done. */
  private weight(): number { const { log } = this.sim; for (; this.measured < log.length; this.measured++) this.size += (JSON.stringify(log[this.measured]).length + 1) * (log[this.measured]?.[2].do === 'deed' ? 2 : 1); return this.size; }
  get full(): boolean { return this.sim.state.tick - this.sim.clock >= LIMITS.playTicks * 0.9 || this.sim.log.length >= LIMITS.logEntries * 0.9 || this.weight() >= LOG_BYTES * 0.9; }
  settleDown(max = 1200, who: Id = this.who): SimEvent[] {
    const out: SimEvent[] = [], still = (): boolean => { const b = this.body(who); return !this.queue.has(who) && b.act === 'still' && b.busy === 0 && b.path.length === 0 && b.push === null; };
    for (let i = 0; i < max && !still(); i++) out.push(...this.tick());
    return out;
  }
  perceive(who: Id = this.who): Percept {
    this.body(who);
    const { sim } = this, p = sim.perceive(who), back = wayBack(p, sim.world, sim.state.did[who] ?? [], (s, q) => sim.state.facts[s]?.[q] ?? sim.world.all(s, q), () => this.held(who));
    return back ? { ...p, quests: [back.quest, ...p.quests], next: back.next } : p;
  }
  /** The moments that were held at the stones of this place, and are still here to go back to. */
  private held(who: Id): Held[] {
    return this.place.sites.filter((s) => s.form === 'waystone' && !s.side?.out).flatMap((s): Held[] => { const to = this.plv.door(this.u, s.id)?.to; return to && this.plv.store.charters.has(to) ? [{ stone: s.id, at: s.at, world: this.plv.world(to), did: this.plv.doneBy(to, who) }] : []; });
  }
  private ops(): Op[] { return project(this.sim, viewOf(this.plv.store, this.u, this.heads), this.part); }
  /**
   * In a universe you keep, anything at all: a lamp somebody else trimmed, a trail beginning to show. In one you do not, only what whoever you drive has done,
   * since keeping it begins a branch, and to stand and watch is not to touch. Asked at every step of a walk, so it is worked out again only when somebody has
   * done something, or a trail has begun to show.
   */
  get changed(): boolean {
    if (this.over) return false;
    const { entries, feet } = ledgerOf(this.sim);
    let trod = 0;
    if (this.own) for (const n of feet.values()) if (n >= 3) { trod = 1; break; }
    const key = `${entries.length} ${trod}`;
    if (this.known.key !== key) {
      const engine = new Set(OWN.map((d) => d.id)), deeds = new Set(this.sim.deeds.map((d) => d.id)), written = (e: (typeof entries)[number]): boolean => { const { base } = parseDeed(e.deed); return deeds.has(base) && !engine.has(base); };
      this.known = { key, yes: entries.some((e) => e.driven && this.ours(e.who) && written(e)) || ((this.own || entries.some((e) => e.driven && this.ours(e.who) && e.sets.length > 0)) && this.ops().length > 0) };
    }
    return this.known.yes;
  }
  finish(note?: string): Landed {
    this.live();
    if (!this.changed) { this.over = true; return { u: this.u, commit: null, forked: false }; }
    const r = this.land(this.ops(), note ?? this.told(), record(this.sim, this.u, this.heads, this.part));
    this.over = true;
    return r;
  }
  /** What was done, for whoever reads the history, in the words it was told in as it happened. */
  private told(): string {
    const did = uniqInOrder(this.did);
    return `Walked in ${this.place.name}${did.length === 0 ? '' : `: ${did.slice(0, 6).join(', ')}${did.length > 6 ? ' and more' : ''}`}.`.slice(0, LIMITS.text);
  }
  onward(): { readonly place: Id; readonly as: Id; readonly clock: number; readonly cast: readonly CastMember[] } {
    const { state } = this.sim, cast = state.beings.flatMap((b): CastMember | CastMember[] => {
      const m = this.sim.cast.find((x) => x.who === b.id), here = { who: b.id, at: [b.x, b.y, b.z] as const, carries: [...b.carries] };
      // Whoever walked with you goes on by themselves. Those who only came for it are not here any more, and whoever lives here does as they do.
      if (this.part !== undefined && m && m.driver !== 'rule' && b.id !== this.part) return m.by !== undefined && b.id === visitorId(m.by) ? [] : { ...here, driver: 'rule' };
      return m && m.driver !== 'rule' ? { ...here, ...(m.driver === undefined ? {} : { driver: m.driver }), did: [...(state.did[b.id] ?? [])], ...(m.name === undefined ? {} : { name: m.name }), ...(m.wears === undefined ? {} : { wears: m.wears }) } : { ...here, driver: 'rule' };
    });
    return { place: this.place.id, as: this.who, clock: state.tick, cast };
  }
}
