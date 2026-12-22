/**
 * Boot. Builds App by delegating to the panes; owns the one requestAnimationFrame loop, the shelf, the peers and window.__plv.
 * Reads the key and the shelf, loads the opening pack and draws the first piece, then loads each other pack in its own task and refreshes the Loom.
 */
import { PACKS } from '../packs/index.js';
import { SplatRenderer } from '../splat/renderer.js';
import { Refusal, newKeys, readKeys, writeKeys } from '../src/bytes.js';
import { Pluriverse } from '../src/engine.js';
import type { Landed } from '../src/engine.js';
import type { Channel, Peer } from '../src/fed.js';
import { record } from '../src/replay.js';
import type { Act, Bundle, Id, Keys, UniverseId } from '../src/types.js';
import { TICKS } from '../src/vocab.js';
import type { App, Arrival, Pane, Quality, Surface } from './app.js';
import { makeCodex } from './codexpane.js';
import type { CodexPane } from './codexpane.js';
import { makeCouncil } from './councilpane.js';
import { findHost } from './host.js';
import type { Host, Shelf } from './host.js';
import { makeLoom } from './loom.js';
import { makeSound } from './sound.js';
import { makeUi } from './ui.js';
import { makeWalk } from './walk.js';
import type { WalkPane } from './walk.js';

const SURFACES: readonly (readonly [Surface, string, string])[] = [
  ['walk', 'Walk', 'Be in the place'], ['loom', 'Loom', 'Every universe, and the threads between them'], ['codex', 'Codex', 'Read the world, question it, write in it'], ['council', 'Council', 'Agents that propose, and you who decide'],
];
const SAVED = 'Save the key, or if it is lost nobody can add to this world again; anyone can still carry it on in a branch.';

// ── how fine to draw ────────────────────────────────────────────────────────────────────

/** From the finest down: how densely things are painted, and drawn pixels to a CSS pixel. */
const LADDER: readonly (readonly [Quality, number])[] = [['high', 2], ['high', 1.5], ['medium', 1.5], ['medium', 1.2], ['medium', 1], ['low', 1], ['low', 0.8], ['low', 0.62]];
/** Steps down and climbs by how long frames really take, and remembers what was too much. */
export function makeLadder(from: number, changed: () => void): { readonly quality: Quality; readonly scale: number; readonly at: number; readonly ms: number; frame(dt: number): void; rest(ms: number): void } {
  let at = Math.max(0, Math.min(LADDER.length - 1, from)), best = 0, wait = 30, good = 0, ms = 0, idle = 1500, budget = 24;
  /** Where the steps down began and how long a frame took there, to see whether they helped. */
  let top: { readonly at: number; readonly ms: number } | null = null;
  const times: number[] = [], go = (to: number): void => { at = to; times.length = 0; good = 0; idle = 1200; changed(); };
  return {
    get quality() { return LADDER[at]![0]; }, get scale() { return LADDER[at]![1]; }, get at() { return at; }, get ms() { return ms; },
    rest(t) { idle = Math.max(idle, t); times.length = 0; },
    frame(dt) {
      // A gap is not a slow frame: the page was away, or something was being built.
      if (dt <= 0 || dt > 400) return;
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
const FAILED = 'Something in the page failed. What you kept is safe; try that again, or load the page afresh.';
/** Written down and told. Whatever is not a Refusal is written down by the listener below, which ui.wrong hands it to. */
const fault = (e: unknown): void => { if (e instanceof Refusal) note(e); ui.wrong(e); };
window.addEventListener('error', (e) => { if (/ResizeObserver/.test(e.message)) return; note(e.error ?? e.message); ui.tell(FAILED, { tone: 'refused' }); });
window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); if (e.reason instanceof Refusal) ui.wrong(e.reason); else { note(e.reason); ui.tell(FAILED, { tone: 'refused' }); } });

const idle = (): Promise<void> => new Promise((ok) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => ok(), { timeout: 1500 }); else setTimeout(ok, 200); });
function readShelf(text: string | null): Shelf | null {
  if (text === null) return null;
  try { const s = JSON.parse(text) as Partial<Shelf> | null; return s?.plv === 1 && s.bundle ? (s as Shelf) : null; } catch { return null; }
}
async function readKey(host: Host): Promise<Keys> {
  const text = await host.key?.read().catch(() => null);
  if (text) { try { return readKeys(text); } catch (e) { fault(e); /* The spoilt key is left where it is: it may still be read by hand. */ return newKeys('A walker'); } }
  const me = newKeys('A walker'); await host.key?.write(writeKeys(me)).catch(() => undefined); return me;
}

async function boot(): Promise<void> {
  const opening = PACKS[0]; if (!opening) throw new Refusal('no-world', 'This page was built with no world in it.', 'Add a pack to packs/index.ts and build it again.');
  const pack = await opening.load();
  ui.premise(pack.title, pack.inversion);
  // One frame, so that the sentence is on the screen before the work begins.
  await new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok)); });
  const host = await findHost(), [me, shelfText] = await Promise.all([readKey(host), host.shelf.read().catch(() => null)]), kept = readShelf(shelfText);
  const plv = new Pluriverse(me, { ...(kept?.lens ? { lens: kept.lens } : {}), ...(kept ? { share: kept.shared } : {}) });
  const first = plv.load(pack), opens = new Map<UniverseId, Id>([[first.open.u, first.open.place]]);
  if (kept) { const r = plv.import(kept.bundle); if (r.refused.length > 0) errors.push(`shelf: ${r.refused.length} refused, the first because ${r.refused[0]!.why}`); }

  // ── what is where ──
  const sound = makeSound(), state = { u: first.open.u, place: first.open.place, surface: 'walk' as Surface };
  let told = kept?.told === true, renderer: SplatRenderer | null = null, blind: unknown = null, frozen = false, walk: WalkPane | null = null;
  try { renderer = new SplatRenderer(canvas, { bloom: true, half: true }); } catch (e) { blind = e; }
  const step = ((): number => { try { return Number(localStorage.getItem('plv.fine') ?? 2); } catch { return 2; } })();
  const fit = (): void => { renderer?.resize(frame.clientWidth, frame.clientHeight, Math.min(window.devicePixelRatio || 1, ladder.scale)); };
  const ladder = makeLadder(Number.isFinite(step) ? step : 2, () => { fit(); try { localStorage.setItem('plv.fine', String(ladder.at)); } catch { /* Measured afresh next time. */ } });
  new ResizeObserver(fit).observe(frame); fit();

  const company: { readonly name: string; readonly channel: Channel; readonly peer: Peer }[] = [], stale = new Set<Surface>(), bar = new Set<Surface>(['walk']);
  for (const s of kept?.bar ?? []) if (SURFACES.some(([id]) => id === s)) bar.add(s as Surface);
  const stand = (): string => { try { return `${state.u}|${state.place}|${plv.view(state.u).hash}`; } catch { return ''; } };
  let stood = '';

  const app: App = {
    plv, ui, host, sound, company,
    get renderer() { if (!renderer) throw blind; return renderer; },
    get u() { return state.u; }, get place() { return state.place; }, get session() { return walk?.session ?? null; }, get quality() { return ladder.quality; }, get surface() { return state.surface; },
    go(s) {
      const pane = panes[s];
      if (!pane) { ui.wrong(blind instanceof Refusal && (s === 'walk' || s === 'loom') ? blind : new Refusal('no-pane', `The ${SURFACES.find(([id]) => id === s)![1]} could not be opened.`, 'Load the page again. What you kept is safe.')); return; }
      if (s === state.surface && !pane.el.hidden) return;
      if (s === 'walk' && !coming && plv.card(state.u).places.length === 0) { ui.wrong(new Refusal('no-place', `There is nowhere in ${plv.card(state.u).name} to stand yet.`, 'Begin a place in the Codex: a name, and what the ground is.')); return; }
      if (state.surface === 'walk' && s !== 'walk') leave();
      ui.closeSheet(); const from = panes[state.surface]; if (from) { from.hide(); from.el.hidden = true; }
      state.surface = s; frame.dataset['surface'] = s; frozen = false; bar.add(s); drawBar(); ladder.rest(800);
      pane.el.hidden = false; pane.show(); if (stale.delete(s)) pane.refresh();
      if (s === 'walk' && !coming && stood !== stand()) void arrive({}).catch(ui.wrong);
    },
    reveal(s) { if (bar.has(s)) return; bar.add(s); drawBar(s); save(); },
    async enter(u, place, o = {}) {
      const card = plv.card(u), to = place ?? (card.places.some((p) => p.id === state.place) ? state.place : opens.get(u) ?? card.places[0]?.id);
      if (to === undefined) throw new Refusal('no-place', `${card.name} has no place to walk in yet.`, 'Open the Codex and begin one: a name, and what the ground is.');
      leave();
      const before = { u: state.u, place: state.place }, was = walk?.session ?? null;
      state.u = u; state.place = to;
      try { if (state.surface === 'walk') await arrive(o); else { coming = o; app.go('walk'); await arrive(o); } } catch (e) { coming = null; if (walk?.session === was) { state.u = before.u; state.place = before.place; } throw e; }
      if (u !== before.u) speak(card.name, card.why);
      save();
    },
    read(u, id) {
      const card = plv.card(u); if (!book) throw new Refusal('no-pane', 'The Codex could not be opened.', 'Load the page again. What you kept is safe.');
      // Keeping the run may have begun a branch of what was asked for, and then it is that branch that is read.
      const from = state.u; if (state.surface === 'walk') leave();
      if (u !== from) { state.u = u; state.place = card.places.some((p) => p.id === state.place) ? state.place : opens.get(u) ?? card.places[0]?.id ?? state.place; for (const [s] of SURFACES) stale.add(s); save(); }
      book.open(id); app.go('codex');
    },
    inspect(id) { onFoot().inspect(id); }, dispute(id) { onFoot().dispute(id); }, openRift(to) { onFoot().openRift(to); },
    async act(a) {
      if (!a.ready) throw new Refusal('not-ready', a.need ?? 'That cannot be done now.', '');
      if (a.act === 'walk') { await app.enter(a.u, a.on); return; }
      let input: Record<string, string> | null = {};
      if (a.expects.length > 0) input = await ui.ask(a.label, a.expects.map((e) => ({ id: e.id, label: e.label, need: e.required, ...(e.options ? { options: e.options } : {}) })), a.label, a.means);
      if (!input) return;
      // What was done here so far is kept first, and the act is then done to where that landed.
      const from = a.u; let on: Act = a; if (a.act !== 'share') { leave(); if (from !== state.u && kept0 === from) on = { ...a, u: state.u }; }
      const r = await plv.do(on, input);
      if (a.act === 'fork') { await app.enter(r.u); return; }
      app.land(r, a.means);
    },
    land(r: Landed, said) {
      // A run still going when something was said is kept as well, and before the place is built again.
      if (r.commit && walk?.session?.changed) app.keep();
      const moved = r.forked && r.u !== state.u;
      if (moved) state.u = r.u;
      if (r.commit) { if (r.u === state.u || moved) again(); app.reveal('loom'); if (plv.card(r.u).mine) aboutKey(); }
      if (moved) ui.tell(`You do not keep that universe, so this began one of your own: ${plv.card(r.u).name}. It shares all of the other's past.`, { tone: 'good' });
      else if (said) ui.tell(said, { tone: 'good' });
      save();
    },
    keep(why) {
      if (!walk?.session) return state.u;
      const u = walk.keep(why); if (u !== state.u) state.u = u;
      stood = stand(); stale.delete('walk'); app.reveal('loom'); if (plv.card(u).mine) aboutKey(); save(); return u;
    },
    join(name, channel) { const had = company.find((c) => c.channel === channel); if (had) return had.peer; const peer = plv.company(channel); company.push({ name, channel, peer }); peer.hello(); return peer; },
    openKey,
    onEvents(fn) { return walk?.onEvents(fn) ?? (() => undefined); },
  };
  probe.app = app;

  // ── coming and going ──
  let coming: Arrival | null = null, kept0: UniverseId | null = null;
  /** Leaving a run by any road keeps it, without asking. */
  const leave = (): void => { kept0 = state.u; if (walk?.session?.changed) app.keep(); };
  const onFoot = (): WalkPane => { if (!walk) throw blind instanceof Refusal ? blind : new Refusal('no-walk', 'The place could not be opened.', 'Load the page again. What you kept is safe.'); if (state.surface !== 'walk') app.go('walk'); return walk; };
  const arrive = async (o: Arrival): Promise<void> => { const w = coming ?? o; coming = null; ladder.rest(4000); frozen = false; stood = stand(); await onFoot().arrive(w); ladder.rest(1500); };
  /** The same spot, in the place as it is now. */
  const again = (): void => {
    if (state.surface !== 'walk' || !walk) { stood = 'elsewhere'; return; }
    stale.delete('walk'); const s = walk.session, b = s?.sim.state.beings.find((x) => x.id === s.who);
    void arrive({ ...(s && b ? { as: s.who, at: [b.x, b.y, b.z] as const } : {}), ...(s && s.world.through !== null ? { through: s.world.through } : {}) }).catch(ui.wrong);
  };
  let hushed = 0;
  const speak = (title: string, text: string): void => { ui.premise(title, text); const since = performance.now(); hushed = since; const end = (): void => { if (hushed !== since) return; hushed = 0; ui.premise('', null); }; setTimeout(end, 12_000); const go = (): void => { setTimeout(end, Math.max(0, 1600 - (performance.now() - since))); canvas.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); }; canvas.addEventListener('pointerdown', go); window.addEventListener('keydown', go); };

  // ── the bar ──
  const nav = document.getElementById('bar')!, corner = document.getElementById('corner')!;
  const drawBar = (fresh?: Surface): void => {
    const there = SURFACES.filter(([s]) => panes[s]), shown = there.filter(([s]) => bar.has(s));
    nav.replaceChildren(...(shown.length > 1 ? shown.map(([s, label, title]) => ui.h('button', { type: 'button', title, class: s === fresh ? 'new' : undefined, 'aria-current': s === state.surface ? 'page' : undefined, onclick: () => { try { app.go(s); } catch (e) { ui.wrong(e); } } }, label)) : []));
    corner.replaceChildren(shown.length < there.length
      ? ui.h('button', { type: 'button', title: 'Show every way to see this world now', onclick: () => { for (const [s] of SURFACES) bar.add(s); drawBar(); save(); nav.querySelector('button')?.focus({ preventScroll: true }); } }, 'Everything')
      : ui.h('button', { type: 'button', 'aria-pressed': !sound.muted ? 'true' : 'false', onclick: () => { sound.mute(!sound.muted); drawBar(); corner.querySelector('button')?.focus({ preventScroll: true }); } }, sound.muted ? 'Sound off' : 'Sound on'));
  };

  // ── the shelf: a second after a change, and at once when the page is put away ──
  let due = 0, bundle: Bundle | null = null, full = false;
  const write = async (): Promise<void> => {
    clearTimeout(due); due = 0;
    bundle ??= plv.export(plv.cards().filter((c) => !c.sealed).map((c) => c.u));
    // A run that will not go on paper costs only itself.
    const s = walk?.session, run = ((): Shelf['run'] => { try { return s?.changed ? record(s.sim, s.u, s.heads) : undefined; } catch (e) { note(e); return undefined; } })();
    const shelf: Shelf = {
      plv: 1, bundle, shared: plv.shared(), lens: plv.lens, bar: [...bar], last: { u: state.u, place: state.place, at: Date.now() }, ...(told ? { told: true as const } : {}),
      ...(run ? { run } : {}),
    };
    try { await host.shelf.write(JSON.stringify(shelf)); full = false; } catch (e) { if (!full) ui.wrong(e); full = true; }
  };
  const save = (): void => { if (!due) due = window.setTimeout(() => { void write().catch(ui.wrong); }, 1000); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) void write().catch(note); else for (const c of company) c.peer.hello(); });
  window.addEventListener('pagehide', () => { void write().catch(note); });

  // ── the key ──
  const aboutKey = (): void => { if (told) return; told = true;
    // It can wait: whatever the news offers to do just now, such as to undo, is not talked over.
    const say = (): void => { if (document.querySelector('#news.on button')) setTimeout(say, 1500); else ui.tell(`This world answers to a key on this device. ${SAVED}`, { act: { label: 'Save the key', run: openKey } }); }; setTimeout(say, 7000);
  };
  function openKey(): void {
    const mine = plv.cards().filter((c) => c.mine).length, text = writeKeys({ ...me, name: plv.who(me.pub).name });
    const says = host.key ? (mine > 0 ? `${mine === 1 ? 'One universe here answers' : `${mine} universes here answer`} to a key on this device. ${SAVED}` : 'Whatever you begin or change here will answer to a key on this device. It has not left it.') : `This browser keeps nothing for this page, so your key goes when the page closes. ${SAVED}`;
    ui.sheet('Your key', [
      ui.h('p', { class: 'says' }, says),
      ui.h('p', { class: 'meta' }, 'You sign as ', plv.who(me.pub).name, ' ', ui.h('span', { class: 'id' }, plv.who(me.pub).mark)),
      ui.h('div', { class: 'acts' },
        ui.button('Save the key', async () => {
          if (await host.save('pluriverse-key.txt', text)) { ui.tell('Saved as pluriverse-key.txt. Whoever holds that file can add to your worlds as you.', { tone: 'good' }); return; }
          ui.sheet('Your key, in words', [ui.h('p', { class: 'note' }, 'This page could not save a file here. Copy this and keep it somewhere private. Whoever holds it can add to your worlds as you.'), ui.h('textarea', { class: 'raw', readonly: true, rows: '6', 'aria-label': 'Your key', value: text })],
            { foot: [ui.button('Copy the key', async () => { ui.tell(await host.copy(text) ? 'Copied.' : 'It would not copy. Select the text and copy it by hand.'); }, { kind: 'main' })] });
        }, { kind: 'main' }),
        ui.button('Use a key I saved', async () => {
          const got = await ui.ask('Use a key I saved', [{ id: 'key', label: 'The whole text of the file', long: true, need: true }], 'Use this key', mine > 0 ? 'Save the key that is here first: what it keeps stays in the history, but this page could no longer add to it.' : 'The page loads again and signs as that key from then on.');
          if (!got) return; const next = readKeys(got['key'] ?? '');
          if (!host.key) throw new Refusal('no-shelf', 'This browser keeps nothing for this page, so it cannot remember a key.', 'Open the page in a browser window of its own and use the key there.');
          leave(); await write(); await host.key.write(writeKeys(next)); location.reload();
        }),
        ui.button('Change what you are called', async () => { const got = await ui.ask('What you are called', [{ id: 'name', label: 'Name', value: plv.who(me.pub).name, need: true, hint: 'Others see it beside the first and last letters of your key, from the next thing you say.' }], 'Call me that'); if (!got) return; plv.rename(got['name']!); await host.key?.write(writeKeys({ ...me, name: got['name']! })); openKey(); }, { kind: 'quiet' })),
    ]);
  }

  // ── the panes ──
  const panes: Partial<Record<Surface, Pane>> = {};
  /** A pane that cannot be made costs only itself. */
  const pane = <T extends Pane>(s: Surface, make: (a: App) => T): T | null => {
    try { const p = make(app); p.el.hidden = true; document.getElementById('panes')!.append(p.el); panes[s] = p; return p; } catch (e) { if (e !== blind) note(e); return null; }
  };
  // What can only be drawn is not offered where nothing can be drawn.
  if (!blind) { walk = pane<WalkPane>('walk', makeWalk); pane('loom', makeLoom); }
  const book = pane<CodexPane>('codex', makeCodex); pane('council', makeCouncil);
  probe.step = (n) => onFoot().step(n); probe.hash = () => onFoot().hash();
  probe.info = () => ({ u: state.u, place: state.place, surface: state.surface, quality: ladder.quality, scale: ladder.scale, ms: ladder.ms, bar: [...bar], shelf: host.shelf.where, universes: plv.cards().length, panes: Object.keys(panes), ...(walk?.info() ?? {}) });

  let turning = 0;
  plv.onChange(() => {
    bundle = null; save(); for (const [s] of SURFACES) stale.add(s);
    // However many things change at once, what is on the screen is told once.
    if (!turning) turning = requestAnimationFrame(() => { turning = 0; if (stale.delete(state.surface)) try { panes[state.surface]?.refresh(); } catch (e) { ui.wrong(e); } });
  });
  walk?.onEvents(() => { if (walk.session?.changed) save(); });
  for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => sound.wake(), { capture: true, passive: true });
  drawBar();

  let last = 0, faults = 0;
  const loop = (now: number): void => {
    requestAnimationFrame(loop); const dt = now - last; last = now;
    if (document.hidden || frozen) return;
    try { panes[state.surface]?.frame?.(now); faults = 0; } catch (e) { note(e); if (++faults > 2) { frozen = true; ui.wrong(e instanceof Refusal ? e : new Refusal('stopped', 'The picture has stopped.', 'What you kept is safe. Load the page again.')); } }
    ladder.frame(dt);
  };
  requestAnimationFrame(loop);

  // ── the first piece ──
  const run = kept?.run, last0 = run ?? kept?.last;
  const known = (u: UniverseId): boolean => { try { return plv.card(u).missing === 0; } catch { return false; } };
  const rest = PACKS.slice(1), more = async (): Promise<void> => { const p = rest.shift(); if (!p) return; const l = plv.load(await p.load()); opens.set(l.open.u, l.open.place); };
  while (last0 && !known(last0.u) && rest.length > 0) await more();
  if (last0 && known(last0.u)) { state.u = last0.u; state.place = last0.place; }
  /** With no ground to stand on there is still a world to read. */
  const read = (): void => { for (const [s] of SURFACES) if (panes[s]) bar.add(s); ui.premise('', null); drawBar(); if (panes.codex) app.go('codex'); else if (panes.council) app.go('council'); };
  if (walk) try {
    walk.el.hidden = false; walk.show();
    try { await arrive(run ? { run } : { ...(state.u === first.open.u && first.open.as !== null ? { as: first.open.as } : {}) }); } catch (e) {
      if (state.u === first.open.u && !run) throw e;
      // Where they last stood cannot be stood in now. The opening always can.
      note(e); state.u = first.open.u; state.place = first.open.place; await arrive({});
      ui.tell('The place you were last in could not be opened, so this is where the world begins. Nothing you kept is gone: it is in the Loom.', { tone: 'refused' });
    }
    const c = plv.card(state.u); if (state.u === first.open.u) speak(pack.title, pack.inversion); else speak(c.name, c.why);
  } catch (e) { fault(e); read(); } else { read(); if (blind) fault(blind); }
  probe.ready = true;

  // ── everything that can wait ──
  /** The place went on without them, by rule and never for longer than a few minutes of its own time. It is only so if they let it be. */
  const away = async (): Promise<void> => {
    const was = kept?.last; if (!was || run || state.u !== was.u || !plv.card(was.u).mine) return;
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
  const meet = (): void => { for (const c of host.channels) if (!company.some((x) => x.channel === c.channel)) try { app.join(c.name, c.channel); } catch (e) { note(e); } };
  host.onChange(() => { meet(); for (const [s] of SURFACES) stale.add(s); if (state.surface !== 'walk' && stale.delete(state.surface)) panes[state.surface]?.refresh(); });
  setInterval(() => { if (!document.hidden) for (const c of company) c.peer.hello(); }, 4000);
  while (rest.length > 0) { await idle(); try { await more(); } catch (e) { fault(e); } }
  meet(); save();
  await away().catch(note);
}
boot().catch((e: unknown) => { fault(e); ui.premise('The world did not open', e instanceof Refusal ? `${e.message} ${e.next}` : 'Load the page again. What you kept is safe.'); });
