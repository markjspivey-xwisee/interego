/* eslint-disable no-console -- a command-line script: what it prints is its answer */
/** What stands within 45 metres of a shot's camera, at its start and its end. argv: shot.json … */
import fs from 'node:fs';
import { Told } from '../src/world.js';
for (const file of process.argv.slice(2)) {
  const shot = JSON.parse(fs.readFileSync(file, 'utf8')); if (!shot.world || !shot.camera?.eye) { console.log('#', shot.name, 'no world'); continue; }
  try {
    const told = await Told.open(shot.world), e = shot.camera.eye, eyes: number[][] = (Array.isArray(e[0]) ? e.map((k: [number, unknown]) => k[1]) : [e]).filter((v: unknown): v is number[] => Array.isArray(v)), out = new Set<string>();
    const eye = eyes[0] ?? [0, 0, 0];
    const t = told.tell(shot.world.universe, shot.run ?? [], shot.from ?? 0, Math.ceil(shot.seconds * 20), { seen: shot.seen === 'camera' ? () => [eye[0], eye[2]] : shot.seen === 'all' ? 'all' : 'walker', settling: 0.55 });
    for (const b of [t.beats[0]!, t.beats[t.beats.length - 1]!]) for (const x of b.stands.values()) if (eyes.some((v) => Math.hypot(v[0]! - x.x, v[2]! - x.z) < 45)) out.add(`${x.w.id}${('side' in x.w && x.w.side?.out) ? '(other account)' : ''}@${x.x.toFixed(0)},${x.z.toFixed(0)}`);
    console.log('#', shot.name, [...out].sort().join(' '));
  } catch (err) { console.log('#', shot.name, 'failed', String(err).slice(0, 120)); }
}
