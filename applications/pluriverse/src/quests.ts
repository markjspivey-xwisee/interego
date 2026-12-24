/** What to do next, and why it is worth doing. Threads first, then the wants of people a finished thread involved, paradoxes here, what people want, then gaps. Gaps never lead while a person here wants something. */
import type { Cond, Deed, Effect, Id, Paradox, Place, Quest, V3, Val, World } from './types.js';
import { cos1024, sin1024 } from './fixed.js';
import { heightAt, outline, pointOf, toWorld } from './ground.js';
import { BODY_KINDS, FORM, UNFORMED, isRef } from './vocab.js';
import { WALKER, by, canonical, uniq } from './bytes.js';
import { MARKER, bringsAbout, fill, flatEffects, idOf, isTriple, isWay, listed, named, plain, progress, readConds, readEffects, readWant, satisfy } from './deeds.js';
import type { Bind, Field, Scene } from './deeds.js';
import { dawns, ended } from './settle.js';
import { pronounOf, readable, severalOf } from './view.js';

export interface Step { readonly text: string; /** Null: read, and not waited for. */ readonly done: readonly Cond[] | null; /** When what was done no longer stands, and has to be done again. */ readonly undone: readonly Cond[] | null; /** What is said when it no longer stands, the first whose condition holds: a race that was lost, and what was lost by it. */ readonly gone?: readonly Line[]; /** What is said in place of the text for as long as one of these holds. */ readonly instead?: readonly Line[]; readonly at?: Val }
export interface Thread {
  readonly id: Id; readonly name: string; readonly first: boolean; readonly why: string;
  readonly steps: readonly Step[];
  readonly after: readonly Effect[];
  readonly lost: { readonly when: readonly Cond[]; readonly then: readonly Effect[]; readonly says: string } | null;
}
const read = new WeakMap<World, readonly Thread[]>();
const mapOf = (v: Val | undefined): Readonly<Record<string, Val>> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, Val>> : {});
/** Something said for each case. */
interface Line { readonly when: readonly Cond[] | null; readonly text: string }
const lines = (v: Val | undefined): readonly Line[] => (Array.isArray(v) ? v as readonly Val[] : v === undefined ? [] : [v]).flatMap((x) => { const g = mapOf(x), text = typeof x === 'string' ? x : g['text']; return typeof text === 'string' ? [{ when: g['when'] === undefined ? null : readConds(g['when']) ?? [], text }] : []; });
/** The first of them whose condition holds. */
const lineFor = (ls: readonly Line[] | undefined, bind: Bind, scene: Scene): string | undefined => ls?.find((g) => g.when === null || (g.when.length > 0 && 'bind' in satisfy(g.when, bind, scene)))?.text;
/** The threads of a world, the one a newcomer begins with in front. */
export function threads(world: World): readonly Thread[] {
  const had = read.get(world);
  if (had) return had;
  const out = world.kind('thread').map((id): Thread => {
    const said = world.get(id, 'step'), list = Array.isArray(said) ? said as readonly Val[] : said === undefined ? [] : [said], lost = mapOf(world.get(id, 'lost')), when = readConds(lost['when']);
    return {
      id, name: world.text(id, 'name', readable(id)), first: world.get(id, 'first') === true, why: world.text(id, 'stakes', world.text(id, 'says', '')),
      steps: list.map((v): Step => {
        const m = mapOf(v), conds = (k: string): readonly Cond[] | null => { const c = m[k] === undefined ? null : readConds(m[k]); return c && c.length > 0 ? c : null; };
        return { text: typeof v === 'string' ? v : typeof m['text'] === 'string' ? m['text'] : '', done: conds('done'), undone: conds('undone'), ...(m['gone'] === undefined ? {} : { gone: lines(m['gone']) }), ...(m['instead'] === undefined ? {} : { instead: lines(m['instead']) }), ...(m['at'] === undefined ? {} : { at: m['at'] }) };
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
const making = new WeakMap<World, ReadonlySet<Id>>();
/** What a deed, a law or a story here would make, which nobody has heard of before. */
function made(world: World): ReadonlySet<Id> {
  const had = making.get(world); if (had) return had;
  const out = new Set(world.facts.flatMap((f) => flatEffects(bringsAbout(f.p, f.o)).flatMap((e) => ('make' in e ? [e.make.id] : [])))); making.set(world, out); return out;
}
const argued = new WeakMap<World, ReadonlySet<Id>>();
/** What is told two ways in a world, and not settled. */
function disputed(world: World): ReadonlySet<Id> {
  const had = argued.get(world); if (had) return had;
  const open = world.paradoxes.filter((p) => !p.held && !p.soft), keys = new Set(open.flatMap((p) => p.facts)), out = new Set([...open.flatMap((p) => p.about ?? []), ...world.facts.filter((f) => keys.has(f.k)).map((f) => f.s)]);
  argued.set(world, out); return out;
}
/** Whether nothing is left of a story at the step one has come to, as when somebody else has been through it: what is to be sworn to one way or the other is settled, what is to be picked up is no more, or nobody here has heard of whom one is to go to. */
export function spent(t: Thread, world: World, did: readonly string[]): boolean {
  const s = t.steps.find((x, i) => x.done !== null && !did.includes(mark(t, i + 1)));
  return (s?.done ?? []).some((c) => (!isTriple(c) && 'near' in c && named(c).some((x) => world.get(x, 'kind') === undefined && !made(world).has(x))) || (isTriple(c) && c[0] === '?me' && (c[1] === 'did' ? typeof c[2] === 'string' && c[2].startsWith('vouch-one:') && !disputed(world).has(c[2].slice(10)) : c[1] === 'carrying' && isRef(c[2]) && !c[2].ref.startsWith('?') && isOver(world, c[2].ref) !== null)));
}
/** The threads that are still open to somebody, the one to go on with in front. One that nothing is left of waits behind the others. */
export function going(world: World, did: readonly string[]): readonly Thread[] { const last = (t: Thread): number => Number(spent(t, world, did)); return threads(world).filter((t) => !over(t, did)).sort((a, b) => last(a) - last(b) || begun(b, did) - begun(a, did) || by(a.id, b.id)); }
export const leading = (world: World, did: readonly string[]): Thread | undefined => going(world, did)[0];
/** Whom a step is for meeting, when all it waits for is that one stands by somebody. It is over when they have spoken, and not before. */
export function toMeet(s: Step, scene: Pick<Scene, 'values'>): Id | null {
  const c = s.done?.length === 1 ? s.done[0] : undefined;
  if (!c || isTriple(c) || !('near' in c)) return null;
  const [a, b] = c.near, them = a === '?me' ? b : b === '?me' ? a : null;
  return them !== null && !them.startsWith('?') && scene.values(them, 'kind').includes('person') ? them : null;
}
/** The patterns in a pattern, and whether each is to be so or not to be so. */
const split = (c: Cond, yes = true): readonly { readonly c: Cond; readonly yes: boolean }[] => ('any' in c ? c.any.flatMap((x) => split(x, yes)) : 'not' in c ? split(c.not, !yes) : [{ c, yes }]);
/**
 * Who has to go somewhere themselves before a step is done, `who` being whoever walks in the story: Bel, where Bel is to be by the post. Not where it is a thing that can be carried to them.
 * Once they are there, nobody has to go anywhere.
 */
export function movers(s: Pick<Step, 'done'>, who: Id, place: Id, scene: Scene): readonly Id[] {
  const person = (x: string): boolean => !x.startsWith('?') && x !== who && scene.values(x, 'kind').includes('person');
  return uniq((s.done ?? []).flatMap((c) => {
    const go = split(c).flatMap(({ c: x }) => (isTriple(x) || !('near' in x) || x.near.includes('?me') ? [] : [[x.near[0], x.near[1]], [x.near[1], x.near[0]]] as const)).filter(([x, y]) => person(x) && !scene.values(y, 'carried').includes(true));
    return go.length === 0 || 'bind' in satisfy([c], bindOf(who, place), scene) ? [] : go.map(([x]) => x);
  }));
}
/** Where somebody has got to by themselves for the sake of a step that is not done yet: the thing or the person they are to be near. They stay by it. */
export function posted(s: Pick<Step, 'done'>, who: Id, them: Id, place: Id, scene: Scene): Id | null {
  for (const c of (s.done ?? []).flatMap(parts)) if (!isTriple(c) && 'near' in c && c.near.includes(them) && !c.near.includes('?me') && 'bind' in satisfy([c], bindOf(who, place), scene)) { const o = c.near[0] === them ? c.near[1] : c.near[0]; if (!o.startsWith('?') && !scene.values(o, 'carried').includes(true)) return o; }
  return null;
}
/** Whether what somebody wants is what a step waits for, or a part of it: the same is asked of the same one. `me`: whoever wants it; `who`: whoever walks in the story. */
export function serves(want: Cond, me: Id, step: readonly Cond[], who: Id): boolean {
  const same = (a: string, b: string): boolean => a === b || (a.startsWith('?') && a !== '?place') || (b.startsWith('?') && b !== '?place'), of = (x: string, self: Id): string => (x === '?me' ? self : x), wants = split(want), waits = step.flatMap((c) => split(c));
  return wants.some((w) => waits.some((s) => {
    if (w.yes !== s.yes) return false;
    if (!isTriple(w.c) && !isTriple(s.c) && 'near' in w.c && 'near' in s.c) { const [a, b] = w.c.near.slice(0, 2).map((x) => of(String(x), me)) as [string, string], [c, d] = s.c.near.slice(0, 2).map((x) => of(String(x), who)) as [string, string]; return (same(a, c) && same(b, d)) || (same(a, d) && same(b, c)); }
    const p = slotIn(w.c), q = slotIn(s.c); if (!p || !q || p[1] !== q[1] || !same(of(p[0], me), of(q[0], who))) return false;
    if (!isTriple(w.c) || !isTriple(s.c)) return ('atMost' in w.c) === ('atMost' in s.c);
    const x = fill(w.c[2], { '?me': { ref: me } }), y = fill(s.c[2], { '?me': { ref: who } }), open = (v: Val): boolean => (idOf(v) ?? '').startsWith('?'); return open(x) || open(y) || canonical(x) === canonical(y);
  }));
}
/** Whom a step sends somebody to: whom it is for meeting, whom it points at, and whoever is to have been talked to, given or told something by it. Somebody who has to do something themselves is not among them: see `movers` and `serves`. */
export function awaits(s: Step, scene: Pick<Scene, 'values'>): readonly Id[] {
  const at = idOf(mapOf(s.at)['to'] ?? s.at), whom = (s.done ?? []).flatMap((c): readonly (Id | null)[] => {
    if (!isTriple(c)) return [];
    const [a, p, o] = c; return a !== '?me' ? (p === 'did' ? [] : [a]) : p === 'did' && typeof o === 'string' ? [o.slice(o.indexOf(':') + 1)] : [idOf(o)];
  });
  return [...new Set([toMeet(s, scene), at, ...whom])].filter((x): x is Id => x !== null && !x.startsWith('?') && scene.values(x, 'kind').includes('person')).sort(by);
}
/** What is said when something that had been done for a step no longer stands. */
export function undoneSays(s: Step, bind: Bind, scene: Scene): string {
  return lineFor(s.gone, bind, scene) ?? 'What you had done for this no longer stands, and it has to be done again.';
}
const parts = (c: Cond): readonly Cond[] => ('any' in c ? c.any.flatMap(parts) : 'not' in c ? parts(c.not) : [c]);
/** What a condition is about: whose, which question, and for a number the first value at which it is no longer so. */
const slotIn = (c: Cond): readonly [string, string, number | null] | null => (isTriple(c) ? [String(c[0]), c[1], null] : 'atLeast' in c ? [c.atLeast[0], c.atLeast[1], c.atLeast[2] - 1] : 'atMost' in c ? [c.atMost[0], c.atMost[1], c.atMost[2]] : null);
const slotOf = (e: Effect): readonly [string, string, Val | undefined] | null => { const y = 'set' in e ? e.set : 'also' in e ? e.also : 'drop' in e ? e.drop : 'add' in e ? e.add : null; return y ? [y[0], y[1], y[2]] : null; };
const refsOf = (v: unknown): readonly Id[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(refsOf) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(refsOf) : []);
/** What a step has to be in time for, or wait for, and when it comes by itself. */
export interface Due { readonly law: string; readonly on: readonly Id[]; readonly ticks: number }
/**
 * What brings the present step about by itself, or undoes it, soonest first. A law that takes a little away each time counts for as long as there is something left.
 * `ahead`: in how many ticks a law acts on something, null when it does not. What can no longer be undone is waited for no more.
 */
export function dueFor(quests: readonly Quest[], who: Id, place: Id, scene: Scene, world: World, laws: readonly Deed[], seen: readonly Id[], ahead: (law: Deed, on: Id) => number | null): Due | null {
  const q = quests.find((x) => !x.done), t = q?.from === 'thread' ? threads(world).find((x) => x.id === q.id) : undefined, i = q?.steps.findIndex((x) => !x.done) ?? -1; if (!t || i < 0) return null;
  const bind = bindOf(who, place), timed = laws.filter((d) => d.every !== undefined), moved = new Set(timed.flatMap((d) => flatEffects(d.then).flatMap((e) => slotOf(e)?.[1] ?? [])));
  const holds = (c: Cond): boolean => 'bind' in satisfy([c], bind, scene), open = (cs: readonly Cond[]): boolean => cs.every((c) => holds(c) || parts(c).some((x) => { const o = slotIn(x); return o !== null && moved.has(o[1]); }));
  const asked = [...(t.steps[i]?.done ?? []), ...t.steps.flatMap((s, k) => (s.undone && (k === i || q?.steps[k]?.done) && open(s.undone) ? s.undone : []))].flatMap(parts), about = new Set(asked.flatMap(refsOf));
  // What a law waits for in its turn is waited for as well: news comes when the light has.
  const wants: { readonly c: Cond; readonly by?: Deed }[] = [...asked.map((c) => ({ c })), ...timed.filter((d) => flatEffects(d.then).some((e) => { const x = 'set' in e || 'also' in e ? slotOf(e) : null; return x !== null && asked.some((c) => slotIn(c)?.[1] === x[1]); })).flatMap((d) => [...d.on, ...d.when].flatMap(parts).map((c) => ({ c, by: d })))];
  // An unknown that is waited for is whatever it is so of now.
  const is = (o: readonly [string, string, number | null], c: Cond, it: Id, loose: boolean): boolean => o[0] === it || (o[0] === '?me' && it === who) || (o[0].startsWith('?') && o[0] !== '?me' && ((loose && about.has(it)) || (isTriple(c) && !loose && 'bind' in satisfy([c], { ...bind, [o[0]]: { ref: it } }, scene))));
  const out: { readonly law: string; readonly on: Id; readonly ticks: number }[] = [], stands = new Set(seen.filter((x) => asked.some((c) => { const o = slotIn(c); return o !== null && isTriple(c) && o[0].startsWith('?') && is(o, c, x, false); })));
  for (const x of stands) about.add(x);
  for (const law of timed) {
    const does = flatEffects(law.then).map((e) => ({ e, y: slotOf(e) })), hits = does.flatMap(({ e, y }) => (y ? wants.filter((w) => slotIn(w.c)?.[1] === y[1]).map((w) => ({ e, y, w })) : [])); if (hits.length === 0) continue;
    for (const on of law.on.length === 0 ? [place] : seen) {
      let ticks: number | null | undefined;
      for (const { e, y, w } of hits) {
        const it = y[0] === '?it' || y[0] === '?me' ? on : y[0], o = slotIn(w.c); if (!o || !is(o, w.c, it, w.by !== undefined)) continue;
        if (ticks === undefined) ticks = ahead(law, on); if (ticks === null) break;
        const step = 'add' in e && typeof y[2] === 'number' ? y[2] : 0, has = scene.values(it, y[1])[0], left = typeof has === 'number' && step !== 0 && o[2] !== null ? Math.max(1, Math.ceil((o[2] - has) / step)) : 1;
        // Where the one that waits acts on the same thing, what is coming is what that one does.
        out.push({ law: w.by && o[0] === '?it' && w.by !== law ? w.by.name : law.name, on: it, ticks: ticks + (left - 1) * (law.every ?? 0) }); break;
      }
    }
  }
  const first = out.sort((a, b) => a.ticks - b.ticks || by(a.law, b.law) || by(a.on, b.on))[0];
  return first ? { law: first.law, on: uniq(out.filter((x) => x.law === first.law && x.ticks === first.ticks).map((x) => x.on)), ticks: first.ticks } : null;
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
/**
 * The story somebody would lose by settling, now, what is told two ways of something: one that is lost once that is settled, while there is more to do in it than the settling. The pattern is
 * read as it would be then, and the rest of it in `now`. Null where nothing is lost by it, as at the end of the story, where settling is what is asked.
 */
export function lostBySettling(on: Id, who: Id, place: Id, world: World, did: readonly string[], now: Field): Thread | null {
  const settled = `settled:${on}`, then = [...did.filter((m) => m !== `disputed:${on}`), settled], bind = bindOf(who, place);
  const field: Field = { hour: now.hour, tideHigh: now.tideHigh, values: (s, p) => (s === who && p === 'did' ? then : now.values(s, p)), subjects: (p) => now.subjects(p), distance: (a, b) => now.distance(a, b), sheltered: (id) => now.sheltered(id) };
  return going(world, did).find((t) => t.lost !== null && 'bind' in satisfy(t.lost.when, bind, field) && !('bind' in satisfy(t.lost.when, bind, now)) && t.steps.some((s, i) => s.done !== null && !did.includes(mark(t, i + 1)) && !refsOf(s.done).includes(settled))) ?? null;
}
/** How whoever would settle it is told so, before they do. */
export const losing = (t: Thread, by = 'settling this now'): string => `“${t.name}” is not finished, and you would lose that story by ${by}.`;
/** The story in front of somebody that has something to say of a thing in a step that is still to be done, and so what to do about that thing. Null where it has none. */
export function askedOf(on: Id, who: Id, scene: Scene): Thread | null {
  const did = scene.state.did[who] ?? [], t = leading(scene.world, did);
  return t?.steps.some((s, i) => s.done !== null && !did.includes(mark(t, i + 1)) && refsOf([s.done, s.undone, s.at]).some((x) => x === on || x.endsWith(`:${on}`))) ? t : null;
}
/** The place an entry is in: itself, or what it is within, or where it lives. */
export function placeOf(world: World, id: Id): Id | null {
  let at: Id | null = id;
  for (let k = 0; at !== null && k < 12; k++) { if (world.get(at, 'kind') === 'place') return at; at = idOf(world.get(at, 'within')) ?? idOf(world.get(at, 'lives')); }
  return null;
}
/** The place where the story a newcomer is given begins, which is the one that leads the line at the top: that it is said to lie within, or that of its first step, by where it points and then by whom it names. Null where there is no story. */
export function beginsAt(world: World): Id | null {
  const t = threads(world)[0], s = t?.steps[0]; if (!s) return null;
  const in1 = idOf(world.get(t.id, 'within')), home = in1 === null ? null : placeOf(world, in1); if (home !== null) return home;
  const to = idOf(mapOf(s.at)['to'] ?? s.at);
  for (const id of [...(to === null ? [] : [to]), ...(s.done?.flatMap(named) ?? [])]) { const at = placeOf(world, id); if (at !== null) return at; }
  return null;
}
/** Whether one can go from one place to another in one step, as either of them has it, or because the one lies in the other. */
function touches(world: World, p: Id, at: Id): boolean {
  const leads = (a: Id, b: Id): boolean => world.all(a, 'leads').some((v) => idOf(v) === b || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).some((x) => idOf(x) === b)));
  return leads(p, at) || leads(at, p) || idOf(world.get(p, 'within')) === at || idOf(world.get(at, 'within')) === p;
}
/** Whether somebody walking can get from one place to another, by however many. */
export function walks(world: World, from: Id, to: Id): boolean {
  const seen = new Set<Id>([from]), line: Id[] = [from], places = world.kind('place');
  for (let at = line.shift(); at !== undefined; at = line.shift()) { if (at === to) return true; for (const p of places) if (!seen.has(p) && touches(world, at, p)) { seen.add(p); line.push(p); } }
  return false;
}
/** The first way out of a place toward another, by the fewest places between. A way that is told of at one end of it goes back from the other as well, and one can go out of a place into the one it is in. `by`: the rift that it goes through, where it is one that opens on this same world. */
export function wayTo(place: Place, world: World, to: Id): (Place['exits'][number] & { readonly by?: Id }) | undefined {
  const rifts = place.sites.filter((s) => s.form === 'rift' && !s.side?.out).flatMap((s) => { const v = mapOf(world.get(s.id, 'leads-to')), at = idOf(v['place']); return v['home'] === true && at !== null ? [{ to: at, at: s.at, name: s.name, by: s.id }] : []; });
  const seen = new Set<Id>([to]), line: Id[] = [to];
  for (let at = line.shift(); at !== undefined; at = line.shift()) {
    const turn = at, way = place.exits.find((e) => e.to === turn) ?? rifts.find((e) => e.to === turn);
    if (way) return way;
    for (const p of world.kind('place')) if (!seen.has(p) && touches(world, p, turn)) { seen.add(p); line.push(p); }
  }
  return undefined;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** That something is still to come: what is said of it begins in a later year than this world is in. Null when it does not. */
export function toCome(world: World, id: Id): string | null {
  const born = world.num(id, 'born', -Infinity), built = world.num(id, 'built', -Infinity), from = Math.max(born, built), year = world.yearOf(id), later = from > year ? null : dawns(world, id), kind = world.get(id, 'kind');
  const how = born > year ? 'born' : kind === 'thing' ? 'made' : kind === undefined || BODY_KINDS.includes(String(kind)) ? 'built' : 'begun', here = `and it is the year ${year} here.`;
  return from > year ? `${cap(world.text(id, 'name', readable(id)))} is not ${how} until ${from}, ${here}` : later ? `Nothing is said of ${later.name.replace(/^The /, 'the ')} until ${later.year}, ${here}` : null;
}
/** That somebody or something is over: they died, or it came to an end, in a year this world has come to. Null when it is not so, and where nobody has said what year it is. */
export function isOver(world: World, id: Id): string | null {
  const end = ended(world, id); return end && `${cap(world.text(id, 'name', readable(id)))} ${end.how === 'died' ? 'died' : 'came to an end'} in ${end.year}, and it is the year ${world.yearOf(id)} here.`;
}
/** What is not there in this year, and was in the world as it stood before: what is still to come, and what is over. */
export function outOfTime(world: World, was: World): { readonly coming: readonly string[]; readonly over: readonly string[] } {
  const newly = (f: (w: World, id: Id) => string | null): string[] => uniq([...was.facts, ...was.ghosts].filter((f) => f.p === 'kind' && BODY_KINDS.includes(String(f.o))).map((f) => f.s)).flatMap((id) => { const says = f(world, id); return says !== null && f(was, id) === null ? [says] : []; });
  return { coming: newly(toCome), over: newly(isOver) };
}
/** Why something is not to be found in a place, and what to do about it: nothing goes by that; it is not there in this year; it is in another place, and which; it is only perhaps there; or it is here no more. */
export function notHere(world: World, place: Place, id: Id, gone: boolean): string {
  const coming = toCome(world, id); if (coming !== null) return `${coming} Come back in that year, or say that it is a later year now.`;
  const kind = world.get(id, 'kind'), name = cap(world.text(id, 'name', readable(id))), over = isOver(world, id);
  // Drawn there, or told of, and nobody says that it is so.
  const ghost = place.sites.find((x) => x.id === id && x.m !== 'Asserted'), told = kind === undefined ? world.ghosts.filter((f) => f.s === id) : [], m = ghost?.m ?? (told.find((f) => f.p === 'kind') ?? told[0])?.m;
  if (m !== undefined && !gone && over === null) {
    const word = told.find((f) => f.p === 'name')?.o, called = cap(ghost && ghost.name !== id ? ghost.name : typeof word === 'string' ? word : name);
    return m === 'Counterfactual' ? `${called} is not there: it is told here that it never was. Choose something else you see.` : `${called} is only perhaps there: nobody has said that it is so. Say so yourself, and it stands there for anybody to go to.`;
  }
  if (kind === undefined && world.get(id, 'form') === undefined) return `Nothing here goes by ${id.slice(0, 60)}. Choose something you see.`;
  if (gone) return `${name} was here, and is gone. Choose something you see.`;
  if (over !== null) return `${over} Walk here in an earlier year to ${kind === 'person' ? `meet ${pronounOf(world, id)[1]}` : 'find it'}.`;
  if (kind !== 'place' && !BODY_KINDS.includes(String(kind ?? 'thing'))) return `${name} is not something one can walk up to. Choose something you see.`;
  // Whoever kept a walk with it in their hands has it still.
  const hand = world.facts.find((f) => f.p === 'carrying' && idOf(f.o) === id && !place.beings.some((b) => b.id === f.s))?.s;
  if (hand !== undefined) return `${name} is not here. ${world.text(hand, 'name', 'Somebody')} walked here before you and took ${severalOf(String(kind ?? ''), name) ? 'them' : 'it'} away. In the universe that this one was begun from it may still be here.`;
  const at = placeOf(world, id); if (at === place.id) return kind === 'place' ? `You are in ${name}. Choose something in it.` : `${name} ${severalOf(String(kind ?? ''), name) ? 'are' : 'is'} not to be seen from here. Look for ${severalOf(String(kind ?? ''), name) ? 'them' : kind === 'person' || world.text(id, 'pronoun', '') !== '' ? pronounOf(world, id)[1] : 'it'} nearer by.`;
  if (at === null) return `Nobody has said where ${name} is. Say what place it is within, and it is there.`;
  const way = wayTo(place, world, at), where = world.text(at, 'name', readable(at));
  return `${kind === 'place' ? `${name} is another place` : `${name} is in ${where.replace(/^The /, 'the ')}, and not here`}. ${way ? `Take the way out that is called “${way.name.replace(/[.\s]+$/, '')}”.` : 'No way leads there from here.'}`;
}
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

/** The way out that a step begins with, as something to do. A sign says "Up the cart track", or is the name of a place, or has words of its own that are quoted. */
function goBy(way: Place['exits'][number], world: World): string {
  const name = way.name.replace(/[.\s]+$/, ''); return isWay(name) ? name : world.text(way.to, 'name', '') === way.name ? `Go to ${name.replace(/^(?:The|An?) (?=\S)/, (x) => x.toLowerCase())}` : `Go by “${name}”`;
}
/** What settling it is about, for something told two ways that has no body here: only a stone stands for it. */
export function settling(p: Pick<Paradox, 'about' | 'says'>, world: World): string {
  if (p.about === undefined) return 'Settle what is told two ways here'; const name = world.text(p.about, 'name', readable(p.about)).replace(/^(?:The|An?) (?=\S)/, (x) => x.toLowerCase());
  return / is said to have happened in both /.test(p.says) ? `Settle when ${name} was` : `Settle what is told two ways of ${name}`;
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

  /** Stories that go on in another place, to which there is no way from here but through a rift, or none. */
  const apart = new Set<Id>();
  for (const t of threads(world)) {
    const lost = did.includes(mark(t, 'lost')), done = did.includes(mark(t, 'done'));
    let waiting = false, there: Id | null = null;
    const steps = t.steps.map((s, i) => {
      there = over(s) ?? there;
      // A spot in another place is no spot in this one: from here, what is pointed at is the way over there, and the line starts with it.
      const far = there !== null && there !== place.id ? wayTo(place, world, there) ?? null : undefined;
      const about = far === undefined ? s.done?.flatMap(named).find((id) => spot(id) !== undefined && id !== who) : undefined, ok = done || (s.done ? did.includes(mark(t, i + 1)) : !waiting);
      if (!ok) { if (!waiting && (far === null || far?.by !== undefined)) apart.add(t.id); waiting = true; }
      return { text: `${far ? `${goBy(far, world)}. ` : ''}${plain((ok ? undefined : lineFor(s.instead, bindOf(who, place.id), scene)) ?? s.text, scene)}`, done: ok, ...placed(far === undefined ? where(s.at) ?? (about === undefined ? undefined : spot(about)) : far?.at), about: found(s.at) ?? about };
    });
    const next = steps.find((s) => !s.done);
    if (done || lost) for (const s of t.steps) for (const id of [...(s.done?.flatMap(named) ?? []), ...(isRef(s.at) ? [s.at.ref] : [])]) met.add(id);
    (done || lost ? closed : out).push({
      id: t.id, title: t.name, why: lost && t.lost ? plain(t.lost.says, scene) : plain(t.why, scene), from: 'thread', done: done || lost,
      ...(next?.about === undefined ? {} : { about: next.about }), ...placed(next?.at), steps: steps.map(({ about: _, ...s }) => s),
    });
  }
  // The one that is under way before the ones that are not, and a newcomer's first before either. But where one can do nothing for a story, one that can be gone on with leads.
  const order = going(world, did).map((t) => t.id);
  out.sort((a, b) => Number(apart.has(a.id)) - Number(apart.has(b.id)) || order.indexOf(a.id) - order.indexOf(b.id));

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
    if (body && at) out.push({ id: `paradox:${p.id}`, title: `Two accounts of ${body.params['mark-of'] === undefined ? scene.name(body.id) : 'one thing'}`, why: p.says, from: 'paradox', about: body.id, at, done: false, steps: [{ text: `Look closely at ${body.params['mark-of'] === undefined ? scene.name(body.id) : MARKER}`, done: did.includes(`look:${body.id}`), at }, { text: body.params['mark-of'] === undefined ? 'Stand behind one account, or settle it' : settling(p, world), done: false, at }] });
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
/** A step that is done by holding a moment, by crossing or by settling is done alone: each of these takes whoever does it out of a walk with others. */
const LONE = /^(?:hold|held|cross|settled?|converge|vouch-(?:elsewhere|both|together))[:-]/;
const lone = (c: Cond): boolean => ('any' in c ? c.any.some(lone) : !('not' in c) && isTriple(c) && c[1] === 'did' && typeof c[2] === 'string' && LONE.test(c[2]));
/**
 * What those who walk together can do that one alone could not: give a thing the names it is short of, and go over it. `need` is how many names a thing has to have before it
 * bears anybody, `count` how many it has, and `sworn` how long ago one of them gave it theirs. It comes before a story whose next step nobody can take in company, and after one that goes on.
 * Where there is nothing of the kind, such a story says that it waits, and does not send anybody out of the walk by itself.
 */
export function company(who: Id, scene: Scene, place: Place, world: World, quests: readonly Quest[], names: { readonly absent: ReadonlySet<Id>; readonly need: number; readonly count: (id: Id) => number; readonly sworn: (id: Id) => number | null; /** Whether all have been over it since then. */ readonly been: (id: Id, ago: number) => { readonly yes: boolean; readonly now: () => void }; readonly free: (id: Id) => boolean }): readonly Quest[] {
  const { state } = scene, all = state.beings.filter((b) => b.id === who || (b.id.startsWith(WALKER) && !names.absent.has(b.id))), me = all.find((b) => b.id === who), others = all.filter((b) => b !== me).map((b) => scene.name(b.id)), { need } = names;
  if (!me || others.length === 0 || need < 1) return quests;
  const lead = quests.find((x) => !x.done), t = lead?.from === 'thread' ? threads(world).find((x) => x.id === lead.id) : undefined, step = t?.steps[lead?.steps.findIndex((s) => !s.done) ?? -1], stuck = step?.done?.some(lone) ?? false;
  const found = place.sites.filter((s) => !s.side?.out && state.things[s.id] !== undefined && FORM.get(s.form)?.foot === 'deck').flatMap((s): { readonly q: Quest; readonly short: number }[] => {
    const had = names.count(s.id), short = need - had, name = scene.name(s.id), by1 = new Set(scene.values(s.id, 'vouched').map(idOf)), can = all.filter((b) => !by1.has(b.id) && names.free(b.id));
    const o = outline(s), long = o.hd >= o.hw, half = (long ? o.hd : o.hw) + 1500, end = (l: number): readonly [number, number] => toWorld(o, long ? 0 : l, long ? l : 0), ends = [end(-half), end(half)] as const;
    const from = ends.map(([x, z]) => (x - place.start[0]) ** 2 + (z - place.start[2]) ** 2), [near, far] = (from[0] as number) <= (from[1] as number) ? ends : [ends[1], ends[0]], at = ([x, z]: readonly [number, number]): V3 => [Math.round(x), heightAt(place.ground, Math.round(x), Math.round(z)), Math.round(z)];
    // Along it, from the near end to the far one.
    const [dx, dz] = [far[0] - near[0], far[1] - near[1]], beyond = (b: { readonly x: number; readonly z: number }): boolean => ((b.x - near[0]) * dx + (b.z - near[1]) * dz) / (dx * dx + dz * dz) > 0.9, since = names.sworn(s.id), given = by1.has(who);
    const back = all.filter((b) => b !== me && !beyond(b)).map((b) => scene.name(b.id)), mine = beyond(me);
    const over = { text: mine && back.length > 0 ? `You are over. Wait here for ${listed(back)}` : `${cap(name)} holds now. Go over it, ${others.length === 1 ? 'both' : 'all'} of you`, done: mine && back.length === 0, ...(mine ? {} : { at: at(far) }) }, title = `Over ${name}, together`, why = `It holds nobody until ${need} stand behind it, and there are ${all.length} of you.`;
    // Once all have been over, that is done, wherever they go from there.
    if (short <= 0 && since !== null && over.done) names.been(s.id, since).now();
    if (short <= 0) return since !== null && since < 1800 && !over.done && !names.been(s.id, since).yes ? [{ short: 0, q: { id: `company:${s.id}`, title, why, from: 'company', about: s.id, ...(over.at ? { at: over.at } : {}), done: false, steps: [{ text: `Stand behind ${name}`, done: true }, over] } }] : [];
    if (can.length < short) return [];
    const has = had === 0 ? 'nobody behind it' : `${had} ${had === 1 ? 'name' : 'names'} of ${need}`, more = can.length > short ? short === 1 ? 'one of you' : `${short} of you` : can.length === 1 ? '' : 'each of you';
    const text = given || !can.includes(me) ? `Your name is on ${name}. Wait for ${others.length === 1 ? others[0] : 'the others'} to stand behind it too` : `Stand behind ${name}${more === '' ? '' : `, ${more}`}. It has ${has}, and it will not hold anybody until it has ${need}`;
    return [{ short, q: { id: `company:${s.id}`, title, why, from: 'company', about: s.id, at: at(near), done: false, steps: [{ text, done: false, at: at(near) }, { ...over, done: false }] } }];
  });
  // What the story speaks of first, and then what is short of the fewest.
  found.sort((a, b) => Number(b.q.about === lead?.about) - Number(a.q.about === lead?.about) || a.short - b.short || by(a.q.id, b.q.id));
  const alone: Quest | null = stuck && lead ? { id: 'company:alone', title: lead.title, why: 'You are not alone here, and what it asks for next takes whoever does it into a world of their own.', from: 'company', done: false, steps: [{ text: `“${lead.title}” goes on when each of you walks alone again. Until then, look about together`, done: false }] } : null;
  // Another story that has a step for those who are together goes on meanwhile, and the one that waits is said after it.
  const other = found.length > 0 || !alone ? undefined : quests.find((x) => { const n = x.steps.findIndex((s) => !s.done), s = x.from === 'thread' && x !== lead ? threads(world).find((y) => y.id === x.id)?.steps[n] : undefined; return !x.done && s?.done !== undefined && s.done !== null && !s.done.some(lone) && (x.steps[n]?.at ?? x.at) !== undefined; });
  if (other && alone) return [other, alone, ...quests.filter((x) => x !== other)];
  const q = found[0]?.q ?? alone; if (!q) return quests;
  const after = stuck || lead?.from !== 'thread' ? 0 : quests.indexOf(lead) + 1; return [...quests.slice(0, after), q, ...quests.slice(after)];
}
/** The one line at the top of the screen, and where it points. */
export function nowLine(qs: readonly Quest[]): { readonly text: string; readonly at?: readonly [number, number, number]; readonly on?: Id } {
  const q = qs.find((x) => !x.done), next = q?.steps.find((s) => !s.done);
  if (!q || !next) return { text: 'Nothing here is waiting for you. Walk on, or say something about this place that nobody has said.' };
  const at = next.at ?? q.at;
  return { text: `${cap(next.text)}${/[.!?]$/.test(next.text) ? '' : '.'}`, ...(at ? { at } : {}), ...(q.about === undefined ? {} : { on: q.about }) };
}
