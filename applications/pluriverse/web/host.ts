/** What the page can reach beyond itself, wherever it is running. Everything here may be absent; the page works without any of it. */
import { Refusal } from '../src/bytes.js';
import type { Channel } from '../src/fed.js';
import { inMemory } from '../src/scans.js';
import type { Cupboard } from '../src/scans.js';
import type { Bundle, Id, Lens, PlayRecord, UniverseId } from '../src/types.js';

export interface Host {
  /** Asks a model, on the viewer's account, or null when there is none here. */
  readonly ask: ((prompt: string) => Promise<string>) | null;
  /** Live company in this page: other tabs, or other people with the page open. */
  readonly channels: readonly { readonly name: string; readonly channel: Channel }[];
  /** Joins a relay the reader names: a WebSocket that repeats to everyone else what each one sends. Null where the page may not reach other hosts. */
  readonly relay: ((address: string) => Promise<{ readonly name: string; readonly channel: Channel }>) | null;
  /** A shelf that outlives the page. It proves nothing: whatever is taken from it is checked like anything else. */
  readonly shelf: { read(): Promise<string | null>; write(text: string): Promise<void>; readonly where: string; /** Files of scans. On this device and nowhere else: no copy goes to an account. Where nothing can be kept, they last as long as the page. */ readonly scans: Cupboard };
  /** Your key: on this device only, never on a shelf another viewer can read. Null where there is no such place: then the key lives as long as the page, and the page says so. */
  readonly key: { read(): Promise<string | null>; write(text: string): Promise<void> } | null;
  /** The viewer's own Interego connector, or null. */
  readonly pod: { publish(args: Record<string, unknown>): Promise<{ readonly ok: boolean; readonly says: string }>; find(): Promise<readonly string[]> } | null;
  /** False when it was not saved: declined, or not possible here. */
  save(name: string, what: string | Uint8Array): Promise<boolean>;
  /** Splats can only be saved inside a .zip here, of the same name. Say so, since a viewer opens the file and not the .zip. */
  readonly zips: boolean;
  copy(text: string): Promise<boolean>;
  /** Some of this turns up late: a model, a connector, other people. Called when it does; read the fields again. */
  onChange(fn: () => void): () => void;
}
/** What the shelf holds. main.ts alone reads and writes it, a second after a change. Never a private key; never copied, sent or shown. */
export interface Shelf {
  readonly plv: 1;
  readonly bundle: Bundle;
  readonly shared: readonly UniverseId[];
  readonly lens?: Lens;
  readonly bar?: readonly string[];
  /** A run that was not kept yet, to go on with: its record, replayed on return. */
  readonly run?: PlayRecord;
  /** `at` is when, in milliseconds. */
  readonly last?: { readonly u: UniverseId; readonly place: Id; readonly at: number };
  /** The reader has been told about their key. Once is enough. */
  readonly told?: true;
}

// ── what an artifact's frame gives, as far as it is used here ───────────────────────────

type Json = Record<string, unknown>;
interface Sample { (input: string, o: { readonly cache: false }): Promise<{ readonly text: string }> }
interface Room { emit(topic: string, data: unknown): Promise<void>; on(topic: string, fn: (m: { readonly sameTab: boolean; readonly peer: string; readonly data?: unknown }) => void, gone?: () => void): () => void }
interface Mcp { listTools(): Promise<{ readonly servers: readonly { readonly server: string; readonly tools: readonly { readonly name: string }[] }[] }>; callTool(server: string, tool: string, input: Json, o?: { readonly cache: false }): Promise<{ readonly payload?: unknown }> }
interface Doc { get(): Promise<{ readonly exists: boolean; data(): Json | undefined }>; set(d: Json): Promise<void> }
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

/**
 * A channel over a room that carries four kilobytes at a time and may drop any of them. Long text is folded and cut; a letter that arrives with
 * a piece missing is forgotten, and whoever sent it will say it again, because peers repeat themselves until they agree.
 */
const PIECE = 3600, TOPIC = 'plv';
export function overRoom(room: Room, pause = 55): Channel {
  const hears = new Set<(t: string) => void>(), coming = new Map<string, { readonly bits: (string | undefined)[]; left: number; at: number }>();
  let n = 0, road: Promise<void> = Promise.resolve(), shut = false;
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
  return {
    send(text) {
      // One letter after another, at a pace the room asks for: about eighteen pieces a second.
      road = road.then(async () => {
        const s = await fold(text), id = ++n, of = Math.max(1, Math.ceil(s.length / PIECE));
        for (let i = 0; i < of && !shut; i++) { await room.emit(TOPIC, [id, i, of, s.slice(i * PIECE, (i + 1) * PIECE)]); if (i + 1 < of) await new Promise((r) => setTimeout(r, pause)); }
      }).catch(() => { /* Dropped, like any lost letter. */ });
      return road;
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
  let url: URL;
  try { url = new URL(/^wss?:\/\//.test(address.trim()) ? address.trim() : `wss://${address.trim()}`); } catch { return Promise.reject(new Refusal('no-address', 'That is not an address a relay could have.', 'It looks like wss://relay.example.org/worlds.')); }
  return new Promise((done, fail) => {
    const hears = new Set<(t: string) => void>(); let s: WebSocket, met = false, shut = false, wait = 1000;
    const channel: Channel = { send: (t) => { if (s.readyState === WebSocket.OPEN) s.send(t); }, onText: (fn) => { hears.add(fn); return () => { hears.delete(fn); }; }, close: () => { shut = true; hears.clear(); s.close(); } };
    const dial = (): void => {
      try { s = new WebSocket(url); } catch { fail(new Refusal('no-relay', `This page may not reach ${url.host}.`, 'A page served over https can only reach a relay whose address begins with wss.')); return; }
      s.addEventListener('open', () => { wait = 1000; if (!met) { met = true; done({ name: url.host, channel }); } });
      s.addEventListener('message', (e) => { if (typeof e.data === 'string') for (const fn of hears) fn(e.data); });
      s.addEventListener('close', () => {
        if (shut) return;
        if (!met) { shut = true; fail(new Refusal('no-relay', `Nobody answered at ${url.host}.`, 'Check the address, or give each other the text of a universe instead: Copy this universe, and Take in a universe.')); return; }
        setTimeout(() => { if (!shut) dial(); }, wait); wait = Math.min(30_000, wait * 2);
      });
    };
    dial();
  });
}

// ── shelves ─────────────────────────────────────────────────────────────────────────────

const small = (): Storage | null => { try { const s = globalThis.localStorage; s.setItem('plv.try', '1'); s.removeItem('plv.try'); return s; } catch { return null; } };
const settled = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('storage')); });
const change = (db: IDBDatabase, how: (s: IDBObjectStore) => void): Promise<void> => new Promise((ok, no) => { const t = db.transaction('shelf', 'readwrite'); how(t.objectStore('shelf')); t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error ?? new Error('storage')); });
interface Deep { get(k: string): Promise<unknown>; put(k: string, v: unknown): Promise<void>; keys(from: string): Promise<readonly string[]>; drop(ks: readonly string[]): Promise<void> }
async function deep(): Promise<Deep | null> {
  try {
    const ask = indexedDB.open('pluriverse', 1); ask.onupgradeneeded = () => { ask.result.createObjectStore('shelf'); };
    const db = await Promise.race([settled(ask), new Promise<never>((_, no) => { ask.onblocked = () => no(new Error('blocked')); setTimeout(() => no(new Error('slow')), 1500); })]);
    return {
      get: (k) => settled<unknown>(db.transaction('shelf').objectStore('shelf').get(k)),
      put: (k, v) => change(db, (s) => { s.put(v, k); }), drop: (ks) => change(db, (s) => { for (const k of ks) s.delete(k); }),
      keys: async (from) => (await settled(db.transaction('shelf').objectStore('shelf').getAllKeys(IDBKeyRange.bound(from, `${from}\uffff`)))).filter((k) => typeof k === 'string'),
    };
  } catch { return null; }
}
/**
 * Files of scans, next to the shelf. What a record is called says whose it is, how long, and when it came, so that looking through them opens none, and two tabs
 * never disagree about a list. Somebody else's go first when room is short, the oldest of them before the rest.
 */
export function scanShelf(db: Deep, most = 96_000_000): Cupboard {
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
/**
 * The viewer's private corner of the page's own database, for when a browser clears what it kept. Each device writes its own copy, so that two never
 * overwrite each other; a device with nothing of its own takes the newest.
 */
const SLICE = 180_000;
interface Corner { read(): Promise<string | null>; write(text: string): Promise<void> }
export function corner(db: Db, viewer: string, device: string): Corner {
  const root = `data/users/${viewer}`; let turn = 0, busy: Promise<void> = Promise.resolve(), next: string | null = null;
  const put = async (text: string): Promise<void> => {
    const s = await fold(text), of = Math.ceil(s.length / SLICE), side = (turn ^= 1);
    // The old copy stays whole until the new one is.
    for (let i = 0; i < of; i++) await db.doc(`${root}/part-${device}-${side}-${i}`).set({ s: s.slice(i * SLICE, (i + 1) * SLICE) });
    await db.doc(`${root}/copy-${device}`).set({ side, of, n: s.length, at: Date.now() });
  };
  return {
    async read() {
      const copies = (await db.collection(root).get()).docs.filter((d) => d.id.startsWith('copy-')).map((d) => ({ id: d.id.slice(5), d: d.data() ?? {} })).sort((a, b) => Number(b.d['at']) - Number(a.d['at']));
      for (const { id, d } of copies) {
        const parts = await Promise.all(Array.from({ length: Math.min(64, Number(d['of']) || 0) }, (_, i) => db.doc(`${root}/part-${id}-${String(d['side'])}-${i}`).get()));
        const s = parts.map((p) => String(p.data()?.['s'] ?? '')).join('');
        if (s.length > 0 && s.length === d['n']) return unfold(s);
      }
      return null;
    },
    write(text) {
      const first = next === null; next = text;
      if (first) busy = busy.then(async () => { const t = next; next = null; if (t !== null) await put(t); }).catch(() => { /* The device's own copy stands; the next change tries again. */ });
      return busy;
    },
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
    if (isJson(p) && p['error'] !== undefined) throw new Refusal('pod', `${at} refused: ${String(p['message'] ?? p['error'])}`, 'Nothing was written.');
    return isJson(p) ? p : {};
  };
  return {
    async publish(args) {
      const r = await call('publish_context', args), url = r['descriptorUrl'];
      if (typeof url !== 'string') return { ok: false, says: `${at} took it and named no address for it, so whether it is there is not known.` };
      // Taken is not the same as there. Ask for it back before saying so.
      for (const wait of [700, 1600, 3500]) {
        await new Promise((ok) => setTimeout(ok, wait));
        const head = await call('get_current_head', { urn: args['graph_iri'] }).catch((): Json => ({})), h = head['head'];
        if (isJson(h) && h['descriptorUrl'] === url) return { ok: true, says: 'In your pod, and read back from it. It is sealed to you, but the relay did the sealing, so the relay could read it as it passed.' };
      }
      return { ok: true, says: 'Your pod has taken it. It cannot be read back yet; look again in a minute.' };
    },
    async find() {
      const r = await call('discover_context', { sort: 'newest-first', limit: 200 }), entries = Array.isArray(r['entries']) ? (r['entries'] as readonly unknown[]) : [], out: string[] = [];
      const ours = entries.filter(isJson).filter((e) => Array.isArray(e['describes']) && (e['describes'] as readonly unknown[]).some((d) => typeof d === 'string' && d.startsWith('urn:plv:'))).slice(0, 24);
      for (const e of ours) { const url = e['descriptorUrl']; if (typeof url !== 'string') continue; const g = (await call('get_descriptor', { url }).catch((): Json => ({})))['graph']; if (isJson(g) && typeof g['content'] === 'string') out.push(g['content']); }
      return out;
    },
  };
}

// ── all of it ───────────────────────────────────────────────────────────────────────────

const WHY: Readonly<Record<string, readonly [string, string]>> = {
  not_granted: ['Claude was not allowed to answer for this page.', 'Load the page again to be asked again, or give the question to your own agent.'],
  sampling_disabled: ['Claude is not available on this account.', 'Give the question to your own agent instead.'],
  rate_limited: ['You have asked as much as you may for now.', 'Wait a few minutes, or give the question to your own agent.'],
  session_expired: ['You have been signed out.', 'Sign in again and ask once more.'],
  refused: ['Claude would not answer that.', 'Ask about something else that is open.'],
  prompt_too_large: ['There is too much here to ask about at once.', 'Choose one thing that is open and ask about that.'],
};

/** Quick: only what is on this device is waited for. The rest arrives through onChange, or never. */
export async function findHost(): Promise<Host> {
  const heard = new Set<() => void>(), use = frame(), box = small(), db = await deep(), tabs = overTabs();
  const late: { ask: Host['ask']; pod: Host['pod']; saver: Downloads | null; corner: Corner | null } = { ask: null, pod: null, saver: null, corner: null };
  const channels: { readonly name: string; readonly channel: Channel }[] = tabs ? [{ name: 'Your other tabs', channel: tabs }] : [];
  const changed = (): void => { for (const fn of heard) fn(); };
  // A page that is closing may be gone before its database has written anything, so what is written then is also put where writing is immediate.
  let closing = false; window.addEventListener('pagehide', () => { closing = true; }, { capture: true }); window.addEventListener('pageshow', () => { closing = false; });
  const parting = { get: () => { try { return box?.getItem('plv.parting') ?? null; } catch { return null; } }, put: (t: string) => { try { box?.setItem('plv.parting', t); } catch { parting.drop(); /* Too much for it: an old one must not be taken for the last. */ } }, drop: () => { try { box?.removeItem('plv.parting'); } catch { /* Nothing was there. */ } } };
  let memory: string | null = null, cornered: Promise<void> = Promise.resolve();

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
    cornered = Promise.all([use('db'), use('user')]).then(async ([d, u]) => {
      const id = d && u ? await u.id().catch(() => null) : null; if (!d || !id) return;
      let device = box?.getItem('plv.device') ?? ''; if (!/^[0-9a-f]{12}$/.test(device)) { device = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { box?.setItem('plv.device', device); } catch { /* Then this visit has a copy to itself. */ } }
      late.corner = corner(d, id, device); changed();
    });
  }
  const local = { read: async (): Promise<string | null> => { const last = parting.get(); if (last !== null) return last; const v = db ? await db.get('shelf').catch(() => null) : box?.getItem('plv.shelf') ?? null; return typeof v === 'string' ? v : null; } };

  return {
    get ask() { return late.ask; }, get pod() { return late.pod; }, channels,
    relay: use ? null : overSocket,
    shelf: {
      async read() {
        const here = await local.read(); if (here !== null) return here;
        // Nothing on this device: worth a moment to see whether another one left a copy, and no more than a moment.
        await Promise.race([cornered, new Promise((ok) => setTimeout(ok, use ? 1500 : 0))]);
        return (await Promise.race([late.corner?.read().catch(() => null) ?? null, new Promise<null>((ok) => setTimeout(() => ok(null), 2500))])) ?? memory;
      },
      async write(text) {
        memory = text; void late.corner?.write(text);
        if (db) { if (closing) parting.put(text); await db.put('shelf', text); parting.drop(); }
        else if (box) { try { box.setItem('plv.shelf', text); } catch { throw new Refusal('shelf-full', 'This browser will not keep any more for this page.', 'Save the book, or copy your universe somewhere safe, before you close it.'); } }
        else if (!late.corner) throw new Refusal('no-shelf', 'This browser keeps nothing for this page.', 'Copy your universe before you close it, or it goes with the page.');
      },
      get where() { return db ?? box ? (late.corner ? 'on this device, with a private copy on your account' : 'on this device') : late.corner ? 'privately on your account' : 'only in this page, until it closes'; },
      scans: db ? scanShelf(db) : inMemory(),
    },
    key: box ? { read: async () => box.getItem('plv.key'), write: async (t) => { try { box.setItem('plv.key', t); } catch { throw new Refusal('no-shelf', 'This browser would not keep the key.', 'Save the key to a file now, or it goes with the page.'); } } } : null,
    zips: use !== null,
    async save(name, what) {
      if (use) { if (!late.saver) return false; try { await late.saver.save(typeof what === 'string' ? { filename: name, data: what } : { filename: `${name.replace(/\.[a-z0-9]+$/i, '')}.zip`, data: zipped(name, what) }); return true; } catch { return false; } }
      const url = URL.createObjectURL(typeof what === 'string' ? new Blob([what], { type: 'text/plain;charset=utf-8' }) : new Blob([what as BlobPart], { type: 'application/octet-stream' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); return true;
    },
    async copy(text) {
      try { await navigator.clipboard.writeText(text); return true; } catch { /* The old way, then. */ }
      const t = document.createElement('textarea'), from = document.activeElement; t.value = text; t.setAttribute('aria-hidden', 'true'); t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); if (from instanceof HTMLElement) from.focus({ preventScroll: true }); return ok;
    },
    onChange(fn) { heard.add(fn); return () => { heard.delete(fn); }; },
  };
}
