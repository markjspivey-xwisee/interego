/**
 * Small DOM parts: elements, sheets, buttons, a line of news, and the few instruments that lie over the world. Text is always set as text, never as markup.
 * The frame they live in, and every class name worth using, is in page.html.
 */
import { Refusal } from '../src/bytes.js';

export type Child = Node | string | null | undefined | false;
export type Attrs = Readonly<Record<string, unknown>>;
export interface Field { readonly id: string; readonly label: string; readonly hint?: string; readonly value?: string; readonly long?: boolean; readonly need?: boolean; readonly options?: readonly { readonly value: string; readonly label: string }[] }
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
  sheet(title: string, body: readonly Child[], o?: { readonly foot?: readonly Child[]; readonly onClose?: () => void }): { close(): void; readonly body: HTMLElement };
  closeSheet(): void;
  /** One line of news. Refusals say why and what next. */
  tell(text: string, o?: { readonly tone?: 'plain' | 'good' | 'refused'; readonly act?: { readonly label: string; readonly run: () => void } }): void;
  /** Tells anything thrown, in its own words. */
  wrong(e: unknown): void;
  /** Asks in a sheet, over the one that is open, which is there again afterwards. Null when it is closed without an answer. */
  ask(title: string, fields: readonly Field[], submit: string, means?: string): Promise<Record<string, string> | null>;
  /** A focus bar: 0..1000, in words. The figure itself is there when it is tapped. */
  focus(n: number, who: number): HTMLElement;
  /**
   * The line at the top of the world: one thing to do next. `go` takes you there. `soon` is what is about to happen by itself: `left` runs from 1 to 0.
   * Safe to call every frame: only what is different is written.
   */
  now(o: { readonly text: string; readonly go?: () => void; /** The big button goes there too, so the line does not offer it in words a second time. */ readonly below?: boolean; readonly soon?: { readonly text: string; readonly left: number; readonly grave?: boolean } } | null): void;
  /** The one big button above the thumb. Not ready: it stays, says what is missing, and pressing it says so in full. Safe to call every frame. */
  offer(o: { readonly label: string; readonly note?: string; readonly ready?: boolean; readonly run: () => void | Promise<void>; readonly more?: { readonly label: string; readonly run: () => void } } | null): void;
  /** The world's own sentence, large, until the first step or until null. */
  premise(title: string, text: string | null): void;
  /** The thumb stick, in CSS pixels: where the thumb came down and where it is now. */
  stick(at: { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number } | null): void;
  readonly reducedMotion: boolean;
}

/** What a focus number means, in a word or two. */
export const clarity = (n: number): string => (n < 200 ? 'mist' : n < 400 ? 'a sketch' : n < 600 ? 'taking shape' : n < 800 ? 'clear' : 'settled');
const voices = (n: number): string => (n === 1 ? '1 voice' : `${n} voices`);
const SVG = 'http://www.w3.org/2000/svg';

function dress(el: Element, attrs: Attrs, children: readonly Child[]): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (k === 'value' && 'value' in el) (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
}

export function makeUi(root: HTMLElement): Ui {
  const doc = root.ownerDocument, win = doc.defaultView ?? window;
  const part = <T extends HTMLElement>(id: string): T => {
    const el = root.querySelector<T>(`#${id}`);
    if (!el) throw new Refusal('no-frame', `The page has no part called ${id}.`, 'Build the page again from page.html.');
    return el;
  };
  const el = { now: part('now'), news: part('news'), offer: part('offer'), sheets: part('sheets'), premise: part('premise'), stick: part('stick'), low: part('low') };
  const still = win.matchMedia('(prefers-reduced-motion: reduce)');

  const h: Ui['h'] = (tag, attrs = {}, ...children) => { const e = doc.createElement(tag); dress(e, attrs, children); return e; };
  const svg: Ui['svg'] = (tag, attrs = {}, ...children) => { const e = doc.createElementNS(SVG, tag); dress(e, attrs, children); return e; };

  // What stands at the top and the bottom is measured, so that sheets and pages can stop short of it at any size of type.
  const measure = (): void => {
    const box = root.getBoundingClientRect(), now = el.now.getBoundingClientRect(), low = el.low.getBoundingClientRect(), news = el.news.getBoundingClientRect();
    root.style.setProperty('--now', `${Math.ceil(now.height ? now.bottom - box.top : 0)}px`);
    root.style.setProperty('--news', `${Math.ceil(news.height)}px`);
    root.style.setProperty('--low', `${Math.ceil(low.height ? box.bottom - low.top : 0)}px`);
  };
  const sizes = new ResizeObserver(measure);
  for (const e of [root, el.now, el.news, el.low]) sizes.observe(e);

  // ── news ──
  let hush = 0, ends = 0, left = 0;
  const quiet = (): void => { win.clearTimeout(hush); el.news.classList.remove('on'); };
  const wait = (ms: number): void => { win.clearTimeout(hush); ends = win.performance.now() + ms; hush = win.setTimeout(quiet, ms); };
  for (const [e, hold] of [['pointerenter', true], ['focusin', true], ['pointerleave', false], ['focusout', false]] as const) {
    el.news.addEventListener(e, () => { if (hold) { win.clearTimeout(hush); left = Math.max(2500, ends - win.performance.now()); } else wait(left); });
  }
  const tell: Ui['tell'] = (text, o = {}) => {
    const { act, tone = 'plain' } = o;
    el.news.dataset['tone'] = tone;
    el.news.setAttribute('role', tone === 'refused' ? 'alert' : 'status');
    el.news.replaceChildren(h('p', {}, text), ...(act ? [h('button', { type: 'button', class: 'word', onclick: () => { quiet(); act.run(); } }, act.label)] : []));
    el.news.classList.remove('on'); void el.news.offsetWidth; el.news.classList.add('on');
    left = 3200 + text.length * 55 + (act ? 3000 : 0); wait(left);
  };
  const wrong = (e: unknown): void => {
    if (e instanceof Refusal) { tell(`${e.message} ${e.next}`.trim(), { tone: 'refused' }); return; }
    tell('Something in the page failed. What you kept is safe; try that again, or load the page afresh.', { tone: 'refused' });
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

  // ── sheets ──
  interface Open { readonly el: HTMLElement; readonly from: Element | null; readonly onClose: (() => void) | undefined }
  /** The one shown is last. Only a question lies over another sheet. */
  const open: Open[] = [];
  const show = (): void => {
    const top = open[open.length - 1];
    for (const s of open) s.el.hidden = s !== top;
    root.classList.toggle('has-sheet', !!top);
  };
  const shut = (s: Open): void => {
    const i = open.indexOf(s); if (i < 0) return;
    const over = open.splice(i);
    const top = open.length === 0 ? over[over.length - 1] : undefined, back = s.from;
    show();
    for (const x of over) { if (x !== top) x.el.remove(); x.onClose?.(); }
    // A closing sheet has already given up its place; what is left of it only fades.
    if (top) { top.el.classList.add('going'); top.el.inert = true; if (still.matches) top.el.remove(); else { win.setTimeout(() => top.el.remove(), 260); } }
    if (back instanceof HTMLElement && back.isConnected && root.contains(back)) back.focus({ preventScroll: true });
  };
  const closeSheet = (): void => { const first = open[0]; if (first) shut(first); };
  const lay = (title: string, body: readonly Child[], o: { readonly foot?: readonly Child[]; readonly onClose?: () => void; readonly over?: boolean }): { readonly s: Open; readonly body: HTMLElement } => {
    const from = o.over || !open[0] ? doc.activeElement : open[0].from, fresh = open.length === 0;
    if (!o.over) for (const x of open.splice(0)) { x.el.remove(); x.onClose?.(); }
    const inner = h('div', { class: 'sheet-body', tabindex: '-1' }), head = h('h2', { tabindex: '-1' }, title);
    dress(inner, {}, body);
    const bar = h('header', { class: 'sheet-head' }, head, h('button', { type: 'button', class: 'word close', onclick: () => shut(s) }, o.over ? 'Back' : 'Close'));
    const foot = o.foot?.some(Boolean) ? h('footer', { class: 'sheet-foot' }) : null;
    if (foot) dress(foot, {}, o.foot ?? []);
    const sheet = h('section', { class: `sheet${fresh ? ' coming' : ''}`, role: 'dialog', 'aria-label': title }, bar, inner, foot);
    const s: Open = { el: sheet, from, onClose: o.onClose };
    // On a phone the head can be drawn down to put the sheet away.
    let y0 = -1;
    bar.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !(e.target as Element).closest('button')) { y0 = e.clientY; bar.setPointerCapture(e.pointerId); sheet.classList.add('drawn'); } });
    bar.addEventListener('pointermove', (e) => { if (y0 >= 0) sheet.style.setProperty('--drag', `${Math.max(0, e.clientY - y0)}px`); });
    const drop = (e: PointerEvent): void => { if (y0 < 0) return; const far = e.clientY - y0; y0 = -1; sheet.classList.remove('drawn'); if (e.type === 'pointerup' && far > 70) shut(s); else sheet.style.removeProperty('--drag'); };
    bar.addEventListener('pointerup', drop); bar.addEventListener('pointercancel', drop);
    open.push(s); el.sheets.append(sheet); show();
    head.focus({ preventScroll: true });
    return { s, body: inner };
  };
  const sheet: Ui['sheet'] = (title, body, o = {}) => { const { s, body: inner } = lay(title, body, o); return { close: () => shut(s), body: inner }; };
  doc.addEventListener('keydown', (e) => { const top = open[open.length - 1]; if (e.key === 'Escape' && top && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); shut(top); } });

  const ask: Ui['ask'] = (title, fields, submit, means) => new Promise((done) => {
    const box = (f: Field): HTMLElement => {
      const id = `f-${f.id}`, hint = f.hint ? h('span', { class: 'hint', id: `${id}-hint` }, f.hint) : null, common = { id, name: f.id, required: f.need, 'aria-describedby': hint ? `${id}-hint` : undefined };
      if (f.options && f.options.length <= 6) {
        return h('fieldset', { class: 'field pick' }, h('legend', {}, f.label), hint,
          ...f.options.map((o, i) => h('label', {}, h('input', { type: 'radio', name: f.id, value: o.value, checked: f.value === undefined ? i === 0 && f.need !== false : o.value === f.value }), h('span', {}, o.label))));
      }
      const input = f.options ? h('select', common, ...f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)))
        : f.long ? h('textarea', { ...common, rows: '4', value: f.value ?? '' }) : h('input', { ...common, type: 'text', autocomplete: 'off', value: f.value ?? '' });
      return h('div', { class: 'field' }, h('label', { for: id }, f.label), hint, input);
    };
    let said: Record<string, string> | null = null;
    const form = h('form', { class: 'form', novalidate: true }, means ? h('p', { class: 'note' }, means) : null, ...fields.map(box));
    const send = h('button', { type: 'submit', class: 'btn main', form: 'ask' }, h('span', {}, submit));
    form.id = 'ask';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(form), out: Record<string, string> = {};
      for (const f of fields) out[f.id] = String(data.get(f.id) ?? '').trim();
      const short = fields.find((f) => f.need && !out[f.id]);
      if (short) { tell(`${short.label} is still empty. ${short.hint ?? 'It cannot be done without that.'}`, { tone: 'refused' }); form.querySelector<HTMLElement>(`[name="${CSS.escape(short.id)}"]`)?.focus(); return; }
      said = out; shut(s);
    });
    const { s } = lay(title, [form], { foot: [send], over: true, onClose: () => done(said) });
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
  let nowSaid = '', go: (() => void) | undefined;
  nowButton.addEventListener('click', () => { try { go?.(); } catch (e) { wrong(e); } });
  const now: Ui['now'] = (o) => {
    go = o?.go;
    const said = o ? JSON.stringify([o.text, !!o.go, !!o.below, o.soon?.text, o.soon ? Math.round(o.soon.left * 200) : 0, !!o.soon?.grave]) : '';
    if (said === nowSaid) return;
    nowSaid = said; el.now.hidden = !o;
    if (!o) return;
    if (nowText.textContent !== o.text) nowText.textContent = o.text;
    nowButton.disabled = !o.go; nowGo.hidden = !o.go || !!o.below; soon.hidden = !o.soon;
    if (o.soon) { if (soonText.textContent !== o.soon.text) soonText.textContent = o.soon.text; soon.classList.toggle('grave', !!o.soon.grave); soonLine.style.setProperty('--left', String(Math.max(0, Math.min(1, o.soon.left)))); }
  };
  const big = h('button', { type: 'button', class: 'big' }), bigLabel = h('span', { class: 'big-label' }), bigNote = h('span', { class: 'big-note' }), more = h('button', { type: 'button', class: 'word more' });
  big.append(h('kbd', { 'aria-hidden': 'true' }, 'E'), h('span', { class: 'big-words' }, bigLabel, bigNote));
  el.offer.append(more, big);
  let offered: Parameters<Ui['offer']>[0] = null, offerSaid = '';
  big.addEventListener('click', () => { const o = offered; if (!o) return; if (o.ready === false) tell(o.note ?? 'Not yet.', { tone: 'refused' }); else press(big, o.run); });
  more.addEventListener('click', () => { try { offered?.more?.run(); } catch (e) { wrong(e); } });
  const offer: Ui['offer'] = (o) => {
    offered = o;
    const said = o ? JSON.stringify([o.label, o.note, o.ready, o.more?.label]) : '';
    if (said === offerSaid) return;
    offerSaid = said; el.offer.hidden = !o;
    if (!o) return;
    bigLabel.textContent = o.label; bigNote.textContent = o.note ?? ''; bigNote.hidden = !o.note;
    big.classList.toggle('unready', o.ready === false);
    more.textContent = o.more?.label ?? ''; more.hidden = !o.more;
  };
  const premise: Ui['premise'] = (title, text) => {
    if (text === null) { el.premise.classList.remove('on'); return; }
    el.premise.replaceChildren(h('h1', {}, title), h('p', {}, text));
    el.premise.classList.add('on');
  };
  const knob = h('i'); el.stick.append(knob);
  const stick: Ui['stick'] = (at) => {
    el.stick.classList.toggle('on', !!at); if (!at) return;
    const far = Math.hypot(at.dx, at.dy), k = far > 44 ? 44 / far : 1;
    el.stick.style.transform = `translate(${at.x}px,${at.y}px)`; knob.style.transform = `translate(${at.dx * k}px,${at.dy * k}px)`;
  };

  el.now.hidden = true; el.offer.hidden = true; measure();
  return { h, svg, button, claim, sheet, closeSheet, tell, wrong, ask, focus, now, offer, premise, stick, get reducedMotion() { return still.matches; } };
}
