/**
 * Surface: what the engine's own SplatRenderer draws on when there is no graphics card.
 *
 * The renderer is the engine's, unchanged. It is handed something that answers like WebGL2 and writes down what it is asked to draw: with which program, and with
 * which numbers. film.node then does what the shaders do, sixteen pixels at a time. The shaders were carried over by hand (native/film.ispc), so their text is
 * looked at here: if the engine's has changed since, this says so and will not go on unless it is told to.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const native = createRequire(import.meta.url)(process.env.PLV_FILM ?? 'film.node') as {
  pass(...a: unknown[]): number[]; develop(sum: Float32Array, w: number, h: number, out: Uint16Array, o: Float32Array): void; png(rgb: Uint16Array, w: number, h: number, level: number): Buffer; sceneFloats: number; airFloats: number;
};
export const { develop, png } = native;

/** The shaders film.ispc was written from: the first sixteen signs of the sha256 of each, vertex and fragment together, as the engine hands them to the driver. */
export const CARRIED: Readonly<Record<string, string>> = { paint: '4410d10663a9a25b', doors: '404821fe0830c0e9', sky: 'ca19960d90107f7d', air: 'ff59b6924fc1a9c9', airDoors: '6c5b18127369e544', mark: '55b4d107ff2c2d01' };

type Values = Record<string, readonly number[]>;
interface Prog { text: string; kind: string; names: string[]; values: Values }
interface Call { readonly kind: string; readonly v: Values; readonly n: number }

/** Only what #ifdef leaves in. */
function shown(text: string): string {
  const defs = new Set([...text.matchAll(/^#define (\w+)\s*$/gm)].map((m) => m[1]!)), out: string[] = [], on: boolean[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*#(ifdef|ifndef|else|endif)\s*(\w+)?/.exec(line);
    if (m) { if (m[1] === 'ifdef') on.push(defs.has(m[2]!)); else if (m[1] === 'ifndef') on.push(!defs.has(m[2]!)); else if (m[1] === 'else') on.push(!on.pop()!); else on.pop(); } else if (on.every(Boolean)) out.push(line);
  }
  return out.join('\n');
}
const kindOf = (t: string): string => { const doors = /^#define DOORS\s*$/m.test(t); if (/^#define PICK\s*$/m.test(t)) return 'pick'; if (t.includes('uSplat')) return /^#define HALVES\s*$/m.test(t) ? 'halves' : doors ? 'doors' : 'paint'; if (t.includes('uRay')) return 'sky'; if (t.includes('uShift')) return doors ? 'airDoors' : 'air'; if (t.includes('uFoot')) return 'mark'; return 'other'; };

export class Surface {
  readonly canvas: HTMLCanvasElement;
  calls: Call[] = [];
  readonly found: Record<string, string> = {};
  constructor(w: number, h: number) {
    const programs: Prog[] = []; let used: Prog | null = null; const { calls, found } = this, drawn = (c: Call): void => { this.calls.push(c); }; void calls;
    const set = (at: { p: Prog; name: string } | null, v: ArrayLike<number>): void => { if (at) at.p.values[at.name] = Array.from(v); };
    const draw = (n: number): void => { if (used && used.kind !== 'other' && used.kind !== 'pick') drawn({ kind: used.kind, v: { ...used.values }, n }); };
    const f: Record<string, unknown> = {
      getExtension: () => ({}), isContextLost: () => false, checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
      createProgram: () => { const p: Prog = { text: '', kind: '', names: [], values: {} }; programs.push(p); return p; }, createShader: () => ({ text: '' }),
      shaderSource: (s: { text: string }, t: string) => { s.text = t; }, attachShader: (p: Prog, s: { text: string }) => { p.text += s.text + '\n----\n'; },
      linkProgram: (p: Prog) => { p.kind = kindOf(p.text); if (p.kind !== 'other' && p.kind !== 'pick') found[p.kind] = createHash('sha256').update(p.text).digest('hex').slice(0, 16); p.names = [...new Set([...shown(p.text).replace(/\/\/.*$/gm, '').matchAll(/uniform\s+(?:highp\s+)?\w+\s+([^;]+);/g)].flatMap((m) => m[1]!.split(',').map((x) => x.trim().replace(/\[.*$/, ''))))]; },
      getShaderParameter: () => true, getProgramParameter: (p: Prog, what: unknown) => (what === 'ACTIVE_UNIFORMS' ? p.names.length : true), getShaderInfoLog: () => '', getProgramInfoLog: () => '',
      getActiveUniform: (p: Prog, i: number) => ({ name: p.names[i]! }), getUniformLocation: (p: Prog, name: string) => ({ p, name }), useProgram: (p: Prog) => { used = p; },
      uniform1f: (a: never, x: number) => set(a, [x]), uniform1i: (a: never, x: number) => set(a, [Number(x)]), uniform2f: (a: never, ...x: number[]) => set(a, x), uniform2i: (a: never, ...x: number[]) => set(a, x), uniform3f: (a: never, ...x: number[]) => set(a, x), uniform4f: (a: never, ...x: number[]) => set(a, x),
      uniform1fv: set, uniform2fv: set, uniform3fv: set, uniform4fv: set, uniform2iv: set, uniform1iv: set,
      uniformMatrix3fv: (a: never, _t: boolean, m: ArrayLike<number>, from = 0, n = 0) => set(a, n ? Array.from(m).slice(from, from + n) : m), uniformMatrix4fv: (a: never, _t: boolean, m: ArrayLike<number>) => set(a, m),
      drawArrays: (_m: unknown, _f: number, n: number) => draw(n), drawArraysInstanced: (_m: unknown, _f: number, _v: number, n: number) => draw(n),
    };
    const canvas = { width: w, height: h, clientWidth: w, clientHeight: h, addEventListener: () => undefined, removeEventListener: () => undefined, getContext: () => gl };
    const gl: unknown = new Proxy(f, { get: (t, k) => (typeof k !== 'string' ? undefined : k in t ? t[k] : k === 'drawingBufferWidth' ? canvas.width : k === 'drawingBufferHeight' ? canvas.height : /^[A-Z0-9_]+$/.test(k) ? k : k.startsWith('create') ? () => ({}) : () => undefined) });
    this.canvas = canvas as unknown as HTMLCanvasElement;
  }
  /** The shaders that are not the ones film.ispc was written from. */
  changed(): string[] { return Object.keys(CARRIED).filter((k) => CARRIED[k] !== this.found[k]); }
}

/** What is ours and not the engine's: how one pass of many differs from a whole picture. All 0 is the engine's own picture. */
export interface Ours { film?: number; tiny?: number; loosen?: number; pass?: number; nearCut?: number; soft?: number; lens?: number; focusAt?: number; /** Moves the picture under the pixels, in pixels, and for a point on a lens, in screens. */ shiftX?: number; shiftY?: number }
export interface Drawn { readonly words: Uint32Array; readonly objects: Float32Array; /** For each object, how many metres nearer than it is it is put in order. */ readonly fore: Float32Array; readonly n: number; /** Where each splat stands in an order that is given, the nearest smallest. Left out, the painter puts them in order itself. For check/ only. */ readonly rank?: Float32Array }
const LAYOUT: readonly (readonly [string, number])[] = [['X', 3], ['Y', 3], ['Z', 3], ['eye', 3], ['P00', 1], ['P11', 1], ['P20', 1], ['P21', 1], ['W', 1], ['H', 1], ['time', 1], ['clip', 1], ['sun', 15], ['sunColour', 15], ['sky', 15], ['ground', 15], ['fog', 15], ['skyHigh', 15], ['skyLow', 15], ['fogK', 5], ['wind', 5], ['own', 5], ['universe', 64], ['lamp', 24], ['lampColour', 24], ['door', 36], ['doorIs', 16], ['doorAt', 12], ['way', 32], ['doorsOn', 1], ['film', 1], ['tiny', 1], ['loosen', 1], ['pass', 1], ['nearCut', 1], ['soft', 1], ['lens', 1], ['focusAt', 1]];
const AT: Record<string, number> = {}; { let o = 0; for (const [k, n] of LAYOUT) { AT[k] = o; o += n; } if (o !== native.sceneFloats) throw new Error(`the scene is ${o} numbers here and ${native.sceneFloats} in film.node: build it again`); }
/** The renderer's noise and its smaller copies, four neighbours to a word. */
function pyramid(tile: Uint8Array): Uint32Array {
  const out = new Uint32Array(87381); let at = 0, n = 256, t = tile;
  for (;;) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = (x + 1) % n, Y = (y + 1) % n; out[at + y * n + x] = (t[y * n + x]! | (t[y * n + X]! << 8) | (t[Y * n + x]! << 16) | (t[Y * n + X]! << 24)) >>> 0; }
    at += n * n; if (n === 1) return out;
    const m = n >> 1, s = new Uint8Array(m * m); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) s[y * m + x] = Math.round((t[y * 2 * n + x * 2]! + t[y * 2 * n + x * 2 + 1]! + t[(y * 2 + 1) * n + x * 2]! + t[(y * 2 + 1) * n + x * 2 + 1]!) / 4);
    t = s; n = m;
  }
}
let noise: Uint32Array | null = null;
export const noiseFrom = (tile: Uint8Array): void => { noise = pyramid(tile); };

/** Paints what the renderer asked for, and adds it to `sum`. */
export function paint(calls: readonly Call[], d: Drawn, o: Ours, weight: number, gamma: number, sum: Float32Array, threads: number): number[] {
  const S = new Float32Array(native.sceneFloats), put = (k: string, v: ArrayLike<number> | undefined): void => { if (v) S.set(v as number[], AT[k]!); };
  if (calls.some((c) => c.kind === 'halves' || (c.kind === 'sky' && (c.v.uHalves?.[0] ?? 0) > 0))) throw new Error('This place lies between two worlds and has the light of both. native/film.ispc does not have that carried over (HALVES and uHalves in splat/renderer.ts).');
  const main = calls.find((c) => c.kind === 'paint' || c.kind === 'doors'), skies = calls.filter((c) => c.kind === 'sky'), from = main ?? skies[0]!; if (!from) return [];
  const V = main?.v.uView, P = main?.v.uProj, ray = skies[0]?.v.uRay;
  if (V && P) { put('X', [V[0]!, V[4]!, V[8]!]); put('Y', [V[1]!, V[5]!, V[9]!]); put('Z', [V[2]!, V[6]!, V[10]!]); for (let i = 0; i < 3; i++) S[AT.eye! + i] = -(V[i * 4]! * V[12]! + V[i * 4 + 1]! * V[13]! + V[i * 4 + 2]! * V[14]!); S[AT.P00!] = P[0]!; S[AT.P11!] = P[5]!; }
  else if (ray) { const l = (i: number): number => Math.hypot(ray[i]!, ray[i + 1]!, ray[i + 2]!), a = l(0), b = l(3); put('X', ray.slice(0, 3).map((x) => x / a)); put('Y', ray.slice(3, 6).map((x) => x / b)); put('Z', ray.slice(6, 9).map((x) => -x)); S[AT.P00!] = 1 / a; S[AT.P11!] = 1 / b; }
  const [w, h] = from.v.uSize as [number, number]; put('W', [w]); put('H', [h]); put('time', from.v.uTime); put('clip', from.v.uClip);
  S[AT.P20!] = (o.shiftX ?? 0); S[AT.P21!] = (o.shiftY ?? 0);
  // The sky knows only its own light; the splats know those of all windows. With no splats the sky's is taken.
  const lit = { ...skies[0]!.v, ...(main?.v ?? {}) };
  for (const [k, u] of [['sun', 'uSun'], ['sunColour', 'uSunColour'], ['sky', 'uSky'], ['ground', 'uGround'], ['fog', 'uFog'], ['skyHigh', 'uSkyHigh'], ['skyLow', 'uSkyLow'], ['fogK', 'uFogK'], ['wind', 'uWind'], ['own', 'uOwn'], ['universe', 'uUniverse'], ['lamp', 'uLamp'], ['lampColour', 'uLampColour']] as const) put(k, lit[u]);
  if (main?.kind === 'doors') { put('door', lit.uDoor); put('doorIs', lit.uDoorIs); put('doorAt', lit.uDoorAt); put('way', lit.uWay); S[AT.doorsOn!] = 1; }
  for (const k of ['film', 'tiny', 'loosen', 'pass', 'nearCut', 'soft', 'lens', 'focusAt'] as const) S[AT[k]!] = o[k] ?? (k === 'tiny' ? 0.3 : 0);
  // The skies, nearest first: those seen through windows lie over the one behind everything.
  const sky = skies.slice(1).reverse().flatMap((c) => { const shape = c.v.uShape![0]!, k = [0, 1, 2, 3].find((i) => lit.uDoorIs?.[i * 4 + 2] === shape && c.v.uDoor!.every((x, j) => x === Math.fround(lit.uDoor![i * 9 + j]!)))!; return k === undefined ? [] : [lit.uDoorIs![k * 4]!, k]; }); sky.push(0, -1);
  const airs = calls.filter((c) => c.kind === 'air' || c.kind === 'airDoors'), A = new Float32Array(airs.length * native.airFloats), counts = new Int32Array(airs.length);
  airs.forEach(({ v, n }, i) => { const a = i * native.airFloats, half = v.uHalf![0]!; A.set(v.uShift!, a); A.set(v.uCentre!, a + 3); A.set(v.uFall!, a + 6); A.set(v.uColour!, a + 9); A.set([half, v.uFloor![0]!, v.uKind![0]!, v.uWay?.[0] ?? 0, half > 5 ? 7 : half > 2 ? 3 : 1, o.film ? 1 : 0], a + 12); A.set(v.uRoof!, a + 18); A.set(v.uRoofIs!, a + 50); counts[i] = n; });
  const planes = calls.filter((c) => c.kind === 'mark').flatMap(({ v }) => {
    const p = v.uFoot!, far = Math.hypot(...p), px = (2 * far) / (h * S[AT.P11!]!), ring = v.uRing![0]! > 0;
    if (ring) { const r = Math.max(0.8, 4 * px); return [p[0]!, p[1]! + 0.03, p[2]!, r, 0, 0, 0, 0, r, ...v.uColour!, 6, Math.max(0.3, far - 3)]; }
    const l = Math.hypot(p[0]!, p[2]!) || 1, wide = Math.max(0.3, 5 * px), tall = v.uTall![0]! / 2; return [p[0]!, p[1]! + tall, p[2]!, (-p[2]! / l) * wide, 0, (p[0]! / l) * wide, 0, tall, 0, ...v.uColour!, 7, Math.max(0.3, far - 2.5)];
  });
  return native.pass(S, d.words, d.objects, d.fore, d.rank ?? null, d.n, A, counts, new Float32Array(planes), new Int32Array(sky), noise, weight, gamma, sum, threads);
}
