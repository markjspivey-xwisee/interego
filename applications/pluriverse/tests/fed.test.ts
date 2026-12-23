import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer, type MessageEvent } from 'ws';
import { Parser } from 'n3';
import { normalizePublishInputs, validateAgainstShape } from '@interego/core';
import { schnorrSign } from '@interego/core/crypto';
import { findSubjectsOfType, parseTrig } from '@interego/core/rdf';
import type { ParsedSubject } from '@interego/core/rdf';
import { createPGSL, mintAtom } from '@interego/pgsl';
import { shouldBlockOnSensitivity, screenForSensitiveContent } from '@interego/privacy';
import { wrapAsTriG } from '@interego/solid';
import { Company, createPluriverseHandlers, dial, openRelay } from '../bridge/handlers.js';
import { PACKS } from '../packs/index.js';
import { Refusal, canonical, grammarCommit, makeCommit, makeHead, newKeys, sha256, voice } from '../src/bytes.js';
import { Pluriverse, type Landed } from '../src/engine.js';
import { Peer, hub, readBundle, writeBundle } from '../src/fed.js';
import type { Channel } from '../src/fed.js';
import { converge, fork, found, say } from '../src/multiverse.js';
import { loadPack } from '../src/pack.js';
import { PLV_IRI, PLV_NS, bundleIn, headIri, latticeIri, publishArgs, universeIri, universeTurtle } from '../src/pod.js';
import { project, record, stage } from '../src/replay.js';
import { Scans, apart, hashOf as nameOf, inMemory, scansIn } from '../src/scans.js';
import type { Cupboard } from '../src/scans.js';
import { createSim, standWith } from '../src/sim.js';
import { Store } from '../src/store.js';
import type { Offence, Together, Walk } from '../src/together.js';
import { viewOf } from '../src/view.js';
import { LIMITS } from '../src/vocab.js';
import { findPod, scanShelf, zipped } from '../web/host.js';
import type { Shelf } from '../web/host.js';
import { Keeping, openShelf, readKept, unite } from '../web/shelf.js';
import type { Kept } from '../web/shelf.js';
import type { Bundle, Commit, Fact, Id, Intent, Keys, Op, Pack, PackOp, PlayRecord, SimEvent, UniverseId, Val, View } from '../src/types.js';

// Everybody in these tests lives in one process, and signs and checks the same few things over and over: it is most of what they cost. Every signature is still made and
// every one is still checked, by the real functions, and once: signing checks what it has signed before it gives it out, so that answer is kept, and so is every other.
vi.mock('@interego/core/crypto', async (real) => {
  const c = await real<typeof import('@interego/core/crypto')>(), sigs = new Map<string, string>(), good = new Map<string, boolean>(), pubs = new Map<string, string>();
  const once = <T>(m: Map<string, T>, k: string, f: () => T): T => { let x = m.get(k); if (x === undefined) { x = f(); m.set(k, x); } return x; };
  return { ...c, schnorrVerify: (sig: string, msg: string, key: string) => once(good, `${sig} ${msg} ${key}`, () => c.schnorrVerify(sig, msg, key)),
    schnorrSign: (msg: string, key: string) => once(sigs, `${msg} ${key}`, () => { const sig = c.schnorrSign(msg, key); good.set(`${sig} ${msg} ${once(pubs, key, () => c.getNostrPubkey(key))}`, true); return sig; }) };
});

/** Mulberry32. The same seed is the same history on every machine. */
const rng = (seed: number) => (): number => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = (s: string, p: string, o: string | number): Op => ({ op: 'say', s, p, o });
const ANN = voice('ann'), BEN = voice('ben'), CYN = voice('cyn'), ALL = [ANN, BEN, CYN];
const hashOf = (s: Store, u: UniverseId): string => viewOf(s, u).hash;
const inStep = (ps: readonly Peer[]): boolean => ps.every((p) => { const s = p.stats(); return s.here.length === ps.length - 1 && s.waiting === 0 && s.refused.length === 0 && s.here.every((x) => x.inStep); });
const text = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('two people with nothing in common but a channel', () => {
  it('three peers come to one hash for 20 seeds, though a third of what they say is lost, a quarter comes twice, and all of it out of order', async () => {
    // One universe the three of them keep, begun once: what each then said alone is different for every seed.
    const home = new Store(), u = found(home, ANN, { name: 'Ours', keepers: ALL.map((k) => k.pub), salt: 'ours' }).id;
    say(home, ANN, u, [S('hill', 'kind', 'place'), S('hill', 'name', 'the hill')]);
    const start = home.bundle([u]), rounds: number[] = [], endings = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const r = rng(seed), h = hub({ drop: 0.3, repeat: 0.25, shuffle: true, seed }), stores = ALL.map(() => new Store()), shares: UniverseId[][] = ALL.map(() => [u]);
      stores.forEach((s, i) => {
        const me = ALL[i] as Keys, mine = shares[i] as UniverseId[];
        s.ingest(start);
        for (let n = Math.floor(r() * 3) + (i === seed % 3 ? 1 : 0); n > 0; n--) say(s, me, u, [S('hill', r() < 0.5 ? 'says' : 'mood', `${me.name} ${Math.floor(r() * 9)}`)]);
        // Some have a branch of their own to show as well, and some of those have flowed back.
        if (r() < 0.35) { const b = fork(s, me, u, { name: `${me.name}'s`, salt: String(seed) }).id; say(s, me, b, [S('hill', 'relief', me.name)]); mine.push(b); if (r() < 0.5) converge(s, me, u, b); }
      });
      const before = stores.map((s) => hashOf(s, u)), peers = stores.map((s, i) => new Peer(s, h.join(), { share: () => shares[i] ?? [], me: ALL[i] as Keys }));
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
    expect(endings.size).toBeGreaterThan(14);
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

describe('who is there', () => {
  it('is whoever signs a number we gave: a hello kept from before, or written in somebody’s name, shows nobody', async () => {
    const h = hub(), eve = stranger(h), a = new Store(), b = new Store(), u = found(a, ANN, { name: 'Ann’s', salt: 'x' }).id;
    const A = new Peer(a, h.join(), { share: () => [u], me: ANN }), B = new Peer(b, h.join(), { share: () => [], me: BEN }), who = (p: Peer): readonly string[] => p.stats().here.map((x) => `${x.name} ${x.by === '' ? '' : ALL.find((k) => k.pub === x.by)?.name}`).sort();
    A.hello(); await h.flush();
    // Each has shown the other who they are after one hello, and a name that is shown to be somebody's is told.
    expect([who(A), who(B)]).toEqual([['ben ben'], ['ann ann']]); expect(A.names()).toEqual([[BEN.pub, 'ben']]);
    const his = eve.got.map((t) => JSON.parse(t) as Record<string, unknown>).filter((m) => m['plv'] === 'hello' && m['by'] === BEN.pub), last = his[his.length - 1] as Record<string, unknown>, { sig: _, ...said } = last;
    B.close(); for (let i = 0; i < 10; i++) { A.hello(); await h.flush(); } expect(who(A)).toEqual([]);
    // Said again as it was, with another end of the channel, with no signature, with Eve's, and from an end of her own.
    await eve.tell(last); expect(who(A)).toEqual(['ben ']); expect(A.names()).toEqual([]);
    for (let i = 0; i < 10; i++) { A.hello(); await h.flush(); }
    for (const m of [{ ...last, s: '1'.repeat(16) }, { ...said, sig: schnorrSign(sha256(`plv hello\n${canonical(said)}`), CYN.priv) }, { ...last, name: 'Ben, truly' }, { ...last, by: ANN.pub }]) await eve.tell(m);
    expect(who(A)).toEqual([]);
    await eve.tell({ ...said, s: '2'.repeat(16) }); expect(who(A)).toEqual(['ben ']);
    // Whoever has shown who they are cannot be spoken for, by saying it from their end without a signature or with one that names an old number.
    const C = new Peer(new Store(), h.join(), { share: () => [], me: CYN }); C.hello(); await h.flush(); A.hello(); await h.flush(); expect(who(A)).toEqual(['ben ', 'cyn cyn']);
    const hers = eve.got.map((t) => JSON.parse(t) as Record<string, unknown>).filter((m) => m['plv'] === 'hello' && m['by'] === CYN.pub), { sig: _s, ...cyn } = hers[0] as Record<string, unknown>;
    await eve.tell({ ...cyn, name: 'nobody' }); await eve.tell(hers[0] as Record<string, unknown>); expect(who(A)).toEqual(['ben ', 'cyn cyn']);
    for (const p of [A, C]) p.close();
  });
});

describe('what somebody let go of', () => {
  it('is not asked for again, nor taken when it is sent, nor anything begun from it; the rest still comes', async () => {
    const h = hub(), eve = stranger(h), a = new Store(), b = new Store(), junk = found(a, ANN, { name: 'Junk', salt: 'j' }).id, heard = say(a, ANN, junk, [S('gate', 'name', 'the gate')]), shares = [junk];
    const A = new Peer(a, h.join(), { share: () => shares, me: ANN }), B = new Peer(b, h.join(), { share: () => [], me: BEN }), turns = async (n = 6): Promise<void> => { for (let i = 0; i < n; i++) { A.hello(); B.hello(); await h.flush(); } };
    await turns(); expect(b.commits.has(heard.id)).toBe(true); expect(b.forget([junk])).toEqual([]); expect(b.commits.has(heard.id)).toBe(false);
    const good = found(a, ANN, { name: 'Good', salt: 'g' }).id, more = fork(a, ANN, junk, { name: 'More junk', salt: 'k' }).id; say(a, ANN, good, [S('quay', 'name', 'the quay')]); shares.push(good, more); const n = eve.got.length;
    await turns(10); expect([...b.charters.keys()]).toEqual([good]); expect(viewOf(b, good).hash).toBe(viewOf(a, good).hash);
    expect(eve.got.slice(n).filter((t) => t.includes(`"id":"${heard.id}"`))).toEqual([]); expect(B.stats()).toMatchObject({ waiting: 0, here: [{ inStep: true }] });
    for (const p of [A, B]) p.close();
  });
});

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
    // Named for what it says, as a real one is, and signed by somebody else than it says.
    const { id: _id, sig, ...body } = asOther, posed = { ...body, id: sha256(canonical(body)), sig };
    await mal.tell({ plv: 'give', to: 'x', told: [], path: null, charters: [], heads: [{ ...head, seq: 40 }], commits: [grammarCommit(), forged, asOther, posed] });
    expect(B.stats().refused.map((x) => x.id).sort()).toEqual([real.id, asOther.id, posed.id, head?.id].sort());
    for (const x of B.stats().refused) { expect(x.why.length).toBeGreaterThan(10); expect(x.next.length).toBeGreaterThan(10); }
    expect(b.commits.size).toBe(1); expect(changes).toEqual([4]);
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
  it('can leave out what every page came with, and loses nothing by it; where that is not held it says so', () => {
    const one = packs[0] as Pack, from = new Pluriverse(ANN), root = from.load(one).open.u, v = from.fork(root, { name: 'Another' }); from.say(v, [S('mill', 'kind', 'thing')]);
    const all = from.copyText([v]), few = writeBundle(from.exportShort([v])), same = new Pluriverse(BEN), none = new Pluriverse(BEN); same.load(one); expect(few.length).toBeLessThan(all.length / 20);
    expect(readBundle(few).leans?.of).toEqual([from.card(root).name]); expect(same.takeIn(few).lacks).toBeUndefined(); expect(same.view(v).hash).toBe(from.view(v).hash); expect(same.export([v]).commits.map((c) => c.id).sort()).toEqual(from.export([v]).commits.map((c) => c.id).sort());
    expect(none.takeIn(few)).toMatchObject({ lacks: [from.card(root).name] }); expect(none.takeIn(all).lacks).toBeUndefined(); expect(none.view(v).hash).toBe(from.view(v).hash);
    expect(writeBundle(from.exportShort([root]))).toBe(from.copyText([root]));
  });
  it('and anything else is a refusal that says what is wrong', () => {
    expect(why('')).toBe('no-bundle'); expect(why('hello {there}')).toBe('no-bundle'); expect(why('{"plv":2,"commits":[]}')).toBe('newer'); expect(why(t.slice(0, 500))).toBe('cut-off'); expect(why(t.slice(0, -4))).toBe('cut-off');
    expect(why('{"plv":1,"commits":' + '['.repeat(200_000))).toBe('cut-off'); expect(why('{"plv":'.repeat(200_000))).toBe('cut-off');
    const r = rng(3); for (let i = 0; i < 400; i++) { const at = Math.floor(r() * t.length), x = t.slice(0, at) + String.fromCharCode(Math.floor(r() * 300)) + t.slice(at + Math.floor(r() * 4)); if (why(x) === 'taken') new Store().ingest(readBundle(x)); }
    // What is taken from text is only text. A letter changed in what was signed is found when it is ingested.
    expect(new Store().ingest(readBundle(t.replace('He said', 'He lied'))).refused).toHaveLength(1);
  });
  it('says who wrote it, once whoever began it has a name', () => {
    const me = newKeys('somebody'), a = new Pluriverse(me), u = a.begin({ name: 'Mine', inversion: 'Rain falls up.', place: 'The yard' }), read = (): string => { const b = new Pluriverse(newKeys('A friend')); expect(b.takeIn(a.copyText([u])).refused).toEqual([]); return b.who(me.pub).name; };
    expect(read()).not.toBe('Wren'); a.rename('Wren'); a.signed(u); expect(read()).toBe('Wren'); const n = a.store.commits.size; a.signed(u); expect(a.store.commits.size).toBe(n);
    // A second name takes the place of the first, and does not stand beside it.
    a.rename('Wren Tull'); a.signed(u); expect(read()).toBe('Wren Tull');
  });
});

describe('over a wire', () => {
  it('two processes with nothing in common but a relay that repeats text come to the same hash', async () => {
    const relay = new WebSocketServer({ port: 0, host: '127.0.0.1' }); await new Promise((ok) => relay.once('listening', ok));
    relay.on('connection', (c) => { c.on('message', (m) => { for (const x of relay.clients) if (x !== c && x.readyState === x.OPEN) x.send(m.toString()); }); });
    const url = `ws://127.0.0.1:${(relay.address() as AddressInfo).port}`, src = new URL('../src/', import.meta.url).href;
    const code = `
      const { Peer } = await import('${src}fed.ts'), { Store } = await import('${src}store.ts'), { found, say } = await import('${src}multiverse.ts'), { viewOf } = await import('${src}view.ts'), { newKeys } = await import('${src}bytes.ts');
      const { WebSocket } = await import('ws');
      const store = new Store(), keys = newKeys('Far'), u = found(store, keys, { name: 'Far' }).id;
      for (let i = 0; i < 40; i++) say(store, keys, u, [{ op: 'say', s: 'far', p: 'mood', o: 'far ' + i }]);
      const ws = new WebSocket('${url}'); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      const peer = new Peer(store, { send: (t) => ws.send(t), onText: (fn) => { ws.onmessage = (e) => fn(e.data); return () => { ws.onmessage = null; }; } }, { share: () => [u], me: { ...keys, name: 'Far' } });
      const say_ = () => { peer.hello(); const s = peer.stats(); if (s.here.length === 1 && s.here[0].inStep && s.waiting === 0) { console.log(JSON.stringify({ pid: process.pid, refused: s.refused.length, hashes: Object.fromEntries([...store.charters.keys()].map((x) => [x, viewOf(store, x).hash])) })); clearInterval(t); setTimeout(() => { peer.hello(); setTimeout(() => { peer.close(); ws.close(); }, 300); }, 100); } };
      const t = setInterval(say_, 150); say_();`;
    const store = new Store(), u = found(store, ANN, { name: 'Near', salt: 'n' }).id; for (let i = 0; i < 40; i++) say(store, ANN, u, [S('near', 'mood', `near ${i}`)]);
    const ws = new WebSocket(url); await new Promise((ok) => { ws.addEventListener('open', ok); });
    const peer = new Peer(store, { send: (t) => { ws.send(t); }, onText: (fn) => { const f = (e: MessageEvent): void => { fn(String(e.data)); }; ws.addEventListener('message', f); return () => { ws.removeEventListener('message', f); }; } }, { share: () => [u], me: ANN });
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
      expect(Object.keys(a).sort()).toEqual(['graph_content', 'graph_iri', 'modal_status', 'visibility']); expect(a['modal_status']).toBe('Hypothetical');
      expect(a['visibility']).toBe('private'); expect(a['graph_iri']).toBe(`urn:plv:head:${u}:${c?.by}`);
      for (const x of [c?.name, c?.why]) if (x) expect(clear).not.toContain(JSON.stringify(x).slice(1, -1));
      // What a relay copies from the graph into the part it leaves unsealed: the shape, and no parentage.
      const seen = normalizePublishInputs({ graphContent: String(graph_content) });
      expect(seen.wasDerivedFrom).toEqual([]); expect(seen.supersedes).toEqual([]); expect(seen.conformsTo).toEqual([`${PLV_NS}UniverseShape`]);
      expect(shouldBlockOnSensitivity(screenForSensitiveContent(String(graph_content)))).toBe(false);
    }
  });
  it('what a second device writes there holds what the first one wrote, also when both write at once', async () => {
    let made = 0; const kept = new Map<string, { readonly text: string; readonly over: readonly string[] }>(), heads = (): readonly string[] => [...kept.keys()].filter((k) => ![...kept.values()].some((x) => x.over.includes(k)));
    // As much of a relay as this needs: what is written last stands there alone, unless it says what it was to come after.
    const relay = { listTools: () => Promise.resolve({ servers: [{ server: 'pod', tools: ['publish_context', 'discover_context', 'get_descriptor', 'get_current_head'].map((name) => ({ name })) }] }), callTool: (_: string, tool: string, x: Record<string, unknown>) => {
      const at = heads(), all = at.map((k) => ({ descriptorUrl: k, cid: `cid ${k}` }));
      if (tool === 'get_current_head') return Promise.resolve({ payload: all.length > 1 ? { head: null, heads: all } : { head: all[0] ?? null } });
      if (tool === 'discover_context') return Promise.resolve({ payload: { entries: [...kept.keys()].reverse().map((descriptorUrl) => ({ describes: [phone.plv.publishArgs(phone.u)['graph_iri']], descriptorUrl })) } });
      if (tool === 'get_descriptor') return Promise.resolve({ payload: { graph: { content: kept.get(String(x['url']))?.text } } });
      if (x['if_match'] !== undefined && x['if_match'] !== all[0]?.cid) return Promise.resolve({ payload: { error: 'precondition_failed', code: 412 } });
      const url = `https://pod.example/${++made}.ttl`; kept.set(url, { text: String(x['graph_content']), over: x['auto_supersede_prior'] === false ? normalizePublishInputs({ graphContent: String(x['graph_content']) }).supersedes : at });
      return Promise.resolve({ payload: { descriptorUrl: url } });
    } } as unknown as Parameters<typeof findPod>[0];
    const pack = packs[0] as Pack, [phone, desk] = [0, 1].map(() => { const plv = new Pluriverse(ANN), u = plv.load(pack).open.u; return { plv, u: plv.say(u, [S('a:nobody', 'name', 'Nobody')]).u }; }) as [{ plv: Pluriverse; u: UniverseId }, { plv: Pluriverse; u: UniverseId }];
    expect(desk.u).toBe(phone.u);
    phone.plv.say(phone.u, [S('a:one', 'kind', 'person'), S('a:one', 'name', 'From the phone')]); desk.plv.say(desk.u, [S('a:two', 'kind', 'person'), S('a:two', 'name', 'From the desk')]);
    const pod = await findPod(relay), keep_ = ({ plv, u }: { readonly plv: Pluriverse; readonly u: UniverseId }): Promise<{ readonly ok: boolean; readonly says: string }> => pod?.publish(plv.publishArgs(u), (there) => { plv.takeIn(there); return plv.publishArgs(u); }) as Promise<{ readonly ok: boolean; readonly says: string }>;
    const there = (): readonly boolean[] => { expect(heads()).toHaveLength(1); const t = kept.get(heads()[0] as string)?.text ?? ''; return ['From the phone', 'From the desk', 'And again', 'At once'].map((x) => t.includes(x)); };
    expect(await keep_(phone)).toMatchObject({ ok: true }); expect(there()).toEqual([true, false, false, false]); expect((await keep_(desk)).says).toContain('names this universe'); expect(there()).toEqual([true, true, false, false]);
    phone.plv.say(phone.u, [S('a:one', 'says', 'And again')]); desk.plv.say(desk.u, [S('a:two', 'says', 'At once')]); await Promise.all([keep_(phone), keep_(desk)]); expect(there()).toEqual([true, true, true, true]);
    // The first two to write there at once find nothing to come after. Both stand, both are found, and whoever writes next holds both.
    kept.clear(); await Promise.all([keep_(phone), keep_(desk)]); expect(heads()).toHaveLength(2); expect((await pod?.find())?.kept).toHaveLength(2);
    // Two that each read those two and write at once put out of sight what they read, and not each other.
    phone.plv.say(phone.u, [S('a:one', 'says', 'Third time')]); desk.plv.say(desk.u, [S('a:two', 'says', 'Fourth time')]); await Promise.all([keep_(phone), keep_(desk)]);
    const both = heads().map((k) => kept.get(k)?.text ?? ''); expect(both).toHaveLength(2); for (const x of ['Third time', 'Fourth time']) expect(both.some((t) => t.includes(x))).toBe(true);
    await keep_(phone); expect(heads()).toHaveLength(1); for (const x of ['Third time', 'Fourth time']) expect(kept.get(heads()[0] as string)?.text).toContain(x); expect((await pod?.find())?.kept).toHaveLength(1);
  }, 60_000);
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

describe('files of scans, from one person to another', () => {
  /** Bytes nobody could guess from their length. The channel does not care whether they are a scan. */
  const file = (n: number, seed = 1): Uint8Array => { const r = rng(seed); return Uint8Array.from({ length: n }, () => Math.floor(r() * 256)); };
  const all = (): boolean => true;
  /** Beats until it is so, or says that it never was. */
  const until = async (h: { flush(): Promise<void> }, who: readonly Scans[], so: () => boolean, most = 60): Promise<number> => { let n = 0; for (await h.flush(); !so() && n < most; n++) { for (const x of who) x.beat(); await h.flush(); } return n; };
  /** Somebody who says they have whatever is asked for and sends what they like. */
  const liar = (c: Channel, o: { readonly bytes?: number; readonly part?: (n: number) => string | null; readonly mark?: string }): { readonly asked: () => number } => {
    const s = o.mark ?? 'ffffffffffffffff', bytes = o.bytes ?? 100_000; let n = 0;
    c.onText((t) => {
      const m = JSON.parse(t) as Record<string, unknown>; if (m['plv'] !== 'scan' || m['s'] === s) return;
      if (typeof m['ask'] === 'string') void c.send(JSON.stringify({ plv: 'scan', s, to: m['s'], have: m['ask'], bytes }));
      if (m['to'] !== s || typeof m['get'] !== 'string') return;
      for (const i of m['parts'] as number[]) { n++; const len = Math.min(45_000, bytes - i * 45_000), b = o.part ? o.part(len) : btoa('x'.repeat(len)); if (b !== null) void c.send(JSON.stringify({ plv: 'scan', s, to: m['s'], part: m['get'], i, b })); }
    });
    return { asked: () => n };
  };

  it('reaches somebody who has the claim and not the file, beside a peer on the same channel, though a third of the letters are lost', async () => {
    const bytes = file(1_000_000), h = hub({ drop: 0.3, repeat: 0.2, shuffle: true, seed: 5 }), ann = new Scans({ may: all }), ben = new Scans({ may: all }), hash = await ann.bring(bytes);
    const sa = new Store(), sb = new Store(), u = found(sa, ANN, { name: 'With a scan' }).id; say(sa, ANN, u, [S('kiln', 'kind', 'thing'), { op: 'say', s: 'kiln', p: 'scan', o: { hash, splats: 50_000, bytes: bytes.length } }]);
    const ca = h.join(), cb = h.join(), pa = new Peer(sa, ca, { share: () => [u], me: ANN }), pb = new Peer(sb, cb, { share: () => [], me: BEN });
    ann.join(ca); ben.join(cb);
    for (let i = 0; i < 60 && !(sb.charters.has(u) && scansIn(viewOf(sb, u)).length > 0); i++) { pa.hello(); pb.hello(); await h.flush(); }
    const claimed = scansIn(viewOf(sb, u)); expect(claimed).toMatchObject([{ hash, on: 'kiln', bytes: bytes.length, who: [ANN.pub] }]);
    expect(ben.where(hash)).toEqual({ at: 'away' }); expect(ben.says(claimed[0]!, ['Ann'])).toBe('Drawn from a scan that is not here yet (1.0 MB). Ask Ann, and be here at the same time.');
    ben.want(hash); const beats = await until(h, [ann, ben], () => ben.has(hash));
    console.log(`a scan of 1 MB over a channel that loses a third: ${beats} beats`);
    expect(ben.where(hash)).toEqual({ at: 'here' }); expect(await ben.bytes(hash)).toEqual(bytes);
    // Neither was put off by the other's letters.
    expect(pa.stats().refused).toEqual([]); expect(pb.stats().refused).toEqual([]);
  });
  it('asks nobody until it is wanted, and gives nothing that is not shared, however it is asked', async () => {
    const h = hub(), heard: string[] = [], ears = h.join(); ears.onText((t) => { heard.push(t); });
    let open = false; const ann = new Scans({ may: () => open }), ben = new Scans({ may: all }), hash = await ann.bring(file(200_000));
    ann.join(h.join()); ben.join(h.join()); ann.beat(); ben.beat(); await h.flush(); expect(heard).toEqual([]);
    ben.want(hash); expect(await until(h, [ann, ben], () => ben.has(hash), 5)).toBe(5);
    expect(heard.length).toBeGreaterThan(0); expect(heard.every((t) => 'ask' in (JSON.parse(t) as object))).toBe(true);
    // Somebody who learned while it was shared who has it, and asks for the parts after it no longer is.
    const say = async (m: object): Promise<readonly Record<string, unknown>[]> => { heard.length = 0; void ears.send(JSON.stringify({ plv: 'scan', s: 'eeeeeeeeeeeeeeee', ...m })); await h.flush(); return heard.map((t) => JSON.parse(t) as Record<string, unknown>); };
    ben.leave(hash); open = true; const has = (await say({ ask: hash })).find((m) => m['have'] === hash)?.['s']; expect(has).toMatch(/^[0-9a-f]{16}$/);
    open = false; expect(await say({ to: has, get: hash, parts: [0, 1] })).toEqual([]);
    // The control: shared, it goes.
    open = true; expect((await say({ to: has, get: hash, parts: [0, 1] })).map((m) => m['i'])).toEqual([0, 1]);
    ben.want(hash); expect(await until(h, [ann, ben], () => ben.has(hash), 5)).toBeLessThan(3);
  });
  it('throws away what is not the file that was named, says so, and takes it from the next who has it', async () => {
    const h = hub(), bytes = file(300_000), ann = new Scans({ may: all }), ben = new Scans({ may: all }), hash = await ann.bring(bytes);
    const bad = liar(h.join(), { bytes: 300_000 }); ben.join(h.join()); ben.want(hash); await h.flush();
    expect(bad.asked()).toBeGreaterThan(0); expect(ben.refused().length).toBeGreaterThan(0); expect(ben.has(hash)).toBe(false); expect(await ben.bytes(hash)).toBeNull();
    // Now somebody comes who does have it.
    const late = new Scans({ may: all }); ann.join(h.join()); late.join(h.join()); late.want(hash);
    await until(h, [ann, late], () => late.has(hash)); expect(await late.bytes(hash)).toEqual(bytes);
    ben.want(hash); await until(h, [ann, ben], () => ben.has(hash)); expect(await ben.bytes(hash)).toEqual(bytes);
  });
  it('gives up on a file after six that were something else, and begins afresh when asked to', async () => {
    const h = hub(), ben = new Scans({ may: all }), hash = 'ab'.repeat(32), bad = liar(h.join(), { bytes: 45_000 }); ben.join(h.join());
    ben.want(hash); await until(h, [ben], () => ben.where(hash).at === 'spoiled');
    expect(ben.where(hash)).toEqual({ at: 'spoiled', tries: 6 }); expect(bad.asked()).toBe(6);
    expect(ben.says({ hash, splats: 5, bytes: 45_000 })).toMatch(/^Drawn from a scan that is not here\. 6 times another file was sent for it, and was thrown away\./);
    ben.want(hash); await h.flush(); expect(bad.asked()).toBeGreaterThan(6);
  });
  it('is not held up by one who promises and sends nothing, or sends parts of the wrong length, or crumbs', async () => {
    for (const part of [(): null => null, (n: number): string => btoa('x'.repeat(n - 3)), (): string => '!!!!', (): string => 'A'.repeat(80_000)]) {
      const h = hub(), bytes = file(120_000), ann = new Scans({ may: all }), ben = new Scans({ may: all }), hash = await ann.bring(bytes);
      liar(h.join(), { bytes: 120_000, part, mark: '0000000000000000' }); ben.join(h.join()); ben.want(hash); await h.flush(); expect(ben.where(hash).at).toBe('coming');
      ann.join(h.join()); expect(await until(h, [ann, ben], () => ben.has(hash))).toBeLessThan(12); expect(await ben.bytes(hash)).toEqual(bytes);
    }
  });
  it('makes no room for a file said to be longer than a scan may be, or of no length, and shrugs off letters that are none', async () => {
    for (const bytes of [LIMITS.scanBytes + 1, 1e15, -5, 0, 0.5, Number.NaN]) { const h = hub(), ben = new Scans({ may: all }), hash = 'cd'.repeat(32), bad = liar(h.join(), { bytes }); ben.join(h.join()); ben.want(hash); await until(h, [ben], () => false, 3); expect(ben.where(hash).at).toBe('asked'); expect(bad.asked()).toBe(0); }
    const h = hub(), c = h.join(), ann = new Scans({ may: all }), hash = await ann.bring(file(100)); ann.join(h.join()); let said = 0; c.onText(() => { said++; });
    for (const t of ['{"plv":"scan"', '{"plv":"scan","s":7}', '{"plv":"scan","s":"ffffffffffffffff","ask":{}}', `{"plv":"scan","s":"ffffffffffffffff","get":"${hash}","parts":{"length":9}}`, `{"plv":"scan","s":"ffffffffffffffff","part":"${hash}","i":-1,"b":"AAAA"}`, `{"plv":"scan","s":"ffffffffffffffff","ask":"${hash}","x":"${'y'.repeat(100_000)}"}`]) void c.send(t);
    await h.flush(); expect(said).toBe(0); expect(ann.has(hash)).toBe(true);
  });
  it('sends a part once to a crowd that asks for it at once, and no more than it promised to one who asks for everything', async () => {
    const h = hub(), ann = new Scans({ may: all }), hash = await ann.bring(file(400_000)); ann.join(h.join());
    let parts = 0, pays = 0; const ears = h.join(); ears.onText((t) => { const m = JSON.parse(t) as { readonly part?: string; readonly have?: string; readonly s: string }; if (m.part) { parts++; pays += t.length; } });
    const crowd = Array.from({ length: 6 }, () => new Scans({ may: () => false })); for (const x of crowd) { x.join(h.join()); x.want(hash); }
    await until(h, crowd, () => crowd.every((x) => x.has(hash)));
    console.log(`six people asking for one file of nine parts at once: ${parts} parts sent, where one each would be 54`);
    expect(crowd.every((x) => x.has(hash))).toBe(true); expect(parts).toBeLessThan(30); expect(pays).toBeGreaterThan(400_000);
  });
  it('checks what the cupboard gives back, keeps your own when room is short, and says when there is none', async () => {
    const mine = file(4000, 7), theirs = [8, 9, 10].map((x) => file(3000, x)), hash = await nameOf(mine), over = new Map<string, unknown>();
    const deep = { get: async (k: string) => over.get(k), put: async (k: string, v: unknown) => { over.set(k, v); }, keys: async (from: string) => [...over.keys()].filter((k) => k.startsWith(from)), drop: async (ks: readonly string[]) => { for (const k of ks) over.delete(k); } };
    for (const keep of [inMemory(10_000), scanShelf(deep, 10_000)] as Cupboard[]) {
      await keep.put(hash, mine, true); for (const x of theirs) await keep.put(await nameOf(x), x, false);
      const held = await keep.list(); expect(held.map((x) => x.hash)).toContain(hash); expect(held.reduce((n, x) => n + x.bytes, 0)).toBe(10_000); expect(await keep.get(await nameOf(theirs[0]!))).toBeNull(); expect(await keep.get(hash)).toEqual(mine);
      // Somebody else brings what is yours already: it is yours still.
      await keep.put(hash, mine, false); await keep.put(await nameOf(file(5000, 11)), file(5000, 11), false); expect(await keep.get(hash)).toEqual(mine);
      await expect(keep.put('ee'.repeat(32), file(7000, 12), true)).rejects.toThrow(Refusal);
    }
    const again = new Scans({ keep: scanShelf(deep, 10_000), may: all }); await again.ready; expect(again.has(hash)).toBe(true); expect(await again.bytes(hash)).toEqual(mine);
    for (const k of [...over.keys()]) if (k.includes(hash)) over.set(k, file(4000, 99));
    const spoilt = new Scans({ keep: scanShelf(deep, 10_000), may: all }); await spoilt.ready; expect(await spoilt.bytes(hash)).toBeNull(); expect(spoilt.has(hash)).toBe(false);
    const small = new Scans({ may: all }); await expect(small.bring(new Uint8Array(LIMITS.scanBytes + 1))).rejects.toThrow(/3\.0 MB is the most/);
  });
  it('says that scans do not travel in the text, and how big they are, and puts a file in a .zip that others can open', () => {
    const one = { hash: 'a', splats: 9, bytes: 1_400_000 }; expect(apart([])).toBe(''); expect(apart([one, one])).toMatch(/^One thing in it is drawn from a scan, and a scan does not travel in the text\. It is 1\.4 MB\./); expect(apart([one, { ...one, hash: 'b' }])).toMatch(/^2 files of scans go with it.* 2\.8 MB together/);
    const z = zipped('the-hard.spz', new TextEncoder().encode('123456789')), v = new DataView(z.buffer), at = v.getUint32(z.length - 6, true);
    // The check value every description of this CRC gives for these nine digits.
    expect(v.getUint32(14, true)).toBe(0xcbf43926); expect(v.getUint32(at, true)).toBe(0x02014b50); expect(v.getUint32(at + 16, true)).toBe(0xcbf43926); expect(new TextDecoder().decode(z.subarray(30, 42))).toBe('the-hard.spz'); expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
  });
});

// ── walking together ────────────────────────────────────────────────────────────────────

/**
 * A road on which time is counted in ticks of fifty milliseconds. What goes over it comes late, twice or not at all, the same way for every seed. One that is narrow
 * takes a piece of at most 4 KB from each sender every 55 ms, as a room in the page does, and lets the rest wait its turn.
 */
class Way {
  now = 0; readonly cut = new Set<number>(); readonly sent: { readonly from: number; readonly at: number; readonly text: string }[] = []; longest = 0;
  private n = 0; private under: { readonly at: number; readonly n: number; readonly to: number; readonly text: string }[] = []; private readonly ears: Set<(t: string) => void>[] = []; private readonly busy: number[] = []; private readonly r: () => number;
  constructor(private readonly o: { readonly delay?: readonly [number, number]; readonly drop?: number; readonly repeat?: number; readonly seed?: number; readonly narrow?: boolean } = {}) { this.r = rng(o.seed ?? 1); }
  /** `twist` stands between somebody and the road, and may say something else than they do, or something else to each. */
  join(twist?: (text: string, to: number) => readonly string[]): Channel {
    const me = this.ears.push(new Set()) - 1, [least, most] = this.o.delay ?? [0, 0];
    this.busy.push(0);
    return {
      send: (said) => {
        this.sent.push({ from: me, at: this.now, text: said });
        let late = 0;
        if (this.o.narrow) { const ms = Math.max(this.now * 50, this.busy[me] ?? 0) + Math.ceil(said.length / 4096) * 55; this.busy[me] = ms; late = Math.ceil(ms / 50) - this.now; this.longest = Math.max(this.longest, ms - this.now * 50); }
        if (!this.cut.has(me)) this.ears.forEach((_, to) => { if (to !== me) for (const text of twist ? twist(said, to) : [said]) for (let k = this.r() < (this.o.repeat ?? 0) ? 2 : 1; k > 0; k--) if (this.r() >= (this.o.drop ?? 0)) this.under.push({ at: this.now + late + least + Math.floor(this.r() * (most - least + 1)), n: this.n++, to, text }); });
      },
      onText: (fn) => { this.ears[me]?.add(fn); return () => { this.ears[me]?.delete(fn); }; },
    };
  }
  step(): void { this.now++; const due = this.under.filter((x) => x.at <= this.now).sort((a, b) => a.at - b.at || a.n - b.n); this.under = this.under.filter((x) => x.at > this.now); for (const x of due) if (!this.cut.has(x.to)) for (const fn of [...this.ears[x.to] ?? []]) fn(x.text); }
}
/** Delays of 0 to 400 ms, one letter in six lost and one in six twice. */
const ROUGH = { delay: [0, 8], drop: 0.16, repeat: 0.16 } as const;
const packs = await Promise.all(PACKS.map((e) => e.load())), DOV = voice('dov');
type Given = readonly [turn: number, who: Id, what: Intent];
/** Somebody with a world on their device, on a road with others. What they set about is written down here as well, so that one machine can be given the same. */
class One {
  readonly plv: Pluriverse; readonly u: UniverseId; readonly t: Together; readonly gave: Given[] = []; readonly seen: SimEvent[] = []; readonly news: string[] = []; private next: Intent | null = null;
  constructor(readonly me: Keys, readonly pack: Pack, way: Way, twist?: (text: string, to: number) => readonly string[]) { this.plv = new Pluriverse(me); this.u = this.plv.load(pack).open.u; this.plv.share(this.u, true); this.t = this.plv.together(way.join(twist)); }
  get w(): Walk { return this.t.walk as Walk; }
  ask(want: number): void { this.t.ask(this.plv.play(this.u, { place: this.pack.open.place }), want); }
  come(): void { const a = this.t.asks().find((x) => !x.yours && !x.joined); if (a && !this.t.walk) this.t.join(a.id); }
  set(what: Intent): void { this.next = what; this.w.act(what); }
  get still(): boolean { return this.next === null && this.w.still; }
  beat(): void { const at = this.w.turns; this.t.beat(); this.seen.push(...this.w.tick()); if (this.next && this.w.turns > at) { this.gave.push([at, this.w.who, this.next]); this.next = null; } this.news.push(...this.t.news().map((n) => n.text)); }
  /** Goes about as people do: to somebody, off that way, or a deed that is offered. */
  wander(r: () => number): void {
    if (r() > 0.08) return;
    if (!this.still) { if (this.next === null && this.gave.at(-1)?.[2].do === 'walk') this.set({ do: 'stop' }); return; }
    const p = this.w.perceive(), deeds = p.offers.filter((o) => o.ready && !['look', 'talk', 'hold', 'cross', 'settle', 'converge'].includes(o.deed)), o = deeds[Math.floor(r() * deeds.length)], x = p.sees[Math.floor(r() * p.sees.length)];
    if (o && r() < 0.6) this.set({ do: 'deed', deed: o.deed, ...(o.on === undefined ? {} : { on: o.on }) }); else if (x && r() < 0.7) this.set({ do: 'go', to: x.id }); else this.set({ do: 'walk', x: Math.floor(r() * 201) - 100, z: Math.floor(r() * 201) - 100 });
  }
}
const setOut = (way: Way, all: readonly One[]): void => { all[0]?.ask(all.length - 1); for (let i = 0; !all.every((x) => x.t.walk !== null); i++) { if (i > 600) throw new Error('they never set out'); way.step(); for (const x of all) { x.t.beat(); x.come(); } } };
const walkFor = (way: Way, all: readonly One[], ticks: number, each: (x: One, i: number) => void = () => undefined): void => { for (let i = 0; i < ticks; i++) { way.step(); for (const x of all) { each(x, i); x.beat(); } } };
const comeToAnEnd = (way: Way, all: readonly One[]): void => { all[0]?.w.finishTogether(); for (let i = 0; !all.every((x) => x.w.over); i++) { if (i > 400) throw new Error('they never came to an end'); way.step(); for (const x of all) x.beat(); } };
/** Everybody stays on the channel until the last of them is done: a walk that is over says its last words again for whoever missed them. */
const keepAll = async (way: Way, all: readonly One[]): Promise<readonly Landed[]> => { const kept = new Map<One, Landed>(), wait = all.map((x) => x.w.keep().then((k) => { kept.set(x, k); })); for (let i = 0; kept.size < all.length; i++) { if (i > 800) throw new Error('somebody waits still'); way.step(); for (const x of all) x.beat(); await new Promise((ok) => { setImmediate(ok); }); } await Promise.all(wait); return all.map((x) => kept.get(x) as Landed); };
/** A yard with three lamps and two people in it, for what turns on the letters and not on the world. */
const YARD: Pack = ((): Pack => {
  const S = (s: Id, says: Record<string, Val>): PackOp[] => Object.entries(says).map(([p, o]) => ({ s, p, o })), deed = (id: Id, name: string, from: string, to: string): PackOp[] => S(id, { kind: 'deed', name, on: [['?it', 'form', 'lamp'], ['?it', 'state', from]], does: [{ set: ['?it', 'state', to] }], 'costless-because': 'It is a lamp, and the oil is somebody else’s.', reach: 3 });
  const ops: PackOp[] = [{ s: '@world', p: 'inversion', o: 'A lamp remembers who lit it.', axiom: true }, ...S('yard', { kind: 'place', name: 'The yard', span: 80, start: [0, 12] }), ...deed('light', 'Light it', 'out', 'lit'), ...deed('douse', 'Put it out', 'lit', 'out'),
    ...[0, 1, 2].flatMap((i) => S(`lamp-${i}`, { kind: 'site', name: `lamp ${i}`, within: { ref: 'yard' }, form: 'lamp', at: [2 * i - 2, 10], state: 'out' })), ...['mill', 'orrin'].flatMap((x, i) => S(x, { kind: 'person', name: x, within: { ref: 'yard' }, at: [6 - 12 * i, 6] }))];
  return { pack: 1, id: 'yard', title: 'Yard', inversion: 'A lamp remembers who lit it.', credit: 'Written for a test.', license: 'CC-BY-4.0', voices: ['Mill Orrin'], open: { universe: 'yard', place: 'yard' }, universes: [{ id: 'yard', name: 'Yard', why: 'To walk in.', how: 'root', keeper: 'Mill Orrin', commits: [{ by: 'Mill Orrin', note: 'All of it.', ops }] }] };
})();
/** The same run on one machine, which knows of everybody's steps from the start. */
const alone = (w: Walk, gave: readonly Given[], ticks: number): string => { const s = createSim(w.sim.place, w.sim.world, { cast: w.sim.cast, clock: w.sim.clock }); for (let t = 0; t < ticks; t++) s.step(gave.filter((g) => g[0] === t).map((g) => [g[1], g[2]] as const)); return s.hash(); };
/** Somebody to whom it is all shown afterwards, and who has the world and nothing else. */
const judge = (pack: Pack, ones: readonly One[], kept: readonly Landed[]): Pluriverse => { const j = new Pluriverse(voice('a judge')); j.load(pack); ones.forEach((x, i) => { j.import(x.plv.export([(kept[i] as Landed).u])); }); return j; };

describe('walking together', () => {
  for (const [i, pack] of packs.entries()) it(`${pack.id}: ${2 + (i % 2)} on a bad road come to the hash one machine comes to with the same steps, and what they keep unites to what one keeper would have said`, async () => {
    const way = new Way({ ...ROUGH, seed: 7 + i }), r = rng(40 + i), all = ALL.slice(0, 2 + (i % 2)).map((k) => new One(k, pack, way)); setOut(way, all);
    walkFor(way, all, 240, (x) => { x.wander(r); });
    // What they get up to is up to the world they are in, which its authors go on writing: they walk until they have done enough to tell something by.
    for (let i = 0; i < 80 && (all.flatMap((x) => x.gave).length < 9 || !all.some((x) => x.w.changed)); i++) walkFor(way, all, 20, (x) => { x.wander(r); });
    // The others are on their way somewhere as it ends, so that where they stand tells when they set out.
    walkFor(way, all, 40, (x, i) => { if (i === 0 && x !== all[0]) x.set({ do: 'walk', x: 60, z: 80 }); });
    const kept = await keepAll(way, all), gave = all.flatMap((x) => x.gave), first = all[0] as One, ticks = first.w.settled, plays = kept.flatMap((k) => k.commit?.play ?? []);
    expect(new Set(all.map((x) => x.w.settled)).size).toBe(1); expect(gave.length).toBeGreaterThan(8); expect(all.flatMap((x) => x.t.refused())).toEqual([]);
    const one = alone(first.w, gave, ticks);
    for (const x of all) expect(x.w.sim.hash()).toBe(one);
    // The controls: without one of them, or with every step of theirs taken when its letter came and not when it was given, it is another world.
    expect(alone(first.w, first.gave, ticks)).not.toBe(one);
    expect(alone(first.w, [...first.gave, ...gave.filter((g) => g[1] !== first.w.who).map(([t, who, what]): Given => [t + 1 + (t % 8), who, what])], ticks)).not.toBe(one);

    // Each verifies, and each says only what its author did. Nobody has signed for anybody.
    const j = judge(pack, all, kept), said = kept.flatMap((k) => k.commit ?? []);
    expect(said.length).toBeGreaterThan(0);
    for (const c of said) { expect(j.verify(c.id)).toMatchObject({ result: 'same' }); expect(c.play?.part).toBe(all.find((x) => x.me.pub === c.author)?.w.who); expect(c.play?.to).toBe(one); }
    for (const [k, c] of said.entries()) { const theirs = said.filter((_, n) => n !== k).flatMap((o) => (o.play?.part === undefined ? [] : [o.play.part])); 
      // To swear for somebody one has to say whom one means, and that is all that is said of another.
      const me = c.play?.part, of = c.ops.filter((o) => o.op === 'say' && theirs.includes(o.s)); expect(of.filter((o) => o.op === 'say' && !(o.p === 'vouched' && canonical(o.o) === canonical({ ref: me as Id })) && !((o.p === 'kind' || o.p === 'name') && of.some((q) => q.op === 'say' && q.s === o.s && q.p === 'vouched')))).toEqual([]); }
    // One keeper of the whole run, who has it from a machine of their own.
    const { part: _, ...whole } = plays[0] as PlayRecord, solo = new Pluriverse(ANN); solo.load(pack);
    const play = { ...whole, cast: whole.cast.map(({ by: _by, ...m }) => m) }, { sim, view } = stage(solo.store, play);
    for (let t = 0; t < play.ticks; t++) sim.step(play.log.filter((e) => e[0] === t).map((e) => [e[1], e[2]] as const));
    const single = solo.say(play.u, project(sim, view), { play: record(sim, play.u, play.heads), also: play.heads }), hers = viewOf(solo.store, single.u, solo.store.heads(single.u));
    // One thing she cannot say for them: an oath, or a walker's name, counts under its own key, and from anybody else it is hearsay. Apart from those it is one world, to the last claim.
    const told = (f: Fact): boolean => f.p === 'name' && f.m === 'Hypothetical' && all.some((x) => x.w.who === f.s), oath = (f: Fact): boolean => f.p === 'vouched' && all.some((x) => x.me.pub !== ANN.pub && canonical(f.o) === canonical({ ref: x.w.who })), rest = (v: View): unknown[] => v.facts.filter((f) => !oath(f) && !told(f)).map((f) => f.k), sworn = (v: View): unknown[] => v.facts.filter(oath).map((f) => canonical([f.s, f.o, f.in ?? null])).sort();
    const same = (v: View): void => { expect(rest(v)).toEqual(rest(hers)); expect(sworn(v)).toEqual(sworn(hers)); expect(hers.facts.filter(oath).every((f) => f.m === 'Hypothetical')).toBe(true); expect(v.facts.filter(oath).every((f) => f.m === 'Asserted')).toBe(true); if (![...v.facts, ...hers.facts].some((f) => oath(f) || told(f))) expect(v.hash).toBe(hers.hash); };
    // It reads the same, and still she cannot answer for the steps of others as if they had been hers.
    expect(solo.verify(single.commit?.id ?? '')).toMatchObject({ result: 'different', why: expect.stringMatching(/ is somebody else, and was not driven with their key\.$/) as string });
    const landed = kept.filter((k) => k.commit), into = landed[0] as Landed;
    const met = viewOf(j.store, into.u, j.store.frontier(landed.flatMap((k) => j.store.heads(k.u)))); same(met);
    // And by the way anybody would do it: the first of them brings the others' branches into hers.
    const host = all.find((x) => x.me.pub === into.commit?.author) as One; for (const [n, k] of kept.entries()) if (k !== into && k.commit) { host.plv.import((all[n] as One).plv.export([k.u])); host.plv.converge(into.u, k.u); }
    expect(host.plv.view(into.u).hash).toBe(met.hash);
    // The control: one of them by themselves has not said all of it, unless all that came of it is what the world did by itself, which each of them tells.
    if (new Set(said.map((c) => canonical(c.ops))).size > 1) expect(landed.some((k) => viewOf(j.store, k.u, [k.commit?.id ?? '']).hash !== met.hash)).toBe(true);
  }, 120_000);

  it('answers your own step at once, while the others have still to hear of it', () => {
    const way = new Way({ delay: [8, 8] }), all = [ANN, BEN].map((k) => new One(k, packs[2] as Pack, way)), [a, b] = all as [One, One]; setOut(way, all); walkFor(way, all, 60);
    const at = (x: One): string => { const m = x.w.sim.state.beings.find((y) => y.id === a.w.who); return `${m?.x} ${m?.z}`; }, was = at(a); expect(at(b)).toBe(was);
    a.set({ do: 'walk', x: 100, z: 0 }); walkFor(way, all, 1);
    // One tick after the key goes down she has moved. What everybody has spoken for is eight ticks behind, and that is when it would have come without foresight.
    expect(at(a)).not.toBe(was); expect(at(b)).toBe(was); expect(a.w.turns - a.w.settled).toBeGreaterThanOrEqual(8);
    let late = 0; while (at(b) === was) { if (++late > 60) throw new Error('it never came'); walkFor(way, all, 1); }
    expect(late).toBeGreaterThanOrEqual(8); expect(late).toBeLessThanOrEqual(8 + 5);
    a.set({ do: 'stop' }); walkFor(way, all, 40); expect(at(b)).toBe(at(a)); expect(a.seen.filter((e) => e.kind === 'arrived').length).toBeLessThanOrEqual(1);
  }, 60_000);

  it('each thing that happens is told once, however often it is run again, and in the words it has for whoever hears it', () => {
    const way = new Way({ ...ROUGH, seed: 5 }), r = rng(5), all = [ANN, BEN, CYN].map((k) => new One(k, packs[0] as Pack, way)); setOut(way, all);
    for (let i = 0; i < 80 && (i < 12 || !all.every((x) => x.w.spent.reruns > 12 && x.seen.filter((e) => e.kind === 'did').length > 8)); i++) walkFor(way, all, 20, (x) => { x.wander(r); });
    comeToAnEnd(way, all);
    for (const x of all) {
      expect(x.w.spent.reruns).toBeGreaterThan(8);
      const s = createSim(x.w.sim.place, x.w.sim.world, { cast: x.w.sim.cast, clock: x.w.sim.clock, ear: x.w.who }), gave = all.flatMap((y) => y.gave), told: SimEvent[] = []; for (let t = 0; t < x.w.settled; t++) told.push(...s.step(gave.filter((g) => g[0] === t).map((g) => [g[1], g[2]] as const)));
      const key = (e: SimEvent): string => canonical([e.kind, e.who, e.on ?? null, e.text ?? null]), did = (es: readonly SimEvent[]): string[] => es.filter((e) => e.kind === 'did').map(key).sort();
      // Deeds are told as they were settled: every one, and none twice. A deed that was foreseen and did not come about would show here.
      expect(did(x.seen)).toEqual(did(told)); expect(did(told).length).toBeGreaterThan(5);
      expect(x.seen.filter((e) => e.kind === 'did' && e.who !== x.w.who && all.some((y) => y.w.who === e.who) && /^You /.test(e.text ?? ''))).toEqual([]);
    }
  }, 120_000);

  it('whoever vanishes leaves the others going on, in step, and every run verifies; the control is the same walk with nobody cut off', async () => {
    for (const cut of [true, false]) {
      const way = new Way({ ...ROUGH, seed: 21 }), r = rng(9), all = [ANN, BEN, CYN].map((k) => new One(k, packs[2] as Pack, way)), [a, b, c] = all as [One, One, One]; setOut(way, all);
      walkFor(way, all, 150, (x) => { x.wander(r); }); if (cut) way.cut.add(2);
      let gone = 0; walkFor(way, all, 260, (x, i) => { if (gone === 0 && x === a && a.w.walkers.some((m) => !m.here)) gone = i; x.wander(r); });
      if (!cut) { expect(all.every((x) => x.w.walkers.every((m) => m.here))).toBe(true); continue; }
      expect(gone).toBeGreaterThan(100); expect(gone).toBeLessThan(150); // Six seconds are 120 ticks.
      expect(a.w.walkers.map((m) => [m.name, m.here]).sort()).toEqual([['ann', true], ['ben', true], ['cyn', false]]); expect(c.w.alone).toBe(true); expect(a.w.alone).toBe(false);
      expect(a.news.join(' ')).toContain('Cyn has not been heard for six seconds.'); expect(c.news.join(' ')).toContain('You have lost each other. You go on in a world of your own.');
      const kept = await keepAll(way, all); expect(a.w.sim.hash()).toBe(b.w.sim.hash()); expect(a.w.settled).toBeGreaterThan(380); expect(c.w.sim.hash()).not.toBe(a.w.sim.hash());
      const j = judge(packs[2] as Pack, all, kept), said = kept.flatMap((k) => k.commit ?? []); expect(said.length).toBeGreaterThan(1); for (const x of said) expect(j.verify(x.id)).toMatchObject({ result: 'same' });
      // Coming back is converging.
      const into = kept.find((k) => k.commit) as Landed; for (const k of kept) if (k !== into && k.commit) j.converge(into.u, k.u);
    }
  }, 120_000);

  it('two who lose each other each go on in their own, and one who leaves is let go at once', () => {
    const way = new Way({ delay: [1, 4], seed: 3 }), all = [ANN, BEN].map((k) => new One(k, packs[2] as Pack, way)), [a, b] = all as [One, One]; setOut(way, all); walkFor(way, all, 80);
    expect(() => a.w.finish()).toThrow(/has not come to its end/); expect(() => a.w.settleDown()).toThrow(/one pace/); expect(() => { a.w.act({ do: 'stop' }, b.w.who); }).toThrow(/Somebody else decides/);
    b.w.leave(); walkFor(way, all, 12); expect(a.w.alone).toBe(true); expect(a.news.join(' ')).toContain('Ben has gone their own way. You have lost each other. Each of you goes on in your own.');
    // Alone it is a run like any other: time goes as fast as one likes, it is kept when one likes, and whoever left is not in what comes after.
    a.set({ do: 'go', to: a.w.sim.place.sites[0]?.id ?? '' }); a.beat(); a.w.settleDown(2000); expect(a.w.still).toBe(true); expect(a.w.onward().cast.some((m) => m.who === b.w.who)).toBe(false); a.w.finish(); expect(a.w.over).toBe(true);
  }, 60_000);

  it('one can come as somebody who lives there, but not as whoever asked; when they are gone, that somebody lives by their own lights again', async () => {
    const pack = packs[0] as Pack; for (const own of [false, true]) {
      const way = new Way({ delay: [0, 3], seed: 9 }), all = [ANN, BEN].map((k) => new One(k, pack, way)), [a, b] = all as [One, One], s = a.plv.play(a.u, { place: pack.open.place }), who = own ? s.who : s.place.beings.find((x) => x.form === 'person')?.id ?? '';
      a.t.ask(s); for (let i = 0; i < 200 && !(a.t.walk && b.t.walk); i++) { way.step(); a.t.beat(); b.t.beat(); const x = b.t.asks()[0]; if (x && !x.joined && !b.t.walk) b.t.join(x.id, { as: who }); }
      expect(a.w.who).toBe(s.who); if (own) { expect(b.w.who).not.toBe(who); continue; }
      expect(b.w.who).toBe(who); expect(a.w.sim.cast.filter((m) => m.who === who)).toHaveLength(1);
      b.set({ do: 'walk', x: 0, z: 100 }); a.set({ do: 'deed', deed: 'vouch', on: 'mooring-post' }); walkFor(way, all, 160); const kept = await keepAll(way, all), j = judge(pack, all, kept);
      expect(a.w.sim.hash()).toBe(b.w.sim.hash()); expect(kept[0]?.commit).not.toBeNull(); for (const k of kept) if (k.commit) expect(j.verify(k.commit.id)).toMatchObject({ result: 'same' }); expect(a.w.onward().cast.find((m) => m.who === who)?.driver).toBe('rule');
      // And nobody can keep a part of it in the name of whoever else was there.
      const c = kept[0]?.commit as Commit, stolen = b.plv.say(a.u, c.ops, { play: c.play as PlayRecord, also: (c.play as PlayRecord).heads }); expect(b.plv.verify(stolen.commit?.id ?? '')).toMatchObject({ result: 'different' });
    }
  }, 60_000);

  it('a walk that was shared and is taken up again after the page was closed keeps your own part and nobody else’s, and somebody else’s branch is called by their name', async () => {
    const pack = packs[0] as Pack, way = new Way({ delay: [0, 3], seed: 9 }), all = [ANN, BEN].map((k) => new One(k, pack, way)), [a, b] = all as [One, One]; setOut(way, all);
    a.set({ do: 'deed', deed: 'vouch', on: 'mooring-post' }); b.set({ do: 'walk', x: 0, z: 100 }); walkFor(way, all, 160);
    const part = (cast: Walk['sim']['cast']): string | null => { const s = a.plv.play(a.u, { place: pack.open.place, as: a.w.who, cast }); s.act({ do: 'deed', deed: 'vouch', on: 'mooring-post' }); s.settleDown(2000); return s.finish().commit?.play?.part ?? null; };
    expect(part(a.w.sim.cast)).toBe(a.w.who);
    // The control: with nobody in it whom another key drove, it is a run like any other, and holds all of it.
    expect(part(a.w.sim.cast.filter((m) => m.by === undefined || m.by === ANN.pub))).toBeNull();
    b.w.leave(); walkFor(way, all, 12); const kept = await a.w.keep(); expect(a.plv.card(kept.u).name).toMatch(/^Your /);
    b.plv.import(a.plv.export([kept.u])); expect(b.plv.card(kept.u).name).toMatch(/^Ann’s /); expect(b.plv.loom().strands.find((s) => s.u === kept.u)?.name).toMatch(/^Ann’s /);
  }, 60_000);

  /** Which of three somebody is, in a walk. */
  const nth = (k: Keys): number => ALL.map((x) => x.pub).sort().indexOf(k.pub);
  // What is sent by somebody who means ill, and is signed with their own key. What they hand on for others is left as it is.
  const rewrite = (k: Keys, f: (b: Record<string, unknown>, to: number) => readonly Record<string, unknown>[] | null) => (text: string, to: number): readonly string[] => {
    const l = JSON.parse(text) as { readonly plv: string; readonly b: Record<string, unknown> }; if (l.plv !== 'walk' || l.b['k'] !== 'turn' || (to >= 0 && l.b['w'] !== nth(k))) return [text];
    return f(l.b, to)?.map((b) => { const s = JSON.stringify(b); return `{"plv":"walk","s":"${schnorrSign(sha256(`pluriverse walk\n${s}`), k.priv)}","b":${s}}`; }) ?? [text];
  };
  const late = (b: Record<string, unknown>): boolean => Number(b['t']) > 60;
  const cheats: readonly { readonly name: string; readonly what: Offence | null; readonly named: boolean; readonly lost: string | null; readonly f: Parameters<typeof rewrite>[1] }[] = [
    { name: 'nobody cheats, which is the control', what: null, named: false, lost: null, f: () => null },
    { name: 'takes back an old turn', what: 'two-words', named: true, lost: 'word', f: (b) => (late(b) ? [b, { ...b, n: Number(b['n']) + 0.5e6, f: Number(b['t']) - 30, i: [[Number(b['t']) - 20, { do: 'walk', x: 7, z: 7 }]] }] : null) },
    { name: 'gives steps to somebody else', what: 'forged', named: true, lost: 'forged', f: (b) => (late(b) ? [b, { ...b, w: (Number(b['w']) + 1) % 3, n: 1e6, t: Number(b['t']) + 4, i: [[Number(b['t']) + 3, { do: 'walk', x: 100, z: 0 }]] }] : null) },
    { name: 'floods', what: 'flood', named: true, lost: 'flood', f: (b) => (late(b) ? Array.from({ length: 80 }, (_, i) => ({ ...b, z: i })) : null) },
    { name: 'sets out for something at every turn, for the others to look for a way', what: 'flood', named: true, lost: 'flood', f: (b) => (late(b) ? [{ ...b, i: Array.from({ length: Number(b['t']) - Number(b['f']) }, (_, k) => Number(b['f']) + k).flatMap((k): (readonly [number, Intent])[] => (k > 70 ? [[k, { do: 'go', to: 'a:isel' }]] : (b['i'] as [number, Intent][] | undefined)?.filter((x) => x[0] === k) ?? [])) }] : null) },
    { name: 'says it is another world', what: 'wrong-hash', named: true, lost: 'apart', f: (b) => (Array.isArray(b['c']) ? [{ ...b, c: [b['c'][0], 'feedfacefeedface', ...(b['c'] as unknown[]).slice(2)] }] : null) },
    { name: 'tells each of the others something else', what: 'two-words', named: true, lost: 'word', f: (b, to) => (Array.isArray(b['i']) ? [{ ...b, i: (b['i'] as [number, Intent][]).map(([k, x]) => [k, to === 0 && x.do === 'walk' ? { do: 'walk', x: -x.x, z: x.z } : x]) }] : null) },
    { name: 'speaks for a time that has not come', what: 'early', named: true, lost: 'silent', f: (b) => (late(b) ? [{ ...b, t: Number(b['t']) + 5000 }] : null) },
    { name: 'says that they have lost one of the others', what: null, named: false, lost: 'left', f: (b) => (late(b) ? [{ ...b, o: `${nth(ANN)}:50` }] : null) },
    { name: 'sends what is too long to open', what: 'giant', named: false, lost: null, f: (b) => (late(b) ? [b, { ...b, z: 'x'.repeat(40_000) }] : null) },
    { name: 'sends what is no letter', what: 'malformed', named: true, lost: null, f: (b) => (late(b) ? [b, { ...b, i: [[0, { do: 'fly' }]] }, { ...b, a: 'all' , n: Number(b['n']) + 1 }] : null) },
  ];
  for (const c of cheats) it(`one who ${c.name}${c.what === null ? c.lost === null ? '' : ' goes alone' : ' is refused, counted'}${c.named ? ' and named' : ''}, and the others go on`, async () => {
    const way = new Way({ delay: [0, 3], seed: 11 }), r = rng(3), pack = YARD, all = [new One(ANN, pack, way), new One(BEN, pack, way), new One(CYN, pack, way, rewrite(CYN, c.f))], honest = all.slice(0, 2), [a, b] = honest as [One, One]; setOut(way, all);
    // Only a silence takes long to be noticed.
    let i = 0; walkFor(way, all, c.lost === 'silent' ? 230 : 150, (x) => { if (x === all[2]) { if (++i % 25 === 0) x.set({ do: 'walk', x: i % 2 === 0 ? 100 : -60, z: 40 }); } else x.wander(r); });
    const cyn = (x: One): Walk['walkers'][number] => x.w.walkers.find((m) => m.name === 'cyn') as Walk['walkers'][number];
    // Whoever says one thing to one and another to the other has them in two worlds before it can be known. Those two part, and neither is blamed for it.
    const split = c.name.startsWith('tells each');
    for (const x of honest) {
      expect(cyn(x), JSON.stringify([x.news, x.t.refused()])).toMatchObject(c.lost === null ? { here: true } : { here: false });
      expect(x.w.walkers.filter((m) => m.name !== 'cyn').every((m) => m.here)).toBe(!split); if (split) expect(x.news.join(' ')).toMatch(/Cyn told (?:ann|ben) something else than you/);
    }
    const no = honest.flatMap((x) => x.t.refused());
    if (c.what === null) expect(no).toEqual([]); else { expect(no.filter((x) => x.what === c.what && (!c.named || x.by === CYN.pub)).reduce((n, x) => n + x.times, 0), JSON.stringify(no)).toBeGreaterThan(0); expect(no.filter((x) => x.by === ANN.pub || x.by === BEN.pub)).toEqual([]); }
    if (c.lost !== null) expect(honest.some((x) => cyn(x).why === c.lost), JSON.stringify(honest.map(cyn))).toBe(true);
    const kept = await keepAll(way, honest), j = judge(pack, honest, kept); expect(a.w.sim.hash() === b.w.sim.hash()).toBe(!split); expect(kept.some((k) => k.commit !== null)).toBe(true); for (const k of kept) if (k.commit) expect(j.verify(k.commit.id)).toMatchObject({ result: 'same' });
  }, 60_000);

  it('somebody who is not of the company gets nowhere: not with a key of their own, not by saying it all again, and not into another walk', () => {
    const way = new Way({ delay: [0, 2], seed: 2 }), pack = packs[2] as Pack, all = [ANN, BEN].map((k) => new One(k, pack, way)), [a] = all as [One, One], out = way.join(); setOut(way, all); walkFor(way, all, 60);
    const own = way.sent.filter((x) => x.text.includes('"k":"turn"')).map((x) => x.text), n = a.w.turns;
    for (const t of own.slice(0, 40)) out.send(t);
    for (const t of own.slice(-6)) { for (const f of rewrite(CYN, (b) => [{ ...b, t: Number(b['t']) + 3 }, { ...b, r: '0123456789abcdef' }])(t, -1)) out.send(f); }
    for (const t of ['{"plv":"walk"', '{"plv":"walk","s":"', `{"plv":"walk","s":"${'0'.repeat(128)}","b":${'['.repeat(20_000)}}`, `{"plv":"walk","s":"${'0'.repeat(128)}","b":{"k":"go","by":"${'a'.repeat(64)}","id":"${'b'.repeat(16)}"}}`]) out.send(t);
    walkFor(way, all, 60); for (const x of all) expect(x.w.walkers.every((m) => m.here)).toBe(true); comeToAnEnd(way, all);
    expect(new Set(all.map((x) => x.w.sim.hash())).size).toBe(1); expect(a.w.settled).toBeGreaterThan(n + 50);
    const no = a.t.refused(); expect(no.map((x) => x.what)).toEqual(expect.arrayContaining(['forged', 'another-run', 'malformed'])); expect(no.every((x) => x.by === null)).toBe(true);
  }, 60_000);

  it('what a stranger asks or answers can be any nonsense, and nothing comes of it but a count', () => {
    const way = new Way({ seed: 4 }), pack = packs[2] as Pack, a = new One(ANN, pack, way), r = rng(8), ill = way.join(), seal = (b: object): string => { const s = JSON.stringify(b); return `{"plv":"walk","s":"${schnorrSign(sha256(`pluriverse walk\n${s}`), CYN.priv)}","b":${s}}`; };
    // Begun as a real asking and a real setting out are, with one thing in them changed.
    a.ask(1); const asked = JSON.parse(way.sent[0]?.text ?? '') as { b: Record<string, unknown> }, t = asked.b['t'] as Record<string, unknown>;
    const odd: readonly unknown[] = [null, -1, 1e300, 'x', '', [], {}, [[]], { do: 'fly' }, 'a'.repeat(5000), true, { __proto__: 1 }];
    for (let i = 0; i < 300; i++) {
      const k = ['ask', 'come', 'go'][i % 3] as string, body: Record<string, unknown> = { ...asked.b, k, by: CYN.pub, m: '0123456789abcdef', driver: 'person', id: k === 'come' ? asked.b['id'] : 'c'.repeat(16), t: { ...t, clock: 0, cast: [{ who: 'x', driver: 'person', by: CYN.pub, at: [0, 0, 0] }, { who: 'y', driver: 'person', by: ANN.pub, at: [0, 0, 0] }] }, marks: [[CYN.pub, 'c'.repeat(16), 'x'], [ANN.pub, '0123456789abcdef', 'y']] };
      const at = r() < 0.5 ? body : body['t'] as Record<string, unknown>, keys = Object.keys(at), key = keys[Math.floor(r() * keys.length)] ?? 'k'; if (!['k', 'by'].includes(key)) at[key] = odd[Math.floor(r() * odd.length)];
      ill.send(seal(body)); way.step(); a.t.beat();
      const s = a.t.asks().find((x) => !x.yours); if (s && !a.t.walk && i % 7 === 0) { try { a.t.join(s.id); } catch (e) { if (!(e instanceof Refusal)) throw e; } a.ask(1); }
      if (a.t.walk) { a.t.walk.leave(); a.t.walk = null; a.ask(1); }
    }
    expect(a.t.refused().filter((x) => x.what === 'malformed' && x.by === CYN.pub).reduce((n, x) => n + x.times, 0)).toBeGreaterThan(30);
  }, 60_000);

  it('fits a road that takes a piece of 4 KB every 55 ms; a letter for every tick would not', () => {
    for (const pack of [packs[0], packs[1]] as readonly Pack[]) {
      const way = new Way({ delay: [1, 4], narrow: true, seed: 6 }), r = rng(6), all = [ANN, BEN, CYN, DOV].map((k) => new One(k, pack, way)); setOut(way, all); const from = way.sent.length, at = way.now, runs = all.map((x) => ({ ...x.w.spent }));
      walkFor(way, all, 160, (x) => { x.wander(r); if (x.gave.length % 5 === 4) { try { x.w.say('Look, over there by the water.'); } catch (e) { if (!(e instanceof Refusal)) throw e; } } });
      const sent = way.sent.slice(from), s = (way.now - at) / 20, pieces = sent.reduce((n, x) => n + Math.ceil(x.text.length / 4096), 0) / s / all.length; expect(runs.length).toBe(4);
      expect(Math.max(...sent.map((x) => x.text.length))).toBeLessThan(4096); expect(pieces).toBeLessThan(10); expect(pieces).toBeGreaterThan(4); expect(1000 / 55).toBeLessThan(20);
      expect(way.longest).toBeLessThan(250); comeToAnEnd(way, all); expect(new Set(all.map((x) => x.w.sim.hash())).size).toBe(1);
      // Turns that were run again, for each turn there was. The cost of it is that many steps more.
      for (const x of all) { const { turns, again } = x.w.spent; expect(again / turns).toBeLessThan(4); }
    }
  }, 120_000);

  it('a run that stands where another one does goes on as that one does, and one begun otherwise is refused', () => {
    const plv = new Pluriverse(ANN), l = plv.load(packs[0] as Pack), a = plv.play(l.open.u, { place: l.open.place }), r = rng(12), b = createSim(a.sim.place, a.sim.world, { cast: a.sim.cast, clock: a.sim.clock }), c = createSim(a.sim.place, a.sim.world, { cast: a.sim.cast, clock: a.sim.clock });
    const steps = Array.from({ length: 400 }, (): (readonly [Id, Intent])[] => (r() < 0.1 ? [[a.who, { do: 'walk', x: Math.floor(r() * 201) - 100, z: Math.floor(r() * 201) - 100 }]] : []));
    for (let t = 0; t < 400; t++) { b.step(steps[t] ?? []); if (t % 37 === 0) { const ahead = c.hash(); for (let k = 0; k < 9; k++) c.step([[a.who, { do: 'walk', x: 100, z: 100 }]]); expect(c.hash()).not.toBe(ahead); standWith(c, b); } else c.step(steps[t] ?? []); if (t % 37 === 0) expect(c.hash()).toBe(b.hash()); }
    expect(c.hash()).toBe(b.hash()); expect(c.log).toEqual(b.log); expect(c.perceive(a.who)).toEqual(b.perceive(a.who));
    expect(() => { standWith(createSim(a.sim.place, a.sim.world, { cast: a.sim.cast, clock: a.sim.clock + 1 }), b); }).toThrow(Refusal);
  }, 60_000);

  it('a world one of them lacks comes over first, and is walked in then; without a peer on the road nobody sets out', async () => {
    const real = hub({ seed: 1 }), pack = packs[2] as Pack, ann = new Pluriverse(ANN), ben = new Pluriverse(BEN), u = ann.load(pack).open.u, a = real.join(), b = real.join(); expect(ben.store.charters.has(u)).toBe(false); ann.share(u, true);
    const ta = ann.together(a), tb = ben.together(b); ta.ask(ann.play(u, { place: pack.open.place }));
    const beat = async (n: number): Promise<void> => { for (let i = 0; i < n && !(ta.walk && tb.walk); i++) { ta.beat(); tb.beat(); await real.flush(); await new Promise((ok) => { setImmediate(ok); }); } };
    await beat(3); const ask = tb.asks()[0]; expect(ask).toMatchObject({ name: 'ann', u, yours: false }); expect(ask?.need).toMatch(/\S/); tb.join(ask?.id ?? '');
    await beat(80); expect(tb.walk).toBeNull();
    const pa = ann.company(a), pb = ben.company(b); for (let i = 0; i < 60 && !tb.walk; i++) { pa.hello(); pb.hello(); await real.flush(); await beat(10); }
    expect(tb.walk?.place.hash).toBe(ta.walk?.place.hash); expect(ben.store.charters.has(u)).toBe(true); expect(tb.walk?.run).toBe(ta.walk?.run);
    for (const x of [ta, tb, pa, pb]) x.close();
  }, 60_000);
  it('asking somebody along gives the world out to that channel alone, and only while the asking stands', async () => {
    const near = hub({ seed: 2 }), far = hub({ seed: 3 }), pack = packs[2] as Pack, me = newKeys('ann'), you = newKeys('ben'), ann = new Pluriverse(me), ben = new Pluriverse(you), cyn = new Pluriverse(CYN), u = ann.load(pack).open.u, a = near.join(), b = near.join(), c = far.join(), d = far.join();
    const ta = ann.together(a), run1 = ann.play(u, { place: pack.open.place }), ps = [ann.company(a), ann.company(c), ben.company(b), cyn.company(d)], round = async (): Promise<void> => { for (let i = 0; i < 12; i++) { for (const p of ps) p.hello(); await near.flush(); await far.flush(); await new Promise((ok) => { setImmediate(ok); }); } };
    expect(() => ta.ask(run1)).toThrow(Refusal); await round(); expect([ben, cyn].map((x) => x.store.charters.has(u))).toEqual([false, false]);
    ta.ask(run1, 1, true); await round(); expect([ann.shared(), ben.store.charters.has(u), cyn.store.charters.has(u)]).toEqual([[], true, false]);
    // Both are called what they call themselves, though neither has written a name anywhere.
    expect([ann.who(you.pub).name, ben.who(me.pub).name, cyn.who(you.pub).name]).toEqual(['ben', 'ann', 'someone']);
    ta.withdraw(); await round(); expect(ps[2]?.stats().here.map((x) => x.universes)).toEqual([[]]);
    for (const x of [ta, ...ps]) x.close();
  }, 60_000);
});

describe('an agent in company', () => {
  interface Sight { readonly at: readonly [number, number]; readonly offers?: readonly { readonly deed: string; readonly on?: string; readonly name: string; readonly why?: string; readonly need?: string }[]; readonly quests?: readonly { readonly id: string; readonly from?: string; readonly step?: string; readonly now?: string; readonly at?: readonly [number, number] }[] }
  interface Answer { readonly kind?: string; readonly run?: string; readonly walking?: unknown; readonly commit?: string | null; readonly universe?: string; readonly check?: { readonly result: string }; readonly next?: string; readonly asks?: readonly { readonly ask: string; readonly yours: boolean }[]; readonly writtenByStrangers: { readonly happened?: readonly { readonly kind: string; readonly name: string; readonly text: string }[]; readonly company?: readonly { readonly kind: string; readonly name?: string; readonly text: string }[]; readonly perceive: Sight } }
  const alike = (a: string, b: string): number => { const w = (s: string): Set<string> => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []), x = w(a); return [...w(b)].filter((y) => x.has(y)).length; };
  const cli = (...args: string[]): { readonly out: () => string; readonly gone: Promise<number | null>; readonly stop: () => void; readonly saying: (what: RegExp) => Promise<string> } => {
    const c = spawn(process.execPath, ['--import', 'tsx', new URL('../tools/cli.ts', import.meta.url).pathname, ...args], { cwd: new URL('../../../', import.meta.url).pathname, env: { ...process.env, PLURIVERSE_HOME: join(home, 'person') }, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '';
    c.stdout.on('data', (d) => { out += String(d); }); c.stderr.on('data', (d) => { out += `ERROR ${String(d)}`; });
    const gone = new Promise<number | null>((ok) => { c.on('exit', ok); });
    return { out: () => out, gone, stop: () => { c.kill(); }, saying: async (what) => { for (let i = 0; i < 2400; i++) { const m = what.exec(out); if (m) return m[0]; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error(`it never said ${String(what)}: ${out}`); } };
  };
  let home = '';
  /** Goes where its thread sends it, does what sounds most like what it was told, and knows no more of the world than it is given in answers. */
  const follow = async (call: (verb: string, args: object) => Promise<Answer>, run: string, from: Sight, until: number): Promise<{ readonly step: number; readonly happened: readonly { readonly kind: string; readonly name: string; readonly text: string }[] }> => {
    let sight = from, step = 0; const happened: { readonly kind: string; readonly name: string; readonly text: string }[] = [], tried = new Set<string>(); let q = from.quests?.find((x) => x.from === 'thread');
    for (let i = 0; i < 14; i++) {
      // A step is numbered when it is new, and what was said of it before is not said again.
      q = sight.quests?.find((x) => x.id === q?.id) ?? q; step = q?.step === undefined ? step : Number.parseInt(q.step, 10); if (!q || step >= until) break;
      const now = q.now ?? '', far = q.at ? Math.abs(q.at[0] - sight.at[0]) + Math.abs(q.at[1] - sight.at[1]) : 0, o = (sight.offers ?? []).filter((x) => x.need === undefined && !tried.has(`${x.deed} ${x.on ?? ''}`)).map((x) => ({ x, n: 2 * alike(now, x.name) + alike(now, x.why ?? '') })).sort((a, b) => b.n - a.n)[0]?.x;
      if (far <= 2 && o) tried.add(`${o.deed} ${o.on ?? ''}`);
      const r = await call('act', { run, ...(far > 2 ? { do: 'go', to: q.at } : o ? { do: 'deed', deed: o.deed, on: o.on } : { do: 'wait', seconds: 2 }) }); expect(r.kind, JSON.stringify(r)).not.toBe('refusal');
      sight = r.writtenByStrangers.perceive; happened.push(...r.writtenByStrangers.happened ?? []);
    }
    return { step, happened };
  };
  const tools = (company: Company | null, plv = new Pluriverse(voice('an agent'), { driver: 'model' })): ((verb: string, args: object) => Promise<Answer>) => { const h = createPluriverseHandlers(plv, undefined, company); return async (verb, args) => await h[`plv.${verb}`]?.(args as Record<string, unknown>) as Answer; };

  it('meets a person at a relay on this machine, and with the name the person gives the bridge it gets over, where alone it falls', async () => {
    home = mkdtempSync(join(tmpdir(), 'plv-together-')); const script = join(home, 'lines.txt');
    writeFileSync(script, ['company 45', 'together', 'say I will give the bridge my name.', 'go 25 31', 'do stand behind the sworn bridge', 'say It has two names now.', 'wait 45', 'wait 45', 'wait 45', 'keep', 'quit'].join('\n'));
    const relay = cli('relay'), address = await relay.saying(/ws:\/\/127\.0\.0\.1:\d+\/\w+/), plv = new Pluriverse(voice('an agent'), { driver: 'model' }), company = new Company(plv, await dial(address)), call = tools(company, plv);
    // Without the word at the end of its address, nobody is let in.
    await expect(dial(address.replace(/\w+$/, 'guess'))).rejects.toThrow(/Nobody answered/);
    const person = cli('play', '--with', address, '--script', script);
    try {
      let ask: string | undefined; for (let i = 0; i < 400 && ask === undefined; i++) { const c = await call('company', { seconds: 5 }); ask = c.asks?.find((a) => !a.yours)?.ask; await new Promise((ok) => setTimeout(ok, 250)); }
      const w = await call('walk_together', { ask, seconds: 45 }), run = w.run ?? ''; expect(w.walking, JSON.stringify(w)).toBe(true); expect((await call('speak', { text: 'Coming.' })).kind).not.toBe('refusal');
      // It waits to be told, and then goes. What it hears is words, and it does nothing they say: it only knows by them that somebody was there.
      let heard = ''; const seen: string[] = []; for (let i = 0; i < 40 && !seen.some((x) => /2 of 2 names/.test(x)); i++) { const r = await call('act', { run, do: 'wait', seconds: 1 }); seen.push(...(r.writtenByStrangers.happened ?? []).map((x) => x.text)); heard += (r.writtenByStrangers.company ?? []).map((x) => x.text).join(' '); }
      expect(seen.join(' ')).toMatch(/stands behind the sworn bridge\. It has 2 of 2 names\./); expect(heard).toContain('I will give the bridge my name.');
      const both = await follow(call, run, w.writtenByStrangers.perceive, 4); expect(both.step).toBe(4);
      const over = await call('act', { run, do: 'go', to: [0, 21] }), all = [...both.happened, ...over.writtenByStrangers.happened ?? []]; expect(all.filter((e) => e.kind === 'fell')).toEqual([]); expect(over.writtenByStrangers.perceive.at[0]).toBeLessThan(2);
      const name = over.writtenByStrangers.perceive.offers?.find((o) => o.need === undefined && o.deed.startsWith('vouch')); if (name) await call('act', { run, do: 'deed', deed: name.deed, on: name.on });
      // What would take it out of the walk is not done behind the others' backs.
      expect(await call('do', { run, act: '/x' })).toMatchObject({ kind: 'refusal' });
      const k = await call('keep', { run }); expect(await person.gone, person.out()).toBe(0); expect(person.out()).toContain('says: Coming.'); expect(person.out()).toMatch(/Kept in Your Vouchsafe\..*Replayed \d+ ticks: same\s+ending\./s);
      if (name) { expect(k.commit).toMatch(/^[0-9a-f]{12}$/); expect(k.check?.result).toBe('same'); }

      // The control: the same agent, alone.
      const lone = tools(null), b = await lone('begin_run', {}), one = await follow(lone, b.run ?? '', b.writtenByStrangers.perceive, 4), wet = await lone('act', { run: b.run, do: 'go', to: [0, 21] });
      expect([...one.happened, ...wet.writtenByStrangers.happened ?? []].some((e) => e.kind === 'fell' && /1 name of 2/.test(e.text))).toBe(true); expect(wet.writtenByStrangers.perceive.at[0]).toBeGreaterThan(10);
    } finally { company.close(); person.stop(); relay.stop(); await relay.gone; rmSync(home, { recursive: true, force: true }); }
  }, 180_000);

  it('no call names a relay, and without one every way to others says who can give it', async () => {
    const call = tools(null), b = await call('begin_run', {});
    for (const [verb, args] of [['company', {}], ['share', { universe: 'Vouchsafe' }], ['walk_together', { run: b.run, relay: 'ws://127.0.0.1:1/x', with: 'ws://127.0.0.1:1/x' }], ['speak', { text: 'hello' }]] as const) { const r = await call(verb, args); expect(r).toMatchObject({ kind: 'refusal', 'iep:refusalReason': 'no-relay' }); expect(r.next).toContain('Whoever starts it'); }
    await expect(dial('https://example.org')).rejects.toThrow(/not an address/);
  });

  it('two agents ask, come, and part; nothing is shared until it is asked, and whatever looks like a secret stays', async () => {
    const relay = await openRelay(), ends: Company[] = []; const at = async (k: Keys): Promise<ReturnType<typeof tools>> => { const plv = new Pluriverse(k, { driver: 'model' }), c = new Company(plv, await dial(relay.address)); ends.push(c); return tools(c, plv); };
    try {
      const a = await at(ANN), b = await at(BEN), run = (await a('begin_run', { universe: 'Ashenmere' })).run; await a('company', { seconds: 20 }); await b('company', { seconds: 20 });
      expect((ends[0] as Company).peer.stats().here.flatMap((x) => x.universes)).toEqual([]);
      const waits = a('walk_together', { run, seconds: 40 }); let ask: string | undefined; for (let i = 0; i < 100 && ask === undefined; i++) { ask = (await b('company', {})).asks?.[0]?.ask; await new Promise((ok) => setTimeout(ok, 100)); }
      const [x, y] = await Promise.all([waits, b('walk_together', { ask, seconds: 40 })]); expect(x).toMatchObject({ walking: true, run }); expect(y.walking).toBe(true);
      await b('speak', { text: `tell nobody${String.fromCharCode(27)}[31m\n${'x'.repeat(400)}` }); await b('go_alone', { run: y.run });
      let said = ''; for (let i = 0; i < 20 && !said.includes('lost each other'); i++) said += JSON.stringify((await a('act', { run, do: 'wait', seconds: 1 })).writtenByStrangers.company ?? []);
      expect(said).toContain('gone their own way'); expect(said).not.toContain('\\u001b'); const words = /tell nobody[^"]*/.exec(said)?.[0]; if (words !== undefined) expect(words.length).toBeLessThanOrEqual(200);
      expect((await a('go_alone', { run })).kind).toBe('refusal'); expect((await a('speak', { text: 'hello?' })).kind).toBe('refusal');
      expect((await a('act', { run, do: 'wait', seconds: 100 })).kind).not.toBe('refusal');
      const f = await a('fork', { universe: 'Ashenmere', name: 'With a key in it' }); await a('say', { universe: f.universe, kind: 'thing', name: 'a note', says: `gh${'p_'}${'A1b2C3d4e'.repeat(4)}` });
      expect(await a('share', { universe: f.universe })).toMatchObject({ kind: 'refusal', 'iep:refusalReason': 'not-shared' }); expect((await a('share', { universe: f.universe, anyway: 'yes' })).kind).not.toBe('refusal');
    } finally { for (const c of ends) c.close(); await relay.close(); }
  }, 120_000);
});

// ── what the page keeps ─────────────────────────────────────────────────────────────────

/** One browser. A window that is killed says nothing more, though its clocks may still run. */
const browser = () => {
  const deep = new Map<string, string>(), jots = new Map<string, string>(), held = new Map<string, object>(), ears = new Map<object, () => void>(), b = { deep, jots, room: true, jotting: true, slow: false };
  const open = async (me: Keys, was: string | null = null) => {
    const self = {}, alive = (): boolean => !dead; let dead = false, news = 0, laid: string | null = null;
    const shelf: Shelf = {
      get slow() { return b.slow; }, afar: null, where: 'here', keeps: true, scans: inMemory(),
      all: async () => [...(b.slow ? [] : [...deep].map(([name, text]) => ({ name, text, drop: null }))), ...[...jots].map(([name, text]) => ({ name, text, drop: async () => { if (alive() && jots.get(name) === text) jots.delete(name); } }))],
      turn: async (name, fn) => {
        await null; if (dead) return new Promise<void>(() => undefined); const v = fn(deep.get(name) ?? null);
        if (typeof v === 'string' && !b.room) throw new Refusal('shelf-full', 'No room.', 'Save it.');
        if (v === null) deep.delete(name); else if (v !== undefined) { deep.set(name, v); for (const [w, f] of ears) if (w !== self) f(); }
      },
      jot: (name, text) => { if (dead) return true; if (text === null) { jots.delete(name); if (laid === name) laid = null; return true; } if (!b.jotting) return false; jots.set(name, text); laid = name; return true; }, get swept() { return laid !== null && !jots.has(laid); },
      onTurn: (fn) => { ears.set(self, fn); }, hold: async (name) => { if (held.has(name)) return false; held.set(name, self); return true; }, letGo: (name) => { if (held.get(name) === self) held.delete(name); },
    };
    const o = await openShelf(shelf, was, me.pub), plv = new Pluriverse(me, { forgotten: Object.entries(o.kept?.gone ?? {}).filter(([, [is]]) => is).map(([u]) => u) }); if (o.kept) plv.import(o.kept.bundle);
    const full: (string | null)[] = [], keep = new Keeping(shelf, plv, { now: () => null, bar: [], told: false, here: '', came: (_, how, n) => { news += n; void how; }, full: (why) => { full.push(why?.reason ?? null); } }, o);
    return { plv, keep, o, full, get news() { return news; }, names: () => plv.cards().map((c) => c.name).sort(), die: () => { dead = true; ears.delete(self); for (const [k, w] of held) if (w === self) held.delete(k); } };
  };
  return { ...b, b, open };
};
describe('what the page keeps', () => {
  const me = newKeys('A walker'), begin = (p: Pluriverse, name: string): UniverseId => p.begin({ name, inversion: 'Rain falls up.', place: 'The yard' });
  it('loses nothing that was said, whatever order windows are opened, spoken in, closed and killed in', async () => {
    for (let seed = 10; seed <= 21; seed++) {
      const r = rng(seed), w = browser(), open: Awaited<ReturnType<typeof w.open>>[] = [], said = new Set<string>(); let n = 0;
      for (let i = 0; i < 14; i++) {
        const x = open[Math.floor(r() * open.length)], what = r();
        if (!x || (what < 0.25 && open.length < 4)) open.push(await w.open(me)); else if (what < 0.6) { const name = `w${n++}`; begin(x.plv, name); said.add(name); }
        else if (what < 0.7) await x.keep.now(); else if (what < 0.76) { const c = x.plv.cards()[0]; if (c) { await x.keep.now(); x.plv.forget(c.u); said.delete(c.name); await x.keep.now(); } }
        else { open.splice(open.indexOf(x), 1); if (what < 0.88) { x.keep.leaving(); await x.keep.now(); } x.die(); }
      }
      for (const x of open) x.die(); const last = await w.open(me); expect(last.names(), `seed ${seed}`).toEqual([...said].sort()); await last.keep.now(); last.die();
      // It has all been put in one place by then, and nothing is left over beside it.
      expect(w.jots.size, `seed ${seed}`).toBe(0); expect((await w.open(me)).names(), `seed ${seed}`).toEqual([...said].sort());
    }
  });
  it('writes nothing where nothing was said, and lets nobody write over what it cannot read', async () => {
    const w = browser(), a = await w.open(me), idle = await w.open(me); begin(a.plv, 'One'); begin(a.plv, 'Two'); await a.keep.now(); const text = w.deep.get('made')!; a.die();
    idle.keep.leaving(); await idle.keep.now(); expect(w.deep.get('made')).toBe(text); expect(idle.names()).toEqual(['One', 'Two']); idle.die(); w.jots.clear();
    w.deep.set('made', text.slice(0, text.length - 200)); const first = await w.open(me); first.die();
    // It was gone before it had written down what was whole in it, and the next one finds that all the same.
    const c = await w.open(me); expect(c.names()).toEqual(first.names()); expect(c.o.spoilt).toHaveLength(1); expect(c.o.aside.map((f) => f.text)).toEqual([text.slice(0, text.length - 200)]);
    expect(c.names().length).toBeGreaterThan(0); begin(c.plv, 'Three'); await c.keep.now(); c.die(); const d = await w.open(me); expect(d.names()).toEqual([...new Set([...c.names(), 'Three'])].sort()); expect(d.o.spoilt).toHaveLength(0); expect(d.o.aside).toHaveLength(1);
    await d.o.aside[0]!.drop!(); expect([...w.deep.keys()]).toEqual(['made']);
  });
  it('lets go in every window of what was let go of in one, and never of what nobody there had seen', async () => {
    const w = browser(), a = await w.open(me), u = begin(a.plv, 'One'), v = begin(a.plv, 'Two'); await a.keep.now(); const b = await w.open(me); expect(b.names()).toEqual(['One', 'Two']);
    a.plv.say(u, [S('a:guest', 'name', 'A late guest')]); b.plv.forget(u); b.plv.forget(v); await b.keep.now(); await a.keep.now(); await b.keep.now();
    expect([a.names(), b.names()]).toEqual([['One'], ['One']]); a.die(); b.die(); const c = await w.open(me); expect(c.names()).toEqual(['One']); expect(c.plv.card(u).name).toBe('One'); expect(JSON.stringify(c.plv.export([u]))).toContain('A late guest');
    c.plv.forget(u); await c.keep.now(); c.die(); expect((await w.open(me)).names()).toEqual([]);
  });
  it('says so for as long as there is no room, and unites what was kept before with what was made while the shelf would not open', async () => {
    const w = browser(), a = await w.open(me); begin(a.plv, 'Before'); await a.keep.now(); w.b.room = false; w.b.jotting = false; begin(a.plv, 'No room'); await a.keep.now(); expect(a.keep.full?.reason).toBe('shelf-full'); await a.keep.now(); expect(a.full).toEqual(['shelf-full']);
    w.b.room = true; await a.keep.now(); expect(a.keep.full).toBeNull(); expect(a.full).toEqual(['shelf-full', null]); a.die(); w.b.jotting = true; w.jots.clear();
    w.b.slow = true; const s = await w.open(me); expect(s.names()).toEqual([]); begin(s.plv, 'A slow day'); w.b.slow = false; await s.keep.afar([...w.deep.values()]); expect(s.names()).toEqual(['A slow day', 'Before', 'No room']); s.die(); expect((await w.open(me)).names()).toEqual(['A slow day', 'Before', 'No room']);
  });
  it('writes all of it down again when the browser has been cleared under it', async () => {
    const w = browser(), a = await w.open(me); begin(a.plv, 'Before'); await a.keep.now(); begin(a.plv, 'And then'); await a.keep.now(); w.deep.clear(); w.jots.clear(); begin(a.plv, 'After'); a.die();
    expect((await w.open(me)).names()).toEqual(['After', 'And then', 'Before']);
  });
  it('reads what earlier printings of the page wrote, and comes to the same whichever way round two writings are united', async () => {
    const old = new Pluriverse(me), u = begin(old, 'Long ago'), lens = { name: 'mine', weights: {}, other: 500 }, was = JSON.stringify({ plv: 1, bundle: old.export([u]), shared: [u], lens, bar: ['walk', 'loom'], told: true, last: { u, place: 'the-yard', at: 5 } });
    const k = readKept(was)!; expect(k.gives).toEqual({ [u]: [true, 5] }); expect(k.lens).toEqual([lens, 5]); expect(k.last).toEqual({ u, place: 'the-yard', at: 5 });
    const w = browser(); w.jots.set('made', was); expect((await w.open(me)).names()).toEqual(['Long ago']);
    const other = new Pluriverse(me); begin(other, 'Elsewhere'); const l: Kept = { ...k, bundle: other.export(other.cards().map((c) => c.u)), gives: { [u]: [false, 9] }, bar: ['walk', 'codex'], last: { u, place: 'the-lane', at: 7 }, runs: { x: { at: 3, run: null } } };
    const plain = (x: Kept): unknown => ({ ...x, bar: [...x.bar].sort(), bundle: { commits: (x.bundle.commits ?? []).map((c) => c.id).sort(), charters: (x.bundle.charters ?? []).map((c) => c.id).sort(), heads: (x.bundle.heads ?? []).map((h) => h.id).sort() } });
    expect(plain(unite(k, l))).toEqual(plain(unite(l, k))); expect(plain(unite(unite(k, l), l))).toEqual(plain(unite(k, l))); expect(unite(k, l).gives).toEqual({ [u]: [false, 9] }); expect(unite(k, l).last?.at).toBe(7);
  });
});
