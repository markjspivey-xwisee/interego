/**
 * Small DOM parts: elements, sheets, buttons, a line of news, and the few instruments that lie over the world. Text is always set as text, never as markup.
 * The frame they live in, and every class name worth using, is in page.html.
 */
import { Refusal } from '../src/bytes.js';

export type Child = Node | string | null | undefined | false;
export type Attrs = Readonly<Record<string, unknown>>;
export interface Field { readonly id: string; readonly label: string; readonly hint?: string; readonly value?: string; readonly long?: boolean; /** Not shown while it is written. */ readonly secret?: boolean; /** Never written down while it is only half given: a key, for one. */ readonly unkept?: boolean; readonly need?: boolean; readonly options?: readonly { readonly value: string; readonly label: string }[] }
/**
 * What is half written. It is put here while a sheet that asks for it lies open, and taken away when that sheet is answered or closed. So whatever is found here
 * was being written when a page was closed or loaded again.
 */
export interface Drafts { get(name: string): string | null; /** Null takes it away. */ put(name: string, text: string | null): void }
export interface Ui {
  /** An attribute that is a function listens (`onclick`); true sets it bare; false, null and undefined leave it out. */
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Child[]): HTMLElementTagNameMap[K];
  /** The same for SVG: maps, family trees, timelines. */
  svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Child[]): SVGElementTagNameMap[K];
  /** While `act` is under way the button waits. A Refusal it throws is told as news; anything else is told and reported. */
  button(label: string, act: () => void | Promise<void>, o?: { readonly kind?: 'plain' | 'main' | 'quiet' | 'danger'; readonly title?: string; readonly icon?: string }): HTMLButtonElement;
  /** A sentence that can be tapped for why, and still breaks across lines like any other. `kind`: disputed, perhaps or denied. */
  claim(words: readonly Child[] | string, why: () => void, kind?: 'disputed' | 'perhaps' | 'denied'): HTMLElement;
  /** A sheet from the bottom on a phone, from the side on a desktop. One at a time; Escape and the close button both shut it. */
  sheet(title: string, body: readonly Child[], o?: { readonly foot?: readonly Child[]; readonly onClose?: () => void; /** Something is written in it: what is only half written outlives the page, under the title or the name given here: see `under`. `ask` sees to that by itself. */ readonly writes?: boolean | string }): { close(): void; readonly body: HTMLElement };
  closeSheet(): void;
  /** Closes only the one on top, of so many that lie over one another. */
  back(): void;
  readonly sheets: number;
  /**
   * One line of news. Refusals say why and what next. Two may stand at once, one under the other; what comes after them waits until one has been read or is
   * tapped away, so none is ever covered by the next. The same words told again are the same news.
   * `stay`: it stands until it is answered or put away, and `seen` is called then. What comes back takes it away. `brief`: the same in a few words, which is
   * all that stays of it beside its answers once it has been read. Without one it keeps all its words: answers alone say nothing.
   */
  tell(text: string, o?: { readonly tone?: 'plain' | 'good' | 'refused'; readonly act?: { readonly label: string; readonly run: () => void }; readonly stay?: boolean; readonly brief?: string; readonly seen?: () => void }): () => void;
  /** Tells anything thrown, in its own words. */
  wrong(e: unknown): void;
  /**
   * Asks in a sheet, over the one that is open, which is there again afterwards. Null when it is closed without an answer. `about`: what it is asked of, by id,
   * the universe first. The same question about two things is two questions, and what is half written under one is not put back under the other.
   */
  ask(title: string, fields: readonly Field[], submit: string, means?: string, about?: string, /** Tries what was answered. What it refuses is told, and the sheet stays open with everything that was written in it. */ check?: (got: Readonly<Record<string, string>>) => unknown): Promise<Record<string, string> | null>;
  /** A focus bar: 0..1000, in words. The figure itself is there when it is tapped. */
  focus(n: number, who: number): HTMLElement;
  /**
   * The line at the top of the world: one thing to do next. `go` takes you there. `soon` is what is about to happen by itself: `left` runs from 1 to 0.
   * Safe to call every frame: only what is different is written.
   */
  now(o: { readonly text: string; readonly go?: () => void; /** The big button goes there too, so the line does not offer it in words a second time. */ readonly below?: boolean; /** What pressing it does, where that is not to be taken there. */ readonly goes?: string; readonly soon?: { readonly text: string; readonly left: number; readonly grave?: boolean } } | null): void;
  /** The one big button above the thumb. Not ready: it stays, says what is missing, and pressing it says so in full. Safe to call every frame. */
  offer(o: { readonly label: string; readonly note?: string; readonly ready?: boolean; readonly run: () => void | Promise<void>; readonly more?: { readonly label: string; readonly run: () => void } } | null): void;
  /** The world's own sentence, large, until the first step or until null. A sheet that opens puts it away. */
  premise(title: string, text: string | null): void;
  /**
   * Words that have the screen for as long as they take to read: what somebody says to you, what is written on a thing, what an oath came to, how a story ends.
   * `alone`: everything else on the screen goes while they are up, and news waits. Safe to call every frame.
   */
  words(o: { readonly title?: string; readonly text: string; /** A line under them, small. */ readonly foot?: string; readonly alone?: boolean } | null): void;
  /** The same, where the words stand in the world itself: what to do next and what is news wait until they have been read. */
  walled(on: boolean): void;
  /** Which universe this is: one small line in the top corner, and a button. */
  here(o: { readonly name: string; readonly run: () => void } | null): void;
  /** Something to be handled stands where the line at the top is, for as long as it is needed. */
  aside(e: HTMLElement | null): void;
  /** The thumb stick, in CSS pixels: where the thumb came down and where it is now. */
  stick(at: { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number } | null): void;
  readonly reducedMotion: boolean;
  /** Where half-written things are put, once the page has somewhere to put them. */
  drafts: Drafts | null;
}

/** The name something half written goes by: the words over it, and on a line below them the ids of what it is about. */
export const under = (title: string, about?: string): string => (about === undefined ? title : `${title}\n${about}`);

/** What a focus number means, in a word or two. */
export const clarity = (n: number): string => (n < 200 ? 'mist' : n < 400 ? 'a sketch' : n < 600 ? 'taking shape' : n < 800 ? 'clear' : 'settled');
const voices = (n: number): string => (n === 1 ? '1 voice' : `${n} voices`);
const SVG = 'http://www.w3.org/2000/svg';

/** Words between two stars are leaned on: a ship's name, or what was said and not written. */
const LEANED = /\*([^\s*](?:[^*\n]*[^\s*])?)\*(?!\w)/g, RAW = new Set(['TEXTAREA', 'STYLE', 'SCRIPT', 'OPTION', 'TITLE']);
/** Marks nobody sees that turn the letters after them round, and the rest of the page's own sentence with them. Which way a script runs its letters say themselves. */
const TURNERS = /[\u202a-\u202e\u2066-\u2069]/g;
/** The same words where nothing can be leaned on, without the stars. */
export const plain = (s: string): string => s.replace(TURNERS, '').replace(LEANED, '$1');
/** The same words where it can. */
const leaned = (el: Element, s: string): readonly (string | Node)[] => {
  if (RAW.has(el.tagName) && el.tagName !== 'OPTION') return [s]; const t = s.replace(TURNERS, ''); if (!t.includes('*') || el.tagName === 'OPTION') return [t]; if (el.namespaceURI === SVG) return [plain(t)];
  return t.split(LEANED).map((x, i) => { if (i % 2 === 0) return x; const e = el.ownerDocument.createElement('em'); e.textContent = x; return e; });
};

function dress(el: Element, attrs: Attrs, children: readonly Child[]): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (k === 'value' && 'value' in el) (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(...(typeof c === 'string' ? leaned(el, c) : [c]));
}

export function makeUi(root: HTMLElement): Ui {
  const doc = root.ownerDocument, win = doc.defaultView ?? window;
  const part = <T extends HTMLElement>(id: string): T => {
    const el = root.querySelector<T>(`#${id}`);
    if (!el) throw new Refusal('no-frame', `The page has no part called ${id}.`, 'Build the page again from page.html.');
    return el;
  };
  const el = { now: part('now'), news: part('news'), offer: part('offer'), sheets: part('sheets'), premise: part('premise'), words: part('words'), here: part('here'), stick: part('stick'), low: part('low'), over: part('over'), world: part('world') };
  const still = win.matchMedia('(prefers-reduced-motion: reduce)');

  const h: Ui['h'] = (tag, attrs = {}, ...children) => { const e = doc.createElement(tag); dress(e, attrs, children); return e; };
  const svg: Ui['svg'] = (tag, attrs = {}, ...children) => { const e = doc.createElementNS(SVG, tag); dress(e, attrs, children); return e; };

  // What stands at the top and the bottom is measured, so that sheets and pages can stop short of it at any size of type.
  let lid = 0; /** What there is of sheets, and the one shown is last. Only a question lies over another sheet. */ const open: Open[] = [];
  const measure = (): void => {
    const box = root.getBoundingClientRect(), now = el.now.getBoundingClientRect(), low = el.low.getBoundingClientRect(), news = el.news.getBoundingClientRect();
    const here = el.here.getBoundingClientRect(); root.style.setProperty('--now', `${Math.ceil(Math.max(now.height ? now.bottom - box.top : 0, here.height ? here.bottom - box.top : 0))}px`);
    root.style.setProperty('--news', `${Math.ceil(news.height)}px`); lid = open.length > 0 ? Math.max(lid, news.height) : news.height; root.style.setProperty('--lid', `${Math.ceil(lid)}px`);
    root.style.setProperty('--low', `${Math.ceil(low.height ? box.bottom - low.top : 0)}px`);
    // Large letters on a small screen: then what is new takes the place of the line over it for as long as it stands there, and neither lies over the big button.
    root.classList.toggle('tight', news.height > 0 && now.height > 0 && now.bottom + 12 + news.height > low.top);
    // Letters as large as that leave few lines on the screen: then the page lays itself out for few, and what does not fit is scrolled where it stands.
    const rem = parseFloat(win.getComputedStyle(doc.documentElement).fontSize) || 16; root.classList.toggle('cramped', box.height < 21 * rem && box.height > 500); root.classList.toggle('large', rem > 22);
  };
  let cuts = (): boolean => false; const sizes = new ResizeObserver(() => { cuts(); measure(); });
  for (const e of [root, el.now, el.here, el.news, el.low]) sizes.observe(e);

  // ── news ──
  interface Note { readonly el: HTMLElement; readonly said: string; readonly ms: number; /** When it goes, and how long it had left when it was stopped. */ ends: number; left: number; timer: number; /** How long it has stood where it could be read, and since when it does now, or 0. */ seen: number; since: number; /** One that stays has been up for long enough to be read twice, or once where something else waits. */ read: boolean; /** Then only a few of its words stay, and its answers. */ readonly folds: boolean }
  /** What stands there now, the oldest first, and what waits. `held`: a hand is on them. `hushed`: something else has the screen. */
  const notes: Note[] = [], queue: Note[] = [], clock = (): number => win.performance.now(); let held = false, hushed = false;
  /** Milliseconds that words take to read without hurrying. */
  const reading = (text: string): number => 2200 + text.length * 50;
  const been = (n: Note): number => n.seen + (n.since > 0 ? clock() - n.since : 0);
  const run = (n: Note, ms: number): void => {
    win.clearTimeout(n.timer); n.ends = clock() + ms; n.left = ms; if (held || hushed) return; if (n.since === 0) n.since = clock();
    if (ms < Infinity) n.timer = win.setTimeout(() => drop(n), ms); else if (!n.read) n.timer = win.setTimeout(() => { n.read = true; if (n.folds) n.el.classList.add('read'); next(); }, Math.max(400, (queue.length > 0 ? 1 : 2) * reading(n.said) - been(n)));
  };
  const halt = (n: Note): void => { win.clearTimeout(n.timer); n.left = Math.max(1500, n.ends - clock()); n.seen = been(n); n.since = 0; };
  const drop = (n: Note): void => {
    const i = notes.indexOf(n); if (i < 0) return; win.clearTimeout(n.timer); notes.splice(i, 1); n.el.classList.remove('on'); n.el.inert = true;
    if (still.matches) n.el.remove(); else win.setTimeout(() => n.el.remove(), 260); next();
  };
  const place = (n: Note): void => { notes.push(n); el.news.append(n.el); void n.el.offsetWidth; n.el.classList.add('on'); run(n, n.ms); };
  const next = (): void => {
    // On a phone one at a time, or what is new hides what it is about. One that stays is no longer in the way of others once it has been read.
    while (!hushed && notes.filter((n) => !n.read).length < (win.innerWidth < 700 ? 1 : 2)) { const n = queue.shift(); if (!n) break; place(n); }
    // Something waits, so the first goes as soon as it has been read. Nothing goes sooner.
    const old = notes.find((n) => n.ms < Infinity); if (queue.length > 0 && old && !held && !hushed) { const more = Math.max(400, reading(old.said) - been(old)); if (more < old.ends - clock()) run(old, more); }
    const long = notes.find((n) => n.ms === Infinity && !n.read); if (queue.length > 0 && long) run(long, Infinity);
    el.news.classList.toggle('on', notes.length > 0 && !hushed);
  };
  for (const [e, hold] of [['pointerenter', true], ['focusin', true], ['pointerleave', false], ['focusout', false]] as const) {
    el.news.addEventListener(e, (x) => { if (hold === held || (x instanceof PointerEvent && x.pointerType !== 'mouse')) return; held = hold; for (const n of notes) if (hold) halt(n); else run(n, Math.max(2500, n.left)); });
  }
  const tell: Ui['tell'] = (text, o = {}) => {
    const { act, tone = 'plain', stay, brief } = o, said = `${text} ${act?.label ?? ''}`, ms = stay ? Infinity : reading(text) + 1400 + (act ? 3000 : 0); if (text === '') return () => undefined;
    const same = notes.find((n) => n.said === said), later = queue.findIndex((n) => n.said === said); if (later >= 0) queue.splice(later, 1);
    if (same && !act) { same.el.classList.remove('on'); void same.el.offsetWidth; same.el.classList.add('on'); same.seen = same.since = 0; run(same, ms); return () => drop(same); }
    if (same) drop(same);
    const note: Note = { el: h('div', { class: 'note-line', 'data-tone': tone, role: tone === 'refused' ? 'alert' : undefined }, h('p', { class: 'all' }, text), brief !== undefined ? h('p', { class: 'brief' }, brief) : null, act ? h('button', { type: 'button', class: 'word', onclick: () => { drop(note); o.seen?.(); act.run(); } }, act.label) : null, stay ? h('button', { type: 'button', class: 'word', onclick: () => { drop(note); o.seen?.(); } }, act ? 'Not now' : 'Put this away') : null), said, ms, ends: 0, left: ms, timer: 0, seen: 0, since: 0, read: false, folds: stay === true && brief !== undefined };
    if (!stay) note.el.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) drop(note); });
    // What has just been refused is answered at once, under whatever is there.
    if (tone === 'refused' && !hushed) place(note); else queue.push(note);
    next(); return () => { const i = queue.indexOf(note); if (i >= 0) queue.splice(i, 1); else drop(note); };
  };
  const wrong = (e: unknown): void => {
    if (e instanceof Refusal) { tell(`${e.message} ${e.next}`.trim(), { tone: 'refused' }); return; }
    tell('Something in the page failed. Try that again, or load the page afresh.', { tone: 'refused' });
    if (typeof win.reportError === 'function') win.reportError(e); else setTimeout(() => { throw e; });
  };
  /** Runs something a hand asked for, once at a time. */
  const press = (b: HTMLButtonElement, act: () => void | Promise<void>): void => {
    if (b.getAttribute('aria-busy') === 'true') return;
    let done: void | Promise<void>;
    try { done = act(); } catch (e) { wrong(e); return; }
    if (!done) return;
    b.setAttribute('aria-busy', 'true');
    void done.catch(wrong).finally(() => b.removeAttribute('aria-busy'));
  };
  const button: Ui['button'] = (label, act, o = {}) => {
    const b = h('button', { type: 'button', class: `btn ${o.kind ?? 'plain'}`, title: o.title }, o.icon ? h('span', { class: 'mark', 'aria-hidden': 'true' }, o.icon) : null, h('span', {}, label));
    b.addEventListener('click', () => press(b, act));
    return b;
  };

  const claim: Ui['claim'] = (words, why, kind) => {
    // Names inside it are links of their own, and theirs is the nearer meaning.
    const go = (e: Event): void => { if (e.target instanceof Element && e.target !== e.currentTarget && e.target.closest('a, button')) return; if (e instanceof KeyboardEvent) { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); } try { why(); } catch (x) { wrong(x); } };
    return h('span', { class: `claim ${kind ?? ''}`.trim(), role: 'button', tabindex: '0', onclick: go, onkeydown: go }, ...(typeof words === 'string' ? [words] : words));
  };

  // ── what is half written ──
  let drafts: Drafts | null = null;
  type Written = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  /** What somebody can write in or choose, by what it is called there. Never a word that is not shown while it is written, nor what only looks something up. */
  const written = (body: HTMLElement): Map<string, Written> => {
    const out = new Map<string, Written>();
    for (const e of body.querySelectorAll<Written>('input, textarea, select')) {
      if ((e instanceof win.HTMLTextAreaElement && e.readOnly) || e.dataset['unkept'] !== undefined || (e instanceof win.HTMLInputElement && !['text', 'radio'].includes(e.type))) continue;
      const called = `${(e.type === 'radio' ? e.closest('fieldset')?.querySelector('legend') : undefined)?.textContent ?? ''} ${e.labels?.[0]?.textContent ?? e.getAttribute('aria-label') ?? ''}`.trim(); let k = called; for (let n = 2; out.has(k); n++) k = `${called} ${n}`; out.set(k, e);
    }
    return out;
  };
  const isOn = (e: Written): string => (e.type === 'radio' ? String((e as HTMLInputElement).checked) : e.value), turnTo = (e: Written, v: string): void => { if (e.type === 'radio') (e as HTMLInputElement).checked = v === 'true'; else e.value = v; };
  /** Longer than this it was pasted and not written, and whoever pasted it has it. */
  const LONG = 40_000;
  const forget = (s: { readonly half: string | null }): void => { if (s.half !== null) drafts?.put(s.half, null); };
  /** Puts back what was being written here when it was put away or the page went, where what it was written over is still the same, and says so. From then on every letter is put by. */
  const resume = (s: Open, body: HTMLElement): void => {
    const half = s.half!, first = new Map([...written(body)].map(([k, e]) => [k, isOn(e)])), had = drafts?.get(half) ?? null; let left: Record<string, readonly [string, string]> = {};
    try { left = had === null ? {} : JSON.parse(had) as typeof left; } catch { /* It is only begun again. */ }
    const back = [...written(body)].filter(([k, e]) => { const x = left[k]; return Array.isArray(x) && x[0] === first.get(k) && typeof x[1] === 'string' && x[1] !== isOn(e); });
    if (back.length > 0) {
      const put = (to: (k: string) => string): void => { for (const [k, e] of back) { turnTo(e, to(k)); e.dispatchEvent(new win.Event('input', { bubbles: true })); if (e.closest('details') && to(k) !== '') e.closest('details')!.open = true; } };
      const note = h('p', { class: 'note' }, 'This is as you left it. ', h('button', { type: 'button', class: 'word', onclick: () => { put((k) => first.get(k) ?? ''); note.remove(); forget(s); } }, 'Begin it again')); body.prepend(note); put((k) => left[k]![1]);
    } else if (had !== null) forget(s);
    body.addEventListener('input', () => { const now = [...written(body)].filter(([k, e]) => first.has(k) ? first.get(k) !== isOn(e) : isOn(e) !== ''), text = JSON.stringify(Object.fromEntries(now.map(([k, e]) => [k, [first.get(k) ?? '', isOn(e)]]))); if (text.length < LONG) drafts?.put(half, now.length > 0 ? text : null); });
  };

  // ── sheets ──
  interface Open { /** What is half written in it goes by this. */ readonly half: string | null; readonly el: HTMLElement; readonly from: Element | null; /** What that said, for when it is no longer there. */ readonly said: string; readonly onClose: (() => void) | undefined }
  /**
   * Whoever goes by the keyboard goes on from what they pressed. It may have been drawn afresh in the meantime, and then its likeness is looked for: the same words,
   * in what is open now; and failing that, the page that is shown.
   */
  const spoken = (e: Element): string => `${e.tagName} ${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim()}`;
  const refocus = (back: Element | null, said: string): void => {
    const near = open[open.length - 1]?.el ?? root, seen = (e: Element): boolean => near.contains(e) && e.getClientRects().length > 0, like = [...near.querySelectorAll('button, a, input, [tabindex="0"]')].find((e) => seen(e) && spoken(e) === said);
    const to = back instanceof HTMLElement && back.isConnected && back !== doc.body && seen(back) ? back : like ?? near.querySelector('.sheet-head h2') ?? root.querySelector('#panes>.reads:not([hidden])') ?? el.world;
    if (to instanceof HTMLElement) { if (to.tabIndex < 0 && !to.hasAttribute('tabindex')) to.tabIndex = -1; to.focus({ preventScroll: true }); }
  };
  // What the keyboard is on may be gone the next moment, with all that was drawn around it, and then it would begin again from the top of the page.
  let on: { readonly el: Element; readonly said: string } | null = null;
  root.addEventListener('focusin', (e) => { const x = e.target as Element; on = { el: x, said: spoken(x) }; }); root.addEventListener('focusout', () => { const was = on; win.setTimeout(() => { if (on === was && was?.el.isConnected) on = null; }); });
  new win.MutationObserver(() => { if (!on || on.el.isConnected) return; const { said } = on; on = null; if (doc.activeElement === null || doc.activeElement === doc.body) refocus(null, said); }).observe(root, { childList: true, subtree: true });
  const show = (): void => {
    const top = open[open.length - 1];
    for (const s of open) s.el.hidden = s !== top;
    root.classList.toggle('has-sheet', !!top); hush(); modal(); if (!top) measure();
  };
  /** On a phone a sheet covers the place, which waits: nothing behind it can be reached until it is put away. Beside the place, it is one thing among others. */
  const narrow = win.matchMedia('(max-width:699px) and (min-height:501px)');
  const modal = (): void => { const top = open[open.length - 1], alone = !!top && narrow.matches; el.over.inert = alone; el.world.inert = alone; if (top) { if (alone) top.el.setAttribute('aria-modal', 'true'); else top.el.removeAttribute('aria-modal'); } };
  narrow.addEventListener('change', () => modal());
  root.addEventListener('pointerdown', (e) => { if (e.target === root && el.over.inert) { e.preventDefault(); const first = open[0]; if (first) shut(first, true); } });
  /** `left`: somebody put it away by hand. What they had written in it is not thrown away for that, and is there when it is opened again. */
  const shut = (s: Open, left = false): void => {
    const i = open.indexOf(s); if (i < 0) return;
    const over = open.splice(i);
    const top = open.length === 0 ? over[over.length - 1] : undefined, back = s.from;
    show();
    if (left && over.some((x) => x.half !== null && (drafts?.get(x.half) ?? null) !== null)) tell('What you wrote there is kept, for when you open that again.');
    for (const x of over) { if (!left) forget(x); if (x !== top) x.el.remove(); x.onClose?.(); }
    // A closing sheet has already given up its place; what is left of it only fades.
    if (top) { top.el.classList.add('going'); top.el.inert = true; if (still.matches) top.el.remove(); else { win.setTimeout(() => top.el.remove(), 260); } }
    if (over.some((x) => x.el.contains(doc.activeElement)) || doc.activeElement === doc.body || doc.activeElement === null) refocus(back, s.said);
  };
  const closeSheet = (): void => { const first = open[0]; if (first) shut(first); };
  const lay = (title: string, body: readonly Child[], o: { readonly foot?: readonly Child[]; readonly onClose?: () => void; readonly over?: boolean; readonly writes?: boolean | string }): { readonly s: Open; readonly body: HTMLElement } => {
    const from = o.over || !open[0] ? doc.activeElement : open[0].from, said = o.over || !open[0] ? (from ? spoken(from) : '') : open[0].said, fresh = open.length === 0; premise('', null);
    if (!o.over) for (const x of open.splice(0)) { forget(x); x.el.remove(); x.onClose?.(); }
    const inner = h('div', { class: 'sheet-body', tabindex: '-1' }), head = h('h2', { tabindex: '-1' }, title);
    dress(inner, {}, body);
    const bar = h('header', { class: 'sheet-head' }, head, h('button', { type: 'button', class: 'word close', onclick: () => shut(s, true) }, o.over ? 'Back' : 'Close'));
    const foot = o.foot?.some(Boolean) ? h('footer', { class: 'sheet-foot' }) : null;
    if (foot) dress(foot, {}, o.foot ?? []);
    const sheet = h('section', { class: `sheet${fresh ? ' coming' : ''}`, role: 'dialog', 'aria-label': title }, bar, inner, foot);
    const s: Open = { half: o.writes === true ? title : o.writes || null, el: sheet, from, said, onClose: o.onClose };
    // On a phone the head can be drawn down to put the sheet away.
    let y0 = -1;
    bar.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !(e.target as Element).closest('button')) { y0 = e.clientY; bar.setPointerCapture(e.pointerId); sheet.classList.add('drawn'); } });
    bar.addEventListener('pointermove', (e) => { if (y0 >= 0) sheet.style.setProperty('--drag', `${Math.max(0, e.clientY - y0)}px`); });
    const drop = (e: PointerEvent): void => { if (y0 < 0) return; const far = e.clientY - y0; y0 = -1; sheet.classList.remove('drawn'); if (e.type === 'pointerup' && far > 70) shut(s, true); else sheet.style.removeProperty('--drag'); };
    bar.addEventListener('pointerup', drop); bar.addEventListener('pointercancel', drop);
    open.push(s); el.sheets.append(sheet); show(); if (s.half !== null) resume(s, inner);
    head.focus({ preventScroll: true });
    return { s, body: inner };
  };
  const sheet: Ui['sheet'] = (title, body, o = {}) => { const { s, body: inner } = lay(title, body, o); return { close: () => shut(s), body: inner }; };
  doc.addEventListener('keydown', (e) => { const top = open[open.length - 1]; if (e.key === 'Escape' && top && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); shut(top, true); } });

  const ask: Ui['ask'] = (title, fields, submit, means, about, check) => new Promise((done) => {
    const box = (f: Field): HTMLElement => {
      const id = `f-${f.id}`, hint = f.hint ? h('span', { class: 'hint', id: `${id}-hint` }, f.hint) : null, common = { id, name: f.id, required: f.need, 'aria-describedby': hint ? `${id}-hint` : undefined };
      if (f.options && f.options.length <= 6) {
        return h('fieldset', { class: 'field pick' }, h('legend', {}, f.label), hint,
          ...f.options.map((o, i) => h('label', {}, h('input', { type: 'radio', name: f.id, value: o.value, checked: f.value === undefined ? i === 0 && f.need !== false : o.value === f.value }), h('span', {}, o.label))));
      }
      const input = f.options ? h('select', common, ...f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)))
        : f.long ? h('textarea', { ...common, rows: '4', 'data-unkept': f.unkept, value: f.value ?? '' }) : h('input', { ...common, type: f.secret ? 'password' : 'text', 'data-unkept': f.unkept, autocomplete: 'off', enterkeyhint: f === fields[fields.length - 1] ? 'done' : 'next', value: f.value ?? '' });
      return h('div', { class: 'field' }, h('label', { for: id, class: f.label === title ? 'unseen' : undefined }, f.label), hint, input);
    };
    let said: Record<string, string> | null = null, trying = false;
    const form = h('form', { class: 'form', novalidate: true }, means ? h('p', { class: 'note' }, means) : null, ...fields.map(box)), at = (f: Field): HTMLElement | null => form.querySelector<HTMLElement>(`[name="${CSS.escape(f.id)}"]`);
    const answers = (): Record<string, string> => { const data = new FormData(form); return Object.fromEntries(fields.map((f) => [f.id, String(data.get(f.id) ?? '').trim()])); };
    // A frame may forbid forms, and then the browser cuts a form off before the page hears of it. So no form is ever sent: the button and the Enter key do it themselves.
    const send = (): void => {
      if (trying) return; const out = answers(), short = fields.find((f) => f.need && !out[f.id]);
      if (short) { tell(`${/[?!.]$/.test(short.label) ? `“${short.label}”` : short.label} is still empty. ${short.hint ?? 'It cannot be done without that.'}`, { tone: 'refused' }); at(short)?.focus(); return; }
      const go = (): void => { said = out; shut(s); }; if (!check) { go(); return; }
      trying = true; void Promise.resolve().then(() => check(out)).then(() => { if (open.includes(s)) go(); }, (e: unknown) => { if (open.includes(s)) { wrong(e); const f = [...fields].reverse().find((x) => !x.options); if (f) at(f)?.focus(); } }).finally(() => { trying = false; });
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
    form.addEventListener('keydown', (e) => {
      const i = fields.findIndex((f) => (e.target as Element).getAttribute('name') === f.id); if (e.key !== 'Enter' || e.isComposing || i < 0 || !(e.target instanceof win.HTMLInputElement)) return; e.preventDefault();
      // It goes on to the next that is still empty, and there may be one that need not be filled in.
      const out = answers(), next = fields.slice(i + 1).find((f) => !out[f.id]); if (next) at(next)?.focus(); else send();
    });
    const { s } = lay(title, [form], { foot: [h('button', { type: 'button', class: 'btn main', onclick: send }, h('span', {}, submit))], over: true, writes: fields.length > 0 && under(title, about), onClose: () => done(said) });
    if (win.matchMedia('(hover: hover) and (pointer: fine)').matches) form.querySelector<HTMLElement>('input:not([type=radio]), textarea, select')?.focus({ preventScroll: true });
  });

  const focus: Ui['focus'] = (n, who) => {
    const at = Math.max(0, Math.min(1000, Math.round(n))), dab = h('i', { style: `left:${at / 10}%;--blur:${((1 - at / 1000) * 5).toFixed(1)}px;--weight:${(0.35 + at / 1540).toFixed(2)}` });
    const exact = h('span', { class: 'id', hidden: true }, ` ${at} of 1000`), b = h('button', { type: 'button', class: 'focus', 'aria-expanded': 'false', title: 'How settled it is, by who says so' },
      h('span', { class: 'gauge', 'aria-hidden': 'true' }, dab), h('span', { class: 'meta' }, `${voices(who)}, ${clarity(at)}`, exact));
    b.addEventListener('click', (e) => { e.stopPropagation(); exact.hidden = !exact.hidden; b.setAttribute('aria-expanded', String(!exact.hidden)); });
    return b;
  };

  // ── over the world ──
  const nowText = h('span', { class: 'now-text' }), nowGo = h('span', { class: 'now-go' }, 'Take me there'), soonText = h('span', { class: 'soon-text' }), soonLine = h('span', { class: 'soon-line', 'aria-hidden': 'true' });
  const nowButton = h('button', { type: 'button', class: 'now-button' }, nowText, nowGo), soon = h('div', { class: 'soon' }, soonLine, soonText);
  el.now.append(nowButton, soon);
  // Said aloud when it changes, and the countdown is not.
  const nowHeard = h('p', { class: 'unseen', 'aria-live': 'polite' }); el.over.append(nowHeard);
  let nowSaid = '', go: (() => void) | undefined, instead: HTMLElement | null = null;
  const aside: Ui['aside'] = (e) => { instead?.remove(); instead = e; if (e) { el.now.append(e); el.now.hidden = false; } el.now.classList.toggle('instead', e !== null); nowSaid = '?'; };
  nowButton.addEventListener('click', () => { try { go?.(); } catch (e) { wrong(e); } });
  const now: Ui['now'] = (o) => {
    go = o?.go;
    const said = o ? JSON.stringify([o.text, !!o.go, !!o.below, o.goes, o.soon?.text, o.soon ? Math.round(o.soon.left * 200) : 0, !!o.soon?.grave]) : '';
    if (said === nowSaid) return;
    nowSaid = said; el.now.hidden = !o && !instead;
    if (!o) return;
    const words1 = plain(o.text); if (nowText.textContent !== words1) { nowText.textContent = words1; nowHeard.textContent = words1; }
    nowButton.disabled = !o.go; nowGo.hidden = !o.go || !!o.below; nowGo.textContent = o.goes ?? 'Take me there'; soon.hidden = !o.soon;
    if (o.soon) { if (soonText.textContent !== plain(o.soon.text)) soonText.textContent = plain(o.soon.text); soon.classList.toggle('grave', !!o.soon.grave); soonLine.style.setProperty('--left', String(Math.max(0, Math.min(1, o.soon.left)))); }
  };
  const big = h('button', { type: 'button', class: 'big' }), bigLabel = h('span', { class: 'big-label' }), bigNote = h('span', { class: 'big-note' }), bigRest = h('span', { class: 'big-rest' }, 'Press to read the rest'), more = h('button', { type: 'button', class: 'word more' });
  big.append(h('kbd', { 'aria-hidden': 'true' }, 'E'), h('span', { class: 'big-words' }, bigLabel, bigNote, bigRest));
  // Under the button and not over it, where whoever walks has their feet. Once it has been there its room is kept, or the button would go up and down.
  el.offer.append(big, more);
  let offered: Parameters<Ui['offer']>[0] = null, offerSaid = '', came = 0, turned = 0;
  /** One of the two says something else from now on, or both do, and it can be seen a frame later. On the slowest pages not all of that is waited for, or nothing could be pressed. */
  const anew = (both: boolean, under = both): void => { const from = clock(), at = (): void => { const t = Math.min(clock(), from + 200); if (both || !under) turned = Math.max(turned, t); if (under) came = Math.max(came, t); }; at(); win.requestAnimationFrame(at); };
  /** Whether the words under what it does are longer than it can show: then it says so, and nobody can press it without having been shown them all. */
  const isCut = (): boolean => { const cut = !bigNote.hidden && bigNote.scrollHeight > bigNote.clientHeight + 3; big.classList.toggle('cut', cut); return cut; };
  sizes.observe(big); cuts = isCut;
  const whole = (o: NonNullable<Parameters<Ui['offer']>[0]>): void => { const s = sheet(o.label, [h('p', { class: 'says' }, o.note ?? '')], { foot: [button(o.label, () => { s.close(); return o.run(); }, { kind: 'main' })] }); };
  // What it does can change under a finger that was on its way: that tap was meant for what was there before. It goes by when the finger came down, for a page
  // that is slow hears of it late, and by when the new words could first be seen.
  let down = -1; el.offer.addEventListener('pointerdown', (e) => { down = Math.min(e.timeStamp, clock()); }, { capture: true });
  const early = (e: MouseEvent, since: number): boolean => e.detail > 0 && (down < 0 ? clock() : down) - since < 450;
  big.addEventListener('click', (e) => { const o = offered; if (!o || early(e, turned)) return; if (o.ready === false) tell(o.note ?? 'Not yet.', { tone: 'refused' }); else if (isCut()) whole(o); else press(big, o.run); });
  // It can come up under a finger on its way to the button that was there until then. That finger did not mean it.
  more.addEventListener('click', (e) => { if (early(e, came)) return; try { offered?.more?.run(); } catch (e) { wrong(e); } });
  /** What a button says but for how many there are of it. One more or one less does not make it do anything else, so a tap on its way is still meant for it. */
  const uncounted = (x: string | null): string => (x ?? '').replace(/^\d+ other things?/, 'others');
  const offer: Ui['offer'] = (o) => {
    offered = o;
    const said = o ? JSON.stringify([o.label, o.note, o.ready, o.more?.label]) : '';
    if (said === offerSaid) return;
    offerSaid = said; el.offer.hidden = !o;
    if (!o) return;
    const label = plain(o.label), under1 = plain(o.more?.label ?? ''); if (bigLabel.textContent !== label) anew(false);
    bigLabel.textContent = label; bigNote.textContent = plain(o.note ?? ''); bigNote.hidden = !o.note; isCut();
    big.classList.toggle('unready', o.ready === false);
    if (o.more) { if (more.hidden || more.classList.contains('gone') || uncounted(more.textContent) !== uncounted(under1)) anew(false, true); more.textContent = under1; more.hidden = false; } more.classList.toggle('gone', !o.more);
  };
  /** What is news waits, unseen and with its time standing still, while something larger is being read. With a sheet open it is the sheet that is read, and what it refuses has to be told. */
  const hush = (): void => { const quiet = open.length === 0 && (el.words.classList.contains('on') || el.premise.classList.contains('on') || root.classList.contains('walled')); root.classList.toggle('hushed', quiet); if (quiet === hushed) return; hushed = quiet;
    // What was as good as read before that does not come back after it, when it is older than what has been read since.
    for (const n of [...notes]) if (quiet) halt(n); else if (n.ms < Infinity && 2 * been(n) > reading(n.said)) drop(n); else run(n, n.left);
    next();
  };
  const premise: Ui['premise'] = (title, text) => {
    if (text === null) { el.premise.classList.remove('on'); hush(); return; }
    el.premise.replaceChildren(h('h1', {}, title), h('p', {}, text));
    el.premise.classList.add('on'); hush();
  };
  let wordsSaid = '';
  const words: Ui['words'] = (o) => {
    const said = o ? JSON.stringify([o.title, o.text, o.foot, o.alone]) : ''; if (said === wordsSaid) return; wordsSaid = said; anew(true);
    el.words.classList.toggle('on', !!o); root.classList.toggle('worded', !!o); root.classList.toggle('alone', !!o?.alone);
    hush();
    if (!o) return;
    el.premise.classList.remove('on'); hush();
    el.words.classList.toggle('long', o.text.length > 150);
    el.words.replaceChildren(...(o.title ? [h('h1', {}, o.title)] : []), h('p', {}, o.text), ...(o.foot ? [h('p', { class: 'foot' }, o.foot)] : []));
  };
  const hereName = h('span', { class: 'here-name' }), hereButton = h('button', { type: 'button', class: 'here-button', 'aria-haspopup': 'dialog' }, h('span', { class: 'unseen' }, 'You are in '), hereName); let hereRun: (() => void) | undefined;
  hereButton.addEventListener('click', () => { try { hereRun?.(); } catch (e) { wrong(e); } }); el.here.append(hereButton);
  const here: Ui['here'] = (o) => { hereRun = o?.run; if (el.here.hidden !== !o) el.here.hidden = !o; if (o) { const name = plain(o.name); if (hereName.textContent !== name) hereName.textContent = name; } };
  const knob = h('i'); el.stick.append(knob);
  const stick: Ui['stick'] = (at) => {
    el.stick.classList.toggle('on', !!at); if (!at) return;
    const far = Math.hypot(at.dx, at.dy), k = far > 44 ? 44 / far : 1;
    el.stick.style.transform = `translate(${at.x}px,${at.y}px)`; knob.style.transform = `translate(${at.dx * k}px,${at.dy * k}px)`;
  };

  el.now.hidden = true; el.offer.hidden = true; el.here.hidden = true; more.hidden = true; measure();
  return { h, svg, button, claim, sheet, closeSheet, back: () => { const top = open[open.length - 1]; if (top) shut(top, true); }, get sheets() { return open.length; }, tell, wrong, ask, focus, now, offer, premise, words, walled: (on) => { anew(true); root.classList.toggle('walled', on); if (on) el.premise.classList.remove('on'); hush(); }, here, aside, stick, get reducedMotion() { return still.matches; }, get drafts() { return drafts; }, set drafts(d) { drafts = d; } };
}
