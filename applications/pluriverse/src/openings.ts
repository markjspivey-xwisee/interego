/** What a world leaves unsaid, as questions with names in them. */
import type { Canon, Cond, Fact, Id, Op, Opening, Paradox, Pubkey, Val, View, World } from './types.js';
import type { Store } from './store.js';
import { by, short, uniq, voiceOf } from './bytes.js';
import { kin, sentence } from './codex.js';
import { OWN, isTriple, parseDeed, readConds } from './deeds.js';
import { inside, overlap, refsIn, sameVal } from './view.js';
import { CHAPTERS, CHAPTER_OF_KIND, PREDICATES, WORLD, asOf, isRef } from './vocab.js';

type Kind = Opening['kind'];
/** In the order they are asked: the most each kind may take while others wait, and what the first of it is worth. */
const KINDS: readonly (readonly [kind: Kind, most: number, worth: number])[] = [
  ['paradox', 4, 900], ['promise', 3, 800], ['loose-end', 4, 700], ['consequence', 4, 600], ['custom', 2, 500], ['crossover', 2, 400], ['orphan', 2, 300], ['one-voice', 1, 200], ['silent-chapter', 2, 100],
];
const MOST = 12;
interface Found { readonly kind: Kind; readonly about: Id; readonly says: string; /** How much it presses, within its kind. */ readonly press: number; /** What sort of question of its kind it is: one of each is asked before a second of any. */ readonly way?: string; readonly chapter?: string; readonly custom?: NonNullable<Opening['custom']>; readonly asks?: NonNullable<Opening['asks']> }

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const num = (n: number): string => (!Number.isInteger(n) || n < 0 || n > 99 ? String(n) : NUMBERS[n] ?? `${TENS[Math.floor(n / 10)] as string}${n % 10 === 0 ? '' : `-${NUMBERS[n % 10] as string}`}`);
const years = (n: number): string => (n === 1 ? 'a year' : `${num(n)} years`);
const cap = (s: string): string => s.replace(/^([“"]?)(.)/, (_, q: string, c: string) => q + c.toUpperCase());
const and = (xs: readonly string[], last = ' and '): string => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')}${last}${xs[xs.length - 1] as string}`);
const own = (s: string): string => (s.endsWith('s') ? `${s}'` : `${s}'s`);
const bare = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^(?:the|an?) /, '');
const short60 = (s: string): string => { const one = /^.*?[.!?](?=\s|$)/.exec(s)?.[0] ?? s; return one.length <= 90 ? one.replace(/\.$/, '') : `${one.slice(0, 87).replace(/\s+\S*$/, '')}...`; };
/** A name that is a whole sentence, though it begins as a thing would: "The well is dry", "The ninth bell asks", and not "The burning of the rolls". */
const SENTENCE = / (?:is|are|was|were|has|had) | [a-z]+[^s\W]s (?!of )|(?<! (?:the|an?|of|and|all|no|two|three|four|five|his|her|its|their)) [a-z]+[^s\W]s$/;
const mapOf = (v: Val | undefined): Readonly<Record<string, Val>> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) && !isRef(v) ? v as Readonly<Record<string, Val>> : undefined);

/** Reads one view for what it leaves open. */
class Reader {
  /** Asserted by nobody in particular: what a question may take as so. */
  private readonly plain: readonly Fact[];
  readonly ids: readonly Id[];
  /** The questions this world has given a sentence for, beside those every world has one for. */
  private readonly worded: ReadonlySet<Val>;
  constructor(readonly store: Store, readonly world: World, readonly view: View, readonly canon: Canon) {
    this.plain = view.facts.filter((f) => f.m === 'Asserted' && f.in === undefined);
    this.worded = new Set(view.facts.flatMap((f) => (f.p === 'phrase' && f.m === 'Asserted' ? mapOf(f.o)?.['p'] ?? [] : [])));
    this.ids = uniq(view.facts.filter((f) => f.m !== 'Counterfactual').map((f) => f.s)).filter((s) => s !== WORLD);
  }
  one(s: Id, p: string): Val | undefined { return this.view.of(s, p).find((f) => f.m === 'Asserted' && f.in === undefined)?.o ?? this.view.of(s, p)[0]?.o; }
  /** Whether anybody has said what year it is. Where two have, each thing is in its own until that is settled: see World.yearOf. */
  dated(): boolean { return this.view.of(WORLD, 'now').some((f) => f.m === 'Asserted' && f.in === undefined && typeof f.o === 'number'); }
  number(s: Id, p: string): number | undefined { const fs = this.view.of(s, p).filter((f) => f.m === 'Asserted' && f.in === undefined && typeof f.o === 'number'); return fs.length === 1 ? fs[0]?.o as number : undefined; }
  kind(s: Id): string { const o = this.one(s, 'kind'); return typeof o === 'string' ? o : ''; }
  name(s: Id): string { const o = this.one(s, 'name'), k = this.kind(s), n = typeof o === 'string' ? o.trim() : inside(this.view).words.name(s); return (k === 'good' || k === 'species') && /^[A-Z][a-z]+(?:,? [a-z-]+)*$/.test(n) ? n.toLowerCase() : k === 'deed' || k === 'law' || k === 'thread' || (k === 'event' && (/^(?:the|an?) /i.test(n) ? SENTENCE.test(n) : / [a-z]+s\b/.test(n))) ? `“${n}”` : n.replace(/^(The|A|An) (?=\S)/, (w) => w.toLowerCase()); }
  /** What somebody wrote, without its marks. */
  prose(t: string): string { return t.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, id: string, words?: string) => words ?? this.name(id)); }
  value(v: Val, p?: string, beside?: readonly Val[]): string { return isRef(v) ? this.name(v.ref) : typeof v === 'string' ? this.prose(v) : inside(this.view).words.value(v, p, beside); }
  chapter(s: Id): string { return s === WORLD ? 'premise' : CHAPTER_OF_KIND.get(this.kind(s)) ?? 'unfiled'; }
  refs(s: Id, p: string): readonly Id[] { return this.view.of(s, p).filter((f) => f.m === 'Asserted' && f.in === undefined).flatMap((f) => (isRef(f.o) ? [f.o.ref] : [])); }
  all(p: string): readonly Fact[] { return this.plain.filter((f) => f.p === p); }
  /** A claim as the book has it, without its full stop. */
  told(f: Fact): string { return sentence(this.world, this.view, this.canon, f).text.replace(/\.$/, ''); }
  several(s: Id): boolean { return this.kind(s) === 'people' || (['good', 'species'].includes(this.kind(s)) && /[^s]s$/.test(this.name(s))); }
  where(scope: Id): string { return ['place', 'region', 'site'].includes(this.kind(scope)) ? `${inside(this.view).words.at(scope) ?? 'in'} ${this.name(scope)}` : `to ${this.name(scope)}`; }

  private saying(d: string): Op | undefined { return this.store.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))]; }
  /** Everything that will not hold together and that nobody has let stand. Each is put in words only where it is asked for them: there may be thousands, and a dozen are ever asked about. */
  paradoxes(): Found[] {
    return this.view.open.filter((p) => !this.marks(p)).map((p) => { let said: string | undefined; const quarrel = (): string => said ??= this.quarrel(p); return { kind: 'paradox' as const, about: p.about ?? this.view.fact(p.facts[0] ?? '')?.s ?? WORLD, get says() { return quarrel(); }, press: p.facts.reduce((n, k) => n + (this.canon.get(k)?.w ?? 0), 0) }; });
  }
  /** Whether all that is at odds is a mark a deed leaves, yes or no, under a word of this world's own: something the simulation keeps count by, and nobody's account of anything. */
  private marks(p: Paradox): boolean { const fs = p.facts.flatMap((k) => this.view.fact(k) ?? []); return p.kind === 'ghost' && fs.length > 0 && fs.every((f) => typeof f.o === 'boolean' && !PREDICATES.has(f.p)); }
  private quarrel(p: Paradox): string {
    const fs = p.facts.flatMap((k) => this.view.fact(k) ?? []), f = fs[0], who = p.about === undefined ? '' : this.name(p.about), year = (s: Id, q: string): string => { const n = this.number(s, q); return n === undefined ? 'a year nobody agrees on' : String(n); };
    if (!f) return cap(`${p.says.replace(/\.$/, '')}. What should stand there?`);
    const scope = f.in === undefined ? '' : `${['place', 'region', 'site'].includes(this.kind(f.in)) ? 'In' : 'As told by'} ${this.name(f.in)}, `;
    if (p.kind === 'time') {
      const link = fs.find((x) => isRef(x.o)), to = link && isRef(link.o) ? link.o.ref : undefined;
      if (link && to !== undefined && link.p === 'child-of') return `${this.name(link.s)} was born in ${year(link.s, 'born')} and is the child of ${this.name(to)}, who was born in ${year(to, 'born')}. Which is wrong, a year or a parent?`;
      if (link && to !== undefined && link.p === 'led-to') return `${cap(this.name(link.s))}, in ${year(link.s, 'when')}, is said to have led to ${this.name(to)}, in ${year(to, 'when')}. How did the later one bring about the earlier?`;
      if (link) return `${p.says} Which has to give?`;
      const [a, z] = [...fs].sort((x, y) => (typeof x.o === 'number' && typeof y.o === 'number' ? y.o - x.o : by(x.k, y.k)));
      if (a && z && typeof a.o === 'number' && typeof z.o === 'number') { const w = inside(this.view).words; return `${cap(w.said(z))}, and ${w.said(a)}. What happened to ${who === '' ? 'the years' : who} in between, or which year is wrong?`; }
    }
    if ((p.kind === 'clash' || p.kind === 'axiom') && fs.every((x) => x.s === f.s && x.p === f.p)) {
      const start = Math.max(...fs.map((x) => x.t?.[0] ?? -Infinity)), end = Math.min(...fs.map((x) => x.t?.[1] ?? Infinity)), when = start > -Infinity && end < Infinity ? `, from ${start} to ${end}` : start > -Infinity ? `, from ${start} on` : end < Infinity ? `, until ${end}` : '';
      const texts = fs.some((x) => typeof x.o === 'string' && x.o.length > 24), sides = [...new Set(fs.slice(0, 4).map((x) => (typeof x.o === 'string' && (texts || /\s/.test(x.o)) ? `“${short60(this.prose(x.o))}”` : this.value(x.o, x.p, fs.map((y) => y.o)))))], or = and(sides, ' or '), spots = uniq(fs.slice(0, 4).map((x) => inside(this.view).words.goes(x.o, x.p)));
      if (sides.length < 2) return cap(`${scope}${own(this.name(f.s))} ${inside(this.view).words.label(f.p)} is told in ${num(fs.length)} ways that begin alike. Which is it?`);
      const n = this.name(f.s), ask: Readonly<Record<string, string>> = {
        ruler: `Who ruled ${n}${when}: ${or}?`, when: `When was ${n}: in ${or}?`, born: `When was ${n} born: in ${or}?`, died: `When did ${n} die: in ${or}?`, built: `When did ${n} begin: in ${or}?`, fell: `When did ${n} end: in ${or}?`, within: `Where is ${n}: ${and(spots, ' or ')}?`,
        says: `Of ${n} it is said both ${and(sides)}. Who is telling it, and why?`, name: `Is it called ${or}?`, form: `Is ${n} a ${sides.join(' or a ')}?`, state: `Is ${n} ${or}?`, stuff: `Is ${n} made of ${or}?`, inversion: `Which is this world about: ${or}?`, maker: `Who made ${n}: ${or}?`, owner: `Whose is ${n}: ${or}?`, bears: `What is written on ${n}: ${or}?`,
      };
      if (f.p === 'at') return `${cap(n)} is said to stand in ${num(fs.length)} places at once. Which is it?`;
      // Where nobody has given a sentence for it there is only a label and an answer, and those are not read aloud as if somebody had said them.
      if (!PREDICATES.has(f.p) && !this.worded.has(f.p)) return `Of ${n} there are ${num(sides.length)} answers to “${inside(this.view).words.label(f.p)}”: ${and(sides)}. Which is it?`;
      if (!PREDICATES.has(f.p)) return `${fs.slice(0, 3).map((x) => this.told(x)).join('. Or: ')}. Which is it?`;
      return cap(`${scope}${Object.hasOwn(ask, f.p) ? ask[f.p] as string : `what is ${own(n)} ${inside(this.view).words.label(f.p)}${when}: ${or}?`}`);
    }
    if (p.kind === 'denial') return `${this.told({ ...(fs.find((x) => x.m === 'Asserted') ?? f) })}: somebody says so, and somebody says it is not so. Who is right?`;
    // How a thing stands is one word that its world's laws go by. Alone it tells a reader nothing, so it is given with the word it took the place of.
    if (p.kind === 'ghost' && f.p === 'state') {
      const n = this.name(f.s), was = uniq(f.dots.flatMap((d) => { const o = this.saying(d); return o?.op === 'say' ? (o.over ?? []).flatMap((x) => { const b = this.saying(x); return b?.op === 'say' && b.p === f.p && !sameVal(b.o, f.o) ? [`“${this.value(b.o, b.p)}”`] : []; }) : []; })), now = `“${this.value(f.o, f.p)}”`;
      return `${was.length > 0 ? `${cap(n)} used to be ${and(was, ' or ')}. By one account it is ${now} now` : `By one account ${n} is ${now}`}, and by another nobody says how it is any more. How does it stand?`;
    }
    if (p.kind === 'ghost') return `One hand took this back while another was rewriting it: ${typeof f.o === 'string' && f.o.length > 24 ? `${this.name(f.s)}, “${short60(this.prose(f.o))}”` : !PREDICATES.has(f.p) && !this.worded.has(f.p) ? `${inside(this.view).words.label(f.p)} of ${this.name(f.s)}, ${this.value(f.o)}` : this.told(f)}. Is it so, or was it let go?`;
    if (p.kind === 'rule') { const w = inside(this.view).words, said = `${cap(fs.map((x) => w.said({ s: x.s, p: x.p, o: x.o, ...(x.t ? { t: x.t } : {}) })).join(', and '))}.`, law = p.says.startsWith(said) ? p.says.slice(said.length) : ''; if (law !== '') return `${fs.map((x) => `${this.told(x)}.`).join(' ')}${law} Which has to give?`; }
    if (p.kind === 'cycle') return `${p.says} Where does it begin?`;
    if (p.kind === 'space') return `${p.says} Which was there first?`;
    return `${p.says} Which has to give?`;
  }

  /** Someone or something that has been named and never described. */
  promises(): Found[] {
    const by1 = new Map<Id, Set<Id>>();
    for (const f of this.view.facts) if (f.m !== 'Counterfactual' && f.p !== 'leads-to') for (const r of refsIn(f.o)) if (r !== WORLD && this.view.of(r).length === 0) { const s = by1.get(r); if (s) s.add(f.s); else by1.set(r, new Set([f.s])); }
    return [...by1].map(([id, by2]) => {
      const from = [...by2].sort((a, b) => Number(a === WORLD) - Number(b === WORLD) || by(a, b)), first = from[0] as Id, fact = this.view.of(first).find((f) => refsIn(f.o).includes(id)), who = this.name(id), person = fact !== undefined && ['who', 'child-of', 'wed', 'knows', 'owes', 'maker', 'teller', 'ruler', 'vouched', 'rival'].includes(fact.p) && !(isRef(fact.o) && fact.o.ref !== id), place = fact !== undefined && ['within', 'lives', 'leads'].includes(fact.p);
      const words = fact ? this.linked(fact.o, id) : undefined, called = words === undefined || words.trim() === '' ? who : bare(words) === bare(who) ? words.trim().replace(/^(The|A|An) (?=\S)/, (x) => x.toLowerCase()) : `“${words}”`, naming = from.length === 1 ? `${cap(this.name(first))} speaks` : `${cap(num(from.length))} entries, ${this.name(first)} among them, speak`;
      return { kind: 'promise' as const, about: id, says: person ? `${naming} of ${called}. Who is that?` : place ? `${naming} of ${called}. What would you find there?` : `${naming} of ${called}, and nobody has said what that is. What is it?`, press: from.length };
    });
  }
  /** The words a mention goes by. */
  private linked(v: Val, id: Id): string | undefined { if (typeof v === 'string') { const m = /\[\[([^\]|]+)\|([^\]]*)\]\]/g; for (let x = m.exec(v); x; x = m.exec(v)) if (x[1] === id) return x[2]; } return undefined; }

  looseEnds(): Found[] {
    const out: Found[] = [];
    // At an event, or on a throne, outside their own lifetime.
    for (const e of this.ids) {
      if (this.kind(e) !== 'event') continue;
      const when = this.number(e, 'when'), slack = this.number(e, 'slack') ?? 0, end = this.number(e, 'ended') ?? when;
      if (when === undefined || end === undefined) continue;
      for (const f of this.view.of(e, 'who')) {
        if (f.m !== 'Asserted' || f.in !== undefined || !isRef(f.o)) continue;
        const who = f.o.ref, n = this.name(who), died = this.number(who, 'died'), born = this.number(who, 'born'), as = asOf(f.o), part = as !== undefined ? ` as ${as}` : '';
        if (died !== undefined && when - slack > died) out.push({ kind: 'loose-end', way: 'life', about: who, press: 500 + Math.min(400, when - died), says: `${n} died in ${died}. Who was at ${this.name(e)}${part}, ${years(when - died)} later, under that name?` });
        else if (born !== undefined && end + slack < born) out.push({ kind: 'loose-end', way: 'life', about: who, press: 500 + Math.min(400, born - end), says: `${n} was born in ${born}. How were they at ${this.name(e)}${part}, ${years(born - end)} before that?` });
      }
    }
    for (const f of this.plain) {
      if (!f.t || !isRef(f.o) || (f.p !== 'ruler' && f.p !== 'holds')) continue;
      const [who, what] = f.p === 'ruler' ? [f.o.ref, f.s] : [f.s, f.o.ref], died = this.number(who, 'died'), born = this.number(who, 'born'), verb = f.p === 'ruler' ? 'rule' : 'hold';
      if (died !== undefined && (f.t[1] ?? f.t[0] ?? died) > died) out.push({ kind: 'loose-end', way: 'life', about: who, press: 480, says: `${this.name(who)} died in ${died}. How did they ${verb} ${this.name(what)} ${f.t[1] === null ? 'after that' : `until ${f.t[1]}`}, and who signed for them?` });
      else if (born !== undefined && f.t[0] !== null && f.t[0] < born) out.push({ kind: 'loose-end', way: 'life', about: who, press: 480, says: `${this.name(who)} was not born until ${born}. Who ruled ${this.name(what)} in their name from ${f.t[0]}?` });
    }
    // A gap between two rulers.
    for (const s of this.ids) {
      const { reigns } = kin(this.view, s);
      reigns.forEach((r, i) => {
        if (r.who !== null || r.to === null) return;
        const last = [...reigns.slice(0, i)].reverse().find((x) => x.who !== null && x.to === r.from), next = reigns[i + 1], n = r.to - r.from, k = this.kind(s);
        if (!last?.who || !next?.who) return;
        const had = ['thing', 'site'].includes(k) ? 'had' : 'ruled';
        out.push({ kind: 'loose-end', way: 'gap', about: s, press: Math.min(499, 300 + n * 3), says: `${cap(this.name(last.who))} ${had} ${this.name(s)} until ${r.from}, and ${this.name(next.who)} from ${r.to}. Who ${had} it for the ${n === 1 ? 'year' : years(n)} between?` });
      });
    }
    // A world that has dated what happened in it, and never said what year it is.
    if (!this.dated() && this.plain.some((f) => f.p === 'when' && this.kind(f.s) === 'event')) out.push({ kind: 'loose-end', way: 'now', about: WORLD, press: 490, says: 'What year is it now?', asks: { s: WORLD, p: 'now' } });
    // A telling that never disagrees with anything.
    for (const s of this.ids) {
      const told = this.view.facts.filter((f) => f.in === s && f.m === 'Asserted');
      if (['place', 'region', 'site'].includes(this.kind(s)) || (told.length === 0 && (this.kind(s) !== 'text' || this.one(s, 'teller') === undefined))) continue;
      if (told.some((f) => this.view.of(f.s, f.p).some((g) => g !== f && g.in !== s && g.m === 'Asserted' && overlap(f.t, g.t) && !sameVal(f.o, g.o)))) continue;
      const teller = this.refs(s, 'teller')[0], somebody = teller === undefined || ['person', 'people', 'faction', 'god', 'creature'].includes(this.kind(teller));
      out.push({ kind: 'loose-end', way: 'telling', about: s, press: 100 + told.length, says: this.kind(s) === 'text' ? `${cap(this.name(s))} never disagrees with anything. ${somebody ? `What did ${teller === undefined ? 'whoever wrote it' : this.name(teller)} leave out, and who asked them to?` : `It comes from ${this.name(teller)}. What does it leave out, and who would know?`}` : `${cap(this.name(s))} tells it just as everybody does. What do they know to be otherwise?` });
    }
    return out;
  }

  consequences(): Found[] {
    const out: Found[] = [], events = this.ids.filter((e) => this.kind(e) === 'event'), dated = this.dated();
    for (const e of events) {
      if (this.view.of(e, 'led-to').some((f) => f.m !== 'Counterfactual') || this.view.to(e).some((f) => f.p === 'led-to' && f.m !== 'Counterfactual')) continue;
      if (!this.view.of(e, 'kind').some((f) => f.m === 'Asserted')) continue;
      const who = this.refs(e, 'who').slice(0, 2).map((x) => this.name(x)), when = this.number(e, 'when'), name = cap(this.name(e)), n = name.startsWith('“') ? name : `“${name}”`, now = dated ? this.world.yearOf(e) : Infinity, year = when === undefined || n.includes(String(when)) ? '' : `In ${when}: `;
      out.push({ kind: 'consequence', way: 'event', about: e, press: 200 + 20 * who.length + (when !== undefined && when < now ? 10 : 0), says: when !== undefined && when > now ? `${n} is set down for ${when}. What is bringing it on?` : `${year}${n}. Nobody has said what brought it about, or what came of it. ${who.length > 0 ? `What did it cost ${and(who, ' or ')}?` : 'What is different because it happened?'}` });
    }
    // Two people whose wants cannot both come true, and nothing has yet happened between them.
    const wants = this.plain.filter((f) => f.p === 'wants').flatMap((f) => { const m = mapOf(f.o), that = m?.['that'] === undefined ? null : readConds(m['that']); return that && that.length > 0 ? [{ f, that, says: typeof m?.['says'] === 'string' ? m['says'] : undefined, strength: typeof m?.['strength'] === 'number' ? m['strength'] : 5 }] : []; }), met = new Set<string>();
    wants.forEach((a, i) => { for (const c of wants.slice(i + 1)) {
      const pair = uniq([a.f.s, c.f.s]);
      if (pair.length < 2 || met.has(pair.join())) continue;
      const at = this.against(a.that, c.that);
      if (!at || events.some((e) => { const who = this.view.of(e, 'who').flatMap((f) => (isRef(f.o) ? [f.o.ref] : [])); return pair.every((x) => who.includes(x)); })) continue;
      met.add(pair.join());
      const [x, y] = [this.name(a.f.s), this.name(c.f.s)];
      out.push({ kind: 'consequence', way: 'wants', about: a.f.s, press: 260 + a.strength + c.strength, says: at.a !== undefined && at.c !== undefined ? `${x} wants ${this.name(at.s)} ${at.a}, and ${y} wants it ${at.c}. What happens on the day neither gives way?` : `${x} and ${y} both want their way with ${this.name(at.s)}, and cannot both have it. What happens on the day neither gives way?` });
    } });
    out.push(...this.trade());
    return out;
  }
  /** One thing two goals want to be two ways. */
  private against(as: readonly Cond[], cs: readonly Cond[]): { readonly s: Id; readonly a?: string; readonly c?: string } | null {
    for (const x of as) for (const y of cs) {
      const [a, no] = !isTriple(x) && 'not' in x ? [x.not, true] : [x, false], [c, nor] = !isTriple(y) && 'not' in y ? [y.not, true] : [y, false];
      if (!isTriple(a) || !isTriple(c) || a[0] !== c[0] || a[1] !== c[1] || a[0].startsWith('?')) continue;
      const same = sameVal(a[2], c[2]), say = (v: Val, not: boolean): string | undefined => (a[1] === 'state' && typeof v === 'string' ? `${not ? 'anything but ' : ''}${v}` : undefined), said = { a: say(a[2], no), c: say(c[2], nor) };
      if (no !== nor ? same : !no && !same && this.world.functional.has(a[1])) return { s: a[0], ...(said.a !== undefined ? { a: said.a } : {}), ...(said.c !== undefined ? { c: said.c } : {}) };
    }
    return null;
  }
  /** What one place lacks and another makes, with no road between; and what costs more in one place than the next. */
  private trade(): Found[] {
    const out: Found[] = [], roads = new Map<Id, Set<Id>>(), join = (a: Id, b: Id): void => { for (const [x, y] of [[a, b], [b, a]] as const) { const s = roads.get(x); if (s) s.add(y); else roads.set(x, new Set([y])); } };
    for (const f of this.all('leads')) { const to = mapOf(f.o)?.['to']; if (isRef(to)) join(f.s, to.ref); }
    // Whoever is in a place can reach whatever it is part of, but a country is not a road between two of its towns.
    const at = (x: Id): readonly Id[] => { const home = ['people', 'person', 'faction'].includes(this.kind(x)) ? this.refs(x, 'lives') : [x]; return uniq([...home, ...home.flatMap((h) => (this.kind(h) === 'region' ? this.view.to(h).filter((f) => f.p === 'within').map((f) => f.s) : []))]); };
    const reach = (from: readonly Id[], to: readonly Id[]): boolean => { const seen = new Set(from), todo = [...from]; for (let x = todo.pop(); x !== undefined; x = todo.pop()) { if (to.includes(x)) return true; for (const y of roads.get(x) ?? []) if (!seen.has(y)) { seen.add(y); todo.push(y); } } return false; };
    for (const f of this.all('lacks')) {
      if (!isRef(f.o)) continue;
      const good = f.o.ref, makers = this.all('makes').filter((g) => isRef(g.o) && g.o.ref === good && g.s !== f.s), first = makers[0];
      if (first && !makers.some((m) => reach(at(f.s), at(m.s)))) out.push({ kind: 'consequence', way: 'road', about: good, press: 270, says: `${cap(this.name(first.s))} ${this.kind(first.s) === 'people' ? 'make' : 'makes'} ${this.name(good)} and ${this.name(f.s)} ${this.kind(f.s) === 'people' ? 'have' : 'has'} none, and there is no way from one to the other. How does it get there, and what does the carrier ask for?` });
      else if (!first) out.push({ kind: 'consequence', way: 'road', about: good, press: 150, says: `${cap(this.name(f.s))} ${this.kind(f.s) === 'people' ? 'go' : 'goes'} without ${this.name(good)}, and nobody is said to make it. Where does it come from?` });
    }
    for (const g of this.ids) {
      if (this.kind(g) !== 'good') continue;
      const prices = this.view.of(g, 'worth').filter((f) => f.m === 'Asserted' && f.in !== undefined && typeof f.o === 'string'), a = prices[0], c = prices.find((f) => a !== undefined && f.in !== a.in && !sameVal(f.o, a.o) && overlap(f.t, a.t));
      if (!a || !c) continue;
      // What a thing is worth is somebody's way of putting it, so it is given as they put it.
      const n = this.name(g), say = (f: Fact): string => { const t = short60(this.prose(f.o as string)); return `“${cap(t)}${/[.!?]$/.test(t) ? '' : '.'}”`; }, by1 = (f: Fact, first: boolean): string => { const s = f.in as Id, place = ['place', 'region', 'site'].includes(this.kind(s)); return place ? `${first ? cap(this.where(s)) : this.where(s)} they say${first ? ` of ${n}` : ''}` : `${first ? cap(this.name(s)) : this.name(s)} ${this.several(s) ? 'say' : 'says'}${first ? ` of ${n}` : ''}`; };
      const ask = ['Who carries it from one to the other, and who would rather they did not?', 'Who has noticed, and what have they done about it?', 'What happened to make that so?'], many = this.several(g);
      out.push({ kind: 'consequence', way: 'price', about: g, press: 280, says: `${by1(a, true)}: ${say(a)} ${cap(by1(c, false))}: ${say(c)} ${(ask[out.filter((f) => f.way === 'price').length % ask.length] as string).replace('carries it', many ? 'carries them' : 'carries it')}` });
    }
    return out;
  }

  /** What three people did without asking each other. One person fifty times is not a custom. */
  customs(): Found[] {
    const did = new Map<string, { readonly deed: Id; readonly on: Id | null; readonly what: string; readonly place: Id; readonly who: Set<Pubkey> }>();
    for (const id of this.store.inOrder(this.store.closure(this.view.heads))) {
      const c = this.store.commits.get(id);
      if (!c?.play) continue;
      for (const [doer, deed, on] of c.play.did) {
        // Each who walked in it answers for what they did themselves.
        if (c.play.part !== undefined && doer !== c.play.part) continue;
        const { base } = parseDeed(deed);
        if (['look', 'talk', 'hold', 'cross', 'settle', 'converge', 'ask'].includes(base)) continue;
        const form = on === null ? undefined : this.one(on, 'form') ?? this.one(on, 'kind'), what = typeof form === 'string' ? form : '', k = `${base}|${what}`, had = did.get(k);
        // An agent acts for whoever directs it, and is not another person.
        if (had) had.who.add(c.director ?? c.author); else did.set(k, { deed: base, on, what, place: c.play.place, who: new Set([c.director ?? c.author]) });
      }
    }
    const taken = new Set(this.all('custom').flatMap((f) => { const d = mapOf(f.o)?.['deed']; return typeof d === 'string' ? [parseDeed(d).base] : []; }));
    return [...did.values()].filter((d) => d.who.size >= 3 && !taken.has(d.deed)).map((d) => {
      const name = this.one(d.deed, 'name'), known = OWN.find((o) => o.id === d.deed)?.name, thing = d.what === '' ? 'something' : /^[aeiou]/.test(d.what) ? `an ${d.what}` : `a ${d.what}`, at = this.view.of(d.place).length > 0 ? ` at ${this.name(d.place)}` : '';
      const act: Readonly<Record<string, string>> = { put: `put down ${thing}`, take: `picked up ${thing}`, give: `given ${thing} away`, vouch: `given their word for ${thing}`, unvouch: `taken their name off ${thing}` };
      return { kind: 'custom' as const, about: d.place, custom: { deed: d.deed, on: d.what === '' ? null : d.what }, press: d.who.size, says: `${cap(num(d.who.size))} walkers have now ${Object.hasOwn(act, d.deed) ? act[d.deed] as string : `done “${typeof name === 'string' ? name : known ?? d.deed}”${d.on === null ? '' : ` to ${thing}`}`}${at}, and nobody told them to. Is it a custom?` };
    });
  }

  crossovers(): Found[] {
    const same = new Map<string, Id[]>();
    for (const s of this.ids) { const n = this.one(s, 'name'), k = this.kind(s); if (typeof n !== 'string' || k === '' || k === 'word' || k === 'deed') continue; const key = `${k}|${bare(n)}${k === 'site' || k === 'thing' ? `|${this.refs(s, 'within')[0] ?? ''}` : ''}`, l = same.get(key); if (l) l.push(s); else same.set(key, [s]); }
    // Four lamps in one hall that one hand named alike are four lamps. Two hands naming one thing alike may be one thing.
    const hands = (s: Id): readonly Pubkey[] => uniq(this.view.of(s, 'name').flatMap((f) => f.who)), apart = (l: readonly Id[]): boolean => l.some((a) => l.some((c) => a !== c && !hands(a).some((w) => hands(c).includes(w))));
    return [...same.values()].filter((l) => l.length > 1 && (!['site', 'thing'].includes(this.kind(l[0] as Id)) || apart(l))).map((l) => {
      const s = l[0] as Id, k = this.kind(s), many: Readonly<Record<string, string>> = { person: 'people', people: 'peoples', faction: 'factions', species: 'kinds of creature', site: 'things standing in one place' };
      return { kind: 'crossover' as const, about: s, press: (k === 'site' || k === 'thing' ? 0 : 100) + l.length, says: `There are ${num(l.length)} ${Object.hasOwn(many, k) ? many[k] as string : `${k}s`} called ${this.value(this.one(s, 'name') as Val)}. ${k === 'person' ? 'One person' : k === 'place' || k === 'region' ? 'One place' : 'One thing'}, or ${num(l.length)}?` };
    });
  }

  /** Whether anything written elsewhere has its name in it, link or no link. A person may be spoken of by any of their names. */
  private spokenOf(s: Id): boolean {
    const o = this.one(s, 'name'), n = typeof o === 'string' ? o.trim() : '';
    if (n === '') return false;
    const parts = this.kind(s) === 'person' ? n.split(/\s+/).filter((w) => /^\p{Lu}[\p{L}'-]{2,}$/u.test(w) && !/^(?:The|Sister|Brother|Mother|Father|Lord|Lady|King|Queen|Saint|Captain|Clerk|Old|Young)$/.test(w)) : [], words = [n.replace(/^(?:the|an?) /i, ''), ...parts].map((w) => w.toLowerCase());
    return this.view.facts.some((f) => f.s !== s && f.m !== 'Counterfactual' && this.written(f).some((t) => words.some((w) => { const i = t.indexOf(w); return i >= 0 && !/\p{L}/u.test(t[i - 1] ?? '') && !/\p{L}/u.test(t[i + w.length] ?? ''); })));
  }
  private readonly texts = new Map<string, readonly string[]>();
  private written(f: Fact): readonly string[] {
    let had = this.texts.get(f.k);
    if (!had) {
      const row = PREDICATES.get(f.p), t = typeof f.o === 'string' && row?.type !== 'word' ? f.o : row?.plain === undefined ? undefined : mapOf(f.o)?.[row.plain];
      this.texts.set(f.k, had = typeof t === 'string' ? [t.toLowerCase()] : []);
    }
    return had;
  }
  /** Nobody mentions it. Things that only stand about do not count, nor words, nor whatever a chapter of its own already asks after. */
  orphans(): Found[] {
    const ask: Readonly<Record<string, (n: string, it: string) => string>> = {
      person: (n) => `Nobody in this world mentions ${n}. Who would notice if they were gone?`, place: (n) => `Nobody is said to live in ${n}, or to have been there. Who goes, and why do they not talk about it?`, region: (n) => `Nothing is said to be in ${n}. What is the first thing you come to?`,
      faction: (n) => `Nobody belongs to ${n} and nobody is against them. Who have they crossed?`, people: (n) => `Nobody else has anything to say of ${n}. What do their neighbours call them?`, god: (n) => `Nobody is said to answer to ${n}. Who does, and what has it cost them?`, faith: (n) => `Nobody is said to keep to ${n}. Who does, and who has stopped?`, rite: (n) => `Nobody is said to keep ${n}. Who stays away from it, and what is said of them?`,
      text: (n) => `Nobody is said to have read ${n}. Who has, and who wishes they had not?`, good: (n, it) => `Nobody makes ${n}, lacks ${it} or carries ${it}. Who cannot do without ${it}?`, species: (n, it) => `Nothing eats ${n} and nothing fears ${it}. What would change if ${it === 'it' ? 'it' : 'they'} were gone?`, creature: (n) => `Nobody mentions ${n}. Whose is it?`,
    };
    return this.ids.filter((s) => !s.startsWith('walker:') && Object.hasOwn(ask, this.kind(s)) && this.view.to(s).every((f) => f.s === s) && this.view.of(s, 'kind').some((f) => f.m === 'Asserted') && !this.view.facts.some((f) => f.in === s) && !this.spokenOf(s))
      // The more has been written of something nobody mentions, the odder it is; and what leads nowhere itself is the more alone.
      .map((s) => ({ kind: 'orphan' as const, way: this.kind(s), about: s, press: (this.view.of(s).some((f) => refsIn(f.o).length > 0) ? 0 : 50) + Math.min(40, this.view.of(s).length) + (this.kind(s) === 'person' ? 5 : 0), says: cap((ask[this.kind(s)] as (n: string, it: string) => string)(this.name(s), this.several(s) ? 'them' : 'it')) }));
  }

  /** What others have built on and only one voice has ever said. */
  oneVoice(): Found[] {
    const all = new Set(this.view.facts.flatMap((f) => f.who));
    if (all.size < 2) return [];
    const v = inside(this.view), on = new Map<string, Set<Pubkey>>();
    for (const f of this.view.facts) for (const ds of f.because) for (const d of ds) { const k = v.keyOf(d); if (k !== undefined && k !== f.k) for (const w of f.who) { const s = on.get(k); if (s) s.add(w); else on.set(k, new Set([w])); } }
    return [...on].flatMap(([k, who]): Found[] => {
      const f = this.view.fact(k), only = f?.who[0], others = f && f.m === 'Asserted' && f.who.length === 1 ? [...who].filter((w) => w !== only) : [];
      if (!f || only === undefined || others.length === 0) return [];
      const said = f.p === 'kind' || f.p === 'name' ? `that ${this.name(f.s)} is there at all` : typeof f.o === 'string' && f.p === 'says' ? `of ${this.name(f.s)}: “${short60(this.prose(f.o))}”` : `this: ${this.told(f)}`;
      return [{ kind: 'one-voice', way: f.p, about: f.s, press: others.length * 10 + who.size + (f.p === 'kind' || f.p === 'name' ? 0 : 5), says: `${voiceOf(only) ?? 'One voice'} is the only one ever to have said ${said}${said.startsWith('this: ') ? '. ' : ', and '}${others.length === 1 ? (said.startsWith('this: ') ? 'Somebody has' : 'somebody has') : `${said.startsWith('this: ') ? cap(num(others.length)) : num(others.length)} others have`} built on it. Who else would swear to it?` }];
    });
  }

  /** A chapter with nothing in it, whose matter has come up somewhere else. */
  silent(): Found[] {
    const place = this.ids.some((s) => this.kind(s) === 'place'), full = new Set(this.ids.map((s) => CHAPTER_OF_KIND.get(this.kind(s))));
    const heard: Readonly<Record<string, readonly [words: RegExp, by: readonly string[], ask: string]>> = {
      ground: [/\b(?:town|city|village|country|island|valley|road)s?\b/i, ['within', 'lives', 'leads'], 'and there is nowhere yet to stand. Where would you take a visitor first?'],
      things: [/\b(?:tower|bridge|wall|house|lamp|gate|bell)s?\b/i, ['owner', 'maker', 'carrying'], 'and none has been put down anywhere. Which one would you miss?'],
      life: [/\b(?:birds?|beasts?|cattle|horses?|goats?|sheep|gulls?|wolves|wolf|dogs?|cats?|bees|crops?|weeds?|animals?)\b/i, ['species', 'eats'], 'and nobody has said what grows here. What eats what?'],
      peoples: [/\b(?:folk|peoples|tribes?|neighbours|natives|the locals)\b/i, [], 'and nobody has described them. What do they do without being told?'],
      beliefs: [/\b(?:pray(?:s|ed|ers?)?|gods?|worship\w*|temples?|priests?|hymns?|bless\w*|altars?)\b/i, ['follows'], 'and nobody has said who prays here, or to what. Who is listening?'],
      tongues: [/\b(?:tongues?|languages?|dialects?|accents?)\b/i, ['speaks'], 'and no tongue has a name. What is the word there for home?'],
      history: [/\b(?:war|the flood|the fire|siege|treaty|years ago|the old days|centuries)\b/i, ['led-to'], 'and nothing here has a date. What happened first?'],
      powers: [/\b(?:kings?|queens?|lords?|guilds?|council|crown|parliament|army|landlords?)\b/i, ['rival'], 'and nobody has said who they are. What would they call winning?'],
      trade: [/\b(?:market|merchants?|trade|traders?|sells?|sold|rents?|rented|wages?|price|penny|pence|coins?|tax(?:es)?)\b/i, ['makes', 'lacks'], 'and nothing here has a price. What is scarce, and who has it?'],
      laws: [/\b(?:magic|spells?|curses?|charms?|forbidden|against the law|outlawed)\b/i, [], 'and no law says so. What can be done here that cannot be done elsewhere, and what does it cost?'],
      people: [/\b(?:clerk|widow|captain|mother|daughter|son|father|sister|brother)\b/i, ['ruler', 'member'], 'and nobody here has a name. For whom is this world a problem?'],
    };
    return CHAPTERS.flatMap((c): Found[] => {
      const h = Object.hasOwn(heard, c.id) ? heard[c.id] : undefined;
      if (!h || full.has(c.id) || c.kinds.length === 0 || ((c.id === 'things' || c.id === 'laws') && !place)) return [];
      const word = (f: Fact): string | undefined => (typeof f.o === 'string' && PREDICATES.get(f.p)?.type === 'text' && f.p !== 'name' ? h[0].exec(this.prose(f.o))?.[0] : undefined), at = this.view.facts.filter((f) => f.m !== 'Counterfactual' && (h[1].includes(f.p) || word(f) !== undefined)), first = at.find((f) => f.s !== WORLD) ?? at[0];
      if (!first) return [];
      const w = word(first), of = first.s === WORLD ? 'the premise' : `what is said of ${this.name(first.s)}`;
      return [{ kind: 'silent-chapter', about: first.s, chapter: c.id, press: at.length, says: `${w === undefined ? `${this.told(first)}` : `The word “${w}” comes up in ${of}`}, ${h[2]}` }];
    });
  }
}

/**
 * At most twelve, never two of a kind about one entity, and never the same sentence with another name in it about something nobody mentions, each a question naming names. In order:
 *  paradox      not held
 *  promise      a [[name]] in prose, or a ref, with no entry
 *  loose-end    someone at an event outside their own lifetime; a gap between two rulers of one thing; a telling that never disagrees with anything
 *  consequence  an event nothing led to and that led to nothing; two people whose wants cannot both come true with no event between them; a good one place
 *               lacks and another makes with no way between, or one priced differently in two places
 *  custom       three different people, in runs they each kept (PlayRecord.did), did the same deed to the same kind of thing: "Three walkers have now left a
 *               stone at the ford. Is it a custom?" One person fifty times is not a custom.
 *  crossover    two entities of one kind with one name: one place, or two?
 *  orphan       an entity nothing points at
 *  one-voice    only where the history has at least two authors, and only for claims others rest on
 *  silent-chapter  only for a chapter whose kinds are mentioned elsewhere; never Dials, Things or Laws in a world with no place
 * An empty slot is never an opening by itself.
 */
export function openings(store: Store, world: World, view: View, canon: Canon): Opening[] {
  const r = new Reader(store, world, view, canon), all: Readonly<Record<Kind, () => Found[]>> = {
    'paradox': () => r.paradoxes(), 'promise': () => r.promises(), 'loose-end': () => r.looseEnds(), 'consequence': () => r.consequences(), 'custom': () => r.customs(), 'crossover': () => r.crossovers(), 'orphan': () => r.orphans(), 'one-voice': () => r.oneVoice(), 'silent-chapter': () => r.silent(),
  };
  const asked = new Set<Id>(), found = KINDS.map(([kind]) => {
    const met = new Set<string>(), ways = new Map<string, number>(), late = kind === 'orphan' || kind === 'one-voice';
    const list = all[kind]().sort((a, b) => b.press - a.press || by(a.about, b.about) || by(a.says, b.says)).filter((f) => { const k = kind === 'silent-chapter' ? f.chapter ?? '' : f.about; return !met.has(k) && !(late && asked.has(f.about)) && met.add(k); });
    for (const f of list) asked.add(f.about);
    return list.map((f, i) => { const n = ways.get(f.way ?? '') ?? 0; ways.set(f.way ?? '', n + 1); return { f, n, i }; }).filter((x) => x.n === 0 || !(kind === 'orphan' || x.f.way === 'telling')).sort((a, b) => a.n - b.n || a.i - b.i).map((x) => x.f);
  });
  // Every kind gets its share first, so that a world with twenty quarrels is still asked about its empty throne; then whatever room is left goes in order.
  const take = KINDS.map(([, most], i) => Math.min(most, (found[i] as Found[]).length));
  for (let i = take.length - 1, over = take.reduce((n, x) => n + x, 0) - MOST; i >= 0 && over > 0; i--) { const cut = Math.min(over, take[i] as number); take[i] = (take[i] as number) - cut; over -= cut; }
  for (let i = 0, room = MOST - take.reduce((n, x) => n + x, 0); i < take.length && room > 0; i++) { const more = Math.min(room, (found[i] as Found[]).length - (take[i] as number)); take[i] = (take[i] as number) + more; room -= more; }
  return KINDS.flatMap(([kind, , worth], i) => (found[i] as Found[]).slice(0, take[i]).map((f, n): Opening => ({ id: short([kind, f.about, f.chapter ?? null]), kind, about: f.about, chapter: f.chapter ?? r.chapter(f.about), says: f.says, worth: worth - n, ...(f.custom ? { custom: f.custom } : {}), ...(f.asks ? { asks: f.asks } : {}) })));
}
