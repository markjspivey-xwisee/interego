#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
// Where a body is, second by second: node track.mjs <shot.json> <body> [from to step]     body: walker, or an id
import fs from 'node:fs'; import { stage } from './engine.mjs';
const [, , file, who, a = '0', b, d = '0.25'] = process.argv, shot = JSON.parse(fs.readFileSync(file, 'utf8')); shot.density = 0.05; shot.detail = {}; shot.ground = { reach: 0 }; const { film } = await stage(undefined), s = await film(shot, { width: 96, height: 40, passes: 1, density: 0.05, threads: 1, film: true, tiny: 0.12, loosen: 0, vertical: false });
if (s.where) console.log(s.where()); for (const id of who.split(',')) { console.log(id); const out = []; for (let t = +a; t <= +(b ?? shot.seconds) + 1e-6; t += +d) { try { const p = s.point({ on: id, smooth: 0 }, t); out.push(`${t.toFixed(2)}: ${p.map((v) => v.toFixed(2)).join(' ')}`); } catch (e) { out.push(`${t.toFixed(2)}: ${e.message}`); break; } } console.log(out.join('\n')); } process.exit(0);
