/**
 * The relay strangers can meet over: any number of rooms, each under a number nobody can guess. Whatever one end of a room sends goes to the others, and nowhere else.
 * It cannot read what passes: letters are sealed before they come (../src/meet.ts), under a key that is only in the link people give each other. It keeps nothing and
 * writes nothing down of who came. One file on its own, with `ws` and nothing else, because that is all that its image holds.
 *
 * PORT (default 8080), HOST (default every address), INTEREGO_BUILD_SHA. BEHIND_PROXY=1 where something in front of it says in X-Forwarded-For who is calling.
 */
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

/** What one caller, one room and one day may cost. Anybody can call, so all of it has an end. */
export const BOUNDS = {
  /** Ends in one room, ends from one address, ends in all, and calls from one address in a minute. */
  room: 8, address: 16, ends: 800, calls: 60,
  /** The longest letter, in bytes. Longer ones come in pieces. */
  letter: 66_000,
  /** Bytes a second from one end for as long as it likes, and how much it may send at once before that. Every letter counts for some more than it weighs. Whoever goes faster is read more slowly. */
  pace: 256_000, burst: 4_000_000, toll: 1000,
  /** Bytes that may wait for one end that does not keep up, and for all of them together. What comes on top of that it misses, and asks for again. */
  behind: 1_000_000, waiting: 100_000_000,
  /** Bytes sent on in a day, over all and for one address. What goes out is what costs money. */
  day: 5_000_000_000, share: 1_000_000_000,
  /** Milliseconds between two looks at who is still there. */
  beat: 30_000,
};
export type Bounds = typeof BOUNDS;
/** Why somebody is not let in, or is let go. The page says each of them in its own words. */
export const WHY = { room: 4001, address: 4002, full: 4003, day: 4004 } as const;

interface End { readonly ws: WebSocket; readonly from: string; purse: number; at: number; rests: boolean; alive: boolean }
export interface Rooms { readonly port: number; readonly ends: () => number; readonly rooms: () => number; readonly sent: () => number; readonly close: () => Promise<void> }

/** One caller, as far as it can be told: an IPv4 address, or the 64 bits of an IPv6 address that one household has to itself. */
export function caller(raw: string | undefined): string {
  const a = (raw ?? '').trim().replace(/^\[|\]$/g, '').replace(/%.*$/, ''), kind = isIP(a);
  if (kind === 4) return a; if (kind === 0) return 'unknown';
  const short = new URL(`http://[${a}]`).hostname.slice(1, -1), [head = '', tail] = short.split('::'), h = head === '' ? [] : head.split(':'), t = tail === undefined || tail === '' ? [] : tail.split(':');
  const all = [...h, ...new Array<string>(tail === undefined ? 0 : 8 - h.length - t.length).fill('0'), ...t];
  // An IPv4 address written as one of IPv6 is that address.
  if (all.slice(0, 5).every((x) => x === '0') && all[5] === 'ffff') { const n = Number.parseInt(all[6] ?? '0', 16) * 65536 + Number.parseInt(all[7] ?? '0', 16); return [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.'); }
  return `${all.slice(0, 4).join(':')}::/64`;
}

const HELLO = `This is a relay for Pluriverse, a game of worlds that many people write.
It passes sealed letters between those who hold the same link. It cannot read them, and keeps nothing.
To meet somebody over it, open the game and look under Everything, Meet somebody:
https://markjspivey-xwisee.github.io/interego/applications/pluriverse/
`;

export function openRooms(opts: { readonly port?: number; readonly host?: string; readonly proxied?: boolean; readonly build?: string; readonly bounds?: Partial<Bounds>; readonly now?: () => number } = {}): Promise<Rooms> {
  const b: Bounds = { ...BOUNDS, ...opts.bounds }, now = opts.now ?? Date.now, rooms = new Map<string, Set<End>>(), addresses = new Map<string, number>();
  let ends = 0, waiting = 0, sent = 0, day = '', minute = 0;
  /** What each address had sent on today, and how often each called in this minute. Both are forgotten when that is over. */
  const shares = new Map<string, number>(), calls = new Map<string, number>();
  const turn = (): void => { const t = now(), d = new Date(t).toISOString().slice(0, 10), m = Math.floor(t / 60_000); if (d !== day) { day = d; sent = 0; shares.clear(); } if (m !== minute) { minute = m; calls.clear(); } };
  /** Adds to what is counted of one address. There is only so much room to count in, and whoever comes after that is counted together. */
  const count = (in1: Map<string, number>, who: string, n: number): number => { const k = in1.has(who) || in1.size < 20_000 ? who : 'others', x = (in1.get(k) ?? 0) + n; in1.set(k, x); return x; };

  const http = createServer((req, res) => {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'no-store');
    const path = (req.url ?? '').split('?')[0], looks = req.method === 'GET' || req.method === 'HEAD';
    if (looks && path === '/health') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ status: 'ok', service: 'pluriverse-relay', build: opts.build ?? 'unset' })); return; }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.statusCode = !looks ? 405 : path === '/' ? 200 : 404;
    res.end(!looks ? 'There is nothing to send here.\n' : path === '/' ? HELLO : 'There is nothing here.\n');
  });
  http.headersTimeout = 10_000; http.requestTimeout = 10_000; http.maxConnections = b.ends + 400;

  const sockets = new WebSocketServer({ noServer: true, maxPayload: b.letter, perMessageDeflate: false });
  const from = (req: IncomingMessage): string => { const h = req.headers['x-forwarded-for'], last = opts.proxied === true ? (Array.isArray(h) ? h.at(-1) : h)?.split(',').at(-1) : undefined; return caller(last ?? req.socket.remoteAddress); };
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => { socket.destroy(); });
    const room = /^\/([0-9a-f]{32})$/.exec(req.url ?? '')?.[1], who = from(req); turn();
    const no = (line: string): void => { socket.end(`HTTP/1.1 ${line}\r\nStrict-Transport-Security: max-age=31536000\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    if (room === undefined) { no('404 Not Found'); return; }
    if (count(calls, who, 1) > b.calls) { no('429 Too Many Requests'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => { enter(ws, room, who); });
  });

  function enter(ws: WebSocket, name: string, who: string): void {
    ws.on('error', () => { ws.terminate(); });
    const room = rooms.get(name) ?? new Set<End>();
    // A browser is told nothing of a call that was turned down, only of one that was taken and ended. So it is taken, and ended with the reason.
    if (sent >= b.day || (shares.get(who) ?? 0) >= b.share) { ws.close(WHY.day, 'no more today'); return; }
    if (ends >= b.ends) { ws.close(WHY.full, 'full'); return; }
    if ((addresses.get(who) ?? 0) >= b.address) { ws.close(WHY.address, 'too many from this address'); return; }
    if (room.size >= b.room) { ws.close(WHY.room, 'this room is full'); return; }
    const e: End = { ws, from: who, purse: b.burst, at: now(), rests: false, alive: true };
    room.add(e); rooms.set(name, room); ends++; addresses.set(who, (addresses.get(who) ?? 0) + 1);
    ws.on('close', () => { room.delete(e); if (room.size === 0 && rooms.get(name) === room) rooms.delete(name); ends--; const left = (addresses.get(who) ?? 1) - 1; if (left > 0) addresses.set(who, left); else addresses.delete(who); });
    ws.on('pong', () => { e.alive = true; });
    ws.on('message', (m, binary) => {
      e.alive = true;
      // Whatever can be read does not belong here. Whoever sends it may think that it is sealed.
      if (!binary) { ws.close(1003, 'sealed letters only'); return; }
      if (ws.readyState === WebSocket.OPEN) pass(room, e, m as Buffer);
    });
    // Text comes from the relay alone, and this is all it ever says.
    ws.send('in');
  }

  const earn = (e: End): void => { const t = now(); e.purse = Math.min(b.burst, e.purse + ((t - e.at) / 1000) * b.pace); e.at = t; };
  /** Not read from until what it owes is made good. Several letters may have been read at once, so what it owes is looked at again then. */
  const rest = (e: End): void => { e.rests = true; e.ws.pause(); setTimeout(() => { earn(e); if (e.purse < 0) { rest(e); return; } e.rests = false; e.alive = true; e.ws.resume(); }, Math.ceil((-e.purse / b.pace) * 1000)).unref(); };

  function pass(room: ReadonlySet<End>, e: End, m: Buffer): void {
    turn(); earn(e); e.purse -= m.length + b.toll; if (e.purse < 0 && !e.rests) rest(e);
    let out = 0;
    for (const x of room) {
      if (x === e || x.ws.readyState !== WebSocket.OPEN || x.ws.bufferedAmount + m.length > b.behind || waiting + m.length > b.waiting) continue;
      waiting += m.length; out += m.length; x.ws.send(m, { binary: true }, () => { waiting -= m.length; });
    }
    if (out === 0) return;
    sent += out;
    if (count(shares, e.from, out) >= b.share) for (const r of rooms.values()) for (const x of r) if (x.from === e.from) x.ws.close(WHY.day, 'no more today');
    if (sent >= b.day) for (const r of rooms.values()) for (const x of r) x.ws.close(WHY.day, 'no more today');
  }

  // A line that broke off without a word is found out by asking.
  const beat = setInterval(() => { for (const r of rooms.values()) for (const e of r) { if (!e.alive && !e.rests) { e.ws.terminate(); continue; } e.alive = false; e.ws.ping(); } }, b.beat); beat.unref();
  return new Promise((done, fail) => {
    http.once('error', fail);
    http.listen({ port: opts.port ?? 0, ...(opts.host === undefined ? {} : { host: opts.host }) }, () => {
      const at = http.address();
      done({ port: typeof at === 'object' && at !== null ? at.port : 0, ends: () => ends, rooms: () => rooms.size, sent: () => sent,
        // Whoever is here is told that it comes back, and calls again.
        close: () => new Promise((ok) => { clearInterval(beat); for (const x of sockets.clients) x.close(1012, 'back in a moment'); http.close(() => { ok(); }); http.closeIdleConnections(); setTimeout(() => { for (const x of sockets.clients) x.terminate(); http.closeAllConnections(); }, 1500).unref(); }) });
    });
  });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = (name: string): string | undefined => { const x = process.env[name]?.trim(); return x === '' ? undefined : x; }, host = env('HOST'), build = env('INTEREGO_BUILD_SHA');
  const relay = await openRooms({ port: Number(env('PORT') ?? 8080), proxied: env('BEHIND_PROXY') === '1', ...(host === undefined ? {} : { host }), ...(build === undefined ? {} : { build }) });
  process.stdout.write(`pluriverse relay at port ${relay.port}\n`);
  // How busy it is, once an hour, for whoever pays for it. Never who.
  setInterval(() => { if (relay.ends() > 0 || relay.sent() > 0) process.stdout.write(`${relay.ends()} ends in ${relay.rooms()} rooms. ${Math.round(relay.sent() / 1e6)} MB sent on today.\n`); }, 3_600_000).unref();
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => { void relay.close().then(() => { process.exit(0); }); });
}
