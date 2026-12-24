/**
 * The relay strangers meet over: who hears whom, what it turns away, and what one caller, one room and one day can use up.
 */
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { BOUNDS, WHY, caller, openRooms, type Bounds, type Rooms } from '../relay/server.js';

const open: { close(): unknown }[] = [];
afterEach(async () => { for (const x of open.splice(0).reverse()) await x.close(); });
const rooms = async (bounds: Partial<Bounds> = {}, more: { proxied?: boolean; now?: () => number } = {}): Promise<Rooms> => { const r = await openRooms({ host: '127.0.0.1', bounds, ...more }); open.push(r); return r; };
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
    const r = await rooms({ room: 2, address: 3, ends: 5, calls: 6 }, { proxied: true }), at = (n: number): Record<string, string> => ({ 'X-Forwarded-For': `6.6.6.6, 10.0.0.${n}` });
    await end(r, A, at(1)); await end(r, A, at(1)); expect((await end(r, A, at(2))).code).toBe(WHY.room);
    const third = await end(r, B, at(1)); expect((await end(r, B, at(1))).code).toBe(WHY.address);
    // What the caller itself writes in that header counts for nothing, and whoever leaves makes room.
    expect((await end(r, B, { 'X-Forwarded-For': '1.2.3.4, 10.0.0.1' })).code).toBe(WHY.address); third.ws.close(); await until(() => r.ends() === 2); expect((await end(r, B, at(1))).words).toEqual(['in']);
    expect((await end(r, B, at(1))).http).toBe(429);
    await end(r, B, at(3)); await end(r, 'c'.repeat(32), at(3)); expect((await end(r, 'd'.repeat(32), at(4))).code).toBe(WHY.full); expect(r.ends()).toBe(5);
      });

  it('passes on only so much in a day, over all and for one address, and begins anew the next', async () => {
    let t = Date.UTC(2030, 0, 1, 23); const r = await rooms({ share: 1000, day: 2000 }, { proxied: true, now: () => t }), at = (n: number): Record<string, string> => ({ 'X-Forwarded-For': `10.0.0.${n}` });
    const a = await end(r, A, at(1)), b = await end(r, A, at(2)), c = await end(r, A, at(3)); a.ws.send(letter(400)); await until(() => c.got.length === 1); expect([a, b, c].map((x) => x.code)).toEqual([null, null, null]);
    a.ws.send(letter(400)); await until(() => a.code !== null); expect(a.code).toBe(WHY.day); expect(b.code).toBeNull(); expect((await end(r, A, at(1))).code).toBe(WHY.day);
    b.ws.send(letter(400)); await until(() => b.code !== null && c.code !== null); expect([b.code, c.code]).toEqual([WHY.day, WHY.day]); expect((await end(r, B, at(9))).code).toBe(WHY.day); expect(r.sent()).toBe(2000);
    t += 3_600_000; expect((await end(r, A, at(1))).words).toEqual(['in']); expect(r.sent()).toBe(0);
  });

  it('reads whoever sends too fast more slowly, and loses none of it', async () => {
    const r = await rooms({ burst: 10_000, pace: 20_000, toll: 0 }), a = await end(r, A), b = await end(r, A), t = performance.now();
    for (let i = 0; i < 30; i++) a.ws.send(letter(1000, i)); await until(() => b.got.length === 30); const took = performance.now() - t; expect(b.got.map((x) => x[0])).toEqual(Array.from({ length: 30 }, (_, i) => i));
    a.ws.send(letter(1000, 99)); await until(() => b.got.length === 31); expect(performance.now() - t).toBeGreaterThan(900); expect(took).toBeLessThan(3000);
  });

  it('does not hold on to more than so much for whoever does not keep up, and goes on for the others', async () => {
    const r = await rooms({ behind: 200_000, burst: 1e9, pace: 1e9 }), a = await end(r, A), slow = await end(r, A), b = await end(r, A); slow.ws.pause();
    for (let i = 0; i < 400; i++) { a.ws.send(letter(60_000)); if (i % 20 === 0) await soon(5); } await until(() => b.got.length === 400, 15_000);
    slow.ws.resume(); await soon(400); expect(slow.got.length).toBeGreaterThan(0); expect(slow.got.length).toBeLessThan(400); expect(slow.code).toBeNull();
    // It goes on hearing what is said from then on.
    const had = slow.got.length; a.ws.send(letter(10)); await until(() => slow.got.length === had + 1);
  }, 20_000);

  it('finds out whose line broke off without a word, and says goodbye when it is stopped', async () => {
    const r = await rooms({ beat: 80 }), a = await end(r, A), gone = await end(r, A); gone.ws.pause(); await until(() => r.ends() === 1); await soon(300); expect(a.code).toBeNull();
    await r.close(); await until(() => a.code !== null); expect(a.code).toBe(1012);
  });

  it('counts one household as one caller', () => {
    expect(['1.2.3.4', ' 1.2.3.4 ', '::ffff:1.2.3.4', '::ffff:102:304'].map(caller)).toEqual(['1.2.3.4', '1.2.3.4', '1.2.3.4', '1.2.3.4']);
    expect(['2001:db8:1:2::1', '2001:DB8:1:2:ffff::9', '[2001:db8:1:2:3:4:5:6]', '2001:db8:1:2::1%eth0'].map(caller)).toEqual(Array.from({ length: 4 }, () => '2001:db8:1:2::/64')); expect(caller('2001:db8:1:3::1')).not.toBe(caller('2001:db8:1:2::1'));
    expect(caller('::1')).toBe('0:0:0:0::/64'); expect([undefined, '', 'nonsense', '1.2.3.4:80'].map(caller)).toEqual(['unknown', 'unknown', 'unknown', 'unknown']);
  });
});
