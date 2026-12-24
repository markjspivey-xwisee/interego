/**
 * The relay strangers meet over: who hears whom, what it turns away, and what one caller, one room and one day can use up.
 */
import { randomBytes } from 'node:crypto';
import { connect, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { BOUNDS, WHY, caller, openRooms, type Bounds, type Rooms } from '../relay/server.js';

const open: { close(): unknown }[] = [];
afterEach(async () => { for (const x of open.splice(0).reverse()) await x.close(); });
const rooms = async (bounds: Partial<Bounds> = {}, more: { proxied?: string; now?: () => number } = {}): Promise<Rooms> => { const r = await openRooms({ host: '127.0.0.1', bounds, ...more }); open.push(r); return r; };
const A = 'a'.repeat(32), B = 'b'.repeat(32), soon = (ms = 60): Promise<void> => new Promise((ok) => { setTimeout(ok, ms); });
/** One end, as bare as can be: what it was told, and how it ended. */
interface End { readonly ws: WebSocket; readonly got: Buffer[]; readonly words: string[]; code: number | null; http: number | null }
const end = async (r: Rooms, room: string, headers: Record<string, string> = {}): Promise<End> => {
  const ws = new WebSocket(`ws://127.0.0.1:${r.port}/${room}`, { headers }), e: End = { ws, got: [], words: [], code: null, http: null };
  open.push({ close: () => { ws.terminate(); } }); ws.on('error', () => undefined);
  await new Promise<void>((ok) => { ws.on('message', (d: Buffer, binary) => { if (binary) e.got.push(d); else { e.words.push(String(d)); ok(); } }); ws.on('close', (code) => { e.code = code; ok(); }); ws.on('unexpected-response', (_q, res) => { e.http = res.statusCode ?? 0; res.resume(); ok(); }); });
  return e;
};
const until = async (what: () => boolean, ms = 4000): Promise<void> => { for (let i = 0; i < ms / 10; i++) { if (what()) return; await soon(10); } throw new Error('it never came to that'); };
const letter = (n: number, x = 7): Buffer => Buffer.alloc(n, x);

describe('the relay', () => {
  it('gives what one end of a room sends to the others there, once, and to nobody else', async () => {
    const r = await rooms(), a = await end(r, A), b = await end(r, A), c = await end(r, A), other = await end(r, B);
    expect([a, b, c, other].map((x) => x.words)).toEqual([['in'], ['in'], ['in'], ['in']]); expect([r.ends(), r.rooms()]).toEqual([4, 2]);
    a.ws.send(letter(50)); await until(() => b.got.length === 1 && c.got.length === 1); await soon();
    expect(b.got[0]).toEqual(letter(50)); expect([a, b, c, other].map((x) => x.got.length)).toEqual([0, 1, 1, 0]);
    // A room is there for as long as somebody is.
    other.ws.close(); await until(() => r.rooms() === 1); for (const x of [a, b, c]) x.ws.close(); await until(() => r.ends() === 0 && r.rooms() === 0);
  });

  it('has rooms only under numbers that cannot be guessed, says what it is, and tells the browser to come back over https', async () => {
    const r = await rooms();
    for (const path of ['', 'lobby', 'A'.repeat(32), `${A}?x=1`, `${A}/`, 'health']) expect((await end(r, path)).http, path).toBe(404);
    const get = (path: string, init?: RequestInit): Promise<Response> => fetch(`http://127.0.0.1:${r.port}${path}`, init);
    const all = await Promise.all([get('/'), get('/health'), get(`/${A}`), get('/', { method: 'POST', body: 'x' })]); expect(all.map((x) => x.status)).toEqual([200, 200, 404, 405]);
    for (const x of all) expect(x.headers.get('strict-transport-security')).toBe('max-age=31536000');
    expect(await all[0]?.text()).toContain('https://markjspivey-xwisee.github.io/interego/applications/pluriverse/'); expect(await all[1]?.json()).toEqual({ status: 'ok', service: 'pluriverse-relay', build: 'unset' }); expect(r.ends()).toBe(0);
  });

  it('carries nothing that can be read, and ends the line of whoever sends it', async () => {
    const r = await rooms(), a = await end(r, A), b = await end(r, A);
    a.ws.send('{"plv":"hello"}'); await until(() => a.code !== null); expect(a.code).toBe(1003); await soon(); expect(b.words).toEqual(['in']); expect(b.got).toEqual([]);
    const c = await end(r, A); c.ws.send(letter(BOUNDS.letter + 1)); await until(() => c.code !== null); expect(c.code).toBe(1009); expect(b.got).toEqual([]);
  });

  it('lets in only so many: to a room, from an address, in all, and in a minute, and says which it was', async () => {
    const r = await rooms({ room: 2, address: 3, ends: 5, calls: 6 }, { proxied: 'X-Forwarded-For' }), at = (n: number): Record<string, string> => ({ 'X-Forwarded-For': `6.6.6.6, 10.0.0.${n}` });
    await end(r, A, at(1)); await end(r, A, at(1)); expect((await end(r, A, at(2))).code).toBe(WHY.room);
    const third = await end(r, B, at(1)); expect((await end(r, B, at(1))).code).toBe(WHY.address);
    // What the caller itself writes in that header counts for nothing, and whoever leaves makes room.
    expect((await end(r, B, { 'X-Forwarded-For': '1.2.3.4, 10.0.0.1' })).code).toBe(WHY.address); third.ws.close(); await until(() => r.ends() === 2); expect((await end(r, B, at(1))).words).toEqual(['in']);
    expect((await end(r, B, at(1))).http).toBe(429);
    await end(r, B, at(3)); await end(r, 'c'.repeat(32), at(3)); expect((await end(r, 'd'.repeat(32), at(4))).code).toBe(WHY.full); expect(r.ends()).toBe(5);
  });

  it('passes on only so much in a day, over all and for one address, and begins anew the next', async () => {
    let t = Date.UTC(2030, 0, 1, 23); const r = await rooms({ share: 1000, day: 2000 }, { proxied: 'X-Forwarded-For', now: () => t }), at = (n: number): Record<string, string> => ({ 'X-Forwarded-For': `10.0.0.${n}` });
    const a = await end(r, A, at(1)), b = await end(r, A, at(2)), c = await end(r, A, at(3)); a.ws.send(letter(400)); await until(() => c.got.length === 1); expect([a, b, c].map((x) => x.code)).toEqual([null, null, null]);
    a.ws.send(letter(400)); await until(() => a.code !== null); expect(a.code).toBe(WHY.day); expect(b.code).toBeNull(); expect((await end(r, A, at(1))).code).toBe(WHY.day);
    b.ws.send(letter(400)); await until(() => b.code !== null && c.code !== null); expect([b.code, c.code]).toEqual([WHY.day, WHY.day]); expect((await end(r, B, at(9))).code).toBe(WHY.day); expect(r.sent()).toBe(2000);
    t += 3_600_000; expect(r.sent()).toBe(0); expect((await end(r, A, at(1))).words).toEqual(['in']);
  });

  it('reads whoever sends too fast more slowly, and loses none of it', async () => {
    const r = await rooms({ burst: 10_000, pace: 20_000, toll: 0 }), a = await end(r, A), b = await end(r, A), t = performance.now();
    for (let i = 0; i < 30; i++) a.ws.send(letter(1000, i)); await until(() => b.got.length === 30); const took = performance.now() - t; expect(b.got.map((x) => x[0])).toEqual(Array.from({ length: 30 }, (_, i) => i));
    a.ws.send(letter(1000, 99)); await until(() => b.got.length === 31); expect(performance.now() - t).toBeGreaterThan(900); expect(took).toBeLessThan(3000);
  });

  it('does not hold on to more than so much for whoever does not keep up, and goes on for the others', async () => {
    const r = await rooms({ behind: 200_000, burst: 1e9, pace: 1e9 }), a = await end(r, A), slow = await end(r, A), b = await end(r, A); slow.ws.pause();
    // Two at a time, and the next when these are there: whoever does keep up is never behind, however busy the machine is.
    for (let i = 2; i <= 400; i += 2) { a.ws.send(letter(60_000)); a.ws.send(letter(60_000)); await until(() => b.got.length === i, 10_000); }
    slow.ws.resume(); await until(() => slow.got.length > 0); for (let n = -1; n !== slow.got.length;) { n = slow.got.length; await soon(300); } expect(slow.got.length).toBeLessThan(400); expect(slow.code).toBeNull();
    // It goes on hearing what is said from then on.
    const had = slow.got.length; a.ws.send(letter(10)); await until(() => slow.got.length === had + 1);
  }, 40_000);

  it('finds out whose line broke off without a word, and says goodbye when it is stopped', async () => {
    const r = await rooms({ beat: 80 }), a = await end(r, A), gone = await end(r, A); gone.ws.pause(); await until(() => r.ends() === 1); await soon(300); expect(a.code).toBeNull();
    await r.close(); await until(() => a.code !== null); expect(a.code).toBe(1012);
  });

  it('says to whoever asks which address it counts them under', async () => {
    const you = async (r: Rooms, headers: Record<string, string>): Promise<string> => (await fetch(`http://127.0.0.1:${r.port}/you`, { headers })).text(), both = { 'X-Real-IP': '10.0.0.7', 'X-Forwarded-For': '10.0.0.8, 10.0.0.9' };
    // Without a header to look in, whatever a caller says of itself counts for nothing.
    expect(await you(await rooms(), both)).toBe('This relay counts you under 127.0.0.1.\n'); expect(await you(await rooms({}, { proxied: 'X-Real-IP' }), both)).toContain('under 10.0.0.7.'); expect(await you(await rooms({}, { proxied: 'X-Forwarded-For' }), both)).toContain('under 10.0.0.9.');
    expect(await you(await rooms({}, { proxied: 'X-Real-IP' }), {})).toContain('under 127.0.0.1.'); expect(await you(await rooms({}, { proxied: 'X-Real-IP' }), { 'X-Real-IP': '2001:db8:1:2:3::4' })).toContain('under 2001:db8:1:2::/64.');
  });

  /** A line on which frames are written by hand, as no honest end would write them. `op` is the first byte of a frame: 2 begins a letter, 0 goes on with it, 0x89 is a ping. */
  const bare = async (r: Rooms, room: string): Promise<Socket> => {
    const s = connect(r.port, '127.0.0.1'); open.push({ close: () => { s.destroy(); } }); s.on('error', () => undefined);
    s.write(`GET /${room} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\n\r\n`);
    await new Promise<void>((ok) => { s.once('data', () => { ok(); }); }); return s;
  };
  const frame = (op: number, body = 'x'): Buffer => Buffer.concat([Buffer.from([op, 0x80 | body.length, 0, 0, 0, 0]), Buffer.from(body)]);

  it('does not hold a letter that comes in crumbs, and takes one that comes in a few parts', async () => {
    const r = await rooms({ frames: 8, bits: 16 }), b = await end(r, A), many = await bare(r, A); expect(r.ends()).toBe(2);
    many.write(frame(2)); for (let i = 0; i < 6; i++) many.write(frame(0)); many.write(frame(0x80)); await until(() => b.got.length === 1); expect(String(b.got[0])).toBe('x'.repeat(8));
    many.write(frame(2)); for (let i = 0; i < 8; i++) many.write(frame(0)); await until(() => r.ends() === 1);
    // One frame, a byte at a time.
    const slow = await bare(r, A); slow.setNoDelay(true); for (const x of frame(2, 'y'.repeat(100))) { slow.write(Buffer.from([x])); await soon(2); } await until(() => r.ends() === 1); expect(b.got.length).toBe(1); expect(b.code).toBeNull();
  });

  it('answers a ping, and lets whoever pings without end wait like whoever sends without end', async () => {
    const r = await rooms({ burst: 20_000, pace: 20_000 }), a = await end(r, A); let pongs = 0; a.ws.on('pong', () => { pongs++; });
    a.ws.ping('x'); await until(() => pongs === 1); const t = performance.now(); for (let i = 0; i < 38; i++) a.ws.ping('x'); a.ws.send(letter(10)); const b = await end(r, A); a.ws.send(letter(10, 9)); await until(() => b.got.some((x) => x[0] === 9)); expect(performance.now() - t).toBeGreaterThan(700); expect(a.code).toBeNull();
  });

  it('says that it is still there, so that a dead line can be told from a quiet one', async () => {
    const r = await rooms({ beat: 60 }), a = await end(r, A); await until(() => a.words.length > 3); expect(new Set(a.words)).toEqual(new Set(['in']));
  });

  it('gives a whole network of IPv6 addresses only a few times what one address has', async () => {
    const r = await rooms({ address: 1, network: 2 }, { proxied: 'X-Forwarded-For' }), at = (net: string): Record<string, string> => ({ 'X-Forwarded-For': `2001:db8:${net}::1` });
    expect((await end(r, A, at('1:1'))).words).toEqual(['in']); expect((await end(r, A, at('1:1'))).code).toBe(WHY.address); const b = await end(r, A, at('1:2')); expect(b.words).toEqual(['in']);
    expect((await end(r, A, at('1:3'))).code).toBe(WHY.address); expect((await end(r, A, at('2:1'))).words).toEqual(['in']); b.ws.close(); await until(() => r.ends() === 2); expect((await end(r, A, at('1:3'))).words).toEqual(['in']);
  });

  it('counts one household as one caller, and knows the network it is in', () => {
    expect(['1.2.3.4', ' 1.2.3.4 ', '::ffff:1.2.3.4', '::ffff:102:304'].map(caller)).toEqual(Array.from({ length: 4 }, () => ['1.2.3.4']));
    expect(['2001:db8:1:2::1', '2001:DB8:1:2:ffff::9', '[2001:db8:1:2:3:4:5:6]', '2001:db8:1:2::1%eth0'].map(caller)).toEqual(Array.from({ length: 4 }, () => ['2001:db8:1:2::/64', '2001:db8:1::/48'])); expect(caller('2001:db8:1:3::1')).toEqual(['2001:db8:1:3::/64', '2001:db8:1::/48']);
    expect(caller('::1')[0]).toBe('0:0:0:0::/64'); expect([undefined, '', 'nonsense', '1.2.3.4:80'].map(caller)).toEqual(Array.from({ length: 4 }, () => ['unknown']));
  });
});
