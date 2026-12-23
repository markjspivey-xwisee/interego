/** Council: agents that propose, and the person who decides. */
import { Refusal } from '../src/bytes.js';
import type { Landed } from '../src/engine.js';
import type { Opening, Proposal, Role, Trial, UniverseId } from '../src/types.js';
import { TICKS } from '../src/vocab.js';
import type { App, Pane } from './app.js';
import { landed, setType } from './codexpane.js';
import { tellApart } from './rules.js';

/** Who answered: a rule, a model this page asked, or an agent whose answer was pasted here. */
type From = 'rule' | 'model' | 'agent';
interface Heard { readonly p: Proposal; readonly from: From; /** It has been written in already, as only possible. */ readonly waits?: true; /** Who offered it, where that is nobody of yours. */ readonly by?: string }

const FROM: Readonly<Record<From, string>> = { rule: 'Noticed by rule. No model was asked', model: 'Answered by a model', agent: 'Answered by an agent of yours' };
const cut = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

const LOOK = `.council .quiet{font-size:1.0625rem;line-height:1.5;color:var(--soft)}.council .page .puts{font-size:1.25rem;line-height:1.45;text-indent:0;margin:10px 0 0;hyphens:none}`;

export function makeCouncil(app: App): Pane {
  const { ui, plv, host } = app, { h } = ui;
  const el = h('div', { class: 'pane reads book council', tabindex: '-1' }), page = h('div', { class: 'page' }); el.append(h('style', {}, LOOK), page);

  /** The seat being heard; null: all six. */
  let seat: string | null = null, shown = false, drawn = '';
  /** What each seat has said, for the world as it then was. */
  let heard = new Map<string, readonly Heard[]>(), about = '', waiting: readonly Heard[] = [];
  /** The world all six were last heard in, and what somebody has begun to answer and not said yet. */
  let all6 = ''; const answers = new Map<string, { name: string; words: string }>();
  const left = new Set<string>(), tried = new Map<string, Trial | string>(), chosen = new Map<string, string>();
  const world = (): string => `${app.u} ${plv.view(app.u).hash}`;
  /** What was answered in a universe one is not in now, by a model or an agent. It is there again when one comes back. */
  const elsewhere = new Map<UniverseId, ReadonlyMap<string, readonly Heard[]>>(), answered = (all: ReadonlyMap<string, readonly Heard[]>): Map<string, readonly Heard[]> => new Map([...all].map(([k, v]) => [k, v.filter((x) => x.from !== 'rule')]));
  /** Something said in a world that is not one's own goes on in a branch of it, and what is still to be decided goes with it. */
  const onward = (u: UniverseId, r: Landed): Landed => { if (r.u !== u) { const there = elsewhere.get(r.u); elsewhere.set(r.u, new Map([...answered(heard)].map(([k, v]) => [k, [...v, ...(there?.get(k) ?? []).filter((x) => !v.some((y) => y.p.id === x.p.id))]]))); } return r; };
  const roleOf = (id: string): Role => plv.council(app.u).find((r) => r.id === id)!;

  // ── asking ──
  /** What this seat could be asked: what it would ask itself, then its own chapters, then the rest. */
  const questions = (r: Role): readonly Opening[] => { const q = plv.question(app.u, r.id), all = plv.openings(app.u).filter((o) => o.id !== q?.id), own = all.filter((o) => r.chapters.includes(o.chapter)); return [...(q ? [q] : []), ...own, ...all.filter((o) => !own.includes(o))]; };
  const question = (r: Role): Opening => {
    const all = questions(r), o = all.find((x) => x.id === chosen.get(r.id)) ?? all[0];
    if (!o) throw new Refusal('nothing-open', 'This world asks nothing at the moment.', 'Write something in the Codex first: every name in it asks to be told of.');
    return o;
  };
  const add = (r: Role, more: readonly Heard[]): void => { const had = heard.get(r.id) ?? [], ids = new Set(more.map((x) => x.p.id)); for (const id of ids) left.delete(id); heard.set(r.id, [...more, ...had.filter((x) => !ids.has(x.p.id))]); draw(); };
  /** What every seat has to say by rule. They are asked beforehand and one after another, so that whoever opens this sees who has something, and the page never stands still for it. */
  const hearAll = (): void => {
    const at = world(), u = app.u, seats = plv.council(u); let i = 0;
    const next = (): void => {
      if (at !== world() || !shown) return;
      const r = seats[i++]; if (!r) { all6 = at; draw(); return; }
      void plv.propose(u, r.id).then((ps) => { if (at === world()) heard.set(r.id, [...(heard.get(r.id) ?? []).filter((x) => x.from !== 'rule'), ...ps.map((p): Heard => ({ p, from: 'rule' }))]); setTimeout(next); }).catch(ui.wrong);
    };
    next();
  };
  const byModel = async (r: Role): Promise<void> => {
    const ask = host.ask; if (!ask) throw new Refusal('no-model', 'There is no model here to ask.', 'Give the question to an agent of your own instead.');
    const u = app.u, got = await plv.propose(u, r.id, ask, question(r));
    if (u === app.u) add(r, got.map((p): Heard => ({ p, from: 'model' })));
  };
  const byOwn = (r: Role): void => {
    const u = app.u, o = question(r), prompt = plv.prompt(u, r.id, o), t = h('textarea', { class: 'raw', rows: '6', spellcheck: 'false', id: 'answer' });
    ui.sheet('Give this to your own agent', [
      h('p', { class: 'said' }, setType(o.says)),
      h('p', { class: 'note' }, 'This includes text other people wrote. Give it to an agent that has no tools, or one you will watch. On the command line, cli.ts seat with --run asks yours by itself, seat after seat.'),
      h('textarea', { class: 'raw', readonly: true, rows: '6', 'aria-label': 'What to give it', value: prompt }),
      h('div', { class: 'row' }, ui.button('Copy the question', async () => { ui.tell(await host.copy(prompt) ? `Copied: ${Math.round(prompt.length / 1000)} thousand letters. Paste the answer here when it comes.` : 'It would not copy. Select the text and copy it by hand.'); })),
      h('div', { class: 'field part' }, h('label', { for: 'answer' }, 'What did it answer?'), h('span', { class: 'hint' }, 'All of it, as it came. It is read as something said and never as something to do.'), t),
    ], { foot: [ui.button('Hear the answer', () => {
      if (t.value.trim() === '') throw new Refusal('needs-words', 'There is no answer there yet.', 'Paste what your agent wrote.');
      const p = plv.answer(u, r.id, o, t.value); ui.closeSheet(); if (u === app.u) add(r, [{ p, from: 'agent' }]);
    }, { kind: 'main' })] });
  };

  /** What was written in as only possible, and nobody has taken up or taken out: by the council first, then by others. */
  const listen = (): void => {
    waiting = [...plv.waiting(app.u).map((p): Heard => ({ p, from: p.driver === 'model' ? 'model' : 'rule', waits: true })), ...plv.fromOthers(app.u).map((p): Heard => ({ p, from: 'agent', waits: true, by: plv.offeredBy(p) }))];
  };

  // ── trying ──
  /** One at a time and between frames: each is the place stepped for a minute, twice. */
  let trying = 0;
  const tryNext = (): void => {
    if (trying || !shown) return;
    const u = app.u, at = world(), next = visible().find(({ p }) => p.verdict.ok && !tried.has(`${at} ${p.id}`)); if (!next) return;
    trying = window.setTimeout(() => {
      trying = 0; if (at !== world() || !shown) return;
      let r: Trial | string; try { const here = plv.card(u).places.some((x) => x.id === app.place) ? app.place : undefined; r = plv.trial(u, next.p, here); } catch (e) { if (!(e instanceof Refusal)) throw e; r = `It was not tried. ${e.message} ${e.next}`; }
      tried.set(`${at} ${next.p.id}`, r); const box = page.querySelector(`[data-trial="${next.p.id}"]`); if (box) box.replaceChildren(...trialOf(r, next.p)); tryNext();
    }, 60);
  };
  const seconds = (t: number): string => { const s = t / TICKS; return s === 60 ? 'a minute' : s < 60 ? `${Math.round(s * 10) / 10} seconds` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`; };
  const seen = (p: Proposal): boolean => p.ops.some((o) => o.p === 'form');
  const trialOf = (t: Trial | string | undefined, p: Proposal): HTMLElement[] => {
    if (t === undefined) return [h('p', { class: 'meta' }, 'Trying it, with and without.')];
    if (typeof t === 'string') return [h('p', { class: 'meta' }, t)];
    const w = plv.words(app.u), where = w.name(plv.card(app.u).places.some((x) => x.id === app.place) ? app.place : plv.card(app.u).places[0]?.id ?? ''), known = (id: string): boolean => plv.view(app.u).of(id).length > 0,
      ends = h('details', { class: 'part' }, h('summary', {}, 'How it was tried'), h('p', { class: 'meta' }, `${cap(where)} was run twice for ${seconds(t.ticks)} with nobody but those who live there, once without it and once with it. Each run comes to a figure of its own, the same whoever repeats it: `, h('span', { class: 'id' }, `${t.control.slice(0, 6)}, ${t.tried.slice(0, 6)}`), '.'));
    if (t.partsAt === null) return [h('p', { class: 'text' }, seen(p) ? 'It would be there to be seen. Nothing else that happens here is changed by it.' : 'This changes nothing that happens here.'), ends];
    return [...tellApart(t.differs, { name: (id) => w.name(id), known }, 3).map((x) => h('p', { class: 'text' }, x)), h('p', { class: 'meta' }, t.partsAt < TICKS ? 'With it and without it come apart at once.' : `With it and without it come apart ${seconds(t.partsAt)} in.`), ends];
  };

  // ── deciding ──
  const seeFirst = async (u: UniverseId, p: Proposal): Promise<void> => {
    const { place } = app, { name } = plv.card(u), f = plv.suppose(u, p), back = { label: 'Back to the council', run: (): void => { void (async () => { if (plv.card(u).places.length > 0) await app.enter(u, plv.card(u).places.some((x) => x.id === place) ? place : undefined); else app.read(u); app.go('council'); })().catch(ui.wrong); } };
    if (plv.card(f).places.length > 0) { await app.enter(f, plv.card(f).places.some((x) => x.id === app.place) ? app.place : undefined); ui.tell(`Here it is so, in a branch of its own. Nothing has been taken up in ${name}.`, { stay: true, brief: 'Here it is so.', act: back }); }
    else { app.read(f, p.ops[0]?.s); ui.tell('It is so in a branch of its own, where there is nowhere to stand yet. So here it is to read.', { stay: true, brief: 'Here it is so.', act: back }); }
  };
  const card = ({ p, from, waits, by }: Heard, u: UniverseId, named: boolean): HTMLElement => {
    const fail = p.verdict.reasons.find((r) => !r.ok), t = tried.get(`${world()} ${p.id}`), dismiss = (): void => {
      if (waits) { landed(app, plv.leave(u, p), 'Left. The history keeps that it was offered.'); return; }
      left.add(p.id); draw(); ui.tell('Left. Nothing was said.', { act: { label: 'Look at it again', run: () => { left.delete(p.id); draw(); } } });
    };
    return h('article', { style: 'content-visibility:visible' },
      h('p', { class: 'sc' }, by !== undefined ? `Offered by ${by}` : `${named ? `${roleOf(p.role).name}. ` : ''}${FROM[from]}`), h('h2', {}, setType(cap(p.title))),
      p.why ? h('p', { class: 'text' }, setType(p.why)) : null,
      h('section', { class: 'aside' }, h('h3', { class: 'sc' }, waits ? 'It is written in, as only possible' : 'It would say'), ...plv.asSaid(u, p).map((x) => h('p', { class: 'text' }, setType(x)))),
      p.verdict.reasons.length > 0 && (!waits || fail) ? h('details', { class: 'part', style: 'margin-top:14px', open: !!fail }, h('summary', {}, h('span', { class: fail ? 'no' : 'ok' }, waits ? 'It no longer fits' : fail ? 'Stopped at the gate' : 'Through the gate')),
        h('ul', { class: 'list' }, ...p.verdict.reasons.map((r) => h('li', {}, h('p', { class: 'says' }, h('span', { class: r.ok ? 'ok' : 'no' }, r.ok ? '✓ ' : '✕ '), r.says), r.next ? h('p', { class: 'meta' }, r.next) : null))),
        waits ? null : h('details', {}, h('summary', { class: 'meta' }, 'In figures'), h('p', { class: 'meta' }, `Not said here before: ${Math.round(p.verdict.novelty / 10)}%. Questions it opens: ${p.verdict.opens}. Disputes it heals: ${p.verdict.heals}.`))) : null,
      p.verdict.ok ? h('section', { class: 'part', style: 'margin-top:10px' }, h('h3', { class: 'sc' }, 'Tried'), h('div', { 'data-trial': p.id }, ...trialOf(t, p))) : null,
      h('div', { class: 'row', style: 'margin-top:14px' }, p.verdict.ok ? ui.button('Take it up', () => { const had = new Set(plv.store.commits.keys()), r = plv.adopt(u, p); heard.set(p.role, (heard.get(p.role) ?? []).filter((x) => x.p.id !== p.id)); landed(app, onward(u, r), 'Taken up: it is so now, under your name and because of theirs.', [...plv.store.commits.values()].filter((c) => !had.has(c.id) && c.ops.length > 0)); }, { kind: 'main' }) : null, p.verdict.ok ? ui.button('See it first', () => seeFirst(u, p)) : null, ui.button('Leave it', dismiss, { kind: 'quiet' })));
  };

  // ── the page ──
  const visible = (): readonly Heard[] => (seat === null ? waiting : [...waiting.filter((x) => x.p.role === seat), ...(heard.get(seat) ?? [])]).filter((x) => !left.has(x.p.id));
  const sit = (id: string | null): void => { seat = id; draw(); el.scrollTop = 0; el.focus({ preventScroll: true }); };
  /** A seat with something that could be seen comes first, then one with something, then the others. */
  const first = (has: readonly Heard[]): number => (has.some((x) => seen(x.p)) ? 2 : has.length > 0 ? 1 : 0);
  const table = (): HTMLElement[] => {
    const u = app.u, more = plv.offersOfOthers(u) - plv.fromOthers(u).length;
    return [h('p', { class: 'sc' }, plv.card(u).name), h('h1', {}, 'Council'), h('p', { class: 'lede' }, 'Six ways of paying attention. They may propose. Nothing they say is so until you take it up.'),
      ...(waiting.some((x) => !left.has(x.p.id)) ? [h('h2', { class: 'sc' }, 'Waiting for your word'), ...visible().map((x) => card(x, u, true)), ...(more > 0 ? [h('p', { class: 'meta' }, `Others have offered ${more} more. They come here as these are taken up or left.`)] : []), h('h2', { class: 'sc' }, 'The seats')] : []),
      ...(all6 !== world() ? [h('p', { class: 'text' }, 'All six are looking at the world as it stands.')] : [...plv.council(u)].map((r) => ({ r, has: (heard.get(r.id) ?? []).filter((x) => !left.has(x.p.id)) })).sort((a, b) => first(b.has) - first(a.has)).map(({ r, has }) => {
        const n = has.length, q = n > 0 ? undefined : questions(r)[0];
        return h('article', {}, h('header', {}, h('h2', {}, h('button', { type: 'button', onclick: () => sit(r.id) }, r.name)), h('span', { class: 'meta' }, n > 0 ? `${n} proposal${n === 1 ? '' : 's'}` : q ? 'A question for you' : 'Nothing to say')),
          h('p', { class: 'text quiet' }, setType(r.charge)),
          ...(n > 0 ? has.map((x) => cap(x.p.title)) : q ? [q.says] : []).map((x) => h('p', { class: 'text puts' }, setType(x))),
          n > 0 || q ? h('div', { class: 'row', style: 'margin-top:8px' }, ui.button(n > 1 ? `Hear the ${n} proposals` : n === 1 ? 'Hear the proposal' : 'Answer it', () => sit(r.id))) : null);
      }))];
  };
  /** One question, and whoever is to answer it: you, in a few words; a model; or an agent of yours. */
  const asks = (r: Role, had: boolean): HTMLElement => {
    const u = app.u, qs = questions(r), o = qs.find((x) => x.id === chosen.get(r.id)) ?? qs[0], begins = o?.asks !== undefined && 'kind' in o.asks;
    if (!o) return h('section', { class: 'aside' }, h('p', { class: 'text' }, 'This world leaves nothing open that could be asked about.'));
    const kept = answers.get(o.id) ?? { name: '', words: '' }, keep = (): void => { answers.set(o.id, { name: name.value, words: words.value }); },
      name = h('input', { type: 'text', id: 'called', value: kept.name, oninput: () => { keep(); } }), words = h('textarea', { rows: '3', id: 'own-words', value: kept.words, oninput: () => { keep(); } }),
      pick = h('select', { id: 'about', onchange: () => { chosen.set(r.id, pick.value); draw(); } }, ...qs.map((x) => h('option', { value: x.id, selected: x.id === o.id }, cut(x.says, 90))));
    return h('section', { class: 'aside' }, h('h3', { class: 'sc' }, o.id === qs[0]?.id ? `${had ? 'It would also ask' : 'It would ask'}` : 'You ask it'), h('p', { class: 'text puts' }, setType(o.says)),
      ...(o.asks ? [
        begins ? h('div', { class: 'field', style: 'margin-top:14px' }, h('label', { for: 'called' }, 'What is it called?'), name) : null,
        h('div', { class: 'field', style: 'margin-top:14px' }, h('label', { for: 'own-words' }, begins ? 'And what is there to say of it?' : 'What do you say?'), words),
        h('div', { class: 'row', style: 'margin-top:12px' }, ui.button('Say so', () => { const r1 = plv.reply(u, o, words.value, begins ? name.value : undefined); answers.delete(o.id); landed(app, onward(u, r1), 'It is so now, under your name.'); }, { kind: 'main' }))]
        : [h('p', { class: 'meta' }, 'A few words do not settle that one.'), h('div', { class: 'row', style: 'margin-top:12px' }, ui.button(plv.view(u).of(o.about).length > 0 ? `Read of ${plv.words(u).name(o.about)}` : 'Open the Codex', () => { app.read(u, plv.view(u).of(o.about).length > 0 ? o.about : undefined); }))]),
      h('div', { class: 'row', style: 'margin-top:16px' }, host.ask ? ui.button('Ask a model', () => byModel(r)) : null, ui.button('Give it to your own agent', () => byOwn(r), { kind: 'quiet' })),
      h('details', { class: 'part' }, h('summary', {}, 'Ask it about something else'), h('div', { class: 'field', style: 'margin-top:8px' }, h('label', { for: 'about' }, 'What should it look at?'), pick)));
  };
  const chair = (r: Role): HTMLElement[] => {
    const u = app.u, all = visible(), had = all6 === world(), put = (heard.get(r.id) ?? []).filter((x) => left.has(x.p.id)).length;
    return [h('button', { type: 'button', class: 'sc', onclick: () => sit(null) }, 'The council'), h('h1', {}, r.name), h('p', { class: 'lede' }, setType(r.charge)),
      ...all.map((x) => card(x, u, false)),
      had && all.length === 0 ? h('p', { class: 'text', style: 'margin-top:26px' }, (heard.get(r.id) ?? []).length > 0 ? `You have left everything the ${r.name.slice(0, 1).toLowerCase()}${r.name.slice(1)} had to say.` : `By rule alone, the ${r.name.slice(0, 1).toLowerCase()}${r.name.slice(1)} sees nothing to say about the world as it stands. That is an answer too.`) : null,
      put > 0 ? h('div', { class: 'row', style: 'margin-top:12px' }, ui.button(put === 1 ? 'Look again at the one you left' : `Look again at the ${put} you left`, () => { for (const x of heard.get(r.id) ?? []) left.delete(x.p.id); draw(); }, { kind: 'quiet' })) : null,
      asks(r, all.length > 0),
      h('nav', { class: 'turn' }, ...(() => { const all1 = plv.council(u), i = all1.findIndex((x) => x.id === r.id), a = all1[i - 1], b = all1[i + 1]; return [a ? h('button', { type: 'button', onclick: () => sit(a.id) }, a.name) : h('span'), b ? h('button', { type: 'button', onclick: () => sit(b.id) }, b.name) : null]; })()),
    ].filter((x): x is HTMLElement => x !== null);
  };
  const draw = (): void => {
    const at = world();
    // Another world, or this one changed: what was noticed by rule may not hold any more. What somebody else took the trouble to answer is kept, and judged again when it is taken up.
    if (about !== at) { const was = about.split(' ')[0]!; if (was) elsewhere.set(was, answered(heard)); about = at; waiting = []; heard = new Map(elsewhere.get(app.u)); listen(); if (shown) hearAll(); }
    const y = el.scrollTop; page.replaceChildren(...(seat === null ? table() : chair(roleOf(seat)))); el.scrollTop = y; drawn = at + String(host.ask !== null); tryNext();
  };
  host.onChange(() => { if (shown) draw(); });
  return { el, show() { shown = true; if (drawn !== world() + String(host.ask !== null)) draw(); else if (all6 !== world()) hearAll(); else tryNext(); }, hide() { shown = false; }, refresh() { if (drawn !== world() + String(host.ask !== null)) draw(); } };
}
