#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
// Are the engine's shaders still the ones the painter was written from? node check/signs.mjs prints the sign of each, and those that differ from CARRIED in painter/src/paper.ts (none is what is wanted; exit 1 if any does).
import fs from 'node:fs'; import path from 'node:path'; import { BUILD, RIG, stage } from '../painter/engine.mjs';
process.env.PLV_ANYWAY = '1'; const f = path.join(BUILD, 'work/signs.ts'); fs.mkdirSync(path.dirname(f), { recursive: true });
fs.writeFileSync(f, `import { sheet } from ${JSON.stringify(path.join(RIG, 'src/stage.js'))}; export const paper = sheet({ width: 64, height: 64 } as any).paper;`);
const { paper } = await stage(f), changed = paper.changed(); console.log(paper.found); console.log(changed.length ? 'changed: ' + changed.join(', ') : 'All as they were.'); process.exit(changed.length ? 1 : 0);
