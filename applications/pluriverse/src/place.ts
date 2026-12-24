/** Lore into a place: the compiler. Same world, same place, same bytes. */
import type { Being, Dials, Exit, Fact, Id, Look, Modal, Paradox, Place, RGB, Site, V3, Val, View, World } from './types.js';
import { BODY_KINDS, FORM, LIMITS, STROLL, STUFF, TICKS, UNFORMED, WORLD, filed, isRef, scanOf } from './vocab.js';
import { bearing, die, dist, mix, tag } from './fixed.js';
import { Refusal, by, canonical, sha256 } from './bytes.js';
import { CELL, DRY, JOINT, afloat, amount, cellAt, crowds, dial, fields, floats, heightAt, isHere, landAt, landOf, lay, meets, middle, nearest, open, outline, pathsOf, pointOf, reach, spanOf, toWorld, weightOf } from './ground.js';
import type { Land, Outline } from './ground.js';
import { holdsAt, readable } from './view.js';
import { ended } from './settle.js';

type Making<T> = { -readonly [K in keyof T]: T[K] };
type Point = readonly [number, number];

// ── who is where ────────────────────────────────────────────────────────────────────────

/** Where a body is, and how it comes to be there. */
interface Home { readonly place: Id; /** The body it is inside of, where one was named. */ readonly via: Id | null; /** Whoever has it in hand. */ readonly hands: Id | null; readonly m: Modal }
interface Lore {
  readonly said: ReadonlyMap<Id, readonly Fact[]>;
  readonly guessed: ReadonlyMap<Id, readonly Fact[]>;
  readonly keys: ReadonlySet<string>;
  readonly bodies: ReadonlyMap<Id, readonly { readonly id: Id; readonly home: Home }[]>;
  readonly homes: ReadonlyMap<Id, Home>;
  /** Entities that point at each other. */
  readonly beside: ReadonlyMap<Id, readonly Id[]>;
}
/** Predicates a body is drawn from: the answer to why it looks as it does. */
const DRAWN: readonly string[] = ['kind', 'name', 'form', 'stuff', 'at', 'turn', 'size', 'look', 'state', 'within', 'bears', 'wears', 'species', 'lives', 'built', 'born', 'roof', 'scan'];
/** Claims that give a body its shape. Two answers to one of these are two bodies in one place. */
const SHAPE: readonly string[] = ['at', 'form', 'scan', 'size', 'state', 'stuff', 'turn'];

const read = new WeakMap<World, Lore>();
const bySubject = (facts: readonly Fact[]): Map<Id, Fact[]> => {
  const out = new Map<Id, Fact[]>();
  for (const f of facts) { const l = out.get(f.s); if (l) l.push(f); else out.set(f.s, [f]); }
  return out;
};
const pointsAt = (v: Val, into: Id[] = [], deep = 0): Id[] => {
  if (isRef(v)) into.push(v.ref);
  else if (deep < 8 && typeof v === 'object' && v !== null) for (const x of Array.isArray(v) ? (v as readonly Val[]) : Object.values(v)) pointsAt(x, into, deep + 1);
  return into;
};
const refOf = (v: Val | undefined): Id | null => (isRef(v) ? v.ref : typeof v === 'string' ? v : null);
const worse = (a: Modal, b: Modal): Modal => (a === 'Counterfactual' || b === 'Counterfactual' ? 'Counterfactual' : a === 'Hypothetical' || b === 'Hypothetical' ? 'Hypothetical' : 'Asserted');

/** Reads a world once: who is in which place, and what is said of each. */
function loreOf(world: World): Lore {
  const had = read.get(world);
  if (had) return had;
  const said = bySubject(world.facts), guessed = bySubject(world.ghosts);
  const first = (id: Id, p: string): { readonly v: Val; readonly m: Modal } | null => {
    const v = world.get(id, p) ?? world.all(id, p)[0];
    if (v !== undefined) return { v, m: 'Asserted' };
    const g = guessed.get(id)?.find((f) => f.p === p);
    return g ? { v: g.o, m: g.m } : null;
  };
  const hands = new Map<Id, Id>();
  for (const f of world.facts) if (f.p === 'carrying' && isRef(f.o) && !hands.has(f.o.ref)) hands.set(f.o.ref, f.s);
  const isPlace = (id: Id): boolean => world.get(id, 'kind') === 'place';
  /** Follows `within` up to a place. The first body on the way is the one it is inside of. */
  const climb = (id: Id): Home | null => {
    let at = id, via: Id | null = null, held: Id | null = null, m: Modal = 'Asserted';
    for (let step = 0; step < 24; step++) {
      const kind = first(at, 'kind');
      let up = hands.get(at) ?? null;
      if (kind && at === id) m = worse(m, kind.m);
      if (up !== null) held ??= up;
      else {
        const w = first(at, 'within');
        up = w ? refOf(w.v) : null;
        if (w && at === id) m = worse(m, w.m);
        // Someone nobody has placed is at home.
        if (up === null && kind?.v === 'person') up = world.all(at, 'lives').map(refOf).find((x): x is Id => x !== null && isPlace(x)) ?? null;
      }
      if (up === null) return null;
      if (isPlace(up)) return { place: up, via, hands: held, m };
      if (first(up, 'kind')?.v === 'person') held ??= up;
      via ??= up;
      at = up;
    }
    return null;
  };
  /** A year said of a body: for one that is itself only guessed at, a guess will do. */
  const year = (id: Id, p: string, otherwise: number): number => {
    const g = world.get(id, p) === undefined && first(id, 'kind')?.m === 'Hypothetical' ? guessed.get(id)?.find((f) => f.p === p && f.m === 'Hypothetical')?.o : undefined;
    return typeof g === 'number' ? g : world.num(id, p, otherwise);
  };
  const homes = new Map<Id, Home>(), bodies = new Map<Id, { id: Id; home: Home }[]>();
  for (const id of [...new Set([...said.keys(), ...guessed.keys()])].sort(by)) {
    if (id === WORLD) continue;
    const kind = first(id, 'kind')?.v;
    if (kind !== undefined && !BODY_KINDS.includes(String(kind))) continue;
    if (Math.max(year(id, 'built', -Infinity), year(id, 'born', -Infinity)) > world.yearOf(id)) continue;
    // The dead are gone, unless someone has said what shape they are in now. Whatever fell is gone.
    const over = (how: string): boolean => ended(world, id, (p) => (p === how ? year(id, p, Infinity) : Infinity)) !== null;
    if (over('fell') || (over('died') && !(world.get(id, 'form') !== undefined && world.get(id, 'state') !== undefined))) continue;
    const home = climb(id);
    if (!home) continue;
    homes.set(id, home);
    const l = bodies.get(home.place);
    if (l) l.push({ id, home }); else bodies.set(home.place, [{ id, home }]);
  }
  const beside = new Map<Id, Set<Id>>();
  const tie = (a: Id, b: Id): void => {
    if (a === WORLD || b === WORLD || a === b) return;
    const l = beside.get(a);
    if (l) l.add(b); else beside.set(a, new Set([b]));
  };
  for (const f of world.facts) for (const r of pointsAt(f.o)) { tie(f.s, r); tie(r, f.s); }
  const lore: Lore = { said, guessed, bodies, homes, keys: new Set(world.facts.map((f) => f.k)), beside: new Map([...beside].map(([k, v]) => [k, [...v].sort(by)])) };
  read.set(world, lore);
  return lore;
}

/** Places of a world, the one to open first in front. Regions are not among them. */
export function placesOf(world: World): readonly { readonly id: Id; readonly name: string; readonly bodies: number }[] {
  const lore = loreOf(world);
  return world.kind('place')
    .map((id) => ({ id, name: world.text(id, 'name', readable(id)), bodies: lore.bodies.get(id)?.length ?? 0, ready: world.get(id, 'start') !== undefined ? 1 : 0 }))
    .sort((a, b) => b.ready - a.ready || b.bodies - a.bodies || by(a.id, b.id))
    .map(({ id, name, bodies }) => ({ id, name, bodies }));
}

// ── dials and light ─────────────────────────────────────────────────────────────────────

const WEATHERS: readonly string[] = ['clear', 'mist', 'rain', 'ash', 'snow', 'embers'];

function dialsOf(world: World, place: Id): Dials {
  // A place may have a physics of its own.
  const at = (p: string): Val | undefined => dial(world, place, p);
  const tide = fields(at('tide')), weather = at('weather');
  return {
    day: amount(at('day'), TICKS, 0, 86_400 * TICKS, 600 * TICKS),
    hour: amount(at('hour'), 1000 / 24, 0, 1000, 375) % 1000,
    tide: amount(tide['rise'], 1000, 0, 10_000, 0),
    tidePeriod: amount(tide['seconds'], TICKS, 20 * TICKS, 86_400 * TICKS, 240 * TICKS),
    light: amount(at('light'), 1000 / TICKS, 0, 1_000_000_000, 0),
    firm: amount(at('firm'), 1, 0, 1000, 0),
    word: amount(at('word'), 1, 0, 1000, 0),
    fade: amount(at('fade'), TICKS, 0, 86_400 * TICKS, 180 * TICKS),
    wind: amount(at('wind'), 100, 0, 1000, 200),
    weather: typeof weather === 'string' && WEATHERS.includes(weather) ? weather : 'clear',
  };
}

const rgb = (v: Val | undefined): RGB | null => {
  if (!Array.isArray(v)) return null;
  const xs = v as readonly Val[];
  return xs.length >= 3 && xs.slice(0, 3).every((x) => typeof x === 'number') ? [amount(xs[0], 1, 0, 255, 0), amount(xs[1], 1, 0, 255, 0), amount(xs[2], 1, 0, 255, 0)] : null;
};
/** How far one can see in each weather, metres, and what is in the way. */
const FAR: Readonly<Record<string, number>> = { clear: 160, mist: 55, rain: 90, ash: 75, snow: 80, embers: 110 };
const FOG: Readonly<Record<string, RGB>> = { clear: [186, 196, 198], mist: [204, 208, 206], rain: [142, 152, 160], ash: [134, 126, 122], snow: [222, 228, 234], embers: [128, 92, 80] };

function lookOf(world: World, place: Id, weather: string, used: readonly string[]): Look {
  const near = fields(world.get(place, 'light-of')), east = fields(near['beyond']), look = lookFrom([fields(world.get(WORLD, 'light-of')), near], [fields(world.get(WORLD, 'stuff-of')), fields(world.get(place, 'stuff-of'))], world.text(place, 'ground', 'grass'), weather, used);
  // The other half of a place between two worlds is another world's, so nothing this one says at large is said of it.
  return Object.keys(east).length === 0 ? look : { ...look, beyond: lookFrom([{}, east], [fields(east['stuff'])], typeof east['ground'] === 'string' ? east['ground'] : look.ground, weather, used) };
}
/** How a place looks, as it can be said of a half of another place. Only what is not so everywhere is in it. */
export function lookSaid(world: World, place: Id): Readonly<Record<string, Val>> {
  const l = lookOf(world, place, dialsOf(world, place).weather, []), stuff = Object.keys(l.stuff).filter((k) => k === l.ground || canonical(l.stuff[k] ?? null) !== canonical(STUFF[k] ?? null)).sort(by).slice(0, 64);
  return { sun: l.sun, high: l.skyHigh, low: l.skyLow, shade: l.shade, fog: l.fog, water: l.water, glow: l.glow, far: l.far, ground: l.ground, stuff: Object.fromEntries(stuff.map((k) => [k, l.stuff[k] ?? null])) };
}
function lookFrom([wide, near]: readonly [Readonly<Record<string, Val>>, Readonly<Record<string, Val>>], stuffs: readonly Readonly<Record<string, Val>>[], ground: string, weather: string, used: readonly string[]): Look {
  const tone = (k: string, otherwise: RGB): RGB => rgb(near[k]) ?? rgb(wide[k]) ?? otherwise;
  // Without a prototype: a stuff can be called anything, and must not find something of the language's own.
  const stuff = Object.assign(Object.create(null) as Record<string, RGB>, STUFF);
  for (const said of stuffs) {
    for (const k of Object.keys(said).sort(by)) { const c = rgb(said[k]); if (c) stuff[k] = c; }
  }
  const slate = stuff['slate'] ?? [106, 116, 128];
  // A stuff nobody gave a colour is slate, like anything else not yet described.
  for (const k of [...used, ground]) stuff[k] ??= slate;
  return {
    stuff, ground,
    sun: tone('sun', [255, 236, 204]), skyHigh: tone('high', [84, 120, 158]), skyLow: tone('low', [214, 210, 190]), shade: tone('shade', [66, 80, 108]),
    fog: tone('fog', filed(FOG, weather) ?? [186, 196, 198]), water: tone('water', stuff['water'] ?? [58, 104, 122]), glow: tone('glow', [255, 206, 130]),
    far: amount(near['far'] ?? wide['far'], 1, 10, 2000, filed(FAR, weather) ?? 160),
  };
}

// ── from claims to bodies ───────────────────────────────────────────────────────────────

interface Draft extends Making<Omit<Site, 'at' | 'facts'>> { at: [number, number, number]; readonly facts: readonly string[]; /** Somebody said where it stands. */ readonly told: boolean; readonly via: Id | null }
type Living = 'person' | 'creature' | null;

/** Which way a body faces that nobody turned: settled once it is known where it stands. */
const UNTURNED = -1;
const degrees = (v: Val | undefined): number | null => (typeof v === 'number' ? Math.round(((((v % 360) + 360) % 360) * 1024) / 360) & 1023 : null);
const livingOf = (kind: Val | undefined): Living => (kind === 'person' || kind === 'creature' ? kind : null);

class Drawing {
  readonly lore: Lore;
  constructor(readonly world: World, readonly view: View, readonly place: Id, readonly seed: number) { this.lore = loreOf(world); }

  /** What is said of an entity under a predicate, and the claim it is read from. A guess fills in for a silence. */
  private tell(id: Id, p: string, m: Modal, instead?: Fact): { readonly v: Val; readonly k: string | null } | null {
    if (instead?.p === p) return { v: instead.o, k: instead.k };
    // What is said of it here, in particular, goes before what is said of it anywhere.
    const said = this.lore.said.get(id)?.filter((f) => f.p === p) ?? [], local = said.some((f) => f.in === this.place);
    const v = (local ? this.world.get(id, p, this.place) : this.world.get(id, p)) ?? this.world.all(id, p)[0];
    if (v !== undefined) {
      const same = canonical(v), of = said.filter((f) => canonical(f.o) === same);
      return { v, k: (of.find((f) => local && f.in === this.place) ?? of[0])?.k ?? null };
    }
    const g = this.lore.guessed.get(id)?.find((f) => f.p === p && (f.m === 'Hypothetical' || m === 'Counterfactual'));
    return g ? { v: g.o, k: g.k } : null;
  }

  /** One body as it stands in this reading, or, given a fact from the other side of a dispute, as that side has it. */
  body(id: Id, home: Home, living: Living, instead?: Fact): Draft {
    const { world } = this, facts: string[] = [], got: Record<string, Val> = {};
    const take = (from: Id, p: string, m: Modal): void => {
      const t = this.tell(from, p, m, from === id ? instead : undefined);
      if (!t) return;
      got[p] = t.v;
      if (t.k !== null) facts.push(t.k);
    };
    for (const p of DRAWN) take(id, p, home.m);
    // One of a kind takes after its kind.
    const kin = refOf(got['species']);
    if (kin !== null) for (const p of ['form', 'look', 'name', 'scan']) if (got[p] === undefined) take(kin, p, 'Asserted');
    const word = got['form'];
    const form = typeof word === 'string' && FORM.has(word) ? word
      : living === 'person' ? 'person' : living === 'creature' && word === undefined ? 'beast' : UNFORMED.name;
    const like = FORM.get(form) ?? UNFORMED, at = pointOf(got['at']);
    const said = instead?.p === 'form' || word === undefined || world.get(id, 'form') !== undefined || world.all(id, 'form').length > 0 || (kin !== null && world.get(kin, 'form') !== undefined);
    const params: Record<string, Val> = { ...fields(got['wears']), ...fields(got['look']) };
    delete params['carried-by']; delete params['mark-of']; delete params['scan'];
    if (typeof got['state'] === 'string') params['state'] = got['state'];
    if (typeof got['bears'] === 'string') params['bears'] = got['bears'];
    if (got['roof'] === true) params['roof'] = true;
    if (home.hands !== null) params['carried-by'] = home.hands;
    // Which file it is drawn from, for whoever paints it. What it blocks is its form and its size.
    const scan = scanOf(got['scan']);
    if (scan) params['scan'] = scan as unknown as Val;
    return {
      id, form, stuff: typeof got['stuff'] === 'string' ? got['stuff'] : like.stuff,
      at: [at?.[0] ?? 0, 0, at?.[1] ?? 0], told: at !== null, via: home.via,
      turn: degrees(got['turn']) ?? (at ? 0 : UNTURNED), size: this.size(form, got['size']), name: typeof got['name'] === 'string' ? got['name'] : id,
      focus: instead ? world.focus(instead.k) : world.focusOf(id), m: said ? home.m : worse(home.m, 'Hypothetical'),
      names: this.swearers(id, instead), facts: [...new Set(facts)].sort(by), params,
    };
  }
  /** Whether a claim was said to rest on a side of a dispute. */
  private restsOn(f: Fact, side: Fact): boolean { return f.m === 'Asserted' && holdsAt(f.t, this.world.yearOf(f.s)) && f.because.some((b) => b.some((d) => side.dots.includes(d))); }
  /** Who has sworn to a body. For a side of a dispute that was left out: those whose word rests on that side. Someone nobody has met has no name to give. */
  private swearers(id: Id, instead?: Fact): Id[] {
    const words = instead ? this.view.of(id, 'vouched').filter((f) => this.restsOn(f, instead)).map((f) => f.o) : this.world.all(id, 'vouched');
    return [...new Set(words.filter(isRef).map((v) => v.ref))].filter((who) => this.world.get(who, 'state') !== 'unmet').sort(by);
  }
  /** A side of a dispute in the words of whoever holds to it, where they have said more than the bare claim. */
  words(side: Fact): string | undefined {
    for (const p of ['says', 'called']) {
      const f = this.view.of(side.s, p).find((x) => this.restsOn(x, side));
      if (typeof f?.o === 'string') return f.o;
    }
    return undefined;
  }
  /** Whether a body, as it stands here, has the value a claim gives it. */
  has(f: Fact): boolean { const t = this.tell(f.s, f.p, 'Asserted'); return t !== null && canonical(t.v) === canonical(f.o); }
  private size(form: string, v: Val | undefined): [number, number, number] {
    const like = FORM.get(form) ?? UNFORMED, said = Array.isArray(v) ? (v as readonly Val[]) : [];
    const [w, h, d] = like.size.map((x, i) => amount(said[i], 1000, 100, 60_000, Math.round(x * 1000))) as [number, number, number];
    // Narrower than these and no one could walk on it, in it or through it.
    switch (like.foot) {
      case 'deck': return [Math.max(1200, w), Math.min(12_000, h), Math.max(3000, d)];
      case 'ring': return [Math.max(4500, w), h, Math.max(4500, d)];
      case 'gate': return [Math.max(2400, w), h, d];
      default: return [w, h, d];
    }
  }
}

// ── paradoxes ───────────────────────────────────────────────────────────────────────────

/** What a paradox is nearest to: bodies in this place, this place itself, or neither. */
function nearestTo(p: Paradox, view: View, lore: Lore, world: World, place: Id): { readonly bodies: readonly Id[]; readonly here: boolean } {
  const facts = p.facts.map((k) => view.fact(k)).filter((f): f is Fact => f !== undefined);
  let ring = [...new Set([...(p.about !== undefined ? [p.about] : []), ...facts.map((f) => f.s)])].filter((x) => x !== WORLD).sort(by);
  const seen = new Set(ring), named = facts.flatMap((f) => pointsAt(f.o));
  for (let far = 0; far < 5 && ring.length > 0; far++) {
    const bodies = ring.filter((x) => lore.homes.has(x));
    if (bodies.length > 0) return { bodies: bodies.filter((x) => lore.homes.get(x)?.place === place), here: false };
    const places = ring.filter((x) => world.get(x, 'kind') === 'place');
    if (places.length > 0) return { bodies: [], here: places.includes(place) };
    const next = new Set<Id>();
    for (const x of ring) for (const y of [...(lore.beside.get(x) ?? []), ...(far === 0 ? named : [])]) if (!seen.has(y) && y !== WORLD) { seen.add(y); next.add(y); }
    ring = [...next].sort(by);
  }
  // It concerns nothing that is anywhere, so it is kept where the world opens.
  return { bodies: [], here: placesOf(world)[0]?.id === place };
}

// ── setting things out ──────────────────────────────────────────────────────────────────

/** Bodies that move as one: a body, or every side of a disputed one. */
interface Unit { readonly key: Id; readonly parts: readonly Draft[]; readonly room: number }
const unitOf = (key: Id, parts: readonly Draft[]): Unit => ({ key, parts, room: Math.max(...parts.map((d) => d.size[0] * d.size[2])) });
/** Disputed bodies first, so that nothing ever moves one; then the large, so that it is the small that give way. */
const bySay = (a: Unit, b: Unit): number => Number(b.parts.length > 1) - Number(a.parts.length > 1) || b.room - a.room || by(a.key, b.key);

/** Streams of dice. */
const PLACED = 0x706c, TURNED = 0x7475, EXITS = 0x6578, HERDS = 0x6865;
const at0 = (turn: number): Pick<Outline, 'x' | 'z' | 'turn'> => ({ x: 0, z: 0, turn: turn & 1023 });
const disc = (x: number, z: number, r: number): Outline => ({ x, z, turn: 0, r, hw: 0, hd: 0, hollow: 0 });

class Yard {
  readonly half: number;
  private readonly strips: readonly Outline[];
  constructor(readonly land: Land, readonly seed: number, paths: readonly { readonly points: readonly Point[]; readonly width: number }[],
    readonly placed: Draft[] = [],
    /** Ground to leave free of anything nobody placed on purpose. */
    readonly keep: Outline[] = []) {
    this.half = (land.n * CELL) / 2;
    this.strips = paths.flatMap((p) => p.points.slice(1).map((b, i): Outline => {
      const a = p.points[i] as Point;
      return { x: Math.round((a[0] + b[0]) / 2), z: Math.round((a[1] + b[1]) / 2), turn: bearing(b[0] - a[0], b[1] - a[1]), r: 0, hw: p.width >> 1, hd: dist(a[0], a[1], b[0], b[1]) >> 1, hollow: 0 };
    }));
  }

  /** Whether a unit may stand, moved by (dx, dz). */
  private fits(u: Unit, dx: number, dz: number, gap: number): boolean {
    for (const d of u.parts) {
      const moved: Site = { ...d, at: [d.at[0] + dx, 0, d.at[2] + dz] }, o = outline(moved), edge = Math.max(1500, this.half - 1000 - (o.r || Math.min(o.hw, o.hd)));
      if (Math.abs(o.x) > edge || Math.abs(o.z) > edge) return false;
      for (const p of this.placed) if (p.id !== d.id && crowds(moved, p, gap)) return false;
    }
    return true;
  }
  private put(u: Unit, dx: number, dz: number): void {
    for (const d of u.parts) { d.at = [d.at[0] + dx, 0, d.at[2] + dz]; this.placed.push(d); }
  }
  /** Stands a unit where it was put, or as near as it will go. */
  stand(u: Unit): void {
    if (this.fits(u, 0, 0, -JOINT)) { this.put(u, 0, 0); return; }
    const from = die(this.seed, PLACED, 0, tag(u.key), 16);
    for (let smaller = 0; smaller < 12; smaller++) {
      for (let r = 250; r <= this.half * 3; r += r < 8000 ? 250 : 1000) for (let k = 0; k < 16; k++) {
        const [dx, dz] = toWorld(at0((from + k) * 64), 0, -r);
        if (this.fits(u, dx, dz, 50)) { this.put(u, dx, dz); return; }
      }
      // There is no room for it at this size anywhere, so it is built smaller.
      for (const d of u.parts) d.size = [Math.max(200, Math.floor(d.size[0] * 0.75)), d.size[1], Math.max(200, Math.floor(d.size[2] * 0.75))];
    }
    this.put(u, 0, 0);
  }

  /** Whether ground suits a body that nobody placed: dry for most, deep for boats, off the paths and out of the way. */
  private suits(d: Draft, x: number, z: number): boolean {
    const { land } = this, there = { ...d, at: [x, 0, z] as const };
    if (land.sea !== DRY && (floats(d) ? !afloat(land, there) : landAt(land, x, z) < land.sea + land.rise + 200)) return false;
    const o = outline(there);
    return !this.keep.some((k) => meets(o, k, 300)) && !this.strips.some((s) => meets(o, s, 200));
  }
  /**
   * Finds somewhere for a body nobody placed. Where it looks depends on its own name alone, so a newcomer moves
   * nobody who was here before it, unless it is in their way.
   */
  scatter(u: Unit, about: { readonly x: number; readonly z: number; readonly from: number; readonly to: number } | null, host: Draft | null): void {
    const d = u.parts[0] as Draft, who = tag(u.key), unturned = u.parts.filter((p) => p.turn === UNTURNED), loose = u.parts.filter((p) => p === d || !p.told);
    const roll = (k: number, n: number): number => die(this.seed, PLACED, k, who, n);
    const lean = die(this.seed, TURNED, 0, who, 129) - 64;
    const go = (x: number, z: number, gap: number, choosy: boolean): boolean => {
      for (const p of loose) p.at = [x, 0, z];
      // Its face to the middle of things, more or less.
      for (const p of unturned) p.turn = (bearing(-x, -z) + lean) & 1023;
      if ((choosy && !this.suits(d, x, z)) || !this.fits(u, 0, 0, gap)) return false;
      this.put(u, 0, 0);
      return true;
    };
    if (host) {
      // On it if it is low, in it if it is open, else at its door.
      const o = outline(host), w = o.hollow || o.r || o.hw, l = o.hollow || o.r || o.hd, on = o.hollow > 0 || (weightOf(d) === 'loose' && host.size[1] <= 1400), big = Math.max(d.size[0], d.size[2]) >> 1;
      for (let k = 0; k < 24; k++) {
        const side = roll(3 * k, 1401) - 700, deep = roll(3 * k + 1, 1401) - 700;
        const [x, z] = on ? toWorld(o, Math.floor((side * w) / 1000), Math.floor((deep * l) / 1000)) : toWorld(o, Math.floor((side * (w + 250 * k)) / 700), -(l + big + 500 + 300 * k));
        if (go(x, z, 50, false)) return;
      }
    }
    const lo = about?.from ?? 0, hi = about?.to ?? Math.floor(this.half * 0.8);
    for (let k = 0; k < 60; k++) {
      const [x, z] = toWorld({ x: about?.x ?? 0, z: about?.z ?? 0, turn: roll(100 + 2 * k, 1024) }, 0, -(lo + Math.floor(((hi - lo) * roll(101 + 2 * k, 1001)) / 1000)));
      if (go(x, z, 1000, true)) return;
    }
    // Then every metre and a half of the place, starting from its own corner of it.
    const across = Math.floor((this.half * 2) / 1500), all = across * across, start = roll(1, all);
    for (const [gap, choosy] of [[300, true], [50, false]] as const) for (let k = 0; k < all; k++) {
      const c = (start + k) % all;
      if (go((c % across) * 1500 + 750 - this.half, Math.floor(c / across) * 1500 + 750 - this.half, gap, choosy)) return;
    }
    this.stand(u);
  }
}

// ── the compiler ────────────────────────────────────────────────────────────────────────

/** How fast bodies go when they have somewhere to be, mm per tick. */
const PACE: Readonly<Record<string, number>> = { person: 100, beast: 90, bird: 160, motes: 30 };
/** Fewer cells than this to walk on is a rock, not an arrival. */
const ROCK = 400;
const firm = (): boolean => true;

/**
 * Throws a Refusal if the world has no such place, or it is a region. No body for anyone not yet born or already dead in the year they are in (World.yearOf), nor for a thing not
 * yet begun or already fallen; a dead person who should be met is given a form and a `state` on purpose. Dials said of the place win over the world's.
 * A clash about a body, and a one-valued claim passed over in this telling (World.passed), both become `side` bodies.
 */
export function compile(world: World, placeId: Id, view: View): Place {
  const what = world.get(placeId, 'kind');
  if (what !== 'place') {
    const known = placesOf(world), inside = known.filter((p) => refOf(world.get(p.id, 'within')) === placeId), named = (inside.length > 0 ? inside : known).slice(0, 6).map((p) => p.id).join(', ');
    if (what === 'region') throw new Refusal('a-region', `${placeId} is a region: it can be crossed on a map, but there is nowhere in it to stand.`, named === '' ? `Say that something is a place within ${placeId}.` : `Go to one of these instead: ${named}.`);
    throw new Refusal('no-such-place', `Nothing here says that ${placeId} is a place.`, named === '' ? 'Say that something is a place first: its kind, a name and where a visitor arrives.' : `Go to one of these instead: ${named}. Or say that ${placeId} is a place.`);
  }
  // The seed is the place's name and grain, and nothing about the universe: two universes that agree about a place stand on the same ground.
  const salt = amount(world.get(placeId, 'salt') ?? world.get(WORLD, 'salt'), 1, -2_147_483_648, 2_147_483_647, 0);
  const seed = salt === 0 ? tag(placeId) : mix(tag(placeId), salt) >>> 0;
  const lore = loreOf(world), drawing = new Drawing(world, view, placeId, seed), here = lore.bodies.get(placeId) ?? [];
  if (here.length > LIMITS.bodies) throw new Refusal('too-many-bodies', `${here.length} bodies are said to be in ${placeId}; ${LIMITS.bodies} is the most one place can hold.`, 'Say that some of them are within a second place, and that the first leads to it.');

  const drafts = new Map<Id, Draft>(), units = new Map<Id, Draft[]>(), living: Draft[] = [];
  /** Drawn, but not there: guesses, denials, the other side of a dispute about a person, and what someone has in hand. */
  const seen: Draft[] = [];
  for (const { id, home } of here) {
    const alive = livingOf(world.get(id, 'kind') ?? lore.guessed.get(id)?.find((f) => f.p === 'kind')?.o), d = drawing.body(id, home, alive);
    drafts.set(id, d);
    if (alive && d.m === 'Asserted') living.push(d);
    else if (home.hands !== null || d.m !== 'Asserted') seen.push(d);
    else units.set(id, [d]);
  }
  const markers = disputes(world, view, placeId, drawing, drafts, units, seen);

  // The land first, so that what nobody placed can look for dry ground. Then whatever was placed, then the arrival, then the rest around them.
  const land = landOf(world, placeId, seed, spanOf(world, placeId, [...units.values()].flat())), half = (land.n * CELL) / 2;
  const paths = pathsOf(world, placeId).sort((a, b) => by(canonical([a.points, a.width]), canonical([b.points, b.width]))), yard = new Yard(land, seed, paths), all = [...units].map(([id, parts]) => unitOf(id, parts)).sort(bySay);
  for (const u of all) if (u.parts[0]?.told) yard.stand(u);
  const ways = waysOut(world, placeId), start = arrival(world, placeId, yard);
  for (const w of ways) if (w.at) yard.keep.push(disc(w.at[0], w.at[1], 1200));
  yard.keep.push(disc(start.x, start.z, 1800));
  // What is inside something waits until that has been set down.
  const depth = (u: Unit): number => { let n = 0; for (let v = u.parts[0]?.via ?? null; v !== null && n < 24; v = drafts.get(v)?.via ?? null) n++; return n; };
  for (const { u } of all.filter((x) => !x.parts[0]?.told).map((x) => ({ u: x, n: depth(x) })).sort((a, b) => a.n - b.n || bySay(a.u, b.u))) {
    const host = drafts.get(u.parts[0]?.via ?? '');
    yard.scatter(u, null, host && yard.placed.includes(host) ? host : null);
  }
  for (const m of markers) {
    const by1 = drafts.get(m.near ?? '');
    yard.scatter(unitOf(m.d.id, [m.d]), by1?.told ? { x: by1.at[0], z: by1.at[2], from: 1500, to: 4000 } : { x: start.x, z: start.z, from: 4000, to: 12_000 }, null);
  }
  // Guesses and denials keep the place they were given, whoever stands there now. Without one, each looks for room of its own.
  for (const d of seen) if (!d.told && d.params['carried-by'] === undefined) new Yard(land, seed, paths, [...yard.placed], yard.keep).scatter(unitOf(d.id, [d]), null, drafts.get(d.via ?? '') ?? null);
  for (const d of seen) if (d.turn === UNTURNED) d.turn = 0;

  const order = [...yard.placed, ...seen].sort((a, b) => by(a.id, b.id) || Number(a.side?.out ?? false) - Number(b.side?.out ?? false) || by(a.side?.paradox ?? '', b.side?.paradox ?? '') || (a.side?.i ?? 0) - (b.side?.i ?? 0));
  const flats = start.deck ? [] : [{ x: start.x, z: start.z, r: 1500 }];
  let laid = lay(land, world, placeId, order, flats);
  // A stair with something close to both its foot and its head can only climb as far as the ground between them can.
  for (let k = 0; k < 6 && laid.hemmed.length > 0; k++) {
    for (const i of laid.hemmed) { const d = order[i]; if (d) d.size = [d.size[0], Math.max(200, d.size[1] >> 1), d.size[2]]; }
    laid = lay(land, world, placeId, order, flats);
  }
  const { ground, foot } = laid;

  const canStand = (c: number): boolean => { const [x, z] = middle(ground, c); return open(ground, x, z, ground.sea, firm); };
  const { first, near } = footing(ground, start, canStand);
  const reachable = (c: number): boolean => near[c] === 1;
  /** The middle of a cell, or the very point wished for when it is in that cell. */
  const spot = (c: number, wish: Point): V3 => { const [x, z] = cellAt(ground, wish[0], wish[1]) === c ? wish : middle(ground, c); return [x, heightAt(ground, x, z), z]; };
  const begin = spot(first, [start.x, start.z]), facing = degrees(world.get(placeId, 'turn'));
  /** The nearest cell that will do, clear of everyone and everything already given one, or less clear where it is crowded. */
  const taken: { readonly x: number; readonly z: number; readonly r: number }[] = [{ x: begin[0], z: begin[2], r: 3000 }];
  const settle = (at: Point, among: (c: number) => boolean): V3 => {
    for (const less of [1, 3, 1000]) {
      const c = nearest(ground, at[0], at[1], (k) => { if (!among(k)) return false; const [x, z] = middle(ground, k); return taken.every((t) => dist(x, z, t.x, t.z) >= Math.floor(t.r / less)); });
      if (c !== -1) return spot(c, at);
    }
    return begin;
  };

  // Ways out, each on ground that can be walked to.
  const exits = ways.map((w): Exit => {
    let at = w.at;
    if (!at) {
      // Nobody said where, so it goes the way the other place lies, or whichever way its name points, as far as feet can follow.
      const toward = w.toward ?? die(seed, EXITS, 0, tag(w.to), 1024);
      at = toWorld(at0(toward), 0, -Math.floor(half * 1.2));
      for (let r = Math.floor(half * 1.2); r > 0; r -= 250) { const p = toWorld(at0(toward), 0, -r), c = cellAt(ground, p[0], p[1]); if (c !== -1 && reachable(c)) { at = p; break; } }
    }
    const p = settle(at, reachable);
    taken.push({ x: p[0], z: p[2], r: 2500 });
    return { to: w.to, at: p, name: w.name };
  });

  // Then everyone who lives here.
  const beings: Being[] = [], stands = new Map<Id, V3>();
  taken.forEach((t, i) => { taken[i] = { ...t, r: i === 0 ? 1200 : 900 }; });
  const arrive = (d: Draft, at: Point, among: (c: number) => boolean): void => {
    const p = settle(at, among);
    taken.push({ x: p[0], z: p[2], r: 900 });
    stands.set(d.id, p);
    beings.push({ id: d.id, form: d.form, at: p, turn: d.turn === UNTURNED ? bearing(begin[0] - p[0], begin[2] - p[2]) : d.turn, name: d.name, focus: d.focus, look: d.params, facts: d.facts, pace: filed(PACE, d.form) ?? STROLL });
  };
  for (const d of living.sort((a, b) => Number(b.told) - Number(a.told) || by(a.id, b.id))) {
    if (d.told) { arrive(d, [d.at[0], d.at[2]], canStand); continue; }
    const who = tag(d.id), host = drafts.get(d.via ?? '');
    let at: Point = toWorld(at0(die(seed, PLACED, 0, who, 1024)), 0, -Math.floor((half * (100 + die(seed, PLACED, 1, who, 500))) / 1000));
    if (host && order.includes(host)) { const o = outline(host); at = o.hollow > 0 ? [o.x, o.z] : toWorld(o, die(seed, PLACED, 2, who, 2001) - 1000, -((o.r || o.hd) + 1000)); }
    arrive(d, at, reachable);
  }
  for (const h of herds(world, placeId, lore, drawing)) {
    const who = tag(h.id), [x, z] = toWorld(at0(die(seed, HERDS, 0, who, 1024)), 0, -Math.floor((half * (250 + die(seed, HERDS, 1, who, 400))) / 1000));
    h.members.forEach((d, k) => arrive(d, toWorld({ x, z, turn: die(seed, HERDS, 2 + 2 * k, who, 1024) }, 0, -die(seed, HERDS, 3 + 2 * k, who, 7000)), reachable));
  }
  beings.sort((a, b) => by(a.id, b.id));

  const dials = dialsOf(world, placeId), column = (v: number): number => Math.min(ground.n - 1, Math.max(0, Math.floor((v + half) / CELL)));
  const sites = order.map((d, i): Site => {
    const hand = d.params['carried-by'];
    return {
      id: d.id, form: d.form, stuff: d.stuff, at: (typeof hand === 'string' ? stands.get(hand) : undefined) ?? [d.at[0], foot[i] ?? 0, d.at[2]], turn: d.turn, size: d.size, name: d.name,
      ...drawnAs(d, dials.firm), m: d.m, ...(d.side ? { side: d.side } : {}), names: d.names, facts: d.facts,
      params: weightOf(d) === 'soft' && d.size[0] >= 3000 ? { ...d.params, clear: clearing(d, order, begin) } : d.params,
    };
  });
  const place: Omit<Place, 'hash'> = {
    id: placeId, name: world.text(placeId, 'name', readable(placeId)), u: world.u, year: world.yearOf(placeId), seed, dials,
    look: lookOf(world, placeId, dials.weather, order.map((d) => d.stuff)), ground, sites, beings,
    paths: paths.map((p, i) => ({ id: `${placeId}~path${i + 1}`, points: p.points.map(([x, z]) => [column(x), column(z)] as const), width: p.width })),
    exits, start: begin, ...(facing === null ? {} : { facing }),
  };
  return { ...place, hash: hashOf(place) };
}

/** How many other sides of its things a place draws, and how many stones for what has no body. Past the one a dispute is tied to its thing alone, and past the other the last stone stands for the rest. */
const SIDES = 120, STONES = 24;
/** Adds a body for each other side of a dispute about shape, the first by id where there are several, ties every other paradox to a body that has none, and returns stones for those left over. */
function disputes(world: World, view: View, place: Id, drawing: Drawing, drafts: ReadonlyMap<Id, Draft>, units: ReadonlyMap<Id, Draft[]>, seen: Draft[]): { readonly d: Draft; readonly near: Id | null }[] {
  const { lore } = drawing, rest: Paradox[] = [];
  /** Claims that have a body, and bodies that are in a dispute already. */
  const shown = new Set<string>(), torn = new Set<Id>(); let room = SIDES;
  const sideOf = (paradox: string, i: number, of: number, f: Fact): NonNullable<Site['side']> => { const says = drawing.words(f); return { paradox, i, of, ...(says === undefined ? {} : { says }) }; };
  const other = (d: Draft, f: Fact, paradox: string, i: number, of: number): void => {
    if (shown.has(f.k) || room <= 0) return;
    shown.add(f.k); room--;
    const o = drawing.body(d.id, lore.homes.get(d.id) as Home, livingOf(world.get(d.id, 'kind')), f);
    if (o.turn === UNTURNED) o.turn = d.turn;
    o.side = { ...sideOf(paradox, i, of, f), out: true };
    (units.get(d.id) ?? seen).push(o);
  };
  for (const p of [...world.paradoxes].sort((a, b) => by(a.id, b.id))) {
    if (p.soft) continue;
    const facts = p.facts.map((k) => view.fact(k)), one = facts[0], d = one ? drafts.get(one.s) : undefined;
    if (p.kind !== 'clash' || !one || !d || facts.length < 2 || d.m !== 'Asserted' || !SHAPE.includes(one.p) || !facts.every((f) => f?.s === one.s && f.p === one.p) || torn.has(d.id) || room <= 0) { rest.push(p); continue; }
    torn.add(d.id);
    // The side the body is on is the one it is drawn as. In a dispute within somebody else's telling it may be on neither.
    const now = facts.findIndex((f) => f !== undefined && lore.keys.has(f.k) && drawing.has(f));
    facts.forEach((f, i) => { if (f && i === now) { d.side = sideOf(p.id, i, facts.length, f); shown.add(f.k); } else if (f && i <= LIMITS.rivals && holdsAt(f.t, world.yearOf(f.s))) other(d, f, p.id, i, facts.length); });
  }
  // Another telling's account is seen too, though nobody disputes it here.
  for (const [id, d] of [...drafts].sort((a, b) => by(a[0], b[0]))) for (const p of d.m === 'Asserted' ? SHAPE : []) {
    const said = world.passed(id, p), passed = said.filter((f, i) => said.findIndex((x) => canonical(x.o) === canonical(f.o)) === i);
    passed.slice(0, LIMITS.rivals).forEach((f, i) => other(d, f, `passed:${f.k}`, i + 1, passed.length + 1));
  }
  const stones: { readonly d: Draft; readonly near: Id | null }[] = [];
  for (const p of rest) {
    const { bodies, here } = nearestTo(p, view, lore, world, place);
    if (bodies.length === 0 && !here) continue;
    const post = bodies.map((id) => units.get(id)?.[0]).find((d) => d !== undefined && !d.side && !torn.has(d.id));
    if (post) { post.side = { paradox: p.id, i: 0, of: 1 }; continue; }
    stones.push({ near: bodies[0] ?? null, d: {
      id: `marker:${tag(p.id).toString(36)}`, form: 'stone', stuff: 'waystone', at: [0, 0, 0], told: false, via: null, turn: UNTURNED, size: [900, 1700, 600], name: p.says,
      focus: p.facts.length === 0 ? 333 : Math.floor(p.facts.reduce((n, k) => n + world.focus(k), 0) / p.facts.length),
      m: 'Asserted', side: { paradox: p.id, i: 0, of: 1 }, names: [], facts: [...p.facts].sort(by), params: { mark: 'paradox', 'mark-of': p.id },
    } });
  }
  if (stones.length <= STONES) return stones;
  // Whatever is about something here comes first, and each is still there to be settled once those before it are.
  const kept = [...stones.filter((x) => x.near !== null), ...stones.filter((x) => x.near === null)].slice(0, STONES), last = kept[STONES - 1];
  if (last) last.d.name = `${last.d.name} And ${stones.length - STONES} more that nobody has settled: the Codex has them all.`;
  return kept;
}

/**
 * How a body looks where matter is testimony, by the names behind it. One that is short of them keeps its outline and has a thin body that can be seen through: it is not yet firm, which is
 * something else than doubted, and it is never harder to make out than it was in the hand. `own`: how far it has come into focus by who says it is there.
 */
export function standing(own: number, names: number, need: number): { readonly focus: number; readonly thin?: number } {
  return need === 0 ? { focus: own } : names >= need ? { focus: Math.max(750, own) } : { focus: Math.max(620, own), thin: names === 0 ? 600 : 460 };
}
/** A marker is the engine's own and answers to nobody. */
const drawnAs = (d: Draft, need: number): ReturnType<typeof standing> => standing(d.focus, d.names.length, d.params['mark-of'] === undefined ? need : 0);

/** Circles, in a soft body's own frame, mm, where something else stands: [x, z, r]. A grove keeps its trees out of them. */
function clearing(d: Draft, all: readonly Draft[], begin: V3): Val {
  const o = outline(d), far = (d.size[0] + d.size[2]) >> 1, out: Val[] = [];
  const add = (x: number, z: number, r: number): void => { if (dist(x, z, o.x, o.z) <= far + r) out.push([...toWorld(at0(1024 - o.turn), x - o.x, z - o.z), r]); };
  for (const s of all) {
    if (s === d || !isHere(s) || weightOf(s) !== 'solid') continue;
    const p = outline(s);
    if (p.r > 0) { add(p.x, p.z, p.r + 400); continue; }
    // A long thing is a row of circles, not one that swallows the wood.
    const wide = p.hw > p.hd, long = wide ? p.hw : p.hd, short = Math.max(600, wide ? p.hd : p.hw), many = Math.min(9, Math.ceil(long / short));
    for (let k = 0; k < many; k++) { const a = Math.floor((long * (2 * k + 1)) / many) - long, [x, z] = wide ? toWorld(p, a, 0) : toWorld(p, 0, a); add(x, z, short + 700); }
  }
  add(begin[0], begin[2], 1500);
  return out;
}

/** What of a body's details the simulation reads. The rest is for whoever paints it. */
const PLAYED: readonly string[] = ['state', 'broken', 'carried-by', 'roof'];
/** Everything the simulation reads, and nothing that is only looked at: what things are called, their colours and how settled a claim is can change without changing what can be done here. */
function hashOf(p: Omit<Place, 'hash'>): string {
  const roll = (xs: ArrayLike<number>): readonly number[] => {
    let a = 0x1b56, b = 0x7a3d;
    for (let i = 0; i < xs.length; i++) { const v = xs[i] ?? 0; a = mix(a, v); b = mix(b, v ^ 0x5bd1e995); }
    return [a >>> 0, b >>> 0];
  };
  const g = p.ground;
  return sha256(canonical({
    id: p.id, year: p.year, seed: p.seed, dials: p.dials, start: p.start, ...(p.facing === undefined ? {} : { facing: p.facing }), exits: p.exits.map((e) => [e.to, e.at]), paths: p.paths,
    ground: { n: g.n, cell: g.cell, sea: g.sea, y: roll(g.y), base: roll(g.base), kind: roll(g.kind), owner: roll(g.owner) },
    sites: p.sites.map((s) => [s.id, s.form, s.stuff, s.at, s.turn, s.size, s.m, s.names, s.side ? [s.side.paradox, s.side.i, s.side.of, s.side.out === true] : null, PLAYED.map((k) => s.params[k] ?? null)]),
    beings: p.beings.map((b) => [b.id, b.form, b.at, b.turn, b.pace]),
  }));
}

/** Where a visitor should arrive: where it was said, or the south side, moved clear of whatever stands there. */
function arrival(world: World, place: Id, yard: Yard): { readonly x: number; readonly z: number; readonly deck: boolean } {
  const { land, half } = yard, said = pointOf(world.get(place, 'start')), edge = half - 1500, hold = (v: number): number => Math.min(edge, Math.max(-edge, v));
  const [x0, z0] = said ? [hold(said[0]), hold(said[1])] : [0, Math.floor(half * 0.55)];
  const solid = yard.placed.filter((d) => weightOf(d) === 'solid').map((d) => ({ d, o: outline(d) }));
  if (said && solid.some(({ d, o }) => FORM.get(d.form)?.foot === 'deck' && isHere(d) && meets(o, disc(x0, z0, 1), -300))) return { x: x0, z: z0, deck: true };
  for (const dry of said ? [false] : [true, false]) for (let r = 0; r <= half * 3; r += 250) for (let k = 0; k < (r === 0 ? 1 : 16); k++) {
    const [x, z] = toWorld({ x: x0, z: z0, turn: k * 64 }, 0, -r);
    if (Math.abs(x) <= edge && Math.abs(z) <= edge && (!dry || landAt(land, x, z) >= land.sea + land.rise + 200) && solid.every(({ o }) => !meets(o, disc(x, z, 900), 0))) return { x, z, deck: false };
  }
  return { x: x0, z: z0, deck: false };
}

/** The cell a visitor begins in, and every cell that can be walked to from there. Someone put down on a rock, or walled in, is moved to the widest ground there is. */
function footing(g: Place['ground'], start: { readonly x: number; readonly z: number }, canStand: (c: number) => boolean): { readonly first: number; readonly near: Uint8Array } {
  const size = (r: Uint8Array): number => r.reduce((n, x) => n + x, 0);
  const first = nearest(g, start.x, start.z, canStand), near = reach(g, first, g.sea, firm), least = size(near);
  if (least >= ROCK) return { first, near };
  let best = near, most = least * 4;
  const seen = Uint8Array.from(near);
  for (let c = 0; c < seen.length; c++) {
    if (seen[c] === 1 || !canStand(c)) continue;
    const r = reach(g, c, g.sea, firm), n = size(r);
    for (let k = 0; k < r.length; k++) if (r[k] === 1) seen[k] = 1;
    if (n > most) { best = r; most = n; }
  }
  return best === near ? { first, near } : { first: nearest(g, start.x, start.z, (c) => best[c] === 1), near: best };
}

interface Way { readonly to: Id; readonly name: string; readonly at: Point | null; /** Which way it lies, where that can be told. */ readonly toward: number | null }
/** Every place that can be gone to from here: said outright, or because it leads here, or holds or is held by this one. A way to nowhere is not drawn. */
function waysOut(world: World, place: Id): Way[] {
  const isPlace = (id: Id | null): id is Id => id !== null && id !== place && world.get(id, 'kind') === 'place';
  const lead = (v: Val): { readonly to: Id | null; readonly at: Point | null; readonly name: Val | undefined } => {
    const bare = isRef(v) || typeof v === 'string', f = bare ? {} : fields(v);
    return { to: refOf(bare ? v : f['to']), at: pointOf(f['at']), name: f['name'] };
  };
  const held = (id: Id): Id | null => refOf(world.get(id, 'within')), mine = held(place), here = pointOf(world.get(place, 'lies'));
  /** The way another place lies on the map they are both on. */
  const compass = (id: Id): number | null => {
    const there = held(id) === mine ? pointOf(world.get(id, 'lies')) : null;
    return here && there && (here[0] !== there[0] || here[1] !== there[1]) ? bearing(there[0] - here[0], there[1] - here[1]) : null;
  };
  const out: Way[] = [], named = (id: Id, v?: Val): string => (typeof v === 'string' && v !== '' ? v : world.text(id, 'name', readable(id)));
  for (const l of world.all(place, 'leads').map(lead)) if (isPlace(l.to)) out.push({ to: l.to, name: named(l.to, l.name), at: l.at, toward: compass(l.to) });
  // Not in the order of the claims, which turns on what the way is called.
  out.sort((a, b) => by(a.to, b.to) || by(canonical(a.at), canonical(b.at)));
  const also = (test: (id: Id) => { readonly toward: number | null } | null): void => {
    for (const id of world.kind('place')) {
      const t = isPlace(id) && !out.some((w) => w.to === id) ? test(id) : null;
      if (t) out.push({ to: id, name: named(id), at: null, toward: compass(id) ?? t.toward });
    }
  };
  also((id) => {
    const back = world.all(id, 'leads').map(lead).find((l) => l.to === place);
    // The way back starts opposite the way that comes here.
    if (back) return { toward: back.at ? bearing(-back.at[0], -back.at[1]) : null };
    return held(id) === place || mine === id ? { toward: null } : null;
  });
  // A place nobody could leave leads at least to its neighbours in the same region.
  if (out.length === 0 && mine !== null) also((id) => (held(id) === mine ? { toward: null } : null));
  return out;
}

/** Species said to live here in some number: as many as are not already named. */
function herds(world: World, place: Id, lore: Lore, drawing: Drawing): { readonly id: Id; readonly members: readonly Draft[] }[] {
  const out: { readonly id: Id; readonly members: readonly Draft[] }[] = [];
  for (const id of world.kind('species')) {
    const many = Math.min(40, Math.floor(world.num(id, 'many', 0)));
    if (many <= 0 || ![...world.all(id, 'lives'), ...world.all(id, 'within')].some((v) => refOf(v) === place)) continue;
    const named = (lore.bodies.get(place) ?? []).filter((b) => refOf(world.get(b.id, 'species')) === id).length;
    const like = drawing.body(id, { place, via: null, hands: null, m: 'Asserted' }, 'creature');
    const facts = [...new Set([...like.facts, ...(lore.said.get(id) ?? []).filter((f) => f.p === 'many').map((f) => f.k)])].sort(by);
    out.push({ id, members: Array.from({ length: Math.max(0, many - named) }, (_, i): Draft => ({ ...like, id: `${id}~${named + i + 1}`, told: false, turn: die(drawing.seed, TURNED, i, tag(id), 1024), facts })) });
  }
  return out;
}
