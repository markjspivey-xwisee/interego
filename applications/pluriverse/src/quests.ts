/** What to do next, and why it is worth doing. Threads first, then the wants of people a finished thread involved, paradoxes here, what people want, then gaps. Gaps never lead while a person here wants something. */
import type { Cond, Effect, Id, Paradox, Place, Quest, V3, Val, World } from './types.js';
import { heightAt, pointOf } from './ground.js';
import { UNFORMED, isRef } from './vocab.js';
import { by } from './bytes.js';
import { MARKER, fill, idOf, isTriple, named, plain, progress, readConds, readEffects, readWant, satisfy } from './deeds.js';
import type { Bind, Scene } from './deeds.js';

export interface Step { readonly text: string; /** Null: read, and not waited for. */ readonly done: readonly Cond[] | null; readonly at?: Val }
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
        const m = mapOf(v), done = m['done'] === undefined ? null : readConds(m['done']);
        return { text: typeof v === 'string' ? v : typeof m['text'] === 'string' ? m['text'] : '', done: done && done.length > 0 ? done : null, ...(m['at'] === undefined ? {} : { at: m['at'] }) };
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
const over = (t: Thread, did: readonly string[]): boolean => did.includes(mark(t, 'done')) || did.includes(mark(t, 'lost'));
/** Steps whose pattern holds now and that were not done before, and how each thread that closes by it closes. A thread can be lost only once it has been begun. */
export function advance(who: Id, scene: Scene, place: Id): readonly { readonly thread: Thread; readonly marks: readonly string[]; readonly end: 'done' | 'lost' | null }[] {
  const did = scene.state.did[who] ?? [], bind = bindOf(who, place), out: { readonly thread: Thread; readonly marks: readonly string[]; readonly end: 'done' | 'lost' | null }[] = [];
  for (const t of threads(scene.world)) {
    if (over(t, did)) continue;
    const marks = t.steps.flatMap((s, i) => (s.done && !did.includes(mark(t, i + 1)) && 'bind' in satisfy(s.done, bind, scene) ? [mark(t, i + 1)] : []));
    const waits = t.steps.filter((s, i) => s.done && !did.includes(mark(t, i + 1))).length - marks.length, begun = t.steps.some((_, i) => did.includes(mark(t, i + 1)));
    const end = waits === 0 && t.steps.some((s) => s.done) ? 'done' : begun && t.lost && 'bind' in satisfy(t.lost.when, bind, scene) ? 'lost' : null;
    if (marks.length > 0 || end) out.push({ thread: t, marks: end ? [...marks, mark(t, end)] : marks, end });
  }
  return out;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** How somebody else might bring about what a person wants, in a few words, and at what. */
function towards(c: Cond, who: Id, scene: Scene): { readonly text: string; readonly on: Id } {
  const them = scene.name(who), id = (s: string): Id => (s === '?me' ? who : s), say = (s: string): string => (s.startsWith('?') && s !== '?me' ? 'something' : scene.name(id(s)));
  const real = named(c).find((x) => scene.values(x, 'kind').length > 0) ?? who;
  if (isTriple(c)) {
    const [s, p, o] = c, value = fill(o, { '?me': { ref: who } });
    if (p === 'vouched') return { text: `See that ${say(idOf(value) ?? s)} stands behind ${say(s)}`, on: id(s) };
    if (p === 'carrying') return { text: `Bring ${say(idOf(value) ?? 'it')} to ${say(s)}`, on: idOf(value) ?? who };
    if (p === 'state') return { text: `See that ${say(s)} is ${String(value)}`, on: s.startsWith('?') ? who : id(s) };
    return { text: `Talk to ${them}`, on: who };
  }
  if ('atLeast' in c) {
    const [s, p, n] = c.atLeast, k = scene.values(id(s), p).length;
    return p === 'vouched' ? { text: `Stand behind ${say(s)}: ${k} of ${n} names`, on: id(s) } : { text: `Talk to ${them}`, on: who };
  }
  if ('near' in c) return { text: c.near[0] === '?me' ? `Go with ${them} to ${say(c.near[1])}` : `Bring ${say(c.near[0])} to ${say(c.near[1])}`, on: id(c.near[0]) };
  if ('has' in c) return { text: `Bring ${them} ${scene.values(c.has, 'kind').length > 0 ? scene.name(c.has) : `something: ${c.has}`}`, on: who };
  if ('not' in c && isTriple(c.not)) return { text: `See that ${say(c.not[0])} is not ${String(isRef(c.not[2]) ? scene.name(c.not[2].ref) : c.not[2])}`, on: real };
  return { text: `Talk to ${them}`, on: who };
}

/** A step once done stays done: it is in state.did as `<thread>/<step>`. The sim adds it when the step's pattern first holds. A step with no `done` is read and not waited for. */
export function questsFor(who: Id, scene: Scene, place: Place, open: readonly Paradox[], world: World): Quest[] {
  const { state } = scene, did = state.did[who] ?? [], out: Quest[] = [], closed: Quest[] = [], met = new Set<Id>(), g = place.ground;
  const spot = (id: Id): V3 | undefined => {
    const b = state.beings.find((x) => x.id === id), t = state.things[id];
    if (b) return [b.x, b.y, b.z];
    if (t) return [t[0], t[1], t[2]];
    const holder = state.beings.find((x) => x.carries.includes(id)), way = scene.exit(id);
    return holder ? [holder.x, holder.y, holder.z] : way?.at;
  };
  const where = (v: Val | undefined): V3 | undefined => { const p = pointOf(v), id = idOf(v); return p ? [p[0], heightAt(g, p[0], p[1]), p[1]] : id === null ? undefined : spot(id); };
  const placed = (at: V3 | undefined): { readonly at?: V3 } => (at ? { at } : {});

  for (const t of threads(world)) {
    const lost = did.includes(mark(t, 'lost')), done = did.includes(mark(t, 'done'));
    let waiting = false;
    const steps = t.steps.map((s, i) => {
      const about = s.done?.flatMap(named).find((id) => spot(id) !== undefined && id !== who), ok = done || (s.done ? did.includes(mark(t, i + 1)) : !waiting);
      if (!ok) waiting = true;
      return { text: plain(s.text, scene), done: ok, ...placed(where(s.at) ?? (about === undefined ? undefined : spot(about))), about: idOf(s.at) ?? about };
    });
    const next = steps.find((s) => !s.done);
    if (done || lost) for (const s of t.steps) for (const id of [...(s.done?.flatMap(named) ?? []), ...(isRef(s.at) ? [s.at.ref] : [])]) met.add(id);
    (done || lost ? closed : out).push({
      id: t.id, title: t.name, why: lost && t.lost ? plain(t.lost.says, scene) : plain(t.why, scene), from: 'thread', done: done || lost,
      ...(next?.about === undefined ? {} : { about: next.about }), ...placed(next?.at), steps: steps.map(({ about: _, ...s }) => s),
    });
  }
  // The one that is under way before the ones that are not, and a newcomer's first before either.
  const begun = (q: Quest): number => (threads(world).some((t) => t.id === q.id && t.first) ? 2 : q.steps.some((s) => s.done) ? 1 : 0);
  out.sort((a, b) => begun(b) - begun(a) || by(a.id, b.id));

  /** What someone wants most and does not have. */
  const wish = (id: Id): Quest | null => {
    const bind = bindOf(id, place.id), wants = scene.values(id, 'wants').map(readWant).filter((w) => w !== null).sort((a, b) => b.strength - a.strength);
    for (const w of wants) {
      if (!w.that || progress([w.that], bind, scene) >= 1000) continue;
      const how = towards(w.that, id, scene), at = spot(how.on) ?? spot(id), mine = id === who;
      return { id: `want:${id}`, title: mine ? 'What you want' : `What ${scene.name(id)} wants`, why: w.says === undefined ? how.text : plain(w.says, scene), from: 'want', about: mine ? how.on : id, ...placed(at), done: false, steps: [{ text: how.text, done: false, ...placed(at) }] };
    }
    const said = wants.find((w) => !w.that && w.says !== undefined);
    return said && id !== who && !did.includes(`talk:${id}`) ? { id: `want:${id}`, title: `What ${scene.name(id)} wants`, why: plain(said.says ?? '', scene), from: 'want', about: id, ...placed(spot(id)), done: false, steps: [{ text: `Talk to ${scene.name(id)}`, done: false, ...placed(spot(id)) }] } : null;
  };
  const people = state.beings.filter((b) => scene.values(b.id, 'kind').includes('person')).map((b) => b.id), mine = people.includes(who) ? wish(who) : null;
  const wishes = people.filter((id) => id !== who).map(wish).filter((q): q is Quest => q !== null), theirs = (q: Quest): boolean => q.about !== undefined && met.has(q.about);
  if (mine) out.push(mine);
  out.push(...wishes.filter(theirs));

  for (const p of [...open].sort((a, b) => by(a.id, b.id))) {
    const body = place.sites.find((s) => s.side?.paradox === p.id && !s.side.out), at = body && spot(body.id);
    if (body && at) out.push({ id: `paradox:${p.id}`, title: `Two accounts of ${body.params['mark-of'] === undefined ? scene.name(body.id) : 'one thing'}`, why: p.says, from: 'paradox', about: body.id, at, done: false, steps: [{ text: `Look closely at ${body.params['mark-of'] === undefined ? scene.name(body.id) : MARKER}`, done: did.includes(`look:${body.id}`), at }, { text: body.params['mark-of'] === undefined ? 'Stand behind one account, or settle it' : 'Settle it', done: false, at }] });
  }
  out.push(...wishes.filter((q) => !theirs(q)));

  let gaps = 0;
  for (const s of place.sites) {
    if (gaps === 3 || s.form !== UNFORMED.name || s.side?.out || !state.things[s.id]) continue;
    gaps++;
    out.push({ id: `gap:${s.id}`, title: `Nobody has said what ${scene.name(s.id)} looks like`, why: 'It has a name and no shape. Whoever says first what it is, it will be.', from: 'gap', about: s.id, ...placed(spot(s.id)), done: false, steps: [{ text: `Go to ${scene.name(s.id)} and say what it is`, done: false, ...placed(spot(s.id)) }] });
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
