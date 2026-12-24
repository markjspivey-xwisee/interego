/* eslint-disable no-console -- a command-line script: what it prints is its answer */
// Things that come or go in one step where they should fade: node painter/check/pops.mjs build/shots/<shot>.json. Says nothing when all is well; for ordinary shots, not for the Loom.
import { stage } from '../engine.mjs'; import fs from 'fs';
const { film } = await stage(undefined), shot = JSON.parse(fs.readFileSync(process.argv[2])); shot.density = 0.1; shot.detail = {}; shot.ground = { reach: 0 };
const s = await film(shot, { width: 96, height: 40, passes: 1, density: 0.1, threads: 1, film: true, tiny: .1, loosen: 0, vertical: false }), at = new Map(s.lively.map((x, i) => [x.obj, i])); const show = (j, i) => { const a = (j * s.n + i) * 18; return s.steps[a + 13] * (1 - s.steps[a + 12]); };
// Anything whose presence jumps between one step and the next.
for (const x of s.painted.values()) { const i = at.get(x.body.parts[0].obj); let big = 0, w = 0; for (let j = 1; j < s.total; j++) { const d = Math.abs(show(j, i) - show(j - 1, i)); if (d > big) { big = d; w = j; } } if (big > 0.2) console.log(x.id.slice(0, 70), '| uni', x.uni, 'jumps', big.toFixed(2), 'at', ((w - 48) / 96).toFixed(3), 's | at', [1.0, 1.8, 2.4, 2.9, 2.99, 3.01, 3.4, 3.8, 4.6].map((t) => show(48 + Math.round(t * 96), i).toFixed(2)).join(' ')); }
