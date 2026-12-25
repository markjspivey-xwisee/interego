/**
 * The contracts of the engine. Types only; nothing here runs.
 *
 * A world is a signed, content-addressed history of claims. A universe is a named, moving
 * point in that history. A view is what the history says at that point, contradictions
 * included. A reading is one consistent way to hold it. A place is a reading compiled into
 * ground, forms and beings. A play is a signed input log over a place, and what it changed
 * goes back into the history as more claims.
 */

// ── names ───────────────────────────────────────────────────────────────────────────────

/** Lower-case hex. */
export type Hex = string;
/** Names one act of saying: `<commit id>/<op index>`. */
export type Dot = string;
/** An entity: `[a-z0-9@][a-z0-9:_~.-]*`. `@world` means the world the claim is read in. */
export type Id = string;
/** A universe: the full sha256 of its charter. */
export type UniverseId = Hex;
/** A person or agent: a 32-byte x-only secp256k1 public key. */
export type Pubkey = Hex;

export type Modal = 'Asserted' | 'Hypothetical' | 'Counterfactual';
/** Peirce's three ways a world changes: by chance, by law, by love (taking up another's work). */
export type Cause = 'chance' | 'law' | 'love';
/** Who decided. Never guessed: a run that called no model says `rule`. */
export type Driver = 'person' | 'model' | 'rule';

/**
 * A value. `{ref}` points at an entity; `{ref, as}` also says in what part ("the one who poured"), which does not count when two refs are compared.
 * Text may name an entity as [[id]] or [[id|the words to show]]. Inside json an entity is always {ref}, never a bare id.
 */
export type Val = string | number | boolean | null | { readonly ref: Id } | readonly Val[] | { readonly [key: string]: Val };
/** Whole years, half open: [from, to). null is unbounded. */
export type Span = readonly [number | null, number | null];

// ── history ─────────────────────────────────────────────────────────────────────────────

export type Law =
  /**
   * One value per subject, scope and moment. A scoped claim is an exception to the unscoped one and never
   * clashes with it; two claims in one scope do. `order` and `never` also compare within one scope only.
   */
  | { readonly k: 'one'; readonly p: string }
  /**
   * For one subject, p must not come after q (numbers). With `via`: for s --via--> o, p of s must not come after q of o;
   * with `back` as well, p of o must not come after q of s (a parent is not born after a child).
   */
  | { readonly k: 'order'; readonly p: string; readonly q: string; readonly via?: string; readonly back?: true }
  /** Following p never returns to where it began. */
  | { readonly k: 'acyclic'; readonly p: string }
  /** No subject has both a (p, o) and b (p, o). */
  | { readonly k: 'never'; readonly a: readonly [string, Val]; readonly b: readonly [string, Val]; readonly why?: string }
  /** Two solid things may not share space: p's value is {box:[x0,y0,z0,x1,y1,z1]}. */
  | { readonly k: 'solid'; readonly p: string };

export interface Say {
  readonly op: 'say';
  readonly s: Id;
  readonly p: string;
  readonly o: Val;
  /** When it holds. Absent: always. */
  readonly t?: Span;
  /** Scope: where, or in whose telling, it holds. Absent: everywhere. "According to the Roll", "in the north". */
  readonly in?: Id;
  /** Absent means Asserted. */
  readonly m?: Modal;
  /** A founding claim. It falls only in a universe whose keepers ratify that. Said by someone who is not a keeper, it is a plain claim. */
  readonly axiom?: true;
  /** The sayings this one replaces. */
  readonly over?: readonly Dot[];
  /** The sayings this one rests on. */
  readonly because?: readonly Dot[];
  /** The universe in whose name an axiom is overturned. */
  readonly ratify?: UniverseId;
}
export type Op =
  | Say
  | { readonly op: 'unsay'; readonly over: readonly Dot[]; readonly ratify?: UniverseId }
  /** Two names for one thing. */
  | { readonly op: 'same'; readonly a: Id; readonly b: Id; readonly over?: readonly Dot[] }
  | { readonly op: 'law'; readonly law: Law; readonly over?: readonly Dot[] }
  /** Let a paradox stand: these sayings are kept against each other on purpose. */
  | { readonly op: 'hold'; readonly dots: readonly Dot[]; readonly why?: string }
  /** A keeper accepts, for universe u, the overturning done at these dots. */
  | { readonly op: 'ratify'; readonly u: UniverseId; readonly dots: readonly Dot[] };

export interface CastMember {
  readonly who: Id;
  /** `rule`: only placed here (at, carries); the simulation still decides for it. Absent: somebody drives it from outside, and nobody has said whether they are a person or a model. */
  readonly driver?: Driver;
  /** Where it starts, mm. Absent: where the place puts it. */
  readonly at?: readonly [number, number, number];
  readonly carries?: readonly Id[];
  /** For a visitor who is no one in the lore: what to call them and how they look. */
  readonly name?: string;
  readonly wears?: Readonly<Record<string, Val>>;
  /** What this one has already done, so a story goes on across a crossing: deed ids, `look`, `hold`, `cross`, `settle`, `converge`, `<thread>/<step>`. */
  readonly did?: readonly string[];
  /** Whose key it was driven with, in a run that several walked in. Absent: the author's. */
  readonly by?: Pubkey;
}

/**
 * A playthrough, checkable by anyone: rebuild the place from `heads`, replay `log`, compare.
 * It shows that these inputs lead to this ending. It does not show who chose them.
 */
export interface PlayRecord {
  readonly engine: string;
  readonly u: UniverseId;
  /** Where u stood when the run began. Each lies in the past of the commit; the place is rebuilt from here, never from the commit's parents. */
  readonly heads: readonly Hex[];
  readonly place: Id;
  readonly year: number;
  /** Whose telling the place was read in. */
  readonly through?: Id;
  /** Fact keys the chosen reading leaves out. */
  readonly out: readonly string[];
  /** hash of the compiled place the run began in. */
  readonly from: Hex;
  /** World clock when the run began: state.tick starts here and log ticks count from here. */
  readonly clock: number;
  /** Beings driven from outside the simulation, or placed. Everyone else is a rule, standing where the place puts them. */
  readonly cast: readonly CastMember[];
  readonly ticks: number;
  readonly log: readonly LogEntry[];
  /** Deeds finished by beings that were not rules, in order: [who, deed, on]. */
  readonly did: readonly (readonly [Id, Id, Id | null])[];
  /** state hash after `ticks`. */
  readonly to: Hex;
  /**
   * The being whose doings this commit answers for, in a run that others walked in too. The log and the end are the whole run's, and the ops are what this one did
   * and what the world and its people did by themselves: what somebody else did is theirs to say. Absent: all of it.
   */
  readonly part?: Id;
}

export interface CommitBody {
  readonly v: 1;
  /** Sorted, unique. */
  readonly parents: readonly Hex[];
  readonly author: Pubkey;
  readonly ops: readonly Op[];
  readonly note?: string;
  readonly cause?: Cause;
  readonly driver?: Driver;
  /** For an agent's commit: the person who directs it. A commit with a director adds no voice of its own. */
  readonly director?: Pubkey;
  /** Citations that carry no parentage. */
  readonly links?: readonly { readonly rel: Relation; readonly to: Hex }[];
  readonly play?: PlayRecord;
}
export type Relation = 'extends' | 'forks' | 'merges' | 'redefines' | 'references' | 'translates' | 'reuses';
export interface Commit extends CommitBody {
  /** sha256 of the canonical body, 64 hex. */
  readonly id: Hex;
  /** BIP-340 signature of id by author. */
  readonly sig: Hex;
}

/** Founds a universe. Its id is the hash of this, so only its keepers can ever move it. */
export interface CharterBody {
  readonly v: 1;
  readonly name: string;
  /** Who founds it. Must be one of the keepers. */
  readonly by: Pubkey;
  /** Sorted, distinct. */
  readonly keepers: readonly Pubkey[];
  /** How many keepers must agree to overturn a founding claim, 1 to keepers.length. Any one keeper can add to a universe; no other can take it out. */
  readonly quorum: number;
  /** Its keepers' keys are public phrases: anyone could sign as them. A store holds such a universe still (Store.seal). */
  readonly public?: true;
  /** What it was forked or converged from. */
  readonly from?: readonly { readonly u: UniverseId; readonly heads: readonly Hex[] }[];
  readonly how: 'root' | 'fork' | 'converge';
  readonly why?: string;
  readonly salt: string;
}
export interface Charter extends CharterBody { readonly id: UniverseId; readonly sig: Hex }

/** A keeper's signed statement that a universe includes these commits. All of them count, always: nothing a keeper signed can be dropped, by them or by a second device. seq is for display. */
export interface HeadBody { readonly v: 1; readonly u: UniverseId; readonly heads: readonly Hex[]; readonly seq: number; readonly by: Pubkey }
export interface Head extends HeadBody { readonly id: Hex; readonly sig: Hex }

/** Everything two strangers need to exchange. Sync is the union of two of these. */
export interface Bundle { readonly plv: 1; readonly charters: readonly Charter[]; readonly heads: readonly Head[]; readonly commits: readonly Commit[]; /** What it leans on and leaves out: ids that have to be held already, and the names of the worlds they belong to. */ readonly leans?: { readonly on: readonly Hex[]; readonly of: readonly string[] }; /** What those who speak in it call themselves, each signed by the key it names. */ readonly names?: readonly Called[] }
/** A key's own word for what to call it. Of two by one key the higher `n` counts. Nobody can say it for another. */
export interface Called { readonly by: Pubkey; readonly name: string; readonly n: number; readonly sig: Hex }
export interface IngestReport {
  readonly added: { readonly charters: number; readonly heads: number; readonly commits: number };
  readonly known: number;
  /** Things in the bundle not looked at yet, when a limit was given. */
  readonly left: number;
  /** Every commit here that waits for one we have not been given: how many of a text wait on something spoilt or left out. */
  readonly parked: readonly Hex[];
  readonly refused: readonly { readonly id: string; readonly why: string; readonly next: string }[];
}

export interface Keys { readonly pub: Pubkey; readonly priv: Hex; readonly did: string; readonly name: string }

// ── view ────────────────────────────────────────────────────────────────────────────────

export interface Fact {
  /** Content key: equal claims by different people share it. */
  readonly k: string;
  readonly s: Id;
  readonly p: string;
  readonly o: Val;
  readonly t?: Span;
  readonly in?: Id;
  readonly m: Modal;
  readonly axiom: boolean;
  readonly dots: readonly Dot[];
  /** What its sayings rest on: per saying that rests on anything, the dots it names. A reading that leaves out all of them leaves this out too. */
  readonly because: readonly (readonly Dot[])[];
  /** Distinct authors who said it. */
  readonly who: readonly Pubkey[];
}
export type ParadoxKind = 'clash' | 'axiom' | 'denial' | 'ghost' | 'hollow' | 'time' | 'cycle' | 'dangling' | 'space' | 'rule' | 'unfounded';
export interface Paradox {
  /** short([kind, sorted fact keys]): the same dispute has the same id in every universe. A clash is one paradox listing every rival, never one per pair. */
  readonly id: string;
  readonly kind: ParadoxKind;
  readonly facts: readonly string[];
  readonly dots: readonly Dot[];
  /** Somebody has said: let it stand. */
  readonly held: boolean;
  /** A warning rather than a contradiction. */
  readonly soft: boolean;
  /** The entity it is about, where one can be named. */
  readonly about?: Id;
  /** One plain sentence, for people. */
  readonly says: string;
}
export interface View {
  readonly u: UniverseId | '*';
  readonly heads: readonly Hex[];
  /** Sorted by k. */
  readonly facts: readonly Fact[];
  readonly paradoxes: readonly Paradox[];
  /** Neither held nor soft. */
  readonly open: readonly Paradox[];
  readonly laws: readonly Law[];
  /** Sayings that would change how others' words are read here, by people who may not do that here. Inert until a keeper ratifies them. */
  readonly asks: readonly { readonly dot: Dot; readonly says: string }[];
  /** Over sorted fact keys, laws, and the ids of open and held paradoxes. Never u, heads, dots or authors: two universes with one hash have met. */
  readonly hash: Hex;
  fact(k: string): Fact | undefined;
  /** All facts for a subject, or subject and predicate. */
  of(s: Id, p?: string): readonly Fact[];
  /** Facts that point at an entity: as their value, inside json, or by [[name]] in text. `same` applies to all three. */
  to(o: Id): readonly Fact[];
}

/** Whom a reader counts. Weights are thousandths; 0 mutes. Changing it changes one reader's copy and nothing else. */
export interface Lens { readonly name: string; readonly weights: Readonly<Record<Pubkey, number>>; readonly other: number }
export interface Standing {
  /** Distinct weight behind the claim, thousandths. */
  readonly w: number;
  /** 0..1000: how far this claim has come into focus. w / (w + 2). Said only by agents nobody took up: 150. */
  readonly focus: number;
  /** Everyone whose saying or building counts here. */
  readonly who: readonly Pubkey[];
  /** Of these, those who said it, and those who only relied on it. */
  readonly said: readonly Pubkey[];
  readonly used: readonly Pubkey[];
  /** Of these, keys with nothing else to their name in this store. A key is not a person. */
  readonly strangers: number;
}
export type Canon = ReadonlyMap<string, Standing>;

/** One consistent way to hold a view. */
export interface Reading { readonly id: Hex; readonly out: readonly string[]; readonly name: string }

/**
 * A reading at a year, in someone's telling: what the compiler and the simulation are given.
 * For a one-valued predicate the nearest scope wins: `through`, then what they are `member` of, then where they live, then unscoped.
 */
export interface World {
  readonly u: UniverseId | '*';
  /** The year it is read at. Where nobody has said a present year it is the latest that anything here speaks of. Whether somebody is alive or a claim holds goes by `yearOf`. */
  readonly year: number;
  /** The year an entry is read in: this world's, or the present of the world it came from where worlds that count different years were brought together. */
  yearOf(s: Id): number;
  readonly reading: Reading;
  /** Whose eyes. Null: nobody's in particular. */
  readonly through: Id | null;
  /** Asserted facts held in this reading at this year, sorted by k. */
  readonly facts: readonly Fact[];
  /** Hypothetical and Counterfactual facts, for ghosts. */
  readonly ghosts: readonly Fact[];
  readonly paradoxes: readonly Paradox[];
  readonly laws: readonly Law[];
  /** Predicates with a `one` law. */
  readonly functional: ReadonlySet<string>;
  /**
   * The value here. Given a scope: what is said there, else what is so everywhere. Not given: by `through`, then unscoped,
   * then, if it was only ever said in scopes, the one with most focus.
   */
  get(s: Id, p: string, scope?: Id): Val | undefined;
  all(s: Id, p: string, scope?: Id): readonly Val[];
  /** For a one-valued predicate: the other scopes' answers, passed over in this telling. */
  passed(s: Id, p: string): readonly Fact[];
  /** Subjects with `kind` = the given kind, sorted. */
  kind(kind: string): readonly Id[];
  /** 0..1000. */
  focus(factKey: string): number;
  /** Mean focus of the facts that define an entity. */
  focusOf(s: Id): number;
  text(s: Id, p: string, otherwise?: string): string;
  num(s: Id, p: string, otherwise?: number): number;
}

// ── moving between universes ────────────────────────────────────────────────────────────

export interface Preview {
  readonly heads: readonly Hex[];
  /** Facts the first universe gains, by key. */
  readonly gained: readonly Fact[];
  /** Facts the first universe loses, and the saying that replaced each. */
  readonly lost: readonly { readonly fact: Fact; readonly by: Dot | null }[];
  /** Paradoxes that appear. */
  readonly opened: readonly Paradox[];
  /** Paradoxes that go. */
  readonly healed: readonly Paradox[];
  /** Paradoxes both had. */
  readonly held: readonly Paradox[];
  /** Facts about @world the first universe never said and would now live under: its physics changes. */
  readonly turns: readonly Fact[];
  /** Changes to how things are read that the other side asks for. Left out unless ratified. `bears`: what each would mean for what is said here, where that can be told. */
  readonly asks: readonly { readonly dot: Dot; readonly says: string; readonly bears?: string }[];
  /** Of those, the ones that speak only of what the first universe has no word of. To allow them changes nothing it says. */
  readonly quiet: readonly Dot[];
  /** Where the two count different years: which each says it is now. Each thing goes on in the year of the world it came from until somebody settles that. */
  readonly years: { readonly here: number; readonly there: number } | null;
  readonly newKeys: readonly Pubkey[];
  /** Names that come over to an account of something disputed, or that would no longer stand on it, in a sentence each. No claim shows them: the same oath is in both. */
  readonly names: readonly { readonly on: Id; /** The account, by its claim. */ readonly fact: string; readonly come: readonly Id[]; readonly go: readonly Id[]; /** How many would stand there. */ readonly count: number; readonly says: string }[];
  /** They share nothing but the grammar. */
  readonly strangers: boolean;
  /** The way that opens where no way would lead between the two, from the place one comes to first here to theirs. It is told here and not under `gained`. Null where one can walk there already, or one of them has no place. */
  readonly way: { readonly from: Id; readonly to: Id; /** What each is called. */ readonly names: readonly [string, string] } | null;
}
/**
 * choose: one side wins and says so over all. stand: keep them against each other. retcon: a new account. bridge: each true in its own scope.
 * braid: there were always two. The second account becomes an entity of its own: it says again, for the new id, everything the accounts did
 * not differ on, and every claim that rested on that account, names given to it included. After a braid both are whole.
 */
export type Settling = 'choose' | 'stand' | 'retcon' | 'braid' | 'bridge';
export interface SettleArg {
  /** choose: index into paradox.facts. braid: the account that whatever speaks of the thing goes on meaning; the first when left out. */
  readonly side?: number;
  /** retcon: what is now said. */
  readonly o?: Val;
  /** bridge: one scope per fact. */
  readonly scopes?: readonly Id[];
  /** braid: what the second is called from now on. Without it, what its own account was called, or the other of the two. */
  readonly name?: string;
  readonly why?: string;
}

// ── places ──────────────────────────────────────────────────────────────────────────────

/** Integers throughout: millimetres, 1024ths of a turn, thousandths. y is up. North is -z. */
export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];

export interface Dials {
  /** Length of one day, in ticks (20 a second). 0 stops the sun. */
  readonly day: number;
  /** Time of day the place opens at, thousandths of a day. */
  readonly hour: number;
  /** Tide height mm and period in ticks. */
  readonly tide: number;
  readonly tidePeriod: number;
  /** Speed of light here, mm per tick. 0: at once. */
  readonly light: number;
  /** Witnesses a thing needs before it bears weight. 0: everything does. */
  readonly firm: number;
  /** How many things one may stand behind at once. 0: no limit. */
  readonly word: number;
  /** Ticks for an unwalked trail to fade by one. 0: never. */
  readonly fade: number;
  /** Thousandths. */
  readonly wind: number;
  readonly weather: string;
}
export interface Look {
  /** Stuff name to colour. Always complete: the compiler fills in defaults. */
  readonly stuff: Readonly<Record<string, RGB>>;
  readonly sun: RGB; readonly skyHigh: RGB; readonly skyLow: RGB; readonly shade: RGB; readonly fog: RGB; readonly water: RGB; readonly glow: RGB;
  /** What the ground is: the place's `ground` word, or grass. Its colour is stuff[ground]. */
  readonly ground: string;
  /** Metres at which fog takes over. */
  readonly far: number;
  /** In a place between two worlds: how it looks on its east side, where x is above 0. The rest of this is then its west side. */
  readonly beyond?: Look;
}
export type CellKind = 0 | 1 | 2 | 3 | 4;   // 0 open, 1 deep water, 2 blocked, 3 deck (bridge, pier, stair), 4 paving or path
export interface Ground {
  /** Cells per side; the grid is centred on 0,0. */
  readonly n: number;
  /** mm per cell. */
  readonly cell: number;
  /** Walking height per cell, mm. Decks included. */
  readonly y: Int32Array;
  /** Bare terrain height per cell, mm. */
  readonly base: Int32Array;
  readonly kind: Uint8Array;
  /** Index into sites of what a deck or blocked cell belongs to, or -1. */
  readonly owner: Int16Array;
  /** Water level, mm. */
  readonly sea: number;
}
export interface Site {
  readonly id: Id;
  readonly form: string;
  readonly stuff: string;
  readonly at: V3;
  /** 0..1023. */
  readonly turn: number;
  /** Width, height, depth, mm. */
  readonly size: V3;
  readonly name: string;
  readonly focus: number;
  /** How thin it is, thousandths: it can be seen through, and holds nobody, for want of names. Absent: it is as solid as it looks. */
  readonly thin?: number;
  readonly m: Modal;
  /** Which side of a paradox this body shows, and how many there are. Absent: undisputed. */
  readonly side?: { readonly paradox: string; readonly i: number; readonly of: number;
    /** The current reading leaves this side out: it is drawn, but it is never solid and never simulated. */
    readonly out?: true;
    /** That account in its own author's words, where the compiler has them. */
    readonly says?: string };
  /** Who has sworn to this body, in this reading. Where `firm` > 0 it is thin while they are fewer than that, and clear in outline all the same: see standing() in place.ts. */
  readonly names: readonly Id[];
  /** Fact keys this body is drawn from: the answer to "why is this here?". */
  readonly facts: readonly string[];
  readonly params: Readonly<Record<string, Val>>;
}
export interface Being {
  readonly id: Id;
  readonly form: string;
  readonly at: V3;
  readonly turn: number;
  readonly name: string;
  readonly focus: number;
  readonly look: Readonly<Record<string, Val>>;
  readonly facts: readonly string[];
  /** mm per tick. */
  readonly pace: number;
}
export interface Exit { readonly to: Id; readonly at: V3; readonly name: string }
export interface Place {
  readonly id: Id;
  readonly name: string;
  readonly u: UniverseId | '*';
  readonly year: number;
  readonly seed: number;
  readonly dials: Dials;
  readonly look: Look;
  readonly ground: Ground;
  readonly sites: readonly Site[];
  readonly beings: readonly Being[];
  /** Polylines of cells, for paths said to exist. */
  readonly paths: readonly { readonly id: Id; readonly points: readonly (readonly [number, number])[]; readonly width: number }[];
  readonly exits: readonly Exit[];
  readonly start: V3;
  /** Which way whoever begins there looks, 1024 to a turn, where somebody has said: the `turn` of a place. */
  readonly facing?: number;
  /** Over everything the simulation reads. Never focus, names shown, colours or u. seed is tag(place id) mixed with its `salt` (or @world's), nothing else. */
  readonly hash: Hex;
}

// ── play ────────────────────────────────────────────────────────────────────────────────

/**
 * Patterns over world facts. `?me`, `?it` and `?place` are bound; other `?x` match anything and stay bound.
 * atLeast and atMost: if there is one value and it is a number, compare it; otherwise count the values.
 * What a being carries is always visible as (being, carrying, {ref}).
 */
export type Cond =
  | readonly [s: string, p: string, o: Val]
  | { readonly not: Cond }
  | { readonly any: readonly Cond[] }
  | { readonly atLeast: readonly [s: string, p: string, n: number] }
  | { readonly atMost: readonly [s: string, p: string, n: number] }
  | { readonly near: readonly [a: string, b: string, metres: number] }
  | { readonly has: string }                          // ?me carries something of this kind, form, stuff or id
  | { readonly same: readonly [a: string, b: string] } // both name one thing
  | { readonly sheltered: string }                    // under a roof
  | { readonly hour: readonly [number, number] }      // thousandths of a day
  | { readonly tide: 'high' | 'low' };
export type Effect =
  | { readonly set: readonly [s: string, p: string, o: Val] }
  | { readonly also: readonly [s: string, p: string, o: Val] }     // add a value to a many-valued predicate
  | { readonly drop: readonly [s: string, p: string, o?: Val] }
  | { readonly add: readonly [s: string, p: string, n: number] }
  | { readonly take: string }                          // ?me picks up
  | { readonly give: readonly [what: string, to: string] }
  | { readonly make: { readonly id: string; readonly kind: string; readonly form?: string; readonly name?: string; readonly stuff?: string } }
  | { readonly gone: string }
  | { readonly say: string }                           // shown and logged; {me}, {it} and whatever else the deed was matched by, as {x} for ?x, are filled in
  | { readonly chance: { readonly in1000: number; readonly then: readonly Effect[]; readonly else?: readonly Effect[] } }
  /**
   * Leaves the simulation: the caller turns it into history, and only when `who` is the being a person or agent drives. Only the engine's own
   * deeds may carry it; readDeeds drops it from a deed written in claims, because a stranger's world must not sign with your key.
   */
  | { readonly world: 'vouch' | 'branch' | 'cross' | 'settle' | 'converge'; readonly on?: string; readonly to?: string };

/** Something that can be done. Authored as claims, so a law of a world is also a verb in it. */
export interface Deed {
  readonly id: Id;
  readonly name: string;
  /** What it can be done to: every pair must hold of ?it. Empty: done to oneself. */
  readonly on: readonly Cond[];
  readonly when: readonly Cond[];
  readonly pays: readonly Effect[];
  readonly then: readonly Effect[];
  /** Ticks it takes. */
  readonly takes: number;
  /** Metres. */
  readonly reach: number;
  readonly cause: Cause;
  readonly why: string;
  /** Said when a condition fails: which, and what to do about it. */
  readonly else?: string;
  /** Happens by itself at each of these, to everything `on` fits, in id order. ?me is bound to ?it. */
  readonly each?: 'dawn' | 'dusk' | 'high' | 'low';
  /** Ticks between firings of a law nobody performs. */
  readonly every?: number;
}

export type Intent =
  /** -100..100 each, world axes, truncated to integers. Holds until another intent; 0,0 is stop. Logged only when it differs from the one in force. */
  | { readonly do: 'walk'; readonly x: number; readonly z: number }
  /** Paying attention: opening a thing's card. Recorded as done. */
  | { readonly do: 'look'; readonly on: Id }
  | { readonly do: 'go'; readonly to: Id | readonly [number, number] }  // mm
  | { readonly do: 'stop' }
  | { readonly do: 'deed'; readonly deed: Id; readonly on?: Id };
/** [tick, who, intent]. Entries for one tick are ordered by who. */
export type LogEntry = readonly [number, Id, Intent];

export interface SimBeing {
  id: Id; x: number; y: number; z: number; turn: number;
  /** What it is doing. `fallen`: two seconds, then up again at the nearest dry open cell to where it stepped off. */
  act: 'still' | 'walk' | 'deed' | 'fallen';
  busy: number;
  /** While walking: the errand it is on, or null. */
  deed: Id | null; on: Id | null;
  path: (readonly [number, number])[];
  /** mm this tick, and the walk intent in force, if there is one. */
  vx: number; vz: number; push: readonly [number, number] | null;
  carries: Id[];
}
export interface SimState {
  tick: number;
  readonly seed: number;
  beings: SimBeing[];
  /** Things that stand in the place, by id: mm and turn. Carried things are absent. */
  things: Record<Id, [number, number, number, number]>;
  /** subject → predicate → values, sorted. Functional predicates hold one. */
  facts: Record<Id, Record<string, Val[]>>;
  /** Footfalls per 2 m cell. */
  worn: Record<string, number>;
  /**
   * A sorted set, for projection: written only when a deed starts or finishes. Perceiving, offering and deciding never write state.
   * `used` is kept only for deeds of beings that are not rules.
   */
  touched: (readonly ['set' | 'used' | 'vouched', Id, string])[];
  /** What each driven being has done: deed ids, `look`, `<thread>/<step>`. Never becomes history. */
  did: Record<Id, string[]>;
  /** `who|deed|on` to the tick a mind last did it: a mind does not repeat itself until a day has passed. */
  tried: Record<string, number>;
  /** Where things were and what was true of them, for slow light. Trimmed to what light can still be carrying; empty when light is at once. */
  trail: Record<Id, [tick: number, x: number, y: number, z: number, turn: number, act: number][]>;
  was: [tick: number, s: Id, p: string, before: Val[]][];
}
export interface SimEvent {
  readonly tick: number;
  /** `bears`: words now stand on `on` that did not. `undone`: something done for a story no longer stands, and it goes back a step. `ended`: a story is over, and `deed` is the story. */
  readonly kind: 'did' | 'refused' | 'said' | 'arrived' | 'blocked' | 'fell' | 'met' | 'world' | 'changed' | 'bears' | 'undone' | 'ended';
  readonly who: Id;
  readonly on?: Id;
  readonly deed?: Id;
  /** Of `did`: only where the deed has no words of its own, which come as `said`. Those are not what `who` says but what is seen: `narrated` in deeds.ts tells the two apart. */
  readonly text?: string;
  /** What was done, as its button has it: "Light the lamp". */
  readonly what?: string;
  /**
   * Ticks these words are kept up, unless they are tapped away: an answer to whoever asked, somebody speaking to whoever has just come to meet them, what a thing
   * now bears, how a story ends. What is said with no `hold` waits for these, and is lost if it has to wait long.
   */
  readonly hold?: number;
  /** Of an answer: nobody has said yet what this person would tell anybody. */
  readonly mute?: true;
  /** Of `ended`: how. */
  readonly how?: 'done' | 'lost';
  /** For a vouch, `to` is the key of the account sworn to, where there is more than one. */
  readonly world?: { readonly act: 'vouch' | 'branch' | 'cross' | 'settle' | 'converge'; readonly on?: Id; readonly to?: string };
}
export interface Offer {
  readonly deed: Id; readonly on?: Id; readonly name: string; readonly why: string;
  /** At a disputed body, which account this offer is about, in its own words. */
  readonly side?: { readonly fact: string; readonly says: string };
  readonly ready: boolean;
  /** When not ready: what is missing and what to do. */
  readonly need?: string;
  /** When not ready: what has to come first, the first of it first, down to something that can be done now. Absent where nothing here mends it. */
  readonly mends?: readonly Mend[];
  /** Metres away, one decimal. */
  readonly far: number;
}
/** One of the things that have to come before another: whose name comes off, where, by which way, and what is waited for. */
export interface Mend {
  readonly do: 'deed' | 'go' | 'wait';
  readonly says: string;
  /** Of a deed. */
  readonly deed?: Id;
  /** What it is done to, or whom or what one goes to. */
  readonly on?: Id;
  /** Where that is, mm. */
  readonly at?: V3;
  /** Of waiting: how long, where that can be told. */
  readonly ticks?: number;
}
/**
 * The one thing to do next: what the story asks for, or what has to come before it. `do` can be done from here; `go` is the walk to where something can; `wait` is for what comes by itself;
 * `none` is that nothing brings it about, and `note` says why.
 */
export interface Next {
  readonly how: 'do' | 'go' | 'wait' | 'none';
  /** Whether the story in front is what asks for it. */
  readonly asked: boolean;
  readonly label: string;
  /** Why, in a line: "The loom has your name." Empty where the story has said it already. */
  readonly note: string;
  readonly deed?: Id;
  readonly on?: Id;
  readonly at?: V3;
  readonly ticks?: number;
  /** All that is still to be done for it, this first. */
  readonly chain: readonly Mend[];
}
/** What one being can sense and do now. The same object for a person, an agent and a rule. */
export interface Percept {
  readonly tick: number; readonly who: Id; readonly place: Id; readonly hour: number; readonly tide: number;
  readonly at: readonly [number, number, number];
  readonly doing: string;
  readonly carries: readonly { readonly id: Id; readonly name: string }[];
  readonly sees: readonly { readonly id: Id; readonly name: string; readonly form: string; readonly far: number; readonly bearing: number;
    /** Ticks old, where light is slow. */
    readonly ago: number; readonly doing?: string; readonly facts: Readonly<Record<string, Val>> }[];
  readonly offers: readonly Offer[];
  readonly disputes: readonly { readonly paradox: string; readonly on: Id; readonly says: string; readonly sides: readonly string[] }[];
  readonly quests: readonly Quest[];
  /** What to do next, by the one rule everybody reads: `next` in next.ts. */
  readonly next?: Next;
  /** Laws that will act by themselves next: which, on what, in how many ticks. */
  readonly soon: readonly { readonly name: string; readonly on: Id; readonly ticks: number }[];
  /** What the step one is at has to be in time for, or to wait for, when it is less than a minute and a half away: what comes, and in how many ticks. */
  readonly due?: { readonly key: string; readonly text: string; readonly ticks: number } | undefined;
}
export interface Quest {
  readonly id: string;
  readonly title: string;
  readonly why: string;
  /** `company`: what those who walk here together can do, and one alone could not. */
  readonly from: 'thread' | 'paradox' | 'want' | 'gap' | 'company';
  readonly about?: Id;
  readonly at?: V3;
  readonly steps: readonly { readonly text: string; readonly done: boolean; readonly at?: V3 }[];
  readonly done: boolean;
  /** Of a gap: what has not been said, so that a page can ask for it. `s` is absent where it is the whole of something new: a story. */
  readonly asks?: { readonly s?: Id; readonly p: string };
}

export interface Seen { readonly x: number; readonly y: number; readonly z: number; readonly turn: number; readonly act: SimBeing['act']; /** Ticks. */ readonly ago: number; readonly facts: Readonly<Record<string, readonly Val[]>> }

export interface Sim {
  readonly place: Place;
  readonly world: World;
  readonly state: SimState;
  readonly deeds: readonly Deed[];
  readonly cast: readonly CastMember[];
  /** Those of the cast who are lost to the others by now. They stand where they were, and nobody waits for them. It is no part of the run. */
  readonly absent: Set<Id>;
  /** Clock this run began at. */
  readonly clock: number;
  /** Advances one tick. External intents only; rule-driven beings decide inside. */
  step(intents?: readonly (readonly [Id, Intent])[]): SimEvent[];
  perceive(who: Id): Percept;
  /** Of the state only. */
  hash(): Hex;
  /**
   * How a being or thing appears from a point, given this world's speed of light: its pose and its facts as they were when that light left it.
   * Before the run began everything stood as it began.
   */
  seen(id: Id, fromX: number, fromZ: number): Seen | null;
  /**
   * Your own light, still on its way to you: go back from now to the first tick that is out of light's reach, then on back to the first within it.
   * Null when you have outrun nothing.
   */
  late(who: Id): Seen | null;
  /** The hour as somebody looking on has it, 0 to 1000 with the part of a tick, so many ticks from now. Something done in a run may have moved it. */
  hourAt(ahead?: number): number;
  readonly log: LogEntry[];
}

// ── worlds as data ──────────────────────────────────────────────────────────────────────

/** An op in a pack. `tag` names it; `#tag` in over, because or dots points at it. */
export type PackOp = (Omit<Say, 'over' | 'because' | 'op'> & { readonly op?: 'say'; readonly tag?: string; readonly over?: readonly string[]; readonly because?: readonly string[] })
  | { readonly op: 'law'; readonly law: Law; readonly tag?: string }
  | { readonly op: 'same'; readonly a: Id; readonly b: Id; readonly tag?: string }
  | { readonly op: 'unsay'; readonly over: readonly string[]; readonly ratify?: true }
  | { readonly op: 'hold'; readonly dots: readonly string[]; readonly why?: string }
  /** Accepts overturnings or asks brought in by a converge. */
  | { readonly op: 'ratify'; readonly dots: readonly string[] };
export interface PackCommit {
  readonly by: string;
  readonly note: string;
  readonly cause?: Cause;
  readonly ops: readonly PackOp[];
}
export interface PackUniverse {
  /** Local name, used by `from`. */
  readonly id: string;
  readonly name: string;
  readonly why: string;
  readonly how: 'root' | 'fork' | 'converge';
  /** `id` or `id@n`: universe id, optionally as it stood after its nth commit. */
  readonly from?: readonly string[];
  readonly keeper: string;
  readonly commits: readonly PackCommit[];
}
/** A whole world as data. The engine names no pack; a test holds it to that. */
export interface Pack {
  readonly pack: 1;
  readonly id: string;
  readonly title: string;
  /** One sentence: the inversion this world follows all the way through. */
  readonly inversion: string;
  readonly credit: string;
  readonly license: string;
  /** Voices the pack is written in. Their keys derive from public phrases, so anyone could sign as them. */
  readonly voices: readonly string[];
  readonly open: { readonly universe: string; readonly place: Id; /** Absent: the visitor is themself. */ readonly as?: Id };
  readonly universes: readonly PackUniverse[];
  /**
   * What its voices have said since it came out, each in a universe of this pack. A pack with other words in `universes` is another world, and whoever has kept something in
   * the first is cut off from it; what is said here only goes on from there, so every id stays, and so does every past that somebody has built on. An `over` here may also name what it
   * goes over by whom and what it is said of: "sluice says".
   */
  readonly later?: readonly { readonly universe: string; readonly commits: readonly PackCommit[] }[];
}

// ── agents ──────────────────────────────────────────────────────────────────────────────

/** Something the world leaves open: an invitation to add, decide or connect. */
export interface Opening {
  readonly id: string;
  readonly kind: 'paradox' | 'promise' | 'orphan' | 'silent-chapter' | 'one-voice' | 'loose-end' | 'consequence' | 'crossover' | 'custom';
  readonly about: Id;
  readonly chapter: string;
  readonly says: string;
  /** Higher first. */
  readonly worth: number;
  /** custom: the deed done, and the form or kind of thing it was done to. */
  readonly custom?: { readonly deed: Id; readonly on: string | null };
  /** What a few words would answer: this question of that entry; or, of something not begun yet, its account, with the kind it would be and where. */
  readonly asks?: { readonly s: Id; readonly p: string } | { readonly kind: string; readonly s?: Id; readonly within?: Id };
}
export interface Role {
  readonly id: string; readonly name: string;
  /** What it looks for and what it refuses. */
  readonly charge: string;
  readonly chapters: readonly string[];
}
export interface Proposal {
  readonly id: string;
  readonly role: string; readonly driver: Driver; readonly by: Pubkey; readonly director: Pubkey;
  readonly opening: Opening;
  readonly title: string;
  readonly why: string;
  /** A proposal may only say things, and only as Hypothetical. It may not change laws, ratify, hold, merge names or unsay. */
  readonly ops: readonly Offered[];
  readonly verdict: GateVerdict;
  readonly trial?: Trial;
}
export type Offered = Omit<Say, 'axiom' | 'ratify'>;
/** The same place stepped by its residents alone, with and without a change. */
export interface Trial {
  readonly ticks: number;
  readonly control: Hex;
  readonly tried: Hex;
  /** First tick the two runs differ, or null: this changes nothing that happens here. */
  readonly partsAt: number | null;
  readonly differs: readonly { readonly s: Id; readonly p: string; readonly without: string; readonly with: string }[];
}
/**
 * Something that can be done to a universe, an entity, a paradox or an opening, now, by you. The page's buttons, the bridge's tools and
 * agents are all made from this list, so nobody keeps their own idea of what is allowed.
 */
export interface Act {
  readonly act: 'fork' | 'converge' | 'contact' | 'vouch' | 'settle' | 'say' | 'unsay' | 'carry' | 'propose' | 'share' | 'walk';
  /** The universe it is done in; of a walk, the one it goes to. */
  readonly u: UniverseId;
  /**
   * What it is done to, told apart by a first letter no entry can have: an entry by its id; `#` and a claim's key, and `=` and a claim's key for your own
   * voice on it, given or taken back; `?` and the id of an opening; `+` and the
   * name of an entry not begun yet. settle: the paradox. converge, contact: the other universe. walk: the place. share: `on` or `off`.
   */
  readonly on?: string;
  /** settle: how, and which side. */
  readonly how?: Settling;
  readonly side?: number;
  readonly label: string;
  /** What will be so afterwards. */
  readonly means: string;
  readonly ready: boolean;
  /** When not ready: why, and what to do. Doing it anyway throws a Refusal that says the same. */
  readonly need?: string;
  readonly expects: readonly { readonly id: string; readonly label: string; readonly required: boolean; readonly options?: readonly { readonly value: string; readonly label: string }[] }[];
}
export interface GateVerdict {
  readonly ok: boolean;
  /** 0..1000 against everything already said, with names blanked. */
  readonly novelty: number;
  readonly opens: number;
  readonly heals: number;
  readonly reasons: readonly { readonly rule: string; readonly ok: boolean; readonly says: string; readonly next?: string }[];
}
