/**
 * Turning the world: the same spot in the next universe that has this place.
 *
 * Here is what does not need the picture: which universes are relatives of this one and in what order, what one of them has otherwise and how that is said, how much of
 * each is standing while the world turns, and whose word counts. walk.ts paints it and stands in it.
 */
import type { Vec3 } from '../splat/cloud.js';
import type { Light } from '../splat/renderer.js';
import type { Pluriverse } from '../src/engine.js';
import { EVEN, canon } from '../src/lens.js';
import { compile } from '../src/place.js';
import { readings, worldOf } from '../src/settle.js';
import type { Being, Id, Lens, Place, Pubkey, Site, UniverseId, V3 } from '../src/types.js';
import type { App } from './app.js';
import { clamp, off, smooth } from './eye.js';

const isSite = (w: Site | Being): w is Site => 'stuff' in w;
const m = (v: number): number => v / 1000;
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);

// ── who is related ──────────────────────────────────────────────────────────────────────

export interface Relative { readonly u: UniverseId; readonly name: string }
/**
 * The universes that come of one beginning, through every parting and every joining, in the one order that is the same from wherever one looks: the eldest, then the one
 * that has gone the least way from it, and so on out. A branch of one's own therefore stands beside what it is a branch of. `without` are those that lack the place.
 */
export function relatives(plv: Pluriverse, u: UniverseId, place: Id): { readonly here: readonly Relative[]; readonly without: readonly Relative[] } {
  const { strands } = plv.loom(), kin = new Set([u]);
  for (let n = 0; n !== kin.size;) { n = kin.size; for (const s of strands) for (const j of s.joins) if ((j.kind === 'fork' || j.kind === 'converge') && (kin.has(s.u) || kin.has(j.from))) { kin.add(s.u); kin.add(j.from); } }
  const all = strands.filter((s) => kin.has(s.u)), past = (x: UniverseId): ReadonlySet<string> => new Set(plv.store.closure(plv.store.heads(x))), first = all[0], root = first ? past(first.u) : new Set<string>();
  const gone = new Map(all.map((s) => { const p = past(s.u); let n = root.size; for (const c of p) n += root.has(c) ? -1 : 1; return [s.u, n] as const; })), ordered = all.map((s, i) => ({ s, i })).sort((a, b) => (a.s === first ? -1 : b.s === first ? 1 : (gone.get(a.s.u) ?? 0) - (gone.get(b.s.u) ?? 0) || a.i - b.i)).map(({ s }) => ({ u: s.u, name: s.name }));
  const has = (x: Relative): boolean => x.u === u || plv.card(x.u).places.some((p) => p.id === place);
  return { here: ordered.filter(has), without: ordered.filter((x) => !has(x)) };
}

// ── what is otherwise ───────────────────────────────────────────────────────────────────

/** Forms that somebody has to build, so that where one is not told of it was never built. */
const RAISED: ReadonlySet<string> = new Set(['tower', 'house', 'hall', 'wall', 'gate', 'bridge', 'pier', 'stair', 'well', 'mill', 'shrine', 'stall', 'kiln', 'fence', 'dome', 'mast', 'engine']);
const SEVERAL = /(?:teeth|feet|men|women|people|folk|children|geese|mice|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|both)$/i;
/** What a thing can be said to be in so many words. Any other state is one that only its own story knows the sense of. */
const PLAIN = /^(?:lit|out|dark|open|shut|closed|locked|still|running|broken|whole|mended|burned|burning|fallen|drowned|flooded|dry|drying|wet|full|empty|gone|asleep|awake)$/;
/** Whatever is not a person. */
const thing = (w: Site | Being): boolean => isSite(w) || w.form !== 'person';
/** Whether a name is the name of several. Without an article only a thing can be: people are called all sorts. */
const several = (name: string, plain = false): boolean => { if (!/^(?:the|these|those) /i.test(name) && (!plain || /^(?:an?|one|number) /i.test(name))) return false; const head = name.replace(/,.*$/, '').replace(/ (?:of|at|in|on|by|with|from|for|to|under|over|that|which|who|where) .*$/, ''); return SEVERAL.test(head) || /[^suiao']s$/.test(head); };
/** A name as it stands inside a sentence. */
export const midway = (name: string): string => { const s = name.replace(/\*/g, '').replace(/^(The|A|An|One|Some|These|Those|This) /, (x) => x.toLowerCase()); return s.includes(', ') ? `${s},` : s; };
/** Names that are no use in the middle of a sentence: too long to be one, or the beginning of another. */
const awkward = (name: string): boolean => name.length > 46 || /[.?!:]$|^(?:some(?:thing|body|one)|nothing|on|in|at|of|for|to|against|from|by|with|under|over|what|who|where|when|how|why)\b/i.test(name);

/** A body as it stands in a universe at this moment. mm. */
export interface Stood { readonly w: Site | Being; readonly state: string; readonly at: readonly [number, number, number]; /** In somebody's hand. */ readonly held: Id | null }
/** One thing that is otherwise there. `says` goes on from "In ..." or from "Here". */
export interface Otherwise { readonly id: Id; readonly says: string; /** Metres from where one stands, and which way: x to the east, z to the south. */ readonly far: number; readonly to: readonly [number, number]; /** Which side of whoever looks, where it is not in front of them. */ readonly side: string | null; readonly worth: number; /** Everything about it is as it was, and only how many vouch for it is not. */ readonly soft: boolean }

/** Whether two look the same, but for where they are and how many stand behind them. */
export function alike(a: Stood, b: Stood, from: Place, to: Place): boolean {
  const paint = ({ w }: Stood, p: Place): string => (isSite(w) ? JSON.stringify([w.form, w.stuff, p.look.stuff[w.stuff], w.size, w.m, w.name, w.params, w.side]) : JSON.stringify([w.form, w.name, w.look]));
  return a.state === b.state && a.held === b.held && (!isSite(a.w) || !isSite(b.w) || a.w.turn === b.w.turn) && paint(a, from) === paint(b, to);
}

/**
 * What is otherwise in another universe, what one would notice first at the head: what is large, near, and in the picture that `eye` has of it. `a` is where one is, `b` is
 * the other. Everything is told of `b`, and out of what the two really hold: that nobody has heard of a thing is said only where nothing at all is said of it.
 */
export function otherwise(a: { readonly place: Place; readonly stood: readonly Stood[] }, b: { readonly place: Place; readonly stood: readonly Stood[]; /** Whether anything at all is said of it there. */ readonly knows: (id: Id) => boolean }, at: readonly [number, number, number], eye?: { readonly yaw: number; /** Half of what is in the picture from side to side, radians. */ readonly half: number }): readonly Otherwise[] {
  const ids = new Map<Id, { a: Stood[]; b: Stood[] }>(), of = (id: Id): { a: Stood[]; b: Stood[] } => { let x = ids.get(id); if (!x) ids.set(id, x = { a: [], b: [] }); return x; };
  for (const s of a.stood) of(s.w.id).a.push(s); for (const s of b.stood) of(s.w.id).b.push(s);
  const out: Otherwise[] = [], main = (xs: readonly Stood[]): Stood | undefined => xs.find((s) => !isSite(s.w) || !s.w.side?.out) ?? xs[0];
  for (const [id, x] of ids) {
    const p = main(x.a), q = main(x.b), one = q ?? p; if (!one || (isSite(one.w) && one.w.params['mark-of'] !== undefined)) continue;
    const { w } = one, name = midway(w.name), are = several(name, thing(w)) ? 'are' : 'is', were = several(name, thing(w)) ? 'were' : 'was', alive = !isSite(w), built = RAISED.has(w.form), none = /^an? /.test(name);
    let says = '', much = 1, soft = false;
    if (!q && p) {
      const unknown = !b.knows(id);
      says = none ? `there is no ${name.replace(/^an? /, '')}` : !unknown ? `${name} ${are} not to be found` : built ? `${name} ${were} never built` : `nobody has heard of ${name}`; much = alive || built ? 2.2 : 1.7; if (isSite(w) && w.m !== 'Asserted') much = 0.4;
    } else if (q && !p) { says = alive ? `you meet ${name}` : built && !none ? `${name} ${several(name, thing(w)) ? 'stand' : 'stands'}` : `you find ${name}`; much = alive || built ? 2.2 : 1.7; if (isSite(w) && w.m !== 'Asserted') much = 0.4; } else if (p && q) {
      const v = p.w, reads = isSite(w) ? w.params['bears'] : undefined, state = q.state.replace(/[-_]/g, ' '), was = p.state.replace(/[-_]/g, ' '), told = (n: number): string => (n === 2 ? 'two ways' : 'several ways');
      const sharper = w.focus - v.focus, moved = Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]);
      if (isSite(w) && isSite(v) && w.m !== v.m && (w.m !== 'Asserted' || v.m !== 'Asserted')) says = w.m === 'Counterfactual' ? `${name} ${are} said never to have been` : w.m === 'Hypothetical' ? `${name} ${are} only a guess` : v.m === 'Hypothetical' ? `${name} ${are} more than a guess` : `${name} ${are} told as true`;
      else if (x.a.length !== x.b.length) says = x.b.length > 1 ? `${name} ${are} told ${told(x.b.length)}` : `${name} ${are} told one way only`;
      else if (w.form === 'waystone' && (q.state === 'held') !== (p.state === 'held')) says = `${name} ${several(name, thing(w)) ? 'hold' : 'holds'} ${q.state === 'held' ? 'a moment' : 'no moment'}`;
      else if (p.state !== q.state && (isSite(w) || state === 'asleep' || was === 'asleep') && (PLAIN.test(state) || (state === '' && PLAIN.test(was)))) says = state !== '' ? `${name} ${are} ${state}` : `${name} ${are} not ${was}`;
      else if (midway(v.name) !== name) says = `${midway(v.name)} ${several(midway(v.name), thing(v)) ? 'are' : 'is'} called ${name}`;
      else if (typeof reads === 'string' && isSite(v) && v.params['bears'] !== reads && reads.length <= 48) says = `${name} ${several(name, thing(w)) ? 'read' : 'reads'} “${reads}”`;
      else if (isSite(w) && !p.held && !q.held && moved > 2500) says = `${name} ${several(name, thing(w)) ? 'stand' : 'stands'} elsewhere`;
      else if (!alike(p, q, a.place, b.place)) { says = `${name} ${are} not the same`; much = 0.35; }
      else if (Math.abs(sharper) >= 100) { says = `${name} ${are} ${sharper > 0 ? 'easier' : 'harder'} to make out`; much = Math.abs(sharper) / 2500; soft = true; }
    }
    if (says === '') continue;
    const [px, , pz] = one.at, far = m(Math.hypot(px - at[0], pz - at[2])), big = isSite(w) ? m(Math.max(...w.size)) : 2.5, near = Math.max(0, far - (isSite(w) ? m(Math.max(w.size[0], w.size[2])) / 2 : 0)), round = eye ? off(Math.atan2(px - at[0], at[2] - pz), eye.yaw) : 0, aside = Math.abs(round), seen = !eye || aside < eye.half + Math.atan2(big / 3, Math.max(1, far));
    out.push({ id, says: says.replace(/,$/, ''), far: near, to: [px - at[0], pz - at[2]], side: seen || near < 2 ? null : aside > 2.4 ? 'behind you' : round > 0 ? 'to your right' : 'to your left', worth: ((much * (seen ? 2.4 : 0.8) * (1.5 + Math.min(9, big))) / (near + 9)) * (awkward(name) ? 0.02 : 1), soft });
  }
  return out.sort((p, q) => q.worth - p.worth || (p.id < q.id ? -1 : 1));
}
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const wayOf = ([x, z]: readonly [number, number]): string => WAYS[Math.round((Math.atan2(x, -z) / (Math.PI * 2)) * 8 + 8) % 8] ?? 'north';
/** The one line about it. `where` is "Here", or "In" and the name of the universe while one is not there yet. */
export function inOneLine(xs: readonly Otherwise[], sight: number, where: string, other: string): string {
  const near = xs.filter((x) => x.far <= sight), hard = near.filter((x) => !x.soft), one = hard[0] ?? near[0];
  if (one) { const n = hard.length - 1; return `${where} ${one.says}.${one.side === null ? '' : ` Look ${one.side}, ${Math.round(one.far) <= 1 ? 'a metre' : `${Math.round(one.far)} metres`} off.`}${n > 0 ? ` ${n === 1 ? 'One other thing is' : `${n} other things are`} different too.` : ''}`; }
  const far = xs.find((x) => !x.soft); if (far) return `${where} nothing is different as far as you can see. ${Math.round(far.far / 5) * 5} metres to the ${wayOf(far.to)}, ${far.says}.`;
  return `${where} this place is just as it is in ${other}.`;
}

// ── two lights ──────────────────────────────────────────────────────────────────────────

const blend = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** The light of a world that is so far turned into another: a lamp that burns in both burns on, and the others come up or go down. */
export function between(a: Light, b: Light, k: number): Light {
  if (k <= 0) return a; const same = (x: Light['lamps'][number], y: Light['lamps'][number]): boolean => x.at.every((v, i) => Math.abs(v - (y.at[i] ?? 0)) < 0.4) && x.radius === y.radius, dim = (l: Light['lamps'][number], by: number): Light['lamps'][number] => ({ ...l, colour: [l.colour[0] * by, l.colour[1] * by, l.colour[2] * by] }), n = (x: number, y: number): number => x + (y - x) * k;
  const lamps = [...a.lamps.map((x) => { const y = b.lamps.find((l) => same(x, l)); return y ? { ...x, colour: blend(x.colour, y.colour, k) } : dim(x, 1 - k); }), ...b.lamps.filter((y) => !a.lamps.some((x) => same(x, y))).map((y) => dim(y, k))];
  return { ...a, sun: blend(a.sun, b.sun, k), sunColour: blend(a.sunColour, b.sunColour, k), sky: blend(a.sky, b.sky, k), ground: blend(a.ground, b.ground, k), fog: blend(a.fog, b.fog, k), fogK: n(a.fogK, b.fogK), skyHigh: blend(a.skyHigh, b.skyHigh, k), skyLow: blend(a.skyLow, b.skyLow, k), wind: n(a.wind, b.wind), lamps };
}

// ── the turning ─────────────────────────────────────────────────────────────────────────

/** What turning asks of the walk it turns in. */
export interface Stage {
  /** Null while there is nowhere to turn. */
  here(): { readonly u: UniverseId; readonly place: Place; readonly at: V3; readonly through: Id | null; readonly year: number } | null;
  /** Why the world cannot turn at this moment. Empty where that needs no saying. */
  held(): string | null;
  /** Whether something is being put down: the keys are for that, and the arrows are not drawn. */
  readonly full: boolean;
  /** Stands what the other has otherwise beside what is here, none of it to be seen yet, and gives the line about it, told from there. */
  bring(to: Relative): (where: string) => string;
  /** Whether all of that is painted. */
  readonly ready: boolean;
  /** Takes it away again. */
  drop(): void;
  /** One goes over, and what is told of it is told. Gives the universe that was left, which has all that was done in it, or null where somebody thought better of it. */
  cross(to: Relative): Promise<UniverseId | null>;
  /** Reads the place in a universe before it is asked for, so that the world turns at once. */
  warm(u: UniverseId): void;
  /** Shows the place as it is when it is read with other ears. */
  hear(place: Place): void;
  /** When whoever walks last looked about, ms: as long as they do, nothing goes by itself. */
  readonly touched: number;
}
export interface Turn {
  /** How much of what is otherwise there stands here: 0 none .. 1 all, and as much less of what is only here. */
  readonly share: number;
  readonly to: Relative | null;
  /** What has the place of what is to be done next, while the world turns and for a while after. */
  readonly line: string | null;
  frame(now: number, dt: number): void;
  /** Both stand there, each by half, and what can be done about it. Null otherwise. */
  readonly halfway: { on(): void; back(): void } | null;
  /** `at` is when it was pressed or let go of, which may be a good while before anybody hears of it. True when the key meant something. */
  key(code: string, down: boolean, at?: number): boolean;
  /** Turns the place to one of its relatives, whichever stands next to it. */
  turnTo(u: UniverseId): void;
  /** The world does not turn any more: the place has changed under it. */
  end(): void;
  /** That, and nobody asks any longer whose word counts: one has gone somewhere else. */
  shut(): void;
  /** The relatives that have this place, one's own universe among them, and those that lack it. */
  kin(): ReturnType<typeof relatives>;
}
/** Pixels a finger goes before it is a swipe, and how far it goes for a whole turn at most. */
const SLACK = 7, SPAN = 330;
/** Milliseconds that both stand when they are let go of halfway, and that the line stays when one has gone over. */
const HALF = 7000, TOLD = 9000;

export function makeTurn(app: App, g: Stage): Turn {
  const { ui, plv, sound } = app, { h, svg } = ui, strip = document.getElementById('here') as HTMLElement, name = strip.querySelector('.here-name') as HTMLElement;
  const drawing = (d: string): SVGElement => svg('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, svg('path', { d }));
  const other = h('span', { class: 'here-other', 'aria-hidden': 'true' }), marks = h('span', { class: 'kin-marks', 'aria-hidden': 'true' });
  const arrow = (dir: 1 | -1, d: string, k: string): HTMLButtonElement => h('button', { type: 'button', class: 'kin-way', onclick: () => { step(dir); } }, ...(dir < 0 ? [h('kbd', { 'aria-hidden': 'true' }, k), drawing(d)] : [drawing(d), h('kbd', { 'aria-hidden': 'true' }, k)]));
  const back = arrow(-1, 'M14.2 6.4c-2 1.7-3.9 3.5-5.3 5.7 1.3 2 3.1 3.9 5.1 5.5', 'Q'), on = arrow(1, 'M9.8 6.4c2 1.7 3.9 3.5 5.3 5.7-1.3 2-3.1 3.9-5.1 5.5', 'R'), group = h('span', { class: 'kin', role: 'group', 'aria-label': 'This place in other universes' }, back, marks, on);
  // Both names are on one band, which goes along under the finger.
  const band = h('span', { class: 'here-names' }); name.replaceWith(band); band.append(name, other); strip.append(group);

  // ── the family, read again only when the history changes ──
  let known: { readonly at: string; readonly kin: ReturnType<typeof relatives> } | null = null; plv.onChange(() => { known = null; });
  const NOBODY: ReturnType<typeof relatives> = { here: [], without: [] };
  const kin = (): ReturnType<typeof relatives> => { const s = g.here(); if (!s) return NOBODY; const at = `${s.u}|${s.place.id}`; if (known?.at !== at) known = { at, kin: relatives(plv, s.u, s.place.id) }; return known.kin; };
  /** Where one came from by turning, and which way leads back to it: always to where one was, though what one did there may since have made a universe of its own out of it. */
  let came: { readonly from: UniverseId; readonly at: string; readonly dir: 1 | -1 } | null = null;
  const beside = (dir: 1 | -1): Relative | null => {
    const s = g.here(), all = kin().here, i = all.findIndex((x) => x.u === s?.u); if (!s || all.length < 2 || i < 0) return null;
    return (came && came.dir === dir && came.at === `${s.u}|${s.place.id}` ? all.find((x) => x.u === came?.from) : undefined) ?? all[(i + dir + all.length) % all.length] ?? null;
  };

  // ── how far it has turned ──
  /** `k` is how far it is meant to be; `shown` how far it is. What is only here begins to lift off at once, and the rest waits until all of the other is painted. */
  let way: { readonly to: Relative; readonly dir: 1 | -1; readonly from: string; k: number; readonly says: (where: string) => string } | null = null, shown = 0, crossing = false, told: { readonly text: string; readonly until: number } | null = null, spare = 0;
  /** Where it goes by itself: from, to, since, for how long. */
  let goes: { readonly from: number; readonly to: 0 | 1; readonly at: number; readonly ms: number } | null = null, rests = 0;
  let hand: { readonly id: number; readonly x: number; readonly y: number; /** Where on the finger's way there is nothing turned. */ zero: number; swiping: boolean; /** Where it was in the last tenth of a second, and when. */ trail: { readonly at: number; readonly x: number }[] } | null = null, held: { readonly code: string; readonly at: number } | null = null;
  const span = (): number => Math.min(SPAN, window.innerWidth * 0.62);
  /** Why there is no other way for a place to be. */
  const alone = (place: string, own: string): string => { const { without } = kin(), n = without.length; return n === 0 ? `Nothing has parted from ${own} yet, so there is no other way for this place to be. A branch begins with whatever you change.` : n === 1 ? `${without[0]?.name ?? ''} has the same beginning as ${own}, but ${midway(place)} is not in it.` : `${n > 3 ? `${n} other universes` : listed(without.map((x) => x.name))} have the same beginning as ${own}, but ${midway(place)} is in none of them.`; };
  /** Begins to turn one way. False where there is nothing that way, and that is said. */
  function begin(dir: 1 | -1, to = beside(dir)): boolean {
    const s = g.here(), why = g.held(); if (!s || crossing) return false;
    if (why !== null) { if (why !== '') ui.tell(why, { tone: 'refused' }); return false; }
    if (!to) { ui.tell(alone(s.place.name, plv.card(s.u).name)); return false; }
    listen(false);
    if (way?.to.u === to.u) { way = { ...way, dir }; goes = null; rests = 0; return true; }
    try { way = { to, dir, from: plv.card(s.u).name, k: 0, says: g.bring(to) }; } catch (e) { way = null; ui.wrong(e); return false; }
    goes = null; rests = 0; shown = 0; spare = 0; told = null; return true;
  }
  const go = (to: 0 | 1): void => { if (!way) return; rests = 0; goes = { from: way.k, to, at: performance.now(), ms: ui.reducedMotion ? 260 : 220 + 900 * Math.abs(to - way.k) }; };
  /** Let go: it goes on or back the way it was going; from a hand that has come to rest halfway it stays, for a while, with both standing there. */
  const release = (speed: number): void => { if (!way) return; const { k } = way; if (Math.abs(speed) > 0.35) go(speed > 0 ? 1 : 0); else if (Math.abs(k - 0.5) < 0.09) { way.k = 0.5; rests = performance.now() + HALF; } else go(k > 0.5 ? 1 : 0); };
  /** Asked again while it turns, it goes on the way it was going, and asked for the other way it goes back. True when that is what was meant. */
  const again = (dir: 1 | -1): boolean => { if (!way || (!goes && rests === 0) || (way.dir !== dir && goes?.to === 0 && way.k < 0.1)) return false; go(way.dir === dir ? 1 : 0); return true; };
  const step = (dir: 1 | -1): void => { if (!again(dir) && begin(dir)) go(1); };
  function end(): void { way = null; spare = 0; goes = null; rests = 0; shown = 0; hand = null; held = null; told = null; g.drop(); }
  async function cross(): Promise<void> {
    const w = way; if (!w || crossing) return; crossing = true;
    try {
      sound.play('cross');
      const from = await g.cross(w.to), s = g.here();
      if (from !== null && s) { way = null; goes = null; shown = 0; spare = 0; came = { from, at: `${s.u}|${s.place.id}`, dir: w.dir === 1 ? -1 : 1 }; told = { text: w.says('Here'), until: performance.now() + TOLD }; } else if (way === w) go(0);
    } catch (e) { ui.wrong(e); if (way === w) go(0); } finally { crossing = false; }
  }

  // ── a finger on the strip ──
  strip.addEventListener('pointerdown', (e) => {
    if (crossing || hand || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // Caught on its way it stays where it is, under the finger.
    hand = { id: e.pointerId, x: e.clientX, y: e.clientY, zero: e.clientX + (way ? way.dir * way.k * span() : 0), swiping: false, trail: [{ at: e.timeStamp, x: e.clientX }] };
    for (const d of [1, -1] as const) { const to = beside(d); if (to) setTimeout(() => { g.warm(to.u); }, 0); }
  });
  strip.addEventListener('pointermove', (e) => {
    const f = hand; if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x; f.trail.push({ at: e.timeStamp, x: e.clientX }); while (f.trail.length > 2 && e.timeStamp - (f.trail[1]?.at ?? 0) >= 100) f.trail.shift();
    if (!f.swiping) {
      if (Math.abs(dx) < SLACK || Math.abs(dx) < Math.abs(e.clientY - f.y)) return;
      f.swiping = true; try { strip.setPointerCapture(e.pointerId); } catch { /* It has been lifted already. */ }
      if (!way) f.zero = f.x + Math.sign(dx) * SLACK;
    }
    const by = f.zero - e.clientX, dir = by >= 0 ? 1 : -1;
    // Past where it began and on to the other side, it is the relative on that side.
    if (!way || (way.dir !== dir && Math.abs(by) > 4)) { if (!begin(dir)) { hand = null; return; } }
    if (way) { goes = null; rests = 0; way.k = way.dir === dir ? clamp(Math.abs(by) / span(), 0, 1) : 0; }
  });
  const lift = (e: PointerEvent): void => { const f = hand; if (!f || f.id !== e.pointerId) return; hand = null; if (!f.swiping || !way) return; hushed = performance.now();
    const a = f.trail[0], z = f.trail[f.trail.length - 1]; release(!a || !z || e.timeStamp - z.at > 90 ? 0 : (-way.dir * (z.x - a.x)) / Math.max(16, z.at - a.at));
  };
  strip.addEventListener('pointerup', lift); strip.addEventListener('pointercancel', lift);
  // What ends a swipe is not a tap on whatever the finger was lifted over.
  let hushed = -1e9; strip.addEventListener('click', (e) => { if (performance.now() - hushed < 350) { e.preventDefault(); e.stopPropagation(); } }, { capture: true });
  const key = (code: string, down: boolean, at = performance.now()): boolean => {
    if (!down) { const f = held; if (f?.code !== code) return false; held = null; if (way) { if (at - f.at < 260 || way.k < 0.12) go(1); else release(0); } return true; }
    if (code === 'Escape' && way && !crossing) { go(0); return true; }
    const dir = code === 'KeyR' ? 1 : code === 'KeyQ' ? -1 : 0; if (dir === 0) return false;
    if (!again(dir) && begin(dir)) held = { code, at }; return true;
  };

  // ── a frame of it ──
  let drawn = '';
  function frame(now: number, dt: number): void {
    const w = way;
    if (w) {
      // A key that is kept down turns it slowly, for as long as it is, and never ahead of what can be seen of it.
      if (held && now - held.at > 260) w.k = clamp(Math.min(w.k, shown + 0.04) + Math.min(0.045, dt * 0.42), 0, 1);
      if (goes) { const t = clamp((now - goes.at) / goes.ms, 0, 1); w.k = goes.from + (goes.to - goes.from) * (hand || goes.from > 0.03 ? 1 - (1 - t) ** 2.4 : smooth(t)); if (t >= 1) { w.k = goes.to; if (goes.to === 0) { goes = null; way = null; spare = now + 4000; } } }
      else if (rests > 0 && now > Math.max(rests, g.touched + HALF / 2)) go(0);
      // However slow a machine is, it shows some of the way.
      const most = Math.min(0.2, dt * 3.6), to = g.ready ? w.k : Math.min(w.k, 0.3); shown += clamp(to - shown, -most, most); if (Math.abs(to - shown) < 0.002) shown = to;
      if (w === way && goes?.to === 1 && w.k >= 1 && shown >= 1 && !crossing) void cross();
    } else if (shown > 0) shown = Math.max(0, shown - dt * 3.6);
    // Whoever goes back and forth finds it standing where it was.
    if (!way && spare > 0 && now > spare) { spare = 0; g.drop(); }
    if (told && now > told.until) told = null;
    if (ears) { const s = g.here(); if (!s || ears.at !== `${s.u}|${s.place.id}`) listen(false); }
    draw();
  }
  /** The name goes out one way as the other comes in, and the light goes from mark to mark. */
  function draw(): void {
    const s = g.here(), all = kin().here, i = all.findIndex((x) => x.u === s?.u), w = way, k = w ? w.k : 0, j = w ? all.findIndex((x) => x.u === w.to.u) : -1, now = `${s?.u ?? ''} ${s?.place.id ?? ''} ${all.length} ${known === null ? '' : known.at} ${i} ${j} ${w?.dir ?? 0} ${k.toFixed(3)} ${crossing} ${g.full}`, hide = all.length < 2 || g.full; if (now === drawn) return; drawn = now;
    if (group.hidden !== hide) group.hidden = hide;
    if (marks.childElementCount !== all.length) marks.replaceChildren(...all.map(() => h('i')));
    [...marks.children].forEach((e, n) => { (e as HTMLElement).style.setProperty('--lit', (n === i ? 1 - (j >= 0 && j !== i ? k : 0) : n === j ? k : 0).toFixed(2)); });
    for (const [b, d] of [[back, -1], [on, 1]] as const) { const to = beside(d), says = to ? `Turn this place into what it is in ${to.name}` : ''; if (b.title !== says) { b.title = says; b.setAttribute('aria-label', says); } }
    if (w && other.textContent !== w.to.name) other.textContent = w.to.name;
    if (w) {
      // Up to halfway the other comes in beside it, and from there on this one goes: at the half both can be read.
      const wide = name.offsetWidth, next = other.offsetWidth, gap = 14, come = clamp(k * 2, 0, 1), go1 = clamp(k * 2 - 1, 0, 1), x = w.dir > 0 ? -(wide + gap) * go1 : -(next + gap) * (1 - come);
      band.style.width = `${Math.round((wide + gap) * (1 - go1) + (next + gap) * come - gap)}px`; name.style.transform = `translateX(${Math.round(w.dir > 0 ? x : x + next + gap)}px)`; other.style.transform = `translateX(${Math.round(w.dir > 0 ? x + wide + gap : x)}px)`; band.style.setProperty('--a', (w.dir > 0 ? go1 > 0.01 && go1 < 1 : come < 0.99) ? '12px' : '0px'); band.style.setProperty('--b', (w.dir > 0 ? come < 0.99 : go1 > 0.01 && go1 < 1) || band.scrollWidth > band.clientWidth + 1 ? '12px' : '0px'); name.style.opacity = (1 - 0.6 * k).toFixed(2); other.style.opacity = (0.4 + 0.6 * k).toFixed(2);
    } else { band.style.width = ''; name.style.transform = ''; name.style.opacity = ''; }
    band.classList.toggle('going', w !== null); strip.classList.toggle('turning', w !== null);
  }

  // ── whose word counts ──
  /** What one hears of a place: how many of its voices are counted, the ones that have said most of it first, and the place as it is by their word alone. */
  let ears: { readonly voices: readonly Pubkey[]; readonly places: Map<number, Place>; hash: string; n: number; readonly at: string } | null = null;
  const dial = h('button', { type: 'button', class: 'ear', 'aria-expanded': 'false', title: 'Whose word counts', 'aria-label': 'Whose word counts', onclick: () => { listen(ears === null); } }, svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', fill: 'currentColor' }, svg('circle', { cx: 5.2, cy: 12, r: 3.4, opacity: 0.28 }), svg('circle', { cx: 12, cy: 12, r: 2.8, opacity: 0.55 }), svg('circle', { cx: 18.4, cy: 12, r: 2.2 }))); strip.append(dial);
  const who = h('p', { class: 'now-text' }), gains = h('p', { class: 'ear-says' }), range = h('input', { type: 'range', min: 0, step: 1, 'aria-label': 'How many voices are counted' }), stops = h('span', { class: 'ear-stops', 'aria-hidden': 'true' });
  const all = ui.button('Count everybody', () => { if (!ears) return; range.value = String(ears.voices.length); heard(); count(); }, { kind: 'quiet' }), panel = h('div', { class: 'ears', role: 'group', 'aria-label': 'Whose word counts' }, who, h('div', { class: 'ear-dial' }, stops, range), gains, h('div', { class: 'row' }, ui.button('Done', () => { listen(false); }, { kind: 'quiet' }), all));
  const called = (p: Pubkey): string => { const w = plv.who(p); return w.kind === 'you' ? 'you' : w.name; };
  /** The lens under which only the first so many are counted. Whoever is not known yet counts, as they always do. */
  const lensOf = (voices: readonly Pubkey[], n: number): Lens => (n >= voices.length ? EVEN : { name: 'mine', weights: Object.fromEntries(voices.map((p, i) => [p, i < n ? EVEN.other : 0])), other: EVEN.other });
  function readBy(n: number): Place | null {
    const e = ears, s = g.here(); if (!e || !s) return null; const v = plv.view(s.u); if (e.hash !== v.hash) { e.hash = v.hash; e.places.clear(); } const had = e.places.get(n); if (had) return had;
    const c = canon(plv.store, v, lensOf(e.voices, n)), reading = readings(v, c, plv.store.charters.get(s.u)?.keepers).best, p = compile(worldOf(v, c, { reading, year: s.year, ...(s.through === null ? {} : { through: s.through }) }), s.place.id, v); e.places.set(n, p); return p;
  }
  /** What one more voice does to what is near: the thing that gains most by it. */
  function heard(): void {
    const e = ears, s = g.here(); if (!e || !s) return; const n = Number(range.value), was = e.n, N = e.voices.length, names = e.voices.map(called), last = names[n - 1] ?? '', now = readBy(n); e.n = n;
    who.textContent = n === 0 ? 'Nobody’s word counts, and nothing here is sure.' : n === N ? (N === 1 ? `${last === 'you' ? 'Yours is' : `${last}’s is`} the only word there is.` : `Everybody’s word counts, all ${N}.`) : n === 1 ? `Only ${last === 'you' ? 'your' : `${last}’s`} word counts.` : n <= 3 ? `Only ${listed(names.slice(0, n))} count.` : `${n} of ${N} count, ${last} the last of them.`;
    range.setAttribute('aria-valuetext', who.textContent); all.classList.toggle('gone', n === N); [...stops.children].forEach((x, i) => { x.classList.toggle('on', i <= n); });
    if (!now) return; g.hear(now); if (n === was) { if (gains.textContent === '') gains.textContent = 'Slide it, and see what each voice is holding up.'; return; }
    // The one that made the difference is the last to come, or the first to go.
    const up = n > was, by = up ? last : names[n] ?? '', then = readBy(up ? Math.max(0, n - 1) : n + 1), old = new Map([...(then?.sites ?? []), ...(then?.beings ?? [])].map((w) => [w.id, w.focus] as const)); let most: { readonly w: Site | Being; readonly by: number; readonly worth: number } | null = null, many = 0;
    for (const w of [...now.sites, ...now.beings]) { if (isSite(w) && w.params['mark-of'] !== undefined) continue; const d = (w.focus - (old.get(w.id) ?? w.focus)) * (up ? 1 : -1), far = m(Math.hypot(w.at[0] - s.at[0], w.at[2] - s.at[2])); if (d < 25 || far > sightIn(s.place)) continue; many++; const worth = (d * (awkward(midway(w.name)) || w.name === by ? 0.05 : 1)) / (far + 12); if (!most || worth > most.worth) most = { w, by: d, worth }; }
    const lead = `${up ? 'With' : 'Without'} ${most?.w.name === by ? 'their own word' : by}`; gains.textContent = most ? `${lead}, ${midway(most.w.name)} ${several(midway(most.w.name), thing(most.w)) ? (up ? 'come' : 'grow') : up ? 'comes' : 'grows'} ${up ? 'clearer' : 'fainter'}${many > 1 ? `, and ${many === 2 ? 'one other thing' : `${many - 1} other things`}` : ''}.` : `${lead}, nothing within sight changes.`;
  }
  /** Lets it be so: in this reader's copy and in no other. */
  function count(): void { const e = ears; if (!e) return; const l = lensOf(e.voices, e.n); if (JSON.stringify(l) !== JSON.stringify(plv.lens)) plv.setLens(l); }
  /** Everybody counts again, wherever that is asked for. */
  const everybody = (): void => { const s = g.here(); plv.setLens(EVEN); if (s) g.hear(plv.place(s.u, s.place.id, { year: s.year, ...(s.through === null ? {} : { through: s.through }) })); };
  range.addEventListener('input', () => { try { heard(); } catch (e) { ui.wrong(e); } }); range.addEventListener('change', () => { try { heard(); count(); } catch (e) { ui.wrong(e); } });
  function listen(open: boolean): void {
    const s = g.here(); if (open === (ears !== null)) return;
    if (!open) { const left = ears ? ears.voices.length - ears.n : 0; ears = null; ui.aside(null); dial.setAttribute('aria-expanded', 'false'); if (left > 0) ui.tell(`${left === 1 ? 'One voice is' : `${left} voices are`} not counted now. Only your copy changed.`, { act: { label: 'Count everybody', run: everybody } }); return; }
    if (!s) return; const why = g.held(); if (why !== null) { if (why !== '') ui.tell(why, { tone: 'refused' }); return; } end();
    // First whoever has said most about what stands here, then whoever has said most.
    const facts = plv.view(s.u).facts, here = new Set([s.place.id, ...s.place.sites.map((w) => w.id), ...s.place.beings.map((w) => w.id)]), said = new Map<Pubkey, number>(); for (const f of facts) for (const p of f.who) said.set(p, (said.get(p) ?? 0) + (here.has(f.s) ? 1000 : 1));
    const weight = (p: Pubkey): number => plv.lens.weights[p] ?? plv.lens.other, voices = [...said].sort((a, b) => Number(weight(b[0]) > 0) - Number(weight(a[0]) > 0) || b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([p]) => p);
    ears = { voices, places: new Map(), hash: '', n: voices.filter((p) => weight(p) > 0).length, at: `${s.u}|${s.place.id}` };
    gains.textContent = ''; range.max = String(voices.length); range.value = String(ears.n); stops.replaceChildren(...Array.from({ length: voices.length + 1 }, () => h('i'))); dial.setAttribute('aria-expanded', 'true'); ui.aside(panel); heard(); range.focus({ preventScroll: true });
  }

  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); listen(false); dial.focus({ preventScroll: true }); } });

  return {
    get share() { return shown; }, get to() { return way?.to ?? null; },
    get halfway() { return way && rests > 0 ? { on: () => { go(1); }, back: () => { go(0); } } : null; },
    turnTo(u) { const { here } = kin(), s = g.here(), i = here.findIndex((x) => x.u === s?.u), j = here.findIndex((x) => x.u === u), to = here[j]; if (to && j !== i && begin(j > i ? 1 : -1, to)) go(1); },
    shut() { end(); listen(false); },
    get line() { const w = way; return w ? (rests > 0 ? `${w.from} and ${w.to.name} both stand here now, each by half. In a moment you are back in ${w.from}.` : w.says(`In ${w.to.name}`)) : told?.text ?? null; },
    frame, key, end, kin,
  };
}
/** How far off one can tell what a thing is, metres: not as far as one can see. */
export const sightIn = (p: Place): number => Math.min(80, p.look.far * 0.6);
