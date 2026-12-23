// All experiments, four at a time, then the four that use four cores each:  node experiments/all.mjs
import { execFile } from 'node:child_process';
import { say } from './lib.mjs';
const jobs = ['unison', 'tongue', 'surge', 'hearts', 'wakes', 'chorus'], t0 = Date.now();
let bad = 0;
const run = async list => { for (let j; (j = list.shift());) await new Promise(ok => { const t = Date.now(); execFile(process.execPath, [new URL(j + '.mjs', import.meta.url).pathname], (e, so, se) => { if (e) bad++; say(`── ${j} (${((Date.now() - t) / 1000).toFixed(0)}s)\n${so}${e && !so ? se : ''}`); ok(); }); }); };
await Promise.all([0, 1, 2, 3].map(() => run(jobs)));
await run(['kinds', 'omens', 'quiet', 'river']);
say(`${bad ? bad + ' failed' : 'every claim holds'} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exitCode = bad ? 1 : 0;
