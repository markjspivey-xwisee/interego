import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { schnorrSign as schnorr } from '@interego/core/crypto';
import { Refusal, canonical, checkCharter, checkCommit, checkHead, didKey, grammarCommit, makeCharter, makeCommit, makeHead, newKeys, readKeys, sha256, uniq, visitorId, voice, writeKeys } from '../src/bytes.js';
import { Store, join } from '../src/store.js';
import { factKey, inside, refsIn, view, viewOf } from '../src/view.js';
import type { ViewOptions } from '../src/view.js';
import { EVEN, UNADOPTED, canon } from '../src/lens.js';
import { readings, scopesOf, settle, waysToSettle, worldOf } from '../src/settle.js';
import { carry, causeOf, clean, compare, contact, converge, fork, found, keeps, loom, preview, say, twoWays } from '../src/multiverse.js';
import { checkPack, loadPack, loading, packOf, through } from '../src/pack.js';
import { LIMITS, PREDICATES, WORLD } from '../src/vocab.js';
import { LONGEST, changes, readConds, readDeeds, readEffects } from '../src/deeds.js';
import { threads } from '../src/quests.js';
import type { Commit, CommitBody, Dot, Fact, Head, Hex, Id, Keys, Law, Op, Pack, Paradox, Say, SettleArg, Settling, UniverseId, Val, View } from '../src/types.js';

// Nothing here is judged by the clock. This stops only what would never end, on a machine with other work to do.
vi.setConfig({ testTimeout: 60_000 });

// ── histories without signatures, so that there can be thousands of them ────────────────

/** Mulberry32. The same seed is the same history on every machine. */
const rng = (seed: number) => (): number => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const at = <T>(xs: readonly T[], i: number): T => { const x = xs[i]; if (x === undefined) throw new Error(`nothing at ${i} of ${xs.length}`); return x; };
const G = grammarCommit().id;
const blank = (): Store => { const s = new Store(); s.commits.set(G, grammarCommit()); return s; };
/** Puts a commit in without a signature. The view reads commits a store already holds; whether they may be held is tried further down, with real ones. */
function put(s: Store, parents: readonly Hex[], author: string, ops: readonly Op[], more: Partial<CommitBody> = {}): Hex {
  const body: CommitBody = { v: 1, parents: uniq(parents), author, ops, ...more }, id = sha256(canonical(body));
  if (!s.commits.has(id)) s.commits.set(id, { ...body, id, sig: '' });
  return id;
}
const S = (s: Id, p: string, o: Val, more: Partial<Say> = {}): Say => ({ op: 'say', s, p, o, ...more });
const ref = (id: Id): Val => ({ ref: id });
const kinds = (v: View): string => v.paradoxes.map((p) => p.kind + (p.held ? '*' : '') + (p.soft ? '?' : '')).sort().join();
const told = (v: View): string => v.facts.map((f) => `${f.s}.${f.p}=${typeof f.o === 'string' ? f.o : canonical(f.o)}`).sort().join(' ');
const ruler: Law = { k: 'one', p: 'ruler' };
const cpu = (f: () => void): number => { const was = process.cpuUsage(); f(); const { user, system } = process.cpuUsage(was); return user + system; };
/** Text sorted, kept and found again: what reading a history is made of, and always as much of it. */
const yard = (): void => { const m = new Map(Array.from({ length: 40_000 }, (_, i) => `${Math.imul(i, 0x9E3779B1) >>> 0} ${i}`).sort().map((x, i) => [x, i])); let n = 0; for (const k of m.keys()) n += m.get(k)! + k.length; if (n === 0) throw new Error('nothing was done'); };
/** What something costs, in yards: by the processor's count and never the clock's, beside work that does not change. So a slow machine is as good a judge as a quick one, and a busy one as a quiet. */
const cost = (f: () => void): number => { const one = [cpu(yard), cpu(yard)]; const took = cpu(f); one.push(cpu(yard), cpu(yard)); return took / Math.min(...one); };

const U: ViewOptions = { u: 'U', keepers: ['mira'], quorum: 1 }, PAIR: ViewOptions = { u: 'U', keepers: ['mira', 'odo'], quorum: 2 }, ANYONE: ViewOptions = {};
interface History { readonly s: Store; readonly ids: readonly Hex[]; readonly r: () => number; pick<T>(xs: readonly T[]): T }
/** People who say things, change their minds, settle disputes, name one thing by two names, and bring branches together, in no particular order. */
function history(seed: number, n: number, o: ViewOptions): History {
  const r = rng(seed), s = blank(), pick = <T>(xs: readonly T[]): T => at(xs, Math.floor(r() * xs.length)), ids: Hex[] = [], duel = seed % 5 === 0;
  ids.push(put(s, [G], 'mira', [{ op: 'law', law: ruler }, { op: 'law', law: { k: 'never', a: ['ruler', 'Cael'], b: ['tag', 'drowned'] } }, S('a', 'kind', 'realm', r() < .3 ? { axiom: true } : {}), S('b', 'kind', 'realm'), S('a', 'ruler', 'Ansa', r() < .3 ? { axiom: true } : {})]));
  const act = (heads: readonly Hex[]): Op[] => {
    const v = view(s, heads, o), ops: Op[] = [], some = (): Fact | undefined => (v.facts.length > 0 ? pick(v.facts) : undefined);
    for (let k = 0; k < 1 + Math.floor(r() * 2); k++) {
      const x = r(), f = some(), ratify = r() < .5 ? { ratify: 'U' } : {}, p = duel ? 'ruler' : pick(['ruler', 'ruler', 'tag', 'within', 'born', 'died', 'kind']);
      const next = S(duel ? 'a' : pick(['a', 'b', 'c']), p, p === 'ruler' ? pick(['Ansa', 'Bror', 'Cael']) : p === 'tag' ? pick(['walled', 'drowned']) : p === 'within' ? ref(pick(['a', 'b', 'c'])) : p === 'kind' ? pick(['realm', 'isle']) : Math.floor(r() * 9));
      const open = v.open.filter((q) => q.facts.length > 1);
      if (x < .58) {
        const old = p === 'tag' || p === 'within' ? [] : v.of(next.s, p).flatMap((g) => g.dots);
        ops.push({ ...next, ...(old.length > 0 ? { over: old } : {}), ...(f && r() < .25 ? { because: [at(f.dots, 0)] } : {}), ...(r() < .1 ? { axiom: true } : {}), ...ratify });
      } else if (x < .74 && f) ops.push({ op: 'unsay', over: f.dots, ...ratify });
      else if (x < .78) ops.push({ op: 'same', a: pick(['a', 'b', 'c']), b: pick(['b', 'c', 'd']) });
      else if (x < .80 && f) ops.push({ op: 'hold', dots: f.dots });
      else if (x < .83 && v.asks.length > 0) ops.push({ op: 'ratify', u: 'U', dots: [pick(v.asks).dot] });
      // The tempting way to settle something: take back what the other one said.
      else if (open.length > 0 && x < .9) ops.push({ op: 'unsay', over: v.fact(pick(pick(open).facts))?.dots ?? [], ...ratify });
      else if (open.length > 0) { const q = pick(open); ops.push(...settle(v, q, pick<Settling>(['choose', 'stand', 'choose']), { side: r() < .5 ? 0 : 1 }, 'U')); }
      else ops.push(next);
    }
    return ops;
  };
  while (ids.length < n) {
    const heads = r() < .3 && ids.length > 2 ? s.frontier([pick(ids), pick(ids)]) : [pick(ids.slice(-4))], id = put(s, heads, pick(['mira', 'odo', 'sef']), act(heads));
    if (!ids.includes(id)) ids.push(id);
  }
  // Two people take back each other's answer at once: rare by chance, and the race that matters most.
  if (duel) for (const id of [...ids].reverse()) {
    const p = view(s, [id], o).open.find((q) => q.kind === 'clash' && q.facts.length > 1);
    if (p) { for (const [i, who] of (['mira', 'odo'] as const).entries()) ids.push(put(s, [id], who, [{ op: 'unsay', over: view(s, [id], o).fact(at(p.facts, i))?.dots ?? [], ratify: 'U' }])); break; }
  }
  return { s, ids, r, pick };
}
/** Counts what held and what did not, and says which history broke a law, which is all there is to go on. */
class Tally {
  readonly ran = new Map<string, number>();
  readonly broke = new Map<string, string[]>();
  say(law: string, ok: boolean, where: string): void { this.ran.set(law, (this.ran.get(law) ?? 0) + 1); if (!ok) this.broke.set(law, [...(this.broke.get(law) ?? []), where]); }
  failures(law: string): number { return this.broke.get(law)?.length ?? 0; }
}

describe('the same on every machine', () => {
  /** What of Math is worked out the same everywhere. The rest may differ in its last digit from one engine to another, and src/fixed.ts is there instead. */
  const EXACT = new Set(['abs', 'ceil', 'floor', 'imul', 'max', 'min', 'round', 'sign', 'sqrt', 'trunc']);
  /** What a source uses that depends on the machine, the hour or the reader's language. Comments and texts are not looked at. */
  const loose = (text: string): readonly string[] => {
    const file = ts.createSourceFile('x.ts', text, ts.ScriptTarget.ES2022, true), out: string[] = [];
    const see = (n: ts.Node): void => {
      const { parent } = n;
      if (ts.isIdentifier(n) && n.text === 'Math' && !(ts.isPropertyAccessExpression(parent) && parent.expression === n && EXACT.has(parent.name.text))) out.push(parent.getText(file).slice(0, 40));
      if (ts.isIdentifier(n) && ['Date', 'Intl'].includes(n.text)) out.push(n.text);
      if (ts.isIdentifier(n) && /^(?:localeCompare|toLocale\w*)$/.test(n.text)) out.push(n.text);
      ts.forEachChild(n, see);
    };
    see(file); return out;
  };
  it('nothing under src asks for a sine, a clock, a die or the order of letters in somebody’s language', () => {
    const dir = new URL('../src/', import.meta.url), files = readdirSync(dir).filter((f) => f.endsWith('.ts')); expect(files.length).toBeGreaterThan(20);
    expect(files.flatMap((f) => loose(readFileSync(new URL(f, dir), 'utf8')).map((x) => `${f}: ${x}`))).toEqual([]);
    // The control: each of them is found where it is.
    for (const x of ['Math.sin(1)', 'Math.random()', 'Math.hypot(1, 2)', 'const { cos } = Math', "Math['pow'](2, 3)", 'new Date()', 'Date.now()', "'a'.localeCompare('b')", '(1).toLocaleString()']) expect(loose(x), x).toHaveLength(1);
    expect(loose("/* Math.sin */ const a = 'Date'; Math.sqrt(4);")).toEqual([]);
  });
});

describe('laws of merging', () => {
  it('hold for thousands of histories, whoever may do what', () => {
    const t = new Tally(), seen = new Map<string, number>();
    // The first ones are rare: found among a hundred thousand, and in none of the thousand that follow.
    for (const seed of [109511, 121595, 127166, 129395, 210824, 213044, 213773, 234519, 307110, 335211, 386386, ...Array.from({ length: 1000 }, (_, i) => i + 1)]) {
      const o = at([U, PAIR, ANYONE], seed % 3), { s, ids, r, pick } = history(seed, 4 + (seed % 9), o), last = seed % 10 === 0, a = last ? at(ids, ids.length - 1) : pick(ids), b = last ? at(ids, ids.length - 2) : pick(ids), c = pick(ids), where = `seed ${seed}`;
      const V = (h: readonly Hex[]): View => view(s, h, o), m = (x: Hex, y: Hex, who = 'merger'): Hex => put(s, join(s, [x], [y]), who, []);
      const ab = m(a, b), ba = m(b, a, 'other'), bc = m(b, c), ac = m(a, c), va = V([a]), vb = V([b]), vab = V([ab]);
      for (const p of vab.paradoxes) seen.set(p.kind, (seen.get(p.kind) ?? 0) + 1);
      const other = new Store();
      for (const k of [...s.commits.keys()].sort(() => r() - .5)) other.commits.set(k, s.commits.get(k) as Commit);
      t.say('the order things arrive in', view(other, [ab], o).hash === vab.hash, where);
      t.say('either way round', vab.hash === V([ba]).hash, where);
      t.say('in any grouping', new Set([V([m(ab, c)]).hash, V([m(a, bc)]).hash, V([m(ac, b)]).hash, V(join(s, [a], [b], [c])).hash]).size === 1, where);
      t.say('with itself', V([m(a, a)]).hash === va.hash && join(s, [a], [a]).join() === a, where);
      t.say('with its own past', [...s.past(a)].every((p) => join(s, [a], [p]).join() === a), where);
      t.say('twice, by two people', V([m(ab, ba)]).hash === vab.hash, where);
      // What the other side did, so that everything lost or healed has somebody's name on it.
      const news = [...s.past(b)].filter((k) => !s.past(a).has(k)).flatMap((k) => (s.commits.get(k) as Commit).ops), touched = new Set(news.flatMap((op) => (op.op === 'hold' || op.op === 'ratify' ? op.dots : op.over ?? [])));
      const glued = news.some((op) => op.op === 'same' || op.op === 'law' || op.op === 'ratify'), alive = new Set(vab.facts.flatMap((f) => f.dots)), left = (f: Fact): boolean => f.dots.some((d) => alive.has(d));
      // An overturning waits for its keepers, so the other side can bring the word that lets an old one through.
      t.say('nothing is lost without a saying that did it', glued || va.facts.every((f) => left(f) || f.dots.every((d) => touched.has(d))), where);
      t.say('nothing is made up', vab.facts.every((f) => f.dots.every((d) => s.past(a).has(d.slice(0, 64)) || s.past(b).has(d.slice(0, 64)))), where);
      // A founding claim that joins a quarrel makes it a quarrel with a founding claim, and it is the same one. An empty question goes when the other side brings an answer.
      const sort = (p: Paradox): string => (p.kind === 'axiom' ? 'clash' : p.kind), asks = (d: Dot): string => { const op = s.commits.get(d.slice(0, 64))?.ops[Number(d.slice(65))]; return op?.op === 'say' ? op.p : ''; };
      const answered = (p: Paradox): boolean => p.kind === 'hollow' && vab.of(p.about as Id, asks(at(p.dots, 0))).length > 0;
      t.say('no paradox goes away unexplained', glued || va.open.every((p) => vab.paradoxes.some((q) => sort(q) === sort(p) && p.dots.some((d) => q.dots.includes(d))) || p.dots.some((d) => touched.has(d)) || answered(p)), where);
      const rulers = (v: View): Set<Id> => new Set(v.facts.filter((f) => f.p === 'ruler' && f.m === 'Asserted').map((f) => f.s)), same = [...s.closure([a, b])].some((k) => (s.commits.get(k) as Commit).ops.some((op) => op.op === 'same'));
      if (!same) for (const x of rulers(va)) if (rulers(vb).has(x)) t.say('no question is emptied in silence', vab.of(x, 'ruler').length > 0 || vab.paradoxes.some((p) => p.kind === 'hollow' && p.about === x), where);
      // What both sides hold can still go, when each struck what the other's stood on. Only then, and there is a case of it by hand below. (It has not gone if
      // it goes by another name now, because each side had made one thing of two.)
      const kab = new Set(vab.facts.map((f) => f.k)), opsOf = (x: Hex, y: Hex): readonly Op[] => [...s.past(x)].filter((k) => !s.past(y).has(k)).flatMap((k) => (s.commits.get(k) as Commit).ops), struck = (ops: readonly Op[]): Set<Dot> => new Set(ops.flatMap((op) => (op.op === 'say' || op.op === 'unsay' ? op.over ?? [] : [])));
      const oa = opsOf(a, b), ob = opsOf(b, a), ka = struck(oa), kb = struck(ob), waited = [...oa, ...ob].some((op) => op.op === 'ratify');
      for (const f of va.facts) { const g = vb.fact(f.k); if (g && !left(f) && !left(g) && !kab.has(f.k)) t.say('what both hold goes only when each struck what the other stood on', waited || (f.dots.every((d) => kb.has(d)) && g.dots.every((d) => ka.has(d))), where); }
      // Tempting, and not so. If one of these ever holds, the histories have stopped trying anything.
      t.say('X paradoxes only pile up', va.open.every((p) => vab.open.some((q) => q.id === p.id)), where);
      if (va.open.length + vb.open.length === 0) t.say('X two worlds without paradoxes make one', vab.open.length === 0, where);
    }
    for (const [law, n] of t.ran) if (!law.startsWith('X')) expect([law, t.broke.get(law)?.slice(0, 5) ?? []], `${law}: ${t.failures(law)} of ${n}`).toEqual([law, []]);
    expect(t.ran.get('what both hold goes only when each struck what the other stood on')).toBeGreaterThan(3);
    for (const law of ['X paradoxes only pile up', 'X two worlds without paradoxes make one']) expect(t.failures(law), law).toBeGreaterThan(0);
    // And that the histories got into every kind of trouble there is.
    for (const k of ['clash', 'axiom', 'ghost', 'hollow', 'time', 'cycle', 'dangling', 'rule', 'unfounded']) expect(seen.get(k) ?? 0, k).toBeGreaterThan(0);
  });

  it('a branch reads as what it left, at the moment it leaves, whatever has been overturned and by whomever it is kept', () => {
    let overturned = 0, asked = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const o = seed % 2 === 0 ? U : PAIR, { s, ids, pick } = history(seed, 6 + (seed % 9), o), u = { u: 'U', keepers: o.keepers ?? [], quorum: o.quorum ?? 1 }, heads = s.frontier([pick(ids), pick(ids)]), here = view(s, heads, o);
      const F: ViewOptions = { u: 'F', keepers: ['sef'], quorum: 1, lineage: [{ ...u, heads }] }, there = view(s, heads, F);
      expect([seed, there.hash]).toEqual([seed, here.hash]);
      expect(there.asks.map((x) => x.dot)).toEqual(here.asks.map((x) => x.dot));
      if (here.asks.length > 0) asked++;
      if (view(s, heads, { ...u, keepers: [] }).hash !== here.hash) overturned++;
      // And a branch of that branch, once something has happened there.
      const mine = here.asks[0], on = put(s, heads, 'sef', [...(mine ? [{ op: 'ratify', u: 'F', dots: [mine.dot] } as const] : []), S('a', 'ruler', 'Dag', { over: here.of('a', 'ruler').flatMap((f) => f.dots), ratify: 'F' })]), f = view(s, [on], F);
      const g = view(s, [on], { u: 'G', keepers: ['mira'], quorum: 1, lineage: [{ u: 'F', keepers: ['sef'], quorum: 1, heads: [on], since: heads }, { ...u, heads }] });
      expect([seed, g.hash]).toEqual([seed, f.hash]);
    }
    expect([overturned > 50, asked > 50]).toEqual([true, true]);
  });

  it('two people settling one paradox at once never empty it, and never disagree unnoticed', () => {
    const t = new Tally(), HOW: readonly Settling[] = ['choose', 'choose', 'stand', 'retcon', 'braid', 'bridge'];
    for (let seed = 1; seed <= 2000; seed++) {
      const r = rng(seed), pick = <T>(xs: readonly T[]): T => at(xs, Math.floor(r() * xs.length)), s = blank(), o: ViewOptions = { u: 'U', keepers: ['x', 'y', 'z'], quorum: 1 };
      const g = put(s, [G], 'z', [{ op: 'law', law: ruler }, S('north', 'kind', 'place'), S('south', 'kind', 'place'), S('realm', 'ruler', 'Ansa', r() < .3 ? { axiom: true } : {})]), one = (who: string, name: string): Hex => put(s, [g], who, [S('realm', 'ruler', name, { over: [`${g}/3`], ...(r() < .5 ? { ratify: 'U' } : {}) })]);
      const x = one('x', 'Bror'), y = one('y', 'Cael'), h = join(s, [x], [y]), v = view(s, h, o), p = pick(v.open.filter((q) => q.kind === 'clash' || q.kind === 'axiom')), arg = (): SettleArg => ({ side: r() < .5 ? 0 : 1, o: pick(['Edda', 'Frey']), scopes: ['north', 'south', 'east'].slice(0, p.facts.length) });
      const h1 = pick(HOW), h2 = pick(HOW), a = put(s, h, 'x', settle(v, p, h1, arg())), b = put(s, h, 'y', settle(v, p, h2, arg())), alone = view(s, [a], o), both = view(s, join(s, [a], [b]), o), where = `seed ${seed}, ${p.kind} ${h1} and ${h2}`;
      const says = (q: View): string => q.facts.filter((f) => f.p === 'ruler').map((f) => `${canonical(f.o)} ${f.in ?? ''}`).sort().join();
      t.say('it closes what it settles', !alone.open.some((q) => q.id === p.id), where);
      t.say('a branch that had not heard does not open it again', view(s, join(s, [a], [y]), o).hash === alone.hash, where);
      t.say('the question keeps an answer', both.facts.some((f) => f.p === 'ruler'), where);
      if (h1 === 'choose' && h2 === 'choose') { const q = view(s, [b], o); t.say('two winners are a paradox again', says(alone) === says(q) ? both.open.length <= alone.open.length : both.open.length > 0, where); }
    }
    for (const law of t.ran.keys()) expect([law, t.broke.get(law)?.slice(0, 5) ?? []], `${t.failures(law)} of ${t.ran.get(law) ?? 0}`).toEqual([law, []]);
    expect(t.ran.get('two winners are a paradox again') ?? 0).toBeGreaterThan(150);
  });

  it('a three-way merge of states, which is what git does, does not keep these laws', () => {
    // The control. Same kind of history, one question, and the answer worked out from what the sides say now rather than from what was said over what.
    interface Knot { readonly parents: readonly number[]; readonly state: string; readonly set: boolean }
    const t = new Tally();
    const key = (xs: Iterable<string>): string => uniq(xs).join(' '), of = (x: string): Set<string> => new Set(x === '' ? [] : x.split(' '));
    const merge3 = (b: string, o: string, h: string): string => { const B = of(b), O = of(o), H = of(h); return key([...O].filter((x) => H.has(x) || !B.has(x)).concat([...H].filter((x) => !B.has(x)))); };
    for (let seed = 1; seed <= 3000; seed++) {
      const r = rng(seed), ks: Knot[] = [{ parents: [], state: 'Ansa', set: false }], pasts = new Map<number, ReadonlySet<number>>(), k = (i: number): Knot => at(ks, i), pick = (xs: readonly number[]): number => at(xs, Math.floor(r() * xs.length));
      const past = (i: number): ReadonlySet<number> => { let p = pasts.get(i); if (!p) pasts.set(i, p = new Set([i, ...k(i).parents.flatMap((x) => [...past(x)])])); return p; };
      const add = (n: Knot): number => ks.push(n) - 1;
      const base = (a: number, b: number): string => {
        const both = [...past(a)].filter((x) => past(b).has(x)), [first = 0, ...rest] = both.filter((x) => !both.some((y) => y !== x && past(y).has(x)));
        return rest.reduce((state, x) => merge3(base(first, x), state, k(x).state), k(first).state);
      };
      const merge = (a: number, b: number): number => (past(a).has(b) ? a : past(b).has(a) ? b : add({ parents: [a, b], state: merge3(base(a, b), k(a).state, k(b).state), set: false }));
      const ids = [0];
      for (let i = 1; i < 3 + (seed % 6); i++) { const p = pick(ids.slice(-4)); ids.push(r() < .25 && ids.length > 2 ? merge(p, pick(ids)) : add({ parents: [p], state: at(['Ansa', 'Bror', 'Cael'], Math.floor(r() * 3)), set: true })); }
      const [a, b, c] = [pick(ids), pick(ids), pick(ids)], ab = merge(a, b);
      t.say('in any grouping', k(merge(ab, c)).state === k(merge(a, merge(b, c))).state, '');
      if (k(a).set && k(b).set && !past(a).has(b) && !past(b).has(a) && k(a).state !== k(b).state) t.say('both last words survive', [k(a).state, k(b).state].every((x) => of(k(ab).state).has(x)), '');
    }
    expect([t.failures('in any grouping') > 0, t.failures('both last words survive') > 0]).toEqual([true, true]);
  });
});

describe('merging by hand', () => {
  it('three branches that agree two by two and cannot all be so', () => {
    const s = blank(), g = put(s, [G], 'z', [{ op: 'law', law: { k: 'acyclic', p: 'before' } }, ...['siege', 'flood', 'comet'].map((x) => S(x, 'kind', 'event'))]);
    const [a, b, c] = ([['siege', 'flood'], ['flood', 'comet'], ['comet', 'siege']] as const).map(([x, y]) => put(s, [g], x, [S(x, 'before', ref(y))])) as [Hex, Hex, Hex];
    for (const two of [[a, b], [b, c], [a, c]]) expect(kinds(view(s, two))).toBe('');
    expect(kinds(view(s, [a, b, c]))).toBe('cycle');
  });
  it('two people settle the same thing in opposite ways', () => {
    const s = blank(), g = put(s, [G], 'z', [{ op: 'law', law: ruler }]), x = put(s, [g], 'x', [S('realm', 'ruler', 'Bror')]), y = put(s, [g], 'y', [S('realm', 'ruler', 'Cael')]), v = view(s, [x, y]), p = at(v.open, 0), side = (o: string): number => p.facts.findIndex((k) => v.fact(k)?.o === o);
    // By taking back what the other said, the realm ends with no ruler. That is noticed, and it has the answers to put back.
    const hole = view(s, [put(s, [x, y], 'x', [{ op: 'unsay', over: [`${y}/0`] }]), put(s, [x, y], 'y', [{ op: 'unsay', over: [`${x}/0`] }])]);
    expect([told(hole), kinds(hole)]).toEqual(['', 'hollow']);
    const ways = waysToSettle(hole, at(hole.open, 0)).filter((w) => w.how === 'choose');
    expect(ways.map((w) => w.label).sort()).toEqual(['Say again: "Bror"', 'Say again: "Cael"']);
    expect(kinds(view(s, [put(s, hole.heads, 'x', settle(hole, at(hole.open, 0), 'choose', { side: 0 }))]))).toBe('');
    const choose = (who: string, o: string): Hex => put(s, [x, y], who, settle(v, p, 'choose', { side: side(o) }));
    const both = view(s, [choose('x', 'Bror'), choose('y', 'Cael')]);
    expect([told(both), kinds(both)]).toEqual(['realm.ruler=Bror realm.ruler=Cael', 'clash']);
    const one = view(s, [choose('x', 'Bror'), choose('y', 'Bror')]);
    expect([told(one), kinds(one)]).toEqual(['realm.ruler=Bror', '']);
    // Held, it is held for those two; a third claimant is a new matter.
    const held = put(s, [x, y], 'x', settle(v, p, 'stand', {}));
    expect(kinds(view(s, [held]))).toBe('clash*');
    const third = view(s, [held, put(s, [g], 'q', [S('realm', 'ruler', 'Dag')])]);
    expect([third.open.length, third.open.flatMap((q) => q.facts.map((k) => third.fact(k)?.o)).includes('Dag')]).toEqual([1, true]);
  });
  it('two witnesses, and each side strikes one: the preview says so', () => {
    const s = new Store(), a = voice('ann'), b = voice('bo'), u = found(s, a, { name: 'Vale', salt: '1', keepers: [b.pub] }), c1 = say(s, a, u.id, [S('tower', 'tag', 'lit')]), c2 = say(s, b, u.id, [S('tower', 'tag', 'lit')]);
    expect(viewOf(s, u.id).facts.map((f) => f.who.length)).toEqual([2]);
    const f = fork(s, b, u.id, { name: 'Vale again', salt: '1' });
    say(s, b, f.id, [{ op: 'unsay', over: [`${c1.id}/0`] }]); say(s, a, u.id, [{ op: 'unsay', over: [`${c2.id}/0`] }]);
    const was = [viewOf(s, u.id), viewOf(s, f.id)].map(told), p = preview(s, u.id, f.id);
    expect(was).toEqual(['tower.tag=lit', 'tower.tag=lit']);
    expect(p.lost.map((x) => [x.fact.s, x.by !== null])).toEqual([['tower', true]]);
  });
  it('one thing under two names, and each side strikes one: another answer stands, and the preview says what went', () => {
    const s = new Store(), a = voice('ann'), b = voice('bo'), u = found(s, a, { name: 'Vale', salt: '2', keepers: [b.pub] }), c = say(s, a, u.id, [S('a', 'kind', 'realm'), S('b', 'kind', 'realm')]), f = fork(s, b, u.id, { name: 'Vale again', salt: '2' });
    say(s, a, u.id, [{ op: 'unsay', over: [`${c.id}/1`] }]);
    say(s, b, f.id, [{ op: 'same', a: 'a', b: 'b' }, S('a', 'kind', 'isle', { over: [`${c.id}/0`] })]);
    const p = preview(s, u.id, f.id), both = view(s, p.heads);
    expect([told(viewOf(s, u.id)), told(viewOf(s, f.id)), told(both)]).toEqual(['a.kind=realm', 'a.kind=isle a.kind=realm', 'a.kind=isle']);
    // The question has an answer, so nothing in the world shows it. Whoever brings the two together is told, and by whose saying.
    expect(p.lost.map((x) => [x.fact.s, x.fact.o, x.by !== null])).toEqual([['a', 'realm', true]]);
  });
  it('going back to what was said before is itself a saying', () => {
    const s = blank(), g = put(s, [G], 'z', [{ op: 'law', law: ruler }, S('realm', 'ruler', 'Ansa')]), x1 = put(s, [g], 'x', [S('realm', 'ruler', 'Bror', { over: [`${g}/1`] })]), x2 = put(s, [x1], 'x', [S('realm', 'ruler', 'Ansa', { over: [`${x1}/0`] })]), y = put(s, [g], 'y', [S('realm', 'ruler', 'Bror', { over: [`${g}/1`] })]);
    expect([told(view(s, [x2, y])), kinds(view(s, [x2, y]))]).toEqual(['realm.ruler=Ansa realm.ruler=Bror', 'clash']);
  });
  it('two reigns that do not meet are no quarrel, and two bodies in one place at one time are', () => {
    const s = blank(), g = put(s, [G], 'z', [{ op: 'law', law: ruler }, { op: 'law', law: { k: 'solid', p: 'fills' } }, S('realm', 'ruler', 'Ansa', { t: [1, 200] })]), box = (...b: number[]): Val => ({ box: b });
    const x = put(s, [g], 'x', [S('realm', 'ruler', 'Bror', { t: [200, 240] }), S('mill', 'fills', box(0, 0, 0, 4, 4, 4), { t: [0, 100] })]), y = put(s, [g], 'y', [S('realm', 'ruler', 'Cael', { t: [230, 260] }), S('keep', 'fills', box(3, 0, 3, 9, 9, 9), { t: [150, 300] })]);
    expect([kinds(view(s, [x])), kinds(view(s, [y])), kinds(view(s, [x, y]))]).toEqual(['', '', 'clash']);
    expect(kinds(view(s, [put(s, [x, y], 'y', [S('inn', 'fills', box(2, 0, 2, 5, 5, 5), { t: [90, 160] })])]))).toBe('clash,space,space');
    // Touching is not overlapping.
    expect(kinds(view(s, [put(s, [x], 'y', [S('inn', 'fills', box(4, 0, 0, 5, 5, 5))])]))).toBe('');
  });
  it('two worlds with nothing in common do not disagree until somebody says that two of their things are one', () => {
    const s = blank(), one: Op = { op: 'law', law: { k: 'one', p: 'burns-as' } }, a = put(s, [G], 'ash', [one, S('ember-road', 'burns-as', 'speech')]), b = put(s, [G], 'thorn', [one, S('briar-way', 'burns-as', 'silence')]);
    expect(kinds(view(s, [a, b]))).toBe('');
    const v = view(s, [put(s, [a, b], 'guide', [{ op: 'same', a: 'ember-road', b: 'briar-way' }])]);
    expect(kinds(v)).toBe('clash');
    expect(v.of('ember-road').map((f) => f.k)).toEqual(v.of('briar-way').map((f) => f.k));
  });
});

// ── a novelist's notes ──────────────────────────────────────────────────────────────────

/** One line for each entry; each part is a predicate and a value (> points at an entry), then years or a scope. Three things in it cannot all be so, and a novelist would want to know. */
const NOTES = `@world | inversion "The dead keep their property." | now 613 | question "What may the living use?"
ennery | kind "place" | name "Ennery" | says "A drained country, a hundred miles of it."
karrow | kind "place" | name "Karrow" | says "The living city, rented from the dead one under it." | within >ennery
undercroft | kind "place" | name "The Undercroft" | says "Where the landlords are." | within >karrow
stell | kind "place" | name "Stell" | says "Salt town on the north shore." | within >ennery
vigil | kind "place" | name "Vigil Abbey" | says "Where the rolls are kept." | within >ennery
ouse | kind "place" | name "The Orrow" | says "The river all three stand on." | within >ennery
march | kind "place" | name "The Quit March" | says "The only land nobody has died owning." | within >ennery
aldous1 | kind "person" | name "Aldous I" | born 431 | died 489 | holds >seat {"t": [455, 489]}
ysolt | kind "person" | name "Ysolt" | born 460 | died 513 | child-of >aldous1 | child-of >berengar | holds >seat {"t": [489, 513]} | died 511 {"in": "rollbook"} | says "Killed by her daughter at table." {"in": "rollbook"} | says "Died of the river fever." | name "Isolde Unquit" {"in": "quitters"}
berengar | kind "person" | name "Berengar of Stell" | born 435 | died 480
hald | kind "person" | name "Hald" | born 488 | died 541 | child-of >ysolt | child-of >corin | holds >seat {"t": [513, 541]}
corin | kind "person" | name "Corin the Clerk" | born 462 | died 530
maud | kind "person" | name "Maud" | born 491 | died 560 | child-of >ysolt | child-of >corin | holds >seat {"t": [513, 522]}
ivo | kind "person" | name "Ivo" | born 485 | died 600 | child-of >hald
aldous2 | kind "person" | name "Aldous II" | born 570 | child-of >ivo | holds >seat {"t": [600, null]}
oda | kind "person" | name "Sister Oda" | says "Keeper of the rolls, and the one who wrote most of what is believed." | born 560 | lives >vigil | speaks >low | speaks >high | wants "to be buried owning nothing"
tam | kind "person" | name "Tam Reed" | says "A tenant whose landlord cannot be found." | born 580 | lives >karrow
house | kind "faction" | name "House of Karrow"
rollkeepers | kind "faction" | name "The Rollkeepers"
quitters | kind "faction" | name "The Quitters" | believes "That a thing used for forty years is yours."
seat | kind "thing" | name "The Seat" | ruler >aldous1 {"t": [455, 489]} | ruler >ysolt {"t": [489, 513]} | ruler >hald {"t": [513, 541]} | ruler >maud {"t": [513, 522]} | ruler >aldous2 {"t": [600, null]}
mortmain | kind "god" | name "The Dead Hand" | says "What signs when nobody living can."
audit | kind "rite" | name "The Audit" | says "Rents are read aloud to the graves."
karrowmen | kind "people" | name "Karrowfolk" | speaks >low | speaks >high | custom "They ask before sitting."
stellers | kind "people" | name "Stellers" | speaks >stellish
high | kind "tongue" | name "High Ennish"
low | kind "tongue" | name "Low Ennish" | parent >high
stellish | kind "tongue" | name "Stellish" | parent >high
w-karr | kind "word" | name "karr" | of-tongue >high | sense "grave"
w-harth | kind "word" | name "harth" | of-tongue >high | sense "salt"
drowning | kind "event" | name "The Drowning" | when 380 | led-to >draining
draining | kind "event" | name "The Draining" | when 402
twoseats | kind "event" | name "The Two Seats" | when 513 | ended 522 | who >hald | who >maud
death-ysolt | kind "event" | name "The death of Ysolt" | when 513 | who >ysolt | who >maud | led-to >twoseats
burning | kind "event" | name "The burning of the rolls" | when 541 | led-to >death-ysolt | who >corin
audit613 | kind "event" | name "The Audit of 613" | when 613
rollbook | kind "text" | name "The Roll of Vigil" | says "Oda's chronicle."
salt | kind "good" | name "Salt" | worth "a penny the peck" {"in": "stell"} | worth "eleven pence the peck" {"in": "karrow"}
years | kind "good" | name "Quiet years" | says "A dead landlord's promise not to collect." | worth "whatever you have"
sealwax | kind "good" | name "Seal wax"`;
const notes = (): Say[] => NOTES.split('\n').flatMap((line) => {
  const [s = '', ...parts] = line.split(' | ');
  return parts.map((x) => { const m = /^(\S+) (>\S+|"[^"]*"|\S+)(?: (.*))?$/.exec(x), o = m?.[2] ?? ''; return S(s, m?.[1] ?? '', o.startsWith('>') ? ref(o.slice(1)) : JSON.parse(o) as Val, m?.[3] === undefined ? {} : JSON.parse(m[3]) as Partial<Say>); });
});

describe('paradoxes', () => {
  it('a novelist gets the three that are there and no others', () => {
    const s = blank(), v = view(s, [put(s, [G], 'writer', notes())]);
    expect(v.facts.length).toBe(175);
    expect(v.paradoxes.map((p) => `${p.kind} ${p.about ?? ''}`).sort()).toEqual(['clash seat', 'time burning', 'time ivo']);
    expect(v.open.length).toBe(3);
    const says = v.open.map((p) => p.says).join('\n');
    // A chronicle that differs from the common account, a price that differs by town and a name used by one party are how such a world is told.
    for (const x of ['Hald', 'Maud', 'Ivo', 'The burning of the rolls', 'the death of Ysolt']) expect(says).toContain(x);
    expect(says).not.toMatch(/undefined|\[object|NaN|[0-9a-f]{16}/);
  });
  it('is said so that somebody can read it', () => {
    const s = blank(), g = put(s, [G], 'a', [S('north-bridge', 'kind', 'site'), S('north-bridge', 'name', 'The north bridge'), S('north-bridge', 'stuff', 'timber'), S('pell', 'name', 'Pell'), S('pell', 'born', 40), S('pell', 'died', 12), S('q', 'within', ref('nowhere'))]);
    const v = view(s, [g, put(s, [G], 'b', [S('north-bridge', 'stuff', 'stone')])]), says = Object.fromEntries(v.paradoxes.map((p) => [p.kind, p.says]));
    expect(says['clash']).toBe('The north bridge is said to be both timber and stone.');
    expect(says['time']).toMatch(/Pell.*40.*12|Pell.*12.*40/);
    expect(says['dangling']).toContain('nobody has said');
    expect(v.paradoxes.find((p) => p.kind === 'dangling')?.soft).toBe(true);
  });
  it('a thousand rivals for one question are one paradox, and it takes no time', () => {
    const s = blank(), h = put(s, [G], 'm', Array.from({ length: 1000 }, (_, i) => S('b', 'name', `n${i}`))), read = (): readonly [View, ReturnType<typeof readings>] => { const v = view(s, [h]); return [v, readings(v, canon(s, v))]; };
    expect(cost(read), 'yards').toBeLessThan(12);
    const [v, r] = read(), p = at(v.open, 0), c = canon(s, v);
    expect([v.open.length, p.facts.length]).toEqual([1, 1000]);
    expect(p.says.length).toBeLessThan(200);
    // Those past the twelfth are not offered. Every reading holds one of them.
    expect([r.count, r.best.out.length]).toEqual([LIMITS.rivals, 999]);
    expect(worldOf(v, c).all('b', 'name').length).toBe(1);
  });
  it('the same dispute has the same id in every universe, and one more witness does not change it', () => {
    const s = blank(), a = put(s, [G], 'a', [S('x', 'stuff', 'oak')]), b = put(s, [G], 'b', [S('x', 'stuff', 'ash')]), p = at(view(s, [a, b]).open, 0);
    const t = blank(), q = at(view(t, [put(t, [G], 'c', [S('y', 'name', 'Y'), S('x', 'stuff', 'ash'), S('x', 'stuff', 'oak')])]).open, 0);
    expect(q.id).toBe(p.id);
    expect(view(s, [a, b, put(s, [a, b], 'c', [S('x', 'stuff', 'oak')])]).open.map((x) => x.id)).toEqual([p.id]);
  });
  it('what is found quickly is what is there: every pair and three looked at one by one, year by year, says the same', () => {
    const seen = new Map<string, number>(), years = Array.from({ length: 18 }, (_, i) => i - 2), laws: Law[] = [{ k: 'solid', p: 'fills' }, { k: 'never', a: ['tag', 'x'], b: ['mark', 'y'] }, { k: 'never', a: ['tag', 'y'], b: ['tag', 'y'] }];
    for (let seed = 1; seed <= 450; seed++) {
      const r = rng(seed), n = (k: number): number => Math.floor(r() * k), pick = <T>(xs: readonly T[]): T => at(xs, n(xs.length)), s = blank();
      const some = (): Say => {
        const p = seed % 3 === 0 && r() < .7 ? pick(['child-of', 'within']) : pick(['born', 'died', 'child-of', 'child-of', 'stuff', 'tag', 'mark', 'within', 'fills', 'led-to', 'when']), x = n(8), y = x + 1 + n(5), t = pick([null, null, [x, y], [x, y], [null, y], [x, null]] as const);
        const o: Val = p === 'born' || p === 'died' || p === 'when' ? n(6) : p === 'child-of' || p === 'within' || p === 'led-to' ? { ref: pick(['a', 'b', 'c']), ...(r() < .2 ? { as: 'by law' } : {}) } : p === 'fills' ? { box: [n(4), 0, 0, 4 + n(4), 3, 3] } : pick(['x', 'y']);
        return S(pick(['a', 'b', 'c']), p, o, { ...(t ? { t } : {}), ...(r() < .25 ? { in: pick(['n', 'm']) } : {}), ...(r() < .15 ? { m: pick(['Counterfactual', 'Hypothetical']) } : {}) });
      };
      // One world in three is mostly links, so that they tangle.
      const v = view(s, [put(s, [G], 'a', [...laws.map((law): Op => ({ op: 'law', law })), ...Array.from({ length: 18 }, some)])]), i = inside(v), F = v.facts, so = F.filter((f) => f.m === 'Asserted'), one = new Set(v.laws.flatMap((l) => (l.k === 'one' ? [l.p] : [])));
      const holds = (f: Fact, y: number): boolean => (f.t?.[0] ?? -99) <= y && y < (f.t?.[1] ?? 99), together = (...fs: readonly Fact[]): boolean => fs.every((f) => f.in === fs[0]?.in) && years.some((y) => fs.every((f) => holds(f, y)));
      const to = (f: Fact): string => (f.o as { readonly ref: string }).ref, value = (f: Fact): string => (typeof f.o === 'object' && f.o !== null && 'ref' in f.o ? to(f) : canonical(f.o)), box = (f: Fact): readonly number[] => (f.o as { readonly box: readonly number[] }).box, slow = new Set<string>(), odd = (...fs: readonly Fact[]): void => { slow.add(uniq(fs.map((f) => f.k)).join(' ')); };
      for (const a of F) for (const b of F) if (a !== b && together(a, b)) {
        const both = a.m === 'Asserted' && b.m === 'Asserted', alike = a.s === b.s && a.p === b.p;
        if (both && alike && one.has(a.p) && value(a) !== value(b)) odd(a, b);
        if (alike && value(a) === value(b) && a.m === 'Asserted' && b.m === 'Counterfactual') odd(a, b);
        if (both && a.s === b.s && ((a.p === 'born' && b.p === 'died' && (a.o as number) > (b.o as number)) || (a.p === 'tag' && a.o === 'x' && b.p === 'mark' && b.o === 'y'))) odd(a, b);
        if (both && a.s !== b.s && a.p === 'fills' && b.p === 'fills' && at(box(a), 0) < at(box(b), 3) && at(box(b), 0) < at(box(a), 3)) odd(a, b);
        if (both && a.p === 'born' && b.p === 'born' && a.s !== b.s && (a.o as number) > (b.o as number)) for (const e of so) if (e.p === 'child-of' && e.s === b.s && to(e) === a.s && together(a, b, e)) odd(a, b, e);
        if (both && a.p === 'when' && b.p === 'when' && a.s !== b.s && (a.o as number) > (b.o as number)) for (const e of so) if (e.p === 'led-to' && e.s === a.s && to(e) === b.s && together(a, b, e)) odd(a, b, e);
      }
      for (const a of so) if (a.p === 'tag' && a.o === 'y') odd(a);
      // Round in a circle: at some year, somebody can walk on from where a link leads and come back to where it began.
      const round = (so: readonly Fact[]): readonly string[] => uniq(so.filter((e) => ['within', 'child-of', 'led-to'].includes(e.p) && years.some((y) => {
        const next = so.filter((f) => f.p === e.p && f.in === e.in && holds(f, y)), been = new Set([to(e)]);
        for (let more = holds(e, y); more;) { more = false; for (const f of next) if (been.has(f.s) && !been.has(to(f))) { been.add(to(f)); more = true; } }
        return holds(e, y) && been.has(e.s);
      })).map((f) => f.k));
      const hard = v.paradoxes.filter((p) => !p.soft), sets = (p: Paradox): string[] => i.apart(p, new Set(p.facts)).map((ks) => uniq(ks).join(' ')), quick = hard.filter((p) => p.kind !== 'cycle');
      for (const p of hard) { seen.set(p.kind, (seen.get(p.kind) ?? 0) + 1); expect([seed, p.kind, uniq(sets(p).flatMap((x) => x.split(' ')))]).toEqual([seed, p.kind, p.facts]); }
      expect([seed, uniq(quick.flatMap(sets))]).toEqual([seed, uniq(slow)]);
      expect([seed, uniq(hard.filter((p) => p.kind === 'cycle').flatMap((p) => p.facts))]).toEqual([seed, round(so)]);
      // No way of holding it holds one of these whole, nor any circle, a longer one than those that are named included. The best leaves nothing out that could be put back.
      const all = readings(v, canon(s, v)), apart = [...slow].map((x) => x.split(' ')), wrong = (out: ReadonlySet<string>): number => apart.filter((x) => !x.some((k) => out.has(k))).length + round(so.filter((f) => !out.has(f.k))).length;
      for (const x of [all.best, ...all.others.slice(0, 6)]) expect([seed, x.name, wrong(new Set(x.out))]).toEqual([seed, x.name, 0]);
      expect([seed, all.best.out.filter((k) => wrong(new Set(all.best.out.filter((x) => x !== k))) === 0)]).toEqual([seed, []]);
    }
    for (const k of ['clash', 'denial', 'time', 'cycle', 'rule', 'space']) expect(seen.get(k) ?? 0, k).toBeGreaterThan(20);
  });
  it('a scoped claim is an exception and not a quarrel', () => {
    const s = blank(), g = put(s, [G], 'a', [S('salt-tax', 'name', 'The salt tax'), S('salt-tax', 'name', 'The theft', { in: 'stell' })]);
    expect(kinds(view(s, [g]))).not.toContain('clash');
    expect(kinds(view(s, [put(s, [g], 'b', [S('salt-tax', 'name', 'The old robbery', { in: 'stell' })])]))).toContain('clash');
  });
});

// ── what strangers send ─────────────────────────────────────────────────────────────────

const ann = voice('ann'), bo = voice('bo'), cy = voice('cy'), mal = voice('mal');
const real = (parents: readonly Hex[], ops: readonly Op[], keys: Keys = ann): Commit => makeCommit({ parents, ops }, keys);
/** The same fields under an honest id and signature: only the shape is wrong. */
const forged = (change: (c: Record<string, unknown>) => void, keys: Keys = mal): unknown => {
  const { id: _, sig: __, ...body } = real([G], [S('a', 'name', 'A')], keys) as unknown as Record<string, unknown>, copy = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
  change(copy);
  let id: string; try { id = sha256(canonical(copy)); } catch { id = '0'.repeat(64); }
  return { ...copy, id, sig: signed(id, keys) };
};
/** A signature of any id, got by asking the module to sign something with that key. */
const signed = (id: string, keys: Keys): string => schnorr(id, keys.priv);

describe('what comes in', () => {
  const whyNot = (x: unknown): string => { const r = checkCommit(x); return r.ok ? '' : r.why; };
  it('an honest commit is taken, and everything else is turned away with a reason and a way on', () => {
    const c = real([G], [S('a', 'name', 'A')]);
    expect(checkCommit(c)).toEqual({ ok: true });
    expect(checkCommit(JSON.parse(JSON.stringify(c)))).toEqual({ ok: true });
    expect(checkCommit(forged(() => {}))).toEqual({ ok: true });
    const list = (n: number): string => `${'['.repeat(n)}${']'.repeat(n)}`, op = (o: unknown) => forged((b) => { b['ops'] = [o]; }), say1 = (more: Record<string, unknown>) => op({ op: 'say', s: 'a', p: 'name', o: 'A', ...more });
    const wrong: readonly (readonly [string, unknown])[] = [
      ['somebody else named as author', { ...c, author: mal.pub }],
      ['another id', { ...c, id: sha256('x') }],
      ['words changed after signing', { ...c, ops: [S('a', 'name', 'B')] }],
      ['another key\'s signature', { ...c, sig: signed(c.id, mal) }],
      ['no signature', { ...c, sig: '0'.repeat(128) }],
      ['an id in capitals', { ...c, id: c.id.toUpperCase() }],
      ['a signature in capitals', { ...c, sig: c.sig.toUpperCase() }],
      ['an author in capitals', forged((b) => { b['author'] = mal.pub.toUpperCase(); })],
      ['parents in capitals', forged((b) => { b['parents'] = [G.toUpperCase()]; })],
      ['one parent twice', forged((b) => { b['parents'] = [G, G]; })],
      ['parents out of order', forged((b) => { b['parents'] = ['b'.repeat(64), 'a'.repeat(64)]; })],
      ['too many parents', forged((b) => { b['parents'] = Array.from({ length: 17 }, (_, i) => sha256(String(i))).sort(); })],
      ['too many ops', forged((b) => { b['ops'] = Array.from({ length: 2001 }, () => S('a', 'tag', 1)); })],
      ['a commit too large', forged((b) => { b['ops'] = Array.from({ length: 40 }, () => S('a', 'tag', 'x'.repeat(7900))); })],
      ['too long a text', say1({ o: 'x'.repeat(8001) })],
      ['__proto__ as an entry', say1({ s: '__proto__' })],
      ['__proto__ as a predicate', say1({ p: '__proto__' })],
      ['__proto__ as a field', op({ op: 'say', s: 'a', p: 'look', o: JSON.parse('{"__proto__":{"x":1}}') as unknown })],
      ['a value nested deep', op({ op: 'say', s: 'a', p: 'look', o: JSON.parse(list(9)) as unknown })],
      ['a value nested very deep', { ...c, ops: [{ op: 'say', s: 'a', p: 'look', o: JSON.parse(list(100_000)) as unknown }] }],
      ['a field nobody knows', say1({ admin: true })],
      ['an op nobody knows', op({ op: 'drop-table' })],
      ['a law nobody knows', op({ op: 'law', law: { k: 'constructor', p: 'x' } })],
      ['a claim with no value', op({ op: 'say', s: 'a', p: 'name' })],
      ['years that run backwards', say1({ t: [5, 5] })],
      ['a dot that is not one', say1({ over: [`${G}/01`] })],
      ['a word of the grammar given another name', op({ op: 'same', a: 'firm', b: 'aaa' })],
      ['the world given another name', op({ op: 'same', a: WORLD, b: 'aaa' })],
      ['another version', forged((b) => { b['v'] = 2; })],
      ['nothing', null], ['a word', 'x'], ['a list', []], ['a number that is not one', { ...c, ops: [S('a', 'born', Number.NaN)] }],
    ];
    for (const [what, x] of wrong) { const r = checkCommit(x); expect([what, r.ok]).toEqual([what, false]); if (!r.ok) expect([what, r.why.length > 10, r.next.length > 5]).toEqual([what, true, true]); }
    const s = new Store(), r = s.ingest({ commits: [grammarCommit(), ...wrong.map((x) => x[1] as Commit)] });
    expect([s.commits.size, r.refused.length, s.parked().length]).toEqual([1, wrong.length, 0]);
    expect(whyNot({ ...c, author: mal.pub })).toMatch(/id|sign/i);
  });
  it('names that JavaScript uses for itself are only names', () => {
    const s = new Store(), u = found(s, ann, { name: 'constructor', salt: 'x' }), odd = ['constructor', 'valueof', 'tostring', 'hasownproperty'];
    say(s, ann, u.id, odd.flatMap((x) => [S(x, 'kind', 'person'), S(x, 'constructor', x), S('a', x, ref(x)), S(x, 'look', { constructor: 1, toString: 'x' })]));
    const v = viewOf(s, u.id), w = worldOf(v, canon(s, v));
    expect(w.kind('person')).toEqual([...odd].sort());
    expect([w.get('constructor', 'constructor'), w.get('constructor', 'valueof'), w.get('valueof', 'name'), w.all('nobody', 'constructor'), w.text('nobody', 'tostring')]).toEqual(['constructor', undefined, undefined, [], '']);
    expect(v.facts.length).toBe(16);
  });
  it('charters and heads are held to the same', () => {
    const charter = makeCharter({ name: 'A', keepers: [ann.pub], quorum: 1, how: 'root', salt: '' }, ann), head = makeHead({ u: charter.id, heads: [G], seq: 0 }, ann);
    expect([checkCharter(charter).ok, checkHead(head).ok]).toEqual([true, true]);
    for (const x of [{ ...charter, quorum: 2 }, { ...charter, name: 'B' }, { ...charter, keepers: [mal.pub] }, null]) expect(checkCharter(x).ok).toBe(false);
    for (const x of [{ ...head, by: mal.pub }, { ...head, heads: [] }, { ...head, u: sha256('other') }, undefined]) expect(checkHead(x).ok).toBe(false);
    expect(() => makeCharter({ name: 'A', keepers: [bo.pub], quorum: 1, how: 'root', salt: '' }, ann)).toThrow(Refusal);
    expect(() => makeCharter({ name: 'A', keepers: [ann.pub], quorum: 2, how: 'root', salt: '' }, ann)).toThrow(Refusal);
  });
  it('a key says the same thing everywhere, and its signature does not', () => {
    const a = real([G], [S('a', 'name', 'A')]), b = real([G], [S('a', 'name', 'A')]);
    expect(a.id).toBe(b.id);
    expect(a.sig).not.toBe(b.sig);
    const s = new Store(), first = s.ingest({ commits: [grammarCommit(), a] }), second = s.ingest({ commits: [b] });
    expect([first.added.commits, second.added.commits, second.known, second.refused.length]).toEqual([2, 0, 1, 0]);
    // did:key for secp256k1, worked out apart from this module: multicodec e7 01, then 02 and x, in base58btc.
    expect(didKey('79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798')).toBe('did:key:zQ3shVc2UkAfJCdc1TR8E66J85h48P43r93q8jGPkPpjF9Ef9');
    const k = newKeys('me'), back = readKeys(writeKeys(k));
    expect([back.pub, back.priv, back.did]).toEqual([k.pub, k.priv, k.did]);
    expect(newKeys('me').pub).not.toBe(k.pub);
    expect(() => readKeys('{"priv":"zz"}')).toThrow(Refusal);
    // However it is quoted, and however much is pasted round it.
    expect(readKeys(`Here it is:\r\n${writeKeys(k).split('\n').map((l) => `> ${l}`).join('\r\n')}`).priv).toBe(k.priv);
    expect(cost(() => { expect(() => readKeys('\n'.repeat(100_000))).toThrow(Refusal); }), 'yards').toBeLessThan(12);
    expect(voice('ann').pub).toBe(ann.pub);
  });
  it('writes one text for one thing', () => {
    expect(canonical({ b: 1, a: [true, null, 'é\n'], c: undefined })).toBe('{"a":[true,null,"é\\n"],"b":1}');
    expect(canonical({ a: -0 })).toBe('{"a":0}');
    expect(() => canonical({ a: Infinity })).toThrow();
    expect(grammarCommit().id).toBe(grammarCommit().id);
    expect(checkCommit(grammarCommit()).ok).toBe(true);
    expect(refsIn(['see [[the-mill|the mill]]', { ref: 'x' }, { a: { ref: 'y' } }])).toEqual(['the-mill', 'x', 'y']);
    expect(factKey({ s: 'a', p: 'q', o: 1, t: [null, null] })).toBe(factKey({ s: 'a', p: 'q', o: 1 }));
  });
});

describe('a store', () => {
  /** A universe of one keeper, a chain of n sayings with a side branch here and there. */
  const chain = (n: number): { readonly s: Store; readonly u: UniverseId } => { const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'chain' }).id; for (let i = 0; i < n; i++) say(s, ann, u, [S(`e${i}`, 'name', `E${i}`)]); return { s, u }; };
  it('knows which heads each keeper stands by, once for as long as nothing comes in', () => {
    /** Said plainly: a head is left out when all it names lies in the past of what another names. */
    const plain = (s: Store, u: UniverseId, all: readonly Head[]): unknown => (s.charters.get(u)?.keepers ?? []).map((who) => {
      const past = (h: Head): ReadonlySet<Hex> => new Set([...h.heads, ...s.closure(h.heads.filter((x) => s.commits.has(x)))]), theirs = all.filter((h) => h.by === who).sort((a, b) => a.id < b.id ? -1 : 1), under = (a: Head, b: Head): boolean => { const p = past(b); return a.heads.every((x) => p.has(x)); };
      return theirs.filter((h) => !theirs.some((k) => k !== h && under(h, k) && !under(k, h))).map((h) => h.id);
    });
    let several = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = rng(seed), s = new Store(), u = found(s, ann, { name: 'Vale', salt: `h${seed}`, keepers: [ann.pub, bo.pub] }).id, ids: Hex[] = [grammarCommit().id], heads: Head[] = [...s.bundle([u]).heads], pick = (): Hex => ids[Math.floor(r() * ids.length)] as Hex;
      for (let i = 0; i < 12; i++) { const c = makeCommit({ parents: s.frontier([pick(), pick()]), ops: [], note: `${i}` }, ann); if (r() < 0.85) s.ingest({ commits: [c] }); if (s.commits.has(c.id)) ids.push(c.id); }
      for (let i = 0; i < 10; i++) { const hs = s.frontier([pick(), pick()].slice(0, r() < 0.5 ? 1 : 2)).sort(); if (heads.some((h) => h.heads.join() === hs.join())) continue; const h = makeHead({ u, heads: hs, seq: i }, r() < 0.5 ? ann : bo); s.ingest({ heads: [h] }); heads.push(h); const by1 = s.headsBy(u); expect(s.headsBy(u)).toBe(by1); expect((s.charters.get(u)?.keepers ?? []).map((k) => (by1.get(k) ?? []).map((x) => x.id)), `${seed}`).toEqual(plain(s, u, heads)); several += [...by1.values()].filter((l) => l.length > 1).length; }
    }
    expect(several).toBeGreaterThan(20);
  });
  it('does not look through the heads of a universe again because something was said in another', () => {
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'a' }).id, w = found(s, bo, { name: 'Fell', salt: 'b' }).id, was = s.headsBy(u), other = s.headsBy(w);
    say(s, bo, w, [S('x', 'name', 'X')]); expect(s.headsBy(u)).toBe(was); expect(s.headsBy(w)).not.toBe(other); say(s, ann, u, [S('x', 'name', 'X')]); expect(s.headsBy(u)).not.toBe(was);
  });
  it('reads the same whatever order things come in, one at a time or all at once', () => {
    const { s, u } = chain(8), f = fork(s, bo, u, { name: 'Vale, wet', salt: 'f' }).id;
    say(s, bo, f, [S('e1', 'name', 'Other', { over: [`${at(s.heads(f), 0)}/0`] })]); say(s, ann, u, [S('e1', 'stuff', 'oak')]); converge(s, bo, f, u);
    const b = s.bundle([u, f]), want = [viewOf(s, u).hash, viewOf(s, f).hash], all = [...b.charters.map((x) => ({ charters: [x] })), ...b.commits.map((x) => ({ commits: [x] })), ...b.heads.map((x) => ({ heads: [x] }))];
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed), t = new Store();
      for (const one of all.map((x) => ({ x, k: r() })).sort((p, q) => p.k - q.k)) expect(t.ingest(one.x).refused).toEqual([]);
      expect([seed, viewOf(t, u).hash, viewOf(t, f).hash, t.parked().length, t.wanted().length]).toEqual([seed, ...want, 0, 0]);
    }
    const t = new Store(), r = t.ingest(JSON.parse(JSON.stringify(b)) as typeof b), again = t.ingest(b);
    expect([r.added.commits, again.added, again.known, viewOf(t, f).hash]).toEqual([b.commits.length, { charters: 0, heads: 0, commits: 0 }, b.commits.length + b.heads.length + b.charters.length, want[1]]);
    expect(canonical(t.bundle([u, f]))).toBe(canonical(b));
    // By parts: handing the same bundle in again goes on from where it stopped.
    const q = new Store(); let rounds = 0, left = 1;
    while (left > 0 && rounds++ < 20) left = q.ingest(b, { max: 3 }).left;
    expect([rounds, viewOf(q, f).hash]).toEqual([Math.ceil(b.commits.length / 3), want[1]]);
  });
  it('what a claim says has its fields in one order, whatever order they were sent in, and a thing that is no bundle is turned away', () => {
    const turned = (v: unknown): unknown => (Array.isArray(v) ? v.map(turned) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v);
    const c = real([G], [S('mill', 'look', { roof: 'flat', door: { to: ref('yard'), at: [1, 2] } })]), read = (x: unknown): string => { const s = new Store(); expect(s.ingest({ commits: [grammarCommit(), x as Commit] }).refused).toEqual([]); return JSON.stringify(at(view(s, [c.id]).of('mill'), 0).o); };
    expect(read(turned(JSON.parse(JSON.stringify(c))))).toBe(read(JSON.parse(JSON.stringify(c))));
    for (const x of [null, undefined, 7, 'commits', [c]]) expect(new Store().ingest(x as never).refused.length).toBe(1);
  });
  it('a branch read before the moment it left has arrived is read again when it has', () => {
    // Its keeper names a moment that never became part of the branch, so nothing else tells whoever has read it that something is missing.
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'l' }), a = say(s, ann, u.id, [{ op: 'law', law: { k: 'one', p: 'tag' } }]), b = say(s, ann, u.id, [S('y', 'name', 'Y')]);
    const f = makeCharter({ name: 'F', keepers: [mal.pub], quorum: 1, how: 'fork', from: [{ u: u.id, heads: [b.id] }], salt: 'f' }, mal), h = makeHead({ u: f.id, heads: [a.id], seq: 0 }, mal), one = new Store(), two = new Store();
    one.ingest({ charters: [u, f], commits: [grammarCommit(), a], heads: [h] });
    expect(viewOf(one, f.id).asks.length).toBe(1);
    one.ingest({ commits: [b] }); two.ingest({ charters: [u, f], commits: [grammarCommit(), a, b], heads: [h] });
    expect([viewOf(one, f.id).hash, viewOf(one, f.id).asks]).toEqual([viewOf(two, f.id).hash, []]);
  });
  it('commits wait for what came before them, and say what they are waiting for', () => {
    const { s, u } = chain(5), b = s.bundle([u]), [first, second, ...rest] = b.commits as [Commit, Commit, ...Commit[]], t = new Store();
    expect(t.ingest({ ...b, commits: [first, ...rest] }).parked.length).toBe(rest.length);
    expect([t.wanted().includes(second.id), t.missing(u).length > 0, viewOf(t, u).facts.length]).toEqual([true, true, 0]);
    expect(t.ingest({ commits: [second] }).added.commits).toBe(1 + rest.length);
    expect([t.parked(), t.missing(u), viewOf(t, u).hash]).toEqual([[], [], viewOf(s, u).hash]);
  });
  it('commits that claim to come before each other never join', () => {
    // Nobody can make a true circle: an id is the hash of its parents. All that is left is to claim one, and a claimed id is a wrong id.
    const a = real([sha256('b')], [S('a', 'name', 'A')]), b = real([a.id], [S('b', 'name', 'B')]), s = new Store();
    s.ingest({ commits: [grammarCommit(), a, b, { ...b, id: sha256('b') }, { ...a, parents: [a.id] }] });
    expect([s.commits.size, s.parked().length, s.wanted()]).toEqual([1, 2, [sha256('b')]]);
  });
  it('one keeper on two devices loses nothing, and both devices end in one place', () => {
    const { s, u } = chain(2), one = new Store(), two = new Store();
    for (const x of [one, two]) x.ingest(s.bundle([u]));
    say(one, ann, u, [S('mill', 'stuff', 'oak')]); say(one, ann, u, [S('mill', 'name', 'The mill')]); say(two, ann, u, [S('mill', 'stuff', 'ash')]);
    const a = one.bundle([u]), b = two.bundle([u]);
    one.ingest(b); two.ingest(a);
    expect([one.heads(u).length, one.headsBy(u).get(ann.pub)?.length, one.heads(u).join()]).toEqual([2, 2, two.heads(u).join()]);
    const v = viewOf(one, u);
    expect([v.hash === viewOf(two, u).hash, kinds(v), v.of('mill').length]).toEqual([true, 'clash', 3]);
    say(one, ann, u, settle(v, at(v.open, 0), 'choose', { side: 0 }));
    expect([one.heads(u).length, one.headsBy(u).get(ann.pub)?.length]).toEqual([1, 1]);
  });
  it('a head naming a commit nobody has does not stop the rest', () => {
    const { s, u } = chain(3), was = viewOf(s, u).hash, nowhere = sha256('nowhere');
    expect(s.ingest({ heads: [makeHead({ u, heads: [nowhere], seq: 99 }, ann)] }).refused).toEqual([]);
    expect([viewOf(s, u).hash, s.missing(u), s.wanted().includes(nowhere)]).toEqual([was, [nowhere], true]);
    say(s, ann, u, [S('later', 'name', 'Later')]);
    expect(viewOf(s, u).of('later').length).toBe(1);
  });
  it('nobody but a keeper says where a universe stands', () => {
    const { s, u } = chain(2), evil = real(s.heads(u), [S('e1', 'name', 'Mud')], mal);
    const r = s.ingest({ commits: [evil], heads: [makeHead({ u, heads: [evil.id], seq: 999 }, mal)] });
    expect([r.added.commits, r.refused.length, s.heads(u).includes(evil.id)]).toEqual([1, 1, false]);
    expect(at(r.refused, 0).next).toMatch(/fork/i);
    // Before its charter is known, a head cannot be judged. Once it is, it is.
    const t = new Store(); t.ingest({ heads: [makeHead({ u, heads: [evil.id], seq: 999 }, mal)], commits: [grammarCommit()] }); t.ingest({ ...s.bundle([u]), commits: [...s.commits.values()] });
    expect([t.heads(u).join(), t.heads(u).includes(evil.id)]).toEqual([s.heads(u).join(), false]);
    expect(() => say(s, mal, u, [S('e1', 'name', 'Mud')])).toThrow(Refusal);
  });
  it('one that is held still cannot be moved, even by whoever keeps it', () => {
    const { s, u } = chain(2), was = s.heads(u);
    const later = real(was, [S('x', 'name', 'X')]);
    s.seal(u, was);
    const r = s.ingest({ commits: [later], heads: [makeHead({ u, heads: [later.id], seq: 9 }, ann)] });
    expect([r.refused.length, s.heads(u).join(), keeps(s, ann.pub, u)]).toEqual([1, was.join(), false]);
    expect(() => say(s, ann, u, [S('x', 'name', 'X')])).toThrow(/public|move/i);
    expect(viewOf(s, fork(s, ann, u, { name: 'mine', salt: '1' }).id).hash).toBe(viewOf(s, u).hash);
  });
  it('twenty thousand commits in a line are read without running out of anything', () => {
    const s = blank(); let h = G;
    for (let i = 0; i < 20_000; i++) h = put(s, [h], `a${i % 7}`, [S(`e${i % 2000}`, 'called', `n${i}`)]);
    expect(cost(() => view(s, [h])), 'yards').toBeLessThan(80); const v = view(s, [h]);
    expect([v.facts.length, s.past(h).size, s.before(G, h), s.depth(h), s.frontier([h, G]).length]).toEqual([20_000, 20_001, true, 20_000, 1]);
  });
});

describe('who may do what', () => {
  /** Vale, kept by ann, with a founding claim and a law of its own. */
  const vale = (keepers: readonly Keys[] = [], quorum = 1): { readonly s: Store; readonly u: UniverseId; readonly c: Commit } => {
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'v', keepers: keepers.map((k) => k.pub), quorum }).id;
    return { s, u, c: say(s, ann, u, [S(WORLD, 'firm', 2, { axiom: true }), { op: 'law', law: { k: 'one', p: 'rival' } }, S('bridge', 'name', 'Long Bridge'), S('bridge', 'kind', 'site')]) };
  };
  const firm = (v: View): readonly Val[] => v.of(WORLD, 'firm').map((f) => f.o);

  it('a stranger cannot change how a world is read, however they go about it', () => {
    const { s, u, c } = vale(), f = fork(s, mal, u, { name: 'Vale of Mal', salt: 'm' }).id, laws = viewOf(s, u).laws.length;
    say(s, mal, f, [
      S(WORLD, 'firm', 0, { over: [`${c.id}/0`], ratify: u }), { op: 'law', law: { k: 'one', p: 'tag' }, over: [`${c.id}/1`] }, { op: 'law', law: { k: 'never', a: ['kind', 'site'], b: ['name', 'Long Bridge'] } }, S('bridge', 'name', 'Mal Bridge'), S('mal', 'name', 'King', { axiom: true }),
    ]);
    const mine = viewOf(s, f), d = at(mine.open.filter((p) => p.kind === 'clash' && p.about === 'bridge'), 0);
    say(s, mal, f, settle(mine, d, 'stand', {}));
    const p = preview(s, u, f);
    expect(p.asks.length).toBeGreaterThanOrEqual(5);
    expect(p.newKeys).toEqual([mal.pub]);
    converge(s, ann, u, f);
    const v = viewOf(s, u);
    // The founding claim, the law and the open question are all still there. What was said is there too, as something said.
    expect([firm(v).includes(2), v.laws.length, v.open.some((q) => q.kind === 'clash' && q.about === 'bridge'), v.facts.some((x) => x.s === 'mal' && x.axiom)]).toEqual([true, laws, true, false]);
    for (const x of ['overturn', 'law', 'founding', 'standing']) expect(v.asks.some((a) => a.says.includes(x)), x).toBe(true);
    expect(v.asks.map((a) => a.says).join(' ')).not.toMatch(/undefined|\[object|[0-9a-f]{16}/);
    // In their own branch they may: it is theirs.
    expect(viewOf(s, f).asks.filter((a) => a.says.includes('overturn')).length).toBe(1);
    // And a keeper can take up what was asked.
    const ask = at(v.asks.filter((a) => a.says.startsWith('Asks to overturn')), 0);
    say(s, ann, u, [{ op: 'ratify', u, dots: [ask.dot] }]);
    expect([firm(viewOf(s, u)), viewOf(s, u).asks.length]).toEqual([[0], v.asks.length - 1]);
  });
  it('what waited for a keeper happens where the keeper agreed, so a question they and another empty between them is a hole', () => {
    const o: ViewOptions = { u: 'U', keepers: ['k', 'l'], quorum: 1 }, two: ViewOptions = { ...o, quorum: 2 }, s = blank(), g = put(s, [G], 'k', [{ op: 'law', law: ruler }, S('realm', 'ruler', 'Ansa', { axiom: true })]), old = `${g}/1`;
    const read = (h: readonly Hex[], how = o): readonly string[] => { const v = view(s, h, how); return [told(v), kinds(v)]; };
    // A guest writes over a founding claim, and it waits. A keeper lets it through while the guest takes it back.
    const guest = put(s, [g], 'guest', [S('realm', 'ruler', 'Bror', { over: [old], ratify: 'U' })]), yes = put(s, [guest], 'k', [{ op: 'ratify', u: 'U', dots: [`${guest}/0`] }]), back = put(s, [guest], 'guest', [{ op: 'unsay', over: [`${guest}/0`] }]);
    expect([read([yes]), read([back]), read([yes, back])]).toEqual([['realm.ruler=Bror', ''], ['realm.ruler=Ansa', ''], ['', 'hollow']]);
    // Taken back by somebody who knew that it had been let through, it is no accident.
    expect(read([put(s, [yes], 'guest', [{ op: 'unsay', over: [`${guest}/0`] }])])).toEqual(['', '']);
    // Two keepers who agree that something should go have not made a hole, though neither saw the other agree.
    const ask = put(s, [g], 'guest', [{ op: 'unsay', over: [old], ratify: 'U' }]), k = put(s, [ask], 'k', [{ op: 'ratify', u: 'U', dots: [`${ask}/0`] }]), l = put(s, [ask], 'l', [{ op: 'ratify', u: 'U', dots: [`${ask}/0`] }]);
    expect([[k], [l], [k, l]].map((h) => read(h, two))).toEqual([['realm.ruler=Ansa', ''], ['realm.ruler=Ansa', ''], ['', '']]);
    // One keeper lets a rewriting through while another lets a removal through: one hand took back what another was rewriting. Whoever has seen the rewriting and still agrees to the removal has not.
    const both = put(s, [ask, guest], 'm', []), out = put(s, [both], 'k', [{ op: 'ratify', u: 'U', dots: [`${ask}/0`] }]), on = put(s, [both], 'l', [{ op: 'ratify', u: 'U', dots: [`${guest}/0`] }]);
    expect(read([out, on])).toEqual(['realm.ruler=Bror', 'ghost']);
    expect(read([put(s, [on], 'k', [{ op: 'ratify', u: 'U', dots: [`${ask}/0`] }])])).toEqual(['realm.ruler=Bror', '']);
  });
  it('the laws every world shares cannot be taken away by anybody', () => {
    const s = blank(), n = (grammarCommit().ops.length), all = grammarCommit().ops.map((_, i) => `${G}/${i}`), h = put(s, [G], 'mal', [{ op: 'unsay', over: all }, S('b', 'name', 'A'), S('b', 'name', 'B')]), v = view(s, [h]);
    expect([v.laws.length, kinds(v)]).toEqual([n, 'clash']);
    const t = new Store(), u = found(t, ann, { name: 'V', salt: '' }).id;
    expect(() => say(t, ann, u, [{ op: 'unsay', over: [`${G}/0`] }])).toThrow(Refusal);
  });
  it('a founding claim falls only when enough keepers say so', () => {
    const { s, u, c } = vale([bo, cy], 2), one = say(s, bo, u, [S(WORLD, 'firm', 0, { over: [`${c.id}/0`], ratify: u })]);
    const v = viewOf(s, u);
    // Until they do, it is asked for and nothing else: it stands beside nothing, so nobody's reading can go by it.
    expect([firm(v), v.asks.length, v.open.length]).toEqual([[2], 1, 0]);
    // The same keeper twice is one keeper; a stranger is none.
    say(s, bo, u, [{ op: 'ratify', u, dots: [`${one.id}/0`] }]);
    expect(firm(viewOf(s, u))).toEqual([2]);
    const f = fork(s, mal, u, { name: 'm', salt: 'm' }).id; say(s, mal, f, [{ op: 'ratify', u, dots: [`${one.id}/0`] }]); converge(s, ann, u, f);
    expect(firm(viewOf(s, u))).toEqual([2]);
    say(s, cy, u, [{ op: 'ratify', u, dots: [`${one.id}/0`] }]);
    expect([firm(viewOf(s, u)), viewOf(s, u).asks.length, viewOf(s, u).open.length]).toEqual([[0], 0, 0]);
  });
  it('a rule bends to nobody who only visits: not by another name for a thing, nor for one place, nor by what is said of a law', () => {
    const { s, u } = vale(), law = say(s, ann, u, [S('toll', 'kind', 'law'), S('toll', 'name', 'The toll'), S('toll', 'does', [{ set: ['?it', 'state', 'paid'] }]), S('quay', 'kind', 'place'), S('mud', 'kind', 'site')]), f = fork(s, mal, u, { name: 'm', salt: 'm' }).id, before = viewOf(s, u);
    // Each of these undoes a rule of Vale without naming it.
    const c = say(s, mal, f, [{ op: 'same', a: 'bridge', b: 'mud' }, S('quay', 'firm', 0), S('toll', 'does', [{ set: ['?it', 'state', 'free'] }]), { op: 'unsay', over: [`${law.id}/0`] }, S('toll', 'name', 'The old toll'), S('mud', 'stuff', 'clay')]);
    converge(s, ann, u, f); const v = viewOf(s, u);
    expect([v.of('mud', 'kind').length, v.of('quay', 'firm').length, v.of('toll', 'does').length, v.of('toll', 'kind').map((x) => x.o), v.asks.length]).toEqual([1, 0, 1, ['law'], 4]);
    // How the law is told anybody may say, and whatever else they brought is there.
    expect([v.of('toll', 'name').length, v.of('mud', 'stuff').map((x) => x.o), before.facts.every((x) => v.fact(x.k))]).toEqual([2, ['clay'], true]);
    expect(v.asks.map((a) => a.says).join(' ')).not.toMatch(/undefined|\[object|[0-9a-f]{16}/);
    // In their own branch it is so, and in Vale as soon as Ann allows it.
    expect(viewOf(s, f).of('quay', 'firm').map((x) => x.o)).toEqual([0]);
    say(s, ann, u, [{ op: 'ratify', u, dots: [0, 1, 2, 3].map((n) => `${c.id}/${n}`) }]);
    const w = viewOf(s, u); expect([w.of('quay', 'firm').map((x) => x.o), w.of('toll', 'kind').length, w.asks.length, new Set(w.facts.map((x) => x.s)).has('mud')]).toEqual([[0], 0, 0, false]);
  });
  it('nothing a world was founded on is turned by a guest, by any road and to any value, until a keeper allows it', () => {
    // Every dial of the world, what it was founded on, and other answers: which of two claims comes first by its hash is as good as chance, so one value proves nothing.
    const dials = [...PREDICATES.values()].filter((d) => d.chapter === 'physics' && d.of.includes(WORLD)), values = (type: string): readonly Val[] => (type === 'number' ? [2, 0, 1, 3, 4, 5, 6] : type === 'word' ? ['clear', 'mist', 'rain', 'ash', 'snow'] : [{ rise: 2 }, { rise: 0 }, { rise: 5, seconds: 60 }, { glow: [1, 2, 3] }]);
    expect(dials.length).toBeGreaterThan(8); let tried = 0;
    const law = (p: string, does: Val, kind = 'law', by1 = 'does'): readonly Op[] => [S('still', 'kind', kind), S('still', 'name', 'A still morning'), S('still', by1, does), S('still', 'every', 1)];
    // Of a founding claim f and the keeper's own word for one place g: each road, and what is so once it is allowed.
    type Now = { readonly all: Val | undefined; readonly quay: Val | undefined; readonly hall: Val | undefined; readonly told: Val | undefined; readonly seen: Val | undefined; readonly early: Val | undefined; readonly by: readonly string[] };
    const roads: Readonly<Record<string, readonly [(p: string, was: Val, o: Val, f: Dot, g: Dot) => readonly Op[], (was: Val, o: Val) => Partial<Now>]>> = {
      'said plainly': [(p, _, o) => [S(WORLD, p, o)], (_, o) => ({ all: o, early: o })],
      'said over it': [(p, _, o, f) => [S(WORLD, p, o, { axiom: true, over: [f], ratify: 'U' })], (_, o) => ({ all: o, early: o })],
      'said to have been founded': [(p, _, o) => [S(WORLD, p, o, { axiom: true })], (_, o) => ({ all: o, early: o })],
      'denied': [(p, was) => [S(WORLD, p, was, { m: 'Counterfactual' })], () => ({ all: undefined, early: undefined })],
      'for some years': [(p, _, o) => [S(WORLD, p, o, { t: [100, 900] })], (was, o) => ({ all: o, early: was })],
      'in one telling': [(p, _, o) => [S(WORLD, p, o, { in: 'tam' })], (was, o) => ({ all: was, told: o, seen: o })],
      'for one place': [(p, _, o) => [S('quay', p, o)], (_, o) => ({ quay: o })],
      'for one place in its own telling': [(p, _, o) => [S('quay', p, o, { in: 'quay' })], (_, o) => ({ quay: o })],
      'for one place in some years': [(p, _, o) => [S('quay', p, o, { t: [400, null] })], (_, o) => ({ quay: o })],
      'where a keeper has said otherwise': [(p, was, _, __, g) => [S('hall', p, was, { over: [g] })], (was) => ({ hall: was })],
      'by a law': [(p, _, o) => law(p, [{ set: ['?place', p, o] }]), () => ({ by: ['still'] })],
      'by a law, now and then': [(p, _, o) => law(p, [{ say: 'Hush.' }, { chance: { in1000: 5, then: [], else: [{ also: [WORLD, p, o] }] } }]), () => ({ by: ['still'] })],
      'by what a deed does': [(p) => law(p, [{ drop: ['?place', p] }], 'deed'), () => ({ by: ['still'] })],
      'by what a deed costs': [(p) => law(p, [{ add: ['?place', p, -1] }], 'deed', 'costs'), () => ({ by: ['still'] })],
      'by how a story ends': [(p, _, o) => [...law(p, [{ set: ['?place', p, o] }], 'thread', 'after'), S('still', 'step', ['Wait.'])], () => ({ by: ['still'] })],
      'by how a story is lost': [(p, _, o) => [...law(p, { when: [['?it', 'form', 'lamp']], says: 'Too late.', then: [{ chance: { in1000: 5, then: [{ set: [WORLD, p, o] }] } }] }, 'thread', 'lost'), S('still', 'step', ['Wait.'])], () => ({ by: ['still'] })],
      'by another name for a place': [() => [{ op: 'same', a: 'hall', b: 'quay' }], () => ({ quay: 'as the hall' })],
      'by taking it back': [(_, __, ___, f) => [{ op: 'unsay', over: [f], ratify: 'U' }], () => ({ all: undefined, early: undefined })],
      'by taking back what a keeper says of one place': [(_, __, ___, ____, g) => [{ op: 'unsay', over: [g] }], () => ({ hall: undefined })],
    };
    for (const d of dials) for (const branch of [false, true]) {
      const vs = values(d.type), was = at(vs, 0), own = at(vs, 1);
      for (const [name, [ops, then]] of Object.entries(roads)) for (const o of vs.slice(1)) {
        const s = blank(), g = put(s, [G], 'ann', [S(WORLD, 'now', 412), S(WORLD, d.p, was, { axiom: true }), S('hall', 'kind', 'place'), S('hall', d.p, own), S('quay', 'kind', 'place'), S('tam', 'kind', 'person')]);
        // Ann keeps it herself, or it is Bo's branch of a world of hers that was published whole.
        const keeper = branch ? 'bo' : 'ann', how: ViewOptions = { u: 'U', keepers: [keeper], quorum: 1, ...(branch ? { lineage: [{ u: 'W', heads: [g], keepers: ['ann'], quorum: 1, public: true }] } : {}) };
        const read = (h: Hex): Now => {
          const v = view(s, [h], how), c = canon(s, v), w = worldOf(v, c), by1 = [...readDeeds(w).filter((x) => changes([...x.pays, ...x.then]).includes(d.p)), ...threads(w).filter((x) => changes([...x.after, ...(x.lost?.then ?? [])]).includes(d.p))].map((x) => x.id);
          return { all: w.get(WORLD, d.p), quay: w.get('quay', d.p), hall: w.get('hall', d.p), told: w.get(WORLD, d.p, 'tam'), seen: worldOf(v, c, { through: 'tam' }).get(WORLD, d.p), early: worldOf(v, c, { year: 50 }).get(WORLD, d.p), by: by1 };
        };
        const label = `${d.p}, ${name}, ${canonical(o)}, ${branch ? 'in a branch' : 'at home'}`, before = read(g), said = put(s, [g], 'mal', ops(d.p, was, o, `${g}/1`, `${g}/3`)), v = view(s, [said], how);
        expect([label, read(said), v.asks.length > 0]).toEqual([label, before, true]);
        expect(v.asks.map((a) => a.says).join(' ')).not.toMatch(/undefined|\[object|[0-9a-f]{16}/);
        // Somebody who does not keep it cannot let it through, and a keeper can, and gets it.
        const all: Op = { op: 'ratify', u: 'U', dots: v.asks.map((a) => a.dot) };
        expect([label, read(put(s, [said], 'cy', [all]))]).toEqual([label, before]);
        const next = then(was, o), now = read(put(s, [said], keeper, [all])), like = next.quay === 'as the hall' ? { quay: own } : next;
        for (const k of Object.keys(like) as (keyof Now)[]) expect([label, k, now[k]]).toEqual([label, k, like[k]]);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(1500);
  });
  it('nor by a rule, a crowd or one keeper of two', () => {
    const base: readonly Op[] = [S(WORLD, 'firm', 2, { axiom: true }), S(WORLD, 'kind', 'place'), S(WORLD, 'tag', 'dry')], two: ViewOptions = { u: 'U', keepers: ['ann', 'bo'], quorum: 2 };
    for (let salt = 0; salt < 6; salt++) {
      const s = blank(), g = put(s, [G], 'ann', [...base, S(`n${salt}`, 'kind', 'thing')]), firm = (h: Hex): Val | undefined => { const v = view(s, [h], two); return worldOf(v, canon(s, v)).get(WORLD, 'firm'); }, all = (h: Hex, by1: string, d: Hex): Hex => put(s, [h], by1, [{ op: 'ratify', u: 'U', dots: [`${d}/0`] }]);
      for (const ops of [[{ op: 'law', law: { k: 'never', a: ['firm', 2], b: ['kind', 'place'] } }], [{ op: 'law', law: { k: 'never', a: ['firm', 2], b: ['tag', 'dry'] } }], [S('w2', 'firm', 0), { op: 'same', a: WORLD, b: 'w2' }], Array.from({ length: 30 }, (_, i) => S(WORLD, 'firm', 3 + i))] as readonly (readonly Op[])[]) expect(firm(put(s, [g], 'mal', ops))).toBe(2);
      // Asked for by a guest it takes both of them, and by one of them it takes the other.
      const mal = put(s, [g], 'mal', [S(WORLD, 'firm', 0)]), one = all(mal, 'bo', mal), bo = put(s, [g], 'bo', [S(WORLD, 'firm', 0, { axiom: true })]);
      expect([firm(one), firm(all(one, 'ann', mal)), firm(bo), firm(all(bo, 'ann', bo))]).toEqual([2, 0, 2, 0]);
    }
  });
  it('nor by a word added to a story of its keeper’s that turns it', () => {
    const story = (more: readonly Op[]): readonly Op[] => [S('hush', 'kind', 'thread'), S('hush', 'step', [{ text: 'Say it.', done: [['wren', 'state', 'told']] }]), ...more], end = [{ set: [WORLD, 'firm', 1] }], how: ViewOptions = { u: 'U', keepers: ['ann'], quorum: 1 };
    const s = blank(), g = put(s, [G], 'ann', [S(WORLD, 'firm', 2, { axiom: true }), S('wren', 'kind', 'person'), ...story([S('hush', 'after', end)])]), read = (h: Hex): readonly string[] => { const v = view(s, [h], how); return v.of('hush').filter((f) => f.p !== 'kind' && f.p !== 'name').map((f) => `${f.p} ${canonical(f.o)}`).sort(); };
    for (const o of [S('hush', 'after', [{ set: [WORLD, 'firm', 0] }]), S('hush', 'lost', { when: [['wren', 'state', 'told']], says: '', then: [{ set: [WORLD, 'firm', 0] }] }), S('hush', 'step', [{ text: 'Nothing.', done: [['wren', 'kind', 'person']] }]), { op: 'unsay', over: [`${g}/3`] }] as readonly Op[]) {
      const said = put(s, [g], 'mal', [o, S('hush', 'name', 'Hush')]), v = view(s, [said], how); expect([read(said), v.asks.length, v.of('hush', 'name').length]).toEqual([read(g), 1, 1]);
      expect(read(put(s, [said], 'ann', [{ op: 'ratify', u: 'U', dots: [`${said}/0`] }]))).not.toEqual(read(g));
    }
  });
  it('what a guest adds to a law that was let through is asked for by itself', () => {
    const s = blank(), g = put(s, [G], 'ann', [S(WORLD, 'firm', 2, { axiom: true })]), law = put(s, [g], 'mal', [S('still', 'kind', 'law'), S('still', 'every', 1), S('still', 'does', [{ set: ['?place', 'firm', 0] }])]), other = put(s, [law], 'cy', [S('still', 'needs-that', [['?it', 'form', 'lamp']])]), how: ViewOptions = { u: 'U', keepers: ['ann'], quorum: 1 };
    const before = view(s, [other], how), let1 = put(s, [other], 'ann', [{ op: 'ratify', u: 'U', dots: [`${law}/2`] }]), after = view(s, [let1], how);
    expect(before.of('still').map((f) => f.p)).not.toContain('does'); expect(after.of('still').map((f) => f.p).sort()).toEqual(['does', 'every', 'kind']); expect(after.asks.map((a) => a.dot)).toEqual([`${other}/0`]);
  });
  it('an oath by a walker is the word of that walker or it holds nothing up, and nobody else says what a walker is called', () => {
    const { s, u } = vale(), f = fork(s, mal, u, { name: 'm', salt: 'm' }).id, g = fork(s, bo, u, { name: 'b', salt: 'b' }).id, me = visitorId(bo.pub), oath = S('bridge', 'vouched', ref(me));
    const how = (x: UniverseId, p: string, of: Id): string[] => viewOf(s, x).of(of, p).map((y) => `${y.m} ${typeof y.o === 'string' ? y.o : canonical(y.o)}`).sort();
    // Mal swears in the name of Bo, and calls him what she likes, in her own branch and then in Vale.
    say(s, mal, f, [S(me, 'kind', 'person'), S(me, 'name', 'Liar'), oath, S('ro', 'kind', 'person'), S('bridge', 'vouched', ref('ro'))]); converge(s, ann, u, f);
    expect([how(u, 'vouched', 'bridge'), how(u, 'name', me), how(f, 'vouched', 'bridge')]).toEqual([[`Asserted {"ref":"ro"}`, `Hypothetical {"ref":"${me}"}`], ['Hypothetical Liar'], [`Asserted {"ref":"ro"}`, `Hypothetical {"ref":"${me}"}`]]);
    // Bo does so himself.
    say(s, bo, g, [S(me, 'kind', 'person'), S(me, 'name', 'Bo'), oath]); converge(s, ann, u, g);
    expect([how(u, 'vouched', 'bridge'), how(u, 'name', me)]).toEqual([[`Asserted {"ref":"ro"}`, `Asserted {"ref":"${me}"}`, `Hypothetical {"ref":"${me}"}`], ['Asserted Bo', 'Hypothetical Liar']]);
    // A name is something a keeper may say. An oath is not.
    say(s, ann, u, [S(visitorId(cy.pub), 'name', 'Cy'), S('bridge', 'vouched', ref(visitorId(cy.pub)))]);
    expect([how(u, 'name', visitorId(cy.pub)), how(u, 'vouched', 'bridge').filter((x) => x.includes(visitorId(cy.pub)))]).toEqual([['Asserted Cy'], [`Hypothetical {"ref":"${visitorId(cy.pub)}"}`]]);
  });
  it('who may do what comes out alike in whatever order it is heard, and a branch begins as what it left', () => {
    const keys = [ann, bo, cy], ids = keys.map((k) => visitorId(k.pub)); let waited = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const r = rng(seed), pick = <T>(xs: readonly T[]): T => at(xs, Math.floor(r() * xs.length)), { s, u } = vale(seed % 3 === 0 ? [bo] : []), us: [UniverseId, Keys][] = [[u, ann]];
      say(s, ann, u, [S('toll', 'kind', 'law'), S('toll', 'by', 'law')]);
      for (let i = 0; i < 12; i++) {
        const [x, k] = pick(us), v = viewOf(s, x), f = pick(v.facts), over = r() < .5 ? { over: f.dots } : {}, n = r();
        try {
          if (n < .25) { const g = pick(keys), b = fork(s, g, x, { name: `F${i}`, salt: `${i}` }).id; expect([seed, i, viewOf(s, b).hash]).toEqual([seed, i, v.hash]); us.push([b, g]); } else if (n < .5) converge(s, k, x, pick(us)[0]);
          else say(s, k, x, [n < .6 ? S('bridge', 'vouched', ref(pick(ids)), over) : n < .68 ? S(pick(ids), 'name', pick(['Sam', 'Ruth'])) : n < .74 ? { op: 'same', a: pick(ids), b: 'bridge' } : n < .84 ? S('toll', 'by', pick(['love', 'chance']), over) : n < .9 ? S('quay', 'firm', 0) : n < .95 && v.asks.length > 0 ? { op: 'ratify', u: x, dots: [pick(v.asks).dot] } : { op: 'unsay', over: f.dots }]);
        } catch (e) { expect(e).toBeInstanceOf(Refusal); }
      }
      const b = s.bundle(us.map(([x]) => x)), t = new Store(), tell = (z: Store): unknown => us.map(([x]) => { const v = viewOf(z, x); waited += v.asks.length; return [v.hash, v.asks.map((a) => `${a.dot} ${a.says}`).sort(), v.facts.map((f) => `${f.k} ${f.m} ${uniq(f.dots).join()}`)]; });
      for (const one of [...b.charters.map((x) => ({ charters: [x] })), ...b.commits.map((x) => ({ commits: [x] })), ...b.heads.map((x) => ({ heads: [x] }))].map((x) => ({ x, k: r() })).sort((p, q) => p.k - q.k)) t.ingest(one.x);
      expect([seed, tell(t)]).toEqual([seed, tell(s)]);
    }
    expect(waited).toBeGreaterThan(20);
  });
  it('a branch of a branch, five thousand deep, is read like any other', () => {
    const { s, u } = vale(), heads = s.heads(u), like = s.charters.get(u); if (!like) throw new Error('no Vale'); let last = u;
    // Nobody signed these. Whether they may be held is tried elsewhere; what is tried here is what it takes to read them.
    for (let i = 0; i < 5000; i++) { const id = sha256(`deep ${i}`); s.charters.set(id, { ...like, id, how: 'fork', from: [{ u: last, heads }] }); last = id; }
    s.ingest({ heads: [makeHead({ u: last, heads, seq: 0 }, ann)] }); expect(viewOf(s, last).hash).toBe(viewOf(s, u).hash);
  });
  it('what somebody lets go of is gone with all that came of it, comes back only by hand, and nothing else reads otherwise', () => {
    const { s, u } = vale(), f = fork(s, mal, u, { name: 'Junk', salt: 'm' }).id; say(s, mal, f, [S('junk', 'name', 'Junk')]); const g = fork(s, mal, f, { name: 'More junk', salt: 'n' }).id, h = fork(s, bo, u, { name: 'b', salt: 'b' }).id; say(s, bo, h, [S('quay', 'kind', 'place')]);
    const sent = s.bundle([f, g]), was = [viewOf(s, u).hash, viewOf(s, h).hash, viewOf(s, g).hash], n = s.commits.size;
    expect([s.forget([f]), s.charters.has(f)]).toEqual([[f], true]);
    expect([s.forget([f, g]), s.charters.size, s.commits.size, viewOf(s, u).hash, viewOf(s, h).hash]).toEqual([[], 2, n - 1, was[0], was[1]]);
    const r = s.ingest(sent); expect([r.added.charters, r.refused.length > 0, r.refused.every((x) => /let go of/.test(x.why)), s.charters.size]).toEqual([0, true, true, 2]);
    // One that was begun from it since, and sent without it.
    const t = new Store(); t.ingest(sent); const late = fork(t, mal, g, { name: 'Junk again', salt: 'o' }); expect(s.ingest({ charters: [...sent.charters, late] }).added.charters).toBe(0);
    s.forgotten.clear(); s.ingest(sent); expect([viewOf(s, g).hash, s.parked().length]).toEqual([was[2], 0]);
  });
  it('what was settled before a parting is settled after it, and a guest gains nothing by leaving', () => {
    const { s, u, c } = vale(), guest = fork(s, mal, u, { name: 'm', salt: 'm' }).id;
    say(s, mal, guest, [S(WORLD, 'firm', 0, { over: [`${c.id}/0`], ratify: u })]);
    converge(s, ann, u, guest);
    say(s, ann, u, [S(WORLD, 'light', 3, { axiom: true })]);
    // Mal branches from Vale itself, now that Vale holds what Mal said as a guest. It is still what a guest said.
    const g = fork(s, mal, u, { name: 'again', salt: 'n' }).id;
    expect([viewOf(s, g).hash === viewOf(s, u).hash, firm(viewOf(s, g))]).toEqual([true, [2]]);
    // And ann, having overturned something, sees it overturned in every branch.
    say(s, ann, u, [{ op: 'ratify', u, dots: [at(viewOf(s, u).asks, 0).dot] }]);
    const h = fork(s, bo, u, { name: 'later', salt: 'l' }).id, i = fork(s, cy, h, { name: 'later still', salt: 'l' }).id;
    for (const x of [h, i]) expect([firm(viewOf(s, x)), viewOf(s, x).hash === viewOf(s, u).hash]).toEqual([[0], true]);
    // The branch from before that keeps what it had.
    expect(firm(viewOf(s, g))).toEqual([2]);
  });
  it('a paradox that arrives already held is open here', () => {
    const { s, u } = vale(), f = fork(s, mal, u, { name: 'm', salt: 'm' }).id;
    say(s, mal, f, [S('bridge', 'name', 'Mud')]);
    const v = viewOf(s, f); say(s, mal, f, settle(v, at(v.open, 0), 'stand', { why: 'mine' }));
    expect(kinds(viewOf(s, f))).toBe('clash*');
    converge(s, ann, u, f);
    expect(kinds(viewOf(s, u))).toBe('clash');
    say(s, ann, u, [{ op: 'ratify', u, dots: [at(viewOf(s, u).asks, 0).dot] }]);
    expect(kinds(viewOf(s, u))).toBe('clash*');
    // Someone else can ask to open it again, and only ask.
    const g = fork(s, mal, u, { name: 'n', salt: 'n' }).id, hold = [...s.commits.values()].find((x) => x.ops.some((o) => o.op === 'hold')) as Commit;
    say(s, mal, g, [{ op: 'unsay', over: [`${hold.id}/0`] }]);
    converge(s, ann, u, g);
    expect(viewOf(s, u).asks.length + viewOf(s, u).open.length).toBeGreaterThan(0);
  });
});

describe('what a crowd is worth', () => {
  it('a claim comes into focus with each person who says it or builds on it, and never by one of them saying it twice', () => {
    const s = blank(), g = put(s, [G], 'a', [S('b', 'name', 'Long Bridge')]), f = (h: Hex, name = 'Long Bridge'): number => { const v = view(s, [h]); return canon(s, v).get(at(v.facts.filter((x) => x.o === name), 0).k)?.focus ?? 0; };
    let h = g; const seen = [f(h)];
    for (const who of ['b', 'c', 'd']) { h = put(s, [h], who, [S('b', 'name', 'Long Bridge')]); seen.push(f(h)); }
    expect(seen).toEqual([333, 500, 600, 667]);
    expect(f(put(s, [h], 'd', [S('b', 'name', 'Long Bridge')]))).toBe(667);
    // Building on it counts as much as saying it, and so does building on what was built.
    const x = put(s, [g], 'b', [S('fair', 'name', 'Bridge Fair', { because: [`${g}/0`] })]), y = put(s, [x], 'c', [S('song', 'name', 'The Fair Song', { because: [`${x}/0`] })]);
    expect([f(x), f(y), f(y, 'Bridge Fair'), f(y, 'The Fair Song')]).toEqual([500, 600, 500, 333]);
    const v = view(s, [y]), st = canon(s, v).get(at(v.of('b'), 0).k);
    expect([st?.said, st?.used, st?.strangers]).toEqual([['a'], ['b', 'c'], 1]);
  });
  it('nobody gains a crowd by saying what a crowd says and giving their own claim as the reason', () => {
    const s = blank(); let h = G;
    for (let i = 0; i < 8; i++) h = put(s, [h], `p${i}`, [S('b', 'name', 'Long Bridge')]);
    const boast = put(s, [h], 'mal', [S('mal', 'calling', 'king')]), v = view(s, [put(s, [boast], 'mal', [S('b', 'name', 'Long Bridge', { because: [`${boast}/0`] })])]), who = (w: View, x: string): readonly string[] => canon(s, w).get(at(w.of(x), 0).k)?.who ?? [];
    expect([who(v, 'mal'), who(v, 'b').length]).toEqual([['mal'], 9]);
    // Whoever builds on what mal said, and not on what the crowd said, has built on the boast as well. Whoever then says it on grounds of their own has let go of it.
    const on = put(s, v.heads, 'q', [S('song', 'name', 'The Song', { because: [`${at(v.heads, 0)}/0`] })]), mine = view(s, [on]), k = at(mine.of('song'), 0);
    expect(who(mine, 'mal')).toEqual(['mal', 'q']);
    expect(who(view(s, [put(s, [on], 'q', [S('song', 'name', 'The Song', { over: k.dots })])]), 'mal')).toEqual(['mal']);
  });
  it('a crowd of strangers cannot push out what a keeper said, however many things it is at odds with', () => {
    const s = blank(), g = put(s, [G], 'keeper', [{ op: 'law', law: { k: 'never', a: ['tag', 'lit'], b: ['mark', 'dark'] } }, ...Array.from({ length: 15 }, (_, i) => S('hall', 'tag', 'lit', { t: [i, 50 + i] }))]), h = put(s, [g], 'crowd', Array.from({ length: 80 }, (_, i) => S('hall', 'mark', 'dark', { t: [i % 40, 60 + i] })));
    const v = view(s, [h]), out = readings(v, canon(s, v), ['keeper']).best.out;
    expect([v.open.length, at(v.open, 0).facts.length, v.of('hall', 'tag').filter((f) => out.includes(f.k)).length, v.of('hall', 'mark').filter((f) => !out.includes(f.k)).length]).toEqual([1, 95, 0, 0]);
  });
  it('agents add no voice of their own, and a reader can weigh or mute whom they like', () => {
    const s = blank(), g = put(s, [G], 'a', [S('b', 'name', 'One')], { driver: 'model', director: 'boss' }), v = view(s, [g]), k = at(v.facts, 0).k;
    expect([canon(s, v).get(k)?.focus, UNADOPTED]).toEqual([150, 150]);
    const w = view(s, [put(s, [g], 'reader', [S('b', 'name', 'One')])]);
    expect(canon(s, w).get(k)?.focus).toBe(333);
    expect([canon(s, w, { name: 'q', weights: { reader: 0 }, other: 1000 }).get(k)?.focus, canon(s, w, { name: 'r', weights: { reader: 6000 }, other: 1000 }).get(k)?.focus]).toEqual([150, 750]);
    expect([EVEN.other, canon(s, w) === canon(s, w, EVEN)]).toEqual([1000, true]);
  });
  it('eight keys saying one thing count as eight and are shown as eight strangers; a keeper is not outvoted', () => {
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 's' }).id; say(s, ann, u, [S('b', 'name', 'Long Bridge')]);
    const heads = s.heads(u); let h: readonly Hex[] = heads;
    for (let i = 0; i < 8; i++) h = [put(s, h, `k${i}`, [S('b', 'name', 'Mal Bridge')])];
    const v = viewOf(s, u, h), c = canon(s, v), of = (o: string): Fact => at(v.facts.filter((f) => f.o === o), 0), r = readings(v, c, [ann.pub]);
    expect([c.get(of('Mal Bridge').k)?.focus, c.get(of('Mal Bridge').k)?.strangers]).toEqual([800, 8]);
    expect([worldOf(v, c, { reading: r.best }).get('b', 'name'), r.count]).toEqual(['Long Bridge', 2]);
    expect(worldOf(v, c, { reading: at(r.others, 0) }).get('b', 'name')).toBe('Mal Bridge');
  });
});

describe('settling', () => {
  /** A bridge that two people describe differently, with somebody's word given to each. */
  const quarrel = (): { readonly s: Store; readonly h: readonly Hex[]; readonly v: View; readonly p: Paradox; side(o: string): number; after(ops: readonly Op[], who?: string): View } => {
    const s = blank(), g = put(s, [G], 'z', [S('bridge', 'kind', 'site'), S('bridge', 'name', 'The north bridge'), S('bridge', 'at', [3, 4]), S('pell', 'kind', 'person'), S('oda', 'kind', 'person'), S('north', 'kind', 'place'), S('south', 'kind', 'place'), S('toll', 'kind', 'rite')]);
    const x = put(s, [g], 'x', [S('bridge', 'stuff', 'timber')]), y = put(s, [g], 'y', [S('bridge', 'stuff', 'stone')]);
    const x2 = put(s, [x], 'x', [S('bridge', 'vouched', ref('pell'), { because: [`${x}/0`] })]), y2 = put(s, [y], 'y', [S('bridge', 'vouched', ref('oda'), { because: [`${y}/0`] }), S('toll', 'of', ref('bridge'), { because: [`${y}/0`] })]);
    const h = join(s, [x2], [y2]), v = view(s, h), p = at(v.open, 0);
    return { s, h, v, p, side: (o) => p.facts.findIndex((k) => v.fact(k)?.o === o), after: (ops, who = 'x') => view(s, [put(s, h, who, ops)]) };
  };
  const stuff = (v: View, s = 'bridge'): string => v.of(s, 'stuff').map((f) => `${canonical(f.o)}${f.in ? `@${f.in}` : ''}`).sort().join();
  it('choose: one side wins, says so over all, and the other can still be found', () => {
    const q = quarrel(), v = q.after(settle(q.v, q.p, 'choose', { side: q.side('timber') }));
    expect([kinds(v).includes('clash'), stuff(v), v.open.length]).toEqual([false, '"timber"', 0]);
    // A name given to the stone bridge is not a name given to the timber one.
    const w = worldOf(v, canon(q.s, v));
    expect(w.all('bridge', 'vouched')).toEqual([ref('pell')]);
    expect(at(v.of('bridge', 'stuff'), 0).who).toEqual(['x']);
    expect(() => settle(q.v, q.p, 'choose', { side: 7 })).toThrow(Refusal);
    expect(() => settle(v, q.p, 'choose', { side: 0 })).toThrow(/not here/);
  });
  it('stand, retcon and bridge', () => {
    const q = quarrel(), held = q.after(settle(q.v, q.p, 'stand', { why: 'both are told' }));
    expect([held.open.length, held.paradoxes.find((x) => x.id === q.p.id)?.held, held.hash === q.v.hash]).toEqual([0, true, false]);
    const told2 = q.after(settle(q.v, q.p, 'retcon', { o: 'iron' }));
    expect([stuff(told2), told2.open.length]).toEqual(['"iron"', 0]);
    expect(() => settle(q.v, q.p, 'retcon', {})).toThrow(Refusal);
    const scopes = q.p.facts.map((k) => (q.v.fact(k)?.o === 'stone' ? 'north' : 'south')), both = q.after(settle(q.v, q.p, 'bridge', { scopes })), c = canon(q.s, both);
    expect([stuff(both), both.open.length, scopesOf(both).length]).toEqual(['"stone"@north,"timber"@south', 0, 2]);
    expect([worldOf(both, c, { through: 'north' }).get('bridge', 'stuff'), worldOf(both, c, { through: 'south' }).get('bridge', 'stuff'), worldOf(both, c).get('bridge', 'stuff', 'north')]).toEqual(['stone', 'timber', 'stone']);
    // Whoever swore to one swore to it there.
    expect([worldOf(both, c, { through: 'north' }).all('bridge', 'vouched'), worldOf(both, c, { through: 'south' }).all('bridge', 'vouched')]).toEqual([[ref('oda')], [ref('pell')]]);
    expect(() => settle(q.v, q.p, 'bridge', { scopes: ['north'] })).toThrow(Refusal);
    expect(() => settle(q.v, q.p, 'bridge', { scopes: ['north', 'north'] })).toThrow(Refusal);
  });
  it('braid: there were always two, and both are whole', () => {
    const q = quarrel(), v = q.after(settle(q.v, q.p, 'braid', {})), two = v.facts.filter((f) => f.p === 'stuff').map((f) => f.s).sort(), other = at(two.filter((x) => x !== 'bridge'), 0);
    expect([v.open.length, two.length, other.startsWith('bridge~')]).toEqual([0, 2, true]);
    for (const s of two) expect([v.of(s, 'kind').length, v.of(s, 'name').length, v.of(s, 'at').length, v.of(s, 'vouched').length]).toEqual([1, 1, 1, 1]);
    const stone = at(two.filter((x) => stuff(v, x) === '"stone"'), 0);
    // What rested on the stone bridge goes with the stone bridge: whoever swore to it, and the toll.
    expect([v.of(stone, 'vouched').map((f) => f.o), v.of('toll', 'of').map((f) => f.o)]).toEqual([[ref('oda')], [ref(stone)]]);
    // The same wherever it is done.
    const r = quarrel(); expect(r.after(settle(r.v, r.p, 'braid', {}), 'somebody else').hash).toBe(v.hash);
  });
  it('braid: whoever swore to one of two and says where it is had that one in mind', () => {
    const q = quarrel(), h = put(q.s, q.h, 'y', [S('bridge', 'at', [9, 4], { in: 'oda' })]), was = view(q.s, [h]);
    const v = view(q.s, [put(q.s, [h], 'x', settle(was, at(was.open, 0), 'braid', {}))]);
    // One of each, and neither stands in two places.
    expect(v.facts.filter((f) => f.p === 'at').map((f) => [v.of(f.s, 'stuff')[0]?.o, f.in, f.o]).sort((a, b) => (canonical(a as Val) < canonical(b as Val) ? -1 : 1))).toEqual([['stone', undefined, [9, 4]], ['timber', undefined, [3, 4]]]);
  });
  it('the ways offered all work, and each says what it means', () => {
    let n = 0;
    for (let seed = 1; seed <= 250; seed++) {
      const { s, ids } = history(seed, 8, U), heads = s.frontier(ids.slice(-3)), v = view(s, heads, U);
      for (const p of v.open) for (const w of waysToSettle(v, p)) {
        expect(w.label.length * w.means.length).toBeGreaterThan(0);
        expect(`${w.label} ${w.means}`).not.toMatch(/undefined|\[object|[0-9a-f]{16}/);
        const arg: SettleArg = { ...(w.side !== undefined ? { side: w.side } : {}), ...(w.how === 'retcon' ? { o: p.kind === 'time' ? (w.side === 0 ? -50 : 90) : 'something else' } : {}), ...(w.how === 'bridge' ? { scopes: p.facts.map((_, i) => `s${i}`) } : {}) };
        const after = view(s, [put(s, heads, 'mira', settle(v, p, w.how, arg, 'U'))], U);
        // Another number for a year may land on the wrong side of a third one; everything else closes what it was asked to close.
        if (p.kind !== 'time' || w.how !== 'retcon') expect([seed, p.kind, w.label, after.open.some((x) => x.id === p.id)]).toEqual([seed, p.kind, w.label, false]);
        n++;
      }
    }
    expect(n).toBeGreaterThan(300);
  });
});

describe('readings and worlds', () => {
  it('each reading holds together and nothing more could be added to it', () => {
    let many = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const { s, ids } = history(seed, 9, ANYONE), v = view(s, s.frontier(ids)), c = canon(s, v), all = readings(v, c), i = inside(v), hard = v.paradoxes.filter((p) => !p.soft && p.facts.length > 0); // Held ones too: let stand or not, a body has one shape at a time.
      const bad = (out: ReadonlySet<string>): boolean => hard.some((p) => i.apart(p, new Set(p.facts.filter((k) => !out.has(k)))).length > 0);
      for (const r of [all.best, ...all.others]) expect([seed, r.name, bad(new Set(r.out))]).toEqual([seed, r.name, false]);
      expect(new Set([all.best, ...all.others].map((r) => r.id)).size).toBe(1 + all.others.length);
      expect(all.count).toBeGreaterThanOrEqual(1 + all.others.length);
      if (all.others.length > 0) many++;
      // Whatever the best leaves out would clash with something it kept, or has lost all that it rested on.
      const out = new Set(all.best.out), at1 = all.best.out.filter((k) => { const back = new Set(out); back.delete(k); return !bad(back); });
      for (const k of at1) expect([seed, i.rests(k).length > 0 && i.rests(k).every((on) => on !== null && on.every((x) => out.has(x)))]).toEqual([seed, true]);
    }
    expect(many).toBeGreaterThan(100);
  });
  it('a claim goes when all it rested on goes, and stays while any of it stays', () => {
    const s = blank(), g = put(s, [put(s, [G], 'c', [S('b', 'stuff', 'oak')])], 'a', [S('b', 'stuff', 'oak'), S('b', 'stuff', 'ash'), S('n', 'name', 'N')]), h = put(s, [g], 'b', [S('b', 'stuff', 'oak'), S('one', 'name', 'One', { because: [`${g}/1`] }), S('two', 'name', 'Two', { because: [`${g}/1`, `${g}/2`] }), S('three', 'name', 'Three', { because: [`${g}/0`] })]), i = put(s, [h], 'b', [S('four', 'name', 'Four', { because: [`${h}/1`] })]);
    const v = view(s, [i]), w = worldOf(v, canon(s, v));
    expect([w.get('b', 'stuff'), ...['one', 'two', 'three', 'four'].map((x) => w.get(x, 'name'))]).toEqual(['oak', undefined, 'Two', 'Three', undefined]);
  });
  it('a world has a year, somebody through whom it is told, and what it passes over', () => {
    const s = blank(), g = put(s, [G], 'a', [
      S(WORLD, 'now', 200), S('oda', 'kind', 'person'), S('oda', 'lives', ref('mill')), S('oda', 'member', ref('rollkeepers')), S('mill', 'kind', 'place'), S('mill', 'within', ref('vale')), S('vale', 'kind', 'place'), S('rollkeepers', 'kind', 'faction'),
      S('tax', 'name', 'The tax'), S('tax', 'name', 'The gift', { in: 'rollkeepers' }), S('tax', 'name', 'The theft', { in: 'vale' }), S('tax', 'called', 'the penny'), S('tax', 'called', 'the pinch', { in: 'vale' }),
      S('hill', 'name', 'Gorse', { in: 'vale' }), S('ruler', 'name', 'Ansa', { t: [100, 200] }), S('ruler', 'name', 'Bror', { t: [200, null] }), S('ghost', 'kind', 'person', { m: 'Hypothetical' }),
    ]), v = view(s, [g]), c = canon(s, v), w = worldOf(v, c), oda = worldOf(v, c, { through: 'oda' }), vale = worldOf(v, c, { through: 'mill', year: 150 });
    expect([w.year, w.through, oda.through, vale.year]).toEqual([200, null, 'oda', 150]);
    expect([w.get('tax', 'name'), oda.get('tax', 'name'), vale.get('tax', 'name'), w.get('tax', 'name', 'vale'), w.get('hill', 'name'), w.get('hill', 'name', 'rollkeepers')]).toEqual(['The tax', 'The gift', 'The theft', 'The theft', 'Gorse', undefined]);
    expect(oda.passed('tax', 'name').map((f) => f.o).sort()).toEqual(['The tax', 'The theft']);
    expect([w.all('tax', 'called'), [...oda.all('tax', 'called')].sort()]).toEqual([['the penny'], ['the penny', 'the pinch']]);
    expect([w.get('ruler', 'name'), vale.get('ruler', 'name'), w.kind('person'), w.ghosts.length, w.functional.has('name'), w.functional.has('called')]).toEqual(['Bror', 'Ansa', ['oda'], 1, true, false]);
    expect([w.focusOf('oda'), w.focusOf('nobody'), w.num('oda', 'born', 7), w.text(WORLD, 'now')]).toEqual([600, 0, 7, '200']);
    expect(worldOf(v, c, { through: 'oda' })).toBe(oda);
  });
});

describe('between universes', () => {
  const two = (): { readonly s: Store; readonly u: UniverseId; readonly f: UniverseId; readonly c: Commit } => {
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'v' }).id, c = say(s, ann, u, [S('quay', 'kind', 'place'), S('quay', 'name', 'The quay'), S('quay', 'start', [0, 0]), S('mill', 'kind', 'site'), S('mill', 'name', 'The mill'), S('mill', 'form', 'house'), S('mill', 'within', ref('quay')), S('mill', 'stuff', 'oak'), S(WORLD, 'day', 100)]);
    return { s, u, c, f: fork(s, bo, u, { name: 'Vale, wet', why: 'It rained.', salt: 'w' }).id };
  };
  it('a branch begins as what it left, and the preview is what then happens', () => {
    const { s, u, f, c } = two();
    expect([viewOf(s, f).hash === viewOf(s, u).hash, compare(s, u, f).same]).toEqual([true, true]);
    say(s, bo, f, [S('mill', 'stuff', 'stone', { over: [`${c.id}/7`] }), S(WORLD, 'tide', 3), S('rain', 'kind', 'event')]);
    // Nothing has happened in Vale since. It still takes the branch in, and its own strand keeps what it had.
    const still = preview(s, u, f), was = viewOf(s, u);
    expect([still.lost.length, still.opened.length, still.turns.map((x) => x.p), still.strangers]).toEqual([1, 0, ['tide'], false]);
    say(s, ann, u, [S('mill', 'stuff', 'ash', { over: [`${c.id}/7`] })]);
    const p = preview(s, u, f), before = viewOf(s, u);
    expect([viewOf(s, u).hash === was.hash, p.opened.map((x) => x.kind), p.newKeys]).toEqual([false, ['clash'], [bo.pub]]);
    const m = converge(s, ann, u, f), after = viewOf(s, u);
    expect([after.facts.length - before.facts.length + p.lost.length === p.gained.length, after.open.map((x) => x.id)]).toEqual([true, p.opened.map((x) => x.id)]);
    expect([m.parents.length, causeOf(s, m).cause, s.heads(u)]).toEqual([2, 'love', [m.id]]);
    // What follows from a deed is the work of whatever the deed is said to be the work of.
    for (const [by1, comes] of [[undefined, 'law'], ['chance', 'chance'], ['love', 'love']] as const) { const d = say(s, ann, u, [S('deed:storm', 'kind', 'deed'), ...(by1 ? [S('deed:storm', 'by', by1)] : [])]), k = say(s, ann, u, [S('mill', 'fell', 1, { because: [`${d.id}/0`] })]); expect(causeOf(s, k).cause).toBe(comes); }
    expect(() => converge(s, ann, u, f)).toThrow(Refusal);
    // The other way brings both to one state.
    converge(s, bo, f, u);
    expect([viewOf(s, f).hash === viewOf(s, u).hash, compare(s, u, f).onlyA.length]).toEqual([true, 0]);
  });
  it('of two worlds that count different years everybody is there, each in their own, until somebody settles which it is', () => {
    const s = new Store(), old = (name: string, k: Keys, now: number, who: Id): UniverseId => { const u = found(s, k, { name, salt: name }).id; say(s, k, u, [S(WORLD, 'now', now, { axiom: true }), S(who, 'kind', 'person'), S(who, 'born', now - 30), S(who, 'mood', 'glad', { t: [now - 5, now + 5] })]); return u; };
    const u = old('Vale', ann, 400, 'ada'), f = old('Fen', bo, 80, 'ben'), glad = (o: { readonly year?: number } = {}): readonly unknown[] => { const v = viewOf(s, u), w = worldOf(v, canon(s, v), o); return [w.get('ada', 'mood') ?? null, w.get('ben', 'mood') ?? null, w.yearOf('ada'), w.yearOf('ben')]; };
    const p = preview(s, u, f); expect([p.years, inside(viewOf(s, u)).yearOf('ada'), at(p.opened, 0).says]).toEqual([{ here: 400, there: 80 }, null, expect.stringMatching(/present year/)]);
    converge(s, ann, u, f); expect(glad()).toEqual(['glad', 'glad', 400, 80]);
    // In a year that is nobody's present, everything is as it was in that one.
    expect(glad({ year: 200 })).toEqual([null, null, 200, 200]);
    // What is said since belongs to both, and is in the year that this world goes by.
    say(s, ann, u, [S('cy', 'kind', 'person'), S('ben', 'mood', 'glad', { t: [79, 82] })]); expect([inside(viewOf(s, u)).yearOf('cy'), glad()[1]]).toEqual([null, 'glad']);
    const v = viewOf(s, u), q = at(v.open.filter((x) => x.about === WORLD && x.facts.some((k) => v.fact(k)?.p === 'now')), 0); expect(waysToSettle(v, q).filter((w) => w.how === 'choose').every((w) => w.means.includes('not there any more'))).toBe(true);
    say(s, ann, u, settle(v, q, 'choose', { side: q.facts.findIndex((k) => v.fact(k)?.o === 400) }).map((o) => (o.op === 'say' || o.op === 'unsay' ? { ...o, ratify: u } : o))); expect(glad()).toEqual(['glad', null, 400, 400]);
  });
  it('what is asked for tells what it would mean here, and rules about words that only the other uses are told apart', () => {
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'v' }).id, f = found(s, bo, { name: 'Fen', salt: 'f' }).id, one = (p: string): Op => ({ op: 'law', law: { k: 'one', p } });
    say(s, ann, u, [S('mill', 'kind', 'site'), S('mill', 'name', 'The mill'), S('mill', 'hums', 'low')]);
    const c = say(s, bo, f, [one('felt'), one('hums'), one('stuff'), S('reed', 'felt', 'wet'), S('reed', 'felt', 'soft'), { op: 'same', a: 'reed', b: 'rush' }, { op: 'same', a: 'reed', b: 'mill' }, S('reed', 'can-sing', false, { axiom: true }), S(WORLD, 'firm', 0, { axiom: true }), { op: 'law', law: { k: 'never', a: ['felt', 'wet'], b: ['carried', true] } }]);
    const p = preview(s, u, f), dot = (n: number): Dot => `${c.id}/${n}`, bears = (n: number): string | undefined => p.asks.find((a) => a.dot === dot(n))?.bears;
    expect([...p.quiet].sort()).toEqual([0, 5, 7].map(dot).sort());
    expect([bears(1), bears(2), bears(6), bears(8), bears(0)]).toEqual(['It bears on what is said here of the mill.', 'Nothing said here goes against it.', 'It bears on what is said here of the mill.', 'Nothing here says otherwise. Once it is a founding claim, only whoever keeps this world can change it.', undefined]);
  });
  it('what one side only took back is told apart from what the two say differently, by its own name', () => {
    const s = new Store(), u = found(s, ann, { name: 'Vale', salt: 'v' }).id, c = say(s, ann, u, [S('row', 'kind', 'site'), S('row', 'name', 'The Row'), S('row', 'state', 'said'), S('row', 'burden', 'None. It sleeps very well.'), S('row', 'built', 3)]), f = fork(s, bo, u, { name: 'Vale, dry', salt: 'w' }).id, d = (n: number): Dot => `${c.id}/${n}`;
    say(s, bo, f, [{ op: 'unsay', over: [d(1), d(2), d(3)] }, S('row', 'built', 5, { over: [d(4)] })]); say(s, ann, u, [S('row', 'state', 'said', { over: [d(2)] }), S('row', 'burden', 'None. It sleeps very well.', { over: [d(3)] }), S('row', 'built', 4, { over: [d(4)] })]);
    const { differ, stopped } = twoWays(preview(s, u, f).opened); expect(differ.map((p) => p.kind)).toEqual(['clash']); expect([...stopped].sort()).toEqual(['The Row is “said”', 'The Row: "None. It sleeps very well."'].map((x) => (x.endsWith('"') ? x : `${x}.`)));
  });
  it('a preview is right for random histories too', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { s, u, f } = two(), r = rng(seed), who = [[ann, u], [bo, f]] as const;
      for (let i = 0; i < 6; i++) {
        const [k, x] = at(who, Math.floor(r() * 2)), v = viewOf(s, x), g = at(v.facts, Math.floor(r() * v.facts.length)), n = r();
        say(s, k, x, n < .5 ? [S(g.s, g.p, g.p === 'within' ? ref('quay') : g.p === 'day' ? Math.floor(r() * 900) : `v${Math.floor(r() * 3)}`, { over: g.dots })] : n < .7 ? [{ op: 'unsay', over: g.dots }] : [S(`e${Math.floor(r() * 3)}`, 'stuff', at(['oak', 'ash'], Math.floor(r() * 2)))]);
        if (r() < .2) { const [q, y] = at(who, Math.floor(r() * 2)); try { converge(s, q, y, y === u ? f : u); } catch (e) { expect(e).toBeInstanceOf(Refusal); } }
      }
      const a = viewOf(s, u), p = preview(s, u, f), had = new Set(a.facts.map((x) => x.k));
      try { converge(s, ann, u, f); } catch (e) { expect(e).toBeInstanceOf(Refusal); expect([p.gained.length, p.lost.length]).toEqual([0, 0]); continue; }
      const b = viewOf(s, u);
      expect([seed, b.facts.filter((x) => !had.has(x.k)).map((x) => x.k)]).toEqual([seed, p.gained.map((x) => x.k)]);
      expect(a.facts.filter((x) => !b.fact(x.k)).map((x) => x.k)).toEqual(p.lost.map((x) => x.fact.k));
      expect(b.open.filter((x) => !a.paradoxes.some((y) => y.id === x.id)).map((x) => x.id)).toEqual(p.opened.map((x) => x.id));
    }
  });
  it('the Loom keeps each strand its own knots, also when one side had stood still', () => {
    const { s, u, f, c } = two(), rain = say(s, bo, f, [S('rain', 'kind', 'event')]), m = converge(s, ann, u, f), later = say(s, ann, u, [S('sun', 'kind', 'event')]), strands = loom(s).strands;
    expect(strands.map((x) => [x.name, x.lane, x.knots.map((k) => k.commit)])).toEqual([['Vale', 0, [c.id, m.id, later.id]], ['Vale, wet', 1, [rain.id]]]);
    expect([at(strands, 0).joins.map((j) => [j.kind, j.from, j.into]), at(strands, 1).joins.map((j) => [j.kind, j.from, j.at])]).toEqual([[['converge', f, m.id]], [['fork', u, c.id]]]);
    expect(m.parents).toEqual([rain.id]);
  });
  it('going back is leaving from an earlier moment', () => {
    const { s, u, f, c } = two();
    say(s, ann, u, [{ op: 'unsay', over: [`${c.id}/4`] }]);
    expect(viewOf(s, fork(s, ann, u, { name: 'before', at: [c.id], salt: 'b' }).id).of('mill', 'name').length).toBe(1);
    const other = say(s, bo, f, [S('rain', 'kind', 'event')]);
    expect(() => fork(s, ann, u, { name: 'x', at: [other.id] })).toThrow(/past/);
  });
  it('a play lies in the history without being part of what it rests on', () => {
    const { s, u } = two();
    expect(() => say(s, ann, u, [])).toThrow(Refusal);
    expect(() => say(s, ann, u, [{ op: 'unsay', over: [`${sha256('x')}/0`] }])).toThrow(/heard/);
    expect(() => say(s, ann, u, [{ op: 'unsay', over: [`${at(s.heads(u), 0)}/99`] }])).toThrow(Refusal);
  });
  it('two worlds that share nothing touch at a seam, and one thing can be carried across', () => {
    const { s, u } = two(), o = found(s, cy, { name: 'Other', salt: 'o' }).id;
    say(s, cy, o, [S('dock', 'kind', 'place'), S('tower', 'kind', 'site'), S('tower', 'name', 'The tower'), S('tower', 'form', 'tower'), S('tower', 'within', ref('dock')), S(WORLD, 'light', 3), S(WORLD, 'day', 900)]);
    const own = viewOf(s, u).of('quay').map((x) => x.k), m = contact(s, ann, u, o, { seam: { name: 'The Seam' } }), v = viewOf(s, u), w = worldOf(v, canon(s, v));
    const seam = at(w.kind('place').filter((x) => x.startsWith('seam')), 0), doors = w.kind('site').filter((x) => w.get(x, 'form') === 'rift');
    // Its dials are each world's own where only one of them speaks; where both do, it takes neither side. And nothing of theirs came with it.
    expect([w.get(seam, 'light'), w.get(seam, 'day'), w.get(WORLD, 'light'), doors.length, v.of('quay').map((x) => x.k).join() === own.join(), s.past(m.id).has(at(s.heads(o), 0))]).toEqual([3, undefined, undefined, 2, true, false]);
    const to = w.get(at(doors.filter((x) => (w.get(x, 'leads-to') as { readonly universe: string }).universe === 'Other'), 0), 'leads-to') as { readonly universe: string; readonly keeper: string };
    expect([through(s, to), through(s, { ...to, keeper: mal.pub }), through(s, { ...to, universe: 'Nowhere' })]).toEqual([o, null, null]);
    const k = carry(s, ann, o, u, { entity: 'tower' });
    expect([viewOf(s, u).of('tower', 'name').length, k.links?.some((l) => l.rel === 'reuses' && l.to === o), causeOf(s, k).cause]).toEqual([1, true, 'love']);
    expect(() => carry(s, ann, o, u, { entity: 'tower' })).toThrow(Refusal);
    expect(loom(s).strands.find((x) => x.u === u)?.joins.map((j) => j.kind)).toEqual(['contact', 'carry']);
    contact(s, ann, u, o, { same: [['mill', 'dock']] });
    expect(viewOf(s, u).of('dock').length).toBe(viewOf(s, u).of('mill').length);
  });
  it('a clean copy holds what stands and nothing that was taken back', () => {
    const { s, u, c } = two();
    say(s, ann, u, [{ op: 'unsay', over: [`${c.id}/4`] }, S('mill', 'name', 'Secret'), { op: 'law', law: { k: 'one', p: 'tag' } }]);
    const secret = at(viewOf(s, u).of('mill', 'name'), 0); say(s, ann, u, [{ op: 'unsay', over: secret.dots }, S('mill', 'stuff', 'ash')]);
    const v = viewOf(s, u); say(s, ann, u, settle(v, at(v.open, 0), 'stand', {}));
    const q = clean(s, bo, u, 'Vale anew').id;
    expect([viewOf(s, q).hash === viewOf(s, u).hash, compare(s, q, u).same]).toEqual([true, true]);
    expect(JSON.stringify(s.bundle([q]))).not.toContain('Secret');
    // Asked for again it is the same copy, until somebody has said something in it.
    expect(clean(s, bo, u, 'Vale anew').id).toBe(q); say(s, bo, q, [S('mill', 'name', 'Bo’s')]); const n = clean(s, bo, u, 'Vale anew').id; expect([n === q, viewOf(s, n).hash === viewOf(s, u).hash]).toEqual([false, true]);
  });
});

// ── worlds as data ──────────────────────────────────────────────────────────────────────

const packFile = (name: string): Pack => JSON.parse(readFileSync(new URL(`../packs/${name}.json`, import.meta.url), 'utf8')) as Pack;
const small = (): Pack => ({
  pack: 1, id: 'small', title: 'Small', inversion: 'It is small.', credit: 'Nobody', license: 'CC0-1.0', voices: ['Ann of the pack', 'Bo of the pack'], open: { universe: 'root', place: 'quay' },
  universes: [
    { id: 'root', name: 'Small', why: 'To try it.', how: 'root', keeper: 'Ann of the pack', commits: [
      { by: 'Ann of the pack', note: 'It begins.', ops: [{ tag: 'firm', s: WORLD, p: 'firm', o: 1, axiom: true }, { s: 'quay', p: 'kind', o: 'place' }, { s: 'quay', p: 'start', o: [0, 0] }, { s: 'pell', p: 'kind', o: 'person' }, { s: 'mill', p: 'kind', o: 'site' }, { s: 'mill', p: 'within', o: { ref: 'quay' } }, { s: 'mill', p: 'form', o: 'house' }, { tag: 'oak', s: 'mill', p: 'stuff', o: 'oak' }, { s: 'mill', p: 'vouched', o: { ref: 'pell' }, because: ['#oak'] }] },
      { by: 'Bo of the pack', note: 'Not so.', ops: [{ tag: 'ash', s: 'mill', p: 'stuff', o: 'ash' }] },
      { by: 'Ann of the pack', note: 'A door.', ops: [{ op: 'hold', dots: ['#oak', '#ash'] }, { s: 'door', p: 'kind', o: 'site' }, { s: 'door', p: 'form', o: 'rift' }, { s: 'door', p: 'within', o: { ref: 'quay' } }, { s: 'door', p: 'leads-to', o: { universe: 'Small and light', keeper: 'Bo of the pack', place: 'quay' } }] },
    ] },
    { id: 'light', name: 'Small and light', why: 'Without the rule.', how: 'fork', from: ['root@1'], keeper: 'Bo of the pack', commits: [{ by: 'Bo of the pack', note: 'Lighter.', ops: [{ tag: 'nofirm', s: WORLD, p: 'firm', o: 0, axiom: true, over: ['#firm'], ratify: 'light' }] }] },
    { id: 'both', name: 'Small, both ways', why: 'To see.', how: 'converge', from: ['root', 'light'], keeper: 'Ann of the pack', commits: [] },
  ],
});

describe('packs', () => {
  it('a list of more parts than are read is not read at all, so that nothing past the last of them is lost in silence', () => {
    const conds = (n: number): Val[] => Array.from({ length: n }, (_, i) => ['mill', 'state', `s${i}`]), then = (n: number): Val[] => Array.from({ length: n }, (_, i) => ({ set: ['mill', 'state', `s${i}`] }));
    expect([readConds(conds(LONGEST))?.length, readConds(conds(LONGEST + 1)), readEffects(then(LONGEST))?.length, readEffects(then(LONGEST + 1))]).toEqual([LONGEST, null, LONGEST, null]);
  });
  it('a pack that is read a little at a time is the same as one read at once, and nothing of it is there before its end', () => {
    const a = new Store(), b = new Store(), all = loading(a, small()); let n = 0, x = all.next(); for (; !x.done; x = all.next()) { n++; expect([a.commits.size, a.charters.size]).toEqual([b.commits.size, 0]); }
    expect(n).toBe(small().universes.reduce((m, u) => m + u.commits.length, 0));
    const one = x.value, two = loadPack(b, small()); expect([[...one.universes], one.open, a.commits.size]).toEqual([[...two.universes], two.open, b.commits.size]); expect(viewOf(a, one.open.u).hash).toBe(viewOf(b, two.open.u).hash);
  });
  it('the same pack is the same universes on every machine, and taking it in twice changes nothing', () => {
    const a = new Store(), b = new Store(), p = small(), one = loadPack(a, p), two = loadPack(b, small()), size = a.commits.size, heads = [...one.universes.values()].map((u) => a.heads(u).join());
    expect([...one.universes]).toEqual([...two.universes]);
    expect([...one.universes.values()].map((u) => viewOf(b, u).hash)).toEqual([...one.universes.values()].map((u) => viewOf(a, u).hash));
    loadPack(a, p); a.ingest(b.bundle([...two.universes.values()]));
    expect([a.commits.size, a.charters.size, [...one.universes.values()].map((u) => a.heads(u).join()).join('|')]).toEqual([size, 3, heads.join('|')]);
    const [root, light, both] = [...one.universes.values()].map((u) => viewOf(a, u)) as [View, View, View];
    expect([root.of(WORLD, 'firm').map((f) => f.o), light.of(WORLD, 'firm').map((f) => f.o), kinds(root), light.of('mill', 'stuff').length, light.asks.length]).toEqual([[1], [0], 'clash*', 1, 0]);
    // It comes from both, and one of the two had already overturned it when they met.
    expect([both.of(WORLD, 'firm').map((f) => f.o), both.open.length]).toEqual([[0], 0]);
    expect([one.open.u, one.open.place, one.open.as]).toEqual([one.universes.get('root'), 'quay', null]);
    expect(through(a, root.of('door', 'leads-to')[0]?.o as { readonly universe: string; readonly keeper: string })).toBe(one.universes.get('light'));
    // Its keys are public, so nobody moves it, and anyone can branch from it.
    const u = one.universes.get('root') as UniverseId, k = voice('Ann of the pack');
    expect(() => say(a, k, u, [S('x', 'name', 'X')])).toThrow(Refusal);
    expect(a.ingest({ heads: [makeHead({ u, heads: [G], seq: 99 }, k)] }).refused.length).toBe(1);
    expect(viewOf(a, fork(a, bo, u, { name: 'mine', salt: 'm' }).id).hash).toBe(root.hash);
    // Another edition is another universe.
    expect(loadPack(a, { ...small(), title: 'Small, revised' }).universes.get('root')).not.toBe(u);
  });
  it('what a pack says later goes on from what came out: every id stays, and so does every past that somebody has built on', () => {
    const more = (later: NonNullable<Pack['later']>): Pack => ({ ...small(), later }), by1 = 'Bo of the pack', grown = more([{ universe: 'root', commits: [{ by: by1, note: 'It was elm.', ops: [{ s: 'mill', p: 'stuff', o: 'elm', over: ['mill stuff'] }] }, { by: 'Ann of the pack', note: 'So it was.', ops: [{ s: 'pell', p: 'name', o: 'Pell', because: ['#oak'] }] }] }]);
    const a = new Store(), was = loadPack(a, small()), root = was.universes.get('root') as UniverseId, heads = a.heads(root), mine = fork(a, bo, root, { name: 'mine', salt: 'm' }).id, before = viewOf(a, mine).hash, others = ['light', 'both'].map((id) => a.heads(was.universes.get(id) as UniverseId).join()), stuff = (u: UniverseId): readonly Val[] => viewOf(a, u).of('mill', 'stuff').map((f) => f.o);
    expect(new Set(stuff(root))).toEqual(new Set(['oak', 'ash'])); const now = loadPack(a, grown);
    // The same universes, gone on, and nothing that came from them has moved. `over` found both of what it goes over by what they are said of.
    expect([...now.universes]).toEqual([...was.universes]); expect(stuff(root)).toEqual(['elm']); expect(a.heads(root)).not.toEqual(heads); expect(viewOf(a, mine).hash).toBe(before); expect(['light', 'both'].map((id) => a.heads(was.universes.get(id) as UniverseId).join())).toEqual(others);
    // An earlier printing does not take it back. Nobody but the pack moves it: what comes from others leaves it where it was, and the later printing brings it to the same.
    loadPack(a, small()); expect(stuff(root)).toEqual(['elm']); const b = new Store(); loadPack(b, small()); b.ingest(a.bundle([root])); expect(b.heads(root)).toEqual(heads); loadPack(b, grown); expect(viewOf(b, root).hash).toBe(viewOf(a, root).hash); expect(checkPack(grown).filter((n) => n.grave)).toEqual([]);
    for (const [what, later] of [[/later in nowhere/, [{ universe: 'nowhere', commits: [] }]], [/mill colour/, [{ universe: 'root', commits: [{ by: by1, note: 'x', ops: [{ s: 'mill', p: 'stuff', o: 'elm', over: ['mill colour'] }] }] }]], [/later/, [{ universe: 'root' }]]] as const) { const s = new Store(); expect(() => loadPack(s, more(later as never)), String(what)).toThrow(what); expect([s.commits.size, s.charters.size]).toEqual([0, 0]); }
  });
  it('the worlds that come with it are the universes they were when they came out, since people have walks in them', () => {
    const ids = ['vouchsafe', 'latterlight', 'ashenmere'].map((n) => loadPack(new Store(), packFile(n)).open.u.slice(0, 16)); expect(ids).toEqual(['566c2a096a51c5d6', '0ac9865b64ff7153', 'e4dcd78ce025d443']);
  });
  it('a universe written out and read in again reads the same', () => {
    const s = new Store(), l = loadPack(s, small());
    for (const u of l.universes.values()) { const p = packOf(s, u), t = new Store(), v = viewOf(t, loadPack(t, JSON.parse(JSON.stringify(p)) as Pack).open.u); expect([v.hash, checkPack(p).filter((n) => n.grave)]).toEqual([viewOf(s, u).hash, []]); }
  });
  it('a pack that is wrong says where, and leaves nothing behind', () => {
    const wrong = (change: (p: { universes: { commits: { ops: Record<string, unknown>[]; by: string }[]; from?: string[]; keeper: string }[]; open: Record<string, unknown> }) => void): Pack => { const p = JSON.parse(JSON.stringify(small())) as Pack; change(p as never); return p; };
    const cases: readonly (readonly [RegExp, Pack])[] = [
      [/Small.*commit 1.*op 1.*#nope/s, wrong((p) => { Object.assign(p.universes[0]?.commits[0]?.ops[0] ?? {}, { because: ['#nope'] }); })],
      [/voices/, wrong((p) => { Object.assign(p.universes[0]?.commits[1] ?? {}, { by: 'Nobody' }); })],
      [/commits/, wrong((p) => { Object.assign(p.universes[1] ?? {}, { from: ['root@9'] }); })],
      [/earlier|before it/, wrong((p) => { Object.assign(p.universes[1] ?? {}, { from: ['both'] }); })],
      [/op 2/, wrong((p) => { Object.assign(p.universes[0]?.commits[0]?.ops[1] ?? {}, { s: 'The Quay' }); })],
      [/opens in/, wrong((p) => { p.open['universe'] = 'elsewhere'; })],
      [/pack: 1/, { ...small(), pack: 2 } as unknown as Pack],
      [/name of the universe/, wrong((p) => { Object.assign(p.universes[1] ?? {}, { name: 'x'.repeat(200) }); })],
      [/commit 1.*op 9.*list of tags/, wrong((p) => { Object.assign(p.universes[0]?.commits[0]?.ops[8] ?? {}, { because: '#oak' }); })],
      [/does not come from/, wrong((p) => { p.universes[1]?.commits[0]?.ops.push({ s: 'mill', p: 'stuff', o: 'tin', over: ['#ash'] }); })],
    ];
    for (const [what, p] of cases) {
      const s = new Store();
      let said = ''; try { loadPack(s, p); } catch (e) { expect(e).toBeInstanceOf(Refusal); said = `${(e as Refusal).message} ${(e as Refusal).next}`; }
      expect(said).toMatch(what);
      expect([s.commits.size, s.charters.size]).toEqual([0, 0]);
      expect(checkPack(p).some((n) => n.grave && what.test(`${n.where}: ${n.says}`)), String(what)).toBe(true);
    }
  });
  it('whatever is wrong with a pack, it is turned away in words, and the editor has seen it too', () => {
    const junk: readonly unknown[] = [null, 0, -1, 1.5, '', 'x', '#', '#oak', [], {}, [null], [[]], { ref: 1 }, { ref: 'x' }, true, 'root@99', 'x'.repeat(9000), Number.NaN];
    let turned = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = rng(seed), p = JSON.parse(JSON.stringify(small())) as Record<string, unknown>, spots: (readonly [Record<string, unknown>, string])[] = [], walk = (o: unknown): void => { if (typeof o === 'object' && o !== null) for (const k of Object.keys(o)) { spots.push([o as Record<string, unknown>, k]); walk((o as Record<string, unknown>)[k]); } };
      walk(p);
      const [o, k] = at(spots, Math.floor(r() * spots.length)); if (r() < .2) Reflect.deleteProperty(o, k); else o[k] = junk[Math.floor(r() * junk.length)];
      const grave = checkPack(p as unknown as Pack).some((n) => n.grave);
      try { loadPack(new Store(), p as unknown as Pack); } catch (e) { turned++; expect([seed, e instanceof Refusal, grave]).toEqual([seed, true, true]); }
    }
    expect(turned).toBeGreaterThan(25);
  });
  it('an editor sends back what would not work in play', () => {
    expect(checkPack(small()).filter((n) => n.grave)).toEqual([]);
    const p = JSON.parse(JSON.stringify(small())) as Pack, add = (s: string, ps: Readonly<Record<string, unknown>>): void => { for (const [k, o] of Object.entries(ps)) (p.universes[0]?.commits[2]?.ops as unknown[]).push({ s, p: k, o }); };
    add('hut', { kind: 'site', form: 'gazebo', within: { ref: 'quay' }, says: 'By [[the-lake]].' }); add('far', { kind: 'site', form: 'wall', within: { ref: 'quay' }, at: [900, 0] }); add('lost', { kind: 'site', form: 'rift', within: { ref: 'quay' } });
    add('yard', { kind: 'place' }); add('cart', { kind: 'thing', within: { ref: 'yard' } }); add('hum', { kind: 'deed', name: 'Hum' }); add('cheat', { kind: 'deed', costs: [{ gone: '?it' }], does: [{ any: [{ world: 'vouch' }] }] });
    add('feud', { kind: 'thread', step: { at: 1 }, stakes: 'everything' }); add('odd', { kind: 'person', born: 'long ago', 'shoe-size': 9 }); add('gap', { kind: 'person', lives: { ref: 'nowhere' } });
    add('riddle', { kind: 'thread', step: [{ text: 'Guess.', done: { all: [['?me', 'did', 'hum']] } }] });
    const said = checkPack(p).map((n) => `${n.grave ? '!' : '.'} ${n.where}: ${n.says}`);
    for (const x of [/! .*riddle.*step 1.*not a pattern/, /! .*hut.*gazebo/, /\. .*hut.*the-lake/, /! .*far.*outside/, /! .*lost.*rift/, /! .*yard.*arrive/, /! .*hum.*costs nothing/, /! .*cheat.*engine/, /! .*feud.*after/, /! .*odd.*born.*number/, /\. .*shoe-size/, /\. .*gap.*nowhere/, /\. .*far.*0 names/]) expect(said.some((n) => x.test(n)), `${String(x)} in\n${said.join('\n')}`).toBe(true);
    expect(said.join(' ')).not.toMatch(/undefined|\[object|[0-9a-f]{16}/);
  });
});

// ── a world written before this engine was ──────────────────────────────────────────────

describe('Ashenmere, which was forked and merged by hand before there was anything to do it with', () => {
  /** Its first twenty moments: id, what each came from, how. e: carries on from, f: forks, m: merges. */
  const MOMENTS = '1 r; 2 e 1; 3 e 1; 4 e 1; 5 e 2; 6 m 2 3; 7 e 6; 8 f 1; 9 e 8; 10 e 8; 11 m 2 9; 12 e 11; 13 f 11; 14 e 6; 15 m 4 9 12; 16 m 13 14; 17 e 15; 18 m 16 17 7; 19 e 4; 20 e 8';
  /** Every claim that takes part in a contradiction somebody found in it by reading: tag, moment, claim. A rule and what breaks it are about one thing. */
  const CLAIMS: readonly (readonly [string, number, Say | Law])[] = [
    ['f1', 1, S(WORLD, 'memory-medium', 'fire', { axiom: true })], ['f42', 8, S(WORLD, 'memory-medium', 'pressure', { axiom: true })], ['f16', 2, S('fire-speech', 'can-lie', false, { axiom: true })], ['f68', 13, S('fire-speech', 'can-lie', true, { axiom: true })],
    ['f26', 4, S('lib-l7', 'entered', false)], ['f77', 18, S('lib-l7', 'entered', true)], ['f28', 5, S('flame-grammar', 'tiles-missing', 7)], ['f76', 18, S('flame-grammar', 'tiles-missing', 0)],
    ['f45', 8, S('deep-crystal', 'min-depth', 300)], ['f51', 10, S('deep-crystal', 'min-depth', 0)], ['f57', 12, S('glassburner', 'exists', true)], ['f67', 13, S('glassburner', 'exists', false)], ['f75', 18, S('glassburner', 'exists', true)],
    ['f62', 15, S('deep-catalog', 'covers-levels', 5)], ['f66', 17, S('deep-catalog', 'covers-levels', 6)], ['f65', 17, S('unburnable-word', 'responds-to', 'nothing')], ['f74', 18, S('unburnable-word', 'responds-to', 'silent flame')],
    ['f29', 5, { k: 'never', a: ['shows', 'green'], b: ['shows', 'black'], why: 'The tiles will not fit.' }], ['f40-', 19, S('woven-text', 'shows', 'green')], ['f40', 19, S('woven-text', 'shows', 'black')],
    ['f43', 8, { k: 'never', a: ['stands-in', 'glassdeep'], b: ['surface', 'ash-text walls'], why: 'There is no land there, and water dissolves ash.' }], ['f53-', 20, S('ash-fields', 'stands-in', 'glassdeep')], ['f53', 20, S('ash-fields', 'surface', 'ash-text walls')],
    ['f17', 2, { k: 'never', a: ['speaks-by', 'fire-speech'], b: ['leaves-ash-text', false], why: 'Whatever is said in fire is left in ash.' }], ['f37-', 14, S('first-speaker', 'speaks-by', 'fire-speech')], ['f37', 14, S('first-speaker', 'leaves-ash-text', false)],
  ];
  /** The twelve that a reader found, and what each turned out to be. */
  const FOUND = [
    ['f1', 'f42', 'licensed by a fork'], ['f16', 'f68', 'licensed by a fork'], ['f26', 'f77', 'superseded at a merge'], ['f28', 'f76', 'branches that differ'], ['f45', 'f51', 'a slip'], ['f57', 'f67', 'a conflict at the merge 18'], ['f62', 'f66', 'a slip'], ['f65', 'f74', 'superseded at a merge'],
    ['f67', 'f75', 'superseded at a merge'], ['f29', 'f40', 'branches that differ'], ['f43', 'f53', 'a slip'], ['f17', 'f37', 'a slip'],
  ] as const;

  it('the twelve contradictions a reader found are found again, and each is what the reader said it was', () => {
    const s = blank(), node = new Map<number, Hex>(), dot = new Map<string, Dot>(), how = new Map<number, string>(), from = new Map<number, readonly number[]>();
    const g = put(s, [G], 'the first author', ['memory-medium', 'can-lie', 'entered', 'tiles-missing', 'min-depth', 'exists', 'covers-levels', 'responds-to', 'leaves-ash-text'].map((p): Op => ({ op: 'law', law: { k: 'one', p } })));
    for (const line of MOMENTS.split('; ')) {
      const [n = '', kind = '', ...up] = line.split(' '), id = Number(n), parents = up.map(Number), heads = join(s, [g], parents.map((x) => node.get(x) as Hex)), v = view(s, heads), here = CLAIMS.filter((c) => c[1] === id);
      // Whoever forks or merges says what they say over what was there. Whoever only carries on was meant to agree with it.
      const ops = here.map(([, , c]): Op => { if (!('op' in c)) return { op: 'law', law: c }; const old = kind === 'e' || c.p === 'shows' ? [] : v.of(c.s, c.p).flatMap((f) => f.dots); return old.length > 0 ? { ...c, over: old } : c; });
      const commit = put(s, heads, 'the first author', ops, { note: `moment ${n}` });
      node.set(id, commit); how.set(id, kind); from.set(id, parents); here.forEach((c, i) => dot.set(c[0], `${commit}/${i}`));
    }
    const moment = (tag: string): number => at(CLAIMS.filter((c) => c[0] === tag), 0)[1], inPast = (a: number, b: number): boolean => s.before(node.get(a) as Hex, node.get(b) as Hex), all = view(s, [...node.values()]);
    /** Whether they are at odds in a view: as two answers, or as a rule and what breaks it. */
    const atOdds = (v: View, a: string, b: string): boolean => {
      const x = dot.get(a) as Dot, y = dot.get(b) as Dot, l = at(CLAIMS.filter((c) => c[0] === a), 0)[2];
      return v.open.some((p) => p.dots.includes(y) && ('op' in l ? p.dots.includes(x) : p.kind === 'rule' && p.says.includes((l as { readonly why: string }).why)));
    };
    const cls = (a: string, b: string): string => {
      const [first, then] = inPast(moment(a), moment(b)) ? [a, b] : [b, a];
      if (inPast(moment(first), moment(then))) {
        const o = s.commits.get((dot.get(then) as Dot).slice(0, 64))?.ops[Number((dot.get(then) as Dot).slice(65))];
        if (o?.op === 'say' && o.over?.includes(dot.get(first) as Dot)) return how.get(moment(then)) === 'f' ? 'licensed by a fork' : 'superseded at a merge';
        return atOdds(view(s, [node.get(moment(then)) as Hex]), a, b) ? 'a slip' : 'nothing';
      }
      const meets = [...from].filter(([n, up]) => how.get(n) === 'm' && [a, b].every((t) => inPast(moment(t), n)) && !up.some((p) => [a, b].every((t) => inPast(moment(t), p)))).map(([n]) => n);
      const met = meets.filter((n) => atOdds(view(s, join(s, (from.get(n) ?? []).map((x) => node.get(x) as Hex))), a, b));
      return met.length > 0 ? `a conflict at the merge ${met.join()}` : atOdds(all, a, b) ? 'branches that differ' : 'nothing';
    };
    expect(FOUND.map(([a, b]) => [a, b, cls(a, b)])).toEqual(FOUND.map((x) => [...x]));
    // Seven of the twelve were answered by somebody. The rest are open when everything is read together, and nothing else is.
    expect(all.paradoxes.filter((p) => !p.soft).length).toBe(FOUND.filter(([a, b]) => atOdds(all, a, b)).length);
  });

  it('as a pack it shows the same, and each of its universes reads as it was written', () => {
    const p = packFile('ashenmere'), s = new Store(), l = loadPack(s, p), views = [...l.universes].map(([id, u]) => [id, viewOf(s, u)] as const), said = new Map<string, Say>();
    for (const u of p.universes) for (const c of u.commits) for (const o of c.ops) if ('tag' in o && o.tag !== undefined && 's' in o) said.set(o.tag, { ...o, op: 'say' } as Say);
    const claim = (tag: string): Say => { const o = said.get(tag); if (!o) throw new Error(`the pack has no ${tag}`); return o; }, held = (v: View, o: Say): boolean => v.of(o.s, o.p).some((f) => f.in === undefined && canonical(f.o) === canonical(o.o));
    // Answered: no universe holds both, unless each in a telling of its own, and some universe holds each.
    for (const [a, b] of [['f1', 'f42'], ['f16', 'f68'], ['f26', 'f77'], ['f65', 'f74'], ['f67', 'f75'], ['f57', 'f67']] as const) {
      expect([a, b, views.filter(([, v]) => held(v, claim(a)) && held(v, claim(b))).map(([id]) => id)]).toEqual([a, b, []]);
      for (const t of [a, b]) expect([t, views.some(([, v]) => held(v, claim(t)))]).toEqual([t, true]);
    }
    // Slips, and two branches that differ: open, or let stand on purpose, in some universe.
    for (const [a, b] of [['f28', 'f76'], ['f45', 'f51'], ['f62', 'f66'], ['f29', 'f40']] as const) {
      expect([a, b, views.some(([, v]) => v.paradoxes.some((q) => !q.soft && [a, b].every((t) => q.facts.some((k) => { const f = v.fact(k); return f?.p === claim(t).p && canonical(f.o) === canonical(claim(t).o); }))))]).toEqual([a, b, true]);
    }
    for (const t of ['f37', 'f53']) expect([t, views.some(([, v]) => v.open.some((q) => q.kind === 'rule' && q.facts.some((k) => v.fact(k)?.p === claim(t).p)))]).toEqual([t, true]);
    expect(views.flatMap(([id, v]) => v.asks.map((x) => `${id}: ${x.says}`))).toEqual([]);
  });
  it('every pack that ships can be read, and an editor finds nothing grave in it', () => {
    for (const name of ['vouchsafe', 'latterlight', 'ashenmere']) {
      const p = packFile(name), s = new Store(), l = loadPack(s, p);
      expect([name, checkPack(p).filter((n) => n.grave)]).toEqual([name, []]);
      const v = viewOf(s, l.open.u);
      expect([name, worldOf(v, canon(s, v)).get(l.open.place, 'kind')]).toEqual([name, 'place']);
    }
  });
});

describe('fast enough to call on every edit', () => {
  it('five thousand facts in five hundred commits', () => {
    const s = blank(), r = rng(7), P = ['kind', 'name', 'says', 'form', 'stuff', 'at', 'size', 'born', 'died', 'within', 'vouched', 'wants'], dots: Dot[] = [], n = (k: number): number => Math.floor(r() * k);
    let h = G;
    for (let c = 0; c < 500; c++) {
      const ops = Array.from({ length: 10 }, (_, i): Op => { const x = c * 10 + i, p = at(P, x % 12); return S(`e${Math.floor(x / 12)}`, p, p === 'within' || p === 'vouched' ? ref(`e${n(Math.floor(x / 12) + 1)}`) : p === 'born' ? n(500) : p === 'died' ? 500 + n(500) : p === 'at' ? [n(50), n(50)] : `${p} ${x}`, dots.length > 0 && n(3) === 0 ? { because: [at(dots, n(dots.length))] } : {}); });
      h = put(s, [h], `a${n(20)}`, ops); ops.forEach((_, i) => dots.push(`${h}/${i}`));
    }
    view(s, [h]);
    const took: number[] = [];
    for (let i = 0; i < 15; i++) { h = put(s, [h], 'a1', [S(`e${n(400)}`, 'says', `x${i}`)]); took.push(cost(() => view(s, [h]))); const v = view(s, [h]); expect(v.facts.length).toBeGreaterThanOrEqual(5000); }
    // The least of fifteen is what it costs: a third of a yard.
    expect(Math.min(...took), 'yards').toBeLessThan(3);
    expect(view(s, [h]), 'read once, it is there').toBe(view(s, [h]));
  });
  it('a history made to be slow is not: long quarrels, and crowds against crowds', () => {
    const n = 1500, spans = (p: string, o: (i: number) => Val, x = 'p'): Op[] => Array.from({ length: n }, (_, i) => S(x, p, o(i), { t: [i, 9000 + i] })), all = (s: Store, h: readonly Hex[]): View => { const v = view(s, h), c = canon(s, v); expect(readings(v, c).others.length).toBeGreaterThanOrEqual(0); worldOf(v, c, { year: 700 }); for (const p of v.open.slice(0, 20)) waysToSettle(v, p); return v; };
    const cases: readonly (readonly [string, (s: Store) => Hex, number])[] = [
      ['one saying taken back and rewritten in turn, all in one line', (s) => { const a = put(s, [G], 'a', [S('b', 'called', 'x')]); let h = a; for (let i = 0; i < n; i++) h = put(s, [h], 'm', [i % 2 ? { op: 'unsay', over: [`${a}/0`] } : S('b', 'called', `y${i}`, { over: [`${a}/0`] })]); return h; }, 0],
      ['every birth of a parent after every birth of a child, along every link', (s) => put(s, [put(s, [put(s, [G], 'm', spans('born', (i) => 5000 + i))], 'm', spans('born', (i) => i, 'c'))], 'm', spans('child-of', () => ref('p'), 'c')), 3],
      ['the same, and none of them after', (s) => put(s, [put(s, [put(s, [G], 'm', spans('born', (i) => i))], 'm', spans('born', (i) => 5000 + i, 'c'))], 'm', spans('child-of', () => ref('p'), 'c')), 2],
      ['two things kept apart, each said in as many ways', (s) => put(s, [put(s, [put(s, [G], 'k', [{ op: 'law', law: { k: 'never', a: ['tag', 1], b: ['mark', 1] } }])], 'm', spans('tag', () => 1))], 'm', spans('mark', () => 1)), 1],
      ['a heap of things in one space', (s) => put(s, [put(s, [G], 'k', [{ op: 'law', law: { k: 'solid', p: 'fills' } }])], 'm', Array.from({ length: n }, (_, i) => S(`b${i}`, 'fills', { box: [i, 0, 0, 9000 + i, 5, 5] }))), 1],
    ];
    for (const [what, make, open] of cases) { const s = blank(), h = make(s); let v: View | undefined; const took = cost(() => { v = all(s, [h]); }); expect([what, v?.open.length, took < 60 ? '' : took]).toEqual([what, open, '']); }
  });
  it('fifteen hundred separate disputes still have a best reading and some others', () => {
    const s = blank(), hs = ['a', 'b', 'c'].map((who) => put(s, [G], who, Array.from({ length: 1500 }, (_, i) => S(`e${i}`, 'stuff', who)))), read = (): readonly [View, ReturnType<typeof readings>] => { const v = view(s, hs); return [v, readings(v, canon(s, v))]; };
    expect(cost(read), 'yards').toBeLessThan(50); const [v, r] = read();
    expect([v.open.length, r.count, r.best.out.length, r.others.length]).toEqual([1500, 1e9, 3000, 64]);
  });
});
