import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { canonical, grammarCommit, makeCharter, makeCommit, makeHead, sha256, voice } from '../src/bytes.js';
import { Store } from '../src/store.js';
import { viewOf } from '../src/view.js';
import { EVEN, canon } from '../src/lens.js';
import { readings, scopesOf, worldOf } from '../src/settle.js';
import { loadPack } from '../src/pack.js';
import { compile, placesOf } from '../src/place.js';
import { keyOf } from '../splat/paint.js';
import { CLIMB, DRY, WADE, canStep, cellAt, clashes, heightAt, middle, open, route, seaAt, track } from '../src/ground.js';
import type { Firm } from '../src/ground.js';
import { bearing, cos1024, die, dist, fbm, isqrt, noise, sin1024 } from '../src/fixed.js';
import { createSim } from '../src/sim.js';
import { FORM, FORMS } from '../src/vocab.js';
import type { CastMember, Fact, Id, Lens, Modal, Pack, Place, Say, Site, Span, V3, Val, View, World } from '../src/types.js';

// Nothing here is judged by the clock. This stops only what would never end, on a machine with other work to do.
vi.setConfig({ testTimeout: 60_000 });

// ── a world, the long way round: said, signed, taken in, read ───────────────────────────

/** Subject, predicate, value, and whatever else a claim can carry. `tag` names a claim, `on` is the tag of one said earlier that this rests on. */
type Said = readonly [s: string, p: string, o: Val, more?: { readonly m?: Modal; readonly in?: Id; readonly t?: Span; readonly tag?: string; readonly on?: string }];
const ref = (id: Id): Val => ({ ref: id }), keeper = voice('surveyor of the quay');
interface Read { readonly view: View; readonly world: World }
interface How { readonly lens?: Lens; readonly through?: Id; readonly year?: number; /** Left as it is by the lens: which claims this reading leaves out. */ readonly out?: readonly string[] }
function tell(said: readonly Said[], how: How = {}): Read {
  const g = grammarCommit(), store = new Store(), ch = makeCharter({ name: 'the quay', keepers: [keeper.pub], quorum: 1, how: 'root', salt: 'quay' }, keeper), dots = new Map<string, string>();
  const say = ([s, p, o, x]: Said): Say => ({ op: 'say', s, p, o, ...(x?.m ? { m: x.m } : {}), ...(x?.in ? { in: x.in } : {}), ...(x?.t ? { t: x.t } : {}), ...(x?.on ? { because: [dots.get(x.on) ?? x.on] } : {}) });
  const first = said.filter((x) => !x[3]?.on), then = said.filter((x) => x[3]?.on), a = makeCommit({ parents: [g.id], ops: first.map(say) }, keeper);
  first.forEach((x, i) => { if (x[3]?.tag) dots.set(x[3].tag, `${a.id}/${i}`); });
  const b = then.length === 0 ? a : makeCommit({ parents: [a.id], ops: then.map(say) }, keeper);
  expect(store.ingest({ charters: [ch], commits: b === a ? [g, a] : [g, a, b], heads: [makeHead({ u: ch.id, heads: [b.id], seq: 0 }, keeper)] }).refused).toEqual([]);
  const view = viewOf(store, ch.id), c = canon(store, view, how.lens ?? EVEN), best = readings(view, c, [keeper.pub]).best;
  return { view, world: worldOf(view, c, { reading: how.out ? { ...best, out: how.out } : best, ...(how.through ? { through: how.through } : {}), ...(how.year === undefined ? {} : { year: how.year }) }) };
}
const build = (said: readonly Said[], how: How = {}, at: Id = 'quay'): Place => { const { world, view } = tell(said, how); return compile(world, at, view); };
const body = (id: Id, form: string, at: Val | null, ...more: Said[]): Said[] => [[id, 'kind', 'site'], [id, 'name', `the ${id}`], [id, 'form', form], [id, 'within', ref('quay')], ...(at === null ? [] : [[id, 'at', at] as const]), ...more];
const soul = (id: Id, at: Val | null, ...more: Said[]): Said[] => [[id, 'kind', 'person'], [id, 'name', id], [id, 'lives', ref('quay')], ...(at === null ? [] : [[id, 'at', at] as const]), ...more];
/** A level field, sixty metres across, with whatever is said to be on it. */
const field = (...more: readonly Said[]): Said[] => [
  ['@world', 'name', 'The Quay'], ['@world', 'now', 100], ['quay', 'kind', 'place'], ['quay', 'name', 'The Quay'], ['quay', 'span', 60], ['quay', 'start', [0, 20]], ['quay', 'relief', { kind: 'plain', high: 0, rough: 0 }], ...more,
];
/** A valley with water in the bottom of it and a bridge from bank to bank. */
const gorge = (...more: readonly Said[]): Said[] => [
  ...field().filter(([s, p]) => s !== 'quay' || (p !== 'relief' && p !== 'start')), ['quay', 'relief', { kind: 'valley', high: 9, rough: 0 }], ['quay', 'sea', 2.5], ['quay', 'start', [-22, 0]],
  ...body('bridge', 'bridge', [0, 0], ['bridge', 'turn', 90], ['bridge', 'size', [3, 1.5, 34]]), ...more,
];
const here = (p: Place, id: Id): Site => { const s = p.sites.find((x) => x.id === id && !x.side?.out); if (!s) throw new Error(`${id} is not in ${p.id}`); return s; };
const others = (p: Place, id: Id): readonly Site[] => p.sites.filter((x) => x.id === id && x.side?.out);
const always: Firm = () => true, never: Firm = () => false, gone: Firm = () => null;

// ── a second opinion, in floating point, that shares no geometry with the compiler ──────

interface Shape { readonly s: Site; readonly foot: string; readonly x: number; readonly z: number; readonly c: number; readonly n: number; readonly hw: number; readonly hd: number; readonly round: boolean; readonly hole: number }
const AFLOAT = ['boat', 'ship'];
function shapeOf(s: Site): Shape {
  const f = FORM.get(s.form), foot = f?.foot ?? 'box', a = (s.turn / 1024) * 2 * Math.PI, small = foot === 'none', round = foot === 'round' || foot === 'ring' || small;
  // A tree is as wide as its crown and stands on its trunk; half its width is what nothing else may stand in.
  const part = s.form === 'tree' ? 0.5 : s.form === 'fungus' ? 0.8 : 1, r = (Math.max(s.size[0], s.size[2]) / 2) * part;
  return { s, foot, x: s.at[0], z: s.at[2], c: Math.cos(a), n: Math.sin(a), hw: round ? r : s.size[0] / 2, hd: round ? r : s.size[2] / 2, round, hole: foot === 'ring' ? Math.min(s.size[0], s.size[2]) / 2 - 800 : 0 };
}
/** mm a point is inside a shape; below 0 outside. */
function depth(o: Shape, x: number, z: number): number {
  const dx = x - o.x, dz = z - o.z;
  if (o.round) { const d = Math.hypot(dx, dz); return Math.min(o.hw - d, o.hole > 0 ? d - o.hole : Infinity); }
  return Math.min(o.hw - Math.abs(dx * o.c + dz * o.n), o.hd - Math.abs(dz * o.c - dx * o.n));
}
const real = (p: Place): Site[] => p.sites.filter((s) => s.m === 'Asserted' && !s.side?.out && s.params['carried-by'] === undefined && FORM.get(s.form)?.group !== 'body');
/** Everything wrong with a place, as somebody who only looks at it would say it. */
function look(p: Place): string[] {
  const g = p.ground, half = (g.n * g.cell) / 2, out: string[] = [], all = real(p).map(shapeOf), hard = all.filter((o) => o.foot !== 'none');
  const slim = (o: Shape): boolean => o.foot === 'box' && !AFLOAT.includes(o.s.form) && o.hw >= 4 * o.hd;
  hard.forEach((a, i) => hard.slice(i + 1).forEach((b) => {
    if (a.s.id === b.s.id || Math.hypot(a.x - b.x, a.z - b.z) > Math.hypot(a.hw, a.hd) + Math.hypot(b.hw, b.hd)) return;
    // A wall may run into what stands at the end of it, for a sixth of its length.
    const trim = (o: Shape): Shape => (slim(o) && a.foot !== 'deck' && b.foot !== 'deck' ? { ...o, hw: o.hw * (2 / 3) } : o), q = trim(a), r = trim(b);
    let deep = 0;
    for (let u = -q.hw; u <= q.hw; u += 150) for (let v = -q.hd; v <= q.hd; v += 150) { const x = q.x + u * q.c - v * q.n, z = q.z + u * q.n + v * q.c; deep = Math.max(deep, Math.min(depth(q, x, z), depth(r, x, z))); }
    if (deep > 260) out.push(`${a.s.id} (${a.s.form}) is ${Math.round(deep)} mm inside ${b.s.id} (${b.s.form})`);
  }));
  for (const o of all) {
    const { s } = o, y = s.at[1], off: number[] = [];
    if (Math.abs(o.x) > half || Math.abs(o.z) > half) { out.push(`${s.id} is off the edge`); continue; }
    if (o.foot === 'deck') {
      const ends = [1, -1].map((e) => { const x = o.x - e * (o.hd + 600) * o.n, z = o.z + e * (o.hd + 600) * o.c, c = cellAt(g, Math.round(x), Math.round(z)); return c === -1 ? 0 : Math.abs((g.kind[c] === 3 ? g.y[c] ?? 0 : g.base[c] ?? 0) - y - (s.form === 'stair' && e === 1 ? 0 : s.size[1])); });
      const met = ends.filter((d) => d <= 400).length;
      if (met < (s.form === 'pier' ? 1 : 2)) out.push(`${s.id} (${s.form}) ends in the air or in the earth: ${ends.join(' and ')} mm`);
      continue;
    }
    if (AFLOAT.includes(s.form) && y < g.sea && y + s.size[1] > g.sea) continue;
    const small = o.foot === 'none' && Math.max(s.size[0], s.size[2]) <= 1200 && FORM.get(s.form)?.group === 'sign';
    if (small) {
      const under = hard.filter((h) => h.s !== s && (h.foot === 'box' || h.foot === 'round') && h.s.size[1] <= 1400 && depth(h, o.x, o.z) >= -1).map((h) => h.s.at[1] + h.s.size[1]);
      if (![heightAt(g, o.x, o.z), ...under].some((h) => Math.abs(h - y) <= 60)) out.push(`${s.id} (${s.form}) lies on nothing`);
      continue;
    }
    // What can be walked through gives way to the banks of whatever is built in it, so only what is built is measured.
    if (o.foot === 'none') continue;
    const wide = Math.hypot(o.hw, o.hd), disc = { ...o, hole: 0 };
    for (let x = Math.floor((o.x - wide) / 500) * 500 + 250; x < o.x + wide; x += 500) for (let z = Math.floor((o.z - wide) / 500) * 500 + 250; z < o.z + wide; z += 500) { const c = cellAt(g, x, z); if (c !== -1 && g.kind[c] !== 3 && depth(disc, x, z) > 0) off.push((g.base[c] ?? 0) - y); }
    // And the ground meets it all the way round, between the cells as well, but for where it laps the bank of a deck.
    const edge = Math.max(...Array.from({ length: 16 }, (_, k) => {
      const a = (k * Math.PI) / 8, m = o.round ? 1 : Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), u = (Math.cos(a) * o.hw) / m, v = (Math.sin(a) * o.hd) / m;
      const x = Math.round(o.x + u * o.c - v * o.n), z = Math.round(o.z + u * o.n + v * o.c), c = cellAt(g, x, z);
      return c === -1 || g.kind[c] === 3 ? 0 : Math.abs(heightAt(g, x, z) - y);
    }));
    if (Math.min(0, ...off) < -270 || Math.max(0, ...off) > 270) out.push(`${s.id} (${s.form}) has the ground from ${Math.min(...off)} to ${Math.max(...off)} mm at its foot`);
    else if (edge > 210) out.push(`${s.id} (${s.form}) stands ${edge} mm off the ground at its edge`);
  }
  // Water, walls, hulls and the banks of decks stop a walker. A hill never does.
  if (all.every((o) => o.foot !== 'deck' && !AFLOAT.includes(o.s.form))) for (let c = 0; c < g.kind.length; c++) for (const k of [(c + 1) % g.n === 0 ? -1 : c + 1, c + g.n]) {
    if (k > 0 && k < g.kind.length && g.kind[c] !== 2 && g.kind[k] !== 2 && Math.abs((g.base[c] ?? 0) - (g.base[k] ?? 0)) > CLIMB) out.push(`there is a ledge at ${middle(g, c).join()}`);
  }
  // On foot, a cell at a time, from the arrival to every way out and everybody who lives here.
  const near = new Set([cellAt(g, p.start[0], p.start[2])]), todo = [...near];
  if (!open(g, p.start[0], p.start[2], g.sea, always)) out.push('nobody can stand at the arrival');
  for (let c = todo.pop(); c !== undefined; c = todo.pop()) { const [x, z] = middle(g, c); for (const [dx, dz] of [[500, 0], [-500, 0], [0, 500], [0, -500]] as const) { const k = cellAt(g, x + dx, z + dz); if (k !== -1 && !near.has(k) && canStep(g, x, z, x + dx, z + dz, g.sea, always)) { near.add(k); todo.push(k); } } }
  for (const e of p.exits) if (!near.has(cellAt(g, e.at[0], e.at[2]))) out.push(`${e.name} cannot be walked to`);
  for (const b of p.beings) if (!open(g, b.at[0], b.at[2], g.sea, always)) out.push(`${b.id} cannot stand where it is`);
  return out;
}
/** What both opinions have against a place. */
const wrong = (p: Place): string[] => [...look(p), ...clashes(p.ground, p.sites, p)];
/** All of it as text, the wide arrays of the ground by the hash of their bytes. */
const whole = (p: Place): string => JSON.stringify(p, (_, v: unknown) => (ArrayBuffer.isView(v) ? `${v.byteLength} ${createHash('sha256').update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).digest('hex')}` : v));

// ── every place of every pack ───────────────────────────────────────────────────────────

const PACKS = new URL('../packs/', import.meta.url), packs = readdirSync(PACKS).filter((f) => f.endsWith('.json')).sort();
interface Spot { readonly where: string; readonly world: World; readonly view: View; readonly place: Id }
/** Read as it is mostly told, and then as each of those who tell some of it otherwise. */
function spots(file: string): Spot[] {
  const store = new Store(), { universes } = loadPack(store, JSON.parse(readFileSync(new URL(file, PACKS), 'utf8')) as Pack), out: Spot[] = [];
  for (const [name, u] of universes) {
    const view = viewOf(store, u), c = canon(store, view, EVEN), plain = worldOf(view, c), tellers = scopesOf(view).filter((s) => plain.get(s, 'kind') === 'person');
    for (const world of [plain, ...tellers.map((through) => worldOf(view, c, { through }))]) for (const { id } of placesOf(world)) out.push({ where: `${file} ${name} ${id}${world.through === null ? '' : ` as ${world.through} has it`}`, world, view, place: id });
  }
  return out;
}

describe('the packs', () => {
  it.each(packs)('%s: the same bytes twice, nothing in the way of anything, and a way to every way out', (file) => {
    // Universes of one pack share most of their ground. What has been looked at once, to the byte, is not looked at again.
    const a = spots(file), b = spots(file), bad: string[] = [], seen = new Set<string>();
    expect(a.length).toBeGreaterThan(5);
    a.forEach((s, i) => {
      const p = compile(s.world, s.place, s.view), same = sha256(whole({ ...p, u: '*' }));
      if (!seen.has(same)) {
        seen.add(same);
        // Every other one is made twice.
        if (seen.size % 2 === 1) {
          const other = b[i] as Spot, q = compile(other.world, other.place, other.view);
          expect(q.hash, s.where).toBe(p.hash);
          expect(whole(q) === whole(p), s.where).toBe(true);
        }
        bad.push(...wrong(p).map((w) => `${s.where}: ${w}`));
      }
      // Nobody unborn, dead or fallen, and nothing with no claim behind it.
      const { world } = s;
      for (const x of [...p.sites, ...p.beings]) {
        const n = (q1: string, otherwise: number): number => world.num(x.id, q1, otherwise);
        if (Math.max(n('born', -Infinity), n('built', -Infinity)) > world.year || n('fell', Infinity) <= world.year) bad.push(`${s.where}: ${x.id} is not there in ${world.year}`);
        expect(x.facts.length, `${s.where}: ${x.id} has nothing behind it`).toBeGreaterThan(0);
      }
      for (const x of p.sites) if (x.side && !x.side.paradox.startsWith('passed:')) {
        const d = world.paradoxes.find((y) => y.id === x.side?.paradox);
        expect(d, `${s.where}: ${x.id}`).toBeDefined();
        if (x.side.of > 1) expect(x.facts, `${s.where}: ${x.id} stands for a claim it is not drawn from`).toContain(d?.facts[x.side.i]);
      }
    });
    expect(bad).toEqual([]);
  }, 120_000);
});

// ── seventy-five places nobody would build ─────────────────────────────────────────────

/** A random place, rude on purpose: bodies on top of each other, in the sea, off the edge, inside each other, and disputed. */
function wild(seed: number): Said[] {
  let k = 0;
  const r = (): number => die(seed, 0x7769, k++, 0, 1_000_000) / 1_000_000, pick = <X>(xs: readonly X[]): X => xs[Math.floor(r() * xs.length)] as X, one = (n: number): number => Math.round(n * 10) / 10;
  const out: Said[] = [], n = 5 + Math.floor(r() * 56), half = 20 + r() * 60, pt = (): Val => [one((r() * 2 - 1) * half * 1.05), one((r() * 2 - 1) * half * 1.05)], mid = (): Val => [one((r() * 2 - 1) * 9), one((r() * 2 - 1) * 9)];
  out.push(['quay', 'kind', 'place'], ['quay', 'name', `Place ${seed}`], ['quay', 'relief', { kind: pick(['island', 'valley', 'plain', 'ridge', 'bowl', 'shelf', 'terraces', 'nonsense']), ...(r() < 0.6 ? { high: one(r() * 18) } : {}), ...(r() < 0.6 ? { rough: one(r()) } : {}) }]);
  if (r() < 0.9) out.push(['quay', 'span', Math.round(half * 2)]);
  if (r() < 0.5) out.push(['quay', 'sea', one(r() * 6 - 2)]);
  if (r() < 0.4) out.push([pick(['@world', 'quay']), 'tide', { rise: one(r() * 2.5), seconds: 200 }]);
  if (r() < 0.3) out.push(['@world', 'firm', 2]);
  if (r() < 0.6) out.push(['quay', 'start', r() < 0.5 ? pt() : mid()]);
  for (let i = 0; i < 4; i++) { const far = `far:${i}`; out.push([far, 'kind', 'place']); if (r() < 0.6) out.push(['quay', 'leads', r() < 0.7 ? { to: ref(far), at: pt(), name: `Road ${i}` } : ref(far)]); else if (r() < 0.5) out.push([far, 'leads', { to: ref('quay'), at: pt() }]); }
  if (r() < 0.5) out.push(['quay', 'path', { points: [pt(), pt(), pt()], width: 1 + Math.round(r() * 3) }]);
  const ids: Id[] = [];
  for (let i = 0; i < n; i++) {
    const id = `b${i}`, a = r(), kind = a < 0.7 ? 'site' : a < 0.8 ? 'thing' : a < 0.93 ? 'person' : 'creature', m: Modal = r() < 0.06 ? 'Hypothetical' : r() < 0.04 ? 'Counterfactual' : 'Asserted', x = m === 'Asserted' ? {} : { m };
    out.push([id, 'kind', kind, x], [id, 'within', ref(ids.length > 2 && r() < 0.12 ? pick(ids) : 'quay'), x]);
    if (a < 0.8) { if (r() < 0.95) out.push([id, 'form', r() < 0.06 ? 'gazebo' : pick(FORMS).name, x]); if (r() < 0.2) out.push([id, 'size', [one(r() * 14 + 0.3), one(r() * 9 + 0.3), one(r() * 14 + 0.3)], x]); if (r() < 0.15) out.push([id, 'look', { broken: 0.3, ruin: 0.4 }]); }
    if (r() < 0.6) { out.push([id, 'at', r() < 0.25 ? mid() : pt(), x]); if (r() < 0.7) out.push([id, 'turn', Math.round(r() * 360), x]); }
    if (m === 'Asserted' && r() < 0.12) for (const q of [pick(['form', 'size', 'at', 'turn']), ...(r() < 0.3 ? ['turn'] : [])]) out.push([id, q, q === 'form' ? pick(FORMS).name : q === 'size' ? [6, 5, 7] : q === 'at' ? pt() : 77, r() < 0.25 ? { in: 'b0' } : {}]);
    ids.push(id);
  }
  out.push(['hare', 'kind', 'species'], ['hare', 'lives', ref('quay')], ['hare', 'many', Math.floor(r() * 9)], ['hare', 'form', pick(['beast', 'bird'])]);
  out.push(['flood', 'kind', 'event'], ['flood', 'who', ref(pick(ids))], ['flood', 'when', 40], ['flood', 'when', 41]);
  // The same thing twice in one breath is said once.
  const seen = new Set<string>();
  return out.filter((x) => { const c = canonical(x); return !seen.has(c) && seen.add(c); });
}

describe('places nobody would build', () => {
  const tally = { places: 0, sites: 0, sides: 0, exits: 0 };
  it.each([0, 1, 2])('are sound, and the same however they were told (twenty-five of them, %i)', (lot) => {
    const bad: string[] = [];
    for (let i = lot * 25; i < lot * 25 + 25; i++) {
      const said = wild(i), p = build(said);
      tally.places++; tally.sites += p.sites.length; tally.sides += p.sites.filter((s) => s.side?.out).length; tally.exits += p.exits.length;
      bad.push(...wrong(p).map((w) => `${i}: ${w}`));
      if (i % 4 === 0) { const q = build([...said].reverse()); expect(q.hash, `${i}`).toBe(p.hash); expect(whole({ ...q, u: '*' }) === whole({ ...p, u: '*' }), `${i}`).toBe(true); }
    }
    expect(bad).toEqual([]);
  }, 120_000);
  it('were worth looking at', () => {
    expect(tally.places).toBe(75);
    expect(tally.sites).toBeGreaterThan(1500);
    expect(tally.sides).toBeGreaterThan(50);
    expect(tally.exits).toBeGreaterThan(125);
  });
  it('stand on level ground to the very edge, on whatever slope', () => {
    let steepest = 0;
    for (const salt of ['a', 'b', 'c', 'd']) for (const form of ['house', 'tower', 'well']) for (const turn of [0, 130]) {
      const p = build([...field().filter((x) => x[1] !== 'relief'), ['@world', 'salt', salt], ['quay', 'relief', { kind: 'valley', high: 14, rough: 3 }], ...body('it', form, [20, 14], ['it', 'turn', turn])]), g = p.ground, s = here(p, 'it'), o = shapeOf(s);
      const around = (out: number): number => Math.max(...Array.from({ length: 64 }, (_, k) => {
        const a = (k * Math.PI) / 32, m = o.round ? 1 : Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), u = Math.cos(a) * (o.hw / m + out), v = Math.sin(a) * (o.hd / m + out);
        return Math.abs(heightAt(g, Math.round(o.x + u * o.c - v * o.n), Math.round(o.z + u * o.n + v * o.c)) - s.at[1]);
      }));
      expect(around(0), `${form} ${salt} ${turn}`).toBe(0);
      steepest = Math.max(steepest, around(4000));
    }
    expect(steepest).toBeGreaterThan(400);
  });
  it('would have been found out', () => {
    // The same two opinions, on places somebody has tampered with.
    const p = build(field(...body('house', 'house', [10, 0]), ...body('tower', 'tower', [-10, 0]), ...body('table', 'table', [0, -8]), ...body('book', 'book', null, ['book', 'at', [0, -8]]), ['far', 'kind', 'place'], ['quay', 'leads', { to: ref('far'), at: [0, -25], name: 'the north road' }]));
    expect(wrong(p)).toEqual([]);
    const but = (id: Id, at: V3): Place => ({ ...p, sites: p.sites.map((s) => (s.id === id ? { ...s, at } : s)) }), y = here(p, 'house').at[1];
    for (const q of [but('tower', [8000, y, 0]), but('house', [10_000, y + 900, 0]), but('house', [10_000, y - 900, 0]), but('book', [0, y + 3000, -8000]), but('tower', [-40_000, y, 0])]) { expect(look(q)).toHaveLength(1); expect(clashes(q.ground, q.sites, q)).toHaveLength(1); }
    // A wall across the whole of it.
    const kind = Uint8Array.from(p.ground.kind), owner = Int16Array.from(p.ground.owner), n = p.ground.n;
    for (let i = 0; i < n; i++) { kind[30 * n + i] = 2; owner[30 * n + i] = 0; }
    const shut: Place = { ...p, ground: { ...p.ground, kind, owner } };
    expect(look(shut)).toEqual(['the north road cannot be walked to']);
    expect(clashes(shut.ground, shut.sites, shut)).toEqual(['There is no way on foot from the arrival to the north road.']);
  });
});

// ── what the hash is of ─────────────────────────────────────────────────────────────────

describe('the hash of a place', () => {
  const town: Said[] = field(['@world', 'firm', 2], ['far', 'kind', 'place'], ['near', 'kind', 'place'], ['quay', 'leads', { to: ref('far'), at: [0, -26], name: 'the north road' }], ['quay', 'leads', { to: ref('near'), at: [26, 0], name: 'the east road' }],
    ...body('wall', 'wall', [6, 2], ['wall', 'vouched', ref('ana')]), ...body('lamp', 'lamp', [3, 6], ['lamp', 'state', 'lit']), ...body('mill', 'mill', [-12, -6], ['mill', 'form', 'tower']), ...soul('ana', [2, 12]), ...body('shed', 'house', null));
  const base = build(town), swap = (s: string, p: string, o: Val): Place => { expect(town.some((x) => x[0] === s && x[1] === p)).toBe(true); return build(town.map((x): Said => (x[0] === s && x[1] === p ? [s, p, o] : x))); }, plus = (...more: Said[]): Place => build([...town, ...more]);
  it('does not turn on what things are called, what colour they are, or how well they are known', () => {
    const same: Record<string, Place> = {
      'a wall by another name': swap('wall', 'name', 'the long wall'), 'a person by another name': swap('ana', 'name', 'Anneliese'), 'the place by another name': swap('quay', 'name', 'Elsewhere'),
      'another colour of stone': plus(['@world', 'stuff-of', { stone: [10, 200, 30] }]), 'another sky': plus(['quay', 'light-of', { sun: [255, 0, 0], far: 30 }]), 'a red cloak': plus(['ana', 'wears', { cloak: [200, 0, 0] }]), 'something told of it': plus(['wall', 'says', 'It was longer once.']),
      'a road by another name': build(town.map((x): Said => (x[1] === 'leads' ? [x[0], x[1], { ...(x[2] as Record<string, Val>), name: 'a way out' }] : x))),
    };
    for (const [why, p] of Object.entries(same)) expect(p.hash, why).toBe(base.hash);
    // Through another lens everything is fainter, and nothing has moved.
    const { world } = tell(town), dim = build(town, { lens: { name: 'dim', weights: { [keeper.pub]: 100 }, other: 100 }, out: world.reading.out });
    expect(here(dim, 'shed').facts).toEqual(here(base, 'shed').facts);
    expect(dim.beings.map((b) => b.focus)).not.toEqual(base.beings.map((b) => b.focus));
    expect(dim.hash).toBe(base.hash);
  });
  it('turns on whatever can be walked into, stood on, or done', () => {
    const other: Record<string, Place> = {
      'a moved wall': swap('wall', 'at', [6, 3]), 'a wall moved by a hand': swap('wall', 'at', [6, 2.1]), 'a turned wall': plus(['wall', 'turn', 4]), 'a higher wall': plus(['wall', 'size', [10, 3, 0.8]]), 'another name behind it': plus(['wall', 'vouched', ref('bel')]),
      'a lamp that is out': swap('lamp', 'state', 'out'), 'a wall of timber': plus(['wall', 'stuff', 'timber']), 'somebody else here': plus(...soul('bel', null)), 'somebody a step away': swap('ana', 'at', [3, 12]), 'a road that starts elsewhere': plus(['quay', 'leads', { to: ref('third'), at: [-20, 0] }], ['third', 'kind', 'place']),
      'a stronger tide': plus(['quay', 'tide', { rise: 1, seconds: 90 }]), 'slower light': plus(['quay', 'light', 3]), 'another arrival': swap('quay', 'start', [2, 20]), 'other hills': swap('quay', 'relief', { kind: 'ridge' }), 'a path': plus(['quay', 'path', { points: [[0, 0], [9, 9]] }]), 'a stricter world': swap('@world', 'firm', 3), 'another year': build(town, { year: 99 }), 'another grain': plus(['quay', 'salt', 1]),
    };
    for (const [why, p] of Object.entries(other)) expect(p.hash, why).not.toBe(base.hash);
    expect(new Set(Object.values(other).map((p) => p.hash)).size).toBe(Object.keys(other).length);
  });
  it('is the same in any universe that agrees about the place, and its grain moves only what nobody placed', () => {
    const p = compile({ ...tell(town).world, u: '*' }, 'quay', tell(town).view), salted = build([...town, ['quay', 'salt', 5]]), at = (x: Place, id: Id): V3 => here(x, id).at;
    expect(p.hash).toBe(base.hash);
    expect(salted.seed).not.toBe(base.seed);
    expect([at(salted, 'wall')[0], at(salted, 'wall')[2]]).toEqual([6000, 2000]);
    expect(at(salted, 'shed')).not.toEqual(at(base, 'shed'));
    // A grain said of the place wins over the world's.
    expect(build([...town, ['@world', 'salt', 9], ['quay', 'salt', 5]]).seed).toBe(salted.seed);
    expect(build([...town, ['@world', 'salt', 5]]).seed).toBe(salted.seed);
  });
});

// ── two physics, side by side ───────────────────────────────────────────────────────────

describe('a seam', () => {
  it('has the dials that are said of it, and the world\'s for the rest', () => {
    const wide: Said[] = [['@world', 'firm', 2], ['@world', 'word', 1], ['@world', 'day', 300], ['@world', 'hour', 6], ['@world', 'light', 0], ['@world', 'fade', 60], ['@world', 'weather', 'clear'], ['@world', 'wind', 2], ['@world', 'tide', { rise: 1.6, seconds: 480 }]];
    const near: Said[] = [['quay', 'light', 3], ['quay', 'firm', 1], ['quay', 'word', 4], ['quay', 'day', 0], ['quay', 'hour', 18], ['quay', 'fade', 0], ['quay', 'weather', 'ash'], ['quay', 'wind', 9], ['quay', 'tide', { rise: 0.5, seconds: 100 }]];
    const far: Said[] = [['far', 'kind', 'place'], ['far', 'name', 'Far']], all = field(...far, ...wide, ...near), all2 = [...field(...far, ...wide)];
    expect(build(all).dials).toEqual({ day: 0, hour: 750, tide: 500, tidePeriod: 2000, light: 150, firm: 1, word: 4, fade: 0, wind: 900, weather: 'ash' });
    const plain = { day: 6000, hour: 250, tide: 1600, tidePeriod: 9600, light: 0, firm: 2, word: 1, fade: 1200, wind: 200, weather: 'clear' };
    expect(build(all, {}, 'far').dials).toEqual(plain);
    expect(build(all2).dials).toEqual(plain);
    // One of them at a time, and the others stay as they were.
    for (const x of near) { const d = build([...all2, x]).dials as unknown as Record<string, unknown>, was = plain as Record<string, unknown>; expect(Object.keys(d).filter((k) => d[k] !== was[k]).sort()).toEqual(x[1] === 'tide' ? ['tide', 'tidePeriod'] : [x[1]]); }
  });
  it('keeps what is built above its own high water, not the world\'s', () => {
    const shore = (rise: number, s: Id): number => { const p = build([...gorge().filter(([x]) => x !== 'bridge'), ...body('bridge', 'bridge', [0, 0], ['bridge', 'turn', 90], ['bridge', 'size', [3, 0.5, 12]]), [s, 'tide', { rise, seconds: 60 }]]), b = here(p, 'bridge'); return b.at[1] + b.size[1] - p.ground.sea; };
    expect(shore(3, 'quay')).toBeGreaterThanOrEqual(3000);
    expect(shore(3, '@world')).toBe(shore(3, 'quay'));
    expect(shore(0, 'quay')).toBeLessThan(3000);
  });
  it('has a sea that is low, then high, then low', () => {
    const p = build(gorge(['quay', 'tide', { rise: 2, seconds: 60 }])), at = (t: number): { y: number; high: boolean } => seaAt(p.ground, p.dials, t), { sea } = p.ground;
    expect([0, 300, 600, 900, 1200].map(at)).toEqual([{ y: sea, high: false }, { y: sea + 1000, high: true }, { y: sea + 2000, high: true }, { y: sea + 1000, high: false }, { y: sea, high: false }]);
    let highs = 0;
    for (let t = 0; t < 1200; t++) { const { y, high } = at(t); if (high) highs++; if (Math.abs(y - sea - 1000) > 10) expect(high, `${t}`).toBe(y > sea + 1000); }
    expect(highs).toBe(600);
    expect(seaAt(p.ground, { ...p.dials, tide: 0 }, 600)).toEqual({ y: sea, high: false });
    // Inland it is as high as anywhere, and there is no water in it.
    expect([0, 600].map((t) => seaAt(build(field()).ground, p.dials, t))).toEqual([{ y: DRY, high: false }, { y: DRY, high: true }]);
  });
});

// ── who and what is here ────────────────────────────────────────────────────────────────

describe('a body', () => {
  it('is there from when it began until it ended, and nobody unborn or dead walks about', () => {
    const said = field(...body('old', 'house', null, ['old', 'built', 10], ['old', 'fell', 60]), ...body('new', 'house', null, ['new', 'built', 90]), ...soul('gran', null, ['gran', 'born', 20], ['gran', 'died', 70]), ...soul('child', null, ['child', 'born', 95]),
      ...soul('shade', null, ['shade', 'born', 1], ['shade', 'died', 30], ['shade', 'form', 'person'], ['shade', 'state', 'arriving']), ['guess', 'kind', 'site', { m: 'Hypothetical' }], ['guess', 'within', ref('quay'), { m: 'Hypothetical' }], ['guess', 'form', 'well', { m: 'Hypothetical' }], ['guess', 'built', 80, { m: 'Hypothetical' }]);
    const who = (year: number): string => { const p = build(said, { year }); return [...p.sites, ...p.beings].map((x) => x.id).sort().join(' '); };
    expect(who(5)).toBe('shade');
    expect(who(10)).toBe('old shade');
    expect(who(59)).toBe('gran old shade');
    expect(who(60)).toBe('gran shade');
    expect(who(70)).toBe('shade');
    expect(who(80)).toBe('guess shade');
    expect(who(100)).toBe('child guess new shade');
  });
  it('has nowhere to stand in a region', () => {
    const { world, view } = tell(field(['coast', 'kind', 'region'], ['quay', 'within', ref('coast')])), refusal = (id: Id): unknown => { try { return compile(world, id, view).id; } catch (e) { return e; } };
    expect(placesOf(world).map((p) => p.id)).toEqual(['quay']);
    expect(refusal('coast')).toMatchObject({ reason: 'a-region', next: 'Go to one of these instead: quay.' });
    expect(refusal('nowhere')).toMatchObject({ reason: 'no-such-place' });
    expect(refusal('quay')).toBe('quay');
  });
  it('is of a colour that can be painted, whatever its stuff is called', () => {
    for (const x of ['constructor', 'toString', '__proto__', 'nothing anybody has heard of']) { const { stuff } = build(field(...body('wall', 'wall', [6, 2], ['wall', 'stuff', x]))).look; expect([x, stuff[x]]).toEqual([x, stuff['slate']]); }
  });
  it('is as clear as the names behind it, and a name nobody has met is no name', () => {
    const said = (...more: Said[]): Said[] => field(...body('wall', 'wall', [6, 2]), ...soul('ana', null), ...soul('bel', null), ...soul('wren', null, ['wren', 'state', 'unmet']), ...more), v = (id: Id): Said => ['wall', 'vouched', ref(id)];
    const wall = (...more: Said[]): readonly [readonly Id[], number, number | undefined] => { const s = here(build(said(...more)), 'wall'); return [s.names, s.focus, s.thin]; }, two: Said = ['@world', 'firm', 2];
    // Short of names it has all its outline and a thin body: it is not yet firm, and nobody doubts it.
    expect(wall(two)).toEqual([[], 620, 600]);
    expect(wall(two, v('ana'))).toEqual([['ana'], 620, 460]);
    expect(wall(two, v('ana'), v('wren'))).toEqual([['ana'], 620, 460]);
    expect(wall(two, v('ana'), v('bel'))).toEqual([['ana', 'bel'], 750, undefined]);
    expect(wall(two, v('ana'), v('bel'), v('wren'))).toEqual([['ana', 'bel'], 750, undefined]);
    // Where one name is enough it is enough, and where none is asked for the claims speak for themselves.
    expect(wall(two, ['quay', 'firm', 1], v('ana'))).toEqual([['ana'], 750, undefined]);
    const free = wall(v('wren'));
    expect(free).toEqual([[], 600, undefined]);
    expect(build(said(['wall', 'vouched', ref('wren')], ['wren', 'state', 'met', { in: 'ana' }]), { through: 'ana' }).sites.find((s) => s.id === 'wall')?.names).toEqual(['wren']);
  });
});

describe('a dispute', () => {
  const two = (...more: Said[]): Said[] => field(['@world', 'firm', 2], ...body('bridge', 'bridge', null, ['bridge', 'at', [0, 12], { tag: 'low' }], ['bridge', 'at', [0, -12], { tag: 'high' }], ['bridge', 'turn', 90], ['bridge', 'size', [3, 1, 12]]), ...soul('ana', [3, 5]), ...soul('bel', [-3, 5]), ...soul('wren', null, ['wren', 'state', 'unmet']), ...more);
  it('is one body for each side, each with its own names and its own words', () => {
    const { world, view } = tell(two(['bridge', 'vouched', ref('ana'), { on: 'low' }], ['bridge', 'vouched', ref('wren'), { on: 'low' }], ['bridge', 'says', 'Low, to the well.', { on: 'low', in: 'ana' }], ['bridge', 'vouched', ref('bel'), { on: 'high' }], ['bridge', 'called', 'the high bridge', { on: 'high' }]));
    const p = compile(world, 'quay', view), sides = p.sites.filter((s) => s.id === 'bridge'), clash = world.paradoxes.find((x) => x.about === 'bridge');
    expect(sides).toHaveLength(2);
    expect(sides.filter((s) => s.side?.out)).toHaveLength(1);
    for (const s of sides) {
      const f = view.fact(clash?.facts[s.side?.i ?? -1] ?? '') as Fact, low = canonical(f.o) === '[0,12]';
      expect(s.side).toMatchObject({ paradox: clash?.id, of: 2, says: low ? 'Low, to the well.' : 'the high bridge' });
      expect([s.at[0], s.at[2]]).toEqual([0, low ? 12_000 : -12_000]);
      expect(s.names).toEqual([low ? 'ana' : 'bel']);
      expect([s.focus, s.thin]).toEqual([620, 460]);
      expect(s.facts).toContain(f.k);
      // Only the side one is on is ground to walk on.
      const c = cellAt(p.ground, 0, s.at[2]);
      expect(p.ground.kind[c] === 3).toBe(!s.side?.out);
    }
    // Read the other way, it is the other one that is solid.
    const now = sides.find((s) => !s.side?.out) as Site, flip = tell(two(), { out: [clash?.facts[now.side?.i ?? -1] ?? ''] }), q = compile(flip.world, 'quay', flip.view);
    expect(here(q, 'bridge').at[2]).toBe(-now.at[2]);
    expect(here(q, 'bridge').side?.i).toBe(1 - (now.side?.i ?? 0));
  });
  it('is shown at a body once: the one with the smallest id, and the other has a stone beside it', () => {
    const { world, view } = tell(two(['bridge', 'form', 'pier'])), p = compile(world, 'quay', view), ids = world.paradoxes.filter((x) => x.about === 'bridge').map((x) => x.id).sort();
    expect(ids).toHaveLength(2);
    expect(p.sites.filter((s) => s.id === 'bridge').map((s) => s.side?.paradox)).toEqual([ids[0], ids[0]]);
    expect(p.sites.filter((s) => s.id.startsWith('marker:')).map((s) => s.side?.paradox)).toEqual([ids[1]]);
  });
  it('has a stone or another side for so many, and past that one stone stands for the rest and a thing keeps its dispute alone', () => {
    // People who are nowhere and were told two years to be born in: each is a dispute, and none of them has a body here.
    const lost = (n: number): Said[] => Array.from({ length: n }, (_, i): Said[] => [[`p${i}`, 'kind', 'person'], [`p${i}`, 'born', 10], [`p${i}`, 'born', 20]]).flat(), stones = (p: Place): Site[] => p.sites.filter((s) => s.params['mark-of'] !== undefined);
    expect(stones(build(field(...lost(24))))).toHaveLength(24); expect(stones(build(field(...lost(24)))).some((s) => s.name.includes('more that nobody'))).toBe(false);
    const near = body('well', 'well', [4, 4], ['well', 'made-of', 'stone'], ['well', 'fell', 190], ['well', 'fell', 195]), many = build(field(...near, ...lost(200)));
    expect(stones(many)).toHaveLength(24); expect(stones(many).filter((s) => / And \d+ more that nobody has settled: the Codex has them all\.$/.test(s.name))).toHaveLength(1);
    // What is disputed about a thing that stands here is at the thing, however much else there is.
    expect(here(many, 'well').side).toMatchObject({ of: 1 });
    // The other sides of things are bodies too. A thing past the last of them stands once, and its dispute is still at it.
    const torn = build(field(...Array.from({ length: 140 }, (_, i): Said[] => body(`l${i}`, 'lamp', [(i % 14) * 3 - 20, Math.floor(i / 14) * 3 - 20], [`l${i}`, 'at', [(i % 14) * 3 - 20, Math.floor(i / 14) * 3 - 19.5]])).flat()));
    expect(torn.sites.filter((s) => s.side?.out)).toHaveLength(120); const own = torn.sites.filter((s) => !s.side?.out); expect(own).toHaveLength(140); expect(own.every((s) => s.side !== undefined)).toBe(true); expect(own.filter((s) => s.side?.of === 1)).toHaveLength(20);
  });
  it('is seen where another telling was passed over, and changes sides with whoever is looking', () => {
    const said = field(...body('lamp', 'lamp', [4, 4], ['lamp', 'at', [-9, 4], { in: 'ana' }], ['lamp', 'at', [-9, 4], { in: 'bel' }]), ...soul('ana', null), ...soul('bel', null));
    const plain = build(said), ana = build(said, { through: 'ana' });
    expect([here(plain, 'lamp').at[0], others(plain, 'lamp').map((s) => s.at[0])]).toEqual([4000, [-9000]]);
    expect([here(ana, 'lamp').at[0], others(ana, 'lamp').map((s) => s.at[0])]).toEqual([-9000, [4000]]);
    expect(others(plain, 'lamp')[0]?.side?.paradox.startsWith('passed:')).toBe(true);
    // It is there to be seen and not to be walked into.
    const c = cellAt(plain.ground, -9000, 4000);
    expect(plain.ground.kind[c]).toBe(0);
  });
  it('and another telling of the same thing are each painted under a key of their own', () => {
    const p = build(two(['bridge', 'at', [6, 0], { in: 'ana' }], ['bridge', 'turn', 45, { in: 'ana' }])), sides = p.sites.filter((s) => s.id === 'bridge'), passed = sides.filter((s) => s.side?.paradox.startsWith('passed:'));
    expect(passed.length).toBeGreaterThan(0); expect(sides.length).toBeGreaterThan(2);
    expect(new Set(sides.map(keyOf)).size).toBe(sides.length);
  });
  it('inside somebody else\'s telling leaves the body where everyone else has it', () => {
    const p = build(field(...body('lamp', 'lamp', [4, 4], ['lamp', 'at', [-9, 4], { in: 'ana' }], ['lamp', 'at', [-9, -9], { in: 'ana' }]), ...soul('ana', null)));
    expect(here(p, 'lamp').at[0]).toBe(4000);
    expect(here(p, 'lamp').side).toBeUndefined();
    expect(others(p, 'lamp').map((s) => [s.at[0], s.at[2]]).sort()).toEqual([[-9000, -9000], [-9000, 4000]]);
  });
});

// ── feet ────────────────────────────────────────────────────────────────────────────────

describe('a deck that is not firm', () => {
  const p = build(gorge()), g = p.ground, b = here(p, 'bridge'), over: V3 = [0, 0, 0], west: V3 = p.start, east: V3 = [22_000, 0, 0];
  it('is looked at from the arrival the way somebody has said, and no way in particular where nobody has', () => {
    expect([p.facing, build(gorge(['quay', 'turn', 90])).facing]).toEqual([undefined, 256]);
  });
  it('is open to a foot, and holds nobody up', () => {
    expect(g.sea - (g.base[cellAt(g, 0, 0)] ?? 0)).toBeGreaterThan(WADE);
    expect([always, never, gone].map((f) => open(g, 0, 0, g.sea, f))).toEqual([true, true, false]);
    expect(heightAt(g, 0, 0, always)).toBe(b.at[1] + b.size[1]);
    for (const f of [never, gone]) expect(heightAt(g, 0, 0, f)).toBeLessThan(g.sea - WADE);
    // The boards are under water themselves, firm or not.
    for (const f of [always, never]) expect(open(g, 0, 0, b.at[1] + b.size[1] + WADE + 1, f)).toBe(false);
    // A wall that is not firm lets everyone through.
    const w = build(field(...body('wall', 'wall', [0, 0]))).ground;
    expect([always, never, gone].map((f) => open(w, 0, 0, DRY, f))).toEqual([false, true, true]);
  });
  it('is gone round by those who know better, and walked onto by whoever is driven', () => {
    expect(route(g, west, east, 0, g.sea, always, true)).not.toBeNull();
    expect(route(g, west, east, 0, g.sea, never, false)).toEqual(route(g, west, east, 0, g.sea, always, true));
    expect(route(g, west, east, 0, g.sea, never, true)).toBeNull();
    expect(route(g, west, over, 0, g.sea, never, true)).toBeNull();
    expect(route(g, west, east, 0, g.sea, gone, false)).toBeNull();
    // With a second bridge, longer about but sworn to, the wary take that one.
    const q = build(gorge(...body('sound', 'bridge', [0, 18], ['sound', 'turn', 90], ['sound', 'size', [3, 1.5, 34]]))), h = q.ground, weak = q.sites.findIndex((s) => s.id === 'bridge'), firm: Firm = (i) => i !== weak;
    const on = (r: readonly (readonly [number, number])[] | null): string[] => {
      const out = new Set<string>();
      let [x, z] = [west[0], west[2]];
      for (const [tx, tz] of r ?? []) { const n = Math.ceil(dist(x, z, tx, tz) / 100); for (let k = 0; k <= n; k++) { const c = cellAt(h, Math.round(x + ((tx - x) * k) / Math.max(1, n)), Math.round(z + ((tz - z) * k) / Math.max(1, n))); if (h.kind[c] === 3) out.add(q.sites[h.owner[c] ?? -1]?.id ?? '?'); } [x, z] = [tx, tz]; }
      return [...out];
    };
    expect(on(route(h, west, east, 0, h.sea, firm, true))).toEqual(['sound']);
    expect(on(route(h, west, east, 0, h.sea, firm, false))).toEqual(['bridge']);
  });
  it('is no trouble where the ground is just beneath it', () => {
    const q = build(field(...body('boards', 'pier', [0, 0], ['boards', 'size', [3, 0.3, 12]]))), h = q.ground;
    expect(h.kind[cellAt(h, 0, 0)]).toBe(3);
    expect(route(h, [0, 0, 12_000], [0, 0, 0], 0, h.sea, never, true)).not.toBeNull();
  });
});

describe('trails', () => {
  // Two gates with a row of towers between them, and so more than one way from the one to the other, about as long as each other.
  const said = field(...body('south', 'gate', [0, 22]), ...body('north', 'gate', [0, -22]), ...[-18, -12, -6, 0, 6, 12, 18].flatMap((x, i) => body(`tower${i}`, 'tower', [x, 0])));
  const { world, view } = tell(said), place = compile(world, 'quay', view), COUNT = 40;
  /** Where each of them sets out from and is going to: somewhere in the width of one gate, then of the other, and back again. */
  const trip = (seed: number, i: number): readonly [V3, V3] => { const a: V3 = [die(seed, 1, i, 0, 6001) - 3000, 0, 24_000], b: V3 = [die(seed, 2, i, 0, 6001) - 3000, 0, -24_000]; return i % 2 === 0 ? [a, b] : [b, a]; };
  /** Sends them one after another, and counts who went between which two towers. Without trails, every footfall is swept up as it is made. */
  function send(seed: number, trails: boolean): number[] {
    const cast = Array.from({ length: COUNT }, (_, i): CastMember => ({ who: `walker:${String(i).padStart(2, '0')}`, driver: 'rule', at: trip(seed, i)[0] })), sim = createSim(place, world, { cast: cast.map((m) => ({ ...m, driver: 'model' })) }), lanes = new Map<number, number>(), was = new Map<Id, number>();
    for (let t = 0; t < COUNT * 90 + 500; t++) {
      const i = t / 90, m = cast[i];
      if (m) { const to = trip(seed, i)[1]; sim.step([[m.who, { do: 'go', to: [to[0], to[2]] }]]); } else sim.step();
      if (!trails) for (const k of Object.keys(sim.state.worn)) delete sim.state.worn[k];
      for (const b of sim.state.beings) { const z = was.get(b.id) ?? b.z; if ((z > 0) !== (b.z > 0)) { const lane = Math.floor(b.x / 6000); lanes.set(lane, (lanes.get(lane) ?? 0) + 1); } was.set(b.id, b.z); }
    }
    return [...lanes.values()].sort((a, b) => b - a);
  }
  it('draw people together: most of forty go one way, and without them they do not', () => {
    const seen: string[] = [];
    for (const seed of [1, 2, 3]) {
      const with1 = send(seed, true), without = send(seed, false), all = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);
      seen.push(`${with1.join('+')} against ${without.join('+')}`);
      expect([all(with1), all(without)], seen.join('; ')).toEqual([COUNT, COUNT]);
      expect((with1[0] ?? 0) / COUNT, seen.join('; ')).toBeGreaterThanOrEqual(0.7);
      expect((without[0] ?? 0) / COUNT, seen.join('; ')).toBeLessThan(0.7);
    }
  });
  it('are cheaper to walk, the more so the more they are walked, and never so cheap as to be worth any distance', () => {
    const g = build(field()).ground, from: V3 = [-20_000, 0, 0], to: V3 = [20_000, 0, 0], off = 6000;
    /** A trail that leaves the straight line and comes back to it, so many footfalls deep. */
    const about = (n: number, away: number): Record<string, number> => { const w: Record<string, number> = {}; for (let x = -20_000; x < 20_000; x += 500) w[track(x, Math.min(away, 20_000 - Math.abs(x)))] = n; return w; };
    /** One that goes off square and comes back square, half as long again and more. */
    const round: Record<string, number> = {};
    for (let v = 0; v <= 24_000; v += 500) { round[track(-20_000, v)] = 400; round[track(20_000, v)] = 400; round[track(Math.min(20_000, v * 2 - 20_000), 24_000)] = 400; }
    const straying = (w: Record<string, number>): number => Math.max(...(route(g, from, to, 0, g.sea, always, true, w) ?? []).map(([, z]) => z)), strays = (n: number, away: number): number => straying(about(n, away));
    expect(strays(0, off)).toBeLessThan(500);
    expect(strays(3, off)).toBeLessThan(2000);
    expect(strays(30, off)).toBeGreaterThan(4000);
    expect(route(g, from, to, 0, g.sea, always, true, about(400, off))).toEqual(route(g, from, to, 0, g.sea, always, true, about(30, off)));
    expect(straying(round)).toBeLessThan(2500);
    // Footfalls outside the place, or that are not numbers of anything, change nothing.
    expect(route(g, from, to, 0, g.sea, always, true, { '900,900': 40, '-900,0': 40, nonsense: 40, '0,1': -5 })).toEqual(route(g, from, to, 0, g.sea, always, true));
  });
  it('take the cheapest way there is', () => {
    // Beside a search with no guess in it, over random footfalls: never dearer by more than what straightening gives back.
    const p = build(wild(27)), g = p.ground, n = g.n, worn: Record<string, number> = {};
    for (let i = 0; i < 400; i++) worn[`${die(1, 1, i, 0, 60) - 30},${die(1, 2, i, 0, 60) - 30}`] = die(1, 3, i, 0, 45);
    const price = (x: number, z: number): number => 1 - (0.4 * Math.min(30, worn[track(x, z)] ?? 0)) / 30, from = cellAt(g, p.start[0], p.start[2]), best = new Float64Array(n * n).fill(Infinity), todo = new Set([from]);
    best[from] = 0;
    for (const c of todo) {
      todo.delete(c);
      const [x, z] = middle(g, c), step = (dx: number, dz: number): boolean => canStep(g, x, z, x + dx, z + dz, g.sea, always);
      for (const dx of [-500, 0, 500]) for (const dz of [-500, 0, 500]) {
        if ((dx === 0 && dz === 0) || !step(dx, dz) || (dx !== 0 && dz !== 0 && !(step(dx, 0) && step(0, dz)))) continue;
        const k = cellAt(g, x + dx, z + dz), d = (best[c] ?? 0) + Math.hypot(dx, dz) * price(x + dx, z + dz);
        if (d < (best[k] ?? 0) - 1e-6) { best[k] = d; todo.delete(k); todo.add(k); }
      }
    }
    let found = 0, none = 0;
    for (let i = 0; i < 60; i++) {
      const c = die(3, 1, i, 0, n * n), [x, z] = middle(g, c), r = route(g, p.start, [x, 0, z], 0, g.sea, always, true, worn), least = best[c] ?? 0;
      if (r === null) { none++; expect(least, `${i}`).toBe(Infinity); continue; }
      found++;
      let paid = 0, [ax, az] = [p.start[0], p.start[2]];
      for (const [bx, bz] of r) { const l = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(l / 50)); for (let k = 0; k < m; k++) { const [qx, qz] = [ax + ((bx - ax) * (k + 0.5)) / m, az + ((bz - az) * (k + 0.5)) / m]; paid += (l / m) * price(qx, qz); expect(open(g, Math.round(qx), Math.round(qz), g.sea, always)).toBe(true); } [ax, az] = [bx, bz]; }
      expect(paid, `${i}: ${Math.round(paid)} against ${Math.round(least)}`).toBeLessThan(least * 1.03 + 800);
    }
    expect([found > 20, none > 0]).toEqual([true, true]);
  });
});

// ── arithmetic ──────────────────────────────────────────────────────────────────────────

describe('arithmetic', () => {
  it('agrees with the arithmetic of the machine it runs on, to the last figure it gives', () => {
    for (let a = -1024; a < 2048; a++) { const t = (a / 1024) * 2 * Math.PI; expect(Math.abs(sin1024(a) - Math.sin(t) * 1000), `${a}`).toBeLessThanOrEqual(0.501); expect(Math.abs(cos1024(a) - Math.cos(t) * 1000), `${a}`).toBeLessThanOrEqual(0.501); }
    for (let i = 0; i < 4000; i++) {
      const x = die(1, 1, i, 0, 200_001) - 100_000, z = die(1, 2, i, 0, 200_001) - 100_000, t = (Math.atan2(x, -z) / (2 * Math.PI)) * 1024, off = Math.abs(((bearing(x, z) - t + 1536) % 1024 + 1024) % 1024 - 512);
      expect(off, `${x},${z}`).toBeLessThanOrEqual(0.501);
      expect(dist(x, z, 0, 0)).toBe(Math.floor(Math.hypot(x, z)));
    }
    expect([[0, -5], [5, 0], [0, 5], [-5, 0], [0, 0]].map(([x = 0, z = 0]) => bearing(x, z))).toEqual([0, 256, 512, 768, 0]);
    for (const n of [0, 1, 3, 4, 2 ** 40 - 1, 2 ** 40, (2 ** 25 - 1) ** 2, (2 ** 25 - 1) ** 2 - 1]) { const r = isqrt(n); expect(r * r <= n && (r + 1) * (r + 1) > n, `${n}`).toBe(true); }
  });
  it('has dice that are fair, and that do not care when they are asked', () => {
    const count = Array.from({ length: 6 }, () => 0);
    for (let i = 0; i < 60_000; i++) { const d = die(7, 1, i, 3, 6); count[d] = (count[d] ?? 0) + 1; }
    // Five degrees of freedom: a fair die is past 25 about once in seven thousand tries.
    expect(count.reduce((s, n) => s + (n - 10_000) ** 2 / 10_000, 0)).toBeLessThan(25);
    expect(die(7, 1, 500, 3, 1000)).toBe(die(7, 1, 500, 3, 1000));
    expect(new Set([die(7, 1, 500, 3, 1e9), die(8, 1, 500, 3, 1e9), die(7, 2, 500, 3, 1e9), die(7, 1, 501, 3, 1e9), die(7, 1, 500, 4, 1e9)]).size).toBe(5);
  });
  it('has hills without cliffs in them, the same in whatever order they are asked about', () => {
    const at = (i: number): readonly [number, number] => [die(2, 1, i, 0, 160_000) - 80_000, die(2, 2, i, 0, 160_000) - 80_000], first = Array.from({ length: 2000 }, (_, i) => { const [x, z] = at(i); return [noise(9, x, z, 9000), fbm(9, x, z, 14_000, 3)]; });
    for (let i = 1999; i >= 0; i--) {
      const [x, z] = at(i), a = noise(9, x, z, 9000), b = fbm(9, x, z, 14_000, 3);
      expect([a, b]).toEqual(first[i]);
      expect(a >= 0 && a <= 1000 && b >= 0 && b <= 1000).toBe(true);
      expect(Math.abs(noise(9, x + 90, z, 9000) - a)).toBeLessThan(20);
    }
    const all = first.map((f) => f[0] ?? 0);
    expect([Math.min(...all) < 200, Math.max(...all) > 800]).toEqual([true, true]);
  });
});

// ── time ────────────────────────────────────────────────────────────────────────────────

describe('time', () => {
  /** What each of several goes costs, least first, by the processor's count and not the clock's, so that other work beside it is not counted in. */
  const costs = (n: number, f: (i: number) => void): readonly number[] => Array.from({ length: n }, (_, i) => { const was = process.cpuUsage(); f(i); const { user, system } = process.cpuUsage(was); return user + system; }).sort((a, b) => a - b);
  const median = (n: number, f: (i: number) => void): number => costs(n, f)[n >> 1] ?? 0;
  /** What a thing costs when nothing is cleared away in the middle of it. */
  const least = (n: number, f: () => void): number => costs(n, f)[0] ?? 0;
  it('is short enough to be waited for: a place as full as one may be, a way across it, and a look at the sea', () => {
    const forms = ['house', 'tower', 'tree', 'wall', 'rocks', 'well', 'cairn', 'lamp', 'table', 'jar'], crowd = (n: number): Said[] => Array.from({ length: n }, (_, i) => body(`b${i}`, forms[i % forms.length] ?? 'stone', null).filter((x) => x[1] !== 'name')).flat(), many = field(['quay', 'span', 160], ...crowd(600)), { world, view } = tell(many.filter((x) => x[0] !== 'quay' || x[1] !== 'span' || x[2] === 160));
    let p = compile(world, 'quay', view);
    const full = least(5, () => { p = compile({ ...world }, 'quay', view); }), g = p.ground, half = (g.n * g.cell) / 2 - 2000, worn = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`${die(1, 1, i, 0, 80) - 40},${die(1, 2, i, 0, 80) - 40}`, 30]));
    expect(p.sites).toHaveLength(600);
    expect(wrong(p)).toEqual([]);
    const across = median(21, (i) => { route(g, [-half, 0, (i - 10) * 3000], [half, 0, (10 - i) * 3000], 0, g.sea, always, true); }), trod = median(21, (i) => { route(g, [-half, 0, (i - 10) * 3000], [half, 0, (10 - i) * 3000], 0, g.sea, always, true, worn); });
    const one = tell(field(...crowd(601)));
    expect(() => compile(one.world, 'quay', one.view)).toThrow(/601 bodies/);
    // Beside text sorted, kept and found again, always as much of it: a slow machine is slow at both. Node 20 lays a place out four times slower than
    // Node 22 does and sorts as fast, so each has its own bound: five yards and twenty are what it costs. Every body held against every other makes them thirty and forty-seven.
    const most = Number.parseInt(process.versions.node, 10) < 22 ? 40 : 15;
    const yard = least(5, () => { const m = new Map(Array.from({ length: 40_000 }, (_, k) => `${Math.imul(k, 0x9E3779B1) >>> 0} ${k}`).sort().map((x, k) => [x, k])); if ([...m.keys()].reduce((n, k) => n + (m.get(k) ?? 0), 0) === 0) throw new Error('nothing was done'); });
    expect([full / yard, across / yard, trod / yard].map((x) => Number(x.toFixed(2))), 'yards for a full place, a way across, a way across with trails').toSatisfy(([a, b, c]: number[]) => (a ?? 99) < most && (b ?? 99) < 1.5 && (c ?? 99) < 5);
  }, 120_000);
});
