/**
 * What to do next, as one button.
 *
 * `next` looks at what the story in front waits for and works back from it to something that can be done now: the deed itself, or what has to come before it, or the
 * walk to where it is done, or the waiting. So whoever presses only this is never led in a circle: what refuses a deed is what is offered next. A name that is on
 * something else is first taken off it, there, and from the side one still has to be on when it no longer holds. Where nothing brings it about any more, it says so.
 *
 * The page, the bridge and the proof that every story can be finished all read this one answer, out of what a being perceives.
 */
import type { Cond, Deed, Effect, Id, Mend, Next, Offer, Percept, Place, Quest, V3, Val, World } from './types.js';
import { by } from './bytes.js';
import { TICKS, isRef } from './vocab.js';
import { GONE, attempt, byItself, fill, flatEffects, idOf, imagine, isTriple, mentions, named as speaksOf, parseDeed, phrase, plain, readWant, satisfy, sworn, tallied } from './deeds.js';
import type { Bind, Field, Scene } from './deeds.js';
import { readable } from './view.js';
import { isOver, leading, mark, notHere, placeOf, spent, threads, toCome, wantKey, wanting, wayTo } from './quests.js';
import type { Step, Thread } from './quests.js';
import { ended } from './settle.js';

/** How a walk to somewhere would go: over what holds, or stopped by something that would let go, by the water, or by there being no way. */
export interface Passage { readonly ok: boolean; /** Where one would stand: the first spot one comes to that is near enough. */ readonly at?: V3; /** What lets go on the way. Where it is `ok` all the same, that is what one was to set foot on. */ readonly over?: Id; /** That there is a way once the sea has gone out. */ readonly wet?: true }
/** What only whoever runs the place can tell: the ground, the water, the clock. */
export interface Feet {
  /** The way to within so many mm of something or somebody, or of a spot. `side`: of the body one account of it has. */
  passage(to: Id | V3, within: number, side?: string): Passage;
  /** mm to it, as its deed measures. Null when it is not here. */
  far(deed: Id, on: Id): number | null;
  /** Where something is now. */
  at(id: Id): V3 | null;
  /** Where to stand to take one's name off a thing that will not hold without it, so as to be on the right side of it afterwards. Null: where one stands will do. `cut`: there is no such side. */
  offBy(id: Id, then: Id | V3 | null): V3 | 'cut' | null;
  /** Ticks until a law acts next by itself. */
  until(d: Deed): number | null;
  /** Ticks until the water stands so, or until the hour comes round. */
  tide(want: 'high' | 'low'): number | null;
  hour(from: number): number | null;
  /** Ticks since one last did this, or null. */
  since(deed: Id, on: Id | null): number | null;
  /** Where to go before the water is too deep to stand in here, where it soon will be. */
  rising(): V3 | null;
  /** Who is here: standing, lying, walking or in hand. */
  present(): readonly Id[];
}

type Act = { readonly do: 'deed'; readonly deed: Id; readonly on: Id | null; readonly says?: string } | { readonly do: 'go'; readonly on: Id | null; readonly at: V3; readonly says: string } | { readonly do: 'wait'; readonly ticks: number | null; readonly says: string; /** It is so where one stands, and would not be a step away. */ readonly here?: true };
const DEPTH = 7, BUDGET = 900;
/** How near a thing is offered at all, over and above its reach, mm; and how far from where a story points a thing may be and still be what it means. */
const OFFERED = 6000, NEARBY = 8000, ASTRAY = 6000;
/** How far off a deed is put forward, mm: a little farther than it reaches, and as far as it does where that is a long way. A close look can be had from afar, and is not asked for from there. */
export const shownFrom = (d: Deed): number => { const reach = Math.round(d.reach * 1000), near = Math.min(NEARBY, reach + OFFERED); return d.id === 'look' ? near : Math.max(reach, near); };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const MARK = /^(vouch-one|vouch-both|vouch-elsewhere|vouch-together|settled|settled-elsewhere|held-sworn|met|heard|fell):(.+)$/;

class Planner {
  private left = BUDGET;
  private readonly known: ReadonlyMap<Id, Deed>;
  private readonly laws: readonly Deed[];
  /** Things that must be free of one's name before a moment is held, going by the step that asks for it. */
  private clean: readonly Id[] = [];
  /** Why the last way that was tried does not work, for when none does. */
  why: string | null = null;
  constructor(private readonly who: Id, private readonly scene: Scene, private readonly place: Place, private readonly world: World, deeds: readonly Deed[], private readonly feet: Feet, private readonly near: V3 | undefined) {
    this.known = new Map(deeds.map((d) => [d.id, d]));
    this.laws = deeds.filter(byItself);
  }
  private get bind(): Bind { return { '?me': { ref: this.who }, '?place': { ref: this.place.id } }; }
  private marks(): readonly string[] { return this.scene.state.did[this.who] ?? []; }
  private mine(on: Id): boolean { return this.scene.values(on, 'vouched').some((v) => idOf(v) === this.who); }
  private holds(c: Cond, bind: Bind = this.bind): boolean { return 'bind' in satisfy([c], bind, this.scene); }

  /** What a step comes to: the acts that make true the first thing it waits for that is not so. */
  step(s: Pick<Step, 'done' | 'undone'>): readonly Act[] | null {
    const conds = s.done ?? [], bare = conds.flatMap((c) => ('not' in c && isTriple(c.not) && c.not[1] === 'did' && typeof c.not[2] === 'string' && c.not[2].startsWith('held-sworn:') ? [c.not[2].slice(11)] : []));
    this.clean = bare;
    const got = satisfy(conds, this.bind, this.scene);
    if ('failed' in got) { const l = this.bring(got.failed, this.bind, 0, new Set(), conds); return l && this.spoils(l, got.failed, conds) ? null : l; }
    // All of it is so, and it is not done: something that undoes it is so as well.
    for (const c of s.undone ?? []) { const l = this.bring({ not: c }, this.bind, 0, new Set(), s.undone ?? []); if (l && l.length > 0) return l; }
    // Nothing undoes it, so it is only a moment until it counts.
    return (s.undone ?? []).length > 0 && 'bind' in satisfy(s.undone ?? [], this.bind, this.scene) ? null : [{ do: 'wait', ticks: TICKS, says: 'That is so. In a moment it counts.', here: true }];
  }

  /**
   * Whether the one deed that is left to do would bring what is asked first and with it undo something else the same step asks for, which is so as yet: an ash that answers once more, with nothing
   * but a hum. Then it is no way there, and doing it could lose the story.
   */
  private spoils(l: readonly Act[], failed: Cond, conds: readonly Cond[]): boolean {
    const a = l.length === 1 ? l[0] : undefined; if (a?.do !== 'deed') return false;
    const { base, arg } = parseDeed(a.deed), d = this.known.get(base), t = d && attempt(d, arg, this.who, a.on, this.place.id, this.scene); if (!d || !t || !('bind' in t)) return false;
    const all = [...d.pays, ...flatEffects(d.then)], made = all.find((e) => 'make' in e), then = imagine(all, { ...t.bind, '?made': { ref: made && 'make' in made ? made.make.id : ':made' } }, this.scene), got = satisfy([failed], this.bind, then); if (!('bind' in got)) return false;
    if (!conds.some((c) => c !== failed && this.holds(c) && 'failed' in satisfy([c], got.bind, then))) return false;
    this.why = `“${phrase(d, arg, t.bind, this.scene)}” would not bring back what is wanted any more.`; return true;
  }

  /** The acts that make a pattern true, the first of them first. Empty when it is true already, null when nothing here does it. */
  bring(c: Cond, bind: Bind, deep: number, seen: ReadonlySet<string>, among: readonly Cond[] = []): readonly Act[] | null {
    if (this.holds(c, bind)) return [];
    if (deep > DEPTH || --this.left < 0) return null;
    const slot = (s: string): Id | null => (s.startsWith('?') ? idOf(bind[s]) : s);
    if (isTriple(c)) {
      const [s, p, o] = c, id = slot(s), to = idOf(fill(o, bind)), whom = to !== null && !to.startsWith('?') ? to : null;
      if (p === 'did' && id === this.who && typeof o === 'string') return this.mark(o, deep, seen);
      if (p === 'vouched' && id !== null && whom === this.who) return this.perform('vouch', id, deep, seen);
      if (p === 'vouched' && id !== null && whom !== null) return this.askFor(id, [whom], deep, seen);
      if (p === 'carrying' && id === this.who) return whom !== null ? this.perform('take', whom, deep, seen) : this.least(this.fits(to ?? '', among, bind).filter((x) => this.scene.values(x, 'carried').includes(true)).map((x) => () => this.perform('take', x, deep + 1, seen)));
      if (p === 'carrying' && id !== null && whom !== null) return this.perform(`give:${whom}`, id, deep, seen) ?? this.through(c, bind, deep, seen);
      return this.through(c, bind, deep, seen);
    }
    if ('any' in c) return this.least(c.any.map((x) => () => this.bring(x, bind, deep + 1, seen, among)));
    if ('atLeast' in c) {
      const [s, p, n] = c.atLeast, id = slot(s);
      if (p !== 'vouched' || id === null) return this.through(c, bind, deep, seen);
      const had = this.scene.values(id, p).length, own = this.mine(id), one = own ? null : this.perform('vouch', id, deep, seen);
      // One's own name first, where that is all it takes or nothing has to be given up for it; then somebody else's.
      if (one && (had + 1 >= n || one.length === 1)) return one;
      const l = this.askFor(id, null, deep, seen); return l ?? one;
    }
    if ('near' in c) {
      const [a, b] = c.near, x = slot(a), y = slot(b), other = x === this.who ? y : y === this.who ? x : null, m = Math.round(c.near[2] * 1000);
      if (other !== null) return this.travel(other, Math.max(200, m), deep, seen, '');
      // A thing is brought near another by carrying it there and laying it down.
      if (x !== null && y !== null && this.scene.values(x, 'carried').includes(true)) { const l = this.holds(['?me', 'carrying', { ref: x }]) ? [] : this.perform('take', x, deep, seen), t = l && this.travel(y, Math.max(200, m - 700), deep, seen, ''); return l && t ? [...l, ...t, { do: 'deed', deed: 'put', on: x }] : null; }
      return null;
    }
    if ('has' in c) { const what = slot(c.has); return this.least(this.feet.present().filter((x) => this.scene.values(x, 'carried').includes(true) && (what === null || x === what || ['kind', 'form', 'stuff'].some((p) => this.scene.values(x, p).includes(what)))).map((x) => () => this.perform('take', x, deep + 1, seen))) ?? (what === null ? null : this.away(what, deep, seen)); }
    if ('tide' in c) return this.wait(this.feet.tide(c.tide), `The water has to be ${c.tide}.`);
    if ('hour' in c) return this.wait(this.feet.hour(c.hour[0]), 'It is not the hour for it yet.');
    if ('not' in c) return this.stop(c.not, bind, deep, seen);
    return null;
  }
  /** The acts after which a pattern no longer holds. */
  private stop(c: Cond, bind: Bind, deep: number, seen: ReadonlySet<string>): readonly Act[] | null {
    const slot = (s: string): Id | null => (s.startsWith('?') ? idOf(bind[s]) : s);
    if ('not' in c) return this.bring(c.not, bind, deep + 1, seen);
    if ('any' in c) { for (const x of c.any) if (this.holds(x, bind)) return this.stop(x, bind, deep + 1, seen); return []; }
    if ('tide' in c) return this.wait(this.feet.tide(c.tide === 'high' ? 'low' : 'high'), `The water has to be ${c.tide === 'high' ? 'low' : 'high'}.`);
    if ('hour' in c) return this.wait(this.feet.hour(c.hour[1]), 'It is not the hour for it yet.');
    if ('atMost' in c) return this.bring({ atLeast: [c.atMost[0], c.atMost[1], c.atMost[2] + 1] }, bind, deep + 1, seen);
    if ('has' in c) { const x = this.scene.values(this.who, 'carrying').map(idOf).find((y) => y !== null && 'bind' in satisfy([c], { ...bind, '?me': { ref: this.who } }, this.scene)); return x == null ? null : [{ do: 'deed', deed: 'put', on: x }]; }
    if (!isTriple(c)) return null;
    const [s, p, o] = c, id = slot(s), whom = idOf(fill(o, bind));
    if (p === 'vouched' && id !== null && whom === this.who) return this.perform('unvouch', id, deep, seen);
    if (p === 'carrying' && id === this.who && whom !== null) return whom.startsWith('?') ? null : [{ do: 'deed', deed: 'put', on: whom }];
    if (p === 'leads-to' && id !== null) return this.perform('converge', id, deep, seen);
    if (p === 'did' && id === this.who && typeof o === 'string') {
      const m = MARK.exec(o); if (!m) return null;
      const [, what, on = ''] = m, stone = this.stone(true) ?? this.stone(false);
      if (what === 'held-sworn') { const off = this.mine(on) ? this.perform('unvouch', on, deep, seen) : []; const l = stone === null ? null : this.perform('hold', stone, deep, seen); return off && l ? [...off, ...l] : null; }
      if (what === 'settled-elsewhere' && stone !== null) return this.perform('hold', stone, deep, seen);
      return null;
    }
    return this.through({ not: c }, bind, deep, seen);
  }
  /** A waystone here: one that opens on another morning, or any. */
  private stone(open: boolean): Id | null { return this.feet.present().find((x) => this.scene.values(x, 'form').includes('waystone') && (!open || this.scene.values(x, 'leads-to').length > 0)) ?? null; }

  /** What brings about a mark of something done. */
  private mark(m: string, deep: number, seen: ReadonlySet<string>): readonly Act[] | null {
    const [, what, on = ''] = MARK.exec(m) ?? [];
    switch (what) {
      // Where nothing is told two ways, a name is behind the whole of it, and behind no account of it.
      case 'vouch-one': if (this.scene.accounts(on).length === 0 && this.feet.at(on) !== null) { this.why = `${cap(this.scene.name(on))} is not told two ways here any more, so there is no account of it to stand behind.`; return null; } return this.perform('vouch', on, deep, seen);
      case 'vouch-both': return this.other(on, deep, seen);
      case 'vouch-elsewhere': return this.marks().some((x) => x.startsWith(`stands:${on}|`)) ? this.over(deep, seen) : this.perform('vouch', on, deep, seen);
      case 'vouch-together': { const s = this.stone(true); return s === null ? null : this.perform('converge', s, deep, seen); }
      case 'settled': return this.perform('settle', on, deep, seen);
      case 'met': return this.travel(on, 3000, deep, seen, '');
      case 'heard': return this.perform('talk', on, deep, seen);
      // To be let go by a thing is to set foot on it, where the story says to.
      case 'fell': { const at = this.near ?? this.feet.at(on); return at === null ? null : [{ do: 'go', on, at, says: '' }]; }
      default:
    }
    const slash = m.lastIndexOf('/'), t = threads(this.world).find((x) => x.id === m.slice(0, slash));
    if (t) { const s = t.steps[Number(m.slice(slash + 1)) - 1], got = s?.done ? satisfy(s.done, this.bind, this.scene) : null; return got && 'failed' in got ? this.bring(got.failed, this.bind, deep + 1, seen, s?.done ?? []) : null; }
    const d = [...this.known.values()].filter((x) => m === x.id || m.startsWith(`${x.id}:`)).sort((a, b) => b.id.length - a.id.length)[0];
    if (!d) return null;
    if (m !== d.id) return this.perform(d.id, m.slice(d.id.length + 1), deep, seen);
    return d.on.length === 0 ? this.perform(d.id, null, deep, seen) : this.least(this.targets(d).map((x) => () => this.perform(d.id, x, deep + 1, seen)));
  }
  /** One's name on the other account too: here, where there is a name to spare for it, or else in the other morning. */
  private other(on: Id, deep: number, seen: ReadonlySet<string>): readonly Act[] | null {
    const all = this.scene.accounts(on), here = all.filter((a) => (a.now ? this.mine(on) : this.scene.values(this.who, ':swore').some((v) => v === `${on}|${a.key}`))), free = all.filter((a) => !this.marks().some((m) => m.startsWith(`stands:${on}|${a.key}|`)));
    // Its accounts are not to be seen from another place. A name that is wanted for it comes off something on the way there, or one would go back and forth for it.
    if (this.feet.at(on) === null && !this.mine(on) && this.spent()) return this.perform('vouch', on, deep, seen);
    if (all.length < 2) return this.stone(true) === null ? null : this.over(deep, seen);
    const most = this.scene.word(this.who), spare = most === 0 || sworn(this.who, this.scene).length < most, left = free[0];
    // A name that is on the wrong one of the two in this morning comes off it.
    if (here.length > 0 && !spare && left && this.marks().some((m) => m.startsWith(`stands:${on}|`) && !here.some((a) => m.startsWith(`stands:${on}|${a.key}|`)))) return null;
    if (here.length > 0 && !spare) return left && this.marks().filter((m) => m.startsWith(`stands:${on}|`)).length > here.length ? this.then(this.perform('unvouch', on, deep, seen), this.perform(`vouch:${left.key}`, on, deep, seen)) : this.over(deep, seen);
    return left ? this.perform(`vouch:${left.key}`, on, deep, seen) : this.over(deep, seen);
  }
  /** Over to the morning that was held, or first the holding of it. */
  private over(deep: number, seen: ReadonlySet<string>): readonly Act[] | null { const s = this.stone(true), any = this.stone(false); return s !== null ? this.perform('cross', s, deep, seen) : any !== null ? this.perform('hold', any, deep, seen) : null; }
  private then(a: readonly Act[] | null, b: readonly Act[] | null): readonly Act[] | null { return a && b ? [...a, ...b] : a && a.length > 0 ? a : null; }

  /** Whoever could stand behind it next to one's own name, the nearest who will. */
  private askFor(id: Id, whom: readonly Id[] | null, deep: number, seen: ReadonlySet<string>): readonly Act[] | null {
    const has = (x: Id): boolean => this.scene.values(id, 'vouched').some((v) => idOf(v) === x), people = whom ?? this.feet.present().filter((x) => x !== this.who && x !== id && this.scene.values(x, 'kind').includes('person') && !has(x));
    const says = this.scene.name(id), willing = people.find((x) => this.scene.values(x, 'wants').map(readWant).some((w) => w?.that !== undefined && isTriple(w.that) && w.that[0] === id && w.that[1] === 'vouched'));
    if (willing !== undefined) return this.wait(null, `${cap(this.scene.name(willing))} has said yes, and is on the way to stand behind ${says}.`);
    // Nobody can be asked to swear to what one does not swear to oneself.
    const own = this.mine(id) ? [] : this.perform('vouch', id, deep, seen); if (!own) return null;
    if (own.length > 0) return own;
    // Whoever nobody has met has no name to give, where there is somebody else. And whoever one stands beside is asked before one walks to another.
    const met = whom ?? people.filter((x) => !this.scene.values(x, 'state').includes('unmet')), reach = Math.round((this.known.get('ask')?.reach ?? 0) * 1000);
    for (const x of met.filter((y) => (this.feet.far('ask', y) ?? Infinity) <= reach)) { const l = this.perform('ask', x, deep + 1, seen); if (l?.length === 1) return l; }
    return this.least((met.length > 0 ? met : people).map((x) => () => this.perform('ask', x, deep + 1, seen)));
  }

  /** What a deed could be done to, the nearest to where the story points first. */
  private targets(d: Deed): readonly Id[] {
    const from = this.near, far = (x: Id): number => { const p = this.feet.at(x); return p === null ? 1e9 : from ? span(from, p) : this.feet.far(d.id, x) ?? 1e9; };
    return this.feet.present().filter((x) => 'bind' in satisfy(d.on, { ...this.bind, '?it': { ref: x } }, this.scene) || (d.on.length > 1 && 'bind' in satisfy(d.on.slice(0, 1), { ...this.bind, '?it': { ref: x } }, this.scene) && attempt(d, null, this.who, x, this.place.id, this.scene) !== null)).map((x) => ({ x, d: far(x) })).sort((a, b) => a.d - b.d || (a.x < b.x ? -1 : 1)).slice(0, 8).map((o) => o.x);
  }
  /** Things here that fit all that is asked of a slot. */
  private fits(v: string, among: readonly Cond[], bind: Bind): readonly Id[] {
    const about = among.filter((c) => mentions(c, v) && !(isTriple(c) && c[1] === 'carrying')), all = this.feet.present().map((x) => ({ x, n: about.filter((c) => 'bind' in satisfy([c], { ...bind, [v]: { ref: x } }, this.scene)).length }));
    const most = Math.max(0, ...all.map((o) => o.n)); return most === 0 && about.length > 0 ? [] : all.filter((o) => o.n === most).map((o) => o.x);
  }

  /** Deeds written so as to make a thing so, and laws that do when what they wait for holds. */
  private through(c: Cond, bind: Bind, deep: number, seen: ReadonlySet<string>): readonly Act[] | null {
    const ways: (() => readonly Act[] | null)[] = [], later: (() => readonly Act[] | null)[] = [];
    for (const d of this.known.values()) {
      if (byItself(d) || !touches([...d.pays, ...d.then], c)) continue;
      for (const it of d.on.length === 0 ? [null] : this.targets(d)) {
        const t = attempt(d, null, this.who, it, this.place.id, this.scene); if (!t || --this.left < 0) continue;
        if ('bind' in t && 'bind' in satisfy([c], bind, imagine([...d.pays, ...flatEffects(d.then)], t.bind, this.scene))) ways.push(() => this.perform(d.id, it, deep + 1, seen));
        // What it makes is not there to be asked about, so that goes by what it is written to do.
        else if (this.meant(d, it, c, bind) && this.could(d, it, c, bind, 'bind' in t)) later.push(() => this.perform(d.id, it, deep + 1, seen, this.whom(d, it, c, bind)));
      }
    }
    const now = this.least(ways) ?? this.least(later); if (now) return now;
    for (const d of this.laws) {
      if (!touches([...d.pays, ...d.then], c)) continue;
      const all = [...d.on, ...d.when], timed = all.filter((x) => !('hour' in x) && !('tide' in x));
      const got = (d.on.length === 0 ? [this.place.id] : this.feet.present()).filter((it) => d.on.length === 0 || !isTriple(d.on[0] as Cond) || this.holds(d.on[0] as Cond, { ...this.bind, '?it': { ref: it }, '?me': { ref: it } })).filter((it) => this.meant(d, it, c, bind));
      const l = this.least(got.map((it) => () => {
        const key = `${d.id}|${it}`; if (seen.has(key)) return null;
        const b = this.aimed(d, { '?me': { ref: it }, '?it': { ref: it }, '?place': { ref: this.place.id } }, c, bind), s = satisfy(timed, b, this.scene);
        if ('bind' in s) return this.wait(this.feet.until(d), `${d.name}.`);
        return this.bring(s.failed, b, deep + 1, new Set([...seen, key]), timed);
      })); if (l) return l;
    }
    return null;
  }
  /** A law that passes on what it finds, or takes it away, has to find what is wanted: its slot is given that value, so that waiting for it is not waiting for something else. */
  private aimed(d: Deed, b: Bind, c: Cond, bind: Bind): Bind {
    const gone = !isTriple(c) && 'not' in c && isTriple(c.not) ? c.not : null, w = isTriple(c) ? c : gone; if (!w) return b;
    const o = fill(w[2], bind), s = w[0].startsWith('?') ? idOf(bind[w[0]]) : w[0], blank = isRef(o) ? o.ref : o; if (typeof blank === 'string' && blank.startsWith('?')) return b;
    for (const e of flatEffects([...d.pays, ...d.then])) {
      const x = gone ? ('drop' in e ? e.drop : null) : 'set' in e ? e.set : 'also' in e ? e.also : null; if (!x || x[1] !== w[1]) continue;
      const at = x[0].startsWith('?') ? idOf(b[x[0]]) : x[0], v = isRef(x[2]) ? x[2].ref : x[2];
      if ((at === null || s === null || at === s) && typeof v === 'string' && v.startsWith('?') && b[v] === undefined) return { ...b, [v]: o };
    }
    return b;
  }
  /** Where a deed looks about for what it is done to in the end, that has to be what is wanted, and not whatever is nearest: this wall, and so the fire before it. */
  private whom(d: Deed, it: Id | null, c: Cond, bind: Bind): Bind {
    if (!isTriple(c)) return {};
    const b: Bind = { ...this.bind, ...(it === null ? {} : { '?it': { ref: it } }) }, s = c[0].startsWith('?') ? idOf(bind[c[0]]) : c[0]; if (s === null) return {};
    for (const e of flatEffects([...d.pays, ...d.then])) { const x = 'set' in e ? e.set : 'also' in e ? e.also : null; if (x && x[1] === c[1] && x[0].startsWith('?') && b[x[0]] === undefined && [...d.on, ...d.when].some((y) => mentions(y, x[0]))) return { [x[0]]: { ref: s } }; }
    return {};
  }
  /** Whether a deed that passes on what it finds would find what is wanted: in what it is done to, and where it can be done now, in all it asks for. One that finds only something else would be done again for ever. */
  private could(d: Deed, it: Id | null, c: Cond, bind: Bind, ready: boolean): boolean {
    const conds = ready ? [...d.on, ...d.when] : d.on;
    const b: Bind = { ...this.bind, ...(it === null ? {} : { '?it': { ref: it } }) }, to = this.aimed(d, b, c, bind); return to === b || 'bind' in satisfy(conds, to, this.scene) || !Object.keys(to).some((k) => b[k] === undefined && conds.some((x) => mentions(x, k)));
  }
  /** Whether a deed done to this would be about the thing that is asked for: whom and what it sets, going by names alone. */
  private meant(d: Deed, it: Id | null, c: Cond, bind: Bind): boolean {
    const w = isTriple(c) ? c : 'atLeast' in c ? c.atLeast : 'atMost' in c ? c.atMost : 'not' in c && isTriple(c.not) ? c.not : null; if (!w) return false;
    const s = w[0].startsWith('?') ? idOf(bind[w[0]]) : w[0], o = isTriple(c) ? fill(c[2], bind) : undefined, b: Bind = byItself(d) ? { '?me': { ref: it ?? this.place.id }, '?it': { ref: it ?? this.place.id }, '?place': { ref: this.place.id } } : { ...this.bind, ...(it === null ? {} : { '?it': { ref: it } }) };
    return flatEffects([...d.pays, ...d.then]).some((e) => {
      const x = 'set' in e ? e.set : 'also' in e ? e.also : 'drop' in e ? e.drop : 'add' in e ? e.add : null; if (!x || x[1] !== w[1]) return false;
      const at = x[0].startsWith('?') ? idOf(b[x[0]]) : x[0]; if (at !== null && s !== null && at !== s) return false;
      if (o === undefined || !('set' in e || 'also' in e)) return !('drop' in e) || 'not' in c || 'atMost' in c;
      const v = fill(x[2] as Val, b), open = (y: Val): boolean => { const id = idOf(y); return id !== null && id.startsWith('?'); };
      return open(v) || open(o) || JSON.stringify(isRef(v) ? v.ref : v) === JSON.stringify(isRef(o) ? o.ref : o);
    });
  }

  /** A deed, with all that has to come before it. */
  perform(deed: Id, on: Id | null, deep: number, seen: ReadonlySet<string>, whom: Bind = {}): readonly Act[] | null {
    const key = `${deed}|${on ?? ''}`, { base, arg } = parseDeed(deed), d = this.known.get(base); if (!d || seen.has(key) || deep > DEPTH || --this.left < 0) return null;
    const now = new Set([...seen, key]), here = on === null || on === this.who || this.feet.at(on) !== null || this.place.exits.some((e) => e.to === on);
    const act: Act = { do: 'deed', deed, on };
    if (on !== null && !here) {
      // A name that will have to come off something first comes off it on the way there, and not after having been there and back.
      const off = base === 'vouch' && this.spent() ? this.free(null, on, deep, now) : [], l = off && off.length === 0 ? this.away(on, deep, now) : off;
      return l && [...l, act];
    }
    if (base === 'unvouch') return this.takeOff(on as Id, act, deep, now, null);
    // What is held is held as it stands, and a name that is on one of two accounts would be in both mornings.
    if (base === 'hold') { for (const x of this.clean) if (this.mine(x) && !this.marks().includes(key)) { const off = this.takeOff(x, { do: 'deed', deed: 'unvouch', on: x }, deep + 1, new Set([...now, `unvouch|${x}`]), on); if (off) return [...off, act]; } }
    const t = attempt(d, arg, this.who, on, this.place.id, this.scene); if (!t) return null;
    const elsewhere = Object.keys(whom).length > 0 && 'failed' in satisfy([...d.on, ...d.when], { ...this.bind, ...(on === null ? {} : { '?it': { ref: on } }), ...whom }, this.scene);
    if ('need' in t || elsewhere) {
      if ('need' in t) this.why = t.need;
      const first = this.first(d, arg, on, 'need' in t && !elsewhere ? t : { need: '' }, deep, now, whom); return first && first.length > 0 ? [...first, act] : null;
    }
    const go = on === null ? [] : this.travel(on, Math.round(d.reach * 1000), deep, now, '', deed); return go && [...go, act];
  }
  /** What mends a refusal. */
  private first(d: Deed, arg: string | null, on: Id | null, t: { readonly need: string; readonly cost?: Effect }, deep: number, seen: ReadonlySet<string>, whom: Bind = {}): readonly Act[] | null {
    const base: Bind = { ...this.bind, ...(on === null ? {} : { '?it': { ref: on } }), ...whom };
    if (d.id === 'give') return arg === null ? null : this.perform('take', arg, deep + 1, seen);
    if (d.id === 'vouch') {
      return on === null || !this.spent() ? null : this.free(arg === null ? on : null, on, deep, seen);
    }
    if (d.id === 'ask' || d.id === 'talk' || d.id === 'take') return null;
    if (t.cost !== undefined) { const c = t.cost, need: Cond | null = 'drop' in c ? (c.drop[2] === undefined ? null : [c.drop[0], c.drop[1], c.drop[2]]) : 'gone' in c ? ['?me', 'carrying', c.gone.startsWith('?') ? c.gone : { ref: c.gone }] : 'give' in c ? ['?me', 'carrying', c.give[0].startsWith('?') ? c.give[0] : { ref: c.give[0] }] : null; return need && this.bring(need, base, deep + 1, seen, [...d.on, ...d.when]); }
    const all = [...d.on, ...d.when], got = satisfy(all, base, this.scene); if (!('failed' in got)) return null;
    // What was bound before the pattern that failed narrows what will do.
    const k = all.indexOf(got.failed), before = all.slice(0, k), upTo = satisfy(before, base, this.scene), bind = 'bind' in upTo ? upTo.bind : base;
    // Where several would do for a slot, that is any of them, and first the one the story points at.
    const v = slots(got.failed).find((x) => base[x] === undefined && idOf(bind[x]) !== null && this.feet.at(idOf(bind[x]) as Id) !== null); if (v === undefined) return this.bring(got.failed, bind, deep + 1, seen, all);
    const from = this.near ?? this.feet.at(this.who), rest = all.filter((c) => c !== got.failed), any = this.feet.present().flatMap((x) => { const b = satisfy(before, { ...base, [v]: { ref: x } }, this.scene), p = this.feet.at(x); return 'bind' in b && p ? [{ x, bind: b.bind, whole: 'bind' in satisfy(rest, { ...base, [v]: { ref: x } }, this.scene), d: from ? span(from, p) : 0 }] : []; });
    return this.least(any.sort((a, b) => Number(b.whole) - Number(a.whole) || a.d - b.d || (a.x < b.x ? -1 : 1)).slice(0, 6).map((o) => () => this.bring(got.failed, o.bind, deep + 1, seen, all)));
  }
  private spent(): boolean { const most = this.scene.word(this.who); return most > 0 && sworn(this.who, this.scene).length >= most; }
  /** One's name off one of the things that have it, so that there is one to give: whichever is least trouble. */
  private free(but: Id | null, then: Id, deep: number, seen: ReadonlySet<string>): readonly Act[] | null {
    return this.least(sworn(this.who, this.scene).filter((x) => x !== but).map((x) => () => this.takeOff(x, { do: 'deed', deed: 'unvouch', on: x, says: `${cap(this.scene.name(x))} has your name.` }, deep + 1, seen, then)));
  }
  /** One's name off something: over there, and from the side one has to be on when it no longer holds. */
  private takeOff(x: Id, act: Act, deep: number, seen: ReadonlySet<string>, then: Id | null): readonly Act[] | null {
    if (this.feet.at(x) === null) { const l = this.away(x, deep, seen, `${cap(this.scene.name(x))} has your name.`); return l && [...l, act]; }
    const by = this.feet.offBy(x, then ?? this.near ?? null), says = `${cap(this.scene.name(x))} has your name.`;
    // Without it there would be no way on: somebody else has to hold it up first.
    if (by === 'cut') { const l = this.askFor(x, null, deep + 1, seen); return l && l.length > 0 ? [...l, act] : null; }
    if (by !== null) return [{ do: 'go', on: null, at: by, says: `${says} Get off it on the side you want to be on, and take it back there.` }, act];
    const go = this.travel(x, 5500, deep, seen, says, 'unvouch'); return go && [...go, act];
  }
  /** The walk to something: nothing when it is within reach, and what opens the way when it is shut. */
  private travel(to: Id, within: number, deep: number, seen: ReadonlySet<string>, says: string, deed = 'look'): readonly Act[] | null {
    if (this.feet.at(to) === null && !this.place.exits.some((e) => e.to === to)) return this.away(to, deep, seen);
    const far = this.feet.far(deed, to); if (far !== null && far <= within) return [];
    const { base, arg } = parseDeed(deed), way = this.feet.passage(to, Math.max(700, within - 500), base === 'vouch' && arg !== null ? arg : undefined);
    if (way.at) return [{ do: 'go', on: to, at: way.at, says }];
    if (way.over !== undefined) {
      const l = seen.has(`hold:${way.over}`) ? null : this.bring({ atLeast: [way.over, 'vouched', this.scene.firm] }, this.bind, deep + 1, new Set([...seen, `hold:${way.over}`]));
      this.why = `The way there is over ${this.scene.name(way.over)}, and that has ${tallied(this.scene.values(way.over, 'vouched').length, this.scene.firm)}.`;
      const at = this.feet.at(to); if (l && l.length > 0 && at) return [...l, { do: 'go', on: to, at, says }];
      return way.wet ? this.wait(this.feet.tide('low'), washed(way, this.scene)) : null;
    }
    if (way.wet) return this.wait(this.feet.tide('low'), washed(way, this.scene));
    this.why = `There is no way to ${this.scene.name(to)} from here.`; return null;
  }
  /** Through the way out that lies just there, where a story goes on beyond it. */
  wayOn(at: V3 | undefined): readonly Act[] | null {
    const same = (p: V3): boolean => at !== undefined && p[0] === at[0] && p[2] === at[2], to = this.place.exits.find((e) => same(e.at))?.to ?? this.place.sites.find((s) => s.form === 'rift' && same(s.at))?.id;
    return to === undefined ? null : this.perform('cross', to, 0, new Set());
  }
  /** What is in another place is done there. */
  private away(id: Id, deep: number, seen: ReadonlySet<string>, says?: string): readonly Act[] | null {
    const there = placeOf(this.world, id), way = there === null || there === this.place.id ? undefined : wayTo(this.place, this.world, there);
    if (!way) { this.why = toCome(this.world, id) ?? isOver(this.world, id) ?? (this.world.get(id, 'kind') === undefined ? `${cap(readable(id))} is nowhere in this world, and nobody in it has heard the name.` : notHere(this.world, this.place, id, this.scene.values(id, GONE).length > 0)); return null; }
    const by1 = way.by ?? way.to, l = seen.has(`cross|${by1}`) ? null : this.perform('cross', by1, deep + 1, seen); return l && l.map((a, i): Act => (i === 0 && says !== undefined && (a.do !== 'deed' || a.says === undefined) ? { ...a, says } : a));
  }
  private wait(ticks: number | null, says: string): readonly Act[] | null { return [{ do: 'wait', ticks, says }]; }

  /** The shortest of several ways, waiting being the longest. The first of those that are as short. */
  private least(ways: readonly (() => readonly Act[] | null)[]): readonly Act[] | null {
    let best: readonly Act[] | null = null, cost = Number.MAX_SAFE_INTEGER;
    for (const f of ways) {
      const l = f(); if (!l) continue;
      const n = l.reduce((m, a) => m + (a.do === 'wait' ? 40 : a.do === 'go' ? 3 : a.deed === 'cross' ? 25 : a.deed === 'unvouch' ? 12 : 10), 0) + this.beside(l);
      if (n < cost) { best = l; cost = n; } if (n <= 10) break;
    }
    return best;
  }
  /** Of two ways the one the story points at: what is done elsewhere than there costs more. */
  private beside(l: readonly Act[]): number {
    const last = l[l.length - 1], p = last?.do === 'deed' && last.on !== null ? this.feet.at(last.on) : last?.do === 'go' ? last.at : null;
    return this.near && p && span(this.near, p) > ASTRAY ? 9 : 0;
  }
}

const span = (a: V3, b: V3): number => { const dx = a[0] - b[0], dz = a[2] - b[2]; return Math.abs(dx) > Math.abs(dz) ? Math.abs(dx) + (Math.abs(dz) >> 1) : Math.abs(dz) + (Math.abs(dx) >> 1); };
const slots = (c: Cond): readonly string[] => [...new Set((isTriple(c) ? [c[0], idOf(c[2]) ?? ''] : 'not' in c ? slots(c.not) : 'any' in c ? c.any.flatMap(slots) : 'near' in c ? [c.near[0], c.near[1]] : 'atLeast' in c ? [c.atLeast[0]] : 'atMost' in c ? [c.atMost[0]] : []).filter((s) => s.startsWith('?')))];
/** Whether an effect says anything about what a pattern asks. */
function touches(es: readonly Effect[], c: Cond): boolean {
  const p = isTriple(c) ? c[1] : 'atLeast' in c ? c.atLeast[1] : 'atMost' in c ? c.atMost[1] : 'not' in c && isTriple(c.not) ? c.not[1] : null;
  return p !== null && flatEffects(es).some((e) => ('set' in e ? e.set[1] : 'also' in e ? e.also[1] : 'drop' in e ? e.drop[1] : 'add' in e ? e.add[1] : 'take' in e || 'give' in e || 'gone' in e ? 'carrying' : null) === p);
}

/** Whether an offer is what a step asks for, going by its words: both what is done and what it is done to. */
export function asksFor(o: Offer, text: string, name: (id: Id) => string): boolean {
  const words = (t: string): string[] => t.toLowerCase().match(/[a-z']{3,}/g) ?? [], said = new Set(words(text)), about = o.on === undefined ? [] : words(name(o.on)).filter((w) => w !== 'the'), does = words(o.name).filter((w) => !about.includes(w) && w.length > 3);
  const names = about.some((w) => words(o.name).includes(w)), n = does.filter((w) => said.has(w)).length;
  return (!names || about.some((w) => said.has(w))) && n > 0 && n * 10 >= does.length * 6;
}

export interface Asking { readonly who: Id; readonly scene: Scene; readonly place: Place; readonly world: World; readonly deeds: readonly Deed[]; readonly offers: readonly Offer[]; readonly quests: readonly Quest[]; /** Wants that have been found to be out of reach, by `wantKey`. */ readonly vain: ReadonlySet<string>; readonly feet: Feet }
const toMend = (a: Act, k: Asking): Mend => (a.do === 'deed' ? { do: 'deed', deed: a.deed, ...(a.on === null ? {} : { on: a.on }), says: a.says ?? named(a, k), ...where(a.on, k) } : a.do === 'go' ? { do: 'go', at: a.at, ...(a.on === null ? {} : { on: a.on }), says: a.says || `Go to ${a.on === null ? 'where it can be done' : k.scene.name(a.on)}.` } : { do: 'wait', ...(a.ticks === null ? {} : { ticks: a.ticks }), says: a.says });
const where = (id: Id | null, k: Asking): { readonly at?: V3 } => { const p = id === null || id === k.who ? null : k.feet.at(id) ?? k.place.exits.find((e) => e.to === id)?.at ?? null; return p ? { at: p } : {}; };
function named(a: Extract<Act, { do: 'deed' }>, k: Asking): string {
  const { base, arg } = parseDeed(a.deed), d = k.deeds.find((x) => x.id === base); if (!d) return a.deed;
  const t = attempt(d, arg, k.who, a.on, k.place.id, k.scene); return phrase(d, arg, t && 'bind' in t ? t.bind : a.on === null ? {} : { '?it': { ref: a.on } }, k.scene);
}

/** What has to come before a deed that is refused: the first of it first. Empty when nothing here mends it. */
export function mendsOf(o: Pick<Offer, 'deed' | 'on'>, k: Asking): readonly Mend[] {
  const l = new Planner(k.who, k.scene, k.place, k.world, k.deeds, k.feet, undefined).perform(o.deed, o.on ?? null, 0, new Set());
  return l ? l.slice(0, -1).map((a) => toMend(a, k)) : [];
}

/** The one thing to do next. */
export function next(k: Asking): Next {
  const { who, scene, place, deeds, offers, quests, feet } = k, up = feet.rising(), self = scene.state.beings.find((b) => b.id === who);
  if (self?.act === 'fallen') return { how: 'wait', asked: false, label: 'Get up', note: 'You are down. In a moment you will be on your feet.', ticks: Math.max(1, self.busy), chain: [] };
  if (up) return { how: 'go', asked: false, label: 'Step back to dry ground', note: 'The water is rising where you stand.', at: up, chain: [] };
  const q = quests.find((x) => !x.done), at = q ? q.steps.find((s) => !s.done)?.at ?? q.at : undefined, ready = offers.filter((o) => o.ready);
  const doing = (deed1: Id, on: Id | null, asked: boolean, chain: readonly Mend[]): Next | null => {
    // Of what is told two ways it is always said which account is sworn to: without a word it is the one walked here.
    const own = deed1 === 'vouch' && on !== null ? scene.accounts(on).find((a) => a.now)?.key : undefined, deed = own !== undefined && offers.some((x) => x.deed === `vouch:${own}` && x.on === on) ? `vouch:${own}` : deed1;
    const o = offers.find((x) => x.deed === deed && (x.on ?? null) === on), base = parseDeed(deed), d = deeds.find((x) => x.id === base.base);
    if (o && !o.ready) return { how: 'none', asked, label: o.name, note: o.need ?? 'That cannot be done now.', deed, ...(on === null ? {} : { on }), chain };
    if (o) return { how: 'do', asked, label: o.name, note: o.side?.says ?? o.why, deed, ...(on === null ? {} : { on }), chain };
    const far = on === null ? 0 : feet.far(deed, on); if (!d || far === null || far > shownFrom(d)) return null;
    return { how: 'do', asked, label: named({ do: 'deed', deed, on }, k), note: d.why, deed, ...(on === null ? {} : { on }), chain };
  };
  const goTo = (at: V3, on: Id | null, note: string, chain: readonly Mend[]): Next => ({ how: 'go', asked: true, label: 'Take me there', note, at, ...(on === null ? {} : { on }), chain });
  const there = (p: V3): boolean => { return self !== undefined && span([self.x, self.y, self.z], p) < 1400; };

  // Of what only several can do, one gives one's own name, waits for the others', and goes over.
  if (q?.from === 'company' && q.about !== undefined && self) {
    const on = q.about, name = scene.name(on), said = q.steps.find((s) => !s.done);
    if (q.steps[0]?.done) return at && !there(at) && feet.passage(at, 1500).ok ? { ...goTo(at, on, '', []), label: 'Go over it' } : { how: 'wait', asked: true, label: 'Wait here', note: said?.text ?? '', chain: [] };
    if (scene.values(on, 'vouched').some((v) => idOf(v) === who)) return { how: 'wait', asked: true, label: 'Wait here', note: `Your name is on ${name}, and it is short of another.`, chain: [] };
    const acts = plannerFor(q, k).perform('vouch', on, 0, new Set()), first = acts?.[0], chain = acts?.map((a) => toMend(a, k)) ?? [];
    if (first?.do === 'deed') { const x = doing(first.deed, first.on, true, chain); if (x) return x; }
    if (first?.do === 'go') return goTo(first.at, first.on, '', chain);
    if (at && !there(at) && feet.passage(at, 1500).ok) return goTo(at, on, '', chain);
  }
  if (q && q.from !== 'company') {
    const acts = wanted(q, k), first = acts?.[0], chain = acts?.map((a) => toMend(a, k)) ?? [];
    if (first?.do === 'deed') { const x = doing(first.deed, first.on, true, chain); if (x) return x.how === 'do' && first.says !== undefined ? { ...x, note: first.says } : x; const p = first.on === null ? null : feet.passage(first.on, 1500).at; if (p) return goTo(p, first.on, first.says ?? '', chain); }
    if (first?.do === 'go') {
      // Where the story points is where it means one to stand, if that is by what it is about.
      const body = scene.state.beings.some((b) => b.id === first.on);
      // But not onto what would let go, when what has to be done can be done from beside it.
      const spot = first.says === '' && at && !body && !there(at) && span(at, first.at) < ASTRAY ? feet.passage(at, 1200) : null;
      if (at && spot?.ok && (spot.over === undefined || first.on === null || spot.over === first.on)) return goTo(at, first.on, '', chain);
      return goTo(first.at, first.on, first.says, chain);
    }
    // What brings it about by itself is waited for where the story has one stand.
    const spot = at && !there(at) ? feet.passage(at, 1200) : null, sound = at !== undefined && spot?.ok === true && spot.over === undefined;
    if (first?.do === 'wait') return at && sound && first.ticks !== null && !first.here ? goTo(at, null, '', chain) : { how: 'wait', asked: true, label: 'Wait here', note: first.says, ...(first.ticks === null ? {} : { ticks: first.ticks }), chain };
    // Nothing in the patterns leads there. What the words name is tried once, and then the spot.
    const text = q.steps.find((s) => !s.done)?.text ?? '', name = (id: Id): string => scene.name(id), said = ready.find((o) => o.deed !== 'unvouch' && o.far * 1000 < ASTRAY && asksFor(o, text, name) && (feet.since(o.deed, o.on ?? null) ?? 1e9) > 45 * TICKS);
    if (said) { const x = doing(said.deed, said.on ?? null, true, []); if (x) return x; }
    const stuck = acts === null && q.from === 'thread' ? whyNot(q, k) : null, none = (note: string): Next => ({ how: 'none', asked: true, label: 'Look about you', note, chain: [] });
    if (stuck !== null) { const t = threads(k.world).find((x) => x.id === q.id); return none(t && spent(t, k.world, scene.state.did[who] ?? []) ? `${stuck} What this story turns on has been settled, used up or taken out here already. In the universe that this one was begun from it may still be to do.` : stuck); }
    if (at && sound) return goTo(at, null, '', []);
    // The sea has shut the way, and goes out again.
    const shut = first?.do === 'deed' && first.on !== null ? feet.passage(first.on, 1500) : spot, low = shut?.wet ? feet.tide('low') : null;
    if (shut?.wet) return { how: 'wait', asked: true, label: 'Wait here', note: washed(shut, scene), ...(low === null ? {} : { ticks: low }), chain };
    // To stand there one would have to stand on what lets go.
    if (spot?.over !== undefined && q.from === 'thread') return none(`The way there is over ${scene.name(spot.over)}, and that has ${tallied(scene.values(spot.over, 'vouched').length, scene.firm)}.`);
    if (acts === null && q.from === 'thread') return none('Nothing you can do here brings that about.');
  }
  // Where nothing is asked, whatever has just been done is not put forward again: that would be a circle.
  // Nor is what would take one out of the walk, while there are others in it.
  const parts = q?.from === 'company' ? ['hold', 'settle', 'converge', 'cross'] : [], out = (o: Offer): boolean => place.exits.some((e) => e.to === o.on), seen = scene.state.did[who] ?? [], fresh = ready.filter((o) => o.deed !== 'unvouch' && !parts.includes(parseDeed(o.deed).base) && !(o.deed === 'look' && seen.includes(`look:${o.on ?? ''}`)) && (feet.since(o.deed, o.on ?? null) ?? 1e9) > 45 * TICKS);
  const best = fresh.find((o) => !out(o)) ?? fresh[0] ?? (ready.some((o) => o.deed !== 'unvouch') ? undefined : offers.find((o) => o.need !== undefined));
  if (!best) return { how: 'none', asked: false, label: 'Look about you', note: 'There is nothing new to do right here. Walk on.', chain: [] };
  return { how: best.ready ? 'do' : 'none', asked: false, label: best.name, note: best.ready ? best.side?.says ?? best.why : best.need ?? '', deed: best.deed, ...(best.on === undefined ? {} : { on: best.on }), chain: [] };
}

/** What is said while the sea is over the way, and of what would be a way if it had its names. */
function washed(way: Passage, scene: Scene): string { return `The water is over the way there${way.over === undefined ? '' : `, and ${scene.name(way.over)} has not the names to bear you`}. It goes out again.`; }
function plannerFor(q: Quest, k: Asking): Planner { return new Planner(k.who, k.scene, k.place, k.world, k.deeds, k.feet, q.steps.find((s) => !s.done)?.at ?? q.at); }
/** The acts a quest comes to from here. */
function wanted(q: Quest, k: Asking): readonly Act[] | null {
  const n = q.steps.findIndex((s) => !s.done), p = plannerFor(q, k);
  if (q.from === 'thread') { const s = threads(k.world).find((t) => t.id === q.id)?.steps[n]; return s?.done ? p.step(s) ?? p.wayOn(q.steps[n]?.at) : null; }
  if (q.from === 'paradox' && q.about !== undefined) return p.perform(n === 0 ? 'look' : 'settle', q.about, 0, new Set());
  if (q.from === 'want' && q.about !== undefined) {
    const them = ofWhom(q), w = wanting(them, k.scene, k.place.id, k.vain), l = w && helping(them, w.that, q, k);
    return l ? l : them !== k.who && !(k.scene.state.did[k.who] ?? []).includes(`talk:${them}`) ? p.perform('talk', them, 0, new Set()) : null;
  }
  return null;
}
const ofWhom = (q: Quest): Id => q.id.slice(q.id.indexOf(':') + 1);
/** What one can do towards what somebody wants. What comes by itself is no help of theirs, and what one has done for it once is not asked for again: somebody else may want the opposite. */
function helping(them: Id, that: Cond, q: Quest, k: Asking): readonly Act[] | null {
  const l = plannerFor(q, k).bring(that, { '?me': { ref: them }, '?place': { ref: k.place.id } }, 0, new Set()), last = l?.at(-1); if (!last || l?.[0]?.do === 'wait') return null;
  if (last.do !== 'deed') return l;
  const { base, arg } = parseDeed(last.deed), before = arg === null ? (k.scene.state.did[k.who] ?? []).includes(last.on === null ? base : `${base}:${last.on}`) : k.feet.since(last.deed, last.on) !== null; return before ? null : l;
}
/** The want a quest is made of, where nothing one can do brings it any nearer: that is not asked of anybody. */
export function inVain(q: Quest, k: Asking): string | null {
  const them = ofWhom(q), w = q.from === 'want' ? wanting(them, k.scene, k.place.id, k.vain) : null; return w && helping(them, w.that, q, k) === null ? wantKey(them, w.that) : null;
}
/** A moment that was held here, and is not lost: the stone it is behind, the world as it is there now, and what one has done in walks that are kept there. */
export interface Held { readonly stone: Id; readonly at: V3; readonly world: World; readonly did: readonly string[] }
/** What the quest is called by that leads back to a held moment, before the id of the story it is for. */
export const BACK = 'back:';
/** What can be asked of a world and of what somebody has done in it, with no place to stand and no hour. */
export const nowhere = (world: World, who: Id, did: readonly string[]): Field => ({ hour: 0, tideHigh: false, values: (s, p) => (s === who && p === 'did' ? did : world.all(s, p)), subjects: (p) => [...new Set(world.facts.filter((f) => f.p === p).map((f) => f.s))].sort(by), distance: () => null, sheltered: () => false });
/**
 * How far a story has come in a world that nobody walks in now: how many of its steps are behind one there, going by what is so in it and by what one did there. A step that only asks one to be
 * somewhere, or to have something in hand, leaves nothing behind it, so it is over when one after it is.
 */
function come(t: Thread, field: Field, bind: Bind): number {
  return t.steps.reduce((n, s, i) => (s.done && 'bind' in satisfy(s.done, bind, field) ? i + 1 : n), 0);
}
/**
 * The way back into a story that is lost, for as long as no other is under way, or into one that can go no further here: to a moment one held in which what lost it has not happened. `now` reads the run. What the
 * story needs and is still there says why, or what is left of it there. A moment in which it is done has nothing to go back for. Null where there is no such moment.
 */
export function wayBack(p: Percept, world: World, did: readonly string[], now: (s: Id, p: string) => readonly Val[], held: () => readonly Held[]): { readonly quest: Quest; readonly next: Next } | null {
  const other = leading(world, did), begun = other !== undefined && other.steps.some((_, i) => did.includes(mark(other, i + 1)));
  // Or it is in front still, and what it turns on is used up, so that nothing one can do here brings it on.
  const stuck = begun && p.next?.how === 'none' && p.next.asked && p.next.deed === undefined && p.quests.find((q) => !q.done)?.id === other.id;
  const lost = stuck ? other : begun || !did.some((m) => m.endsWith('/lost')) ? undefined : threads(world).find((t) => did.includes(mark(t, 'lost'))); if (!lost) return null;
  for (const h of held()) {
    const then = threads(h.world).find((t) => t.id === lost.id), field = nowhere(h.world, p.who, h.did), bind: Bind = { '?me': { ref: p.who }, '?place': { ref: p.place } };
    if (!then?.lost || 'bind' in satisfy(then.lost.when, bind, field)) continue;
    const been = come(then, field, bind), left = then.steps.slice(been).find((s) => s.done !== null); if (!left) continue;
    // Of what the steps speak of, the first that lies there still and is spent here.
    const spent = then.steps.flatMap((s) => (s.done ?? []).flatMap(speaksOf)).find((id) => h.world.get(id, 'kind') === 'thing' && ended(h.world, id) === null && placeOf(h.world, id) === placeOf(h.world, h.stone) && ['state', GONE].some((q) => JSON.stringify(now(id, q)) !== JSON.stringify(h.world.all(id, q))));
    if (stuck && spent === undefined) continue;
    const names = { ...field, name: (x: Id): string => h.world.text(x, 'name', readable(x)) };
    const why = spent === undefined ? (been === 0 ? 'In it, none of this has happened yet.' : `In it, some of this has happened already. What is left can still be done: ${/^.*?[.!?](?=\s|$)/.exec(plain(left.text, names))?.[0] ?? plain(left.text, names)}`) : `${cap(h.world.text(spent, 'name', readable(spent)))} is still there, where it was.`, label = 'Go back to the moment you held', offer = p.offers.find((o) => o.ready && o.deed === 'cross' && o.on === h.stone);
    return {
      quest: { id: `${BACK}${lost.id}`, title: lost.name, why, from: 'thread', about: h.stone, at: h.at, done: false, steps: [{ text: `${stuck ? 'This story can go no further here, and it can in the moment you held' : 'This story is lost here, and not in the moment you held'}. Go back to it at ${h.world.text(h.stone, 'name', readable(h.stone)).replace(/^The /, 'the ')}, and cross.`, done: false, at: h.at }] },
      next: { how: offer ? 'do' : 'go', asked: true, label, note: why, on: h.stone, ...(offer ? { deed: 'cross' } : { at: h.at }), chain: [] },
    };
  }
  return null;
}
function whyNot(q: Quest, k: Asking): string | null { const n = q.steps.findIndex((s) => !s.done), s = threads(k.world).find((t) => t.id === q.id)?.steps[n], p = plannerFor(q, k); if (!s?.done) return null; p.step(s); return p.why; }
