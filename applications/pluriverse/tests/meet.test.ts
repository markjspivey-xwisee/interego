/**
 * The link that leads to a meeting: what it says to whom, how letters are sealed, and that it brings a person, an agent and the command line into one world, over a relay
 * that can read nothing of it.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { Company, createPluriverseHandlers, dial } from '../bridge/handlers.js';
import { BOUNDS, WHY, openRooms, type Bounds, type Rooms } from '../relay/server.js';
import { newKeys } from '../src/bytes.js';
import { Pluriverse } from '../src/engine.js';
import { PAGE, RELAY, Seal, linkTo, newMeeting, noRoad, readMeeting, roomOf, whyGone, whyNot } from '../src/meet.js';

const open: { close(): unknown }[] = [];
afterEach(async () => { for (const x of open.splice(0).reverse()) await x.close(); });
const rooms = async (bounds: Partial<Bounds> = {}): Promise<Rooms> => { const r = await openRooms({ host: '127.0.0.1', bounds }); open.push(r); return r; };
const soon = (ms = 60): Promise<void> => new Promise((ok) => { setTimeout(ok, ms); });
const until = async (what: () => boolean, ms = 4000): Promise<void> => { for (let i = 0; i < ms / 10; i++) { if (what()) return; await soon(10); } throw new Error('it never came to that'); };

describe('a link', () => {
  it('leads to one room, says nothing of its secret to the relay, and is read only where it is one', () => {
    const m = newMeeting(), link = linkTo(m); expect(m.secret).toMatch(/^[a-z2-7]{26}$/); expect(link).toBe(`${PAGE}#meet=${m.secret}`); expect(readMeeting(link)).toEqual(m); expect(readMeeting(` ${link.replace(PAGE, 'https://example.org/copy.html')}\n`)).toEqual(m);
    expect(new Set(Array.from({ length: 200 }, () => newMeeting().secret)).size).toBe(200);
    const room = roomOf(m); expect(room).toMatch(new RegExp(`^wss://${RELAY.replaceAll('.', '\\.')}/[0-9a-f]{32}$`)); expect(room).not.toContain(m.secret); expect(roomOf(newMeeting())).not.toBe(room);
    const own = linkTo({ ...m, relay: 'relay.example.org:8443' }); expect(own.endsWith('@relay.example.org:8443')).toBe(true); expect(readMeeting(own)?.relay).toBe('relay.example.org:8443'); expect(roomOf(readMeeting(own)!)).toMatch(/^wss:\/\/relay\.example\.org:8443\//); expect(roomOf({ ...m, relay: '127.0.0.1:99' })).toMatch(/^ws:\/\/127\.0\.0\.1:99\//);
    for (const no of ['', PAGE, `${PAGE}#meet=short`, `${link}x`, `${link}@`, `${link}@a/b`, `${link}@u:p@x.org`, `${link}@x.org:99999`, `${link}@ex ample`, `${PAGE}?meet=${m.secret}`, 'wss://relay.example.org/worlds']) expect(readMeeting(no), no).toBeNull();
  });

  it('seals what is said, so that only whoever has the link can read or write it', () => {
    const m = newMeeting(), mine = new Seal(m), theirs = new Seal(readMeeting(linkTo(m))!), stranger = new Seal(newMeeting()), said = '{"plv":"hello","name":"Wren of the Landing ✦"}';
    const [x] = mine.close(said) as [Uint8Array]; expect(Buffer.from(x).includes('hello')).toBe(false); expect(Buffer.from(x).includes('Wren')).toBe(false); expect(theirs.open(x)).toBe(said); expect(stranger.open(x)).toBeNull(); expect(mine.close(said)[0]).not.toEqual(x);
    for (const i of [0, 24, x.length - 1]) { const bad = Uint8Array.from(x); bad[i] = (bad[i] as number) ^ 1; expect(theirs.open(bad)).toBeNull(); }
    for (const n of [0, 1, 24, 49, 50, 51, 300]) expect(theirs.open(new Uint8Array(n))).toBeNull();
  });

  it('says in words why somebody is not let in', () => { for (const code of Object.values(WHY)) expect(whyNot(code, '01:00')?.join(' ')).toMatch(/\.$/); expect(whyNot(1006, '01:00')).toBeNull();
    // Waiting helps against all of them but one, and of that one it is said when it is over.
    expect(whyGone(WHY.room, '01:00')).toBe('That room is full. Trying again.'); expect(whyGone(1006, '01:00')).toBe('The relay cannot be reached. Trying again.'); expect(whyGone(WHY.day, '01:00')).toMatch(/^No more can be sent today, .*\. It starts again at 01:00 your time\.$/);
  });

  it('is told from an address also where something is missing from it or was added to it', async () => {
    const link = linkTo(newMeeting()); for (const x of [`${link}.`, `${PAGE}#meet=short`, '#meet=']) await expect(dial(x), x).rejects.toThrow(/That link is not right/); for (const x of [PAGE, ' HTTPS://example.org', 'http://127.0.0.1:99/word']) await expect(dial(x), x).rejects.toThrow(/neither a link to meet somebody by nor/); for (const x of ['wss://relay.example.org/worlds', 'relay.example.org', 'ws://127.0.0.1:99/word']) expect(noRoad(x), x).toBeNull();
  });

  it('sends a long letter in pieces that fit, and puts it together in whatever order they come', () => {
    const m = newMeeting(), a = new Seal(m), b = new Seal(m), long = '…ä𝄞x'.repeat(40_000), other = 'y'.repeat(130_000), xs = a.close(long), ys = a.close(other); expect(xs.length).toBeGreaterThan(5); expect(ys).toHaveLength(3);
    for (const x of [...xs, ...ys]) expect(x.length).toBeLessThanOrEqual(BOUNDS.letter);
    const mixed = [...xs.slice(1).reverse(), ...ys.slice(1), xs[1] as Uint8Array]; expect(mixed.map((x) => b.open(x))).toEqual(mixed.map(() => null)); expect(b.open(ys[0] as Uint8Array)).toBe(other); expect(b.open(xs[0] as Uint8Array)).toBe(long);
    // The longest letter anybody here writes goes over; anything beyond what can be put together is not sent.
    expect(a.close('z'.repeat(2_000_000)).length).toBeGreaterThan(0); expect(a.close('z'.repeat(5_000_000))).toEqual([]);
    // Letters that are never finished are let go of, the oldest first.
    for (let i = 0; i < 200; i++) b.open(a.close(other)[0] as Uint8Array); expect((b as unknown as { held: number }).held).toBeLessThanOrEqual(8_000_000); const [p, q, r] = a.close(other) as [Uint8Array, Uint8Array, Uint8Array]; expect([b.open(p), b.open(q), b.open(r)]).toEqual([null, null, other]);
    // So are letters that are begun with next to nothing in them, which cost far more to hold than their bytes.
    const crumb = 'x'.repeat(64_001); for (let i = 0; i < 500; i++) b.open(a.close(crumb)[1] as Uint8Array); expect((b as unknown as { begun: Map<string, unknown> }).begun.size).toBeLessThanOrEqual(64);
  });
});

describe('over a room', () => {
  interface Answer { readonly kind?: string; readonly run?: string; readonly walking?: boolean; readonly asks?: readonly { readonly ask: string; readonly yours: boolean }[]; readonly writtenByStrangers: { readonly company?: readonly { readonly text: string }[] } }
  const cli = (args: readonly string[], home: string): Promise<{ readonly out: string; readonly code: number }> => new Promise((ok) => { execFile(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../tools/cli.ts', import.meta.url)), ...args], { env: { ...process.env, PLURIVERSE_HOME: home, NO_COLOR: '1' }, timeout: 60_000 }, (e, out) => { ok({ out, code: e ? 1 : 0 }); }); });

  it('two who have the same link walk together, and whoever has another hears nothing', async () => {
    const r = await rooms(), link = linkTo({ ...newMeeting(), relay: `127.0.0.1:${r.port}` }), spy = new WebSocket(roomOf(readMeeting(link)!)), got: Buffer[] = [], ends: Company[] = []; open.push({ close: () => { for (const c of ends) c.close(); spy.terminate(); } }); spy.on('message', (d: Buffer, binary) => { if (binary) got.push(d); });
    const at = async (name: string, to: string): Promise<(verb: string, args: object) => Promise<Answer>> => { const plv = new Pluriverse(newKeys(name), { driver: 'model' }), road = await dial(to), c = new Company(plv, road); expect(road.name).toBe(`the room of your link at 127.0.0.1:${r.port}`); ends.push(c); const h = createPluriverseHandlers(plv, undefined, c); return async (verb, args) => await h[`plv.${verb}`]?.(args as Record<string, unknown>) as Answer; };
    const [a, b, c] = await Promise.all([at('a one', link), at('a two', link), at('elsewhere', linkTo({ ...newMeeting(), relay: `127.0.0.1:${r.port}` }))]), run = (await a('begin_run', { universe: 'Ashenmere' })).run;
    const waits = a('walk_together', { run, seconds: 40 }); let ask: string | undefined; for (let i = 0; i < 100 && ask === undefined; i++) { ask = (await b('company', {})).asks?.[0]?.ask; await soon(100); }
    const [x, y] = await Promise.all([waits, b('walk_together', { ask, seconds: 40 })]); expect(x.walking).toBe(true); expect(y.walking).toBe(true);
    await b('speak', { text: 'over the hill' }); let heard = ''; for (let i = 0; i < 20 && !heard.includes('over the hill'); i++) heard += JSON.stringify((await a('act', { run, do: 'wait', seconds: 1 })).writtenByStrangers.company ?? []); expect(heard).toContain('over the hill');
    expect((await c('company', { seconds: 1 })).asks ?? []).toEqual([]); expect((ends[2] as Company).peer.stats().here).toEqual([]);
    // What the relay itself could see of all that.
    const seen = Buffer.concat(got); expect(seen.length).toBeGreaterThan(5000); for (const word of ['plv', 'hello', 'walk', 'hill', 'Ashenmere']) expect(seen.includes(word), word).toBe(false);
  }, 60_000);

  it('comes back by itself when the relay does, and says why when it is not let in', async () => {
    const r = await rooms({ room: 1 }), link = linkTo({ ...newMeeting(), relay: `127.0.0.1:${r.port}` }), road = await dial(link); expect(road.channel.up?.()).toBe(true);
    await expect(dial(link)).rejects.toThrow(/That room is full/); await r.close(); await until(() => road.channel.up?.() === false); expect(() => { void road.channel.send('nobody hears this'); }).not.toThrow();
    const again = await openRooms({ host: '127.0.0.1', port: r.port }); open.push(again); await until(() => road.channel.up?.() === true, 8000); road.channel.close?.();
    await expect(dial(linkTo({ ...newMeeting(), relay: '127.0.0.1:1' }))).rejects.toThrow(/The relay did not answer at 127\.0\.0\.1:1\./);
  }, 20_000);

  it('does not wait for ever for a relay that takes the call and says nothing, and finds out when a line has gone dead', async () => {
    const mute = new WebSocketServer({ host: '127.0.0.1', port: 0 }); open.push({ close: () => { for (const c of mute.clients) c.terminate(); mute.close(); } }); await new Promise((ok) => { mute.once('listening', ok); }); const { port } = mute.address() as { port: number }, link = linkTo({ ...newMeeting(), relay: `127.0.0.1:${port}` });
    await expect(dial(link, { answers: 150 })).rejects.toThrow(/The relay did not answer at/); await until(() => mute.clients.size === 0);
    let calls = 0; mute.on('connection', (c) => { calls++; c.send('in'); }); const road = await dial(link, { silent: 150 }); expect(road.channel.up?.()).toBe(true); await until(() => road.channel.up?.() === false); expect(road.channel.why?.()).toBe('The relay cannot be reached. Trying again.'); await until(() => calls === 2 && road.channel.up?.() === true); road.channel.close?.();
    // A relay that says now and then that it is there is not taken for a dead one.
    const r = await rooms({ beat: 100 }), alive = await dial(linkTo({ ...newMeeting(), relay: `127.0.0.1:${r.port}` }), { silent: 2000 }); for (let i = 0; i < 12; i++) { await soon(250); expect(alive.channel.up?.()).toBe(true); } alive.channel.close?.();
  }, 20_000);

  it('the command line makes a link, and stands in a world with it', async () => {
    const r = await rooms(), home = mkdtempSync(join(tmpdir(), 'plv-meet-')), script = join(home, 'lines.txt'); writeFileSync(script, 'company 1\nquit\n'); open.push({ close: () => { rmSync(home, { recursive: true, force: true }); } });
    const [plain, own, bad, whole, deep] = await Promise.all([cli(['meet'], home), cli(['meet', '--at', `127.0.0.1:${r.port}`], home), cli(['meet', '--at', 'not a host'], home), cli(['meet', '--at', 'HTTPS://relay.example.org/'], home), cli(['meet', '--at', 'wss://relay.example.org/worlds'], home)]);
    expect(readMeeting(whole.out.split('\n')[0] ?? '')?.relay).toBe('relay.example.org'); expect(deep.code).toBe(1); expect(deep.out.replace(/\s+/g, ' ')).toContain('a relay without rooms');
    expect(readMeeting(plain.out.split('\n')[0] ?? '')?.relay).toBe(RELAY); expect(plain.out.replace(/\s+/g, ' ')).toContain('cannot read it'); expect(bad.code).toBe(1);
    const link = own.out.split('\n')[0] ?? '', it1 = await cli(['play', 'Vouchsafe', '--with', link, '--script', script], home); expect(it1.code, it1.out).toBe(0); expect(it1.out).toMatch(/[Nn]obody/); expect(it1.out).not.toContain(readMeeting(link)!.secret);
  }, 90_000);

  it('the command line says that the relay is away, and not that nobody is there', async () => {
    const r = await rooms(), home = mkdtempSync(join(tmpdir(), 'plv-gone-')), script = join(home, 'lines.txt'), link = linkTo({ ...newMeeting(), relay: `127.0.0.1:${r.port}` }); writeFileSync(script, 'say hello\ncompany 3\ncompany\nquit\n'); open.push({ close: () => { rmSync(home, { recursive: true, force: true }); } });
    const other = await dial(link), here = new Promise<void>((ok) => { other.channel.onText(() => { ok(); }); }), went = cli(['play', 'Vouchsafe', '--with', link, '--script', script], home); await here; other.channel.close?.(); await r.close();
    const { out } = await went, said = out.replace(/\s+/g, ' '); expect(said).toContain('together asks them'); expect(said).not.toContain('walk_together'); expect(said).toContain('Until it is back nobody can be heard.');
  }, 90_000);
});
