/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/** Where somebody walks in a shot's world, tick by tick, with nothing drawn. argv: shot.json ticks who [clock] */
import fs from 'node:fs';
import { Told } from '../src/world.js';
const [file, ticks, who, clock] = process.argv.slice(2) as [string, string, string, string], shot = JSON.parse(fs.readFileSync(file, 'utf8')); if (clock) shot.world.clock = +clock; if (shot.world.hour !== undefined && clock) delete shot.world.hour;
const told = await Told.open(shot.world), t = told.tell(shot.world.universe, shot.run ?? [], 0, +ticks, { seen: 'all', settling: 0.55 });
{ const b = t.beats, seen: string[] = []; for (let i = 0; i < b.length; i += 10) for (const [k, s] of b[i].stands) if (k.includes(who) || s.w.name?.includes(who)) seen.push(`${i}:${s.x.toFixed(1)},${s.z.toFixed(1)}${s.act === 'still' ? '' : ' ' + s.act}`); console.log(seen.join(' | ')); }
