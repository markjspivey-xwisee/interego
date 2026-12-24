/** A grow-only set of signed commits, charters and heads. The union of two stores is the whole sync protocol. */
import { Refusal, alike, by, checkCalled, checkCharter, checkCommit, checkHead, keep, uniq } from './bytes.js';
import type { Bundle, Called, Charter, Commit, Head, Hex, IngestReport, Pubkey, UniverseId } from './types.js';
import { LIMITS } from './vocab.js';

type Refused = IngestReport['refused'][number];
type Raw = Readonly<Record<string, unknown>>;
/** Names taken from one bundle. */
const NAMES = 200;
const HELD = 'This world came with the page. Its keys are public, so nobody can move it.';
const nameOf = (x: unknown): string => { const id = (x as Raw | null | undefined)?.['id']; return typeof id === 'string' ? id.slice(0, 80) : '?'; };
const listOf = (v: unknown): readonly unknown[] => (Array.isArray(v) ? (v as readonly unknown[]) : []);
const parentsOf = (x: unknown): readonly unknown[] => listOf((x as Raw | null | undefined)?.['parents']);

export class Store {
  readonly commits = new Map<Hex, Commit>();
  readonly charters = new Map<UniverseId, Charter>();
  /** What keys call themselves, by their own word. A name decides nothing, and is not part of any history. */
  readonly names = new Map<Pubkey, Called>();
  private readonly said = new Map<UniverseId, Map<Hex, Head>>();
  private readonly waiting = new Map<Hex, Commit>();
  /** A parent nobody has sent yet, and the parked commits that wait for it. */
  private readonly awaited = new Map<Hex, Set<Hex>>();
  private readonly seals = new Map<UniverseId, readonly Hex[]>();
  /** Things already looked at and turned away, so that taking a large bundle in by parts gets past them. */
  private readonly turned = new WeakMap<object, Refused>();
  private readonly rank = new Map<Hex, number>();
  private readonly pasts = new Map<Hex, ReadonlySet<Hex>>();
  /**
   * Where each universe stands, once reckoned. It holds until something is said of that universe itself, or one of the commits that its heads name and that were not here (`lacks`)
   * comes. What arrives anywhere else changes nothing in it. `size`: how many commits there were when that was last looked at.
   */
  private readonly stands = new Map<UniverseId, { size: number; readonly lacks: readonly Hex[]; heads?: readonly Hex[]; voices?: ReadonlyMap<Pubkey, readonly Head[]> }>();
  /** Universes somebody here let go of. They are not taken in again until they are asked for. */
  readonly forgotten = new Set<UniverseId>();
  private strays = 0;

  /**
   * Verifies, then adds. Commits whose parents are missing are parked (at most LIMITS.parked) and join when the parents come. `max` commits are looked at; `left` says how many were not.
   * Commits we already hold are not counted as looked at, so handing the same bundle in again goes on from where it stopped. What goes by the id of one we hold and says otherwise is refused.
   */
  ingest(b: Partial<Bundle>, o?: { readonly max?: number }): IngestReport {
    const added = { charters: 0, heads: 0, commits: 0 }, refused: Refused[] = [];
    let known = 0, left = 0;
    // What was pasted or sent may be anything at all.
    if (typeof b !== 'object' || b === null || Array.isArray(b)) return { added, known, left, parked: this.parked(), refused: [{ id: '?', why: 'That is not a universe, or any part of one.', next: 'Send the whole of what "Copy this universe" gave.' }] };
    const turnAway = (x: unknown, r: { readonly why: string; readonly next: string }, forGood = true): void => {
      const said = { id: nameOf(x), why: r.why, next: r.next };
      if (forGood && typeof x === 'object' && x !== null) this.turned.set(x, said);
      refused.push(said);
    };
    const already = (x: unknown): boolean => { const r = typeof x === 'object' && x !== null ? this.turned.get(x) : undefined; if (r) refused.push(r); return r !== undefined; };

    // An id is the hash of what it names, so whatever comes under one we hold and reads otherwise was changed on the way.
    const met = (x: unknown, held: Commit | Charter | Head): void => { if (alike(x, held)) known++; else if (!already(x)) turnAway(x, { why: 'It goes by the id of something that is here already, and says something else.', next: 'It was changed after it was made. What is here stays as it is. Ask for it again from whoever made it.' }); };

    const gone = this.gone(listOf(b.charters));
    for (const x of listOf(b.charters)) {
      const had = this.charters.get(nameOf(x)); if (had) { met(x, had); continue; }
      if (gone.has(nameOf(x))) { refused.push({ id: nameOf(x), why: this.forgotten.has(nameOf(x)) ? 'You let go of that universe.' : 'It was begun from a universe that you let go of.', next: 'Take it in by hand if you want it.' }); continue; }
      if (already(x)) continue;
      const ok = checkCharter(x);
      if (!ok.ok) { turnAway(x, ok); continue; }
      const c = keep(x as Charter);
      this.charters.set(c.id, c); this.stands.delete(c.id); added.charters++;
      // Heads that came before their charter could not be judged until now.
      for (const h of [...(this.said.get(c.id)?.values() ?? [])]) { this.strays--; if (!c.keepers.includes(h.by)) { this.said.get(c.id)?.delete(h.id); turnAway(h, this.notAKeeper(c)); } }
    }

    const max = o?.max ?? Infinity;
    let looked = 0;
    for (const x of parentsFirst(listOf(b.commits))) {
      const id = nameOf(x), had = this.commits.get(id) ?? this.waiting.get(id);
      if (had) { met(x, had); continue; }
      if (already(x)) continue;
      if (looked >= max) { left++; continue; }
      looked++;
      const ok = checkCommit(x);
      if (!ok.ok) { turnAway(x, ok); continue; }
      const c = keep(x as Commit), lacks = c.parents.filter((p) => !this.commits.has(p));
      if (lacks.length === 0) { added.commits += this.admit(c); continue; }
      if (this.waiting.size >= LIMITS.parked) { turnAway(x, { why: `${LIMITS.parked} commits already wait here for what came before them.`, next: 'Send the earlier ones first, then this one again.' }, false); continue; }
      this.waiting.set(c.id, c);
      for (const p of lacks) { const s = this.awaited.get(p); if (s) s.add(c.id); else this.awaited.set(p, new Set([c.id])); }
    }

    for (const x of listOf(b.heads)) {
      const u = (x as Raw | null | undefined)?.['u'], had = typeof u === 'string' ? this.said.get(u)?.get(nameOf(x)) : undefined;
      if (had) { met(x, had); continue; }
      if (already(x)) continue;
      const ok = checkHead(x);
      if (!ok.ok) { turnAway(x, ok); continue; }
      const h = keep(x as Head), charter = this.charters.get(h.u), seal = this.seals.get(h.u);
      if (charter && !charter.keepers.includes(h.by)) { turnAway(x, this.notAKeeper(charter)); continue; }
      if (seal && !same(seal, h.heads)) { turnAway(x, { why: HELD, next: 'Fork it: your branch shares all of its past, and moves.' }); continue; }
      if (!charter && this.forgotten.has(h.u)) { turnAway(x, { why: 'You let go of that universe.', next: 'Take it in by hand if you want it.' }, false); continue; }
      if (!charter && this.strays >= LIMITS.parked) { turnAway(x, { why: 'It speaks of a universe nobody has described here, and too many already do.', next: 'Send the charter of that universe first.' }, false); continue; }
      if (!charter) this.strays++;
      const l = this.said.get(h.u);
      if (l) l.set(h.id, h); else this.said.set(h.u, new Map([[h.id, h]]));
      this.stands.delete(h.u); added.heads++;
    }
    if (left === 0) this.hear(listOf(b.names), (x, r) => { turnAway(x, r); }, already);
    return { added, known, left, parked: this.parked(), refused };
  }
  /** Takes in what keys call themselves: only those that have a part in something here, and at most as many as a bundle has a use for. */
  private hear(names: readonly unknown[], no: (x: unknown, r: { readonly why: string; readonly next: string }) => void, already: (x: unknown) => boolean): void {
    const news = names.slice(0, NAMES).filter((x) => { const c = x as Partial<Called> | null, had = typeof c?.by === 'string' ? this.names.get(c.by) : undefined; return !had || had.name !== c?.name || had.n !== c.n; }); if (news.length === 0) return;
    const here = new Set<string>(); for (const c of this.commits.values()) here.add(c.author); for (const c of this.charters.values()) for (const k of [c.by, ...c.keepers]) here.add(k);
    for (const x of news) {
      const c = x as Called, had = typeof c?.by === 'string' ? this.names.get(c.by) : undefined; if (already(x)) continue;
      if (typeof c?.by === 'string' && !here.has(c.by)) continue;
      const ok = checkCalled(x); if (!ok.ok) { no(x, ok); continue; }
      if (!had || c.n > had.n || (c.n === had.n && by(had.name, c.name) < 0)) this.names.set(c.by, Object.freeze({ by: c.by, name: c.name, n: c.n, sig: c.sig }));
    }
  }
  /** Which of these somebody here has let go of, or were begun from one of those. */
  private gone(charters: readonly unknown[]): ReadonlySet<string> {
    const out = new Set<string>(this.forgotten), of = new Map<string, string[]>();
    if (out.size === 0) return out;
    for (const x of charters) for (const f of listOf((x as Raw | null | undefined)?.['from'])) { const u = String((f as Raw | null | undefined)?.['u']), l = of.get(u); if (l) l.push(nameOf(x)); else of.set(u, [nameOf(x)]); }
    for (const u of out) for (const x of of.get(u) ?? []) out.add(x);
    return out;
  }
  private notAKeeper(c: Charter): { readonly why: string; readonly next: string } { return { why: `Whoever signed this does not keep ${c.name}, so it cannot say where ${c.name} stands.`, next: 'Fork it, and speak in the branch.' }; }
  /** Adds a commit all of whose parents are here, then everything that waited for it. */
  private admit(first: Commit): number {
    const todo = [first];
    let n = 0;
    for (let c = todo.pop(); c; c = todo.pop()) {
      this.commits.set(c.id, c); n++;
      const next = this.awaited.get(c.id);
      this.awaited.delete(c.id);
      for (const id of next ?? []) {
        const w = this.waiting.get(id);
        if (w && w.parents.every((p) => this.commits.has(p))) { this.waiting.delete(id); todo.push(w); }
      }
    }
    return n;
  }

  /**
   * Everything needed to rebuild these universes, in a stable order: their commits, their heads, and the charters named by `from`, to the root,
   * and by any play record in their past. Without the ancestors' charters the same heads read differently. `runs` adds single commits with all they rest on.
   * A head that another of the same keeper covers adds nothing, and is left out.
   */
  bundle(us: readonly UniverseId[], runs: readonly Hex[] = []): Bundle {
    const heads: Head[] = [], tips: Hex[] = [...runs], charters = new Map<UniverseId, Charter>(), todo: UniverseId[] = [];
    for (const u of uniq(us)) {
      if (!this.charters.has(u)) throw new Refusal('unknown-universe', 'This device has not met that universe.', 'Take it in first, or choose one from the Loom.');
      todo.push(u); tips.push(...this.heads(u));
      for (const hs of this.headsBy(u).values()) heads.push(...hs);
    }
    const ids = this.closure(tips);
    for (const id of ids) { const p = this.commits.get(id)?.play; if (p) todo.push(p.u); }
    for (let u = todo.pop(); u !== undefined; u = todo.pop()) {
      const c = this.charters.get(u);
      if (!c || charters.has(u)) continue;
      charters.set(u, c);
      for (const f of c.from ?? []) todo.push(f.u);
    }
    return {
      plv: 1,
      charters: [...charters.values()].sort((a, b) => by(a.id, b.id)),
      heads: heads.sort((a, b) => by(a.u, b.u) || by(a.by, b.by) || by(a.id, b.id)),
      commits: this.inOrder(ids).map((id) => this.commits.get(id) as Commit),
    };
  }
  parked(): readonly Hex[] { return [...this.waiting.keys()].sort(by); }
  /** Parents that parked commits wait for, and commits that heads name, which we do not hold. */
  wanted(): readonly Hex[] {
    const out = new Set<Hex>(this.awaited.keys());
    for (const [u, c] of this.charters) for (const h of this.said.get(u)?.values() ?? []) if (c.keepers.includes(h.by)) for (const x of h.heads) out.add(x);
    return [...out].filter((x) => !this.commits.has(x) && !this.waiting.has(x)).sort(by);
  }

  private get(id: Hex): Commit {
    const c = this.commits.get(id);
    if (!c) throw new Refusal('unknown-commit', `Nobody here holds the commit ${String(id).slice(0, 12)}.`, 'Take in the history it belongs to, then ask again.');
    return c;
  }
  /** How many steps a commit is from the first saying, by the longest way. Nothing is ever in the past of something of the same depth. */
  depth(id: Hex): number {
    const had = this.rank.get(id);
    if (had !== undefined) return had;
    const todo = [id];
    while (todo.length > 0) {
      const x = todo[todo.length - 1] as Hex, lacks = this.get(x).parents.filter((p) => !this.rank.has(p));
      if (lacks.length > 0) { todo.push(...lacks); continue; }
      let n = 0;
      for (const p of this.get(x).parents) n = Math.max(n, (this.rank.get(p) ?? 0) + 1);
      this.rank.set(x, n); todo.pop();
    }
    return this.rank.get(id) ?? 0;
  }
  /** Oldest first, ties by id: the same order on every machine. */
  inOrder(ids: Iterable<Hex>): Hex[] { return [...ids].sort((a, b) => this.depth(a) - this.depth(b) || by(a, b)); }

  /** Reflexive ancestor closure. Iterative. */
  past(id: Hex): ReadonlySet<Hex> {
    let s = this.pasts.get(id);
    if (s) { this.pasts.delete(id); this.pasts.set(id, s); return s; }
    s = this.closure([id]);
    // A set for every commit of a long history would not fit; the last few asked for are enough.
    this.pasts.set(id, s);
    let held = 0;
    for (const x of this.pasts.values()) held += x.size;
    for (const [k, x] of this.pasts) { if (held <= 400_000 || k === id) break; this.pasts.delete(k); held -= x.size; }
    return s;
  }
  closure(heads: Iterable<Hex>): Set<Hex> {
    const s = new Set<Hex>(), todo: Hex[] = [...heads];
    for (let x = todo.pop(); x !== undefined; x = todo.pop()) if (!s.has(x)) { s.add(x); for (const p of this.get(x).parents) if (!s.has(p)) todo.push(p); }
    return s;
  }
  /** Whether a lies in the past of b, itself included. Looks no deeper than a. */
  before(a: Hex, b: Hex): boolean {
    if (a === b) return true;
    const floor = this.depth(a), s = new Set<Hex>(), todo: Hex[] = [b];
    for (let x = todo.pop(); x !== undefined; x = todo.pop()) for (const p of this.get(x).parents) {
      if (p === a) return true;
      if (!s.has(p) && this.depth(p) > floor) { s.add(p); todo.push(p); }
    }
    return false;
  }
  /**
   * Which of these commits lie in the past of which, themselves included: for asking many times of many. One pass over the history between them, with a bit
   * for each, so that a long quarrel over one saying costs no more than a short one.
   */
  among(ids: Iterable<Hex>): (a: Hex, b: Hex) => boolean {
    const { bit, row, past } = this.rows(ids);
    return (a, b) => { const i = bit.get(a), at = row.get(b); return i !== undefined && at !== undefined && ((past[at + (i >> 5)] as number) & (1 << (i & 31))) !== 0; };
  }
  /** The table `among` reads: a row for each of these commits and all between them, with a bit for each of these that lies in its past, itself included. */
  private rows(ids: Iterable<Hex>): { readonly bit: Map<Hex, number>; readonly words: number; readonly row: ReadonlyMap<Hex, number>; readonly past: Uint32Array } {
    const all = uniq(ids), bit = new Map(all.map((x, i) => [x, i])), words = Math.ceil(all.length / 32), floor = all.reduce((n, x) => Math.min(n, this.depth(x)), Infinity);
    const between = new Set<Hex>(all), todo: Hex[] = [...all];
    for (let x = todo.pop(); x !== undefined; x = todo.pop()) for (const p of this.get(x).parents) if (!between.has(p) && this.depth(p) >= floor) { between.add(p); todo.push(p); }
    const row = new Map<Hex, number>(), past = new Uint32Array(between.size * words);
    for (const x of [...between].sort((a, b) => this.depth(a) - this.depth(b))) {
      const at = row.size * words, own = bit.get(x);
      row.set(x, at);
      if (own !== undefined) past[at + (own >> 5)] = 1 << (own & 31);
      for (const p of this.get(x).parents) { const from = row.get(p); if (from !== undefined) for (let i = 0; i < words; i++) past[at + i] = (past[at + i] as number) | (past[from + i] as number); }
    }
    return { bit, words, row, past };
  }
  /** Drops every id that is an ancestor of another. */
  frontier(ids: Iterable<Hex>): Hex[] {
    const all = uniq(ids);
    if (all.length < 2) { for (const x of all) this.get(x); return all; }
    const floor = all.reduce((n, x) => Math.min(n, this.depth(x)), Infinity), below = new Set<Hex>(), todo: Hex[] = [...all];
    for (let x = todo.pop(); x !== undefined; x = todo.pop()) for (const p of this.get(x).parents) if (!below.has(p) && this.depth(p) >= floor) { below.add(p); todo.push(p); }
    return all.filter((x) => !below.has(x));
  }

  /**
   * Where a universe stands: the frontier of every commit named by any keeper's head and held here in full. Heads are a union, never a latest:
   * nothing a keeper signed can be dropped, by them or by a second device. Heads by non-keepers never count.
   */
  heads(u: UniverseId): readonly Hex[] {
    const seal = this.seals.get(u);
    if (seal) return seal;
    const at = this.standing(u); if (at.heads) return at.heads;
    const named = new Set<Hex>(), keepers = this.charters.get(u)?.keepers ?? [];
    for (const h of this.said.get(u)?.values() ?? []) if (keepers.includes(h.by)) for (const x of h.heads) if (this.commits.has(x)) named.add(x);
    return at.heads = this.frontier(named);
  }
  /** What is known of where a universe stands, and nothing where that may have changed. */
  private standing(u: UniverseId): NonNullable<ReturnType<typeof this.stands.get>> {
    const { size } = this.commits, had = this.stands.get(u);
    if (had && (had.size === size || !had.lacks.some((x) => this.commits.has(x)))) { had.size = size; return had; }
    const lacks = new Set<Hex>(); for (const h of this.said.get(u)?.values() ?? []) for (const x of h.heads) if (!this.commits.has(x)) lacks.add(x);
    const now = { size, lacks: [...lacks] }; this.stands.set(u, now); return now;
  }
  /** Every head of each keeper that no other head of theirs covers. More than one: they have spoken from two places. */
  headsBy(u: UniverseId): ReadonlyMap<Pubkey, readonly Head[]> { const at = this.standing(u); return at.voices ??= this.reckoned(u); }
  private reckoned(u: UniverseId): ReadonlyMap<Pubkey, readonly Head[]> {
    const out = new Map<Pubkey, readonly Head[]>(), all = [...(this.said.get(u)?.values() ?? [])]; if (all.length === 0) return out;
    for (const who of this.charters.get(u)?.keepers ?? []) {
      const own = all.filter((h) => h.by === who); if (own.length < 2) { if (own.length > 0) out.set(who, own); continue; }
      const { bit, words, row, past } = this.rows(own.flatMap((h) => h.heads.filter((x) => this.commits.has(x))));
      // What one names that is not here is only named again by another that names the same.
      for (const h of own) for (const x of h.heads) if (!bit.has(x)) bit.set(x, bit.size);
      const wide = Math.max(words, Math.ceil(bit.size / 32)), reach = (h: Head): number => h.heads.reduce((n, x) => Math.max(n, this.commits.has(x) ? this.depth(x) : Infinity), 0);
      const theirs = own.map((h) => ({ h, far: reach(h) })).sort((a, b) => b.far - a.far || b.h.heads.length - a.h.heads.length || b.h.seq - a.h.seq || by(a.h.id, b.h.id));
      // For each head a bit for everything any of them names that lies in its past, so that to hold one against another is to look up a few bits, however many both name.
      const under = theirs.map(({ h }) => { const all1 = new Uint32Array(wide); for (const x of h.heads) { const at = row.get(x), i = bit.get(x) as number; all1[i >> 5] = (all1[i >> 5] as number) | (1 << (i & 31)); if (at !== undefined) for (let w = 0; w < words; w++) all1[w] = (all1[w] as number) | (past[at + w] as number); } return all1; });
      const named = theirs.map(({ h }) => h.heads.map((x) => bit.get(x) as number)), many = new Uint32Array(bit.size); for (const xs of named) for (const x of xs) many[x] = (many[x] as number) + 1;
      // What the fewest name comes first: where another does not hold that, nothing else has to be looked at.
      for (const xs of named) xs.sort((a, b) => (many[a] as number) - (many[b] as number) || a - b);
      const covers = (h: number, k: number): boolean => { const all1 = under[k] as Uint32Array; for (const x of named[h] as readonly number[]) if (((all1[x >> 5] as number) & (1 << (x & 31))) === 0) return false; return true; };
      let kept: number[] = [];
      for (let h = 0; h < theirs.length; h++) {
        if (kept.some((k) => covers(h, k))) continue;
        // One that names more may come after one it covers, when what they name lies equally deep.
        if (kept.some((k) => covers(k, h))) kept = kept.filter((k) => !covers(k, h));
        kept.push(h);
      }
      out.set(who, kept.map((k) => (theirs[k] as { readonly h: Head }).h).sort((a, b) => by(a.id, b.id)));
    }
    return out;
  }
  /** Whether a key had a part in it: whoever began it has, and so has a keeper who has said where it stands. A charter may name anybody among its keepers, and they need not know of it. */
  took(u: UniverseId, key: Pubkey): boolean { const c = this.charters.get(u); return c !== undefined && c.keepers.includes(key) && (c.by === key || this.headsBy(u).has(key)); }
  /** Commits its heads name that we have not been given. They do not stop the rest. */
  missing(u: UniverseId): readonly Hex[] {
    const keepers = this.charters.get(u)?.keepers ?? [], out = new Set<Hex>();
    for (const h of this.said.get(u)?.values() ?? []) if (keepers.includes(h.by)) for (const x of h.heads) if (!this.commits.has(x)) out.add(x);
    return [...out].sort(by);
  }
  /** One more than the highest count any keeper has given: for showing which came later, never for deciding anything. */
  nextSeq(u: UniverseId): number { let n = 0; for (const h of this.said.get(u)?.values() ?? []) n = Math.max(n, h.seq + 1); return Math.min(n, Number.MAX_SAFE_INTEGER); }

  /**
   * Holds a universe at exactly these heads. Any other head for it, already here or arriving later, is refused:
   * "This world came with the page. Its keys are public, so nobody can move it. Fork it."
   */
  seal(u: UniverseId, heads: readonly Hex[]): void {
    const at = this.frontier(heads);
    this.seals.set(u, at);
    for (const h of [...(this.said.get(u)?.values() ?? [])]) if (!same(at, h.heads)) this.said.get(u)?.delete(h.id);
    this.stands.delete(u);
  }
  sealed(u: UniverseId): boolean { return this.seals.has(u); }
  /**
   * Lets go of universes, and of what was said in no other one here. Returns those of them that something else here still rests on: when there are any, nothing is let go of.
   * A grow-only set cannot say that a thing is gone, so this is only so on this device, and whoever has it still can give it.
   */
  forget(us: readonly UniverseId[]): readonly UniverseId[] {
    const go = new Set(us.filter((u) => this.charters.has(u))), rest = this.bundle([...this.charters.keys()].filter((u) => !go.has(u))), needed = rest.charters.map((c) => c.id).filter((u) => go.has(u));
    if (needed.length > 0) return needed;
    const stay = new Set(rest.commits.map((c) => c.id)), gone = this.closure([...go].flatMap((u) => this.heads(u))), all = this.inOrder(this.commits.keys());
    for (const u of go) { this.charters.delete(u); this.said.delete(u); this.seals.delete(u); this.forgotten.add(u); }
    // The commit every world begins from is nobody's to let go of.
    for (const id of all) { const ps = this.commits.get(id)?.parents ?? []; if (!stay.has(id) && ps.length > 0 && (gone.has(id) || ps.some((p) => !this.commits.has(p)))) { this.commits.delete(id); this.rank.delete(id); } }
    this.pasts.clear(); this.stands.clear();
    return [];
  }
}
/** The merge: the antichain of the united heads. */
export function join(store: Store, ...heads: readonly (readonly Hex[])[]): Hex[] { return store.frontier(heads.flat()); }

const same = (a: readonly Hex[], b: readonly Hex[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
/**
 * Commits in an order that puts parents before children, whatever order they came in and whatever they claim. Nothing here is verified yet: two may
 * claim one id, and what they claim as parents may run in a circle.
 */
function parentsFirst(xs: readonly unknown[]): unknown[] {
  const at = new Map<string, number[]>(), mark = new Uint8Array(xs.length), out: unknown[] = [];
  xs.forEach((x, i) => { const id = nameOf(x), l = at.get(id); if (l) l.push(i); else at.set(id, [i]); });
  for (let i = 0; i < xs.length; i++) {
    if (mark[i]) continue;
    const todo = [i];
    while (todo.length > 0) {
      const x = todo[todo.length - 1] as number;
      if (mark[x] !== 0) { if (mark[x] === 1) { mark[x] = 2; out.push(xs[x]); } todo.pop(); continue; }
      mark[x] = 1;
      for (const p of parentsOf(xs[x]).slice(0, LIMITS.parents)) if (typeof p === 'string') {
        for (const j of at.get(p) ?? []) if (mark[j] === 0) todo.push(j);
        // Once is enough: they are all on their way.
        at.delete(p);
      }
    }
  }
  return out;
}
