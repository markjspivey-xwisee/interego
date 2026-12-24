/** What the page can reach beyond itself, wherever it is running. Everything here may be absent; the page works without any of it. */
import { Refusal, sha256 } from '../src/bytes.js';
import type { Channel } from '../src/fed.js';
import { ANSWERS, RELAY, SILENT, Seal, noRoad, readMeeting, roomOf, whyGone, whyNot } from '../src/meet.js';
import { inPlaceOf } from '../src/pod.js';
import { inMemory } from '../src/scans.js';
import type { Cupboard } from '../src/scans.js';
import type { UniverseId } from '../src/types.js';

export interface Host {
  /** Asks a model, on the viewer's account, or null when there is none here. */
  readonly ask: ((prompt: string) => Promise<string>) | null;
  /** Live company in this page: other tabs, or other people with the page open. */
  readonly channels: readonly { readonly name: string; readonly channel: Channel; /** Nobody but you is on it, in other windows of this browser. */ readonly own?: true }[];
  /** Joins a relay the reader names: a WebSocket that repeats to everyone else what each one sends. Null where the page may not reach other hosts. */
  readonly relay: ((address: string) => Promise<{ readonly name: string; readonly channel: Channel }>) | null;
  /** A shelf that outlives the page. It proves nothing: whatever is taken from it is checked like anything else. */
  readonly shelf: Shelf;
  /** Your key. Null where there is nothing to keep it on: then the key lives as long as the page, and the page says so. */
  readonly key: Ring | null;
  /** The viewer's own Interego connector, or null. */
  readonly pod: { /** `within` is given what is at that address already, and gives back arguments that hold it as well. */ publish(args: Record<string, unknown>, within?: (there: string) => Record<string, unknown>): Promise<{ readonly ok: boolean; readonly says: string }>; /** Universes the viewer has kept there, as each stands now: where two devices wrote at once, both. `shut` counts those that are there and could not be opened. */ find(): Promise<{ readonly kept: readonly { readonly u: UniverseId; readonly text: string; readonly when: string | null }[]; readonly shut: number }> } | null;
  /** True only where it is known to have been saved. False: it was declined, or is not possible here, or nobody can tell, and then there has to be another way. */
  save(name: string, what: string | Uint8Array): Promise<boolean>;
  /** The page is shown inside another that may refuse files, and the browser says nothing of it: one may have come down although `save` says false. */
  readonly blind: boolean;
  /** Splats can only be saved inside a .zip here, of the same name. Say so, since a viewer opens the file and not the .zip. */
  readonly zips: boolean;
  copy(text: string): Promise<boolean>;
  /** Some of this turns up late: a model, a connector, other people. Called when it does; read the fields again. */
  onChange(fn: () => void): () => void;
}
/** Something found on the shelf. */
export interface Found {
  readonly name: string; readonly text: string;
  /** Takes it away, unless something else has been put there since. Null: it is where it belongs. */
  readonly drop: (() => Promise<void>) | null;
}
/**
 * Texts by name. Every window of this page has the same shelf, and none of them may undo what another has done: whoever changes a text that is shared is given
 * what is there now, and nobody else can read or write it until they have answered.
 */
export interface Shelf {
  /** All of it, from every place where this page, an earlier copy of it or a slow day may have put something. Two of one name are two halves of one thing. */
  all(): Promise<readonly Found[]>;
  /** What is there goes in, and what comes out is put back. undefined: it stays as it is. null: it goes. Refuses when there is no room, and then nothing has changed. */
  turn(name: string, fn: (there: string | null) => string | null | undefined): Promise<void>;
  /** Done before this returns, for a page that may be gone in a moment, and for little: false when it could not be. null takes it away. */
  jot(name: string, text: string | null): boolean;
  /** Called when another window has put something here, and when a shelf that was slow to open has opened. */
  onTurn(fn: () => void): void;
  /** Takes a name that no other window has, for as long as this page is open or until it is let go of. Waits so many milliseconds for whoever has it. */
  hold(name: string, wait?: number): Promise<boolean>;
  letGo(name: string): void;
  /** Copies that other devices of yours have left on your account. Null until it is known that there is an account, or where there is none. What is on this device is copied there only once these have been read. */
  readonly afar: (() => Promise<readonly string[]>) | null;
  /** What was put here before has not all been read yet: the browser is taking its time. onTurn says when it has. */
  readonly slow: boolean;
  readonly where: string;
  /** Somebody has cleared the browser under this page: what it wrote down last is gone, and so is everything else. */
  readonly swept: boolean;
  /** Whether anything of it outlasts the page. */
  readonly keeps: boolean;
  /** Files of scans. On this device and nowhere else: no copy goes to an account. Where nothing can be kept, they last as long as the page. */
  readonly scans: Cupboard;
}
/** The name of what all windows share. What is made is written under it, and it is this that is copied to an account. */
export const MADE = 'made';
/**
 * Keys on this device. They are never copied to an account, and never sent. That is all that can be said for them: any other page served from the same address
 * can read whatever this one keeps, wherever it is kept.
 */
export interface Ring {
  /** The key in use here, as text. `make` is asked for one when there is none, and `made` says that it was. Two windows that open at once are given the same. `kept`: it will still be here tomorrow. */
  claim(make: () => string): Promise<{ readonly text: string; readonly made: boolean; readonly kept: boolean }>;
  /** Puts a key in use. The one that was goes behind it, and is not thrown away. */
  use(text: string): Promise<void>;
  /** Puts a key behind the one in use. */
  lay(text: string): Promise<void>;
  /** Writes one of them down another way: under another name, or locked. */
  again(was: string, now: string): Promise<void>;
  /** Sees that this key is still here, for somebody may have cleared everything while the page was open. */
  hold(text: string): void;
  /** Keys that were in use here before, the last of them first. */
  before(): readonly string[];
  /** Called with the key as it is written now, when another window has written it down another way or put another in use. */
  onTurn(fn: (text: string) => void): void;
  /** Whose other pages can read what is kept here, where there may be such pages. */
  readonly seenBy: string | null;
}

// ── what an artifact's frame gives, as far as it is used here ───────────────────────────

type Json = Record<string, unknown>;
interface Sample { (input: string, o: { readonly cache: false }): Promise<{ readonly text: string }> }
interface Room { emit(topic: string, data: unknown): Promise<void>; on(topic: string, fn: (m: { readonly sameTab: boolean; readonly peer: string; readonly data?: unknown }) => void, gone?: () => void): () => void }
interface Mcp { listTools(): Promise<{ readonly servers: readonly { readonly server: string; readonly tools: readonly { readonly name: string }[] }[] }>; callTool(server: string, tool: string, input: Json, o?: { readonly cache: false }): Promise<{ readonly payload?: unknown }> }
interface Doc { get(): Promise<{ readonly exists: boolean; data(): Json | undefined }>; set(d: Json): Promise<void>; delete?(): Promise<void> }
interface Db { doc(path: string): Doc; collection(path: string): { get(): Promise<{ readonly docs: readonly { readonly id: string; data(): Json | undefined }[] }> } }
interface User { id(): Promise<string | null> }
interface Downloads { save(f: { readonly filename: string; readonly data: string | Uint8Array }): Promise<unknown> }
interface Gifts { sample: Sample; room: Room; mcp: Mcp; db: Db; user: User; downloads: Downloads }
type Use = <K extends keyof Gifts>(name: K) => Promise<Gifts[K] | null>;
const frame = (): Use | null => {
  const c = (globalThis as { readonly claude?: { readonly use?: Use } }).claude;
  return typeof c?.use === 'function' ? (name) => c.use!(name).catch(() => null) : null;
};
const codeOf = (e: unknown): string => { const c = (e as { readonly code?: unknown } | null)?.code; return typeof c === 'string' ? c : ''; };
const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

// ── small letters for narrow roads ──────────────────────────────────────────────────────

/** Nothing longer than this is unfolded, whoever sent it. */
const MOST = 24_000_000;
const pour = async (bytes: Uint8Array<ArrayBuffer>, through: TransformStream, most: number): Promise<Uint8Array<ArrayBuffer>> => {
  const from = new Blob([bytes]).stream().pipeThrough<Uint8Array>(through as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>).getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) { const { done, value } = await from.read(); if (done) break; n += value.length; if (n > most) { await from.cancel(); throw new Refusal('too-large', 'What arrived unfolds to more than this page will hold.', 'Ask for a smaller universe, or for one at a time.'); } parts.push(value); }
  const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all;
};
/** Text as fewer letters, none of which needs escaping. */
export async function fold(text: string): Promise<string> {
  const b = await pour(new TextEncoder().encode(text), new CompressionStream('deflate-raw'), Infinity); let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
export async function unfold(s: string): Promise<string> { return new TextDecoder().decode(await pour(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'), MOST)); }

// ── a key under a phrase ────────────────────────────────────────────────────────────────

const SHUT = 'This is the key to a world, locked with a phrase. It is of no use to anybody without the phrase.', TURNS = 600_000;
const hexed = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''), unhexed = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
/** Slow on purpose: whoever has the text and not the phrase has to do this for every guess. */
const stretched = async (phrase: string, salt: Uint8Array<ArrayBuffer>, turns: number): Promise<CryptoKey> =>
  crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: turns }, await crypto.subtle.importKey('raw', new TextEncoder().encode(phrase.normalize('NFKC').trim().replace(/\s+/g, ' ')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
/** Whether this browser can lock anything here. It cannot where the page came over a road that others can read. */
export const canLock = (): boolean => typeof crypto !== 'undefined' && (crypto.subtle as SubtleCrypto | undefined) !== undefined;
export const isLocked = (text: string): boolean => text.startsWith(SHUT.slice(0, 48));
export async function lock(text: string, phrase: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await stretched(phrase, salt, TURNS), new TextEncoder().encode(text));
  return `${SHUT}\nsalt: ${hexed(salt)}\nturns: ${TURNS}\nstart: ${hexed(iv)}\nlocked: ${hexed(new Uint8Array(c))}\n`;
}
/** Null: that is not the phrase. */
export async function unlock(text: string, phrase: string): Promise<string | null> {
  const of = (k: string): string => new RegExp(`^${k}: ([0-9a-f]+)$`, 'm').exec(text)?.[1] ?? '', turns = Number(of('turns'));
  if (!of('salt') || !of('start') || !of('locked') || !(turns >= 1000 && turns <= 10_000_000)) throw new Refusal('damaged-key', 'That locked key was copied with a mistake in it.', 'Copy it again from where it was saved.');
  const k = await stretched(phrase, unhexed(of('salt')), turns);
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhexed(of('start')) }, k, unhexed(of('locked')))); } catch { return null; }
}

/** When a relay's next day begins, as the clock here has it. */
const dawn = (): string => new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
/**
 * A channel over a room that carries four kilobytes at a time and may drop any of them. Long text is folded and cut; a letter that arrives with
 * a piece missing is forgotten, and whoever sent it will say it again, because peers repeat themselves until they agree.
 *
 * Whoever is walked with is given up after a few seconds without a word. So the letters of a walk go before what is left of a long one, and where the room is
 * slow only the newest of them wait: each says again whatever may not have come.
 */
const PIECE = 3600, TOPIC = 'plv', WALKED = '{"plv":"walk"', NEWEST = 3;
export function overRoom(room: Room, pause = 55): Channel {
  const hears = new Set<(t: string) => void>(), coming = new Map<string, { readonly bits: (string | undefined)[]; left: number; at: number }>();
  let n = 0, going = false, shut = false;
  interface Waiting { readonly text: string; readonly done: () => void }
  const soon: Waiting[] = [], later: Waiting[] = [], rest = (): Promise<void> => new Promise((r) => setTimeout(r, pause));
  const stop = room.on(TOPIC, (m) => {
    if (m.sameTab || !Array.isArray(m.data)) return;
    const [id, i, of, bit] = m.data as readonly unknown[];
    if (typeof id !== 'number' || typeof i !== 'number' || typeof of !== 'number' || typeof bit !== 'string' || !Number.isInteger(of) || !Number.isInteger(i) || of < 1 || of > 4000 || i < 0 || i >= of || bit.length > PIECE) return;
    const now = Date.now(), k = `${m.peer}/${id}`;
    for (const [x, c] of coming) if (now - c.at > 60_000 || (coming.size > 64 && x !== k)) coming.delete(x);
    let c = coming.get(k); if (!c || c.bits.length !== of) coming.set(k, c = { bits: Array.from<string | undefined>({ length: of }), left: of, at: now });
    if (c.bits[i] === undefined) { c.bits[i] = bit; c.left--; c.at = now; }
    if (c.left > 0) return;
    coming.delete(k);
    void unfold(c.bits.join('')).then((t) => { if (!shut) for (const fn of hears) fn(t); }).catch(() => { /* Not a letter of ours. */ });
  });
  const pieces = async (text: string): Promise<{ readonly id: number; readonly bits: readonly string[] }> => { const t = await fold(text); return { id: ++n, bits: Array.from({ length: Math.max(1, Math.ceil(t.length / PIECE)) }, (_, i) => t.slice(i * PIECE, (i + 1) * PIECE)) }; };
  const give = ({ id, bits }: { readonly id: number; readonly bits: readonly string[] }, i: number): Promise<void> => room.emit(TOPIC, [id, i, bits.length, bits[i]]);
  /** One piece after another, at a pace the room asks for: about eighteen a second. What is not taken is dropped, like any lost letter. */
  const carry = async (): Promise<void> => {
    if (going) return; going = true;
    const walked = async (): Promise<void> => { for (let w = soon.shift(); w && !shut; w = soon.shift()) { try { const l = await pieces(w.text); for (let i = 0; i < l.bits.length && !shut; i++) { if (i > 0) await rest(); await give(l, i); } } catch { /* Dropped. */ } w.done(); } };
    for (;;) {
      await walked(); if (soon.length > 0 && !shut) continue; const x = later.shift(); if (!x || shut) { x?.done(); break; }
      try { const l = await pieces(x.text); for (let i = 0; i < l.bits.length && !shut; i++) { if (i > 0) { await rest(); await walked(); } await give(l, i); } } catch { /* Dropped. */ }
      x.done();
    }
    going = false; for (const x of shut ? [...soon.splice(0), ...later.splice(0)] : []) x.done();
  };
  return {
    send(text) {
      return new Promise((done) => { const at = text.startsWith(WALKED) ? soon : later; at.push({ text, done }); if (at === soon && soon.length > NEWEST) soon.shift()?.done(); void carry(); });
    },
    onText(fn) { hears.add(fn); return () => { hears.delete(fn); }; },
    close() { shut = true; stop(); hears.clear(); },
  };
}
function overTabs(): Channel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    const b = new BroadcastChannel('pluriverse');
    return { send: (t) => { b.postMessage(t); }, onText: (fn) => { const f = (e: MessageEvent): void => { if (typeof e.data === 'string') fn(e.data); }; b.addEventListener('message', f); return () => b.removeEventListener('message', f); }, close: () => b.close() };
  } catch { return null; }
}
function overSocket(address: string): Promise<{ readonly name: string; readonly channel: Channel }> {
  const meeting = readMeeting(address), seal = meeting && new Seal(meeting); let url: URL;
  const no = meeting ? null : noRoad(address); if (no) return Promise.reject(new Refusal('no-address', ...no));
  try { url = new URL(meeting ? roomOf(meeting) : /^wss?:\/\//.test(address.trim()) ? address.trim() : `wss://${address.trim()}`); } catch { return Promise.reject(new Refusal('no-address', 'That is not an address a relay could have.', 'It looks like wss://relay.example.org/worlds, or it is a link that somebody sent you, with #meet= in it.')); }
  // A browser that keeps a page from the machine it is on says no more than that the line closed.
  const near = /^(?:localhost|.*\.localhost|127(?:\.\d+){3}|\[::1\])$/.test(url.hostname), over = location.protocol === 'https:';
  return new Promise((done, fail) => {
    const hears = new Set<(t: string) => void>(); let s: WebSocket, met = false, shut = false, inside = false, wait = 1000, why: string | null = null, hang = (): void => undefined;
    const channel: Channel = { send: (t) => { if (!inside || s.readyState !== WebSocket.OPEN) return; if (seal) for (const x of seal.close(t)) s.send(x as Uint8Array<ArrayBuffer>); else s.send(t); }, onText: (fn) => { hears.add(fn); return () => { hears.delete(fn); }; }, close: () => { shut = true; hears.clear(); hang(); }, up: () => inside && s.readyState === WebSocket.OPEN, why: () => why };
    const enter = (): void => { inside = true; wait = 1000; why = null; if (!met) { met = true; done({ name: meeting ? `the room of your link${meeting.relay === RELAY ? '' : ` at ${url.host}`}` : url.host, channel }); } }, hear = (t: string | null): void => { if (t !== null) for (const fn of hears) fn(t); };
    const dial = (): void => {
      let own: WebSocket, over1 = false, late: ReturnType<typeof setTimeout> | undefined;
      try { s = own = new WebSocket(url); } catch { fail(new Refusal('no-relay', `This page may not reach ${url.host}.`, over ? 'A page served over https reaches a relay on another machine only where its address begins with wss.' : 'Check the address, or give each other the text of a universe instead: Copy this universe, and Take one in.')); return; }
      const gone = (code: number): void => {
        if (over1) return; over1 = true; clearTimeout(late); inside = false; if (shut) return;
        const no = seal ? whyNot(code, dawn()) : null; why = seal ? whyGone(code, dawn()) : null;
        if (!met) { shut = true; fail(no ? new Refusal('no-relay', ...no) : meeting ? new Refusal('no-relay', `The relay did not answer${meeting.relay === RELAY ? '' : ` at ${url.host}`}.`, 'See that you are online, wait a minute, and try again.') : new Refusal('no-relay', `Nobody answered at ${url.host}.`, near && over ? 'See that the relay is running, and that the browser lets this page reach devices on your network: it asks once, and what you answered is among its permissions for this page.' : 'Check the address, or give each other the text of a universe instead: Copy this universe, and Take one in.')); return; }
        setTimeout(() => { if (!shut) dial(); }, wait); wait = Math.min(30_000, wait * 2);
      };
      hang = () => { own.close(); gone(1006); };
      // A room has to let one in soon, and to be heard of now and then. A line that broke off without a word looks like one on which nobody says anything.
      const heard = (ms: number): void => { if (!seal || over1) return; clearTimeout(late); late = setTimeout(hang, ms); }; heard(ANSWERS);
      own.binaryType = 'arraybuffer';
      own.addEventListener('open', () => { if (!seal && !over1) enter(); });
      // In a room only the relay itself says anything that can be read, and that is that one is let in.
      own.addEventListener('message', (e) => { if (over1) return; if (typeof e.data !== 'string') { if (inside) heard(SILENT); if (seal && inside && e.data instanceof ArrayBuffer) hear(seal.open(new Uint8Array(e.data))); } else if (!seal) hear(e.data); else if (e.data === 'in') { enter(); heard(SILENT); } });
      own.addEventListener('close', (e) => { gone(e.code); });
    };
    dial();
  });
}

// ── shelves ─────────────────────────────────────────────────────────────────────────────

/** What a browser keeps by the word, or null where it keeps nothing. A full one is still there to be read. */
const small = (): Storage | null => { try { const s = globalThis.localStorage; s.getItem('plv.key'); return s; } catch { return null; } };
const settled = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('storage')); });
interface Deep {
  get(k: string): Promise<unknown>; put(k: string, v: unknown): Promise<void>; keys(from: string): Promise<readonly string[]>; drop(ks: readonly string[]): Promise<void>;
  /** Reads and writes in one transaction, which no other window can come between. */
  turn(k: string, fn: (there: unknown) => unknown): Promise<void>;
  /** Settles when it is known whether it opens at all. */
  readonly opens: Promise<boolean>;
}
/** The browser's database, or null where there is none. It is opened again when it has been closed or cleared under the page. */
function deep(): Deep | null {
  let link: Promise<IDBDatabase> | null = null, store: IDBFactory; try { store = globalThis.indexedDB; if (!store) return null; } catch { return null; }
  const open = (version?: number): Promise<IDBDatabase> => {
    const mine: Promise<IDBDatabase> = new Promise<IDBDatabase>((ok, no) => {
      const ask = version === undefined ? store.open('pluriverse') : store.open('pluriverse', version), gone = (): void => { if (link === mine) link = null; };
      ask.onupgradeneeded = () => { if (!ask.result.objectStoreNames.contains('shelf')) ask.result.createObjectStore('shelf'); };
      ask.onsuccess = () => {
        const d = ask.result;
        // Another page here may have opened one of this name with nothing in it.
        if (!d.objectStoreNames.contains('shelf')) { const v = d.version + 1; d.close(); open(v).then(ok, no); return; }
        d.onversionchange = () => { d.close(); gone(); }; d.onclose = gone; ok(d);
      };
      ask.onerror = () => { gone(); no(ask.error ?? new Error('storage')); };
    });
    return mine;
  };
  const work = async <T>(how: IDBTransactionMode, fn: (s: IDBObjectStore) => (() => T) | Promise<T>): Promise<T> => {
    for (let n = 0; ; n++) {
      const d = await (link ??= open()); let t: IDBTransaction;
      try { t = d.transaction('shelf', how); } catch (e) { link = null; d.close(); if (n > 0) throw e; continue; }
      const got = fn(t.objectStore('shelf')); if (typeof got !== 'function') return got;
      // Only an abort says why: a request that fails is followed by one.
      await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = () => no(t.error ?? new Error('storage')); });
      return got();
    }
  };
  const change = (how: (s: IDBObjectStore) => void): Promise<void> => work('readwrite', (s) => { how(s); return () => undefined; });
  const turn = async (k: string, fn: (there: unknown) => unknown): Promise<void> => {
    let wrong: { readonly e: unknown } | null = null;
    try {
      await change((s) => { const r = s.get(k); r.onsuccess = () => { try { const v = fn(r.result); if (v === null) s.delete(k); else if (v !== undefined) s.put(v, k); } catch (e) { wrong = { e }; s.transaction.abort(); } }; });
    } catch (e) { throw wrong ? (wrong as { readonly e: unknown }).e : e; }
  };
  try { link = open(); } catch { return null; }
  return {
    opens: link.then(() => true, () => false), turn,
    get: (k) => work('readonly', (s) => settled<unknown>(s.get(k))),
    put: (k, v) => change((s) => { s.put(v, k); }), drop: (ks) => (ks.length === 0 ? Promise.resolve() : change((s) => { for (const k of ks) s.delete(k); })),
    keys: async (from) => (await work('readonly', (s) => settled(s.getAllKeys(IDBKeyRange.bound(from, `${from}\uffff`))))).filter((k) => typeof k === 'string'),
  };
}
/**
 * Files of scans, next to the shelf. What a record is called says whose it is, how long, and when it came, so that looking through them opens none, and two tabs
 * never disagree about a list. Somebody else's go first when room is short, the oldest of them before the rest.
 */
export function scanShelf(db: Pick<Deep, 'get' | 'put' | 'keys' | 'drop'>, most = 96_000_000): Cupboard {
  const all = async (from = ''): Promise<{ readonly key: string; readonly hash: string; readonly bytes: number; readonly mine: boolean; readonly at: number }[]> => (await db.keys(`scan/${from}`)).flatMap((key) => { const [, hash, bytes, mine, at] = key.split('/'); return hash && bytes ? [{ key, hash, bytes: Number(bytes), mine: mine === 'mine', at: Number(at) }] : []; });
  return {
    async get(hash) { const x = (await all(`${hash}/`))[0], b = x ? await db.get(x.key) : null; return b instanceof Uint8Array ? b : null; },
    async put(hash, bytes, mine) {
      const had = await all(`${hash}/`), rest = (await all()).filter((x) => x.hash !== hash), own = mine || had.some((x) => x.mine), out: string[] = [];
      let over = rest.reduce((n, x) => n + x.bytes, bytes.length) - most;
      for (const x of rest.filter((y) => !y.mine).sort((a, b) => a.at - b.at)) { if (over <= 0) break; out.push(x.key); over -= x.bytes; }
      const full = new Refusal('shelf-full', 'This browser has no more room for scans.', 'Take one of yours off this device first, and save it to a file if nobody else has it.');
      if (over > 0) throw full;
      const key = `scan/${hash}/${bytes.length}/${own ? 'mine' : 'theirs'}/${Date.now()}`;
      await db.drop(out); try { await db.put(key, bytes); } catch { throw full; }
      await db.drop(had.map((x) => x.key).filter((k) => k !== key));
    },
    async drop(hash) { await db.drop((await all(`${hash}/`)).map((x) => x.key)); },
    async list() { return (await all()).map(({ hash, bytes }) => ({ hash, bytes })); },
  };
}
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
/** One file in a .zip, as it is and not packed smaller: an artifact's frame saves a .zip and does not save a .spz. */
export function zipped(name: string, data: Uint8Array): Uint8Array {
  let crc = 0xffffffff; for (const b of data) crc = CRC[(crc ^ b) & 255]! ^ (crc >>> 8);
  const n = new TextEncoder().encode(name), at = 30 + n.length + data.length, out = new Uint8Array(at + 46 + n.length + 22), v = new DataView(out.buffer);
  // What the front of a file says and what the list at the end says are the same thirteen numbers. The date is the first a .zip knows.
  const says = (o: number): void => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 33, true); v.setUint32(o + 10, ~crc >>> 0, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true); };
  v.setUint32(0, 0x04034b50, true); says(4); out.set(n, 30); out.set(data, 30 + n.length);
  v.setUint32(at, 0x02014b50, true); v.setUint16(at + 4, 20, true); says(at + 6); out.set(n, at + 46);
  const end = at + 46 + n.length; v.setUint32(end, 0x06054b50, true); v.setUint16(end + 8, 1, true); v.setUint16(end + 10, 1, true); v.setUint32(end + 12, 46 + n.length, true); v.setUint32(end + 16, at, true);
  return out;
}
/** One window at a time, in the order they asked, where the browser can see to that. */
const inTurn = async <T>(name: string, fn: () => Promise<T> | T): Promise<T> => {
  const locks = (globalThis.navigator as { readonly locks?: LockManager } | undefined)?.locks; let begun = false;
  if (locks) try { return await locks.request(`plv.${name}`, () => { begun = true; return fn(); }) as T; } catch (e) { if (begun) throw e; /* Not in this frame. */ }
  return fn();
};
/**
 * The viewer's private corner of the page's own database, for when a browser clears what it kept. Each device writes a copy of its own, so that two never
 * overwrite each other, and reads those of all the others.
 */
const SLICE = 180_000, PARTS = 64;
interface Corner { read(): Promise<readonly string[]>; /** Writes down what is on this device by then. */ write(now: () => Promise<string | null>): Promise<void> }
export function corner(db: Db, viewer: string, device: string): Corner {
  const root = `data/users/${viewer}`, taken: { readonly id: string; readonly at: unknown }[] = []; let busy: Promise<void> = Promise.resolve(), waits = false;
  const put = async (text: string): Promise<void> => {
    const own = db.doc(`${root}/copy-${device}`), had = (await own.get()).data(), mark = sha256(text); if (had?.['mark'] === mark) return;
    const s = await fold(text), of = Math.ceil(s.length / SLICE), side = had?.['side'] === 1 ? 0 : 1;
    if (of > PARTS) throw new Refusal('too-large', 'There is more here than your account will keep a copy of.', 'It is still on this device.');
    // The old copy stays whole until the new one is.
    for (let i = 0; i < of; i++) await db.doc(`${root}/part-${device}-${side}-${i}`).set({ s: s.slice(i * SLICE, (i + 1) * SLICE) });
    await own.set({ side, of, n: s.length, at: Date.now(), mark });
    // A visit that could keep nothing left a copy of its own each time. What they held is in this one now.
    if (device.startsWith(VISIT)) for (const x of taken.splice(0)) { const d = db.doc(`${root}/copy-${x.id}`); if (x.id !== device && x.id.startsWith(VISIT) && (await d.get()).data()?.['at'] === x.at) await d.delete?.(); }
  };
  return {
    async read() {
      const copies = (await db.collection(root).get()).docs.filter((d) => d.id.startsWith('copy-')).map((d) => ({ id: d.id.slice(5), d: d.data() ?? {} })).sort((a, b) => Number(b.d['at']) - Number(a.d['at'])), out: string[] = [];
      for (const { id, d } of copies) try {
        const parts = await Promise.all(Array.from({ length: Math.min(PARTS, Number(d['of']) || 0) }, (_, i) => db.doc(`${root}/part-${id}-${String(d['side'])}-${i}`).get())), s = parts.map((p) => String(p.data()?.['s'] ?? '')).join('');
        if (s.length > 0 && s.length === d['n']) { out.push(await unfold(s)); taken.push({ id, at: d['at'] }); }
      } catch { /* One that cannot be read costs only itself. */ }
      return out;
    },
    write(now) {
      // However often it is asked in the meantime, once more is enough.
      if (waits) return busy; waits = true;
      return busy = busy.catch(() => undefined).then(() => inTurn('afar', async () => { waits = false; const text = await now(); if (text !== null) await put(text); }));
    },
  };
}
/** What a copy is called that was made where this page can remember nothing, not even which device it is on. */
const VISIT = 'visit-';

const FULL = (): Refusal => new Refusal('shelf-full', 'This browser will not keep any more for this page.', 'What is new goes when the page closes. Save it to a file now.');
/** The shelf of this browser: its database, and beside that what it keeps by the word, which is small and can be written in no time at all. */
function shelves(box: Storage | null, db: Deep | null): Omit<Shelf, 'afar' | 'keeps' | 'where' | 'scans'> & { read(name: string): Promise<string | null> } {
  const KEEP = 'keep/', BOX = 'plv.keep/', JOT = 'plv.jot/', ears = new Set<() => void>(), memory = new Map<string, string>(), held = new Map<string, () => void>(), asked = new Map<string, () => void>();
  const told = (): void => { for (const f of ears) f(); }, look = (k: string): string | null => { try { return box?.getItem(k) ?? null; } catch { return null; } };
  const others = ((): BroadcastChannel | null => { try { return new BroadcastChannel('plv.shelf'); } catch { return null; } })();
  others?.addEventListener('message', (e: MessageEvent<unknown>) => {
    if (!isJson(e.data)) return; const { turned, who, has } = e.data;
    if (turned === true) told(); else if (typeof who === 'string' && held.has(who)) others.postMessage({ has: who }); else if (typeof has === 'string') asked.get(has)?.();
  });
  const found = (name: string, k: string, home = false): Found[] => { const text = look(k); return text === null ? [] : [{ name, text, drop: home ? null : async () => { if (look(k) === text) box?.removeItem(k); } }]; };
  /** Where this page put things before it had a shelf that windows could share, and where it puts them when it has no more than a moment. */
  const near = (home: boolean): Found[] => { let ks: string[] = []; try { ks = box ? Object.keys(box) : []; } catch { /* Then nothing is there. */ } return [...found(MADE, 'plv.shelf'), ...found(MADE, 'plv.parting'), ...ks.flatMap((k) => (k.startsWith(BOX) ? found(k.slice(BOX.length), k, home) : k.startsWith(JOT) ? found(k.slice(JOT.length), k) : [])), ...[...memory].map(([name, text]) => ({ name, text, drop: null }))]; };
  const far = async (d: Deep): Promise<Found[]> => {
    const out: Found[] = [];
    for (const k of ['shelf', ...await d.keys(KEEP)]) { const text = await d.get(k); if (typeof text === 'string') out.push(k === 'shelf' ? { name: MADE, text, drop: () => d.turn(k, (there) => (there === text ? null : undefined)) } : { name: k.slice(KEEP.length), text, drop: null }); }
    return out;
  };
  /** A browser that is busy, or has just been woken, may refuse at first what it gives a moment later. */
  const patient = async (): Promise<Found[] | null> => { if (!db || !await db.opens) return null; for (let n = 0; ; n++) try { return await far(db); } catch (e) { if (n > 4) throw e; await new Promise((ok) => setTimeout(ok, 300 * 2 ** n)); } };
  let slow = false, laid: string | null = null;
  return {
    get slow() { return slow; },
    async all() {
      const reading = patient().then((x) => ({ x })), got = await Promise.race([reading.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 1500))]); if (got) { slow = false; return [...got.x ?? [], ...near(got.x === null)]; }
      if (!slow) { slow = true; void reading.then(() => { slow = false; told(); }, () => undefined); } return near(false);
    },
    async read(name) { if (memory.has(name)) return memory.get(name)!; if (db && await db.opens) { const v = await db.get(KEEP + name); return typeof v === 'string' ? v : null; } return look(BOX + name); },
    async turn(name, fn) {
      let out: string | null | undefined, wrong: { readonly e: unknown } | null = null; const ask = (there: unknown): string | null | undefined => { try { return out = fn(typeof there === 'string' ? there : null); } catch (e) { wrong = { e }; throw e; } };
      try {
        if (db && await db.opens) await db.turn(KEEP + name, ask);
        else if (box) await inTurn(name, () => { const v = ask(look(BOX + name)); if (v === null) box.removeItem(BOX + name); else if (v !== undefined) box.setItem(BOX + name, v); });
        else { const v = ask(memory.get(name)); if (v === null) memory.delete(name); else if (v !== undefined) memory.set(name, v); }
      } catch (e) { if (wrong) throw (wrong as { readonly e: unknown }).e; throw (e as { readonly name?: string } | null)?.name === 'QuotaExceededError' ? FULL() : new Refusal('shelf-shut', 'This browser would not write down what you have made.', 'It may go when the page closes. Save it to a file now.'); }
      if (typeof out !== 'string') return;
      others?.postMessage({ turned: true });
    },
    jot(name, text) { if (!box) return text === null; try { if (text === null) { box.removeItem(JOT + name); if (laid === name) laid = null; } else { box.setItem(JOT + name, text); laid = name; } return true; } catch { return false; } },
    get swept() { return laid !== null && look(JOT + laid) === null; },
    onTurn(fn) { ears.add(fn); },
    async hold(name, wait = 0) {
      if (held.has(name)) return false;
      const locks = (globalThis.navigator as { readonly locks?: LockManager } | undefined)?.locks;
      if (locks) try {
        return await new Promise<boolean>((ok, no) => {
          const stop = new AbortController(), late = setTimeout(() => stop.abort(), wait);
          locks.request(`plv.${name}`, wait > 0 ? { signal: stop.signal } : { ifAvailable: true }, (l) => { clearTimeout(late); if (!l) { ok(false); return; } ok(true); return new Promise<void>((go) => { held.set(name, go); }); }).catch((e: unknown) => { if ((e as { readonly name?: string } | null)?.name === 'AbortError') ok(false); else no(e); });
        });
      } catch { /* Not in this frame. Then the other windows are asked. */ }
      if (others) for (const until = performance.now() + wait; ;) {
        const taken = await new Promise<boolean>((ok) => { asked.set(name, () => ok(true)); others.postMessage({ who: name }); setTimeout(() => ok(false), 150); }); asked.delete(name);
        if (!taken) break; if (performance.now() >= until) return false;
      }
      held.set(name, () => undefined); return true;
    },
    letGo(name) { held.get(name)?.(); held.delete(name); },
  };
}
/** Keys, by the word: a key has to be there before anything else is, and before a page can close. */
function ringOf(box: Storage, seenBy: string | null): Ring {
  const KEY = 'plv.key', OLD = 'plv.keys', get = (): string | null => { try { return box.getItem(KEY); } catch { return null; } };
  const before = (): readonly string[] => { try { const v: unknown = JSON.parse(box.getItem(OLD) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
  const put = (k: string, t: string): void => { try { box.setItem(k, t); } catch { throw new Refusal('no-shelf', 'This browser would not keep the key.', 'Save the key to a file now, or it goes with the page.'); } };
  return {
    seenBy, before,
    onTurn(fn) { globalThis.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue !== null) fn(e.newValue); }); },
    claim: (make) => inTurn('key', () => { const there = get(); if (there) return { text: there, made: false, kept: true }; const text = make(); try { put(KEY, text); return { text, made: true, kept: true }; } catch { return { text, made: true, kept: false }; } }),
    use: (text) => inTurn('key', () => { const was = get(); if (was === text) return; if (was) put(OLD, JSON.stringify([was, ...before().filter((x) => x !== was && x !== text)])); put(KEY, text); }),
    lay: (text) => inTurn('key', () => { if (!before().includes(text)) put(OLD, JSON.stringify([text, ...before()])); }),
    again: (was, now) => inTurn('key', () => { if (get() === was || get() === null) put(KEY, now); const all = before(); if (all.includes(was)) put(OLD, JSON.stringify(all.map((x) => (x === was ? now : x)))); }),
    hold(text) { if (get() === null) try { put(KEY, text); } catch { /* Whoever is told that nothing is kept here is told of the key as well. */ } },
  };
}

// ── the reader's own pod ────────────────────────────────────────────────────────────────

const NEEDS = ['publish_context', 'discover_context', 'get_descriptor', 'get_current_head'] as const;
/** Finds the connector by what it can do: people name theirs as they like. */
export async function findPod(mcp: Mcp): Promise<Host['pod']> {
  const { servers } = await mcp.listTools(), at = servers.find((s) => NEEDS.every((n) => s.tools.some((t) => t.name === n)))?.server;
  if (at === undefined) return null;
  const call = async (tool: string, input: Json): Promise<Json> => {
    let p: unknown;
    try { p = (await mcp.callTool(at, tool, input, { cache: false })).payload; } catch (e) {
      const c = codeOf(e), said = String((e as { readonly message?: unknown } | null)?.message ?? '');
      if (c === 'needs_reauth') throw new Refusal('pod', `${at} has signed you out.`, 'Connect it again in the settings of the app this page is in.');
      if (c === 'not_granted' || c === 'cancelled') throw new Refusal('pod', `This page was not allowed to use ${at}.`, 'Load the page again to be asked again, or copy the universe instead.');
      throw new Refusal('pod', `${at} did not do it${said ? `: ${said}` : '.'}`, 'Try once more in a minute. Nothing here depends on it.');
    }
    if (isJson(p) && p['error'] !== undefined) throw new Refusal(p['error'] === 'precondition_failed' ? 'moved' : 'pod', `${at} refused: ${String(p['message'] ?? p['error'])}`, 'Nothing was written.');
    return isJson(p) ? p : {};
  };
  const textAt = async (url: unknown): Promise<string | null> => { const g = typeof url === 'string' ? (await call('get_descriptor', { url }).catch((): Json => ({})))['graph'] : undefined; return isJson(g) && typeof g['content'] === 'string' ? g['content'] : null; };
  return {
    async publish(given, within) {
      let args = given, url: unknown, beside = false;
      // Another device with this key writes at the same address, and what is written last stands there alone. So what is there goes into it first, and it is written only if that is still what is there.
      for (let tries = 1; ; tries++) {
        const now = await call('get_current_head', { urn: given['graph_iri'] }).catch((): null => null), heads = (now === null ? [] : Array.isArray(now['heads']) ? now['heads'] : [now['head']]).filter(isJson).slice(0, 8);
        const urls = heads.map((h) => h['descriptorUrl']).filter((x) => typeof x === 'string'), there = await Promise.all(heads.map((h) => textAt(h['descriptorUrl']))), cid = heads.length === 1 ? heads[0]?.['cid'] : undefined;
        // What cannot be opened here is not put out of sight either. The two stand beside each other.
        beside = now === null || !within || there.includes(null);
        for (const t of there) if (t !== null && within) args = within(t);
        // With none there, or several, there is no one thing to match. Then only what was read is put out of sight, by name, and what another device wrote meanwhile is left standing.
        try { url = (await call('publish_context', !beside && typeof cid === 'string' ? { ...args, if_match: cid } : { ...inPlaceOf(args, beside ? [] : urls), auto_supersede_prior: false }))['descriptorUrl']; beside &&= heads.length > 0; break; } catch (e) { if (!(e instanceof Refusal) || e.reason !== 'moved' || tries >= 4) throw e; }
      }
      if (typeof url !== 'string') return { ok: false, says: `${at} took it and named no address for it, so whether it is there is not known.` };
      // Taken is not the same as there. Ask for it back before saying so.
      for (const wait of [700, 1600, 3500]) {
        await new Promise((ok) => setTimeout(ok, wait));
        const head = await call('get_current_head', { urn: args['graph_iri'] }).catch((): Json => ({}));
        if ([head['head'], ...(Array.isArray(head['heads']) ? (head['heads'] as readonly unknown[]) : [])].some((h) => isJson(h) && h['descriptorUrl'] === url)) return { ok: true, says: `In your pod, and read back from it.${beside ? ' Something that is there already could not be opened here, so the two stand beside each other.' : ''} It is sealed to you, but the relay did the sealing, so the relay could read it as it passed. Its address, which anyone who can list your pod may see, names this universe and its keeper’s key.` };
      }
      return { ok: true, says: 'Your pod has taken it. It cannot be read back yet; look again in a minute.' };
    },
    async find() {
      const r = await call('discover_context', { sort: 'newest-first', limit: 200 }), entries = Array.isArray(r['entries']) ? (r['entries'] as readonly unknown[]) : [], newest = new Map<string, { readonly u: UniverseId; readonly url: string; readonly when: string | null }>(), often = new Set<string>();
      // Each time one is kept it is written at the same address, and the newest comes first.
      for (const e of entries.filter(isJson)) {
        const at = Array.isArray(e['describes']) ? (e['describes'] as readonly unknown[]).map((d) => /^urn:plv:head:([0-9a-f]{64}):[0-9a-f]+$/.exec(String(d))).find((m) => m !== null) : undefined, url = e['descriptorUrl'], when = e['validFrom'];
        if (at?.[1] !== undefined && typeof url === 'string') { if (newest.has(at[0])) often.add(at[0]); else newest.set(at[0], { u: at[1], url, when: typeof when === 'string' ? when : null }); }
      }
      // Two devices may have written there at once. Then both stand, and the newest is not all of it.
      const all = (await Promise.all([...newest].map(async ([urn, n], k) => {
        const now = often.has(urn) && k < 24 ? (await call('get_current_head', { urn }).catch((): Json => ({})))['heads'] : undefined, urls = (Array.isArray(now) ? (now as readonly unknown[]) : []).flatMap((x) => (isJson(x) && typeof x['descriptorUrl'] === 'string' ? [x['descriptorUrl']] : []));
        return urls.length > 1 ? urls.map((url) => ({ ...n, url })) : [n];
      }))).flat(), got = await Promise.all(all.slice(0, 24).map(async ({ u, url, when }) => { const text = await textAt(url); return text === null ? null : { u, text, when }; })), kept = got.filter((x) => x !== null);
      return { kept, shut: all.length - kept.length };
    },
  };
}

// ── files ───────────────────────────────────────────────────────────────────────────────

/** What there is to see of a window and those it is shown in. A frame that is another site's is null, and so is one that is sealed off. */
export interface Shown { readonly origin: string; readonly protocol: string; /** From this window outwards, one for each frame it is shown in: what that is allowed, or null where nothing holds it back. */ readonly frames: readonly ({ readonly allows: string | null } | null)[] }
/** Whether a file that is given to the browser comes down. A frame can refuse it without a word: null where that cannot be known. */
export function comesDown({ origin, protocol, frames }: Shown): boolean | null {
  if (frames.some((f) => f !== null && f.allows !== null && !f.allows.toLowerCase().split(/\s+/).includes('allow-downloads'))) return false;
  return frames.includes(null) || (origin === 'null' && protocol !== 'file:') ? null : true;
}
const shown = (): Shown => {
  const frames: ({ readonly allows: string | null } | null)[] = [];
  for (let w: Window = window; w !== w.parent; w = w.parent) {
    let f: Element | null = null; try { f = w.frameElement; } catch { /* Another site's. */ } if (!f) { frames.push(null); break; }
    frames.push({ allows: f.getAttribute('sandbox') });
  }
  return { origin: globalThis.origin, protocol: location.protocol, frames };
};

// ── all of it ───────────────────────────────────────────────────────────────────────────

const WHY: Readonly<Record<string, readonly [string, string]>> = {
  not_granted: ['Claude was not allowed to answer for this page.', 'Load the page again to be asked again, or give the question to your own agent.'],
  sampling_disabled: ['Claude is not available on this account.', 'Give the question to your own agent instead.'],
  rate_limited: ['You have asked as much as you may for now.', 'Wait a few minutes, or give the question to your own agent.'],
  session_expired: ['You have been signed out.', 'Sign in again and ask once more.'],
  refused: ['Claude would not answer that.', 'Ask about something else that is open.'],
  prompt_too_large: ['There is too much here to ask about at once.', 'Choose one thing that is open and ask about that.'],
};

/** Waits for nothing: what is not on this device arrives through onChange, or never. */
export function findHost(): Host {
  const heard = new Set<() => void>(), use = frame(), box = small(), db = deep(), tabs = overTabs(), near = shelves(box, db);
  const late: { ask: Host['ask']; pod: Host['pod']; saver: Downloads | null; corner: Corner | null } = { ask: null, pod: null, saver: null, corner: null };
  const channels: { readonly name: string; readonly channel: Channel; readonly own?: true }[] = tabs ? [{ name: 'Your other tabs', channel: tabs, own: true }] : [];
  const changed = (): void => { for (const fn of heard) fn(); };
  /** Nothing is copied to the account before what is there has been read: this device may have forgotten something that the account still has. */
  let read = false, copied = false, keeps = db !== null || box !== null;
  // A frame may be shown a database and still not be let into it.
  if (db && !box) void db.opens.then((ok) => { if (!ok) { keeps = false; changed(); } });
  const mirror = (): void => { if (read) void late.corner?.write(() => near.read(MADE)).then(() => { copied = true; }, () => { copied = false; /* The device's own copy stands, and the next change tries again. */ }); };

  if (use) {
    void use('sample').then((s) => {
      if (!s) return;
      late.ask = async (prompt) => {
        try { return (await s(prompt, { cache: false })).text; } catch (e) { const c = codeOf(e), w = WHY[c]; if (c === 'not_granted' || c === 'sampling_disabled') { late.ask = null; changed(); } throw new Refusal(c || 'model', w?.[0] ?? 'No answer came back.', w?.[1] ?? 'Ask once more, or give the question to your own agent.'); }
      };
      changed();
    });
    void use('downloads').then((d) => { late.saver = d; changed(); });
    void use('room').then((r) => { if (r) { channels.push({ name: 'Others with this page open', channel: overRoom(r) }); changed(); } });
    void use('mcp').then(async (m) => { const p = m ? await findPod(m).catch(() => null) : null; if (p) { late.pod = p; changed(); } });
    void Promise.all([use('db'), use('user')]).then(async ([d, u]) => {
      const id = d && u ? await u.id().catch(() => null) : null; if (!d || !id) return;
      let device = ''; try { device = box?.getItem('plv.device') ?? ''; } catch { /* Not here. */ } if (!/^[0-9a-f]{12}$/.test(device)) { device = hexed(crypto.getRandomValues(new Uint8Array(6))); try { if (!box) throw new Error('storage'); box.setItem('plv.device', device); } catch { device = VISIT + device; } }
      late.corner = corner(d, id, device); changed();
    });
  }
  return {
    get ask() { return late.ask; }, get pod() { return late.pod; }, channels,
    relay: use ? null : overSocket,
    shelf: {
      get slow() { return near.slow; }, get swept() { return near.swept; }, all: () => near.all(), jot: (n, t) => near.jot(n, t), onTurn: (fn) => near.onTurn(fn), hold: (n, w) => near.hold(n, w), letGo: (n) => near.letGo(n),
      async turn(name, fn) { await near.turn(name, fn); if (name === MADE) mirror(); },
      get afar() { const c = late.corner; return c && (async () => { const all = await c.read(); read = true; return all; }); },
      get keeps() { return keeps || late.corner !== null; },
      get where() { return keeps ? (copied ? 'on this device, with a private copy on your account' : 'on this device') : late.corner ? 'privately on your account' : 'only in this page, until it closes'; },
      scans: db ? scanShelf(db) : inMemory(),
    },
    key: box && ringOf(box, use ? null : location.protocol === 'file:' ? 'opened from a file on this device' : `at ${location.host}`),
    zips: use !== null, get blind() { return use === null && comesDown(shown()) === null; },
    async save(name, what) {
      if (use) { if (!late.saver) return false; try { await late.saver.save(typeof what === 'string' ? { filename: name, data: what } : { filename: `${name.replace(/\.[a-z0-9]+$/i, '')}.zip`, data: zipped(name, what) }); return true; } catch { return false; } }
      const down = comesDown(shown()); if (down === false) return false;
      const url = URL.createObjectURL(typeof what === 'string' ? new Blob([what], { type: 'text/plain;charset=utf-8' }) : new Blob([what as BlobPart], { type: 'application/octet-stream' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); return down === true;
    },
    async copy(text) {
      try { await navigator.clipboard.writeText(text); return true; } catch { /* The old way, then. */ }
      const t = document.createElement('textarea'), from = document.activeElement; t.value = text; t.setAttribute('aria-hidden', 'true'); t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); if (from instanceof HTMLElement) from.focus({ preventScroll: true }); return ok;
    },
    onChange(fn) { heard.add(fn); return () => { heard.delete(fn); }; },
  };
}
