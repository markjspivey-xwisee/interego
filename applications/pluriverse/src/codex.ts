/** The world as something to read. Every sentence knows the claims it came from. */
import type { Canon, Cause, Commit, Cond, Effect, Fact, Id, Modal, Pubkey, Say, Span, Val, View, World } from './types.js';
import type { Store } from './store.js';
import { by, canonical, uniq, voiceOf } from './bytes.js';
import { bearing, dist } from './fixed.js';
import { CHAPTERS, CHAPTER_OF_KIND, FORM, PREDICATES, P_SHAPE, RUN, TICKS, WORLD, asOf, isRef, scanOf } from './vocab.js';
import { factKey, inside, overlap, refsIn, sameVal } from './view.js';
import { causeOf } from './multiverse.js';
import { isTriple, readConds, readEffects } from './deeds.js';

export interface Sentence {
  readonly text: string; readonly facts: readonly string[]; readonly m: Modal; /** 0..1000 */ readonly focus: number;
  /** Whose telling, or where: written "In Karrow, ..." for a place and "According to the Roll of Vigil, ..." for anyone or anything else. */
  readonly in?: Id;
  /** Where the text names entities, for linking. */
  readonly links: readonly { readonly from: number; readonly to: number; readonly id: Id }[];
  /** In a paradox. */
  readonly disputed: boolean;
}
export interface Entry {
  readonly id: Id; readonly name: string; readonly kind: string; readonly lead: Sentence | null; readonly body: readonly Sentence[];
  /** What others say of it, in their own entries. */
  readonly spoken: readonly Sentence[];
  readonly partOf: readonly Id[]; readonly madeOf: readonly Id[];
  readonly disputed: number;
}
/** Every chapter of the vocabulary is here, empty or not: an empty one is somewhere to begin. */
export interface CodexChapter { readonly id: string; readonly title: string; readonly about: string; readonly entries: readonly Entry[] }

// ── small words ─────────────────────────────────────────────────────────────────────────

/** A stretch of a sentence, or the name of something in it. */
type Bit = string | { readonly id: Id; readonly as: string };
type Bits = readonly Bit[];
const b = (...xs: readonly (Bit | Bits)[]): Bits => xs.flatMap((x) => (Array.isArray(x) ? [...(x as Bits)] : [x as Bit]));
const flat = (xs: Bits): string => xs.map((x) => (typeof x === 'string' ? x : x.as)).join('');
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const and = (xs: readonly Bits[], joint = ', ', last = ' and '): Bits => xs.flatMap((x, i) => (i === 0 ? [...x] : [i === xs.length - 1 ? last : joint, ...x]));
/** Lists whose parts have commas of their own. */
const semis = (xs: readonly Bits[]): Bits => and(xs, '; ', '; and ');
/** Names in a list, those with a comma of their own last. */
const names = (xs: readonly Bits[]): Bits => { const split = xs.filter((x) => /,/.test(flat(x))), list = [...xs.filter((x) => !split.includes(x)), ...split]; return split.length > 0 && list.length > 2 ? semis(list) : and(list); };
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = (n: number): string => (Number.isInteger(n) && n >= 1 && n <= 12 ? COUNT[n] as string : String(Math.round(n * 1000) / 1000));
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'], TEENS = ['thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
/** Ages, years and heads, which a book spells out for longer than it does a measurement. */
const tale = (n: number): string => (Number.isInteger(n) && n > 99 && n < 1000 && n % 100 === 0 ? `${COUNT[n / 100] as string} hundred` : !Number.isInteger(n) || n < 13 || n > 99 ? num(n) : n < 20 ? TEENS[n - 13] as string : `${TENS[Math.floor(n / 10)] as string}${n % 10 === 0 ? '' : `-${COUNT[n % 10] as string}`}`);
const some = (n: number, one: string, many = `${one}s`): string => `${n === 0 ? 'no' : num(n)} ${n === 1 ? one : many}`;
const an = (w: string): string => (/^(?:[aeio]|u(?!ni|se))/i.test(w) ? `an ${w}` : `a ${w}`);
const possessive = (s: string): string => (/s$/.test(s) ? `${s}'` : `${s}'s`);
const LITTLE = new Set('a an the that this these those by to in on of for from with without what whatever who whoever when where while whose nothing nobody one two three four it its they them there he she her his some somebody someone something any anybody anything all every everybody everything each both no not and or if as at under over more most only your you our we'.split(' '));
/** Words that go on from the middle of a sentence. A name keeps its capital, and so does I. */
const low = (s: string): string => (LITTLE.has((/^[A-Za-z]+/.exec(s)?.[0] ?? '').toLowerCase()) ? s.slice(0, 1).toLowerCase() + s.slice(1) : s);
/** After a colon a sentence keeps its capital, and a phrase does not want one. */
const after = (s: string): string => (ended(s) ? s : low(s));
const ended = (s: string): boolean => /[.!?…]["”’')*\]]*$/.test(s);
const duration = (s: number): string => {
  if (s < 1) return s === 0.5 ? 'half a second' : `${s} seconds`;
  const some = (n: number, one: string): string => `${tale(n)} ${one}${n === 1 ? '' : 's'}`;
  if (s < 90) return some(s, 'second');
  const m = Math.floor(s / 60), h = Math.floor(m / 60), rest = Math.round((s - m * 60) * 10) / 10;
  return h >= 2 ? `${some(h, 'hour')}${m % 60 > 0 ? ` and ${some(m % 60, 'minute')}` : ''}` : `${some(m, 'minute')}${rest > 0 ? ` and ${some(rest, 'second')}` : ''}`;
};
const metres = (n: number): string => (n < 1 && n > 0 ? some(Math.round(n * 100), 'centimetre') : some(Math.round(n * 10) / 10, 'metre'));
/** Width, height and depth, the way a carpenter would say it. */
const measure = ([w, h, d]: readonly number[]): string => {
  const [a = 0, c = 0, e = 0] = [w, h, d], cm = a < 1 && c < 1 && e < 1, at = (n: number): number => (cm ? Math.round(n * 100) : Math.round(n * 10) / 10), plain = [a, c, e].every((n) => Number.isInteger(at(n)) && at(n) <= 12), k = (n: number): string => (plain ? num(at(n)) : String(at(n))), unit = `${cm ? 'centimetre' : 'metre'}${at(a) === 1 ? '' : 's'}`;
  return a === e ? `${k(a)} ${unit} across and ${k(c)} high` : `${k(a)} ${unit} by ${k(e)}, and ${k(c)} high`;
};
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const way = (x: number, z: number): string => WINDS[Math.floor((bearing(Math.round(x * 1000), Math.round(z * 1000)) + 64) / 128) % 8] as string;
const far = (x: number, z: number): number => Math.round(dist(0, 0, Math.round(x * 1000), Math.round(z * 1000)) / 100) / 10;
const pair = (v: Val | undefined): readonly [number, number] | undefined => { if (!Array.isArray(v)) return undefined; const [x, z] = v as readonly Val[]; return typeof x === 'number' && typeof z === 'number' ? [x, z] : undefined; };
const mapOf = (v: Val | undefined): Readonly<Record<string, Val>> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) && !isRef(v) ? v as Readonly<Record<string, Val>> : undefined);
const COLOURS: readonly (readonly [string, number, number, number])[] = [
  ['black', 18, 18, 22], ['soot', 48, 46, 50], ['slate', 98, 110, 124], ['grey', 140, 138, 136], ['pale grey', 188, 188, 186], ['white', 240, 238, 232], ['cream', 232, 220, 192], ['sand', 206, 186, 146], ['straw', 206, 172, 86],
  ['gold', 255, 206, 110], ['amber', 230, 150, 60], ['orange', 255, 132, 48], ['rust', 168, 84, 54], ['red', 214, 52, 44], ['wine', 116, 40, 52], ['rose', 214, 132, 146], ['plum', 98, 62, 96], ['violet', 160, 100, 220],
  ['ink blue', 28, 40, 66], ['blue', 78, 124, 190], ['sky blue', 150, 184, 206], ['ice', 206, 228, 232], ['teal', 62, 112, 120], ['sea green', 140, 206, 200], ['green', 90, 140, 82], ['bright green', 100, 220, 130], ['moss', 104, 116, 66],
  ['umber', 72, 58, 48], ['brown', 112, 80, 54], ['tan', 166, 132, 100],
];
const colour = (v: Val | undefined): string | undefined => {
  if (typeof v === 'string') return v;
  if (!Array.isArray(v) || v.length !== 3 || !(v as readonly Val[]).every((x) => typeof x === 'number')) return undefined;
  const [r, g, u] = v as unknown as readonly [number, number, number], off = (c: readonly [string, number, number, number]): number => (c[1] - r) * (c[1] - r) + (c[2] - g) * (c[2] - g) + (c[3] - u) * (c[3] - u);
  return COLOURS.reduce((x, y) => (off(y) < off(x) ? y : x))[0];
};
const label = (p: string): string => PREDICATES.get(p)?.label ?? p.replace(/-/g, ' ');
/** In what part somebody was there: "the one who poured" is set off by a comma, and "lit it" is put in brackets. */
const aside = (as: string): string => (LITTLE.has((/^[A-Za-z]+/.exec(as)?.[0] ?? '').toLowerCase()) || !/^[a-z]/.test(as) ? `, ${as}` : ` (${as})`);
const LINK = /\[\[([a-z0-9@][a-z0-9:_~.-]{0,119})(?:\|([^\][]*))?\]\]/g;
const RANK: ReadonlyMap<string, number> = new Map([...PREDICATES.keys()].map((p, i) => [p, i]));
const rank = (p: string): number => RANK.get(p) ?? RANK.size;

/** Whoever or whatever a sentence is about, and when. */
interface X {
  /** The one spoken of, or a pronoun; of them; and them when something is done to them. */
  readonly s: Bits; readonly own: Bits; readonly them: Bits; readonly many: boolean;
  /** now: it holds. since: it has held from some year and still does. past: it is over. */
  readonly tense: 'now' | 'since' | 'past';
  /** " from 455 to 489", or nothing. */
  readonly years: string;
}
const verb = (x: Pick<X, 'many' | 'tense'>, third: string, base: string, past: string, done = past): string => (x.tense === 'past' ? past : x.tense === 'since' ? `${x.many ? 'have' : 'has'} ${done}` : x.many ? base : third);
const is = (x: Pick<X, 'many' | 'tense'>): string => (x.tense === 'past' ? (x.many ? 'were' : 'was') : x.tense === 'since' ? (x.many ? 'have been' : 'has been') : x.many ? 'are' : 'is');
const has = (x: Pick<X, 'many' | 'tense'>): string => verb(x, 'has', 'have', 'had');

// ── the scribe ──────────────────────────────────────────────────────────────────────────

/** One reader of one world: what is written, in whose telling, by which calendar. */
class Scribe {
  readonly now: number;
  /** In whose telling: theirs, then that of what they are one of, then of where they live and what that is within. Empty: nobody's in particular. */
  readonly eyes: readonly Id[];
  readonly rivals = new Map<string, readonly string[]>();
  readonly quarrels = new Map<string, readonly string[]>();
  /** Questions that somebody somewhere has answered with a number. */
  readonly counted: ReadonlySet<string>;
  private readonly called = new Map<Id, string>();
  private readonly years: { readonly id: Id; readonly zero: number } | null;
  constructor(readonly world: World, readonly view: View, readonly canon: Canon, readonly telling?: Id) {
    this.now = world.year;
    this.counted = new Set(view.facts.filter((f) => typeof f.o === 'number').map((f) => f.p));
    this.eyes = telling === undefined ? [] : this.chain(inside(view).find(telling));
    const clash = new Map<string, Set<string>>(), all = new Map<string, Set<string>>(), put = (m: Map<string, Set<string>>, k: string, x: string): void => { const s = m.get(k); if (s) s.add(x); else m.set(k, new Set([x])); };
    for (const p of view.paradoxes) {
      if (p.soft) continue;
      const fs = p.facts.flatMap((k) => view.fact(k) ?? []);
      for (const f of fs) put(all, f.k, p.id);
      if (p.kind !== 'time' && p.kind !== 'cycle') for (const f of fs) for (const g of fs) if (f !== g && f.s === g.s && f.p === g.p && f.in === g.in && f.m === 'Asserted' && g.m === 'Asserted' && world.functional.has(f.p) && overlap(f.t, g.t) && !sameVal(f.o, g.o)) put(clash, f.k, g.k);
    }
    for (const [k, s] of clash) this.rivals.set(k, [...s].sort(by));
    for (const [k, s] of all) this.quarrels.set(k, [...s].sort(by));
    this.years = this.calendar(this.eyes) ?? this.calendar([WORLD]);
  }
  private chain(who: Id): readonly Id[] {
    const out: Id[] = [], ends = (s: Id, p: string): readonly Id[] => this.view.of(s, p).filter((f) => f.m === 'Asserted' && f.in === undefined && isRef(f.o)).map((f) => (f.o as { readonly ref: Id }).ref), add = (ids: readonly Id[]): void => { for (const x of ids) if (!out.includes(x)) out.push(x); };
    add([who]);
    for (let i = 0; i < out.length; i++) add(ends(out[i] as Id, 'member'));
    const n = out.length;
    for (let i = 0; i < n; i++) add([...ends(out[i] as Id, 'lives'), ...ends(out[i] as Id, 'within')]);
    for (let i = n; i < out.length; i++) add(ends(out[i] as Id, 'within'));
    return out;
  }
  focus(k: string): number { return this.canon.get(k)?.focus ?? 0; }
  /** The nearest to the front of the mind. */
  top(fs: readonly Fact[]): Fact | undefined { return [...fs].sort((x, y) => this.focus(y.k) - this.focus(x.k) || by(x.k, y.k))[0]; }
  /** The one answer to a question, in this telling; if nobody is sure, then what somebody supposes. */
  said(s: Id, p: string): Fact | undefined {
    const fs = this.view.of(s, p).filter((f) => f.m !== 'Counterfactual');
    for (const m of ['Asserted', 'Hypothetical'] as const) for (const c of [...this.eyes, undefined]) { const f = this.top(fs.filter((x) => x.m === m && x.in === c)); if (f) return f; }
    return undefined;
  }
  kind(id: Id): string { const o = this.said(id, 'kind')?.o; return typeof o === 'string' ? o : ''; }
  /** As a heading has it. */
  title(id: Id): string {
    let n = this.called.get(id);
    if (n === undefined) { const o = this.said(id, 'name')?.o; this.called.set(id, n = typeof o === 'string' && o.trim() !== '' ? o.trim() : id === WORLD ? 'This world' : cap(inside(this.view).words.name(id))); }
    return n;
  }
  /** As a sentence has it. */
  name(id: Id): Bit { return id === WORLD && this.said(id, 'name') === undefined ? 'this world' : { id, as: this.running(id) }; }
  /** Salt and lamp oil are not names, whatever their headings look like; and what a deed or a story is called is quoted, since it may be a sentence. */
  private running(id: Id): string { const t = this.title(id), k = this.kind(id); return (k === 'good' || k === 'species') && /^[A-Z][a-z]+(?:,? [a-z-]+)*$/.test(t) ? t.toLowerCase() : k === 'deed' || k === 'thread' || k === 'law' || (k === 'event' && !/^(?:the|an?) /i.test(t) && / [a-z]+s\b/.test(t)) ? `“${t}”` : t.replace(/^(The|A|An) (?=\S)/, (w) => w.toLowerCase()); }
  /** What someone wrote, with the names in it made into links. */
  prose(text: string): Bits {
    const out: Bit[] = [];
    let at = 0;
    for (const m of text.matchAll(LINK)) { const id = inside(this.view).find(m[1] as string); if (m.index > at) out.push(text.slice(at, m.index)); out.push({ id, as: m[2] ?? flat([this.name(id)]) }); at = m.index + m[0].length; }
    if (at < text.length || out.length === 0) out.push(text.slice(at));
    return out;
  }
  quote(text: string): Bits { return b('“', this.prose(text.trim()), '”'); }
  /** Any value in words. */
  value(v: Val, deep = 0): Bits {
    if (v === null) return ['nothing'];
    if (typeof v === 'boolean') return [v ? 'yes' : 'no'];
    if (typeof v === 'number') return [String(v)];
    if (typeof v === 'string') return this.prose(v);
    if (isRef(v)) { const as = asOf(v); return as === undefined ? [this.name(v.ref)] : [this.name(v.ref), aside(as)]; }
    if (Array.isArray(v)) return (v as readonly Val[]).length === 0 ? ['nothing'] : and((v as readonly Val[]).map((x) => this.value(x, deep + 1)));
    const o = v as Readonly<Record<string, Val>>, keys = Object.keys(o).sort(by);
    return keys.length === 0 ? ['nothing'] : semis(keys.map((k) => b(`${k.replace(/[-_]/g, ' ')} `, this.value(o[k] as Val, deep + 1))));
  }
  /** Whether its name is the name of several. */
  many(id: Id): boolean {
    const k = this.kind(id), last = /(\S+)$/.exec(this.title(id).replace(/ (?:of|at|in|on|by|with|from|for|to|under|outside|inside|within|without|above|below)(?: .*)?$/, ''))?.[1] ?? '';
    return k === 'people' || (k === 'faction' && /(?:folk|men|people)$/i.test(last)) || ((['good', 'species'].includes(k) || (['faction', 'site', 'thing', 'place', 'region', 'faith'].includes(k) && /^the /i.test(this.title(id)))) && /[^suiaos']s$/i.test(last) && !/^(?:news|thanks)$/.test(last));
  }
  /** It, by name or by a pronoun, at the time a claim speaks of. */
  about(id: Id, t?: Span, named = true, over = this.gone(id)): X {
    const crowd = this.many(id), they = crowd || ['person', 'god', 'faction'].includes(this.kind(id)), n = this.name(id);
    return {
      s: named ? [n] : [they ? 'they' : 'it'], them: named ? [n] : [they ? 'them' : 'it'], own: named ? [n, flat([n]).endsWith('s') ? "'" : "'s"] : [they ? 'their' : 'its'],
      many: named ? crowd : they, tense: this.tense(t, over), years: this.spell(t),
    };
  }
  /** Notes that run on come last in a list. */
  long(f: Fact): boolean { return /[.!?] /.test(asOf(f.o) ?? ''); }
  sortable(f: Fact): string { return typeof f.o === 'string' && /^in return/i.test(f.o) ? '\uffff' : isRef(f.o) ? this.title(f.o.ref).replace(/^(?:the|an?) /i, '').toLowerCase() : canonical(f.o); }
  ref(v: Val): Bits { return isRef(v) ? [this.name(v.ref)] : this.value(v); }

  // Years. A calendar says which year of the world is its year one; one that begins at nought counts as the world does.
  private calendar(of: readonly Id[]): { readonly id: Id; readonly zero: number } | null {
    for (const s of of) {
      const f = this.top(this.view.of(s, 'counts-by').filter((x) => x.m === 'Asserted' && x.in === undefined));
      if (!f || !isRef(f.o)) continue;
      const z = this.top(this.view.of(f.o.ref, 'zero').filter((x) => x.m === 'Asserted' && typeof x.o === 'number'))?.o;
      return { id: f.o.ref, zero: typeof z === 'number' && z !== 0 ? z : 1 };
    }
    return null;
  }
  /** A year in the calendar this book is written by, or in that of whoever is speaking, named. */
  year(y: number, speaker?: Id): string {
    const theirs = speaker === undefined || this.eyes.includes(speaker) ? null : this.calendar([speaker]), c = theirs && theirs.id !== this.years?.id ? theirs : null, n = y - ((c ?? this.years)?.zero ?? 1) + 1;
    return `${n < 1 ? `${1 - n} before the count` : n < 100 && Number.isInteger(n) ? `the year ${n}` : String(n)}${c ? ` by ${flat([this.name(c.id)])}` : ''}`;
  }
  get countedBy(): Id | null { return this.years?.id ?? null; }
  spell(t: Span | undefined, speaker?: Id): string {
    if (!t) return '';
    const [from, to] = t, y = (n: number): string => this.year(n, speaker);
    if (from === null) return to === null ? '' : ` until ${y(to)}`;
    return to === null ? (from <= this.now ? ` since ${y(from)}` : ` from ${y(from)} on`) : to === from + 1 ? ` in ${y(from)}` : ` from ${y(from)} to ${y(to)}`;
  }
  tense(t: Span | undefined, gone: boolean): X['tense'] {
    if (!t) return gone ? 'past' : 'now';
    return t[1] !== null && t[1] <= this.now ? 'past' : t[0] !== null && t[1] === null && t[0] <= this.now ? 'since' : 'now';
  }
  /** Whether it is over: dead, fallen, or an event. */
  gone(id: Id): boolean {
    if (this.kind(id) === 'event') return true;
    const ends = [...this.view.of(id, 'died'), ...this.view.of(id, 'fell')].filter((f) => f.m === 'Asserted' && (f.in === undefined || this.eyes.includes(f.in)) && typeof f.o === 'number');
    return ends.length > 0 && ends.every((f) => (f.o as number) <= this.now);
  }
  /** "In Karrow, " or "According to the Roll of Vigil, ". */
  scope(id: Id, of: Id): Bits { return id === of ? ['By their own account, '] : id === WORLD ? ['Here, '] : ['place', 'region'].includes(this.kind(id)) ? ['In ', this.name(id), ', '] : ['According to ', this.name(id), ', ']; }

  /** Puts a sentence together: a capital, a full stop, and where its links are. */
  line(bits: Bits, facts: readonly Fact[], o: { readonly m?: Modal; readonly in?: Id; readonly of?: readonly Fact[] } = {}): Sentence {
    const links: { from: number; to: number; id: Id }[] = [];
    let text = '';
    for (const x of bits) if (typeof x === 'string') text += x; else { links.push({ from: text.length, to: text.length + x.as.length, id: x.id }); text += x.as; }
    const start = /^[“"'(*]*/.exec(text)?.[0].length ?? 0;
    text = text.slice(0, start) + text.slice(start, start + 1).toUpperCase() + text.slice(start + 1);
    if (!ended(text)) text = `${text.replace(/[\s,;:]+$/, '')}.`;
    const keys = [...new Set(facts.map((f) => f.k))], of = o.of ?? facts;
    return { text, facts: keys, m: o.m ?? 'Asserted', focus: of.reduce((n, f) => Math.min(n, this.focus(f.k)), 1000), ...(o.in !== undefined ? { in: o.in } : {}), links: links.filter((l) => l.to <= text.length), disputed: keys.some((k) => this.quarrels.has(k)) };
  }
}

// ── patterns in words ───────────────────────────────────────────────────────────────────

const LABELS: Readonly<Record<string, string>> = { 'many': 'number', 'says': 'account', 'called': 'other name', 'owner': 'owner', 'vouched': 'names behind it', 'bears': 'writing', 'tells': 'words', 'wants': 'wish', 'knows': 'acquaintance', 'owes': 'debt', 'carrying': 'load', 'within': 'place' };
const noun = (p: string): string => LABELS[p] ?? label(p);
const DONE: Readonly<Record<string, string>> = { look: 'looked closely', talk: 'talked to', vouch: 'given your word', hold: 'held a moment', cross: 'crossed over', settle: 'settled a dispute', converge: 'brought two histories together', keep: 'kept what you did' };
/** Says conditions and effects of a deed as somebody would who had never seen a pattern. */
class Patterns {
  /** What is known of the things nobody has named: "a jar", for ?j. */
  private readonly nouns = new Map<string, string>();
  /** Named once already: from then on it is "the jar". */
  private readonly met = new Set<string>();
  /** What {it} is called in words said aloud. */
  private it = 'the thing';
  /** It is a person. */
  private they = false;
  /** `known`: conditions already told, so that what they named can be spoken of again. */
  constructor(private readonly q: Scribe, conds: readonly Cond[] = [], known: readonly Cond[] = []) { this.learn(known); for (const c of known) this.cond(c); this.learn(conds); }
  private learn(conds: readonly Cond[]): void {
    for (const c of conds) if (isTriple(c) && (c[1] === 'form' || c[1] === 'kind') && typeof c[2] === 'string' && !c[2].startsWith('?')) {
      if (c[0] === '?it') { this.they = c[2] === 'person'; this.it = this.they ? 'that person' : `the ${c[2]}`; }
      else if (c[0].startsWith('?') && c[0] !== '?me') this.nouns.set(c[0], an(c[2]));
    }
  }
  /** One thing: {ref}, an id, a form, or something that varies. */
  thing(v: Val): Bits {
    const s = isRef(v) ? v.ref : typeof v === 'string' ? v : null;
    if (s === null) return this.q.value(v);
    if (s === '?it') return [this.they ? 'them' : 'it'];
    if (s === '?me') return ['you'];
    if (s === '?place') return ['the place'];
    if (s === '?made') return ['the new thing'];
    if (s.startsWith('?')) { const n = this.nouns.get(s) ?? (s === '?who' ? 'somebody' : s === '?other' ? 'something else' : /^\?[a-z]{3,}$/.test(s) ? an(s.slice(1)) : undefined), again = this.met.has(s); this.met.add(s); return [again ? n?.replace(/^an? /, 'the ').replace(/^somebody$/, 'them') ?? 'that' : n ?? 'something']; }
    if (isRef(v) || this.q.view.of(s).length > 0) return [this.q.name(s)];
    return [FORM.has(s) ? an(s) : s];
  }
  /** The same, as what does something and not as what it is done to. */
  private doer(s: string): Bits { const t = this.thing(s); return t[0] === 'them' ? ['they'] : t; }
  private aloud(say: string): Bits { return this.q.quote(cap(say.replace(/\{it\}/g, this.it).replace(/\{me\}/g, 'you'))); }
  private whose(s: string): Bits { return s === '?it' ? [this.they ? 'their' : 'its'] : s === '?me' ? ['your'] : [possessive(flat(this.thing(s)))]; }
  /** A thing nobody has named is known afterwards by the question it answered: "it has a flame", and then "the flame". */
  private call(v: Val, by1: string): void { if (typeof v === 'string' && /^\?[a-z]{1,2}$/.test(v) && !this.nouns.has(v)) { this.nouns.set(v, an(by1)); this.met.add(v); } }
  private free(v: Val): boolean { return typeof v === 'string' && /^\?[a-z]{1,2}$/.test(v) && !['?it', '?me'].includes(v) && !this.nouns.has(v); }
  /** You, or they: whatever takes a plain verb. */
  private you(s: string): boolean { return s === '?me' || (s === '?it' && this.they) || (s === '?who' && this.met.has(s)); }
  private deed(o: Val): Bits {
    const s = typeof o === 'string' ? o : isRef(o) ? o.ref : '', at = s.indexOf(':'), id = this.q.view.of(s).length > 0 || at < 0 ? s : s.slice(0, at), on = id === s ? '' : s.slice(at + 1);
    if (Object.hasOwn(DONE, id)) return id === 'talk' ? b('talked to ', on === '' ? 'someone' : this.thing(on)) : [DONE[id] as string];
    return b('done ', this.q.name(id), on === '' ? '' : b(' to ', this.thing(on)));
  }
  cond(c: Cond, not = false): Bits {
    const no = not ? ' not' : '';
    if (isTriple(c)) {
      const [s, p, o] = c, you = this.you(s), am = you ? 'are' : 'is', S = this.doer(s), free = this.free(o), O = free ? ['something'] : this.thing(o), words = label(p), first = words.split(' ')[0] ?? words, tail = words.slice(first.length);
      switch (p) {
        case 'state': if (free) { this.call(o, 'state'); return b(S, ` ${am} one way or another`); } return b(S, ` ${am}${no} `, O);
        case 'form': case 'kind': return b(S, ` ${am}${no} `, typeof o === 'string' ? an(o) : O);
        case 'stuff': return b(S, ` ${am}${no} made of `, O);
        case 'within': return b(S, ` ${am}${no} in `, O);
        case 'carrying': return b(S, ` ${am}${no} carrying `, O);
        case 'called': return b(S, ` ${am}${no} called `, O);
        case 'member': return b(S, ` ${am}${no} one of `, O);
        case 'vouched': return b(O, flat(O) === 'you' ? (not ? ' do not stand behind ' : ' stand behind ') : not ? ' does not stand behind ' : ' stands behind ', S);
        case 'did': return b(S, you ? ' have' : ' has', no, ' ', this.deed(o));
        case 'carried': return b(S, ` ${am}${o === true ? no : not ? '' : ' not'} light enough to carry`);
        default:
          if (typeof o === 'boolean') return b(S, yesNo(p, o !== not, you));
          if (MODAL.test(first)) return words === 'will not' ? b(S, you ? ' have' : ' has', not ? ' not' : '', ' forsworn ', O) : b(not ? 'it is not so that ' : '', S, ` ${words} `, O);
          if (typeof o === 'number') return b(S, ` ${you ? 'have' : 'has'}${no} ${num(o)} ${noun(p)}`);
          if (free && WHEN.test(first)) { this.met.add(o as string); return b(S, ` ${you ? 'have' : 'has'} ${not ? 'nothing' : 'something'} to show ${words}`); }
          if (free && this.q.counted.has(p)) { this.call(o, noun(p)); return b(S, ` ${you ? 'have' : 'has'} ${not ? 'no' : 'some'} ${noun(p)}`); }
          if (verbal(first) && tail !== '' && joining(tail) !== ' ' && free) { this.call(o, tail.trim()); return b(S, not ? ` ${you ? 'do' : 'does'} not ${root(first)}${tail}` : ` ${you ? root(first) : first}${tail}`); }
          if (free) this.met.add(o as string);
          if (verbal(first) && !Object.hasOwn(LABELS, p)) return b(S, not ? ` ${you ? 'do' : 'does'} not ${root(first)}${tail}` : ` ${you ? root(first) : first}${tail}`, joining(tail), O);
          if (DONE_TO.test(words)) return b(S, ` ${you ? 'have' : 'has'}${no} ${words} `, O);
          if (free) this.call(o, noun(p));
          if (free) return b(S, not ? ` ${you ? 'have' : 'has'} no ` : ` ${you ? 'have' : 'has'} `, not || /s$/.test(noun(p)) ? noun(p) : an(noun(p)));
          return b(this.whose(s), ` ${noun(p)} is${no} `, O);
      }
    }
    if ('not' in c) return this.cond(c.not, !not);
    if ('any' in c) return and(c.any.map((x) => this.cond(x, not)), ', ', not ? ' and ' : ' or ');
    if ('atLeast' in c || 'atMost' in c) {
      const least = 'atLeast' in c, [s, p, n] = least ? c.atLeast : (c as { readonly atMost: readonly [string, string, number] }).atMost, have = this.you(s) ? 'have' : 'has', S = this.doer(s), k = not ? (least ? n - 1 : n + 1) : n, up = least !== not;
      if (p === 'vouched') return up ? b(k === 1 ? 'somebody stands behind ' : `at least ${num(k)} stand behind `, S) : b(k <= 0 ? 'nobody stands behind ' : `no more than ${num(k)} ${k === 1 ? 'stands' : 'stand'} behind `, S);
      if (DONE_TO.test(label(p))) return up ? b(S, ` ${have} ${label(p)} ${k === 1 ? 'something' : `at least ${num(k)} things`}`) : b(S, ` ${have} ${label(p)} ${k <= 0 ? 'nothing' : `no more than ${some(k, 'thing')}`}`);
      if (p === 'many') return up ? b('there is ', k === 1 ? 'some' : `at least ${num(k)}`, ' left of ', S) : b('there is ', k <= 0 ? 'none' : `no more than ${num(k)}`, ' left of ', S);
      return up ? b(S, ` ${have} ${k === 1 ? 'some' : `at least ${num(k)}`} ${noun(p)}`) : b(S, ` ${have} ${k <= 0 ? 'no' : `no more than ${num(k)}`} ${noun(p)}`);
    }
    if ('near' in c) return b(this.doer(c.near[0]), ` ${this.you(c.near[0]) ? 'are' : 'is'}${no} within ${metres(c.near[2])} of `, this.thing(c.near[1]));
    if ('has' in c) return b(`you are${no} carrying `, this.thing(c.has));
    if ('same' in c) return b(this.doer(c.same[0]), ` ${this.you(c.same[0]) ? 'are' : 'is'}${no} `, this.thing(c.same[1]));
    if ('sheltered' in c) return b(this.thing(c.sheltered), ` ${this.you(c.sheltered) ? 'are' : 'is'}${no} under a roof`);
    if ('hour' in c) return [`it is${no} between ${clock(c.hour[0] / 1000)} and ${clock(c.hour[1] / 1000)}`];
    return [`the tide is${no} ${c.tide}`];
  }
  conds(cs: readonly Cond[]): Bits { return and(cs.filter((c) => !(isTriple(c) && this.nouns.has(c[0]) && (c[1] === 'form' || c[1] === 'kind'))).map((c) => this.cond(c))); }
  /** What a deed can be done to: "a lamp that is out and within three metres of the oil cask". */
  target(cs: readonly Cond[]): Bits {
    const same = cs.find((c) => 'same' in c && c.same.includes('?it')) as { readonly same: readonly [string, string] } | undefined;
    if (same && cs.length === 1) return this.thing(same.same[0] === '?it' ? same.same[1] : same.same[0]);
    const what = cs.find((c) => isTriple(c) && c[0] === '?it' && (c[1] === 'form' || c[1] === 'kind') && typeof c[2] === 'string') as readonly [string, string, string] | undefined, rest = cs.filter((c) => c !== what);
    // "A person who waits", but afterwards "they wait".
    const they = this.they;
    this.they = false;
    const its: Bits[] = [], left: Cond[] = [];
    for (const c of rest) {
      const met = [...this.met], x = this.cond(c);
      if (x[0] === 'it' && typeof x[1] === 'string') { its.push(b(x[1].slice(1), x.slice(2))); continue; }
      left.push(c); this.met.clear();
      for (const m of met) this.met.add(m);
    }
    this.they = they;
    const other = left.map((c) => this.cond(c));
    return b(what ? an(what[2]) : 'anything', its.length > 0 ? b(what?.[2] === 'person' ? ' who ' : ' that ', and(its)) : '', other.length > 0 ? b(its.length > 0 ? ', so long as ' : ', so long as ', and(other)) : '');
  }
  effect(e: Effect): Bits {
    if ('set' in e || 'also' in e) {
      const [s, p, o] = 'set' in e ? e.set : e.also, you = this.you(s), S = this.doer(s), O = this.thing(o), w = mapOf(o), says = w?.['says'] ?? w?.['text'];
      if (p === 'state') return o === 'out' ? b(S, you ? ' go out' : ' goes out') : b(S, you ? ' become ' : ' becomes ', O);
      if (p === 'vouched') return b(O, flat(O) === 'you' ? ' stand behind ' : ' stands behind ', S);
      if (p === 'called') return b(S, you ? ' are called ' : ' is called ', O);
      if (p === 'owes') return b(S, you ? ' owe ' : ' owes ', O);
      if (typeof says === 'string') return b(S, p === 'wants' ? ' comes to want something: ' : ' has something new to say: ', this.q.quote(says));
      if (typeof o === 'boolean') return b('from then on ', S, yesNo(p, o, you));
      if (p === 'word' && typeof o === 'number') return b(S, ` may stand behind ${num(o)} things at once`);
      if (typeof o === 'string' && o.split(' ').length > 3) return b(this.whose(s), ` ${noun(p)} becomes this: “`, this.q.prose(o), '”');
      const words = label(p), first = words.split(' ')[0] ?? words, tail = words.slice(first.length);
      if (typeof o === 'number' && verbal(first)) return b(S, ` ${you ? 'have' : 'has'} ${num(o)} ${noun(p)}`);
      if (verbal(first) && !Object.hasOwn(LABELS, p)) return b(S, ` ${you ? root(first) : first}${tail}`, joining(tail), O);
      if (DONE_TO.test(words)) return b(S, ` ${you ? 'have' : 'has'} ${words} `, O);
      return 'set' in e ? b(this.whose(s), ` ${noun(p)} becomes `, O) : b(O, ' is added to ', this.whose(s), ` ${noun(p)}`);
    }
    if ('drop' in e) {
      const [s, p, o] = e.drop, you = this.you(s), S = this.doer(s);
      if (p === 'vouched') return o === undefined ? b('every name comes off ', S) : b(this.thing(o), flat(this.thing(o)) === 'you' ? ' take your name off ' : ' no longer stands behind ', S);
      const first = label(p).split(' ')[0] ?? '';
      if (verbal(first) && !Object.hasOwn(LABELS, p)) return b(S, ` no longer ${you ? label(p).replace(first, root(first)) : label(p)}`, joining(label(p).slice(first.length)) === ' ' && o !== undefined ? b(' ', this.thing(o)) : '');
      if (DONE_TO.test(first)) return b(S, ` ${you ? 'are' : 'is'} no longer ${label(p)}`);
      return o === undefined || (typeof o === 'string' && o.startsWith('?')) ? b(S, you ? ' lose your ' : ' loses its ', noun(p)) : b(this.thing(o), ' is taken from ', this.whose(s), ` ${noun(p)}`);
    }
    if ('add' in e) { const [s, p, n] = e.add, you = this.you(s), S = this.doer(s); return p === 'many' ? b('there is ', num(Math.abs(n)), n < 0 ? ' less of ' : ' more of ', S) : b(S, you ? (n < 0 ? ' lose ' : ' gain ') : n < 0 ? ' loses ' : ' gains ', num(Math.abs(n)), ' of ', this.whose(s), ` ${noun(p)}`); }
    if ('take' in e) return b('you pick up ', this.thing(e.take));
    if ('give' in e) return b(this.thing(e.give[0]), ' passes to ', this.thing(e.give[1]));
    if ('make' in e) return [`there is something new, ${e.make.name === undefined ? an(e.make.form ?? e.make.kind) : `“${e.make.name}”`}`];
    if ('gone' in e) return b(this.thing(e.gone), ' is used up');
    if ('say' in e) return b('this is heard: ', this.aloud(e.say));
    if ('chance' in e) return b(`${odds(e.chance.in1000)}, `, this.effects(e.chance.then), e.chance.else && e.chance.else.length > 0 ? b('; otherwise ', this.effects(e.chance.else)) : '');
    return ['it reaches out of this world'];
  }
  /** Several wishes come to one person, or several sayings, are told once. */
  private gathered(es: readonly Effect[]): readonly Bits[] {
    const out: Bits[] = [], met = new Set<string>(), key = (e: Effect): string => { const t = 'also' in e ? e.also : 'set' in e ? e.set : undefined, m = mapOf(t?.[2]); return t && (t[1] === 'wants' || t[1] === 'tells') && typeof (m?.['says'] ?? m?.['text']) === 'string' ? `${t[0]} ${t[1]}` : ''; };
    for (const e of es) {
      const k = key(e), same = k === '' ? [] : es.filter((x) => key(x) === k);
      if (same.length < 2) out.push(this.effect(e));
      else if (!met.has(k)) { met.add(k); const [who, p] = k.split(' ') as [string, string]; out.push(b(this.thing(who), p === 'wants' ? ' comes to want these things: ' : ' has these things to say: ', and(same.map((x) => { const m = mapOf(('also' in x ? x.also : 'set' in x ? x.set : ['', '', null])[2]); return this.q.quote(String(m?.['says'] ?? m?.['text'])); })))); }
    }
    return out;
  }
  /** What is said aloud comes last, as what it all happens to the sound of. */
  effects(es: readonly Effect[]): Bits {
    const heard = es.flatMap((e) => ('say' in e ? [this.aloud(e.say)] : [])), done = this.gathered(es.filter((e) => !('say' in e))), runs = done.some((d) => /[“,;]/.test(flat(d)));
    return done.length === 0 ? (heard.length === 0 ? ['nothing changes'] : b('this is heard: ', and(heard))) : b(runs ? semis(done) : and(done), heard.length > 0 ? b(', with the words ', and(heard)) : '');
  }
}
const odds = (n: number): string => { for (let k = 2; k <= 12; k++) if (Math.abs(n * k - 1000) <= k) return `one time in ${num(k)}`; return `${num(Math.round(n / 100))} times in ten`; };
const clock = (day: number): string => { const m = Math.round(day * 1440) % 1440; return `${Math.floor(m / 60)}.${String(m % 60).padStart(2, '0')}`; };

// ── a sentence for every predicate ──────────────────────────────────────────────────────

type Clause = (x: X, f: Fact, q: Scribe, all: readonly Fact[], i: number) => Bits;
const objs = (all: readonly Fact[], q: Scribe): Bits => { const xs = all.map((f) => q.value(f.o)); return all.some((f) => asOf(f.o) !== undefined) && xs.length > 1 && xs.some((x) => flat(x).includes(',')) ? semis(xs) : names(xs); };
const str = (f: Fact): string => (typeof f.o === 'string' ? f.o.trim() : '');
/** A text that may be a clause ("That we are owed"), a phrase, or whole sentences of its own. */
const thatOr = (f: Fact, q: Scribe, clause: Bits, colon: Bits): Bits => { const t = str(f); return t === '' ? b(colon, q.value(f.o)) : /^(?:that|to) /i.test(t) ? b(clause, q.prose(low(t))) : b(colon, q.prose(after(t))); };
const amount = (f: Fact): number => (typeof f.o === 'number' ? f.o : NaN);
const plainly = (third: string, base: string, past: string, done = past): Clause => (x, _f, q, all) => b(x.s, ` ${verb(x, third, base, past, done)} `, objs(all, q), x.years);
/** One of these at a time; the rest are said together where they can be. */
const EACH: ReadonlySet<string> = new Set(['says', 'custom', 'believes', 'fears', 'needs', 'asks-of', 'wants', 'tells', 'worth', 'mood', 'burden', 'credit']);
const own = (f: Fact, k: string): Bits | null => { const v = typeof f.o === 'string' ? f.o : mapOf(f.o)?.[k]; return typeof v === 'string' && v.trim() !== '' ? [v.trim()] : null; };

const SAID: Readonly<Record<string, Clause>> = {
  'kind': (x, f, q) => b(x.s, ` ${is(x)} `, typeof f.o === 'string' ? an(f.o) : q.value(f.o), x.years),
  'name': (x, f, q) => b(x.own, x.tense === 'past' ? ' name was ' : ' name is ', q.value(f.o), x.years),
  'says': (_x, f, q) => q.value(f.o),
  'called': (x, _f, q, all) => b(x.s, ` ${is(x)} also called `, all.some((f) => /[,.?!;]/.test(str(f))) ? and(all.map((f) => q.quote(str(f)))) : objs(all, q), x.years),
  'part-of': (x, _f, q, all) => b(x.s, ` ${is(x)} part of `, objs(all, q), x.years),
  'inversion': (_x, f, q) => q.value(f.o),
  'question': (x, f, q) => b('What ', x.s, ' keeps asking: ', q.value(f.o)),
  'tone': (x, f, q) => (/^like /i.test(str(f)) ? b(x.s, ' should read like ', q.prose(str(f).slice(5))) : b(x.own, ' tone is ', q.prose(str(f).slice(0, 1).toLowerCase() + str(f).slice(1)))),
  'now': (_x, f, q) => ['It is now ', typeof f.o === 'number' ? q.year(f.o, f.in) : flat(q.value(f.o)), ...(q.countedBy && typeof f.o === 'number' ? [' by ', q.name(q.countedBy)] : [])],
  'day': (_x, f) => (amount(f) === 0 ? ['The sun does not move'] : [`From one dawn to the next is ${duration(amount(f))}`]),
  'hour': (_x, f) => [`It is ${clock(amount(f) / 24)} when you arrive`],
  'tide': (x, f, q) => { const t = mapOf(f.o), r = t?.['rise'], s = t?.['seconds']; return typeof r === 'number' && typeof s === 'number' ? [`The sea rises ${metres(r)} and goes out again every ${duration(s)}`] : b(x.own, ' tide: ', q.value(f.o)); },
  'light': (_x, f) => (amount(f) === 0 ? ['Light arrives at once'] : [`Light goes at ${metres(amount(f))} a second${amount(f) * 1000 < RUN * TICKS ? ', which is slower than you can run' : ''}`]),
  'firm': (_x, f) => (amount(f) === 0 ? ['A thing bears weight whether or not anyone will swear to it'] : [`A thing bears weight when ${amount(f) === 1 ? 'somebody swears' : `${num(amount(f))} people swear`} to it, and not before`]),
  'word': (x, f) => b(f.s === WORLD ? 'One person' : x.s, amount(f) === 0 ? ' may stand behind as many things as they like' : ` may stand behind ${some(amount(f), 'thing')} at a time`),
  'fade': (_x, f) => (amount(f) === 0 ? ['A trail once walked stays'] : [`A trail nobody walks loses a footfall every ${duration(amount(f))}`]),
  'weather': (_x, f, q) => { const w: Readonly<Record<string, string>> = { clear: 'The sky is clear', mist: 'There is mist', rain: 'It is raining', ash: 'Ash is falling', snow: 'It is snowing', embers: 'Embers are coming down' }; return Object.hasOwn(w, str(f)) ? [w[str(f)] as string] : b('The weather is ', q.value(f.o)); },
  'wind': (_x, f) => { const n = amount(f); return [n === 0 ? 'There is no wind' : `The wind is ${n <= 2 ? 'light' : n <= 4 ? 'steady' : n <= 7 ? 'strong' : 'a gale'}, ${num(n)} on a scale of ten`]; },
  'light-of': (_x, f, q) => {
    const m = mapOf(f.o) ?? {}, c = (k: string): string | undefined => colour(m[k]), say = (words: string, x: string | undefined): Bits[] => (x === undefined ? [] : [[words, x]]);
    const sky = [...say('', c('high') && `${c('high') as string} overhead`), ...say('', c('low') && `${c('low') as string} low down`)], parts = [...say('the sun is ', c('sun')), ...(sky.length > 0 ? [b('the sky is ', and(sky))] : []), ...say('the shade is ', c('shade')), ...say('the haze is ', c('fog')), ...say('the water is ', c('water')), ...say('lamplight is ', c('glow'))];
    return parts.length === 0 && typeof m['far'] !== 'number' ? b('Its light: ', q.value(f.o)) : b(and(parts, ', ', ', and '), typeof m['far'] === 'number' ? `${parts.length > 0 ? '. ' : ''}Nothing can be made out beyond ${metres(m['far'])}` : '');
  },
  'salt': (_x, f, q) => b('Its grain is ', q.value(f.o), ': with any other its pebbles would lie differently'),
  'stuff-of': (_x, f, q) => { const m = mapOf(f.o) ?? {}, xs = Object.keys(m).sort(by).flatMap((k): Bits[] => { const c = colour(m[k]), n = k.replace(/-/g, ' '); return c === undefined ? [] : [[`${n} `, n.split(' ').includes(c) ? 'as it should be' : c]]; }); return xs.length === 0 ? b('What things are made of here: ', q.value(f.o)) : b('Here ', xs[0]?.[0] === undefined ? '' : `${String(xs[0][0])}is `, xs[0]?.slice(1) ?? '', xs.length > 1 ? b(', ', and(xs.slice(1))) : ''); },
  'within': (x, _f, q, all) => b(x.s, ` ${is(x)} in `, objs(all, q), x.years),
  'lies': (x, f, q) => { const p = pair(f.o); return p ? b(x.s, ` ${verb(x, 'lies', 'lie', 'lay', 'lain')} `, lying(p, 'miles')) : b(x.s, ' lies at ', q.value(f.o)); },
  'span': (x, f) => b(x.s, ` ${is(x)} ${metres(amount(f))} across`),
  'relief': (x, f, q) => b(x.s, ` ${is(x)} `, relief(f.o, undefined) ?? b('shaped so: ', q.value(f.o))),
  'sea': (x, f) => b('The water stands at ', metres(amount(f)), ' in ', x.them),
  'ground': (x, f, q) => b('The ground of ', x.them, ' is ', q.value(f.o)),
  'leads': (x, _f, q, all) => b(x.s.length === 1 && typeof x.s[0] === 'string' ? 'Ways out: ' : b('Ways out of ', x.s, ': '), and(all.map((f) => {
    const m = mapOf(f.o), to = m?.['to'], name = m?.['name'], days = m?.['days'];
    const said: Bits = typeof name === 'string' && isRef(to) ? [{ id: to.ref, as: low(name.replace(/\.$/, '')).replace(/^(Along|Up|Down|Back|Over|Across|Through|In|Out|All|Into|Under|Past)\b/, (w) => w.toLowerCase()) }] : isRef(to) ? b('to ', q.name(to.ref)) : q.value(f.o);
    return b(said, typeof days === 'number' && days > 0 ? ` (${days < 1 ? some(Math.max(1, Math.round(days * 24)), 'hour') : some(days, 'day')})` : '');
  }), '; ', '; ')),
  'start': (_x, f, q) => { const p = pair(f.o); return b('Whoever comes arrives ', p ? standing(p) : q.value(f.o)); },
  'path': (x, _f, _q, all) => { const wide = Math.max(...all.map((f) => { const w = mapOf(f.o)?.['width']; return typeof w === 'number' ? w : 0; })); return b(cap(some(all.length, 'path')), all.length === 1 ? ' crosses ' : ' cross ', x.them, wide > 0 ? `, ${all.length === 1 ? '' : 'the widest '}${metres(wide)} wide` : ''); },
  'worn': (_x, _f, _q, all) => [`Feet have worn a way here, in ${some(all.length, 'walk')} that ${all.length === 1 ? 'was' : 'were'} kept`],
  'mood': (_x, f, q) => (/^that /i.test(str(f)) ? b('The feeling there is ', q.prose(low(str(f)))) : q.value(f.o)),
  'form': (x, f, q) => (['site', 'thing'].includes(q.kind(f.s)) ? b(x.s, ` ${is(x)} `, typeof f.o === 'string' ? shape(f.o) : q.value(f.o)) : b(x.s, ` ${has(x)} the shape of `, typeof f.o === 'string' ? an(f.o) : q.value(f.o))),
  'stuff': (x, f, q) => b(x.s, ` ${is(x)} made of `, q.value(f.o)),
  'at': (x, f, q) => { const p = pair(f.o); return b(x.s, ` ${verb(x, 'stands', 'stand', 'stood')} `, p ? standing(p) : b('at ', q.value(f.o))); },
  'turn': (x, f) => b(x.s, ` ${verb(x, 'faces', 'face', 'faced')} ${facing(amount(f))}`),
  'size': (x, f, q) => b(x.s, ` ${verb(x, 'measures', 'measure', 'measured')} `, Array.isArray(f.o) && (f.o as readonly Val[]).every((n) => typeof n === 'number') ? measure(f.o as readonly number[]) : q.value(f.o)),
  'look': (x, f, q) => { const m = mapOf(f.o); return b('For whoever paints ', x.them, ': ', m ? and(Object.keys(m).sort(by).map((k) => painted(k, m[k] as Val, q))) : q.value(f.o)); },
  'state': (x, f, q) => b(x.s, ` ${is(x)} `, x.tense === 'now' ? 'now ' : '', q.value(f.o), x.years),
  'owner': (x, _f, q, all) => b(x.s, ` ${verb(x, 'belongs', 'belong', 'belonged')} to `, objs(all, q), x.years),
  'maker': (x, _f, q, all) => b(objs(all, q), ' made ', x.them),
  'bears': (x, f, q) => b('On ', x.them, ' is written: ', q.quote(str(f) || flat(q.value(f.o)))),
  'vouched': (x, _f, q, all) => b(objs(all, q), all.length === 1 && !q.many(refOf(all[0])) ? (x.tense === 'past' ? ' swore to ' : ' swears to ') : x.tense === 'past' ? ' swore to ' : ' swear to ', x.them, x.years),
  'roof': (x, f) => b('Whatever stands under ', x.them, f.o === false ? ' gets wet' : ' stays dry'),
  'leads-to': (x, f, q) => { const m = mapOf(f.o), to = m?.['place'], at = typeof to === 'string' ? to : isRef(to) ? to.ref : undefined; return b(x.s, ` ${verb(x, 'opens', 'open', 'opened')} on `, m && typeof m['universe'] === 'string' ? b('another universe, ', m['universe'], typeof m['keeper'] === 'string' ? `, which ${/^[0-9a-f]{64}$/.test(m['keeper']) ? voiceOf(m['keeper']) ?? `whoever holds the key ${m['keeper'].slice(0, 4)}…${m['keeper'].slice(-4)}` : m['keeper']} keeps` : '', at !== undefined && q.view.of(at).length > 0 ? b(', at ', q.name(at)) : '') : q.value(f.o)); },
  'carried': (x, f) => b('One person can', f.o === false ? 'not' : '', ' carry ', x.them),
  'scan': (x, f, q) => { const c = scanOf(f.o); return b(x.s, ` ${is(x)} drawn from a scan`, c ? ` of ${tale(c.splats)} splats, which is a file by itself` : b(' that is not one: ', q.value(f.o))); },
  'credit': (x, f, q) => b('Credit for ', x.them, ' as shown: ', q.prose(str(f) || flat(q.value(f.o)))),
  'species': (x, f, q) => b(x.s, ` ${is(x)} `, isRef(f.o) ? [{ id: f.o.ref, as: an(q.title(f.o.ref).replace(/^(?:the|an?) /i, '')) }] : q.value(f.o)),
  'eats': (x, _f, q, all) => b(x.s, ` ${verb(x, 'lives', 'live', 'lived')} on `, objs(all, q)),
  'lives': (x, _f, q, all) => b(x.s, ` ${verb(x, 'lives', 'live', 'lived')} in `, objs(all, q), x.years),
  'needs': (x, f, q) => b('What ', x.s, x.tense === 'past' ? ' could not do without: ' : ' cannot do without: ', q.prose(after(str(f) || flat(q.value(f.o))))),
  'many': (x, f, q) => (['people', 'species'].includes(q.kind(f.s)) ? b(x.s, ` ${verb(x, 'numbers', 'number', 'numbered')} ${tale(amount(f))}`, x.years) : ['place', 'region'].includes(q.kind(f.s)) ? b(cap(tale(amount(f))), x.tense === 'past' ? ' lived in ' : ' live in ', x.them, x.years) : b(x.s, ` ${has(x)} ${tale(amount(f))} in it`, x.years)),
  'speaks': plainly('speaks', 'speak', 'spoke', 'spoken'),
  'custom': (x, f, q) => { const t = own(f, 'says'), d = mapOf(f.o), deed = d?.['deed']; return t ? q.prose(flat(t)) : typeof deed === 'string' ? b('It is the custom of ', x.them, ' to do this: ', q.name(deed.replace(/:.*$/, '')), d?.['on'] === undefined ? '' : b(', to ', new Patterns(q).thing(d['on']))) : q.value(f.o); },
  'believes': (x, f, q) => thatOr(f, q, b(x.s, ` ${verb(x, 'believes', 'believe', 'believed')} `), b('What ', x.s, ` ${verb(x, 'holds', 'hold', 'held')} to be true: `)),
  'fears': (x, f, q) => thatOr(f, q, b('What ', x.s, ` will not say aloud is `), b('What ', x.s, ' will not say aloud: ')),
  'follows': plainly('answers to', 'answer to', 'answered to'),
  'asks-of': (x, f, q, _all, i) => (/^(?:in return|it |they )/i.test(str(f)) ? q.value(f.o) : thatOr(f, q, b(x.s, ` ${i > 0 ? 'also ' : ''}${verb(x, 'asks', 'ask', 'asked')} `), b('What ', x.s, ` ${verb(x, 'asks', 'ask', 'asked')} of people: `))),
  'denies': (x, _f, q, all) => b(x.s, ` cannot live beside the account of `, objs(all, q)),
  'teller': (x, _f, q, all) => b(x.s, ` ${is(x)} told by `, objs(all, q)),
  'sounds': (x, f, q) => { const m = mapOf(f.o), l = (k: string): string => { const v = m?.[k]; return Array.isArray(v) ? (v as readonly Val[]).filter((s) => typeof s === 'string' && s !== '').join(', ') : ''; }; return m && l('onsets') !== '' && l('vowels') !== '' ? [`Its words open on ${l('onsets')}, turn on ${l('vowels')}${l('codas') === '' ? '' : `, and close on ${l('codas')}${(m['codas'] as readonly Val[]).includes('') ? ' or nothing' : ''}`}${typeof m['stress'] === 'string' ? `; the weight falls on the ${m['stress']} beat` : ''}`] : b('The sounds of ', x.them, ': ', q.value(f.o)); },
  'shifts': (x, f, q) => { const xs = shifts(f.o); return xs.length > 0 ? b('In ', x.them, ', ', and(xs)) : b('What changed in ', x.them, ': ', q.value(f.o)); },
  'parent': (x, _f, q, all) => b(x.s, ` ${verb(x, 'comes', 'come', 'came')} from `, objs(all, q)),
  'of-tongue': (x, _f, q, all) => b(x.s, ` ${is(x)} ${x.many ? 'words' : 'a word'} in `, objs(all, q)),
  'sense': (x, f, q) => meaning(b(x.s, ` ${verb(x, 'means', 'mean', 'meant')}`), f, q),
  'root': (x, _f, q, all) => b(x.s, ` ${is(x)} made from `, objs(all, q)),
  'spelt': (x, f, q) => b(x.s, ` ${is(x)} said `, q.value(f.o)),
  'when': (x, f, q) => b(x.s, amount(f) > q.now ? ` ${verb({ ...x, tense: 'now' }, 'comes', 'come', '')} in ${q.year(amount(f), f.in)}` : ` happened in ${q.year(amount(f), f.in)}`),
  'ended': (x, f, q) => b(x.s, ` ended in ${q.year(amount(f), f.in)}`),
  'day-of': (x, f, q) => b(x.s, q.kind(f.s) === 'event' ? ` fell on day ${amount(f)} of the year` : ` ${verb(x, 'is kept', 'are kept', 'was kept')} on day ${amount(f)} of the year`),
  'slack': (x, f) => b('The year of ', x.them, amount(f) === 0 ? ' is exact' : ` might be wrong by ${some(amount(f), 'year')} either way`),
  'who': (x, _f, q, all) => attendance(x, all, q),
  'led-to': (x, _f, q, all) => b(x.s, ' led to ', objs(all, q)),
  'born': (x, f, q) => b(x.s, ` ${x.many ? 'were' : 'was'} born in ${q.year(amount(f), f.in)}`),
  'died': (x, f, q) => b(x.s, amount(f) > q.now ? ' will die in ' : ' died in ', q.year(amount(f), f.in)),
  'built': (x, f, q) => b(x.s, ` ${BEGAN[q.kind(f.s)] ?? 'began'} in ${q.year(amount(f), f.in)}`.replace('was', x.many ? 'were' : 'was')),
  'fell': (x, f, q) => b(x.s, amount(f) > q.now ? ' ends in ' : q.kind(f.s) === 'tongue' ? ' fell silent in ' : ' came to an end in ', q.year(amount(f), f.in)),
  'zero': (x, f, q) => (q.countedBy === f.s ? b('The years in this book are counted by ', x.them) : b('Year one of ', x.them, ' is ', q.year(amount(f)))),
  'counts-by': (x, _f, q, all) => b(x.s, ` ${verb(x, 'counts', 'count', 'counted')} the years by `, objs(all, q), x.years),
  'holds': plainly('holds', 'hold', 'held'),
  'rival': (x, _f, q, all) => asides(b(x.s, ` ${is(x)} at odds with `), all, q, x.years),
  'ruler': (x, _f, q, all) => b(x.s, ` ${is(x)} ruled by `, objs(all, q), x.years),
  'member': (x, f, q, all) => b(x.s, q.many(f.s) ? ` ${verb(x, 'belongs', 'belong', 'belonged')} to ` : ` ${is(x)} of `, objs(all, q), x.years),
  'aim': (x, f, q) => (/^to /i.test(str(f)) ? b(x.s, ` ${verb(x, 'means', 'mean', 'meant')} `, q.prose(low(str(f)))) : /^(?:they|it) /i.test(str(f)) ? q.value(f.o) : b('What ', x.s, ' would call winning: ', q.prose(after(str(f) || flat(q.value(f.o)))))),
  'makes': plainly('makes', 'make', 'made'),
  'lacks': plainly('lacks', 'lack', 'lacked'),
  'worth': (x, f, q) => (/^(?!what)[^.!?,]* is /i.test(str(f)) ? b('What ', x.s, ` ${is(x)} worth: `, q.value(f.o)) : b(x.s, ` ${is(x)} worth `, q.prose(low(str(f) || flat(q.value(f.o)))), x.years)),
  'on': (x, f, q) => { const cs = readConds(f.o); return cs && cs.length > 0 ? b(q.kind(f.s) === 'law' ? b(x.s, ' falls on ') : b(x.s, ' can be done to '), new Patterns(q, cs).target(cs)) : cs ? b(x.s, ' needs nothing to be done to') : b(x.s, ' can be done to: ', q.value(f.o)); },
  'needs-that': (_x, f, q) => { const cs = readConds(f.o); return cs && cs.length > 0 ? b('It works only while ', within(f, q, cs, ['on']).conds(cs)) : cs ? ['It needs nothing first'] : b('It needs: ', q.value(f.o)); },
  'costs': (_x, f, q) => { const es = readEffects(f.o); return es && es.length > 0 ? b('The price: ', within(f, q).effects(es)) : es ? ['It costs nothing'] : b('It costs: ', q.value(f.o)); },
  'does': (_x, f, q) => { const es = readEffects(f.o); return es && es.length > 0 ? b('Then ', within(f, q).effects(es)) : es ? ['It changes nothing'] : b('What it does: ', q.value(f.o)); },
  'takes': (_x, f) => [`It takes ${duration(amount(f))}`],
  'reach': (_x, f) => [`It can be done from ${metres(amount(f))} away`],
  'by': (x, f, q) => b(x.s, ` ${is(x)} the work of `, q.value(f.o)),
  'refuses': (_x, f, q) => b('When it cannot be done: ', q.quote(str(f) || flat(q.value(f.o)))),
  'costless-because': (_x, f, q) => b('Why it costs nothing: ', q.prose(after(str(f) || flat(q.value(f.o))))),
  'each': (_x, f, q) => { const t: Readonly<Record<string, string>> = { dawn: 'every dawn', dusk: 'every dusk', high: 'every high water', low: 'every low water' }; return b('It happens by itself, at ', Object.hasOwn(t, str(f)) ? t[str(f)] as string : q.value(f.o)); },
  'every': (_x, f) => [`It happens by itself, every ${amount(f) === 1 ? 'second' : duration(amount(f))}`],
  'binds': plainly('binds', 'bind', 'bound'),
  'broken': (x, f, q) => b('What becomes of whoever breaks ', x.them, ': ', q.prose(after(str(f) || flat(q.value(f.o))))),
  'wants': (x, f, q, all, i) => {
    const t = own(f, 'says'), w = mapOf(f.o), that = w?.['that'] === undefined ? null : readConds(w['that']), more = i > 0;
    if (t && /^to /i.test(flat(t))) return b(x.s, ` ${more ? 'also ' : ''}${verb(x, 'wants', 'want', 'wanted')} `, q.prose(low(flat(t))));
    const lead: Bits = more ? [i === 1 ? 'After that: ' : 'And: '] : b('What ', x.s, ` ${verb(x, 'wants', 'want', 'wanted')}${all.length > 1 ? ' most' : ''}: `);
    return t ? b(lead, q.quote(flat(t))) : that && that.length > 0 ? b(x.s, ` ${verb(x, 'wants', 'want', 'wanted')} this: that `, new Patterns(q, that).conds(that)) : b(lead, q.value(f.o));
  },
  'tells': (x, f, q, _all, i) => {
    const t = own(f, 'text'), when = readConds(mapOf(f.o)?.['when']), cs = when ?? [], quote = t ? q.quote(flat(t)) : q.value(f.o);
    const they: Bits = x.s.length === 1 && typeof x.s[0] === 'string' ? x.s : i === 0 ? x.s : ['they'];
    return cs.length > 0 ? b('When ', new Patterns(q, cs).conds(cs), i === 0 ? b(', ', they, ' will say: ') : ': ', quote) : i === 0 ? b('Ask ', x.them, ', and they will say: ', quote) : b('Or: ', quote);
  },
  'burden': (_x, f, q) => q.value(f.o),
  'knows': (x, _f, q, all) => asides(b(x.s, ` ${verb(x, 'knows', 'know', 'knew', 'known')} `), all, q, x.years),
  'child-of': (x, _f, q, all) => b(x.s, ` ${is(x)} the ${all.length > 0 && x.many && x.s.length > 1 ? 'children' : 'child'} of `, objs(all, q)),
  'wed': (x, _f, q, all) => (x.years === '' ? b(x.s, ' wed ', objs(all, q)) : b(x.s, ` ${is(x)} married to `, objs(all, q), x.years)),
  'calling': (x, _f, q, all) => calling(x, all, q),
  'owes': (x, _f, q, all) => b(x.s, ` ${verb(x, 'owes', 'owe', 'owed')} `, and(all.map((f) => { const as = asOf(f.o); return b(q.ref(f.o), as === undefined ? '' : /^(?:for|because|since|that|an?|the|his|her|their|one|two|three|\d+) /.test(as) ? ` ${as}` : `, ${as}`); }))),
  'wears': (x, f, q) => { const d = dress(f.o); return d ? b(x.s, ` ${is(x)} `, d) : b('You would know ', x.them, ' by this: ', q.value(f.o)); },
  'carrying': plainly('carries', 'carry', 'carried'),
  'stakes': (_x, f, q) => (ended(str(f)) ? q.value(f.o) : b('What is lost if nobody does it: ', q.prose(after(str(f) || flat(q.value(f.o)))))),
  'after': (_x, f, q) => { const es = readEffects(f.o); return es && es.length > 0 ? b('When it is done, ', new Patterns(q).effects(es)) : es ? ['When it is done, nothing changes'] : b('When it is done: ', q.value(f.o)); },
  'lost': (_x, f, q) => { const m = mapOf(f.o), when = readConds(m?.['when']), says = m?.['says']; return when && when.length > 0 ? b('It is lost if ', new Patterns(q, when).conds(when), typeof says === 'string' ? b('. ', q.prose(says)) : '') : b('How it is lost: ', q.value(f.o)); },
  'first': (_x, f) => [f.o === false ? 'It is not where a newcomer begins' : 'This is where a newcomer begins'],
};
/** The effects of a deed speak of what its conditions have already named. */
const within = (f: Fact, q: Scribe, cs: readonly Cond[] = [], from: readonly string[] = ['on', 'needs-that']): Patterns => new Patterns(q, cs, from.flatMap((p) => readConds(q.said(f.s, p)?.o) ?? []));
const BEGAN: Readonly<Record<string, string>> = { faction: 'was founded', people: 'began', text: 'was begun', site: 'was built', thing: 'was made', tongue: 'was first spoken', place: 'was begun' };
const refOf = (f: Fact | undefined): Id => (f && isRef(f.o) ? f.o.ref : '');
const lying = ([x, z]: readonly [number, number], unit: string): string => (x === 0 && z === 0 ? 'at the middle' : `${num(far(x, z))} ${far(x, z) === 1 ? unit.slice(0, -1) : unit} ${way(x, z)} of the middle`);
const standing = (p: readonly [number, number]): string => (far(p[0], p[1]) < 1 ? 'in the middle' : `${metres(Math.round(far(p[0], p[1])))} ${way(p[0], p[1])} of the middle`);
const shorter = (long: string | undefined): Bits => [long ?? ''];
const facing = (deg: number): string => WINDS[Math.floor(((((Math.round(deg) % 360) + 360) % 360) + 22.5) / 45) % 8] as string;
const HEAPS: Readonly<Record<string, string>> = { stones: 'a ring of stones', rocks: 'a heap of rocks', reeds: 'a stand of reeds', flowers: 'a bed of flowers', shelves: 'a set of shelves', motes: 'a drift of lights', crop: 'a field under crop', crystal: 'a cluster of crystal', fungus: 'a clump of fungus', thorn: 'a tangle of thorn', person: 'a figure' };
const shape = (form: string): string => HEAPS[form] ?? an(form);
const relief = (v: Val, ground: string | undefined): string | undefined => {
  const m = mapOf(v), kind = m?.['kind'], high = m?.['high'], rough = m?.['rough'];
  if (typeof kind !== 'string') return undefined;
  const of = ground === undefined ? '' : ` of ${ground}`;
  return `${kind === 'terraces' ? `a flight of terraces${of}` : an(kind) + of}${typeof high === 'number' && high > 0 ? (kind === 'bowl' || kind === 'valley' ? ` ${metres(high)} deep` : ` rising ${metres(high)}`) : ''}${typeof rough === 'number' && rough >= 0.45 ? ', rough underfoot' : ''}`;
};
const shifts = (v: Val): readonly Bits[] => (Array.isArray(v) ? (v as readonly Val[]).flatMap((s): Bits[] => { if (!Array.isArray(s)) return []; const [x, y, w] = s as readonly Val[]; return typeof x === 'string' && typeof y === 'string' ? [[`${x} became ${y === '' ? 'nothing' : y}${w === 'start' ? ' at the start of a word' : w === 'end' ? ' at the end' : w === 'middle' ? ' in the middle' : ''}`]] : []; }) : []);
/** A sense that is a sentence of its own is given as one. */
const meaning = (before: Bits, f: Fact, q: Scribe): Bits => { const t = str(f); return t === '' ? b(before, ' ', q.value(f.o)) : /^[A-Z]/.test(t) || ended(t) ? b(before, ' this: ', q.prose(t)) : b(before, ' “', q.prose(t), '”'); };
/** Who was there, and as what. */
function attendance(x: X, all: readonly Fact[], q: Scribe): Bits {
  const as = all.some((f) => asOf(f.o) !== undefined), at: Bits = q.kind((all[0] as Fact).s) === 'thread' ? b('in ', x.them) : x.s.length === 1 && x.s[0] === 'it' ? ['there'] : b('at ', x.s);
  if (!as) return b(and(all.map((f) => q.ref(f.o))), all.length > 1 || q.many(refOf(all[0])) ? ' were ' : ' was ', at);
  const close = (f: Fact | undefined): string => (/^,/.test(flat(q.value((f as Fact).o)).slice(q.title(refOf(f)).length)) ? ',' : '');
  if (all.length === 1) return b(q.value((all[0] as Fact).o), `${close(all[0])} was `, at);
  return all.length < 3 ? b(and(all.map((f) => b(q.value(f.o), close(f))), ' ', ' and '), ' were ', at) : b('Those ', at, ': ', semis(all.map((f) => q.value(f.o))));
}
/** "A, a man she keeps meaning to relieve; and B". Where a note runs to sentences of its own it is given last, after a colon. */
function asides(before: Bits, all: readonly Fact[], q: Scribe, years: string): Bits {
  const long = all.filter((f) => /[.!?] /.test(asOf(f.o) ?? '')), rest = all.filter((f) => !long.includes(f)), noted = rest.some((f) => asOf(f.o) !== undefined);
  const list = [...rest.map((f) => q.value(f.o)), ...long.map((f, i) => b(q.ref(f.o), i === long.length - 1 ? ': ' : ' (', i === long.length - 1 ? q.prose(asOf(f.o) ?? '') : b(q.prose((asOf(f.o) ?? '').replace(/\.$/, '')), ')')))];
  return b(before, noted && list.length > 1 ? semis(list) : and(list), years);
}
/** A calling may be a title, a trade, or what somebody does all day. */
function trade(t: string): { readonly does: string } | { readonly is: string } {
  if (/^[a-z]+s\b/.test(t) && !/^(?:his|this|always|as)\b/.test(t)) return { does: t };
  if (/^[a-z]+ing\b/i.test(t)) return { is: t };
  const words = t.split(/\s+/);
  return { is: / (?:of|to|for) /.test(t) || words.filter((w) => /^[A-Z]/.test(w)).length > 1 ? t : an(t.slice(0, 1).toLowerCase() + t.slice(1)) };
}
function calling(x: X, all: readonly Fact[], q: Scribe): Bits {
  const ts = all.map((f) => trade(str(f) || flat(q.value(f.o)))), be = ts.flatMap((t) => ('is' in t ? [q.prose(t.is)] : [])), does = ts.flatMap((t) => ('does' in t ? [q.prose(t.does)] : []));
  // What somebody did all day, once they are dead, is told and not conjugated.
  const doing = does.length === 0 ? [] : x.many || x.tense !== 'now' ? b(be.length > 0 ? '; ' : b(x.own, ' calling: '), and(does)) : b(be.length > 0 ? ' and ' : b(x.s, ' '), and(does));
  return b(be.length > 0 ? b(x.s, ` ${is(x)} `, names(be)) : '', doing, x.years);
}
/** A detail for whoever paints a thing. */
const painted = (k: string, v: Val, q: Scribe): Bits => {
  const c = Array.isArray(v) ? colour(v) : undefined;
  if (k === 'count' && typeof v === 'number') return [`${num(v)} of them`];
  if (k === 'kind' && typeof v === 'string') return [v];
  if (k === 'roof' && typeof v === 'string') return [`${an(v)} roof`];
  if ((k === 'ruin' || k === 'broken') && typeof v === 'number') return [v >= 0.7 ? 'mostly fallen' : v >= 0.4 ? 'half fallen' : v > 0 ? 'beginning to fall' : 'whole'];
  if (typeof v === 'boolean') return [v ? an(k) : `no ${k}`];
  if (k === 'mark') return b('the mark “', q.value(v), '”');
  return c !== undefined ? [k === 'colour' ? c : `${k} ${c}`] : b(`${k} `, q.value(v));
};
const hairs = (v: Val | undefined): string | undefined => {
  if (!Array.isArray(v) || typeof v[0] !== 'number' || typeof v[1] !== 'number' || typeof v[2] !== 'number') return typeof v === 'string' ? v : undefined;
  const [r, g, u] = v as unknown as readonly [number, number, number], sum = r + g + u, warm = r - u;
  return sum < 130 ? 'black' : warm > 70 && r > 120 ? (g > 0.75 * r ? 'fair' : 'red') : sum < 220 ? 'dark brown' : warm > 34 ? (sum > 440 ? 'fair' : 'brown') : sum > 640 ? 'white' : sum > 300 ? 'grey' : 'dark';
};
const dress = (v: Val): Bits | null => {
  const m = mapOf(v);
  if (!m) return null;
  const skin = m['skin'], tone = Array.isArray(skin) && typeof skin[0] === 'number' && typeof skin[1] === 'number' && typeof skin[2] === 'number' ? (skin[0] as number) + (skin[1] as number) + (skin[2] as number) : NaN;
  const cloak = colour(m['cloak']), hair = hairs(m['hair']), hat = m['hat'], h = m['height'], w = m['build'], carries = m['carries'];
  const body = [...(typeof w === 'number' && w < 0.75 ? ['thin'] : typeof w === 'number' && w > 1.1 ? ['broad'] : []), ...(typeof h === 'number' ? [h < 1.3 ? 'very small' : h < 1.62 ? 'short' : h < 1.8 ? 'of middling height' : h < 1.95 ? 'tall' : 'very tall'] : [])];
  const flesh = [...(hair ? [`${hair} hair`] : []), ...(tone === tone ? [`${tone > 580 ? 'pale' : tone > 500 ? 'fair' : tone > 400 ? 'light brown' : tone > 290 ? 'brown' : 'dark brown'} skin`] : typeof skin === 'string' ? [`${skin} skin`] : [])];
  const worn = [...(cloak ? [`${an(cloak)} cloak`] : []), ...(typeof hat === 'string' ? [/^(?:cap|hood|hat)$/.test(hat) ? an(hat) : `${an(hat)} hat`] : [])];
  const rest = Object.keys(m).filter((k) => !['cloak', 'skin', 'hair', 'hat', 'height', 'build', 'carries'].includes(k)).sort(by).map((k) => `${k} ${colour(m[k]) ?? String(m[k])}`), line = (xs: readonly string[]): string => flat(and(xs.map((x) => [x])));
  const parts = [...(body.length > 0 ? [line(body)] : []), ...(flesh.length > 0 ? [`with ${line(flesh)}`] : []), ...(worn.length > 0 ? [`in ${line(worn)}`] : []), ...(rest.length > 0 ? [line(rest)] : []), ...(typeof carries === 'string' ? [`carrying ${carries}`] : [])];
  return parts.length === 0 ? null : [parts.join(', ')];
};
/** A question asked with what has been done: heard, sealed. */
const DONE_TO = /^(?:heard|seen|met|known|found|kept|lost|told|sat|gone|[a-z]{2,}ed)(?: (?:with|to|for|at|from))?$/;
/** What joins "looks at" to what is looked at, and "holds ash" to what the ash says. */
const joining = (tail: string): string => (tail === '' || / (?:by|to|from|as|in|into|at|on|with|of|for|over|under|beside|near|behind|after|before|against|between|through|upon|than|out|up|down|off)$/.test(tail) ? ' ' : ': ');
const WHEN = /^(?:when|where|how|if|why|until|at|on|in|under|after|before)$/;
const MODAL = /^(?:can|cannot|could|will|would|may|must|should)$/;
const verbal = (first: string): boolean => /[^s]s$/.test(first) && !/^(?:this|its|is|has|was)$/.test(first);
const root = (third: string): string => third.replace(/([^aeiou])ies$/, '$1y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/s$/, '');
/** For whoever else has to say a pattern in words. */
export { DONE_TO, MODAL, an, clock, duration, joining, metres, num, odds, root, verbal, yesNo };
/** What a yes or a no to a question makes of its name: "is not reversible", "cannot lie", "does not carry fire", "has no land". `many`: they, or you. */
function yesNo(p: string, yes: boolean, many: boolean, be = many ? 'are' : 'is'): string {
  const words = Object.hasOwn(LABELS, p) ? noun(p) : label(p), first = words.split(' ')[0] ?? words, tail = words.slice(first.length), next = tail.trim().split(' ')[0] ?? '';
  if (MODAL.test(first)) return ` ${yes ? first : first === 'can' ? 'cannot' : first === 'cannot' ? 'can' : `${first} not`}${tail}`;
  if (first === 'has') return ` ${many ? 'have' : 'has'}${yes ? '' : /ed$|^(?:seen|been|gone|done|known|heard|said|met|begun|spoken|come)$/.test(next) ? ' not' : ' no'}${tail}`;
  if (verbal(first)) return yes ? ` ${many ? root(first) : first}${tail}` : ` ${many ? 'do' : 'does'} not ${root(first)}${tail}`;
  return ` ${be}${yes ? '' : ' not'} ${words}`;
}
/** A predicate nobody here has heard of, under its own name, in the best sentence its name will bear. */
function unheard(x: X, all: readonly Fact[], q: Scribe): Bits {
  const f = all[0] as Fact, words = label(f.p), first = words.split(' ')[0] ?? words, tail = words.slice(first.length), v = f.o, given = and(all.map((g) => q.value(g.o))), brief = all.every((g) => isRef(g.o) || (typeof g.o === 'string' && !ended(g.o.trim())));
  if (typeof v === 'boolean') return b(x.s, yesNo(f.p, v, x.many, is(x)), x.years);
  // "Covers levels" and a number is a verb with something to count; "tiles missing" is only the thing counted.
  if (typeof v === 'number' && verbal(first) && / [a-z]+s$/.test(tail)) return b(x.s, ` ${x.many ? root(first) : first} ${num(v)}${tail}`, x.years);
  if (typeof v === 'number') return verbal(first) || first === 'has' ? b(x.s, ` ${has(x)} ${v === 0 ? 'no' : num(v)} ${first === 'has' ? tail.trim() : words}`, x.years) : b(x.own, ` ${words} is ${num(v)}`, x.years);
  if (WHEN.test(first)) return b(x.s.length > 1 || typeof x.s[0] !== 'string' ? b(x.s, ', ') : '', words, ': ', given, x.years);
  if (MODAL.test(first)) return b(x.s, ` ${words} `, given, x.years);
  if (verbal(first)) return b(x.s, ` ${x.many ? root(first) : first}${tail}${joining(tail)}`, given, x.years);
  if (/ (?:by|to|from|as|in|into|at|on|with|of)$/.test(words)) return b(x.s, ` ${is(x)} ${words} `, given, x.years);
  return b(x.own, ` ${words}${brief ? (all.length > 1 ? ' are ' : ' is ') : ': '}`, given, x.years);
}

// ── an entry ────────────────────────────────────────────────────────────────────────────

const clauseOf = (f: Fact): Clause => { const c = Object.hasOwn(SAID, f.p) ? SAID[f.p] : undefined; return c && !(PREDICATES.get(f.p)?.type === 'number' && typeof f.o !== 'number') ? c : (x, _f, q, all) => unheard(x, all, q); };
const mentions = (bits: Bits, id: Id): boolean => bits.some((x) => typeof x !== 'string' && x.id === id);
const spanKey = (t: Span | undefined): string => (t ? `${t[0] ?? ''}-${t[1] ?? ''}` : '');
/** The order things are told in, by kind. Whatever is not named here follows in the order of the vocabulary. */
const TOLD: Readonly<Record<string, readonly string[]>> = {
  person: ['says', 'name', 'kind', 'called', 'born', 'died', 'child-of', 'wed', 'calling', 'member', 'speaks', 'lives', 'within', 'at', 'turn', 'wears', 'state', 'holds', 'follows', 'burden', 'believes', 'fears', 'wants', 'knows', 'rival', 'owes', 'carrying', 'word', 'vouched', 'tells'],
  event: ['says', 'name', 'kind', 'called', 'when', 'ended', 'slack', 'day-of', 'within', 'who', 'led-to'],
  place: ['says', 'name', 'kind', 'called', 'within', 'lies', 'relief', 'ground', 'span', 'sea', 'mood', 'many', 'ruler', 'makes', 'lacks', 'needs', 'custom', 'leads', 'start', 'path', 'worn'],
  deed: ['says', 'name', 'kind', 'called', 'on', 'needs-that', 'costs', 'costless-because', 'does', 'takes', 'reach', 'by', 'refuses'],
  law: ['says', 'name', 'kind', 'called', 'on', 'each', 'every', 'needs-that', 'does', 'costless-because', 'by', 'binds', 'broken'],
  thread: ['says', 'name', 'kind', 'called', 'first', 'stakes', 'step', 'after', 'lost'],
  tongue: ['says', 'name', 'kind', 'called', 'parent', 'shifts', 'sounds'],
  people: ['says', 'name', 'kind', 'called', 'many', 'lives', 'speaks', 'ruler', 'custom', 'believes', 'fears', 'needs', 'makes', 'lacks'],
};
const orderOf = (kind: string): ((p: string) => number) => { const l = TOLD[kind === 'region' ? 'place' : kind === 'creature' ? 'person' : kind] ?? ['says', 'name', 'kind', 'called']; return (p) => { const i = l.indexOf(p); return i < 0 ? l.length + rank(p) : i; }; };

const about = (f: Fact): { readonly m: Modal; readonly in?: Id } => ({ m: f.m, ...(f.in !== undefined ? { in: f.in } : {}) });
/** Questions answered in a writer's own sentences, which the book gives as they are. */
const OWN_WORDS: readonly string[] = ['says', 'inversion', 'custom', 'burden', 'mood', 'asks-of', 'aim', 'stakes'];
/** One claim standing by itself: whose telling, how sure, and the thing called by its name. `bare`: it does not say what it is about. */
function apart(q: Scribe, id: Id, gs: readonly Fact[], how: number, outside: boolean, account: string): { readonly bits: Bits; readonly bare: boolean } {
  const g = gs[0] as Fact, said = clauseOf(g)(q.about(id, g.t), g, q, gs, 0), bare = !mentions(said, id), scope = outside ? q.scope(g.in as Id, id) : [];
  const lead: Bits = b(scope, account === '' ? [] : outside ? `${account.toLowerCase()}, ` : `${account}, `), sure = how === 2 ? (bare ? 'perhaps: ' : 'perhaps ') : how === 3 ? (bare ? 'it is not so: ' : 'it is not so that ') : '';
  if (!bare) return { bits: b(lead, sure, lead.length + sure.length > 0 && typeof said[0] === 'string' ? b(low(said[0]), said.slice(1)) : said), bare };
  // Somebody's own words come after a colon, and the book's after a comma.
  const theirs = OWN_WORDS.includes(g.p) && (['says', 'inversion', 'custom', 'burden'].includes(g.p) || !/^(?:What|The feeling)/.test(flat(said))), first = said[0], mine: Bits = typeof first === 'string' ? b(low(first), said.slice(1)) : said;
  const cut = lead.length > 0 ? b(lead.slice(0, -1), String(lead[lead.length - 1]).replace(/, $/, ': ')) : lead;
  return { bits: !theirs ? b(lead, sure.replace(/: $/, sure.startsWith('perhaps') ? ' ' : ' that '), mine) : sure === '' ? b(cut, said) : b(lead, sure, said), bare };
}

/** Writes one entry. Whatever has been put into a sentence is taken off the pile, and nothing is left on it at the end. */
class Writer {
  readonly out: Sentence[] = [];
  private readonly pile: Fact[];
  private readonly done = new Set<string>();
  private readonly kind: string;
  private readonly over: boolean;
  /** Sentences since it was last called by its name. */
  private since = 9;
  constructor(private readonly q: Scribe, private readonly id: Id, facts: readonly Fact[]) { this.pile = [...facts]; this.kind = q.kind(id); this.over = q.gone(id); }

  private x(t: Span | undefined, named: boolean): X { return this.q.about(this.id, t, named, this.over); }
  /** Something said plainly: asserted, by nobody in particular, and with no rival. */
  private plain(f: Fact): boolean { return f.m === 'Asserted' && (f.in === undefined || this.q.eyes.includes(f.in)) && !this.q.rivals.has(f.k); }
  /** Takes the plain, undated answers to a question off the pile. */
  private take(p: string): readonly Fact[] { const fs = this.pile.filter((f) => f.p === p && !this.done.has(f.k) && this.plain(f) && f.t === undefined && !(PREDICATES.get(p)?.type === 'number' && typeof f.o !== 'number')); for (const f of fs) this.done.add(f.k); return [...fs].sort((x, y) => Number(this.q.long(x)) - Number(this.q.long(y)) || by(this.q.sortable(x), this.q.sortable(y)) || by(x.k, y.k)); }
  private put(bits: Bits, facts: readonly Fact[], o: { readonly m?: Modal; readonly in?: Id } = {}): void { this.out.push(this.q.line(bits, facts, o)); }
  /** A sentence about it: by name to begin with and every so often after, and otherwise by a pronoun. */
  private tell(facts: readonly Fact[], say: (x: X) => Bits, t?: Span): void {
    if (facts.length === 0) return;
    const named = this.since >= 3, scope = facts.find((f) => f.in !== undefined)?.in, bits = say(this.x(t, named));
    this.since = mentions(bits, this.id) ? 0 : this.since + 1;
    this.put(bits, facts, scope === undefined ? {} : { in: scope });
  }
  /** Several things said of it in one breath: "S a, b and c". */
  private breath(parts: readonly { readonly facts: readonly Fact[]; readonly say: (x: X) => Bits }[]): void {
    const on = parts.filter((p) => p.facts.length > 0);
    this.tell(on.flatMap((p) => p.facts), (x) => b(x.s, ' ', and(on.map((p) => p.say(x)))));
  }

  write(): readonly Sentence[] {
    const life = (): void => { if (this.id === WORLD) this.whole(); else if (this.kind === 'event') this.event(); else if (this.kind === 'person' || this.kind === 'creature') this.person(); else if (this.kind === 'place' || this.kind === 'region') this.place(); else if (this.kind === 'site' || this.kind === 'thing') this.thing(); else if (this.kind === 'people' || this.kind === 'faction') this.crowd(); else if (this.kind === 'species') this.kindred(); else if (this.kind === 'word') this.word(); else if (this.kind === 'deed') this.deed(); };
    life();
    this.reigns();
    this.rest();
    return this.out;
  }

  private event(): void {
    // What happened may be called by a sentence, so when is said of it by a pronoun.
    this.since = 0;
    const q = this.q, when = this.take('when'), y = when[0]?.o;
    if (typeof y !== 'number') { for (const f of when) this.done.delete(f.k); } else {
      const end = this.take('ended'), slack = this.take('slack'), day = this.take('day-of'), to = end[0]?.o, give = slack[0]?.o, year = q.year(y), all = [...when, ...end, ...slack, ...day];
      const about = typeof give === 'number' && give > 0, on = typeof day[0]?.o === 'number' ? ` on day ${day[0].o} of` : about ? ' about' : ' in';
      this.tell(all, (x) => b(x.s, typeof to === 'number' && to !== y ? ` lasted from ${about ? 'about ' : ''}${day.length > 0 ? `day ${String(day[0]?.o)} of ` : ''}${year} to ${q.year(to)}` : ` ${y > q.now ? verb({ ...x, tense: 'now' }, 'is', 'are', '') + ' to come' : 'happened'}${on} ${year}`, to === y ? ', and was over the same year' : '', about ? `, give or take ${give === 1 ? 'a year' : some(give, 'year')}` : ''));
    }
  }
  private person(): void {
    const q = this.q, born = this.take('born'), from = this.take('child-of'), died = this.take('died'), y = born[0]?.o, z = died[0]?.o, dead = typeof z === 'number' && z <= q.now;
    const age = typeof y === 'number' && typeof z === 'number' && z > y && !q.quarrels.has((born[0] as Fact).k) ? z - y : 0;
    const parents = objs(from, q);
    if (born.length + died.length > 0) this.tell([...born, ...from, ...died], (x) => b(x.s, typeof y === 'number' ? ` ${x.many ? 'were' : 'was'} born in ${q.year(y)}` : '', from.length > 0 ? b(typeof y === 'number' ? ', the' : `, the`, ` child of `, parents, typeof y === 'number' && died.length === 0 ? '' : ',') : '', typeof z === 'number' ? `${typeof y === 'number' ? ' and' : ''} ${dead ? 'died' : 'will die'} in ${q.year(z)}${age > 0 ? `, at ${tale(age)}` : ''}` : ''));
    else if (from.length > 0) this.tell(from, (x) => clauseOf(from[0] as Fact)(x, from[0] as Fact, q, from, 0));
    const work = this.take('calling'), of = this.take('member');
    const trades = work.map((f) => trade(str(f) || flat(q.value(f.o)))), all: X = q.about(this.id, undefined, true, this.over);
    // A calling needs nobody to have it: "Keeper of the Lower Locks, and one of the Nine."
    if (work.length > 0 && trades.every((t) => 'is' in t)) this.put(b(names(trades.flatMap((t) => ('is' in t ? [q.prose(t.is)] : []))), of.length > 0 ? b(', and one of ', objs(of, q)) : ''), [...work, ...of]);
    else if (work.length > 0) { this.put(b(calling(all, work, q), of.length > 0 ? b(`, and ${is(all)} one of `, objs(of, q)) : ''), [...work, ...of]); this.since = 0; } else if (of.length > 0) this.put(b('One of ', objs(of, q)), of);
    const lives = this.take('lives'), speaks = this.take('speaks');
    this.breath([{ facts: lives, say: (x) => b(verb(x, 'lives', 'live', 'lived'), ' in ', objs(lives, q)) }, { facts: speaks, say: (x) => b(verb(x, 'speaks', 'speak', 'spoke'), ' ', objs(speaks, q)) }]);
    this.where((x) => verb(x, 'is to be found', 'are to be found', 'was to be found'));
  }
  private where(stands: (x: X) => string, also: readonly Fact[] = []): void {
    const q = this.q, within = this.take('within'), at = this.take('at'), turn = this.take('turn'), p = pair(at[0]?.o);
    if (at.length > 0 && !p) { for (const f of at) this.done.delete(f.k); return this.where(stands, also); }
    if (within.length + at.length === 0) { if (turn.length > 0) this.tell(turn, (x) => b(x.s, ` ${verb(x, 'faces', 'face', 'faced')} ${facing(amount(turn[0] as Fact))}`)); return; }
    this.tell([...within, ...at, ...turn, ...also], (x) => b(x.s, ' ', stands(x), within.length > 0 ? b(' in ', objs(within, q)) : '', p ? `${within.length > 0 ? ', ' : ' '}${standing(p)}` : '', turn.length > 0 ? `${p ? ', facing ' : ', and faces '}${facing(amount(turn[0] as Fact))}` : ''));
  }
  /** The world itself: the year it is, and by whose count. */
  private whole(): void {
    const q = this.q, now = this.take('now'), by1 = this.take('counts-by');
    if (now[0]) this.held.push({ p: 'now', facts: [...now, ...by1], bits: clauseOf(now[0])(this.x(undefined, false), now[0], q, now, 0) }); else for (const f of by1) this.done.delete(f.k);
  }
  private place(): void {
    const q = this.q, within = this.take('within'), lies = this.take('lies'), built = this.take('built'), fell = this.take('fell'), p = pair(lies[0]?.o);
    if (lies.length > 0 && !p) for (const f of lies) this.done.delete(f.k);
    const where = p ? lies : [], y = built[0]?.o, z = fell[0]?.o;
    if (within.length + where.length > 0) this.tell([...within, ...where, ...built, ...fell], (x) => b(x.s, ` ${verb(x, 'lies', 'lie', 'lay', 'lain')}`, within.length > 0 ? b(' in ', objs(within, q), p ? `, ${lying(p, 'miles').replace('the middle', 'its middle')}` : '') : p ? ` ${lying(p, 'miles')}` : '', typeof y === 'number' ? (typeof z === 'number' ? `, and stood from ${q.year(y)} to ${q.year(z)}` : `, and has stood since ${q.year(y)}`) : typeof z === 'number' ? `, and came to an end in ${q.year(z)}` : ''));
    else for (const f of [...built, ...fell]) this.done.delete(f.k);
    const land = this.take('relief'), ground = this.take('ground'), span = this.take('span'), sea = this.take('sea'), of = typeof ground[0]?.o === 'string' ? ground[0].o : undefined, lie = land[0] ? relief(land[0].o, of) : undefined;
    if (lie !== undefined) this.tell([...land, ...ground, ...span, ...sea], (x) => b(x.s, ` ${is(x)} ${lie}`, span[0] ? `, ${metres(amount(span[0]))} across` : '', sea[0] ? amount(sea[0]) === 0 ? ', with the water at its edge' : `, with the water standing at ${metres(amount(sea[0]))}` : ''));
    else for (const f of [...land, ...ground, ...span, ...sea]) this.done.delete(f.k);
    this.trade();
  }
  private thing(): void {
    const q = this.q, form = this.take('form'), stuff = this.take('stuff'), size = this.take('size'), built = this.take('built'), fell = this.take('fell'), maker = this.take('maker'), owner = this.take('owner');
    const f = form[0]?.o, s = stuff[0]?.o, m = size[0]?.o, y = built[0]?.o, z = fell[0]?.o, known = typeof f === 'string' ? FORM.get(f) : undefined, self = typeof f === 'string' && new RegExp(`\\b${f.replace(/[^a-z]/g, '')}`, 'i').test(q.title(this.id)), of = typeof s === 'string' && !(known?.group === 'grown' && known.stuff === s) ? s : undefined;
    const what: Bits = self && of === undefined ? [] : typeof f === 'string' && !(self && of !== undefined) ? [of !== undefined && HEAPS[f] === undefined ? an(`${of} ${f}`) : shape(f), of !== undefined && HEAPS[f] !== undefined ? ` in ${of}` : ''] : of !== undefined ? [`of ${of}`] : [];
    const long = Array.isArray(m) && m.length === 3 && (m as readonly Val[]).every((n) => typeof n === 'number') ? measure(m as readonly number[]) : undefined;
    // A lamp called the reading lamp need not be told it is a lamp, so long as something else is said of it.
    let also: readonly Fact[] = [];
    const placed = this.pile.some((g) => !this.done.has(g.k) && g.p === 'within' && this.plain(g) && g.t === undefined);
    if (what.length > 0 || (self && long !== undefined)) {
      const age = typeof y === 'number' ? (typeof z === 'number' && z <= q.now ? `, and stood from ${q.year(y)} to ${q.year(z)}` : `, ${this.kind === 'site' ? 'built' : 'made'} in ${q.year(y)}`) : '';
      this.tell([...form, ...stuff, ...(long === undefined ? [] : size), ...built, ...fell, ...maker], (x) => b(x.s, ` ${is(x)} `, what.length > 0 ? what : shorter(long), what.length === 0 || long === undefined ? '' : `, ${long}`, age, maker.length > 0 ? b(age.startsWith(', and') || age === '' ? ', made by ' : ' by ', objs(maker, q)) : '', typeof z === 'number' && !(age.startsWith(', and')) ? `, ${z <= q.now ? 'which came to an end' : 'which ends'} in ${q.year(z)}` : ''));
      if (long === undefined) for (const g of size) this.done.delete(g.k);
    } else { also = self && placed ? form : []; for (const g of [...form, ...stuff, ...size, ...built, ...fell, ...maker]) if (!also.includes(g)) this.done.delete(g.k); }
    this.where((x) => (this.kind === 'site' ? verb(x, 'stands', 'stand', 'stood') : verb(x, 'lies', 'lie', 'lay')), also);
    const state = this.take('state'), names = this.take('vouched'), sworn = names.length === 0 ? [] : b(objs(names, q), names.length > 1 || q.many(refOf(names[0])) ? ' swear to ' : ' swears to ');
    if (owner.length + state.length === 0) for (const g of names) this.done.delete(g.k);
    else this.tell([...owner, ...state, ...names], (x) => b(x.s, ' ', and([...(owner.length > 0 ? [b(`${verb(x, 'belongs', 'belong', 'belonged')} to `, objs(owner, q))] : []), ...(state[0] ? [b(`${is(x)} `, x.tense === 'now' ? 'now ' : '', q.value(state[0].o))] : [])]), names.length > 0 ? b(', and ', sworn, x.many ? 'them' : 'it') : ''));
  }
  private crowd(): void {
    const q = this.q, many = this.take('many'), lives = this.take('lives'), speaks = this.take('speaks'), built = this.take('built'), y = built[0]?.o;
    if (typeof y === 'number') this.tell(built, (x) => clauseOf(built[0] as Fact)(x, built[0] as Fact, q, built, 0));
    this.breath([
      { facts: many, say: (x: X) => (this.kind === 'people' ? [`${verb(x, 'numbers', 'number', 'numbered')} ${tale(amount(many[0] as Fact))}`] : [`${has(x)} ${tale(amount(many[0] as Fact))} members`]) },
      { facts: lives, say: (x: X) => b(verb(x, 'lives', 'live', 'lived'), ' in ', objs(lives, q)) },
      { facts: speaks, say: (x: X) => b(verb(x, 'speaks', 'speak', 'spoke'), ' ', objs(speaks, q)) },
    ]);
    this.trade();
  }
  private kindred(): void {
    const q = this.q, many = this.take('many'), eats = this.take('eats'), lives = this.take('lives');
    this.breath([{ facts: many, say: (x) => [`${verb(x, 'numbers', 'number', 'numbered')} ${tale(amount(many[0] as Fact))}`] }, { facts: eats, say: (x) => b(verb(x, 'lives', 'live', 'lived'), ' on ', objs(eats, q)) }, { facts: lives, say: (x) => b(is(x), ' to be found in ', objs(lives, q)) }]);
  }
  /** What is made there and what has to be brought. */
  private trade(): void {
    const q = this.q, makes = this.take('makes'), lacks = this.take('lacks');
    if (makes.length > 0 && lacks.length > 0) this.tell([...makes, ...lacks], (x) => b(x.s, ` ${verb(x, 'makes', 'make', 'made')} `, objs(makes, q), ', and ', objs(lacks, q), lacks.length > 1 || q.many(refOf(lacks[0])) ? ' have to be brought in' : ' has to be brought in'));
    else for (const f of [...makes, ...lacks]) this.done.delete(f.k);
  }
  private word(): void {
    const q = this.q, of = this.take('of-tongue'), sense = this.take('sense'), root = this.take('root'), spelt = this.take('spelt'), s = sense[0];
    if (of.length === 0 || !s) { for (const f of [...of, ...sense, ...root, ...spelt]) this.done.delete(f.k); return; }
    const t = str(s), whole = t === '' || /^[A-Z]/.test(t) || ended(t);
    this.tell([...of, ...sense], (x) => (whole ? b('In ', objs(of, q), ', ', x.s, ' means this: ', q.value(s.o)) : b(x.s, ' is ', objs(of, q), ' for “', q.prose(t), '”')));
    this.breath([{ facts: root, say: () => b('is made from ', and(root.map((f) => { const from = isRef(f.o) ? q.said(f.o.ref, 'of-tongue')?.o : undefined, same = isRef(from) && of.some((o) => isRef(o.o) && o.o.ref === from.ref); return b(isRef(from) && !same ? b('the ', q.name(from.ref), ' ') : '', q.ref(f.o)); }))) }, { facts: spelt, say: () => b('is said ', q.value((spelt[0] as Fact).o)) }]);
  }
  private deed(): void {
    const takes = this.take('takes'), reach = this.take('reach');
    if (takes.length > 0 && reach.length > 0) { this.held.push({ p: 'takes', facts: [...takes, ...reach], bits: [`It takes ${duration(amount(takes[0] as Fact))}, from no more than ${metres(amount(reach[0] as Fact))} away`] }); } else for (const f of [...takes, ...reach]) this.done.delete(f.k);
  }
  /** Sentences made early that belong further on. */
  private readonly held: { readonly p: string; readonly facts: readonly Fact[]; readonly bits: Bits }[] = [];

  /** Who ruled it, one after another, with the years when nobody is said to have. */
  private reigns(): void {
    const q = this.q, fs = this.pile.filter((f) => f.p === 'ruler' && !this.done.has(f.k) && f.m === 'Asserted' && (f.in === undefined || q.eyes.includes(f.in)) && f.t !== undefined && f.t[0] !== null).sort((x, y) => (x.t?.[0] ?? 0) - (y.t?.[0] ?? 0) || (x.t?.[1] ?? Infinity) - (y.t?.[1] ?? Infinity) || by(x.k, y.k));
    if (fs.length < 2) return;
    let last = -Infinity, prior: Fact | undefined, told = 0;
    for (const f of fs) {
      const [from, to] = f.t as Span, start = from as number, contested = q.rivals.has(f.k), gap = prior && start > last ? start - last : 0;
      const before: Bits = contested ? [told % 2 === 0 ? 'By one account ' : 'By another '] : [];
      // The empty years rest on whoever came before as well, whose end may be disputed when the next beginning is not.
      if (gap > 0 && prior) this.put([`Then for ${gap === 1 ? 'a year' : `${tale(gap)} years`} nobody is said to have ruled`], [prior, f], f.in === undefined ? {} : { in: f.in });
      if (contested) told++; else told = 0;
      const who = q.ref(f.o), follows = prior !== undefined && start === last && !contested && !q.rivals.has(prior.k);
      this.since = 0; this.done.add(f.k);
      const bits = follows ? b(before, who, to === null ? ' followed, and rules still' : ` followed, until ${q.year(to)}`) : b(before, who, to !== null && to <= q.now ? ' ruled' : q.many(refOf(f)) ? ' have ruled' : ' has ruled', prior ? '' : b(' ', q.name(this.id)), q.spell(f.t));
      this.put(bits, [f], f.in === undefined ? {} : { in: f.in });
      if (to === null || to > last) { last = to ?? Infinity; prior = f; }
    }
  }

  /** Everything still on the pile, question by question: what is so, then what is disputed, then what is supposed, then what each teller has. */
  private rest(): void {
    const q = this.q, order = orderOf(this.kind), left = this.pile.filter((f) => !this.done.has(f.k)), scopeRank = (f: Fact): string => (f.in === undefined || q.eyes.includes(f.in) ? '' : f.in), mood = (f: Fact): number => (f.m === 'Asserted' ? (q.rivals.has(f.k) ? 1 : 0) : f.m === 'Hypothetical' ? 2 : 3);
    const strength = (f: Fact): number => { const m = mapOf(f.o), s = m?.['strength']; return typeof s === 'number' ? s : m?.['when'] === undefined ? 0 : -1; };
    left.sort((x, y) => order(x.p) - order(y.p) || by(x.p, y.p) || by(scopeRank(x), scopeRank(y)) || mood(x) - mood(y) || (x.t?.[0] ?? -Infinity) - (y.t?.[0] ?? -Infinity) || by(spanKey(x.t), spanKey(y.t)) || strength(y) - strength(x) || Number(q.long(x)) - Number(q.long(y)) || by(q.sortable(x), q.sortable(y)) || by(x.k, y.k));
    const groups: { readonly key: string; readonly fs: Fact[] }[] = [];
    for (const f of left) { const key = canonical([f.p, scopeRank(f), mood(f), spanKey(f.t)]), g = groups[groups.length - 1]; if (g && g.key === key) g.fs.push(f); else groups.push({ key, fs: [f] }); }
    const early = (p: string): void => { for (const h of [...this.held]) if (order(h.p) <= order(p)) { this.held.splice(this.held.indexOf(h), 1); this.put(h.bits, h.facts); } };
    for (const { fs } of groups) {
      const f = fs[0] as Fact, outside = scopeRank(f) !== '', how = mood(f);
      early(f.p);
      if (f.p === 'step') { for (const g of fs) this.steps(g); continue; }
      if (!outside && how === 0) {
        if (EACH.has(f.p)) fs.forEach((g, i) => { this.tell([g], (x) => clauseOf(g)(x, g, q, fs, i), g.t); });
        else this.tell(fs, (x) => clauseOf(f)(x, f, q, fs, 0), f.t);
        continue;
      }
      // Whatever is disputed, supposed or only told is said one claim at a time, and by name.
      const together = how !== 1 && !EACH.has(f.p) && !(q.world.functional.has(f.p)) ? [fs] : fs.map((g) => [g]);
      together.forEach((gs, i) => { this.apart(gs, how, outside, how === 1 ? (i === 0 ? 'By one account' : 'By another') : ''); });
    }
    early('\uffff');
    for (const h of this.held.splice(0)) this.put(h.bits, h.facts);
  }
  private apart(gs: readonly Fact[], how: number, outside: boolean, account: string): void {
    const { bits, bare } = apart(this.q, this.id, gs, how, outside, account);
    this.since = bare ? this.since + 1 : 1;
    this.put(bits, gs, about(gs[0] as Fact));
  }
  private steps(f: Fact): void {
    const q = this.q, list = Array.isArray(f.o) ? f.o as readonly Val[] : [f.o], o = { m: f.m, ...(f.in !== undefined ? { in: f.in } : {}) };
    const lead = f.m === 'Counterfactual' ? 'It is not so: ' : f.m === 'Hypothetical' ? 'Perhaps: ' : '', scope = f.in !== undefined && !q.eyes.includes(f.in) ? q.scope(f.in, this.id) : [];
    list.forEach((s, i) => { const t = typeof s === 'string' ? s : mapOf(s)?.['text']; this.put(b(i === 0 ? b(scope, lead) : '', list.length === 1 ? '' : i === 0 ? 'First: ' : i === list.length - 1 ? 'Last: ' : 'Then: ', typeof t === 'string' ? q.prose(after(t)) : q.value(s)), [f], o); });
    if (list.length === 0) this.put(['Its steps are still to be written'], [f], o);
  }
}

// ── the book ────────────────────────────────────────────────────────────────────────────

const UNFILED = { id: 'unfiled', title: 'Unfiled', about: 'What has been said of things nobody has yet found a chapter for.' };
/** What of an entity this reader is given: with a telling, the nearest answer to each question; without one, every answer there is. */
function given(q: Scribe, id: Id): readonly Fact[] {
  const fs = q.view.of(id);
  if (q.eyes.length === 0) return fs;
  const near = new Map<string, Id | undefined>();
  for (const f of fs) if (q.world.functional.has(f.p) && !near.has(f.p)) near.set(f.p, q.eyes.find((e) => fs.some((g) => g.p === f.p && g.in === e)));
  return fs.filter((f) => (near.has(f.p) ? f.in === near.get(f.p) : f.in === undefined || q.eyes.includes(f.in)));
}
/** Claims whose value is a pattern: what they name, they have to do with. */
const PATTERNS: readonly string[] = ['on', 'needs-that', 'costs', 'does', 'step', 'after', 'lost', 'wants', 'tells'];
const isDial = (f: Fact): boolean => PREDICATES.get(f.p)?.chapter === 'physics';
const WHOLES: readonly string[] = ['within', 'part-of'];

class Book {
  private readonly facts = new Map<Id, readonly Fact[]>();
  private readonly shown = new Set<string>();
  constructor(readonly q: Scribe) {
    for (const s of uniq(q.view.facts.map((f) => f.s))) { const fs = given(q, s); if (fs.length > 0) this.facts.set(s, fs); for (const f of fs) this.shown.add(f.k); }
  }
  private key(id: Id): string { return `${this.q.title(id).replace(/^(?:the|an?) /i, '').toLowerCase()}\u0001${id}`; }
  private up(id: Id): Id | undefined { const o = this.q.said(id, 'within')?.o; return isRef(o) ? o.ref : undefined; }
  /** Where an entry comes in its chapter: places inside places, events by year, words under their tongue, the rest by name. */
  private place(id: Id, kind: string): string {
    const q = this.q, year = (n: number): string => String(Math.round((n + 1e9) * 1000)).padStart(16, '0');
    if (kind === 'event') { const w = q.said(id, 'when')?.o, d = q.said(id, 'day-of')?.o; return `1${typeof w === 'number' ? year(w) : '9'}${String(typeof d === 'number' ? d : 0).padStart(6, '0')}${this.key(id)}`; }
    if (kind === 'calendar') return `0${this.key(id)}`;
    if (kind === 'word') { const t = q.said(id, 'of-tongue')?.o; return `${isRef(t) ? this.key(t.ref) : '\uffff'}\u0002${this.key(id)}`; }
    if (kind === 'thread') return `${q.said(id, 'first')?.o === true ? 0 : 1}${this.key(id)}`;
    if (kind === 'region' || kind === 'place') { const line = [this.key(id)], met = new Set([id]); for (let x = this.up(id); x !== undefined && !met.has(x); x = this.up(x)) { met.add(x); line.unshift(this.key(x)); } return line.join('\u0002'); }
    if (kind === 'site' || kind === 'thing') { const x = this.up(id); return `${x === undefined ? '\uffff' : this.key(x)}\u0002${this.key(id)}`; }
    return this.key(id);
  }
  entry(id: Id, only?: (f: Fact) => boolean): Entry {
    const q = this.q, all = this.facts.get(id) ?? [], mine = only ? all.filter(only) : all, kind = q.kind(id);
    const settled = (f: Fact | undefined): f is Fact => f !== undefined && mine.includes(f) && f.t === undefined && !q.rivals.has(f.k) && (f.in === undefined || q.eyes.includes(f.in)) && typeof f.o === 'string';
    const head = [q.said(id, 'name'), q.said(id, 'kind')].filter(settled), told = q.said(id, 'says'), account = settled(told) ? told : undefined;
    const lead = account ? q.line(b(account.m === 'Hypothetical' ? 'Perhaps: ' : '', q.prose((account.o as string).trim())), [account, ...head], { of: [account], ...about(account) }) : null;
    let body = [...new Writer(q, id, mine.filter((f) => f !== account && !head.includes(f))).write()];
    if (!lead && head.length > 0) {
      const first = body[0], keys = head.map((f) => f.k);
      body = first ? [{ ...first, facts: [...first.facts, ...keys], disputed: first.disputed || keys.some((k) => q.quarrels.has(k)) }, ...body.slice(1)]
        : [q.line(b(q.name(id), q.many(id) ? ' are ' : ' is ', kind === '' ? 'a name' : q.many(id) ? 'here by name' : an(kind), kind === 'person' ? ', of whom nothing more has been written' : ', and nothing more has been written of ', kind === 'person' ? '' : q.many(id) ? 'them' : 'it'), head, about(head[0] as Fact))];
    }
    const partOf = only ? [] : [...new Set(WHOLES.flatMap((p) => mine.filter((f) => f.p === p && f.m !== 'Counterfactual').flatMap((f) => (isRef(f.o) ? [f.o.ref] : []))))];
    const from = only ? [] : q.view.to(id).filter((f) => this.shown.has(f.k) && f.s !== id), madeOf = uniq(from.filter((f) => WHOLES.includes(f.p) && f.m !== 'Counterfactual').map((f) => f.s)).sort((x, y) => by(this.key(x), this.key(y)));
    return { id, name: q.title(id), kind, lead, body, spoken: this.spoken(id, from.filter((f) => !WHOLES.includes(f.p))), partOf, madeOf, disputed: uniq(mine.flatMap((f) => q.quarrels.get(f.k) ?? [])).length };
  }
  /** What is said of it elsewhere, each in the words of the entry it comes from; and where several say the same, once. */
  private spoken(id: Id, from: readonly Fact[]): readonly Sentence[] {
    const q = this.q, out: { readonly at: string; readonly s: Sentence }[] = [], groups = new Map<string, Fact[]>();
    const mine = this.facts.get(id) ?? [], named = q.title(id).toLowerCase();
    for (const f of from) {
      // Said already, from this side: whoever holds a thing rules it, and somebody is always at their own death.
      if (f.p === 'ruler' && mine.some((g) => g.p === 'holds' && isRef(g.o) && g.o.ref === f.s && spanKey(g.t) === spanKey(f.t) && g.in === f.in) || (f.p === 'holds' && mine.some((g) => g.p === 'ruler' && isRef(g.o) && g.o.ref === f.s && spanKey(g.t) === spanKey(f.t) && g.in === f.in)) || (f.p === 'who' && asOf(f.o) === undefined && q.title(f.s).toLowerCase().includes(named))) continue;
      const together = isRef(f.o) && asOf(f.o) === undefined && f.in === undefined && f.m === 'Asserted' && !EACH.has(f.p) && !q.quarrels.has(f.k), loose = PATTERNS.includes(f.p) && !refsIn(typeof f.o === 'object' ? (mapOf(f.o)?.['says'] ?? mapOf(f.o)?.['text'] ?? null) : f.o).includes(id);
      const key = canonical(loose ? ['~'] : together ? [f.p, spanKey(f.t)] : [f.p, f.k]), g = groups.get(key);
      if (g) g.push(f); else groups.set(key, [f]);
    }
    for (const [key, fs] of groups) {
      fs.sort((x, y) => by(this.key(x.s), this.key(y.s)) || by(x.k, y.k));
      const f = fs[0] as Fact, who = uniq(fs.map((x) => x.s)).sort((x, y) => by(this.key(x), this.key(y))), they = who.length > 7 ? b(and(who.slice(0, 5).map((w): Bits => [q.name(w)]), ', ', ', '), ` and ${tale(who.length - 5)} others`) : names(who.map((w): Bits => [q.name(w)]));
      if (key === canonical(['~'])) {
        const acts = who.filter((w) => ['deed', 'law', 'thread'].includes(q.kind(w))), minds = who.filter((w) => !acts.includes(w)), few = (ws: readonly Id[]): Bits => (ws.length > 7 ? b(and(ws.slice(0, 5).map((w): Bits => [q.name(w)]), ', ', ', '), ` and ${tale(ws.length - 5)} others`) : and(ws.map((w): Bits => [q.name(w)])));
        out.push({ at: '\uffff', s: q.line(b(q.name(id), q.many(id) ? ' come into ' : ' comes into ', acts.length > 0 ? few(acts) : '', acts.length > 0 && minds.length > 0 ? ', and into ' : '', minds.length > 0 ? b('what ', few(minds), minds.length > 1 || q.many(minds[0] as Id) ? ' want or say' : ' wants or says') : ''), fs) });
        continue;
      }
      if (who.length > 1) {
        const over = who.every((w) => q.gone(w)), x: X = { s: they, them: they, own: b(they, "'s"), many: true, tense: q.tense(f.t, over), years: q.spell(f.t) };
        out.push({ at: `${String(rank(f.p)).padStart(4, '0')}${this.key(f.s)}`, s: q.line(f.p === 'kind' ? they : clauseOf(f)(x, f, q, [f], 0), fs) });
        continue;
      }
      for (const g of fs) {
        const outside = g.in !== undefined && !q.eyes.includes(g.in), { bits, bare } = apart(q, g.s, [g], g.m === 'Hypothetical' ? 2 : g.m === 'Counterfactual' ? 3 : 0, outside, '');
        out.push({ at: `${String(rank(g.p)).padStart(4, '0')}${this.key(g.s)}`, s: q.line(bare ? b(q.name(g.s), ': ', bits) : bits, [g], about(g)) });
      }
    }
    return out.sort((x, y) => by(x.at, y.at) || by(x.s.facts[0] ?? '', y.s.facts[0] ?? '')).map((x) => x.s);
  }
  /** Which entries are in which chapter, in the order they are read. The world itself opens the first two. */
  order(): readonly { readonly id: string; readonly title: string; readonly about: string; readonly ids: readonly Id[] }[] {
    const q = this.q, ids = new Map<string, Id[]>(), world = this.facts.get(WORLD) ?? [];
    for (const id of this.facts.keys()) if (id !== WORLD) { const c = CHAPTER_OF_KIND.get(q.kind(id)) ?? UNFILED.id, l = ids.get(c); if (l) l.push(id); else ids.set(c, [id]); }
    return [...CHAPTERS, UNFILED].map((c) => {
      const at = (ids.get(c.id) ?? []).map((id) => ({ id, at: this.place(id, q.kind(id)) })).sort((x, y) => by(x.at, y.at) || by(x.id, y.id)).map((x) => x.id), here = c.id === 'premise' ? world.some((f) => !isDial(f)) : c.id === 'physics' && world.some(isDial);
      return { id: c.id, title: c.title, about: c.about, ids: here ? [WORLD, ...at] : at };
    }).filter((c) => c.id !== UNFILED.id || c.ids.length > 0);
  }
  chapters(): CodexChapter[] { return this.order().map(({ ids, ...c }) => ({ ...c, entries: ids.map((id) => (id === WORLD ? this.entry(id, (f) => isDial(f) === (c.id === 'physics')) : this.entry(id))) })); }
}
/**
 * Written from the view, not the year: a claim with a span is always shown, with its years ("ruled 489 to 513"), and the present tense is kept for what holds
 * now. Dates are in the calendar @world counts by, and in the teller's own inside a telling; `slack` is written "about". A last chapter, Unfiled, holds
 * every entity whose kind has no chapter, and an unknown predicate is written under its own name: nothing said is ever missing from the book.
 * With `telling`, the book as that voice has it.
 */
export function codex(world: World, view: View, canon: Canon, telling?: Id): CodexChapter[] { return new Book(new Scribe(world, view, canon, telling ?? world.through ?? undefined)).chapters(); }

/** One claim as a sentence of the book, with whose telling it is, how sure, and the thing called by its name. */
export function sentence(world: World, view: View, canon: Canon, f: Fact): Sentence {
  const q = new Scribe(world, view, canon), { bits, bare } = apart(q, f.s, [f], f.m === 'Hypothetical' ? 2 : f.m === 'Counterfactual' ? 3 : 0, f.in !== undefined, '');
  return q.line(bare ? b(q.name(f.s), ': ', bits) : bits, [f], about(f));
}

// ── years ───────────────────────────────────────────────────────────────────────────────

const NOBODY: Canon = new Map();
/** Events, births, deaths, beginnings, ends, and the start of every dated claim, both sides where a year is disputed. By year, then day, then id. */
export function timeline(world: World, view: View): readonly { readonly year: number; readonly day?: number; readonly about: boolean; readonly id: Id; readonly text: string; readonly facts: readonly string[]; readonly disputed: boolean }[] {
  const q = new Scribe(world, view, NOBODY), out: { year: number; day?: number; about: boolean; id: Id; text: string; facts: string[]; disputed: boolean }[] = [];
  const add = (f: Fact, year: number, say: Bits, more: { readonly day?: number; readonly about?: boolean; readonly with?: readonly Fact[] } = {}): void => {
    const s = q.line(b(f.in === undefined ? '' : q.scope(f.in, f.s), f.m === 'Hypothetical' ? 'perhaps ' : '', say), [f, ...(more.with ?? [])]);
    out.push({ year, ...(more.day !== undefined ? { day: more.day } : {}), about: more.about === true, id: f.s, text: s.text, facts: [...s.facts], disputed: s.disputed });
  };
  const holds = new Map<string, Fact>(), kept = new Set<string>(), key = (who: Id, what: Id, t: Span | undefined, scope: Id | undefined): string => canonical([who, what, spanKey(t), scope ?? null]);
  for (const f of view.facts) if (f.p === 'holds' && f.m === 'Asserted' && isRef(f.o)) holds.set(key(f.s, f.o.ref, f.t, f.in), f);
  // To rule a thing and to hold it from the same year is one beginning.
  for (const f of view.facts) if (f.p === 'ruler' && isRef(f.o)) { const h = holds.get(key(f.o.ref, f.s, f.t, f.in)); if (h) kept.add(h.k); }
  for (const f of view.facts) {
    if (f.m === 'Counterfactual') continue;
    const name: Bits = [q.name(f.s)], n = f.o, many = q.many(f.s);
    if (typeof n === 'number' && f.p === 'when') {
      const slack = view.of(f.s, 'slack').filter((g) => g.m === 'Asserted' && g.in === f.in), day = view.of(f.s, 'day-of').filter((g) => g.m === 'Asserted' && g.in === f.in), d = day.length === 1 ? day[0]?.o : undefined;
      add(f, n, name, { ...(typeof d === 'number' ? { day: d } : {}), about: slack.some((g) => typeof g.o === 'number' && g.o > 0), with: [...slack, ...day] });
    } else if (typeof n === 'number' && f.p === 'ended') { if (!view.of(f.s, 'when').some((g) => g.o === n && g.m === f.m && g.in === f.in)) add(f, n, b('the end of ', name)); else { const e = out.find((x) => x.id === f.s && x.year === n); if (e) e.facts.push(f.k); else kept.add(f.k); } }
    else if (typeof n === 'number' && f.p === 'born') add(f, n, b(name, many ? ' are born' : ' is born'));
    else if (typeof n === 'number' && f.p === 'died') add(f, n, b(name, many ? ' die' : ' dies'));
    else if (typeof n === 'number' && f.p === 'built') add(f, n, b(name, ` ${(BEGAN[q.kind(f.s)] ?? 'begins').replace('was', many ? 'are' : 'is').replace(/^began$/, 'begins')}`));
    else if (typeof n === 'number' && f.p === 'fell') add(f, n, b(name, many ? ' come to an end' : ' comes to an end'));
    if (f.t && f.t[0] !== null && !kept.has(f.k)) {
      const h = f.p === 'ruler' && isRef(f.o) ? holds.get(key(f.o.ref, f.s, f.t, f.in)) : undefined, x: X = { ...q.about(f.s, undefined, true, false), years: '' };
      add(f, f.t[0], f.p === 'ruler' ? b(q.ref(f.o), q.many(refOf(f)) ? ' come to rule ' : ' comes to rule ', name) : f.p === 'wed' ? b(name, ' weds ', q.ref(f.o)) : f.p === 'holds' ? b(name, ' comes to hold ', q.ref(f.o)) : b('from now on ', clauseOf(f)(x, f, q, [f], 0)), h ? { with: [h] } : {});
    }
  }
  // An event that ended the year it began may be met after its end was.
  for (const f of view.facts) if (f.p === 'ended' && kept.has(f.k)) out.find((x) => x.id === f.s && x.year === f.o)?.facts.push(f.k);
  return out.sort((x, y) => x.year - y.year || (x.day ?? 0) - (y.day ?? 0) || by(x.id, y.id) || by(x.text, y.text));
}

// ── why ─────────────────────────────────────────────────────────────────────────────────

export interface Why {
  readonly fact: Fact;
  readonly focus: number;
  readonly said: readonly { readonly by: Pubkey; readonly commit: Commit; readonly m: Modal; readonly cause: Cause }[];
  /** Who has relied on it without saying it. */
  readonly used: readonly Pubkey[];
  readonly strangers: number;
  /** What it rests on, and what rests on it. */
  readonly because: readonly Fact[];
  readonly upholds: readonly Fact[];
  /** What it replaced, oldest first. */
  readonly was: readonly { readonly o: string; readonly by: Pubkey; readonly commit: Commit }[];
  /** Ids of the paradoxes it is in: view.paradoxes says what each is. */
  readonly disputes: readonly string[];
}
/** Why a thing is here: every claim about it, who said it, what it rests on, what it replaced. */
export function why(store: Store, view: View, canon: Canon, about: { readonly entity: Id } | { readonly fact: string }): readonly Why[] {
  const v = inside(view), one = 'fact' in about ? view.fact(about.fact) : undefined, facts = 'fact' in about ? (one ? [one] : []) : [...view.of(about.entity)].sort((x, y) => rank(x.p) - rank(y.p) || by(x.p, y.p) || by(x.k, y.k));
  const unique = (ks: Iterable<string | undefined>, but: string): readonly Fact[] => uniq([...ks].filter((k): k is string => k !== undefined && k !== but)).flatMap((k) => view.fact(k) ?? []);
  const on = new Map<string, Set<string>>();
  for (const g of view.facts) for (const ds of g.because) for (const d of ds) { const k = v.keyOf(d); if (k !== undefined) { const s = on.get(k); if (s) s.add(g.k); else on.set(k, new Set([g.k])); } }
  const commitOf = (dot: string): Commit | undefined => store.commits.get(dot.slice(0, 64)), sayOf = (dot: string): Say | undefined => { const op = commitOf(dot)?.ops[Number(dot.slice(65))]; return op?.op === 'say' ? op : undefined; };
  return facts.map((f): Why => {
    const s = canon.get(f.k), voices = v.voices(f.k), when = new Map(store.inOrder(new Set(voices.map((x) => x.at))).map((c, i) => [c, i]));
    const said = [...voices].sort((x, y) => (when.get(x.at) ?? 0) - (when.get(y.at) ?? 0) || by(x.dot, y.dot)).flatMap((x) => { const commit = store.commits.get(x.at); return commit ? [{ by: x.by, commit, m: x.op.m ?? 'Asserted', cause: causeOf(store, commit).cause }] : []; });
    // Back through whatever each saying was put in place of, and what that was put in place of.
    const met = new Set<string>(), todo = voices.flatMap((x) => x.op.over ?? []), old: { readonly dot: string; readonly o: string; readonly commit: Commit }[] = [];
    for (let d = todo.pop(); d !== undefined; d = todo.pop()) {
      const say = sayOf(d), commit = commitOf(d);
      if (met.has(d) || !say || !commit) continue;
      met.add(d);
      if (say.p !== f.p || v.find(say.s) !== f.s) continue;
      if (v.keyOf(d) !== f.k) old.push({ dot: d, o: v.words.value(say.o, say.p), commit });
      todo.push(...(say.over ?? []));
    }
    const age = new Map(store.inOrder(new Set(old.map((x) => x.commit.id))).map((c, i) => [c, i]));
    return {
      fact: f, focus: s?.focus ?? 0, said, used: s?.used ?? [], strangers: s?.strangers ?? 0,
      because: unique(f.because.flat().map((d) => v.keyOf(d)), f.k), upholds: unique(on.get(f.k) ?? [], f.k),
      was: old.sort((x, y) => (age.get(x.commit.id) ?? 0) - (age.get(y.commit.id) ?? 0) || by(x.dot, y.dot)).map((x) => ({ o: x.o, by: x.commit.author, commit: x.commit })),
      disputes: view.paradoxes.filter((p) => p.facts.includes(f.k)).map((p) => p.id),
    };
  });
}

/**
 * A family and its reigns, drawn from what was said: parents, partners, children; and who ruled it, when, with the gaps: `who` is null where nobody is
 * said to have. `over`: that reign shares years with another. Where nobody is said to have ruled a thing, whoever held it from one year to another did.
 */
export function kin(view: View, id: Id): { readonly parents: readonly Id[]; readonly wed: readonly { readonly id: Id; readonly from?: number; readonly to?: number }[]; readonly children: readonly Id[]; readonly reigns: readonly { readonly who: Id | null; readonly from: number; readonly to: number | null; readonly over: boolean }[] } {
  const sure = (f: Fact): boolean => f.m === 'Asserted' && f.in === undefined, refs = (fs: readonly Fact[]): readonly { readonly id: Id; readonly t: Span | undefined }[] => fs.filter(sure).flatMap((f) => (isRef(f.o) ? [{ id: f.o.ref, t: f.t }] : []));
  const me = inside(view).find(id), bornIn = (x: Id): number => { const n = view.of(x, 'born').find(sure)?.o; return typeof n === 'number' ? n : Infinity; }, eldest = (xs: readonly Id[]): readonly Id[] => uniq(xs).sort((x, y) => (bornIn(x) === bornIn(y) ? by(x, y) : bornIn(x) - bornIn(y)));
  const wed = new Map<string, { readonly id: Id; readonly from?: number; readonly to?: number }>();
  for (const w of [...refs(view.of(id, 'wed')), ...view.to(id).filter((f) => f.p === 'wed' && sure(f)).map((f) => ({ id: f.s, t: f.t }))]) {
    const m = { id: w.id, ...(w.t && w.t[0] !== null ? { from: w.t[0] } : {}), ...(w.t && w.t[1] !== null ? { to: w.t[1] } : {}) };
    if (w.id !== me) wed.set(canonical(m), m);
  }
  const dated = (fs: readonly { readonly id: Id; readonly t: Span | undefined }[]): readonly { readonly who: Id; readonly from: number; readonly to: number | null }[] => fs.flatMap((r) => (r.t && r.t[0] !== null ? [{ who: r.id, from: r.t[0], to: r.t[1] }] : []));
  const said = dated(refs(view.of(id, 'ruler'))), held = said.length > 0 ? said : dated(view.to(id).filter((f) => f.p === 'holds' && sure(f)).map((f) => ({ id: f.s, t: f.t })));
  const rows = [...held].sort((x, y) => x.from - y.from || (x.to ?? Infinity) - (y.to ?? Infinity) || by(x.who, y.who)), reigns: { readonly who: Id | null; readonly from: number; readonly to: number | null; readonly over: boolean }[] = [];
  let end = Infinity;
  rows.forEach((r, i) => {
    if (i > 0 && r.from > end) reigns.push({ who: null, from: end, to: r.from, over: false });
    reigns.push({ ...r, over: rows.some((o) => o !== r && overlap([o.from, o.to], [r.from, r.to])) });
    end = i === 0 ? r.to ?? Infinity : Math.max(end, r.to ?? Infinity);
  });
  return {
    parents: eldest(refs(view.of(id, 'child-of')).map((r) => r.id)), children: eldest(view.to(id).filter((f) => f.p === 'child-of' && sure(f)).map((f) => f.s)),
    wed: [...wed.values()].sort((x, y) => (x.from ?? -Infinity) - (y.from ?? -Infinity) || by(x.id, y.id) || (x.to ?? Infinity) - (y.to ?? Infinity)), reigns,
  };
}

// ── there and back in Markdown ──────────────────────────────────────────────────────────

/** Labels as a writer sees them. Where two questions share one, the second goes by its own name. */
const [NAMED, ASKS] = ((): readonly [ReadonlyMap<string, string>, ReadonlyMap<string, string>] => { const to = new Map<string, string>(), from = new Map<string, string>(); for (const p of PREDICATES.values()) { const l = from.has(p.label.toLowerCase()) ? p.p : p.label; to.set(p.p, l); from.set(l.toLowerCase(), p.p); } return [to, from]; })();
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
const code = (v: Val): string => `\`${canonical(v).replace(/`/g, '\\u0060')}\``;
const uncode = (s: string): Val | undefined => { try { return JSON.parse(s) as Val; } catch { return undefined; } };
const POINTER = /^\[([^\]]*)\]\(#([^)\s]+)\)(?:, (.+))?$/;
type Said = { readonly ok: Val } | { readonly why: string };
/** Reads a value written after a label. `named` finds an entry by what it is called. */
function readValue(p: string, s: string, named: (name: string) => readonly Id[]): Said {
  const row = PREDICATES.get(p), whole = /^`(.*)`$/.exec(s), at = POINTER.exec(s), n = /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : undefined, yes = /^yes$/i.test(s) ? true : /^no$/i.test(s) ? false : undefined;
  if (whole) { const v = uncode(whole[1] as string); if (v !== undefined) return { ok: v }; }
  if (s === '') return { why: 'nothing is written after it' };
  const point = (): Said | undefined => {
    if (!at) return undefined;
    const id = at[2] as string, meant = named(at[1] as string);
    if (meant.length > 0 && !meant.includes(id)) return { why: `the words say ${at[1] as string} and the mark says ${id}: change both, or neither` };
    return { ok: at[3] === undefined ? { ref: id } : { as: at[3], ref: id } };
  };
  switch (row?.type) {
    case 'number': return n === undefined ? { why: 'a number was wanted' } : { ok: n };
    case 'yes': return yes === undefined ? { why: 'yes or no was wanted' } : { ok: yes };
    case 'ref': {
      const linked = point(), id = /^(?:\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|#(\S+))$/.exec(s), meant = named(s);
      return linked ?? (id ? { ok: { ref: (id[1] ?? id[2]) as string } } : meant.length === 1 ? { ok: { ref: meant[0] as string } } : { why: meant.length === 0 ? `nothing here is called ${s}: begin that entry first` : `${num(meant.length)} things here are called ${s}: write [${s}](#its-mark)` });
    }
    case 'point': case 'size': { const xs = s.replace(/^\[|\]$/g, '').split(/\s*,\s*/).map((x) => (/^-?\d+(?:\.\d+)?$/.test(x) ? Number(x) : NaN)); return xs.length === (row.type === 'size' ? 3 : 2) && xs.every((x) => x === x) ? { ok: xs } : { why: `${row.type === 'size' ? 'three' : 'two'} numbers with commas between them were wanted` }; }
    case 'json': {
      if (row.plain === undefined) return { why: 'this can only be changed in the world, or as the `marks` it was written in' };
      const m = /^(.*?)\s*`(\{.*\})`$/.exec(s), rest = m ? mapOf(uncode(m[2] as string)) : undefined;
      return m && rest ? { ok: { ...rest, [row.plain]: m[1] as string } } : { ok: s };
    }
    case 'text': case 'word': return { ok: s };
    default: return point() ?? { ok: n ?? yes ?? s };
  }
}
const NOTE = /^(.*?) ?\(((?:from -?[\d.]+(?: until -?[\d.]+)?|until -?[\d.]+|according to \[[^\]]*\]\(#[^)\s]+\)|in \[[^\]]*\]\(#[^)\s]+\)|perhaps|not so)(?:; (?:according to \[[^\]]*\]\(#[^)\s]+\)|in \[[^\]]*\]\(#[^)\s]+\)|perhaps|not so))*)\)$/;
interface Row { readonly p: string; readonly o: Val; readonly t?: Span; readonly in?: Id; readonly m?: Modal }
/** Takes "(from 455 until 489; according to [the Roll](#roll); perhaps)" off the end of a line. */
function readNote(line: string): { readonly body: string; readonly note: Omit<Row, 'p' | 'o'> } {
  const m = NOTE.exec(line);
  if (!m) return { body: line, note: {} };
  const s = m[2] as string, from = /(?:^|; )from (-?[\d.]+)/.exec(s), to = /until (-?[\d.]+)/.exec(s), scope = /(?:according to|in) \[[^\]]*\]\(#([^)\s]+)\)/.exec(s);
  return { body: m[1] as string, note: { ...(from || to ? { t: [from ? Number(from[1]) : null, to ? Number(to[1]) : null] as const } : {}), ...(scope ? { in: scope[1] as string } : {}), ...(/(?:^|; )perhaps/.test(s) ? { m: 'Hypothetical' as const } : /(?:^|; )not so/.test(s) ? { m: 'Counterfactual' as const } : {}) } };
}
/** One claim as lines of a book. It is read back before it is let stand, and whatever would not come back the same is given in its marks. */
function writeRow(f: Fact, title: (id: Id) => string, place: (id: Id) => boolean): string {
  const link = (id: Id): string => `[${title(id).replace(/[[\]\n]/g, ' ')}](#${id})`, row = PREDICATES.get(f.p), notes = [...(f.t ? [[f.t[0] === null ? '' : `from ${f.t[0]}`, f.t[1] === null ? '' : `until ${f.t[1]}`].filter((x) => x !== '').join(' ')] : []), ...(f.in !== undefined ? [`${place(f.in) ? 'in' : 'according to'} ${link(f.in)}`] : []), ...(f.m === 'Hypothetical' ? ['perhaps'] : f.m === 'Counterfactual' ? ['not so'] : [])];
  const note = notes.length > 0 ? ` (${notes.join('; ')})` : '', head = `- ${NAMED.get(f.p) ?? f.p}:`;
  const plain = (v: Val): string => {
    let s = code(v);
    if (typeof v === 'string') s = v; else if (typeof v === 'number') s = String(v); else if (typeof v === 'boolean') s = v ? 'yes' : 'no'; else if (isRef(v)) s = `${link(v.ref)}${asOf(v) === undefined ? '' : `, ${asOf(v) ?? ''}`}`;
    else if (Array.isArray(v) && (row?.type === 'point' || row?.type === 'size')) s = v.map(String).join(', ');
    else if (row?.plain !== undefined) { const m = mapOf(v), t = m?.[row.plain]; if (m && typeof t === 'string') { const { [row.plain]: _, ...rest } = m; s = `${t} ${code(rest)}`; } }
    // A line is read whole and trimmed, so that is what is tried.
    const back = s === squash(s) && Object.keys(readNote(s).note).length === 0 ? readValue(f.p, s, () => []) : { why: '' };
    return 'ok' in back && canonical(back.ok) === canonical(v) ? s : code(v);
  };
  if (row?.plain !== undefined && Array.isArray(f.o) && f.o.length > 0 && (f.o as readonly Val[]).every((v) => typeof v === 'string' || typeof mapOf(v)?.[row.plain as string] === 'string')) return [`${head}${note}`, ...(f.o as readonly Val[]).map((v, i) => `  ${i + 1}. ${plain(v)}`)].join('\n');
  return `${head} ${plain(f.o)}${note}`;
}
/** Which claims stand in the heading and under it as prose. Only where there is one answer, said by nobody in particular and for good. */
function fronts(fs: readonly Fact[]): { readonly name?: Fact; readonly says?: Fact } {
  const only = (p: string): Fact | undefined => { const xs = fs.filter((f) => f.p === p && f.m === 'Asserted' && f.in === undefined && f.t === undefined); return xs.length === 1 ? xs[0] : undefined; }, name = only('name'), says = only('says');
  const line = (f: Fact | undefined): f is Fact => f !== undefined && typeof f.o === 'string' && f.o === f.o.trim() && f.o !== '';
  return { ...(line(name) && !/[\n{}]/.test(name.o as string) ? { name } : {}), ...(line(says) && !/^\s*(?:[-*#]|\d+\. )/m.test(says.o as string) && !/\n\s*\n\s*\n|[ \t]+\n|\n[ \t]+/.test(says.o as string) ? { says } : {}) };
}
/**
 * The whole world as a Markdown book: `## Name {#id}`, then its account, then `- label: value`. After a value, in brackets, may come its years, whose telling
 * it is, and how sure: `(from 455 until 489; according to [the Roll](#roll); perhaps)`. Years are the world's own. What has no plain way of being written is
 * given in `marks`, as it was said.
 */
export function book(world: World, view: View, canon: Canon, title: string): string {
  const q = new Scribe(world, view, canon), name = (id: Id): string => q.title(id), place = (id: Id): boolean => ['place', 'region'].includes(q.kind(id)), out: string[] = [`# ${squash(title)}`];
  for (const c of new Book(q).order()) {
    if (c.ids.length === 0) continue;
    out.push(`# ${c.title}`, `*${c.about}*`);
    for (const id of c.ids) {
      const fs = [...view.of(id)].filter((f) => id !== WORLD || isDial(f) === (c.id === 'physics')), front = fronts(view.of(id)), order = orderOf(q.kind(id));
      const rows = fs.filter((f) => f !== front.name && f !== front.says).sort((x, y) => order(x.p) - order(y.p) || by(x.p, y.p) || by(x.in ?? '', y.in ?? '') || (x.t?.[0] ?? -Infinity) - (y.t?.[0] ?? -Infinity) || by(q.sortable(x), q.sortable(y)) || by(x.k, y.k));
      out.push(`## ${squash(name(id)).replace(/[{}]/g, '')} {#${id}}`, ...(front.says && fs.includes(front.says) ? [front.says.o as string] : []), ...(rows.length > 0 ? [rows.map((f) => writeRow(f, name, place)).join('\n')] : []));
    }
  }
  return `${out.join('\n\n')}\n`;
}

interface Section { readonly heads: string[]; readonly prose: string[]; readonly rows: { readonly line: string; readonly row: Row }[] }
/**
 * Reads the shape `book` writes and returns only what changed, as [subject, predicate, value] to say and fact keys to replace. Loose prose under a heading
 * is its account. Nothing is guessed: what cannot be read, and what has been left out, is given back in `unread` with what to do. A line's years, telling and
 * sureness come with it where it has any, and must be said with it.
 */
export function readBook(text: string, view: View): { readonly says: readonly { readonly s: Id; readonly p: string; readonly o: Val; readonly was?: string; readonly t?: Span; readonly in?: Id; readonly m?: Modal }[]; readonly unread: readonly string[] } {
  const v = inside(view), says: { readonly s: Id; readonly p: string; readonly o: Val; readonly was?: string; readonly t?: Span; readonly in?: Id; readonly m?: Modal }[] = [], unread: string[] = [], called = new Map<string, Id[]>(), bare = (s: string): string => squash(s).toLowerCase().replace(/^(?:the|an?) /, '');
  for (const f of view.facts) if (f.p === 'name' && f.m === 'Asserted' && typeof f.o === 'string') { const k = bare(f.o), l = called.get(k); if (!l) called.set(k, [f.s]); else if (!l.includes(f.s)) l.push(f.s); }
  const named = (s: string): readonly Id[] => called.get(bare(s)) ?? [], sections = new Map<Id, Section>(), abouts = new Set([...CHAPTERS, UNFILED].map((c) => `*${c.about}*`));
  let at: Id | null = null, lost = false, list: { readonly line: string; readonly p: string; readonly note: Omit<Row, 'p' | 'o'>; readonly items: Val[] } | null = null;
  const close = (): void => { if (list && at !== null) { if (list.items.length > 0) sections.get(at)?.rows.push({ line: list.line, row: { p: list.p, o: list.items, ...list.note } }); else unread.push(`"${list.line}": nothing is written after it.`); } list = null; };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim(), heading = /^##\s+(.*?)\s*(?:\{#([^}\s]+)\})?$/.exec(line), item = /^\s+\d+[.)]\s+(.*)$/.exec(raw);
    if (list && item) { const r = readValue(list.p, squash(item[1] as string), named); if ('ok' in r) list.items.push(r.ok); else unread.push(`"${line}": ${r.why}.`); continue; }
    if (line !== '') close();
    if (heading) {
      const name = heading[1] as string, ids: readonly Id[] = heading[2] !== undefined ? [v.find(heading[2])] : named(name), id = ids.length === 1 ? ids[0] as Id : null;
      at = id !== null && ID.test(id) ? id : null; lost = at === null;
      if (at === null) { unread.push(`"${line}": ${ids.length > 1 ? 'more than one entry has that name' : 'no entry has that name'}. Put its mark after it, like ${name === '' ? 'Name' : name} {#${bare(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'a-mark'}}, to say which it is or to begin it.`); continue; }
      const s = sections.get(at);
      if (s) s.heads.push(name); else sections.set(at, { heads: [name], prose: [], rows: [] });
    } else if (/^#(?:\s|$)/.test(line)) { at = null; lost = false; } else if (at === null) {
      if (line !== '' && !abouts.has(line) && !lost) unread.push(`"${short30(line)}": it stands under no entry. Put it under the heading of whatever it is about.`);
    } else {
      const s = sections.get(at) as Section, row = /^[-*]\s+([^:]+?):\s*(.*)$/.exec(line);
      if (!row) { if (/^[-*]\s/.test(line)) unread.push(`"${short30(line)}" under ${s.heads[0] ?? at}: a line is a label, a colon and what is so.`); else if (line !== '' || s.prose.length > 0) s.prose.push(line); continue; }
      const said = (row[1] as string).toLowerCase(), p = ASKS.get(said) ?? (P_SHAPE.test(said) ? said : undefined), { body, note } = readNote(squash(row[2] as string));
      if (p === undefined) { unread.push(`"${short30(line)}" under ${s.heads[0] ?? at}: nothing is asked under the label "${row[1] as string}".`); continue; }
      if (body === '' && PREDICATES.get(p)?.plain !== undefined) { list = { line, p, note, items: [] }; continue; }
      const r = readValue(p, body, named);
      if ('ok' in r) s.rows.push({ line, row: { p, o: r.ok, ...note } }); else unread.push(`"${short30(line)}" under ${s.heads[0] ?? at}: ${r.why}.`);
    }
  }
  close();

  for (const [s, sec] of sections) {
    const facts = view.of(s), front = fronts(facts), left = new Map(facts.map((f) => [f.k, f])), head = squash(sec.heads.find((h) => front.name && squash(h) !== squash(front.name.o as string)) ?? sec.heads[0] ?? ''), prose = sec.prose.join('\n').trim(), spare: { readonly line: string; readonly row: Row }[] = [];
    const say = (row: Row, was?: Fact): void => { says.push({ s, ...row, ...(was ? { was: was.k } : {}) }); };
    // The world is written up twice, and what is missing from one half may be in the other.
    const whole = s !== WORLD || sec.heads.length > 1;
    if (front.name) { left.delete(front.name.k); if (head !== '' && head !== squash(front.name.o as string)) say({ p: 'name', o: head }, front.name); }
    else if (head !== '' && !facts.some((f) => f.p === 'name') && (facts.length === 0 || bare(head) !== bare(v.words.name(s)))) say({ p: 'name', o: head });
    if (front.says) { left.delete(front.says.k); if (prose !== '' && squash(prose) !== squash(front.says.o as string)) say({ p: 'says', o: prose }, front.says); else if (prose === '' && whole) unread.push(`${head}: its account is not in this book. Nothing was taken back: take it back in the world if that is what you want.`); } else if (prose !== '') { if (facts.some((f) => f.p === 'says' && f.m === 'Asserted' && f.in === undefined)) unread.push(`"${short30(prose)}" under ${head}: it has more than one account already. Change one of the lines that begin "- account".`); else say({ p: 'says', o: prose }); }
    for (const r of sec.rows) {
      const k = factKey({ s, ...r.row });
      if (left.delete(k)) continue;
      // The same words with their lines broken elsewhere are the same words.
      const same = [...left.values()].find((f) => f.p === r.row.p && typeof f.o === 'string' && typeof r.row.o === 'string' && squash(f.o) === squash(r.row.o) && alike(f, r.row));
      if (same) left.delete(same.k); else if (!facts.some((f) => f.k === k)) spare.push(r);
    }
    for (const strict of [true, false]) for (const r of [...spare]) {
      const was = [...left.values()].filter((f) => f.p === r.row.p && (!strict || alike(f, r.row))).sort((x, y) => near(y, r.row) - near(x, r.row) || by(x.k, y.k))[0];
      if (!was) continue;
      left.delete(was.k); spare.splice(spare.indexOf(r), 1); say(r.row, was);
    }
    for (const r of spare) say(r.row);
    const missing = [...left.values()].filter((f) => whole || isDial(f) === sec.rows.some((r) => PREDICATES.get(r.row.p)?.chapter === 'physics'));
    for (const f of missing.sort((x, y) => rank(x.p) - rank(y.p) || by(x.k, y.k))) unread.push(`${head}: "${squash(writeRow(f, (id) => v.words.name(id), () => false)).slice(2, 90)}" is not in this book. Nothing was taken back: take it back in the world if that is what you want.`);
  }
  return { says, unread };
}
const ID = /^[a-z0-9@][a-z0-9:_~.-]{0,119}$/;
const short30 = (s: string): string => (s.length > 60 ? `${s.slice(0, 57).trimEnd()}...` : s);
/** Whether a line speaks of the same years, in the same telling, as surely. */
const alike = (f: Fact, r: Row): boolean => spanKey(f.t) === spanKey(r.t) && f.in === r.in && f.m === (r.m ?? 'Asserted');
/** How much of what was there is still there. */
const near = (f: Fact, r: Row): number => {
  const words = (v: Val): readonly string[] => uniq(canonical(v).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '')), was = words(f.o), now = words(r.o);
  return (sameVal(f.o, r.o) ? 1000 : 0) + Math.round((1000 * was.filter((w) => now.includes(w)).length) / Math.max(1, was.length + now.length));
};
