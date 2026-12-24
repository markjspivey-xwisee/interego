/**
 * Boot. Builds App by delegating to the panes; owns the one requestAnimationFrame loop, the shelf, the peers and window.__plv.
 * Reads the key and the shelf, loads the opening pack and draws the first piece, then loads each other pack in its own task and refreshes the Loom.
 */
import { PACKS } from '../packs/index.js';
import { openScan } from '../splat/cloud.js';
import { hangScan } from '../splat/paint.js';
import { SplatRenderer } from '../splat/renderer.js';
import { NAMELESS, Refusal, newKeys, readKeys, writeKeys } from '../src/bytes.js';
import { readMeeting } from '../src/meet.js';
import { Pluriverse } from '../src/engine.js';
import type { Landed } from '../src/engine.js';
import type { LoadedPack } from '../src/pack.js';
import { beginsAt } from '../src/quests.js';
import { setOutAs } from '../src/replay.js';
import { Scans } from '../src/scans.js';
import { visitorId } from '../src/sim.js';
import { Walk } from '../src/together.js';
import type { Ask, News } from '../src/together.js';
import type { Act, Hex, Id, Keys, Pack, PlayRecord, Pubkey, UniverseId } from '../src/types.js';
import { LIMITS, TICKS } from '../src/vocab.js';
import type { App, Arrival, Pane, Part, Quality, Road, Surface } from './app.js';
import { makeCodex } from './codexpane.js';
import type { CodexPane } from './codexpane.js';
import { makeCouncil } from './councilpane.js';
import { canLock, findHost, isLocked, lock, unlock } from './host.js';
import type { Host } from './host.js';
import { makeLoom, reaches } from './loom.js';
import type { LoomPane } from './loom.js';
import { alone, lastRoom, makeMeet, neat } from './meet.js';
import { Keeping, byHand as didAny, openShelf, unite } from './shelf.js';
import type { Kept, Last } from './shelf.js';
import { makeSound } from './sound.js';
import { makeUi } from './ui.js';
import type { Drafts } from './ui.js';
import { makeHands, scanSlot } from './hands.js';
import type { Hands } from './hands.js';
import { makeWalk } from './walk.js';
import type { WalkPane } from './walk.js';

const SURFACES: readonly (readonly [Surface, string, string])[] = [
  ['walk', 'Walk', 'Be in the place.'], ['loom', 'Loom', 'Every universe, and the threads between them.'], ['codex', 'Codex', 'This world written down: read it, question it, write in it.'], ['council', 'Council', 'Agents that propose, and you who decide.'],
];
/** What a key is called before its owner has said a name. */
const NOBODY = NAMELESS;
const saved = (n = 2): string => `Save it: if it is lost, nobody can add to ${n === 1 ? 'that universe' : 'them'} again, though anyone can still carry ${n === 1 ? 'it' : 'them'} on in a branch.`;

// ── how fine to draw ────────────────────────────────────────────────────────────────────

/** From the finest down: how densely things are painted, and drawn pixels to a CSS pixel. */
const LADDER: readonly (readonly [Quality, number])[] = [['high', 2], ['high', 1.5], ['medium', 1.5], ['medium', 1.2], ['medium', 1], ['low', 1], ['low', 0.8], ['low', 0.62]];
/** Steps down and climbs by how long frames really take, and remembers what was too much. */
export function makeLadder(from: number, changed: () => void): { readonly quality: Quality; readonly scale: number; readonly at: number; readonly ms: number; frame(dt: number): void; rest(ms: number): void } {
  let at = Math.max(0, Math.min(LADDER.length - 1, from)), best = 0, wait = 30, good = 0, ms = 0, idle = 1500, budget = 24;
  /** Where the steps down began and how long a frame took there, to see whether they helped. */
  let top: { readonly at: number; readonly ms: number } | null = null;
  const times: number[] = []; let stuck = 0; const go = (to: number): void => { at = to; times.length = 0; good = 0; idle = 1200; changed(); };
  return {
    get quality() { return LADDER[at]![0]; }, get scale() { return LADDER[at]![1]; }, get at() { return at; }, get ms() { return ms; },
    rest(t) { idle = Math.max(idle, t); times.length = 0; },
    frame(dt) {
      // A gap is not a slow frame: the page was away, or something was being built. Three of them one after another are, and then there is no use in going down by steps.
      if (dt > 400 && idle > 0) idle -= Math.min(dt, 1000); else if (dt > 400 && ++stuck > 2 && at < LADDER.length - 1) { stuck = 0; best = at + 1; top = null; go(LADDER.length - 1); }
      if (dt <= 0 || dt > 400) return; stuck = 0;
      if (idle > 0) { idle -= dt; return; }
      times.push(dt); if (times.length < 60) return;
      times.sort((a, b) => a - b); ms = times[30]!; const slow = times[52]!; times.length = 0;
      if (top && at >= top.at + 2 && ms > top.ms * 0.92) {
        // Two steps coarser and no quicker. See what the coarsest does: if that is no quicker either, the screen itself is slow, and it may as well look good.
        if (at < LADDER.length - 1) { best = at + 1; go(LADDER.length - 1); return; }
        budget = Math.max(budget, top.ms * 1.2); best = top.at; const back = top.at; top = null; go(back); return;
      }
      if ((ms > budget || slow > budget * 1.8) && at < LADDER.length - 1) { top ??= { at, ms }; best = at + 1; go(Math.min(LADDER.length - 1, at + (ms > budget * 2.5 ? 2 : 1))); return; }
      if (ms <= budget) top = null;
      good = ms < budget * 0.73 && slow < budget * 0.9 ? good + 1 : 0;
      // What was once too much is tried again only after a long good while: it may have been a busy minute.
      if (at > 0 && good >= (at > best ? 5 : wait)) { if (at <= best) { wait *= 2; best = at - 1; } go(at - 1); }
    },
  };
}

// ── boot ────────────────────────────────────────────────────────────────────────────────

const errors: string[] = [];
const probe: { ready: boolean; readonly errors: string[]; app: App | null; step(n: number): void; hash(): string; info(): Record<string, unknown> } = { ready: false, errors, app: null, step: () => undefined, hash: () => '', info: () => ({}) };
(window as unknown as { __plv: typeof probe }).__plv = probe;

const frame = document.getElementById('frame')!, canvas = document.getElementById('world') as HTMLCanvasElement;
const ui = makeUi(frame);
const note = (e: unknown): void => { errors.push(e instanceof Error ? `${e.name}: ${e.message}` : String(e)); };
/** Whether what has been made here is written down somewhere: only then may anybody be told that it is safe. */
let keeping: Keeping | null = null, lasts = (): boolean => true;
const safe = (): string => (keeping?.full || !lasts() ? 'Save what you made to a file before you load the page again.' : 'What you kept is safe.'), failed = (): string => `Something in the page failed. ${safe()} Try that again, or load the page afresh.`;
/** Written down and told. Whatever is not a Refusal is written down by the listener below, which ui.wrong hands it to. */
const fault = (e: unknown): void => { if (e instanceof Refusal) note(e); ui.wrong(e); };
window.addEventListener('error', (e) => { if (/ResizeObserver/.test(e.message)) return; note(e.error ?? e.message); ui.tell(failed(), { tone: 'refused' }); });
window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); if (e.reason instanceof Refusal) ui.wrong(e.reason); else { note(e.reason); ui.tell(failed(), { tone: 'refused' }); } });

const idle = (): Promise<void> => new Promise((ok) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => ok(), { timeout: 1500 }); else setTimeout(ok, 200); });
/** One task for the browser to draw in and to hear a finger, so that long work never holds the page for as long as all of it takes. */
const breath = (): Promise<void> => new Promise((ok) => { setTimeout(ok); });
/**
 * Reads a pack, and then each of its worlds, a little at a time: whoever walks meanwhile must not be held up. What asks about all of them afterwards, such as who is related
 * to whom, finds it read.
 */
async function readIn(plv: Pluriverse, pack: Pack): Promise<LoadedPack> {
  const all = plv.loading(pack); let x = all.next(); for (let t = performance.now(); !x.done; x = all.next()) if (performance.now() - t > 24) { await breath(); t = performance.now(); }
  for (const u of x.value.universes.values()) for (const read of [() => plv.view(u), () => plv.world(u), () => plv.card(u)]) { await breath(); read(); }
  return x.value;
}

/** Whose key it is, and what there is to say about it. `text`: as it is kept on this device. */
interface Mine { readonly keys: Keys; readonly text: string | null; readonly phrase: string | null; readonly was: 'here' | 'new' | 'spoilt' | 'shut' | 'nowhere' }
async function readKey(host: Host): Promise<Mine> {
  const ring = host.key; if (!ring) return { keys: newKeys(NOBODY), text: null, phrase: null, was: 'nowhere' };
  const { text, made, kept } = await ring.claim(() => writeKeys(newKeys(NOBODY))); if (!kept) return { keys: readKeys(text), text: null, phrase: null, was: 'nowhere' };
  if (isLocked(text)) {
    const found: { keys?: Keys; phrase?: string } = {};
    await ui.ask('Your key is locked', [{ id: 'phrase', label: 'The phrase', need: true, secret: true }], 'Open it', 'What you have made here answers to it. If you close this you can still look at everything, and begin something new, but not add to what is yours.', undefined,
      async (got) => { const t = await unlock(text, got['phrase']!); if (t === null) throw new Refusal('not-the-phrase', 'That is not the phrase.', 'Try it once more.'); found.keys = readKeys(t); found.phrase = got['phrase']!; });
    if (found.keys && found.phrase !== undefined) return { keys: found.keys, text, phrase: found.phrase, was: 'here' };
    // Whoever goes on without it is the same somebody each time.
    for (const t of ring.before()) try { if (!isLocked(t)) return { keys: readKeys(t), text: null, phrase: null, was: 'shut' }; } catch { /* Not that one. */ }
    const guest = newKeys(NOBODY); await ring.lay(writeKeys(guest)).catch(note); return { keys: guest, text: null, phrase: null, was: 'shut' };
  }
  try { return { keys: readKeys(text), text, phrase: null, was: made ? 'new' : 'here' }; } catch (e) {
    // What is spoilt is laid behind the new one and not thrown away: somebody may still make it out by hand.
    note(e); const next = newKeys(NOBODY), t = writeKeys(next); let there = true; await ring.use(t).catch((x: unknown) => { note(x); there = false; }); return { keys: next, text: there ? t : null, phrase: null, was: 'spoilt' };
  }
}

async function boot(): Promise<void> {
  const opening = PACKS[0]; if (!opening) throw new Refusal('no-world', 'This page was built with no world in it.', 'Add a pack to packs/index.ts and build it again.');
  const pack = await opening.load();
  ui.premise(pack.title, pack.inversion);
  // One frame, so that the sentence is on the screen before the work begins.
  await new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok)); });
  const host = findHost(), window0 = ((): string | null => { try { return sessionStorage.getItem('plv.window'); } catch { return null; } })(), mined = readKey(host), [mine, shelf] = await Promise.all([mined, openShelf(host.shelf, window0, mined.then((x) => x.keys.pub))]), { keys: me } = mine; let { text: keyText, phrase } = mine;
  try { sessionStorage.setItem('plv.window', shelf.id); } catch { /* Then a page that is loaded again is taken for the last one that was closed. */ }
  let kept = shelf.kept; lasts = () => host.shelf.keeps;
  // What was given out the last time is not given out again until somebody has said so: there may be others here now.
  const paused = new Set(Object.entries(kept?.gives ?? {}).filter(([, [on]]) => on).map(([u]) => u));
  const plv = new Pluriverse(me, { ...(kept?.lens ? { lens: kept.lens[0] } : {}), ...(kept ? { forgotten: Object.entries(kept.gone ?? {}).filter(([, [is]]) => is).map(([u]) => u) } : {}) });
  await breath(); const first = await readIn(plv, pack), opens = new Map<UniverseId, Id>([[first.open.u, first.open.place]]); await breath();
  // Every signature is looked at again, and there may be thousands: some at a time.
  if (kept) for (let left = 1; left > 0; await breath()) { const r = plv.import(kept.bundle, { max: 60 }); left = r.left; if (left === 0 && r.refused.length > 0) { errors.push(`shelf: ${r.refused.length} refused, the first because ${r.refused[0]!.why}`); } }

  // ── what is where ──
  const sound = makeSound(), state = { u: first.open.u, place: first.open.place, surface: 'walk' as Surface };
  let told = kept?.told === true, about = (): void => undefined, acted = false, renderer: SplatRenderer | null = null, blind: unknown = null, frozen = false, walk: WalkPane | null = null;
  try { renderer = new SplatRenderer(canvas, { bloom: true, half: true }); } catch (e) { blind = e; }
  const step = ((): number => { try { return Number(localStorage.getItem('plv.fine') ?? 2); } catch { return 2; } })();
  const fit = (): void => { renderer?.resize(frame.clientWidth, frame.clientHeight, Math.min(window.devicePixelRatio || 1, ladder.scale)); };
  const ladder = makeLadder(Number.isInteger(step) ? step : 2, () => { fit(); try { localStorage.setItem('plv.fine', String(ladder.at)); } catch { /* Measured afresh next time. */ } });
  new ResizeObserver(fit).observe(frame); fit();

  /** When each was last told that you are here. */
  const greeted = new Map<Road['channel'], number>(), greet = (c: Road['channel'], p: Road['peer']): void => { greeted.set(c, performance.now()); p.hello(); };
  /** Takes down the note that you were in a room when the page went, once you are in one. */
  let wasIn = (): void => undefined;
  const company: Road[] = [], stale = new Set<Surface>(), bar = new Set<Surface>(['walk']);
  /** What has been said to somebody once and need not be again: `key:` that the key of this name is gone, `been:` what a page is for, `with:` how a walk with others set out, so that their part of it is known when it comes. */
  const said = new Set<string>(), /** The same, but only for as long as this page is open: opening it is nothing to write down. */ passing = new Set<string>(), barOf = (xs: readonly string[] = []): void => { for (const s of xs) if (SURFACES.some(([id]) => id === s)) bar.add(s as Surface); else said.add(s); };
  barOf(kept?.bar);
  // Files of splats. Whatever is claimed in a universe that is given out may be handed to whoever asks for it by its name.
  /** What is half written. Each is written down like where one stands: within a second, and once more as the page goes. */
  const half: Record<string, { readonly at: number; readonly text: string | null }> = { ...kept?.half }, WRITING = 'ask/', WITH = 'with', RELAY = 'relay';
  const halves: Drafts = { get: (k) => half[k]?.text ?? null, put(k, text) { if ((half[k]?.text ?? null) === text) return; half[k] = { at: Date.now(), text }; save(); } };
  ui.drafts = { get: (k) => halves.get(WRITING + k), put: (k, text) => { halves.put(WRITING + k, text); } };
  const eyes = new Set<(hash: Hex, hung: boolean) => void>(), leaving = new Map<Road['channel'], () => void>(), hanging = new Map<Hex, Promise<void>>(), saw = (hash: Hex, hung: boolean): void => { for (const f of eyes) try { f(hash, hung); } catch (e) { note(e); } };
  const scans = new Scans({ keep: host.shelf.scans, may: (h) => plv.scans().some((s) => s.hash === h), onChange: (h) => saw(h, false) });
  const hang = async (hash: Hex): Promise<void> => {
    const { at } = scans.where(hash); if (at === 'unfit') return;
    const b = await scans.bytes(hash); if (!b) { if (scans.where(hash).at === 'away') scans.want(hash); return; }
    try { hangScan(hash, await openScan(b)); } catch (e) { if (!(e instanceof Refusal)) note(e); scans.unfit(hash, e instanceof Refusal ? e.message : 'What is in it is no scan that can be read here.'); return; }
    saw(hash, true);
  };
  const stand = (): string => { try { return `${state.u}|${state.place}|${plv.view(state.u).hash}`; } catch { return ''; } };
  let stood = '';

  const app: App = {
    plv, ui, host, sound, company, scans,
    hang(hash) { let p = hanging.get(hash); if (!p) { p = hang(hash).catch(note).finally(() => { hanging.delete(hash); }); hanging.set(hash, p); } return p; },
    onScan(fn) { eyes.add(fn); return () => { eyes.delete(fn); }; },
    get renderer() { if (!renderer) throw blind; return renderer; },
    get u() { return state.u; }, get place() { return state.place; }, get session() { return walk?.session ?? null; }, get quality() { return ladder.quality; }, get surface() { return state.surface; }, get along() { return walk?.along ?? null; },
    go(s) {
      const pane = panes[s], along = app.along;
      // Whatever has been read about in the meantime, one goes back to those one walks with.
      if (s === 'walk' && along) { state.u = along.u; state.place = along.place.id; }
      if (!pane) { ui.wrong(blind instanceof Refusal && (s === 'walk' || s === 'loom') ? blind : new Refusal('no-pane', `The ${SURFACES.find(([id]) => id === s)![1]} could not be opened.`, `Load the page again. ${safe()}`)); return; }
      if (s === state.surface && !pane.el.hidden) return; everyOff();
      if (s === 'walk' && !coming && plv.card(state.u).places.length === 0) { ui.wrong(new Refusal('no-place', `There is nowhere in ${plv.card(state.u).name} to stand yet.`, 'Begin a place in the Codex: a name, and what the ground is.')); return; }
      if (state.surface === 'walk' && s !== 'walk') { ui.premise('', null); if (!asking()) leave(); }
      ui.closeSheet(); const from = panes[state.surface]; if (from) { from.hide(); from.el.hidden = true; }
      if (!undoing) { const i = trail.indexOf(s); if (i >= 0) trail.length = i; else trail.push(state.surface); }
      state.surface = s; frame.dataset['surface'] = s; frozen = false; bar.add(s); drawBar(); ladder.rest(800);
      pane.el.hidden = false; pane.show(); if (stale.delete(s)) pane.refresh();
      if (s === 'walk' && !coming && !along && stood !== stand()) void arrive({}).catch(ui.wrong);
      // What a page is for is said once, when somebody first comes to it, and no longer than they are there.
      about(); if (s !== 'walk' && !said.has(`been:${s}`) && !undoing) { said.add(`been:${s}`); const [, name, says] = SURFACES.find(([id]) => id === s)!; about = ui.tell(`${name}. ${says}`); }
      if (!undoing) save();
    },
    first(what, onlyAsk) { const k = `once:${what}`, yes = !said.has(k) && !passing.has(k); if (yes && onlyAsk !== true) { said.add(k); save(); } return yes; },
    reveal(s) { if (bar.has(s)) return; bar.add(s); drawBar(s); save(); },
    async enter(u, place, o = {}) {
      const card = plv.card(u), to = place ?? (card.places.some((p) => p.id === state.place) ? state.place : opens.get(u) ?? beginsAt(plv.world(u)) ?? card.places[0]?.id);
      if (to === undefined) throw new Refusal('no-place', `${card.name} has no place to walk in yet.`, 'Open the Codex and begin one: a name, and what the ground is.');
      if (!await app.goAlone(`You are about to go ${o.turning ? 'over ' : ''}to ${card.name}.`)) return;
      const here = state.u; leave(!o.fresh && u === here);
      // What the walk so far has changed is taken back, and what was written stands. Where it is only tried, all of that is put back when the trial is over.
      // Otherwise the same world goes on where that walk has been kept, which may be beside it.
      const at = u === here ? state.u : u, tried = o.fresh && o.trying ? plv.attempt(at) : undefined, on: Arrival = tried ? { ...o, tried } : o; u = tried ? tried.u : o.fresh ? plv.fresh(at).u : at;
      const before = { u: state.u, place: state.place }, was = walk?.session ?? null;
      state.u = u; state.place = to;
      try { if (state.surface === 'walk') await arrive(on); else { coming = on; app.go('walk'); await arrive(on); } } catch (e) { coming = null; if (tried && !walk?.trying) plv.leaveOff(tried); if (walk?.session === was) { state.u = before.u; state.place = before.place; } throw e; }
      // Whoever turned the world has just been told what is otherwise in it.
      const between = o.turning ? null : ofBetween();
      if (between) speak(...between); else if (u !== before.u && !o.turning && !o.beside) { speak(card.name, premise(u)); app.first(`why:${u}`); }
      save();
    },
    read(u, id) {
      const card = plv.card(u); if (!book) throw new Refusal('no-pane', 'The Codex could not be opened.', `Load the page again. ${safe()}`);
      // Keeping the run may have begun a branch of what was asked for, and then it is that branch that is read.
      const from = state.u; if (state.surface === 'walk') leave();
      if (u !== from) { state.u = u; state.place = card.places.some((p) => p.id === state.place) ? state.place : opens.get(u) ?? card.places[0]?.id ?? state.place; for (const [s] of SURFACES) stale.add(s); save(); }
      book.open(id); app.go('codex');
    },
    inspect(id) { onFoot().inspect(id); }, dispute(id) { onFoot().dispute(id); }, openRift(to) { onFoot().openRift(to); },
    async act(a) {
      if (!a.ready) throw new Refusal('not-ready', a.need ?? 'That cannot be done now.', '');
      if (a.act === 'walk') { await app.enter(a.u, a.on); return; }
      if (a.act === 'share' && a.on !== 'off') { await give(a.u); return; }
      let input: Record<string, string> | null = {};
      if (a.expects.length > 0) input = await ui.ask(a.label, a.expects.map((e) => ({ id: e.id, label: e.label, need: e.required, ...(e.options ? { options: e.options } : {}) })), a.label, a.means, `${a.u} ${a.on ?? ''}`.trim());
      if (!input) return;
      // What was done here so far is kept first, and the act is then done to where that landed. What is chosen on a walk goes with the walk, and what is chosen at the desk stays.
      const from = a.u, walking = state.surface === 'walk'; let on: Act = a; if (a.act !== 'share') { leave(); if (from !== state.u && kept0 === from) on = { ...a, u: state.u }; }
      const r = await plv.do(on, input, { walking });
      if (a.act === 'fork') { await app.enter(r.u); return; }
      // What a form asks for is read on the form. What came of it is news, which the Codex tells itself, with the way to undo it.
      app.land(r, a.expects.length === 0 || a.means === '' ? a.means : state.surface === 'codex' ? undefined : 'It is said, under your name.');
    },
    land(r: Landed, said) {
      // A run still going when something was said is kept as well, and before the place is built again.
      const along = app.along !== null, moved = r.forked && r.u !== state.u, then = along ? ' You will stand in it when your walk together is over.' : '';
      if (r.commit && walk?.session?.changed && !along) app.keep();
      if (moved) { state.u = r.u; if (along) later = r.u; }
      if (r.commit) { if (!along && (r.u === state.u || moved)) again(); app.reveal('loom'); }
      // That one goes on in a copy is told once of each copy, and once of what came of what: the walk that was kept just now may have said it already.
      const told = copies.has(r.u) || performance.now() - copied < 8000; if (moved) { copies.add(r.u); copied = performance.now(); }
      if (moved && !told) ui.tell(`${said === '' ? '' : `${said ?? 'That is said.'} `}${along ? `It is so in a copy of this world that is your own.${then}` : r.beside ? `It is kept beside ${plv.card(plv.written(r.u)).name}, which stands as you wrote it.` : 'You go on in a copy of this world that is your own.'}`, { tone: 'good' });
      else if (said) ui.tell(`${said}${then}`, { tone: 'good' });
      save();
    },
    halves,
    async file(name, text, o) { if (await host.save(name, text)) ui.tell(o.said, { tone: 'good' }); else byHand(o.what, text, host.blind ? `If no file called ${name} has come down, it was refused here: this page is shown inside another one, and cannot tell. Then copy this, and paste it into a note or a file of your own.` : 'This page may not save a file here, or was told not to. Copy this, and paste it into a note or a file of your own.', o.note); },
    async copy(text, o) { if (await host.copy(text)) ui.tell(o.said, { tone: 'good' }); else byHand(o.what, text, 'This page may not reach the clipboard. All of it is marked: copy it with what your device has for that.', undefined, true); },
    keep(why) {
      // Where they have let go of the world they stand in, what its people do by themselves is nothing that anybody would keep.
      if (!walk?.session || (idling() && !walk.session.full)) return state.u;
      const w = walk.session instanceof Walk ? walk.session : null, had = plv.store.commits.size;
      let u = walk.keep(why); if (u !== state.u && plv.store.commits.size > had) { copies.add(u); copied = performance.now(); }
      if (w) { walkedWith(w, u, plv.store.commits.size > had); if (later !== null && later !== u) { u = later; state.u = u; again(); } later = null; }
      if (u !== state.u) state.u = u;
      stood = stand(); stale.delete('walk'); app.reveal('loom'); if (w) drawBar(); save(); return u;
    },
    get relayed() { return halves.get(RELAY); },
    join(name, channel, given) { const had = company.find((c) => c.channel === channel); if (had) return had.peer; const link = given === undefined ? null : neat(given), at = link ?? given; if (link !== null) { lastRoom.put({ link, was: 'in' }); wasIn(); } else if (at !== undefined) halves.put(RELAY, at); const peer = plv.company(channel); company.push({ ...(at === undefined ? {} : { at }), name, channel, peer, together: plv.together(channel) });
      // A window that is not looked at has its clocks slowed to a turn in a minute, and whoever is in the room would think that it had gone. So it answers what it hears there.
      const off = scans.join(channel), still = at === undefined ? undefined : channel.onText(() => { if (!document.hidden) return; if (performance.now() - (greeted.get(channel) ?? 0) > 10_000) greet(channel, peer); if (performance.now() - beat > 250) turned(); }); leaving.set(channel, () => { off(); still?.(); greeted.delete(channel); }); greet(channel, peer); return peer; },
    meet(r) { meets.open(r); },
    async reach(at, off = () => false) {
      if (!host.relay) throw alone(app);
      const link = neat(at), there = (): Road | undefined => (link === null ? undefined : company.find((r) => r.at === link)), had = there(); if (had) return had;
      const x = await host.relay(link ?? at), now = there(); if (off() || now) { x.channel.close?.(); return off() ? null : now ?? null; }
      app.join(x.name, x.channel, link ?? at); return company.find((r) => r.channel === x.channel) ?? null;
    },
    quit(r) { if (r.at !== undefined && r.at === lastRoom.get()?.link) { const link = company.filter((x) => x !== r && x.at !== undefined && readMeeting(x.at) !== null).at(-1)?.at; lastRoom.put(link === undefined ? null : { link, was: 'in' }); } if (app.along && r.together.walk === app.along) app.keep(); leaving.get(r.channel)?.(); leaving.delete(r.channel); for (const a of r.together.asks()) { heard.delete(a.id); called.delete(a.by); } r.together.close(); r.peer.close(); r.channel.close?.(); const i = company.indexOf(r); if (i >= 0) company.splice(i, 1); meets.look(); unasked(); },
    get named() { return plv.who(me.pub).name !== NOBODY; },
    async callMe(again = false) {
      const now = plv.who(me.pub).name; if (now !== NOBODY && !again) return true;
      const got = await ui.ask('What are you called?', [{ id: 'name', label: 'Name', need: true, ...(now === NOBODY ? {} : { value: now }), hint: 'It stands over your head, and beside the first and last letters of your key.' }], 'Call me that', undefined, undefined, (x) => rename(x['name']!)); return got !== null;
    },
    async come(r, ask) {
      if (!await app.callMe()) return;
      const s = walk?.session, mine = s?.sim.cast.find((m) => m.who === s.who), a = r.together.asks().find((x) => x.id === ask);
      // It has begun already, because the other said yes to you a moment earlier.
      if (app.along && r.together.walk === app.along && (!a || app.along.walkers.some((x) => x.by === a.by))) return;
      for (const o of company) if (o !== r) o.together.withdraw();
      // Whoever walks as somebody who lives where the others are comes as them.
      r.together.join(ask, { ...(s && a && s.u === a.u && s.place.id === a.place && s.who !== visitorId(me.pub) ? { as: s.who } : {}), ...(mine?.wears === undefined ? {} : { wears: mine.wears }) });
      r.peer.hello();
    },
    async anew(place) { await onFoot().anew(place); },
    async goAlone(what) {
      const w = app.along; if (!w) return true;
      const names = listed(fellows(w)), got = await ui.ask(`You are walking with ${names}`, [], 'Go my own way', `${what} That takes you out of the walk. What you have done so far is kept, and ${names} ${fellows(w).length === 1 ? 'goes' : 'go'} on without you.`);
      if (!got) return false;
      if (app.along) { lead = 'You go on by yourself now.'; app.keep(); }
      return true;
    },
    parts, owing, give,
    openKey,
    onEvents(fn) { return walk?.onEvents(fn) ?? (() => undefined); },
  };
  probe.app = app;
  const meets = makeMeet(app);

  /** A text to be copied by hand, and nothing claimed of it. A long one is shown by how it begins, for a phone is slow with all of it. */
  function byHand(what: string, text: string, why: string, note?: string, marked = false): void {
    const cut = !marked && text.length > 3000, box = ui.h('textarea', { class: 'raw', readonly: true, rows: '8', 'aria-label': what, value: cut ? `${text.slice(0, 2400)}\n…` : text }), all = (): void => { box.value = text; box.focus({ preventScroll: true }); box.select(); };
    const how = ui.h('p', { class: 'meta' }, cut ? `This is how it begins. The button copies all of it, ${Math.round(text.length / 1000).toLocaleString('en')} thousand letters.` : '');
    ui.sheet(what, [ui.h('p', { class: 'says' }, why), note === undefined ? null : ui.h('p', { class: 'note' }, note), box, how], { foot: [ui.button('Copy it', async () => { if (await host.copy(text)) { ui.tell('Copied. Paste it somewhere of your own before you close this page.', { tone: 'good' }); return; } all(); how.textContent = 'It would not copy by itself. All of it is here and marked now: copy it with what your device has for that.'; }, { kind: 'main' })] });
    if (marked) all();
  }

  /** This world was let go of in another window, and whoever stands in it still has done nothing in it since. */
  const idling = (): boolean => { if (!keeping?.passes(state.u) || app.along) return false; let run: PlayRecord | null = null; try { run = walk?.run() ?? null; } catch (e) { note(e); } return !run || !didAny(run); };

  // ── coming and going ──
  let coming: Arrival | null = null, kept0: UniverseId | null = null;
  /** Leaving a run by any road keeps it, without asking. `on`: it goes on in another place of the same world. A walk that was only tried is over otherwise, and nothing of it is kept. */
  const leave = (on = false): void => {
    kept0 = state.u; if (walk?.trying && !on) { state.u = walk.drop(); stood = 'elsewhere'; return; }
    if (walk?.session?.changed && !app.along) app.keep();
  };
  const onFoot = (): WalkPane => { if (!walk) throw blind instanceof Refusal ? blind : new Refusal('no-walk', 'The place could not be opened.', `Load the page again. ${safe()}`); if (state.surface !== 'walk') app.go('walk'); return walk; };
  const arrive = async (o: Arrival): Promise<void> => { const w = coming ?? o; coming = null; ladder.rest(4000); frozen = false; stood = stand(); await onFoot().arrive(w); ladder.rest(1500); };
  /** The same spot, in the place as it is now. */
  const again = (): void => {
    if (state.surface !== 'walk' || !walk) { stood = 'elsewhere'; return; }
    stale.delete('walk'); const s = walk.session, b = s?.sim.state.beings.find((x) => x.id === s.who);
    void arrive({ ...(s && b ? { as: s.who, at: [b.x, b.y, b.z] as const } : {}), ...(s && s.world.through !== null ? { through: s.world.through } : {}) }).catch(ui.wrong);
  };
  /** What a world is about, for whoever comes to it: a branch says what went otherwise there, and one that began by itself the one thing it turns over. */
  const premise = (u: UniverseId): string => { const c = plv.card(u); return c.how === 'root' && c.inversion ? c.inversion : c.why; };
  /** Copies one has been told of, and when that was last. */
  const copies = new Set<UniverseId>(); let copied = -1e9;
  let hushed = 0;
  /** A place between two worlds is about neither of them, and says itself what it is: its name and what is said of it. Null anywhere else. */
  const ofBetween = (): readonly [string, string] | null => { const at = walk?.session?.place, says = at?.look.beyond ? plv.world(state.u).text(state.place, 'says', '') : ''; return at && says !== '' ? [at.name, says] : null; };
  const speak = (title: string, text: string): void => { ui.premise(title, text); const since = performance.now(); hushed = since; const end = (): void => { if (hushed !== since) return; hushed = 0; ui.premise('', null); }; setTimeout(end, 12_000); const go = (): void => { setTimeout(end, Math.max(0, 1600 - (performance.now() - since))); window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); }; window.addEventListener('pointerdown', go); window.addEventListener('keydown', go); };

  // ── the bar ──
  let hands: Hands | null = null;
  const nav = document.getElementById('bar')!, corner = document.getElementById('corner')!, buttons = new Map<string, HTMLButtonElement>();
  /** Each is made once and stays the same one, so that whoever goes by the keyboard is not thrown off it by what it does. */
  const key = (id: string, run: () => void, ...inside: (Node | string)[]): HTMLButtonElement => { let b = buttons.get(id); if (!b) buttons.set(id, b = ui.h('button', { type: 'button', class: id, onclick: () => { try { run(); } catch (e) { ui.wrong(e); } } }, ...inside)); return b; };
  const lay = (at: HTMLElement, want: readonly HTMLElement[]): void => { for (const c of [...at.children]) if (!want.includes(c as HTMLElement)) c.remove(); want.forEach((b, i) => { if (at.children[i] !== b) at.insertBefore(b, at.children[i] ?? null); }); };
  const label = (b: HTMLElement, says: string): void => { if (b.title !== says) { b.title = says; b.setAttribute('aria-label', says); } };
  const drawing = (...d: readonly string[]): SVGElement => ui.svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round' }, ...d.map((x) => ui.svg('path', { d: x })));
  /** Building is on hand from the start for whoever asked for everything, and for anyone else once something here is theirs. */
  const builds = (): boolean => hands !== null && state.surface === 'walk' && !app.along && (SURFACES.every(([s]) => bar.has(s) || !panes[s]) || [...plv.store.charters.values()].some((c) => c.keepers.includes(me.pub) && !plv.store.sealed(c.id)));
  function drawBar(fresh?: Surface): void {
    const there = SURFACES.filter(([s]) => panes[s]), shown = there.filter(([s]) => bar.has(s));
    lay(nav, [...(shown.length > 1 ? shown.map(([s, name, title]) => { const b = key(`to-${s}`, () => app.go(s), name); b.title = title; b.classList.toggle('new', s === fresh); if (s === state.surface) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); return b; }) : []),
      ...(builds() ? [((b) => { b.title = 'Put something down where you stand (B)'; return b; })(key('build', () => hands?.build(), 'Build'))] : [])]);
    const on = key('sound', () => { sound.mute(!sound.muted); drawBar(); ui.tell(sound.muted ? 'The sound is off.' : 'The sound is on.'); }), off = sound.muted, owes = owing1(), more = key('more', openAll, drawing('M4.5 7.5c5-.7 10-.7 15-.1M4.8 12.2c5 .5 9.6.3 14.4-.2M4.5 16.8c4.8-.6 9.9-.5 15 .1'));
    if (on.dataset['is'] !== String(off)) { on.dataset['is'] = String(off); on.replaceChildren(drawing('M4 9.6v4.9h3.2l4.5 3.8V5.8L7.2 9.6z', ...(off ? ['M15.6 9.7l5 5M20.6 9.7l-5 5'] : ['M15 9.3c1.5 1.6 1.5 3.9 0 5.5', 'M17.6 6.8c3 3 3 7.5 0 10.5']))); } label(on, off ? 'Turn the sound on' : 'Turn the sound off'); label(more, `More: every page, your key, and where your worlds are kept${owes ? '. You have no copy yet of what you made' : ''}`);
    const all = key('all', () => { for (const [s] of SURFACES) bar.add(s); drawBar(); save(); nav.querySelector('button')?.focus({ preventScroll: true }); everyOff = ui.tell('Every page of this world is open to you now, at the foot of the screen.', { act: { label: 'What each is for', run: openAll } }); }, 'Everything'); all.title = `Show every way to see this world now${owes ? '. You have no copy yet of what you made' : ''}`; for (const b of [all, more]) b.classList.toggle('owes', owes);
    lay(corner, [...(keeping?.full ? [key('unsaved', openStore, 'Not saved')] : !host.shelf.keeps && ours() ? [key('unkept', openStore, 'Not kept')] : []), shown.length < there.length ? all : more, on]);
  }
  /** Something here was made with this key. */
  const ours = (): boolean => [...plv.store.charters.values()].some((c) => c.keepers.includes(me.pub) && !plv.store.sealed(c.id));
  /** There is something to lose, and whoever made it has not looked yet at how it is kept. Then More bears a mark. */
  function owing1(): boolean { return noticed && !told && mine.was !== 'shut' && ours(); }
  let everyOff = (): void => undefined;
  /** All there is to go to, and what each is for. */
  function openAll(): void {
    everyOff(); about();
    const row = (name: string, says: string, run: () => void, here = false): HTMLElement => ui.h('li', {}, ui.h('button', { type: 'button', class: 'way', 'aria-current': here ? 'page' : undefined, onclick: () => { try { run(); } catch (e) { ui.wrong(e); } } }, ui.h('span', { class: 'says' }, name), ui.h('span', { class: 'note' }, says)));
    const who = plv.who(me.pub).name;
    ui.sheet('Everything here', [
      ui.h('ul', { class: 'list' }, ...SURFACES.filter(([s]) => panes[s]).map(([s, name, says]) => row(name, says, () => { ui.closeSheet(); app.go(s); }, s === state.surface)), hands ? row('Build', 'Put something down where you stand, and say what it is.', () => { ui.closeSheet(); app.go('walk'); hands?.build(); }) : null),
      ui.h('ul', { class: 'list' },
        row('Meet somebody', host.relay ? 'Makes a link to send. Whoever opens it comes to you, wherever they are, and you can walk one world together.' : 'This page can make no link. The game opened by itself can, and this says where it is.', () => { ui.closeSheet(); meets.open(); }),
        row('Your key', 'What you make answers to it. Save it, lock it, or use one you saved.', openKey),
        row('What you are called', who === NOBODY ? 'You have not said yet.' : `${who}, to everybody else.`, () => { void app.callMe(true).then((yes) => { if (yes) openAll(); }).catch(ui.wrong); }),
        row('Where your worlds are kept', keeping?.full ? 'What is new is not kept anywhere yet.' : `${host.shelf.where.charAt(0).toUpperCase()}${host.shelf.where.slice(1)}.${owing1() ? ' You have no copy of it yet.' : ''}`, openStore)),
    ]);
  }

  // ── the way back ──
  /** Whatever lies open has an entry in the browser's history, so that Back closes it, then goes back a page of this world, and only then leaves. In a frame that has no history of its own nothing is lost but that. */
  const trail: Surface[] = []; let undoing = false, barred = 0, stands = ((): number => { try { const n = (history.state as { readonly plv?: unknown } | null)?.plv; return typeof n === 'number' ? n : 0; } catch { return 0; } })();
  const depth = (): number => ui.sheets + (hands?.busy ? 1 : 0) + trail.length + (state.surface === 'codex' || trail.includes('codex') ? book?.behind ?? 0 : 0);
  const undo = (): void => { undoing = true; try { if (ui.sheets > 0) ui.back(); else if (hands?.busy) hands.drop(); else if (state.surface === 'codex' && book && book.behind > 0) book.back(); else { const s = trail.pop(); if (s) app.go(s); } } catch (e) { ui.wrong(e); } finally { undoing = false; } };
  const markWay = (now: number): void => { if (now < barred) return; try { for (const d = depth(); stands < d; stands++) history.pushState({ plv: stands + 1 }, ''); } catch { barred = now + 20_000; } };
  /** A link to a meeting that this page was opened with, or that was put in its address since. It goes out of the address at once: whoever looks over a shoulder, or is given that address, would have the key. */
  const linked = (): string | null => { if (!location.hash.startsWith('#meet=')) return null; const link = location.href; try { history.replaceState({ plv: stands }, '', location.pathname + location.search); } catch { /* A frame may have no say in its address. */ } return link; }, opened = linked();
  window.addEventListener('hashchange', () => { const link = linked(); if (link !== null) meets.come(link); });
  window.addEventListener('popstate', (e) => {
    if (location.hash.startsWith('#meet=')) return;
    const n = (e.state as { readonly plv?: unknown } | null)?.plv, to = typeof n === 'number' ? n : 0, was = stands; stands = to; if (to >= was) return;
    // What this entry stood for was closed by hand already, so it closes nothing: on to the next that does, or away.
    if (depth() <= to) { try { history.go(Math.min(-1, depth() - 1 - to)); } catch { /* Then it is only one press more. */ } return; }
    for (let d = depth(); d > to; d = depth()) { undo(); if (depth() >= d) break; }
  });

  // ── the shelf: what is made is written down at once, and where one stands within a second ──
  let going: Last = kept?.last ?? { u: state.u, place: state.place, at: 0 }, unsaid = (): void => undefined;
  /** Somebody has done something here. A window that is only opened and closed again leaves no word of it. */
  const stir = (): void => { const s = walk?.session, { through, year } = s?.world ?? {}, u0 = plv.store.charters.has(state.u); going = { u: state.u, place: state.place, at: did, surface: state.surface, ...(book ? { leaf: book.leaf } : {}), ...(state.surface === 'walk' && through != null ? { through } : {}), ...(state.surface === 'walk' && year !== undefined && u0 && year !== plv.world(state.u).year ? { year } : {}) }; };
  let did = 0;
  const save = (): void => { acted = true; did = Date.now(); keeping?.moved(); };
  const unsafe = (): void => { const w = keeping?.full; if (w) { unsaid(); unsaid = ui.tell(`${w.message} ${w.next}`, { tone: 'refused', stay: true, act: { label: 'Save it to a file', run: openStore } }); } };
  const keeper = keeping = new Keeping(host.shelf, plv, {
    now: () => { if (!acted && did === 0) return null; if (keyText !== null) host.key?.hold(keyText); let run: PlayRecord | null = null; try { run = walk?.run() ?? null; } catch (e) { note(e); /* A run that will not go on paper costs only itself. */ } stir(); return { last: going, left: walk?.left() ?? [], run }; },
    get bar() { return [...bar, ...said]; }, get told() { return told; }, get here() { return state.u; }, half, paused,
    full(why) { unsaid(); unsaid = () => undefined; if (why) unsafe(); drawBar(); },
    gone(u) { goneOff(); goneOff = ui.tell(`You let go of ${plv.title(u)} in another window. It is here only for as long as you stand in it.`, { stay: true, brief: 'You have let go of this world.', act: { label: 'Keep it after all', run: () => { keeper.stays(); } } }); },
    stayed(us) { goneOff(); const u = us.includes(state.u) ? state.u : us[0]; if (u !== undefined && plv.store.charters.has(u)) ui.tell(`You have done something in ${plv.title(u)} here, so it stays, though you let go of it in another window.`, { tone: 'good' }); },
    back(u) { ui.tell(`${plv.title(u)} is here again. Another window of this page has kept it, or something was done in it there.`); },
    stopped(u) { ui.tell(`${plv.title(u)} is not given out any more. You stopped that in another window.`); },
    gave(u) { paused.add(u); if (noticed) goOnGiving(); },
    came(k: Kept, how, news) {
      if (how !== 'window') for (const [n, x] of Object.entries(k.half ?? {})) if ((half[n]?.at ?? -1) < x.at) half[n] = x;
      barOf(k.bar); told ||= k.told === true; walk?.recall(Object.values(k.left)); drawBar();
      if (how === 'window') return; const last = k.last; kept = kept ? unite(kept, k) : k; if (how === 'late') slow();
      if (how === 'afar' && mine.was === 'new') whoseKey(k);
      if (last && last.at > going.at && known(last.u)) ui.tell(how === 'late' ? 'What this browser keeps has opened, and everything you made is here.' : 'What you made on another device has come.', { tone: 'good', act: { label: 'Go to where you were', run: () => { void back(last).catch(ui.wrong); } } }); else if (news > 0) ui.tell(how === 'late' ? 'What this browser keeps has opened, and everything you made is here.' : 'What you made on another device has come.', { tone: 'good' });
    },
  }, shelf);
  let slow = (): void => undefined, goneOff = (): void => undefined;
  /** Where somebody was last: the place, or the leaf the book lay open at. */
  const back = async (l: Last): Promise<void> => {
    if (l.surface === undefined || l.surface === 'walk' || !panes[l.surface as Surface]) { await app.enter(l.u, l.place, { ...(l.through === undefined ? {} : { through: l.through }), ...(l.year === undefined ? {} : { year: l.year }) }); return; }
    if (state.surface === 'walk') leave(); state.u = l.u; state.place = l.place; if (l.leaf !== undefined) book?.turnTo(l.leaf); app.go(l.surface as Surface);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) keeper.leaving(); else for (const c of company) c.peer.hello(); });
  // A page that is closed goes its own way: the others are told, and what was done with them is written down first.
  window.addEventListener('pagehide', () => {
    const w = app.along; if (w) try {
      const names = fellows(w), at = company.find((r) => r.together.walk === w)?.at, had = plv.store.commits.size, u = app.keep(); halves.put(WITH, JSON.stringify({ names, ...(at === undefined ? {} : readMeeting(at) ? { room: true } : { at }), ...(plv.store.commits.size > had ? { u } : {}) }));
    } catch (e) { note(e); }
    keeper.leaving();
  });
  // A browser may put a page away whole and bring it back so. Then it has already said what there is to say.
  window.addEventListener('pageshow', (e) => { if (e.persisted) halves.put(WITH, null); });

  // ── the key ──
  let telling = false, noticed = false, touched = 0, keyOff = (): void => undefined;
  for (const e of ['pointerdown', 'pointermove', 'keydown'] as const) window.addEventListener(e, (x) => { if (e !== 'pointermove' || (x as PointerEvent).buttons > 0) { touched = performance.now(); did = Date.now(); } }, { capture: true, passive: true });
  /** Nobody is in the middle of anything, and nothing else is being said: not of a universe one has just turned to either. */
  const quiet = (): boolean => performance.now() - touched > 2500 && !document.querySelector('#news.on, #premise.on, #words.on, #sheets .sheet, #offer .tray') && !(state.surface === 'walk' && document.querySelector('.turned, .turning'));
  const whenQuiet = (fn: () => void): void => { if (quiet()) fn(); else setTimeout(() => whenQuiet(fn), 1000); };
  /** Somebody is in the middle of a story, or of a walk with others. */
  const engaged = (): boolean => { if (state.surface !== 'walk') return false; if (app.along) return true; try { return walk?.session?.perceive().quests.some((q) => q.from === 'thread' && !q.done && q.steps.some((x) => x.done)) ?? false; } catch { return false; } };
  /** That what somebody made can be lost. It is said once in a visit, never in the middle of a story, and goes by itself. The mark on More stays until they have looked. */
  const aboutKey = (): void => {
    if (told || telling) return; telling = true; const when = (): void => {
      if (told) return; if (!quiet() || engaged()) { setTimeout(when, 1000); return; }
      const all = 'What you have made here is only in this page. When it closes, that is gone, unless you keep a copy.', here = `What you have made is only ${host.shelf.where}, in this browser. If the browser is cleared, it is gone, unless you keep a copy.`;
      keyOff = ui.tell(!host.shelf.keeps ? all : keyText === null ? 'What you have made is kept, but not the key that makes it yours. When this page closes nobody can add to it again, unless you keep a copy of the key.' : /account/.test(host.shelf.where) ? 'What you have made is copied to your account, but the key that makes it yours is only in this browser. If the browser is cleared, nobody can add to it again, unless you keep a copy of the key.' : here, { act: { label: 'Keep a copy', run: openStore } });
    }; when();
  };
  /** Whoever has looked at it need not be told of it. */
  const looked1 = (): void => { keyOff(); if (told) return; told = true; keeper.write(0); drawBar(); };
  /** Written down again under another name, or locked. */
  const rekey = async (keys: Keys, lockWith: string | null): Promise<void> => {
    if (!host.key || keyText === null) return; if (isLocked(keyText) && phrase === null) throw new Refusal('locked-elsewhere', 'The key has been locked with a phrase in another window of this page.', 'Load this window again, and give the phrase.'); const text = lockWith === null ? writeKeys(keys) : await lock(writeKeys(keys), lockWith); await host.key.again(keyText, text); keyText = text; phrase = lockWith;
  };
  /** The key is written down first: where that is refused, they are still called what they were. A name that will not do is refused by the engine, and is not written. */
  async function rename(name: string): Promise<void> { const said = name.replace(/\s+/g, ' ').trim(); if (said !== '' && said.length <= LIMITS.id) await rekey({ ...me, name: said }, phrase); plv.rename(name); }
  async function useKey(): Promise<void> {
    let text = '';
    const n = plv.cards().filter((c) => c.mine).length, got = await ui.ask('Use a key I saved', [{ id: 'key', label: 'The whole text of the file', long: true, need: true, unkept: true }, { id: 'phrase', label: 'The phrase, if it was locked with one', secret: true }], 'Use this key', n > 0 ? 'The key that is here now is put behind it and not thrown away, but this page adds to nothing it keeps until you use it again.' : 'The page loads again and signs as that key from then on.', undefined, async (got) => {
      const given = got['key'] ?? '', shut = given.slice(Math.max(0, given.indexOf('This is the key'))), locked = isLocked(shut);
      const open = locked ? await unlock(shut, got['phrase'] ?? '') : given; if (open === null) throw new Refusal('not-the-phrase', 'That is not the phrase it was locked with.', 'Try it once more, or use a copy that is not locked.');
      const keys = readKeys(open); if (!host.key) throw new Refusal('no-shelf', 'This browser keeps nothing for this page, so it cannot remember a key.', 'Open the page in a browser window of its own and use the key there.');
      text = locked ? shut : writeKeys(keys);
    });
    if (!got || !host.key) return;
    if (app.along) app.keep(); else leave(); acted = true; keeper.jot(); await keeper.now(); await host.key.use(text); location.reload();
  }
  async function lockKey(): Promise<void> {
    const got = await ui.ask('Lock the key with a phrase', [{ id: 'phrase', label: 'A phrase', need: true, secret: true, hint: 'Four or five words that nobody would think of together.' }, { id: 'again', label: 'The same once more', need: true, secret: true }], 'Lock it', 'You are asked for it each time the page is opened. Nobody can open the key for you if you forget it, so save the key to a file first and keep that somewhere else.', undefined,
      ({ phrase: p = '', again }) => { if (p.length < 12) throw new Refusal('too-short', 'That is short enough to guess.', 'Use four words or more.'); if (p !== again) throw new Refusal('not-the-same', 'Those are two different phrases.', 'Write the second one once more.'); }); if (!got) return;
    const p = got['phrase']!;
    await rekey({ ...me, name: plv.who(me.pub).name }, p); ui.tell('Locked. You will be asked for the phrase when this page is opened again.', { tone: 'good' }); openKey();
  }
  const saveKey = (): Promise<void> => {
    const locked = keyText !== null && isLocked(keyText), holds = locked ? 'Whoever holds it and knows the phrase can add to your worlds as you.' : 'Whoever holds it can add to your worlds as you.';
    return app.file('pluriverse-key.txt', locked ? keyText! : writeKeys({ ...me, name: plv.who(me.pub).name }), { what: 'Your key, in words', said: `Saved as pluriverse-key.txt. ${holds}`, note: `Keep it somewhere private. ${holds}` });
  };
  // Another window has written the key down under another name, or locked it. It is the same key, and this window goes by what is written now.
  host.key?.onTurn((text) => {
    if (keyText === null || text === keyText) return; if (isLocked(text)) { keyText = text; phrase = null; return; }
    let k: Keys; try { k = readKeys(text); } catch { return; }
    if (k.pub !== me.pub) { ui.tell('Another window of this page signs with another key now. This one goes on with the key it had until you load it again.', { act: { label: 'Load it again', run: () => { keeper.jot(); location.reload(); } } }); return; }
    keyText = text; phrase = null; if (k.name !== plv.who(me.pub).name) plv.rename(k.name);
  });
  function openKey(): void {
    looked1();
    const n = plv.cards().filter((c) => c.mine).length, locked = keyText !== null && isLocked(keyText), here = keyText !== null, seenBy = host.key?.seenBy ?? null;
    const says = !here ? `${mine.was === 'shut' ? 'The key that is kept here is still locked, so for now you sign with another' : 'This browser keeps nothing for this page, so your key goes when the page closes'}. ${n > 0 ? `${n === 1 ? 'One universe here answers' : `${n} universes here answer`} to it. ${saved(n)}` : 'Whatever you begin or change here will answer to it, so save it if you mean to go on with that another day.'}` : n > 0 ? `${n === 1 ? 'One universe here answers' : `${n} universes here answer`} to a key that is only on this device. ${saved(n)}` : 'Whatever you begin or change here will answer to a key on this device.';
    ui.sheet('Your key', [
      ui.h('p', { class: 'says' }, says),
      ui.h('p', { class: 'meta' }, 'You sign as ', plv.who(me.pub).name, ' ', ui.h('span', { class: 'id' }, plv.who(me.pub).mark)),
      here && (locked || seenBy !== null) ? ui.h('p', { class: 'note' }, locked ? 'It is locked with a phrase, and nobody without the phrase can read it here while this page is closed.' : `It is kept as plain words, and any other page ${seenBy} can read what this one keeps.${canLock() ? ' A phrase keeps it shut while this page is closed.' : ''}`) : null,
      ui.h('div', { class: 'acts' },
        ui.button('Save the key', saveKey, { kind: 'main' }),
        ui.button('Use a key I saved', useKey),
        here && canLock() ? (locked ? ui.button('Take the lock off', async () => { await rekey({ ...me, name: plv.who(me.pub).name }, null); ui.tell('The key is kept as plain words again.'); openKey(); }, { kind: 'quiet' }) : ui.button('Lock it with a phrase', lockKey)) : null,
        ui.button('Change what you are called', async () => { if (await app.callMe(true)) openKey(); }, { kind: 'quiet' })),
    ]);
  }
  /** A key that has gone is told of, for what was made with it cannot be added to with another. */
  function whoseKey(k: Kept | null): void {
    const was = k?.me?.[0], heard = `key:${was?.slice(0, 16) ?? ''}`; if (mine.was === 'spoilt') ui.tell('The key on this device cannot be read, so for now you are somebody new here. Your worlds are safe, but not yours to add to.', { tone: 'refused', stay: true, brief: 'Your key could not be read.', act: { label: 'Use a key I saved', run: () => { void useKey().catch(ui.wrong); } } });
    else if (was !== undefined && was !== me.pub && mine.was !== 'shut' && !said.has(heard) && !host.key?.before().some((t) => { try { return readKeys(t).pub === was; } catch { return false; } })) ui.tell('The key you made these with is not on this device. If you saved it, use it now; otherwise what you change begins a branch.', { stay: true, brief: 'The key you made these with is not here.', seen: () => { said.add(heard); keeper.write(0); }, act: { label: 'Use a key I saved', run: () => { void useKey().catch(ui.wrong); } } });
  }

  // ── where it is all kept ──
  function openStore(): void {
    looked1(); const own = plv.cards().filter((c) => !c.sealed), all = (): string => plv.copyText(own.map((c) => c.u)), full = keeper.full, { aside } = shelf;
    ui.sheet('Where your worlds are kept', [
      ui.h('p', { class: 'says' }, full ? `${full.message} What is new is only in this page, and goes when it closes.` : own.length === 0 ? `Whatever you make here is kept ${host.shelf.where}.` : `${own.length === 1 ? 'The one universe here that did not come with the page is' : `The ${own.length} universes here that did not come with the page are`} kept ${host.shelf.where}.`),
      own.length === 0 ? null : ui.h('div', { class: 'acts' },
        ui.button('Save it all to a file', () => app.file('pluriverse-worlds.txt', all(), { what: 'All your worlds, as text', said: 'Saved as pluriverse-worlds.txt. The Loom takes it in again, here or on another device. Your key is not in it.', note: 'The Loom takes it in again, here or on another device. Your key is not in it.' }), { kind: 'main' }), ui.h('p', { class: 'need' }, 'Every universe of yours, with all of its past. The Loom takes it in again, here or anywhere.'),
        ui.button('Copy it all', () => app.copy(all(), { what: 'All your worlds, as text', said: 'Copied: every universe of yours, with all of its past.' })),
        ui.button('Save the key', saveKey), ui.h('p', { class: 'need' }, 'The key is what makes all this yours. Without the key nobody can add to it again, though anyone can carry it on in a branch. It is in a file of its own, because whoever holds it can write as you.'),
        full ? ui.button('Try to keep it here again', async () => { await keeper.now(); if (keeper.full) throw keeper.full; ui.closeSheet(); ui.tell('It is kept after all.', { tone: 'good' }); }) : null),
      aside.length === 0 ? null : ui.h('section', { class: 'part' }, ui.h('h3', {}, 'Put aside'), ui.h('p', { class: 'note' }, 'This could not be read when the page was opened. Nothing has been written over it, and it is here for as long as you like. A later printing of the page may be able to read it.'),
        ui.h('div', { class: 'acts' }, ui.button('Save it to a file', saveAside), ui.button('Throw it away', async () => { if (!await ui.ask('Throw it away?', [], 'Throw it away', 'Whatever is in it and could not be read is gone then.')) return; for (const f of shelf.aside) await f.drop?.(); (shelf as { aside: typeof shelf.aside }).aside = []; openStore(); }, { kind: 'quiet' }))),
    ]);
  }
  const saveAside = (): Promise<void> => app.file('pluriverse-put-aside.txt', shelf.aside.map((f) => f.text).join('\n\n'), { what: 'What was put aside', said: 'Saved as pluriverse-put-aside.txt.' });

  // ── the panes ──
  const panes: Partial<Record<Surface, Pane>> = {};
  let loom: LoomPane | null = null;
  /** A pane that cannot be made costs only itself. */
  const pane = <T extends Pane>(s: Surface, make: (a: App) => T): T | null => {
    try { const p = make(app); p.el.hidden = true; document.getElementById('panes')!.append(p.el); panes[s] = p; return p; } catch (e) { if (e !== blind) note(e); return null; }
  };
  // What can only be drawn is not offered where nothing can be drawn.
  await breath(); if (!blind) { walk = pane<WalkPane>('walk', makeWalk); if (walk) { hands = makeHands(app, walk); hands.slot(scanSlot(app, hands)); } loom = pane<LoomPane>('loom', makeLoom); }
  await breath(); const book = pane<CodexPane>('codex', makeCodex); pane('council', makeCouncil);
  probe.step = (n) => onFoot().step(n); probe.hash = () => onFoot().hash();
  probe.info = () => ({ u: state.u, place: state.place, surface: state.surface, quality: ladder.quality, scale: ladder.scale, ms: ladder.ms, bar: [...bar], shelf: host.shelf.where, universes: plv.cards().length, panes: Object.keys(panes), ...(walk?.info() ?? {}) });

  let turning = 0;
  plv.onChange(() => {
    if (keyText !== null) host.key?.hold(keyText); for (const [s] of SURFACES) stale.add(s); if (paused.size > 0) for (const u of plv.shared()) paused.delete(u); if (noticed && !told && mine.was !== 'shut' && ours()) { drawBar(); aboutKey(); } else if (!host.shelf.keeps) drawBar();
    // However many things change at once, what is on the screen is told once.
    if (!turning) turning = requestAnimationFrame(() => { turning = 0; if (stale.delete(state.surface)) try { panes[state.surface]?.refresh(); } catch (e) { ui.wrong(e); } });
  });
  // Where they stand only until they go, one deed is enough for it to stay, and that is written down before anything else can happen.
  walk?.onEvents((e) => { if (walk.session?.changed) save(); if (keeper.passes(state.u) && e.some((x) => x.kind === 'did')) keeper.jot(); });
  for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => sound.wake(), { capture: true, passive: true });
  drawBar();

  // ── walking with others ──
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1), listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);
  const fellows = (w: Walk): readonly string[] => { const all = w.walkers.filter((x) => !x.you), here = all.filter((x) => x.here); return (here.length > 0 ? here : all).map((x) => x.name); };
  const asking = (): boolean => company.some((r) => r.together.asks().some((a) => a.yours));
  /** Everything a universe holds goes with it, and it goes to everybody who can hear this page. Who that is, and whatever in it looks like a secret, is said before it is given. */
  async function give(u: UniverseId): Promise<void> {
    if (!await app.callMe()) return; plv.signed(u); const { alarms } = plv.manifest([u]), { name } = plv.card(u);
    if (!await ui.ask(`Give out ${name}?`, [], alarms.length > 0 ? 'Give it out all the same' : 'Give it out', `${reaches(app).says} It goes with all of its past, and so does whatever is said in it next. You can stop at any time, and whoever has it by then keeps it.${alarms.length > 0 ? ` Look at this first: something in it looks like a secret. ${alarms.slice(0, 5).join(' ')}` : ''}`)) return;
    plv.share(u, true); for (const r of company) r.peer.hello();
    const { who } = reaches(app); ui.tell(who ? `${cap(who)} can have ${name} now, with all of its past.` : `${name} is given out. Nobody is here to take it yet.`, { tone: 'good' });
  }
  function owing(): readonly string[] | null {
    // What is not kept yet, because one is still in it, is owed all the same.
    const { u } = state, on = walk?.session; if (on instanceof Walk && on.alone && on.u === u && on.changed) return on.walkers.filter((x) => !x.you).map((x) => x.name);
    if (!plv.card(u).mine || plv.shared().includes(u)) return null;
    const with1 = new Set<string>(), first = plv.store.charters.get(u)?.from?.[0], before = plv.store.closure(first?.heads ?? []);
    for (const id of plv.store.closure(plv.store.heads(u))) { const c = plv.store.commits.get(id); if (c?.play?.part !== undefined && c.author === me.pub && !before.has(id)) for (const m of c.play.cast) if (m.by !== undefined && m.by !== me.pub) with1.add(m.name ?? plv.who(m.by).name); }
    return with1.size > 0 ? [...with1] : null;
  }
  /** What the news of a walk that is over begins with, and the branch that was begun out of what was said while one walked. */
  let lead = '', later: UniverseId | null = null;
  const walkedWith = (w: Walk, u: UniverseId, kept: boolean): void => {
    const names = listed(w.walkers.filter((x) => !x.you).map((x) => x.name)), says = lead; lead = '';
    // What was put down or said on the way stands in a branch that was begun for it, and one goes on there.
    if (!kept && later !== null) { const u1 = later, given = plv.shared().includes(u1); ui.tell(`${says} What you added on the way is in ${plv.card(u1).name}, where you stand now.${given ? ` ${names} can have it.` : ''}`.trim(), { tone: 'good', ...(given ? {} : { act: { label: 'Give it out', run: () => { void give(u1).catch(ui.wrong); } } }) }); return; }
    if (!kept) { if (says) ui.tell(`${says} You changed nothing there, so there is nothing for you to keep. What ${names} did is theirs to give you.`); return; }
    const given = plv.shared().includes(u);
    ui.tell(`${says} Your part is kept in ${plv.card(u).name}${given ? `, which ${names} can have` : ''}.`.trim(), { tone: 'good', ...(given ? {} : { act: { label: 'Give it out', run: () => { void give(u).catch(ui.wrong); } } }) });
  };
  let known0: { readonly key: string; readonly parts: readonly Part[] } | null = null;
  function parts(): readonly Part[] {
    const at = plv.store.heads(state.u), key = `${state.u} ${plv.store.commits.size} ${at.join()}`; if (known0?.key === key) return known0.parts;
    // Those who lost each other each have an end of their own, and it is one walk still. Whoever kept nothing of it was in it all the same.
    const runs = [...plv.store.commits.values()].filter((c) => c.play?.part !== undefined), walked = new Set(runs.filter((c) => c.author === me.pub).map((c) => `with:${setOutAs(c.play!)}`));
    const here = plv.store.closure(at), out: Part[] = [], past = new Map<UniverseId, ReadonlySet<Hex>>(), all = [...plv.store.charters.values()].filter((c) => c.id !== state.u);
    for (const c of runs) {
      const p = c.play!, set = `with:${setOutAs(p)}`; if (c.author === me.pub || here.has(c.id) || !p.cast.some((m) => m.by === me.pub) || !p.cast.some((m) => m.by === c.author && m.who === p.part) || !(walked.has(set) || said.has(set)) || !p.heads.every((x) => here.has(x))) continue;
      const u = all.filter((x) => { let p = past.get(x.id); if (!p) past.set(x.id, p = plv.store.closure(plv.store.heads(x.id))); return p.has(c.id); }).sort((a, b) => Number(b.keepers.includes(c.author)) - Number(a.keepers.includes(c.author)))[0]; if (u) out.push({ commit: c.id, u: u.id, by: c.author, name: plv.who(c.author).name });
    }
    known0 = { key, parts: out }; return out;
  }
  /** Goes where the others are. What was done here before is kept first, and is not in that walk. */
  const setOut = (w: Walk): void => {
    for (const r of company) if (r.together.walk !== w) r.together.withdraw();
    ui.closeSheet(); if (walk?.session?.changed) app.keep();
    said.add(`with:${setOutAs({ u: w.u, heads: w.heads, place: w.place.id, clock: w.sim.clock, cast: w.sim.cast })}`);
    state.u = w.u; state.place = w.place.id; later = null; coming = { along: w };
    if (state.surface === 'walk') void arrive({}).catch(ui.wrong); else { app.go('walk'); void arrive({}).catch(ui.wrong); }
    drawBar(); save();
  };
  const tidings = (n: readonly News[], w: Walk | null): void => {
    for (const x of n) if (x.kind === 'said' && x.who !== undefined) walk?.say(x.who, x.text);
    const text = n.filter((x) => x.kind !== 'said' && x.kind !== 'ended').map((x) => x.text).join(' '), bad = n.some((x) => x.kind === 'lost' || x.kind === 'alone' || x.kind === 'unready');
    if (n.some((x) => x.kind === 'ended') && w && walk?.session === w) { lead = 'The walk is over, for all of you at the same moment.'; if (w.alone) lead = 'The walk is over.'; app.keep(); return; }
    if (text) ui.tell(text, bad ? { tone: 'refused' } : {});
    if (bad) drawBar();
  };
  const met = new WeakSet<Walk>(), heard = new Set<string>(), called = new Map<Pubkey, number>(); let beat = performance.now(), looked = 0;
  /** The sheet that says who is here says this as well, with the same button. */
  const reading = (): boolean => document.querySelector('.sheet:not([hidden]):not(.going) .those') !== null;
  /** Somebody asks, and is told of once, and not more often than anybody could mean it. */
  const invited = (r: Road, a: Ask, now: number): void => {
    if (a.yours || a.joined || heard.has(a.id) || reading() || meets.shows(r)) return;
    // Whoever asks anew while their first asking still stands here is told of at once, in its place.
    const old = [...open].find(([, x]) => x.by === a.by); if (!old && now - (called.get(a.by) ?? -1e9) < 20_000) return; heard.add(a.id); called.set(a.by, now); if (old) { open.delete(old[0]); old[1].off(); }
    if (a.cannot !== null) { ui.tell(`${cap(a.name)} asks who will walk with them, and you cannot. ${a.cannot}`); return; }
    const c = a.need === null ? plv.card(a.u) : null, at = c?.places.find((p) => p.id === a.place)?.name;
    const off = ui.tell(`${cap(a.name)} asks who will walk with them${at && c ? ` in ${at}, in ${c.name}` : ', in a universe that is on its way to you'}.`, { stay: true, brief: `${cap(a.name)} asks who will walk with them.`, seen: () => { open.delete(a.id); }, act: { label: 'Go with them', run: () => { void app.come(r, a.id).then(() => { if (r.together.asks().some((x) => x.id === a.id && x.joined)) ui.tell('You have said you will come. It begins as soon as everything is here and enough of you have said yes.'); }).catch(ui.wrong); } } }); open.set(a.id, { off, name: cap(a.name), by: a.by, r });
  };
  /** What stands on the screen of an asking goes when nobody asks it any more, and that is said. */
  const open = new Map<string, { readonly off: () => void; readonly name: string; readonly by: Pubkey; readonly r: Road }>();
  const unasked = (): void => { if (open.size === 0) return; const now = new Map(company.flatMap((r) => r.together.asks().map((a) => [a.id, a] as const))); for (const [id, x] of [...open]) if (now.get(id)?.joined !== false) { open.delete(id); x.off(); if (!now.has(id)) heard.delete(id); if (company.includes(x.r) && !now.has(id) && !app.along && ![...now.values()].some((a) => a.by === x.by || a.joined)) ui.tell(x.r.together.went(id) ?? `${x.name} asks no longer. You can ask them yourself, under Company in the Loom.`); } };
  /** While you walk with somebody nothing stands there of whoever else asks. If they still ask when it is over, that is told then. */
  const hush = (): void => { for (const [id, x] of [...open]) { open.delete(id); x.off(); heard.delete(id); } };
  /** What somebody gives out comes by itself. How each universe stood when it was last told of, and when that was. */
  const stood0 = new Map<UniverseId, { key: string; next: string; at: number }>(); let toldAt = -1e9;
  /** Tells once of a universe that has come from somebody, and again when more has come of it, though not each time that they say something. */
  const comes = (now: number): void => {
    const given = new Set(company.flatMap((r) => r.peer.stats().here.flatMap((x) => x.universes.map((y) => y.u)))), asked = new Set(company.flatMap((r) => r.together.asks().map((a) => a.u))), fresh: { readonly u: UniverseId; readonly more: boolean }[] = [];
    for (const u of plv.store.charters.keys()) {
      const key = plv.store.heads(u).join(), had = stood0.get(u); if (!given.has(u)) { if (had?.key !== key) stood0.set(u, { key, next: key, at: had?.at ?? -1e9 }); continue; }
      if (had?.key === key) continue; const c = plv.card(u);
      if (c.mine || c.sealed || u === state.u) { stood0.set(u, { key, next: key, at: now }); continue; }
      // It is told of when all of it is here, and nothing has come for half a second.
      if (had?.next !== key || c.missing > 0 || key === '') { stood0.set(u, { key: had?.key ?? '', next: key, at: had?.at ?? -1e9 }); continue; }
      if (app.along || asked.has(u) || now - toldAt < 20_000 || (had.key !== '' && now - had.at < 180_000)) continue;
      fresh.push({ u, more: had.key !== '' }); had.key = key; had.at = now;
    }
    const x = fresh[fresh.length - 1]; if (!x) return; toldAt = now;
    const own = [state.u, ...plv.cards().filter((c) => c.mine).map((c) => c.u)].find((y) => plv.card(y).mine && !plv.strangers(y, x.u)); loom?.came(fresh.map((y) => y.u), x.more, own ?? null);
  };
  /** Twenty turns to a second, whatever the picture does: a page that draws slowly, or is not looked at, must not hold the others up. */
  const turn = (): void => {
    const now = performance.now(); if (now - beat > 1500) beat = now - 1000;
    while (beat <= now) { beat += 1000 / TICKS; for (const r of company) r.together.beat(); walk?.pulse(); }
    for (const r of company) {
      const w = r.together.walk; if (w && !met.has(w)) { met.add(w); hush(); setOut(w); }
      const n = r.together.news(); if (n.length > 0) tidings(n, w);
    }
    if (now - looked < 500) return; looked = now; meets.look();
    const s = walk?.session; if (!app.along) for (const r of company) for (const a of r.together.asks()) {
      invited(r, a, now);
      if (a.yours && s && (s.u !== a.u || s.place.id !== a.place)) { r.together.withdraw(); ui.tell('You have gone on from where you asked them to come, so nobody is asked any more. You can ask again from here.'); }
    }
    unasked();
    if (!app.along) for (const p of parts()) if (!heard.has(p.commit)) {
      const key = plv.store.heads(p.u).join(); stood0.set(p.u, { key, next: key, at: now }); heard.add(p.commit); if (reading()) continue; const at = state.u;
      ui.tell(`${cap(p.name)}’s part of your walk has come.`, { tone: 'good', act: { label: 'See the two together', run: () => { try { app.go('loom'); loom?.preview(at, p.u); } catch (e) { ui.wrong(e); } } } }); break;
    }
    comes(now);
  };
  let broken = 0; const turned = (): void => { if (walk) try { turn(); broken = 0; } catch (e) { if (++broken < 3) { note(e); ui.wrong(e); } } };
  setInterval(turned, 25);

  /** A browser that runs short may take the picture away. The run waits for it, unless others are in it, and whoever is looking at nothing is told why. */
  let darkSince = 0, darkSaid = 0, darkOff = (): void => undefined;
  const dark = (now: number): boolean => {
    if (!renderer?.blank || (state.surface !== 'walk' && state.surface !== 'loom')) { if (darkSince > 0) { darkOff(); darkSince = darkSaid = 0; ladder.rest(1500); } return false; }
    if (darkSince === 0) darkSince = now; const gone = now - darkSince;
    // Whoever was speaking says it again once they can be seen.
    if (gone > 700 && darkSaid === 0) { darkSaid = 1; ui.words(null); darkOff = ui.tell('The picture has gone for a moment. Everything waits until it is back.', { stay: true }); }
    if (gone > 5000 && darkSaid === 1) { darkSaid = 2; darkOff(); darkOff = ui.tell(`The picture has not come back. ${keeper.full || !lasts() ? safe() : 'Where you are is written down, so load the page again and go on from there.'}`, { stay: true, tone: 'refused', act: { label: 'Load the page again', run: () => { did = Date.now(); keeper.jot(); location.reload(); } } }); }
    return true;
  };
  /** Whoever walks and says nothing is still somewhere, and is found there again. */
  let penned = 0, pennedAt = 0;
  const pen = (now: number): void => { const s = walk?.session; if (!s || did === 0 || now - pennedAt < 1500 || s.sim.state.tick === penned) return; penned = s.sim.state.tick; pennedAt = now; keeper.moved(); };
  let last = 0, faults = 0;
  const loop = (now: number): void => {
    requestAnimationFrame(loop); const dt = now - last; last = now; markWay(now);
    // While each key pressed draws a slow picture the timer has no turn, and whoever walks along would think that you had gone.
    if (performance.now() - beat > 250) turned();
    if (document.hidden || frozen) return;
    if (dark(now) && !app.along) return;
    pen(now);
    try { panes[state.surface]?.frame?.(now); faults = 0; } catch (e) { note(e); if (++faults > 2) { frozen = true; ui.wrong(e instanceof Refusal ? e : new Refusal('stopped', 'The picture has stopped.', `${safe()} Load the page again.`)); } }
    ladder.frame(dt);
  };
  requestAnimationFrame(loop);

  // ── the first piece ──
  // Whoever closed the page while only trying something finds the world as it stood before that.
  let { run } = shelf; const off = plv.putBack(), last1 = run ?? kept?.last, last0 = last1 && { ...last1, u: (run ? undefined : off.find((u) => plv.written(u) === last1.u)) ?? last1.u }; walk?.recall(Object.values(kept?.left ?? {}));
  function known(u: UniverseId): boolean { try { return plv.card(u).missing === 0; } catch { return false; } }
  const rest = PACKS.slice(1), more = async (): Promise<void> => { const p = rest.shift(); if (!p) return; const x = await p.load(); await breath(); const l = await readIn(plv, x); opens.set(l.open.u, l.open.place); };
  while (last0 && !known(last0.u) && rest.length > 0) await more();
  // They stood in it when it was let go of in another window, and then this one was closed.
  const gone1 = last0 !== undefined && !known(last0.u) && kept?.gone?.[last0.u]?.[0] === true; if (gone1) run = null;
  if (last0 && known(last0.u)) { state.u = last0.u; state.place = last0.place; }
  /** With no ground to stand on there is still a world to read. */
  const read = (): void => { for (const [s] of SURFACES) if (panes[s]) bar.add(s); ui.premise('', null); drawBar(); if (panes.codex) app.go('codex'); else if (panes.council) app.go('council'); };
  await breath(); if (walk) try {
    walk.el.hidden = false; walk.show(); await breath();
    const { surface, leaf, through, year } = (!run && last0 && state.u === last0.u && kept?.last) || { surface: undefined, leaf: undefined, through: undefined, year: undefined };
    if (surface !== undefined && surface !== 'walk' && panes[surface as Surface]) { if (leaf !== undefined) book?.turnTo(leaf); ui.premise('', null); app.go(surface as Surface); } else {
      const fresh0 = state.u === first.open.u && state.place === first.open.place && first.open.as !== null && !walk.left().some((x) => x.u === state.u && x.place === state.place);
      try { await arrive(run ? { run } : { ...(fresh0 ? { as: first.open.as! } : {}), ...(through === undefined ? {} : { through }), ...(year === undefined ? {} : { year }) }); } catch (e) {
        if (state.u === first.open.u && !run && !kept?.last) throw e;
        note(e);
        // The run cannot be gone through again: this page may not reckon as the one it was begun in did. Then one goes on from where it left everyone, and failing that from where the world begins.
        try { await arrive({}); } catch (x) { note(x); state.u = first.open.u; state.place = first.open.place; await arrive({}); }
        ui.tell(`The place you were last in could not be opened as you left it. ${safe()} It is in the Loom.`, { tone: 'refused' });
      }
      speak(...ofBetween() ?? [plv.card(state.u).name, premise(state.u)] as const); passing.add(`once:why:${state.u}`);
    }
  } catch (e) { fault(e); read(); } else { read(); if (blind instanceof Refusal && book?.leaf.includes('front')) note(blind); /* Its first page says so itself. */ else if (blind) fault(blind); }
  let lost = false;
  if (run?.cast.some((m) => m.by !== undefined && m.by !== me.pub) && walk?.session?.changed) { lead = ''; const names = run.cast.flatMap((m) => (m.by !== undefined && m.by !== me.pub ? [m.name ?? plv.who(m.by).name] : [])); lostThem({ names, room: true, u: app.keep() }); }
  else { const text = halves.get(WITH); halves.put(WITH, null); if (text !== null) try { lostThem(JSON.parse(text) as Parameters<typeof lostThem>[0]); } catch (e) { note(e); } }
  if (gone1) ui.tell('You let go of the world you were standing in, in another window. It is not here any more.');
  probe.ready = true;
  // A phone puts a page away while its owner writes to somebody, and that may have been to send them the link.
  if (opened !== null) meets.come(opened); else if (!lost && lastRoom.lost()) outOf('You were in a room when this page closed. To go back in, open its link again.', 'You were in a room when this page closed.');

  function outOf(text: string, brief: string): void { wasIn = ui.tell(text, { stay: true, brief, seen: () => { if (lastRoom.get() === null) lastRoom.put(null); } }); }
  /** Whoever was walking with others when the page went is told so, and is shown the way back to where they were. */
  function lostThem({ names, at, room: in1, u }: { readonly names: readonly string[]; readonly at?: string; /** Over a room. Which one it was is written down nowhere. */ readonly room?: boolean; readonly u?: UniverseId }): void {
    lost = true; const who = names.length > 0 ? listed(names) : 'others', road = at ?? null, host1 = ((): string => { try { return new URL(road!).host; } catch { return road ?? ''; } })();
    const text = `You were walking with ${who} and lost ${names.length === 1 ? 'them' : 'one another'} when the page closed. ${u !== undefined && plv.store.charters.has(u) ? `Your part is kept in ${plv.card(u).name}.` : 'You had changed nothing there yet.'}`;
    if (in1 === true) { outOf(`${text} To go back to them, open the link of the room again.`, `You were walking with ${who}.`); return; }
    ui.tell(text, { stay: true, brief: `You were walking with ${who}.`, act: road !== null && host.relay ? { label: `Join ${host1} again`, run: () => { void rejoin(road).catch(ui.wrong); } } : { label: 'See who is here', run: () => { app.go('loom'); loom?.company(); } } });
  }
  const rejoin = async (at: string): Promise<void> => { const r = await app.reach(at); if (r) ui.tell(`Joined ${r.name}.`, { tone: 'good', act: { label: 'See who is here', run: () => { app.go('loom'); loom?.company(); } } }); };

  // ── everything that can wait ──
  /** The place went on without them, by rule and never for longer than a few minutes of its own time. It is only so if they let it be. */
  const away = async (): Promise<void> => {
    const was = kept?.last; if (!was || acted || state.surface !== 'walk' || run || state.u !== was.u || !plv.card(was.u).mine) return;
    const gone = Math.floor((Date.now() - was.at) / 1000); if (gone < 600) return;
    await idle(); const w = plv.pass(was.u, Math.min(gone, 240) * TICKS, was.place), seen = new Set<string>(), lines = w.news.filter((e) => e.text !== undefined && (e.kind === 'did' || e.kind === 'met' || e.kind === 'world' || e.kind === 'changed') && !seen.has(e.text) && !!seen.add(e.text)).map((e) => e.text!);
    if (lines.length === 0) return;
    const here = plv.card(was.u).hash, read = (): void => {
      const s = ui.sheet('While you were away', [
        ui.h('p', { class: 'note' }, 'The people here went on by their own reasons. None of it is so until you let it be.'),
        ui.h('ul', { class: 'list' }, ...lines.slice(-12).map((l) => ui.h('li', {}, ui.h('p', { class: 'says' }, l)))),
        lines.length > 12 ? ui.h('p', { class: 'meta' }, `And ${lines.length - 12} smaller things before these.`) : null,
      ], { foot: [
        ui.button('Let it be so', () => { if (plv.card(was.u).hash !== here) throw new Refusal('moved-on', 'You have changed this universe since you came back, so that time no longer fits it.', 'Leave it as it is.'); s.close(); app.land(w.keep(), 'It happened. The place is as they left it.'); }, { kind: 'main' }),
        ui.button('As if no time had passed', () => s.close(), { kind: 'quiet' }),
      ] });
    };
    ui.tell(lines.length === 1 ? 'Something happened here while you were away.' : `${lines.length} things happened here while you were away.`, { act: { label: 'See what', run: read } });
  };
  let givingOff = (): void => undefined;
  /** Another window of this page may be open and giving it out at this moment. Then it was never closed, there is nothing to ask, and this one gives it out as well, as each does that hears of it. */
  function alsoGiven(): void {
    if (paused.size === 0) return; const own = new Set(host.channels.flatMap((c) => (c.own ? [c.channel] : []))), on = new Set(company.flatMap((r) => (own.has(r.channel) ? r.peer.stats().here.flatMap((x) => (x.by === me.pub ? x.universes.map((y) => y.u) : [])) : [])));
    for (const u of [...paused]) if (on.has(u) && known(u)) { plv.share(u, true); paused.delete(u); }
  }
  /** What was given out when the page was last closed. It is given out again only when somebody says so. */
  let askedOf: readonly UniverseId[] = [];
  const goOnGiving = (): void => whenQuiet(() => {
    alsoGiven(); givingOff(); const us = askedOf = [...paused].filter(known); if (us.length === 0) return; const names = `${listed(us.slice(0, 3).map((u) => plv.card(u).name))}${us.length > 3 ? ` and ${us.length - 3} more` : ''}`, one = us.length === 1;
    givingOff = ui.tell(`You were giving out ${names} when this page was last closed. Give ${one ? 'it' : 'them'} out again, to whoever is here?`, { stay: true, brief: `${names} ${one ? 'is' : 'are'} not given out just now.`, seen: () => { alsoGiven(); const left = us.filter((u) => paused.has(u)); askedOf = []; for (const u of left) paused.delete(u); if (left.length > 0) keeper.stops(left); },
      act: { label: 'Give out again', run: () => { for (const u of us) plv.share(u, true); keeper.write(0); for (const r of company) r.peer.hello(); const { who } = reaches(app); ui.tell(`${names} ${one ? 'is' : 'are'} given out again. ${who ? `${cap(who)} can have ${one ? 'it' : 'them'} now.` : 'Nobody is here to take it yet.'}`, { tone: 'good' }); } } });
  });
  /** What was being written when the page went. It is there again as soon as the same question is opened. */
  const unfinished = (): void => {
    const day = Date.now() - 86_400_000, all = Object.entries(half).filter(([k, x]) => x.text !== null && x.at > day && k.startsWith(WRITING)).sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : 1)), desk = book?.half ?? false;
    if (desk && (state.surface !== 'codex' || !/desk/.test(book?.leaf ?? ''))) ui.tell('What you were making on the desk is still there.', { act: { label: 'Go on with it', run: () => { app.go('codex'); book?.turnTo('{"at":"desk"}'); } } });
    if (all[0]) { const [title = '', about = ''] = all[0][0].slice(WRITING.length).split('\n'), u = about.split(' ')[0]!; ui.tell(`What you began to write under “${title}”${plv.store.charters.has(u) ? `, in ${plv.title(u)},` : ''} is kept. It is there when you open that again.`); }
  };
  /** What there is to say about what was kept, once the place is there and nobody is in the middle of anything. */
  const notices = (): void => {
    noticed = true;
    if (host.shelf.slow && mine.was !== 'new') slow = ui.tell('This browser is taking its time to open what it keeps. What you made before is not gone, and comes as soon as it does.', { stay: true });
    const whole = shelf.spoilt.reduce((n, x) => n + x.whole, 0);
    if (shelf.spoilt.length > 0) ui.tell(`Part of what this browser kept could not be read. ${whole > 0 ? `${whole === 1 ? 'One thing in it was whole, and is' : `${whole} things in it were whole, and are`} here. ` : ''}The rest is put aside, and nothing is written over it.`, { tone: 'refused', stay: true, act: { label: 'Save it to a file', run: () => { void saveAside().catch(ui.wrong); } } });
    whoseKey(kept);
    // Another window that is open has a moment to say so.
    if (paused.size > 0) setTimeout(goOnGiving, 5000); loom?.arrivals(); unfinished();
    if (mine.was === 'shut') return; if (plv.cards().some((c) => c.mine)) { drawBar(); aboutKey(); }
  };
  /** What was done in windows that are closed now, and that nobody kept: it is gone through again and kept, as leaving the place would have. */
  const others = async (): Promise<void> => {
    for (const { id, run: r } of shelf.others) {
      await idle(); if (!known(r.u)) continue;
      try {
        const s = plv.play(r.u, { place: r.place, cast: r.cast, ...(r.part === undefined ? {} : { as: r.part }), clock: r.clock, year: r.year, ...(r.through === undefined ? {} : { through: r.through }) });
        for (let t = 0, i = 0; t < r.ticks; t++) { for (; r.log[i]?.[0] === t; i++) s.act(r.log[i]![2], r.log[i]![1]); s.tick(); if (t % 400 === 399) await breath(); }
        const l = s.finish(); await keeper.kept(id); if (l.commit) ui.tell(`What you did in a window that was closed is kept in ${plv.card(l.u).name}.`, { tone: 'good' });
      } catch (e) { note(e); }
    }
  };
  // Nobody else is told that you are here before you have touched the page: it may only have been opened again by the browser.
  let stirred = touched > 0; for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => { if (!stirred) { stirred = true; meet(); } }, { capture: true, passive: true });
  const meet = (): void => { for (const c of host.channels) if ((c.own || stirred) && !company.some((x) => x.channel === c.channel)) try { app.join(c.name, c.channel); } catch (e) { note(e); } };
  host.onChange(() => { meet(); for (const [s] of SURFACES) stale.add(s); if (state.surface !== 'walk' && stale.delete(state.surface)) panes[state.surface]?.refresh(); });
  setInterval(() => { for (const c of company) if (!document.hidden || c.at !== undefined) greet(c.channel, c.peer); if (document.hidden) return; scans.beat(); alsoGiven(); if (askedOf.some((u) => !paused.has(u))) { givingOff(); askedOf = []; goOnGiving(); } }, 4000);
  while (rest.length > 0) { await idle(); try { await more(); } catch (e) { fault(e); } }
  /** Copies on the account are looked through as soon as there is one, and only then is what is here laid beside them. */
  let asked = false;
  const fromAfar = (): void => { const read = host.shelf.afar; if (!read || asked) return; asked = true; void read().then((texts) => keeper.afar(texts)).catch((e: unknown) => { asked = false; note(e); }); };
  meet(); notices(); await keeper.now(); host.onChange(fromAfar); fromAfar(); await others().catch(note);
  await away().catch(note);
}
boot().catch((e: unknown) => { fault(e); ui.premise('The world did not open', e instanceof Refusal ? `${e.message} ${e.next}` : `Load the page again. ${safe()}`); });
