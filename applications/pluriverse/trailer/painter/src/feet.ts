/** Where the feet really land in the film: the same tale, clock and mover as the rig's stage (stage.ts bake/poses), without drawing anything. */
import { Told, isSite, type Tale, type Stand } from './world.js';
import { value } from './path.js';
import type { Shot } from './stage.js';
import { moverOf, apply, type Affine, type Mover } from 'PLV/splat/bodies.js';
import { tag } from 'PLV/src/fixed.js';
import { FORM } from 'PLV/src/vocab.js';
/** The number that a name gives, and the one that all of a flock share: as splat/paint.ts reckons them. */
const tagOf = (s: string): number => tag(s), herd = (id: string): number => tag(id.replace(/~\d+$/, '')) & 0x7fffffff;
const RATE = 96, PRE = 48, clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, k: number) => a + (b - a) * k, off = (a: number, b: number) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
/** Of everybody who walks, step by step: seconds of the film, then the body, its pace, the left foot and the right one, all in metres, and what they are doing. */
export interface Feet { said: Tale['said']; sea: number; who: string; rate: number; people: Record<string, { id: string; name: string; me: boolean; tr: (number | string)[][] }>; ticks: number[] }
export async function feet(shot: Shot): Promise<Feet> {
  const told = await Told.open(shot.world), total = Math.ceil((shot.seconds + 0.1) * RATE) + 2, clock: number[] = [], world: number[] = []; let c = 0, w = 0;
  for (let j = -PRE; j < total; j++) { const t = Math.max(0, j / RATE), pace = value(shot.pace, t, 1), dt = pace / RATE; world.push(w); w += dt; clock.push(c); if (j >= 0) c += dt * 20; }
  const tale: Tale = told.tell(shot.world.universe, shot.run ?? [], shot.from ?? 0, Math.ceil(Math.max(...clock)) + 4, { seen: shot.seen === 'all' ? 'all' : 'walker', settling: shot.settling ?? 0.55 }), b = tale.beats;
  const movers = new Map<string, Mover>(), out: Feet['people'] = {};
  for (let j = 0; j < clock.length; j++) {
    const cc = clock[j]!, k0 = Math.min(b.length - 1, Math.floor(cc)), f = clamp(cc - k0), A = b[Math.max(0, k0 - 1)]!, B = b[k0]!, C = b[Math.min(b.length - 1, k0 + 1)]!, D = b[Math.min(b.length - 1, k0 + 2)]!, t = world[j]! + (shot.from ?? 0) / 20, film = (j - PRE) / RATE;
    for (const [key, q] of B.stands) {
      if (isSite(q.w) || (q.w.form ?? 'person') !== 'person') continue; const r = C.stands.get(key) ?? q, a = A.stands.get(key) ?? q, d = D.stands.get(key) ?? r, far = (x: Stand, y: Stand) => Math.hypot(x.x - y.x, x.z - y.z) > 1.2, a1 = far(a, q) ? q : a, d1 = far(d, r) ? r : d;
      const h = (n: 'x' | 'y' | 'z') => { const u2 = f * f, u3 = u2 * f; return (2 * u3 - 3 * u2 + 1) * q[n] + ((u3 - 2 * u2 + f) * (r[n] - a1[n])) / 2 + (3 * u2 - 2 * u3) * r[n] + ((u3 - u2) * (d1[n] - q[n])) / 2; };
      const form = FORM.get('person')!, look = ('look' in q.w && q.w.look) || {}; let m = movers.get(key); if (!m) { m = moverOf('person', tagOf(q.w.id) & 0x7fffffff, [form.size[0], form.size[1], form.size[2]], { called: q.w.name, herd: herd(q.w.id), ...look }, q.state)!; movers.set(key, m); out[key] = { id: q.w.id, name: q.w.name, me: q.w.id === tale.who, tr: [] }; }
      const P: Record<string, Affine> = {}; const x = h('x'), y = h('y'), z = h('z'); m.move({ x, y, z, turn: q.turn + off(r.turn, q.turn) * f, act: q.act, t, speed: mix(q.pace, r.pace, f), focus: 1, holds: B.holders.has(q.w.id) }, (n, v) => { P[n] = v; });
      const L = apply(P['shinL']!, [-0.09, 0.08, 0]), R = apply(P['shinR']!, [0.09, 0.08, 0]); out[key]!.tr.push([+film.toFixed(4), ...[x, y, z, q.pace, ...L, ...R].map((v) => +v.toFixed(4)), q.act]);
    }
  }
  return { said: tale.said, sea: b[0]!.sea, who: tale.who, rate: RATE, people: out, ticks: clock.filter((_, j) => j >= PRE && (j - PRE) % 4 === 0) };
}
