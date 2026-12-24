/**
 * The Loom, filmed: every universe an island on a thread. It is the page's own (web/loom.ts), run here with nobody at the page: what it tells its renderer is written
 * down for every step of the film, and then drawn with our camera. Its names are not in the picture, since they are the page's words.
 */
import { SplatRenderer } from 'PLV/splat/renderer.js';
import type { Light, ObjectState } from 'PLV/splat/renderer.js';
import type { Cloud } from 'PLV/splat/cloud.js';
import { layOut, makeLoom } from 'PLV/web/loom.js';
import { add, clamp, spread, value } from './path.js';
import type { Point, V } from './path.js';
import { EACH, PRE, RATE, Rig, sheet } from './stage.js';
import type { Options, Shot, Sheet } from './stage.js';
import { Told } from './world.js';
void SplatRenderer;

/** Something that answers to whatever a page's element is asked. */
const thing = (): HTMLElement => { const own: Record<string | symbol, unknown> = { style: {}, dataset: {}, hidden: false, isConnected: false, offsetParent: null, parentElement: null, clientWidth: 1920, clientHeight: 804, offsetWidth: 120, offsetHeight: 40, getBoundingClientRect: () => ({ left: 0, top: 0, right: 1920, bottom: 804, width: 1920, height: 804 }), getAttribute: () => '', closest: () => null, querySelector: () => null, querySelectorAll: () => [] }; return new Proxy<Record<string | symbol, unknown>>(own, { get: (t, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : () => undefined), set: (t, k, v) => { t[k] = v; return true; } }) as unknown as HTMLElement; };

export class LoomStage extends Rig {
  private night!: Light; private readonly isles = new Map<string, { at: V[]; obj: number }>(); private seconds: number[] = []; private names = new Map<string, string>();
  private constructor(shot: Shot, cloud: Cloud, o: Options, on: Sheet) { super(shot, cloud, o, on); }
  static async open(shot: Shot, o: Options): Promise<LoomStage> {
    const told = await Told.open(shot.world), { plv } = told, on = sheet(o), g = globalThis as unknown as Record<string, unknown>; g.PLV_LOOM_FINE = shot.loom?.fine ?? [0.5, 0.3]; let clock = 1000; const got: { cloud?: Cloud; night?: Light } = {}; const now = new Map<number, ObjectState>();
    const keep: Record<string, unknown> = {}; for (const [k, v] of Object.entries({ document: { getElementById: thing, querySelector: () => null, addEventListener: () => undefined, removeEventListener: () => undefined, activeElement: null, createElement: thing }, innerWidth: 1920, innerHeight: 804 })) { keep[k] = g[k]; g[k] = v; }
    const real = performance.now, renderer = { setCloud: (c: Cloud) => { got.cloud = c; }, setObject: (i: number, s: ObjectState) => { now.set(i, { ...now.get(i), ...s }); }, setUniverse: () => undefined, setWeather: () => undefined, setMark: () => undefined, project: () => ({ x: 0, y: 0, shown: false }), render: (_v: unknown, l: Light) => { got.night = l; } };
    type Page = Parameters<typeof makeLoom>[0]; const h = (_t: string, _a?: unknown): HTMLElement => thing(), ui = new Proxy<Record<string | symbol, unknown>>({ h, reducedMotion: false }, { get: (t, k) => (k in t ? t[k] : () => undefined), set: (t, k, v) => { t[k] = v; return true; } });
    const u = told.u(shot.world.universe), app = new Proxy<Record<string | symbol, unknown>>({ plv, ui, renderer, u, place: shot.world.place, quality: 'high', company: [], parts: [], scans: new Map(), host: thing(), onScan: () => undefined, session: null, along: null }, { get: (t, k) => (k in t ? t[k] : () => undefined) }) as unknown as Page;
    try {
      performance.now = () => clock; const pane = makeLoom(app); pane.show();
      // Until every island is painted, and every thread has grown.
      const count = plv.loom().strands.length; for (let i = 0; i < count * 2 + 40; i++) { clock += 250; pane.frame!(clock); }
      const cloud = got.cloud!, s = new LoomStage(shot, cloud, o, on); s.night = got.night!; const objs: number[] = [...new Set<number>(cloud.obj.subarray(0, cloud.n))].sort((a, b) => a - b), at = new Map(objs.map((x, i) => [x, i])); s.lively = objs.map((obj) => ({ obj })); s.n = objs.length; s.total = Math.ceil((shot.seconds + 0.1) * RATE) + 2 + PRE; s.steps = new Float32Array(s.total * s.n * EACH);
      // Which island is whose: they are numbered in the order they hang in, five parts each, and each hangs where layOut puts it.
      const strands = plv.loom().strands, isle = new Map<number, string>(), hung = [...layOut(strands, (id) => (plv.store.commits.has(id) ? plv.store.depth(id) : 0), { rise: 0.68, out: 0.42, column: 33 }).hung.values()], has = objs.filter((x) => now.get(x)?.m && now.get(x)?.focus !== undefined), five: number[] = []; let last = '';
      for (const x of has) { const m = now.get(x)!.m!, k = `${m[3]} ${m[7]} ${m[11]}`; if (k !== last) five.push(x); last = k; }
      for (const f of five) { const m = now.get(f)!.m!, x = hung.map((h) => ({ h, d: Math.hypot(h.at[0] - m[3]!, h.at[1] - m[7]!, h.at[2] - m[11]!) })).sort((p, q) => p.d - q.d)[0]!; if (x.d < 1) { isle.set(f, x.h.s.u); s.isles.set(x.h.s.u, { at: [], obj: f }); } }
      const threads = new Set(objs.filter((x) => now.get(x)?.dissolve !== undefined && !now.get(x)?.m)), order = [...threads], start = clock; if (s.isles.size !== strands.length) s.notes.push(`the Loom has ${strands.length} universes and ${s.isles.size} islands were found by where they hang; the others cannot be asked for by name`);
      const gathers = (shot.gather ?? []).map((x) => ({ g: x, objs: new Set((Array.isArray(x.on) ? x.on : [x.on]).flatMap((id) => { const f = s.isles.get(told.u(id))?.obj; return f === undefined ? [] : [0, 1, 2, 3, 4].map((n) => f + n); })) }));
      for (let j = 0; j < s.total; j++) {
        const film = Math.max(0, (j - PRE) / RATE); clock = start + (j / RATE) * 1000 * value(shot.pace, film, 1); pane.frame!(clock); s.seconds.push(clock / 1000); const grown = value(shot.loom?.threads, film, 1);
        for (const x of objs) { let q = now.get(x) ?? {}; if (threads.has(x) && grown < 1) { const i = order.indexOf(x) / Math.max(1, order.length); q = { ...q, dissolve: Math.max(q.dissolve ?? 0, 1 - clamp(grown * 1.8 - i * 0.8)) }; } for (const y of gathers) if (y.objs.has(x)) q = { ...q, dissolve: Math.max(q.dissolve ?? 0, 1 - value(y.g.keys, film, 1, y.g.ease ?? 'none')) }; s.put(j, at.get(x)!, q); }
        for (const [f, id] of isle) { const m = now.get(f)!.m!; s.isles.get(id)!.at.push([m[3]!, m[7]!, m[11]!]); }
      }
      on.R.setCloud(cloud); on.R.setUniverse(0, 1); s.told = told; return s;
    } finally { performance.now = real; for (const [k, v] of Object.entries(keep)) g[k] = v; }
  }
  private told!: Told;
  protected low(): null { return null; }
  /** Metres in the Loom, or an island by the name of its universe (as the pack or an act calls it): `up` over its ground. The islands are twenty metres across. */
  point(p: Point, t: number): V {
    if (Array.isArray(p)) return p; if ('mid' in p) { const all = p.mid.map((x) => this.point(x, t)); return all.reduce((a, b) => add(a, b, 1 / all.length), [0, 0, 0] as V); } if ('ground' in p) return [p.ground[0], p.up ?? 0, p.ground[1]];
    const i = this.isles.get(this.told.u(p.on)); if (!i) throw new Error(`No island of the Loom is called ${p.on}.`); const a = i.at[Math.max(0, Math.min(i.at.length - 1, PRE + Math.round((p.hold ?? t) * RATE)))]!, [x, y, z] = p.off ?? [0, 0, 0]; return [a[0] + x, a[1] + (p.up ?? 0) + y, a[2] + z];
  }
  frame(f: number): { ms: number[]; eye: V; at: V } {
    const N = Math.max(1, Math.round(this.o.passes * (this.shot.passes ?? 1))), open = (this.cam.shutter ?? 180) / 360 / this.fps, t0 = f / this.fps, ms = [0, 0, 0, 0, 0, 0, 0]; this.sum.fill(0); let keep = this.eyeAt(t0); const light: Light = { ...this.night, fogK: this.night.fogK * value(this.shot.light?.fog, t0, 1) };
    for (let i = 0; i < N; i++) { const a = spread(i, N), t = t0 + a.moment * open, e = this.eyeAt(t), j = PRE + t * RATE, sec = this.seconds[Math.min(this.seconds.length - 1, Math.floor(j))]! + (j - Math.floor(j)) / RATE; const v = this.expose(e, a, i, N, sec, light, this.shot.nearCut ?? 0.3, () => this.setMoving(j)); for (let k = 0; k < 7; k++) ms[k]! += v[k]!; if (i === 0) keep = e; }
    return { ms, eye: keep.eye, at: keep.at };
  }
  /** Where the islands hang: for finding a picture. */
  where(): Record<string, V> { return Object.fromEntries([...this.isles].map(([u, i]) => [this.told.plv.card(u).name, i.at[PRE]!.map((x) => Math.round(x * 10) / 10) as V])); }
}
