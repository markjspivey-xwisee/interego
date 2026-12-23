/**
 * What an eye has in front of it: how much of the picture each thing takes, and how much of it is sky, ground and water. It is worked out from the place and not from
 * what was painted, so two universes can be held against each other before one of them is on the screen, and it can be tried without a picture.
 */
import type { Vec3 } from '../splat/cloud.js';
import type { Camera, Light } from '../splat/renderer.js';
import { FORM } from '../src/vocab.js';
import type { Being, Id, Place, RGB, Site } from '../src/types.js';

/** A body as it stands in a universe at this moment. mm. */
export interface Stood {
  readonly w: Site | Being; readonly state: string; readonly at: readonly [number, number, number]; /** In somebody's hand. */ readonly held: Id | null;
  /** How far it is from firm for want of names, 0..1, as it stands now. Absent: as it was written. */ readonly thin?: number;
  /** Whether whoever looks has a name on it. */ readonly mine?: boolean;
}
export const isSite = (w: Site | Being): w is Site => 'stuff' in w;
export const thinOf = (s: Stood): number => s.thin ?? (isSite(s.w) ? (s.w.thin ?? 0) / 1000 : 0);

/** One thing in the picture: how much of it that takes, 0..1, and where its middle is, -1 the left edge and 1 the right. */
export interface Part { readonly share: number; readonly across: number }
export interface Sight {
  readonly bodies: ReadonlyMap<Id, Part>; /** The same for each that stands, where one thing stands in two spots at once. */ readonly each: ReadonlyMap<Stood, number>;
  readonly sky: number; readonly ground: number; readonly water: number;
  /** How far off the land is along each line that goes out from the eye, metres, `wide` of them to a row. Where there is none, as far as can be seen. */ readonly far: Float32Array; readonly wide: number; readonly reach: number;
}

/** How much of its own outline a thing fills. What is behind the rest of it can be seen. */
const FILLS: Readonly<Record<string, number>> = { house: 0.95, hall: 0.9, wall: 0.95, tower: 0.95, ship: 0.45, boat: 0.5, tree: 0.6, grove: 0.5, reeds: 0.35, flowers: 0.35, crop: 0.5, mast: 0.35, lamp: 0.5, fence: 0.5, sign: 0.6, stair: 0.8, bridge: 0.6, pier: 0.6, dish: 0.5, cart: 0.6, person: 0.5, beast: 0.5, bird: 0.2, motes: 0.08, dome: 0.3, ruin: 0.35, stones: 0.3, bell: 0.45, fire: 0.65, pool: 1, rift: 0.95, tent: 0.75, mill: 0.7, gate: 0.3, thorn: 0.5, crystal: 0.65 };
const SHAPED: Readonly<Record<string, number>> = { box: 0.75, round: 0.7, ring: 0.35, gate: 0.35, deck: 0.6, none: 0.5 };
/** Metres to each side of a body with no size of its own. */
const BODY: Readonly<Record<string, Vec3>> = { person: [0.65, 1.75, 0.65], beast: [0.8, 1.1, 1.5], bird: [0.5, 0.4, 0.5], motes: [5, 3, 5] };
const CELLS = 1800, TURN = Math.PI / 512;

/** What is in the picture that `c` has of these, `aspect` being its width over its height. A grid of lines goes out from the eye, and each is shared out among what it goes through. */
export function sightOf(place: Place, stood: readonly Stood[], c: Camera, aspect: number): Sight {
  const high = Math.round(Math.sqrt(CELLS / aspect)), wide = Math.round(high * aspect), n = wide * high, { eye } = c, g = place.ground, half = (g.n * g.cell) / 2000, sea = g.sea / 1000, reach = Math.max(30, place.look.far);
  const f = unit([c.at[0] - eye[0], c.at[1] - eye[1], c.at[2] - eye[2]]), r = unit([-f[2], 0, f[0]]), u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], tall = Math.tan(c.fov / 2);
  // Thick air hides what is far off, and it is as if it were sky.
  const clear = (d: number): number => { const k = Math.min(1, d / reach); return 1 - k * k; };
  const boxes = stood.filter((s) => s.held === null).map((s) => {
    const { w } = s, size: Vec3 = isSite(w) ? [w.size[0] / 1000, w.size[1] / 1000, w.size[2] / 1000] : BODY[w.form] ?? [0.7, 1.4, 0.7], a = (isSite(w) ? w.turn : 0) * TURN, solid = FORM.get(w.form)?.foot ?? 'none', guess = isSite(w) && w.m !== 'Asserted' ? 0.5 : 1;
    return { s, id: w.id, x: s.at[0] / 1000 - eye[0], y: s.at[1] / 1000 - eye[1], z: s.at[2] / 1000 - eye[2], cos: Math.cos(a), sin: Math.sin(a), hx: size[0] / 2, hz: size[2] / 2, h: size[1], round: solid === 'round' ? 0.9 : 1, fill: (FILLS[w.form] ?? SHAPED[solid] ?? 0.6) * guess * (1 - 0.55 * thinOf(s)) };
    // Whatever lies wholly behind the eye or beside the picture is met by no line.
  }).filter((b) => { const wide = Math.hypot(b.hx, b.hz, b.h), y = b.y + b.h / 2, ahead = b.x * f[0] + y * f[1] + b.z * f[2], rim = Math.atan(Math.hypot(tall, tall * aspect)), l = Math.hypot(b.x, y, b.z); return l <= wide || (l - wide < reach && Math.acos(Math.min(1, Math.max(-1, ahead / l))) < rim + Math.asin(Math.min(1, wide / l))); });
  const lies = new Float32Array(n), got = new Map<Id, { share: number; across: number }>(), each = new Map<Stood, number>(); let sky = 0, ground = 0, water = 0;
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const px = ((i + 0.5) / wide) * 2 - 1, py = 1 - ((j + 0.5) / high) * 2, sx = px * tall * aspect, sy = py * tall, d = unit([f[0] + r[0] * sx + u[0] * sy, f[1] + r[1] * sx + u[1] * sy, f[2] + r[2] * sx + u[2] * sy]);
    // Where the land is, or the water that lies over it.
    let far = reach, wet = false, land = false;
    for (let k = 0.6; k < reach; k += 0.25 + k * 0.05) {
      const x = eye[0] + d[0] * k, y = eye[1] + d[1] * k, z = eye[2] + d[2] * k; if (d[1] > 0 && y > 60) break;
      const cx = Math.min(g.n - 1, Math.max(0, Math.floor((x + half) / (g.cell / 1000)))), cz = Math.min(g.n - 1, Math.max(0, Math.floor((z + half) / (g.cell / 1000)))), floor = (g.base[cz * g.n + cx] ?? 0) / 1000;
      if (y <= Math.max(floor, sea)) { far = k; land = true; wet = sea > floor; break; }
    }
    lies[j * wide + i] = far;
    const met: { readonly at: number; readonly s: Stood; readonly id: Id; readonly fill: number }[] = [];
    for (const b of boxes) {
      // Into the frame of the thing itself, where it stands straight.
      const ox = -(b.x * b.cos + b.z * b.sin), oz = -(b.z * b.cos - b.x * b.sin), dx = d[0] * b.cos + d[2] * b.sin, dz = d[2] * b.cos - d[0] * b.sin; let lo = 0, hi = far + 0.4;
      for (const [o, v, a, z] of [[ox, dx, -b.hx * b.round, b.hx * b.round], [oz, dz, -b.hz * b.round, b.hz * b.round], [-b.y, d[1], 0, b.h]] as const) {
        if (Math.abs(v) < 1e-9) { if (o < a || o > z) { lo = 1; hi = 0; break; } continue; }
        const p = (a - o) / v, q = (z - o) / v; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); if (lo > hi) break;
      }
      // From inside a thing one sees the far side of it.
      if (lo <= hi) met.push(lo > 0 ? { at: lo, s: b.s, id: b.id, fill: b.fill } : { at: hi, s: b.s, id: b.id, fill: b.fill * 0.5 });
    }
    met.sort((a, b) => a.at - b.at); let left = 1;
    for (const x of met) { const by = left * x.fill, seen = by * clear(x.at); left -= by; sky += by - seen; let e = got.get(x.id); if (!e) got.set(x.id, e = { share: 0, across: 0 }); e.share += seen; e.across += seen * px; each.set(x.s, (each.get(x.s) ?? 0) + seen / n); if (left < 0.02) break; }
    if (land) { const seen = left * clear(far); sky += left - seen; if (wet) water += seen; else ground += seen; } else sky += left;
  }
  return { bodies: new Map([...got].map(([id, e]) => [id, { share: e.share / n, across: e.share > 0 ? e.across / e.share : 0 }])), each, sky: sky / n, ground: ground / n, water: water / n, far: lies, wide, reach };
}
/** How much of the picture is land that rises in the first and not in the second, and where that is from side to side. The lines of both go out from one eye. */
export function risen(a: Sight, b: Sight): Part { const end = Math.min(a.reach, b.reach); let share = 0, across = 0; a.far.forEach((x, i) => { if (Math.min(end, b.far[i] ?? 0) - x > 4 + x * 0.3) { share++; across += (((i % a.wide) + 0.5) / a.wide) * 2 - 1; } }); return { share: share / a.far.length, across: share > 0 ? across / share : 0 }; }
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// ── colours in words ────────────────────────────────────────────────────────────────────

/** A colour as an eye takes it: how light it is, and how far to either side of grey. */
function eyed([r, g, b]: Vec3): Vec3 {
  const line = (v: number): number => { const c = Math.min(1, Math.max(0, v)); return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, [x, y, z] = [line(r), line(g), line(b)] as const;
  const l = Math.cbrt(0.4122 * x + 0.5363 * y + 0.0515 * z), m = Math.cbrt(0.2119 * x + 0.6807 * y + 0.1074 * z), s = Math.cbrt(0.0883 * x + 0.2817 * y + 0.63 * z);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
export const rgb = (c: RGB | Vec3): Vec3 => [c[0] / 255, c[1] / 255, c[2] / 255];
export const blend = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** How unlike two colours are: 0 the same, 1 as unlike as anybody would ask. */
export function unlike(a: Vec3, b: Vec3): number { const p = eyed(a), q = eyed(b); return Math.min(1, Math.hypot(p[0] - q[0], 1.6 * (p[1] - q[1]), 1.6 * (p[2] - q[2])) * 3.2); }
const HUES: readonly (readonly [number, string])[] = [[12, 'pink'], [38, 'red'], [72, 'orange'], [112, 'yellow'], [160, 'green'], [205, 'sea green'], [285, 'blue'], [318, 'violet'], [360, 'pink']];
/** The plain word for a colour, as somebody would call out who has just looked up. */
export function colourWord(c: Vec3): string {
  const [l, a, b] = eyed(c), much = Math.hypot(a, b), way = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, hue = HUES.find(([to]) => way < to)?.[1] ?? 'pink';
  if (much < 0.016 || (l > 0.85 && much < 0.022 && way > 270)) return l > 0.89 ? 'white' : l > 0.8 ? 'pale grey' : l > 0.45 ? 'grey' : l > 0.25 ? 'dark grey' : 'black';
  // Faint reds and pinks have names of their own: nobody looks at an evening sky and calls it red.
  if (much < 0.07 && (way >= 300 || way < 42)) { if (l > 0.72) return 'pale pink'; if (l > 0.55 && (way >= 330 || way < 40)) return 'dusky pink'; if (l > 0.38 && (way >= 300 || way < 22)) return 'mauve'; if (l <= 0.38 && (way >= 318 || way < 12)) return much < 0.022 ? 'black' : 'dark red'; }
  if (hue === 'orange' || hue === 'yellow' || hue === 'red') { if ((l < 0.6 && much < 0.13) || (l < 0.68 && much < 0.085 && much >= 0.05)) return l < 0.35 ? 'dark brown' : 'brown'; if (much < 0.05) return l > 0.72 ? 'cream' : 'grey brown'; if (hue !== 'yellow' && l > 0.78 && much < 0.09) return 'peach'; }
  return l < 0.38 ? `dark ${hue}` : (l > 0.82 && much < 0.09) || (l > 0.6 && much < 0.035) ? `pale ${hue}` : hue;
}
/** How much light of each colour falls on what lies under it. */
const falls = (l: Light): Vec3 => { const k = (i: 0 | 1 | 2): number => Math.min(1.1, 0.55 * l.sky[i] + 0.6 * l.sunColour[i]); return [k(0), k(1), k(2)]; };
/** What somebody would call the colour of a thing in a light. An eye gets used to how dark it is, and to most of the colour that lies over everything. */
export function litBy(v: Vec3, l: Light): Vec3 { const k = falls(l), most = Math.max(...k, 0.01), cast = (i: 0 | 1 | 2): number => v[i] * (0.82 - 0.35 * (1 - k[i] / most)); return [cast(0), cast(1), cast(2)]; }
/** The colours that sky, ground and water come out in, in the light that is over them. */
export function washes(p: Place, l: Light): { readonly high: Vec3; readonly low: Vec3; readonly ground: Vec3; readonly water: Vec3 } {
  // What lies flat is half in its own shade, dark stuff most of all.
  const k = falls(l), lit = (c: RGB): Vec3 => { const v = rgb(c), q: Vec3 = [v[0] * k[0], v[1] * k[1], v[2] * k[2]], own = 0.6 + (0.35 * (q[0] + q[1] + q[2])) / 3; return [q[0] * own, q[1] * own, q[2] * own]; };
  return { high: l.skyHigh, low: blend(l.skyLow, l.fog, 0.4), ground: lit(p.look.stuff[p.look.ground] ?? [120, 114, 118]), water: blend(lit(p.look.water), l.skyLow, 0.35) };
}
