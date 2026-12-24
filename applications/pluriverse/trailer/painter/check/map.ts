/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/** What stands in a shot's world when it opens. argv: shot.json [within metres of x z] */
import fs from 'node:fs';
import { Told } from '../src/world.js';
import { paintPlace } from 'PLV/splat/paint.js';
const [file, r, x, z] = process.argv.slice(2) as [string, string, string, string], shot = JSON.parse(fs.readFileSync(file, 'utf8')), told = await Told.open(shot.world), t = told.tell(shot.world.universe, [], 0, 2, { seen: 'all', settling: 0.55 }), p = t.beats[0]!.place; paintPlace(p, { density: 0.05 }).next();
for (const s of [...p.sites, ...p.beings]) if (Math.hypot(s.at[0] / 1000 - +(x ?? 0), s.at[2] / 1000 - +(z ?? 0)) < +(r ?? 1e9)) console.log(s.id, s.name, s.form ?? 'being', 'at', s.at.map((v: number) => v / 1000).join(','), 'size', ('size' in s ? s.size : []).map((v: number) => v / 1000).join('x'), 'turn', s.turn, 'm' in s ? s.m : undefined);
