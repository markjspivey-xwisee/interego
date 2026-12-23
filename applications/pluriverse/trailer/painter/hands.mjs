#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/* global __film, __plv -- in the page: the first is put there below, the second by the page itself */
/**
 * Films the real page, with its interface, and a drawn fingertip where a hand uses it.
 *
 *   node hands.mjs <shot> [--from 0 --to 47] [--stills 0,24] [--moments 1] [--fine 0..7] [--clip] [--out dir] [--again] [--look]
 *
 * <shot> is a name in build/shots/ or a path to a JSON file. The page is the built one (docs/applications/pluriverse/index.html, or PLV_PAGE), opened in Chromium. Its clock is ours: performance.now, Date.now, timers, animation
 * frames and the page's own CSS movements go forward by exactly one film frame at a time, however long a picture takes to draw, so nothing is slow or skipped. What happens is the same each time; the pictures of the page itself differ slightly from one run to the next. Touches are real touches,
 * sent the way a phone sends them; the fingertip is drawn over the page at the same place and is all that is added.
 *
 *   { "name", "seconds", "fps": 24, "about",
 *     "view": { "w": 405, "h": 720, "dpr": 2.6667, "touch": true },      // CSS pixels and how many real ones to each
 *     "open": "Latterlight",                                             // the universe to go to first, by its name
 *     "voice": "traveller 7716",                                         // or whose key: the same words as a shot's own `voice`, and it is the same person
 *     "seed": 1893,                                                      // who is walking: another number is another person
 *     "before": [ ...steps without a time ],                             // done before the film begins, as fast as they go, and not filmed
 *     "hands": [ { "at": 0.5, "tap": "#offer button" }, { "at": 2, "drag": [[200,300],[80,300]], "for": 0.7 }, { "at": 4, "hold": [x,y], "for": 1 } ],
 *     "moments": 1 }                                                     // more than 1 blurs what moves, as a shutter open half the time does; each costs a picture
 * A tap may also have "rest": seconds the finger lies there before it goes down, and "from": [right, down], from where it comes, in CSS pixels.
 * What is touched: [x, y] in CSS pixels, a CSS selector, or { "says": "words on a button" }. Steps before the film may also be { "wait": seconds }, { "go": [x, z] } (walks there by the engine's own
 * steps), { "deed": "vouch", "on": "sworn-bridge" }, { "js": "..." }, { "look": true }, or a tap with "until" (below). --look lists every button that is there when the film begins, with its place.
 */
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { BUILD, PAGE, SOFT, chromium } from './engine.mjs';
const a = process.argv.slice(2), has = (k) => a.includes(`--${k}`), val = (k, d) => { const i = a.indexOf(`--${k}`); return i < 0 ? d : a[i + 1]; }, which = a[0];
if (!which || which.startsWith('--')) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].split('/**')[1].replace(/^ \* ?/gm, '')); process.exit(1); }
const file = which.endsWith('.json') && fs.existsSync(which) ? which : path.join(BUILD, 'shots', which.replace(/\.json$/, '') + '.json'), shot = JSON.parse(fs.readFileSync(file, 'utf8')); shot.name ??= path.basename(file, '.json');
const html = fs.readFileSync(PAGE, 'utf8');
const fps = shot.fps ?? 24, total = Math.round(shot.seconds * fps), view = { w: 405, h: 720, dpr: 2.6667, touch: true, ...shot.view }, moments = +val('moments', shot.moments ?? 1), fine = +val('fine', shot.fine ?? 0);
const dir = path.resolve(val('out', path.join(BUILD, 'painter/out', shot.name))); fs.mkdirSync(dir, { recursive: true });
const sign = crypto.createHash('sha256').update(JSON.stringify([shot, moments, fine])).update(html).update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex'), was = path.join(dir, 'made.json'), there = () => fs.readdirSync(dir).filter((f) => /^f\d{5}\.png$/.test(f));
if (has('again') || (fs.existsSync(was) && JSON.parse(fs.readFileSync(was, 'utf8')).sign !== sign)) for (const f of there()) fs.unlinkSync(path.join(dir, f)); fs.writeFileSync(was, JSON.stringify({ sign, page: PAGE, shot, moments, fine }, null, 1));
const stills = val('stills')?.split(',').map(Number), from = +val('from', 0), to = Math.min(total - 1, +val('to', total - 1)), want = new Set((stills ?? Array.from({ length: to - from + 1 }, (_, i) => from + i)).filter((f) => !fs.existsSync(path.join(dir, `f${String(f).padStart(5, '0')}.png`)))), last = Math.max(-1, ...want);

/** The page's clock. Runs before anything of the page does. */
const clock = ({ fine, seed: from, mine }) => {
  try { localStorage.setItem('plv.fine', String(fine)); } catch { /* It measures afresh. */ }
  const base = 1767225600000; let now = 0, n = 1; const timers = new Map(), stamps = new WeakMap(), moves = new Map(); let frames = new Map(); const nap = MessageChannel;
  performance.now = () => now; Date.now = () => base + Math.round(now); const RealDate = Date; globalThis.Date = new Proxy(RealDate, { construct: (T, x) => (x.length ? new T(...x) : new T(base + Math.round(now))), apply: () => new RealDate(base + Math.round(now)).toString() });
  globalThis.setTimeout = (f, ms = 0, ...x) => { const id = n++; timers.set(id, { at: now + Math.max(0, +ms || 0), f, x }); return id; }; globalThis.setInterval = (f, ms = 0, ...x) => { const id = n++, every = Math.max(4, +ms || 0); timers.set(id, { at: now + every, f, x, every }); return id; };
  globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); }; globalThis.requestAnimationFrame = (f) => { const id = n++; frames.set(id, f); return id; }; globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
  globalThis.requestIdleCallback = (f) => setTimeout(() => f({ didTimeout: false, timeRemaining: () => 40 }), 1); globalThis.cancelIdleCallback = clearTimeout;
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { if (!stamps.has(this)) stamps.set(this, now); return stamps.get(this); } }); for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'click']) addEventListener(t, (e) => void e.timeStamp, true);
  // Where there is no worker the painter puts its strokes in order itself, before the picture and not a picture late.
  globalThis.Worker = class { constructor() { throw new Error('none here'); } };
  let seed = from; Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // Whoever is walking has a key of their own, and is drawn by it. Here it is always the same one, so that a shot shows the same person twice.
  crypto.getRandomValues = (x) => { if (mine && x.byteLength === 32) { new Uint8Array(x.buffer, x.byteOffset, 32).set(mine); mine = null; return x; } const b = new Uint8Array(x.buffer, x.byteOffset, x.byteLength); for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256); return x; };
  // While nothing is being filmed the page runs just as it does otherwise, but its strokes are not drawn: that is where all the time goes.
  let blind = true; for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const real = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...x) { if (!blind) real.apply(this, x); }; }
  const fire = (f, x) => { try { if (typeof f === 'function') f(...x); } catch (e) { reportError(e); } }, breathe = () => new Promise((ok) => { const c = new nap(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });
  const css = () => { for (const m of document.getAnimations()) { if (!moves.has(m)) { moves.set(m, now - Number(m.currentTime ?? 0)); m.pause(); } const t = now - moves.get(m), end = Number(m.effect?.getComputedTiming().endTime ?? 0); if (t >= end) { moves.delete(m); try { m.finish(); } catch { m.cancel(); } } else m.currentTime = t; } };
  globalThis.__film = { now: () => now, async tick(ms, draw = false) { blind = !draw; const end = now + ms; for (let k = 0; k < 2000; k++) { let next = null; for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t]; if (!next) break; const [id, t] = next; now = Math.max(now, t.at); if (t.every) t.at = now + t.every; else timers.delete(id); fire(t.f, t.x); await breathe(); } now = end; css(); { const f = frames; frames = new Map(); for (const g of f.values()) fire(g, [now]); } await breathe(); css(); } };
  // The fingertip: a soft round of light with the weight of a thumb, that closes a little when it presses. In a shadow of its own, and nothing can touch it.
  addEventListener('DOMContentLoaded', () => { const host = document.createElement('div'); host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;contain:strict'; host.setAttribute('aria-hidden', 'true'); const s = host.attachShadow({ mode: 'closed' }); s.innerHTML = '<style>i{position:absolute;left:0;top:0;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;opacity:0;background:radial-gradient(circle at 50% 46%,rgba(255,244,226,.62) 0,rgba(255,238,214,.50) 42%,rgba(255,232,204,.26) 62%,rgba(255,232,204,0) 72%);box-shadow:0 5px 16px rgba(10,8,20,.30)}b{position:absolute;left:0;top:0;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;opacity:0;border:1.5px solid rgba(255,244,226,.9);box-sizing:border-box}</style><i></i><b></b>'; const i = s.querySelector('i'), b = s.querySelector('b'); document.documentElement.append(host); globalThis.__film.finger = (x, y, seen, press, ring) => { i.style.opacity = seen; i.style.transform = `translate(${x}px,${y}px) scale(${1.12 - 0.26 * press})`; b.style.opacity = ring > 0 && ring < 1 ? 0.7 * (1 - ring) ** 1.5 : 0; b.style.transform = `translate(${x}px,${y}px) scale(${0.8 + ring * 1.1})`; }; });
};
// The page's own first pack is chosen the way the page does it: nothing in the page is changed.
const srv = http.createServer((_q, s) => { s.setHeader('content-type', 'text/html'); s.end(html); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const b = await chromium(SOFT);
try {
  const ctx = await b.newContext({ viewport: { width: view.w, height: view.h }, deviceScaleFactor: view.dpr, hasTouch: view.touch, isMobile: view.touch }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p), t0 = Date.now();
  p.on('pageerror', (e) => console.log('page error: ' + e.message)); await p.addInitScript(clock, { fine, seed: shot.seed ?? 1893, mine: shot.voice ? [...crypto.createHash('sha256').update('pluriverse voice: ' + shot.voice).digest()] : null }); await p.goto(`http://127.0.0.1:${srv.address().port}/`);
  const tick = (ms, draw = false) => p.evaluate(([m, d]) => __film.tick(m, d), [ms, draw]), js = (s) => p.evaluate(s); let ready = false; for (let i = 0; i < 4000 && !ready; i++) { await tick(8); ready = await js('!!window.__plv?.ready'); }
  if (!ready) throw new Error('The page did not open.'); for (let i = 0; i < 12; i++) await tick(50);
  if (shot.open) { const ok = await p.evaluate(async (id) => { const { app } = __plv, u = app.plv.cards().find((c) => c.name.toLowerCase() === id.toLowerCase()); if (!u) return app.plv.cards().map((c) => c.name).join(', '); app.enter(u.u ?? u.id); return ''; }, shot.open); if (ok) throw new Error(`No universe called ${shot.open}. There are ${ok}.`); for (let i = 0; i < 200; i++) await tick(40); }
  const place = async (q) => { if (Array.isArray(q)) return q; const r = await p.evaluate((q) => { const e = typeof q === 'string' ? document.querySelector(q) : [...document.querySelectorAll('button,summary,a,[role=button]')].filter((x) => x.getClientRects().length).find((x) => (x.innerText + ' ' + (x.getAttribute('aria-label') ?? '')).includes(q.says)); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, q); if (!r) throw new Error('There is nothing to touch: ' + JSON.stringify(q)); return r; };
  const touch = (type, x, y) => view.touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints: type === 'End' ? [] : [{ x, y, id: 1, radiusX: 9, radiusY: 9, force: 1 }] }) : cdp.send('Input.dispatchMouseEvent', { type: { Start: 'mousePressed', Move: 'mouseMoved', End: 'mouseReleased' }[type], x, y, button: 'left', buttons: type === 'End' ? 0 : 1, clickCount: 1 });
  // What can be pressed now, and with a step { "look": true } it is printed. { "tap": what, "until": { "says": "words" } | { "gone": "words" }, "wait": .8, "most": 14 } presses until those words are on a button (or on none), however many cards there are.
  const seen = () => p.evaluate(() => [...document.querySelectorAll('button,summary')].filter((x) => x.checkVisibility() && x.getClientRects().length).map((x) => (x.innerText + ' ' + (x.getAttribute('aria-label') ?? '')).replace(/\s+/g, ' ').trim().slice(0, 90)));
  const deed = async (s) => { if (s.look) { console.log('to press: ' + JSON.stringify(await seen())); return; } if (s.until) { const met = async () => { const b = await seen(); return s.until.gone ? !b.some((x) => x.includes(s.until.gone)) : b.some((x) => x.includes(s.until.says)); }; let n = 0; while (!(await met())) { if (n++ >= (s.most ?? 14)) throw new Error(`Pressed ${n - 1} times and never saw ${JSON.stringify(s.until)}. What can be pressed: ${JSON.stringify(await seen())}`); await deed({ tap: s.tap }); await deed({ wait: s.wait ?? 0.8 }); } return; }
    if (s.wait) { for (let t = 0; t < s.wait; t += 1 / 24) await tick(1000 / 24); } else if (s.js) { await p.evaluate(s.js); await tick(50); } else if (s.go) { await p.evaluate(([x, z]) => { __plv.app.session.act({ do: 'go', to: [Math.round(x * 1000), Math.round(z * 1000)] }); __plv.step(2); for (let i = 0; i < 300 && __plv.info().act !== 'still'; i++) __plv.step(10); }, s.go); await tick(100); } else if (s.deed) { const said = await p.evaluate(([d, on]) => { const o = __plv.app.session.perceive().offers.find((o) => o.deed.startsWith(d) && (!on || o.on === on)); if (!o) return __plv.app.session.perceive().offers.map((o) => `${o.deed} ${o.on}`).join(', '); __plv.app.session.act({ do: 'deed', deed: o.deed, ...(o.on === undefined ? {} : { on: o.on }) }); return ''; }, [s.deed, s.on ?? null]); if (said) throw new Error(`${s.deed} is not offered here. What is: ${said}`); await tick(50); } else if (s.tap) { const [x, y] = await place(s.tap); await touch('Start', x, y); await tick(60); await touch('End', x, y); await tick(60); for (let i = 0; i < 12; i++) await tick(50); } };
  for (const s of shot.before ?? []) await deed(s);
  if (has('look')) console.log(JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('button,summary')].filter((x) => x.checkVisibility() && x.getClientRects().length).map((x) => { const q = x.getBoundingClientRect(); return [(x.getAttribute('aria-label') || x.innerText).replace(/\s+/g, ' ').slice(0, 60), x.id || x.className, Math.round(q.left + q.width / 2), Math.round(q.top + q.height / 2)]; })), null, 0));
  console.log(`page ready in ${((Date.now() - t0) / 1000).toFixed(1)} s; ${want.size} frames to make at ${Math.round(view.w * view.dpr)}x${Math.round(view.h * view.dpr)}`);
  // The film. What a hand does is worked out moment by moment; the picture is taken after the page has had its frame.
  const steps = [...(shot.hands ?? [])].sort((x, y) => x.at - y.at).map((s) => ({ ...s })), ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, REACH = 0.42, GONE = 0.35; let tapped = -9, at = [view.w * 0.8, view.h * 1.05], t1 = Date.now(), made = 0;
  const hand = async (t) => {
    let seen = 0, press = 0;
    for (const s of steps) {
      const long = s.for ?? (s.tap ? 0.12 : 0.6); if (t < s.at - REACH - (s.rest ?? 0) || t > s.at + long + GONE) continue; if (!s.p) { const g = s.drag ? s.drag.map((x) => x) : [s.tap ?? s.hold]; s.p = []; for (const q of g) s.p.push(await place(q)); s.home = [Math.min(view.w * 0.96, s.p[0][0] + (s.from?.[0] ?? 60)), Math.min(view.h * 1.04, s.p[0][1] + (s.from?.[1] ?? 130))]; }
      const k = (t - s.at) / long, on = s.p, q = (e) => { const n = on.length - 1, z = Math.min(n - 1e-9, Math.max(0, e * n)), i = Math.floor(z); return n < 1 ? on[0] : [on[i][0] + (on[i + 1][0] - on[i][0]) * (z - i), on[i][1] + (on[i + 1][1] - on[i][1]) * (z - i)]; }; const e = s.drag ? ease(k) : 0;
      if (t < s.at) { const c = ease((t - s.at + (s.rest ?? 0) + REACH) / REACH); at = [s.home[0] + (on[0][0] - s.home[0]) * c, s.home[1] + (on[0][1] - s.home[1]) * c]; seen = c; press = Math.max(0, (t - s.at + 0.08) / 0.08); }
      else if (k <= 1) { at = q(e); seen = 1; press = 1; if (!s.begun) { s.begun = true; tapped = t; await touch('Start', at[0], at[1]); } else if (s.drag) await touch('Move', at[0], at[1]); }
      else { const c = ease((t - s.at - long) / GONE); at = q(1); if (!s.over) { s.over = true; await touch('End', at[0], at[1]); } at = [at[0] + 26 * c, at[1] + 60 * c]; seen = 1 - c; press = Math.max(0, 1 - (t - s.at - long) / 0.1); }
    }
    await p.evaluate(([x, y, a, b, c]) => __film.finger(x, y, a, b, c), [at[0], at[1], seen, press, (t - tapped) / 0.5]);
  };
  for (let f = 0; f <= last; f++) {
    const name = path.join(dir, `f${String(f).padStart(5, '0')}.png`), parts = [], take = want.has(f), N = take ? moments : 1; let left = 1000 / fps;
    for (let m = 0; m < N; m++) { const dt = N === 1 ? left : m === 0 ? left / 2 : (1000 / fps / 2) / (N - 1); await hand(f / fps + (m / Math.max(1, N)) * 0.5 / fps); await tick(dt, take || want.has(f + 1)); if (take) { parts.push(await p.screenshot({ type: 'png', scale: 'device', animations: 'allow', caret: 'initial' })); } }
    if (!take) continue; if (parts.length === 1) fs.writeFileSync(name + '.part', parts[0]); else { parts.forEach((x, i) => fs.writeFileSync(path.join(dir, `.m${i}.png`), x)); const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...parts.flatMap((_, i) => ['-i', path.join(dir, `.m${i}.png`)]), '-filter_complex', parts.map((_, i) => `[${i}:v]format=gbrp16le[a${i}]`).join(';') + ';' + parts.map((_, i) => `[a${i}]`).join('') + `mix=inputs=${parts.length}:normalize=1,format=rgb48be`, '-frames:v', '1', '-f', 'image2', '-c:v', 'png', name + '.part'], { stdio: ['ignore', 'inherit', 'inherit'] }); parts.forEach((_, i) => fs.rmSync(path.join(dir, `.m${i}.png`))); if (r.status !== 0) throw new Error('ffmpeg could not mix the moments'); }
    fs.renameSync(name + '.part', name); made++; if (made % 24 === 0) console.log(`${made} of ${want.size}, ${((Date.now() - t1) / 1000 / made).toFixed(2)} s a frame`);
  }
  const errs = await js('__plv.errors'); if (errs.length) console.log('the page says: ' + JSON.stringify(errs).slice(0, 500)); console.log(`${dir}  ${made} frames, ${made ? ((Date.now() - t1) / 1000 / made).toFixed(2) : 0} s a frame`);
  if (has('clip') && there().length >= total) { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(dir, 'f%05d.png'), '-c:v', 'ffv1', '-level', '3', '-pix_fmt', 'gbrp', dir + '.mkv'], { stdio: 'inherit' }); if (r.status === 0) console.log(dir + '.mkv'); }
} finally { await b.close(); srv.close(); }
