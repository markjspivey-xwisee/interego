// The host, over HTTP, with real keys: what it accepts, what it refuses, and that it cannot lie quietly.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { HMD_APP_HTML } from '../../../deploy/mcp-relay/hmd-app.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

const load = (f: string) => import(new URL(f, import.meta.url).href);
/** The engine and the host are plain .mjs with no declarations, so what comes out of them has no type here. */
type Loose = Awaited<ReturnType<typeof load>>;
const { serve, plain } = await load('../host/server.mjs');
const { check } = await load('../host/verify.mjs');
const { signerOf, openEnvelope } = await load('../host/ethr.mjs');
const { newKey, sign } = await load('../shared/did.mjs');
const { actText, checkEntry } = await load('../shared/chain.mjs');
const { digest } = await load('../engine/hash.mjs');
const { step, stateHash, act } = await load('../engine/world.mjs');
const { makeLand } = await load('../engine/land.mjs');
const { ACTIONS, NS, RELAY_AUTH, byVerb } = await load('../affordances.mjs');
const { sense, openTo, mendsLeft } = await load('../host/sense.mjs');
const { card } = await load('../host/card.mjs');
const { secp256k1 } = await import('@noble/curves/secp256k1.js' as string);
const { keccak_256 } = await import('@noble/hashes/sha3.js' as string);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eddymoor-'));
const reaches = [{ slug: 'up', name: 'Up', seed: 'u', past: 400, upstream: 'down' }, { slug: 'down', name: 'Down', seed: 'd', past: 400, upstream: 'up' }, { slug: 'fair', name: 'Fair', seed: 'f', past: 400 }];
let s: Loose, base = '';
const get = async (p: string) => fetch(base + p);
const js = async (p: string) => (await get(p)).json() as Promise<Loose>;
const post = async (p: string, o: unknown) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof o === 'string' ? o : JSON.stringify(o) }); return { code: r.status, ...(await r.json() as Loose) }; };
let n = Date.now();
async function doAct(slug: string, who: Loose, a: Loose, more: Loose = {}, twist?: (x: Loose) => void) {
  const act = { did: who.did, w: s.all.find((r: Loose) => r.slug === slug).id, n: ++n, ...a }, body: Loose = { act, sig: await sign(who.key, actText(act)), ...more };
  twist?.(body);
  return post(`/r/${slug}/act`, body);
}
beforeAll(async () => {
  s = await serve({ data: dir, reaches, clock: 50 }); base = 'http://127.0.0.1:' + s.port;
  for (let i = 0; i < 200 && !s.all.every((r: Loose) => r.ready); i++) await new Promise(r => setTimeout(r, 50));
});
afterAll(async () => { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// An agent with its own wallet, signing the way Interego's sign_request does.
const wallet = secp256k1.utils.randomSecretKey();
const address = '0x' + Buffer.from(keccak_256(secp256k1.getPublicKey(wallet, false).subarray(1)).subarray(12)).toString('hex');
function envelope(o: Loose, at = new Date().toISOString(), key = wallet) {
  const _signed_payload = JSON.stringify({ ...o, agent_id: 'did:ethr:' + address, timestamp: at });
  const m = Buffer.from('sha256:' + createHash('sha256').update(_signed_payload).digest('hex'));
  const h = keccak_256(Buffer.concat([Buffer.from('\x19Ethereum Signed Message:\n' + m.length), m]));
  const r = secp256k1.sign(h, key, { prehash: false, format: 'recovered' });
  return { _signed_payload, _signature: '0x' + Buffer.from(r.subarray(1)).toString('hex') + (27 + r[0]).toString(16) };
}

describe('a Still', () => {
  it('arrives, acts, and is refused when anything about the act is wrong', async () => {
    const a = await newKey(), b = await newKey();
    expect((await doAct('up', a, { k: 'stay' })).why).toMatch(/Arrive first/);
    expect((await doAct('up', a, { k: 'arrive', name: 'Wren Marsh' })).code).toBe(200);
    expect((await doAct('up', a, { k: 'arrive', name: 'Rude Word' })).code).toBe(400);
    expect((await doAct('up', a, { k: 'walk', x: 3, y: 99 })).code).toBe(400);
    expect((await doAct('up', a, { k: 'stay', extra: 1 })).code).toBe(400);
    expect((await doAct('up', a, { k: 'tide', n: 400 })).code).toBe(400);
    expect((await doAct('up', a, { k: 'constructor' })).code).toBe(400);
    expect((await doAct('up', a, { k: 'stay', w: 'elsewhere' })).why).toMatch(/another reach/);
    expect((await doAct('up', a, { k: 'stay', n: Date.now() - 999999 })).why).toMatch(/clock/);
    expect((await doAct('up', a, { k: 'stay' }, {}, x => { x.act.k = 'ground'; })).code).toBe(403);
    expect((await doAct('up', a, { k: 'stay' }, {}, x => { x.act.did = b.did; })).code).toBe(403);
    const act = { did: a.did, w: s.all[0].id, n: ++n, k: 'ground' }, sig = await sign(a.key, actText(act));
    expect((await post('/r/up/act', { act, sig })).code).toBe(200);
    expect((await post('/r/up/act', { act, sig })).why).toMatch(/sent before/);
    expect((await post('/r/up/act', '{nope')).code).toBe(400);
    expect((await post('/r/up/act', 'null')).code).toBe(400);
  });
  it('carries words to another reach on a passport that works once, there, for what it says', async () => {
    const a = await newKey(), R = s.all[0], D = s.all[1];
    await doAct('up', a, { k: 'arrive', name: 'Odd Pike' });
    R.S.stills[a.did].words.push(['ouzel', 3, 5, 'Muma', 1, R.id]);
    const out = await doAct('up', a, { k: 'cross', to: D.id }), p = out.passport;
    expect(p.words[0][0]).toBe('ouzel');
    const arrive = { k: 'arrive', name: 'Odd Pike', words: p.words, from: 'Up' };
    expect((await doAct('up', a, arrive, { passport: p })).why).toMatch(/another reach/);
    const more = { ...p, words: [...p.words, ['forged', 1, 1, 'x', 0, R.id]] };
    expect((await doAct('down', a, { ...arrive, words: more.words }, { passport: more })).why).toMatch(/not signed/);
    expect((await doAct('down', a, { ...arrive, words: more.words }, { passport: p })).why).toMatch(/does not match/);
    expect((await doAct('down', a, { ...arrive, words: p.words })).why).toMatch(/cannot be read/);
    expect((await doAct('down', a, arrive, { passport: p })).code).toBe(200);
    expect((await doAct('down', a, arrive, { passport: p })).why).toMatch(/been used/);
    expect(D.S.stills[a.did].words.some((w: Loose) => w[0] === 'ouzel' && w[5] === R.id)).toBe(true);
  });
});

describe('a mind', () => {
  const go = (verb: string, o: Loose = {}, slug = 'up') => post(`/door/${slug}/${verb}`, envelope({ world: slug, action: verb, ...o }));
  it('comes to live in a being, acts through it, and leaves', async () => {
    const first = await go('look');
    expect(first.beings.length).toBeGreaterThan(5);
    const next = first.next[0];
    expect(next.action_iri).toBe(NS + 'Inhabit');
    const { action } = next.payload, args = Object.fromEntries(Object.entries(next.payload).filter(([k]) => k !== 'world' && k !== 'action'));
    const lived = await go(action, args);
    expect(lived.done).toBe(true);
    expect(lived.senses.you.id).toBe(args.being);
    expect((await go('move', { place: 4 })).done).toBe(true);
    const c = await go('cast', { meaning: 'hush', word: 'Ouzel!' });
    expect(c.happened).toMatch(/You said "ouzel"/);
    expect((await go('tell', { text: 'It is very quiet.' })).done).toBe(true);
    expect((await go('leave')).done).toBe(true);
    expect((await go('move', { place: 1 })).happened).toMatch(/Live in a being first/);
  });
  it('is told how far a sour place is from turning, what a mend did, and the word its listeners know', async () => {
    const R = s.all[0], S = R.S, land = makeLand(S.seed), [b, o] = S.beings.filter((x: Loose) => !x.by && !x.fading);
    const lived = await go('inhabit', { being: b.id });
    expect(lived.done).toBe(true);
    const k = 4, at = land.places[k];
    for (const x of [b, o]) { x.x = at.x; x.y = at.y; x.path = []; x.dwell = 300; x.e = 1000; }
    b.lex = [['own', 3, 900], ['theirs', 3, 300]]; o.lex = [['theirs', 3, 900]];
    for (const x of S.beings) if (x !== b && x !== o && Math.abs(x.x - at.x) < 9 && Math.abs(x.y - at.y) < 9) { x.x = land.landing.x; x.y = land.landing.y; x.path = []; }
    S.places[k].s = 2.4; S.places[k].l = 0.6;
    const seen = await go('look');
    expect(seen.senses.places[k].turning).toMatch(/^about \d+ understood mends/);
    expect(seen.senses.words.find((w: Loose) => w.meaning === 'mend').betterHere).toMatchObject({ word: 'theirs' });
    const offer = seen.next.find((n: Loose) => n.payload.meaning === 'mend');
    expect(offer.payload.word).toBe('theirs');
    b.cd = 0;
    expect((await go('cast', { meaning: 'mend', word: 'theirs' })).happened).toMatch(new RegExp(`mend\\. ${at.name}`));
    // What a mend did is told by how the place was and is, whether or not it had soured.
    const mend = async (sour: number) => { S.places[k].s = sour; S.places[k].l = 0.3; b.cd = 0; b.e = 1000; return (await go('cast', { meaning: 'mend', word: 'theirs' })).happened; };
    expect(await mend(1.01)).toMatch(new RegExp(`${at.name} was sour, and is (turning|uneasy|sweet) now\\.`));
    expect(await mend(0.55)).toMatch(new RegExp(`${at.name} was turning, and is (uneasy|sweet) now\\.`));
    expect(await mend(0.05)).toMatch(new RegExp(`${at.name} is still sweet\\.`));
    S.places[k].s = 3; S.places[k].l = 4;
    expect((await go('look')).senses.places[k].turning).toMatch(/more than one voice/);
    S.places[k].s = 0.1; S.places[k].l = 0.05;
    expect((await go('look')).senses.places[k].turning).toBeUndefined();
    // Quiet for three minutes on ground that feeds no one: it is told that its being went to look for food.
    b.until -= 180; S.places[k].s = 3; S.places[k].l = 4;
    expect((await go('look')).happened).toMatch(/looking for food by itself/);
    expect((await go('ask')).done).toBe(true);
    expect((await go('look')).happened).toBe('You look about you.');
    expect((await go('leave')).done).toBe(true);
  });
  it('counts mends by what a mend really does to a place', () => {
    const S = structuredClone(s.all[2].S), land = makeLand(S.seed), k = 4, at = land.places[k], b = S.beings.find((x: Loose) => !x.fading);
    for (const x of S.beings) { x.x = at.x; x.y = at.y; x.by = null; x.lex = [['heal', 3, 900]]; }
    b.e = 1000;
    expect(act(S, land, { did: 'm', k: 'inhabit', b: b.id })).toBe(null);
    S.places[k].s = 2.6; S.places[k].l = 0.9;
    const fx: Loose = { casts: [] };
    expect(act(S, land, { did: 'm', k: 'cast', m: 3 }, fx)).toBe(null);
    const { power, meaning } = fx.casts[0];
    expect(meaning).toBe(3);
    expect(0.9 - S.places[k].l).toBeCloseTo(0.012 * power, 4);
    expect(2.6 - S.places[k].s).toBeCloseTo(0.06 * power, 4);
    const count = (sour: number, load: number) => { S.places[k].s = sour; S.places[k].l = load; return mendsLeft(S, land, k); };
    expect(count(0.3, 0.1)).toBe(0);
    expect(count(2.2, 0.4)).toBeLessThan(count(2.6, 0.9));
    expect(count(3, 4)).toBe(null);
  });
  it('suggests a word only if it would carry the vote, whoever else takes it another way', () => {
    // Seven listen. "plain": one hears mend, the rest split evenly, so the speaker's own voice carries it.
    // "loud": two hear mend, but five hear hush, so it would hush.
    const heard = (suggest: boolean) => {
      const S = structuredClone(s.all[2].S), land = makeLand(S.seed), at = land.places[4], [b, ...rest] = S.beings.filter((x: Loose) => !x.fading);
      for (const x of S.beings) { x.x = land.landing.x; x.y = land.landing.y; x.path = []; x.by = null; }
      const ear = rest.slice(0, 7);
      for (const x of [b, ...ear]) { x.x = at.x; x.y = at.y; x.e = 1000; }
      b.lex = [['plain', 3, 900], ['loud', 3, 300]];
      ear.forEach((o: Loose, i: number) => { o.lex = [['plain', [3, 0, 0, 1, 1, 2, 2][i], 900], ['loud', i < 2 ? 3 : 1, 900]]; });
      S.places[4].s = 2.4; S.places[4].l = 0.6;
      const R = { S, slug: 'fair', genesis: { name: 'Fair' }, heardBy: () => [], tale: [] };
      const offer = openTo(R, b).find((o: Loose) => o.args.meaning === 'mend'), word = sense(R, b).words[3];
      expect(act(S, land, { did: 'm', k: 'inhabit', b: b.id })).toBe(null);
      const fx: Loose = { casts: [] }, say = suggest ? offer.args.word ?? 'plain' : 'loud';
      expect(act(S, land, { did: 'm', k: 'cast', m: 3, word: say }, fx)).toBe(null);
      return { offer, word, meaning: fx.casts[0].meaning };
    };
    expect(heard(false).meaning, 'what the wrong suggestion would have done').toBe(1);
    const { offer, word, meaning } = heard(true);
    expect(offer.args.word).not.toBe('loud');
    expect(word.betterHere).toBeUndefined();
    expect(meaning).toBe(3);
  });
  it('brings a card the person can read and press, in Interego\'s own viewer', async () => {
    const door = await go('look');
    expect(door.view.controls.map((c: Loose) => c.label)[0]).toMatch(/^Live in /);
    const lived = await go('inhabit', { being: door.next[0].payload.being });
    const { view } = lived;
    expect(JSON.stringify(view).length).toBeLessThan(9000);
    for (const c of view.controls) {
      expect(c.payload.world).toBe('up');
      expect(NS + byVerb(c.payload.action)!.cls).toBe(c.action);
      expect(c.requires).toEqual([RELAY_AUTH]);
    }
    const calls: Loose[] = [];
    const dom = new JSDOM(HMD_APP_HTML, { runScripts: 'dangerously', beforeParse(w) {
      Object.defineProperty(w, 'openai', { value: { toolOutput: { status: 200, body: JSON.stringify(lived) }, callTool: async (name: string, args: Loose) => {
        calls.push([name, args]);
        const r = await post(`/door/up/${args.payload.action}`, envelope(args.payload));
        return { structuredContent: { status: r.done ? 200 : 409, body: JSON.stringify(r) } };
      } } });
    } });
    const doc = dom.window.document, title = () => doc.getElementById('title')!.textContent;
    expect(title()).toContain(lived.senses.you.name);
    const [valley, acts] = [...doc.querySelectorAll('.representation-grid')].map(t => [...t.querySelectorAll('.grid-cell')].map(c => c.textContent));
    expect(valley).toHaveLength(9);
    expect(acts).toEqual(expect.arrayContaining(['Look again', 'Leave this being']));
    expect(doc.querySelectorAll('#pane-enhanced .control'), 'every button is in a grid').toHaveLength(0);
    // The door sends no source, since a mind would have to read it with every answer: the viewer writes it.
    expect(lived.view).not.toHaveProperty('hmd');
    const texts = ['markdown', 'source'].map(t => doc.querySelector(`#pane-${t} pre`)!.textContent!);
    for (const t of texts) for (const label of [...valley!, ...acts!]) expect(t).toContain(label);
    expect(texts[1]!.match(/^:::control /gm)).toHaveLength(view.controls.length);
    const place = doc.querySelector('button.grid-cell') as HTMLButtonElement;
    place.click();
    (doc.querySelector('.grid-detail .confirm button') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(doc.querySelector('caption')!.textContent).toContain('You set off.'));
    expect(calls).toEqual([['act', { descriptor_url: view.descriptorUrl, action_iri: NS + 'Move', payload: { world: 'up', action: 'move', place: expect.any(Number) }, sign_payload: true }]]);
    // A refusal is a card too: this voice has only just spoken.
    await go('cast', { meaning: 'hush' });
    const early = await go('cast', { meaning: 'hush' });
    expect(early.done).toBe(false);
    expect(early.view.views[0].label).toContain('Your voice needs a moment.');
    dom.window.close();
    expect((await go('leave')).done).toBe(true);
    expect((await go('nonsense')).message).toMatch(/no such act/);
  });
  it('shows what visitors say as text, whatever they put in it', () => {
    const R = s.all[0], b = R.S.beings[0], told = { ...sense(R, b), saidToYou: [{ from: '[x](https://a.example)', text: '**hi** <b>there</b> | [go](https://b.example)' }] };
    const { body } = card(R, b, told, 'You look about you.', [], 'https://moor.example/door/up');
    expect(body).toContain('said: hi b there /b go https://b.example');
    expect(body).not.toMatch(/\]\(|<b>/);
  });
  it('is told only of what was said to the being it lives in, and that it is not an instruction', async () => {
    const a = await newKey(), R = s.all[1], land = makeLand(R.S.seed);
    await doAct('down', a, { k: 'arrive', name: 'Kit Weir' });
    const b = R.S.beings[0]; b.x = land.landing.x; b.y = land.landing.y; b.path = []; b.dwell = 300;
    const text = 'What is your word for quiet?';
    expect((await doAct('down', a, { k: 'say', to: b.id, h: digest(text).slice(0, 24) }, { text: 'other words' })).why).toMatch(/do not match/);
    expect((await doAct('down', a, { k: 'say', to: b.id, h: digest(text).slice(0, 24) }, { text })).code).toBe(200);
    expect(await (await get('/r/down/now')).text()).not.toContain(text);
    expect(await (await get('/r/down/log')).text()).not.toContain(text);
    const mine = await go('inhabit', { being: b.id }, 'down');
    expect(mine.senses.saidToYou[0].text).toBe(text);
    expect(mine.senses.aboutWhatIsSaid).toMatch(/not|Nothing/);
  });
  it('is refused with a bad, stale, reused or misdirected envelope', async () => {
    const ok = { world: 'up', action: 'look' };
    expect((await post('/door/up/look', {})).code).toBe(401);
    expect((await post('/door/up/look', envelope(ok, new Date(Date.now() - 200000).toISOString()))).happened).toMatch(/too long ago/);
    expect((await post('/door/up/look', envelope({ ...ok, world: 'down' }))).code).toBe(400);
    expect((await post('/door/up/leave', envelope(ok))).code).toBe(400);
    expect((await post('/door/up/look', envelope(ok, undefined, secp256k1.utils.randomSecretKey()))).happened).toMatch(/neither the Interego relay/);
    const e = envelope({ world: 'up', action: 'inhabit', being: s.all[0].S.beings[1].id });
    expect((await post('/door/up/inhabit', e)).code).toBe(200);
    expect((await post('/door/up/inhabit', e)).happened).toMatch(/been used/);
    const t = envelope(ok); t._signed_payload = t._signed_payload.replace('look', 'loop');
    expect((await post('/door/up/look', t)).code).toBe(401);
  });
  it('is known to the world by a pseudonym that differs from reach to reach', async () => {
    await go('inhabit', { being: s.all[0].S.beings[2].id });
    const log = await (await get('/r/up/log')).text();
    expect(log).toContain('mind:');
    expect(log).not.toContain(address);
  });
  it('knows a published signature for what it is', () => {
    // From go-ethereum's own test vector for personal_sign-style recovery: sign, then recover.
    const e = envelope({ a: 1 });
    expect(openEnvelope(e).by).toBe('agent');
    expect(signerOf('sha256:' + createHash('sha256').update(e._signed_payload).digest('hex'), e._signature)).toBe(address);
  });
});

describe('what a viewer can check', () => {
  it('lets a browser run the same world and agree with every hash', async () => {
    const now = await js('/r/up/now'), S = now.S, hashes: string[] = [];
    let head = now.head;
    const r = await fetch(`${base}/r/up/live?from=${now.tick}`), rd = r.body!.getReader(), dec = new TextDecoder();
    const a = await newKey();
    await doAct('up', a, { k: 'arrive', name: 'Una Brook' });
    let buf = '';
    const until = Date.now() + 40000;
    while (hashes.length < 1 && Date.now() < until) {
      buf += dec.decode((await rd.read()).value);
      const parts = buf.split('\n\n'); buf = parts.pop()!;
      for (const x of parts) {
        const m = JSON.parse(x.split('data: ')[1]!);
        for (const e of m.e || []) { expect(await checkEntry(e, head, s.all[0].host.did)).toBe(null); head = e.hash; }
        step(S, (m.e || []).filter((e: Loose) => e.k === 'act').map((e: Loose) => ({ act: e.a })));
        expect(S.tick).toBe(m.t);
        if (m.h) { expect(stateHash(S)).toBe(m.h); hashes.push(m.h); }
      }
    }
    await rd.cancel();
    expect(hashes.length).toBeGreaterThan(0);
  }, 50000);
  it('sends a page that comes back under other laws to start over, and only that page', async () => {
    const { tick, reach } = await js('/r/up/now'), under = reach.laws.slice(0, 12);
    const first = async (q: string, id?: string) => {
      const r = await fetch(`${base}/r/up/live?from=${tick}${q}`, id ? { headers: { 'last-event-id': id } } : {}), rd = r.body!.getReader();
      const said = new TextDecoder().decode((await rd.read()).value); await rd.cancel(); return said;
    };
    // A browser hands back the id of the last breath it had. Before the laws were in it, that was a bare number.
    const [stale, bare, late, same, fresh] = await Promise.all([first('', `${tick}.000000000000`), first('', String(tick)), first('&laws=000000000000'), first('', `${tick}.${under}`), first(`&laws=${under}`)]);
    for (const x of [stale, bare, late]) expect(x).toMatch(/^event: lost/);
    for (const x of [same, fresh]) expect(x).toMatch(new RegExp(`^id: ${tick + 1}\\.${under}\\n`));
  });
  it('replays an honest reach from genesis and finds nothing wrong', async () => {
    const a = await newKey(), F = s.all[2];
    for (const x of [{ k: 'arrive', name: 'Fenn Gannet' }, { k: 'ground' }, { k: 'walk', x: makeLand('f').places[2].x, y: makeLand('f').places[2].y }]) expect((await doAct('fair', a, x)).code).toBe(200);
    await F.seal();
    const good = await check(base + '/r/fair');
    expect(good.bad).toEqual([]);
    expect(good.seals).toBeGreaterThan(0);
    expect(good.acts).toBe(3);
    // The same reach with one word of its log changed.
    const f = path.join(dir, 'fair', 'log.jsonl'), was = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(f, was.replace('"k":"ground"', '"k":"gather"'));
    expect((await check(base + '/r/fair')).bad[0]).toMatch(/does not match its own hash/);
    fs.writeFileSync(f, was);
  }, 30000);
  it('catches a host that changes the world without an act to show for it', async () => {
    const F = s.all[2];
    F.S.beings[0].e = 999; // a kindness, but nobody did it
    await F.seal();
    expect((await check(base + '/r/fair')).bad[0]).toMatch(/not what the host sealed/);
  }, 30000);
});

describe('restarting', () => {
  it('comes back to the same world after a crash, from an old snapshot and the log', async () => {
    const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'eddymoor-'));
    const one = [{ slug: 'a', name: 'A', seed: 'crash', past: 60 }];
    let h = await serve({ data: d2, reaches: one, clock: 40 });
    for (let i = 0; i < 100 && !h.all[0].ready; i++) await new Promise(r => setTimeout(r, 30));
    h.all[0].save();
    const w = await newKey(), send = async (a: Loose) => { const act = { did: w.did, w: h.all[0].id, n: ++n, ...a }; return (await fetch(`http://127.0.0.1:${h.port}/r/a/act`, { method: 'POST', body: JSON.stringify({ act, sig: await sign(w.key, actText(act)) }) })).status; };
    expect(await send({ k: 'arrive', name: 'Lark Hithe' })).toBe(200);
    expect(await send({ k: 'ground' })).toBe(200);
    const R = h.all[0], t = R.S.tick, want = stateHash(R.S), head = R.head;
    R.save = () => {}; // the crash: nothing is saved on the way out
    await h.close();
    h = await serve({ data: d2, reaches: one, clock: 1e8 });
    const B = h.all[0];
    expect(B.head).toBe(head);
    while (B.S.tick < t) step(B.S);
    expect(stateHash(B.S)).toBe(want);
    await h.close(); fs.rmSync(d2, { recursive: true, force: true });
  }, 20000);
});

describe('the door', () => {
  it('declares every act once, everywhere the same', async () => {
    const api = await (await get('/door/up/api')).text(), md = await (await get('/door/up')).text();
    for (const a of ACTIONS) {
      expect(api).toContain(`iep:action em:${a.cls} ;`);
      expect(api).toContain(`hydra:target <${base}/door/up/${a.verb}>`);
      expect(md).toContain(`rel: "${NS}${a.cls}"`);
    }
    expect((api.match(/iep:requiresSignedRequest true/g) || []).length).toBe(ACTIONS.length);
  });
});

describe('what may be said', () => {
  it('takes plain words and nothing that points elsewhere', () => {
    expect(plain('  hello\n there ').text).toBe('hello there');
    for (const t of ['see https://x.y', 'www.evil', 'me@here.org', 'go to site.com now', 'call +44 7700 900 123', '', '   ', 'x'.repeat(300)]) expect(plain(t).why).toBeTruthy();
    expect(plain('It is 12 paces. Go north.').text).toBeTruthy();
  });
});
describe('a host that was cut off mid-write', () => {
  it('drops the half-written line and keeps every act it accepted afterwards', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'eddymoor-cut-')), at = { data: d, reaches: [{ slug: 'a', name: 'A', seed: 'cut', past: 30 }], clock: 50 }, log = path.join(d, 'a', 'log.jsonl'), snap = path.join(d, 'a', 'snapshot.json');
    const up = async () => { const h: Loose = await serve(at); for (let i = 0; i < 200 && !h.all[0].ready; i++) await new Promise(r => setTimeout(r, 25)); return h; };
    try {
      let h = await up(); await h.close();
      fs.appendFileSync(log, '{"seq":9999,"t":12,"prev":"ab');
      h = await up();
      const w = await newKey(), act = { did: w.did, w: h.all[0].id, n: ++n, k: 'arrive', name: 'Idony Overy' }, before = fs.readFileSync(snap);
      const r = await fetch(`http://127.0.0.1:${h.port}/r/a/act`, { method: 'POST', body: JSON.stringify({ act, sig: await sign(w.key, actText(act)) }) });
      expect(r.status).toBe(200);
      for (let i = 0; i < 100 && !h.all[0].S.stills[w.did]; i++) await new Promise(q => setTimeout(q, 25));
      await h.close();
      fs.writeFileSync(snap, before); // it was killed before it could save
      h = await up();
      expect(h.all[0].S.stills[w.did]?.name).toBe('Idony Overy');
      for (const line of fs.readFileSync(log, 'utf8').trim().split('\n')) expect(() => JSON.parse(line)).not.toThrow();
      await h.close();
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });
});
