/** Worlds as data: reading a pack into a store, writing a universe out as one. */
import { Refusal, by, canonical, commitId, grammarCommit, makeCharter, makeCommit, makeHead, sha256, short, uniq, voice, voiceOf } from './bytes.js';
import type { Charter, CommitBody, Dot, Fact, Hex, Id, Keys, Op, Pack, PackCommit, PackOp, PackUniverse, Pubkey, UniverseId, Val, View, World } from './types.js';
import { Store } from './store.js';
import { refsIn, viewOf } from './view.js';
import { canon } from './lens.js';
import { lapse, worldOf } from './settle.js';
import { frontOf, inTurn, ownLaws } from './multiverse.js';
import { CHAPTER_OF_KIND, FORM, LIMITS, PREDICATES, WORLD, isRef } from './vocab.js';
import { LONGEST, readConds, readEffects } from './deeds.js';

export interface LoadedPack { readonly pack: Pack; readonly universes: ReadonlyMap<string, UniverseId>; readonly open: { readonly u: UniverseId; readonly place: Id; readonly as: Id | null } }

/** Where in a pack something is, for whoever has to find it. */
interface At { readonly u?: PackUniverse; readonly commit?: number; readonly op?: number }
const place = (a: At): string => [a.u ? (a.u.name || a.u.id).slice(0, 60) : 'The pack', ...(a.commit === undefined ? [] : [`commit ${a.commit + 1}`]), ...(a.op === undefined ? [] : [`op ${a.op + 1}`])].join(', ');
/** What a pack is made into: signed and for keeps, or only far enough to be read. */
interface Hand {
  charter(body: Parameters<typeof makeCharter>[0], keys: Keys): Charter;
  /** Adds a commit and returns its id. */
  commit(body: Omit<CommitBody, 'v' | 'author'>, keys: Keys): Hex;
  /** Something in the pack is wrong. Loading stops at it; checking notes it and goes on. */
  wrong(at: At, says: string, next: string): void;
}
interface Built { readonly u: PackUniverse; readonly charter: Charter; readonly heads: readonly Hex[]; readonly commits: number }

const HEX = /^[0-9a-f]{64}$/;
/** A door names a keeper; in a pack that is a voice, and in history it is that voice's key. Its place may be named plainly, and is written as the entry it is. */
const keyed = (o: Val): Val => {
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return o;
  const { keeper, place } = o as Readonly<Record<string, Val>>;
  return { ...o, ...(typeof keeper === 'string' && !HEX.test(keeper) ? { keeper: voice(keeper).pub } : {}), ...(typeof place === 'string' ? { place: { ref: place } } : {}) };
};

const texts = (v: unknown): v is readonly string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isCommit = (y: unknown): boolean => { const c = y as Readonly<Record<string, unknown>> | null; return typeof c === 'object' && c !== null && typeof c['by'] === 'string' && typeof c['note'] === 'string' && Array.isArray(c['ops']) && c['ops'].every((o) => typeof o === 'object' && o !== null); };
/** Reads the shape of a pack before anything is made of it. */
function shaped(pack: Pack): Pack {
  const p = pack as unknown as Readonly<Record<string, unknown>> | null, no = (what: string): never => { throw new Refusal('not-a-pack', `This is not a world this engine can read: ${what}.`, 'Compare it with one of the packs that came with the engine.'); };
  if (typeof p !== 'object' || p === null || p['pack'] !== 1) return no('it does not begin with pack: 1');
  try { canonical(p); } catch (e) { if (e instanceof Refusal) return no(`there is something in it that cannot be written down. ${e.message.replace(/\.$/, '')}`); throw e; }
  for (const k of ['id', 'title', 'inversion', 'credit', 'license']) if (typeof p[k] !== 'string') no(`it has no ${k}`);
  if (!Array.isArray(p['voices']) || !p['voices'].every((v) => typeof v === 'string' && v !== '')) no('its voices are not a list of names');
  const open = p['open'] as Readonly<Record<string, unknown>> | undefined;
  if (typeof open !== 'object' || open === null || typeof open['universe'] !== 'string' || typeof open['place'] !== 'string' || (open['as'] !== undefined && typeof open['as'] !== 'string')) no('it does not say where it opens');
  const us = p['universes'];
  if (!Array.isArray(us) || us.length === 0) return no('it has no universes');
  us.forEach((x: unknown, i) => {
    const u = x as Readonly<Record<string, unknown>> | null;
    if (typeof u !== 'object' || u === null || ['id', 'name', 'why', 'how', 'keeper'].some((k) => typeof u[k] !== 'string') || !Array.isArray(u['commits'])) return no(`universe ${i + 1} lacks an id, a name, a why, a how, a keeper or commits`);
    if (u['from'] !== undefined && !texts(u['from'])) no(`what ${String(u['name'])} comes from is not a list of names`);
    (u['commits'] as readonly unknown[]).forEach((y, n) => { if (!isCommit(y)) no(`commit ${n + 1} of ${String(u['name'])} lacks who it is by, a note or a list of ops`); });
  });
  const later = p['later'];
  if (later !== undefined && !Array.isArray(later)) no('what is said later in it is not a list');
  (later as readonly unknown[] | undefined ?? []).forEach((x) => {
    const l = x as Readonly<Record<string, unknown>> | null;
    if (typeof l !== 'object' || l === null || typeof l['universe'] !== 'string' || !Array.isArray(l['commits'])) return no('something said later in it lacks a universe or commits');
    (l['commits'] as readonly unknown[]).forEach((y, n) => { if (!isCommit(y)) no(`commit ${n + 1} of what is said later in ${String(l['universe'])} lacks who it is by, a note or a list of ops`); });
  });
  return pack;
}

const atOnce = <T>(all: Generator<void, T>): T => { for (;;) { const x = all.next(); if (x.done) return x.value; } };
/** Stops for a moment after each commit, for whoever has something else to do meanwhile. */
function* build(store: Store, pack: Pack, hand: Hand): Generator<void, readonly Built[]> {
  // What is said later is no part of what the ids are made of.
  const { later = [], ...first } = pack, salt = sha256(canonical(first)), grown = new Map<string, (c: PackCommit) => void>(), spoken = new Map<string, Dot[]>(), out: Built[] = [], moments = new Map<string, readonly (readonly Hex[])[]>(), ids = new Map<string, UniverseId>(), tags = new Map<string, Dot>(), known = new Set(pack.voices);
  const speaker = (name: string, at: At): Keys => { if (!known.has(name)) hand.wrong(at, `${name} is not among the voices of this pack.`, 'Add the name to `voices`, or correct it.'); return voice(name); };
  for (const u of pack.universes) {
    const at: At = { u };
    if (ids.has(u.id)) hand.wrong(at, `There are two universes with the id ${u.id}.`, 'Give one of them another.');
    const from = (u.from ?? []).flatMap((ref) => {
      const m = /^(.*?)(?:@(\d+))?$/.exec(ref), name = m?.[1] ?? ref, all = moments.get(name), n = m?.[2] === undefined ? undefined : Number(m[2]), id = ids.get(name);
      const heads = all?.[n ?? all.length - 1];
      if (id === undefined || !heads) { hand.wrong(at, `It comes from ${ref}, which ${all ? `has only ${all.length - 1} commits` : 'is not a universe before it in this pack'}.`, 'Name an earlier universe, and a commit it has.'); return []; }
      return [{ u: id, heads: uniq(heads) }];
    });
    const how = u.how;
    if (how !== 'root' && how !== 'fork' && how !== 'converge') { hand.wrong(at, `It begins by ${JSON.stringify(how)}, which is not a way to begin.`, 'A universe is a root, a fork or a converge.'); continue; }
    if (how === 'root' ? from.length > 0 : how === 'fork' ? from.length !== 1 : from.length < 2) { hand.wrong(at, `A ${how} comes from ${how === 'root' ? 'nothing' : how === 'fork' ? 'one universe' : 'two or more'}, and this names ${from.length}.`, 'Correct `how`, or `from`.'); if (how !== 'root' && from.length === 0) continue; }
    const keeper = speaker(u.keeper, at), charter = made(at, () => hand.charter({ name: u.name, keepers: [keeper.pub], quorum: 1, public: true, how, why: u.why, salt, ...(how === 'root' || from.length === 0 ? {} : { from }) }, keeper));
    if (!charter) continue;
    if (out.some((x) => x.charter.id === charter.id)) hand.wrong(at, 'Nothing tells it apart from another universe of this pack.', 'Give it another name, or say why it is there.');
    ids.set(u.id, charter.id);
    let heads: readonly Hex[] = how === 'root' ? [grammarCommit().id] : store.frontier(from.flatMap((f) => f.heads)), commits = 0;
    const stood: (readonly Hex[])[] = [heads];
    const past = store.closure(heads);
    const put = (body: Omit<CommitBody, 'v' | 'author' | 'parents'>, who: Keys): Hex => { const id = hand.commit({ parents: heads, ...body }, who); heads = [id]; past.add(id); commits++; return id; };
    for (const [n, c] of u.commits.entries()) if (n in u.commits) { /* A list put together by hand may have a gap in it. */ write(u, c, n, charter, keeper, put, past); stood.push(heads); yield; }
    // Two histories that nobody has spoken over yet are still two; bringing them together is itself a saying.
    if (heads.length > 1) { put({ ops: [], note: u.why.slice(0, LIMITS.text), cause: 'love' }, keeper); stood[stood.length - 1] = heads; }
    moments.set(u.id, stood);
    out.push({ u, charter, get heads() { return heads; }, get commits() { return commits; } });
    let said = u.commits.length; grown.set(u.id, (c) => { write(u, c, said++, charter, keeper, put, past); });
  }
  // Last of all, so that whatever comes from one of these comes from it as it was.
  for (const l of later) {
    const more = grown.get(l.universe);
    if (!more) { hand.wrong({}, `Something is said later in ${l.universe}, which is not a universe of this pack.`, `Name one of ${[...grown.keys()].join(', ')}.`); continue; }
    for (const c of l.commits) { more(c); yield; }
  }
  return out;

  /** Something made of the pack, or, where it cannot be, a note of where that was. */
  function made<T>(at: At, make: () => T): T | null { try { return make(); } catch (e) { if (!(e instanceof Refusal) || e.reason !== 'malformed') throw e; hand.wrong(at, e.message, e.next); return null; } }
  /** One commit of a pack, as however many it takes: an op may point at another in the same breath, and a saying can only name one that has been said. */
  function write(u: PackUniverse, c: PackCommit, n: number, charter: Charter, keeper: Keys, put: (body: Omit<CommitBody, 'v' | 'author' | 'parents'>, who: Keys) => Hex, past: ReadonlySet<Hex>): void {
    const who = speaker(c.by, { u, commit: n });
    let ops: Op[] = [], places: number[] = [], size = 0;
    const fresh = new Map<string, number>(), flush = (): void => {
      if (ops.length === 0) return;
      const body = { ops, note: c.note, ...(c.cause !== undefined ? { cause: c.cause } : {}) };
      const fits = (one: Op): Refusal | null => { try { commitId({ parents: [], ops: [one] }, who.pub); return null; } catch (e) { if (e instanceof Refusal) return e; throw e; } };
      let bad = false;
      try { commitId({ parents: [], ...body }, who.pub); } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        const at = ops.map((o, i) => ({ i: places[i] as number, e: fits(o) })).filter((x) => x.e !== null);
        if (at.length === 0) { hand.wrong({ u, commit: n }, e.message, e.next); bad = true; }
        for (const x of at) hand.wrong({ u, commit: n, op: x.i }, (x.e as Refusal).message.replace(/^Op 0(?=:| )/, 'It').replace(/^It: /, ''), (x.e as Refusal).next);
        const wrong = new Set(at.map((x) => x.i)), kept = ops.map((o, i) => ({ o, i: places[i] as number })).filter((x) => !wrong.has(x.i));
        for (const [t, i] of fresh) { const was = places[i] as number; if (wrong.has(was)) fresh.delete(t); else fresh.set(t, kept.findIndex((x) => x.i === was)); }
        ops = kept.map((x) => x.o);
      }
      const id = bad || ops.length === 0 ? null : made({ u, commit: n }, () => put({ ...body, ops }, who));
      if (id !== null) for (const [t, i] of fresh) tags.set(t, `${id}/${i}`);
      if (id !== null) ops.forEach((o, i) => { if (o.op === 'say') { const k = `${o.s} ${o.p}`, l = spoken.get(k); if (l) l.push(`${id}/${i}`); else spoken.set(k, [`${id}/${i}`]); } });
      ops = []; places = []; size = 0; fresh.clear();
    };
    const listed = (o: PackOp, k: 'over' | 'because' | 'dots'): readonly string[] => { const v: unknown = (o as Readonly<Record<string, unknown>>)[k]; return texts(v) ? v : []; };
    const named = (o: PackOp, k: 'over' | 'because' | 'dots', i: number, must: boolean): Dot[] => (texts((o as Readonly<Record<string, unknown>>)[k] ?? []) ? listed(o, k) : (hand.wrong({ u, commit: n, op: i }, `Its ${k} is not a list of tags.`, `Write ${k}: ["#a-tag"].`), [])).flatMap((t) => {
      // What came out without a tag cannot be given one without becoming another world, so what is said later may name it by whom and what it is said of.
      if (n >= u.commits.length && k === 'over' && !t.startsWith('#')) { const all = (spoken.get(t) ?? []).filter((d) => past.has(d.slice(0, 64))); if (all.length > 0) return all; }
      const dot = t.startsWith('#') ? tags.get(t.slice(1)) : undefined;
      if (dot === undefined) { hand.wrong({ u, commit: n, op: i }, `It names ${t}, and nothing before it is tagged that.`, 'Tag what it means, or correct the tag. A tag is named with # before it.'); return []; }
      // Over something this universe never heard, it would quietly do nothing.
      if (must && !past.has(dot.slice(0, 64))) { hand.wrong({ u, commit: n, op: i }, `It names ${t}, which was said in a universe this one does not come from.`, 'Name something from its own past, or add that universe to `from`.'); return []; }
      return [dot];
    });
    if (c.ops.length === 0) { made({ u, commit: n }, () => put({ ops: [], note: c.note, ...(c.cause !== undefined ? { cause: c.cause } : {}) }, who)); return; }
    c.ops.forEach((o, i) => {
      if ([...listed(o, 'over'), ...listed(o, 'because'), ...listed(o, 'dots')].some((t) => fresh.has(t.slice(1)))) flush();
      const at: At = { u, commit: n, op: i }, made = convert(o, at, i), length = JSON.stringify(made ?? '').length + 1;
      if (!made) return;
      // Counted in letters, and a letter can be up to three bytes, so a third of the room is never too much.
      if (ops.length >= LIMITS.ops || size + length > LIMITS.commitBytes / 3 - 4000) flush();
      const tag = 'tag' in o ? o.tag : undefined;
      if (tag !== undefined) { if (tags.has(tag) || fresh.has(tag)) hand.wrong(at, `Two things are tagged ${tag}.`, 'Give one of them another tag.'); else fresh.set(tag, ops.length); }
      ops.push(made); places.push(i); size += length;
    });
    flush();

    function convert(o: PackOp, at: At, i: number): Op | null {
      const mine = (r: unknown): { readonly ratify?: UniverseId } => {
        if (r === undefined) return {};
        const id = typeof r !== 'string' ? undefined : ids.get(r) ?? (HEX.test(r) ? r : undefined);
        if (id === undefined) { hand.wrong(at, `It overturns a founding claim for ${canonical(r).slice(0, 60)}, which is not a universe of this pack so far.`, `Write ratify: "${u.id}".`); return {}; }
        return { ratify: id };
      };
      switch (o.op) {
        case undefined: case 'say': {
          const { op: _op, tag: _tag, over: _over, because: _because, ratify, ...rest } = o as Extract<PackOp, { readonly s: Id }>, k = named(o, 'over', i, true), w = named(o, 'because', i, false);
          return { op: 'say', ...rest, ...(rest.p === 'leads-to' ? { o: keyed(rest.o) } : {}), ...(k.length > 0 ? { over: k } : {}), ...(w.length > 0 ? { because: w } : {}), ...mine(ratify) };
        }
        case 'law': return { op: 'law', law: o.law };
        case 'same': return { op: 'same', a: o.a, b: o.b };
        case 'unsay': { const k = named(o, 'over', i, true); return k.length > 0 ? { op: 'unsay', over: k, ...(o.ratify ? { ratify: charter.id } : {}) } : null; }
        case 'hold': { const k = named(o, 'dots', i, true); return k.length > 0 ? { op: 'hold', dots: k, ...(o.why !== undefined ? { why: o.why } : {}) } : null; }
        case 'ratify': { const k = named(o, 'dots', i, true); return k.length > 0 ? { op: 'ratify', u: charter.id, dots: k } : null; }
        default: hand.wrong(at, `It is of a kind nobody here knows: ${JSON.stringify((o as { readonly op: unknown }).op)}.`, 'An op is say, unsay, same, law, hold or ratify.'); return null;
      }
    }
  }
}

/**
 * Signs the pack's commits as its voices and adds them. Same pack, same ids, everywhere. Its voices' keys are public phrases, so its charters say `public`
 * and its universes are sealed at the heads the pack gives them; the salt is the sha256 of the pack, so a new edition is a new universe. Only what is said `later` is left
 * out of it: with that, the same universes go on.
 * A `keeper` in a `leads-to` claim is written as that voice's public key, and a `place` as a reference. Throws a Refusal naming the op that is wrong.
 */
export const loadPack = (store: Store, pack: Pack): LoadedPack => atOnce(loading(store, pack));
/** The same a commit at a time. The store is given nothing until all of it is made, and then all of it at once. */
export function* loading(store: Store, pack: Pack): Generator<void, LoadedPack> {
  shaped(pack);
  // Built to one side first, so that a pack with a mistake in it leaves nothing behind.
  const side = new Store(), g = grammarCommit();
  side.ingest({ commits: [g] });
  const take = (b: Parameters<Store['ingest']>[0]): void => { const r = side.ingest(b).refused[0]; if (r) throw new Refusal('not-taken', r.why, r.next); };
  const built = yield* build(side, pack, {
    charter: (body, keys) => {
      const had = store.charters.get(charterId(body, keys)), c = had ?? makeCharter(body, keys);
      take({ charters: [c] });
      return c;
    },
    commit: (body, keys) => {
      const id = commitId(body, keys.pub), c = store.commits.get(id) ?? makeCommit(body, keys);
      take({ commits: [c] });
      return id;
    },
    wrong: (at, says, next) => { throw new Refusal('wrong-in-pack', `${place(at)}: ${says}`, next); },
  });
  const universes = new Map(built.map((b) => [b.u.id, b.charter.id])), open = universes.get(pack.open.universe);
  if (open === undefined) throw new Refusal('wrong-in-pack', `The pack opens in ${pack.open.universe}, and has no universe of that id.`, `Open it in one of ${[...universes.keys()].join(', ')}.`);
  // One that is here already goes on to what has been said later in it, and an earlier printing does not take it back.
  const goesOn = (b: Built, had: readonly Hex[]): boolean => { const past = side.closure(b.heads); return had.every((h) => past.has(h)) && !b.heads.every((h) => had.includes(h)); };
  const fresh = built.filter((b) => !(store.sealed(b.charter.id) && store.charters.has(b.charter.id)) || goesOn(b, store.heads(b.charter.id)));
  const into = (b: Parameters<Store['ingest']>[0]): void => { const r = store.ingest(b).refused[0]; if (r) throw new Refusal('not-taken', r.why, r.next); };
  into({ charters: built.map((b) => b.charter), commits: [...side.commits.values()] });
  for (const b of fresh) store.seal(b.charter.id, b.heads);
  into({ heads: fresh.map((b) => makeHead({ u: b.charter.id, heads: b.heads, seq: b.commits }, voice(b.u.keeper))) });
  return { pack, universes, open: { u: open, place: pack.open.place, as: pack.open.as ?? null } };
}
const charterId = (body: Parameters<typeof makeCharter>[0], keys: Keys): UniverseId => sha256(canonical({ ...body, v: 1, by: keys.pub, keepers: uniq(body.keepers), ...(body.from ? { from: body.from.map((f) => ({ u: f.u, heads: uniq(f.heads) })) } : {}) }));

// ── reading it over ─────────────────────────────────────────────────────────────────────

/** What a pack gets wrong or leaves hanging. Grave: something in play will not work, or will not be there. */
type Note = { readonly where: string; readonly says: string; readonly grave: boolean };
/** Predicates that put a thing somewhere or lead somewhere: pointing at nothing, they lose it. */
const LEADS: ReadonlySet<string> = new Set(['within', 'leads']);
const TYPES: Readonly<Record<string, readonly [string, (o: Val) => boolean]>> = {
  text: ['text', (o) => typeof o === 'string'], word: ['one word', (o) => typeof o === 'string' && o !== '' && !/\s/.test(o)], number: ['a number', (o) => typeof o === 'number'], yes: ['true or false', (o) => typeof o === 'boolean'],
  ref: ['the entry it points at, as {ref}', (o) => isRef(o)], point: ['[x, z]', (o) => numbers(o, 2)], size: ['[width, height, depth]', (o) => numbers(o, 3)], json: ['a list or a set of named fields', (o) => typeof o === 'object' && o !== null],
};
const numbers = (o: Val, n: number): boolean => Array.isArray(o) && o.length === n && o.every((x: Val) => typeof x === 'number');
const fields = (o: Val | undefined): Readonly<Record<string, Val>> => (typeof o === 'object' && o !== null && !Array.isArray(o) ? (o as Readonly<Record<string, Val>>) : {});
const anywhere = (o: Val, test: (x: Val) => boolean): boolean => test(o) || (typeof o === 'object' && o !== null && Object.values(o).some((x) => anywhere(x as Val, test)));

/**
 * Everything a careful editor would send back: dangling refs and tags, unknown forms, deeds with no cost and no reason, places with no arrival, a rift with
 * no `leads-to`, a thread with stakes and neither `after` nor `lost`, a deed in claims that carries a world act, a site meant to block or bear with fewer names than `firm`.
 */
export function checkPack(pack: Pack): readonly { readonly where: string; readonly says: string; readonly grave: boolean }[] {
  const out: Note[] = [], note = (where: string, says: string, grave: boolean): void => { if (!out.some((x) => x.where === where && x.says === says)) out.push({ where, says, grave }); };
  try { shaped(pack); } catch (e) { if (e instanceof Refusal) return [{ where: 'The pack', says: `${e.message} ${e.next}`, grave: true }]; throw e; }
  for (const [k, what] of [['title', 'a title'], ['inversion', 'the one thing it turns over'], ['credit', 'whose work it is'], ['license', 'on what terms it may be used']] as const) if (pack[k].trim() === '') note('The pack', `It does not give ${what}.`, true);

  // Its commits are not signed: they are only read, and go no further than here.
  const store = new Store(), g = grammarCommit();
  store.commits.set(g.id, g);
  const built = atOnce(build(store, pack, {
    charter: (body, keys) => { const c = makeCharter(body, keys); store.charters.set(c.id, c); return c; },
    commit: (body, keys) => { const parents = uniq(body.parents), id = commitId(body, keys.pub); store.commits.set(id, { ...body, v: 1, author: keys.pub, parents, id, sig: '' }); return id; },
    wrong: (at, says, next) => { note(place(at), `${says} ${next}`, true); },
  }));
  const spoken = new Set([...pack.universes.flatMap((u) => [u.keeper, ...u.commits.map((c) => c.by)]), ...(pack.later ?? []).flatMap((l) => l.commits.map((c) => c.by))]);
  for (const v of pack.voices) if (!spoken.has(v)) note('The pack', `${v} is listed as a voice and never speaks.`, false);

  const worlds = new Map(built.map((b) => { const view = viewOf(store, b.charter.id, b.heads); return [b.charter.id, { b, view, world: worldOf(view, canon(store, view)) }]; }));
  for (const w of worlds.values()) read(w.b, w.view, w.world);
  const opens = built.find((b) => b.u.id === pack.open.universe), first = opens && worlds.get(opens.charter.id);
  if (!first) note('The pack', `It opens in ${pack.open.universe}, and has no universe of that id.`, true);
  else {
    if (first.world.get(pack.open.place, 'kind') !== 'place') note('The pack', `It opens at ${pack.open.place}, which is not a place in ${first.b.u.name}.`, true);
    if (pack.open.as !== undefined && first.world.get(pack.open.as, 'kind') !== 'person') note('The pack', `It opens as ${pack.open.as}, who is not a person in ${first.b.u.name}.`, true);
  }
  return out.sort((a, b) => Number(b.grave) - Number(a.grave));

  function read(b: Built, view: View, world: World): void {
    const at = (s: Id): string => `${b.u.name}: ${s}`, has = (s: Id): boolean => view.of(s).length > 0, seen = new Set<string>();
    for (const p of view.paradoxes) if (p.kind === 'dangling' && p.about !== undefined) {
      const about = p.facts.flatMap((k) => view.fact(k) ?? []);
      note(at(uniq(about.map((f) => f.s)).slice(0, 3).join(', ')), `Points at ${p.about}, and nobody has said what that is.`, about.some((f) => LEADS.has(f.p)));
    } else if (p.kind === 'unfounded') note(at(p.about ?? ''), p.says, false);
    else if (!p.held) note(at(p.about ?? ''), `Left open: ${p.says}`, false);
    for (const x of view.asks) note(b.u.name, `${x.says} Whoever says so does not keep ${b.u.name}, so it does nothing here.`, true);
    for (const f of view.facts) {
      const row = PREDICATES.get(f.p), type = row && TYPES[row.type];
      if (!row && !seen.has(f.p)) { seen.add(f.p); note(b.u.name, `"${f.p}" is not a question this engine asks. It is kept and shown, and nothing acts on it.`, false); }
      if (type && !type[1](f.o)) note(at(f.s), `Its ${f.p} should be ${type[0]}, and is ${canonical(f.o).slice(0, 60)}.`, true);
      if (f.in !== undefined && !has(f.in)) note(at(f.s), `Said according to ${f.in}, and nobody has said who or what that is.`, false);
      if (f.p === 'form' && typeof f.o === 'string' && !FORM.has(f.o)) note(at(f.s), `There is no painter for the form ${f.o}, so it would be drawn as a grey sketch.`, true);
      if (f.p === 'kind' && typeof f.o === 'string' && !CHAPTER_OF_KIND.has(f.o)) note(at(f.s), `It is a ${f.o}, and no chapter of the Codex has those.`, false);
      const refs = new Set<Id>();
      anywhere(f.o, (x) => { if (isRef(x)) refs.add(x.ref); return false; });
      for (const r of refsIn(f.o)) if (!refs.has(r) && !has(r)) note(at(f.s), `Its ${f.p} mentions [[${r}]], and there is no such entry.`, false);
    }
    const firm = (place: Id | undefined): number => (place === undefined ? undefined : num(world.get(place, 'firm'))) ?? num(world.get(WORLD, 'firm')) ?? 0, home = (s: Id): Id | undefined => { const w = world.get(s, 'within'); return isRef(w) ? w.ref : undefined; };
    const filled = new Set([...world.kind('site'), ...world.kind('thing'), ...world.kind('person'), ...world.kind('creature')].flatMap((s) => home(s) ?? []));
    for (const p of world.kind('place')) if (filled.has(p) && world.get(p, 'start') === undefined) note(at(p), 'There are things here, and nowhere for a visitor to arrive. Give it a start.', true);
    for (const s of world.kind('site')) {
      const form = world.get(s, 'form'), foot = typeof form === 'string' ? FORM.get(form) : undefined, where = home(s), need = firm(where), names = new Set(world.all(s, 'vouched').map((o) => (isRef(o) ? o.ref : ''))).size;
      if (form === 'rift') door(s, world.get(s, 'leads-to'));
      if (where === undefined) note(at(s), 'It is a site, and is within no place, so nobody will ever see it.', world.get(s, 'at') !== undefined);
      else {
        const span = num(world.get(where, 'span')) ?? 80, spot = world.get(s, 'at');
        if (numbers(spot ?? null, 2) && (spot as readonly number[]).some((x) => Math.abs(x) > span / 2)) note(at(s), `It stands at ${canonical(spot)}, outside ${where}, which is ${span} metres across.`, true);
        if (foot && foot.foot !== 'none' && foot.group !== 'sign' && names < need) note(at(s), `It is meant to ${foot.foot === 'deck' ? 'bear' : 'block'}, and has ${names} ${names === 1 ? 'name' : 'names'} of the ${need} a thing needs here, so it does not.`, false);
      }
    }
    for (const d of world.kind('deed')) {
      const costs = world.get(d, 'costs'), free = world.text(d, 'costless-because').trim() !== '';
      if ((costs === undefined || (Array.isArray(costs) && costs.length === 0)) && !free) note(at(d), 'It costs nothing, and does not say why. Give it a cost, or costless-because.', true);
    }
    for (const d of [...world.kind('deed'), ...world.kind('law')]) for (const p of ['does', 'costs']) {
      const o = world.get(d, p);
      if (o !== undefined && anywhere(o, (x) => typeof x === 'object' && x !== null && !Array.isArray(x) && Object.hasOwn(x, 'world'))) note(at(d), `What it ${p === 'does' ? 'does' : 'costs'} reaches outside the simulation, and only the engine's own deeds may. It will be left out.`, true);
    }
    // A pattern that cannot be read is not waited for, or holds for everything, and nobody who plays it can tell why.
    const list = (v: Val | undefined): readonly Val[] => (Array.isArray(v) ? v as readonly Val[] : v === undefined ? [] : [v]), broken = (s: Id, what: string, v: Val | undefined, reads: (v: Val | undefined) => unknown, does: string): void => {
      if (v === undefined || reads(v) !== null) return; const bad = list(v).find((x) => reads([x]) === null);
      if (bad === undefined && list(v).length > LONGEST) { note(at(s), `${what} has ${list(v).length} parts, and ${LONGEST} are the most that are read. None of it is read as it is. Say it in fewer.`, true); return; }
      note(at(s), `${what} is not ${does} this engine can read: ${canonical(bad ?? v).slice(0, 120)}. ${does === 'a pattern' ? 'A list of patterns must all hold; for one of several write any.' : 'Write what it sets, adds, gives or says.'}`, true);
    };
    const pattern = (s: Id, what: string, v: Val | undefined): void => { broken(s, what, v, readConds, 'a pattern'); }, effect = (s: Id, what: string, v: Val | undefined): void => { broken(s, what, v, readEffects, 'an effect'); };
    for (const d of [...world.kind('deed'), ...world.kind('law')]) { pattern(d, 'What it is done to', world.get(d, 'on')); pattern(d, 'What it needs', world.get(d, 'needs-that')); effect(d, 'What it costs', world.get(d, 'costs')); effect(d, 'What it does', world.get(d, 'does')); }
    for (const f of view.facts) if (f.p === 'wants') pattern(f.s, 'What they want', fields(f.o)['that']); else if (f.p === 'tells') pattern(f.s, 'When they say what they tell', fields(f.o)['when']);
    for (const t of world.kind('thread')) {
      const lost = fields(world.get(t, 'lost')), steps = world.get(t, 'step');
      list(steps).forEach((x, i) => { const s = fields(x), n = `What step ${i + 1}`; pattern(t, `${n} waits for`, s['done']); pattern(t, `${n} is undone by`, s['undone']); for (const g of list(s['gone'])) pattern(t, `${n} says why when`, fields(g)['when']); for (const g of list(s['instead'])) pattern(t, `${n} says something else when`, fields(g)['when']); pattern(t, `${n} points at by`, fields(s['at'])['that']); if (typeof x !== 'string' && typeof s['text'] !== 'string') note(at(t), `Step ${i + 1} says nothing. Give it a text.`, true); });
      effect(t, 'What comes after it', world.get(t, 'after')); pattern(t, 'What loses it', lost['when']); effect(t, 'What losing it does', lost['then']);
      if (world.get(t, 'step') === undefined) note(at(t), 'It is a thread with no steps, so nobody can follow it.', true);
      if (world.get(t, 'stakes') !== undefined && world.get(t, 'after') === undefined && world.get(t, 'lost') === undefined) note(at(t), 'It has stakes, and nothing changes whether it is done or lost. Give it an after, or a lost.', true);
    }

    function door(s: Id, o: Val | undefined): void {
      const to = fields(o), name = to['universe'], keeper = to['keeper'], spot = to['place'];
      if (typeof name !== 'string' || typeof keeper !== 'string') { note(at(s), 'It is a rift, and does not say what it opens on. Give it a leads-to with a universe, a keeper and a place.', true); return; }
      const there = [...worlds.values()].find((w) => w.b.charter.name === name && w.b.charter.by === keeper);
      if (!there) { note(at(s), built.some((x) => x.charter.name === name) ? `It opens on ${name}, and names another keeper than ${name} has here.` : `It opens on ${name}, which is not in this pack. It will be dark until someone brings it.`, built.some((x) => x.charter.name === name)); return; }
      if (!isRef(spot)) note(at(s), `Where it comes out should be the place itself, as {ref}, and is ${canonical(spot ?? null).slice(0, 60)}.`, true);
      else if (there.world.get(spot.ref, 'kind') !== 'place') note(at(s), `It comes out at ${spot.ref}, which is not a place in ${name}.`, true);
    }
  }
}
const num = (o: Val | undefined): number | undefined => (typeof o === 'number' ? o : undefined);

// ── writing one out ─────────────────────────────────────────────────────────────────────

/** A universe as a one-universe pack, its history flattened to what still stands. */
export function packOf(store: Store, u: UniverseId): Pack {
  const view = viewOf(store, u), charter = store.charters.get(u) as Charter, lapsed = new Set(lapse(view)), facts = view.facts.filter((f) => !lapsed.has(f.k)), world = worldOf(view, canon(store, view));
  // A key has no name of its own; one made from a public phrase has the phrase.
  const names = new Map<Pubkey, string>(), named = (k: Pubkey): string => { let n = names.get(k); if (n === undefined) names.set(k, n = voiceOf(k) ?? `Voice ${k.slice(0, 8)}`); return n; };
  const keeper = named(charter.by), tags = new Map<string, string>(), needed = new Set<string>(), commits: PackCommit[] = [], turns = inTurn(view, facts), held = view.paradoxes.filter((p) => p.held && p.facts.length > 0 && p.facts.every((k) => !lapsed.has(k)));
  for (const now of turns) for (const x of now) for (const k of x.on) needed.add(k);
  for (const p of held) for (const k of p.facts) needed.add(k);
  const op = (f: Fact, on: readonly string[], tag: boolean, axiom: boolean): PackOp => {
    if (tag) tags.set(f.k, `c${tags.size + 1}`);
    return {
      ...(tag ? { tag: tags.get(f.k) as string } : {}), s: f.s, p: f.p, o: f.o, ...(f.t ? { t: f.t } : {}), ...(f.in !== undefined ? { in: f.in } : {}), ...(f.m !== 'Asserted' ? { m: f.m } : {}), ...(axiom ? { axiom: true } : {}),
      ...(on.length > 0 ? { because: on.map((k) => `#${tags.get(k) as string}`) } : {}),
    };
  };
  for (const now of turns) {
    const spoke = new Map<string, PackOp[]>(), say = (who: string, o: PackOp): void => { const l = spoke.get(who); if (l) l.push(o); else spoke.set(who, [o]); };
    // Everyone who said it says it again, so that it is as far in focus there as here. A founding claim has to be a keeper's.
    for (const { f, on } of now) uniq([...f.who.map(named), ...(f.axiom ? [keeper] : [])]).forEach((who, i) => { say(who, op(f, on, i === 0 && needed.has(f.k), f.axiom && who === keeper)); });
    for (const [who, ops] of [...spoke].sort((a, b) => by(a[0], b[0]))) commits.push({ by: who, note: 'What still stands.', ops });
  }
  const last: PackOp[] = [...ownLaws(view).map((law): PackOp => ({ op: 'law', law })), ...held.map((p): PackOp => ({ op: 'hold', dots: p.facts.map((k) => `#${tags.get(k) as string}`) }))];
  if (last.length > 0) commits.push({ by: keeper, note: 'The laws it keeps, and what it lets stand.', ops: last });
  const id = charter.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || short(charter.name);
  return {
    pack: 1, id, title: charter.name, inversion: world.text(WORLD, 'inversion', charter.why ?? ''), credit: `${charter.name}, as it stood at ${view.heads.map((h) => h.slice(0, 12)).join(' and ')}. Said by ${uniq(commits.map((c) => c.by)).join(', ')}.`,
    license: 'Ask whoever wrote it.', voices: uniq([keeper, ...names.values()]), open: { universe: id, place: frontOf(world) ?? WORLD },
    universes: [{ id, name: charter.name, why: charter.why ?? '', how: 'root', keeper, commits }],
  };
}
/**
 * The universe a `leads-to` claim means here: the newest charter of that name with that keeper, or null when this device has not met it. One that came with the page
 * goes before any other, since its keeper's key is public, and one that only names that keeper is not theirs.
 */
export function through(store: Store, to: { readonly universe: string; readonly keeper: string }): UniverseId | null {
  const far = (c: Charter): number => store.heads(c.id).reduce((n, h) => Math.max(n, store.depth(h)), -1);
  return [...store.charters.values()].filter((c) => c.name === to.universe && store.took(c.id, to.keeper)).map((c) => ({ id: c.id, held: store.sealed(c.id) ? 1 : 0, far: far(c) })).sort((a, b) => b.held - a.held || b.far - a.far || by(a.id, b.id))[0]?.id ?? null;
}
