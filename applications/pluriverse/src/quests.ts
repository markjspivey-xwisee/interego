/** What to do next, and why it is worth doing. Threads first, then the wants of people a finished thread involved, paradoxes here, what people want, then gaps. Gaps never lead while a person here wants something. */
import type { Cond, Effect, Id, Paradox, Place, Quest, V3, Val, World } from './types.js';
import { cos1024, sin1024 } from './fixed.js';
import { heightAt, outline, pointOf, toWorld } from './ground.js';
import { FORM, UNFORMED, isRef } from './vocab.js';
import { by, canonical } from './bytes.js';
import { MARKER, fill, idOf, isTriple, named, plain, progress, readConds, readEffects, readWant, satisfy } from './deeds.js';
import type { Bind, Scene } from './deeds.js';

export interface Step { readonly text: string; /** Null: read, and not waited for. */ readonly done: readonly Cond[] | null; /** When what was done no longer stands, and has to be done again. */ readonly undone: readonly Cond[] | null; /** What is said when it no longer stands: a race that was lost, and what was lost by it. */ readonly gone?: string; readonly at?: Val }
export interface Thread {
  readonly id: Id; readonly name: string; readonly first: boolean; readonly why: string;
  readonly steps: readonly Step[];
  readonly after: readonly Effect[];
  readonly lost: { readonly when: readonly Cond[]; readonly then: readonly Effect[]; readonly says: string } | null;
}
const read = new WeakMap<World, readonly Thread[]>();
const mapOf = (v: Val | undefined): Readonly<Record<string, Val>> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, Val>> : {});
/** The threads of a world, the one a newcomer begins with in front. */
export function threads(world: World): readonly Thread[] {
  const had = read.get(world);
  if (had) return had;
  const out = world.kind('thread').map((id): Thread => {
    const said = world.get(id, 'step'), list = Array.isArray(said) ? said as readonly Val[] : said === undefined ? [] : [said], lost = mapOf(world.get(id, 'lost')), when = readConds(lost['when']);
    return {
      id, name: world.text(id, 'name', id), first: world.get(id, 'first') === true, why: world.text(id, 'stakes', world.text(id, 'says', '')),
      steps: list.map((v): Step => {
        const m = mapOf(v), conds = (k: string): readonly Cond[] | null => { const c = m[k] === undefined ? null : readConds(m[k]); return c && c.length > 0 ? c : null; };
        return { text: typeof v === 'string' ? v : typeof m['text'] === 'string' ? m['text'] : '', done: conds('done'), undone: conds('undone'), ...(typeof m['gone'] === 'string' ? { gone: m['gone'] } : {}), ...(m['at'] === undefined ? {} : { at: m['at'] }) };
      }),
      after: readEffects(world.get(id, 'after')) ?? [],
      lost: when && when.length > 0 ? { when, then: readEffects(lost['then']) ?? [], says: typeof lost['says'] === 'string' ? lost['says'] : '' } : null,
    };
  }).filter((t) => t.steps.length > 0).sort((a, b) => Number(b.first) - Number(a.first) || by(a.id, b.id));
  read.set(world, out);
  return out;
}
const bindOf = (who: Id, place: Id): Bind => ({ '?me': { ref: who }, '?place': { ref: place } });
/** `<thread>/<n>`, counted from 1; `<thread>/done` and `<thread>/lost` close it. */
export const mark = (t: Thread, n: number | 'done' | 'lost'): string => `${t.id}/${n}`;
/** How far along a thread is, for the order they are told in: a newcomer's first, then any that is under way. */
const begun = (t: Thread, did: readonly string[]): number => (t.first ? 2 : t.steps.some((s, i) => s.done !== null && did.includes(mark(t, i + 1))) ? 1 : 0);
const over = (t: Thread, did: readonly string[]): boolean => did.includes(mark(t, 'done')) || did.includes(mark(t, 'lost'));
/** The threads that are still open to somebody, the one to go on with in front. */
export function going(world: World, did: readonly string[]): readonly Thread[] { return threads(world).filter((t) => !over(t, did)).sort((a, b) => begun(b, did) - begun(a, did) || by(a.id, b.id)); }
export const leading = (world: World, did: readonly string[]): Thread | undefined => going(world, did)[0];
/** Whom a step is for meeting, when all it waits for is that one stands by somebody. It is over when they have spoken, and not before. */
export function toMeet(s: Step, scene: Pick<Scene, 'values'>): Id | null {
  const c = s.done?.length === 1 ? s.done[0] : undefined;
  if (!c || isTriple(c) || !('near' in c)) return null;
  const [a, b] = c.near, them = a === '?me' ? b : b === '?me' ? a : null;
  return them !== null && !them.startsWith('?') && scene.values(them, 'kind').includes('person') ? them : null;
}
/** What a look at the threads comes to for one of them: marks to add, marks to take off again, and how it closes, if it does. */
export interface Turn { readonly thread: Thread; readonly marks: readonly string[]; readonly off: readonly string[]; readonly end: 'done' | 'lost' | null }
/**
 * Steps whose pattern holds now and that were not done before, and how each thread that closes by it closes. A thread can be lost only once it has been begun, and it
 * is open again wherever what lost it has not happened: in a morning that was held before. `owes`: whether somebody still has something to say to them, so that having
 * come near is not yet having met.
 */
export function advance(who: Id, scene: Scene, place: Id, owes: (them: Id) => boolean = () => false): readonly Turn[] {
  const did = scene.state.did[who] ?? [], bind = bindOf(who, place), met = (s: Step): boolean => { const them = toMeet(s, scene); return them === null || did.includes(`heard:${them}`) || !owes(them); }, holds = (c: readonly Cond[] | null | undefined): boolean => c != null && 'bind' in satisfy(c, bind, scene), out: Turn[] = [];
  for (const t of threads(scene.world)) {
    const lost = did.includes(mark(t, 'lost')), had = (i: number): boolean => did.includes(mark(t, i + 1));
    if (did.includes(mark(t, 'done')) || (lost && (!t.lost || holds(t.lost.when)))) continue;
    const gone = t.steps.map((s, i) => had(i) && holds(s.undone)), off = [...(lost ? [mark(t, 'lost')] : []), ...t.steps.flatMap((_, i) => (gone[i] ? [mark(t, i + 1)] : []))];
    const marks = t.steps.flatMap((s, i) => (!had(i) && holds(s.done) && !holds(s.undone) && met(s) ? [mark(t, i + 1)] : []));
    const waits = t.steps.filter((s, i) => s.done && (!had(i) || gone[i])).length - marks.length, begun = t.steps.some((_, i) => had(i));
    const end = waits === 0 && t.steps.some((s) => s.done) ? 'done' : begun && holds(t.lost?.when) ? 'lost' : null;
    if (marks.length > 0 || off.length > 0 || end) out.push({ thread: t, marks: end ? [...marks, mark(t, end)] : marks, off, end });
  }
  return out;
}
/** The place an entry is in: itself, or what it is within, or where it lives. */
export function placeOf(world: World, id: Id): Id | null {
  let at: Id | null = id;
  for (let k = 0; at !== null && k < 12; k++) { if (world.get(at, 'kind') === 'place') return at; at = idOf(world.get(at, 'within')) ?? idOf(world.get(at, 'lives')); }
  return null;
}
/** The place where the story a newcomer is given begins, which is the one that leads the line at the top: that of its first step, by where it points and then by whom it names. Null where there is no story. */
export function beginsAt(world: World): Id | null {
  const s = threads(world)[0]?.steps[0]; if (!s) return null;
  const to = idOf(mapOf(s.at)['to'] ?? s.at);
  for (const id of [...(to === null ? [] : [to]), ...(s.done?.flatMap(named) ?? [])]) { const at = placeOf(world, id); if (at !== null) return at; }
  return null;
}
/** The first way out of a place toward another, by the fewest places between. */
export function wayTo(place: Place, world: World, to: Id): Place['exits'][number] | undefined {
  const seen = new Set<Id>([to]), line: Id[] = [to], leads = (p: Id, at: Id): boolean => world.all(p, 'leads').some((v) => idOf(v) === at || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).some((x) => idOf(x) === at)));
  for (let at = line.shift(); at !== undefined; at = line.shift()) {
    const turn = at, way = place.exits.find((e) => e.to === turn);
    if (way) return way;
    for (const p of world.kind('place')) if (!seen.has(p) && leads(p, turn)) { seen.add(p); line.push(p); }
  }
  return undefined;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** How somebody else might bring about what a person wants, in a few words, and at what. */
function towards(c: Cond, who: Id, scene: Scene, mine: boolean): { readonly text: string; readonly on: Id } {
  const them = scene.name(who), help = mine ? 'Get what you want' : `Help ${them} get what they want`, id = (s: string): Id => (s === '?me' ? who : s), say = (s: string): string => (s.startsWith('?') && s !== '?me' ? 'something' : scene.name(id(s)));
  const real = named(c).find((x) => scene.values(x, 'kind').length > 0) ?? who;
  if (isTriple(c)) {
    const [s, p, o] = c, value = fill(o, { '?me': { ref: who } });
    if (p === 'vouched') return { text: `See that ${say(idOf(value) ?? s)} stands behind ${say(s)}`, on: id(s) };
    if (p === 'carrying') return { text: `Bring ${say(idOf(value) ?? 'it')} to ${say(s)}`, on: idOf(value) ?? who };
    if (p === 'state') return { text: `See that ${say(s)} is ${String(value)}`, on: s.startsWith('?') ? who : id(s) };
    return { text: help, on: who };
  }
  if ('atLeast' in c) {
    const [s, p, n] = c.atLeast, k = scene.values(id(s), p).length;
    return p === 'vouched' ? { text: `Stand behind ${say(s)}: ${n === 1 ? 'it has no name yet' : `${k} of ${n} names`}`, on: id(s) } : { text: help, on: who };
  }
  if ('near' in c) return { text: c.near[0] === '?me' ? `Go with ${them} to ${say(c.near[1])}` : `Bring ${say(c.near[0])} to ${say(c.near[1])}`, on: id(c.near[0]) };
  if ('has' in c) return { text: `Bring ${them} ${scene.values(c.has, 'kind').length > 0 ? scene.name(c.has) : `something: ${c.has}`}`, on: who };
  if ('not' in c && isTriple(c.not)) return { text: `See that ${say(c.not[0])} is not ${String(isRef(c.not[2]) ? scene.name(c.not[2].ref) : c.not[2])}`, on: real };
  return { text: help, on: who };
}

/** One want of somebody's, among all there are. */
export const wantKey = (who: Id, that: Cond): string => `${who}|${canonical(that)}`;
/** What somebody wants to be so and is not, what they want most first. */
export function wanting(who: Id, scene: Scene, place: Id, vain: ReadonlySet<string>): { readonly that: Cond; readonly says?: string } | null {
  const bind = bindOf(who, place), wants = scene.values(who, 'wants').map(readWant).filter((w) => w !== null).sort((a, b) => b.strength - a.strength);
  for (const w of wants) if (w.that && !vain.has(wantKey(who, w.that)) && progress([w.that], bind, scene) < 1000) return { that: w.that, ...(w.says === undefined ? {} : { says: w.says }) };
  return null;
}

/** A step once done stays done, until its `undone` holds: it is in state.did as `<thread>/<step>`. The sim adds it when the step's pattern first holds. A step with no `done` is read and not waited for. `vain`: wants, by `wantKey`, that nothing `who` can do brings any nearer; whoever has them is asked for the next thing they want. */
export function questsFor(who: Id, scene: Scene, place: Place, open: readonly Paradox[], world: World, vain: ReadonlySet<string> = new Set()): Quest[] {
  const { state } = scene, did = state.did[who] ?? [], out: Quest[] = [], closed: Quest[] = [], met = new Set<Id>(), g = place.ground;
  const spot = (id: Id): V3 | undefined => {
    const b = state.beings.find((x) => x.id === id), t = state.things[id];
    if (b) return [b.x, b.y, b.z];
    if (t) return [t[0], t[1], t[2]];
    const holder = state.beings.find((x) => x.carries.includes(id)), way = scene.exit(id);
    return holder ? [holder.x, holder.y, holder.z] : way?.at;
  };
  const bind0 = bindOf(who, place.id), on = (x: number, z: number): V3 => [Math.round(x), heightAt(g, Math.round(x), Math.round(z)), Math.round(z)];
  /** What a step points at when that depends: `{it: "?w", that: patterns, else: other}` is whatever the patterns find, and what `it` names or the other way when they find nothing. */
  const turned = (v: Val | undefined): Val | undefined => {
    const m = mapOf(v), c = m['that'] === undefined ? null : readConds(m['that']);
    if (!c) return v;
    const got = satisfy(c, bind0, scene), it = m['it'];
    return 'bind' in got ? (typeof it === 'string' ? got.bind[it] : it) : m['else'];
  };
  const found = (v: Val | undefined): Id | null => { const x = turned(v); return idOf(mapOf(x)['to'] ?? x); };
  /** Where a step points. A bridge is pointed at where one comes to it, or with `{to, in}` so many metres out along it; of a thing told two ways, `{to, other: true}` is the one `who` has not sworn to, or first the one their name has to come off. */
  const where = (at: Val | undefined): V3 | undefined => {
    const v = turned(at), p = pointOf(v), id = found(v), m = mapOf(v);
    if (p) return on(p[0], p[1]);
    if (id === null) return undefined;
    const sides = place.sites.filter((s) => s.id === id && s.side), all = scene.accounts(id), next = all.findIndex((a) => !did.some((x) => x.startsWith(`stands:${id}|${a.key}|`))), had = all.findIndex((a) => a.now && scene.values(id, 'vouched').some((x) => idOf(x) === who));
    const other = m['other'] === true ? sides[next >= 0 && had >= 0 && scene.word(who) > 0 ? had : next] : undefined;
    const s = other ?? place.sites.find((x) => x.id === id && !x.side?.out), me = state.beings.find((b) => b.id === who);
    if (!s || !me || (!other && !state.things[id]) || FORM.get(s.form)?.foot !== 'deck') return other ? on(other.at[0], other.at[2]) : spot(id);
    // From the nearest of it, inward along its length.
    const o = outline(s), c = cos1024(o.turn), n = sin1024(o.turn), dx = me.x - o.x, dz = me.z - o.z, lx = Math.round((dx * c + dz * n) / 1000), lz = Math.round((dz * c - dx * n) / 1000), far = typeof m['in'] === 'number' ? Math.round(m['in'] * 1000) : 500;
    const long = o.hd >= o.hw, ends = (l: number, half: number): number => (l < 0 ? -1 : 1) * Math.max(0, half - far), [x, z] = toWorld(o, long ? 0 : ends(lx, o.hw), long ? ends(lz, o.hd) : 0);
    return on(x, z);
  };
  const placed = (at: V3 | undefined): { readonly at?: V3 } => (at ? { at } : {});
  /** Which place a step is done in, going by where it points and then by what it names. What is in your own hands is wherever you are, and says nothing. */
  const over = (s: Step): Id | null => {
    const mine = state.beings.find((b) => b.id === who)?.carries ?? [], lies = (id: Id): Id | null => (state.things[id] || state.beings.some((b) => b.id === id || b.carries.includes(id)) ? place.id : placeOf(world, id));
    const to = found(s.at), at = to === null ? null : lies(to), all = (s.done?.flatMap(named) ?? []).flatMap((id) => (id === who || mine.includes(id) ? [] : lies(id) ?? []));
    return at ?? (all.includes(place.id) ? place.id : all[0] ?? null);
  };

  for (const t of threads(world)) {
    const lost = did.includes(mark(t, 'lost')), done = did.includes(mark(t, 'done'));
    let waiting = false, there: Id | null = null;
    const steps = t.steps.map((s, i) => {
      there = over(s) ?? there;
      // A spot in another place is no spot in this one: from here, what is pointed at is the way over there, and the line starts with it.
      const far = there !== null && there !== place.id ? wayTo(place, world, there) ?? null : undefined;
      const about = far === undefined ? s.done?.flatMap(named).find((id) => spot(id) !== undefined && id !== who) : undefined, ok = done || (s.done ? did.includes(mark(t, i + 1)) : !waiting);
      if (!ok) waiting = true;
      return { text: `${far ? `${far.name.replace(/[.\s]+$/, '')}. ` : ''}${plain(s.text, scene)}`, done: ok, ...placed(far === undefined ? where(s.at) ?? (about === undefined ? undefined : spot(about)) : far?.at), about: found(s.at) ?? about };
    });
    const next = steps.find((s) => !s.done);
    if (done || lost) for (const s of t.steps) for (const id of [...(s.done?.flatMap(named) ?? []), ...(isRef(s.at) ? [s.at.ref] : [])]) met.add(id);
    (done || lost ? closed : out).push({
      id: t.id, title: t.name, why: lost && t.lost ? plain(t.lost.says, scene) : plain(t.why, scene), from: 'thread', done: done || lost,
      ...(next?.about === undefined ? {} : { about: next.about }), ...placed(next?.at), steps: steps.map(({ about: _, ...s }) => s),
    });
  }
  // The one that is under way before the ones that are not, and a newcomer's first before either.
  const order = going(world, did).map((t) => t.id);
  out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  /** What someone wants most and does not have. */
  const wish = (id: Id): Quest | null => {
    const wants = scene.values(id, 'wants').map(readWant).filter((w) => w !== null).sort((a, b) => b.strength - a.strength), w = wanting(id, scene, place.id, vain);
    if (w) {
      const how = towards(w.that, id, scene, id === who), at = spot(how.on) ?? spot(id), mine = id === who;
      return { id: `want:${id}`, title: mine ? 'What you want' : `What ${scene.name(id)} wants`, why: w.says === undefined ? how.text : plain(w.says, scene), from: 'want', about: mine ? how.on : id, ...placed(at), done: false, steps: [{ text: how.text, done: false, ...placed(at) }] };
    }
    // What cannot be helped can still be heard.
    const said = wants.find((x) => x.says !== undefined && (!x.that || vain.has(wantKey(id, x.that))));
    return said && id !== who && !did.includes(`talk:${id}`) ? { id: `want:${id}`, title: `What ${scene.name(id)} wants`, why: plain(said.says ?? '', scene), from: 'want', about: id, ...placed(spot(id)), done: false, steps: [{ text: `Talk to ${scene.name(id)}`, done: false, ...placed(spot(id)) }] } : null;
  };
  const people = state.beings.filter((b) => scene.values(b.id, 'kind').includes('person')).map((b) => b.id), mine = people.includes(who) ? wish(who) : null;
  const wishes = people.filter((id) => id !== who).map(wish).filter((q): q is Quest => q !== null), theirs = (q: Quest): boolean => q.about !== undefined && met.has(q.about);
  if (mine) out.push(mine);
  out.push(...wishes.filter(theirs));

  for (const p of [...open].sort((a, b) => by(a.id, b.id))) {
    const body = place.sites.find((s) => s.side?.paradox === p.id && !s.side.out), at = body && spot(body.id);
    if (body && at) out.push({ id: `paradox:${p.id}`, title: `Two accounts of ${body.params['mark-of'] === undefined ? scene.name(body.id) : 'one thing'}`, why: p.says, from: 'paradox', about: body.id, at, done: false, steps: [{ text: `Look closely at ${body.params['mark-of'] === undefined ? scene.name(body.id) : MARKER}`, done: did.includes(`look:${body.id}`), at }, { text: body.params['mark-of'] === undefined ? 'Stand behind one account, or settle it' : 'Settle what is told two ways here', done: false, at }] });
  }
  out.push(...wishes.filter((q) => !theirs(q)));

  let gaps = 0;
  for (const s of place.sites) {
    if (gaps === 3 || s.form !== UNFORMED.name || s.side?.out || !state.things[s.id]) continue;
    gaps++;
    out.push({ id: `gap:${s.id}`, title: `Nobody has said what ${scene.name(s.id)} looks like`, why: 'It has a name and no shape. Whoever says first what it is, it will be.', from: 'gap', about: s.id, ...placed(spot(s.id)), done: false, steps: [{ text: `Go to ${scene.name(s.id)} and say what it is`, done: false, ...placed(spot(s.id)) }], asks: { s: s.id, p: 'form' } });
  }
  // A world with no story yet wants words next: what somebody here would tell you, and then something to follow.
  if (world.kind('thread').length === 0) {
    const quiet = place.beings.find((b) => people.includes(b.id) && b.id !== who && scene.values(b.id, 'tells').length === 0 && !scene.values(b.id, 'wants').some((w) => readWant(w)?.says !== undefined));
    if (quiet) out.push({ id: `gap:${quiet.id}`, title: `Nobody has said what ${scene.name(quiet.id)} would tell you`, why: 'Whoever lives here says what somebody has written for them, and nothing has been.', from: 'gap', about: quiet.id, ...placed(spot(quiet.id)), done: false, steps: [{ text: `Say what ${scene.name(quiet.id)} would tell you`, done: false, ...placed(spot(quiet.id)) }], asks: { s: quiet.id, p: 'tells' } });
    if (place.beings.some((b) => b.id !== who) || place.sites.length > 0) out.push({ id: 'gap:story', title: 'No story begins here yet', why: 'A story is a next step for whoever walks in: what to do, and how anybody can tell that it has been done.', from: 'gap', done: false, steps: [{ text: 'Begin a story for whoever walks here', done: false }], asks: { p: 'step' } });
  }
  return [...out, ...closed];
}
/** The one line at the top of the screen, and where it points. */
export function nowLine(qs: readonly Quest[]): { readonly text: string; readonly at?: readonly [number, number, number]; readonly on?: Id } {
  const q = qs.find((x) => !x.done), next = q?.steps.find((s) => !s.done);
  if (!q || !next) return { text: 'Nothing here is waiting for you. Walk on, or say something about this place that nobody has said.' };
  const at = next.at ?? q.at;
  return { text: `${cap(next.text)}${/[.!?]$/.test(next.text) ? '' : '.'}`, ...(at ? { at } : {}), ...(q.about === undefined ? {} : { on: q.about }) };
}
