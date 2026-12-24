#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/**
 * Films a shot.
 *
 *   node shoot.mjs <shot> [--draft] [--scale 1.3333] [--from 0 --to 95] [--workers 2] [--vertical] [--open] [--stills 0,24,48] [--clip] [--passes 16] [--density 1] [--out dir] [--again]
 *
 * <shot> is a name in build/shots/ or a path to a JSON file. Frames go to build/painter/out/<shot>[.9x16][.open][.<height>][.draft]/f00000.png, 16 bits a colour, and shoot.mjs goes on where it stopped: a frame that is
 * there and was made by the same shot, engine and settings is not made again. If any of those changed, the old frames are thrown away and made anew.
 *   --scale     1 is 1920x804 (2.39:1); 1.3333 is 2560x1072, to be scaled down. --size WxH says it outright.
 *   --open      1920x1080: the whole gate, the same from side to side and more above and below.
 *   --vertical  1080x1920, with the shot's `vertical` framing over its `camera`.
 *   --draft     half size, 4 moments a frame, painted at the page's density: for timing and for looking.
 *   --clip      when all frames are there, also writes them as one lossless clip (FFV1, 16 bits) beside them.
 *   --stills    only these frames, and says where they are.
 *   --keys      prints everything a shot's JSON may hold.
 */
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fork, spawnSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILD, ENGINE, RIG, stageFile } from './engine.mjs';

if (process.argv[2] === '--worker') {
  const { film } = await import(pathToFileURL(process.argv[3]).href), job = JSON.parse(fs.readFileSync(process.argv[4], 'utf8')); const t0 = performance.now(), s = await film(job.shot, job.options);
  process.send({ ready: Math.round(performance.now() - t0), splats: s.splats, notes: s.notes });
  process.on('message', (f) => { if (f === 'done') process.exit(0); const t = performance.now(), r = s.frame(f), t1 = performance.now(), b = s.picture(f, 1), name = path.join(job.dir, `f${String(f).padStart(5, '0')}.png`); fs.writeFileSync(name + '.part', b); fs.renameSync(name + '.part', name); process.send({ f, ms: Math.round(performance.now() - t), parts: r.ms.map(Math.round), save: Math.round(performance.now() - t1) }); });
} else {
  const a = process.argv.slice(2), has = (k) => a.includes(`--${k}`), val = (k, d) => { const i = a.indexOf(`--${k}`); return i < 0 ? d : a[i + 1]; }, which = a.find((x, i) => !x.startsWith('--') && (i === 0 || !a[i - 1].startsWith('--') || ['draft', 'vertical', 'open', 'clip', 'again'].includes(a[i - 1].slice(2))));
  if (has('keys')) { const t = ['stage.ts', 'path.ts', 'world.ts'].map((f) => fs.readFileSync(path.join(RIG, 'src', f), 'utf8')).join('\n'); for (const k of ['interface Shot', 'interface Camera', 'interface World', 'type Act', 'type Run', 'type Point', 'type Key', 'type Ease', 'interface Sway']) { const i = t.search(new RegExp('^(export )?' + k + '\\b', 'm')); if (i < 0) continue; const rest = t.slice(i), j = k.startsWith('interface') ? rest.search(/^\}/m) + 1 : rest.search(/;\s*$/m) + 1; const back = t.slice(0, i).match(/\/\*\*(?:(?!\*\/)[^])*\*\/\s*$/); console.log((back ? back[0] : '') + rest.slice(0, j).replace(/^export /, '') + '\n'); } process.exit(0); }
  if (!which) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].split('/**')[1].replace(/^ \* ?/gm, '')); console.log('Shots: ' + fs.readdirSync(path.join(BUILD, 'shots')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).join(', ')); process.exit(0); }
  const file = fs.existsSync(which) && which.endsWith('.json') ? which : path.join(BUILD, 'shots', which.replace(/\.json$/, '') + '.json'), shot = JSON.parse(fs.readFileSync(file, 'utf8')); shot.name ??= path.basename(file, '.json');
  const draft = has('draft'), vertical = has('vertical'), open = has('open'), scale = +val('scale', draft ? 0.5 : 1), even = (v) => Math.round(v / 2) * 2; let [w, h] = vertical ? [1080, 1920] : open ? [1920, 1080] : [1920, 804]; [w, h] = val('size') ? val('size').split('x').map(Number) : [even(w * scale), even(h * scale)];
  const options = { width: w, height: h, vertical, passes: +val('passes', draft ? 4 : 16), density: +val('density', draft ? 0.5 : 1), threads: +val('threads', 1), film: !has('plain'), tiny: +val('tiny', 0.12), loosen: +val('loosen', 0.5) };
  const built = await stageFile(), sign = crypto.createHash('sha256').update(JSON.stringify([shot, { ...options, threads: 0 }, crypto.createHash('sha256').update(fs.readFileSync(process.env.PLV_FILM)).digest('hex')])).update(fs.readFileSync(built)).update(fs.readFileSync(process.env.PLV_FILM)).digest('hex');
  if (has('sign')) { console.log(sign); process.exit(0); }   // what these frames would be made of: the shot, the engine, the settings
  const dir = path.resolve(val('out', path.join(BUILD, 'painter/out', shot.name + (vertical ? '.9x16' : open ? '.open' : '') + (scale === 1 && !val('size') ? '' : `.${h}`) + (draft ? '.draft' : ''))));
  fs.mkdirSync(dir, { recursive: true }); const was = path.join(dir, 'made.json'), old = fs.existsSync(was) ? JSON.parse(fs.readFileSync(was, 'utf8')).sign : null, there = () => fs.readdirSync(dir).filter((f) => /^f\d{5}\.png$/.test(f));
  if ((old !== null && old !== sign) || has('again')) { const n = there(); for (const f of n) fs.unlinkSync(path.join(dir, f)); if (n.length) console.log(`The shot, the engine or the settings are not what they were: ${n.length} old frames thrown away.`); }
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.part')) fs.unlinkSync(path.join(dir, f));
  const fps = shot.fps ?? 24, total = Math.round(shot.seconds * fps), stills = val('stills')?.split(',').map(Number), from = +val('from', 0), to = Math.min(total - 1, +val('to', total - 1));
  fs.writeFileSync(was, JSON.stringify({ sign, engine: ENGINE, width: w, height: h, fps, frames: total, options, shot }, null, 1)); const done = new Set(there().map((f) => +f.slice(1, 6))), todo = (stills ?? Array.from({ length: to - from + 1 }, (_, i) => from + i)).filter((f) => !done.has(f)); const all = todo.length, t0 = performance.now();
  const workers = Math.min(+val('workers', 2), Math.max(1, all)); let slow = 0, made = 0, bad = null;
  if (all > 0) {
    const jobFile = path.join(dir, '.job.json'); fs.writeFileSync(jobFile, JSON.stringify({ shot, options, dir })); console.log(`${shot.name}: ${all} of ${total} frames to make at ${w}x${h}, ${options.passes * (shot.passes ?? 1)} moments each, ${workers} at a time.`);
    await Promise.all(Array.from({ length: workers }, () => new Promise((ok) => {
      const k = fork(fileURLToPath(import.meta.url), ['--worker', built, jobFile], { execArgv: ['--max-old-space-size=6000'] }), next = () => { const f = bad ? undefined : todo.shift(); k.send(f === undefined ? 'done' : f); };
      k.on('message', (m) => { if (m.ready !== undefined) { if (slow === 0) { slow = m.ready; console.log(`painted in ${(m.ready / 1000).toFixed(1)} s, ${m.splats} strokes`); for (const n of m.notes) console.log('note: ' + n); } next(); return; } made++; if (made <= 2 || made % 10 === 0 || made === all) { const each = (performance.now() - t0 - slow) / made; console.log(`${made}/${all}  frame ${m.f}  ${(m.ms / 1000).toFixed(2)} s  [scene ${m.parts[0]} make ${m.parts[1]} sort ${m.parts[2]} bin ${m.parts[3]} paint ${m.parts[4]} save ${m.save}]  ${Math.round(((all - made) * each) / 1000)} s to go`); } next(); });
      k.on('exit', (c) => { if (c) bad = c; ok(); });
    }))); fs.rmSync(jobFile, { force: true }); if (bad) { console.error('A worker gave up; what is made is kept. Start the same command again to go on.'); process.exit(1); }
  }
  const secs = (performance.now() - t0) / 1000; console.log(`${dir}  ${all} frames in ${secs.toFixed(1)} s${all ? `, ${((secs - slow / 1000) / all).toFixed(2)} s a frame` : ''}`); if (stills) for (const f of stills) console.log(path.join(dir, `f${String(f).padStart(5, '0')}.png`));
  if (has('clip')) { if (there().length < total) console.log('Not all frames are there yet, so no clip.'); else { const out = dir + '.mkv'; const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(dir, 'f%05d.png'), '-c:v', 'ffv1', '-level', '3', '-g', '1', '-pix_fmt', 'gbrp16le', out], { stdio: 'inherit' }); if (r.status === 0) console.log(out); } }
}
