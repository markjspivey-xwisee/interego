/**
 * Scans: things drawn from splats somebody brought, and how the files get from one person to another.
 *
 * A claim names a file and never holds it: `scan {hash, splats, bytes}`. The file goes by itself. It is addressed by the sha256 of its bytes, kept on the device,
 * asked for by that hash of whoever is on a channel, sent in parts, and thrown away unless it is what its name says. What is in it is another matter: splat/cloud.ts
 * opens it, and opens nothing larger than LIMITS allow.
 */
import { Refusal, newKeys } from './bytes.js';
import { atWork } from './fed.js';
import type { Channel } from './fed.js';
import type { Hex, Id, Pubkey, View } from './types.js';
import { LIMITS, scanOf } from './vocab.js';
import type { Scan } from './vocab.js';
export { scanOf } from './vocab.js';
export type { Scan } from './vocab.js';

/** A scan as it is claimed of something here, and by whom: those are the people to ask for it. */
export interface Claimed extends Scan { readonly on: Id; readonly name: string; readonly who: readonly Pubkey[]; /** Whose work it is said to be, and on what terms. */ readonly credit: readonly string[] }
/** Every scan something in a universe is drawn from, sides of a dispute and guesses included. What was taken back is not among them, and is handed to nobody. */
export function scansIn(view: View): readonly Claimed[] {
  const text = (s: Id, p: string): string[] => view.of(s, p).flatMap((f) => (typeof f.o === 'string' && f.m !== 'Counterfactual' ? [f.o] : []));
  return view.facts.flatMap((f) => { const scan = f.p === 'scan' && f.m !== 'Counterfactual' ? scanOf(f.o) : null; return scan ? [{ ...scan, on: f.s, name: text(f.s, 'name')[0] ?? f.s, who: f.who, credit: text(f.s, 'credit') }] : []; });
}

const many = (n: number, one: string): string => `${String(n).replace(/\B(?=(\d{3})+$)/g, ',')} ${one}${n === 1 ? '' : 's'}`;
/** How long a file is, in words. */
export const weight = (bytes: number): string => (bytes < 1000 ? many(bytes, 'byte') : bytes < 1_000_000 ? `${Math.round(bytes / 1000)} kB` : `${(Math.round(bytes / 100_000) / 10).toFixed(1)} MB`);
/** What whoever hands over the text of a universe should know. Empty when nothing in it is drawn from a scan. */
export function apart(all: readonly Scan[]): string {
  const files = new Map(all.map((s) => [s.hash, s.bytes])), total = [...files.values()].reduce((a, b) => a + b, 0);
  return files.size === 0 ? '' : files.size === 1
    ? `One thing in it is drawn from a scan, and a scan does not travel in the text. It is ${weight(total)}. Whoever takes this in can ask you for it while you are both here, and until then the thing is drawn by its form.`
    : `${files.size} files of scans go with it, and scans do not travel in the text. They are ${weight(total)} together. Whoever takes this in can ask you for them while you are both here, and until then those things are drawn by their form.`;
}

// ── files on this device ────────────────────────────────────────────────────────────────

/** Where files outlive the page. It proves nothing: whatever is taken from it is checked again. */
export interface Cupboard {
  get(hash: Hex): Promise<Uint8Array | null>;
  /** `mine`: brought by whoever sits here, and never thrown out to make room for somebody else's. */
  put(hash: Hex, bytes: Uint8Array, mine: boolean): Promise<void>;
  drop(hash: Hex): Promise<void>;
  list(): Promise<readonly { readonly hash: Hex; readonly bytes: number }[]>;
}
/** A cupboard that lasts as long as the page, and holds so much. */
export function inMemory(most = 48_000_000): Cupboard {
  const all = new Map<Hex, { readonly bytes: Uint8Array; readonly mine: boolean }>();
  return {
    get: async (h) => all.get(h)?.bytes ?? null, drop: async (h) => { all.delete(h); }, list: async () => [...all].map(([hash, x]) => ({ hash, bytes: x.bytes.length })),
    async put(hash, bytes, mine) {
      const over = (): number => [...all.values()].reduce((n, x) => n + x.bytes.length, bytes.length) - most;
      const had = all.get(hash); all.delete(hash);
      for (const [h, x] of [...all]) { if (over() <= 0) break; if (!x.mine) all.delete(h); }
      if (over() > 0) throw new Refusal('no-room', 'There is no more room here for scans.', 'Take one of yours off this device first.');
      all.set(hash, { bytes, mine: mine || had?.mine === true });
    },
  };
}
/** The name of a file: sha256 of its bytes. */
export async function hashOf(bytes: Uint8Array): Promise<Hex> {
  const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
  if (!subtle) throw new Refusal('no-hashing', 'This page was opened in a way that keeps it from checking files.', 'Open it over https, or from a file on this device.');
  return [...new Uint8Array(await subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ── what goes over the wire ─────────────────────────────────────────────────────────────
//
// ask    to all: who has the file of this name?
// have   to whoever asked: I have, and it is so long
// get    to one who has: give me these parts of it
// part   heard by all: one part
//
// It is asked of one at a time, so that when a file turns out not to be what its name says, it is known who sent it. Letters may be lost, come twice, or come late.

/** Bytes in a part: sixty thousand letters, the size of a letter in fed.ts. */
const PART = 45_000;
/** Parts asked for and not yet come; files being fetched at once; who has it, remembered per file; files given up on after so many senders; beats without a new part before somebody else is asked. */
const AHEAD = 4, AT_ONCE = 3, HOLDERS = 16, TRIES = 6, QUIET = 3;
/** Parts promised to others on one channel. What is asked for on top is not sent, and is asked for again. */
const OWED = 48;
const HEX64 = /^[0-9a-f]{64}$/, MARK = /^[0-9a-f]{16}$/;
type Raw = Readonly<Record<string, unknown>>;

interface Road { readonly channel: Channel; stop: () => void; readonly owed: { readonly to: string; readonly hash: Hex; readonly i: number }[]; sending: boolean; shut: boolean }
interface Holder { readonly road: Road; readonly s: string; bytes: number; bad: number }
interface Errand {
  readonly hash: Hex; readonly holders: Map<string, Holder>; from: Holder | null; parts: (Uint8Array | undefined)[]; left: number;
  readonly asked: Set<number>; tries: number; /** Something new came since the last beat. */ moved: boolean; quiet: number; beats: number; checking: boolean;
}
/** Where a file is: here; on its way, so many parts of so many; asked for, and nobody has answered; waiting its turn; given up on, because nobody sent the file that was named; or never asked for. `unfit`: it is the file that was named, and it cannot be opened. */
export type Whereabouts = { readonly at: 'here' } | { readonly at: 'unfit'; readonly why: string } | { readonly at: 'coming'; readonly have: number; readonly of: number } | { readonly at: 'asked' } | { readonly at: 'waiting' } | { readonly at: 'spoiled'; readonly tries: number } | { readonly at: 'away' };

/**
 * The files on this device and the errands out for more of them, over any number of channels. Nothing is fetched until it is wanted, and nothing is said of having
 * a file, or given, unless `may` allows it: the page allows what is claimed in a universe it shares.
 */
export class Scans {
  private readonly s = newKeys('scans').pub.slice(0, 16);
  private readonly known = new Map<Hex, number>();
  private readonly roads = new Set<Road>();
  private readonly errands = new Map<Hex, Errand>();
  private readonly spoiled = new Map<Hex, number>();
  private readonly bad = new Map<Hex, string>();
  private readonly passing = inMemory(24_000_000);
  private readonly turned: { readonly hash: Hex; readonly why: string }[] = [];
  /** Settles when what the cupboard holds is known. */
  readonly ready: Promise<void>;
  constructor(private readonly o: { readonly keep?: Cupboard; readonly may: (hash: Hex) => boolean; /** A file came, or was found not to be what it was called: ask `where`. */ readonly onChange?: (hash: Hex) => void }) {
    this.ready = o.keep ? o.keep.list().then((all) => { for (const x of all) if (!this.known.has(x.hash)) this.known.set(x.hash, x.bytes); }).catch(() => { /* Then nothing is kept here. */ }) : Promise.resolve();
  }

  /** Takes in a file whoever sits here brought. Gives back its name. */
  async bring(bytes: Uint8Array): Promise<Hex> {
    if (bytes.length === 0 || bytes.length > LIMITS.scanBytes) throw new Refusal('too-large', `That file is ${weight(bytes.length)}; ${weight(LIMITS.scanBytes)} is the most a scan may be.`, 'Thin it first.');
    const hash = await hashOf(bytes);
    await this.keep(hash, bytes, true);
    return hash;
  }
  private async keep(hash: Hex, bytes: Uint8Array, mine: boolean): Promise<void> {
    this.known.set(hash, bytes.length); this.spoiled.delete(hash); this.errands.delete(hash);
    await this.passing.put(hash, bytes, false);
    if (this.o.keep) try { await this.o.keep.put(hash, bytes, mine); } catch (e) { if (mine) throw e; /* Somebody else's can be asked for again. It is here until the page closes. */ }
  }
  /** The bytes, when they are here and are what their name says. */
  async bytes(hash: Hex): Promise<Uint8Array | null> {
    await this.ready;
    const near = await this.passing.get(hash);
    if (near) return near;
    if (!this.known.has(hash)) return null;
    const b = await this.o.keep?.get(hash).catch(() => null) ?? null;
    if (b && b.length <= LIMITS.scanBytes && await hashOf(b) === hash) { await this.passing.put(hash, b, false); return b; }
    this.known.delete(hash); if (b) await this.o.keep?.drop(hash).catch(() => undefined);
    return null;
  }
  /** Takes it off this device. Whoever has a copy still has it. */
  async forget(hash: Hex): Promise<void> { this.known.delete(hash); this.errands.delete(hash); await this.passing.drop(hash); await this.o.keep?.drop(hash); this.o.onChange?.(hash); }
  has(hash: Hex): boolean { return this.known.has(hash); }
  /** The file is what it was called, and nobody could open it, for the reason the reader gave. It is not passed on. */
  unfit(hash: Hex, why: string): void { this.bad.set(hash, why); this.o.onChange?.(hash); }
  private mayGive(hash: Hex): boolean { return !this.bad.has(hash) && this.o.may(hash); }
  where(hash: Hex): Whereabouts {
    const why = this.bad.get(hash); if (why !== undefined) return { at: 'unfit', why };
    if (this.known.has(hash)) return { at: 'here' };
    const e = this.errands.get(hash), t = this.spoiled.get(hash);
    if (e) return e.from ? { at: 'coming', have: e.parts.length - e.left, of: e.parts.length } : this.active().includes(e) ? { at: 'asked' } : { at: 'waiting' };
    return t !== undefined ? { at: 'spoiled', tries: t } : { at: 'away' };
  }
  /** What the card of a thing drawn from a scan says of it. `ask`: the names of those who claimed it, who are the likeliest to have it. */
  says(scan: Scan, ask: readonly string[] = []): string {
    const w = this.where(scan.hash), names = ask.length <= 1 ? ask[0] ?? '' : `${ask.slice(0, -1).join(', ')} or ${ask[ask.length - 1] ?? ''}`, whom = names === '' ? 'Whoever gave you this world may have it.' : `Ask ${names}, and be here at the same time.`;
    switch (w.at) {
      case 'here': return `Drawn from a scan of ${many(scan.splats, 'splat')}, ${weight(scan.bytes)}.`;
      case 'unfit': return `Drawn from a scan that cannot be opened. ${w.why}`;
      case 'coming': return `Drawn from a scan that is on its way: ${w.have} of ${many(w.of, 'part')}.`;
      case 'spoiled': return `Drawn from a scan that is not here. ${w.tries === 1 ? 'What was sent for it was another file' : `${w.tries} times another file was sent for it`}, and was thrown away. ${whom}`;
      default: return `Drawn from a scan that is not here yet (${weight(scan.bytes)}). ${w.at === 'away' || this.roads.size === 0 ? '' : 'Nobody here now has said they have it. '}${whom}`;
    }
  }
  /** Files that were sent and thrown away, the latest last. */
  refused(): readonly { readonly hash: Hex; readonly why: string }[] { return this.turned; }
  /** How much is kept here. */
  held(): { readonly files: number; readonly bytes: number } { return { files: this.known.size, bytes: [...this.known.values()].reduce((a, b) => a + b, 0) }; }

  // ── asking ──
  /** Sends for a file that is not here. Safe to repeat. After a file was given up on, this begins afresh. */
  want(hash: Hex): void {
    if (!HEX64.test(hash) || this.known.has(hash) || this.errands.has(hash)) return;
    void atWork(this.ready.then(() => {
      if (this.known.has(hash) || this.errands.has(hash)) return;
      this.spoiled.delete(hash);
      const e: Errand = { hash, holders: new Map(), from: null, parts: [], left: 0, asked: new Set(), tries: 0, moved: false, quiet: 0, beats: 0, checking: false };
      this.errands.set(hash, e); this.o.onChange?.(hash);
      if (this.active().includes(e)) this.shout(e);
    }));
  }
  /** Nobody is waiting for it any more. */
  leave(hash: Hex): void { if (this.errands.delete(hash)) this.next(); }
  private active(): Errand[] { return [...this.errands.values()].slice(0, AT_ONCE); }
  private shout(e: Errand): void { for (const r of this.roads) this.say(r, { ask: e.hash }); }
  private next(): void { for (const e of this.active()) if (!e.from && e.holders.size === 0) this.shout(e); }
  /** Joins a channel others are on; a Peer may be on it too. Gives back how to leave it. The channel stays open: whoever opened it closes it. */
  join(channel: Channel): () => void {
    const road: Road = { channel, stop: () => undefined, owed: [], sending: false, shut: false };
    road.stop = channel.onText((t) => { this.hear(road, t); });
    this.roads.add(road);
    for (const e of this.active()) if (!e.from) this.say(road, { ask: e.hash });
    return () => {
      road.shut = true; road.stop(); road.owed.length = 0; this.roads.delete(road);
      for (const e of this.errands.values()) { for (const [k, h] of e.holders) if (h.road === road) e.holders.delete(k); if (e.from?.road === road) this.turnTo(e); }
    };
  }
  /** Must be called every few seconds while anything is wanted, as Peer.hello must, and with it: whatever was lost is asked for again, and whoever has gone silent is left. */
  beat(): void {
    for (const e of this.active()) {
      if (e.checking) continue;
      if (!e.from) { if (!this.turnTo(e)) this.shout(e); continue; }
      e.quiet = e.moved ? 0 : e.quiet + 1; e.moved = false; e.beats++;
      // One who sends a crumb now and then to keep us waiting is as good as silent.
      if (e.quiet >= QUIET || e.beats > 10 + 2 * e.parts.length) { e.from.bad++; if (e.holders.size === 1) e.holders.clear(); if (!this.turnTo(e)) this.shout(e); continue; }
      e.asked.clear(); this.askOn(e);
    }
  }
  /** Begins at the beginning with whoever has it and has failed least. */
  private turnTo(e: Errand): boolean {
    e.from = null; e.parts = []; e.left = 0; e.asked.clear(); e.quiet = 0; e.beats = 0; e.moved = false;
    let best: Holder | null = null;
    for (const h of e.holders.values()) if (!best || h.bad < best.bad) best = h;
    if (!best) return false;
    e.from = best; e.parts = Array.from({ length: Math.ceil(best.bytes / PART) }, () => undefined); e.left = e.parts.length;
    this.askOn(e);
    return true;
  }
  private askOn(e: Errand): void {
    if (!e.from) return;
    const want: number[] = [];
    for (let i = 0; i < e.parts.length && e.asked.size < AHEAD; i++) if (!e.parts[i] && !e.asked.has(i)) { e.asked.add(i); want.push(i); }
    if (want.length > 0) this.say(e.from.road, { to: e.from.s, get: e.hash, parts: want });
  }

  // ── listening ──
  private say(r: Road, m: Raw): void { void this.post(r, m); }
  private async post(r: Road, m: Raw): Promise<void> { if (!r.shut) try { await r.channel.send(JSON.stringify({ plv: 'scan', s: this.s, ...m })); } catch { /* Not sent is the same as lost, and is asked for again. */ } }
  private hear(r: Road, text: unknown): void {
    if (r.shut || typeof text !== 'string' || text.length > PART * 1.5 || !text.startsWith('{"plv":"scan"')) return;
    let m: Raw;
    try { m = JSON.parse(text) as Raw; } catch { return; }
    const s = m['s'], mine = m['to'] === this.s;
    if (typeof s !== 'string' || !MARK.test(s) || s === this.s) return;
    const name = (k: string): Hex | null => { const v = m[k]; return typeof v === 'string' && HEX64.test(v) ? v : null; };
    const ask = name('ask'), have = name('have'), get = name('get'), part = name('part');
    if (ask) { const bytes = this.known.get(ask); if (bytes !== undefined && this.mayGive(ask)) this.say(r, { to: s, have: ask, bytes }); }
    else if (get && mine) this.owe(r, s, get, m['parts']);
    else if (have && mine) {
      const e = this.errands.get(have), bytes = m['bytes'];
      if (!e || typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > LIMITS.scanBytes) return;
      const had = e.holders.get(s);
      if (had) { if (had !== e.from) had.bytes = bytes; } else if (e.holders.size < HOLDERS) e.holders.set(s, { road: r, s, bytes, bad: 0 });
      if (!e.from && !e.checking && this.active().includes(e)) this.turnTo(e);
    } else if (part) {
      // Meant for us or not: from the one we asked, it is the same part.
      const e = this.errands.get(part), i = m['i'], b = m['b'];
      if (!e?.from || e.checking || e.from.s !== s || e.from.road !== r || typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= e.parts.length || e.parts[i] || typeof b !== 'string') return;
      const n = Math.min(PART, e.from.bytes - i * PART);
      if (b.length !== Math.ceil(n / 3) * 4) return;
      let raw: string;
      try { raw = atob(b); } catch { return; }
      if (raw.length !== n) return;
      e.parts[i] = Uint8Array.from(raw, (c) => c.charCodeAt(0)); e.left--; e.asked.delete(i); e.moved = true;
      if (e.left === 0) void atWork(this.check(e, e.from)); else this.askOn(e);
      this.o.onChange?.(part);
    }
  }
  /** It has all come. Whether it is what was asked for is told by its hash and by nothing else. */
  private async check(e: Errand, from: Holder): Promise<void> {
    e.checking = true;
    const all = new Uint8Array(from.bytes); e.parts.forEach((p, i) => { if (p) all.set(p, i * PART); });
    const ok = await hashOf(all).then((h) => h === e.hash, () => false);
    e.checking = false;
    if (this.errands.get(e.hash) !== e) return;
    if (ok) await this.keep(e.hash, all, false);
    else {
      this.turned.push({ hash: e.hash, why: `Somebody sent ${weight(from.bytes)} that was not the file asked for.` }); if (this.turned.length > 50) this.turned.shift();
      from.bad++;
      if (++e.tries >= TRIES) { this.errands.delete(e.hash); this.spoiled.set(e.hash, e.tries); }
      // From the only one who said they had it there is nothing better to be had, so the question goes out again.
      else { if (e.holders.size === 1) e.holders.clear(); if (!this.turnTo(e)) this.shout(e); }
    }
    this.next(); this.o.onChange?.(e.hash);
  }

  // ── giving ──
  private owe(r: Road, to: string, hash: Hex, parts: unknown): void {
    const bytes = this.known.get(hash);
    if (bytes === undefined || !Array.isArray(parts) || !this.mayGive(hash)) return;
    const of = Math.ceil(bytes / PART);
    for (const i of parts.slice(0, 2 * AHEAD) as readonly unknown[]) {
      if (r.owed.length >= OWED) break;
      if (typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < of && !r.owed.some((x) => x.hash === hash && x.i === i)) r.owed.push({ to, hash, i });
    }
    if (!r.sending) void atWork(this.pay(r));
  }
  /** One part after another, each when the channel has taken the last. */
  private async pay(r: Road): Promise<void> {
    r.sending = true;
    try {
      for (;;) {
        const x = r.owed[0]; if (!x || r.shut) break;
        const all = await this.bytes(x.hash); r.owed.shift();
        // Asked afresh: somebody may have stopped sharing since.
        if (!all || !this.mayGive(x.hash)) continue;
        const piece = all.subarray(x.i * PART, (x.i + 1) * PART); let s = '';
        for (let k = 0; k < piece.length; k += 8192) s += String.fromCharCode(...piece.subarray(k, k + 8192));
        await this.post(r, { to: x.to, part: x.hash, i: x.i, b: btoa(s) });
      }
    } finally { r.sending = false; }
  }
}
