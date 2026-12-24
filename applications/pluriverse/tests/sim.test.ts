import { describe, expect, it, vi } from 'vitest';
import { Refusal, grammarCommit, makeCharter, makeCommit, makeHead, voice } from '../src/bytes.js';
import { Store } from '../src/store.js';
import { viewOf } from '../src/view.js';
import { EVEN, canon } from '../src/lens.js';
import { readings, worldOf } from '../src/settle.js';
import { compile } from '../src/place.js';
import { cellAt, open, seaAt } from '../src/ground.js';
import { die, tag } from '../src/fixed.js';
import { aloud, narrated } from '../src/deeds.js';
import { createSim, visitorId } from '../src/sim.js';
import { castable, checking, outright, project, record, transplant, trial, unsigned, verifyPlay } from '../src/replay.js';
import type { Progress, Verdict } from '../src/replay.js';
import { replayed } from '../web/loom.js';
import type { Ui } from '../web/ui.js';
import type { CastMember, Commit, Hex, Id, Intent, Keys, Op, Place, PlayRecord, Say, Sim, SimBeing, SimEvent, UniverseId, Val, View, World } from '../src/types.js';

// Nothing here is judged by the clock. This stops only what would never end, on a machine with other work to do.
vi.setConfig({ testTimeout: 60_000 });

// ── a small world, by the long way round: said, taken in, read, built, run ──────────────

type Said = readonly [s: string, p: string, o: Val];
const keeper = voice('keeper of the ford'), player = voice('somebody passing');
const ref = (id: Id): Val => ({ ref: id });
interface Told { readonly store: Store; readonly u: UniverseId; readonly heads: readonly Hex[] }
function tell(said: readonly Said[], store = new Store(), name = 'the ford'): Told {
  const g = grammarCommit(), ch = makeCharter({ name, keepers: [keeper.pub], quorum: 1, how: 'root', salt: name }, keeper);
  const c = makeCommit({ parents: [g.id], ops: said.map(([s, p, o]): Say => ({ op: 'say', s, p, o })) }, keeper), h = makeHead({ u: ch.id, heads: [c.id], seq: 0 }, keeper);
  expect(store.ingest({ charters: [ch], commits: [g, c], heads: [h] }).refused).toEqual([]);
  return { store, u: ch.id, heads: store.heads(ch.id) };
}
interface Stood extends Told { readonly sim: Sim; readonly place: Place; readonly world: World; readonly view: View }
interface Opts { readonly cast?: readonly CastMember[]; readonly clock?: number }
function stand(said: readonly Said[], o: Opts = {}, at: Id = 'ford'): Stood {
  const t = tell(said), view = viewOf(t.store, t.u), c = canon(t.store, view, EVEN), world = worldOf(view, c, { reading: readings(view, c, [keeper.pub]).best }), place = compile(world, at, view);
  return { ...t, view, world, place, sim: createSim(place, world, o) };
}
const WHO = visitorId(player.pub), you: CastMember = { who: WHO, driver: 'person', name: 'Ana' };

interface Dials { readonly light?: number; readonly firm?: number; readonly word?: number }
/** A ford in a valley, a bridge over it that wants two names and has one, a tower beyond, two people, two lamps, one under a roof. */
const town = (d: Dials = {}): Said[] => [
  ['@world', 'name', 'The Ford'], ['@world', 'firm', d.firm ?? 2], ['@world', 'word', d.word ?? 3], ['@world', 'tide', { rise: 1, seconds: 60 }], ['@world', 'day', 300], ['@world', 'light', d.light ?? 0], ['@world', 'weather', 'rain'],
  ['ford', 'kind', 'place'], ['ford', 'name', 'The Ford'], ['ford', 'span', 60], ['ford', 'start', [-18, 6]], ['ford', 'relief', { kind: 'valley', high: 5, rough: 0 }], ['ford', 'sea', 1.2],
  ...site('bridge', 'the low bridge', 'bridge', [5, 0], 'oss'), ['bridge', 'size', [3, 1.5, 26]], ['bridge', 'turn', 90],
  ...site('tower', 'the tower', 'tower', [24, -12], 'oss', 'bel'), ...site('shed', 'the shed', 'ruin', [-20, -14], 'oss', 'bel'), ['shed', 'roof', true],
  ...lamp('lamp', 'the lamp', [-13, 5]), ['lamp', 'carried', true], ...lamp('lantern', 'the dry lantern', [-20, -14]),
  ...person('oss', 'Oss', [-17, 1]), ['oss', 'tells', 'Mind the bridge.'], ['oss', 'tells', { text: 'The lamp is out!', when: ['lamp', 'state', 'out'] }],
  ...person('bel', 'Bel', [-14, 10]), ['bel', 'wants', { that: ['lamp', 'state', 'lit'], says: 'I cannot sleep in the dark.', strength: 6 }],
  ...LAMPS,
  ['rain', 'kind', 'law'], ['rain', 'name', 'Rain puts it out'], ['rain', 'every', 30], ['rain', 'on', [['?it', 'form', 'lamp'], ['?it', 'state', 'lit'], ['?place', 'weather', 'rain']]],
  ['rain', 'needs-that', [{ not: { sheltered: '?it' } }]], ['rain', 'does', [{ set: ['?it', 'state', 'out'] }]],
];
const site = (id: Id, name: string, form: string, at: Val, ...names: Id[]): Said[] => [[id, 'kind', 'site'], [id, 'name', name], [id, 'form', form], [id, 'at', at], [id, 'within', ref('ford')], ...names.map((n): Said => [id, 'vouched', ref(n)])];
const lamp = (id: Id, name: string, at: Val, state = 'lit'): Said[] => [[id, 'kind', 'thing'], [id, 'name', name], [id, 'form', 'lamp'], [id, 'state', state], [id, 'at', at], [id, 'within', ref('ford')]];
const person = (id: Id, name: string, at: Val): Said[] => [[id, 'kind', 'person'], [id, 'name', name], [id, 'lives', ref('ford')], [id, 'at', at]];
const LAMPS: readonly Said[] = [
  ['light', 'kind', 'deed'], ['light', 'name', 'Light it'], ['light', 'on', [['?it', 'form', 'lamp'], ['?it', 'state', 'out']]], ['light', 'does', [{ set: ['?it', 'state', 'lit'] }]], ['light', 'takes', 1],
  ['snuff', 'kind', 'deed'], ['snuff', 'name', 'Put it out'], ['snuff', 'on', [['?it', 'form', 'lamp'], ['?it', 'state', 'lit']]], ['snuff', 'does', [{ set: ['?it', 'state', 'out'] }]], ['snuff', 'takes', 1],
];
/** A flat field with nothing on it but what is said. */
const field = (...more: readonly Said[]): Said[] => [
  ['@world', 'name', 'A field'], ['@world', 'firm', 0], ['@world', 'word', 0], ['ford', 'kind', 'place'], ['ford', 'name', 'The field'], ['ford', 'span', 80], ['ford', 'start', [0, 12]], ['ford', 'relief', { kind: 'plain', high: 0, rough: 0 }], ...more,
];

const being = (s: Sim, who: Id = WHO): SimBeing => { const b = s.state.beings.find((x) => x.id === who); if (!b) throw new Error(`${who} is not here`); return b; };
const run = (s: Sim, ticks: number, intent?: Intent, who: Id = WHO): SimEvent[] => { const out: SimEvent[] = []; for (let i = 0; i < ticks; i++) out.push(...s.step(i === 0 && intent ? [[who, intent]] : undefined)); return out; };
/** Does something and waits until it is over, one way or the other. */
const act = (s: Sim, intent: Intent, who: Id = WHO, most = 1200): SimEvent[] => { const out = s.step([[who, intent]]); for (let i = 0; i < most && being(s, who).act !== 'still'; i++) out.push(...s.step()); return out; };
const mine = (es: readonly SimEvent[], ...kinds: SimEvent['kind'][]): SimEvent[] => es.filter((e) => e.who === WHO && kinds.includes(e.kind));
const now = (s: Sim, id: Id, p: string): readonly Val[] => s.state.facts[id]?.[p] ?? s.world.all(id, p);
/** Where the water is. */
const sea = (s: Sim): number => seaAt(s.place.ground, s.place.dials, s.state.tick).y;
/** What somebody who tries everything would do next, the same every time for the same seed. */
function wander(s: Sim, seed: number, who: Id = WHO): Intent | undefined {
  const t = s.state.tick, d = (n: number, k: number): number => die(seed, k, t, tag(who), n);
  if (d(18, 0) !== 0) return undefined;
  const { offers } = s.perceive(who), o = offers[d(Math.max(1, offers.length), 1)], pick = d(10, 2);
  if (pick < 4 && o) return { do: 'deed', deed: o.deed, ...(o.on === undefined ? {} : { on: o.on }) };
  if (pick < 8) return { do: 'walk', x: d(201, 3) - 100, z: d(201, 4) - 100 };
  return pick === 8 ? { do: 'go', to: [d(50_000, 5) - 25_000, d(40_000, 6) - 20_000] } : { do: 'stop' };
}
const tryAll = (s: Sim, ticks: number, seed: number): SimEvent[] => { const out: SimEvent[] = []; for (let i = 0; i < ticks; i++) { const w = wander(s, seed); out.push(...s.step(w ? [[WHO, w]] : [])); } return out; };
/** What a run came to, as the commit that would keep it. */
const keep = (w: Stood, change: (p: PlayRecord) => PlayRecord = (p) => p, ops = project(w.sim, w.view)): Commit => makeCommit({ parents: w.heads, ops, note: 'A walk.', play: change(record(w.sim, w.u, w.heads)) }, player);

// ────────────────────────────────────────────────────────────────────────────────────────

describe('the same inputs come to the same end', () => {
  it('however often it is looked at, and in whatever batches', () => {
    const a = stand(town(), { cast: [you] }).sim, b = stand(town(), { cast: [you] }).sim, c = stand(town(), { cast: [you] }).sim;
    for (let i = 0; i < 6000; i++) a.step(i === 40 ? [[WHO, { do: 'go', to: 'lamp' }]] : undefined);
    for (let k = 0; k < 60; k++) { for (let i = 0; i < 100; i++) b.step(k === 0 && i === 40 ? [[WHO, { do: 'go', to: 'lamp' }]] : undefined); const h = b.hash(); b.perceive(WHO); b.perceive('oss'); b.seen('bel', 0, 0); b.late(WHO); expect(b.hash()).toBe(h); }
    expect(b.hash()).toBe(a.hash());
    // Looking weighs a bridge anew, and a law that lays something on it must not be able to tell.
    const moss: Said[] = [['drip', 'kind', 'law'], ['drip', 'name', 'Moss falls'], ['drip', 'every', 1], ['drip', 'on', [['?it', 'form', 'bridge']]], ['drip', 'does', [{ make: { id: 'moss', kind: 'thing', form: 'flask', name: 'a clump of moss' } }]]];
    const drips = (wait: number, look: boolean): string => { const { sim } = stand([...town(), ...moss], { cast: [{ ...you, at: [-9000, 0, 0] }] }); for (let t = 0; t < 120; t++) { sim.step(t === wait ? [[WHO, { do: 'deed', deed: 'vouch', on: 'bridge' }]] : undefined); if (look) sim.perceive(WHO); } return sim.hash(); };
    for (let wait = 17; wait < 22; wait++) expect(drips(wait, true), `sworn to at ${wait}`).toBe(drips(wait, false));
    // To somewhere else, it is another run.
    for (let i = 0; i < 6000; i++) c.step(i === 40 ? [[WHO, { do: 'go', to: 'shed' }]] : undefined);
    expect(c.hash()).not.toBe(a.hash());
  });
  it('whoever is asked first', () => {
    const two: CastMember = { who: 'walker:two', driver: 'model', name: 'Two', at: [-16_000, 0, 6000] }, a = stand(town(), { cast: [you, two] }).sim, b = stand(town(), { cast: [you, two] }).sim;
    let gave = 0;
    for (let i = 0; i < 2000; i++) {
      const w: (readonly [Id, Intent])[] = [];
      for (const who of [WHO, two.who]) { const x = wander(a, 5, who); if (x) { w.push([who, x]); gave++; } }
      a.step(w); b.step([...w].reverse());
      if (i % 200 === 0) expect(b.hash()).toBe(a.hash());
    }
    expect(gave).toBeGreaterThan(100);
    expect(b.hash()).toBe(a.hash());
    expect(b.log).toEqual(a.log);
    // Both reach for the one lamp in the same breath: one of them gets it, and it is the same one.
    const reach = (order: readonly Id[]): readonly (readonly Id[])[] => { const { sim } = stand(town(), { cast: [{ ...you, at: [-13_500, 0, 6000] }, { ...two, at: [-12_500, 0, 6000] }] }); sim.step(order.map((who) => [who, { do: 'deed', deed: 'take', on: 'lamp' }])); run(sim, 60); return [being(sim).carries, being(sim, two.who).carries]; };
    expect(reach([WHO, two.who])).toEqual(reach([two.who, WHO]));
    expect(reach([WHO, two.who]).flat()).toEqual(['lamp']);
  });
});

describe('a run is evidence', () => {
  it('that anyone can check, and that does not survive being changed', () => {
    const w = stand(town(), { cast: [you] });
    tryAll(w.sim, 2400, 3);
    const c = keep(w), play = c.play as PlayRecord;
    expect(play.log.length).toBeGreaterThan(40);
    expect(play.did.length).toBeGreaterThan(3);
    w.store.ingest({ commits: [c] });
    const ok = verifyPlay(w.store, c);
    expect([ok.result, ok.why]).toEqual(['same', 'Replayed 2,400 ticks: same ending.']);
    expect(ok.unproved.join()).toContain('Who chose what Ana did');
    const other = (change: (p: PlayRecord) => PlayRecord, ops?: Op[]): string => verifyPlay(w.store, keep(w, change, ops)).result;
    const k = play.log.findIndex(([, , i]) => i.do === 'walk');
    expect(k).toBeGreaterThan(-1);
    expect(other((p) => ({ ...p, log: p.log.map((e, i) => (i === k ? [e[0], e[1], { do: 'walk', x: 1, z: -100 }] : e)) }))).toBe('different');
    expect(other((p) => ({ ...p, log: p.log.filter((_, i) => i !== k) }))).toBe('different');
    expect(other((p) => ({ ...p, cast: [{ ...you, at: [24_000, 0, 4000] }] }))).toBe('different');
    expect(other((p) => ({ ...p, cast: [{ ...you, carries: ['lamp'] }] }))).toBe('different');
    expect(other((p) => ({ ...p, cast: [{ ...you, driver: 'rule' }] }))).toBe('different');
    expect(other((p) => ({ ...p, ticks: p.ticks + 1 }))).toBe('different');
    expect(other((p) => ({ ...p, did: p.did.slice(1) }))).toBe('different');
    expect(other((p) => ({ ...p, clock: 20 }))).toBe('different');
    expect(other((p) => p, [...c.ops, { op: 'say', s: 'ford', p: 'name', o: 'Mine' }])).toBe('different');
    expect(other((p) => p)).toBe('same');
  });
  it('whatever was tried in it: refused, broken off, asked for twice or already so', () => {
    let deeds = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const w = stand(town({ word: 1, light: seed % 2 ? 0 : 3 }), { cast: [{ ...you, at: [-12_000, 0, 4000] }], clock: seed * 777 }), here = ['lamp', 'bridge', 'oss', 'bel'];
      for (let i = 0; i < 900; i++) {
        const d = (n: number, k: number): number => die(seed, k, i, 0, n), on = here[d(4, 1)] as string;
        const press = [{ do: 'go', to: on }, { do: 'look', on }, { do: 'deed', deed: ['take', 'snuff', 'light', 'vouch', 'unvouch', 'ask', 'talk', 'put'][d(8, 2)] as string, on }, { do: 'stop' }, { do: 'walk', x: d(3, 3) * 50 - 50, z: d(3, 4) * 50 - 50 }] as const;
        w.sim.step(d(5, 0) === 0 ? [[WHO, press[d(5, 5)] as Intent]] : undefined);
      }
      const c = keep(w); deeds += c.play?.did.length ?? 0;
      expect(w.store.ingest({ commits: [c] }).refused).toEqual([]);
      expect([seed, verifyPlay(w.store, c).why]).toEqual([seed, 'Replayed 900 ticks: same ending.']);
    }
    expect(deeds).toBeGreaterThan(20);
  });
  it('speaks for whoever signed it, and says of anybody else in it that they did not', () => {
    const pal = voice('a pal'), two: CastMember = { who: visitorId(pal.pub), by: pal.pub, driver: 'person', name: 'Pal', at: [-16_000, 0, 6000] }, w = stand(town(), { cast: [{ ...you, by: player.pub }, two] });
    for (let i = 0; i < 300; i++) w.sim.step([WHO, two.who].flatMap((who) => { const x = wander(w.sim, 9, who); return x ? [[who, x] as const] : []; }));
    const part = (who: Id, keys: Keys, change: (p: PlayRecord) => PlayRecord = (p) => p): Commit => makeCommit({ parents: w.heads, ops: project(w.sim, w.view, who), play: change({ ...record(w.sim, w.u, w.heads), part: who }) }, keys);
    const a = part(WHO, player), alone = verifyPlay(w.store, a);
    expect([alone.result, unsigned(w.store, a).map((m) => m.who)]).toEqual(['same', [two.who]]); expect(alone.unproved[0]).toMatch(/^That Pal was there\. .*, which has not signed this\.$/);
    w.store.ingest({ commits: [part(two.who, pal)] }); expect(unsigned(w.store, a)).toEqual([]); expect(verifyPlay(w.store, a).unproved.join()).not.toContain('has not signed');
    // All of it at once, or their part, or their walker as if it were one's own: none of that is hers to give.
    for (const c of [keep(w), part(two.who, player), keep(w, (p) => ({ ...p, cast: p.cast.map(({ by: _, ...m }) => m) }))]) expect(verifyPlay(w.store, c).result).toBe('different');
  });
  it('and one that goes on from another is no better than that one was', () => {
    const w = tell(town()), lie: Op = { op: 'say', s: 'tower', p: 'vouched', o: ref(WHO) };
    // Each walk is in the world as it stands at the heads it comes after.
    const walk = (heads: readonly Hex[], cast: readonly CastMember[], to: Id, clock = 0, more: readonly Op[] = []): { readonly sim: Sim; readonly c: Commit } => {
      const view = viewOf(w.store, w.u, heads), k = canon(w.store, view, EVEN), world = worldOf(view, k, { reading: readings(view, k, [keeper.pub]).best }), sim = createSim(compile(world, 'ford', view), world, { cast, clock });
      for (let i = 0; i < 300; i++) sim.step(i === 0 ? [[WHO, { do: 'go', to }]] : undefined);
      const c = makeCommit({ parents: heads, ops: [...project(sim, view), ...more], note: 'A walk.', play: record(sim, w.u, heads) }, player); expect(w.store.ingest({ commits: [c] }).refused).toEqual([]); return { sim, c };
    };
    const after = (s: Sim): CastMember[] => s.state.beings.map((b) => ({ ...(b.id === WHO ? you : { who: b.id, driver: 'rule' as const }), at: [b.x, b.y, b.z] as const, ...(b.carries.length > 0 ? { carries: b.carries } : {}), ...((s.state.did[b.id] ?? []).length > 0 ? { did: s.state.did[b.id] as readonly string[] } : {}) }));
    const told = (x: { readonly c: Commit }): readonly string[] => { const r = verifyPlay(w.store, x.c); expect(r.why).toBe('Replayed 300 ticks: same ending.'); return r.unproved; }, on = (x: ReturnType<typeof walk>, to: Id, clock: number): ReturnType<typeof walk> => walk([x.c.id], after(x.sim), to, clock);
    const a = walk(w.heads, [you], 'shed'), b = on(a, 'lamp', 300), c = on(b, 'shed', 600); for (const x of [b, c]) expect(told(x)).toEqual(['Who chose what Ana did. The author says: a person.']);
    // The same walk, claiming what never came of it. All that goes on from it says so first, however far on, and though an honest one that ended alike is in the same history.
    const bad = walk([a.c.id], [you], 'shed', 0, [lie]), d = on(bad, 'lamp', 300), e = on(d, 'shed', 600); expect(verifyPlay(w.store, bad.c).result).toBe('different');
    for (const x of [d, e]) expect([told(x)[0], outright(told(x)[0] as string)]).toEqual(['It goes on from a walk that does not check out: The run is as it says, and what it claims came of it is not what came of it.', true]);
    // One that is refused before a step is taken has no ending to be told by, so the honest one beside it does not stand in for it.
    const p = b.c.play as PlayRecord, no = makeCommit({ parents: [b.c.id], ops: [...b.c.ops], note: 'A walk.', play: { ...p, heads: [a.c.id], from: 'f'.repeat(64) } }, player); expect(w.store.ingest({ commits: [no] }).refused).toEqual([]);
    const k = walk([no.id], after(b.sim), 'shed', 600), l = on(k, 'lamp', 900); expect(verifyPlay(w.store, no).result).toBe('different');
    for (const x of [k, l]) expect([told(x)[0], outright(told(x)[0] as string)]).toEqual(['It may go on from a walk that does not check out: The place it says it began in is not the place its history makes.', true]);
    // How far a check has come is told of all there is to do, and it only goes on. What was gone through once is not gone through again for what comes after it.
    const fresh = new Store(), first = (id: Hex): Progress | Verdict | undefined => checking(fresh, fresh.commits.get(id) as Commit).next().value; fresh.ingest(w.store.bundle([w.u])); fresh.ingest({ commits: [a.c, b.c, c.c] }); expect(first(c.c.id)).toMatchObject({ of: 900 });
    let last = 0; for (const at of { [Symbol.iterator]: () => checking(fresh, c.c) }) { expect(at.ticks).toBeGreaterThanOrEqual(last); expect(at.of).toBe(900); last = at.ticks; } expect(last).toBeGreaterThan(600);
    const more = on(c, 'lamp', 900); fresh.ingest({ commits: [more.c] }); expect(first(more.c.id)).toMatchObject({ of: 300 });
    // What the first took on trust is handed on in its own words, and not as something or other.
    const f = walk(w.heads, [{ ...you, carries: ['lamp'], did: ['vouch:tower'] }], 'shed'), g = on(f, 'bridge', 300), h = on(g, 'shed', 600); expect(told(f)).toContain('That Ana already had the lamp in hand.');
    for (const x of [g, h]) expect(told(x)).toEqual(expect.arrayContaining(['In a walk before it: that Ana already had the lamp in hand.', 'In a walk before it: what Ana had done before this run began.']));
    // Somebody who had said no name when they walked goes by the one that is known now, wherever there is one.
    const z = walk(w.heads, [{ ...you, name: 'A walker', did: ['vouch:tower'] }], 'shed'), last1 = (who?: () => string): readonly string[] => { const it = checking(w.store, z.c, who); for (;;) { const r = it.next(); if (r.done) return r.value.unproved; } };
    expect(last1()).toContain('What A walker had done before this run began.'); expect(last1(() => 'Odran')).toEqual(['Who chose what Odran did. The author says: a person.', 'What Odran had done before this run began.']);
  });
  it('and names those of a world who were walked by somebody else', () => {
    const w = stand(town(), { cast: [{ who: 'oss', driver: 'person' }, { who: 'bel', driver: 'person' }] }); for (let i = 0; i < 40; i++) w.sim.step(i === 0 ? [['oss', { do: 'go', to: 'lamp' }]] : undefined);
    const c = keep(w); w.store.ingest({ commits: [c] }); const r = verifyPlay(w.store, c), line = 'Oss and Bel were walked by the author here, and did not decide this.'; expect([r.result, r.unproved[0]]).toEqual(['same', line]);
    // The page says it too, in the same words. Of somebody who walked as themselves there is nothing to say.
    type Node1 = { readonly kids: readonly unknown[] }; const text = (n: unknown): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(text).join('\n') : n === null || typeof n !== 'object' ? '' : text((n as Node1).kids)), ui = { h: (_: string, __: unknown, ...kids: unknown[]): Node1 => ({ kids }) } as unknown as Ui;
    expect(text(replayed(ui, r, c.play as PlayRecord, c.author))).toContain(line);
    const self = stand(town(), { cast: [you] }); self.sim.step([]); const own = keep(self); self.store.ingest({ commits: [own] }); expect(text(replayed(ui, verifyPlay(self.store, own), own.play as PlayRecord, own.author))).not.toContain('did not decide');
  });
  it('and can be kept whatever the rules of a world make of it, less what nobody could write down', () => {
    // A sentence in somebody's hands, one that a rule does something to, and a question that is none.
    const w = stand([...town(), [WHO, 'carrying', 'A lamp, she said'], ['odd', 'kind', 'law'], ['odd', 'every', 1], ['odd', 'on', [['?it', 'form', 'lamp'], ['?it', 'name', '?t']]], ['odd', 'does', [{ set: ['?t', 'state', 'x'] }, { take: '?t' }, { set: ['?it', 'Not A Question', 1] }, { set: ['?it', 'mood', 'odd'] }, { set: ['constructor', 'mood', 'odd'] }]]] as Said[], { cast: [you] });
    for (let i = 0; i < 40; i++) w.sim.step(i === 20 ? [[WHO, { do: 'look', on: 'lamp' }]] : []);
    expect(w.sim.state.beings.find((b) => b.id === WHO)?.carries).toEqual([]);
    const c = keep(w); expect(c.ops.flatMap((o) => (o.op === 'say' && o.p === 'mood' ? [o.s] : [])).sort()).toEqual(['constructor', 'lamp', 'lantern']); expect(verifyPlay(w.store, c).result).toBe('same');
  });
  it('and when rules go on making things, what somebody did is told first, then each thing whole or not at all, and there is room left for more', () => {
    const grown = (says: string, n: number): Stood & { readonly c: Commit } => { const w = stand([...town(), ['grow', 'kind', 'law'], ['grow', 'every', 0.05], ['grow', 'on', [['?it', 'form', 'tower']]], ['grow', 'does', [{ make: { id: '?new', kind: 'thing', form: 'stone', name: 'a stone' } }, { set: ['?made', 'says', says] }]]] as Said[], { cast: [you] }), lamp = w.sim.perceive(WHO).offers.find((o) => o.on === 'lamp' && o.need === undefined && o.deed === 'snuff'); for (let i = 0; i < n; i++) w.sim.step(i === 3 && lamp ? [[WHO, { do: 'deed', deed: lamp.deed, on: 'lamp' }]] : []); return { ...w, c: keep(w) }; };
    const w = grown('z'.repeat(6000), 70), made = new Map<Id, string[]>(); for (const o of w.c.ops) if (o.op === 'say' && o.s.startsWith('grow~')) made.set(o.s, [...made.get(o.s) ?? [], o.p].sort());
    expect(made.size).toBeGreaterThan(10); expect(made.size).toBeLessThan(70); expect([...made.values()].every((l) => l.join() === 'at,form,kind,name,says,within')).toBe(true);
    expect(w.c.ops.some((o) => o.op === 'say' && o.s === 'lamp' && o.p === 'state' && o.o === 'out')).toBe(true); expect(verifyPlay(w.store, w.c).result).toBe('same');
    const { things, beings } = grown('a stone', 470).sim.state; expect(Object.keys(things).length + beings.length).toBeLessThanOrEqual(450);
  }, 60_000);
  it('and nobody can be cast who could not have been there', () => {
    const w = stand(town()), no = (cast: readonly CastMember[]): string => { try { castable(w.place, w.world, cast); return ''; } catch (e) { return e instanceof Refusal ? e.reason : String(e); } }, some = (n: number): CastMember[] => Array.from({ length: n }, (_, i) => ({ who: `walker:${i}`, driver: 'person' }));
    expect([no([you]), no(some(16)), no([you, you]), no([{ who: '@world', driver: 'person' }]), no([{ who: 'shed', driver: 'person' }]), no([{ ...you, carries: ['lamp'] }, { who: 'oss', driver: 'rule', carries: ['lamp'] }]), no([{ ...you, carries: ['oss'] }]), no(some(17))])
      .toEqual(['', '', 'twice', 'nobody', 'nobody', 'not-in-hand', 'not-in-hand', 'too-many']);
  });
  it('says so when it cannot be checked here', () => {
    const w = stand(town(), { cast: [you] });
    run(w.sim, 60, { do: 'walk', x: 100, z: 0 });
    const c = keep(w), r = verifyPlay(new Store(), c);
    expect(r.result).toBe('cannot-check');
    expect(r.why).toContain('not on this device');
    // Nor is a run called false for having been played before people moved as they do now.
    const old = verifyPlay(w.store, keep(w, (p) => ({ ...p, engine: 'plv-sim/2' }))); expect(old.result).toBe('cannot-check'); expect(old.why).toContain('says nothing against it');
  });
  it('claims what was changed, and never what was only leaned on', () => {
    const w = stand(town({ firm: 1 }), { cast: [you] });
    act(w.sim, { do: 'go', to: 'tower' });
    expect(mine(run(w.sim, 1), 'fell')).toEqual([]);
    expect(being(w.sim).x).toBeGreaterThan(18_000);
    // Walked right over a bridge: nothing is said of the bridge.
    expect(project(w.sim, w.view).filter((o) => o.op === 'say' && o.s === 'bridge')).toEqual([]);
    const v = stand(town(), { cast: [you] });
    act(v.sim, { do: 'go', to: [-9000, 0] });
    expect(mine(act(v.sim, { do: 'deed', deed: 'vouch', on: 'bridge' }), 'did')).toHaveLength(1);
    const ops = project(v.sim, v.view), of = ops.filter((o): o is Say => o.op === 'say' && o.s === 'bridge');
    expect(of.find((o) => o.p === 'vouched')?.o).toEqual(ref(WHO));
    // Standing behind it is saying all of it again.
    expect(of.map((o) => o.p).sort()).toEqual(['at', 'form', 'kind', 'name', 'size', 'turn', 'vouched', 'within']);
    expect(ops.filter((o) => o.op === 'say' && o.s === WHO).map((o) => (o as Say).p)).toEqual(['kind', 'name']);
    const c = keep(v);
    expect(v.store.ingest({ commits: [c], heads: [makeHead({ u: v.u, heads: [c.id], seq: 1 }, keeper)] }).refused).toEqual([]);
    const after = viewOf(v.store, v.u), wd = worldOf(after, canon(v.store, after, EVEN));
    expect(wd.all('bridge', 'vouched')).toHaveLength(2);
    expect(createSim(compile(wd, 'ford', after), wd, { cast: [you] }).place.sites.find((s) => s.id === 'bridge')).toBeDefined();
  });
  it('nor does it say again tomorrow what was sworn to yesterday, only because it was used', () => {
    // Already behind the bridge from an earlier day. Today they only look at it, or swear to it anew.
    const w = (): Stood => stand([...town(), ['bridge', 'vouched', ref(WHO)]], { cast: [you] }), about = (x: Stood): string[] => project(x.sim, x.view).filter((o): o is Say => o.op === 'say' && o.s === 'bridge').map((o) => o.p);
    const leaned = w(); act(leaned.sim, { do: 'go', to: 'bridge' }); leaned.sim.step([[WHO, { do: 'look', on: 'bridge' }]]);
    expect(leaned.sim.state.did[WHO]).toContain('look:bridge');
    expect(about(leaned)).toEqual([]);
    const sworn = stand(town(), { cast: [you] }); act(sworn.sim, { do: 'deed', deed: 'vouch', on: 'bridge' });
    expect(about(sworn)).toEqual(expect.arrayContaining(['vouched', 'form', 'at', 'size', 'turn']));
  });
  it('a place with a rule of its own keeps it, whatever comes about for the whole world meanwhile', () => {
    const calm: Said[] = [['calm', 'kind', 'law'], ['calm', 'every', 1], ['calm', 'does', [{ set: ['@world', 'firm', 0] }]]], fell = (more: readonly Said[]): boolean => { const w = stand([...town(), ...calm, ...more], { cast: [you] }); run(w.sim, 60); return act(w.sim, { do: 'go', to: 'tower' }).some((e) => e.kind === 'fell' && e.who === WHO); };
    expect([fell([]), fell([['ford', 'firm', 2]])]).toEqual([false, true]);
  });
  it('walked in another universe, it says at which tick the two part', () => {
    const w = stand(town({ firm: 1 }), { cast: [you] });
    act(w.sim, { do: 'go', to: 'tower' });
    const play = record(w.sim, w.u, w.heads), again = tell(town({ firm: 1 }), w.store, 'the same ford'), strict = tell(town(), w.store, 'a stricter ford');
    expect(transplant(w.store, play, again.u)).toMatchObject({ same: true, partsAt: null, differs: [] });
    const r = transplant(w.store, play, strict.u), here = r.differs.find((d) => d.s === WHO && d.p === 'at');
    expect(r.same).toBe(false);
    // It is the first step onto the boards: where one ford holds, the other lets go.
    const v = stand(town(), { cast: [you] }); let fell = 0;
    for (const e of act(v.sim, { do: 'go', to: 'tower' })) if (e.kind === 'fell' && e.who === WHO && fell === 0) fell = e.tick;
    expect(fell).toBeGreaterThan(0);
    expect(r.partsAt).toBe(fell);
    expect(here && here.here !== here.there).toBe(true);
  });
  it('and so does a place left to its own people, with one thing more said', () => {
    const { store, u } = tell(town()), nothing = trial(store, u, [], 'ford', 900), more = trial(store, u, [{ op: 'say', s: 'oss', p: 'wants', o: { that: ['lamp', 'state', 'out'], says: 'Let it rest.', strength: 7 }, m: 'Hypothetical' }], 'ford', 900);
    expect([nothing.partsAt, nothing.control === nothing.tried]).toEqual([null, true]);
    expect(more.partsAt).not.toBeNull();
    expect(more.tried).not.toBe(more.control);
    expect(store.commits.size).toBe(2);
  });
});

describe('a word is worth something', () => {
  const near = (d: Dials = {}): Stood => { const w = stand(town(d), { cast: [you] }); act(w.sim, { do: 'go', to: [-9000, 0] }); return w; };
  it('because there are only so many of them', () => {
    const { sim } = near({ word: 1 }), vouch = (on: Id): SimEvent | undefined => mine(act(sim, { do: 'deed', deed: 'vouch', on }), 'did', 'refused')[0];
    expect(vouch('bridge')?.kind).toBe('did');
    const no = vouch('bel');
    expect(no?.kind).toBe('refused');
    expect(no?.text).toContain('the low bridge');
    expect(no?.text).toContain('Take your name off');
    expect(mine(act(sim, { do: 'deed', deed: 'unvouch', on: 'bridge' }), 'did')).toHaveLength(1);
    expect(now(sim, 'bridge', 'vouched')).toEqual([ref('oss')]);
    expect(vouch('bel')?.kind).toBe('did');
    // Where words are free, nobody has to choose.
    const free = near({ word: 0 }).sim;
    for (const on of ['bridge', 'bel', 'oss', 'lamp']) expect(mine(act(free, { do: 'deed', deed: 'vouch', on }), 'did')).toHaveLength(1);
  });
  it('because enough of them hold a bridge up', () => {
    const one = near().sim, fell = mine(act(one, { do: 'go', to: 'tower' }), 'fell');
    expect(fell).toHaveLength(1);
    expect(fell[0]?.text).toContain('has 1 name of 2');
    expect(fell[0]?.text).toContain('Stand behind it yourself, or ask somebody to');
    // Whoever has been let go of has that behind them, so a story can ask it of them.
    expect(one.state.did[WHO]).toContain('fell:bridge');
    const two = near().sim;
    act(two, { do: 'deed', deed: 'vouch', on: 'bridge' });
    expect(mine(act(two, { do: 'go', to: 'tower' }), 'fell')).toEqual([]);
    expect(being(two).x).toBeGreaterThan(18_000);
    // Taken back while somebody stands on it, it lets go of them.
    act(two, { do: 'deed', deed: 'unvouch', on: 'bridge' });
    const back = act(two, { do: 'go', to: [-9000, 0] });
    expect(mine(back, 'fell', 'blocked')).toHaveLength(1);
  });
  it('because it can be asked for', () => {
    const { sim } = near(), asked = (): string => { act(sim, { do: 'go', to: 'bel' }); const o = sim.perceive(WHO).offers.find((x) => x.deed === 'ask' && x.on === 'bel'); return o ? (o.ready ? o.name : o.need ?? '') : 'not offered'; };
    expect(asked()).toContain('Give something your own name first');
    expect(mine(act(sim, { do: 'deed', deed: 'vouch', on: 'bridge' }), 'did')).toHaveLength(1);
    expect(asked()).toBe('Ask Bel to stand behind the low bridge');
    const told = mine(act(sim, { do: 'deed', deed: 'ask', on: 'bel' }), 'did', 'refused');
    expect(told.map((e) => e.kind)).toEqual(['did']);
    const after = run(sim, 1200);
    expect(now(sim, 'bridge', 'vouched')).toContainEqual(ref('bel'));
    expect(after.some((e) => e.who === 'bel' && e.kind === 'did' && e.on === 'bridge')).toBe(true);
  });
});

describe('where two accounts cannot both be so', () => {
  // The bridge is by the lane, or it is by the tower. Each has one name.
  const two = (): Said[] => [...town().filter(([s, p]) => !(s === 'bridge' && p === 'vouched')), ['bridge', 'at', [5, -14]]];
  const told = (w: Stood): { readonly key: string; readonly says: string; readonly now: boolean; readonly z: number }[] => w.place.sites.filter((s) => s.id === 'bridge' && s.side).map((s) => { const p = w.world.paradoxes.find((x) => x.id === s.side?.paradox); return { key: p?.facts[s.side?.i ?? 0] ?? '', says: s.side?.says ?? '', now: !s.side?.out, z: s.at[2] }; });
  it('each can be sworn to where it stands, in words that tell them apart', () => {
    const w = stand(two(), { cast: [you] }), sides = told(w);
    expect(sides).toHaveLength(2);
    expect(new Set(sides.map((s) => s.key)).size).toBe(2);
    act(w.sim, { do: 'go', to: [-9000, -7000] });
    const offers = w.sim.perceive(WHO).offers.filter((o) => o.on === 'bridge' && o.side);
    expect(offers.map((o) => o.side?.fact).sort()).toEqual(sides.map((s) => s.key).sort());
    expect(new Set(offers.map((o) => o.side?.says)).size).toBe(2);
    expect(offers.map((o) => o.side?.says).join(' ')).toMatch(/north.*south|south.*north/s);
  });
  it('and the one that is sworn to is the one that is said again', () => {
    for (const shown of [true, false]) {
      const w = stand(two(), { cast: [you] }), side = told(w).find((s) => s.now === shown) as ReturnType<typeof told>[number];
      const did = act(w.sim, { do: 'deed', deed: `vouch:${side.key}`, on: 'bridge' });
      expect(did.filter((e) => e.kind === 'world' && e.who === WHO).map((e) => e.world)).toEqual([{ act: 'vouch', on: 'bridge', to: side.key }]);
      const ops = project(w.sim, w.view).filter((o): o is Say => o.op === 'say' && o.s === 'bridge'), at = ops.filter((o) => o.p === 'at').map((o) => (o.o as readonly number[])[1]);
      expect(at).toEqual([Math.round(side.z / 1000)]);
      expect(ops.filter((o) => o.p === 'vouched')).toHaveLength(1);
      // Kept, and read again: the name counts for that account, and it is the one that stands.
      const c = keep(w); expect(w.store.ingest({ commits: [c], heads: [makeHead({ u: w.u, heads: [c.id], seq: 1 }, keeper)] }).refused).toEqual([]);
      expect(verifyPlay(w.store, c).result).toBe('same');
      const v = viewOf(w.store, w.u), cn = canon(w.store, v, EVEN), wd = worldOf(v, cn, { reading: readings(v, cn).best }), p = compile(wd, 'ford', v);
      expect(p.sites.find((s) => s.id === 'bridge' && !s.side?.out)?.at[2]).toBe(side.z);
      expect(wd.all('bridge', 'vouched')).toEqual([ref(WHO)]);
    }
  });
  it('and where neither has a body, a stone marks it that nobody can swear to', () => {
    const w = stand([...town(), ['flood', 'kind', 'event'], ['flood', 'name', 'the great flood'], ['flood', 'when', 40], ['flood', 'when', 60], ['flood', 'where', ref('ford')]], { cast: [you] }), stone = w.place.sites.find((s) => s.params['mark-of'] !== undefined);
    expect(stone?.name).toContain('great flood');
    if (!stone) return;
    act(w.sim, { do: 'go', to: stone.id });
    const names = w.sim.perceive(WHO).offers.filter((o) => o.on === stone.id).map((o) => o.name);
    expect(names).toContain('Settle when the great flood was');
    expect(names.some((n) => n.startsWith('Stand behind'))).toBe(false);
  });
});

describe('laws act by themselves', () => {
  it('rain puts out a lamp in the open and not one under a roof', () => {
    const { sim } = stand(town().filter(([s, p]) => !(s === 'bel' && p === 'wants'))), changed = run(sim, 605).filter((e) => e.kind === 'changed');
    expect([now(sim, 'lamp', 'state'), now(sim, 'lantern', 'state')]).toEqual([['out'], ['lit']]);
    expect(changed.map((e) => [e.tick, e.who, e.deed])).toEqual([[600, 'lamp', 'rain']]);
    // On a dry day it does nothing at all.
    const dry = stand(town().map((t): Said => (t[1] === 'weather' ? [t[0], t[1], 'clear'] : t))).sim;
    expect(run(dry, 1300).filter((e) => e.kind === 'changed')).toEqual([]);
  });
  it('and high water takes what has one name', () => {
    const law: Said[] = [['wash', 'kind', 'law'], ['wash', 'name', 'The tide takes it'], ['wash', 'each', 'high'], ['wash', 'on', [['?it', 'kind', 'site'], { atMost: ['?it', 'vouched', 1] }]], ['wash', 'does', [{ drop: ['?it', 'vouched'] }]]];
    const { sim } = stand([...town(), ...law]), changed: SimEvent[] = [];
    let top = -1, high = -1;
    for (let i = 0; i < 1200; i++) { changed.push(...sim.step().filter((e) => e.deed === 'wash')); const n = sea(sim); if (n > top) { top = n; high = sim.state.tick; } }
    expect(changed.map((e) => e.who)).toEqual(['bridge']);
    expect(Math.abs((changed[0]?.tick ?? 0) - high)).toBeLessThan(20);
    expect([now(sim, 'bridge', 'vouched'), now(sim, 'tower', 'vouched').length]).toEqual([[], 2]);
  });
  it('a thing stands for twenty tides because somebody swears to it every day, and not without them', () => {
    const wall = (sworn: boolean): Sim => stand([
      ...field(['ford', 'sea', -3], ['@world', 'tide', { rise: 1, seconds: 30 }], ...site('wall', 'the sea wall', 'wall', [0, 0]), ['wall', 'state', 'whole'], ...person('ida', 'Ida', [6, 6])),
      ...(sworn ? [['ida', 'wants', { that: ['wall', 'vouched', ref('ida')], says: 'It is a wall because I say so. I say so daily.', strength: 9 }] as Said] : []),
      ['spent', 'kind', 'law'], ['spent', 'name', 'A name is good for one tide'], ['spent', 'each', 'low'], ['spent', 'on', [['?it', 'form', 'wall'], { atLeast: ['?it', 'vouched', 1] }]], ['spent', 'does', [{ drop: ['?it', 'vouched'] }]],
      ['wash', 'kind', 'law'], ['wash', 'name', 'High water'], ['wash', 'each', 'high'], ['wash', 'on', [['?it', 'form', 'wall'], { atMost: ['?it', 'vouched', 0] }, { not: ['?it', 'state', 'gone'] }]], ['wash', 'does', [{ set: ['?it', 'state', 'gone'] }]],
    ]).sim;
    const kept = wall(true), left = wall(false), swore = run(kept, 12_000).filter((e) => e.kind === 'did' && e.who === 'ida');
    run(left, 12_000);
    expect([now(kept, 'wall', 'state'), now(left, 'wall', 'state')]).toEqual([['whole'], ['gone']]);
    expect(swore.length).toBeGreaterThanOrEqual(19);
    expect(swore.length).toBeLessThanOrEqual(21);
    expect(left.state.tick).toBe(12_000);
    expect(run(wall(false), 320).filter((e) => e.kind === 'changed').map((e) => e.tick)).toEqual([300]);
  });
});

describe('light can be slow', () => {
  const LIGHT = 100, far = 30_000;
  /** A lamp in an empty field with somebody beside it, and you well away from both. */
  const lit = (light: number, ...more: readonly Said[]): Stood => stand(field(['@world', 'light', light], ...lamp('lamp', 'the lamp', [0, -15]), ...person('oss', 'Oss', [2, -15]), ...LAMPS, ...more), { cast: [{ who: 'oss', driver: 'model' }, { ...you, at: [0, 0, far - 15_000] }] });
  it('so what is seen is what was, by as long as light took to come', () => {
    const { sim } = lit(2), look = (): readonly Val[] | undefined => sim.seen('lamp', 0, far - 15_000)?.facts['state'];
    const did = act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }, 'oss').find((e) => e.kind === 'did')?.tick ?? 0;
    expect(now(sim, 'lamp', 'state')).toEqual(['out']);
    expect(look()).toEqual(['lit']);
    let seen = 0;
    while (seen === 0 && sim.state.tick < 2000) { sim.step(); if (look()?.[0] === 'out') seen = sim.state.tick; }
    expect(Math.abs(seen - did - far / LIGHT)).toBeLessThanOrEqual(8);
    // Beside it there is no wait.
    expect(sim.seen('lamp', 0, -15_000)?.ago).toBe(0);
    expect(sim.perceive(WHO).sees.find((x) => x.id === 'lamp')?.ago).toBeGreaterThan(280);
    // Where light is quick, it is seen at once.
    const quick = lit(0).sim;
    act(quick, { do: 'deed', deed: 'snuff', on: 'lamp' }, 'oss');
    expect(quick.seen('lamp', 0, far - 15_000)?.facts['state']).toEqual(['out']);
  });
  it('and somebody who lives here is taken in by it just as you are', () => {
    const wants: Said = ['ida', 'wants', { that: ['lamp', 'state', 'lit'], says: 'I read by it.', strength: 9 }], ida = person('ida', 'Ida', [0, 15]);
    /** Ticks from the lamp going out to her setting out to light it. */
    const stirs = (light: number): number => { const { sim } = lit(light, ...ida, wants); const at = act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }, 'oss').find((e) => e.kind === 'did')?.tick ?? 0; for (let i = 0; i < 900; i++) { sim.step(); if (being(sim, 'ida').on === 'lamp') return sim.state.tick - at; } return -1; };
    expect(stirs(0)).toBeLessThan(60);
    expect(stirs(2)).toBeGreaterThan(220);
    // Lit again at once, it is still dark from where she is, and she goes anyway.
    const { sim } = lit(2, ...ida, wants);
    act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }, 'oss');
    run(sim, 200); act(sim, { do: 'deed', deed: 'light', on: 'lamp' }, 'oss');
    let fooled = false;
    for (let i = 0; i < 400; i++) { sim.step(); if (being(sim, 'ida').on === 'lamp' && now(sim, 'lamp', 'state')[0] === 'lit') fooled = true; }
    expect(fooled).toBe(true);
  });
  it('and a walker who outruns their own light sees themself come after', () => {
    const { sim } = lit(2);
    run(sim, 20); expect(sim.late(WHO)).toBeNull();
    // Below the speed of light for a while, then above it, then still: the slow part of the way is what comes last.
    run(sim, 150, { do: 'walk', x: 0, z: -40 }); expect(sim.late(WHO)).toBeNull();
    run(sim, 60, { do: 'walk', x: 0, z: -100 });
    const ages: number[] = [], back: number[] = [];
    sim.step([[WHO, { do: 'stop' }]]);
    for (let i = 0; i < 400; i++) { const l = sim.late(WHO); if (!l) break; ages.push(l.ago); back.push(l.z - being(sim).z); sim.step(); }
    expect(ages.length).toBeGreaterThan(20);
    expect(ages.every((a, i) => i < 12 || a <= (ages[i - 1] ?? 0))).toBe(true);
    expect((ages[ages.length - 1] ?? 0) * 3).toBeLessThan((ages[0] ?? 0) * 2);
    expect(back.every((m) => m > 0)).toBe(true);
    expect(sim.late(WHO)).toBeNull();
    const quick = lit(0).sim; run(quick, 100, { do: 'go', to: [0, -14_000] });
    expect(quick.late(WHO)).toBeNull();
  });
  it('and a run made again from its record looks the same from everywhere', () => {
    const a = lit(2), b = lit(2);
    tryAll(a.sim, 1500, 9);
    const at = new Map<number, (readonly [Id, Intent])[]>();
    for (const [t, who, i] of a.sim.log) at.set(t, [...(at.get(t) ?? []), [who, i]]);
    for (let t = 0; t < 1500; t++) b.sim.step(at.get(t));
    let aged = 0;
    for (const id of ['oss', 'lamp', WHO]) for (let x = -30_000; x <= 30_000; x += 10_000) for (let z = -30_000; z <= 30_000; z += 10_000) { const p = a.sim.seen(id, x, z); expect(b.sim.seen(id, x, z)).toEqual(p); if ((p?.ago ?? 0) > 0) aged++; }
    expect(aged).toBeGreaterThan(100);
    // Only what light can still be carrying is kept.
    const kept = JSON.stringify(a.sim.state).length;
    run(a.sim, 3000);
    expect(JSON.stringify(a.sim.state).length).toBeLessThan(kept * 2);
  });
});

describe('walking', () => {
  const start = (x: number, z: number): CastMember => ({ ...you, at: [x, 0, z] });
  const walk = (s: Sim, ticks: number, x: number, z: number): { readonly step: number[]; readonly path: (readonly [number, number])[] } => {
    const step: number[] = [], path: (readonly [number, number])[] = [];
    s.step([[WHO, { do: 'walk', x, z }]]);
    for (let i = 0; i < ticks; i++) { const b = being(s), a = [b.x, b.z] as const; s.step(); step.push(Math.round(Math.sqrt((b.x - a[0]) ** 2 + (b.z - a[1]) ** 2))); path.push([b.x, b.z]); }
    return { step, path };
  };
  it('gathers speed and loses it, and turns no faster than a body can', () => {
    const { sim } = stand(field(), { cast: [start(0, 12_000)] }), up = walk(sim, 12, 0, -100).step, most = Math.max(...up);
    expect([...up].sort((a, b) => a - b)).toEqual(up);
    expect(up[0]).toBeLessThan(most / 2);
    expect(up[8]).toBe(most);
    let last = being(sim).turn, spun = 0;
    sim.step([[WHO, { do: 'walk', x: 0, z: 100 }]]);
    for (let i = 0; i < 20; i++) { sim.step(); const t = being(sim).turn; spun = Math.max(spun, Math.abs(((t - last + 1536) & 1023) - 512)); last = t; }
    expect(last).toBe(512);
    expect(spun).toBeLessThan(128);
    sim.step([[WHO, { do: 'stop' }]]);
    let ticks = 0; while (being(sim).act !== 'still' && ticks < 40) { sim.step(); ticks++; }
    expect(ticks).toBeGreaterThan(1);
    expect(ticks).toBeLessThan(9);
  });
  it('goes along a wall whichever way the wall runs, and never catches on it', () => {
    let tried = 0;
    for (let turn = 0; turn < 180; turn += 15) {
      const { sim } = stand(field(...site('wall', 'the wall', 'wall', [0, 0]), ['wall', 'size', [30, 3, 1]], ['wall', 'turn', turn]), { cast: [start(0, 9000)] });
      // How far off square the push meets the face, in degrees.
      const off = Math.min(turn, 180 - turn);
      const { step, path } = walk(sim, 130, 0, -100), met = step.slice(60, 100);
      if (off < 10) { expect(met.reduce((a, b) => a + b, 0) / met.length).toBeLessThan(20); continue; }
      if (off > 75) continue;
      tried++;
      expect([turn, met.filter((n) => n < 5).length]).toEqual([turn, 0]);
      let back = 0; for (let i = 62; i < 100; i++) { const a = path[i - 2] as readonly [number, number], b = path[i - 1] as readonly [number, number], c = path[i] as readonly [number, number]; if ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) back++; }
      expect([turn, back]).toEqual([turn, 0]);
    }
    expect(tried).toBeGreaterThanOrEqual(8);
  });
  it('keeps to the boards of a bridge when pushed at a slant, and does not walk off the side', () => {
    for (const turn of [90, 115]) for (const off of [-30, -12, 0, 12, 30]) {
      const { sim } = stand([...town({ firm: 0 }).filter(([s, p]) => !(s === 'bridge' && p === 'turn')), ['bridge', 'turn', turn]], { cast: [start(5000, 0)] });
      // Along the boards is east, or east by south; pushed off that by so many hundredths.
      const [ax, az] = turn === 90 ? [100, 0] : [91, 42], { step } = walk(sim, 44, Math.round(ax - (off * az) / 100), Math.round(az + (off * ax) / 100)), met = step.slice(12);
      expect([turn, off, met.filter((n) => n < 60).length]).toEqual([turn, off, 0]);
      expect(being(sim).act).toBe('walk');
      expect(being(sim).y).toBeGreaterThan(2000);
    }
  });
  it('gets to everything there is a way to, without standing still on the way', () => {
    const { sim, place } = stand(town({ firm: 1 }), { cast: [you] }); let there = 0, held = 0, ticks = 0;
    for (let round = 0; round < 3; round++) for (const s of place.sites) {
      const events = sim.step([[WHO, { do: 'go', to: s.id }]]);
      for (let i = 0; i < 1500 && being(sim).act !== 'still'; i++) { const b = being(sim), a = [b.x, b.z]; events.push(...sim.step()); ticks++; if (b.act === 'walk' && b.x === a[0] && b.z === a[1]) held++; }
      for (const e of mine(events, 'arrived')) { there++; expect(e.on).toBe(s.id); }
      expect(mine(events, 'blocked').map((e) => e.text).filter((t) => t?.includes('in the way'))).toEqual([]);
    }
    expect(there).toBe(place.sites.length * 3);
    expect(ticks).toBeGreaterThan(1000);
    expect(held).toBeLessThan(ticks / 100);
  });
  it('finds another way when the first one closes, and gives up with a reason when there is none', () => {
    // A wall nobody has sworn to is not in anybody's way. Halfway there, somebody swears to it.
    const said = field(['@world', 'firm', 1], ...site('wall', 'the wall', 'wall', [0, 0]), ['wall', 'size', [16, 3, 1]], ...person('oss', 'Oss', [6, 2])).filter(([s, p, o]) => !(s === '@world' && p === 'firm' && o === 0));
    const go = (sworn: boolean): { readonly wide: number; readonly events: SimEvent[]; readonly end: SimBeing } => {
      const { sim } = stand(said, { cast: [{ who: 'oss', driver: 'model' }, start(0, 12_000)] }), events: SimEvent[] = []; let wide = 0;
      events.push(...sim.step([[WHO, { do: 'go', to: [0, -12_000] }], ...(sworn ? [['oss', { do: 'deed', deed: 'vouch', on: 'wall' }] as const] : [])]));
      for (let i = 0; i < 600 && being(sim).act !== 'still'; i++) { events.push(...sim.step()); wide = Math.max(wide, Math.abs(being(sim).x)); }
      return { wide, events, end: being(sim) };
    };
    const through = go(false), round = go(true);
    expect(through.wide).toBeLessThan(500);
    expect(round.wide).toBeGreaterThan(8000);
    for (const w of [through, round]) { expect(mine(w.events, 'arrived')).toHaveLength(1); expect([w.end.x, w.end.z]).toEqual([0, -12_000]); }
    const dry = stand(town().filter(([s]) => s !== 'bridge'), { cast: [you] }).sim, no = mine(act(dry, { do: 'go', to: 'tower' }), 'blocked', 'refused');
    expect(no).toHaveLength(1);
    expect(no[0]?.text).toMatch(/no way to the tower on foot\. Look for a bridge/);
    expect(mine(act(dry, { do: 'go', to: [900_000, 0] }), 'blocked', 'refused')[0]?.text).toContain('past the edge');
  });
  it('and wherever anybody falls, they get up on open ground that holds them', () => {
    let falls = 0, ups = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { sim, place } = stand(town(), { cast: [{ ...you, at: [-9000, 0, 0] }] }); let up = 0;
      for (let i = 0; i < 3000; i++) {
        const b = being(sim), rests = b.act === 'fallen' || up > 0, was = b.act, w = rests ? undefined : wander(sim, seed);
        const events = mine(sim.step(rests ? [[WHO, { do: 'stop' }]] : w ? [[WHO, w]] : i % 40 === 0 ? [[WHO, { do: 'walk', x: 100, z: 10 }]] : undefined), 'fell');
        // Two seconds on its feet without being asked to go anywhere: what it stands on holds.
        expect([sim.state.tick, up > 0 && events.length > 0]).toEqual([sim.state.tick, false]);
        for (const e of events) { falls++; expect(e.text).toMatch(/\. .+\./); }
        if (up > 0) up--;
        if (was === 'fallen' && being(sim).act !== 'fallen') { ups++; up = 40; expect(cellAt(place.ground, b.x, b.z)).not.toBe(-1); expect(open(place.ground, b.x, b.z, sea(sim), () => true)).toBe(true); }
      }
    }
    expect(falls).toBeGreaterThan(20);
    expect(falls - ups).toBeLessThanOrEqual(4);
  });
});

describe('what is told', () => {
  it('tells what somebody says from what can be seen of what they did', () => {
    const { sim } = stand([...town().filter(([s, p]) => !(p === 'wants' || (s === 'snuff' && p === 'does'))), ['snuff', 'does', [{ set: ['?it', 'state', 'out'] }, { say: 'It is dark.' }]], ['bel', 'tells', 'I heard that.']], { cast: [you] });
    act(sim, { do: 'go', to: 'lamp' }); const all = [...act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }), ...act(sim, { do: 'deed', deed: 'talk', on: 'bel' })];
    expect(all.filter((e) => ['It is dark.', 'I heard that.'].includes(e.text ?? '')).map((e) => [e.text, e.who, narrated(e)])).toEqual([['It is dark.', WHO, true], ['I heard that.', 'bel', false]]);
  });
});
describe('what is offered', () => {
  it('keeps its order while nothing changes, with what can be done before what cannot', () => {
    const { sim } = stand(town().filter(([s, p]) => p !== 'lives' && !(s === 'rain')), { cast: [you] });
    act(sim, { do: 'go', to: 'lamp' });
    const first = sim.perceive(WHO).offers; let other = 0;
    for (let i = 0; i < 200; i++) { sim.step(); if (JSON.stringify(sim.perceive(WHO).offers) !== JSON.stringify(first)) other++; }
    expect(first.length).toBeGreaterThan(3);
    expect(other).toBe(0);
    expect(first[0]).toMatchObject({ deed: 'snuff', on: 'lamp', ready: true });
    // Two offers that read the same would be one button twice.
    expect(new Set(first.map((o) => o.name)).size).toBe(first.length);
  });
  it('and every no says what is missing and what to do', () => {
    const said: string[] = [];
    for (const seed of [11, 12, 13]) {
      const { sim } = stand(town({ word: 1 }), { cast: [you] });
      for (let i = 0; i < 1500; i++) { const w = wander(sim, seed); for (const e of mine(sim.step(w ? [[WHO, w]] : i % 97 === 0 ? [[WHO, { do: 'deed', deed: ['snuff', 'light', 'take', 'put', 'nothing-like-it', 'unvouch'][i % 6] as string, on: ['oss', 'tower', 'lamp', 'nobody'][i % 4] as string }]] : undefined), 'refused', 'blocked')) said.push(e.text ?? ''); for (const o of i % 50 === 0 ? sim.perceive(WHO).offers : []) if (!o.ready) said.push(o.need ?? ''); }
    }
    const all = [...new Set(said)];
    expect(all.length).toBeGreaterThan(5);
    for (const t of all) { expect(t).toMatch(/^[A-Z"].*[.!?]"?$/s); expect(t.length).toBeGreaterThan(20); expect(t).not.toMatch(/undefined|null|\?it|\?me|\[object/); }
  });
  it('a debt is named before it is taken on and once it has been, also where the deed has words of its own', () => {
    const { sim } = stand([...town().filter(([s, p]) => !(p === 'wants' || (s === 'snuff' && p === 'does'))), ['snuff', 'does', [{ set: ['?it', 'state', 'out'] }, { set: ['?me', 'owes', { ref: 'bel', as: 'a dark night' }] }, { say: 'It is dark.' }]], ['bel', 'pronoun', 'she']], { cast: [you] });
    act(sim, { do: 'go', to: 'lamp' }); expect(sim.perceive(WHO).offers.find((o) => o.deed === 'snuff')?.why).toMatch(/You will owe Bel a dark night\.$/);
    const all = act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }).filter((e) => e.who === WHO).map((e) => e.text); expect(all).toContain('It is dark.'); expect(all.join(' ')).toMatch(/Now you owe Bel a dark night\./);
    act(sim, { do: 'go', to: 'bel' }); expect(sim.perceive(WHO).offers.find((o) => o.deed === 'talk' && o.on === 'bel')?.why).toMatch(/^She says what she /);
  });
  it('and what was done is told with the whole name of the thing, once', () => {
    for (const [called, told] of [['Trim the lamp', 'Done: trim the orange lamp.'], ['Trim the wick', 'Done: trim the wick (the orange lamp).'], ['Light it', 'Done: light the orange lamp.']] as const) {
      const { sim } = stand(field(...lamp('lamp', 'the orange lamp', [14, -4], 'out'), ...LAMPS, ['light', 'costless-because', 'It is only a match.'], ['light', 'name', called]).filter((x) => x[0] !== 'light' || x[1] !== 'name' || x[2] === called), { cast: [you] });
      act(sim, { do: 'go', to: [13, -5] }); expect(mine(act(sim, { do: 'deed', deed: 'light', on: 'lamp' }), 'did').map((e) => e.text)).toContain(told);
    }
  });
  it('where the sea has shut the one way there is but a deck without names, it is the sea one waits for', () => {
    const { sim } = stand([...town({ firm: 5 }).map((x): Said => (x[0] === 'ford' && x[1] === 'sea' ? ['ford', 'sea', 0] : x)), ['tale', 'kind', 'thread'], ['tale', 'name', 'A tale'], ['tale', 'first', true], ['tale', 'step', [{ text: 'Look closely at the tower.', done: ['?me', 'did', 'look:tower'], at: ref('tower') }]]], { cast: [you] });
    expect(sim.perceive(WHO).next?.how).toBe('go'); run(sim, 600); const n = sim.perceive(WHO).next; expect([n?.how, n?.note]).toEqual(['wait', 'The water is over the way there, and the low bridge has not the names to bear you. It goes out again.']);
    run(sim, n?.ticks ?? 0); expect(sim.perceive(WHO).next?.how).toBe('go');
  });
  it('a wish is said as whoever has it would say it, and words of their own are left alone', () => {
    expect(aloud('To be owed nothing by anybody.')).toBe('I want to be owed nothing by anybody.');
    for (const own of ['To you it is a lamp.', 'To the well, and quickly.', 'I cannot sleep in the dark.', 'To Oss I said nothing.']) expect(aloud(own)).toBe(own);
  });
  it('people say what is so now, and not what was', () => {
    const { sim } = stand(town().filter(([s, p]) => !(s === 'bel' && p === 'wants')), { cast: [you] }), talk = (): string => { const e = act(sim, { do: 'deed', deed: 'talk', on: 'oss' }); return e.filter((x) => x.kind === 'said' && x.who === 'oss').map((x) => x.text).join(' '); };
    expect(talk()).toContain('Mind the bridge.');
    act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' });
    expect(`${talk()} ${talk()}`).toContain('The lamp is out!');
  });
});

describe('a thread', () => {
  const told: Said[] = [
    ['tale', 'kind', 'thread'], ['tale', 'name', 'Oil for the night'], ['tale', 'first', true],
    ['tale', 'step', [{ text: 'Go and stand by the lamp', at: [-13, 5], done: { near: ['?me', 'lamp', 3] } }, { text: 'Put it out', done: ['lamp', 'state', 'out'] }, { text: 'Tell Oss', done: ['?me', 'did', 'talk:oss'] }]],
    ['tale', 'after', [{ set: ['oss', 'mood', 'quiet'] }, { say: 'Oss sits down.' }]],
    ['stone', 'kind', 'thing'], ['stone', 'name', 'the waystone'], ['stone', 'form', 'waystone'], ['stone', 'at', [-20, 6]], ['stone', 'within', ref('ford')],
  ];
  it('goes step by step, does what it does once, and is over', () => {
    const w = stand([...town().filter(([s, p]) => s !== 'rain' && !(s === 'bel' && p === 'wants')), ...told], { cast: [you] }), { sim } = w;
    const at = (): readonly (readonly [string, boolean])[] => sim.perceive(WHO).quests.filter((q) => q.title === 'Oil for the night').flatMap((q) => q.steps.map((s) => [s.text, s.done] as const));
    expect(sim.perceive(WHO).quests[0]?.title).toBe('Oil for the night');
    expect(at().map(([, d]) => d)).toEqual([false, false, false]);
    const events = [...act(sim, { do: 'go', to: 'lamp' }), ...run(sim, 25)];
    expect(at().map(([, d]) => d)).toEqual([true, false, false]);
    events.push(...act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }), ...run(sim, 25));
    expect(at().map(([, d]) => d)).toEqual([true, true, false]);
    expect(now(sim, 'oss', 'mood')).toEqual([]);
    events.push(...act(sim, { do: 'deed', deed: 'talk', on: 'oss' }), ...run(sim, 60));
    expect(events.filter((e) => e.text === 'Oss sits down.')).toHaveLength(1);
    expect(now(sim, 'oss', 'mood')).toEqual(['quiet']);
    expect(at().every(([, d]) => d)).toBe(true);
    // What it came to is kept, and the replay agrees.
    const c = keep(w); w.store.ingest({ commits: [c] });
    expect(c.ops.some((o) => o.op === 'say' && o.s === 'oss' && o.p === 'mood')).toBe(true);
    expect(verifyPlay(w.store, c).result).toBe('same');
  });
  it('and the moment held at a stone is told to whoever runs the world', () => {
    const { sim } = stand([...town(), ...told], { cast: [you] }), events = act(sim, { do: 'deed', deed: 'hold', on: 'stone' });
    expect(events.filter((e) => e.kind === 'world').map((e) => e.world)).toEqual([{ act: 'branch', on: 'stone' }]);
    expect(sim.state.did[WHO]).toContain('hold');
    // Elsewhere there is nothing to hold it by.
    expect(mine(act(sim, { do: 'deed', deed: 'hold', on: 'lamp' }), 'refused')).toHaveLength(1);
  });
});

describe('what to do next', () => {
  const next = (sim: Sim): string => { const n = sim.perceive(WHO).next; return n === undefined ? '' : `${n.how} ${n.deed ?? ''} ${n.on ?? ''}`.trim().replace(/ +/g, ' '); };
  const tale = (done: Val, more: readonly Said[] = [], from?: readonly [number, number, number]): Sim => stand([...field(...lamp('lamp', 'the lamp', [0, 0]), ['lamp', 'carried', true], ...person('bel', 'Bel', [3, 0]), ...person('oss', 'Oss', [0, 6]), ...LAMPS, ...more), ['tale', 'kind', 'thread'], ['tale', 'name', 'A tale'], ['tale', 'first', true], ['tale', 'step', [{ text: 'Do it.', done, at: [0, 0] }]]], { cast: [from ? { ...you, at: from } : you] }).sim;
  it('is what mends a refusal, and what was given away can be asked for again', () => {
    const sim = tale(['oss', 'carrying', ref('lamp')]);
    expect(next(sim)).toBe('go lamp'); act(sim, { do: 'go', to: 'lamp' }); expect(next(sim)).toBe('do take lamp'); act(sim, { do: 'deed', deed: 'take', on: 'lamp' });
    act(sim, { do: 'deed', deed: 'give:lamp', on: 'bel' }); expect(being(sim, 'bel').carries).toEqual(['lamp']);
    expect(next(sim)).toBe('do take lamp'); expect(sim.perceive(WHO).next?.label).toBe('Ask for the lamp back');
    act(sim, { do: 'deed', deed: 'take', on: 'lamp' }); expect([being(sim, 'bel').carries, being(sim).carries]).toEqual([[], ['lamp']]);
    act(sim, { do: 'go', to: 'oss' }); expect(next(sim)).toBe('do give:lamp oss');
    // Not from somebody who has a use for it.
    const kept = tale(['?me', 'carrying', ref('lamp')], [['bel', 'wants', { that: ['bel', 'carrying', ref('lamp')], says: 'I like to have it by me.', strength: 3 }]], [0, 0, 900]);
    for (const [deed, on] of [['take', 'lamp'], ['give:lamp', 'bel']] as const) act(kept, { do: 'deed', deed, on });
    expect(mine(act(kept, { do: 'deed', deed: 'take', on: 'lamp' }), 'refused').map((e) => e.text)).toEqual(['Bel wants to keep it.']);
  });
  it('is to wait for a law only when it will do what is asked for', () => {
    // At every turn of the tide the post takes on whatever the lamp is then.
    const sim = tale(['post', 'minds', 'out'], [['post', 'kind', 'thing'], ['post', 'name', 'the post'], ['post', 'form', 'post'], ['post', 'at', [1, 1]], ['post', 'within', ref('ford')],
      ['mind', 'kind', 'law'], ['mind', 'name', 'It is minded'], ['mind', 'every', 20], ['mind', 'on', [['?it', 'form', 'post']]], ['mind', 'needs-that', [['lamp', 'state', '?s']]], ['mind', 'does', [{ set: ['?it', 'minds', '?s'] }]]]);
    act(sim, { do: 'go', to: 'lamp' }); expect(next(sim)).toBe('do snuff lamp'); act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }); expect(next(sim)).toBe('wait');
    const n = sim.perceive(WHO).next?.ticks ?? 0; expect(n).toBeGreaterThan(0); run(sim, n + 1); expect(now(sim, 'post', 'minds')).toEqual(['out']);
  });
  it('and to make a law take away one thing, that thing is seen to, and not another like it', () => {
    const sim = tale({ not: ['oss', 'knows-of', ref('lamp')] }, [...lamp('dark', 'the dark lamp', [4, 4], 'out'), ['oss', 'knows-of', ref('lamp')],
      ['stale', 'kind', 'law'], ['stale', 'name', 'It is no longer news'], ['stale', 'every', 20], ['stale', 'on', [['?it', 'kind', 'person'], ['?it', 'knows-of', '?x']]], ['stale', 'needs-that', [['?x', 'form', 'lamp'], ['?x', 'state', 'out']]], ['stale', 'does', [{ drop: ['?it', 'knows-of', '?x'] }]]]);
    act(sim, { do: 'go', to: 'lamp' }); expect(next(sim)).toBe('do snuff lamp'); act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }); run(sim, (sim.perceive(WHO).next?.ticks ?? 0) + 1); expect(now(sim, 'oss', 'knows-of')).toEqual([]);
  });
  it('never goes round between two who want opposite things, or stays with somebody nobody can help', () => {
    const wants = (who: Id, state: string, strength: number): Said => [who, 'wants', { that: ['lamp', 'state', state], says: `I would like it ${state}.`, strength }];
    const { sim } = stand(field(...lamp('lamp', 'the lamp', [0, 0]), ...person('bel', 'Bel', [3, 0]), ...person('oss', 'Oss', [0, 6]), ...LAMPS, wants('bel', 'glad', 9), wants('bel', 'out', 5), wants('oss', 'lit', 5)), { cast: [{ ...you, at: [0, 0, 3000] }] }), asked: string[] = [], pressed: string[] = [];
    for (let i = 0; i < 60; i++) {
      const p = sim.perceive(WHO), n = p.next, q = p.quests.find((x) => !x.done); if (q?.from !== 'want' || !n) break; if (asked.at(-1) !== q.steps[0]?.text) asked.push(q.steps[0]?.text ?? '');
      if (n.how === 'do' && n.deed !== undefined) { pressed.push(`${n.deed} ${n.on ?? ''}`); act(sim, { do: 'deed', deed: n.deed, ...(n.on === undefined ? {} : { on: n.on }) }); } else if (n.how === 'go') act(sim, { do: 'go', to: n.on ?? [n.at?.[0] ?? 0, n.at?.[2] ?? 0] }); else run(sim, 40);
    }
    expect(sim.perceive(WHO).quests.filter((q) => q.from === 'want')).toEqual([]); 
    expect([asked, pressed]).toEqual([['See that the lamp is out', 'Talk to Bel', 'See that the lamp is lit'], ['snuff lamp', 'talk bel', 'light lamp']]);
  });
  it('and is no deed that would undo, with what it brings, something else that is asked for', () => {
    // An ash that answers twice. The third time there is only a hum in it, and with that the story would be over.
    const sim = tale([['?r', 'state', 'back'], { not: ['?r', 'comes-from', 'hum'] }], [['ash', 'kind', 'thing'], ['ash', 'name', 'the ash'], ['ash', 'form', 'post'], ['ash', 'at', [0, 1]], ['ash', 'within', ref('ford')], ['ash', 'holds', 'word'], ['word', 'then', 'hum'],
      ['call', 'kind', 'deed'], ['call', 'name', 'Ask the ash'], ['call', 'costless-because', 'It is only ash.'], ['call', 'on', [['?it', 'holds', '?t']]], ['call', 'does', [{ make: { id: 'echo', kind: 'thing', form: 'tool', name: 'what came back' } }, { set: ['?made', 'state', 'back'] }, { set: ['?made', 'comes-from', '?t'] }]]], [0, 0, 1500]);
    expect(next(sim)).toBe('do call ash'); sim.state.facts['ash'] = { ...sim.state.facts['ash'], holds: ['hum'] }; const n = sim.perceive(WHO).next; expect([n?.how, n?.deed]).toEqual(['none', undefined]); expect(n?.note).toBe('“Ask the ash” would not bring back what is wanted any more.');
  });
  it('and is to ask whoever one stands beside, before one walks to another, and nobody whose name does not count', () => {
    const people = [...person('nan', 'Nan', [-9, 3]), ...person('kit', 'Kit', [-9, 0]), ['nan', 'state', 'unmet']] as const, all = town({ firm: 3 }).filter(([s, p]) => !(s === 'bel' && p === 'wants') && s !== 'rain');
    const { sim } = stand([...all, ...people, ['tale', 'kind', 'thread'], ['tale', 'name', 'A tale'], ['tale', 'first', true], ['tale', 'step', [{ text: 'Get it its names.', done: { atLeast: ['bridge', 'vouched', 3] }, at: [-17, 2] }]]], { cast: [{ ...you, at: [-10_000, 0, 1000] }] });
    expect(next(sim)).toBe('do vouch bridge'); act(sim, { do: 'deed', deed: 'vouch', on: 'bridge' }); act(sim, { do: 'go', to: 'kit' }); expect(next(sim)).toBe('do ask kit');
  });
  it('says of a light that walks when it will be there, and not when it next takes a step', () => {
    const { sim } = stand(field(...lamp('lamp', 'the lamp', [0, 0]), ['lamp', 'to-go', 40], ['gets', 'kind', 'law'], ['gets', 'name', 'Light gets there'], ['gets', 'every', 3], ['gets', 'on', [['?it', 'kind', 'thing'], { atLeast: ['?it', 'to-go', 1] }]], ['gets', 'does', [{ add: ['?it', 'to-go', -3] }]]), { cast: [you] });
    const soon = (): number => sim.perceive(WHO).soon.find((x) => x.name === 'Light gets there')?.ticks ?? 0, first = soon(); run(sim, 100); expect(soon()).toBe(first - 100); run(sim, first - 101); expect(now(sim, 'lamp', 'to-go')[0]).toBeGreaterThan(0); run(sim, 1); expect(now(sim, 'lamp', 'to-go')[0]).toBeLessThanOrEqual(0); expect(soon()).toBe(0);
  });
  it('says what is in the way, where nothing brings it about', () => { const sim = tale(['lamp', 'state', 'glad']); act(sim, { do: 'go', to: 'lamp' }); const n = sim.perceive(WHO).next; expect(n?.how).toBe('none'); expect(n?.note.length).toBeGreaterThan(5); });
  it('why something is not to be found: nothing goes by that, it is not there yet, it is over, or it is somewhere else, and where', () => {
    const told = field(['@world', 'now', 5], ...LAMPS, ...lamp('lamp', 'the lamp', [-5, 0]), ['lamp', 'built', 12], ...lamp('old', 'the old lamp', [-5, 3]), ['old', 'fell', 3], ['yard', 'kind', 'place'], ['yard', 'name', 'The Yard'], ['ford', 'leads', { to: ref('yard'), at: [0, 14], name: 'Down to the Yard' }], ...lamp('oven', 'the oven', [2, 2]).map((x): Said => (x[1] === 'within' ? ['oven', 'within', ref('yard')] : x)));
    const { sim } = stand(told, { cast: [you] }), why = (on: Id, i: Intent = { do: 'go', to: on }): string => mine(act(sim, i), 'refused', 'blocked').map((e) => e.text).join(' ');
    expect(why('nobody')).toBe('Nothing here goes by nobody. Choose something you see.'); expect(why('lamp')).toContain('The lamp is not made until 12, and it is the year 5 here.'); expect(why('old')).toContain('The old lamp came to an end in 3, and it is the year 5 here.');
    for (const i of [{ do: 'go', to: 'oven' }, { do: 'look', on: 'oven' }, { do: 'deed', deed: 'snuff', on: 'oven' }] as const) expect(why('oven', i)).toBe('The oven is in the Yard, and not here. Take the way out that is called “Down to the Yard”.');
    // Where nobody has said what year it is, no year is later than the present.
    const undated = stand([...told.filter(([, p]) => p !== 'now'), ...person('tess', 'Old Tessaly', [3, 3]), ['tess', 'born', 912], ['tess', 'died', 950]]).place;
    expect(undated.sites.map((x) => x.id)).toEqual(expect.arrayContaining(['lamp', 'old'])); expect(undated.beings.map((x) => x.id), 'nor is anybody dead yet').toContain('tess');
  });
});

describe('the hour', () => {
  it('can be moved on by a deed, or set, and whoever sleeps by it is not to be talked to', () => {
    const deed = (id: Id, e: Val): Said[] => [[id, 'kind', 'deed'], [id, 'name', id], [id, 'costless-because', 'It is only a clock.'], [id, 'does', [e]]];
    const { sim } = stand([...field(...person('bel', 'Bel', [2, 10])), ['@world', 'day', 240], ['ford', 'hour', 8], ...deed('later', { add: ['?place', 'hour', 5] }), ...deed('strike', { set: ['?place', 'hour', 23] }), ['bel', 'state', 'asleep']], { cast: [you] });
    const at = (): number => Math.round(sim.hourAt() * 24 / 100) / 10; expect(at()).toBe(8); act(sim, { do: 'deed', deed: 'later' }); expect(at()).toBeCloseTo(13, 0); act(sim, { do: 'deed', deed: 'strike' }); expect(at()).toBeCloseTo(23, 0); act(sim, { do: 'deed', deed: 'later' }); expect(at()).toBeCloseTo(4, 0);
    expect(mine(act(sim, { do: 'deed', deed: 'talk', on: 'bel' }), 'refused').map((e) => e.text)).toEqual(['Bel is asleep.']);
  });
});

describe('a thread that goes further than here', () => {
  const FAR: Said[] = [
    ['up', 'kind', 'place'], ['up', 'name', 'The Upland'], ['up', 'span', 60], ['up', 'start', [0, 0]], ['up', 'leads', { to: ref('ford'), at: [0, 25], name: 'Down to the field' }],
    ['ford', 'leads', { to: ref('up'), at: [30, 0], name: 'Up to the Upland.' }], ['top', 'kind', 'place'], ['top', 'name', 'The Top'], ['top', 'span', 60], ['top', 'start', [0, 0]], ['up', 'leads', { to: ref('top'), at: [-20, 0], name: 'On to the Top' }],
    ['bell', 'kind', 'thing'], ['bell', 'name', 'the bell'], ['bell', 'form', 'tool'], ['bell', 'within', ref('top')], ['bell', 'at', [7, 7]],
    ['tale', 'kind', 'thread'], ['tale', 'name', 'The bell'], ['tale', 'first', true],
  ];
  it('is pointed at by the way there, and never by where it stands in the other place', () => {
    const told: Said[] = [...field(...lamp('lamp', 'the lamp', [-5, 0])), ...FAR, ['tale', 'step', [{ text: 'Put the lamp out', done: ['lamp', 'state', 'out'] }, { text: 'Look closely at the bell', done: ['?me', 'did', 'look:bell'], at: ref('bell') }, { text: 'Sit down', done: ['?me', 'did', 'sit'] }, { text: 'Stand at the door', done: ['?me', 'did', 'stood'], at: ref('nowhere') }]]];
    const seen = (at: Id): readonly (readonly [string, readonly number[] | undefined])[] => stand(told, { cast: [you] }, at).sim.perceive(WHO).quests.filter((q) => q.title === 'The bell').flatMap((q) => q.steps.map((x) => [x.text, x.at && [x.at[0], x.at[2]]] as const));
    // Two places away, by the way out that goes there. What names nothing is done where the step before it was.
    expect(seen('ford').map(([, a]) => a)).toEqual([[-5000, 0], [30_000, 0], [30_000, 0], [30_000, 0]].map((x) => x.map((v) => expect.closeTo(v, -3))));
    expect(seen('ford').map(([t]) => t)).toEqual(['Put the lamp out', 'Up to the Upland. Look closely at the bell', 'Up to the Upland. Sit down', 'Up to the Upland. Stand at the door']);
    expect(seen('up').map(([t]) => t)).toEqual(['Down to the field. Put the lamp out', 'On to the Top. Look closely at the bell', 'On to the Top. Sit down', 'On to the Top. Stand at the door']);
    // The way out is offered in words that can be said, whatever it was named.
    const named = (name: string): string | undefined => stand([...field(), ...FAR.filter(([a, p]) => !(a === 'ford' && p === 'leads')), ['ford', 'leads', { to: ref('up'), at: [0, 14], name }]], { cast: [you] }).sim.perceive(WHO).offers.find((o) => o.deed === 'cross')?.name;
    expect(['East to the Upland', 'Up the hill', 'The boat to the Upland', 'North Gate'].map(named)).toEqual(['Go east to the Upland', 'Go up the hill', 'Go to the boat to the Upland', 'Go to North Gate']);
    expect(seen('top')[1]).toEqual(['Look closely at the bell', [expect.closeTo(7000, -3), expect.closeTo(7000, -3)]]);
  });
  it('and a step can come undone, and a thread that was lost is open again where what lost it has not happened', () => {
    const { sim } = stand([...field(...lamp('lamp', 'the lamp', [-5, 0]), ...LAMPS), ['tale', 'kind', 'thread'], ['tale', 'name', 'The dark'], ['tale', 'first', true],
      ['tale', 'step', [{ text: 'Put it out', done: ['lamp', 'state', 'out'], undone: ['lamp', 'state', 'lit'] }, { text: 'Look at it', done: ['?me', 'did', 'look:lamp'] }, { text: 'Never', done: ['?me', 'did', 'never'] }]],
      ['tale', 'lost', { when: ['?me', 'carrying', ref('lamp')], says: 'It is gone.' }], ['lamp', 'carried', true]], { cast: [you] });
    const at = (): readonly boolean[] => sim.perceive(WHO).quests.filter((q) => q.title === 'The dark').flatMap((q) => q.steps.map((x) => x.done)), lost = (): boolean => (sim.state.did[WHO] ?? []).includes('tale/lost');
    act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' }); run(sim, 5); expect(at()).toEqual([true, false, false]);
    act(sim, { do: 'deed', deed: 'look', on: 'lamp' }); act(sim, { do: 'deed', deed: 'light', on: 'lamp' }); run(sim, 5); expect(at(), 'what does not come undone stays done').toEqual([false, true, false]);
    act(sim, { do: 'deed', deed: 'take', on: 'lamp' }); run(sim, 5); expect(lost()).toBe(true); act(sim, { do: 'deed', deed: 'put', on: 'lamp' }); run(sim, 5); expect(lost()).toBe(false);
  });
  // What is called back falls to ash of itself, and what is left on the wall says how often it can be asked.
  const ASH: Said[] = [['shade', 'kind', 'thing'], ['shade', 'name', 'the shade'], ['shade', 'form', 'tool'], ['shade', 'within', ref('ford')], ['shade', 'at', [3, 0]], ['shade', 'state', 'returned'], ['shade', 'seconds-left', 5], ...lamp('lamp', 'the lamp', [-5, 0]), ['lamp', 'left', 2], ...LAMPS,
    ['count', 'kind', 'law'], ['count', 'name', 'Five seconds'], ['count', 'every', 1], ['count', 'on', [['?it', 'state', 'returned'], { atLeast: ['?it', 'seconds-left', 1] }]], ['count', 'does', [{ add: ['?it', 'seconds-left', -1] }]],
    ['ash', 'kind', 'law'], ['ash', 'name', 'Back into ash'], ['ash', 'every', 1], ['ash', 'on', [['?it', 'state', 'returned'], { atMost: ['?it', 'seconds-left', 0] }]], ['ash', 'does', [{ set: ['?it', 'state', 'fallen'] }]]];
  it('and what has to be done in time is counted down, by the name of what is coming, until it is done or can no longer matter', () => {
    const told = (undone: Val): Sim => stand([...field(...ASH), ['tale', 'kind', 'thread'], ['tale', 'name', 'Quick'], ['tale', 'first', true], ['tale', 'step', [
      { text: 'Call it back.', done: ['?r', 'state', 'returned'], undone, gone: [{ when: ['lamp', 'left', 3], text: 'Never said.' }, { when: ['lamp', 'left', 2], text: 'It fell to ash. You may ask twice more.' }, 'It fell to ash.'] }, { text: 'Never', done: ['?me', 'did', 'never'] }]]], { cast: [you] }).sim;
    const sim = told([{ not: ['?r', 'state', 'returned'] }]); run(sim, 10); const first = sim.perceive(WHO).due; expect(first?.text).toBe('The shade: back into ash'); expect(first?.ticks).toBeGreaterThan(60); run(sim, 30); expect(sim.perceive(WHO).due?.ticks).toBe((first?.ticks ?? 0) - 30);
    expect(mine(run(sim, 120), 'undone').map((e) => e.text)).toEqual(['It fell to ash. You may ask twice more.']); expect(sim.perceive(WHO).due).toBeUndefined();
    const past = told([{ not: ['?me', 'did', 'snuff:lamp'] }, { not: ['?r', 'state', 'returned'] }]); run(past, 5); expect(past.perceive(WHO).due, 'while it could still be undone').toBeDefined();
    act(past, { do: 'deed', deed: 'snuff', on: 'lamp' }); expect(now(past, 'shade', 'state')).toEqual(['returned']); expect(past.perceive(WHO).due, 'and not once it cannot').toBeUndefined();
  });
});

describe('somebody you have asked for', () => {
  it('stops and turns round when you are near, and does not when you are only passing', () => {
    // She has somewhere to be, all the time: a lamp that never stays lit.
    const told: Said[] = [...field(...person('bel', 'Bel', [0, 0])), ['bel', 'wants', { that: { near: ['bel', 'post', 2] }, says: 'I am late.', strength: 9 }], ...site('post', 'the post', 'post', [0, -34])];
    const gone = (i: Intent | undefined): { readonly walked: number; readonly near: boolean; readonly moving: string[] } => {
      const { sim } = stand(told, { cast: [{ ...you, at: [0, 0, 9000] }] }); run(sim, 60); const from = being(sim, 'bel').z; run(sim, 1, i); const until = 400; let k = 0; const moving: string[] = [];
      for (; k < until && (i === undefined || being(sim).act !== 'still'); k++) { sim.step(); moving.push(being(sim, 'bel').act); }
      const a = being(sim), b = being(sim, 'bel'); return { walked: Math.abs(b.z - from), near: Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < 4000, moving };
    };
    const asked = gone({ do: 'go', to: 'bel' }), alone = gone(undefined);
    expect(alone.walked, 'the control: left alone she goes on').toBeGreaterThan(10_000); expect(asked.near).toBe(true); expect(asked.walked).toBeLessThan(alone.walked / 2); expect(asked.moving.at(-1)).toBe('still');
  });
  // She would be off to the post the moment nobody wants anything of her.
  const LATE: Said[] = [...person('bel', 'Bel', [0, 0]), ['bel', 'tells', 'The lamp at the end of the pier was dark, and I have sworn to it, and I was alone when I saw it.'], ['bel', 'wants', { that: { near: ['bel', 'post', 2] }, strength: 9 }], ...site('post', 'the post', 'post', [0, -34])];
  const off = (s: Sim): number => { const b = being(s, 'bel'); return Math.abs(b.x) + Math.abs(b.z); };
  it('and whoever a story sends you to is there, turns to you, and waits until it is done, though not for ever', () => {
    const { sim } = stand([...field(...LATE), ['tale', 'kind', 'thread'], ['tale', 'name', 'The oath'], ['tale', 'first', true], ['tale', 'step', [{ text: 'Talk to Bel.', done: ['?me', 'did', 'talk:bel'], at: ref('bel') }, { text: 'Never', done: ['?me', 'did', 'never'] }]]], { cast: [{ ...you, at: [7000, 0, 0] }] });
    const moved: number[] = []; for (let k = 0; k < 600; k++) { sim.step(); if (being(sim, 'bel').act === 'walk') moved.push(k); }
    expect(moved, 'she stands while you make up your mind').toEqual([]); expect(Math.abs(being(sim, 'bel').turn - 256), 'and looks at you').toBeLessThan(40);
    run(sim, 4000); expect(off(sim), 'never far from where she is said to be').toBeLessThan(3500); expect(Object.keys(sim.state.tried).some((k) => k.startsWith('bel|line:since')), 'and nobody is made to stand for ever').toBe(true);
    act(sim, { do: 'deed', deed: 'talk', on: 'bel' }); run(sim, 700); expect(off(sim), 'then she has her own life again').toBeGreaterThan(20_000);
  });
  it('and whoever a story waits for to go somewhere goes, though it points at them, and stays there while it does', () => {
    const near = (who: string): Val => ({ near: [who, 'post', 4] }), lit: Val = ['lamp', 'state', 'lit'];
    const tale = (want: Val, ...steps: Val[]): Sim => stand(field(...person('bel', 'Bel', [0, -4]), ...site('post', 'the post', 'post', [14, -6]), ...lamp('lamp', 'the lamp', [14, -4], 'out'), ...LAMPS, ['light', 'costless-because', 'It is only a match.'], ['bel', 'wants', { that: want, strength: 9, says: 'I am going.' }], ['tale', 'kind', 'thread'], ['tale', 'name', 'With Bel'], ['tale', 'first', true], ['tale', 'step', steps]), { cast: [you] }).sim;
    const done = (sim: Sim, n: number): boolean => sim.perceive(WHO).quests.find((q) => q.title === 'With Bel')?.steps[n]?.done === true, at = ref('bel'), off1 = (sim: Sim): number => { const b = being(sim, 'bel'); return Math.round(Math.sqrt((b.x - 14_000) ** 2 + (b.z + 6000) ** 2)); };
    const goes = tale({ near: ['?me', 'post', 3] }, { text: 'Go with Bel to the post.', done: near('bel'), at }, { text: 'Never', done: ['?me', 'did', 'never'] }); act(goes, { do: 'go', to: 'bel' }); run(goes, 600); expect(done(goes, 0), 'she went, though you were beside her').toBe(true);
    const does = tale(lit, { text: 'Watch Bel light the lamp.', done: lit, at }, { text: 'Never', done: ['?me', 'did', 'never'] }); act(does, { do: 'go', to: 'bel' }); run(does, 600); expect(now(does, 'lamp', 'state')).toEqual(['lit']);
    const both = tale({ near: ['?me', 'post', 3] }, { text: 'Go with Bel to the post.', done: [near('bel'), near('?me')], at }); run(both, 1500); expect(off1(both), 'she waits for you there').toBeLessThan(4000); act(both, { do: 'go', to: 'post' }); expect(done(both, 0)).toBe(true);
    // Whoever is only to be talked to does not go off for anything of their own.
    const waits = tale({ near: ['?me', 'post', 3] }, { text: 'Talk to Bel.', done: ['?me', 'did', 'talk:bel'], at }, { text: 'Never', done: ['?me', 'did', 'never'] }); run(waits, 600); expect(off1(waits)).toBeGreaterThan(8000);
  });
  it('and whoever comes in looks toward what they came for', () => {
    const { sim } = stand(field(...person('bel', 'Bel', [0, 30]), ['tale', 'kind', 'thread'], ['tale', 'name', 'The oath'], ['tale', 'first', true], ['tale', 'step', [{ text: 'Talk to Bel.', done: ['?me', 'did', 'talk:bel'], at: ref('bel') }]]), { cast: [you] });
    expect(Math.abs(being(sim).turn - 512)).toBeLessThan(60);
  });
  it('and whoever speaks to you stands still until it can have been read', () => {
    const { sim } = stand(field(...LATE), { cast: [{ ...you, at: [3000, 0, 0] }] }), es = act(sim, { do: 'deed', deed: 'talk', on: 'bel' }), said = es.find((e) => e.kind === 'said' && e.who === 'bel'), from = { ...being(sim, 'bel') }, left = (said?.tick ?? 0) + (said?.hold ?? 0) - sim.state.tick;
    expect(left).toBeGreaterThan(20); run(sim, left - 1); expect([being(sim, 'bel').x, being(sim, 'bel').z]).toEqual([from.x, from.z]); run(sim, 700); expect(off(sim)).toBeGreaterThan(20_000);
  });
  it('and two who are sent to one spot stand beside each other, and can both do what they came for', () => {
    const two = visitorId(keeper.pub), { sim } = stand(field(...lamp('lamp', 'the lamp', [0, 0]), ...LAMPS, ...person('bel', 'Bel', [10, 0])), { cast: [{ ...you, at: [0, 0, 9000] }, { who: two, driver: 'model', name: 'Ben', at: [0, 0, 9000] }] });
    const apart = (): number => { const a = being(sim), b = being(sim, two); return Math.round(Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)); };
    for (const to of ['lamp', 'bel', [-6000, -6000] as const]) { sim.step([[WHO, { do: 'go', to }], [two, { do: 'go', to }]]); run(sim, 400); expect([being(sim).act, being(sim, two).act]).toEqual(['still', 'still']); expect(apart(), String(to)).toBeGreaterThanOrEqual(600); expect(apart(), String(to)).toBeLessThan(2600); }
    sim.step([[WHO, { do: 'deed', deed: 'look', on: 'lamp' }], [two, { do: 'deed', deed: 'snuff', on: 'lamp' }]]); run(sim, 400); expect(now(sim, 'lamp', 'state')).toEqual(['out']); expect(apart()).toBeGreaterThanOrEqual(600);
  });
});

describe('a name', () => {
  it('that is taken off somebody again is told of her and not of a thing', () => {
    const { sim } = stand([...town(), ...person('nan', 'Nan', [-12, 12]), ['nan', 'pronoun', 'she']], { cast: [you] }); act(sim, { do: 'go', to: 'nan' });
    const said = (deed: string): string => act(sim, { do: 'deed', deed, on: 'nan' }).filter((e) => e.kind === 'did').map((e) => e.text ?? '').join(' ');
    expect(said('vouch')).toMatch(/ She has 1 of 2 names/); expect(said('unvouch')).toMatch(/^You take your name off Nan\. She has 0 /);
  });
  it('that nobody has met is not counted, though it is written there', () => {
    const count = (state?: string): readonly [string, number] => {
      const { sim, place } = stand([...town(), ['bridge', 'vouched', ref('nan')], ...person('nan', 'Nan', [-12, 12]), ...(state === undefined ? [] : [['nan', 'state', state] as Said])], { cast: [you] }), s = place.sites.find((x) => x.id === 'bridge');
      act(sim, { do: 'go', to: [-9_000, 0] }); const said = act(sim, { do: 'deed', deed: 'vouch', on: 'bridge' }).filter((e) => e.kind === 'did').map((e) => e.text ?? '').join(' '); return [said, s?.names.length ?? 0];
    };
    expect(count()[0]).toContain('It has 3 names, and 2 are enough.'); expect(count('unmet')[0]).toContain('It has 2 of 2 names.');
    // Who asks somebody like that is told so beforehand and when it is given, and the number stays what it was.
    const { sim } = stand([...town(), ...person('nan', 'Nan', [-9, 3]), ['nan', 'state', 'unmet'], ['nan', 'word', 3]], { cast: [{ ...you, at: [-10_000, 0, 1000] }] }), no = 'Nan still counts as somebody nobody has met, and until that changes that name does not count.', told = (es: readonly SimEvent[], who: Id): string => es.filter((e) => e.kind === 'did' && e.who === who).map((e) => e.text ?? '').join(' ');
    expect(told(act(sim, { do: 'deed', deed: 'vouch', on: 'bridge' }), WHO)).toContain('It has 2 of 2 names.'); expect(sim.perceive(WHO).offers.find((o) => o.deed === 'ask' && o.on === 'nan')?.why).toContain(no);
    const es = [...act(sim, { do: 'deed', deed: 'ask', on: 'nan' }), ...run(sim, 400)]; expect(told(es, WHO)).toContain(no); expect(now(sim, 'bridge', 'vouched')).toContainEqual(ref('nan')); expect(told(es, 'nan')).toBe(`Nan stands behind the low bridge. It has 2 of 2 names. ${no}`);
    expect(told(act(sim, { do: 'deed', deed: 'unvouch', on: 'bridge' }), WHO)).toContain('It has 1 of 2 names.');
    // The place as it is built says the same.
    expect([count()[1], count('unmet')[1]]).toEqual([2, 1]);
  });
});

describe('people want things', () => {
  it('and do them where you can see it, and can be got in the way of', () => {
    const { sim } = stand(town().filter(([s]) => s !== 'rain'), { cast: [you] });
    act(sim, { do: 'deed', deed: 'snuff', on: 'lamp' });
    const did = run(sim, 600).filter((e) => e.kind === 'did' && e.who === 'bel');
    expect(did.map((e) => [e.deed, e.on])).toEqual([['light', 'lamp']]);
    expect(now(sim, 'lamp', 'state')).toEqual(['lit']);
    // Taken away with you, it stays dark: she cannot light what you are holding.
    const held = stand(town().filter(([s]) => s !== 'rain'), { cast: [you] }).sim;
    act(held, { do: 'deed', deed: 'take', on: 'lamp' });
    act(held, { do: 'deed', deed: 'snuff', on: 'lamp' });
    act(held, { do: 'go', to: [-24_000, 16_000] });
    expect([now(held, 'lamp', 'state'), being(held).carries]).toEqual([['out'], ['lamp']]);
  });
  it('and two who want opposite things do not go round for ever', () => {
    const said = [...field(...lamp('lamp', 'the lamp', [0, 0]), ...person('bel', 'Bel', [4, 0]), ...person('oss', 'Oss', [-4, 0]), ...LAMPS), ['bel', 'wants', { that: ['lamp', 'state', 'lit'], says: 'Lit.', strength: 6 }] as Said, ['oss', 'wants', { that: ['lamp', 'state', 'out'], says: 'Out.', strength: 6 }] as Said];
    const count = (guard: boolean): number => { const { sim } = stand(said); let n = 0; for (let i = 0; i < 6000; i++) { n += sim.step().filter((e) => e.kind === 'did' && e.on === 'lamp').length; if (!guard) for (const k of Object.keys(sim.state.tried)) delete sim.state.tried[k]; } return n; };
    const kept = count(true), loose = count(false);
    expect(kept).toBeGreaterThan(1);
    expect(kept).toBeLessThanOrEqual(16);
    expect(loose).toBeGreaterThan(kept * 4);
  });
  it('forty of them at once keep up with the clock', () => {
    const crowd = Array.from({ length: 37 }, (_, i): Said[] => [...person(`p${i}`, `P${i}`, [-28 + (i % 8) * 2, -20 + Math.floor(i / 8) * 8]), [`p${i}`, 'wants', { that: ['lamp', 'state', i % 2 ? 'lit' : 'out'], says: 'So.', strength: 5 }], [`p${i}`, 'wants', { that: ['tower', 'vouched', ref(`p${i}`)], says: 'And so.', strength: 3 }]]).flat();
    const { sim } = stand([...town(), ...crowd], { cast: [you] });
    expect(sim.state.beings).toHaveLength(40);
    run(sim, 200);
    // Counted in processor time beside a fixed piece of other work, so that a slow or a busy machine is slow at both. It costs what some twenty-five of these ticks do, and ten looks round.
    const cpu = (f: () => void): number => { const was = process.cpuUsage(); f(); const { user, system } = process.cpuUsage(was); return user + system; };
    const yard = (): number => cpu(() => { const m = new Map<string, number>(); for (let i = 0; i < 60_000; i++) m.set(`k${(i * 7919) % 60_000}`, i); [...m.keys()].sort(); });
    yard(); const rule = Math.min(yard(), yard(), yard()), tick = cpu(() => { run(sim, 1000); }) / 1000 / rule, look = cpu(() => { for (let i = 0; i < 200; i++) sim.perceive(WHO); }) / 200 / rule;
    expect(tick, 'of a yard').toBeLessThan(0.25);
    expect(look, 'of a yard').toBeLessThan(0.6);
  });
});
