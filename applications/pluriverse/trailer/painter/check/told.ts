/** What the rig tells the painter of each object while somebody stands in a place, for page.mjs. argv: shot.json, seconds, out.json */
import fs from 'node:fs';
import { film, type Stage } from '../src/main.js';
import { RATE } from '../src/stage.js';
const [file, seconds, out] = process.argv.slice(2) as [string, string, string], shot = JSON.parse(fs.readFileSync(file, 'utf8')), s = await film(shot, { width: 64, height: 32, vertical: false, passes: 1, density: 1, threads: 1, film: false, tiny: 0, loosen: 0 }), { R } = s, rows: unknown[] = [];
const names = [...(s as Stage)['painted'].values()].map((x) => ({ key: x.key, objs: x.body.parts.map((q) => q.obj) }));
for (let j = 0; j < +seconds * RATE; j += 6) { s['setMoving'](j); rows.push(names.map(({ objs }) => { const i = objs[0], q = i * 32, o = R['objects']; return [o[q + 3], o[q + 7], o[q + 11], o[q + 12], o[q + 13], o[q + 16], o[q + 18], R['fore'][i]]; })); }
fs.writeFileSync(out, JSON.stringify({ names: names.map((x) => x.key), rows }));
