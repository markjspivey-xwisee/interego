/** How a being that nobody drives decides what to do: its wants, and the same deeds anyone else has, on what it can see and nothing more. */
import type { Cond, Deed, Effect, Id, Intent, Percept, Val } from './types.js';
import { asked, attempt, byItself, changes, idOf, imagine, isTriple, named, parseDeed, progress, satisfy } from './deeds.js';
import type { Bind, Field, House } from './deeds.js';
import { cos1024, dist, sin1024 } from './fixed.js';
import { isRef } from './vocab.js';

export interface Want { readonly that?: Cond; readonly says?: string; readonly strength: number; /** For a custom: the kind, form or name of what it is done to. */ readonly on?: string }
export interface Mind {
  readonly wants: readonly Want[];
  readonly deeds: readonly Deed[];
  /** What it takes to be so: what is in sight as it appears, else what the lore says. Never hidden state. */
  believes(s: Id, p: string): readonly Val[];
  /** Everything it believes to have a value for p. */
  knows(p: string): readonly Id[];
  /** Names, oaths and disputes, as it believes them to be. */
  readonly house: House;
  sheltered(id: Id): boolean;
  readonly tideHigh: boolean;
  /** Tick it last did this deed to this thing, or null. It does not do it again until a day has passed (ten minutes where the sun is stopped), or, where there is a tide, until high water has come between. */
  lately(deed: Id, on: Id | null): number | null;
  /** Whether it has something to say aloud, to somebody or at a thing, that whoever would hear it has not heard. */
  unsaid(on: Id): boolean;
  /** Its own dice, 0..n-1. */
  roll(stream: number, n: number): number;
  readonly home: readonly [number, number] | null;
  /** How far from home it strolls while somebody is on the way to it, mm. Null when nobody is. */
  readonly stays?: number | null;
  /** Whether a want of its own is what a walker's story waits for now, and whether something done, `after` it, would bring that about. Nobody is held back from it. */
  readonly serves?: (want: Cond) => boolean;
  readonly brings?: (deed: Deed, arg: string | null, on: Id | null) => boolean;
  /** It is wanted for something and stands still for it: only what the story waits for is a reason to go. */
  readonly held?: boolean;
}
/** What it has decided on, and whether that is for the sake of what a walker's story waits for. */
export interface Choice { readonly intent: Intent; readonly serves: boolean }

/** Saying what it wants, out loud, at the thing it is about or to somebody who is near. No one is offered this; it is what a mind does when it cannot have its way. */
export const TELL: Deed = { id: 'tell', name: 'Say what you want', on: [], when: [], pays: [], then: [], takes: 6, reach: 3, cause: 'chance', why: '' };

interface Step { readonly deed: Id; readonly on: Id | null; readonly far: number }
const nearer = (a: Step, b: Step): boolean => a.far < b.far || (a.far === b.far && (a.deed < b.deed || (a.deed === b.deed && (a.on ?? '') < (b.on ?? ''))));

class Planner {
  readonly field: Field & House;
  private readonly far = new Map<Id, number>();
  private readonly spot = new Map<Id, readonly [number, number]>();
  readonly ids: readonly Id[];
  constructor(readonly who: Id, readonly p: Percept, readonly mind: Mind) {
    for (const s of p.sees) {
      const mm = Math.round(s.far * 1000);
      this.far.set(s.id, mm);
      this.spot.set(s.id, [p.at[0] + Math.round((mm * sin1024(s.bearing)) / 1000), p.at[2] - Math.round((mm * cos1024(s.bearing)) / 1000)]);
    }
    for (const c of p.carries) { this.far.set(c.id, 0); this.spot.set(c.id, [p.at[0], p.at[2]]); }
    this.far.set(who, 0); this.spot.set(who, [p.at[0], p.at[2]]);
    this.ids = [...this.far.keys()];
    const { house } = mind;
    this.field = {
      hour: p.hour, tideHigh: mind.tideHigh, values: (s, q) => mind.believes(s, q), subjects: (q) => mind.knows(q), sheltered: (id) => mind.sheltered(id),
      distance: (a, b) => this.between(a, b), name: (id) => house.name(id), firm: house.firm, word: (w) => house.word(w), accounts: (id) => house.accounts(id), dispute: (id) => house.dispute(id), exit: (id) => house.exit(id),
    };
  }
  private between(a: Id, b: Id): number | null {
    const [x, z] = [this.far.get(a), this.far.get(b)];
    if (a === this.who) return z ?? null;
    if (b === this.who) return x ?? null;
    const p = this.spot.get(a), q = this.spot.get(b);
    return p && q ? dist(p[0], p[1], q[0], q[1]) : null;
  }
  /** mm from a spot to something it can see, and nought to what it cannot. */
  apart(id: Id, to: readonly [number, number]): number { const p = this.spot.get(id); return p ? dist(p[0], p[1], to[0], to[1]) : 0; }
  bind(it: Id | null = null): Bind { return { '?me': { ref: this.who }, '?place': { ref: this.p.place }, ...(it === null ? {} : { '?it': { ref: it } }) }; }
  holds(c: Cond, f: Field = this.field): number { return progress([c], this.bind(), f); }

  /**
   * The nearest thing to do that brings a goal closer, or, `deep` deeds down, that makes such a thing possible. `fair` refuses whatever would set back
   * something wanted more.
   */
  toward(goal: readonly Cond[], bind: Bind, deep: number, fair: (after: Field) => boolean, on?: string): Step | null {
    const now = progress(goal, bind, this.field), about = new Set(goal.flatMap(asked));
    if (now >= 1000) return null;
    const things = [...new Set([...this.ids, ...goal.flatMap(named)])], hopes: { readonly d: Deed; readonly it: Id | null; readonly far: number; readonly lack: readonly Cond[] }[] = [];
    let best: Step | null = null;
    for (const d of this.mind.deeds) {
      const custom = about.has('did') && goal.some((c) => isTriple(c) && c[1] === 'did' && idOf(c[2]) === d.id);
      const all: readonly Effect[] = [...d.pays, ...d.then];
      if (byItself(d) || !(custom || changes(all).some((x) => about.has(x)))) continue;
      for (const it of d.on.length === 0 ? [null] : things) {
        if (it !== null && on !== undefined && it !== on && !['kind', 'form'].some((q) => this.field.values(it, q).includes(on))) continue;
        for (const arg of d.id === 'give' ? this.p.carries.map((c) => c.id) : [null]) {
          const id = arg === null ? d.id : `${d.id}:${arg}`, far = it === null ? 0 : this.far.get(it) ?? 1_000_000;
          const t = attempt(d, arg, this.who, it, this.p.place, this.field);
          if (!t) continue;
          if ('bind' in t) {
            if (this.mind.lately(id, it) !== null) continue;
            const after = imagine(all, t.bind, this.field), step = { deed: id, on: it, far };
            if ((custom || progress(goal, bind, after) > now) && fair(after) && (!best || nearer(step, best))) best = step;
          } else if (deep > 0 && d.when.length + d.pays.length > 0) {
            // Suppose it could be done: would it help? Then what stands in the way is the next thing to want.
            const got = satisfy(d.on, this.bind(it), this.field);
            if ('failed' in got || this.mind.lately(id, it) !== null) continue;
            const after = imagine(d.then, got.bind, this.field);
            if ((custom || progress(goal, bind, after) > now) && fair(after)) hopes.push({ d, it, far, lack: [...d.on, ...d.when, ...d.pays.flatMap(affords)] });
          }
        }
      }
    }
    if (best) return best;
    hopes.sort((a, b) => a.far - b.far);
    for (const h of hopes.slice(0, 4)) { const step = this.toward(h.lack, this.bind(h.it), deep - 1, fair); if (step) return step; }
    return this.fetch(goal, bind);
  }
  /** Being somewhere, or having something brought there, takes feet and not a deed. */
  private fetch(goal: readonly Cond[], bind: Bind): Step | null {
    const c = goal.find((x): x is { readonly near: readonly [string, string, number] } => !Array.isArray(x) && 'near' in x);
    if (!c || !('failed' in satisfy([c], bind, this.field))) return null;
    const id = (s: string): Id | null => (s.startsWith('?') ? idOf(bind[s]) : s), what = id(c.near[0]), to = id(c.near[1]);
    if (what === null || to === null) return null;
    if (what === this.who) return { deed: 'go', on: to, far: 0 };
    if (!this.p.carries.some((x) => x.id === what)) return this.mind.believes(what, 'carried').includes(true) && this.mind.lately('take', what) === null ? { deed: 'take', on: what, far: 0 } : null;
    const far = this.between(this.who, to);
    return far !== null && far <= c.near[2] * 900 ? { deed: 'put', on: what, far: 0 } : { deed: 'go', on: to, far: 0 };
  }
}
/** What a cost asks of whoever pays it, as something to want. */
function affords(e: Effect): Cond[] {
  if ('add' in e && e.add[2] < 0) return [{ atLeast: [e.add[0], e.add[1], -e.add[2]] }];
  return 'gone' in e ? [{ has: e.gone }] : 'give' in e ? [{ has: e.give[0] }] : [];
}

/**
 * The strongest want that is not yet true and that some deed, or a deed that enables one (three deep), would bring nearer: a deed counts as progress on an
 * atLeast want if it adds one of the values. It never lowers a stronger want of its own to serve a weaker one. A want with no `that` is something it says,
 * not something it does. With nothing to do it keeps near home, visits, looks at things. Null: keep on as it is.
 */
export function decide(who: Id, p: Percept, mind: Mind): Choice | null {
  const plan = new Planner(who, p, mind), plainly = (intent: Intent | null): Choice | null => intent && { intent, serves: false }, wants = [...mind.wants].sort((a, b) => b.strength - a.strength);
  const going = p.doing !== 'standing', tooFar = (id: Id): boolean => mind.stays != null && mind.home !== null && plan.apart(id, mind.home) > (mind.stays <= SENT_FOR ? 6000 : 20_000);
  for (const w of wants) {
    const c = w.that;
    if (!c || plan.holds(c) >= 1000) continue;
    const above = wants.filter((x) => x.that && x.strength > w.strength).map((x) => ({ c: x.that as Cond, now: plan.holds(x.that as Cond) }));
    const step = plan.toward([c], plan.bind(), 3, (after) => above.every((x) => x.now === 0 || plan.holds(x.c, after) >= x.now), w.on);
    const to = step && parseDeed(step.deed), d = to && mind.deeds.find((x) => x.id === to.base), forIt = step !== null && (mind.serves?.(c) === true || (d != null && mind.brings?.(d, to?.arg ?? null, step.on) === true));
    // Somebody who is being sent for, or will be, does not set out for something far from where they are to be found, unless that is what is waited for.
    if (step && !forIt && (mind.held === true || (step.on !== null && tooFar(step.on)))) continue;
    if (step) return { intent: step.deed === 'go' ? { do: 'go', to: step.on as Id } : { do: 'deed', deed: step.deed, ...(step.on === null ? {} : { on: step.on }) }, serves: forIt };
    if (mind.held === true) continue;
    // It cannot have its way, so it goes to where the trouble is and says so, while there is anybody who has not heard it.
    const where = named(c).find((id) => id !== who && plan.ids.includes(id));
    if (w.says !== undefined && where !== undefined && !tooFar(where) && mind.lately(TELL.id, where) === null && mind.unsaid(where)) return plainly({ do: 'deed', deed: TELL.id, on: where });
  }
  if (mind.held === true) return null;
  // Whoever is about to be asked for is to be found where they are said to be.
  if (going && mind.stays != null && mind.home && p.doing === 'walking' && strays(p, mind.home, mind.stays)) return plainly({ do: 'go', to: mind.home });
  return going ? null : plainly(idle(plan, wants));
}

/** How far from home whoever is being sent for strolls, mm. */
export const SENT_FOR = 1500;
const strays = (p: Percept, home: readonly [number, number], most: number): boolean => dist(p.at[0], p.at[2], home[0], home[1]) > most;
/** Nothing to be done: it keeps near home, visits, looks at things. */
function idle(plan: Planner, wants: readonly Want[]): Intent | null {
  const { who, p, mind } = plan;
  const person = mind.believes(who, 'kind').includes('person'), [x, , z] = p.at, home = mind.home ?? [x, z], night = p.hour < 230 || p.hour > 870;
  const away = dist(x, z, home[0], home[1]), near = p.sees.filter((s) => s.far <= 40), folk = near.filter((s) => s.form === 'person');
  const about = (cx: number, cz: number, most: number): Intent => { const a = mind.roll(3, 1024), r = 1000 + mind.roll(4, most); return { do: 'go', to: [cx + Math.floor((r * sin1024(a)) / 1000), cz - Math.floor((r * cos1024(a)) / 1000)] }; };
  if (!person) {
    const scare = folk.find((s) => s.far < 3);
    if (scare) return { do: 'go', to: [x - 5 * sin1024(scare.bearing), z + 5 * cos1024(scare.bearing)] };
    if (away > 12_000) return { do: 'go', to: home };
    return mind.roll(1, 100) < 45 ? about(home[0], home[1], 7000) : null;
  }
  // Whoever comes near hears what it is that they want.
  const says = wants.some((w) => w.says !== undefined && (!w.that || plan.holds(w.that) < 1000));
  const hearer = says ? folk.find((s) => s.far <= 5 && mind.lately(TELL.id, s.id) === null && mind.unsaid(s.id)) : undefined;
  if (hearer && mind.roll(2, 3) > 0) return { do: 'deed', deed: TELL.id, on: hearer.id };
  if (mind.stays != null) return away > mind.stays ? { do: 'go', to: home } : !night && mind.roll(1, 100) < 25 ? about(home[0], home[1], Math.max(1, mind.stays - 1000)) : null;
  if (away > (night ? 3000 : 14_000)) return { do: 'go', to: home };
  if (night) return null;
  const r = mind.roll(1, 100);
  if (r < 50) return null;
  if (r < 72) return about(home[0], home[1], 5000);
  const known = new Set(mind.believes(who, 'knows').filter(isRef).map((v) => v.ref));
  if (r < 88 && folk.length > 0) { const friends = folk.filter((s) => known.has(s.id)), to = (friends.length > 0 ? friends : folk)[mind.roll(5, friends.length || folk.length)]; if (to && to.far > 2) return { do: 'go', to: to.id }; }
  const thing = near.filter((s) => s.far <= 12 && s.form !== 'person'), one = thing[mind.roll(6, thing.length || 1)];
  return one ? { do: 'look', on: one.id } : null;
}
