/** A compiled place as splats: which painter draws what, which object is which entity, and how a body is posed. */
import type { Being, Hex, Id, Place, RGB, Site, Val } from '../src/types.js';
import { Refusal } from '../src/bytes.js';
import { tag } from '../src/fixed.js';
import { FORM, UNFORMED, filed, scanOf } from '../src/vocab.js';
import { KIND, Cloud, fitted, flip, litCopy, mix3, mulQ, plainCopy, quatM, thinned, unit, writePly, writeSplat, writeSpz } from './cloud.js';
import type { Kind, Layout, Mat3, Quat, Vec3 } from './cloud.js';
import type { Scan } from '../src/vocab.js';
import type { Light, ObjectState, SplatRenderer } from './renderer.js';
import { makeBrush } from './brush.js';
import type { Brush, Painter } from './brush.js';
import { BUILT, lampGlass, lanternOf } from './built.js';
import { GROWN, Underfoot, eastOf, flameOf, paintFar, paintGround, paintLine, paintSky, paintWater, paintWeather, seaPose, skyPose, tread, unlike, weatherPose } from './grown.js';
import { BODIES, about, moverOf, standing, times, unformed } from './bodies.js';
import type { Affine, Mover } from './bodies.js';
export { mouthOf } from './bodies.js';

export interface Part { readonly obj: number; readonly name: string; readonly pivot: Vec3 }
export interface Body { readonly key: string; readonly id: Id; readonly parts: readonly Part[]; readonly kind: 'site' | 'being' | 'ground' | 'water' | 'sky'; readonly side?: number; readonly uni: number; /** Metres, for framing and for a light over it. */ readonly height: number }
export interface Painting {
  readonly cloud: Cloud;
  /**
   * key: id, id~side for a disputed site, or whatever addBody was given. The land's own are `ground`, `water`, `far`, `sky` and `weather`. In a place painted
   * into another's cloud every key ends in @ and its universe number, so the same bridge can stand in both.
   */
  readonly bodies: ReadonlyMap<string, Body>;
  /** The entity an object number belongs to. */
  whose(obj: number): Body | null;
  /** Goes up when the cloud's splats changed; the caller then calls setCloud. */
  readonly version: number;
}

// ── what is kept about each body ────────────────────────────────────────────────────────

/** What pose() needs to know and nobody else does. */
interface Rig { /** The scan it is claimed to be drawn from, and how many of its splats are drawn: 0 while it is not here. */ readonly scan: Hex | null; readonly shown: number; readonly place: Place; readonly density: number; readonly turned: number; form: string; state: string; mover: Mover | null; /** How see-through it is when nobody says: a guess, or a denial. */ ghost: number; readonly pale: number; /** When a bell was last struck, seconds: set going by the next pose after what is claimed of it changes. */ struck?: number }
interface Made { key: string; id: Id; parts: readonly Part[]; kind: Body['kind']; side?: number; uni: number; height: number }
const rigs = new WeakMap<Body, Rig>();
class Canvas implements Painting {
  readonly cloud = new Cloud(80_000); readonly bodies = new Map<string, Made>(); version = 0;
  /** Splats and numbers of bodies that have gone: kept dark, and taken over by whoever comes next, so visitors can come and go for ever. */
  readonly spare: { readonly objs: readonly number[]; readonly n: number }[] = [];
  private readonly owners: (Made | null)[] = [null];
  private next = 1;
  whose(obj: number): Body | null { return this.owners[obj] ?? null; }
  number(b: Made): number {
    if (this.next > 65_535) throw new Refusal('too-many-bodies', 'There are more moving parts here than can be drawn at once.', 'Leave the place and come back: it is then painted afresh.');
    this.owners[this.next] = b; return this.next++;
  }
  give(obj: number, b: Made): number { this.owners[obj] = b; return obj; }
  forget(b: Made): void { for (const p of b.parts) this.owners[p.obj] = null; }
}
const canvas = (p: Painting): Canvas => { if (p instanceof Canvas) return p; throw new TypeError('This painting was not made by paintPlace.'); };

// ── scans ───────────────────────────────────────────────────────────────────────────────

/** Scans that are here and opened, by the hash of their file, the longest unused first. What is painted keeps its own copy, so one may be let go at any time. */
const HUNG = new Map<Hex, { readonly cloud: Cloud; readonly thin: Map<number, Cloud> }>();
/** Splats of opened scans kept at once. All the scans of one painting together draw no more than ALL times its density, whoever put them there and however many there are. */
const KEPT = 900_000, ALL = 180_000, LEAST = 40;
/** Gives the painters an opened scan (cloud.openScan), under the hash of its file. Bodies painted before it came are painted again with repaint: scansOf says which. */
export function hangScan(hash: Hex, cloud: Cloud): void {
  HUNG.delete(hash); HUNG.set(hash, { cloud, thin: new Map() });
  let n = 0; for (const h of HUNG.values()) n += h.cloud.n;
  for (const [k, h] of HUNG) { if (n <= KEPT || k === hash) break; HUNG.delete(k); n -= h.cloud.n; }
}
/** What of a painting is claimed to be drawn from a scan: the body's key, whose scan, and how many splats of it are drawn. 0: it is drawn by its form, softly, until the file is here. */
export function scansOf(p: Painting): readonly { readonly key: string; readonly hash: Hex; readonly shown: number; /** The scan has been hung, so a repaint would draw it. */ readonly here: boolean }[] {
  return [...p.bodies.values()].flatMap((b) => { const r = rigs.get(b); return r?.scan ? [{ key: b.key, hash: r.scan, shown: r.shown, here: HUNG.has(r.scan) }] : []; });
}
/** How many splats the scans of a place are said to hold, all bodies together. Said, since most may not be here yet, and what comes later must not change what is drawn already. */
const said = new WeakMap<Place, number>();
const saidIn = (place: Place): number => { let n = said.get(place); if (n === undefined) said.set(place, n = [...place.sites, ...place.beings].reduce((k, x) => k + (scanOf(isSite(x) ? x.params['scan'] : x.look['scan'])?.splats ?? 0), 0)); return n; };
/** The scan of a body as it will be drawn: thinner where less is drawn of everything, and thinner still where many scans share a place, each by as much. Never more than it is said to hold. Null when it is not here. */
function scanFor(place: Place, scan: Scan | null, density: number): Cloud | null {
  const h = scan ? HUNG.get(scan.hash) : undefined; if (!scan || !h) return null;
  HUNG.delete(scan.hash); HUNG.set(scan.hash, h);
  const thin = Math.min(1, density), all = Math.min(h.cloud.n, scan.splats), most = Math.max(Math.min(LEAST, all), Math.floor(all * thin * Math.min(1, ALL / Math.max(1, saidIn(place)))));
  if (most >= h.cloud.n) return h.cloud;
  let t = h.thin.get(most); if (!t) { if (h.thin.size > 3) h.thin.clear(); h.thin.set(most, t = thinned(h.cloud, most)); }
  return t;
}
const fromScan = (c: Cloud, byHeight: boolean): Painter => (b) => {
  const f = fitted(c, b.size, byHeight);
  for (let i = 0; i < f.n; i++) {
    const a = i * 3, q = i * 4;
    b.cloud.push([f.pos[a]!, f.pos[a + 1]!, f.pos[a + 2]!], [f.quat[q]!, f.quat[q + 1]!, f.quat[q + 2]!, f.quat[q + 3]!], [f.scale[a]!, f.scale[a + 1]!, f.scale[a + 2]!], [f.rgba[q]! / 255, f.rgba[q + 1]! / 255, f.rgba[q + 2]! / 255], f.rgba[q + 3]! / 255, { kind: f.kind[i]! as Kind, hard: f.hard[i]!, ao: f.ao[i]!, sun: f.sun[i]! });
  }
};

const PALE: Vec3 = [0.8, 0.86, 0.94];
/** A guess is a pale wash, a denial paler still. Light that shines by itself only dims. */
function whiten(c: Cloud, k: number): void {
  for (let i = 0; i < c.n; i++) {
    const o = i * 4, light = c.kind[i] === KIND.GLOW, r = c.rgba[o]! / 255, g = c.rgba[o + 1]! / 255, b = c.rgba[o + 2]! / 255, grey = 0.3 * r + 0.59 * g + 0.11 * b;
    if (light) { c.rgba[o + 3] = Math.round(c.rgba[o + 3]! * (1 - 0.7 * k)); continue; }
    const q = mix3(mix3([r, g, b], [grey, grey, grey], k * 0.75), PALE, k * 0.62);
    for (let j = 0; j < 3; j++) c.rgba[o + j] = Math.round(255 * q[j as 0]);
    c.ao[i] = Math.round(c.ao[i]! + (255 - c.ao[i]!) * k * 0.5);
  }
}
interface Laid { readonly size: Vec3; readonly seed: number; readonly density: number; readonly sun: Vec3; readonly stuff: string; readonly place: Place; readonly params: Readonly<Record<string, Val>>; readonly state: string; readonly pale: number; readonly fresh: boolean }
/**
 * Paints into a cloud of its own, then gives each part its number: the one it had before, when this body has been painted already.
 * A painter with a great deal to paint stops for breath, and so does this. Nothing of the body is in the painting before it is all there.
 */
function* laying(p: Canvas, body: Made, paint: (b: Brush) => Generator<void, void> | void, o: Laid): Generator<void, number> {
  const c = new Cloud(2048); let count = 0;
  const b = makeBrush({ cloud: c, size: o.size, seed: o.seed, density: o.density, sun: o.sun, stuff: o.stuff, colours: o.place.look.stuff, params: o.params, state: o.state, uni: body.uni, next: () => count++ });
  const work = paint(b); if (work) yield* work; b.done(); if (o.pale > 0) whiten(c, o.pale);
  const had = new Map<string, number>(), seen = new Map<string, number>(), named = (name: string, m: Map<string, number>): string => { const n = m.get(name) ?? 0; m.set(name, n + 1); return name + '#' + n; };
  for (const [k, v] of ((m) => body.parts.map((x) => [named(x.name, m), x.obj] as const))(new Map<string, number>())) had.set(k, v);
  let best = -1; if (o.fresh) p.spare.forEach((s, i) => { if (s.n >= c.n && s.n < c.n * 6 && (best < 0 || s.n < p.spare[best]!.n)) best = i; });
  const over = best < 0 ? [] : [...p.spare.splice(best, 1)[0]!.objs], gone = new Set([...body.parts.map((x) => x.obj), ...over]);
  const parts = b.parts.map((x): Part => { const first = had.get(named(x.name, seen)); return { obj: first ?? (over.length > 0 ? p.give(over.pop()!, body) : p.number(body)), name: x.name, pivot: x.pivot }; });
  for (let i = 0; i < c.n; i++) c.obj[i] = parts[c.obj[i]!]?.obj ?? 0;
  let top = 0; for (let i = 0; i < c.n; i++) if (c.kind[i] !== KIND.GLOW && c.kind[i] !== KIND.GAUSS) top = Math.max(top, c.pos[i * 3 + 1]! + c.scale[i * 3 + 1]!);
  body.height = top > 0 ? top : o.size[1];
  // Numbers it has no part for stay with it, empty, so nothing drawn is left behind and nothing is lost when it goes.
  const now = new Set(parts.map((x) => x.obj)); body.parts = [...parts, ...body.parts.filter((x) => !now.has(x.obj)), ...over.map((obj): Part => ({ obj: p.give(obj, body), name: '', pivot: [0, 0, 0] }))];
  if (gone.size > 0) p.cloud.replace(gone, c); else p.cloud.append(c);
  p.version++; return c.n;
}
/** The same at one go. */
function lay(p: Canvas, body: Made, paint: (b: Brush) => Generator<void, void> | void, o: Laid): number { const all = laying(p, body, paint, o); for (;;) { const x = all.next(); if (x.done) return x.value; } }

const metres = (v: readonly [number, number, number]): Vec3 => [v[0] / 1000, v[1] / 1000, v[2] / 1000];
const isSite = (w: Site | Being): w is Site => 'stuff' in w;
/** The nature of one of many: `deer~3` is a deer. */
const herdOf = (id: Id): number => tag(id.replace(/~\d+$/, '')) & 0x7fffffff;
function paramsOf(w: Site | Being, more: Readonly<Record<string, Val>> | undefined): Readonly<Record<string, Val>> {
  const own = isSite(w) ? w.params : w.look, form = FORM.get(w.form);
  return { called: w.name, ...(form?.group === 'body' ? { herd: herdOf(w.id) } : {}), ...(isSite(w) && form?.group === 'body' && w.size[1] !== form.size[1] * 1000 ? { height: w.size[1] / 1000 } : {}), ...own, ...more };
}
const stateOf = (w: Site | Being, given: string | undefined): string => { const s = given ?? (isSite(w) ? w.params : w.look)['state']; return typeof s === 'string' ? s : ''; };
const PAINTERS: Readonly<Record<string, Painter>> = { ...GROWN, ...BUILT, ...BODIES };
const TURN = (Math.PI * 2) / 1024;

function paintBody(p: Canvas, all: Place, w: Site | Being, key: string, o: { readonly density: number; readonly uni: number; readonly state?: string | undefined; readonly params?: Readonly<Record<string, Val>> | undefined; readonly pale?: number | undefined }): Made {
  // What stands in the half of another world is made of what that world is made of.
  const place = (w.at[0] > 0 ? eastOf(all) : null) ?? all, old = p.bodies.get(key), site = isSite(w), form = PAINTERS[w.form] && FORM.has(w.form) ? w.form : UNFORMED.name, state = stateOf(w, o.state), params = paramsOf(w, o.params), living = form === 'person' || form === 'beast' || form === 'bird';
  const plain = FORM.get(form) ?? UNFORMED, size: Vec3 = site ? metres(w.size) : [plain.size[0], plain.size[1], plain.size[2]], seed = tag(w.id) & 0x7fffffff, guess = site ? (w.m === 'Hypothetical' ? 0.5 : w.m === 'Counterfactual' ? 0.8 : 0) : 0, turned = site ? w.turn : 0;
  const body: Made = old ?? { key, id: w.id, parts: [], kind: site ? 'site' : 'being', uni: o.uni, height: size[1], ...(site && w.side ? { side: w.side.i } : {}) };
  // A body that walks about is shaded as if the light came from above, since it will face every way.
  const sun = living ? unit([0.12, 1, 0.1]) : shadowSun(place, turned), pale = o.pale ?? (guess > 0.6 ? 1 : guess > 0 ? 0.7 : 0);
  // A scan is drawn in place of the form and moves as one piece. The form still says what it blocks, and what is drawn until the scan is here.
  const claimed = scanOf(isSite(w) ? w.params['scan'] : w.look['scan']), scan = scanFor(place, claimed, o.density);
  const n = lay(p, body, scan ? fromScan(scan, living) : PAINTERS[form] ?? unformed, { size, seed, density: form === 'person' ? Math.max(0.8, o.density) : living ? Math.max(0.55, o.density) : o.density, sun, stuff: site ? w.stuff : (typeof params['stuff'] === 'string' ? params['stuff'] : plain.stuff), place, params, state, pale, fresh: !old });
  rigs.set(body, { scan: claimed?.hash ?? null, shown: scan ? n : 0, place, density: o.density, turned, form, state, mover: moverOf(form, seed, size, params, state), ghost: guess, pale });
  p.bodies.set(key, body);
  return body;
}
/** The sun that shadows are painted from: the one a visitor arrives under, but never so low that everything lies in shade. In the frame of a body turned so far. */
function shadowSun(place: Place, turned = 0): Vec3 {
  const s = sunOf(place.dials.hour), y = Math.max(s[1], 0.5), a = -turned * TURN, c = Math.cos(a), k = Math.sin(a);
  return unit([s[0] * c - s[2] * k, y, s[0] * k + s[2] * c]);
}

// ── painting a place ────────────────────────────────────────────────────────────────────

/**
 * Paints a place piece by piece, so a caller can draw between pieces: a world arrives as it is described. Every body, sites included, is painted in its own
 * frame and is nowhere until pose() is called for it. Ground, water and sky are in world metres and are never posed. With `into`, a second place goes into
 * the same cloud and object numbers continue from it. The ground takes many pieces, and `bodies` has none of it before the last of them.
 *
 * Until pose() is called a body would be drawn at the middle of the place, so pose each new one before the next frame; poseAll does it for everything.
 */
export function* paintPlace(place: Place, o: { readonly density: number; readonly uni?: number; readonly states?: Readonly<Record<Id, string>>; readonly into?: Painting; /** How finely one thing is painted, where that is not as the rest. */ readonly finer?: (w: Site | Being) => number }): Generator<Painting, Painting> {
  const p = o.into ? canvas(o.into) : new Canvas(), uni = o.uni ?? (o.into ? 1 + Math.max(...[...p.bodies.values()].map((b) => b.uni), -1) : 0), end = o.into ? '@' + uni : '', half = (place.ground.n * place.ground.cell) / 1000;
  const land = function* (name: string, kind: Body['kind'], paint: (b: Brush, place: Place) => Generator<void, void> | void): Generator<Painting, void> {
    const body: Made = { key: name + end, id: place.id, parts: [], kind, uni, height: 0 };
    const all = laying(p, body, (b) => paint(b, place), { size: [half, 0, half], seed: place.seed & 0x7fffffff, density: o.density, sun: shadowSun(place), stuff: place.look.ground, place, params: {}, state: '', pale: 0, fresh: true });
    for (;;) { const x = all.next(); if (!x.done) { yield p; continue; } if (x.value === 0) p.forget(body); else p.bodies.set(body.key, body); break; }
    yield p;
  };
  yield* land('ground', 'ground', paintGround);
  yield* land('water', 'water', paintWater);
  yield* land('far', 'sky', paintFar);
  yield* land('sky', 'sky', paintSky);
  if (place.look.beyond) yield* land('line', 'sky', paintLine);
  const near = (w: Site | Being): number => Math.hypot(w.at[0] - place.start[0], w.at[2] - place.start[2]);
  for (const w of [...[...place.sites].sort((a, b) => near(a) - near(b)), ...[...place.beings].sort((a, b) => near(a) - near(b))]) {
    // What has happened to a thing happened to it as it is walked. Another account of it is painted as that account has it.
    paintBody(p, place, w, keyOf(w) + end, { density: Math.max(o.density, o.finer?.(w) ?? 0), uni, state: isSite(w) && w.side?.out ? undefined : o.states?.[w.id] });
    yield p;
  }
  yield* land('weather', 'sky', paintWeather);
  return p;
}
/** The fine ground about the eye of whoever walks in a painted place. Its patches are the ground's own, and whose() says so. Null where no ground is painted. */
export function underfoot(p: Painting, place: Place, o: { readonly density: number; readonly uni?: number }): Underfoot | null {
  const c = canvas(p), ground = c.bodies.get('ground' + (o.uni ? '@' + o.uni : '')); if (!ground) return null;
  c.version++;
  return new Underfoot({ cloud: c.cloud, place, density: o.density, sun: shadowSun(place), uni: o.uni ?? 0, next: () => c.number(ground), parts: ground.parts });
}
/** The patches of ground where `b` does not lie as `a` does, and whether the sea comes there, so that the water would have to be painted again too. Null where no ground of the one would do for the other. */
export const landApart = (a: Place, b: Place): { readonly patches: ReadonlySet<string>; readonly wet: boolean } | null => unlike(a, b, shadowSun(a));
/** Some patches of the ground of another universe, over the ground that is painted: a body of its own, under a key of its own, until it is grafted. In world metres, and never posed. Null where nothing of it was drawn. */
export function addGround(p: Painting, place: Place, only: ReadonlySet<string>, o: { readonly key: string; readonly density: number }): Body | null {
  const c = canvas(p), half = (place.ground.n * place.ground.cell) / 1000, body: Made = { key: o.key, id: place.id, parts: [], kind: 'ground', uni: 0, height: 0 };
  const n = lay(c, body, (b) => paintGround(b, place, only), { size: [half, 0, half], seed: place.seed & 0x7fffffff, density: o.density, sun: shadowSun(place), stuff: place.look.ground, place, params: {}, state: '', pale: 0, fresh: true });
  if (n === 0) { c.forget(body); return null; } c.bodies.set(o.key, body); return body;
}
/**
 * One universe becomes another in the painting they are both in. The bodies in `drop` go, and with them these patches of the ground. Every body whose key ends in `end`
 * loses that ending and stands where the one it replaces stood; patches among them become the ground's own, and their new numbers are given back for the fine paint underfoot.
 */
export function graft(p: Painting, o: { readonly drop: Iterable<string>; readonly end: string; readonly patches: ReadonlySet<string> }): ReadonlyMap<string, number> {
  const c = canvas(p), ground = c.bodies.get('ground'), late = [...c.bodies.values()].filter((b) => b.key.endsWith(o.end)), named = (b: Made): string => b.key.slice(0, -o.end.length), laid = new Map<string, number>();
  // Each that goes leaves a room of its own, which one of its size can have when the world turns back.
  const rooms: number[][] = [];
  for (const key of new Set([...o.drop, ...late.filter((b) => b.kind !== 'ground').map(named)])) { const b = c.bodies.get(key); if (!b) continue; rooms.push(b.parts.map((x) => x.obj)); c.forget(b); c.bodies.delete(key); }
  if (ground && o.patches.size > 0) { rooms.push(ground.parts.filter((x) => o.patches.has(x.name)).map((x) => x.obj)); ground.parts = ground.parts.filter((x) => !o.patches.has(x.name)); }
  for (const b of late) {
    c.bodies.delete(b.key); b.key = named(b);
    if (b.kind !== 'ground' || !ground) { c.bodies.set(b.key, b); continue; }
    // A painter begins with a part of its own that ground puts nothing in, and one of those is enough.
    const had = new Set(ground.parts.map((x) => x.name)), more = b.parts.filter((x) => !had.has(x.name));
    for (const x of more) { c.give(x.obj, ground); if (x.name !== '') laid.set(x.name, x.obj); } ground.parts = [...ground.parts, ...more];
  }
  const room = new Map<number, number>(), n = rooms.map(() => 0); rooms.forEach((objs, i) => { for (const x of objs) room.set(x, i); });
  if (room.size > 0) {
    for (let i = 0; i < c.cloud.n; i++) { const k = room.get(c.cloud.obj[i]!); if (k !== undefined) n[k]!++; }
    c.cloud.replace(new Set(room.keys()), new Cloud(1)); rooms.forEach((objs, i) => { if (n[i]! > 0) c.spare.push({ objs, n: n[i]! }); });
  }
  c.version++; return laid;
}
/** Trails that feet have made since the place was laid out: cell index and footfalls. Without a painting, before paintPlace, it is painted worn from the start. True when the cloud changed. */
export function wear(place: Place, cells: Iterable<readonly [cell: number, falls: number]>, p?: Painting): boolean {
  const c = p && canvas(p), ground = c?.bodies.get('ground');
  const changed = tread(c?.cloud ?? new Cloud(1), place, shadowSun(place), cells, new Set(ground?.parts.map((x) => x.obj) ?? []));
  if (c && changed) c.version++;
  return changed;
}
/** The key a site or a being of the place is found under. */
export const keyOf = (w: Site | Being): string => (isSite(w) && w.side && w.side.of > 1 ? w.id + '~' + (w.side.paradox.startsWith('passed:') ? w.side.paradox : w.side.i) : w.id);
/** A body the place does not have: the visitor, somebody else's run, your own late image, a thing made in play, a rift raised beside you. `pale` 0..1 drains its colour. */
export function addBody(p: Painting, place: Place, what: Site | Being, o: { readonly key: string; readonly density: number; readonly uni?: number; readonly state?: string; readonly pale?: number }): Body {
  const c = canvas(p); if (c.bodies.has(o.key)) removeBody(p, o.key);
  return paintBody(c, place, what, o.key, { density: o.density, uni: o.uni ?? 0, state: o.state, pale: o.pale });
}
export function removeBody(p: Painting, key: string): void {
  const c = canvas(p), body = c.bodies.get(key); if (!body) return;
  const objs = new Set(body.parts.map((x) => x.obj)); let n = 0; for (let i = 0; i < c.cloud.n; i++) if (objs.has(c.cloud.obj[i]!)) n++;
  c.cloud.replace(objs, new Cloud(1)); if (n > 0) c.spare.push({ objs: [...objs], n });
  c.forget(body); c.bodies.delete(key); c.version++;
}
/** Repaints one body in place, for a changed state. The same Body, with the same numbers for the same parts, so nothing holding it need know. */
export function repaint(p: Painting, place: Place, key: string, what: Site | Being, state: string, params?: Readonly<Record<string, Val>>): void {
  const c = canvas(p), body = c.bodies.get(key), rig = body && rigs.get(body); if (!body || !rig) return;
  const was = rig.mover; paintBody(c, place, what, key, { density: rig.density, uni: body.uni, state, params, pale: rig.pale });
  // Whoever was walking goes on from the same step, and a bell that something was done to is set swinging.
  const now = rigs.get(body); if (now && now.form === 'bell' && rig.form === 'bell') now.struck = Infinity; if (was && now && now.form === rig.form && rig.form !== 'bird' && rig.form !== 'waystone' && params === undefined) now.mover = was;
}

// ── moving it ───────────────────────────────────────────────────────────────────────────

export interface Pose {
  readonly x: number; readonly y: number; readonly z: number;
  /** Radians: 0 faces north (-z), a quarter turn faces east (+x). */
  readonly turn: number;
  readonly act: 'still' | 'walk' | 'deed' | 'fallen'; /** Seconds, for the gait. */ readonly t: number; readonly speed: number;
  /** 0..1, or thousandths as a Site gives it. */
  readonly focus: number; /** 0 solid .. 1 barely there. */ readonly ghost?: number; /** 0 solid .. 1 an outline that can be seen through: it is not doubted, only not firm yet. */ readonly thin?: number; readonly glow?: number; readonly dissolve?: number; readonly highlight?: number;
  /** It has something in its left hand, which is held up. handOf says where. */
  readonly holds?: boolean;
}
const COLD = /^(still|out|broken|stopped|dead|cold|off|ruined|abandoned)$/, RUNG = /^(ringing|rung|tolling|swinging)$/;
/** What turns by itself on a thing that stands. */
function spin(rig: Rig, part: Part, t: number): Affine | null {
  const z = (a: number): Affine => about(part.pivot, [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]), x = (a: number): Affine => about(part.pivot, [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)]), y = (a: number): Affine => about(part.pivot, [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)]), wind = rig.place.dials.wind / 1000;
  if (part.name === 'bell') {
    if (rig.struck === Infinity) rig.struck = t;
    return z(RUNG.test(rig.state) ? 0.5 * Math.sin(t * 2.6) : 0.012 * Math.sin(t * 1.1) + (rig.struck === undefined || t < rig.struck ? 0 : 0.45 * Math.exp((rig.struck - t) / 4.5) * Math.sin((t - rig.struck) * 2.6)));
  }
  if (COLD.test(rig.state)) return null;
  if (part.name === 'sails') return z(t * (0.25 + 1.5 * wind));
  if (part.name === 'wheel') return x(t * 1.1);
  return part.name === 'dish' ? y(0.35 * Math.sin(t * 0.05)) : null;
}
const FLOATS: ReadonlySet<string> = new Set(['boat', 'ship']);
/** As much in focus as a thing can be that is waiting for its scan: a wash with a few sure marks in it. */
const WAITING = 0.21;
/** What is only guessed at, or denied, has nobody behind it to bring it into focus. It is pale, and thin, and still has the shape it is said to have. */
const GUESSED = 0.42;
/** Moves a body's parts: planted feet, swinging arms, breath when still. Metres and radians. */
export function pose(r: Pick<SplatRenderer, 'setObject'>, b: Body, p: Pose): void {
  const rig = rigs.get(b), ghost = Math.min(1, Math.max(p.ghost ?? 0, rig?.ghost ?? 0)), given = p.focus > 1 ? p.focus / 1000 : p.focus, sure = rig?.scan && rig.shown === 0 ? Math.min(WAITING, given) : rig && rig.ghost > 0 ? Math.max(GUESSED, given) : given;
  const state: ObjectState = { focus: sure * (1 - 0.35 * ghost), alpha: 1 - 0.72 * ghost, dissolve: Math.max(p.dissolve ?? 0, 0.22 * ghost), glow: p.glow ?? 0, highlight: p.highlight ?? 0, thin: p.thin ?? 0 };
  if (rig?.mover) {
    const at = new Map<string, Affine>(); rig.mover.move(p, (name, m) => { at.set(name, m); });
    const root = at.get('body') ?? standing(p.x, p.y, p.z, p.turn);
    for (const x of b.parts) r.setObject(x.obj, { ...state, m: at.get(x.name) ?? root });
    return;
  }
  let W = standing(p.x, p.y, p.z, p.turn);
  // A hull that is afloat answers the swell.
  if (rig && FLOATS.has(rig.form) && p.act !== 'fallen' && afloat(rig.place, p)) { const a = p.x * 0.7 + p.z, s = rig.form === 'ship' ? 0.35 : 1, i = 0.035 * s * Math.sin(p.t * 0.9 + a), j = 0.022 * s * Math.sin(p.t * 0.7 + a * 1.3); W = times(W, times(about([0, 0, 0], [Math.cos(i), -Math.sin(i), 0, Math.sin(i), Math.cos(i), 0, 0, 0, 1], [0, 0.04 * s * Math.sin(p.t * 0.8 + a), 0]), about([0, 0, 0], [1, 0, 0, 0, Math.cos(j), -Math.sin(j), 0, Math.sin(j), Math.cos(j)]))); }
  for (const x of b.parts) { const own = rig ? spin(rig, x, p.t) : null; r.setObject(x.obj, { ...state, m: own ? times(W, own) : W }); }
}
/** Whether the bed lies well below a hull's keel. */
function afloat(place: Place, p: Pose): boolean {
  const g = place.ground, i = Math.floor((p.x * 1000) / g.cell + g.n / 2), j = Math.floor((p.z * 1000) / g.cell + g.n / 2);
  return i < 0 || j < 0 || i >= g.n || j >= g.n || g.base[j * g.n + i]! / 1000 < p.y - 0.12;
}
/** Where a being's hands are, as it was last posed: what it carries goes in the left, which `holds` raises; the right may have a thing of its own. A bird or a beast has only its mouth. */
export function handOf(b: Body, side: 'left' | 'right' = 'left'): Vec3 | null { const m = rigs.get(b)?.mover; return m ? [...m[side]] : null; }
/** The point just above a body as it was last posed, for a name or a light. Null for one that does not move by itself: its place and its height are enough. */
export function overOf(b: Body): Vec3 | null { const m = rigs.get(b)?.mover; return m ? [...m.over] : null; }

/** Poses everything of a place where the place puts it, the sea and the sky included. For a picture, a miniature, and the first frame of a walk. */
export function poseAll(r: Pick<SplatRenderer, 'setObject'>, p: Painting, place: Place, o: { readonly t: number; readonly eye: Vec3; /** Height of the sea, mm. Absent: low water. */ readonly sea?: number; readonly uni?: number }): void {
  const end = o.uni ? '@' + o.uni : '', sky = p.bodies.get('sky' + end), water = p.bodies.get('water' + end), weather = p.bodies.get('weather' + end);
  if (sky) for (const x of sky.parts) r.setObject(x.obj, skyPose(o.eye));
  if (water) for (const x of water.parts) r.setObject(x.obj, seaPose(place, o.sea ?? place.ground.sea, o.t, x.name));
  if (weather) for (const x of weather.parts) r.setObject(x.obj, weatherPose(place, o.eye, o.t, x.name));
  const held = new Set<Id>(); for (const s of place.sites) { const h = s.params['carried-by']; if (typeof h === 'string') held.add(h); }
  for (const w of place.beings) { const b = p.bodies.get(keyOf(w) + end); if (b) pose(r, b, { x: w.at[0] / 1000, y: w.at[1] / 1000, z: w.at[2] / 1000, turn: w.turn * TURN, act: 'still', t: o.t, speed: 0, focus: w.focus, holds: held.has(w.id) }); }
  for (const w of place.sites) {
    const b = p.bodies.get(keyOf(w) + end), h = w.params['carried-by'], by = typeof h === 'string' ? p.bodies.get(h + end) : undefined, hand = by ? handOf(by) : null; if (!b) continue;
    const at: Vec3 = hand ? [hand[0], hand[1] - b.height * 0.92, hand[2]] : metres(w.at);
    pose(r, b, { x: at[0], y: at[1], z: at[2], turn: w.turn * TURN, act: 'still', t: o.t, speed: 0, focus: w.focus, ...(w.side?.out ? { ghost: 0.35 } : w.thin === undefined ? {} : { thin: w.thin / 1000 }) });
  }
}

// ── light ───────────────────────────────────────────────────────────────────────────────

/** Where the sun is at an hour of the day, 0..1000: up in the east a little before 250, high in the south at 500, down in the west a little after 750. */
export function sunOf(hour: number): Vec3 { const a = (hour / 1000 - 0.25) * Math.PI * 2; return unit([Math.cos(a), Math.sin(a) * 0.95 + 0.08, 0.42]); }
/** What shines of itself: how far, how high up the body as a share of its height, and how strongly. */
const SHINES: Readonly<Record<string, readonly [reach: number, up: number, strength: number]>> = { lamp: [9, 0.92, 1.5], lantern: [5, 0.5, 1], fire: [8, 0.55, 1.6], kiln: [5, 0.35, 1], shrine: [4, 0.55, 0.8], mast: [9, 0.98, 1.2], crystal: [5, 0.5, 0.7], waystone: [4.5, 0.63, 1.1], rift: [8, 0.5, 1.3], seed: [2.5, 0.5, 0.7] };
/** The lights a place throws on what stands near them. `states` as for paintPlace. */
export function lampsOf(place: Place, states: Readonly<Record<Id, string>> = {}): Light['lamps'] {
  const of = (c: readonly [number, number, number], k: number): Vec3 => [(c[0] / 255) * k, (c[1] / 255) * k, (c[2] / 255) * k];
  return place.sites.flatMap((s) => {
    const shine = filed(SHINES, s.form), state = stateOf(s, states[s.id]); if (!shine || s.m !== 'Asserted' || s.side?.out || COLD.test(state) || (s.form === 'waystone' && !/^(held|lit|full|kept)$/.test(state))) return [];
    const [reach, up, k] = shine, at: Vec3 = [s.at[0] / 1000, (s.at[1] + s.size[1] * up) / 1000, s.at[2] / 1000];
    // A fire of a stuff of its own throws light of its own colour, and one too dark to be seen throws none.
    const said = s.params['colour'], stuff = place.look.stuff[s.stuff], own = Array.isArray(said) && said.length >= 3 && said.every((v) => typeof v === 'number') ? (said as unknown as RGB) : s.stuff === FORM.get('fire')?.stuff ? undefined : stuff;
    if (s.form === 'fire' && own) { const { body, seen } = flameOf([own[0] / 255, own[1] / 255, own[2] / 255]), top = Math.max(...body); return seen ? [{ at, radius: reach, colour: mix3([1, 1, 1], [body[0] / top, body[1] / top, body[2] / top], 0.85).map((v) => v * k) as unknown as Vec3 }] : []; }
    if (s.form === 'lamp') {
      const q = lanternOf(s.size[0] / 1000, s.size[1] / 1000), a = s.turn * TURN, c = own ? lampGlass([own[0] / 255, own[1] / 255, own[2] / 255]) : null, plain = of(place.look.glow, k);
      return [{ at: [at[0] + q.x * Math.cos(a), s.at[1] / 1000 + q.y + q.th * 0.85, at[2] + q.x * Math.sin(a)], radius: reach, colour: c ? mix3(plain, [c[0] * k, c[1] * k, c[2] * k], 0.75) : plain }];
    }
    return [{ at, radius: reach, colour: of(s.form === 'rift' ? place.look.stuff['rift'] ?? place.look.glow : s.form === 'crystal' ? place.look.stuff['crystal'] ?? place.look.glow : place.look.glow, k) }];
  });
}
/** The light of a place at an hour: its own colours at noon, warmer and lower at either end of the day, and a moon at night. */
export function lightOf(place: Place, hour: number, lamps: Light['lamps'] = []): Light {
  const east = eastOf(place); return east ? { ...lightHere(place, hour, lamps), beyond: lightHere(east, hour, []) } : lightHere(place, hour, lamps);
}
function lightHere(place: Place, hour: number, lamps: Light['lamps']): Light {
  const { look, dials } = place, c = (v: readonly [number, number, number], k = 1): Vec3 => [(v[0] / 255) * k, (v[1] / 255) * k, (v[2] / 255) * k], up = sunOf(hour), step = (a: number, b: number): number => { const t = Math.min(1, Math.max(0, (up[1] - a) / (b - a))); return t * t * (3 - 2 * t); };
  const day = step(-0.17, 0.16), dusk = step(-0.25, 0) * (1 - step(0.1, 0.55)), veil = dials.weather === 'clear' ? 0 : dials.weather === 'snow' || dials.weather === 'embers' ? 0.25 : 0.45, warm: Vec3 = [1.22, 0.72, 0.38], times3 = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
  // By night the moon stands where the sun would be half a day on. A sun on the horizon still rakes the ground.
  const night = up[1] < -0.1, sun = night ? unit([-up[0], Math.max(0.3, -up[1]), up[2]]) : unit([up[0], Math.max(0.2, up[1]), up[2]]);
  const sunColour = night ? times3([0.2, 0.25, 0.38], (1 - veil * 0.6) * step(0.1, -0.3)) : times3(mix3(c(look.sun, 1.02), warm, dusk * 0.8), step(-0.1, 0.1) * (1 - veil * 0.55));
  const high = mix3([0.035, 0.05, 0.1], mix3(c(look.skyHigh), [0.36, 0.4, 0.62], dusk * 0.6), day), low = mix3(mix3([0.08, 0.11, 0.2], [0.62, 0.4, 0.4], dusk), mix3(c(look.skyLow), [1, 0.76, 0.54], dusk * 0.75), day), fog = mix3(mix3([0.075, 0.1, 0.17], [0.45, 0.34, 0.38], dusk * 0.8), mix3(c(look.fog), [0.88, 0.7, 0.58], dusk * 0.6), day);
  // What the ground throws back is what a face turned from a low sun is seen by.
  const plus3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  return { sun, sunColour, sky: mix3([0.23, 0.28, 0.44], mix3(mix3(c(look.skyHigh, 1.15), [0.62, 0.66, 0.74], 0.5), [0.62, 0.57, 0.7], dusk * 0.6), day), ground: plus3(mix3([0.13, 0.14, 0.2], mix3(c(look.shade, 1.1), [0.46, 0.4, 0.36], 0.45), day), times3(sunColour, 0.1 + 0.24 * dusk)), fog, fogK: 1.15 / look.far, skyHigh: high, skyLow: low, wind: dials.wind / 1000, lamps };
}

// ── taking it away ──────────────────────────────────────────────────────────────────────

export interface Taken { readonly bytes: Uint8Array; readonly splats: number; /** What to call the file. */ readonly name: string }
/** What is left of a stroke of something short of names, as the shader has it: most narrow marks, and few of the broad ones, those as a wash. `wide` metres; `die` 0..1, the stroke's own. */
function sparse(thin: number, wide: number, die: number): number {
  if (thin <= 0) return 1; const bare = Math.min(thin * 2.2, 1.3), k = Math.min(1, Math.max(0, (wide - 0.03) / 0.09)), broad = k * k * (3 - 2 * k); return die < bare * (0.2 + 0.52 * broad) ? 0 : 1 - Math.min(bare, 1) * (0.1 + 0.35 * broad);
}
/** Every splat where the last pose put it, lit as it is lit here, in plain Gaussians. Doubt stays faint, and what is dissolved is not there. */
function settled(p: Painting, states: ReadonlyMap<number, ObjectState>, light: Light, skip: ReadonlySet<number>, reach: number): Cloud {
  const at: number[] = []; for (let i = 0; i < p.cloud.n; i++) if (p.cloud.rgba[i * 4 + 3] !== 0 && !skip.has(p.cloud.obj[i]!)) at.push(i);
  const c = p.cloud.gather(at), turns = new Map<number, Quat>();
  for (let i = 0; i < c.n; i++) {
    const obj = c.obj[i]!, s = states.get(obj), m = s?.m;
    if (m) {
      const x = c.pos[i * 3]!, y = c.pos[i * 3 + 1]!, z = c.pos[i * 3 + 2]!, on = (r: number): number => m[r]! * x + m[r + 1]! * y + m[r + 2]! * z + m[r + 3]!;
      let q = turns.get(obj); if (!q) turns.set(obj, q = quatM([m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!] as Mat3));
      c.pos.set([on(0), on(4), on(8)], i * 3); c.quat.set(mulQ(q, [c.quat[i * 4]!, c.quat[i * 4 + 1]!, c.quat[i * 4 + 2]!, c.quat[i * 4 + 3]!]), i * 4);
    }
    // A part put away for now has no size, and water goes on for a mile where only the place was asked for.
    if ((m && m[0] === 0 && m[4] === 0 && m[8] === 0) || Math.abs(c.pos[i * 3]!) > reach || Math.abs(c.pos[i * 3 + 2]!) > reach) { c.rgba[i * 4 + 3] = 0; continue; }
    const focus = s?.focus ?? 1, loose = 1 - Math.min(1, Math.max(0, focus * 2.2 - 0.6)), lost = 1 - Math.min(1, Math.max(0, (focus - 0.03) / 0.24)), here = 1 - (s?.dissolve ?? 0);
    c.rgba[i * 4 + 3] = c.rand[i]! / 256 > here ? 0 : c.rgba[i * 4 + 3]! * (s?.alpha ?? 1) * (1 - 0.26 * loose) * (1 - 0.76 * lost) * sparse(s?.thin ?? 0, Math.min(c.scale[i * 3]!, c.scale[i * 3 + 1]!), ((c.rand[i]! * 151 + 47) & 255) / 256);
    if (loose > 0) for (let k = 0; k < 3; k++) c.scale[i * 3 + k]! *= 1 + 0.4 * loose + 0.8 * lost;
  }
  return plainCopy(litCopy(c, light));
}
/**
 * A place as a file any splat viewer opens: .spz y up, .ply and .splat y down, as each is usually written. Painted afresh and in full, whatever this device draws,
 * with everyone standing where the place puts them. The sky, the far hills and the weather stay behind, or a viewer would frame those; ask for them with `sky`.
 */
export async function takePlace(place: Place, o: { readonly as: Layout; readonly density?: number; readonly states?: Readonly<Record<Id, string>>; /** 0..1000. Absent: when the place opens. */ readonly hour?: number; readonly sky?: boolean }): Promise<Taken> {
  const states = new Map<number, ObjectState>(), paint = paintPlace(place, { density: o.density ?? 1, ...(o.states ? { states: o.states } : {}) }); let p: Painting | undefined, since = performance.now();
  // It takes a second or two, and the page has its turn all the while.
  for (;;) { const step = paint.next(); p = step.value; if (step.done) break; if (performance.now() - since > 30) { await new Promise((ok) => setTimeout(ok, 0)); since = performance.now(); } }
  poseAll({ setObject: (obj, s) => { states.set(obj, s); } }, p, place, { t: 0, eye: [0, 1.6, 0] });
  const skip = new Set(o.sky ? [] : [...p.bodies.values()].filter((b) => b.kind === 'sky').flatMap((b) => b.parts.map((x) => x.obj)));
  // As far as the ground goes, and past whatever stands farther out than that.
  const reach = Math.max(place.ground.n * place.ground.cell / 2000, ...place.sites.map((x) => Math.max(Math.abs(x.at[0]), Math.abs(x.at[2])) / 1000 + Math.max(...x.size) / 1000)) + 4;
  const c = settled(p, states, lightOf(place, o.hour ?? place.dials.hour, lampsOf(place, o.states)), skip, o.sky ? Infinity : reach), n = c.rgba.reduce((k, a, i) => (i % 4 === 3 && i < c.n * 4 && a > 0 ? k + 1 : k), 0);
  const bytes = o.as === 'spz' ? await writeSpz(c) : o.as === 'ply' ? writePly(flip(c), false) : writeSplat(flip(c));
  return { bytes, splats: n, name: `${place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place'}.${o.as}` };
}
