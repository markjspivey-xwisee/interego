/** Playthroughs as evidence: record, replay, check, and turn what happened into claims. */
import type { CastMember, Commit, Dot, Fact, Hex, Id, Intent, Offered, Op, Place, PlayRecord, Pubkey, Say, Sim, Trial, UniverseId, Val, View, World } from './types.js';
import { Store } from './store.js';
import { NAMELESS, Refusal, WALKER, by, canonical, makeCommit, sayable, short, uniq, utf8, visitorId, voice } from './bytes.js';
import { ENGINE, LIMITS, WORLD, isRef } from './vocab.js';
import { holdsAt, refsIn, viewOf } from './view.js';
import { EVEN, canon } from './lens.js';
import { misread, readings, worldOf } from './settle.js';
import { compile } from './place.js';
import { TRACK, createSim, ledgerOf } from './sim.js';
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
/** What is told first of a run that takes up one which came out otherwise than it says, and of one that may. */
const ASTRAY = 'It goes on from a walk that does not check out', MAYBE = 'It may go on from a walk that does not check out';
/** As many as this may be moved from outside in one run, and be brought into a place that does not hold them. What a step costs grows with the square of who is there, and whoever checks a run pays for it. */
const DRIVEN = 16, BROUGHT = 32;
/** Refuses a cast that nobody could have walked with: somebody in it twice, a wall or the world itself, more than can walk together, one thing in two hands. */
export function castable(place: Place, world: World, cast: readonly CastMember[]): void {
  const seen = new Set<Id>(), held = new Set<Id>(), lives = new Set(place.beings.map((b) => b.id)), next = 'Say of each once who they are: a walker, or somebody who lives in this world.', name = (id: Id): string => world.text(id, 'name', id.slice(0, 60));
  for (const m of cast) {
    if (seen.has(m.who)) throw new Refusal('twice', `${name(m.who)} would be there twice.`, next);
    seen.add(m.who);
    if (m.who === WORLD || !(lives.has(m.who) || m.who.startsWith(WALKER) || ['person', 'creature'].includes(world.text(m.who, 'kind')))) throw new Refusal('nobody', `Nobody here goes by ${m.who === WORLD ? 'the name of the world' : name(m.who)}.`, next);
    for (const x of m.carries ?? []) {
      if (held.has(x) || x === m.who || lives.has(x) || x.startsWith(WALKER)) throw new Refusal('not-in-hand', `${name(m.who)} cannot have ${name(x)} in hand${held.has(x) ? ' as well' : ''}.`, 'Give a thing to one of them, and people to nobody.');
      held.add(x);
    }
  }
  if (cast.filter((m) => m.driver !== 'rule').length > DRIVEN || cast.filter((m) => !lives.has(m.who)).length > BROUGHT) throw new Refusal('too-many', `At most ${DRIVEN} can be moved from outside in one run, and ${BROUGHT} brought there.`, 'Walk with fewer.');
}
/** What a run begins from: all of its record that is known before anybody has taken a step. */
export type Beginning = Pick<PlayRecord, 'u' | 'heads' | 'place' | 'year' | 'through' | 'out' | 'clock' | 'cast'>;
/** The place and world a run was played in, rebuilt from the heads it names, read as its universe reads them. */
export function stage(store: Store, play: Beginning, ear?: Id): { readonly sim: Sim; readonly view: View } {
  const view = viewOf(store, play.u, play.heads);
  // Read evenly: whom somebody listens to is theirs, and would give each of them a different ending.
  const world = worldOf(view, canon(store, view, EVEN), { year: play.year, reading: { id: short(uniq(play.out)), out: play.out, name: 'as it was played' }, ...(play.through === undefined ? {} : { through: play.through }) });
  const place = compile(world, play.place, view);
  castable(place, world, play.cast);
  return { sim: createSim(place, world, { cast: play.cast, clock: play.clock, ear }), view };
}
/** What a log says at each tick. */
function script(log: PlayRecord['log']): ReadonlyMap<number, (readonly [Id, Intent])[]> {
  const at = new Map<number, (readonly [Id, Intent])[]>();
  for (const [t, who, i] of log) { const l = at.get(t); if (l) l.push([who, i]); else at.set(t, [[who, i]]); }
  return at;
}

const many = (n: number, one: string, more = `${one}s`): string => `${String(n).replace(/\B(?=(\d{3})+$)/g, ',')} ${n === 1 ? one : more}`;
const mark = (key: Pubkey): string => `${key.slice(0, 4)}…${key.slice(-4)}`;
/** The first few by name, and how many more. */
const few = (names: readonly string[]): string => { const some = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} others`] : names; return some.length < 2 ? some.join('') : `${some.slice(0, -1).join(', ')} and ${some[some.length - 1]}`; };
/**
 * Those who were moved in a run with another key than its author's, where that key has not signed the same run. Anybody can write anybody into a cast: that somebody
 * was there is their own word to give, and each who walked keeps their own part.
 */
export function unsigned(store: Store, commit: Commit): readonly CastMember[] {
  const { play, author } = commit, others = play?.cast.filter((m) => m.driver !== 'rule' && m.by !== undefined && m.by !== author) ?? [];
  if (!play || others.length === 0) return [];
  const all = (p: PlayRecord): string => { const { part: _, ...rest } = p; return canonical(rest); }, key = all(play), signed = new Set<string>();
  for (const c of store.commits.values()) if (c.play?.part !== undefined && c.play.to === play.to && c.author !== author && others.some((m) => m.by === c.author && m.who === c.play?.part) && all(c.play) === key) signed.add(c.author);
  return others.filter((m) => !signed.has(m.by as Pubkey));
}
/** What two runs have the same of that set out together: the world as it stood, the place, the hour and who was there. It stays the same for those who lost each other on the way, and nobody else can come to have it. */
export const setOutAs = (p: Pick<PlayRecord, 'u' | 'heads' | 'clock' | 'cast'> & { readonly place: Id }): string => short([p.u, uniq(p.heads), p.place, p.clock, p.cast.map((m) => [m.who, m.by ?? null]).sort((a, b) => by(String(a[0]), String(b[0])))]);
const WALKED = 'and did not decide this.';
/** Whether a run takes up one that does not check out, or may, however far back. */
export const astray = (line: string): boolean => line.startsWith(ASTRAY) || line.startsWith(MAYBE);
/** Whether a line says something of the run by itself, and is not one of the things it takes on trust: that what it goes on from does not check out, or that somebody was walked by another. */
export const outright = (line: string): boolean => astray(line) || line.endsWith(WALKED);
/** What there is to be said of a run that a replay does not show, in words, so that the run itself need not be kept for it. */
interface Noted {
  /** What everybody in it is called. */
  readonly called: ReadonlyMap<Id, string>;
  /** Who was walked by whom, and in which year and telling. */
  readonly driven: readonly string[];
  readonly hour: string | null;
  /** What each of them began with that the world does not say of them. */
  readonly began: readonly { readonly who: Id; readonly held: readonly string[]; readonly did: boolean; readonly come: boolean; readonly dressed: boolean; readonly away: 'arrival' | 'home' | null }[];
}
function noted(sim: Sim, now: number, play: PlayRecord, author: Pubkey): Noted {
  const { place, world } = sim, out: string[] = [], first = ledgerOf(sim).first, name = (id: Id): string => world.text(id, 'name', place.sites.find((s) => s.id === id)?.name ?? id), called = (m: CastMember): string => (m.who.startsWith(WALKER) && (m.name === undefined || m.name === NAMELESS) ? `\u0001${m.by ?? author}\u0001` : m.name ?? name(m.who)), lives = new Map(place.beings.map((b) => [b.id, b])), driven = play.cast.filter((m) => m.driver !== 'rule');
  // Those who live there were walked by somebody else, and that is a thing to know of what they swore to.
  const lent = driven.filter((m) => (m.by === undefined || m.by === author) && m.who !== visitorId(author)), model = lent.every((m) => m.driver === 'model'), h = Math.floor(sim.hourAt() * 24 / 1000);
  if (lent.length > 0) out.push(`${few(lent.map(called))} ${lent.length === 1 ? 'was' : 'were'} walked by ${model ? 'a model of the author’s' : 'the author'} here, ${WALKED}`);
  for (const m of driven) out.push(`Who chose what ${called(m)} did. The author ${m.driver === undefined ? 'does not say' : `says: a ${m.driver}`}${m.by === undefined || m.by === author ? '' : `, with the key ${mark(m.by)}`}.`);
  if (play.year !== now) out.push(`The year. It was walked in ${play.year}, and there it is ${now} now.`);
  if (play.through !== undefined) out.push(`Whose telling to go by. It was walked as ${name(play.through)} has it.`);
  return {
    called: new Map(play.cast.map((m) => [m.who, called(m)])), driven: out,
    hour: play.clock === 0 ? null : `The hour it began, which was ${h === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12} in the ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}`}.`,
    began: play.cast.map((m) => {
      const home = lives.get(m.who)?.at ?? place.start, moved = m.at !== undefined && (m.at[0] !== home[0] || m.at[2] !== home[2]);
      return {
        who: m.who, held: (m.carries ?? []).filter((x) => !world.all(m.who, 'carrying').some((v) => idOf(v) === x) && first(m.who, 'carrying').some((v) => idOf(v) === x)).map((x) => `That ${called(m)} already had ${name(x)} in hand.`),
        did: m.did !== undefined && m.did.length > 0, come: m.driver === 'rule' && !lives.has(m.who), dressed: m.wears !== undefined && !m.who.startsWith(WALKER), away: !moved ? null : lives.has(m.who) ? 'home' : m.driver !== 'rule' ? 'arrival' : null,
      };
    }),
  };
}
/** Somebody who had said no name when they walked, marked by their key until it is told: a name may have come since. */
const LATER = /\u0001([0-9a-f]{64})\u0001/g;
/** What a replay takes on trust, what matters most first. `settled`: those who began as the run before this one left them. */
function trusted({ called, driven, hour, began }: Noted, absent: readonly CastMember[], settled: ReadonlySet<Id> | null): string[] {
  const name = (who: Id): string => called.get(who) ?? who, rest = began.filter((x) => !settled?.has(x.who)), of = (fn: (x: Noted['began'][number]) => boolean): string[] => rest.filter(fn).map((x) => name(x.who));
  const come = of((x) => x.come), dressed = of((x) => x.dressed), begun = of((x) => x.away === 'arrival'), away = of((x) => x.away === 'home');
  return [
    ...absent.map((m) => `That ${name(m.who)} was there. They were driven with the key ${mark(m.by as Pubkey)}, which has not signed this.`), ...driven, ...(!settled && hour !== null ? [hour] : []),
    ...rest.flatMap((x) => x.held), ...of((x) => x.did).map((n) => `What ${n} had done before this run began.`),
    ...(come.length > 0 ? [`That ${few(come)} had come there from elsewhere.`] : []), ...(dressed.length > 0 ? [`What ${few(dressed)} wore.`] : []), ...(begun.length > 0 ? [`That ${few(begun)} began somewhere other than the arrival.`] : []),
    ...(away.length > 0 ? [`That ${few(away)} began somewhere other than their own place${away.length === 1 ? '' : 's'}.`] : []),
  ];
}
/** Whose part of a run somebody may answer for: what was driven with their own key. And a walker is the walker of one key, whoever is named beside them. Null when nothing is amiss. */
function notTheirs(play: PlayRecord, author: Pubkey): string | null {
  const { part } = play, driven = play.cast.filter((m) => m.driver !== 'rule'), other = driven.find((m) => m.who.startsWith(WALKER) && m.who !== visitorId(m.by ?? author));
  if (other) return `${other.name ?? other.who} is somebody else, and was not driven with their key.`;
  if (part === undefined) return driven.some((m) => m.by !== undefined && m.by !== author) ? 'Others walked in this run with keys of their own, and it answers for what they did as well.' : null;
  const m = driven.find((x) => x.who === part);
  return !m ? `It answers for ${part}, whom nobody drove.` : (m.by ?? author) === author ? null : `It answers for ${m.name ?? part}, who was driven with another key.`;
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
export interface Verdict { readonly result: 'same' | 'different' | 'cannot-check'; readonly why: string; readonly unproved: readonly string[]; readonly got?: Hex; readonly claimed: Hex; readonly ms: number }
/** Steps a run to its end, stopping now and then for whoever has something else to do. */
function* stepped(sim: Sim, play: PlayRecord): Generator<number, void> {
  const at = script(play.log);
  for (let t = 0; t < play.ticks; t++) { sim.step(at.get(t)); if (t % 8 === 7) yield t + 1; }
}
/** How everyone stood when a run ended. */
interface Left { readonly beings: ReadonlyMap<Id, { readonly x: number; readonly z: number; readonly carries: readonly Id[] }>; readonly did: Readonly<Record<Id, readonly string[]>> }
/** One run gone through by itself. `noted`: what it takes on trust, where it could be begun at all. `end`: how it left everyone, where it came to the ending it claims. */
interface Gone { readonly result: Verdict['result']; readonly why: string; readonly got?: Hex; readonly noted: Noted | null; readonly end: Left | null }
/** The runs that this one may take up, the latest first: the same author's in that place, which ended at the tick this one begins. */
function taken(store: Store, { play, author }: Commit): readonly Commit[] {
  if (!play || play.clock === 0 || !play.cast.some((m) => m.at !== undefined || m.did !== undefined || m.carries !== undefined)) return [];
  return store.inOrder(store.closure(play.heads)).reverse().map((id) => store.commits.get(id) as Commit).filter((c) => c.play?.place === play.place && c.author === author && c.play.engine === ENGINE && c.play.clock + c.play.ticks === play.clock);
}
/** Those who begin a run just as the run before it left them. */
function settledIn(play: PlayRecord, left: Left | null): ReadonlySet<Id> | null {
  if (!left) return null;
  const alike1 = (a: readonly string[], b: readonly string[]): boolean => canonical(uniq(a)) === canonical(uniq(b));
  const as = play.cast.filter((m) => { const b = left.beings.get(m.who); return b && (m.at === undefined || (m.at[0] === b.x && m.at[2] === b.z)) && alike1(m.carries ?? [], b.carries) && (m.did === undefined || alike1(m.did, left.did[m.who] ?? [])); });
  return as.length === 0 ? null : new Set(as.map((m) => m.who));
}
const EARLIER = 'In a walk before it: ';
/** What a run takes on trust along with what the one it takes up did. */
const handedOn = (own: readonly string[], before: readonly string[]): string[] => [...new Set([...own, ...before.filter((x) => !own.includes(x)).map((x) => (x.startsWith(EARLIER) ? x : `${EARLIER}${x.replace(/^(?:That|The|What|Who|Whose) /, (w) => w.toLowerCase())}`))])];
/** A run, and all it takes on trust together with those it takes up. */
interface Checked { readonly gone: Gone; readonly unproved: readonly string[] }
/**
 * Runs gone through before. What a run comes to hangs on nothing but its own past, which never changes, so each is stepped once however many others go on from it. What may yet
 * change is asked again each time: whether what it needs is here, and who has signed it. By the commit itself and not by its name, which anybody could have put on another.
 */
const known = new WeakMap<Store, WeakMap<Commit, Gone>>();
/** Whether everything that the universe of a run parted from is here. What was said there is read otherwise once the moment it was left at has come. */
function rooted(store: Store, u: UniverseId): boolean {
  const todo = [u], seen = new Set<UniverseId>();
  for (let x = todo.pop(); x !== undefined; x = todo.pop()) {
    if (seen.has(x)) continue;
    seen.add(x);
    for (const f of store.charters.get(x)?.from ?? []) { if (!f.heads.every((h) => store.commits.has(h))) return false; todo.push(f.u); }
  }
  return true;
}
const bad = (x: Checked): boolean => x.gone.result === 'different' || x.unproved.some(astray);
/**
 * Which of the runs that ended there it takes up: the one that left the most of them as they begin it. Where a run that checks out and one that does not left them alike,
 * it is the one that does not, since what it claims is in the history as well.
 */
function before(play: PlayRecord, runs: readonly Checked[]): Checked | undefined {
  const fits = (x: Checked): number => settledIn(play, x.gone.end)?.size ?? 0;
  return [...runs].sort((a, b) => fits(b) - fits(a) || Number(bad(b)) - Number(bad(a)))[0];
}
/** What is to be told first of what a run takes up. One that never came to an end cannot be told from another that ended when it says it did, so no other stands in for it. */
function amiss(from: Checked | undefined, runs: readonly Checked[], fits: boolean): readonly string[] {
  const lost = runs.find((x) => x.gone.result === 'different' && x.gone.end === null), sure = runs.length === 1 || (fits && !lost);
  if (from?.gone.result === 'different') return [`${sure ? ASTRAY : MAYBE}: ${from.gone.why}`];
  const had = (from?.unproved.filter(astray) ?? []).map((x) => (!sure && x.startsWith(ASTRAY) ? `${MAYBE}${x.slice(ASTRAY.length)}` : x));
  return had.length > 0 || !lost ? had : [`${MAYBE}: ${lost.gone.why}`];
}
/** How far a check has come: the ticks gone through, of all that have to be, in the run itself and in those it takes up. */
export interface Progress { readonly ticks: number; readonly of: number }
/**
 * Rebuilds the place from the run's own heads, replays the log and compares the end, the deeds done and the ops claimed. `unproved` lists what a replay
 * cannot show: that somebody was there whose key has not signed it; who chose the inputs; the year, the telling and the hour; things in hand the lore does not
 * give; a start away from the arrival or the being's own place. Log entries by a being labelled rule are refused, and so are a walker moved by another's key, a
 * cast nobody could walk with, and a reading that leaves out what nobody disputes. cannot-check: something it needs is not here.
 *
 * What a run left everyone with is nowhere written down, so a run that takes up another is checked together with it, and with whatever that one took up in its turn.
 * What those took on trust, this one does. Where one of them does not check out, that is said first: what this one began from never came about.
 *
 * It yields how far it has come, so that whoever has a page to draw can stop between two, or for good. `who`: what somebody is called here who had said no name when they walked.
 */
export function* checking(store: Store, commit: Commit, who: (key: Pubkey) => string = () => NAMELESS): Generator<Progress, Verdict> {
  let ms = 0, since = performance.now(), ticks = 0, had = known.get(store);
  if (!had) known.set(store, had = new WeakMap());
  const steps = had, now = new Map<Hex, Gone>(), up = new Map<Hex, readonly Commit[]>(), takes = (c: Commit): readonly Commit[] => { let l = up.get(c.id); if (!l) up.set(c.id, l = taken(store, c)); return l; };
  // All that it may lead back to, so that it can be said from the start how much there is to do.
  const line = new Map<Hex, Commit>([[commit.id, commit]]);
  for (const c of line.values()) for (const x of takes(c)) line.set(x.id, x);
  const all = [...line.values()].reduce((n, c) => n + (steps.has(c) ? 0 : c.play?.ticks ?? 0), 0);
  function* once(c: Commit): Generator<Progress, Gone> {
    const was = now.get(c.id) ?? steps.get(c);
    if (was) return was;
    // Whoever is stepping this may leave it for a while, and that is not time it took.
    for (const run = through(store, c); ;) {
      const r = run.next();
      if (r.done) { ticks += c.play?.ticks ?? 0; now.set(c.id, r.value); if (r.value.result !== 'cannot-check' && c.play && rooted(store, c.play.u)) steps.set(c, r.value); return r.value; }
      ms += performance.now() - since; yield { ticks: ticks + r.value, of: all }; since = performance.now();
    }
  }
  // What a run goes on from is gone through before anything is said of it, however far back that leads.
  const of = new Map<Hex, Checked>(), todo = [commit], run = yield* once(commit);
  for (let c = todo.at(-1); c !== undefined; c = todo.at(-1)) {
    const gone = yield* once(c), runs = gone.result === 'same' ? takes(c) : [], lacks = runs.filter((x) => !of.has(x.id));
    if (lacks.length > 0) { todo.push(...lacks); continue; }
    const past = runs.map((x) => of.get(x.id) as Checked), from = c.play && before(c.play, past), left = c.play ? settledIn(c.play, from?.gone.end ?? null) : null, own = gone.noted ? trusted(gone.noted, unsigned(store, c), left) : [];
    of.set(c.id, { gone, unproved: [...amiss(from, past, left !== null), ...(!from || from.gone.result !== 'same' ? own : handedOn(own, from.unproved.filter((x) => !astray(x))))] }); todo.pop();
  }
  return { result: run.result, why: run.why, unproved: (of.get(commit.id)?.unproved ?? []).map((x) => x.replace(LATER, (_, key: string) => who(key))), ...(run.got === undefined ? {} : { got: run.got }), claimed: commit.play?.to ?? '', ms: Math.round(ms + performance.now() - since) };
}
/** Goes through one run, whatever it goes on from. It yields the ticks done. */
function* through(store: Store, commit: Commit): Generator<number, Gone> {
  const { play } = commit;
  let told: Noted | null = null, end: Left | null = null;
  const say = (result: Verdict['result'], why: string, got?: Hex): Gone => ({ result, why, noted: told, end, ...(got === undefined ? {} : { got }) });
  if (!play) return say('cannot-check', 'Nobody walked anywhere in this commit, so there is nothing to replay.');
  if (play.engine !== ENGINE) return say('cannot-check', `It was played in ${play.engine}, and this is ${ENGINE}, which moves people otherwise. That says nothing against it: only a copy of that engine can check it.`);
  const lacks = lacking(store, play);
  if (lacks) return say('cannot-check', `${lacks} Take it in, then check again.`);
  if (!play.heads.every((h) => store.commits.has(commit.id) ? store.before(h, commit.id) : commit.parents.some((p) => store.commits.has(p) && store.before(h, p)))) return say('different', 'It says it was played in a history that this commit does not come after.');
  const ruled = play.log.find(([, who]) => play.cast.find((m) => m.who === who)?.driver === 'rule');
  if (ruled) return say('different', `Its log tells ${ruled[1]} what to do at tick ${ruled[0]}, and says that nobody did.`);
  const theirs = notTheirs(play, commit.author);
  if (theirs !== null) return say('different', theirs);
  let sim: Sim, view: View;
  try {
    ({ sim, view } = stage(store, play));
    const wrong = misread(view, play.out);
    told = noted(sim, worldOf(view, canon(store, view, EVEN), { reading: sim.world.reading }).year, play, commit.author);
    if (wrong !== null) return say('different', wrong);
    if (sim.place.hash !== play.from) return say('different', 'The place it says it began in is not the place its history makes.');
    yield* stepped(sim, play);
    if (sim.hash() === play.to) end = { beings: new Map(sim.state.beings.map((b) => [b.id, { x: b.x, z: b.z, carries: [...b.carries] }])), did: structuredClone(sim.state.did) };
  } catch (e) {
    if (e instanceof Refusal) return say('different', `It cannot have happened. ${e.message}`);
    throw e;
  }
  const got = sim.hash(), ticks = many(play.ticks, 'tick');
  if (got !== play.to) return say('different', `Replayed ${ticks} and came to another ending.`, got);
  if (canonical(sim.log) !== canonical(play.log)) return say('different', 'Its log has entries that changed nothing, or lacks some that did.', got);
  if (canonical(deedsOf(sim)) !== canonical(play.did)) return say('different', 'The deeds it lists are not the deeds that were done.', got);
  if (canonical(project(sim, view, play.part)) !== canonical(commit.ops)) return say('different', 'The run is as it says, and what it claims came of it is not what came of it.', got);
  return say('same', `Replayed ${ticks}: same ending.`, got);
}
/** All of a check at once. */
export function verifyPlay(store: Store, commit: Commit): Verdict {
  const c = checking(store, commit);
  for (;;) { const r = c.next(); if (r.done) return r.value; }
}

/** Bytes of a commit kept free for its note, for what it is said after, and for whose it is. */
const BESIDE = 28_000;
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
 *
 * One commit has to hold it, together with the run. Where it is too much, what somebody did goes in first, and then what came about by itself, thing by thing, for as
 * long as there is room: rules can go on for ever, and what a person did must not be lost with them.
 */
export function project(sim: Sim, view: View, part?: Id): Op[] {
  const { state, world, place } = sim, ledger = ledgerOf(sim), out: Op[] = [], alone = new Map<Op, Id>(), said = new Map<string, Fact[]>(), slotOf = (s: Id, p: string): string => `${s}\n${p}`;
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
  /** What came about with nobody's hand in it, while that is being told, and of which thing. */
  let wild: Id | null = null;
  const tell = (o: Op): void => { out.push(o); if (wild !== null) alone.set(o, wild); };
  const say = (s: Id, p: string, o: Val, more: { readonly like?: Fact | undefined; readonly over?: readonly Dot[]; readonly because?: readonly Dot[] } = {}): void => {
    const { like, over = [], because = [] } = more;
    const claim: Say = { op: 'say', s, p, o, ...(like?.t === undefined ? {} : { t: like.t }), ...(like?.in === undefined ? {} : { in: like.in }), ...(over.length === 0 ? {} : { over }), ...(because.length === 0 ? {} : { because }) };
    // One thing that cannot be written down is no reason to lose the rest of the walk.
    if (sayable(claim)) tell(claim);
  };
  const unsay = (over: readonly Dot[]): void => { if (over.length > 0) tell({ op: 'unsay', over }); };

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
    wild = doers.get(k)?.some((e) => e.driven) === true ? null : s;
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
    wild = [slotOf(x, 'at'), slotOf(x, GONE)].some((k) => doers.get(k)?.some((e) => e.driven)) ? null : x;
    const now = held(x), was = before.get(x) ?? null, there = state.things[x], began = place.sites.find((s) => s.id === x && !s.side?.out);
    const hands = dots(world.facts.filter((f) => f.p === 'carrying' && idOf(f.o) === x)), stood = dots(at(x, 'at')), made = world.get(x, 'kind') === undefined && !began, moved = [...(doers.get(slotOf(x, 'at')) ?? []), ...(doers.get(slotOf(x, GONE)) ?? [])];
    const because = uniq(moved.flatMap((e) => e.uses).filter(([s, p]) => !slots.has(slotOf(s, p))).flatMap(([s, p]) => dots(at(s, p)))).slice(0, LIMITS.over);
    if (state.facts[x]?.[GONE]) { if (!made) say(x, 'fell', world.yearOf(x), { over: uniq([...dots(at(x, 'fell')), ...hands]), because }); }
    else if (now !== null) { if (now !== was) say(now, 'carrying', { ref: x }, { over: uniq([...hands, ...stood]), because }); }
    else if (there && (was !== null || !began || there[0] !== began.at[0] || there[2] !== began.at[2])) {
      say(x, 'at', [Math.round(there[0] / 10) / 100, Math.round(there[2] / 10) / 100], { over: uniq([...hands, ...stood]), because });
      if (!made && (was !== null || !began) && idOf(world.get(x, 'within')) !== place.id) say(x, 'within', { ref: place.id }, { over: dots(at(x, 'within')), because });
    }
  }

  wild = null;

  // Only what was sworn to is said again, and only as the account sworn to has it.
  for (const k of [...oaths.keys()].sort(by)) {
    const { who, on, side, now } = oaths.get(k) as NonNullable<ReturnType<typeof oaths.get>>, sworn = side === null ? undefined : view.fact(side), against = new Set(world.paradoxes.filter((p) => side !== null && p.facts.includes(side)).flatMap((p) => p.facts));
    if (!now && sworn) say(on, 'vouched', { ref: who }, { because: dots([sworn]) });
    for (const f of view.of(on)) {
      // How somebody else tells it is theirs to say.
      if (f.in !== undefined && f.in !== place.id) continue;
      if (f.s !== on || f.m !== 'Asserted' || f.p === 'vouched' || f.p === 'worn' || !holdsAt(f.t, world.yearOf(f.s)) || slots.has(slotOf(on, f.p))) continue;
      if (f.k !== side && (against.has(f.k) || !at(on, f.p).some((x) => x.k === f.k))) continue;
      say(on, f.p, f.o, { like: f });
    }
  }

  const trod = [...ledger.feet].filter(([, n]) => n >= TROD).sort((a, b) => b[1] - a[1] || by(a[0], b[0])).slice(0, SQUARES).sort((a, b) => by(a[0], b[0]));
  if (trod.length > 0) say(place.id, 'worn', { run: sim.hash().slice(0, 16), cells: trod.map(([k, n]) => { const [i = 0, j = 0] = k.split(',').map(Number); return [((2 * i + 1) * TRACK) / 2000, ((2 * j + 1) * TRACK) / 2000, n]; }) });

  const named = new Set(out.flatMap((o) => (o.op === 'say' ? [o.s, ...refsIn(o.o)] : [])));
  const strangers = sim.cast.filter((m) => named.has(m.who) && world.get(m.who, 'kind') === undefined).sort((a, b) => by(a.who, b.who));
  const all = [...strangers.flatMap((m): Op[] => [{ op: 'say', s: m.who, p: 'kind', o: 'person' }, { op: 'say', s: m.who, p: 'name', o: m.name ?? 'a walker' }]), ...out];
  return fitting(all, alone, () => record(sim, '', [], part));
}
/** As much of it as one commit holds beside the run itself, in the order it was told. */
function fitting(all: readonly Op[], alone: ReadonlyMap<Op, Id>, run: () => PlayRecord): Op[] {
  const heavy = new Map(all.map((o) => [o, utf8(canonical(o)) + 1])), sum = (l: readonly Op[]): number => l.reduce((n, o) => n + (heavy.get(o) ?? 0), 0);
  if (all.length <= LIMITS.ops && sum(all) <= LIMITS.commitBytes / 4) return [...all];
  const things = new Map<Id, Op[]>(), kept = new Set<Op>();
  for (const [o, s] of alone) { const l = things.get(s); if (l) l.push(o); else things.set(s, [o]); }
  let room = LIMITS.commitBytes - utf8(canonical(run())) - BESIDE;
  for (const l of [...all.filter((o) => !alone.has(o)).map((o) => [o]), ...things.values()]) { const n = sum(l); if (n <= room && kept.size + l.length <= LIMITS.ops) { room -= n; for (const o of l) kept.add(o); } }
  return all.filter((o) => kept.has(o));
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
