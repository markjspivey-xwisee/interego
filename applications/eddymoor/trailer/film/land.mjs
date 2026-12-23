// node film/land.mjs [address or file]   Takes a reach as it stands and works out, with the game's own engine, the surges the film shows. Writes film/land.json.
// It looks for about a minute and keeps the biggest it finds, so a new run gives a new moor: the shots are staged on the land in the file that is here.
/* eslint-disable no-console -- a command-line script: what it prints is its answer */
import fs from 'node:fs';
import { step } from '../../engine/world.mjs';
import { makeLand, W, H, N } from '../../engine/land.mjs';
const from = process.argv[2] ?? 'https://moor-production.up.railway.app/r/overfall/now';
const now = JSON.parse(/^https?:/.test(from) ? await (await fetch(from)).text() : fs.readFileSync(from, 'utf8')).S, land = makeLand(now.seed);
const first = s => { const t = new Array(N).fill(-1); s.waves.forEach((w, k) => w.forEach(i => { if (t[i] < 0) t[i] = k; })); return t; };
const t0 = Date.now(); let best = null; const S = structuredClone(now), all = [];
while (Date.now() - t0 < 25000 && S.tick < now.tick + 40000) { const before = S.grain.slice(), fx = step(S); for (const s of fx.surges) { all.push(s.area); if (!best || s.area > best.area) best = { area: s.area, size: s.size, waves: s.waves.length, first: first(s), before, after: S.grain.slice(), tick: S.tick }; } }
console.log('ticks', S.tick - now.tick, 'surges', all.length, 'biggest', best.area, best.size, best.waves, 'unison', !!S.unison);
// The Unison: hold the ground as the laws do under it, let the rain fall, then let go.
const U = structuredClone(now); U.unison = { since: U.tick, word: 'x', m: 0 }; let ub = null; const t1 = Date.now(), k0 = U.tick; let broke = 0;
while (Date.now() - t1 < 25000 && U.tick < k0 + 9000) { const b4 = U.grain.slice(); let fx; try { fx = step(U); } catch (e) { console.log('step threw', e.message); break; } if (!U.unison && !broke) broke = U.tick - k0; for (const s of fx.surges) if (!ub || s.area > ub.area) ub = { area: s.area, size: s.size, waves: s.waves.length, first: first(s), before: b4, after: U.grain.slice(), tick: U.tick - k0 }; if (broke && U.tick - k0 > broke + 5) break; }
console.log('unison: broke at', broke, 'biggest', ub.area, ub.size, ub.waves, 'at', ub.tick, 'mean charge', (ub.before.reduce((a, b) => a + b, 0) / N).toFixed(2));
fs.writeFileSync(new URL('./land.json', import.meta.url), JSON.stringify({ W, H, height: Array.from(land.height, v => +v.toFixed(4)), type: Array.from(land.type), places: land.places.map(p => ({ kind: p.kind, name: p.name, x: p.x, y: p.y })), fords: land.fords, landing: land.landing, grain: now.grain, surge: best, unison: ub }));
const G = '.,:^~='; for (let y = 0; y < H; y += 1) console.log(Array.from({ length: W }, (_, x) => { const p = land.places.findIndex(p => p.x === x && p.y === y); return p >= 0 ? p : G[land.type[y * W + x]]; }).join('')); console.log(land.places.map((p, i) => i + ' ' + p.name + ' ' + p.x + ',' + p.y).join(' · '));
