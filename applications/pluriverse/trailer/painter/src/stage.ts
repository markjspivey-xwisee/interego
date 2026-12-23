/** A shot, from its JSON to finished frames. Painter, poses, light and renderer are the engine's; what is ours is the camera, and that a picture is made of many. */
import { addBody, addGround, handOf, keyOf, lampsOf, landApart, lightOf, mouthOf, paintPlace, pose, underfoot } from 'PLV/splat/paint.js';
import type { Body, Painting } from 'PLV/splat/paint.js';
import { landHigh, seaPose, skyPose, weatherPose } from 'PLV/splat/grown.js';
import type { Underfoot } from 'PLV/splat/grown.js';
import { SplatRenderer, condense, nightEyes, underwater } from 'PLV/splat/renderer.js';
import type { Light, ObjectState } from 'PLV/splat/renderer.js';
import type { Id, Place } from 'PLV/src/types.js';
import { cellAt } from 'PLV/src/ground.js';
import { FORM } from 'PLV/src/vocab.js';
import { solidOf } from 'PLV/web/eye.js';
import { between } from 'PLV/web/turn.js';
import { Surface, develop, noiseFrom, paint as lay, png } from './paper.js';
import { add, along, clamp, cross, dot, mix, smooth, spread, sub, sway, unit, value } from './path.js';
import type { Ease, Key, Point, V } from './path.js';
import { STEP, TAU, Told, isSite, met, sameBody, walkerOf } from './world.js';
import type { Doing, Stand, Tale, World } from './world.js';

export interface Shot {
  name: string; seconds: number; fps?: number; about?: string;
  world: World;
  /** The Loom, where every universe is an island on a thread, in place of one place. world.pack may then be several. `fine`: how finely an island is painted and how small a cell strokes are gathered in; the page has [.2, .6]. */ loom?: { fine?: [number, number]; /** How much of the threads is there: they grow, as they do when the page opens the Loom. */ threads?: Key<number>[] };
  /** What is done, and when: [tick, intent, who?], ticks from when the world opens; 20 are a second. */ run?: Doing[];
  /** The tick the film begins at. */ from?: number;
  /** How fast the world goes against the film: 1 is life, .5 half as fast. */ pace?: number | Key<number>[];
  /** Whose eyes the light comes to, where light is slow: the walker's, as on the page; the camera's; or everybody as they are. */ seen?: 'walker' | 'camera' | 'all';
  /** Seconds in which most of a change from sketch to firm is over. The page has .55. */ settling?: number;
  camera: Camera; /** What is otherwise in a 9:16 picture. */ vertical?: Partial<Camera>;
  /** The world turned from its own universe through others that have this place. `keys`: 0 is where the shot is, 1 the first of `to`, 2 the next. */ turn?: { to: string[]; keys: Key<number>[]; ease?: Ease };
  walker?: 'shown' | 'hidden' | 'alone'; /** Ids of what is left out of the picture, or all that is in it. Of a thing told two ways, `id~in` is the account the universe holds to and `id~out` the other. */ hide?: Id[]; only?: Id[];
  /** Things that come out of the mist, or go, for the film: id, keys 0..1. The page does this when a thing comes to be. */ gather?: { on: Id | Id[]; keys: Key<number>[]; ease?: Ease }[];
  /** Where a thing is told two ways, both are half there and take turns, as on the page. When one looks at one account of it the page lets that one stand clear and the other nearly go: id, which one ('in' is the one that stands, 'out' the other), keys 0..1. */ account?: { on: Id; side: 'in' | 'out'; keys: Key<number>[]; ease?: Ease }[];
  /** How finely it is painted: 1 is the page at its best. */ density?: number; /** Single bodies painted finer. */ detail?: Record<Id, number>;
  /** How far two strokes that lie nearly alike may change places from moment to moment, in shares of their size. .5 if it is not said. Less keeps small things, as an eye, on top of what they are painted on. */ loosen?: number;
  /** How many metres people are put forward of where they are in the order of painting, at most: 'walker', an id as in the cast, or 'all'. The page has 2.5 for the walker and .45 to 1.3 for others, so that no grass lies over their feet, and then a rail that goes by close before them is behind them; and so is the water they fall into. */ ahead?: Record<Id, number | Key<number>[]>;
  /** Seconds that a thing which is told anew still stands as it was told before, while the new telling comes over it. 0 as in the engine, where the one goes while the other comes, and half-way neither is there. */ keep?: number;
  /** Whoever walks in a skirt keeps their legs behind it. In the engine the open top of a shin comes through the apron at every step, as a dark disc: seen from before and near by it is the darkest spot on them. Their thighs are not drawn and their shins stay a hand behind the hips; the feet then hardly show under the hem. 'bare': the shins are left out too, for a view from the side, where they would stand out behind the cloak. Only for people who walk. */ hem?: boolean | 'bare';
  ground?: { density?: number; /** Metres from the camera's way, and from what it looks at. */ reach?: number };
  light?: { exposure?: number | Key<number>[]; /** Times the engine's own. */ fog?: number | Key<number>[]; wind?: number; glow?: number; glowFrom?: number; glowWide?: number };
  weather?: number; /** Metres: what is nearer the lens is not there. */ nearCut?: number; passes?: number; seed?: number;
}
export interface Camera {
  eye: Key<Point>[]; aim: Key<Point>[]; ease?: Ease; aimEase?: Ease;
  /** Of a 36 mm wide picture; in 9:16, 36 mm high. */ mm?: number | Key<number>[]; roll?: number | Key<number>[];
  /** Metres, or a point to hold sharp. */ focus?: number | Point | Key<number | Point>[]; /** f-number. Absent: everything is sharp. */ stop?: number | Key<number>[];
  sway?: number | { much: number; seed?: number; pace?: number }; /** Degrees the shutter is open. */ shutter?: number;
  /** The camera is kept this far over the ground: metres. */ over?: number;
}
export interface Options { width: number; height: number; vertical: boolean; passes: number; density: number; threads: number; film: boolean; tiny: number; loosen: number }

const LIVELY: ReadonlySet<string> = new Set(['bell', 'mill', 'wheel', 'waterwheel', 'windmill', 'dish', 'mast', 'boat', 'ship', 'rift', 'waystone', 'fire', 'flag', 'banner']);
const COMING = 1.5, GOING = 0.9, PATCH = 3.2; export const RATE = 96, PRE = 48;
const quiet = { setObject: (): void => undefined };
/** One painted body: what it is painted from, and in which universes of the turn it stands. */
interface Painted { id: string; key: string; uni: number; body: Body; stand: Stand; lively: boolean }
/** For each step of the film, what each of the moving parts is told: where it is, and how it looks. */
export const EACH = 19;
/** How far boards come forward of where they are, metres, and whatever is on them with them: they lie a hand above the ground or the water. As web/walk.ts has it. */
const BOARDS = 1.1;

/** Something to draw on, and the engine's renderer in front of it. */
export interface Sheet { paper: Surface; R: SplatRenderer }
export function sheet(o: Options): Sheet {
  let tile: Uint8Array | null = null; const paper = new Surface(o.width, o.height), gl = paper.canvas.getContext('webgl2')!, canvas = paper.canvas as unknown as { getContext: () => unknown };
  canvas.getContext = () => new Proxy(gl as object, { get: (t, k) => (k === 'texImage2D' ? (...a: unknown[]): void => { if (a[2] === 'R8') tile = a[8] as Uint8Array; } : (t as never)[k as never]) });
  const R = new SplatRenderer(paper.canvas, { half: true }); noiseFrom(tile!);
  const changed = paper.changed(); if (changed.length > 0 && process.env.PLV_ANYWAY !== '1') throw new Error(`The engine's shaders have changed since native/film.ispc was written from them: ${changed.map((k) => `${k} is now ${paper.found[k]}`).join(', ')}. Carry the change over and write the new sign in src/paper.ts, or set PLV_ANYWAY=1.`);
  return { paper, R };
}

/** What every shot has, whatever it is of: a camera, bodies whose every pose is known before the first picture, and a picture that is made of many. */
export abstract class Rig {
  /** For looking about only (scout.mjs): the light of another hour, without waiting for it. */ peek: number | null = null;
  readonly R: SplatRenderer; readonly paper: Surface; protected readonly sum: Float32Array; private readonly out16: Uint16Array; protected readonly fps: number; readonly frames: number; readonly notes: string[] = [];
  protected lively: { obj: number }[] = []; protected steps: Float32Array = new Float32Array(0); protected n = 0; protected total = 0;
  protected constructor(readonly shot: Shot, readonly cloud: Painting['cloud'], readonly o: Options, on: Sheet) {
    this.R = on.R; this.paper = on.paper; this.fps = shot.fps ?? 24; this.frames = Math.round(shot.seconds * this.fps); this.sum = new Float32Array(o.width * o.height * 3); this.out16 = new Uint16Array(o.width * o.height * 3);
  }
  get splats(): number { return this.cloud.n; }
  get cam(): Camera { return this.o.vertical && this.shot.vertical ? { ...this.shot.camera, ...this.shot.vertical } : this.shot.camera; }
  /** Where a point of the shot is at a second of it. */ abstract point(p: Point, t: number): V;
  /** The height of the ground there, or null. */ protected abstract low(x: number, z: number): number | null;
  /** Adds up one picture, and says how it was: milliseconds of each part. */ abstract frame(f: number): { ms: number[]; eye: V; at: V };
  eyeAt(t: number): { eye: V; at: V; fovX: number; fovY: number; roll: number; mm: number; focus: number; lens: number } {
    const c = this.cam, { width: w, height: h } = this.o, keys = (k: Key<Point>[]): Key<readonly number[]>[] => k.map((x) => [x[0], this.point(x[1], t), ...(x[2] ? [x[2]] : [])] as Key<readonly number[]>);
    let eye = along(keys(c.eye), t, c.ease ?? 'none') as V, at = along(keys(c.aim), t, c.aimEase ?? c.ease ?? 'none') as V; const mm = value(c.mm, t, 35, c.ease), fov = 2 * Math.atan(18 / mm); let roll = (value(c.roll, t, 0, c.ease) * Math.PI) / 180;
    const sw = typeof c.sway === 'number' ? { much: c.sway } : c.sway; if (sw && sw.much > 0) { const q = sway(t * (('pace' in sw ? sw.pace : 1) ?? 1), ('seed' in sw ? sw.seed : undefined) ?? this.shot.seed ?? 1, sw.much), k = Math.min(1, 35 / mm); const z = unit(sub(at, eye)), x = unit(cross(z, [0, 1, 0])), y = cross(x, z), far = Math.hypot(...sub(at, eye)); eye = add(add(add(eye, x, q.at[0]), y, q.at[1]), z, q.at[2]); at = add(add(add(eye, z, far), x, far * Math.tan(q.yaw * k)), y, far * Math.tan(q.pitch * k)); roll += q.roll * k; }
    const over = c.over ?? 0.12, low = this.low(eye[0], eye[2]); if (over > 0 && low !== null && eye[1] < low + over) { const up = low + over - eye[1]; eye = [eye[0], eye[1] + up, eye[2]]; }
    const wide = w >= h, fovX = wide ? fov : 2 * Math.atan((Math.tan(fov / 2) * w) / h), fovY = wide ? 2 * Math.atan((Math.tan(fov / 2) * h) / w) : fov, z = unit(sub(at, eye));
    const f = c.focus, dist = (q: number | Point): number => (typeof q === 'number' ? q : dot(sub(this.point(q, t), eye), z)); let focus = dot(sub(at, eye), z);
    if (f !== undefined) focus = Array.isArray(f) && Array.isArray(f[0]) ? along((f as Key<number | Point>[]).map((k) => [k[0], [Math.log(Math.max(0.05, dist(k[1])))], ...(k[2] ? [k[2]] : [])] as Key<readonly number[]>), t, 'in-out')[0]! : Math.log(Math.max(0.05, dist(f as number | Point))); else focus = Math.log(Math.max(0.05, focus)); focus = Math.exp(focus);
    const stop = value(c.stop, t, 0); return { eye, at, fovX, fovY, roll, mm, focus, lens: stop > 0 ? mm / stop / 2000 : 0 };
  }
  protected put(j: number, i: number, s: ObjectState | null): void {
    const o = (j * this.n + i) * EACH, a = this.steps; if (!s) { a[o + 12] = 1; a[o + 13] = 0; return; }
    const m = s.m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; for (let k = 0; k < 12; k++) a[o + k] = m[k]!; a[o + 12] = s.dissolve ?? 0; a[o + 13] = s.alpha ?? 1; a[o + 14] = s.glow ?? 0; a[o + 15] = s.highlight ?? 0; a[o + 16] = s.focus ?? 1; a[o + 17] = s.thin ?? 0; a[o + 18] = s.fore ?? 0;
  }
  protected setMoving(j: number): void {
    const { R, steps, n } = this, a = clampI(Math.floor(j), this.total) * n * EACH, b = clampI(Math.floor(j) + 1, this.total) * n * EACH, f = clamp(j - Math.floor(j)), m = new Array<number>(12);
    for (let i = 0; i < n; i++) {
      const p = a + i * EACH, q = b + i * EACH, A = steps[p + 13]!, B = steps[q + 13]!, obj = this.lively[i]!.obj; if (A <= 0 && B <= 0) { R.setObject(obj, { alpha: 0, dissolve: 1 }); continue; }
      const from = A > 0 ? p : q, to = B > 0 ? q : p, v = (k: number): number => steps[from + k]! + (steps[to + k]! - steps[from + k]!) * f; for (let k = 0; k < 12; k++) m[k] = v(k);
      R.setObject(obj, { m, dissolve: v(12), alpha: v(13), glow: v(14), highlight: v(15), focus: v(16), thin: v(17), fore: v(18) });
    }
  }
  /** One of the many pictures: from one point of the lens, at one moment. Added to the others. */
  protected expose(e: ReturnType<Rig['eyeAt']>, a: ReturnType<typeof spread>, i: number, N: number, sec: number, light: Light, nearCut: number, ready: (eye: V) => void): number[] {
    const { R, o } = this, { width: w, height: h } = o, T1 = performance.now();
    const z = unit(sub(e.eye, e.at)), x0 = unit(cross(Math.abs(z[1]) > 0.9999 ? [0, 0, -1] : [0, 1, 0], z)), y0 = cross(z, x0), cr = Math.cos(e.roll), sr = Math.sin(e.roll), x = add([x0[0] * cr, x0[1] * cr, x0[2] * cr], y0, sr), y = add([y0[0] * cr, y0[1] * cr, y0[2] * cr], x0, -sr);
    const lx = o.film ? a.lens[0] * e.lens : 0, ly = o.film ? a.lens[1] * e.lens : 0, eye = add(add(e.eye, x, lx), y, ly), sy = 1 / Math.tan(e.fovY / 2), sx = (sy * h) / w;
    ready(eye);
    R['fit'] = (): void => undefined; R['sort'] = (): void => undefined; R['beyond'] = (): number => R['drawn']; R['look'] = (): void => { R['view'] = { eye, x, y, z, sx, sy, ready: true }; }; R['drawn'] = this.cloud.n; this.paper.calls = []; const at: V = sub(eye, z); R.render({ eye, at, fov: e.fovY }, light, sec);
    const T2 = performance.now(), v = lay(this.paper.calls, { words: R['words'], objects: R['objects'], fore: R['fore'], n: this.cloud.n }, o.film ? { film: 1, tiny: o.tiny, loosen: this.shot.loosen ?? o.loosen, pass: i, soft: 1, nearCut: nearCut, lens: e.lens > 0 ? (e.lens / Math.sqrt(N)) * 1.25 : 0, focusAt: e.focus, shiftX: -(sx * lx) / e.focus + (a.x * 2) / w, shiftY: -(sy * ly) / e.focus + (a.y * 2) / h } : {}, 1 / N, o.film ? GAMMA : 1, this.sum, o.threads);
    return [T2 - T1, ...v];
  }
  /** The picture just added up, as a PNG of 16 bits a colour. */
  picture(f: number, level = 1): Buffer { const L = this.shot.light, t = f / this.fps; develop(this.sum, this.o.width, this.o.height, this.out16, new Float32Array([value(L?.exposure, t, 1) ** (this.o.film ? GAMMA : 1), this.o.film ? GAMMA : 1, this.o.film ? L?.glow ?? 0.22 : 0, L?.glowFrom ?? 0.8, L?.glowWide ?? 0.62])); return png(this.out16, this.o.width, this.o.height, level); }
}

export class Stage extends Rig {
  private readonly painted = new Map<string, Painted>(); private readonly world: number[] = []; private readonly clocks: number[][] = []; private readonly lean: number[] = [];
  private readonly unders: { u: Underfoot; uni: number; patches: Map<number, string> }[] = []; private fine = new Map<string, number>(); private whole: boolean[] = []; private apart: ({ patches: ReadonlySet<string> } | null)[] = [];
  private constructor(shot: Shot, readonly told: Told, readonly tales: Tale[], readonly p: Painting, o: Options, sheet: Sheet) {
    super(shot, p.cloud, o, sheet);
  }

  static async open(shot: Shot, o: Options): Promise<Stage> {
    const told = await Told.open(shot.world), names = [shot.world.universe, ...(shot.turn?.to ?? [])], from = shot.from ?? 0, settling = shot.settling ?? 0.55, density = (shot.density ?? 1) * o.density;
    // The clock first: how the film's time runs in the world's, and in which universe it runs. While the world turns it stands still, as it does on the page.
    const fps = shot.fps ?? 24, total = Math.ceil((shot.seconds + 0.1) * RATE) + 2, world: number[] = [], clocks: number[][] = names.map(() => []), lean: number[] = [], c = names.map(() => 0); let w = 0;
    for (let j = -PRE; j < total; j++) {
      const t = Math.max(0, j / RATE), v = shot.turn ? clamp(value(shot.turn.keys, t, 0, shot.turn.ease ?? 'none'), 0, names.length - 1) : 0, pace = value(shot.pace, t, 1), dt = pace / RATE; world.push(w); lean.push(v); w += dt;
      for (let i = 0; i < names.length; i++) { clocks[i]!.push(c[i]!); if (j >= 0 && Math.abs(v - i) < 1e-4) c[i] += dt * 20; }
    }
    void fps; const tales: Tale[] = []; const need = (i: number): number => Math.ceil(Math.max(...clocks[i]!)) + 4;
    // Whose eyes: for the camera's, its way has to be known, and it may hang on somebody. The walker's eyes are used to find it.
    const first = told.tell(names[0]!, shot.run ?? [], from, need(0), { seen: shot.seen === 'all' ? 'all' : 'walker', settling }); tales.push(first);
    const boot = sheet(o);
    const beat = first.beats[0]!, g = paintPlace(beat.place, { density, states: beat.states }); let r = g.next(); while (!r.done) r = g.next();
    const s = new Stage(shot, told, tales, r.value, o, boot); s.world.push(...world); s.clocks.push(...clocks); s.lean.push(...lean);
    if (shot.seen === 'camera') { const eyes = Array.from({ length: need(0) + 1 }, (_, t) => { const j = Math.max(0, clocks[0]!.findIndex((x) => x >= t)), e = s.eyeAt(Math.max(0, (j - PRE) / RATE)).eye; return [e[0], e[2]] as const; }); const again = await Told.open(shot.world); tales[0] = again.tell(names[0]!, shot.run ?? [], from, need(0), { seen: (t) => eyes[Math.min(t, eyes.length - 1)]!, settling }); }
    for (let i = 1; i < names.length; i++) { const b = tales[0]!.beats[Math.min(tales[0]!.beats.length - 1, Math.floor(clocks[0]![lean.findIndex((v) => v > i - 1 + 1e-4)] ?? 0))]!, me = b.stands.get('+' + tales[0]!.who) ?? b.stands.get(tales[0]!.who)!, hold = told.begin(names[0]!); tales.push(told.tell(names[i]!, [], 0, need(i), { seen: shot.seen === 'all' ? 'all' : 'walker', settling, start: { clock: hold.sim.state.tick + from + Math.floor(clocks[0]!.at(-1)!), at: me.at, carries: [...b.stands.values()].filter((x) => x.held === tales[0]!.who).map((x) => x.w.id), as: tales[0]!.who } })); }
    s.dress(density); s.lay(density); s.R.setCloud(s.cloud); s.total = s.world.length; s.bake(); return s;
  }

  // ── what is painted ──

  /** Which universe of the turn a body of universe i is painted in: the first in which the same body stands. */
  private ownerOf(i: number, key: string): number {
    let at = i, x = this.tales[i]!.beats[0]!.stands.get(key); if (!x) return i;
    while (at > 0) { const a = this.tales[at - 1]!, last = a.beats[at - 1 === 0 ? Math.min(a.beats.length - 1, Math.floor(this.clocks[0]!.at(-1)!)) : 0]!, y = last.stands.get(key); if (!y || !sameBody(y, x, last.place, this.tales[at]!.beats[0]!.place, x.w.id === this.tales[0]!.who)) break; at--; x = y; }
    return at;
  }
  private idOf(i: number, x: Stand): string { return `${x.key}|${this.ownerOf(i, x.key)}|${x.state}|${x.paint}`; }
  private shows(x: Stand): boolean {
    const { shot } = this, me = x.w.id === this.tales[0]!.who; if (me) return (shot.walker ?? 'shown') !== 'hidden'; if (shot.walker === 'alone' && !isSite(x.w)) return false;
    const one = `${x.w.id}~${isSite(x.w) && x.w.side?.out ? 'out' : 'in'}`, named = (l: readonly Id[] | undefined): boolean => l !== undefined && (l.includes(x.w.id) || l.includes(x.key) || l.includes(one));
    return shot.only ? named(shot.only) : !named(shot.hide);
  }
  private dress(density: number): void {
    const { shot, p } = this, fine = (x: Stand): number => { const d = shot.detail?.[x.w.id] ?? this.whose(shot.detail, x.w.id); return d ?? (isSite(x.w) ? density : Math.max(1, density)); };
    const base = new Map(this.tales[0]!.beats[0]!.stands), kept = new Set<string>();
    this.tales.forEach((tale, i) => { for (const b of tale.beats) for (const x of b.stands.values()) {
      if (!this.shows(x)) continue; const id = this.idOf(i, x); if (this.painted.has(id)) continue; const uni = this.ownerOf(i, x.key); if (uni !== i) { /* It is the other's, unless that one never had it so. */ }
      const had = p.bodies.get(x.key), same = uni === 0 && had && base.get(x.key)?.state === x.state && base.get(x.key)?.paint === x.paint && !kept.has(x.key), mouth = isSite(x.w) && mouthOf(x.w.form, [1, 1, 1]) !== null;
      let body: Body, name = x.key;
      if (same && fine(x) === density && !mouth) body = had; else { name = same ? x.key : `${x.key}#${this.painted.size}`; body = addBody(p, b.place, x.w, { key: name, density: mouth ? Math.max(1, fine(x)) : fine(x), uni: 0, ...(x.state === '' ? {} : { state: x.state }) }); }
      if (same) kept.add(x.key); this.painted.set(id, { id, key: name, uni, body, stand: x, lively: true });
    } });
    // Whatever paintPlace painted that is not in the picture goes out of it.
    const used = new Set([...this.painted.values()].map((x) => x.body)); for (const b of p.bodies.values()) if ((b.kind === 'site' || b.kind === 'being') && !used.has(b)) for (const x of b.parts) this.R.setObject(x.obj, { alpha: 0 });
    // A universe that is painted in other colours, or has other weather or another tide, is painted whole beside the first: its ground, its far hills, its sky, its sea.
    const first = this.tales[0]!.beats[0]!.place; this.whole = this.tales.map((t, i) => { const q = t.beats[0]!.place; return i > 0 && (JSON.stringify(q.look) !== JSON.stringify(first.look) || q.dials.weather !== first.dials.weather || q.dials.tide !== first.dials.tide || q.ground.sea !== first.ground.sea); });
    this.tales.forEach((t, i) => { if (!this.whole[i]) return; const q = t.beats[0]!.place, all = q.dials.weather !== 'clear', gen = paintPlace(q, { density, into: p, uni: i, states: t.beats[0]!.states }), before = new Set(p.bodies.keys()); let r = gen.next(); while (!r.done && (all || ![...p.bodies.values()].some((b) => b.uni === i && b.kind === 'site'))) r = gen.next(); for (const [k, b] of p.bodies) if (!before.has(k) && (b.kind === 'site' || b.kind === 'being')) for (const x of b.parts) this.R.setObject(x.obj, { alpha: 0, dissolve: 1 }); });
    this.apart = this.tales.map((t, i) => (i === 0 ? null : this.whole[i] ? { patches: new Set((p.bodies.get(`ground@${i}`)?.parts ?? []).filter((x) => x.name.startsWith('lay')).map((x) => x.name)) } : landApart(first, t.beats[0]!.place)));
    this.tales.forEach((t, i) => { const a = this.apart[i]; if (i > 0 && !a) this.notes.push(`${t.name}: its ground is not laid out like the first one's, so the ground does not turn.`); if (a && !this.whole[i] && a.patches.size > 0) addGround(p, t.beats[0]!.place, a.patches, { key: `ground@${i}`, density }); });
    const l = this.tales.map((t) => t.beats.some((b) => b.late)); if (l[0] && shot.walker !== 'hidden') { const b = this.tales[0]!.beats[0]!, x = b.stands.get('+' + this.tales[0]!.who) ?? b.stands.get(this.tales[0]!.who); if (x) { const body = addBody(p, b.place, x.w, { key: '+late', density: Math.max(1, density) }); this.painted.set('+late', { id: '+late', key: '+late', uni: 0, body, stand: x, lively: true }); } }
  }
  /** What a list by person says of this one: the walker is `walker`, a visitor of the cast is written `voice:...`. */
  private whose<T>(list: Record<Id, T> | undefined, id: Id): T | undefined { return !list ? undefined : id === this.tales[0]!.who ? list['walker'] : Object.entries(list).find(([k]) => k.startsWith('voice:') && walkerOf(k) === id)?.[1]; }
  /** Fine ground where the camera comes near it: laid once and left, so that none of it comes or goes while one looks. */
  private lay(density: number): void {
    const { shot, p } = this, reach = shot.ground?.reach ?? 20, d = (shot.ground?.density ?? 2) * Math.min(1, this.o.density * 1.0), place = this.tales[0]!.beats[0]!.place; void density; if (reach <= 0 || place.ground.n === 0) return;
    const near = new Map<string, number>(), half = (place.ground.n * place.ground.cell) / 2000;
    for (let f = 0; f <= this.frames; f += 4) {
      const e = this.eyeAt(f / this.fps), look = unit(sub(e.at, e.eye)), h = e.eye[1] - (landHigh(place, e.eye[0], e.eye[2]) ?? 0), i0 = Math.floor(e.eye[0] / PATCH), j0 = Math.floor(e.eye[2] / PATCH), R = Math.ceil(reach / PATCH);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const x = (i0 + i + 0.5) * PATCH, z = (j0 + j + 0.5) * PATCH, dx = x - e.eye[0], dz = z - e.eye[2], far = Math.hypot(dx, dz, h * 0.7); if (Math.abs(x) > half || Math.abs(z) > half) continue;
        const ahead = dx * look[0] + dz * look[2]; if (ahead < -PATCH * 1.5) continue; const wide = Math.tan(e.fovX / 2) * 1.25 * Math.max(0, ahead) + PATCH * 1.6; if (Math.abs(dx * look[2] - dz * look[0]) > wide * Math.hypot(look[0], look[2]) + 2) continue;
        const k = `${i0 + i},${j0 + j}`; near.set(k, Math.min(near.get(k) ?? 1e9, far));
      }
    }
    if (near.size === 0) return; for (const [k, far] of near) { const a = smooth((reach - far) / (reach * 0.22)); if (a > 0.02) this.fine.set(k, a); }
    const blocks = new Set<string>(); for (const k of this.fine.keys()) { const [i, j] = k.split(',').map(Number) as [number, number]; blocks.add(`${Math.floor((i + 2) / 5)},${Math.floor((j + 2) / 5)}`); }
    this.tales.forEach((t, u) => { const patches = this.apart[u]?.patches; if (u > 0 && !patches?.size) return; for (const b of blocks) {
      const [a, c] = b.split(',').map(Number) as [number, number]; if (u > 0) { let any = false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (patches!.has(`lay${a * 5 + i},${c * 5 + j}`)) any = true; if (!any) continue; }
      const under = underfoot(p, t.beats[0]!.place, { density: d }); if (!under) continue; const x = (a * 5 + 0.5) * PATCH, z = (c * 5 + 0.5) * PATCH, had = new Map<number, string>();
      under.follow([x, (landHigh(t.beats[0]!.place, x, z) ?? 0) + 1, z], (obj, _o, patch) => { if (under.objects.includes(obj)) had.set(obj, patch); }, 25); this.unders.push({ u: under, uni: u, patches: had });
    } });
  }

  // ── every pose of the film, before the first picture ──

  private bake(): void {
    const { R, p } = this, get = new Map<number, ObjectState>(), rec = { setObject: (obj: number, s: ObjectState): void => { get.set(obj, { ...get.get(obj), ...s }); } }, total = this.world.length, born = new Map<string, number>(), gone = new Map<string, number>(), was = new Map<string, Stand>();
    const byKey = new Map<string, Painted[]>(); for (const x of this.painted.values()) { const k = x.stand.key; byKey.set(k, [...(byKey.get(k) ?? []), x]); }
    const objs: number[] = []; for (const x of this.painted.values()) for (const q of x.body.parts) objs.push(q.obj); this.lively = objs.map((obj) => ({ obj })); this.n = objs.length; this.steps = new Float32Array(total * objs.length * EACH); const at = new Map(objs.map((o, i) => [o, i]));
    const ids = this.tales.map((t, i) => { const m = new Map<Stand, string>(); void t; return (x: Stand): string => { const v = m.get(x); if (v) return v; const id = this.idOf(i, x); m.set(x, id); return id; }; }), share = new Map<string, number>(), start = p.cloud.n; void start;
    const gathers = (this.shot.gather ?? []).map((g) => ({ on: new Set((Array.isArray(g.on) ? g.on : [g.on]).map((id) => (id === 'walker' ? this.tales[0]!.who : id))), g }));
    for (let j = 0; j < total; j++) {
      const v = this.lean[j]!, i0 = Math.min(this.tales.length - 1, Math.floor(v + 1e-6)), i1 = Math.min(this.tales.length - 1, i0 + 1), s = v - i0 < 1e-4 ? 0 : v - i0, t = this.world[j]! + (this.shot.from ?? 0) / 20, film = Math.max(0, (j - PRE) / RATE);
      const here = [...this.poses(i0, j)], there = s > 0 ? this.poses(i1, j) : null, want = new Map<string, { x: Stand; weight: number; focus: number; thin: number; pace: number; pos: V; turn: number; whole: number }>();
      for (const [x, q] of here) { const id = ids[i0]!(x); want.set(id, { x, weight: 1 - s, focus: x.focus, thin: x.thin, whole: x.whole, pace: q.pace, pos: q.pos, turn: q.turn }); }
      if (there) for (const [x, q] of there) { const id = ids[i1]!(x), a = want.get(id), k = smooth(s); if (a) { a.weight = 1; a.focus = mix(a.focus, x.focus, s); a.thin = mix(a.thin, x.thin, s); a.whole = mix(a.whole, x.whole, s); a.pos = [mix(a.pos[0], q.pos[0], k), mix(a.pos[1], q.pos[1], k), mix(a.pos[2], q.pos[2], k)]; a.turn += off(q.turn, a.turn) * k; } else want.set(id, { x, weight: s, focus: x.focus, thin: x.thin, whole: x.whole, pace: q.pace, pos: q.pos, turn: q.turn }); }
      const feet = [...here].find(([x]) => x.w.id === this.tales[0]!.who)?.[1].pos ?? this.walkerAt(i0, j), eye = this.eyeAt(film).eye, ground = this.beat(i0, j).place, walls = this.walls(ground);
      const holders = this.beat(i0, j).holders, order = [...this.painted.values()].filter((x) => x.id !== '+late').sort((a, b) => Number(a.stand.held !== null) - Number(b.stand.held !== null));
      for (const x of order) {
        const w = want.get(x.id), key = x.stand.key; let k = 1, body = w;
        if (w) { was.set(x.id, w.x); if (!share.has(x.id) && j > 0 && s === 0 && v === this.lean[j - 1]) { const twin = byKey.get(key)!.some((y) => y !== x && share.has(y.id)); born.set(x.id, twin ? -film - 1e-6 : film); } share.set(x.id, film); gone.delete(x.id);
          const b = born.get(x.id); if (b !== undefined) k = b < 0 || Object.is(b, -0) ? clamp((film + b) / 0.25) : clamp((film - b) / COMING); }
        else { const last = was.get(x.id); if (last && s === 0 && !gone.has(x.id) && share.get(x.id) !== undefined && Number.isInteger(v)) { /* What the turn itself took away is away already; only what goes while the world stands still fades. */ if (v !== this.lean[Math.max(0, j - 1)]) gone.set(x.id, -1e9); else gone.set(x.id, film); } const g = gone.get(x.id), twin = byKey.get(key)!.some((y) => y !== x && want.has(y.id)); k = g === undefined ? 0 : 1 - clamp((film - g - (this.shot.keep ?? 0)) / (twin ? 0.25 : GOING)); if (k > 0 && last) body = { x: last, weight: 1, focus: last.focus, thin: last.thin, whole: last.whole, pace: 0, pos: [last.x, last.y, last.z], turn: last.turn }; }
        const gather = gathers.find((g) => g.on.has(x.stand.w.id)); let kk = k; if (gather) kk = Math.min(kk, value(gather.g.keys, film, 1, gather.g.ease ?? 'none'));
        if (!body || kk <= 0) { for (const q of x.body.parts) this.put(j, at.get(q.obj)!, null); continue; }
        const y = body.x, two = isSite(y.w) && y.w.side && y.w.side.of > 1 ? y.w.side : null, beat = 0.5 + 0.5 * Math.sin(t * TAU * 0.3), told = two ? (this.shot.account ?? []).find((a) => a.on === y.w.id) : undefined, clear = told ? clamp(value(told.keys, film, 0, told.ease ?? 'none')) : 0, out = two?.out === true;
        // What has its names stands whole, on whichever side it is. Where both accounts stand on one spot, the one that has not makes room for it; and if both have, they take turns.
        const other = two ? [...want.values()].find((z) => z.x !== y && isSite(z.x.w) && z.x.w.side?.paradox === two.paradox && Math.hypot(z.pos[0] - body!.pos[0], z.pos[2] - body!.pos[2]) < 1.5) : undefined, turns = other ? 0.92 * smooth(1.6 * (0.5 + (out ? -0.5 : 0.5) * Math.sin(t * TAU * 0.3)) - 0.3) : 0;
        const side = two ? mix(mix(Math.max(out ? 0.88 - 0.42 * beat : 0.04 + 0.42 * beat, 0.92 * (other?.whole ?? 0)), (other?.whole ?? 0) * turns, body.whole), told && (told.side === 'out') === out ? 0 : 0.9, clear) : 0; let pos = body.pos;
        if (y.held) { const by = [...want.values()].find((h) => h.x.w.id === y.held), hand = by ? this.painted.get([...want.entries()].find((e) => e[1] === by)![0])?.body : null, h0 = hand ? handOf(hand) : null; if (h0) pos = [h0[0], h0[1] - x.body.height * 0.92, h0[2]]; }
        const born1 = born.get(x.id), quick = born1 !== undefined && (born1 < 0 || Object.is(born1, -0)), twinGone = !w && byKey.get(key)!.some((z) => z !== x && want.has(z.id)), c = kk >= 1 ? { dissolve: 0, focus: body.focus / 1000, glow: isSite(y.w) && mouthOf(y.w.form, [1, 1, 1]) ? 0.3 : 0 } : quick || twinGone ? { dissolve: 1 - kk, focus: body.focus / 1000, glow: 0 } : condense(kk, body.focus / 1000);
        pose(rec, x.body, { x: pos[0], y: pos[1], z: pos[2], turn: body.turn, act: y.act, t, speed: body.pace, focus: c.focus ?? 1, dissolve: Math.max(c.dissolve ?? 0, 1 - (1 - side) * body.weight), glow: c.glow ?? 0, highlight: 0, holds: !isSite(y.w) && holders.has(y.w.id), ...(isSite(y.w) && y.w.side?.out && !(told && side < 0.3) && body.whole < 1 ? { ghost: Math.max(0.3, body.thin) * (1 - body.whole) } : body.thin > 0 ? { thin: body.thin } : {}) });
        // Grass and earth are painted in strokes longer than a step, which would lie over people's feet, so people come forward in the order; boards do too, and whoever is on them with them. Those who stand behind a wall stay behind it.
        const self = y.w.id === this.tales[0]!.who, borne = ground.ground.kind[cellAt(ground.ground, pos[0] * 1000, pos[2] * 1000)] === 3, up = isSite(y.w) ? 0 : this.ahead(film, y.w.id, self ? 2.5 : mix(0.45, 1.3, met(Math.hypot(pos[0] - feet[0], pos[2] - feet[2]))));
        const fore = ((isSite(y.w) && FORM.get(y.w.form)?.foot === 'deck') || borne ? BOARDS : 0) + (up > 0.5 && !self ? Math.min(up, unwalled(walls, pos, eye)) : up); for (const q of x.body.parts) this.put(j, at.get(q.obj)!, { ...get.get(q.obj)!, fore });
      }
      const late = this.painted.get('+late'); if (late) { const l = this.lateAt(j), me = [...here].find(([x]) => x.w.id === this.tales[0]!.who)?.[1].pos; if (!l || s > 0 || i0 > 0 || !me || Math.hypot(l.x - me[0], l.z - me[2]) < 2.5) for (const q of late.body.parts) this.put(j, at.get(q.obj)!, null); else { pose(rec, late.body, { x: l.x, y: l.y, z: l.z, turn: l.turn, act: l.act, t, speed: l.pace, focus: 800, ghost: 0.08, highlight: 0.75, dissolve: 1 - 0.98 * smooth(l.k) }); for (const q of late.body.parts) this.put(j, at.get(q.obj)!, { ...get.get(q.obj)!, fore: this.ahead(film, this.tales[0]!.who, 1.6) }); } }
    }
    void R; this.calm(at); if (this.shot.hem) this.skirts(at); void quiet; void keyOf; void FORM; void LIVELY;
  }
  /** How far somebody comes forward in the order. The page does it so far that a post or a rail close before them would be behind them; where one goes by, the shot says how far. */
  private ahead(t: number, id: Id, much: number): number { const most = id === this.tales[0]!.who ? this.shot.ahead?.['walker'] : this.shot.ahead?.[id] ?? this.whose(this.shot.ahead, id); return Math.min(much, value(most ?? this.shot.ahead?.['all'], t, Infinity)); }
  /** Where whoever is walked stands, shown or not. */
  private walkerAt(i: number, j: number): V { const all = this.beat(i, j).stands, me = all.get('+' + this.tales[0]!.who) ?? all.get(this.tales[0]!.who); return me ? [me.x, me.y, me.z] : [1e9, 0, 1e9]; }
  private readonly solids = new Map<Place, ReturnType<typeof solidOf>>();
  private walls(place: Place): ReturnType<typeof solidOf> { const had = this.solids.get(place) ?? solidOf(place, -Infinity, () => true, () => null); this.solids.set(place, had); return had; }
  private beat(i: number, j: number): Tale['beats'][number] { const b = this.tales[i]!.beats; return b[Math.min(b.length - 1, Math.floor(this.clocks[i]![clampI(j, this.world.length)]!))]!; }
  /** Where everything stands at a step of the film, between the ticks: a curve through them, so that slowed down nothing jerks. */
  private *poses(i: number, j: number): Generator<[Stand, { pos: V; turn: number; pace: number }]> {
    const b = this.tales[i]!.beats, c = this.clocks[i]![j]!, k0 = Math.min(b.length - 1, Math.floor(c)), f = clamp(c - k0), A = b[Math.max(0, k0 - 1)]!, B = b[k0]!, C = b[Math.min(b.length - 1, k0 + 1)]!, D = b[Math.min(b.length - 1, k0 + 2)]!;
    for (const [key, q] of B.stands) {
      if (!this.shows(q)) continue; const r = C.stands.get(key); if (!r || r === q || Math.hypot(r.x - q.x, r.z - q.z) > 1.2) { yield [q, { pos: [q.x, q.y, q.z], turn: q.turn, pace: q.pace }]; continue; }
      const a = A.stands.get(key) ?? q, d = D.stands.get(key) ?? r, far = (x: Stand, y: Stand): boolean => Math.hypot(x.x - y.x, x.z - y.z) > 1.2, a1 = far(a, q) ? q : a, d1 = far(d, r) ? r : d;
      const h = (n: 'x' | 'y' | 'z'): number => { const u2 = f * f, u3 = u2 * f; return (2 * u3 - 3 * u2 + 1) * q[n] + ((u3 - 2 * u2 + f) * (r[n] - a1[n])) / 2 + (3 * u2 - 2 * u3) * r[n] + ((u3 - u2) * (d1[n] - q[n])) / 2; };
      yield [f > 0 && Math.abs(q.focus - r.focus) + Math.abs(q.thin - r.thin) + Math.abs(q.whole - r.whole) > 0 ? { ...q, focus: mix(q.focus, r.focus, f), thin: mix(q.thin, r.thin, f), whole: mix(q.whole, r.whole, f) } : q, { pos: [h('x'), h('y'), h('z')], turn: q.turn + off(r.turn, q.turn) * f, pace: mix(q.pace, r.pace, f) }];
    }
  }
  private lateAt(j: number): { x: number; y: number; z: number; turn: number; act: Stand['act']; pace: number; k: number } | null {
    const b = this.tales[0]!.beats, c = this.clocks[0]![j]!, i = Math.min(b.length - 1, Math.floor(c)), f = clamp(c - i), q = b[i]!.late, r = b[Math.min(b.length - 1, i + 1)]!.late ?? q; if (!q || !r) return null;
    let k = 1; for (let n = 1; n <= 12; n++) { if (i - n >= 0 && !b[i - n]!.late) k = Math.min(k, (n - 1 + f) / 12); if (i + n < b.length && !b[i + n]!.late) k = Math.min(k, (n - f) / 12); }
    const jump = Math.hypot(q.x - r.x, q.z - r.z) > 1.2, g = jump ? 0 : f; return { x: mix(q.x, r.x, g), y: mix(q.y, r.y, g), z: mix(q.z, r.z, g), turn: q.turn + off(r.turn, q.turn) * g, act: q.act, pace: q.act === 'walk' ? Math.max(0, Math.hypot(q.x - r.x, q.z - r.z) * 20) : 0, k: clamp(k) };
  }

  // ── the camera ──

  private readonly tracks = new Map<string, V[]>();
  /** The engine sets a walker's hips by whichever foot is on the ground, so at a quick walk they jump some ten centimetres in no time as the back foot lifts. At a film's shutter that is a double picture. Here the height of all but the shins is evened out over a twentieth of a second; where they go and how they step is untouched. */
  private calm(at: Map<number, number>): void {
    const S = this.steps, W = 14, kern = Array.from({ length: 2 * W + 1 }, (_, i) => Math.exp(-0.5 * ((i - W) / 4.8) ** 2));
    for (const x of this.painted.values()) {
      const hip = x.body.kind === 'being' ? x.body.parts.find((q) => q.name === 'body') : undefined, i = hip && at.get(hip.obj); if (i === undefined) continue; const y = (j: number): number => S[(j * this.n + i) * EACH + 7]!, seen = (j: number): boolean => S[(j * this.n + i) * EACH + 13]! > 0, raw = Float32Array.from({ length: this.total }, (_, j) => y(j)), move = new Float32Array(this.total);
      for (let j = 0; j < this.total; j++) { if (!seen(j)) continue; let sum = 0, w = 0; for (let d = 0; d <= W; d++) { const a = j - d, b = j + d; if (a < 0 || b >= this.total || !seen(a) || !seen(b) || Math.abs(raw[a]! - raw[b]!) > 0.6) break; const k = kern[W + d]! * (d === 0 ? 1 : 2); sum += (k * (raw[a]! + raw[b]!)) / 2; w += k; } move[j] = sum / w - raw[j]!; }
      for (const q of x.body.parts) { if (/^(shin|calf|foot)/.test(q.name)) continue; const o = at.get(q.obj); if (o !== undefined) for (let j = 0; j < this.total; j++) S[(j * this.n + o) * EACH + 7]! += move[j]!; }
    }
  }
  /** `hem`: the thighs of whoever has a skirt are left out, and their shins put back along the body's own way until they are twelve hundredths of a metre behind its middle. */
  private skirts(at: Map<number, number>): void {
    const S = this.steps, BACK = 0.12;
    for (const x of this.painted.values()) {
      const P = x.body.parts, body = P.find((q) => q.name === 'body'), h = body && at.get(body.obj); if (x.body.kind !== 'being' || h === undefined || !P.some((q) => q.name === 'skirt')) continue;
      for (const q of P) {
        const o = at.get(q.obj); if (o === undefined) continue; const thigh = /^(thigh|lap)/.test(q.name); if (!thigh && !/^(shin|calf|foot)/.test(q.name)) continue;
        for (let j = 0; j < this.total; j++) {
          const k = (j * this.n + o) * EACH, b = (j * this.n + h) * EACH; if (thigh || this.shot.hem === 'bare') { S[k + 13] = 0; continue; }
          const d = [S[b + 2]!, S[b + 6]!, S[b + 10]!] as const, before = -((S[k + 3]! - S[b + 3]!) * d[0] + (S[k + 11]! - S[b + 11]!) * d[2]), much = Math.max(0, before + BACK); for (let c = 0; c < 3; c++) S[k + 3 + 4 * c]! += d[c]! * much;
        }
      }
    }
  }
  private bodyAt(id: string, t: number, calm: number): { at: V; turn: number } {
    // The body's own way, evened out over a little time, so the picture does not nod with each step.
    const N = calm > 0 ? Math.min(193, 2 * Math.ceil(calm * 40) + 1) : 1; let x = 0, y = 0, z = 0, w = 0, sx = 0, cx = 0; const who = id === 'walker' ? this.tales[0]!.who : id;
    for (let n = 0; n < N; n++) { const u = N === 1 ? 0 : (n / (N - 1)) * 2 - 1, k = N === 1 ? 1 : Math.exp(-3 * u * u), j = clampI(PRE + Math.round((t + u * calm) * RATE), this.world.length), v = this.lean[j]!, i = Math.min(this.tales.length - 1, Math.round(v)), b = this.tales[i]!.beats, c = this.clocks[i]![j]!, a = Math.min(b.length - 1, Math.floor(c)), f = clamp(c - a);
      if (id === 'late') { const l = this.lateAt(j); if (l) { x += l.x * k; y += l.y * k; z += l.z * k; sx += Math.sin(l.turn) * k; cx += Math.cos(l.turn) * k; w += k; } continue; }
      const find = (m: Map<string, Stand>): Stand | undefined => m.get(who) ?? m.get('+' + who) ?? m.get(who + '~1') ?? [...m.values()].find((q) => q.w.id === who), q = find(b[a]!.stands), r = find(b[Math.min(b.length - 1, a + 1)]!.stands) ?? q; if (!q || !r) continue;
      x += mix(q.x, r.x, f) * k; y += mix(q.y, r.y, f) * k; z += mix(q.z, r.z, f) * k; const th = q.turn + off(r.turn, q.turn) * f; sx += Math.sin(th) * k; cx += Math.cos(th) * k; w += k; }
    if (w === 0) throw new Error(`Nobody and nothing called ${id} stands in ${this.tales[0]!.name} at ${t.toFixed(2)} s.`); return { at: [x / w, y / w, z / w], turn: Math.atan2(sx, cx) };
  }
  protected low(x: number, z: number): number | null { return landHigh(this.tales[0]!.beats[0]!.place, x, z); }
  point(p: Point, t: number): V {
    if (Array.isArray(p)) return p; if ('mid' in p) { const all = p.mid.map((x) => this.point(x, t)); return all.reduce((a, b) => add(a, b, 1 / all.length), [0, 0, 0] as V); }
    if ('ground' in p) { const pl = this.tales[0]!.beats[0]!.place; return [p.ground[0], Math.max(landHigh(pl, ...p.ground) ?? 0, this.tales[0]!.beats[0]!.sea) + (p.up ?? 0), p.ground[1]]; }
    const b = this.bodyAt(p.on, p.hold ?? t, p.smooth ?? 0.5), a = p.turns === false ? 0 : b.turn, [r, u, f] = p.off ?? [0, 0, 0]; return [b.at[0] + r * Math.cos(a) + f * Math.sin(a), b.at[1] + (p.up ?? 0) + u, b.at[2] + r * Math.sin(a) - f * Math.cos(a)];
  }
  // ── a frame ──

  private lands(j: number, eye: V, t: number): void {
    const { R, p } = this, jj = clampI(Math.round(j), this.world.length), v = this.lean[jj]!, i0 = Math.min(this.tales.length - 1, Math.floor(v + 1e-6)), i1 = Math.min(this.tales.length - 1, i0 + 1), s = v - i0;
    // What there is one of in every universe: that of the first stands for all that look like it.
    const like = (u: number): number => (this.whole[u] ? u : 0), sky = (u: number): number => { const a = like(i0) === u, b = like(i1) === u; return s <= 0 ? Number(a) : a && b ? 1 : a ? 1 - clamp(s * 2 - 1) : b ? clamp(s * 2) : 0; };
    this.tales.forEach((tale, u) => { if (u > 0 && !this.whole[u]) return; const at = u ? `@${u}` : '', alpha = sky(u), q = tale.beats[0]!.place, set = (key: string, f: (name: string) => ObjectState): void => { for (const x of p.bodies.get(key + at)?.parts ?? []) R.setObject(x.obj, alpha > 0 ? { ...f(x.name), alpha } : { alpha: 0 }); };
      set('sky', () => skyPose(eye)); set('far', () => ({})); set('water', (n) => seaPose(q, this.seaAt(j, u) * 1000, t, n)); set('weather', (n) => weatherPose(q, eye, t, n)); });
    if (this.apart.length > 1 || !this.laid) {
      // Whose ground lies where: that of the first universe, but for patches that another has otherwise; those come over it, and then it goes from under them.
      const has = (i: number, name: string): boolean => i > 0 && this.apart[i]?.patches.has(name) === true, whole: ObjectState = { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], dissolve: 0, thin: 0, glow: 0, highlight: 0, focus: 1, fore: 0 };
      const much = (i: number, name: string): number => { const own = (u: number): boolean => (i === 0 ? !has(u, name) : u === i && has(u, name)), a = own(i0), b = own(i1); return s <= 0 ? Number(a) : a && b ? 1 : a ? 1 - clamp(s * 2 - 1) : b ? clamp(s * 2) : 0; }, bare = (name: string): number => { const f = this.fine.get(name.slice(3)) ?? 0; return f >= 0.98 ? 0 : 1 - smooth((f - 0.5) / 0.48); };
      for (const x of p.bodies.get('ground')?.parts ?? []) if (x.name.startsWith('lay')) R.setObject(x.obj, { alpha: much(0, x.name) * bare(x.name) });
      this.tales.forEach((_, i) => { if (i > 0) for (const x of p.bodies.get(`ground@${i}`)?.parts ?? []) R.setObject(x.obj, { ...whole, alpha: much(i, x.name) * bare(x.name) }); });
      for (const u of this.unders) for (const [obj, name] of u.patches) R.setObject(obj, { ...whole, alpha: u.uni > 0 && !has(u.uni, name) ? 0 : (this.fine.get(name.slice(3)) ?? 0) * much(u.uni, name) }); this.laid = true;
    }
  }
  private laid = false;
  private seaAt(j: number, u = 0): number { const a = clampI(Math.floor(j), this.world.length), b = this.tales[u]!.beats, c = this.clocks[u]![a]!, i = Math.min(b.length - 1, Math.floor(c)); return mix(b[i]!.sea, b[Math.min(b.length - 1, i + 1)]!.sea, clamp(c - i)); }
  /** The lamps that burn, each as strongly as it has burnt for over the last half second: one that is lit in the shot comes up, and one that is put out goes down. */
  private lampsBy(i: number, j: number): Light['lamps'] {
    const b = this.tales[i]!.beats, at = (n: number): number => Math.min(b.length - 1, Math.floor(this.clocks[i]![clampI(Math.round(n), this.world.length)]!)), all = new Map<string, { o: Light['lamps'][number]; k: number }>(), N = 12; let whole = true; const first = at(j - 48), sign = (q: Tale['beats'][number]): string => JSON.stringify([q.states, q.lit.outs.map((x) => [x.w.id, x.w.facts, x.state]), [...q.lit.dark]]), states = sign(b[first]!);
    for (let n = 1; n < N && whole; n++) whole = sign(b[at(j - 48 + (48 * n) / (N - 1))]!) === states; if (whole) return lampsNow(b[at(j)]!);
    for (let n = 0; n < N; n++) { const q = b[at(j - 48 + (48 * n) / (N - 1))]!; for (const o of lampsNow(q)) { const key = `${o.at}`, h = all.get(key); if (h) h.k += 1 / N; else all.set(key, { o, k: 1 / N }); } }
    return [...all.values()].map(({ o, k }) => { const u = k * k * (3 - 2 * k); return { ...o, colour: [o.colour[0] * u, o.colour[1] * u, o.colour[2] * u] as V }; });
  }
  private lightFor(j: number, film: number): Light {
    const v = this.lean[j]!, i0 = Math.min(this.tales.length - 1, Math.floor(v + 1e-6)), i1 = Math.min(this.tales.length - 1, i0 + 1), one = (i: number): Light => { const b = this.tales[i]!.beats, c = this.clocks[i]![j]!, k = Math.min(b.length - 1, Math.floor(c)), q = b[k]!, r = b[Math.min(b.length - 1, k + 1)]!, h = Math.abs(r.hour - q.hour) < 100 ? mix(q.hour, r.hour, clamp(c - k)) : q.hour; return nightEyes(lightOf(q.place, this.peek ?? h, this.lampsBy(i, j))); };
    let l = v - i0 > 1e-4 ? between(one(i0), one(i1), v - i0) : one(i0); const L = this.shot.light; if (L?.fog !== undefined) l = { ...l, fogK: l.fogK * value(L.fog, film, 1) }; if (L?.wind !== undefined) l = { ...l, wind: L.wind }; return l;
  }
  /** Adds up one picture, and gives how it was: milliseconds of each part. */
  frame(f: number): { ms: number[]; eye: V; at: V } {
    const { R, o, shot, fps } = this, N = Math.max(1, Math.round(o.passes * (shot.passes ?? 1))), open = (this.cam.shutter ?? 180) / 360 / fps, t0 = f / fps, ms = [0, 0, 0, 0, 0, 0, 0]; this.sum.fill(0); let keep = this.eyeAt(t0);
    const mid = this.eyeAt(t0 + open / 2), light0 = this.lightFor(PRE + Math.round((t0 + open / 2) * RATE), t0), place = this.tales[0]!.beats[0]!.place, deep = place.ground.sea < -100_000 ? -1 : this.seaAt(PRE + t0 * RATE) - mid.eye[1], water = place.look.water, light = deep > 0 ? underwater(light0, deep, [water[0] / 255, water[1] / 255, water[2] / 255]) : light0;
    const roofs = place.sites.filter((q) => !q.side?.out && (q.params['roof'] === true || q.form === 'dome')).map((q) => ({ at: [q.at[0] / 1000, (q.at[1] + q.size[1] * 0.7) / 1000, q.at[2] / 1000] as V, turn: q.turn * STEP, half: [q.size[0] / 2000, q.size[2] / 2000] as const }));
    const near = Math.round(this.lean[clampI(PRE + Math.round(t0 * RATE), this.world.length)]!), kind = this.tales[near]!.beats[0]!.place.dials.weather, vNow = this.lean[clampI(PRE + Math.round(t0 * RATE), this.world.length)]!, other = this.tales[Math.min(this.tales.length - 1, vNow - near > 0 ? near + 1 : Math.max(0, near - 1))]!.beats[0]!.place.dials.weather, much = other === kind ? 1 : 1 - 2 * Math.abs(vNow - near); R.setWeather({ kind, amount: (shot.weather ?? 1) * much, floor: landHigh(place, mid.eye[0], mid.eye[2]) ?? -1e6, roofs }, 0); for (let u = 0; u < this.tales.length; u++) R.setUniverse(u, 1);
    for (let i = 0; i < N; i++) {
      const a = spread(i, N), t = t0 + a.moment * open, j = PRE + t * RATE, e = this.eyeAt(t), T1 = performance.now(), sec = mix(this.world[clampI(Math.floor(j), this.world.length)]!, this.world[clampI(Math.floor(j) + 1, this.world.length)]!, j - Math.floor(j)) + (shot.from ?? 0) / 20;
      const v = this.expose(e, a, i, N, sec, light, shot.nearCut ?? 0.3, (eye) => { this.setMoving(j); this.lands(j, eye, sec); }); for (let k = 0; k < 7; k++) ms[k] += v[k]!; if (i === 0) keep = e; void T1;
    }
    return { ms, eye: keep.eye, at: keep.at };
  }
}
/** The lights of the place as they burn at a tick, as web/walk.ts has them. */
const lampsNow = ({ place, states, lit: { outs, dark } }: Tale['beats'][number]): Light['lamps'] => {
  const lit = lampsOf(dark.size === 0 ? place : { ...place, sites: place.sites.filter((w) => !dark.has(w.id)) }, states);
  return outs.length === 0 ? lit : [...lit, ...lampsOf({ ...place, sites: outs.map(({ w }) => { const { side: _, ...one } = w; return one; }) }, Object.fromEntries(outs.map((x) => [x.w.id, x.state])))];
};
const GAMMA = 2.2, clampI = (i: number, n: number): number => Math.max(0, Math.min(n - 1, i));
/** How far one could come from here toward the eye before there is a wall, metres: no more is asked than two. */
const unwalled = (walls: ReturnType<typeof solidOf>, p: V, eye: V): number => { const l = Math.hypot(eye[0] - p[0], eye[2] - p[2]) || 1; for (let d = 0; d < 2; d += 0.2) if (walls.wall(p[0] + ((eye[0] - p[0]) / l) * d, p[2] + ((eye[2] - p[2]) / l) * d) > p[1] + 0.5) return Math.max(0, d - 0.3); return 2; };
const off = (to: number, from: number): number => { const d = (to - from) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
void (0 as unknown as Place);
