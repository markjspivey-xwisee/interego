/**
 * What this page keeps, how two writings of it become one, and who writes when. Several windows, an earlier printing of the page, another device and a page
 * that was cut off in the middle may all have something to add, in any order and more than once; whatever that order was, the same comes out, and nothing that
 * anybody made is left out of it.
 */
import { Refusal, WALKER, isPlay, visitorId } from '../src/bytes.js';
import { parseDeed } from '../src/deeds.js';
import type { Pluriverse, Session } from '../src/engine.js';
import type { Bundle, CastMember, Charter, Commit, Head, Hex, Id, Lens, PlayRecord, Pubkey, UniverseId } from '../src/types.js';
import { MADE } from './host.js';
import type { Found, Shelf } from './host.js';

/** Where a run left everyone in one place, and when that was. */
export type Left = ReturnType<Session['onward']> & { readonly u: UniverseId; readonly at: number };
/** Where somebody was last. */
export interface Last { readonly u: UniverseId; readonly place: Id; readonly at: number; readonly through?: Id; readonly year?: number; readonly surface?: string; readonly leaf?: string }
/** What was half written, or only begun, when the page went: a question half answered, a rule on the desk, those one was walking with. Null: that is over. */
export type Half = Readonly<Record<string, { readonly at: number; readonly text: string | null }>>;
/** Every part of it says when it was said, so that the later of two is known wherever they meet. Of what somebody made there is no later: all of it stands. */
export interface Kept {
  readonly plv: 1;
  readonly bundle: Partial<Bundle>;
  /** Whether a universe is given out to whoever is here. */
  readonly gives: Readonly<Record<UniverseId, readonly [boolean, number]>>;
  /** What was let go of here. False: it has been taken in again since. */
  readonly gone?: Readonly<Record<UniverseId, readonly [boolean, number]>>;
  readonly lens?: readonly [Lens, number];
  /** Surfaces that have been shown. */
  readonly bar: readonly string[];
  /** Told about the key, once. */
  readonly told?: true;
  readonly last?: Last;
  readonly left: Readonly<Record<string, Left>>;
  /** Whose key was in use here last, to know a lost one by. */
  readonly me?: readonly [Pubkey, number];
  /** Runs nobody has kept yet, by the window they were walked in. Null: that one is kept. */
  readonly runs: Readonly<Record<string, { readonly at: number; readonly run: PlayRecord | null }>>;
  readonly half?: Half;
}

/** To look, to talk and to go on to somewhere else leave nothing behind. What is settled or brought together is said by itself, and is no part of a run. */
const PASSING: ReadonlySet<string> = new Set(['look', 'talk', 'settle', 'converge', 'cross', 'hold']);
/** Whether somebody set about anything in a run. The people of a place go on by themselves, so that it is otherwise at the end proves nothing. */
export const byHand = (run: PlayRecord): boolean => run.log.some(([, who, x]) => x.do === 'deed' && (run.part === undefined || who === run.part) && !PASSING.has(parseDeed(x.deed).base));

type Raw = Readonly<Record<string, unknown>>;
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v), num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const listed = <T>(v: unknown, fit: (x: Raw) => boolean): T[] => (Array.isArray(v) ? v.filter((x) => isRaw(x) && fit(x)) as T[] : []);
const named = (x: Raw): boolean => typeof x['id'] === 'string';
const slot = (l: { readonly u: string; readonly place: string }): string => `${l.u}|${l.place}`;
const isCast = (v: unknown): v is CastMember => isRaw(v) && typeof v['who'] === 'string' && (v['at'] === undefined || (Array.isArray(v['at']) && v['at'].length === 3 && v['at'].every((n) => Number.isInteger(n))));
const isLeft = (v: unknown): v is Left => isRaw(v) && typeof v['u'] === 'string' && typeof v['place'] === 'string' && typeof v['as'] === 'string' && Number.isInteger(v['clock']) && Array.isArray(v['cast']) && v['cast'].every(isCast);
const lastOf = (v: unknown): Last | undefined => (isRaw(v) && typeof v['u'] === 'string' && typeof v['place'] === 'string'
  ? { u: v['u'], place: v['place'], at: num(v['at']), ...(typeof v['through'] === 'string' ? { through: v['through'] } : {}), ...(typeof v['year'] === 'number' ? { year: v['year'] } : {}), ...(typeof v['surface'] === 'string' ? { surface: v['surface'] } : {}), ...(typeof v['leaf'] === 'string' ? { leaf: v['leaf'] } : {}) } : undefined);
const entries = <T>(v: unknown, of: (x: unknown) => T | undefined): Record<string, T> => Object.fromEntries((isRaw(v) ? Object.entries(v) : []).flatMap(([k, x]) => { const t = of(x); return t === undefined ? [] : [[k, t]]; }));
const lensOf = (v: unknown): Lens | null => (isRaw(v) && typeof v['name'] === 'string' && typeof v['other'] === 'number' && isRaw(v['weights']) && Object.values(v['weights']).every((w) => typeof w === 'number') ? v as unknown as Lens : null);
const toldAt = (x: unknown): readonly [boolean, number] | undefined => (Array.isArray(x) && typeof x[0] === 'boolean' ? [x[0], num(x[1])] : undefined);
/** The run an earlier printing of the page left unkept goes by this name. */
const BEFORE = 'before';

/** A shelf as this page or an earlier printing of it wrote it. Null: it is not one, or not all there. A part that is spoilt costs only itself; what somebody made is looked at again when it is taken in. */
export function readKept(text: string): Kept | null {
  let v: unknown; try { v = JSON.parse(text); } catch { return null; }
  if (!isRaw(v) || v['plv'] !== 1 || !isRaw(v['bundle'])) return null;
  const b = v['bundle'], last = lastOf(v['last']), at = last?.at ?? 0, old = v['run'], lens = v['lens'], me = v['me'];
  const pair = Array.isArray(lens) ? lensOf(lens[0]) : lensOf(lens);
  return {
    plv: 1, bundle: { charters: listed<Charter>(b['charters'], named), heads: listed<Head>(b['heads'], named), commits: listed<Commit>(b['commits'], named), ...(Array.isArray(b['names']) ? { names: b['names'] as NonNullable<Bundle['names']> } : {}) },
    gives: { ...Object.fromEntries((Array.isArray(v['shared']) ? v['shared'] : []).filter((u) => typeof u === 'string').map((u) => [u, [true, at] as const])), ...entries(v['gives'], toldAt) }, ...(isRaw(v['gone']) ? { gone: entries(v['gone'], toldAt) } : {}),
    ...(pair ? { lens: [pair, Array.isArray(lens) ? num(lens[1]) : at] as const } : {}), bar: (Array.isArray(v['bar']) ? v['bar'] : []).filter((s) => typeof s === 'string'), ...(v['told'] === true ? { told: true as const } : {}), ...(last ? { last } : {}),
    left: entries(v['left'], (x) => (isLeft(x) ? { ...x, at: num((x as Raw)['at']) } : undefined)), ...(Array.isArray(me) && typeof me[0] === 'string' ? { me: [me[0], num(me[1])] as const } : {}),
    runs: { ...(isPlay(old) ? { [BEFORE]: { at, run: old } } : {}), ...entries(v['runs'], (x) => (isRaw(x) && (x['run'] === null || isPlay(x['run'])) ? { at: num(x['at']), run: x['run'] as PlayRecord | null } : undefined)) },
    ...(isRaw(v['half']) ? { half: entries(v['half'], (x) => (isRaw(x) && (x['text'] === null || typeof x['text'] === 'string') ? { at: num(x['at']), text: x['text'] } : undefined)) } : {}),
  };
}

/** Whatever in a spoilt text is still whole: each thing somebody signed stands by itself, and proves itself when it is taken in. */
export function salvage(text: string): Bundle {
  const charters: Charter[] = [], heads: Head[] = [], commits: Commit[] = [], starts = /[[,]\s*(?=\{")/g;
  for (let m = starts.exec(text); m; m = starts.exec(text)) {
    let deep = 0, i = m.index + m[0].length, quoted = false; const from = i, most = Math.min(text.length, from + 400_000);
    for (; i < most; i++) { const c = text[i]; if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true; else if (c === '{') deep++; else if (c === '}' && --deep === 0) { i++; break; } }
    if (deep !== 0) continue;
    let x: unknown; try { x = JSON.parse(text.slice(from, i)); } catch { continue; }
    if (!isRaw(x) || typeof x['sig'] !== 'string' || !named(x)) continue;
    if (Array.isArray(x['ops'])) commits.push(x as unknown as Commit); else if (Array.isArray(x['keepers'])) charters.push(x as unknown as Charter); else if (Array.isArray(x['heads'])) heads.push(x as unknown as Head);
    starts.lastIndex = i;
  }
  return { plv: 1, charters, heads, commits };
}

const later = <T extends { readonly at: number }>(a: T | undefined, b: T | undefined): T | undefined => (!a ? b : !b || b.at <= a.at ? a : b), since = <T>(a: readonly [T, number] | undefined, b: readonly [T, number] | undefined): readonly [T, number] | undefined => (!a ? b : !b || b[1] <= a[1] ? a : b);
const each = <T>(a: Readonly<Record<string, T>>, b: Readonly<Record<string, T>>, pick: (x: T | undefined, y: T | undefined) => T | undefined): Record<string, T> => { const out: Record<string, T> = { ...a }; for (const [k, y] of Object.entries(b)) { const x = pick(a[k], y); if (x !== undefined) out[k] = x; } return out; };
/** Only so many places are remembered, and only so many runs that are kept already. */
const newest = <T extends { readonly at: number }>(all: Readonly<Record<string, T>>, most: number, must: (x: T) => boolean = () => false): Record<string, T> => { const xs = Object.entries(all); return xs.length <= most ? { ...all } : Object.fromEntries(xs.filter(([, x]) => must(x)).concat(xs.filter(([, x]) => !must(x)).sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : 1)).slice(0, most))); };
type Gone = Readonly<Record<UniverseId, readonly [boolean, number]>>;
/** What is left where some of it was let go of. Not what something else in it was begun from: that is still wanted, and is as if it had been taken in again. */
function without(b: Partial<Bundle>, gone: Gone): { readonly bundle: Partial<Bundle>; readonly gone: Gone } {
  // None of this has been proven yet, and a spoilt charter may say anything of where it comes from.
  const roots = (c: Charter): readonly { readonly u: UniverseId; readonly heads: readonly Hex[] }[] => (Array.isArray(c.from) ? c.from.filter((f) => isRaw(f) && Array.isArray(f['heads'])) : []), list = (xs: unknown): readonly Hex[] => (Array.isArray(xs) ? xs : []);
  const all = new Map((b.charters ?? []).map((c) => [c.id, c])), off = new Set([...all.keys()].filter((u) => gone[u]?.[0])); if (off.size === 0) return { bundle: b, gone };
  const kept = [...all.values()].filter((c) => !off.has(c.id)); for (const c of kept) for (const f of roots(c)) { const from = all.get(f.u); if (from && off.delete(f.u)) kept.push(from); }
  const commits = new Map((b.commits ?? []).map((c) => [c.id, c])), past = (charters: readonly Charter[], stays: boolean): Set<Hex> => {
    const seen = new Set([...charters.flatMap(roots).flatMap((f) => f.heads), ...(b.heads ?? []).filter((h) => off.has(h.u) !== stays).flatMap((h) => list(h.heads))]); for (const x of seen) for (const p of list(commits.get(x)?.parents)) seen.add(p); return seen;
  };
  // What nobody's head leads to may be the only sign of something made here, so only what went with these goes.
  const went = past([...off].map((u) => all.get(u)!), false), needed = past(kept, true);
  return {
    bundle: { ...b, charters: (b.charters ?? []).filter((c) => !off.has(c.id)), heads: (b.heads ?? []).filter((h) => !off.has(h.u)), commits: (b.commits ?? []).filter((c) => !went.has(c.id) || needed.has(c.id)) },
    gone: Object.fromEntries(Object.entries(gone).map(([u, x]) => [u, x[0] && all.has(u) && !off.has(u) ? [false, x[1] + 1] as const : x])),
  };
}
/** What keys call themselves: of two by one key, the later. Whether each was signed is seen when it is taken in. */
const called = (a: Bundle['names'] = [], b: Bundle['names'] = []): NonNullable<Bundle['names']> => { const out = new Map<string, NonNullable<Bundle['names']>[number]>(); for (const x of [...a, ...b]) if (isRaw(x) && typeof x.by === 'string') { const had = out.get(x.by); if (!had || x.n > had.n) out.set(x.by, x); } return [...out.values()]; };
/**
 * Two writings as one. What is in `a` stays in the order it has there, for it may be long and nothing in it has moved, and in either what came before a thing
 * stands before it. `idle` names heads that others cover, which need not be written down again.
 */
export function unite(a: Kept, b: Kept, idle: (head: Hex) => boolean = () => false): Kept {
  const both = <T extends { readonly id: string }>(xs: readonly T[] = [], ys: readonly T[] = []): readonly T[] => { const had = new Set(xs.map((x) => x.id)), more = ys.filter((y) => !had.has(y.id)); return more.length === 0 ? xs : [...xs, ...more]; };
  const heads = both(a.bundle.heads, b.bundle.heads), over = a.gone || b.gone ? each(a.gone ?? {}, b.gone ?? {}, since) : undefined, lens = since(a.lens, b.lens), last = later(a.last, b.last), me = since(a.me, b.me), said = heads !== a.bundle.heads;
  const all = { charters: both(a.bundle.charters, b.bundle.charters), heads: said ? heads.filter((h) => !idle(h.id)) : heads, commits: both(a.bundle.commits, b.bundle.commits), ...(a.bundle.names || b.bundle.names ? { names: called(a.bundle.names, b.bundle.names) } : {}) };
  return {
    plv: 1, ...(over ? without(all, over) : { bundle: all }),
    gives: each(a.gives, b.gives, since), ...(lens ? { lens } : {}), bar: [...new Set([...a.bar, ...b.bar])], ...(a.told ?? b.told ? { told: true as const } : {}), ...(last ? { last } : {}),
    left: newest(each(a.left, b.left, later), 40), ...(me ? { me } : {}), runs: newest(each(a.runs, b.runs, later), 20, (r) => r.run !== null), ...(a.half || b.half ? { half: newest(each(a.half ?? {}, b.half ?? {}, later), 60) } : {}),
  };
}
const without1 = ({ half: _, ...k }: Kept): Kept => k;
const NOTHING: Kept = { plv: 1, bundle: {}, gives: {}, bar: [], left: {}, runs: {} };

// ── opening it ──────────────────────────────────────────────────────────────────────────

export interface Opened {
  readonly kept: Kept | null;
  /** What this window goes by. If it was opened again, or another one that was closed left something unfinished, it goes on as that one. */
  readonly id: string;
  /** The run it goes on with. */
  readonly run: PlayRecord | null;
  /** Runs of windows that are closed as well, and that nobody kept. */
  readonly others: readonly { readonly id: string; readonly run: PlayRecord }[];
  /** Texts to take away once what is in them, which is `owed`, is written where it belongs. */
  readonly loose: readonly Found[]; readonly owed: Kept | null;
  /** What could not be read this time, and how many things in it were whole. */
  readonly spoilt: readonly { readonly found: Found; readonly whole: number }[];
  /** Texts nobody could read, put aside now or before. */
  readonly aside: readonly Found[];
  readonly main: string | null;
}
const TAB = 'tab/', ASIDE = 'aside/', fresh = (): string => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');
/** `was`: what this window went by before it was loaded again, if it was. */
export async function openShelf(shelf: Shelf, was: string | null, key: Promise<Pubkey> | Pubkey): Promise<Opened> {
  const found = await shelf.all(), loose: Found[] = [], spoilt: { readonly found: Found; readonly whole: number }[] = [], aside: Found[] = []; let kept: Kept | null = null, owed: Kept | null = null, main: string | null = null;
  const add = (k: Kept): void => { kept = kept ? unite(kept, k) : k; }, owe = (k: Kept): void => { owed = owed ? unite(owed, k) : k; }, windows = new Map<string, { readonly found: Found; readonly k: Kept }[]>();
  for (const f of found) {
    const k = readKept(f.text), tab = f.name.startsWith(TAB) ? f.name.slice(TAB.length) : null;
    if (k) { add(tab === null ? k : { ...without1(k), runs: Object.fromEntries(Object.entries(k.runs).map(([, r]) => [tab, r])) }); if (f.name === MADE && !f.drop) main = f.text; if (tab !== null) windows.set(tab, [...windows.get(tab) ?? [], { found: f, k }]); else if (f.name.startsWith(ASIDE)) { loose.push({ ...f, drop: () => shelf.turn(f.name, () => null) }); owe(k); } else if (f.drop) { loose.push(f); owe(k); } continue; }
    if (f.name.startsWith(ASIDE)) { aside.push({ ...f, drop: () => shelf.turn(f.name, () => null) }); continue; }
    // It is moved to one side before anything else is written, and what can be read in it is taken up.
    const b = salvage(f.text), whole = b.charters.length + b.heads.length + b.commits.length, name = `${ASIDE}${Date.now()}-${fresh()}`; spoilt.push({ found: f, whole }); if (whole > 0) { const k = { ...NOTHING, bundle: b }; add(k); owe(k); }
    try { await shelf.turn(name, () => f.text); if (f.drop) await f.drop(); else await shelf.turn(f.name, (there) => (there === f.text ? null : undefined)); } catch { /* Then it stays where it is, and nothing is written over it. */ }
    aside.push({ name, text: f.text, drop: () => shelf.turn(name, () => null) });
  }
  // One put aside before may have come from a window that was gone before it had written down what was whole in it.
  const many = (): number => { const b = kept?.bundle; return (b?.charters?.length ?? 0) + (b?.heads?.length ?? 0) + (b?.commits?.length ?? 0); };
  for (const f of aside) { if (spoilt.some((x) => x.found.text === f.text)) continue; const b = salvage(f.text), had = many(); if (b.charters.length + b.heads.length + b.commits.length === 0) continue; const k = { ...NOTHING, bundle: b }; add(k); if (many() > had) { owe(k); spoilt.push({ found: f, whole: many() - had }); } }
  // Which of the windows that left something are closed? This one again, if it was loaded again; else the last that has something to go on with.
  // A run that was gone through with another key can only be kept with that one, and waits for it.
  const pub = await key, own = ({ part, cast }: PlayRecord): boolean => (part === undefined ? !cast.some((m) => m.by === undefined && m.who.startsWith(WALKER) && m.who !== visitorId(pub)) : cast.some((m) => m.who === part && (m.by === pub || part === visitorId(pub))));
  const all: Kept = kept ?? NOTHING, runs = Object.entries(all.runs).filter((x): x is [string, { at: number; run: PlayRecord }] => x[1].run !== null), going = runs.filter(([, r]) => own(r.run)).sort(([, a], [, b]) => b.at - a.at), others: { id: string; run: PlayRecord }[] = [];
  let id: string | null = was !== null && !runs.some(([x, r]) => x === was && !own(r.run)) && await shelf.hold(TAB + was, 700) ? was : null, run = going.find(([x]) => x === id)?.[1].run ?? null;
  for (const [x, r] of going) { if (x === id || !await shelf.hold(TAB + x)) continue; if (id === null) { id = x; run = r.run; } else others.push({ id: x, run: r.run }); }
  // What is half written in a window that is still open is not left over from anything.
  for (const [x, fs] of windows) if (x === id || others.some((o) => o.id === x)) for (const f of fs) if (f.k.half) add({ ...NOTHING, half: f.k.half });
  for (const [x, fs] of windows) { if (x === id || others.some((o) => o.id === x)) continue; if (await shelf.hold(TAB + x)) { for (const f of fs) { loose.push(f.found); owe(f.k); if (f.k.half) add({ ...NOTHING, half: f.k.half }); } shelf.letGo(TAB + x); } }
  if (id === null) { id = fresh(); await shelf.hold(TAB + id); }
  return { kept, id, run, others, loose, owed, spoilt, aside, main };
}

// ── keeping ─────────────────────────────────────────────────────────────────────────────

/** What only the page knows. */
export interface Page {
  /** Null until somebody has done something here: a window that said nothing writes nothing. */
  now(): { readonly last: Last; readonly left: readonly Left[]; readonly run: PlayRecord | null } | null;
  readonly bar: Iterable<string>;
  readonly told: boolean;
  readonly half?: Half;
  /** Given out when the page was last closed, and not again until somebody has said so. Until then nothing is written of it. */
  readonly paused?: ReadonlySet<UniverseId>;
  /** Where this window stands. */
  readonly here: UniverseId;
  /** Something has come from another window, or from a shelf that was slow, or from another device. `news`: things made that were not here. */
  came(k: Kept, how: 'window' | 'late' | 'afar', news: number): void;
  /** There is no more room, and what is new is nowhere but in this page. Null: it is written down after all. */
  full(why: Refusal | null): void;
  /** Somebody has let go of this in another window, and it is where they stand in this one. It goes from here when they do. */
  gone?(u: UniverseId): void;
  /** That one stays after all, for something has been done in it here. */
  stayed?(us: readonly UniverseId[]): void;
  /** What was let go of here is kept by another window, and is here again. */
  back?(u: UniverseId): void;
  /** Another window has stopped giving this out, and so this one has too. */
  stopped?(u: UniverseId): void;
  /** Another device gave this out when it was last open. */
  gave?(u: UniverseId): void;
}
export class Keeping {
  /** What is on the shelf already, as far as this window knows. */
  private there: Kept = NOTHING; private text: string | null = null; private ids = new Set<string>();
  private gives: Record<UniverseId, readonly [boolean, number]>; private gone: Record<UniverseId, readonly [boolean, number]>; private lens: readonly [Lens, number] | undefined;
  private readonly heads = new Map<Hex, UniverseId>(); private readonly done = new Map<string, number>();
  private bundle: Bundle | null = null; private busy: Promise<void> | null = null; private again = false; private taking = false; private why: Refusal | null = null;
  private jotted = true; private soon = 0; private then = 0; private loose: readonly Found[]; private owed: Kept | null; private seen = '';
  constructor(private readonly shelf: Shelf, private readonly plv: Pluriverse, private readonly page: Page, private readonly opened: Opened) {
    const { kept } = opened; this.gives = { ...kept?.gives }; this.gone = { ...kept?.gone }; this.lens = kept?.lens; this.loose = opened.loose; this.owed = opened.owed;
    for (const h of kept?.bundle.heads ?? []) this.heads.set(h.id, h.u);
    if (opened.main !== null) this.know(readKept(opened.main) ?? NOTHING, opened.main);
    this.stamp(); this.seen = this.is();
    this.own = this.count(); this.hands = this.count(true);
    plv.onChange(() => {
      this.bundle = null; if (this.taking) return; if (this.lingers.size > 0 && this.count(true) > this.hands) this.kept1(); this.stamp(); this.write(120);
      // What somebody has just made is on paper before they can see it.
      const n = this.count(); this.hands = this.count(true); if (n === this.own) this.at(50); else { this.own = n; this.jot(); }
    });
    this.waits = shelf.slow; let was = shelf.slow; shelf.onTurn(() => { const late = was; was = shelf.slow; void this.look(late ? 'late' : 'window').catch(() => undefined); });
  }
  get id(): string { return this.opened.id; }
  /** Why it could not be written down, for as long as it is not. */
  get full(): Refusal | null { return this.why; }

  private own = 0; private hands = 0;
  /** The shelf has not opened yet; and what came from it by the first thing written, before it could be looked through. */
  private waits = false; private early = 0;
  /** What was made with this key. `hand`: without the runs in which nobody did anything. */
  private count(hand = false): number { const { store, me } = this.plv; let n = 0; for (const c of store.commits.values()) if (c.author === me.pub && (!hand || !c.play || byHand(c.play))) n++; for (const c of store.charters.values()) if (c.by === me.pub) n++; return n; }
  private know(k: Kept, text: string | null): void { this.there = k; this.text = text; this.ids = new Set([...k.bundle.charters ?? [], ...k.bundle.heads ?? [], ...k.bundle.commits ?? []].map((x) => x.id)); }
  /** Let go of in another window while somebody stands in it in this one. It is on no shelf any more, and goes from here as soon as they are somewhere else. */
  private readonly lingers = new Set<UniverseId>();
  passes(u: UniverseId): boolean { return this.lingers.has(u); }
  /** Whether the run that goes on is in this one, and somebody has done something in it that is nowhere else. */
  private doing(u: UniverseId): boolean { let run: PlayRecord | null | undefined; try { run = this.page.now()?.run; } catch { return false; } return !!run && run.u === u && byHand(run); }
  /** Something was done in it, so it is as if they had said that they keep it. */
  private kept1(): void { const us = [...this.lingers]; this.stays(); this.page.stayed?.(us); }
  private sweep(): void {
    const { store } = this.plv; if (this.lingers.size === 0) return; if ([...this.lingers].some((u) => this.doing(u))) { this.kept1(); return; } const was = this.taking; this.taking = true;
    try { for (const u of [...this.lingers]) try { if (store.charters.has(u)) this.plv.forget(u, this.page.here); this.lingers.delete(u); } catch (e) { if (!(e instanceof Refusal)) throw e; if (e.reason !== 'standing-there') this.kept1(); } } finally { this.taking = was; }
    this.bundle = null; this.seen = this.is();
  }
  /** They keep it after all, or have done something in it since, and nobody lets go of that by letting go of what was there before. */
  stays(): void { for (const u of this.lingers) { this.gone[u] = [false, Math.max(Date.now(), (this.gone[u]?.[1] ?? 0) + 1)]; this.plv.store.forgotten.delete(u); } this.lingers.clear(); this.bundle = null; this.write(0); }
  /** What was given out when the page was last closed is not any more. */
  stops(us: Iterable<UniverseId>): void { for (const u of us) this.gives[u] = [false, Math.max(Date.now(), (this.gives[u]?.[1] ?? 0) + 1)]; this.write(0); }
  /** What has been given out, taken back, or weighed another way since it was last looked at is so from now on. */
  private is(): string { const { plv } = this; return JSON.stringify([plv.shared(), plv.lens, [...plv.store.forgotten]]); }
  private stamp(): void {
    const { store } = this.plv, on = new Set(this.plv.shared()), now = Date.now(), is = this.is(); if (is === this.seen) return; const first = this.seen === ''; this.seen = is;
    for (const u of on) if (this.gives[u]?.[0] !== true) this.gives[u] = [true, now];
    // Whoever takes it in again some day begins from nothing, so no word of where it stood counts as heard.
    for (const u of store.forgotten) if (this.gone[u]?.[0] !== true) { this.gone[u] = [true, now]; if (this.gives[u]?.[0]) this.gives[u] = [false, now]; for (const [h, of] of this.heads) if (of === u) this.heads.delete(h); }
    for (const [u, [was]] of Object.entries(this.gone)) if (was && store.charters.has(u) && !this.lingers.has(u)) this.gone[u] = [false, now];
    if (first) return;
    for (const [u, [was]] of Object.entries(this.gives)) if (was && !on.has(u) && !this.page.paused?.has(u) && this.plv.store.charters.has(u)) this.gives[u] = [false, now];
    if (JSON.stringify(this.lens?.[0]) !== JSON.stringify(this.plv.lens)) this.lens = [this.plv.lens, now];
  }
  private paper(): Kept {
    const { plv } = this, is = this.page.now(), now = is?.run && this.lingers.has(is.run.u) ? { ...is, run: null } : is, at = Date.now(); this.bundle ??= plv.export(plv.cards().filter((c) => !c.sealed && !this.lingers.has(c.u)).map((c) => c.u)); for (const h of this.bundle.heads) this.heads.set(h.id, h.u);
    return {
      plv: 1, bundle: this.bundle, gives: this.gives, ...(Object.keys(this.gone).length > 0 ? { gone: { ...this.gone } } : {}), ...(this.lens ? { lens: this.lens } : {}), bar: [...this.page.bar], ...(this.page.told ? { told: true as const } : {}), ...(now ? { last: now.last } : {}), ...(now && this.page.half ? { half: this.page.half } : {}),
      left: Object.fromEntries((now?.left ?? []).map((l) => [slot(l), l])), ...(this.own > 0 ? { me: [plv.me.pub, this.there.me?.[0] === plv.me.pub ? this.there.me[1] : at] as const } : {}),
      runs: { ...Object.fromEntries([...this.done].map(([id, x]) => [id, { at: x, run: null }])), ...(now ? { [this.opened.id]: { at, run: now.run } } : {}) },
    };
  }
  /** At once, and only what is not on the shelf yet: this is what is left when the page is gone the next moment. False when there is no room even for that. */
  jot(): boolean {
    clearTimeout(this.soon); this.soon = 0; this.sweep(); if (this.shelf.swept) this.know(NOTHING, null); const p = this.paper(), { there, ids } = this, { id } = this.opened, news = <T extends { readonly id: string }>(xs: readonly T[] = []): T[] => xs.filter((x) => !ids.has(x.id));
    const bundle = { charters: news(p.bundle.charters), heads: news(p.bundle.heads), commits: news(p.bundle.commits) }; if (bundle.charters.length + bundle.heads.length + bundle.commits.length === 0 && !p.last) return true;
    const small: Kept = { ...p, bundle, left: Object.fromEntries(Object.entries(p.left).filter(([k, l]) => (there.left[k]?.at ?? -1) < l.at)), runs: p.last ? { [id]: p.runs[id]! } : {} };
    this.jotted = this.shelf.jot(TAB + id, JSON.stringify(small)); if (!this.jotted) this.shelf.jot(TAB + id, null); return this.jotted;
  }
  /** A run has moved on: within a second is soon enough. */
  moved(): void { if (!this.soon) this.at(1000); }
  private at(ms: number): void { clearTimeout(this.soon); this.soon = setTimeout(() => { if (!this.jot()) this.write(0); }, ms) as unknown as number; }
  write(ms: number): void { clearTimeout(this.then); this.then = setTimeout(() => { void this.now(); }, ms) as unknown as number; }
  /** The page is put away, and may not come back. */
  leaving(): void { this.jot(); void this.now(); }
  /** Unites what is here with what is there, in one breath that no other window can come into. */
  now(): Promise<void> {
    clearTimeout(this.then); if (this.busy) { this.again = true; return this.busy; }
    return this.busy = (async () => { do { this.again = false; await this.once(); } while (this.again); })().finally(() => { this.busy = null; });
  }
  private async once(): Promise<void> {
    this.sweep(); const { owed, loose } = this, paper = this.paper(), mine = owed ? unite(owed, paper) : paper, own = new Set(paper.bundle.heads?.map((h) => h.id)), idle = (h: Hex): boolean => this.heads.has(h) && !own.has(h);
    let there: Kept | null = null, next: Kept = mine, text = '', odd: string | null = null;
    const read = (t: string | null): string | undefined => {
      odd = null; there = t === null ? null : t === this.text ? this.there : readKept(t); if (t !== null && !there) { odd = t; return undefined; }
      // A run is written beside the shelf, where that can be done in no time, and here only that it is over; and where nothing can be written beside it, here.
      const had = there?.runs ?? {}, gone = this.holds(there) ? each(mine.gone ?? {}, this.gone, since) : mine.gone, whole: Kept = { ...mine, ...(gone ? { gone } : {}), runs: Object.fromEntries(Object.entries(mine.runs).filter(([k, r]) => (r.run === null ? had[k]?.run : !this.jotted || owed?.runs[k]))) };
      if (there ? !this.news(there, whole, owed !== null) : this.empty(whole)) { next = there ?? NOTHING; text = t ?? ''; return undefined; }
      next = there ? unite(there, whole, idle) : whole; return text = JSON.stringify(next);
    };
    try {
      await this.shelf.turn(MADE, read);
      // Somebody has written there what this page cannot read. It is put aside, and then this is written.
      if (odd !== null) { const bad: string = odd; await this.shelf.turn(`${ASIDE}${Date.now()}-${fresh()}`, () => bad); await this.shelf.turn(MADE, (t) => (t === bad ? read(null) ?? null : read(t))); }
    } catch (e) {
      // What is on the shelf stays as it was. Whatever is new may still find room beside it, and then it is as safe as the rest.
      this.tell(this.jot() && !owed ? null : e instanceof Refusal ? e : new Refusal('shelf-shut', 'This browser would not write down what you have made.', 'It may go when the page closes. Save it to a file now.')); return;
    }
    const other = there as Kept | null, moved = text !== this.text; if (text !== '') this.know(next, text);
    this.tell(null); if (other && moved) this.take(other, 'window');
    // Another may have been laid beside these in the meantime, and those stay for the next time.
    for (const f of loose) await f.drop?.().catch(() => undefined); this.loose = this.loose.filter((f) => !loose.includes(f)); if (this.owed === owed) this.owed = null;
    if (paper.last) this.jot();
  }
  private tell(why: Refusal | null): void { if (why?.message === this.why?.message && (why === null) === (this.why === null)) return; this.why = why; this.page.full(why); }
  private empty(k: Kept): boolean { return (this.jotted || !k.last) && (k.bundle.commits?.length ?? 0) + (k.bundle.charters?.length ?? 0) === 0 && Object.keys(k.gives).length === 0 && k.gone === undefined && k.lens === undefined && k.told === undefined && Object.keys(k.runs).length === 0 && k.bar.length < 2; }
  /** Whether anything in b is not in a. Where one stands and what is half written is written beside the shelf, and that is enough, unless it is `owed` from a window that is closed. */
  private news(a: Kept, b: Kept, owed: boolean): boolean {
    const known = a === this.there ? this.ids : new Set([...a.bundle.charters ?? [], ...a.bundle.heads ?? [], ...a.bundle.commits ?? []].map((x) => x.id)), over = <T>(x: Readonly<Record<string, T>>, y: Readonly<Record<string, T>>, at: (t: T) => number): boolean => Object.entries(y).some(([k, v]) => { const had = x[k]; return had === undefined || at(had) < at(v); });
    return [...b.bundle.charters ?? [], ...b.bundle.heads ?? [], ...b.bundle.commits ?? []].some((x) => !known.has(x.id)) || over(a.gives, b.gives, (x) => x[1]) || over(a.gone ?? {}, b.gone ?? {}, (x) => x[1]) || since(a.lens, b.lens) !== a.lens || b.bar.some((s) => !a.bar.includes(s)) || (b.told === true && a.told !== true)
      || (b.me !== undefined && b.me[0] !== a.me?.[0]) || over(a.runs, b.runs, (x) => x.at) || (this.jotted && !owed ? false : later(a.last, b.last) !== a.last || over(a.left, b.left, (x) => x.at) || over(a.half ?? {}, b.half ?? {}, (x) => x.at));
  }
  /** Whoever let go of a universe in another window cannot have meant what was made of it here and is on no shelf yet. It stays, and so does all that it stands on. */
  private holds(there: Kept | null): boolean {
    const { store, me } = this.plv, us: UniverseId[] = [];
    const made = (u: UniverseId): boolean => { for (const id of store.closure(store.heads(u))) { const c = store.commits.get(id); if ((c?.author === me.pub || c?.director === me.pub) && !this.ids.has(id) && (!c.play || byHand(c.play))) return true; } return false; };
    for (const [u, [is, at]] of Object.entries(there?.gone ?? {})) if (is && (this.gone[u]?.[1] ?? -1) < at && store.charters.has(u) && (made(u) || this.doing(u))) { this.gone[u] = [false, Math.max(Date.now(), at + 1)]; us.push(u); }
    if (us.length > 0) this.page.stayed?.(us); return us.length > 0;
  }
  /** Takes up what another has written. */
  private take(k: Kept, how: 'window' | 'late' | 'afar'): void {
    const { plv } = this, { store } = plv, { bundle: b, gone } = without(k.bundle, each(this.gone, k.gone ?? {}, since)), bundle = { charters: (b.charters ?? []).filter((c) => !store.charters.has(c.id)), heads: (b.heads ?? []).filter((h) => !this.heads.has(h.id)), commits: (b.commits ?? []).filter((c) => !store.commits.has(c.id)), ...(b.names ? { names: b.names } : {}) };
    const went = Object.keys(this.gone).filter((u) => this.gone[u]![0]); this.taking = true; let news = 0;
    try {
      for (const h of bundle.heads) this.heads.set(h.id, h.u);
      // Let go of in another window, so it goes here too, unless somebody stands in it here, or something else here rests on it.
      for (const [u, [is]] of Object.entries(gone)) if (is && store.charters.has(u)) try { plv.forget(u, this.page.here); } catch (e) { if (!(e instanceof Refusal)) throw e; if (e.reason === 'standing-there' && !this.lingers.has(u)) { this.lingers.add(u); if (u === this.page.here) this.page.gone?.(u); } }
      this.gone = Object.fromEntries(Object.entries(gone).map(([u, x]) => [u, x[0] && store.charters.has(u) && !this.lingers.has(u) ? [false, Date.now()] as const : x])); for (const [u, [is]] of Object.entries(this.gone)) if (is) store.forgotten.add(u); else store.forgotten.delete(u);
      if (bundle.charters.length + bundle.heads.length + bundle.commits.length > 0) { const r = plv.import(bundle); news = r.added.commits + r.added.charters; }
      for (const [u, x] of Object.entries(k.gives)) if ((this.gives[u]?.[1] ?? -1) < x[1] && store.charters.has(u)) { this.gives[u] = x; if (x[0] && how !== 'window' && this.page.gave) this.page.gave(u); else { if (!x[0] && how === 'window' && plv.shared().includes(u)) this.page.stopped?.(u); plv.share(u, x[0]); } }
      if (k.lens && (this.lens?.[1] ?? -1) < k.lens[1]) { this.lens = k.lens; if (JSON.stringify(k.lens[0]) !== JSON.stringify(plv.lens)) plv.setLens(k.lens[0]); }
      // Taken in again there, so it stays here as well.
      for (const u of [...this.lingers]) if (!this.gone[u]?.[0]) this.lingers.delete(u);
      this.seen = this.is();
    } finally { this.taking = false; this.own = this.count(); this.hands = this.count(true); }
    if (how === 'window') for (const u of went) if (!this.gone[u]?.[0] && store.charters.has(u)) this.page.back?.(u);
    if (this.waits && how === 'window') this.early += news; else if (how === 'late') { news += this.early; this.waits = false; }
    this.page.came(k, how, news);
  }
  /** Looks whether somebody else has put something there. */
  private async look(how: 'window' | 'late'): Promise<void> {
    if (how === 'window') { let k: Kept | null = null, t = ''; await this.shelf.turn(MADE, (there) => { if (there !== null && there !== this.text) { k = readKept(there); t = there; } return undefined; }); if (k) { this.holds(k); this.know(k, t); this.take(k, how); } return; }
    // It has opened at last. Everything in it is looked through as it would have been at the start.
    const o = await openShelf(this.shelf, null, this.plv.me.pub); this.shelf.letGo(TAB + o.id); for (const x of o.others) this.shelf.letGo(TAB + x.id);
    this.loose = [...this.loose, ...o.loose]; if (o.owed) this.owe(o.owed); if (o.main !== null) this.know(readKept(o.main) ?? NOTHING, o.main); if (o.kept) this.take(o.kept, how); await this.now();
  }
  /** Copies from other devices, and this one's own from before it was cleared. Each device has a key of its own, so whose was in use there last is no news of the one here. */
  async afar(texts: readonly string[]): Promise<void> { const all = texts.map(readKept).filter((k) => k !== null); if (all.length > 0) { const k = all.reduce((a, b) => unite(a, b)), { me, ...rest } = k; this.owe(me && this.own === 0 && !this.there.me ? k : rest); this.take(k, 'afar'); } await this.now(); }
  /** What has been read somewhere else is written here as it was read, whether this page could take all of it in or not. */
  private owe(k: Kept): void { this.owed = this.owed ? unite(this.owed, k) : k; }
  /** The run of a window that is closed has been kept, and need not be again. */
  async kept(id: string): Promise<void> { this.done.set(id, Date.now()); await this.now(); if (this.why === null) this.shelf.jot(TAB + id, null); this.shelf.letGo(TAB + id); }
}
