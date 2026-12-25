/**
 * Laws as verbs: patterns over facts, what a deed costs and what it changes.
 *
 * A variable holds a Val: ?me, ?it and ?place are {ref: id}. In subject, near, take, give, gone, make and has slots a ref is read as its id. Variables are
 * filled at any depth inside an effect's value. Carried things are always visible as (being, carrying, {ref}), first match in id order.
 * A deed is not ready unless every cost can be paid: `add` may not take a number below 0, `drop` needs the value there, `gone` and `give` need the thing
 * in hand; the refusal names the cost, after whatever the deed itself says when it `refuses`.
 *
 * `{add: ["?place", "hour", 1]}` moves the hour on by one, and `{set: ["?place", "hour", 6]}` makes it six: where the day runs it runs on from there.
 */
import type { Cause, Cond, Deed, Effect, Exit, Id, SimEvent, SimState, Val, World } from './types.js';
import type { Want } from './minds.js';
import { FORM, ID_SHAPE, LIMITS, PREDICATES, TICKS, asOf, filed, isRef } from './vocab.js';
import { die, mix, tag } from './fixed.js';
import { by, canonical } from './bytes.js';

/** What a pattern is read against: the world as it is, or as somebody believes it to be. */
export interface Field {
  readonly hour: number;
  readonly tideHigh: boolean;
  /** Values of (s, p) now: state first, then lore. */
  values(s: Id, p: string): readonly Val[];
  /** Everything that has a value for p, in id order. */
  subjects(p: string): readonly Id[];
  /** mm between two entities, edge to edge for a body that stands there, or null when either is not here. */
  distance(a: Id, b: Id): number | null;
  /** Whether something with a roof stands over it. */
  sheltered(id: Id): boolean;
}
/** One side of a dispute about a body: the claim it rests on, in its own words, and whether it is the side being walked. */
export interface Account { readonly key: string; readonly says: string; readonly now: boolean }
/** What the engine's own deeds ask about besides. */
export interface House {
  name(id: Id): string;
  /** Names a thing needs here before it bears weight. */
  readonly firm: number;
  /** How many things someone may stand behind at once. 0: no limit. */
  word(who: Id): number;
  accounts(id: Id): readonly Account[];
  /** The paradox a body stands for, if any. */
  dispute(id: Id): string | null;
  exit(id: Id): Exit | undefined;
}
/** What a condition or effect is evaluated in. */
export interface Scene extends Field, House {
  readonly state: SimState;
  readonly world: World;
  /** Where a thing comes to lie when this being sets it down, mm and turn. */
  lay(who: Id): readonly [number, number, number, number];
  /** Told before a fact changes, for whoever must remember how things looked. */
  changing?(s: Id, p: string, before: readonly Val[]): void;
  /** Told after a thing has been put somewhere, picked up or used up. */
  moved?(id: Id): void;
  /** What has to be written down so that it is this hour now, 0 to 24: the hour that is kept is the one at the first tick, and the day has gone on since. */
  hourAs?(hour: number): number;
}
export type Bind = Readonly<Record<string, Val>>;

// ── values ──────────────────────────────────────────────────────────────────────────────

/** The entity a slot names. */
export const idOf = (v: Val | undefined): Id | null => (typeof v === 'string' ? v : isRef(v) ? v.ref : null);
/** The same, where something is to be done to it: a sentence is no entity, and what is done to one could not be told afterwards. */
export const entryOf = (v: Val | undefined): Id | null => { const id = idOf(v); return id !== null && ID_SHAPE.test(id) ? id : null; };
const isVar = (v: unknown): v is string => typeof v === 'string' && v.charCodeAt(0) === 63;
type Fields = Readonly<Record<string, Val>>;
const mapOf = (v: Val | undefined): Fields | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Fields : null);
const isList = (v: Val | undefined): v is readonly Val[] => Array.isArray(v);
type Triple = readonly [s: string, p: string, o: Val];
/** Whether a way out is named for the way itself, "up the cart track", and not for the place it leads to. */
export const isWay = (name: string): boolean => /^(?:up|down|in|out|on|back|over|across|through|along|into|to|under|past|(?:north|south|east|west) (?:to|along|over|across|through|by|up|down|into))\s/i.test(name);
export const isTriple = (c: Cond): c is Triple => Array.isArray(c);

/** Whether two values say the same thing. In what part a ref was named does not count. */
export function sameVal(a: Val, b: Val): boolean {
  if (a === b) return true;
  if (isRef(a) || isRef(b)) return idOf(a) !== null && idOf(a) === idOf(b);
  if (isList(a) && isList(b)) return a.length === b.length && a.every((x, i) => sameVal(x, b[i] as Val));
  const m = mapOf(a), n = mapOf(b);
  if (!m || !n) return false;
  const k = Object.keys(m);
  return k.length === Object.keys(n).length && k.every((x) => Object.hasOwn(n, x) && sameVal(m[x] as Val, n[x] as Val));
}
const includes = (vs: readonly Val[], v: Val): boolean => vs.some((x) => sameVal(x, v));
const sorted = (vs: readonly Val[]): Val[] => (vs.length < 2 ? [...vs] : vs.map((v) => [canonical(v), v] as const).sort((a, b) => by(a[0], b[0])).map(([, v]) => v));

/** Fills in every variable that is bound, at any depth. */
export function fill(v: Val, b: Bind): Val {
  if (typeof v === 'string') return isVar(v) ? b[v] ?? v : v;
  if (typeof v !== 'object' || v === null) return v;
  if (isList(v)) return v.map((x) => fill(x, b));
  if (isRef(v) && isVar(v.ref)) { const id = idOf(b[v.ref]); return id === null ? v : { ...v, ref: id }; }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, b)]));
}
const slot = (s: string, b: Bind): Id | null => (isVar(s) ? idOf(b[s]) : s);

/** Finds what a pattern stands for in a value, or null when it does not fit. */
function match(pattern: Val, v: Val, b: Bind): Bind | null {
  if (isVar(pattern)) { const had = b[pattern]; return had === undefined ? { ...b, [pattern]: v } : sameVal(had, v) ? b : null; }
  if (isRef(pattern) && isVar(pattern.ref)) { const id = idOf(v), had = idOf(b[pattern.ref]); return id === null || !isRef(v) ? null : had === null ? { ...b, [pattern.ref]: { ref: id } } : had === id ? b : null; }
  const pm = isRef(pattern) ? null : mapOf(pattern), vm = mapOf(v);
  if (pm && vm) {
    let now: Bind | null = b;
    for (const k of Object.keys(pm).sort(by)) { if (!Object.hasOwn(vm, k)) return null; now = match(pm[k] as Val, vm[k] as Val, now); if (!now) return null; }
    return now;
  }
  if (isList(pattern) && isList(v)) {
    if (pattern.length !== v.length) return null;
    let now: Bind | null = b;
    for (let i = 0; i < pattern.length && now; i++) now = match(pattern[i] as Val, v[i] as Val, now);
    return now;
  }
  return sameVal(pattern, v) ? b : null;
}

// ── patterns ────────────────────────────────────────────────────────────────────────────

const count = (vs: readonly Val[]): number => (vs.length === 1 && typeof vs[0] === 'number' ? vs[0] : vs.length);
/** Bindings under which every condition holds; the first in a stable order, or null and the condition that failed. Counts steps, not time: past LIMITS.bindSteps a condition fails, the same everywhere. */
export function satisfy(conds: readonly Cond[], bind: Bind, scene: Field): { readonly bind: Bind } | { readonly failed: Cond } {
  let steps = 0, deepest = 0;
  const holds = (c: Cond, b: Bind, next: (b: Bind) => Bind | null): Bind | null => {
    if (++steps > LIMITS.bindSteps) return null;
    if (isTriple(c)) {
      const [s, p, o] = c, id = slot(s, b);
      const open = id === null, among = open ? scene.subjects(p) : [id], whole = isVar(o) && b[o] !== undefined ? b[o] as Val : o;
      for (const x of among) {
        for (const v of scene.values(x, p)) {
          if (++steps > LIMITS.bindSteps) return null;
          const m = match(whole, v, open ? { ...b, [s]: { ref: x } } : b), got = m && next(m);
          if (got) return got;
        }
      }
      return null;
    }
    if ('not' in c) return holds(c.not, b, (x) => x) ? null : next(b);
    if ('any' in c) { for (const a of c.any) { const got = holds(a, b, next); if (got) return got; } return null; }
    if ('atLeast' in c || 'atMost' in c) {
      const [s, p, n] = 'atLeast' in c ? c.atLeast : c.atMost, id = slot(s, b);
      for (const x of id === null ? scene.subjects(p) : [id]) {
        const k = count(scene.values(x, p));
        if ('atLeast' in c ? k < n : k > n) continue;
        const got = next(id === null ? { ...b, [s]: { ref: x } } : b);
        if (got) return got;
      }
      return null;
    }
    if ('near' in c) {
      const [s, t, m] = c.near, a = slot(s, b), z = slot(t, b);
      for (const x of a === null ? scene.subjects('kind') : [a]) for (const y of z === null ? scene.subjects('kind') : [z]) {
        if (++steps > LIMITS.bindSteps) return null;
        const d = x === y && (a === null || z === null) ? null : scene.distance(x, y);
        if (d === null || d > m * 1000) continue;
        const got = next({ ...b, ...(a === null ? { [s]: { ref: x } } : {}), ...(z === null ? { [t]: { ref: y } } : {}) });
        if (got) return got;
      }
      return null;
    }
    if ('has' in c) {
      const me = idOf(b['?me']), what = slot(c.has, b);
      if (me === null) return null;
      for (const v of scene.values(me, 'carrying')) {
        const x = idOf(v);
        if (x === null || !(what === null || x === what || ['kind', 'form', 'stuff'].some((p) => includes(scene.values(x, p), what)))) continue;
        const got = next(what === null ? { ...b, [c.has]: { ref: x } } : b);
        if (got) return got;
      }
      return null;
    }
    if ('same' in c) { const a = slot(c.same[0], b), z = slot(c.same[1], b); return a !== null && a === z ? next(b) : null; }
    if ('sheltered' in c) { const id = slot(c.sheltered, b); return id !== null && scene.sheltered(id) ? next(b) : null; }
    if ('hour' in c) { const [from, to] = c.hour, h = scene.hour; return (from <= to ? h >= from && h < to : h >= from || h < to) ? next(b) : null; }
    return (c.tide === 'high') === scene.tideHigh ? next(b) : null;
  };
  const from = (i: number, b: Bind): Bind | null => {
    const c = conds[i];
    if (c === undefined) return b;
    if (i > deepest) deepest = i;
    return holds(c, b, (x) => from(i + 1, x));
  };
  const got = from(0, bind);
  return got ? { bind: got } : { failed: conds[deepest] as Cond };
}
/** How near a wish is to being so, 0 to 1000. A number or a count of values may be part of the way there; for several conditions, how far down the list they hold together. */
export function progress(goal: readonly Cond[], bind: Bind, f: Field): number {
  const got = satisfy(goal, bind, f);
  if ('bind' in got) return 1000;
  if (goal.length > 1) return Math.min(990, Math.floor((goal.indexOf(got.failed) * 1000) / goal.length));
  const c = goal[0] as Cond;
  if (isTriple(c)) return 0;
  if ('atLeast' in c || 'atMost' in c) {
    const [s, p, n] = 'atLeast' in c ? c.atLeast : c.atMost, id = slot(s, bind), k = id === null ? 0 : count(f.values(id, p));
    return 'atLeast' in c ? Math.min(990, Math.max(0, Math.floor((k * 990) / Math.max(1, n)))) : Math.max(0, 990 - Math.floor((k - n) * 10));
  }
  if ('any' in c) return c.any.reduce((m, a) => Math.max(m, progress([a], bind, f)), 0);
  return 0;
}

// ── reading deeds out of claims ─────────────────────────────────────────────────────────

const asId = (v: Val | undefined): string | null => { const id = idOf(v); return id !== null && id.length > 0 && id.length <= LIMITS.id ? id : null; };
const pair = (v: Val | undefined): [string, string] | null => { const l = isList(v) ? v : [], a = asId(l[0]), b = asId(l[1]); return a !== null && b !== null ? [a, b] : null; };
const triple = (v: Val | undefined): [string, string, Val] | null => { const l = isList(v) ? v : [], s = asId(l[0]), p = l[1], o = l[2]; return l.length === 3 && s !== null && typeof p === 'string' && o !== undefined ? [s, p, o] : null; };
const counted = (v: Val | undefined): [string, string, number] | null => { const t = triple(v); return t && typeof t[2] === 'number' ? [t[0], t[1], t[2]] : null; };

function readCond(said: Val, deep: number): Cond | null {
  if (deep > LIMITS.depth) return null;
  if (isList(said)) return triple(said);
  const v = mapOf(said);
  if (!v) return null;
  if (v['not'] !== undefined) { const c = readCond(v['not'], deep + 1); return c && { not: c }; }
  if (isList(v['any'])) { const cs = v['any'].map((x) => readCond(x, deep + 1)); return cs.every((c): c is Cond => c !== null) && cs.length > 0 ? { any: cs } : null; }
  if (v['atLeast'] !== undefined) { const t = counted(v['atLeast']); return t && { atLeast: t }; }
  if (v['atMost'] !== undefined) { const t = counted(v['atMost']); return t && { atMost: t }; }
  if (isList(v['near'])) { const p = pair(v['near']), m = v['near'][2]; return p && typeof m === 'number' ? { near: [p[0], p[1], m] } : null; }
  if (v['has'] !== undefined) { const s = asId(v['has']); return s === null ? null : { has: s }; }
  if (v['same'] !== undefined) { const p = pair(v['same']); return p && { same: p }; }
  if (v['sheltered'] !== undefined) { const s = asId(v['sheltered']); return s === null ? null : { sheltered: s }; }
  if (isList(v['hour'])) { const [a, b] = v['hour']; return typeof a === 'number' && typeof b === 'number' ? { hour: [a, b] } : null; }
  return v['tide'] === 'high' || v['tide'] === 'low' ? { tide: v['tide'] } : null;
}
/** The longest list of patterns or effects that is read. */
export const LONGEST = 64;
/** A list of patterns out of a claim, or one pattern standing alone. Null when any of it is not one, or when it is longer than can be read: half a law is not a law. */
export function readConds(v: Val | undefined): Cond[] | null {
  if (v === undefined || v === null) return [];
  if (!isList(v) || (v.length === 3 && typeof v[1] === 'string' && asId(v[0]) !== null)) { const c = readCond(v, 0); return c && [c]; }
  if (v.length > LONGEST) return null;
  const cs = v.map((x) => readCond(x, 0));
  return cs.every((c): c is Cond => c !== null) ? cs : null;
}
/** A list of effects out of a claim. Null as with patterns. A world act is left out, whatever else is there. */
export function readEffects(v: Val | undefined, deep = 0): Effect[] | null {
  if (v === undefined || v === null) return [];
  if (deep > LIMITS.depth || (isList(v) && v.length > LONGEST)) return null;
  const out: Effect[] = [];
  for (const x of isList(v) ? v : [v]) {
    const e = mapOf(x);
    if (!e) return null;
    if (e['world'] !== undefined) continue;
    const word = (k: string): string | undefined => (typeof e[k] === 'string' ? e[k] : undefined);
    if (e['set'] !== undefined || e['also'] !== undefined) { const t = triple(e['set'] ?? e['also']); if (!t) return null; out.push(e['set'] !== undefined ? { set: t } : { also: t }); continue; }
    if (isList(e['drop'])) { const p = pair(e['drop']), o = e['drop'][2]; if (!p) return null; out.push({ drop: o === undefined ? p : [p[0], p[1], o] }); continue; }
    if (e['add'] !== undefined) { const t = counted(e['add']); if (!t || !Number.isFinite(t[2])) return null; out.push({ add: t }); continue; }
    if (e['take'] !== undefined) { const s = asId(e['take']); if (s === null) return null; out.push({ take: s }); continue; }
    if (e['give'] !== undefined) { const p = pair(e['give']); if (!p) return null; out.push({ give: p }); continue; }
    if (e['gone'] !== undefined) { const s = asId(e['gone']); if (s === null) return null; out.push({ gone: s }); continue; }
    if (word('say') !== undefined) { out.push({ say: word('say') as string }); continue; }
    const m = mapOf(e['make']), c = mapOf(e['chance']);
    if (m) {
      const id = asId(m['id']), text = (k: string): string | undefined => (typeof m[k] === 'string' ? m[k] : undefined);
      if (id === null) return null;
      const form = text('form'), name = text('name'), stuff = text('stuff');
      out.push({ make: { id, kind: text('kind') ?? 'thing', ...(form === undefined ? {} : { form }), ...(name === undefined ? {} : { name }), ...(stuff === undefined ? {} : { stuff }) } });
      continue;
    }
    if (c) {
      const then = readEffects(c['then'], deep + 1), other = c['else'] === undefined ? undefined : readEffects(c['else'], deep + 1);
      if (typeof c['in1000'] !== 'number' || !then || other === null) return null;
      out.push({ chance: { in1000: c['in1000'], then, ...(other === undefined ? {} : { else: other }) } });
      continue;
    }
    return null;
  }
  return out;
}
/** A want out of a claim: plain words, or {that, says, strength}. */
export function readWant(v: Val): Want | null {
  if (typeof v === 'string') return { says: v, strength: 1 };
  const w = mapOf(v);
  if (!w) return null;
  const that = w['that'] === undefined ? [] : readConds(w['that']), says = w['says'], strength = w['strength'];
  if (!that) return null;
  const one: Cond | undefined = that.length > 1 ? undefined : that[0];
  return { ...(one ? { that: one } : {}), ...(typeof says === 'string' ? { says } : {}), strength: typeof strength === 'number' ? strength : 5 };
}
export interface Tell { readonly text: string; readonly when: readonly Cond[]; readonly once: boolean }
/** Something a person will say: plain words, or {text, when, once}. */
export function readTell(v: Val): Tell | null {
  if (typeof v === 'string') return { text: v, when: [], once: false };
  const t = mapOf(v), text = t?.['text'], when = t ? readConds(t['when']) : null;
  return typeof text === 'string' && when ? { text, when, once: t?.['once'] === true } : null;
}

/**
 * The engine's own. Their conditions are partly in `on` and `when`, for whoever plans with them, and partly in attempt(), for what a pattern cannot ask.
 * Named here in the words of a card; phrase() says them of a particular thing.
 */
const own = (id: string, name: string, why: string, reach: number, takes: number, cause: Cause, on: readonly Cond[], then: readonly Effect[], pays: readonly Effect[] = []): Deed =>
  ({ id, name, why, reach, takes, cause, on, when: [], pays, then });
const KIND: Cond = ['?it', 'kind', '?kind'], PERSON: Cond = ['?it', 'kind', 'person'];
export const OWN: readonly Deed[] = [
  own('ask', 'Ask for their word', 'They come to want it too. You owe them for it.', 3, 20, 'love', [PERSON, ['?what', 'vouched', '?me']],
    [{ also: ['?it', 'wants', { that: ['?what', 'vouched', '?it'], says: 'I said I would stand behind it.', strength: 8 }] }], [{ also: ['?me', 'owes', '?it'] }]),
  own('converge', 'Bring the two together', 'Both histories become one. What only one side has changed since they parted is changed. Where both have spoken since, both stay, side by side.', 3, 20, 'love', [['?it', 'form', 'waystone'], ['?it', 'leads-to', '?there']], [{ world: 'converge', on: '?it' }]),
  own('cross', 'Cross', 'What you have done here is kept, and you go on.', 3, 10, 'chance', [['?it', 'leads-to', '?there']], [{ world: 'cross', on: '?it' }]),
  own('give', 'Give it', 'It leaves your hands for theirs.', 2, 10, 'love', [PERSON, ['?me', 'carrying', '?what']], [{ give: ['?what', '?it'] }]),
  own('hold', 'Hold a moment', 'This moment is kept as a universe of its own, and you can come back to it.', 3, 20, 'chance', [['?it', 'form', 'waystone']], [{ world: 'branch', on: '?it' }]),
  own('look', 'Look closely', 'What is it, and who says so?', 1000, 1, 'chance', [KIND], []),
  own('put', 'Put it down', 'It lies where you leave it.', 1000, 6, 'chance', [['?me', 'carrying', '?it']], [{ give: ['?it', '?place'] }]),
  own('settle', 'Settle it', 'Two accounts cannot both be so. Say how it is.', 6, 20, 'law', [KIND], [{ world: 'settle', on: '?it', to: '?paradox' }]),
  own('take', 'Take it', 'It comes with you, to wherever you go.', 2, 8, 'chance', [['?it', 'carried', true]], [{ take: '?it' }]),
  own('talk', 'Talk', 'They say what they will to whoever asks.', 3, 6, 'love', [PERSON], []),
  own('unvouch', 'Take your name back', 'What you no longer swear to is one name nearer to falling.', 6, 10, 'chance', [['?it', 'vouched', '?me']], [{ drop: ['?it', 'vouched', '?me'] }]),
  own('vouch', 'Stand behind it', 'You swear that it is so, under your own name.', 6, 20, 'law', [KIND], [{ also: ['?it', 'vouched', '?me'] }, { world: 'vouch', on: '?it', to: '?side' }]),
];
/** The stone that stands where two accounts meet and neither has a body here. It is no one's to swear to: only the accounts are. */
export const MARKER = 'the standing argument';
const OWNED: ReadonlySet<string> = new Set(OWN.map((d) => d.id));
/** A deed as it is asked for: `vouch:<key of an account>` and `give:<thing>` say which. */
export function parseDeed(id: Id): { readonly base: Id; readonly arg: string | null } {
  const at = id.indexOf(':'), base = at > 0 ? id.slice(0, at) : id;
  return base === 'vouch' || base === 'give' ? { base, arg: at > 0 ? id.slice(at + 1) : null } : { base: id, arg: null };
}

const CAUSES: readonly string[] = ['chance', 'law', 'love'];
/**
 * Deeds a world's claims define, plus the engine's own: take, put, give, talk, look, vouch, unvouch ("take your name back"), ask, hold (a moment), cross,
 * settle, converge. Only the engine's own may carry a world act; one written in claims loses it here.
 *
 * vouch: refused on yourself; refused once you stand behind `word` things ("You stand behind the low bridge. Take your name off it first."), a person's own
 * `word` winning over the world's; checked only when a name is given, so names that arrive by converging all stand. At a disputed body it is offered once
 * per account, in that account's own words, and leaves the simulation. ask: on a person, once you stand behind something within 40 m: gives them a want
 * that they vouch for it too, unless their word is spent or a want of theirs is against it, and then says which; it costs a debt (?me owes ?it).
 *
 * A deed whose patterns cannot be read is left out whole. In id order.
 */
export function readDeeds(world: World): Deed[] {
  const out: Deed[] = [...OWN];
  for (const id of [...new Set([...world.kind('deed'), ...world.kind('law')])].sort(by)) {
    if (OWNED.has(id)) continue;
    const on = readConds(world.get(id, 'on')), when = readConds(world.get(id, 'needs-that')), pays = readEffects(world.get(id, 'costs')), then = readEffects(world.get(id, 'does'));
    if (!on || !when || !pays || !then || pays.length + then.length === 0) continue;
    const each = world.get(id, 'each'), every = world.num(id, 'every', 0), cause = world.text(id, 'by', 'law'), otherwise = world.text(id, 'refuses', '');
    const seconds = (p: string, least: number, most: number, unsaid: number): number => Math.min(most, Math.max(least, Math.round(world.num(id, p, unsaid) * TICKS)));
    out.push({
      id, name: world.text(id, 'name', id), on, when, pays, then,
      takes: seconds('takes', 1, 600 * TICKS, 1), reach: Math.min(100, Math.max(1, world.num(id, 'reach', 2))),
      cause: (CAUSES.includes(cause) ? cause : 'law') as Cause, why: world.text(id, 'says', world.text(id, 'costless-because', '')),
      ...(otherwise === '' ? {} : { else: otherwise }),
      ...(each === 'dawn' || each === 'dusk' || each === 'high' || each === 'low' ? { each } : {}),
      ...(every > 0 ? { every: Math.max(1, Math.round(every * TICKS)) } : {}),
    });
  }
  return out.sort((a, b) => by(a.id, b.id));
}
/** Whether a law happens by itself, so that nobody does it. */
export const byItself = (d: Deed): boolean => d.each !== undefined || d.every !== undefined;

// ── whether it can be done ──────────────────────────────────────────────────────────────

const ME = (b: Bind): Id | null => idOf(b['?me']);
const inHand = (f: Field, me: Id | null, what: Id | null): boolean => me !== null && what !== null && f.values(me, 'carrying').some((v) => idOf(v) === what);
/** The first cost that cannot be paid, or null. */
export function unpaid(costs: readonly Effect[], bind: Bind, scene: Field): Effect | null {
  const spent = new Map<string, number>();
  for (const e of costs) {
    if ('add' in e && e.add[2] < 0) {
      const id = slot(e.add[0], bind), k = `${id ?? ''}\n${e.add[1]}`, had = id === null ? undefined : scene.values(id, e.add[1])[0];
      const left = (spent.get(k) ?? (typeof had === 'number' ? had : 0)) + e.add[2];
      if (id === null || left < 0) return e;
      spent.set(k, left);
    } else if ('drop' in e) {
      const id = slot(e.drop[0], bind), vs = id === null ? [] : scene.values(id, e.drop[1]), o = e.drop[2];
      if (vs.length === 0 || (o !== undefined && !includes(vs, fill(o, bind)))) return e;
    } else if ('gone' in e) { if (!inHand(scene, ME(bind), slot(e.gone, bind))) return e; }
    else if ('give' in e && !inHand(scene, ME(bind), slot(e.give[0], bind))) return e;
  }
  return null;
}

/** What someone swears to, in this reading and on the other side of any dispute. */
export function sworn(who: Id, f: Field): Id[] {
  const here = f.subjects('vouched').filter((x) => f.values(x, 'vouched').some((v) => idOf(v) === who));
  return [...here, ...f.values(who, SWORE).map((v) => String(v).split('|')[0] ?? '')];
}
/** Kept on whoever swore to the side that is not being walked. A colon cannot begin a predicate, so no claim is ever mistaken for it. */
export const SWORE = ':swore';
/** Set on something used up. */
export const GONE = ':gone';

/** A deed that can be done, with everything it needs bound; one that cannot yet, and why; or null when it is not a thing one does to this. `quiet`: true, but not worth a button. */
export type Try = { readonly bind: Bind; readonly quiet?: true } | { readonly need: string; readonly quiet?: true; /** What cannot be paid, where that is what is wrong. */ readonly cost?: Effect } | null;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);
/** How many stand behind a thing, against how many it takes: "1 of 2 names". More than enough is said as such. */
export const tallied = (n: number, need: number): string => (n > need ? `${n} names, and ${need} ${need === 1 ? 'is' : 'are'} enough` : need === 1 ? (n === 0 ? 'no name yet, and needs one' : 'the one name it needs') : `${n} of ${need} names`);
/** Whoever is asleep hears nothing, says nothing, and has no hand to put a thing into. */
export const asleep = (who: Id, f: Pick<Field, 'values'>): boolean => f.values(who, 'state').includes('asleep');

/** What says only what a thing is, which nobody is refused for. */
const WHAT: ReadonlySet<string> = new Set(['kind', 'form', 'stuff']);
/** Whether this being can do this deed to this thing, as the field has it. */
export function attempt(d: Deed, arg: string | null, me: Id, it: Id | null, place: Id, f: Field & House): Try {
  const base: Bind = { '?me': { ref: me }, '?place': { ref: place }, ...(it === null ? {} : { '?it': { ref: it } }) };
  if (OWNED.has(d.id)) return it === null ? null : ownDeed(d, arg, me, it, place, base, f);
  if ((d.on.length === 0) !== (it === null)) return null;
  const all = [...d.on, ...d.when], got = satisfy(all, base, f);
  // What it is done to is told by its first pattern. Where that much fits, somebody who asks for it anyway is told what is wrong.
  if ('failed' in got) { const k = all.indexOf(got.failed), need = d.else ?? explain(got.failed, base, f, all); return k >= d.on.length ? { need } : k > 0 ? { need, quiet: true } : null; }
  // The world's own words first, and then which cost it is, which they do not say. Where the deed needs other things as well, the words were written for those.
  const cost = unpaid(d.pays, got.bind, f), said = d.else !== undefined && all.every((c) => isTriple(c) && WHAT.has(c[1])) ? `${d.else.trim()} ` : '';
  return cost ? { need: `${said}${explain(cost, got.bind, f, all)}`, cost } : { bind: got.bind };
}
function ownDeed(d: Deed, arg: string | null, me: Id, it: Id, place: Id, base: Bind, f: Field & House): Try {
  const is = (p: string, o: Val): boolean => includes(f.values(it, p), o), person = is('kind', 'person'), name = f.name;
  const holder = (): Id | undefined => f.subjects('carrying').find((x) => inHand(f, x, it));
  if (person && it !== me && (d.id === 'talk' || d.id === 'ask' || d.id === 'give') && asleep(it, f)) return { need: `${cap(name(it))} is asleep.`, ...(d.id === 'talk' ? {} : { quiet: true as const }) };
  switch (d.id) {
    case 'take': {
      if (!is('carried', true) || inHand(f, me, it)) return null;
      const who = holder();
      if (who === undefined) return { bind: base };
      // What one gave away oneself can be asked for again, unless they have a use for it.
      if (!f.values(me, 'did').includes(gave(it, who))) return { need: `${cap(name(who))} has it in hand. It can be taken when it is put down.`, quiet: true };
      const keeps = f.values(who, 'wants').map(readWant).some((w) => w?.that !== undefined && ('has' in w.that || (isTriple(w.that) && w.that[1] === 'carrying')) && 'bind' in satisfy([w.that], { '?me': { ref: who }, '?place': { ref: place } }, f));
      return keeps ? { need: `${cap(name(who))} wants to keep it.` } : { bind: base };
    }
    case 'put': return inHand(f, me, it) ? { bind: base } : null;
    case 'give': {
      if (!person || it === me) return null;
      const mine = f.values(me, 'carrying').map(idOf).filter((x): x is Id => x !== null), what = arg ?? mine[0];
      if (what === undefined) return { need: 'Your hands are empty. Pick something up first.', quiet: true };
      return mine.includes(what) ? { bind: { ...base, '?what': { ref: what } } } : { need: `You are not carrying ${name(what)}. Pick it up first.` };
    }
    case 'talk': return person && it !== me ? { bind: base } : null;
    case 'look': return { bind: base };
    case 'hold': return is('form', 'waystone') ? { bind: base } : null;
    case 'cross': {
      if (f.exit(it)) return { bind: base };
      const got = satisfy(d.on, base, f);
      return 'bind' in got ? got : null;
    }
    case 'converge': { const got = satisfy(d.on, base, f); return 'bind' in got ? got : null; }
    case 'settle': { const p = f.dispute(it); return p === null ? null : { bind: { ...base, '?paradox': p } }; }
    case 'unvouch': return f.values(it, 'vouched').some((v) => idOf(v) === me) || f.values(me, SWORE).some((v) => String(v).startsWith(`${it}|`)) ? { bind: base } : null;
    case 'vouch': {
      if (is('kind', 'marker')) return { need: 'This stone only marks a quarrel. Settle it here, or go and stand behind what it is about.', quiet: true };
      const sides = f.accounts(it), side = arg === null ? sides.find((s) => s.now) : sides.find((s) => s.key === arg);
      if (arg !== null && !side) return { need: `Nobody disputes ${name(it)} that way here. Stand behind it as it is.` };
      if (it === me) return { need: 'You cannot be your own witness. Ask somebody who has met you.', quiet: true };
      const there = side && !side.now ? f.values(me, SWORE).includes(`${it}|${side.key}`) : f.values(it, 'vouched').some((v) => idOf(v) === me);
      if (there) return { need: 'Your name is on it already.', quiet: true };
      const most = f.word(me), had = sworn(me, f), quiet = f.firm > 0 || sides.length > 0 || f.values(it, 'vouched').length > 0 ? {} : { quiet: true as const };
      if (most > 0 && had.length >= most) return { need: `You stand behind ${listed(had.slice(0, 3).map(name))}. Take your name off ${had.length > 1 ? 'one of them' : 'it'} first.`, ...quiet };
      return { bind: { ...base, '?side': side?.key ?? '' }, ...quiet };
    }
    case 'ask': {
      if (!person || it === me) return null;
      const near = f.subjects('vouched').filter((x) => x !== it && f.values(x, 'vouched').some((v) => idOf(v) === me)).map((x) => ({ x, far: f.distance(me, x) }))
        .filter((o): o is { x: Id; far: number } => o.far !== null && o.far <= ASK_REACH).sort((a, b) => a.far - b.far || by(a.x, b.x)).map((o) => o.x);
      const quiet = f.firm > 0 ? {} : { quiet: true as const };
      if (near.length === 0) {
        const far = f.subjects('vouched').find((x) => x !== it && f.values(x, 'vouched').some((v) => idOf(v) === me));
        return { need: f.values(it, 'vouched').some((v) => idOf(v) === me) ? `You stand behind ${name(it)}, and nobody can swear to themselves. Give something else your name first, then ask.`
          : far !== undefined ? `You stand behind ${name(far)}, and that is too far from here to ask about. Ask somebody who is near it.` : 'You stand behind nothing near here. Give something your own name first, then ask.', ...quiet };
      }
      const what = near.find((x) => !f.values(x, 'vouched').some((v) => idOf(v) === it));
      if (what === undefined) return { need: `${cap(name(it))} already stands behind ${name(near[0] as Id)}.`, quiet: true };
      const wants = f.values(it, 'wants').map(readWant).filter((w): w is Want => w !== null), them: Bind = { ...base, '?me': { ref: it }, '?what': { ref: what } };
      if (wants.some((w) => w.that && isTriple(w.that) && w.that[0] === what && w.that[1] === 'vouched')) return { need: `${cap(name(it))} has said yes. Give them time to get there.` };
      const then = imagine([{ also: ['?what', 'vouched', '?me'] }], them, f);
      const against = wants.find((w) => w.that && progress([w.that], them, then) < progress([w.that], them, f));
      if (against) return { need: `${cap(name(it))} will not${against.says ? `: "${plain(against.says, f)}"` : ', because it is against something they want.'} Ask somebody else.` };
      const most = f.word(it), had = sworn(it, f);
      if (most > 0 && had.length >= most) return { need: `${cap(name(it))} stands behind ${listed(had.slice(0, 3).map(name))} and has no name left to give. Ask somebody else.` };
      return { bind: { ...base, '?what': { ref: what } }, ...quiet };
    }
    default: return null;
  }
}
/** The mark of having given a thing to somebody. */
export const gave = (what: Id, to: Id): string => `gave:${what}|${to}`;
/** How near a thing must be before one can be asked to stand behind it, mm. */
const ASK_REACH = 40_000;

/** What a deed is called when it is done to a particular thing. */
export function phrase(d: Deed, arg: string | null, bind: Bind, h: Scene): string {
  const it = idOf(bind['?it']), what = idOf(bind['?what']) ?? arg, name = it === null ? '' : h.name(it);
  switch (OWNED.has(d.id) ? d.id : '') {
    case 'take': return it !== null && h.subjects('carrying').some((x) => inHand(h, x, it)) ? `Ask for ${name} back` : `Take ${name}`;
    case 'put': return `Put down ${name}`;
    case 'give': return `Give ${name} ${what === null ? 'something' : h.name(what)}`;
    case 'talk': return `Talk to ${name}`;
    case 'look': return `Look closely at ${name}`;
    case 'cross': {
      const to = it === null ? null : h.exit(it)?.name ?? null;
      return to === null ? `Cross through ${name}` : isWay(to) ? `Go ${to.charAt(0).toLowerCase()}${to.slice(1)}` : `Go to ${to.replace(/^(?:The|An?) (?=\S)/, (x) => x.toLowerCase())}`;
    }
    case 'settle': return name === MARKER ? 'Settle what is told two ways here' : `Settle how ${name} is`;
    case 'unvouch': return `Take your name off ${name}`;
    case 'vouch': return `Stand behind ${name}`;
    case 'ask': return what === null ? `Ask ${name} for their word` : `Ask ${name} to stand behind ${h.name(what)}`;
    default: {
      // In "light it" and "burn it and read the wall" it is the thing in hand. Further on in a name, or of a person, "it" is something else.
      const said = plain(d.name, h, bind);
      return it === null || h.values(it, 'kind').includes('person') ? said : said.replace(/^(\S+(?: (?:on|in|into|at|to|over|up|down|off|out|under|behind|by))?) it\b/, (_, verb: string) => `${verb} ${name}`);
    }
  }
}

/** Words a button does not begin with when it says what to do. */
const NOT_VERBS: ReadonlySet<string> = new Set('a an the one two three some any no my your his her its our their this that these those in on at to of off out up down over under into behind beside before after and or but if when what who how why where there here nothing something somebody everybody'.split(' '));
const ODD: Readonly<Record<string, string>> = { be: 'is', have: 'has' };
const third = (v: string): string => filed(ODD, v) ?? (/(?:s|x|z|ch|sh|o)$/.test(v) ? `${v}es` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : `${v}s`);
/**
 * What a deed is called, said of somebody who does it: "light the lamp" is "lights the lamp". A world can say it in its own words with `told-as` on the deed: "burns
 * {it} and reads the wall". Null where it cannot be told that this would be good English: what does not begin with a verb, or says two things to do at once.
 */
export function theyDo(d: Deed, called: string, bind: Bind, h: Scene): string | null {
  const own = h.world.text(d.id, 'told-as', '');
  if (own !== '') return plain(own, h, bind);
  const at = /^([A-Za-z]+)(?=\s|$)/.exec(called)?.[1]?.toLowerCase();
  if (at === undefined || NOT_VERBS.has(at) || /[,;:]|\b(?:and|or|then)\b/.test(called)) return null;
  return `${third(at)}${called.slice(at.length)}`.replace(/\byourself\b/g, 'themself').replace(/\byour\b/g, 'their').replace(/\byou\b/g, 'them');
}

// ── doing it ────────────────────────────────────────────────────────────────────────────

/** Words with only the marks of a link taken off: [[id|words]] is the words, or the name where there are none. */
export const unmarked = (text: string, h: Pick<House, 'name'>): string => text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id: string, words?: string) => words ?? h.name(id));
/** Words with their markings taken off: [[id|words]], {me}, {it}, and {x} for whatever else a deed was matched by. */
export function plain(text: string, h: Pick<House, 'name'>, bind: Bind = {}): string {
  const who = (k: string): string => { const id = idOf(bind[k]); return id === null ? '' : h.name(id); };
  return unmarked(text, h).replace(/\{([a-z][\w-]*)\}/g, (all, k: string) => (k === 'me' || k === 'it' || idOf(bind[`?${k}`]) !== null ? who(`?${k}`) : all)).slice(0, 600);
}
/** Marks something touched. The list stays a sorted set. */
export function touch(state: SimState, kind: 'set' | 'used' | 'vouched', s: Id, p: string): void {
  const l = state.touched;
  let i = 0;
  for (; i < l.length; i++) { const t = l[i] as (typeof l)[number], d = by(t[0], kind) || by(t[1], s) || by(t[2], p); if (d === 0) return; if (d > 0) break; }
  l.splice(i, 0, [kind, s, p]);
}
/** Says how something now is. Nothing happens when it is so already. */
export function become(scene: Scene, s: Id, p: string, to: readonly Val[]): boolean {
  const before = scene.values(s, p), next = sorted(to);
  if (before.length === next.length && next.every((v) => includes(before, v))) return false;
  scene.changing?.(s, p, before);
  const facts = scene.state.facts, had = facts[s] ?? (facts[s] = Object.create(null) as Record<string, Val[]>);
  had[p] = next;
  touch(scene.state, 'set', s, p);
  return true;
}
/** Lets go of a thing, wherever it is. */
function lift(scene: Scene, what: Id): void {
  const { state } = scene;
  if (state.things[what]) delete state.things[what];
  for (const b of state.beings) if (b.carries.includes(what)) { scene.changing?.(b.id, 'carrying', scene.values(b.id, 'carrying')); b.carries = b.carries.filter((x) => x !== what); touch(state, 'set', b.id, 'carrying'); }
}
/** Applies effects to the state in order. Deterministic: chance uses the seed, tick, actor and deed. Creates records with no prototype. */
export function enact(effects: readonly Effect[], bind: Bind, scene: Scene, deed: Id): SimEvent[] {
  const { state } = scene, out: SimEvent[] = [], me = ME(bind) ?? '', tick = state.tick, on = idOf(bind['?it']);
  const event = (e: Pick<SimEvent, 'kind'> & Partial<SimEvent>): void => { out.push({ tick, who: me, deed, ...(on === null || on === me ? {} : { on }), ...e }); };
  let b = bind, dice = 0;
  const id = (s: string): Id | null => entryOf(slot(s, b) ?? undefined);
  const run = (list: readonly Effect[]): void => {
    for (const e of list) {
      if ('set' in e) {
        const s = id(e.set[0]), said = fill(e.set[2], b), o = e.set[1] === 'hour' && typeof said === 'number' ? scene.hourAs?.(said) ?? said : said;
        if (s === null) continue;
        become(scene, s, e.set[1], [o]);
        const at = e.set[1] === 'at' && isList(o) ? o : null, x = at?.[0], z = at?.[at.length > 2 ? 2 : 1], had = state.things[s];
        if (had && typeof x === 'number' && typeof z === 'number') { state.things[s] = [Math.round(x * 1000), had[1], Math.round(z * 1000), had[3]]; scene.moved?.(s); }
      } else if ('also' in e) {
        const s = id(e.also[0]), p = e.also[1], o = fill(e.also[2], b);
        if (s !== null) become(scene, s, p, scene.world.functional.has(p) || includes(scene.values(s, p), o) ? (includes(scene.values(s, p), o) ? scene.values(s, p) : [o]) : [...scene.values(s, p), o]);
      } else if ('drop' in e) {
        const s = id(e.drop[0]), o = e.drop[2] === undefined ? undefined : fill(e.drop[2], b);
        if (s !== null) become(scene, s, e.drop[1], o === undefined ? [] : scene.values(s, e.drop[1]).filter((v) => !sameVal(v, o)));
      } else if ('add' in e) {
        const s = id(e.add[0]), had = s === null ? 0 : scene.values(s, e.add[1])[0];
        const sum = Math.round(((typeof had === 'number' ? had : 0) + e.add[2]) * 1000);
        // An hour comes round again.
        if (s !== null) become(scene, s, e.add[1], [(e.add[1] === 'hour' ? ((sum % 24000) + 24000) % 24000 : sum) / 1000]);
      } else if ('take' in e) {
        const what = id(e.take), who = state.beings.find((x) => x.id === me);
        if (what === null || !who || who.carries.includes(what)) continue;
        lift(scene, what);
        scene.changing?.(me, 'carrying', scene.values(me, 'carrying'));
        who.carries = [...who.carries, what].sort(by);
        touch(state, 'set', me, 'carrying');
        scene.moved?.(what);
      } else if ('give' in e) {
        const what = id(e.give[0]), to = id(e.give[1]), them = state.beings.find((x) => x.id === to);
        if (what === null || to === null) continue;
        lift(scene, what);
        if (them) { scene.changing?.(them.id, 'carrying', scene.values(them.id, 'carrying')); them.carries = [...them.carries, what].sort(by); touch(state, 'set', them.id, 'carrying'); }
        else { const [x, y, z, t] = scene.lay(me); state.things[what] = [x, y, z, t]; touch(state, 'set', what, 'at'); }
        scene.moved?.(what);
      } else if ('gone' in e) {
        const what = id(e.gone);
        if (what === null) continue;
        lift(scene, what);
        become(scene, what, GONE, [true]);
        scene.moved?.(what);
      } else if ('say' in e) event({ kind: 'said', text: plain(e.say, scene, b) });
      else if ('chance' in e) {
        const roll = die(state.seed, mix(tag(deed), dice++), tick, tag(me), 1000);
        if (roll < e.chance.in1000) run(e.chance.then); else if (e.chance.else) run(e.chance.else);
      } else if ('make' in e) {
        // A rule that goes on making things would fill the place, and one that is too full cannot be gone into again. The last quarter is left to whoever sets things down there.
        if (Object.keys(state.things).length + state.beings.reduce((n, x) => n + 1 + x.carries.length, 0) >= (LIMITS.bodies * 3) / 4) continue;
        const m = e.make, wish = id(m.id), taken = (x: Id): boolean => scene.values(x, 'kind').length > 0 || state.facts[x] !== undefined;
        // Two people may each make one at the same hour in different universes, so a name already given is told apart by who, where and when.
        const mark = (): string => tag(`${deed} ${me} ${tick} ${dice++} ${state.seed}`).toString(36);
        let made = wish ?? `${deed}~${mark()}`;
        while (taken(made)) made = `${(wish ?? deed).slice(0, 100)}~${mark()}`;
        if (wish === null) b = { ...b, [m.id]: { ref: made } };
        b = { ...b, '?made': { ref: made } };
        become(scene, made, 'kind', [m.kind]);
        if (m.form !== undefined) become(scene, made, 'form', [m.form]);
        if (m.stuff !== undefined) become(scene, made, 'stuff', [m.stuff]);
        become(scene, made, 'name', [plain(m.name ?? m.form ?? m.kind, scene, b)]);
        if (bind['?place'] !== undefined) become(scene, made, 'within', [bind['?place']]);
        const [x, y, z, t] = scene.lay(me);
        state.things[made] = [x, y, z, t]; touch(state, 'set', made, 'at');
        scene.moved?.(made);
      } else {
        const what = e.on === undefined ? null : id(e.on), to = e.to === undefined ? undefined : isVar(e.to) ? b[e.to] : e.to;
        event({ kind: 'world', world: { act: e.world, ...(what === null ? {} : { on: what }), ...(typeof to === 'string' && to !== '' ? { to } : {}) } });
      }
    }
  };
  run(effects);
  return out;
}

/** The field as it would be if these things were done. Chance is hoped for. Nothing is changed. */
export function imagine(effects: readonly Effect[], bind: Bind, f: Field): Field {
  const over = new Map<string, readonly Val[]>(), subjects = new Map<string, Set<Id>>(), me = ME(bind);
  const values = (s: Id, p: string): readonly Val[] => over.get(`${s}\n${p}`) ?? f.values(s, p);
  const put = (s: Id | null, p: string, vs: readonly Val[]): void => { if (s === null) return; over.set(`${s}\n${p}`, vs); const l = subjects.get(p); if (l) l.add(s); else subjects.set(p, new Set([s])); };
  const lose = (what: Id | null): void => { if (me !== null) put(me, 'carrying', values(me, 'carrying').filter((v) => idOf(v) !== what)); };
  const run = (list: readonly Effect[]): void => {
    for (const e of list) {
      if ('set' in e) put(slot(e.set[0], bind), e.set[1], [fill(e.set[2], bind)]);
      else if ('also' in e) { const s = slot(e.also[0], bind), o = fill(e.also[2], bind); if (s !== null && !includes(values(s, e.also[1]), o)) put(s, e.also[1], [...values(s, e.also[1]), o]); }
      else if ('drop' in e) { const s = slot(e.drop[0], bind), o = e.drop[2] === undefined ? undefined : fill(e.drop[2], bind); if (s !== null) put(s, e.drop[1], o === undefined ? [] : values(s, e.drop[1]).filter((v) => !sameVal(v, o))); }
      else if ('add' in e) { const s = slot(e.add[0], bind), had = s === null ? 0 : values(s, e.add[1])[0]; put(s, e.add[1], [(typeof had === 'number' ? had : 0) + e.add[2]]); }
      else if ('take' in e) { const w = slot(e.take, bind); if (me !== null && w !== null) put(me, 'carrying', [...values(me, 'carrying'), { ref: w }]); }
      else if ('give' in e) { const w = slot(e.give[0], bind), to = slot(e.give[1], bind); lose(w); if (w !== null && to !== null) put(to, 'carrying', [...values(to, 'carrying'), { ref: w }]); }
      else if ('gone' in e) lose(slot(e.gone, bind));
      else if ('chance' in e) run(e.chance.then);
      else if ('make' in e) { const id = slot(e.make.id, bind) ?? ':made'; put(id, 'kind', [e.make.kind]); if (e.make.form !== undefined) put(id, 'form', [e.make.form]); if (e.make.stuff !== undefined) put(id, 'stuff', [e.make.stuff]); }
    }
  };
  run(effects);
  return {
    hour: f.hour, tideHigh: f.tideHigh, values, distance: (a, b) => f.distance(a, b), sheltered: (id) => f.sheltered(id),
    subjects: (p) => { const more = subjects.get(p); return more ? [...new Set([...f.subjects(p), ...more])].sort(by) : f.subjects(p); },
  };
}
/** Effects with what chance may bring laid out beside the rest: all that could come of it. */
export const flatEffects = (es: readonly Effect[]): readonly Effect[] => es.flatMap((e) => ('chance' in e ? [...flatEffects(e.chance.then), ...flatEffects(e.chance.else ?? [])] : [e]));
/** What a deed leaves whoever does it owing, as it is told to them: "Now you owe Old Tessaly the light of the quay lamp." Nothing where it leaves no debt, or says so in words of its own. `first`: it is not done yet. */
export function owing(d: Deed, bind: Bind, name: (id: Id) => string, first = false): string {
  const all = OWN.includes(d) ? [] : [...d.pays, ...d.then].flatMap((e) => {
    const x = 'also' in e ? e.also : 'set' in e ? e.set : null, to = x?.[0] === '?me' && x[1] === 'owes' ? idOf(fill(x[2], bind)) : null; if (!x || to === null || to.startsWith('?')) return [];
    const as = asOf(x[2]); return [`${name(to)}${as === undefined ? '' : /^(?:for|because|since|that|an?|the|his|her|their|one|two|three|\d+) /.test(as) ? ` ${as}` : `, ${as}`}`];
  });
  return all.length === 0 ? '' : `${first ? 'You will owe' : 'Now you owe'} ${all.join(', and ')}.`;
}
/** A want written as a wish, "To be owed nothing", as whoever has it would say it. What is written in their own words stays as it is. */
export const aloud = (says: string): string => (/^To (?!you\b|me\b|the\b|an?\b|my\b|your\b|h[ie][mr]\b|them\b|everybody\b|nobody\b|[A-Z])[a-z]+ /.test(says) ? `I want to ${says.slice(3)}` : says);
/** Whether words are what can be seen of a deed, a law or a story, and not what somebody says. */
export const narrated = (e: SimEvent): boolean => e.kind === 'said' && e.deed !== undefined && e.deed !== 'talk';
/** Whether a pattern speaks of a slot. */
export function mentions(c: Cond, v: string): boolean {
  if (isTriple(c)) return c[0] === v || idOf(c[2]) === v;
  return 'not' in c ? mentions(c.not, v) : 'any' in c ? c.any.some((x) => mentions(x, v)) : 'atLeast' in c ? c.atLeast[0] === v : 'atMost' in c ? c.atMost[0] === v : 'near' in c ? c.near[0] === v || c.near[1] === v
    : 'has' in c ? c.has === v : 'same' in c ? c.same.includes(v) : 'sheltered' in c && c.sheltered === v;
}
/** What a claim can bring about by itself, whatever it is said under: what a deed does and costs, what a law does, and how a story ends, well or badly. */
export function bringsAbout(p: string, o: Val): readonly Effect[] { return p === 'lost' ? readEffects(mapOf(o)?.['then']) ?? [] : ENDS.includes(p) ? readEffects(o) ?? [] : []; }
/** The words such a claim is said under. Each of them waits where one of them has to. */
export const ENDS: readonly string[] = ['does', 'costs', 'after', 'lost'];
/** Predicates these effects may change. */
export function changes(effects: readonly Effect[]): string[] {
  return effects.flatMap((e): string[] => ('set' in e ? [e.set[1]] : 'also' in e ? [e.also[1]] : 'drop' in e ? [e.drop[1]] : 'add' in e ? [e.add[1]] : 'take' in e || 'give' in e || 'gone' in e ? ['carrying']
    : 'make' in e ? ['kind', 'form', 'stuff'] : 'chance' in e ? changes([...e.chance.then, ...(e.chance.else ?? [])]) : []));
}
/** Predicates a pattern asks about. */
export function asked(c: Cond): string[] {
  if (isTriple(c)) return [c[1]];
  return 'not' in c ? asked(c.not) : 'any' in c ? c.any.flatMap(asked) : 'atLeast' in c ? [c.atLeast[1]] : 'atMost' in c ? [c.atMost[1]] : 'has' in c ? ['carrying'] : [];
}
/** Entities a pattern names outright. */
export function named(c: Cond): Id[] {
  const plainId = (s: string): Id[] => (isVar(s) ? [] : [s]);
  if (isTriple(c)) return [...plainId(c[0]), ...(isRef(c[2]) ? plainId(c[2].ref) : [])];
  return 'not' in c ? named(c.not) : 'any' in c ? c.any.flatMap(named) : 'atLeast' in c ? plainId(c.atLeast[0]) : 'atMost' in c ? plainId(c.atMost[0]) : 'near' in c ? [...plainId(c.near[0]), ...plainId(c.near[1])]
    : 'has' in c ? plainId(c.has) : 'sheltered' in c ? plainId(c.sheltered) : 'same' in c ? c.same.flatMap(plainId) : [];
}
/** The facts a deed rested on when it was done: every (s, p) its conditions read, once its variables are filled. */
export function reliedOn(conds: readonly Cond[], bind: Bind): (readonly [Id, string])[] {
  return conds.flatMap((c): (readonly [Id, string])[] => {
    if (isTriple(c)) { const s = slot(c[0], bind); return s === null ? [] : [[s, c[1]]]; }
    const one = 'atLeast' in c ? c.atLeast : 'atMost' in c ? c.atMost : null, s = one ? slot(one[0], bind) : null;
    return one && s !== null ? [[s, one[1]]] : 'any' in c ? reliedOn(c.any, bind) : [];
  });
}

// ── saying why not ──────────────────────────────────────────────────────────────────────

const clock = (h: number): string => { const m = Math.floor((h * 1440) / 1000); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const an = (w: string): string => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const isPattern = (c: Cond | Effect): c is Triple => Array.isArray(c);
const label = (p: string): string => PREDICATES.get(p)?.label ?? p.replace(/-/g, ' ');
/**
 * A failed condition or an unpaid cost in words, and what to do about it. `among`: the other conditions it was asked with, so that a thing nobody has
 * named can still be described by what it has to be.
 */
export function explain(c: Cond | Effect, bind: Bind, world: Pick<World, 'text'> | Pick<House, 'name'>, among: readonly Cond[] = []): string {
  const me = ME(bind), nameOf = (id: Id): string => ('name' in world ? world.name(id) : world.text(id, 'name', id));
  /** Something no one has named: described by the rest of what is asked of it. */
  const like = (v: string): string => {
    const said = (p: string): string | undefined => { for (const x of among) if (isTriple(x) && x[0] === v && x[1] === p && typeof x[2] === 'string' && !isVar(x[2])) return x[2]; return undefined; };
    const what = said('name') ?? said('form') ?? (said('kind') === 'person' ? 'person' : undefined), stuff = said('stuff'), state = said('state');
    return `${what === undefined ? 'something' : an(what)}${stuff === undefined ? '' : ` made of ${stuff}`}${state === undefined ? '' : ` that is ${state}`}`;
  };
  const thing = (v: Val): string => { const id = isVar(v) ? idOf(bind[v]) : idOf(v); return id === null ? (isVar(v) ? like(v) : text(v)) : id === me ? 'you' : isVar(v) || isRef(v) ? nameOf(id) : FORM.has(id) ? an(id) : nameOf(id); };
  const text = (v: Val): string => (isRef(v) ? nameOf(v.ref) : isVar(v) ? thing(v) : typeof v === 'object' ? 'as it should be' : String(v));
  const mine = (s: string): boolean => slot(s, bind) === me && me !== null;
  const carried = (s: string): boolean => slot(s, bind) === null && among.some((x) => isTriple(x) && x[1] === 'carrying' && x[2] === s);
  const fetch = (what: string): string => `You need ${what} in your hands. Find it and pick it up.`;

  if (isPattern(c)) {
    const [s, p, o] = c, who = thing(s);
    if (carried(s)) return fetch(like(s));
    switch (p) {
      case 'carrying': return mine(s) ? fetch(thing(o)) : `${cap(who)} has to have ${thing(o)}. Bring it to them.`;
      case 'vouched': return `${mine(typeof o === 'string' ? o : idOf(o) ?? '') ? 'You have' : `${cap(thing(o))} has`} to stand behind ${who} first.`;
      case 'state': return `${mine(s) ? 'You have' : `${cap(who)} has`} to be ${text(o)} first.`;
      case 'form': case 'kind': return `That has to be ${an(text(o))}. Look for one.`;
      case 'stuff': return `${cap(who)} has to be made of ${text(o)}. Look for something that is.`;
      case 'did': return `You have to do this first: ${text(o).replace(/[:/]/g, ' ')}.`;
      case 'weather': return `Wait until the weather is ${text(o)}.`;
      default: return `${mine(s) ? 'Your' : `${cap(who)}:`} ${label(p)} has to be ${text(o)} first.`;
    }
  }
  if ('not' in c) {
    const n = c.not;
    if (isTriple(n)) {
      const [s, p, o] = n, who = thing(s);
      if (p === 'carrying') return mine(s) ? `Put down ${thing(o)} first.` : `Not while ${who} has ${thing(o)}. Wait until it is put down.`;
      if (p === 'vouched') return `Not while ${thing(o) === 'you' ? 'you stand' : `${thing(o)} stands`} behind ${who}. That name has to come off first.`;
      if (p === 'state') return `${mine(s) ? 'You are' : `${cap(who)} is`} ${text(o)}. That has to change first.`;
      return `Not while ${mine(s) ? 'your' : `${who}:`} ${label(p)} is ${text(o)}. That has to change first.`;
    }
    if ('near' in n) return `Too close to ${thing(n.near[1])}. Go at least ${n.near[2]} m away.`;
    if ('sheltered' in n) return `${cap(thing(n.sheltered))} is under a roof. It has to be in the open.`;
    if ('has' in n) return `Put down ${thing(n.has)} first.`;
    if ('tide' in n) return `Wait for ${n.tide === 'high' ? 'low' : 'high'} water.`;
    if ('hour' in n) return `Not between ${clock(n.hour[0])} and ${clock(n.hour[1])}. Come back after that.`;
    return `Not yet: something here still stands in the way of it. Look closely at ${thing('?it')}.`;
  }
  if ('any' in c) return c.any.slice(0, 3).map((x) => explain(x, bind, world, among)).join(' Or: ');
  if ('atLeast' in c) {
    const [s, p, n] = c.atLeast, who = thing(s);
    if (p === 'vouched') return `${mine(s) ? 'You need' : `${cap(who)} needs`} ${n} ${n === 1 ? 'name' : 'names'} behind ${mine(s) ? 'you' : 'it'}. ${mine(s) ? 'Ask people who have met you.' : 'Give it yours, or ask someone.'}`;
    return `${mine(s) ? 'You need' : `${cap(who)} needs`} ${n} ${label(p)}, and there is less than that. Come back when there is more.`;
  }
  if ('atMost' in c) return `${mine(c.atMost[0]) ? 'You have' : `${cap(thing(c.atMost[0]))} has`} more than ${c.atMost[2]} ${label(c.atMost[1])}. Some of it has to go first.`;
  if ('near' in c) return mine(c.near[0]) ? `Go closer to ${thing(c.near[1])}: within ${c.near[2]} m.` : `${cap(thing(c.near[0]))} has to be within ${c.near[2]} m of ${thing(c.near[1])}. Bring it there.`;
  if ('has' in c) return fetch(thing(c.has));
  if ('same' in c) return `That has to be ${thing(c.same[1])}. Go to the right one.`;
  if ('sheltered' in c) return `${mine(c.sheltered) ? 'You have' : `${cap(thing(c.sheltered))} has`} to be under a roof first.`;
  if ('hour' in c) return `Come back between ${clock(c.hour[0])} and ${clock(c.hour[1])}.`;
  if ('tide' in c) return `Wait for ${c.tide} water.`;
  if ('add' in c) return `This takes ${Math.abs(c.add[2])} ${label(c.add[1])}, and ${mine(c.add[0]) ? 'you have' : `${thing(c.add[0])} has`} less than that. Get more first.`;
  if ('drop' in c) return `This costs ${mine(c.drop[0]) ? 'you' : thing(c.drop[0])} ${label(c.drop[1])}${c.drop[2] === undefined ? '' : ` ${thing(c.drop[2])}`}, and there is none to give up. Find another way.`;
  if ('gone' in c) return `This uses up ${thing(c.gone)}, and you are not carrying it. Pick it up first.`;
  if ('give' in c) return `This gives away ${thing(c.give[0])}, and you are not carrying it. Pick it up first.`;
  return 'That cannot be done as things stand. Look closely at what is here.';
}
