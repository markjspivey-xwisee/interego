#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/**
 * Makes the film out of build/edit.json, by one command.
 *
 *   node film/cut.mjs                 the small film: small frames and few strokes, 960x540, to build/small.mp4
 *   node film/cut.mjs --full          the film: 1920x1080 from frames filmed at 2560 across, eight moments each, to build/film.mp4
 *   node film/cut.mjs --vertical      the 9:16 film, 1080x1920 (small: 540x960), to build/film-tall.mp4 or small-tall.mp4
 *
 * What it does, for each shot in the list: films it with the painter (only frames that are not there or are no longer true), grades it, lays the words on it and fades it, all into one clip; then joins the clips and puts
 * the sound under them. Nothing is done twice: a clip is made again only when its frames, its words, its grade or the tools changed.
 *   --only 05,06    just these shots (the film is joined only if all the others are there already)
 *   --no-join       makes the clips and does not put the film together (for filming in groups)
 *   --no-shoot      takes the frames as they are
 *   --stills 0,24   of one shot: those frames of the film, finished, as PNG, and nothing else (with --only)
 *   --out file      somewhere else     --edit file   another list     --score file   another sound. Where there is no score the film is silent, and the credit line for the sound is left out
 *   --sheet out.png --every 24         a contact sheet of the finished film
 *   --workers 4     that many painters at once (two if it is not said). One to a core; each wants half a GB or less
 *   --tidy          throws a shot's frames away when it is graded. Full frames are 10 MB each and the film has 2322 of them: without this it wants 23 GB
 * Two entries of the list may be pieces of one filming: both say "reel": "04", each has its own "from" (and "fromTall" for the vertical) and its own crop, and 04.json is filmed once.
 * "hold": 96 on an entry lets the last filmed frame stand that many frames more: for black, which need not be filmed.
 * PYTHON=/path/to/python chooses the Python that lays on the words.
 */
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILD, RIG, bundle } from '../painter/engine.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), at = (...x) => path.join(BUILD, ...x), a = process.argv.slice(2), has = (k) => a.includes(`--${k}`), val = (k, d) => { const i = a.indexOf(`--${k}`); return i < 0 ? d : a[i + 1]; };
const PY = process.env.PYTHON ?? 'python3', LAY = path.join(HERE, 'words.py'), edit = JSON.parse(fs.readFileSync(val('edit', at('edit.json')), 'utf8')), full = has('full'), tall = has('vertical'), fps = edit.fps;
const k = full ? 1 : 0.5, [W, H] = (tall ? [1080, 1920] : [1920, 1080]).map((v) => v * k), pic = tall ? [0, 0, W, H] : [0, 138 * k, 1920 * k, 804 * k], set = (full ? 'full' : 'small') + (tall ? '-tall' : '');
const run = (c, x, o = {}) => { const r = spawnSync(c, x, { stdio: 'inherit', ...o }); if (r.status !== 0) { console.error(`${c} ${x.slice(0, 3).join(' ')} did not end well.`); process.exit(1); } return r; }, hash = (...x) => { const h = crypto.createHash('sha256'); for (const y of x) h.update(typeof y === 'string' || Buffer.isBuffer(y) ? y : JSON.stringify(y)); return h.digest('hex').slice(0, 20); };
const lab = fs.readFileSync(LAY), only = val('only')?.split(','), stills = val('stills')?.split(',').map(Number);
let t = 0; const shots = edit.shots.map((s) => { const x = { ...s, at: t }; t += s.frames; return x; }), total = t; if (total !== edit.frames) console.log(`note: the shots come to ${total} frames, the list says ${edit.frames}.`); fs.mkdirSync(at('work'), { recursive: true });

// ── the words, set once ─────────────────────────────────────────────────────────────────
const score = val('score', edit.score && path.resolve(BUILD, edit.score)), real = !!score && fs.existsSync(score);   // the credit line for the sound is shown only where that sound is heard
const styles = edit.styles, side = tall ? 'tall' : 'wide'; edit.words = edit.words.filter((w) => w.when !== 'score' || real); const words = edit.words.map((w, i) => { const { wide: _w, tall: _t, ...rest } = { ...styles[w.style], ...w }, own = { ...rest, ...styles[w.style]?.[side], ...(w[side] ?? {}) }, lines = own.lines ?? [own.text]; return { ...own, id: `${w.shot}-${edit.words.slice(0, i).filter((x) => x.shot === w.shot).length}${tall ? 't' : ''}`, lines }; });
{ const list = at(`type/words-${side}.json`); fs.mkdirSync(at('type'), { recursive: true }); fs.writeFileSync(list, JSON.stringify(words.map(({ id, lines, face, weight, px, lead, track, pairs, align }) => ({ id, lines, face, weight, px, lead, track, pairs, align, S: 4 })))); run('node', [path.join(HERE, '../type/masks.mjs'), list, at('type')]); }
const cameras = await (async () => { if (!edit.words.some((w) => styles[w.style].kind === 'wall')) return null; const f = at('work/path.mjs'); fs.writeFileSync(f, await bundle(path.join(RIG, 'src/path.ts'))); return import(pathToFileURL(f).href + '?' + Date.now()); })();
/** For a frame of a shot, the flat map from the picture to words that are set on a wall. */
function onWall(w, shot, f) {
  const { along, value, unit, sub, cross, dot } = cameras, c = tall && shot.vertical ? { ...shot.camera, ...shot.vertical } : shot.camera, t = (f + 0.25) / fps, eye = along(c.eye, t, c.ease ?? 'none'), aim = along(c.aim, t, c.aimEase ?? c.ease ?? 'none'), mm = value(c.mm, t, 35, c.ease), tan = 18 / mm, z = unit(sub(eye, aim)), x = unit(cross([0, 1, 0], z)), y = cross(z, x), [px, py, pw, ph] = pic, tx = pw >= ph ? tan : (tan * pw) / ph, ty = (tx * ph) / pw;
  const see = (p) => { const v = sub(p, eye), d = -dot(v, z); return [px + (dot(v, x) / d / tx * 0.5 + 0.5) * pw, py + (0.5 - dot(v, y) / d / ty * 0.5) * ph]; };
  const m = JSON.parse(fs.readFileSync(at('type', w.id + '.json'), 'utf8')), q = w.wall, r = (q.turn * Math.PI) / 180, right = q.flip ? [-Math.cos(r), 0, -Math.sin(r)] : [Math.cos(r), 0, Math.sin(r)], per = q.metres / (w.px * m.S);   // metres to one point of the set words: `metres` is how high an em is
  const P = (u, v) => { const sx = (u - m.left) * per, sy = (v - m.base) * per; return [q.at[0] + right[0] * sx, q.at[1] - sy, q.at[2] + right[2] * sx]; }, pts = [[0, 0], [m.w, 0], [m.w, m.h], [0, m.h]], A = [], B = [];
  for (const [u, v] of pts) { const [X, Y] = see(P(u, v)); A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y], [0, 0, 0, X, Y, 1, -v * X, -v * Y]); B.push(u, v); }
  for (let i = 0; i < 8; i++) { let p = i; for (let j = i; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [B[i], B[p]] = [B[p], B[i]]; for (let j = 0; j < 8; j++) { if (j === i) continue; const g = A[j][i] / A[i][i]; for (let n = i; n < 8; n++) A[j][n] -= g * A[i][n]; B[j] -= g * B[i]; } }
  const h = B.map((b, i) => b / A[i][i]); return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
}

// ── shot by shot ────────────────────────────────────────────────────────────────────────
/** The same grade as painter/grade/grade.sh, at the size this film is made in. */
function grade(s, w, h) {
  const g = at('grade'), z = w / (tall ? 1080 : 1920), gain = 2 ** ((s.stops ?? 0) / 2.2), noise = 0.085 * (s.grain ?? 1), lut = s.look === 'none' ? 'null' : `lut3d=file=${g}/${s.look}.cube:interp=tetrahedral`, scale = `scale=${w}:${h}:flags=lanczos+accurate_rnd+full_chroma_int`;
  if (s.look === 'none') return { in: [], f: `[0:v]${s.crop ? `crop=${(tall ? s.cropTall ?? s.crop : s.crop).join(':')},` : ''}${scale},format=rgb48le[o]` };
  const cutout = s.zoom ? `crop=iw/${s.zoom}:ih/${s.zoom},` : '';
  return { in: ['-stream_loop', '-1', '-ss', String(((parseInt(s.n) + (s.n.charCodeAt(2) || 0) * 0.31) * 0.37) % 1.5), '-i', path.join(g, tall ? 'grain-tall.mkv' : 'grain-wide.mkv'), '-loop', '1', '-framerate', String(fps), '-i', path.join(g, 'corners.png')], f: `[0:v]${cutout}${scale},format=gbrpf32le,colorchannelmixer=rr=${gain}:gg=${gain}:bb=${gain}${s.levels ? ',colorlevels=' + ['r', 'g', 'b'].map((c) => `${c}imin=${s.levels[0]}:${c}imax=${s.levels[1]}`).join(':') : ''},split[a][b];[b]colorlevels=rimin=.62:gimin=.62:bimin=.62,scale=iw/4:ih/4:flags=area,gblur=sigma=${7 * z}:steps=2,scale=${w}:${h}:flags=bicubic,colorchannelmixer=rr=1:gg=.42:bb=.16,format=gbrpf32le[h];[a][h]blend=all_mode=screen:all_opacity=.30[c];[1:v]${z === 1 ? `crop=${w}:${h}` : `scale=iw*${z}:ih*${z}:flags=area,crop=${w}:${h}`},format=gbrp,format=gbrpf32le[g];[c][g]blend=all_mode=grainmerge:all_opacity=${noise}:shortest=1[d];[d]${lut}[e];[2:v]format=gbrp16le,scale=${w}:${h}:flags=bicubic,format=gbrpf32le[v];[e][v]blend=all_mode=multiply:shortest=1,format=rgb48le[o]` };
}
const clips = []; fs.mkdirSync(at('clips', set), { recursive: true }); let made = 0; const began = Date.now();
for (const s of shots) {
  const clip = at('clips', set, s.n + '.mkv'); clips.push(clip); if (only && !only.includes(s.n)) continue;
  const later = shots.some((x) => x.at > s.at && (x.reel ?? x.n) === (s.reel ?? s.n) && (!only || only.includes(x.n)));   // the frames are wanted again by another piece of the same filming
  const hands = !!s.page, file = at('shots', (tall && s.page?.tall) || `${s.reel ?? s.n}.json`), shot = JSON.parse(fs.readFileSync(file, 'utf8')), dir = at('frames', set, s.reel ?? s.n), need = Math.round(shot.seconds * fps), from = (tall ? s.fromTall : undefined) ?? s.from ?? 0; if (from + s.frames - (s.hold ?? 0) > need) { console.error(`${s.n} is filmed for ${need} frames and the list wants ${from + s.frames}.`); process.exit(1); }
  // --tidy: a shot's frames are thrown away as soon as it is graded (full size they are 10 MB each). It is filmed again only if the shot, the engine or the settings are not what they were, or if its light or its words are.
  const args = [file, ...(full ? ['--scale', tall ? '1' : '1.3333', '--passes', '8'] : ['--draft']), ...(tall ? ['--vertical'] : [])], pngs = () => fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.png')) : [], card = path.join(dir, 'made.json');
  const same = !hands && !has('no-shoot') && fs.existsSync(clip) && fs.existsSync(card) && !pngs().length && spawnSync('node', [path.join(RIG, 'shoot.mjs'), ...args, '--sign'], { encoding: 'utf8' }).stdout.trim() === JSON.parse(fs.readFileSync(card, 'utf8')).sign;
  const film = () => {
    const log = at('work', `film-${set}-${s.n}.log`), out = fs.openSync(log, 'w');
    const r = hands ? spawnSync('node', [path.join(RIG, 'hands.mjs'), file, '--out', dir, '--fine', '0'], { stdio: ['ignore', out, out] }) : spawnSync('node', [path.join(RIG, 'shoot.mjs'), ...args, ...(val('workers') ? ['--workers', val('workers')] : []), '--out', dir], { stdio: ['ignore', out, out] });
    if (r.status !== 0) { console.error(`${s.n} was not filmed: ${log}`); process.exit(1); }
  }; if (!has('no-shoot') && !same) film();
  const mine = words.filter((w) => w.shot === s.n).map((w) => ({ ...w, at: s.at + w.at, to: s.at + w.to, y: w.y + (tall ? 0 : 138), ...(w.focus ? { focus: w.focus.map(([f, v]) => [s.at + f, v]) } : {}), ...(w.kind === 'wall' ? { first: s.at, maps: Array.from({ length: s.frames }, (_, f) => onWall(w, shot, from + f)) } : {}) }));
  const g = grade(s, pic[2], pic[3]); if (s.hold) g.f = g.f.replace('[0:v]', `[0:v]tpad=stop=${s.hold}:stop_mode=clone,`); const frames = path.join(dir, 'f%05d.png'), job = { name: s.n, w: W, h: H, k, pic, at: s.at, frames: s.frames, masks: at('type'), words: mine, fades: (s.fades ?? []).map(([x, y, p, q]) => [s.at + x, s.at + y, p, q]),
    in: ['ffmpeg', '-loglevel', 'error', '-framerate', String(fps), '-start_number', String(from), '-i', frames, ...g.in, '-filter_complex', g.f, '-map', '[o]', '-frames:v', String(s.frames), '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-'],
    out: ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int', '-c:v', 'libx264', '-preset', full ? 'fast' : 'veryfast', '-crf', full ? '6' : '10', '-pix_fmt', 'yuv444p10le', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', clip + '.part.mkv'] };
  const jf = at('work', `job-${set}-${s.n}.json`); fs.writeFileSync(jf, JSON.stringify(job));
  if (stills) { for (const f of stills) { const o = at('work', `still-${set}-${s.n}-${f}.png`); run(PY, [LAY, jf, '--still', String(f), o]); console.log(o); } continue; }
  const sign = hash(fs.readFileSync(path.join(dir, 'made.json')), s.look === 'none' ? '' : fs.readFileSync(at('grade', s.look + '.cube')), JSON.stringify({ ...job, words: mine.map((w) => [w, fs.readFileSync(at('type', w.id + '.json'), 'utf8')]) }), lab), was = clip + '.sign'; if (fs.existsSync(clip) && fs.existsSync(was) && fs.readFileSync(was, 'utf8') === sign) { if (has('tidy') && !hands && !later) for (const f of pngs()) fs.unlinkSync(path.join(dir, f)); continue; } if (same) film();
  const t0 = Date.now(); run(PY, [LAY, jf]); fs.renameSync(clip + '.part.mkv', clip); fs.writeFileSync(was, sign); made++; if (has('tidy') && !hands && !later) for (const f of pngs()) fs.unlinkSync(path.join(dir, f)); console.log(`${s.n}  ${s.frames} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
if (stills || has('no-join')) process.exit(0);

// ── joined, with sound ──────────────────────────────────────────────────────────────────
const missing = clips.filter((c) => !fs.existsSync(c)); if (missing.length) { console.log(`Not joined: ${missing.map((c) => path.basename(c, '.mkv')).join(', ')} not there yet.`); process.exit(0); }
const list = at('work', `join-${set}.txt`); fs.writeFileSync(list, clips.map((c) => `file '${c}'`).join('\n')); const sound = real ? ['-i', score] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
const long = total / fps, out = val('out', at((full ? 'film' : 'small') + (tall ? '-tall' : '') + '.mp4'));
run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...sound, '-map', '0:v', '-map', '1:a', '-af', `apad=whole_dur=${long},atrim=0:${long}`, '-c:v', 'libx264', '-preset', full ? 'slow' : 'medium', '-crf', full ? '14' : '17', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', full ? '320k' : '192k', '-ar', '48000', '-movflags', '+faststart', '-metadata', 'title=Pluriverse', out]);
console.log(`${out}  ${total} frames, ${long.toFixed(2)} s, ${real ? 'sound: ' + score : 'silent: there is no score'}  (${made} clips made, ${((Date.now() - began) / 1000).toFixed(0)} s)`);
if (val('sheet')) { const every = +val('every', 24), cols = +val('cols', 6), n = Math.ceil(total / every); run('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-vf', `select=not(mod(n\\,${every})),scale=${Math.round(1920 / cols)}:-2,tile=${cols}x${Math.ceil(n / cols)}`, '-frames:v', '1', '-fps_mode', 'vfr', val('sheet')]); console.log(val('sheet')); }
