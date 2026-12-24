/** The simulation: integer state, integer ticks, simultaneous intents, no clock and no dice but its own. */
import type { Being, CastMember, Deed, Effect, Ground, Hex, Id, Intent, LogEntry, Offer, Percept, Place, Quest, Seen, Sim, SimBeing, SimEvent, SimState, Site, V3, Val, World } from './types.js';
import { FORM, LIMITS, RUN, STROLL, TICKS, UNFORMED, WORLD, filed } from './vocab.js';
import { bearing, die, dist, isqrt, sin1024, cos1024, tag } from './fixed.js';
import { WALKER, Refusal, by, canonical, sha256 } from './bytes.js';
import { DRY, WADE, amount, away, canStep, cellAt, floats, heightAt, isHere, middle, nearest, open, outline, reach, route, weightOf, seaAt, toWorld, track } from './ground.js';
import type { Firm, Outline } from './ground.js';
import { MARKER, GONE, OWN, SWORE, aloud, asleep, attempt, become, byItself, enact, entryOf, flatEffects, gave, idOf, imagine, owing, parseDeed, phrase, plain, progress, readDeeds, readTell, readWant, reliedOn, satisfy, sworn, tallied, theyDo, touch, unpaid } from './deeds.js';
import type { Account, Bind, Scene, Tell } from './deeds.js';
import { SENT_FOR, TELL, decide } from './minds.js';
import type { Want } from './minds.js';
import { advance, askedOf, awaits, company, leading, losing, dueFor, lostBySettling, mark, movers, notHere, placeOf, posted, questsFor, serves, settling, toMeet, undoneSays, wayTo } from './quests.js';
import { inVain, mendsOf, next, shownFrom } from './next.js';
import type { Step, Thread } from './quests.js';
import type { Asking, Feet, Passage } from './next.js';
import { pronounOf, readable } from './view.js';

// ── how bodies move ─────────────────────────────────────────────────────────────────────

/** Most a walker can gain and lose in speed, mm a tick, each tick. Full pace in a third of a second. */
const GAIN = 34, LOSE = 52;
/** Most a body turns in a tick, and how much room it keeps on either side of its middle, mm. */
const TURN = 88, GIRTH = 150;
/** How far ahead a walker looks before it slides along something, and before it leaves off sliding, mm. */
const AHEAD = 420, WARY = 800;
/** Ways to go that are not quite the way one pushes, nearest first: 1024ths of a turn off, and thousandths of the pace that are kept. */
const ASIDE: readonly (readonly [number, number])[] = [16, 32, 48, 64, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 240].map((a) => [a, cos1024(a)] as const);
/** Ticks a walker lies where it fell, and ticks between two thoughts of one mind. */
const LIE = 2 * TICKS, THINK = 2 * TICKS;
/** Ticks of getting nowhere before another way is looked for, and before it is given up. */
const STUCK = 12, ENOUGH = 48;
/** How near somebody comes before whoever they are coming to hears them, and how near one stands to hear what somebody says to somebody else, mm. */
const CALL = 14_000, EARSHOT = 9000;
/** Ticks somebody stands by for a walker who has come near and does nothing. After that they go on with their day, until the walker comes to them again. */
const PATIENCE = 90 * TICKS;
/** How near two who are driven may come to stand, and how far to one side the second of them stops, mm. */
const ROOM = 650, BESIDE: readonly number[] = [800, 1100, 1500];
/** Ticks it takes to read something without hurrying: two seconds to find it, and fifteen letters in each one after. */
export const reading = (text: string): number => Math.min(40 * TICKS, 2 * TICKS + Math.ceil((text.length * TICKS) / 15));
/** A deed longer than this is broken off by walking away; a shorter one is finished first. */
const BRIEF = 3 * TICKS;
/** Within this many mm a being is offered what can be done. It walks the last of the way by itself. */
const NEARBY = 8000;
const ACTS: readonly SimBeing['act'][] = ['still', 'walk', 'deed', 'fallen'];
/** In a trail: it was not there. */
const ABSENT = 9;
export { TRACK, track } from './ground.js';

// ── what the lore says of what is here ──────────────────────────────────────────────────

const DIALS: ReadonlySet<string> = new Set(['firm', 'word', 'weather', 'wind', 'light', 'day', 'hour', 'tide', 'fade']);
const NONE: readonly Val[] = [];

class Lore {
  private readonly known = new Map<Id, Map<string, readonly Val[]>>();
  private readonly preds = new Map<Id, Set<string>>();
  private readonly holders = new Map<string, Id[]>();
  private readonly local = new Set<string>();
  constructor(readonly world: World, readonly place: Place, private readonly bodies: ReadonlyMap<Id, Readonly<Record<string, readonly Val[]>>>) {
    for (const f of world.facts) { this.note(f.s, f.p); if (f.in === place.id) this.local.add(`${f.s}\n${f.p}`); }
    for (const [id, r] of bodies) for (const p of Object.keys(r)) this.note(id, p);
    for (const l of this.holders.values()) l.sort(by);
  }
  private note(s: Id, p: string): void {
    const had = this.preds.get(s);
    if (had?.has(p)) return;
    if (had) had.add(p); else this.preds.set(s, new Set([p]));
    const l = this.holders.get(p);
    if (l) l.push(s); else this.holders.set(p, [s]);
  }
  subjects(p: string): readonly Id[] { return this.holders.get(p) ?? []; }
  predicates(s: Id): readonly string[] { return [...(this.preds.get(s) ?? [])].sort(by); }
  values(s: Id, p: string): readonly Val[] {
    let of = this.known.get(s);
    if (!of) { of = new Map(); this.known.set(s, of); }
    const had = of.get(p);
    if (had) return had;
    const v = this.read(s, p);
    of.set(p, v);
    return v;
  }
  private read(s: Id, p: string): readonly Val[] {
    const { world, place } = this;
    // A dial said of the place wins there, and the world is asked about through the place one is in.
    if (DIALS.has(p) && (s === WORLD || s === place.id)) {
      const v = world.get(place.id, p) ?? world.get(WORLD, p), d = place.dials;
      return v !== undefined ? [v] : p === 'weather' ? [d.weather] : p === 'firm' ? [d.firm] : p === 'word' ? [d.word] : p === 'hour' ? [(d.hour * 24) / 1000] : NONE;
    }
    const here = this.local.has(`${s}\n${p}`) ? place.id : undefined;
    if (world.functional.has(p)) { const v = world.get(s, p, here); if (v !== undefined) return [v]; }
    else { const vs = world.all(s, p, here); if (vs.length > 0) return vs; }
    return filed(this.bodies.get(s) ?? {}, p) ?? NONE;
  }
}
/** What a body here is taken to be where the lore has not said: what it is drawn as. */
function drawn(place: Place, world: World, cast: readonly CastMember[]): Map<Id, Record<string, readonly Val[]>> {
  const out = new Map<Id, Record<string, readonly Val[]>>();
  for (const s of place.sites) if (!s.side?.out) out.set(s.id, s.params['mark-of'] !== undefined ? { kind: ['marker'], name: [MARKER], form: [s.form] } : { kind: ['site'], name: [s.name], stuff: [s.stuff], ...(s.form === UNFORMED.name ? {} : { form: [s.form] }) });
  for (const b of place.beings) {
    const at = b.id.lastIndexOf('~'), kin = at > 0 ? b.id.slice(0, at) : '';
    out.set(b.id, { kind: ['creature'], name: [b.name], form: [b.form], ...(world.get(kin, 'kind') === 'species' ? { species: [{ ref: kin }] } : {}) });
  }
  for (const m of cast) if (!out.has(m.who)) out.set(m.who, { kind: ['person'], name: [m.name ?? 'a walker'], form: ['person'] });
  return out;
}

/** An offset as something turned by so much has it: across, and along. */
function within(o: { readonly turn: number }, dx: number, dz: number): readonly [number, number] { const c = cos1024(o.turn), s = sin1024(o.turn); return [Math.round((dx * c + dz * s) / 1000), Math.round((dz * c - dx * s) / 1000)]; }

/** One deed done, or law enacted, with what it changed (and what was so before) and what it rested on. Kept beside the state and not in it: a replay makes the same one. */
export interface Entry { readonly tick: number; readonly who: Id; readonly deed: Id; readonly on: Id | null; readonly driven: boolean; readonly sets: readonly Change[]; readonly uses: readonly (readonly [Id, string])[] }
/** A slot that was changed, and what it held until then. A thing that was moved has nothing in the third place: where it was is in the state. */
export type Change = readonly [s: Id, p: string, before?: readonly Val[]];
export interface Ledger { readonly entries: readonly Entry[]; /** Footfalls of this run alone, by square. */ readonly feet: ReadonlyMap<string, number>; /** What was so at the start. */ first(s: Id, p: string): readonly Val[] }
const ledgers = new WeakMap<Sim, Ledger>();
/** What was done in a run, in order. */
export function ledgerOf(sim: Sim): Ledger {
  const l = ledgers.get(sim);
  if (!l) throw new Refusal('not-a-run', 'This run was not made by createSim, so there is no account of what was done in it.', 'Make it again from its record.');
  return l;
}

/**
 * Puts a run where another one now stands that was begun alike: same place, world, cast and clock. It can then be stepped on from there with other intents, and
 * comes to whatever a run given those from the start would have come to. The other is left as it is. Costs about as much as a tick.
 */
export function standWith(sim: Sim, other: Sim): void {
  if (!(sim instanceof Run) || !(other instanceof Run) || sim.place.hash !== other.place.hash || sim.world !== other.world || sim.clock !== other.clock || (sim.cast !== other.cast && canonical(sim.cast) !== canonical(other.cast))) throw new Refusal('not-alike', 'These two runs were not begun alike, so one cannot stand where the other does.', 'Begin both from the same place, with the same people, at the same hour.');
  sim.follow(other);
}
/** What was added to a list since it and its copy were last alike is put right, and the rest is left. */
function followed<T>(to: T[], from: readonly T[]): void {
  let n = Math.min(to.length, from.length);
  while (n > 0 && to[n - 1] !== from[n - 1]) n--;
  to.length = n;
  for (; n < from.length; n++) to.push(from[n] as T);
}
/** A record copied as deep as a step may write in it, with no prototype, as the first was made. */
function copied<T>(from: Readonly<Record<string, T>>, one: (x: T) => T = (x) => x): Record<string, T> {
  const out = Object.create(null) as Record<string, T>;
  for (const k of Object.keys(from)) out[k] = one(from[k] as T);
  return out;
}

export { visitorId } from './bytes.js';
/** A body for a cast member the place does not have. */
export function beingOf(m: CastMember, place: Place): Being {
  const at: V3 = m.at ?? place.start;
  return { id: m.who, form: 'person', at, turn: m.at === undefined && place.facing !== undefined ? place.facing : bearing(-at[0], -at[2]), name: m.name ?? 'a walker', focus: 333, look: m.wears ?? {}, facts: [], pace: RUN };
}

const whole = (n: unknown, most: number): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(most, Math.max(-most, Math.trunc(n))) : 0);
/** An intent with nothing in it but what it says, in whole numbers. */
function tidy(i: Intent): Intent {
  switch (i.do) {
    case 'walk': return { do: 'walk', x: whole(i.x, 100), z: whole(i.z, 100) };
    case 'go': return { do: 'go', to: typeof i.to === 'string' ? i.to : [whole(i.to[0], 1e6), whole(i.to[1], 1e6)] };
    case 'look': return { do: 'look', on: i.on };
    case 'deed': return { do: 'deed', deed: i.deed, ...(i.on === undefined ? {} : { on: i.on }) };
    case 'stop': return { do: 'stop' };
  }
}
/** A count that went up, or what somebody no longer keeps in mind: nobody sees that happen. A name that comes off a thing is seen. */
const unseen = (e: Effect): boolean => 'add' in e || ('drop' in e && e.drop[1] !== 'vouched');
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const metres = (mm: number): number => Math.round(mm / 100) / 10;

/**
 * Starts at tick `clock` with everyone where the place or the cast puts them. A cast member starts with their lore `carrying` as well as `carries`.
 *
 * Each tick, in order: the clock, tide, day and weather; laws that act by themselves (`every`, `each`), once for each thing they are true of, in id order,
 * against the state at the start of the tick; the last intent of each driven being; minds; walking and falling; deeds that finish; then `trail` and `was`.
 * An intent is logged only when it differs from the one in force, under the number of ticks gone since the run began when it was given. Perceiving never writes state:
 * hash() is the same however often anybody looks.
 *
 * A being whose `state` is `asleep` and whom nobody drives lies where it is: it neither walks nor thinks nor speaks, and cannot be talked to until that has changed.
 *
 * Saying: a want is said aloud once to each listener, and again only when it has been had and lost since. Nobody says the same line twice running, unless
 * they are asked. Whoever a story sends somebody to meet speaks when they come, and the step is over when they have spoken.
 *
 * Falling: on a deck short of names a being drops, lies `fallen` two seconds, and stands up at the nearest dry open cell to where it stepped off. What it
 * carried lies at the edge. The event names the thing, its count and the two remedies.
 */
export function createSim(place: Place, world: World, opts: { readonly cast?: readonly CastMember[]; readonly clock?: number; /** Whom events are told to, where more than one is driven: the others are told of by name. Changes only the words. */ readonly ear?: Id | undefined } = {}): Sim {
  return new Run(place, world, opts.cast ?? [], Math.max(0, whole(opts.clock ?? 0, Number.MAX_SAFE_INTEGER)), opts.ear);
}

type Pose = [x: number, y: number, z: number, turn: number, act: number];

class Run implements Sim {
  readonly state: SimState;
  readonly deeds: readonly Deed[];
  readonly log: LogEntry[] = [];
  private readonly lore: Lore;
  private readonly known: ReadonlyMap<Id, Deed>;
  private readonly laws: readonly Deed[];
  private readonly driven: ReadonlySet<Id>;
  private readonly bodyOf = new Map<Id, Being>();
  private readonly siteOf = new Map<Id, Site>();
  private readonly sides = new Map<Id, Site[]>();
  /** Outlines of what stands where it always stood. */
  private readonly plans = new Map<Id, Outline>();
  readonly absent = new Set<Id>();
  /** Per site: whether it bears weight now, and whether it is a deck that is still there. */
  private readonly bears: Uint8Array;
  private readonly decks: Uint8Array;
  /** Which ground hangs together, by the level of the water and what bears. */
  private readonly lands = new Map<string, { readonly g: Ground; readonly firm: (i: number) => boolean; readonly parts: Int32Array }>();
  private stale = true;
  private sea = 0;
  private tideHigh = false;
  /** mm the sea has risen since low water. */
  private risen = 0;
  /** Ticks light can take to cross the place. */
  private readonly horizon: number;
  private readonly entries: Entry[] = [];
  private readonly feet = new Map<string, number>();
  private sets: Change[] = [];
  private readonly views = new Map<Id, { readonly raw: Readonly<Record<string, readonly Val[]>>; readonly flat: Readonly<Record<string, Val>> }>();
  private readonly scene: Scene;
  private events: SimEvent[] = [];
  /** What all who walk here have been over together since it got their names, by when it got them. It is no part of the world: only whoever is told what to do next asks for it. */
  private readonly been = new Set<string>();

  constructor(readonly place: Place, readonly world: World, readonly cast: readonly CastMember[], readonly clock: number, private readonly ear?: Id) {
    const { ground: g, dials } = place;
    this.driven = new Set(cast.filter((m) => m.driver !== 'rule').map((m) => m.who));
    for (const b of place.beings) this.bodyOf.set(b.id, b);
    for (const m of cast) if (!this.bodyOf.has(m.who)) this.bodyOf.set(m.who, beingOf(m, place));
    for (const s of place.sites) {
      if (!s.side?.out) this.siteOf.set(s.id, s);
      if (s.side?.paradox.startsWith('passed:')) this.each.add(s.id);
      else if (s.side) { const l = this.sides.get(s.id); if (l) l.push(s); else this.sides.set(s.id, [s]); }
    }
    this.lore = new Lore(world, place, drawn(place, world, cast));
    this.beyond = place.sites.filter((s) => s.form === 'waystone' && isHere(s)).flatMap((s) => this.lore.values(s.id, 'leads-to')).flatMap((v) => (typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as Readonly<Record<string, Val>>)['universe'] === 'string' ? [String((v as Readonly<Record<string, Val>>)['universe'])] : [])).sort(by).join(' + ');
    this.deeds = readDeeds(world);
    this.known = new Map([...this.deeds, TELL].map((d) => [d.id, d]));
    this.laws = this.deeds.filter(byItself);
    this.bears = new Uint8Array(place.sites.length);
    this.decks = Uint8Array.from(place.sites, (s) => (FORM.get(s.form)?.foot === 'deck' ? 1 : 0));
    this.horizon = dials.light > 0 ? Math.ceil((g.n * g.cell * 1.4143) / dials.light) + 8 : 0;

    const things: SimState['things'] = Object.create(null) as SimState['things'], hands = new Map<Id, Id>(), roles = new Map(cast.map((m) => [m.who, m]));
    for (const s of place.sites) { const h = s.params['carried-by']; if (typeof h === 'string' && this.bodyOf.has(h) && !hands.has(s.id)) hands.set(s.id, h); }
    for (const id of [...this.bodyOf.keys()].sort(by)) for (const v of this.lore.values(id, 'carrying')) { const x = entryOf(v); if (x !== null && !hands.has(x)) hands.set(x, id); }
    for (const m of cast) for (const x of m.carries ?? []) hands.set(x, m.who);
    for (const s of place.sites) if (isHere(s) && !hands.has(s.id)) things[s.id] = [s.at[0], s.at[1], s.at[2], s.turn];
    const did: SimState['did'] = Object.create(null) as SimState['did'];
    for (const id of [...this.driven].sort(by)) did[id] = [...new Set(roles.get(id)?.did ?? [])].sort(by);
    const worn: SimState['worn'] = Object.create(null) as SimState['worn'];
    for (const v of this.lore.values(place.id, 'worn')) {
      const cells = typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Readonly<Record<string, Val>>)['cells'] : undefined;
      if (Array.isArray(cells)) for (const c of (cells as readonly Val[]).slice(0, 4000)) if (Array.isArray(c)) { const [x, z, n] = c as readonly Val[]; if (typeof x === 'number' && typeof z === 'number' && typeof n === 'number') { const k = track(Math.round(x * 1000), Math.round(z * 1000)); worn[k] = Math.min(400, (worn[k] ?? 0) + Math.max(0, Math.floor(n))); } }
    }
    this.state = {
      tick: clock, seed: place.seed,
      beings: [...this.bodyOf.values()].sort((a, b) => by(a.id, b.id)).map((b): SimBeing => {
        const at = roles.get(b.id)?.at ?? b.at;
        return { id: b.id, x: whole(at[0], 1e6), y: whole(at[1], 1e6), z: whole(at[2], 1e6), turn: b.turn, act: 'still', busy: 0, deed: null, on: null, path: [], vx: 0, vz: 0, push: null, carries: [...hands].filter(([, h]) => h === b.id).map(([x]) => x).sort(by) };
      }),
      things, facts: Object.create(null) as SimState['facts'], worn, touched: [], did, tried: Object.create(null) as SimState['tried'], trail: Object.create(null) as SimState['trail'], was: [],
    };
    this.water();
    this.scene = this.makeScene();
    this.weigh();
    for (const b of this.state.beings) b.y = this.floor(b.x, b.z);
    // Whoever comes in where nobody has said which way it is looked at from there looks toward what they came for, or toward the way to it.
    if (place.facing === undefined) for (const m of cast) if (m.driver !== 'rule' && m.at === undefined && !place.beings.some((x) => x.id === m.who)) {
      const b = this.being(m.who), to = idOf(this.left(m.who)[0]?.at), way = to === null ? null : this.now(to) ?? ((h): V3 | null => (h === null || h === place.id ? null : wayTo(place, world, h)?.at ?? null))(placeOf(world, to));
      if (b && way && (way[0] !== b.x || way[2] !== b.z)) b.turn = bearing(way[0] - b.x, way[2] - b.z);
    }
    if (dials.light > 0) this.trace(true);
    ledgers.set(this, { entries: this.entries, feet: this.feet, first: (s, p) => (p === 'carrying' ? this.held(s, hands) : this.lore.values(s, p)) });
  }
  /** See standWith. The state object stays the one it was, since whoever looks at a run holds on to it. */
  follow(o: Run): void {
    const from = o.state, to = this.state;
    to.tick = from.tick;
    to.beings = from.beings.map((b) => ({ ...b, path: [...b.path] }));
    to.things = copied(from.things, (t) => [...t]);
    to.facts = copied(from.facts, (f) => copied(f));
    to.worn = copied(from.worn); to.touched = [...from.touched]; to.did = copied(from.did, (l) => [...l]); to.tried = copied(from.tried);
    to.trail = copied(from.trail, (l) => [...l]); to.was = [...from.was];
    followed(this.log, o.log); followed(this.entries, o.entries);
    this.feet.clear();
    for (const [k, n] of o.feet) this.feet.set(k, n);
    this.sets = [...o.sets]; this.events = []; this.views.clear();
    this.bears.set(o.bears); this.stale = o.stale;
    this.water();
  }
  private held(who: Id, hands: ReadonlyMap<Id, Id>): readonly Val[] { return [...hands].filter(([, h]) => h === who).map(([x]) => x).sort(by).map((ref) => ({ ref })); }

  // ── the clock ─────────────────────────────────────────────────────────────────────────

  private water(): void {
    const { ground: g, dials } = this.place;
    const { y, high } = seaAt(g, dials, this.state.tick);
    this.sea = y; this.tideHigh = high;
    this.risen = g.sea === DRY ? 0 : this.sea - g.sea;
  }
  private seaThen(tick: number): number { return seaAt(this.place.ground, this.place.dials, tick).y; }
  /** The hour at the first tick, in thousandths of a day: what the lore says, unless something done here has moved it since. */
  private get dawned(): number { const f = this.state.facts, v = (f[this.place.id]?.['hour'] ?? f[WORLD]?.['hour'])?.[0]; return typeof v === 'number' ? (((Math.round((v * 1000) / 24) % 1000) + 1000) % 1000) : this.place.dials.hour; }
  /** Where in its day a tick falls, in ticks from midnight. */
  private inDay(tick: number): number { const { day } = this.place.dials; return (tick + Math.floor((this.dawned * day) / 1000)) % day; }
  private get hour(): number { const { day } = this.place.dials; return day === 0 ? this.dawned : Math.floor((this.inDay(this.state.tick) * 1000) / day); }
  /** The hour as somebody looking on has it, 0 to 1000: `ahead` ticks from now, with the part of a tick. */
  hourAt(ahead = 0): number { const { day } = this.place.dials; return day === 0 ? this.dawned : ((((this.state.tick + ahead + Math.floor((this.dawned * day) / 1000)) % day) + day) % day) * 1000 / day; }
  /** Ticks until a law next acts by itself, or null. */
  private until(d: Deed, tick: number): number | null {
    const { day, tide, tidePeriod: n } = this.place.dials, ahead = (now: number, at: number, all: number): number => ((at - now - 1 + 2 * all) % all) + 1;
    if (d.every !== undefined) return d.every - (tick % d.every);
    if (d.each === 'high' || d.each === 'low') return tide === 0 ? null : ahead(tick % n, d.each === 'high' ? n >> 1 : 0, n);
    return day === 0 ? null : ahead(this.inDay(tick), Math.floor((day * (d.each === 'dawn' ? 1 : 3)) / 4), day);
  }
  /** Whether enough has gone by for a mind to do a thing again: a day, or a high water. */
  private rested(since: number): boolean {
    const { day, tide, tidePeriod: n } = this.place.dials, now = this.state.tick, highs = (t: number): number => Math.floor((t + n - (n >> 1)) / n);
    return now - since >= (day || 600 * TICKS) || (tide > 0 && highs(now) > highs(since));
  }

  // ── what is so ────────────────────────────────────────────────────────────────────────

  private values(s: Id, p: string): readonly Val[] {
    if (p === 'carrying') { const b = this.being(s); return b ? b.carries.map((ref) => ({ ref })) : this.lore.values(s, p); }
    if (p === 'did') return this.state.did[s] ?? NONE;
    return this.state.facts[s]?.[p] ?? this.lore.values(s, p);
  }
  private being(id: Id): SimBeing | undefined { const l = this.state.beings; let lo = 0, hi = l.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1, b = l[m] as SimBeing; if (b.id === id) return b; if (b.id < id) lo = m + 1; else hi = m - 1; } return undefined; }
  private subjects(p: string): readonly Id[] {
    if (p === 'carrying') return this.state.beings.map((b) => b.id);
    const { facts } = this.state, more = Object.keys(facts).filter((s) => facts[s]?.[p] !== undefined && !this.lore.subjects(p).includes(s)), all = more.length === 0 ? this.lore.subjects(p) : [...this.lore.subjects(p), ...more].sort(by);
    return Object.keys(facts).some((s) => facts[s]?.[GONE]) ? all.filter((s) => !facts[s]?.[GONE]) : all;
  }
  /** What it is called in the middle of a sentence. */
  private readonly name = (id: Id): string => this.called(id).replace(/^(?:An?|The) (?=\S)/, (a) => a.toLowerCase());
  private readonly called = (id: Id): string => { const v = this.values(id, 'name')[0]; return typeof v === 'string' ? v : this.place.exits.find((e) => e.to === id)?.name ?? this.world.text(id, 'name', readable(id)); };
  /** How a dial stands now. What has come about here goes before what has come about for the whole world, and a place that has a word of its own keeps it, as it will when it is next walked in. */
  private dial(p: 'firm' | 'word'): number {
    const f = this.state.facts, v = (f[this.place.id]?.[p] ?? (f[WORLD]?.[p] === undefined || this.world.get(this.place.id, p) !== undefined ? undefined : f[WORLD][p]))?.[0];
    return typeof v === 'number' ? amount(v, 1, 0, 1000, 0) : this.place.dials[p];
  }
  private word(who: Id, own: readonly Val[]): number { const v = own[0]; return typeof v === 'number' ? v : this.dial('word'); }
  private names(id: Id): number { return this.count(this.values(id, 'vouched')); }
  /** Whether somebody is one whom nobody has met yet, in the eyes of this world: whatever they swear to, their name does not count. */
  private unmet(who: Id | null): boolean { return who !== null && this.values(who, 'state')[0] === 'unmet'; }
  /** How many have sworn, each counted once. Someone nobody has met has no name to give. */
  private count(vs: readonly Val[]): number { let n = 0; const had = new Set<Id | null>(); for (const v of vs) { const who = idOf(v); if (had.has(who)) continue; had.add(who); if (!this.unmet(who)) n++; } return n; }
  private readonly accounts = (id: Id): readonly Account[] => {
    const l = this.sides.get(id);
    if (!l || l.length < 2) return [];
    const p = this.world.paradoxes.find((x) => x.id === l[0]?.side?.paradox);
    return l.map((s) => ({ key: p?.facts[s.side?.i ?? 0] ?? `${s.side?.i ?? 0}`, says: s.side?.says ?? inWords(s, l), now: !s.side?.out }));
  };
  private readonly dispute = (id: Id): string | null => this.sides.get(id)?.[0]?.side?.paradox ?? null;

  /** Where something is now: a being, a thing standing or lying, whoever has it in hand, or a way out. */
  private now(id: Id): Pose | null {
    const b = this.being(id);
    if (b) return [b.x, b.y, b.z, b.turn, ACTS.indexOf(b.act)];
    const t = this.state.things[id];
    if (t) return [t[0], t[1], t[2], t[3], 0];
    const h = this.state.beings.find((x) => x.carries.includes(id));
    if (h) return [h.x, h.y, h.z, h.turn, 0];
    const e = this.place.exits.find((x) => x.to === id);
    return e ? [e.at[0], e.at[1], e.at[2], 0, 0] : null;
  }
  /** The ground a body covers, wherever it is seen to stand. A person covers a point. */
  private extent(id: Id, at: Pose): Outline {
    const s = this.siteOf.get(id);
    if (!s || !this.state.things[id]) return { x: at[0], z: at[2], turn: 0, r: 1, hw: 0, hd: 0, hollow: 0 };
    if (at[0] !== s.at[0] || at[2] !== s.at[2] || at[3] !== s.turn) return outline({ ...s, at: [at[0], at[1], at[2]], turn: at[3] });
    const had = this.plans.get(id), o = had ?? outline(s);
    if (!had) this.plans.set(id, o);
    return o;
  }
  private readonly distance = (a: Id, b: Id): number | null => {
    const p = this.now(a), q = this.now(b);
    if (!p || !q) return null;
    return Math.min(away(this.extent(b, q), p[0], p[2]), away(this.extent(a, p), q[0], q[2]));
  };
  /** Metres to an account's own body, which stands where that account has it. */
  private toSide(who: Id, on: Id, key: string): number | null {
    const l = this.sides.get(on) ?? [], i = this.accounts(on).findIndex((a) => a.key === key), s = l[i], b = this.being(who);
    return s && b ? away(outline(s), b.x, b.z) : null;
  }
  private readonly sheltered = (id: Id): boolean => {
    const p = this.now(id);
    if (!p) return false;
    this.weigh();
    return this.place.sites.some((s, i) => s.id !== id && s.params['roof'] === true && this.bears[i] === 1 && away(outline(s), p[0], p[2]) === 0);
  };
  private makeScene(): Scene {
    const hour = (): number => this.hour, high = (): boolean => this.tideHigh, firm = (): number => this.dial('firm');
    return {
      state: this.state, world: this.world, get hour() { return hour(); }, get tideHigh() { return high(); }, get firm() { return firm(); },
      values: (s, p) => this.values(s, p), subjects: (p) => this.subjects(p), distance: this.distance, sheltered: this.sheltered, name: this.name,
      word: (w) => this.word(w, this.values(w, 'word')), accounts: this.accounts, dispute: this.dispute, exit: (id) => this.place.exits.find((e) => e.to === id),
      lay: (who) => {
        const b = this.being(who), p = b ? [b.x, b.z] as const : ((): readonly [number, number] => { const n = this.now(who); return n ? [n[0], n[2]] : [this.place.start[0], this.place.start[2]]; })();
        const [x, z] = b ? toWorld({ x: b.x, z: b.z, turn: b.turn }, 0, -600) : p, clear = canStep(this.place.ground, p[0], p[1], x, z, this.sea, this.bear);
        return clear ? [x, this.floor(x, z), z, b?.turn ?? 0] : [p[0], this.floor(p[0], p[1]), p[1], b?.turn ?? 0];
      },
      changing: (s, p, before) => {
        this.views.delete(s);
        this.sets.push([s, p, before]);
        if (this.horizon > 0) this.state.was.push([this.state.tick, s, p, [...before]]);
        if (p === 'vouched' || p === 'firm' || p === GONE || (p === 'state' && this.bodyOf.has(s))) this.stale = true;
      },
      moved: (id) => {
        this.stale = true;
        this.sets.push([id, 'at']);
        const t = this.state.things[id];
        if (t) t[1] = this.floor(t[0], t[2]);
        if (this.horizon > 0) this.trace(false, id);
      },
      hourAs: (h) => { const { day } = this.place.dials, gone = day === 0 ? 0 : ((this.state.tick % day) * 24_000) / day, then = Math.round(h * 1000 - gone); return (((then % 24_000) + 24_000) % 24_000) / 1000; },
    };
  }

  // ── what holds ────────────────────────────────────────────────────────────────────────

  /** Works out again what bears weight, when a name has been given or taken since. */
  private weigh(): void {
    if (!this.stale) return;
    this.stale = false;
    const need = this.dial('firm');
    this.place.sites.forEach((s, i) => {
      const t = this.state.things[s.id], here = !s.side?.out && t !== undefined && t[0] === s.at[0] && t[2] === s.at[2];
      this.bears[i] = here && (need === 0 || s.params['mark-of'] !== undefined || this.names(s.id) >= need) ? 1 : 0;
    });
  }
  private readonly bear = (i: number): true | null => this.bears[i] === 1 || null;
  /** As it looks to feet: a deck short of names is stepped on like any other. */
  private readonly tread = (i: number): true | null => this.bears[i] === 1 || (this.decks[i] === 1 && this.state.things[this.place.sites[i]?.id ?? ''] !== undefined) || null;
  /** What would bear weight, going by what can be seen from where a being stands. */
  private seems(b: SimBeing): Firm {
    const need = this.dial('firm');
    if (this.horizon === 0 || need === 0) return this.bear;
    const seen = new Map<number, boolean>();
    return (i) => {
      const had = seen.get(i);
      if (had !== undefined) return had;
      const s = this.place.sites[i], as = s && this.seen(s.id, b.x, b.z), ok = s !== undefined && as != null && (s.params['mark-of'] !== undefined || this.count(as.facts['vouched'] ?? []) >= need);
      seen.set(i, ok);
      return ok;
    };
  }
  private floor(x: number, z: number): number { return heightAt(this.place.ground, x, z, this.bear); }
  private isOpen(x: number, z: number): boolean { return open(this.place.ground, x, z, this.sea, this.bear); }
  /** The nearest open ground that is out of the water, and not boards that would let go again. */
  private ashore(x: number, z: number): V3 {
    const g = this.place.ground, sound = (c: number): boolean => { const [a, b] = middle(g, c); return this.isOpen(a, b) && !this.gives(c); };
    let c = nearest(g, x, z, (k) => sound(k) && this.floor(...middle(g, k)) >= this.sea);
    if (c === -1) c = nearest(g, x, z, sound);
    const [a, b] = c === -1 ? [this.place.start[0], this.place.start[2]] : middle(g, c);
    return [a, this.floor(a, b), b];
  }

  // ── a tick ────────────────────────────────────────────────────────────────────────────

  /** Advances one tick. External intents only; rule-driven beings decide inside. */
  step(intents: readonly (readonly [Id, Intent])[] = []): SimEvent[] {
    const { state } = this, last = new Map<Id, Intent>();
    this.events = [];
    for (const [who, i] of intents) {
      if (!this.driven.has(who)) throw new Refusal('not-driven', `${this.name(who)} is not driven from outside in this run.`, 'Begin a run in which it is, or give the intent to whoever you do drive.');
      last.set(who, i);
    }
    const given = state.tick - this.clock;
    state.tick++;
    this.water();
    // Before the laws too: what one of them puts down lies on what bears now, whether or not anybody has looked since a name was given.
    this.weigh();
    this.enactLaws();
    this.weigh();
    for (const who of [...last.keys()].sort(by)) {
      const b = this.being(who), i = tidy(last.get(who) as Intent), was = JSON.stringify(b);
      if (!b) continue;
      // Even what is refused can break off what was being done, and then a replay needs to be told of it too.
      const took = this.heed(b, i, false) ?? (JSON.stringify(b) === was ? null : i);
      if (took) this.log.push([given, who, took]);
    }
    for (const b of state.beings) {
      if (this.driven.has(b.id)) continue;
      if (this.sleeps(b.id)) { if (b.act === 'walk' || b.act === 'deed') this.halt(b); continue; }
      const waits = this.waits(b); if (waits !== 'hears' && (state.tick + tag(b.id)) % THINK === 0) this.think(b, waits === 'held');
    }
    for (const b of state.beings) this.move(b);
    this.makeRoom();
    // Nobody is always first: who finishes ahead of whom at one tick goes round.
    const n = state.beings.length, from = n === 0 ? 0 : state.tick % n;
    for (let k = 0; k < n; k++) { const b = state.beings[(from + k) % n] as SimBeing; if (b.act === 'deed' && --b.busy <= 0) this.finish(b); }
    // Looked over at once by whoever has just come, so that nobody is told to do again what they have come from doing.
    if (state.tick % 4 === 0 || given === 0) for (const id of this.driven) this.notice(id);
    this.fade();
    if (this.horizon > 0) this.trace(false);
    return this.events;
  }
  /** Whether what it did is told to it, and not of it. */
  private you(id: Id): boolean { return this.driven.has(id) && (this.ear === undefined || this.ear === id); }
  private say(e: Omit<SimEvent, 'tick'>): void { this.events.push({ tick: this.state.tick, ...e }); }
  /** What was changed since the last time it was asked. */
  private changed(): Change[] { const s = this.sets; this.sets = []; return s; }
  private enter(who: Id, deed: Id, on: Id | null, uses: readonly (readonly [Id, string])[]): boolean {
    const sets = this.changed(), driven = this.driven.has(who), written = new Set<Id>(), d = this.known.get(deed);
    if (sets.length > 0 || driven) this.entries.push({ tick: this.state.tick, who, deed, on, driven, sets, uses });
    // Words that have just come to stand on something are what was done, and are shown as such. What a law writes by itself is told as what the law did.
    for (const [s, p, before] of d && byItself(d) ? [] : sets) {
      const v = p === 'bears' && !written.has(s) ? this.values(s, p)[0] : undefined;
      if (typeof v !== 'string' || v === '' || before?.[0] === v) continue;
      written.add(s);
      const text = plain(v, this.scene);
      this.say({ kind: 'bears', who, on: s, deed, text, ...(driven ? { hold: reading(text) } : {}) });
    }
    return sets.length > 0;
  }

  /** Every law that falls due, matched against things as they stood, and then enacted one after another. */
  private enactLaws(): void {
    const { tick } = this.state, due = this.laws.filter((d) => this.until(d, tick - 1) === 1);
    if (due.length === 0) return;
    const ids = this.present(), hits: { readonly d: Deed; readonly it: Id; readonly bind: Bind }[] = [];
    for (const d of due) {
      const all = [...d.on, ...d.when];
      for (const it of d.on.length === 0 ? [this.place.id] : ids) {
        const got = satisfy(all, { '?me': { ref: it }, '?it': { ref: it }, '?place': { ref: this.place.id } }, this.scene);
        if ('bind' in got && !unpaid(d.pays, got.bind, this.scene)) hits.push({ d, it, bind: got.bind });
      }
    }
    for (const { d, it, bind } of hits) {
      const out = enact([...d.pays, ...d.then], bind, this.scene, d.id).filter((e) => e.kind !== 'world');
      if (this.enter(it, d.id, null, [[d.id, 'does'], ...reliedOn([...d.on, ...d.when], bind)])) this.say({ kind: 'changed', who: it, deed: d.id, ...(d.then.every(unseen) || out.some((e) => e.kind === 'said') ? {} : { text: it === this.place.id ? `${d.name}.` : `${d.name}: ${this.name(it)}.` }) });
      this.events.push(...out);
    }
  }
  /** Everything that is here: standing, lying, walking or in hand. In id order. */
  private present(): Id[] { const { beings, things } = this.state; return [...beings.map((b) => b.id), ...Object.keys(things), ...beings.flatMap((b) => b.carries)].sort(by); }

  // ── intents ───────────────────────────────────────────────────────────────────────────

  /** Takes up an intent. Returns it, trimmed, when it changed anything; null when it was in force already or was refused. `mind`: a refusal is kept to itself. */
  private heed(b: SimBeing, i: Intent, mind: boolean): Intent | null {
    const no = (text: string, on?: Id, deed?: Id): null => { if (!mind) this.say({ kind: 'refused', who: b.id, ...(on === undefined ? {} : { on }), ...(deed === undefined ? {} : { deed }), text }); return null; };
    if (i.do === 'walk') {
      const x = whole(i.x, 100), z = whole(i.z, 100);
      if (x === 0 && z === 0) return this.heed(b, { do: 'stop' }, mind);
      if (b.push && b.push[0] === x && b.push[1] === z) return null;
      b.push = [x, z];
      if (b.act === 'fallen') return { do: 'walk', x, z };
      if (b.act === 'deed') { if (this.length(b) <= BRIEF) return { do: 'walk', x, z }; this.breakOff(b); }
      b.path = []; b.deed = null; b.on = null; b.busy = 0; b.act = 'walk';
      return { do: 'walk', x, z };
    }
    if (i.do === 'stop') {
      if (b.push === null && b.path.length === 0 && b.act !== 'deed' && !(b.act === 'walk' && b.deed !== null)) return null;
      b.push = null;
      if (b.act === 'fallen') return i;
      if (b.act === 'deed') { if (this.length(b) <= BRIEF) return i; this.breakOff(b); }
      b.path = []; b.deed = null; b.on = null; b.busy = 0;
      return { do: 'stop' };
    }
    if (i.do === 'look') {
      const at = this.now(i.on), did = this.state.did[b.id];
      if (!at) return no(this.missing(i.on), i.on, 'look');
      if (b.act === 'still' && i.on !== b.id) b.turn = bearing(at[0] - b.x, at[2] - b.z);
      if (!did || did.includes(`look:${i.on}`)) return mind ? i : null;
      this.record(b.id, 'look', i.on);
      this.enter(b.id, 'look', i.on, []);
      this.say({ kind: 'did', who: b.id, deed: 'look', on: i.on, text: `${this.you(b.id) ? 'You look' : `${cap(this.name(b.id))} looks`} closely at ${this.name(i.on)}.`, what: `Look closely at ${this.name(i.on)}` });
      return { do: 'look', on: i.on };
    }
    if (b.act === 'fallen') return no('You are down. In a moment you will be on your feet.');
    if (i.do === 'go') {
      const to = i.to, point = typeof to === 'string' ? null : [whole(to[0], 1e6), whole(to[1], 1e6)] as const, end = b.path[b.path.length - 1];
      if (b.act === 'walk' && b.push === null && b.deed === null && (point ? end !== undefined && b.on === null && end[0] === point[0] && end[1] === point[1] : b.on === to)) return null;
      const found = point ? this.way(b, point) : this.toBody(b, to as Id, null, 1500);
      if (typeof found === 'string') { if (!mind) this.say({ kind: 'blocked', who: b.id, ...(point ? {} : { on: to as Id }), text: found }); return null; }
      if (b.act === 'deed') this.breakOff(b);
      const aside = found.length === 0 ? this.beside(b, point ? null : to as Id, 1500) : null; if (aside) found.push(aside);
      if (found.length === 0) { const was = b.act === 'walk'; this.halt(b); if (!mind) this.say({ kind: 'arrived', who: b.id, ...(point ? {} : { on: to as Id }), text: point ? 'You are there.' : `You are beside ${this.name(to as Id)}.` }); return was ? { do: 'go', to } : null; }
      b.push = null; b.path = found; b.deed = null; b.on = point ? null : to as Id; b.busy = 0; b.act = 'walk';
      return { do: 'go', to: point ?? to };
    }
    const on = i.on ?? null, { base } = parseDeed(i.deed), d = this.known.get(base);
    if (!d || byItself(d) || (base === TELL.id && !mind)) return no(d && byItself(d) ? `${d.name} happens by itself. Nobody does it.` : 'Nobody here knows how to do that. Look at what is offered.', i.on, i.deed);
    if (b.deed === i.deed && b.on === on) return null;
    const it = on === null ? '' : this.name(on);
    if (on !== null && !this.now(on)) return no(this.missing(on), i.on, i.deed);
    const far = this.reachTo(b, i.deed, on), close = far === null || far <= d.reach * 1000;
    // Close by, or where light is quick, it knows at once. Else it goes there to find out.
    if (close || this.horizon === 0) {
      const t = this.trying(b, i.deed, on);
      if (!t) return no(on === null ? 'That is done to something. Choose what.' : `That is not something one does to ${it}. Look at what is offered there.`, i.on, i.deed);
      if ('need' in t) return no(t.need, i.on, i.deed);
    }
    const path = close || on === null ? [] : this.toBody(b, on, i.deed, d.reach * 1000);
    if (typeof path === 'string') return no(path, i.on, i.deed);
    if (b.act === 'deed') this.breakOff(b);
    b.push = null; b.deed = i.deed; b.on = on; b.path = path; b.busy = 0;
    if (close) this.begin(b); else b.act = 'walk';
    return { do: 'deed', deed: i.deed, ...(on === null ? {} : { on }) };
  }
  /** Why something is not here to be gone to. */
  private missing(id: Id): string { return notHere(this.world, this.place, id, this.state.facts[id]?.[GONE] !== undefined); }
  private length(b: SimBeing): number { return this.known.get(parseDeed(b.deed ?? '').base)?.takes ?? 0; }
  private breakOff(b: SimBeing): void {
    if (this.driven.has(b.id)) this.say({ kind: 'refused', who: b.id, ...(b.on === null ? {} : { on: b.on }), ...(b.deed === null ? {} : { deed: b.deed }), text: 'You leave it unfinished. Nothing was spent.' });
    this.halt(b);
  }
  private halt(b: SimBeing): void { b.path = []; b.deed = null; b.on = null; b.busy = 0; b.act = 'still'; b.vx = 0; b.vz = 0; }
  private trying(b: SimBeing, id: Id, on: Id | null): ReturnType<typeof attempt> { const { base, arg } = parseDeed(id), d = this.known.get(base); return d ? base === TELL.id ? { bind: {} } : attempt(d, arg, b.id, on, this.place.id, this.scene) : null; }
  /** mm from a being to what it would do a deed to. */
  private reachTo(b: SimBeing, id: Id, on: Id | null): number | null {
    if (on === null) return null;
    const { base, arg } = parseDeed(id);
    return base === 'vouch' && arg !== null ? this.toSide(b.id, on, arg) : this.distance(b.id, on);
  }
  private record(who: Id, what: string, on: Id | null): void { const l = this.state.did[who]; if (!l) return; for (const x of on === null ? [what] : [what, `${what}:${on}`]) if (!l.includes(x)) l.push(x); l.sort(by); this.state.did[who] = l; }

  /** Notes who was given what, so that it can be asked for again. */
  private hand(who: Id, what: Id | null, to: Id): void { const l = this.state.did[who], m = what === null ? '' : gave(what, to); if (l && m !== '' && m.length <= LIMITS.id * 2 && !l.includes(m)) this.state.did[who] = [...l, m].sort(by); }

  // ── finding the way ───────────────────────────────────────────────────────────────────

  /**
   * The ground as somebody would plan a way over it, and which cells they can get to from where they are. Boards that would let go are in the way: one can
   * neither cross on them nor climb through them. Which ground hangs together is worked out once for each level of the water, a hand's breadth at a time and
   * always on the wet side, and for each set of sites that bear: so many people can look for a way in the same breath.
   */
  private walkable(b: SimBeing, sea: number, firm: Firm): { readonly g: Ground; readonly firm: (i: number) => boolean; readonly can: (c: number) => boolean } {
    const all = this.place.ground, { n } = all, from = cellAt(all, b.x, b.z), high = sea === DRY ? DRY : Math.ceil(sea / 50) * 50;
    let key = `${high} `;
    for (let i = 0; i < this.place.sites.length; i++) key += firm(i) ? '1' : '0';
    let land = this.lands.get(key);
    if (!land) {
      const kind = Uint8Array.from(all.kind), loose = new Set<number>(), bears = this.place.sites.map((_, i) => firm(i) === true);
      for (let c = 0; c < kind.length; c++) {
        const i = all.owner[c] ?? -1, low = all.base[c] ?? 0;
        if (kind[c] === 3 && !bears[i] && ((all.y[c] ?? 0) - low > 400 || high - low > WADE)) { kind[c] = 2; loose.add(i); }
      }
      const g: Ground = loose.size === 0 ? all : { ...all, kind }, holds = (i: number): boolean => bears[i] === true || loose.has(i), parts = new Int32Array(n * n), stack: number[] = [];
      let part = 0;
      for (let c = 0; c < parts.length; c++) {
        if (parts[c] !== 0 || !open(g, ...middle(g, c), high, holds)) continue;
        parts[c] = ++part;
        stack.push(c);
        while (stack.length > 0) {
          const k = stack.pop() as number, i = k % n, [x, z] = middle(g, k);
          if (i > 0 && parts[k - 1] === 0 && canStep(g, x, z, x - g.cell, z, high, holds)) { parts[k - 1] = part; stack.push(k - 1); }
          if (i < n - 1 && parts[k + 1] === 0 && canStep(g, x, z, x + g.cell, z, high, holds)) { parts[k + 1] = part; stack.push(k + 1); }
          if (k >= n && parts[k - n] === 0 && canStep(g, x, z, x, z - g.cell, high, holds)) { parts[k - n] = part; stack.push(k - n); }
          if (k < n * n - n && parts[k + n] === 0 && canStep(g, x, z, x, z + g.cell, high, holds)) { parts[k + n] = part; stack.push(k + n); }
        }
      }
      land = { g, firm: holds, parts };
      if (this.lands.size >= 6) this.lands.delete(this.lands.keys().next().value as string);
      this.lands.set(key, land);
    }
    const { g, firm: holds, parts } = land, mine = parts[from] ?? 0;
    if (mine !== 0) return { g, firm: holds, can: (c) => parts[c] === mine };
    // Somewhere no one should be standing: whatever can be stepped onto from here.
    const can = reach(g, from, sea, holds);
    return { g, firm: holds, can: (c) => can[c] === 1 };
  }
  /** A way to a point, or why there is none. */
  private way(b: SimBeing, to: readonly [number, number]): (readonly [number, number])[] | string {
    const g = this.place.ground, from: V3 = [b.x, b.y, b.z], firm = this.seems(b), x = to[0], z = to[1];
    if (cellAt(g, x, z) === -1) return 'That is past the edge of this place. Look for a way out of it.';
    if (dist(b.x, b.z, x, z) < 200) return [];
    const near = (sea: number, f: Firm): (readonly [number, number])[] | null => {
      const { g: land, firm: holds, can } = this.walkable(b, sea, f), end = cellAt(g, x, z);
      if (can(end)) return route(land, from, [x, 0, z], 0, sea, holds, f !== this.tread, this.state.worn);
      // As near to it as there is ground to stand on.
      const c = nearest(g, x, z, can);
      if (c === -1) return null;
      const [a, d] = middle(g, c);
      return dist(a, d, x, z) <= 4000 ? route(land, from, [a, 0, d], 0, sea, holds, f !== this.tread, this.state.worn) : null;
    };
    // Whoever is told to stand on boards that will not hold sets foot on them, and is shown. Nobody is led over such boards on the way to somewhere else.
    const onto = this.driven.has(b.id) ? this.onto(b, x, z) : null;
    if (onto) return onto;
    const straight = near(this.sea, firm);
    if (straight) return straight;
    // Whoever drives it may set foot on a thing that will not hold. Those who live here know better.
    if (this.driven.has(b.id)) { const bold = near(this.sea, this.tread); if (bold) return bold; }
    if (this.risen > 0 && near(g.sea, firm)) return 'The water is over the way. Wait for it to fall, or go round.';
    return 'There is no way there on foot. Look for a bridge, or a door.';
  }
  /** The way to a spot on boards that would let go: to the nearest place where one can step onto them, and one step on. Null when it is no such spot. */
  private onto(b: SimBeing, x: number, z: number): (readonly [number, number])[] | null {
    const g = this.place.ground, end = cellAt(g, x, z), { n } = g; if (!this.gives(end)) return null;
    const { g: land, firm: holds, can } = this.walkable(b, this.sea, this.tread); let best: readonly [number, number] | null = null, far = Number.MAX_SAFE_INTEGER;
    for (let c = 0; c < g.kind.length; c++) {
      if (g.owner[c] !== g.owner[end] || !this.gives(c)) continue;
      const [cx, cz] = middle(g, c), d = dist(cx, cz, x, z); if (d >= far) continue;
      for (const k of [c - 1, c + 1, c - n, c + n]) { if (k < 0 || k >= n * n || !can(k)) continue; const [a, e] = middle(g, k); if (canStep(g, a, e, cx, cz, this.sea, this.tread)) { best = [k, c]; far = d; break; } }
    }
    if (!best) return null;
    const [from, on] = best, [a, d] = middle(g, from), path = route(land, [b.x, b.y, b.z], [a, 0, d], 0, this.sea, holds, false, this.state.worn);
    return path && [...path, middle(g, on), [x, z]];
  }
  /** A way to where something can be reached from, or why there is none. It is looked for where it appears to be. */
  private toBody(b: SimBeing, id: Id, deed: Id | null, reach: number): (readonly [number, number])[] | string {
    const { base, arg } = parseDeed(deed ?? ''), side = base === 'vouch' && arg !== null ? (this.sides.get(id) ?? [])[this.accounts(id).findIndex((a) => a.key === arg)] : undefined;
    const as = this.seen(id, b.x, b.z), at = this.now(id);
    if (!as && !at) return this.missing(id);
    const o = side ? outline(side) : this.extent(id, as ? [as.x, as.y, as.z, as.turn, 0] : at as Pose), body = o.r === 1, far = away(o, b.x, b.z), near = body ? Math.min(1200, reach) : Math.max(700, reach - 400);
    if (far <= near) return [];
    const g = this.place.ground, from: V3 = [b.x, b.y, b.z], firm = this.seems(b);
    // The side it is coming from, then the others: the near side of a wall may be shut in.
    const ways: (readonly [number, number])[] = [];
    if (o.r > 0) { const d = Math.max(1, dist(b.x, b.z, o.x, o.z)); for (const [c, s] of body ? [[1, 0]] as const : [[1, 0], [0, 1], [0, -1], [-1, 0]] as const) { const dx = b.x - o.x, dz = b.z - o.z; ways.push([o.x + Math.round((o.r * (dx * c - dz * s)) / d), o.z + Math.round((o.r * (dx * s + dz * c)) / d)]); } }
    else {
      const c = cos1024(o.turn), s = sin1024(o.turn), dx = b.x - o.x, dz = b.z - o.z, lx = Math.round((dx * c + dz * s) / 1000), lz = Math.round((dz * c - dx * s) / 1000), hold = (v: number, m: number): number => Math.min(m, Math.max(-m, v));
      ways.push(toWorld(o, hold(lx, o.hw), hold(lz, o.hd)), toWorld(o, 0, -o.hd), toWorld(o, 0, o.hd), toWorld(o, o.hw, 0), toWorld(o, -o.hw, 0));
    }
    /** A way to the first of these sides that can be got within reach of. */
    const shore = (sea: number, f: Firm): (readonly [number, number])[] | null => {
      const { g: land, firm: holds, can } = this.walkable(b, sea, f), k = Math.ceil(near / g.cell);
      const to = ways.find(([x, z]) => {
        for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const c = cellAt(g, x + i * g.cell, z + j * g.cell); if (c === -1 || !can(c)) continue; const [a, d] = middle(g, c); if (dist(a, d, x, z) <= near) return true; }
        return false;
      });
      return to ? route(land, from, [to[0], 0, to[1]], near, sea, holds, f !== this.tread, this.state.worn) : null;
    };
    for (const f of this.driven.has(b.id) ? [firm, this.tread] : [firm]) { const r = shore(this.sea, f); if (r) return r; }
    if (this.risen > 0 && shore(g.sea, firm)) return `The water is over the way to ${this.name(id)}. Wait for it to fall.`;
    return `There is no way to ${this.name(id)} on foot. Look for a bridge, or a door.`;
  }

  // ── feet ──────────────────────────────────────────────────────────────────────────────

  private move(b: SimBeing): void {
    const g = this.place.ground;
    if (b.act === 'fallen') { if (--b.busy > 0) return; const [x, y, z] = this.ashore(b.x, b.z); b.x = x; b.y = y; b.z = z; b.act = b.push ? 'walk' : 'still'; b.busy = 0; if (this.driven.has(b.id)) this.say({ kind: 'arrived', who: b.id, text: 'You are on your feet again, on firm ground.' }); return; }
    const flies = this.bodyOf.get(b.id)?.form === 'bird' || this.bodyOf.get(b.id)?.form === 'motes';
    if (!flies && !this.stands(b)) return;
    if (b.act === 'deed') { if (b.on !== null && b.on !== b.id) this.face(b, b.on); return; }
    if (b.act !== 'walk' && b.vx === 0 && b.vz === 0) return;
    const driven = this.driven.has(b.id), wet = Math.max(0, Math.min(WADE, this.sea - b.y)), wade = (n: number): number => (flies ? n : Math.max(20, Math.floor((n * (1000 - wet)) / 1000)));
    const x0 = b.x, z0 = b.z;
    if (b.path.length > 0) {
      const [tx, tz] = b.path[0] as readonly [number, number], d = dist(b.x, b.z, tx, tz), last = b.path.length === 1, most = driven ? RUN : b.deed !== null || b.on !== null ? this.bodyOf.get(b.id)?.pace ?? STROLL : STROLL;
      const cap = wade(last ? Math.min(most, Math.max(40, Math.floor((d * 2) / 5))) : most), v = Math.min(cap, isqrt(b.vx * b.vx + b.vz * b.vz) + GAIN);
      if (d <= v) { if (flies || this.fits(b.x, b.z, tx, tz)) { b.x = tx; b.z = tz; } b.path.shift(); b.busy = b.path.length > 0 ? 0 : b.busy; b.vx = d === 0 ? 0 : Math.round(((tx - x0) * v) / d); b.vz = d === 0 ? 0 : Math.round(((tz - z0) * v) / d); }
      else {
        const dx = Math.round(((tx - b.x) * v) / d), dz = Math.round(((tz - b.z) * v) / d);
        // The way was looked at when it was found, so it is kept to. Only what has come to stand in it since is gone along.
        if (flies || canStep(g, b.x, b.z, b.x + dx, b.z + dz, this.sea, this.tread)) { b.x += dx; b.z += dz; b.vx = dx; b.vz = dz; } else this.slide(b, dx, dz, bearing(tx - b.x, tz - b.z));
        // Held up again this very tick, and often enough by now: look for another way.
        if (d - dist(b.x, b.z, tx, tz) < Math.max(4, v >> 2) && ++b.busy % STUCK === 0 && !flies) this.reroute(b);
      }
      if (b.act === 'walk' && b.path.length === 0) this.reached(b);
    } else {
      // Pushed along: gather speed toward where the push points, lose it faster than it was gained.
      const [px, pz] = b.push ?? [0, 0], m = isqrt(px * px + pz * pz), full = wade(RUN), tx = m > 100 ? Math.round((px * full) / m) : Math.trunc((px * full) / 100), tz = m > 100 ? Math.round((pz * full) / m) : Math.trunc((pz * full) / 100);
      const ax = tx - b.vx, az = tz - b.vz, a = isqrt(ax * ax + az * az), most = tx * tx + tz * tz >= b.vx * b.vx + b.vz * b.vz ? GAIN : LOSE;
      const vx = a <= most ? tx : b.vx + Math.round((ax * most) / a), vz = a <= most ? tz : b.vz + Math.round((az * most) / a);
      if (vx !== 0 || vz !== 0) this.slide(b, vx, vz, tx === 0 && tz === 0 ? bearing(vx, vz) : bearing(tx, tz)); else { b.vx = 0; b.vz = 0; }
      if (b.push === null && b.vx === 0 && b.vz === 0) b.act = 'still';
    }
    if (b.x !== x0 || b.z !== z0) this.turn(b, bearing(b.x - x0, b.z - z0)); else if (b.push) this.turn(b, bearing(b.push[0], b.push[1]));
    if (flies) { b.y = Math.max(this.sea, this.floor(b.x, b.z)); return; }
    this.tracks(b, x0, z0);
    // A deck short of names lets go of whoever steps on it, unless the ground is just beneath.
    const c = cellAt(g, b.x, b.z), i = c === -1 ? -1 : g.owner[c] ?? -1;
    if (c !== -1 && this.gives(c)) { this.fall(b, i); return; }
    b.y = this.floor(b.x, b.z);
  }
  /** Whether a cell is boards that will not hold, with a drop or deep water under them. */
  private gives(c: number): boolean { const g = this.place.ground, low = g.base[c] ?? 0; return g.kind[c] === 3 && this.bears[g.owner[c] ?? -1] !== 1 && ((g.y[c] ?? 0) - low > 400 || this.sea - low > WADE); }
  private tracks(b: SimBeing, x0: number, z0: number): void {
    const k = track(b.x, b.z);
    if (k === track(x0, z0)) return;
    this.state.worn[k] = Math.min(400, (this.state.worn[k] ?? 0) + 1);
    this.feet.set(k, (this.feet.get(k) ?? 0) + 1);
  }
  private fade(): void {
    const { fade } = this.place.dials, { worn, tick, tried } = this.state;
    if (fade > 0 && tick % fade === 0) for (const k of Object.keys(worn)) { const n = (worn[k] ?? 0) - 1; if (n > 0) worn[k] = n; else delete worn[k]; }
    if (tick % 1200 === 0) for (const k of Object.keys(tried)) if (!k.includes('|line:') && this.rested(tried[k] ?? 0)) delete tried[k];
  }
  private turn(b: SimBeing, to: number): void { const d = ((to - b.turn + 1536) & 1023) - 512, k = Math.min(TURN, Math.max(6, Math.abs(d) >> 1)); b.turn = Math.abs(d) <= k ? to : (b.turn + (d > 0 ? k : -k)) & 1023; }
  private face(b: SimBeing, id: Id): void { const p = this.now(id); if (p && (p[0] !== b.x || p[2] !== b.z)) this.turn(b, bearing(p[0] - b.x, p[2] - b.z)); }

  /** Whether a walker may go from one point to another nearby and keep a little room on every side. */
  private fits(ax: number, az: number, bx: number, bz: number): boolean {
    const g = this.place.ground, f = this.tread, { sea } = this;
    if (!canStep(g, ax, az, bx, bz, sea, f)) return false;
    // Room it does not have where it stands is not asked for where it goes, or it could never leave.
    for (const [dx, dz] of [[GIRTH, 0], [-GIRTH, 0], [0, GIRTH], [0, -GIRTH]] as const) if (!open(g, bx + dx, bz + dz, sea, f) && open(g, ax + dx, az + dz, sea, f)) return false;
    return true;
  }
  /** Whether the way ahead is clear for so many mm. */
  private clear(b: SimBeing, a: number, s: number, most = AHEAD): boolean {
    let x = b.x, z = b.z;
    for (let far = Math.max(1, s); ; far = Math.min(most, far + 210)) {
      const nx = b.x + Math.round((far * sin1024(a)) / 1000), nz = b.z - Math.round((far * cos1024(a)) / 1000);
      if (!this.fits(x, z, nx, nz)) return false;
      if (far >= most) return true;
      x = nx; z = nz;
    }
  }
  /** The way the face of whatever stands ahead runs, and which side of it is out: both in 1024ths of a turn. Null when it is water or a drop. */
  private facing(b: SimBeing, aim: number): { readonly along: number; readonly out: number } | null {
    const g = this.place.ground, sx = sin1024(aim), sz = -cos1024(aim);
    for (let far = 100; far <= WARY; far += 100) for (const side of [0, GIRTH, -GIRTH]) {
      const c = cellAt(g, b.x + Math.round((far * sx - side * sz) / 1000), b.z + Math.round((far * sz + side * sx) / 1000)), s = c === -1 || g.kind[c] !== 2 || !this.tread(g.owner[c] ?? -1) ? undefined : this.place.sites[g.owner[c] ?? -1];
      if (!s) continue;
      const o = outline(s), dx = b.x - o.x, dz = b.z - o.z;
      if (o.r > 0) { const out = bearing(dx, dz); return { along: (out + 256) & 1023, out: o.hollow > 0 && dist(0, 0, dx, dz) < o.r ? (out + 512) & 1023 : out }; }
      const [lx, lz] = within(o, dx, dz), ex = Math.abs(lx) - o.hw, ez = Math.abs(lz) - o.hd, between = ex < 0 && ez < 0 && FORM.get(s.form)?.foot === 'gate';
      // Between the posts of a gate there is only through.
      if (ex > ez || between) return { along: o.turn & 1023, out: (o.turn + ((lx < 0) === between ? 256 : 768)) & 1023 };
      return { along: (o.turn + 256) & 1023, out: (o.turn + (lz < 0 ? 0 : 512)) & 1023 };
    }
    return null;
  }
  /** Goes as asked, or along whatever is in the way. `aim` is where it means to go, which its speed has not always caught up with. */
  private slide(b: SimBeing, dx: number, dz: number, aim: number): void {
    const s = isqrt(dx * dx + dz * dz), a = bearing(dx, dz), x0 = b.x, z0 = b.z, off = (p: number, q: number): number => ((p - q + 1536) & 1023) - 512;
    const go = (x: number, z: number): void => { b.x = x; b.z = z; b.vx = x - x0; b.vz = z - z0; };
    const step = (w: number, v: number): readonly [number, number] => [x0 + Math.round((v * sin1024(w)) / 1000), z0 - Math.round((v * cos1024(w)) / 1000)];
    // Once it is going along something it keeps along it, and does not turn into every nook.
    const lead = b.vx === 0 && b.vz === 0 ? 0 : off(bearing(b.vx, b.vz), aim), sliding = Math.abs(lead) > 20;
    if (this.clear(b, a, s) && (!sliding || this.clear(b, aim, s, WARY))) { go(x0 + dx, z0 + dz); return; }
    const wall = this.facing(b, aim);
    if (wall) {
      const d = off(wall.along, aim), way = Math.abs(d) > 256 || (Math.abs(d) === 256 && lead * d < 0) ? (wall.along + 512) & 1023 : wall.along, turnOut = off(wall.out, way) < 0 ? -1 : 1, v = Math.floor((s * cos1024(off(way, a))) / 1000);
      // Pushed square on, a wall is a wall.
      if (v < 12) { if (this.clear(b, a, s)) go(x0 + dx, z0 + dz); else { b.vx = 0; b.vz = 0; } return; }
      // Looking ahead first; then with only room to stand; then out of whatever corner it has got into.
      for (const how of [0, 1, 2]) for (let k = 0; k <= 256; k += 16) {
        const w = (way + turnOut * k) & 1023, slow = Math.max(12, Math.floor((v * Math.max(600, cos1024(k))) / 1000)), [x, z] = step(w, slow);
        if (Math.abs(off(w, aim)) > 300) break;
        if (how === 0 ? this.clear(b, w, slow) : how === 1 ? this.fits(x0, z0, x, z) : canStep(this.place.ground, x0, z0, x, z, this.sea, this.tread)) { go(x, z); return; }
      }
    }
    // Which side to try first: the one it is already going along, so that it never wavers between two.
    const first = lead < 0 ? -1 : 1;
    for (const looking of [true, false]) {
      for (const [turned, keep] of ASIDE) for (const side of [first, -first]) {
        const w = (a + side * turned) & 1023, v = Math.floor((s * keep) / 1000), [x, z] = step(w, v);
        if (v > 0 && (looking ? this.clear(b, w, v) : this.fits(x0, z0, x, z))) { go(x, z); return; }
      }
      if (looking && this.fits(x0, z0, x0 + dx, z0 + dz)) { go(x0 + dx, z0 + dz); return; }
    }
    b.vx = 0; b.vz = 0;
  }
  /** Whether a being can stand where it is. The sea lifts it off, a wall that has come to be puts it out, and a deck that has let go drops it. */
  private stands(b: SimBeing): boolean {
    const g = this.place.ground, c = cellAt(g, b.x, b.z), i = c === -1 ? -1 : g.owner[c] ?? -1;
    if (c !== -1 && this.gives(c)) { this.fall(b, i); return false; }
    if (this.isOpen(b.x, b.z)) return true;
    if (c !== -1 && g.kind[c] === 2 && this.bears[i] === 1) {
      const near = nearest(g, b.x, b.z, (k) => { const [x, z] = middle(g, k); return this.isOpen(x, z); });
      if (near === -1) return true;
      const [x, z] = middle(g, near), d = dist(x, z, b.x, b.z), v = Math.min(d, 120);
      if (d > 0) { b.x += Math.round(((x - b.x) * v) / d); b.z += Math.round(((z - b.z) * v) / d); }
      b.y = this.floor(b.x, b.z);
      return false;
    }
    this.fall(b, null);
    return false;
  }
  private fall(b: SimBeing, site: number | null): void {
    const s = site === null ? undefined : this.place.sites[site], had = b.carries, edge = this.ashore(b.x, b.z), you = this.you(b.id), who = you ? 'You' : cap(this.name(b.id));
    if (b.act === 'deed' || b.deed !== null) { b.deed = null; b.on = null; }
    b.path = []; b.act = 'fallen'; b.busy = LIE; b.vx = 0; b.vz = 0;
    b.y = Math.max(this.sea - WADE, this.floor(b.x, b.z));
    if (had.length > 0) {
      this.scene.changing?.(b.id, 'carrying', this.values(b.id, 'carrying'));
      b.carries = [];
      touch(this.state, 'set', b.id, 'carrying');
      had.forEach((x, k) => { this.state.things[x] = [edge[0] + 250 * (k % 2), edge[1], edge[2] + 250 * (k >> 1), (k * 200) & 1023]; touch(this.state, 'set', x, 'at'); this.scene.moved?.(x); });
      this.enter(b.id, 'fall', s?.id ?? null, []);
    }
    const lost = had.length === 0 ? '' : ` ${cap(had.slice(0, 3).map(this.name).join(', '))} ${had.length > 1 ? 'lie' : 'lies'} at the edge.`, need = this.dial('firm');
    if (!s) { this.say({ kind: 'fell', who: b.id, text: `The water is over ${you ? 'your' : 'the'} waist here and carries ${you ? 'you' : who} in to dry ground.${lost} ${this.risen > 0 ? 'Wait for it to fall' : 'Look for a way over'}, or go round.` }); return; }
    const n = this.names(s.id), most = this.word(b.id, this.values(b.id, 'word')), on = sworn(b.id, this.scene), there = on.includes(s.id);
    this.record(b.id, 'fell', s.id);
    // What to do about it is what can be done: a name that is on something else has to come off that first. Where a story has its own use for that name, the advice is the story's, and not the other way about.
    const story = you ? askedOf(s.id, b.id, this.scene) : null, mend = there ? 'Ask somebody to stand behind it with you.' : story ? `Before you give it a name, see what “${story.name}” asks of you.` : most > 0 && on.length >= most ? `Take ${you ? 'your' : 'their'} name off ${this.name(on[0] as Id)} and give it here, or ask somebody to stand behind it.` : 'Stand behind it yourself, or ask somebody to.';
    this.say({ kind: 'fell', who: b.id, on: s.id, text: need > 0 && n < need ? `${cap(this.name(s.id))} has ${n === 0 ? 'no name behind it' : `${n} ${n === 1 ? 'name' : 'names'} of ${need}`}, so it did not hold ${you ? 'you' : who}. ${mend}${lost}` : `${cap(this.name(s.id))} is not there to hold ${you ? 'you' : who}. Look for another way over.${lost}` });
  }
  /** Looks for another way to the same end. Gives up, with a reason, when there have been enough of them. */
  private reroute(b: SimBeing): void {
    const end = b.path[b.path.length - 1] as readonly [number, number], found = b.on === null ? this.way(b, end) : this.toBody(b, b.on, b.deed, this.span(b));
    if (b.busy >= ENOUGH || typeof found === 'string') { this.giveUp(b, typeof found === 'string' ? found : 'Something is in the way, and there is no getting round it from here. Try from another side.'); return; }
    b.path = found;
  }
  private span(b: SimBeing): number { const d = b.deed === null ? undefined : this.known.get(parseDeed(b.deed).base); return d ? d.reach * 1000 : 1500; }
  private giveUp(b: SimBeing, text: string): void {
    if (this.driven.has(b.id)) this.say({ kind: 'blocked', who: b.id, ...(b.on === null ? {} : { on: b.on }), ...(b.deed === null ? {} : { deed: b.deed }), text });
    else this.rest(b, b.deed ?? 'go', b.on);
    this.halt(b);
  }
  /** The last step of a way has been taken. */
  private reached(b: SimBeing): void {
    const { on, deed } = b, far = on === null ? null : this.reachTo(b, deed ?? '', on);
    if (on !== null && far !== null && far > this.span(b)) {
      // It has moved on, or was never where it seemed to be.
      b.busy += 6;
      const again = b.busy >= ENOUGH ? 'It keeps moving away. Wait until it stands still.' : this.toBody(b, on, deed, this.span(b));
      if (typeof again === 'string') { this.giveUp(b, again); return; }
      if (again.length > 0) { b.path = again; return; }
      this.giveUp(b, `${cap(this.name(on))} is not where it seemed to be. What you saw was old light. Look again from here.`);
      return;
    }
    const aside = this.beside(b, on, this.span(b)); if (aside) { b.path = [aside]; return; }
    if (deed !== null) { b.vx = 0; b.vz = 0; this.begin(b); return; }
    this.halt(b);
    if (this.driven.has(b.id)) this.say({ kind: 'arrived', who: b.id, ...(on === null ? {} : { on }), text: on === null ? 'You are there.' : `You are beside ${this.name(on)}.` });
    else if (on !== null) this.face(b, on);
  }
  /** A spot a step to one side, where somebody who is driven stands already where this one has come to. From it, what this one came for is still within so many mm. Null where there is nobody, or no room. */
  private beside(b: SimBeing, on: Id | null, within: number): readonly [number, number] | null {
    if (!this.driven.has(b.id)) return null;
    const there = this.state.beings.filter((o) => o.id !== b.id && o.act !== 'walk' && this.driven.has(o.id)), taken = (x: number, z: number): boolean => there.some((o) => dist(o.x, o.z, x, z) < ROOM);
    if (!taken(b.x, b.z)) return null;
    const at = on === null ? null : this.now(on), o = on !== null && at ? this.extent(on, at) : null, to = at && (at[0] !== b.x || at[2] !== b.z) ? bearing(at[0] - b.x, at[2] - b.z) : b.turn;
    for (const far of BESIDE) for (const off of [256, 768, 320, 704, 192, 832, 512]) {
      const a = (to + off) & 1023, x = b.x + Math.round((far * sin1024(a)) / 1000), z = b.z - Math.round((far * cos1024(a)) / 1000);
      if (!taken(x, z) && !(o && away(o, x, z) > within) && this.clear(b, a, 1, far)) return [x, z];
    }
    return null;
  }
  /** Those who live here step aside for one another and for whoever comes. */
  private makeRoom(): void {
    const l = this.state.beings;
    for (let i = 0; i < l.length; i++) {
      const b = l[i] as SimBeing;
      if (b.act !== 'still' || this.driven.has(b.id) || this.sleeps(b.id)) continue;
      for (let k = 0; k < l.length; k++) {
        const o = l[k] as SimBeing, dx = b.x - o.x, dz = b.z - o.z;
        if (k === i || dx > 550 || dx < -550 || dz > 550 || dz < -550 || o.act === 'fallen' || (k > i && o.act === 'still' && !this.driven.has(o.id))) continue;
        const d = isqrt(dx * dx + dz * dz);
        if (d >= 550) continue;
        const a = d === 0 ? die(this.state.seed, 0x6173, 0, tag(b.id), 1024) : bearing(dx, dz), x = b.x + Math.round((30 * sin1024(a)) / 1000), z = b.z - Math.round((30 * cos1024(a)) / 1000);
        if (canStep(this.place.ground, b.x, b.z, x, z, this.sea, this.bear)) { b.x = x; b.z = z; b.y = this.floor(x, z); }
        break;
      }
    }
  }

  // ── deeds ─────────────────────────────────────────────────────────────────────────────

  private begin(b: SimBeing): void {
    const id = b.deed ?? '', t = this.trying(b, id, b.on), d = this.known.get(parseDeed(id).base);
    if (!d || !t || 'need' in t) { this.refuse(b, t && 'need' in t ? t.need : null); return; }
    b.act = 'deed'; b.busy = d.takes; b.path = [];
  }
  private refuse(b: SimBeing, need: string | null): void {
    const { on, deed } = b;
    if (this.driven.has(b.id)) this.say({ kind: 'refused', who: b.id, ...(on === null ? {} : { on }), ...(deed === null ? {} : { deed }), text: need ?? `${on === null ? 'It' : cap(this.name(on))} is not as it was. Look at it again.` });
    else this.rest(b, deed ?? '', on);
    this.halt(b);
  }
  private rest(b: SimBeing, deed: Id, on: Id | null): void { this.state.tried[`${b.id}|${deed}|${on ?? ''}`] = this.state.tick; }
  private finish(b: SimBeing): void {
    const id = b.deed ?? '', on = b.on, { base, arg } = parseDeed(id), d = this.known.get(base), t = this.trying(b, id, on);
    if (!d || !t || 'need' in t) { this.refuse(b, t && 'need' in t ? t.need : null); return; }
    const you = this.driven.has(b.id), { bind } = t, side = bind['?side'], other = base === 'vouch' && typeof side === 'string' && side !== '' && !this.accounts(on ?? '').some((a) => a.key === side && a.now);
    b.act = b.push ? 'walk' : 'still'; b.busy = 0; b.deed = null; b.on = null;
    if (base === TELL.id) { this.rest(b, base, on); this.speak(b, on); return; }
    if (base === 'talk' && on !== null) this.answer(b, on);
    else {
      const text = this.told(d, arg, bind, b.id, this.you(b.id)), what = phrase(d, arg, bind, this.scene);
      if (other && on !== null) { if (you) become(this.scene, b.id, SWORE, [...this.values(b.id, SWORE), `${on}|${side as string}`]); }
      if (base === 'unvouch' && on !== null) become(this.scene, b.id, SWORE, this.values(b.id, SWORE).filter((v) => !String(v).startsWith(`${on}|`)));
      const out = enact(other ? d.then.filter((e) => 'world' in e) : [...d.pays, ...d.then], bind, this.scene, id), heard = you ? out : out.filter((e) => e.kind !== 'world' && (e.kind !== 'said' || this.newly(b.id, e.text ?? '')));
      // Where the deed has words of its own, those are what is said of it. What it cost is said all the same.
      const owed = you ? owing(d, bind, (x) => this.name(x)) : '', news = [!OWN.includes(d) && out.some((e) => e.kind === 'said') ? '' : text, owed].filter(Boolean).join(' ');
      this.say({ kind: 'did', who: b.id, deed: id, ...(on === null ? {} : { on }), ...(news === '' ? {} : { text: news }), what });
      this.events.push(...heard);
      if (base === 'vouch' && you && on !== null) touch(this.state, 'vouched', on, typeof side === 'string' ? side : '');
    }
    const uses: (readonly [Id, string])[] = [...(this.lore.values(base, 'kind').length > 0 ? [[base, 'does'] as const] : []), ...reliedOn([...d.on, ...d.when], bind)];
    if (you) { if (base === 'hold' && on !== null) this.anew(b.id, on); if (base === 'unvouch' && on !== null) this.disown(b.id, on); this.record(b.id, base, on); if (base === 'give' && on !== null) this.hand(b.id, idOf(bind['?what']), on); for (const [s, p] of uses) touch(this.state, 'used', s, p); this.enter(b.id, id, on, uses); this.notice(b.id); }
    else { this.rest(b, id, on); this.enter(b.id, id, on, uses); }
  }
  /** What is said beforehand to whoever would lose a story by settling something now. Empty where nobody would. */
  private ends(on: Id, who: Id): string { const t = lostBySettling(on, who, this.place.id, this.world, this.state.did[who] ?? [], this.scene); return t ? ` ${losing(t)}` : ''; }
  /** What was done, said to whoever did it, or of them. A name given to the account that is not walked is counted among the names behind that one. */
  private told(d: Deed, arg: string | null, bind: Bind, who: Id, you: boolean): string {
    const it = idOf(bind['?it']), name = it === null ? '' : this.name(it), them = cap(this.name(who)), n = this.names(it ?? ''), need = this.dial('firm'), living = (x: Id | null): boolean => this.state.beings.some((b) => b.id === x), says = (x: Id): readonly [string, string] => pronounOf(this.world, x), stood = (k: number): string => { const [is] = it !== null && living(it) ? says(it) : ['it']; return need > 0 ? ` ${cap(is)} ${is === 'they' ? 'have' : 'has'} ${tallied(k, need)}.` : ''; };
    switch (d.id) {
      case 'take': { const from = this.state.beings.find((b) => b.id !== who && it !== null && b.carries.includes(it)); return `${you ? 'You take' : `${them} takes`} ${name}${from ? ` back from ${this.name(from.id)}` : ''}.`; }
      case 'put': return `${you ? 'You put' : `${them} puts`} down ${name}.`;
      case 'give': return `${you ? 'You give' : `${them} gives`} ${this.name(idOf(bind['?what']) ?? arg ?? '')} to ${name}.`;
      case 'vouch': {
        const side = this.accounts(it ?? '').find((a) => a.key === bind['?side']);
        if (side && !side.now) {
          const at = (this.sides.get(it ?? '') ?? [])[this.accounts(it ?? '').findIndex((a) => a.key === side.key)], had = (at?.names ?? []).filter((x) => x !== who).length + this.state.beings.filter((b) => b.id !== who && this.values(b.id, SWORE).includes(`${it}|${side.key}`)).length;
          return `${you ? 'You stand' : `${them} stands`} behind the other account of ${name}: ${side.says}${stood(had + 1)} That is not how it is in this universe, and names alone do not change that: somebody has to settle it.`;
        }
        return `${you ? 'You stand' : `${them} stands`} behind ${name}.${this.unmet(who) ? `${stood(n)}${need > 0 ? ` ${noName(you ? 'You' : them, you)}` : ''}` : stood(n + 1)}`;
      }
      case 'unvouch': {
        const mine = this.values(it ?? '', 'vouched').some((v) => idOf(v) === who);
        return `${you ? 'You take your' : `${them} takes ${{ he: 'his', she: 'her', it: 'its' }[says(who)[0]] ?? 'their'}`} name off ${mine ? '' : 'the other account of '}${name}.${mine ? stood(Math.max(0, this.unmet(who) ? n : n - 1)) : ''}`;
      }
      case 'ask': return `${you ? 'You ask' : `${them} asks`} ${name} to stand behind ${this.name(idOf(bind['?what']) ?? '')}. ${cap(name)} says yes${you ? `, and you owe ${it === null ? 'them' : says(it)[1]} for it` : ''}.${this.unmet(it) && need > 0 ? ` ${noName(cap(name))}` : ''}`;
      case 'hold': return `${you ? 'You hold' : `${them} holds`} this moment.`;
      case 'look': return `${you ? 'You look' : `${them} looks`} closely at ${name}.`;
      // Nothing is settled or joined by the deed. It is where one turns to do so, and what is chosen comes after.
      case 'settle': return `${you ? 'You turn' : `${them} turns`} to what is told two ways ${name === MARKER ? 'here' : `of ${name}`}.${you && it !== null ? this.ends(it, who) : ''}`;
      case 'converge': return `${you ? 'You turn' : `${them} turns`} to bringing the two together at ${name}.`;
      // A deed that ends on a word for the thing it is done to is told with the whole name of it, and not with both.
      default: { const said = phrase(d, arg, bind, this.scene), word = ` the ${name.slice(name.lastIndexOf(' ') + 1)}`, what = it !== null && !said.includes(name) && said.endsWith(word) ? `${said.slice(0, -word.length)} ${name}` : said, low = `${what.charAt(0).toLowerCase()}${what.slice(1)}`, at = it === null || what.includes(name) ? '' : ` (${name})`; return you ? `Done: ${low}${at}.` : `${them} ${theyDo(d, what, bind, this.scene) ?? `does this: ${low}`}${at}.`; }
    }
  }
  /** Whether this is something other than what this mouth said last. It is remembered when it is. */
  private newly(who: Id, text: string): boolean { const k = `${who}|line:last|`, t = tag(text); if (this.state.tried[k] === t) return false; this.state.tried[k] = t; return true; }
  /** What someone says to whoever talks to them: what fits how things are first, then what they have not said, then what they want, then what they said longest ago. */
  private line(me: Id, it: Id): { readonly text: string; readonly key: string; readonly fresh: boolean; readonly wish: boolean } | null {
    const bind: Bind = { '?me': { ref: me }, '?it': { ref: it }, '?place': { ref: this.place.id } }, { tried } = this.state, key = (i: string): string => `${me}|line:${i}|${it}`;
    const tells = this.values(it, 'tells').map((v, i) => ({ t: readTell(v), k: key(String(i)) })).filter((x): x is { t: Tell; k: string } => x.t !== null && 'bind' in satisfy(x.t.when, bind, this.scene));
    const wants = this.wants(it).map((w) => ({ w, k: key(lineOf(w)) })).filter(({ w }) => w.says !== undefined && (!w.that || progress([w.that], { ...bind, '?me': { ref: it } }, this.scene) < 1000));
    const lines = [...tells.filter((x) => x.t.when.length > 0), ...tells.filter((x) => x.t.when.length === 0)].map((x) => ({ text: x.t.text, k: x.k, once: x.t.once, wish: false }));
    const all = [...lines, ...wants.map(({ w, k }) => ({ text: w.says ?? '', k, once: false, wish: true }))], unsaid = all.find((x) => tried[x.k] === undefined);
    if (unsaid) return { text: unsaid.text, key: unsaid.k, fresh: true, wish: unsaid.wish };
    const again = all.filter((x) => !x.once).sort((a, b) => (tried[a.k] ?? 0) - (tried[b.k] ?? 0))[0];
    return again ? { text: again.text, key: again.k, fresh: false, wish: again.wish } : null;
  }
  /** Whether somebody has anything to say to this one, now. */
  private owes(me: Id, it: Id): boolean { return !this.driven.has(it) && this.being(it) !== undefined && !asleep(it, this.scene) && this.line(me, it) !== null; }
  private answer(b: SimBeing, it: Id): void {
    const them = this.being(it), l = this.line(b.id, it), you = this.driven.has(b.id), name = this.name(it);
    if (them && them.act === 'still' && !this.driven.has(it)) them.turn = bearing(b.x - them.x, b.z - them.z);
    if (!l) {
      const mute = !this.driven.has(it) && this.values(it, 'tells').length === 0 && !this.wants(it).some((w) => w.says !== undefined);
      if (you) this.say({ kind: 'did', who: b.id, on: it, deed: 'talk', what: `Talk to ${name}`, ...(mute ? { mute: true as const } : {}), text: mute ? `Nobody has said yet what ${name} would tell you.` : this.driven.has(it) ? `${cap(name)} walks here as you do, and speaks for themself.` : `${cap(name)} has nothing more to tell you now. Look closely at what is here, and ask again when something has changed.` });
      return;
    }
    this.state.tried[l.key] = this.state.tick;
    this.newly(it, l.text);
    if (you) this.record(b.id, 'heard', it);
    const text = plain(l.text, this.scene, { '?me': { ref: b.id }, '?it': { ref: it } });
    if (you) this.holdStill(it, text);
    this.say({ kind: 'said', who: it, on: b.id, deed: 'talk', text: l.wish ? aloud(text) : text, ...(you ? { hold: reading(text) } : {}) });
  }
  /** Whoever speaks stands where they are until what they said can have been read. */
  private holdStill(who: Id, text: string): void { this.state.tried[`${who}|line:until|`] = this.state.tick + reading(text); }
  /** Who would hear it if this one spoke now: whoever it is said to, or, said at a thing, whoever stands about; and nobody but the thing where nobody does. */
  private ears(b: SimBeing, on: Id | null): readonly Id[] {
    if (on !== null && this.being(on)) return [on];
    const near = this.state.beings.filter((o) => o.id !== b.id && dist(o.x, o.z, b.x, b.z) <= EARSHOT && this.values(o.id, 'kind').includes('person') && !asleep(o.id, this.scene)).map((o) => o.id);
    return near.length > 0 ? near : on === null ? [] : [on];
  }
  /** What someone wants and does not have, that whoever would hear it now has not heard. To those who live here it is never said twice running. */
  private toSay(b: SimBeing, on: Id | null): Want | null {
    const { tried } = this.state, ears = this.ears(b, on), last = tried[`${b.id}|line:last|`];
    return this.wants(b.id).find((w) => w.says !== undefined && (!w.that || progress([w.that], { '?me': { ref: b.id }, '?place': { ref: this.place.id } }, this.scene) < 1000)
      && ears.some((id) => tried[`${id}|line:${lineOf(w)}|${b.id}`] === undefined && (this.driven.has(id) || last !== tag(w.says ?? '')))) ?? null;
  }
  /** Someone says aloud what they want and do not have. Whoever stands about has heard it then. */
  private speak(b: SimBeing, on: Id | null): void {
    const w = this.toSay(b, on), { tried, tick } = this.state;
    if (w?.says === undefined) return;
    this.newly(b.id, w.says);
    for (const id of new Set([...this.ears(b, on), ...this.ears(b, null)])) tried[`${id}|line:${lineOf(w)}|${b.id}`] = tick;
    const text = plain(w.says, this.scene, { '?me': { ref: b.id } }); if (this.ears(b, on).some((id) => this.driven.has(id))) this.holdStill(b.id, text);
    this.say({ kind: 'said', who: b.id, ...(on === null ? {} : { on }), text: aloud(text) });
  }
  /** What someone wants, strongest first, and last the customs of their people. */
  private wants(who: Id): Want[] {
    const own = this.values(who, 'wants').map(readWant).filter((w): w is Want => w !== null).sort((a, b) => b.strength - a.strength), out = [...own];
    const kin = this.values(who, 'member').map(idOf).filter((x): x is Id => x !== null);
    for (const of of [...kin, this.place.id]) for (const v of this.values(of, 'custom')) {
      const c = typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, Val>> : null, deed = idOf(c?.['deed']), on = idOf(c?.['on']), says = c?.['says'];
      if (deed !== null && this.known.has(deed) && this.values(who, 'kind').includes('person')) out.push({ that: ['?me', 'did', deed], strength: 2, ...(on === null ? {} : { on }), ...(typeof says === 'string' ? { says } : {}) });
    }
    return out;
  }
  /** Things here with an account that is so in one telling and another that is so in another. */
  private readonly each = new Set<Id>();
  /** What the waystones here open on: the other morning this one is one of two with. Empty when there is only this one. */
  private readonly beyond: string;
  /**
   * What can only be told across two mornings, kept in `did`, which goes along when somebody crosses. `stands:<on>|<account>|<which morning>` is an account somebody swore
   * to there; from those, `vouch-one:<on>` and `vouch-both:<on>` say whether they stand behind one account of it or more, `vouch-elsewhere:<on>` that they do in a
   * morning other than this, and `vouch-together:<on>` that they stand behind more than one in this one, so that there is nothing to bring in. `disputed:<on>` is that they have been where there were two accounts, and `settled:<on>` that there are not any more, or `settled-elsewhere:<on>`
   * that there are not in the other morning, where nothing can be sworn to any longer. `settled-each:<on>` is that they were not chosen between: each is so in somebody's telling.
   */
  private tally(who: Id): void {
    const did = this.state.did[who];
    if (!did) return;
    const now = new Set(did), here = `|${this.beyond}`, swore = this.values(who, SWORE);
    for (const on of this.sides.keys()) {
      const all = this.accounts(on);
      if (all.length > 0) { now.add(`disputed:${on}`); now.delete(`settled:${on}`); now.delete(`settled-each:${on}`); }
      for (const { key, now: walked } of all) {
        const at = `stands:${on}|${key}`;
        if (walked ? this.values(on, 'vouched').some((v) => idOf(v) === who) : swore.includes(`${on}|${key}`)) { if (!walked || !now.has(`held-sworn:${on}`)) now.add(at + here); }
        // On the side that is not walked, a name given in an earlier run is not to be seen from here.
        else if (walked) for (const m of [...now]) if (this.beyond === '' ? m.startsWith(`${at}|`) : m === at + here) now.delete(m);
      }
    }
    for (const m of [...now]) if (m.startsWith('disputed:') && this.siteOf.has(m.slice(9)) && this.accounts(m.slice(9)).length === 0) { now.delete(m); now.add(`settled:${m.slice(9)}`); now.add(`ended:${m.slice(9)}${here}`); }
    for (const on of this.each) if (now.has(`settled:${on}`)) now.add(`settled-each:${on}`);
    for (const on of this.sides.keys()) { const e = `settled-elsewhere:${on}`; if (this.beyond !== '' && [...now].some((m) => m.startsWith(`ended:${on}|`) && !m.endsWith(here))) now.add(e); else now.delete(e); }
    // What was sworn to at the hold is in both mornings, and cannot be the reason for having been in the other one: it counts for the one they went on in.
    if (this.beyond !== '') for (const m of [...now]) if (m.startsWith('stands:') && m.endsWith('|held')) { now.delete(m); now.add(m.slice(0, -5) + here); }
    // Elsewhere there is no telling which morning this is, and what was so when they left is so still.
    const near = (on: Id): boolean => this.siteOf.has(on), stood = new Map<Id, { readonly keys: Set<string>; readonly here: Set<string>; away: boolean }>();
    for (const m of now) if (m.startsWith('stands:')) {
      const [on = '', key = '', at = ''] = m.slice(7).split('|'), l = stood.get(on) ?? { keys: new Set<string>(), here: new Set<string>(), away: false };
      stood.set(on, l); l.keys.add(key); if (at === this.beyond) l.here.add(key); else if (this.beyond !== '') l.away = true;
    }
    for (const m of [...now]) if (/^vouch-(one|both|elsewhere|together):/.test(m) && near(m.slice(m.indexOf(':') + 1))) now.delete(m);
    for (const [on, l] of stood) if (near(on)) { now.add(`vouch-one:${on}`); if (l.keys.size > 1) now.add(`vouch-both:${on}`); if (l.away) now.add(`vouch-elsewhere:${on}`); if (l.here.size > 1) now.add(`vouch-together:${on}`); }
    if (now.size !== did.length || did.some((x) => !now.has(x))) this.state.did[who] = [...now].sort(by);
  }
  /**
   * A moment held anew. What was done through the stone before was done through another one. A name that is on something here when it is held is one name in both
   * mornings, and is gone from both when it is taken off in either: `held-sworn:<on>` says that this moment was held too late.
   */
  private anew(who: Id, stone: Id): void {
    this.tally(who);
    const did = this.state.did[who] ?? [], here = `|${this.beyond}`, late: string[] = [];
    for (const on of this.sides.keys()) for (const a of this.accounts(on)) {
      if (a.now) { if (this.values(on, 'vouched').some((v) => idOf(v) === who)) late.push(`held-sworn:${on}`); }
      else if (did.some((m) => m.startsWith(`stands:${on}|${a.key}|`) && (this.beyond === '' || m.endsWith(here)))) late.push(`stands:${on}|${a.key}|held`);
    }
    this.state.did[who] = [...new Set([...did.filter((m) => !m.startsWith('stands:') && !m.startsWith('held-sworn:') && !m.startsWith('ended:') && !m.startsWith('settled-elsewhere:') && m !== `cross:${stone}` && m !== `converge:${stone}`), ...late])].sort(by);
  }
  /** A name taken off is off every account of it here. */
  private disown(who: Id, on: Id): void { this.state.did[who] = (this.state.did[who] ?? []).filter((m) => !m.startsWith(`stands:${on}|`) || (this.beyond !== '' && !m.endsWith(`|${this.beyond}`))); }
  /** Steps of threads that have come true, people met: what a driven being has now done without a deed. */
  private notice(who: Id): void {
    const b = this.being(who), did = this.state.did[who];
    if (!b || !did) return;
    // Set down here, and not come over on foot. A story that is only about coming here is over for them before it was told, and so is any other for whoever has done nothing yet.
    const set = this.state.tick <= this.clock + 1 && !did.includes(`cross:${this.place.id}`), untold = (t: Thread): boolean => set && (did.length === 0 || t.steps.every((s) => s.done === null || s.done.every((c) => 'same' in c && c.same[0] === '?place')));
    for (const o of this.state.beings) {
      if (o.id === who || Math.abs(o.x - b.x) > 4000 || Math.abs(o.z - b.z) > 4000 || did.includes(`met:${o.id}`) || !this.values(o.id, 'kind').includes('person')) continue;
      this.record(who, 'met', o.id);
      this.say({ kind: 'met', who, on: o.id, text: `${cap(this.name(o.id))}.` });
    }
    this.tally(who);
    const bind: Bind = { '?me': { ref: who }, '?place': { ref: this.place.id } }, lead = leading(this.world, this.state.did[who] ?? []), next = (): number => lead?.steps.findIndex((s, i) => s.done !== null && !(this.state.did[who] ?? []).includes(mark(lead, i + 1))) ?? -1, was = next(), to = lead?.steps[was];
    const them = to && b.act !== 'fallen' ? toMeet(to, this.scene) : null;
    if (them !== null && !(this.state.did[who] ?? []).includes(`heard:${them}`) && this.owes(who, them) && 'bind' in satisfy(to?.done ?? [], bind, this.scene)) {
      const o = this.being(them);
      if (o && o.act === 'walk') this.halt(o);
      this.answer(b, them);
    }
    for (const { thread, marks, off, end } of advance(who, this.scene, this.place.id, (id) => this.owes(who, id))) {
      this.state.did[who] = [...new Set([...(this.state.did[who] ?? []).filter((x) => !off.includes(x)), ...marks])].sort(by);
      if (!end) {
        // Something it had to have, and had, is gone again: a race was lost, or a name taken back.
        const now = next(), gone = thread === lead && now !== -1 && (was === -1 || now < was) ? thread.steps[now] : undefined;
        if (gone && off.includes(mark(thread, now + 1)) && this.state.tick > this.clock + 1) { const text = plain(undoneSays(gone, bind, this.scene), this.scene); this.say({ kind: 'undone', who, deed: thread.id, text, hold: reading(text) }); }
        continue;
      }
      const then = end === 'done' ? thread.after : thread.lost?.then ?? [];
      this.changed();
      this.events.push(...enact(then, bind, this.scene, thread.id).map((e) => (e.kind === 'said' ? { ...e, hold: reading(e.text ?? '') } : e)));
      this.enter(who, thread.id, null, [[thread.id, end === 'done' ? 'after' : 'lost']]);
      if (end === 'lost' && thread.lost && thread.lost.says !== '') { const text = plain(thread.lost.says, this.scene); this.say({ kind: 'said', who, deed: thread.id, text, hold: reading(text) }); }
      if (!untold(thread)) this.say({ kind: 'ended', who, deed: thread.id, how: end, text: `“${thread.name}” is ${end}.` });
    }
  }

  // ── minds ─────────────────────────────────────────────────────────────────────────────

  /**
   * Somebody who is being walked up to stops, turns round and waits, once whoever it is has come near enough to be heard calling. So does somebody a story sends a
   * walker to, while the walker is near, until what they were wanted for is done or the walker goes; but not for ever where nothing is done. Whoever is
   * under way to do what the story waits for is not stopped by either: where they are to go to the post, they go, and one can go with them. And whoever has just said
   * something to a walker has the time it takes to read. Null: nothing holds them.
   */
  private waits(b: SimBeing): 'held' | 'hears' | null {
    const { tried, tick } = this.state, since = `${b.id}|line:since|`, until = `${b.id}|line:until|`, sets = `${b.id}|line:sets-out|`;
    if (b.act === 'still') delete tried[sets];
    if ((tried[until] ?? tick + 1) <= tick) delete tried[until];
    if (b.act === 'fallen' || b.act === 'deed' || this.sea - b.y > 100 || !this.values(b.id, 'kind').includes('person')) return null;
    const near: { readonly o: SimBeing; readonly far: number }[] = [];
    for (const id of this.driven) { const o = this.being(id), far = o && o.act !== 'fallen' ? dist(o.x, o.z, b.x, b.z) : CALL + 1; if (o && far <= CALL) near.push({ o, far }); }
    near.sort((x, y) => x.far - y.far || by(x.o.id, y.o.id));
    const off = tried[sets] !== undefined, comes = off ? undefined : near.find(({ o }) => o.on === b.id && o.act === 'walk' && !this.goes(o.id, b.id))?.o, sent = off ? undefined : near.find(({ o }) => this.sentTo(o.id).includes(b.id))?.o;
    if (comes || !sent) delete tried[since]; else tried[since] ??= tick;
    const held = comes ?? (sent && tick - (tried[since] ?? tick) < PATIENCE ? sent : undefined), to = held ?? (tried[until] !== undefined ? near[0]?.o : undefined);
    if (!to) return null;
    if (b.act === 'walk') this.halt(b);
    this.face(b, to.id);
    return tried[until] !== undefined ? 'hears' : 'held';
  }
  /** The steps the story of a walker still has, the one it has come to first. */
  private left(who: Id): readonly Step[] {
    const did = this.state.did[who] ?? [], had = this.ahead.get(who); let left = had?.did === did && had.n === did.length ? had.left : null;
    if (!left) { const t = leading(this.world, did); left = t?.steps.filter((s, i) => s.done !== null && !did.includes(mark(t, i + 1))) ?? []; this.ahead.set(who, { did, n: did.length, left }); }
    return left;
  }
  /** Whether what a walker's story waits for now is that this one goes somewhere. */
  private goes(who: Id, them: Id): boolean { const s = this.left(who)[0]; return s !== undefined && movers(s, who, this.place.id, this.scene).includes(them); }
  /** Whom the story a walker is in sends them to by the step it has come to, or by those from one step ahead of it to another. Whoever has to go somewhere for the step it has come to is not kept from it. */
  private sentTo(who: Id, from = 0, to = 1): readonly Id[] {
    const left = this.left(who), whom = left.slice(from, to).flatMap((s) => awaits(s, this.scene)); return from > 0 || whom.length === 0 ? whom : whom.filter((x) => !this.goes(who, x));
  }
  /** The steps a walker's story still has, for as long as what they have done stays the same: marks are added to the list they are in, or a new list is made. */
  private readonly ahead = new Map<Id, { readonly did: readonly string[]; readonly n: number; readonly left: readonly Step[] }>();
  /** Whether this is somebody nobody drives, who is asleep. Whoever is driven gets up when they are told to. */
  private sleeps(id: Id): boolean { return !this.driven.has(id) && asleep(id, this.scene); }
  /** How far from home somebody may stroll, mm, while a story will send a walker to them: hardly at all when it does so now or in the two steps after this. Null when it does not. */
  private stays(who: Id): number | null {
    let most: number | null = null;
    for (const o of this.driven) { if (this.sentTo(o, 0, 3).includes(who)) return SENT_FOR; if (this.sentTo(o, 3, Infinity).includes(who)) most = 4000; }
    return most;
  }
  /** What the stories of those who are driven wait for now, step by step. */
  private awaited(): readonly { readonly o: Id; readonly s: Step }[] { return [...this.driven].sort(by).flatMap((o) => { const s = this.left(o)[0]; return s ? [{ o, s }] : []; }); }
  /** `held`: somebody waits for it, and only what a story waits for is a reason to go. */
  private think(b: SimBeing, held = false): void {
    if (b.act === 'fallen' || b.act === 'deed') return;
    if (b.act === 'still' && this.sea - b.y > 100) { const [x, , z] = this.ashore(b.x, b.z); this.heed(b, { do: 'go', to: [x, z] }, true); return; }
    const who = b.id, p = this.look(b), at = new Map(p.sees.map((s) => [s.id, s.facts])), { tried } = this.state, home = this.bodyOf.get(who);
    const believes = (s: Id, q: string): readonly Val[] => {
      if (s === who || b.carries.includes(s)) {
        if (q !== 'did') return this.values(s, q);
        return Object.keys(tried).filter((k) => k.startsWith(`${who}|`) && !this.rested(tried[k] ?? 0)).map((k) => k.split('|')[1] ?? '');
      }
      const seen = at.get(s);
      if (!seen) return this.lore.values(s, q);
      const v = seen[q];
      return v === undefined ? NONE : !this.world.functional.has(q) && Array.isArray(v) ? v as readonly Val[] : [v];
    };
    const wants = this.wants(who);
    // What has been had may be lost again, and then there is something to say of it again.
    for (const w of wants) if (w.says !== undefined && w.that && progress([w.that], { '?me': { ref: who }, '?place': { ref: this.place.id } }, this.scene) >= 1000) { const end = `|line:${lineOf(w)}|${who}`; for (const k of Object.keys(tried)) if (k.endsWith(end)) delete tried[k]; }
    // Whoever has got to where a story wants them stays there until it goes on.
    const steps = this.awaited(), at1 = steps.map(({ o, s }) => posted(s, o, who, this.place.id, this.scene)).find((x) => x !== null), post = at1 == null ? null : this.now(at1);
    const choice = decide(who, p, {
      unsaid: (on) => this.toSay(b, on) !== null, wants, deeds: this.deeds, believes, sheltered: this.sheltered, tideHigh: this.tideHigh,
      knows: (q) => (q === 'carrying' ? [who, ...p.sees.filter((s) => s.facts['carrying'] !== undefined).map((s) => s.id)] : this.state.facts[who]?.[q] !== undefined || p.sees.some((s) => s.facts[q] !== undefined && !this.lore.subjects(q).includes(s.id)) ? [...new Set([...this.lore.subjects(q), who, ...p.sees.filter((s) => s.facts[q] !== undefined).map((s) => s.id)])].sort(by) : this.lore.subjects(q)),
      house: { name: this.name, firm: this.dial('firm'), word: (w) => this.word(w, believes(w, 'word')), accounts: this.accounts, dispute: this.dispute, exit: (id) => this.place.exits.find((e) => e.to === id) },
      lately: (deed, on) => { const t = tried[`${who}|${deed}|${on ?? ''}`]; return t === undefined || this.rested(t) ? null : t; },
      roll: (stream, n) => die(this.state.seed, stream, this.state.tick, tag(who), n),
      home: post ? [post[0], post[2]] : home ? [home.at[0], home.at[2]] : null, stays: post ? SENT_FOR : this.stays(who), held,
      serves: (want) => steps.some(({ o, s }) => serves(want, who, s.done ?? [], o)),
      brings: (d, arg, on) => {
        const t = steps.length === 0 ? null : attempt(d, arg, who, on, this.place.id, this.scene); if (!t || !('bind' in t)) return false;
        const after = imagine([...d.pays, ...d.then], t.bind, this.scene); return steps.some(({ o, s }) => { const of: Bind = { '?me': { ref: o }, '?place': { ref: this.place.id } }; return (s.done ?? []).some((c) => progress([c], of, after) > progress([c], of, this.scene)); });
      },
    });
    if (!choice) return;
    const { intent } = choice;
    const same = intent.do === 'deed' && b.deed === intent.deed && b.on === (intent.on ?? null);
    // What it finds it cannot do or cannot get to, it leaves alone until it has rested.
    if (!same && this.heed(b, intent, true) === null) this.rest(b, intent.do === 'deed' ? intent.deed : 'go', intent.do === 'deed' ? intent.on ?? null : null);
    if (choice.serves && b.act === 'walk') tried[`${who}|line:sets-out|`] ??= this.state.tick; else delete tried[`${who}|line:sets-out|`];
  }

  // ── light ─────────────────────────────────────────────────────────────────────────────

  /** Remembers where things are, for as long as light can still be carrying it. */
  private trace(first: boolean, only?: Id): void {
    const { trail, tick, was, beings, things } = this.state;
    const put = (id: Id, p: Pose, coarse: boolean): void => {
      const l = trail[id];
      if (!l) { trail[id] = [[first ? this.clock : tick, ...p]]; return; }
      const e = l[l.length - 1] as (typeof l)[number], far = dist(e[1], e[3], p[0], p[2]);
      if (e[5] === p[4] && far === 0 && (coarse || Math.abs(e[4] - p[3]) < 32)) return;
      if (e[5] === p[4] && far < 1200 && tick - e[0] < 8) return;
      if (e[0] === tick) l.pop();
      l.push([tick, ...p]);
    };
    if (only !== undefined) { const t = things[only], l = trail[only], e = l?.[l.length - 1]; if (t) put(only, [t[0], t[1], t[2], t[3], 0], false); else if (e) put(only, [e[1], e[2], e[3], e[4], ABSENT], false); return; }
    for (const b of beings) put(b.id, [b.x, b.y, b.z, b.turn, ACTS.indexOf(b.act)], b.act === 'deed');
    if (first) for (const id of Object.keys(things)) { const t = things[id]; if (t) put(id, [t[0], t[1], t[2], t[3], 0], true); }
    if (tick % 40 !== 0) return;
    const old = tick - this.horizon;
    for (const id of Object.keys(trail)) { const l = trail[id] ?? []; let k = 0; while (k + 1 < l.length && (l[k + 1]?.[0] ?? tick) <= old) k++; if (k > 0) l.splice(0, k); }
    let k = 0; while (k < was.length && (was[k]?.[0] ?? tick) <= old) k++;
    if (k > 0) was.splice(0, k);
  }
  /** Where something was at a tick, from what is remembered of it. Between two points of a walk it was on its way. */
  private then(e: SimState['trail'][Id][number], n: SimState['trail'][Id][number] | undefined, t: number): Pose {
    if (!n || e[5] !== 1 || t <= e[0]) return [e[1], e[2], e[3], e[4], e[5]];
    const u = t - e[0], all = n[0] - e[0], mid = (a: number, b: number): number => a + Math.round(((b - a) * u) / all);
    return [mid(e[1], n[1]), mid(e[2], n[2]), mid(e[3], n[3]), (e[4] + Math.round(((((n[4] - e[4] + 1536) & 1023) - 512) * u) / all)) & 1023, e[5]];
  }
  /** The latest tick, no later than `from`, whose light has got as far as a point, and how things stood then. `out`: the latest whose light has not. */
  private reaching(id: Id, x: number, z: number, from: number, out: boolean): { readonly t: number; readonly p: Pose } | null {
    const l = this.state.trail[id], { tick } = this.state, c = this.place.dials.light;
    if (!l) return null;
    // A walk that is still going on ends, so far, where the walker is now.
    const b = l[l.length - 1]?.[5] === 1 ? this.being(id) : undefined, present: (typeof l)[number] | undefined = b && (l[l.length - 1]?.[0] ?? tick) < tick ? [tick, b.x, b.y, b.z, b.turn, 1] : undefined;
    const in_ = (p: Pose, t: number): number => dist(p[0], p[2], x, z) - c * (tick - t);
    for (let k = l.length - 1; k >= 0; k--) {
      const e = l[k] as (typeof l)[number], n = l[k + 1] ?? present, top = Math.min(from, (l[k + 1]?.[0] ?? tick + 1) - 1);
      if (top < e[0]) continue;
      if (e[5] !== 1 || !n) {
        const p = this.then(e, n, e[0]), d = dist(p[0], p[2], x, z), t = tick - Math.ceil(d / c);
        if (out) { if (in_(p, top) > 0) return { t: top, p }; continue; }
        if (Math.min(t, top) >= e[0]) return { t: Math.min(t, top), p };
        continue;
      }
      // Along a walk it is nearer or farther each tick, so step back by no more than could matter.
      for (let t = top; t >= e[0];) { const p = this.then(e, n, t), f = in_(p, t); if (out ? f > 0 : f <= 0) return { t, p }; t -= out ? 1 : Math.max(1, Math.floor(f / (c + 2 * RUN))); }
    }
    if (out) return null;
    // Before the run began everything stood as it began.
    const e = l[0] as (typeof l)[number], d = dist(e[1], e[3], x, z);
    return { t: Math.min(from, e[0], tick - Math.ceil(d / c)), p: [e[1], e[2], e[3], e[4], e[0] === this.clock ? (e[5] === ABSENT ? ABSENT : 0) : e[5]] };
  }
  private view(id: Id): { readonly raw: Readonly<Record<string, readonly Val[]>>; readonly flat: Readonly<Record<string, Val>> } {
    const had = this.views.get(id);
    if (had) return had;
    const v = this.flatten(id, (p) => this.values(id, p));
    this.views.set(id, v);
    return v;
  }
  private flatten(id: Id, of: (p: string) => readonly Val[]): { readonly raw: Readonly<Record<string, readonly Val[]>>; readonly flat: Readonly<Record<string, Val>> } {
    const raw = Object.create(null) as Record<string, readonly Val[]>, flat = Object.create(null) as Record<string, Val>, more = this.state.facts[id];
    for (const p of [...new Set([...this.lore.predicates(id), ...(more ? Object.keys(more) : []), ...(this.being(id) ? ['carrying'] : [])])].sort(by)) {
      const vs = p.startsWith(':') ? NONE : of(p);
      if (vs.length > 0) { raw[p] = vs; flat[p] = this.world.functional.has(p) ? vs[0] as Val : [...vs]; }
    }
    return { raw, flat };
  }
  /** What was true of something at a tick. */
  private factsAt(id: Id, t: number): ReturnType<Run['view']> {
    const { was } = this.state;
    let then: Map<string, readonly Val[]> | null = null;
    for (let i = was.length - 1; i >= 0; i--) { const w = was[i] as (typeof was)[number]; if (w[0] <= t) break; if (w[1] === id) (then ??= new Map()).set(w[2], w[3]); }
    const before = then;
    return before ? this.flatten(id, (p) => before.get(p) ?? this.values(id, p)) : this.view(id);
  }
  private lifted(id: Id, y: number, t: number): number {
    const s = this.siteOf.get(id), g = this.place.ground;
    if (!s || g.sea === DRY || !floats(s)) return y;
    const draught = s.at[1] < g.sea ? g.sea - s.at[1] : Math.min(1000, s.size[1] >> 2);
    return Math.max(y, this.seaThen(t) - draught);
  }
  /**
   * How a being or thing appears from a point, given this world's speed of light: its pose and its facts as they were when that light left it.
   * Before the run began everything stood as it began.
   */
  seen(id: Id, fromX: number, fromZ: number): Seen | null {
    const got = this.sight(id, fromX, fromZ);
    return got && { x: got.p[0], y: got.p[1], z: got.p[2], turn: got.p[3], act: ACTS[got.p[4]] ?? 'still', ago: this.state.tick - got.t, facts: this.factsAt(id, got.t).raw };
  }
  private sight(id: Id, x: number, z: number): { readonly t: number; readonly p: Pose } | null {
    const { tick, things } = this.state;
    if (this.horizon === 0) { const b = this.being(id), t = things[id], p: Pose | null = b ? [b.x, b.y, b.z, b.turn, ACTS.indexOf(b.act)] : t ? [t[0], this.lifted(id, t[1], tick), t[2], t[3], 0] : null; return p && { t: tick, p }; }
    const got = this.reaching(id, x, z, tick, false);
    if (!got || got.p[4] === ABSENT) return null;
    got.p[1] = this.lifted(id, got.p[1], got.t);
    return got;
  }
  /**
   * Your own light, still on its way to you: go back from now to the first tick that is out of light's reach, then on back to the first within it.
   * Null when you have outrun nothing.
   */
  late(who: Id): Seen | null {
    const b = this.being(who);
    if (!b || this.horizon === 0) return null;
    const gone = this.reaching(who, b.x, b.z, this.state.tick, true), got = gone && this.reaching(who, b.x, b.z, gone.t, false);
    return got ? { x: got.p[0], y: got.p[1], z: got.p[2], turn: got.p[3], act: ACTS[got.p[4]] ?? 'still', ago: this.state.tick - got.t, facts: this.factsAt(who, got.t).raw } : null;
  }

  // ── perceiving ────────────────────────────────────────────────────────────────────────

  /** What a being can see, and nothing worked out from it. This much a mind is given. */
  private look(b: SimBeing): Percept {
    const { state, place } = this, far = place.look.far * 1000, sees: { -readonly [K in keyof Percept['sees'][number]]: Percept['sees'][number][K] }[] = [], here = this.now(b.id) as Pose;
    const ids = this.horizon === 0 ? [...state.beings.map((x) => x.id), ...Object.keys(state.things)] : Object.keys(state.trail);
    for (const id of ids) {
      if (id === b.id) continue;
      const got = this.sight(id, b.x, b.z);
      if (!got) continue;
      const p = got.p, d = away(this.extent(id, p), b.x, b.z);
      if (d > far) continue;
      const body = this.bodyOf.get(id), v = this.factsAt(id, got.t), form = body?.form ?? this.siteOf.get(id)?.form ?? String(v.flat['form'] ?? UNFORMED.name);
      sees.push({ id, name: this.called(id), form, far: metres(d), bearing: bearing(p[0] - b.x, p[2] - b.z), ago: state.tick - got.t, ...(body ? { doing: this.doing(id, p[4]) } : {}), facts: v.flat });
    }
    sees.sort((a, c) => a.far - c.far || by(a.id, c.id));
    return {
      tick: state.tick, who: b.id, place: place.id, hour: this.hour, tide: this.risen, at: [here[0], here[1], here[2]], doing: this.doing(b.id, here[4]),
      carries: b.carries.map((id) => ({ id, name: this.called(id) })), sees, offers: [], disputes: [], quests: [], soon: [],
    };
  }
  private doing(id: Id, act: number): string {
    const b = this.being(id), d = b?.deed == null ? undefined : this.known.get(parseDeed(b.deed).base), on = b?.on == null ? '' : this.name(b.on);
    if (act === 3) return 'lying where they fell';
    // What someone is about can be seen only while it is still what they are about.
    if (act === 2) return d ? (d.id === TELL.id ? 'talking' : `busy: ${d.name}${on === '' ? '' : `, ${on}`}`) : 'busy';
    return act === 1 ? (on === '' ? 'walking' : `going to ${on}`) : this.sleeps(id) ? 'asleep' : 'standing';
  }
  perceive(who: Id): Percept {
    const b = this.being(who);
    if (!b) throw new Refusal('nobody', `${this.name(who)} is not in ${this.place.name}.`, 'Ask for someone who is here, or go where they are.');
    this.weigh();
    const p = this.look(b), open = this.world.paradoxes.filter((x) => !x.held && !x.soft), vain = new Set<string>(), k0: Asking = { who, scene: this.scene, place: this.place, world: this.world, deeds: this.deeds, offers: [], quests: [], vain, feet: this.feetOf(b) };
    let quests = questsFor(who, this.scene, this.place, open, this.world);
    // What somebody wants and cannot be helped to is not what one is asked for next.
    for (let i = 0; i < 12; i++) { const q = quests.find((x) => !x.done), key = q && inVain(q, k0); if (!key) break; vain.add(key); quests = questsFor(who, this.scene, this.place, open, this.world, vain); }
    quests = [...company(who, this.scene, this.place, this.world, quests, { absent: this.absent,
      need: this.dial('firm'), count: (id) => this.names(id), free: (id) => { const most = this.word(id, this.values(id, 'word')); return most === 0 || sworn(id, this.scene).length < most; },
      been: (id, ago) => { const k = `${id}|${this.state.tick - ago}`; return { yes: this.been.has(k), now: () => { this.been.add(k); } }; },
      sworn: (id) => { for (let i = this.entries.length - 1; i >= 0; i--) { const e = this.entries[i] as Entry; if (e.on === id && e.who.startsWith(WALKER) && parseDeed(e.deed).base === 'vouch') return this.state.tick - e.tick; } return null; },
    })];
    const offers = this.offers(b, quests.find((q) => !q.done)?.about), k: Asking = { ...k0, offers, quests };
    let asked = 3;
    const mended = offers.map((o) => { if (o.ready || o.on === undefined || o.far > 6 || asked-- <= 0) return o; const mends = mendsOf(o, k); return mends.length > 0 ? { ...o, mends } : o; });
    const due = this.due(p, quests);
    return { ...p, offers: mended, disputes: this.disputes(), quests, soon: this.soon(p), ...(due ? { due } : {}), next: next({ ...k, offers: mended }) };
  }
  // ── the way somewhere, for whoever works out what comes first ─────────────────────────

  private feetOf(b: SimBeing): Feet {
    const { ground: g, dials } = this.place, clock = (at: number): number | null => { const { day } = dials; return day === 0 ? null : ((Math.floor((at * day) / 1000) - this.inDay(this.state.tick) + 2 * day) % day) || day; };
    // The same way is asked about by one plan after another, and nothing moves while they are made.
    const asked = new Map<string, Passage>(), passage: Feet['passage'] = (to, within, side) => { const key = `${typeof to === 'string' ? to : to.join()}|${within}|${side ?? ''}`, had = asked.get(key); if (had) return had; const p = this.passage(b, to, within, side); asked.set(key, p); return p; };
    return {
      passage, offBy: (id, then) => this.offBy(b, id, then), present: () => this.present(), until: (d) => this.until(d, this.state.tick), hour: clock,
      far: (deed, on) => this.reachTo(b, deed, on), at: (id) => { const p = this.now(id); return p && [p[0], p[1], p[2]]; },
      since: (deed, on) => { for (let i = this.entries.length - 1; i >= 0; i--) { const e = this.entries[i] as Entry; if (e.who === b.id && e.deed === deed && e.on === on) return this.state.tick - e.tick; } return null; },
      tide: (want) => { if (dials.tide === 0) return null; const { tick } = this.state; for (let t = 1; t <= dials.tidePeriod; t += 5) if (seaAt(g, dials, tick + t).high === (want === 'high')) return t; return null; },
      rising: () => {
        const dry = (y: number): boolean => open(g, b.x, b.z, y, this.bear); if (dials.tide === 0 || b.act === 'walk' || !dry(this.sea)) return null;
        for (let t = 10; t <= 10 * TICKS; t += 10) if (!dry(this.seaThen(this.state.tick + t))) { const c = nearest(g, b.x, b.z, (k) => g.kind[k] !== 3 && open(g, ...middle(g, k), g.sea + dials.tide + WADE / 2, this.bear)); if (c === -1) return null; const [x, z] = middle(g, c); return [x, g.y[c] ?? 0, z]; }
        return null;
      },
    };
  }
  /** The ground a thing or a spot can be got at from, within so many mm. */
  private about(to: Id | V3, within: number, side?: string): { readonly o: Outline; readonly near: number } | null {
    if (typeof to !== 'string') return { o: { x: to[0], z: to[2], turn: 0, r: 1, hw: 0, hd: 0, hollow: 0 }, near: within };
    const own = side === undefined ? undefined : (this.sides.get(to) ?? [])[this.accounts(to).findIndex((x) => x.key === side)]; if (own) return { o: outline(own), near: within };
    const at = this.now(to); return at && { o: this.extent(to, at), near: within };
  }
  private touching({ o, near }: { readonly o: Outline; readonly near: number }, can: (c: number) => boolean, from: SimBeing): V3 | null {
    const g = this.place.ground, r = o.r > 0 ? o.r : Math.max(o.hw, o.hd) * 3 >> 1, k = Math.min(g.n, Math.ceil((r + near) / g.cell)); let best = -1, far = Number.MAX_SAFE_INTEGER;
    for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const c = cellAt(g, o.x + i * g.cell, o.z + j * g.cell); if (c === -1 || !can(c)) continue; const [x, z] = middle(g, c), d = dist(x, z, from.x, from.z); if (d < far && away(o, x, z) <= near) { best = c; far = d; } }
    if (best === -1) return null; const [x, z] = middle(g, best); return [x, g.y[best] ?? 0, z];
  }
  /** Whether one can walk to within so far of something over what holds, and if not, what is in the way. What itself lets go is no bar to going up to it, or to setting foot on it. */
  private passage(b: SimBeing, to: Id | V3, within: number, side?: string): Passage {
    const a = this.about(to, Math.min(12_000, Math.max(within, 700)), side), g = this.place.ground; if (!a) return { ok: false };
    const firm = this.seems(b), there = (sea: number, f: Firm): V3 | null => this.touching(a, this.walkable(b, sea, f).can, b), here = there(this.sea, firm); if (here) return { ok: true, at: here };
    const ebb = (): boolean => this.risen > 0 && there(g.sea, firm) !== null;
    const { can, g: land, firm: holds } = this.walkable(b, this.sea, this.tread), end = this.touching(a, can, b);
    if (end) {
      const path = route(land, [b.x, b.y, b.z], end, 0, this.sea, holds, true, this.state.worn);
      let [px, pz]: readonly [number, number] = [b.x, b.z];
      for (const [qx, qz] of path ?? []) {
        const n = Math.max(1, Math.ceil(dist(px, pz, qx, qz) / (g.cell >> 1)));
        for (let i = 0; i <= n; i++) { const c = cellAt(g, px + Math.round(((qx - px) * i) / n), pz + Math.round(((qz - pz) * i) / n)), own = g.owner[c] ?? -1; if (c !== -1 && this.gives(c) && firm(own) !== true) { const id = this.place.sites[own]?.id; return id === undefined || id === to || (typeof to !== 'string' && g.owner[cellAt(g, to[0], to[2])] === own) ? { ok: true, at: end, ...(id === undefined ? {} : { over: id }) } : { ok: false, over: id, ...(ebb() ? { wet: true } : {}) }; } }
        [px, pz] = [qx, qz];
      }
      return { ok: true, at: end };
    }
    return ebb() ? { ok: false, wet: true } : { ok: false };
  }
  /** Where to be when a name comes off a deck that falls without it: on ground from which what comes next can still be got to. */
  private offBy(b: SimBeing, id: Id, then: Id | V3 | null): V3 | 'cut' | null {
    const g = this.place.ground, i = this.place.sites.findIndex((s) => s.id === id && !s.side?.out); if (i === -1 || this.decks[i] !== 1 || this.bears[i] !== 1 || this.names(id) - 1 >= this.dial('firm')) return null;
    const holds = this.seems(b), without: Firm = (k) => (k === i ? null : holds(k)), at = cellAt(g, b.x, b.z), on = g.owner[at] === i && g.kind[at] === 3, me = this.walkable(b, this.sea, holds), by = (c: number): boolean => me.can(c) && !(g.owner[c] === i && g.kind[c] === 3);
    const a = then === null || then === id ? null : this.about(then, 2500);
    const right = (c: number): boolean => { if (!a) return true; const [x, z] = middle(g, c); return this.touching(a, this.walkable({ ...b, x, z }, this.sea, without).can, b) !== null; };
    if (!on && right(at)) return null;
    const s = outline(this.place.sites[i] as Site), near = (c: number): boolean => by(c) && away(s, ...middle(g, c)) <= 4500;
    // One spot on each side will tell for all of that side.
    const tried = new Map<number, boolean>(), dry = (k: number): boolean => open(g, ...middle(g, k), g.sea + this.place.dials.tide + WADE / 2, this.bear), stand = (wet: boolean): number => nearest(g, b.x, b.z, (k) => { if (!near(k) || !(wet || dry(k))) return false; const part = this.walkable({ ...b, x: middle(g, k)[0], z: middle(g, k)[1] }, this.sea, without); for (const [had, ok] of tried) if (part.can(had)) return ok; const ok = right(k); tried.set(k, ok); return ok; });
    // Where the sea will not come, if there is such a spot: a name takes a moment to come off.
    const high = stand(false), c = high === -1 ? stand(true) : high; if (c === -1) return on || a ? 'cut' : null;
    const [x, z] = middle(g, c); return [x, g.y[c] ?? 0, z];
  }
  private disputes(): Percept['disputes'] {
    const out: Percept['disputes'][number][] = [];
    for (const [id, l] of this.sides) {
      const p = this.world.paradoxes.find((x) => x.id === l[0]?.side?.paradox);
      if (p) out.push({ paradox: p.id, on: id, says: p.says, sides: this.accounts(id).map((a) => a.says) });
    }
    return out;
  }
  /** What the step one is at has to be in time for. */
  private due(p: Percept, quests: readonly Quest[]): Percept['due'] {
    const most = 90 * TICKS, d = dueFor(quests, p.who, this.place.id, this.scene, this.world, this.laws, [p.who, ...p.sees.map((s) => s.id), ...p.carries.map((c) => c.id)], (law, on) => {
      const ticks = this.until(law, this.state.tick) ?? -1, bind = { '?me': { ref: on }, '?it': { ref: on }, '?place': { ref: this.place.id } };
      return ticks > 0 && 'bind' in satisfy([...law.on, ...law.when].filter((c) => !('tide' in c) && !('hour' in c)), bind, this.scene) ? ticks : null;
    });
    if (!d || d.ticks > most) return undefined;
    const like = d.on.map((x) => (x === p.who ? 'you' : this.called(x))), all = like.length > 3 ? `${like.slice(0, 2).join(', ')} and ${like.length - 2} more` : like.length > 1 ? `${like.slice(0, -1).join(', ')} and ${like.at(-1) ?? ''}` : like[0] ?? '';
    return { key: `${d.law} ${d.on.join()}`, text: `${cap(all)}: ${d.law.charAt(0).toLowerCase()}${d.law.slice(1)}`, ticks: d.ticks };
  }
  /** How often a law has yet to do its part before there is nothing left of what it takes a little of each time: the rest of the way of a light that walks. Once, for any other. */
  private times(d: Deed, it: Id): number {
    let n = 1; if (d.every === undefined) return n;
    for (const e of flatEffects(d.then)) if ('add' in e && e.add[0] === '?it' && e.add[2] < 0) for (const c of [...d.on, ...d.when]) if ('atLeast' in c && c.atLeast[0] === '?it' && c.atLeast[1] === e.add[1]) { const has = this.values(it, e.add[1])[0]; if (typeof has === 'number') n = Math.max(n, Math.ceil((has - c.atLeast[2] + 1) / -e.add[2])); }
    return n;
  }
  /** What each law will next have done by itself to what is in sight, soonest first. */
  private soon(p: Percept): Percept['soon'] {
    const out: { readonly name: string; readonly on: Id; readonly ticks: number }[] = [], next = this.laws.map((d) => ({ d, ticks: this.until(d, this.state.tick) ?? -1 })).filter((x) => x.ticks > 0).sort((a, b) => a.ticks - b.ticks);
    let last = 0;
    for (const { d, ticks } of next) {
      if (out.length >= 12 && ticks > last) break;
      last = ticks;
      const all = [...d.on, ...d.when];
      // The hour and the tide will have come round by then, so they are not asked about now.
      const ask = all.filter((c) => !('tide' in c) && !('hour' in c));
      for (const it of d.on.length === 0 ? [this.place.id] : [p.who, ...p.sees.map((s) => s.id)]) if ('bind' in satisfy(ask, { '?me': { ref: it }, '?it': { ref: it }, '?place': { ref: this.place.id } }, this.scene)) out.push({ name: d.name, on: it, ticks: ticks + (this.times(d, it) - 1) * (d.every ?? 0) });
    }
    return out.sort((a, b) => a.ticks - b.ticks || by(a.name, b.name) || by(a.on, b.on)).slice(0, 12);
  }
  /** What can be done here and now, the most sensible first. The order depends on what is so, and not on who breathed last. */
  private offers(b: SimBeing, about: Id | undefined): Offer[] {
    const out: { readonly o: Offer; readonly rank: number }[] = [], bodies: { readonly id: Id; readonly far: number }[] = [], reach = Math.max(NEARBY, ...this.deeds.map((d) => (byItself(d) ? 0 : shownFrom(d))));
    for (const id of new Set([...this.present(), ...this.place.exits.map((e) => e.to), ...this.sides.keys()])) {
      const at = id === b.id ? null : this.now(id);
      if (!at) continue;
      const far = away(this.extent(id, at), b.x, b.z);
      if (far <= reach || this.sides.has(id)) bodies.push({ id, far });
    }
    const add = (d: Deed, arg: string | null, on: Id | null, far: number, account?: Account): void => {
      const t = attempt(d, arg, b.id, on, this.place.id, this.scene);
      if (!t || t.quiet) return;
      const ok = 'bind' in t, bind: Bind = ok ? t.bind : on === null ? {} : { '?it': { ref: on } };
      // What would cost somebody the story they are in is told so, and comes after what goes on with it.
      const ends = d.id === 'settle' && on !== null ? this.ends(on, b.id) : '', rank = (ok ? 0 : 1000) + (ends === '' ? 0 : 40) + this.sense(d, b.id, on) + (on !== null && on === about ? -30 : 0) + 6 * Math.floor(far / 2000);
      // A stone that stands for something told two ways is no name for it.
      const stone = d.id === 'settle' && on !== null ? this.siteOf.get(on)?.params['mark-of'] : undefined, told = stone === undefined ? undefined : this.world.paradoxes.find((x) => x.id === stone);
      out.push({ rank, o: { deed: arg === null ? d.id : `${d.id}:${arg}`, ...(on === null ? {} : { on }), name: told ? settling(told, this.world) : phrase(d, arg, bind, this.scene), why: [d.id === 'talk' && on !== null ? d.why.replace(/^They (\S+) what they\b/, (_x, say: string) => { const [is] = pronounOf(this.world, on); return is === 'they' ? `They ${say} what they` : `${cap(is)} ${say}s what ${is}`; }) : d.why, d.id === 'ask' && this.unmet(on) ? noName(cap(this.name(on as Id))) : '', ends.trim(), owing(d, bind, (x) => this.name(x), true)].filter(Boolean).join(' '), ...(account ? { side: { fact: account.key, says: account.says } } : {}), ready: ok, ...(ok ? {} : { need: t.need }), far: metres(far) } });
    };
    for (const d of this.deeds) {
      if (byItself(d)) continue;
      if (d.on.length === 0) { add(d, null, null, 0); continue; }
      for (const { id, far } of bodies) {
        if (d.id === 'vouch') {
          const sides = this.accounts(id);
          if (sides.length > 0) { for (const s of sides) { const k = this.toSide(b.id, id, s.key) ?? far; if (k <= NEARBY + 4000) add(d, s.key, id, k, s); } continue; }
        }
        if (far > shownFrom(d)) continue;
        if (far > 3000 && (d.id === 'look' || (d.id === 'vouch' && !this.wavers(id)))) continue;
        if (d.id === 'give') { for (const x of b.carries.slice(0, 4)) add(d, x, id, far); continue; }
        add(d, null, id, far);
      }
    }
    // Two that read the same would be one button twice, so each says what it is done to.
    const same = new Map<string, number>();
    for (const { o } of out) same.set(o.name, (same.get(o.name) ?? 0) + 1);
    return out.sort((x, y) => x.rank - y.rank || by(x.o.on ?? '', y.o.on ?? '') || by(x.o.deed, y.o.deed)).map(({ o }) => ((same.get(o.name) ?? 0) > 1 && !o.side && o.on !== undefined && !o.name.includes(this.name(o.on)) ? { ...o, name: `${o.name}: ${this.name(o.on)}` } : o));
  }
  /** Whether one more name would tell here: there are two accounts of it, or it is something one leans on or walks over and is short of names. */
  private wavers(id: Id): boolean {
    const s = this.siteOf.get(id);
    return this.sides.has(id) || (s !== undefined && this.names(id) < this.dial('firm') && weightOf(s) === 'solid');
  }
  /** Lower is more sensible. */
  private sense(d: Deed, me: Id, on: Id | null): number {
    switch (d.id) {
      case 'cross': return 12;
      case 'hold': case 'converge': return 14;
      case 'settle': return 28;
      case 'talk': return on !== null && this.line(me, on)?.fresh ? 16 : 48;
      case 'take': return 20;
      case 'vouch': return on !== null && this.wavers(on) ? 24 : 62;
      case 'ask': return 30;
      case 'give': return on !== null && this.wants(on).some((w) => w.that && !Array.isArray(w.that) && 'has' in w.that) ? 18 : 40;
      case 'put': return 52;
      case 'unvouch': return 56;
      case 'look': return this.state.did[me]?.includes(`look:${on ?? ''}`) ? 90 : 60;
      default: return 10;
    }
  }

  hash(): Hex { return sha256(canonical(this.state)); }
}

/** What is said where a name is given that does not count. */
const noName = (who: string, you = false): string => `${who} still ${you ? 'count' : 'counts'} as somebody nobody has met, and until that changes ${you ? 'your' : 'that'} name does not count.`;
/** What is remembered of a want that was said aloud, told by its words: a list of wants changes, and its places with it. */
const lineOf = (w: Want): string => `want${tag(w.says ?? '').toString(36)}`;
/** An account told from what tells its body apart from the others. */
export function inWords(s: Site, all: readonly Site[]): string {
  const other = all.find((x) => x !== s) as Site, out: string[] = [], m = (mm: number): string => String(metres(mm)), more = (a: number, b: number, yes: string, no: string): void => { if (Math.abs(a - b) > 200) out.push(`${a > b ? yes : no} (${m(a)} m)`); };
  if (s.form !== other.form) out.push(`a ${s.form}`);
  if (s.stuff !== other.stuff) out.push(`of ${s.stuff}`);
  more(s.size[0], other.size[0], 'wide', 'narrow');
  more(s.size[1], other.size[1], 'high', 'low');
  if (s.params['state'] !== other.params['state'] && typeof s.params['state'] === 'string') out.push(s.params['state']);
  const dx = s.at[0] - other.at[0], dz = s.at[2] - other.at[2];
  if (dist(0, 0, dx, dz) > 1000) out.push(`the one to the ${['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((bearing(dx, dz) + 64) >> 7) & 7] ?? ''}`);
  return out.length === 0 ? `${s.name}, as one account has it.` : `${cap(out.join(', '))}.`;
}
