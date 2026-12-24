/** Painters for people, animals and small carried things, and how they move. */
import { KIND, cross, dice, dot, facing, fbm3, firm, mix3, unit } from './cloud.js';
import type { Mat3, Vec3 } from './cloud.js';
import { along, box, clump, cut, dab, glow, paintSurface, rotate, rough, rubble, strand, union } from './brush.js';
import type { Brush, Painter, Painters, Sdf } from './brush.js';
import type { Pose } from './paint.js';
import type { Val } from '../src/types.js';
import { STUFF, filed } from '../src/vocab.js';

const { PI, abs, cos, max, min, round, sign, sin, sqrt } = Math;
const TAU = 2 * PI;
const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => { const k = clamp(t); return k * k * (3 - 2 * k); };
const shade = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
const DARK: Vec3 = [0.17, 0.15, 0.24];
type Params = Readonly<Record<string, Val>>;

// ── reading what a writer said ──────────────────────────────────────────────────────────

const rgb = (hex: number): Vec3 => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const COLOURS: Readonly<Record<string, Vec3>> = {
  black: rgb(0x26262b), ink: rgb(0x23283a), white: rgb(0xe6e0d3), cream: rgb(0xe0d0a9), grey: rgb(0x86857f), gray: rgb(0x86857f), silver: rgb(0xb4b9bc), red: rgb(0xa2382c), crimson: rgb(0x8c2430), scarlet: rgb(0xbb3e2a), madder: rgb(0x94402f),
  rust: rgb(0xa4582f), orange: rgb(0xc4712c), amber: rgb(0xc98c33), ochre: rgb(0xb98a3c), yellow: rgb(0xcda83f), gold: rgb(0xc49a3c), saffron: rgb(0xcb8a2a), green: rgb(0x55703c), moss: rgb(0x606c3c), olive: rgb(0x6c6a3c), sage: rgb(0x89977a),
  verdigris: rgb(0x4d8a7c), teal: rgb(0x2f6b6c), turquoise: rgb(0x479a98), blue: rgb(0x38568a), indigo: rgb(0x343f70), navy: rgb(0x26304f), slate: rgb(0x5a6875), purple: rgb(0x634072), violet: rgb(0x70518c), plum: rgb(0x6a3a56), pink: rgb(0xc08388),
  rose: rgb(0xb06a64), brown: rgb(0x6d4c35), umber: rgb(0x5e4735), chestnut: rgb(0x70402a), auburn: rgb(0x853e24), tan: rgb(0xb08e63), buff: rgb(0xbd9c6b), russet: rgb(0x8a4a2e), fair: rgb(0xc9a665), blond: rgb(0xccab68), straw: rgb(0xc8ab66), ash: rgb(0x9a958b), undyed: rgb(0xbdab8a), linen: rgb(0xc9bb9b),
};
const wordsOf = (v: Val | undefined): string => (typeof v === 'string' ? v.toLowerCase() : typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.values(v as Params).filter((x) => typeof x === 'string').join(' ').toLowerCase() : '');
/** The colour in whatever was written: [r, g, b], '#a04030', the name of a stuff, or words with a colour among them. */
function colourIn(b: Brush, v: Val | undefined): Vec3 | null {
  if (Array.isArray(v)) { const [r, g, k] = v as readonly Val[]; return typeof r === 'number' && typeof g === 'number' && typeof k === 'number' ? [r / 255, g / 255, k / 255] : null; }
  if (typeof v === 'object' && v !== null) { const o = v as Params, inner = o['colour'] ?? o['color']; if (inner !== undefined) return colourIn(b, inner); }
  const text = wordsOf(v), hex = /#([0-9a-f]{6})\b/.exec(text);
  if (hex?.[1]) return rgb(parseInt(hex[1], 16));
  let found: Vec3 | null = null;
  for (const w of text.split(/[^a-z]+/)) found = filed(COLOURS, w) ?? (filed(STUFF, w) ? b.stuff(w) : filed(COLOURS, w.replace(/(ish|en|y)$/, ''))) ?? found;
  return found && (/\b(dark|deep)/.test(text) ? shade(found, 0.62) : /\b(pale|light|faded|bleached)/.test(text) ? mix3(found, [0.88, 0.85, 0.78], 0.45) : found);
}
const kindIn = <K extends string>(v: Val | undefined, table: readonly (readonly [RegExp, K])[]): K | null => { const t = wordsOf(v); return t ? table.find(([re]) => re.test(t))?.[1] ?? null : null; };
const said = (p: Params, ...names: readonly string[]): Val | undefined => { for (const n of names) if (p[n] !== undefined && p[n] !== null) return p[n]; return undefined; };
/** A length somebody gave: metres, or centimetres if it is large, or millimetres if it is very large. */
const lengthIn = (v: Val | undefined): number | null => (typeof v === 'number' && v > 0 ? (v > 1000 ? v / 1000 : v > 12 ? v / 100 : v) : null);

// ── surfaces given as a point for each (u, v) ───────────────────────────────────────────

interface Patch {
  /** The first row lies lower and shorter, so nothing sticks up past the top edge. */
  readonly tuck?: boolean;
  /** It slopes off from its top edge, as shoulders do: strokes near the top hang down from where they are laid. */
  readonly sloped?: boolean;
  /** Strokes each way at density 1. */
  readonly nu: number; readonly nv: number;
  readonly colour: Vec3 | ((u: number, v: number) => Vec3);
  /** The side strokes face: away from this point. */
  readonly away: Vec3 | ((p: Vec3) => Vec3);
  readonly flow?: 'u' | 'v';
  /** Strokes face the other way: a lining, which is not there for whoever stands outside. */
  readonly inward?: boolean;
  /** 0 leaves out the dark coat that closes the gaps. */
  readonly under?: number;
  /** Share of strokes that get a light one on top. */
  readonly over?: number;
  readonly sway?: (u: number, v: number) => number;
  readonly ao?: (u: number, v: number) => number;
  readonly wander?: number; readonly glow?: number; readonly fat?: number; readonly seed?: number;
  /** How far under the strokes the dark coat lies, as a share of their length: long cloth seen from above wants it, or the coat of one row covers the strokes of the row over it. */
  readonly sunk?: number;
}
/** Paints cloth, skin or hide laid over a surface: a dark coat that can be seen from both sides, strokes that follow it, and a few catching the light. */
function patch(b: Brush, at: (u: number, v: number) => Vec3, o: Patch): void {
  const k = sqrt(b.density), nu = max(3, round(o.nu * k)), nv = max(1, round(o.nv * k)), r = dice(b.seed * 131 + (o.seed ?? 0) * 7879 + nu * 17 + nv), flowU = o.flow === 'u', fat = o.fat ?? 1, wander = o.wander ?? 0.1, under = o.under ?? 1;
  const colour = (u: number, v: number): Vec3 => (typeof o.colour === 'function' ? o.colour(u, v) : o.colour);
  const spot = (u: number, v: number): { p: Vec3; n: Vec3; along: Vec3; long: number; wide: number } => {
    const h = 0.5 / nu, g = 0.5 / nv, p: [number, number, number] = [...at(u, v)], a = at(u + h, v), a0 = at(u - h, v), c = at(u, v + g), c0 = at(u, v - g);
    const du: Vec3 = [a[0] - a0[0], a[1] - a0[1], a[2] - a0[2]], dv: Vec3 = [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]], from = typeof o.away === 'function' ? o.away(p) : o.away, lu = Math.hypot(...du), lv = Math.hypot(...dv), out = cross(du, dv), across = Math.hypot(...out);
    let n = unit(out); if (dot(n, [p[0] - from[0], p[1] - from[1], p[2] - from[2]]) < 0 !== (o.inward === true)) n = [-n[0], -n[1], -n[2]];
    // A stroke is straight: where the surface turns a corner it is laid shorter, or its end would stand off like a spike.
    const e: Vec3 = [p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]], z: Vec3 = [c[0] - p[0], c[1] - p[1], c[2] - p[2]], near = o.sloped ? clamp(1 - v / 0.42) : 0, straight = flowU ? 1 : (1 - 0.3 * near) * clamp(2.4 * dot(e, z) / max(1e-9, Math.hypot(...e) * Math.hypot(...z)) - 1.4, 0.36, 1);
    // Where the rows of a cloth lie closer above it than below, a stroke is slid down, or its end would stand over the shoulder like a thorn.
    const slide = o.sloped ? max(0.3 * near, 0.86 * straight - 1.72 * Math.hypot(...e) / max(1e-9, lv)) : 0; for (const i of [0, 1, 2] as const) p[i] += dv[i] * slide;
    // As wide as it is across to the next one. The step to it may run askew, as at the edge of hair, and a stroke as wide as that would stand out like a beak.
    return { p, n, along: flowU ? du : dv, long: max(0.012, flowU ? lu : lv * straight), wide: max(0.01, across / max(1e-9, flowU ? lu : lv)) };
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u0 = (i + (j & 1 ? 0.75 : 0.25)) / nu, v0 = (j + 0.5) / nv, ao = 255 * (o.ao?.(u0, v0) ?? 0.92), sway = o.sway?.(u0, v0) ?? 0;
    if (under > 0) { const { p, n, along: d, long, wide } = spot(u0, clamp(v0 + (o.tuck && j === 0 ? 0.16 / nv : 0))), q = min(long, wide) * 0.1 + (flowU ? 0 : (o.sunk ?? 0) * long); b.cloud.push([p[0] - n[0] * q, p[1] - n[1] * q, p[2] - n[2] * q], facing(n, d), [long * (flowU ? 0.42 : 0.38), wide * 0.5, min(long, wide) * 0.1], mix3(colour(u0, v0), DARK, 0.22 * under), 1, { kind: KIND.CORE, hard: 13, ao: ao * 0.86, sun: 11, sway, glow: o.glow ?? 0 }); }
    const u = u0 + (0.5 * (r() - 0.5)) / nu, top = o.tuck === true && j === 0, v = clamp(v0 + (0.5 * (r() - 0.5) + (top ? 0.3 : 0)) / nv, 0.01, 0.99), s = spot(u, v), c = colour(u, v), w = 1 + wander * (2 * r() - 1), warm = 0.03 * (r() - 0.5), tilt = (): number => 0.14 * (r() - 0.5);
    dab(b, [s.p[0] + s.n[0] * 0.004, s.p[1] + s.n[1] * 0.004, s.p[2] + s.n[2] * 0.004], [s.n[0] + tilt(), s.n[1] + tilt(), s.n[2] + tilt()], [s.along[0] + s.long * tilt(), s.along[1] + s.long * tilt(), s.along[2] + s.long * tilt()], s.long * (top ? 0.62 : 0.86) * fat, s.wide * 0.62 * fat, [c[0] * w + warm, c[1] * w, c[2] * w - warm], { ao, sway, hard: 9, glow: o.glow ?? 0, alpha: 0.96 });
    if (r() < (o.over ?? 0.2)) { const t = spot(u + (0.6 * (r() - 0.5)) / nu, v), l = shade(mix3(c, [1, 0.9, 0.72], 0.05), 1.16); dab(b, [t.p[0] + t.n[0] * 0.008, t.p[1] + t.n[1] * 0.008, t.p[2] + t.n[2] * 0.008], t.n, t.along, t.long * 0.8, t.wide * 0.17, l, { ao: 250, sway, hard: 4, alpha: 0.75 }); }
  }
}
interface Lathe extends Omit<Patch, 'away'> {
  /** Angles from the front, turning toward +x. Absent: all the way round, closing behind. */
  readonly from?: number; readonly to?: number;
  /** Pleats: how many, and how deep at the bottom as a share of the radius. */
  readonly folds?: number; readonly deep?: number;
}
/** Something wrapped round an upright axis: rows of [height, half-width, half-depth, and how far back its middle lies]. */
function lathe(b: Brush, rows: readonly (readonly [number, number, number, number?])[], o: Lathe): void {
  const ring = rows.map(([y, w, d]): Vec3 => [y, w, d]), back = rows.map(([, , , z]): Vec3 => [z ?? 0, 0, 0]), from = o.from ?? PI, to = o.to ?? from + TAU, { folds = 0, deep = 0 } = o, turn = (b.seed % 97) * 0.13;
  const pleat = (a: number, v: number): number => (folds ? sin(a * folds + turn + 1.7 * sin(a * 2 + turn)) * v : 0);
  const colour = o.colour;
  patch(b, (u, v) => { const a = mix(from, to, u), [y, w, d] = along(ring, v), k = 1 + deep * pleat(a, v); return [w * k * sin(a), y, along(back, v)[0] - d * k * cos(a)]; },
    { ...o, away: (p) => [0, p[1], along(back, clamp((rows[0]![0] - p[1]) / (rows[0]![0] - rows[rows.length - 1]![0] || 1)))[0]],
      // Paint is no whiter than white, so pale cloth is laid darker for its folds to have somewhere to go.
      colour: (u, v) => { const c = typeof colour === 'function' ? colour(u, v) : colour; return deep ? shade(c, (1 + 0.44 * pleat(mix(from, to, u), 0.25 + 0.75 * v)) * min(1, 0.78 / max(...c, 0.01))) : c; } });
}
/** A limb, a neck or a branch: round about a line, `r` thick at a and `r2` at c, flattened by `flat` front to back. */
function limb(b: Brush, a: Vec3, c: Vec3, r: number, r2: number, colour: Patch['colour'], nu: number, nv: number, o: Partial<Patch> & { readonly flat?: number; /** Rounded over at the top, as a shoulder is, so its dark middle begins lower or it would look over it. */ readonly cap?: boolean } = {}): void {
  const d = unit([c[0] - a[0], c[1] - a[1], c[2] - a[2]]), x = unit(cross(d, abs(d[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0])), y = cross(d, x), flat = o.flat ?? 1;
  strand(b, [o.cap ? mix3(a, c, 0.16) : a, c], { r: min(r, r2) * 0.96, tip: r2 * 0.9, colour: mix3(typeof colour === 'function' ? colour(0.5, 0.5) : colour, DARK, 0.3), n: 2, hard: 12, ao: 190, sun: 9 });
  patch(b, (u, v) => { const t = u * TAU, w = mix(r, r2, v) * (o.cap ? sqrt(clamp(0.2 + v * 4)) : 1), p = w * cos(t) * flat, q = w * sin(t); return [mix(a[0], c[0], v) + x[0] * p + y[0] * q, mix(a[1], c[1], v) + x[1] * p + y[1] * q, mix(a[2], c[2], v) + x[2] * p + y[2] * q]; },
    { nu, nv, colour, under: 0.7, ...o, away: (p) => { const t = (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]; return [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t]; } });
}
/** One of the few marks that somebody is known by, such as an eye. It is there however little is agreed on, and all of them come and go together as the body does. */
const mark = (b: Brush, p: Vec3, n: Vec3, along: Vec3, long: number, wide: number, colour: Vec3, hard: number, alpha = 1): void => { dab(b, firm(p), n, along, long, wide, colour, { hard, alpha, rand: 111 }); };
/** Whatever has its middle nearer the viewer is laid over the rest. So the strokes since `from` that come within `reach` of a mark that faces along `axis` lie as much deeper as keeps them behind it in a head that is bowed or turned. */
const clear = (b: Brush, from: number, at: Vec3, axis: 0 | 2, reach: number): void => {
  const { pos, n } = b.cloud, out = at[axis], q = out < 0 ? -1 : 1, one = axis ? 0 : 2;
  for (let i = from * 3; i < n * 3; i += 3) { const x = pos[i + one]! - at[one], y = pos[i + 1]! - at[1], d = sqrt(x * x + y * y); if (d < reach) pos[i + axis] = q * min(q * pos[i + axis]!, max(q * out - 0.05 * reach - 0.85 * d, 0.2 * q * out)); }
};
/** One solid mass, darker than what will be painted over it. */
const mass = (b: Brush, at: Vec3, r: Vec3, colour: Vec3, o: { readonly dark?: number; readonly along?: Vec3; readonly ao?: number; readonly sway?: number } = {}): void => {
  b.cloud.push(at, o.along ? facing([0, 0, 1], o.along) : [0, 0, 0, 1], [r[0] * 0.42, r[1] * 0.42, r[2] * 0.42], mix3(colour, DARK, o.dark ?? 0.25), 1, { kind: KIND.CORE, hard: 14, ao: o.ao ?? 190, sun: 10, sway: o.sway ?? 0 });
};

// ── people ──────────────────────────────────────────────────────────────────────────────

const HATS = ['none', 'broad', 'hood', 'cap', 'tall', 'kerchief', 'wrap', 'reed'] as const;
type Hat = (typeof HATS)[number];
type Hair = 'short' | 'long' | 'tail' | 'bun' | 'braid' | 'cloud' | 'bald';
type Cut = 'cloak' | 'cape' | 'coat' | 'robe' | 'poncho' | 'plain';
type Held = 'none' | 'staff' | 'pole' | 'lantern' | 'basket' | 'book' | 'bundle' | 'jar' | 'sack' | 'tool' | 'oar' | 'net';
/** How a thing is held: beside you, hanging from the hand, against the chest, or over the shoulder. */
const GRIP: Readonly<Record<Held, 'none' | 'beside' | 'hang' | 'hug' | 'over'>> = { none: 'none', staff: 'beside', pole: 'beside', oar: 'beside', tool: 'over', net: 'over', lantern: 'hang', basket: 'hang', book: 'hug', bundle: 'hug', jar: 'hug', sack: 'over' };
/** The measure of one person, in metres. The painter and the mover both work from it, so what moves is what was drawn. */
interface Figure {
  readonly h: number; /** 0 slight .. 1 heavy. */ readonly build: number; readonly wide: number;
  readonly head: number; readonly chin: number; readonly shoulder: number; readonly across: number; readonly hip: number; readonly hipX: number;
  readonly ankle: number; readonly leg: number; readonly upper: number; readonly fore: number;
  readonly cut: Cut; readonly hat: Hat; readonly hair: Hair; readonly beard: number; readonly held: Held; readonly left: boolean; readonly old: boolean;
  /** Where a long cloak bends: how high, and how far back the cloth lies there. */ readonly bend: Vec3;
}
const NO = /^(none|no|nothing|bare|without)\b/;
function figure(seed: number, p: Params): Figure {
  const r = dice(seed * 2654435 + 77), roll = Array.from({ length: 12 }, () => r()), w = (i: number): number => roll[i]!, about = [p['age'], p['height'], p['build'], p['calling'], p['hair']].map(wordsOf).join(' ');
  const child = /\b(child|boy|girl|small|infant|young)\b/.test(about) || (typeof p['age'] === 'number' && p['age'] < 13), old = /\b(old|aged|elder|ancient|stooped|white)\b/.test(about) || (typeof p['age'] === 'number' && p['age'] > 62) || (p['age'] === undefined && p['hair'] === undefined && w(0) < 0.16);
  const h = clamp(lengthIn(p['height']) ?? (child ? 1.12 + 0.2 * w(1) : /\b(tall|long|lanky)\b/.test(about) ? 1.9 + 0.06 * w(1) : /\bshort\b/.test(about) ? 1.52 + 0.05 * w(1) : 1.6 + 0.28 * w(1) - (old ? 0.05 : 0)), 0.8, 2.4);
  const b0 = p['build'], build = clamp(typeof b0 === 'number' ? (b0 > 1.5 ? b0 / 10 : b0) : /\b(broad|heavy|stout|big|round|thick|strong|burly)/.test(about) ? 0.88 : /\b(slight|thin|lean|narrow|gaunt|spare|slim|wiry|lanky)/.test(about) ? 0.1 : 0.12 + 0.76 * w(2) * (child ? 0.5 : 1));
  const k = h / 1.75, wide = k * (0.8 + 0.38 * build), head = 0.056 + 0.036 * h, chin = h - 2 * head, hip = h * (child ? 0.47 : 0.5), ankle = 0.075 * k, cloak = p['cloak'];
  const cut: Cut = kindIn(p['cut'] ?? cloak, [[/half|cape|short/, 'cape'], [/coat|jacket/, 'coat'], [/robe|gown|habit|dress/, 'robe'], [/poncho|blanket|shawl/, 'poncho'], [/cloak|mantle/, 'cloak']]) ?? (NO.test(wordsOf(cloak)) || cloak === false ? 'plain' : cloak === undefined ? (['cloak', 'plain', 'coat', 'robe', 'plain', 'cape', 'coat', 'poncho'] as const)[(w(3) * 8) | 0]! : (['cloak', 'cloak', 'cloak', 'coat', 'cape', 'cloak', 'robe', 'poncho'] as const)[(w(3) * 8) | 0]!);
  const hat: Hat = p['hat'] === undefined ? (w(4) < 0.45 ? 'none' : HATS[1 + ((w(5) * 7) | 0)]!) : p['hat'] === false || NO.test(wordsOf(p['hat'])) ? 'none' : kindIn(p['hat'], [[/hood|cowl/, 'hood'], [/broad|brim|wide|sun|straw|felt/, 'broad'], [/reed|cone|conical|rush|rain|pointed/, 'reed'], [/kerchief|scarf|veil|shawl|coif/, 'kerchief'], [/wrap|turban|band/, 'wrap'], [/tall|high|crown|mitre|stovepipe/, 'tall'], [/cap|beret|bonnet|knit|wool|helm|skull/, 'cap']]) ?? HATS[1 + ((w(5) * 7) | 0)]!;
  const hair: Hair = kindIn(p['hair'], [[/bald|shaved|shaven|none/, 'bald'], [/braid|plait/, 'braid'], [/bun|knot|pinned/, 'bun'], [/tail|tied/, 'tail'], [/curl|cloud|wild|frizz|bushy|thick/, 'cloud'], [/long|loose/, 'long'], [/short|cropped|close/, 'short']]) ?? (['short', 'long', 'tail', 'bun', 'braid', 'cloud', 'short', 'short'] as const)[(w(6) * 8) | 0]!;
  const beard = p['beard'] === undefined ? (/beard/.test(about) ? 0.8 : !child && w(7) < 0.26 ? 0.3 + 0.7 * w(8) : 0) : p['beard'] === false || NO.test(wordsOf(p['beard'])) ? 0 : /long|great|full/.test(wordsOf(p['beard'])) ? 1 : 0.6;
  const c = said(p, 'carries', 'carried', 'holds'), held: Held = c === undefined ? (child || w(9) < 0.55 ? 'none' : (['staff', 'lantern', 'basket', 'book', 'sack', 'bundle', 'pole', 'jar', 'tool'] as const)[(w(10) * 9) | 0]!) : c === false || NO.test(wordsOf(c)) ? 'none'
    : kindIn(c, [[/lantern|lamp|light|candle/, 'lantern'], [/basket|pail|bucket|creel/, 'basket'], [/book|ledger|roll|scroll|paper|letter|list|slate|tablet/, 'book'], [/jar|jug|pot|flask|bottle|urn/, 'jar'], [/sack|bag|pack/, 'sack'], [/net/, 'net'], [/oar|paddle/, 'oar'], [/pole|hook|spear|gaff|lance|rod|snuffer/, 'pole'], [/staff|stick|cane|crook/, 'staff'], [/tool|spade|hoe|hammer|axe|rake|shovel|scythe|pick|broom|wrench/, 'tool']]) ?? 'bundle';
  return { h, build, wide, head, chin, shoulder: chin - 0.08 * k, across: (0.152 + 0.045 * build) * k, hip, hipX: 0.082 * wide, ankle, leg: (hip - ankle) / 2, upper: 0.168 * h, fore: 0.15 * h, cut, hat, hair, beard, held, left: w(11) < 0.15, old, bend: [0, hip * 0.87, 0.2 * wide + 0.03] };
}
const DYES = ['madder', 'indigo', 'ochre', 'moss', 'slate', 'umber', 'undyed', 'plum', 'teal', 'rust', 'ash', 'ink', 'rose', 'sage', 'russet', 'cream'] as const;
const SKINS = [0xeac7a8, 0xdcae87, 0xc99368, 0xb27a50, 0x966040, 0x7b4c33, 0x5f3a29, 0x47291f].map(rgb);
const HAIRS = [0x1f1b1c, 0x35261f, 0x4c3425, 0x6e4a2d, 0x8a4527, 0xb8935a, 0x2a2224, 0x5b4636].map(rgb);

const person: Painter = (b) => {
  const f = figure(b.seed, b.params), p = b.params, r = dice(b.seed * 48271 + 5), k = f.h / 1.75, w = f.wide, { hip, shoulder, across } = f;
  // colours: the outermost thing leads, what is under it answers it in light or dark
  const dye = (): Vec3 => mix3(COLOURS[DYES[(r() * DYES.length) | 0]!]!, b.stuff('cloth'), 0.12), lead = colourIn(b, said(p, 'cloak', 'coat', 'robe', 'colour')) ?? dye(), light = (c: Vec3): number => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  let inner = colourIn(b, said(p, 'tunic', 'shirt', 'dress')) ?? dye();
  if (abs(light(inner) - light(lead)) < 0.13) inner = light(lead) > 0.42 ? shade(inner, 0.55) : mix3(inner, COLOURS['linen']!, 0.62);
  const legs = colourIn(b, said(p, 'trousers', 'legs')) ?? mix3(shade(inner, 0.62), COLOURS['umber']!, 0.45), boot = mix3(b.stuff('leather'), [0.12, 0.1, 0.1], 0.3 + 0.35 * r()), trim = colourIn(b, p['trim']) ?? mix3(dye(), COLOURS['cream']!, 0.25), trimmed = r() < 0.6 ? !NO.test(wordsOf(p['trim'])) : p['trim'] !== undefined && !NO.test(wordsOf(p['trim']));
  const pale = /\b(pale|fair|white|ashen)\b/, deep = /\b(black|dark|deep|ebony)\b/, s0 = wordsOf(p['skin']), skin = Array.isArray(p['skin']) || s0.startsWith('#') ? colourIn(b, p['skin'])! : pale.test(s0) ? SKINS[0]! : deep.test(s0) ? SKINS[6]! : /\b(brown|umber|russet)\b/.test(s0) ? SKINS[4]! : /\b(olive|tan|bronze|weathered)\b/.test(s0) ? SKINS[3]! : colourIn(b, p['skin']) ?? mix3(SKINS[(r() * SKINS.length) | 0]!, b.stuff('skin'), 0.18);
  const hair = colourIn(b, p['hair']) ?? (f.old ? mix3(rgb(0xc9c4ba), rgb(0x8e8a84), r()) : HAIRS[(r() * HAIRS.length) | 0]!), hatColour = colourIn(b, p['hat']) ?? (f.hat === 'broad' || f.hat === 'reed' ? mix3(COLOURS['straw']!, COLOURS['umber']!, r() * 0.9) : f.hat === 'hood' ? shade(lead, 0.94) : dye());
  const dusty = (c: Vec3, v: number): Vec3 => mix3(c, [0.45, 0.39, 0.32], 0.3 * clamp((v - 0.78) * 4.5));
  const long = f.cut === 'robe' || (f.cut !== 'coat' && (p['skirt'] !== undefined || r() < 0.36)), skirt = colourIn(b, p['skirt']) ?? (f.cut === 'robe' ? lead : legs);

  // trunk
  // Under a poncho nobody sees the trunk, so it is of the same cloth: where one bends and it comes through, that is a fold.
  const top = f.cut === 'coat' || f.cut === 'robe' || f.cut === 'poncho' ? lead : inner, belly = 1 + 0.35 * clamp(f.build - 0.55) * 2;
  mass(b, [0, mix(hip, shoulder, 0.68), 0], [0.15 * w, 0.17 * k, 0.1 * w], top); mass(b, [0, mix(hip, shoulder, 0.18), 0], [0.135 * w, 0.17 * k, 0.1 * w * belly], top);
  lathe(b, [[shoulder + 0.05 * k, 0.05 * w, 0.055 * w], [shoulder + 0.016 * k, across * 0.5, 0.08 * w], [shoulder - 0.04 * k, across * 0.83, 0.1 * w], [shoulder - 0.13 * k, across * 0.94, 0.118 * w], [mix(hip, shoulder, 0.42), 0.142 * w * sqrt(belly), 0.108 * w * belly], [hip + 0.03 * k, 0.15 * w * sqrt(belly), 0.115 * w * belly], [hip - 0.07 * k, 0.152 * w, 0.118 * w]],
    { nu: 19, nv: 5, tuck: true, folds: 5, deep: 0.018, colour: (u, v) => (abs(u - 0.5) < 0.045 && v < 0.36 && f.cut !== 'plain' ? mix3(top, trim, 0.7) : shade(top, 1.05 - 0.2 * v)), ao: (_, v) => 0.95 - 0.25 * v });
  if (f.cut !== 'poncho' && (f.cut !== 'robe' || r() < 0.7)) lathe(b, [[hip + 0.08 * k, 0.166 * w * sqrt(belly), 0.134 * w * belly], [hip + 0.045 * k, 0.17 * w * sqrt(belly), 0.138 * w * belly]], { nu: 14, nv: 1, flow: 'u', colour: boot, over: 0.35, fat: 1.05 });
  if (trimmed && f.cut !== 'poncho') dab(b, [0, hip + 0.062 * k, -0.15 * w * belly], [0, 0.1, -1], [1, 0, 0], 0.03 * k, 0.022 * k, b.stuff('bronze'), { hard: 11 });
  limb(b, [0, shoulder + 0.02 * k, 0.005], [0, f.chin + 0.03, -0.004], 0.05 * w, 0.047 * k, shade(skin, 0.8), 6, 1, { ao: () => 0.6 });

  // a skirt of some kind hangs from the hip and swings on its own
  let hem = hip, over = legs, behind = legs;
  if (f.cut === 'coat' || long || f.cut === 'plain') {
    b.part('skirt', [0, hip, 0]);
    hem = f.cut === 'coat' ? hip * 0.44 : long ? 0.13 * k + 0.05 * r() : hip * 0.74;
    const flare = f.cut === 'coat' ? 1.5 : long ? (f.cut === 'cloak' ? 1.28 : 1.62) : 1.18, c = f.cut === 'coat' || f.cut === 'robe' ? lead : long ? skirt : top, open = f.cut === 'coat' ? 0.16 : 0, half = f.cut === 'cloak'; over = behind = c;
    lathe(b, [[hip + 0.05 * k, 0.148 * w * sqrt(belly), 0.114 * w * belly], [mix(hip, hem, 0.3), 0.172 * w, 0.142 * w * belly], [mix(hip, hem, 0.7), 0.155 * w * mix(1, flare, 0.72), 0.14 * w * mix(1, flare, 0.72)], [hem, 0.155 * w * flare, 0.142 * w * flare]],
      // Under a cloak only the front of it is ever seen, and the rest would push through the cloth at every step.
      { nu: half ? 11 : long ? 23 : 21, nv: long ? 5 : 3, ...(open ? { from: open, to: TAU - open } : half ? { from: -1.5, to: 1.5 } : {}), folds: long ? 8 : 6, deep: 0.075, colour: (_, v) => dusty(shade(c, 1.02 - 0.12 * v), long ? v : v * 0.8), sway: (_, v) => 16 * v * v, ao: (_, v) => 0.9 - 0.12 * v, under: 1.1 });
    if (trimmed && (long || f.cut === 'coat')) lathe(b, [[hem + 0.03 * k, 0.167 * w * flare, 0.154 * w * flare], [hem - 0.02 * k, 0.169 * w * flare, 0.156 * w * flare]], { fat: 1.05, nu: half ? 10 : 19, nv: 1, flow: 'u', ...(open ? { from: open, to: TAU - open } : half ? { from: -1.5, to: 1.5 } : {}), colour: dusty(trim, 0.88), sway: () => 15, under: 0, over: 0.1 });
    if (long && f.cut !== 'robe' && r() < 0.5) { over = COLOURS['linen']!; lathe(b, [[hip + 0.05 * k, 0.16 * w, 0.13 * w * belly], [mix(hip, hem, 0.35), 0.19 * w, 0.17 * w * belly], [mix(hip, hem, 0.74), 0.21 * w, 0.225 * w]], { nu: 7, nv: 4, from: -0.75, to: 0.75, folds: 3, deep: 0.05, colour: over, sway: (_, v) => 14 * v }); }
  }

  // legs and feet
  // As far down as a skirt hangs they are of its cloth, so where a knee lifts it that reads as a fold and not as a hole. An apron hangs before them only.
  // Under a long one they are parts of their own, which are held within it: lap and calf for thigh and shin, and a foot by itself.
  const knee = f.ankle + f.leg, clad = (y: number, under: Vec3, u = 0.5): Vec3 => (long || y > hem ? shade(abs(u - 0.5) < 0.24 ? over : behind, 0.94) : under);
  for (const s of [-1, 1] as const) {
    const n = s < 0 ? 'L' : 'R', x = s * f.hipX;
    b.part((long ? 'lap' : 'thigh') + n, [x, hip, 0]); if (!long) limb(b, [x, hip - 0.02, 0], [x, knee - 0.015, 0], 0.074 * w, 0.052 * w, (u, v) => clad(mix(hip, knee, v), legs, u), 8, 3); else strand(b, [[x, hip, 0], [x, knee, 0]], { r: 0.05 * w, colour: clad(knee, legs), n: 2 });
    b.part((long ? 'calf' : 'shin') + n, [x, knee, 0]);
    limb(b, [x, knee + 0.02, 0], [x, f.ankle, 0.006], 0.052 * w, 0.038 * w, (u, v) => clad(mix(knee, f.ankle, v), v > 0.38 ? shade(boot, 1.06 - 0.2 * v) : legs, u), 8, 3);
    if (long) b.part('foot' + n, [x, f.ankle, 0]);
    mass(b, [x, 0.042 * k, -0.035 * k], [0.044 * k, 0.04 * k, 0.12 * k], boot, { dark: 0.45 });
    for (const a of [-1, 1]) dab(b, [x + a * 0.034 * k, 0.034 * k, -0.045 * k], [a, 0.25, -0.1], [0, 0, -1], 0.075 * k, 0.027 * k, boot, { ao: 190 });
    for (let i = 0; i < 8; i++) { const t = i / 7, a = (i & 1 ? 1 : -1) * 0.5; dab(b, [x + a * 0.05 * k, (0.082 - 0.045 * t) * k, (0.03 - 0.145 * t) * k], [a, 0.8, -0.4 * t], [0, -0.25, -1], 0.05 * k, 0.026 * k, shade(boot, 1.15 + 0.2 * r()), { ao: 210 }); }
  }

  // arms and hands
  // Under a cloak the upper arm is slighter and of the cloak's own cloth, so where it lifts the cloth it reads as a fold and not as a hole.
  const sleeve = f.cut === 'coat' || f.cut === 'robe' ? lead : inner, loose = f.cut === 'robe' ? 1 : f.cut === 'coat' ? 0.35 : 0.1, under = f.cut === 'cloak' || f.cut === 'cape' || f.cut === 'poncho', upper = under ? shade(lead, 0.9) : sleeve, slim = under ? 0.8 : 1;
  for (const s of [-1, 1] as const) {
    const n = s < 0 ? 'L' : 'R', x = s * across, y = shoulder - 0.045 * k, elbow = y - f.upper, wrist = elbow - f.fore;
    b.part('arm' + n, [x, y, 0]); if (!under) mass(b, [x, y, 0], [0.05 * w, 0.05 * w, 0.05 * w], sleeve); limb(b, [x, y + (under ? -0.05 : 0.026) * k, 0], [x, elbow - 0.01, 0], 0.052 * w * slim, (0.041 + 0.012 * loose) * w * slim, upper, 10, 3, { cap: true, tuck: true });
    if (!under) for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 2.6; dab(b, [x + s * 0.024 * w * cos(a), y + 0.034 * w, 0.034 * w * sin(a)], [s * 0.6 * cos(a), 0.8, 0.8 * sin(a)], [s, -0.75, 0], 0.052 * w, 0.026 * w, shade(sleeve, 1 + 0.12 * r()), { ao: 240 }); }
    b.part('fore' + n, [x, elbow, 0]); limb(b, [x, elbow + 0.015, 0], [x, wrist + 0.012, 0], (0.041 + 0.012 * loose) * w, (0.031 + 0.045 * loose) * w, sleeve, 8, 2, { cap: true, tuck: true, sway: (_, v) => 10 * loose * v });
    if (trimmed) limb(b, [x, wrist + 0.045 * k, 0], [x, wrist + 0.012 * k, 0], (0.039 + 0.049 * loose) * w, (0.041 + 0.052 * loose) * w, mix3(trim, sleeve, 0.35), 8, 1, { flow: 'u', fat: 0.8, under: 0, over: 0.1, sway: () => 10 * loose });
    mass(b, [x, wrist - 0.045 * k, -0.004], [0.032 * k, 0.054 * k, 0.036 * k], skin, { dark: 0.1, ao: 215 });
    for (let i = 0; i < 5; i++) dab(b, [x + s * 0.018 * k, wrist - (0.02 + 0.016 * i) * k, (i - 2) * 0.012 * k], [s, 0.1, -0.2], [0, -1, -0.15], 0.032 * k, 0.012 * k, shade(skin, 0.95 + 0.2 * r()), { ao: 225 });
    // An arm held out is seen from the end of its fist: four fingers bent over, a thumb, and the palm.
    for (let i = 0; i < 4; i++) dab(b, [x + s * 0.004 * k, wrist - (0.088 + 0.004 * (i & 2)) * k, (i - 1.8) * 0.014 * k], [s * 0.3, -0.8, (i - 3) * 0.4], [1, -0.3 * s, 0], 0.027 * k, 0.012 * k, shade(skin, 1.22 - 0.06 * i), { ao: 250, hard: 6 });
    dab(b, [x - s * 0.004 * k, wrist - 0.05 * k, -0.04 * k], [-s * 0.2, -0.1, -1], [s * 0.25, -1, 0], 0.046 * k, 0.02 * k, shade(skin, 1.04), { ao: 240, hard: 5 });
    dab(b, [x - s * 0.034 * k, wrist - 0.05 * k, -0.004], [-s, 0, -0.1], [0, -1, 0], 0.05 * k, 0.036 * k, shade(skin, 0.95), { ao: 215 });
  }

  // cloak: open in front, dark inside
  if (f.cut === 'cloak' || f.cut === 'cape' || f.cut === 'poncho') {
    const first = b.cloud.n; b.part('cloak', [0, shoulder + 0.03 * k, 0.02]);
    const hem = f.cut === 'cloak' ? (0.13 + 0.14 * r()) * k : f.cut === 'cape' ? hip * 0.98 : hip * 0.72, gap = f.cut === 'poncho' ? 0 : f.cut === 'cape' ? 0.42 : 0.5 + 0.2 * r(), wd = f.cut === 'cape' ? 0.97 : 1, side = across + 0.075 * w, colour = (u: number, v: number): Vec3 => (trimmed && gap > 0 && abs(u - 0.5) > 0.48 ? mix3(trim, lead, 0.45) : dusty(shade(lead, 1.08 - 0.16 * v), f.cut === 'cloak' ? v : 0));
    const rows: (readonly [number, number, number, number])[] = [[shoulder + 0.07 * k, 0.062 * w, 0.068 * w, 0.008], [shoulder + 0.035 * k, side * 0.48, 0.1 * w, 0.012], [shoulder - 0.006 * k, side * 0.76, 0.12 * w, 0.014], [shoulder - 0.07 * k, side * 0.91, 0.138 * w, 0.017], [shoulder - 0.2 * k, side * 1.03, 0.16 * w, 0.022], [mix(shoulder, hem, 0.45), side * 1.1 * wd, 0.2 * w * wd, 0.035], [hem, side * 1.3 * wd, 0.265 * w * wd, 0.05]];
    const cloth: Lathe = { nu: f.cut === 'cloak' ? 25 : 21, nv: f.cut === 'cloak' ? 7 : 4, from: gap || PI, to: gap ? TAU - gap : PI + TAU, folds: 7, deep: 0.075, sunk: 0.055, sloped: true, colour, sway: (_, v) => 30 * v * v, ao: (_, v) => 0.98 - 0.12 * v, over: 0.26, tuck: true };
    lathe(b, rows, cloth);
    if (trimmed) { const [y, a, d, z] = rows[rows.length - 1]!; lathe(b, [[y + 0.03 * k, a * 1.06, d * 1.07, z], [y - 0.02 * k, a * 1.07, d * 1.08, z]], { ...cloth, folds: 0, deep: 0, fat: 1.05, nu: 24, nv: 1, tuck: false, flow: 'u', colour: mix3(trim, lead, 0.3), under: 0, over: 0.1, sway: () => 28 }); }
    // The lining faces in, or from behind it would show through the folds as holes.
    if (gap) { const inside = rows.map(([y, a, d, z]) => [y, a * 0.92, d * 0.92, z] as const); lathe({ ...b, seed: b.seed + 1 }, inside.slice(3), { nu: 9, nv: 5, inward: true, from: gap, to: TAU - gap, colour: mix3(shade(lead, 0.42), DARK, 0.4), under: 0, over: 0, ao: () => 0.4 }); dab(b, [0, shoulder + 0.045 * k, -0.092 * w], [0, 0.3, -1], [1, 0, 0], 0.024, 0.02, b.stuff('bronze'), { hard: 11 }); }
    // Seen from behind: a collar turned up, or a hood let down between the shoulders.
    if (f.cut !== 'poncho' && f.hat !== 'hood') { if (r() < 0.45) lathe(b, [[shoulder + 0.1 * k, 0.085 * w, 0.085 * w, 0.02], [shoulder + 0.055 * k, 0.12 * w, 0.115 * w, 0.03], [shoulder + 0.02 * k, 0.1 * w, 0.11 * w, 0.035]], { nu: 11, nv: 3, flow: 'u', from: 0.35, to: TAU - 0.35, colour: shade(lead, 0.88), deep: 0.05, folds: 5 });
      else {
        const y = shoulder - 0.055 * k, z = 0.125 * w, at: Vec3 = [0, y, z], hw = 0.135 * w, hh = 0.13 * k, hd = 0.075 * w;
        patch(b, (u, v) => { const a = (u - 0.5) * PI, q = 0.1 + v * 0.86, wide = sin(q * PI * 0.62 + 0.35) ** 0.8, low = 1 - 0.3 * abs(sin(a)); return [hw * wide * sin(a), y + hh * (1 - 1.9 * q * low), z + hd * sin(q * PI * 0.8) * cos(a) - 0.05 * w * abs(sin(a))]; }, { nu: 9, nv: 5, away: [0, y, 0], tuck: true, colour: (u, v) => shade(lead, 1.12 - 0.24 * v - 0.1 * cos(u * TAU * 3)), over: 0.3, ao: (_, v) => 0.98 - 0.16 * v });
        mass(b, at, [hw * 0.75, hh * 0.7, hd * 0.55], lead, { dark: 0.3 });
        lathe(b, [[shoulder + 0.095 * k, 0.1 * w, 0.095 * w, 0.03], [shoulder + 0.045 * k, 0.128 * w, 0.125 * w, 0.034]], { nu: 11, nv: 1, flow: 'u', from: 0.5, to: TAU - 0.5, colour: shade(lead, 1.06), over: 0.3 });
      } }
    // The lowest row of a long cloak hangs from the rest of it, so that it can fall straight while the back is bent.
    if (f.cut === 'cloak') { const train = b.part('train', f.bend), { pos, obj, n } = b.cloud; for (let i = first; i < n; i++) if (pos[i * 3 + 1]! < f.bend[1]) obj[i] = train; }
  }

  b.part('head', [0, f.chin, 0.004]);
  paintHead(b, f, skin, hair, hatColour, lead, trim);
  if (f.held !== 'none') { b.part('held', [0, 0, 0]); paintHeld(b, f, colourIn(b, said(p, 'carries')) ?? null); }
};

function paintHead(b: Brush, f: Figure, skin: Vec3, hair: Vec3, hat: Vec3, lead: Vec3, trim: Vec3): void {
  const R = f.head, c: Vec3 = [0, f.h - R, 0], rx = R * 0.72, rz = R * 0.84, k = R / 0.132, r = dice(b.seed * 6271 + 3), shadowed = f.hat === 'broad' || f.hat === 'reed' || f.hat === 'hood' ? 0.74 : 1;
  /** A point on the head: `a` round from the front toward +x, `t` down from the crown, 0..1. */
  const on = (a: number, t: number, out = 1): Vec3 => { const q = t * PI, jaw = 1 - 0.24 * clamp((t - 0.55) * 2.4) * (0.5 + 0.5 * abs(cos(a))); return [c[0] + rx * out * jaw * sin(q) * sin(a), c[1] + R * out * cos(q), c[2] - rz * out * jaw * sin(q) * cos(a) - 0.012 * k * clamp((t - 0.5) * 3) * cos(a)]; };
  const nearest = (p: Vec3): Vec3 => [c[0], mix(c[1], p[1], 0.35), c[2]];
  mass(b, c, [rx * 0.93, R * 0.93, rz * 0.93], skin, { dark: 0.18 });
  const first = b.cloud.n;
  patch(b, (u, v) => on((u - 0.5) * 3.7, 0.2 + 0.7 * v), { nu: 9, nv: 6, away: nearest, under: 0, fat: 1.12, over: 0, wander: 0.05,
    colour: (u, v) => { const t = 0.2 + 0.7 * v, front = clamp(1 - abs(u - 0.5) * 3), cheek = front * clamp(1 - abs(t - 0.6) * 7) * clamp(abs(u - 0.5) * 9); let s = mix3(skin, [0.78, 0.34, 0.24], 0.17 * cheek); s = shade(s, 1.06 - 0.24 * clamp((t - 0.68) * 4)); return shadowed < 1 && t < 0.52 ? shade(s, shadowed) : s; }, ao: (_, v) => 0.97 - 0.25 * v });
  // as much face as can be told from across a room
  const dark = mix3(shade(skin, 0.36), [0.16, 0.1, 0.12], 0.4), face = (x: number, t: number, lift: number): Vec3 => { const q = on(x, t); return [q[0], q[1], q[2] - lift]; };
  for (const m of [face(-0.47, 0.5, 0.013), face(0.47, 0.5, 0.013), face(0, 0.695, 0.009)]) clear(b, first, m, 2, 0.06 * k);
  for (const s of [-1, 1]) {
    mark(b, face(s * 0.5, 0.485, 0.009), [s * 0.35, 0.05, -1], [1, 0, 0], 0.026 * k, 0.017 * k, mix3(skin, dark, 0.42), 3, 0.75);
    mark(b, face(s * 0.47, 0.5, 0.013), [s * 0.3, 0, -1], [1, 0, 0], 0.0125 * k, 0.0085 * k, [0.1, 0.075, 0.08], 12);
    mark(b, face(s * 0.49, 0.435, 0.013), [s * 0.3, 0.1, -1], [1, s * (f.old ? -0.12 : 0.1), 0], 0.026 * k, 0.0062 * k, f.hair === 'bald' ? dark : mix3(shade(hair, 0.75), dark, 0.25), 6);
    if (f.hair !== 'long' && f.hair !== 'cloud' && f.hat !== 'hood') mass(b, [c[0] + s * rx * 1.0, c[1] - R * 0.08, c[2] + 0.008], [0.012 * k, 0.028 * k, 0.018 * k], skin, { dark: 0.12 });
  }
  mark(b, face(0, 0.555, 0.016), [0.1, 0.25, -1], [0, 1, 0.25], 0.028 * k, 0.007 * k, shade(mix3(skin, [1, 0.9, 0.76], 0.1), 1.08), 6);
  mark(b, face(0.02, 0.605, 0.014), [0, -0.7, -1], [1, 0, 0], 0.014 * k, 0.007 * k, mix3(skin, dark, 0.55), 5);
  mark(b, face(0, 0.695, 0.009), [0, -0.1, -1], [1, 0, 0], 0.021 * k, 0.0048 * k, mix3(shade(skin, 0.58), [0.5, 0.16, 0.14], 0.4), 7);
  if (f.beard > 0) { const n = round((14 + 22 * f.beard) * b.density); for (let i = 0; i < n; i++) { const a = (r() * 2 - 1) * 1.45, t = mix(0.62 + 0.03 * abs(a), 0.87, r()), q = on(a, t, 1.05); if (abs(a) < 0.3 && t > 0.66 && t < 0.72) continue; const drop = R * 0.62 * f.beard * clamp((t - 0.7) * 5) * (1 - abs(a) * 0.4) * (0.6 + 0.4 * r()); dab(b, [q[0] * (1 - 0.2 * drop / R), q[1] - drop * 0.5, q[2] - 0.006], [q[0] * 4, -0.1, -1], [(r() - 0.5) * 0.4, -1, 0.1], 0.026 * k + drop * 0.5, 0.012 * k, shade(hair, 0.85 + 0.35 * r()), { hard: 7 }); } }

  const hairs = b.cloud.n;
  // hair
  const covered = f.hat === 'cap' || f.hat === 'wrap' || f.hat === 'kerchief' || f.hat === 'tall' || f.hat === 'broad' || f.hat === 'reed' ? 1 : f.hat === 'hood' ? 2 : 0, line = (a: number): number => mix(0.3, f.hair === 'short' || f.hair === 'bald' ? 0.63 : 0.7, clamp((abs(a) - 1.05) * 1.5)), lock = (u: number, v: number): Vec3 => shade(hair, 0.92 + 0.22 * sin(u * 37 + v * 3) * 0.6);
  if (f.hair !== 'bald' && covered < 2) {
    mass(b, [c[0], c[1] + R * 0.16, c[2] + rz * 0.12], [rx * 1.0, R * 0.9, rz * 0.96], hair, { dark: 0.4 });
    patch(b, (u, v) => { const a = u * TAU + PI, bent = ((a % TAU) + TAU) % TAU, away2 = bent > PI ? TAU - bent : bent; return on(a, mix(0.02, line(away2), v), 1.1 + (f.hair === 'cloud' ? 0.1 : 0.02) * sin(u * 31)); }, { nu: 14, nv: 5, away: nearest, colour: lock, over: 0.3, wander: 0.16, under: 1.1, fat: 0.86 });
  }
  if (f.hair === 'cloud' && covered < 2) clump(b, [c[0], c[1] + R * (covered ? -0.02 : 0.22), c[2] + rz * 0.2], [rx * 1.5, R * (covered ? 0.75 : 1.15), rz * 1.32], round(64 * b.density), { size: 0.03 * k, colour: (d, g) => shade(hair, 0.9 + 0.35 * clamp(d[1]) + 0.2 * g()), shell: 7, hard: 7 });
  if (f.hair === 'cloud' && covered === 0) for (let i = 0; i < 8; i++) { const q = on((r() - 0.5) * 2, 0.24 + 0.05 * r(), 1.22); dab(b, q, [q[0], 0.4, -1], [r() - 0.5, -0.6, 0], 0.035 * k, 0.018 * k, shade(hair, 1.1), { hard: 6 }); }
  if (f.hair === 'long') { const end = f.shoulder - 0.13 * k - 0.1 * (b.seed % 3) * k; patch(b, (u, v) => { const a = mix(1.05, TAU - 1.05, u), t = v < 0.42 ? on(a, 0.42 + 0.7 * v, 1.12) : null, side = on(a, 0.7, 1.16), y = mix(side[1], end, (v - 0.42) / 0.58); return t ?? [side[0] * (1.05 + 0.25 * v), y, mix(side[2], 0.13 * f.wide * mix(0.2, 1, ease((0.5 - abs(u - 0.5)) / 0.24)), clamp((v - 0.42) * 2.4)) + 0.01]; }, { nu: 12, nv: 7, away: [0, c[1] - R, 0], colour: lock, over: 0.3, wander: 0.15, sway: (_, v) => 16 * v * v, ao: (_, v) => 0.95 - 0.2 * v }); }
  if (f.hair === 'tail') { const z = c[2] + rz * 1.08; strand(b, [[0, c[1] + R * 0.2, z], [0.01, c[1] - R * 0.5, z + 0.045], [0.02, f.shoulder - 0.12 * k, z + 0.045]], { r: 0.03 * k, tip: 0.014 * k, colour: shade(hair, 0.8), tipColour: hair, tipSway: 30, n: 5 }); for (let i = 0; i < 9; i++) { const t = r(), q = along([[0, c[1] + R * 0.2, z], [0.01, c[1] - R * 0.5, z + 0.045], [0.02, f.shoulder - 0.12 * k, z + 0.045]], t); dab(b, [q[0] + 0.02 * (r() - 0.5), q[1], q[2] + 0.024], [r() - 0.5, 0.2, 1], [0, -1, 0.2], 0.05 * k, 0.012 * k, shade(hair, 0.95 + 0.4 * r()), { sway: 24 * t * t }); } }
  if (f.hair === 'bun') { const q: Vec3 = [0, c[1] + R * (covered ? -0.1 : 0.72), c[2] + rz * (covered ? 1.12 : 0.72)]; mass(b, q, [0.045 * k, 0.042 * k, 0.045 * k], hair, { dark: 0.3 }); for (let i = 0; i < 12; i++) { const a = r() * TAU, e = r() * PI - PI / 2, n: Vec3 = [cos(a) * cos(e), sin(e), sin(a) * cos(e)]; dab(b, [q[0] + n[0] * 0.044 * k, q[1] + n[1] * 0.042 * k, q[2] + n[2] * 0.044 * k], n, [-sin(a), 0.4, cos(a)], 0.03 * k, 0.012 * k, shade(hair, 0.95 + 0.35 * r())); } }
  if (f.hair === 'braid') { const s = b.seed & 1 ? 1 : -1, line2: Vec3[] = [[s * rx * 0.8, c[1] - R * 0.35, c[2] + rz * 0.5], [s * rx * 1.25, f.shoulder + 0.05 * k, -0.02], [s * rx * 1.1, f.shoulder - 0.13 * k, -0.145 * f.wide], [s * rx * 1.0, f.shoulder - 0.3 * k, -0.15 * f.wide]]; for (let i = 0; i < 12; i++) { const q = along(line2, i / 11), t = 0.024 * k * (1 - 0.35 * (i / 11)); mass(b, q, [t, t * 1.25, t], hair, { dark: 0.22 }); dab(b, [q[0] + s * 0.004, q[1], q[2] - t * 0.9], [0.2 * s, 0.1, -1], [i & 1 ? 0.7 : -0.7, -1, 0], t * 1.25, t * 0.5, shade(hair, 1.12), {}); } dab(b, line2[3]!, [0, 0, -1], [1, 0, 0], 0.02, 0.01, trim, { hard: 11 }); }

  // Curls stand round a face and never lie across it.
  if (f.hair === 'cloud') for (const m of [face(-0.47, 0.5, 0.013), face(0.47, 0.5, 0.013), face(0, 0.695, 0.009)]) clear(b, hairs, [m[0], m[1], m[2] + 0.03 * k], 2, 0.09 * k);
  // hats
  const brim = (y: number, inn: number, out: number, droop: number, tilt: number): void => {
    const at = (u: number, v: number): Vec3 => { const a = u * TAU + PI, q = mix(inn, out, v) * (1 + 0.025 * sin(a * 3 + b.seed)); return [q * sin(a), y - droop * v * v - tilt * cos(a) * v, c[2] - q * cos(a) * 1.04]; };
    patch(b, at, { nu: 17, nv: 3, flow: 'u', away: [0, y - 3, 0], colour: (u, v) => shade(hat, 0.98 + 0.08 * sin(u * 60 + v * 9)), over: 0.35 });
    patch({ ...b, seed: b.seed + 9 }, (u, v) => { const q = at(u, v); return [q[0], q[1] - 0.008, q[2]]; }, { nu: 12, nv: 2, flow: 'u', away: [0, y + 3, 0], colour: mix3(shade(hat, 0.45), DARK, 0.25), under: 0, over: 0, ao: () => 0.5 });
  };
  // Whatever is worn sits over the brows, or there would be a mouth and no eyes.
  const y0 = c[1] + R * (f.hat === 'tall' ? 0.6 : 0.38), dome = (up: number, wide: number, flatTop: number, colour: Patch['colour'], nu = 12, nv = 4, flow: 'u' | 'v' = 'u'): void => { mass(b, [0, y0 + up * 0.35, c[2]], [rx * wide * 0.92, up * 0.7, rz * wide * 0.92], hat, { dark: 0.35 }); lathe(b, [[y0 + up, 0.008, 0.008, c[2]], [y0 + up * 0.97, rx * wide * flatTop, rz * wide * flatTop, c[2]], [y0 + up * 0.55, rx * wide * 0.96, rz * wide * 0.96, c[2]], [y0 - R * 0.1, rx * wide, rz * wide, c[2]]], { nu, nv, flow, colour, over: 0.3 }); };
  if (f.hat === 'broad') { brim(y0 + 0.004, rx * 0.95, R * 1.85, 0.035 * k, -0.02 * k); dome(R * 0.78, 1.16, 0.62, (_, v) => (v > 0.7 ? mix3(trim, DARK, 0.15) : hat)); }
  if (f.hat === 'reed') { const o = R * 2.15; lathe(b, [[y0 + R * 1.0, 0.006, 0.006, c[2]], [y0 + R * 0.62, o * 0.42, o * 0.42, c[2]], [y0 - R * 0.02, o, o, c[2]]], { nu: 18, nv: 5, colour: (u, v) => shade(hat, (0.95 + 0.14 * sin(u * 80)) * (v > 0.9 ? 0.8 : 1)), over: 0.35 }); lathe({ ...b, seed: b.seed + 9 }, [[y0 + R * 0.75, 0.03, 0.03, c[2]], [y0 + R * 0.4, o * 0.5, o * 0.5, c[2]], [y0 - R * 0.05, o * 0.97, o * 0.97, c[2]]], { nu: 11, nv: 3, colour: shade(hat, 0.36), under: 0, over: 0, ao: () => 0.45 }); mass(b, [0, y0 + R * 0.4, c[2]], [rx, R * 0.4, rz], hat, { dark: 0.6 }); }
  if (f.hat === 'cap') { dome(R * 0.82, 1.17, 0.7, (u, v) => (v > 0.68 ? shade(hat, 0.8 + 0.14 * sin(u * 90)) : hat), 13, 5, 'v'); if (b.seed & 1) mass(b, [0, y0 + R * 0.86, c[2]], [0.024 * k, 0.022 * k, 0.024 * k], trim, { dark: 0.1 }); }
  if (f.hat === 'tall') dome(R * 1.75, 1.13, 0.86, (_, v) => (v > 0.8 ? trim : shade(hat, 1.06 - 0.12 * v)), 16, 4, 'v');
  if (f.hat === 'wrap') { mass(b, [0, y0 + R * 0.28, c[2] + 0.01], [rx * 1.28, R * 0.6, rz * 1.25], hat, { dark: 0.3 }); const n = round(46 * b.density); for (let i = 0; i < n; i++) { const a = (i / n) * TAU * 5, t = i / n, q = mix(1.34, 0.7, t * t), y = y0 - R * 0.05 + R * 0.92 * t + 0.02 * k * sin(a + 1); dab(b, [rx * q * sin(a), y, c[2] - rz * q * cos(a)], [sin(a), 0.35 + t, -cos(a)], [cos(a), 0.28, sin(a)], 0.052 * k, 0.021 * k, shade(hat, 0.85 + 0.32 * ((i * 7) % 5) / 4), {}); } dab(b, [0, y0 + R * 0.3, c[2] - rz * 1.33], [0, 0.2, -1], [0, 1, 0], 0.02, 0.016, b.stuff('bronze'), { hard: 11 }); }
  if (f.hat === 'kerchief') { patch(b, (u, v) => { const a = u * TAU + PI, bent = ((a % TAU) + TAU) % TAU, far = bent > PI ? TAU - bent : bent; return on(a, mix(0.02, mix(0.3, 0.72, clamp((far - 0.6) * 0.8)), v), 1.19); }, { nu: 14, nv: 5, away: nearest, colour: (u, v) => (v > 0.84 ? trim : shade(hat, 1 + 0.12 * sin(u * 44))), over: 0.25 }); for (const s of [-1, 1]) patch({ ...b, seed: b.seed + 2 + s }, (u, v) => [s * (0.012 + 0.05 * v) + (u - 0.5) * 0.05 * (1 + v), c[1] - R * 0.35 - v * R * 1.15, c[2] + rz * 1.16 + 0.03 * v], { nu: 3, nv: 3, away: [0, c[1], 0], colour: hat, sway: (_, v) => 34 * v }); }
  if (f.hat === 'hood') {
    const hood = (out: number) => (u: number, v: number): Vec3 => { const a = mix(0.92, TAU - 0.92, u), side = clamp(abs(u - 0.5) * 2), t = mix(0.1 - 0.1 * side, 0.94, v), q = on(a, t, out), point = clamp(1 - v * 2.2) * (1 - side); return [q[0] * (1 + 0.12 * v), q[1] + R * 0.1 * (1 - v) + 0.02 * k * point, q[2] + R * 0.32 * point + R * 0.12 * v * (1 - side) - R * 0.24 * side * (1 - v * 0.6)]; };
    mass(b, [0, c[1] + R * 0.12, c[2] + rz * 0.42], [rx * 1.12, R * 1.0, rz * 0.8], lead, { dark: 0.55 });
    patch(b, hood(1.36), { nu: 15, nv: 7, away: [0, c[1], c[2]], colour: (u, v) => (abs(u - 0.5) > 0.46 ? shade(hat, 1.18) : shade(hat, (1.04 - 0.16 * v) * (1 + 0.14 * sin(u * 26 + v * 4)))), over: 0.25 });
    patch({ ...b, seed: b.seed + 4 }, hood(1.26), { nu: 8, nv: 4, away: (p) => [p[0] * 4, p[1], p[2] * 3 + 0.4], colour: mix3(shade(hat, 0.3), DARK, 0.4), under: 0, over: 0, ao: () => 0.35 });
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 1.75, q = on(a, 0.02 + 0.13 * abs(a), 1.33); dab(b, [q[0], q[1] + R * 0.06, q[2] - R * 0.18], [sin(a) * 0.6, 0.8, -0.6], [cos(a), 0, 0], 0.05 * k, 0.018 * k, shade(hat, 1.14), {}); }
  }
}
/** What a person has with them, drawn about the hand that holds it. */
function paintHeld(b: Brush, f: Figure, colour: Vec3 | null): void {
  const wood = b.stuff('timber'), k = f.h / 1.75, r = dice(b.seed + 11), hand = f.h * 0.6;
  const shaft = (up: number, down: number, thick: number, c: Vec3, bend = 0.02): void => { const line: Vec3[] = [[0, -down, 0], [bend, (up - down) / 2, bend * 0.6], [0, up, 0]]; strand(b, line, { r: thick, tip: thick * 0.85, colour: shade(c, 0.85), tipColour: c, n: 9 }); for (let i = 0; i < 12; i++) { const q = along(line, r()), a = r() * TAU; dab(b, [q[0] + cos(a) * thick, q[1], q[2] + sin(a) * thick], [cos(a), 0, sin(a)], [0, 1, 0], 0.09, thick * 0.55, shade(c, 1.05 + 0.3 * r())); } };
  switch (f.held) {
    case 'staff': shaft(f.h * 0.42, hand - 0.03, 0.017, colour ?? wood, 0.035); if (b.seed & 2) strand(b, [[0, f.h * 0.4, 0], [0.02, f.h * 0.47, -0.01], [0.07, f.h * 0.49, -0.04], [0.1, f.h * 0.45, -0.06]], { r: 0.017, tip: 0.01, colour: wood, n: 6 }); else mass(b, [0, f.h * 0.43, 0], [0.03, 0.035, 0.03], wood); break;
    case 'pole': shaft(f.h * 0.98, hand - 0.03, 0.014, colour ?? wood, 0.015); strand(b, [[0, f.h * 0.96, 0], [0, f.h * 1.05, 0], [0.05, f.h * 1.09, 0], [0.09, f.h * 1.04, 0]], { r: 0.011, tip: 0.006, colour: b.stuff('iron'), n: 6 }); if (b.seed & 1) glow(b, [0.0, f.h * 1.06, 0], 0.22, [1, 0.75, 0.38], 90, 0.7); break;
    case 'oar': shaft(f.h * 0.5, hand - 0.35, 0.02, colour ?? wood, 0); patch(b, (u, v) => [(u - 0.5) * 0.17 * sin(PI * (0.18 + 0.72 * v)), -hand + 0.4 - 0.38 * v, 0.012], { nu: 4, nv: 5, away: [0, 0, -1], colour: colour ?? wood }); patch(b, (u, v) => [(u - 0.5) * 0.17 * sin(PI * (0.18 + 0.72 * v)), -hand + 0.4 - 0.38 * v, -0.012], { nu: 4, nv: 5, away: [0, 0, 1], colour: colour ?? wood }); break;
    case 'lantern': lanternAt(b, [0, -0.36 * k, 0], 0.62 * k, b.state !== 'out', colour ?? b.stuff('iron')); break;
    case 'basket': basketAt(b, [0, -0.36 * k, 0], 0.17 * k, colour ?? b.stuff('reed')); break;
    case 'book': bookAt(b, [0.0, -0.07 * k, -0.03 * k], [0.2 * k, 0.05 * k, 0.26 * k], colour ?? b.stuff('leather'), true); break;
    case 'jar': jarAt(b, [0, -0.17 * k, -0.05 * k], 0.12 * k, 0.33 * k, colour ?? b.stuff('clay')); break;
    case 'bundle': bundleAt(b, [0.02, -0.12 * k, -0.06 * k], [0.17 * k, 0.13 * k, 0.12 * k], colour ?? b.stuff('cloth')); break;
    case 'sack': bundleAt(b, [-0.07 * k, -0.2 * k, 0.36 * k], [0.2 * k, 0.27 * k, 0.16 * k], colour ?? COLOURS['undyed']!); strand(b, [[-0.05 * k, 0.09 * k, 0.33 * k], [-0.02, 0.12 * k, 0.16 * k], [0, 0, 0]], { r: 0.022, tip: 0.016, colour: shade(colour ?? COLOURS['undyed']!, 0.8), n: 5 }); break;
    case 'net': for (let i = 0; i < 46 * b.density; i++) { const u = r() * 2 - 1, v = r(), q: Vec3 = [-0.05 + u * 0.17, 0.08 - v * 0.62, 0.3 + 0.07 * sin(u * 9 + v * 5) + 0.05 * v]; strand(b, [q, [q[0] + 0.07 * (i & 1 ? 1 : -1), q[1] - 0.09, q[2] + 0.015]], { r: 0.0065, colour: colour ?? b.stuff('reed'), n: 1, sway: 20 * v }); if (i % 6 === 0) mass(b, q, [0.026, 0.02, 0.026], b.stuff('bark'), { dark: 0.1 }); } strand(b, [[-0.05, 0.1, 0.3], [0, 0.08, 0.15], [0, 0, 0]], { r: 0.014, colour: b.stuff('reed'), n: 4 }); break;
    case 'tool': toolAt(b, [0, -0.42, 0], 1.25 * k, colour, true); break;
    default: break;
  }
}
/** A point where a hand can close round it, at the top. */
function basketAt(b: Brush, at: Vec3, s: number, c: Vec3): void {
  const at2 = { ...b, seed: b.seed + 3 }; mass(b, [at[0], at[1] + s * 0.5, at[2]], [s * 0.86, s * 0.5, s * 0.7], c, { dark: 0.55 });
  patch(at2, (u, v) => { const a = u * TAU, q = mix(1, 0.72, v * v); return [at[0] + s * q * sin(a), at[1] + s * (1 - v), at[2] + s * 0.8 * q * cos(a)]; }, { nu: 14, nv: 4, flow: 'u', away: [at[0], at[1] + s * 0.5, at[2]], colour: (u, v) => shade(c, 0.86 + 0.3 * (((round(u * 14) + round(v * 4)) & 1))), over: 0.2 });
  strand(b, [[at[0] - s * 0.95, at[1] + s, at[2]], [at[0] - s * 0.7, at[1] + s * 1.75, at[2]], [at[0], at[1] + 0.36 * (s / 0.17), at[2]], [at[0] + s * 0.7, at[1] + s * 1.75, at[2]], [at[0] + s * 0.95, at[1] + s, at[2]]], { r: s * 0.075, colour: shade(c, 0.85), n: 9 });
  const r = dice(b.seed + 71), fill = [COLOURS['rust']!, COLOURS['cream']!, COLOURS['sage']!, b.stuff('petal')][b.seed & 3]!;
  for (let i = 0; i < 9; i++) mass(b, [at[0] + (r() - 0.5) * s * 1.3, at[1] + s * (1 + 0.16 * r()), at[2] + (r() - 0.5) * s], [s * 0.25, s * 0.22, s * 0.25], shade(fill, 0.85 + 0.35 * r()), { dark: 0.05, ao: 235 });
}
function lanternAt(b: Brush, at: Vec3, s: number, lit: boolean, iron: Vec3): void {
  const h = 0.38 * s, w = 0.13 * s, [x, y, z] = at, glass: Vec3 = lit ? [1, 0.82, 0.48] : [0.5, 0.56, 0.58];
  mass(b, [x, y + h * 0.5, z], [w * 1.15, h * 0.56, w * 1.15], glass, { dark: lit ? 0.04 : 0.35 });
  if (lit) b.cloud.glow[b.cloud.n - 1] = 235;
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (PI / 2), c = cos(a) * w, d = sin(a) * w; strand(b, [[x + c, y + h * 0.08, z + d], [x + c, y + h * 0.94, z + d]], { r: 0.012 * s, colour: iron, n: 3 }); }
  const ring = (y0: number, r0: number, y1: number, r1: number, c: Vec3): void => patch(b, (u, v) => { const a = u * TAU, q = mix(r0, r1, v); return [x + q * sin(a), y + mix(y0, y1, v), z + q * cos(a)]; }, { nu: 14, nv: 1, flow: 'u', away: [x, y + mix(y0, y1, 0.5) - 0.06 * s, z], colour: c, over: 0.4, fat: 0.85 });
  ring(h * 0.12, w * 1.12, 0, w * 1.2, iron); ring(h * 0.99, w * 0.98, h * 0.92, w * 1.26, shade(iron, 1.05)); ring(h * 1.1, w * 0.6, h * 0.99, w * 0.98, shade(iron, 1.2)); ring(h * 1.22, w * 0.14, h * 1.1, w * 0.6, shade(iron, 1.35)); mass(b, [x, y + h * 1.02, z], [w * 1.1, h * 0.16, w * 1.1], iron); mass(b, [x, y + h * 0.05, z], [w * 1.2, h * 0.09, w * 1.2], iron);
  strand(b, [[x - w * 0.55, y + h * 1.08, z], [x - w * 0.5, y + h * 1.4, z], [x, y + h * 1.58, z], [x + w * 0.5, y + h * 1.4, z], [x + w * 0.55, y + h * 1.08, z]], { r: 0.013 * s, colour: iron, n: 7 });
  if (lit) glow(b, [x, y + h * 0.5, z], 0.95 * s, [1, 0.7, 0.32], 70, 0.8);
}
function bookAt(b: Brush, at: Vec3, [w, h, d]: Vec3, c: Vec3, upright: boolean): void {
  // Drawn lying with its spine toward -x, then stood up against the chest if it is carried.
  const put = (p: Vec3): Vec3 => (upright ? [at[0] + p[0], at[1] + p[2], at[2] - p[1]] : [at[0] + p[0], at[1] + p[1], at[2] + p[2]]), turn = (n: Vec3): Vec3 => (upright ? [n[0], n[2], -n[1]] : n), r = dice(b.seed + 23), page: Vec3 = [0.86, 0.81, 0.69];
  mass(b, put([0, h * 0.5, 0]), upright ? [w * 0.5, d * 0.5, h * 0.5] : [w * 0.5, h * 0.5, d * 0.5], c, { dark: 0.4 });
  const plate = (y: number, n: number): void => { for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) dab(b, put([(i / 3 - 0.5) * w * 0.8, y, (j / 4 - 0.5) * d * 0.8]), turn([0, n, 0]), turn([0.1 * (r() - 0.5), 0, 1]), d * 0.2, w * 0.2, shade(c, 1.0 + 0.1 * r()), { hard: 13 }); };
  plate(h, 1); plate(0, -1);
  for (const [n, long] of [[[1, 0, 0], d], [[0, 0, 1], w], [[0, 0, -1], w]] as const) for (let i = 0; i < 5; i++) for (const y of [0.3, 0.7]) { const t = (i / 4 - 0.5) * long * 0.8; dab(b, put(n[0] ? [w * 0.47, h * y, t] : [t, h * y, n[2] * d * 0.47]), turn(n), turn(n[0] ? [0, 0, 1] : [1, 0, 0]), long * 0.13, h * 0.17, shade(page, 0.85 + 0.2 * r()), { hard: 8, ao: 215 }); }
  for (let j = 0; j < 5; j++) dab(b, put([-w * 0.51, h * 0.5, (j / 4 - 0.5) * d * 0.86]), turn([-1, 0, 0]), turn([0, 0, 1]), d * 0.14, h * 0.5, shade(c, 0.8 + 0.2 * r()), { hard: 10 });
  // Boards a little larger than the leaves, their edges catching the light; bands across the back, a tooled frame, and a title.
  const brass = b.stuff('bronze'), worn = mix3(c, [0.95, 0.85, 0.66], 0.42);
  for (const y of [0.04, 0.96]) { dab(b, put([w * 0.51, h * y, 0]), turn([1, 0, 0]), turn([0, 0, 1]), d * 0.3, h * 0.07, worn, { hard: 13 }); for (const e of [-1, 1]) dab(b, put([0, h * y, e * d * 0.51]), turn([0, 0, e]), turn([1, 0, 0]), w * 0.3, h * 0.07, worn, { hard: 13 }); }
  for (const t of [-0.3, 0, 0.3]) dab(b, put([-w * 0.53, h * 0.5, t * d]), turn([-1, 0.2, 0]), turn([0, 1, 0]), h * 0.36, d * 0.022, shade(c, 1.35), { hard: 11 });
  for (const e of [-1, 1]) { dab(b, put([0.03 * w, h * 1.03, e * d * 0.36]), turn([0, 1, 0]), turn([1, 0, 0]), w * 0.2, d * 0.008, brass, { hard: 11 }); dab(b, put([(0.03 + e * 0.36) * w, h * 1.03, 0]), turn([0, 1, 0]), turn([0, 0, 1]), d * 0.19, w * 0.01, brass, { hard: 11 }); }
  for (const [t, l] of [[-0.1, 0.13], [0.02, 0.09]] as const) dab(b, put([0.03 * w, h * 1.035, t * d]), turn([0, 1, 0]), turn([1, 0, 0]), w * l, d * 0.022, mix3(brass, [1, 0.93, 0.7], 0.35), { hard: 10 });
}
function jarAt(b: Brush, at: Vec3, r: number, h: number, c: Vec3): void {
  const [x, y, z] = at, rows: Vec3[] = [[h, r * 0.56, 0], [h * 0.93, r * 0.6, 0], [h * 0.84, r * 0.5, 0], [h * 0.68, r * 0.92, 0], [h * 0.45, r * 1.02, 0], [h * 0.18, r * 0.78, 0], [0, r * 0.52, 0]], band = mix3(c, [0.92, 0.86, 0.72], 0.6);
  mass(b, [x, y + h * 0.45, z], [r * 0.92, h * 0.46, r * 0.92], c, { dark: 0.35 });
  patch(b, (u, v) => { const a = u * TAU, q = along(rows, v); return [x + q[1] * sin(a), y + q[0], z + q[1] * cos(a)]; }, { nu: 13, nv: 9, flow: 'u', away: (p) => [x, y + mix(h * 0.45, p[1] - y, 0.7), z], colour: (u, v) => (abs(v - 0.44) < 0.05 || (abs(v - 0.55) < 0.05 && sin(u * 44) > 0) ? band : shade(c, 1.06 - 0.25 * v)), over: 0.25 });
  mass(b, [x, y + h * 0.97, z], [r * 0.46, h * 0.03, r * 0.46], shade(c, 0.35));
}
/** A sand-glass: two bulbs and a waist between two boards, the sand running through. w across the boards, h high. */
function sandglass(b: Brush, w: number, h: number): void {
  const wood = mix3(b.stuff('timber'), [0.3, 0.17, 0.1], 0.45), glass = mix3(b.stuff('glass'), [0.86, 0.95, 0.98], 0.35), sand = mix3(b.stuff('sand'), [1, 0.72, 0.3], 0.5), r = dice(b.seed * 5 + 3), R = w * 0.46, th = h * 0.045, y0 = th * 2.2, y1 = h - th * 2.2, mid = (y0 + y1) / 2, half = (y1 - y0) / 2, g = 1 / sqrt(max(0.3, b.density));
  // How wide the glass is, from the waist (0) out to either end (1).
  const wide = (q: number): number => R * 0.74 * (0.07 + 0.93 * sin(PI * clamp(0.08 + 0.72 * q ** 0.85) * 0.62) ** 1.7 * (q > 0.86 ? sqrt(max(0, 1 - ((q - 0.86) / 0.15) ** 2)) * 0.45 + 0.55 : 1));
  for (const s of [-1, 1]) { const y = s < 0 ? th : h - th; mass(b, [0, y, 0], [R, th * 0.9, R], wood, { dark: 0.3 }); mass(b, [0, y - s * th * 1.1, 0], [R * 0.8, th * 0.5, R * 0.8], shade(wood, 0.85), { dark: 0.3 });
    const n = round(16 / g); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, o: Vec3 = [sin(a), 0, cos(a)]; dab(b, [o[0] * R, y, o[2] * R], o, [o[2], 0, -o[0]], (PI * R) / n * 1.25, th * 0.75, shade(wood, 0.9 + 0.35 * r()), { hard: 12 }); dab(b, [o[0] * R * 0.6, y + th * 0.95, o[2] * R * 0.6], [0, 1, 0], [1, 0, 0.1], R * 0.42, (PI * R) / n, shade(wood, 1.05 + 0.25 * r()), { hard: 10 }); } }
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU, x = R * 0.88 * sin(a), z = R * 0.88 * cos(a); strand(b, [[x, y0 * 0.6, z], [x, mid, z], [x, h - y0 * 0.6, z]], { r: w * 0.032, colour: wood, n: 9 }); mass(b, [x, mid, z], [w * 0.05, h * 0.03, w * 0.05], shade(wood, 1.15), { dark: 0.2 }); }
  // Sand: a hollow going down above, a hill growing below, and a thread between them.
  const heap = (from: number, to: number, up: number): void => { const n = round(5 / g), m = round(14 / g); for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const q = mix(from, to, (j + 0.5) / n), a = ((i + 0.5 * (j & 1)) / m) * TAU, k = wide(q) * 0.93, o: Vec3 = [sin(a), 0, cos(a)]; dab(b, [o[0] * k, mid + up * q * half, o[2] * k], unit([o[0], -up * 0.35, o[2]]), [o[2], 0, -o[0]], (PI * k) / m * 1.5, (abs(to - from) * half) / n * 0.85, shade(sand, 0.86 + 0.3 * r()), { hard: 8 }); } };
  heap(0.05, 0.42, 1); heap(0.6, 0.98, -1); mass(b, [0, mid + 0.24 * half, 0], [wide(0.3) * 0.8, 0.17 * half, wide(0.3) * 0.8], sand, { dark: 0.15 }); mass(b, [0, mid - 0.82 * half, 0], [wide(0.8) * 0.9, 0.17 * half, wide(0.8) * 0.9], sand, { dark: 0.15 });
  for (const [q, up, e] of [[0.42, 1, -0.05], [0.6, -1, 0.13]] as const) for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, k = wide(q) * 0.55; dab(b, [sin(a) * k, mid + up * q * half + e * half * 0.5, cos(a) * k], unit([sin(a) * 0.5 * -up, 1, cos(a) * 0.5 * -up]), [cos(a), 0, -sin(a)], k * 0.55, k * 0.55, shade(sand, 1.1 + 0.15 * r()), { hard: 7 }); }
  for (let i = 0; i < 12; i++) b.cloud.push([0, mup(i), 0], [0, 0, 0, 1], [w * 0.008, half * 0.035, w * 0.008], shade(sand, 1.2), 0.95, { kind: KIND.CORE, hard: 8, ao: 250, sway: 8 });
  function mup(i: number): number { return mid + half * (0.06 - 0.6 * (i / 11)); }
  // The glass: thin panes the far side shows through, and the light it catches down one side.
  const rows = round(9 / g), cols = round(12 / g); for (const up of [-1, 1]) for (let j = 0; j < rows; j++) { const q = (j + 0.5) / rows, k = wide(q), slope = (wide(min(1, q + 0.05)) - wide(max(0, q - 0.05))) / (0.1 * half); for (let i = 0; i < cols; i++) { const a = ((i + 0.5 * (j & 1)) / cols) * TAU, o: Vec3 = [sin(a), 0, cos(a)], nn = unit([o[0], -up * slope, o[2]]); b.cloud.push([o[0] * k, mid + up * q * half, o[2] * k], facing(nn, [slope * o[0], up, slope * o[2]]), [(half / rows) * 0.62, (PI * k) / cols * 0.62, 0.003], mix3(glass, [1, 1, 1], 0.35 * r()), 0.2, { kind: KIND.CORE, hard: 5, ao: 255 }); }
    for (const [a, l] of [[2.5, 0.8], [-0.7, 0.8], [0.95, 0.45], [-2.2, 0.45]] as const) if (q > 0.2 && q < 0.93) dab(b, [sin(a) * k * 1.01, mid + up * q * half, cos(a) * k * 1.01], unit([sin(a), -up * slope, cos(a)]), [slope * sin(a), up, slope * cos(a)], half / rows * 0.75, w * 0.012, [0.98, 1, 1], { hard: 6, alpha: l, glow: 60 }); }
}
function bundleAt(b: Brush, at: Vec3, s: Vec3, c: Vec3): void {
  const [x, y, z] = at, r = dice(b.seed + 37);
  // A square of cloth round something, its corners brought up and knotted: it sits broad and squarish, draws in under the knot, and the folds all run to it.
  const out = (a: number, v0: number): readonly [number, number] => { const v = clamp(v0), q = v < 0.3 ? 0.2 + 0.72 * sin((v / 0.3) * 1.35) : 0.9 + 0.12 * sin(((v - 0.3) / 0.7) * PI) - 0.16 * clamp((v - 0.8) / 0.2); return [q * (1 + 0.09 * cos(4 * a)) * (1 + 0.035 * sin(a * 9 + b.seed) * (1 - v)), 0.98 - 1.98 * v ** 0.85]; };
  const on = (a: number, v: number, off = 1): Vec3 => { const [q, h] = out(a, v); return [x + s[0] * q * off * sin(a), y + s[1] * h, z + s[2] * q * off * cos(a)]; };
  mass(b, [x, y - s[1] * 0.12, z], [s[0] * 0.86, s[1] * 0.82, s[2] * 0.86], c, { dark: 0.4 });
  patch(b, (u, v) => on(u * TAU, v), { nu: 14, nv: 7, away: at, colour: (u, v) => shade(c, (1.12 - 0.34 * v) * (1 + 0.1 * sin(u * TAU * 9 + b.seed) * (1 - 0.6 * v))), over: 0.3, ao: (_, v) => 0.98 - 0.35 * v });
  for (let i = 0; i < 9; i++) { const a = ((i + 0.6 * r()) / 9) * TAU, to = 0.35 + 0.35 * r(); strand(b, [on(a, 0.04, 1.02), on(a + 0.05, 0.2, 1.02), on(a + 0.12 * (r() - 0.5), to, 1.015)], { r: s[0] * 0.03, tip: s[0] * 0.008, colour: shade(c, 0.6), n: 7, hard: 6 }); }
  const knot: Vec3 = [x, y + s[1] * 1.08, z]; mass(b, knot, [s[0] * 0.24, s[1] * 0.22, s[2] * 0.24], shade(c, 1.02), { dark: 0.25 });
  for (let i = 0; i < 4; i++) { const a = b.seed + i * (TAU / 4) + 0.5 * (r() - 0.5), l = 0.5 + 0.22 * r(), w: Vec3 = [sin(a), 0, cos(a)]; for (let j = 0; j < 4; j++) { const t = (j + 0.5) / 4, p: Vec3 = [knot[0] + w[0] * s[0] * l * t, knot[1] + s[1] * (0.3 * sin(t * 2.7) - 0.2 * t), knot[2] + w[2] * s[2] * l * t]; dab(b, p, unit([-w[0] * 0.5, 1, -w[2] * 0.5]), unit([w[0], 1.1 - 2 * t, w[2]]), s[0] * l * 0.27, s[0] * (0.1 + 0.13 * t) * (j === 3 ? 0.75 : 1), shade(c, 1.0 + 0.22 * t + 0.1 * r()), {}); } }
}
function toolAt(b: Brush, at: Vec3, h: number, colour: Vec3 | null, carried: boolean): void {
  const wood = b.stuff('timber'), iron = colour ?? b.stuff('iron'), r = dice(b.seed + 41), [x, y, z] = at, kind = kindIn(said(b.params, 'kind', 'like', 'carries'), [[/spade|shovel/, 'spade'], [/hammer|mallet/, 'hammer'], [/hoe|rake|pick|scythe/, 'rake'], [/axe/, 'axe']] as const) ?? (['spade', 'hammer', 'rake', 'axe'] as const)[b.seed & 3]!;
  const T = (p: Vec3): Vec3 => { if (!carried) return [x + p[0], y + p[1], z + p[2]]; const a = 0.95, v = p[1] - h * 0.18; return [x + p[0], y + 0.42 + v * cos(a) - 0.0, z + v * sin(a) + p[2]]; };
  strand(b, [T([0, h * 0.06, 0]), T([0.012, h * 0.5, 0.006]), T([0, h * 0.96, 0])], { r: 0.018, colour: shade(wood, 0.85), tipColour: wood, n: 8 });
  for (let i = 0; i < 9; i++) { const t = r(), a = r() * TAU; dab(b, T([cos(a) * 0.018, h * (0.1 + 0.8 * t), sin(a) * 0.018]), [cos(a), 0, sin(a)], carried ? [0, cos(0.95), sin(0.95)] : [0, 1, 0], 0.08, 0.01, shade(wood, 1.05 + 0.35 * r())); }
  const plate = (at3: (u: number, v: number) => Vec3, nu: number, nv: number): void => { for (const s of [-1, 1]) patch({ ...b, seed: b.seed + s }, (u, v) => { const p = at3(u, v); return T([p[0], p[1], p[2] + s * 0.007]); }, { nu, nv, away: (p) => { const q = T([0, h * 0.9, -s * 9]); return [p[0], q[1], q[2]]; }, colour: (_, v) => shade(iron, 1.0 + 0.45 * v), over: 0.4 }); };
  if (kind === 'spade') plate((u, v) => [(u - 0.5) * 0.2 * (1 - 0.35 * v * v), h * (0.97 + 0.21 * v), 0], 4, 5);
  else if (kind === 'hammer') { mass(b, T([0, h * 0.97, 0]), [0.13, 0.05, 0.05], iron, { dark: 0.2 }); for (let i = 0; i < 8; i++) dab(b, T([(i / 7 - 0.5) * 0.22, h * 0.97 + 0.045 * (i & 1 ? 1 : 0), i & 1 ? 0 : 0.05 * (i & 2 ? 1 : -1)]), i & 1 ? [0, 1, 0] : [0, 0.1, i & 2 ? 1 : -1], [1, 0, 0], 0.05, 0.032, shade(iron, 1.1 + 0.4 * r()), { hard: 11 }); }
  else if (kind === 'rake') { strand(b, [T([-0.17, h * 0.98, 0]), T([0, h * 1.0, 0]), T([0.17, h * 0.98, 0])], { r: 0.016, colour: iron, n: 5 }); for (let i = 0; i < 6; i++) { const q = (i / 5 - 0.5) * 0.32; strand(b, [T([q, h * 0.98, 0]), T([q, h * 0.98, -0.07]), T([q, h * 0.93, -0.1])], { r: 0.009, tip: 0.004, colour: shade(iron, 1.2), n: 3 }); } }
  else plate((u, v) => [0.02 + 0.17 * u, h * (0.93 + (v - 0.5) * (0.07 + 0.1 * u)), 0], 4, 3);
}

// ── animals ─────────────────────────────────────────────────────────────────────────────

/** The measure of one four-legged animal, metres. */
interface Beast {
  readonly kind: string; /** To the shoulder. */ readonly tall: number; readonly long: number; readonly girth: number; readonly leg: number; readonly thick: number; readonly neck: number; /** Radians above level. */ readonly rise: number;
  readonly face: number; readonly tail: 'short' | 'long' | 'brush' | 'hair' | 'none'; readonly horn: 'none' | 'branch' | 'back' | 'side' | 'spire'; readonly ears: number; readonly wool: number; readonly mane: boolean; readonly grazes: boolean;
}
const BEASTS: Readonly<Record<string, Beast>> = {
  deer: { kind: 'deer', tall: 1.05, long: 0.86, girth: 0.165, leg: 0.62, thick: 0.034, neck: 0.46, rise: 0.95, face: 0.25, tail: 'short', horn: 'branch', ears: 0.13, wool: 0, mane: false, grazes: true },
  goat: { kind: 'goat', tall: 0.76, long: 0.66, girth: 0.155, leg: 0.52, thick: 0.034, neck: 0.27, rise: 0.75, face: 0.2, tail: 'short', horn: 'back', ears: 0.11, wool: 0.35, mane: false, grazes: true },
  hound: { kind: 'hound', tall: 0.68, long: 0.66, girth: 0.125, leg: 0.6, thick: 0.031, neck: 0.22, rise: 0.8, face: 0.21, tail: 'long', horn: 'none', ears: 0.09, wool: 0, mane: false, grazes: false },
  ox: { kind: 'ox', tall: 1.36, long: 1.3, girth: 0.32, leg: 0.5, thick: 0.065, neck: 0.42, rise: 0.16, face: 0.38, tail: 'brush', horn: 'side', ears: 0.15, wool: 0.12, mane: false, grazes: true },
  horse: { kind: 'horse', tall: 1.42, long: 1.22, girth: 0.25, leg: 0.6, thick: 0.046, neck: 0.66, rise: 0.82, face: 0.42, tail: 'hair', horn: 'none', ears: 0.12, wool: 0, mane: true, grazes: true },
  sheep: { kind: 'sheep', tall: 0.7, long: 0.66, girth: 0.17, leg: 0.42, thick: 0.03, neck: 0.18, rise: 0.55, face: 0.2, tail: 'none', horn: 'none', ears: 0.11, wool: 1, mane: false, grazes: true },
  fox: { kind: 'fox', tall: 0.42, long: 0.46, girth: 0.085, leg: 0.52, thick: 0.022, neck: 0.14, rise: 0.6, face: 0.17, tail: 'brush', horn: 'none', ears: 0.09, wool: 0.1, mane: false, grazes: false },
};
const LIKE: readonly (readonly [RegExp, string])[] = [[/deer|hind|stag|elk|antelope|doe|hart/, 'deer'], [/goat|ibex|kid/, 'goat'], [/hound|dog|wolf|cur|lynx|cat/, 'hound'], [/ox|cow|bull|cattle|buffalo|boar|pig|bear|yak/, 'ox'], [/horse|pony|mule|donkey|ass|mare|camel/, 'horse'], [/sheep|ewe|ram|lamb/, 'sheep'], [/fox|hare|marten|badger|otter/, 'fox']];
/** What it is by nature comes from its kind, so a herd is one herd; what it is by itself comes from its seed. */
function beastOf(seed: number, p: Params): Beast {
  const nature = typeof p['herd'] === 'number' ? p['herd'] : seed, r = dice(seed * 911 + 3), base = BEASTS[kindIn(said(p, 'kind', 'like'), LIKE) ?? kindIn(p['called'], LIKE) ?? ['deer', 'goat', 'hound', 'ox', 'horse', 'sheep', 'fox'][(nature >>> 3) % 7]!]!, own = 0.93 + 0.14 * r();
  const tall = clamp(lengthIn(p['height']) ?? base.tall, 0.2, 5) * own, k = tall / base.tall, neck = p['neck'], long = typeof neck === 'number' ? neck : /long/.test(wordsOf(neck)) ? base.neck * 1.7 : /short|none/.test(wordsOf(neck)) ? base.neck * 0.6 : base.neck;
  const horn = p['horn'] === undefined ? (base.horn === 'branch' && r() < 0.45 ? 'none' : base.horn) : p['horn'] === false || NO.test(wordsOf(p['horn'])) || p['horn'] === 0 ? 'none' : kindIn(p['horn'], [[/branch|antler|tine/, 'branch'], [/side|wide|spread/, 'side'], [/one|single|spire|straight/, 'spire'], [/back|curl|curv|swept/, 'back']] as const) ?? (base.horn === 'none' ? 'back' : base.horn);
  const tail = p['tail'] === undefined ? base.tail : p['tail'] === false || NO.test(wordsOf(p['tail'])) ? 'none' : kindIn(p['tail'], [[/brush|bush|tuft/, 'brush'], [/hair|flow/, 'hair'], [/short|stub/, 'short'], [/long/, 'long']] as const) ?? 'long';
  return { ...base, tall, long: base.long * k, girth: base.girth * k * (0.94 + 0.12 * r()), thick: base.thick * k, neck: long * k, face: base.face * k, ears: base.ears * k, horn, tail };
}
/** Where a beast's joints are when it stands. */
const stance = (f: Beast): { readonly z: number; readonly x: number; readonly top: number; readonly thigh: number; readonly shin: number; readonly foot: number; readonly root: Vec3 } => {
  const top = f.tall * f.leg + f.girth * 0.5, foot = f.thick * 1.1, l = top - foot;
  return { z: f.long * 0.4, x: f.girth * 0.6, top, thigh: l / 2, shin: l / 2, foot, root: [0, f.tall - f.girth * 0.55, -f.long * 0.46] };
};
const beast: Painter = (b) => {
  const f = beastOf(b.seed, b.params), s = stance(f), r = dice(b.seed * 523 + 1), coat0 = colourIn(b, said(b.params, 'colour', 'color', 'coat')), nature = dice((typeof b.params['herd'] === 'number' ? b.params['herd'] : b.seed) * 77 + 5);
  const hue = nature(), coat = mix3(coat0 ?? mix3(b.stuff('hide'), [COLOURS['russet']!, COLOURS['umber']!, COLOURS['ash']!, COLOURS['cream']!, COLOURS['black']!][(nature() * 5) | 0]!, 0.25 + 0.45 * hue), r() < 0.5 ? COLOURS['umber']! : COLOURS['cream']!, 0.14 * r()), pale = mix3(coat, COLOURS['cream']!, 0.55), dark = mix3(coat, [0.13, 0.1, 0.1], 0.6), y = f.tall - f.girth, G = f.girth, L = f.long, k = f.tall / 1.05;
  const pied = r() < 0.3 ? 1 : 0, spots = (p: Vec3): Vec3 => (f.wool > 0.8 && !coat0 ? shade(COLOURS['cream']!, 0.8) : pied && fbm3(p[0] * 4 / k + b.seed % 91, p[1] * 4 / k, p[2] * 3 / k, 2) > 0.55 ? pale : coat);
  // trunk: rump to chest
  const spine: Vec3[] = [[0, y + 0.0 * G, L * 0.56], [0, y + 0.1 * G, L * 0.4], [0, y - 0.02 * G, L * 0.05], [0, y - 0.06 * G, -L * 0.3], [0, y + 0.08 * G, -L * 0.54]], rad: Vec3[] = [[0.42, 0.5, 0], [0.86, 0.98, 0], [0.84, 0.92, 0], [0.94, 1.12, 0], [0.46, 0.62, 0]];
  for (const [z, q] of [[0.36, 0.9], [0.05, 0.88], [-0.28, 0.98]] as const) mass(b, [0, y, L * z], [G * 0.8 * q, G * 0.93 * q, L * 0.25], coat, { dark: 0.38 });
  patch(b, (u, v) => { const a = u * TAU, c = along(spine, v), q = along(rad, v); return [G * q[0] * sin(a), c[1] + G * q[1] * -cos(a) * -1, c[2]]; }, { nu: 19, nv: 8, away: (p) => [0, y, clamp(p[2], -L * 0.36, L * 0.4)],
    colour: (u, v) => { const up = cos(u * TAU), c = spots([sin(u * TAU) * G, y + up * G, v * L]); return mix3(shade(c, 1 + 0.12 * up), up < -0.35 ? pale : dark, up < -0.35 ? 0.5 : 0.28 * clamp(up)); }, ao: (u) => 0.72 + 0.28 * cos(u * TAU), over: 0.3, wander: 0.14 });
  // a fleece is short curls, each its own mark, standing out from the body
  if (f.wool > 0.25) for (let i = 0, n = round((f.wool > 0.8 ? 250 : 120) * b.density); i < n; i++) {
    const v = 0.04 + 0.86 * ((i * 0.618034) % 1), a = f.wool > 0.8 ? r() * TAU : (r() * 2 - 1) * 1.9, c = along(spine, v), q = along(rad, v), out = 1 + (0.1 + 0.2 * r()) * f.wool, e: Vec3 = [sin(a), cos(a), 0.5 * (r() - 0.5)], base = f.wool > 0.8 && !coat0 ? COLOURS['cream']! : coat;
    dab(b, [G * q[0] * e[0] * out, c[1] + G * q[1] * e[1] * out, c[2] + 0.02 * (r() - 0.5)], e, [cos(a) * (r() - 0.5), -0.6 * abs(e[0]) - 0.2, r() - 0.5], 0.062 * k * (0.8 + 0.5 * r()), 0.042 * k, mix3(shade(base, 0.86 + 0.2 * r()), DARK, e[1] < -0.2 ? 0.3 : 0), { ao: 175 + 75 * clamp(e[1] * 0.6 + 0.5), hard: 8 });
  }
  // legs: the upper joint is deep in the body, so it never comes away
  for (const [n, sx, sz] of [['FL', -1, -1], ['FR', 1, -1], ['HL', -1, 1], ['HR', 1, 1]] as const) {
    const x = sx * s.x, z = sz * s.z, mid = s.top - (s.top - s.foot) / 2, meat = sz > 0 ? 2.15 : 1.6;
    b.part('up' + n, [x, s.top, z]); mass(b, [x, s.top, z], [G * 0.36, G * 0.6, G * (sz > 0 ? 0.56 : 0.44)], coat, { dark: 0.3 }); limb(b, [x, s.top + G * 0.35, z], [x, mid, z], f.thick * meat, f.thick * 0.92, (_, v) => shade(mix3(coat, dark, 0.3 * v), 1.02), 7, 3, { cap: true, tuck: true });
    b.part('low' + n, [x, mid, z]); mass(b, [x, mid, z], [f.thick * 0.95, f.thick * 1.15, f.thick * 1.05], dark); limb(b, [x, mid + 0.01, z], [x, s.foot, z], f.thick * 0.86, f.thick * 0.62, (_, v) => (v > 0.75 ? shade(dark, 0.8) : mix3(coat, dark, 0.35 + 0.4 * v)), 6, 3);
    mass(b, [x, s.foot * 0.55, z - f.thick * 0.35], [f.thick * 0.95, s.foot * 0.62, f.thick * 1.25], [0.16, 0.13, 0.12], { dark: 0.1 });
  }
  // neck and head together
  b.part('head', s.root); const first = b.cloud.n;
  const dir: Vec3 = [0, sin(f.rise), -cos(f.rise)], poll: Vec3 = [0, s.root[1] + dir[1] * f.neck, s.root[2] + dir[2] * f.neck], F = f.face, nose: Vec3 = [0, poll[1] - F * 0.42, poll[2] - F * 0.9], nr = G * (f.kind === 'ox' ? 0.62 : 0.5);
  mass(b, s.root, [nr * 1.05, nr * 1.25, nr * 1.2], coat, { dark: 0.3 }); limb(b, [0, s.root[1] - 0.02, s.root[2] + G * 0.18], [0, poll[1], poll[2] + F * 0.06], nr * 1.22, F * 0.25, (u) => shade(coat, 1 + 0.1 * sin(u * TAU)), 8, 6, { flat: 0.78, over: 0.3 });
  mass(b, [0, poll[1] - F * 0.05, poll[2] - F * 0.12], [F * 0.24, F * 0.27, F * 0.3], coat, { dark: 0.2 }); limb(b, [0, poll[1] + F * 0.02, poll[2] + F * 0.08], nose, F * 0.27, F * 0.135, (_, v) => (v > 0.8 ? mix3(dark, [0.2, 0.14, 0.14], 0.5) : mix3(coat, v > 0.45 ? pale : coat, 0.35)), 8, 5, { flat: 0.82 });
  mass(b, nose, [F * 0.12, F * 0.12, F * 0.11], dark, { dark: 0.3 });
  for (const q of [-1, 1]) clear(b, first, [q * F * 0.215, poll[1] - F * 0.03, poll[2] - F * 0.2], 0, F * 0.3);
  for (const q of [-1, 1]) {
    mark(b, [q * F * 0.215, poll[1] - F * 0.03, poll[2] - F * 0.2], [q, 0.15, -0.35], [0, -0.4, -1], F * 0.075, F * 0.05, [0.07, 0.05, 0.05], 13); mark(b, [q * F * 0.226, poll[1] - F * 0.012, poll[2] - F * 0.215], [q, 0.3, -0.35], [0, 0, 1], F * 0.02, F * 0.016, [0.95, 0.92, 0.85], 12);
    const ear: Vec3 = f.kind === 'hound' || f.kind === 'fox' ? [q * 0.35, 1, 0.12] : [q * 1, 0.45, 0.25], e = unit(ear), base: Vec3 = [q * F * 0.17, poll[1] + F * 0.16, poll[2] + F * 0.04];
    strand(b, [base, [base[0] + e[0] * f.ears * 0.6, base[1] + e[1] * f.ears * 0.6, base[2] + e[2] * f.ears * 0.6], [base[0] + e[0] * f.ears, base[1] + e[1] * f.ears * 0.95, base[2] + e[2] * f.ears]], { r: f.ears * 0.24, tip: f.ears * 0.07, colour: shade(coat, 0.9), n: 4 });
    const horn = b.stuff('hide'), bone = mix3(horn, COLOURS['cream']!, 0.35), H = f.tall, o: Vec3 = [q * F * 0.1, poll[1] + F * 0.2, poll[2]];
    if (f.horn === 'back') { const line: Vec3[] = [o, [o[0] + q * 0.03 * H, o[1] + 0.15 * H, o[2] + 0.05 * H], [o[0] + q * 0.09 * H, o[1] + 0.2 * H, o[2] + 0.2 * H], [o[0] + q * 0.16 * H, o[1] + 0.12 * H, o[2] + 0.31 * H]]; strand(b, line, { r: 0.03 * H, tip: 0.007 * H, colour: shade(bone, 0.7), tipColour: bone, n: 9 }); }
    if (f.horn === 'side') strand(b, [o, [o[0] + q * 0.13 * H, o[1] + 0.0 * H, o[2] - 0.02 * H], [o[0] + q * 0.21 * H, o[1] + 0.07 * H, o[2] - 0.06 * H], [o[0] + q * 0.2 * H, o[1] + 0.19 * H, o[2] - 0.06 * H]], { r: 0.027 * H, tip: 0.006 * H, colour: bone, tipColour: shade(bone, 0.45), n: 9 });
    if (f.horn === 'branch') { const beam: Vec3[] = [o, [o[0] + q * 0.1 * H, o[1] + 0.15 * H, o[2] + 0.07 * H], [o[0] + q * 0.17 * H, o[1] + 0.31 * H, o[2] + 0.04 * H], [o[0] + q * 0.11 * H, o[1] + 0.46 * H, o[2] - 0.05 * H]]; strand(b, beam, { r: 0.017 * H, tip: 0.007 * H, colour: shade(bone, 0.75), tipColour: bone, n: 10 }); for (const [t, l] of [[0.12, 0.13], [0.45, 0.14], [0.72, 0.13]] as const) { const p = along(beam, t); strand(b, [p, [p[0] + q * 0.02 * H, p[1] + l * 0.45 * H, p[2] - l * 0.55 * H], [p[0] + q * 0.025 * H, p[1] + l * H, p[2] - l * 0.62 * H]], { r: 0.011 * H, tip: 0.004 * H, colour: bone, n: 4 }); } }
  }
  if (f.horn === 'spire') strand(b, [[0, poll[1] + F * 0.2, poll[2] - F * 0.12], [0, poll[1] + F * 0.3 + 0.32 * f.tall, poll[2] - F * 0.3 - 0.12 * f.tall]], { r: 0.022 * f.tall, tip: 0.004 * f.tall, colour: COLOURS['cream']!, n: 7 });
  if (f.kind === 'goat') for (let i = 0; i < 6; i++) dab(b, [(i - 2.5) * 0.008, nose[1] - F * 0.22, nose[2] + F * 0.2], [i - 2.5, 0, -1], [0, -1, 0.1], F * 0.2, F * 0.04, shade(pale, 0.9 + 0.2 * r()), { sway: 14 });
  if (f.mane) for (let i = 0; i < 26 * b.density; i++) { const t = i / (26 * b.density), p: Vec3 = [0, mix(s.root[1] + nr * 1.0, poll[1] + F * 0.24, t), mix(s.root[2] + G * 0.45, poll[2] + F * 0.16, t)], q = i & 1 ? 1 : -1; dab(b, [q * F * 0.13, p[1] - 0.06, p[2] + 0.01], [q, 0.25, 0.3], [0.25 * q, -1, 0.35], 0.11 * k, 0.03 * k, shade(dark, 0.7 + 0.5 * r()), { sway: 18 }); }
  if (f.tail !== 'none') {
    const o: Vec3 = [0, y + G * 0.55, L * 0.52]; b.part('tail', o);
    const T = f.tall, line: Vec3[] = f.tail === 'short' ? [o, [0, o[1] + 0.02 * T, o[2] + 0.05 * T], [0, o[1] - 0.05 * T, o[2] + 0.08 * T]] : f.tail === 'long' ? [o, [0, o[1] + 0.03 * T, o[2] + 0.16 * T], [0, o[1] + 0.16 * T, o[2] + 0.32 * T], [0, o[1] + 0.32 * T, o[2] + 0.36 * T]] : f.tail === 'hair' ? [o, [0, o[1] - 0.02 * T, o[2] + 0.07 * T], [0, o[1] - 0.24 * T, o[2] + 0.1 * T], [0, o[1] - 0.5 * T, o[2] + 0.07 * T]] : f.kind === 'fox' ? [o, [0, o[1] - 0.06 * T, o[2] + 0.3 * T], [0, o[1] - 0.12 * T, o[2] + 0.62 * T], [0, o[1] - 0.02 * T, o[2] + 0.92 * T]] : [o, [0, o[1] - 0.05 * T, o[2] + 0.06 * T], [0, o[1] - 0.26 * T, o[2] + 0.07 * T], [0, o[1] - 0.44 * T, o[2] + 0.06 * T]];
    const thick = f.kind === 'fox' ? 0.085 : f.tail === 'hair' ? 0.03 : f.tail === 'short' ? 0.035 : 0.022;
    strand(b, line, { r: thick * T, tip: (f.tail === 'short' ? 0.02 : f.kind === 'fox' ? 0.05 : 0.012) * T, colour: f.kind === 'fox' ? coat : dark, tipColour: f.kind === 'fox' ? COLOURS['cream']! : dark, n: f.tail === 'short' ? 3 : 8 });
    if (f.tail === 'hair' || (f.tail === 'brush' && f.kind !== 'fox')) for (let i = 0; i < 22 * b.density; i++) { const t = f.tail === 'hair' ? r() : 0.82 + 0.18 * r(), p = along(line, t), a = r() * TAU; dab(b, [p[0] + 0.03 * k * cos(a), p[1] - 0.03 * k, p[2] + 0.03 * k * sin(a)], [cos(a), 0, sin(a)], [0.1 * cos(a), -1, 0.1 * sin(a)], 0.09 * k, 0.02 * k, shade(dark, 0.7 + 0.6 * r()), { sway: 20 * t }); }
  }
};

/** Span, wing depth and body length of a bird, metres. */
const birdOf = (seed: number, p: Params): { readonly span: number; readonly wing: number; readonly long: number } => { const r = dice(seed * 37 + 1), big = lengthIn(said(p, 'span', 'wingspan')) ?? (lengthIn(p['height']) ?? 0.42) * (2.5 + 0.7 * r()), span = clamp(big, 0.3, 14); return { span, wing: span * 0.2, long: span * 0.4 }; };
const bird: Painter = (b) => {
  const f = birdOf(b.seed, b.params), r = dice(b.seed * 97 + 3), own = colourIn(b, said(b.params, 'colour', 'color', 'plumage')) ?? mix3(b.stuff(), [COLOURS['white']!, COLOURS['ash']!, COLOURS['ink']!, COLOURS['umber']!][(typeof b.params['herd'] === 'number' ? b.params['herd'] : b.seed) & 3]!, 0.6), dark = mix3(own, [0.1, 0.1, 0.13], 0.7), pale = mix3(own, [0.95, 0.93, 0.88], 0.55), L = f.long, S = f.span / 2, W = f.wing, beak: Vec3 = [0.8, 0.55, 0.2];
  // The bird is drawn in flight about its own middle; standing is a matter for whoever moves it.
  mass(b, [0, 0, 0], [L * 0.15, L * 0.145, L * 0.36], own, { dark: 0.3 });
  patch(b, (u, v) => { const a = u * TAU, q = sin(PI * (0.08 + 0.84 * v)) ** 0.7; return [L * 0.16 * q * sin(a), L * 0.155 * q * cos(a) + L * 0.02, mix(-L * 0.36, L * 0.36, v)]; }, { nu: 9, nv: 6, away: (p) => [0, 0, p[2]], colour: (u) => (cos(u * TAU) < -0.1 ? pale : own), over: 0.25 });
  mass(b, [0, L * 0.09, -L * 0.42], [L * 0.105, L * 0.1, L * 0.125], own, { dark: 0.12 }); strand(b, [[0, L * 0.09, -L * 0.52], [0, L * 0.06, -L * 0.68]], { r: L * 0.032, tip: L * 0.008, colour: beak, n: 3 });
  for (const s of [-1, 1]) mark(b, [s * L * 0.095, L * 0.115, -L * 0.45], [s, 0.2, -0.3], [0, 0, 1], L * 0.022, L * 0.02, [0.05, 0.04, 0.05], 13);
  for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 0.7; for (const n of [1, -1]) dab(b, [sin(a) * L * 0.28, L * 0.02 + n * 0.004, L * (0.36 + 0.2 * cos(a))], [0, n, 0], [sin(a), 0, cos(a)], L * 0.2, L * 0.05, i & 1 ? dark : own, { hard: 9 }); }
  /** A wing as rows of feathers from t0 to t1 of the span. */
  const wing = (s: number, t0: number, t1: number, n: number): void => {
    strand(b, [[s * S * t0, 0.006, -W * 0.3], [s * S * mix(t0, t1, 0.5), 0.012, -W * 0.36 + W * 0.25 * t0], [s * S * t1, 0, -W * (0.4 - 0.75 * t1 * t1)]], { r: W * 0.085, tip: W * 0.05, colour: own, n: 5 });
    for (let i = 0; i < n; i++) { const t = mix(t0, t1, (i + 0.5) / n), out = clamp((t - 0.45) * 1.6), lead = -W * 0.3 + W * 0.62 * t * t, long = W * (0.95 - 0.2 * t) * (t > 0.93 ? 0.7 : 1), d = unit([s * (0.1 + 1.35 * out * out), 0, 1]); for (const up of [1, -1]) dab(b, [s * S * t + (d[0] * long) / 2, up * 0.004, lead + (d[2] * long) / 2], [0, up, 0], d, long * 0.56, (S * (t1 - t0) * 0.72) / n, up < 0 ? mix3(pale, dark, 0.7 * out) : mix3(shade(own, 0.95 + 0.15 * r()), dark, out * 0.85), { hard: 9 }); if (i % 2 === 0) dab(b, [s * S * t, 0.012, lead + W * 0.14], [0, 1, 0], [s * 0.3, 0, 1], W * 0.26, (S * (t1 - t0) * 1.0) / n, mix3(own, pale, 0.35), { hard: 8 }); }
  };
  for (const s of [-1, 1] as const) { const n = s < 0 ? 'L' : 'R'; b.part('wing' + n, [s * L * 0.08, L * 0.07, 0]); wing(s, 0.06, 0.5, 9); b.part('tip' + n, [s * S * 0.5, 0, 0]); wing(s, 0.48, 1, 11); }
  b.part('perch', [0, 0, 0]);
  for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) { const t = i / 8; dab(b, [s * L * (0.155 - 0.05 * t), L * (0.1 - 0.13 * t + 0.03 * (i & 1)), L * (-0.12 + 0.62 * t)], [s, 0.35, 0], [-0.1 * s, -0.28, 1], L * 0.2, L * 0.045, t > 0.6 ? dark : shade(own, 0.9 + 0.25 * r()), { hard: 9 }); } strand(b, [[s * L * 0.06, -L * 0.1, 0], [s * L * 0.065, -L * 0.36, L * 0.01]], { r: L * 0.018, colour: shade(beak, 0.8), n: 2 }); strand(b, [[s * L * 0.065, -L * 0.36, L * 0.05], [s * L * 0.07, -L * 0.37, -L * 0.1]], { r: L * 0.014, colour: shade(beak, 0.7), n: 2 }); }
};
const motes: Painter = (b) => {
  const r = dice(b.seed + 5), c = colourIn(b, said(b.params, 'colour', 'color')) ?? b.stuff(), [w, h, d] = b.size, n = round(clamp(w * d * 1.7, 16, 160) * sqrt(b.density));
  for (let i = 0; i < n; i++) { const x = (r() - 0.5) * w, z = (r() - 0.5) * d, y = 0.25 + r() ** 1.3 * h, s = 0.012 + 0.02 * r() * r(), k = mix3(c, [1, 0.97, 0.88], r() * 0.5); b.cloud.push([x, y, z], [0, 0, 0, 1], [s, s, s], k, 0.95, { kind: KIND.GLOW, glow: 255, sway: 190 + 60 * r() }); if (i % 3 === 0) b.cloud.push([x, y, z], [0, 0, 0, 1], [s * 5, s * 5, s * 5], c, 0.13, { kind: KIND.GLOW, glow: 255, sway: 200 }); }
};

// ── signs ───────────────────────────────────────────────────────────────────────────────

const small = (paint: (b: Brush, k: Vec3) => void, d: Vec3): Painter => (b) => paint(b, [b.size[0] / d[0], b.size[1] / d[1], b.size[2] / d[2]]);
const HELD = /^(held|lit|full|kept)$/, SLATE = /^(slate|unmet|unknown|shut)$/;
/** The opening in a waystone or a rift, in its own frame, through which another place can be shown: an upright lens or an arch, middle and half sizes in metres. */
export function mouthOf(form: string, size: Vec3): { readonly at: Vec3; readonly half: readonly [number, number]; readonly shape: 'lens' | 'arch' } | null {
  if (form === 'waystone') return { at: [0, size[1] * 0.635, 0], half: [size[0] * 0.19, size[1] * 0.195], shape: 'lens' };
  return form === 'rift' ? { at: [0, size[1] * 0.45, 0], half: [size[0] * 0.33, size[1] * 0.43], shape: 'arch' } : null;
}
/** Distance to the outline of an opening, less than 0 inside it. */
const inMouth = (m: NonNullable<ReturnType<typeof mouthOf>>, x: number, y: number): number => {
  const a = m.half[0], c = m.half[1], v = y - m.at[1];
  if (m.shape === 'lens') { const R = (a * a + c * c) / (2 * a); return Math.hypot(abs(x) + R - a, v) - R; }
  const spring = c - a * 1.15; return v < spring ? abs(x) - a : (Math.hypot(x / a, (v - spring) / (c - spring)) - 1) * a;
};
/** A stone with an eye through it. When a moment is held there, a drop of slow light hangs in the eye. */
const waystone: Painter = (b) => {
  const [w, h, d] = b.size, m = mouthOf('waystone', b.size)!, held = HELD.test(b.state) || b.params['held'] === true, c = mix3(b.stuff(), [0.56, 0.6, 0.68], 0.4), pale = mix3(c, [0.9, 0.91, 0.93], 0.6), dark = mix3(c, [0.22, 0.24, 0.34], 0.5), warm: Vec3 = [1, 0.8, 0.5], cold: Vec3 = [0.55, 0.72, 0.95];
  const slab: Sdf = (x, y, z) => { const t = y / h, half = (w / 2) * (0.8 + 0.42 * t - 0.62 * t * t * t), thick = (d / 2) * (0.92 - 0.42 * t * t); const q = Math.hypot(x / half, z / thick); return max((q ** 0.8 - 1) * min(half, thick) * 0.8, t > 0.86 ? (Math.hypot(x / half * 0.9, (y - h * 0.8) / (h * 0.2)) - 1) * h * 0.17 : -1); };
  const eye: Sdf = (x, y) => inMouth(m, x, y), stone = rough(cut(slab, eye), 0.02 * h / 2.6, 0.3, b.seed % 13), lo: Vec3 = [-w * 0.6, -0.05, -d * 0.6], hi: Vec3 = [w * 0.6, h * 1.04, d * 0.6];
  // The slab's measure runs short of the true distance, which would leave its broad faces in the dark.
  paintSurface(b, stone, lo, hi, { spacing: 0.062 * (h / 2.6), shade: (x, y, z) => min(1.9 * stone(x, y, z), y + 0.02), flow: (p) => { const near = clamp(1 - eye(p[0], p[1], 0) * 4); return [mix(0.12, -(p[1] - m.at[1]), near), mix(-1, p[0] * 2.4, near), 0.05]; },
    colour: (p, n) => { const e = eye(p[0], p[1], 0), ring = e < 0.3 && abs(n[2]) > 0.5 ? clamp(sin(e * 62) * 1.6 - 0.55) * clamp(1 - e * 2.6) : 0; let k = mix3(dark, pale, clamp(0.5 + 0.7 * fbm3(p[0] * 3, p[1] * 1.6, p[2] * 3 + b.seed % 7, 3) + 0.12 * (p[1] / h))); if (e < 0.035) k = held ? mix3(k, warm, 0.62) : mix3(k, cold, 0.35); return p[1] < 0.35 ? mix3(k, b.stuff('peat'), 0.45 * (1 - p[1] / 0.35)) : mix3(k, held ? mix3(pale, warm, 0.45) : [0.86, 0.9, 0.95], ring * 0.7); } });
  // the lip of the eye keeps a little light even when nothing is held there
  const n = round(26 * b.density); for (let i = 0; i < n; i++) { const t = (i / n) * 2 - 1, y = m.at[1] + m.half[1] * 0.96 * abs(t) * sign(t), side = i & 1 ? 1 : -1; let x = 0; while (eye(x, y, 0) < -0.004 && x < 1) x += 0.004; const z = d * 0.36 * (i % 3 - 1); dab(b, [side * x, y, z], [-side, 0, 0], [0, 1, 0], 0.07, 0.035, held ? warm : cold, { glow: held ? 230 : 120, hard: 5, alpha: held ? 0.9 : 0.55 }); }
  rubble(b, [0, 0, 0], w * 0.75, round(18 * b.density), 0.1, mix3(c, b.stuff('rock'), 0.5));
  b.part('held', [m.at[0], m.at[1], m.at[2]]);
  if (held) {
    glow(b, m.at, m.half[1] * 2.5, warm, 0, 0.42); glow(b, m.at, m.half[1] * 0.95, [1, 0.86, 0.6], 0, 0.6);
    const r = dice(b.seed + 91); for (let i = 0; i < 70 * b.density; i++) { const a = r() * TAU, q = sqrt(r()) * 0.94, x = m.half[0] * q * cos(a) * (1 - 0.5 * abs(sin(a)) * q), y = m.half[1] * q * sin(a); b.cloud.push([m.at[0] + x, m.at[1] + y, (r() - 0.5) * d * 0.3], facing([0, 0, 1], [-sin(a) * m.half[0], cos(a) * m.half[1], 0]), [0.04 + 0.03 * r(), 0.007, 0.007], mix3(warm, [1, 0.97, 0.9], r()), 0.32, { kind: KIND.GLOW, glow: 255 }); }
  } else for (let i = 0; i < 5; i++) b.cloud.push([m.at[0], m.at[1] + (i - 2) * m.half[1] * 0.3, 0], [0, 0, 0, 1], [0.03, m.half[1] * 0.2, 0.03], cold, 0.05, { kind: KIND.GLOW, glow: 255 });
};
/** A way through: two leaning stones and what is left of the third, hanging where it broke, and the light of the other side on all of it. */
const rift: Painter = (b) => {
  const [w, h, d] = b.size, m = mouthOf('rift', b.size)!, met = !SLATE.test(b.state), light = met ? colourIn(b, b.params['glow']) ?? b.stuff('rift') : mix3(b.stuff('slate'), [0.62, 0.66, 0.72], 0.4), rock = met ? mix3(b.stuff('rock'), [0.3, 0.31, 0.44], 0.45) : b.stuff('slate'), pale = mix3(rock, [0.78, 0.76, 0.8], 0.5), r = dice(b.seed * 11 + 7), a = m.half[0], spring = m.at[1] + m.half[1] - a * 1.15;
  const mouth: Sdf = (x, y) => inMouth(m, x, y), legs: Sdf = union(rotate(box(w * 0.2, spring + 0.75, d * 0.95, [-a - w * 0.1, 0, 0], 0.09), 'z', -0.035, [-a, 0, 0]), rotate(box(w * 0.17, spring + 0.25, d * 0.82, [a + w * 0.09, 0, 0], 0.09), 'z', 0.05, [a, 0, 0])), broken = rough(cut(legs, mouth, rotate(box(3, 2, 3, [-a - 0.3, spring + 0.52, 0]), 'z', 0.5, [-a - 0.3, spring + 0.5, 0]), rotate(box(3, 2, 3, [a + 0.3, spring + 0.0, 0]), 'z', -0.42, [a + 0.3, spring, 0])), 0.045, 0.42, b.seed % 11);
  const lit = (p: Vec3, n: Vec3): number => clamp(1.15 - mouth(p[0], p[1], 0) * 3.2) * clamp(0.35 - n[0] * sign(p[0]) * 0.75 + (p[1] > spring ? -n[1] * 0.6 : 0));
  const paint = (f: Sdf, lo: Vec3, hi: Vec3, seed: number): void => paintSurface(b, f, lo, hi, { spacing: 0.115 * (h / 4.6), seed, flow: [0.2, -1, 0.1], colour: (p, n) => mix3(mix3(shade(rock, 0.75), pale, clamp(fbm3(p[0] * 1.7, p[1] * 1.1, p[2] * 1.9 + seed, 3) * 1.7 - 0.4)), mix3(light, [1, 1, 1], 0.2), met ? 0.85 * lit(p, n) : 0.2 * lit(p, n)) });
  paint(broken, [-w * 0.62, -0.1, -d * 0.7], [w * 0.62, h, d * 0.7], 0);
  // the light along the edge of the opening: it is brightest where the two places touch
  const edge = (t: number): Vec3 => { const q = t * 2 - 1, up = spring / (spring + a * 1.6); if (abs(q) > 1 - up) { const y = (spring * (1 - abs(q))) / up; return [sign(q) * a, y, 0]; } const e = (q / (1 - up)) * (PI / 2); return [a * sin(e), spring + (m.at[1] + m.half[1] - spring) * cos(e), 0]; };
  const n = round(150 * b.density); for (let i = 0; i < n; i++) { const t = (i + r()) / n, p = edge(t), q = edge(min(1, t + 0.01)), run = unit([q[0] - p[0] + 1e-6, q[1] - p[1], 0]), in1: Vec3 = [-(p[0]) * 0.05 * r(), p[1] > spring ? -0.07 * r() : 0, (r() - 0.5) * d * 0.5]; b.cloud.push([p[0] + in1[0], p[1] + in1[1], in1[2]], facing([0, 0, 1], run), [0.1 + 0.09 * r(), 0.014 + 0.02 * r(), 0.014], mix3(light, [1, 1, 1], 0.3 * r()), met ? 0.36 : 0.12, { kind: KIND.GLOW, glow: 255 }); if (i % 3 === 0) b.cloud.push([p[0], p[1], 0], facing([0, 0, 1], run), [0.4, 0.17, 0.14], light, met ? 0.055 : 0.02, { kind: KIND.GLOW, glow: 255 }); }
  // its light on the ground before it and behind
  if (met) for (let i = 0; i < 44 * b.density; i++) { const z = (i & 1 ? 1 : -1) * (0.15 + 1.9 * r() ** 1.5), x = (r() * 2 - 1) * a * (1 + abs(z) * 0.3); b.cloud.push([x, 0.05, z], facing([0, 1, 0], [x * 0.3, 0, z]), [0.3, 0.09, 0.012], light, 0.1 * (1 - abs(z) / 2.3), { kind: KIND.GLOW, glow: 255 }); }
  rubble(b, [-a - w * 0.1, 0, 0], w * 0.24, round(20 * b.density), 0.13, rock, 1); rubble(b, [a + w * 0.1, 0, 0.1], w * 0.24, round(20 * b.density), 0.12, rock, 2);
  // what is left of the lintel
  const bits: readonly (readonly [number, number, number, number])[] = [[-0.86, 0.2, 0.36, 0.5], [-0.36, 0.56, 0.42, 0.1], [0.24, 0.62, 0.34, -0.2], [0.72, 0.34, 0.27, -0.6], [1.02, 0.02, 0.17, 0.4], [-0.02, 0.9, 0.15, 0.8]];
  bits.forEach(([x, y, s, turn], i) => { const at: Vec3 = [x * a, spring + 0.28 + y * (h - spring - 0.1), 0]; b.part('bit' + i, at); paint(rough(rotate(box(s * 2.1, s * 0.95, d * (0.5 + s), [at[0], at[1] - s * 0.48, 0], 0.06), 'z', turn, at), 0.03, 0.3, i * 3), [at[0] - s * 1.6, at[1] - s * 1.4, -d], [at[0] + s * 1.6, at[1] + s * 1.4, d], i + 1); });
  b.part('sparks', m.at);
  if (met) for (let i = 0; i < 40 * sqrt(b.density); i++) { const p = edge(r()), s = 0.012 + 0.016 * r(); b.cloud.push([p[0] * (0.9 + 0.4 * r()), p[1] + 0.3 * r(), (r() - 0.5) * 1.5], [0, 0, 0, 1], [s, s, s], mix3(light, [1, 1, 1], 0.5), 0.9, { kind: KIND.GLOW, glow: 255, sway: 150 }); }
};
const seedling: Painter = (b) => {
  const k = b.size[1] / 0.3, c = b.stuff(), husk = b.stuff('bark'), y = 0.15 * k; glow(b, [0, y, 0], 0.62 * k, c, 30, 0.85);
  mass(b, [0, y, 0], [0.05 * k, 0.065 * k, 0.05 * k], mix3(c, [1, 1, 1], 0.4), { dark: 0 }); b.cloud.glow[b.cloud.n - 1] = 255;
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, x = cos(a), z = sin(a); strand(b, [[x * 0.02 * k, 0.03 * k, z * 0.02 * k], [x * 0.085 * k, 0.1 * k, z * 0.085 * k], [x * 0.075 * k, 0.2 * k, z * 0.075 * k], [x * 0.025 * k, 0.28 * k, z * 0.025 * k]], { r: 0.017 * k, tip: 0.006 * k, colour: husk, tipColour: mix3(husk, c, 0.5), n: 6 }); }
};
const key: Painter = (b) => {
  const k = b.size[2] / 0.5, c = b.stuff(), lift = 0.05 * k, tilt = (p: Vec3): Vec3 => [p[0], p[1] + lift + (p[2] + 0.25 * k) * 0.12, p[2]], bow: Vec3[] = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * TAU; bow.push(tilt([0.07 * k * sin(a), 0, 0.15 * k + 0.065 * k * cos(a)])); }
  strand(b, bow, { r: 0.014 * k, colour: c, n: 14 }); strand(b, [tilt([0, 0, 0.08 * k]), tilt([0, 0, -0.23 * k])], { r: 0.014 * k, tip: 0.012 * k, colour: shade(c, 0.9), n: 7 });
  for (const [z, l] of [[-0.21, 0.075], [-0.165, 0.055], [-0.12, 0.07]] as const) strand(b, [tilt([0, 0, z * k]), tilt([l * k, 0, z * k])], { r: 0.0125 * k, colour: c, n: 2 }); mass(b, tilt([0, 0, 0.07 * k]), [0.022 * k, 0.022 * k, 0.018 * k], c, { dark: 0.05 });
  for (let i = 0; i < 9; i++) dab(b, tilt([0.002, 0.014 * k, (0.08 - 0.036 * i) * k]), [0, 1, 0], [0, 0.1, 1], 0.03 * k, 0.005 * k, mix3(c, [1, 0.95, 0.78], 0.6), {});
};
/** Named, not yet described: the lines a hand puts down first, in slate and chalk. */
export const unformed: Painter = (b) => {
  const [w, h, d] = b.size, slate = b.stuff('slate'), chalk = mix3(slate, [0.88, 0.9, 0.92], 0.62), r = dice(b.seed * 19 + 1), at = (x: number, y: number, z: number): Vec3 => [(x * w) / 2, y * h, (z * d) / 2], j = (): number => 0.05 * (r() - 0.5), big = max(w, h, d), thick = clamp(big * 0.0075, 0.009, 0.05);
  for (const z of [-1, 1]) for (const x of [-1, 1]) for (let i = 0; i < 2; i++) strand(b, [at(x + j(), -0.02, z + j()), at(x * (0.99 + j()), 0.55, z * (0.99 + j())), at(x + j(), 1.05 + j(), z + j())], { r: thick, tip: thick * 0.5, colour: chalk, n: max(4, round(h * 3)), hard: 6 });
  for (const y of [0.01, 1]) for (const [a, c] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) for (let i = 0; i < 2; i++) strand(b, [at(a[0] * 1.08 + j(), y + j(), a[1] * 1.08 + j()), at((a[0] + c[0]) / 2 + j(), y + j(), (a[1] + c[1]) / 2 + j()), at(c[0] * 1.08 + j(), y + j(), c[1] * 1.08 + j())], { r: thick, tip: thick * 0.45, colour: chalk, n: max(4, round(max(w, d) * 3)), hard: 6 });
  // hatching, looser toward the top, where nobody has said anything yet
  const n = round(clamp(26 * (w + d) * h * 0.4, 60, 320) * b.density); for (let i = 0; i < n; i++) { const f = i & 3, t = r() * 2 - 1, y = r() ** 1.5 * 0.92, n2: Vec3 = f === 0 ? [0, 0, -1] : f === 1 ? [0, 0, 1] : f === 2 ? [1, 0, 0] : [-1, 0, 0], p = f < 2 ? at(t * 0.95, y, n2[2] * 0.97) : at(n2[0] * 0.97, y, t * 0.95); dab(b, p, n2, [n2[2] + 0.2 * j(), 1.1, n2[0]], big * 0.075 * (0.6 + 0.8 * r()), thick * (0.9 + 2.2 * r()), mix3(slate, chalk, 0.4 * r()), { hard: 3, alpha: 0.5 + 0.35 * r(), ao: 225 }); dab(b, p, [-n2[0], 0, -n2[2]], [n2[2], 1.1, n2[0]], big * 0.07, thick * 1.6, shade(slate, 0.72), { hard: 3, alpha: 0.45, ao: 150 }); }
};

const pot = small((b, [x, y]) => jarAt(b, [0, 0, 0], 0.19 * x, 0.56 * y, b.stuff()), [0.4, 0.6, 0.4]);
export const BODIES: Painters = {
  person, beast, bird, motes, waystone, rift, key, seed: seedling, unformed,
  bundle: small((b, [x, y, z]) => bundleAt(b, [0, 0.15 * y, 0], [0.22 * x, 0.15 * y, 0.21 * z], b.stuff()), [0.5, 0.4, 0.5]),
  book: small((b, [x, y, z]) => bookAt(b, [0, 0.03, 0], [0.42 * x, 0.12 * y, 0.32 * z], b.stuff(), false), [0.5, 0.2, 0.4]),
  lantern: small((b, [, y]) => lanternAt(b, [0, 0, 0], y, b.state !== 'out', b.stuff()), [0.4, 0.5, 0.4]),
  jar: (b) => (/sand|hour/.test(String(said(b.params, 'kind', 'like'))) ? sandglass(b, b.size[0], b.size[1]) : pot(b)),
  tool: small((b, [, y]) => toolAt(b, [0, -0.06, 0], 1.0 * y, b.stuff(), false), [0.3, 1.2, 0.3]),
};

// ── how they move ───────────────────────────────────────────────────────────────────────
// Matrices are row-major 3x4, as the renderer takes them. A mover works in the body's own frame and never touches the renderer.

export type Affine = readonly [number, number, number, number, number, number, number, number, number, number, number, number];
export const times = (a: Affine, b: Affine): Affine => {
  const r = (i: 0 | 4 | 8, j: 0 | 1 | 2 | 3): number => a[i] * b[j]! + a[(i + 1) as 1] * b[(j + 4) as 4]! + a[(i + 2) as 2] * b[(j + 8) as 8]! + (j === 3 ? a[(i + 3) as 3] : 0);
  return [r(0, 0), r(0, 1), r(0, 2), r(0, 3), r(4, 0), r(4, 1), r(4, 2), r(4, 3), r(8, 0), r(8, 1), r(8, 2), r(8, 3)];
};
export const apply = (m: Affine, p: Vec3): Vec3 => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
const NOWHERE: Affine = [0, 0, 0, 0, 0, 0, 0, -1e3, 0, 0, 0, 0], STILL: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const tilt = (a: number): Mat3 => [1, 0, 0, 0, cos(a), -sin(a), 0, sin(a), cos(a)], swing = (a: number): Mat3 => [cos(a), 0, sin(a), 0, 1, 0, -sin(a), 0, cos(a)], roll = (a: number): Mat3 => [cos(a), -sin(a), 0, sin(a), cos(a), 0, 0, 0, 1];
const turns = (...m: readonly Mat3[]): Mat3 => m.reduce((a, b) => { const r = (i: number, j: number): number => a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!; return [r(0, 0), r(0, 1), r(0, 2), r(1, 0), r(1, 1), r(1, 2), r(2, 0), r(2, 1), r(2, 2)]; });
/** Turned by R about the point `from`, which ends up at `to`. */
export const about = (from: Vec3, R: Mat3, to: Vec3 = from): Affine => [R[0], R[1], R[2], to[0] - R[0] * from[0] - R[1] * from[1] - R[2] * from[2], R[3], R[4], R[5], to[1] - R[3] * from[0] - R[4] * from[1] - R[5] * from[2], R[6], R[7], R[8], to[2] - R[6] * from[0] - R[7] * from[1] - R[8] * from[2]];
/** Where a body stands and faces: `turn` in radians, 0 north, a quarter turn east. */
export const standing = (x: number, y: number, z: number, turn: number): Affine => about([0, 0, 0], swing(-turn), [x, y, z]);
/** The turn that makes what hung straight down run along d instead, keeping its left and right. */
const hang = (d: Vec3): Mat3 => { const y = unit([-d[0], -d[1], -d[2]]), x = unit([1 - y[0] * y[0], -y[0] * y[1], -y[0] * y[2]]), z = cross(x, y); return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]; };
/** Bends a limb of two lengths to put its end at T. The joint goes toward `way`. */
function bend(S: Vec3, T: Vec3, a: number, c: number, way: Vec3): { readonly joint: Vec3; readonly upper: Mat3; readonly lower: Mat3; readonly end: Vec3 } {
  const v: Vec3 = [T[0] - S[0], T[1] - S[1], T[2] - S[2]], far = Math.hypot(...v), d = clamp(far, abs(a - c) + 0.01, (a + c) * 0.998), u = unit(v), k = dot(way, u), p = unit([way[0] - k * u[0], way[1] - k * u[1], way[2] - k * u[2]]), x = (d * d + a * a - c * c) / (2 * d), y = sqrt(max(0, a * a - x * x));
  const joint: Vec3 = [S[0] + u[0] * x + p[0] * y, S[1] + u[1] * x + p[1] * y, S[2] + u[2] * x + p[2] * y], end: Vec3 = [S[0] + u[0] * d, S[1] + u[1] * d, S[2] + u[2] * d];
  return { joint, end, upper: hang([joint[0] - S[0], joint[1] - S[1], joint[2] - S[2]]), lower: hang([end[0] - joint[0], end[1] - joint[1], end[2] - joint[2]]) };
}

/** Tells each part where it is, in the world. */
export type Put = (part: string, m: Affine) => void;
export interface Mover {
  move(p: Pose, put: Put): void;
  /** Where its hands are, and the point just over its head, in the world, as it was last moved. */
  readonly right: Vec3; readonly left: Vec3; readonly over: Vec3;
}
/** One foot through a stride. `at` 1 is as far forward as it goes, -1 as far back; `up` 0..1 off the ground. While it is down it goes back exactly as fast as the body goes forward. */
function step(phase: number, duty: number): { readonly at: number; readonly up: number; readonly down: boolean } {
  const f = phase - Math.floor(phase); if (f < duty) return { at: 1 - (2 * f) / duty, up: 0, down: true };
  const s = (f - duty) / (1 - duty), k = s * s * (3 - 2 * s); return { at: -1 + 2 * k + 0.12 * sin(PI * s) * s, up: sin(PI * s ** 0.8), down: false };
}
/** What every walker remembers between one frame and the next: how far through its stride it is, and how much of each thing it is doing. */
class Stride {
  phase = 0; speed = 0; walk = 0; deed = 0; fall = 0; hold = 0; since = 0; dt = 0;
  private last: Pose | null = null;
  constructor(private readonly first: number) {}
  /** `length(v)` is how far one whole stride goes at a speed. The stride turns with the ground actually covered, so feet stay where they are put. */
  take(p: Pose, length: (v: number) => number): void {
    const { last } = this, going = p.act === 'walk' ? max(p.speed, 0) : 0, dt = last ? clamp(p.t - last.t, 0, 0.25) : 0, moved = last ? Math.hypot(p.x - last.x, p.z - last.z) : 0, soon = (k: number): number => 1 - Math.exp(-dt * k), aim = (is: boolean): number => (is ? 1 : 0);
    this.dt = dt;
    if (!last) { this.speed = going; this.walk = aim(going > 0.05); this.deed = aim(p.act === 'deed'); this.fall = aim(p.act === 'fallen'); this.hold = aim(p.holds === true); this.phase = this.first + (p.t * going) / length(going); this.since = p.t; }
    else {
      this.speed += (going - this.speed) * soon(10); this.walk += (aim(going > 0.05) - this.walk) * soon(9); this.deed += (aim(p.act === 'deed') - this.deed) * soon(7); this.fall += (aim(p.act === 'fallen') - this.fall) * soon(p.act === 'fallen' ? 9 : 4); this.hold += (aim(p.holds === true) - this.hold) * soon(8);
      if (p.act !== last.act) this.since = p.t;
      this.phase += (moved > 1e-5 && moved < 1.5 ? moved : p.act === 'walk' ? going * dt : 0) / length(this.speed);
    }
    this.last = p;
  }
}

/** How far whoever is at something bends over it, radians. Any further and somebody seen from the side looks to be falling. */
const BOW = 0.55;
function personMover(seed: number, params: Params): Mover {
  const f = figure(seed, params), k = f.h / 1.75, r = dice(seed + 401), mood = Array.from({ length: 6 }, () => r()), is = new Stride(mood[0]!), l = f.leg * 2, robed = f.cut === 'robe', grip = GRIP[f.held], hip0: Vec3 = [0, f.hip, 0], arms = f.fore + 0.05 * k;
  const run = (v: number): number => ease((v - 1.9) / 1.4), length = (v: number): number => l * (0.95 + 0.56 * v) * (f.old ? 0.82 : 1) * (robed ? 0.9 : 1), duty = (v: number): number => mix(0.62, 0.37, run(v));
  const out: { right: Vec3; left: Vec3; over: Vec3 } = { right: [0, 0, 0], left: [0, 0, 0], over: [0, 0, 0] };
  return Object.assign(out, { move(p: Pose, put: Put): void {
    is.take(p, length);
    const { speed: v, phase, deed, fall } = is, t = p.t + mood[1]! * 60, fast = run(v), on = is.walk * (1 - fall), d = duty(v), reach = Math.min(l * 0.62, (d * length(v)) / 2), up = ease(deed) * (1 - fall), breath = sin(t * 1.55 + mood[2]! * 6);
    let W = standing(p.x, p.y, p.z, p.turn);
    // Down on the back, then up again: the whole body turns about where the feet were.
    if (fall > 0.002) W = times(W, about([0, 0, 0], turns(swing(0.35 * fall * (mood[3]! - 0.5)), tilt(PI * 0.485 * ease(fall))), [0, 0.13 * k * ease(fall) + 0.25 * sin(PI * fall) * k, -f.h * 0.42 * ease(fall)]));

    const feet = [0, 1].map((i) => { const s = i ? 1 : -1, g = step(phase + i / 2, d), rest: Vec3 = [s * (f.hipX + 0.02 * k), f.ankle, s * (0.03 + 0.03 * mood[4]!) * k]; return { s, g, at: [mix(rest[0], s * f.hipX * mix(0.62, 0.4, fast), on), f.ankle + on * g.up * mix(0.085, 0.24, fast) * k, mix(rest[2], -g.at * reach, on)] as [number, number, number] }; });
    if (up > 0) { feet[1]!.at[2] -= 0.17 * k * up; feet[0]!.at[2] += 0.12 * k * up; }
    // The hips ride as high as the leg on the ground lets them, dip as each foot lands when walking, and spring when running.
    let height = f.hip - 0.004; const cap = l * 0.992;
    for (const q of feet) if (q.g.down || on < 0.5) height = min(height, f.ankle + sqrt(max(0.01, cap * cap - q.at[2] ** 2)));
    height = mix(f.hip - 0.006 - 0.004 * breath, height - 0.012 * k, on) + on * fast * k * (-0.05 + 0.05 * cos((phase * 2 - d) * TAU)) - 0.19 * f.h * up;
    const yaw = 0.13 * cos(phase * TAU) * on * mix(1, 1.5, fast), sway = on * 0.022 * k * -sin(phase * TAU) * (1 - fast * 0.6) + (1 - on) * 0.014 * k * sin(t * 0.23), hips: Vec3 = [sway, height, 0.08 * f.h * up + 0.02 * k * (f.old ? 1 : 0)];
    const lean = (f.old ? 0.17 : 0.02) + on * (0.035 * v + 0.12 * fast) + BOW * up * (f.old ? 0.8 : 1) + (1 - on) * 0.008 * breath, chest = about(hip0, turns(swing(-yaw * 0.8), roll(sway * 1.1), tilt(-lean)), hips), whole = times(W, chest);
    put('body', times(whole, about([0, f.shoulder, 0], [1, 0, 0, 0, 1 + 0.004 * breath, 0, 0, 0, 1 + 0.02 * breath])));

    const legs = feet.map(({ s, g, at }) => {
      const n = s < 0 ? 'L' : 'R', S: Vec3 = apply(about(hip0, swing(yaw), hips), [s * f.hipX, f.hip, 0]);
      if (fall > 0.01) { at[2] = mix(at[2], 0.02, fall); at[1] = mix(at[1], f.ankle + (s > 0 ? 0.34 : 0.02) * l, fall); at[2] -= s > 0 ? 0.12 * fall : 0; }
      let q = bend(S, at, f.leg, f.leg, [s * (0.06 + 0.12 * (1 - on)), 0.1, -1]);
      // The foot goes with the shin, so it rolls: up on the toe as it is left behind, on the heel as it lands.
      const pitch = Math.atan2(q.joint[2] - q.end[2], q.joint[1] - q.end[1]), lift = pitch < 0 ? -sin(pitch) * 0.13 * k : sin(pitch) * 0.05 * k; if (g.down || on < 0.5) q = bend(S, [at[0], at[1] + lift * 0.8 * (1 - fall), at[2]], f.leg, f.leg, [s * 0.06, 0.1, -1]);
      put('thigh' + n, times(W, about([s * f.hipX, f.hip, 0], q.upper, S))); const low = times(W, about([s * f.hipX, f.ankle + f.leg, 0], q.lower, q.joint)); put('shin' + n, low); put('foot' + n, low);
      return { n, s, S, q };
    });
    const wide = max(...feet.map((q) => abs(q.at[2]))), lead = feet[0]!.at[2] + feet[1]!.at[2];
    // The lower the hips and the wider the hem swings, the shorter the skirt: what is too long for that lies in folds and not in the ground.
    const back = -lean * 0.35 + 0.05 * v * on + lead * 0.18, deep = 1 + (robed || f.cut === 'coat' ? 0.95 : f.cut === 'cloak' ? 0.45 : 0.8) * max(0, wide / l - 0.06) * on + 0.45 * up, short = clamp((height - 0.02 * k - abs(sin(back)) * 0.24 * f.wide * deep) / (cos(back) * (f.hip - (f.cut === 'coat' ? 0.44 * f.hip : 0.13 * k))), 0.5);
    const hung = turns(swing(yaw), tilt(back)); put('skirt', times(W, about(hip0, turns(hung, [1 + 0.02 * on, 0, 0, 0, short, 0, 0, 0, deep]), hips)));
    // A knee does not come through a long skirt: it is held behind the front of it, and the foot stays where it steps.
    for (const { n, s, S, q } of legs) {
      const J: Vec3 = [q.joint[0] - hips[0], q.joint[1] - hips[1], q.joint[2] - hips[2]], own = [0, 1, 2].map((i) => hung[i]! * J[0] + hung[i + 3]! * J[1] + hung[i + 6]! * J[2]) as unknown as Vec3, front = -(0.125 * f.wide + 0.1 * (f.cut === 'cloak' ? 0.36 : 0.75) * f.wide * clamp(-own[1] / (f.hip * short))) * deep + 0.075 * f.wide;
      const held: Vec3 = [own[0], own[1], max(own[2], front)], K = [0, 1, 2].map((i) => hips[i]! + hung[i * 3]! * held[0] + hung[i * 3 + 1]! * held[1] + hung[i * 3 + 2]! * held[2]) as unknown as Vec3, along = (a: Vec3, z: Vec3): Mat3 => { const d: Vec3 = [z[0] - a[0], z[1] - a[1], z[2] - a[2]]; return turns(hang(d), [1, 0, 0, 0, clamp(Math.hypot(...d) / f.leg, 0.5), 0, 0, 0, 1]); };
      put('lap' + n, times(W, about([s * f.hipX, f.hip, 0], along(S, K), S))); put('calf' + n, times(W, about([s * f.hipX, f.ankle, 0], along(K, q.end), q.end)));
    }

    // The cloth lies on the back and goes where the back goes. In a run it lifts from it a little; the part below the hips trails, and hangs straight behind whoever bends. A poncho is closed in front, so there it hangs clear of a chest that leans.
    const neck: Vec3 = [0, f.shoulder + 0.03 * k, 0.02], shawl = f.cut === 'poncho' ? min(lean, 0.3) * (1 - up) * (1 - fall) : 0, full = (1 + on * (0.1 + 0.2 * fast)) * (1 - 0.25 * fall) * (1 + 1.5 * shawl), flap = 0.028 * on * sin(phase * 2 * TAU), cape = times(chest, about(neck, turns(swing(yaw * 0.4), roll(0.05 * on * sin(phase * TAU + 0.8)), tilt(flap * 0.5 - 0.035 * on * fast + 0.4 * shawl * (1 - 0.6 * fast)), [1, 0, 0, 0, 1, 0, 0, 0, full])));
    put('cloak', times(W, cape));
    if (f.cut === 'cloak') { const at = apply(cape, f.bend), trail = on * (0.1 + 0.02 * v + 0.1 * fast) + 0.42 * up + (f.old ? 0.1 : 0) - flap; put('train', times(W, about(f.bend, turns(swing(-yaw * 0.4), roll(0.05 * on * sin(phase * TAU + 0.3)), tilt(-trail), [1, 0, 0, 0, clamp((at[1] - 0.08 * k) / (f.bend[1] - 0.1 * k), 0.5), 0, 0, 0, full]), at))); }
    const seek = (1 - on) * (1 - up) * (0.5 * ease(sin(t * 0.21 + mood[3]! * 6) * 2 - 0.6) - 0.5 * ease(-sin(t * 0.17 + mood[5]! * 6) * 2 - 0.6)), nod = lean * mix(0.86, 0.25, up) - 0.02 * on * sin(phase * 2 * TAU) - 0.012 * breath - 0.25 * fall, head = times(whole, about([0, f.chin, 0.004], turns(swing(yaw * 0.7 + seek), tilt(nod))));
    put('head', head); out.over = apply(W, [0, mix(f.h + 0.25, 0.7, fall), 0]);

    let handed: Affine = whole;
    for (const s of [-1, 1] as const) {
      const n = s < 0 ? 'L' : 'R', S0: Vec3 = [s * f.across, f.shoulder - 0.045 * k, 0], S = apply(chest, S0), forward = -feet[s < 0 ? 1 : 0]!.at[2] / max(0.2, l * 0.5), cloaked = f.cut === 'cloak' || f.cut === 'cape' || f.cut === 'poncho' ? mix(0.34, 0.6, fast) : 1;
      const A = on * (forward * mix(0.62, 0.72, fast) * cloaked - 0.22 * fast) + 0.03 + (1 - on) * 0.03 * breath * s, B = 0.16 + 0.22 * on * max(0, forward) + 1.35 * fast, inward = s * (0.05 + 0.03 * on) * k;
      let T: Vec3 = [S[0] + s * 0.03 * k - inward * max(0, sin(A + B)) * 2.2, S[1] - f.upper * cos(A) - arms * cos(A + B), S[2] - f.upper * sin(A) - arms * sin(A + B)], way: Vec3 = [s * 0.35, -0.25, 1];
      const to = (x: number, y: number, z: number, much: number, e: Vec3 = way): void => { T = mix3(T, [x, y, z], much); way = mix3(way, e, much); };
      const swingy = 0.05 * k * forward * on, side = s > 0 ? grip : is.hold > 0.01 ? 'hang' : 'none', much = s > 0 ? 1 : is.hold;
      if (side === 'beside') to(s * (f.across + 0.13 * k) + sway, f.h * 0.6 + height - f.hip, -0.17 * k - swingy * 1.4 - lean * 0.3, much, [s * 0.8, -0.8, 0.5]);
      if (side === 'hang') to(s * (f.across + 0.09 * k) + sway, f.h * (f.held === 'lantern' || s < 0 ? 0.56 : 0.47) + height - f.hip, -0.24 * k - swingy, much, [s * 0.7, -0.6, 0.6]);
      if (side === 'hug') to(s * 0.07 * k, f.shoulder - 0.27 * k + height - f.hip, -(0.2 + 0.035 * f.build) * k - lean * 0.35, 1, [s, -0.6, 0.35]);
      if (side === 'over') to(s * (f.across - 0.02 * k), f.shoulder + 0.03 * k + height - f.hip, -0.13 * k - lean * 0.4, 1, [s * 0.5, -1, -0.3]);
      if (grip === 'hug' && s < 0) to(-0.06 * k, f.shoulder - 0.33 * k + height - f.hip, -(0.19 + 0.035 * f.build) * k - lean * 0.35, 1 - is.hold, [-1, -0.6, 0.35]);
      if (up > 0 && (s > 0 ? grip !== 'hug' : true)) { const work = sin((p.t - is.since) * 5.2 + (s > 0 ? 0 : 1.1)) * 0.05 * k; if (s > 0 && grip !== 'none') to(s * 0.3 * k, height + 0.16 * k, -0.24 * k, up); else to(s * 0.09 * k + work * 0.6, 0.47 * k + abs(work), -0.5 * k + work, up, [s, 0.2, 0.4]); }
      if (fall > 0.01) to(s * (f.across + 0.3 * k), f.shoulder + (s > 0 ? 0.22 : -0.2) * k, 0.04 * k, fall, [s, 0, -0.4]);
      const q = bend(S, T, f.upper, arms, way), fore = times(W, about([S0[0], S0[1] - f.upper, 0], q.lower, q.joint));
      put('arm' + n, times(W, about(S0, q.upper, S))); put('fore' + n, fore);
      const hand = apply(W, q.end); if (s < 0) out.left = hand; else { out.right = hand; handed = about([0, 0, 0], grip === 'hang' || grip === 'beside' ? turns([W[0], W[1], W[2], W[4], W[5], W[6], W[8], W[9], W[10]], tilt((grip === 'hang' ? 0.16 * sin(phase * TAU + 0.6) : 0.12 * forward) * on + (grip === 'beside' ? 0.05 : 0)), grip === 'hang' ? roll(0.05 * sin(t * 1.3)) : STILL) : [whole[0], whole[1], whole[2], whole[4], whole[5], whole[6], whole[8], whole[9], whole[10]], hand); }
    }
    put('held', handed);
  } });
}

function beastMover(seed: number, params: Params): Mover {
  const f = beastOf(seed, params), s = stance(f), r = dice(seed + 77), mood = Array.from({ length: 4 }, () => r()), is = new Stride(mood[0]!), l = s.thigh + s.shin, trotting = 1.35 * sqrt(f.tall * 9.8 * 0.2), galloping = trotting * 2.3;
  const length = (v: number): number => l * (0.98 + 0.58 * v / sqrt(max(0.3, f.tall))), trot = (v: number): number => ease((v - trotting * 0.8) / (trotting * 0.5)), gallop = (v: number): number => ease((v - galloping * 0.85) / (galloping * 0.4));
  const out: { right: Vec3; left: Vec3; over: Vec3 } = { right: [0, 0, 0], left: [0, 0, 0], over: [0, 0, 0] };
  return Object.assign(out, { move(p: Pose, put: Put): void {
    is.take(p, length);
    const { speed: v, phase, fall, deed } = is, t = p.t + mood[1]! * 50, on = is.walk * (1 - fall), a = trot(v), g = gallop(v), duty = mix(mix(0.66, 0.48, a), 0.34, g), reach = min(l * 0.62, (duty * length(v)) / 2), breath = sin(t * 1.4);
    let W = standing(p.x, p.y, p.z, p.turn);
    if (fall > 0.002) W = times(W, about([0, 0, 0], roll(PI * 0.47 * ease(fall)), [f.tall * 0.3 * fall, f.girth * 0.75 * ease(fall), 0]));
    // Four beats at a walk, hind before fore on each side; pairs across at a trot; hind then fore at a gallop.
    const beat = { HL: 0, FL: mix(mix(0.25, 0.5, a), 0.52, g), HR: mix(mix(0.5, 0.5, a), 0.12, g), FR: mix(mix(0.75, 1, a), 0.64, g) } as const;
    const bob = on * f.tall * mix(0.012 * sin(phase * 2 * TAU), 0.03 * sin(phase * 2 * TAU + 1), a), rock = on * g * 0.11 * sin(phase * TAU + 0.5), drop = (reach * on) ** 2 / (2 * l) + 0.02 * l * (0.6 + on), y = -drop + bob + 0.003 * breath;
    const trunk = about([0, f.tall - f.girth, 0], turns(swing(0.03 * on * sin(phase * TAU)), roll(0.018 * on * cos(phase * TAU)), tilt(rock)), [0, f.tall - f.girth + y, 0]), whole = times(W, trunk);
    put('body', times(whole, about([0, f.tall - f.girth, 0], [1 + 0.016 * breath, 0, 0, 0, 1 + 0.008 * breath, 0, 0, 0, 1])));
    for (const n of ['FL', 'FR', 'HL', 'HR'] as const) {
      const x = n[1] === 'L' ? -s.x : s.x, z = n[0] === 'F' ? -s.z : s.z, hind = n[0] === 'H', q = step(phase + beat[n], duty), S = apply(trunk, [x, s.top, z]), T: [number, number, number] = [mix(x * 1.02, x * 0.82, on), s.foot + on * q.up * f.tall * mix(0.07, 0.15, a), z - on * q.at * reach + (1 - on) * (hind ? 0.02 : -0.01) * f.tall];
      if (fall > 0.01) { T[1] = mix(T[1], s.foot + l * 0.12, fall); T[2] -= (hind ? 0.1 : 0.16) * fall * l; }
      const e = bend(S, T, s.thigh, s.shin, [0, 0, hind ? 1 : -1]); put('up' + n, times(W, about([x, s.top, z], e.upper, S))); put('low' + n, times(W, about([x, s.top - (s.top - s.foot) / 2, z], e.lower, e.joint)));
    }
    // Grazing, looking up, and nodding along with its feet.
    const down = f.grazes ? ease(sin(t * 0.16 + mood[2]! * 6) * 2.2 + 0.5) * (1 - on) * (1 - fall) : 0, low = max(down, deed), to = low * (f.rise + 0.86 + (f.kind === 'ox' ? -0.2 : 0)) + on * (0.05 * sin(phase * 2 * TAU) + 0.16 * a + 0.12 * g) + 0.03 * low * sin(t * 6), look = (1 - low) * (1 - on) * 0.55 * sin(t * 0.31 + mood[3]! * 6) ** 3;
    put('head', times(whole, about(s.root, turns(swing(look), tilt(-to)), [s.root[0], s.root[1] - 0.05 * low * f.tall, s.root[2]])));
    put('tail', times(whole, about([0, f.tall - f.girth * 0.45, f.long * 0.52], turns(swing((f.kind === 'hound' ? 0.4 * sin(t * 7) : 0.22 * sin(t * 1.7 + 2 * sin(t * 0.4))) * (1 - 0.4 * on)), tilt(on * (0.1 + 0.35 * g))))));
    const head = apply(W, [0, f.tall + f.neck * sin(f.rise) * (1 - low), -f.long * 0.6]); out.over = apply(W, [0, f.tall + f.neck * sin(f.rise) + 0.35, 0]); out.left = head; out.right = head;
  } });
}

function birdMover(seed: number, params: Params, state: string): Mover {
  const f = birdOf(seed, params), r = dice(seed + 9), m = Array.from({ length: 6 }, () => r()), big = f.span / 1.2, cruise = 4.2 + 1.8 * sqrt(big), wide = (3.5 + 4.5 * m[0]!) * sqrt(big), high = 3.5 + 4.5 * m[1]!, way = m[2]! < 0.5 ? 1 : -1, L = f.long, S = f.span / 2, down = /^(still|rest|perched|sleeping|landed|dead)/.test(state);
  let air = -1, last = 0; const out: { right: Vec3; left: Vec3; over: Vec3 } = { right: [0, 0, 0], left: [0, 0, 0], over: [0, 0, 0] };
  return Object.assign(out, { move(p: Pose, put: Put): void {
    const t = p.t + m[3]! * 90, goal = down || p.act === 'fallen' ? 0 : 1; air = air < 0 ? goal : air + (goal - air) * (1 - Math.exp(-clamp(p.t - last, 0, 0.25) * 0.9)); last = p.t; const fly = ease(air), a = way * (t * cruise) / wide;
    // Round and round over where it is said to be: a few beats, then a long glide that loses a little of what they gained.
    const beating = ease(sin(t * 0.72 + m[4]! * 6) * 2.4 + 0.35), flap = t * TAU * (2.5 / sqrt(big)), beat = max(beating, clamp((1 - air) * 3)) * fly, x = p.x + wide * fly * cos(a), z = p.z + wide * fly * sin(a), y = p.y + (high + 0.7 * sin(t * 0.72 + m[4]! * 6 - 1.2)) * fly + L * 0.37 - 0.05 * L * beat * sin(flap), heading = mix(p.turn, 0, fly) + fly * (way > 0 ? a + PI : a), hop = (1 - fly) * max(0, sin(t * 1.1) - 0.93) * 0.8 * L;
    const peck = (1 - fly) * ease(sin(t * 0.9 + m[5]! * 6) * 4 - 2.4), body = times(standing(x, y + hop, z, heading), about([0, 0, 0], turns(roll(-way * 0.42 * fly), tilt((1 - fly) * (0.32 - 0.95 * peck) + 0.05 * fly * cos(t * 0.72))))), up = apply(body, [0, 0, 0]);
    put('body', body); put('perch', fly < 0.12 ? body : NOWHERE);
    for (const s of [-1, 1] as const) {
      const n = s < 0 ? 'L' : 'R', q = 0.16 + beat * 0.72 * sin(flap), tip = -0.1 + beat * 0.6 * sin(flap - 1.15), wing = about([s * L * 0.08, L * 0.07, 0], turns(roll(s * q), tilt(-0.12 * beat * cos(flap)))), open = times(body, wing);
      put('wing' + n, fly < 0.12 ? NOWHERE : open); put('tip' + n, fly < 0.12 ? NOWHERE : times(open, about([s * S * 0.5, 0, 0], roll(s * tip))));
    }
    out.over = [up[0], up[1] + 0.4, up[2]]; out.left = up; out.right = up;
  } });
}
/** Light that hangs in the air turns about its middle, and swells as slowly as breathing. */
function driftMover(form: string, size: Vec3): Mover {
  const over: Vec3 = [0, size[1] + 0.3, 0], out: { right: Vec3; left: Vec3; over: Vec3 } = { right: over, left: over, over };
  const m = mouthOf(form, size);
  return Object.assign(out, { move(p: Pose, put: Put): void {
    const W = standing(p.x, p.y, p.z, p.turn); out.over = apply(W, over); out.left = out.right = out.over;
    if (form === 'motes') { put('body', times(W, about([0, 0, 0], swing(p.t * 0.05)))); return; }
    put('body', W);
    if (form === 'waystone' && m) { const swell = 1 + 0.07 * sin(p.t * 0.55); put('held', times(W, about(m.at, turns(roll(0.06 * sin(p.t * 0.31)), [swell, 0, 0, 0, swell, 0, 0, 0, swell]), [m.at[0], m.at[1] + 0.02 * size[1] * sin(p.t * 0.4), m.at[2]]))); }
    if (form === 'rift') { put('sparks', W); for (let i = 0; i < 6; i++) { const at: Vec3 = [0, size[1] * 0.9, 0], q = p.t * (0.23 + 0.05 * i) + i * 2.1; put('bit' + i, times(W, about(at, turns(roll(0.022 * sin(q)), swing(0.05 * sin(q * 0.7 + 1))), [at[0] + 0.02 * cos(q), at[1] + (0.035 + 0.012 * i) * sin(q * 0.9), 0.05 * sin(q * 0.6)]))); } }
  } });
}
/** The mover for a form, or null for one that only stands there. */
export function moverOf(form: string, seed: number, size: Vec3, params: Params, state: string): Mover | null {
  if (form === 'person') return personMover(seed, params);
  if (form === 'beast') return beastMover(seed, params);
  if (form === 'bird') return birdMover(seed, params, state);
  return form === 'motes' || form === 'waystone' || form === 'rift' ? driftMover(form, size) : null;
}
