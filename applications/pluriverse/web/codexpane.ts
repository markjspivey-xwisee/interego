/** Codex: the world to read, question and write. */
import { Refusal, uniq } from '../src/bytes.js';
import { rooms, sentence } from '../src/codex.js';
import type { CodexChapter, Entry, Sentence } from '../src/codex.js';
import { idOf } from '../src/deeds.js';
import type { Landed } from '../src/engine.js';
import { placeOf, threads } from '../src/quests.js';
import type { Act, Commit, Fact, Id, Modal, Op, Opening, Place, Pubkey, Span, UniverseId, Val, View } from '../src/types.js';
import { sameVal } from '../src/view.js';
import { BODY_KINDS, CHAPTERS, CHAPTER_OF_KIND, FORMS, LIMITS, PREDICATES, STUFF, WORLD, asOf, filed, isRef } from '../src/vocab.js';
import type { Predicate } from '../src/vocab.js';
import type { App, Pane } from './app.js';
import { PARTS as RULES, beginsWith, deskIs, doneWith, makeDesk } from './rules.js';
import type { Desk, Kind, Rule, Wanted } from './rules.js';
import { clarity, plain, under } from './ui.js';
import type { Child } from './ui.js';

export interface CodexPane extends Pane {
  /** Opens the book at an entry of the universe the page is in, or at its first page. */
  open(id?: Id): void;
  /** Where the book lies open, as text, and that again: it is there when the page is loaded again. */
  readonly leaf: string;
  turnTo(leaf: string): void;
  /** How many leaves one has come through to this one, and the last of them again. */
  readonly behind: number;
  back(): void;
  /** Something lies on the desk of this universe that has not been written into it. */
  readonly half: boolean;
}
/** Where the book lies open. */
type Leaf = { readonly at: 'front' | 'asks' | 'index' | 'desk' } | { readonly at: 'years'; readonly year?: number } | { readonly at: 'chapter' | 'entry'; readonly id: string };

// ── the setting of the type ─────────────────────────────────────────────────────────────

/** What is read at length, here and in the Council: one measure, one leading, and labels in small capitals. */
export const BOOK = `
.book{isolation:isolate;scrollbar-width:thin;font-variant-numeric:oldstyle-nums}.book:focus-visible{outline:none;border-radius:0}
.book .page{max-width:37rem;padding-top:14px;padding-bottom:110px}
.book .sc,.book .page h3.sc{font:400 1.0313rem/1.4 var(--serif);font-variant-caps:all-small-caps;letter-spacing:.075em;color:var(--soft);margin:0}
.book button.sc{min-height:44px}.book button.sc:hover{color:var(--ink)}
.book .page h1{font-size:clamp(2.125rem,1.7rem + 1.9vw,2.875rem);line-height:1.1;margin:.1em 0 .28em}
.book .lede{font-style:italic;font-size:1.25rem;line-height:1.45;color:var(--soft)}
.book .text{font:400 1.1875rem/1.62 var(--serif);text-wrap:pretty;overflow-wrap:break-word;hyphens:auto;hanging-punctuation:first}
.book .text .claim,.book .lede .claim{font:inherit}
/* A song keeps its lines, and its verses the space between them. */
.book .text .claim,.sheet .said,.sheet .says,.sheet .list .claim{white-space:pre-line}
.book .text+.text{margin-top:0;text-indent:1.35em}
.book .drop::first-letter{float:left;font-size:3.5em;line-height:.76;padding:.075em .09em 0 0;margin-left:-.03em}
/* Two accounts of one thing: a hairline in the margin, as an editor would draw it. */
.book .claim.disputed{text-decoration:none}.book .claim.disputed:hover{text-decoration:underline;text-decoration-color:var(--pending)}
.book .claim.denied{text-decoration:none;color:var(--soft)}
.book .text.two{border-left:1px solid var(--pending);margin:.4em 0 .4em -11px;padding-left:10px;text-indent:0}.book .text.two+.text{margin-top:0}
.book .name{text-decoration-color:var(--line)}
/* Whose account it is, small, where a writer signs. */
.book .by{font:400 .8125em/1 var(--serif);font-variant-caps:all-small-caps;letter-spacing:.07em;color:var(--soft);margin-left:.35em;white-space:nowrap}.book .by a{color:inherit;text-decoration:none}.book .by a:hover{text-decoration:underline;text-decoration-color:var(--line)}
.book details.fold{margin-top:22px;border-top:1px solid var(--line);padding-top:2px}.book details.fold+details.fold{margin-top:0}.book details.fold[open]{padding-bottom:16px}.book details.fold+*{margin-top:0}.book details.fold>summary{font:400 1.0625rem/1.3 var(--serif);font-style:italic;color:var(--soft)}
.book details.fold .text{font-size:1.0625rem;line-height:1.55}.book details.fold .text+.text{text-indent:0;margin-top:.35em}.book article details.fold{border-top:0;margin-top:2px}
.book .also{margin-top:34px;border-top:1px solid var(--line);padding-top:12px}
.book .running{position:sticky;top:0;z-index:2;background:var(--ground);border-bottom:1px solid transparent;transition:border-color .2s}
.book .running>div{max-width:37rem;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:env(safe-area-inset-top) var(--r) 0 var(--l)}
.book .running.on{border-bottom-color:var(--line)}
.book .running .here{flex:1;min-width:0;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.book .telling{border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:22px;font:italic 400 1rem/1.45 var(--serif);color:var(--soft)}
.book .telling button{font:inherit;color:var(--ink);text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:.25em;padding:11px 0}
.book .rule{height:auto;border:0;text-align:center;margin:34px 0 26px;color:var(--soft);font:400 1.125rem/1 var(--serif);letter-spacing:.7em;text-indent:.7em}
.book .toc{margin-top:8px}
.book .toc button{display:grid;grid-template-columns:2.6rem auto 1fr auto;align-items:baseline;width:100%;min-height:46px;padding:9px 0;font:400 1.25rem/1.3 var(--serif)}
.book .toc .sc{letter-spacing:.05em}
.book .toc i{border-bottom:1px dotted var(--soft);margin:0 8px;opacity:.55}
.book .toc .n{color:var(--soft);font-size:1.0625rem}
.book .toc .bare{color:var(--soft)}
.book .toc button:hover .t{text-decoration:underline;text-decoration-thickness:1px;text-decoration-color:var(--line);text-underline-offset:.2em}
.book article{margin:34px 0 0 -12px;padding-left:12px;content-visibility:auto;contain-intrinsic-size:auto 260px}
.book article>header{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.book .page article h2{font-size:1.5rem;line-height:1.2;margin:0}
.book article h2 button{font:inherit;min-height:44px;padding:6px 0}
.book article h2 button:hover{text-decoration:underline;text-decoration-thickness:1px;text-decoration-color:var(--line);text-underline-offset:.18em}
.book article>header+.text{margin-top:2px}
.book .page h2.sc{font:400 1.125rem/1.4 var(--serif);text-align:center;margin:52px 0 -8px;font-variant-caps:all-small-caps;letter-spacing:.09em;color:var(--soft)}
.book article>h2+.text{margin-top:6px}
.book .aside{margin-top:30px;border-top:1px solid var(--line);padding-top:12px}
.book .aside .text{font-size:1.0625rem;line-height:1.55}
.book .turn{display:flex;justify-content:space-between;gap:20px;margin-top:44px;border-top:1px solid var(--line);padding-top:6px}
.book .turn button{font:400 1.0625rem/1.3 var(--serif);min-height:48px;max-width:48%}.book .turn button:last-child:not(:first-child){text-align:right}
.book .turn small{display:block}
.book .fig{display:block;width:100%;height:auto;margin:20px 0 22px;overflow:visible}
.book .fig text{font:400 15.5px var(--serif);fill:var(--ink)}.book .fig .s,.book .fig text.s{font-size:13px;fill:var(--soft)}.book .fig .i{font-style:italic}.book .fig .me{font-weight:600}
.book .fig .r{font-size:14px;letter-spacing:.16em;fill:var(--soft);font-style:italic}
.book .fig .h{stroke:var(--soft);stroke-width:.8;fill:none}.book .fig .f{stroke:var(--line);stroke-width:.8;fill:none}.book .fig .k{stroke:var(--ink);stroke-width:1.1;fill:none}.book .fig .halo{stroke:var(--ground);stroke-width:4px;stroke-linejoin:round;paint-order:stroke}
.book .fig .tap{cursor:pointer}.book .fig .tap:hover text{text-decoration:underline;text-decoration-thickness:1px}
.book figcaption{font:italic 400 .9688rem/1.45 var(--serif);color:var(--soft);margin:-10px 0 18px;text-wrap:pretty}
.book .dial{position:sticky;top:44px;z-index:1;background:var(--ground);padding:14px 0 6px;border-bottom:1px solid var(--line);margin-bottom:12px}
.book .dial .big-year{font:400 3.25rem/1 var(--serif);display:flex;align-items:baseline;justify-content:space-between;gap:16px}
.book .dial .big-year .text{min-height:4.2em;display:flex;align-items:flex-end;justify-content:flex-end;font-size:1rem;line-height:1.4;text-align:right;color:var(--soft);hyphens:none}
.book .dial .fig{margin:6px 0 -16px}
.book .years>li:first-child{border-top:0}.book .years>li{display:grid;grid-template-columns:3.6rem 1fr;gap:0 12px;padding:7px 0;scroll-margin-top:230px}
.book .years .text{margin:0;font-size:1.125rem;line-height:1.5}
.book .years .y{font:400 1.125rem/1.5 var(--serif);color:var(--soft)}
.book .years .now .y{color:var(--ink)}
.book .asks>li{padding-block:16px}.book .asks>li:first-child{border-top:0}.book .asks .text{margin:2px 0 4px}
.book .chapters .sc{text-align:left}
.sheet textarea:not(.raw):focus-visible{outline-offset:2px}
.sheet .slots{display:grid;grid-template-columns:1fr 1fr;gap:14px 20px}.sheet .slots .wide{grid-column:1/-1}
.sheet .slots .field>label,.sheet .slots .field>legend{font-weight:400;font-size:.9063rem;color:var(--soft)}
.sheet .sure{display:flex;gap:0 20px;flex-wrap:wrap}.sheet .sure label{display:flex;align-items:center;gap:9px;min-height:44px;cursor:pointer}
:is(.sheet,.book) .names{display:grid;justify-items:start}:is(.sheet,.book) .names button{min-height:44px;text-align:left;font:400 1.0625rem/1.3 var(--serif);width:100%;border-bottom:1px solid var(--line)}
:is(.sheet,.book) .names small{color:var(--soft);font:400 .875rem/1.3 var(--sans);margin-left:8px}
:is(.sheet,.book) .names .new{font-style:italic}
.sheet .said{font:400 1.25rem/1.45 var(--serif);text-wrap:pretty}
.sheet .question{display:block;width:100%;min-height:48px;padding:9px 0;font:400 1.0938rem/1.35 var(--serif);border-bottom:1px solid var(--line);text-wrap:pretty}
.sheet .question:hover,:is(.sheet,.book) .names button:hover{text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:.2em}
.sheet .question small{display:block;font:400 .875rem/1.35 var(--sans);color:var(--soft)}
/* News over a page is lifted off it: by night the strip would otherwise be the colour of the paper. */
#frame:is([data-surface=codex],[data-surface=council]) .note-line::before{background:#25313c}
@media (min-width:1080px){
  .book .page.with-chapters{max-width:62rem}.book .page.with-chapters>.leaf{max-width:37rem}
  .book .running>div{max-width:62rem}
  .book .page .chapters{top:60px}.book .chapters button{display:block;width:100%;font:400 1.0313rem/1.3 var(--serif);min-height:34px}
  .book .chapters button[aria-current]{font-style:italic}
}
@media (max-width:1079px){.book .chapters{display:none}}`;

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI'];
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const many = (n: number, one: string, more = `${one}s`): string => `${COUNT[n] ?? String(n)} ${n === 1 ? one : more}`;
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const an = (s: string): string => (/^[aeiou]/.test(s) ? `an ${s}` : `a ${s}`);
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);
const cut = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);
/** What is written with names pointed out in it, as it is read. */
export const bareText = (s: string): string => s.replace(/\[\[([^\][|]+)(?:\|([^\][]*))?\]\]/g, (_, id: string, as: string | undefined) => as ?? id);
/** Quotation marks as a printer sets them. Never longer or shorter, so that what is pointed at in a sentence stays where it was. */
export const setType = (s: string): string => s.replace(/(^|[\s([{\u2014\u2018])"/g, '$1\u201c').replace(/"/g, '\u201d').replace(/(^|[\s([{\u2014\u201c])'(?!\d0s|tis\b|twas\b|em\b)/g, '$1\u2018').replace(/'/g, '\u2019');
const bare = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^(?:the|an?) /, '');
const slug = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const round = (n: number): number => Math.round(n * 10) / 10;

// ── what both panes do with an act ──────────────────────────────────────────────────────

/** How many keys this history is written in. One voice is not doubt, so then nothing is said about focus. */
export const voicesIn = (view: View): number => new Set(view.facts.flatMap((f) => f.who)).size;

/** Says the opposite of these commits, and tells of it: see the engine's own undo. */
export function undo(app: App, u: UniverseId, commits: readonly Commit[]): void {
  if (commits.length === 0) return;
  const r = app.plv.undo(u, commits); if (r.commit) app.land(r);
  app.ui.tell(r.commit ? 'Undone. The history keeps both.' : 'There is nothing left of that to undo.');
}
let nameless = true;
/** Whoever makes something that carries a name is asked for theirs, once: they may leave it, and go on. */
export async function signed(app: App): Promise<void> { if (!nameless) return; nameless = false; /* What they were about to make is not lost for that. */ await app.callMe().catch(app.ui.wrong); }
/** Begins a world of one's own, and stands in it. */
export async function beginWorld(app: App): Promise<void> {
  const { ui, plv } = app, got = await ui.ask('Begin a world', [
    { id: 'name', label: 'What is it called?', need: true }, { id: 'inversion', label: 'What one thing is otherwise there, and never turned back?', long: true, need: true, hint: 'One sentence. Everything else follows from it.' },
    { id: 'question', label: 'What does this world keep asking?', hint: 'You may leave this until you know.' },
    { id: 'place', label: 'Where would you stand first?', hint: 'The name of a place. It is bare ground until you put something there.' },
  ], 'Begin it', app.host.shelf.keeps ? `It is yours from the first word. It is kept ${app.host.shelf.where}, and goes to nobody else until you hand it on.` : 'It is yours from the first word. This page can keep nothing here, so save it to a file before you close it.');
  if (!got) return;
  await signed(app);
  const u = plv.begin({ name: got['name'] ?? '', inversion: got['inversion'] ?? '', ...(got['question'] ? { question: got['question'] } : {}), place: got['place'] || 'The first place' }); if (app.named) plv.signed(u);
  app.reveal('loom'); if (drawable(app)) await app.enter(u); else app.read(u);
  ui.tell(`${plv.card(u).name} is begun, and this is the first of it.`, { tone: 'good' });
}
/** Why nothing can be walked in on this device, or null where it can. What does not work here is not drawn. */
const unseen = (app: App): string | null => { try { void app.renderer; return null; } catch (e) { return e instanceof Refusal ? `${e.message} ${e.next}` : 'The place could not be opened on this device. Everything here can be read and written all the same.'; } };
const drawable = (app: App): boolean => unseen(app) === null;
/** Moves the page to where something landed, and says so with Undo beside it. */
export function landed(app: App, r: Landed, said: string, commits: readonly Commit[] = r.commit ? [r.commit] : []): void {
  // Where it landed is told by the page itself, when that is somewhere new.
  app.land(r);
  if (commits.length === 0) { app.ui.tell('That is how it stands already.'); return; }
  app.ui.tell(said, { tone: 'good', act: { label: 'Undo', run: () => { try { undo(app, r.u, commits); } catch (e) { app.ui.wrong(e); } } } });
}
/** Does an act by the page's one road, and offers to undo it where that can be done by saying the opposite. */
export async function carryOut(app: App, a: Act): Promise<void> {
  const { store } = app.plv, had = new Set(store.commits.keys());
  // What comes of it is told once, with the way to undo it where there is one. So the page itself is not to tell it.
  await app.act({ ...a, means: a.expects.length > 0 ? a.means : '' });
  if (had.size < store.commits.size) app.ui.closeSheet();
  const c = store.heads(app.u).map((id) => store.commits.get(id)).find((x) => x && !had.has(x.id));
  if (c && a.act !== 'fork' && a.act !== 'carry' && a.act !== 'converge' && c.ops.length > 0 && c.ops.every((o) => o.op === 'say' || o.op === 'unsay')) app.ui.tell(a.expects.length > 0 ? 'What you said there stands now.' : a.means, { tone: 'good', act: { label: 'Undo', run: () => { try { undo(app, app.u, [c]); } catch (e) { app.ui.wrong(e); } } } });
  else if (a.expects.length === 0 && a.act !== 'walk' && had.size < store.commits.size) app.ui.tell(a.means, { tone: 'good' });
}
/** An act as a button with what will be so; one that is not ready says why, and is no button. */
export function actLine(app: App, a: Act): HTMLElement {
  const { ui } = app;
  return ui.h('li', {}, a.ready ? ui.button(a.label, () => carryOut(app, a), { kind: 'quiet' }) : ui.h('p', { class: 'says slate' }, a.label), ui.h('p', { class: 'meta' }, a.ready ? a.means : a.need ?? ''));
}

export function makeCodex(app: App): CodexPane {
  const { ui, plv } = app, { h, svg } = ui;
  const el = h('div', { class: 'pane reads book', tabindex: '-1' }), head = h('div', { class: 'running' }), page = h('div', { class: 'page' });
  el.append(h('style', {}, BOOK), head, page);

  let leaf: Leaf = { at: 'front' }, telling: Id | undefined, drawn = '', shown = false, wide = 0, explained = false;
  const blind = unseen(app);
  const past: { readonly leaf: Leaf; readonly y: number }[] = [];

  // ── what is being read ──
  const book = (): readonly CodexChapter[] => plv.codex(app.u, telling);
  const words = (): ReturnType<typeof plv.words> => plv.words(app.u);
  interface Named { readonly id: Id; readonly name: string; readonly kind: string }
  let index: { readonly view: View; readonly all: readonly Named[]; readonly by: ReadonlyMap<string, readonly Id[]> } | null = null;
  /** Every entry by name, as the index at the back has them. */
  const named = (): NonNullable<typeof index> => {
    const view = plv.view(app.u); if (index?.view === view) return index;
    const by = new Map<string, Id[]>(), all = new Map<Id, Named>();
    const add = (name: string, id: Id): void => { const k = bare(name), l = by.get(k); if (!l) by.set(k, [id]); else if (!l.includes(id)) l.push(id); };
    for (const c of plv.codex(app.u)) for (const e of c.entries) if (e.id !== WORLD && !all.has(e.id)) { all.set(e.id, { id: e.id, name: cap(e.name), kind: e.kind }); add(e.name, e.id); }
    for (const f of view.facts) if ((f.p === 'called' || f.p === 'name') && typeof f.o === 'string' && f.m === 'Asserted' && all.has(f.s)) add(f.o, f.s);
    return index = { view, by, all: [...all.values()].sort((a, b) => (bare(a.name) < bare(b.name) ? -1 : bare(a.name) > bare(b.name) ? 1 : a.id < b.id ? -1 : 1)) };
  };
  const meant = (name: string): Id | undefined => { const l = named().by.get(bare(name)); return l?.length === 1 ? l[0] : undefined; };
  const like = (text: string, first: readonly string[] = [], most = 6): readonly Named[] => {
    const t = bare(text), at = (n: Named): number => { const s = bare(n.name), i = s.indexOf(t); return i < 0 ? -1 : (first.length > 0 && !first.includes(n.kind) ? 10 : 0) + (i === 0 ? 0 : s[i - 1] === ' ' ? 1 : 2); };
    return named().all.map((n) => ({ n, w: at(n) })).filter((x) => x.w >= 0 && (first.length === 0 || t !== '' || x.w < 10)).sort((a, b) => a.w - b.w).slice(0, most).map((x) => x.n);
  };

  // ── turning pages ──
  const top = (): void => { el.scrollTop = 0; };
  const go = (to: Leaf): void => { past.push({ leaf, y: el.scrollTop }); if (past.length > 60) past.shift(); leaf = to; ui.closeSheet(); draw(); top(); el.focus({ preventScroll: true }); };
  const back = (): void => { const p = past.pop(); if (!p) { go({ at: 'front' }); past.pop(); return; } leaf = p.leaf; draw(); el.scrollTop = p.y; };
  const entryAt = (id: Id): void => { if (id === WORLD) go({ at: 'front' }); else go({ at: 'entry', id }); };
  const link = (id: Id, text: string): HTMLElement => h('a', { class: 'name', href: '#', onclick: (e: Event) => { e.preventDefault(); entryAt(id); } }, setType(text));
  const leaflink = (label: Child, to: Leaf, cls = 'sc'): HTMLButtonElement => h('button', { type: 'button', class: cls, onclick: () => go(to) }, label);

  // ── a sentence ──
  const line = (s: Sentence, self?: Id): HTMLElement => {
    const bits: Child[] = [], text = setType(s.text); let at = 0;
    for (const l of s.links) if (l.from >= at) { bits.push(text.slice(at, l.from), l.id === self || l.id === WORLD ? text.slice(l.from, l.to) : link(l.id, text.slice(l.from, l.to))); at = l.to; }
    bits.push(text.slice(at));
    if (s.facts.length === 0) return h('span', {}, ...bits);
    return ui.claim(bits, () => why(s, self), s.disputed ? 'disputed' : s.m === 'Hypothetical' ? 'perhaps' : s.m === 'Counterfactual' ? 'denied' : undefined);
  };
  /** What a sentence is about, so that a page turns to a new line where it turns to something else: how somebody is met, what is known of them, what they are after, and whom they know. */
  const SORTS: readonly ReadonlySet<string>[] = [['wears', 'form', 'tells', 'says'], ['wants', 'burden', 'fears', 'believes', 'aim'], ['knows', 'owes', 'rival', 'who'], ['step']].map((l) => new Set(l));
  const sortOf = (s: Sentence): number => { const v = plv.view(app.u); for (const k of s.facts) { const p = v.fact(k)?.p; if (p !== undefined && p !== 'name' && p !== 'kind') return s.step ?? 10 + SORTS.findIndex((x) => x.has(p)); } return -1; };
  /** Sentences run on as prose. What is disputed stands in a paragraph of its own, with a line beside it. */
  const prose = (ss: readonly Sentence[], self?: Id, cls = ''): HTMLElement[] => {
    const out: HTMLElement[] = []; let two: boolean | null = null, sort = -1, long = 0;
    for (const s of ss) {
      const now = sortOf(s), turned = now !== sort && long > 160; sort = now; long = turned ? s.text.length : long + s.text.length;
      if (s.disputed !== two || turned) { out.push(h('p', { class: `text ${cls} ${s.disputed ? 'two' : ''}`.replace(/\s+/g, ' ').trim() })); two = s.disputed; }
      out[out.length - 1]!.append(...(out[out.length - 1]!.childNodes.length > 0 ? [' '] : []), line(s, self));
    }
    return out;
  };
  /** Whose words an account is in, unless the heading has said so. */
  const speaker = (e: Entry): HTMLElement | null => {
    const called = (ks: readonly Pubkey[]): string[] => uniq(ks.map((k) => plv.who(k).name)).filter((n) => n !== 'someone' && bare(n) !== bare(e.name)), names = called(e.by), first = called(e.first ?? []); if (names.length + first.length === 0 || !e.lead) return null;
    const all = (ns: readonly string[]): Child[] => ns.flatMap((n, i): Child[] => { const id = meant(n); return [i === 0 ? '' : i === ns.length - 1 ? ' and ' : ', ', id === undefined || id === e.id ? n : link(id, n)]; });
    return h('span', { class: 'by' }, ...all(first), first.length > 0 && names.length > 0 ? ', told apart by ' : '', ...all(names));
  };
  const account = (e: Entry, first = false): HTMLElement | null => { if (!e.lead) return null; const p = first ? opening(e.lead, e.id) : prose([e.lead], e.id)[0]!, by = speaker(e); if (by) p.append(' ', by); return p; };
  /** The steps of a story that are behind whoever reads, and the next. What comes after them waits until it is asked for. */
  const reached = (e: Entry): { readonly body: readonly Sentence[]; readonly later: readonly Sentence[] } => {
    const steps = e.later.filter((s) => s.step !== undefined), q = steps.length === 0 || !app.session || app.session.u !== app.u ? undefined : app.session.perceive().quests.find((x) => x.from === 'thread' && x.id === e.id), done = q ? q.steps.filter((x) => x.done).length : 0;
    if (done === 0) return { body: e.body, later: e.later };
    const come = q?.done === true ? e.later : steps.filter((s) => (s.step ?? 0) <= done), at = e.body.findIndex((s) => s.step !== undefined) + 1;
    return { body: [...e.body.slice(0, at), ...come, ...e.body.slice(at)], later: e.later.filter((s) => !come.includes(s)) };
  };
  const theirsOf = (e: Entry): string => (crowd(e) ? theirs(e.id)[1] : 'it');
  const crowd = (e: Entry): boolean => ['person', 'people', 'god', 'faction'].includes(e.kind);
  /** What a reader is not shown unasked: what is still to come of it, and how it is made to work. */
  const folds = (e: Entry, later: readonly Sentence[]): HTMLElement[] => {
    const view = plv.view(app.u), w = words(), kept1 = e.quiet.flatMap((k) => { const f = view.fact(k); return f && f.p !== 'worn' ? [f] : []; }), fold = (title: string, ...kids: Child[]): HTMLElement => h('details', { class: 'part fold' }, h('summary', {}, title), ...kids);
    const told = later.length === 0 ? null : fold(e.kind === 'thread' ? 'How it ends' : crowd(e) ? `What ${theirs(e.id)[0]} may say later` : 'What is only found out later', ...later.map((s) => prose([s], e.id)[0]!));
    const works = e.works.length + (e.denied ? 0 : kept1.length) === 0 ? null : fold('How it works', ...prose(e.works, e.id),
      kept1.length === 0 || e.denied ? null : h('p', { class: 'meta', style: 'margin-top:10px' }, 'Written down as well, for whoever builds here: ', ...uniqInOrder(kept1.map((f) => f.p)).flatMap((p, i) => { const fs = kept1.filter((f) => f.p === p); return [i > 0 ? ', ' : '', ui.claim(w.label(p), () => why({ text: `${cap(w.name(e.id))}: ${w.label(p)}.`, facts: fs.map((f) => f.k) }, e.id))]; }), '.'));
    return [told, works].filter((x): x is HTMLElement => x !== null);
  };
  /** What a world calls somebody: they, unless it says he or she. */
  const theirs = (id: Id): readonly [is: string, them: string] => { const p = plv.world(app.u).text(id, 'pronoun'); return p === 'he' ? ['he', 'him'] : p === 'she' ? ['she', 'her'] : p === 'it' ? ['it', 'it'] : ['they', 'them']; };

  /** The first words of a chapter, with a letter let down into them where there are lines enough to hold it. */
  const opening = (s: Sentence, self?: Id): HTMLElement => { const p = prose([s], self)[0]!; if (s.text.length > 100 && /^[A-Za-z]/.test(s.text) && !s.disputed) p.classList.add('drop'); return p; };

  /** Who says so. The mark of their key tells two of one name apart, and is there when the name is tapped. */
  const keyed = (name: string, mark: string): HTMLElement => {
    const m = h('span', { class: 'mark', hidden: true }, ` ${mark}`), b = h('button', { type: 'button', class: 'word', 'aria-expanded': 'false', title: 'The mark of their key', onclick: () => { m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); } }, name, m);
    return b;
  };

  // ── why ──
  const why = (s: Pick<Sentence, 'text' | 'facts'> & { readonly disputed?: boolean }, self?: Id): void => {
    const u = app.u, view = plv.view(u), w = words(), whole = voicesIn(view) > 1, all = s.facts.flatMap((k) => [...plv.why(u, { fact: k })]), disputes = uniq(all.flatMap((x) => x.disputes)), world = plv.world(u), count = plv.canon(u);
    app.reveal('codex');
    const told = (f: Fact): string => sentence(world, view, count, f).text.trim() || `${w.claim(f)}.`, turn = (f: Fact): HTMLElement => h('li', {}, ui.claim(told(f), () => why({ text: told(f), facts: [f.k] }, f.s)));
    const who = (pub: Pubkey): HTMLElement => {
      const x = plv.who(pub), weight = plv.lens.weights[pub] ?? plv.lens.other;
      if (x.kind === 'you') return h('span', { class: 'row' }, h('button', { type: 'button', class: 'word', title: 'Change what you are called', onclick: async () => { if (await app.callMe(true)) why(s, self); } }, `${x.name}, which is you`, h('span', { class: 'mark' }, ` ${x.mark}`)));
      return h('span', { class: 'row' }, keyed(x.name, x.mark), whole ? h('button', { type: 'button', class: 'word', onclick: () => {
        plv.setLens({ ...plv.lens, name: 'yours', weights: { ...plv.lens.weights, [pub]: weight === 0 ? 1000 : 0 } });
        ui.tell(weight === 0 ? `${x.name} counts again. Only your copy changed.` : `${x.name} is muted, and counts for nothing in how settled a thing is. Only your copy changed.`); if (view.fact(s.facts[0] ?? '')) why(s, self);
      } }, weight === 0 ? 'Count this voice' : 'Mute') : null);
    };
    // Yes is said first, and in one's own voice: a world comes into focus by people agreeing about it. No takes back that voice and nobody else's.
    const again1 = (r: Landed, news: string): void => {
      landed(app, r, news); const v = plv.view(app.u); if (s.facts.every((k) => v.fact(k))) why(s, self);
    };
    const agreeing = (of: typeof all): HTMLElement | null => {
      const ks = of.map((x) => x.fact.k), mine = of.filter((x) => x.said.some((y) => plv.who(y.by).kind === 'you')), rest = of.filter((x) => !mine.includes(x)), others = mine.filter((x) => x.said.some((y) => plv.who(y.by).kind !== 'you'));
      // Words of your own, said again by whoever told two things apart, are not offered to you as somebody else's.
      if (of.some((x) => !mine.includes(x) && x.first.some((y) => plv.who(y.by).kind === 'you'))) return h('p', { class: 'meta' }, 'You said so first, when the two went by one name.');
      return h('div', { class: 'row' }, rest.length > 0 ? ui.button('I say so too', async () => {
        await signed(app); const r = plv.agree(app.u, ks), now = Math.min(...ks.map((k) => plv.canon(r.u).get(k)?.focus ?? 0)), voices = Math.min(...ks.map((k) => plv.canon(r.u).get(k)?.who.length ?? 1));
        again1(r, `You say so too. ${cap(many(voices, 'voice'))} now, ${clarity(now)}.`);
      }, { kind: 'main' }) : others.length > 0 ? ui.button('Take my word back', () => again1(plv.disagree(app.u, others.map((x) => x.fact.k)), 'You no longer say so. Whoever else does goes on saying it.'), { kind: 'quiet' })
        : h('p', { class: 'meta' }, 'Only you have said so yet. It sharpens when somebody else does.'));
    };
    const part = (title: string, fs: readonly Fact[], most = 5): HTMLElement | null => (fs.length === 0 ? null : h('section', { class: 'part' }, h('h3', {}, title), h('ul', { class: 'list' }, ...fs.slice(0, most).map(turn)), fs.length > most ? h('p', { class: 'meta' }, `And ${fs.length - most} more.`) : null));
    const each = all.map((x) => {
      const f = x.fact, by = uniq(x.said.map((y) => y.by)), first = x.said[0], quiet = f.p === 'worn' || (PREDICATES.get(f.p) === undefined && typeof f.o === 'object' && !isRef(f.o));
      return h('section', { class: all.length > 1 ? 'part' : '' },
        all.length > 1 ? h('p', { class: 'says' }, `${told(f)}`) : null,
        x.first.length > 0 ? h('div', { class: 'meta' }, h('span', {}, 'Said by '), ...uniq(x.first.map((y) => y.by)).map(who), h('span', {}, `of ${w.name((x.first[0] as (typeof x.first)[number]).of)}.`)) : null,
        h('div', { class: 'meta' }, h('span', {}, x.first.length > 0 ? 'Told apart by ' : 'Said by '), ...by.map(who)),
        first?.commit.note ? h('p', { class: 'meta' }, first.commit.note.startsWith(w.claim(f).slice(0, 60)) ? `Said of ${w.name(f.s)}, by itself. ` : `${x.said.length > 1 ? 'First written' : 'Written'} in “${cut(first.commit.note.replace(/\.$/, ''), 110)}”. `, plv.cause(first.commit.id)) : null,
        whole ? ui.focus(x.focus, count.get(f.k)?.who.length ?? by.length) : null,
        x.used.length > 0 ? h('p', { class: 'meta' }, `${cap(many(x.used.length, 'more voice'))} ${x.used.length === 1 ? 'relies' : 'rely'} on it.`) : null,
        x.strangers > 0 ? h('p', { class: 'meta' }, `${cap(many(x.strangers, 'of these voices', 'of these voices'))} ${x.strangers === 1 ? 'is' : 'are'} heard nowhere else here.`) : null,
        x.was.length > 0 ? h('p', { class: 'meta' }, 'Before that: ', ...x.was.slice(-3).flatMap((o, i) => [i > 0 ? ', then ' : '', h('span', { class: 'struck' }, cut(o.o, 160))])) : null,
        all.length > 1 && s.disputed === true ? agreeing([x]) : null,
        h('div', { class: 'row' }, quiet ? null : ui.button('Say it otherwise', () => edit(f.s, f.p, f), { kind: 'quiet' }), quiet || f.in !== undefined || f.p === 'name' || PREDICATES.get(f.p)?.one !== true || PREDICATES.get(f.p)?.type !== 'text' ? null : ui.button('Say how somebody else tells it', () => edit(f.s, f.p, undefined, true), { kind: 'quiet' }), ui.button('Take it back', () => { ui.closeSheet(); landed(app, plv.unsay(app.u, { fact: f.k }), 'Taken back. The history keeps it.'); }, { kind: 'quiet' })));
    });
    const about = uniq(all.map((x) => x.fact.s)).filter((id) => id !== self && id !== WORLD && view.of(id).length > 0);
    const habit = !explained && all.some((x) => { const c = x.said[0]?.commit; return c?.note && !plv.cause(c.id).startsWith('No reason'); }); if (habit) explained = true;
    ui.sheet('Why this is said', [
      h('p', { class: 'said' }, setType(s.text)),
      s.disputed === true && all.length > 1 ? null : agreeing(all),
      ...disputes.flatMap((id) => { const p = view.paradoxes.find((x) => x.id === id); return p ? [h('section', { class: 'part' }, h('h3', {}, p.held ? 'Kept against each other, on purpose' : 'They cannot both be so'), h('p', { class: 'says' }, p.says), h('ul', { class: 'list' }, ...plv.acts(u, { paradox: id }).map((a) => actLine(app, a))))] : []; }),
      ...each,
      habit ? h('p', { class: 'meta' }, 'Some things happen by habit, some by chance, some because somebody wanted them to.') : null,
      part('It rests on', uniq(all.flatMap((x) => x.because.map((f) => f.k))).flatMap((k) => view.fact(k) ?? [])),
      part('What rests on it', uniq(all.flatMap((x) => x.upholds.map((f) => f.k))).flatMap((k) => view.fact(k) ?? [])),
      about.length > 0 ? h('div', { class: 'row' }, ...about.slice(0, 3).map((id) => ui.button(`Read of ${w.name(id)}`, () => entryAt(id), { kind: 'quiet' }))) : null,
    ]);
  };

  // ── writing ───────────────────────────────────────────────────────────────────────────

  /** What an answer may begin as it is given: entries named in it that are not here yet. */
  interface Pen { readonly entry: (name: string, kind: string) => Id }
  interface Draft { readonly el: HTMLElement; read(pen: Pen): Val | undefined }

  /** Names as a writer sees them, and as the history keeps them. */
  const seen = (text: string): string => text.replace(/\[\[([^\][|]+)(?:\|([^\][]*))?\]\]/g, (all, id: string, as: string | undefined) => {
    const name = words().name(id); if (meant(name) !== id) return as !== undefined && plv.view(app.u).of(id).length === 0 && slug(as) === id ? `[[${as}]]` : all;
    return as === undefined || as === name ? `[[${name}]]` : meant(as) === id ? `[[${as}]]` : `[[${name}|${as}]]`;
  });
  const kept = (text: string): string => text.replace(/\[\[([^\][|]+)(?:\|([^\][]*))?\]\]/g, (all, name: string, as: string | undefined) => {
    if (plv.view(app.u).of(name).length > 0) return all;
    const id = meant(name) ?? slug(name); return id === '' ? as ?? name : `[[${id}|${as ?? name}]]`;
  });
  /** A list of names under a field. `new1`: what may be begun with what was typed. */
  const choices = (box: HTMLElement, names: readonly Named[], pick: (n: Named) => void, new1: readonly { readonly label: string; readonly run: () => void }[] = []): void => {
    const hold = (e: Event): void => e.preventDefault();
    box.replaceChildren(...names.map((n) => h('button', { type: 'button', onpointerdown: hold, onclick: () => pick(n) }, n.name, h('small', {}, n.kind))), ...new1.map((x) => h('button', { type: 'button', class: 'new', onpointerdown: hold, onclick: x.run }, x.label)));
  };
  /** Typing [[ in a text offers names. A name nobody has written of yet is a promise, and is asked after until somebody keeps it. */
  const offersNames = (input: HTMLTextAreaElement | HTMLInputElement): HTMLElement => {
    const box = h('div', { class: 'names' });
    const put = (from: number, to: number, text: string): void => { input.setRangeText(text, from, to, 'end'); box.replaceChildren(); input.focus({ preventScroll: true }); };
    const look = (): void => {
      const at = input.selectionStart ?? 0, m = /\[\[([^\][|\n]{0,60})$/.exec(input.value.slice(0, at));
      if (!m) { box.replaceChildren(); return; }
      const typed = m[1]!.trim(), from = at - m[1]!.length - 2, end = input.value.startsWith(']]', at) ? at + 2 : at;
      choices(box, like(typed, [], 5), (n) => put(from, end, meant(n.name) === n.id ? `[[${n.name}]]` : `[[${n.id}|${n.name}]]`), typed.length > 1 && !meant(typed) ? [{ label: `${typed}, which nobody has written of yet`, run: () => put(from, end, `[[${typed}]]`) }] : []);
    };
    for (const e of ['input', 'click', 'keyup'] as const) input.addEventListener(e, look);
    input.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape' && box.childElementCount > 0) { e.preventDefault(); box.replaceChildren(); } });
    return h('div', {}, box, h('button', { type: 'button', class: 'word', onpointerdown: (e: Event) => e.preventDefault(), onclick: () => { const at = input.selectionStart ?? input.value.length; input.setRangeText(at > 0 && !/\s$/.test(input.value.slice(0, at)) ? ' [[' : '[[', at, input.selectionEnd ?? at, 'end'); input.focus({ preventScroll: true }); look(); } }, 'Name something in it'));
  };
  let ids = 0;
  const boxed = (label: string, hint: string | undefined, input: HTMLElement, ...more: Child[]): HTMLElement => { const id = `w-${++ids}`; input.id = id; return h('div', { class: 'field' }, h('label', { for: id }, label), hint ? h('span', { class: 'hint' }, hint) : null, input, ...more); };
  const choice = (label: string, options: readonly string[], value: string | undefined, hint?: string): { readonly el: HTMLElement; readonly at: HTMLSelectElement } => {
    const s = h('select', {}, h('option', { value: '' }, 'not said'), ...uniqInOrder([...(value !== undefined && value !== '' && !options.includes(value) ? [value] : []), ...options]).map((o) => h('option', { value: o, selected: o === value }, o)));
    return { el: boxed(label, hint, s), at: s };
  };
  /** Points at an entry by what it is called. What nobody has written of yet can be begun as it is named. */
  const pointer = (label: string, hint: string | undefined, first: readonly string[], was?: Id): { readonly el: HTMLElement; readonly read: (pen: Pen) => Id | undefined } => {
    const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'words', placeholder: '' }), box = h('div', { class: 'names' });
    let at: Id | undefined = was, fresh: { readonly name: string; readonly kind: string } | undefined;
    if (was !== undefined) input.value = cap(words().name(was));
    const set = (text: string, id: Id | undefined, begun?: typeof fresh): void => { input.value = text; at = id; fresh = begun; box.replaceChildren(...(begun ? [h('p', { class: 'meta' }, `${begun.name} will be begun as ${an(begun.kind)}.`)] : [])); };
    const kinds = first.length > 0 ? first : ['place', 'person', 'thing', 'event'];
    const look = (): void => { const t = input.value.trim(); choices(box, like(t, first), (n) => set(n.name, n.id), t.length > 1 && !meant(t) ? kinds.slice(0, 3).map((k) => ({ label: `Begin ${t}, ${an(k)}`, run: () => set(t, undefined, { name: t, kind: k }) })) : []); };
    input.addEventListener('input', () => { fresh = undefined; at = meant(input.value); look(); });
    input.addEventListener('focus', () => { if (at === undefined && !fresh) look(); });
    input.addEventListener('blur', () => { if (at !== undefined && !fresh) box.replaceChildren(); });
    return { el: boxed(label, hint, input, box), read: (pen) => {
      const t = input.value.trim(); if (t === '') return undefined;
      if (fresh) return pen.entry(fresh.name, fresh.kind);
      if (at !== undefined) return at;
      throw new Refusal('unknown-entry', `${named().by.has(bare(t)) ? 'More than one entry goes' : 'Nothing here goes'} by ${cut(t, 60)}.`, 'Choose one of the names under it, or begin it there.');
    } };
  };
  const LIKELY: Readonly<Record<string, readonly string[]>> = {
    'within': ['place', 'region'], 'ruler': ['person', 'faction'], 'owner': ['person', 'faction', 'people'], 'maker': ['person', 'people'], 'lives': ['place', 'region'], 'eats': ['species'], 'species': ['species'], 'speaks': ['tongue'], 'follows': ['god', 'faith', 'person'], 'denies': ['faith', 'text'], 'teller': ['person', 'people', 'faction'],
    'parent': ['tongue'], 'of-tongue': ['tongue'], 'root': ['word'], 'who': ['person', 'people', 'faction'], 'led-to': ['event'], 'counts-by': ['calendar'], 'holds': ['place', 'site', 'thing'], 'rival': ['person', 'faction'], 'member': ['people', 'faction'], 'makes': ['good'], 'lacks': ['good'], 'binds': ['people', 'person'], 'knows': ['person'], 'child-of': ['person'], 'wed': ['person'], 'owes': ['person', 'faction'], 'carrying': ['thing'], 'part-of': ['place', 'region', 'faction', 'event'],
  };
  const WORDS: Readonly<Record<string, readonly string[]>> = {
    'form': FORMS.map((f) => f.name), 'stuff': Object.keys(STUFF), 'ground': ['grass', 'sand', 'stone', 'ash', 'snow', 'peat', 'tile', 'salt'], 'weather': ['clear', 'mist', 'rain', 'ash', 'snow', 'embers'], 'by': ['chance', 'law', 'love'], 'each': ['dawn', 'dusk', 'high', 'low'], 'kind': [...CHAPTER_OF_KIND.keys()],
  };
  /** Questions whose answer has parts a person can give one by one. A list of words: choose among them; `#`: a number; `@`: an entry. */
  const PARTS: Readonly<Record<string, readonly (readonly [field: string, label: string, how: '#' | '@' | '' | readonly string[]])[]>> = {
    'relief': [['kind', 'The lie of it', ['island', 'valley', 'plain', 'ridge', 'bowl', 'shelf', 'terraces']], ['high', 'Metres high', '#']], 'tide': [['rise', 'Metres it rises', '#'], ['seconds', 'Seconds from high to high', '#']],
    'leads': [['to', 'Where to?', '@'], ['name', 'By what way?', ''], ['days', 'Days it takes', '#']], 'wears': [['cloak', 'Cloak', ''], ['hair', 'Hair', ''], ['skin', 'Skin', ''], ['hat', 'Hat', ''], ['carries', 'Carrying', '']],
  };
  /** The vocabulary asks in one breath with the marks an agent has to answer in. A person is asked only the question, and told below it how to answer. */
  const ASKED: Readonly<Record<string, readonly [question: string, hint?: string]>> = {
    'part-of': ['What larger whole does it belong to?', 'You can say more than one, one at a time.'], 'day': ['How many seconds from dawn to dawn?', '0 stops the sun.'], 'hour': ['What time is it when you arrive?', '0 to 24.'], 'tide': ['How does the sea come and go?'],
    'light': ['How fast does light go?', 'Metres in a second. 0 means at once.'], 'firm': ['How many must vouch for a thing before it bears weight?', '0 means nobody need.'], 'word': ['How many things may one person stand behind at once?', '0 means no limit.'], 'fade': ['How long until an unwalked trail loses a footfall?', 'In seconds. 0 means never.'],
    'weather': ['What is the weather?'], 'wind': ['How hard does it blow?', '0 to 10.'], 'salt': ['Which of its many selves is it?', 'Any whole number. The same place under another has other pebbles.'], 'light-of': ['What colours has the sky?'], 'stuff-of': ['What are things made of here?'],
    'within': ['Where is it to be found?'], 'lies': ['Where is it on the map?', 'Miles east of the middle, then miles south: 2, -1.5'], 'span': ['How many metres across?', '40 to 160.'], 'relief': ['How does the land lie?'], 'sea': ['How high does the water stand?', 'In metres. Leave it empty for none.'], 'ground': ['What is underfoot?'],
    'leads': ['Where can you go from here?'], 'start': ['Where does a visitor arrive?', 'Metres east of the middle, then metres south: 12, -4'], 'path': ['Which way do people walk?'], 'worn': ['Where have feet made a path?'],
    'at': ['Where does it stand in its place?', 'Metres east of the middle, then metres south: 12, -4'], 'turn': ['Which way does it face?', 'In degrees: 0 is north, 90 east.'], 'size': ['How big is it?', 'Metres wide, high and deep: 4, 3, 6'], 'state': ['How does it stand now?', 'A lamp is lit or out, a door open or shut, a wall whole or broken.'], 'leads-to': ['Which universe is through it?'],
    'custom': ['What does everyone do that no one decided?'], 'sounds': ['What sounds has it?'], 'shifts': ['What did it change from its parent?'], 'day-of': ['Which day of the year?', '1 is the first.'], 'worth': ['What would you give for it, and counted in what?', 'Say it for a place or a year where it differs.'], 'speaks': ['What do they speak?', 'What they speak only at home is a second one.'],
    'on': ['What can it be done to?'], 'needs-that': ['What must be true first?'], 'costs': ['What is spent?', 'A law with no cost needs a reason.'], 'does': ['What changes?'], 'takes': ['How long does it take?', 'In seconds.'], 'reach': ['From how far?', 'In metres.'], 'each': ['When does it happen by itself?', 'To everything it is true of.'], 'every': ['How often does it happen by itself?', 'In seconds, to everything it is true of.'],
    'wants': ['What do they want badly enough to be unreasonable about?'], 'tells': ['What will they tell you?'], 'step': ['What happens, in order?'], 'after': ['What changes when the last step is done?'], 'lost': ['What would end it badly, and what changes then?'], 'says': ['What would you tell a newcomer?'], 'ruler': ['Who rules it?', 'The years go below.'], 'wed': ['Whom did they marry?', 'The years go below.'], 'zero': ['Which year of the world is its year one?'],
  };
  /** The same, of somebody. */
  const WHOM: Readonly<Record<string, readonly [question: string, hint?: string]>> = {
    'name': ['What are they called?'], 'called': ['What else are they called, and by whom?'], 'says': ['What would you tell a newcomer about them?'], 'part-of': ['What do they belong to?', 'You can say more than one, one at a time.'], 'within': ['Where are they to be found?'], 'lives': ['Where do they live?'],
    'at': ['Where do they stand in their place?', 'Metres east of the middle, then metres south: 12, -4'], 'turn': ['Which way do they face?', 'In degrees: 0 is north, 90 east.'], 'form': ['What are they to look at?'], 'state': ['How are they now?', 'In a word: awake, resting, gone.'], 'credit': ['Whose likeness is it, and on what terms may it be passed on?'],
  };
  const WHO: ReadonlySet<string> = new Set(['person', 'god', 'people', 'faction']);
  const asked = (p: Pick<Predicate, 'p' | 'label' | 'asks'>, kind = ''): readonly [string, string?] => (WHO.has(kind) ? WHOM[p.p] : undefined) ?? ASKED[p.p] ?? [p.asks.replace(/\s*[[{].*$/s, '') || cap(p.label)];
  const PARTLY: ReadonlySet<string> = new Set(['who', 'knows', 'owes', 'member']);
  const numberIn = (text: string, label: string): number => { const n = Number(text); if (!Number.isFinite(n)) throw new Refusal('not-an-answer', `${label}: ${cut(text, 40)} is not a number.`, 'Write it in figures.'); return n; };
  const fieldsOf = (v: Val | undefined): Readonly<Record<string, Val>> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, Val>> : {});
  /** One question of the vocabulary as something to write in. */
  const draft = (p: string, was?: Val, kind = ''): Draft => {
    const row: Pick<Predicate, 'p' | 'label' | 'type' | 'asks' | 'plain'> = PREDICATES.get(p) ?? { p, label: p, type: typeof was === 'number' ? 'number' : isRef(was) ? 'ref' : typeof was === 'object' ? 'json' : 'text', asks: '' };
    const [title, hint] = asked(row, kind);
    if (row.type === 'ref') {
      const to = pointer(title, hint, filed(LIKELY, p) ?? [], isRef(was) ? was.ref : undefined), part = PARTLY.has(p) ? h('input', { type: 'text', autocomplete: 'off', value: asOf(was) ?? '' }) : null;
      return { el: h('div', { class: 'form' }, to.el, part ? boxed('As what?', 'In a few words: the one who drew the water.', part) : null), read: (pen) => { const id = to.read(pen), as = part?.value.trim() ?? asOf(was) ?? ''; return id === undefined ? undefined : { ref: id, ...(as === '' ? {} : { as }) }; } };
    }
    if (filed(WORDS, p) && (was === undefined || typeof was === 'string')) { const c = choice(title, p === 'form' && (kind === 'person' || kind === 'creature') ? FORMS.filter((f) => f.group === 'body').map((f) => f.name) : filed(WORDS, p) ?? [], typeof was === 'string' ? was : undefined, hint); return { el: c.el, read: () => c.at.value || undefined }; }
    if (row.type === 'yes') { const c = choice(title, ['yes', 'no'], was === undefined ? undefined : was === true ? 'yes' : 'no'); return { el: c.el, read: () => (c.at.value === '' ? undefined : c.at.value === 'yes') }; }
    const parted = filed(PARTS, p);
    if (parted && (was === undefined || Object.keys(fieldsOf(was)).length > 0)) {
      const old = fieldsOf(was), fields = parted.map(([k, l, how]) => {
        const v = old[k];
        if (how === '@') { const to = pointer(l, undefined, ['place'], isRef(v) ? v.ref : undefined); return { k, el: to.el, read: (pen: Pen): Val | undefined => { const id = to.read(pen); return id === undefined ? undefined : { ref: id }; } }; }
        if (typeof how !== 'string') { const c = choice(l, how, typeof v === 'string' ? v : undefined); return { k, el: c.el, read: (): Val | undefined => c.at.value || undefined }; }
        const i = h('input', { type: 'text', autocomplete: 'off', inputmode: how === '#' ? 'decimal' : undefined, value: v === undefined ? '' : String(v) });
        return { k, el: boxed(l, undefined, i), read: (): Val | undefined => { const t = i.value.trim(); return t === '' ? undefined : how === '#' ? numberIn(t, l) : t; } };
      });
      return { el: h('fieldset', { class: 'field' }, h('legend', {}, title), h('div', { class: 'slots' }, ...fields.map((f) => f.el))), read: (pen) => { const got = fields.map((f) => [f.k, f.read(pen)] as const).filter((x): x is readonly [string, Val] => x[1] !== undefined); return got.length === 0 ? undefined : { ...Object.fromEntries(Object.entries(old).filter(([k]) => !parted.some(([q]) => q === k))), ...Object.fromEntries(got) }; } };
    }
    if (row.type === 'json') {
      const plain = row.plain, items = Array.isArray(was) ? was as readonly Val[] : null, told = (v: Val | undefined): string | undefined => (typeof v === 'string' ? v : plain === undefined ? undefined : typeof fieldsOf(v)[plain] === 'string' ? fieldsOf(v)[plain] as string : undefined);
      // A list of steps is a line for each; each keeps what it had besides its words.
      if (plain !== undefined && (items ? items.every((v) => told(v) !== undefined) : /\[\{/.test(row.asks) && was === undefined)) {
        const t = h('textarea', { rows: '5', value: (items ?? []).map((v) => seen(told(v) ?? '')).join('\n') });
        return { el: boxed(title, 'A line for each.', t, offersNames(t)), read: () => { const ls = t.value.split('\n').map((x) => x.trim()).filter(Boolean); return ls.length === 0 ? undefined : ls.map((x, i): Val => { const v = items?.[i]; return { ...(typeof v === 'string' ? {} : fieldsOf(v)), [plain]: kept(x) }; }); } };
      }
      if (plain !== undefined && (was === undefined || told(was) !== undefined)) { const t = h('textarea', { rows: '3', value: seen(told(was) ?? '') }); return { el: boxed(title, hint, t, offersNames(t)), read: () => (t.value.trim() === '' ? undefined : { ...fieldsOf(was), [plain]: kept(t.value.trim()) }) }; }
      const t = h('textarea', { class: 'raw', rows: '7', spellcheck: 'false', value: was === undefined ? '' : JSON.stringify(was, null, 1) });
      return { el: boxed(title, `In the marks the engine reads. ${row.asks}`, t), read: () => { if (t.value.trim() === '') return undefined; try { return JSON.parse(t.value) as Val; } catch { throw new Refusal('not-an-answer', `${cap(row.label)}: that is not written as it has to be.`, 'Look for a bracket, a comma or a quotation mark that is missing.'); } } };
    }
    if (row.type === 'text') {
      const small = p === 'name' || p === 'called' || p === 'spelt', i = small ? h('input', { type: 'text', autocomplete: 'off', value: typeof was === 'string' ? was : '' }) : h('textarea', { rows: p === 'says' ? '6' : '3', value: typeof was === 'string' ? seen(was) : '' });
      return { el: boxed(title, hint, i, small ? null : offersNames(i)), read: () => (i.value.trim() === '' ? undefined : small ? i.value.trim() : kept(i.value.trim())) };
    }
    const i = h('input', { type: 'text', autocomplete: 'off', inputmode: row.type === 'number' ? 'decimal' : undefined, value: Array.isArray(was) ? was.map(String).join(', ') : was === undefined ? '' : String(was) });
    return { el: boxed(title, hint, i), read: () => (i.value.trim() === '' ? undefined : row.type === 'number' ? numberIn(i.value.trim(), cap(row.label)) : plv.value(plv.view(app.u), p, i.value.trim())) };
  };

  /** From what year, until what year, according to whom or where, and how sure. All of it may be left alone. */
  const slots = (was?: Fact): { readonly el: HTMLElement; readonly read: (pen: Pen) => { readonly t: Span; readonly in: Id | undefined; readonly m: Modal } } => {
    const year = (n: number | null | undefined): HTMLInputElement => h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: typeof n === 'number' ? String(n) : '' }), from = year(was?.t?.[0]), to = year(was?.t?.[1]);
    const scope = pointer('According to whom, or where', undefined, ['text', 'person', 'people', 'place'], was?.in), name = `sure-${++ids}`, now = was?.m ?? 'Asserted';
    const sure = ([['Asserted', 'it is so'], ['Hypothetical', 'perhaps'], ['Counterfactual', 'it is not so']] as const).map(([m, l]) => ({ m, i: h('input', { type: 'radio', name, checked: m === now }), l }));
    const read = (i: HTMLInputElement): number | null => { const t = i.value.trim(); if (t === '') return null; const n = numberIn(t, 'The year'); if (!Number.isInteger(n)) throw new Refusal('not-an-answer', `${t} is not a year.`, 'Write a whole number. Years before the first are written with a minus.'); return n; };
    return {
      el: h('div', { class: 'slots' }, boxed('From year', undefined, from), boxed('Until year', undefined, to), h('div', { class: 'wide' }, scope.el), h('fieldset', { class: 'field wide' }, h('legend', {}, 'How sure'), h('div', { class: 'sure' }, ...sure.map((s) => h('label', {}, s.i, s.l))))),
      read: (pen) => {
        const a = read(from), b = read(to);
        if (a !== null && b !== null && b <= a) throw new Refusal('not-an-answer', `It cannot hold from ${a} until ${b}.`, 'The second year is the first in which it no longer holds.');
        return { t: [a, b], in: scope.read(pen), m: sure.find((s) => s.i.checked)?.m ?? 'Asserted' };
      },
    };
  };

  /**
   * Writes something down. `read` takes what is on the page and gives what will say it. It is read once to see that it can be, so that a refusal leaves nothing
   * half begun, and again when whatever it names for the first time is begun.
   */
  const write = async (said: string | (() => string), read: (pen: Pen) => (u: UniverseId) => Landed, then?: () => void): Promise<void> => {
    read({ entry: () => 'x' }); await signed(app);
    let u = app.u, forked = false; const commits: Commit[] = [], begun = new Map<string, Id>(), add = <T extends Landed>(r: T): T => { if (r.commit) commits.push(r.commit); u = r.u; forked ||= r.forked; return r; };
    const make = read({ entry: (name, kind) => { const k = `${kind} ${bare(name)}`, id = begun.get(k) ?? add(plv.add(u, { name, kind })).id; begun.set(k, id); return id; } });
    add(make(u)); ui.closeSheet(); landed(app, { u, commit: commits[commits.length - 1] ?? null, forked }, typeof said === 'string' ? said : said(), commits); then?.();
  };

  /** `beside`: it is somebody's own telling of what is said already, which stays as it is. */
  const edit = (s: Id, p: string, was?: Fact, beside = false): void => {
    const rule = ruleKind(s); if (rule && !WORDY.has(p) && RULES[rule].includes(p)) { lay({ id: s }); return; }
    const d = draft(p, was?.o, s === WORLD ? WORLD : plv.world(app.u).text(s, 'kind')), sl = slots(was), name = s === WORLD ? 'this world' : words().name(s), open = beside || (!!was && (was.t !== undefined || was.in !== undefined || was.m !== 'Asserted'));
    ui.sheet(was ? cap(PREDICATES.get(p)?.label ?? p) : cap(name), [
      h('div', { class: 'form' }, d.el),
      h('details', { class: 'part', open }, h('summary', {}, 'When, and who says so'), sl.el),
    ], { writes: under(`${cap(PREDICATES.get(p)?.label ?? p)}: ${name}`, `${app.u} ${s} ${p}${beside ? ' beside' : ''}`), foot: [
      ui.button(was ? 'Let it stand so' : 'Say it', () => { let kept0 = beside; return write(() => (kept0 ? `Said of ${name}, beside what stood there.` : `Said of ${name}.`), (pen) => {
        const o = d.read(pen), { t, in: scope, m } = sl.read(pen);
        if (o === undefined) throw new Refusal('needs-words', 'Nothing is written there.', was ? 'Write what is so, or take it back.' : 'Write something, or close this.');
        if (beside && scope === undefined) throw new Refusal('needs-words', 'Nobody is named who tells it so.', 'Say according to whom. To change what is said by everybody, tap the sentence and say it otherwise.');
        // Another account with a teller of its own goes beside the one that nobody in particular tells, and takes nothing from it. The same words with a teller are only told by somebody now.
        if (was && was.in === undefined && scope !== undefined && !sameVal(was.o, o)) kept0 = true;
        if (!was || (kept0 && was.in === undefined)) return (u) => plv.put(u, s, p, o, { ...(t[0] === null && t[1] === null ? {} : { t }), ...(scope === undefined ? {} : { in: scope }), m });
        if (was.in === undefined || scope !== undefined) return (u) => plv.put(u, s, p, o, { was: was.k, t, ...(scope === undefined ? {} : { in: scope }), m });
        // Said in somebody's telling until now, and from here on simply so.
        return (u) => { const to = was.axiom ? plv.mine(u).u : u; return plv.say(to, [{ op: 'say', s: was.s, p, o, ...(t[0] === null && t[1] === null ? {} : { t }), ...(m === 'Asserted' ? {} : { m }), ...(was.axiom ? { axiom: true, ratify: to } : {}), over: was.dots.slice(0, LIMITS.over) }]); };
      }); }, { kind: 'main' }),
      was ? ui.button('Take it back', () => { ui.closeSheet(); landed(app, plv.unsay(app.u, { fact: was.k }), 'Taken back. The history keeps it.'); }, { kind: 'quiet' }) : null,
    ] });
  };

  // ── the desk ──
  /** A deed, a law or a thread, which are made on a page of their own. */
  const ruleKind = (id: Id): Kind | undefined => { const k = plv.world(app.u).text(id, 'kind'); return isRule(k) ? k : undefined; };
  const isRule = (k: string | undefined): k is Kind => k !== undefined && Object.hasOwn(RULES, k);
  /** Said of a rule in words, like of anything else. */
  const WORDY: ReadonlySet<string> = new Set(['name', 'says', 'stakes', 'broken', 'refuses', 'costless-because']);
  /** One for each universe, kept while others are read. */
  const desks = new Map<UniverseId, { readonly want: Wanted; readonly desk: Desk }>(), DESK = 'desk/';
  /** What lies on it is written down with every change, so that it is there again when the page has been closed. */
  const putBy = (u: UniverseId): void => { const at = desks.get(u); app.halves.put(DESK + u, at?.desk.unsaid() ? JSON.stringify({ want: at.want, rule: at.desk.rule }) : null); };
  const onDesk = (u: UniverseId): { readonly want: Wanted; readonly desk: Desk } | undefined => {
    const had = desks.get(u), text = had ? null : app.halves.get(DESK + u); if (had || text === null) return had;
    try { const { want, rule } = JSON.parse(text) as { readonly want: Wanted; readonly rule: Rule }; desks.set(u, { want, desk: deskOf(u, { ...want, rule }) }); } catch { app.halves.put(DESK + u, null); }
    return desks.get(u);
  };
  const lay = (want: Wanted): void => {
    const u = app.u, had = onDesk(u); ui.closeSheet();
    if (had && had.desk.unsaid() && want.id !== undefined && want.id === had.want.id) { toDesk(); return; }
    desks.set(u, { want, desk: deskOf(u, want) }); putBy(u); toDesk();
    if (had?.desk.unsaid()) ui.tell('Something else was on the desk, and had not been written into the world.', { act: { label: 'Go back to it', run: () => { desks.set(u, had); putBy(u); if (app.u === u) toDesk(); } } });
  };
  const deskOf = (u: UniverseId, want: Wanted): Desk => {
    const mine = (): boolean => leaf.at === 'desk' && app.u === u && shown;
    const desk: Desk = makeDesk(app, want, {
      redraw: () => { if (desks.get(u)?.desk === desk) putBy(u); if (mine()) redraw(); }, seen, kept, landed: (r, said) => landed(app, r, said),
      leave: (id, kind) => {
        const at = desks.get(u), left = at?.desk === desk && desk.unsaid(); if (at?.desk === desk) { desks.delete(u); putBy(u); }
        if (leaf.at === 'desk') { leaf = id !== undefined && plv.view(app.u).of(id).length > 0 ? { at: 'entry', id } : { at: 'chapter', id: CHAPTER_OF_KIND.get(kind) ?? 'premise' }; if (shown) { draw(); top(); } }
        if (left && at) ui.tell('Put away. Nothing in the world was changed by it.', { act: { label: 'Take it up again', run: () => { desks.set(u, at); putBy(u); if (app.u === u) toDesk(); } } });
      },
    });
    return desk;
  };
  const toDesk = (): void => { if (leaf.at === 'desk') { redraw(); top(); } else go({ at: 'desk' }); };
  deskIs(lay);
  const beginRule = (kinds: readonly Kind[]): void => {
    if (kinds.length === 1) { lay({ kind: kinds[0]! }); return; }
    ui.sheet('What would you make?', [h('div', {}, ...kinds.map((k) => h('button', { type: 'button', class: 'question', onclick: () => lay({ kind: k }) }, cap(beginsWith(k)[0]), h('small', {}, beginsWith(k)[1]))))]);
  };

  /** Not said by writing: names given, trails, doors, and what somebody has in their hands. */
  const UNASKED: ReadonlySet<string> = new Set(['vouched', 'worn', 'leads-to', 'carrying', 'kind']);
  const questionsOf = (kind: string): readonly (Predicate & { readonly chapter: string })[] => CHAPTERS.flatMap((c) => c.predicates.map((p) => ({ ...p, chapter: c.id }))).filter((p) => (p.of.includes(kind) || (p.of.includes('*') && kind !== WORLD) || (kind === WORLD && ['name', 'says', 'called'].includes(p.p))) && !UNASKED.has(p.p));
  const marks = (p: Predicate): boolean => p.type === 'json' && p.plain === undefined && !PARTS[p.p];
  /** The questions an entry has not answered yet, and those that take another answer. */
  const ask = (s: Id): void => {
    const view = plv.view(app.u), world = plv.world(app.u), kind = s === WORLD ? WORLD : world.text(s, 'kind'), rule = ruleKind(s), home = CHAPTER_OF_KIND.get(kind), all = questionsOf(kind).filter((p) => (!p.one || view.of(s, p.p).length === 0) && !(rule && !WORDY.has(p.p) && RULES[rule].includes(p.p))).sort((a, b) => Number(b.chapter === home) - Number(a.chapter === home));
    const row = (p: Predicate): HTMLElement => h('button', { type: 'button', class: 'question', onclick: () => edit(s, p.p) }, asked(p, kind)[0], h('small', {}, cap(p.label), view.of(s, p.p).length > 0 ? ', and one more' : ''));
    // What has one answer can have another besides, from somebody who tells it otherwise.
    const other = rule || s === WORLD ? [] : questionsOf(kind).filter((p) => p.one && p.type === 'text' && p.p !== 'name' && view.of(s, p.p).some((f) => f.in === undefined));
    const mine = all.filter((p) => !marks(p)), engine = all.filter(marks), first = mine.slice(0, 8);
    ui.sheet(s === WORLD ? 'What is so of this world?' : `What is so of ${words().name(s)}?`, [
      mine.length === 0 ? h('p', { class: 'note' }, 'Every question asked of a thing like this has its answer. Tap a sentence to change one.') : null,
      h('div', {}, rule ? h('button', { type: 'button', class: 'question', onclick: () => lay({ id: s }) }, rule === 'thread' ? 'What has to be done, and in what order?' : 'What does it take, and what comes of it?', h('small', {}, 'Open it on the desk')) : null, ...first.map(row)),
      mine.length > first.length ? h('details', { class: 'part' }, h('summary', {}, `${cap(many(mine.length - first.length, 'more question'))}`), ...mine.slice(first.length).map(row)) : null,
      other.length > 0 ? h('details', { class: 'part' }, h('summary', {}, 'As somebody else tells it'), ...other.map((p) => h('button', { type: 'button', class: 'question', onclick: () => edit(s, p.p, undefined, true) }, asked(p, kind)[0], h('small', {}, cap(p.label), ', beside what is said already')))) : null,
      engine.length > 0 ? h('details', { class: 'part' }, h('summary', {}, 'Written in marks, for whoever makes laws'), ...engine.map(row)) : null,
    ]);
  };

  /** Six questions at the most. Whatever has to stand somewhere is asked where. */
  const begin = (kinds: readonly string[], o: { readonly name?: string; readonly id?: Id; readonly kind?: string; readonly within?: Id } = {}): void => {
    if (kinds.length > 0 && kinds.every(isRule) && o.id === undefined) { beginRule(kinds.filter(isRule)); return; }
    const kind0 = o.kind ?? kinds[0] ?? 'thing', form = h('div', { class: 'form' }), world = plv.world(app.u), places = plv.card(app.u).places;
    let kind = kind0, name: Draft, rest: { readonly p: string; readonly d: Draft }[] = [];
    const lay = (): void => {
      const own = questionsOf(kind).filter((p) => p.of.includes(kind) && p.p !== 'within' && ['text', 'ref', 'number', 'json'].includes(p.type) && !marks(p) && !(p.type === 'json' && PARTS[p.p])), home = CHAPTER_OF_KIND.get(kind), where = questionsOf(kind).some((p) => p.p === 'within' && p.of.includes(kind));
      const main = [...(where ? ['within'] : []), ...own.filter((p) => p.chapter === home).map((p) => p.p)].slice(0, 4), side = questionsOf(kind).filter((p) => p.chapter === home || p.of.includes(kind)).map((p) => p.p).filter((p) => !main.includes(p) && !['name', 'says', 'called', 'part-of'].includes(p) && !marks(PREDICATES.get(p)!) && (['word', 'point', 'size'].includes(PREDICATES.get(p)!.type) || PARTS[p] !== undefined || ['turn', 'span', 'sea', 'salt'].includes(p)));
      const here = o.within ?? (['place', 'region'].includes(kind) ? undefined : places.length === 1 ? places[0]!.id : places.find((p) => p.id === app.place)?.id), typed = name?.read({ entry: () => 'x' });
      name = draft('name', typed ?? o.name, kind);
      const d = (p: string): { readonly p: string; readonly d: Draft } => ({ p, d: draft(p, p === 'within' && here !== undefined && world.get(here, 'kind') !== undefined ? { ref: here } : undefined, kind) });
      const first = ['says', ...main].map(d), later = side.map(d);
      rest = [...first, ...later];
      form.replaceChildren(...(kinds.length > 1 ? [h('fieldset', { class: 'field' }, h('legend', {}, 'What sort of thing is it?'), h('div', { class: 'sure' }, ...kinds.map((k) => h('label', {}, h('input', { type: 'radio', name: 'kind', checked: k === kind, onchange: () => { kind = k; lay(); } }), an(k)))))] : []),
        name.el, ...first.map((x) => x.d.el), ...(later.length > 0 ? [h('details', { class: 'part' }, h('summary', {}, 'For the place'), h('div', { class: 'form' }, ...later.map((x) => x.d.el)))] : []));
    };
    lay();
    ui.sheet(o.name ? `Say what ${o.name} is` : kinds.length === 1 ? `Begin ${an(kind0)}` : 'Begin an entry', [form], { writes: under(o.name ? `Say what ${o.name} is` : kinds.length === 1 ? `Begin ${an(kind0)}` : 'Begin an entry', app.u), foot: [ui.button('Begin it', () => {
      let made: Id | undefined; const typed0 = (): string => { const n = name.read({ entry: () => 'x' }); return typeof n === 'string' ? n : 'It'; };
      return write(() => `${cap(typed0())} is begun.`, (pen) => {
        const called = name.read(pen);
        if (typeof called !== 'string') throw new Refusal('needs-words', 'An entry begins with a name.', 'Give it one. It can be given another later.');
        const got = rest.map((x) => [x.p, x.d.read(pen)] as const).filter((x): x is readonly [string, Val] => x[1] !== undefined);
        // Somebody has already spoken of it: then it is begun under the name they used, and what they said leads here.
        const id = o.id;
        if (id !== undefined) { made = id; return (u) => plv.say(u, [{ op: 'say', s: id, p: 'kind', o: kind }, { op: 'say', s: id, p: 'name', o: called }, ...got.map(([p, v]): Op => ({ op: 'say', s: id, p, o: v }))], { note: `${cap(called)}: begun.` }); }
        const says = got.find(([p]) => p === 'says')?.[1];
        return (u) => { const r = plv.add(u, { kind, name: called, ...(typeof says === 'string' ? { says } : {}), more: got.filter(([p]) => p !== 'says') }); made = r.id; return r; };
      }, () => { if (made !== undefined) entryAt(made); });
    }, { kind: 'main' })] });
  };
  /** Any chapter's kinds, for whoever knows only that something is missing. */
  const beginAny = (): void => { ui.sheet('What would you add?', [h('div', {}, ...CHAPTERS.filter((c) => c.kinds.length > 0).map((c) => h('button', { type: 'button', class: 'question', onclick: () => begin(c.kinds) }, cap(listed(c.kinds.map(an)).replace(/ and (?=an? \S+$)/, ' or ')), h('small', {}, c.about))))]); };

  const found = (): Promise<void> => beginWorld(app);

  // ── the book as a file ────────────────────────────────────────────────────────────────

  const take = (): void => {
    const c = plv.card(app.u), one = (title: string, says: string, text: string, file: string): HTMLElement => h('section', { class: 'part' }, h('h3', {}, title), h('p', { class: 'says' }, says), h('p', { class: 'meta' }, `${Math.ceil(text.split(/\s+/).length / 100) * 100} words or so, as plain text.`),
      h('div', { class: 'row' }, ui.button('Save it', () => app.file(file, text, { what: `${title}, as text`, said: `Saved as ${file}.` })), ui.button('Copy it', async () => { ui.tell(await app.host.copy(text) ? 'Copied: the whole book.' : 'It would not copy. Open the text and copy it by hand.'); }, { kind: 'quiet' })),
      h('details', {}, h('summary', {}, 'The text itself'), h('textarea', { class: 'raw', readonly: true, rows: '9', 'aria-label': title, value: text })));
    const stem = slug(c.name) || 'world';
    ui.sheet('Take the book', [
      one('To read', `${c.name} as somebody would read it: every account, chapter by chapter, with whoever gave it named. It does not say how any of it ends.`, plv.reading(app.u, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })), `${stem}.md`),
      one('To change and give back', 'The same world with its workings showing. Change a line, add one, or begin a heading of your own under any chapter. Then give it back here, and only what you changed is taken.', plv.book(app.u), `${stem}-to-change.md`),
    ]);
  };
  const give = (): void => {
    const t = h('textarea', { class: 'raw', rows: '10', spellcheck: 'false' }), file = h('input', { type: 'file', accept: '.md,.txt,text/markdown,text/plain', hidden: true });
    file.addEventListener('change', () => { void file.files?.[0]?.text().then((x) => { t.value = x; read(); }).catch(ui.wrong); });
    const read = (): void => {
      if (t.value.trim() === '') throw new Refusal('needs-words', 'There is no book there.', 'Paste it, or choose the file.');
      const u = app.u, view = plv.view(u), w = words(), { says, begins, unread, dropped } = plv.readBook(u, t.value), kinds = new Map(begins.map((x) => [x.s, x.kind])), heads = new Map(says.filter((x) => x.p === 'name' && typeof x.o === 'string').map((x) => [x.s, x.o as string]));
      const told = (v: Val, p: string, beside?: Val): string => setType(cut(typeof v === 'string' ? bareText(v) : w.value(v, p, beside === undefined ? [] : [beside]), 420));
      const name = (id: Id): string => cap(view.of(id).length > 0 ? w.name(id) : heads.get(id) ?? w.name(id));
      const old1 = says.filter((x) => !kinds.has(x.s)), left = unread.length, news = [begins.length > 0 ? many(begins.length, 'new entry', 'new entries') : '', old1.length > 0 ? many(old1.length, 'change') : ''].filter(Boolean).join(' and ');
      ui.sheet(says.length === 0 ? 'Nothing was changed' : cap(news), [
        dropped.length > 0 ? h('p', { class: 'loss' }, `${cap(listed(dropped.map((x) => `“${x}”`)))} ${dropped.length === 1 ? 'was' : 'were'} left out, with everything under ${dropped.length === 1 ? 'it' : 'them'}. What to do is below.`) : null,
        ...begins.map((x) => h('section', { class: 'part gain' }, h('h3', {}, cap(x.name)), x.kinds.length > 1 ? h('fieldset', { class: 'field' }, h('legend', {}, 'A new entry. What sort of thing is it?'), h('div', { class: 'sure' }, ...x.kinds.map((k) => h('label', {}, h('input', { type: 'radio', name: `kind-${x.s}`, checked: k === x.kind, onchange: () => { kinds.set(x.s, k); } }), an(k))))) : h('p', { class: 'meta' }, `A new entry: ${an(x.kind)}.`),
          ...says.filter((y) => y.s === x.s && y.p !== 'name' && y.p !== 'kind').map((y) => h('div', {}, y.p === 'says' ? null : h('p', { class: 'meta' }, cap(w.label(y.p))), h('p', { class: 'says' }, told(y.o, y.p)))))),
        says.length === 0 ? h('p', { class: 'note' }, unread.length > 0 ? 'What was written there could not be read as something said. It is below, with what to do.' : 'The book says just what the world says already.') : null,
        h('ul', { class: 'list' }, ...old1.map((x) => { const was = x.was === undefined ? undefined : view.fact(x.was); return h('li', {}, h('p', { class: 'meta' }, `${name(x.s)}, ${w.label(x.p)}`), was ? h('p', { class: 'loss says struck' }, told(was.o, x.p, x.o)) : null, h('p', { class: 'gain says' }, told(x.o, x.p, was?.o), x.t || x.in !== undefined ? h('span', { class: 'meta' }, ` ${[x.t ? w.years(x.t).trim() : '', x.in === undefined ? '' : w.scope(x.in)].filter(Boolean).join(', ')}`) : null)); })),
        left > 0 ? h('details', { class: 'part', open: true }, h('summary', {}, `${cap(many(left, 'thing'))} that could not be taken`), h('ul', { class: 'list' }, ...unread.map((x) => h('li', { class: 'meta' }, x)))) : null,
      ], { foot: [says.length > 0 ? ui.button(says.length === 1 ? 'Let it stand' : 'Let them stand', async () => {
        await signed(app);
        const old = (k: string | undefined): Fact | undefined => (k === undefined ? undefined : view.fact(k)), to = says.some((x) => old(x.was)?.axiom) ? plv.mine(u).u : u;
        const ops = says.map((x): Op => { const was = old(x.was); return { op: 'say', s: x.s, p: x.p, o: x.p === 'kind' ? kinds.get(x.s) ?? x.o : x.o, ...(x.t ? { t: x.t } : {}), ...(x.in === undefined ? {} : { in: x.in }), ...(x.m === undefined ? {} : { m: x.m }), ...(was ? { over: was.dots.slice(0, LIMITS.over), ...(was.axiom ? { axiom: true as const, ratify: to } : {}) } : {}) }; });
        ui.closeSheet(); landed(app, plv.say(to, ops, { note: `The book was given back with ${news}.` }), `${cap(news)} taken in.`);
      }, { kind: 'main' }) : null, ui.button('Look at the text again', () => { give0(t.value); }, { kind: 'quiet' })] });
    };
    const give0 = (text: string): void => { give(); const x = document.querySelector<HTMLTextAreaElement>('.sheet textarea.raw'); if (x) x.value = text; };
    ui.sheet('Give it back', [h('p', { class: 'note' }, 'Paste the book you took to change, with what you wrote in it. You see every change before any of it is so.'), boxed('The book', undefined, t), file],
      { writes: under('Give it back', app.u), foot: [ui.button('See what changed', read, { kind: 'main' }), ui.button('Choose the file', () => { file.click(); }, { kind: 'quiet' })] });
  };

  // ── figures ───────────────────────────────────────────────────────────────────────────

  /** As wide as the column is, so that a letter in a figure is as large as it says. */
  const W = (): number => Math.max(280, page.querySelector('.leaf')?.clientWidth || 358);
  const plate = (w: number, height: number, label: string, ...kids: Child[]): SVGSVGElement => svg('svg', { class: 'fig', viewBox: `0 0 ${w} ${round(height)}`, role: 'group', 'aria-label': label }, ...kids);
  const tap = (id: Id, label: string, ...kids: Child[]): SVGElement => svg('g', { class: 'tap', role: 'link', tabindex: '0', 'aria-label': label, onclick: () => entryAt(id), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') entryAt(id); } }, ...kids);
  const wide1 = (s: string, size = 15.5): number => s.length * size * 0.47;

  /** A family from its eldest down, a line to a person, as a pedigree is written. */
  const family = (id: Id): HTMLElement | null => {
    const u = app.u, w = words(), world = plv.world(u), kin = (x: Id): ReturnType<typeof plv.kin> => plv.kin(u, x);
    const climb = (x: Id, met: ReadonlySet<Id>): readonly Id[] => { const ways = kin(x).parents.filter((p) => !met.has(p)).map((p) => climb(p, new Set([...met, p]))); return [...(ways.sort((a, b) => b.length - a.length)[0] ?? []), x]; };
    const eldest = climb(id, new Set([id]))[0] ?? id, rows: { readonly id: Id; readonly deep: number; readonly from: number; readonly beside: string }[] = [], met = new Set<Id>();
    const span = (x: Id): string => { const b1 = world.get(x, 'born'), d = world.get(x, 'died'); return typeof b1 === 'number' ? (typeof d === 'number' ? `${b1} to ${d}` : `born ${b1}`) : typeof d === 'number' ? `died ${d}` : ''; };
    const down = (x: Id, deep: number, from: number): void => {
      if (met.has(x) || rows.length >= 40 || deep > 6) return; met.add(x);
      const k = kin(x), wed = k.wed.map((m) => `wed ${w.name(m.id)}${m.from === undefined ? '' : m.to === undefined ? ` in ${m.from}` : `, ${m.from} to ${m.to}`}`), others = uniq(k.children.flatMap((c) => [...kin(c).parents])).filter((p) => p !== x && !k.wed.some((m) => m.id === p));
      const at = rows.push({ id: x, deep, from, beside: [span(x), ...wed, ...(others.length > 0 ? [`with ${listed(others.map((p) => w.name(p)))}`] : [])].filter(Boolean).join('; ') }) - 1;
      for (const c of k.children) down(c, deep + 1, at);
    };
    down(eldest, 0, -1);
    if (rows.length < 2 && kin(id).wed.length === 0) return null;
    const width = W(), step = Math.min(30, Math.floor((width - 200) / 6)), tall = 48, x = (d: number): number => 7 + d * step, y = (i: number): number => i * tall + 18;
    return h('figure', {}, plate(width, rows.length * tall + 6, `The family of ${w.name(id)}`,
      // Each line leaves its parent and bends in to the child, so that a long family still reads as one stroke for each.
      ...rows.flatMap((r, i) => (r.from < 0 ? [] : [svg('path', { class: 'h', d: `M${x(r.deep - 1)} ${y(r.from) + 7}V${y(i) - 15}Q${x(r.deep - 1)} ${y(i) - 5} ${x(r.deep) - 7} ${y(i) - 5}` })])),
      ...rows.map((r, i) => tap(r.id, `${w.name(r.id)}, ${r.beside}`, svg('rect', { x: x(r.deep) - 6, y: y(i) - 20, width: Math.max(40, width - x(r.deep)), height: tall - 2, fill: 'transparent' }), svg('circle', { cx: x(r.deep), cy: y(i) - 5, r: r.id === id ? 4 : 2.6, fill: r.id === id ? 'var(--ink)' : 'var(--ground)', stroke: 'var(--ink)', 'stroke-width': 1 }),
        svg('text', { x: x(r.deep) + 13, y: y(i), class: r.id === id ? 'me' : '' }, cap(w.name(r.id))), svg('text', { x: x(r.deep) + 13, y: y(i) + 17, class: 's' }, cut(r.beside, Math.floor((width - x(r.deep) - 13) / 6))))),
    ));
  };

  /** Who ruled, against the years: a stroke for each, and the years when nobody did. */
  const reigns = (id: Id): HTMLElement | null => {
    const u = app.u, w = words(), rs = plv.kin(u, id).reigns; if (rs.length === 0) return null;
    const now1 = plv.world(u).year, from = Math.min(...rs.map((r) => r.from)), to = Math.max(now1, ...rs.map((r) => r.to ?? r.from)) + (rs.some((r) => r.to === null) ? 0 : 1), width = W(), x = (n: number): number => round(4 + ((n - from) / Math.max(1, to - from)) * (width - 8)), tall = 46, all = to - from, tick = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((t) => all / t <= 5) ?? 1000, high = rs.length * tall + 8;
    const ticks = [...Array(Math.floor(to / tick) - Math.ceil(from / tick) + 1).keys()].map((i) => (Math.ceil(from / tick) + i) * tick);
    return h('figure', {}, plate(width, high + 22, `Who has ruled ${w.name(id)}`,
      ...ticks.flatMap((t) => [svg('path', { class: 'f', d: `M${x(t)} 0V${high}` }), svg('text', { class: 's', x: Math.max(14, Math.min(width - 14, x(t))), y: high + 17, 'text-anchor': 'middle' }, String(t))]),
      ...rs.map((r, i) => {
        const a = x(r.from), b1 = Math.max(a + 3, x(r.to ?? to)), y = i * tall + 34, name = r.who === null ? `nobody, for ${many((r.to ?? to) - r.from, 'year')}` : cap(w.name(r.who)), years = r.who === null ? '' : `${r.from} to ${r.to ?? 'now'}`, room = wide1(name) + wide1(years, 13) + 14, end = a + room > width, body = [
          svg('text', { class: r.who === null ? 's i halo' : 'halo', x: end ? b1 : a, y: y - 10, 'text-anchor': end ? 'end' : 'start' }, name, r.who === null ? null : svg('tspan', { class: 's', dx: 9 }, years)),
          r.who === null ? svg('path', { class: 'h', d: `M${a} ${y - 4}V${y + 4}M${b1} ${y - 4}V${y + 4}M${a} ${y}H${b1}` })
            // A stroke of the pen: it comes in thin, swells and is lifted off.
            : svg('path', { d: `M${a} ${y}Q${round(a + (b1 - a) * 0.12)} ${y - 3.4} ${round((a + b1) / 2)} ${y - 2.8}T${b1} ${r.to === null ? y - 2.2 : y}${r.to === null ? `V${y + 2}` : ''}Q${round(a + (b1 - a) * 0.8)} ${y + 3} ${round((a + b1) / 2)} ${y + 2.6}T${a} ${y}Z`, fill: 'var(--ink)', opacity: r.over ? 0.55 : 0.88 })];
        return r.who === null ? svg('g', {}, ...body) : tap(r.who, `${name}, ${years}`, svg('rect', { x: 0, y: y - 28, width, height: tall - 2, fill: 'transparent' }), ...body);
      })), rs.some((r) => r.over) ? h('figcaption', {}, 'Where two strokes stand over the same years, two are said to have ruled at once.') : null);
  };

  interface Mark { readonly x: number; readonly y: number; readonly text: string; readonly id: Id; readonly kind: string; readonly here?: boolean; /** Half its width and half its height, for what is more than a point. */ readonly half?: readonly [number, number] }
  /** Sets names beside their marks where nothing is in the way yet: right, left, below, above. One that fits nowhere is left out unless it must be there. */
  const lettering = (marks1: readonly Mark[], w: number, high: number, size: number, must: boolean): { readonly m: Mark; readonly x: number; readonly y: number; readonly anchor: string }[] => {
    const taken = marks1.map((m) => { const [a, b1] = m.half ?? [5, 5]; return [m.x - a, m.y - b1, m.x + a, m.y + b1] as readonly number[]; }), out: { m: Mark; x: number; y: number; anchor: string }[] = [], free = (b1: readonly number[]): boolean => b1[0]! > 4 && b1[1]! > 4 && b1[2]! < w - 4 && b1[3]! < high - 4 && !taken.some((t) => t[0]! < b1[2]! && b1[0]! < t[2]! && t[1]! < b1[3]! && b1[1]! < t[3]!);
    for (const m of marks1) {
      const l = wide1(m.text, size), tries = ([[(m.half?.[0] ?? 5) + 5, size * 0.34, 'start'], [-(m.half?.[0] ?? 5) - 5, size * 0.34, 'end'], [0, size + (m.half?.[1] ?? 5) + 3, 'middle'], [0, -(m.half?.[1] ?? 5) - 6, 'middle']] as const).map(([dx, dy, anchor]) => { const x = m.x + dx, y = m.y + dy, a = anchor === 'start' ? x : anchor === 'end' ? x - l : x - l / 2; return { x, y, anchor, box: [a - 2, y - size * 0.85, a + l + 2, y + size * 0.3] as const }; });
      const t = tries.find((q) => free(q.box)) ?? (must ? tries.find((q) => q.box[0] > 0 && q.box[2] < w) ?? tries[2]! : undefined);
      if (t) { taken.push(t.box); out.push({ m, x: round(t.x), y: round(t.y), anchor: t.anchor }); }
    }
    return out;
  };
  /** A region from above: what is said to lie in it, by the mile, and the ways between. */
  const map = (region: Id): HTMLElement | null => {
    const u = app.u, w = words(), world = plv.world(u), at = new Map<Id, readonly [number, number]>(), unplaced: Id[] = [];
    for (const id of uniq([...world.kind('place'), ...world.kind('region')])) { const inn = world.get(id, 'within'), o = world.get(id, 'lies'); if (!isRef(inn) || inn.ref !== region) continue; if (Array.isArray(o) && typeof o[0] === 'number' && typeof o[1] === 'number') at.set(id, [o[0], o[1]]); else unplaced.push(id); }
    if (at.size === 0) return null;
    const width = W(), xs = [...at.values()].map((p) => p[0]), zs = [...at.values()].map((p) => p[1]), wideMiles = Math.max(...xs) - Math.min(...xs), highMiles = Math.max(...zs) - Math.min(...zs), pad = 58, scale = Math.min((width - pad * 2) / Math.max(wideMiles, 0.5), 330 / Math.max(highMiles, 0.5), 200), high = Math.max(170, highMiles * scale + pad * 1.9), mx = (Math.max(...xs) + Math.min(...xs)) / 2, mz = (Math.max(...zs) + Math.min(...zs)) / 2;
    const X = (n: number): number => round(width / 2 + (n - mx) * scale), Y = (n: number): number => round(high / 2 + (n - mz) * scale), bar = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].filter((n) => n * scale <= width * 0.3).pop() ?? 0.1;
    const marks1 = [...at].map(([id, [x, z]]): Mark => ({ id, x: X(x), y: Y(z), text: cap(w.name(id).replace(/^the /i, '')), kind: world.text(id, 'kind'), here: id === app.place })), places = marks1.filter((m) => m.kind === 'place');
    const ways = new Set<string>(), roads = [...at.keys()].flatMap((id) => world.all(id, 'leads').flatMap((v) => { const f = fieldsOf(v), to = f['to'], b1 = isRef(to) ? at.get(to.ref) : undefined, a = at.get(id)!; if (!isRef(to) || !b1) return []; const k = [id, to.ref].sort().join(' '); if (ways.has(k)) return []; ways.add(k); const x0 = X(a[0]), y0 = Y(a[1]), x1 = X(b1[0]), y1 = Y(b1[1]), far = Math.hypot(x1 - x0, y1 - y0) || 1, bend = (k.length % 2 ? 1 : -1) * Math.min(20, far * 0.12); return [svg('path', { class: 'h', 'stroke-dasharray': '5 3.5', d: `M${x0} ${y0}Q${round((x0 + x1) / 2 - ((y1 - y0) / far) * bend)} ${round((y0 + y1) / 2 + ((x1 - x0) / far) * bend)} ${x1} ${y1}` })]; }));
    const edge: SVGElement[] = [];
    for (let n = Math.ceil((mx - width / 2 / scale) / bar); X(n * bar) < width - 5; n++) if (X(n * bar) > 5) edge.push(svg('path', { class: 'h', d: `M${X(n * bar)} 1v4M${X(n * bar)} ${high - 5}v4` }));
    for (let n = Math.ceil((mz - high / 2 / scale) / bar); Y(n * bar) < high - 5; n++) if (Y(n * bar) > 5) edge.push(svg('path', { class: 'h', d: `M1 ${Y(n * bar)}h4M${width - 5} ${Y(n * bar)}h4` }));
    const letters = lettering([...places, ...marks1.filter((m) => m.kind !== 'place')], width, high - 26, 15.5, true);
    return h('figure', {}, plate(width, high, `A map of ${w.name(region)}`,
      svg('rect', { class: 'h', x: 0.5, y: 0.5, width: width - 1, height: high - 1 }), svg('rect', { class: 'f', x: 5.5, y: 5.5, width: width - 11, height: high - 11 }), ...edge, ...roads,
      svg('path', { class: 'k', d: `M${width - 24} 44V20m-4 7l4 -8l4 8` }), svg('text', { class: 's', x: width - 24, y: 57, 'text-anchor': 'middle' }, 'N'),
      svg('path', { class: 'k', d: `M18 ${high - 21}v5h${round(bar * scale)}v-5` }), svg('text', { class: 's', x: 18 + round(bar * scale) + 8, y: high - 14 }, bar === 1 ? 'a mile' : bar < 1 ? `${bar === 0.5 ? 'half' : bar === 0.25 ? 'a quarter of' : 'a tenth of'} a mile` : `${bar} miles`),
      ...letters.map(({ m, x, y, anchor }) => tap(m.id, m.text, svg('circle', { cx: m.x, cy: m.y, r: 22, fill: 'transparent' }), ...(m.kind === 'place' ? [svg('circle', { cx: m.x, cy: m.y, r: 3.6, fill: 'var(--ground)', stroke: 'var(--ink)', 'stroke-width': 1.2 }), m.here ? svg('circle', { cx: m.x, cy: m.y, r: 1.5, fill: 'var(--ink)' }) : null, svg('text', { class: 'halo', x, y, 'text-anchor': anchor }, m.text)] : [svg('text', { class: 'r halo', x: m.x, y: m.y + 4, 'text-anchor': 'middle' }, m.text)])))),
    unplaced.length > 0 ? h('figcaption', {}, 'Nobody has said where these lie: ', ...unplaced.slice(0, 8).flatMap((id, i) => [i > 0 ? ', ' : '', link(id, w.name(id))]), '.') : null);
  };
  /** A place from above, as it was surveyed: its land in contours, its water ruled across, and what stands there. */
  const plan = (place: Place): HTMLElement => {
    const w = words(), g = place.ground, width = W(), high = Math.round(width * 0.94), step = Math.max(1, Math.round(g.n / 80)), n = Math.floor(g.n / step), k = width / n, side = g.n * g.cell, at = (mm: number): number => (mm / side + 0.5) * width, off = (width - high) / 2, H = (i: number, j: number): number => g.base[Math.min(g.n - 1, j * step) * g.n + Math.min(g.n - 1, i * step)] ?? 0;
    let low = Infinity, most = -Infinity; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = H(i, j); if (v < low) low = v; if (v > most) most = v; }
    const wet = most > g.sea && low < g.sea, floor = wet ? g.sea : low, gap = [250, 500, 1000, 2000, 5000].find((x) => (most - floor) / x <= 8) ?? 10_000, d = (level: number): string => {
      let out = '';
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
        const c = [H(i, j) - level, H(i + 1, j) - level, H(i + 1, j + 1) - level, H(i, j + 1) - level] as const, cuts: (readonly [number, number])[] = [], cross = (a: number, b1: number, x0: number, y0: number, x1: number, y1: number): void => { if ((a < 0) === (b1 < 0)) return; const t = a / (a - b1); cuts.push([round((x0 + (x1 - x0) * t) * k), round((y0 + (y1 - y0) * t) * k - off)]); };
        cross(c[0], c[1], i, j, i + 1, j); cross(c[1], c[2], i + 1, j, i + 1, j + 1); cross(c[2], c[3], i + 1, j + 1, i, j + 1); cross(c[3], c[0], i, j + 1, i, j);
        for (let q = 0; q + 1 < cuts.length; q += 2) out += `M${cuts[q]!.join(' ')}L${cuts[q + 1]!.join(' ')}`;
      }
      return out;
    };
    const levels: SVGElement[] = []; for (let l = Math.floor(floor / gap) * gap + gap; l < most; l += gap) levels.push(svg('path', { class: 'f', d: d(l) }));
    let water = ''; if (wet) for (let j = 1; j < n; j += 2) for (let i = 0; i < n; i++) if (H(i, j) < g.sea) { const from = i; while (i < n && H(i, j) < g.sea) i++; water += `M${round(from * k)} ${round(j * k - off)}H${round(i * k)}`; }
    const solid = place.sites.filter((s) => !s.side?.out && !['none'].includes(FORMS.find((f) => f.name === s.form)?.foot ?? 'none')), foot = (s: Place['sites'][number]): SVGElement => {
      const x = at(s.at[0]), y = at(s.at[2]) - off, rw = Math.max(2, (s.size[0] / side) * width), rd = Math.max(2, (s.size[2] / side) * width), f = FORMS.find((q) => q.name === s.form), grown = f?.group === 'grown';
      return f?.foot === 'round' ? svg('ellipse', { cx: round(x), cy: round(y), rx: round(rw / 2), ry: round(rd / 2), fill: grown ? 'none' : 'var(--ink)', class: grown ? 'h' : '', opacity: 0.8 }) : f?.foot === 'ring' ? svg('ellipse', { class: 'k', cx: round(x), cy: round(y), rx: round(rw / 2), ry: round(rd / 2) }) : svg('rect', { x: round(x - rw / 2), y: round(y - rd / 2), width: round(rw), height: round(rd), transform: `rotate(${round((s.turn / 1024) * 360)} ${round(x)} ${round(y)})`, ...(f?.foot === 'deck' ? { class: 'k', style: 'fill:var(--ground)' } : { fill: 'var(--ink)', opacity: 0.8 }) });
    };
    const seen1 = new Set<Id>(), marks1 = [...solid].sort((a, b) => b.size[0] * b.size[2] * b.size[1] - a.size[0] * a.size[2] * a.size[1]).filter((s) => !seen1.has(s.id) && !!seen1.add(s.id)).slice(0, 40).map((s): Mark => { const a = (s.turn / 512) * Math.PI, c = Math.abs(Math.cos(a)), z = Math.abs(Math.sin(a)), rw = (s.size[0] / side / 2) * width, rd = (s.size[2] / side / 2) * width; return { id: s.id, x: at(s.at[0]), y: at(s.at[2]) - off, text: setType(cap(w.name(s.id).replace(/^the /i, ''))), kind: 'site', half: [Math.max(3, rw * c + rd * z), Math.max(3, rw * z + rd * c)] }; }).filter((m) => m.y > 8 && m.y < high - 30 && m.text.length < 26), names = lettering(marks1, width, high - 26, 13, false).slice(0, 12);
    const ten = (10_000 / side) * width;
    return h('figure', {}, plate(width, high, `${w.name(place.id)}, from above`,
      svg('clipPath', { id: 'neat' }, svg('rect', { x: 6, y: 6, width: width - 12, height: high - 12 })),
      svg('g', { 'clip-path': 'url(#neat)' }, svg('path', { class: 'f', d: water }), ...levels, wet ? svg('path', { class: 'k', d: d(g.sea) }) : null,
        ...place.paths.map((p) => svg('path', { class: 'h', 'stroke-dasharray': '4 3', d: p.points.map(([i, j], q) => `${q ? 'L' : 'M'}${round(((i + 0.5) / g.n) * width)} ${round(((j + 0.5) / g.n) * width - off)}`).join('') })), ...solid.map(foot)),
      svg('rect', { class: 'h', x: 0.5, y: 0.5, width: width - 1, height: high - 1 }), svg('rect', { class: 'f', x: 5.5, y: 5.5, width: width - 11, height: high - 11 }),
      ...names.map(({ m, x, y, anchor }) => tap(m.id, m.text, svg('rect', { x: anchor === 'end' ? x - wide1(m.text, 13) : anchor === 'middle' ? x - wide1(m.text, 13) / 2 : x, y: y - 22, width: wide1(m.text, 13), height: 36, fill: 'transparent' }), svg('text', { class: 's halo', style: 'fill:var(--ink)', x, y, 'text-anchor': anchor }, m.text))),
      svg('path', { class: 'k', d: `M${width - 22} 42V18m-4 7l4 -8l4 8` }), svg('text', { class: 's halo', x: width - 22, y: 55, 'text-anchor': 'middle' }, 'N'),
      svg('rect', { x: 11, y: high - 32, width: ten + 82, height: 21, fill: 'var(--ground)' }), svg('path', { class: 'k', d: `M17 ${high - 22}v5h${round(ten)}v-5` }), svg('text', { class: 's', x: 25 + ten, y: high - 15 }, 'ten metres')));
  };
  /** Where a word came from, and what came of it. */
  const descent = (id: Id): HTMLElement | null => {
    const u = app.u, w = words(), world = plv.world(u), up: Id[] = [id], tongue = (x: Id): string => { const t = world.get(x, 'of-tongue'); return isRef(t) ? w.name(t.ref) : ''; };
    for (let r = world.get(id, 'root'); isRef(r) && !up.includes(r.ref); r = world.get(r.ref, 'root')) up.unshift(r.ref);
    const down = plv.view(u).to(id).filter((f) => f.p === 'root' && f.m === 'Asserted').map((f) => f.s);
    if (up.length + down.length < 2) return null;
    const one = (x: Id): Child[] => [x === id ? h('em', {}, w.name(x)) : link(x, w.name(x)), tongue(x) ? ` (${tongue(x)})` : ''];
    return h('p', { class: 'text' }, ...up.flatMap((x, i) => [i > 0 ? ' → ' : '', ...one(x)]), ...(down.length > 0 ? [' → ', ...down.flatMap((x, i) => [i > 0 ? ', ' : '', ...one(x)])] : []));
  };
  /** Makes a word in a tongue, by its own sounds: the same sense always comes out the same. */
  const coining = (tongue: Id): HTMLElement | null => {
    try { plv.coin(app.u, tongue, 'word'); } catch { return null; }
    const sense = h('input', { type: 'text', autocomplete: 'off' }), out = h('p', { class: 'said', 'aria-live': 'polite' }), keep = h('div', {}); let kind: 'word' | 'person' | 'place' = 'word';
    const draw1 = (): void => {
      const t = sense.value.trim(); keep.replaceChildren(); out.textContent = ''; if (t === '') return;
      const made = plv.coin(app.u, tongue, t, kind); out.textContent = made;
      keep.append(ui.button(kind === 'word' ? 'Write it in the book' : `Begin ${an(kind)} called ${made}`, () => { if (kind !== 'word') { begin([kind], { name: made }); return undefined; } return write(`${cap(made)} is a word now.`, () => (u) => plv.add(u, { kind: 'word', name: made, more: [['of-tongue', { ref: tongue }], ['sense', t]] })); }));
    };
    sense.addEventListener('input', draw1);
    return h('section', { class: 'aside' }, h('h3', { class: 'sc' }, 'Ask it for a word'), boxed('What should it mean?', undefined, sense), h('div', { class: 'row' }, ...(['word', 'person', 'place'] as const).map((k) => h('label', { class: 'row' }, h('input', { type: 'radio', name: 'coin', checked: k === kind, onchange: () => { kind = k; draw1(); } }), k === 'word' ? 'a word' : `a name for ${an(k)}`))), out, keep);
  };

  // ── the leaves ────────────────────────────────────────────────────────────────────────

  const telledAs = (id: Id): string => { const s = words().scope(id); return /^in /i.test(s) ? `As it is ${s}` : `As ${words().name(id)} ${/s$/.test(words().name(id)) && !/^the .*ss$/i.test(words().name(id)) ? 'have' : 'has'} it`; };
  const tellings = (): void => {
    const all = plv.tellings(app.u), view = plv.view(app.u), n = (id: Id): number => view.facts.filter((f) => f.in === id).length;
    const set = (id: Id | undefined): void => { telling = id; ui.closeSheet(); draw(); };
    ui.sheet('Whose telling?', [h('p', { class: 'note' }, 'The same world, as somebody in it would write it down. Where they say nothing of their own, it is as it is.'),
      h('div', {}, h('button', { type: 'button', class: 'question', 'aria-pressed': telling === undefined ? 'true' : 'false', onclick: () => set(undefined) }, 'As it is', h('small', {}, 'Everybody\'s, with what each says otherwise beside it')), ...all.map((t) => h('button', { type: 'button', class: 'question', 'aria-pressed': telling === t.id ? 'true' : 'false', onclick: () => set(t.id) }, telledAs(t.id), h('small', {}, `${cap(many(n(t.id), 'thing'))} told otherwise, or only here`))))]);
  };
  const telledLine = (): HTMLElement | null => {
    if (telling === undefined) return null;
    return h('p', { class: 'telling' }, telledAs(telling), '. ', h('button', { type: 'button', onclick: () => { telling = undefined; draw(); } }, 'Read it as it is'), ' or ', h('button', { type: 'button', onclick: tellings }, 'as someone else has it'), '.');
  };
  const chapterOf = (id: Id): CodexChapter | undefined => book().find((c) => c.entries.some((e) => e.id === id && id !== WORLD));
  /** What a young world has to have before anybody can walk in it, and then who it is hard for. */
  const wanting = (): readonly { readonly says: string; readonly small: string; readonly run: () => void }[] => {
    const u = app.u, world = plv.world(u), w = words(), places = world.kind('place'), people = world.kind('person'), idle1 = people.find((id) => world.all(id, 'wants').length === 0), out: { says: string; small: string; run: () => void }[] = [];
    if (places.length === 0) out.push({ says: 'There is nowhere to stand yet.', small: 'Begin a place', run: () => begin(['place']) });
    if (people.length === 0) out.push({ says: 'Nobody lives here. Whom is this world hardest for?', small: 'Begin a person', run: () => begin(['person']) });
    if (idle1 !== undefined && people.length < 4) out.push({ says: `What does ${w.name(idle1)} want badly enough to be unreasonable about?`, small: 'Say what they want', run: () => edit(idle1, 'wants') });
    if (places.length > 0 && people.length > 0 && world.kind('site').length + world.kind('thing').length === 0) out.push({ says: `Nothing stands in ${w.name(places[0]!)} yet but whoever is there.`, small: 'Begin something that stands or lies there', run: () => begin(['site', 'thing']) });
    if (places.length > 0 && people.length > 0 && world.kind('event').length === 0 && out.length < 3) out.push({ says: 'Nothing has happened here yet.', small: 'Begin an event', run: () => begin(['event']) });
    if (world.get(WORLD, 'question') === undefined) out.push({ says: 'What does this world keep asking?', small: 'Say it', run: () => edit(WORLD, 'question') });
    return out;
  };
  const asking = (o: Opening): void => {
    const u = app.u, as = plv.acts(u, { opening: o.id }).filter((a) => a.act !== 'say' || a.how !== undefined || (a.on?.startsWith('?') && !of)), entry = o.about !== WORLD && plv.view(u).of(o.about).length > 0, w = words(), of = o.asks && 'p' in o.asks ? o.asks : null;
    ui.sheet('What is open', [h('p', { class: 'said' }, setType(o.says)),
      h('div', { class: 'acts' }, of ? ui.button('Say it', () => edit(of.s, of.p), { kind: 'main' }) : null, o.kind === 'promise' ? ui.button(`Say what ${w.name(o.about)} is`, () => { const c = CHAPTERS.find((x) => x.id === o.chapter); begin(c && c.kinds.length > 0 ? c.kinds : ['person', 'place', 'thing', 'event'], { id: o.about, name: cap(w.name(o.about)) }); }, { kind: 'main' }) : null,
        entry ? ui.button(`Write of ${w.name(o.about)}`, () => ask(o.about)) : null, entry ? ui.button(`Read of ${w.name(o.about)}`, () => entryAt(o.about), { kind: 'quiet' }) : null, o.kind === 'promise' || of ? null : ui.button('Begin something that answers it', beginAny, { kind: 'quiet' })),
      as.length > 0 ? h('ul', { class: 'list' }, ...as.map((a) => actLine(app, a))) : null]);
  };
  const askRow = (says: string, small: string, run: () => void): HTMLElement => h('li', {}, h('p', { class: 'sc' }, small), h('p', { class: 'text' }, h('span', { class: 'claim', role: 'button', tabindex: '0', onclick: run, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } } }, setType(says))));
  const KIND: Readonly<Record<Opening['kind'], string>> = { 'paradox': 'Two accounts', 'promise': 'Spoken of, never told', 'orphan': 'Nobody mentions it', 'silent-chapter': 'Not written of', 'one-voice': 'One voice for it', 'loose-end': 'A loose end', 'consequence': 'What follows?', 'crossover': 'Are they one?', 'custom': 'Is it a custom?' };

  const front = (): HTMLElement[] => {
    const u = app.u, c = plv.card(u), chapters = book(), premise = chapters[0]?.entries.find((e) => e.id === WORLD), asks = plv.openings(u), want = wanting(), years = plv.timeline(u), inversion = c.inversion || c.why, places = blind === null ? plv.acts(u).filter((a) => a.act === 'walk' && a.on !== undefined) : [], own = plv.cards().some((x) => x.mine && x.how === 'root'), rest = premise?.body.filter((s) => !s.facts.some((k) => plv.view(u).fact(k)?.p === 'inversion')) ?? [], young = want.length > 0 && plv.view(u).facts.length < 60, first = places.find((a) => a.on === app.place) ?? places[0];
    const todo = young ? [h('h3', { class: 'sc' }, 'What it still wants'), h('ul', { class: 'list asks' }, ...want.slice(0, 4).map((x) => askRow(x.says, x.small, x.run)))] : [];
    return [
      ...(telling === undefined ? [] : [telledLine()!]),
      blind === null ? null : h('p', { class: 'telling' }, blind),
      h('p', { class: 'sc' }, c.how === 'root' ? (c.mine ? 'A world you keep' : 'A world') : c.how === 'fork' ? `A branch of ${listed(c.from.map((x) => plv.store.charters.has(x) ? plv.title(x) : 'something not met here'))}` : `Two made one: ${listed(c.from.map((x) => plv.store.charters.has(x) ? plv.title(x) : 'something not met here'))}`),
      h('h1', {}, c.name), inversion ? h('p', { class: 'lede' }, ui.claim(setType(inversion), () => { const f = plv.view(u).of(WORLD, 'inversion')[0]; if (f) why({ text: inversion, facts: [f.k] }, WORLD); })) : h('p', { class: 'lede' }, 'Nobody has said yet what is otherwise here.'),
      c.how !== 'root' && c.why && c.why !== inversion ? h('p', { class: 'text', style: 'margin-top:12px' }, c.why) : null,
      premise?.lead || rest.length > 0 ? h('div', { class: 'rule', 'aria-hidden': 'true' }, '∗∗∗') : null,
      premise ? account(premise, true) : null, ...prose(rest, WORLD), ...(premise ? folds(premise, premise.later) : []),
      ...(todo.length > 0 ? [h('div', { class: 'aside' }, ...todo)] : []),
      h('div', { class: 'row', style: 'margin-top:18px' }, first ? ui.button(first.label, () => app.act(first), { kind: young ? 'main' : 'plain' }) : null, own ? null : ui.button('Begin a world of your own', found), plv.tellings(u).length > 0 && telling === undefined ? ui.button('Read it as someone else tells it', tellings, { kind: 'quiet' }) : null, ui.button('Say something of this world', () => ask(WORLD), { kind: 'quiet' })),
      h('h2', {}, 'Contents'),
      h('nav', { class: 'toc', 'aria-label': 'Contents' }, ...chapters.filter((x) => x.id !== 'premise').map((x) => h('button', { type: 'button', onclick: () => go({ at: 'chapter', id: x.id }) }, h('span', { class: 'sc' }, (ROMAN[chapters.indexOf(x) - 1] ?? '').toLowerCase()), h('span', { class: x.entries.length > 0 ? 't' : 't bare' }, x.title), x.id === 'physics' ? h('span') : h('i'), h('span', { class: 'n' }, x.id === 'physics' ? '' : x.entries.length > 0 ? String(x.entries.filter((e) => !e.bare).length || x.entries.length) : 'unwritten'))),
        years.length > 0 ? h('button', { type: 'button', onclick: () => go({ at: 'years' }) }, h('span'), h('span', { class: 't' }, 'The years'), h('i'), h('span', { class: 'n' }, `${years[0]!.year} to ${years[years.length - 1]!.year}`)) : null,
        asks.length + want.length > 0 ? h('button', { type: 'button', onclick: () => go({ at: 'asks' }) }, h('span'), h('span', { class: 't' }, 'Unsettled'), h('i'), h('span', { class: 'n' }, String(asks.length + (young ? want.length : 0)))) : null,
        named().all.length > 0 ? h('button', { type: 'button', onclick: () => go({ at: 'index' }) }, h('span'), h('span', { class: 't' }, 'Index'), h('i'), h('span', { class: 'n' }, String(named().all.length))) : null),
      h('div', { class: 'row', style: 'margin-top:26px' }, ui.button('Add an entry', beginAny), ui.button('Take the book', take, { kind: 'quiet' }), ui.button('Give it back', give, { kind: 'quiet' })),
      h('div', { class: 'aside row' }, own ? ui.button('Begin a world', found, { kind: 'quiet' }) : null, plv.cards().length > 1 ? ui.button('Read another universe', shelf, { kind: 'quiet' }) : null),
    ].filter((x): x is HTMLElement => x !== null);
  };
  /** Whether two keepers here go by one name, so that only their keys tell them apart. */
  const alike = (name: string, key1: Pubkey): boolean => plv.cards().some((c) => c.keepers.some((k) => k.name === name && k.key !== key1));
  const shelf = (): void => {
    ui.sheet('Every universe here', [h('div', {}, ...plv.cards().map((c) => h('button', { type: 'button', class: 'question', 'aria-current': c.u === app.u ? 'true' : undefined, onclick: () => { telling = undefined; past.length = 0; ui.closeSheet(); app.read(c.u); } }, c.name, h('small', {}, c.mine ? 'Yours. ' : `Kept by ${listed(c.keepers.map((k) => (alike(k.name, k.key) ? `${k.name} ${plv.who(k.key).mark}` : k.name)))}. `, cut(c.how === 'root' ? c.inversion : c.why, 130)))))], { foot: [ui.button('Begin a world', found)] });
  };

  /** An entry as it stands in its chapter. */
  const inChapter = (e: Entry, first: boolean, only?: readonly Sentence[], more = ''): HTMLElement => {
    const { body, later } = reached(e);
    return h('article', {}, h('header', {}, h('h2', {}, h('button', { type: 'button', onclick: () => entryAt(e.id) }, setType(cap(e.name)))), kindOf(e) && !e.denied ? h('span', { class: 'sc' }, kindOf(e)) : null), account(e, first), ...prose(only ? body.filter((s) => only.includes(s)) : body, e.id), more === '' ? null : h('p', { class: 'text' }, more), ...(e.kind === 'thread' && later.length > 0 ? folds(e, later).slice(0, 1) : []));
  };
  /** What nobody has written a word of: something to know of, at the end of a chapter, and not somewhere to be taken. */
  const alsoHere = (es: readonly Entry[], before = 'Also here: '): HTMLElement | null => {
    if (es.length === 0) return null;
    const by = new Map<string, Entry[]>(); for (const e of es) { const l = by.get(e.name); if (l) l.push(e); else by.set(e.name, [e]); }
    return h('p', { class: 'text also' }, before, ...[...by].flatMap(([name, l], i) => [i === 0 ? '' : ', ', link(l[0]!.id, name.replace(/^(The|A|An) (?=\S)/, (x) => x.toLowerCase())), ...(l.length > 1 ? [' (and ', ...l.slice(1).flatMap((e, n) => [n > 0 ? ', ' : '', link(e.id, 'another')]), ')'] : [])]), '.');
  };
  const kindOf = (e: Entry): string => { const own = CHAPTER_OF_KIND.get(e.kind), c = CHAPTERS.find((x) => x.id === own); return c && c.kinds.length < 2 ? '' : e.kind; };
  const chapter = (id: string): HTMLElement[] => {
    const all = book(), at = all.findIndex((c) => c.id === id), c = all[at]; if (!c) return front();
    const kinds = CHAPTERS.find((x) => x.id === id)?.kinds ?? [], next = all[at + 1], prev = all[at - 1], told = c.entries.filter((e) => !e.bare && !e.hushed), u = app.u, groups = id === 'things' ? rooms(plv.world(u, telling === undefined ? {} : { through: telling }), plv.view(u), plv.canon(u), told) : [];
    let first = true;
    return [
      telledLine(), h('p', { class: 'sc' }, `Chapter ${(ROMAN[at - 1] ?? '').toLowerCase()}`), h('h1', {}, c.title), h('p', { class: 'lede' }, c.about),
      ...(id === 'physics' ? [...c.entries.flatMap((e) => [...prose(e.body, e.id).map((p, i) => { if (i === 0) p.style.marginTop = '26px'; return p; }), ...folds(e, e.later)]), h('div', { class: 'row', style: 'margin-top:18px' }, ui.button('Turn a dial', () => ask(WORLD), { kind: 'quiet' }))]
        : groups.length > 1 ? groups.flatMap((g) => [h('h2', { class: 'sc' }, g.title), g.note === '' ? null : h('p', { class: 'telling', style: 'text-align:center;border:0;margin:12px 0 0;padding:0' }, g.note), ...g.entries.map((x) => { const y = inChapter(x.entry, first, x.body, x.more); first = false; return y; })])
          : told.map((e) => { const x = inChapter(e, first); first = false; return x; })), alsoHere(c.entries.filter((e) => e.hushed), 'What these say is only found out later: '), alsoHere(c.entries.filter((e) => e.bare)),
      c.entries.length === 0 ? h('p', { class: 'text', style: 'margin-top:26px' }, 'Nothing is written here yet.') : null,
      kinds.length > 0 ? h('div', { class: 'row', style: 'margin-top:30px' }, ui.button(c.entries.length > 0 ? 'Add to this chapter' : `Begin ${an(kinds[0]!)}`, () => begin(kinds)), onDesk(app.u)?.desk.unsaid() && kinds.some(isRule) ? ui.button('Go on with what is on the desk', toDesk, { kind: 'quiet' }) : null) : null,
      turning(prev ? [prev.id === 'premise' ? 'Contents' : prev.title, prev.id === 'premise' ? { at: 'front' } : { at: 'chapter', id: prev.id }] : null, next ? [next.title, { at: 'chapter', id: next.id }] : null),
    ].filter((x): x is HTMLElement => x !== null);
  };
  const turning = (prev: readonly [string, Leaf] | null, next: readonly [string, Leaf] | null): HTMLElement => h('nav', { class: 'turn', 'aria-label': 'Turn the page' }, prev ? h('button', { type: 'button', onclick: () => go(prev[1]) }, h('small', { class: 'sc' }, 'before'), prev[0]) : h('span'), next ? h('button', { type: 'button', onclick: () => go(next[1]) }, h('small', { class: 'sc' }, 'after'), next[0]) : null);

  /** A story is walked from where it begins. One that has been begun is walked again as if it had not been. */
  const story = (id: Id): HTMLElement | null => {
    const world = plv.world(app.u), first = threads(world).find((t) => t.id === id)?.steps[0], at = idOf(first?.at), place = at === null ? undefined : placeOf(world, at) ?? undefined, begun = app.session?.u === app.u && app.session.perceive().quests.some((q) => q.id === id && q.steps.some((x) => x.done));
    return first && blind === null ? ui.button(begun ? 'Walk it from the beginning' : 'Walk it', () => app.enter(app.u, place, begun ? { fresh: true } : {})) : null;
  };
  const entry = (id: Id): HTMLElement[] => {
    const u = app.u, c = chapterOf(id), i = c?.entries.findIndex((e) => e.id === id) ?? -1, e = c?.entries[i], w = words(), view = plv.view(u);
    if (!c || !e) return [h('p', { class: 'sc' }, 'Spoken of, never told'), h('h1', {}, cap(w.name(id))), h('p', { class: 'text' }, `Somebody has named ${w.name(id)}, and nobody has said yet what it is.`), h('div', { class: 'row', style: 'margin-top:18px' }, ui.button(`Say what ${w.name(id)} is`, () => begin(['person', 'place', 'thing', 'event', 'people', 'text'], { id, name: cap(w.name(id)) }), { kind: 'main' }))];
    const acts = plv.acts(u, { entity: id }), ready = acts.filter((a) => a.act !== 'say' && a.ready && (a.act !== 'walk' || blind === null) && (!e.denied || a.act === 'unsay' || a.act === 'carry')), walk = ready.find((a) => a.act === 'walk'), swear = ready.filter((a) => a.act === 'vouch'), others = ready.filter((a) => a !== walk && !(a.act === 'vouch' && swear.length === 1)), { body, later } = reached(e), standing = view.of(id).filter((f) => f.p !== 'worn' && f.p !== 'vouched'), who = new Set(standing.flatMap((f) => plv.canon(u).get(f.k)?.who ?? [])), part = e.partOf.filter((x) => x !== WORLD).slice(0, 2);
    const region = e.kind === 'region' ? map(id) : null, place = e.kind === 'place' ? h('div', {}) : null, kin = e.kind === 'person' || e.kind === 'creature' ? family(id) : null, rule = reigns(id);
    if (place) setTimeout(() => { if (!place.isConnected) return; try { place.append(plan(plv.place(u, id))); } catch { /* It cannot be stood in yet, so there is nothing to survey. */ } }, 30);
    const near = c.entries.filter((x) => !x.bare || x === e), n0 = near.indexOf(e), prev = near[n0 - 1], next = near[n0 + 1];
    return [
      telledLine(), h('p', { class: 'sc' }, e.denied ? c.title : kindOf(e) || c.title, ...(part.length > 0 ? [' in ', ...part.flatMap((x, n) => [n > 0 ? ', ' : '', link(x, w.name(x))])] : [])), h('h1', {}, setType(cap(e.name))),
      region, account(e, true), e.kind === 'word' ? descent(id) : null, kin, rule, place, ...prose(body, id),
      e.spoken.length > 0 ? h('section', { class: 'aside' }, h('h3', { class: 'sc' }, 'Spoken of elsewhere'), ...prose(e.spoken, id)) : null,
      e.madeOf.length > 0 ? h('section', { class: 'aside' }, h('h3', { class: 'sc' }, 'To be found in it'), h('p', { class: 'text' }, ...e.madeOf.flatMap((x, n) => [n > 0 ? ', ' : '', link(x, w.name(x))]), '.')) : null,
      e.kind === 'tongue' ? coining(id) : null, ...folds(e, later),
      voicesIn(view) > 1 ? h('p', { class: 'aside' }, ui.focus(plv.world(u, telling === undefined ? {} : { through: telling }).focusOf(id), who.size)) : null,
      h('div', { class: 'row', style: 'margin-top:26px' }, isRule(e.kind) ? ui.button('Open it on the desk', () => lay({ id })) : null, e.kind === 'thread' && blind === null ? story(id) : null, ui.button('Write in it', () => ask(id), { kind: isRule(e.kind) ? 'quiet' : 'plain' }), swear.length === 1 ? ui.button(swear[0]!.label, () => carryOut(app, swear[0]!), { kind: 'quiet' }) : null, BODY_KINDS.includes(e.kind) && !e.denied ? ui.button(`What can be done with ${theirsOf(e)}`, () => doneWith(app, id), { kind: 'quiet' }) : null, walk ? ui.button(walk.label, () => app.act(walk), { kind: 'quiet' }) : null, e.kind === 'person' && walk?.on !== undefined ? ui.button(`See it all as ${w.name(id)} does`, () => app.enter(u, walk.on, { through: id }), { kind: 'quiet' }) : null),
      others.length > 0 ? h('details', { class: 'part', style: 'margin-top:14px' }, h('summary', {}, 'Change it, or take it elsewhere'), h('ul', { class: 'list' }, ...others.map((a) => actLine(app, a)))) : null,
      turning(prev ? [cap(prev.name), { at: 'entry', id: prev.id }] : [c.title, { at: 'chapter', id: c.id }], next ? [cap(next.name), { at: 'entry', id: next.id }] : null),
    ].filter((x): x is HTMLElement => x !== null);
  };

  const asksPage = (): HTMLElement[] => {
    const all = plv.openings(app.u), want = wanting();
    return [h('p', { class: 'sc' }, plv.card(app.u).name), h('h1', {}, 'Unsettled'), h('p', { class: 'lede' }, 'What this world leaves open: to be decided, joined up, or begun.'),
      h('ul', { class: 'list asks', style: 'margin-top:26px' }, ...want.map((x) => askRow(x.says, x.small, x.run)), ...all.map((o) => askRow(o.says, KIND[o.kind], () => asking(o)))), h('div', { class: 'row', style: 'margin-top:26px' }, ui.button('Add an entry', beginAny))];
  };
  const indexPage = (): HTMLElement[] => {
    const all = named().all, out = h('div', {}), find = h('input', { type: 'search', autocomplete: 'off', 'aria-label': 'Find a name' }), draw1 = (): void => {
      const t = find.value.trim(), k0 = bare(t), some = t === '' ? all : [...new Set([...like(t, [], 40), ...[...named().by].flatMap(([k, ids]) => (k0 !== '' && k.includes(k0) ? all.filter((n) => ids.includes(n.id)) : []))])].slice(0, 60), letters = new Map<string, Named[]>();
      for (const n of some) { const k = t === '' ? bare(n.name).slice(0, 1) : ''; const l = letters.get(k); if (l) l.push(n); else letters.set(k, [n]); }
      // What is written of an entry is looked through as well, but not what is only found out later.
      const word = setType(t).toLowerCase(), spoken = t.length < 3 ? [] : plv.codex(app.u, telling).flatMap((c) => c.entries).filter((e) => e.id !== WORLD && !e.hushed && !some.some((n) => n.id === e.id) && [...(e.lead ? [e.lead] : []), ...e.body].some((x) => setType(x.text).toLowerCase().includes(word))).slice(0, 60).flatMap((e) => all.find((n) => n.id === e.id) ?? []);
      out.replaceChildren(...[...letters].flatMap(([k, ns]) => [...(k ? [h('h3', { class: 'sc', style: 'margin-top:22px' }, k)] : []), h('div', { class: 'names' }, ...ns.map((n) => h('button', { type: 'button', onclick: () => entryAt(n.id) }, n.name, h('small', {}, n.kind))))]), ...(some.length === 0 ? [h('p', { class: 'text' }, `Nothing here goes by ${t}.`)] : []),
        ...(spoken.length > 0 ? [h('h3', { class: 'sc', style: 'margin-top:22px' }, 'Where it is written of'), h('div', { class: 'names' }, ...spoken.map((n) => h('button', { type: 'button', onclick: () => entryAt(n.id) }, n.name, h('small', {}, n.kind))))] : []));
    };
    find.addEventListener('input', draw1); draw1();
    return [h('h1', {}, 'Index'), h('div', { class: 'field' }, h('span', { class: 'hint' }, 'Any part of a name, or a word that is written of it'), find), out];
  };

  /** The years as one line with a mark for everything dated, and a hand to move along it. */
  const yearsPage = (year?: number): HTMLElement[] => {
    const u = app.u, w = words(), all = plv.timeline(u);
    if (all.length === 0) return [h('p', { class: 'sc' }, plv.card(u).name), h('h1', {}, 'The years'), h('p', { class: 'lede' }, 'Nothing here has a year yet.'), h('div', { class: 'row', style: 'margin-top:18px' }, ui.button('Begin an event', () => begin(['event'])), ui.button('Say which year it is now', () => edit(WORLD, 'now', plv.view(u).of(WORLD, 'now').find((f) => f.m === 'Asserted' && f.in === undefined)), { kind: 'quiet' }))];
    const first = Math.min(...all.map((x) => x.year)), now1 = plv.world(u).year, last = Math.max(now1, ...all.map((x) => x.year)), width = W(), x = (n: number): number => round(7 + ((n - first) / Math.max(1, last - first)) * (width - 14)), many1 = new Map<number, number>();
    for (const e of all) { const k = Math.round(x(e.year) / 3); many1.set(k, (many1.get(k) ?? 0) + 1); }
    const most = Math.max(...many1.values()), needle = svg('path', { class: 'k', d: 'M0 0V34' }), big = h('span', {}, ''), then = h('p', { class: 'text' }), slider = h('input', { type: 'range', min: String(first), max: String(last), step: '1', 'aria-label': 'The year' }), row = new Map<number, HTMLElement>();
    // Of whoever has no year of birth nobody can say from when they live.
    const people = plv.world(u), undated = people.kind('person').some((id) => people.get(id, 'born') === undefined);
    let at = year ?? now1, wait = 0;
    const items = all.map((e) => { const li = h('li', {}, h('span', { class: 'y' }, `${e.about ? 'c. ' : ''}${e.year}`), h('p', { class: `text ${e.disputed ? 'two' : ''}` }, ui.claim(setType(e.text), () => why(e), e.disputed ? 'disputed' : undefined))); if (!row.has(e.year)) row.set(e.year, li); return { e, li }; });
    const where = plv.card(u).places.find((p) => p.id === app.place) ?? plv.card(u).places[0], go1 = h('div', { class: 'row' });
    const set = (n: number, scroll: boolean): void => {
      at = Math.max(first, Math.min(last, Math.round(n))); slider.value = String(at); slider.setAttribute('aria-valuetext', `the year ${at}`); big.textContent = String(at); needle.setAttribute('transform', `translate(${x(at)} 0)`);
      for (const { e, li } of items) li.classList.toggle('now', e.year === at);
      if (scroll) { const to = [...row.keys()].find((k) => k >= at) ?? [...row.keys()].pop()!; const li = row.get(to); if (li) el.scrollTop += li.getBoundingClientRect().top - el.getBoundingClientRect().top - (parseFloat(getComputedStyle(li).scrollMarginTop) || 0); byHand = false; }
      clearTimeout(wait); wait = window.setTimeout(() => {
        const world = plv.world(u, { year: at }), rule = new Map<Id, string[]>(), alive = world.facts.filter((f) => f.p === 'born' && typeof f.o === 'number' && f.o <= at && (world.get(f.s, 'died') === undefined || world.num(f.s, 'died') > at)).length;
        for (const f of world.facts) if (f.p === 'ruler' && isRef(f.o)) rule.set(f.o.ref, uniq([...(rule.get(f.o.ref) ?? []), w.name(f.s)]));
        then.textContent = plain(`${[...rule].slice(0, 2).map(([id, over]) => `${cap(w.name(id))} rules ${listed(over)}. `).join('')}${alive > 0 ? `${cap(many(alive, 'person', 'people'))} in this book${undated ? ` whose ${alive === 1 ? 'year of birth is' : 'years of birth are'} given` : ''} ${alive === 1 ? 'is' : 'are'} alive.` : ''}`);
        go1.replaceChildren(...(where && blind === null ? [ui.button(at === now1 ? `Walk ${w.at(where.id) === 'on' ? 'on' : 'in'} ${w.name(where.id)} as it is` : `Walk ${w.at(where.id) === 'on' ? 'on' : 'in'} ${w.name(where.id)} as it was in ${at}`, () => app.enter(u, where.id, at === now1 ? {} : { year: at }), { kind: 'quiet' })] : []));
      }, 90);
    };
    slider.addEventListener('input', () => set(Number(slider.value), true));
    // Only a hand on the list moves the year: not where the year itself has put the list.
    onScroll = () => { if (!byHand) return; const line1 = el.getBoundingClientRect().top + (el.querySelector<HTMLElement>('.dial')?.offsetHeight ?? 190) + 60, hit = items.find(({ li }) => li.getBoundingClientRect().bottom > line1); if (hit && hit.e.year !== at) set(hit.e.year, false); };
    // It opens at the year that is now there, with that year's line under the dial: the first line of the list would otherwise answer for it, being the first in sight.
    byHand = false; const begin1 = at; setTimeout(() => set(begin1, true), 0);
    return [h('h1', {}, 'The years'), h('p', { class: 'lede' }, `${cap(many(all.length, 'thing'))} with a year to ${all.length === 1 ? 'it' : 'them'}, ${first === last ? `in ${first}` : `from ${first} to ${last}`}.`),
      h('div', { class: 'dial' }, h('div', { class: 'big-year' }, big, then), plate(width, 34, 'Everything dated', svg('path', { class: 'h', d: `M7 30H${width - 7}` }), ...[...many1].map(([k, n]) => svg('path', { d: `M${k * 3} 30v${-round(5 + (n / most) * 19)}`, stroke: 'var(--soft)', 'stroke-width': 1.4, 'stroke-linecap': 'round' })), needle), slider, go1),
      h('ul', { class: 'list years' }, ...items.map((i) => i.li))];
  };
  let onScroll: (() => void) | null = null, byHand = false;
  for (const e of ['wheel', 'touchmove', 'pointerdown', 'keydown']) el.addEventListener(e, () => { byHand = true; }, { passive: true });

  // ── putting it on the page ────────────────────────────────────────────────────────────

  const draw = (): void => {
    onScroll = null; const card = plv.card(app.u);
    if (telling !== undefined && !plv.tellings(app.u).some((t) => t.id === telling)) telling = undefined;
    if (leaf.at === 'entry' && plv.view(app.u).of(leaf.id).length === 0 && plv.view(app.u).to(leaf.id).length === 0) leaf = { at: 'front' };
    if (leaf.at === 'desk' && !onDesk(app.u)) leaf = { at: 'front' };
    const all = book(), l = leaf, here = l.at === 'desk' ? CHAPTER_OF_KIND.get(desks.get(app.u)!.desk.kind) : l.at === 'chapter' ? l.id : l.at === 'entry' ? chapterOf(l.id)?.id : undefined, title = l.at === 'front' ? '' : l.at === 'desk' ? 'The desk' : l.at === 'entry' ? chapterOf(l.id)?.title ?? card.name : card.name;
    head.replaceChildren(h('div', {}, l.at === 'front' ? leaflink('Every universe', l).cloneNode(false) as HTMLElement : leaflink('Contents', { at: 'front' }), l.at === 'entry' && here ? h('button', { type: 'button', class: 'sc here', onclick: () => go({ at: 'chapter', id: here }) }, title) : h('span', { class: 'sc here' }, title), past.length > 0 && l.at !== 'front' ? h('button', { type: 'button', class: 'sc', onclick: back }, 'Back') : leaflink('Index', { at: 'index' })));
    if (l.at === 'front') head.firstElementChild!.firstElementChild!.replaceWith(plv.cards().length > 1 ? h('button', { type: 'button', class: 'sc', onclick: shelf }, 'Every universe') : h('span'));
    const open = h('div', { class: 'leaf' });
    page.className = 'page with-chapters';
    page.replaceChildren(h('nav', { class: 'chapters', 'aria-label': 'Chapters' }, ...all.map((c) => h('button', { type: 'button', 'aria-current': c.id === here || (c.id === 'premise' && l.at === 'front') ? 'true' : undefined, onclick: () => go(c.id === 'premise' ? { at: 'front' } : { at: 'chapter', id: c.id }) }, c.id === 'premise' ? card.name : c.title)),
      h('button', { type: 'button', 'aria-current': l.at === 'years' ? 'true' : undefined, onclick: () => go({ at: 'years' }) }, 'The years'), h('button', { type: 'button', 'aria-current': l.at === 'asks' ? 'true' : undefined, onclick: () => go({ at: 'asks' }) }, 'Unsettled')), open);
    const body = l.at === 'front' ? front() : l.at === 'asks' ? asksPage() : l.at === 'index' ? indexPage() : l.at === 'desk' ? desks.get(app.u)!.desk.page() : l.at === 'years' ? yearsPage(l.year) : l.at === 'chapter' ? chapter(l.id) : l.at === 'entry' ? entry(l.id) : front();
    open.append(...body);
    drawn = key(); wide = el.clientWidth;
  };
  const key = (): string => { const { weights, other } = plv.lens; return `${app.u} ${plv.view(app.u).hash} ${JSON.stringify([weights, other, telling, leaf])} ${plv.cards().length > 1}`; };
  const redraw = (): void => { const y = el.scrollTop; draw(); el.scrollTop = y; };
  el.addEventListener('scroll', () => { head.classList.toggle('on', el.scrollTop > 8); onScroll?.(); }, { passive: true });
  new ResizeObserver(() => { if (shown && Math.abs(el.clientWidth - wide) > 2) redraw(); }).observe(el);
  return {
    el,
    show() { shown = true; if (drawn !== key()) redraw(); },
    hide() { shown = false; },
    refresh() { if (drawn !== key()) redraw(); },
    get leaf() { return JSON.stringify(leaf); }, get behind() { return past.length; }, back, get half() { return onDesk(app.u)?.desk.unsaid() ?? false; },
    turnTo(text) {
      let x: { readonly at?: unknown; readonly id?: unknown; readonly year?: unknown }; try { x = JSON.parse(text) as typeof x; } catch { return; } if (typeof x !== 'object' || x === null) return;
      const { at, id, year } = x; past.length = 0; if (at === 'front' || at === 'asks' || at === 'index') leaf = { at }; else if (at === 'desk') leaf = { at }; else if (at === 'years') leaf = { at, ...(typeof year === 'number' ? { year } : {}) }; else if ((at === 'chapter' || at === 'entry') && typeof id === 'string') leaf = { at, id }; else return; if (shown) { draw(); top(); }
    },
    open(id) { past.length = 0; leaf = id === undefined || id === WORLD ? { at: 'front' } : { at: 'entry', id }; if (shown) { draw(); top(); } },
  };
}
const uniqInOrder = (xs: readonly string[]): string[] => [...new Set(xs)];
