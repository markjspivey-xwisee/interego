import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { sha256, voice } from '../src/bytes.js';
import { Pluriverse } from '../src/engine.js';
import { verifyPlay } from '../src/replay.js';
import { plainText, PAGE, renderPage } from '../tools/page.js';

// Nothing here is judged by the clock. This stops only what would never end, on a machine with other work to do.
vi.setConfig({ testTimeout: 60_000 });

const ROOT = fileURLToPath(new URL('../', import.meta.url)), html = await renderPage();
const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? '', markup = html.replace(script, '');

// ── a browser, if there is one ──────────────────────────────────────────────────────────

// Only what is used of it is written down here: the package is not one this repository asks for, and may not be there.
interface Touched { send(method: string, params: Record<string, unknown>): Promise<unknown> }
interface Tab {
  goto(url: string): Promise<unknown>; evaluate(code: string): Promise<unknown>; waitForFunction(code: string, arg: null, o: { timeout: number; polling: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>; addInitScript(code: string): Promise<void>; frames(): Tab[]; url(): string;
  on(what: 'pageerror', f: (e: Error) => void): void; on(what: 'request', f: (r: { url(): string }) => void): void; on(what: 'console', f: (m: { type(): string; text(): string }) => void): void;
}
interface Window1 { newPage(): Promise<Tab>; newCDPSession(p: Tab): Promise<Touched> }
interface Browser { newContext(o: Record<string, unknown>): Promise<Window1>; close(): Promise<void> }
interface Chromium { executablePath(): string; launch(o: { executablePath: string; args: string[] }): Promise<Browser> }

/** The installed Chromium, or why there is none. */
async function browser(): Promise<{ readonly chromium: Chromium; readonly path: string } | string> {
  const optional = 'playwright', got = await (import(optional) as Promise<{ chromium: Chromium }>).catch(() => null);
  if (!got) return 'playwright is not installed here';
  // The one its own version asks for, or whichever was put beside it: a machine that was given one browser has it under a plain name.
  const kept = process.env['PLAYWRIGHT_BROWSERS_PATH'] ?? '/opt/pw-browsers', path = [got.chromium.executablePath(), join(kept, 'chromium_headless_shell'), join(kept, 'chromium')].find((p) => p !== '' && existsSync(p));
  return path === undefined ? 'playwright is installed here, and no Chromium for it' : { chromium: got.chromium, path };
}
const found = await browser();

// ── what the file is ────────────────────────────────────────────────────────────────────

describe('the page as a file', () => {
  it('is what the source builds', () => {
    // Compared by hash, so that a difference is one line to read and not three megabytes.
    expect(sha256(readFileSync(PAGE, 'utf8')), 'It was built from other source. Build it again: npx tsx applications/pluriverse/tools/page.ts').toBe(sha256(html));
  });

  it('is one page with one script, which nothing inside it can end early', () => {
    expect(html.match(/<\/script/gi)).toHaveLength(1); expect(html.match(/<script/gi)?.length).toBeGreaterThanOrEqual(1);
    expect(markup.match(/<script/gi)).toHaveLength(1); expect(script).not.toContain('<!--'); expect(script.length).toBeGreaterThan(100_000);
    expect(() => new Script(script)).not.toThrow();
  });

  it('names whoever wrote the code in it, with their copyright and their terms', () => {
    const head = /^\s*\/\*!([^]*?)\*\//.exec(script)?.[1] ?? '', one = (s: string): string => s.replace(/^ \* ?/gm, '').replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim(), kept = one(head), from = new Set([...script.matchAll(/^ *\/\/ (?:.*\/)?node_modules\/((?:@[^/\n]+\/)?[^/\n]+)\//gm)].map((m) => m[1] as string));
    // The bundler writes above each file where it is from.
    expect(from.size).toBeGreaterThan(1); expect([...from]).toContain('@noble/curves');
    for (const name of ['', ...from]) {
      const said = readFileSync(join(ROOT, '../..', name === '' ? '' : `node_modules/${name}`, 'LICENSE'), 'utf8'), by = said.split('\n').filter((l) => /^copyright/i.test(l)), terms = said.slice(said.search(/^(?:Permission is hereby|This is free)/m));
      expect(kept).toContain(name === '' ? 'Interego' : name); for (const l of by) expect(kept).toContain(one(l)); expect(kept, `the terms of ${name}`).toContain(one(terms));
    }
  });

  it('is text to whatever reads the tree, and nothing in it passes for somebody\'s key', () => {
    // A stray control character makes it a binary file to git and to grep; and the pattern the privacy screen looks for a private key with is taken for one.
    expect(html.match(/[\u0000-\u0008\u000b-\u001f\u007f]/)).toBeNull(); expect(html.match(/-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/)).toBeNull();
    const dashes = '-'.repeat(5); expect(plainText(`a\u0000b\n"${dashes}BEGIN"`)).toBe('a\\x00b\n"\\x2d----BEGIN"');
  });

  it('asks no other host for anything', () => {
    // The markup and the style: nothing is linked, and every picture is written out where it is used.
    expect(markup).not.toMatch(/<link|<iframe|<img|@import|\ssrc=/i);
    expect([...markup.matchAll(/url\(\s*["']?([a-z]+:|\/|\w)/gi)].map((m) => m[1]).filter((x) => x !== 'data:')).toEqual([]);
    expect(markup.match(/https?:\/\/[^\s"'<>)]+/g)?.filter((x) => !x.startsWith('http://www.w3.org/')) ?? []).toEqual([]);
    // The script: a method may be called fetch, and the browser's own is never called.
    expect(script).not.toMatch(/(?<![.\w])fetch\((?![^)]*\)\s*\{)|XMLHttpRequest|EventSource|sendBeacon|importScripts|(?<![.\w])import\((?![^)]*\)\s*\{)/);
    expect(script.match(/new WebSocket\([^)]*\)/g), 'the relay is one that the reader names').toEqual(['new WebSocket(url)']);
  });

  it('knows no world by name except where the worlds are listed', () => {
    const names = new Set<string>(), ids = new Set<string>();
    const read = (x: unknown): void => {
      if (Array.isArray(x)) { x.forEach(read); return; } if (typeof x !== 'object' || x === null) return;
      const o = x as Record<string, unknown>; if (o['p'] === 'name' && typeof o['o'] === 'string') names.add(o['o']); if (typeof o['name'] === 'string') names.add(o['name']); if (typeof o['s'] === 'string' && typeof o['p'] === 'string') ids.add(o['s']);
      Object.values(o).forEach(read);
    };
    for (const f of readdirSync(join(ROOT, 'packs')).filter((x) => x.endsWith('.json'))) { const p = JSON.parse(readFileSync(join(ROOT, 'packs', f), 'utf8')) as { id: string; title: string }; ids.add(p.id); names.add(p.title); read(p); }
    // A name of one word may be a word of the language as well, which at the head of a sentence looks the same.
    const plain = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), several = [...names].filter((n) => /\s\S*[A-Z]/.test(n)), single = [...names].filter((n) => /^[A-Z][a-z]{3,}$/.test(n)), own = [...ids].filter((x) => x.includes('-'));
    expect(several.length).toBeGreaterThan(100); expect(single.length).toBeGreaterThan(20); expect(own.length).toBeGreaterThan(100);
    const looks = new RegExp(`(?<![\\w-])(?:${several.map(plain).join('|')})(?![\\w-])|(?:(?<=[a-z,;:(] )|(?<=['"\`]))(?:${single.map(plain).join('|')})(?![\\w-])|(?<=['"\`])(?:${own.map(plain).join('|')})(?=['"\`])`, 'g');
    const files = (readdirSync(ROOT, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(?:ts|html)$/.test(f) && !/^tests\/|node_modules/.test(f) && f !== 'packs/index.ts');
    expect(files.length).toBeGreaterThan(40);
    expect(files.flatMap((f) => [...readFileSync(join(ROOT, f), 'utf8').matchAll(looks)].map((m) => `${f}: ${m[0]}`))).toEqual([]);
    expect('Ask one of them, or the clerk, about it.'.match(looks)).toBeNull(); expect(`Ask ${several[0]} about it.`.match(looks)).toHaveLength(1);
  });
});

// ── what the page does under a thumb ────────────────────────────────────────────────────

/**
 * Every control that is shown, and what is wrong with it: outside the screen, under something else, or smaller than a fingertip. What has scrolled out of
 * its list can be scrolled back; what a sheet lies over is out of reach on purpose; a name inside a sentence is as high as the sentence.
 */
const CONTROLS = `(() => {
  const W = innerWidth, H = innerHeight, sheet = document.querySelector('.sheet:not([hidden]):not(.going)'), seen = [], wrong = [];
  for (const e of document.querySelectorAll('button, summary, input, select, textarea, a[href]')) {
    const style = getComputedStyle(e);
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('[inert], .going, p') || style.pointerEvents === 'none' || style.display === 'inline') continue;
    const label = e.closest('label'), q = (e.matches('[type=checkbox], [type=radio]') && label ? label : e).getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
    if (sheet && !e.closest('#sheets, #news') && y > sheet.getBoundingClientRect().top) continue;
    let away = false; for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (/auto|scroll/.test(o.overflowX + o.overflowY)) { const r = p.getBoundingClientRect(); if (q.top < r.top || q.bottom > r.bottom || q.left < r.left || q.right > r.right) away = true; } }
    if (away) continue;
    const name = (e.innerText || e.getAttribute('aria-label') || e.name || e.className).replace(/\\s+/g, ' ').trim(), at = (dx, dy) => { const t = document.elementFromPoint(x + dx, y + dy); return !!t && (e.contains(t) || !!label && label.contains(t)); };
    seen.push(name);
    if (q.left < -1 || q.top < -1 || q.right > W + 1 || q.bottom > H + 1) wrong.push(name + ' is partly outside the screen');
    else if (!at(0, 0)) wrong.push(name + ' is under something else');
    else if ((q.height < 43.5 && !(at(0, -21) && at(0, 21))) || (q.width < 43.5 && !(at(-21, 0) && at(21, 0)))) wrong.push(name + ' is ' + Math.round(q.width) + ' by ' + Math.round(q.height));
  }
  return { seen, wrong };
})()`;
const SHEET = `document.querySelector('.sheet:not([hidden]):not(.going)')`;

describe('the page in a browser', () => {
  it('plays the opening by touch on a phone, and Node replays the run it keeps to the same end', async ({ skip }) => {
    if (typeof found === 'string') { skip(`Not tried: ${found}.`); return; }
    const server = createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }); await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
    // There is no graphics card to count on, so it is drawn by the processor.
    const b = await found.chromium.launch({ executablePath: found.path, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
      const own = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, tab = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, reducedMotion: 'reduce' }), p = await tab.newPage(), hand = await tab.newCDPSession(p);
      const errors: string[] = [], asked: string[] = [];
      p.on('pageerror', (e) => { errors.push(e.message); }); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('request', (r) => { if (!/^(?:data|blob):/.test(r.url())) asked.push(r.url()); });
      const ask = async <T>(code: string): Promise<T> => await p.evaluate(code) as T, until = (code: string, timeout = 60_000): Promise<unknown> => p.waitForFunction(code, null, { timeout, polling: 100 });
      const points = (at: readonly (readonly [number, number])[]): { x: number; y: number }[] => at.map(([x, y]) => ({ x, y })), touch = (type: string, at: readonly (readonly [number, number])[]): Promise<unknown> => hand.send('Input.dispatchTouchEvent', { type, touchPoints: points(at) });
      // Down and up are sent together: each is answered after a frame, and a frame drawn like this takes longer than a tap.
      const tap = async (element: string): Promise<void> => {
        const at = await ask<[number, number] | null>(`(() => { const e = ${element}; if (!e) return null; const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; })()`); if (!at) throw new Error(`There is nothing to press: ${element}`);
        await Promise.all([touch('touchStart', [at]), touch('touchEnd', [])]); await p.waitForTimeout(300);
      };
      const looked: string[] = [], look = async (when: string): Promise<readonly string[]> => { await p.waitForTimeout(300); const { seen, wrong } = await ask<{ seen: string[]; wrong: string[] }>(CONTROLS); looked.push(...wrong.map((w) => `${when}: ${w}`)); return seen; };

      await p.addInitScript(`localStorage.setItem('plv.fine', '6')`); await p.goto(own); await until(`window.__plv && __plv.ready && __plv.info().firstSplats && document.querySelector('#offer .big')?.checkVisibility()`, 90_000);
      // The first moment is the world, one line about it and one thing to do, with the sound in the corner for whoever wants it: it is off until then.
      const plainly = (t: string): string => t.replace(/\d+/g, 'some'); // Whoever it leads to may take a step meanwhile.
      expect([...await look('at first')].map(plainly).sort()).toEqual([plainly(await ask<string>(`document.querySelector('#offer .big').innerText.replace(/\\s+/g, ' ').trim()`)), 'Turn the sound on'].sort()); expect(await ask<string>(`[...document.querySelectorAll('#premise.on')].map((e) => e.innerText).join('')`)).not.toBe('');
      expect(await ask<string>(`[...document.querySelectorAll('#now, #bar, #corner, #news')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.innerText).join('')`)).toBe('');

      // The big button leads through the opening. What it opens is read and closed. Time on the way is let go by faster than it would.
      let presses = 0, sheets = 0; const changed = (): Promise<boolean> => ask<boolean>('__plv.app.session.changed');
      while (presses < 16 && !await changed()) {
        if (await ask<boolean>(`!!${SHEET}`)) { sheets++; await look(`sheet ${sheets}`); await tap(`${SHEET}.querySelector('.close')`); await until(`!${SHEET}`); continue; }
        await until(`document.querySelector('#offer .big')`); await look(`press ${presses}`); await tap(`document.querySelector('#offer .big')`); presses++;
        await ask(`(() => { for (let i = 0; i < 80 && (i < 3 || __plv.info().act !== 'still'); i++) __plv.step(10); })()`); await p.waitForTimeout(700);
      }
      expect(await changed(), `nothing was done in ${presses} presses`).toBe(true); expect(presses).toBeGreaterThan(2); expect(sheets).toBeGreaterThan(0);

      // A thumb on the left of the world walks: one way or, where a stone stands in it, the other.
      const where = (): Promise<[number, number, number]> => ask('__plv.info().at'), from = await where(), gone = async (): Promise<number> => { const to = await where(); return Math.hypot(to[0] - from[0], to[2] - from[2]); };
      for (const way of [-1, 1]) { if (await gone() > 300) break; await touch('touchStart', [[90, 560]]); for (const n of [20, 40, 60]) await touch('touchMove', [[90, 560 + way * n]]); await p.waitForTimeout(400); await ask('__plv.step(20)'); await touch('touchEnd', []); await p.waitForTimeout(300); }
      expect(await gone()).toBeGreaterThan(300);

      // Going to look at the other universes keeps what was done.
      const named = (t: string, inside: string): string => `[...document.querySelectorAll('${inside} button')].find((e) => e.innerText.trim() === '${t}')`;
      if (!await ask<boolean>(`!!${named('Loom', '#bar')}`)) await tap(named('Everything', '#corner'));
      await look('everything'); await tap(named('Loom', '#bar')); await until(`__plv.info().surface === 'loom' && !__plv.app.session?.changed`); await p.waitForTimeout(1500); await look('the Loom');
      const kept = await ask<{ u: string; hash: string; text: string; runs: { id: string; to: string }[] }>(`(() => { const { plv, u } = __plv.app; return { u, hash: plv.view(u).hash, text: plv.copyText([u]), runs: [...plv.store.commits.values()].filter((c) => c.play && c.author === plv.me.pub).map((c) => ({ id: c.id, to: c.play.to })) }; })()`);
      expect(errors).toEqual([]); expect(await ask<string[]>('[...__plv.errors]')).toEqual([]); expect(looked).toEqual([]); expect(asked.filter((u) => !u.startsWith(own))).toEqual([]);

      // Somebody else, who has only the text of it, reads the same world and comes to the same end.
      const other = new Pluriverse(voice('somebody who was not there')); expect(other.takeIn(kept.text).refused).toEqual([]);
      expect(kept.runs.length).toBeGreaterThan(0); expect(other.view(kept.u).hash).toBe(kept.hash);
      for (const run of kept.runs) {
        const c = other.store.commits.get(run.id)!, said = verifyPlay(other.store, c); expect([said.result, said.got], said.why).toEqual(['same', run.to]);
        // The same run with its last step left out does not pass for it.
        expect(verifyPlay(other.store, { ...c, play: { ...c.play!, log: c.play!.log.slice(0, -1) } }).result).toBe('different');
      }
    } finally { await b.close(); server.closeAllConnections(); server.close(); }
  }, 240_000);

  it('takes an answer in a frame that allows neither forms nor files, and does not say that a file was saved', async ({ skip }) => {
    if (typeof found === 'string') { skip(`Not tried: ${found}.`); return; }
    const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/in' ? html : '<!doctype html><iframe sandbox="allow-scripts allow-same-origin" src="/in" style="width:380px;height:700px"></iframe>'); }); await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
    const b = await found.chromium.launch({ executablePath: found.path, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
      const p = await (await b.newContext({ viewport: { width: 400, height: 720 }, reducedMotion: 'reduce' })).newPage(); await p.addInitScript(`localStorage.setItem('plv.fine', '6')`); await p.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      const at = p.frames().find((f) => f.url().endsWith('/in'))!, until = (code: string): Promise<unknown> => at.waitForFunction(code, null, { timeout: 90_000, polling: 100 }), press = (says: string): string => `[...${SHEET}.querySelectorAll('button')].find((e) => e.innerText.trim() === '${says}').click()`;
      await until('window.__plv && __plv.ready'); await at.evaluate('void __plv.app.callMe()'); await until(`${SHEET}?.querySelector('input')`); await at.evaluate(`${SHEET}.querySelector('input').value = 'Ada'; ${press('Call me that')}`); await until('__plv.app.named');
      await at.evaluate('__plv.app.openKey()'); await until(`${SHEET}?.innerText.includes('Save the key')`); await at.evaluate(press('Save the key')); await until(`${SHEET}?.querySelector('textarea')?.value.includes('Ada')`);
      expect(await at.evaluate(`document.querySelector('#news').innerText`)).not.toMatch(/Saved/);

      // What is half written about one world is not put under the same question about another, and is there when the first is asked again.
      await until('__plv.app.plv.cards().length > 1'); const [one, two] = await at.evaluate('__plv.app.plv.cards().slice(0, 2).map((c) => c.u)') as string[], fork = (u: string): Promise<unknown> => at.evaluate(`(() => { const a = __plv.app; while (a.ui.sheets > 0) a.ui.closeSheet(); void a.act(a.plv.acts('${u}').find((x) => x.act === 'fork')); })()`), field = `${SHEET}?.querySelector('input')`, held = (): Promise<unknown> => at.evaluate(`${field}.value`);
      await fork(one!); await until(field); await at.evaluate(`(() => { const e = ${field}; e.value = 'Half of a name'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`); await p.waitForTimeout(300);
      await at.evaluate('window.before = true; setTimeout(() => { location.reload(); })'); await until(`!window.before && window.__plv && __plv.ready && [${JSON.stringify(one)}, ${JSON.stringify(two)}].every((u) => __plv.app.plv.cards().some((c) => c.u === u))`);
      await fork(two!); await until(field); expect(await held()).toBe(''); await fork(one!); await until(field); expect(await held()).toBe('Half of a name');
      // Nor is it thrown away by whoever puts the sheet away by hand.
      await at.evaluate(`${SHEET}.querySelector('.sheet-head .close').click()`); await until(`!${SHEET}`); await fork(one!); await until(field); expect(await held()).toBe('Half of a name'); await at.evaluate('while (__plv.app.ui.sheets > 0) __plv.app.ui.closeSheet()'); await until(`!${SHEET}`);

      // A warning that is too long for the button in large letters is read whole before anything is done.
      const long = 'It cannot be undone, and somebody will miss it. '.repeat(8).trim(), big = `document.querySelector('#offer .big')`;
      await at.evaluate(`(() => { const { ui } = __plv.app, real = ui.offer; ui.offer = () => {}; document.documentElement.style.fontSize = '32px'; window.put = (note, label = 'Burn it') => real({ label, note, run: () => { window.burnt = (window.burnt ?? 0) + 1; } }); put(${JSON.stringify(long)}); })()`);
      await until(`${big}.classList.contains('cut')`); await p.waitForTimeout(1000); await at.evaluate(`${big}.click()`); await until(SHEET); expect(await at.evaluate(`[window.burnt ?? 0, ${SHEET}.innerText.includes(${JSON.stringify(long)})]`)).toEqual([0, true]);
      await at.evaluate(press('Burn it')); await until('window.burnt === 1'); await until(`!${SHEET}`); await at.evaluate(`put('It is gone.')`); await until(`!${big}.classList.contains('cut')`);
      // A finger that came down before the button said something else meant what it said before, however late a slow page hears of it.
      const touch = (then: string): string => `(() => { const b = ${big}, wait = (ms) => { for (const t = performance.now(); performance.now() - t < ms;); }; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); ${then} b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); return window.burnt; })()`;
      await p.waitForTimeout(700); expect(await at.evaluate(touch(`put('', 'Burn the other'); wait(700);`))).toBe(1); await p.waitForTimeout(900); expect(await at.evaluate(touch(''))).toBe(2);
      // A ship's name is leaned on where that can be, and is without its stars where it cannot.
      expect(await at.evaluate(`(() => { put('The *Punctual* comes in', 'Board the *Punctual*'); return [__plv.app.ui.h('p', {}, 'Hand on the *Punctual*, 5*6*7').innerHTML, ${big}.innerText.includes('*')]; })()`)).toEqual(['Hand on the <em>Punctual</em>, 5*6*7', false]);
      expect(await at.evaluate('[...__plv.errors]')).toEqual([]);
    } finally { await b.close(); server.closeAllConnections(); server.close(); }
  }, 240_000);
});
