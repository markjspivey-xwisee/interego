/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/* global __plv -- the page itself puts it there, for whoever drives it */
// Whether stage.ts poses, thins and orders things as the finished page does. The page itself is opened, somebody walks to a spot in it and stands there; what it tells its renderer of each thing is written down for some seconds,
// and laid beside what the rig tells the painter in the same place. Both are read as ranges, since on both sides a thing told two ways breathes.
//   node painter/check/page.mjs [folder]      (PLV_ENGINE chooses the engine.)
import fs from 'fs'; import http from 'http'; import path from 'path'; import { spawnSync } from 'child_process'; import { BUILD, ENGINE, RIG, SOFT, bundle, chromium, stageFile } from '../engine.mjs';
const out = path.resolve(process.argv[2] ?? path.join(BUILD, 'painter/page')); fs.mkdirSync(out, { recursive: true });
const js = await bundle(path.join(ENGINE, 'web/main.ts'), { format: 'iife', platform: 'browser', banner: {}, charset: 'ascii' }), html = fs.readFileSync(path.join(ENGINE, 'web/page.html'), 'utf8').replace('<!-- script -->', () => '<script>\n' + String(js).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--') + '\n</script>');
const srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(html); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const b = await chromium(SOFT); let page;
const SPOTS = [{ n: 'one name of two', at: [21.4, 20.8] }, { n: 'sworn to', at: [20.5, 21], deed: ['vouch', 'sworn-bridge'] }, { n: 'beside somebody', near: 'wren' }];
try {
  const p = await b.newPage({ viewport: { width: 480, height: 300 } }); p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300))); await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForFunction('window.__plv?.ready', null, { timeout: 90000 });
  page = await p.evaluate(async (spots) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), { app } = __plv, u = app.plv.cards().find((c) => c.name === 'Vouchsafe'); app.enter(u.u ?? u.id); for (let i = 0; i < 300 && !(__plv.info().painted && __plv.info().who); i++) await wait(200);
    const R = app.renderer, all = []; for (const s of spots) {
      const by = s.near && app.session.sim.state.beings.find((x) => x.id === s.near); app.session.act({ do: 'go', to: by ? [by.x + 1500, by.z + 1500] : s.at.map((v) => v * 1000) }); __plv.step(2); for (let i = 0; i < 200 && __plv.info().act !== 'still'; i++) __plv.step(10);
      if (s.deed) { const own = app.session.place.sites.find((x) => x.id === s.deed[1] && !x.side?.out)?.facts ?? [], can = app.plv.acts(app.u, { entity: s.deed[1] }).filter((a) => a.act === s.deed[0]), a = can.find((x) => own.includes(x.on.replace('#', ''))) ?? can[0]; await app.act({ ...a, means: '' }); await wait(3000); __plv.step(60); /* the page's own way of giving a name: the place is built again with one voice more in it */ }
      await wait(7000); const rows = [], state = app.session.sim.state, who = app.session.who; for (let i = 0; i < 40; i++) { const o = R.objects, r = []; for (let k = 0; k < o.length / 32; k++) { const q = k * 32; if (o[q + 14] || o[q] || o[q + 10]) r.push([k, +o[q + 3].toFixed(2), +o[q + 7].toFixed(2), +o[q + 11].toFixed(2), o[q + 12], o[q + 13], o[q + 16], o[q + 18], R.fore[k]]); } rows.push(r); await wait(170); }
      all.push({ n: s.n, who, info: __plv.info(), beings: state.beings.map((x) => [x.id, x.x / 1000, x.z / 1000]), sites: app.session.place.sites.filter((x) => x.id === 'sworn-bridge' || x.form === 'bridge').map((x) => [x.id, x.at[0] / 1000, x.at[2] / 1000, !!x.side?.out]), rows });
    } return all;
  }, SPOTS);
} finally { await b.close(); srv.close(); }
fs.writeFileSync(path.join(out, 'page.json'), JSON.stringify(page));
const told = await stageFile(path.join(RIG, 'check/told.ts')), lim = (v) => { const a = v.filter((x) => Number.isFinite(x)); return a.length ? `${Math.min(...a).toFixed(2)}..${Math.max(...a).toFixed(2)}` : '-'; }, W = ['dissolve', 'alpha', 'focus', 'thin', 'fore'], smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
for (const [k, s] of page.entries()) {
  // How far people come forward goes by how far off they are, and the page on a slow machine, which paints coarsely, has half as much again: so people are held against the rule itself (`met` in painter/src/world.ts).
  const f = [s.info.at[0] / 1000, s.info.at[2] / 1000], more = s.info.density < 0.5 ? 1.5 : 1, near = (x, z) => { const ks = new Map(); for (const r of s.rows) for (const q of r) if (Math.hypot(q[1] - x, q[3] - z) < 0.05) { const a = ks.get(q[0]) ?? []; a.push(q.slice(4)); ks.set(q[0], a); } return ks; };
  console.log(`\n${s.n}: lowest..highest in seven seconds. The walker stands at ${f.map((v) => v.toFixed(1))}; the page paints at density ${s.info.density}`);
  for (const [id, x, z] of s.beings) { const v = [...near(x, z).values()].flat(), far = Math.hypot(x - f[0], z - f[1]), rule = (id === s.who ? 2.5 : 0.45 + 0.85 * smooth((13 - far) / 7)) * (id === s.who ? 1 : more); if (v.length) console.log(`  ${id.slice(0, 14).padEnd(15)}${far.toFixed(1).padStart(5)} m off   fore: page ${lim(v.map((q) => q[4]))}, the rule ${rule.toFixed(2)} (and 1.10 more on boards)   focus ${lim(v.map((q) => q[2]))}   thin ${lim(v.map((q) => q[3]))}`); }
  if (SPOTS[k].near) continue;
  const shot = path.join(out, `spot${k}.json`), file = path.join(out, `told${k}.json`); fs.writeFileSync(shot, JSON.stringify({ name: 'spot', seconds: 8, world: { voice: 'traveller 7716', pack: 'vouchsafe', universe: 'vouchsafe', place: 'hard', at: SPOTS[k].at, facing: 768, hour: 290, ...(SPOTS[k].deed ? { acts: [{ do: 'vouch', on: 'sworn-bridge' }] } : {}) }, camera: { eye: [[0, [26, 5, 22]]], aim: [[0, [8, 3, 21]]], mm: 30 } }));
  const r = spawnSync(process.execPath, [told, shot, '7', file], { encoding: 'utf8' }); if (r.status !== 0) { console.log(r.stderr.slice(0, 800)); continue; } const t = JSON.parse(fs.readFileSync(file, 'utf8')), rig = (key) => { const i = t.names.findIndex(key); return i < 0 ? [] : t.rows.map((q) => q[i].slice(3)); };
  // The account that is out is the one told at less than full (alpha .67), on both sides.
  for (const [id, x, z, side] of s.sites) { const P = [...near(x, z).values()].find((v) => (v[0][1] < 0.99) === side); if (P) { const Q = [0, 1].map((n) => rig((a) => a === `${id}~${n}`)).find((v) => v.length && (v[0][1] < 0.99) === side); console.log(`  ${id}, ${side ? 'the other account' : 'as it is told here'}:`); for (const [i, w] of W.entries()) console.log(`    ${w.padEnd(9)} page ${lim(P.map((q) => q[i]))}   rig ${Q ? lim(Q.map((q) => q[i])) : '-'}`); } }
}
