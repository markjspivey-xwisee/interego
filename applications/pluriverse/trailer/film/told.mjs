#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/**
 * Does the tale behind every shot still go as it went when the shot was made? Nothing is drawn: each shot's world is opened in the engine, its acts are done, and what happens in which tick, who is there and where they stand is set
 * beside what is written in film/told.json. Run it when the engine or a pack has changed.
 *   node film/told.mjs            compares, and says what is different (exit 1 if anything is)
 *   node film/told.mjs --save     writes film/told.json anew: do this only when the pictures have been looked at and are right
 *   node film/told.mjs 01a 21     only these
 * 28 (the map) and 04 (the page) have no tale and are not looked at here. The score reads told.json too, for the moment the spoon burns.
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { BUILD, RIG, stage } from '../painter/engine.mjs';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'told.json'), at = (...x) => path.join(BUILD, ...x), a = process.argv.slice(2), save = a.includes('--save'), names = a.filter((x) => !x.startsWith('--')), { feet } = await stage(path.join(RIG, 'src/feet.ts'));
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, now = { ...old }, edit = JSON.parse(fs.readFileSync(at('edit.json'), 'utf8')), list = edit.shots.filter((s) => !s.page && (s.reel ?? s.n) === s.n).map((s) => s.n).filter((n) => n !== '28' && (!names.length || names.includes(n))); let bad = 0;
for (const n of list) {
  const shot = JSON.parse(fs.readFileSync(at('shots', n + '.json'), 'utf8')); let t;
  try { const x = await feet(shot), pos = (q) => q ? q.slice(1, 4).map((v) => +v.toFixed(1)) : null; t = { sea: +x.sea.toFixed(1), said: x.said.filter((s) => s.tick >= 0 && s.tick <= shot.seconds * 20 && ['did', 'fell', 'arrived', 'bears', 'refused', 'world', 'paradox'].includes(s.kind)).map((s) => { const o = (() => { try { return JSON.parse(s.text); } catch { return {}; } })(); return `${s.tick} ${s.kind} ${o.deed ?? ''} ${o.on ?? ''}`.trim(); }), people: Object.fromEntries(Object.values(x.people).map((p) => { const tr = p.tr.filter((q) => q[0] >= 0 && q[0] <= shot.seconds); return [p.name + (p.me ? ' (walker)' : ''), { from: pos(tr[0]), to: pos(tr[tr.length - 1]) }]; })) }; }
  catch (e) { t = { broken: String(e.message ?? e).slice(0, 300) }; }
  now[n] = t; if (save) { console.log(n, t.broken ?? `${t.said.length} things happen, ${Object.keys(t.people).length} people`); continue; }
  const w = old[n], say = []; if (!w) { console.log(n, 'is not in told.json'); bad++; continue; }
  if (t.broken) say.push(`cannot be told any more: ${t.broken}`); else {
    if (Math.abs((w.sea ?? 0) - t.sea) > 0.3) say.push(`the sea stands at ${t.sea} and stood at ${w.sea}`); const A = (w.said ?? []).join(' | '), B = t.said.join(' | '); if (A !== B) say.push(`happened: ${A || 'nothing'}  ->  happens: ${B || 'nothing'}`);
    for (const p of new Set([...Object.keys(w.people ?? {}), ...Object.keys(t.people)])) { const u = w.people?.[p], v = t.people[p]; if (!u) say.push(`${p} is there and was not`); else if (!v) say.push(`${p} is not there any more`); else for (const k of ['from', 'to']) if (Math.hypot(...u[k].map((c, i) => c - v[k][i])) > 0.5) say.push(`${p} ${k === 'from' ? 'starts' : 'ends'} at ${v[k]} and was at ${u[k]}`); } }
  if (say.length) { bad++; console.log(`${n}\n  ${say.join('\n  ')}`); }
}
if (save) fs.writeFileSync(file, JSON.stringify(now, null, 1)); else console.log(bad ? `${bad} of ${list.length} shots are not what they were.` : `All ${list.length} tales go as they went.`); process.exit(save || !bad ? 0 : 1);
