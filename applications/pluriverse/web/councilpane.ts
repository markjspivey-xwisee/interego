/** Council: agents that propose, and the person who decides. */
import { Refusal } from '../src/bytes.js';
import type { Commit, Offered, Op, Opening, Proposal, Role, Say, Trial, UniverseId } from '../src/types.js';
import { inside } from '../src/view.js';
import { TICKS } from '../src/vocab.js';
import type { App, Pane } from './app.js';
import { bareText, landed, setType } from './codexpane.js';
import { tellApart } from './rules.js';

/** Who answered: a rule, a model this page asked, or an agent whose answer was pasted here. */
type From = 'rule' | 'model' | 'agent';
interface Heard { readonly p: Proposal; readonly from: From; /** It has been written in already, as only possible. */ readonly waits?: Commit }

const FROM: Readonly<Record<From, string>> = { rule: 'Noticed by rule. No model was asked', model: 'Answered by a model', agent: 'Answered by an agent of yours' };
const cut = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

export function makeCouncil(app: App): Pane {
  const { ui, plv, host } = app, { h } = ui;
  const el = h('div', { class: 'pane reads book', tabindex: '-1' }), page = h('div', { class: 'page' }); el.append(page);

  /** The seat being heard; null: all six. */
  let seat: string | null = null, shown = false, drawn = '', asking = 0;
  /** What each seat has said, for the world as it then was. */
  let heard = new Map<string, readonly Heard[]>(), about = '', waiting: readonly Heard[] = [];
  const left = new Set<string>(), tried = new Map<string, Trial | string>(), chosen = new Map<string, string>();
  const world = (): string => `${app.u} ${plv.view(app.u).hash}`;
  const roleOf = (id: string): Role => plv.council(app.u).find((r) => r.id === id)!;

  // ── asking ──
  /** What this seat could be asked, its own chapters first. */
  const questions = (r: Role): readonly Opening[] => { const all = plv.openings(app.u), own = all.filter((o) => r.chapters.includes(o.chapter)); return [...own, ...all.filter((o) => !own.includes(o))]; };
  const question = (r: Role): Opening => {
    const all = questions(r), o = all.find((x) => x.id === chosen.get(r.id)) ?? all[0];
    if (!o) throw new Refusal('nothing-open', 'This world asks nothing at the moment.', 'Write something in the Codex first: every name in it asks to be told of.');
    return o;
  };
  const add = (r: Role, more: readonly Heard[]): void => { const had = heard.get(r.id) ?? [], ids = new Set(more.map((x) => x.p.id)); for (const id of ids) left.delete(id); heard.set(r.id, [...more, ...had.filter((x) => !ids.has(x.p.id))]); draw(); };
  const byRule = async (r: Role): Promise<void> => { add(r, (await plv.propose(app.u, r.id)).map((p): Heard => ({ p, from: 'rule' }))); };
  const byModel = async (r: Role): Promise<void> => {
    const ask = host.ask; if (!ask) throw new Refusal('no-model', 'There is no model here to ask.', 'Give the question to an agent of your own instead.');
    const u = app.u, got = await plv.propose(u, r.id, ask, question(r));
    if (u === app.u) add(r, got.map((p): Heard => ({ p, from: 'model' })));
  };
  const byOwn = (r: Role): void => {
    const u = app.u, o = question(r), prompt = plv.prompt(u, r.id, o), t = h('textarea', { class: 'raw', rows: '6', spellcheck: 'false', id: 'answer' });
    ui.sheet('Give this to your own agent', [
      h('p', { class: 'said' }, setType(o.says)),
      h('p', { class: 'note' }, 'This includes text other people wrote. Give it to an agent that has no tools, or one you will watch.'),
      h('textarea', { class: 'raw', readonly: true, rows: '6', 'aria-label': 'What to give it', value: prompt }),
      h('div', { class: 'row' }, ui.button('Copy the question', async () => { ui.tell(await host.copy(prompt) ? `Copied: ${Math.round(prompt.length / 1000)} thousand letters. Paste the answer here when it comes.` : 'It would not copy. Select the text and copy it by hand.'); })),
      h('div', { class: 'field part' }, h('label', { for: 'answer' }, 'What did it answer?'), h('span', { class: 'hint' }, 'All of it, as it came. It is read as something said and never as something to do.'), t),
    ], { foot: [ui.button('Hear the answer', () => {
      if (t.value.trim() === '') throw new Refusal('needs-words', 'There is no answer there yet.', 'Paste what your agent wrote.');
      const p = plv.answer(u, r.id, o, t.value); ui.closeSheet(); if (u === app.u) add(r, [{ p, from: 'agent' }]);
    }, { kind: 'main' })] });
  };

  /** What the council wrote in as only possible, and nobody has taken up or taken out. The seats sign with keys of their own, which are known once each has been asked. */
  const listen = async (): Promise<void> => {
    const u = app.u, at = world(), v = inside(plv.view(u)), open = [...plv.store.closure(plv.store.heads(u))].flatMap((id) => plv.store.commits.get(id) ?? []).filter((c) => c.director === plv.me.pub && c.ops.length > 0 && c.ops.every((o) => o.op === 'say' && o.m === 'Hypothetical') && c.ops.some((_, i) => v.stands(`${c.id}/${i}`) === true));
    if (open.length > 0) for (const r of plv.council(u)) await plv.propose(u, r.id);
    if (at !== world()) return;
    waiting = open.flatMap((c): Heard[] => {
      const r = plv.council(u).find((x) => x.name === plv.who(c.author).name), ops = c.ops.filter((o): o is Say => o.op === 'say'), about1 = ops[0]!.s; if (!r) return [];
      return [{ from: c.driver === 'model' ? 'model' : 'rule', waits: c, p: { id: c.id, role: r.id, driver: c.driver ?? 'rule', by: c.author, director: plv.me.pub, title: c.note ?? '', why: '', ops, opening: { id: c.id, kind: 'loose-end', about: about1, chapter: r.chapters[0] ?? '', says: c.note ?? '', worth: 0 }, verdict: { ok: true, novelty: 0, opens: 0, heals: 0, reasons: [] } } }];
    });
    if (waiting.length > 0) draw();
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
      tried.set(`${at} ${next.p.id}`, r); const box = page.querySelector(`[data-trial="${next.p.id}"]`); if (box) box.replaceChildren(...trialOf(r)); tryNext();
    }, 60);
  };
  const seconds = (t: number): string => { const s = t / TICKS; return s === 60 ? 'a minute' : s < 60 ? `${Math.round(s * 10) / 10} seconds` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`; };
  const trialOf = (t: Trial | string | undefined): HTMLElement[] => {
    if (t === undefined) return [h('p', { class: 'meta' }, 'Trying it, with and without.')];
    if (typeof t === 'string') return [h('p', { class: 'meta' }, t)];
    const w = plv.words(app.u), where = w.name(plv.card(app.u).places.some((x) => x.id === app.place) ? app.place : plv.card(app.u).places[0]?.id ?? ''), known = (id: string): boolean => plv.view(app.u).of(id).length > 0,
      ends = h('details', { class: 'part' }, h('summary', {}, 'How it was tried'), h('p', { class: 'meta' }, `${cap(where)} was run twice for ${seconds(t.ticks)} with nobody but those who live there, once without it and once with it.${t.partsAt === null ? '' : ` They part at tick ${t.partsAt}.`} Each run comes to a figure of its own, the same whoever repeats it: `, h('span', { class: 'id' }, `${t.control.slice(0, 6)}, ${t.tried.slice(0, 6)}`), '.'));
    if (t.partsAt === null) return [h('p', { class: 'text' }, 'This changes nothing that happens here.'), ends];
    return [...tellApart(t.differs, { name: (id) => w.name(id), known }, 3).map((x) => h('p', { class: 'text' }, x)), h('p', { class: 'meta' }, t.partsAt < TICKS ? 'It differs from the first moment.' : `It differs from ${seconds(t.partsAt)} on.`), ends];
  };

  // ── deciding ──
  const plain = (o: Offered): Op => { const { m: _, ...rest } = o; return { ...rest, op: 'say' }; };
  const seeFirst = async (u: UniverseId, p: Proposal): Promise<void> => {
    const f = plv.fork(u, { name: cut(`If so: ${p.title}`, 100), why: p.why || p.title, ops: p.ops.map(plain) });
    if (plv.card(f).places.length > 0) await app.enter(f, plv.card(f).places.some((x) => x.id === app.place) ? app.place : undefined);
    else { app.read(f, p.ops[0]?.s); ui.tell('It is so in a branch of its own, where there is nowhere to stand yet. So here it is to read.'); }
  };
  /** The claims in plain words; an entry that begins here goes by the name it is given here. */
  const claims = (p: Proposal): string[] => {
    const w = plv.words(app.u), names = new Map(p.ops.filter((o) => o.p === 'name' && typeof o.o === 'string').map((o) => [o.s, o.o as string])), kinds = new Set(p.ops.filter((o) => o.p === 'kind').map((o) => o.s));
    return p.ops.filter((o) => !(o.p === 'name' && kinds.has(o.s))).map((o) => {
      // An answer in words is given whole: whoever decides has to have read it.
      if (typeof o.o === 'string' && o.o.length > 60) return `${cap(names.get(o.s) ?? w.name(o.s))}, ${w.label(o.p)}: ${bareText(o.o)}`;
      let t = w.claim({ ...o, m: 'Asserted' }); for (const [id, name] of names) t = t.split(cap(w.name(id))).join(cap(name)).split(w.name(id)).join(name); return `${t}${/[.!?]$/.test(t) ? '' : '.'}`; });
  };
  const card = ({ p, from, waits }: Heard, u: UniverseId, named: boolean): HTMLElement => {
    const fail = p.verdict.reasons.find((r) => !r.ok), t = tried.get(`${world()} ${p.id}`), dismiss = (): void => {
      if (waits) { const v = inside(plv.view(u)), over = waits.ops.flatMap((_, i) => (v.stands(`${waits.id}/${i}`) ? [`${waits.id}/${i}`] : [])); landed(app, plv.say(u, [{ op: 'unsay', over }], { note: `Left: ${waits.note ?? 'a proposal'}` }), 'Left. The history keeps that it was offered.'); return; }
      left.add(p.id); draw(); ui.tell('Left. Nothing was said.', { act: { label: 'Look at it again', run: () => { left.delete(p.id); draw(); } } });
    };
    return h('article', { style: 'content-visibility:visible' },
      h('p', { class: 'sc' }, `${named ? `${roleOf(p.role).name}. ` : ''}${FROM[from]}`), h('h2', {}, setType(cap(p.title))),
      p.why ? h('p', { class: 'text' }, setType(p.why)) : null,
      h('section', { class: 'aside' }, h('h3', { class: 'sc' }, waits ? 'It is written in, as only possible' : 'It would say'), h('p', { class: 'text' }, setType(claims(p).join(' ')))),
      p.verdict.reasons.length > 0 ? h('details', { class: 'part', style: 'margin-top:14px', open: !!fail }, h('summary', {}, h('span', { class: fail ? 'no' : 'ok' }, fail ? 'Stopped at the gate' : 'Through the gate')),
        h('ul', { class: 'list' }, ...p.verdict.reasons.map((r) => h('li', {}, h('p', { class: 'says' }, h('span', { class: r.ok ? 'ok' : 'no' }, r.ok ? '✓ ' : '✕ '), r.says), r.next ? h('p', { class: 'meta' }, r.next) : null))),
        h('details', {}, h('summary', { class: 'meta' }, 'In figures'), h('p', { class: 'meta' }, `New, beside what is said already: ${p.verdict.novelty} of 1000. Questions it opens: ${p.verdict.opens}. Disputes it heals: ${p.verdict.heals}.`))) : null,
      p.verdict.ok ? h('section', { class: 'part', style: 'margin-top:10px' }, h('h3', { class: 'sc' }, 'Tried'), h('div', { 'data-trial': p.id }, ...trialOf(t))) : null,
      h('div', { class: 'row', style: 'margin-top:14px' }, p.verdict.ok ? ui.button('Take it up', () => { heard.set(p.role, (heard.get(p.role) ?? []).filter((x) => x.p.id !== p.id)); const had = new Set(plv.store.commits.keys()), r = plv.adopt(u, p); landed(app, r, 'Taken up: it is so now, under your name and because of theirs.', [...plv.store.commits.values()].filter((c) => !had.has(c.id) && c.ops.length > 0)); }, { kind: 'main' }) : null, p.verdict.ok ? ui.button('See it first', () => seeFirst(u, p)) : null, ui.button('Leave it', dismiss, { kind: 'quiet' })));
  };

  // ── the page ──
  const visible = (): readonly Heard[] => (seat === null ? waiting : [...waiting.filter((x) => x.p.role === seat), ...(heard.get(seat) ?? [])]).filter((x) => !left.has(x.p.id));
  const sit = (id: string | null): void => { seat = id; draw(); el.scrollTop = 0; el.focus({ preventScroll: true }); if (id !== null && !heard.has(id)) void byRule(roleOf(id)).catch(ui.wrong); };
  const table = (): HTMLElement[] => {
    const u = app.u;
    return [h('p', { class: 'sc' }, plv.card(u).name), h('h1', {}, 'Council'), h('p', { class: 'lede' }, 'Six ways of paying attention. They may propose. Nothing they say is so until you take it up.'),
      ...(waiting.some((x) => !left.has(x.p.id)) ? [h('h2', { class: 'sc' }, 'Waiting for your word'), ...visible().map((x) => card(x, u, true)), h('h2', { class: 'sc' }, 'The seats')] : []),
      ...plv.council(u).map((r) => { const n = (heard.get(r.id) ?? []).filter((x) => !left.has(x.p.id)).length; return h('article', {}, h('header', {}, h('h2', {}, h('button', { type: 'button', onclick: () => sit(r.id) }, r.name))), h('p', { class: 'text' }, setType(r.charge)), h('div', { class: 'row', style: 'margin-top:6px' }, ui.button(n > 0 ? `Hear ${n === 1 ? 'the proposal' : `the ${n} proposals`} again` : 'Ask for proposals', () => sit(r.id)))); })];
  };
  const chair = (r: Role): HTMLElement[] => {
    const u = app.u, all = visible(), had = heard.has(r.id), qs = questions(r), pick = h('select', { id: 'about', onchange: () => { chosen.set(r.id, pick.value); } }, ...qs.map((o) => h('option', { value: o.id, selected: chosen.get(r.id) === o.id }, cut(o.says, 90))));
    return [h('button', { type: 'button', class: 'sc', onclick: () => sit(null) }, 'The council'), h('h1', {}, r.name), h('p', { class: 'lede' }, setType(r.charge)),
      ...all.map((x) => card(x, u, false)),
      had && all.length === 0 ? h('p', { class: 'text', style: 'margin-top:26px' }, (heard.get(r.id) ?? []).length > 0 ? 'You have left everything this seat had to say.' : 'By rule alone, this seat sees nothing it should say about the world as it stands. That is an answer too.') : null,
      h('section', { class: 'aside' }, h('h3', { class: 'sc' }, 'Put a question to this seat'),
        qs.length > 0 ? h('div', { class: 'field', style: 'margin-top:8px' }, h('label', { for: 'about' }, 'What should it look at?'), pick) : h('p', { class: 'text' }, 'This world leaves nothing open that could be asked about.'),
        qs.length > 0 ? h('div', { class: 'row', style: 'margin-top:12px' }, host.ask ? ui.button('Ask a model', () => byModel(r)) : null, ui.button('Give it to your own agent', () => byOwn(r), { kind: host.ask ? 'quiet' : 'plain' }), had ? ui.button('Ask again by rule', () => byRule(r), { kind: 'quiet' }) : null) : null),
      h('nav', { class: 'turn' }, ...(() => { const all1 = plv.council(u), i = all1.findIndex((x) => x.id === r.id), a = all1[i - 1], b = all1[i + 1]; return [a ? h('button', { type: 'button', onclick: () => sit(a.id) }, a.name) : h('span'), b ? h('button', { type: 'button', onclick: () => sit(b.id) }, b.name) : null]; })()),
    ].filter((x): x is HTMLElement => x !== null);
  };
  const draw = (): void => {
    const at = world();
    // Another world, or this one changed: what was noticed by rule may not hold any more. What somebody else took the trouble to answer is kept, and judged again when it is taken up.
    if (about !== at) { const same = about.startsWith(`${app.u} `); about = at; waiting = []; heard = same ? new Map([...heard].map(([k, v]) => [k, v.filter((x) => x.from !== 'rule')])) : new Map(); if (seat !== null) { const s = seat; heard.delete(s); void byRule(roleOf(s)).catch(ui.wrong); } const mine = ++asking; void listen().catch((e: unknown) => { if (mine === asking) ui.wrong(e); }); }
    const y = el.scrollTop; page.replaceChildren(...(seat === null ? table() : chair(roleOf(seat)))); el.scrollTop = y; drawn = at + String(host.ask !== null); tryNext();
  };
  host.onChange(() => { if (shown) draw(); });
  return { el, show() { shown = true; if (drawn !== world() + String(host.ask !== null)) draw(); else tryNext(); }, hide() { shown = false; }, refresh() { if (drawn !== world() + String(host.ask !== null)) draw(); } };
}
