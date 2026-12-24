/** Sync between people who never agreed on a server: any channel that carries text will do. */
import { Refusal, by, canonical, checkCharter, checkHead, newKeys, sha256, short, uniq } from './bytes.js';
import { die } from './fixed.js';
import type { Bundle, Called, Charter, Commit, Head, Hex, IngestReport, Pubkey, UniverseId } from './types.js';
import type { Store } from './store.js';
import { schnorrSign, schnorrVerify } from '@interego/core/crypto';

export interface Channel { send(text: string): void | Promise<void>; onText(fn: (text: string) => void): () => void; close?(): void; /** Whether anything said now would go anywhere. Left out by a channel that cannot tell. */ up?(): boolean; /** Why nothing would, where whoever carries it has said. */ why?(): string | null }

/** Peers on this page that have been handed something and not finished with it. */
let working = 0;
const pause = (): Promise<void> => new Promise((ok) => { setTimeout(ok, 0); });
/** For whoever else answers on a channel after a wait of its own: `flush` of a hub in memory holds on until this is done. */
export async function atWork<T>(p: Promise<T>): Promise<T> { working++; try { return await p; } finally { working--; } }
/**
 * An in-memory channel between any number of peers, with optional loss, duplication and reordering for tests. `flush` delivers everything queued, in the shuffled order,
 * and whatever is said in answer, until nobody has anything more to say. drop and repeat are chances from 0 to 1.
 */
export function hub(opts: { readonly drop?: number; readonly repeat?: number; readonly shuffle?: boolean; readonly seed?: number } = {}): { join(): Channel; readonly sent: () => number; flush(): Promise<void> } {
  const { drop = 0, repeat = 0, shuffle = false, seed = 1 } = opts, all = new Set<Set<(text: string) => void>>();
  let queue: { readonly to: Set<(text: string) => void>; readonly text: string }[] = [], sent = 0, n = 0;
  const roll = (of: number): number => die(seed, 0x687562, n++, 0, of), chance = (p: number): boolean => p > 0 && roll(1_000_000) < p * 1_000_000;
  return {
    join() {
      const ears = new Set<(text: string) => void>();
      all.add(ears);
      return {
        send(text) {
          if (!all.has(ears)) return;
          sent++;
          for (const to of all) if (to !== ears && !chance(drop)) { queue.push({ to, text }); if (chance(repeat)) queue.push({ to, text }); }
        },
        onText(fn) { ears.add(fn); return () => { ears.delete(fn); }; },
        close() { all.delete(ears); ears.clear(); },
      };
    },
    sent: () => sent,
    async flush() {
      for (;;) {
        while (working > 0) await pause();
        const now = queue;
        if (now.length === 0) return;
        queue = [];
        if (shuffle) for (let i = now.length - 1; i > 0; i--) { const j = roll(i + 1), x = now[i] as typeof now[number]; now[i] = now[j] as typeof now[number]; now[j] = x; }
        for (const l of now) for (const fn of [...l.to]) fn(l.text);
      }
    },
  };
}

export interface PeerStats {
  readonly heard: number; readonly sent: number; readonly refused: IngestReport['refused'];
  /** Who has been heard from lately. `by` and `name` are what they say of themselves: a hello is not signed. `by` is empty when they gave no key. */
  readonly here: readonly { readonly by: Pubkey; readonly name: string; readonly universes: readonly { readonly u: UniverseId; readonly name: string }[]; /** Holds exactly what we do of what is shared. */ readonly inStep: boolean; /** Which of all the hellos heard here was their last. It is a higher one each time that they are heard. */ readonly last: number }[];
  /** Commits asked for and not yet given. */
  readonly waiting: number;
}

// ── what goes over the wire ─────────────────────────────────────────────────────────────
//
// hello  what I share, with a digest for each universe, and whose hellos I have made good. It carries a number of mine, and is signed over the numbers the others gave,
//        so that it says who is here now: one kept from before names numbers nobody asks for any more
// want   to one peer: tell me about these universes; give me these things; what lies under these commits that I may lack
// give   to whoever asked, heard by all: what a universe consists of, things, and the ids that lead up to a commit, oldest first
//
// Other things may be said on the same channel, scans among them (scans.ts). A peer lets those pass.
// Nothing is trusted: a store checks what is given, and everything else here only decides what to ask for next. Any letter may be lost, come twice, or come late.

/** Letters in one message, more or less: small enough for narrow roads. A single commit may be larger, and then goes alone. */
const LETTER = 60_000;
/** Longer than any message a peer here would write. Not opened. */
const MOST = 2_000_000;
/** Letters that may wait to be read. What comes on top is lost, and said again. */
const QUEUED = 16_000_000;
/** Things looked at in one go, at about 3 ms each, before the page gets its turn. */
const TURN = 6;
/** Ids in one list; universes one peer may offer; peers remembered; hellos of ours after which a silent peer is taken to have left. */
const IDS = 500, OFFERS = 500, PEERS = 64, GONE = 8;
/** Universes one channel may bring here for as long as it is open. Whoever wants more of them can leave it and join again. */
const WORLDS = 600;

type Raw = Readonly<Record<string, unknown>>;
const HEX64 = /^[0-9a-f]{64}$/, MARK = /^[0-9a-f]{16}$/, OURS = /^\{"plv":"(?:hello|want|give)"/;
const raw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? (v as readonly unknown[]) : []);
const isHex = (v: unknown): v is Hex => typeof v === 'string' && HEX64.test(v);
const isMark = (v: unknown): v is string => typeof v === 'string' && MARK.test(v);
const ids = (v: unknown, most = Infinity): Hex[] => { const out: Hex[] = []; for (const x of list(v)) { if (out.length >= most) break; if (isHex(x)) out.push(x); } return out; };
const idOf = (x: unknown): unknown => (raw(x) ? x['id'] : undefined);

/** What a universe consists of here: its charters, heads, the commits those name, and which of these nobody has given us. d covers all of it. */
interface About { readonly d: string; readonly charters: readonly Charter[]; readonly heads: readonly Head[]; readonly names: readonly Hex[]; readonly lost: readonly Hex[]; readonly commits: ReadonlySet<Hex> }
interface Told { readonly d: string; readonly charters: readonly Hex[]; readonly heads: readonly Hex[]; readonly names: readonly Hex[]; readonly lost: readonly Hex[] }
interface Other {
  readonly s: string; by: Pubkey; name: string; d: string;
  us: ReadonlyMap<UniverseId, { readonly name: string; readonly d: string }>;
  /** The digest of ours that they have made good. */
  ok: string;
  readonly told: Map<UniverseId, Told>;
  /** Commits they can give and we lack, oldest first, and how far into the list of such we have read. */
  need: readonly Hex[]; at: number;
  /** The last thing we asked of them, and whether they have had time to answer. */
  asked: string; fresh: boolean;
  /** The number they last wanted signed, and the key that has signed one of ours, or ''. */
  q: string; signs: boolean; proven: Pubkey;
  answered: string; quiet: number; last: number;
}
interface Job { readonly from: Other | undefined; readonly path: Raw | null; charters: readonly unknown[]; commits: readonly unknown[]; heads: readonly unknown[]; left: number; readonly added: { charters: number; heads: number; commits: number }; known: number; readonly refused: Map<string, IngestReport['refused'][number]> }
/** The end of a channel that belongs to a key. */
const from = (key: Pubkey, n: string): string => short(['plv end', key, n]);
/** What is signed of a hello: all of it. */
const greeting = (body: Raw): Hex => sha256(`plv hello\n${canonical(body)}`);
const signedBy = (sig: unknown, body: Raw, key: Pubkey): boolean => { try { return typeof sig === 'string' && /^[0-9a-f]{128}$/.test(sig) && schnorrVerify(sig, greeting(body), key); } catch { return false; } };
interface Want { readonly us: readonly UniverseId[]; readonly ids: readonly Hex[]; readonly under: readonly Hex[]; readonly have: readonly Hex[]; readonly at: number }

/**
 * Says what it has, asks for what it lacks, checks everything it is given. Converges whatever the order. It speaks only of universes `share` names, and
 * answers a request only for a commit in the past of one of them, a charter one of them needs, or a head of one of them.
 */
export class Peer {
  /** This end of this channel, for as long as it is open: made of our key and a number of its own, so that nobody else can speak from it. */
  private readonly s: string; private readonly n = newKeys('peer').pub.slice(0, 16);
  private readonly others = new Map<string, Other>();
  private readonly stop: () => void;
  private readonly memo = new Map<UniverseId, About | null>();
  /** Commits that came to us over this channel. Everyone on it has heard of these. */
  private readonly came = new Set<Hex>();
  /** Heads that came and were judged, taken or not. Those a seal refused must not be asked for again. */
  private readonly judged = new Set<Hex>();
  /** Charters that were taken from nobody, because of what they were begun from. */
  private readonly unwanted = new Set<UniverseId>();
  private readonly refused = new Map<string, IngestReport['refused'][number]>();
  private readonly inbox: string[] = [];
  private queued = 0; private job: Job | null = null;
  private hellos = 0; private spent = 0; private timer: ReturnType<typeof setTimeout> | null = null; private running = false; private counted = false; private shut = false;
  private heard = 0; private sent = 0; private last = ''; private worlds = 0;
  /** The numbers we have asked to have signed, latest first. */
  private readonly asks: string[] = [newKeys('peer').pub.slice(0, 16)];

  constructor(private readonly store: Store, private readonly channel: Channel, private readonly opts: { readonly share: () => readonly UniverseId[]; /** Without `priv` nobody can be sure that it is you. */ readonly me?: { readonly pub: Pubkey; readonly name: string; readonly priv?: Hex }; readonly onChange?: (r: IngestReport) => void }) {
    this.s = opts.me?.priv === undefined ? this.n : from(opts.me.pub, this.n);
    this.stop = channel.onText((text) => { this.hear(text); });
  }
  /** Safe to repeat, and it must be repeated: a message may be lost. It carries a digest of heads and of what is still wanted; a peer with the same digest stays silent. The page calls it every 4 seconds while visible. */
  hello(): void {
    if (this.shut) return;
    this.memo.clear();
    this.asks.unshift(newKeys('peer').pub.slice(0, 16)); this.asks.length = Math.min(this.asks.length, GONE);
    for (const p of [...this.others.values()]) if (++p.quiet > GONE) this.others.delete(p.s);
    this.announce();
    for (const p of this.others.values()) this.ask(p, true);
  }
  stats(): PeerStats {
    const parked = new Set(this.store.parked()), lacks = new Set<Hex>(), d = this.digest();
    for (const p of this.others.values()) for (const x of [...p.need, ...[...p.us.keys()].flatMap((u) => (this.wants(u, p) ? p.told.get(u)?.names ?? [] : []))]) if (!this.store.commits.has(x) && !parked.has(x)) lacks.add(x);
    return {
      heard: this.heard, sent: this.sent, refused: [...this.refused.values()], waiting: lacks.size,
      here: [...this.others.values()].map((p) => ({
        by: p.proven, name: p.name, universes: [...p.us].map(([u, e]) => ({ u, name: this.store.charters.get(u)?.name ?? e.name })), inStep: p.d === d || (p.ok === d && this.lacking(p) === null), last: p.last,
      })),
    };
  }
  /** What those here call themselves, by the key each has shown to be theirs: for a key nobody has written a name for yet. */
  names(): readonly (readonly [Pubkey, string])[] { return [...this.others.values()].flatMap((p) => (p.proven !== '' && p.name.trim() !== '' ? [[p.proven, p.name] as const] : [])); }
  /** Stops listening. The channel stays open: whoever opened it closes it. */
  close(): void {
    this.shut = true; this.stop();
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null; this.job = null; this.inbox.length = 0; this.count(false);
  }

  // ── what we have ──
  private about(u: UniverseId): About | null {
    let a = this.memo.get(u);
    if (a === undefined) {
      if (this.store.charters.has(u)) {
        const b = this.store.bundle([u]), names = uniq(b.heads.flatMap((h) => h.heads)), lost = names.filter((x) => !this.store.commits.has(x));
        a = { charters: b.charters, heads: b.heads, names, lost, commits: new Set(b.commits.map((c) => c.id)), d: short([u, b.charters.map((c) => c.id), b.heads.map((h) => h.id), lost]) };
      } else a = null;
      this.memo.set(u, a);
    }
    return a;
  }
  /** What may be spoken of, asked afresh every time: somebody may have stopped sharing since. */
  private shared(): (readonly [UniverseId, About])[] { return uniq(this.opts.share()).flatMap((u) => { const a = this.about(u); return a ? [[u, a] as const] : []; }).slice(0, OFFERS); }
  private digest(): string { return short(this.shared().map(([u, a]) => [u, a.d])); }

  // ── what we lack ──
  /** What to ask of a peer next, or null when we hold everything it has told us of and can give. */
  private lacking(p: Other): Want | null {
    const { store } = this, us: UniverseId[] = [], things: Hex[] = [], ends: Hex[] = [];
    for (const [u, e] of p.us) {
      if (!this.wants(u, p)) continue;
      const own = this.about(u), t = p.told.get(u);
      if (own?.d === e.d) continue;
      if (!t) { us.push(u); continue; }
      for (const x of t.charters) if (!store.charters.has(x)) things.push(x);
      for (const x of t.heads) if (!this.judged.has(x) && !own?.heads.some((h) => h.id === x)) things.push(x);
      for (const x of t.names) if (!store.commits.has(x) && !t.lost.includes(x)) ends.push(x);
    }
    const parked = p.need.length > 0 ? new Set(store.parked()) : null;
    p.need = p.need.filter((x) => !store.commits.has(x) && !parked?.has(x));
    const under = p.need.length > 0 ? [] : uniq(ends).slice(0, IDS);
    if (us.length + things.length + p.need.length + under.length === 0) return null;
    return { us: us.slice(0, IDS), ids: [...uniq(things), ...p.need].slice(0, IDS), under, have: under.length > 0 ? this.have() : [], at: under.length > 0 ? p.at : 0 };
  }
  /** Not one that somebody here let go of, or that was begun from one of those, nor any more new ones than a channel may bring. */
  private wants(u: UniverseId, p: Other): boolean {
    const { store } = this, no = (x: UniverseId): boolean => !store.charters.has(x) && (store.forgotten.has(x) || this.unwanted.has(x) || this.worlds >= WORLDS);
    return !no(u) && !p.told.get(u)?.charters.some(no);
  }
  /** Where we stand, in commits this channel knows of anyway: what else we hold is nobody's business. It only spares the other side a longer list. */
  private have(): Hex[] {
    const tips = [...this.came, ...this.shared().flatMap(([, a]) => a.names)].filter((x) => this.store.commits.has(x));
    return this.store.frontier(tips).slice(0, IDS);
  }
  /** Asks once for each thing we find lacking, and again only at a hello, when the answer has had time to come and has not. */
  private ask(p: Other, again: boolean): void {
    let w = this.lacking(p);
    if (!w) { p.asked = ''; p.at = 0; return; }
    if (short(w) === p.asked) {
      if (!again) return;
      if (p.fresh) { p.fresh = false; return; }
      if (p.at > 0) { p.at = 0; w = this.lacking(p) ?? w; }
    }
    p.asked = short(w); p.fresh = true;
    this.say({ plv: 'want', s: this.s, to: p.s, ...w });
  }

  // ── speaking ──
  private say(m: Raw): void { this.post(JSON.stringify(m)); }
  private post(text: string): void {
    this.sent++;
    // Not sent is the same as lost, and is said again.
    try { void Promise.resolve(this.channel.send(text)).catch(() => undefined); } catch { /* The same. */ }
  }
  private announce(): void {
    const us = this.shared().map(([u, a]) => [u, this.store.charters.get(u)?.name ?? '', a.d] as const), ok = this.good();
    this.last = short([us.map((x) => [x[0], x[2]]), ok]);
    const { me } = this.opts, to = [...this.others.values()].filter((p) => p.q !== '').map((p) => [p.s, p.q] as const).sort((a, b) => by(a[0], b[0]));
    const body: Raw = { plv: 'hello', s: this.s, ...(me ? { by: me.pub, name: me.name } : {}), us, ok, n: this.n, q: this.asks[0], to };
    this.say(me?.priv === undefined ? body : { ...body, sig: schnorrSign(greeting(body), me.priv) });
  }
  /** Those whose hellos we have made good, by the digest they had. */
  private good(): (readonly [string, string])[] { return [...this.others.values()].filter((p) => this.lacking(p) === null).map((p) => [p.s, p.d] as const).sort((a, b) => by(a[0], b[0])); }
  private answer(m: Raw): void {
    const { store } = this, shared = this.shared(), told: Raw[] = [], parts: Record<'charters' | 'heads' | 'commits', string[]> = { charters: [], heads: [], commits: [] }, given = new Set<Hex>();
    let size = 0;
    const put = (to: keyof typeof parts, x: Charter | Head | Commit): void => {
      if (given.has(x.id) || size >= LETTER) return;
      const t = JSON.stringify(x);
      if (size > 0 && size + t.length > LETTER) { size = LETTER; return; }
      given.add(x.id); parts[to].push(t); size += t.length;
    };
    const us = new Set(ids(m['us'], IDS));
    for (const [u, a] of shared) if (us.has(u) && size < LETTER) {
      const t = { u, d: a.d, charters: a.charters.map((c) => c.id), heads: a.heads.map((h) => h.id), names: a.names, lost: a.lost };
      told.push(t); size += JSON.stringify(t).length;
      for (const c of a.charters) put('charters', c);
      for (const h of a.heads) put('heads', h);
    }
    const mayHave = (id: Hex): boolean => shared.some(([, a]) => a.commits.has(id));
    for (const id of ids(m['ids'], IDS)) {
      const c = store.commits.get(id);
      if (c && mayHave(id)) { put('commits', c); continue; }
      for (const [, a] of shared) { const x = a.charters.find((y) => y.id === id), h = a.heads.find((y) => y.id === id); if (x) put('charters', x); if (h) put('heads', h); if (x ?? h) break; }
    }
    let path: Raw | null = null;
    const under = ids(m['under'], IDS).filter(mayHave);
    if (under.length > 0) {
      const theirs = store.closure(ids(m['have'], IDS).filter((x) => store.commits.has(x))), order = store.inOrder([...store.closure(under)].filter((x) => !theirs.has(x)));
      const at = typeof m['at'] === 'number' && Number.isSafeInteger(m['at']) && m['at'] >= 0 ? m['at'] : 0, page = order.slice(at, at + IDS);
      if (page.length > 0) { path = { at, of: order.length, ids: page }; size += page.length * 67; for (const id of page) put('commits', store.commits.get(id) as Commit); }
    }
    if (told.length === 0 && given.size === 0 && !path) return;
    // Each was written once already, to see how long it is.
    this.post(`{"plv":"give","s":"${this.s}","to":${JSON.stringify(m['s'])},"told":${JSON.stringify(told)},"path":${JSON.stringify(path)},${(['charters', 'heads', 'commits'] as const).map((k) => `"${k}":[${parts[k].join()}]`).join()}}`);
  }

  // ── listening ──
  private hear(text: unknown): void {
    if (this.shut || typeof text !== 'string' || text.length > MOST || !OURS.test(text) || this.queued + text.length > QUEUED) return;
    this.inbox.push(text); this.queued += text.length;
    this.run();
  }
  /** Reads what has come, a few things at a time, and lets the page have its turn between. */
  private run(): void {
    if (this.running) return;
    this.running = true;
    try {
      while (this.spent < TURN && !this.shut) {
        if (this.job) { this.step(this.job); continue; }
        const text = this.inbox.shift();
        if (text === undefined) break;
        this.queued -= text.length; this.spent++;
        this.read(text);
      }
    } finally {
      this.running = false;
      if (!this.shut) {
        this.count(this.job !== null || this.inbox.length > 0);
        if (this.spent > 0) this.timer ??= setTimeout(() => { this.timer = null; this.spent = 0; this.run(); }, 0);
      }
    }
  }
  private count(busy: boolean): void { if (busy !== this.counted) { this.counted = busy; working += busy ? 1 : -1; } }

  private read(text: string): void {
    let m: unknown;
    try { m = JSON.parse(text); } catch { return; }
    if (!raw(m) || !isMark(m['s']) || m['s'] === this.s) return;
    this.heard++;
    if (m['plv'] === 'hello') this.meet(m, m['s']);
    else if (m['plv'] === 'want') { if (m['to'] === this.s) this.answer(m); }
    else if (m['plv'] === 'give') {
      const from = this.others.get(m['s']);
      for (const t of list(m['told'])) if (raw(t) && isHex(t['u']) && isMark(t['d']) && from?.us.get(t['u'])?.d === t['d']) from.told.set(t['u'], { d: t['d'], charters: ids(t['charters']), heads: ids(t['heads']), names: ids(t['names']), lost: ids(t['lost']) });
      // Whoever it was meant for, it was said aloud, and we would only have to ask for it ourselves.
      this.job = { from, path: m['to'] === this.s && raw(m['path']) ? m['path'] : null, charters: list(m['charters']), commits: list(m['commits']).filter(raw), heads: list(m['heads']), left: Infinity, added: { charters: 0, heads: 0, commits: 0 }, known: 0, refused: new Map() };
    }
  }
  private meet(m: Raw, s: string): void {
    let p = this.others.get(s);
    const { sig, ...body } = m, key = isHex(m['by']) ? m['by'] : '', met = p !== undefined, now = list(m['to']).slice(0, PEERS).some((x) => { const [who, q] = list(x); return who === this.s && this.asks.includes(q as string); });
    if (sig !== undefined) { this.spent++; if (key === '' || !isMark(m['n']) || from(key, m['n']) !== s || !signedBy(sig, body, key)) return; }
    // Whoever has shown whose they are goes on doing so. A letter that anybody could have written in their name, or kept from before, is not theirs.
    if (p && ((p.proven !== '' && !now) || (p.signs && sig === undefined))) return;
    if (!p) {
      if (this.others.size >= PEERS) { const out = [...this.others.values()].sort((a, b) => b.quiet - a.quiet || by(a.s, b.s))[0]; if (out) this.others.delete(out.s); }
      this.others.set(s, p = { s, by: '', name: '', d: '', us: new Map(), ok: '', told: new Map(), need: [], at: 0, asked: '', fresh: false, q: '', signs: false, proven: '', answered: '', quiet: 0, last: 0 });
    }
    const us = new Map<UniverseId, { readonly name: string; readonly d: string }>();
    for (const x of list(m['us']).slice(0, OFFERS)) { const [u, name, d] = list(x); if (isHex(u) && typeof name === 'string' && isMark(d)) us.set(u, { name: name.slice(0, 120), d }); }
    p.quiet = 0; p.last = ++this.hellos; p.us = us; p.d = short([...us].map(([u, e]) => [u, e.d]));
    p.by = key; p.name = typeof m['name'] === 'string' ? m['name'].slice(0, 120) : ''; p.q = isMark(m['q']) ? m['q'] : '';
    if (sig !== undefined) { p.signs = true; if (now) p.proven = key; }
    p.ok = ''; for (const x of list(m['ok']).slice(0, PEERS)) { const [who, d] = list(x); if (who === this.s && isMark(d)) p.ok = d; }
    for (const [u, t] of p.told) if (us.get(u)?.d !== t.d) p.told.delete(u);
    this.ask(p, true);
    // They have not heard, or not yet made good, what we have. Said once for each state the two of us are in; the rest is up to the next hello.
    const d = this.digest(), state = `${p.d} ${p.ok} ${d}`;
    if ((p.d !== d && p.ok !== d && p.answered !== state) || (!met && p.q !== '' && this.opts.me?.priv !== undefined)) { p.answered = state; this.announce(); }
  }
  /** Checks and takes in as much of what was given as this turn has room for. */
  private step(j: Job): void {
    const { store } = this, room = TURN - this.spent, tally = (r: IngestReport): void => {
      j.added.charters += r.added.charters; j.added.commits += r.added.commits; j.added.heads += r.added.heads; j.known += r.known;
      for (const x of r.refused) j.refused.set(`${x.id} ${x.why}`, x);
    };
    if (j.charters.length > 0) {
      const fresh = this.worlds >= WORLDS ? j.charters.filter((x) => !store.charters.has(idOf(x) as Hex)) : [], now = fresh.length > 0 ? [] : j.charters.slice(0, room);
      j.charters = fresh.length > 0 ? j.charters.filter((x) => !fresh.includes(x)) : j.charters.slice(room); this.spent += Math.max(1, now.length);
      if (fresh.length > 0) { j.refused.set('full', { id: '?', why: `${WORLDS} universes have come over this channel already, and no more are taken from it.`, next: 'Let go of those you do not want, leave the channel, and join it again.' }); return; }
      const r = store.ingest({ charters: now as readonly Charter[] }); this.worlds += r.added.charters; tally(r);
      // Refused though nothing is wrong with it: it is not wanted here.
      if (store.forgotten.size > 0) for (const x of now) { const id = idOf(x); if (isHex(id) && !store.charters.has(id) && checkCharter(x).ok) this.unwanted.add(id); }
      return;
    }
    if (j.commits.length > 0) {
      const r = store.ingest({ commits: j.commits as readonly Commit[] }, { max: room });
      tally(r);
      this.spent += r.left > 0 ? room : Math.min(room, 1 + r.added.commits + r.refused.length);
      // When it has no room for more that wait, what is left goes the way of a lost letter.
      if (r.left > 0 && (r.left < j.left || r.added.commits > 0)) { j.left = r.left; return; }
      const parked = new Set(r.parked);
      for (const x of j.commits) { const id = idOf(x); if (isHex(id) && (store.commits.has(id) || parked.has(id))) this.came.add(id); }
      j.commits = [];
      return;
    }
    if (j.heads.length > 0) {
      const now = j.heads.slice(0, room), r = store.ingest({ heads: now as readonly Head[] }), no = new Set(r.refused.map((x) => x.id));
      j.heads = j.heads.slice(room); this.spent += now.length; tally(r);
      // One that was forged says nothing about the real one, which is still wanted.
      for (const x of now) { const id = idOf(x); if (isHex(id) && (!no.has(id) || checkHead(x).ok)) this.judged.add(id); }
      return;
    }
    this.job = null; this.finish(j);
  }
  private finish(j: Job): void {
    const p = j.from, { added } = j, report: IngestReport = { added, known: j.known, left: 0, parked: this.store.parked(), refused: [...j.refused.values()] };
    for (const [k, x] of j.refused) { this.refused.delete(k); this.refused.set(k, x); }
    for (const k of this.refused.keys()) { if (this.refused.size <= 100) break; this.refused.delete(k); }
    if (added.charters + added.heads + added.commits > 0) this.memo.clear();
    if (p && j.path) {
      const at = j.path['at'], of = j.path['of'], page = ids(j.path['ids'], IDS), parked = new Set(report.parked), lack = page.filter((x) => !this.store.commits.has(x) && !parked.has(x));
      if (lack.length > 0) { p.need = lack; p.at = 0; }
      // All of these we had. No list we hold everything on can be longer than what we hold.
      else if (at === p.at && typeof of === 'number' && page.length > 0 && p.at + page.length < Math.min(of, this.store.commits.size + 1)) p.at += page.length;
    }
    for (const q of this.others.values()) this.ask(q, false);
    if (added.charters + added.heads + added.commits + report.refused.length > 0) this.opts.onChange?.(report);
    // Tells the others that we have what they said, and what we now have ourselves.
    if (!this.shut && this.good().length === this.others.size && short([this.shared().map(([u, a]) => [u, a.d]), this.good()]) !== this.last) this.announce();
  }
}

// ── a universe as a piece of text ───────────────────────────────────────────────────────

/** JSON, a line to each thing in it, so that two copies can be compared by eye and no program has to break a line where it hurts. */
export function writeBundle(b: Bundle): string {
  const part = (k: 'charters' | 'heads' | 'commits'): string => `"${k}":[${b[k].map((x) => `\n${canonical(x)}`).join()}]`;
  return `{"plv":1,${b.leans ? `"leans":${canonical(b.leans)},\n` : ''}${part('charters')},\n${part('heads')},\n${part('commits')}${b.names && b.names.length > 0 ? `,\n"names":[${b.names.map((x) => `\n${canonical(x)}`).join()}]` : ''}}\n`;
}
const OPENS = /\{\s*"(?:plv|charters|heads|commits)"\s*:/g;
/** Where the object that begins at `from` ends, or -1. */
const closes = (text: string, from: number): number => {
  let deep = 0, quoted = false;
  for (let i = from; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (quoted) { if (c === 92) i++; else if (c === 34) quoted = false; }
    else if (c === 34) quoted = true;
    else if (c === 123 || c === 91) deep++;
    else if ((c === 125 || c === 93) && --deep === 0) return i;
  }
  return -1;
};
/**
 * Parses untrusted text. Throws a Refusal, never anything else. Finds a bundle inside surrounding words, as a pasted message has; more than one are taken together.
 * Lines a mail program quoted or broke are put back. Nothing in it has been checked yet: that is for Store.ingest.
 */
export function readBundle(text: string): Bundle {
  const none = (): Refusal => new Refusal('no-bundle', 'There is no universe in that text.', 'Give the whole of it: what "Copy this universe" gave on a page, or the file that export or publish wrote on the command line.');
  if (typeof text !== 'string') throw none();
  if (text.length > 4 * QUEUED) throw new Refusal('too-large', 'That is more text than can be read here at once.', 'Ask for one universe at a time.');
  // No line of a bundle is broken inside a name or a word, so a break and the marks a mail program puts after it carry nothing.
  const flat = text.replace(/\r?\n(?:[ \t]*>[ \t]?)*/g, ''), out = { charters: [] as unknown[], heads: [] as unknown[], commits: [] as unknown[], names: [] as unknown[] }, on = new Set<Hex>(), of = new Set<string>();
  let found = 0, cut = false, newer = false, at = 0;
  // Text can be made to look like the start of a bundle a great many times. A few false starts are enough.
  for (let tries = 0; tries < 32; tries++) {
    OPENS.lastIndex = at;
    const m = OPENS.exec(flat);
    if (!m) break;
    const end = closes(flat, m.index);
    at = m.index + 1;
    if (end < 0) { cut = true; continue; }
    let b: unknown;
    try { b = JSON.parse(flat.slice(m.index, end + 1)); } catch { cut = true; continue; }
    if (!raw(b) || b['plv'] === undefined) continue;
    if (b['plv'] !== 1) { if (typeof b['plv'] === 'number') newer = true; continue; }
    at = end + 1; found++;
    for (const k of ['charters', 'heads', 'commits', 'names'] as const) for (const x of list(b[k])) out[k].push(x);
    const leans = b['leans']; if (raw(leans)) { for (const x of ids(leans['on'], IDS)) on.add(x); for (const x of list(leans['of']).slice(0, OFFERS)) if (typeof x === 'string') of.add(x.slice(0, 120)); }
  }
  if (found > 0) return { plv: 1, charters: out.charters as Charter[], heads: out.heads as Head[], commits: out.commits as Commit[], ...(out.names.length > 0 ? { names: out.names as Called[] } : {}), ...(on.size > 0 ? { leans: { on: [...on], of: [...of] } } : {}) };
  if (newer) throw new Refusal('newer', 'This was written by a newer copy of the engine than this one.', 'Load the page again, or ask for it in version 1 of the format.');
  if (cut) throw new Refusal('cut-off', 'There is the beginning of a universe in that text, and not all of it.', 'Copy it again from the first bracket to the last. If it is too long for where it was sent, send it as a file.');
  throw none();
}
