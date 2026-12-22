/** Walk: the place itself, and everything that can be done in it. */
import type { Cloud, Vec3 } from '../splat/cloud.js';
import { seaPose, skyPose, weatherPose } from '../splat/grown.js';
import type { Underfoot } from '../splat/grown.js';
import { addBody, handOf, keyOf, lampsOf, lightOf, mouthOf, overOf, paintPlace, pose, removeBody, repaint, scansOf, underfoot, wear } from '../splat/paint.js';
import type { Painting } from '../splat/paint.js';
import { condense, nightEyes, underwater } from '../splat/renderer.js';
import type { Camera, Light, ObjectState } from '../splat/renderer.js';
import { Refusal } from '../src/bytes.js';
import type { Why } from '../src/codex.js';
import { isTriple, isWay, parseDeed, readDeeds } from '../src/deeds.js';
import type { Landed, Session } from '../src/engine.js';
import { WADE, cellAt, middle, nearest, open, outline, seaAt, weightOf } from '../src/ground.js';
import { nowLine, threads } from '../src/quests.js';
import { stage } from '../src/replay.js';
import { beingOf, visitorId } from '../src/sim.js';
import { Walk } from '../src/together.js';
import type { Act, Being, CastMember, Commit, Cond, Deed, Effect, Fact, Hex, Id, Intent, Offer, Percept, Place, Pubkey, Sim, SimBeing, SimEvent, Site, UniverseId, V3, Val } from '../src/types.js';
import { FORM, TICKS, isRef, scanOf } from '../src/vocab.js';
import type { App, Arrival, Pane, Quality } from './app.js';
import { bringing } from './loom.js';
import { doneWith } from './rules.js';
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
export interface WalkPane extends Pane {
  /** Lends the place to a hand, or takes it back. */
  lend(g: Grip | null): void;
  /** Where whoever is driven stands, mm, and which way the eye looks, radians. */
  stance(): { readonly at: V3; readonly yaw: number } | null;
  /** More for a thing's card, asked for each time one opens. */
  cardAlso(fn: (id: Id) => Child | null): () => void;
  /** Whoever builds listens here. Until somebody does, a long press, B and a dropped file do nothing, and nothing says that they might. */
  onPoint(fn: (p: Pointed) => void): () => void;
  /** Another row under "What can be done here", asked for each time that sheet opens. */
  offerAlso(fn: () => Child | null): () => void;
  /** The place as it stands this moment, for whoever takes a copy of it. */
  now(): { readonly place: Place; readonly states: Readonly<Record<Id, string>>; readonly hour: number } | null;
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
const ROUND = Math.PI * 2, TURN = ROUND / 1024;
/** Beats a second of two accounts of one body, slower than breath so that it never flickers. */
const BEAT = 0.3;
/** How long a body takes to come out of mist, and how long one takes to go. */
const COMING = 1500, GOING = 900;
/** A finger that moved less than this, for less than this long, has tapped. */
const NUDGE = 11, BRIEF = 480;
/** Where the thumb rests before the stick is pushed at all, and where it is pushed all the way, CSS px. */
const REST = 9, FULL = 44;
/** Headings the stick can ask for. Few enough that a steady thumb writes one line in the run's log and not a hundred. */
const HEADINGS = 32;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** How much of the way to go in this many seconds, to have gone two thirds of it in `s`. */
const toward = (dt: number, s: number): number => 1 - Math.exp(-dt / s);
const smooth = (k: number): number => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
/** The short way round from one bearing to another. */
const off = (to: number, from: number): number => { const d = (to - from) % ROUND; return d > Math.PI ? d - ROUND : d < -Math.PI ? d + ROUND : d; };
const m = (v: number): number => v / 1000;
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);
const idOf = (v: Val | undefined): Id | null => (isRef(v) ? v.ref : typeof v === 'string' ? v : null);
/** Big enough to walk round, and to stop the eye. */
const bulky = (w: Site): boolean => Math.max(w.size[0], w.size[2]) > 3200;
const isSite = (w: Site | Being): w is Site => 'stuff' in w;
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
/** Whether two places lie on the same ground, so that what is painted of one will do for the other but for the bodies that differ. */
function sameLand(a: Place, b: Place): boolean {
  const g = a.ground, k = b.ground;
  return a === b || (a.id === b.id && a.seed === b.seed && g.n === k.n && g.cell === k.cell && g.sea === k.sea && a.dials.tide === b.dials.tide && a.dials.weather === b.dials.weather && JSON.stringify(a.look) === JSON.stringify(b.look) && JSON.stringify(a.paths) === JSON.stringify(b.paths) && same(g.base, k.base));
}
/** Everything about a body that its paint depends on. */
const paintOf = (w: Site | Being): string => (isSite(w) ? JSON.stringify([w.form, w.stuff, w.size, w.turn, w.m, w.name, w.params]) : JSON.stringify([w.form, w.name, w.look]));

// ── the eye ─────────────────────────────────────────────────────────────────────────────

/** What the eye may not go into: how high the ground is, and how high whatever is built there. */
interface Solid { floor(x: number, z: number, from: number): number; wall(x: number, z: number): number; readonly sea: number }

/**
 * The eye that follows. It never goes into the ground or through a wall: what is in its way draws it in at once, and it goes back out slowly. It does not bob,
 * roll or hurry. It comes round behind whoever walks, but only when it has been left alone a while.
 */
class Eye {
  /** Radians: the way it looks, 0 north, and how far down. */
  yaw = 0; pitch = 0.22;
  /** Where the feet of whoever is followed are to stand on the picture: 0 its middle, 1 its foot. */
  private low = 0.55;
  /** Metres back, as chosen by hand. */
  far = 5.4;
  /** When it was last turned by hand. */
  touched = -1e9;
  private pivot: Vec3 | null = null; private arm = 5.4; private lift = 0; private aside = 0;
  /** Metres between the eye and the one it follows, now. */
  get near(): number { return this.arm; }
  look(dx: number, dy: number, now: number): void { this.yaw = (this.yaw + dx) % ROUND; this.pitch = clamp(this.pitch + dy, -0.45, 1.25); this.touched = now; }
  zoom(k: number): void { this.far = clamp(this.far * k, 2.2, 15); }
  /** Stands behind somebody who faces this way, at once. */
  behind(turn: number, pitch = 0.22): void { this.yaw = turn; this.pitch = pitch; this.pivot = null; this.lift = 0; }
  /** Comes round slowly to face something, unless a hand has turned it since. */
  toFace(yaw: number, dt: number): void { this.yaw += clamp(off(yaw, this.yaw) * 1.7, -0.75, 0.75) * dt; }
  /** Everything was moved by this much: the picture is to stay as it was. */
  shift(by: Vec3): void { if (this.pivot) this.pivot = [this.pivot[0] + by[0], this.pivot[1] + by[1], this.pivot[2] + by[2]]; }
  follow(o: { readonly feet: Vec3; readonly up: number; /** Which way they are going. */ readonly going: number | null; readonly pace: number; readonly indoors: boolean; readonly aside: number; /** Where the feet are to be: 0 the middle of the picture, 1 its foot. */ readonly low: number; readonly fov: number; readonly dt: number; readonly now: number }, land: Solid): Camera {
    const { dt, feet } = o, to: Vec3 = [feet[0], feet[1] + o.up, feet[2]], was = this.pivot;
    const p: Vec3 = was && Math.hypot(was[0] - to[0], was[2] - to[2]) < 9 ? [mix(was[0], to[0], toward(dt, 0.09)), mix(was[1], to[1], toward(dt, 0.2)), mix(was[2], to[2], toward(dt, 0.09))] : to;
    this.pivot = p;
    if (o.going !== null && o.now - this.touched > 1300) {
      const d = off(o.going, this.yaw), pull = clamp((o.now - this.touched - 1300) / 900, 0, 1);
      // Whoever walks straight at the eye is not swung round after: nothing is worse to look at.
      this.yaw += clamp(Math.sin(clamp(d, -Math.PI, Math.PI)) * 1.15, -0.95, 0.95) * clamp(o.pace / 3, 0, 1) * pull * dt;
      this.pitch = mix(this.pitch, clamp(this.pitch, 0.1, 0.4), toward(dt, 1.6) * pull);
    }
    const want = o.indoors ? Math.min(this.far, 2.7) : this.far, cy = Math.cos(this.pitch), back: Vec3 = [-Math.sin(this.yaw) * cy, Math.sin(this.pitch), Math.cos(this.yaw) * cy], side: Vec3 = [Math.cos(this.yaw), 0, Math.sin(this.yaw)];
    // Three lines from the shoulders back to where the eye would be. The first thing one of them meets is as far as it may go.
    let clear = want;
    for (const s of [0, 0.34, -0.34]) {
      let out = false;
      for (let k = 0.25; k <= clear + 0.3; k += 0.2) {
        const x = p[0] + back[0] * k + side[0] * s, y = p[1] + this.lift * (k / want) + back[1] * k, z = p[2] + back[2] * k + side[2] * s;
        if (land.wall(x, z) > y - 0.15) { if (out || s === 0) { clear = Math.max(0.5, k - 0.4); break; } } else out = true;
      }
    }
    this.arm = clear < this.arm ? mix(this.arm, clear, toward(dt, 0.045)) : Math.min(clear, this.arm + Math.max(0.6, (clear - this.arm) * 2) * dt);
    // Over a rise it goes up rather than in.
    let need = 0;
    for (let k = 0.6; k <= this.arm + 0.01; k += Math.min(0.5, this.arm / 6)) {
      const y = p[1] - 0.95 * (1 - k / this.arm) + back[1] * k, floor = Math.max(land.floor(p[0] + back[0] * k, p[2] + back[2] * k, feet[1]), land.sea) + 0.3 + 0.2 * (k / this.arm);
      need = Math.max(need, ((floor - y) / k) * this.arm);
    }
    need = clamp(need, 0, this.arm * 1.6);
    this.lift = mix(this.lift, need, toward(dt, need > this.lift ? 0.09 : 0.5));
    const eye: [number, number, number] = [p[0] + back[0] * this.arm, p[1] + back[1] * this.arm + this.lift, p[2] + back[2] * this.arm];
    eye[1] = Math.max(eye[1], Math.max(land.floor(eye[0], eye[2], feet[1]), land.sea) + 0.28);
    // A sheet at the side covers part of the picture, and whoever walks stays in the middle of the rest.
    this.aside = mix(this.aside, o.aside, toward(dt, 0.25));
    const s = this.aside * this.arm;
    // It looks past whoever walks, not at them: just so far up that their feet come to the foot of the picture, and what is ahead of them has the rest.
    this.low = mix(this.low, o.low, toward(dt, 0.3));
    const feetAt = Math.atan2(o.up + Math.sin(this.pitch) * want, cy * want) - Math.atan(this.low * Math.tan(o.fov / 2)), rise = this.lift / Math.max(1, this.arm);
    const down = clamp(feetAt, this.pitch - 0.5, this.pitch + 0.25) + Math.atan(rise * 0.65), cd = Math.cos(down), from: Vec3 = [eye[0] + side[0] * s, eye[1], eye[2] + side[2] * s];
    return { eye: from, at: [from[0] - (back[0] / cy) * cd * 6, from[1] - Math.sin(down) * 6, from[2] - (back[2] / cy) * cd * 6], fov: o.fov };
  }
}

// ── what is drawn ───────────────────────────────────────────────────────────────────────

/** One body on the screen, and how much of it has come. */
interface Shown {
  readonly key: string; w: Site | Being; paint: string;
  /** When it began to come, and when it began to go: ms, or 0. */
  born: number; going: number;
  /** How settled it looks now, and how settled it is: 0..1000. */
  drawn: number; goal: number;
  /** Metres and radians. */
  x: number; y: number; z: number; turn: number;
  state: string;
  /** In somebody's hand. */
  held: Id | null;
  /** Something about it moves of itself, so it is drawn afresh each frame. */
  readonly lively: boolean;
  /** Drawn thin because it stands between the eye and whoever is walking. */
  thin: number;
  /** It must be drawn once more. */
  due: boolean;
}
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
  const onwards = new Map<string, Onward>(); let luggage: CastMember | null = null;
  /** A run that was not kept, on its way back to where it was left. */
  let catching: { readonly log: PlayLog; readonly ticks: number; at: number; i: number; readonly done: () => void } | null = null;
  type PlayLog = NonNullable<Commit['play']>['log'];

  /** The run, while somebody else is in it: it goes at one pace for all of them, and is not this page's to stop, to hurry or to replace. */
  const along = (): Walk | null => (session instanceof Walk && !session.over && !session.alone ? session : null);
  /** When it last ticked, and the turns it had come to: what was asked last waits to be taken up while those do not move. */
  let beaten = 0, turnsAt = -1;
  const live = (): Session => { if (!session) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.'); return session; };
  const bodyOf = (s: Session, id: Id = s.who): SimBeing | undefined => s.sim.state.beings.find((b) => b.id === id);
  const words = (): ReturnType<typeof plv.words> => plv.words(live().u);
  const nameOf = (id: Id): string => { const s = live(), w = s.place.beings.find((b) => b.id === id) ?? s.place.sites.find((x) => x.id === id); return id === me ? 'you' : w?.name || s.place.exits.find((e) => e.to === id)?.name || (s instanceof Walk && s.walkers.find((x) => x.who === id)?.name) || s.sim.cast.find((c) => c.who === id)?.name || words().name(id); };
  const slot = (u: UniverseId, place: Id): string => `${u}|${place}`;
  const remember = (u: UniverseId, on: Onward): void => { onwards.set(slot(u, on.place), on); const mine = on.cast.find((c) => c.who === me); if (mine) luggage = mine; };

  /** A session for where the app now points, with everyone where they were left, and the visitor with what they had. */
  function begin(o: Arrival): Session {
    const { u, place } = app, had = o.fresh ? undefined : onwards.get(slot(u, place)), was = session, as = o.as ?? had?.as ?? me;
    const look = { place, as, ...(o.through === undefined ? {} : { through: o.through }), ...(o.year === undefined ? {} : { year: o.year }) };
    // The clock of a universe goes on, whichever of its places one is in.
    const clock = o.fresh ? 0 : Math.max(had?.clock ?? 0, was && (was.u === u || was.place.id === place) ? was.sim.state.tick : 0);
    // Somebody who was put elsewhere since, or taken out, is not brought back to where the last run left them.
    const then = was && was.place.id === place && !o.fresh ? was : null, now = then ? plv.world(u) : null, put = (id: Id): boolean => then !== null && now !== null && (now.get(id, 'kind') !== then.world.get(id, 'kind') || JSON.stringify(now.get(id, 'at')) !== JSON.stringify(then.world.get(id, 'at')));
    const mine = as === me && !o.fresh ? luggage : null, name = plv.who(key).name;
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
  const want = (i: Intent): void => { if (i.do !== 'look') { push.held = push.x !== 0 || push.z !== 0; push.sx = 0; push.sz = 0; } wants.push(i); if (wants.length > 4) wants.shift(); };
  const feed = (s: Session): void => {
    if (s instanceof Walk) { if (s.over || s.turns === turnsAt) return; turnsAt = s.turns; }
    const i = wants.shift();
    if (i) { s.act(i); return; }
    if (push.held || (push.x === push.sx && push.z === push.sz)) return;
    push.sx = push.x; push.sz = push.z; s.act(push.x === 0 && push.z === 0 ? { do: 'stop' } : { do: 'walk', x: push.x, z: push.z });
  };

  /** One tick, and what came of it. */
  const once = (s: Session): readonly SimEvent[] => {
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
    late = slow ? s.sim.late(s.who) : null;
    if (mine) tread(s, mine);
  }
  let late: ReturnType<Sim['late']> = null;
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
  const settled = (w: Site | Being, names: number): number => {
    const need = isSite(w) ? live().place.dials.firm : 0;
    if (!isSite(w) || need === 0 || w.params['mark-of'] !== undefined || names === w.names.length) return w.focus;
    return names === 0 ? 120 : names < need ? 300 : Math.max(600, w.focus);
  };
  /** The state a thing is in, as it is painted. A stone that has a moment in it is lit. */
  const stateOf = (s: Session, w: Site | Being, facts?: Readonly<Record<string, readonly Val[]>>): string => {
    const v = (facts ?? s.sim.state.facts[w.id])?.['state']?.[0] ?? (isSite(w) ? w.params : w.look)['state'];
    if (isSite(w) && w.form === 'waystone') return s.world.get(w.id, 'leads-to') !== undefined ? 'held' : typeof v === 'string' ? v : '';
    return typeof v === 'string' ? v : '';
  };
  const statesOf = (s: Session): Record<Id, string> => Object.fromEntries([...s.place.sites, ...s.place.beings].map((w) => [w.id, stateOf(s, w)] as const).filter(([, v]) => v !== ''));

  const shownOf = (key: string, w: Site | Being, state: string, focus: number, born: number): Shown => ({
    key, w, paint: paintOf(w), born, going: 0, drawn: focus, goal: focus, x: m(w.at[0]), y: m(w.at[1]), z: m(w.at[2]), turn: w.turn * TURN, state, held: null,
    lively: !isSite(w) || LIVELY.has(w.form) || FORM.get(w.form)?.group === 'body' || (w.side !== undefined && w.side.of > 1), thin: 0, due: true,
  });
  /** Whether anything on the screen may be waiting for a scan; what has been painted from one and still shows none of it; and the lines on an open card that tell how it goes. */
  let scansDue = false; const tried = new Set<string>(), telling = new Set<{ readonly at: HTMLElement; tell(): void }>();
  /** Lays out a place to be painted, the ground at once and the rest as there is time. */
  function lay(place: Place, density: number, o: { readonly into?: Painting; readonly uni?: number; readonly offset?: Vec3; readonly reach?: number; readonly plain?: boolean; readonly states?: Readonly<Record<Id, string>> } = {}): Scene {
    const uni = o.uni ?? 0, rest = paintPlace(place, { density, uni, ...(o.states ? { states: o.states } : {}), ...(o.into ? { into: o.into } : {}) }), first = rest.next();
    due = true; scansDue = true;
    return { place, from: place, painting: first.value, uni, end: uni ? '@' + uni : '', density, bodies: new Map(), rest: first.done ? null : rest, under: null, offset: o.offset ?? [0, 0, 0], reach: o.reach ?? Infinity, plain: o.plain ?? false };
  }
  /** Paints one more thing. False when there is no more. */
  function paintNext(sc: Scene, now: number): boolean {
    if (!sc.rest) return false;
    const r = sc.rest.next(), s = session, start = sc.from.start; due = true;
    if (r.done) sc.rest = null;
    const by = new Map([...sc.from.sites, ...sc.from.beings].map((w) => [keyOf(w) + sc.end, w] as const));
    for (const b of sc.painting.bodies.values()) {
      if (b.uni !== sc.uni || (b.kind !== 'site' && b.kind !== 'being') || sc.bodies.has(b.key)) continue;
      const w = by.get(b.key); if (!w) continue;
      const state = s && sc.uni === 0 ? stateOf(s, w) : '';
      sc.bodies.set(b.key, shownOf(b.key, w, state, w.focus, sc.plain ? 0 : now));
      // The opening in a stone is a hand wide. Painted coarsely it would close, and there would be nothing to look through.
      if (sc.uni === 0 && sc.density < 1 && isSite(w) && mouthOf(w.form, [1, 1, 1])) addBody(sc.painting, sc.from, w, { key: b.key, density: 1, uni: sc.uni, state });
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
      had.w = w; if (isSite(w)) { had.x = m(w.at[0]); had.y = m(w.at[1]); had.z = m(w.at[2]); had.turn = w.turn * TURN; had.held = null; } had.goal = w.focus; had.due = true;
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
  const shownFor = (id: Id, sc: Scene | null = scene): Shown | undefined => sc?.bodies.get(id + sc.end) ?? sc?.bodies.get('+' + id) ?? (sc ? [...sc.bodies.values()].find((b) => b.w.id === id && isSite(b.w) && !b.w.side?.out && !b.key.startsWith('+run')) : undefined);

  /** Puts a session on the screen. What is on the same ground stays, and only what is different changes. */
  function present(s: Session, now: number, o: { readonly plain?: boolean; readonly over?: Scene | null; readonly seen?: boolean } = {}): void {
    next = null; ghosts.length = 0; ghostly = null; falls.clear(); worn.clear(); cell = -1; shut();
    tracks.clear(); snap(s, true);
    if (scene && scene.uni === 0 && sameLand(scene.place, s.place)) {
      for (const b of scene.bodies.values()) if (b.key.startsWith('+') && b.key !== '+' + s.who && b.key !== '+late' && !b.going) b.going = now;
      // What was seen through the door has come already: only the rest of what is new takes its time.
      if (scene.rest) scene.place = s.place; else { const { plain } = scene; scene.plain = plain || o.seen === true; reconcile(scene, now); scene.plain = plain; }
    } else if (o.over || (scene && scene.uni !== 0 && sameLand(scene.place, s.place))) {
      // The far side is on the screen already, thinly painted. It stays until the same place has been painted in full.
      if (o.over) scene = o.over; if (scene) scene.place = s.place; next = lay(s.place, FINE[app.quality], { plain: true, states: statesOf(s) });
    } else scene = lay(s.place, FINE[app.quality], { states: statesOf(s), plain: o.plain ?? false });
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
    if (sc.density === want || sc.rest || next || door || opening || sc.uni !== 0) { suited = now; return; }
    if (now - suited > (want < sc.density ? 500 : 2500)) { suited = now; next = lay(s.place, want, { plain: true, states: statesOf(s) }); }
  }
  /** The other painting takes the place of the one on the screen, in one frame. */
  function swap(now: number): void {
    const s = session, n = next; if (!s || !n) return;
    const was = scene; next = null; shut(); scene = n; n.plain = true; reconcile(n, now); n.plain = false; body(s, n, now);
    for (const b of n.bodies.values()) { b.born = 0; const old = was ? [...was.bodies.values()].find((x) => x.w.id === b.w.id && (!isSite(x.w) || !isSite(b.w) || x.w.side?.i === b.w.side?.i)) : undefined; if (old) b.drawn = old.drawn; }
    ghosts.length = 0; ghostly = null; lampsDue = true; due = true; look(s);
  }

  // ── what is seen of it ──
  let within = false, bare = false, spot: { readonly at: Vec3; readonly until: Id | null } | null = null, soonest: { name: string; on: Id; from: number } | null = null, quest: ReturnType<typeof nowLine> | null = null, asked = false, step: { readonly done: readonly Cond[] } | null = null;
  /** Every entry spoken of in a condition. */
  const refsIn = (v: unknown): readonly Id[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(refsIn) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(refsIn) : []);
  /** The place an entry is in, going by what it is within. */
  const placeOf = (w: Session['world'], id: Id): Id | null => { let at: Id | null = id; for (let k = 0; at !== null && k < 12; k++) { if (w.text(at, 'kind') === 'place') return at; at = idOf(w.get(at, 'within')) ?? idOf(w.get(at, 'lives')); } return null; };
  /**
   * Where the present step is done. A story may go on in another place, and then its spot is a spot over there: from here, the way to it is what is
   * pointed at, or nothing when there is no way.
   */
  function whither(s: Session, q: ReturnType<typeof nowLine>): ReturnType<typeof nowLine> {
    const now = percept?.quests.find((x) => !x.done), t = now?.from === 'thread' ? threads(s.world).find((x) => x.id === now.id) : undefined; if (!now || !t) return q;
    const next = now.steps.findIndex((x) => !x.done), over = (i: number): Id | null => { const step = t.steps[i]; if (!step) return null; const at = [...refsIn(step.done), ...refsIn(step.at)].flatMap((id) => (bodyOf(s, id) || s.sim.state.things[id] ? [s.place.id] : placeOf(s.world, id) ?? [])); return at.includes(s.place.id) ? s.place.id : at[0] ?? null; };
    // A step that names nothing with a place is done where the one before it was.
    let to: Id | null = null; for (let i = next; i >= 0 && to === null; i--) to = over(i); if (to === null || to === s.place.id) return q;
    const from = new Map<Id, Id>([[to, to]]), line = [to]; let turn: Id | undefined;
    for (let at = line.shift(); at !== undefined && turn === undefined; at = line.shift()) for (const p of s.world.kind('place')) if (!from.has(p) && s.world.all(p, 'leads').some((v) => refsIn(v).includes(at as Id))) { from.set(p, at); line.push(p); if (p === s.place.id) turn = at; }
    const way = s.place.exits.find((e) => e.to === turn); return { text: q.text, ...(way ? { at: way.at } : {}) };
  }
  /** What can be known from where the visitor stands: taken in a few times a second, and after anything happens. */
  function sense(s: Session): void {
    percept = s.perceive(); look(s);
    const b = bodyOf(s); if (!b) return;
    within = s.place.sites.some((w) => { if (w.side?.out) return false; const o = outline(w), d = Math.hypot(b.x - o.x, b.z - o.z); if (o.hollow > 0) return d < o.hollow && w.size[1] > 2600 && w.form !== 'stones'; if (w.params['roof'] !== true) return false; const a = -o.turn * TURN, x = (b.x - o.x) * Math.cos(a) - (b.z - o.z) * Math.sin(a), z = (b.x - o.x) * Math.sin(a) + (b.z - o.z) * Math.cos(a); return Math.abs(x) < o.hw && Math.abs(z) < o.hd; });
    if (spot && (b.act !== 'walk' || b.push !== null)) spot = null;
    // Where nothing stands and nothing is asked, what there is to do is to begin.
    bare = percept.quests.every((x) => x.done) && s.place.sites.length === 0 && s.place.beings.length === 0;
    const q = bare && points.size > 0 ? { text: 'Nothing stands here yet. Put something down.' } : whither(s, nowLine(percept.quests)); if (q.text !== quest?.text) { asked = false; onway = false; lately.clear(); } quest = q;
    const on = percept.quests.find((x) => !x.done), t = on?.from === 'thread' ? threads(s.world).find((x) => x.id === on.id) : undefined, i = on?.steps.findIndex((x) => !x.done) ?? -1; step = { done: t?.steps[i]?.done ?? [] };
    // "Do this, then come back to the stone": when what the step points at has been done with, and something it waits for is done elsewhere and is not done yet, it is that other spot which is pointed at.
    const mine = s.sim.state.did[s.who] ?? [], used = [...lately.keys()].some((k) => k.endsWith(` ${q.on ?? '?'}`)), last = step.done.flatMap((c) => (isTriple(c) && c[1] === 'did' && typeof c[2] === 'string' && !mine.includes(c[2]) ? [parseDeed(c[2]).arg ?? c[2].slice(c[2].indexOf(':') + 1)] : [])).find((id) => id !== q.on && placeAt(s, id) !== null), to = last === undefined || !used ? null : placeAt(s, last);
    if (to && last !== undefined && q.at && Math.hypot(to[0] - q.at[0], to[1] - q.at[2]) > ASTRAY) quest = { text: q.text, at: [to[0], s.place.ground.y[cellAt(s.place.ground, to[0], to[1])] ?? 0, to[1]], on: last };
  }
  /** Brings the things of the place up to date with the run: where they are, what state they are in, how many stand behind them. */
  function look(s: Session): void {
    const sc = scene, mine = bodyOf(s); if (!sc || !mine || sc.place !== s.place) return;
    const now = performance.now(), hands = new Map<Id, Id>(); for (const b of s.sim.state.beings) for (const c of b.carries) hands.set(c, b.id);
    const stand = new Set<Id>();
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
      const names = new Set((seen?.facts['vouched'] ?? []).map(idOf)).size, goal = settled(b.w, names); if (goal !== b.goal) { b.goal = goal; b.due = true; }
    }
    if (sc.rest || sc.uni !== 0) return;
    // Something made since the place was laid out has no body yet.
    for (const id of [...Object.keys(s.sim.state.things), ...hands.keys()]) if (!stand.has(id)) {
      const f = s.sim.state.facts[id] ?? {}, form = String(f['form']?.[0] ?? s.world.text(id, 'form', 'bundle')), at = s.sim.state.things[id] ?? [mine.x, mine.y, mine.z, 0], plain = FORM.get(form);
      if (plain?.group === 'body') continue;
      extra(sc, { id, form, stuff: String(f['stuff']?.[0] ?? s.world.text(id, 'stuff', plain?.stuff ?? 'clay')), at: [at[0], at[1], at[2]], turn: at[3], size: [(plain?.size[0] ?? 0.5) * 1000, (plain?.size[1] ?? 0.5) * 1000, (plain?.size[2] ?? 0.5) * 1000], name: nameOf(id), focus: 600, m: 'Asserted', names: [], facts: [], params: {} }, now, { state: String(f['state']?.[0] ?? '') });
    }
  }
  /** The account not walked here gathers names too, when somebody gives it one. */
  function named(s: Session, b: Shown, w: Site): void {
    const key = w.facts, more = (s.sim.state.facts[s.who]?.[':swore'] ?? []).filter((v) => { const [id, k] = String(v).split('|'); return id === w.id && k !== undefined && key.includes(k); }).length, goal = settled(w, w.names.length + more);
    if (goal !== b.goal) { b.goal = goal; b.due = true; }
  }
  function again(sc: Scene, b: Shown, state: string): void { repaint(sc.painting, sc.place, b.key, b.w, state); b.state = state; b.due = true; due = true; }

  // ── a frame ──
  const eye = new Eye(); let hourAt = -1e9, light: Light | null = null, first = 0, arrived = 0, cam: Camera | null = null, stats: ReturnType<typeof renderer.render> | null = null;
  const solid = (s: Session, sea: number): Solid => {
    const g = s.place.ground, half = (g.n * g.cell) / 2000, at = (x: number, z: number): number => cellAt(g, clamp(x, -half + 0.3, half - 0.3) * 1000, clamp(z, -half + 0.3, half - 0.3) * 1000);
    return {
      sea,
      floor(x, z, from) { const c = at(x, z), y = m(g.y[c] ?? 0), low = m(g.base[c] ?? 0); return g.kind[c] === 3 && y > from + 0.7 ? low : g.kind[c] === 2 ? low : y; },
      wall(x, z) { const c = at(x, z), w = g.kind[c] === 2 ? s.place.sites[g.owner[c] ?? -1] : undefined; return w && bulky(w) && s.sim.state.things[w.id] ? m(w.at[1] + w.size[1]) : -Infinity; },
    };
  };
  const hourOf = (s: Session, k: number): number => { const { day, hour } = s.place.dials; return day === 0 ? hour : ((((s.sim.state.tick + k - 1 + Math.floor((hour * day) / 1000)) % day) + day) % day) * 1000 / day; };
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
  function drawBodies(sc: Scene, s: Session, now: number, t: number, k: number, dt: number, at: Vec3, on: Id | null): void {
    const r = moved(sc), calm = ui.reducedMotion, here = sc === scene, gone: Shown[] = [], mine = tracks.get(s.who), feet: Vec3 = mine ? [mix(mine.x0, mine.x, k), mix(mine.y0, mine.y, k) + 1, mix(mine.z0, mine.z, k)] : at;
    const ordered = [...sc.bodies.values()].sort((a, b) => Number(a.held !== null) - Number(b.held !== null)), holders = new Set(ordered.map((b) => b.held));
    for (const b of ordered) {
      const drawn = sc.painting.bodies.get(b.key); if (!drawn) { gone.push(b); continue; }
      const going = b.going ? 1 - (now - b.going) / GOING : 1; if (going <= 0) { gone.push(b); continue; }
      const come = b.born ? clamp((now - b.born) / COMING, 0, 1) : 1; if (come >= 1) b.born = 0;
      if (b.key === '+late' || b.key.startsWith('+run')) { if (b.going) pose(r, drawn, { x: b.x, y: b.y, z: b.z, turn: b.turn, act: 'still', t, speed: 0, focus: 560, ghost: 0.5, dissolve: 1 - 0.7 * going }); continue; }
      const being = !isSite(b.w), track = here && being ? tracks.get(b.w.id) : undefined;
      if (Math.abs(b.goal - b.drawn) > 1) { b.drawn = mix(b.drawn, b.goal, toward(dt, 0.55)); b.due = true; } else b.drawn = b.goal;
      let p = { x: b.x, y: b.y, z: b.z, turn: b.turn }, act: SimBeing['act'] = 'still', speed = 0;
      if (track) { p = where(track, k); act = track.act; speed = track.pace; b.x = p.x; b.y = p.y; b.z = p.z; b.turn = p.turn; }
      if (b.held && here) { const by = shownFor(b.held, sc), hand = by && sc.painting.bodies.get(by.key), h0 = hand ? handOf(hand) : null; if (h0) p = { x: h0[0], y: h0[1] - drawn.height * 0.92, z: h0[2], turn: by?.turn ?? 0 }; b.due = true; }
      // Whatever soft thing stands between the eye and whoever walks is drawn thin, and so is anyone the eye is nearly inside.
      const lifted = here && grip !== null && b.w.id === grip.lifted && b.key !== HELD; if (lifted) b.due = true;
      const thin = lifted ? 0.86 : here && b.key !== HELD ? hides(b, drawn.height, p, at, feet, b.w.id === s.who) : 0; if (Math.abs(thin - b.thin) > 0.004) { b.thin = mix(b.thin, thin, toward(dt, 0.16)); b.due = true; }
      const marked = on !== null && b.w.id === on && !(isSite(b.w) && b.w.side?.out);
      if (!b.due && !b.lively && come >= 1 && going >= 1 && !marked) continue;
      b.due = marked;
      const c = come < 1 || going < 1 ? (calm ? { dissolve: 1 - Math.min(come, going), focus: b.drawn / 1000, glow: 0 } : condense(Math.min(come, going), b.drawn / 1000)) : { dissolve: 0, focus: b.drawn / 1000, glow: isSite(b.w) && mouthOf(b.w.form, [1, 1, 1]) ? 0.3 : 0 };
      const side = isSite(b.w) && b.w.side && b.w.side.of > 1 ? beat(t, b.w.side.out === true) : 0;
      pose(r, drawn, { ...p, act, t, speed, focus: c.focus ?? 1, dissolve: Math.max(c.dissolve ?? 0, 1 - (1 - side) * (1 - b.thin)), glow: c.glow ?? 0, highlight: marked ? (calm ? 0.16 : 0.13 + 0.07 * Math.sin(t * 2.2)) : 0, holds: here && being && holders.has(b.w.id), ...(isSite(b.w) && b.w.side?.out ? { ghost: 0.3 } : b.key === HELD ? { ghost: 0.4 } : {}) });
      // Grass and earth are painted in strokes longer than a step, which would lie over people's feet.
      // The coarser the paint, the longer they are.
      const fore = !here || !(being || b.key === HELD) ? 0 : (b.w.id === s.who || b.key === HELD ? 1.1 : 0.45) * (sc.density < 0.5 ? 1.7 : 1); for (const x of drawn.parts) r.setObject(x.obj, { fore });
    }
    for (const b of gone) { if (sc.painting.bodies.has(b.key)) { removeBody(sc.painting, b.key); due = true; } sc.bodies.delete(b.key); }
  }
  function hides(b: Shown, tall: number, p: { readonly x: number; readonly y: number; readonly z: number }, at: Vec3, feet: Vec3, self: boolean): number {
    if (self) return eye.near < 1.15 ? smooth((1.15 - eye.near) / 0.6) * 0.92 : 0;
    const wide = isSite(b.w) ? m(Math.max(b.w.size[0], b.w.size[2])) / 2 : 0.35, dx = feet[0] - at[0], dz = feet[2] - at[2], l = dx * dx + dz * dz || 1;
    if (isSite(b.w) && (weightOf(b.w) === 'loose' || tall < 0.9)) return 0;
    const u = clamp(((p.x - at[0]) * dx + (p.z - at[2]) * dz) / l, 0, 1), d = Math.hypot(p.x - at[0] - dx * u, p.z - at[2] - dz * u), y = mix(at[1], feet[1], u);
    if (u > 0.93 || d > wide + 0.35 || y > p.y + tall + 0.2) return 0;
    // A house stops the eye. Nothing smaller does: it is seen through, and more so the nearer the eye is to it.
    if (isSite(b.w) && weightOf(b.w) === 'solid' && bulky(b.w)) return 0;
    const near = Math.hypot(p.x - at[0], p.z - at[2]) - wide; return mix(0.76, 0.97, 1 - smooth((near - 0.2) / 1.4)) * smooth((wide + 0.35 - d) / 0.35);
  }

  /** Where the feet of whoever walks are to stand: just over the big button, or over a sheet that has come up from below. Measured now and then, for type may be any size. */
  let foot = 0.6, footAt = -1e9;
  function footing(now: number, high: number): number {
    if (now - footAt < 250) return foot; footAt = now;
    const sheet = high > 500 && phone() ? document.querySelector('#sheets .sheet:not(.going)') : null, button = document.querySelector(grip || canvas.clientWidth >= 900 ? '#offer:not([hidden])' : '#offer:not([hidden]) .big'), top = (sheet ?? button)?.getBoundingClientRect().top;
    if (top !== undefined && top > 0) foot = clamp((top - 10) / (high / 2) - 1, sheet || grip ? 0 : 0.42, 0.8); return foot;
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
    const t = now / 1000, g = s.place.ground, b = bodyOf(s), at = where(mine, k), tick = s.sim.state.tick, wide = canvas.clientWidth, high = canvas.clientHeight, tallScreen = high > wide;
    const seaNow = seaAt(g, s.place.dials, tick).y, seaMm = mix(seaAt(g, s.place.dials, Math.max(0, tick - 1)).y, seaNow, k), dry = g.sea < -100_000;
    if (due && (now - sent > (sc.rest || next ? 110 : 0) || drawnCloud !== sc.painting.cloud)) {
      if (drawnCloud !== sc.painting.cloud) for (const x of sc.bodies.values()) x.due = true;
      const other = drawnCloud !== sc.painting.cloud; drawnCloud = sc.painting.cloud; renderer.setCloud(sc.painting.cloud); due = false; sent = now;
      if (other) { renderer.setUniverse(sc.uni, 1, undefined, null); renderer.setUniverse(1 - sc.uni, 0, undefined, null); }
      if (!first) first = performance.now();
    }
    // The eye.
    const going = b && b.act === 'walk' && mine.pace > 0.3 ? at.turn : null, sheet = document.getElementById('frame')?.classList.contains('has-sheet') === true && (wide >= 700 || high <= 500), fov = tallScreen ? 1.12 : 0.88;
    // Taken somewhere to do a thing, one is turned to look at it: past oneself, or through it when it is a door.
    // A thumb that rests on the glass is still looking: the eye does not turn back under it.
    if ([...touches.values()].some((c) => c.kind === 'look' && c.far > 5)) eye.touched = Math.max(eye.touched, now);
    regard = Math.max(0, regard - dt); if (now - eye.touched < 400 || b?.act === 'walk') regard = 0;
    const what = regard > 0 && !ui.reducedMotion && big?.on !== undefined ? s.place.sites.find((w) => w.id === big?.on && !w.side?.out) : undefined;
    if (what) {
      const far = Math.max(0.3, Math.hypot(m(what.at[0]) - at.x, m(what.at[2]) - at.z)), to = Math.atan2(m(what.at[0]) - at.x, at.z - m(what.at[2])), axis = what.turn * TURN;
      eye.toFace(far > 9 ? to : mouthOf(what.form, [1, 1, 1]) ? (Math.cos(off(axis, eye.yaw)) >= 0 ? axis : axis + Math.PI) : to + clamp(0.8 / far, 0, 0.45) * (off(to, eye.yaw) > 0 ? -1 : 1), dt);
    }
    cam = eye.follow({ feet: [at.x, at.y, at.z], up: b?.act === 'fallen' ? 0.7 : 1.42, going, pace: mine.pace, indoors: within, aside: sheet ? Math.tan(fov / 2) * (wide / high) * clamp(230 / (wide / 2), 0, 0.5) : 0, low: footing(now, high), fov, dt, now }, solid(s, dry ? -Infinity : m(seaMm)));
    if (door) passing(s, door, now, dt);
    // The light.
    const hour = hourOf(s, k); if (!light || lampsDue || now - hourAt > 400) { light = nightEyes(lightOf(s.place, hour, lampsOf(s.place, Object.fromEntries([...sc.bodies.values()].filter((x) => x.state !== '').map((x) => [x.w.id, x.state]))))); hourAt = now; lampsDue = false; }
    const deep = dry ? -1 : m(seaMm) - cam.eye[1], water = s.place.look.water, lit = deep > 0 ? underwater(light, deep, [water[0] / 255, water[1] / 255, water[2] / 255]) : light;
    // The land, and everyone on it.
    inHand(sc, now);
    const on = calling(); drawLand(sc, cam.eye, seaMm, t); drawBodies(sc, s, now, t, k, dt, cam.eye, on);
    if (door) { drawLand(door.scene, cam.eye, door.scene.place.ground.sea, t); drawBodies(door.scene, s, now, t, k, dt, cam.eye, null); }
    shades(s, sc, now, t, k);
    // Fine paint lies between the eye and whoever is followed, and round their feet: a broad stroke there would reach past them and cover them to the waist.
    if (sc.under?.follow([(cam.eye[0] + at.x) / 2, cam.eye[1], (cam.eye[2] + at.z) / 2], (obj, o) => renderer.setObject(obj, o))) due = true;
    renderer.setWeather({ kind: s.place.dials.weather, floor: solid(s, 0).floor(cam.eye[0], cam.eye[2], at.y), roofs: roofs(s.place) }, sc.uni);
    const to = spot?.at ?? (quest?.at ? [m(quest.at[0]), m(quest.at[1]), m(quest.at[2])] as Vec3 : null), far = to ? Math.hypot(to[0] - at.x, to[2] - at.z) : 0;
    renderer.setMark(to && far > 1.2 && !grip ? to : null, spot ? { strength: 0.8 * smooth((far - 1.2) / 2), tall: 2.2 } : { strength: (asked ? 1 : 0.55) * smooth((far - 1.2) / 5), tall: 14 });
    stats = renderer.render(cam, lit, t);
    labels(s, at, on, now);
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
    if (!ghostly) ghostly = plv.store.inOrder(plv.store.closure(s.heads)).map((id) => plv.store.commits.get(id)).filter((c): c is Commit => c?.play !== undefined && c.play.place === s.place.id && c.author !== key && c.play.cast.some((x) => x.driver !== 'rule') && c.play.ticks > 60).slice(-2);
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
    for (let n = 0; n < 40 && g.steps.length / 5 < g.ticks / 2; n++) {
      const t = g.sim.state.tick - g.from, doing: (readonly [Id, Intent])[] = []; for (; log[g.next]?.[0] === t; g.next++) { const [, who, what] = log[g.next] as PlayLog[number]; doing.push([who, what]); }
      g.sim.step(doing); if (t % 2 === 0) { const b = g.sim.state.beings.find((x) => x.id === g.who); g.steps.push(m(b?.x ?? 0), m(b?.y ?? 0), m(b?.z ?? 0), (b?.turn ?? 0) * TURN, b?.act === 'fallen' ? 3 : b?.act === 'deed' ? 2 : 0); }
    }
    if (g.steps.length / 5 >= g.ticks / 2) { g.sim = null; extra(sc, { ...g.being, id: g.who }, now, { key: '+run:' + g.commit.id, pale: 0.9 }); }
    return true;
  }
  function shades(s: Session, sc: Scene, now: number, t: number, k: number): void {
    for (const g of ghosts) {
      const b = sc.bodies.get('+run:' + g.commit.id), drawn = b && sc.painting.bodies.get(b.key); if (!b || !drawn) continue;
      // At the ticks they did it, where those have not gone by; else from when you came, over and over.
      const { tick } = s.sim.state, since = tick - g.from, u = (since >= 0 && since < g.ticks ? since : (((tick - s.sim.clock) % (g.ticks + 80)) + g.ticks + 80) % (g.ticks + 80)) + k, i = Math.min(g.steps.length / 5 - 2, Math.floor(u / 2)), f = clamp(u / 2 - i, 0, 1), at = (n: number): number => g.steps[i * 5 + n] ?? 0, to = (n: number): number => g.steps[(i + 1) * 5 + n] ?? at(n);
      if (i < 0) continue;
      const fade = smooth(Math.min(u / 30, (g.ticks - u) / 30, 1)), pace = Math.hypot(to(0) - at(0), to(2) - at(2)) * 10, act = at(4);
      b.x = mix(at(0), to(0), f); b.y = mix(at(1), to(1), f); b.z = mix(at(2), to(2), f);
      pose(renderer, drawn, { x: b.x, y: b.y, z: b.z, turn: at(3) + off(to(3), at(3)) * f, act: act === 3 ? 'fallen' : act === 2 ? 'deed' : pace > 0.2 ? 'walk' : 'still', t, speed: pace, focus: 620, ghost: 0.55, dissolve: 1 - 0.8 * fade * (b.born ? smooth((now - b.born) / COMING) : 1) });
    }
    const l = late, had = sc.bodies.get('+late'), mine = bodyOf(s), c = s.sim.cast.find((x) => x.who === s.who);
    if (l && mine && c && Math.hypot(l.x - mine.x, l.z - mine.z) > 2500 && !sc.rest) {
      const b = had ?? extra(sc, { ...(s.place.beings.find((x) => x.id === s.who) ?? beingOf(c, s.place)) }, now, { key: '+late', pale: 0.3 }), drawn = sc.painting.bodies.get('+late'); if (!drawn) return;
      const x = m(l.x), z = m(l.z), jump = Math.hypot(b.x - x, b.z - z) > 3, was: Vec3 = [b.x, b.y, b.z]; b.going = 0;
      b.x = jump ? x : mix(b.x, x, 0.3); b.y = jump ? m(l.y) : mix(b.y, m(l.y), 0.3); b.z = jump ? z : mix(b.z, z, 0.3); b.turn = jump ? l.turn * TURN : b.turn + off(l.turn * TURN, b.turn) * 0.3;
      pose(renderer, drawn, { x: b.x, y: b.y, z: b.z, turn: b.turn, act: l.act, t, speed: l.act === 'walk' && Math.hypot(b.x - was[0], b.z - was[2]) > 0.002 ? 3.4 : 0, focus: 640, ghost: 0.3, dissolve: 0.08 });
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
    const sc = scene; if (!sc || sc.rest || next || opening || sc.uni !== 0 || now - tended < 400) return;
    tended = now; const b = bodyOf(s);
    if (raised && b && Math.hypot(raised.site.at[0] - b.x, raised.site.at[2] - b.z) > 26_000) { const x = sc.bodies.get('+' + raised.site.id); if (x) x.going = now; raised = null; }
    const near = doorsBy(s, 13_000)[0];
    if (door && (!near ? !doorsBy(s, 19_000).some((d) => d.site.id === door?.site) : near.site.id !== door.site)) shut();
    if (!near || door) return;
    const mouth = mouthOf(near.site.form, [m(near.site.size[0]), m(near.site.size[1]), m(near.site.size[2])]); if (!mouth) return;
    const far = plv.place(near.to, near.place), at: Vec3 = [m(near.site.at[0]), m(near.site.at[1]), m(near.site.at[2])], one = near.place === s.place.id && far.ground.n === s.place.ground.n && far.ground.cell === s.place.ground.cell;
    const on = onwards.get(slot(near.to, near.place)), out = one ? null : landing(near.to, near.place, s.u, s.place.id) ?? far.start, start: V3 = out ?? near.site.at;
    const offset: Vec3 = out ? [at[0] - m(out[0]), at[1] - m(out[1]), at[2] - m(out[2])] : [0, 0, 0];
    const sceneOf = lay({ ...far, start }, Math.min(BEYOND, sc.density), { into: sc.painting, uni: 1, offset, reach: DEEP, plain: true });
    const { day, hour } = far.dials, clock = on?.clock ?? 0, h1 = day === 0 ? hour : ((((clock + Math.floor((hour * day) / 1000)) % day) + day) % day) * 1000 / day;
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
      await app.enter(to, place, at ? { at } : {});
    } finally { crossing = false; opening = null; over = null; }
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

  /** Whose names are on a thing here and now. */
  const sworn = (s: Session, id: Id): readonly Id[] => { const now = s.sim.state.facts[id]?.['vouched']; return now ? [...new Set(now.map(idOf).filter((x): x is Id => x !== null))] : s.place.sites.find((w) => w.id === id && !w.side?.out)?.names ?? []; };

  // ── over the picture: names, and what is said ──
  const tag = h('div', { class: 'tag', style: 'pointer-events:none;display:none;white-space:normal;width:max-content;max-width:min(17rem,calc(100vw - 32px));text-wrap:balance', 'aria-hidden': 'true' }), speech = h('div', { class: 'tag', style: 'pointer-events:none;display:none;white-space:normal;width:min(19rem,calc(100vw - 48px));font-size:1.0625rem;line-height:1.36;text-wrap:pretty', role: 'status' }), ways = h('div', { style: 'pointer-events:none' });
  el.append(ways, tag, speech);
  let spoken: { readonly who: Id; readonly until: number; /** Somebody's own words, which those who live here do not talk over. */ readonly own: boolean } | null = null, tagged = '', signs = new Map<Id, HTMLButtonElement>(), tags = new Map<Id, HTMLElement>();
  const speak = (who: Id, text: string, own = false): void => {
    if (spoken?.own && !own && performance.now() < spoken.until) return;
    speech.replaceChildren(h('small', { style: 'margin-bottom:2px' }, cap(nameOf(who))), text); spoken = { who, own, until: performance.now() + (own ? 4600 : 2600) + text.length * 62 };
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
  function labels(s: Session, at: { readonly x: number; readonly y: number; readonly z: number }, on: Id | null, now: number): void {
    const wide = canvas.clientWidth, top = parseFloat(getComputedStyle(document.getElementById('frame') as HTMLElement).getPropertyValue('--now')) || 60, strip = document.getElementById('news'), news = strip?.classList.contains('on') ? strip.offsetHeight : 0, side = 12, talking = spoken !== null && now < spoken.until;
    if (!talking) spoken = null;
    const p = spoken ? overhead(spoken.who, at) : null, q = p && renderer.project(p);
    const above = on !== null && !(spoken && spoken.who === on) && !document.getElementById('frame')?.classList.contains('has-sheet') ? overhead(on, at) : null, r = above && renderer.project(above);
    // Whoever talks in passing talks above what the player is being sent to, and does not cover it or its name.
    let hidden = false;
    let talk: readonly [number, number, number, number] | null = null;
    if (spoken) {
      if (speech.style.display === 'none') speech.style.display = '';
      const w = speech.offsetWidth / 2 + side, tall = speech.offsetHeight, seen = q?.shown === true && q.x > -40 && q.x < wide + 40, x = seen ? clamp(q.x, w, wide - w) : wide / 2, least = top + tall + 10, y = clamp(seen ? q.y - 4 : canvas.clientHeight * 0.4, least, canvas.clientHeight * 0.62);
      const name = tag.offsetHeight + 8, over = r?.shown === true && Math.abs(r.x - x) < w + tag.offsetWidth / 2 && y > r.y - name && y - tall < r.y + 40, up = over ? Math.max(least, Math.min(y, r.y - name)) : y; hidden = over && up > r.y - name; putAt(speech, x, up, true); talk = [x - w, up - tall, x + w, up];
    } else putAt(speech, 0, 0, false);
    if (r?.shown && r.x > 10 && r.x < wide - 10 && !hidden) {
      const b = shownFor(on as Id), w = b?.w, need = s.place.dials.firm, n = w && isSite(w) && need > 0 && w.params['mark-of'] === undefined ? sworn(s, w.id).length : null, text = cap(nameOf(on as Id)), small = n === null || (n >= need && !(isSite(w as Site) && (w as Site).side)) ? '' : n === 0 ? 'nobody’s name on it' : `${n} of ${many(need, 'name')}`;
      if (tagged !== text + small) { tagged = text + small; tag.replaceChildren(text, ...(small && FORM.get(w?.form ?? '')?.group !== 'body' ? [h('small', {}, small)] : [])); }
      // Its width is known only once it is there.
      if (tag.style.display === 'none') tag.style.display = '';
      const half = tag.offsetWidth / 2 + 6; putAt(tag, clamp(r.x, half, wide - half), clamp(r.y, top + tag.offsetHeight + 6 + (news > 0 ? news + 8 : 0), canvas.clientHeight - 60), true);
    } else putAt(tag, 0, 0, false);
    // Others whom somebody is walking as, by name: they are here as you are.
    const step = new Map((s instanceof Walk ? s.walkers : []).map((w) => [w.who, !w.here ? 'goes their own way now' : w.behind > 40 ? `not heard for ${many(Math.floor(w.behind / TICKS), 'second')}` : '']));
    const company = s.sim.cast.filter((c) => c.who !== s.who && c.driver !== 'rule'), was = tags; tags = new Map();
    for (const c of company) { const p2 = tracks.get(c.who)?.seen ? overhead(c.who, at) : null, v = p2 && renderer.project(p2), old = was.get(c.who), half = (old?.offsetWidth || 60) / 2 + 6, e = old ?? h('div', { class: 'tag', style: 'pointer-events:none' }), says = `${cap(nameOf(c.who))}\n${step.get(c.who) ?? ''}`; was.delete(c.who); tags.set(c.who, e); if (e.dataset['says'] !== says) { const [name = '', how = ''] = says.split('\n'); e.dataset['says'] = says; e.replaceChildren(name, ...(how ? [h('small', {}, how)] : [])); } if (!e.isConnected) ways.append(e); putAt(e, v ? clamp(v.x, half, wide - half) : 0, v ? Math.max(v.y, top + 40) : 0, v?.shown === true && v.x > 0 && v.x < wide && spoken?.who !== c.who && !(talk && v.x > talk[0] && v.x < talk[2] && v.y > talk[1] && v.y - 30 < talk[3])); }
    for (const e of was.values()) e.remove();
    // The ways out of here, written over the spot.
    const near = s.place.exits.filter((e) => Math.hypot(m(e.at[0]) - at.x, m(e.at[2]) - at.z) < 40), had = signs; signs = new Map();
    for (const e of near) {
      const b = had.get(e.to) ?? h('button', { class: 'tag', type: 'button', style: 'pointer-events:auto;white-space:normal;max-width:15rem', onclick: () => want({ do: 'deed', deed: 'cross', on: e.to }) }, e.name); had.delete(e.to); signs.set(e.to, b); if (!b.isConnected) ways.append(b);
      const v = renderer.project([m(e.at[0]), m(e.at[1]) + 2.1, m(e.at[2])]), half = Math.min(124, e.name.length * 3.9 + 14); putAt(b, clamp(v.x, half, wide - half), Math.max(v.y, top + 56), v.shown && v.x > 0 && v.x < wide && !spoken && on !== e.to);
    }
    if (raised) { const id = '+rift', b = had.get(id) ?? h('button', { class: 'tag', type: 'button', style: 'pointer-events:auto', onclick: () => want({ do: 'go', to: [raised?.site.at[0] ?? 0, raised?.site.at[2] ?? 0] }) }, raised.site.name); had.delete(id); signs.set(id, b); if (!b.isConnected) ways.append(b); const v = renderer.project([m(raised.site.at[0]), m(raised.site.at[1]) + 5, m(raised.site.at[2])]); putAt(b, clamp(v.x, 60, wide - 60), Math.max(v.y, top + 56), v.shown && !spoken); }
    for (const b of had.values()) b.remove();
  }

  // ── what comes next, and what can be done ──
  let big: Offer | null = null, holding = false, going = false, served = false, council = false;
  /** What the big button is about, which is lit a little where it stands. */
  const calling = (): Id | null => (opening || grip ? null : big ? big.on ?? null : quest?.on ?? null);
  /** Whether an offer is what the present step of a story asks for, going by its words: both what is done and what it is done to. */
  const asks = (o: Offer, step: string): boolean => {
    const words = (t: string): string[] => t.toLowerCase().match(/[a-z']{3,}/g) ?? [], said = new Set(words(step)), about = o.on === undefined ? [] : words(nameOf(o.on)).filter((w) => w !== 'the'), does = words(o.name).filter((w) => !about.includes(w) && w.length > 3);
    const names = about.some((w) => words(o.name).includes(w));
    return (!names || about.some((w) => said.has(w))) && does.some((w) => said.has(w)) && does.filter((w) => said.has(w)).length >= does.length * 0.6;
  };
  const known = new WeakMap<Session['world'], ReadonlyMap<Id, Deed>>(), deedsOf = (w: Session['world']): ReadonlyMap<Id, Deed> => { let k = known.get(w); if (!k) { k = new Map(readDeeds(w).map((d) => [d.id, d])); known.set(w, k); } return k; };
  const flat = (es: readonly Effect[]): readonly Effect[] => es.flatMap((e) => ('chance' in e ? [...flat(e.chance.then), ...flat(e.chance.else ?? [])] : [e]));
  /** Whether doing this would bring about what the present step waits for, going by what the step's pattern says and what the deed is written to do. */
  function meets(s: Session, o: Offer, c: Cond): boolean {
    const { base } = parseDeed(o.deed), on = o.on ?? '';
    if (isTriple(c)) {
      const [a, p, v] = c, to = idOf(v); if (p === 'did' && a === '?me') return typeof v === 'string' && [o.deed, base, `${o.deed}:${on}`, `${base}:${on}`].includes(v);
      if (p === 'vouched') return on === a && (to === '?me' || to === s.who ? base === 'vouch' : base === 'ask');
      if (p === 'carrying' && a === '?me' && base === 'take') return to === on;
      const is = (x: string | null, y: string | null): boolean => x !== null && y !== null && (x === y || (x === '?it' ? y === on : x.startsWith('?') && x !== '?me') || (y.startsWith('?') && y !== '?me'));
      return flat(deedsOf(s.world).get(base)?.then ?? []).some((e) => { const x = 'set' in e ? e.set : 'also' in e ? e.also : null; if (!x || x[1] !== p || !is(x[0], a)) return false; const y = idOf(x[2]); return y !== null && to !== null ? is(y, to) : x[2] === v; });
    }
    if ('any' in c) return c.any.some((x) => meets(s, o, x));
    if ('atLeast' in c) { const [a, p] = c.atLeast; return p === 'vouched' ? on === a && (base === 'vouch' || base === 'ask') : flat(deedsOf(s.world).get(base)?.then ?? []).some((e) => 'also' in e && e.also[1] === p && (e.also[0] === a || (e.also[0] === '?it' && on === a))); }
    return false;
  }
  const brings = (s: Session, o: Offer): boolean => (step?.done ?? []).some((c) => meets(s, o, c));
  /** What was done for the present step, and when: a step told in one breath may be several deeds, and the one just done is not asked for twice. */
  const lately = new Map<string, number>();
  /** Where a thing or somebody is now, mm. */
  const placeAt = (s: Session, id: Id): readonly [number, number] | null => { const b = bodyOf(s, id), t = s.sim.state.things[id], e = b || t ? undefined : s.place.exits.find((x) => x.to === id); return b ? [b.x, b.z] : t ? [t[0], t[2]] : e ? [e.at[0], e.at[2]] : null; };
  /** How far what it is done to lies from the spot the story points at, mm. "Look closely at the bridge" is not done by looking closely at a stone. */
  const astray = (s: Session, o: Offer): number => { const at = quest?.at, x = o.on === undefined || o.on === quest?.on ? null : placeAt(s, o.on), w = s.place.sites.find((y) => y.id === o.on); return at && x ? Math.max(0, Math.hypot(at[0] - x[0], at[2] - x[1]) - (w ? Math.max(w.size[0], w.size[2]) / 2 : 0)) : 0; };
  const ASTRAY = 6000;
  /** What the story asks for that can be done from here: by what its step waits for, then by its words (which also name what is only passed on the way), then the way out if that is where it goes. */
  let answered: { readonly p: Percept; readonly at: number; readonly o: Offer | undefined } | null = null;
  function askedFor(s: Session, p: Percept): Offer | undefined {
    if (answered?.p === p && answered.at === lately.size) return answered.o;
    const ready = p.offers.filter((o) => o.ready), said = quest?.text ?? '', fresh = (o: Offer): boolean => s.sim.state.tick - (lately.get(`${o.deed} ${o.on ?? ''}`) ?? -1e9) > 45 * TICKS;
    const o = ready.filter((o) => brings(s, o)).map((o) => ({ o, d: astray(s, o) })).filter((x) => x.d < ASTRAY).sort((x, y) => x.d - y.d)[0]?.o ?? ready.find((o) => asks(o, said) && fresh(o) && (o.deed === 'unvouch' ? /\b(off|back)\b/i.test(said) : astray(s, o) < ASTRAY)) ?? ready.find((o) => quest?.at !== undefined && s.place.exits.find((e) => e.to === o.on)?.at === quest.at);
    answered = { p, at: lately.size, o }; return o;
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
  const offerLine = (o: Offer, done?: () => void, told = false): Child[] => [
    h('div', { class: 'acts' }, o.side && !told ? h('p', { class: 'says' }, shutQuote(o.side.says)) : null,
      ui.button(o.name, async () => { if (!o.ready) throw new Refusal('not-ready', o.need ?? 'That cannot be done now.', ''); done?.(); await perform(o); }, { kind: o.ready ? 'plain' : 'quiet', ...(o.why ? { title: o.why } : {}) }),
      h('p', { class: 'need' }, o.ready ? o.why : o.need ?? 'Not now.')),
  ];
  function everything(): void {
    const s = live(), all = s.perceive().offers, near = [...new Set(all.map((o) => o.on ?? ''))];
    const sheet = ui.sheet('What can be done here', near.map((on) => h('section', { class: 'part' }, h('h3', {}, on === '' ? 'Here' : cap(nameOf(on))), ...all.filter((o) => (o.on ?? '') === on).flatMap((o) => offerLine(o, () => sheet.close())))).concat([...rows].flatMap((f) => { const x = f(); return x instanceof HTMLElement ? [x] : []; })));
  }
  /** Whether the present step is done standing here, or nowhere in particular. */
  const there = (b: SimBeing): boolean => !quest || (quest.at ? Math.hypot(quest.at[0] - b.x, quest.at[2] - b.z) < 1300 : quest.on === undefined);
  let onway = false, regard = 0;
  /** How far the spot is and which way it lies from where the eye looks, in the fewest words. */
  function whereabouts(s: Session, b: SimBeing): string {
    const { at, on } = quest ?? {}, exit = s.place.exits.find((e) => at !== undefined && e.at[0] === at[0] && e.at[2] === at[2]), what = exit ? (isWay(exit.name) ? cap(exit.name) : `The way to ${exit.name.replace(/^The (?=\S)/, 'the ')}`) : on !== undefined && (shownFor(on) || s.place.beings.some((w) => w.id === on)) ? cap(nameOf(on)) : ''; if (!at) return what;
    const far = Math.max(1, Math.round(Math.hypot(at[0] - b.x, at[2] - b.z) / 1000)), d = off(Math.atan2(at[0] - b.x, b.z - at[2]), eye.yaw), way = Math.abs(d) < 0.6 ? 'ahead' : Math.abs(d) > 2.3 ? 'behind you' : d > 0 ? 'to your right' : 'to your left';
    return `${what ? `${what}, ` : ''}${many(far, 'metre')} ${way}`;
  }
  const toQuest = (): void => {
    const s = live(), q = quest, b = bodyOf(s); if (!q || !b) return; asked = true;
    const { at } = q, them = q.on === undefined ? undefined : bodyOf(s, q.on); onway = true;
    // Somebody who walks about is gone to wherever they are by then.
    if (them && at && Math.hypot(them.x - at[0], them.z - at[2]) < 1500) want({ do: 'go', to: them.id }); else if (at) want({ do: 'go', to: [Math.round(at[0]), Math.round(at[2])] }); else if (q.on !== undefined) want({ do: 'go', to: q.on });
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
    const got = await ui.ask('Say something', [{ id: 'words', label: 'Your words', need: true, hint: 'Up to 200 letters.' }], 'Say it', `${cap(names)} will see it over your head for a moment. It is in no history, and nobody keeps it.`); if (!got) return;
    const words = (got['words'] ?? '').trim().slice(0, 200); w.say(words); speak(w.who, words, true);
  }
  function those(): void {
    const w = along(); if (!w) return;
    const sheet = ui.sheet('Walking together', [
      h('ul', { class: 'list' }, ...w.walkers.map((x) => h('li', {}, h('div', { class: 'spread' }, h('p', { class: 'says' }, x.you ? 'You' : cap(x.name), ' ', h('span', { class: 'mark' }, plv.who(x.by).mark)), h('span', { class: `meta ${x.here && x.behind <= 40 ? 'ok' : 'wait'}` }, x.you ? '' : !x.here ? 'goes their own way now' : x.behind > 40 ? 'not heard just now' : 'in step'))))),
      h('p', { class: 'note' }, 'What you do is in one world for all of you. When it is over, each of you keeps your own part, under your own name, and the parts can be brought together. What you say is not kept.'),
      h('p', { class: 'note' }, 'Whoever is not heard for six seconds is lost to the others. Then each goes on in a world of their own.'),
    ], { foot: [ui.button('End it for all of us', () => { sheet.close(); w.finishTogether(); }, { kind: 'main' }), ui.button('Go my own way', async () => { sheet.close(); await app.goAlone('You go on by yourself from where you stand.'); }, { kind: 'quiet' })] });
  }
  function controls(s: Session, now: number): void {
    const party = along(); tellWith(party);
    if (grip && !opening && !catching) { big = null; grip.frame(now); return; }
    const p = percept, b = bodyOf(s); if (!p || !b) return;
    const upcoming = p.soon.filter((x) => x.ticks <= 60 * TICKS).sort((x, y) => x.ticks - y.ticks)[0], left = upcoming ? upcoming.ticks - (s.sim.state.tick - p.tick) : 0;
    if (!upcoming) soonest = null; else if (soonest?.name !== upcoming.name || soonest.on !== upcoming.on || left > soonest.from) soonest = { name: upcoming.name, on: upcoming.on, from: Math.max(left, 30 * TICKS) };
    const seconds = Math.max(0, Math.ceil(left / TICKS));
    ui.now(quest ? { text: quest.text, ...(there(b) ? {} : { go: toQuest, below: served }), ...(upcoming && soonest ? { soon: { text: `${upcoming.name}: ${nameOf(upcoming.on)}, in ${seconds < 5 ? 'a moment' : `${Math.ceil(seconds / 5) * 5} seconds`}`, left: clamp(left / soonest.from, 0, 1), grave: seconds <= 15 } } : {}) } : party ? { text: `You are walking with ${listed(mates(party).filter((x) => x.here).map((x) => x.name))}.` } : null);
    if (onway && b.act !== 'walk' && there(b)) { onway = false; regard = 2.8; }
    if (holding) return;
    const d = raised && Math.hypot(raised.site.at[0] - b.x, raised.site.at[2] - b.z) < 9000 ? raised : null;
    if (d) { big = null; ui.offer({ label: `Go through to ${d.site.name}`, note: 'What you have done here is kept.', run: () => cross(d.site.id) }); return; }
    if (b.act === 'fallen' || opening || catching) { big = null; ui.offer(null); return; }
    // The sea does not wait for a deed to be done.
    const soon = b.act === 'walk' ? null : soaked(s, b.x, b.z, 10 * TICKS), up = soon === null ? null : upFrom(s, b);
    if (up) {
      if (now - warned > 20_000) { warned = now; sound.play('refuse'); ui.tell('The water is rising. In a moment it will be too deep to stand in here.', { tone: 'refused' }); }
      big = null; going = false; ui.offer({ label: 'Step back to dry ground', note: 'The water is rising where you stand', run: () => { onway = false; want({ do: 'go', to: up }); } }); return;
    }
    const out = (o: Offer): Place['exits'][number] | undefined => s.place.exits.find((e) => e.to === o.on), called = askedFor(s, p), ready = p.offers.filter((o) => o.ready), short = p.offers.find((o) => !o.ready && brings(s, o) && (there(b) || (o.far <= 4 && o.on !== undefined && o.on === quest?.on && bodyOf(s, o.on) !== undefined)));
    // What the story asks for, then what is at hand, then what undoes something, and the way out only when that is where the story goes.
    const others = (but: Offer | null): { more?: { label: string; run: () => void } } => { const l = p.offers.filter((o) => o !== but && !(o.deed === 'look' && o.on === but?.on)), one = l[0]; return l.length === 0 || !one ? {} : { more: l.length === 1 && one.ready ? { label: `Or ${one.name.slice(0, 1).toLowerCase()}${one.name.slice(1)}`, run: () => { void perform(one); } } : { label: `${l.length} other things to do here`, run: everything } }; };
    // Nothing that is asked for can be done from here: the button goes to where it can. The rest of what there is to do waits for whoever has just come to have done something.
    going = !called && !short && quest !== null && !there(b);
    served = going || called !== undefined;
    if (going) {
      big = null; const way = whereabouts(s, b), moving = onway && b.act === 'walk';
      ui.offer(moving ? { label: 'On the way', note: `${way ? `${way}. ` : ''}Press to stop`, run: () => { onway = false; want({ do: 'stop' }); } } : { label: 'Take me there', ...(way ? { note: way } : {}), run: toQuest, ...(s.sim.log.length > 0 ? others(null) : {}) }); return;
    }
    if (bare && points.size > 0 && !called && !party) { big = null; ui.offer({ label: 'Put something down', note: 'A house, a tree, somebody to live here', run: () => { point('key', 0, 0); } }); return; }
    const best = called ?? short ?? ready.find((o) => o.deed !== 'unvouch' && !out(o)) ?? ready[0] ?? p.offers.find((o) => o.need !== undefined) ?? null;
    big = best; if (!best) { ui.offer(null); return; }
    const under = b.act === 'deed' && b.deed === best.deed && b.on === (best.on ?? null);
    if (wetted?.o !== best) wetted = { o: best, wet: best.ready && tooWet(s, b, best) };
    const wet = wetted.wet && !under;
    ui.offer({ label: best.name, note: wet ? 'The water would be over you before it was done. Wait for the tide to fall.' : !best.ready ? best.need ?? 'Not now.' : best.side ? shutQuote(best.side.says) : best.why, ready: best.ready && !wet, run: () => (under ? undefined : perform(best)), ...others(best) });
  }

  // ── what is heard ──
  const byMe = (s: Session, id: Id, reach: number): boolean => { const b = bodyOf(s), o = bodyOf(s, id) ?? null, t = s.sim.state.things[id], x = o?.x ?? t?.[0], z = o?.z ?? t?.[2]; return b !== undefined && x !== undefined && z !== undefined && Math.hypot(x - b.x, z - b.z) < reach * 1000; };
  function hear(s: Session, es: readonly SimEvent[]): void {
    const lines: string[] = [], turns: NonNullable<SimEvent['world']>[] = [], party = new Set(s instanceof Walk ? mates(s).map((x) => x.who) : []); let no = false;
    for (const e of es) {
      const mine = e.who === s.who, text = e.text ?? ''; if (mine && e.kind === 'did' && e.deed !== undefined) lately.set(`${e.deed} ${e.on ?? ''}`, s.sim.state.tick);
      if (e.kind === 'said') { if (mine) lines.push(text); else if (e.on === s.who || byMe(s, e.who, 9)) speak(e.who, text); continue; }
      // What somebody you walk with has done is news; what those who live here do goes by itself.
      if (!mine) { if (text && byMe(s, e.who, 60) && (e.kind === 'changed' || (e.kind === 'did' && e.deed !== 'look' && e.deed !== 'talk' && party.has(e.who)))) lines.push(cap(text)); continue; }
      if (e.kind === 'world' && e.world) turns.push(e.world);
      else if (e.kind === 'refused' || e.kind === 'blocked' || e.kind === 'fell') { no = true; lines.push(text); }
      else if (e.kind === 'did' && e.deed !== 'look' && text && !es.some((x) => x.who === s.who && x.world && x.world.act !== 'vouch')) lines.push(text);
      else if (e.kind === 'changed' && text) lines.push(cap(text));
    }
    if (no) sound.play('refuse'); else if (turns.length === 0 && es.some((e) => e.who === s.who && e.kind === 'did' && e.deed !== 'look' && e.deed !== 'talk')) sound.play(es.some((e) => e.who === s.who && e.on !== undefined && shownFor(e.on)?.w.form === 'bell') ? 'bell' : 'deed');
    const own = lines.filter((l, i) => l !== '' && lines.indexOf(l) === i), told = own.filter((l) => own.length === 1 || !l.startsWith('Done: ')).slice(0, 3).join(' ');
    // What opens a sheet is told on it, where it is not in the way.
    const sheet = turns.some((w) => w.act === 'converge' || w.act === 'settle'); if (told && !sheet) ui.tell(told, no ? { tone: 'refused' } : {});
    for (const w of turns) try { turned(s, w, told); } catch (e) { ui.wrong(e); }
    if (!council && percept?.quests.some((q) => q.from === 'thread' && q.done)) { council = true; app.reveal('council'); }
  }
  /** Something done in the place that is about the history of it. */
  function turned(s: Session, w: NonNullable<SimEvent['world']>, told: string): void {
    if (w.act === 'vouch') { sound.play('vouch', Math.max(1, sworn(s, w.on ?? '').length)); return; }
    if (w.on === undefined) return;
    const { on } = w, alone = (what: string, go: (id: Id) => void): void => { void app.goAlone(what).then((yes) => { if (yes) go(on); }).catch(ui.wrong); };
    if (w.act === 'branch') alone('You are about to hold this moment, as a world of its own.', hold);
    else if (w.act === 'cross') void cross(w.on).catch(ui.wrong);
    else if (w.act === 'converge') alone('You are about to bring two worlds together.', together);
    else if (w.to !== undefined) dispute(w.to, told);
  }
  /** Holds this moment at a stone: a universe of its own that the stone then opens on, with everyone where they stand now. */
  function hold(stone: Id): void {
    app.keep(); const s = live(), on = s.onward(), r = plv.hold(s.u, stone, { place: s.place.id });
    remember(r.held, on); remember(r.u, on); sound.play('bell');
    app.land(r, `This moment is held, as ${shutQuote(plv.card(r.held).name)}. The stone opens on it now: cross when you like, and come back.`);
  }
  /** Shows what would come of making one universe of the two a stone joins, and does it if that is wanted. */
  function together(stone: Id): void {
    app.keep(); const s = live(), d = plv.door(s.u, stone);
    if (!d?.to) throw new Refusal('not-met', d ? `This page has not met ${d.name}.` : 'The stone opens on nothing yet.', d ? `Ask ${plv.who(d.keeper).name} (${plv.who(d.keeper).mark}) for a copy of it first.` : 'Hold a moment here first.');
    const from = d.to, x = bringing(app, s.u, from);
    const sheet = ui.sheet(x.title, x.body, { foot: [ui.button('Bring them together', () => { sheet.close(); const r = x.yes(); remember(r.u, s.onward()); sound.play('settle'); app.land(r, x.after); }, { kind: 'main' }), ui.button('Not yet', () => sheet.close(), { kind: 'quiet' })] });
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
    const force = Math.min(1, Math.hypot(x, y)) * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.45 : 1);
    if (force < 0.02) { push.x = 0; push.z = 0; push.held = false; heading = null; level = 0; return; }
    const step = ROUND / HEADINGS, a = eye.yaw + Math.atan2(x, y), up = [0.34, 0.74], down = [0.24, 0.64];
    if (heading === null || Math.abs(off(a, heading)) > step * 0.64) heading = Math.round(a / step) * step;
    level = force > (level > 1 ? down[1] as number : up[1] as number) ? 2 : force > (level > 0 ? down[0] as number : up[0] as number) ? 1 : 0;
    const v = [38, 68, 100][level] as number; push.x = Math.round(Math.sin(heading) * v); push.z = Math.round(-Math.cos(heading) * v);
    if (push.held) { if (heldSince === 0) { heldSince = now; heldFor = a; } else if (now - heldSince > 300 && Math.abs(off(a, heldFor)) > 0.7) push.held = false; }
    if (!push.held) heldSince = 0;
  }
  const letGo = (): void => { for (const c of touches.values()) if (canvas.hasPointerCapture(c.id)) canvas.releasePointerCapture(c.id); touches.clear(); keys.clear(); pair = null; if (grab || twist) { grab = null; twist = null; grip?.rest(); } ui.stick(null); };
  const points = new Set<(p: Pointed) => void>(), rows = new Set<() => Child | null>(), more = new Set<(id: Id) => Child | null>();
  let grip: Grip | null = null, twist: { readonly a: number; readonly b: number; readonly turn: number; readonly far: number } | null = null, grab: { readonly from: readonly [number, number]; readonly at: V3 } | null = null;
  /** The ground under a spot of the picture, mm, whatever stands in front of it. Null for the sky. */
  function groundUnder(x: number, y: number): readonly [number, number] | null {
    const s = session, c = cam; if (!s || !c) return null;
    const g = s.place.ground, f: Vec3 = [c.at[0] - c.eye[0], c.at[1] - c.eye[1], c.at[2] - c.eye[2]], l = Math.hypot(...f), F = f.map((v) => v / l) as [number, number, number], flat = Math.hypot(F[0], F[2]) || 1, R: Vec3 = [-F[2] / flat, 0, F[0] / flat], U: Vec3 = [-R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1]];
    const t = Math.tan(c.fov / 2), a = ((2 * x) / canvas.clientWidth - 1) * t * (canvas.clientWidth / canvas.clientHeight), b = (1 - (2 * y) / canvas.clientHeight) * t, d: Vec3 = [F[0] + R[0] * a + U[0] * b, F[1] + U[1] * b, F[2] + R[2] * a + U[2] * b];
    const over = (k: number): number | null => { const i = cellAt(g, (c.eye[0] + d[0] * k) * 1000, (c.eye[2] + d[2] * k) * 1000); return i === -1 ? null : c.eye[1] + d[1] * k - m((g.kind[i] === 3 ? g.y[i] : g.base[i]) ?? 0); };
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
    const w = isSite(b.w) ? m(Math.max(b.w.size[0], b.w.size[2])) / 2 : 0.4, lo = renderer.project([b.x, b.y, b.z]), hi = renderer.project([b.x, b.y + drawn.height, b.z]), side = renderer.project([b.x + Math.cos(eye.yaw) * w, b.y, b.z + Math.sin(eye.yaw) * w]); if (!lo.shown) return false;
    const reach = Math.max(34, Math.min(Math.abs(side.x - lo.x), canvas.clientWidth * 0.4) + 12), top = hi.shown ? Math.min(hi.y, lo.y - 20) : 0; return Math.abs(x - lo.x) < reach && y > top - 22 && y < lo.y + Math.max(30, reach * 0.5);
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
  function resting(now: number): void { for (const c of touches.values()) if (points.size > 0 && touches.size === 1 && !grip && (c.kind === 'stick' || c.kind === 'look') && c.far < REST && ++c.still > 5 && now - c.at > 620 && point('held', c.x, c.y)) { c.kind = 'done'; navigator.vibrate?.(12); } }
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
    const s = session, sc = scene; if (!s || !sc) return;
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
    const from = onHeld(c.x, c.y) ? groundUnder(c.x, c.y) : null; if (from) { c.kind = 'grab'; grab = { from, at: grip.what().at }; grip.grasp(); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const c = touches.get(e.pointerId); if (!c) return;
    const dx = e.offsetX - c.x, dy = e.offsetY - c.y, now = e.timeStamp; c.x = e.offsetX; c.y = e.offsetY; c.far = Math.max(c.far, Math.hypot(c.x - c.x0, c.y - c.y0));
    if (c.kind === 'twist') {
      const a = twist && touches.get(twist.a), b = twist && touches.get(twist.b); if (!twist || !a || !b) return;
      grip?.twist((off(Math.atan2(b.y - a.y, b.x - a.x), twist.turn) / ROUND) * 1024, Math.hypot(b.x - a.x, b.y - a.y) / twist.far); return;
    }
    if (c.kind === 'grab') { const to = grab && c.far > 3 ? groundUnder(c.x, c.y) : null; if (grab && to) grip?.drag(grab.at[0] + to[0] - grab.from[0], grab.at[2] + to[1] - grab.from[1]); return; }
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
  low?.addEventListener('pointerdown', () => { holding = true; }); for (const e of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(e, () => { setTimeout(() => { holding = false; }, 30); });
  window.addEventListener('blur', letGo);
  window.addEventListener('keydown', (e) => {
    if (app.surface !== 'walk' || asleep || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const on = e.target instanceof Element ? e.target : null, reading = on?.closest('.sheet') !== null && on !== null; if (on?.closest('input, textarea, select, [contenteditable]')) return;
    if (!reading && grip?.key(e.code, e.shiftKey)) { e.preventDefault(); return; }
    if (e.code in DOWN) { if (reading && e.code.startsWith('Arrow')) return; keys.add(e.code); e.preventDefault(); return; }
    if (e.code.startsWith('Shift')) { keys.add(e.code); return; }
    if (reading || e.repeat) return;
    if (e.code === 'KeyE') { e.preventDefault(); document.querySelector<HTMLButtonElement>('#offer .big')?.click(); }
    else if (e.code === 'KeyB') { if (point('key', 0, 0)) e.preventDefault(); }
    else if (e.key === 'Escape') { want({ do: 'stop' }); spot = null; }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); });

  // ── cards ──
  /** Words of the world, with the names in them made into links to their cards. */
  const prose = (text: string): Child[] => text.split(/(\[\[[^\][]+\]\])/).map((x): Child => { const got = /^\[\[([^\][|]+)(?:\|([^\][]*))?\]\]$/.exec(x); if (!got) return x; const id = got[1] as string; return h('button', { type: 'button', class: 'name', onclick: () => inspect(id) }, got[2] || nameOf(id)); });
  /** Somebody who speaks here, by name, with the mark of their key unless it is you. */
  const voice = (pub: Pubkey): Child[] => { const w = plv.who(pub); return w.kind === 'you' ? ['you'] : [w.name, ' ', h('span', { class: 'id' }, w.mark)]; };
  const voices = (pubs: readonly Pubkey[]): Child[] => pubs.flatMap((p, i): Child[] => [i === 0 ? null : i === pubs.length - 1 ? ' and ' : ', ', ...voice(p)]);
  /** The same by name alone, where a key would tell a reader nothing yet: with its mark only for two who go by one name. */
  const names = (pubs: readonly Pubkey[]): Child[] => { const called = pubs.map((p) => plv.who(p).name); return pubs.flatMap((p, i): Child[] => [i === 0 ? null : i === pubs.length - 1 ? ' and ' : ', ', ...(called.filter((n) => n === called[i]).length > 1 ? voice(p) : voice(p).slice(0, 1))]); };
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
        h('p', { class: 'meta' }, 'Said by ', ...voices(by), '.', y.used.length > 0 ? ' Relied on by ' : null, ...(y.used.length > 0 ? [...voices(y.used), '.'] : [])),
        y.because.length > 0 ? h('p', { class: 'meta' }, 'It rests on: ', y.because.slice(0, 4).map((f) => w.claim(f)).join('. '), '.') : null,
        y.was.length > 0 ? h('p', { class: 'meta' }, 'Before it: ', ...y.was.slice(-3).flatMap((x, i): Child[] => [i > 0 ? ', ' : null, h('span', { class: 'struck' }, x.o), ' (', ...voice(x.by), ')']), '.') : null,
        one ? null : ui.focus(y.focus, by.length),
        by.some((p) => p !== key) && !one ? h('div', { class: 'row' }, ...by.filter((p) => p !== key).flatMap((p) => { const muted = plv.lens.weights[p] === 0; return [ui.button(muted ? `Count ${plv.who(p).name}` : `Mute ${plv.who(p).name}`, () => heed(p, muted ? 1000 : 0), { kind: 'quiet', title: 'Only your copy changes' })]; })) : null,
        y.disputes.length > 0 ? ui.button('See what is disputed', () => dispute(y.disputes[0] as string), { kind: 'quiet' }) : null,
        acts.length > 0 ? h('div', { class: 'row' }, ...acts.map((a) => actButton(a))) : null));
  }
  const actButton = (a: Act): HTMLButtonElement => ui.button(a.label, async () => { const { session: was } = pane; await app.act(a); if (pane.session !== was) ui.closeSheet(); }, { kind: 'quiet', title: a.ready ? a.means : a.need ?? '' });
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
    const s = live(), { u } = s, view = plv.view(u), w = plv.words(u), p = s.perceive(), site = s.place.sites.find((x) => x.id === id && !x.side?.out), others = s.place.sites.filter((x) => x.id === id && x.side?.out), alive = bodyOf(s, id), one = choir(u) <= 1, why = plv.why(u, { entity: id });
    const said = s.world.all(id, 'says').filter((x): x is string => typeof x === 'string'), basics = why.filter((y) => ['kind', 'form', 'stuff', 'state', 'owner', 'lives', 'part-of'].includes(y.fact.p)).slice(0, 3).map((y) => `${w.claim(y.fact)}.`);
    const names = site ? sworn(s, id) : [], need = s.place.dials.firm, speakers = uniqueOf(why.flatMap((y) => y.fact.who)), marker = site?.params['mark-of'] !== undefined;
    const b = bodyOf(s), at = alive ? [alive.x, alive.z] as const : site ? [site.at[0], site.at[2]] as const : null, sees = p.sees.find((x) => x.id === id), far = sees?.far ?? (b && at ? Math.hypot(at[0] - b.x, at[1] - b.z) / 1000 : 0);
    const offers = p.offers.filter((o) => o.on === id && o.deed !== 'look'), dis = p.disputes.find((x) => x.on === id), paradox = dis?.paradox ?? (site?.side && !site.side.paradox.startsWith('passed:') ? site.side.paradox : undefined);
    const tellings = plv.tellings(u), differs = uniqueOf(view.of(id).map((f) => f.in).filter((x): x is Id => x !== undefined)).flatMap((x) => tellings.filter((t) => t.id === x && t.id !== s.world.through)), here = b ? { at: [b.x, b.y, b.z] as const } : {};
    const acts = plv.acts(u, { entity: id }).filter((a) => !inPlace(a) && !(a.act === 'walk' && a.on === s.place.id && a.u === u)), close = (): void => sheet.close();
    const mate = s instanceof Walk && id !== s.who ? s.walkers.find((x) => x.who === id && x.here) : undefined, self = id === s.who, whyBox = h('details', { class: 'part' }, h('summary', {}, self ? 'What is said of you here' : 'Why is this here?')); let opened = false;
    whyBox.addEventListener('toggle', () => {
      if (!whyBox.open || opened) return; opened = true; app.reveal('codex');
      const rank = (y: Why): number => (y.disputes.length > 0 ? 0 : y.fact.p === 'says' ? 1 : ['at', 'maker', 'owner', 'built', 'believes', 'wants'].includes(y.fact.p) ? 2 : ['kind', 'name', 'within', 'size', 'turn'].includes(y.fact.p) ? 4 : 3), all = [...why].sort((a, c) => rank(a) - rank(c));
      const list = h('ul', { class: 'list' }, ...all.slice(0, 7).map((y) => because(u, y, one)));
      if (all.length > 7) { const more = h('li', {}, ui.button(`${all.length - 7} more`, () => { more.remove(); for (const y of all.slice(7)) list.append(because(u, y, one)); }, { kind: 'quiet' })); list.append(more); }
      whyBox.append(why.length > 0 ? list : h('p', { class: 'note' }, 'Nobody has said anything of it yet.'));
    });
    const sheet = ui.sheet(self && id === me ? 'You' : marker && dis ? 'Two accounts of one thing' : cap(nameOf(id)), [
      marker && dis ? h('p', { class: 'says' }, dis.says) : null,
      ...(marker ? [] : said.length > 0 ? said.slice(0, 3).map((x) => h('p', { class: 'says' }, ...prose(x))) : [h('p', { class: 'says' }, self && id === me ? 'You came here from somewhere else. What you do in this place is written down under your name.' : basics.join(' ') || 'Nobody has said what this is yet.')]),
      drawnFrom(id),
      p.carries.length > 0 && self ? h('p', { class: 'note' }, `You are carrying ${listed(p.carries.map((c) => c.name))}.`) : null,
      sees && sees.ago > 2 * TICKS ? h('p', { class: 'note' }, `What you see of it left it ${Math.round(sees.ago / TICKS)} seconds ago.`) : null,
      others.length > 0 && paradox !== undefined ? h('div', { class: 'pair' }, ...[site, ...others].filter((x): x is Site => x !== undefined).map((x) => h('div', { class: x.side?.out ? 'side out' : 'side' }, h('p', { class: 'says' }, x.side?.says ? shutQuote(x.side.says) : cap(x.name)), h('p', { class: 'meta' }, x.side?.out ? 'The account you are not standing in.' : 'The account you are standing in.', need > 0 && x.names.length > 0 ? ` Sworn to by ${listed(x.names.map(nameOf))}.` : '')))) : null,
      site && need > 0 && !marker ? h('p', { class: names.length >= need ? 'note' : 'note wait' }, names.length === 0 ? `Nobody stands behind it. It takes ${many(need, 'name')} to hold.` : `${cap(listed(names.map(nameOf)))} ${names.length === 1 && names[0] !== me ? 'stands' : 'stand'} behind it: ${names.length} ${names.length === 1 ? 'name' : 'names'} of ${need}. ${names.length >= need ? 'It holds.' : 'It will not hold you.'}`) : null,
      !one && !self && speakers.length > 0 ? h('div', { class: 'row' }, ui.focus(s.world.focusOf(id), speakers.length)) : null,
      ...offers.flatMap((o) => offerLine(o, close, others.length > 0 && paradox !== undefined)),
      paradox !== undefined && !offers.some((o) => o.deed === 'settle') ? h('div', { class: 'acts' }, ui.button('Ways to settle it', () => dispute(paradox))) : null,
      far > 4 && at && !self ? h('div', { class: 'acts' }, ui.button('Go there', () => { close(); want({ do: 'go', to: id }); }), h('p', { class: 'need' }, `${Math.round(far)} metres away.`)) : null,
      mate ? h('p', { class: 'note' }, `Somebody else decides what ${mate.you ? 'you do' : 'they do'}: ${mate.name}, who signs as ${plv.who(mate.by).mark}, and walks here with you.`) : null,
      alive && !self && !mate && !along() && ['person', 'creature'].includes(s.world.text(id, 'kind')) ? h('div', { class: 'acts' }, ui.button(`Walk as ${nameOf(id)}`, async () => { close(); await app.enter(u, s.place.id, { as: id }); }), h('p', { class: 'need' }, 'You go on as them, with what they carry and what they want.')) : null,
      s.who !== me && (self || id === me) ? h('div', { class: 'acts' }, ui.button('Be yourself again', async () => { close(); await app.enter(u, s.place.id, { as: me, ...here }); })) : null,
      differs.length > 0 || s.world.through !== null ? h('div', { class: 'row' }, ...differs.map((t) => ui.button(`See it as ${t.name} has it`, async () => { close(); await app.enter(u, s.place.id, { as: s.who, through: t.id, ...here }); }, { kind: 'quiet' })), s.world.through !== null ? ui.button('See it as it is', async () => { close(); await app.enter(u, s.place.id, { as: s.who, ...here }); }, { kind: 'quiet' }) : null) : null,
      whyBox,
      !self && !marker && (site || alive) ? h('div', { class: 'row' }, ui.button('What can be done with it', () => { close(); doneWith(app, id); }, { kind: 'quiet' })) : null,
      ...[...more].map((f) => f(id)),
      acts.length > 0 ? h('details', { class: 'part' }, h('summary', {}, 'Change it, or take it elsewhere'), h('div', { class: 'acts' }, ...acts.flatMap((a): Child[] => [actButton(a), h('p', { class: 'need' }, a.ready ? a.means : a.need ?? '')]), ui.button(`Read about ${self && id === me ? 'yourself' : nameOf(id)} in the Codex`, () => { close(); app.read(u, id); }, { kind: 'quiet' }))) : null,
    ]);
  }
  function inspect(id: Id): void {
    const s = live(); if (id !== s.who && s.sim.seen(id, bodyOf(s)?.x ?? 0, bodyOf(s)?.z ?? 0)) want({ do: 'look', on: id });
    card(id);
  }

  /** Both sides of a dispute in the words of whoever holds them, and the ways it can be settled, each with what it comes to. */
  function dispute(paradox: string, told = ''): void {
    const u = session?.u ?? app.u, view = plv.view(u), p = view.paradoxes.find((x) => x.id === paradox); if (!p) throw new Refusal('settled', 'That is not in dispute here any more.', 'Look at it again: somebody has settled it.');
    const w = plv.words(u), facts = p.facts.map((k) => view.fact(k)).filter((f): f is Fact => f !== undefined), acts = plv.acts(u, { paradox }).filter((a) => a.act === 'settle');
    const own = (f: Fact): string | undefined => session?.place.sites.find((q) => q.side?.paradox === paradox && q.facts.includes(f.k) && q.side.says !== undefined)?.side?.says, quoted = facts.every((f) => own(f) !== undefined), name = facts[0] ? w.name(facts[0].s) : 'this';
    const way = (a: Act, label: string, means: string): Child[] => [ui.button(label, async () => { const was = plv.view(app.u).hash; await app.act(a); if (plv.view(app.u).hash !== was) { sheet.close(); sound.play('settle'); } }), h('p', { class: 'need' }, a.ready ? means : a.need ?? '')];
    // Each account has its own way of winning beside it, in the words of whoever gives it.
    const beside = (f: Fact): Act | undefined => { const i = p.facts.indexOf(f.k); return acts.find((a) => a.how === 'choose' && a.side === i); }, rest = acts.filter((a) => !facts.some((f) => beside(f) === a));
    // The engine puts the ways that keep every account in front when people have sworn to more than one. They are what is shown then, and the rest is a tap behind.
    const first = acts.findIndex((a) => a.how === 'choose'), lead = first > 0;
    const account = (f: Fact): string => { const x = own(f); return x ? shutQuote(x) : `${cap(w.claim(f))}.`; }, so = 'What the others said stays in the history, and can be taken up again.';
    const sheet = ui.sheet(`Two accounts of ${name}`, [
      told ? h('p', { class: 'note' }, told) : null,
      h('p', { class: 'says' }, quoted ? 'Both cannot be so, and both are sworn to.' : p.says),
      facts.length > 1 ? h('div', { class: 'pair' }, ...facts.map((f) => { const a = lead ? undefined : beside(f); return h('div', { class: 'side' }, h('p', { class: 'says' }, account(f)), h('p', { class: 'meta' }, 'Said by ', ...names(f.who), '.', w.years(f.t) ? ` ${cap(w.years(f.t))}.` : ''), a ? h('div', { class: 'acts' }, ...way(a, 'It is so', so)) : null); })) : null,
      p.held ? h('p', { class: 'note' }, 'Somebody has let this stand: both are kept, against each other, on purpose.') : null,
      (lead ? acts.slice(0, first) : rest).length > 0 ? h('section', { class: 'part' }, lead ? null : h('h3', {}, 'Or neither one alone'), h('div', { class: 'acts' }, ...(lead ? acts.slice(0, first) : rest).flatMap((a) => way(a, a.label, a.means)))) : acts.length === 0 ? h('p', { class: 'note' }, 'There is nothing to be done about it from here.') : null,
      lead ? h('details', { class: 'part' }, h('summary', {}, 'Or choose one of them, or another account'), h('div', { class: 'acts' }, ...acts.slice(first).flatMap((a) => way(a, a.label, a.means)))) : null,
    ]);
  }

  /** A run somebody kept: whose, how long, and whether it comes out as they say when it is done again here. */
  function runCard(id: Hex): void {
    const c = plv.store.commits.get(id), r = c?.play; if (!c || !r) return;
    const mine = c.author === key, who = plv.who(c.author), driver = r.cast.find((x) => (r.part === undefined ? x.driver !== 'rule' : x.who === r.part))?.driver ?? c.driver ?? 'person', out = h('div', { class: 'acts', 'aria-live': 'polite' }), u = session?.u ?? app.u;
    ui.sheet(mine ? 'A walk you kept' : `A walk ${who.name} kept`, [
      c.note ? h('p', { class: 'says' }, c.note) : null,
      h('p', { class: 'meta' }, 'By ', ...voice(c.author), `. ${r.ticks.toLocaleString('en')} ticks, ${many(Math.max(1, Math.round(r.ticks / TICKS)), 'second')}. `, h('span', { class: 'id' }, id.slice(0, 12))),
      out,
    ], { foot: [ui.button('Check it', async () => {
      out.replaceChildren(h('p', { class: 'note' }, 'Doing it again, from the same beginning, with the same inputs.')); await new Promise((ok) => setTimeout(ok, 30));
      const v = plv.verify(id), fine = v.result === 'same';
      out.replaceChildren(
        h('p', { class: fine ? 'ok' : v.result === 'different' ? 'no' : 'wait' }, fine ? `Replayed ${r.ticks.toLocaleString('en')} ticks: same ending, ${r.to.slice(0, 4)}…` : v.why),
        ...(fine ? [h('p', { class: 'note' }, `This shows these inputs lead here. It does not show who chose them; the author says: ${driver === 'person' ? 'a person' : driver === 'model' ? 'a model' : 'a rule'}.`)] : []),
        ...v.unproved.filter((x) => !x.startsWith('Who chose')).slice(0, 6).map((x) => h('p', { class: 'note' }, `Taken on trust: ${x}`)),
        ...(fine && !mine ? [ui.button('I replayed this too', () => { const l = plv.attest(u, id); ui.closeSheet(); app.land(l, `Said, under your name: ${who.name}'s walk comes out as they say.`); })] : []));
    }, { kind: 'main' })] });
  }

  // ── coming, staying and going ──
  let saw = '', visits = 0;
  /** What the place is read from: the history, and whom this reader counts. */
  const standing = (u: UniverseId): string => `${plv.view(u).hash} ${JSON.stringify(plv.lens)}`;
  function keep(note?: string): UniverseId {
    hurry(); const s = session; if (!s) return app.u;
    // Of a run that others are in, one's own part is known when it has come to its end, and not before.
    if (s instanceof Walk) s.leave();
    const { through, year } = s.world, r: Landed = s.finish(note), on = s.onward(), now = performance.now();
    remember(r.u, on); push.sx = 0; push.sz = 0;
    session = plv.play(r.u, { place: on.place, as: on.as, clock: on.clock, cast: on.cast, year, ...(through === null ? {} : { through }) }); saw = standing(r.u);
    present(session, now, { plain: true });
    if (r.commit) { const { id } = r.commit; ui.tell(r.forked ? `You do not keep that universe, so this began one of your own: ${plv.card(r.u).name}. It shares all of the other's past.` : `Kept in ${plv.card(r.u).name}.`, { tone: 'good', act: { label: 'See it', run: () => runCard(id) } }); }
    return r.u;
  }
  async function arrive(o: Arrival = {}): Promise<void> {
    const now = performance.now(), was = session, from = was && bodyOf(was); if (was && !catching) remember(was.u, was.onward());
    catching = null; wants.length = 0; push.sx = 0; push.sz = 0; push.held = false;
    let s: Session;
    if (o.along) { s = o.along; turnsAt = -1; } else if (o.run) { const r = o.run; s = plv.play(r.u, { place: r.place, cast: r.cast, ...(r.part === undefined ? {} : { as: r.part }), clock: r.clock, year: r.year, ...(r.through === undefined ? {} : { through: r.through }) }); } else s = begin(o);
    session = s; saw = standing(s.u); arrived = now; owed = 0; light = null; percept = null; quest = null; spot = null; spoken = null; soonest = null; big = null; within = false;
    const b = bodyOf(s), gap = over?.offset, seen = over !== null && over.place.id === s.place.id, through = seen && !(scene && scene.uni === 0 && sameLand(scene.place, s.place)) ? over : null;
    if (through && gap && b) { eye.shift([-gap[0], -gap[1], -gap[2]]); through.offset = [0, 0, 0]; through.place = s.place; for (const x of through.bodies.values()) x.due = true; shut(true); renderer.setUniverse(1 - through.uni, 0, undefined, null); renderer.setUniverse(through.uni, 1, undefined, null); }
    present(s, now, { over: through, seen });
    if (b && (was?.place.id !== s.place.id || !from || Math.hypot(from.x - b.x, from.z - b.z) > 4000) && !(seen && gap && gap.every((v) => v === 0))) {
      // One comes in looking toward whatever there is to do, unless that is the way one came.
      const first = percept ? askedFor(s, percept)?.on : undefined, thing = first === undefined ? undefined : s.sim.state.things[first] ?? (() => { const x = bodyOf(s, first); return x ? [x.x, x.y, x.z] as const : undefined; })();
      const q = thing ? { at: thing } : quest as ReturnType<typeof nowLine> | null, back = s.place.exits.find((e) => e.to === was?.place.id)?.at, to = q?.at && back && q.at[0] === back[0] && q.at[2] === back[2] ? undefined : q?.at; eye.behind(to && Math.hypot(to[0] - b.x, to[2] - b.z) > 3000 ? Math.atan2(to[0] - b.x, b.z - to[2]) + 0.2 : b.turn * TURN, canvas.clientHeight > canvas.clientWidth ? 0.3 : 0.19);
    }
    const { wind, weather, tide } = s.place.dials; sound.place({ wind, sea: s.place.ground.sea > -100_000 && (tide > 0 || s.place.ground.base.some((y, i) => i % 7 === 0 && y < s.place.ground.sea - 600)), weather });
    const r = o.run;
    if (r && r.ticks > 0) await new Promise<void>((done) => { catching = { log: r.log, ticks: r.ticks, at: 0, i: 0, done }; if (document.hidden) hurry(); });
    // The ground is on the screen before anyone is told that this is the place.
    await new Promise<void>((done) => { const n = ++visits; let left = 2; const wait = (): void => { if (--left <= 0 || n !== visits) done(); else requestAnimationFrame(wait); }; requestAnimationFrame(wait); setTimeout(done, 1200); });
  }

  const pane: WalkPane = {
    el, get session() { return session; }, get along() { return along(); },
    pulse() { if (!along() || catching) return; beaten = performance.now(); if (!asleep) steer(beaten); run(1); },
    show() { asleep = false; drawnCloud = null; due = true; for (let i = 0; i < 16; i++) { renderer.setUniverse(i, i === (scene?.uni ?? 0) ? 1 : 0, undefined, null); renderer.setWeather(null, i); } if (door) { shut(); } last = performance.now(); light = null; },
    hide() { asleep = true; letGo(); holding = false; push.x = 0; push.z = 0; spoken = null; renderer.setMark(null); },
    refresh() {
      const s = session; if (!s || catching || crossing || along() || s.changed || standing(app.u) === saw || app.u !== s.u) return;
      // Somebody else has added to this universe, or you listen to somebody else now: the same spot, as it now is.
      const b = bodyOf(s); void arrive({ as: s.who, ...(b ? { at: [b.x, b.y, b.z] as const } : {}), ...(s.world.through === null ? {} : { through: s.world.through }) }).catch(ui.wrong);
    },
    onEvents(fn) { ears.add(fn); return () => { ears.delete(fn); }; },
    now() { const s = session; return s ? { place: s.place, states: statesOf(s), hour: Math.round(hourOf(s, 1)) } : null; },
    onPoint(fn) { points.add(fn); return () => { points.delete(fn); }; },
    offerAlso(fn) { rows.add(fn); return () => { rows.delete(fn); }; },
    lend(g) { letGo(); grip = g; for (const b of scene?.bodies.values() ?? []) b.due = true; },
    stance() { const s = session, b = s && bodyOf(s); return b ? { at: [b.x, b.y, b.z], yaw: eye.yaw } : null; },
    cardAlso(fn) { more.add(fn); return () => { more.delete(fn); }; },
    say(who, text) { speak(who, text, true); },
    arrive, keep, inspect, dispute, openRift,
    frame(now) {
      const s = session; if (!s || !scene) return;
      const dt = clamp((now - last) / 1000, 0, (MOST * TICK) / 1000); last = now;
      if (catching) { const until = performance.now() + 12; while (catching && performance.now() < until) run(1); }
      // What a sheet covers waits for whoever is reading it, and nobody is anywhere while they are between two places.
      else if (along()) owed = clamp(now - beaten, 0, TICK * 0.999);
      else if (!opening && !(phone() && sheeted())) { steer(now); owed = Math.min(owed + dt * 1000, MOST * TICK); while (owed >= TICK) { owed -= TICK; const was = session; run(1); if (session !== was) { owed = 0; break; } } }
      if (session) { work(now, scene.rest ? 9 : 5); suit(session, now); tend(session, now); if (worn.size > 0 && now - wornAt > 4000 && !scene.rest && !next && scene.uni === 0) { wornAt = now; if (wear(scene.place, worn, scene.painting)) { scene.under?.again(worn.keys()); due = true; } worn.clear(); } }
      resting(now); showStick(); draw(now, catching ? 1 : owed / TICK, dt); if (session) controls(session, now);
    },
    step(n) { live(); steer(performance.now()); run(n); owed = 0; if (session) sense(session); },
    hash: () => live().sim.hash(),
    info() {
      const s = session, b = s && bodyOf(s), sc = scene; if (!s || !b) return {};
      return {
        place: s.place.id, who: s.who, tick: s.sim.state.tick, clock: s.sim.clock, at: [b.x, b.y, b.z], act: b.act, now: quest?.text ?? '', offers: percept?.offers.map((o) => ({ deed: o.deed, on: o.on, name: o.name, ready: o.ready })) ?? [], big: big ? `${big.deed} ${big.on ?? ''}` : null,
        firstSplats: Math.round(first), arrived: Math.round(arrived), painted: sc ? !sc.rest && !next : false, density: sc?.density ?? 0, bodies: sc?.bodies.size ?? 0, splats: stats?.splats ?? 0, drawn: stats?.drawn ?? 0, frame: Math.round((stats?.ms ?? 0) * 10) / 10, sort: Math.round((stats?.sortMs ?? 0) * 10) / 10, door: door ? { to: door.to, place: door.place, ready: !door.scene.rest } : null,
        others: ghosts.map((g) => { const x = sc?.bodies.get('+run:' + g.commit.id); return { name: g.name, commit: g.commit.id, at: x ? [x.x, x.y, x.z] : null }; }), log: s.sim.log.length, changed: s.changed, eye: cam ? { eye: cam.eye.map((v) => Math.round(v * 100) / 100), yaw: Math.round(eye.yaw * 100) / 100, back: Math.round(eye.near * 100) / 100 } : null, catching: catching !== null, walkers: s instanceof Walk ? s.walkers.map(({ name, who, you, here, why, behind }) => ({ name, who, you, here, why, behind })) : null, held: grip ? (({ id, form, at, turn }) => ({ id, form, at, turn }))(grip.what()) : null,
      };
    },
  };
  return pane;
}
