/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/* global plvSound -- the page's own sounds, put there below */
// The page's own sounds, made by the page's own code: web/sound.ts is bundled as it stands and played into an offline context, so what comes out is what a player hears, to the sample.
//   node sound/studio/page_sounds.mjs     writes build/sound/lib/page/*.f32
import fs from 'node:fs'; import path from 'node:path'; import { BUILD, ENGINE, chromium, tool } from '../../painter/engine.mjs';
const OUT = path.join(BUILD, 'sound/lib/page') + '/';
const code = tool('esbuild').buildSync({ entryPoints: [ENGINE + '/web/sound.ts'], bundle: true, format: 'iife', globalName: 'plvSound', write: false, target: 'es2022' }).outputFiles[0].text;
const LIST = [['deed'], ['bell'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ['vouch', n]), ['cross'], ['settle'], ['refuse'], ['fire'], ['write', 2.5], ['end'], ...['grass', 'sand', 'snow', 'peat', 'stone', 'salt', 'wood', 'tile', 'water', 'ash'].map((g) => ['step', g])];
const AIR = [['calm', { wind: 120, sea: false, weather: 'clear' }], ['wind', { wind: 700, sea: false, weather: 'clear' }], ['sea', { wind: 300, sea: true, weather: 'clear' }], ['rain', { wind: 250, sea: false, weather: 'rain' }], ['ashfall', { wind: 350, sea: false, weather: 'ash' }]];
const browser = await chromium(); const page = await browser.newPage(); fs.mkdirSync(OUT, { recursive: true });
await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' })); await page.goto('http://localhost/');
await page.addScriptTag({ content: code });
const render = (job) => page.evaluate(async ({ what, how, seconds, air }) => {
  let s = 20261222; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  localStorage.setItem('plv.quiet', '0'); let off;
  globalThis.AudioContext = function () { off = new OfflineAudioContext(2, Math.ceil(48000 * seconds), 48000); if (!air) { const make = off.createBufferSource.bind(off); off.createBufferSource = () => { const b = make(), go = b.start.bind(b); b.start = (...a) => { if (!b.loop) go(...a); }; return b; }; } off.resume = async () => {}; return off; };
  const p = plvSound.makeSound(); if (air) p.place(air); p.wake(); if (air) p.place(air); if (what) p.play(what, how);
  const b = await OfflineAudioContext.prototype.startRendering.call(off), l = b.getChannelData(0), r = b.getChannelData(1), o = new Float32Array(l.length * 2); for (let i = 0; i < l.length; i++) { o[2 * i] = l[i]; o[2 * i + 1] = r[i]; }
  const u = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t);
}, job);
for (const [what, how] of LIST) { const b = Buffer.from(await render({ what, how, seconds: what === 'step' ? 1.5 : what === 'bell' || what === 'end' || what === 'vouch' ? 8 : 5 }), 'base64'); fs.writeFileSync(`${OUT}${what}${how === undefined ? '' : '-' + how}.f32`, b); }
for (const [n, air] of AIR) fs.writeFileSync(`${OUT}air-${n}.f32`, Buffer.from(await render({ seconds: 34, air }), 'base64'));
await browser.close(); console.log('page sounds:', fs.readdirSync(OUT).length, 'from', ENGINE + '/web/sound.ts');
