/**
 * The rules desk: a deed, a law or a thread as a sentence with holes in it, so that making a game's rules never means writing marks.
 *
 * The first half is plain reading and writing and touches no page. A list of patterns or effects is read into lines; a line is a shape and what is in its
 * holes; and a line is only believed when it writes back exactly what was read. Whatever no shape can hold stays as the marks it was, in its place, so
 * nothing is ever lost by being opened here. The second half is the desk itself, laid as a page of the Codex.
 */
import { Refusal, by, canonical, uniq } from '../src/bytes.js';
import { DONE_TO, MODAL, an, clock, duration, joining, metres, num, odds, root, verbal, yesNo } from '../src/codex.js';
import { idOf, plain, readConds, readDeeds, readEffects, satisfy } from '../src/deeds.js';
import type { Field } from '../src/deeds.js';
import type { Landed } from '../src/engine.js';
import { mark, threads } from '../src/quests.js';
import { apart, supposing, trial } from '../src/replay.js';
import { createSim } from '../src/sim.js';
import type { Store } from '../src/store.js';
import type { Dials, Fact, Id, Op, Place, Trial, UniverseId, V3, Val, View, World } from '../src/types.js';
import { BODY_KINDS, FORM, FORMS, LIMITS, PREDICATES, P_SHAPE, STUFF, TICKS, WORLD, isRef } from '../src/vocab.js';
import type { App } from './app.js';
import type { Child } from './ui.js';

// ── a rule, taken apart ─────────────────────────────────────────────────────────────────

export type Kind = 'deed' | 'law' | 'thread';
/** What is in the holes, by name. Undefined: nobody has said yet. */
type At = Readonly<Record<string, Val | undefined>>;
export interface Line { readonly shape: string; readonly not?: boolean; readonly at: At; /** Lines inside the line: what somebody wants, what may happen. */ readonly in?: Readonly<Record<string, List | undefined>> }
/** `bare`: it was one pattern standing alone, and goes back so. */
export interface List { readonly lines: readonly Line[]; readonly bare?: boolean }
export interface Step { readonly says?: string; readonly at?: Val; /** Absent: it is read, and not waited for. */ readonly done?: List; /** It was words and nothing else. */ readonly bare?: boolean; readonly more?: Readonly<Record<string, Val>> }
export interface Lost { readonly when?: List; readonly then?: List; readonly says?: string; readonly more?: Readonly<Record<string, Val>> }
export interface Rule {
  readonly kind: Kind;
  /** Absent: it is not in the history yet. */
  readonly id?: Id;
  /** The parts that are one word, one number or some words. */
  readonly at: At;
  readonly lists: Readonly<Record<string, List | undefined>>;
  readonly steps?: readonly Step[];
  readonly lost?: Lost;
  /** Parts that no sentence here can hold, as they were written. */
  readonly raw: Readonly<Record<string, Val>>;
}
/** Where a list stands: `does`; `does 3 that`; `step 2 done`; `lost then`. */
export type Path = readonly (string | number)[];

/** The claims each kind of rule is made of. Whatever else is said of it is not the desk's, and is left alone. */
export const PARTS: Readonly<Record<Kind, readonly string[]>> = {
  deed: ['name', 'says', 'on', 'needs-that', 'costs', 'costless-because', 'does', 'takes', 'reach', 'by', 'refuses'],
  law: ['name', 'says', 'each', 'every', 'on', 'needs-that', 'costs', 'costless-because', 'does', 'by', 'broken'],
  thread: ['name', 'says', 'stakes', 'step', 'after', 'lost', 'first'],
};
const CONDS: ReadonlySet<string> = new Set(['on', 'needs-that']), ENDS: ReadonlySet<string> = new Set(['costs', 'does', 'after']);

type Fields = Readonly<Record<string, Val>>;
const mapOf = (v: Val | undefined): Fields | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Fields : null);
const listOf = (v: Val | undefined): readonly Val[] | null => (Array.isArray(v) ? v as readonly Val[] : null);
const isVar = (v: Val | undefined): v is string => typeof v === 'string' && v.startsWith('?');
const same = (a: Val | undefined, b: Val | undefined): boolean => a === b || (a !== undefined && b !== undefined && canonical(a) === canonical(b));
const without = (m: Fields, ks: readonly string[]): Fields | undefined => { const l = Object.entries(m).filter(([k]) => !ks.includes(k)); return l.length > 0 ? Object.fromEntries(l) : undefined; };
/** A set of named fields with nothing left out: what was never said is not written. */
const fields = (m: Readonly<Record<string, Val | undefined>>): Val => Object.fromEntries(Object.entries(m).filter((x): x is [string, Val] => x[1] !== undefined));

type Got = { readonly at: At; readonly in?: Line['in']; /** It took the next one as well. */ readonly two?: true };
interface Shape {
  /** What comes of it, and not what has to be so. */
  readonly end: boolean;
  read(v: Val, next?: Val): Got | null;
  marks(at: Readonly<Record<string, Val>>, inside: Readonly<Record<string, List | undefined>>): readonly Val[];
  /** Its holes in the order they are asked after. */
  readonly asks: readonly string[];
  /** Those of them that may be left empty. */
  readonly may?: readonly string[];
}
type T3 = readonly [s: string, p: string, o: Val];
const three = (v: Val | undefined): T3 | null => { const l = listOf(v); return l && l.length === 3 && typeof l[0] === 'string' && typeof l[1] === 'string' ? l as unknown as T3 : null; };
/** What stands under one name, when that is the only name there. */
const only = (v: Val, k: string): Val | undefined => { const m = mapOf(v); return m && Object.keys(m).length === 1 ? m[k] : undefined; };
/** The ways something can be of a sort. */
const SORTS: readonly string[] = ['form', 'kind', 'stuff'];
const need = (asks: string, read: Shape['read'], marks: Shape['marks'], may?: string): Shape => ({ end: false, read, marks, asks: asks.split(' ').filter(Boolean), ...(may ? { may: may.split(' ') } : {}) });
const ends = (asks: string, read: Shape['read'], marks: Shape['marks'], may?: string): Shape => ({ ...need(asks, read, marks, may), end: true });
const fact = (p: string, asks = 's o'): Shape => need(asks, (v) => { const t = three(v); return t && t[1] === p ? { at: { s: t[0], o: t[2] } } : null; }, (a) => [[a['s']!, p, a['o']!]]);
const does3 = (k: 'set' | 'also', p: string): Shape => ends('s o', (v) => { const t = three(only(v, k)); return t && t[1] === p ? { at: { s: t[0], o: t[2] } } : null; }, (a) => [{ [k]: [a['s']!, p, a['o']!] }]);
/** Told whole or not at all: something somebody comes to want, or to say. */
const told = (p: string, words: string, inner: string, extra: string): Shape => ends(`s ${words}`, (v) => {
  const t = three(only(v, 'also')), m = mapOf(t?.[2]);
  if (!t || t[1] !== p || !m || without(m, [words, inner, extra])) return null;
  const l = m[inner] === undefined ? undefined : readList(m[inner]!, false);
  return l === null ? null : { at: { s: t[0], [words]: m[words], [extra]: m[extra] }, in: { [inner]: l } };
}, (a, i) => [{ also: [a['s']!, p, fields({ [words]: a[words], [extra]: a[extra], [inner]: i[inner] === undefined ? undefined : writeList(i[inner]!) })] }], words);

/** In the order they are tried. The last of each half holds whatever the ones before it were too particular for. */
export const SHAPES: Readonly<Record<string, Shape>> = {
  // Two patterns that are one thing to say: you are carrying something, and it is a jar.
  hand: need('what', (v, next) => { const t = three(v), n = three(next); return t && n && t[1] === 'carrying' && isVar(t[2]) && !['?me', '?it', '?place'].includes(t[2]) && n[0] === t[2] && SORTS.includes(n[1]) && typeof n[2] === 'string' && !isVar(n[2]) ? { at: { s: t[0], v: t[2], by: n[1], what: n[2] }, two: true } : null; },
    (a) => [[a['s']!, 'carrying', a['v']!], [a['v']!, a['by']!, a['what']!]]),
  carry: fact('carrying'),
  state: fact('state'),
  sort: need('s what', (v) => { const t = three(v); return t && SORTS.includes(t[1]) && typeof t[2] === 'string' && !isVar(t[2]) ? { at: { s: t[0], by: t[1], what: t[2] } } : null; }, (a) => [[a['s']!, a['by']!, a['what']!]]),
  stands: fact('vouched', 'o s'),
  did: need('deed to', (v) => { const t = three(v); return t && t[1] === 'did' && typeof t[2] === 'string' ? { at: { s: t[0], deed: t[2] } } : null; }, (a) => [[a['s']!, 'did', a['to'] === undefined ? a['deed']! : `${String(a['deed'])}:${String(a['to'])}`]], 'to'),
  count: need('s p n', (v) => { const l = three(only(v, 'atLeast')), m = three(only(v, 'atMost')), t = l ?? m; return t && typeof t[2] === 'number' ? { at: { s: t[0], p: t[1], n: t[2], how: l ? 'atLeast' : 'atMost' } } : null; }, (a) => [{ [String(a['how'])]: [a['s']!, a['p']!, a['n']!] }]),
  near: need('a b m', (v) => { const l = listOf(only(v, 'near')); return l && l.length === 3 && typeof l[0] === 'string' && typeof l[1] === 'string' && typeof l[2] === 'number' ? { at: { a: l[0], b: l[1], m: l[2] } } : null; }, (a) => [{ near: [a['a']!, a['b']!, a['m']!] }]),
  has: need('what', (v) => { const x = only(v, 'has'); return typeof x === 'string' ? { at: { what: x } } : null; }, (a) => [{ has: a['what']! }]),
  same: need('a b', (v) => { const l = listOf(only(v, 'same')); return l && l.length === 2 && l.every((x) => typeof x === 'string') ? { at: { a: l[0], b: l[1] } } : null; }, (a) => [{ same: [a['a']!, a['b']!] }]),
  roof: need('s', (v) => { const x = only(v, 'sheltered'); return typeof x === 'string' ? { at: { s: x } } : null; }, (a) => [{ sheltered: a['s']! }]),
  hour: need('from', (v) => { const l = listOf(only(v, 'hour')); return l && l.length === 2 && l.every((x) => typeof x === 'number') ? { at: { from: l[0], to: l[1] } } : null; }, (a) => [{ hour: [a['from']!, a['to']!] }]),
  tide: need('o', (v) => { const x = only(v, 'tide'); return x === 'high' || x === 'low' ? { at: { o: x } } : null; }, (a) => [{ tide: a['o']! }]),
  any: need('', (v) => { const l = listOf(only(v, 'any')); return l && l.length > 0 ? { at: {}, in: { of: { lines: l.map((x) => readLine(x, undefined, false).line) } } } : null; }, (_, i) => [{ any: i['of']!.lines.flatMap(writeLine) }]),
  said: need('s p o', (v) => { const t = three(v); return t ? { at: { s: t[0], p: t[1], o: t[2] } } : null; }, (a) => [[a['s']!, a['p']!, a['o']!]]),

  become: does3('set', 'state'),
  // The hour is something the place has.
  later: ends('n', (v) => { const t = three(only(v, 'add')); return t && t[0] === '?place' && t[1] === 'hour' && typeof t[2] === 'number' ? { at: { n: t[2] } } : null; }, (a) => [{ add: ['?place', 'hour', a['n']!] }]),
  strikes: ends('h', (v) => { const t = three(only(v, 'set')); return t && t[0] === '?place' && t[1] === 'hour' && typeof t[2] === 'number' ? { at: { h: t[2] } } : null; }, (a) => [{ set: ['?place', 'hour', a['h']!] }]),
  set: ends('s p o', (v) => { const t = three(only(v, 'set')); return t ? { at: { s: t[0], p: t[1], o: t[2] } } : null; }, (a) => [{ set: [a['s']!, a['p']!, a['o']!] }]),
  swear: { ...does3('also', 'vouched'), asks: ['o', 's'] },
  owes: ends('s o as', (v) => { const t = three(only(v, 'also')), m = mapOf(t?.[2]); return t && t[1] === 'owes' && (typeof t[2] === 'string' || (isRef(m ?? undefined) && !without(m!, ['ref', 'as']))) ? { at: { s: t[0], o: typeof t[2] === 'string' ? t[2] : { ref: m!['ref'] as string }, as: m?.['as'] } } : null; }, (a) => [{ also: [a['s']!, 'owes', a['as'] !== undefined && isRef(a['o']) ? { ...a['o'], as: a['as'] } : a['o']!] }], 'as'),
  wants: told('wants', 'says', 'that', 'strength'),
  tells: told('tells', 'text', 'when', 'once'),
  also: ends('s p o', (v) => { const t = three(only(v, 'also')); return t ? { at: { s: t[0], p: t[1], o: t[2] } } : null; }, (a) => [{ also: [a['s']!, a['p']!, a['o']!] }]),
  lose: ends('s p', (v) => { const l = listOf(only(v, 'drop')); return l && (l.length === 2 || l.length === 3) && typeof l[0] === 'string' && typeof l[1] === 'string' ? { at: { s: l[0], p: l[1], o: l[2] } } : null; }, (a) => [{ drop: a['o'] === undefined ? [a['s']!, a['p']!] : [a['s']!, a['p']!, a['o']] }]),
  add: ends('s p n', (v) => { const t = three(only(v, 'add')); return t && typeof t[2] === 'number' ? { at: { s: t[0], p: t[1], n: t[2] } } : null; }, (a) => [{ add: [a['s']!, a['p']!, a['n']!] }]),
  take: ends('o', (v) => { const x = only(v, 'take'); return typeof x === 'string' ? { at: { o: x } } : null; }, (a) => [{ take: a['o']! }]),
  give: ends('o to', (v) => { const l = listOf(only(v, 'give')); return l && l.length === 2 && l.every((x) => typeof x === 'string') ? { at: { o: l[0], to: l[1] } } : null; }, (a) => [{ give: [a['o']!, a['to']!] }]),
  gone: ends('o', (v) => { const x = only(v, 'gone'); return typeof x === 'string' ? { at: { o: x } } : null; }, (a) => [{ gone: a['o']! }]),
  make: ends('form name stuff', (v) => { const m = mapOf(only(v, 'make')); return m && typeof m['id'] === 'string' && !without(m, ['id', 'kind', 'form', 'name', 'stuff']) ? { at: { ...m } } : null; }, (a) => [{ make: fields(a) }], 'form name stuff'),
  heard: ends('text', (v) => { const x = only(v, 'say'); return typeof x === 'string' ? { at: { text: x } } : null; }, (a) => [{ say: a['text']! }]),
  chance: ends('n', (v) => {
    const m = mapOf(only(v, 'chance')); if (!m || typeof m['in1000'] !== 'number' || m['then'] === undefined || without(m, ['in1000', 'then', 'else'])) return null;
    const a = readList(m['then'], true), b = m['else'] === undefined ? undefined : readList(m['else'], true);
    return a && b !== null ? { at: { n: m['in1000'] }, in: { then: a, else: b } } : null;
  }, (a, i) => [{ chance: fields({ in1000: a['n'], then: writeList(i['then'] ?? { lines: [] }), else: i['else'] === undefined ? undefined : writeList(i['else']) }) }]),
};
const NEEDS = Object.entries(SHAPES).filter(([, s]) => !s.end), COMES = Object.entries(SHAPES).filter(([, s]) => s.end);

function readLine(v: Val, next: Val | undefined, end: boolean): { readonly line: Line; readonly took: number } {
  const opposite = end ? undefined : only(v, 'not');
  if (opposite !== undefined) { const { line } = readLine(opposite, undefined, false); if (line.shape !== 'marks' && !line.not) return { line: { ...line, not: true }, took: 1 }; }
  else for (const [shape, s] of end ? COMES : NEEDS) {
    const got = s.read(v, next); if (!got) continue;
    const line: Line = { shape, at: got.at, ...(got.in ? { in: got.in } : {}) }, back = writeLine(line), was = got.two ? [v, next!] : [v];
    if (same(back, was)) return { line, took: was.length };
  }
  return { line: { shape: 'marks', at: { v } }, took: 1 };
}
export function writeLine(l: Line): readonly Val[] {
  if (l.shape === 'marks') return [l.at['v']!];
  const out = SHAPES[l.shape]!.marks(l.at as Readonly<Record<string, Val>>, l.in ?? {});
  return l.not ? out.map((x) => ({ not: x })) : out;
}
/** Null when it is neither a pattern nor a list of them. */
export function readList(v: Val, end: boolean): List | null {
  const l = listOf(v), bare = !l || (!end && three(v) !== null);
  if (bare) return mapOf(v) || (!end && three(v)) ? { lines: [readLine(v, undefined, end).line], bare: true } : null;
  const lines: Line[] = [];
  for (let i = 0; i < l.length;) { const { line, took } = readLine(l[i]!, l[i + 1], end); lines.push(line); i += took; }
  return { lines };
}
export function writeList(l: List): Val { const out = l.lines.flatMap(writeLine); return l.bare && out.length === 1 ? out[0]! : out; }

/** Takes a rule apart. `get` gives what is said of it now, question by question. */
export function openRule(kind: Kind, get: (p: string) => Val | undefined, id?: Id): Rule {
  const at: Record<string, Val | undefined> = {}, lists: Record<string, List | undefined> = {}, raw: Record<string, Val> = {}; let steps: readonly Step[] | undefined, lost: Lost | undefined;
  for (const p of PARTS[kind]) {
    const v = get(p); if (v === undefined) continue;
    if (CONDS.has(p) || ENDS.has(p)) { const l = readList(v, ENDS.has(p)); if (l && same(writeList(l), v)) lists[p] = l; else raw[p] = v; }
    else if (p === 'step') { steps = listOf(v)?.map(readStep); if (!steps || !same(steps.map(writeStep), v)) { steps = undefined; raw[p] = v; } }
    else if (p === 'lost') { lost = readLost(v); if (!lost || !same(writeLost(lost), v)) { lost = undefined; raw[p] = v; } }
    else at[p] = v;
  }
  return { kind, ...(id === undefined ? {} : { id }), at, lists, ...(steps ? { steps } : {}), ...(lost ? { lost } : {}), raw };
}
function readStep(v: Val): Step {
  if (typeof v === 'string') return { says: v, bare: true };
  const m = mapOf(v) ?? {}, done = m['done'] === undefined ? undefined : readList(m['done'], false) ?? undefined, more = without(m, ['text', 'at', ...(done ? ['done'] : [])]);
  return { ...(typeof m['text'] === 'string' ? { says: m['text'] } : {}), ...(m['at'] === undefined ? {} : { at: m['at'] }), ...(done ? { done } : {}), ...(more ? { more } : {}) };
}
function writeStep(s: Step): Val {
  if (s.bare && s.at === undefined && !s.done && !s.more) return s.says ?? '';
  return fields({ ...s.more, text: s.says, done: s.done && writeList(s.done), at: s.at });
}
function readLost(v: Val): Lost | undefined {
  const m = mapOf(v); if (!m) return undefined;
  const when = m['when'] === undefined ? undefined : readList(m['when'], false) ?? undefined, then = m['then'] === undefined ? undefined : readList(m['then'], true) ?? undefined, more = without(m, ['says', ...(when ? ['when'] : []), ...(then ? ['then'] : [])]);
  return { ...(when ? { when } : {}), ...(then ? { then } : {}), ...(typeof m['says'] === 'string' ? { says: m['says'] } : {}), ...(more ? { more } : {}) };
}
const writeLost = (l: Lost): Val => fields({ ...l.more, when: l.when && writeList(l.when), then: l.then && writeList(l.then), says: l.says });

/** The rule put together again: what it says to each question it answers. */
export function marksOf(r: Rule): Readonly<Record<string, Val>> {
  const out: Record<string, Val> = {}, put = (p: string, v: Val | undefined): void => { if (v !== undefined) out[p] = v; };
  for (const p of PARTS[r.kind]) put(p, r.raw[p] ?? (p === 'step' ? r.steps?.map(writeStep) : p === 'lost' ? r.lost && writeLost(r.lost) : CONDS.has(p) || ENDS.has(p) ? r.lists[p] && writeList(r.lists[p]) : r.at[p]));
  return out;
}
export const kindOf = (world: Pick<World, 'text'>, id: Id): Kind | null => { const k = world.text(id, 'kind'); return k === 'deed' || k === 'law' || k === 'thread' ? k : null; };
/** A rule of a world as it stands there. */
export function ruleOf(world: World, id: Id): Rule | null { const k = kindOf(world, id); return k && openRule(k, (p) => world.get(id, p), id); }

// ── changing it ─────────────────────────────────────────────────────────────────────────

const inside = (l: List | undefined, path: Path, f: (l: List | undefined) => List | undefined): List | undefined => {
  if (path.length === 0) return f(l);
  const [i, sub, ...rest] = path;
  return l && { ...l, lines: l.lines.map((x, n) => (n === i ? { ...x, in: { ...x.in, [String(sub)]: inside(x.in?.[String(sub)], rest, f) } } : x)) };
};
/** The rule with one of its lists changed. A list with nothing left in it was never said. */
export function reshape(r: Rule, path: Path, f: (l: List) => List): Rule {
  const g = (l: List | undefined): List | undefined => { const now = f(l ?? { lines: [] }); return now.lines.length > 0 ? now : undefined; }, [head, a, ...rest] = path;
  if (head === 'step') return { ...r, steps: r.steps?.map((s, n) => (n === a ? { ...s, done: inside(s.done, rest.slice(1), g) } : s)) };
  if (head === 'lost') return { ...r, lost: { ...r.lost, [String(a)]: inside(r.lost?.[a as 'when' | 'then'], rest, g) } };
  return { ...r, lists: { ...r.lists, [String(head)]: inside(r.lists[String(head)], path.slice(1), g) } };
}
export function listAt(r: Rule, path: Path): List | undefined { let got: List | undefined; reshape(r, path, (l) => { got = l; return l; }); return got; }
/** Every line of a rule, in the order it is read, those inside other lines after the line they are in. */
export function linesOf(r: Rule): readonly Line[] {
  const down = (l: List | undefined): Line[] => (l?.lines ?? []).flatMap((x) => [x, ...Object.values(x.in ?? {}).flatMap(down)]);
  return [...['on', 'needs-that', 'costs', 'does'].flatMap((p) => down(r.lists[p])), ...(r.steps ?? []).flatMap((s) => down(s.done)), ...down(r.lists['after']), ...down(r.lost?.when), ...down(r.lost?.then)];
}
/** The first hole of a line that has to be filled and is not. */
export const gapIn = (l: Line): string | undefined => { const s = SHAPES[l.shape]; return s?.asks.find((k) => l.at[k] === undefined && !s.may?.includes(k)); };
/** Things that are not named and have to be told apart by what is said of them, in the order they turn up. */
export function varsOf(r: Rule): readonly string[] {
  const out: string[] = [], look = (v: Val | undefined): void => { if (isVar(v)) { if (!out.includes(v)) out.push(v); } else if (isRef(v)) look(v.ref); else if (typeof v === 'object' && v !== null) for (const x of Array.isArray(v) ? v as readonly Val[] : Object.values(v)) look(x as Val); };
  for (const l of linesOf(r)) { for (const v of Object.values(l.at)) look(v); if (l.shape === 'make') look('?made'); }
  return out.filter((v) => !['?me', '?it', '?place'].includes(v));
}

// ── in words ────────────────────────────────────────────────────────────────────────────

/** A stretch of a sentence, or a hole in it. */
export type Bit = string | { readonly hole: string; readonly text: string; readonly empty?: true };
/** What the desk has to ask a world to speak of what is in it. */
export interface Tongue { name(id: Id): string; known(id: Id): boolean }
export interface Talk {
  /** The one a slot is filled with, as it is spoken of in the middle of a sentence. */
  thing(v: Val | undefined): string | undefined;
  /** You, or anything else that takes a plain verb. */
  you(v: Val | undefined): boolean;
  readonly kind: Kind;
  readonly w: Tongue;
}
const NTH = ['something', 'something else', 'a third thing', 'a fourth thing', 'a fifth thing', 'a sixth thing'];
const spaced = (s: string): string => s.replace(/-/g, ' ');
const upper = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const NOUNS: Readonly<Record<string, string>> = { many: 'left', vouched: 'names behind it', bears: 'writing', carrying: 'load', owes: 'debts', within: 'place', wants: 'wishes', tells: 'things to say', did: 'things done', says: 'account', called: 'other name', member: 'people', state: 'state', form: 'shape', kind: 'kind', at: 'spot', word: 'number of names to give' };
/** What is asked about a thing, as the name of an answer. */
const asked = (p: string): string => (Object.hasOwn(NOUNS, p) ? NOUNS[p]! : PREDICATES.get(p)?.label ?? spaced(p));
/** The same, when there is one of them. */
const single = (words: string, n: number | undefined): string => (n !== 1 ? words : words === NOUNS['vouched'] ? 'name behind it' : /^[a-z]+[^s]s$/.test(words) ? words.slice(0, -1) : words);
export const flat = (bits: readonly Bit[]): string => bits.map((b) => (typeof b === 'string' ? b : b.text)).join('');

/** Things nobody has named are called after what is asked of them: "a jar" first, and from then on "the jar". */
export function talk(r: Rule, w: Tongue): Talk {
  const nouns = new Map<string, string>(), held = new Set<string>();
  for (const l of linesOf(r)) {
    if (l.not) continue;
    const s = l.shape === 'hand' ? l.at['v'] : l.shape === 'sort' ? l.at['s'] : undefined, what = l.at['what'];
    if (isVar(s) && l.at['by'] !== 'stuff' && typeof what === 'string' && (!nouns.has(s) || l.at['by'] === 'form')) nouns.set(s, spaced(what));
    if (l.shape === 'hand' && isVar(s)) held.add(s);
  }
  const loose = varsOf(r).filter((v) => !nouns.has(v) && v !== '?made');
  const named = (v: string): string => {
    if (v === '?place') return 'the place';
    if (v === '?made') return 'the new thing';
    const n = nouns.get(v), twins = n === undefined ? 0 : [...nouns.values()].filter((x) => x === n).length;
    if (n !== undefined) return twins > 1 && v !== '?it' ? (held.has(v) ? `the ${n} in your hand` : `the other ${n}`) : `the ${n}`;
    if (v === '?it') return 'it';
    if (v === '?who') return 'somebody';
    return /^\?[a-z]{3,}$/.test(v) && v !== '?other' ? `the ${v.slice(1)}` : NTH[loose.indexOf(v)] ?? 'something more';
  };
  return {
    kind: r.kind, w,
    you: (v) => v === '?me' && r.kind !== 'law',
    thing: (v) => {
      if (v === undefined) return undefined;
      // What a law does, it does to each thing by itself, so there you and it are one.
      if (isVar(v)) return v === '?me' ? (r.kind === 'law' ? named('?it') : 'you') : named(v);
      if (isRef(v)) return isVar(v.ref) ? named(v.ref) : w.name(v.ref);
      if (typeof v === 'string') return v === '' ? 'nothing' : w.known(v) ? w.name(v) : v;
      return typeof v === 'object' && v !== null ? 'something written in marks' : String(v);
    },
  };
}
/** What somebody has done, as it was written: which deed, and to what. */
export function splitDeed(s: string, w: Tongue): readonly [deed: string, to: string | undefined] {
  if (w.known(s)) return [s, undefined];
  for (let i = s.indexOf(':'); i > 0; i = s.indexOf(':', i + 1)) { const d = s.slice(0, i); if (Object.hasOwn(DONE, d) || w.known(d)) return [d, s.slice(i + 1)]; }
  return [s, undefined];
}
/** The engine's own deeds once they are done. The second word is what they are done to when nobody has said. */
const DONE: Readonly<Record<string, readonly [did: string, to?: string]>> = { look: ['looked closely at', 'thing'], talk: ['talked to', 'body'], vouch: ['stood behind', 'thing'], take: ['picked up', 'thing'], hold: ['held a moment'], cross: ['crossed over'], settle: ['settled a dispute'], converge: ['brought two histories together'], keep: ['kept what you did'] };

/** One line of a rule as a sentence with its holes marked. `at`: it stands where everything said is said of "it". */
export function phrase(l: Line, t: Talk, at: 'on' | '' = ''): readonly Bit[] {
  const a = l.at, no = !!l.not, hole = (k: string, text: string | undefined, ask = 'what?'): Bit => (text === undefined ? { hole: k, text: ask, empty: true } : { hole: k, text });
  const thing = (v: Val | undefined): string | undefined => (at === 'on' && v === '?it' ? 'it' : t.thing(v)), who = (k: string, ask = 'who or what?'): Bit => hole(k, thing(a[k]), ask);
  const you = t.you(a['s'] ?? a['a']), am = you ? 'are' : 'is', have = you ? 'have' : 'has', does = you ? 'do' : 'does', S = who('s');
  const whose = (): Bit => { const s = thing(a['s']); return hole('s', s === undefined ? undefined : s === 'you' ? 'your' : s === 'it' ? 'its' : /s$/.test(s) ? `${s}'` : `${s}'s`, 'whose?'); };
  const p = typeof a['p'] === 'string' ? a['p'] : undefined, words = p === undefined ? '' : asked(p), first = words.split(' ')[0] ?? '', tail = words.slice(first.length), O = (): Bit => hole('o', p === 'vouched' && a['o'] === undefined ? undefined : isVar(a['o']) && !['?me', '?it', '?place'].includes(a['o']) ? thing(a['o']) : thing(a['o']));
  const isVerb = p !== undefined && !Object.hasOwn(NOUNS, p) && verbal(first), isDone = p !== undefined && !Object.hasOwn(NOUNS, p) && DONE_TO.test(words), verb = you ? `${root(first)}${tail}` : words;
  const what = (): Bit => hole('what', typeof a['what'] !== 'string' ? undefined : a['by'] === 'stuff' ? `made of ${spaced(a['what'])}` : an(spaced(a['what'])), 'what sort of thing?');
  const n = typeof a['n'] === 'number' ? a['n'] : undefined;
  switch (l.shape) {
    case 'hand': return [S, ` ${have} `, what(), ` in ${you ? 'your hand' : 'hand'}`];
    case 'carry': return [S, ' ', hole('not', no ? `${does} not have` : have), ' ', who('o'), ` in ${you ? 'your hand' : 'hand'}`];
    case 'has': return ['you ', hole('not', no ? 'do not have' : 'have'), ' ', who('what'), ' in your hand'];
    case 'state': return [S, ' ', hole('not', no ? `${am} not` : am), ' ', hole('o', thing(a['o']), 'how?')];
    case 'sort': return [S, ' ', hole('not', no ? `${am} not` : am), ' ', what()];
    case 'stands': case 'swear': { const me = t.you(a['o']); return [who('o', 'who?'), ' ', l.shape === 'swear' ? (me ? 'stand' : 'stands') : hole('not', no ? `${me ? 'do' : 'does'} not stand` : me ? 'stand' : 'stands'), ' behind ', S, l.shape === 'swear' ? ' from then on' : '']; }
    case 'did': {
      const [deed, to] = typeof a['deed'] !== 'string' ? [undefined, undefined] : a['to'] === undefined ? splitDeed(a['deed'], t.w) : [a['deed'], String(a['to'])], own = deed !== undefined && Object.hasOwn(DONE, deed) ? DONE[deed] : undefined, step = /^(.+)\/(\d+|done|lost)$/.exec(deed ?? '');
      const name = own ? own[0] : step ? `${step[2] === 'done' ? 'finished' : step[2] === 'lost' ? 'lost' : `come to step ${step[2]!} of`} “${t.w.name(step[1]!)}”` : deed === undefined ? undefined : `done “${t.w.known(deed) ? t.w.name(deed) : spaced(deed)}”`;
      return [S, ' ', hole('not', no ? `${have} not` : have), ' ', hole('deed', name, 'done what?'), ...(own ? (own[1] === undefined ? [] : [' ', hole('to', to === undefined ? `${no ? 'any' : 'some'}${own[1]}` : t.thing(to))]) : step || deed === undefined ? [] : [' to ', hole('to', to === undefined ? (no ? 'anything' : 'something') : t.thing(to))])];
    }
    case 'count': { const least = (a['how'] === 'atLeast') !== no, how = no ? (least ? 'more than' : 'fewer than') : least ? 'at least' : 'no more than'; return [S, ` ${have} `, ...(n === 0 && !least && !no ? [hole('how', 'no')] : [hole('how', how), ' ', hole('n', n === undefined ? undefined : num(n), 'how many?')]), ' ', hole('p', p === undefined ? undefined : single(words, n), 'of what?')]; }
    case 'near': return [who('a'), ' ', hole('not', no ? `${am} not` : am), ' within ', hole('m', typeof a['m'] === 'number' ? metres(a['m']) : undefined, 'how far?'), ' of ', who('b')];
    case 'same': return [who('a'), ' ', hole('not', no ? `${am} not` : am), ' ', who('b'), ' and nothing else'].slice(0, no ? 5 : 6);
    case 'roof': return [S, ' ', hole('not', no ? `${am} not` : am), ' under a roof'];
    case 'hour': return ['the time ', hole('not', no ? 'is not' : 'is'), ' between ', hole('from', typeof a['from'] === 'number' ? clock(a['from'] / 1000) : undefined, 'when?'), ' and ', hole('to', typeof a['to'] === 'number' ? clock(a['to'] / 1000) : undefined, 'when?')];
    case 'tide': return ['the water ', hole('not', no ? 'is not' : 'is'), ' ', hole('o', thing(a['o']))];
    case 'any': return [hole('not', no ? 'none' : 'at least one'), ' of these is so:'];
    case 'said':
      if (p === undefined) return [whose(), ' ', hole('p', undefined, 'what about it?')];
      if (typeof a['o'] === 'boolean') return [S, ' ', hole('not', yesNo(p, a['o'] !== no, you, am).trim())];
      if (MODAL.test(first)) return [S, ' ', ...(no ? [hole('not', `${am} not one who`), ' '] : []), hole('p', words), ' ', O()];
      if (isVerb) return [S, no ? ` ${does} not ` : ' ', hole('p', no ? `${root(first)}${tail}` : verb), joining(tail), O()];
      if (isDone) return [S, ' ', hole('not', no ? `${have} not` : have), ' ', hole('p', words), ' ', O()];
      return [whose(), ' ', hole('p', words), ' ', hole('not', no ? 'is not' : 'is'), ' ', O()];
    case 'later': return ['the hour moves ', hole('way', n !== undefined && n < 0 ? 'back' : 'on'), ' by ', hole('n', n === undefined ? undefined : `${num(Math.abs(n))} ${Math.abs(n) === 1 ? 'hour' : 'hours'}`, 'how much?')];
    case 'strikes': return ['it is now ', hole('h', typeof a['h'] === 'number' ? clock(a['h'] / 24) : undefined, 'what time?')];
    case 'become': return [S, ` ${am} now `, hole('o', thing(a['o']), 'how?')];
    case 'set': case 'also': {
      const more = l.shape === 'also';
      if (p === undefined) return [whose(), ' ', hole('p', undefined, 'what about it?')];
      if (typeof a['o'] === 'boolean') return ['from then on ', S, ' ', hole('o', yesNo(p, a['o'], you, am).trim())];
      if (isVerb) return [S, more ? ' now also ' : ' now ', hole('p', verb), joining(tail), O()];
      if (isDone) return [S, ` ${have} now ${more ? 'also ' : ''}`, hole('p', words), ' ', O()];
      return more ? [O(), ' is added to ', whose(), ' ', hole('p', words)] : [whose(), ' ', hole('p', words), ' becomes ', O()];
    }
    case 'owes': return [S, you ? ' owe ' : ' owes ', who('o', 'whom?'), ', ', hole('as', typeof a['as'] === 'string' ? a['as'] : 'and nobody says for what')];
    case 'wants': return [S, you ? ' come to want something: “' : ' comes to want something: “', hole('says', typeof a['says'] === 'string' ? plain(a['says'], t.w) : undefined, 'in their own words?'), '”', ...(a['strength'] === undefined ? [] : [', ', hole('strength', `${num(Number(a['strength']))} in ten badly`)])];
    case 'tells': return [S, ` ${have} something new to say${a['once'] === true ? ', once' : ''}: “`, hole('text', typeof a['text'] === 'string' ? plain(a['text'], t.w) : undefined, 'what?'), '”'];
    case 'lose':
      if (p === 'vouched') return [hole('o', a['o'] === undefined ? 'everybody' : thing(a['o'])), t.you(a['o']) ? ' no longer stand behind ' : ' no longer stands behind ', S];
      if (p !== undefined && a['o'] === undefined) return isVerb || isDone ? [S, ' no longer ', hole('p', isVerb ? verb : `${have} ${words}`), ' ', hole('o', 'anything')] : [S, ` no longer ${have} any `, hole('p', words)];
      return p === undefined ? [whose(), ' ', hole('p', undefined, 'what about it?')] : isVerb || isDone ? [S, ' no longer ', hole('p', isVerb ? verb : `${have} ${words}`), joining(tail), O()] : [O(), ' is no longer ', whose(), ' ', hole('p', words)];
    case 'add': return [S, ' ', hole('way', n !== undefined && n < 0 ? (you ? 'lose' : 'loses') : you ? 'gain' : 'gains'), ' ', hole('n', n === undefined ? undefined : num(Math.abs(n)), 'how many?'), ' ', hole('p', p === undefined ? undefined : p === 'many' ? 'of what is left' : single(words, n === undefined ? n : Math.abs(n)), 'of what?')];
    case 'take': return ['you pick up ', who('o')];
    case 'give': return [who('o'), ' passes to ', who('to')];
    case 'gone': return [who('o'), ' is used up'];
    case 'make': return ['there is now ', hole('form', an(spaced(String(a['form'] ?? a['kind'] ?? 'thing')))), ...(a['stuff'] === undefined ? [] : [', made of ', hole('stuff', spaced(String(a['stuff'])))]), ', called ', hole('name', typeof a['name'] === 'string' ? `“${plain(a['name'], t.w)}”` : 'nothing in particular')];
    case 'heard': return ['this is heard: “', hole('text', typeof a['text'] === 'string' ? aloud(a['text'], t) : undefined, 'what words?'), '”'];
    case 'chance': return [hole('n', n === undefined ? undefined : odds(n), 'how often?'), ':'];
    default: return ['as it is written in marks: ', canonical(a['v']).slice(0, 300)];
  }
}
/** Words said aloud, with whoever they are about put in. */
const aloud = (s: string, t: Talk): string => upper(plain(s.replace(/\{it\}/g, t.thing('?it')!.replace(/^it$/, 'the thing')).replace(/\{me\}/g, t.thing('?me') ?? 'you'), t.w));

// ── whether it will do ──────────────────────────────────────────────────────────────────

const boundBy = (l: List | undefined): readonly string[] => (l?.lines ?? []).filter((x) => !x.not).flatMap((x) => [...Object.values(x.at).flatMap((v) => (isVar(v) ? [v] : [])), ...Object.values(x.in ?? {}).flatMap(boundBy)]);
const speaksOf = (l: List | undefined): readonly string[] => (l?.lines ?? []).flatMap((x) => [...Object.values(x.at).flatMap((v) => (isVar(v) ? [v] : [])), ...['then', 'else'].flatMap((k) => speaksOf(x.in?.[k]))]);

/** Why this cannot be let stand yet, and what to do about it; or null. */
export function wrongWith(r: Rule, w: Tongue): Refusal | null {
  const t = talk(r, w), name = r.at['name'], has = (p: string): boolean => (r.lists[p]?.lines.length ?? 0) > 0 || r.raw[p] !== undefined;
  if (typeof name !== 'string' || name.trim() === '') return new Refusal('needs-words', 'It has no name yet.', r.kind === 'deed' ? 'Say what somebody does, as you would on a button: Light the lamp.' : 'Give it one at the top.');
  for (const l of linesOf(r)) { const k = gapIn(l); if (k !== undefined) return new Refusal('unfinished', `A hole is still empty: ${flat(phrase(l, t)).replace(/([^?])$/, '$1.')}`, 'Tap it and say what goes there, or take the line out.'); }
  if (r.kind === 'thread') {
    if ((r.steps?.length ?? 0) === 0 && r.raw['step'] === undefined) return new Refusal('no-steps', 'It has no steps, so nobody can follow it.', 'Add the first thing somebody should do.');
    const mute = r.steps?.findIndex((s) => (s.says ?? '').trim() === '') ?? -1;
    if (mute >= 0) return new Refusal('unfinished', `Step ${mute + 1} says nothing.`, 'Say what somebody should do, or take the step out.');
    if (r.steps && !r.steps.some((s) => (s.done?.lines.length ?? 0) > 0 || s.more?.['done'] !== undefined)) return new Refusal('no-end', 'Nothing says when any step is done, so it can never be finished.', 'Say of one step at least when it is done.');
    if (r.at['stakes'] !== undefined && !has('after') && !r.lost && r.raw['lost'] === undefined) return new Refusal('nothing-at-stake', 'It says something is at stake, and nothing changes whether it is done or lost.', 'Say what changes when the last step is done, or how it can be lost.');
    const adrift = [...speaksOf(r.lists['after']), ...speaksOf(r.lost?.then).filter((v) => !boundBy(r.lost?.when).includes(v))].find((v) => !['?me', '?place', '?made'].includes(v));
    if (adrift !== undefined) return new Refusal('who-is-that', `When it is over something is to happen to ${t.thing(adrift) ?? 'something'}, and nothing says which one that is.`, 'Choose something that is here by its name.');
  } else {
    // A rule somebody wrote down as lore and nothing more may stay so.
    if (r.kind === 'deed' && r.id === undefined && !has('does') && !has('costs')) return new Refusal('nothing-comes', 'Nothing comes of it.', 'Say what is different once it is done.');
    if (r.kind === 'deed' && !has('costs') && String(r.at['costless-because'] ?? '').trim() === '') return new Refusal('costs-nothing', 'It costs nothing, and does not say why.', 'Give it a cost, or say why it is free.');
    const known = new Set(['?me', '?it', '?place', '?made', ...boundBy(r.lists['on']), ...boundBy(r.lists['needs-that'])]), adrift = r.raw['on'] === undefined && r.raw['needs-that'] === undefined ? [...speaksOf(r.lists['costs']), ...speaksOf(r.lists['does'])].find((v) => !known.has(v)) : undefined;
    if (adrift !== undefined) return new Refusal('who-is-that', `Something is to happen to ${t.thing(adrift) ?? 'something'}, and nothing says which one that is.`, 'Add a need that says what it is, or choose something else there.');
  }
  // What the engine cannot read it leaves out without a word, so it is asked here first.
  for (const [p, v] of Object.entries(marksOf(r))) if ((CONDS.has(p) && !readConds(v)) || (ENDS.has(p) && !readEffects(v))) return new Refusal('not-read', `The engine cannot read what it says under “${asked(p)}”.`, 'Take out the line that is written in marks, and say it again another way.');
  return null;
}
/** What has to be said so that the rule stands as it is on the desk now: nothing at all when nothing in it was changed. */
export function opsOf(r: Rule, was: Rule | null, view: Pick<View, 'of'>, id: Id, founder?: UniverseId): Op[] {
  const now = marksOf(r), old = was ? marksOf(was) : {}, out: Op[] = was ? [] : [{ op: 'say', s: id, p: 'kind', o: r.kind }];
  for (const p of PARTS[r.kind]) {
    const o = now[p], had = old[p]; if (same(o, had)) continue;
    const f: Fact | undefined = had === undefined ? undefined : view.of(id, p).find((x) => x.m === 'Asserted' && same(x.o, had)), over = f ? { over: f.dots.slice(0, LIMITS.over) } : {}, ratify = f?.axiom && founder !== undefined ? { ratify: founder } : {};
    if (o !== undefined) out.push({ op: 'say', s: id, p, o, ...(f?.t ? { t: f.t } : {}), ...(f?.in === undefined ? {} : { in: f.in }), ...(f?.axiom && founder !== undefined ? { axiom: true as const } : {}), ...over, ...ratify });
    else if (f) out.push({ op: 'unsay', over: f.dots.slice(0, LIMITS.over), ...ratify });
  }
  return out;
}

// ── trying it ───────────────────────────────────────────────────────────────────────────

export interface Verdict { /** What came of it, a line for each. */ readonly says: readonly string[]; /** Where, and for how long. */ readonly how: string }
interface Suppose { readonly store: Store; readonly u: UniverseId; readonly place: Id; readonly rule: Rule; /** As it stands in the history now; null: it is new. */ readonly was: Rule | null; readonly view: View; readonly w: Tongue }
/** The id a rule goes by on the desk, until it has one of its own. */
const DESK = 'rule-on-the-desk';
const ME: Id = 'walker:you';
type Differs = readonly { readonly s: Id; readonly p: string; readonly without: string; readonly with: string }[];

/** What differs, as somebody who stood there both times would tell it. */
export function tellApart(all: Differs, w: Tongue, most = 6): string[] {
  const fresh = new Map(all.filter((d) => d.p === 'kind' && d.without === 'nothing').map((d) => [d.s, all.find((x) => x.s === d.s && x.p === 'name')?.with ?? d.with])), out: string[] = [], seen = new Set<string>();
  const say = (s: string): void => { const t = s.split(ME).join('you'); if (!seen.has(t)) { seen.add(t); out.push(t); } };
  for (const name of fresh.values()) say(`There is something new: ${name}.`);
  // What has changed is told before who has walked where because of it.
  for (const d of [...all].sort((a, b) => Number(a.p === 'at') - Number(b.p === 'at'))) {
    if (fresh.has(d.s)) continue;
    const you = d.s === ME, who = you ? 'You' : upper(w.name(d.s)), odd = /[{[]/.test(d.with + d.without) || (d.with + d.without).length > 160;
    if (d.p === 'at') { if (d.with === 'not here') say(all.some((x) => x.p === 'carrying' && x.with.split(', ').includes(w.name(d.s))) ? `${who} is in somebody's hands.` : `${who} is not there any more.`); else if (!you) say(`${who} is ${d.without === 'not here' ? 'there now' : 'somewhere else'}.`); }
    else if (d.p === 'state') say(`${who} ${you ? 'are' : 'is'} ${d.with}. Otherwise: ${d.without}.`);
    else if (d.p === 'carrying') say(`${who} ${you ? 'have' : 'has'} ${d.with} in hand. Otherwise: ${d.without}.`);
    else if (d.with === 'true' || d.with === 'false') say(`${who}${yesNo(d.p, d.with === 'true', you)}.`);
    else say(odd ? `${who}: ${asked(d.p)} ${d.without === 'nothing' ? 'are new' : 'are different'}.` : `${who}, ${asked(d.p)}: ${d.with}. Otherwise: ${d.without}.`);
  }
  return out.length > most ? [...out.slice(0, most), `And ${num(out.length - most)} other ${out.length - most === 1 ? 'thing' : 'things'}.`] : out;
}
export const lasting = (ticks: number): string => duration(Math.max(1, Math.round(ticks / TICKS)));

/** When something that happens at an hour of its own next does, in ticks from the beginning; null: here it never does. */
export function nextAt(each: Val | undefined, dials: Pick<Dials, 'day' | 'hour' | 'tide' | 'tidePeriod'>): number | null {
  const { day, hour, tide, tidePeriod } = dials;
  if (each === 'high' || each === 'low') return tide === 0 ? null : each === 'high' ? tidePeriod >> 1 : tidePeriod;
  if (day === 0) return null;
  const target = Math.floor((day * (each === 'dawn' ? 1 : 3)) / 4), at = Math.floor((hour * day) / 1000) % day;
  return ((target - at - 1 + 2 * day) % day) + 1;
}
const EACH: Readonly<Record<string, string>> = { dawn: 'dawn', dusk: 'dusk', high: 'high water', low: 'low water' };

/** Runs a place twice for the same time, with and without the rule, and says what the rule came to. A deed is also done once by hand, since nobody may care to do it by themselves. */
export function tryRule(x: Suppose): Verdict {
  const { store, u, place, rule: r, was, view, w } = x, id = r.id ?? DESK, where = w.name(place), ops = opsOf(r, was, view, id);
  // As it stands already: then what there is to see is how it would go without it.
  const swap = was !== null && ops.length === 0, facts = view.of(id).flatMap((f) => f.dots), less: Op[] = swap ? [{ op: 'unsay', over: facts.slice(0, LIMITS.over) }] : ops;
  const run = (ticks: number, clock = 0): Trial => { const t = trial(store, u, less, place, ticks, clock); return swap ? { ...t, control: t.tried, tried: t.control, differs: t.differs.map((d) => ({ ...d, without: d.with, with: d.without })) } : t; };
  const what = was && !swap ? 'the change' : 'it', held = supposing(store, u, swap ? [] : ops, place), dials = held.place.dials;
  if (r.kind === 'thread') return tryThread(id, held, where, w);
  const each = r.at['each'], every = r.at['every'], own = each !== undefined || typeof every === 'number';
  if (r.kind === 'law' && !own && !r.lists['does']) return { says: ['It is written down, and nothing makes it so. People here may keep it or not.'], how: 'Say when it happens, and what then changes, if it should act by itself.' };
  if (!own) return tryDeed(id, r, held, where, w, run);
  const next = each === undefined ? null : nextAt(each, dials);
  if (each !== undefined && next === null) return { says: [`It never happens in ${where}. ${each === 'high' || each === 'low' ? 'The sea does not rise and fall there' : 'The sun does not move there'}, so there is no ${EACH[String(each)] ?? String(each)}.`], how: 'Give the world a tide or a day among its dials, or say that it happens every so many seconds.' };
  const lead = 5 * TICKS, clock = next === null ? 0 : Math.max(0, next - lead), ticks = next === null ? Math.min(4800, Math.max(600, Math.round((every as number) * TICKS * 2 + lead))) : next - clock + 15 * TICKS, t = run(ticks, clock);
  const how = `${upper(where)} was run twice for ${lasting(ticks)}${next === null ? '' : `, from just before ${EACH[String(each)]!}`}: once without ${what} and once with.`;
  if (t.partsAt === null) {
    const deed = readDeeds(held.world).find((d) => d.id === id), fits = deed ? bodiesIn(held.place).filter((b) => 'bind' in satisfy(deed.on, { '?me': { ref: b }, '?it': { ref: b }, '?place': { ref: place } }, fieldOf(held))) : [];
    const why = r.lists['on'] && fits.length === 0 ? `As it begins, nothing there is what the law is about: ${sentenceOf(r.lists['on'], talk(r, w), 'on')}.` : fits.length > 0 ? `It is meant for ${named(fits, w)}, and either something it needs was not so, or it is that way already.` : '';
    return { says: [`${was && !swap ? 'The change' : 'It'} changed nothing in ${where}.`, ...(why ? [why] : [])], how };
  }
  const after = clock + t.partsAt - (next ?? 0);
  return { says: tellApart(t.differs, w).concat(t.differs.length === 0 ? ['Something went differently on the way, and it all came out the same.'] : []), how: `${how} ${next === null || after < 0 ? `They part after ${lasting(t.partsAt)}.` : `They part as ${EACH[String(each)]!} comes.`}` };
}
const named = (ids: readonly Id[], w: Tongue): string => { const l = uniq(ids.map((i) => w.name(i))), a = l.slice(0, 3); return l.length > 3 ? `${a.join(', ')} and ${num(l.length - 3)} more` : a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]!}`; };
const sentenceOf = (l: List, t: Talk, at: 'on' | ''): string => l.lines.map((x) => flat(phrase(x, t, at))).join(', and ');
type Held = { readonly world: World; readonly place: Place };
const bodiesIn = (p: Place): Id[] => uniq([...p.sites.filter((s) => !s.side?.out).map((s) => s.id), ...p.beings.map((b) => b.id)]);
/** A place as it stands before anything has happened in it, for asking patterns of. */
const fieldOf = ({ world, place }: Held): Field => {
  const at = new Map<Id, V3>([...place.sites.map((s) => [s.id, s.at] as const), ...place.beings.map((b) => [b.id, b.at] as const)]);
  return { hour: place.dials.hour, tideHigh: false, sheltered: () => false, values: (s, p) => world.all(s, p), subjects: (p) => uniq(world.facts.filter((f) => f.p === p).map((f) => f.s)), distance: (a, b) => { const x = at.get(a), y = at.get(b); return x && y ? Math.round(Math.hypot(x[0] - y[0], x[2] - y[2])) : null; } };
};

/** Somebody with what it takes in their hands stands by each thing it might be done to, and does it to the first that lets them. */
function tryDeed(id: Id, r: Rule, held: Held, where: string, w: Tongue, run: (ticks: number) => Trial): Verdict {
  const { world, place } = held, needs = [...(r.lists['on']?.lines ?? []), ...(r.lists['needs-that']?.lines ?? [])], lying = place.sites.filter((s) => !s.side?.out).map((s) => s.id), carries: Id[] = [], lacks: string[] = [];
  for (const l of needs) {
    if (l.not || l.at['s'] !== '?me') { if (l.shape !== 'has' || l.not) continue; }
    const one = idOf(l.shape === 'has' ? l.at['what'] : l.shape === 'carry' ? l.at['o'] : undefined);
    if (l.shape === 'hand') { const got = lying.find((s) => !carries.includes(s) && world.get(s, String(l.at['by'])) === l.at['what']); if (got) carries.push(got); else lacks.push(an(spaced(String(l.at['what'])))); }
    else if (one !== null && !isVar(one)) { if (lying.includes(one)) carries.push(one); else lacks.push(w.name(one)); }
  }
  const make = (): ReturnType<typeof createSim> => createSim(place, world, { cast: [{ who: ME, driver: 'person', name: 'You', at: place.start, carries }] }), sim = make(), deed = sim.deeds.find((d) => d.id === id);
  if (!deed) return { says: ['The engine cannot read it as it is written, and would leave it out.'], how: '' };
  const stand = (m: typeof sim, at: readonly [number, number] | null): void => { const b = m.state.beings.find((y) => y.id === ME); if (b && at) { b.x = at[0]; b.z = at[1]; } };
  let met: { readonly on: Id | undefined; readonly at: readonly [number, number] | null; readonly need: string | undefined } | null = null;
  for (const on of deed.on.length === 0 ? [undefined] : bodiesIn(place).filter((b) => !carries.includes(b)).slice(0, 200)) {
    const s = place.sites.find((y) => y.id === on && !y.side?.out), b = place.beings.find((y) => y.id === on), at = s ? [s.at[0], s.at[2] + (s.size[2] >> 1) + 700] as const : b ? [b.at[0], b.at[2] + 900] as const : null;
    stand(sim, at); const o = sim.perceive(ME).offers.find((y) => y.deed === id && (on === undefined || y.on === on)); if (!o) continue;
    if (!met || (met.need !== undefined && o.ready)) met = { on, at, need: o.ready ? undefined : o.need ?? 'Something is missing.' };
    if (o.ready) break;
  }
  const alone = place.beings.length === 0 ? null : run(1200), theirs = alone === null ? [] : alone.partsAt === null ? [`Nobody who lives in ${where} did it of their own accord. It is there for whoever walks in.`] : ['People here take it up by themselves.', ...tellApart(alone.differs, w, 4)];
  const hands = carries.length > 0 ? `, with ${named(carries, w)} in your hands` : '', ran = alone === null ? '' : ` ${upper(where)} was also run twice for ${lasting(1200)} with nobody but those who live there, once without it and once with.`;
  if (!met) return { says: [`There is nothing in ${where} it can be done to.${r.lists['on'] ? ` Nothing there is what it asks for: ${sentenceOf(r.lists['on'], talk(r, w), 'on')}.` : ''}`, ...theirs], how: `You were stood beside everything there${hands}.${ran}` };
  const to = met.on === undefined ? '' : ` to ${w.name(met.on)}`;
  if (met.need !== undefined) return { says: [`It is offered${met.on === undefined ? '' : ` at ${w.name(met.on)}`}, and cannot be done yet. ${met.need}`, ...lacks.map((l) => `There is not ${l} anywhere in ${where}.`), ...theirs], how: `You were stood beside everything there${hands}.${ran}` };
  const a = make(), b = make(); stand(a, met.at); stand(b, met.at);
  const heard: string[] = []; let n = 0, done = false;
  for (; n < deed.takes + 20 * TICKS && !done; n++) { a.step(); for (const e of b.step(n === 0 ? [[ME, { do: 'deed', deed: id, ...(met.on === undefined ? {} : { on: met.on }) }]] : [])) { if (e.who !== ME) continue; if (e.kind === 'said' && e.deed === id && e.text) heard.push(e.text); if (e.kind === 'did' && e.deed === id) done = true; } }
  if (!done) return { says: [`It was begun${to}, and never finished.`, ...theirs], how: `You were stood beside it${hands}.` };
  const came = tellApart(apart(a, b).map((d) => ({ s: d.s, p: d.p, without: d.a, with: d.b })), w);
  return { says: [`You did it${to}.`, ...heard.map((h) => `Heard: “${h}”`), ...(came.length > 0 ? came : ['Nothing is different for it.']), ...theirs], how: `It was tried by hand${hands}: once doing nothing, and once doing it.${ran}` };
}
/** Whoever walks in stands there for a second, and the thread says which of its steps are so before anybody has done anything. */
function tryThread(id: Id, held: Held, where: string, w: Tongue): Verdict {
  const t = threads(held.world).find((x) => x.id === id); if (!t) return { says: ['The engine cannot read it as it is written, and would leave it out.'], how: '' };
  const sim = createSim(held.place, held.world, { cast: [{ who: ME, driver: 'person', name: 'You', at: held.place.start }] }); for (let i = 0; i < TICKS; i++) sim.step();
  const did = sim.state.did[ME] ?? [], early = t.steps.flatMap((s, i) => (s.done && did.includes(mark(t, i + 1)) ? [i + 1] : [])), first = t.steps.find((s, i) => s.done && !did.includes(mark(t, i + 1))), over = did.includes(mark(t, 'done'));
  return { says: [
    ...(over ? ['It is finished before it has begun: everything it waits for is so already.'] : first ? [`Whoever walks in is told first: “${upper(plain(first.text, w))}”`] : []),
    ...(over ? [] : early.map((n) => `Step ${n} is so already, before anybody has done anything, so it ticks itself off.${n > 1 ? ' If it should come after the others, let it ask as well that what comes before has been done.' : ''}`)),
    'By itself it changes nothing. It waits for somebody to follow it.',
  ], how: `You were stood where one arrives in ${where} for a second.` };
}

// ── the desk ────────────────────────────────────────────────────────────────────────────

export const DESK_STYLE = `
.desk .lineof{display:grid;grid-template-columns:1fr 44px;align-items:start;border-bottom:1px solid var(--line)}
.desk .lineof>p{font:400 1.125rem/1.35 var(--serif);margin:0;padding:1px 0;overflow-wrap:anywhere}
.desk .hole{font:inherit;text-align:left;padding:10px 0;line-height:1.35;vertical-align:baseline;color:var(--ink);text-decoration:underline;text-decoration-thickness:1.5px;text-decoration-color:var(--denotes);text-underline-offset:.24em;max-width:100%}
.desk .hole:hover{text-decoration-color:currentColor}
.desk .hole.empty{color:var(--pending);text-decoration-style:dashed;text-decoration-color:var(--pending)}
.desk .hole.may{color:var(--soft);text-decoration-style:dashed;text-decoration-color:var(--soft)}
.desk .lineof>p,.desk .run{line-height:1.35}
.desk .more{min-height:44px;min-width:44px;color:var(--soft);font:600 1.25rem/1 var(--sans)}
.desk .more:hover{color:var(--ink)}
.desk .within{grid-column:1/-1;margin:0 0 8px 18px;padding-left:12px;border-left:1px solid var(--line)}
.desk .page-part{margin-top:24px}
.desk .page-part>h2,.book .page .desk .page-part>h2{font:italic 400 1.125rem/1.35 var(--serif);color:var(--soft);margin:0 0 2px;text-align:left;font-variant-caps:normal;letter-spacing:0}
.desk .page-part .lineof:first-of-type{border-top:0}
.desk .plus{min-height:44px;padding:0;color:var(--ink);font-size:.9375rem;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:.28em;text-align:left}
.desk .run{font-family:var(--serif);font-size:1.125rem;margin:0}
.desk h1 .hole{line-height:1.2;padding:4px 0;text-decoration-thickness:1px}
.desk .step{border-top:1px solid var(--line);padding-top:6px;margin-top:14px}
.desk .step>h3,.book .page .desk .step>h3{font:italic 400 1.0625rem/44px var(--serif);color:var(--soft);margin:0;display:flex;justify-content:space-between}
.desk .came{margin-top:22px;border-left:2px solid var(--resolves);padding:2px 0 2px 14px}
.desk .came p{font:400 1.0938rem/1.5 var(--serif);margin:0 0 5px}
.desk .came .meta{font:400 .875rem/1.45 var(--sans)}
.desk .wait{margin:18px 0 0;font-size:.9375rem;line-height:1.45}
.sheet .stepper{display:flex;align-items:center;gap:12px;margin:8px 0 14px}
.sheet .stepper input{width:6.5rem;text-align:center;font:400 1.5rem/1.2 var(--serif);min-height:48px}
.sheet .stepper .btn{min-width:56px;justify-content:center;padding-inline:0}
.sheet .often{gap:4px}.sheet .often .btn{min-width:44px;justify-content:center}
.sheet .question,.desk .question{display:block;width:100%;text-align:left;min-height:48px;padding:9px 0;font:400 1.0938rem/1.35 var(--serif);border-bottom:1px solid var(--line);text-wrap:pretty}
.sheet .question small,.desk .question small{display:block;font:400 .875rem/1.35 var(--sans);color:var(--soft)}
.sheet .hours{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}.sheet .hours button{min-height:46px;font:400 1.0625rem/1 var(--serif);border:1px solid var(--line)}
.sheet .hours button[aria-pressed=true]{background:var(--faint);border-color:var(--ink)}`;

/** What to lay on the desk: a rule that is there, one like it, or a new one; `on`: about this thing. */
export interface Wanted { readonly kind?: Kind; readonly id?: Id; readonly like?: Id; readonly on?: Id; /** As it was on a desk that was left: see Desk.rule. */ readonly rule?: Rule }
export interface Desk { page(): HTMLElement[]; /** Something on it has not been written into the world. */ unsaid(): boolean; /** All that is on it, as it is now. */ readonly rule: Rule; readonly kind: Kind; readonly u: UniverseId }
/** What the book lends the desk. */
export interface Lent {
  redraw(): void;
  /** It has been put away: turn to the rule, or to its chapter. */
  leave(id: Id | undefined, kind: Kind): void;
  landed(r: Landed, said: string): void;
  seen(text: string): string;
  kept(text: string): string;
}
interface Choice { readonly label: string; readonly small?: string | undefined; readonly run: () => void }
interface Group { readonly title?: string; readonly closed?: boolean; readonly all: readonly Choice[] }

let bringUp: ((o: Wanted) => void) | null = null;
/** The book says how a rule is laid open in it. */
export const deskIs = (f: (o: Wanted) => void): void => { bringUp = f; };
/** Lays a rule open on the desk from anywhere on the page. */
export function openDesk(app: App, o: Wanted): void { app.ui.closeSheet(); app.go('codex'); app.reveal('codex'); bringUp?.(o); }

const tongueOf = (app: App, u: UniverseId): Tongue => { const w = app.plv.words(u), v = app.plv.view(u); return { name: (id) => w.name(id), known: (id) => v.of(id).length > 0 }; };
const KINDLY: Readonly<Record<Kind, readonly [one: string, about: string]>> = { deed: ['a deed', 'Something a person can do.'], law: ['a law', 'Something that happens by itself, or that everybody must keep.'], thread: ['a thread', 'A story with a next step, for whoever walks in.'] };
export const beginsWith = (k: Kind): readonly [string, string] => KINDLY[k];

const question = (app: App, c: Choice): HTMLElement => app.ui.h('button', { type: 'button', class: 'question', onclick: () => { try { c.run(); } catch (e) { app.ui.wrong(e); } } }, c.label, c.small ? app.ui.h('small', {}, c.small) : null);
/** A sheet to choose from. A long one can be looked through by a few letters. */
function choose(app: App, title: string, note: string | undefined, groups: readonly Group[], more: readonly Child[] = []): void {
  const { ui } = app, { h } = ui, full = groups.filter((g) => g.all.length > 0), count = full.reduce((n, g) => n + g.all.length, 0), out = h('div', {});
  const lay = (t: string): void => {
    if (t !== '') { const hits = full.flatMap((g) => g.all).filter((c, i, l) => c.label.toLowerCase().includes(t) && l.findIndex((x) => x.label === c.label && x.small === c.small) === i).slice(0, 40); out.replaceChildren(...(hits.length > 0 ? hits.map((c) => question(app, c)) : [h('p', { class: 'note' }, 'Nothing here goes by that.')])); return; }
    out.replaceChildren(...full.map((g) => (g.closed ? h('details', { class: 'part' }, h('summary', {}, g.title ?? 'More'), ...g.all.map((c) => question(app, c))) : h('section', { class: g.title ? 'part' : '' }, g.title ? h('h3', {}, g.title) : null, ...g.all.map((c) => question(app, c))))));
  };
  const find = h('input', { type: 'search', autocomplete: 'off', 'aria-label': 'Find it by a few letters', placeholder: 'Find it by a few letters' }); find.addEventListener('input', () => lay(find.value.trim().toLowerCase())); lay('');
  ui.sheet(title, [h('style', {}, DESK_STYLE), note ? h('p', { class: 'note' }, note) : null, count > 14 ? h('div', { class: 'field' }, find) : null, out, ...more]);
}

/** Everything that can be done with one thing here, and the way to add to it. */
export function doneWith(app: App, on: Id): void {
  const { plv } = app, u = app.u, world = plv.world(u), w = tongueOf(app, u), name = w.name(on);
  const fits = (id: Id): boolean => { const l = ruleOf(world, id)?.lists['on']; if (!l) return false; const sorts = l.lines.filter((x) => x.at['s'] === '?it' && x.shape === 'sort' && !x.not), one = l.lines.find((x) => x.shape === 'same' && !x.not); return (one ? one.at['a'] === on || one.at['b'] === on : sorts.length > 0) && sorts.every((x) => world.all(on, String(x.at['by'])).some((v) => same(v, x.at['what']))); };
  const said = (id: Id): string => cutTo(plain(world.text(id, 'says', world.text(id, 'costless-because')), w), 110), row = (id: Id): Choice => ({ label: upper(w.name(id)), small: said(id), run: () => openDesk(app, { id }) });
  const deeds = world.kind('deed').filter(fits), laws = world.kind('law').filter(fits);
  choose(app, `What can be done with ${name}`, deeds.length + laws.length === 0 ? 'Nobody has said yet, besides looking at it and the like.' : undefined, [
    { all: deeds.map(row) }, { title: 'And what happens to it by itself', all: laws.map(row) },
    { title: 'Make something new', all: [
      { label: 'Something a person can do with it', small: 'What it takes, what it costs and what comes of it', run: () => openDesk(app, { kind: 'deed', on }) },
      { label: 'Something that happens to it by itself', small: 'At dawn, at high water, or every so many seconds', run: () => openDesk(app, { kind: 'law', on }) },
    ] },
  ]);
}
const cutTo = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

const STATES = ['lit', 'out', 'open', 'shut', 'whole', 'broken', 'full', 'empty', 'awake', 'asleep', 'running', 'still'];
/** Asked about in ways of their own, or never by a rule. */
const NOT_ASKED: ReadonlySet<string> = new Set(['kind', 'form', 'stuff', 'state', 'name', 'at', 'turn', 'size', 'within', 'carrying', 'vouched', 'worn', 'wants', 'tells', 'owes', 'did', 'says', 'called', 'part-of', 'lies', 'scan', 'credit', 'species', 'wears', 'leads-to', ...Object.values(PARTS).flat()]);

export function makeDesk(app: App, want: Wanted, lent: Lent): Desk {
  const { plv, ui } = app, { h } = ui, u = app.u, world = (): World => plv.world(u), w = tongueOf(app, u);
  const card = plv.card(u), here: Id | undefined = card.places.some((p) => p.id === app.place) ? app.place : card.places[0]?.id, dials: Dials | null = (() => { if (here === undefined) return null; try { return plv.place(u, here).dials; } catch { return null; } })();
  const from = want.id ?? want.like, copy = from === undefined ? null : ruleOf(world(), from);
  let was: Rule | null = want.id === undefined ? null : copy, r: Rule = want.rule ?? (copy === null ? blank(want.kind ?? 'deed') : was ?? { ...copy, id: undefined }), came: Verdict | null = null, shown: Refusal | null = null;
  const kind = r.kind;

  function blank(k: Kind): Rule {
    const on = want.on, sort = on === undefined ? undefined : (['form', 'kind'] as const).map((by) => ({ by, what: world().get(on, by) })).find((x) => typeof x.what === 'string' && (x.by === 'form' || x.what === 'person'));
    const first: Line | null = on === undefined ? null : sort ? { shape: 'sort', at: { s: '?it', by: sort.by, what: sort.what } } : { shape: 'same', at: { a: '?it', b: on } };
    return { kind: k, at: {}, lists: k !== 'thread' && first ? { on: { lines: [first] } } : {}, ...(k === 'thread' ? { steps: [] } : {}), raw: {} };
  }
  const set = (next: Rule): void => { r = next; came = null; shown = null; lent.redraw(); };
  const setAt = (p: string, v: Val | undefined): void => { set({ ...r, at: { ...r.at, [p]: v } }); };
  const sameNow = (): boolean => was !== null && Object.keys({ ...marksOf(was), ...marksOf(r) }).every((p) => same(marksOf(was!)[p], marksOf(r)[p]));
  const untouched = (): boolean => was === null && Object.values(r.at).every((v) => v === undefined) && Object.values(r.lists).every((l) => !l) && !r.steps?.length;

  // ── asking for what goes in a hole ──
  const words = async (title: string, value: string | undefined, o: { readonly hint?: string; readonly long?: boolean; readonly label?: string }, then: (s: string | undefined) => void): Promise<void> => {
    const got = await ui.ask(title, [{ id: 'x', label: o.label ?? title, ...(o.hint ? { hint: o.hint } : {}), value: value === undefined ? '' : lent.seen(value), long: o.long ?? false }], 'Let it be so', undefined, `${u} rule ${was?.id ?? r.kind}`);
    if (got) then(got['x'] ? lent.kept(got['x']) : undefined);
  };
  const askWords = (...a: Parameters<typeof words>): void => { void words(...a).catch(ui.wrong); };
  const number = (title: string, value: number, o: { readonly note?: string; readonly least: number; readonly most: number; readonly step: number; readonly unit: string; readonly often: readonly number[] }, then: (n: number) => void): void => {
    const box = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': title, value: String(value) }), tidy = (n: number): number => Math.round(Math.min(o.most, Math.max(o.least, n)) * 1000) / 1000;
    const read = (): number => { const n = Number(box.value.trim().replace(',', '.')); if (box.value.trim() === '' || !Number.isFinite(n)) throw new Refusal('not-an-answer', `${box.value.trim() || 'Nothing'} is not a number.`, 'Write it in figures, or tap one of those below.'); return n; };
    const by1 = (d: number): void => { box.value = String(tidy(read() + d)); };
    ui.sheet(title, [h('style', {}, DESK_STYLE), o.note ? h('p', { class: 'note' }, o.note) : null, h('div', { class: 'stepper' }, ui.button('−', () => by1(-o.step), { title: 'Less' }), box, ui.button('+', () => by1(o.step), { title: 'More' }), h('span', { class: 'meta' }, o.unit)),
      h('div', { class: 'row often' }, ...o.often.map((n) => ui.button(String(n), () => { box.value = String(n); }, { kind: 'quiet' })))],
    { foot: [ui.button('Let it be so', () => { const n = read(); if (n < o.least || n > o.most) throw new Refusal('not-an-answer', `It has to be from ${o.least} to ${o.most}.`, 'Choose a number between them.'); ui.closeSheet(); then(tidy(n)); }, { kind: 'main' })] });
  };
  let index: readonly { readonly id: Id; readonly name: string; readonly kind: string; readonly near: boolean; readonly body: boolean }[] | null = null;
  /** Everything with an entry of its own: what is in the place first. */
  const everything = (): NonNullable<typeof index> => index ??= uniq(world().facts.filter((f) => f.p === 'kind' && f.s !== WORLD).map((f) => f.s)).map((id) => { const k = world().text(id, 'kind'), inn = world().get(id, 'within') ?? world().get(id, 'lives'); return { id, name: upper(w.name(id)), kind: k, near: isRef(inn) && inn.ref === here, body: BODY_KINDS.includes(k) }; }).filter((x) => !['deed', 'law', 'thread'].includes(x.kind)).sort((a, b) => Number(b.near) - Number(a.near) || by(a.name, b.name));
  const free = (): string => { const used = varsOf(r); for (const c of 'abcdefghjklmnpqrstuvwxyz') if (!used.includes(`?${c}`)) return `?${c}`; return `?x${used.length}`; };
  /** Where the hole is that is being filled. Each step of a thread is asked by itself, so what one of them speaks of another knows nothing of. */
  let filling: Path = [];
  const spoken1 = (): Rule => { if (kind !== 'thread') return r; const l = listAt(r, filling.slice(0, filling[0] === 'step' ? 3 : filling[0] === 'lost' ? 2 : 1)); return { kind, at: {}, lists: l ? { after: l } : {}, raw: {} }; };
  /** Whoever a line is about. `loose`: something not named may be meant. */
  const pickOne = (title: string, then: (v: string) => void, o: { readonly loose?: boolean; readonly anything?: string; readonly none?: () => void; readonly note?: string } = {}): void => {
    const t = talk(r, w), done = (v: string) => (): void => { ui.closeSheet(); then(v); }, small = (x: { readonly id: Id; readonly kind: string }): string => { const f = world().text(x.id, 'form'); return x.kind === 'person' || f === '' || f === x.kind ? x.kind : spaced(f); }, all = everything();
    const spoken = [...(kind === 'law' ? [] : [{ label: 'You', small: 'Whoever does it', v: '?me' }]), ...(kind === 'thread' ? [] : [{ label: upper(t.thing('?it')!), small: kind === 'law' ? 'What it happens to' : 'What it is done to', v: '?it' }]), ...varsOf(spoken1()).filter((v) => v !== '?made' || linesOf(r).some((l) => l.shape === 'make')).map((v) => ({ label: upper(t.thing(v)!), small: 'Spoken of already in this rule', v })), { label: 'The place', small: here === undefined ? 'Where it happens' : w.name(here), v: '?place' }];
    choose(app, title, o.note, [
      { all: [...(o.none ? [{ label: upper(o.anything ?? 'Anything'), ...(/matter/.test(o.anything ?? '') ? {} : { small: 'It does not matter which' }), run: () => { ui.closeSheet(); o.none!(); } }] : []), ...spoken.map((x) => ({ label: x.label, small: x.small, run: done(x.v) })), ...(o.loose === false ? [] : [{ label: 'Something else, not named', small: 'Say in another line what sort of thing it must be', run: done(free()) }])] },
      { title: here === undefined ? 'One thing by its name' : `One thing in ${w.name(here)}`, all: all.filter((x) => x.near && x.body).map((x) => ({ label: x.name, small: small(x), run: done(x.id) })) },
      { title: 'Anything else in this world', closed: all.some((x) => x.near && x.body), all: all.filter((x) => !(x.near && x.body)).map((x) => ({ label: x.name, small: small(x), run: done(x.id) })) },
    ]);
  };
  const FORMED: Readonly<Record<string, string>> = { built: 'Built', grown: 'Growing, or found lying in nature', body: 'Alive', sign: 'Small things and strange ones' };
  /** `one`: one particular thing will do as well. */
  const pickSort = (title: string, then: (by1: string, what: string) => void, o: { readonly one?: () => void; readonly formsOnly?: boolean } = {}): void => {
    const done = (by1: string, what: string, small?: string): Choice => ({ label: upper(by1 === 'stuff' ? `made of ${spaced(what)}` : an(spaced(what))), ...(small ? { small } : {}), run: () => { ui.closeSheet(); then(by1, what); } }), count = new Map<string, number>();
    for (const x of everything()) if (x.body) for (const by1 of ['form', 'kind']) { const v = world().get(x.id, by1); if (typeof v === 'string' && !(by1 === 'kind' && (v === 'site' || v === 'thing'))) count.set(`${by1} ${v}`, (count.get(`${by1} ${v}`) ?? 0) + 1); }
    if (count.has('form person')) count.delete('form person');
    const had = [...count].sort((a, b) => b[1] - a[1] || by(a[0], b[0])).map(([k, n]) => { const [by1 = '', ...what] = k.split(' '); return done(by1, what.join(' '), `${upper(num(n))} here`); });
    choose(app, title, undefined, [
      ...(o.one ? [{ all: [{ label: 'One particular thing', small: 'Chosen by its name', run: o.one }] }] : []),
      { title: 'What this world has', all: had }, ...(count.has('kind person') || o.formsOnly ? [] : [{ all: [done('kind', 'person'), done('kind', 'creature')] }]),
      ...Object.entries(FORMED).map(([g, title1]) => ({ title: title1, closed: had.length > 0, all: FORMS.filter((f) => f.group === g && !(f.name === 'person')).map((f) => done('form', f.name)) })),
      ...(o.formsOnly ? [] : [{ title: 'By what it is made of', closed: true, all: Object.keys(STUFF).map((s) => done('stuff', s)) }]),
    ]);
  };
  const rules = (): readonly Rule[] => [...world().kind('deed'), ...world().kind('law'), ...world().kind('thread')].flatMap((id) => ruleOf(world(), id) ?? []);
  /** Words this world already answers a question with: in what is there, and in its rules. */
  const answers = (p: string): readonly Val[] => { const out = new Map<string, Val>(), add = (v: Val | undefined): void => { if (v !== undefined && !isVar(v) && typeof v !== 'object') out.set(canonical(v), v); }; for (const f of world().facts) if (f.p === p) add(f.o); for (const x of [...rules(), r]) for (const l of linesOf(x)) if (l.at['p'] === p || (p === 'state' && (l.shape === 'state' || l.shape === 'become'))) add(l.at['o']); return [...out.values()].sort((a, b) => by(String(a), String(b))); };
  const pickState = (then: (s: string) => void): void => {
    const had = answers('state').filter((x): x is string => typeof x === 'string' && x !== ''), done = (s: string): Choice => ({ label: upper(s), run: () => { ui.closeSheet(); then(s); } });
    choose(app, 'How is it?', undefined, [{ title: 'Said of things here already', all: had.map(done) }, { title: had.length > 0 ? 'Or' : '', all: STATES.filter((s) => !had.includes(s)).map(done) }, { all: [{ label: 'In another word', small: 'Any word of your own', run: () => askWords('How is it?', undefined, { hint: 'One word is best: sealed, blessed, drowned.' }, (s) => { ui.closeSheet(); if (s) then(s.toLowerCase()); }) }] }]);
  };
  const pickAsked = (title: string, counted: boolean, then: (p: string) => void): void => {
    const use = new Map<string, number>(), add = (p: string, v: Val | undefined): void => { if (P_SHAPE.test(p) && !NOT_ASKED.has(p) && (!counted || typeof v === 'number')) use.set(p, (use.get(p) ?? 0) + 1); };
    for (const x of everything()) if (x.body) for (const f of plv.view(u).of(x.id)) add(f.p, f.o);
    for (const x of [...rules(), r]) for (const l of linesOf(x)) if (typeof l.at['p'] === 'string') add(l.at['p'], l.at['n'] ?? l.at['o']);
    const done = (p: string, small?: string): Choice => ({ label: upper(p === 'many' ? 'how many are left' : asked(p)), ...(small ? { small } : {}), run: () => { ui.closeSheet(); then(p); } }), known = [...PREDICATES.values()].filter((p) => !use.has(p.p) && !NOT_ASKED.has(p.p) && p.of.some((k) => BODY_KINDS.includes(k)) && (counted ? p.type === 'number' : ['text', 'word', 'yes', 'ref', 'number'].includes(p.type)));
    choose(app, title, undefined, [
      ...(counted ? [{ all: [done('vouched', 'How many people stand behind it'), ...(use.has('many') ? [] : [done('many', 'Of a heap, a cask, a purse')])] }] : []),
      { title: 'Said of things here already', all: [...use].sort((a, b) => b[1] - a[1] || by(a[0], b[0])).map(([p]) => done(p)) },
      { all: [{ label: 'Something of your own', small: counted ? 'Oil, courage, turns left' : 'Blessed, waits for, afraid of', run: () => askWords(counted ? 'What is counted?' : 'What about it?', undefined, { hint: counted ? 'A word or two: oil, courage, turns left.' : 'A word or two: blessed, waits for, afraid of.' }, (s) => {
        const p = (s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 60);
        if (!P_SHAPE.test(p)) throw new Refusal('not-an-answer', 'That cannot be made into a name for it.', 'Use a word or two in plain letters.'); ui.closeSheet(); then(p);
      }) }] },
      { title: 'What any world may ask', closed: true, all: known.filter((p) => p.p !== 'many').map((p) => done(p.p, p.asks.replace(/\{.*$/, '').trim())) },
    ]);
  };
  /** Anything a question may be answered with. `v`: as it is now. */
  const pickValue = (p: string, v: Val | undefined, then: (v: Val) => void, any: boolean): void => {
    const done = (x: Val) => (): void => { ui.closeSheet(); then(x); }, had = answers(p), type = PREDICATES.get(p)?.type, yes = type === 'yes' || had.some((x) => typeof x === 'boolean') || had.length === 0, name = asked(p), told = (x: string): string => (x === '' ? 'Nothing' : upper(w.known(x) ? w.name(x) : plain(x, w)));
    choose(app, upper(name), undefined, [
      { all: [...(yes ? [{ label: `Yes: it${yesNo(p, true, false)}`, run: done(true) }, { label: `No: it${yesNo(p, false, false)}`, run: done(false) }] : []), ...had.filter((x) => typeof x !== 'boolean').slice(0, 12).map((x) => ({ label: told(String(x)), run: done(x) }))] },
      { title: 'Or', all: [
        { label: 'A person, a place or a thing', run: () => pickOne(upper(name), (x) => then(isVar(x) ? x : { ref: x })) },
        { label: 'A number', run: () => number(upper(name), typeof v === 'number' ? v : 1, { least: -100000, most: 100000, step: 1, unit: '', often: [0, 1, 2, 3, 5, 10] }, then) },
        { label: 'Words of your own', run: () => askWords(upper(name), typeof v === 'string' && !isVar(v) ? v : undefined, {}, (s) => { ui.closeSheet(); if (s) then(s); }) },
        ...(any ? [{ label: 'Anything at all', small: 'So long as there is an answer', run: done(free()) }] : []),
      ] },
    ]);
  };
  const pickDeed = (then: (d: Id) => void): void => {
    const done = (d: Id, label: string, small?: string): Choice => ({ label, ...(small ? { small } : {}), run: () => { ui.closeSheet(); then(d); } }), deeds = [...world().kind('deed'), ...world().kind('law').filter((id) => world().get(id, 'does') !== undefined && world().get(id, 'each') === undefined && world().get(id, 'every') === undefined)].filter((id) => id !== r.id);
    choose(app, 'What has been done?', undefined, [{ title: 'Deeds of this world', all: deeds.map((id) => done(id, upper(w.name(id)), cutTo(plain(world().text(id, 'says'), w), 90))) }, { title: 'What anybody can do anywhere', all: (['look', 'talk', 'take', 'vouch', 'hold', 'cross', 'settle'] as const).map((d) => { const [did, to] = DONE[d]!; return done(d, upper(to === undefined ? did : `${did} ${d === 'talk' ? 'somebody' : 'something'}`)); }) }]);
  };
  const pickHour = (title: string, now: number, then: (n: number) => void): void => {
    ui.sheet(title, [h('style', {}, DESK_STYLE), h('p', { class: 'note' }, dials && dials.day === 0 ? `The sun does not move in ${here === undefined ? 'this world' : w.name(here)}. It is always ${clock(dials.hour / 1000)} there.` : 'By the sun: 6 is dawn, 12 is noon, 18 is dusk.'),
      h('div', { class: 'hours' }, ...Array.from({ length: 24 }, (_, i) => { const n = Math.round((i * 1000) / 24); return h('button', { type: 'button', 'aria-pressed': Math.abs(n - now) < 21 ? 'true' : 'false', onclick: () => { ui.closeSheet(); then(n); } }, `${i}.00`); }))]);
  };
  const pickWhen = (): void => {
    const at = r.at['each'], set1 = (each: string | undefined, every: number | undefined): void => { set({ ...r, at: { ...r.at, each, every } }); }, never: string[] = [], where = here === undefined ? 'this world' : w.name(here);
    const hours = (['dawn', 'dusk', 'high', 'low'] as const).flatMap((e) => { if (dials && nextAt(e, dials) === null && at !== e) { never.push(EACH[e]!); return []; } return [{ label: `At each ${EACH[e]!}`, run: () => { ui.closeSheet(); set1(e, undefined); } }]; });
    choose(app, 'When does it happen?', undefined, [{ all: [
      { label: 'Every so many seconds', small: 'By itself, over and over', run: () => number('How often does it happen?', typeof r.at['every'] === 'number' ? r.at['every'] : 30, { least: 1, most: 86400, step: 5, unit: 'seconds apart', often: [5, 10, 30, 60, 300] }, (n) => set1(undefined, n)) }, ...hours,
      { label: 'Only when somebody does it', small: 'Then it is offered like a deed', run: () => { ui.closeSheet(); set1(undefined, undefined); } },
    ] }], never.length > 0 ? [h('p', { class: 'note' }, `There is no ${never.length > 1 ? `${never.slice(0, -1).join(', ')} or ${never[never.length - 1]!}` : never[0]!} in ${where}: ${never.some((x) => /water/.test(x)) ? 'its sea does not rise and fall' : ''}${never.some((x) => /water/.test(x)) && never.some((x) => /d/.test(x) && !/water/.test(x)) ? ', and ' : ''}${never.some((x) => !/water/.test(x)) ? 'its sun does not move' : ''}. That is a dial of the world.`)] : []);
  };

  // ── a line ──
  /** A step that names one thing shows the way to it, unless somebody has said otherwise. */
  const shown1 = (x: Rule, path: Path, i: number): Rule => {
    const [a, n, b] = path, k = Number(n), s = x.steps?.[k], l = listAt(x, path)?.lines[i]; if (a !== 'step' || b !== 'done' || path.length !== 3 || !s || s.at !== undefined || !l || l.not) return x;
    const sort = l.shape === 'hand' ? everything().filter((y) => y.near && y.body && world().get(y.id, String(l.at['by'])) === l.at['what']) : [];
    const one = [sort.length === 1 ? sort[0]!.id : '', l.at['s'], l.at['b'], l.at['a'], l.at['what'], l.at['o'], l.at['to']].map((v) => (typeof v === 'string' && !isVar(v) ? v : isRef(v) ? v.ref : '')).find((v) => v !== '' && everything().some((y) => y.id === v && y.body && y.near));
    return one === undefined ? x : { ...x, steps: x.steps!.map((y, m) => (m === k ? { ...y, at: { ref: one } } : y)) };
  };
  const lineAt = (path: Path, i: number): Line | undefined => listAt(r, path)?.lines[i];
  const put = (path: Path, i: number, f: (l: Line) => Line): void => {
    set(shown1(reshape(r, path, (l) => ({ ...l, lines: l.lines.map((x, n) => (n === i ? f(x) : x)) })), path, i));
    const l = lineAt(path, i), gap = l && gapIn(l); if (gap !== undefined) fill(path, i, gap);
  };
  const give = (path: Path, i: number, at: At): void => put(path, i, (l) => ({ ...l, at: { ...l.at, ...at } }));
  const flip = (path: Path, i: number): void => put(path, i, (l) => { const { not, ...rest } = l; return not ? rest : { ...rest, not: true }; });
  /** Whoever is in this hole goes into the marks as a reference, and not as a name. */
  const REFERS: Readonly<Record<string, string>> = { carry: 'o', stands: 'o', swear: 'o', owes: 'o' };
  const TITLES: Readonly<Record<string, string>> = { s: 'Who or what?', a: 'Who or what?', b: 'What is it near?', o: 'Who or what?', to: 'To whom, or to what?', what: 'What?' };
  const fill = (path: Path, i: number, k: string): void => {
    filling = path; const l = lineAt(path, i); if (!l) return; const v = l.at[k], sh = l.shape, number1 = (title: string, unit: string, o: Partial<Parameters<typeof number>[2]>, back: (n: number) => Val = (n) => n): void => number(title, typeof v === 'number' ? Math.abs(v) : 1, { least: 0, most: 100000, step: 1, unit, often: [1, 2, 3, 5, 10], ...o }, (n) => give(path, i, { [k]: back(n) }));
    if (k === 'not') { flip(path, i); return; }
    if (k === 'how') { choose(app, 'How many?', undefined, [{ all: ([['at least', 'atLeast', false], ['no more than', 'atMost', false], ['more than', 'atMost', true], ['fewer than', 'atLeast', true]] as const).map(([label, how, not]) => ({ label: upper(label), run: () => { ui.closeSheet(); put(path, i, ({ not: _, ...x }) => ({ ...x, ...(not ? { not: true } : {}), at: { ...x.at, how, n: x.at['n'] === 0 ? 1 : x.at['n'] } })); } })) }, { all: [{ label: 'None at all', run: () => { ui.closeSheet(); put(path, i, ({ not: _, ...x }) => ({ ...x, at: { ...x.at, how: 'atMost', n: 0 } })); } }] }]); return; }
    if (k === 'way') { give(path, i, { n: -Number(l.at['n'] ?? 1) }); return; }
    if (k === 'o' && (sh === 'state' || sh === 'become')) { pickState((o) => give(path, i, { o })); return; }
    if (k === 'o' && sh === 'tide') { give(path, i, { o: v === 'high' ? 'low' : 'high' }); return; }
    if (k === 'o' && typeof v === 'boolean') { give(path, i, { o: !v }); return; }
    if (k === 'o' && ['said', 'set', 'also', 'lose'].includes(sh)) {
      const p = String(l.at['p']);
      if (sh === 'lose') { pickOne(p === 'vouched' ? 'Whose name comes off?' : upper(asked(p)), (x) => give(path, i, { o: isVar(x) ? x : { ref: x } }), { anything: p === 'vouched' ? 'Everybody' : 'Anything', none: () => give(path, i, { o: undefined }) }); return; }
      pickValue(p, v, (o) => give(path, i, { o }), sh === 'said'); return;
    }
    if (k === 'p') { const counted = sh === 'count' || sh === 'add'; pickAsked(counted ? 'What is counted?' : 'What about it?', counted, (p) => give(path, i, { p, ...(sh === 'said' || sh === 'set' || sh === 'also' ? { o: undefined } : {}) })); return; }
    if (k === 'what' && sh === 'sort') { pickSort('What sort of thing is it?', (by1, what) => give(path, i, { by: by1, what })); return; }
    if (k === 'what' && sh === 'hand') { pickSort('What must be in hand?', (by1, what) => give(path, i, { by: by1, what }), { one: () => pickOne('What must be in hand?', (x) => put(path, i, (y) => ({ shape: 'carry', at: { s: y.at['s'], o: isVar(x) ? x : { ref: x } } })), { loose: false }) }); return; }
    if (k === 'n' && sh === 'chance') { number('How often does it happen?', typeof v === 'number' ? v / 10 : 50, { least: 1, most: 100, step: 5, unit: 'times in a hundred', often: [10, 25, 33, 50, 75, 90] }, (n) => give(path, i, { n: Math.round(n * 10) })); return; }
    if (sh === 'later') { number1('By how much?', 'hours', { least: 0.25, most: 23, step: 1, often: [1, 2, 3, 6, 12] }, (n) => (typeof v === 'number' && v < 0 ? -n : n)); return; }
    if (sh === 'strikes') { pickHour('What time is it then?', typeof v === 'number' ? Math.round((v * 1000) / 24) : 500, (n) => give(path, i, { h: Math.round((n * 24) / 10) / 100 })); return; }
    if (k === 'n') { const sign = sh === 'add' && typeof v === 'number' && v < 0 ? -1 : 1; number1('How many?', '', {}, (n) => n * sign); return; }
    if (k === 'm') { number1('How near?', 'metres', { least: 0.1, most: 400, step: 1, often: [1, 2, 3, 5, 10, 20] }); return; }
    if (k === 'strength') { number1('How badly do they want it?', 'in ten', { least: 1, most: 10, often: [1, 3, 5, 8, 10] }); return; }
    if (sh === 'hour') { pickHour(k === 'from' ? 'From when?' : 'Until when?', typeof v === 'number' ? v : 250, (n) => give(path, i, { from: l.at['from'] ?? 250, to: l.at['to'] ?? 750, [k]: n })); return; }
    if (k === 'deed') { pickDeed((deed) => { give(path, i, { deed, to: undefined }); if (ruleOf(world(), deed)?.lists['on'] || DONE[deed]?.[1] !== undefined) fill(path, i, 'to'); }); return; }
    if (sh === 'did' && k === 'to') { const [deed] = l.at['to'] === undefined ? splitDeed(String(l.at['deed']), w) : [String(l.at['deed'])]; pickOne('To whom, or to what?', (to) => give(path, i, { deed, to }), { loose: false, anything: 'It does not matter', none: () => give(path, i, { deed, to: undefined }) }); return; }
    if (sh === 'make' && k === 'form') { pickSort('What is there now?', (_, form) => give(path, i, { form, kind: FORM.get(form)?.group === 'sign' || FORM.get(form)?.group === 'body' ? 'thing' : 'site' }), { formsOnly: true }); return; }
    if (sh === 'make' && k === 'stuff') { choose(app, 'What is it made of?', undefined, [{ all: Object.keys(STUFF).map((s) => ({ label: upper(spaced(s)), run: () => { ui.closeSheet(); give(path, i, { stuff: s }); } })) }]); return; }
    if (['text', 'says', 'name', 'as'].includes(k)) {
      const [title, hint] = sh === 'heard' ? ['What is heard?', 'What somebody standing there would hear or see happen.'] : sh === 'make' ? ['What is it called?', 'As it would be read on a label: What came back.'] : sh === 'owes' ? ['What for?', 'In a few words: a lamp lit in the rain.'] : sh === 'wants' ? ['What do they want, in their own words?', 'I should like to see the lamp lit again.'] : ['What do they say?', undefined], mark1 = typeof v === 'string' && /\{it\}|\{me\}/.test(v) ? ' {it} stands for the name of what it is done to, and {me} for whoever does it.' : '';
      ui.closeSheet(); askWords(title!, typeof v === 'string' ? v : undefined, { long: k !== 'name' && k !== 'as', ...(hint || mark1 ? { hint: `${hint ?? ''}${mark1}`.trim() } : {}) }, (s) => give(path, i, { [k]: s })); return;
    }
    // Everything that is left is somebody or something.
    pickOne(sh === 'gone' ? 'What is used up?' : sh === 'give' && k === 'o' ? 'What passes to them?' : sh === 'take' ? 'What do you pick up?' : sh === 'stands' || sh === 'swear' ? (k === 'o' ? 'Who stands behind it?' : 'What do they stand behind?') : sh === 'same' ? 'Which one is it?' : TITLES[k] ?? 'Who or what?', (x) => give(path, i, { [k]: REFERS[sh] === k && !isVar(x) ? { ref: x } : x }));
  };

  // ── adding a line ──
  const add = (path: Path, l: Line): void => {
    set(reshape(r, path, (x) => ({ lines: [...x.lines, l] })));
    const i = (listAt(r, path)?.lines.length ?? 1) - 1, gap = gapIn(l); if (gap !== undefined) fill(path, i, gap); else ui.closeSheet();
  };
  const it = (): Val | undefined => (kind === 'thread' || (kind === 'deed' && !r.lists['on']) ? undefined : '?it'), me = kind === 'law' ? '?it' : '?me';
  /** What somebody must have in hand, so that it can be spent. */
  const inHand = (): readonly string[] => [...(r.lists['on']?.lines ?? []), ...(r.lists['needs-that']?.lines ?? [])].flatMap((l) => (l.not ? [] : l.shape === 'hand' ? [String(l.at['v'])] : l.shape === 'carry' ? [idOf(l.at['o']) ?? ''] : l.shape === 'has' ? [String(l.at['what'])] : [])).filter(Boolean);
  const addNeed = (path: Path, title: string): void => {
    const on = path[0] === 'on' && path.length === 1, one = path.length > 1 && (path.includes('of') || path.includes('that')), s = path[0] === 'on' ? '?it' : it(), c = (label: string, small: string, shape: string, at: At = {}, more: Partial<Line> = {}): Choice => ({ label, small, run: () => add(path, { shape, at, ...more }) });
    const sort = c(on ? 'What sort of thing it is' : 'Something is a certain sort of thing', 'A lamp, a person, something made of glass', 'sort', { s }), state = c(on ? 'How it is' : 'Something is so', 'Lit, shut, whole, asleep', 'state', { s });
    const hand = one ? c('Something is in somebody\'s hands', 'One thing by its name', 'carry', { s: me }) : c(kind === 'law' ? 'It has something in hand' : 'You have something in your hand', 'Any jar, or one jar in particular', 'hand', { s: me, v: free() });
    const near = c(kind === 'thread' ? 'You come close to something' : 'Two things are near each other', 'Within so many metres', 'near', { a: kind === 'thread' ? '?me' : s ?? '?me', b: undefined, m: 4 }), did = c('You have done something', 'A deed of this world, or looked, or talked', 'did', { s: '?me' });
    choose(app, title, undefined, [{ all: [
      ...(on ? [sort, state, c('It is this one and no other', 'Chosen by its name', 'same', { a: '?it' })] : kind === 'thread' ? [did, near, hand, state] : [hand, state, sort, near]),
      c('There is enough of something', 'At least three oil, no more than one name', 'count', { s, n: 1, how: 'atLeast' }),
      c('Something else is so', 'Anything a thing can be asked: blessed, waits for, afraid of', 'said', { s }),
      ...(on ? [near] : kind === 'deed' ? [did] : []),
      c('Somebody stands behind it', 'They have sworn to it with their name', 'stands', { s, o: kind === 'law' ? undefined : '?me' }),
    ] }, { title: 'And', closed: on, all: [
      c('The hour is right', 'By day, by night, before noon', 'hour', { from: 250, to: 750 }), ...(dials && dials.tide === 0 ? [] : [c('The water is high, or low', 'By the tide', 'tide', { o: 'high' })]), c('It is under a roof', 'Or out in the open', 'roof', { s: s ?? '?me' }),
      ...(one ? [] : [{ label: 'Any one of several', small: 'This is so, or that is', run: () => { add(path, { shape: 'any', at: {}, in: { of: { lines: [] } } }); addNeed([...path, (listAt(r, path)?.lines.length ?? 1) - 1, 'of'], 'What is the first of them?'); } }]),
    ] }]);
  };
  const addEffect = (path: Path, title: string): void => {
    const cost = path[0] === 'costs', s = it(), held = inHand(), c = (label: string, small: string, shape: string, at: At = {}, more: Partial<Line> = {}): Choice => ({ label, small, run: () => add(path, { shape, at, ...more }) });
    // What is spent has to be in hand, so asking for the one asks for the other.
    const spend: Choice = held.length > 0 || kind !== 'deed' ? c('Something is used up', kind === 'deed' ? 'It has to be in your hand' : 'It is not there any more', 'gone', { o: held.length === 1 && kind === 'deed' ? held[0] : undefined }) : { label: 'Something in your hand is used up', small: 'You will need to have it first', run: () => pickSort('What is used up?', (by1, what) => { const v = free(); r = reshape(r, ['needs-that'], (l) => ({ lines: [...l.lines, { shape: 'hand', at: { s: '?me', v, by: by1, what } }] })); add(path, { shape: 'gone', at: { o: v } }); }) };
    const less = c(cost ? 'There is less of something' : 'There is more of something, or less', 'Oil, courage, turns left', 'add', { s, n: cost ? -1 : 1 }), state = c('Something changes', 'It is lit, shut, broken', 'become', { s }), pass = c('Something changes hands', 'From you to somebody', 'give', { o: held.length === 1 ? held[0] : undefined }), owe = c('Somebody owes somebody', 'A debt that is written down', 'owes', { s: me }), other = c('Something else is so from then on', 'Anything a thing can be asked', 'set', { s }), no = c('Something stops being so', 'It is not so any more', 'lose', { s });
    choose(app, title, undefined, [{ all: cost ? [spend, less, owe, pass, state, no] : [state, c('Something is heard', 'What anybody standing there would hear or see', 'heard'), ...(kind === 'thread' ? [] : [less, spend]), c('There is something new', 'It lies where you stand', 'make', { id: '?made', kind: 'thing' }), pass] },
      { title: 'And', closed: true, all: [...(cost ? [other] : [other, no, owe, c('You pick something up', 'It is in your hand', 'take'), c('The hour moves on', 'Or back, and the sun with it', 'later', { n: 1 }), c('It is another hour from then on', 'Dawn, noon, the middle of the night', 'strikes')]), c('Somebody comes to want something', 'And goes about getting it', 'wants', { s: kind === 'thread' ? undefined : s }), c('Somebody has something new to say', 'To whoever talks to them', 'tells', { s: kind === 'thread' ? undefined : s }), c('Somebody stands behind something', 'With their name', 'swear', { s, o: me }), c('One more answer is added', 'Where there may be several', 'also', { s }),
        ...(path.some((k) => k === 'then' && path[0] !== 'lost') || path.includes('else') ? [] : [{ label: 'Something happens only sometimes', small: 'One time in two, or in ten', run: () => { add(path, { shape: 'chance', at: { n: 500 }, in: { then: { lines: [] } } }); addEffect([...path, (listAt(r, path)?.lines.length ?? 1) - 1, 'then'], 'What happens then?'); } }])] }]);
  };

  // ── as it is laid out ──
  /** What is quoted keeps its marks with it, so that neither is left alone on a line. */
  const quoted = (bits: readonly Bit[]): readonly Bit[] => bits.map((b, i): Bit => {
    const a = bits[i - 1], c = bits[i + 1]; if (typeof b !== 'string') return typeof a === 'string' && a.endsWith('“') && typeof c === 'string' && c.startsWith('”') ? { ...b, text: `“${b.text}”` } : b;
    const open = typeof c === 'object' && b.endsWith('“') && typeof bits[i + 2] === 'string' && (bits[i + 2] as string).startsWith('”'), shut = typeof a === 'object' && b.startsWith('”') && typeof bits[i - 2] === 'string' && (bits[i - 2] as string).endsWith('“');
    return b.slice(shut ? 1 : 0, open ? -1 : undefined);
  });
  const holed = (bits: readonly Bit[], tap: (k: string) => void): Child[] => quoted(bits).map((b) => (typeof b === 'string' ? b : h('button', { type: 'button', class: `hole${b.empty ? ' empty' : ''}`, onclick: () => { try { tap(b.hole); } catch (e) { ui.wrong(e); } } }, b.text)));
  /** `may`: it can be left as it is. */
  const hole = (text: string | undefined, ask: string, tap: () => void, may = false): HTMLElement => h('button', { type: 'button', class: `hole${text !== undefined ? '' : may ? ' may' : ' empty'}`, onclick: () => { try { tap(); } catch (e) { ui.wrong(e); } } }, text ?? ask);
  const plus = (label: string, run: () => void): HTMLElement => h('button', { type: 'button', class: 'plus', onclick: () => { try { run(); } catch (e) { ui.wrong(e); } } }, label);
  const menu = (title: string, all: readonly Choice[]): HTMLElement => h('button', { type: 'button', class: 'more', 'aria-label': `Change or take out: ${title}`, onclick: () => choose(app, upper(title), undefined, [{ all }]) }, '⋯');
  const FLIPS: ReadonlySet<string> = new Set(['said', 'count', 'hour', 'tide', 'any', 'near', 'state', 'sort', 'carry', 'has', 'stands', 'did', 'same', 'roof']);
  /** What has to be in somebody's hands and cannot come there is said beside the line that asks for it, with the way to mend it. */
  const lifting = (l: Line): HTMLElement | null => {
    if (l.not || (l.shape !== 'hand' && l.shape !== 'carry')) return null;
    const one = l.shape === 'carry' ? idOf(l.at['o']) : null; if (one !== null && isVar(one)) return null;
    const all = l.shape === 'carry' ? (one === null ? [] : everything().filter((x) => x.id === one)) : l.at['what'] === undefined ? null : everything().filter((x) => x.body && world().get(x.id, String(l.at['by'])) === l.at['what']); if (all === null) return null;
    if (all.length === 0) return l.shape === 'carry' ? null : h('div', { class: 'within' }, h('p', { class: 'meta' }, `There is not ${an(spaced(String(l.at['what'])))} anywhere in this world yet. Somebody has to begin one, or some deed has to make one.`));
    if (all.some((x) => world().get(x.id, 'carried') === true || world().facts.some((f) => f.p === 'carrying' && idOf(f.o) === x.id))) return null;
    return h('div', { class: 'within' }, h('p', { class: 'meta' }, `Nobody can pick ${all.length === 1 ? 'it' : 'one'} up yet. It has not been said that one person can lift ${all.length === 1 ? w.name(all[0]!.id) : 'any of them'}.`), ...all.slice(0, 3).map((x) => h('div', {}, plus(`Say that ${w.name(x.id)} can be lifted`, () => { lent.landed(plv.put(app.u, x.id, 'carried', true), `${upper(w.name(x.id))} can be picked up now.`); lent.redraw(); }))));
  };
  const row = (path: Path, i: number, l: Line, t: Talk): HTMLElement => {
    const on = path[0] === 'on' && path.length === 1 ? 'on' : '', bits = phrase(l, t, on), out = (): void => { ui.closeSheet(); set(reshape(r, path, (x) => ({ ...x, lines: x.lines.filter((_, n) => n !== i) }))); };
    const all: Choice[] = [...(FLIPS.has(l.shape) ? [{ label: 'Say the opposite', small: flat(phrase({ ...l, not: !l.not }, t, on)), run: () => { ui.closeSheet(); flip(path, i); } }] : []), ...(['said', 'set', 'also'].includes(l.shape) && l.at['p'] !== undefined ? [{ label: 'Ask something else about it', run: () => fill(path, i, 'p') }] : []),
      ...(l.shape === 'make' && l.at['stuff'] === undefined ? [{ label: 'Say what it is made of', run: () => fill(path, i, 'stuff') }] : []), ...(l.shape === 'wants' ? [{ label: 'Say how badly they want it', run: () => { ui.closeSheet(); give(path, i, { strength: l.at['strength'] ?? 5 }); fill(path, i, 'strength'); } }] : []), ...(l.shape === 'tells' ? [{ label: l.at['once'] === true ? 'They say it whenever they are asked' : 'They say it only once', run: () => { ui.closeSheet(); give(path, i, { once: l.at['once'] === true ? undefined : true }); } }] : []),
      { label: 'Take this line out', run: out }];
    const inner = (key: string, title: string, end: boolean, plus1: string, most = 99): HTMLElement => { const p1 = [...path, i, key], n = listAt(r, p1)?.lines.length ?? 0; return h('div', { class: 'within' }, title ? h('p', { class: 'meta' }, title) : null, ...rows(p1, t), n < most ? plus(plus1, () => (end ? addEffect(p1, title || 'What happens?') : addNeed(p1, title || 'What has to be so?'))) : null); };
    return h('div', { class: 'lineof' }, h('p', {}, ...holed(bits, (k) => fill(path, i, k))), menu(flat(bits), all), lifting(l),
      l.shape === 'any' ? inner('of', '', false, 'Or this') : null, l.shape === 'wants' ? inner('that', 'They have it when', false, 'Say when they have it', 1) : null, l.shape === 'tells' ? inner('when', 'They say it only when', false, 'Say when') : null,
      l.shape === 'chance' ? inner('then', '', true, 'And this') : null, l.shape === 'chance' ? inner('else', 'Otherwise', true, 'Something else happens otherwise') : null);
  };
  const rows = (path: Path, t: Talk): HTMLElement[] => (listAt(r, path)?.lines ?? []).map((l, i) => row(path, i, l, t));
  const part = (title: string, ...kids: Child[]): HTMLElement => h('section', { class: 'page-part' }, h('h2', {}, title), ...kids);
  const list = (title: string, p: string, t: Talk, more: string, run: () => void, ...under: Child[]): HTMLElement => part(title, ...rows([p], t), plus(more, run), ...under);
  const raw = (): HTMLElement | null => { const all = Object.entries(r.raw); return all.length === 0 ? null : part('Written in marks, and kept as it is', ...all.map(([p, v]) => h('p', { class: 'meta' }, `${upper(asked(p))}: `, h('code', {}, canonical(v))))); };
  const line = (p: string, title: string, ask: string, hint: string, long = true): HTMLElement => { const v = r.at[p]; return h('p', { class: 'run' }, title, ' ', hole(typeof v === 'string' ? `“${plain(v, w)}”` : undefined, ask, () => askWords(upper(asked(p)), typeof v === 'string' ? v : undefined, { hint, long, label: hint ? upper(title.replace(/[,:]$/, '')) : title }, (s) => setAt(p, s)), true)); };

  const free1 = (): HTMLElement => h('p', { class: 'run' }, (r.lists['costs']?.lines.length ?? 0) > 0 ? 'It is so cheap because ' : 'It costs nothing, because ', hole(typeof r.at['costless-because'] === 'string' ? plain(r.at['costless-because'], w) : undefined, 'say why', () => askWords('Why is it free?', String(r.at['costless-because'] ?? ''), { hint: 'A thing that costs nothing needs a reason: looking takes nothing from anybody.', long: true }, (s) => setAt('costless-because', s))));
  const spots = (then: (v: Val | undefined) => void): void => {
    const all = everything().filter((x) => x.body && (world().get(x.id, 'at') !== undefined || x.near)), one = (x: (typeof all)[number]): Choice => ({ label: x.name, small: x.near && here !== undefined ? `In ${w.name(here)}` : x.kind, run: () => { ui.closeSheet(); then({ ref: x.id }); } });
    choose(app, 'Where should they be shown the way to?', 'A light stands there until the step is done.', [{ all: all.filter((x) => x.near).map(one) }, { title: 'Elsewhere', closed: true, all: all.filter((x) => !x.near).map(one) }, { all: [{ label: 'Nowhere in particular', run: () => { ui.closeSheet(); then(undefined); } }] }]);
  };
  const step = (s: Step, i: number, t: Talk): HTMLElement => {
    const n = r.steps!.length, put1 = (f: (x: Step) => Step): void => set({ ...r, steps: r.steps!.map((x, k) => (k === i ? f(x) : x)) }), move = (d: number): void => { ui.closeSheet(); const l = [...r.steps!], [x] = l.splice(i, 1); l.splice(i + d, 0, x!); set({ ...r, steps: l }); };
    const at = s.at, spot = isRef(at) ? w.name(at.ref) : listOf(at)?.length === 2 ? 'a spot on the ground' : undefined;
    return h('section', { class: 'step' }, h('h3', {}, n === 1 ? 'The one step' : i === 0 ? 'First' : i === n - 1 ? 'And last' : `Then, step ${num(i + 1)}`, menu(`step ${num(i + 1)}`, [...(i > 0 ? [{ label: 'Put it earlier', run: () => move(-1) }] : []), ...(i < n - 1 ? [{ label: 'Put it later', run: () => move(1) }] : []), { label: 'Take this step out', run: () => { ui.closeSheet(); set({ ...r, steps: r.steps!.filter((_, k) => k !== i) }); } }])),
      h('p', { class: 'run' }, 'Say ', hole(s.says ? `“${plain(s.says, w)}”` : undefined, 'what they should do', () => sayStep(i))), s.done ? h('p', { class: 'run' }, 'It is done when') : null, ...rows(['step', i, 'done'], t), plus(s.done ? 'And when this is so too' : 'Say when it is done', () => addNeed(['step', i, 'done'], 'When is it done?')),
      s.more?.['done'] !== undefined ? h('p', { class: 'meta' }, 'It is done when: ', h('code', {}, canonical(s.more['done']))) : null,
      h('p', { class: 'run' }, 'Show them the way to ', hole(spot ?? 'nowhere in particular', '', () => spots((v) => put1(({ at: _, ...x }) => ({ ...x, ...(v === undefined ? {} : { at: v }) }))))));
  };
  const sayStep = (i: number): void => { const s = r.steps![i]!; askWords('What should they do?', s.says, { hint: 'As you would tell somebody beside you: Light the lamp by the door.', long: true }, (says) => { set({ ...r, steps: r.steps!.map((x, k) => { if (k !== i) return x; const { says: _, ...y } = x; return says === undefined ? y : { ...y, says }; }) }); if (says !== undefined && !r.steps![i]!.done && s.says === undefined) addNeed(['step', i, 'done'], 'When is it done?'); }); };

  // ── what can be done with what is on it ──
  const id = (): Id => r.id ?? DESK;
  const ready = (): void => { const no = wrongWith(r, w); if (no && !sameNow()) { shown = no; lent.redraw(); throw no; } };
  const attempt1 = (): void => {
    ready(); if (here === undefined) throw new Refusal('no-place', 'There is nowhere in this world to try it in.', 'Begin a place first.');
    came = tryRule({ store: plv.store, u, place: here, rule: r, was, view: plv.view(u), w }); lent.redraw(); setTimeout(() => document.querySelector('.desk .came')?.scrollIntoView({ block: 'nearest', behavior: ui.reducedMotion ? 'auto' : 'smooth' }), 30);
  };
  /** Writes it into the world. */
  const stand = (): Id => {
    ready(); const name = String(r.at['name']);
    if (was === null) {
      const got = marksOf(r), { name: _, says, ...rest } = got, made = plv.add(u, { kind, name, ...(typeof says === 'string' ? { says } : {}), more: Object.entries(rest) });
      r = { ...r, id: made.id }; was = r; lent.landed(made, `${upper(name)}: it can be so now.`); return made.id;
    }
    const founded = opsOf(r, was, plv.view(u), id()).length > 0 && plv.view(u).of(id()).some((f) => f.axiom), to = founded ? plv.mine(u).u : u, ops = opsOf(r, was, plv.view(u), id(), to);
    if (ops.length > 0) { was = r; lent.landed(plv.say(to, ops, { note: `${upper(name)}: changed.` }), `${upper(name)} goes by what you wrote now.`); }
    return id();
  };
  const TRIED = 'Tried';
  const foot = (): HTMLElement[] => {
    const same1 = sameNow(), no = same1 ? null : wrongWith(r, w);
    return [
      ...(came ? [h('section', { class: 'came', 'aria-live': 'polite' }, h('h3', { class: 'sc' }, TRIED), ...came.says.map((s) => h('p', {}, s)), came.how ? h('p', { class: 'meta' }, came.how) : null)] : []),
      ...(no && !untouched() ? [h('p', { class: `wait ${shown ? 'no' : 'slate'}` }, `${no.message} ${no.next}`)] : []),
      h('div', { class: 'row', style: 'margin-top:20px' }, same1 ? null : ui.button('Let it stand', () => { const i = stand(); lent.leave(i, kind); }, { kind: 'main' }), ui.button('Try it', attempt1, { kind: same1 ? 'main' : 'plain' }), here === undefined ? null : ui.button(same1 ? 'Walk there and try it' : 'Walk and try it', async () => { const i = stand(); lent.leave(i, kind); await app.enter(app.u, here, { fresh: true, trying: true }); }, { kind: 'plain' }), ui.button('Put it away', () => lent.leave(r.id, kind), { kind: 'quiet' })),
      h('p', { class: 'meta', style: 'margin-top:8px' }, same1 ? 'Nothing here is changed yet.' : 'Nothing is so until you let it stand. Trying it changes nothing.'),
    ];
  };
  const likes = (): HTMLElement | null => {
    const all = world().kind(kind); if (!untouched() || all.length === 0) return null;
    return part('Begin from one like it', ...all.slice(0, 5).map((x) => question(app, likeOne(x))), all.length > 5 ? plus(`All ${num(all.length)} of them`, () => choose(app, 'Begin from one like it', 'It is copied, and the one you copy stays as it is.', [{ all: all.map(likeOne) }])) : null);
  };
  const likeOne = (x: Id): Choice => ({ label: upper(w.name(x)), small: cutTo(plain(world().text(x, 'says', world().text(x, 'stakes')), w), 100), run: () => { ui.closeSheet(); const c = ruleOf(world(), x); if (c) { const { id: _, ...rest } = c; set(rest); ui.tell('It is copied. Change what you like: the one you copied stays as it is.'); } } });

  const page = (): HTMLElement[] => {
    const t = talk(r, w), name = r.at['name'], says = r.at['says'], costs = (r.lists['costs']?.lines.length ?? 0) > 0, on = (r.lists['on']?.lines.length ?? 0) > 0, seconds = typeof r.at['takes'] === 'number' ? r.at['takes'] : 0.05;
    const top: Child[] = [h('style', {}, DESK_STYLE), h('p', { class: 'sc' }, was ? `${KINDLY[kind][0].replace(/^an? /, 'The ')}, taken apart` : `Begin ${KINDLY[kind][0]}`),
      h('h1', {}, hole(typeof name === 'string' ? name : undefined, kind === 'deed' ? 'What is done?' : kind === 'law' ? 'What is it called?' : 'What is the story called?', () => askWords(kind === 'deed' ? 'What is done?' : 'What is it called?', typeof name === 'string' ? name : undefined, { hint: kind === 'deed' ? 'As it would stand on a button: Light the lamp.' : kind === 'law' ? 'A few words: Lamps burn down.' : 'A few words: The last lamp.' }, (s) => setAt('name', s)))),
      h('p', { class: 'run' }, hole(typeof says === 'string' ? plain(says, w) : undefined, 'Say a word about why, if you like', () => askWords('What would you tell a newcomer about it?', typeof says === 'string' ? says : undefined, { long: true }, (s) => setAt('says', s)), true))];
    const needs = list(kind === 'law' ? 'So long as' : 'You need this to be so', 'needs-that', t, kind === 'law' ? 'Say what else has to be so' : 'Add a need', () => addNeed(['needs-that'], 'What has to be so first?'));
    const body: Child[] = kind === 'deed' ? [
      list(on ? 'It can be done to anything, when' : 'It is done where you stand, and to nothing in particular', 'on', t, on ? 'And when this is so of it' : 'Say what it is done to', () => addNeed(['on'], 'What can it be done to?')), needs,
      list('It costs', 'costs', t, costs ? 'Add a cost' : 'Say what it costs', () => addEffect(['costs'], 'What does it cost?'), !costs || r.at['costless-because'] !== undefined ? free1() : null),
      part('How', h('p', { class: 'run' }, 'It takes ', hole(seconds < 0.1 ? 'no time' : duration(seconds), '', () => number('How long does it take?', seconds < 0.1 ? 1 : seconds, { least: 0, most: 600, step: 1, unit: 'seconds', often: [0, 1, 2, 4, 10, 30], note: 'Whoever does it stands there until it is done.' }, (n) => setAt('takes', n))), ', from no more than ', hole(metres(typeof r.at['reach'] === 'number' ? r.at['reach'] : 2), '', () => number('From how far?', typeof r.at['reach'] === 'number' ? r.at['reach'] : 2, { least: 1, most: 100, step: 1, unit: 'metres', often: [1, 2, 3, 5, 10] }, (n) => setAt('reach', n))), ' away.')),
      list('Then', 'does', t, 'Add what comes of it', () => addEffect(['does'], 'What comes of it?')),
      part('If it cannot be done', line('refuses', 'Say', 'why not, and what to do instead', 'What somebody is told when something it needs is not so. If it needs nothing, it is what they are told when they cannot pay what it costs, and what is missing is said after it.'), ways()),
    ] : kind === 'law' ? [
      part('When', h('p', { class: 'run' }, 'It happens ', hole(r.at['each'] !== undefined ? `at each ${EACH[String(r.at['each'])] ?? String(r.at['each'])}` : typeof r.at['every'] === 'number' ? `every ${duration(r.at['every'])}` : r.lists['does'] || was ? 'only when somebody does it' : undefined, 'when?', pickWhen))),
      list(on ? 'To everything, when' : 'To the place itself', 'on', t, on ? 'And when this is so of it' : 'Say what it happens to', () => addNeed(['on'], 'What does it happen to?')), needs,
      ...(costs ? [list('It costs', 'costs', t, 'Add a cost', () => addEffect(['costs'], 'What does it cost?'))] : []), ...(r.at['costless-because'] !== undefined ? [part('And', free1())] : []),
      list('Then', 'does', t, 'Add what comes of it', () => addEffect(['does'], 'What comes of it?')), ...((r.at['each'] === undefined && r.at['every'] === undefined) || r.at['broken'] !== undefined ? [part('If somebody breaks it', line('broken', 'This happens:', 'say what', 'What happens to whoever breaks it, in words. Leave it empty if nobody can.'))] : []), ways(),
    ] : [
      part('At stake', line('stakes', 'If nobody does it:', 'say what is lost', 'What is lost if nobody does it. If you say, something has to change when it is done or lost.')),
      part('What to do, in order', ...(r.steps ?? []).map((s, i) => step(s, i, t)), plus((r.steps?.length ?? 0) === 0 ? 'Say the first thing to do' : 'And then', () => { set({ ...r, steps: [...(r.steps ?? []), {}] }); sayStep(r.steps!.length - 1); })),
      list('When the last step is done', 'after', t, 'Add what changes', () => addEffect(['after'], 'What changes when it is done?')),
      part('It can be lost', ...(r.lost ? [h('p', { class: 'run' }, 'It is lost when'), ...rows(['lost', 'when'], t)] : []), plus(r.lost?.when ? 'And when this is so too' : 'Say how it could be lost', () => addNeed(['lost', 'when'], 'When is it lost?')),
        ...(r.lost ? [h('p', { class: 'run' }, 'And then'), ...rows(['lost', 'then'], t), h('div', {}, plus('Add what changes', () => addEffect(['lost', 'then'], 'What changes when it is lost?'))), h('p', { class: 'run' }, 'They are told ', hole(r.lost.says ? `“${plain(r.lost.says, w)}”` : undefined, 'what?', () => askWords('What are they told?', r.lost?.says, { long: true }, (says) => { const { says: _, ...x } = r.lost ?? {}; set({ ...r, lost: { ...x, ...(says === undefined ? {} : { says }) } }); })))] : [])),
      part('And', h('p', { class: 'run' }, 'It ', hole(r.at['first'] === true ? 'is' : 'is not', '', () => setAt('first', r.at['first'] === true ? undefined : true)), ' where a newcomer begins.')),
    ];
    return [h('div', { class: 'desk' }, ...top, likes(), ...body, raw(), ...foot())];
  };
  /** Whose work it is. What follows from it is said to be brought by that, wherever the page tells why something happened. */
  function ways(): HTMLElement { const now = r.at['by'], said = h('p', { class: 'run' }, 'It is the work of ', hole(typeof now === 'string' ? now : 'law', '', () => choose(app, 'Whose work is it?', undefined, [{ all: ([['law', 'It could not have gone otherwise'], ['chance', 'It might have gone otherwise'], ['love', 'Somebody did it for somebody']] as const).map(([k, small]) => ({ label: upper(k), small, run: () => { ui.closeSheet(); setAt('by', k); } })) }])), '.'); return now === undefined ? h('details', { class: 'part' }, h('summary', {}, 'Whose work it is'), said) : said; }

  return { page, kind, u, get rule() { return r; }, unsaid: () => (was === null ? !untouched() : !sameNow()) };
}
