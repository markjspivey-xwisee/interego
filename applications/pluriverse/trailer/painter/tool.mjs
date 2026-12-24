#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
// Runs one of the small programs in painter/check that are written against the engine:
//   node painter/tool.mjs map build/shots/05.json [within metres of x z]     what stands in a shot's world when it opens
//   node painter/tool.mjs near build/shots/05.json ...                       what stands within 45 metres of a shot's camera
//   node painter/tool.mjs trace build/shots/05.json ticks who [hour]         where somebody walks
import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { RIG, stageFile } from './engine.mjs';
const [, , name, ...rest] = process.argv; if (!['map', 'near', 'trace'].includes(name)) { console.error('map, near or trace'); process.exit(2); }
process.exit(spawnSync(process.execPath, [await stageFile(path.join(RIG, 'check', name + '.ts')), ...rest], { stdio: 'inherit' }).status ?? 1);
