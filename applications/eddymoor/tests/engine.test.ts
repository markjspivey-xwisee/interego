// The engine's promises: the same log gives the same world everywhere, and refusals change nothing.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';

const load = (f: string) => import(new URL(f, import.meta.url).href);
/** The engine and the host are plain .mjs with no declarations, so what comes out of them has no type here. */
type Loose = Awaited<ReturnType<typeof load>>;
const { begin, step, act, stateHash, askOf, would, fending, L, STILL_ACTS } = await load('../engine/world.mjs');
const { makeLand } = await load('../engine/land.mjs');
const { seeded, pick, sin1, order } = await load('../engine/num.mjs');
const { sha256, canon } = await load('../engine/hash.mjs');
const { makeChemistry, maxRAF } = await load('../engine/cauldron.mjs');
const { giftLeads, landscape } = await load('../engine/hearts.mjs');
const { randomAct, mindAct } = await load('./bots.mjs');

const genesis = { v: 1, name: 'Test', seed: 'engine-test' };
function run(ticks: number) {
  const S: Loose = begin(genesis), r = seeded('acts'), log: Loose[] = [];
  let seq = 0;
  for (let t = 0; t < ticks; t++) {
    const now: Loose[] = [];
    for (let i = 0; i < 4; i++) if (pick(r, 6) === 0) now.push({ seq: seq++, act: randomAct(S, r, 'did:key:z' + i) });
    for (let i = 0; i < 2; i++) if (pick(r, 25) === 0) now.push({ seq: seq++, act: mindAct(S, r, 'did:ethr:0x' + i) });
    // As the host does: only what happened is written down.
    const why = new Map(step(S, now).done.map((d: Loose) => [d.seq, d.why]));
    log.push(now.filter(e => why.get(e.seq) === null));
  }
  return { S, log };
}

describe('eddymoor engine', () => {
  it('hashes exactly as Node does', () => {
    for (const s of ['', 'abc', 'é☃', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000)]) {
      expect(sha256(s)).toBe(createHash('sha256').update(s).digest('hex'));
    }
    expect(canon({ b: 1, a: [2, { d: undefined, c: 'x' }] })).toBe('{"a":[2,{"c":"x"}],"b":1}');
  });
  it('keeps its own sine close to the real one', () => {
    for (let t = -2; t < 2; t += 0.01) expect(Math.abs(sin1(t) - Math.sin(2 * Math.PI * t))).toBeLessThan(1e-5);
    expect(order([0.1, 0.1, 0.1])).toBeCloseTo(1, 4);
    expect(order([0, 0.5])).toBeCloseTo(0, 4);
  });
  it('replays a log to the same world, and resumes from a snapshot taken part way', () => {
    const { S, log } = run(1500);
    const A: Loose = begin(genesis);
    let B: Loose = null;
    log.forEach((entries, t) => {
      if (t === 700) B = JSON.parse(JSON.stringify(A));
      step(A, structuredClone(entries));
      if (B) step(B, structuredClone(entries));
    });
    expect(stateHash(A)).toBe(stateHash(S));
    expect(stateHash(B)).toBe(stateHash(S));
  });
  it('gives a different world when one act in the log is changed', () => {
    const { S, log } = run(400);
    const A: Loose = begin(genesis);
    const k = log.findIndex((e, t) => t > 100 && e.some((x: Loose) => ['ground', 'gather', 'gift', 'teach'].includes(x.act.k)));
    expect(k).toBeGreaterThan(100);
    log[k] = [];
    for (const e of log) step(A, e);
    expect(stateHash(A)).not.toBe(stateHash(S));
  });
  it('changes nothing when it refuses an act', () => {
    const { S } = run(600);
    const land = makeLand(S.seed), r = seeded('refuse');
    let refused = 0;
    for (let i = 0; i < 600; i++) {
      const a = i % 3 ? randomAct(S, r, 'did:key:z' + (i % 4)) : mindAct(S, r, 'did:ethr:0x9');
      const before = stateHash(S);
      if (would(S, a) !== null) { refused++; expect(typeof act(S, land, a)).toBe('string'); expect(stateHash(S)).toBe(before); }
    }
    expect(refused).toBeGreaterThan(100);
  });
  it('survives nonsense in every act', () => {
    const S: Loose = begin(genesis), land = makeLand(S.seed);
    act(S, land, { k: 'arrive', did: 'x', name: 'x' });
    const junk = [undefined, null, NaN, Infinity, -1, 1e99, '', '__proto__', {}, [], [[]], 'constructor'];
    for (const k of [...STILL_ACTS, 'inhabit', 'move', 'cast', 'tell', 'ask', 'leave', 'constructor', '__proto__', 'nope']) for (const j of junk) {
      if (k === 'cross') continue;
      const a: Loose = { did: 'x', k, x: j, y: j, of: j, to: j, g: j, word: j, m: j, period: j, steady: j, p: j, q: j, i: j, h: j, b: j };
      a.things = Array.isArray(j) ? j : undefined;
      expect([null, 'string']).toContain(act(S, land, a) === null ? null : 'string');
    }
    for (let i = 0; i < 20; i++) step(S);
    expect(JSON.stringify(S)).not.toMatch(/null,null|NaN/);
    expect(S.stills.x.x).toBeGreaterThanOrEqual(0);
  });
  it('conserves the charge: every grain that fell is in the ground or went to earth', () => {
    const S: Loose = begin(genesis);
    const start = S.grain.reduce((a: number, b: number) => a + b, 0);
    let poured = 0;
    for (let t = 0; t < 1200; t++) { poured += (S.pour || []).length; step(S); }
    const now = S.grain.reduce((a: number, b: number) => a + b, 0);
    // What casts pour in is not counted as rain, so the books close to within what was poured.
    const gap = start + S.grains - S.lost - now;
    expect(gap).toBeLessThanOrEqual(0);
    expect(-gap).toBeLessThanOrEqual(poured);
  });
  it('lets in what the river brings a little at a time, and all of it', () => {
    const dry: Loose = begin(genesis), wet: Loose = begin(genesis);
    step(dry); step(wet, [{ seq: 0, act: { k: 'tide', n: 130 } }]);
    expect(wet.tide).toBe(129); // one grain, on top of the rain
    let most = 0;
    for (let t = 0; t < 300; t++) { const was = wet.tide; step(wet); most = Math.max(most, was - wet.tide); }
    expect(wet.tide).toBe(0);
    expect(most).toBe(1);
    // Tides that come faster than they seep do not pile up without end.
    for (let t = 0; t < 6000; t++) step(wet, t % 300 ? [] : [{ seq: t, act: { k: 'tide', n: 400 } }]);
    expect(wet.tide).toBeLessThan(800);
  });
  it('makes a witnessed marvel last and lets an unwitnessed one come apart', () => {
    const S: Loose = begin(genesis), land = makeLand(S.seed);
    act(S, land, { k: 'arrive', did: 'x', name: 'x' }); act(S, land, { k: 'arrive', did: 'y', name: 'y' });
    const { x, y } = land.landing;
    const m = (id: string) => ({ id, k: 'cairn', x, y, p: 0, name: 'n', word: 'w', of: 4, r: 1, st: 'Hypothetical', born: 0, until: L.omenLife, w: [] });
    S.marvels.push(m('m1'), m('m2'));
    expect(act(S, land, { k: 'witness', did: 'x', of: 'm1' })).toBe(null);
    expect(act(S, land, { k: 'witness', did: 'x', of: 'm1' })).toMatch(/already/);
    const once = S.marvels[0].until;
    expect(act(S, land, { k: 'witness', did: 'y', of: 'm1' })).toBe(null);
    expect(S.marvels[0].until).toBeGreaterThan(3 * once);
    for (let t = 0; t < L.omenLife + 61; t++) step(S);
    expect(S.marvels.find((q: Loose) => q.id === 'm1').st).toBe('Asserted');
    expect(S.marvels.find((q: Loose) => q.id === 'm2').st).toBe('Counterfactual');
  });
  it('only asks for what is true of the world', () => {
    const S: Loose = begin(genesis), land = makeLand(S.seed);
    let seen = 0;
    for (let t = 0; t < 2500; t++) {
      step(S);
      if (t % 25 === 0) for (const b of S.beings) {
        const a: Loose = askOf(S, land, b);
        if (!a) continue;
        seen++;
        if (a.k === 'witness') expect(S.marvels.find((m: Loose) => m.id === a.m).st).toBe('Hypothetical');
        if (a.k === 'carry') { expect(b.lex.some((e: Loose) => e[0] === a.w && e[1] === a.m)).toBe(true); expect(S.beings.some((o: Loose) => o.id === a.to)).toBe(true); }
        if (a.k === 'sweeten') expect(S.places[a.p].s).toBeGreaterThan(0.5);
        if (a.k === 'hold') expect(b.fading).toBeTruthy();
      }
    }
    expect(seen).toBeGreaterThan(50);
  });
  it('lets a request go once it is no longer true', () => {
    const S: Loose = begin(genesis); let seen = 0;
    for (let t = 0; t < 12000; t++) {
      const before = new Map(S.beings.map((b: Loose) => [b.id, b.ask]));
      step(S);
      for (const b of S.beings) {
        const a = b.ask; if (!a || before.get(b.id) !== a) continue; // asked earlier, and still asking
        seen++;
        if (a.k === 'hold' && !b.fading) throw new Error(`${b.name} asks to be held at ${S.tick} and is not coming apart`);
        if (a.k === 'carry' && !S.beings.some((o: Loose) => o.id === a.to)) throw new Error(`${b.name} sends word to someone who is gone`);
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });
  it('knows a heart whole: every gift leads where the map says', () => {
    const S: Loose = begin(genesis);
    for (const b of S.beings) {
      const { of, moods } = landscape(b.heart);
      expect([...moods.values()].reduce((n: number, m: Loose) => n + m.size, 0)).toBe(1024);
      giftLeads(b).forEach((id: number, g: number) => expect(id).toBe(of[b.bits ^ (1 << g)]));
    }
  });
  it('finds only pots that can feed themselves', () => {
    const r = seeded('raf');
    for (let k = 0; k < 200; k++) {
      const chem = makeChemistry(r), food = [0, 1, 2, 3].map(i => (i * 3 + k) % 10), raf = maxRAF(chem, food), have = new Set(food);
      for (let grew = true; grew;) { grew = false; for (const i of raf) { const [a, b, c] = chem.rx[i]; if (!have.has(c) && have.has(a) && have.has(b)) { have.add(c); grew = true; } } }
      for (const i of raf) { const [a, b, , cat] = chem.rx[i]; expect(have.has(a) && have.has(b) && cat.some((x: number) => have.has(x))).toBe(true); }
    }
  });
  it('gives a being its voice back when a mind falls silent without leaving', () => {
    const S: Loose = begin(genesis); let seq = 0;
    for (let t = 0; t < 5000; t++) step(S);
    const b = S.beings.find((x: Loose) => !x.fading);
    expect(step(S, [{ seq: seq++, act: { did: 'did:mind:x', k: 'inhabit', b: b.id } }]).done.at(-1).why).toBeNull();
    while (S.tick < b.until) step(S);
    step(S);
    expect(b.by).toBeNull();
    expect(b.cd).toBeLessThan(400);
  });
  it('lets a being find its own food when its mind goes quiet, and gives it back at the next act', () => {
    const S: Loose = begin(genesis), did = 'did:mind:x'; let seq = 0;
    for (let t = 0; t < 5000; t++) step(S);
    const land = makeLand(S.seed), near = (o: Loose, p: Loose) => Math.max(Math.abs(o.x - p.x), Math.abs(o.y - p.y)) <= 3;
    const home = (b: Loose) => land.places.findIndex((p: Loose, i: number) => near(b, p) && S.places[i].s < 0.3);
    const b = S.beings.find((x: Loose) => x.kind !== 'mirrel' && x.e > 600 && home(x) >= 0), k = home(b), say = (a: Loose) => step(S, [{ seq: seq++, act: { did, ...a } }]).done.at(-1).why;
    expect(say({ k: 'inhabit', b: b.id })).toBeNull();
    const at = [b.x, b.y];
    for (let t = 0; t < 400; t++) { S.places[k].s = 0; S.places[k].l = 0; step(S); }
    expect([b.x, b.y], 'fed where it was left, so it stays').toEqual(at);
    // Every place is sour but one, and not the nearest: instinct would mostly pick another sour one.
    const dist = (i: number) => land.to[i][at[1] * 64 + at[0]], far = land.places.map((_: Loose, i: number) => i).filter((i: number) => dist(i) >= 0).sort((i: number, j: number) => dist(i) - dist(j))[4];
    const sour = () => { S.places.forEach((p: Loose, i: number) => { p.s = i === far ? 0 : 3; p.l = i === far ? 0 : 2; }); step(S); };
    expect(say({ k: 'ask' })).toBeNull();
    for (let t = 0; t < L.quiet - 5; t++) sour();
    expect([b.x, b.y], 'its mind spoke a moment ago').toEqual(at);
    for (let t = 0; t < 60 && b.x === at[0] && b.y === at[1]; t++) sour();
    expect([b.x, b.y], 'unfed and unheard, it goes').not.toEqual(at);
    expect(fending(S, land, b)).toBe(true);
    expect(say({ k: 'ask' })).toBeNull();
    const back = [b.x, b.y];
    for (let t = 0; t < L.quiet - 5; t++) sour();
    expect([b.x, b.y], 'its mind has it back').toEqual(back);
    for (let t = 0; t < 600; t++) sour();
    expect(near(b, land.places[far]), 'it went to the one place that would feed it').toBe(true);
    let least = b.e;
    while (b.by) { sour(); least = Math.min(least, b.e); }
    expect(S.beings).toContain(b);
    expect(least, 'and was never without food there').toBeGreaterThan(0);
  });
  it('writes down everything a person did, each thing under its own number', () => {
    const S: Loose = begin(genesis), did = 'did:key:zwitness'; let seq = 0;
    const go = (a: Loose) => step(S, [{ seq: seq++, act: { did, ...a } }]);
    go({ k: 'arrive', name: 'Idony Overy' });
    const s = S.stills[did];
    S.marvels.push({ id: 'm99', k: 'bell', x: s.x, y: s.y, p: 0, name: 'Osper', word: 'x', of: 4, r: 0.95, st: 'Hypothetical', born: S.tick, until: S.tick + 500, w: [] });
    const fx = go({ k: 'witness', of: 'm99' });
    expect(fx.notes.map((n: Loose) => n.k)).toContain('witnessed');
    expect(go({ k: 'ground' }).notes.map((n: Loose) => n.k)).toContain('grounded');
    const numbers = S.events.map((e: Loose) => e.n);
    expect(numbers).toEqual([...new Set(numbers)].sort((a: Loose, b: Loose) => a - b));
  });
});
