// Plays the local copy as a person would and keeps everything the page was sent and everything pressed, so the same minutes can be drawn again frame by frame.
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
import { createRequire } from 'node:module'; import fs from 'node:fs'; const { chromium } = createRequire(import.meta.url)('playwright');
fs.mkdirSync('build/play', { recursive: true }); const c = await chromium.launchPersistentContext('build/play/profile', { viewport: { width: 1920, height: 804 } }), p = c.pages()[0], T0 = Date.now(); const say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1), ...a);
await p.addInitScript(() => { const E = window.EventSource; window.kept = []; window.EventSource = class extends E { set onmessage(f) { super.onmessage = m => { window.kept.push([performance.now(), m.data]); f(m); }; } }; const F = window.fetch; window.fetch = async (u, o) => { const r = await F(u, o); if (/\/now$/.test(String(u))) { window.first = await r.clone().text(); window.kept = []; } return r; }; window.pressed = []; addEventListener('keydown', e => e.code === 'Space' && window.pressed.push([performance.now(), 'tap']), true); addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) window.pressed.push([performance.now(), b.dataset.do]); }, true); });
const text = () => p.evaluate(() => document.querySelector('#sheet').innerText.replace(/\n+/g, ' / ').slice(0, 420)); const save = async () => fs.writeFileSync('build/play/play.json', JSON.stringify(await p.evaluate(() => ({ first: window.first, kept: window.kept, pressed: window.pressed }))));
await p.goto('http://localhost:6240/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500); await p.click('text=Step onto the moor').catch(() => {}); await p.waitForTimeout(1500);
const press = async sel => { const b = p.locator(sel).first(); if (await b.count()) { await b.click({ timeout: 2000 }).catch(e => say('press failed', e.message.slice(0, 90))); return true; } return false; };
say(await text()); let raised = 0;
while (Date.now() - T0 < Number(process.argv[2] || 100) * 1000) {
  const s = await p.evaluate(() => { const t = document.querySelector('#sheet').innerText, b = [...document.querySelectorAll('#sheet [data-do]')].map(e => [e.innerText.trim(), e.dataset.do]), beat = b.find(x => x[0] === 'Keep a beat'), wit = b.find(x => /witness/.test(x[1])), walk = [...document.querySelectorAll('#sheet *')].filter(e => /almost in step/.test(e.innerText || '')).at(-1); let w = null; for (let e = walk; e && !w; e = e.parentElement) w = e.querySelector?.('[data-do*="go"]')?.dataset.do; return { t: t.slice(0, 200), beat: beat?.[1], wit: wit?.[1], w, dial: !!document.querySelector('#sheet [data-dial]'), toast: document.querySelector('#toast.on')?.innerText }; });
  if (s.toast) say('toast:', s.toast);
  if (s.wit) { say('witness', s.wit); await press(`#sheet [data-do='${s.wit}']`); raised++; await p.waitForTimeout(6000); await save(); say(await text()); if (raised >= 2) break; continue; }
  if (s.dial) { for (let i = 0; i < 8; i++) { await p.keyboard.press('Space'); await p.waitForTimeout(985); } say((await text()).slice(0, 160)); continue; }
  if (s.beat) { say('take up the beat'); await press(`#sheet [data-do='${s.beat}']`); await p.waitForTimeout(400); continue; }
  if (s.w && !globalThis.last?.includes(s.w)) { globalThis.last = [...(globalThis.last || []), s.w].slice(-1); say('walk', s.w); await press(`#sheet [data-do='${s.w}']`); }
  await p.waitForTimeout(1500);
}
await save(); say('end', await text()); await p.screenshot({ path: 'build/play/end.png' }); await c.close();
