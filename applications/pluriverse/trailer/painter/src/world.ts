/**
 * The world of a shot: opened as anybody opens it, changed only by the engine's own acts, and run by its own ticks.
 *
 * What comes out is a tale: for every tick that is filmed, where everything stands and how settled it is. That is worked out once, before any picture, so a picture can
 * be asked for in any order and by any worker. How a thing is said to stand follows web/walk.ts (standsIn, look, settled, stands, underFoot) line for line.
 */
import { visitorId, voice } from 'PLV/src/bytes.js';
import { Pluriverse } from 'PLV/src/engine.js';
import type { Session } from 'PLV/src/engine.js';
import { SWORE } from 'PLV/src/deeds.js';
import { away, outline, seaAt } from 'PLV/src/ground.js';
import { standing as asSworn } from 'PLV/src/place.js';
import { beingOf } from 'PLV/src/sim.js';
import type { Being, Id, Intent, Place, SimBeing, Site, Val } from 'PLV/src/types.js';
import { FORM, isRef } from 'PLV/src/vocab.js';
import { PACKS } from 'PLV/packs/index.js';
import { alike } from 'PLV/web/turn.js';
import { keyOf } from 'PLV/splat/paint.js';
import { mix, smooth } from './path.js';

export const TAU = Math.PI * 2, STEP = TAU / 1024;
export const isSite = (w: Site | Being): w is Site => 'stuff' in w;
const m = (v: number): number => v / 1000;
/** 1 where one is near enough to somebody to talk to them, 0 where they are only seen. Metres. */
export const met = (far: number): number => smooth((13 - far) / 7);
/** `voice:some phrase` is another visitor: the walker who belongs to the key made from that phrase, dressed as the page dresses that key. */
export const walkerOf = (id: Id): Id => (id.startsWith('voice:') ? visitorId(voice(id.slice(6)).pub) : id);
const idOf = (v: Val | undefined): Id | null => (isRef(v) ? v.ref : typeof v === 'string' ? v : null);

/** Something said in the engine, by name. `in` is a universe by its name in the pack or as an act called it; left out, it is the one the shot is in. `by`: another voice, a key made from that phrase. */
export type Act = { by?: string; in?: string } & (
  | { do: 'fork'; name: string; why?: string } | { do: 'vouch'; on: Id; /** Which account of it, where there are several: what is said in it, as JSON, such as "[-4,-20]", or its key. Left out: the one that stands. */ side?: string } | { do: 'say'; ops: unknown[]; note?: string } | { do: 'put'; s: Id; p: string; o: Val } | { do: 'unsay'; entity?: Id; fact?: string }
  | { do: 'settle'; paradox: string; how: string; arg?: unknown } | { do: 'converge'; from: string; note?: string } | { do: 'hold'; stone: Id; name: string } | { do: 'carry'; from: string; entity: Id }
  /** So many people, each with a key of their own, each swear to each of these. It is how a person or a thing comes into focus here. */ | { do: 'sworn'; on: Id | Id[]; many: number });
export interface World {
  pack: string | string[]; universe: string; place: Id;
  /** Whom one walks as. Absent: a visitor, whose key is made from `voice`. */ as?: Id; voice?: string; /** What the visitor is called. */ name?: string;
  /** Where one stands when it opens: metres. */ at?: [number, number] | [number, number, number]; facing?: number; carries?: Id[];
  /** How long the world has run, in ticks; or the hour, 0..1000, which is turned into ticks where a place has days. */ clock?: number; hour?: number; year?: number; through?: Id;
  acts?: Act[];
  /** What the visitor wears, as the engine's cast has it: cloak, skin, hair, hat, carries. */ wears?: Record<string, Val>;
  /** Others who are driven: people who live there, or other visitors, whose id is `friend`: a walker of the engine's own kind with a key made from that phrase. */ cast?: { who: Id; at?: [number, number]; facing?: number; name?: string; wears?: Record<string, Val> }[];
}
/** [tick, what] or [tick, what, who]: ticks from when the world opens. 'to' takes metres or an id. {act} says something in the engine there and then, and the walk goes on in what comes of it. */
export type Doing = [number, Intent | { act: Act }] | [number, Intent | { act: Act }, Id];

/** How one thing stands at a tick. Metres, radians, 0..1000. */
export interface Stand { key: string; w: Site | Being; paint: string; state: string; held: Id | null; x: number; y: number; z: number; turn: number; act: SimBeing['act']; pace: number; focus: number; thin: number; /** Of a thing told two ways: how far it has come to have the names it takes, 0..1, and whether it has them. */ whole: number; stands: boolean; ago: number; at: [number, number, number] }
export interface Late { x: number; y: number; z: number; turn: number; act: SimBeing['act']; ago: number }
export interface Beat { stands: Map<string, Stand>; hour: number; sea: number; late: Late | null; place: Place; states: Record<Id, string>; holders: Set<Id>; /** The accounts not walked that give their light, and the things that give none because such an account stands where they do. */ lit: { outs: { w: Site; state: string }[]; dark: Set<Id> } }
export interface Tale { u: string; name: string; who: Id; beats: Beat[]; said: { tick: number; kind: string; text: string }[] }

export const paintOf = (w: Site | Being): string => (isSite(w) ? JSON.stringify([w.form, w.stuff, w.size, w.turn, w.m, w.name, w.params]) : JSON.stringify([w.form, w.name, w.look]));

/** Dice in place of the machine's, so that the same shot makes the same forks with the same names every time. */
function steady(seed: number): void {
  let a = seed >>> 0; const next = (): number => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
  const real = globalThis.crypto, fake = new Proxy(real, { get: (t, k) => (k === 'getRandomValues' ? <T extends ArrayBufferView>(v: T): T => { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); for (let i = 0; i < b.length; i++) b[i] = next() & 255; return v; } : typeof t[k as never] === 'function' ? (t[k as never] as (...x: unknown[]) => unknown).bind(t) : t[k as never]) });
  Object.defineProperty(globalThis, 'crypto', { value: fake, configurable: true });
}

export class Told {
  readonly plv: Pluriverse; private readonly names = new Map<string, string>(); private readonly others = new Map<string, Pluriverse>(); private packs: unknown[] = []; private voices = 0;
  private constructor(readonly o: World) { steady(20777); this.plv = new Pluriverse(voice(o.voice ?? 'whoever holds the camera')); if (o.name) this.plv.rename(o.name); }
  static async open(o: World): Promise<Told> {
    const t = new Told(o); for (const id of Array.isArray(o.pack) ? o.pack : [o.pack]) {
      const entry = PACKS.find((p) => p.id === id); if (!entry) throw new Error(`There is no pack ${id}. There are ${PACKS.map((p) => p.id).join(', ')}.`);
      const pack = await entry.load(), l = t.plv.load(pack); t.packs.push(pack); for (const [k, u] of l.universes) t.names.set(k, u);
    }
    for (const a of o.acts ?? []) t.act(a, o.universe); return t;
  }
  u(name: string): string { const u = this.names.get(name) ?? (this.plv.store.charters.has(name) ? name : null); if (!u) throw new Error(`There is no universe called ${name}. There are ${[...this.names.keys()].join(', ')}.`); return u; }
  /** Says something in the engine. What it lands in is known by the same name from then on. */
  act(a: Act, here: string): void {
    const at = a.in ?? here, u = this.u(at); let p = this.plv;
    if (a.by) { p = this.others.get(a.by) ?? (() => { const q = new Pluriverse(voice(a.by!)); q.rename(a.by!); for (const x of this.packs) q.load(x as never); this.others.set(a.by!, q); return q; })(); p.import(this.plv.export([u, ...('from' in a ? [this.u(a.from)] : [])])); }
    const land = (x: { readonly u: string }): void => { if (a.by) this.plv.import(p.export([x.u])); this.names.set(at, x.u); };
    if (a.do === 'sworn') { for (const on of Array.isArray(a.on) ? a.on : [a.on]) for (let i = 0; i < a.many; i++) this.act({ do: 'vouch', on, by: `${a.by ?? 'somebody'} ${++this.voices}`, ...(a.in ? { in: a.in } : {}) }, here); return; }
    switch (a.do) {
      case 'fork': { const n = p.fork(u, { name: a.name, ...(a.why ? { why: a.why } : {}) }); if (a.by) this.plv.import(p.export([n])); this.names.set(a.name, n); return; }
      case 'vouch': return land(p.vouch(u, a.on, a.side === undefined ? undefined : (p['stand'](u).view.of(a.on)).find((f) => f.k === a.side || JSON.stringify(f.o).replace(/\s/g, '') === a.side!.replace(/\s/g, ''))?.k ?? a.side));
      case 'say': return land(p.say(u, a.ops as never, a.note ? { note: a.note } as never : {}));
      case 'put': return land(p.put(u, a.s, a.p, a.o));
      case 'unsay': return land(p.unsay(u, a.fact ? { fact: a.fact } : { entity: a.entity! }));
      case 'settle': return land(p.settle(u, a.paradox, a.how as never, (a.arg ?? {}) as never));
      case 'converge': return land(p.converge(u, this.u(a.from), a.note ? { note: a.note } : {}));
      case 'hold': { const h = p.hold(u, a.stone, { name: a.name }); land(h); this.names.set(a.name, h.held); return; }
      case 'carry': return land(p.carry(this.u(a.from), u, a.entity));
    }
  }
  begin(universe: string, more: { cast?: ReadonlyMap<Id, readonly [number, number, number]>; clock?: number; at?: readonly [number, number, number]; carries?: readonly Id[]; as?: Id } = {}): Session {
    const { o, plv } = this, u = this.u(universe), look = { place: o.place, ...(o.through === undefined ? {} : { through: o.through }), ...(o.year === undefined ? {} : { year: o.year }) };
    const first = plv.play(u, { ...look, ...(o.as ? { as: o.as } : {}) }), who = more.as ?? o.as ?? first.who, day = first.place.dials.day;
    const clock = more.clock ?? o.clock ?? (o.hour !== undefined && day > 0 ? Math.round((((o.hour - first.place.dials.hour) / 1000 + 1) % 1) * day) : 0);
    const at = more.at ?? (o.at ? ([Math.round(o.at[0] * 1000), o.at.length === 3 ? Math.round(o.at[1] * 1000) : 0, Math.round(o.at[o.at.length - 1]! * 1000)] as const) : undefined), carries = more.carries ?? o.carries;
    const self = { who, driver: 'person' as const, ...(o.as ? {} : { name: o.name ?? plv.who(plv.me.pub).name }), ...(at ? { at } : {}), ...(carries ? { carries } : {}), ...(o.wears ? { wears: o.wears } : {}) };
    const cast = (o.cast ?? []).map((c) => ({ who: walkerOf(c.who), ...(c.who.startsWith('voice:') ? { by: voice(c.who.slice(6)).pub, name: c.name ?? 'a friend' } : {}), driver: 'person' as const, ...(c.name ? { name: c.name } : {}), ...(c.wears ? { wears: c.wears } : {}), ...(more.cast?.get(walkerOf(c.who)) ? { at: more.cast.get(walkerOf(c.who))! } : c.at ? { at: [Math.round(c.at[0] * 1000), 0, Math.round(c.at[1] * 1000)] as const } : {}) }));
    return plv.play(u, { ...look, clock, as: who, cast: [self, ...cast] });
  }

  /** Runs a universe from when it opens, and tells every tick from `from` to `from + n`. */
  tell(universe: string, run: readonly Doing[], from: number, n: number, o: { readonly seen: 'walker' | 'all' | ((tick: number) => readonly [number, number]); readonly settling: number; readonly start?: { clock: number; at: readonly [number, number, number]; carries: readonly Id[]; as: Id } }): Tale {
    let s = this.begin(universe, o.start ?? {}), who = s.who; const beats: Beat[] = [], said: Tale['said'] = [], tracks = new Map<Id, { x: number; z: number; pace: number }>(), drawn = new Map<string, { focus: number; thin: number; whole: number }>(), todo = [...run].sort((a, b) => a[0] - b[0]); let i = 0;
    for (let t = 0; t < from + n; t++) {
      for (; i < todo.length && todo[i]![0] <= t; i++) {
        const [, what, by] = todo[i]!;
        if ('act' in what) { const b = s.sim.state.beings.find((x) => x.id === who)!, clock = s.sim.state.tick; this.act(what.act, universe); s = this.begin(universe, { cast: new Map(s.sim.state.beings.map((x) => [x.id, [x.x, x.y, x.z] as const])), clock, at: [b.x, b.y, b.z], carries: b.carries, as: who }); who = s.who; continue; }
        const it = what as Intent & { to?: unknown }; s.act(it.do === 'go' && Array.isArray(it.to) ? { do: 'go', to: [Math.round((it.to[0] as number) * 1000), Math.round((it.to[1] as number) * 1000)] } as Intent : it, by ? walkerOf(by) : who);
      }
      const events = s.tick(); for (const e of events) said.push({ tick: t - from, kind: String((e as { kind?: unknown }).kind ?? ''), text: JSON.stringify(e).slice(0, 240) });
      const f = t - from, mine = s.sim.state.beings.find((b) => b.id === who), eye = typeof o.seen === 'function' ? o.seen(Math.max(0, f)).map((v) => Math.round(v * 1000)) as [number, number] : mine ? ([mine.x, mine.z] as const) : ([0, 0] as const);
      const beat = this.stands(s, eye, o.seen === 'all', tracks, drawn, o.settling); if (f >= 0) beats.push(beat);
    }
    return { u: s.u, name: this.plv.card(s.u).name, who, beats, said };
  }
  private stands(s: Session, eye: readonly [number, number], all: boolean, tracks: Map<Id, { x: number; z: number; pace: number }>, drawn: Map<string, { focus: number; thin: number; whole: number }>, settling: number): Beat {
    const { sim, place } = s, stands = new Map<string, Stand>(), hands = new Map<Id, Id>(), firm = place.dials.firm, slow = place.dials.light > 0 && !all, known = new Set([...place.sites, ...place.beings].map((w) => w.id)); for (const b of sim.state.beings) for (const c of b.carries) hands.set(c, b.id);
    const stateOf = (w: Site | Being, facts?: Readonly<Record<string, readonly Val[]>>): string => { const v = (facts ?? sim.state.facts[w.id])?.['state']?.[0] ?? (isSite(w) ? w.params : w.look)['state']; if (isSite(w) && w.form === 'waystone') return s.world.get(w.id, 'leads-to') !== undefined ? 'held' : typeof v === 'string' ? v : '';
      // Where it is the state itself that is told two ways, each account keeps its own.
      if (isSite(w) && w.side?.out && typeof w.params['state'] === 'string' && place.sites.some((x) => x.id === w.id && !x.side?.out && x.params['state'] !== w.params['state'])) return w.params['state'];
      return typeof v === 'string' ? v : ''; };
    const settled = (w: Site, names: number): { focus: number; thin?: number } => { const need = w.params['mark-of'] === undefined ? firm : 0; return need === 0 || names === w.names.length ? w : asSworn(w.focus, names, need); };
    const swore = (w: Site): number => sim.state.beings.filter((b) => !w.names.includes(b.id) && (sim.state.facts[b.id]?.[SWORE] ?? []).some((v) => { const [id, k] = String(v).split('|'); return id === w.id && k !== undefined && w.facts.includes(k); })).length;
    const mine = sim.state.beings.find((b) => b.id === s.who), sworn = (id: Id): readonly Id[] => { const now = sim.state.facts[id]?.['vouched']; return now ? [...new Set(now.map(idOf).filter((x): x is Id => x !== null))] : place.sites.find((w) => w.id === id && !w.side?.out)?.names ?? []; };
    const sworeIt = (w: Site): boolean => w.names.includes(s.who) || (sim.state.facts[s.who]?.[SWORE] ?? []).some((v) => { const [id, k] = String(v).split('|'); return id === w.id && k !== undefined && w.facts.includes(k); });
    const mine1 = (w: Site): boolean => (w.side?.out ? sworeIt(w) : sworn(w.id).includes(s.who) && ((sim.state.did[s.who] ?? []).includes(`vouch-together:${w.id}`) || !place.sites.some((x) => x.id === w.id && x.side?.out && sworeIt(x))));
    // Whether an account of what is told two ways has the names it takes to be firm.
    const hasNames = (w: Site): boolean => { const need = w.params['mark-of'] === undefined ? firm : 0; return need > 0 ? (w.side?.out ? w.names.length + swore(w) : sworn(w.id).length) >= need : mine1(w); };
    // Boards that hold are as clear as one's own feet to whoever is on them or about to be, and so is anybody one is near enough to talk to. Whoever is in doubt, or short of names, stays as they are.
    const underFoot = (w: Site | Being, focus: number, thin: number, x: number, z: number): number => {
      if (!mine || thin > 0 || focus >= 860) return focus;
      if (!isSite(w)) return focus < 300 ? focus : Math.round(mix(focus, 860, met(Math.hypot(x - mine.x, z - mine.z) / 1000)));
      if (w.side || FORM.get(w.form)?.foot !== 'deck') return focus;
      return Math.round(mix(focus, 860, smooth((4.5 - away(outline(w), mine.x, mine.z) / 1000) / 3)));
    };
    const put = (key: string, w: Site | Being, state: string, held: Id | null, [x, y, z, turn]: readonly [number, number, number, number], as: { readonly focus: number; readonly thin?: number }, body: { act: SimBeing['act']; pace: number; ago: number } = { act: 'still', pace: 0, ago: 0 }): void => {
      const airs = (as.thin ?? 0) / 1000, two = isSite(w) && w.side && w.side.of > 1, stood = isSite(w) && w.side ? hasNames(w) : false, goal = { focus: underFoot(w, as.focus, airs, x, z), thin: airs, whole: Number(two && stood) }, was = drawn.get(key), k = 1 - Math.exp(-0.05 / settling), now = was ? { whole: Math.abs(goal.whole - was.whole) < 0.004 ? goal.whole : was.whole + (goal.whole - was.whole) * k, focus: Math.abs(goal.focus - was.focus) < 1 ? goal.focus : was.focus + (goal.focus - was.focus) * k, thin: Math.abs(goal.thin - was.thin) < 0.003 ? goal.thin : was.thin + (goal.thin - was.thin) * k } : goal; drawn.set(key, now);
      stands.set(key, { key, w, paint: paintOf(w), state, held, x: m(x), y: m(y), z: m(z), at: [x, y, z], turn: turn * STEP, ...body, focus: now.focus, thin: now.thin, whole: now.whole, stands: stood });
    };
    for (const w of place.sites) {
      if (w.side?.out) { put(keyOf(w), w, stateOf(w), null, [...w.at, w.turn], settled(w, w.names.length + swore(w))); continue; }
      const t = all ? sim.state.things[w.id] : undefined, seen = t ? sim.seen(w.id, t[0], t[2]) : sim.seen(w.id, eye[0], eye[1]), hand = hands.get(w.id) ?? null; if (!seen && !hand && w.m === 'Asserted') continue;
      put(keyOf(w), w, stateOf(w, seen?.facts), hand, seen ? [seen.x, seen.y, seen.z, seen.turn] : [...w.at, w.turn], seen || hand ? settled(w, new Set((seen?.facts['vouched'] ?? []).map(idOf)).size) : w);
    }
    for (const b of sim.state.beings) {
      const w = place.beings.find((x) => x.id === b.id), c = w ? undefined : sim.cast.find((x) => x.who === b.id); if (!w && !c) continue;
      const p = slow && b.id !== s.who ? sim.seen(b.id, eye[0], eye[1]) : b; if (!p) { tracks.delete(b.id); continue; }
      const t = tracks.get(b.id), jump = !t || Math.hypot(t.x - p.x, t.z - p.z) > 1200, pace = jump ? 0 : t.pace + (Math.hypot(p.x - t.x, p.z - t.z) / 50 - t.pace) * 0.4; tracks.set(b.id, { x: p.x, z: p.z, pace });
      const being = w ?? beingOf(c!, place), state = stateOf(being); let { act } = p; if (act === 'still' && state === 'asleep' && b.id !== s.who) act = 'fallen';
      put(w ? keyOf(w) : '+' + b.id, being, w ? state : '', null, [p.x, p.y, p.z, p.turn], w ?? { focus: 700 }, { act, pace, ago: 'ago' in p ? (p as { ago: number }).ago : 0 });
    }
    // Made in the run, with no body in the place as it was compiled.
    for (const id of [...Object.keys(sim.state.things), ...hands.keys()]) if (!known.has(id)) {
      const f = sim.seen(id, eye[0], eye[1])?.facts ?? sim.state.facts[id] ?? {}, form = String(f['form']?.[0] ?? s.world.text(id, 'form', 'bundle')), plain = FORM.get(form), at = sim.state.things[id] ?? [...place.start, 0]; if (plain?.group === 'body') continue;
      put('+' + id, { id, form, stuff: String(f['stuff']?.[0] ?? s.world.text(id, 'stuff', plain?.stuff ?? 'clay')), at: [at[0], at[1], at[2]], turn: at[3], size: [(plain?.size[0] ?? 0.5) * 1000, (plain?.size[1] ?? 0.5) * 1000, (plain?.size[2] ?? 0.5) * 1000], name: String(f['name']?.[0] ?? s.world.text(id, 'name', '')), focus: 600, m: 'Asserted', names: [], facts: [], params: {} }, String(f['state']?.[0] ?? ''), hands.get(id) ?? null, [at[0], at[1], at[2], at[3]], { focus: 600 });
    }
    const l = slow ? sim.late(s.who) : null, states: Record<Id, string> = {}, all1 = [...stands.values()].filter((x) => isSite(x.w) || !x.key.startsWith('+')); for (const x of stands.values()) if (x.state !== '' && !(isSite(x.w) && x.w.side?.out)) states[x.w.id] = x.state;
    // An account that has its names gives its light, and one that makes room for it on the same spot gives none.
    const outs = all1.filter((x) => isSite(x.w) && x.w.side?.out && x.stands), dark = new Set(all1.filter((x) => isSite(x.w) && !x.w.side?.out && !x.stands && outs.some((o) => o.w.id === x.w.id && Math.hypot(o.x - x.x, o.z - x.z) < 1.5)).map((x) => x.w.id));
    return { stands, hour: sim.hourAt(0), sea: m(seaAt(place.ground, place.dials, sim.state.tick).y), late: l ? { x: m(l.x), y: m(l.y), z: m(l.z), turn: l.turn * STEP, act: l.act, ago: l.ago } : null, place, states, holders: new Set(hands.values()), lit: { outs: outs.map((x) => ({ w: x.w as Site, state: x.state })), dark } };
  }
}
/** Whether what stands in one universe is the same body as in another, as the page has it when it turns the world: a step apart at most. */
export const sameBody = (p: Stand, q: Stand, a: Place, b: Place, mine: boolean): boolean => alike({ w: p.w, state: p.state, held: p.held, at: p.at }, { w: q.w, state: q.state, held: q.held, at: q.at }, a, b) && (p.held !== null || mine || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < (isSite(q.w) ? 0.9 : 1.6));
