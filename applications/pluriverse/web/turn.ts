/**
 * Turning the world: the same spot in the next universe that has this place.
 *
 * Here is what does not need the picture: which universes are relatives of this one and in what order, what one of them has otherwise and how that is said, how much of
 * each is standing while the world turns, and whose word counts. walk.ts paints it and stands in it.
 */
import type { Vec3 } from '../splat/cloud.js';
import { lightOf, sunOf } from '../splat/paint.js';
import { nightEyes } from '../splat/renderer.js';
import type { Camera, Light } from '../splat/renderer.js';
import type { Pluriverse } from '../src/engine.js';
import { EVEN, canon } from '../src/lens.js';
import { compile } from '../src/place.js';
import { readings, worldOf } from '../src/settle.js';
import type { Being, Id, Lens, Place, Pubkey, RGB, Site, UniverseId, V3 } from '../src/types.js';
import { FORM } from '../src/vocab.js';
import type { App } from './app.js';
import { clamp, off, smooth } from './eye.js';
import { blend, colourWord, isSite, litBy, rgb, risen, sightOf, thinOf, unlike, washes } from './sight.js';
import type { Sight, Stood } from './sight.js';
import { plain } from './ui.js';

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
/** What a thing is to look at, and the words in a name that say as much already. Where a name says nothing of the kind, the eye is told what it has in front of it first. */
const LOOKS: Readonly<Record<string, readonly [one: string, more: string, told: RegExp]>> = {
  ship: ['a ship', 'ships', /ship|boat/i], boat: ['a boat', 'boats', /boat|skiff|punt/i], tree: ['a tree', 'trees', /tree|pine|willow|oak|elm|thorn/i], tower: ['a tower', 'towers', /tower|flue|light|chimney|keep/i], house: ['a house', 'houses', /house|hut|shed|loft|room|row|cottage|’s$|'s$/i], hall: ['a hall', 'halls', /hall|house/i], wall: ['a wall', 'walls', /./], crystal: ['a crystal', 'crystals', /crystal|tooth/i],
  fire: ['a fire', 'fires', /fire|flame|pit|brazier/i], mill: ['a mill', 'mills', /mill|pump/i], tent: ['a tent', 'tents', /tent|den|bed/i], dome: ['a glass dome', 'glass domes', /dome|glass/i], statue: ['a statue', 'statues', /statue/i], engine: ['a machine', 'machines', /winch|hoist|gear|line|engine|machine/i], stone: ['a standing stone', 'standing stones', /stone|post|pillar|plinth|pole|peg/i], stones: ['a ring of stones', 'rings of stones', /stones|place|mouth/i],
  rocks: ['a heap of rocks', 'heaps of rocks', /rock|stone|reef|cairn|crag|cliff|heap/i],
  gate: ['a gate', 'gates', /gate|door|way|stile|lock|sluice|wall/i], bell: ['a bell', 'bells', /bell/i], lamp: ['a lamp', 'lamps', /lamp|light/i], thorn: ['a thorn', 'thorns', /thorn/i], bridge: ['a bridge', 'bridges', /bridge/i], lantern: ['a lantern', 'lanterns', /lantern|lamp/i], rift: ['a way into another world', 'ways into other worlds', /door|way|passage|rift/i], sign: ['a sign', 'signs', /./], table: ['a table', 'tables', /./], waystone: ['a waystone', 'waystones', /./], person: ['somebody', 'people', /./],
};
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
/** Where something is in the picture, -1 the left edge and 1 the right. */
const sideways = (across: number): string => (across < -0.33 ? 'on your left' : across > 0.33 ? 'on your right' : 'in front of you');
const an = (w: string): string => (/^[aeio]/i.test(w) ? `an ${w}` : `a ${w}`);
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export type { Stood } from './sight.js';
/** A universe as it stands round one spot: what is in it now, and the light that is over it. `knows` tells whether anything at all is said of a thing there. */
export interface Side { readonly place: Place; readonly stood: readonly Stood[]; readonly light?: Light; /** Thousandths of a day, now. Absent: as the place begins. */ readonly hour?: number; readonly knows?: (id: Id) => boolean }
/** The eye that looks: what `sightOf` needs of it. */
export interface View { readonly cam: Camera; readonly aspect: number }
/** One thing that is otherwise there. `says` goes on from "In ..." or from "Here", and names no direction. */
export interface Otherwise {
  readonly id: Id; readonly says: string; /** The same, for one who has it in the picture. */ readonly shown: string;
  /** Metres from where one stands, and which way: x to the east, z to the south. */ readonly far: number; readonly to: readonly [number, number];
  /** What to call it in one breath with whatever else is gone from the same side of the picture. */ readonly lost?: { readonly what: string; readonly where: string };
  /** Which way to turn to see it, where that is not in front. */ readonly side: string | null;
  /** How much of the picture changes by it, 0..1: what it takes of the frame here or there, by how unlike the two are. 0 where it cannot be seen. */ readonly drawn: number;
  /** How large it would be to somebody who turned to it. */ readonly worth: number; /** Everything about it is as it was, and only how many vouch for it is not. */ readonly soft: boolean; /** It is a person. */ readonly alive?: true;
}
/** What is not the same: sky, ground, water or weather, with how much of the picture that is, and whatever stands there. */
export interface Apart { readonly things: readonly Otherwise[]; readonly wash: { readonly says: string; readonly drawn: number } | null }
/** Less of a picture than this, and nobody has noticed. */
const LEAST = 0.0016;
/** Whether what changes by it is small in the picture and yet to be made out, by whoever is told where: beside what the sky does, where that changes as well. Of a person so far off there is nothing to be made out. */
const small = (x: Otherwise, sky = 0): boolean => !x.soft && !x.alive && x.side === null && x.drawn >= Math.max(LEAST * 0.4, sky / 250);

/** The colour a thing is painted in: its own, or that of what it is made of. */
const paintOf = (w: Site, p: Place): Vec3 => { const own = w.params['colour']; return rgb((Array.isArray(own) && own.length >= 3 && own.every((v) => typeof v === 'number') ? own : p.look.stuff[w.stuff] ?? [106, 116, 128]) as unknown as RGB); };
/** What gives its own light, and has its own colour whatever is over it. */
const GLOWS: ReadonlySet<string> = new Set(['fire', 'lamp', 'lantern', 'rift']);
/** The light over one side. */
const over = (s: Side): Light => s.light ?? nightEyes(lightOf(s.place, s.hour ?? s.place.dials.hour));
/** Whether two look the same, but for where they are and how many stand behind them. */
export function alike(a: Stood, b: Stood, from: Place, to: Place): boolean {
  const paint = ({ w }: Stood, p: Place): string => (isSite(w) ? JSON.stringify([w.form, w.stuff, p.look.stuff[w.stuff], w.size, w.m, w.name, w.params, w.side]) : JSON.stringify([w.form, w.name, w.look]));
  return a.state === b.state && a.held === b.held && (!isSite(a.w) || !isSite(b.w) || a.w.turn === b.w.turn) && paint(a, from) === paint(b, to);
}

/** How much of a thing there is to be seen: what is only guessed at is drawn thinly, and what is said never to have been is next to nothing. */
const faint = (w: Stood['w']): number => (!isSite(w) || w.m === 'Asserted' ? 1 : w.m === 'Hypothetical' ? 0.3 : 0.05);

/**
 * What is otherwise in another universe, what the eye notices first at the head: what changes most of the picture. `a` is where one is, `b` is the other, and `at` where one stands, mm.
 * Everything is told of `b`, and out of what the two really hold: that nobody has heard of a thing is said only where nothing at all is said of it.
 */
export function otherwise(a: Side, b: Side, at: readonly [number, number, number], view: View): Apart {
  const ids = new Map<Id, { a: Stood[]; b: Stood[] }>(), of = (id: Id): { a: Stood[]; b: Stood[] } => { let x = ids.get(id); if (!x) ids.set(id, x = { a: [], b: [] }); return x; };
  for (const s of a.stood) of(s.w.id).a.push(s); for (const s of b.stood) of(s.w.id).b.push(s);
  const inA = sightOf(a.place, a.stood, view.cam, view.aspect), inB = sightOf(b.place, b.stood, view.cam, view.aspect), yaw = Math.atan2(view.cam.at[0] - view.cam.eye[0], view.cam.eye[2] - view.cam.at[2]), half = Math.atan(Math.tan(view.cam.fov / 2) * view.aspect), lit0 = over(a), lit1 = over(b);
  interface Found extends Otherwise { /** What several of a kind have in common, when the same has become of all of them. */ readonly group: string; readonly many: ((n: string) => string) | null; readonly across: number }
  // What is told two ways of one thing here may have been told apart there, and stand in the same spots under a name each. The other of the two is no news then.
  const parted = new Set<Id>(), twins = new Set<Id>();
  for (const [id, x] of ids) {
    if (x.a.length === 0 || x.b.length === 0 || x.a.length === x.b.length) continue; const [more, fewer, over1] = x.a.length > x.b.length ? [x.a, x.b, b] : [x.b, x.a, a];
    const alone = more.filter((s) => !fewer.some((q) => Math.hypot(s.at[0] - q.at[0], s.at[2] - q.at[2]) <= 2500)), mates = alone.flatMap((s) => over1.stood.find((q) => q.w.id !== id && !twins.has(q.w.id) && thing(q.w) && isSite(q.w) && q.w.m === 'Asserted' && q.w.form === s.w.form && (ids.get(q.w.id)?.[over1 === a ? 'b' : 'a'].length ?? 0) === 0 && Math.hypot(s.at[0] - q.at[0], s.at[2] - q.at[2]) <= 2500) ?? []);
    if (alone.length > 0 && mates.length === alone.length) { parted.add(id); for (const s of mates) twins.add(s.w.id); }
  }
  const out: Found[] = [], main = (xs: readonly Stood[]): Stood | undefined => xs.find((s) => !isSite(s.w) || !s.w.side?.out) ?? xs[0];
  for (const [id, x] of ids) {
    const p = main(x.a), q = main(x.b), one = q ?? p; if (!one || twins.has(id) || (isSite(one.w) && one.w.params['mark-of'] !== undefined)) continue;
    const { w } = one, looks = LOOKS[w.form], full = midway(w.name), mute = awkward(full.replace(/,$/, '')), unreal = isSite(w) && w.m !== 'Asserted', name = mute ? looks?.[0] ?? 'something' : full, plural = !mute && several(name, thing(w)), are = plural ? 'are' : 'is', alive = !thing(w), hangs = !alive && /curtain|banner|flag|washing/i.test(w.name), none = /^an? /.test(name), bare = name.replace(/^(?:the|an?) /, '').replace(/,/g, '');
    const pa = inA.bodies.get(id), pb = inB.bodies.get(id), sa = pa?.share ?? 0, sb = pb?.share ?? 0, across = sb > 0 ? pb?.across ?? 0 : pa?.across ?? 0, where = sideways(across);
    let lost: Otherwise['lost'], from1 = one.at, says = '', shown = '', much = 0, size = 1, soft = false, group = '', all: Found['many'] = null;
    if (!q && p) {
      const unknown = b.knows ? !b.knows(id) : false; size = faint(w); /* What is not there any more is harder to notice than what is. */ much = sa * size * (alive ? 0.8 : 0.7);
      says = mute || none || (!alive && /^the /.test(name) && !(unknown && RAISED.has(w.form))) ? (mute || none ? `there ${plural ? 'are' : 'is'} no ${bare}` : `${name} ${are} gone`) : unknown && hangs ? `${name} ${are} gone` : unknown && !alive && RAISED.has(w.form) ? `${name} ${plural ? 'were' : 'was'} never built` : unknown ? `nobody has heard of ${name}` : alive ? `${name} is not to be seen` : `${name} ${are} not to be found`;
      if (!mute && looks && !looks[2].test(w.name)) shown = `the ${looks[0].replace(/^an? /, '')} ${where} is gone`;
      if (unreal) { says = `nobody speaks of ${mute ? `the ${bare}` : name}`; shown = ''; }
      // It has no name that can be said here, and no word for what it is.
      if (mute && !looks) { says = unreal ? '' : 'something is gone'; shown = ''; much *= 0.3; }
      if (sa > 0 && !unreal && !alive && !plural && (!mute || looks)) lost = { what: !mute && looks && !looks[2].test(w.name) ? `the ${looks[0].replace(/^an? /, '')}` : none || mute ? `the ${bare}` : name, where };
      if (looks && !unreal) { group = `gone ${w.form}`; all = (n) => `${n} ${looks[1]} are gone`; }
    } else if (q && !p) {
      size = faint(w); much = sb * size * (alive ? 1.6 : 1); const does = (v: string): string => (plural ? v : `${v}s`), verb = w.form === 'fire' ? 'burn' : hangs ? 'hang' : 'stand';
      says = mute || none ? `there is ${name}` : `${name} ${does(verb)}`; shown = !mute && looks && !looks[2].test(w.name) ? `${looks[0]} ${verb}s ${where}: ${name.replace(/,$/, '')}` : `${name} ${plural ? verb : `${verb}s`} ${where}`;
      // What is only guessed at, or said never to have been, does not stand there like the rest.
      if (unreal) { says = `${name} ${are} ${isSite(w) && w.m === 'Hypothetical' ? 'only a guess' : 'only spoken of'}`; shown = ''; }
      if (mute && !looks) { says = unreal ? '' : 'something new is there'; shown = ''; much *= 0.3; }
      if (looks && !unreal) { group = `come ${w.form}`; all = (n) => `${n} ${looks[1]} ${verb} ${where}`; }
    } else if (p && q) {
      const v = p.w, reads = isSite(w) ? w.params['bears'] : undefined, state = q.state.replace(/[-_]/g, ' '), was = p.state.replace(/[-_]/g, ' '), most = Math.max(sa, sb), sharper = w.focus - v.focus, moved = Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]), airA = thinOf(p), airB = thinOf(q), deck = FORM.get(w.form)?.foot === 'deck', called = midway(v.name);
      const paints = isSite(w) && isSite(v) ? [paintOf(v, a.place), paintOf(w, b.place)] as const : null;
      // Told two ways, a thing may stand twice in one spot or in two of them.
      const more = x.b.length > 1 ? x.b : x.a, apart = more.some((s) => Math.hypot(s.at[0] - (more[0]?.at[0] ?? 0), s.at[2] - (more[0]?.at[2] ?? 0)) > 2500);
      // It has another colour where the thing itself has one, and not only the light. What the colour is called is what the eye makes of it in that light.
      const colours = !paints || unlike(...paints) <= 0.16 ? null : GLOWS.has(w.form) ? paints : [litBy(paints[0], lit0), litBy(paints[1], lit1)] as const, tint = colours ? unlike(...colours) : 0, hue = colours ? colourWord(colours[1]) : '';
      if (isSite(w) && isSite(v) && w.m !== v.m && (w.m !== 'Asserted' || v.m !== 'Asserted')) { says = w.m === 'Counterfactual' ? `${name} ${are} said never to have been` : w.m === 'Hypothetical' ? `${name} ${are} only a guess` : v.m === 'Hypothetical' ? `${name} ${are} more than a guess` : `${name} ${are} really there`; much = most * 0.7; }
      else if (parted.has(id)) { const n = NUMBERS[more.length] ?? 'several', them = looks && !plural ? `the ${n} ${looks[1]}` : `the ${n} that were ${name}`; says = x.b.length > 1 ? `${them} go by one name` : `${them} have a name each`; much = most * 0.3; size = 0.8; }
      // Where it is told two ways of one spot, what it is and what colour it has are seen before that.
      else if (x.a.length !== x.b.length && (apart || ((w.form === v.form || !LOOKS[w.form]) && tint <= 0.16))) {
        const n = NUMBERS[more.length] ?? 'several', fewer = more === x.b ? x.a : x.b, seen = more === x.b ? inB : inA;
        // Only the one that stands in one of them and not in the other changes anything in the picture.
        const lone = more.filter((s) => !fewer.some((q) => Math.hypot(s.at[0] - q.at[0], s.at[2] - q.at[2]) <= 2500)).sort((s, q) => (seen.each.get(q) ?? 0) - (seen.each.get(s) ?? 0)); from1 = lone[0]?.at ?? one.at;
        much = (apart ? lone.reduce((k, s) => k + (seen.each.get(s) ?? 0), 0) : most) * (more === x.b ? 0.9 : 0.7);
        says = apart && looks && !plural ? (x.b.length > 1 ? `there are ${n} ${looks[1]}, and not one` : `there is one ${looks[0].replace(/^an? /, '')}, and not ${n}`) : `${name} ${plural ? 'stand' : 'stands'} ${x.b.length > 1 ? `${n} ways at once` : 'one way only'}`;
      }
      else if (w.form !== v.form && LOOKS[w.form]) { const to = LOOKS[w.form] as (typeof LOOKS)[string], from = LOOKS[v.form]; const known = awkward(called.replace(/,$/, '')) ? name : called; says = `${known.replace(/,$/, '')} ${several(known, thing(v)) ? 'are' : 'is'} ${to[0]}`; much = most; if (from) { group = `${v.form} is ${w.form}`; all = (n) => `${n} ${from[1]} are ${to[1]}`; } }
      else if ((airA > 0) !== (airB > 0)) { const swore = p.mine === true && q.mine !== true, word = airB > 0 ? (deck ? `will not hold ${plural ? 'anybody' : 'you'}` : `${are} hardly there`) : deck ? (plural ? 'hold' : 'holds') : `${plural ? 'stand' : 'stands'} solid`; says = airB > 0 && swore ? `you have not sworn yet, and ${name.replace(/,$/, '')} ${deck ? 'will not hold' : `${are} hardly there`}` : `${name} ${word}`; much = most * 0.8; size = 1.4; }
      else if (w.form === 'waystone' && (q.state === 'held') !== (p.state === 'held')) { says = `${name} ${plural ? 'hold' : 'holds'} ${q.state === 'held' ? 'a moment' : 'no moment'}`; much = most * 0.4; }
      else if (p.state !== q.state && (isSite(w) || state === 'asleep' || was === 'asleep') && (PLAIN.test(state) || (state === '' && PLAIN.test(was)))) { says = state !== '' ? `${name} ${are} ${state}` : `${name} ${are} not ${was}`; much = most * 0.8; if (looks && !mute && !plural && state !== '' && !looks[2].test(w.name)) shown = `the ${looks[0].replace(/^an? /, '')} ${where} is ${state}: ${name.replace(/,$/, '')}`; if (looks && state !== '') { group = `${w.form} ${state}`; all = (n) => `${n} ${looks[1]} are ${state}`; } }
      else if (isSite(w) && !p.held && !q.held && moved > 2500) { says = `${name} ${plural ? 'stand' : 'stands'} elsewhere`; shown = sb > LEAST ? `${name} ${plural ? 'stand' : 'stands'} ${where}` : `${name} ${are} not where ${plural ? 'they were' : 'it was'}`; much = Math.max(sa, sb); }
      else if (colours && tint > 0.16) { const same = colourWord(colours[0]) === hue, up = colours[1].reduce((k, c) => k + c, 0) > colours[0].reduce((k, c) => k + c, 0), word = same ? (up ? 'paler' : 'darker') : hue; const burns = w.form === 'fire' ? (plural ? 'burn' : 'burns') : are; says = `${name} ${burns} ${word}`; much = most * tint; size = tint; if (looks) { group = `${w.form} ${word}`; all = (n) => `${n} ${looks[1]} ${w.form === 'fire' ? 'burn' : 'are'} ${word}`; } }
      else if (called !== name && !mute && !awkward(called.replace(/,$/, ''))) { says = `${called} ${several(called, thing(v)) ? 'are' : 'is'} called ${name}`; much = most * 0.12; size = 0.3; soft = true; }
      else if (typeof reads === 'string' && isSite(v) && v.params['bears'] !== reads && reads.length <= 48) { says = `${name} ${plural ? 'read' : 'reads'} “${reads}”`; much = most * 0.3; size = 0.6; }
      // It looks the same, and one has given one's name to it on the one side only.
      else if ((p.mine === true) !== (q.mine === true)) { says = p.mine === true ? `you have not sworn to ${name}` : `you have sworn to ${name}`; much = most * 0.3; size = 0.8; }
      else if (Math.abs(sharper) >= 100 && alike(p, q, a.place, b.place)) { says = `${name} ${are} ${sharper > 0 ? 'easier' : 'harder'} to make out`; much = (most * Math.abs(sharper)) / 1600; size = Math.abs(sharper) / 2500; soft = true; }
      else if (!alike(p, q, a.place, b.place)) { const taller = isSite(w) && isSite(v) ? w.size[1] / Math.max(1, v.size[1]) : 1; says = taller > 1.2 ? `${name} ${are} taller` : taller < 0.83 ? `${name} ${are} lower` : `${name} ${are} not the same`; much = most * (Math.abs(taller - 1) > 0.17 ? 0.6 : 0.15); size = 0.3; }
    }
    if (says === '') continue;
    const [px, , pz] = from1, far = m(Math.hypot(px - at[0], pz - at[2])), big = isSite(w) ? m(Math.max(...w.size)) : 2.5, near = Math.max(0, far - (isSite(w) ? m(Math.max(w.size[0], w.size[2])) / 2 : 0)), round = off(Math.atan2(px - at[0], at[2] - pz), yaw), aside = Math.abs(round), front = aside < half + Math.atan2(big / 3, Math.max(1, far));
    says = says.replace(/,$/, ''); out.push({ id, says, shown: (shown || says).replace(/, (on your|in front)/, ' $1'), far: near, to: [px - at[0], pz - at[2]], side: front ? null : aside > 2.4 ? 'behind you' : round > 0 ? 'to your right' : 'to your left', drawn: much, worth: ((size * (alive ? 0.7 : 1) * (1 + Math.min(9, big))) / (near + 6)) * (mute ? 0.3 : 1), soft, ...(alive ? { alive } : {}), ...(lost ? { lost } : {}), group, many: all, across });
  }
  // Where the same has become of several of a kind, that is what the eye sees: not one of them, but all. Scattered about they are more than any one of them, and less than one thing as large as all of them would be.
  const kinds = new Map<string, Found[]>(); for (const x of out) if (x.group !== '' && x.drawn > LEAST / 3) kinds.set(x.group, [...(kinds.get(x.group) ?? []), x]);
  const things: Otherwise[] = out.map(({ group, many, across: _, ...x }) => { const ks = (kinds.get(group) ?? []).slice().sort((p, q) => q.drawn - p.drawn || (p.id < q.id ? -1 : 1)), sum = ks.reduce((k, y) => k + y.drawn, 0), all = ks.reduce((k, y) => k + y.drawn ** 1.5, 0) ** (2 / 3); return ks.length > 1 && many && ks[0]?.id === x.id && x.drawn < sum * 0.7 ? { ...x, drawn: all, shown: many(NUMBERS[ks.length] ?? 'many') } : x; });
  // The land itself. A hill that is only in one of them is more to the eye than whatever stood on it.
  if (a.place.ground.base !== b.place.ground.base) for (const [part, there] of [[risen(inA, inB), false], [risen(inB, inA), true]] as const) {
    if (part.share < 0.004) continue; const turned = yaw + Math.atan(part.across * Math.tan(half)), to = [Math.sin(turned) * 40, -Math.cos(turned) * 40] as const, words = there ? `there is high ground ${sideways(part.across)}` : `the high ground ${sideways(part.across)} is gone`;
    things.push({ id: a.place.id, says: words, shown: words, far: 40, to, side: null, drawn: part.share * 0.9, worth: 0.2, soft: false, ...(there ? {} : { lost: { what: 'the high ground', where: sideways(part.across) } }) });
  }
  return { things: things.sort((p, q) => q.drawn - p.drawn || q.worth - p.worth || (p.id < q.id ? -1 : 1)), wash: washApart(a, b, inA, inB, lit0, lit1) };
}
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const wayOf = ([x, z]: readonly [number, number]): string => WAYS[Math.round((Math.atan2(x, -z) / (Math.PI * 2)) * 8 + 8) % 8] ?? 'north';
/** Each weather as it goes on from "In ..." or "Here", over a sky of a colour that is to be told, or not. */
const WEATHER: Readonly<Record<string, (sky: string) => string>> = { clear: (c) => (c ? `the sky is clear and ${c}` : 'the sky is clear'), mist: (c) => (c ? `mist hangs under ${an(c)} sky` : 'it is misty'), rain: (c) => (c ? `it is raining from ${an(c)} sky` : 'it is raining'), ash: (c) => (c ? `ash falls from ${an(c)} sky` : 'ash is falling'), snow: (c) => (c ? `it is snowing from ${an(c)} sky` : 'it is snowing'), embers: (c) => (c ? `embers drift under ${an(c)} sky` : 'embers are falling') };
/** How much of the picture each weather fills with itself. */
const FALLS: Readonly<Record<string, number>> = { snow: 0.35, rain: 0.3, mist: 0.25, embers: 0.2, ash: 0.2 };
/** What time of the day an hour looks like, thousandths of a day. */
const phase = (hour: number): 'night' | 'dawn' | 'day' | 'dusk' => { const up = sunOf(hour)[1]; return up < -0.1 ? 'night' : up > 0.3 ? 'day' : hour < 500 ? 'dawn' : 'dusk'; };
/** What is over a place and under it in `b` and not in `a`, as the eye takes it: the weather, the sky, the ground, the water, whichever of them changes most of the picture. Null where all of it is the same. */
function washApart(a: Side, b: Side, inA: Sight, inB: Sight, lit0: Light, lit1: Light): Apart['wash'] {
  const hour = (s: Side): number => s.hour ?? s.place.dials.hour, p = washes(a.place, lit0), q = washes(b.place, lit1), [low0, low1] = [blend(p.low, p.high, 0.18), blend(q.low, q.high, 0.18)], paler = (x: Vec3, y: Vec3): string => (y[0] + y[1] + y[2] > x[0] + x[1] + x[2] ? 'paler' : 'darker');
  const all: { readonly says: string; readonly drawn: number }[] = [], sky = Math.max(inA.sky, inB.sky), was = colourWord(low0), is = colourWord(low1), apart = Math.max(unlike(low0, low1), 0.6 * unlike(p.high, q.high)), wetter = a.place.dials.weather !== b.place.dials.weather, falls = wetter ? Math.max(FALLS[a.place.dials.weather] ?? 0, FALLS[b.place.dials.weather] ?? 0) * 0.5 : 0;
  const told = apart > 0.1 && was !== is ? is : '', snow = (x: Side): boolean => x.place.look.ground === 'snow', h1 = phase(hour(b)), h0 = phase(hour(a)), dark = h1 === 'night' && h0 !== 'night';
  if (wetter) all.push({ says: b.place.dials.weather === 'snow' && snow(b) && !snow(a) ? 'there is snow on the ground, and more of it falling' : dark && b.place.dials.weather === 'clear' ? 'it is a clear night' : snow(a) && !snow(b) ? (b.place.dials.weather === 'clear' ? 'the snow is gone' : `the snow is gone, and ${WEATHER[b.place.dials.weather]?.('') ?? 'the weather is not the same'}`) : WEATHER[b.place.dials.weather]?.(told) ?? 'the weather is not the same', drawn: falls + sky * apart });
  else if (dark) all.push({ says: 'it is night', drawn: sky * apart });
  else if (apart > 0.06) all.push({ says: told === '' && h1 !== h0 ? `it is ${h1}` : `the sky is ${told || paler(low0, low1)}`, drawn: sky * apart });
  // Where one of them has no sea at all, the two shores tell of it themselves.
  const rise = b.place.ground.sea - a.place.ground.sea; if (Math.abs(rise) >= 300 && Math.abs(rise) < 50_000) all.push({ says: `the sea stands ${rise > 0 ? 'higher' : 'lower'}`, drawn: Math.max(0.03, Math.abs(inB.water - inA.water)) });
  const lies = Math.min(inA.ground, inB.ground) * unlike(p.ground, q.ground); if (a.place.look.ground !== b.place.look.ground) all.push({ says: snow(a) ? 'the snow is gone' : snow(b) ? 'there is snow on the ground' : `the ground is ${b.place.look.ground}`, drawn: Math.max(0.04, lies * 0.4) }); else if (lies > 0.03) { const c = colourWord(q.ground); all.push({ says: `the ground is ${c === colourWord(p.ground) ? paler(p.ground, q.ground) : c}`, drawn: lies * 0.4 }); }
  const swells = Math.min(inA.water, inB.water) * unlike(p.water, q.water); if (swells > 0.02) { const c = colourWord(q.water); all.push({ says: `the water is ${c === colourWord(p.water) ? paler(p.water, q.water) : c}`, drawn: swells }); }
  if (a.place.dials.tide !== b.place.dials.tide) all.push({ says: 'the tide is not the same', drawn: 0 });
  // The light of a place is part of all that is in it, so whatever else is not the same in it is worth a word where there is nothing better.
  const { stuff: _, ground: _on, ...look0 } = a.place.look, { stuff: __, ground: _in, ...look1 } = b.place.look; if (JSON.stringify(look0) !== JSON.stringify(look1)) all.push({ says: 'the light is not the same', drawn: 0.001 });
  return all.sort((x, y) => y.drawn - x.drawn)[0] ?? null;
}
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** How far off, in words. */
const metres = (far: number): string => (Math.round(far) <= 1 ? 'a metre' : `${Math.round(far)} metres`);
/**
 * The one line about it: what the eye has just noticed. `where` is "Here", or "In" and the name of the universe while one is not there yet. The sky and the thing that changes most of the picture
 * are told together; where the picture is the same, that is said, and where to look instead.
 */
export function inOneLine(apart: Apart, sight: number, where: string, other: string): string {
  // Nobody says "there" twice running.
  const said = lineOf(apart, sight, other); return where !== 'There' ? `${where} ${said}` : /^there (?:is|are) /.test(said) ? cap(said) : `There, ${said}`;
}
/** The same without the word it begins with. */
function lineOf({ things, wash }: Apart, sight: number, other: string): string {
  const sky = wash && wash.drawn >= 0.008 ? wash : null, rest = things.filter((x) => !x.soft).slice().sort((p, q) => q.worth - p.worth || (p.id < q.id ? -1 : 1)), far = rest[0], near = things.find((x) => small(x, sky?.drawn)) ?? rest.find((x) => x.far <= sight && x.side !== null) ?? rest.find((x) => x.far <= sight);
  // What takes a hundredth of what the sky does is not what anybody sees first.
  const seen = things.filter((x) => x.drawn >= Math.max(LEAST, sky ? sky.drawn / 90 : 0)), one = seen.find((x) => !x.soft) ?? (near ? undefined : seen[0]);
  // What has gone from one side of the picture together is missed together.
  const too = one?.lost && one.shown.endsWith(' is gone') ? seen.find((x) => x !== one && x.lost?.where === one.lost?.where && x.lost?.what !== one.lost?.what && x.drawn > one.drawn * 0.5) : undefined;
  if (one?.lost && too?.lost) return `${sky ? `${sky.says}${sky.says.includes(',') ? '; ' : ', and '}` : ''}${one.lost.what} and ${too.lost.what.replace(/,$/, '')} ${one.lost.where} are gone.`;
  if (one) return `${sky ? `${sky.says}${sky.says.includes(',') ? '; ' : ', and '}` : ''}${one.shown}.`;
  // Of what nobody there has heard of there is nothing to turn to.
  if (sky && near?.says.startsWith('nobody has heard of')) return `${sky.says}${sky.says.includes(',') ? '; ' : ', and '}${near.says}.`;
  if (sky && near && small(near, sky.drawn)) return `${sky.says}. ${cap(metres(near.far))} off, ${near.shown}.`;
  if (sky && near) return `${sky.says}. ${cap(near.side ?? 'ahead')}, ${metres(near.far)} off, ${near.says}.`;
  if (sky) return `${sky.says}. ${far ? `The rest is out of sight: ${Math.round(far.far / 5) * 5} metres to the ${wayOf(far.to)}, ${far.says}.` : `Everything that stands in this place is as it is in ${other}.`}`;
  const faint = wash ? `${wash.says}, and nothing else` : 'nothing';
  if (near && small(near)) return `${wash ? `${wash.says}, and ` : ''}hardly anything in front of you is different. ${cap(metres(near.far))} off, ${near.shown}.`;
  if (near) return `${faint} in front of you is different. ${near.side === null ? `Ahead, ${metres(near.far)} off and out of sight` : `Look ${near.side}, ${metres(near.far)} off`}: ${near.says}.`;
  if (far) return `${faint} is different as far as you can see. ${Math.round(far.far / 5) * 5} metres to the ${wayOf(far.to)}, ${far.says}.`;
  return wash ? `${wash.says}. Everything that stands in this place is as it is in ${other}.` : `this place is just as it is in ${other}.`;
}
/** Where to turn to see what a line points to: the bearing of the largest thing that is otherwise and not in the picture, while nothing in the picture is. Null where one looks at it already. */
export function lookFor({ things }: Apart, sight: number): Otherwise | null {
  if (things.some((x) => small(x) || (x.drawn >= LEAST && !x.soft))) return null;
  return things.filter((x) => !x.soft && x.side !== null && x.far <= sight).sort((p, q) => q.worth - p.worth || (p.id < q.id ? -1 : 1))[0] ?? null;
}
/** What the engine writes of a universe nobody gave a reason for. */
const BY_ITSELF = /^(?:What walking in .* has come to\.|Begun by touching |A moment held at |What still stood of )/;
/** The sentence that whoever began a universe gave for why there is one. Empty where nobody did. */
export const reasonOf = (why: string): string => (BY_ITSELF.test(why) ? '' : why.trim());

// ── two lights ──────────────────────────────────────────────────────────────────────────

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
  /** Whether something lies over the line at the top, so that nobody can be reading it. */
  readonly covered: boolean;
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
  /** The line about where one has come to has been read, and nothing is left of it: whatever waited for that can be told. Called every frame that it is so. */
  read(): void;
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
  /** Whether the line is about where one has just come to, so that there is more to be read of it. */
  readonly landed: boolean;
  /** Tells the same of a universe one has come into on foot, where one stood already: `says` is what is otherwise in it. */
  arrived(from: UniverseId, says: string): void;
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
const HALF = 7000, TOLD = 12_000;
/** How far one may go before what was told of the picture is no longer true of it, mm. */
const PACE = 3000;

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
  /** To know the family every universe is read, and the first time that takes a while. Between frames they are read one by one. Returns whether one was, and more may be left. */
  let unread: UniverseId[] | null = null;
  const ahead = (): boolean => {
    const s = g.here(); if (!s || known?.at === `${s.u}|${s.place.id}`) { unread = null; return false; }
    unread ??= [...plv.store.charters.keys()];
    for (let u = unread.pop(); u !== undefined; u = unread.pop()) { const t = performance.now(); plv.view(u); if (performance.now() - t > 5) return true; }
    unread = null; return false;
  };
  /** Where one came from by turning, and which way leads back to it: always to where one was, though what one did there may since have made a universe of its own out of it. */
  let came: { readonly from: UniverseId; readonly at: string; readonly dir: 1 | -1 } | null = null;
  const beside = (dir: 1 | -1): Relative | null => {
    const s = g.here(), all = kin().here, i = all.findIndex((x) => x.u === s?.u); if (!s || all.length < 2 || i < 0) return null;
    return (came && came.dir === dir && came.at === `${s.u}|${s.place.id}` ? all.find((x) => x.u === came?.from) : undefined) ?? all[(i + dir + all.length) % all.length] ?? null;
  };

  // ── how far it has turned ──
  /** `k` is how far it is meant to be; `shown` how far it is. What is only here begins to lift off at once, and the rest waits until all of the other is painted. */
  let way: { readonly to: Relative; readonly dir: 1 | -1; readonly from: string; k: number; readonly why: string; readonly says: (where: string) => string } | null = null, shown = 0, crossing = false, told: { texts: readonly { readonly text: string; readonly until: number }[]; readonly at: V3 } | null = null, spare = 0;
  /** The turn is still to be offered in words, once what is being told has been read. */
  let offers = false;
  /** What a universe is there for, in its own words, for whoever comes into it for the first time. */
  const reason = (u: UniverseId): string => (app.first(`why:${u}`, true) ? reasonOf(plv.card(u).why) : '');
  /** One has come into another universe: why there is one, the first time, and then what the eye has in front of it. */
  function tell(u: UniverseId, says: string): void {
    const s = g.here(); if (!s) return; const why = reason(u), now = performance.now(), read = why === '' ? 0 : 2600 + why.length * 52; app.first(`why:${u}`);
    told = { texts: [...(why === '' ? [] : [{ text: why, until: now + read }]), { text: says, until: now + read + (why === '' ? TOLD : TOLD * 0.75) }], at: s.at };
  }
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
    try { way = { to, dir, from: plv.card(s.u).name, k: 0, why: reason(to.u), says: g.bring(to) }; } catch (e) { way = null; ui.wrong(e); return false; }
    goes = null; rests = 0; shown = 0; spare = 0; told = null; return true;
  }
  const go = (to: 0 | 1): void => { if (!way) return; rests = 0; goes = { from: way.k, to, at: performance.now(), ms: ui.reducedMotion ? 260 : 220 + 900 * Math.abs(to - way.k) }; };
  /** Let go: it goes on or back the way it was going; from a hand that has come to rest halfway it stays, for a while, with both standing there. */
  const release = (speed: number): void => { if (!way) return; const { k } = way; if (Math.abs(speed) > 0.35) go(speed > 0 ? 1 : 0); else if (Math.abs(k - 0.5) < 0.09) { way.k = 0.5; rests = performance.now() + HALF; } else go(k > 0.5 ? 1 : 0); };
  /** Asked again while it turns, it goes on the way it was going, and asked for the other way it goes back. True when that is what was meant. */
  const again = (dir: 1 | -1): boolean => { if (!way || (!goes && rests === 0) || (way.dir !== dir && goes?.to === 0 && way.k < 0.1)) return false; go(way.dir === dir ? 1 : 0); return true; };
  const step = (dir: 1 | -1): void => { if (!again(dir) && begin(dir)) go(1); };
  function end(): void { strip.classList.remove('turned'); way = null; spare = 0; goes = null; rests = 0; shown = 0; hand = null; held = null; told = null; g.drop(); }
  async function cross(): Promise<void> {
    const w = way; if (!w || crossing) return; crossing = true;
    try {
      sound.play('cross');
      const from = await g.cross(w.to), s = g.here();
      if (from !== null && s) { way = null; goes = null; shown = 0; spare = 0; came = { from, at: `${s.u}|${s.place.id}`, dir: w.dir === 1 ? -1 : 1 }; tell(s.u, w.says('Here')); app.first('turn'); offers = false; } else if (way === w) go(0);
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
    if (told && g.covered) told.texts = told.texts.map((x) => (x.until >= now - dt * 1000 ? { text: x.text, until: x.until + dt * 1000 } : x));
    if (told) { const s = g.here(); if (now > (told.texts[told.texts.length - 1]?.until ?? 0) || !s || Math.hypot(s.at[0] - told.at[0], s.at[2] - told.at[2]) > PACE) told = null; }
    if (!told && !w && !crossing) g.read();
    strip.classList.toggle('turned', told !== null);
    const reading = !w && !crossing && ahead();
    if (offers && !reading && !told && !w && !g.full && !g.covered && g.held() === null) {
      offers = false; const hand = matchMedia('(hover:hover) and (pointer:fine)').matches;
      if (kin().here.length > 1 && app.first('turn')) ui.tell(`${hand ? 'Press R, or the arrows at the top' : 'Swipe the name at the top'}, and the place you stand in turns into what it is in another universe.`, { act: { label: 'Turn it', run: () => { step(1); } } });
    }
    if (ears) { const s = g.here(); if (!s || ears.at !== `${s.u}|${s.place.id}`) listen(false); }
    if (!reading) draw();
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
      const wide = name.offsetWidth, next = other.offsetWidth, gap = 14, come = clamp(k * 2, 0, 1), go1 = clamp(k * 2 - 1, 0, 1), both = Math.round((wide + gap) * (1 - go1) + (next + gap) * come - gap); band.style.width = `${both}px`;
      // Where there is no room for the two, it is the one that comes that can be read.
      const x = w.dir > 0 ? -(wide + gap) * go1 - clamp(both - band.clientWidth, 0, (wide + gap) * (1 - go1)) : -(next + gap) * (1 - come);
      name.style.transform = `translateX(${Math.round(w.dir > 0 ? x : x + next + gap)}px)`; other.style.transform = `translateX(${Math.round(w.dir > 0 ? x + wide + gap : x)}px)`; band.style.setProperty('--a', (w.dir > 0 ? x < -1 && go1 < 1 : come < 0.99) ? '12px' : '0px'); band.style.setProperty('--b', (w.dir > 0 ? come < 0.99 : go1 > 0.01 && go1 < 1) || band.scrollWidth > band.clientWidth + 1 ? '12px' : '0px'); name.style.opacity = (1 - 0.6 * k).toFixed(2); other.style.opacity = (0.4 + 0.6 * k).toFixed(2);
    } else { band.style.width = ''; name.style.transform = ''; name.style.opacity = ''; }
    band.classList.toggle('going', w !== null); strip.classList.toggle('turning', w !== null);
  }

  // ── whose word counts ──
  /** What one hears of a place: how many of its voices are counted, the ones that have said most of it first, and the place as it is by their word alone. */
  let ears: { readonly voices: readonly Pubkey[]; readonly places: Map<number, Place>; hash: string; n: number; readonly at: string } | null = null;
  const dial = h('button', { type: 'button', class: 'ear', 'aria-expanded': 'false', title: 'Whose word counts', 'aria-label': 'Whose word counts', onclick: () => { listen(ears === null); } }, svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', fill: 'currentColor' }, svg('circle', { cx: 5.2, cy: 12, r: 3.4, opacity: 0.28 }), svg('circle', { cx: 12, cy: 12, r: 2.8, opacity: 0.55 }), svg('circle', { cx: 18.4, cy: 12, r: 2.2 }))); strip.append(dial);
  const who = h('p', { class: 'now-text' }), gains = h('p', { class: 'ear-says' }), range = h('input', { type: 'range', min: 0, step: 1, 'aria-label': 'How many voices are counted' }), stops = h('span', { class: 'ear-stops', 'aria-hidden': 'true' });
  const all = ui.button('Count everybody', () => { if (!ears) return; range.value = String(ears.voices.length); heard(); count(); }, { kind: 'quiet' }), panel = h('div', { class: 'ears', role: 'group', 'aria-label': 'Whose word counts' }, who, h('div', { class: 'ear-dial' }, stops, range), gains, h('div', { class: 'row' }, ui.button('Done', () => { listen(false); }, { kind: 'quiet' }), all));
  const called = (p: Pubkey): string => { const w = plv.who(p); return w.kind === 'you' ? 'you' : w.kind === 'says so' && !w.name.includes(w.mark) ? `${w.name} (${w.mark})` : w.name; };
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
    const lead = `${up ? 'With' : 'Without'} ${most?.w.name === by ? 'their own word' : by}`; gains.textContent = plain(most ? `${lead}, ${midway(most.w.name)} ${several(midway(most.w.name), thing(most.w)) ? (up ? 'come' : 'grow') : up ? 'comes' : 'grows'} ${up ? 'clearer' : 'fainter'}${many > 1 ? `, and ${many === 2 ? 'one other thing' : `${many - 1} other things`}` : ''}.` : `${lead}, nothing within sight changes.`);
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
    get line() { const w = way, now = performance.now(); return w ? (rests > 0 ? `${w.says(`In ${w.to.name}`)} Both stand here now, each by half.` : w.why || w.says(`In ${w.to.name}`)) : told?.texts.find((x) => now <= x.until)?.text ?? null; },
    get landed() { return way === null && told !== null; },
    arrived(from, says) { const s = g.here(); if (!s || from === s.u) return; end(); came = { from, at: `${s.u}|${s.place.id}`, dir: -1 }; tell(s.u, says); offers = true; },
    frame, key, end, kin,
  };
}
/** How far off one can tell what a thing is, metres: not as far as one can see. */
export const sightIn = (p: Place): number => Math.min(80, p.look.far * 0.6);
