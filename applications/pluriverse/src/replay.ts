/** Playthroughs as evidence: record, replay, check, and turn what happened into claims. */
import type { Commit, Dot, Fact, Hex, Id, Intent, Offered, Op, Place, PlayRecord, Pubkey, Say, Sim, Trial, UniverseId, Val, View, World } from './types.js';
import { Store } from './store.js';
import { Refusal, by, canonical, makeCommit, short, uniq, voice } from './bytes.js';
import { ENGINE, LIMITS, isRef } from './vocab.js';
import { holdsAt, refsIn, viewOf } from './view.js';
import { EVEN, canon } from './lens.js';
import { readings, worldOf } from './settle.js';
import { compile } from './place.js';
import { TRACK, createSim, ledgerOf, visitorId } from './sim.js';
import type { Entry } from './sim.js';
import { GONE, SWORE, idOf, parseDeed, sameVal } from './deeds.js';

/** What was done in a run by beings that were not rules, in order. A fall and the end of a thread are not deeds. */
function deedsOf(sim: Sim): PlayRecord['did'] {
  const known = new Set(sim.deeds.map((d) => d.id));
  return ledgerOf(sim).entries.filter((e) => e.driven && known.has(parseDeed(e.deed).base)).map((e) => [e.who, e.deed, e.on] as const);
}
/** `part`: whose doings the author answers for, where others walked too. */
export function record(sim: Sim, u: UniverseId, heads: readonly Hex[], part?: Id): PlayRecord {
  const { world } = sim;
  return {
    engine: ENGINE, u, heads: uniq(heads), place: sim.place.id, year: world.year, ...(world.through === null ? {} : { through: world.through }), out: uniq(world.reading.out), from: sim.place.hash,
    clock: sim.clock, cast: sim.cast, ticks: sim.state.tick - sim.clock, log: [...sim.log], did: deedsOf(sim), to: sim.hash(), ...(part === undefined ? {} : { part }),
  };
}
/** What a run begins from: all of its record that is known before anybody has taken a step. */
export type Beginning = Pick<PlayRecord, 'u' | 'heads' | 'place' | 'year' | 'through' | 'out' | 'clock' | 'cast'>;
/** The place and world a run was played in, rebuilt from the heads it names, read as its universe reads them. */
export function stage(store: Store, play: Beginning, ear?: Id): { readonly sim: Sim; readonly view: View } {
  const view = viewOf(store, play.u, play.heads);
  // Read evenly: whom somebody listens to is theirs, and would give each of them a different ending.
  const world = worldOf(view, canon(store, view, EVEN), { year: play.year, reading: { id: short(uniq(play.out)), out: play.out, name: 'as it was played' }, ...(play.through === undefined ? {} : { through: play.through }) });
  return { sim: createSim(compile(world, play.place, view), world, { cast: play.cast, clock: play.clock, ear }), view };
}
/** What a log says at each tick. */
function script(log: PlayRecord['log']): ReadonlyMap<number, (readonly [Id, Intent])[]> {
  const at = new Map<number, (readonly [Id, Intent])[]>();
  for (const [t, who, i] of log) { const l = at.get(t); if (l) l.push([who, i]); else at.set(t, [[who, i]]); }
  return at;
}

const many = (n: number, one: string, more = `${one}s`): string => `${String(n).replace(/\B(?=(\d{3})+$)/g, ',')} ${n === 1 ? one : more}`;
/** What a replay takes on trust. */
function trusted(sim: Sim, play: PlayRecord, author: Pubkey): string[] {
  const { place } = sim, out: string[] = [], first = ledgerOf(sim).first, name = (id: Id): string => sim.world.text(id, 'name', place.sites.find((s) => s.id === id)?.name ?? id);
  for (const m of play.cast) {
    const who = m.name ?? name(m.who), home = place.beings.find((b) => b.id === m.who)?.at ?? place.start;
    if (m.driver !== 'rule') out.push(`Who chose what ${who} did. The author says: ${m.driver === 'person' ? 'a person' : 'a model'}${m.by === undefined || m.by === author ? '' : `, with the key ${m.by.slice(0, 4)}…${m.by.slice(-4)}, which has not signed this`}.`);
    if (m.at && (m.at[0] !== home[0] || m.at[2] !== home[2])) out.push(`That ${who} began somewhere other than ${place.beings.some((b) => b.id === m.who) ? 'their own place' : 'the arrival'}.`);
    for (const x of m.carries ?? []) if (!sim.world.all(m.who, 'carrying').some((v) => idOf(v) === x) && first(m.who, 'carrying').some((v) => idOf(v) === x)) out.push(`That ${who} already had ${name(x)} in hand.`);
    if (m.did && m.did.length > 0) out.push(`What ${who} had done before this run began.`);
  }
  return out;
}
/** Whose part of a run somebody may answer for: what was driven with their own key. Null when that is what this one does. */
function notTheirs(play: PlayRecord, author: Pubkey): string | null {
  const { part } = play, driven = play.cast.filter((m) => m.driver !== 'rule');
  if (part === undefined) return driven.some((m) => m.by !== undefined && m.by !== author) ? 'Others walked in this run with keys of their own, and it answers for what they did as well.' : null;
  const m = driven.find((x) => x.who === part);
  return !m ? `It answers for ${part}, whom nobody drove.` : (m.by === undefined ? part === visitorId(author) : m.by === author) ? null : `It answers for ${m.name ?? part}, who was driven with another key.`;
}
/** What must be here before a run can be rebuilt, or null when all of it is. */
export function lacking(store: Store, play: Pick<PlayRecord, 'u' | 'heads'>): string | null {
  const todo = [play.u], seen = new Set<UniverseId>();
  for (let u = todo.pop(); u !== undefined; u = todo.pop()) {
    if (seen.has(u)) continue;
    seen.add(u);
    const c = store.charters.get(u);
    if (!c) return u === play.u ? 'The universe it was played in is not on this device.' : 'A universe that this one began from is not on this device.';
    todo.push(...(c.from ?? []).map((f) => f.u));
  }
  return play.heads.every((h) => store.commits.has(h)) ? null : 'Some of the history it was played in is not on this device.';
}
/**
 * Rebuilds the place from the run's own heads, replays the log and compares the end, the deeds done and the ops claimed. `unproved` lists what a replay
 * cannot show: who chose the inputs; a start away from the arrival or the being's own place; things in hand the lore does not give. Log entries by a
 * being labelled rule are refused. cannot-check: something it needs is not here.
 */
export function verifyPlay(store: Store, commit: Commit): { readonly result: 'same' | 'different' | 'cannot-check'; readonly why: string; readonly unproved: readonly string[]; readonly got?: Hex; readonly claimed: Hex; readonly ms: number } {
  const began = performance.now(), { play } = commit;
  const say = (result: 'same' | 'different' | 'cannot-check', why: string, unproved: readonly string[] = [], got?: Hex): ReturnType<typeof verifyPlay> =>
    ({ result, why, unproved, ...(got === undefined ? {} : { got }), claimed: play?.to ?? '', ms: Math.round(performance.now() - began) });
  if (!play) return say('cannot-check', 'Nobody walked anywhere in this commit, so there is nothing to replay.');
  if (play.engine !== ENGINE) return say('cannot-check', `It was played in ${play.engine}, and this is ${ENGINE}. Look for a copy of that engine.`);
  const lacks = lacking(store, play);
  if (lacks) return say('cannot-check', `${lacks} Take it in, then check again.`);
  if (!play.heads.every((h) => store.commits.has(commit.id) ? store.before(h, commit.id) : commit.parents.some((p) => store.commits.has(p) && store.before(h, p)))) return say('different', 'It says it was played in a history that this commit does not come after.');
  const ruled = play.log.find(([, who]) => play.cast.find((m) => m.who === who)?.driver === 'rule');
  if (ruled) return say('different', `Its log tells ${ruled[1]} what to do at tick ${ruled[0]}, and says that nobody did.`);
  const theirs = notTheirs(play, commit.author);
  if (theirs !== null) return say('different', theirs);
  let sim: Sim, view: View, unproved: string[] = [];
  try {
    ({ sim, view } = stage(store, play));
    unproved = trusted(sim, play, commit.author);
    if (sim.place.hash !== play.from) return say('different', 'The place it says it began in is not the place its history makes.', unproved);
    const at = script(play.log);
    for (let t = 0; t < play.ticks; t++) sim.step(at.get(t));
  } catch (e) {
    if (e instanceof Refusal) return say('different', `It cannot have happened. ${e.message}`, unproved);
    throw e;
  }
  const got = sim.hash(), ticks = many(play.ticks, 'tick');
  if (got !== play.to) return say('different', `Replayed ${ticks} and came to another ending.`, unproved, got);
  if (canonical(sim.log) !== canonical(play.log)) return say('different', 'Its log has entries that changed nothing, or lacks some that did.', unproved, got);
  if (canonical(deedsOf(sim)) !== canonical(play.did)) return say('different', 'The deeds it lists are not the deeds that were done.', unproved, got);
  if (canonical(project(sim, view, play.part)) !== canonical(commit.ops)) return say('different', 'The run is as it says, and what it claims came of it is not what came of it.', unproved, got);
  return say('same', `Replayed ${ticks}: same ending.`, unproved, got);
}

/** Feet leave a mark where they have gone this often in one run, and the squares one claim holds at most. */
const TROD = 3, SQUARES = 256;
/**
 * What the run changed, as claims. Each carries `because`: the dots of the unchanged facts it relied on and of the deed that did it. Relying on a claim
 * never says it: walking over a bridge does not make you a witness to it. Only what the player vouched for is said again, in full, on the side sworn to.
 * A visitor named by any claim is first given `kind person` and `name`. A carried thing is said as (who, carrying, thing) and loses its `at`. Feet leave
 * one `worn` claim per run, cells walked three times or more. Positions of persons, and `did`, are not history.
 *
 * `part`: only what that being did, of all who were driven, and what came about by itself. Whoever changed a thing last says how it is now, value by value. What the
 * world did, those who live in it, and the ground under everybody's feet are said alike by each who keeps the run, so that their parts together are what one keeper
 * of all of it would have said, claim for claim.
 */
export function project(sim: Sim, view: View, part?: Id): Op[] {
  const { state, world, place } = sim, ledger = ledgerOf(sim), out: Op[] = [], said = new Map<string, Fact[]>(), slotOf = (s: Id, p: string): string => `${s}\n${p}`;
  for (const f of world.facts) { const k = slotOf(f.s, f.p), l = said.get(k); if (l) l.push(f); else said.set(k, [f]); }
  const at = (s: Id, p: string): readonly Fact[] => said.get(slotOf(s, p)) ?? [], dots = (fs: readonly Fact[]): Dot[] => uniq(fs.flatMap((f) => view.fact(f.k)?.dots ?? f.dots)).slice(0, LIMITS.over);
  const body = new Set(state.beings.map((b) => b.id)), end = (s: Id, p: string): readonly Val[] => state.facts[s]?.[p] ?? ledger.first(s, p);
  const slots = new Map<string, readonly [Id, string]>(), doers = new Map<string, Entry[]>(), turns = new Map<string, { readonly e: Entry; readonly before: readonly Val[] }[]>(), mover = new Map<Id, Entry>();
  for (const e of ledger.entries) for (const [s, p, before] of e.sets) {
    const k = slotOf(s, p), l = doers.get(k), t = turns.get(k), turn = { e, before: before ?? [] };
    slots.set(k, [s, p]); if (l) l.push(e); else doers.set(k, [e]); if (t) t.push(turn); else turns.set(k, [turn]);
    if (p === 'at' || p === GONE) mover.set(s, e);
  }
  const ours = (e: Entry | undefined): boolean => part === undefined || e === undefined || !e.driven || e.who === part;
  /** Whether it is for this part to say that a slot came to have a value, or to lose it: whoever did that last, did it. */
  const mine = (s: Id, p: string, v: Val, came: boolean): boolean => part === undefined || ours(turns.get(slotOf(s, p))?.filter((t) => t.before.some((x) => sameVal(x, v)) !== came).pop()?.e);
  /** What a change rested on: whatever its deeds read that is still as it was, and the deeds themselves. */
  const why = (...ks: readonly (readonly [Id, string])[]): Dot[] =>
    uniq(ks.flatMap(([s, p]) => doers.get(slotOf(s, p)) ?? []).flatMap((e) => e.uses).filter(([s, p]) => !slots.has(slotOf(s, p))).flatMap(([s, p]) => dots(at(s, p)))).slice(0, LIMITS.over);
  const say = (s: Id, p: string, o: Val, more: { readonly like?: Fact | undefined; readonly over?: readonly Dot[]; readonly because?: readonly Dot[] } = {}): void => {
    const { like, over = [], because = [] } = more;
    out.push({ op: 'say', s, p, o, ...(like?.t === undefined ? {} : { t: like.t }), ...(like?.in === undefined ? {} : { in: like.in }), ...(over.length === 0 ? {} : { over }), ...(because.length === 0 ? {} : { because }) } satisfies Say);
  };
  const unsay = (over: readonly Dot[]): void => { if (over.length > 0) out.push({ op: 'unsay', over }); };

  // Whom a driven being swore for, and to which account of it.
  const oaths = new Map<string, { readonly who: Id; readonly on: Id; readonly side: string | null; readonly now: boolean }>();
  for (const e of ledger.entries) {
    const { base, arg } = parseDeed(e.deed);
    if (!e.driven || e.on === null || base !== 'vouch') continue;
    const here = place.sites.find((s) => s.id === e.on && s.side && !s.side.out && !s.side.paradox.startsWith('passed:')), now = here?.side ? world.paradoxes.find((p) => p.id === here.side?.paradox)?.facts[here.side.i] ?? null : null;
    if (!ours(e)) continue;
    const side = arg ?? now, own = arg === null || arg === now, stands = own ? end(e.on, 'vouched').some((v) => idOf(v) === e.who) : end(e.who, SWORE).includes(`${e.on}|${side ?? ''}`);
    if (stands) oaths.set(`${e.on}\n${e.who}`, { who: e.who, on: e.on, side, now: own });
  }

  for (const k of [...slots.keys()].sort(by)) {
    const [s, p] = slots.get(k) as readonly [Id, string];
    if (p.startsWith(':') || p === 'carrying' || p === 'at') continue;
    const was = ledger.first(s, p), now = end(s, p), had = at(s, p), gone = was.filter((v) => !now.some((x) => sameVal(x, v))), came = now.filter((v) => !was.some((x) => sameVal(x, v)));
    if (state.facts[s]?.[GONE]) continue;
    if (world.functional.has(p) && came.length > 0) {
      if (!mine(s, p, came[0] as Val, true)) continue;
      const like = had.find((f) => f.in === place.id) ?? had.find((f) => f.in === undefined) ?? had.find((f) => was.some((v) => sameVal(v, f.o)));
      say(s, p, came[0] as Val, { like, over: dots(had.filter((f) => f.in === like?.in)), because: why([s, p]) });
      continue;
    }
    for (const o of came) {
      if (!mine(s, p, o, true)) continue;
      const oath = p === 'vouched' ? oaths.get(`${s}\n${idOf(o) ?? ''}`) : undefined, on = oath?.side == null ? undefined : view.fact(oath.side);
      say(s, p, o, { because: on ? dots([on]) : why([s, p]) });
    }
    unsay(dots(had.filter((f) => gone.some((v) => sameVal(v, f.o) && mine(s, p, v, false)))));
  }

  // Things: in whose hands they are now, or where they lie, or that they are no more.
  const held = (x: Id): Id | null => state.beings.find((b) => b.carries.includes(x))?.id ?? null, before = new Map<Id, Id>(), things = new Set<Id>();
  for (const b of state.beings) for (const v of ledger.first(b.id, 'carrying')) { const x = idOf(v); if (x !== null) before.set(x, b.id); }
  for (const [s, p] of slots.values()) if ((p === 'at' && !body.has(s)) || p === GONE) things.add(s);
  for (const x of [...things].sort(by)) {
    if (!ours(mover.get(x))) continue;
    const now = held(x), was = before.get(x) ?? null, there = state.things[x], began = place.sites.find((s) => s.id === x && !s.side?.out);
    const hands = dots(world.facts.filter((f) => f.p === 'carrying' && idOf(f.o) === x)), stood = dots(at(x, 'at')), made = world.get(x, 'kind') === undefined && !began, moved = [...(doers.get(slotOf(x, 'at')) ?? []), ...(doers.get(slotOf(x, GONE)) ?? [])];
    const because = uniq(moved.flatMap((e) => e.uses).filter(([s, p]) => !slots.has(slotOf(s, p))).flatMap(([s, p]) => dots(at(s, p)))).slice(0, LIMITS.over);
    if (state.facts[x]?.[GONE]) { if (!made) say(x, 'fell', world.year, { over: uniq([...dots(at(x, 'fell')), ...hands]), because }); }
    else if (now !== null) { if (now !== was) say(now, 'carrying', { ref: x }, { over: uniq([...hands, ...stood]), because }); }
    else if (there && (was !== null || !began || there[0] !== began.at[0] || there[2] !== began.at[2])) {
      say(x, 'at', [Math.round(there[0] / 10) / 100, Math.round(there[2] / 10) / 100], { over: uniq([...hands, ...stood]), because });
      if (!made && (was !== null || !began) && idOf(world.get(x, 'within')) !== place.id) say(x, 'within', { ref: place.id }, { over: dots(at(x, 'within')), because });
    }
  }

  // Only what was sworn to is said again, and only as the account sworn to has it.
  for (const k of [...oaths.keys()].sort(by)) {
    const { who, on, side, now } = oaths.get(k) as NonNullable<ReturnType<typeof oaths.get>>, sworn = side === null ? undefined : view.fact(side), against = new Set(world.paradoxes.filter((p) => side !== null && p.facts.includes(side)).flatMap((p) => p.facts));
    if (!now && sworn) say(on, 'vouched', { ref: who }, { because: dots([sworn]) });
    for (const f of view.of(on)) {
      // How somebody else tells it is theirs to say.
      if (f.in !== undefined && f.in !== place.id) continue;
      if (f.s !== on || f.m !== 'Asserted' || f.p === 'vouched' || f.p === 'worn' || !holdsAt(f.t, world.year) || slots.has(slotOf(on, f.p))) continue;
      if (f.k !== side && (against.has(f.k) || !at(on, f.p).some((x) => x.k === f.k))) continue;
      say(on, f.p, f.o, { like: f });
    }
  }

  const trod = [...ledger.feet].filter(([, n]) => n >= TROD).sort((a, b) => b[1] - a[1] || by(a[0], b[0])).slice(0, SQUARES).sort((a, b) => by(a[0], b[0]));
  if (trod.length > 0) say(place.id, 'worn', { run: sim.hash().slice(0, 16), cells: trod.map(([k, n]) => { const [i = 0, j = 0] = k.split(',').map(Number); return [((2 * i + 1) * TRACK) / 2000, ((2 * j + 1) * TRACK) / 2000, n]; }) });

  const named = new Set(out.flatMap((o) => (o.op === 'say' ? [o.s, ...refsIn(o.o)] : [])));
  const strangers = sim.cast.filter((m) => named.has(m.who) && world.get(m.who, 'kind') === undefined).sort((a, b) => by(a.who, b.who));
  return [...strangers.flatMap((m): Op[] => [{ op: 'say', s: m.who, p: 'kind', o: 'person' }, { op: 'say', s: m.who, p: 'name', o: m.name ?? 'a walker' }]), ...out].slice(0, LIMITS.ops);
}

// ── one run beside another ──────────────────────────────────────────────────────────────

/** Whether two runs still go alike, for whoever and whatever is in both. */
function alike(a: Sim, b: Sim, both: ReadonlySet<Id>, facts: boolean): boolean {
  const others = new Map(b.state.beings.map((x) => [x.id, x]));
  for (const x of a.state.beings) {
    if (!both.has(x.id)) continue;
    const y = others.get(x.id);
    if (!y || x.x !== y.x || x.z !== y.z || x.act !== y.act || x.deed !== y.deed || x.on !== y.on || x.carries.join() !== y.carries.join()) return false;
  }
  return !facts || canonical(a.state.facts) === canonical(b.state.facts);
}
function side(sim: Sim, v: readonly Val[]): string {
  const word = (x: Val): string => (isRef(x) ? sim.world.text(x.ref, 'name', x.ref) : typeof x === 'object' && x !== null ? canonical(x).slice(0, 120) : String(x));
  return v.length === 0 ? 'nothing' : v.map(word).join(', ');
}
/** What came out differently at the end, for whoever is in either. */
export function apart(a: Sim, b: Sim): { readonly s: Id; readonly p: string; readonly a: string; readonly b: string }[] {
  const out: { readonly s: Id; readonly p: string; readonly a: string; readonly b: string }[] = [], put = (s: Id, p: string, x: string, y: string): void => { if (x !== y) out.push({ s, p, a: x, b: y }); };
  const value = (m: Sim, s: Id, p: string): string => side(m, m.state.facts[s]?.[p] ?? ledgerOf(m).first(s, p));
  const spot = (m: Sim, id: Id): string => { const x = m.state.beings.find((o) => o.id === id), t = m.state.things[id], p = x ? [x.x, x.z] : t ? [t[0], t[2]] : null; return p ? p.map((n) => (Math.round((n ?? 0) / 100) / 10).toFixed(1)).join(', ') : 'not here'; };
  for (const id of uniq([...a.state.beings, ...b.state.beings].map((x) => x.id))) {
    const x = a.state.beings.find((o) => o.id === id), y = b.state.beings.find((o) => o.id === id);
    put(id, 'at', spot(a, id), spot(b, id));
    if (x && y) put(id, 'carrying', side(a, x.carries.map((ref) => ({ ref }))), side(b, y.carries.map((ref) => ({ ref }))));
  }
  const slots = uniq([a, b].flatMap((m) => Object.keys(m.state.facts).flatMap((s) => Object.keys(m.state.facts[s] ?? {}).filter((p) => !p.startsWith(':')).map((p) => `${s}\n${p}`))));
  for (const k of slots) { const [s = '', p = ''] = k.split('\n'); put(s, p, value(a, s, p), value(b, s, p)); }
  const lie = (m: Sim): Id[] => [...ledgerOf(m).entries].flatMap((e) => e.sets.filter(([s, p]) => p === 'at' && !m.state.beings.some((o) => o.id === s)).map(([s]) => s));
  for (const id of uniq([...lie(a), ...lie(b)])) put(id, 'at', spot(a, id), spot(b, id));
  return out.slice(0, 60);
}
/** Steps two runs side by side. The first tick at which they no longer go alike, or null. */
function abreast(a: Sim, b: Sim, log: PlayRecord['log'], ticks: number): number | null {
  const at = script(log), theirs = new Set(b.state.beings.map((x) => x.id)), both = new Set(a.state.beings.map((x) => x.id).filter((id) => theirs.has(id)));
  let parts: number | null = alike(a, b, both, false) ? null : 0;
  for (let t = 0; t < ticks; t++) {
    const n = ledgerOf(a).entries.length + ledgerOf(b).entries.length;
    a.step(at.get(t)); b.step(at.get(t));
    if (parts === null && !alike(a, b, both, ledgerOf(a).entries.length + ledgerOf(b).entries.length !== n)) parts = t + 1;
  }
  return parts;
}
/** The same inputs in another universe: the first tick the two runs part, and what came out differently. */
export function transplant(store: Store, play: PlayRecord, onto: UniverseId): { readonly same: boolean; readonly partsAt: number | null; readonly differs: readonly { readonly s: Id; readonly p: string; readonly here: string; readonly there: string }[]; readonly why?: string } {
  const lacks = lacking(store, play);
  if (lacks) throw new Refusal('cannot-check', lacks, 'Take it in, then try again.');
  const here = stage(store, play).sim, heads = store.heads(onto), v = viewOf(store, onto, heads), { best } = readings(v, canon(store, v, EVEN), store.charters.get(onto)?.keepers);
  let there: Sim;
  try { there = stage(store, { ...play, u: onto, heads, out: best.out }).sim; } catch (e) {
    if (e instanceof Refusal) return { same: false, partsAt: null, differs: [], why: `It cannot be walked there. ${e.message}` };
    throw e;
  }
  const partsAt = abreast(here, there, play.log, play.ticks);
  return { same: partsAt === null, partsAt, differs: partsAt === null ? [] : apart(here, there).map(({ s, p, a, b }) => ({ s, p, here: a, there: b })) };
}
/** A place of a universe as it stands at these heads. */
const stood = (s: Store, u: UniverseId, at: readonly Hex[], place: Id): { readonly world: World; readonly place: Place } => {
  const v = viewOf(s, u, at), c = canon(s, v, EVEN), world = worldOf(v, c, { reading: readings(v, c, s.charters.get(u)?.keepers).best });
  return { world, place: compile(world, place, v) };
};
/** The same with these claims added or taken back. A copy of the history takes them in, so nobody's universe does. */
export function supposing(store: Store, u: UniverseId, ops: readonly (Offered | Op)[], place: Id): { readonly world: World; readonly place: Place } {
  const heads = store.heads(u), scratch = new Store();
  scratch.ingest({ ...store.bundle([u]), heads: [] });
  const added = makeCommit({ parents: heads.slice(0, LIMITS.parents), ops: ops.map((x): Op => { if (x.op !== 'say') return x; const { m: _, ...o } = x; return o; }), note: 'What if?' }, voice('what if'));
  scratch.ingest({ commits: [added] });
  return stood(scratch, u, [...heads.slice(LIMITS.parents), added.id], place);
}
/** A place stepped by its residents alone, as it is and with these claims added or taken back. `clock`: when it begins, in ticks, for what happens only at some hours. */
export function trial(store: Store, u: UniverseId, ops: readonly (Offered | Op)[], place: Id, ticks: number, clock = 0): Trial {
  const make = (x: ReturnType<typeof stood>): Sim => createSim(x.place, x.world, { clock });
  const n = Math.min(Math.max(0, Math.trunc(ticks)), LIMITS.playTicks), control = make(stood(store, u, store.heads(u), place)), tried = make(supposing(store, u, ops, place));
  const more = tried.state.beings.map((b) => b.id).join() !== control.state.beings.map((b) => b.id).join(), parts = abreast(control, tried, [], n), partsAt = more ? 0 : parts;
  return { ticks: n, control: control.hash(), tried: tried.hash(), partsAt, differs: partsAt === null ? [] : apart(control, tried).map(({ s, p, a, b }) => ({ s, p, without: a, with: b })) };
}
