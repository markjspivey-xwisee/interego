#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/**
 * Looks for a picture: opens a shot's world once and takes many small stills of it from other places, at other hours, with other lenses.
 *   node scout.mjs <shot> '<JSON list>' [--width 960] [--passes 4] [--density 1] [--sheet out.png] [--cols 2]
 * Each of the list: { "eye": point, "aim": point, "mm": 35, "t": second of the shot, "hour": 0..1000 (the light of that hour, for looking only), "stop", "focus", "roll" }. What is left out is the shot's own.
 * A shot that likes one of the hours sets world.hour, so that the world really is run at it.
 */
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { BUILD, RIG, stage } from './engine.mjs';
const a = process.argv.slice(2), val = (k, d) => { const i = a.indexOf(`--${k}`); return i < 0 ? d : a[i + 1]; };
const file = a[0].endsWith('.json') ? a[0] : path.join(BUILD, 'shots', a[0] + '.json'), shot = JSON.parse(fs.readFileSync(file, 'utf8')), list = JSON.parse(fs.existsSync(a[1]) ? fs.readFileSync(a[1], 'utf8') : a[1]);
const vertical = a.includes('--vertical'), w = Math.round(+val('width', vertical ? 540 : 960) / 2) * 2, h = Math.round((vertical ? w * 16 / 9 : w * 804 / 1920) / 2) * 2; const { film } = await stage(undefined); const t0 = performance.now();
shot.ground ??= {}; if (!a.includes('--ground')) shot.ground.reach = 0; const s = await film(shot, { width: w, height: h, vertical, passes: +val('passes', 4), density: +val('density', 1), threads: 2, film: true, tiny: 0.12, loosen: 0.5 }); console.log(`opened in ${Math.round(performance.now() - t0)} ms, ${s.splats} strokes`, s.notes.join(" ")); if (s.where) console.log(s.where());
const cam = { ...shot.camera }, dir = path.join(BUILD, 'painter/scout'); fs.mkdirSync(dir, { recursive: true }); const names = [];
for (const [i, v] of list.entries()) { const { t, hour, eye, aim, ...rest } = v; shot.camera = { ...cam, ...rest, ...(eye ? { eye: [[0, eye]] } : {}), ...(aim ? { aim: [[0, aim]] } : {}) }; s.peek = hour ?? null; const f = Math.round((t ?? 0) * (shot.fps ?? 24)); const T = performance.now(); s.frame(f); const n = path.join(dir, `s${process.pid}-${String(i).padStart(2, '0')}.png`); fs.writeFileSync(n, s.picture(f)); names.push(n); console.log(i, Math.round(performance.now() - T), 'ms'); }
const sheet = val('sheet', path.join(BUILD, 'painter/sheet.png')); spawnSync(path.join(RIG, 'look.sh'), [sheet, val('cols', '2'), ...names], { stdio: 'inherit' }); for (const n of names) fs.unlinkSync(n); console.log(sheet); process.exit(0);
