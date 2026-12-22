/** Walk: the place itself, and everything that can be done in it. */
import type { Cloud, Vec3 } from '../splat/cloud.js';
import { seaPose, skyPose, weatherPose } from '../splat/grown.js';
import type { Underfoot } from '../splat/grown.js';
import { addBody, handOf, keyOf, lampsOf, lightOf, mouthOf, overOf, paintPlace, pose, removeBody, repaint, underfoot, wear } from '../splat/paint.js';
import type { Painting } from '../splat/paint.js';
import { condense, underwater } from '../splat/renderer.js';
import type { Camera, Light, ObjectState } from '../splat/renderer.js';
import { Refusal } from '../src/bytes.js';
import type { Why } from '../src/codex.js';
import type { Landed, Session } from '../src/engine.js';
import { cellAt, middle, nearest, open, outline, seaAt, weightOf } from '../src/ground.js';
import { nowLine, threads } from '../src/quests.js';
import { stage } from '../src/replay.js';
import { beingOf, visitorId } from '../src/sim.js';
import type { Act, Being, CastMember, Commit, Fact, Hex, Id, Intent, Offer, Percept, Place, Pubkey, Sim, SimBeing, SimEvent, Site, UniverseId, V3, Val } from '../src/types.js';
import { FORM, TICKS, isRef } from '../src/vocab.js';
import type { App, Arrival, Pane, Quality } from './app.js';
import type { Child } from './ui.js';

export interface WalkPane extends Pane {
  /** The run under way. App.session is this. */
  readonly session: Session | null;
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
  behind(turn: number): void { this.yaw = turn; this.pitch = 0.22; this.pivot = null; this.lift = 0; }
  /** Comes round slowly to face something, unless a hand has turned it since. */
  toFace(yaw: number, dt: number): void { this.yaw += clamp(off(yaw, this.yaw) * 1.7, -0.75, 0.75) * dt; }
  /** Everything was moved by this much: the picture is to stay as it was. */
  shift(by: Vec3): void { if (this.pivot) this.pivot = [this.pivot[0] + by[0], this.pivot[1] + by[1], this.pivot[2] + by[2]]; }
  follow(o: { readonly feet: Vec3; readonly up: number; /** Which way they are going. */ readonly going: number | null; readonly pace: number; readonly indoors: boolean; readonly aside: number; readonly fov: number; readonly dt: number; readonly now: number }, land: Solid): Camera {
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
    return { eye: [eye[0] + side[0] * s, eye[1], eye[2] + side[2] * s], at: [p[0] + side[0] * s, p[1] + this.lift * 0.35, p[2] + side[2] * s], fov: o.fov };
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
interface Touch { readonly id: number; readonly x0: number; readonly y0: number; readonly at: number; x: number; y: number; far: number; kind: 'stick' | 'look' | 'pinch' | 'done' }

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

  const live = (): Session => { if (!session) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.'); return session; };
  const bodyOf = (s: Session, id: Id = s.who): SimBeing | undefined => s.sim.state.beings.find((b) => b.id === id);
  const words = (): ReturnType<typeof plv.words> => plv.words(live().u);
  const nameOf = (id: Id): string => { const s = live(), w = s.place.beings.find((b) => b.id === id) ?? s.place.sites.find((x) => x.id === id); return id === me ? 'you' : w?.name || s.place.exits.find((e) => e.to === id)?.name || s.sim.cast.find((c) => c.who === id)?.name || words().name(id); };
  const slot = (u: UniverseId, place: Id): string => `${u}|${place}`;
  const remember = (u: UniverseId, on: Onward): void => { onwards.set(slot(u, on.place), on); const mine = on.cast.find((c) => c.who === me); if (mine) luggage = mine; };

  /** A session for where the app now points, with everyone where they were left, and the visitor with what they had. */
  function begin(o: Arrival): Session {
    const { u, place } = app, had = o.fresh ? undefined : onwards.get(slot(u, place)), was = session, as = o.as ?? had?.as ?? me;
    const look = { place, as, ...(o.through === undefined ? {} : { through: o.through }), ...(o.year === undefined ? {} : { year: o.year }) };
    // The clock of a universe goes on, whichever of its places one is in.
    const clock = o.fresh ? 0 : Math.max(had?.clock ?? 0, was && (was.u === u || was.place.id === place) ? was.sim.state.tick : 0);
    const mine = as === me && !o.fresh ? luggage : null, name = plv.who(key).name;
    const them = had?.cast.find((c) => c.who === as) ?? null, others = (had?.cast ?? []).filter((c) => c.who !== as && c.driver === 'rule');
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
      if (!catching && s === session && s.full) { app.keep(); ui.tell('That was a long walk. It is kept, and you go on from here.', { tone: 'good' }); }
    }
  };
  /** A page that is put away must not lose the part of a run it had not come back to yet. */
  const hurry = (): void => { while (catching && session) once(session); };
  for (const e of ['visibilitychange', 'pagehide']) window.addEventListener(e, () => { if (document.hidden || e === 'pagehide') hurry(); }, { capture: true });

  /** Notes where everyone is, so that what is drawn can pass smoothly from the last tick to this one. */
  function snap(s: Session, still = false): void {
    const { state } = s.sim, mine = bodyOf(s), slow = s.place.dials.light > 0, had = new Set(tracks.keys());
    for (const b of state.beings) {
      had.delete(b.id);
      const p = slow && b.id !== s.who && mine ? s.sim.seen(b.id, mine.x, mine.z) : b, t = tracks.get(b.id);
      if (!p) { if (t) t.seen = false; continue; }
      const x = m(p.x), y = m(p.y), z = m(p.z), a = p.turn * TURN, ago = 'ago' in p ? p.ago : 0, jump = !t || still || !t.seen || Math.hypot(t.x - x, t.z - z) > 1.2;
      if (!t || jump) { tracks.set(b.id, { x0: x, y0: y, z0: z, a0: a, x, y, z, a, act: p.act, pace: t?.pace ?? 0, ago, seen: true }); continue; }
      t.x0 = t.x; t.y0 = t.y; t.z0 = t.z; t.a0 = t.a; t.x = x; t.y = y; t.z = z; t.a = a; t.act = p.act; t.ago = ago;
      t.pace = mix(t.pace, Math.hypot(x - t.x0, z - t.z0) * TICKS, 0.4);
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
  /** Lays out a place to be painted, the ground at once and the rest as there is time. */
  function lay(place: Place, density: number, o: { readonly into?: Painting; readonly uni?: number; readonly offset?: Vec3; readonly reach?: number; readonly plain?: boolean; readonly states?: Readonly<Record<Id, string>> } = {}): Scene {
    const uni = o.uni ?? 0, rest = paintPlace(place, { density, uni, ...(o.states ? { states: o.states } : {}), ...(o.into ? { into: o.into } : {}) }), first = rest.next();
    due = true;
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
    lampsDue = true;
  }
  /** Bodies the place does not have by itself: the visitor, others who were brought, things made in play. Their keys begin with a plus. */
  function extra(sc: Scene, w: Site | Being, now: number, o: { readonly key?: string; readonly pale?: number; readonly state?: string; readonly at?: number } = {}): Shown {
    const key = o.key ?? '+' + w.id, had = sc.bodies.get(key); if (had) return had;
    addBody(sc.painting, sc.place, w, { key, density: isSite(w) ? sc.density : 1, uni: sc.uni, ...(o.pale === undefined ? {} : { pale: o.pale }), ...(o.state === undefined ? {} : { state: o.state }) }); due = true;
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
      if (haunt(s, sc, now)) continue;
      return;
    } while (performance.now() < until);
  }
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
  let within = false, spot: { readonly at: Vec3; readonly until: Id | null } | null = null, soonest: { name: string; on: Id; from: number } | null = null, quest: ReturnType<typeof nowLine> | null = null, asked = false;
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
    const q = whither(s, nowLine(percept.quests)); if (q.text !== quest?.text) asked = false; quest = q;
  }
  /** Brings the things of the place up to date with the run: where they are, what state they are in, how many stand behind them. */
  function look(s: Session): void {
    const sc = scene, mine = bodyOf(s); if (!sc || !mine || sc.place !== s.place) return;
    const now = performance.now(), hands = new Map<Id, Id>(); for (const b of s.sim.state.beings) for (const c of b.carries) hands.set(c, b.id);
    const stand = new Set<Id>();
    for (const b of sc.bodies.values()) {
      if (b.key === '+' + raised?.site.id) continue;
      if (!isSite(b.w) || b.w.side?.out || b.key.startsWith('+run')) { if (!isSite(b.w)) { const state = stateOf(s, b.w); if (state !== b.state && !b.key.startsWith('+')) again(sc, b, state); } else if (b.w.side?.out) named(s, b, b.w); continue; }
      const { id } = b.w, seen = s.sim.seen(id, mine.x, mine.z), hand = hands.get(id) ?? null; stand.add(id);
      if (hand !== b.held) { b.held = hand; b.due = true; }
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
      const thin = here ? hides(b, drawn.height, p, at, feet, b.w.id === s.who) : 0; if (Math.abs(thin - b.thin) > 0.004) { b.thin = mix(b.thin, thin, toward(dt, 0.16)); b.due = true; }
      const marked = on !== null && b.w.id === on && !(isSite(b.w) && b.w.side?.out);
      if (!b.due && !b.lively && come >= 1 && going >= 1 && !marked) continue;
      b.due = marked;
      const c = come < 1 || going < 1 ? (calm ? { dissolve: 1 - Math.min(come, going), focus: b.drawn / 1000, glow: 0 } : condense(Math.min(come, going), b.drawn / 1000)) : { dissolve: 0, focus: b.drawn / 1000, glow: isSite(b.w) && mouthOf(b.w.form, [1, 1, 1]) ? 0.3 : 0 };
      const side = isSite(b.w) && b.w.side && b.w.side.of > 1 ? beat(t, b.w.side.out === true) : 0;
      pose(r, drawn, { ...p, act, t, speed, focus: c.focus ?? 1, dissolve: Math.max(c.dissolve ?? 0, 1 - (1 - side) * (1 - b.thin)), glow: c.glow ?? 0, highlight: marked ? (calm ? 0.16 : 0.13 + 0.07 * Math.sin(t * 2.2)) : 0, holds: here && being && holders.has(b.w.id), ...(isSite(b.w) && b.w.side?.out ? { ghost: 0.3 } : {}) });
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
    const going = b && b.act === 'walk' && mine.pace > 0.3 ? at.turn : null, sheet = document.getElementById('frame')?.classList.contains('has-sheet') === true && wide >= 700, fov = tallScreen ? 1.12 : 0.88;
    // Taken somewhere to do a thing, one is turned to look at it: past oneself, or through it when it is a door.
    // A thumb that rests on the glass is still looking: the eye does not turn back under it.
    if ([...touches.values()].some((c) => c.kind === 'look' && c.far > 5)) eye.touched = Math.max(eye.touched, now);
    regard = Math.max(0, regard - dt); if (now - eye.touched < 400 || b?.act === 'walk') regard = 0;
    const what = regard > 0 && !ui.reducedMotion && big?.on !== undefined ? s.place.sites.find((w) => w.id === big?.on && !w.side?.out) : undefined;
    if (what) {
      const far = Math.max(0.3, Math.hypot(m(what.at[0]) - at.x, m(what.at[2]) - at.z)), to = Math.atan2(m(what.at[0]) - at.x, at.z - m(what.at[2])), axis = what.turn * TURN;
      eye.toFace(far > 9 ? to : mouthOf(what.form, [1, 1, 1]) ? (Math.cos(off(axis, eye.yaw)) >= 0 ? axis : axis + Math.PI) : to + clamp(0.8 / far, 0, 0.45) * (off(to, eye.yaw) > 0 ? -1 : 1), dt);
    }
    cam = eye.follow({ feet: [at.x, at.y, at.z], up: b?.act === 'fallen' ? 0.7 : 1.42, going, pace: mine.pace, indoors: within, aside: sheet ? Math.tan(fov / 2) * (wide / high) * clamp(230 / (wide / 2), 0, 0.5) : 0, fov, dt, now }, solid(s, dry ? -Infinity : m(seaMm)));
    if (door) passing(s, door, now, dt);
    // The light.
    const hour = hourOf(s, k); if (!light || lampsDue || now - hourAt > 400) { light = lightOf(s.place, hour, lampsOf(s.place, Object.fromEntries([...sc.bodies.values()].filter((x) => x.state !== '').map((x) => [x.w.id, x.state])))); hourAt = now; lampsDue = false; }
    const deep = dry ? -1 : m(seaMm) - cam.eye[1], water = s.place.look.water, lit = deep > 0 ? underwater(light, deep, [water[0] / 255, water[1] / 255, water[2] / 255]) : light;
    // The land, and everyone on it.
    const on = calling(); drawLand(sc, cam.eye, seaMm, t); drawBodies(sc, s, now, t, k, dt, cam.eye, on);
    if (door) { drawLand(door.scene, cam.eye, door.scene.place.ground.sea, t); drawBodies(door.scene, s, now, t, k, dt, cam.eye, null); }
    shades(s, sc, now, t, k);
    if (sc.under?.follow([cam.eye[0], cam.eye[1], cam.eye[2]], (obj, o) => renderer.setObject(obj, o))) due = true;
    renderer.setWeather({ kind: s.place.dials.weather, floor: solid(s, 0).floor(cam.eye[0], cam.eye[2], at.y), roofs: roofs(s.place) }, sc.uni);
    const to = spot?.at ?? (quest?.at ? [m(quest.at[0]), m(quest.at[1]), m(quest.at[2])] as Vec3 : null), far = to ? Math.hypot(to[0] - at.x, to[2] - at.z) : 0;
    renderer.setMark(to && far > 1.2 ? to : null, spot ? { strength: 0.8 * smooth((far - 1.2) / 2), tall: 2.2 } : { strength: (asked ? 1 : 0.55) * smooth((far - 1.2) / 5), tall: 14 });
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
        const { sim } = stage(plv.store, c.play), who = c.play.cast.find((x) => x.driver !== 'rule') as CastMember, being = sim.place.beings.find((x) => x.id === who.who) ?? beingOf(who, sim.place);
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
    door = { site: near.site.id, to: near.to, place: near.place, scene: sceneOf, at: [at[0] + mouth.at[0], at[1] + mouth.at[1], at[2] + mouth.at[2]], turn: near.site.turn * TURN, half: mouth.half, shape: mouth.shape, light: lightOf(far, h1, lamps), wide: 0 };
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
    if (crossing) return;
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
  let spoken: { readonly who: Id; readonly until: number } | null = null, tagged = '', signs = new Map<Id, HTMLButtonElement>();
  const speak = (who: Id, text: string): void => {
    speech.replaceChildren(h('small', { style: 'margin-bottom:2px' }, cap(nameOf(who))), text); spoken = { who, until: performance.now() + 2600 + text.length * 62 };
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
    const wide = canvas.clientWidth, top = parseFloat(getComputedStyle(document.getElementById('frame') as HTMLElement).getPropertyValue('--now')) || 60, news = document.getElementById('news')?.offsetHeight ?? 0, side = 12, talking = spoken !== null && now < spoken.until;
    if (!talking) spoken = null;
    const p = spoken ? overhead(spoken.who, at) : null, q = p && renderer.project(p);
    if (spoken) { const w = speech.offsetWidth / 2 + side, tall = speech.offsetHeight, seen = q?.shown === true && q.x > -40 && q.x < wide + 40; putAt(speech, seen ? clamp(q.x, w, wide - w) : wide / 2, clamp(seen ? q.y - 4 : canvas.clientHeight * 0.4, top + tall + 10, canvas.clientHeight * 0.62), true); } else putAt(speech, 0, 0, false);
    const above = on !== null && !(spoken && spoken.who === on) && !document.getElementById('frame')?.classList.contains('has-sheet') ? overhead(on, at) : null, r = above && renderer.project(above);
    if (r?.shown && r.x > 10 && r.x < wide - 10 && !spoken) {
      const b = shownFor(on as Id), w = b?.w, need = s.place.dials.firm, n = w && isSite(w) && need > 0 && w.params['mark-of'] === undefined ? sworn(s, w.id).length : null, text = cap(nameOf(on as Id)), small = n === null || (n >= need && !(isSite(w as Site) && (w as Site).side)) ? '' : n === 0 ? 'nobody’s name on it' : `${n} of ${many(need, 'name')}`;
      if (tagged !== text + small) { tagged = text + small; tag.replaceChildren(text, ...(small && FORM.get(w?.form ?? '')?.group !== 'body' ? [h('small', {}, small)] : [])); }
      const half = tag.offsetWidth / 2 + 6; putAt(tag, clamp(r.x, half, wide - half), clamp(r.y, top + 52 + (news > 0 ? news + 8 : 0), canvas.clientHeight - 60), true);
    } else putAt(tag, 0, 0, false);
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
  let big: Offer | null = null, holding = false, begun = false, council = false;
  /** What the big button is about, which is lit a little where it stands. */
  const calling = (): Id | null => (begun && !opening ? big?.on ?? null : null);
  /** Whether an offer is what the present step of a story asks for, going by its words: both what is done and what it is done to. */
  const asks = (o: Offer, step: string): boolean => {
    const words = (t: string): string[] => t.toLowerCase().match(/[a-z']{3,}/g) ?? [], said = new Set(words(step)), about = o.on === undefined ? [] : words(nameOf(o.on)).filter((w) => w !== 'the'), does = words(o.name).filter((w) => !about.includes(w) && w.length > 3);
    const names = about.some((w) => words(o.name).includes(w));
    return (!names || about.some((w) => said.has(w))) && does.some((w) => said.has(w)) && does.filter((w) => said.has(w)).length >= does.length * 0.6;
  };
  const shutQuote = (t: string): string => `“${t}”`;
  async function perform(o: Offer): Promise<void> {
    begun = true;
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
    const sheet = ui.sheet('What can be done here', near.map((on) => h('section', { class: 'part' }, h('h3', {}, on === '' ? 'Here' : cap(nameOf(on))), ...all.filter((o) => (o.on ?? '') === on).flatMap((o) => offerLine(o, () => sheet.close())))));
  }
  /** Whether the present step is done standing here, or nowhere in particular. */
  const there = (b: SimBeing): boolean => !quest || (quest.at ? Math.hypot(quest.at[0] - b.x, quest.at[2] - b.z) < 1300 : quest.on === undefined);
  let onway = false, regard = 0;
  const toQuest = (): void => {
    const s = live(), q = quest, b = bodyOf(s); if (!q || !b) return; asked = true; begun = true;
    const { at } = q; onway = true;
    if (at) want({ do: 'go', to: [Math.round(at[0]), Math.round(at[2])] }); else if (q.on !== undefined) want({ do: 'go', to: q.on });
  };
  function controls(s: Session, now: number): void {
    const p = percept, b = bodyOf(s); if (!p || !b) return;
    const upcoming = p.soon.filter((x) => x.ticks <= 60 * TICKS).sort((x, y) => x.ticks - y.ticks)[0], left = upcoming ? upcoming.ticks - (s.sim.state.tick - p.tick) : 0;
    if (!upcoming) soonest = null; else if (soonest?.name !== upcoming.name || soonest.on !== upcoming.on || left > soonest.from) soonest = { name: upcoming.name, on: upcoming.on, from: Math.max(left, 30 * TICKS) };
    const seconds = Math.max(0, Math.ceil(left / TICKS));
    ui.now(quest ? { text: quest.text, ...(there(b) ? {} : { go: toQuest }), ...(upcoming && soonest ? { soon: { text: `${upcoming.name}: ${nameOf(upcoming.on)}, in ${seconds < 5 ? 'a moment' : `${Math.ceil(seconds / 5) * 5} seconds`}`, left: clamp(left / soonest.from, 0, 1), grave: seconds <= 15 } } : {}) } : null);
    if (onway && b.act !== 'walk' && there(b)) { onway = false; regard = 2.8; }
    if (holding) return;
    // On first coming in there is the world and one line, until a hand is moved.
    if (!begun && now - arrived < 14_000) { ui.offer(null); return; }
    begun = true;
    const d = raised && Math.hypot(raised.site.at[0] - b.x, raised.site.at[2] - b.z) < 9000 ? raised : null;
    if (d) { big = null; ui.offer({ label: `Go through to ${d.site.name}`, note: 'What you have done here is kept.', run: () => cross(d.site.id) }); return; }
    if (b.act === 'fallen' || opening || catching) { big = null; ui.offer(null); return; }
    const ready = p.offers.filter((o) => o.ready), step = quest?.text ?? '', out = (o: Offer): Place['exits'][number] | undefined => s.place.exits.find((e) => e.to === o.on);
    // What the story asks for, then what is at hand, then what undoes something, and the way out only when that is where the story goes.
    const best = ready.find((o) => asks(o, step) && (o.deed !== 'unvouch' || /\b(off|back)\b/i.test(step))) ?? ready.find((o) => quest?.at !== undefined && out(o)?.at === quest.at) ?? ready.find((o) => o.deed !== 'unvouch' && !out(o)) ?? ready[0] ?? p.offers.find((o) => o.need !== undefined) ?? null, rest = p.offers.length - 1;
    big = best; if (!best) { ui.offer(null); return; }
    const under = b.act === 'deed' && b.deed === best.deed && b.on === (best.on ?? null);
    ui.offer({ label: best.name, note: !best.ready ? best.need ?? 'Not now.' : best.side ? shutQuote(best.side.says) : best.why, ready: best.ready, run: () => (under ? undefined : perform(best)), ...(rest > 0 ? { more: { label: `${rest} more`, run: everything } } : {}) });
  }

  // ── what is heard ──
  const byMe = (s: Session, id: Id, reach: number): boolean => { const b = bodyOf(s), o = bodyOf(s, id) ?? null, t = s.sim.state.things[id], x = o?.x ?? t?.[0], z = o?.z ?? t?.[2]; return b !== undefined && x !== undefined && z !== undefined && Math.hypot(x - b.x, z - b.z) < reach * 1000; };
  function hear(s: Session, es: readonly SimEvent[]): void {
    const lines: string[] = [], turns: NonNullable<SimEvent['world']>[] = []; let no = false;
    for (const e of es) {
      const mine = e.who === s.who, text = e.text ?? '';
      if (e.kind === 'said') { if (mine) lines.push(text); else if (e.on === s.who || byMe(s, e.who, 9)) speak(e.who, text); continue; }
      if (!mine) { if (e.kind === 'changed' && text && byMe(s, e.who, 60)) lines.push(cap(text)); continue; }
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
    if (w.act === 'branch') hold(w.on);
    else if (w.act === 'cross') void cross(w.on).catch(ui.wrong);
    else if (w.act === 'converge') together(w.on);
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
    const from = d.to, p = plv.preview(s.u, from), w = plv.words(s.u), allowed = new Set<string>(), said = (f: Fact): string => w.claim(f), plain = (f: Fact): boolean => f.p !== 'worn' && f.p !== 'leads-to', gained = p.gained.filter(plain), lost = p.lost.filter((x) => plain(x.fact)), some = (title: string, kind: string, xs: readonly string[]): HTMLElement | null => (xs.length === 0 ? null : h('details', { class: 'part', open: xs.length <= 4 }, h('summary', {}, title), h('ul', { class: 'list' }, ...xs.slice(0, 40).map((x) => h('li', { class: kind }, x)), xs.length > 40 ? h('li', { class: 'meta' }, `And ${xs.length - 40} more.`) : null)));
    const sheet = ui.sheet('Bring the two together', [
      h('p', { class: 'lede' }, p.turns.length > 0 ? p.turns.join(' ') : `${plv.card(from).name} comes into ${plv.card(s.u).name}, and both pasts are kept.`),
      p.asks.length > 0 ? h('section', { class: 'part' }, h('h3', {}, 'It would also change what this world was founded on'), h('p', { class: 'note' }, 'None of these happens unless you allow it.'), ...p.asks.map((a) => { const box = h('input', { type: 'checkbox', onchange: () => { if (box.checked) allowed.add(a.dot); else allowed.delete(a.dot); } }); return h('label', { class: 'row' }, box, h('span', {}, `Allow: ${a.says}`)); })) : null,
      some(`${many(p.opened.length, 'thing')} would be told two ways`, 'open', p.opened.map((x) => x.says)), some(`${many(p.healed.length, 'dispute')} would be over`, 'heal', p.healed.map((x) => x.says)),
      some(`${many(gained.length, 'claim')} would come in`, 'gain', gained.map(said)), some(`${many(lost.length, 'claim')} would no longer hold`, 'loss', lost.map((x) => said(x.fact))),
      gained.length + lost.length + p.opened.length + p.healed.length === 0 ? h('p', { class: 'note' }, p.turns.length > 0 ? 'Nothing else changes, but for the paths that feet have worn.' : 'They say the same things. What comes over is who said them, and the paths that feet have worn.') : null,
    ], { foot: [ui.button('Bring them together', () => { sheet.close(); const r = plv.converge(s.u, from, allowed.size > 0 ? { ratify: [...allowed] } : {}); remember(r.u, s.onward()); sound.play('settle'); app.land(r, `The two are one. ${p.opened.length > 0 ? 'What they disagree about stands side by side.' : 'They agree about everything.'}`); }, { kind: 'main' }), ui.button('Not yet', () => sheet.close(), { kind: 'quiet' })] });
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
  const letGo = (): void => { for (const c of touches.values()) if (canvas.hasPointerCapture(c.id)) canvas.releasePointerCapture(c.id); touches.clear(); keys.clear(); pair = null; ui.stick(null); };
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
    const s = session, sc = scene; if (!s || !sc) return; begun = true;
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
    const now = e.timeStamp, base = { id: e.pointerId, x0: e.offsetX, y0: e.offsetY, x: e.offsetX, y: e.offsetY, at: now, far: 0 };
    if (phone() && sheeted()) { ui.closeSheet(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* It has been lifted already. */ }
    const left = e.pointerType !== 'mouse' && e.offsetX < canvas.clientWidth / 2, busy = [...touches.values()].some((c) => c.kind === 'stick');
    const other = [...touches.values()].find((c) => c.far < 14 && now - c.at < 300); if (other && touches.size === 1) pair = { a: other.id, b: e.pointerId, far: Math.hypot(other.x - e.offsetX, other.y - e.offsetY) };
    touches.set(e.pointerId, { ...base, kind: left && !busy ? 'stick' : 'look' });
  });
  canvas.addEventListener('pointermove', (e) => {
    const c = touches.get(e.pointerId); if (!c) return;
    const dx = e.offsetX - c.x, dy = e.offsetY - c.y, now = e.timeStamp; c.x = e.offsetX; c.y = e.offsetY; c.far = Math.max(c.far, Math.hypot(c.x - c.x0, c.y - c.y0));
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
    if (c.kind === 'look' && c.far > 5) { begun = true; const k = e.pointerType === 'mouse' ? 0.0042 : 0.0062; eye.look(dx * k, dy * k * 0.72, now); }
    if (c.kind === 'stick') {
      if (c.far > REST) begun = true;
      // The stick comes along behind a thumb that has gone past its edge, so turning back is felt at once.
      const d = Math.hypot(c.x - c.x0, c.y - c.y0), excess = d - FULL * 1.35; if (excess > 0) { const at = c as { x0: number; y0: number }; at.x0 += ((c.x - c.x0) / d) * excess; at.y0 += ((c.y - c.y0) / d) * excess; }
    }
  });
  const lift = (e: PointerEvent): void => {
    const c = touches.get(e.pointerId); if (!c) return; touches.delete(e.pointerId); if (pair && (pair.a === c.id || pair.b === c.id)) { for (const o of touches.values()) if (o.kind === 'pinch') o.kind = 'done'; pair = null; }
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
    if (e.code in DOWN) { if (reading && e.code.startsWith('Arrow')) return; keys.add(e.code); begun = true; e.preventDefault(); return; }
    if (e.code.startsWith('Shift')) { keys.add(e.code); return; }
    if (reading || e.repeat) return;
    if (e.code === 'KeyE') { e.preventDefault(); document.querySelector<HTMLButtonElement>('#offer .big')?.click(); }
    else if (e.key === 'Escape') { want({ do: 'stop' }); spot = null; }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); });

  // ── cards ──
  /** Words of the world, with the names in them made into links to their cards. */
  const prose = (text: string): Child[] => text.split(/(\[\[[^\][]+\]\])/).map((x): Child => { const got = /^\[\[([^\][|]+)(?:\|([^\][]*))?\]\]$/.exec(x); if (!got) return x; const id = got[1] as string; return h('button', { type: 'button', class: 'name', onclick: () => inspect(id) }, got[2] || nameOf(id)); });
  /** Somebody who speaks here, by name, with the mark of their key unless it is you. */
  const voice = (pub: Pubkey): Child[] => { const w = plv.who(pub); return w.kind === 'you' ? ['you'] : [w.name, ' ', h('span', { class: 'id' }, w.mark)]; };
  const voices = (pubs: readonly Pubkey[]): Child[] => pubs.flatMap((p, i): Child[] => [i === 0 ? null : i === pubs.length - 1 ? ' and ' : ', ', ...voice(p)]);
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

  function card(id: Id): void {
    const s = live(), { u } = s, view = plv.view(u), w = plv.words(u), p = s.perceive(), site = s.place.sites.find((x) => x.id === id && !x.side?.out), others = s.place.sites.filter((x) => x.id === id && x.side?.out), alive = bodyOf(s, id), one = choir(u) <= 1, why = plv.why(u, { entity: id });
    const said = s.world.all(id, 'says').filter((x): x is string => typeof x === 'string'), basics = why.filter((y) => ['kind', 'form', 'stuff', 'state', 'owner', 'lives', 'part-of'].includes(y.fact.p)).slice(0, 3).map((y) => `${w.claim(y.fact)}.`);
    const names = site ? sworn(s, id) : [], need = s.place.dials.firm, speakers = uniqueOf(why.flatMap((y) => y.fact.who)), marker = site?.params['mark-of'] !== undefined;
    const b = bodyOf(s), at = alive ? [alive.x, alive.z] as const : site ? [site.at[0], site.at[2]] as const : null, sees = p.sees.find((x) => x.id === id), far = sees?.far ?? (b && at ? Math.hypot(at[0] - b.x, at[1] - b.z) / 1000 : 0);
    const offers = p.offers.filter((o) => o.on === id && o.deed !== 'look'), dis = p.disputes.find((x) => x.on === id), paradox = dis?.paradox ?? (site?.side && !site.side.paradox.startsWith('passed:') ? site.side.paradox : undefined);
    const tellings = plv.tellings(u), differs = uniqueOf(view.of(id).map((f) => f.in).filter((x): x is Id => x !== undefined)).flatMap((x) => tellings.filter((t) => t.id === x && t.id !== s.world.through)), here = b ? { at: [b.x, b.y, b.z] as const } : {};
    const acts = plv.acts(u, { entity: id }).filter((a) => !inPlace(a) && !(a.act === 'walk' && a.on === s.place.id && a.u === u)), close = (): void => sheet.close();
    const self = id === s.who, whyBox = h('details', { class: 'part' }, h('summary', {}, self ? 'What is said of you here' : 'Why is this here?')); let opened = false;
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
      p.carries.length > 0 && self ? h('p', { class: 'note' }, `You are carrying ${listed(p.carries.map((c) => c.name))}.`) : null,
      sees && sees.ago > 2 * TICKS ? h('p', { class: 'note' }, `What you see of it left it ${Math.round(sees.ago / TICKS)} seconds ago.`) : null,
      others.length > 0 && paradox !== undefined ? h('div', { class: 'pair' }, ...[site, ...others].filter((x): x is Site => x !== undefined).map((x) => h('div', { class: x.side?.out ? 'side out' : 'side' }, h('p', { class: 'says' }, x.side?.says ? shutQuote(x.side.says) : cap(x.name)), h('p', { class: 'meta' }, x.side?.out ? 'The account you are not standing in.' : 'The account you are standing in.', need > 0 && x.names.length > 0 ? ` Sworn to by ${listed(x.names.map(nameOf))}.` : '')))) : null,
      site && need > 0 && !marker ? h('p', { class: names.length >= need ? 'note' : 'note wait' }, names.length === 0 ? `Nobody stands behind it. It takes ${many(need, 'name')} to hold.` : `${cap(listed(names.map(nameOf)))} ${names.length === 1 && names[0] !== me ? 'stands' : 'stand'} behind it: ${names.length} ${names.length === 1 ? 'name' : 'names'} of ${need}. ${names.length >= need ? 'It holds.' : 'It will not hold you.'}`) : null,
      !one && !self ? h('div', { class: 'row' }, ui.focus(s.world.focusOf(id), speakers.length)) : null,
      ...offers.flatMap((o) => offerLine(o, close, others.length > 0 && paradox !== undefined)),
      paradox !== undefined && !offers.some((o) => o.deed === 'settle') ? h('div', { class: 'acts' }, ui.button('Ways to settle it', () => dispute(paradox))) : null,
      far > 4 && at && !self ? h('div', { class: 'acts' }, ui.button('Go there', () => { close(); want({ do: 'go', to: id }); }), h('p', { class: 'need' }, `${Math.round(far)} metres away.`)) : null,
      alive && !self && ['person', 'creature'].includes(s.world.text(id, 'kind')) ? h('div', { class: 'acts' }, ui.button(`Walk as ${nameOf(id)}`, async () => { close(); await app.enter(u, s.place.id, { as: id }); }), h('p', { class: 'need' }, 'You go on as them, with what they carry and what they want.')) : null,
      s.who !== me && (self || id === me) ? h('div', { class: 'acts' }, ui.button('Be yourself again', async () => { close(); await app.enter(u, s.place.id, { as: me, ...here }); })) : null,
      differs.length > 0 || s.world.through !== null ? h('div', { class: 'row' }, ...differs.map((t) => ui.button(`See it as ${t.name} has it`, async () => { close(); await app.enter(u, s.place.id, { as: s.who, through: t.id, ...here }); }, { kind: 'quiet' })), s.world.through !== null ? ui.button('See it as it is', async () => { close(); await app.enter(u, s.place.id, { as: s.who, ...here }); }, { kind: 'quiet' }) : null) : null,
      whyBox,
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
    const sheet = ui.sheet(`Two accounts of ${name}`, [
      told ? h('p', { class: 'note' }, told) : null,
      h('p', { class: 'says' }, quoted ? 'Both cannot be so, and both are sworn to.' : p.says),
      facts.length > 1 ? h('div', { class: 'pair' }, ...facts.map((f) => { const a = beside(f), x = own(f); return h('div', { class: 'side' }, h('p', { class: 'says' }, x ? shutQuote(x) : `${cap(w.claim(f))}.`), h('p', { class: 'meta' }, 'Said by ', ...voices(f.who), '.', w.years(f.t) ? ` ${cap(w.years(f.t))}.` : ''), a ? h('div', { class: 'acts' }, ...way(a, 'It is so', 'What the others said stays in the history, and can be taken up again.')) : null); })) : null,
      p.held ? h('p', { class: 'note' }, 'Somebody has let this stand: both are kept, against each other, on purpose.') : null,
      rest.length > 0 ? h('section', { class: 'part' }, h('h3', {}, 'Or neither one alone'), h('div', { class: 'acts' }, ...rest.flatMap((a) => way(a, a.label, a.means)))) : acts.length === 0 ? h('p', { class: 'note' }, 'There is nothing to be done about it from here.') : null,
    ]);
  }

  /** A run somebody kept: whose, how long, and whether it comes out as they say when it is done again here. */
  function runCard(id: Hex): void {
    const c = plv.store.commits.get(id), r = c?.play; if (!c || !r) return;
    const mine = c.author === key, who = plv.who(c.author), driver = r.cast.find((x) => x.driver !== 'rule')?.driver ?? c.driver ?? 'person', out = h('div', { class: 'acts', 'aria-live': 'polite' }), u = session?.u ?? app.u;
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
    const on = s.onward(), { through, year } = s.world, r: Landed = s.finish(note), now = performance.now();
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
    if (o.run) { const r = o.run; s = plv.play(r.u, { place: r.place, cast: r.cast, clock: r.clock, year: r.year, ...(r.through === undefined ? {} : { through: r.through }) }); } else s = begin(o);
    session = s; saw = standing(s.u); arrived = now; owed = 0; light = null; percept = null; quest = null; spot = null; spoken = null; soonest = null; big = null; within = false;
    const b = bodyOf(s), gap = over?.offset, seen = over !== null && over.place.id === s.place.id, through = seen && !(scene && scene.uni === 0 && sameLand(scene.place, s.place)) ? over : null;
    if (through && gap && b) { eye.shift([-gap[0], -gap[1], -gap[2]]); through.offset = [0, 0, 0]; through.place = s.place; for (const x of through.bodies.values()) x.due = true; shut(true); renderer.setUniverse(1 - through.uni, 0, undefined, null); renderer.setUniverse(through.uni, 1, undefined, null); }
    present(s, now, { over: through, seen });
    if (b && (was?.place.id !== s.place.id || !from || Math.hypot(from.x - b.x, from.z - b.z) > 4000) && !(seen && gap && gap.every((v) => v === 0))) {
      // One comes in looking toward whatever there is to do, unless that is the way one came.
      const q = quest as ReturnType<typeof nowLine> | null, back = s.place.exits.find((e) => e.to === was?.place.id)?.at, to = q?.at && back && q.at[0] === back[0] && q.at[2] === back[2] ? undefined : q?.at; eye.behind(to && Math.hypot(to[0] - b.x, to[2] - b.z) > 3000 ? Math.atan2(to[0] - b.x, b.z - to[2]) : b.turn * TURN);
    }
    const { wind, weather, tide } = s.place.dials; sound.place({ wind, sea: s.place.ground.sea > -100_000 && (tide > 0 || s.place.ground.base.some((y, i) => i % 7 === 0 && y < s.place.ground.sea - 600)), weather });
    const r = o.run;
    if (r && r.ticks > 0) await new Promise<void>((done) => { catching = { log: r.log, ticks: r.ticks, at: 0, i: 0, done }; if (document.hidden) hurry(); });
    // The ground is on the screen before anyone is told that this is the place.
    await new Promise<void>((done) => { const n = ++visits; let left = 2; const wait = (): void => { if (--left <= 0 || n !== visits) done(); else requestAnimationFrame(wait); }; requestAnimationFrame(wait); setTimeout(done, 1200); });
  }

  const pane: WalkPane = {
    el, get session() { return session; },
    show() { asleep = false; drawnCloud = null; due = true; for (let i = 0; i < 16; i++) { renderer.setUniverse(i, i === (scene?.uni ?? 0) ? 1 : 0, undefined, null); renderer.setWeather(null, i); } if (door) { shut(); } last = performance.now(); light = null; if (session) begun = true; },
    hide() { asleep = true; letGo(); holding = false; push.x = 0; push.z = 0; spoken = null; renderer.setMark(null); },
    refresh() {
      const s = session; if (!s || catching || crossing || s.changed || standing(app.u) === saw || app.u !== s.u) return;
      // Somebody else has added to this universe, or you listen to somebody else now: the same spot, as it now is.
      const b = bodyOf(s); void arrive({ as: s.who, ...(b ? { at: [b.x, b.y, b.z] as const } : {}), ...(s.world.through === null ? {} : { through: s.world.through }) }).catch(ui.wrong);
    },
    onEvents(fn) { ears.add(fn); return () => { ears.delete(fn); }; },
    arrive, keep, inspect, dispute, openRift,
    frame(now) {
      const s = session; if (!s || !scene) return;
      const dt = clamp((now - last) / 1000, 0, (MOST * TICK) / 1000); last = now;
      if (catching) { const until = performance.now() + 12; while (catching && performance.now() < until) run(1); }
      // What a sheet covers waits for whoever is reading it, and nobody is anywhere while they are between two places.
      else if (!opening && !(phone() && sheeted())) { steer(now); owed = Math.min(owed + dt * 1000, MOST * TICK); while (owed >= TICK) { owed -= TICK; const was = session; run(1); if (session !== was) { owed = 0; break; } } }
      if (session) { work(now, scene.rest ? 9 : 5); suit(session, now); tend(session, now); if (worn.size > 0 && now - wornAt > 4000 && !scene.rest && !next && scene.uni === 0) { wornAt = now; if (wear(scene.place, worn, scene.painting)) { scene.under?.again(worn.keys()); due = true; } worn.clear(); } }
      showStick(); draw(now, catching ? 1 : owed / TICK, dt); if (session) controls(session, now);
    },
    step(n) { live(); steer(performance.now()); run(n); owed = 0; if (session) sense(session); },
    hash: () => live().sim.hash(),
    info() {
      const s = session, b = s && bodyOf(s), sc = scene; if (!s || !b) return {};
      return {
        place: s.place.id, who: s.who, tick: s.sim.state.tick, clock: s.sim.clock, at: [b.x, b.y, b.z], act: b.act, now: quest?.text ?? '', offers: percept?.offers.map((o) => ({ deed: o.deed, on: o.on, name: o.name, ready: o.ready })) ?? [], big: big ? `${big.deed} ${big.on ?? ''}` : null,
        firstSplats: Math.round(first), arrived: Math.round(arrived), painted: sc ? !sc.rest && !next : false, density: sc?.density ?? 0, bodies: sc?.bodies.size ?? 0, splats: stats?.splats ?? 0, drawn: stats?.drawn ?? 0, frame: Math.round((stats?.ms ?? 0) * 10) / 10, sort: Math.round((stats?.sortMs ?? 0) * 10) / 10, door: door ? { to: door.to, place: door.place, ready: !door.scene.rest } : null,
        others: ghosts.map((g) => { const x = sc?.bodies.get('+run:' + g.commit.id); return { name: g.name, commit: g.commit.id, at: x ? [x.x, x.y, x.z] : null }; }), log: s.sim.log.length, changed: s.changed, eye: cam ? { eye: cam.eye.map((v) => Math.round(v * 100) / 100), yaw: Math.round(eye.yaw * 100) / 100, back: Math.round(eye.near * 100) / 100 } : null, catching: catching !== null,
      };
    },
  };
  return pane;
}
