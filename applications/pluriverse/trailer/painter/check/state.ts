/**
 * One moment of a view, for same.mjs: opened by the rig's own stage and painted by film.node in its plain setting, and everything the engine's renderer needs to draw the
 * same moment written into a file: the strokes, what each object is told, the light, the weather and the eye.
 *   argv: view.json, frame, w, h, folder
 */
import fs from 'node:fs';
import { makeSorter } from 'PLV/splat/cloud.js';
import type { Camera, Light, Through, Weather } from 'PLV/splat/renderer.js';
import type { Vec3 } from 'PLV/splat/cloud.js';
import { film } from '../src/main.js';
import { develop, paint, png } from '../src/paper.js';
const [file, frame, W, H, out] = process.argv.slice(2) as [string, string, string, string, string], w = +W, h = +H, shot = JSON.parse(fs.readFileSync(file, 'utf8'));
const s = await film(shot, { width: w, height: h, vertical: false, passes: 1, density: 1, threads: 2, film: false, tiny: 0.12, loosen: 0.5 }), { R, cloud } = s;
const given: { cam?: Camera; light?: Light; seconds?: number; weather?: Weather | null; window?: Through; mark?: Vec3 } = {}, render = R.render.bind(R), weather = R.setWeather.bind(R); R.render = (cam: Camera, light: Light, seconds: number) => { Object.assign(given, { cam, light, seconds }); return render(cam, light, seconds); }; R.setWeather = (a: Weather | null, i?: number) => { Object.assign(given, { weather: a }); weather(a, i); };
// A window onto the second universe, eleven metres before the lens, and a mark beside it: no shot has either, but the painter has both.
if (shot.window) { const e = s.eyeAt(+frame / s['fps']), d = [0, 1, 2].map((i) => e.at[i] - e.eye[i]), l = Math.hypot(...d), at = d.map((v, i) => e.eye[i]! + (v / l) * 11) as unknown as Vec3, set = R.setUniverse.bind(R); given.window = { ...shot.window, at, turn: Math.atan2(d[0]!, -d[2]!) }; given.mark = [at[0]! + 3, at[1]! - 2, at[2]!]; R.setUniverse = (i: number, w: number, tint?: Vec3) => set(i, w, tint, i === 1 ? given.window : undefined); R.setMark(given.mark); }
s.frame(+frame); fs.writeFileSync(`${out}/ours.png`, s.picture(+frame, 1));
// The same once more in the very order the engine puts them in: what is then gone of the difference came of its order being counted in 65536 steps.
const c = cloud, eye = given.cam!.eye, order = makeSorter()({ pos: c.pos, obj: c.obj, uni: c.uni, n: c.n, xf: R['xf'], hide: R['hide'], gone: R['away'], fore: R['fore'], x: eye[0], y: eye[1], z: eye[2] }), rank = new Float32Array(c.n); order.forEach((k: number, i: number) => { rank[k] = order.length - i; });
const sum = new Float32Array(w * h * 3), px = new Uint16Array(w * h * 3); if (!shot.weather) { paint(s.paper.calls, { words: R['words'], objects: R['objects'], fore: R['fore'], n: c.n, rank }, {}, 1, 1, sum, 2); develop(sum, w, h, px, new Float32Array([1, 1, 0, 0.8, 0.62])); fs.writeFileSync(`${out}/ordered.png`, png(px, w, h, 1)); }
const n = c.n, cut: Record<string, [string, number, number]> = {}, parts: Buffer[] = []; let at = 0; const add = (k: string, a: Float32Array | Uint8Array | Uint16Array): void => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4; cut[k] = [a.constructor.name, at, a.length]; parts.push(b, Buffer.alloc(pad)); at += b.length + pad; };
for (const [k, m] of [['pos', 3], ['quat', 4], ['scale', 3], ['rgba', 4], ['obj', 1], ['rand', 1], ['uni', 1], ['glow', 1], ['sway', 1], ['ao', 1], ['hard', 1], ['sun', 1], ['kind', 1]] as const) add(k, c[k].slice(0, n * m)); add('objects', R['objects']); add('fore', R['fore']);
fs.writeFileSync(`${out}/state.bin`, Buffer.concat(parts)); fs.writeFileSync(`${out}/state.json`, JSON.stringify({ n, cut, ...given, fades: Array.from({ length: 16 }, (_, i) => Array.from(R['universes'].subarray(i * 4, i * 4 + 4))), w, h, notes: s.notes, laid: s.paper.calls.map((x) => x.kind) }));
