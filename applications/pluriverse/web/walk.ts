/** Walk: the place itself, and everything that can be done in it. */
import type { Cloud, Vec3 } from '../splat/cloud.js';
import { landHigh, seaPose, skyPose, weatherPose } from '../splat/grown.js';
import type { Underfoot } from '../splat/grown.js';
import { addBody, addGround, graft, handOf, keyOf, lampsOf, landApart, lightOf, mouthOf, overOf, paintPlace, pose, removeBody, repaint, scansOf, underfoot, wear } from '../splat/paint.js';
import type { Painting } from '../splat/paint.js';
import { condense, nightEyes, underwater } from '../splat/renderer.js';
import type { Camera, Light, ObjectState } from '../splat/renderer.js';
import { Refusal, WALKER } from '../src/bytes.js';
import { inShort, sentence } from '../src/codex.js';
import { pronounOf } from '../src/view.js';
import type { Why } from '../src/codex.js';
import { MARKER, SWORE, isWay, named as namedIn, narrated, parseDeed, readDeeds, tallied } from '../src/deeds.js';
import type { Landed, Session, Tried } from '../src/engine.js';
import { away, WADE, cellAt, middle, nearest, open, outline, seaAt, weightOf } from '../src/ground.js';
import { standing as asSworn } from '../src/place.js';
import { awaits, losing, lostBySettling, nowLine, threads } from '../src/quests.js';
import { BACK, nowhere } from '../src/next.js';
import { astray, record, stage } from '../src/replay.js';
import { beingOf, inWords, visitorId } from '../src/sim.js';
import { Walk } from '../src/together.js';
import type { Act, Being, CastMember, Commit, Deed, Fact, Hex, Id, Intent, Offer, Percept, Place, PlayRecord, Pubkey, Sim, SimBeing, SimEvent, Site, UniverseId, V3, Val } from '../src/types.js';
import { ENGINE, FORM, TICKS, WORLD, isRef, scanOf } from '../src/vocab.js';
import type { App, Arrival, Pane, Quality } from './app.js';
import { Eye, ROUND, between as upBetween, bulky, clamp, framing, mix, off, smooth, solidOf, spotsOf, toward } from './eye.js';
import type { Free, Solid } from './eye.js';
import { signed } from './codexpane.js';
import { bringing, rechecked, replayed } from './loom.js';
import { PACKS } from '../packs/index.js';
import { doneWith, openDesk } from './rules.js';
import type { Left } from './shelf.js';
import { alike, between, inOneLine, lookFor, makeTurn, midway, otherwise, reasonOf, sightIn } from './turn.js';
import type { Apart, Otherwise, Relative, Side, Stood, Turn, View } from './turn.js';
import { clarity, plain } from './ui.js';
import type { Child } from './ui.js';

/** Somewhere on the ground that a hand has pointed out: a long press, B on a keyboard (then it is a step in front of whoever walks), or files let go over the picture. */
export interface Pointed { readonly how: 'held' | 'key' | 'dropped'; /** mm. */ readonly at: V3; /** What stands there, if a thing was pointed at. */ readonly on: Id | null; readonly files: readonly File[] }
/** A hand that has the place while something is being put down in it. It is asked every frame what it holds, and that is drawn as something nobody has said yet. */
export interface Grip {
  /** What is held, as it stands now. One that differs only in where it is and which way it faces is moved; otherwise it is painted again. */
  what(): Site | Being;
  /** What was taken up, when it stands here already: it is left where it was, very faint. */
  readonly lifted: Id | null;
  /** Every frame, after the picture is drawn: the line at the top and the big button are the hand's until it lets go. */
  frame(now: number): void;
  /** A finger has come down on it, or a second one beside the first. */
  grasp(): void;
  /** To this spot on the ground, mm: it was dragged so far, or the spot was tapped. */
  drag(x: number, z: number): void;
  /** What two fingers have done since the second came down: 1024ths of a turn, clockwise, and how many times as far apart they are. */
  twist(turn: number, times: number): void;
  /** Every finger has left it. */
  rest(): void;
  /** True when the key meant something to it. */
  key(code: string, shift: boolean): boolean;
}
/** A part of the picture, CSS px. */
export interface Room { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export interface WalkPane extends Pane {
  /** Lends the place to a hand, or takes it back. */
  lend(g: Grip | null): void;
  /** Where whoever is driven stands, mm, and which way the eye looks, radians. */
  stance(): { readonly at: V3; readonly yaw: number } | null;
  /** Where the ground, or the water over it, lies under a spot of the picture, CSS px. Millimetres; null where there is only sky. */
  under(x: number, y: number): readonly [x: number, z: number] | null;
  /**
   * The picture as it will be when the eye has settled with what is in hand, a second or so after it was lent. Gives where a point, metres, is in it, CSS px: null when that
   * is outside what is free, or behind the ground or a wall. `body`: it is only to be seen, and may stand behind the words at the top. Null when nobody stands anywhere.
   */
  settled(): ((p: Vec3, body?: boolean) => readonly [x: number, y: number] | null) | null;
  /** The part of the picture that a hand has to itself: what it holds is over none of the rest. CSS px. */
  room(): Room;
  /** More for a thing's card, asked for each time one opens. */
  cardAlso(fn: (id: Id) => Child | null): () => void;
  /** Whoever builds listens here. Until somebody does, a long press, B and a dropped file do nothing, and nothing says that they might. */
  onPoint(fn: (p: Pointed) => void): () => void;
  /** Another row under "What can be done here", asked for each time that sheet opens. */
  offerAlso(fn: () => Child | null): () => void;
  /** The place as it stands this moment, for whoever takes a copy of it. */
  now(): { readonly place: Place; readonly states: Readonly<Record<Id, string>>; readonly hour: number } | null;
  /** Whether the walk is only being tried. What it leaves is told to nobody, and is taken back when it ends. */
  readonly trying: boolean;
  /** Ends a walk that was only tried: nothing of it is kept, and the one before it is where it was left. Gives back the world it was tried in. */
  drop(): UniverseId;
  /** Everybody where they were written, and the visitor with nothing done yet: a story is walked again from here. `place`: where it begins, if that is not here. */
  anew(place?: Id): Promise<void>;
  /** Something has just been put down here. For a while, or until it has been walked away from, the big button offers one's word for it where it takes names to hold. */
  made(id: Id): void;
  /** Words over the head of somebody who is here, for as long as they take to read. */
  say(who: Id, text: string): void;
  /** The run under way. App.session is this. */
  readonly session: Session | null;
  /** The run under way, for as long as anybody else is in it. App.along is this. */
  readonly along: Walk | null;
  /** One tick of a run that others are in, whatever is on the screen: they do not wait for this page to draw. Otherwise nothing. */
  pulse(): void;
  /** Everything the run makes happen, tick by tick. App.onEvents is this. */
  onEvents(fn: (e: readonly SimEvent[]) => void): () => void;
  /** Compiles, paints and starts the place the app now points at (app.u, app.place). The run before it has been kept already. */
  arrive(o?: Arrival): Promise<void>;
  frame(now: number): void;
  inspect(id: Id): void;
  dispute(paradoxId: string): void;
  openRift(to: UniverseId): void;
  /** Ends the run, says in the news where it was kept, and goes on from the same spot. main.ts moves app.u to what this returns. */
  keep(note?: string): UniverseId;
  /** What has happened since the last run was kept, for whoever has to write it down; and where every run so far left everyone, this one as well. */
  run(): PlayRecord | null;
  left(): readonly Left[];
  /** Where runs left everyone before the page was loaded, or in another window: the next one goes on from there. */
  recall(xs: readonly Left[]): void;
  /** Runs n ticks now, without waiting for frames. */
  step(n: number): void;
  hash(): Hex;
  info(): Record<string, unknown>;
}

// ── measures ────────────────────────────────────────────────────────────────────────────

/** Milliseconds in a tick, and the most of them that one frame may make up for. Past that the world is simply slower. */
const TICK = 1000 / TICKS, MOST = 5;
const FINE: Readonly<Record<Quality, number>> = { high: 1, medium: 0.6, low: 0.35 };
/** What the far side of a door is painted with, and how much of it: it is seen through a slot. */
const BEYOND = 0.3, DEEP = 46;
const TURN = ROUND / 1024;
/** Beats a second of two accounts of one body, slower than breath so that it never flickers. */
const BEAT = 0.3;
/** How long a body takes to come out of mist, and how long one takes to go. */
const COMING = 1500, GOING = 900;
/** A finger that moved less than this, for less than this long, has tapped. */
const NUDGE = 11, BRIEF = 480;
/** How much nearer the eye than they are boards and all that is on them are put in order, metres: more than half a stroke of the ground beneath them. */
const BOARDS = 1.1;
/** Where the thumb rests before the stick is pushed at all, and where it is pushed all the way, CSS px. */
const REST = 9, FULL = 44;
/** Headings the stick can ask for. Few enough that a steady thumb writes one line in the run's log and not a hundred. */
const HEADINGS = 32;

const m = (v: number): number => v / 1000;
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);
const idOf = (v: Val | undefined): Id | null => (isRef(v) ? v.ref : typeof v === 'string' ? v : null);
const isSite = (w: Site | Being): w is Site => 'stuff' in w;
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
/** Whether two places are one and the same with its land otherwise. */
const relaid = (a: Place, b: Place): boolean => a.id === b.id && a.ground.n === b.ground.n && a.ground.cell === b.ground.cell;
/** Whether two places lie on the same ground, so that what is painted of one will do for the other but for the bodies that differ. */
function sameLand(a: Place, b: Place): boolean {
  const g = a.ground, k = b.ground;
  return a === b || (a.id === b.id && a.seed === b.seed && g.n === k.n && g.cell === k.cell && g.sea === k.sea && a.dials.tide === b.dials.tide && a.dials.weather === b.dials.weather && JSON.stringify(a.look) === JSON.stringify(b.look) && JSON.stringify(a.paths) === JSON.stringify(b.paths) && same(g.base, k.base));
}
/** Everything about a body that its paint depends on. */
const paintOf = (w: Site | Being): string => (isSite(w) ? JSON.stringify([w.form, w.stuff, w.size, w.turn, w.m, w.name, w.params]) : JSON.stringify([w.form, w.name, w.look]));

// ── what is drawn ───────────────────────────────────────────────────────────────────────

/** One body on the screen, and how much of it has come. */
interface Shown {
  readonly key: string; w: Site | Being; paint: string;
  /** When it began to come, and when it began to go: ms, or 0. */
  born: number; going: number;
  /** How settled it looks now, and how settled it is: 0..1000. */
  drawn: number; goal: number;
  /** How thin it looks now, and how thin it is, for want of names: 0 solid .. 1. */
  airy: number; airs: number;
  /** Of an account of what is told two ways: whether it has all the names it takes, and how much of that is to be seen by now, 0..1. */
  stands: boolean; whole: number;
  /** Metres and radians. */
  x: number; y: number; z: number; turn: number;
  state: string;
  /** In somebody's hand. */
  held: Id | null;
  /** Something about it moves of itself, so it is drawn afresh each frame. */
  readonly lively: boolean;
  /** Drawn thin because it stands between the eye and whoever is walking. */
  thin: number;
  /** How much of it has lifted off, or has not gathered yet, while the world turns: 0 none .. 1 all of it. */
  leaves: number;
  /** It must be drawn once more. */
  due: boolean;
}
/** Small numbers in words, for the beginning of a line. */
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
/** Forms with a part that turns or swings, and hulls, which answer the sea. */
const LIVELY: ReadonlySet<string> = new Set(['bell', 'mill', 'wheel', 'waterwheel', 'windmill', 'dish', 'mast', 'boat', 'ship', 'rift', 'waystone', 'fire', 'flag', 'banner']);

/** A place on the screen: the one walked in, or the far side of a door. */
interface Scene {
  place: Place; /** What it was painted from. */ readonly from: Place; readonly painting: Painting; readonly uni: number;
  /** What its keys end in. */ readonly end: string;
  readonly density: number;
  readonly bodies: Map<string, Shown>;
  /** What is left to paint, a body at a time. */
  rest: Generator<Painting, Painting> | null;
  under: Underfoot | null;
  /** Where it is drawn, against where it is: a far side that does not lie in the same coordinates is laid against its door. Metres. */
  offset: Vec3;
  /** Until this many metres from its door. */
  readonly reach: number;
  /** Everything comes at once, without mist. */
  plain: boolean;
}
/** Where somebody was at the tick before and is at this one. Metres, radians. */
interface Track { x0: number; y0: number; z0: number; a0: number; x: number; y: number; z: number; a: number; act: SimBeing['act']; pace: number; ago: number; seen: boolean }
/** Somebody else's kept run of this place: where they were, every second tick. */
interface Ghost { readonly commit: Commit; readonly who: Id; readonly being: Being; readonly name: string; readonly from: number; readonly ticks: number; readonly steps: number[]; /** Unfinished: still being replayed. */ sim: Sim | null; next: number }
interface Door { readonly site: Id; readonly to: UniverseId; readonly place: Id; readonly scene: Scene; readonly at: Vec3; readonly turn: number; readonly half: readonly [number, number]; readonly shape: 'lens' | 'arch'; light: Light; /** How far it stands open, 1 as it is made. */ wide: number }
/** A body as it stands in a run just now, and how settled it is there. Metres, radians; `thin` as in Shown. */
interface Standing extends Stood { readonly focus: number; readonly thin: number; readonly x: number; readonly y: number; readonly z: number; readonly turn: number }
/** What the keys of another universe's bodies end in, for as long as they stand beside those that are here. */
const THERE = '@there';
/** The place as it is in another universe, standing in the same painting while the world turns to it. */
interface Beyond {
  readonly to: Relative; /** The run it was held against, and the one that is walked in once the world has turned. */ readonly from: Session; readonly s: Session; /** What that was read from. */ readonly saw: string; readonly tick: number;
  readonly scene: Scene;
  /** The keys of what is not there, or not so. */
  readonly apart: ReadonlySet<string>;
  /** What stands in both: how settled it is there, and where, if that is not where it is here. */
  readonly both: ReadonlyMap<string, { readonly focus: number; readonly thin: number; readonly to: Standing | null }>;
  /** Still to be painted, a little at a time, and whether all of it is on the screen. */
  readonly todo: (() => void)[]; ready: boolean;
  /** The ground that does not lie the same. */
  patches: ReadonlySet<string>;
  /** Water, sky or air are not the same either, so the place is painted whole again once one is there. */
  afresh: boolean;
  readonly light: Light; readonly at: Standing | null; /** What is not the same there as here, to the eye as it is now. */ readonly unlike: () => Apart; readonly says: (where: string) => string; /** What there is to say to whoever goes over. */ readonly tells: readonly string[];
  /** How far everything was turned when it was drawn last; and one is on the way over. */
  share: number; landing: boolean;
}
/** What a finger or a key is doing. */
interface Touch { readonly id: number; readonly x0: number; readonly y0: number; readonly at: number; x: number; y: number; far: number; /** Frames it has been seen to lie still in. */ still: number; kind: 'stick' | 'look' | 'pinch' | 'done' | 'grab' | 'twist' }
/** The key of what a hand holds. */
const HELD = '+held';

export function makeWalk(app: App): WalkPane {
  const { ui, sound, plv, renderer } = app, { h } = ui, key = plv.me.pub, me = visitorId(key), canvas = document.getElementById('world') as HTMLCanvasElement;
  const el = h('section', { class: 'pane', 'aria-label': 'The place you are in' });

  // ── the run ──
  let session: Session | null = null, percept: Percept | null = null, owed = 0, last = 0;
  const wants: Intent[] = [], ears = new Set<(e: readonly SimEvent[]) => void>(), tracks = new Map<Id, Track>();
  type Onward = ReturnType<Session['onward']>;
  /** Where the last run in each universe and place left everyone, and what the visitor had with them wherever that was. */
  const onwards = new Map<string, Left>(); let luggage: CastMember | null = null;
  /** A run that was not kept, on its way back to where it was left. */
  let catching: { readonly run: PlayRecord; readonly log: PlayLog; readonly ticks: number; at: number; i: number; readonly done: () => void } | null = null;
  type PlayLog = NonNullable<Commit['play']>['log'];

  /** The run, while somebody else is in it: it goes at one pace for all of them, and is not this page's to stop, to hurry or to replace. */
  const along = (): Walk | null => (session instanceof Walk && !session.over && !session.alone ? session : null);
  /** When it last ticked, and the turns it had come to: what was asked last waits to be taken up while those do not move. */
  let beaten = 0, turnsAt = -1;
  const live = (): Session => { if (!session) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.'); return session; };
  const bodyOf = (s: Session, id: Id = s.who): SimBeing | undefined => s.sim.state.beings.find((b) => b.id === id);
  const words = (): ReturnType<typeof plv.words> => plv.words(live().u);
  const nameOf = (id: Id): string => { const s = live(), w = s.place.beings.find((b) => b.id === id) ?? s.place.sites.find((x) => x.id === id && !x.side?.out) ?? s.place.sites.find((x) => x.id === id); return id === me ? 'you' : w && isSite(w) && w.params['mark-of'] !== undefined ? MARKER : w?.name || s.place.exits.find((e) => e.to === id)?.name || (s instanceof Walk && s.walkers.find((x) => x.who === id)?.name) || s.sim.cast.find((c) => c.who === id)?.name || words().name(id); };
  const slot = (u: UniverseId, place: Id): string => `${u}|${place}`;
  /** A walk that is only tried, with what was remembered before it: when it is over the world stands as it stood before, with the walks that were kept in it and all that was built. */
  let trial: { readonly of: Tried; readonly had: ReadonlyMap<string, Left>; readonly luggage: CastMember | null } | null = null;
  const putBack = (): UniverseId => {
    const t = trial; if (!t) return app.u; trial = null; onwards.clear(); for (const [k, x] of t.had) onwards.set(k, x); luggage = t.luggage;
    session = null; percept = null; return plv.leaveOff(t.of);
  };
  /** The story begins again: the walk so far is kept where walks are, and what it changed is not what one walks into. */
  async function anew(place?: Id): Promise<void> { ui.closeSheet(); await app.enter(live().u, place, { fresh: true, ...(trial ? { trying: true } : {}) }); }
  const remember = (u: UniverseId, on: Onward): void => { onwards.set(slot(u, on.place), { ...on, u, at: Date.now() }); const mine = on.cast.find((c) => c.who === me); if (mine) luggage = mine; };

  /** What the clock of a universe says to whoever comes into one of its places now. It goes on whichever of them one is in, and to the same place in another universe one's own hour goes along. */
  const clockIn = (u: UniverseId, place: Id): number => { const s = session; return Math.max(onwards.get(slot(u, place))?.clock ?? 0, s && (s.u === u || s.place.id === place) ? s.sim.state.tick : 0); };
  /** A session for where the app now points, with everyone where they were left, and the visitor with what they had. */
  function begin(o: Arrival, { u, place }: { readonly u: UniverseId; readonly place: Id } = app, bag = luggage): Session {
    // From the beginning is that for every place of the world, and for whatever one had picked up.
    if (o.fresh) { const home = plv.written(u); for (const k of [...onwards.keys()]) if ([u, home].some((x) => k.startsWith(slot(x, '')))) onwards.delete(k); luggage = null; }
    const had = o.fresh ? undefined : onwards.get(slot(u, place)), was = session, as = o.as ?? had?.as ?? me;
    const look = { place, as, ...(o.through === undefined ? {} : { through: o.through }), ...(o.year === undefined ? {} : { year: o.year }) };
    const clock = o.fresh ? 0 : clockIn(u, place);
    // Somebody who was put elsewhere since, or taken out, is not brought back to where the last run left them.
    const then = was && was.place.id === place && !o.fresh && !o.turning ? was : null, now = then ? plv.world(u) : null, put = (id: Id): boolean => then !== null && now !== null && (now.get(id, 'kind') !== then.world.get(id, 'kind') || JSON.stringify(now.get(id, 'at')) !== JSON.stringify(then.world.get(id, 'at')));
    const mine = as === me && !o.fresh ? bag : null, name = plv.who(key).name;
    const them = had?.cast.find((c) => c.who === as) ?? null, others = (had?.cast ?? []).filter((c) => c.who !== as && c.driver === 'rule' && !put(c.who));
    const self = (carrying: boolean): CastMember => {
      const at = o.at ?? them?.at;
      return { who: as, driver: 'person', ...(as === me ? { name } : {}), ...(at ? { at } : {}), ...(carrying ? { carries: (mine ?? them)?.carries ?? [] } : {}), ...((mine ?? them)?.did ? { did: (mine ?? them)?.did ?? [] } : {}), ...(mine?.wears === undefined ? {} : { wears: mine.wears }) };
    };
    const tries: (() => Session)[] = [
      () => plv.play(u, { ...look, clock, cast: [...others, self(true)] }), () => plv.play(u, { ...look, clock, cast: [self(false)] }), () => plv.play(u, { ...look, clock }),
    ];
    for (const go of o.fresh ? tries.slice(2) : tries.slice(0, -1)) try { return go(); } catch (e) { if (!(e instanceof Refusal) || e.reason === 'nobody') throw e; }
    return (tries[2] as () => Session)();
  }

  /** What is asked of whoever is driven, one thing a tick: what was last tapped or pressed first, then the stick. */
  const push = { x: 0, z: 0, /** What was last sent. */ sx: 0, sz: 0, /** An errand is under way, and the stick waits until it is let go or pushed another way. */ held: false };
  /** Whether this visitor has done anything at all yet. Until they have, one thing is offered and no more. */
  let begun = false;
  const want = (i: Intent): void => { begun = true; hasty = false; if (i.do !== 'look') { push.held = push.x !== 0 || push.z !== 0; push.sx = 0; push.sz = 0; } wants.push(i); if (wants.length > 4) wants.shift(); };
  const feed = (s: Session): void => {
    if (s instanceof Walk) { if (s.over || s.turns === turnsAt) return; turnsAt = s.turns; }
    const i = wants.shift();
    if (i) { s.act(i); return; }
    if (push.held || (push.x === push.sx && push.z === push.sz)) return;
    // Whoever takes the stick has given up the errand, which must not stop them when something can be done from here.
    if (push.x !== 0 || push.z !== 0) onway = false;
    push.sx = push.x; push.sz = push.z; s.act(push.x === 0 && push.z === 0 ? { do: 'stop' } : { do: 'walk', x: push.x, z: push.z });
  };

  /** When this page last had anybody live through anything: another window may have gone on since. */
  let lived = 0;
  /** One tick, and what came of it. */
  const once = (s: Session): readonly SimEvent[] => {
    lived = Date.now();
    if (catching) {
      const { log } = catching;
      for (; log[catching.i]?.[0] === catching.at; catching.i++) { const [, who, what] = log[catching.i] as PlayLog[number]; s.act(what, who); }
      s.tick(); snap(s); catching.at++;
      if (catching.at >= catching.ticks) { const { done } = catching; catching = null; push.sx = push.sz = 0; sense(s); done(); }
      return [];
    }
    feed(s);
    const heard = s.tick(); snap(s);
    if (heard.length > 0 || s.sim.state.tick % 4 === 0) sense(s);
    return heard;
  };
  /** Runs until the world does something the page must answer, or n ticks have gone. */
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      const s = session; if (!s) return;
      const heard = once(s);
      if (heard.length > 0) { for (const f of ears) f(heard); hear(s, heard); }
      if (!catching && s === session && s.full && !along()) { app.keep(); ui.tell('That was a long walk. It is kept, and you go on from here.', { tone: 'good' }); }
    }
  };
  /** A page that is put away must not lose the part of a run it had not come back to yet. */
  const hurry = (): void => { while (catching && session) once(session); };
  for (const e of ['visibilitychange', 'pagehide']) window.addEventListener(e, () => { if (document.hidden || e === 'pagehide') hurry(); }, { capture: true });

  /** Notes where everyone is, so that what is drawn can pass smoothly from the last tick to this one. */
  function snap(s: Session, still = false): void {
    const fellows = new Set(s instanceof Walk ? s.walkers.filter((w) => !w.you).map((w) => w.who) : []), { state } = s.sim, mine = bodyOf(s), slow = s.place.dials.light > 0, had = new Set(tracks.keys());
    for (const b of state.beings) {
      had.delete(b.id);
      const p = slow && b.id !== s.who && mine ? s.sim.seen(b.id, mine.x, mine.z) : b, t = tracks.get(b.id);
      if (!p) { if (t) t.seen = false; continue; }
      const x = m(p.x), y = m(p.y), z = m(p.z), a = p.turn * TURN, ago = 'ago' in p ? p.ago : 0, jump = !t || still || !t.seen || Math.hypot(t.x - x, t.z - z) > 1.2;
      if (!t || jump) { tracks.set(b.id, { x0: x, y0: y, z0: z, a0: a, x, y, z, a, act: p.act, pace: t?.pace ?? 0, ago, seen: true }); continue; }
      // What somebody else has set about comes a moment late, and where they are is put right then: they are brought there over a few ticks.
      const k = fellows.has(b.id) ? 0.45 : 1; t.x0 = t.x; t.y0 = t.y; t.z0 = t.z; t.a0 = t.a; t.x = mix(t.x, x, k); t.y = mix(t.y, y, k); t.z = mix(t.z, z, k); t.a = t.a + off(a, t.a) * k; t.act = p.act; t.ago = ago;
      t.pace = mix(t.pace, Math.hypot(t.x - t.x0, t.z - t.z0) * TICKS, 0.4);
    }
    for (const id of had) tracks.delete(id);
    const old = slow ? s.sim.late(s.who) : null, { tick } = s.sim.state;
    // Whoever set off faster than their own light meets the light of it all at once, and there is nothing to be seen of it after that. While it is watched, the setting off is seen from where it was.
    if (old || !moment?.shade) { late = old; off0 = null; } else if (late) { off0 ??= { t: tick - late.ago, at: tick }; late = tick - off0.at > 100 ? null : wentThen(s, off0.t + tick - off0.at); }
    if (mine) tread(s, mine);
  }
  let /** When the drawing of it was last brought up to where it is. */ lateAt = 0, late: ReturnType<Sim['late']> = null, off0: { readonly t: number; readonly at: number } | null = null;
  /** Where whoever walks was at a tick, from what is remembered of their way. */
  function wentThen(s: Session, t: number): typeof late {
    const l = s.sim.state.trail[s.who] ?? []; let i = l.length - 1; while (i > 0 && (l[i]?.[0] ?? 0) > t) i--; const e = l[i], n = l[i + 1]; if (!e || !late) return null;
    const k = n && e[5] === 1 ? clamp((t - e[0]) / Math.max(1, n[0] - e[0]), 0, 1) : 0, to = n ?? e;
    return { ...late, x: mix(e[1], to[1], k), y: mix(e[2], to[2], k), z: mix(e[3], to[3], k), turn: e[5] === 1 && to !== e ? Math.atan2(to[1] - e[1], e[3] - to[3]) / TURN : e[4], act: e[5] === 1 ? 'walk' : 'still', ago: s.sim.state.tick - t };
  }
  const where = (t: Track, k: number): { x: number; y: number; z: number; turn: number } => ({ x: mix(t.x0, t.x, k), y: mix(t.y0, t.y, k), z: mix(t.z0, t.z, k), turn: t.a0 + off(t.a, t.a0) * k });

  // ── feet ──
  const falls = new Map<number, number>(), worn = new Map<number, number>(); let cell = -1, stride = 0, wornAt = 0;
  function tread(s: Session, b: SimBeing): void {
    const g = s.place.ground, c = cellAt(g, b.x, b.z), v = Math.hypot(b.vx, b.vz) / 1000;
    if (c !== cell && c !== -1 && v > 0) { const n = (falls.get(c) ?? 0) + 1; falls.set(c, n); if (n % 2 === 0) worn.set(c, n); }
    cell = c; stride += v;
    if (stride < (v > 0.12 ? 1.35 : 0.72) || b.act === 'fallen') return;
    stride = 0;
    const deck = c === -1 ? undefined : s.place.sites[g.owner[c] ?? -1], kind = c === -1 ? 0 : g.kind[c], stuff = deck?.stuff ?? '';
    sound.play('step', seaAt(g, s.place.dials, s.sim.state.tick).y - b.y > 60 ? 'water' : kind === 3 ? (/stone|brick|tile|metal|iron|glass/.test(stuff) ? 'stone' : 'wood') : kind === 4 ? 'stone' : s.place.look.ground);
  }

  // ── the place, painted ──
  let scene: Scene | null = null, next: Scene | null = null, door: Door | null = null, due = false, sent = 0, drawnCloud: Cloud | null = null, lampsDue = true, suited = 0;
  const ghosts: Ghost[] = []; let ghostly: Commit[] | null = null;

  /** How settled a thing now is, by the names it has here and now: the same rule it was compiled with. */
  const settled = (w: Site | Being, names: number, firm = live().place.dials.firm): ReturnType<typeof asSworn> => {
    const need = isSite(w) && w.params['mark-of'] === undefined ? firm : 0;
    return !isSite(w) || need === 0 || names === w.names.length ? w : asSworn(w.focus, names, need);
  };
  /** Sets how a thing is to look from now on. It comes to look so over a moment. */
  const settle = (b: Shown, to: { readonly focus: number; readonly thin?: number }): void => { const airy = (to.thin ?? 0) / 1000; if (to.focus !== b.goal || airy !== b.airs) { b.goal = to.focus; b.airs = airy; b.due = true; } };
  /** The state a thing is in, as it is painted. A stone that has a moment in it is lit. */
  const stateOf = (s: Session, w: Site | Being, facts?: Readonly<Record<string, readonly Val[]>>): string => {
    const v = (facts ?? s.sim.state.facts[w.id])?.['state']?.[0] ?? (isSite(w) ? w.params : w.look)['state'];
    if (isSite(w) && w.form === 'waystone') return s.world.get(w.id, 'leads-to') !== undefined ? 'held' : typeof v === 'string' ? v : '';
    // Where it is the state itself that is told two ways, each account keeps its own.
    if (isSite(w) && w.side?.out && typeof w.params['state'] === 'string' && s.place.sites.some((x) => x.id === w.id && !x.side?.out && x.params['state'] !== w.params['state'])) return w.params['state'];
    return typeof v === 'string' ? v : '';
  };
  const statesOf = (s: Session): Record<Id, string> => Object.fromEntries([...s.place.sites.filter((w) => !w.side?.out), ...s.place.beings].map((w) => [w.id, stateOf(s, w)] as const).filter(([, v]) => v !== ''));

  const shownOf = (key: string, w: Site | Being, state: string, focus: number, born: number): Shown => ({
    key, w, paint: paintOf(w), born, going: 0, drawn: focus, goal: focus, x: m(w.at[0]), y: m(w.at[1]), z: m(w.at[2]), turn: w.turn * TURN, state, held: null, airy: isSite(w) ? (w.thin ?? 0) / 1000 : 0, airs: isSite(w) ? (w.thin ?? 0) / 1000 : 0, stands: false, whole: 0,
    lively: !isSite(w) || LIVELY.has(w.form) || FORM.get(w.form)?.group === 'body' || (w.side !== undefined && w.side.of > 1), thin: 0, leaves: 0, due: true,
  });
  /** Whether anything on the screen may be waiting for a scan; what has been painted from one and still shows none of it; and the lines on an open card that tell how it goes. */
  let scansDue = false; const tried = new Set<string>(), telling = new Set<{ readonly at: HTMLElement; tell(): void }>();
  /** Lays out a place to be painted, as there is time: the ground first. */
  function lay(place: Place, density: number, o: { readonly into?: Painting; readonly uni?: number; readonly offset?: Vec3; readonly reach?: number; readonly plain?: boolean; readonly states?: Readonly<Record<Id, string>> } = {}): Scene {
    const uni = o.uni ?? 0, rest = paintPlace(place, { density, uni, ...(o.states ? { states: o.states } : {}), ...(o.into ? { into: o.into } : {}),
      // The opening in a stone is a hand wide. Painted coarsely it would close, and there would be nothing to look through.
      ...(uni === 0 ? { finer: (w: Site | Being): number => (isSite(w) && mouthOf(w.form, [1, 1, 1]) ? 1 : 0) } : {}) }), first = rest.next();
    due = true; scansDue = true;
    return { place, from: place, painting: first.value, uni, end: uni ? '@' + uni : '', density, bodies: new Map(), rest: first.done ? null : rest, under: null, offset: o.offset ?? [0, 0, 0], reach: o.reach ?? Infinity, plain: o.plain ?? false };
  }
  /** Paints one more thing. False when there is no more. */
  function paintNext(sc: Scene, now: number): boolean {
    if (!sc.rest) return false;
    const { version } = sc.painting, r = sc.rest.next(), s = session, start = sc.from.start;
    if (r.done) sc.rest = null; else if (sc.painting.version === version) return true;
    due = true;
    const by = new Map([...sc.from.sites, ...sc.from.beings].map((w) => [keyOf(w) + sc.end, w] as const));
    for (const b of sc.painting.bodies.values()) {
      if (b.uni !== sc.uni || (b.kind !== 'site' && b.kind !== 'being') || sc.bodies.has(b.key)) continue;
      const w = by.get(b.key); if (!w) continue;
      const state = s && sc.uni === 0 ? stateOf(s, w) : '';
      const one = shownOf(b.key, w, state, w.focus, sc.plain ? 0 : now); sc.bodies.set(b.key, one); if (s && sc.uni === 0 && isSite(w) && w.side) { one.stands = stands(s, w); one.whole = one.stands ? 1 : 0; if (w.side.out && state !== '' && state !== w.params['state']) again(sc, one, state); }
      if (Math.hypot(w.at[0] - start[0], w.at[2] - start[2]) > sc.reach * 1000) sc.rest = null;
    }
    if (!sc.rest && sc === scene) { reconcile(sc, now); lampsDue = true; }
    return true;
  }
  /** Makes what is drawn agree with the place as it now is: only what differs is painted again, comes, or goes. */
  function reconcile(sc: Scene, now: number): void {
    const s = session; if (!s || sc.rest) return;
    const { place } = s, wanted = new Set<string>(), born = sc.plain ? 0 : now; sc.place = place;
    for (const w of [...place.sites, ...place.beings]) {
      const key = keyOf(w) + sc.end, had = sc.bodies.get(key), state = stateOf(s, w); wanted.add(key);
      if (!had) { addBody(sc.painting, place, w, { key, density: sc.density, uni: sc.uni, state }); sc.bodies.set(key, shownOf(key, w, state, w.focus, born)); due = true; continue; }
      if (had.going) { had.going = 0; had.born = born; }
      if (had.paint !== paintOf(w) || had.state !== state) { repaint(sc.painting, place, key, w, state); had.paint = paintOf(w); had.state = state; due = true; }
      had.w = w; if (isSite(w)) { had.x = m(w.at[0]); had.y = m(w.at[1]); had.z = m(w.at[2]); had.turn = w.turn * TURN; had.held = null; } settle(had, w); had.due = true;
    }
    for (const b of sc.bodies.values()) if (!wanted.has(b.key) && !b.key.startsWith('+') && !b.going) b.going = sc.plain ? 1 : now;
    lampsDue = true; scansDue = true;
  }
  /** Bodies the place does not have by itself: the visitor, others who were brought, things made in play. Their keys begin with a plus. */
  function extra(sc: Scene, w: Site | Being, now: number, o: { readonly key?: string; readonly pale?: number; readonly state?: string; readonly at?: number } = {}): Shown {
    const key = o.key ?? '+' + w.id, had = sc.bodies.get(key); if (had) return had;
    addBody(sc.painting, sc.place, w, { key, density: isSite(w) ? sc.density : 1, uni: sc.uni, ...(o.pale === undefined ? {} : { pale: o.pale }), ...(o.state === undefined ? {} : { state: o.state }) }); due = true; scansDue = true;
    const b = shownOf(key, w, o.state ?? '', isSite(w) ? w.focus : 700, o.at ?? now); sc.bodies.set(key, b); return b;
  }
  const shownFor = (id: Id, sc: Scene | null = scene): Shown | undefined => sc?.bodies.get(id + sc.end) ?? sc?.bodies.get('+' + id) ?? sc?.bodies.get('+' + id + sc.end) ?? (sc ? [...sc.bodies.values()].find((b) => b.w.id === id && isSite(b.w) && !b.w.side?.out && !b.key.startsWith('+run')) : undefined);

  /** Puts a session on the screen. What is on the same ground stays, and only what is different changes. */
  function present(s: Session, now: number, o: { readonly plain?: boolean; readonly over?: Scene | null; readonly seen?: boolean } = {}): void {
    if (!beyond?.landing) turn.end();
    next = null; ghosts.length = 0; ghostly = null; falls.clear(); worn.clear(); cell = -1; heardBy = null; shut();
    tracks.clear(); snap(s, true);
    if (beyond && scene && s.u === beyond.to.u) landed(beyond, scene, s, now);
    else if (scene && scene.uni === 0 && (sameLand(scene.place, s.place) || (!scene.rest && !o.over && relaid(scene.place, s.place)))) {
      // Where only the lie of the land is another, as when a bridge is put up, what has come stands on the old land while the new is painted behind it.
      if (!sameLand(scene.place, s.place)) next = lay(s.place, FINE[app.quality], { plain: true, states: statesOf(s) });
      for (const b of scene.bodies.values()) if (b.key.startsWith('+') && b.key !== '+' + s.who && b.key !== '+late' && !b.going) b.going = now;
      // What was seen through the door has come already: only the rest of what is new takes its time.
      if (scene.rest) scene.place = s.place; else { const { plain } = scene; scene.plain = plain || o.seen === true; reconcile(scene, now); scene.plain = plain; }
    } else if (o.over || (scene && scene.uni !== 0 && sameLand(scene.place, s.place))) {
      // The far side is on the screen already, thinly painted. It stays until the same place has been painted in full.
      if (o.over) scene = o.over; if (scene) scene.place = s.place; next = lay(s.place, FINE[app.quality], { plain: true, states: statesOf(s) });
    } else { scene = lay(s.place, FINE[app.quality], { states: statesOf(s), plain: o.plain ?? false }); patched = false; }
    lampsDue = true; if (scene) body(s, scene, now, true); sense(s);
  }
  /** The body of whoever is driven, before anyone else's. */
  function body(s: Session, sc: Scene, now: number, whole = false): void {
    for (const b of s.sim.state.beings) {
      if (sc.bodies.has(b.id + sc.end) || sc.bodies.has('+' + b.id) || (s.place.beings.some((w) => w.id === b.id) && (sc.rest || b.id !== s.who))) continue;
      const c = s.sim.cast.find((x) => x.who === b.id); if (!c) continue;
      extra(sc, beingOf(c, s.place), now, { at: whole ? now - COMING * 0.45 : now });
    }
  }
  /** Spends a little time on whatever is not painted yet: the place, then its finer self, then the far side of a door, then others who walked here. */
  function work(now: number, ms: number): void {
    const until = performance.now() + ms, sc = scene, s = session; if (!sc || !s) return;
    do {
      if (sc.rest) { paintNext(sc, now); if (!sc.under && sc.bodies.size > 2) sc.under = underfoot(sc.painting, sc.place, { density: sc.density, uni: sc.uni }); continue; }
      if (beyond) {
        const y = beyond, one = y.todo.shift(); if (one) { one(); if (y.todo.length === 0) due = true; continue; }
        if (scansDue) { if (!fetched(sc) && !fetched(y.scene)) scansDue = false; continue; }
        if (!sc.under) { sc.under = underfoot(sc.painting, sc.place, { density: sc.density, uni: sc.uni }); due = true; }
        return;
      }
      if (next) { if (paintNext(next, now)) continue; swap(now); return; }
      if (!sc.under && sc.uni === 0) { sc.under = underfoot(sc.painting, sc.place, { density: sc.density, uni: sc.uni }); due = true; continue; }
      if (door?.scene.rest) { paintNext(door.scene, now); continue; }
      if (scansDue) { if (!fetched(sc) && !(door && fetched(door.scene))) scansDue = false; continue; }
      if (haunt(s, sc, now)) continue;
      return;
    } while (performance.now() < until);
  }
  /** What is drawn from a scan and is still waiting for it. One that has been opened is painted; the rest are opened, or sent for. True when one was painted, and there may be more. */
  function fetched(sc: Scene): boolean {
    for (const x of scansOf(sc.painting)) {
      const b = sc.bodies.get(x.key), name = `${x.key} ${x.hash}`; if (x.shown > 0 || !b) continue;
      if (!x.here) { void app.hang(x.hash); continue; }
      if (tried.has(name)) continue; tried.add(name); again(sc, b, b.state); return true;
    }
    return false;
  }
  app.onScan((hash, hung) => { if (hung) for (const k of tried) if (k.endsWith(hash)) tried.delete(k); if (hung || app.scans.has(hash)) scansDue = true; for (const x of telling) if (x.at.isConnected) x.tell(); else telling.delete(x); });
  /** When the machine turns out to be quicker or slower than was thought, the same place is painted again to suit it, behind the one on the screen. */
  function suit(s: Session, now: number): void {
    const sc = scene, want = FINE[app.quality]; if (!sc) return;
    if ((sc.density === want && !patched) || sc.rest || next || beyond || (door && !patched) || opening || sc.uni !== 0) { suited = now; return; }
    if (now - suited > (want < sc.density || patched ? 500 : 2500)) { suited = now; next = lay(s.place, want, { plain: true, states: statesOf(s) }); }
  }
  /** The other painting takes the place of the one on the screen, in one frame. */
  function swap(now: number): void {
    const s = session, n = next; if (!s || !n) return;
    const was = scene; next = null; patched = false; shut(); scene = n; n.plain = true; reconcile(n, now); n.plain = false; body(s, n, now);
    for (const b of n.bodies.values()) { b.born = 0; const old = was ? [...was.bodies.values()].find((x) => x.w.id === b.w.id && (!isSite(x.w) || !isSite(b.w) || x.w.side?.i === b.w.side?.i)) : undefined; if (old) { b.drawn = old.drawn; b.airy = old.airy; b.whole = old.whole; } }
    ghosts.length = 0; ghostly = null; lampsDue = true; due = true; look(s);
  }

  // ── what is seen of it ──
  let within = false, bare = false, spot: { readonly at: Vec3; readonly until: Id | null } | null = null, soonest: { readonly key: string; readonly from: number } | null = null, quest: ReturnType<typeof nowLine> | null = null, asked = false;
  /** What can be known from where the visitor stands: taken in a few times a second, and after anything happens. */
  function sense(s: Session): void {
    percept = s.perceive(); look(s);
    const b = bodyOf(s); if (!b) return;
    within = s.place.sites.some((w) => { if (w.side?.out) return false; const o = outline(w), d = Math.hypot(b.x - o.x, b.z - o.z); if (o.hollow > 0) return d < o.hollow && w.size[1] > 2600 && w.form !== 'stones'; if (w.params['roof'] !== true) return false; const a = -o.turn * TURN, x = (b.x - o.x) * Math.cos(a) - (b.z - o.z) * Math.sin(a), z = (b.x - o.x) * Math.sin(a) + (b.z - o.z) * Math.cos(a); return Math.abs(x) < o.hw && Math.abs(z) < o.hd; });
    if (spot && (b.act !== 'walk' || b.push !== null)) spot = null;
    // Where nothing stands and nothing is asked, what there is to do is to begin.
    bare = percept.quests.every((x) => x.done) && s.place.sites.length === 0 && s.place.beings.length === 0;
    const q = bare && points.size > 0 ? { text: 'Nothing stands here yet. Put something down.' } : nowLine(percept.quests); if (q.text !== quest?.text) { asked = false; onway = false; } quest = q;
    // Where to go for it is where what comes first can be done, which is not always where the story points.
    const n = percept.next; if (!bare && n?.asked && n.how === 'go' && n.at) quest = { text: q.text, at: n.at, ...(n.on === undefined ? {} : { on: n.on }) };
    // Somebody is wherever they are now, and not where the story left them.
    const them = quest.on === undefined || quest.on === s.who ? undefined : bodyOf(s, quest.on), sees1 = them && s.sim.seen(them.id, b.x, b.z); if (them && sees1 && quest.at) quest = { text: quest.text, at: [sees1.x, sees1.y, sees1.z], on: them.id };
  }
  /** Brings the things of the place up to date with the run: where they are, what state they are in, how many stand behind them. */
  function look(s: Session): void {
    const sc = scene, mine = bodyOf(s); if (!sc || !mine || sc.place !== s.place) return;
    const now = performance.now(), hands = new Map<Id, Id>(); for (const b of s.sim.state.beings) for (const c of b.carries) hands.set(c, b.id);
    const stand = new Set<Id>();
    if (beyond) return;
    for (const b of sc.bodies.values()) {
      if (b.key === '+' + raised?.site.id || b.key === HELD) continue;
      if (!isSite(b.w) || b.w.side?.out || b.key.startsWith('+run')) { if (!isSite(b.w)) { const state = stateOf(s, b.w); if (state !== b.state && !b.key.startsWith('+')) again(sc, b, state); } else if (b.w.side?.out) named(s, b, b.w); continue; }
      const { id } = b.w, seen = s.sim.seen(id, mine.x, mine.z), hand = hands.get(id) ?? null; stand.add(id);
      if (hand !== b.held) { b.held = hand; b.due = true; }
      // What is supposed or denied is nowhere in the run, and is seen all the same.
      if (!seen && !hand && b.w.m !== 'Asserted') continue;
      if (!seen && !hand) { if (!b.going) b.going = now; continue; }
      if (b.going) { b.going = 0; b.born = now; b.due = true; }
      if (seen && (m(seen.x) !== b.x || m(seen.y) !== b.y || m(seen.z) !== b.z)) { b.x = m(seen.x); b.y = m(seen.y); b.z = m(seen.z); b.turn = seen.turn * TURN; b.due = true; }
      const state = stateOf(s, b.w, seen?.facts); if (state !== b.state) { again(sc, b, state); lampsDue = true; }
      settle(b, settled(b.w, new Set((seen?.facts['vouched'] ?? []).map(idOf)).size)); if (b.w.side) b.stands = stands(s, b.w);
    }
    if (sc.rest || sc.uni !== 0) return;
    // Something made since the place was laid out has no body yet.
    for (const id of [...Object.keys(s.sim.state.things), ...hands.keys()]) if (!stand.has(id)) {
      const w = madeIn(s, id, mine); if (w) extra(sc, w, now, { state: String(s.sim.state.facts[id]?.['state']?.[0] ?? '') });
    }
  }
  /** Something made in the run, as a thing that stands. */
  function madeIn(s: Session, id: Id, mine: SimBeing): Site | null {
    const f = s.sim.state.facts[id] ?? {}, form = String(f['form']?.[0] ?? s.world.text(id, 'form', 'bundle')), at = s.sim.state.things[id] ?? [mine.x, mine.y, mine.z, 0], plain = FORM.get(form);
    if (plain?.group === 'body') return null;
    return { id, form, stuff: String(f['stuff']?.[0] ?? s.world.text(id, 'stuff', plain?.stuff ?? 'clay')), at: [at[0], at[1], at[2]], turn: at[3], size: [(plain?.size[0] ?? 0.5) * 1000, (plain?.size[1] ?? 0.5) * 1000, (plain?.size[2] ?? 0.5) * 1000], name: String(f['name']?.[0] ?? s.world.text(id, 'name', '')) || nameOf(id), focus: 600, m: 'Asserted', names: [], facts: [], params: {} };
  }
  /** The names given here to an account that is not the one walked. */
  const sworeTo = (s: Session, w: Site): number => s.sim.state.beings.filter((b) => !w.names.includes(b.id) && (s.sim.state.facts[b.id]?.[SWORE] ?? []).some((v) => { const [id, k] = String(v).split('|'); return id === w.id && k !== undefined && w.facts.includes(k); })).length;
  /** The account not walked here gathers names too, when somebody gives it one. */
  const named = (s: Session, b: Shown, w: Site): void => { settle(b, settled(w, w.names.length + sworeTo(s, w))); b.stands = stands(s, w); };
  /** Whether whoever walks has sworn to an account, here. */
  const mine1 = (s: Session, w: Site): boolean => (w.side?.out ? sworeIt(s, w) : sworn(s, w.id).includes(s.who) && ((s.sim.state.did[s.who] ?? []).includes(`vouch-together:${w.id}`) || !s.place.sites.some((x) => x.id === w.id && x.side?.out && sworeIt(s, x))));
  /** Whether whoever walks has sworn to this very account of a thing, whichever others they have sworn to. */
  const sworeIt = (s: Session, w: Site): boolean => w.names.includes(s.who) || (s.sim.state.facts[s.who]?.[SWORE] ?? []).some((v) => { const [id, k] = String(v).split('|'); return id === w.id && k !== undefined && w.facts.includes(k); });
  /** Whether an account of what is told two ways has the names it takes to be firm. Where no number of names makes a thing firm, one's own is what one goes by. */
  const stands = (s: Session, w: Site): boolean => { const need = w.params['mark-of'] === undefined ? s.place.dials.firm : 0; return need > 0 ? (w.side?.out ? w.names.length + sworeTo(s, w) : sworn(s, w.id).length) >= need : mine1(s, w); };
  function again(sc: Scene, b: Shown, state: string): void { repaint(sc.painting, sc.place, b.key, b.w, state); b.state = state; b.due = true; due = true; }

  // ── what has the screen for a while ──
  /** Words to be read, something to be watched, or both. One is over before the next begins, and a tap ends any that asks nothing. */
  interface Moment {
    readonly words?: { readonly title?: string; readonly text: string; readonly foot?: string; readonly alone?: boolean };
    /** A thing whose own face the words are written on, where they fit there. */
    readonly wall?: Site;
    /** The picture it is seen in. Asked for when it begins, with the part of the screen that is free by then. */
    readonly view?: (free: Free) => Camera | null;
    /** Milliseconds. Infinity: until it is tapped. */
    readonly ms: number;
    /** Whether it is over for another reason than the time. */
    readonly over?: () => boolean;
    readonly begin?: () => void;
    /** Once it has been read. */
    readonly after?: () => void;
    /** Something else to do than to go on, a size smaller under it. */
    readonly more?: { readonly label: string; readonly run: () => void; /** Why it is the first thing to do, where it is: going on is then the other. */ readonly first?: string };
    /** The world waits while it is up, if something in it is counting down. */
    readonly still?: boolean;
    /** The world waits while it is looked at: whoever it is of would walk out of the picture. */
    readonly held?: boolean;
    /** Whom it is of. When they walk off, the picture goes along. */
    readonly whom?: Id;
    /** Of what is told two ways, the account that this is about: it stands there whole for as long, and the other draws back. Both of them where `out` is null. */
    readonly account?: { readonly id: Id; readonly out: boolean | null };
    /** The eye turns with something, once it is there. */
    readonly pan?: (v: Camera, dt: number) => Camera;
    /** Whose light is waited for: they have their name over them. */
    readonly shade?: boolean;
    /** Things that have their names over them in this picture, because there is more than one to be told apart. */
    readonly plates?: readonly { readonly w: Site; readonly text: string }[];
  }
  const moments: Moment[] = []; let moment: Moment | null = null, /** The size of the picture that it was set for. */ framed = '', count = 0, spent = 0, view: Camera | null = null, stood: readonly number[] | null = null, wall: { readonly quad: readonly Vec3[] } | null = null;
  /** What has a name more than it had, and does not firm until somebody is looking. */
  const firming = new Set<Id>();
  /** Milliseconds that words are kept up for. */
  const long = (text: string, hold?: number): number => (hold === undefined ? 2000 + text.length * 66 : (hold * 1000) / TICKS);
  const boxOf = (sel: string): DOMRect | null => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && r.height > 0 ? r : null; };
  /** The part of the picture that nothing is written over. */
  function clear(): Free {
    const wide = canvas.clientWidth, high = canvas.clientHeight, alone = document.querySelector('#words.on, .walled') !== null, y = (v: number): number => 1 - (2 * v) / high, read = boxOf('#words.on'), button = boxOf('#offer:not([hidden]) .big'), foot = lying() ? button : read ?? button, side = sideways() ? boxOf('#sheets .sheet:not(.going)') : null;
    return { left: lying() && read ? clamp((2 * read.right) / wide - 0.94, -0.84, 0.3) : -0.84, right: side ? clamp((2 * side.left) / wide - 1.08, 0.1, 0.84) : 0.84, top: y(Math.max(56, ...(alone ? [] : [boxOf('#news.on')?.bottom ?? 0, boxOf('#now:not([hidden])')?.bottom ?? 0])) + 14), foot: y((foot?.top ?? high * 0.8) - 16) };
  }
  /** Held sideways a phone has its words beside the picture, and not under it. */
  const lying = (): boolean => canvas.clientHeight <= 500;
  const sideways = (): boolean => sheeted() && !(phone() && canvas.clientHeight > 500);
  const shape = (): { readonly fov: number; readonly aspect: number } => { const wide = canvas.clientWidth, high = canvas.clientHeight; return { fov: high > wide ? 1.12 : 0.88, aspect: wide / high }; };
  /** Small bodies that could stand in the way of a view, but for those it is of. */
  const about = (s: Session, but: readonly Id[]): { readonly at: Vec3; readonly wide: number; readonly tall: number }[] => s.sim.state.beings.filter((b) => !but.includes(b.id)).map((b) => ({ at: [m(b.x), m(b.y), m(b.z)] as Vec3, wide: 0.4, tall: 1.8 }));
  const land = (s: Session): Solid => { const g = s.place.ground; return solid(s, g.sea < -100_000 ? -Infinity : m(seaAt(g, s.place.dials, s.sim.state.tick).y)); };
  /** Small things that stand about somebody and are high enough to hide them: a stone, a post, a stall. */
  const posts = (s: Session, x: number, z: number): { readonly at: Vec3; readonly wide: number; readonly tall: number; readonly much: number }[] => s.place.sites.filter((w) => !w.side?.out && w.size[1] > 1000 && Math.max(w.size[0], w.size[2]) < 5000).flatMap((w) => { const far = Math.hypot(m(w.at[0]) - x, m(w.at[2]) - z); return far > 8 || far < 0.5 ? [] : [{ at: [m(w.at[0]), m(w.at[1]), m(w.at[2])] as Vec3, wide: Math.min(far - 0.32, m(Math.max(w.size[0], w.size[2])) / 2 + 0.2), tall: m(w.size[1]), much: 1.6 }]; });
  /** Two who stand together, from beside whoever is spoken to: the face of the one who speaks, and enough of the other to know that it is you. */
  function facing(them: Id): (free: Free) => Camera | null {
    return (free) => {
      const s = live(), a = bodyOf(s), b = bodyOf(s, them); if (!a || !b || Math.hypot(a.x - b.x, a.z - b.z) > 16_000) return null;
      const yaw = Math.atan2(b.x - a.x, a.z - b.z), low = b.act === 'fallen' || stateOf(s, s.place.beings.find((x) => x.id === them) ?? beingOf({ who: them }, s.place)) === 'asleep' ? 0.5 : 1.1;
      const near = Math.hypot(a.x - b.x, a.z - b.z) < 4500, side = shape().aspect < 1 ? 0.85 : 0.7;
      // Somebody is as wide as their shoulders, and more in a cloak: so each is taken a little outward, or the edge of the picture goes through them.
      const apart = Math.max(1, Math.hypot(a.x - b.x, a.z - b.z)), ox = near ? ((b.x - a.x) / apart) * 0.45 : 0, oz = near ? ((b.z - a.z) / apart) * 0.45 : 0;
      return framing(land(s), [[m(b.x) + ox, m(b.y) + low + 0.75, m(b.z) + oz], [m(b.x) + ox, m(b.y) + low - 0.45, m(b.z) + oz], ...(near ? [[m(a.x) - ox, m(a.y) + 1.75, m(a.z) - oz] as Vec3] : [])], { ...shape(), free, yaw: yaw + side, pitch: 0.08, least: near ? 3.1 : 3.4, from: m(a.y), things: [...about(s, [them, s.who]), ...posts(s, m(b.x), m(b.z)), { at: [m(a.x), m(a.y), m(a.z)], wide: 0.5, tall: 1.8, much: 3 }], round: 1.9, face: yaw });
    };
  }
  /** Other things that could stand large in front of these: a jetty, a boat, a wall. Each as spots along it. */
  const before1 = (s: Session, ws: readonly Site[], pts: readonly Vec3[]): { readonly at: Vec3; readonly wide: number; readonly tall: number; readonly much: number }[] => s.place.sites.filter((w) => !w.side?.out && !ws.some((x) => x.id === w.id) && Math.max(w.size[0], w.size[2]) > 1200 && pts.some((p) => Math.hypot(p[0] - m(w.at[0]), p[2] - m(w.at[2])) < 50)).flatMap((w) => {
    const [hw, hd] = [m(w.size[0]) / 2, m(w.size[2]) / 2], along = hw >= hd, r = along ? hw : hd, n = Math.min(4, Math.ceil(r / 3)), t = w.turn * TURN, dx = along ? Math.cos(t) : -Math.sin(t), dz = along ? Math.sin(t) : Math.cos(t);
    return Array.from({ length: n * 2 - 1 }, (_, i) => { const k = n === 1 ? 0 : ((i - n + 1) / (n - 1)) * (r - Math.min(hw, hd)); return { at: [m(w.at[0]) + dx * k, m(w.at[1]), m(w.at[2]) + dz * k] as Vec3, wide: Math.min(hw, hd) + 0.6, tall: m(w.size[1]) + 1, much: 0.7 }; });
  });
  /** Things that stand, all of them in one picture, and whoever walks in it too if they are near. */
  function inView(all: readonly Site[]): (free: Free) => Camera | null {
    // Several accounts of a thing on one spot are one thing to look at.
    const [first1] = all, ws = first1 && all.every((w) => Math.hypot(w.at[0] - first1.at[0], w.at[2] - first1.at[2]) < 600) ? [first1] : all;
    return (free) => {
      const s = live(), a = bodyOf(s); if (!a || ws.length === 0) return null;
      // Of several long things on a tall screen the ends may run out of the picture: they are told apart by how they lie, and small they are only lines.
      const { aspect } = shape(), pts = ws.flatMap((w) => spotsOf(w, ws.length > 1, aspect));
      const mid: Vec3 = [pts.reduce((k, p) => k + p[0], 0) / pts.length, 0, pts.reduce((k, p) => k + p[2], 0) / pts.length], far = Math.hypot(mid[0] - m(a.x), mid[2] - m(a.z));
      // Whoever is so far off that both would be small is left out of it. Whoever is in it is in it with both shoulders.
      if (ws.length === 1 && far < clamp(3 * m(Math.max(...(ws[0] as Site).size)), 14, 45)) { const k = 0.4 / Math.max(0.1, far), x = m(a.x) + (m(a.x) - mid[0]) * k, z = m(a.z) + (m(a.z) - mid[2]) * k; pts.push([x, m(a.y), z], [x, m(a.y) + 1.7, z]); }
      const w = ws[0] as Site, slender = Math.max(w.size[0], w.size[2]) > 2.2 * Math.min(w.size[0], w.size[2]), long = slender && Math.max(w.size[0], w.size[2]) > 8000, from = Math.atan2(mid[0] - m(a.x), m(a.z) - mid[2]), axis = w.turn * TURN + (w.size[0] >= w.size[2] ? Math.PI / 2 : 0), end = Math.cos(off(axis, from)) >= 0 ? axis : axis + Math.PI;
      // A long thing is looked at along itself on a tall screen, and more from the side on a wide one: so all of it is in the picture, and large.
      const yaw = ws.length > 1 || !slender ? from : end + (off(from, end) >= 0 ? 1 : -1) * (aspect < 1 ? 0.42 : 0.85);
      // Room is left over the farthest of several, where its name goes.
      return framing(land(s), pts, { ...shape(), free: ws.length > 1 ? { ...free, top: free.top - 0.2 } : free, yaw, /* Long ones lie on the land and are told apart from above. What hangs or stands is seen from where people are. */ pitch: ws.length === 1 ? 0.24 : long ? 0.36 : 0.1, least: 5, from: m(a.y) + 2, things: [...about(s, [s.who]), ...(ws.length > 1 ? before1(s, ws, pts) : far < 12 ? [{ at: [m(a.x), m(a.y), m(a.z)] as Vec3, wide: 0.35, tall: 1.8, much: 1.4 }] : [])], ...(long ? {} : { steep: ws.length > 1 ? 2 : 1.4 }), ...(ws.length > 1 ? { near: long ? 2.4 : 1.2 } : {}) });
    };
  }
  /** The face of a thing that whoever walks could read from: its four corners, from the top left as they see it, metres. Null where it has none that is large enough. */
  function faceOf(s: Session, w: Site): { readonly quad: readonly Vec3[]; readonly yaw: number } | null {
    const a = bodyOf(s), t = w.turn * TURN; if (!a) return null; const [hw, hh, hd] = [m(w.size[0]) / 2, m(w.size[1]), m(w.size[2]) / 2];
    let best: { readonly n: number; readonly half: number; readonly out: number; readonly worth: number } | null = null;
    for (const [n, half, out] of [[t, hw, hd], [t + Math.PI, hw, hd], [t + Math.PI / 2, hd, hw], [t - Math.PI / 2, hd, hw]] as const) {
      const x = m(w.at[0]) + Math.sin(n) * out, z = m(w.at[2]) - Math.cos(n) * out, worth = (m(a.x) - x) * Math.sin(n) - (m(a.z) - z) * Math.cos(n); if (worth > 0.05 && half > 0.9 && (!best || half * Math.min(1.5, worth) > best.half * Math.min(1.5, best.worth))) best = { n, half, out, worth };
    }
    if (!best || hh < 1.5) return null;
    const { n, half, out } = best, tall1 = shape().aspect < 1, wide = Math.min(half * 0.9, tall1 ? 1.35 : 2.3), top = Math.min(hh - 0.2, 3.3), low = Math.max(0.3, top - wide * (tall1 ? 2.3 : 1.3)), rx = -Math.cos(n), rz = -Math.sin(n);
    // Before the part of it that is nearest whoever stands there, and not at its middle, which may be ten steps off.
    const slide = clamp((m(a.x) - m(w.at[0])) * rx + (m(a.z) - m(w.at[2])) * rz, -(half - wide), half - wide), cx = m(w.at[0]) + Math.sin(n) * (out + 0.06) + rx * slide, cz = m(w.at[2]) - Math.cos(n) * (out + 0.06) + rz * slide, y = m(w.at[1]);
    return { quad: [[cx - rx * wide, y + top, cz - rz * wide], [cx + rx * wide, y + top, cz + rz * wide], [cx + rx * wide, y + low, cz + rz * wide], [cx - rx * wide, y + low, cz - rz * wide]], yaw: n + Math.PI };
  }
  const written = h('div', { class: 'borne', style: 'display:none', role: 'status' }), script = h('p'); written.append(script); el.append(written);
  /** Lays the words on the face they stand on, whichever way the eye comes to it. */
  function lettering(): void {
    const q = wall?.quad.map((p) => renderer.project(p)), show = q !== undefined && q.every((p) => p.shown), v = show ? '' : 'none'; if (written.style.display !== v) written.style.display = v; if (!show || !q) return;
    const [a, b, c, d] = q; if (!a || !b || !c || !d) return; const w = written.offsetWidth || 1, t = written.offsetHeight || 1;
    // The one flat map that takes the corners of the element to the corners of the face.
    const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x, dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y, k = dx1 * dy2 - dx2 * dy1 || 1, g = (dx3 * dy2 - dx2 * dy3) / k, e = (dx1 * dy3 - dx3 * dy1) / k;
    const n = (x: number): string => x.toFixed(6); written.style.transform = `matrix3d(${[(b.x - a.x + g * b.x) / w, (b.y - a.y + g * b.y) / w, 0, g / w, (d.x - a.x + e * d.x) / t, (d.y - a.y + e * d.y) / t, 0, e / t, 0, 0, 1, 0, a.x, a.y, 0, 1].map(n).join(',')})`;
  }
  const queue = (...ms: readonly Moment[]): void => { moments.push(...ms); };
  /** Somebody is on their way into a place, and what it says of itself is not on the screen yet. */
  let coming = 0;
  /** Whether what a world or a place says of itself is still to be seen, and be it only as it fades: nothing else is written over that. */
  const premised = (): boolean => { const e = document.getElementById('premise'); return coming > 0 || (e !== null && getComputedStyle(e).visibility !== 'hidden'); };
  /** The eye is still on its way back from a card that the world waited for. */
  let backing = false;
  /** What is about to run out waits for a card to be read, and then until one can see again where one stands, unless one has set off already. */
  const paused = (): boolean => { if ((!eye.passing && eye.away === 0) || wants.length > 0 || push.x !== 0 || push.z !== 0) backing = false; return (moment?.still === true || (!moment && backing)) && percept?.soon.some((x) => x.ticks < 90 * TICKS) === true; };
  /** The eye has a long way to go to what the words are about, and they wait until it is nearly there. */
  let afar = false; const farOff = (on: boolean): void => { if (on !== afar) document.getElementById('frame')?.classList.toggle('afar', afar = on); };
  /** Ends what is up now, if anything is. */
  function onward(): void {
    farOff(false); if (!moment) return; if (moment.wall || firming.size > 0) { wall = null; written.style.display = 'none'; ui.walled(false); } if (!moments.some((x) => x.view)) firming.clear();
    const { after } = moment; backing = moment.still === true && view !== null; moment = null; view = null; ui.words(null); after?.();
  }
  const goOn = (x: Moment): void => { const { more } = x, on = (then?: () => void): void => { if (afar) return; onward(); then?.(); }, to = (): void => on(more?.run); if (more?.first !== undefined) { ui.offer({ label: more.label, note: more.first, run: to, more: { label: 'Go on', run: () => on() } }); return; } ui.offer({ label: 'Go on', run: () => on(), ...(more ? { more: { label: more.label, run: to } } : {}) }); };
  /** Begins the next, or ends the one that is up when it has been up long enough. */
  function staged(s: Session, now: number, dt: number): void {
    if (moment) {
      // What is being read elsewhere is not running out here.
      if (afar && (!view || eye.away > 0.72)) farOff(false);
      if (!sheeted() && !afar) spent += dt * 1000;
      // A phone turned over is another picture.
      const size = `${canvas.clientWidth} ${canvas.clientHeight}`; if (size !== framed) { framed = size; if (wall) { const { begin: _, ...again1 } = moment; moments.unshift(again1); moment = null; view = null; wall = null; written.style.display = 'none'; ui.walled(false); return; } if (view) { view = moment.view?.(clear()) ?? view; count++; } }
      if (view && (push.x !== 0 || push.z !== 0 || now - eye.touched < 200)) view = null;
      const them = view && moment.whom !== undefined ? bodyOf(s, moment.whom) : undefined;
      const me1 = them && bodyOf(s), gone = them && me1 && stood ? Math.max(Math.hypot(them.x - (stood[0] ?? 0), them.z - (stood[1] ?? 0)), Math.hypot(me1.x - (stood[2] ?? 0), me1.z - (stood[3] ?? 0))) : 0;
      if (them && me1 && gone > (them.act === 'walk' || me1.act === 'walk' ? 2600 : 700)) { stood = [them.x, them.z, me1.x, me1.z]; const to = moment.view?.(clear()); if (to) { view = to; count++; } }
      // A card that another waits behind stays until it is put away: the next would come up under the finger that was meant for this one.
      if (spent < 700 || moments.length > 0 || holding || !(spent > moment.ms || moment.over?.() === true)) return;
      onward();
    }
    if (moments.length === 0) entitle(s);
    if (moments.length === 0 || opening || catching || crossing || beyond || grip || sheeted() || bodyOf(s)?.act === 'fallen' || premised()) return;
    moment = moments.shift() ?? null; if (!moment) return; count++; spent = 0; framed = `${canvas.clientWidth} ${canvas.clientHeight}`; moment.begin?.();
    const x = moment, face = x.wall ? faceOf(s, x.wall) : null, high = canvas.clientHeight;
    if (face && x.words) {
      ui.walled(true); ui.words(null); goOn(x);
      const seen = framing(land(s), face.quad, { ...shape(), free: clear(), yaw: face.yaw, pitch: 0.02, least: 2.4, from: m(bodyOf(s)?.y ?? 0), round: 0.3 }), px = Math.hypot(face.quad[0]![0] - face.quad[1]![0], face.quad[0]![2] - face.quad[1]![2]) / 2 / (Math.tan(seen.fov / 2) * Math.hypot(seen.eye[0] - (face.quad[0]![0] + face.quad[1]![0]) / 2, seen.eye[2] - (face.quad[0]![2] + face.quad[1]![2]) / 2)) * high;
      // The element is as large as it will be drawn, so its letters are the size they say they are.
      const tall = px * ((face.quad[0]![1] - face.quad[3]![1]) / Math.hypot(face.quad[0]![0] - face.quad[1]![0], face.quad[0]![2] - face.quad[1]![2])); script.textContent = x.words.text; written.style.width = `${Math.round(px)}px`; written.style.height = `${Math.round(tall)}px`; written.style.display = '';
      let size = Math.min(34, px / 9); for (; size > 17; size -= 1) { script.style.fontSize = `${size}px`; if (script.offsetHeight < tall * 0.86) break; }
      if (size > 17) { view = seen; wall = { quad: face.quad }; return; }
      written.style.display = 'none'; ui.walled(false);
    }
    ui.words(x.words ?? null); if (x.words) goOn(x);
    view = (face ? framing(land(s), face.quad, { ...shape(), free: clear(), yaw: face.yaw, pitch: 0.06, least: 3, from: m(bodyOf(s)?.y ?? 0), round: 0.6 }) : x.view?.(clear())) ?? null; const them = x.whom === undefined ? undefined : bodyOf(s, x.whom), me1 = bodyOf(s); stood = them && me1 ? [them.x, them.z, me1.x, me1.z] : null;
    farOff(x.words !== undefined && view !== null && cam !== null && !ui.reducedMotion && Math.hypot(view.eye[0] - cam.eye[0], view.eye[2] - cam.eye[2]) > 30);
  }

  // ── a frame ──
  const eye = new Eye(); let hourAt = -1e9, light: Light | null = null, first = 0, arrived = 0, /** When the ground was last not there. */ mistAt = -1e9, cam: Camera | null = null, stats: ReturnType<typeof renderer.render> | null = null;
  const solid = (s: Session, sea: number): Solid => solidOf(s.place, sea, (id) => s.sim.state.things[id] !== undefined, (x, z) => landHigh(s.place, x, z));
  const hourOf = (s: Session, k: number): number => s.sim.hourAt(k - 1);
  /** Sets an object where it is, moved by as much as its place is. */
  const moved = (sc: Scene): { setObject(obj: number, o: ObjectState): void } => {
    const [x, y, z] = sc.offset; if (x === 0 && y === 0 && z === 0) return renderer;
    return { setObject: (obj, o) => { const at = [...(o.m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])]; at[3] = (at[3] ?? 0) + x; at[7] = (at[7] ?? 0) + y; at[11] = (at[11] ?? 0) + z; renderer.setObject(obj, { ...o, m: at }); } };
  };
  function drawLand(sc: Scene, at: Vec3, sea: number, t: number): void {
    const r = moved(sc), from: Vec3 = [at[0] - sc.offset[0], at[1] - sc.offset[1], at[2] - sc.offset[2]], get = (k: string): readonly { readonly obj: number; readonly name: string }[] => sc.painting.bodies.get(k + sc.end)?.parts ?? [];
    for (const x of get('sky')) r.setObject(x.obj, skyPose(from));
    for (const x of get('water')) r.setObject(x.obj, seaPose(sc.place, sea, t, x.name));
    for (const x of get('weather')) r.setObject(x.obj, weatherPose(sc.place, from, t, x.name));
    if (sc.offset[0] !== 0 || sc.offset[1] !== 0 || sc.offset[2] !== 0) for (const k of ['ground', 'far']) for (const x of get(k)) r.setObject(x.obj, {});
  }
  /** How much of each account of one body there is, the one walked here and the others: they take turns, slowly. */
  const beat = (t: number, out: boolean): number => { const k = ui.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * ROUND * BEAT); return out ? 0.88 - 0.42 * k : 0.04 + 0.42 * k; };
  /** The lights of the place as they burn now. An account that has its names gives its light, and one that makes room for it on the same spot gives none. */
  function lampsNow(sc: Scene, s: Session): Light['lamps'] {
    const all = [...sc.bodies.values()].filter((x) => isSite(x.w) || !x.key.startsWith('+')), outs = all.flatMap((x) => (isSite(x.w) && x.w.side?.out && x.stands ? [{ x, w: x.w }] : [])), dark = new Set(all.filter((x) => isSite(x.w) && !x.w.side?.out && !x.stands && outs.some((o) => o.w.id === x.w.id && Math.hypot(o.x.x - x.x, o.x.z - x.z) < 1.5)).map((x) => x.w.id));
    const lit = lampsOf({ ...s.place, sites: s.place.sites.filter((w) => !dark.has(w.id)) }, Object.fromEntries(all.filter((x) => x.state !== '' && !(isSite(x.w) && x.w.side?.out)).map((x) => [x.w.id, x.state])));
    return outs.length === 0 ? lit : [...lit, ...lampsOf({ ...s.place, sites: outs.map(({ w }) => { const { side: _, ...one } = w; return one; }) }, Object.fromEntries(outs.map(({ x }) => [x.w.id, x.state])))];
  }
  /** The clock that wind, water, mist and turning sails go by. */
  const still = (t: number): number => (ui.reducedMotion ? t * 0.04 : t);
  function drawBodies(sc: Scene, s: Session, now: number, t: number, k: number, dt: number, at: Vec3, on: Id | null): void {
    const r = moved(sc), calm = ui.reducedMotion, here = sc === scene, near = here || sc === beyond?.scene, turned = here && beyond && beyond.share > 0 ? beyond : null, gone: Shown[] = [], mine = tracks.get(s.who), feet: Vec3 = mine ? [mix(mine.x0, mine.x, k), mix(mine.y0, mine.y, k) + 1, mix(mine.z0, mine.z, k)] : at; let walls: Solid | null = null;
    const ordered = [...sc.bodies.values()].sort((a, b) => Number(a.held !== null) - Number(b.held !== null)), holders = new Set(ordered.map((b) => b.held));
    for (const b of ordered) {
      const drawn = sc.painting.bodies.get(b.key); if (!drawn) { gone.push(b); continue; }
      const going = b.going ? 1 - (now - b.going) / GOING : 1; if (going <= 0) { gone.push(b); continue; }
      const come = b.born ? clamp((now - b.born) / COMING, 0, 1) : 1; if (come >= 1 && b.born) { b.born = 0; /* However long the last frame took, it is drawn once as it is, and not left half come. */ b.due = true; }
      if (b.key === '+late' || b.key.startsWith('+run')) { if (b.going) pose(r, drawn, { x: b.x, y: b.y, z: b.z, turn: b.turn, act: 'still', t, speed: 0, focus: 560, ghost: 0.5, dissolve: 1 - 0.7 * going }); continue; }
      const being = !isSite(b.w), track = here && being ? tracks.get(b.w.id) : undefined;
      // What somebody has just been given a name for waits until it is looked at, and then takes its time.
      const given = firming.has(b.w.id), wait = given && !(eye.away > 0.8);
      // What stands in both is on its way from how settled it is here to how settled it is there; and read with other ears it is as settled as those have it.
      const there = turned?.both.get(b.key), said = here ? heardBy?.get(b.key) : undefined, goal = there ? mix(b.goal, there.focus, turned?.share ?? 0) : said?.focus ?? (near ? underFoot(b, feet) : b.goal), airs = there ? mix(b.airs, there.thin, turned?.share ?? 0) : said?.thin ?? b.airs;
      if (wait) { /* As it was. */ } else if (Math.abs(goal - b.drawn) > 1) { b.drawn = mix(b.drawn, goal, toward(dt, there || said ? 0.12 : given ? 0.9 : 0.55)); b.due = true; } else b.drawn = goal;
      if (wait) { /* As it was. */ } else if (Math.abs(airs - b.airy) > 0.003) { b.airy = mix(b.airy, airs, toward(dt, there || said ? 0.12 : given ? 0.9 : 0.55)); b.due = true; } else b.airy = airs;
      let p = { x: b.x, y: b.y, z: b.z, turn: b.turn }, act: SimBeing['act'] = 'still', speed = 0;
      if (track) { p = where(track, k); act = track.act; speed = track.pace; b.x = p.x; b.y = p.y; b.z = p.z; b.turn = p.turn; }
      if (there?.to && turned) { const { to } = there, q = smooth(turned.share); p = { x: mix(p.x, to.x, q), y: mix(p.y, to.y, q), z: mix(p.z, to.z, q), turn: p.turn + off(to.turn, p.turn) * q }; b.due = true; }
      // Whoever is asleep lies where they are.
      if (being && act === 'still' && b.state === 'asleep' && b.w.id !== s.who) act = 'fallen';
      if (b.held && near) { const by = shownFor(b.held, sc) ?? shownFor(b.held), hand = by && sc.painting.bodies.get(by.key), h0 = hand ? handOf(hand) : null; if (h0) p = { x: h0[0], y: h0[1] - drawn.height * 0.92, z: h0[2], turn: by?.turn ?? 0 }; b.due = true; }
      // Whatever soft thing stands between the eye and whoever walks is drawn thin, and so is anyone the eye is nearly inside.
      const lifted = here && grip !== null && b.w.id === grip.lifted && b.key !== HELD; if (lifted) b.due = true;
      const thin = lifted ? 0.86 : near && b.key !== HELD ? hides(b, drawn.height, p, at, feet, b.w.id === s.who) : 0; if (Math.abs(thin - b.thin) > 0.004) { b.thin = mix(b.thin, thin, toward(dt, 0.16)); b.due = true; }
      const marked = on !== null && b.w.id === on && !(isSite(b.w) && b.w.side?.out);
      if (!b.due && !b.lively && come >= 1 && going >= 1 && !marked) continue;
      b.due = marked;
      const c = come < 1 || going < 1 ? (calm ? { dissolve: 1 - Math.min(come, going), focus: b.drawn / 1000, glow: 0 } : condense(Math.min(come, going), b.drawn / 1000)) : { dissolve: 0, focus: b.drawn / 1000, glow: isSite(b.w) && mouthOf(b.w.form, [1, 1, 1]) ? 0.3 : 0 };
      const two = isSite(b.w) && b.w.side && b.w.side.of > 1 ? b.w.side : null, of = two && moment?.account?.id === b.w.id ? moment.account : null, clear1 = of ? smooth(eye.away) : 0;
      // What has its names stands whole, on whichever side it is. Where both accounts stand on one spot, the one that has not makes room for it; and if both have, they take turns.
      if (two && !wait) b.whole = Math.abs(Number(b.stands) - b.whole) < 0.004 ? Number(b.stands) : mix(b.whole, Number(b.stands), toward(dt, given ? 0.9 : 0.55));
      const other = two ? ordered.find((x) => x !== b && isSite(x.w) && x.w.side?.paradox === two.paradox && Math.hypot(x.x - b.x, x.z - b.z) < 1.5 && !x.going) : undefined, turns = two && other ? 0.92 * smooth(1.6 * (calm ? (two.out ? 0 : 0.6) : 0.5 + (two.out ? -0.5 : 0.5) * Math.sin(t * ROUND * BEAT)) - 0.3) : 0;
      const side = two ? mix(mix(Math.max(beat(t, two.out === true), 0.92 * (other?.whole ?? 0)), (other?.whole ?? 0) * turns, b.whole), !of ? 0 : of.out === null && other ? turns : of.out === null || of.out === (two.out === true) ? 0 : 0.9, clear1) : 0, told = of !== null && side < 0.3; if (of) b.due = true;
      pose(r, drawn, { ...p, act, t: act === 'walk' || act === 'deed' ? t : still(t), speed, focus: c.focus ?? 1, dissolve: Math.max(c.dissolve ?? 0, 1 - (1 - side) * (1 - b.thin) * (1 - b.leaves)), glow: c.glow ?? 0, highlight: marked ? (calm ? 0.16 : 0.13 + 0.07 * Math.sin(t * 2.2)) : 0, holds: near && being && holders.has(b.w.id), ...(isSite(b.w) && b.w.side?.out && !told && b.whole < 1 ? { ghost: Math.max(0.3, b.airy) * (1 - b.whole) } : b.key === HELD ? { ghost: 0.4 } : b.airy > 0 ? { thin: b.airy } : {}) });
      // Grass and earth are painted in strokes longer than a step, which would lie over people's feet.
      // The coarser the paint, the longer they are. Whatever else could stand between the eye and whoever walks is drawn thin or draws the eye in, so they may come well forward.
      // Boards lie a hand above the ground or the water, so they come forward too, and whatever is on them with them.
      // Those who stand behind a wall stay behind it.
      const other1 = being && b.w.id !== s.who, up1 = !(being || b.key === HELD) ? 0 : (b.w.id === s.who ? 2.5 : b.key === HELD ? 1.1 : mix(0.45, 1.3, met(p, feet))) * (b.w.id !== s.who && sc.density < 0.5 ? 1.5 : 1);
      const fore = !near ? 0 : ((isSite(b.w) && FORM.get(b.w.form)?.foot === 'deck') || borne(s.place, p) ? BOARDS : 0) + (other1 && up1 > 0.5 ? Math.min(up1, unwalled(walls ??= land(s), p, at)) : up1); for (const x of drawn.parts) r.setObject(x.obj, { fore });
    }
    for (const b of gone) { if (sc.painting.bodies.has(b.key)) { removeBody(sc.painting, b.key); due = true; } sc.bodies.delete(b.key); }
  }
  /**
   * How settled a thing is to be. Boards that hold are as clear as one's own feet to whoever is on them or about to be, for then they have been tried. So is anybody
   * one is near enough to talk to: they are met. Whoever is in doubt, or short of names, stays as they are however near one comes.
   */
  function underFoot(b: Shown, feet: Vec3): number {
    if (b.airs > 0 || b.goal >= 860) return b.goal;
    if (!isSite(b.w)) return b.goal < 300 ? b.goal : Math.round(mix(b.goal, 860, met(b, feet)));
    if (b.w.side || FORM.get(b.w.form)?.foot !== 'deck') return b.goal;
    return Math.round(mix(b.goal, 860, smooth((4.5 - away(outline(b.w), feet[0] * 1000, feet[2] * 1000) / 1000) / 3)));
  }
  /** 1 where one is near enough to somebody to talk to them, 0 where they are only seen. */
  const met = (p: { readonly x: number; readonly z: number }, feet: Vec3): number => smooth((13 - Math.hypot(p.x - feet[0], p.z - feet[2])) / 7);
  /** How far one could come from here toward the eye before there is a wall, metres: no more is asked than two. */
  const unwalled = (walls: Solid, p: { readonly x: number; readonly y: number; readonly z: number }, eye: Vec3): number => {
    const l = Math.hypot(eye[0] - p.x, eye[2] - p.z) || 1; for (let d = 0; d < 2; d += 0.2) if (walls.wall(p.x + ((eye[0] - p.x) / l) * d, p.z + ((eye[2] - p.z) / l) * d) > p.y + 0.5) return Math.max(0, d - 0.3); return 2;
  };
  /** Whether a deck lies here. */
  const borne = (place: Place, p: { readonly x: number; readonly z: number }): boolean => place.ground.kind[cellAt(place.ground, p.x * 1000, p.z * 1000)] === 3;
  /** How much of a body goes because the eye is as good as inside it. */
  const lens = (at: Vec3, x: number, y: number, z: number, wide: number, tall: number): number => (at[1] < y - 0.3 || at[1] > y + tall + 0.4 ? 0 : smooth((1.35 - (Math.hypot(x - at[0], z - at[2]) - wide)) / 0.6));
  function hides(b: Shown, tall: number, p: { readonly x: number; readonly y: number; readonly z: number }, at: Vec3, feet: Vec3, self: boolean): number {
    // With the eye backed up against one's own head one sees past it. Some of it would be strokes as wide as the glass.
    if (self) return Math.max(eye.away === 0 && eye.near < (b.thin > 0.5 ? 1.1 : 0.9) ? 1 : 0, eye.away > 0 || eye.passing ? lens(at, p.x, p.y, p.z, 0.2, tall) : 0);
    const wide = isSite(b.w) ? m(Math.max(b.w.size[0], b.w.size[2])) / 2 : 0.35, dx = feet[0] - at[0], dz = feet[2] - at[2], l = dx * dx + dz * dz || 1;
    // Nobody's head is in front of the glass.
    const in1 = isSite(b.w) && wide > 1 ? 0 : lens(at, p.x, p.y, p.z, wide, tall); if (in1 >= 1 || eye.away > 0.3) return in1;
    if (isSite(b.w) && (weightOf(b.w) === 'loose' || tall < 0.9)) return in1;
    const u = clamp(((p.x - at[0]) * dx + (p.z - at[2]) * dz) / l, 0, 1), d = Math.hypot(p.x - at[0] - dx * u, p.z - at[2] - dz * u), y = mix(at[1], feet[1], u);
    if (u > 0.93 || d > wide + 0.35 || y > p.y + tall + 0.2) return in1;
    // A house stops the eye. Nothing smaller does: it is seen through, and more so the nearer the eye is to it.
    if (isSite(b.w) && weightOf(b.w) === 'solid' && bulky(b.w)) return in1;
    // Somebody is there or is next to gone. Half of a person is a smear, so whoever only brushes the line of sight stays as they are.
    if (!isSite(b.w)) return Math.max(in1, d < (b.thin > 0.5 ? 0.62 : 0.46) - 0.12 * (1 - u) ? 0.96 : 0);
    const near = Math.hypot(p.x - at[0], p.z - at[2]) - wide; return Math.max(in1, mix(0.76, 1, 1 - smooth((near - 0.6) / 1.4)) * smooth((wide + 0.35 - d) / 0.35));
  }

  /** Where the feet of whoever walks are to stand: just over the big button, or over a sheet that has come up from below. Measured now and then, for type may be any size. */
  let foot = 0.6, footAt = -1e9, /** How far to the left of the middle they are to stand, in halves of the picture. */ beside = 0, room: Room = { left: 0, top: 0, right: 0, bottom: 0 };
  function footing(now: number, high: number): number {
    if (now - footAt < 250) return foot; footAt = now; beside = 0;
    if (grip) {
      // Held sideways a phone has the tools at the right, and whoever builds stands in the middle of what they leave free.
      const wide = canvas.clientWidth, tray = boxOf('#offer:not([hidden])'), top = Math.max(56, boxOf('#now:not([hidden])')?.bottom ?? 0) + 6;
      room = lying() && tray ? { left: 6, top, right: tray.left - 6, bottom: high - 44 } : { left: 6, top, right: wide - 6, bottom: (tray?.top ?? high * 0.7) - 2 };
      if (lying() && tray) { beside = clamp(1 - tray.left / wide, 0, 0.5); return foot = 0.5; }
    }
    const sheet = high > 500 && phone() ? document.querySelector('#sheets .sheet:not(.going)') : null, button = (lying() ? null : document.querySelector('#words.on')) ?? document.querySelector('#premise.on') ?? document.querySelector(grip ? '#offer:not([hidden])' : '#offer:not([hidden]) .big'), top = (sheet ?? button)?.getBoundingClientRect().top;
    if (top !== undefined && top > 0) foot = clamp((top - 10) / (high / 2) - 1, sheet || grip ? 0 : 0.3, 0.8); return foot;
  }
  /** What a hand holds goes where the hand has it. It is painted again only when it looks different, and not more often than a frame or two can bear. */
  function inHand(sc: Scene, now: number): void {
    const had = sc.bodies.get(HELD); if (!grip || sc.uni !== 0 || sc.rest) { if (had && !grip && !had.going) had.going = now; return; }
    const w = grip.what(), look = isSite(w) ? JSON.stringify([w.id, w.form, w.stuff, w.size, w.params]) : JSON.stringify([w.id, w.form, w.look]); let b = had;
    if (b && (b.going || b.w.id !== w.id)) { removeBody(sc.painting, HELD); sc.bodies.delete(HELD); due = true; b = undefined; }
    if (!b) { b = extra(sc, w, now, { key: HELD, pale: 0.6, ...(typeof (isSite(w) ? w.params : w.look)['state'] === 'string' ? { state: String((isSite(w) ? w.params : w.look)['state']) } : {}) }); b.paint = look; b.drawn = b.goal = 1000; heldAt = now; }
    else if (b.paint !== look && now - heldAt > 90) { heldAt = now; repaint(sc.painting, sc.place, HELD, w, b.state); b.paint = look; due = true; }
    b.w = w; b.x = m(w.at[0]); b.y = m(w.at[1]); b.z = m(w.at[2]); b.turn = w.turn * TURN; b.due = true;
  }
  let heldAt = 0;
  function draw(now: number, k: number, dt: number): void {
    const s = session, sc = scene, mine = s && tracks.get(s.who); if (!s || !sc || !mine) return;
    const at = where(mine, k), lean = beyond ? turn.share : 0; if (beyond?.at && lean > 0) { const to = beyond.at, q = smooth(lean); at.x = mix(at.x, to.x, q); at.y = mix(at.y, to.y, q); at.z = mix(at.z, to.z, q); }
    const t = now / 1000, g = s.place.ground, b = bodyOf(s), tick = s.sim.state.tick, wide = canvas.clientWidth, high = canvas.clientHeight, tallScreen = high > wide;
    const seaNow = seaAt(g, s.place.dials, tick).y, seaMm = mix(seaAt(g, s.place.dials, Math.max(0, tick - 1)).y, seaNow, k), dry = g.sea < -100_000;
    if (due && (now - sent > (beyond?.todo.length ? 500 : sc.rest || next ? 110 : 0) || drawnCloud !== sc.painting.cloud)) {
      if (drawnCloud !== sc.painting.cloud) for (const x of sc.bodies.values()) x.due = true;
      const other = drawnCloud !== sc.painting.cloud; drawnCloud = sc.painting.cloud; renderer.setCloud(sc.painting.cloud); due = false; sent = now;
      if (other) { renderer.setUniverse(sc.uni, 1, undefined, null); renderer.setUniverse(1 - sc.uni, 0, undefined, null); }
      if (!first) first = performance.now();
      if (beyond && !sc.rest && beyond.todo.length === 0) beyond.ready = true;
    }
    if (beyond) lie(beyond, sc, lean);
    // The eye.
    const going = b && b.act === 'walk' && mine.pace > 0.3 ? at.turn : null, sheet = document.getElementById('frame')?.classList.contains('has-sheet') === true && (wide >= 700 || high <= 500), fov = tallScreen ? 1.12 : 0.88;
    // Taken somewhere to do a thing, one is turned to look at it: past oneself, or through it when it is a door.
    // A thumb that rests on the glass is still looking: the eye does not turn back under it.
    if ([...touches.values()].some((c) => c.kind === 'look' && c.far > 5)) eye.touched = Math.max(eye.touched, now);
    if (regard < 0) { if (b?.act !== 'walk') regard = 2.8; } else { regard = Math.max(0, regard - dt); if (now - eye.touched < 400 || b?.act === 'walk') regard = 0; if (regard === 0) heeded = null; }
    const to0 = heeded ?? big?.on, what = regard > 0 && !ui.reducedMotion && to0 !== undefined ? s.place.sites.find((w) => w.id === to0 && !w.side?.out) : undefined;
    const them = regard > 0 && !ui.reducedMotion && !what && to0 !== undefined && to0 !== s.who ? tracks.get(to0) : undefined; if (them && Math.hypot(them.x - at.x, them.z - at.z) > 0.5) eye.toFace(Math.atan2(them.x - at.x, at.z - them.z) + 0.3, dt);
    if (what) {
      const far = Math.max(0.3, Math.hypot(m(what.at[0]) - at.x, m(what.at[2]) - at.z)), to = Math.atan2(m(what.at[0]) - at.x, at.z - m(what.at[2])), axis = what.turn * TURN;
      eye.toFace(far > 9 ? to : mouthOf(what.form, [1, 1, 1]) ? (Math.cos(off(axis, eye.yaw)) >= 0 ? axis : axis + Math.PI) : to + clamp(0.8 / far, 0, 0.45) * (off(to, eye.yaw) > 0 ? -1 : 1), dt);
    }
    // Held up against whoever stands there by a post or a wall, it comes round to where it has room, unless a hand has only just put it there.
    if (!glance && regard <= 0 && eye.away === 0 && !within && !beyond && b?.act !== 'walk' && b?.act !== 'fallen' && now - eye.touched > 2500 && now - easedAt > 1500) { easedAt = now; const y = eye.roomier(land(s)); if (y !== null) glanceAt(y); }
    if (glance) { const d = off(glance.yaw, eye.yaw); if (eye.touched > glance.since || now - glance.since > 5000 || Math.abs(d) < 0.02 || b?.act === 'walk') glance = null; else { eye.yaw += clamp(d * 2.2, -1.5, 1.5) * dt; regard = 0; } }
    const low = footing(now, high), side = sheet ? clamp(230 / (wide / 2), 0, 0.5) : beside; staged(s, now, dt); if (view && moment?.pan && eye.away >= 1) view = moment.pan(view, dt); eye.hold(view, String(count), ui.reducedMotion);
    cam = eye.follow({ feet: [at.x, at.y, at.z], up: b?.act === 'fallen' ? 0.7 : 1.42, going, pace: mine.pace, indoors: within, aside: Math.tan(fov / 2) * (wide / high) * side, low, fov, dt, now }, solid(s, dry ? -Infinity : m(seaMm)));
    if (door) passing(s, door, now, dt);
    // The light.
    const hour = hourOf(s, k); if (!light || lampsDue || now - hourAt > 400) { light = nightEyes(lightOf(s.place, hour, lampsNow(sc, s))); hourAt = now; lampsDue = false; }
    const lit0 = beyond ? between(light, beyond.light, lean) : light, deep = dry ? -1 : m(seaMm) - cam.eye[1], water = s.place.look.water, lit = deep > 0 ? underwater(lit0, deep, [water[0] / 255, water[1] / 255, water[2] / 255]) : lit0;
    // The land, and everyone on it.
    inHand(sc, now);
    // Where motion is to be kept down there is no wind, and air, water and whatever turns by itself have a clock of their own that hardly goes. Walking still looks like walking.
    const slow = still(t); const on = calling(); drawLand(sc, cam.eye, seaMm, slow); drawBodies(sc, s, now, t, k, dt, cam.eye, on);
    if (door) { drawLand(door.scene, cam.eye, door.scene.place.ground.sea, slow); drawBodies(door.scene, s, now, t, k, dt, cam.eye, null); }
    if (beyond) drawBodies(beyond.scene, beyond.s, now, t, k, dt, cam.eye, null);
    shades(s, sc, now, t, k, cam.eye);
    // Fine paint lies between the eye and whoever is followed, and round their feet: a broad stroke there would reach past them and cover them to the waist.
    const [fx, fz] = eye.away > 0.5 ? [cam.eye[0] + (cam.at[0] - cam.eye[0]) * 0.6, cam.eye[2] + (cam.at[2] - cam.eye[2]) * 0.6] : [(cam.eye[0] + at.x) / 2, (cam.eye[2] + at.z) / 2]; const thins = beyond && lean > 0 ? beyond.patches : null, stays = 1 - clamp(lean * 2 - 1, 0, 1); if (sc.under?.follow([fx, cam.eye[1], fz], (obj, o, patch) => renderer.setObject(obj, thins?.has(patch) ? { alpha: o.alpha * stays } : o))) due = true;
    renderer.setWeather({ kind: (beyond && lean > 0.5 ? beyond.s : s).place.dials.weather, floor: solid(s, 0).floor(cam.eye[0], cam.eye[2], at.y), roofs: roofs(s.place) }, sc.uni);
    const to = spot?.at ?? (quest?.at ? [m(quest.at[0]), m(quest.at[1]), m(quest.at[2])] as Vec3 : null), far = to ? Math.hypot(to[0] - at.x, to[2] - at.z) : 0;
    const l = moment?.shade && late ? sc.bodies.get('+late') : undefined; if (l) renderer.setMark([l.x, l.y, l.z], { strength: 0.5 * smooth(eye.away), tall: 3 }); else renderer.setMark(to && far > 1.2 && !grip && !(eye.away > 0.2) && lean < 0.02 ? to : null, spot ? { strength: 0.8 * smooth((far - 1.2) / 2), tall: 2.2 } : { strength: (asked ? 1 : 0.55) * smooth((far - 1.2) / 5), tall: 14 });
    // The land comes out of the mist whoever walks was already standing in.
    if (!sc.painting.bodies.has('ground')) mistAt = now;
    const mist = smooth(1 - (now - mistAt) / 1100), air = mist > 0 ? { ...lit, fogK: lit.fogK + 0.16 * mist * mist } : lit;
    stats = renderer.render(cam, ui.reducedMotion ? { ...lit, wind: 0 } : air, slow);
    labels(s, at, on, now); if (wall || written.style.display !== 'none') lettering();
  }
  let roofy: { readonly place: Place; readonly roofs: { readonly at: Vec3; readonly turn: number; readonly half: readonly [number, number] }[] } | null = null;
  const roofs = (place: Place): { readonly at: Vec3; readonly turn: number; readonly half: readonly [number, number] }[] => {
    if (roofy?.place !== place) roofy = { place, roofs: place.sites.filter((w) => !w.side?.out && (w.params['roof'] === true || w.form === 'dome')).map((w) => ({ at: [m(w.at[0]), m(w.at[1] + w.size[1] * 0.7), m(w.at[2])] as Vec3, turn: w.turn * TURN, half: [m(w.size[0]) / 2, m(w.size[2]) / 2] as const })) };
    return roofy.roofs;
  };

  // ── others who were here, and your own light coming after you ──
  /** Works at bringing back the runs that others kept of this place. True while there is more to do. */
  function haunt(s: Session, sc: Scene, now: number): boolean {
    if (sc.rest || sc.uni !== 0 || catching) return false;
    if (!ghostly) ghostly = plv.store.inOrder(plv.store.closure(s.heads)).map((id) => plv.store.commits.get(id)).filter((c): c is Commit => c?.play !== undefined && c.play.engine === ENGINE && c.play.place === s.place.id && c.author !== key && c.play.cast.some((x) => x.driver !== 'rule') && c.play.ticks > 60).slice(-2);
    const c = ghostly.shift();
    if (c?.play) {
      try {
        const { sim } = stage(plv.store, c.play), who = c.play.cast.find((x) => (c.play?.part === undefined ? x.driver !== 'rule' : x.who === c.play.part)) as CastMember, being = sim.place.beings.find((x) => x.id === who.who) ?? beingOf(who, sim.place);
        ghosts.push({ commit: c, who: who.who, being, name: plv.who(c.author).name, from: c.play.clock, ticks: c.play.ticks, steps: [], sim, next: 0 });
      } catch (e) { if (!(e instanceof Refusal)) throw e; }
      return true;
    }
    const g = ghosts.find((x) => x.sim); if (!g?.sim || !g.commit.play) return false;
    const { log } = g.commit.play;
    // By the clock, and not by the tick: whoever kept it chose how much there is in one.
    for (const until = performance.now() + 6; performance.now() < until && g.steps.length / 5 < g.ticks / 2;) {
      const t = g.sim.state.tick - g.from, doing: (readonly [Id, Intent])[] = []; for (; log[g.next]?.[0] === t; g.next++) { const [, who, what] = log[g.next] as PlayLog[number]; doing.push([who, what]); }
      g.sim.step(doing); if (t % 2 === 0) { const b = g.sim.state.beings.find((x) => x.id === g.who); g.steps.push(m(b?.x ?? 0), m(b?.y ?? 0), m(b?.z ?? 0), (b?.turn ?? 0) * TURN, b?.act === 'fallen' ? 3 : b?.act === 'deed' ? 2 : 0); }
    }
    if (g.steps.length / 5 >= g.ticks / 2) { g.sim = null; extra(sc, { ...g.being, id: g.who }, now, { key: '+run:' + g.commit.id, pale: 0.9 }); }
    return true;
  }
  /** Brings a shade forward of the broad strokes of the ground round its feet, as everyone else is. */
  const ahead = (b: { readonly parts: readonly { readonly obj: number }[] }): void => { for (const x of b.parts) renderer.setObject(x.obj, { fore: 1.6 }); };
  function shades(s: Session, sc: Scene, now: number, t: number, k: number, from: Vec3): void {
    for (const g of ghosts) {
      const b = sc.bodies.get('+run:' + g.commit.id), drawn = b && sc.painting.bodies.get(b.key); if (!b || !drawn) continue;
      // At the ticks they did it, where those have not gone by; else from when you came, over and over.
      const { tick } = s.sim.state, since = tick - g.from, u = (since >= 0 && since < g.ticks ? since : (((tick - s.sim.clock) % (g.ticks + 80)) + g.ticks + 80) % (g.ticks + 80)) + k, i = Math.min(g.steps.length / 5 - 2, Math.floor(u / 2)), f = clamp(u / 2 - i, 0, 1), at = (n: number): number => g.steps[i * 5 + n] ?? 0, to = (n: number): number => g.steps[(i + 1) * 5 + n] ?? at(n);
      if (i < 0) continue;
      const fade = smooth(Math.min(u / 30, (g.ticks - u) / 30, 1)), pace = Math.hypot(to(0) - at(0), to(2) - at(2)) * 10, act = at(4);
      b.x = mix(at(0), to(0), f); b.y = mix(at(1), to(1), f); b.z = mix(at(2), to(2), f);
      pose(renderer, drawn, { x: b.x, y: b.y, z: b.z, turn: at(3) + off(to(3), at(3)) * f, act: act === 3 ? 'fallen' : act === 2 ? 'deed' : pace > 0.2 ? 'walk' : 'still', t, speed: pace, focus: 620, ghost: 0.55, dissolve: 1 - 0.8 * (1 - b.leaves) * fade * (b.born ? smooth((now - b.born) / COMING) : 1) * (1 - lens(from, b.x, b.y, b.z, 0.35, 1.8)) }); ahead(drawn);
    }
    // It is told from whoever walks by the gold on it, and not by being faint: against snow or a pale sky nobody would see that it was there.
    const l = late, had = sc.bodies.get('+late'), mine = bodyOf(s), c = s.sim.cast.find((x) => x.who === s.who);
    if (l && mine && c && Math.hypot(l.x - mine.x, l.z - mine.z) > 2500 && !sc.rest) {
      const b = had ?? extra(sc, { ...(s.place.beings.find((x) => x.id === s.who) ?? beingOf(c, s.place)) }, now, { key: '+late' }), drawn = sc.painting.bodies.get('+late'); if (!drawn) return;
      const x = m(l.x), z = m(l.z), jump = Math.hypot(b.x - x, b.z - z) > 3, was: Vec3 = [b.x, b.y, b.z], q = toward(now - lateAt, 47); b.going = 0; lateAt = now;
      b.x = jump ? x : mix(b.x, x, q); b.y = jump ? m(l.y) : mix(b.y, m(l.y), q); b.z = jump ? z : mix(b.z, z, q); b.turn = jump ? l.turn * TURN : b.turn + off(l.turn * TURN, b.turn) * q;
      pose(renderer, drawn, { x: b.x, y: b.y, z: b.z, turn: b.turn, act: l.act, t, speed: l.act === 'walk' && Math.hypot(b.x - was[0], b.z - was[2]) > 0.002 ? 3.4 : 0, focus: 800, ghost: 0.08, highlight: 0.75, dissolve: 1 - 0.98 * (1 - b.leaves) * (1 - lens(from, b.x, b.y, b.z, 0.35, 1.8)) }); ahead(drawn);
    } else if (had && !had.going) had.going = now;
  }

  // ── doors ──
  /** A rift raised by hand beside the visitor, until they walk away from it. */
  let raised: { readonly site: Site; readonly to: UniverseId; readonly place: Id } | null = null;
  /** The crossing under way: the opening grows until the far side is all there is. */
  let opening: { readonly from: number; readonly done: () => void } | null = null, over: Scene | null = null, tended = 0;
  /** Closes the far side. What was painted of it goes, unless it is to be walked in. */
  function shut(keep = false): void {
    const d = door; door = null; if (!d) return;
    if (!keep) { for (const [key, b] of [...d.scene.painting.bodies]) if (b.uni === d.scene.uni) removeBody(d.scene.painting, key); due = true; renderer.setUniverse(d.scene.uni, 0, undefined, null); renderer.setWeather(null, d.scene.uni); }
  }
  /** The doors near enough to be looked through, the nearest first. */
  function doorsBy(s: Session, reach: number): { readonly site: Site; readonly to: UniverseId; readonly place: Id; readonly far: number }[] {
    const b = bodyOf(s); if (!b) return [];
    const all = s.place.sites.flatMap((w) => {
      const far = Math.hypot(w.at[0] - b.x, w.at[2] - b.z); if (far > reach || w.side?.out || !mouthOf(w.form, [1, 1, 1])) return [];
      const d = plv.door(s.u, w.id); if (!d?.to) return [];
      const card = plv.card(d.to), place = card.places.find((p) => p.id === (d.place ?? s.place.id))?.id ?? card.places[0]?.id; return place === undefined ? [] : [{ site: w, to: d.to, place, far }];
    });
    // What was on the other side may have been let go of since.
    if (raised && !plv.store.charters.has(raised.to)) raised = null;
    if (raised) { const far = Math.hypot(raised.site.at[0] - b.x, raised.site.at[2] - b.z); if (far <= reach) all.push({ ...raised, far }); }
    return all.sort((a, c) => a.far - c.far);
  }
  /** Where one comes out on the far side: before the door that leads back, or where that place begins. */
  function landing(to: UniverseId, place: Id, from: UniverseId, fromPlace: Id): V3 | null {
    const p = plv.place(to, place), exit = to === from ? p.exits.find((e) => e.to === fromPlace) : undefined; if (exit) return exit.at;
    const w = p.sites.find((x) => !x.side?.out && plv.door(to, x.id)?.to === from); if (!w) return null;
    const a = w.turn * TURN; return [w.at[0] + Math.round(Math.sin(a) * 1800), w.at[1], w.at[2] - Math.round(Math.cos(a) * 1800)];
  }
  /** Looks to the doors: opens the far side of one that has come near, and closes it behind whoever leaves. */
  function tend(s: Session, now: number): void {
    const sc = scene; if (!sc || sc.rest || next || opening || beyond || sc.uni !== 0 || now - tended < 400) return;
    tended = now; const b = bodyOf(s);
    if (raised && b && Math.hypot(raised.site.at[0] - b.x, raised.site.at[2] - b.z) > 26_000) { const x = sc.bodies.get('+' + raised.site.id); if (x) x.going = now; raised = null; }
    const near = doorsBy(s, 13_000)[0];
    if (door && (!near ? !doorsBy(s, 19_000).some((d) => d.site.id === door?.site) : near.site.id !== door.site)) shut();
    if (!near || door) return;
    const mouth = mouthOf(near.site.form, [m(near.site.size[0]), m(near.site.size[1]), m(near.site.size[2])]); if (!mouth) return;
    const far = plv.place(near.to, near.place), at: Vec3 = [m(near.site.at[0]), m(near.site.at[1]), m(near.site.at[2])], one = near.place === s.place.id && far.ground.n === s.place.ground.n && far.ground.cell === s.place.ground.cell;
    const out = one ? null : landing(near.to, near.place, s.u, s.place.id) ?? far.start, start: V3 = out ?? near.site.at;
    const offset: Vec3 = out ? [at[0] - m(out[0]), at[1] - m(out[1]), at[2] - m(out[2])] : [0, 0, 0];
    const sceneOf = lay({ ...far, start }, Math.min(BEYOND, sc.density), { into: sc.painting, uni: 1, offset, reach: DEEP, plain: true });
    const { day, hour } = far.dials, clock = clockIn(near.to, near.place), h1 = day === 0 ? hour : ((((clock + Math.floor((hour * day) / 1000)) % day) + day) % day) * 1000 / day;
    const lamps = lampsOf(far).filter((l) => Math.hypot(l.at[0] + offset[0] - at[0], l.at[2] + offset[2] - at[2]) < DEEP).map((l) => ({ ...l, at: [l.at[0] + offset[0], l.at[1] + offset[1], l.at[2] + offset[2]] as Vec3 }));
    door = { site: near.site.id, to: near.to, place: near.place, scene: sceneOf, at: [at[0] + mouth.at[0], at[1] + mouth.at[1], at[2] + mouth.at[2]], turn: near.site.turn * TURN, half: mouth.half, shape: mouth.shape, light: nightEyes(lightOf(far, h1, lamps)), wide: 0 };
    renderer.setWeather({ kind: far.dials.weather, floor: at[1] }, 1);
    const own = shownFor(near.site.id, sc), drawn = own && sc.painting.bodies.get(own.key); for (const x of drawn?.parts ?? []) renderer.setObject(x.obj, { door: Math.hypot(mouth.at[1], mouth.half[0]) + 0.35 });
  }
  let chest: Vec3 | null = null;
  /** Holds the far side in its opening, and lets whoever walks through a rift walk through it. */
  function passing(s: Session, d: Door, now: number, dt: number): void {
    d.wide = opening ? 1 + 15 * smooth((now - opening.from) / (ui.reducedMotion ? 500 : 1300)) ** 2 : d.scene.rest ? 0.02 : mix(d.wide, 1, toward(dt, 0.35));
    const w = Math.max(0.01, d.wide);
    // As it opens to be gone through it comes round to face the eye, so that it is all there is from wherever one stands.
    const e = cam?.eye, face = e ? Math.atan2(e[0] - d.at[0], d.at[2] - e[2]) : d.turn, turn = opening ? d.turn + off(Math.cos(off(face, d.turn)) >= 0 ? face : face + Math.PI, d.turn) * smooth((now - opening.from) / (ui.reducedMotion ? 200 : 600)) : d.turn;
    renderer.setUniverse(1, 1, undefined, { at: d.at, turn, half: [d.half[0] * w, d.half[1] * w], shape: d.shape, light: d.light });
    if (opening && w > 15.5) { const { done } = opening; opening = null; done(); return; }
    const t = tracks.get(s.who); if (!t || d.shape !== 'arch' || d.scene.rest || opening) { chest = null; return; }
    const p: Vec3 = [t.x, d.at[1], t.z], was = chest; chest = p;
    const self = shownFor(s.who), parts = self ? scene?.painting.bodies.get(self.key)?.parts ?? [] : [];
    for (const x of parts) renderer.setObject(x.obj, { door: Math.hypot(p[0] - d.at[0], p[2] - d.at[2]) < 1.6 ? 3 : 0 });
    if (was && Math.hypot(p[0] - was[0], p[2] - was[2]) > 0.001 && Math.hypot(p[0] - was[0], p[2] - was[2]) < 3 && renderer.crossed(was, p) === 1) void cross(d.site).catch(ui.wrong);
  }
  /** One has crossed on foot and stands where one stood. */
  function arrivedBeside(was: Side, name: string, u0: UniverseId, s: Session): void {
    const b = bodyOf(s); if (!b || s.u === u0) return; const at: V3 = [b.x, b.y, b.z], side = sideOf(s, new Set([me, s.who])), sight = sightIn(s.place); let apart = apartFrom(was, side, at, viewNow(b));
    // The eye comes round as well to what is only just in the picture, at its edge.
    const what = lookFor(apart, sight) ?? apart.things.find((x) => x.shown !== '' && !x.soft), yaw = what ? Math.atan2(what.to[0], -what.to[1]) : 0; if (what && Math.abs(off(yaw, eye.yaw)) > 0.3) { glanceAt(yaw); apart = apartFrom(was, side, at, viewNow(b, yaw)); }
    landedOn = { u: s.u, from: name, apart, sight }; turn.arrived(u0, inOneLine(apart, sight, 'Here', name));
  }
  let crossing = false;
  /** Goes through a door, a stone or a way out. What was done here is kept first. */
  async function cross(id: Id): Promise<void> {
    if (crossing || !await app.goAlone(`You are about to go through ${nameOf(id)}.`)) return;
    const s = live(), exit = s.place.exits.find((e) => e.to === id), b = bodyOf(s); crossing = true;
    try {
      let to = s.u, place: Id;
      if (exit) place = exit.to;
      else if (raised && raised.site.id === id) { to = raised.to; place = raised.place; }
      else {
        const d = plv.door(s.u, id); if (!d) throw new Refusal('no-way', `${cap(nameOf(id))} opens on nothing yet.`, 'Hold a moment there first.');
        if (d.to === null) throw new Refusal('not-met', `This page has not met ${d.name}, so there is nowhere to come out.`, `Ask ${plv.who(d.keeper).name} (${plv.who(d.keeper).mark}) for a copy, and take it in at the Loom.`);
        const places = plv.card(d.to).places; to = d.to; place = d.place ?? places.find((p) => p.id === s.place.id)?.id ?? places[0]?.id ?? s.place.id;
      }
      sound.play('cross');
      const here = place === s.place.id && !exit && raised?.site.id !== id, at: V3 | null = here && b ? [b.x, b.y, b.z] : landing(to, place, s.u, s.place.id);
      if (door?.site === id && !door.scene.rest && app.surface === 'walk') {
        await new Promise<void>((done) => { opening = { from: performance.now(), done }; setTimeout(() => { if (opening) { opening = null; done(); } }, 4000); });
        if (door) over = door.scene;
      }
      raised = null;
      // On the same spot of the same place, what is not the same is told as it is when the world turns, and the eye comes round to it where it is not in the picture.
      const same = here && b && to !== s.u, eyes = new Set([me, s.who]), was = same ? { side: sideOf(s, eyes), name: plv.card(s.u).name } : null;
      besides = was !== null; await app.enter(to, place, at ? { at, ...(same ? { beside: true } : {}) } : {});
      if (was) arrivedBeside(was.side, was.name, left0 ?? s.u, live());
    } finally { crossing = false; besides = false; opening = null; over = null; }
  }
  /** Raises a way into another universe a few steps ahead of the visitor. */
  function openRift(to: UniverseId): void {
    const s = live(), sc = scene, b = bodyOf(s), card = plv.card(to), place = card.places.find((p) => p.id === s.place.id) ?? card.places[0]; if (!sc || !b) return;
    if (to === s.u) throw new Refusal('here-already', `You are in ${card.name} already.`, 'Choose another universe on the Loom.');
    if (!place) throw new Refusal('no-place', `${card.name} has nowhere to stand yet.`, 'Read it in the Codex, and begin a place there.');
    if (raised) { const old = sc.bodies.get('+' + raised.site.id); if (old) { removeBody(sc.painting, old.key); sc.bodies.delete(old.key); due = true; } }
    shut(); const g = s.place.ground, a = eye.yaw, sea = seaAt(g, s.place.dials, s.sim.state.tick).y;
    // Level open ground, wide enough for its two feet, as nearly ahead as there is.
    let best: { at: V3; turn: number; worth: number } | null = null;
    for (let i = -8; i <= 8; i++) for (const far of [5000, 6500, 4000, 8000]) {
      const w = a + i * 0.35, x = b.x + Math.sin(w) * far, z = b.z - Math.cos(w) * far, cs = [-2, 0, 2].map((k) => cellAt(g, x + Math.cos(w) * k * 900, z + Math.sin(w) * k * 900)); if (cs.some((c) => c === -1 || (g.kind[c] !== 0 && g.kind[c] !== 4) || !open(g, ...middle(g, c), sea, () => true))) continue;
      const ys = cs.map((c) => g.y[c] ?? 0), worth = Math.abs(i) * 0.5 + Math.abs(far - 5000) / 3000 + (Math.max(...ys) - Math.min(...ys)) / 400; if (!best || worth < best.worth) best = { at: [Math.round(x), Math.min(...ys), Math.round(z)], turn: Math.round(((w / TURN) % 1024) + 1024) & 1023, worth };
    }
    if (!best) throw new Refusal('no-room', 'There is no level ground here wide enough for it to stand on.', 'Walk to somewhere open and ask again.');
    const site: Site = { id: 'rift:' + to.slice(0, 12), form: 'rift', stuff: 'rift', at: best.at, turn: best.turn, size: [4000, 4600, 800], name: card.name, focus: 900, m: 'Asserted', names: [], facts: [], params: {} };
    raised = { site, to, place: place.id }; extra(sc, site, performance.now()); tended = 0; sound.play('cross');
    ui.tell(`It opens on ${card.name}. Walk through, or walk away and it closes.`);
  }

  // ── the same spot in another universe ──
  let beyond: Beyond | null = null, /** What is on the screen was put together out of two universes, and is still to be painted as one. */ patched = false, /** How settled everything is while it is read with other ears. */ heardBy: ReadonlyMap<string, { readonly focus: number; readonly thin: number }> | null = null;
  /** Everything as it stands in a run just now, under the keys it is painted by. */
  function standsIn(s: Session): ReadonlyMap<string, Standing> {
    const out = new Map<string, Standing>(), mine = bodyOf(s), hands = new Map<Id, Id>(), { sim, place } = s; if (!mine) return out; for (const b of sim.state.beings) for (const c of b.carries) hands.set(c, b.id);
    const put = (key: string, w: Site | Being, state: string, held: Id | null, [x, y, z, turn1]: readonly [number, number, number, number], as: { readonly focus: number; readonly thin?: number }): void => { out.set(key, { w, state, held, at: [x, y, z], focus: as.focus, thin: (as.thin ?? 0) / 1000, x: m(x), y: m(y), z: m(z), turn: turn1 * TURN }); };
    for (const w of place.sites) {
      if (w.side?.out) { put(keyOf(w), w, stateOf(s, w), null, [...w.at, w.turn], settled(w, w.names.length + sworeTo(s, w), place.dials.firm)); continue; }
      const seen = sim.seen(w.id, mine.x, mine.z), hand = hands.get(w.id) ?? null; if (!seen && !hand && w.m === 'Asserted') continue;
      put(keyOf(w), w, stateOf(s, w, seen?.facts), hand, seen ? [seen.x, seen.y, seen.z, seen.turn] : [...w.at, w.turn], seen || hand ? settled(w, new Set((seen?.facts['vouched'] ?? []).map(idOf)).size, place.dials.firm) : w);
    }
    for (const w of place.beings) { const b = bodyOf(s, w.id); put(keyOf(w), w, stateOf(s, w), null, b ? [b.x, b.y, b.z, b.turn] : [...w.at, w.turn], w); }
    const known1 = new Set([...place.sites, ...place.beings].map((w) => w.id));
    for (const id of [...Object.keys(sim.state.things), ...hands.keys()]) { const w = known1.has(id) ? null : madeIn(s, id, mine); if (w) put('+' + id, w, String(sim.state.facts[id]?.['state']?.[0] ?? ''), hands.get(id) ?? null, [...w.at, w.turn], w); }
    for (const b of sim.state.beings) { const c = known1.has(b.id) ? undefined : sim.cast.find((x) => x.who === b.id); if (c) put('+' + b.id, beingOf(c, place), '', null, [b.x, b.y, b.z, b.turn], { focus: 700 }); }
    return out;
  }
  /**
   * A universe as it stands round whoever walks in this run, to be held against another one: all that is really there, and so whoever came along with the run as well,
   * whether or not the place has a body for them. `but` are those who look.
   */
  function sideOf(s: Session, but: ReadonlySet<Id>, stands = standsIn(s)): Side {
    const facts = plv.view(s.u).facts, own = (id: Id): boolean => sworn(s, id).some((x) => x === s.who || x === me);
    const stood = [...stands.values()].filter((q) => !but.has(q.w.id) && !(q.held !== null && but.has(q.held))).map((q): Stood => ({ w: q.w, state: q.state, at: q.at, held: q.held, thin: q.thin, ...(own(q.w.id) ? { mine: true } : {}) })), hour = hourOf(s, 1);
    return { place: s.place, stood, light: nightEyes(lightOf(s.place, hour)), hour, knows: (id) => facts.some((f) => f.s === id || idOf(f.o) === id) };
  }
  /** What is otherwise in `b`. Somebody who came along with a run has no looks of their own there, and is who they are in the place all the same. */
  function apartFrom(a: Side, b: Side, at: V3, view: View): Apart {
    const like = (x: Side, y: Side): Side => { const known = new Map(y.place.beings.map((w) => [w.id, w])), here = new Set(x.place.beings.map((w) => w.id)); return { ...x, stood: x.stood.map((q) => (isSite(q.w) || here.has(q.w.id) ? q : { ...q, w: known.get(q.w.id) ?? q.w })) }; };
    return otherwise(like(a, b), like(b, a), at, view);
  }
  /** The eye as it is, or as it would be if it came round whoever walks to look that way. */
  function viewNow(b: { readonly x: number; readonly y: number; readonly z: number }, yaw?: number): View {
    const { fov, aspect } = shape(), feet: Vec3 = [m(b.x), m(b.y), m(b.z)], c: Camera = cam && Math.hypot(cam.eye[0] - feet[0], cam.eye[2] - feet[2]) < 30 ? cam : (() => { const y = eye.yaw, back: Vec3 = [feet[0] - Math.sin(y) * 5, feet[1] + 2.4, feet[2] + Math.cos(y) * 5]; return { eye: back, at: [back[0] + Math.sin(y) * 6, back[1] - 0.6, back[2] - Math.cos(y) * 6], fov }; })();
    if (yaw === undefined) {
      // A sheet beside the picture has the eye a little to one side for as long as it is open. It is told of what one sees when that has closed.
      const dx = c.at[0] - c.eye[0], dz = c.at[2] - c.eye[2], l = Math.hypot(dx, dz) || 1, by = ((feet[0] - c.eye[0]) * -dz + (feet[2] - c.eye[2]) * dx) / l, over = (p: Vec3): Vec3 => [p[0] - (dz / l) * by, p[1], p[2] + (dx / l) * by];
      return { cam: { ...c, eye: over(c.eye), at: over(c.at) }, aspect };
    }
    const by = off(yaw, Math.atan2(c.at[0] - c.eye[0], c.eye[2] - c.at[2])), round1 = (p: Vec3): Vec3 => { const x = p[0] - feet[0], z = p[2] - feet[2]; return [feet[0] + x * Math.cos(by) - z * Math.sin(by), p[1], feet[2] + x * Math.sin(by) + z * Math.cos(by)]; };
    return { cam: { ...c, eye: round1(c.eye), at: round1(c.at) }, aspect };
  }
  /** What was found otherwise where one has come to, for as long as the line at the top tells of it. */
  let landedOn: { readonly u: UniverseId; readonly from: string; readonly apart: Apart; readonly sight: number } | null = null;
  /** Where the eye comes round to by itself, unless a hand has it: a bearing, and until when. */
  let easedAt = 0, glance: { readonly yaw: number; readonly since: number } | null = null;
  const glanceAt = (yaw: number): void => { if (ui.reducedMotion) { eye.behind(yaw, eye.pitch); return; } glance = { yaw, since: performance.now() }; };
  /** All that is not the same here as in the universe one has come from, what is largest in the picture first. Each leads the eye to it. */
  function differs(): void {
    const l = landedOn; if (!l) { whichWorld(); return; } const s = live(), c = plv.card(s.u), why = reasonOf(c.why), b = bodyOf(s), { things, wash } = l.apart;
    const close = (): void => sheet.close(), all = things.filter((x) => !x.soft && (x.far <= l.sight || x.drawn > 0)).slice().sort((x, y) => Number(y.drawn > 0) - Number(x.drawn > 0) || y.drawn - x.drawn || y.worth - x.worth), like = (x: Otherwise): number => all.filter((y) => y.says === x.says).length - 1, rows = all.filter((x, i) => all.findIndex((y) => y.says === x.says) === i).slice(0, 14);
    const sheet = ui.sheet(`Not as in ${l.from}`, [
      why === '' ? null : h('p', { class: 'says' }, ...prose(why)), wash ? h('p', { class: 'note' }, `Over it all: ${wash.says}.`) : null,
      rows.length === 0 ? h('p', { class: 'note' }, 'Everything within sight stands as it does there.') : h('ul', { class: 'list' }, ...rows.map((x) => h('li', {}, h('button', { type: 'button', class: 'way', onclick: () => { close(); if (b) glanceAt(Math.atan2(x.to[0], -x.to[1])); } }, h('span', { class: 'says' }, `${cap(x.says)}.`), h('span', { class: 'note' }, `${x.far < 1.5 ? 'Beside you' : `${Math.round(x.far)} metres off`}${x.side === null ? (x.far < 1.5 ? '' : ', ahead') : `, ${x.side}`}.${like(x) > 0 ? ` ${many(like(x), 'more', 'more')} like it.` : ''}`))))),
      h('div', { class: 'acts' }, ui.button('This place in the others', () => { close(); whichWorld(); }, { kind: 'quiet' })),
    ]);
  }
  /** The run one would have in another universe, on the spot where one stands. What one has with one, and which hour it is, go along. What was only tried does not. */
  function runIn(s: Session, b: SimBeing, to: UniverseId): { readonly far: Session; /** Whoever is walked cannot be walked there. */ readonly lost: boolean; /** Where one stands there is water. */ readonly wet: boolean } {
    const at: V3 = [b.x, b.y, b.z], { through, year } = s.world, bag = trial ? trial.luggage : s.onward().cast.find((c) => c.who === me) ?? luggage, knows = (id: Id): boolean => plv.view(to).facts.some((f) => f.s === id || idOf(f.o) === id);
    const come = (as: Id, at1: V3 = at): Session => begin({ as, at: at1, turning: true, ...(through !== null && knows(through) ? { through } : {}), ...(year === plv.world(s.u).year ? {} : { year }) }, { u: to, place: s.place.id }, bag);
    let far: Session, lost = false; try { far = come(s.who); } catch (e) { if (!(e instanceof Refusal) || s.who === me) throw e; far = come(me); lost = true; }
    // Where there is water, one comes to stand where it stays dry, and not only as deep as one can wade.
    const g = far.place.ground, cell = cellAt(g, b.x, b.z), wet = cell !== -1 && (g.y[cell] ?? 0) < seaAt(g, far.place.dials, far.sim.state.tick).y - WADE, up = wet ? upFrom(far, b) : null; if (up) far = come(far.who, [up[0], g.y[cellAt(g, ...up)] ?? 0, up[1]]);
    return { far, lost, wet };
  }
  /** What is otherwise in such a run, held against this one, for whoever looks from here. */
  function unlikeIn(s: Session, b: SimBeing, far: Session, here = standsIn(s), there = standsIn(far)): (v: View) => Apart {
    const at: V3 = [b.x, b.y, b.z], who = new Set([me, s.who, far.who]), side0 = sideOf(s, who, here), side1 = sideOf(far, who, there), i = cellAt(s.place.ground, b.x, b.z), j = cellAt(far.place.ground, b.x, b.z), rise = i === -1 || j === -1 ? 0 : (far.place.ground.base[j] ?? 0) - (s.place.ground.base[i] ?? 0);
    const low = `the ground you stand on lies ${many(Math.max(1, Math.round(Math.abs(rise) / 1000)), 'metre')} ${rise > 0 ? 'higher' : 'lower'}`, more: readonly Otherwise[] = Math.abs(rise) >= 700 ? [{ id: s.place.id, says: low, shown: low, far: 0, to: [0, 0], side: null, drawn: 0.002, worth: 0.3, soft: false }] : [];
    return (v) => { const a = apartFrom(side0, side1, at, v); return more.length === 0 ? a : { ...a, things: [...a.things, ...more].sort((x, y) => y.drawn - x.drawn) }; };
  }
  /** Stands the place as it is in another universe beside the one that is here, all of it still to gather, and gives the line about what is otherwise in it. */
  function bring(to: Relative): (where: string) => string {
    const s = live(), sc = scene, b = bodyOf(s); if (!sc || !b) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.');
    if (sheeted()) ui.closeSheet(); if (moment) onward(); spoken = null; spot = null; onway = false; hasty = false; push.x = 0; push.z = 0; if (b.act === 'walk') want({ do: 'stop' });
    const had = beyond; if (had && had.to.u === to.u && had.from === s && s.sim.state.tick - had.tick < 5 * TICKS && had.saw === standing(to.u) && (!had.at || Math.hypot(m(b.x) - had.at.x, m(b.z) - had.at.z) < 1.5)) return had.says;
    drop(); shut();
    const { far, lost, wet } = runIn(s, b, to.u), g = far.place.ground, cell1 = cellAt(g, b.x, b.z);
    const f = far.place, here = standsIn(s), there = standsIn(far), apart = new Set<string>(), both = new Map<string, { readonly focus: number; readonly thin: number; readonly to: Standing | null }>(), todo: (() => void)[] = [], coming: { readonly key: string; readonly q: Standing; readonly far: number }[] = [];
    for (const [key, q] of there) {
      const p = here.get(key), gap = p ? Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) : Infinity;
      // Somebody who stands a step from where they stand here is the same body, and takes the step. Farther off they go here and come there.
      if (p && alike(p, q, s.place, f) && (p.held !== null || gap < (isSite(q.w) ? 0.9 : 1.6) || key === '+' + s.who)) both.set(key, { focus: q.focus, thin: q.thin, to: p.held !== null || (gap < 0.01 && Math.abs(off(p.turn, q.turn)) < 0.01) ? null : q });
      else coming.push({ key, q, far: Math.hypot(q.x - m(b.x), q.z - m(b.z)) });
    }
    for (const key of [...here.keys(), ...sc.bodies.keys()]) if (!both.has(key)) apart.add(key);
    const bodies = new Map<string, Shown>(), land1 = JSON.stringify([s.place.look, s.place.dials.weather, s.place.dials.tide, s.place.ground.sea]) !== JSON.stringify([f.look, f.dials.weather, f.dials.tide, f.ground.sea]);
    for (const { key, q } of coming.sort((x, y) => x.far - y.far)) todo.push(() => {
      const fine = !isSite(q.w) ? key.startsWith('+') : mouthOf(q.w.form, [1, 1, 1]) !== null, name = key + THERE; addBody(sc.painting, f, q.w, { key: name, density: fine ? 1 : sc.density, uni: 0, ...(q.state === '' ? {} : { state: q.state }) });
      bodies.set(name, { ...shownOf(name, q.w, q.state, q.focus, 0), x: q.x, y: q.y, z: q.z, turn: q.turn, held: q.held, airy: q.thin, airs: q.thin, leaves: 1 - Math.max(0, beyond?.share ?? 0) }); scansDue = true;
    });
    todo.push(() => {
      const l = landApart(s.place, f), y = beyond; if (!y) return; y.afresh = land1 || l === null || l.wet; if (!l) return; y.patches = l.patches;
      // The nearest first, and not so much at once that a frame waits for it.
      const all = [...l.patches].map((k) => ({ k, far: (() => { const [i, j] = k.slice(3).split(',').map(Number); return Math.hypot(((i ?? 0) + 0.5) * 3.2 - m(b.x), ((j ?? 0) + 0.5) * 3.2 - m(b.z)); })() })).sort((x, y1) => x.far - y1.far).map((x) => x.k);
      for (let i = 0; i < all.length; i += 60) { const some = new Set(all.slice(i, i + 60)); y.todo.push(() => { addGround(sc.painting, f, some, { key: `ground${i === 0 ? '' : i}${THERE}`, density: sc.density }); }); }
    });
    const seat = [...there].find(([, q]) => q.w.id === far.who)?.[1] ?? null, own = plv.card(s.u).name, sight = sightIn(s.place), look = unlikeIn(s, b, far, here, there), tells: string[] = [];
    // It is told of what the eye has in front of it, so when that has come round some way, or sees more or less to its sides, it is worked out again.
    let known: { readonly yaw: number; readonly aspect: number; readonly apart: Apart } | null = null;
    const unlike = (): Apart => { const v = viewNow(b), yaw = Math.atan2(v.cam.at[0] - v.cam.eye[0], v.cam.eye[2] - v.cam.at[2]); if (known && Math.abs(off(yaw, known.yaw)) < 0.3 && Math.abs(v.aspect / known.aspect - 1) < 0.1) return known.apart; known = { yaw, aspect: v.aspect, apart: look(v) }; return known.apart; };
    const says = (where1: string): string => inOneLine(unlike(), sight, where1, own);
    // Where one stood there may be a wall, or water.
    const body1 = bodyOf(far);
    if (body1 && Math.hypot(body1.x - b.x, body1.z - b.z) > 700) { const on = cell1 === -1 ? undefined : f.sites[g.owner[cell1] ?? -1]; tells.push(on ? `${cap(on.name.replace(/\*/g, ''))} stands where you stood, so here you stand ${f.sites[g.owner[cellAt(g, body1.x, body1.z)] ?? -1]?.id === on.id ? 'on top of' : 'beside'} it.` : wet ? 'There is water where you stood, so here you stand on the nearest dry ground.' : 'There is no standing where you stood, so here you stand as near to it as there is.'); }
    if (lost) tells.push(`${cap(nameOf(s.who))} cannot be walked as in ${to.name}, so you stand there as yourself.`); if (trial) tells.push('That walk was only tried, so nothing of it is kept.');
    const lamps = lampsOf(f, Object.fromEntries([...there.values()].filter((q) => q.state !== '').map((q) => [q.w.id, q.state])));
    beyond = { to, from: s, s: far, saw: standing(to.u), tick: s.sim.state.tick, scene: { ...sc, place: f, from: f, end: THERE, bodies, rest: null, under: null, plain: true }, apart, both, todo, ready: false, patches: new Set(), afresh: false, light: nightEyes(lightOf(f, hourOf(far, 1), lamps)), at: seat, unlike, says, tells, share: -1, landing: false };
    return says;
  }
  /** Lets go of it. */
  function drop(): void {
    const y = beyond, sc = scene; beyond = null; if (!y || !sc || sc.painting !== y.scene.painting) return;
    lie({ ...y, share: -1 }, sc, 0); for (const b of sc.bodies.values()) { b.leaves = 0; b.due = true; }
    graft(sc.painting, { drop: [...sc.painting.bodies.keys()].filter((k) => k.endsWith(THERE)), end: '\u0000', patches: new Set() }); due = true;
  }
  /** Lays both of them out as far as the world has turned: what is not there lifts off, and what is only there gathers. */
  function lie(y: Beyond, sc: Scene, lean: number): void {
    if (y.share === lean && lean === 0) return; const now1 = y.share !== lean; y.share = lean;
    if (now1) { for (const [key, b] of sc.bodies) if (y.apart.has(key)) { b.leaves = lean; b.due = true; } else if (y.both.has(key)) b.due = true; for (const b of y.scene.bodies.values()) { b.leaves = 1 - lean; b.due = true; } }
    // Ground does not lift off: the other comes over it, and then this one goes from under that.
    if (y.patches.size === 0) return; const stays = 1 - clamp(lean * 2 - 1, 0, 1), comes = clamp(lean * 2, 0, 1), whole = { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], dissolve: 0, thin: 0, glow: 0, highlight: 0, focus: 1, fore: 0 };
    for (const x of sc.painting.bodies.get('ground')?.parts ?? []) if (y.patches.has(x.name)) renderer.setObject(x.obj, { alpha: stays });
    for (const [key, b] of sc.painting.bodies) if (b.kind === 'ground' && key.endsWith(THERE)) for (const x of b.parts) renderer.setObject(x.obj, { ...whole, alpha: comes });
  }
  /** The other universe is the one that is here now. What stood in both stays where it is, and no picture lies between. */
  function landed(y: Beyond, sc: Scene, s: Session, now: number): void {
    const bodies = new Map<string, Shown>(), names1 = new Set(y.patches); lie(y, sc, 1);
    const laid = graft(sc.painting, { drop: y.apart, end: THERE, patches: names1 });
    for (const [key, b] of sc.bodies) { const t = y.both.get(key); if (!t) continue; b.drawn = b.goal = t.focus; b.airy = b.airs = t.thin; if (t.to) { b.x = t.to.x; b.y = t.to.y; b.z = t.to.z; b.turn = t.to.turn; } b.leaves = 0; b.due = true; bodies.set(key, b); }
    for (const [key, b] of y.scene.bodies) { const key1 = key.slice(0, -THERE.length); bodies.set(key1, { ...b, key: key1, leaves: 0, due: true }); }
    beyond = null; raised = null; patched ||= y.afresh; scene = { ...sc, place: s.place, from: s.place, bodies, plain: true }; scene.under?.onto(s.place, laid); reconcile(scene, now); scene.plain = false; due = true;
  }
  /** Goes over. Nothing is lost by it: what was done here is kept here, and turning back leads to it. */
  async function goOver(to: Relative): Promise<UniverseId | null> {
    const y = beyond, s = live(), b = bodyOf(s); if (!y || !b || y.to.u !== to.u) return null; y.landing = true; left0 = s.u; const found = { u: to.u, from: plv.card(s.u).name, apart: y.unlike(), sight: sightIn(s.place) };
    // A scan that is not here yet is drawn as a plain form, and that is said where there is one.
    const plain = scansOf(y.scene.painting).filter((x) => x.key.endsWith(THERE) && x.shown === 0).length;
    try { await app.enter(to.u, s.place.id, { as: y.s.who, at: [b.x, b.y, b.z], turning: true, ...(y.s.world.through === null ? {} : { through: y.s.world.through }) }); } finally { y.landing = false; }
    if (beyond === y || session?.u !== to.u) return null;
    landedOn = found;
    for (const x of [...y.tells, ...(plain === 0 ? [] : [`${plain === 1 ? 'One thing here is' : `${plain} things here are`} drawn from ${plain === 1 ? 'a scan' : 'scans'} that this device does not hold yet, so ${plain === 1 ? 'it has' : 'they have'} a plain shape for now.`])]) ui.tell(x);
    return left0;
  }
  let left0: UniverseId | null = null;
  const turn: Turn = makeTurn(app, {
    here() { const s = session, b = s && bodyOf(s); return s && b && !catching ? { u: s.u, place: s.place, at: [b.x, b.y, b.z], through: s.world.through, year: s.world.year } : null; },
    held() {
      const s = session, b = s && bodyOf(s); if (!s || !b || !scene || scene.uni !== 0 || asleep || app.surface !== 'walk' || opening || catching || crossing) return '';
      return grip ? 'Put down what you are holding first.' : b.act === 'fallen' ? 'You have to be on your feet to turn the world.' : b.act === 'deed' ? 'Let what you are doing be done first. It takes a moment.' : null;
    },
    get full() { return grip !== null; }, get covered() { return document.querySelector('#frame.worded,#frame.walled,#frame.mute-chrome,#premise.on') !== null; }, read() { if (crossing || coming > 0) return; const f = untold; untold = null; f?.(); }, bring, drop, cross: goOver, get ready() { return beyond?.ready ?? false; }, get touched() { return eye.touched; },
    warm(u) { const s = session; if (s) try { plv.place(u, s.place.id); } catch (e) { if (!(e instanceof Refusal)) throw e; } },
    hear(place) { heardBy = new Map([...place.sites, ...place.beings].map((w) => [keyOf(w), { focus: w.focus, thin: isSite(w) ? (w.thin ?? 0) / 1000 : 0 }])); for (const b of scene?.bodies.values() ?? []) b.due = true; },
  });
  const warmed = new Set<string>();
  /** While nobody asks for anything, the place is read in the universes to either side of this one, so that it turns under the finger at once. */
  function idle(s: Session, now: number): void {
    if (now - arrived < 4000 || now - eye.touched < 2500 || touches.size > 0 || beyond || next || moment || !scene || scene.rest || bodyOf(s)?.act !== 'still') return;
    const { here } = turn.kin(), i = here.findIndex((x) => x.u === s.u); if (here.length < 2 || i < 0) return;
    for (const d of [1, -1]) { const x = here[(i + d + here.length) % here.length], k = x && `${x.u} ${s.place.id} ${standing(x.u)}`; if (!x || !k || warmed.has(k)) continue; warmed.add(k); try { plv.place(x.u, s.place.id); } catch (e) { if (!(e instanceof Refusal)) throw e; } return; }
  }

  /** Whose names are on a thing here and now. */
  const sworn = (s: Session, id: Id): readonly Id[] => { const now = s.sim.state.facts[id]?.['vouched']; return now ? [...new Set(now.map(idOf).filter((x): x is Id => x !== null))] : s.place.sites.find((w) => w.id === id && !w.side?.out)?.names ?? []; };

  // ── over the picture: names, and what is said ──
  const bare1 = 'pointer-events:none;display:none';
  const tag = h('div', { class: 'tag lit', style: `${bare1};white-space:normal;width:max-content;max-width:min(17rem,calc(100vw - 32px));text-wrap:balance`, 'aria-hidden': 'true' }), speech = h('div', { class: 'tag lit said', style: bare1, role: 'status' }), ways = h('div', { style: 'pointer-events:none' });
  el.append(ways, tag, speech);
  interface Spoken { readonly who: Id; readonly text: string; readonly at: number; readonly until: number; /** Somebody's own words, which those who live here do not talk over. */ readonly own: boolean; readonly told: boolean }
  let spoken: Spoken | null = null, waits: Spoken | null = null, tagged = '', plated: readonly HTMLElement[] = [], signs = new Map<string, HTMLButtonElement>(), tags = new Map<Id, HTMLElement>();
  /** What those you walk with have said, which waits for as long as something else is being read. */
  const calls: (readonly [Id, string])[] = [];
  /**
   * What is said in passing, small, over whoever says it. It waits while something that was asked for is being read, and for whatever was said just before it;
   * what has had to wait long is let go. `told`: not words of theirs, but what can be seen of what they did, so no name goes before it.
   */
  const speak = (who: Id, text: string, own = false, told = false): void => {
    const now = performance.now(), one: Spoken = { who, text, at: now, own, told, until: now + (own ? 4600 : 2600) + text.length * 62 };
    if (!own && (moment?.words || (spoken && spoken.who !== who && now < spoken.until))) { waits = one; return; }
    speech.replaceChildren(...(one.told ? [] : [h('small', {}, cap(nameOf(who)))]), text); spoken = one;
  };
  const putAt = (e: HTMLElement, x: number, y: number, show: boolean): void => { const v = show ? '' : 'none'; if (e.style.display !== v) e.style.display = v; if (show) e.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`; };
  /** The point of a body to hang its name over: its head, or for something wide the part of it nearest the visitor. */
  function overhead(id: Id, at: { readonly x: number; readonly y: number; readonly z: number }): Vec3 | null {
    const b = shownFor(id), drawn = b && scene?.painting.bodies.get(b.key); if (!b || !drawn) return null;
    const o = overOf(drawn); if (o) return [o[0], o[1] + 0.12, o[2]];
    if (!isSite(b.w)) return [b.x, b.y + drawn.height + 0.2, b.z];
    const w = m(b.w.size[0]) / 2, d = m(b.w.size[2]) / 2, a = b.turn, dx = at.x - b.x, dz = at.z - b.z, lx = clamp(dx * Math.cos(a) + dz * Math.sin(a), -w, w), lz = clamp(-dx * Math.sin(a) + dz * Math.cos(a), -d, d);
    // Not right over the visitor's own head.
    const u = Math.max(w, d) > 2 ? 0.8 : 0; return [b.x + (lx * Math.cos(a) - lz * Math.sin(a)) * u, b.y + Math.min(drawn.height, 3.2) + 0.25, b.z + (lx * Math.sin(a) + lz * Math.cos(a)) * u];
  }
  /**
   * Names over the picture. Each has a soft dark stroke behind it. None lies over another, over the news or below the waist of whoever walks: what would is
   * put above what is there already, and is left out where there is no room for it.
   */
  function labels(s: Session, at: { readonly x: number; readonly y: number; readonly z: number }, on: Id | null, now: number): void {
    const frame = canvas.clientWidth, side = sideways() ? boxOf('#sheets .sheet:not(.going)') : null, wide = side ? side.left : frame, news = boxOf('#news.on'), read = moment ? boxOf('#words.on') : null, left = lying() && read ? read.right + 10 : 0;
    // The line at the top makes room for what is being read, and so names may stand where it was.
    const top = Math.max(read ? boxOf('#here')?.bottom ?? 48 : parseFloat(getComputedStyle(document.getElementById('frame') as HTMLElement).getPropertyValue('--now')) || 60, news?.bottom ?? 0) + 4;
    const waist = renderer.project([at.x, at.y + 1.05, at.z]), foot = Math.min(canvas.clientHeight * 0.72, waist.shown && !(moment?.plates && eye.away > 0.6) ? waist.y : Infinity, (boxOf('#offer:not([hidden]) .big')?.top ?? Infinity) - 8), quiet = moment !== null || grip !== null || view !== null || eye.away > 0 || turn.share > 0;
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const write = (e: HTMLElement, x: number, y: number, show: boolean): boolean => {
      if (!show) { putAt(e, 0, 0, false); return false; } if (e.style.display === 'none') e.style.display = '';
      const w = e.offsetWidth / 2 + 4, tall = e.offsetHeight, cx = clamp(x, left + w + 4, Math.max(left + w + 4, wide - w - 4)); let cy = clamp(y, top + tall, foot);
      for (let i = 0; i < 4; i++) { const hit = taken.find((b) => cx + w > b.x0 && cx - w < b.x1 && cy > b.y0 && cy - tall < b.y1); if (!hit) break; cy = hit.y0 - 3; }
      if (cy - tall < top - 1 || foot - top < tall) { putAt(e, 0, 0, false); return false; }
      taken.push({ x0: cx - w, y0: cy - tall, x1: cx + w, y1: cy }); putAt(e, cx, cy, true); return true;
    };
    const seen = (v: { readonly x: number; readonly y: number; readonly shown: boolean } | null, edge = 0): boolean => v?.shown === true && v.x > edge && v.x < wide - edge && v.y > -40;
    if (spoken && now >= spoken.until) spoken = null;
    if (!spoken?.own && !moment?.words && !(phone() && sheeted())) { const c = calls.shift(); if (c) speak(c[0], c[1], true); }
    if (!spoken && waits && !moment?.words) { const w = waits; waits = null; if (now - w.at < 7000) speak(w.who, w.text, false, w.told); }
    // Whoever talks in passing comes first, and only where they can be seen. One's own words are always shown.
    const p = spoken && (!quiet || spoken.own) ? overhead(spoken.who, at) : null, q = p && renderer.project(p); if (spoken?.own && !seen(q)) write(speech, wide / 2, foot, true); else write(speech, q?.x ?? 0, (q?.y ?? 0) - 4, seen(q, -30));
    const shade = moment?.shade ? late : null, pale = shade ? scene?.bodies.get('+late') : undefined, r = shade ? (pale ? renderer.project([pale.x, pale.y + 2, pale.z]) : null) : on !== null && !quiet && spoken?.who !== on && !(phone() && sheeted()) ? (() => { const o = overhead(on, at); return o && renderer.project(o); })() : null;
    if (r && seen(r, 6)) {
      const b = shade ? undefined : shownFor(on as Id), w = b?.w, need = s.place.dials.firm, n = w && isSite(w) && need > 0 && w.params['mark-of'] === undefined ? sworn(s, w.id).length : null, text = shade ? 'You' : cap(nameOf(on as Id));
      const small = shade ? `${many(Math.max(1, Math.round(shade.ago / TICKS)), 'second')} ago` : n === null || FORM.get(w?.form ?? '')?.group === 'body' || (n >= need && !(isSite(w as Site) && (w as Site).side)) ? '' : n === 0 ? 'nobody’s name on it' : n > need ? many(n, 'name') : `${n} of ${many(need, 'name')}`;
      if (tagged !== text + small) { tagged = text + small; tag.replaceChildren(text, ...(small ? [h('small', {}, small)] : [])); }
      write(tag, r.x, r.y, true);
    } else putAt(tag, 0, 0, false);
    // Others whom somebody is walking as, by name: they are here as you are.
    const step = new Map((s instanceof Walk ? s.walkers : []).map((w) => [w.who, !w.here ? 'goes their own way now' : w.behind > 40 ? `not heard for ${many(Math.floor(w.behind / TICKS), 'second')}` : '']));
    const company = s.sim.cast.filter((c) => c.who !== s.who && c.driver !== 'rule'), was = tags; tags = new Map();
    for (const c of company) {
      const o = tracks.get(c.who)?.seen ? overhead(c.who, at) : null, v = o && renderer.project(o), e = was.get(c.who) ?? h('div', { class: 'tag lit', style: bare1 }), says = `${cap(nameOf(c.who))}\n${step.get(c.who) ?? ''}`; was.delete(c.who); tags.set(c.who, e);
      if (e.dataset['says'] !== says) { const [name = '', how = ''] = says.split('\n'); e.dataset['says'] = says; e.replaceChildren(name, ...(how ? [h('small', {}, how)] : [])); }
      if (!e.isConnected) ways.append(e); write(e, v?.x ?? 0, v?.y ?? 0, seen(v) && spoken?.who !== c.who && on !== c.who && !moment?.words);
    }
    for (const e of was.values()) e.remove();
    // Two of a kind in one picture each have their name. Where there is no room for one over the other they stand side by side, in the order of what they name.
    const plates = eye.away > 0.6 ? moment?.plates ?? [] : [], old = plated, put1 = plates.map(({ w, text: said }, i) => {
      const text = plain(said), e = old[i] ?? h('div', { class: 'tag lit', style: `${bare1};white-space:normal;width:max-content;max-width:${lying() ? 10 : 13}rem;text-wrap:balance` }), v = renderer.project([m(w.at[0]), m(w.at[1] + w.size[1]) + 1.2, m(w.at[2])]);
      if (e.textContent !== text) e.textContent = text; if (!e.isConnected) ways.append(e); const show = seen(v); if (show && e.style.display === 'none') e.style.display = '';
      return { e, x: v.x, y: v.y - 4, show, half: show ? e.offsetWidth / 2 + 6 : 0, tall: show ? e.offsetHeight + 3 : 0 };
    });
    plated = put1.map((x) => x.e); const [one = null, two = null] = put1.filter((x) => x.show).sort((a, b) => a.x - b.x);
    if (one && two && put1.length === 2) { const lack = one.half + two.half - (two.x - one.x), upper = Math.min(one.y, two.y), lower = Math.max(one.y, two.y); if (lack > 0 && lower - upper < Math.max(one.tall, two.tall) && lower - one.tall - two.tall < top) { const most = wide - two.half, x0 = clamp(one.x - lack / 2, left + one.half, Math.max(left + one.half, most - one.half - two.half)); one.x = x0; two.x = Math.min(most, Math.max(two.x + lack / 2, x0 + one.half + two.half)); } }
    for (const x of put1) write(x.e, x.x, x.y, x.show);
    for (const e of old.slice(plated.length)) e.remove();
    // The ways out of here, written over the spot. The words are set each time: two places may both lead to a third, by roads of different names.
    const had = signs; signs = new Map();
    const sign = (id: string, called: string, go: () => void, v: { readonly x: number; readonly y: number; readonly shown: boolean }, show: boolean): void => {
      const key = `${s.place.id} ${id}`, name = plain(called), b = had.get(key) ?? h('button', { class: 'tag lit', type: 'button', style: 'pointer-events:auto;display:none;white-space:normal;width:max-content;max-width:15rem;text-wrap:balance', onclick: go }); had.delete(key); signs.set(key, b);
      if (b.textContent !== name) b.textContent = name; if (!b.isConnected) ways.append(b); write(b, v.x, v.y, show && !quiet && seen(v));
    };
    for (const e of s.place.exits.map((e) => ({ e, far: Math.hypot(m(e.at[0]) - at.x, m(e.at[2]) - at.z) })).filter((x) => x.far < 40).sort((x, y) => x.far - y.far)) sign(e.e.to, e.e.name, () => want({ do: 'deed', deed: 'cross', on: e.e.to }), renderer.project([m(e.e.at[0]), m(e.e.at[1]) + 2.1, m(e.e.at[2])]), on !== e.e.to);
    if (raised) { const { site } = raised; sign('+rift', site.name, () => want({ do: 'go', to: [site.at[0], site.at[2]] }), renderer.project([m(site.at[0]), m(site.at[1]) + 5, m(site.at[2])]), true); }
    for (const b of had.values()) b.remove();
  }

  // ── what comes next, and what can be done ──
  let big: Offer | null = null, holding = false, going = false, served = false, council = false;
  /** What the big button is about, which is lit a little where it stands. */
  const calling = (): Id | null => (opening || grip || turn.to ? null : big ? big.on ?? null : quest?.on ?? null);
  const known = new WeakMap<Session['world'], ReadonlyMap<Id, Deed>>(), deedsOf = (w: Session['world']): ReadonlyMap<Id, Deed> => { let k = known.get(w); if (!k) { k = new Map(readDeeds(w).map((d) => [d.id, d])); known.set(w, k); } return k; };
  /** An offer as its button says it. Of what is told two ways it always says which account is meant: in the label where that is a word or two, and else under it. */
  function worded(o: Offer): { readonly label: string; readonly note: string } {
    const says = o.side?.says.trim() ?? '', short = says.replace(/[.\s]+$/, ''); if (says === '') return { label: o.name, note: o.why };
    return short.split(/\s+/).length <= 3 ? { label: `${o.name}: ${short.charAt(0).toLowerCase()}${short.slice(1)}`, note: o.why } : { label: o.name, note: shutQuote(says) };
  }
  /** What the story asks for that can be done from here, or what has to come before it: `next` in src/next.ts, which everybody who walks here goes by. */
  function askedFor(p: Percept): Offer | undefined {
    const n = p.next; if (!n?.asked || n.how !== 'do' || n.deed === undefined) return undefined;
    const o = p.offers.find((x) => x.ready && x.deed === n.deed && x.on === n.on); if (o && p.quests.find((q) => !q.done)?.id.startsWith(BACK)) return { ...o, name: n.label, why: n.note };
    return o ?? { deed: n.deed, ...(n.on === undefined ? {} : { on: n.on }), name: n.label, why: n.note, ready: true, far: 0 };
  }
  // ── the tide ──
  /** The first moment within so many ticks when the sea will be too deep to stand in here, or null. mm. */
  function soaked(s: Session, x: number, z: number, ticks: number): number | null {
    const g = s.place.ground, d = s.place.dials, { tick } = s.sim.state, dry = (t: number): boolean => open(g, x, z, seaAt(g, d, t).y, () => true); if (d.tide === 0 || !dry(tick)) return null;
    for (let t = 10; t <= ticks; t += 10) if (!dry(tick + t)) return t; return null;
  }
  /** Whether the sea will be over whoever does this before it is done. */
  function tooWet(s: Session, b: SimBeing, o: Offer): boolean {
    const g = s.place.ground, d = s.place.dials, x = o.on === undefined ? undefined : s.sim.state.things[o.on] ?? (() => { const y = bodyOf(s, o.on); return y ? [y.x, y.y, y.z] as const : undefined; })(), far = x ? Math.hypot(x[0] - b.x, x[2] - b.z) : 0, long = (deedsOf(s.world).get(parseDeed(o.deed).base)?.takes ?? 0) + Math.round(far / 160); if (d.tide === 0) return false;
    if (!x || far < 2500) return soaked(s, b.x, b.z, long + 10) !== null;
    const { y } = seaAt(g, d, s.sim.state.tick), c = nearest(g, x[0], x[2], (k) => open(g, ...middle(g, k), y, () => true)); return c !== -1 && soaked(s, ...middle(g, c), long + 10) !== null;
  }
  /** The nearest ground that stays dry at the top of the tide. */
  const upFrom = (s: Session, b: SimBeing): readonly [number, number] | null => { const g = s.place.ground, c = nearest(g, b.x, b.z, (k) => g.kind[k] !== 3 && open(g, ...middle(g, k), g.sea + s.place.dials.tide + WADE / 2, () => true)); return c === -1 ? null : middle(g, c); };
  let warned = -1e9, wetted: { readonly o: Offer; readonly wet: boolean } | null = null;
  const shutQuote = (t: string): string => `“${t}”`;
  async function perform(o: Offer): Promise<void> {
    if (o.deed === 'look' && o.on !== undefined) { inspect(o.on); return; }
    want({ do: 'deed', deed: o.deed, ...(o.on === undefined ? {} : { on: o.on }) });
  }
  /** What has to come first where something is refused, as a button of its own: the name that comes off, the walk to where that is done. */
  function mending(o: Offer): { readonly label: string; readonly note: string; run(): void } | null {
    const x = o.ready ? undefined : o.mends?.[0]; if (!x || x.do === 'wait') return null;
    const { deed, on, at } = x, says = x.says.replace(/[.\s]*$/, '.');
    if (x.do === 'deed') return deed === undefined ? null : { label: percept?.offers.find((y) => y.deed === deed && y.on === on)?.name ?? x.says.replace(/[.\s]+$/, ''), note: 'That comes first.', run: () => want({ do: 'deed', deed, ...(on === undefined ? {} : { on }) }) };
    return !at ? null : { label: 'Take me there', note: says, run: () => { spot = { at: [m(at[0]), m(at[1]), m(at[2])], until: null }; want({ do: 'go', to: [at[0], at[2]] }); } };
  }
  const mendLine = (o: Offer, done?: () => void): Child[] => { const x = mending(o); return x ? [ui.button(x.label, () => { done?.(); x.run(); }), h('p', { class: 'need' }, x.note)] : []; };
  const offerLine = (o: Offer, done?: () => void): Child[] => [
    h('div', { class: 'acts' },
      ui.button(worded(o).label, async () => { if (!o.ready) throw new Refusal('not-ready', o.need ?? 'That cannot be done now.', ''); done?.(); await perform(o); }, { kind: o.ready ? 'plain' : 'quiet', ...(o.why ? { title: o.why } : {}) }),
      // Of two accounts of one thing it is said which: the buttons read alike.
      h('p', { class: 'need' }, [o.side ? shutQuote(o.side.says) : o.ready ? o.why : '', o.ready ? '' : o.need ?? 'Not now.'].filter(Boolean).join(' ')), ...mendLine(o, done)),
  ];
  /** The stories that have been begun here, each of which can be walked again. */
  function begunHere(s: Session): HTMLElement[] {
    const l = along() ? [] : s.perceive().quests.filter((q) => q.from === 'thread' && q.steps.some((x) => x.done)); if (l.length === 0 && !trial) return [];
    return [h('section', { class: 'part' }, h('h3', {}, l.length === 0 ? 'Trying it' : l.length === 1 ? 'The story' : 'The stories'), ...l.map((q) => h('p', { class: 'note' }, `${shutQuote(threadName(s, q.id))}: ${q.done ? (s.sim.state.did[s.who] ?? []).includes(`${q.id}/lost`) ? 'it is lost here.' : 'it is done.' : `${q.steps.filter((x) => x.done).length} of ${many(q.steps.length, 'step')} done.`}`)),
      h('div', { class: 'acts' }, ui.button('From the beginning', () => anew(app.place)), h('p', { class: 'need' }, `Everybody is where they were written, and nothing has been done yet.${trial ? '' : ' This walk is kept.'}`)),
      trial ? h('div', { class: 'acts' }, ui.button('Leave off trying it', async () => { ui.closeSheet(); const { place } = app, u = putBack(); await app.enter(u, place); }), h('p', { class: 'need' }, 'You are back where you were before you tried it. Nothing you did since is kept.')) : null)];
  }
  /** What nobody has said yet, asked for on the spot: a few words here, or the page of the book where it takes more. */
  async function unsaid(x: NonNullable<Percept['quests'][number]['asks']>): Promise<void> {
    if (x.p === 'step') { openDesk(app, { kind: 'thread' }); return; }
    const { s, p } = x; if (s === undefined) return; if (p !== 'tells') { app.read(live().u, s); return; }
    const name = cap(nameOf(s)), [is, them] = pronounOf(plv.world(live().u), s), got = await ui.ask(`What will ${nameOf(s)} tell you?`, [{ id: 'says', label: 'In their own words', long: true, hint: `More can be written for ${them} in the Codex, and when each thing is said.` }], `Let ${them} say so`, `${cap(is)} ${is === 'they' ? 'say' : 'says'} it to whoever talks to ${them}. It is written down under your name.`, `${live().u} ${s}`);
    if (got?.['says']?.trim()) app.land(plv.reply(live().u, { id: `gap:${s}`, kind: 'loose-end', about: s, chapter: '', says: '', worth: 0, asks: { s, p } }, got['says']), `${name} has something to tell now.`);
  }
  function everything(): void {
    const s = live(), all = s.perceive().offers, near = [...new Set(all.map((o) => o.on ?? ''))];
    const sheet = ui.sheet('What can be done here', near.map((on) => h('section', { class: 'part' }, h('h3', {}, on === '' ? 'Here' : cap(nameOf(on))), ...all.filter((o) => (o.on ?? '') === on).flatMap((o) => offerLine(o, () => sheet.close())))).concat(begunHere(s), [...rows].flatMap((f) => { const x = f(); return x instanceof HTMLElement ? [x] : []; })));
  }
  /** Whether the present step is done standing here, or nowhere in particular. */
  const there = (b: SimBeing): boolean => !quest || (quest.at ? Math.hypot(quest.at[0] - b.x, quest.at[2] - b.z) < 1300 : quest.on === undefined);
  let onway = false, /** Seconds for which the eye still turns to what the button is about. Below nought: that begins when whoever walks has stopped. */ regard = 0, /** What the eye turns to instead, once somebody has said something of it. */ heeded: Id | null = null, /** Time is let go by until what is waited for has come, or anybody touches anything. */ hasty = false;
  /** What stands nearest to a spot that has no name of its own. */
  const hardBy = (s: Session, at: V3): string => { const w = s.place.sites.filter((x) => !x.side?.out && x.name !== '').map((x) => { const o = outline(x); return { x, d: Math.hypot(at[0] - o.x, at[2] - o.z) - Math.max(o.hw, o.hd) }; }).filter((x) => x.d < 6000).sort((a, b) => a.d - b.d || (a.x.id < b.x.id ? -1 : 1))[0]?.x; return w ? `By ${nameOf(w.id).replace(/^(?:An?|The) (?=\S)/, (a) => a.toLowerCase())}` : ''; };
  /** What the way there goes over, where the line at the top speaks of it: the two are then seen to mean the same. */
  const bridging = (s: Session, b: SimBeing, at: V3): string => {
    const words = (quest?.text ?? '').toLowerCase(), dx = at[0] - b.x, dz = at[2] - b.z, l = dx * dx + dz * dz || 1;
    const w = s.place.sites.find((x) => {
      if (x.side?.out || FORM.get(x.form)?.foot !== 'deck' || x.id === quest?.on || !words.includes(x.form)) return false;
      const u = ((x.at[0] - b.x) * dx + (x.at[2] - b.z) * dz) / l, o = outline(x), off1 = Math.hypot(b.x + dx * u - o.x, b.z + dz * u - o.z); return u > 0.1 && u < 0.9 && off1 < Math.max(o.hw, o.hd);
    }); return w ? `${w.form === 'bridge' ? 'Over' : 'Along'} ${nameOf(w.id).replace(/^The (?=\S)/, 'the ')}` : '';
  };
  /** How far the spot is and which way it lies from where the eye looks, in the fewest words. */
  function whereabouts(s: Session, b: SimBeing): string {
    const { at, on } = quest ?? {}, exit = s.place.exits.find((e) => e.to === on || (at !== undefined && e.at[0] === at[0] && e.at[2] === at[2]));
    // What a way out is called is written over it, and is quoted as it stands there. Only the name of a place can be gone to.
    const plain1 = exit?.name.replace(/[.\s]+$/, '') ?? '', over = exit || !at ? '' : bridging(s, b, at), what = exit ? (!isWay(exit.name) && s.world.text(exit.to, 'name', '') === exit.name ? `The way to ${plain1.replace(/^The (?=\S)/, 'the ')}` : `The sign ${shutQuote(plain1)}`) : on !== undefined && (shownFor(on) || s.place.beings.some((w) => w.id === on)) ? cap(nameOf(on)) : at ? hardBy(s, at) : ''; if (!at) return what.replace(/[.\s]+$/, '');
    const far = Math.max(1, Math.round(Math.hypot(at[0] - b.x, at[2] - b.z) / 1000)), d = off(Math.atan2(at[0] - b.x, b.z - at[2]), eye.yaw), way = Math.abs(d) < 0.6 ? 'ahead' : Math.abs(d) > 2.3 ? 'behind you' : d > 0 ? 'to your right' : 'to your left';
    const goal = what.replace(/[.\s]+$/, ''); return `${over !== '' && goal.replace(/^By /, '') === over.replace(/^\S+ /, '') ? `${over}, ` : over !== '' && goal !== '' ? `${over}, to ${goal.replace(/^(?:The|An?|By) (?=\S)/, (x) => x.toLowerCase()).replace(/^by /, '')}, ` : goal ? `${goal}, ` : ''}${many(far, 'metre')} ${way}`;
  }
  /** Where to stand for something small that can be walked through: beside it, on the side one comes from, and not in the middle of it. mm. */
  function shy(s: Session, b: SimBeing, on: Id | undefined, at: V3): readonly [number, number] {
    const w = s.place.sites.find((x) => x.id === on && !x.side?.out), far = w ? Math.hypot(w.at[0] - b.x, w.at[2] - b.z) : 0; if (!w || far < 1400 || Math.max(w.size[0], w.size[2]) > 2400 || w.size[1] < 500 || Math.hypot(w.at[0] - at[0], w.at[2] - at[2]) > 400 || trodden(s, w)) return [at[0], at[2]];
    const k = clamp(Math.max(w.size[0], w.size[2]) / 2 + 550, 700, 1250) / far, x = w.at[0] + (b.x - w.at[0]) * k, z = w.at[2] + (b.z - w.at[2]) * k, g = s.place.ground;
    return open(g, x, z, seaAt(g, s.place.dials, s.sim.state.tick).y, () => true) ? [x, z] : [at[0], at[2]];
  }
  const toQuest = (): void => {
    const s = live(), q = quest, b = bodyOf(s); if (!q || !b) return; asked = true;
    const { at } = q, them = q.on === undefined ? undefined : bodyOf(s, q.on); onway = true;
    // Somebody who walks about is gone to wherever they are by then.
    if (them && at && q.on === them.id) want({ do: 'go', to: them.id }); else if (at) { const [x, z] = shy(s, b, q.on, at); want({ do: 'go', to: [Math.round(x), Math.round(z)] }); } else if (q.on !== undefined) want({ do: 'go', to: q.on });
  };
  // ── those one walks with ──
  const withWho = h('button', { type: 'button', class: 'word', onclick: () => { try { those(); } catch (e) { ui.wrong(e); } } }), sayIt = h('button', { type: 'button', class: 'word', onclick: () => { void sayAloud().catch(ui.wrong); } }, 'Say something'), withRow = h('div', { style: 'display:none;flex-wrap:wrap;gap:0 18px;width:fit-content', role: 'group', 'aria-label': 'Those you walk with' }, withWho, sayIt);
  document.getElementById('now')?.append(withRow);
  const mates = (w: Walk): readonly Walk['walkers'][number][] => w.walkers.filter((x) => !x.you);
  /** Who is here, in a line under what to do next. While somebody is waited for, that is what it says. */
  function tellWith(w: Walk | null): void {
    const show = w ? 'flex' : 'none'; if (withRow.style.display !== show) withRow.style.display = show; if (!w) return;
    const here = mates(w).filter((x) => x.here), slow = here.filter((x) => x.behind > 40), says = w.held || slow.length > 0 ? `Waiting for ${listed((slow.length > 0 ? slow : here).map((x) => x.name))}` : `With ${listed(here.map((x) => x.name))}`; if (withWho.textContent !== says) withWho.textContent = says;
  }
  async function sayAloud(): Promise<void> {
    const w = along(); if (!w) return; const names = listed(mates(w).filter((x) => x.here).map((x) => x.name));
    const got = await ui.ask('Say something', [{ id: 'words', label: 'Your words', need: true, hint: 'Up to 200 letters.' }], 'Say it', `${cap(names)} will see it over your head for a moment. It is in no history, and nobody keeps it.`, undefined, (x) => { const n = (x['words'] ?? '').length; if (n > 200) throw new Refusal('too-long', `That is ${n} letters.`, 'Say it in 200, or in two goes.'); }); if (!got) return;
    const words = got['words'] ?? ''; w.say(words); speak(w.who, words, true);
  }
  function those(): void {
    const w = along(); if (!w) return;
    const sheet = ui.sheet('Walking together', [
      h('ul', { class: 'list' }, ...w.walkers.map((x) => h('li', {}, h('div', { class: 'spread' }, h('p', { class: 'says' }, x.you ? 'You' : cap(x.name), ' ', h('span', { class: 'mark' }, plv.who(x.by).mark)), h('span', { class: `meta ${x.here && x.behind <= 40 ? 'ok' : 'wait'}` }, x.you ? '' : !x.here ? 'goes their own way now' : x.behind > 40 ? 'not heard just now' : 'in step'))))),
      h('p', { class: 'note' }, 'What you do is in one world for all of you. When it is over, each of you keeps your own part, under your own name, and the parts can be brought together. What you say is not kept.'),
      h('p', { class: 'note' }, 'Whoever is not heard for six seconds is lost to the others. Then each goes on in a world of their own.'),
    ], { foot: [ui.button('End it for all of us', () => { sheet.close(); w.finishTogether(); }, { kind: 'main' }), ui.button('Go my own way', async () => { sheet.close(); await app.goAlone('You go on by yourself from where you stand.'); }, { kind: 'quiet' })] });
  }
  /** What this universe is, and the ways from here to the others. */
  function whichWorld(): void {
    const s = live(), c = plv.card(s.u), keepers = c.keepers.map((k) => { const { kind, mark } = plv.who(k.key); return kind === 'you' ? 'you' : k.name.includes(mark) ? k.name : `${k.name} (${mark})`; }), close = (): void => sheet.close(), line = c.inversion || c.why, { here, without } = turn.kin(), others = here.filter((x) => x.u !== s.u), hand = matchMedia('(hover:hover) and (pointer:fine)').matches;
    const rows1 = others.map((x) => ({ x, says: h('span', { class: 'note' }, 'Reading it.') }));
    const sheet = ui.sheet(c.name, [
      line ? h('p', { class: 'says' }, ...prose(line)) : null,
      h('p', { class: 'note' }, `You are at ${s.place.name}. ${keepers.length > 0 ? `This universe is kept by ${listed(keepers)}. ` : ''}`),
      others.length === 0 && without.length === 0 ? null : h('section', { class: 'part' }, h('h3', {}, 'This place in other universes'),
        others.length === 0 ? null : h('p', { class: 'need' }, `${hand ? 'Press Q or R' : 'Swipe the name at the top'}, and the world turns to the next of them where you stand.`),
        h('ul', { class: 'list' }, ...rows1.map(({ x, says }) => h('li', {}, h('button', { type: 'button', class: 'way', onclick: () => { close(); turn.turnTo(x.u); } }, h('span', { class: 'says' }, x.name), says)))),
        without.length === 0 ? null : h('p', { class: 'note' }, `${listed(without.map((x) => x.name))} ${without.length === 1 ? 'comes' : 'come'} of the same beginning, and ${midway(s.place.name)} is not in ${without.length === 1 ? 'it' : without.length === 2 ? 'either' : 'any of them'}.`)),
      h('div', { class: 'acts' },
        ui.button('See it among the others', () => { close(); app.go('loom'); }), h('p', { class: 'need' }, 'The Loom shows every universe you have, what each began from and where they part.'),
        ui.button('Read it', () => { close(); app.go('codex'); }, { kind: 'quiet' }), h('p', { class: 'need' }, 'Everything that is said in this one, and who says so.')),
    ]);
    // Each is read when there is time for it, and the sheet stands there meanwhile.
    const read1 = (i: number): void => { const r = rows1[i]; if (!r || !r.says.isConnected) return; r.says.textContent = plain(unlikeHere(s, r.x)); setTimeout(() => { read1(i + 1); }, 30); }; setTimeout(() => { read1(0); }, 60);
  }
  /** What is otherwise in a relative of this universe, in one line, from where whoever walks stands: what it would be if one turned to it now. */
  function unlikeHere(s: Session, x: Relative): string {
    const b = bodyOf(s), y = beyond; if (!b) return ''; if (y?.to.u === x.u) return y.says('There');
    try { return inOneLine(unlikeIn(s, b, runIn(s, b, x.u).far)(viewNow(b)), sightIn(s.place), 'There', plv.card(s.u).name); } catch (e) { if (e instanceof Refusal) return e.message; throw e; }
  }
  /** What was put down last, while it is still what one is busy with. */
  let fresh1: { readonly id: Id; readonly until: number } | null = null;
  /** What has come to be told two ways, now that two worlds are one. The button leads to it before it goes on with any story. */
  let opened: { readonly id: Id; readonly until: number } | null = null;
  /** What whoever walks is doing just now, by the name it was offered under. */
  let atIt: { readonly key: string; readonly name: string } | null = null;
  function controls(s: Session, now: number): void {
    const party = along(); tellWith(party);
    ui.here(catching ? null : { name: plv.card(s.u).name, run: whichWorld });
    if (grip && !opening && !catching) { big = null; grip.frame(now); return; }
    const p = percept, b = bodyOf(s); if (!p || !b) return;
    const next1 = p.due ?? null, left = next1 ? Math.max(0, next1.ticks - (s.sim.state.tick - p.tick)) : 0;
    if (!next1) soonest = null; else if (soonest?.key !== next1.key || left > soonest.from) soonest = { key: next1.key, from: Math.max(left, 10 * TICKS) };
    const seconds = Math.ceil(left / TICKS);
    const { line } = turn, both = turn.halfway;
    ui.now(line !== null ? { text: line, ...(turn.landed && landedOn?.u === s.u ? { go: differs, goes: 'What else is different' } : { go: whichWorld, below: true }) } : quest ? { text: quest.text, ...(there(b) ? {} : { go: toQuest, below: served }), ...(next1 && soonest ? { soon: { text: `${next1.text} in ${seconds} s`, left: clamp(left / soonest.from, 0, 1), grave: seconds <= 10 } } : {}) } : party ? { text: `You are walking with ${listed(mates(party).filter((x) => x.here).map((x) => x.name))}.` } : null);
    if (turn.to) { big = null; const { to } = turn; ui.offer(both ? { label: `Go over to ${to.name}`, ...(s.changed && !trial ? { note: 'What you have done here is kept.' } : {}), run: () => { both.on(); }, more: { label: `Stay in ${plv.card(s.u).name}`, run: () => { both.back(); } } } : null); return; }
    if (moment) { big = null; if (!holding) goOn(moment); return; }
    // What was walked for can be done from here: that is far enough.
    if (onway && b.act === 'walk') { const o = askedFor(p); if (o && !(o.on !== undefined && bodyOf(s, o.on)?.act === 'walk' && o.far > 2)) { onway = false; regard = -1; want({ do: 'stop' }); } }
    if (onway && b.act !== 'walk' && there(b)) { onway = false; regard = 2.8; }
    if (holding) return;
    const d = raised && Math.hypot(raised.site.at[0] - b.x, raised.site.at[2] - b.z) < 9000 ? raised : null;
    if (d) { big = null; ui.offer({ label: `Go through to ${d.site.name}`, note: 'What you have done here is kept.', run: () => cross(d.site.id) }); return; }
    if (b.act === 'fallen' || opening || catching || crossing) { big = null; ui.offer(null); return; }
    // The sea does not wait for a deed to be done.
    const soon = b.act === 'walk' ? null : soaked(s, b.x, b.z, 10 * TICKS), up = soon === null ? null : upFrom(s, b);
    if (up) {
      if (now - warned > 20_000) { warned = now; sound.play('refuse'); ui.tell('The water is rising. In a moment it will be too deep to stand in here.', { tone: 'refused' }); }
      big = null; going = false; ui.offer({ label: 'Step back to dry ground', note: 'The water is rising where you stand', run: () => { onway = false; want({ do: 'go', to: up }); } }); return;
    }
    // While one is at something the button says what, and leads nowhere: it would be left half done.
    if (b.act !== 'deed') atIt = null; else {
      const key1 = `${b.deed ?? ''}|${b.on ?? ''}`, name1 = p.offers.find((o) => o.deed === b.deed && (o.on ?? null) === b.on)?.name; if (atIt?.key !== key1) atIt = { key: key1, name: name1 ?? '' };
      if (atIt.name !== '') { big = null; going = false; ui.offer({ label: atIt.name, note: 'It takes a moment.', run: () => undefined }); return; }
    }
    // What has just been put down and is short of names comes before the story: it is what one is looking at. The word itself is never given for anybody.
    if (fresh1 && (now > fresh1.until || s.u !== app.u)) fresh1 = null;
    const oath = fresh1 ? p.offers.find((o) => o.deed === 'vouch' && o.on === fresh1?.id) : undefined;
    if (oath && s.place.dials.firm > 0 && !onway) {
      const giving = b.act === 'deed' && b.deed === 'vouch' && b.on === oath.on; big = oath; going = false;
      ui.offer({ label: oath.name, note: oath.ready ? `It takes ${many(s.place.dials.firm, 'name')} to hold. Yours can be one of them.` : oath.need ?? 'Not now.', ready: oath.ready, run: () => (giving ? undefined : perform(oath)), more: { label: 'Not now', run: () => { fresh1 = null; } } }); return;
    }
    const torn = opened && now < opened.until && s.u === app.u ? s.place.sites.find((w) => w.id === opened?.id && w.side) : undefined; if (!torn) opened = null;
    // A story that asks for something goes first, or the button would lead one way and the line above it another.
    if (torn && !onway && !(p.next?.asked && p.next.how !== 'none')) {
      const o = p.offers.find((x) => x.deed === 'settle' && x.on === torn.id && x.ready), more = { label: 'Not now', run: () => { opened = null; } }, moving = b.act === 'walk' && spot !== null, far = Math.hypot(torn.at[0] - b.x, torn.at[2] - b.z);
      if (o) { if (moving) { spot = null; regard = -1; want({ do: 'stop' }); } big = o; going = false; served = false; ui.offer({ label: o.name, note: 'It is told two ways now that the two are one.', run: () => perform(o), more }); return; }
      if (far > 1500) { big = null; going = false; ui.offer(moving ? { label: 'On the way', note: 'Press to stop', run: () => { spot = null; want({ do: 'stop' }); } } : { label: 'Take me there', note: `${cap(nameOf(torn.id))} is told two ways now. ${many(Math.max(1, Math.round(far / 1000)), 'metre')} from here.`, run: () => { spot = { at: [m(torn.at[0]), m(torn.at[1]), m(torn.at[2])], until: null }; want({ do: 'go', to: [torn.at[0], torn.at[2]] }); }, more }); return; }
      opened = null;
    }
    const out = (o: Offer): Place['exits'][number] | undefined => s.place.exits.find((e) => e.to === o.on), n = p.next, called = askedFor(p), ready = p.offers.filter((o) => o.ready);
    // What the story asks for, then what is at hand, then what undoes something, and the way out only when that is where the story goes.
    const others = (but: Offer | null): { more?: { label: string; run: () => void } } => { const l = p.offers.filter((o) => o !== but && !(o.deed === 'look' && o.on === but?.on)), one = l[0]; return l.length === 0 || !one ? {} : { more: l.length === 1 && one.ready ? { label: `Or ${worded(one).label.slice(0, 1).toLowerCase()}${worded(one).label.slice(1)}`, run: () => { void perform(one); } } : { label: `${many(l.length, 'other thing')} to do here`, run: everything } }; };
    // Nothing that is asked for can be done from here: the button goes to where it can. The rest of what there is to do waits for whoever has just come to have done something.
    going = n?.asked === true && n.how === 'go' && quest !== null;
    served = going || called !== undefined;
    if (going) {
      big = null; const whither1 = whereabouts(s, b), comma = whither1.indexOf(', '), /* What has just been named is not named again. */ way = !n?.note ? whither1 : `${n.note} ${comma > 0 && n.note.startsWith(whither1.slice(0, comma)) ? whither1.slice(comma + 2) : whither1}`, moving = onway && b.act === 'walk';
      ui.offer(moving ? { label: 'On the way', note: `${way ? `${way}. ` : ''}Press to stop`, run: () => { onway = false; want({ do: 'stop' }); } } : { label: n?.label ?? 'Take me there', ...(way ? { note: way } : {}), run: toQuest, ...(begun || p.offers.some((o) => o.deed === 'settle') ? others(null) : {}) }); return;
    }
    // What comes by itself is waited for, and the time until then need not be sat through.
    if (n?.asked && n.how === 'wait' && !bare) {
      big = null; const left1 = n.ticks === undefined ? null : Math.max(1, Math.ceil((n.ticks - (s.sim.state.tick - p.tick)) / TICKS)), long1 = left1 === null || left1 > 12, soon1 = left1 === null ? n.note : `${n.note.replace(/[.]$/, '')}, in ${left1 > 90 ? many(Math.round(left1 / 60), 'minute') : `${left1} s`}.`;
      ui.offer(hasty ? { label: 'Time goes by', note: `${soon1} Press to stop`, run: () => { hasty = false; } } : party || !long1 ? { label: 'Wait here', note: soon1, run: () => undefined } : { label: 'Let the time go by', note: soon1, run: () => { begun = true; hasty = true; }, ...others(null) }); return;
    }
    hasty = false;
    // Nothing brings it about: that is said, with whatever else there is to do.
    if (n?.asked && n.how === 'none' && !bare) { big = null; ui.offer({ label: 'What can be done here', note: n.note, run: everything }); return; }
    if (bare && points.size > 0 && !called && !party) { big = null; ui.offer({ label: 'Put something down', note: 'A house, a tree, somebody to live here', run: () => { point('key', 0, 0); } }); return; }
    // What is asked next is a thing to be said, and not a thing to be done.
    const gap = called || party ? undefined : p.quests.find((q) => !q.done), first1 = gap?.from === 'gap' && (gap.at === undefined || there(b)) ? gap.asks : undefined;
    if (first1) { big = null; ui.offer({ label: first1.p === 'step' ? 'Begin a story' : first1.p === 'tells' ? 'Say what they tell' : 'Say what it is', note: first1.p === 'step' ? 'What there is to do, and when it is done' : gap?.why ?? '', run: () => unsaid(first1), ...others(null) }); return; }
    // Where nothing is asked and all there is here has been done just now, it is not offered round and round.
    if (!called && !party && n && !n.asked && n.how === 'none' && n.deed === undefined && (ready.length > 0 || p.offers.length === 0)) { big = null; ui.offer({ label: 'What can be done here', note: 'Look again, or build something', run: everything }); return; }
    const best = called ?? (n && !n.asked && n.deed !== undefined ? p.offers.find((o) => o.deed === n.deed && o.on === n.on) : undefined) ?? ready.find((o) => o.deed !== 'unvouch' && !out(o)) ?? ready[0] ?? p.offers.find((o) => o.need !== undefined) ?? null;
    big = best; if (!best) { ui.offer(null); return; }
    const under = b.act === 'deed' && b.deed === best.deed && b.on === (best.on ?? null);
    if (wetted?.o !== best) wetted = { o: best, wet: best.ready && tooWet(s, b, best) };
    const wet = wetted.wet && !under, first = mending(best);
    // What is refused is not offered over and over: the button goes on to what mends it.
    if (first) { ui.offer({ label: first.label, note: `${best.need ?? ''} ${first.note}`.trim(), run: first.run, ...others(null) }); return; }
    const said = worded(best);
    ui.offer({ label: said.label, note: wet ? 'The water would be over you before it was done. Wait for the tide to fall.' : !best.ready ? best.need ?? 'Not now.' : said.note, ready: best.ready && !wet, run: () => (under ? undefined : perform(best)), ...others(best) });
  }

  // ── what is heard ──
  const byMe = (s: Session, id: Id, reach: number): boolean => { const b = bodyOf(s), o = bodyOf(s, id) ?? null, t = s.sim.state.things[id], x = o?.x ?? t?.[0], z = o?.z ?? t?.[2]; return b !== undefined && x !== undefined && z !== undefined && Math.hypot(x - b.x, z - b.z) < reach * 1000; };
  function hear(s: Session, es: readonly SimEvent[]): void {
    const lines: string[] = [], /** What is seen of a deed that has words of its own. */ scenes: string[] = [], last: string[] = [], turns: NonNullable<SimEvent['world']>[] = [], party = new Set(s instanceof Walk ? mates(s).map((x) => x.who) : []), me1 = s.who, given = new Map<Id, string | undefined>(), waiting = moments.length; let no = false;
    for (const e of es) {
      const mine = e.who === me1, text = e.text ?? ''; 
      if (e.kind === 'said') {
        // What is said to whoever asked, or came to meet somebody, has the screen until it has been read. So have the last words of a story.
        if (e.hold !== undefined && mine) last.push(text); else if (e.hold !== undefined && e.on === me1) answer(s, e.who, text, e.hold);
        else if (mine) (narrated(e) ? scenes : lines).push(text); else if (e.on === me1 || byMe(s, e.who, 9)) speak(e.who, text, false, narrated(e));
        continue;
      }
      if (e.kind === 'bears') { if (e.on !== undefined && (mine || byMe(s, e.who, 12))) bears(s, e.on, text, e.hold); continue; }
      if (e.kind === 'undone') { if (mine) { no = true; queue({ words: { title: threadName(s, e.deed), text }, ...seenIn(s, text, [], true), ms: long(text, e.hold), still: true }); } continue; }
      if (e.kind === 'ended') continue;
      // Whoever has nothing to say has not been given words, and it is the one who asks that can give them.
      if (e.mute && mine && e.on !== undefined) { const s1 = e.on; ui.tell(text, { act: { label: 'Say what they tell', run: () => { void unsaid({ s: s1, p: 'tells' }).catch(ui.wrong); } } }); continue; }
      // A name given by you, or by somebody you had asked or stand beside, is seen to do what it does.
      if (e.kind === 'world' && e.world?.act === 'vouch' && e.world.on !== undefined && (mine || (byMe(s, e.world.on, 60) && sworn(s, e.world.on).includes(me1)))) given.set(e.world.on, e.world.to);
      // Of those who live here only the deed is heard, for the name is not one that is kept.
      if (!mine && e.kind === 'did' && e.on !== undefined && parseDeed(e.deed ?? '').base === 'vouch' && byMe(s, e.on, 60) && sworn(s, e.on).includes(me1)) given.set(e.on, parseDeed(e.deed ?? '').arg ?? undefined);
      // What somebody you walk with has done is news; what those who live here do goes by itself.
      if (!mine) { if (text && byMe(s, e.who, 60) && (e.kind === 'changed' || (e.kind === 'did' && e.deed !== 'look' && e.deed !== 'talk' && party.has(e.who)))) lines.push(cap(text)); continue; }
      if (e.kind === 'world' && e.world) turns.push(e.world);
      else if (e.kind === 'refused' || e.kind === 'blocked' || e.kind === 'fell') { no = true; lines.push(text); }
      else if (e.kind === 'did' && e.deed !== 'look' && text && !es.some((x) => x.who === me1 && x.world && x.world.act !== 'vouch')) lines.push(text);
      else if (e.kind === 'changed' && text) lines.push(cap(text.replace(/: [^:]+[.]$/, ': you.')));
    }
    if (no) sound.play('refuse'); else if (turns.length === 0 && es.some((e) => e.who === me1 && e.kind === 'did' && e.deed !== 'look' && e.deed !== 'talk')) sound.play(es.some((e) => e.who === me1 && e.on !== undefined && shownFor(e.on)?.w.form === 'bell') ? 'bell' : 'deed');
    const own = lines.filter((l, i) => l !== '' && lines.indexOf(l) === i), told = own.filter((l) => own.length === 1 || !l.startsWith('Done: ')).slice(0, 3).join(' ');
    const played = scenes.join(' '), shown = [...given].map(([id, to]) => counted(s, id, to)).some((x) => x), ended = es.filter((e) => e.kind === 'ended' && e.who === me1), back = lookedBack(s, es, played || told);
    // What opens a sheet is told on it, where it is not in the way.
    const sheet = turns.some((w) => w.act === 'converge' || w.act === 'settle');
    // What somebody was brought to say is heard out like anything else that is said to whoever asked.
    const brought = !no && /["“][^"”]{40,}/.test(told) ? es.find((e) => e.who === me1 && e.kind === 'did' && e.on !== undefined && e.on !== me1 && bodyOf(s, e.on) !== undefined)?.on : undefined;
    if (played !== '' && !back) { if (no || sheet) ui.tell(played); else { const n = moments.length; seenDone(s, played, es.find((e) => e.who === me1 && e.kind === 'did')?.on); /* The deed comes before what is written or said because of it. */ if (n > waiting) moments.splice(waiting, 0, ...moments.splice(n)); } }
    if (brought !== undefined && !sheet && !shown && !back) answer(s, brought, told, Math.round((long(told) * TICKS) / 1000));
    else if (told && !sheet && !shown && !back) { if (ended.length > 0 && !no) queue({ words: { text: told }, ms: long(told) }); else ui.tell(told, no ? { tone: 'refused' } : {}); }
    // A moment is held only once that has been answered, and what is told of that comes before the end of the story it ends.
    const close = (): void => { for (const e of ended) ending(e.text ?? '', last.join(' '), [...es.filter((x) => x.kind === 'did' && x.who === me1).flatMap((x) => (x.on === undefined ? [] : [x.on])), ...lastOf(s, e.deed)]); };
    if (ended.length > 0 && turns.some((w) => w.act === 'branch' && w.on !== undefined)) endlater = close; else close();
    for (const w of turns) try { turned(s, w, told); } catch (e) { ui.wrong(e); }
    if (!council && percept?.quests.some((q) => q.from === 'thread' && q.done)) { council = true; app.reveal('council'); }
  }
  const acted = new Set<string>();
  /** What comes of a deed that has words of its own is a scene: it has the card, with the eye on whoever it is about, or on what it was done to. Seen a second time it is only news. */
  function seenDone(s: Session, text: string, on: Id | undefined): void {
    if (acted.has(text)) { ui.tell(text); return; } acted.add(text);
    const seen = seenIn(s, text, on === undefined ? [] : [on]); onway = false;
    queue({ words: { text }, ...seen, ms: long(text), still: true });
  }
  /**
   * Whoever or whatever words are about, as the picture they are read over: somebody near, or a thing that stands here. `on`: whom and what they come from, the
   * likeliest first. `last`: they are the last words of a story, and what they call by its whole name may be some way off if it is large.
   */
  function seenIn(s: Session, text: string, on: readonly Id[], last = false): Pick<Moment, 'whom' | 'view' | 'held'> {
    const b = bodyOf(s), far = (x: SimBeing): number => (b ? Math.hypot(x.x - b.x, x.z - b.z) : 1e9), named1 = (x: SimBeing): boolean => { const n = nameOf(x.id).replace(/^The /, ''), first = n.split(' ')[0] ?? n; return text.includes(n) || (/^\p{Lu}.{2}/u.test(first) && text.split(/[^\p{L}'’-]+/u).includes(first)); };
    const near = s.sim.state.beings.filter((x) => x.id !== s.who && far(x) < 9000).sort((x, y) => far(x) - far(y) || (x.id < y.id ? -1 : 1)), [he] = near.map((x) => ({ x, is: cap(pronounOf(s.world, x.id)[0]) })).filter(({ is }) => (is === 'He' || is === 'She') && new RegExp(`\\b${is}\\b`).test(text));
    const from = on.map((id) => near.find((x) => x.id === id)).find((x) => x !== undefined), called = near.find(named1), shown1 = (x: SimBeing): Pick<Moment, 'whom' | 'view' | 'held'> => ({ whom: x.id, view: facing(x.id), held: true });
    // The last words are about what they name, and only then about whoever the last deed was done to.
    const them = last ? called ?? he?.x : from ?? called ?? he?.x; if (them) return shown1(them);
    // What was used up is not there any more. What the words speak of may be.
    const last1 = (x: Site): string => nameOf(x.id).split(' ').pop()?.toLowerCase() ?? '', gap = (x: Site): number => (b ? Math.hypot(x.at[0] - b.x, x.at[2] - b.z) : 1e9), reach = (x: Site): number => (last ? clamp(3 * Math.max(...x.size), 14_000, 45_000) : 9000), here = s.place.sites.filter((w) => !w.side?.out && w.name !== '');
    // Somebody of whom only a likeness or their light is there is still whom it is about.
    const like = /\b(?:He|She|They)\b/.test(text) ? here.filter((w) => w.form === 'person' && gap(w) < 14_000).sort((x, y) => gap(x) - gap(y))[0] : undefined;
    // Unless the last words begin with a thing by its whole name: then it is what they are about.
    if (like && !(last && here.some((w) => w !== like && gap(w) < reach(w) && text.startsWith(cap(nameOf(w.id)))))) return { view: inView([like]) };
    // What can be picked up is only there to be seen if it lies where it did.
    const lies = (w: Site): boolean => { const at = s.sim.state.things[w.id]; return weightOf(w) !== 'loose' || (at !== undefined && Math.hypot(at[0] - w.at[0], at[2] - w.at[2]) < 300 && !s.sim.state.beings.some((x) => x.carries.includes(w.id))); };
    // Its whole name says more than a word of it, which something nearer may share.
    const whole = (w: Site): boolean => { const n = nameOf(w.id); return text.includes(n) || text.includes(cap(n)); };
    const of = on.map((id) => here.find((w) => w.id === id && (!last || gap(w) < reach(w)) && lies(w))).find((w) => w !== undefined), told = here.filter((w) => gap(w) < reach(w) && ((last && text.includes(cap(nameOf(w.id)))) || (gap(w) < 9000 && last1(w).length > 2 && new RegExp(`\\b(?:${last1(w).replace(/[^a-z0-9]/g, '.')}|${w.form})\\b`, 'i').test(text)))).sort((x, y) => Number(whole(y)) - Number(whole(x)) || gap(x) - gap(y))[0], site = last ? told ?? (from ? undefined : of) : of ?? told;
    return site ? { view: inView([site]) } : from ? shown1(from) : {};
  }
  const threadName = (s: Session, id: Id | undefined): string => threads(s.world).find((t) => t.id === id)?.name ?? '';
  /** Somebody speaks to you: the eye goes to their face, and their words stand under them until they have been read. */
  function answer(s: Session, who: Id, text: string, hold: number): void {
    waits = null; if (spoken && !spoken.own) spoken = null; if (onway) want({ do: 'stop' }); onway = false;
    const name = cap(nameOf(who)); queue({ words: text.startsWith(name) ? { text } : { title: name, text }, whom: who, view: facing(who), ms: long(text, hold), still: true, after: byHand });
  }
  /** Whether whoever is here has walked or looked about by hand, on this device. */
  let handy = ((): boolean => { try { return localStorage.getItem('plv.hands') === '1'; } catch { return false; } })(), untell: (() => void) | null = null;
  const handed = (): void => { if (handy) return; handy = true; untell?.(); untell = null; try { localStorage.setItem('plv.hands', '1'); } catch { /* It is only known until the page goes. */ } };
  /** That one can walk and look by oneself: told once, when somebody has spoken and there is time for it, to whoever has done neither. */
  function byHand(): void {
    if (handy || untell) return; try { localStorage.setItem('plv.hands', '1'); } catch { /* It is told again another time. */ }
    const off1 = ui.tell(matchMedia('(hover:hover) and (pointer:fine)').matches ? 'The keys W, A, S and D walk, and dragging with the mouse looks about.' : 'Your thumb walks on the left and looks on the right.', { stay: true, seen: () => { untell = () => undefined; } }); untell = off1; setTimeout(off1, 14_000);
  }
  /** Words have come to stand on something. They are read where they stand, if that is large enough to be read from. */
  function bears(s: Session, on: Id, text: string, hold: number | undefined): void {
    const site = s.place.sites.find((w) => w.id === on && !w.side?.out); onway = false;
    queue({ words: { title: cap(nameOf(on)), text }, ...(site ? { wall: site, view: inView([site]) } : {}), ms: long(text, hold) + 1500, still: true, begin: () => sound.play('write', Math.min(3, 0.8 + text.length / 60)) });
  }
  /** Whether it is something one walks on. */
  const trodden = (s: Session, site: Site): boolean => { const at = s.place.sites.indexOf(site); return s.place.ground.kind.some((k, c) => k === 3 && s.place.ground.owner[c] === at); };
  /** What is told of a thing by one account of it: in the words it was given, or in the ones that tell it from the other. */
  const toldAs = (place: Place, w: Site): string => { if (w.side?.says) return w.side.says; const of = place.sites.filter((x) => x.id === w.id && x.side); return of.length > 1 && w.side ? inWords(w, of).replace(/[.\s]+$/, '').replace(/^./, (x) => x.toLowerCase()) : ''; };
  /** Names over things that are told apart in one picture: what each is called, or where they are called alike what is said of each. */
  function platesOf(ws: readonly Site[]): Moment['plates'] {
    const same = new Set(ws.map((w) => nameIn(w))).size < ws.length;
    // Of two in one spot the words under them say it all.
    return ws.length < 2 || ws.some((w, i) => ws.some((x, k) => k < i && Math.hypot(w.at[0] - x.at[0], w.at[2] - x.at[2]) < 600)) ? undefined : ws.map((w) => { const says = (same && session ? toldAs(session.place, w) : '').split(/(?<=[.!?]) /)[0]?.replace(/[.\s]+$/, '') ?? ''; return { w, text: says === '' ? cap(nameIn(w)) : w.side?.says ? shutQuote(says) : `${cap(nameIn(w))}: ${says}` }; });
  }
  const nameIn = (w: Site): string => (w.side?.out ? w.name : nameOf(w.id));
  /** One name more on something that bears people: it is seen whole, from where there is room for it, as it firms. `to`: the account sworn to, where there is more than one. False when it has nothing to show for a name. */
  function counted(s: Session, id: Id, to?: string): boolean {
    const need = s.place.dials.firm, of = s.place.sites.filter((w) => w.id === id), site = (to === undefined ? undefined : of.find((w) => w.facts.includes(to))) ?? of.find((w) => !w.side?.out); if (!site || site.params['mark-of'] !== undefined || (need === 0 && !(site.side && site.side.of > 1 && mine1(s, site)))) return false;
    // Where no number of names makes a thing firm, an oath is seen to do what it does all the same: that account of it is the one that stands.
    if (need === 0) {
      const v = plv.view(s.u), told = v.paradoxes.find((x) => x.id === site.side?.paradox)?.facts[site.side?.i ?? 0], f = told === undefined ? undefined : v.fact(told);
      const with1 = uniqueOf((f?.who ?? []).filter((x) => x !== key).map((x) => cap(plv.who(x).name))), says = toldAs(s.place, site);
      queue({ words: { title: cap(nameOf(id)), text: `${says === '' ? '' : site.side?.says ? shutQuote(says) : `${cap(says)}.`} You swear to it${with1.length > 0 ? `, and so ${with1.length === 1 ? 'does' : 'do'} ${listed(with1)}` : ''}. In this world it stands so for you.`.trim() }, view: inView([site]), account: { id, out: site.side?.out === true }, ms: 5800 }); return true;
    }
    const out = site.side?.out === true, n = out ? site.names.length + sworeTo(s, site) : sworn(s, id).length, deck = trodden(s, site), more = need - n;
    firming.add(id); queue({ words: { title: cap(nameOf(id)), text: `${site.side?.says ? `${shutQuote(site.side.says)} ` : ''}It has ${tallied(n, need)}. ${out ? '' : n >= need ? (deck ? 'It will bear you now.' : 'It stands firm.') : `${cap(more === 1 ? 'one' : String(more))} more, and it ${deck ? 'will bear you' : 'stands firm'}.`}`.trim() }, view: inView([site]), ...(site.side ? { account: { id, out } } : {}), ms: 5800, begin: () => { firming.add(id); } }); return true;
  }
  /**
   * A deed that changes nothing and has only words to show for itself is one of looking. Done where light is slow, by somebody whose own has not caught up with them,
   * it is they themselves who are to be seen: they are watched until they set off.
   */
  function lookedBack(s: Session, es: readonly SimEvent[], told: string): boolean {
    const e = es.find((x) => x.kind === 'did' && x.who === s.who && x.deed !== undefined), d = e && deedsOf(s.world).get(parseDeed(e.deed ?? '').base), b = bodyOf(s), l = late; if (!d || !b || !l || d.then.length === 0 || !d.then.every((x) => 'say' in x) || (e?.on !== undefined && bodyOf(s, e.on)) || Math.hypot(l.x - b.x, l.z - b.z) < 12_000) return false;
    // Where they set off from is what is looked at: their light may still be on its way there.
    const way = s.sim.state.trail[s.who] ?? []; let i = way.length - 1; while (i >= 0 && way[i]?.[5] !== 1) i--; while (i >= 0 && way[i]?.[5] === 1) i--;
    const e0 = way[i], from: Vec3 = e0 ? [m(e0[1]), m(e0[2]), m(e0[3])] : [m(l.x), m(l.y), m(l.z)], yaw = Math.atan2(from[0] - m(b.x), m(b.z) - from[2]);
    // What they turned to set off stands right by them, and is not to hide them, nor where they come past.
    const beside = posts(s, from[0], from[2]);
    queue({ words: { text: told }, shade: true, ms: 40_000, over: () => !late || (off0 !== null && s.sim.state.tick - off0.at > 4.6 * TICKS),
      // They come past, and the eye goes round after them: toward where whoever looks is standing.
      pan: (v, dt) => {
        // Where it is drawn, and not where it is by now.
        const l1 = scene?.bodies.get('+late'), dx = late && l1 ? l1.x - v.eye[0] : 0, dz = late && l1 ? l1.z - v.eye[2] : 0, x = v.at[0] - v.eye[0], z = v.at[2] - v.eye[2], far = Math.hypot(x, z), have = Math.atan2(x, -z); if (!off0 || Math.hypot(dx, dz) < 1) return v;
        const { fov, aspect } = shape(), aim = Math.atan2(dx, -dz) - (lying() ? Math.atan(((clear().left + 0.84) / 2) * Math.tan(fov / 2) * aspect) : 0), a = have + off(aim, have) * toward(dt, 0.05); return { ...v, at: [v.eye[0] + Math.sin(a) * far, v.at[1], v.eye[2] - Math.cos(a) * far] };
      },
      view: (free) => framing(land(s), [[from[0], from[1], from[2]], [from[0], from[1] + 1.9, from[2]]], { ...shape(), free, yaw: yaw + 0.6, pitch: 0.12, least: 6.5, from: from[1], things: [...about(s, []), ...beside], round: 1.6 }) });
    return true;
  }
  /** The stories whose names have been told. */
  const titled = new Set<Id>();
  /** A story opens with its name, as a world does with its premise: when nothing else is being read, and before any of it is done. */
  function entitle(s: Session): void {
    const q = percept?.quests.find((x) => !x.done); if (!q || q.from !== 'thread' || titled.has(q.id) || q.id.startsWith(BACK) || grip || moment || moments.length > 0 || opening || catching || crossing || beyond || turn.to || along() || sheeted() || premised()) return;
    titled.add(q.id); if (q.steps.some((x) => x.done)) return;
    const name = threadName(s, q.id) || q.title, says = s.world.text(q.id, 'says', '').trim(); queue({ words: { title: 'A story', text: name, ...(says === '' ? {} : { foot: says }) }, ms: long(`${name} ${says}`) });
  }
  /** The worlds that came with the page and are not the one that whoever walks is in, or a branch of it. */
  function elsewhere(): readonly ReturnType<typeof plv.card>[] {
    const home = new Set<UniverseId>(), up = (u: UniverseId): void => { if (home.has(u)) return; home.add(u); for (const f of plv.store.charters.get(u)?.from ?? []) up(f.u); }; up(app.u);
    return PACKS.flatMap((p) => plv.cards().find((c) => c.name === p.title && c.how === 'root' && c.sealed && !home.has(c.u)) ?? []);
  }
  /** Where one might go when a story is over. */
  function whither(worlds: ReturnType<typeof elsewhere>): void {
    const sheet = ui.sheet('Where to now', [
      ...worlds.map((c) => h('div', { class: 'acts' }, ui.button(c.name, async () => { sheet.close(); await app.enter(c.u); }), h('p', { class: 'need' }, c.inversion || c.why))),
      h('div', { class: 'acts' }, ui.button('From the beginning', () => anew(app.place), { kind: 'quiet' }), h('p', { class: 'need' }, 'The world you are in, with nothing done in it yet. This walk is kept.')),
    ]);
  }
  /** What was last looked at as several things in one picture, which is what a story ends on if it ends with that. */
  let pictured: { readonly place: Id; readonly ids: readonly Id[]; readonly at: number } | null = null;
  /** Whom and what the last step of a story is about, people first. */
  const lastOf = (s: Session, id: Id | undefined): readonly Id[] => { const step = threads(s.world).find((t) => t.id === id)?.steps.at(-1); return step ? [...awaits(step, { values: (e, p) => s.world.all(e, p) }), ...(step.done ?? []).flatMap(namedIn)].filter((x) => x !== s.who) : []; };
  /** A story is over. That has the screen to itself, and whatever is next waits to be asked for. */
  function ending(is: string, words: string, on: readonly Id[]): void {
    const foot = [words ? is : '', trial ? 'Nothing of it is kept.' : ''].filter((x) => x !== '').join(' ');
    // A story that is lost here and not in a moment one held leads back there, and the card says so.
    const s0 = live(), back = along() ? undefined : s0.perceive(), n = back?.quests[0]?.id.startsWith(BACK) ? back.next : undefined, worlds = elsewhere().filter((c) => ![...onwards.keys()].some((k) => k.startsWith(slot(c.u, ''))));
    const last = pictured && pictured.place === s0.place.id && performance.now() - pictured.at < 60_000 ? s0.place.sites.filter((w) => !w.side?.out && pictured?.ids.includes(w.id)) : [], plates = platesOf(last); pictured = null;
    queue({ words: { text: words || is, ...(foot ? { foot } : {}), alone: true }, ms: Infinity, ...(last.length > 1 ? { view: inView(last), ...(plates ? { plates } : {}) } : seenIn(s0, words, on, true)), begin: () => sound.play('end'), ...(along() ? {} : n ? { more: { label: n.label, first: n.note, run: () => { const s = live(); sense(s); const o = percept ? askedFor(percept) : undefined; if (o) void perform(o); else toQuest(); } } } : worlds.length > 0 && !trial ? { more: { label: worlds.length === 1 ? 'Another world' : `${cap(COUNTS[worlds.length] ?? String(worlds.length))} other worlds`, run: () => { whither(worlds); } } } : { more: { label: 'From the beginning', run: () => { void anew(app.place).catch(ui.wrong); } } }) });
  }
  /** The end of a story that waits until what was done has been answered. */
  let endlater: (() => void) | null = null;
  /** Something done in the place that is about the history of it. */
  function turned(s: Session, w: NonNullable<SimEvent['world']>, told: string): void {
    if (w.act === 'vouch') { sound.play('vouch', Math.max(1, sworn(s, w.on ?? '').length)); return; }
    if (w.on === undefined) return;
    const { on } = w, alone = (what: string, go: (id: Id) => void): void => { void app.goAlone(what).then((yes) => { if (yes) go(on); }).catch(ui.wrong).finally(() => { const end = endlater; endlater = null; end?.(); }); };
    if (w.act === 'branch') alone('You are about to hold this moment, as a world of its own.', hold);
    else if (w.act === 'cross') void cross(w.on).catch(ui.wrong);
    else if (w.act === 'converge') alone('You are about to bring two worlds together.', together);
    else if (w.to !== undefined) dispute(w.to, told);
  }
  /** Holds this moment at a stone: a universe of its own that the stone then opens on, with everyone where they stand now. */
  function hold(stone: Id): void {
    app.keep(); const s = live(), on = s.onward(), r = plv.hold(s.u, stone, { place: s.place.id, name: `${cap(s.place.name)}, as you left it` });
    remember(r.held, on); remember(r.u, on); app.land(r, ''); const site = s.place.sites.find((w) => w.id === stone && !w.side?.out), text = `This moment is held, as ${shutQuote(plv.card(r.held).name)}. The stone opens on it now: cross when you like, and come back.`;
    queue({ words: { title: cap(nameOf(stone)), text }, ...(site ? { view: inView([site]) } : {}), ms: long(text), begin: () => sound.play('bell') });
  }
  /** How the place stood when two accounts of something here were settled, or two worlds made one. */
  let before: Session | null = null;
  /**
   * What stands now that did not, for want of names or because there were two accounts of it: looked at, all of it in one picture, while it firms. What was one
   * thing told two ways and is two things now is seen as two.
   */
  function risen(was: Session, s: Session): boolean {
    const need = s.place.dials.firm, count = (x: Session, w: Site): number => (w.side?.out ? w.names.length + sworeTo(x, w) : sworn(x, w.id).length), apart = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
    // The other of two that were one stands a little aside if it would stand in the first.
    const split = (x: Site, w: Site): boolean => w.id.startsWith(`${x.id}~`) && !was.place.sites.some((y) => y.id === w.id);
    const then = (w: Site): Site | undefined => was.place.sites.filter((x) => (apart(x.at, w.at) < 600 || split(x, w)) && x.form === w.form).sort((x, y) => Number(y.id === w.id) - Number(x.id === w.id))[0], all = s.place.sites.filter((w) => w.params['mark-of'] === undefined && w.name !== '' && !w.side?.paradox.startsWith('passed:'));
    const up = all.filter((w) => { const x = then(w), n = count(s, w); return x !== undefined && (need > 0 ? n >= need && (count(was, x) < need || (x.side !== undefined && !w.side)) : x.side !== undefined && (!w.side || (w.side.of > 1 && sworeIt(s, w) && !was.place.sites.some((y) => y.id === w.id && toldAs(was.place, y) === toldAs(s.place, w) && sworeIt(was, y)) && all.some((y) => y !== w && y.id === w.id && sworeIt(s, y))))); }); if (up.length === 0) return false;
    // The other account of it, and what the other account has become, belong in the same picture.
    const ws = [...new Set([...up, ...all.filter((w) => (need === 0 ? !w.side || sworeIt(s, w) : count(s, w) >= need) && up.some((x) => (w.side && x.side?.paradox === w.side.paradox) || (then(x)?.side && then(x)?.side?.paradox === then(w)?.side?.paradox)))])].slice(0, 4);
    const called = [...new Set(ws.map((w) => nameOf(w.id)))], each = ws.map((w) => ({ w, n: count(s, w) })), same = each.every((x) => x.n === each[0]?.n), holds = ws.length === 1 ? 'It holds.' : ws.length === 2 ? 'Both hold.' : 'All of them hold.';
    const text = need === 0 ? (ws.length === 1 ? 'It stands as it is, and nobody says otherwise.' : 'Both of them stand.') : `${ws.length === 1 ? 'It has' : same ? `${ws.length === 2 ? 'Each' : 'Every one'} has` : each.map((x) => `${tallied(x.n, need)} for ${x.w.side?.says ? shutQuote(x.w.side.says.replace(/[.]$/, '')) : nameOf(x.w.id)}`).join(', ')}${ws.length === 1 || same ? ` ${tallied(each[0]?.n ?? 0, need)}` : ''}. ${holds}`;
    // What was one thing told two ways and is two things now: that is what has changed, and the picture says the rest.
    const parted = ws.length > 1 && ws.every((w) => !w.side) && ws.some((w) => then(w)?.side), alike1 = ws.every((w) => w.form === ws[0]?.form), number = cap(COUNTS[ws.length] ?? String(ws.length)), plates = platesOf(ws);
    const says = parted ? `${number} ${alike1 ? `${ws[0]?.form ?? 'thing'}s` : 'things'} now, ${called.length === ws.length ? 'each with its own name' : 'and nobody has to choose'}. ${need === 0 ? 'Both of them stand.' : holds}`
      : need === 0 && ws.length > 1 && ws.every((w) => toldAs(s.place, w) !== '') ? `${cap(listed(ws.map((w) => (w.side?.says ? shutQuote(w.side.says) : toldAs(s.place, w)))))}${ws.every((w) => w.side?.says) ? '' : '.'} You swore to both, and here both stand.` : cap(text);
    if (ws.length > 1) pictured = { place: s.place.id, ids: ws.map((w) => w.id), at: performance.now() };
    for (const w of ws) firming.add(w.id); queue({ words: { title: cap(listed(called)), text: says }, view: inView(ws), ...(plates ? { plates } : {}), ...(ws[0]?.side ? { account: { id: ws[0].id, out: ws.length > 1 ? null : ws[0].side.out === true } } : {}), ms: 7000, begin: () => { for (const w of ws) firming.add(w.id); } }); return true;
  }
  /** What is told two ways now and was not, before two worlds were one: both accounts of it are looked at, and the button goes on from there. */
  function torn(was: Session, s: Session, quiet: boolean): void {
    const b = bodyOf(s), had = new Set(was.place.sites.flatMap((w) => (w.side ? [w.side.paradox] : []))), far = (w: Site): number => (b ? Math.hypot(w.at[0] - b.x, w.at[2] - b.z) : 0);
    const site = s.place.sites.filter((w) => w.side && !w.side.out && !had.has(w.side.paradox) && w.params['mark-of'] === undefined && w.name !== '').sort((x, y) => far(x) - far(y) || (x.id < y.id ? -1 : 1))[0]; if (!site?.side) return;
    const { paradox } = site.side, ways = [...new Set(s.place.sites.flatMap((w) => (w.side?.paradox === paradox && w.side.says ? [w.side.says.replace(/[.]$/, '')] : [])))];
    opened = { id: site.id, until: performance.now() + 180_000 }; if (quiet) return;
    const text = `It is told two ways, now that the two are one${ways.length > 1 ? `: ${listed(ways.map(shutQuote))}` : ''}. You can settle it where it stands, or leave it so.`;
    queue({ words: { title: cap(nameOf(site.id)), text }, view: inView([site]), account: { id: site.id, out: null }, ms: long(text) });
  }
  /** Shows what would come of making one universe of the two a stone joins, and does it if that is wanted. */
  function together(stone: Id): void {
    app.keep(); const s = live(), d = plv.door(s.u, stone);
    if (!d?.to) throw new Refusal('not-met', d ? `This page has not met ${d.name}.` : 'The stone opens on nothing yet.', d ? `Ask ${plv.who(d.keeper).name} (${plv.who(d.keeper).mark}) for a copy of it first.` : 'Hold a moment here first.');
    const from = d.to, x = bringing(app, s.u, from);
    const sheet = ui.sheet(x.title, x.body, { foot: [ui.button('Bring them together', () => { sheet.close(); const r = x.yes(); remember(r.u, s.onward()); before = s; sound.play('settle'); x.land(r); before = null; }, { kind: 'main' }), ui.button('Not yet', () => sheet.close(), { kind: 'quiet' })] });
  }

  // ── hands ──
  const touches = new Map<number, Touch>(), keys = new Set<string>(); let heading: number | null = null, level = 0, heldFor = 0, heldSince = 0, pair: { readonly a: number; readonly b: number; far: number } | null = null, asleep = true;
  const phone = (): boolean => canvas.clientWidth < 700, sheeted = (): boolean => document.getElementById('frame')?.classList.contains('has-sheet') === true;
  const DOWN: Readonly<Record<string, readonly [number, number]>> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  /** Turns thumbs and keys into a push over the ground, going by the way the eye looks. */
  function steer(now: number): void {
    let x = 0, y = 0;
    for (const c of touches.values()) if (c.kind === 'stick') { const d = Math.hypot(c.x - c.x0, c.y - c.y0); if (d > REST) { const k = Math.min(1, (d - REST) / (FULL - REST)) / d; x = (c.x - c.x0) * k; y = -(c.y - c.y0) * k; } }
    for (const k of keys) { const d = DOWN[k]; if (d) { x += d[0]; y += d[1]; } }
    // Whoever walks on from halfway walks on where they were.
    if (turn.to) { if (Math.hypot(x, y) > 0.3) turn.halfway?.back(); x = 0; y = 0; }
    if (keys.size > 0 && Math.hypot(x, y) > 0) handed();
    const force = Math.min(1, Math.hypot(x, y)) * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.45 : 1);
    if (force < 0.02) { push.x = 0; push.z = 0; push.held = false; heading = null; level = 0; return; }
    const step = ROUND / HEADINGS, a = eye.yaw + Math.atan2(x, y), up = [0.34, 0.74], down = [0.24, 0.64];
    if (heading === null || Math.abs(off(a, heading)) > step * 0.64) heading = Math.round(a / step) * step;
    level = force > (level > 1 ? down[1] as number : up[1] as number) ? 2 : force > (level > 0 ? down[0] as number : up[0] as number) ? 1 : 0;
    const v = [38, 68, 100][level] as number; push.x = Math.round(Math.sin(heading) * v); push.z = Math.round(-Math.cos(heading) * v);
    if (push.held) { if (heldSince === 0) { heldSince = now; heldFor = a; } else if (now - heldSince > 300 && Math.abs(off(a, heldFor)) > 0.7) push.held = false; }
    if (!push.held) heldSince = 0;
  }
  const letGo = (): void => { for (const c of touches.values()) if (canvas.hasPointerCapture(c.id)) canvas.releasePointerCapture(c.id); touches.clear(); keys.clear(); for (const k of ['KeyQ', 'KeyR']) turn.key(k, false); pair = null; if (grab || twist) { grab = null; twist = null; grip?.rest(); } ui.stick(null); };
  const points = new Set<(p: Pointed) => void>(), rows = new Set<() => Child | null>(), more = new Set<(id: Id) => Child | null>();
  let grip: Grip | null = null, twist: { readonly a: number; readonly b: number; readonly turn: number; readonly far: number } | null = null, grab: { readonly from: readonly [number, number]; readonly at: V3; /** From the finger to the foot of what is held, where it was taken hold of so high up that the ground behind it is far off, or there is none. */ readonly by: readonly [number, number] } | null = null;
  /** The ground under a spot of the picture, mm, whatever stands in front of it. Null for the sky. */
  function groundUnder(x: number, y: number): readonly [number, number] | null {
    const s = session, c = cam; if (!s || !c) return null;
    const g = s.place.ground, f: Vec3 = [c.at[0] - c.eye[0], c.at[1] - c.eye[1], c.at[2] - c.eye[2]], l = Math.hypot(...f), F = f.map((v) => v / l) as [number, number, number], flat = Math.hypot(F[0], F[2]) || 1, R: Vec3 = [-F[2] / flat, 0, F[0] / flat], U: Vec3 = [-R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1]];
    const t = Math.tan(c.fov / 2), a = ((2 * x) / canvas.clientWidth - 1) * t * (canvas.clientWidth / canvas.clientHeight), b = (1 - (2 * y) / canvas.clientHeight) * t, d: Vec3 = [F[0] + R[0] * a + U[0] * b, F[1] + U[1] * b, F[2] + R[2] * a + U[2] * b];
    const over = (k: number): number | null => { const i = cellAt(g, (c.eye[0] + d[0] * k) * 1000, (c.eye[2] + d[2] * k) * 1000); return i === -1 ? null : c.eye[1] + d[1] * k - Math.max(m(g.sea), m((g.kind[i] === 3 ? g.y[i] : g.base[i]) ?? 0)); };
    let was = 0; for (let k = 0.6; k < 120; k += 0.1 + k * 0.02) {
      const h = over(k); if (h === null) { if (was > 0) return null; continue; }
      if (h <= 0) { let lo = was || k - 0.1, hi = k; for (let n = 0; n < 8; n++) { const mid = (lo + hi) / 2; if ((over(mid) ?? 1) > 0) lo = mid; else hi = mid; } return [Math.round((c.eye[0] + d[0] * hi) * 1000), Math.round((c.eye[2] + d[2] * hi) * 1000)]; }
      was = k;
    }
    return null;
  }
  /** Whether a finger that comes down here has come down on what is held: on it, or within a thumb's width. */
  function onHeld(x: number, y: number): boolean {
    const b = scene?.bodies.get(HELD), drawn = b && scene?.painting.bodies.get(HELD); if (!b || !drawn) return false;
    const w = isSite(b.w) ? /* As wide as the ring round it. */ m(Math.max(b.w.size[0], b.w.size[2])) / 2 + 0.5 : 0.4, lo = renderer.project([b.x, b.y, b.z]), hi = renderer.project([b.x, b.y + drawn.height, b.z]), side = renderer.project([b.x + Math.cos(eye.yaw) * w, b.y, b.z + Math.sin(eye.yaw) * w]); if (!lo.shown) return false;
    const reach = Math.max(34, Math.min(Math.abs(side.x - lo.x), canvas.clientWidth * 0.4) + 12), top = hi.shown ? Math.min(hi.y, lo.y - 20) : 0; return Math.abs(x - lo.x) < reach && y > top - 22 && y < lo.y + Math.max(30, reach * 0.5);
  }
  /** Takes hold of it: by the ground under the finger, or by its own foot where a finger high up on it has only the sky behind it, or ground a long way off. */
  function takenAt(x: number, y: number): typeof grab {
    const b = grip && onHeld(x, y) ? scene?.bodies.get(HELD) : undefined; if (!grip || !b) return null; const at = grip.what().at, here = groundUnder(x, y), wide = isSite(b.w) ? Math.max(b.w.size[0], b.w.size[2]) : 800;
    if (here && Math.hypot(here[0] - at[0], here[1] - at[2]) < wide + 3000) return { from: here, at, by: [0, 0] };
    const foot = renderer.project([b.x, b.y, b.z]), from = foot.shown ? groundUnder(foot.x, foot.y) : null; return from ? { from, at, by: [foot.x - x, foot.y - y] } : here && { from: here, at, by: [0, 0] };
  }
  /** Two fingers have it: what they do from here on turns it and sizes it. */
  function grasp2(a: Touch, b: Touch): void { a.kind = 'twist'; b.kind = 'twist'; pair = null; grab = null; ui.stick(null); twist = { a: a.id, b: b.id, turn: Math.atan2(b.y - a.y, b.x - a.x), far: Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)) }; grip?.grasp(); }
  /** Tells whoever listens that a hand has pointed out a spot. False when nobody does, or there is no ground there. */
  function point(how: Pointed['how'], x: number, y: number, files: readonly File[] = []): boolean {
    const s = session, sc = scene, b = s && bodyOf(s); if (points.size === 0 || grip || !s || !sc || !b) return false;
    if (along()) { if (how !== 'held') ui.tell('This place is the same for all of you until your walk is over. Build when it is.'); return how !== 'held'; }
    const hit = how === 'key' ? null : renderer.pick(x, y), owner = hit && sc.painting.whose(hit.obj), it = owner && sc.bodies.get(owner.key); if (how !== 'key' && !hit) return false;
    const g = s.place.ground, px = hit ? Math.round(hit.at[0] * 1000) : Math.round(b.x + Math.sin(eye.yaw) * 2500), pz = hit ? Math.round(hit.at[2] * 1000) : Math.round(b.z - Math.cos(eye.yaw) * 2500), c = cellAt(g, px, pz); if (c === -1) return false;
    const p: Pointed = { how, at: [px, g.y[c] ?? 0, pz], on: it && !it.key.startsWith('+run') ? it.w.id : null, files }; for (const f of points) try { f(p); } catch (e) { ui.wrong(e); } return true;
  }
  /** A finger that rests on one spot has pointed at it. It is asked once, and is then no longer a stick or a tap. Where frames are slow its first moves may not have been heard of yet, so it has to lie still for a few of them too. */
  function resting(now: number): void { if (moment) return; for (const c of touches.values()) if (points.size > 0 && touches.size === 1 && !grip && (c.kind === 'stick' || c.kind === 'look') && c.far < REST && ++c.still > 5 && now - c.at > 620 && point('held', c.x, c.y)) { c.kind = 'done'; navigator.vibrate?.(12); } }
  canvas.addEventListener('dragover', (e) => { if (points.size > 0 && app.surface === 'walk') e.preventDefault(); });
  canvas.addEventListener('drop', (e) => { if (points.size === 0 || app.surface !== 'walk') return; if (point('dropped', e.offsetX, e.offsetY, [...(e.dataTransfer?.files ?? [])])) e.preventDefault(); });
  const showStick = (): void => { const c = [...touches.values()].find((t) => t.kind === 'stick'); ui.stick(c && (c.far > REST || performance.now() - c.at > 170) ? { x: c.x0, y: c.y0, dx: c.x - c.x0, dy: c.y - c.y0 } : null); };
  /** Too big to have been missed. */
  const vast = (b: Shown): boolean => isSite(b.w) && bulky(b.w);
  /** A thumb is wider than most of what it means. Whoever or whatever small stands within a thumb's width of the tap, and not behind what was hit, is what was meant. */
  function under(sc: Scene, x: number, y: number, hit: Vec3 | null): Shown | null {
    const e = cam?.eye; if (!e) return null;
    const far = hit ? Math.hypot(hit[0] - e[0], hit[2] - e[2]) + 1.5 : Infinity; let best: Shown | null = null, near = 24;
    for (const b of sc.bodies.values()) {
      const drawn = sc.painting.bodies.get(b.key); if (!drawn || b.going || b.w.id === session?.who || vast(b) || Math.hypot(b.x - e[0], b.z - e[2]) > Math.min(far, 45)) continue;
      const lo = renderer.project([b.x, b.y + drawn.height * 0.12, b.z]), hi = renderer.project([b.x, b.y + drawn.height * 0.92, b.z]); if (!lo.shown || !hi.shown) continue;
      const dx = hi.x - lo.x, dy = hi.y - lo.y, u = clamp(((x - lo.x) * dx + (y - lo.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(x - lo.x - dx * u, y - lo.y - dy * u); if (d < near) { near = d; best = b; }
    }
    return best;
  }
  /** A tap: a thing opens its card, the ground is walked to. */
  function tap(x: number, y: number): void {
    const s = session, sc = scene; if (!s || !sc || turn.to) return;
    // Beside words that are up, a tap means that they have been read, once they can have been. It sends nobody walking behind them.
    if (moment?.words && !grip) { if (spent > 900 && moment.ms < 1e6 && !moment.more) onward(); return; }
    if (grip) { const to = groundUnder(x, y); if (to) { grip.grasp(); grip.drag(to[0], to[1]); grip.rest(); } return; }
    const hit = renderer.pick(x, y), owner = hit && sc.painting.whose(hit.obj), exact = owner && sc.bodies.get(owner.key), b = exact && !vast(exact) ? exact : under(sc, x, y, hit ? hit.at : null) ?? exact;
    if (hit && owner && !b && owner.uni !== sc.uni && door) { inspect(door.site); return; }
    if (b && b.key.startsWith('+run:')) { runCard(b.key.slice(5)); return; }
    if (b && b.key.startsWith('+rift:')) { want({ do: 'go', to: [Math.round(b.w.at[0]), Math.round(b.w.at[2])] }); return; }
    if (b && b.key !== '+late') { inspect(b.w.id); return; }
    if (!hit) return;
    const to = [Math.round(hit.at[0] * 1000), Math.round(hit.at[2] * 1000)] as const, half = (s.place.ground.n * s.place.ground.cell) / 2;
    const g = s.place.ground, sea = seaAt(g, s.place.dials, s.sim.state.tick).y, inside = Math.abs(to[0]) < half && Math.abs(to[1]) < half, c = inside ? nearest(g, to[0], to[1], (k) => open(g, ...middle(g, k), sea, () => true)) : -1, end = c === -1 || (cellAt(g, ...to) === c) ? to : middle(g, c);
    want({ do: 'go', to: [end[0], end[1]] }); if (inside) spot = { at: [m(end[0]), m(g.y[cellAt(g, ...end)] ?? 0), m(end[1])], until: null };
  }
  // Hands are timed by when they moved, not by when a slow frame let the page hear of it.
  canvas.addEventListener('pointerdown', (e) => {
    if (app.surface !== 'walk' || asleep || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const now = e.timeStamp, base = { id: e.pointerId, x0: e.offsetX, y0: e.offsetY, x: e.offsetX, y: e.offsetY, at: now, far: 0, still: 0 };
    if (phone() && sheeted()) { ui.closeSheet(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* It has been lifted already. */ }
    const left = e.pointerType !== 'mouse' && e.offsetX < canvas.clientWidth / 2, busy = [...touches.values()].some((c) => c.kind === 'stick');
    const other = [...touches.values()].find((c) => c.far < 14 && now - c.at < 300); if (other && touches.size === 1) pair = { a: other.id, b: e.pointerId, far: Math.hypot(other.x - e.offsetX, other.y - e.offsetY) };
    const c: Touch = { ...base, kind: left && !busy ? 'stick' : 'look' }; touches.set(e.pointerId, c);
    if (!grip || twist) return;
    // On the thing that is held, a finger drags it. A second one beside it, or two that come down together, have it between them.
    const had = [...touches.values()].find((t) => t !== c && (t.kind === 'grab' || (pair !== null && t.id === pair.a))); if (had) { grasp2(had, c); return; }
    const held = takenAt(c.x, c.y); if (held) { c.kind = 'grab'; grab = held; grip.grasp(); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const c = touches.get(e.pointerId); if (!c) return;
    const dx = e.offsetX - c.x, dy = e.offsetY - c.y, now = e.timeStamp; c.x = e.offsetX; c.y = e.offsetY; c.far = Math.max(c.far, Math.hypot(c.x - c.x0, c.y - c.y0));
    if (c.kind === 'twist') {
      const a = twist && touches.get(twist.a), b = twist && touches.get(twist.b); if (!twist || !a || !b) return;
      grip?.twist((off(Math.atan2(b.y - a.y, b.x - a.x), twist.turn) / ROUND) * 1024, Math.hypot(b.x - a.x, b.y - a.y) / twist.far); return;
    }
    if (c.kind === 'grab') { const to = grab && c.far > 3 ? groundUnder(c.x + grab.by[0], c.y + grab.by[1]) : null; if (grab && to) grip?.drag(grab.at[0] + to[0] - grab.from[0], grab.at[2] + to[1] - grab.from[1]); return; }
    if (pair) {
      const a = touches.get(pair.a), b = touches.get(pair.b);
      if (!a || !b) pair = null;
      else {
        const far = Math.hypot(a.x - b.x, a.y - b.y), apart = (a.x - a.x0) * (b.x - b.x0) + (a.y - a.y0) * (b.y - b.y0) < 0, began = Math.hypot(a.x0 - b.x0, a.y0 - b.y0);
        // Two thumbs that go their own ways are walking and looking. Two fingers that draw together or apart are one hand.
        if (a.kind !== 'pinch' && apart && a.far > 12 && b.far > 12 && (began < 190 || far < began)) { a.kind = 'pinch'; b.kind = 'pinch'; pair.far = far; }
        if (a.kind === 'pinch') { eye.zoom(pair.far / Math.max(20, far)); pair.far = far; ui.stick(null); return; }
      }
    }
    if ((c.kind === 'look' || c.kind === 'stick') && c.far > 24) handed();
    if (c.kind === 'look' && c.far > 5) { const k = e.pointerType === 'mouse' ? 0.0042 : 0.0062; eye.look(dx * k, dy * k * 0.72, now); }
    if (c.kind === 'stick') {
      // The stick comes along behind a thumb that has gone past its edge, so turning back is felt at once.
      const d = Math.hypot(c.x - c.x0, c.y - c.y0), excess = d - FULL * 1.35; if (excess > 0) { const at = c as { x0: number; y0: number }; at.x0 += ((c.x - c.x0) / d) * excess; at.y0 += ((c.y - c.y0) / d) * excess; }
    }
  });
  const lift = (e: PointerEvent): void => {
    const c = touches.get(e.pointerId); if (!c) return; touches.delete(e.pointerId);
    if (c.kind === 'grab' || c.kind === 'twist') { grab = null; twist = null; for (const o of touches.values()) if (o.kind === 'twist') o.kind = 'done'; grip?.rest(); return; }
    if (pair && (pair.a === c.id || pair.b === c.id)) { for (const o of touches.values()) if (o.kind === 'pinch') o.kind = 'done'; pair = null; }
    if (e.type === 'pointerup' && c.kind !== 'pinch' && c.kind !== 'done' && c.far < NUDGE && e.timeStamp - c.at < BRIEF) try { tap(c.x, c.y); } catch (x) { ui.wrong(x); }
    showStick();
  };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { if (app.surface !== 'walk' || asleep) return; e.preventDefault(); eye.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016)); }, { passive: false });
  // A second finger must not zoom the page, nor a long press select it.
  for (const e of ['touchstart', 'touchmove']) canvas.addEventListener(e, (x) => { if (app.surface === 'walk') x.preventDefault(); }, { passive: false });
  const low = document.getElementById('offer');
  // The big button lies where a thumb rests. One that begins on it and moves off is walking or looking like any other, and only a still tap presses it.
  let rests: { readonly id: number; readonly x: number; readonly y: number; readonly at: number } | null = null, slid = false;
  low?.addEventListener('pointerdown', (e) => { slid = false; rests = e.pointerType !== 'mouse' && !asleep && app.surface === 'walk' && !moment && e.target instanceof Element && e.target.closest('.big') ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp } : null; });
  low?.addEventListener('pointermove', (e) => {
    const r = rests; if (!r || e.pointerId !== r.id || Math.hypot(e.clientX - r.x, e.clientY - r.y) < NUDGE) return; rests = null; slid = true; holding = false;
    const box = canvas.getBoundingClientRect(), x0 = r.x - box.left, y0 = r.y - box.top, x = e.clientX - box.left, y = e.clientY - box.top, left = x0 < canvas.clientWidth / 2 && ![...touches.values()].some((c) => c.kind === 'stick');
    touches.set(e.pointerId, { id: e.pointerId, x0, y0, x, y, at: r.at, far: Math.hypot(x - x0, y - y0), still: 0, kind: left ? 'stick' : 'look' }); try { canvas.setPointerCapture(e.pointerId); } catch { touches.delete(e.pointerId); }
  });
  // A finger that is up again, or taken away by the browser, before the picture has it, tells the button and not the picture.
  low?.addEventListener('pointerup', lift); low?.addEventListener('pointercancel', lift);
  low?.addEventListener('click', (e) => { if (!slid || e.detail === 0) return; slid = false; e.preventDefault(); e.stopImmediatePropagation(); }, { capture: true });
  low?.addEventListener('pointerdown', () => { holding = true; }); for (const e of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(e, () => { setTimeout(() => { holding = false; }, 30); });
  window.addEventListener('blur', letGo);
  window.addEventListener('keydown', (e) => {
    if (app.surface !== 'walk' || asleep || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const on = e.target instanceof Element ? e.target : null, reading = on?.closest('.sheet') !== null && on !== null; if (on?.closest('input, textarea, select, [contenteditable]')) return;
    if (!reading && grip?.key(e.code, e.shiftKey)) { e.preventDefault(); return; }
    if (e.code in DOWN) { if (reading && e.code.startsWith('Arrow')) return; keys.add(e.code); e.preventDefault(); return; }
    if (e.code.startsWith('Shift')) { keys.add(e.code); return; }
    if (reading || e.repeat) return;
    if (turn.key(e.code, true, e.timeStamp)) { e.preventDefault(); return; }
    if (e.code === 'KeyE') { e.preventDefault(); document.querySelector<HTMLButtonElement>('#offer .big')?.click(); }
    else if (e.code === 'KeyB') { if (point('key', 0, 0)) e.preventDefault(); }
    else if (e.key === 'Escape') { want({ do: 'stop' }); spot = null; }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); turn.key(e.code, false, e.timeStamp); });

  // ── cards ──
  /** Words of the world, with the names in them made into links to their cards. */
  const prose = (text: string): Child[] => text.split(/(\[\[[^\][]+\]\])/).map((x): Child => { const got = /^\[\[([^\][|]+)(?:\|([^\][]*))?\]\]$/.exec(x); if (!got) return x; const id = got[1] as string; return h('button', { type: 'button', class: 'name', onclick: () => inspect(id) }, got[2] || nameOf(id)); });
  /** Somebody who speaks here, by name, with the mark of their key unless it is you. */
  const voice = (pub: Pubkey): Child[] => { const w = plv.who(pub); return w.kind === 'you' ? ['you'] : [w.name, ' ', h('span', { class: 'id' }, w.mark)]; };
  const voices = (pubs: readonly Pubkey[]): Child[] => pubs.flatMap((p, i): Child[] => [i === 0 ? null : i === pubs.length - 1 ? ' and ' : ', ', ...voice(p)]);
  /** The same by name alone, where a key would tell a reader nothing yet: with its mark only for two who go by one name. */
  const names = (all: readonly Pubkey[]): Child[] => { const pubs = [...all.filter((p) => p !== key), ...all.filter((p) => p === key)], called = pubs.map((p) => plv.who(p).name); return pubs.flatMap((p, i): Child[] => [i === 0 ? null : i === pubs.length - 1 ? ' and ' : ', ', ...(called.filter((n) => n === called[i]).length > 1 ? voice(p) : voice(p).slice(0, 1))]); };
  const uniqueOf = <T>(xs: readonly T[]): T[] => [...new Set(xs)];
  /** Everyone in this history with a voice. Where there is one, how settled a thing is says nothing. */
  const choir = (u: UniverseId): number => new Set(plv.view(u).facts.flatMap((f) => f.who)).size;
  /** Counts a voice for more or for nothing, in this reader's copy and no other. */
  const heed = (by: Pubkey, weight: number): void => {
    const { weights, other, name } = plv.lens; plv.setLens({ name: name === 'even' ? 'mine' : name, weights: { ...weights, [by]: weight }, other });
    ui.closeSheet(); ui.tell(`${weight === 0 ? `${cap(plv.who(by).name)} is not counted now.` : `${cap(plv.who(by).name)} is counted.`} Only your copy changed.`, { act: { label: 'Undo', run: () => { plv.setLens({ name, weights, other }); } } });
  };
  /** One claim: who says so, who has leaned on it, what it stands on, and what it took the place of. */
  function because(u: UniverseId, y: Why, one: boolean): HTMLElement {
    const w = plv.words(u), by = uniqueOf(y.said.map((x) => x.by)), acts = plv.acts(u, { fact: y.fact.k }).filter((a) => a.act !== 'vouch' && a.act !== 'settle');
    return h('li', {},
      h('details', {}, h('summary', { class: y.disputes.length > 0 ? 'claim disputed' : y.fact.m === 'Hypothetical' ? 'claim perhaps' : 'claim' }, w.claim(y.fact)),
        h('p', { class: 'meta' }, 'Said by ', ...(y.first.length > 0 ? [...voices(uniqueOf(y.first.map((x) => x.by))), `, of ${w.name((y.first[0] as (typeof y.first)[number]).of)}, and told apart by `] : []), ...voices(by), '.', y.used.length > 0 ? ' Relied on by ' : null, ...(y.used.length > 0 ? [...voices(y.used), '.'] : [])),
        y.because.length > 0 ? h('p', { class: 'meta' }, 'It rests on: ', y.because.slice(0, 4).map((f) => w.claim(f)).join('. '), '.') : null,
        y.was.length > 0 ? h('p', { class: 'meta' }, 'Before it: ', ...y.was.slice(-3).flatMap((x, i): Child[] => [i > 0 ? ', ' : null, h('span', { class: 'struck' }, x.o), ' (', ...voice(x.by), ')']), '.') : null,
        one ? null : ui.focus(y.focus, by.length),
        by.some((p) => p !== key) && !one ? h('div', { class: 'row' }, ...by.filter((p) => p !== key).flatMap((p) => { const muted = plv.lens.weights[p] === 0; return [ui.button(muted ? `Count ${plv.who(p).name}` : `Mute ${plv.who(p).name}`, () => heed(p, muted ? 1000 : 0), { kind: 'quiet', title: 'Only your copy changes' })]; })) : null,
        y.disputes.length > 0 ? ui.button('See what is disputed', () => dispute(y.disputes[0] as string), { kind: 'quiet' }) : null,
        acts.length > 0 ? h('div', { class: 'row' }, ...acts.map((a) => actButton(a))) : null));
  }
  const actButton = (a: Act): HTMLButtonElement => ui.button(a.label, async () => { const { session: was } = pane; if (a.act === 'say' || a.act === 'vouch') await signed(app); await app.act(a); if (pane.session !== was) ui.closeSheet(); }, { kind: 'quiet', title: a.ready ? a.means : a.need ?? '' });
  /** Another voice for a thing, where nobody has to swear for it to hold: it comes clearer where one stands, and the news says how many say so by now. */
  const agree = async (a: Act, id: Id): Promise<void> => {
    const body = (): Shown | undefined => [...(scene?.bodies.values() ?? [])].find((x) => x.w.id === id), was = session, drawn = body()?.drawn;
    await signed(app); await app.act({ ...a, means: '' });
    // The place is built again with one voice more in it. Seen from the same spot, the thing goes from how it was to how it is now.
    for (let i = 0; i < 80 && (session === was || !body()); i++) await new Promise((go) => { setTimeout(go, 50); });
    const b = body(); if (b && drawn !== undefined) { b.drawn = drawn; b.due = true; } heeded = id; regard = 2.8;
    const n = uniqueOf(plv.why(app.u, { entity: id }).flatMap((y) => y.fact.who)).length;
    ui.tell(`${cap(nameOf(id))}: ${n} voices now, ${clarity(plv.world(app.u).focusOf(id))}.`, { tone: 'good' });
  };
  /** Done standing in the place, so not offered a second time as something done from afar. */
  const inPlace = (a: Act): boolean => a.act === 'vouch' || a.act === 'converge' || a.act === 'contact' || (a.act === 'fork' && a.on !== undefined) || a.act === 'settle';

  /** What a thing is drawn from when that is a scan: where the file is, who could be asked for it, and whose work it is said to be. */
  function drawnFrom(id: Id): HTMLElement | null {
    const s = live(), w = s.place.sites.find((x) => x.id === id && !x.side?.out) ?? s.place.beings.find((x) => x.id === id), scan = w ? scanOf(isSite(w) ? w.params['scan'] : w.look['scan']) : null; if (!scan) return null;
    const said = plv.scans([s.u]).filter((x) => x.hash === scan.hash), by = uniqueOf(said.flatMap((x) => x.who)), others = by.filter((k) => k !== plv.me.pub).map((k) => plv.who(k)).map((x) => (x.name === 'someone' ? `whoever signs as ${x.mark}` : x.name)), credit = uniqueOf(said.filter((x) => x.on === id || said.every((y) => y.on !== id)).flatMap((x) => x.credit));
    const line = h('p', { class: 'note' }), row = h('div', { class: 'row', hidden: true }, ui.button('Ask for it again', () => { app.scans.want(scan.hash); }, { kind: 'quiet' }));
    const tell = (): void => { const { at } = app.scans.where(scan.hash), words = app.scans.says(scan, others.length > 0 ? others.slice(0, 4) : by.length > 0 ? ['yourself, on the device you put it down from'] : []); if (line.textContent !== words) line.textContent = words; line.className = at === 'here' ? 'note' : 'note wait'; row.hidden = at !== 'spoiled'; };
    tell(); const el = h('div', { class: 'acts' }, line, row, credit.length > 0 ? h('p', { class: 'meta' }, `Credit: ${credit.join('; ')}`) : null); telling.add({ at: el, tell }); return el;
  }
  function card(id: Id): void {
    const s = live(), { u } = s, view = plv.view(u), p = s.perceive(), site = s.place.sites.find((x) => x.id === id && !x.side?.out), others = s.place.sites.filter((x) => x.id === id && x.side?.out), alive = bodyOf(s, id), one = choir(u) <= 1, why = plv.why(u, { entity: id });
    const said = s.world.all(id, 'says').filter((x): x is string => typeof x === 'string'), seen = said.length > 0 ? '' : [inShort(s.world, view, id), ...why.filter((y) => ['owner', 'lives', 'part-of'].includes(y.fact.p)).slice(0, 2).map((y) => sentence(s.world, view, plv.canon(u), y.fact).text)].filter(Boolean).join(' ');
    const names = site ? sworn(s, id) : [], need = s.place.dials.firm, speakers = uniqueOf(why.flatMap((y) => y.fact.who)), marker = site?.params['mark-of'] !== undefined;
    const b = bodyOf(s), at = alive ? [alive.x, alive.z] as const : site ? [site.at[0], site.at[2]] as const : null, sees = p.sees.find((x) => x.id === id), far = sees?.far ?? (b && at ? Math.hypot(at[0] - b.x, at[1] - b.z) / 1000 : 0);
    const offers = p.offers.filter((o) => o.on === id && o.deed !== 'look'), dis = p.disputes.find((x) => x.on === id), paradox = dis?.paradox ?? (site?.side && !site.side.paradox.startsWith('passed:') ? site.side.paradox : undefined);
    const tellings = plv.tellings(u), differs = uniqueOf(view.of(id).map((f) => f.in).filter((x): x is Id => x !== undefined)).flatMap((x) => tellings.filter((t) => t.id === x && t.id !== s.world.through)), here = b ? { at: [b.x, b.y, b.z] as const } : {};
    // Where all of it is your own word already, saying it again would add nothing.
    const theirs = view.of(id).some((f) => f.m === 'Asserted' && f.who.some((k) => k !== plv.me.pub)), can = plv.acts(u, { entity: id }), voice1 = theirs && need === 0 && id !== s.who && !marker && !along() && !offers.some((o) => o.deed === 'vouch' || o.deed === 'unvouch') ? can.find((a) => a.act === 'vouch' && a.ready && a.on === id) : undefined;
    const acts = can.filter((a) => !inPlace(a) && !(a.act === 'walk' && a.on === s.place.id && a.u === u)), close = (): void => sheet.close();
    const mate = s instanceof Walk && id !== s.who ? s.walkers.find((x) => x.who === id && x.here) : undefined, self = id === s.who, whyBox = h('details', { class: 'part' }, h('summary', {}, self ? 'What is said of you here' : 'Why is this here?')); let opened = false;
    whyBox.addEventListener('toggle', () => {
      if (!whyBox.open || opened) return; opened = true; app.reveal('codex');
      const rank = (y: Why): number => (y.disputes.length > 0 ? 0 : y.fact.p === 'says' ? 1 : ['at', 'maker', 'owner', 'built', 'believes', 'wants'].includes(y.fact.p) ? 2 : ['kind', 'name', 'within', 'size', 'turn'].includes(y.fact.p) ? 4 : 3), all = [...why].sort((a, c) => rank(a) - rank(c));
      const list = h('ul', { class: 'list' }, ...all.slice(0, 7).map((y) => because(u, y, one)));
      if (all.length > 7) { const more = h('li', {}, ui.button(`${all.length - 7} more`, () => { more.remove(); for (const y of all.slice(7)) list.append(because(u, y, one)); }, { kind: 'quiet' })); list.append(more); }
      whyBox.append(why.length > 0 ? list : h('p', { class: 'note' }, 'Nobody has said anything of it yet.'));
    });
    const sheet = ui.sheet(self && id === me ? 'You' : marker && dis ? 'Two accounts of one thing' : cap(nameOf(id)), [
      marker && dis ? h('p', { class: 'says' }, apart(u, dis.paradox, dis.says, true)) : null,
      ...(marker ? [] : said.length > 0 ? said.slice(0, 3).map((x) => h('p', { class: 'says' }, ...prose(x))) : [h('p', { class: 'says' }, self && id === me ? 'You came here from somewhere else. What you do in this place is written down under your name.' : seen || (why.some((y) => y.fact.p === 'kind') ? '' : 'Nobody has said what this is yet.'))].filter((x) => x.textContent !== '')),
      ...(alive ? [] : (s.sim.state.facts[id]?.['bears'] ?? s.world.all(id, 'bears')).filter((x): x is string => typeof x === 'string' && x !== '').slice(0, 1).map((x) => h('p', { class: 'says' }, 'It says: ', shutQuote(x)))),
      drawnFrom(id),
      p.carries.length > 0 && self ? h('p', { class: 'note' }, `You are carrying ${listed(p.carries.map((c) => midway(c.name).replace(/,$/, '')))}.`) : null,
      sees && sees.ago > 2 * TICKS ? h('p', { class: 'note' }, (([them]) => `What you see of ${them} left ${them} ${Math.round(sees.ago / TICKS)} seconds ago.`)([s.world.text(id, 'kind') === 'person' ? pronounOf(s.world, id)[1] : 'it'])) : null,
      others.length > 0 && paradox !== undefined ? h('div', { class: 'pair' }, ...[site, ...others].filter((x): x is Site => x?.side?.paradox === paradox).map((x, i) => h('div', { class: x.side?.out ? 'side out' : 'side' }, h('p', { class: 'says' }, x.side?.says ?? dis?.sides[i] ? shutQuote(x.side?.says ?? dis?.sides[i] ?? '') : cap(x.name)), h('p', { class: 'meta' }, x.side?.out ? 'The account you are not standing in.' : 'The account you are standing in.', need > 0 && x.names.length > 0 ? ` Sworn to by ${listed(x.names.map(nameOf))}.` : '')))) : null,
      site && need > 0 && !marker ? h('p', { class: names.length >= need ? 'note' : 'note wait' }, names.length === 0 ? `Nobody stands behind it. It takes ${many(need, 'name')} to hold.` : `${cap(listed(names.map(nameOf)))} ${names.length === 1 && names[0] !== me ? 'stands' : 'stand'} behind it: ${names.length > need ? `${names.length} names, and it takes ${need}` : `${names.length} ${names.length === 1 ? 'name' : 'names'} of ${need}`}. ${names.length >= need ? 'It holds.' : trodden(s, site) ? 'It will not hold you.' : `It is only half there until ${need - names.length === 1 ? 'one more does' : `${need - names.length} more do`}.`}`) : null,
      one && !self && speakers.length > 0 && !marker && s.world.focusOf(id) < 1000 ? h('p', { class: 'note' }, `Only ${speakers.includes(plv.me.pub) ? 'you have' : `${plv.who(speakers[0] ?? '').name} has`} said so yet. It sharpens when somebody else does.`) : null,
      !one && !self && speakers.length > 0 ? h('div', { class: 'row' }, ui.focus(s.world.focusOf(id), speakers.length)) : null,
      ...offers.flatMap((o) => offerLine(o, close)),
      paradox !== undefined && !offers.some((o) => o.deed === 'settle') ? h('div', { class: 'acts' }, ui.button('Ways to settle it', () => dispute(paradox))) : null,
      voice1 ? h('div', { class: 'acts' }, ui.button('I say so too', async () => { close(); await agree(voice1, id); }, { title: voice1.means })) : null,
      far > 4 && at && !self ? h('div', { class: 'acts' }, ui.button('Go there', () => { close(); want({ do: 'go', to: id }); }), h('p', { class: 'need' }, `${Math.round(far)} metres away.`)) : null,
      mate ? h('p', { class: 'note' }, `Somebody else decides what ${mate.you ? 'you do' : (([is]) => (is === 'they' ? 'they do' : `${is} does`))(pronounOf(s.world, id))}: ${mate.name}, who signs as ${plv.who(mate.by).mark}, and walks here with you.`) : null,
      alive && !self && !mate && !along() && ['person', 'creature'].includes(s.world.text(id, 'kind')) ? h('div', { class: 'acts' }, ui.button(`Walk as ${nameOf(id)}`, async () => { close(); await app.enter(u, s.place.id, { as: id }); }), h('p', { class: 'need' }, (([is, them]) => `You go on as ${them}, with what ${is} ${is === 'they' ? 'carry' : 'carries'} and what ${is} ${is === 'they' ? 'want' : 'wants'}.`)(pronounOf(s.world, id)))) : null,
      s.who !== me && (self || id === me) ? h('div', { class: 'acts' }, ui.button('Be yourself again', async () => { close(); await app.enter(u, s.place.id, { as: me, ...here }); })) : null,
      differs.length > 0 || s.world.through !== null ? h('div', { class: 'row' }, ...differs.map((t) => ui.button(`See it as ${midway(t.name).replace(/,$/, '')} has it`, async () => { close(); await app.enter(u, s.place.id, { as: s.who, through: t.id, ...here }); }, { kind: 'quiet' })), s.world.through !== null ? ui.button('See it as it is', async () => { close(); await app.enter(u, s.place.id, { as: s.who, ...here }); }, { kind: 'quiet' }) : null) : null,
      whyBox,
      !self && !marker && (site || alive) ? h('div', { class: 'row' }, ui.button(`What can be done with ${s.world.text(id, 'kind') === 'person' ? pronounOf(s.world, id)[1] : 'it'}`, () => { close(); doneWith(app, id); }, { kind: 'quiet' })) : null,
      ...[...more].map((f) => f(id)),
      acts.length > 0 ? h('details', { class: 'part' }, h('summary', {}, 'Change it, or take it elsewhere'), h('div', { class: 'acts' }, ...acts.flatMap((a): Child[] => [actButton(a), h('p', { class: 'need' }, a.ready ? a.means : a.need ?? '')]), ui.button(`Read about ${self && id === me ? 'yourself' : nameOf(id)} in the Codex`, () => { close(); app.read(u, id); }, { kind: 'quiet' }))) : null,
    ]);
  }
  function inspect(id: Id): void {
    const s = live(); if (id !== s.who && s.sim.seen(id, bodyOf(s)?.x ?? 0, bodyOf(s)?.z ?? 0)) want({ do: 'look', on: id });
    card(id);
  }

  /** Why two things that are said cannot both be so. The two themselves are read as sentences of the Codex, and not as what the one is of the other. */
  function apart(u: UniverseId, paradox: string, says: string, whole = false): string {
    const view = plv.view(u), p = view.paradoxes.find((x) => x.id === paradox), facts = (p?.facts ?? []).map((k) => view.fact(k)).filter((f): f is Fact => f !== undefined); if (!p || (p.kind !== 'clash' && p.kind !== 'rule') || facts.length < 2) return says;
    const why = p.kind === 'rule' ? /[.] ([^.]+[.])$/.exec(p.says)?.[1] : undefined, end = [facts.length === 2 ? 'Both cannot be so.' : 'They cannot all be so.', why].filter((x) => x !== undefined).join(' ');
    return whole && facts.length < 4 ? `${facts.map((f) => read(u, f)).join(' ')} ${end}` : end;
  }
  const read = (u: UniverseId, f: Fact): string => { const t = sentence(plv.world(u), plv.view(u), plv.canon(u), f).text; /* Of the world one stands in its name need not be said. */ return f.s === WORLD ? t.replace(/^[^:.]{1,80}: (?=It is )/, '') : t; };
  /** Both sides of a dispute in the words of whoever holds them, and the ways it can be settled, each with what it comes to. */
  function dispute(paradox: string, told = ''): void {
    const u = session?.u ?? app.u, view = plv.view(u), p = view.paradoxes.find((x) => x.id === paradox); if (!p) throw new Refusal('settled', 'That is not in dispute here any more.', 'Look at it again: somebody has settled it.');
    const w = plv.words(u), facts = p.facts.map((k) => view.fact(k)).filter((f): f is Fact => f !== undefined), acts = plv.acts(u, { paradox }).filter((a) => a.act === 'settle');
    const own = (f: Fact): string | undefined => session?.place.sites.find((q) => q.side?.paradox === paradox && q.facts.includes(f.k) && q.side.says !== undefined)?.side?.says, quoted = facts.every((f) => own(f) !== undefined), name = facts[0] ? facts[0].s === WORLD ? `this world’s ${w.label(facts[0].p)}` : w.name(facts[0].s) : 'this';
    const way = (a: Act, label: string, means: string): Child[] => [ui.button(label, async () => { const was = plv.view(app.u).hash; before = session; try { await app.act(a.expects.length > 0 ? a : { ...a, means: '' }); } finally { before = null; } if (plv.view(app.u).hash === was) return; sheet.close(); sound.play('settle'); /* What it comes to has just been read on the sheet, and is seen where it stands. */ if (a.expects.length === 0 && app.u === u && !moment && moments.length === 0) ui.tell(a.how === 'stand' ? 'It is let stand, in your name.' : 'Settled, in your name.', { tone: 'good' }); }), h('p', { class: 'need' }, a.ready ? means : a.need ?? '')];
    // Each account has its own way of winning beside it, in the words of whoever gives it.
    const beside = (f: Fact): Act | undefined => { const i = p.facts.indexOf(f.k); return acts.find((a) => a.how === 'choose' && a.side === i); }, rest = acts.filter((a) => !facts.some((f) => beside(f) === a));
    // The engine puts the ways that keep every account in front when people have sworn to more than one. They are what is shown then, and the rest is a tap behind.
    const first = acts.findIndex((a) => a.how === 'choose'), lead = first > 0;
    // The account itself stands above its button. Of what the engine says of choosing it, only what follows from it is told there.
    const account = (f: Fact): string => { const x = own(f); return x ? shutQuote(x) : read(u, f); }, so = 'What the others said stays in the history, and can be taken up again.';
    // Whoever would lose the story they are in by it is told so before they choose.
    const ends = ((s: Session | null): string => { if (!s) return ''; const on = s.place.sites.find((q) => q.side?.paradox === paradox)?.id ?? facts[0]?.s ?? '', did = s.sim.state.did[s.who] ?? [], t = lostBySettling(on, s.who, s.place.id, s.world, did, nowhere(s.world, s.who, did)); return t ? losing(t) : ''; })(session);
    const sheet = ui.sheet(`Two accounts of ${name}`, [
      told ? h('p', { class: 'note' }, told) : null, ends ? h('p', { class: 'note' }, ends) : null,
      h('p', { class: 'says' }, quoted ? 'Both cannot be so, and both are sworn to.' : apart(u, p.id, p.says)),
      facts.length > 1 ? h('div', { class: 'pair' }, ...facts.map((f) => { const a = lead ? undefined : beside(f); return h('div', { class: 'side' }, h('p', { class: 'says' }, account(f)), h('p', { class: 'meta' }, 'Said by ', ...names(f.who), '.', w.years(f.t) ? ` ${cap(w.years(f.t))}.` : ''), a ? h('div', { class: 'acts' }, ...way(a, f.m === 'Counterfactual' ? 'It is not so' : 'It is so', /What the others said .*$/s.exec(a.means)?.[0] ?? so)) : null); })) : null,
      p.held ? h('p', { class: 'note' }, 'Somebody has let this stand: both are kept, against each other, on purpose.') : null,
      (lead ? acts.slice(0, first) : rest).length > 0 ? h('section', { class: 'part' }, lead ? null : h('h3', {}, 'Or neither one alone'), h('div', { class: 'acts' }, ...(lead ? acts.slice(0, first) : rest).flatMap((a) => way(a, a.label, a.means)))) : acts.length === 0 ? h('p', { class: 'note' }, 'There is nothing to be done about it from here.') : null,
      lead ? h('details', { class: 'part' }, h('summary', {}, 'Or choose one of them, or another account'), h('div', { class: 'acts' }, ...acts.slice(first).flatMap((a) => way(a, a.label, a.means)))) : null,
    ]);
  }

  /** A run somebody kept: whose, how long, and whether it comes out as they say when it is done again here. */
  function runCard(id: Hex): void {
    const c = plv.store.commits.get(id), r = c?.play; if (!c || !r) return;
    const mine = c.author === key, who = plv.who(c.author), out = h('div', { class: 'acts', 'aria-live': 'polite' }), u = session?.u ?? app.u;
    ui.sheet(mine ? 'A walk you kept' : `A walk ${who.name} kept`, [
      c.note ? h('p', { class: 'says' }, c.note) : null,
      h('p', { class: 'meta' }, 'By ', ...voice(c.author), `. ${r.ticks.toLocaleString('en')} ticks, ${many(Math.max(1, Math.round(r.ticks / TICKS)), 'second')}. `, h('span', { class: 'id' }, id.slice(0, 12))),
      out,
    ], { foot: [ui.button('Check it', async () => {
      const so = h('span', {}); out.replaceChildren(h('p', { class: 'note' }, 'Doing it again, from the same beginning, with the same inputs.', so));
      const v = await rechecked(plv, id, ({ ticks, of }) => { so.textContent = ` ${Math.floor((ticks * 100) / Math.max(1, of))} in a hundred.${of > r.ticks ? ' The walks before it are done again as well.' : ''}`; }, () => !out.isConnected); if (!v) return;
      const fine = v.result === 'same';
      out.replaceChildren(...replayed(ui, v, r, c.author).filter((x): x is Node => x instanceof Node),
        ...(fine && !mine && !v.unproved.some(astray) ? [ui.button('I replayed this too', () => { const l = plv.attest(u, id); ui.closeSheet(); app.land(l, `Said, under your name: ${who.name}'s walk comes out as they say.`); })] : []));
    }, { kind: 'main' })] });
  }

  // ── coming, staying and going ──
  let saw = '', visits = 0;
  /** What the place is read from: the history, and whom this reader counts. */
  const standing = (u: UniverseId): string => `${plv.view(u).hash} ${JSON.stringify(plv.lens)}`;
  let /** One goes through a stone and comes out on the same spot. */ besides = false, /** What is told only when the line about where one has come to has been read: it would lie over the picture that is about. */ untold: (() => void) | null = null;
  function keep(note?: string): UniverseId {
    hurry(); const s = session; if (!s) return app.u;
    // Of a run that others are in, one's own part is known when it has come to its end, and not before.
    if (s instanceof Walk) s.leave();
    const { through, year } = s.world, r: Landed = s.finish(note), on = s.onward(), now = performance.now();
    remember(r.u, on); push.sx = 0; push.sz = 0;
    session = plv.play(r.u, { place: on.place, as: on.as, clock: on.clock, cast: on.cast, year, ...(through === null ? {} : { through }) }); saw = standing(r.u);
    present(session, now, { plain: true });
    if (r.commit && !trial) {
      const { id } = r.commit, home = plv.written(r.u), surer = plv.attested(r.u, id), so = r.beside ? `What you did is kept beside ${plv.card(home).name}, which stands as you wrote it.` : r.forked ? 'What you did is kept. You go on in a copy of this world that is your own.' : `Kept in ${plv.card(r.u).name}.`;
      if (beyond?.landing || besides) untold = () => { ui.tell(`What you did is kept in ${plv.card(r.u).name}. ${left0 === r.u ? 'Turn back, and it is as you left it.' : ''}`.trim(), { tone: 'good', act: { label: 'See it', run: () => runCard(id) } }); };
      else ui.tell(surer === null ? so : `${so} ${surer}`, { tone: 'good', act: r.beside ? { label: 'Let this be how it begins', run: () => { app.land(plv.converge(home, r.u), `${plv.card(home).name} begins this way now, for you and for whoever you give it to.`); } } : { label: 'See it', run: () => runCard(id) } });
    }
    return r.u;
  }
  async function arrive(o: Arrival = {}): Promise<void> {
    // Whoever asked for it says what the place is as soon as this is over, and until then nothing else has the screen.
    coming++; try { await arriving(o); } finally { setTimeout(() => { coming--; }); }
  }
  async function arriving(o: Arrival): Promise<void> {
    if (o.tried) trial = { of: o.tried, had: new Map(onwards), luggage };
    const now = performance.now(), was = session, from = was && bodyOf(was); if (was && !catching && !o.fresh) remember(was.u, was.onward());
    if ((o.turning || o.beside) && was) left0 = was.u; glance = null;
    catching = null; wants.length = 0; push.sx = 0; push.sz = 0; push.held = false;
    let s: Session;
    if (o.along) { s = o.along; turnsAt = -1; } else if (o.turning && beyond?.landing && beyond.saw === standing(app.u) && !(beyond.from instanceof Walk)) s = beyond.s; else if (o.run) { const r = o.run; s = plv.play(r.u, { place: r.place, cast: r.cast, ...(r.part === undefined ? {} : { as: r.part }), clock: r.clock, year: r.year, ...(r.through === undefined ? {} : { through: r.through }) }); } else {
      // The very first place is laid out on its own, and whoever is in it comes after that.
      if (!was && !scene && o.through === undefined && o.year === undefined) { plv.place(app.u, app.place); await new Promise<void>((ok) => { setTimeout(ok); }); }
      s = begin(o);
    }
    // The first world of all takes a while to read. A tap made meanwhile is heard before its land is laid out.
    if (!was && !scene) await new Promise<void>((ok) => { setTimeout(ok); });
    session = s; saw = standing(s.u); arrived = now; owed = 0; light = null; percept = null; quest = null; spot = null; spoken = null; soonest = null; big = null; within = false;
    // Pictures of a place one has left are not to be had any more. What a story ended with is still to be read.
    // What was still to be shown of the universe one has crossed out of is not so in this one.
    if (o.beside) firming.clear();
    if (was?.place.id !== s.place.id || o.beside || o.fresh) { if (moment && (o.fresh || !moment.words?.alone || moment.view)) onward(); moments.splice(0, moments.length, ...moments.filter((x) => !o.fresh && x.words?.alone).map(({ view: _, plates: _1, ...x }) => x)); }
    // Whoever begins again is told the names of the stories again, and sees what they do as if for the first time.
    if (o.fresh) { titled.clear(); acted.clear(); }
    if (before?.place.id === s.place.id && !o.run) torn(before, s, risen(before, s));
    const b = bodyOf(s), gap = over?.offset, seen = over !== null && over.place.id === s.place.id, through = seen && !(scene && scene.uni === 0 && sameLand(scene.place, s.place)) ? over : null;
    if (through && gap && b) { eye.shift([-gap[0], -gap[1], -gap[2]]); through.offset = [0, 0, 0]; through.place = s.place; for (const x of through.bodies.values()) x.due = true; shut(true); renderer.setUniverse(1 - through.uni, 0, undefined, null); renderer.setUniverse(through.uni, 1, undefined, null); }
    present(s, now, { over: through, seen });
    const { facing, start } = s.place, begins = b !== undefined && Math.hypot(start[0] - b.x, start[2] - b.z) < 1500;
    if (b && !o.turning && (was?.place.id !== s.place.id || !from || Math.hypot(from.x - b.x, from.z - b.z) > 4000 || (begins && was.place.facing !== facing)) && !(seen && gap && gap.every((v) => v === 0))) {
      // One comes in looking toward whatever there is to do, unless that is the way one came.
      const first = percept ? askedFor(percept)?.on : undefined, thing = first === undefined ? undefined : s.sim.state.things[first] ?? (() => { const x = bodyOf(s, first); return x ? [x.x, x.y, x.z] as const : undefined; })();
      const q = thing ? { at: thing } : quest as ReturnType<typeof nowLine> | null, back = s.place.exits.find((e) => e.to === was?.place.id)?.at, to = q?.at && back && q.at[0] === back[0] && q.at[2] === back[2] ? undefined : q?.at, aim = to && Math.hypot(to[0] - b.x, to[2] - b.z) > 3000 ? Math.atan2(to[0] - b.x, b.z - to[2]) : null;
      // Where somebody has said which way a place is looked at from where one begins, it is looked at so, as long as what there is to do is in that picture, or is somewhere else altogether.
      const chosen = facing !== undefined && begins && (aim === null || Math.abs(off(aim, facing * TURN)) < 0.24 || s.place.exits.some((e) => e.at[0] === to?.[0] && e.at[2] === to[2])) ? facing * TURN : null;
      const dip = canvas.clientHeight > canvas.clientWidth ? 0.3 : 0.19;
      if (chosen !== null) eye.behind(chosen, dip); else {
        // Nothing that stands about is to be between the eye and whoever has just come in.
        const { fov, aspect } = shape(), near = (x: number, z: number): boolean => Math.hypot(m(x) - m(b.x), m(z) - m(b.z)) < 14;
        const things = [...s.place.sites.filter((w) => near(w.at[0], w.at[2]) && w.size[1] >= 900 && !w.side?.out && !bulky(w) && s.sim.state.things[w.id] !== undefined).map((w) => ({ at: [m(w.at[0]), m(w.at[1]), m(w.at[2])] as const, wide: m(Math.max(w.size[0], w.size[2])) / 2, tall: m(w.size[1]) })), ...s.sim.state.beings.filter((x) => x.id !== s.who && near(x.x, x.z)).map((x) => ({ at: [m(x.x), m(x.y), m(x.z)] as const, wide: 0.35, tall: 1.8 }))];
        eye.comeIn(aim === null ? b.turn * TURN : aim + 0.2, dip, { feet: [m(b.x), m(b.y), m(b.z)], up: 1.42, going: null, pace: 0, indoors: within, aside: 0, low: foot, fov, dt: 9, now: 0 }, land(s), to ? [m(to[0]), m(to[1]), m(to[2])] : null, things, aspect);
      }
    }
    const { wind, weather, tide } = s.place.dials; sound.place({ wind, sea: s.place.ground.sea > -100_000 && (tide > 0 || s.place.ground.base.some((y, i) => i % 7 === 0 && y < s.place.ground.sea - 600)), weather });
    const r = o.run;
    if (r && r.ticks > 0) await new Promise<void>((done) => { catching = { run: r, log: r.log, ticks: r.ticks, at: 0, i: 0, done }; if (document.hidden) hurry(); });
    // The ground is on the screen before anyone is told that this is the place.
    if (o.tried) ui.tell('You are only trying it. Nothing you do on this walk is kept.', { act: { label: 'Keep it after all', run: () => { if (trial?.of === o.tried && o.tried) { trial = null; plv.keepTried(o.tried); } } } });
    await new Promise<void>((done) => { const n = ++visits; let left = 2; const wait = (): void => { if (--left <= 0 || n !== visits) done(); else requestAnimationFrame(wait); }; requestAnimationFrame(wait); setTimeout(done, 1200); });
  }

  const pane: WalkPane = {
    el, get session() { return session; }, get along() { return along(); },
    pulse() { if (!along() || catching) return; beaten = performance.now(); if (!asleep) steer(beaten); run(1); },
    show() { asleep = false; drawnCloud = null; due = true; for (let i = 0; i < 16; i++) { renderer.setUniverse(i, i === (scene?.uni ?? 0) ? 1 : 0, undefined, null); renderer.setWeather(null, i); } if (door) { shut(); } last = performance.now(); light = null; },
    hide() { asleep = true; turn.shut(); onward(); moments.length = 0; ui.here(null); letGo(); holding = false; push.x = 0; push.z = 0; spoken = null; renderer.setMark(null); },
    refresh() {
      const s = session; if (!s || catching || crossing || along() || s.changed || standing(app.u) === saw || app.u !== s.u) return;
      // Somebody else has added to this universe, or you listen to somebody else now: the same spot, as it now is.
      const b = bodyOf(s); void arrive({ as: s.who, ...(b ? { at: [b.x, b.y, b.z] as const } : {}), ...(s.world.through === null ? {} : { through: s.world.through }) }).catch(ui.wrong);
    },
    onEvents(fn) { ears.add(fn); return () => { ears.delete(fn); }; },
    get trying() { return trial !== null; }, drop: putBack, anew,
    run() { const s = session; if (trial) return null; return catching ? catching.run : s?.changed ? record(s.sim, s.u, s.heads, s instanceof Walk ? s.who : undefined) : null; },
    left() { const s = session, all = [...(trial?.had ?? onwards).values()]; return s && !trial && !along() && !catching ? [...all.filter((x) => slot(x.u, x.place) !== slot(s.u, s.place.id)), { ...s.onward(), u: s.u, at: lived }] : all; },
    recall(xs) {
      // Who walked there under another key walks on under this one, from the same spot. What they carried and did was another's.
      const mine0 = (x: Left): Left => (x.as?.startsWith(WALKER) && x.as !== me ? { ...x, as: me, cast: x.cast.filter((c) => c.who !== me).map(({ by: _, ...c }) => (c.who === x.as ? { ...c, who: me } : c)) } : x);
      for (const x of xs.map(mine0).sort((a, b) => a.at - b.at)) {
        const k = slot(x.u, x.place); if ((onwards.get(k)?.at ?? -1) >= x.at) continue; onwards.set(k, x);
        // What is carried is carried by one, and whoever is already on their way has it.
        const mine = x.cast.find((c) => c.who === me); if (mine && !session) luggage = mine;
      }
    },
    now() { const s = session; return s ? { place: s.place, states: statesOf(s), hour: Math.round(hourOf(s, 1)) } : null; },
    made(id) { fresh1 = { id, until: performance.now() + 60_000 }; },
    onPoint(fn) { points.add(fn); return () => { points.delete(fn); }; },
    offerAlso(fn) { rows.add(fn); return () => { rows.delete(fn); }; },
    lend(g) { letGo(); turn.shut(); grip = g; for (const b of scene?.bodies.values() ?? []) b.due = true; },
    stance() { const s = session, b = s && bodyOf(s); return b ? { at: [b.x, b.y, b.z], yaw: eye.yaw } : null; },
    under: (x, y) => groundUnder(x, y),
    settled() {
      const s = session, b = s && bodyOf(s); if (!s || !b) return null;
      footAt = -1e9; const wide = canvas.clientWidth, high = canvas.clientHeight, low = footing(performance.now(), high), { fov, aspect } = shape(), th = Math.tan(fov / 2), solid1 = land(s);
      const c = eye.settled({ feet: [m(b.x), m(b.y), m(b.z)], up: 1.42, going: null, pace: 0, indoors: within, aside: th * aspect * beside, low, fov, dt: 9, now: 0 }, solid1);
      const d = [c.at[0] - c.eye[0], c.at[1] - c.eye[1], c.at[2] - c.eye[2]] as const, l = Math.hypot(...d), F: Vec3 = [d[0] / l, d[1] / l, d[2] / l], flat = Math.hypot(F[0], F[2]) || 1, R: Vec3 = [-F[2] / flat, 0, F[0] / flat], U: Vec3 = [-R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1]];
      return (p, body = false) => {
        const v = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]] as const, on = (a: Vec3): number => v[0] * a[0] + v[1] * a[1] + v[2] * a[2], z = on(F); if (z < 0.5) return null;
        const x = (1 + on(R) / (z * th * aspect)) * (wide / 2), y = (1 - on(U) / (z * th)) * (high / 2);
        return x > room.left && x < room.right && y > (body ? 24 : room.top) && y < room.bottom && upBetween(solid1, c.eye, p, p[1]) <= 0.15 ? [x, y] : null;
      };
    },
    room: () => room,
    cardAlso(fn) { more.add(fn); return () => { more.delete(fn); }; },
    say(who, text) { calls.push([who, text]); if (calls.length > 6) calls.shift(); },
    arrive, keep, inspect, dispute, openRift,
    frame(now) {
      const s = session; if (!s || !scene) return;
      const gap = now - last, dt = clamp(gap / 1000, 0, (MOST * TICK) / 1000); last = now;
      if (catching) { const until = performance.now() + 12; while (catching && performance.now() < until) run(1); }
      // What a sheet covers waits for whoever is reading it, and nobody is anywhere while they are between two places.
      else if (along()) owed = clamp(now - beaten, 0, TICK * 0.999);
      // Nor while the world turns: it stops for that when whoever walks has come to a stand.
      else if (!opening && !(turn.to && bodyOf(s)?.act !== 'walk') && !(phone() && sheeted()) && !(moment?.held && view) && !paused()) { steer(now); owed = Math.min(owed + dt * 1000, MOST * TICK); while (owed >= TICK) { owed -= TICK; const was = session; run(1); if (session !== was) { owed = 0; break; } } }
      if (hasty && session === s) { const until = performance.now() + 10; while (hasty && session === s && performance.now() < until) { if (push.x !== 0 || push.z !== 0 || moment || percept?.next?.how !== 'wait') { hasty = false; break; } run(1); } }
      if (turn.halfway) steer(now); if (scene.painting.bodies.has('ground')) turn.frame(now, dt); idle(s, now);
      if (session) { /* What the hand is waiting for has a good part of a frame, however long those are here, and so has the ground, before which there is nothing to see. */ work(now, beyond?.todo.length ? clamp(gap * 0.4, 22, 400) : scene.rest ? (scene.painting.bodies.has('ground') ? 9 : clamp(gap * 0.75, 30, 240)) : next ? clamp(gap * 0.35, 8, 120) : 5); suit(session, now); tend(session, now); if (worn.size > 0 && now - wornAt > 4000 && !scene.rest && !next && scene.uni === 0) { wornAt = now; if (wear(scene.place, worn, scene.painting)) { scene.under?.again(worn.keys()); due = true; } worn.clear(); } }
      resting(now); showStick(); draw(now, catching ? 1 : owed / TICK, dt); if (session) controls(session, now);
    },
    step(n) { live(); steer(performance.now()); run(n); owed = 0; if (session) sense(session); },
    hash: () => live().sim.hash(),
    info() {
      const s = session, b = s && bodyOf(s), sc = scene; if (!s || !b) return {};
      return {
        place: s.place.id, who: s.who, tick: s.sim.state.tick, clock: s.sim.clock, at: [b.x, b.y, b.z], act: b.act, now: quest?.text ?? '', offers: percept?.offers.map((o) => ({ deed: o.deed, on: o.on, name: o.name, ready: o.ready })) ?? [], big: big ? `${big.deed} ${big.on ?? ''}` : null,
        firstSplats: Math.round(first), arrived: Math.round(arrived), painted: sc ? !sc.rest && !next : false, density: sc?.density ?? 0, bodies: sc?.bodies.size ?? 0, splats: stats?.splats ?? 0, drawn: stats?.drawn ?? 0, frame: Math.round((stats?.ms ?? 0) * 10) / 10, sort: Math.round((stats?.sortMs ?? 0) * 10) / 10, door: door ? { to: door.to, place: door.place, ready: !door.scene.rest } : null,
        others: ghosts.map((g) => { const x = sc?.bodies.get('+run:' + g.commit.id); return { name: g.name, commit: g.commit.id, at: x ? [x.x, x.y, x.z] : null }; }), log: s.sim.log.length, changed: s.changed, eye: cam ? { eye: cam.eye.map((v) => Math.round(v * 100) / 100), yaw: Math.round(eye.yaw * 100) / 100, back: Math.round(eye.near * 100) / 100 } : null, catching: catching !== null, walkers: s instanceof Walk ? s.walkers.map(({ name, who, you, here, why, behind }) => ({ name, who, you, here, why, behind })) : null, held: grip ? (({ id, form, at, turn }) => ({ id, form, at, turn }))(grip.what()) : null, turn: { to: turn.to?.name ?? null, share: Math.round(turn.share * 1000) / 1000, ready: beyond?.ready ?? false, line: turn.line, patches: beyond?.patches.size ?? 0, kin: turn.kin().here.map((x) => x.name) },
      };
    },
  };
  return pane;
}
