import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { Parser } from 'n3';
import { normalizePublishInputs, validateAgainstShape } from '@interego/core';
import { findSubjectsOfType, parseTrig } from '@interego/core/rdf';
import type { ParsedSubject } from '@interego/core/rdf';
import { createPGSL, mintAtom } from '@interego/pgsl';
import { shouldBlockOnSensitivity, screenForSensitiveContent } from '@interego/privacy';
import { wrapAsTriG } from '@interego/solid';
import { PACKS } from '../packs/index.js';
import { Refusal, canonical, grammarCommit, makeCommit, makeHead, voice } from '../src/bytes.js';
import { Peer, hub, readBundle, writeBundle } from '../src/fed.js';
import type { Channel } from '../src/fed.js';
import { converge, fork, found, say } from '../src/multiverse.js';
import { loadPack } from '../src/pack.js';
import { PLV_IRI, PLV_NS, bundleIn, headIri, latticeIri, publishArgs, universeIri, universeTurtle } from '../src/pod.js';
import { Store } from '../src/store.js';
import { viewOf } from '../src/view.js';
import { LIMITS } from '../src/vocab.js';
import type { Bundle, Commit, Keys, Op, PlayRecord, UniverseId } from '../src/types.js';

/** Mulberry32. The same seed is the same history on every machine. */
const rng = (seed: number) => (): number => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = (s: string, p: string, o: string | number): Op => ({ op: 'say', s, p, o });
const ANN = voice('ann'), BEN = voice('ben'), CYN = voice('cyn'), ALL = [ANN, BEN, CYN];
const hashOf = (s: Store, u: UniverseId): string => viewOf(s, u).hash;
const inStep = (ps: readonly Peer[]): boolean => ps.every((p) => { const s = p.stats(); return s.here.length === ps.length - 1 && s.waiting === 0 && s.refused.length === 0 && s.here.every((x) => x.inStep); });
const text = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('two people with nothing in common but a channel', () => {
  it('three peers come to one hash for 200 seeds, though a third of what they say is lost, a quarter comes twice, and all of it out of order', async () => {
    // One universe the three of them keep, begun once: what each then said alone is different for every seed.
    const home = new Store(), u = found(home, ANN, { name: 'Ours', keepers: ALL.map((k) => k.pub), salt: 'ours' }).id;
    say(home, ANN, u, [S('hill', 'kind', 'place'), S('hill', 'name', 'the hill')]);
    const start = home.bundle([u]), rounds: number[] = [], endings = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed), h = hub({ drop: 0.3, repeat: 0.25, shuffle: true, seed }), stores = ALL.map(() => new Store()), shares: UniverseId[][] = ALL.map(() => [u]);
      stores.forEach((s, i) => {
        const me = ALL[i] as Keys, mine = shares[i] as UniverseId[];
        s.ingest(start);
        for (let n = Math.floor(r() * 3) + (i === seed % 3 ? 1 : 0); n > 0; n--) say(s, me, u, [S('hill', r() < 0.5 ? 'says' : 'mood', `${me.name} ${Math.floor(r() * 9)}`)]);
        // Some have a branch of their own to show as well, and some of those have flowed back.
        if (r() < 0.35) { const b = fork(s, me, u, { name: `${me.name}'s`, salt: String(seed) }).id; say(s, me, b, [S('hill', 'relief', me.name)]); mine.push(b); if (r() < 0.5) converge(s, me, u, b); }
      });
      const before = stores.map((s) => hashOf(s, u)), peers = stores.map((s, i) => new Peer(s, h.join(), { share: () => shares[i] ?? [], me: { pub: (ALL[i] as Keys).pub, name: (ALL[i] as Keys).name } }));
      let n = 0;
      while (!inStep(peers)) { if (++n > 80) throw new Error(`seed ${seed} never settled: ${JSON.stringify(peers.map((p) => p.stats()))}`); for (const p of peers) p.hello(); await h.flush(); }
      for (const x of new Set(shares.flat())) expect(new Set(stores.map((s) => hashOf(s, x))).size, `seed ${seed}`).toBe(1);
      const after = hashOf(stores[0] as Store, u);
      // The control: they did not agree to begin with.
      if (new Set(before).size > 1) endings.add(after);
      // And what they agreed on is the union, not whoever spoke last.
      const union = new Store(); for (const s of stores) union.ingest(s.bundle([u]));
      expect(hashOf(union, u)).toBe(after);
      rounds.push(n);
      for (const p of peers) p.close();
    }
    expect(endings.size).toBeGreaterThan(150);
    expect(Math.max(...rounds)).toBeLessThanOrEqual(40);
  }, 240_000);

  it('a peer with the same to say stays silent, and once in step nobody says anything twice', async () => {
    const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'One', salt: 's' }).id; b.ingest(a.bundle([u]));
    const h = hub(), A = new Peer(a, h.join(), { share: () => [u] }), B = new Peer(b, h.join(), { share: () => [u] });
    A.hello(); await h.flush();
    expect(h.sent()).toBe(1);
    expect(B.stats().here.map((x) => x.inStep)).toEqual([true]);
    say(a, ANN, u, [S('x', 'name', 'New')]); A.hello(); await h.flush();
    expect(hashOf(b, u)).toBe(hashOf(a, u));
    const n = h.sent(); A.hello(); B.hello(); await h.flush();
    expect(h.sent()).toBe(n + 2);
    expect(inStep([A, B])).toBe(true);
  });

  it('a long history comes in steps the page can breathe between, in letters of a fair size, and none of it twice', async () => {
    const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'Long', salt: 's' }).id;
    for (let i = 0; i < 260; i++) say(a, ANN, u, [S(`e${i}`, 'says', 'a line of some length, so that this does not all fit in one letter. '.repeat(6))]);
    let turn = 0, most = 0, given = 0;
    const ingest = b.ingest.bind(b); b.ingest = (x, o) => { const r = ingest(x, o); turn += r.added.commits; queueMicrotask(() => { most = Math.max(most, turn); turn = 0; }); return r; };
    const h = hub(), seen: string[] = []; h.join().onText((t) => { seen.push(t); });
    const A = new Peer(a, h.join(), { share: () => [u] }), B = new Peer(b, h.join(), { share: () => [] });
    A.hello(); await h.flush();
    expect(hashOf(b, u)).toBe(hashOf(a, u));
    expect(b.commits.size).toBe(261);
    expect(most).toBeGreaterThan(0); expect(most).toBeLessThanOrEqual(6);
    expect(Math.max(...seen.map((t) => t.length))).toBeLessThan(100_000);
    for (const t of seen) given += ((JSON.parse(t) as { commits?: unknown[] }).commits ?? []).length;
    expect(given).toBe(261);
    // It does not say that it has any of this: it never chose to share it.
    expect(seen.filter((t) => t.includes('"plv":"hello"')).filter((t) => t.includes(u)).every((t) => t.includes('"Long"'))).toBe(true);
    A.close(); B.close();
  }, 60_000);

  it('somebody who already holds a long history by another road is given only what is new in it', async () => {
    const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'Long', salt: 's' }).id;
    for (let i = 0; i < 620; i++) say(a, ANN, u, [S('x', 'mood', `m${i}`)]);
    b.ingest(a.bundle([u])); for (let i = 0; i < 3; i++) say(a, ANN, u, [S('y', 'mood', `n${i}`)]);
    const h = hub(), A = new Peer(a, h.join(), { share: () => [u] }), changes: number[] = [], B = new Peer(b, h.join(), { share: () => [], onChange: (r) => { changes.push(r.added.commits); } });
    A.hello(); await h.flush();
    expect(b.heads(u)).toEqual(a.heads(u)); expect(changes.reduce((n, x) => n + x, 0)).toBe(3); expect(B.stats().waiting).toBe(0);
    expect(h.sent()).toBeLessThan(16);
  }, 60_000);
  it('when more is waiting for what came before it than there is room for, the rest is let go and asked for again', async () => {
    const limits = LIMITS as { parked: number }, was = limits.parked;
    limits.parked = 4;
    try {
      const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'Deep', salt: 's' }).id; for (let i = 0; i < 30; i++) say(a, ANN, u, [S('x', 'mood', `m${i}`)]);
      const h = hub(), mal = stranger(h), B = new Peer(b, h.join(), { share: () => [] });
      await mal.tell({ plv: 'give', to: 'x', told: [], path: null, charters: [], heads: [], commits: a.bundle([u]).commits.slice(2) });
      expect(b.commits.size).toBe(0); expect(b.parked()).toHaveLength(4);
      const A = new Peer(a, h.join(), { share: () => [u] });
      for (let i = 0; i < 4; i++) { A.hello(); B.hello(); await h.flush(); }
      expect(hashOf(b, u)).toBe(hashOf(a, u));
    } finally { limits.parked = was; }
  });
  it('a commit nobody can give is waited for, and stops nothing else', async () => {
    const full = new Store(), a = new Store(), b = new Store(), u = found(full, ANN, { name: 'Torn', salt: 's' }).id;
    const kept = say(full, ANN, u, [S('x', 'name', 'Kept')]); a.ingest(full.bundle([u]));
    const gone = makeCommit({ parents: [kept.id], ops: [S('x', 'mood', 'lost')] }, ANN);
    a.ingest({ heads: [makeHead({ u, heads: [gone.id], seq: 9 }, ANN)] });
    const h = hub(), A = new Peer(a, h.join(), { share: () => [u] }), B = new Peer(b, h.join(), { share: () => [] });
    for (let i = 0; i < 4; i++) { A.hello(); B.hello(); await h.flush(); }
    expect(hashOf(b, u)).toBe(hashOf(a, u)); expect(viewOf(b, u).of('x', 'name')).toHaveLength(1);
    expect(B.stats().waiting).toBe(1);
    expect(h.sent()).toBeLessThan(24);
  });
});

/** Somebody who writes whatever they like. */
const stranger = (h: ReturnType<typeof hub>): { readonly channel: Channel; readonly got: string[]; readonly s: string; tell(m: object): Promise<void> } => {
  const channel = h.join(), got: string[] = [], s = 'ab'.repeat(8); channel.onText((t) => { got.push(t); });
  return { channel, got, s, async tell(m) { await channel.send(JSON.stringify({ plv: '', s, ...m })); await h.flush(); } };
};
const sessionOf = (t: string | undefined): string => (JSON.parse(t ?? '{}') as { s: string }).s;

describe('what is not shared never leaves', () => {
  it('not by listening, not by asking for it by name, not by asking for its commits by id, and not after somebody stops sharing', async () => {
    const a = new Store(), open = found(a, ANN, { name: 'Open', salt: 'o' }).id; say(a, ANN, open, [S('gate', 'name', 'the gate')]);
    const secret = found(a, ANN, { name: 'Ulvermoor', why: 'nobody knows', salt: 'p' }).id, hidden = say(a, ANN, secret, [S('cellar', 'says', 'what is under the floor')]);
    // The nearest a secret can stand to something shared: a branch of it.
    const branch = fork(a, ANN, open, { name: 'Sidelong', why: 'a private turn', salt: 'q' }).id, turned = say(a, ANN, branch, [S('gate', 'state', 'bricked up')], { note: 'for my eyes' });
    const shares = [open], h = hub(), eve = stranger(h), A = new Peer(a, h.join(), { share: () => shares, me: { pub: ANN.pub, name: 'Ann' } });
    A.hello(); await h.flush();
    const to = sessionOf(eve.got[0]), g = grammarCommit().id;
    const heads = [secret, branch].flatMap((u) => [...a.headsBy(u).values()].flat().map((x) => x.id)), private_ = [secret, branch, hidden.id, turned.id, ...heads];
    await eve.tell({ plv: 'hello', name: 'eve', us: [[secret, 'Ulvermoor', '00'.repeat(8)], [branch, 'Sidelong', '00'.repeat(8)]], ok: [] });
    await eve.tell({ plv: 'give', to, told: [{ u: secret, d: '00'.repeat(8), charters: [secret], heads, names: [hidden.id], lost: [] }], path: { at: 0, of: 1, ids: [hidden.id] }, charters: [], heads: [], commits: [] });
    await eve.tell({ plv: 'want', to, us: private_, ids: private_, under: private_, have: [], at: 0 });
    for (const id of private_) for (const m of [{ us: [id] }, { ids: [id] }, { under: [id] }, { under: [id, g], have: [g] }]) await eve.tell({ plv: 'want', to, us: [], ids: [], under: [], have: [], at: 0, ...m });
    const told = eve.got.length;
    // The control: the same questions about what is shared are answered.
    await eve.tell({ plv: 'want', to, us: [open], ids: [], under: a.heads(open), have: [], at: 0 });
    expect(eve.got.length).toBe(told + 1);
    expect(eve.got.join('\n')).toContain('the gate');
    // Everything it said, every byte of it. It may repeat an id that eve named herself when it asks her for it, and nothing it has.
    const mine = eve.got.filter((t) => !t.includes('"plv":"want"')).join('\n');
    for (const x of [...private_, 'Ulvermoor', 'nobody knows', 'cellar', 'under the floor', 'Sidelong', 'private turn', 'bricked', 'my eyes', hidden.sig, turned.sig]) expect(mine).not.toContain(x);
    for (const t of eve.got) for (const x of ['Ulvermoor', 'cellar', 'bricked', hidden.sig, turned.sig]) expect(t).not.toContain(x);
    shares.length = 0; eve.got.length = 0;
    await eve.tell({ plv: 'want', to, us: [open], ids: a.heads(open), under: a.heads(open), have: [], at: 0 });
    A.hello(); await h.flush();
    expect(eve.got.join('')).not.toContain(open); expect(eve.got.join('')).not.toContain('the gate');
    A.close();
  });
  it('and a peer that holds more than it was given does not say so', async () => {
    const b = new Store(), u = found(b, ANN, { name: 'Ours', keepers: [ANN.pub, BEN.pub], salt: 'x' }).id, a = new Store(); a.ingest(b.bundle([u]));
    const own = say(b, BEN, u, [S('x', 'says', 'not yet for anyone')]), h = hub(), ear = stranger(h);
    const A = new Peer(a, h.join(), { share: () => [u] }), B = new Peer(b, h.join(), { share: () => [] });
    for (let i = 0; i < 3; i++) { say(a, ANN, u, [S('y', 'mood', `m${i}`)]); A.hello(); B.hello(); await h.flush(); }
    // It had to ask for what was new, and to say from where; and it stood on something of its own.
    expect(ear.got.some((t) => t.includes('"plv":"want"') && /"have":\["/.test(t))).toBe(true); expect(viewOf(b, u).of('y', 'mood').length).toBeGreaterThan(0);
    expect(ear.got.join('')).not.toContain(own.id); expect(ear.got.join('')).not.toContain('not yet for anyone');
    expect(a.commits.has(own.id)).toBe(false);
  });
});

describe('what a peer sends is checked', () => {
  it('a forged commit is refused and named, and the real one is still taken from whoever has it', async () => {
    const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'True', salt: 't' }).id, real = say(a, ANN, u, [S('x', 'name', 'Real')]);
    const h = hub(), mal = stranger(h), changes: number[] = [], B = new Peer(b, h.join(), { share: () => [], onChange: (r) => { changes.push(r.refused.length); } });
    const forged = { ...real, ops: [S('x', 'name', 'False')] }, asOther = { ...makeCommit({ parents: real.parents, ops: [S('x', 'name', 'Mine')] }, CYN), author: ANN.pub }, head = [...a.headsBy(u).values()].flat()[0];
    await mal.tell({ plv: 'give', to: 'x', told: [], path: null, charters: [], heads: [{ ...head, seq: 40 }], commits: [grammarCommit(), forged, asOther] });
    expect(B.stats().refused.map((x) => x.id).sort()).toEqual([real.id, asOther.id, head?.id].sort());
    for (const x of B.stats().refused) { expect(x.why.length).toBeGreaterThan(10); expect(x.next.length).toBeGreaterThan(10); }
    expect(b.commits.size).toBe(1); expect(changes).toEqual([3]);
    // Having seen a forgery of a thing is no reason not to want the thing.
    const d = '12'.repeat(8); await mal.tell({ plv: 'hello', us: [[u, 'True', d]], ok: [] }); mal.got.length = 0;
    await mal.tell({ plv: 'give', to: 'x', told: [{ u, d, charters: [], heads: [head?.id], names: [real.id], lost: [] }], path: null, charters: [], heads: [], commits: [] });
    const asked = mal.got.map((t) => JSON.parse(t) as { plv: string; ids?: string[]; under?: string[] }).filter((m) => m.plv === 'want').pop();
    expect(asked?.ids).toEqual([head?.id]); expect(asked?.under).toEqual([real.id]);
    const A = new Peer(a, h.join(), { share: () => [u] });
    for (let i = 0; i < 3; i++) { A.hello(); B.hello(); await h.flush(); }
    expect(b.commits.get(real.id)?.ops).toEqual(real.ops);
    expect(hashOf(b, u)).toBe(hashOf(a, u));
  });
  it('a head a seal refuses is refused once and not asked for again', async () => {
    const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'Still', salt: 't', public: true }).id;
    b.ingest(a.bundle([u])); b.seal(u, b.heads(u)); say(a, ANN, u, [S('x', 'name', 'Moved')]);
    const h = hub(), A = new Peer(a, h.join(), { share: () => [u] }), B = new Peer(b, h.join(), { share: () => [u] });
    for (let i = 0; i < 3; i++) { A.hello(); B.hello(); await h.flush(); }
    const n = h.sent(); for (let i = 0; i < 4; i++) { A.hello(); B.hello(); await h.flush(); }
    expect(h.sent() - n).toBe(8);
    expect(B.stats().refused).toHaveLength(1); expect(b.heads(u)).not.toEqual(a.heads(u));
  });
  it('nonsense does no harm, and ends', async () => {
    const a = new Store(), b = new Store(), u = found(a, ANN, { name: 'Sound', salt: 't' }).id; for (let i = 0; i < 6; i++) say(a, ANN, u, [S('x', 'mood', `m${i}`)]);
    const h = hub(), mal = stranger(h), A = new Peer(a, h.join(), { share: () => [u] }), B = new Peer(b, h.join(), { share: () => [] }), r = rng(7);
    A.hello(); await h.flush();
    const real = [...mal.got], b2 = a.bundle([u]);
    const odd: unknown[] = [null, true, 5, -1, 1e300, 'x', '', [], {}, [[]], [1, 2, 3], u, [u], '__proto__', { ref: 1 }, 'f'.repeat(16), Array.from({ length: 40 }, (_, i) => i)], some = (): unknown => odd[Math.floor(r() * odd.length)];
    for (const t of ['', '{', '{"plv":"', '{"plv":"hello"}', '{"plv":"give","s":5}', 'null', `{"plv":"hello","s":"${mal.s}","us":${'['.repeat(50_000)}`, `{"plv":"give","s":"${mal.s}","commits":[${'{},'.repeat(3000)}5]}`, `{"plv":"hello"${' '.repeat(2_100_000)}}`]) { await mal.channel.send(t); await h.flush(); }
    for (let i = 0; i < 600; i++) {
      const t = real[Math.floor(r() * real.length)] ?? '';
      // Half of it real messages with a letter or a field changed, half of it fields filled from a hat.
      if (i % 2 === 0) { const at = Math.floor(r() * t.length); await mal.channel.send(r() < 0.5 ? t.slice(0, at) + String.fromCharCode(32 + Math.floor(r() * 90)) + t.slice(at + 1) : t.replace(/"s":"[0-9a-f]+"/, `"s":"${mal.s}"`).replace(/"(names|heads|told|path|ids|us|d|ok|at|of|to)":/, (x) => (r() < 0.5 ? x : `"_":`))); }
      else await mal.channel.send(JSON.stringify({ plv: ['hello', 'want', 'give'][i % 3], s: mal.s, to: r() < 0.5 ? sessionOf(real[0]) : some(), us: some(), ok: some(), told: [some(), { u, d: some(), names: some() }], path: r() < 0.5 ? { at: some(), of: some(), ids: some() } : some(), ids: some(), under: some(), have: some(), at: some(), charters: some(), heads: some(), commits: r() < 0.3 ? b2.commits.slice(3) : some(), by: some(), name: some() }));
      if (i % 20 === 0) await h.flush();
    }
    await h.flush();
    mal.channel.close?.();
    for (let i = 0; i < 12; i++) { A.hello(); B.hello(); await h.flush(); }
    expect(hashOf(b, u)).toBe(hashOf(a, u)); expect(a.commits.size).toBe(7);
    expect(B.stats().here.filter((x) => x.inStep).length).toBeGreaterThan(0);
  }, 60_000);
});

describe('a universe as text', () => {
  const s = new Store(), u = found(s, ANN, { name: 'Said "aloud"\nwith {braces} and [[links]]', why: 'It’s 雨, > quoted, and } unbalanced {', salt: 't' }).id; say(s, ANN, u, [S('x', 'says', 'He said: {"plv":1,"commits":[]} \\ and > left.\n> twice')]);
  const b = s.bundle([u]), t = writeBundle(b), why = (x: string): string => { try { readBundle(x); return 'taken'; } catch (e) { expect(e).toBeInstanceOf(Refusal); return (e as Refusal).reason; } };
  it('is found inside a chat message, quoted by a mail program, or broken over lines, and is the same universe', () => {
    for (const x of [t, `hey! {so} here's the thing I was on about: "world" {"plv": hm\n\n${t}\n\nlet me know :) }{`, '```json\n' + t + '```', t.split('\n').map((l) => `> ${l}`).join('\r\n'), t.split('\n').map((l) => `> > ${l}`).join('\n'), (t.match(/.{1,76}/gs) ?? []).join('\n')]) {
      const got = readBundle(x), into = new Store();
      expect(canonical(got)).toBe(canonical(b)); expect(into.ingest(got).refused).toEqual([]); expect(hashOf(into, u)).toBe(hashOf(s, u));
    }
    const other = new Store(), v = found(other, BEN, { name: 'Two', salt: 't' }).id, both = new Store(); both.ingest(readBundle(`first ${t} and then ${writeBundle(other.bundle([v]))}`));
    expect([...both.charters.keys()].sort()).toEqual([u, v].sort());
  });
  it('and anything else is a refusal that says what is wrong', () => {
    expect(why('')).toBe('no-bundle'); expect(why('hello {there}')).toBe('no-bundle'); expect(why('{"plv":2,"commits":[]}')).toBe('newer'); expect(why(t.slice(0, 500))).toBe('cut-off'); expect(why(t.slice(0, -4))).toBe('cut-off');
    expect(why('{"plv":1,"commits":' + '['.repeat(200_000))).toBe('cut-off'); expect(why('{"plv":'.repeat(200_000))).toBe('cut-off');
    const r = rng(3); for (let i = 0; i < 400; i++) { const at = Math.floor(r() * t.length), x = t.slice(0, at) + String.fromCharCode(Math.floor(r() * 300)) + t.slice(at + Math.floor(r() * 4)); if (why(x) === 'taken') new Store().ingest(readBundle(x)); }
    // What is taken from text is only text. A letter changed in what was signed is found when it is ingested.
    expect(new Store().ingest(readBundle(t.replace('He said', 'He lied'))).refused).toHaveLength(1);
  });
});

describe('over a wire', () => {
  it('two processes with nothing in common but a relay that repeats text come to the same hash', async () => {
    const relay = new WebSocketServer({ port: 0, host: '127.0.0.1' }); await new Promise((ok) => relay.once('listening', ok));
    relay.on('connection', (c) => { c.on('message', (m) => { for (const x of relay.clients) if (x !== c && x.readyState === x.OPEN) x.send(m.toString()); }); });
    const url = `ws://127.0.0.1:${(relay.address() as AddressInfo).port}`, src = new URL('../src/', import.meta.url).href;
    const code = `
      const { Peer } = await import('${src}fed.ts'), { Store } = await import('${src}store.ts'), { found, say } = await import('${src}multiverse.ts'), { viewOf } = await import('${src}view.ts'), { newKeys } = await import('${src}bytes.ts');
      const store = new Store(), keys = newKeys('Far'), u = found(store, keys, { name: 'Far' }).id;
      for (let i = 0; i < 40; i++) say(store, keys, u, [{ op: 'say', s: 'far', p: 'mood', o: 'far ' + i }]);
      const ws = new WebSocket('${url}'); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      const peer = new Peer(store, { send: (t) => ws.send(t), onText: (fn) => { ws.onmessage = (e) => fn(e.data); return () => { ws.onmessage = null; }; } }, { share: () => [u], me: { pub: keys.pub, name: 'Far' } });
      const say_ = () => { peer.hello(); const s = peer.stats(); if (s.here.length === 1 && s.here[0].inStep && s.waiting === 0) { console.log(JSON.stringify({ pid: process.pid, refused: s.refused.length, hashes: Object.fromEntries([...store.charters.keys()].map((x) => [x, viewOf(store, x).hash])) })); clearInterval(t); setTimeout(() => { peer.hello(); setTimeout(() => { peer.close(); ws.close(); }, 300); }, 100); } };
      const t = setInterval(say_, 150); say_();`;
    const store = new Store(), u = found(store, ANN, { name: 'Near', salt: 'n' }).id; for (let i = 0; i < 40; i++) say(store, ANN, u, [S('near', 'mood', `near ${i}`)]);
    const ws = new WebSocket(url); await new Promise((ok) => { ws.addEventListener('open', ok); });
    const peer = new Peer(store, { send: (t) => { ws.send(t); }, onText: (fn) => { const f = (e: MessageEvent): void => { fn(String(e.data)); }; ws.addEventListener('message', f); return () => { ws.removeEventListener('message', f); }; } }, { share: () => [u], me: { pub: ANN.pub, name: 'Ann' } });
    const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], { cwd: new URL('../../../', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = ''; child.stdout.on('data', (d) => { out += String(d); }); child.stderr.on('data', (d) => { err += String(d); });
    const beat = setInterval(() => { peer.hello(); }, 150), end = await new Promise<number | null>((ok) => { child.on('exit', ok); });
    clearInterval(beat); ws.close(); for (const c of relay.clients) c.terminate(); await new Promise((ok) => relay.close(ok));
    expect(err).toBe(''); expect(end).toBe(0);
    const far = JSON.parse(out) as { pid: number; refused: number; hashes: Record<string, string> };
    expect(far.pid).not.toBe(process.pid); expect(far.refused).toBe(0);
    expect(Object.keys(far.hashes)).toHaveLength(2); expect(store.charters.size).toBe(2);
    for (const [x, hash] of Object.entries(far.hashes)) expect(hashOf(store, x)).toBe(hash);
    expect(peer.stats().here.map((x) => [x.name, x.inStep])).toEqual([['Far', true]]);
  }, 60_000);
});

// ── in a pod ────────────────────────────────────────────────────────────────────────────

const values = (s: ParsedSubject | undefined, p: string): string[] => (s?.properties.get((p.includes(':') ? p : PLV_NS + p) as never) ?? []).map((o) => (o.kind === 'iri' ? o.iri : o.kind === 'literal' ? o.value : o.kind));
const ONTOLOGY = text('../ontology/plv.ttl');
const loaded = await Promise.all(PACKS.map(async (e) => { const s = new Store(); return { s, us: [...loadPack(s, await e.load()).universes.values()] }; }));
const run = (u: UniverseId, heads: readonly string[], place: string): PlayRecord => ({ engine: 'plv-sim/1', u, heads, place, year: -4, out: [], from: 'ab'.repeat(8), clock: 0, cast: [], ticks: 40, log: [], did: [], to: 'cd'.repeat(8) });
/** One small universe with something of every sort in it. */
const small = ((): { readonly s: Store; readonly u: UniverseId; readonly kept: Commit } => {
  const s = new Store(), root = found(s, ANN, { name: 'Before', salt: 'r' }).id; say(s, ANN, root, [S('ford', 'kind', 'place'), S('ford', 'name', 'the "Ford"')]);
  const u = fork(s, ANN, root, { name: 'After\n<urn:x> ; .', why: 'It’s a \\ "test" 雨 \u0007', salt: 'f' }).id;
  say(s, ANN, u, [{ op: 'say', s: 'ford', p: 'mood', o: 'calm', t: [-10, 40] }, { op: 'say', s: 'ford', p: 'mood', o: 'grim', in: 'roll' }, { op: 'say', s: 'ford', p: 'mood', o: 'sour', in: 'roll' }, { op: 'say', s: 'ford', p: 'mood', o: 'cold', t: [0, 20] }]);
  const kept = say(s, ANN, u, [S('ford', 'worn', 1)], { play: run(u, s.heads(u), 'ford'), note: 'walked it' });
  return { s, u, kept };
})();

describe('a universe in a pod', () => {
  it('goes into Turtle and comes back the same, for every world that ships, and through what a relay wraps it in', () => {
    for (const { s, us } of [...loaded, { s: small.s, us: [small.u] }]) for (const u of us) {
      const ttl = universeTurtle(s, u), b = s.bundle([u]);
      expect(universeTurtle(s, u)).toBe(ttl);
      expect(canonical(bundleIn(ttl))).toBe(canonical(b));
      expect(new Parser().parse(ttl).length).toBeGreaterThan(20);
      const wrapped = wrapAsTriG('@prefix iep: <urn:i> .\n<urn:d> a <urn:D> .', ttl, universeIri(u));
      expect(canonical(bundleIn(wrapped))).toBe(canonical(b));
      const into = new Store(); expect(into.ingest(bundleIn(wrapped) as Bundle).refused).toEqual([]); expect(hashOf(into, u)).toBe(hashOf(s, u));
    }
  }, 60_000);
  it('says to a stranger who reads Turtle and nothing else what it is, who keeps it, and what is disputed', () => {
    const { s, u, kept } = small, doc = parseTrig(universeTurtle(s, u)), one = (type: string): ParsedSubject | undefined => findSubjectsOfType(doc, (PLV_NS + type) as never)[0], me = one('Universe'), view = viewOf(s, u);
    expect(me?.subject).toBe(universeIri(u));
    expect(values(me, 'http://purl.org/dc/terms/title')).toEqual(['After\n<urn:x> ; .']); expect(values(me, 'http://purl.org/dc/terms/description')).toEqual(['It’s a \\ "test" 雨 \u0007']);
    expect(values(me, 'began')).toEqual([`${PLV_NS}Fork`]); expect(values(me, 'commits')).toEqual(['4']); expect(values(me, 'openParadoxes')).toEqual([String(view.open.length)]); expect(view.open.length).toBe(2);
    expect(values(one('Head'), 'headOf')).toEqual([universeIri(u)]); expect(values(one('Head'), 'includes')).toEqual([`urn:plv:commit:${kept.id}`]);
    expect(findSubjectsOfType(doc, `${PLV_NS}Paradox` as never).flatMap((p) => values(p, 'says')).sort()).toEqual(view.open.map((p) => p.says).sort());
    expect(findSubjectsOfType(doc, `${PLV_NS}Claim` as never).map((c) => values(c, 'value')[0]).sort()).toEqual(['"calm"', '"cold"', '"grim"', '"sour"']);
    expect(values(one('Playthrough'), 'ticks')).toEqual(['40']); expect(values(one('Playthrough'), 'keptIn')).toEqual([`urn:plv:commit:${kept.id}`]);
    expect(values(one('Place'), 'http://purl.org/dc/terms/title')).toEqual(['the "Ford"']);
  });
  it('the commit is the same atom that the lattice makes of its body', () => {
    const { id: _id, sig: _sig, ...body } = small.kept;
    expect(latticeIri(small.kept)).toBe(mintAtom(createPGSL({ wasAttributedTo: 'urn:x', generatedAtTime: '2026-01-01T00:00:00Z' } as never), canonical(body)));
  });
  it('asks a relay for a private graph at the keeper’s own address, and lets nothing else out beside it', () => {
    for (const { s, us } of [...loaded, { s: small.s, us: [small.u] }]) for (const u of us) {
      const a = publishArgs(s, u), c = s.charters.get(u), { graph_content, ...outside } = a, clear = JSON.stringify(outside);
      expect(Object.keys(a).sort()).toEqual(['graph_content', 'graph_iri', 'visibility']);
      expect(a['visibility']).toBe('private'); expect(a['graph_iri']).toBe(`urn:plv:head:${u}:${c?.by}`);
      for (const x of [c?.name, c?.why]) if (x) expect(clear).not.toContain(JSON.stringify(x).slice(1, -1));
      // What a relay copies from the graph into the part it leaves unsealed: the shape, and no parentage.
      const seen = normalizePublishInputs({ graphContent: String(graph_content) });
      expect(seen.wasDerivedFrom).toEqual([]); expect(seen.supersedes).toEqual([]); expect(seen.conformsTo).toEqual([`${PLV_NS}UniverseShape`]);
      expect(shouldBlockOnSensitivity(screenForSensitiveContent(String(graph_content)))).toBe(false);
    }
  });
  it('gives two keepers two addresses, and refuses what it cannot do', () => {
    const s = new Store(), u = found(s, ANN, { name: 'Two', keepers: [ANN.pub, BEN.pub], salt: 'x' }).id; say(s, BEN, u, [S('x', 'name', 'X')]);
    const [ann, ben, cyn] = ALL.map((k) => publishArgs(s, u, k.pub)['graph_iri']), of = (k: Keys): string => headIri(makeHead({ u, heads: [grammarCommit().id], seq: 0 }, k));
    expect([ann, ben, cyn]).toEqual([of(ANN), of(BEN), of(ANN)]);
    expect(() => publishArgs(s, 'f'.repeat(64))).toThrow(Refusal);
    const bare = new Store(); bare.ingest({ charters: [...s.charters.values()] }); expect(() => universeTurtle(bare, u)).toThrow('only its name');
    const big = new Store(), v = found(big, ANN, { name: 'Big', salt: 'x' }).id; for (let i = 0; i < 24; i++) say(big, ANN, v, Array.from({ length: 30 }, (_, j) => S(`e${i}x${j}`, 'says', 'word '.repeat(1200))));
    expect(() => publishArgs(big, v)).toThrow('larger than a relay takes');
    for (const x of ['', 'nonsense', '{"ciphertext":"x"}', '<urn:a> <urn:b> "c" .', `<urn:a> <${PLV_NS}bundle> "none" .`, '['.repeat(100_000)]) expect(bundleIn(x)).toBeNull();
  }, 60_000);
});

describe('the words it is said in', () => {
  const doc = parseTrig(ONTOLOGY), declared = new Set(doc.subjects.flatMap((s) => (typeof s.subject === 'string' && s.subject.startsWith(PLV_NS) ? [s.subject.slice(PLV_NS.length)] : []))), html = text('../../../docs/applications/pluriverse/plv.html');
  const used = new Set([...loaded, { s: small.s, us: [small.u] }].flatMap(({ s, us }) => us.flatMap((u) => new Parser().parse(universeTurtle(s, u)).flatMap((q) => [q.subject.value, q.predicate.value, q.object.value]).filter((x) => x.startsWith(PLV_NS)).map((x) => x.slice(PLV_NS.length)))));
  it('every one that is used is declared, every one that is declared is used, and each is explained', () => {
    const shapes = new Set([...declared].filter((x) => x.endsWith('Shape')));
    expect([...used].filter((x) => !declared.has(x))).toEqual([]);
    expect([...declared].filter((x) => !used.has(x) && !shapes.has(x) && x !== 'Beginning')).toEqual([]);
    expect(declared.size).toBeGreaterThan(60);
    for (const x of declared) {
      const s = doc.subjects.find((y) => y.subject === PLV_NS + x);
      expect(values(s, 'http://www.w3.org/2000/01/rdf-schema#label')).toHaveLength(1); expect((values(s, 'http://www.w3.org/2000/01/rdf-schema#comment')[0] ?? '').length, x).toBeGreaterThan(15);
      expect(html.split(`id="${x}"`), x).toHaveLength(2);
    }
  });
  it('are published as they are written, and the page leads to them', () => {
    expect(text('../../../docs/applications/pluriverse/plv.ttl')).toBe(ONTOLOGY);
    expect(html).toContain('<link rel="alternate" type="text/turtle" href="plv.ttl" />');
    expect(doc.subjects.some((s) => s.subject === PLV_IRI)).toBe(true);
  });
  it('the shape fits every world that ships, and not a document with something essential gone', () => {
    const fits = (ttl: string): readonly string[] => validateAgainstShape(ttl, ONTOLOGY).results.map((r) => `${r.path ?? ''} ${r.message ?? ''}`);
    for (const { s, us } of [...loaded, { s: small.s, us: [small.u] }]) for (const u of us) expect(fits(universeTurtle(s, u))).toEqual([]);
    const ttl = universeTurtle(small.s, small.u);
    for (const [from, to] of [[/ {2}plv:bundle ".*" \.\n/, '  plv:asks 0 .\n'], [/plv:began plv:Fork/, 'plv:began plv:Nowhere'], [/plv:paradoxKind "clash"/, 'plv:paradoxKind "mood"'], [/plv:key "[0-9a-f]+"/, 'plv:key "mine"'], [/dct:title "After[^;]*;/, ''], [/plv:quorum 1/, 'plv:quorum 0'], [/plv:ticks 40/, 'plv:ticks -4']] as const) {
      const broken = ttl.replace(from, to); expect(broken).not.toBe(ttl); expect(fits(broken).length, String(from)).toBeGreaterThan(0);
    }
  }, 60_000);
});
