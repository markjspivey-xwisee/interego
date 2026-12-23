/**
 * The shape of the land, what blocks it, what bridges it, and how to walk across it.
 *
 * Land comes from the place's `relief`. Every standing thing then gets a level pad of its own,
 * and the land between is held between skirts that rise and fall from those pads no steeper than
 * a person can walk. So nothing floats, nothing is buried, and there is no slope to be stuck on:
 * only water and walls stop anyone.
 *
 * A form's own frame has its front toward -z. A body turned by t carries its (x, z) to
 * (x cos t - z sin t, x sin t + z cos t), so a turn of 256 (a quarter) faces it east.
 */
import type { Dials, Ground, Id, Site, V3, Val, World } from './types.js';
import { FORM, UNFORMED, WORLD, filed } from './vocab.js';
import type { Foot } from './vocab.js';
import { cos1024, dist, fbm, isqrt, noise, sin1024 } from './fixed.js';

/** mm per cell. */
export const CELL = 500;
/** Sea level of a place with no sea. */
export const DRY = -1_000_000;
/** Depth a person can stand in, mm. */
export const WADE = 600;
/** Most a person can step up or down between neighbouring cells, mm. */
export const CLIMB = 700;
/** Side of a square in which footfalls are counted, mm, and the name of the square a point is in. */
export const TRACK = 2000;
export const track = (x: number, z: number): string => `${Math.floor(x / TRACK)},${Math.floor(z / TRACK)}`;
/** Footfalls that make a trail as good as it gets, and what a step onto one then costs, thousandths. */
const TROD = 30, EASY = 600;
/** How far below boards that let go the ground may be and still catch whoever is on them, mm. */
const CATCH = 400;

/** Steepest skirt and steepest open land, thousandths. */
const SLOPE = 600;
/** Pads reach this far past what stands on them, so a height read at the edge is still level. */
const HEM = 710;
/** Pads that touch may differ by a step. */
const STEP = 200;
/** Two bodies may be joined this deep, as a wall is to its gate. Any more is one inside the other. */
export const JOINT = 200;
/** How thick the rim of a ring is, mm. */
const RIM = 800;
/** Level ground kept at each end of a deck, mm. */
const LANDING = 1200;
/** Something low enough to set small things on. */
const SHELF = 1400;
/** Ground between a hull and anything built, mm. */
const QUAY = 1300;
const FLOATS: ReadonlySet<string> = new Set(['boat', 'ship']);
/** Forms that are wider above than they are at the foot: thousandths of the width that stop a walker, and that nothing else may stand in. */
const CROWN: Readonly<Record<string, readonly [number, number]>> = { tree: [160, 500], fungus: [400, 800] };

// ── what a body stands on ───────────────────────────────────────────────────────────────

/** The outline of a body on the ground, mm. A disc when `r` is above 0, else a box of half sizes `hw`, `hd`. */
export interface Outline {
  readonly x: number; readonly z: number; readonly turn: number;
  readonly r: number; readonly hw: number; readonly hd: number;
  /** Radius that is open inside a ring. */
  readonly hollow: number;
}
/** How a body is treated when things are set out: `solid` keeps others off, `loose` is small enough to lie on a table, `soft` can be walked through. */
export type Weight = 'solid' | 'loose' | 'soft';

const footOf = (form: string): Foot => (FORM.get(form) ?? UNFORMED).foot;
export function weightOf(s: Pick<Site, 'form' | 'size'>): Weight {
  if (footOf(s.form) !== 'none' || s.form === UNFORMED.name) return 'solid';
  return s.size[0] <= 1200 && s.size[2] <= 1200 && FORM.get(s.form)?.group === 'sign' ? 'loose' : 'soft';
}
/** Whether a body is really there in this reading: not guessed, not denied, not the side that was left out, not in someone's hands. */
export const isHere = (s: Site): boolean => s.m === 'Asserted' && s.side?.out !== true && s.params['carried-by'] === undefined;

export function outline(s: Pick<Site, 'form' | 'size' | 'at' | 'turn'>): Outline {
  const [w, , d] = s.size, at = { x: s.at[0], z: s.at[2], turn: s.turn }, foot = footOf(s.form);
  const wide = Math.max(w, d) >> 1;
  if (foot === 'round' || weightOf(s) === 'loose') {
    const crown = filed(CROWN, s.form);
    return { ...at, r: Math.max(150, crown ? Math.floor((wide * crown[1]) / 1000) : wide), hw: 0, hd: 0, hollow: 0 };
  }
  if (foot === 'ring') return { ...at, r: wide, hw: 0, hd: 0, hollow: Math.max(0, (Math.min(w, d) >> 1) - RIM) };
  return { ...at, r: 0, hw: Math.max(100, w >> 1), hd: Math.max(100, d >> 1), hollow: 0 };
}
/** A deck's outline with the ground it lands on. */
const withLandings = (s: Pick<Site, 'form' | 'size' | 'at' | 'turn'>, o: Outline): Outline =>
  footOf(s.form) === 'deck' ? { ...o, hd: o.hd + LANDING } : o;

const toLocal = (o: Pick<Outline, 'x' | 'z' | 'turn'>, x: number, z: number): [number, number] => {
  const dx = x - o.x, dz = z - o.z, c = cos1024(o.turn), s = sin1024(o.turn);
  return [Math.round((dx * c + dz * s) / 1000), Math.round((dz * c - dx * s) / 1000)];
};
export const toWorld = (o: Pick<Outline, 'x' | 'z' | 'turn'>, lx: number, lz: number): [number, number] => {
  const c = cos1024(o.turn), s = sin1024(o.turn);
  return [o.x + Math.round((lx * c - lz * s) / 1000), o.z + Math.round((lx * s + lz * c) / 1000)];
};
const corners = (o: Outline): (readonly [number, number])[] =>
  [toWorld(o, -o.hw, -o.hd), toWorld(o, o.hw, -o.hd), toWorld(o, o.hw, o.hd), toWorld(o, -o.hw, o.hd)];
/** mm from a point to an outline; 0 inside. */
export function away(o: Outline, x: number, z: number): number {
  if (o.r > 0) return Math.max(0, dist(x, z, o.x, o.z) - o.r);
  const [lx, lz] = toLocal(o, x, z), ex = Math.max(0, Math.abs(lx) - o.hw), ez = Math.max(0, Math.abs(lz) - o.hd);
  return ex === 0 ? ez : ez === 0 ? ex : isqrt(ex * ex + ez * ez);
}
/** Whether b lies wholly in the open middle of a ring. */
const insideRing = (a: Outline, b: Outline): boolean => a.hollow > 0 && (b.r > 0
  ? dist(a.x, a.z, b.x, b.z) + b.r <= a.hollow
  : corners(b).every(([x, z]) => dist(x, z, a.x, a.z) <= a.hollow));
/** Whether two outlines come nearer than `gap`. A negative gap lets them overlap by that much. */
export function meets(a: Outline, b: Outline, gap: number): boolean {
  const cx = b.x - a.x, cz = b.z - a.z;
  const reach = (a.r || a.hw + a.hd) + (b.r || b.hw + b.hd) + gap;
  if (Math.abs(cx) >= reach || Math.abs(cz) >= reach) return false;
  if (insideRing(a, b) || insideRing(b, a)) return false;
  if (a.r > 0 && b.r > 0) return dist(a.x, a.z, b.x, b.z) < a.r + b.r + gap;
  if (a.r > 0 || b.r > 0) {
    const [disc, box] = a.r > 0 ? [a, b] : [b, a];
    const d = away(box, disc.x, disc.z);
    if (d > 0) return d < disc.r + gap;
    const [lx, lz] = toLocal(box, disc.x, disc.z);
    return Math.min(box.hw - Math.abs(lx), box.hd - Math.abs(lz)) + disc.r + gap > 0;
  }
  // Two boxes are apart if some side of either one has the other wholly beyond it.
  for (const [p, q] of [[a, b], [b, a]] as const) {
    const t = q.turn - p.turn, c = Math.abs(cos1024(t)), s = Math.abs(sin1024(t)), [lx, lz] = toLocal(p, q.x, q.z);
    if (Math.abs(lx) >= p.hw + Math.floor((q.hw * c + q.hd * s) / 1000) + gap) return false;
    if (Math.abs(lz) >= p.hd + Math.floor((q.hw * s + q.hd * c) / 1000) + gap) return false;
  }
  return true;
}
/** The near (+z) or far (-z) end of a deck. */
const endOf = (o: Outline, sign: 1 | -1): [number, number] => toWorld(o, 0, sign * o.hd);
/** Whether two decks run on, end to end. Only another stair's head leads onto the foot of a stair. */
const joins = (a: Site, oa: Outline, b: Site, ob: Outline): boolean => ([1, -1] as const).some((i) => ([1, -1] as const).some((j) => {
  const up = a.form === 'stair', on = b.form === 'stair';
  if ((up && i === 1 && !(on && j === -1)) || (on && j === 1 && !(up && i === -1))) return false;
  const [p, q] = [endOf(oa, i), endOf(ob, j)];
  return dist(p[0], p[1], q[0], q[1]) <= LANDING;
}));
/** How far the end of a wall may be let into something else that stands: walls meet at corners, and run into towers and rock. */
function bite(wall: Site, into: Site): number {
  const slim = (s: Site): boolean => footOf(s.form) === 'box' && !floats(s) && s.size[0] >= 4 * s.size[2];
  if (!slim(wall) || floats(into)) return 0;
  return Math.min(slim(into) ? into.size[2] + 200 : 2500, Math.floor(wall.size[0] / 6));
}
/** Whether two bodies may stand where they are, `gap` apart. Decks keep the ground they land on clear, except for a deck that runs on from them. */
export function crowds(a: Site, b: Site, gap: number): boolean {
  // Most bodies are nowhere near each other, and this is asked of every pair for every spot that is tried.
  const far = ((a.size[0] + a.size[2] + b.size[0] + b.size[2]) >> 1) + Math.max(0, gap) + 2 * LANDING + QUAY + 600;
  if (Math.abs(a.at[0] - b.at[0]) > far || Math.abs(a.at[2] - b.at[2]) > far) return false;
  const wa = weightOf(a), wb = weightOf(b);
  if (wa === 'soft' || wb === 'soft') return false;
  const oa = outline(a), ob = outline(b);
  if (wa === 'loose' && wb === 'loose') return dist(oa.x, oa.z, ob.x, ob.z) < 300;
  if (wa === 'loose' || wb === 'loose') {
    const [thing, host, o] = wa === 'loose' ? [oa, b, ob] : [ob, a, oa];
    return holdsUp(host, o, thing.x, thing.z) === null && meets(oa, ob, Math.max(gap, -JOINT));
  }
  const da = footOf(a.form) === 'deck', db = footOf(b.form) === 'deck';
  // A hull needs water round it, and a wall's foot needs earth.
  const room = !da && !db && (floats(a) || floats(b)) ? gap + QUAY : gap;
  // A deck brings its own banks with it, so it will not go inside a ring.
  const plain = (o: Outline): Outline => (da || db ? { ...o, hollow: 0 } : o);
  const joined = da && db && joins(a, oa, b, ob);
  const less = (s: Site, into: Site, o: Outline): Outline => { const by = da || db ? 0 : bite(s, into); return by > 0 ? { ...o, hw: o.hw - by } : o; };
  return meets(plain(joined ? oa : withLandings(a, less(a, b, oa))), plain(joined ? ob : withLandings(b, less(b, a, ob))), room);
}
/** Height above its foot at which a low solid body carries what is set down on it, or null. */
function holdsUp(s: Site, o: Outline, x: number, z: number): number | null {
  const foot = footOf(s.form);
  return (foot === 'box' || foot === 'round') && FORM.get(s.form)?.group !== 'body' && s.size[1] <= SHELF && away(o, x, z) === 0 ? s.size[1] : null;
}
const distance = (a: Outline, b: Outline): number => {
  if (a.r > 0) return Math.max(0, away(b, a.x, a.z) - a.r);
  if (b.r > 0) return Math.max(0, away(a, b.x, b.z) - b.r);
  if (meets(a, b, 0)) return 0;
  let d = Number.MAX_SAFE_INTEGER;
  for (const [x, z] of corners(a)) d = Math.min(d, away(b, x, z));
  for (const [x, z] of corners(b)) d = Math.min(d, away(a, x, z));
  return d;
};
/** Whether a body stops a walker at a point of its own frame. */
function blocks(s: Site, lx: number, lz: number): boolean {
  const hw = s.size[0] >> 1, hd = s.size[2] >> 1, ax = Math.abs(lx), az = Math.abs(lz);
  switch (footOf(s.form)) {
    case 'none': case 'deck': return false;
    case 'round': { const r = Math.max(360, Math.floor((Math.max(hw, hd) * (filed(CROWN, s.form)?.[0] ?? 1000)) / 1000)); return ax * ax + az * az <= r * r; }
    // Never thinner than a cell is wide, or a walker would slip between the cells of a fence.
    case 'box': return ax <= Math.max(260, hw) && az <= Math.max(260, hd);
    case 'gate': return ax <= hw && ax >= hw - Math.max(450, Math.floor((hw * 3) / 10)) && az <= Math.max(260, hd);
    case 'ring': {
      const r = isqrt(ax * ax + az * az), door = Math.max(1000, hw >> 2);
      return r <= Math.max(hw, hd) && r >= Math.min(hw, hd) - RIM && !(lz < 0 && ax < door);
    }
  }
}
/** Height of a deck's boards above its foot at a point along its depth, or null where there are none. */
export function boards(s: Pick<Site, 'form' | 'size' | 'params'>, lx: number, lz: number): number | null {
  if (footOf(s.form) !== 'deck') return null;
  const [w, h, d] = s.size, hd = d >> 1;
  if (Math.abs(lx) > Math.max(600, w >> 1) || Math.abs(lz) > hd + 100) return null;
  if (s.form === 'stair') return Math.floor((h * Math.min(d - 500, Math.max(0, hd - 250 - lz))) / (d - 500));
  const broken = s.params['broken'];
  if (typeof broken === 'number' && broken > 0 && Math.abs(lz) * 1000 < hd * Math.min(900, Math.round(broken * 1000))) return null;
  return h;
}
/** How deep a hull sits, mm, or null for what does not float. */
const draught = (s: Pick<Site, 'form' | 'size'>): number | null => (FLOATS.has(s.form) ? Math.min(1000, s.size[1] >> 2) : null);
export const floats = (s: Pick<Site, 'form' | 'size'>): boolean => FLOATS.has(s.form);
export function afloat(land: Land, s: Pick<Site, 'form' | 'size' | 'at'>): boolean {
  const d = draught(s);
  return d !== null && land.sea - landAt(land, s.at[0], s.at[2]) >= d + 150;
}

// ── the land before anything stood on it ────────────────────────────────────────────────

export interface Land {
  readonly n: number;
  readonly y: Int32Array;
  readonly sea: number;
  /** How much higher the sea can come, mm. */
  readonly rise: number;
}
/** The fields of a claim that should hold a map; none when it holds something else. */
export const fields = (v: Val | undefined): Readonly<Record<string, Val>> =>
  (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, Val>> : {});
/** A number out of a claim, scaled and held between limits. Claims come from strangers. */
export const amount = (v: Val | undefined, scale: number, lo: number, hi: number, otherwise: number): number =>
  Math.min(hi, Math.max(lo, typeof v === 'number' ? Math.round(v * scale) : otherwise));
export function pointOf(v: Val | undefined): [number, number] | null {
  if (!Array.isArray(v)) return null;
  const xs = v as readonly Val[], x = xs[0], z = xs.length > 2 ? xs[2] : xs[1];
  return typeof x === 'number' && typeof z === 'number' ? [amount(x, 1000, -80_000, 80_000, 0), amount(z, 1000, -80_000, 80_000, 0)] : null;
}

/** A dial as it is turned here: what is said of the place wins over what is said of the world. */
export const dial = (world: World, place: Id, p: string): Val | undefined => world.get(place, p) ?? world.get(WORLD, p);
const saidSpan = (world: World, place: Id): number => amount(world.get(place, 'span'), 1000, 40_000, 160_000, 80_000);
/** mm across. Wider than was said when what stands there would not fit. */
export function spanOf(world: World, place: Id, sites: readonly Site[]): number {
  let room = 0, far = 0;
  for (const s of sites) {
    if (weightOf(s) === 'solid') room += Math.floor(((s.size[0] + 2000) * (s.size[2] + 2000)) / 1000);
    far = Math.max(far, Math.abs(s.at[0]) + 3000, Math.abs(s.at[2]) + 3000);
  }
  return Math.min(160_000, Math.ceil(Math.max(saidSpan(world, place), isqrt(room * 3000), far * 2) / 2000) * 2000);
}

const smooth = (t: number): number => { const u = Math.min(1000, Math.max(0, t)); return Math.floor((u * u * (3000 - 2 * u)) / 1_000_000); };
const RELIEF: Readonly<Record<string, number>> = { island: 6000, valley: 8000, plain: 1000, ridge: 7000, bowl: 6000, shelf: 5000, terraces: 8000 };

/** Bare terrain from the `relief` and `sea` claims. The shape is that of the span that was said; a place that had to grow has more around it, not a different hill. */
export function landOf(world: World, place: Id, seed: number, span: number): Land {
  const said = world.get(place, 'relief'), relief = fields(said);
  const word = typeof relief['kind'] === 'string' ? relief['kind'] : typeof said === 'string' ? said : 'plain';
  const kind = filed(RELIEF, word) === undefined ? 'plain' : word;
  const high = amount(relief['high'], 1000, 0, 30_000, RELIEF[kind] ?? 1000);
  const rough = amount(relief['rough'], 1000, 0, 1000, 300);
  const water = world.get(place, 'sea'), sea = typeof water === 'number' ? amount(water, 1000, -20_000, 20_000, 0) : kind === 'island' ? 0 : DRY;
  const rise = sea === DRY ? 0 : amount(fields(dial(world, place, 'tide'))['rise'], 1000, 0, 10_000, 0);
  const n = Math.floor(span / CELL), edge = span / 2, across = saidSpan(world, place), half = Math.floor(across / 2), y = new Int32Array(n * n), bumps = Math.floor((rough * (1500 + Math.floor(high / 3))) / 1000);
  for (let j = 0; j < n; j++) {
    const z = j * CELL + CELL / 2 - edge, w1 = noise(seed ^ 0x51, 0, z, half) - 500;
    for (let i = 0; i < n; i++) {
      const x = i * CELL + CELL / 2 - edge;
      const bend = kind === 'plain' ? 0 : noise(seed ^ 0x77, x, z, Math.floor(across / 4)) - 500;
      let h = 0;
      if (kind === 'island') {
        const q = Math.floor((dist(x, z, 0, 0) * 1000) / half) + Math.floor(bend * 0.3);
        h = q < 800 ? Math.floor((high * (640_000 - q * Math.abs(q))) / 640_000) : -Math.min(6000, Math.floor(((q - 800) * (2 * high + 4000)) / 800));
        h += sea === DRY ? 0 : sea;
      } else if (kind === 'valley') {
        h = Math.floor((high * smooth(Math.floor((Math.abs(x - Math.floor((w1 * half) / 1400)) * 1000) / half))) / 1000);
      } else if (kind === 'ridge') {
        const w2 = noise(seed ^ 0x51, x, 0, half) - 500;
        h = Math.floor((high * (1000 - smooth(Math.floor((Math.abs(z - Math.floor((w2 * half) / 1400)) * 1000) / half)))) / 1000);
      } else if (kind === 'bowl') {
        h = Math.floor((high * smooth(Math.floor((dist(x, z, 0, 0) * 1000) / half) + Math.floor(bend / 5))) / 1000);
      } else if (kind === 'shelf' || kind === 'terraces') {
        // 0 at the north edge, 1000 at the south.
        const t = Math.min(1000, Math.max(0, Math.floor(((z + half) * 1000) / across) + Math.floor(bend / 5)));
        if (kind === 'shelf') h = Math.floor((high * (1000 - smooth(Math.floor((t - 350) * 2.5)))) / 1000) - 3 * smooth((t - 750) * 4);
        else { const u = (1000 - t) * 4, k = Math.floor(u / 1000); h = Math.floor((high * (k * 1000 + smooth(Math.floor(((u - k * 1000 - 650) * 1000) / 350)))) / 4000); }
      }
      y[j * n + i] = h + Math.floor(((fbm(seed, x, z, 14_000, 3) - 500) * bumps) / 400);
    }
  }
  ease(y, n);
  return { n, y, sea, rise };
}
/** Shaves whatever is too steep to walk. */
function ease(y: Int32Array, n: number): void {
  const near = Math.floor((CELL * SLOPE) / 1000), over = Math.floor((near * 1414) / 1000);
  const cut = (c: number, i: number, j: number, di: number, dj: number, by: number): void => {
    if (i + di < 0 || i + di >= n || j + dj < 0 || j + dj >= n) return;
    const h = (y[c + dj * n + di] ?? 0) + by;
    if (h < (y[c] ?? 0)) y[c] = h;
  };
  for (let c = 0; c < n * n; c++) { const i = c % n, j = (c - i) / n; cut(c, i, j, -1, 0, near); cut(c, i, j, 0, -1, near); cut(c, i, j, -1, -1, over); cut(c, i, j, 1, -1, over); }
  for (let c = n * n - 1; c >= 0; c--) { const i = c % n, j = (c - i) / n; cut(c, i, j, 1, 0, near); cut(c, i, j, 0, 1, near); cut(c, i, j, 1, 1, over); cut(c, i, j, -1, 1, over); }
}
export function landAt(land: Land, x: number, z: number): number {
  const half = (land.n * CELL) / 2, hold = (v: number): number => Math.min(land.n - 1, Math.max(0, Math.floor((v + half) / CELL)));
  return land.y[hold(z) * land.n + hold(x)] ?? 0;
}

// ── laying the ground ───────────────────────────────────────────────────────────────────

/** A piece of level ground. Pads that share a level move together, `off` apart. */
interface Pad { readonly level: number; readonly off: number; readonly o: Outline; /** How far past the outline it stays level. */ readonly hem: number; /** Who has the say where two share a cell: a body, then a landing, then anything soft. */ readonly rank: 0 | 1 | 2; /** The stair whose head it is. */ readonly head?: number }
interface Bound { readonly lo: Int32Array; readonly hi: Int32Array }
const within = (b: Bound, c: number, h: number): number => Math.min(b.hi[c] ?? h, Math.max(b.lo[c] ?? h, h));
/** Height a skirt has gained at a distance: level at the pad, then no steeper than a walker can manage. */
const skirt = (d: number): number => (d <= 0 ? 0 : Math.floor((SLOPE * d * d) / ((d + 1500) * 1000)));
const between = (d: number): number => STEP + 2 * skirt(Math.max(0, d) >> 1);

export interface Laid {
  readonly ground: Ground;
  /** Height of each site's foot, mm, in the order the sites were given. */
  readonly foot: readonly number[];
  /** Stairs that rise further than the ground about them can follow. */
  readonly hemmed: readonly number[];
}
/** Lays ground under sites that have already been set out. `flats` are places to keep level and dry though nothing stands there. */
export function lay(land: Land, world: World, place: Id, sites: readonly Site[], flats: readonly { readonly x: number; readonly z: number; readonly r: number }[] = []): Laid {
  const { n, sea, rise } = land, half = (n * CELL) / 2;
  const pads: Pad[] = [], level: number[] = [], least: number[] = [], own: number[] = sites.map(() => -1);
  const outlines = sites.map(outline), rings = sites.filter((s) => isHere(s) && footOf(s.form) === 'ring').map(outline);
  // A boat under a dome is on a floor, whatever was there before the dome.
  const floating = sites.map((s) => afloat(land, s) && !rings.some((o) => away(o, s.at[0], s.at[2]) === 0));
  const mean = (o: Outline): number => {
    const w = o.r || o.hw, d = o.r || o.hd;
    let sum = 0;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const [x, z] = toWorld(o, Math.floor((w * a) / 2), Math.floor((d * b) / 2)); sum += landAt(land, x, z); }
    return Math.floor(sum / 25);
  };
  const newLevel = (h: number, min: number): number => { level.push(Math.max(h, min)); least.push(min); return level.length - 1; };
  const dry = sea === DRY ? DRY : sea + rise + 300;

  // Solid things first, so that where a grove and a house share ground the house has the say.
  const order = sites.map((_, i) => i).filter((i) => {
    const s = sites[i];
    return s !== undefined && s.m === 'Asserted' && s.params['carried-by'] === undefined && !floating[i] && weightOf(s) !== 'loose' && FORM.get(s.form)?.group !== 'body';
  }).sort((a, b) => Number(weightOf(sites[a] as Site) === 'soft') - Number(weightOf(sites[b] as Site) === 'soft') || Number(sites[b]?.form === 'stair') - Number(sites[a]?.form === 'stair') || a - b);
  /** How far above its level a site's foot is: a bridge that runs on from the head of a stair is carried up with it. */
  const lift: number[] = sites.map(() => 0);
  for (const i of order) {
    const s = sites[i] as Site, o = outlines[i] as Outline;
    // The sides of one dispute stand on the same ground when they stand in the same place.
    const twin = order.find((k) => k !== i && own[k] !== -1 && sites[k]?.id === s.id && meets(outlines[k] as Outline, o, 0));
    if (footOf(s.form) === 'deck') {
      const end = (sign: 1 | -1): Outline => { const [x, z] = toWorld(o, 0, sign * (o.hd + (LANDING >> 1) - 100)); return { x, z, turn: o.turn, r: 0, hw: Math.max(600, o.hw), hd: LANDING >> 1, hollow: 0 }; };
      const near = end(1), far = end(-1), a = mean(near), b = mean(far), stair = s.form === 'stair';
      const below = twin !== undefined ? undefined : order.find((k) => {
        if (k === i || own[k] === -1 || sites[k]?.form !== 'stair') return false;
        const head = endOf(outlines[k] as Outline, -1);
        return (stair ? [1] as const : [1, -1] as const).some((e) => { const p = endOf(o, e); return dist(p[0], p[1], head[0], head[1]) <= LANDING; });
      });
      const on = twin ?? below, up = twin !== undefined ? lift[twin] ?? 0 : below !== undefined ? (lift[below] ?? 0) + (sites[below]?.size[1] ?? 0) : 0;
      const min = stair ? (sea === DRY ? DRY : sea) : dry, at = on !== undefined ? own[on] as number : newLevel(stair ? a : Math.max(a, b), min);
      if (below !== undefined && min !== DRY) least[at] = Math.max(least[at] ?? DRY, min - up);
      own[i] = at; lift[i] = up;
      // The side that was left out is seen, but the ground is as the reading has it.
      if (s.side?.out) continue;
      // A pier runs out over water: only an end that has ground gets any.
      const wet = (h: number): boolean => s.form === 'pier' && sea !== DRY && h < sea && h < Math.max(a, b);
      if (!wet(a)) pads.push({ level: at, off: up, o: near, hem: 250, rank: 1, ...(below !== undefined ? { head: below } : {}) });
      if (!wet(b)) pads.push({ level: at, off: up + (stair ? s.size[1] : 0), o: far, hem: 250, rank: 1, ...(stair || below !== undefined ? { head: stair ? i : below as number } : {}) });
      continue;
    }
    // What people build or plant does not stand in the sea, small stones apart.
    const keep = sea === DRY ? DRY : weightOf(s) === 'solid' && s.size[0] >= 1500 && s.form !== 'rocks' ? sea + 200 : sea - 2000;
    const at = twin !== undefined ? own[twin] as number : newLevel(mean(o), keep);
    own[i] = at;
    // A deck needs the ground at each end as it is, whatever else is said to be there.
    if (s.side?.out && footOf(sites[twin ?? -1]?.form ?? '') === 'deck') continue;
    pads.push({ level: at, off: 0, o, hem: HEM, rank: weightOf(s) === 'soft' ? 2 : 0 });
  }
  for (const f of flats) {
    const o: Outline = { x: f.x, z: f.z, turn: 0, r: f.r, hw: 0, hd: 0, hollow: 0 };
    pads.push({ level: newLevel(mean(o), dry), off: 0, o, hem: 0, rank: 0 });
  }
  for (const [v, min] of least.entries()) level[v] = Math.max(level[v] ?? 0, min);
  const hemmed = agree(pads, level, least);

  // Hold the land between the skirts of every pad.
  const cells = n * n, base = Int32Array.from(land.y), pinned = new Int16Array(cells).fill(-1), near = new Int32Array(cells).fill(2_000_000_000);
  // Least and most the land may be at each cell, for the sake of fields, then for the sake of what is built.
  const bounds = [0, 1].map(() => ({ lo: new Int32Array(cells).fill(-2_000_000_000), hi: new Int32Array(cells).fill(2_000_000_000) })) as [Bound, Bound];
  let top = -2_000_000_000, low = 2_000_000_000;
  for (const h of land.y) { if (h > top) top = h; if (h < low) low = h; }
  const hold = (v: number): number => Math.min(n - 1, Math.max(0, v));
  pads.forEach((p, k) => {
    const h = (level[p.level] ?? 0) + p.off, most = Math.max(Math.abs(h - top), Math.abs(h - low));
    let reach = 1000;
    while (skirt(reach) < most) reach += 1000;
    const r = (p.o.r || isqrt(p.o.hw * p.o.hw + p.o.hd * p.o.hd)) + p.hem + reach;
    const i0 = hold(Math.floor((p.o.x - r + half) / CELL)), i1 = hold(Math.floor((p.o.x + r + half) / CELL));
    const j0 = hold(Math.floor((p.o.z - r + half) / CELL)), j1 = hold(Math.floor((p.o.z + r + half) / CELL));
    const c = cos1024(p.o.turn), s = sin1024(p.o.turn), { hw, hd } = p.o, disc = p.o.r, { lo, hi } = bounds[p.rank === 2 ? 0 : 1];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * CELL + CELL / 2 - half - p.o.x, dz = j * CELL + CELL / 2 - half - p.o.z, at = j * n + i;
      let d: number;
      if (disc > 0) d = Math.max(0, Math.floor(Math.sqrt(dx * dx + dz * dz)) - disc);
      else {
        const ex = Math.max(0, Math.abs(Math.round((dx * c + dz * s) / 1000)) - hw), ez = Math.max(0, Math.abs(Math.round((dz * c - dx * s) / 1000)) - hd);
        d = ex === 0 ? ez : ez === 0 ? ex : Math.floor(Math.sqrt(ex * ex + ez * ez));
      }
      const claim = d + p.rank * 400;
      if (d <= p.hem && claim < (near[at] ?? 0)) { near[at] = claim; pinned[at] = k; }
      const g = skirt(d - p.hem);
      if (h - g > (lo[at] ?? 0)) lo[at] = h - g;
      if (h + g < (hi[at] ?? 0)) hi[at] = h + g;
    }
  });
  for (let c = 0; c < cells; c++) {
    const p = pads[pinned[c] ?? -1];
    const h = p ? (level[p.level] ?? 0) + p.off : base[c] ?? 0;
    // A field is level too, but it gives way to the banks of whatever is built in it.
    base[c] = p && p.rank < 2 ? h : within(bounds[1], c, p ? h : within(bounds[0], c, h));
    if (p && p.rank === 2 && h !== base[c]) pinned[c] = -1;
  }

  const kind = new Uint8Array(cells), owner = new Int16Array(cells).fill(-1);
  const trodden = pathsOf(world, place), onPath = new Uint8Array(cells);
  for (const p of trodden) alongPath(p, n, (c) => { onPath[c] = 1; });
  soften(base, n, (c) => pinned[c] === -1, 2);
  soften(base, n, (c) => pinned[c] === -1 && onPath[c] === 1, 6);

  // Dredge under hulls, cut the land back from under decks, and mark what is what.
  const y = new Int32Array(cells);
  const cover = (o: Outline, more: number, f: (c: number, lx: number, lz: number) => void): void => {
    const r = (o.r || isqrt(o.hw * o.hw + o.hd * o.hd)) + more;
    for (let j = hold(Math.floor((o.z - r + half) / CELL)); j <= hold(Math.floor((o.z + r + half) / CELL)); j++) {
      for (let i = hold(Math.floor((o.x - r + half) / CELL)); i <= hold(Math.floor((o.x + r + half) / CELL)); i++) {
        const [lx, lz] = toLocal(o, i * CELL + CELL / 2 - half, j * CELL + CELL / 2 - half);
        f(j * n + i, lx, lz);
      }
    }
  };
  const foot = sites.map((s, i): number => {
    const v = own[i] ?? -1, h = (level[v] ?? 0) + (lift[i] ?? 0);
    if (floating[i]) return sea - (draught(s) ?? 0);
    if (v === -1) return DRY;
    return footOf(s.form) === 'deck' && s.form !== 'stair' ? h - s.size[1] : h;
  });
  sites.forEach((s, i) => {
    if (!floating[i] || !isHere(s)) return;
    const o = outlines[i] as Outline, bed = (foot[i] ?? 0) - 300;
    cover(o, 400, (c, lx, lz) => { if (Math.max(Math.abs(lx) - o.hw, Math.abs(lz) - o.hd) <= 400) base[c] = Math.min(base[c] ?? 0, bed); });
  });
  y.set(base);
  // The widest last: where a wall is let into a tower, the cell is the tower's.
  sites.map((_, i) => i).filter((i) => isHere(sites[i] as Site) && FORM.get(sites[i]?.form ?? '')?.group !== 'body')
    .sort((a, b) => broad(sites[a] as Site) - broad(sites[b] as Site) || b - a)
    .forEach((i) => { const s = sites[i] as Site; cover(outlines[i] as Outline, 800, (c, lx, lz) => { if (blocks(s, lx, lz)) { kind[c] = 2; owner[c] = i; y[c] = base[c] ?? 0; } }); });
  sites.forEach((s, i) => {
    if (!isHere(s) || footOf(s.form) !== 'deck') return;
    cover(outlines[i] as Outline, 1000, (c, lx, lz) => {
      const b = boards(s, lx, lz);
      if (b === null || kind[c] !== 0) return;
      const h = (foot[i] ?? 0) + b;
      y[c] = h; base[c] = Math.min(base[c] ?? 0, h - 200); kind[c] = 3; owner[c] = i;
    });
  });
  for (let c = 0; c < cells; c++) if (kind[c] === 0) kind[c] = sea - (base[c] ?? 0) > WADE ? 1 : onPath[c] === 1 ? 4 : 0;

  const ground: Ground = { n, cell: CELL, y, base, kind, owner, sea };
  // Small things lie on whatever is under them; guessed and denied ones stand on the ground as it is.
  sites.forEach((s, i) => {
    if (foot[i] !== DRY) return;
    let h = heightAt(ground, s.at[0], s.at[2]);
    if (weightOf(s) === 'loose' && s.params['carried-by'] === undefined) {
      sites.forEach((host, k) => { const up = isHere(host) && k !== i ? holdsUp(host, outlines[k] as Outline, s.at[0], s.at[2]) : null; if (up !== null && weightOf(host) === 'solid') h = (foot[k] ?? 0) + up; });
    }
    foot[i] = h;
  });
  return { ground, foot, hemmed };
}
const broad = (s: Site): number => s.size[0] * s.size[2];

/** Brings pads near each other to levels a walker can pass between. First each gives half; whatever is left, the lower one rises. */
function agree(pads: readonly Pad[], level: number[], least: readonly number[]): readonly number[] {
  const ties: { readonly a: number; readonly b: number; readonly off: number; readonly most: number; readonly heads: readonly number[] }[] = [];
  pads.forEach((p, i) => pads.forEach((q, j) => { if (j > i && p.level !== q.level) ties.push({ a: p.level, b: q.level, off: p.off - q.off, most: between(distance(p.o, q.o) - p.hem - q.hem), heads: [p.head, q.head].filter((h) => h !== undefined) }); }));
  const over = (t: (typeof ties)[number]): number => { const d = (level[t.a] ?? 0) + t.off - (level[t.b] ?? 0); return d > t.most ? d - t.most : d < -t.most ? d + t.most : 0; };
  for (let round = 0; round < 60; round++) {
    let calm = true;
    for (const t of ties) {
      const d = over(t);
      if (d === 0) continue;
      calm = false;
      const give = Math.trunc(d / 2) || d;
      level[t.a] = Math.max(least[t.a] ?? DRY, (level[t.a] ?? 0) - give);
      level[t.b] = Math.max(least[t.b] ?? DRY, (level[t.b] ?? 0) + give);
    }
    if (calm) return [];
  }
  const before = level.slice();
  const climb = (some: typeof ties): boolean => {
    for (let round = 0; round <= level.length + 1; round++) {
      let calm = true;
      for (const t of some) { const d = over(t); if (d !== 0) { calm = false; if (d > 0) level[t.b] = (level[t.b] ?? 0) + d; else level[t.a] = (level[t.a] ?? 0) - d; } }
      if (calm) return true;
    }
    return false;
  };
  if (climb(ties)) return [];
  // Something is hemmed in between the head of a stair and its foot, and everything would rise for ever. Let the stairhead be steep.
  before.forEach((h, i) => { level[i] = h; });
  climb(ties.filter((t) => t.off === 0));
  return [...new Set(ties.filter((t) => over(t) !== 0).flatMap((t) => t.heads))];
}
function soften(y: Int32Array, n: number, may: (c: number) => boolean, times: number): void {
  const was = new Int32Array(y.length);
  for (let t = 0; t < times; t++) {
    was.set(y);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const c = j * n + i;
      if (!may(c)) continue;
      let sum = 4;
      for (let k = c - n; k <= c + n; k += n) sum += (was[k - 1] ?? 0) + (was[k] ?? 0) + (was[k + 1] ?? 0);
      y[c] = Math.floor(sum / 9);
    }
  }
}

export interface Path { readonly points: readonly (readonly [number, number])[]; readonly width: number }
/** Paths said to exist, in mm, in the order the world gives them. */
export function pathsOf(world: World, place: Id): Path[] {
  const out: Path[] = [];
  for (const v of world.all(place, 'path')) {
    const raw = Array.isArray(v) ? v : fields(v)['points'];
    const points = Array.isArray(raw) ? (raw as readonly Val[]).slice(0, 64).map(pointOf).filter((p): p is [number, number] => p !== null) : [];
    if (points.length > 1) out.push({ points, width: amount(fields(v)['width'], 1000, 800, 8000, 2000) });
  }
  return out;
}
/** Calls f with every cell of an n-by-n grid that a path covers. */
function alongPath(p: Path, n: number, f: (c: number) => void): void {
  const half = (n * CELL) / 2, r = p.width >> 1, hold = (v: number): number => Math.min(n - 1, Math.max(0, Math.floor((v + half) / CELL)));
  for (let k = 1; k < p.points.length; k++) {
    const [ax, az] = p.points[k - 1] as readonly [number, number], [bx, bz] = p.points[k] as readonly [number, number];
    const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz;
    for (let j = hold(Math.min(az, bz) - r); j <= hold(Math.max(az, bz) + r); j++) for (let i = hold(Math.min(ax, bx) - r); i <= hold(Math.max(ax, bx) + r); i++) {
      const x = i * CELL + CELL / 2 - half, z = j * CELL + CELL / 2 - half;
      const t = len === 0 ? 0 : Math.min(1024, Math.max(0, Math.floor((((x - ax) * dx + (z - az) * dz) * 1024) / len)));
      if (dist(x, z, ax + Math.floor((dx * t) / 1024), az + Math.floor((dz * t) / 1024)) <= r) f(j * n + i);
    }
  }
}

/** Terrain from the place's claims, flattened under what stands on it, with decks, blocks, paths and water marked. */
export function layGround(world: World, place: Id, sites: readonly Site[], seed: number): Ground {
  return lay(landOf(world, place, seed, spanOf(world, place, sites)), world, place, sites).ground;
}

// ── walking on it ───────────────────────────────────────────────────────────────────────

/** The cell a point is in, or -1 outside the place. */
export function cellAt(g: Ground, x: number, z: number): number {
  const half = (g.n * g.cell) / 2, i = Math.floor((x + half) / g.cell), j = Math.floor((z + half) / g.cell);
  return i < 0 || j < 0 || i >= g.n || j >= g.n ? -1 : j * g.n + i;
}
/** The middle of a cell, mm. */
export const middle = (g: Ground, c: number): [number, number] =>
  [(c % g.n) * g.cell + g.cell / 2 - (g.n * g.cell) / 2, Math.floor(c / g.n) * g.cell + g.cell / 2 - (g.n * g.cell) / 2];

/** Of a site: true when it bears weight, false when it is there and will not, null when it is not there any more. */
export type Firm = (site: number) => boolean | null;
const always = (): boolean => true;
/** Height a walker comes to rest at in a cell. A deck nobody vouches for holds nobody up. */
const standing = (g: Ground, c: number, firm: Firm): number =>
  (g.kind[c] === 3 && firm(g.owner[c] ?? -1) === true ? g.y[c] : g.base[c]) ?? 0;
/** Height a foot is set down at. Boards look the same whether they will hold or not. */
const treading = (g: Ground, c: number, firm: Firm): number =>
  (g.kind[c] === 3 && firm(g.owner[c] ?? -1) !== null ? g.y[c] : g.base[c]) ?? 0;
/** Whether a cell is boards that will let go, with a drop or deep water under them. */
const lets = (g: Ground, c: number, sea: number, firm: Firm): boolean => {
  const low = g.base[c] ?? 0;
  return g.kind[c] === 3 && ((g.y[c] ?? 0) - low > CATCH || sea - low > WADE) && firm(g.owner[c] ?? -1) === false;
};

/**
 * Ground height at a point, mm, eased between cells. Outside the place it is the height at the edge.
 * On a deck it is the boards, unless `firm` says that deck will not bear: then it is the ground below.
 */
export function heightAt(g: Ground, x: number, z: number, firm: Firm = always): number {
  const n = g.n, half = (n * g.cell) / 2, top = n * g.cell - 1;
  const px = Math.min(top, Math.max(0, Math.round(x) + half)), pz = Math.min(top, Math.max(0, Math.round(z) + half));
  const c = Math.floor(pz / g.cell) * n + Math.floor(px / g.cell), deck = g.kind[c] === 3 && firm(g.owner[c] ?? -1) === true ? g.owner[c] : -1;
  const own = standing(g, c, firm);
  const fx = px - g.cell / 2, fz = pz - g.cell / 2, i = Math.floor(fx / g.cell), j = Math.floor(fz / g.cell), u = fx - i * g.cell, v = fz - j * g.cell;
  const at = (a: number, b: number): number => {
    if (a < 0 || b < 0 || a >= n || b >= n) return own;
    const k = b * n + a;
    // Boards and earth are different floors: never ease one into the other.
    if (deck !== -1) return g.kind[k] === 3 && g.owner[k] === deck ? g.y[k] ?? own : own;
    return g.kind[k] === 3 ? own : g.base[k] ?? own;
  };
  const a = at(i, j) * (g.cell - u) + at(i + 1, j) * u, b = at(i, j + 1) * (g.cell - u) + at(i + 1, j + 1) * u;
  return Math.floor((a * (g.cell - v) + b * v) / (g.cell * g.cell));
}
const openCell = (g: Ground, c: number, sea: number, firm: Firm): boolean =>
  !(g.kind[c] === 2 && firm(g.owner[c] ?? -1) === true) && sea - treading(g, c, firm) <= WADE;
/**
 * Whether a body may step here, given the tide and what is firm. A deck that is there and not firm is open: nothing about it stops a foot, and
 * whoever sets one on it falls. A wall that is not firm lets everyone through.
 */
export function open(g: Ground, x: number, z: number, sea: number, firm: Firm): boolean {
  const c = cellAt(g, x, z);
  return c !== -1 && openCell(g, c, sea, firm);
}
/** Whether a walker can step between two neighbouring cells: not up a wall of earth, nor off the side of a bridge. */
const stepable = (g: Ground, a: number, b: number, firm: Firm): boolean =>
  Math.abs(treading(g, a, firm) - treading(g, b, firm)) <= CLIMB || (g.kind[a] === 3 && g.kind[b] === 3 && g.owner[a] === g.owner[b]);
/** Whether a walker can go straight from one point to another nearby: open there, and no drop or climb on the way. */
export function canStep(g: Ground, ax: number, az: number, bx: number, bz: number, sea: number, firm: Firm): boolean {
  const a = cellAt(g, ax, az), b = cellAt(g, bx, bz);
  return b !== -1 && openCell(g, b, sea, firm) && (a === -1 || a === b || stepable(g, a, b, firm));
}

/** Every cell that can be walked to from a cell, marked 1. */
export function reach(g: Ground, from: number, sea: number, firm: Firm, into = new Uint8Array(g.n * g.n)): Uint8Array {
  const n = g.n, stack = [from];
  if (from < 0) return into;
  into[from] = 1;
  while (stack.length > 0) {
    const c = stack.pop() as number, i = c % n;
    for (const k of [i > 0 ? c - 1 : -1, i < n - 1 ? c + 1 : -1, c - n, c + n]) {
      if (k < 0 || k >= n * n || into[k] === 1 || !openCell(g, k, sea, firm) || !stepable(g, c, k, firm)) continue;
      into[k] = 1; stack.push(k);
    }
  }
  return into;
}
/** The nearest cell to a point that will do, ties to the lower index, or -1. */
export function nearest(g: Ground, x: number, z: number, will: (c: number) => boolean): number {
  const n = g.n, half = (n * g.cell) / 2;
  const ci = Math.min(n - 1, Math.max(0, Math.floor((x + half) / g.cell))), cj = Math.min(n - 1, Math.max(0, Math.floor((z + half) / g.cell)));
  let best = -1, far = Number.MAX_SAFE_INTEGER;
  for (let k = 0; k < n; k++) {
    if (best !== -1 && far <= (k - 1) * (k - 1) * g.cell * g.cell) break;
    for (let j = Math.max(0, cj - k); j <= Math.min(n - 1, cj + k); j++) {
      const rim = j === cj - k || j === cj + k;
      for (let i = ci - k; i <= ci + k; i += rim || k === 0 ? 1 : 2 * k) {
        if (i < 0 || i >= n) continue;
        const c = j * n + i, [mx, mz] = middle(g, c), d = (mx - x) * (mx - x) + (mz - z) * (mz - z);
        if ((d < far || (d === far && c < best)) && will(c)) { best = c; far = d; }
      }
    }
  }
  return best;
}

/** Working room for the search, kept between calls: a cell counts as seen only if it was stamped by this search. */
let room = 0, stamp = 0;
let seen = new Int32Array(0), cost = new Int32Array(0), back = new Int32Array(0), rank = new Float64Array(0), heap = new Int32Array(0), spot = new Int32Array(0);

/**
 * A* over cells, 8 ways, no corner cutting, ties broken by cell index. Returns mm waypoints, or null.
 *
 * `wary`: goes round boards that would let go, as anyone does who decides for themself. Not wary: walks onto them.
 * `worn`: footfalls by square, as `track` names them. Each makes the next step there a little cheaper, down to 60% at 30, so people follow trails.
 */
export function route(g: Ground, from: V3, to: V3, near: number, sea: number, firm: Firm, wary: boolean, worn: Readonly<Record<string, number>> = {}): (readonly [number, number])[] | null {
  const n = g.n, start = cellAt(g, from[0], from[2]), goal = cellAt(g, to[0], to[2]);
  if (start === -1) return null;
  if (room < n * n) { room = n * n; stamp = 0; seen = new Int32Array(room); cost = new Int32Array(room); back = new Int32Array(room); rank = new Float64Array(room); heap = new Int32Array(room); spot = new Int32Array(room); }
  if (++stamp > 2_000_000_000) { seen.fill(0); stamp = 1; }
  const straight = g.cell, slant = Math.floor((g.cell * 1414) / 1000), slack = Math.floor((near * 1083) / 1000);
  const [half, tx, tz] = [(n * g.cell) / 2, to[0], to[2]], trod = trails(g, worn), least = trod?.least ?? 1000;
  // Never more than what is left could cost if all of it were trail.
  const guess = (c: number): number => {
    const dx = Math.abs((c % n) * g.cell + g.cell / 2 - half - tx), dz = Math.abs(Math.floor(c / n) * g.cell + g.cell / 2 - half - tz);
    const left = Math.max(0, Math.floor(dx > dz ? dx + dz * 0.414 : dz + dx * 0.414) - slack);
    return trod ? Math.floor((left * least) / 1000) : left;
  };
  const free = (c: number): boolean => openCell(g, c, sea, firm) && !(wary && lets(g, c, sea, firm));
  const done = (c: number): boolean => {
    if (c === goal) return free(c) || c === start;
    const dx = (c % n) * g.cell + g.cell / 2 - half - tx, dz = Math.floor(c / n) * g.cell + g.cell / 2 - half - tz;
    return dx * dx + dz * dz <= near * near;
  };
  // A binary heap of cells, cheapest first; equal costs go to the lower cell, so every machine takes the same way.
  let size = 0;
  const before = (a: number, b: number): boolean => { const x = rank[a] ?? 0, y = rank[b] ?? 0; return x < y || (x === y && a < b); };
  const set = (i: number, c: number): void => { heap[i] = c; spot[c] = i; };
  const rise = (c: number, from: number): void => {
    let i = from;
    while (i > 0) { const p = (i - 1) >> 1, q = heap[p] ?? 0; if (!before(c, q)) break; set(i, q); i = p; }
    set(i, c);
  };
  const pop = (): number => {
    const first = heap[0] ?? 0, last = heap[--size] ?? 0;
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= size) break;
      if (k + 1 < size && before(heap[k + 1] ?? 0, heap[k] ?? 0)) k++;
      const q = heap[k] ?? 0;
      if (!before(q, last)) break;
      set(i, q); i = k;
    }
    set(i, last);
    return first;
  };
  seen[start] = stamp; cost[start] = 0; back[start] = -1; rank[start] = guess(start); rise(start, size++);
  // A settled cell has rank -1 and is never opened again, since the guess never exceeds the way that is left.
  let end = -1;
  while (size > 0) {
    const c = pop();
    if (done(c)) { end = c; break; }
    rank[c] = -1;
    const i = c % n, j = (c - i) / n, sofar = cost[c] ?? 0;
    let sides = 0;
    for (let k = 0; k < 8; k++) {
      const di = k < 4 ? (k === 0 ? 1 : k === 1 ? -1 : 0) : k & 1 ? -1 : 1, dj = k < 4 ? (k === 2 ? 1 : k === 3 ? -1 : 0) : k & 2 ? -1 : 1;
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const q = b * n + a;
      if (k < 4) { if (!free(q) || !stepable(g, c, q, firm)) continue; sides |= 1 << k; }
      else if (!(sides & (di > 0 ? 1 : 2)) || !(sides & (dj > 0 ? 4 : 8)) || !free(q) || !stepable(g, c, q, firm)) continue;
      const step = k < 4 ? straight : slant, sum = sofar + (trod ? Math.ceil((step * trod.price(q)) / 1000) : step);
      const met = seen[q] === stamp;
      if (met && (sum >= (cost[q] ?? 0) || (rank[q] ?? 0) < 0)) continue;
      seen[q] = stamp; cost[q] = sum; back[q] = c; rank[q] = sum + guess(q);
      rise(q, met ? spot[q] ?? 0 : size++);
    }
  }
  if (end === -1) return null;
  const way: (readonly [number, number])[] = [], paid: number[] = [];
  for (let c = end; c !== -1; c = back[c] ?? -1) { way.push(middle(g, c)); paid.push(cost[c] ?? 0); }
  way.reverse(); paid.reverse();
  way[0] = [from[0], from[2]];
  if (end === goal) { if (way.length === 1) way.push([tx, tz]); else way[way.length - 1] = [tx, tz]; }
  return straighten(g, way, firm, free, trod ? (a, b, i, j) => trod.along(a, b) <= (paid[j] ?? 0) - (paid[i] ?? 0) : null);
}
interface Trails { /** The cheapest step there is. */ readonly least: number; /** What a step onto a cell costs, thousandths. */ price(c: number): number; /** What a straight line costs, mm of plain ground. */ along(a: readonly [number, number], b: readonly [number, number]): number }
/** What feet have made of the ground, or null where nobody has walked. */
function trails(g: Ground, worn: Readonly<Record<string, number>>): Trails | null {
  const half = (g.n * g.cell) / 2, off = Math.ceil(half / TRACK), side = 2 * off, price = new Int32Array(side * side).fill(1000);
  let least = 1000;
  for (const k of Object.keys(worn)) {
    const cut = k.indexOf(','), i = Number(k.slice(0, cut)) + off, j = Number(k.slice(cut + 1)) + off;
    if (!(i >= 0 && j >= 0 && i < side && j < side)) continue;
    const p = 1000 - Math.floor(((1000 - EASY) * Math.min(TROD, Math.max(0, worn[k] ?? 0))) / TROD);
    price[j * side + i] = p;
    if (p < least) least = p;
  }
  if (least === 1000) return null;
  const at = (x: number, z: number): number => price[(Math.floor(z / TRACK) + off) * side + Math.floor(x / TRACK) + off] ?? 1000;
  /** The square each column, and each row, of cells is in. */
  const square = Uint8Array.from({ length: g.n }, (_, i) => Math.floor((i * g.cell + g.cell / 2 - half) / TRACK) + off);
  return {
    least,
    price: (c) => { const i = c % g.n; return price[(square[(c - i) / g.n] ?? 0) * side + (square[i] ?? 0)] ?? 1000; },
    along: (a, b) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], len = isqrt(dx * dx + dz * dz), steps = Math.max(1, Math.ceil(len / 250));
      let sum = 0;
      for (let k = 0; k < steps; k++) sum += at(a[0] + Math.floor((dx * (2 * k + 1)) / (2 * steps)), a[1] + Math.floor((dz * (2 * k + 1)) / (2 * steps)));
      return Math.floor((len * sum) / (steps * 1000));
    },
  };
}
/** Drops every waypoint a walker does not need, keeping a hand's breadth clear on both sides. The first point, where the walker already is, goes too. `worth`: whether cutting from one waypoint straight to another costs no more than going by those between, where there are trails to leave. */
function straighten(g: Ground, way: readonly (readonly [number, number])[], firm: Firm, free: (c: number) => boolean, worth: ((a: readonly [number, number], b: readonly [number, number], i: number, j: number) => boolean) | null): (readonly [number, number])[] {
  const clear = (i: number, j: number): boolean => {
    const a = way[i] as readonly [number, number], b = way[j] as readonly [number, number];
    if (worth && !worth(a, b, i, j)) return false;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = isqrt(dx * dx + dz * dz), steps = Math.ceil(len / 200);
    if (len === 0) return true;
    const ox = Math.round((-dz * 150) / len), oz = Math.round((dx * 150) / len);
    for (const s of [-1, 0, 1]) {
      let last = -1;
      for (let k = 0; k <= steps; k++) {
        const c = cellAt(g, a[0] + s * ox + Math.floor((dx * k) / steps), a[1] + s * oz + Math.floor((dz * k) / steps));
        if (c === last) continue;
        if (c === -1 || !free(c) || (last !== -1 && !stepable(g, last, c, firm))) return false;
        last = c;
      }
    }
    return true;
  };
  const out: (readonly [number, number])[] = [];
  let from = 0;
  while (from < way.length - 1) {
    // Reach as far as doubling allows, then feel back for the last point in sight.
    let good = from + 1, bad = way.length;
    for (let hop = 2; from + hop < way.length; hop *= 2) { if (clear(from, from + hop)) good = from + hop; else { bad = from + hop; break; } }
    while (bad - good > 1) { const m = (good + bad) >> 1; if (clear(from, m)) good = m; else bad = m; }
    out.push(way[good] as readonly [number, number]);
    from = good;
  }
  return out;
}

/**
 * Where the sea stands at a tick, mm, and whether it is high: the middle half of a tide. It is low when a run begins, highest half a period later, and
 * `tide` higher then. A place with no sea stays dry, and keeps the hours of the tide all the same.
 */
export function seaAt(g: Ground, d: Dials, tick: number): { readonly y: number; readonly high: boolean } {
  const n = d.tidePeriod;
  if (d.tide === 0 || n <= 0) return { y: g.sea, high: false };
  const t = ((tick % n) + n) % n, phase = Math.floor((t * 1024) / n);
  return { y: g.sea === DRY ? DRY : g.sea + Math.floor((d.tide * (1000 - cos1024(phase))) / 2000), high: t >= n >> 2 && t < n - (n >> 2) };
}

/**
 * Drives every ground check a test makes: what stands inside what, what floats, what is buried. Empty means nothing clips.
 * Given the arrival and the ways out, it also walks to each of them.
 */
export function clashes(g: Ground, sites: readonly Site[], ways?: { readonly start: V3; readonly exits: readonly { readonly at: V3; readonly name: string }[] }): readonly string[] {
  const out: string[] = [], half = (g.n * g.cell) / 2, who = (s: Site): string => `${s.id} (${s.form})`;
  const real = sites.filter(isHere).filter((s) => FORM.get(s.form)?.group !== 'body');
  real.forEach((a, i) => {
    for (const b of real.slice(i + 1)) if (a.id !== b.id && crowds(a, b, -JOINT - 20)) out.push(`${who(a)} and ${who(b)} stand in the same space.`);
  });
  for (const s of real) {
    const o = outline(s), foot = footOf(s.form), y = s.at[1], w = o.r || o.hw, d = o.r || o.hd;
    if (Math.abs(o.x) > half || Math.abs(o.z) > half) { out.push(`${who(s)} stands outside the place.`); continue; }
    if (weightOf(s) === 'loose') {
      const under = real.map((h) => (h === s || weightOf(h) !== 'solid' ? null : holdsUp(h, outline(h), o.x, o.z) === null ? null : h.at[1] + h.size[1])).find((h) => h !== null);
      const off = y - (under ?? heightAt(g, o.x, o.z));
      if (Math.abs(off) > 50) out.push(`${who(s)} is ${Math.abs(off)} mm ${off > 0 ? 'above' : 'below'} what it lies on.`);
      continue;
    }
    if (foot === 'deck') {
      // Boards that end on earth must meet it, and earth must not come up through them.
      let steps = 0, through = 0, landed = 0;
      const seenCells = new Set<number>();
      for (let lz = -d; lz <= d; lz += 200) for (let lx = -w; lx <= w; lx += 200) {
        const [x, z] = toWorld(o, lx, lz), c = cellAt(g, x, z);
        if (c === -1 || seenCells.has(c) || g.kind[c] !== 3 || sites[g.owner[c] ?? -1] !== s) continue;
        seenCells.add(c);
        if ((g.base[c] ?? 0) >= (g.y[c] ?? 0)) through++;
      }
      for (const sign of [1, -1]) {
        const lift = s.form === 'stair' && sign === 1 ? 0 : s.size[1], [x, z] = toWorld(o, 0, sign * (o.hd + 600)), c = cellAt(g, x, z);
        const off = c === -1 ? 0 : Math.abs(standing(g, c, always) - (y + lift));
        if (off <= 400) landed++; else if (s.form !== 'pier') steps++;
      }
      if (seenCells.size === 0) out.push(`${who(s)} has no boards to walk on.`);
      if (through > 0) out.push(`${who(s)} has the ground coming up through it in ${through} cells.`);
      if (steps > 0 || landed === 0) out.push(`${who(s)} does not meet the ground at ${steps > 1 || landed === 0 ? 'either' : 'one'} end.`);
      continue;
    }
    const wet = FLOATS.has(s.form) && y < g.sea && y + s.size[1] > g.sea;
    let high = 0, deep = 0;
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const lx = Math.floor((w * a) / 4), lz = Math.floor((d * b) / 4);
      if (o.r > 0 && lx * lx + lz * lz > o.r * o.r) continue;
      const [x, z] = toWorld(o, lx, lz), c = cellAt(g, x, z);
      if (c === -1) continue;
      // A solid that stands among soft ones has ground of its own.
      const host = weightOf(s) === 'soft' && real.some((h) => h !== s && weightOf(h) === 'solid' && away(outline(h), x, z) <= 6000 + (footOf(h.form) === 'deck' ? 3 * h.size[1] : 0));
      if (host || g.kind[c] === 3) continue;
      const h = wet ? g.base[c] ?? 0 : heightAt(g, x, z);
      if (!wet) high = Math.max(high, y - h);
      deep = Math.max(deep, h - y);
    }
    if (high > STEP + 60) out.push(`${who(s)} hangs ${high} mm off the ground.`);
    if (deep > STEP + 60) out.push(`${who(s)} is ${deep} mm into the ground.`);
  }
  if (ways) {
    if (!open(g, ways.start[0], ways.start[2], g.sea, always)) out.push('Nobody can stand where visitors arrive.');
    for (const e of ways.exits) if (route(g, ways.start, e.at, 0, g.sea, always, true) === null) out.push(`There is no way on foot from the arrival to ${e.name}.`);
  }
  return out;
}
