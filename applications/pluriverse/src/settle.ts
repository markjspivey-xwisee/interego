/** Paradoxes: how each may be settled, and how to read a world while they are open. */
import { Refusal, by, canonical, short, uniq } from './bytes.js';
import type { Canon, Dot, Fact, Id, Op, Paradox, Pubkey, Reading, Say, SettleArg, Settling, Span, UniverseId, Val, View, World } from './types.js';
import { FORM, ID_SHAPE, LIMITS, UNFORMED, WORLD, isRef } from './vocab.js';
import { toWorld } from './ground.js';
import { factKey, holdsAt, inside, overlap } from './view.js';
import type { Inside } from './view.js';

/** Paradoxes in which each claim is one answer to the same question. In the others the claims are about different things that cannot all be so. */
const RIVALS: ReadonlySet<Paradox['kind']> = new Set(['clash', 'axiom', 'denial']);
type Changes = { readonly [K in 's' | 'o' | 't' | 'in' | 'over' | 'because' | 'axiom']?: Say[K] | undefined };
const parts = <T>(xs: readonly T[], n: number): (readonly T[])[] => { const out: (readonly T[])[] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const PER = LIMITS.over;

/**
 * The ops that settle a paradox. Every strategy only says more: nothing is erased. choose says the winner again OVER every side.
 * braid: the second account becomes an entity of its own and says again, for the new id, everything the accounts did not differ on (kind, form, stuff,
 * size, within) and every claim whose `because` rests on that account, names given to it included. After it both are whole bodies. The first keeps its id and its name, so whatever speaks of it
 * goes on meaning that one; `side` says which account that is. The second is called what `name` says, or what its account was called, or the other of the two, and is also called what the first
 * is. Where the accounts agreed about where it stands, it stands clear of the first; where somebody who stands behind one account has their own telling of where, that one stands there.
 *
 * Where the claims are not rival answers but three or more things that cannot all be so, choose names with `side` the one that gives way.
 */
export function settle(view: View, p: Paradox, how: Settling, arg: SettleArg, u?: UniverseId): Op[] {
  const v = inside(view), fs = p.facts.map((k) => {
    const f = view.fact(k);
    if (!f) throw new Refusal('moved-on', 'That paradox is not here any more.', 'Look at the world again: somebody may have settled it already.');
    return f;
  });
  const home = u ?? (view.u === '*' ? undefined : view.u), dots = uniq(fs.length > 0 ? fs.flatMap((f) => f.dots) : p.dots);
  const pick = (n: number, what = 'side'): number => {
    const i = arg.side ?? 0;
    if (!Number.isInteger(i) || i < 0 || i >= n) throw new Refusal('no-such-side', `There is no ${what} ${String(arg.side)} here.`, `Choose one from 0 to ${n - 1}.`);
    return i;
  };
  const founding = (over: readonly Dot[]): { readonly ratify?: UniverseId } => (home !== undefined && fs.some((f) => f.axiom && f.dots.some((d) => over.includes(d))) ? { ratify: home } : {});
  /** Says a claim over some sayings, in as many ops as it takes to name them all. */
  const over = (say: Say, all: readonly Dot[]): Op[] => (all.length === 0 ? [say] : parts(uniq(all), PER).map((d) => ({ ...say, over: d, ...founding(d) })));
  const unsay = (all: readonly Dot[]): Op[] => parts(uniq(all), PER).map((d) => ({ op: 'unsay', over: d, ...founding(d) }));
  const ops = ((): Op[] => {
    switch (how) {
      case 'choose': return choose();
      case 'stand': {
        // What is kept is what was said, whoever says it again: one saying of each claim names it.
        const kept = dots.length <= PER ? dots : fs.map((f) => f.dots[0] as Dot);
        if (kept.length > PER) throw new Refusal('too-many-sides', `There are ${kept.length} sides, and one word can let ${PER} stand.`, 'Choose one, or give a new account.');
        return [{ op: 'hold', dots: uniq(kept), ...(arg.why !== undefined ? { why: arg.why } : {}) }];
      }
      case 'retcon': return retcon();
      case 'bridge': return bridge();
      case 'braid': return braid();
    }
  })();
  if (ops.length > LIMITS.ops) throw new Refusal('too-many-sides', `Settling it that way would take ${ops.length} sayings, and one commit holds ${LIMITS.ops}.`, 'Choose one side, or give a new account.');
  return ops;

  /** What replaces an account also comes of it. */
  function retold(ops: readonly Op[]): Op[] { return ops.map((o) => (o.op === 'say' && o.over ? { ...o, because: o.over } : o)); }

  function choose(): Op[] {
    if (p.kind === 'dangling') throw new Refusal('nothing-to-choose', 'Nothing is at odds here: something is named and not described.', 'Describe it.');
    if (p.kind === 'hollow') {
      const lost = v.erased.get(p.id) ?? [], x = lost[pick(lost.length, 'answer')] as Say;
      // Those who took it out did not take this out: it is said anew, and rests on nothing that is gone.
      return [{ op: 'say', s: x.s, p: x.p, o: x.o, ...(x.t ? { t: x.t } : {}), ...(x.in !== undefined ? { in: x.in } : {}), ...(x.m !== undefined && x.m !== 'Asserted' ? { m: x.m } : {}) }];
    }
    if (p.kind === 'ghost' || p.kind === 'unfounded') return pick(2) === 1 ? unsay(dots) : fs.flatMap((f) => over(again(v, f, p.kind === 'unfounded' ? { because: undefined } : {}), f.dots));
    if (fs.length === 1) { pick(1); return unsay(dots); }
    const i = pick(fs.length), one = fs[i] as Fact;
    if (!RIVALS.has(p.kind)) {
      if (fs.length === 2) return over(again(v, one), dots);
      // Everything else about the question that gives way goes with it; then whatever is still in the way.
      const out = new Set(fs.filter((f) => f === one || (p.kind !== 'cycle' && f.s === one.s && f.p === one.p)).map((f) => f.k));
      const left = (): string | undefined => v.apart(p, new Set(p.facts.filter((k) => !out.has(k))), 1)[0]?.[0];
      for (let k = left(); k !== undefined; k = left()) out.add(k);
      return fs.filter((f) => !out.has(f.k)).flatMap((f, n) => over(again(v, f), n === 0 ? [...f.dots, ...fs.filter((x) => out.has(x.k)).flatMap((x) => x.dots)] : f.dots));
    }
    const win = over(again(v, one), dots);
    if (always(one.t)) return win;
    // The others were not contradicted about the years the winner says nothing of. What two of them would then dispute is not kept.
    const rest = fs.filter((f) => f !== one).flatMap((f) => outside(f.t, one.t).map((t) => ({ f, t })));
    const kept = rest.filter((a) => !rest.some((b) => b !== a && (v.valueOf(b.f) !== v.valueOf(a.f) || b.f.m !== a.f.m) && overlap(a.t, b.t)));
    const said = new Set<string>();
    return [...win, ...kept.flatMap(({ f, t }): Op[] => { const o = again(v, f, { t, axiom: undefined }), k = factKey(o); if (said.has(k)) return []; said.add(k); return [o]; })];
  }

  function retcon(): Op[] {
    if (arg.o === undefined) throw new Refusal('needs-words', 'A new account has to say something.', 'Say what is now so.');
    const lost = v.erased.get(p.id)?.[0];
    if (p.kind === 'hollow' && lost) return retold(over({ op: 'say', s: lost.s, p: lost.p, o: arg.o, ...(lost.in !== undefined ? { in: lost.in } : {}) }, dots));
    const at = RIVALS.has(p.kind) ? 0 : pick(fs.length), one = fs[at];
    if (!one || p.soft) throw new Refusal('nothing-to-rewrite', 'There is no single question here to give another answer to.', 'Choose, or let it stand.');
    const same = fs.filter((f) => f.s === one.s && f.p === one.p && f.in === one.in), all = uniq(same.flatMap((f) => f.dots));
    const t = hull(same.map((f) => f.t)), say: Say = { op: 'say', s: one.s, p: one.p, o: arg.o, ...(always(t) ? {} : { t }), ...(one.in !== undefined ? { in: one.in } : {}), ...(same.some((f) => f.axiom) ? { axiom: true } : {}) };
    return retold(over(say, all));
  }

  /** Claims that rest on an account, however far up, and which of their sayings do. */
  function resting(on: readonly Fact[], but: ReadonlySet<string>): { readonly f: Fact; readonly dots: readonly Dot[]; readonly why: readonly Dot[] }[] {
    const found = new Map<string, { readonly f: Fact; readonly dots: Dot[]; readonly why: Dot[] }>(), todo = [...on], done = new Set<string>();
    for (let g = todo.pop(); g; g = todo.pop()) {
      if (done.has(g.k)) continue;
      done.add(g.k);
      for (const [f, dot, why] of above().get(g.k) ?? []) {
        if (but.has(f.k)) continue;
        const had = found.get(f.k);
        if (had) { had.dots.push(dot); had.why.push(...why); } else found.set(f.k, { f, dots: [dot], why: [...why] });
        // Somebody who says it on other grounds says it still, and what rests on it rests on them.
        if (f.dots.every((d) => found.get(f.k)?.dots.includes(d))) todo.push(f);
      }
    }
    return [...found.values()].map((x) => ({ f: x.f, dots: uniq(x.dots), why: uniq(x.why) })).sort((a, b) => by(a.f.k, b.f.k));
  }
  function above(): ReadonlyMap<string, readonly (readonly [Fact, Dot, readonly Dot[]])[]> {
    const had = risers.get(view);
    if (had) return had;
    const m = new Map<string, [Fact, Dot, Dot[]][]>();
    for (const f of view.facts) if (f.because.length > 0) for (const dot of f.dots) {
      const o = v.store.commits.get(dot.slice(0, 64))?.ops[Number(dot.slice(65))], under = new Map<string, Dot[]>();
      for (const d of o?.op === 'say' ? o.because ?? [] : []) { const k = v.keyOf(d); if (k !== undefined && k !== f.k) { const l = under.get(k); if (l) l.push(d); else under.set(k, [d]); } }
      for (const [k, why] of under) { const l = m.get(k); if (l) l.push([f, dot, why]); else m.set(k, [[f, dot, why]]); }
    }
    risers.set(view, m);
    return m;
  }
  /** Says a claim again as part of an account that has moved: over the sayings that rested on it, and over what those rested on, so that it is not left resting on what has moved. */
  function follow(x: { readonly f: Fact; readonly dots: readonly Dot[]; readonly why: readonly Dot[] }, to: Changes): Op {
    const why = x.why.slice(0, PER - Math.min(x.dots.length, PER - 1));
    return again(v, x.f, { ...to, axiom: undefined, over: uniq([...x.dots.slice(0, PER - 1), ...why]).slice(0, PER), because: why });
  }

  function bridge(): Op[] {
    if (!RIVALS.has(p.kind)) throw new Refusal('not-two-answers', 'These are not two answers to one question.', 'Choose which gives way, or let it stand.');
    const scopes = arg.scopes ?? [];
    if (scopes.length !== fs.length) throw new Refusal('needs-scopes', `There are ${fs.length} accounts, so ${fs.length} tellings are needed; ${scopes.length} ${scopes.length === 1 ? 'was' : 'were'} given.`, 'Name in whose telling, or in which place, each one holds.');
    for (const s of scopes) if (!ID_SHAPE.test(s)) throw new Refusal('malformed', `${JSON.stringify(s).slice(0, 60)} is not a name an entry can have.`, 'Name an entry of this world.');
    const put = fs.map((f, i) => ({ f, in: v.find(scopes[i] as Id) }));
    if (put.some((a, i) => put.slice(i + 1).some((b) => a.in === b.in && (v.valueOf(a.f) !== v.valueOf(b.f) || a.f.m !== b.f.m) && overlap(a.f.t, b.f.t)))) throw new Refusal('same-scope', 'Two accounts that differ were given to one telling, and would still be at odds there.', 'Give each its own.');
    const mine = new Set(p.facts), said = new Set<string>();
    return put.flatMap(({ f, in: scope }) => [
      ...over(again(v, f, { in: scope }), f.dots),
      ...resting([f], mine).flatMap((x): Op[] => { if (said.has(x.f.k)) return []; said.add(x.f.k); return [follow(x, { in: x.f.in ?? scope })]; }),
    ]);
  }

  function braid(): Op[] {
    const first = fs[0];
    if (!first || !RIVALS.has(p.kind) || p.kind === 'denial') throw new Refusal('not-two-things', 'These are not two accounts of one thing.', 'Choose, or let it stand.');
    if (first.s === WORLD) throw new Refusal('one-world', 'There is only one of this world.', 'Fork it: then there are two.');
    // Everyone whose saying agrees is telling of the same one.
    const accounts = new Map<string, Fact[]>();
    for (const f of fs) { const k = v.valueOf(f), l = accounts.get(k); if (l) l.push(f); else accounts.set(k, [f]); }
    const chosen = arg.side === undefined ? undefined : v.valueOf(fs[pick(fs.length)] as Fact), [stays = [], ...others] = [...accounts].sort((a, b) => Number(b[0] === chosen) - Number(a[0] === chosen)).map((x) => x[1]), mine = new Set(p.facts), out: Op[] = [], gone = new Set<string>();
    out.push(...over(again(v, stays[0] ?? first), dots), ...stays.slice(1).map((f) => again(v, f, { axiom: undefined })));
    // Whatever else about it is disputed belongs to one account or the other when only one side's authors say it.
    const disputed = view.paradoxes.filter((q) => q.id !== p.id && !q.soft && RIVALS.has(q.kind) && q.about === first.s), elsewhere = new Set(disputed.flatMap((q) => q.facts));
    const authors = (l: readonly Fact[]): ReadonlySet<Pubkey> => new Set(l.flatMap((f) => f.who)), kept = authors(stays);
    // Whoever stands behind an account may have a telling of their own of where it is. That was the other one all along.
    const behind = [stays, ...others].map((l) => new Set([...resting(l, mine).flatMap((x) => (x.f.s === first.s && x.f.p === 'vouched' && isRef(x.f.o) ? [x.f.o.ref] : [])), ...l.flatMap((f) => (f.in === undefined ? [] : [f.in]))]));
    const spots = first.p === 'at' ? [] : view.of(first.s, 'at').filter((f) => f.m === 'Asserted' && !elsewhere.has(f.k)), agreed = spots.filter((f) => f.in === undefined), told1 = behind.map((b, i) => spots.find((f) => f.in !== undefined && b.has(f.in) && !behind.some((o, j) => j !== i && o.has(f.in as Id))));
    const [here] = told1; if (here) { out.push(...over(again(v, here, { in: undefined, axiom: undefined }), uniq([...here.dots, ...agreed.flatMap((f) => f.dots)]))); gone.add(here.k); }
    others.forEach((side, n) => {
      const there = told1[n + 1];
      const s = apartFrom(first.s, others.length > 1 ? String(n + 1) : ''), says = authors(side), moved = (x: Val): Val => rename(x, first.s, s);
      const own = resting(side, mine).filter((x) => !gone.has(x.f.k)), carried = new Set(own.map((x) => x.f.k));
      for (const f of side) out.push(...retold(over(again(v, f, { s, axiom: undefined }), f.dots)));
      const known = view.of(first.s, 'name').find((f) => f.m === 'Asserted' && f.in === undefined && typeof f.o === 'string'), told = own.find((x) => x.f.s === first.s && x.f.p === 'called' && x.f.m === 'Asserted' && x.f.in === undefined && typeof x.f.o === 'string');
      const named = first.p === 'name' || !known ? null : arg.name?.trim() || told?.f.o || `the ${ORDER[n] ?? 'other'} ${String(known.o).replace(/^(?:the|an?) /i, '')}`.slice(0, LIMITS.id);
      for (const x of own) { gone.add(x.f.k); if (named === null || x !== told) out.push(follow(x, { s: x.f.s === first.s ? s : x.f.s, o: moved(x.f.o) })); else out.push({ ...follow(x, { s, o: named }), p: 'name' } as Say); }
      if (named !== null && !told) out.push({ op: 'say', s, p: 'name', o: named });
      for (const q of disputed) {
        const theirs = q.facts.flatMap((k) => view.fact(k) ?? []).filter((f) => f.p !== first.p && !gone.has(f.k) && !f.axiom && f.who.some((w) => says.has(w)) && !f.who.some((w) => kept.has(w)));
        if (theirs.length === 0 || theirs.length === q.facts.length || new Set(theirs.map((f) => v.valueOf(f))).size !== 1) continue;
        for (const f of theirs) { gone.add(f.k); carried.add(f.k); out.push(...retold(over(again(v, f, { s }), f.dots))); }
      }
      if (there) { gone.add(there.k); out.push(...over(again(v, there, { s, in: undefined, axiom: undefined }), there.dots)); }
      for (const f of view.of(first.s)) if (!mine.has(f.k) && !(there && agreed.includes(f))  && !elsewhere.has(f.k) && !carried.has(f.k) && !gone.has(f.k) && f.p !== first.p && f.p !== 'vouched') {
        const say = again(v, f, { s, o: f.p !== 'at' ? moved(f.o) : here && !told1.slice(1, n + 1).some((x) => x === undefined) ? f.o : clear(f.o, n + 1), axiom: undefined, because: undefined });
        if (named === null || f.p !== 'name') { if (named === null || f.p !== 'called' || f.m !== 'Asserted' || f.in !== undefined) out.push(say); } else if (f.m === 'Asserted' && f.in === undefined) { if (f === known) out.push({ ...say, p: 'called' } as Say); } else out.push(say);
      }
    });
    return out;
  }
  /** Where the second of two stands that were said to stand in one spot: beside the first, with its own width between them. */
  function clear(at: Val, n: number): Val {
    if (!Array.isArray(at) || typeof at[0] !== 'number' || typeof at[1] !== 'number') return at;
    const id = p.about ?? fs[0]?.s ?? '', wide = Math.max(...[...view.of(id, 'size').map((f) => (Array.isArray(f.o) && typeof f.o[0] === 'number' ? f.o[0] : 0)), ...view.of(id, 'form').map((f) => (FORM.get(String(f.o)) ?? UNFORMED).size[0])].map((w) => Math.round(w * 1000)), 1000);
    const turn = view.of(id, 'turn').find((f) => typeof f.o === 'number')?.o, [x, z] = toWorld({ x: Math.round(at[0] * 1000), z: Math.round(at[1] * 1000), turn: typeof turn === 'number' ? Math.round((((turn % 360) + 360) % 360) * 1024 / 360) & 1023 : 0 }, (wide + Math.max(1500, Math.min(6000, wide))) * n, 0);
    return [Math.round(x / 10) / 100, Math.round(z / 10) / 100, ...at.slice(2)];
  }
  /** A name for the second of two that went by one: the same wherever this paradox is settled so. */
  function apartFrom(s: Id, n: string): Id {
    for (let len = 4; len <= p.id.length; len++) {
      const id = `${s.slice(0, LIMITS.id - len - n.length - 1)}~${p.id.slice(0, len)}${n}`;
      if (view.of(id).length === 0) return id;
    }
    throw new Refusal('already-two', 'They have been told apart already.', 'Look at the world again.');
  }
}
const ORDER = ['other', 'third', 'fourth', 'fifth', 'sixth'];
/** What rests on each claim, with the saying that does and the sayings it names. */
const risers = new WeakMap<View, ReadonlyMap<string, readonly (readonly [Fact, Dot, readonly Dot[]])[]>>();

const always = (t: Span | undefined): boolean => t === undefined || (t[0] === null && t[1] === null);
/** What is left of a span outside another. */
const outside = (t: Span | undefined, cut: Span | undefined): Span[] => {
  const [a, b] = t ?? [null, null], [x, y] = cut ?? [null, null], out: Span[] = [];
  if (x !== null && (a === null || a < x)) out.push([a, b === null || b > x ? x : b]);
  if (y !== null && (b === null || b > y)) out.push([a === null || a < y ? y : a, b]);
  return out;
};
const hull = (ts: readonly (Span | undefined)[]): Span => [
  ts.some((t) => t === undefined || t[0] === null) ? null : ts.reduce((n, t) => Math.min(n, t?.[0] ?? n), Infinity),
  ts.some((t) => t === undefined || t[1] === null) ? null : ts.reduce((n, t) => Math.max(n, t?.[1] ?? n), -Infinity),
];
const rename = (x: Val, from: Id, to: Id): Val => {
  if (typeof x !== 'object' || x === null) return x;
  if (Array.isArray(x)) return (x as readonly Val[]).map((y) => rename(y, from, to));
  if (isRef(x)) return x.ref === from ? { ...x, ref: to } : x;
  return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, rename(y as Val, from, to)]));
};
/** A claim as an op that says it again. It keeps its reasons, if every saying of it had some. */
export function again(v: Inside, f: Fact, to: Changes = {}): Say {
  const why = f.because.length === f.dots.length ? uniq(f.because.flat()).filter((d) => v.stands(d) !== undefined).slice(0, PER) : [];
  const has = <K extends keyof Changes>(k: K, own: Changes[K]): Changes[K] => (Object.hasOwn(to, k) ? to[k] : own);
  const t = has('t', f.t), scope = has('in', f.in), axiom = has('axiom', f.axiom ? true : undefined), over = to.over, because = has('because', why);
  return {
    op: 'say', s: to.s ?? f.s, p: f.p, o: to.o ?? f.o, ...(t && !always(t) ? { t } : {}), ...(scope !== undefined ? { in: scope } : {}), ...(f.m !== 'Asserted' ? { m: f.m } : {}),
    ...(axiom ? { axiom: true } : {}), ...(over && over.length > 0 ? { over } : {}), ...(because && because.length > 0 ? { because } : {}),
  };
}

/** Who has sworn to each account of a thing, by the claim that account is: those whose word was said to rest on it. */
export function backers(view: View, id: Id): ReadonlyMap<string, readonly Id[]> {
  const v = inside(view), out = new Map<string, Id[]>();
  for (const f of view.of(id, 'vouched')) {
    if (f.m !== 'Asserted' || f.in !== undefined || !isRef(f.o)) continue;
    for (const k of uniq(f.because.flatMap((b) => b.flatMap((d) => v.keyOf(d) ?? [])))) { const l = out.get(k), who = f.o.ref; if (!l) out.set(k, [who]); else if (!l.includes(who)) l.push(who); }
  }
  return out;
}
/** What a thing is called in one account of it alone, where whoever gives that account has said. */
export function calledIn(view: View, f: Fact): string | undefined {
  const v = inside(view), o = view.of(f.s, 'called').find((x) => x.m === 'Asserted' && typeof x.o === 'string' && x.because.some((b) => b.some((d) => v.keyOf(d) === f.k)))?.o;
  return typeof o === 'string' ? o : undefined;
}
/** What one account of a thing goes by: the name said of that account alone, or the thing as somebody has it. */
export function accountOf(view: View, f: Fact, names: readonly Id[] = []): string {
  const w = inside(view).words, own = calledIn(view, f);
  return own !== undefined ? own : names[0] !== undefined ? `${w.name(f.s)}, as ${w.name(names[0])} has it,` : `${w.name(f.s)} (${w.value(f.o, f.p, view.of(f.s, f.p).map((g) => g.o))})`;
}
/** What whoever gives one account of a thing has said of it, in their words: where a bridge stands is two numbers in the claim, and somewhere to go in what they say. */
const told = (view: View, v: Inside, f: Fact): string | undefined => view.of(f.s, 'says').find((x) => x.k !== f.k && x.m === 'Asserted' && typeof x.o === 'string' && x.because.some((b) => b.some((d) => v.keyOf(d) === f.k)))?.o as string | undefined;
/** One side of something that is both said and denied, as the words on a button. Each says what it is that is so, so that no two of them read alike. */
const denied = (w: Inside['words'], f: Fact, all: readonly Fact[]): string => {
  const said = w.goes(f.o, f.p, all.map((g) => g.o)), brief = f.p !== 'turn' && said.length <= 32 && !/[.!?]$/.test(said), say = (g: Fact): string => (g.p === 'kind' ? (g.m === 'Counterfactual' ? `There is no such ${said}` : `There is such ${/^[aeiou]/.test(said) ? 'an' : 'a'} ${said}`) : g.m === 'Counterfactual' ? 'It is not so' : brief ? `It is ${said}` : 'It is so'), one = say(f);
  if (all.filter((g) => say(g) === one).length < 2) return one;
  const when = w.years(f.t).trim(), whose = f.in === undefined ? '' : w.scope(f.in);
  return [one, when.replace(/^,\s*/, ''), whose === '' ? '' : `${whose.slice(0, 1).toLowerCase()}${whose.slice(1)}`].filter((x) => x !== '').join(', ');
};
const AGAINST = 'Every account is kept, against the others, on purpose. It no longer counts as open.';
/** How many of those who have sworn to one account are named. Of more than that it is said how many there are besides. */
const SWORN = 4;
/** Each account a paradox is between, as somebody would know it again: the words of whoever gives it, and who has sworn to it. */
export function tellings(view: View, p: Paradox): readonly string[] {
  const v = inside(view), w = v.words, swore = p.about === undefined ? new Map<string, readonly Id[]>() : backers(view, p.about);
  return p.facts.map((k) => {
    const f = view.fact(k); if (!f) return ''; const words = told(view, v, f), all = (swore.get(k) ?? []).map((x) => w.name(x)), who = all.length > SWORN ? [...all.slice(0, SWORN - 1), `${all.length - SWORN + 1} more`] : all;
    return `${words === undefined ? w.claim(f) : `\u201c${words}\u201d`}${who.length === 0 ? '' : `${words === undefined ? '. ' : ' '}${w.capital(who.length < 2 ? who.join('') : `${who.slice(0, -1).join(', ')} and ${who[who.length - 1] as string}`)} ${who.length > 1 ? 'have' : 'has'} sworn to it.`}`;
  });
}
export interface Way { readonly how: Settling; readonly label: string; readonly means: string; readonly side?: number }
/** Which settlings make sense for this paradox, in words a player can choose between. */
export function waysToSettle(view: View, p: Paradox): readonly Way[] {
  const v = inside(view), w = v.words, fs = p.facts.flatMap((k) => view.fact(k) ?? []), out: Way[] = [];
  if (fs.length !== p.facts.length || p.kind === 'dangling') return out;
  const about = p.about === undefined ? 'it' : w.name(p.about), full = (f: Fact): string => `${w.claim(f)}.`;
  const stand = (means: string): void => { if (!p.held && !p.soft) out.push({ how: 'stand', label: 'Let it stand', means }); };
  if (p.kind === 'hollow') {
    (v.erased.get(p.id) ?? []).slice(0, LIMITS.rivals).forEach((x, side) => out.push({ how: 'choose', side, label: `Say again: ${w.value(x.o, x.p)}`, means: `${w.claim(x)}.` }));
    out.push({ how: 'retcon', label: 'Give a new answer', means: 'You say what is so now. What was taken out stays in the history.' });
    stand('It is left unanswered, on purpose.');
    return out;
  }
  if (p.kind === 'ghost' || p.kind === 'unfounded') {
    const f = fs[0] as Fact;
    out.push({ how: 'choose', side: 0, label: 'Keep it', means: p.kind === 'ghost' ? full(f) : `${full(f)} It is said on its own account.` }, { how: 'choose', side: 1, label: 'Let it go', means: 'It is taken back. It stays in the history, and can be said again.' });
    stand('It is kept, and so is the knowledge that somebody had taken it back.');
    return out;
  }
  if (RIVALS.has(p.kind)) {
    // Who has sworn to each account. Somebody who swore to more than one does not tell them apart.
    const seen = new Set<string>(), swore = p.about === undefined ? new Map<string, readonly Id[]>() : backers(view, p.about), sides = fs.map((f) => swore.get(f.k) ?? []);
    const both = sides.filter((l) => l.length > 0).length > 1, loyal = sides.map((l, i) => l.filter((who) => !sides.some((o, j) => j !== i && o.includes(who)))), only = loyal.map((l) => l.slice(0, 2).map((who) => w.name(who)));
    const picks: Way[] = [], keeps: Way[] = [], said = fs.map((f) => `${v.valueOf(f)} ${f.m}`), times = new Map<string, number>();
    for (const k of said) times.set(k, (times.get(k) ?? 0) + 1);
    const ofYears = p.about === WORLD && fs[0]?.p === 'now' && fs.some((f) => typeof f.o === 'number' && fs.some((g) => g.o !== f.o)), lost = ofYears ? ' Until now everything stood in the year of the world it came from: whoever does not live in this one is not there any more.' : '';
    fs.forEach((f, side) => {
      const k = said[side] as string, alone = times.get(k) === 1;
      if (picks.length >= LIMITS.rivals || (always(f.t) && seen.has(k))) return;
      seen.add(k);
      const names = only[side] as readonly string[], words = told(view, v, f);
      const label = both && names.length > 0 ? `Only as ${names.join(' and ')} ${names.length > 1 ? 'have' : 'has'} it` : p.kind === 'denial' ? denied(w, f, fs) : `${w.capital(w.value(f.o, f.p, fs.map((g) => g.o)))}${alone ? '' : w.years(f.t)}`;
      picks.push({ how: 'choose', side, label, means: `${words === undefined ? full(f) : `\u201c${words}\u201d`} What the others said stays in the history, and can be taken up again.${lost}` });
    });
    const retcon: Way = { how: 'retcon', label: 'Give a new account', means: `You say what was really so, and the accounts before it become how people came to think otherwise.${lost}` };
    // Where people have sworn to more than one account, what is there to be found out is how both can be so. The ways that keep them come first.
    if (!both) { out.push(...picks); stand(AGAINST); out.push(retcon); }
    if (p.kind !== 'denial' && p.about !== WORLD && seen.size <= LIMITS.rivals) keeps.push({ how: 'braid', label: 'There were always two', means: `${w.capital(about)} was ${new Set(fs.map((f) => v.valueOf(f))).size === 2 ? 'two things' : 'several things'} under one name. Each account gets its own, whole, and goes on saying whose words it was first. What is told of ${about} elsewhere goes on meaning ${accountOf(view, fs[0] as Fact, [...(loyal[0] ?? []), ...(sides[0] ?? [])].slice(0, 1)).replace(/,$/, '')}.` });
    // A world is in one year, or each thing is in its own: a year in somebody's telling would leave it in neither.
    if (fs.length <= LIMITS.rivals && !ofYears) keeps.push({ how: 'bridge', label: 'Each is true somewhere', means: 'Each account holds in the telling of one person, or in one place. None of them holds everywhere.' });
    out.push(...keeps);
    if (both) { stand(AGAINST); out.push(...picks, retcon); }
    return out;
  }
  if (fs.length === 1) out.push({ how: 'choose', side: 0, label: 'Take it back', means: `No longer: ${full(fs[0] as Fact)}` });
  else if (fs.length === 2) fs.forEach((f, side) => { const other = fs[1 - side] as Fact; out.push({ how: 'choose', side, label: `Keep: ${w.claim(f)}`, means: `${full(f)} No longer: ${full(other)}` }); });
  else fs.slice(0, LIMITS.rivals).forEach((f, side) => out.push({ how: 'choose', side, label: `Give up: ${w.claim(f)}`, means: `No longer: ${full(f)} The rest is kept.` }));
  stand('They are kept together, against the law of this world, on purpose.');
  if (p.kind === 'time') fs.forEach((f, side) => { if (typeof f.o === 'number' && out.length < 2 * LIMITS.rivals && !fs.slice(0, side).some((x) => x.s === f.s && x.p === f.p)) out.push({ how: 'retcon', side, label: `Another year for: ${w.name(f.s)}, ${w.label(f.p)}`, means: `You say another number in place of ${f.o}.` }); });
  return out;
}

// ── readings ────────────────────────────────────────────────────────────────────────────

/** Alternatives offered beside the best, and how far a large tangle is searched for them: in steps, and in claims looked at. */
const OTHERS = 64, SEARCH = 4096, LOOKS = 3_000_000;
/** How many claims of one paradox are weighed against each other. Of rivals only one can be held at a time; of the others, many may be once a few have gone. */
const TANGLE = 600, room = (p: Paradox): number => (RIVALS.has(p.kind) ? LIMITS.rivals : p.kind === 'time' || p.kind === 'rule' ? 64 : TANGLE);
const readAs = new WeakMap<View, WeakMap<Canon, Map<string, ReturnType<typeof readings>>>>();
/**
 * Maximal consistent sets of facts, per independent component. A reading that leaves out a claim also leaves out every claim whose only support it was,
 * so names given to the other side do not count towards firmness. Rivals past LIMITS.rivals: the most focused are kept, ties by key.
 * `best`: among rivals, what the keepers let through first, then a keeper's own saying, then what the world was founded on, then focus, then key: whatever goes against a founding claim is told
 * beside it, and the world goes by the founding one until somebody who may has said otherwise. count never exceeds 1e9.
 *
 * None of those three is cut for being one of many: a crowd of strangers cannot push it out.
 */
export function readings(view: View, canon: Canon, keepers?: readonly Pubkey[]): { readonly count: number; readonly best: Reading; readonly others: readonly Reading[] } {
  const v = inside(view), who = keepers === undefined ? v.keepers : new Set(keepers), key = uniq(who).join();
  let mine = readAs.get(view);
  if (!mine) readAs.set(view, mine = new WeakMap());
  let had = mine.get(canon);
  if (!had) mine.set(canon, had = new Map());
  let r = had.get(key);
  if (!r) had.set(key, r = read(view, v, canon, who));
  return r;
}
function read(view: View, v: Inside, canon: Canon, keepers: ReadonlySet<Pubkey>): ReturnType<typeof readings> {
  const hard = view.paradoxes.filter((p) => !p.soft && p.facts.length > 0), ranks = new Map<string, number>();
  const kept = (k: string): number => { const f = view.fact(k); return v.allowed(k) ? 0 : f?.who.some((w) => keepers.has(w)) ? 1 : f?.axiom ? 2 : 3; }, focus = (k: string): number => canon.get(k)?.focus ?? 0;
  uniq(hard.flatMap((p) => p.facts)).map((k) => ({ k, own: kept(k), focus: focus(k) })).sort((a, b) => a.own - b.own || b.focus - a.focus || by(a.k, b.k)).forEach((x, i) => ranks.set(x.k, i));
  const rank = (k: string): number => ranks.get(k) as number, always = new Set<string>();
  // Of a crowd, a few are weighed against each other and the rest are left out whatever is chosen. A keeper's own are not among the rest while there is any room at all.
  for (const p of hard) if (p.facts.length > room(p) && (p.kind !== 'cycle' || new Set(p.facts.map((k) => view.fact(k)?.s)).size < p.facts.length)) {
    [...p.facts].sort((a, b) => rank(a) - rank(b)).forEach((k, i) => { if (i >= LIMITS.rivals && (i >= room(p) || kept(k) === 3)) always.add(k); });
  }
  const apart: (readonly string[])[] = [];
  for (const p of hard) for (const n of v.apart(p, new Set(p.facts.filter((k) => !always.has(k))))) { if (n.length === 1) always.add(n[0] as string); else apart.push(n); }
  const disputed = new Set(hard.flatMap((p) => p.facts)), held = (out: ReadonlySet<string>): Set<string> => new Set([...disputed].filter((k) => !out.has(k)));
  let sets = apart.filter((n) => !n.some((k) => always.has(k))), knots = knotted(sets);
  // Once the circles a view names are broken a longer one may be left, of links that were kept. It counts as well, and the tangle is weighed again.
  for (let tries = 0; tries < 24; tries++) {
    const more = v.circles(held(new Set([...always, ...knots.flatMap((k) => (k.ways[0] as readonly number[]).map((n) => k.ks[n] as string))])));
    if (more.length === 0) break;
    sets = [...sets, ...more]; knots = knotted(sets);
  }

  /** Paradoxes that share no claim are settled apart from each other: for each lot of them its claims, best first, and the ways it can come undone. */
  function knotted(sets: readonly (readonly string[])[]): readonly { readonly ks: readonly string[]; readonly ways: readonly (readonly number[])[] }[] {
    const up = new Map<string, string>(), find = (k: string): string => { let x = k; for (let y = up.get(x); y !== undefined; y = up.get(x)) x = y; if (x !== k) up.set(k, x); return x; };
    for (const n of sets) for (const k of n) { const a = find(n[0] as string), b = find(k); if (a !== b) up.set(by(a, b) < 0 ? b : a, by(a, b) < 0 ? a : b); }
    const groups = new Map<string, { readonly ks: Set<string>; readonly sets: (readonly string[])[] }>();
    for (const n of sets) { const g = groups.get(find(n[0] as string)) ?? { ks: new Set<string>(), sets: [] }; groups.set(find(n[0] as string), g); g.sets.push(n); for (const k of n) g.ks.add(k); }
    const solved = new Map<string, readonly (readonly number[])[]>();
    return [...groups.values()].map((g) => {
      const ks = [...g.ks].sort((a, b) => rank(a) - rank(b)), at = new Map(ks.map((k, i) => [k, i])), ns = [...new Map(g.sets.map((n) => { const s = n.map((k) => at.get(k) as number).sort((a, b) => a - b); return [s.join(), s] as const; })).values()];
      const shape = `${ks.length}|${ns.map((n) => n.join()).sort(by).join(' ')}`;
      // The same tangle over other claims has the same answers: a world has many disputes and few shapes of dispute.
      let ways = solved.get(shape);
      if (!ways) solved.set(shape, ways = drops(ks.length, ns));
      return { ks, ways };
    }).sort((a, b) => rank(a.ks[0] as string) - rank(b.ks[0] as string));
  }

  let count = 1;
  for (const k of knots) count = Math.min(1e9, count * k.ways.length);
  const make = (choice: ReadonlyMap<number, number>): string[] => {
    const out = new Set(always);
    knots.forEach((k, i) => { for (const n of k.ways[choice.get(i) ?? 0] as readonly number[]) out.add(k.ks[n] as string); });
    const all = lapse(view, unbent(out));
    return all.some((k) => !out.has(k) && ranks.has(k)) ? lapse(view, unbent(new Set(refilled(all)))) : all;
  };
  /** Adds to what is left out the least well held link of any circle that is still whole, until none is. */
  const unbent = (out: Set<string>): Set<string> => {
    for (let left = v.circles(held(out)); left.length > 0; left = v.circles(held(out))) for (const c of left) if (!c.some((k) => out.has(k))) out.add(c.reduce((a, b) => (rank(b) > rank(a) ? b : a)));
    return out;
  };
  /** Something may have been left out for the sake of a claim that then lost its own support. It comes back, best first, until nothing more can. */
  const refilled = (all: readonly string[]): string[] => {
    const out = new Set(all), lost = lostIn(view, out), with1 = new Map<string, (readonly string[])[]>();
    for (const n of sets) for (const k of n) { const l = with1.get(k); if (l) l.push(n); else with1.set(k, [n]); }
    const back = all.filter((k) => ranks.has(k) && !always.has(k)).sort((a, b) => rank(a) - rank(b)), others = all.filter((k) => !ranks.has(k));
    for (let more = true; more;) {
      more = false;
      for (const k of back) if (out.has(k) && !lost(k) && (with1.get(k) ?? []).every((n) => n.some((x) => x !== k && out.has(x)))) { out.delete(k); more = true; }
      for (const k of others) if (out.has(k) && !lost(k)) { out.delete(k); more = true; }
    }
    return [...out].sort(by);
  };
  const firstOut = make(new Map()), first = new Set(firstOut);
  let rest: readonly Reading[] | undefined;
  return { count, best: { id: short(firstOut), out: firstOut, name: first.size === 0 ? 'All of it' : 'As it is mostly told' }, get others() { return rest ??= otherwise(); } };

  function otherwise(): Reading[] {
    // One thing read otherwise at a time; then, if there are few enough, every other combination.
    const choices: Map<number, number>[] = [];
    knots.forEach((k, i) => { for (let n = 1; n < k.ways.length && choices.length < OTHERS; n++) choices.push(new Map([[i, n]])); });
    if (count <= OTHERS + 1) for (let n = 1; n < count; n++) {
      const c = new Map<number, number>();
      let left = n;
      knots.forEach((k, i) => { const d = left % k.ways.length; left = (left - d) / k.ways.length; if (d > 0) c.set(i, d); });
      if (c.size > 1) choices.push(c);
    }
    const seen = new Set([short(firstOut)]);
    return choices.flatMap((c) => {
      const out = make(c), id = short(out);
      if (seen.has(id)) return [];
      seen.add(id);
      const gone = new Set(out), back = firstOut.filter((k) => !gone.has(k) && ranks.has(k)).sort((a, b) => rank(a) - rank(b)), said = back.slice(0, 2).flatMap((k) => view.fact(k) ?? []).map((f) => v.words.claim(f)).join('; ');
      return [{ id, out, name: back.length === 0 ? 'Fewer claims than most' : back.length <= 2 ? said : `${said}; and ${back.length - 2} more` }];
    });
  }
}
/**
 * The smallest sets of claims that have to go for a tangle to come undone, by their places in rank order. The first is what is left out when each claim
 * is taken in turn, best first, if it goes with those before it.
 */
function drops(n: number, sets: readonly (readonly number[])[]): readonly (readonly number[])[] {
  const has = Array.from({ length: n }, (): number[] => []), held = new Uint8Array(n), first: number[] = [];
  sets.forEach((s, i) => { for (const x of s) has[x]?.push(i); });
  for (let x = 0; x < n; x++) { held[x] = 1; if ((has[x] as number[]).some((i) => (sets[i] as readonly number[]).every((y) => held[y]))) { held[x] = 0; first.push(x); } }
  const found = new Map<string, readonly number[]>([[first.join(), first]]);
  if (n <= LIMITS.rivals) {
    const masks = sets.map((s) => s.reduce((m, x) => m | (1 << x), 0)), ok: number[] = [], fits = new Uint8Array(1 << n);
    for (let m = 0; m < 1 << n; m++) if (masks.every((k) => (m & k) !== k)) fits[m] = 1;
    for (let m = 0; m < 1 << n; m++) if (fits[m]) { let most = true; for (let x = 0; x < n && most; x++) if (!(m & (1 << x)) && fits[m | (1 << x)]) most = false; if (most) ok.push(m); }
    for (const m of ok) { const out: number[] = []; for (let x = 0; x < n; x++) if (!(m & (1 << x))) out.push(x); found.set(out.join(), out); }
  } else {
    // Too many to try them all: from a tangle not yet undone, let each of its claims go in turn.
    const seen = new Set<string>(), todo: number[][] = [[]], out = new Uint8Array(n);
    let looks = 0;
    for (let steps = 0; steps < SEARCH && steps < todo.length && looks < LOOKS && found.size <= OTHERS; steps++) {
      const gone = todo[steps] as number[];
      out.fill(0);
      for (const x of gone) out[x] = 1;
      const left = sets.find((s) => { looks += s.length; return !s.some((x) => out[x]); });
      if (left) { for (const x of left) { const next = [...gone, x].sort((a, b) => a - b), k = next.join(); if (!seen.has(k)) { seen.add(k); todo.push(next); } } continue; }
      // Whatever can come back without tangling it again was let go for nothing.
      for (const x of gone) if ((has[x] as number[]).every((i) => (sets[i] as readonly number[]).some((y) => y !== x && out[y]))) out[x] = 0;
      const least = gone.filter((x) => out[x]);
      found.set(least.join(), least);
    }
  }
  const [best, ...rest] = [...found.values()];
  // Those that let go of the least well held claims come first.
  return [best as readonly number[], ...rest.sort((a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[a.length - 1 - i] ?? -1, y = b[b.length - 1 - i] ?? -1; if (x !== y) return y - x; } return 0; })];
}
/** Whether a claim has nothing left to stand on, once these are left out. */
const lostIn = (view: View, out: ReadonlySet<string>) => (k: string): boolean => {
  const under = inside(view).rests(k), name = view.fact(k)?.p === 'vouched';
  return under.length > 0 && under.every((on) => on !== null && (on.length > 0 ? on.every((x) => out.has(x)) : name)) && (name || under.some((on) => on !== null && on.length > 0));
};
/**
 * Adds to what is left out every claim whose only support is. A name given to an account that is itself gone from the history is not a name given to
 * the one that stands, so it goes too; any other claim that has outlived its reasons is kept, and View says so.
 */
export function lapse(view: View, left: ReadonlySet<string> = new Set()): string[] {
  const v = inside(view);
  const out = new Set(left), above = new Map<string, string[]>(), todo = [...left];
  const lost = lostIn(view, out);
  for (const f of view.facts) if (f.because.length > 0) {
    for (const on of v.rests(f.k)) for (const k of on ?? []) { const l = above.get(k); if (l) l.push(f.k); else above.set(k, [f.k]); }
    if (f.p === 'vouched' && !out.has(f.k) && lost(f.k)) { out.add(f.k); todo.push(f.k); }
  }
  for (let k = todo.pop(); k !== undefined; k = todo.pop()) for (const x of above.get(k) ?? []) if (!out.has(x) && lost(x)) { out.add(x); todo.push(x); }
  return [...out].sort(by);
}
/**
 * Why nobody could read a world with exactly these claims left out, or null. Whoever reads chooses between accounts that cannot both be so, and nothing else: what is
 * held must be able to be held together, and what is left out must go against something held, or have lost everything it stood on. Whose saying ranks first is
 * the reader's own, so a reading is not looked for among those another reader would be offered.
 */
export function misread(view: View, left: readonly string[]): string | null {
  const v = inside(view), out = new Set(left), lost = lostIn(view, out), hard = view.paradoxes.filter((p) => !p.soft && p.facts.length > 0), held = new Set(hard.flatMap((p) => p.facts).filter((k) => !out.has(k))), of = new Map<string, Paradox[]>();
  for (const p of hard) for (const k of p.facts) { const l = of.get(k); if (l) l.push(p); else of.set(k, [p]); }
  if (canonical(lapse(view, out)) !== canonical(uniq(left))) return 'It holds claims whose only support it leaves out.';
  if (hard.some((p) => v.apart(p, held, 1).length > 0) || v.circles(held).length > 0) return 'It holds accounts that cannot all be so.';
  for (const k of out) {
    const f = view.fact(k), ps = of.get(k) ?? [];
    if (!f) return 'It leaves out something nobody says here.';
    if (lost(k)) continue;
    if (ps.length === 0) return `It leaves out something nobody disputes: ${v.words.claim(f)}.`;
    held.add(k);
    // Of a crowd most are left out whatever is chosen.
    const right = ps.some((p) => (p.facts.length > room(p) && p.facts.some((x) => x !== k && held.has(x))) || v.apart(p, held, 1).length > 0) || v.circles(held).length > 0;
    held.delete(k);
    if (!right) return `It leaves out something that goes against nothing it holds: ${v.words.claim(f)}.`;
  }
  return null;
}

// ── worlds ──────────────────────────────────────────────────────────────────────────────

/** What makes a body of a thing: whoever says one of these, or builds on it, stands behind there being one, and the surest of them is how far it has come into focus. For what has no body, what it is and is called. */
const BODY: readonly string[] = ['form', 'stuff', 'at'], ENTRY: readonly string[] = ['kind', 'name', 'says'];
/**
 * How clear a claim is that nobody could doubt yet, since only one person has said anything here. To be alone in a world is not to be unsure of it: softness is doubt, or disagreement, and
 * the count begins when a second voice does. What the one voice only supposes is as faint as ever, and so is all of it to a reader who gives that voice little weight.
 */
export const ALONE = 600;
/** What one voice comes to that is given its whole weight: src/lens.ts. */
const ONE = 333;
const worlds = new WeakMap<Canon, Map<string, World>>();
const NONE: readonly never[] = Object.freeze([]);
/** What is said in years. */
const DATED: readonly string[] = ['when', 'ended', 'born', 'died', 'built', 'fell'];
const latest = new WeakMap<View, number>();
/** The latest year anybody has spoken of here, and nought where nobody has. In a world that has not been told what year it is, nothing is later than its present, and what is so until a year is so still. */
export function lastYear(view: View): number {
  let n = latest.get(view);
  if (n === undefined) { n = 0; for (const f of view.facts) for (const y of [f.t?.[0], f.t?.[1] == null ? null : f.t[1] - 1, DATED.includes(f.p) ? f.o : null]) if (typeof y === 'number' && y > n) n = y; latest.set(view, n); }
  return n;
}
const readFrom = new WeakMap<World, View>();
/** What the commits are noted with that hold what still stood of a history, in a copy that has left the history behind. */
export const STANDS = 'What still stands.';
/** What ends somebody or something. */
const ENDS = ['died', 'fell'] as const;
/**
 * That somebody or something is over in the year this world is in, and since when. Where nobody has said what year it is, a year that is only told of them takes nobody
 * away: they stand as they are spoken of. What a walk brought to an end is gone all the same, since that happened in the world as it is. `lore`: for whatever is
 * only guessed at, what is guessed of it.
 */
export function ended(world: World, id: Id, lore: (p: string) => number = (p) => world.num(id, p, Infinity)): { readonly how: (typeof ENDS)[number]; readonly year: number } | null {
  const view = readFrom.get(world), year = world.yearOf(id), dated = !view || world.year !== lastYear(view) || view.of(WORLD, 'now').some((f) => f.m === 'Asserted' && f.in === undefined && typeof f.o === 'number' && !world.reading.out.includes(f.k));
  // Whatever a walk ended rests on what was done there, and says so in a copy that has left the walk behind.
  const walked = (p: string): boolean => view?.of(id, p).some((f) => f.m === 'Asserted' && f.dots.some((d) => { const c = inside(view).store.commits.get(d.slice(0, 64)); return c?.play !== undefined || (c?.note === STANDS && f.because.length > 0); })) === true;
  const all = ENDS.map((how) => ({ how, year: lore(how) })).filter((e) => e.year <= year && (dated || walked(e.how))).sort((a, b) => a.year - b.year);
  return all[0] ?? null;
}
/** The first year in which anything is said of an entry, where a world has not come to it yet. Null where it has, or where nobody speaks of it at all. */
export function dawns(world: World, id: Id): { readonly name: string; readonly year: number } | null {
  const view = readFrom.get(world), fs = view?.of(id).filter((f) => f.m === 'Asserted') ?? [], first = fs.reduce((n, f) => Math.min(n, f.t?.[0] ?? -Infinity), Infinity), name = fs.find((f) => f.p === 'name')?.o;
  return fs.length > 0 && first > world.yearOf(id) ? { name: typeof name === 'string' ? name : id, year: first } : null;
}
/**
 * One reading of a view at one year, in someone's telling, indexed. Asked for no year, it is the present one; and where nobody has said which that is, the latest anybody speaks of.
 * Where worlds that count different years were brought together, each thing is as it is in the present of the world it came from, until somebody settles which year it is: otherwise
 * whoever lives in one of them would be dead or unborn by the count of the other. In any year but the present, everything is as it was in that one.
 */
export function worldOf(view: View, canon: Canon, opts: { readonly year?: number; readonly reading?: Reading; readonly through?: Id } = {}): World {
  const v = inside(view), reading = opts.reading ?? readings(view, canon).best, eyes = opts.through === undefined ? null : v.find(opts.through), out = lapse(view, new Set(reading.out)), gone = new Set(out);
  const focus = (k: string): number => canon.get(k)?.focus ?? 0;
  const alone = new Set(view.facts.flatMap((f) => f.who)).size < 2, clear = (k: string): number => (alone && view.fact(k)?.m === 'Asserted' ? Math.max(Math.min(ALONE, Math.floor((ALONE * focus(k)) / ONE)), focus(k)) : focus(k));
  // Nearest to the front of the mind first; ties by key.
  const nearer = (a: Fact, b: Fact): number => focus(b.k) - focus(a.k) || by(a.k, b.k);
  const nows = view.of(WORLD, 'now').filter((f) => f.m === 'Asserted' && f.in === undefined && !gone.has(f.k) && typeof f.o === 'number').sort(nearer);
  const present = typeof nows[0]?.o === 'number' ? nows[0].o : lastYear(view), year = opts.year ?? present, yearOf = (s: Id): number => (year === present ? v.yearOf(s) ?? year : year), holds = (f: Fact): boolean => holdsAt(f.t, yearOf(f.s)), key = canonical([view.u, view.heads, year, eyes, reading.id, reading.name, out.length === 0 ? '' : short(out)]);
  let had = worlds.get(canon);
  if (!had) worlds.set(canon, had = new Map());
  const was = had.get(key);
  if (was) return was;

  // A founding claim that gave way to another gave way in the years that one speaks of, and no others.
  if (gone.size > 0) for (const k of out) {
    const f = view.fact(k); if (!f?.axiom || f.m !== 'Asserted' || !holds(f)) continue;
    const against = view.paradoxes.filter((p) => !p.soft && p.facts.includes(k)), here = (p: Paradox): Set<string> => new Set(p.facts.filter((x) => { const g = view.fact(x); return x === k || (g !== undefined && !gone.has(x) && holds(g)); }));
    if (against.length > 0 && against.every((p) => v.apart(p, here(p), 1).length === 0)) gone.delete(k);
  }
  const now = view.facts.filter((f) => !gone.has(f.k) && holds(f)), facts = now.filter((f) => f.m === 'Asserted'), ghosts = now.filter((f) => f.m !== 'Asserted');
  const said = new Map<Id, Map<string, Fact[]>>(), functional = new Set(view.laws.flatMap((l) => (l.k === 'one' ? [l.p] : []))), kinds = new Map<string, Id[]>(), alive = new Set(view.facts.filter(holds).map((f) => f.k));
  for (const f of facts) { let m = said.get(f.s); if (!m) said.set(f.s, m = new Map()); const l = m.get(f.p); if (l) l.push(f); else m.set(f.p, [f]); }
  const at = (s: Id, p: string): readonly Fact[] => said.get(v.find(s))?.get(p) ?? NONE;

  // In whose telling: their own, then that of what they are one of, then of where they live and what that is within.
  const chain: Id[] = [];
  if (eyes !== null) {
    const ends = (s: Id, p: string): Id[] => [...at(s, p)].sort(nearer).flatMap((f) => (isRef(f.o) ? [f.o.ref] : [])), add = (ids: readonly Id[]): void => { for (const x of ids) if (!chain.includes(x)) chain.push(x); };
    add([eyes]);
    for (let i = 0; i < chain.length; i++) add(ends(chain[i] as Id, 'member'));
    const who = chain.length;
    for (let i = 0; i < who; i++) add([...ends(chain[i] as Id, 'lives'), ...ends(chain[i] as Id, 'within')]);
    for (let i = who; i < chain.length; i++) add(ends(chain[i] as Id, 'within'));
  }
  const top = (fs: readonly Fact[]): Fact | undefined => fs.reduce<Fact | undefined>((a, b) => (a === undefined || nearer(b, a) < 0 ? b : a), undefined);
  /** The scope an answer is taken from. undefined: everywhere. null: nobody has answered. */
  const where = (fs: readonly Fact[], scope: Id | undefined): Id | undefined | null => {
    const near = scope === undefined ? chain : [v.find(scope)];
    for (const c of near) if (fs.some((f) => f.in === c)) return c;
    if (fs.some((f) => f.in === undefined)) return undefined;
    return scope === undefined ? top(fs)?.in ?? null : null;
  };
  const answer = (s: Id, p: string, scope?: Id): Fact | undefined => { const fs = at(s, p); if (fs.length < 2 && scope === undefined) return fs[0]; const c = where(fs, scope); return c === null ? undefined : top(fs.filter((f) => f.in === c)); };
  for (const s of said.keys()) { const k = answer(s, 'kind')?.o; if (typeof k === 'string') { const l = kinds.get(k); if (l) l.push(s); else kinds.set(k, [s]); } }
  for (const l of kinds.values()) Object.freeze(l.sort(by));

  const w: World = {
    u: view.u, year, yearOf, reading: { id: reading.id, out, name: reading.name }, through: eyes, facts, ghosts, laws: view.laws, functional,
    paradoxes: view.paradoxes.filter((p) => p.facts.every((k) => alive.has(k)) || (!p.soft && v.apart(p, new Set(p.facts.filter((k) => alive.has(k))), 1).length > 0)),
    get: (s, p, scope) => answer(s, p, scope)?.o,
    all: (s, p, scope) => {
      const fs = at(s, p);
      if (fs.length === 0) return NONE;
      if (functional.has(p)) { const f = answer(s, p, scope); return f ? [f.o] : NONE; }
      const near = scope === undefined ? chain : [v.find(scope)];
      let here = fs.filter((f) => f.in === undefined || near.includes(f.in));
      if (here.length === 0 && scope === undefined) { const c = top(fs)?.in; here = fs.filter((f) => f.in === c); }
      const seen = new Set<string>();
      return here.filter((f) => { const x = v.valueOf(f); return !seen.has(x) && seen.add(x); }).map((f) => f.o);
    },
    passed: (s, p) => {
      if (!functional.has(p)) return NONE;
      const fs = at(s, p), mine = answer(s, p);
      return mine && fs.length > 1 ? fs.filter((f) => f.in !== mine.in && v.valueOf(f) !== v.valueOf(mine)) : NONE;
    },
    kind: (k) => kinds.get(k) ?? NONE,
    focus: clear,
    focusOf: (s) => {
      const all = [...(said.get(v.find(s))?.values() ?? [])].flat(), of = [BODY, ENTRY].map((ps) => all.filter((f) => ps.includes(f.p))).find((fs) => fs.length > 0) ?? all;
      return of.reduce((n, f) => Math.max(n, clear(f.k)), 0);
    },
    text: (s, p, otherwise = '') => { const o = answer(s, p)?.o; return typeof o === 'string' ? o : typeof o === 'number' ? String(o) : otherwise; },
    num: (s, p, otherwise = 0) => { const o = answer(s, p)?.o; return typeof o === 'number' ? o : otherwise; },
  };
  had.set(key, w); readFrom.set(w, view);
  for (const k of had.keys()) { if (had.size <= 16) break; had.delete(k); }
  return w;
}
/** Scopes in use: whose tellings and which places something is said for, most used first. */
export function scopesOf(view: View): readonly Id[] {
  const n = new Map<Id, number>();
  for (const f of view.facts) if (f.in !== undefined) n.set(f.in, (n.get(f.in) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || by(a[0], b[0])).map((x) => x[0]);
}
