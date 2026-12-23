/**
 * Hands: building where you stand. A palette of everything that can stand in a place, each shown by its own painter; a thing that is held over the ground,
 * pale until it is left there; and the dials of the place itself. Nothing is said until it is left, and then it is said in one commit that can be undone.
 */
import { BODIES } from '../splat/bodies.js';
import { makeBrush } from '../splat/brush.js';
import { BUILT } from '../splat/built.js';
import { Cloud, KIND, capture, litCopy, matQ, thinned, unit } from '../splat/cloud.js';
import type { Vec3 } from '../splat/cloud.js';
import { GROWN } from '../splat/grown.js';
import { hangScan, takePlace } from '../splat/paint.js';
import { Refusal } from '../src/bytes.js';
import type { Landed } from '../src/engine.js';
import { tag } from '../src/fixed.js';
import { JOINT, afloat, away, clashes, crowds, dial, fields, floats, heightAt, isHere, landAt, open, outline, toWorld } from '../src/ground.js';
import type { Land } from '../src/ground.js';
import { supposing } from '../src/replay.js';
import { hashOf, weight } from '../src/scans.js';
import { visitorId } from '../src/sim.js';
import { pronounOf } from '../src/view.js';
import type { Being, Hex, Id, Op, Place, RGB, Site, UniverseId, V3, Val } from '../src/types.js';
import { FORM, FORMS, LIMITS, UNFORMED, scanOf } from '../src/vocab.js';
import type { Form } from '../src/vocab.js';
import type { App } from './app.js';
import { landed } from './codexpane.js';
import { plain } from './ui.js';
import type { Child } from './ui.js';
import type { Pointed, WalkPane } from './walk.js';

/** What is to be put down. Only the form has to be given; a kind, a name, measures and any further claims come with it if it has them. */
export interface Draft {
  readonly form: string; readonly kind?: string; readonly stuff?: string; readonly name?: string;
  /** Metres. */
  readonly size?: readonly [number, number, number];
  /** What its painter reads beside its form, and what is said of it beyond where it is: for a scan, both name the file. */
  readonly params?: Readonly<Record<string, Val>>; readonly more?: readonly (readonly [p: string, o: Val])[];
  /** What it is called by whoever holds it, when it has no name and its form is not what one sees: "a scan". And a sentence more about it, for whoever is asked its name. */
  readonly what?: string; readonly means?: string;
  /** Done once it is certain that it will be left here, before anything is said: a file is put away. When that cannot be done nothing is said, and it stays in hand. */
  before?(): Promise<void>;
  /** Further buttons while it is held. What one gives back is changed about the draft, and drawn. */
  readonly tools?: readonly { readonly label: string; readonly title?: string; run(): Partial<Draft> | null | Promise<Partial<Draft> | null> }[];
}
/** A row of the palette that somebody else fills. There is none until somebody does, and nothing says that there might be. */
export interface Slot {
  readonly label: string; readonly about: string;
  /** Chosen in the palette. `at` is the spot that was pointed at, if one was. */
  open(at: V3 | null): void | Promise<void>;
  /** Files let go over the page, at a spot on the ground if they were let go over one. False when they are nothing it knows. */
  drop(files: readonly File[], at: V3 | null): boolean | Promise<boolean>;
}
export interface Hands {
  /** Opens the palette, for a spot or for the ground ahead. */
  build(at?: V3): void;
  /** Takes a thing in hand, to be left somewhere here. */
  hold(d: Draft, at?: V3 | null): void;
  /** Takes in hand something that stands here. */
  move(id: Id): void;
  takeOut(id: Id): void;
  /** The dials and the shape of this place. */
  land(): void;
  slot(s: Slot): void;
  readonly busy: boolean;
  /** Puts back whatever is held, as it was. */
  drop(): void;
}

// ── measures and words ──────────────────────────────────────────────────────────────────

const GRID = 250, NOTCH = 64, ROUND = Math.PI * 2, TURN = ROUND / 1024;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const snap = (v: number): number => Math.round(v / GRID) * GRID;
const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);
const low = (s: string): string => s.replace(/^(The|A|An|Some) (?=\S)/, (w) => w.toLowerCase());
const metres = (mm: number): string => { const v = Math.round(mm / 100) / 10; return `${v} ${v === 1 ? 'metre' : 'metres'}`; };
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);
/** "a house", "an engine", "some reeds". */
const one = (form: string): string => (form === 'person' ? 'somebody' : /^(reeds|flowers|rocks|motes|shelves)$/.test(form) ? `some ${form}` : /^stones$/.test(form) ? 'a ring of stones' : /^[aeiou]/.test(form) ? `an ${form}` : `a ${form}`);
const FACES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const facing = (turn: number): string => FACES[Math.round(turn / 128) % 8] ?? 'north';
const isSite = (w: Site | Being): w is Site => 'stuff' in w;
/** Small enough that somebody might pick it up. */
const LIGHT: ReadonlySet<string> = new Set(['bundle', 'book', 'lantern', 'key', 'jar', 'tool', 'seed']);
/** These are drawn burning until somebody says that they are out. That they burn is said when they are left, so that what is done to them has something to go by. */
const BURNS: ReadonlySet<string> = new Set(['lamp', 'fire', 'lantern']);
const ALIVE: ReadonlySet<string> = new Set(['person', 'beast', 'bird', 'motes']);
/** A rift opens on another universe, and is raised from the Loom, where there is one to choose. */
const GROUPS: readonly (readonly [title: string, forms: readonly Form[]])[] = [
  ['Somebody', FORMS.filter((f) => f.group === 'body')], ['Built', FORMS.filter((f) => f.group === 'built')], ['Growing', FORMS.filter((f) => f.group === 'grown')], ['Small things, and signs', FORMS.filter((f) => f.group === 'sign' && f.name !== 'rift')],
];

const STYLE = `
.palette{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:4px 6px}
.palette button{display:grid;justify-items:center;gap:0;padding:2px 2px 7px;font-size:.875rem;line-height:1.25;text-align:center;border-radius:3px}
.palette button:hover{background:var(--faint)}
.palette canvas{width:80px;height:80px}
.tray{width:min(24rem,100%);margin-bottom:6px;color:#ece6d6}
.tray p{font-size:.9375rem;line-height:1.35;padding:8px 14px 9px;background:#10171de0;border-radius:3px;margin-bottom:5px;text-wrap:pretty}
.tray p[data-stands=no]{color:#ffb59c}.tray p[data-stands=but]{color:#ffd98f}
.tray div{display:flex;flex-wrap:wrap;gap:3px}
.tray button{flex:1 1 auto;min-height:46px;min-width:44px;padding:4px 5px;text-align:center;font-size:.875rem;background:#10171dc4;border-radius:3px;touch-action:none;user-select:none;-webkit-user-select:none}
.tray button:hover{background:#26323be6}.tray button:active{background:#3b4a55e6}
.ring{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.ring path{fill:none;stroke:#ffe2a4;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 2px #0c1218)}
.end{position:absolute;left:0;top:0;width:56px;height:56px;margin:-28px 0 0 -28px;padding:0;border:0;background:none;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}
.end::before{content:'';position:absolute;inset:12px;border-radius:50%;border:2px solid #ffe2a4;background:#10171dc4;box-shadow:0 0 5px #0c1218}
.end svg{position:absolute;inset:0;width:56px;height:56px;fill:none;stroke:#ffe2a4;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.end:active::before,.end.on::before{background:#3b4a55}
.end.past::before{border-style:dashed}
.ring[data-stands=no] path{stroke:#ff8c68}.ring[data-stands=but] path{stroke:#ffc65c;stroke-dasharray:7 5}
.dials .turned{display:grid;grid-template-columns:1fr auto;align-items:baseline;column-gap:12px}
.dials .turned input{grid-column:1/-1;height:36px}
.dials .turned output{color:var(--soft);font-size:.875rem}
.dials .choices{display:flex;flex-wrap:wrap;gap:0 16px}
.dials .choices button{min-height:40px;padding:0;color:var(--soft)}
.dials .choices button[aria-pressed=true]{color:var(--ink);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:.3em}
.dials .tints{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:4px 14px}
.dials .tints label{display:flex;align-items:center;gap:10px;min-height:44px}
.dials input[type=color]{appearance:none;flex:none;width:40px;height:30px;padding:0;border:1px solid var(--soft);border-radius:3px;background:none}
.dials input[type=color]::-webkit-color-swatch-wrapper{padding:0}.dials input[type=color]::-webkit-color-swatch{border:0}
.sheet.shallow{max-height:46%}
@media (max-width:430px){#bar button,#corner button{padding:0 7px}#bar-row{gap:0}}
@media (min-width:700px){.sheet.shallow{max-height:none}}
`;

// ── a small picture of a form, by its own painter ───────────────────────────────────────

const PAINTERS = { ...GROWN, ...BUILT, ...BODIES }, PICTURE = 160;
const LOOK: Vec3 = unit([-0.62, 0.5, -1]), SIDE: Vec3 = unit([LOOK[2], 0, -LOOK[0]]), UP: Vec3 = [LOOK[1] * SIDE[2] - LOOK[2] * SIDE[1], LOOK[2] * SIDE[0] - LOOK[0] * SIDE[2], LOOK[0] * SIDE[1] - LOOK[1] * SIDE[0]];
/** What stands in for a picture until it is painted: how big a thing it is, in what it is made of. */
function blocked(to: CanvasRenderingContext2D, f: Form, c: RGB | undefined): void {
  const wide = Math.max(f.size[0], f.size[2]), k = (PICTURE * 0.62) / Math.max(wide, f.size[1]), w = Math.max(18, wide * k), t = Math.max(18, f.size[1] * k), [r, g, b] = c ?? [120, 116, 108];
  for (let i = 0; i < 5; i++) { to.fillStyle = `rgba(${r},${g},${b},0.16)`; to.beginPath(); to.ellipse(PICTURE / 2 + (i - 2) * w * 0.07, PICTURE * 0.95 - t / 2, w * (0.34 + 0.05 * i), t * (0.56 - 0.03 * i), 0, 0, ROUND); to.fill(); }
}
/** Draws a form as it is painted in the world, splat by splat from the farthest, seen from a little above and to one side. The page has one drawing surface for splats and it is in use, so this is done by hand. */
export function picture(to: CanvasRenderingContext2D, f: Form, stuff: Readonly<Record<string, RGB>>): void {
  const paint = PAINTERS[f.name]; if (!paint) return;
  const cloud = new Cloud(4096), wide = Math.max(f.size[0], f.size[2], f.size[1]); let n = 0;
  const b = makeBrush({ cloud, size: f.size, seed: tag(f.name) & 0x7fffffff, density: (wide > 1.5 ? 0.45 : 1) * clamp(9 / wide, 0.12, 1), sun: [-0.5, 0.8, -0.55], stuff: f.stuff, colours: stuff, params: f.name === 'person' ? { herd: 7 } : {}, state: '', next: () => n++ });
  paint(b); b.done();
  const c = litCopy(thinned(cloud, 1500), { sun: [-0.5, 0.8, -0.55], sunColour: [0.86, 0.8, 0.68], sky: [0.56, 0.6, 0.66], ground: [0.36, 0.33, 0.3] });
  // What somebody carries is painted where the hand is not yet, and is left out.
  drawn(to, c, PICTURE, f.name === 'motes', f.name === 'person' ? b.parts.find((x) => x.name === 'held')?.obj : undefined);
}
/** Draws lit splats into a square picture so many dots wide, all of them in it and standing at its foot. `dark`: they are lights. `less`: one part that is left out. */
function drawn(to: CanvasRenderingContext2D, c: Cloud, wide: number, dark = false, less?: number): void {
  const at: { x: number; y: number; z: number; a: number; b: number; t: number; i: number }[] = []; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < c.n; i++) {
    if (less !== undefined && c.obj[i] === less) continue;
    const p: Vec3 = [c.pos[i * 3] ?? 0, c.pos[i * 3 + 1] ?? 0, c.pos[i * 3 + 2] ?? 0], m = matQ([c.quat[i * 4] ?? 0, c.quat[i * 4 + 1] ?? 0, c.quat[i * 4 + 2] ?? 0, c.quat[i * 4 + 3] ?? 1]), on = (v: Vec3): number => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    let xx = 0, xy = 0, yy = 0;
    for (let k = 0; k < 3; k++) { const s = c.scale[i * 3 + k] ?? 0, u = s * ((m[k] ?? 0) * SIDE[0] + (m[k + 3] ?? 0) * SIDE[1] + (m[k + 6] ?? 0) * SIDE[2]), v = s * ((m[k] ?? 0) * UP[0] + (m[k + 3] ?? 0) * UP[1] + (m[k + 6] ?? 0) * UP[2]); xx += u * u; xy += u * v; yy += v * v; }
    const mid = (xx + yy) / 2, far = Math.hypot((xx - yy) / 2, xy), x = on(SIDE), y = on(UP); at.push({ x, y, z: on(LOOK), a: Math.sqrt(mid + far), b: Math.sqrt(Math.max(mid - far, 1e-7)), t: 0.5 * Math.atan2(2 * xy, xx - yy), i });
    if (c.kind[i] === KIND.GLOW) continue; const r = Math.sqrt(mid + far) * 0.8; x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
  }
  if (x1 <= x0) { x0 = -0.5; x1 = 0.5; y0 = -0.5; y1 = 0.5; }
  const k = (wide * 0.9) / Math.max(x1 - x0, y1 - y0), mx = (x0 + x1) / 2, foot = y0; at.sort((p, q) => p.z - q.z); to.clearRect(0, 0, wide, wide);
  // Lights are seen by the dark about them.
  if (dark) { const g = to.createRadialGradient(wide / 2, wide / 2, 10, wide / 2, wide / 2, wide / 2); g.addColorStop(0, '#141d2b'); g.addColorStop(0.75, '#141d2be6'); g.addColorStop(1, '#141d2b00'); to.fillStyle = g; to.fillRect(0, 0, wide, wide); }
  for (const s of at) {
    const j = s.i * 4, kind = c.kind[s.i], grow = kind === KIND.GLOW ? 0.9 : kind === KIND.GAUSS ? 1.25 : 1.45, alpha = ((c.rgba[j + 3] ?? 0) / 255) * (kind === KIND.GLOW ? (dark && s.a < 0.06 ? 0.9 : 0.16) : kind === KIND.GAUSS ? 0.6 : 0.95); if (alpha < 0.01) continue;
    const px = wide / 2 + (s.x - mx) * k, py = wide * 0.95 - (s.y - foot) * k, ink = `${c.rgba[j] ?? 0},${c.rgba[j + 1] ?? 0},${c.rgba[j + 2] ?? 0}`, r = Math.min(s.a * 2 * k, px, py, wide - px, wide - py);
    // Light fades to nothing before the picture ends, or it would show where that is.
    if (kind === KIND.GLOW && r > 7) { const g = to.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(${ink},${alpha * 1.6})`); g.addColorStop(0.45, `rgba(${ink},${alpha * 0.6})`); g.addColorStop(1, `rgba(${ink},0)`); to.fillStyle = g; to.fillRect(px - r, py - r, 2 * r, 2 * r); continue; }
    if (kind === KIND.GLOW && r <= 0) continue;
    to.fillStyle = `rgba(${ink},${alpha})`; to.beginPath(); const least = dark && kind === KIND.GLOW && s.a < 0.06 ? 1.8 : 0.5;
    to.ellipse(px, py, Math.max(least, s.a * (s.a > 2 * s.b ? 1.3 : 1) * grow * k), Math.max(least, s.b * grow * k), -s.t, 0, ROUND); to.fill();
  }
}

// ── hands ───────────────────────────────────────────────────────────────────────────────

/** Whether it would stand as it is held: yes; yes, but not as one might think; or no, it would be put elsewhere. */
interface Verdict { readonly stands: 'yes' | 'but' | 'no'; readonly says: string; /** Where it is set down instead, mm. */ readonly to?: readonly [x: number, z: number] }
/** What is in hand. Millimetres and 1024ths of a turn. */
interface Load {
  id: Id; form: Form; readonly kind: string; stuff: string; name: string; readonly alive: boolean;
  x: number; z: number; turn: number; size: [number, number, number]; params: Readonly<Record<string, Val>>; more: readonly (readonly [p: string, o: Val])[]; tools: Draft['tools'];
  what: string | undefined; means: string | undefined; before: Draft['before'];
  /** What it was when it was taken up, if it stood here already. */
  readonly was: { readonly x: number; readonly z: number; readonly turn: number; readonly size: V3 } | null;
  readonly place: Id;
}

export function makeHands(app: App, walk: WalkPane): Hands {
  const { ui, plv } = app, { h } = ui, me = visitorId(plv.me.pub);
  document.head.append(h('style', {}, STYLE));
  let slot: Slot | null = null, load: Load | null = null;

  const here = (): Place => { const s = app.session; if (!s) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.'); return s.place; };
  const called = (id: Id): string => { const p = here(), w = p.sites.find((x) => x.id === id) ?? p.beings.find((x) => x.id === id); return low(w && w.name !== '' ? w.name : plv.words(app.u).name(id)); };
  /** Somebody goes by what their world calls them, and anything else is it. `kind`: of what is only held so far. */
  const pronoun = (id: Id, kind = plv.world(app.u).text(id, 'kind')): ReturnType<typeof pronounOf> => (kind === 'person' ? pronounOf(plv.world(app.u), id) : ['it', 'it']);
  /** "Tamsin", "the well", and "somebody" for one with no name of their own. */
  const it = (l: Load): string => (l.name !== '' ? low(l.name) : l.what ?? one(l.form.name));

  // ── the palette ──
  const pictures = new Map<string, HTMLCanvasElement>(), waiting: { readonly el: HTMLElement; readonly paint: () => void }[] = []; let drawing = false;
  /** One picture at a time, so that the sheet is there at once and fills: what is on the screen first. It does not wait for frames, which are slow where drawing is. */
  const paintSome = (): void => { if (drawing) return; drawing = true; const seen = (el: HTMLElement): boolean => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
    let left = performance.now(); const next = (): void => { const until = performance.now() + clamp((performance.now() - left) * 0.5, 16, 120); do { const f = waiting.splice(Math.max(0, waiting.findIndex((x) => seen(x.el))), 1)[0]; if (!f) { drawing = false; return; } f.paint(); } while (performance.now() < until); left = performance.now(); setTimeout(next, 4); }; setTimeout(next, 0); };
  function pictured(f: Form): HTMLCanvasElement {
    const { look } = here(), key = `${f.name}|${(look.stuff[f.stuff] ?? []).join()}`, had = pictures.get(key); if (had) return had;
    const c = h('canvas', { width: PICTURE, height: PICTURE, 'aria-hidden': 'true' }), to = c.getContext('2d'); pictures.set(key, c);
    if (to) { blocked(to, f, look.stuff[f.stuff]); waiting.push({ el: c, paint: () => { picture(to, f, look.stuff); } }); paintSome(); } return c;
  }
  function build(at: V3 | null = null, on: Id | null = null): void {
    here(); if (load) return;
    const find = h('input', { type: 'search', placeholder: 'A mill, a tree, somewhere to sit', 'aria-label': 'Look for something to put down', autocomplete: 'off' }), none = h('p', { class: 'note', hidden: true }, 'Nothing here goes by that word. Put down whatever is nearest to it, and say in its name what it is.');
    const tiles: { readonly el: HTMLElement; readonly words: string }[] = [], parts: HTMLElement[] = [];
    for (const [title, forms] of GROUPS) parts.push(h('section', { class: 'part' }, h('h3', {}, title), h('div', { class: 'palette' }, ...forms.map((f) => {
      const b = h('button', { type: 'button', title: f.about, onclick: () => { sheet.close(); try { hold({ form: f.name }, at); } catch (e) { ui.wrong(e); } } }, pictured(f), h('span', {}, f.name === 'motes' ? 'lights' : f.name === 'stones' ? 'stone ring' : f.name));
      tiles.push({ el: b, words: `${f.name} ${f.about} ${title}`.toLowerCase() }); return b;
    }))));
    find.addEventListener('input', () => {
      const words = find.value.toLowerCase().split(/\s+/).filter((w) => w.length > 0), fits = (t: string): boolean => words.every((w) => t.includes(w) || (w.length > 3 && w.endsWith('s') && t.includes(w.slice(0, -1)))); let any = false;
      for (const t of tiles) { t.el.hidden = !fits(t.words); any ||= !t.el.hidden; }
      for (const p of parts) p.hidden = [...p.querySelectorAll('button')].every((b) => b.hidden); none.hidden = any;
    });
    const taken = on !== null && movable(on) ? on : null, own = slot;
    const sheet = ui.sheet('Build here', [
      find, none, ...parts.slice(0, 1),
      h('div', { class: 'row' }, ...(taken === null ? [] : [ui.button(`Move ${called(taken)}`, () => { sheet.close(); move(taken); })]), own ? ui.button(own.label, () => { sheet.close(); return own.open(at); }, { title: own.about }) : null, ui.button('The land and the light', () => { sheet.close(); land(); }), ui.button('Take this place as splats', () => { takeAway(app, app.u, walk.now()); }, { kind: 'quiet', title: 'A file that splat viewers and other tools open' })),
      ...parts.slice(1),
    ]);
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) find.focus({ preventScroll: true });
  }

  // ── what is in hand ──
  const asBody = (l: Load): Site | Being => {
    const at: V3 = [l.x, footOf(l), l.z], name = l.name;
    return l.alive ? { id: l.id, form: l.form.name, at, turn: l.turn, name, focus: 1000, look: l.params, facts: [], pace: 0 }
      : { id: l.id, form: l.form.name, stuff: l.stuff, at, turn: l.turn, size: l.size, name, focus: 1000, m: 'Hypothetical', names: [], facts: [], params: l.params };
  };
  /** As it would be if it had been left there: what the ground's own checks are asked about. */
  const asLeft = (l: Load): Site => ({ id: l.id, form: l.form.name, stuff: l.stuff, at: [l.x, 0, l.z], turn: l.turn, size: l.size, name: l.name, focus: 1000, m: 'Asserted', names: [], facts: [], params: l.params });
  const landHere = (p: Place): Land => ({ n: p.ground.n, y: p.ground.base, sea: p.ground.sea, rise: p.dials.tide });
  let settledAt: { readonly key: string; readonly y: number } | null = null;
  const keyOf = (l: Load): string => JSON.stringify([l.id, l.x, l.z, l.turn, l.size]);
  /** How high its foot is: as the compiler set it, once it has been asked, and until then the ground under its middle. */
  function footOf(l: Load): number {
    if (settledAt?.key === keyOf(l)) return settledAt.y;
    const p = here(), g = p.ground, land = landHere(p); if (floats(asLeft(l)) && afloat(land, asLeft(l))) return g.sea - Math.min(1000, l.size[1] >> 2);
    // A deck lies level at the height of the higher of the two banks, and clear of the highest tide, whatever is under the middle of it.
    if (l.form.foot === 'deck' && l.form.name !== 'stair') { const o = outline(asLeft(l)), bank = (side: 1 | -1): number => Math.round([-1, 0, 1].reduce((n, k) => n + landAt(land, ...toWorld(o, Math.round((k * o.hw) / 2), side * (o.hd + 700))), 0) / 3), high = Math.max(bank(1), bank(-1)); return g.sea < -100_000 ? high : Math.max(high, g.sea + p.dials.tide + 300); }
    return l.alive || LIGHT.has(l.form.name) ? heightAt(g, l.x, l.z, () => true) : landAt(land, l.x, l.z);
  }

  const tray = h('div', { class: 'tray reads', role: 'group', 'aria-label': 'What you are holding' }), said = h('p', { role: 'status' }), tools = h('div'), ring = ui.svg('svg', { class: 'ring', 'aria-hidden': 'true', style: 'pointer-events:none' }), line = ui.svg('path'); tray.append(said, tools); ring.append(line);
  let verdict: Verdict = { stands: 'yes', says: '' }, asked = 0, checked = '', fingers = false, asking = false, from: { turn: number; size: V3 } = { turn: 0, size: [0, 0, 0] };

  /** What can be told at once, by the same rule the compiler sets things out by. The rest is asked of the compiler as soon as the hand rests. */
  function atOnce(l: Load): Verdict {
    const p = here(), g = p.ground, land = landHere(p), high = g.sea + p.dials.tide, floor = landAt(land, l.x, l.z);
    if (l.alive) return open(g, l.x, l.z, high, () => true) ? { stands: 'yes', says: '' } : { stands: 'but', says: g.sea > -100_000 && floor < high ? floor < g.sea ? 'That is under water.' : 'The tide comes in there.' : `Nobody could stand just there. ${cap(pronoun(l.id, l.kind)[0])} would be put beside it.` };
    const w = asLeft(l), into = p.sites.filter((s) => isHere(s) && s.id !== l.id && crowds(w, s, -JOINT)).map((s) => low(s.name)); if (into.length > 0) return { stands: 'no', says: `It is inside ${listed(into.slice(0, 3))}.` };
    if (g.sea < -100_000 || l.form.foot === 'deck') return { stands: 'yes', says: '' };
    if (floats(w)) return afloat(land, w) ? { stands: 'yes', says: '' } : { stands: 'but', says: floor < high ? 'It would lie aground there but for the top of the tide.' : 'It would lie aground there. It needs deeper water to float.' };
    return floor < g.sea ? { stands: 'but', says: 'It would stand in the water.' } : floor < high ? { stands: 'but', says: 'It would stand in the water at high tide.' } : { stands: 'yes', says: '' };
  }
  /** What it would come to: the whole place compiled again with it in, on a copy of the history. */
  function inFull(l: Load): Verdict {
    const p = here(), then = supposing(plv.store, app.u, opsOf(l), p.id).place, w = l.alive ? then.beings.find((b) => b.id === l.id) : then.sites.find((s) => s.id === l.id && !s.side?.out);
    if (!w) return { stands: 'no', says: 'It would not be there at all: something else is said of it.' };
    const off = Math.hypot(w.at[0] - l.x, w.at[2] - l.z), asWas = settledAt; settledAt = { key: keyOf(l), y: w.at[1] };
    if (!isSite(w)) return off > 600 ? { stands: 'but', says: `Nobody could stand just there. ${cap(pronoun(l.id, l.kind)[0])} would stand ${metres(off)} away.` } : atOnce(l);
    if (off > 20) {
      settledAt = asWas; const near = p.sites.filter((s) => isHere(s) && s.id !== l.id && s.params['mark-of'] === undefined && crowds(asLeft(l), s, 1500)).map((s) => low(s.name)), what = near.length > 0 ? `${cap(listed(near.slice(0, 2)))} ${near.length === 1 ? 'is' : 'are'} in the way.` : '';
      return off > 2000 ? { stands: 'no', says: `There is no room for it there. ${what || `It would be set down ${metres(off)} away.`} Bring it nearer, or make it smaller.` } : { stands: 'but', says: `There is no room for it just there. ${what ? `${what} ` : ''}Leave it, and it is set down ${metres(off)} away.`, to: [w.at[0], w.at[2]] };
    }
    if (w.size[0] < l.size[0] - 5 || w.size[2] < l.size[2] - 5) return { stands: 'no', says: 'There is no room here for anything so large. It would be built smaller.' };
    // Nobody could walk on it, in it or through it if it were any narrower, so it is no narrower.
    if (w.size.some((v, i) => v > (l.size[i] ?? 0) + 5)) { l.size = [...w.size]; settledAt = { key: keyOf(l), y: w.at[1] }; }
    const pushed = p.sites.filter((s) => isHere(s) && s.id !== l.id && s.params['mark-of'] === undefined).filter((s) => { const x = then.sites.find((y) => y.id === s.id && !y.side?.out); return x && Math.hypot(x.at[0] - s.at[0], x.at[2] - s.at[2]) > 20; }).map((s) => low(s.name)); if (pushed.length > 0) return { stands: 'no', says: `It would push ${listed(pushed.slice(0, 3))} aside.` };
    const had = new Set(clashes(p.ground, p.sites, p)), worse = clashes(then.ground, then.sites, then).filter((x) => !had.has(x) && (x.includes(l.id) || x.startsWith('There is no way') || x.startsWith('Nobody'))).map((x) => x.replace(/(\S+) \(\w+\)/g, (_, id: string) => (id === l.id ? 'it' : low(then.sites.find((s) => s.id === id)?.name ?? id))).replace(/(\d+) mm/g, (_, n: string) => metres(Number(n)))).map(cap);
    const now = atOnce(l); return now.stands !== 'yes' ? now : worse[0] !== undefined ? { stands: 'but', says: worse[0] } : then.ground.n > p.ground.n ? { stands: 'but', says: 'The land would have to grow to reach so far.' } : now;
  }
  function judge(l: Load, now: number): void {
    const key = keyOf(l); if (checked === key) return;
    verdict = atOnce(l); checked = key; asked = now; }
  /** Asks the compiler once the hand has rested a moment. It takes a tenth of a second or two, which is not to be spent while a finger moves. */
  function rested(l: Load, now: number): void { if (asked === 0 || fingers || asking || now - asked < 320) return; asked = 0; if (verdict.stands === 'no') return; try { verdict = inFull(l); checked = keyOf(l); } catch (e) { if (!(e instanceof Refusal)) throw e; verdict = { stands: 'no', says: e.message }; } }

  function drawRing(l: Load): void {
    const p = here(), g = p.ground, sea = g.sea, o = outline(asLeft(l)), hw = (o.r || o.hw) + 260, hd = (o.r || o.hd) + 260, out: string[] = [], dot = (x: number, z: number): string => { const y = Math.max(landAt(landHere(p), x, z), sea) + 40, v = app.renderer.project([x / 1000, y / 1000, z / 1000]); return v.shown ? `${v.x.toFixed(1)} ${v.y.toFixed(1)}` : ''; };
    const trace = (pts: readonly string[]): void => { let pen = 'M'; for (const q of pts) if (q === '') pen = 'M'; else { out.push(pen + q); pen = 'L'; } };
    trace(Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * ROUND, c = Math.cos(a), s = Math.sin(a), k = o.r ? 1 : 1 / Math.max(Math.abs(c) ** 4 + Math.abs(s) ** 4, 1e-6) ** 0.25; return dot(...toWorld(o, Math.round(c * k * hw), Math.round(s * k * hd))); }));
    // A small arrow says which way it faces.
    trace([[-260, -hd - 120], [0, -hd - 480], [260, -hd - 120]].map(([x = 0, z = 0]) => dot(...toWorld(o, x, z))));
    const d = out.join(''); if (line.getAttribute('d') !== d) line.setAttribute('d', d);
  }

  /** The way from whoever is building to what they hold, or the way they look when it is right by them. */
  const ahead = (l: Load): { readonly dx: number; readonly dz: number; readonly far: number } => { const s = walk.stance(); if (!s) return { dx: 0, dz: -1, far: 3000 }; const x = l.x - s.at[0], z = l.z - s.at[2], far = Math.hypot(x, z); return far < 400 ? { dx: Math.sin(s.yaw), dz: -Math.cos(s.yaw), far } : { dx: x / far, dz: z / far, far }; };
  const put = (l: Load, x: number, z: number): void => { const half = (here().ground.n * here().ground.cell) / 2 - 1000; l.x = clamp(snap(x), -half, half); l.z = clamp(snap(z), -half, half); };
  const half = (l: Load): number => { const o = outline(asLeft(l)); return o.r || Math.max(o.hw, o.hd); };
  const nudge = (l: Load, dx: number, dz: number): void => { const step = GRID * 1.2, x = l.x, z = l.z; put(l, x + dx * step, z + dz * step); };
  /** Its largest measure goes up or down by a quarter of a metre, or by a twentieth where it is a small thing, and the rest with it. */
  const resize = (l: Load, times: number, was: V3): void => {
    if (l.form.name === 'motes') return;
    const big = Math.max(...was), step = big < 1000 ? 50 : 250, to = clamp(Math.round((big * times) / step) * step, l.alive ? 300 : 200, l.alive ? 5000 : 60_000), k = to / big, all = (v: number): number => clamp(Math.round((v * k) / 10) * 10, 100, 60_000);
    l.size = [all(was[0]), all(was[1]), all(was[2])]; if (l.alive) l.params = { ...l.params, height: l.size[1] / 1000 };
  };
  /** Which of its measures is its length, for what is long by nature: a bridge, a jetty, a wall, a fence. Null for everything else. */
  const longways = (l: Load): 0 | 2 | null => { const [w, , d] = l.form.size; return l.alive || (l.form.foot !== 'deck' && l.form.foot !== 'box') ? null : d >= w * 4 ? 2 : w >= d * 4 ? 0 : null; };
  /** Which way its length runs over the ground, from the middle toward its first end. */
  const along = (l: Load, by: 0 | 2): readonly [number, number] => { const o = outline(asLeft(l)), far = toWorld(o, by === 0 ? 100_000 : 0, by === 2 ? 100_000 : 0); return [(far[0] - o.x) / 100_000, (far[1] - o.z) / 100_000]; };
  /** Where one of its two ends is. */
  const endOf = (l: Load, by: 0 | 2, side: 1 | -1): readonly [number, number] => { const [ux, uz] = along(l, by), r = (side * l.size[by]) / 2; return [l.x + ux * r, l.z + uz * r]; };
  /** Half a metre at a time. No shorter than a quarter of what it is by nature, or than it is wide. */
  const lengths = (l: Load, by: 0 | 2, to: number): number => clamp(Math.round(to / 500) * 500, Math.max(1000, l.form.size[by] * 250, l.form.foot === 'deck' ? Math.ceil(l.size[by === 0 ? 2 : 0] / 500) * 500 : 0), 60_000);
  /** Makes it this long and no wider. The end that is not pulled stays where it is. */
  const lengthen = (l: Load, by: 0 | 2, side: 1 | -1, to: number): void => {
    const [ux, uz] = along(l, by), [hx, hz] = endOf(l, by, side === 1 ? -1 : 1), long = lengths(l, by, to), size: [number, number, number] = [...l.size]; size[by] = long; l.size = size;
    l.x = Math.round(hx + (ux * side * long) / 2); l.z = Math.round(hz + (uz * side * long) / 2);
  };
  /** The end that is farther from whoever builds. */
  const farther = (l: Load, by: 0 | 2): 1 | -1 => { const s = walk.stance(); if (!s) return 1; const far = (side: 1 | -1): number => { const [x, z] = endOf(l, by, side); return Math.hypot(x - s.at[0], z - s.at[2]); }; return far(1) >= far(-1) ? 1 : -1; };
  const stretch = (l: Load, by: 1 | -1): void => { const way = longways(l); if (way !== null) lengthen(l, way, farther(l, way), l.size[way] + by * 1000); };
  const grow = (l: Load, by: 1 | -1): void => { const big = Math.max(...l.size), step = big < 1000 ? 50 : big < 6000 ? 250 : 500; resize(l, (big + by * step) / big, l.size); };

  /** Pressed and held it goes on doing it. */
  const again = (label: string, title: string, act: () => void): HTMLButtonElement => {
    const b = h('button', { type: 'button', title }, label); let timer = 0; const stop = (): void => { clearTimeout(timer); timer = 0; fingers = false; };
    b.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); fingers = true; act(); const on = (): void => { act(); timer = window.setTimeout(on, 110); }; timer = window.setTimeout(on, 420); });
    for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, stop);
    // A key that presses a button sends no pointer.
    b.addEventListener('click', (e) => { if (e.detail === 0) act(); }); return b;
  };
  /** A ring at each end of a long thing, to pull it by. */
  const ends = ([1, -1] as const).map((side) => {
    const el = h('button', { type: 'button', class: 'end', hidden: true, 'aria-label': 'Pull this end', title: 'Pull this end to make it longer or shorter ([ and ])' }), mark = ui.svg('svg', { viewBox: '-28 -28 56 56', 'aria-hidden': 'true' }), arrow = ui.svg('path', { d: 'M-3 -6 -9 0 -3 6M3 -6 9 0 3 6' }); mark.append(arrow); el.append(mark);
    let held: { readonly id: number; readonly by: number } | null = null;
    /** How far along its length, from the end that stays, a spot of the picture lies. */
    const reach = (l: Load, by: 0 | 2, e: PointerEvent): number | null => { const r = walk.el.getBoundingClientRect(), to = walk.under(e.clientX - r.left, e.clientY - r.top); if (!to) return null; const [ux, uz] = along(l, by), [x, z] = endOf(l, by, side === 1 ? -1 : 1); return ((to[0] - x) * ux + (to[1] - z) * uz) * side; };
    el.addEventListener('pointerdown', (e) => { const l = load, by = l && longways(l); if (e.button !== 0 || !l || by === null) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); const at = reach(l, by, e); held = { id: e.pointerId, by: at === null ? 0 : l.size[by] - at }; fingers = true; el.classList.add('on'); });
    el.addEventListener('pointermove', (e) => { const l = load, by = l && longways(l); if (held?.id !== e.pointerId || !l || by === null) return; const at = reach(l, by, e); if (at !== null) lengthen(l, by, side, at + held.by); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, () => { held = null; fingers = false; el.classList.remove('on'); });
    return { el, side, arrow, get held() { return held !== null; } };
  });
  /** A spot of the ground, or of the water over it, metres: `x` and `z` mm. */
  const onLand = (x: number, z: number): Vec3 => { const land = landHere(here()); return [x / 1000, (Math.max(landAt(land, x, z), land.sea) + 40) / 1000, z / 1000]; };
  /**
   * Puts the rings on the ground, or the water, where the ends are, as the picture stands now: there a finger is over what it points at. Where an end is out of the
   * picture, or under the tools, its ring waits on the thing's own line where that leaves the picture, and pulls the end from there. True when either can be taken hold of.
   */
  function drawEnds(l: Load): boolean {
    const by = longways(l), { left, top, right, bottom } = walk.room(), [ux, uz] = by === null ? [0, 0] : along(l, by), long = by === null ? 0 : l.size[by] / 2;
    const on = (k: number): { readonly x: number; readonly y: number } | null => { const v = app.renderer.project(onLand(l.x + ux * long * k, l.z + uz * long * k)); return v.shown && v.x > left + 16 && v.x < right - 16 && v.y > top + 16 && v.y < bottom - 16 ? v : null; };
    const from = app.renderer.project(onLand(l.x, l.z)); let first: readonly [number, number] | null = null, any = false;
    for (const e of ends) {
      let v = by === null ? null : on(e.side), k = 1; const past = v === null;
      if (past && by !== null) { for (let n = 15; n > -11 && !v; n--) { k = n / 16; v = on(e.side * k); } if (v) for (let step = 1 / 32; step > 0.004; step /= 2) { const w = on(e.side * (k + step)); if (w) { v = w; k += step; } } }
      e.el.hidden = v === null && !e.held; if (v === null) continue; any = true; e.el.classList.toggle('past', past);
      // Seen from one end the two rings would lie on each other, and only one of them could be taken hold of.
      let { x, y } = v; if (first === null) first = [x, y]; else { const near = 50 - Math.hypot(x - first[0], y - first[1]); if (near > 0) { if (y >= first[1] ? y + near < bottom - 16 : y - near < top + 16) y += near; else y -= near; } x = clamp(x, left + 16, right - 16); }
      const to = on(e.side * (k - 0.1)) ?? from, dx = v.x - to.x, dy = v.y - to.y;
      e.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (Math.hypot(dx, dy) > 0.5) e.arrow.setAttribute('transform', `rotate(${((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(0)})`);
    }
    return any;
  }
  /** What is said of what is in hand, and the button that leaves it. */
  function tell(l: Load, pulls: boolean): void {
    const words = plain(verdict.says || `${facing(l.turn) === 'north' ? 'Facing north' : `Facing ${facing(l.turn)}`}, ${l.alive ? `${l.size[1] / 1000} metres tall` : l.size.map((v) => Math.round(v / 10) / 100).join(' by ') + ' metres'}.`);
    if (said.textContent !== words) said.textContent = words; if (said.dataset['stands'] !== verdict.stands) { said.dataset['stands'] = verdict.stands; ring.setAttribute('data-stands', verdict.stands); }
    const them = l.alive ? pronoun(l.id, l.kind)[1] : 'it', held = `${cap(it(l))}, ${l.was ? 'taken up' : 'not here yet'}.`, long = longways(l) !== null, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
    ui.now({ text: mouse ? `${held} Drag ${them}, or move ${them} with the arrow keys; R turns ${them}, ${pulls ? 'and either end pulls out longer' : long ? `and [ and ] make ${them} shorter and longer` : `+ and - size ${them}`}.` : `${held} Drag ${them} where you want it${pulls ? ', and pull either end to make it longer' : long ? '; Longer and Shorter are below' : `; two fingers turn and size ${them}`}.` });
    ui.offer({ label: `Leave ${them} here`, ...(verdict.stands === 'no' ? { note: verdict.says } : {}), ready: verdict.stands !== 'no', run: () => leave(l), more: { label: 'Not now', run: drop } });
  }
  function take(l: Load): void {
    load = l; verdict = { stands: 'yes', says: '' }; checked = ''; settledAt = null; fingers = false; const mine = (f: () => void) => (): void => { if (load === l) f(); };
    const drawTools = (): void => tools.replaceChildren(...[
      again('Turn', 'A sixteenth of the way round (R, and Shift with R the other way)', mine(() => { l.turn = (Math.round(l.turn / NOTCH) * NOTCH + NOTCH) & 1023; })),
      ...(longways(l) === null ? [] : [again('Shorter', 'A metre shorter, and as wide as it was ([)', mine(() => stretch(l, -1))), again('Longer', 'A metre longer at the far end, and no wider (])', mine(() => stretch(l, 1)))]),
      ...(l.form.name === 'motes' ? [] : [again('Smaller', 'A little smaller (-)', mine(() => grow(l, -1))), again('Bigger', 'A little bigger (+)', mine(() => grow(l, 1)))]),
      again('Nearer', 'Toward you (arrow keys move it every way)', mine(() => { const a = ahead(l); if (a.far > half(l) + 900) nudge(l, -a.dx, -a.dz); })), again('Farther', 'Away from you (arrow keys move it every way)', mine(() => { const a = ahead(l); nudge(l, a.dx, a.dz); })),
      ...(l.was || l.tools ? [] : [again('Another', 'Another of the same kind: no two are alike', mine(() => { l.id = newId(l.form.name); }))]),
      ...(l.tools ?? []).map((t) => { const b = h('button', { type: 'button', title: t.title }, t.label); b.addEventListener('click', () => { void (async () => { const d = await t.run(); if (d && load === l) { alter(l, d); drawTools(); } })().catch(ui.wrong); }); return b; }),
    ]);
    drawTools(); document.getElementById('offer')?.prepend(tray); walk.el.append(ring, ...ends.map((e) => e.el));
    walk.lend({
      what: () => asBody(l), lifted: l.was ? l.id : null,
      grasp() { fingers = true; from = { turn: l.turn, size: l.size }; }, rest() { fingers = false; },
      drag(x, z) { put(l, x, z); }, twist(turn, times) { l.turn = (Math.round((from.turn + turn) / NOTCH) * NOTCH) & 1023; const by = longways(l); if (by === null) resize(l, times, from.size); else l.size = l.size.map((v, i) => (i === by ? lengths(l, by, (from.size[by] ?? v) * times) : v)) as [number, number, number]; },
      key(code, shift) {
        const yaw = walk.stance()?.yaw ?? 0, to = ({ ArrowUp: [Math.sin(yaw), -Math.cos(yaw)], ArrowDown: [-Math.sin(yaw), Math.cos(yaw)], ArrowLeft: [-Math.cos(yaw), -Math.sin(yaw)], ArrowRight: [Math.cos(yaw), Math.sin(yaw)] } as Readonly<Record<string, readonly [number, number]>>)[code];
        if (to) nudge(l, to[0], to[1]); else if (code === 'KeyR') l.turn = (Math.round(l.turn / NOTCH) * NOTCH + (shift ? -NOTCH : NOTCH)) & 1023; else if (code === 'Equal' || code === 'NumpadAdd') grow(l, 1); else if (code === 'Minus' || code === 'NumpadSubtract') grow(l, -1); else if (longways(l) !== null && (code === 'BracketRight' || code === 'BracketLeft')) stretch(l, code === 'BracketRight' ? 1 : -1); else if (code === 'Escape') drop(); else return false;
        return true;
      },
      frame(now) {
        if (app.session?.place.id !== l.place) { drop(); return; }
        judge(l, now); rested(l, now); drawRing(l); tell(l, drawEnds(l));
      },
    });
  }
  const alter = (l: Load, d: Partial<Draft>): void => {
    if (d.form !== undefined) { l.form = FORM.get(d.form) ?? UNFORMED; } if (d.stuff !== undefined) l.stuff = d.stuff; if (d.name !== undefined) l.name = d.name; if (d.size) l.size = d.size.map((v) => Math.round(v * 1000)) as [number, number, number];
    if (d.params) l.params = d.params; if (d.more) l.more = d.more; if (d.tools) l.tools = d.tools; if (d.before) l.before = d.before; if (d.what !== undefined) l.what = d.what; if (d.means !== undefined) l.means = d.means; checked = ''; settledAt = null;
  };
  function drop(): void { load = null; tray.remove(); ring.remove(); for (const e of ends) { e.el.hidden = true; e.el.remove(); } walk.lend(null); }

  /** An id of its own from the start, since a thing's own look comes from its id: what is held is what will stand there. */
  const newId = (form: string): Id => { const view = plv.view(app.u); for (;;) { const id = `${form}~${[...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, '0')).join('')}`; if (view.of(id).length === 0) return id; } };
  function hold(d: Draft, at: V3 | null = null): void {
    const p = here(), s = walk.stance(), form = FORM.get(d.form) ?? UNFORMED; if (!s) return; if (load) drop();
    const size = (d.size ?? form.size).map((v) => Math.round(v * 1000)) as [number, number, number], alive = ALIVE.has(form.name);
    const l: Load = { id: newId(form.name), form, kind: d.kind ?? (form.name === 'person' ? 'person' : alive ? 'creature' : LIGHT.has(form.name) ? 'thing' : 'site'), stuff: d.stuff ?? form.stuff, name: d.name ?? '', alive, x: 0, z: 0, turn: 0, size, params: d.params ?? {}, more: d.more ?? (BURNS.has(form.name) ? [['state', 'lit']] : []), tools: d.tools, what: d.what, means: d.means ?? (BURNS.has(form.name) ? 'It is lit.' : undefined), before: d.before, was: null, place: p.id };
    // The tools are up before it is given a spot, for they cover part of the picture, and it is to be seen in the rest.
    put(l, s.at[0], s.at[2]); take(l); tell(l, longways(l) !== null); setDown(l, s, at); checked = ''; settledAt = null;
  }
  /**
   * Finds a new thing its first spot: where it was pointed out, or else ahead of whoever builds. It is never on top of them and never behind the eye, both ends of a
   * long thing are in the picture as soon as any spot allows it, and where it would stand comes before where it would not.
   */
  function setDown(l: Load, s: { readonly at: V3; readonly yaw: number }, at: V3 | null): void {
    const big = half(l), by = longways(l), see = walk.settled(), far = Math.max(big * 1.5 + 2000, 3000), face = (x: number, z: number): number => Math.atan2(s.at[0] - x, z - s.at[2]);
    interface Try { readonly x: number; readonly z: number; /** Which way its front is. */ readonly turn: number; /** How far it is from what was asked for, metres or as good as. */ readonly cost: number }
    const all: Try[] = [], gap = at ? Math.hypot(at[0] - s.at[0], at[2] - s.at[2]) : 0, to = (x: number, z: number, cost: number, turns: readonly number[] = by === null ? [0] : [0, 0.8, -0.8, Math.PI / 2]): void => { for (const t of turns) all.push({ x, z, turn: face(x, z) + t, cost: cost + (t === 0 ? 0 : 3) }); };
    const toward = at && gap > 1 ? clamp(((Math.atan2(at[0] - s.at[0], s.at[2] - at[2]) - s.yaw + ROUND * 1.5) % ROUND) - Math.PI, -0.5, 0.5) : 0, yaw = s.yaw + toward + (!at && big < 1000 ? 0.4 : 0);
    if (at) {
      if (gap > big + 900 || by !== null) to(at[0], at[2], 0);
      // It may also begin at the spot, and run on from there the way one looks.
      if (by !== null) for (const a of [0, 0.4, -0.4, 0.8, -0.8]) { const w = s.yaw + a; all.push({ x: at[0] + Math.sin(w) * big, z: at[2] - Math.cos(w) * big, turn: w + (by === 0 ? Math.PI / 2 : Math.PI), cost: 1.5 + Math.abs(a) }); }
    }
    for (let n = 0; n < 14; n++) for (const a of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) to(s.at[0] + Math.sin(yaw + a) * (far + n * 1000), s.at[2] - Math.cos(yaw + a) * (far + n * 1000), (at ? 6 : 0) + n * 0.7 + Math.abs(a) * 3);
    const lay = (t: Try): void => { put(l, t.x, t.z); l.turn = (Math.round(t.turn / TURN / NOTCH) * NOTCH + 4096) & 1023; };
    /** Whether all of it that matters is in the picture, and its ends far enough from each other for a finger each. */
    const seen = (): boolean => {
      if (away(outline(asLeft(l)), s.at[0], s.at[2]) < 700) return false; if (!see) return true; if (!see([l.x / 1000, (footOf(l) + l.size[1] * 0.5) / 1000, l.z / 1000], true)) return false; if (by === null) return true;
      const [a, b] = ([1, -1] as const).map((side) => { const p = see(onLand(...endOf(l, by, side))); return p && p[0] > walk.room().left + 18 && p[0] < walk.room().right - 18 && p[1] < walk.room().bottom - 18 ? p : null; }); return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 44;
    };
    all.sort((p, q) => p.cost - q.cost); let best: Try | null = null, least = Infinity, full = 3;
    for (const t of all) {
      if (t.cost >= least) break; lay(t); if (!seen()) continue; const { stands } = atOnce(l); if (stands === 'no') continue;
      // What only the whole place can tell, that there is no room for it, is asked of the few best.
      if (full > 0 && l.form.foot === 'deck') { full--; let v: Verdict; try { v = inFull(l); } catch (e) { if (!(e instanceof Refusal)) throw e; v = { stands: 'no', says: '' }; } if (v.stands === 'no' || v.to) continue; }
      const cost = t.cost + (stands === 'but' ? 6 : 0); if (cost < least) { least = cost; best = t; }
    }
    // Nowhere is it all in the picture: the spot then that shows its middle best, or whatever stands.
    if (!best) for (const t of all) {
      lay(t); if (away(outline(asLeft(l)), s.at[0], s.at[2]) < 700) continue; const { left, right } = walk.room(), v = see?.([l.x / 1000, (footOf(l) + l.size[1] * 0.5) / 1000, l.z / 1000], true), { stands } = atOnce(l); if (stands === 'no') continue;
      const cost = t.cost + (stands === 'but' ? 6 : 0) + (v ? (Math.abs(v[0] - (left + right) / 2) / Math.max(1, right - left)) * 24 : 60); if (cost < least) { least = cost; best = t; }
    }
    lay(best ?? all[0]!);
  }

  // ── saying it ──
  const within = (p: Place): Val => ({ ref: p.id }), at2 = (l: Load): Val => [l.x / 1000, l.z / 1000], degrees = (l: Load): number => (l.turn * 360) / 1024, inMetres = (v: V3): Val => v.map((x) => x / 1000);
  // A scan is claimed by itself, and is no part of how somebody looks.
  const sized = (l: Load): readonly [string, Val] | null => (!l.alive ? ['size', inMetres(l.size)] : typeof l.params['height'] === 'number' ? [l.kind === 'person' ? 'wears' : 'look', Object.fromEntries(Object.entries(l.params).filter(([k]) => k !== 'scan'))] : null);
  /** The claims of something new. */
  const claims = (l: Load, name: string): (readonly [string, Val])[] => {
    const by = sized(l), all: (readonly [string, Val])[] = [['kind', l.kind], ['name', name], ...(l.form.name === 'person' ? [] : [['form', l.form.name] as const]), ...(l.stuff === l.form.stuff ? [] : [['stuff', l.stuff] as const]), ['within', within(here())], ['at', at2(l)], ['turn', degrees(l)], ...(by ? [by] : []), ...l.more];
    return all;
  };
  /** What is different about something that was here already. */
  const changes = (l: Load): (readonly [string, Val])[] => {
    const w = l.was, by = sized(l); if (!w) return [];
    return [...(w.x === l.x && w.z === l.z ? [] : [['at', at2(l)] as const]), ...(w.turn === l.turn ? [] : [['turn', degrees(l)] as const]), ...(by === null || w.size.every((v, i) => v === l.size[i]) ? [] : [by])];
  };
  const rivals = (id: Id, p: string, place: Id): string[] => [...new Set(plv.view(app.u).of(id, p).filter((f) => f.m === 'Asserted' && (f.in === undefined || f.in === place)).flatMap((f) => f.dots))].slice(0, 512);
  const opsOf = (l: Load): Op[] => (l.was ? changes(l).map(([p, o]): Op => { const over = rivals(l.id, p, l.place); return { op: 'say', s: l.id, p, o, ...(over.length > 0 ? { over } : {}) }; }) : claims(l, cap(it(l))).map(([p, o]): Op => ({ op: 'say', s: l.id, p, o })));
  const spot = (l: Load): string => { const f = (v: number, a: string, b: string): string => (Math.abs(v) < 125 ? '' : `${metres(Math.abs(v))} ${v > 0 ? a : b}`), x = f(l.x, 'east', 'west'), z = f(l.z, 'south', 'north'), both = [x, z].filter((v) => v !== ''); return both.length === 0 ? 'in the middle' : `${both.join(' and ')} of the middle`; };

  async function leave(l: Load): Promise<void> {
    if (load !== l) return;
    // It is asked now if it has not been yet: what lands is what was seen.
    if (asked !== 0) { asked = 0; fingers = false; if (verdict.stands !== 'no') { verdict = inFull(l); checked = keyOf(l); } }
    // It goes where it was said that it would, and is looked at there once more before anything is asked.
    if (verdict.to) { [l.x, l.z] = verdict.to; verdict = inFull(l); checked = keyOf(l); if (verdict.to) verdict = { stands: 'no', says: 'There is no room for it there.' }; }
    if (verdict.stands === 'no') throw new Refusal('no-room', verdict.says, 'Move it a little, or make it smaller.');
    if (l.was) {
      const all = changes(l), name = cap(called(l.id)); drop(); if (all.length === 0) { ui.tell(`${name} is as it was.`); return; }
      landed(app, plv.rewrite(app.u, all.map(([p, o]) => ({ s: l.id, p, o })), l.place, { note: `${name}: ${all.some(([p]) => p === 'at') ? 'moved' : all.some(([p]) => p === 'turn') ? 'turned' : 'made another size'}.` }), `${name} ${all.some(([p]) => p === 'at') ? 'stands here now' : all.some(([p]) => p === 'turn') ? 'is turned' : 'is another size'}.`); return;
    }
    const what = l.what ?? one(l.form.name), plain = cap(l.name || what), light = l.kind === 'thing', p = here();
    asking = true; let got: Record<string, string> | null;
    try {
      got = await ui.ask(l.kind === 'person' ? 'Who is it?' : 'What is it called?', [
        { id: 'name', label: l.kind === 'person' ? 'Their name' : 'Its name', ...(l.name ? { value: l.name } : {}), hint: `You may leave this empty, and it is ${low(plain)}.` },
        ...(light ? [{ id: 'light', label: 'Can one person carry it off?', value: 'yes', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No, it stays' }] }] : []),
      ], `Leave ${l.alive ? pronoun(l.id, l.kind)[1] : 'it'} here`, `This is said, under your name: ${l.alive ? pronoun(l.id, l.kind)[0] : 'it'} ${l.alive && pronoun(l.id, l.kind)[0] === 'they' ? 'are' : 'is'} ${what} in ${low(p.name)}, ${spot(l)}, facing ${facing(l.turn)}${l.alive ? '' : `, ${l.size.map((v) => Math.round(v / 10) / 100).join(' by ')} metres`}.${l.means ? ` ${l.means}` : ''}`, `${app.u} put ${what}`);
    } finally { asking = false; }
    if (!got || load !== l) return;
    if (l.before) { await l.before(); if (load !== l) return; }
    const name = got['name'] || plain, all = [...claims(l, name), ...(got['light'] === 'yes' ? [['carried', true] as const] : [])]; drop();
    landed(app, plv.say(app.u, all.map(([q, o]): Op => ({ op: 'say', s: l.id, p: q, o })), { note: `Put down in ${p.name}: ${low(name)}.` }), app.along ? `${name} stands in a copy of this world that is your own. You will see it there when your walk together is over.` : l.kind === 'person' || p.dials.firm === 0 ? `${name} is here now.` : `${name} is here, and only just. It needs ${p.dials.firm === 1 ? 'a name' : `${p.dials.firm} names`}. Stand behind it, or ask somebody to.`);
    if (l.kind !== 'person') walk.made(l.id);
  }

  // ── what stands here already ──
  /** Whether a thing can be taken in hand: it is said to be here, by somebody, and by nobody to be otherwise. */
  function movable(id: Id): boolean {
    const s = app.session; if (!s || id === s.who || id === me || s.sim.cast.some((c) => c.who === id && c.driver !== 'rule') || plv.view(app.u).of(id).length === 0) return false;
    const w = s.place.sites.find((x) => x.id === id); return w ? w.m === 'Asserted' && (w.side === undefined || w.side.of === 1) && w.params['mark-of'] === undefined && w.params['carried-by'] === undefined && !s.sim.state.beings.some((b) => b.carries.includes(id)) : s.place.beings.some((x) => x.id === id);
  }
  function move(id: Id): void {
    const p = here(), w = p.sites.find((x) => x.id === id && !x.side?.out) ?? p.beings.find((x) => x.id === id); if (!w || !movable(id)) throw new Refusal('not-movable', 'That cannot be moved from here.', 'Look at its card for what can be done with it.');
    if (load) drop(); ui.closeSheet();
    const form = FORM.get(w.form) ?? UNFORMED, live = app.session?.sim.state, b = live?.beings.find((x) => x.id === id), t = live?.things[id], at = b ? [b.x, b.z] as const : t ? [t[0], t[2]] as const : [w.at[0], w.at[2]] as const, own = isSite(w) ? w.params : w.look, tall = own['height'];
    const size: [number, number, number] = isSite(w) ? [...w.size] : [form.size[0] * 1000, Math.round((typeof tall === 'number' ? tall : form.size[1]) * 1000), form.size[2] * 1000];
    take({ id, form, kind: plv.world(app.u).text(id, 'kind', 'site'), stuff: isSite(w) ? w.stuff : form.stuff, name: w.name, alive: !isSite(w), x: at[0], z: at[1], turn: b?.turn ?? w.turn, size, params: own, more: [], tools: undefined, what: undefined, means: undefined, before: undefined, was: { x: at[0], z: at[1], turn: b?.turn ?? w.turn, size: [...size] }, place: p.id });
  }
  function takeOut(id: Id): void {
    if (!movable(id)) throw new Refusal('not-movable', 'That cannot be taken out from here.', 'Look at its card for what can be done with it.');
    const { u } = app, p = here(), name = cap(called(id)), view = plv.view(u), facts = view.of(id), others = [...new Set(facts.flatMap((f) => f.who))].filter((k) => k !== plv.me.pub).map((k) => plv.who(k).name), inside = [...new Set(view.to(id).filter((f) => f.p === 'within' && f.m === 'Asserted').map((f) => f.s))], people = plv.world(u).text(id, 'kind') === 'person', [he, them] = pronoun(id);
    // Whoever tells of themselves is not named among the others who do.
    const rest = others.filter((x) => cap(low(x)) !== name), alone = others.length === 0, home = facts.filter((f) => f.p === 'within' && f.m === 'Asserted');
    const go = (): void => {
      sheet.close(); if (app.u !== u) throw new Refusal('moved-on', 'You are in another universe now.', 'Open its card again.');
      if (alone) {
        const first: Landed | null = inside.length > 0 ? plv.rewrite(u, inside.map((s) => ({ s, p: 'within', o: within(p) })), p.id, { note: `What was in ${low(name)} stands in ${p.name}.` }) : null, r = plv.unsay(u, { entity: id }, { note: `Taken out: ${low(name)}.` });
        landed(app, first?.forked ? { ...r, u: first.u, forked: true } : r, `${name} ${people ? 'is not here any more' : 'is taken out'}.`, [first?.commit, r.commit].flatMap((c) => (c ? [c] : []))); return;
      }
      const f = home[0] ?? facts.find((x) => x.p === 'kind' && x.m === 'Asserted'); if (!f) throw new Refusal('not-said', `Nobody has said where ${low(name)} is.`, 'Look at its card for what is said.');
      landed(app, plv.rewrite(u, [{ s: id, p: f.p, o: f.o, m: 'Counterfactual' }], p.id, { note: `Denied: that ${low(name)} is in ${p.name}.` }), `You have denied that ${low(name)} is here. What is left is a ghost.`);
    };
    const sheet = ui.sheet(`Take out ${low(name)}?`, alone ? [
      h('p', { class: 'says' }, `Nobody but you has said anything of ${them}, so all of it is taken back. The history keeps that it was so.`),
      inside.length > 0 ? h('p', { class: 'note' }, `${cap(listed(inside.slice(0, 4).map((x) => low(plv.words(u).name(x)))))} ${inside.length === 1 ? 'was in it and stays' : 'were in it and stay'} here.`) : null,
    ] : [
      h('p', { class: 'says' }, `${listed(rest.length > 3 ? [...rest.slice(0, 3), 'others'] : rest.length > 0 ? rest : [name])} ${rest.length > 1 ? 'have' : 'has'} said things of ${rest.length > 0 ? them : them === 'them' ? 'themselves' : `${them}self`} too, and nobody else can take those back.`),
      h('p', { class: 'note' }, `You can deny that ${he} ${he === 'they' ? 'are' : 'is'} here. Then nobody can touch ${them}, and a ghost is left standing, which others may still see as it was.`),
    ], { foot: [ui.button(alone ? `Take ${them} out` : 'Say it is not so', go, { kind: 'main' }), ui.button('Leave it be', () => sheet.close(), { kind: 'quiet' })] });
  }

  // ── the land ──
  const RELIEFS = ['plain', 'island', 'valley', 'ridge', 'bowl', 'shelf', 'terraces'], GROUNDS = ['grass', 'sand', 'stone', 'ash', 'snow', 'peat', 'tile', 'salt'], WEATHERS = ['clear', 'mist', 'rain', 'ash', 'snow', 'embers'];
  const TINTS: readonly (readonly [key: string, label: string, of: (p: Place) => RGB])[] = [['sun', 'Sunlight', (p) => p.look.sun], ['high', 'Sky above', (p) => p.look.skyHigh], ['low', 'Sky below', (p) => p.look.skyLow], ['shade', 'Shade', (p) => p.look.shade], ['fog', 'Distance', (p) => p.look.fog], ['water', 'Water', (p) => p.look.water], ['glow', 'Lamplight', (p) => p.look.glow]];
  function land(): void {
    const p0 = here(), id = p0.id, w = (): ReturnType<typeof plv.world> => plv.world(app.u), num = (q: string, otherwise: number): number => { const v = dial(w(), id, q); return typeof v === 'number' ? v : otherwise; }, map = (q: string): Readonly<Record<string, Val>> => fields(dial(w(), id, q));
    const relief = (): { readonly kind: string; readonly high: number; readonly rough: number } => { const v = dial(w(), id, 'relief'), f = fields(v), kind = typeof f['kind'] === 'string' ? f['kind'] : typeof v === 'string' ? v : 'plain'; return { kind, high: typeof f['high'] === 'number' ? f['high'] : ({ island: 6, valley: 8, ridge: 7, bowl: 6, shelf: 5, terraces: 8 } as Readonly<Record<string, number>>)[kind] ?? 1, rough: typeof f['rough'] === 'number' ? f['rough'] : 0.3 }; };
    const sync: (() => void)[] = []; let seen = '';
    const say = (p: string, o: Val, what: string): void => { if (app.session?.place.id !== id) { sheet.close(); return; } landed(app, plv.rewrite(app.u, [{ s: id, p, o }], id, { note: `${here().name}: ${what}.` }), `${cap(what)}.`); refresh(); };
    const refresh = (): void => { seen = plv.view(app.u).hash; for (const f of sync) f(); };
    const slider = (label: string, o: { readonly min: number; readonly max: number; readonly step: number; now(): number; tell(v: number): string; set(v: number): void }): HTMLElement => {
      const i = h('input', { type: 'range', min: o.min, max: o.max, step: o.step, 'aria-label': label }), out = h('output'), show = (): void => { out.textContent = o.tell(Number(i.value)); i.setAttribute('aria-valuetext', out.textContent ?? ''); };
      const read = (): void => { if (document.activeElement === i && i.matches(':active')) return; i.value = String(o.now()); show(); };
      i.addEventListener('input', show); i.addEventListener('change', () => { try { o.set(Number(i.value)); } catch (e) { ui.wrong(e); read(); } }); sync.push(read); return h('div', { class: 'turned' }, h('span', {}, label), out, i);
    };
    const choices = (label: string, of: readonly string[], now: () => string, set: (v: string) => void): HTMLElement => {
      const bs = of.map((v) => h('button', { type: 'button', onclick: () => { try { if (now() !== v) set(v); } catch (e) { ui.wrong(e); } } }, cap(v))); sync.push(() => { bs.forEach((b, i) => b.setAttribute('aria-pressed', String(of[i] === now()))); }); return h('div', { class: 'choices', role: 'group', 'aria-label': label }, ...bs);
    };
    const m1 = (v: number): string => `${v} m`, part = (title: string, open1: boolean, ...body: Child[]): HTMLElement => h('details', { class: 'part', open: open1 }, h('summary', {}, title), ...body);
    const seaSaid = (): boolean => typeof w().get(id, 'sea') === 'number', wet = (): boolean => here().ground.sea > -100_000;
    const noSea = h('button', { type: 'button' }), seaRow = slider('Where the water stands', { min: -8, max: 8, step: 0.25, now: () => (wet() ? here().ground.sea / 1000 : 0), tell: (v) => (v === 0 ? 'at 0 m' : `${Math.abs(v)} m ${v > 0 ? 'higher' : 'lower'}`), set: (v) => say('sea', v, `the sea stands at ${v} metres`) });
    const tideRow = slider('How far the tide rises', { min: 0, max: 6, step: 0.25, now: () => here().dials.tide / 1000, tell: (v) => (v === 0 ? 'no tide' : m1(v)), set: (v) => say('tide', { ...map('tide'), rise: v }, v === 0 ? 'there is no tide' : `the tide rises ${v} metres`) });
    const tideTime = slider('How long a tide takes', { min: 40, max: 900, step: 20, now: () => here().dials.tidePeriod / 20, tell: (v) => `${v} seconds`, set: (v) => say('tide', { ...map('tide'), seconds: v }, `a tide takes ${v} seconds`) });
    noSea.addEventListener('click', () => { try {
      if (!wet()) { say('sea', 0, 'there is a sea'); return; }
      const f = plv.view(app.u).of(id, 'sea').find((x) => x.m === 'Asserted'); if (!f) return; landed(app, plv.unsay(app.u, { fact: f.k }, { note: `${here().name}: there is no sea.` }), 'The sea is gone.'); refresh();
    } catch (e) { ui.wrong(e); } });
    noSea.className = 'btn quiet'; sync.push(() => { const on = wet(); noSea.replaceChildren(h('span', {}, on ? 'Take the sea away' : 'Let there be a sea')); noSea.hidden = on && !seaSaid(); for (const e of [seaRow, tideRow, tideTime]) e.hidden = !on; });
    /** The hour the place opens at is what is said. What is turned is the hour it is now, so that the sky goes where the hand puts it. */
    const hourNow = (): number => { const s = app.session; return ((s ? s.sim.hourAt() : here().dials.hour) * 24) / 1000; };
    const clock = (v: number): string => { const k = Math.round(v * 60) % 1440; return `${String(Math.floor(k / 60)).padStart(2, '0')}:${String(k % 60).padStart(2, '0')}`; };
    const sheet = ui.sheet('The land and the light', [h('div', { class: 'dials' },
      h('p', { class: 'note' }, 'Turn one, and walk through the difference. Each is said of this place alone, and can be undone.'),
      part('Shape', true, choices('Shape of the land', RELIEFS, () => relief().kind, (v) => say('relief', { kind: v, rough: relief().rough }, `the land is ${v === 'terraces' ? 'terraces' : v === 'island' ? 'an island' : `a ${v}`}`)),
        slider('How high', { min: 0, max: 24, step: 0.5, now: () => relief().high, tell: m1, set: (v) => say('relief', { kind: relief().kind, high: v, rough: relief().rough }, `the land rises ${v} metres`) }),
        slider('How rough', { min: 0, max: 1, step: 0.05, now: () => relief().rough, tell: (v) => (v < 0.1 ? 'smooth' : v < 0.4 ? 'gentle' : v < 0.7 ? 'broken' : 'wild'), set: (v) => say('relief', { kind: relief().kind, high: relief().high, rough: v }, `the ground is ${v < 0.1 ? 'smooth' : v < 0.4 ? 'gentle' : v < 0.7 ? 'broken' : 'wild'}`) }),
        slider('How far across', { min: 40, max: 160, step: 10, now: () => num('span', 80), tell: m1, set: (v) => say('span', v, `${v} metres across`) }),
        ui.button('Another lie of the land', () => { say('salt', 1 + (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % 1_000_000, 'the same land, otherwise laid'); }, { kind: 'quiet', title: 'The same shape with other hills and pebbles' })),
      part('What is underfoot', true, choices('Ground', GROUNDS, () => here().look.ground, (v) => say('ground', v, `the ground is ${v}`))),
      part('Water', wet(), noSea, seaRow, tideRow, tideTime),
      part('Sky', true, choices('Weather', WEATHERS, () => here().dials.weather, (v) => say('weather', v, `the weather is ${v}`)),
        slider('The hour, now', { min: 0, max: 24, step: 0.25, now: hourNow, tell: clock, set: (v) => say('hour', Math.round((((((here().dials.hour * 24) / 1000 + v - hourNow()) % 24) + 24) % 24) * 100) / 100, `it is ${clock(v)}`) }),
        slider('How long a day is', { min: 0, max: 3600, step: 60, now: () => here().dials.day / 20, tell: (v) => (v === 0 ? 'the sun stands still' : `${v / 60} ${v === 60 ? 'minute' : 'minutes'}`), set: (v) => say('day', v, v === 0 ? 'the sun stands still' : `a day is ${v / 60} minutes long`) }),
        slider('Wind', { min: 0, max: 10, step: 0.5, now: () => here().dials.wind / 100, tell: (v) => (v === 0 ? 'still' : v < 3 ? 'a breeze' : v < 6 ? 'a wind' : 'a gale'), set: (v) => say('wind', v, v === 0 ? 'the air is still' : `the wind blows at ${v}`) })),
      part('Light', false, h('div', { class: 'tints' }, ...TINTS.map(([key, label, of]) => {
        const i = h('input', { type: 'color' }), hex = (c: RGB): string => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`; sync.push(() => { i.value = hex(of(here())); });
        i.addEventListener('change', () => { try { say('light-of', { ...map('light-of'), [key]: [1, 3, 5].map((k) => parseInt(i.value.slice(k, k + 2), 16)) }, `${low(label).toLowerCase()} has another colour`); } catch (e) { ui.wrong(e); } }); return h('label', {}, i, label);
      })), slider('How far one can see', { min: 20, max: 400, step: 10, now: () => here().look.far, tell: m1, set: (v) => say('light-of', { ...map('light-of'), far: v }, `one can see ${v} metres`) })),
      part('What else could be otherwise', false,
        slider('How fast light goes', { min: 0, max: 60, step: 1, now: () => num('light', 0), tell: (v) => (v === 0 ? 'at once' : `${v} metres a second`), set: (v) => say('light', v, v === 0 ? 'light goes at once' : `light goes ${v} metres a second`) }),
        slider('Names a thing needs to hold', { min: 0, max: 6, step: 1, now: () => here().dials.firm, tell: (v) => (v === 0 ? 'none' : String(v)), set: (v) => say('firm', v, v === 0 ? 'things hold by themselves' : `a thing needs ${v} ${v === 1 ? 'name' : 'names'} to hold`) }),
        slider('Trails fade', { min: 0, max: 900, step: 30, now: () => here().dials.fade / 20, tell: (v) => (v === 0 ? 'never' : `a step in ${v} seconds`), set: (v) => say('fade', v, v === 0 ? 'trails never fade' : `a trail loses a step every ${v} seconds`) }))),
    ], { onClose: () => clearInterval(watch) });
    sheet.body.closest('.sheet')?.classList.add('shallow');
    // Undone in the news, or changed by somebody else: the dials follow.
    const watch = setInterval(() => { if (app.session && app.session.place.id !== id) sheet.close(); else if (plv.view(app.u).hash !== seen) refresh(); }, 400); refresh();
  }

  // ── where all this begins ──
  walk.onPoint((p: Pointed) => {
    if (p.how !== 'dropped') { build(p.how === 'key' ? null : p.at, p.on); return; }
    dropped(p.files, p.at);
  });
  function dropped(files: readonly File[], at: V3 | null): void { void (async () => { if (files.length > 0 && !(slot && await slot.drop(files, at))) throw new Refusal('not-a-thing', 'That file is nothing that can be put down here.', slot ? slot.about : 'Choose something from what can be built.'); })().catch(ui.wrong); }
  // Let go anywhere else on the page, a file would open in place of the page.
  const carries = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') === true;
  document.addEventListener('dragover', (e) => { if (carries(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (e.defaultPrevented || !carries(e)) return; e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])]; if (app.along) { ui.tell('This place is the same for all of you until your walk is over. Build when it is.'); return; }
    dropped(files, null);
  });
  walk.offerAlso(() => h('section', { class: 'part' }, h('h3', {}, 'Build'), h('div', { class: 'acts' }, ui.button('Put something down', () => { ui.closeSheet(); build(); }), h('p', { class: 'need' }, 'Or press and hold on the ground, or press B.'),
    ui.button('Take this place as splats', () => takeAway(app, app.u, walk.now())), h('p', { class: 'need' }, 'A file that splat viewers and other tools open.'))));
  walk.cardAlso((id) => (movable(id) ? h('div', { class: 'row' }, ui.button(`Move ${pronoun(id)[1]}`, () => move(id)), ui.button(`Take ${pronoun(id)[1]} out`, () => takeOut(id), { kind: 'quiet' })) : null));
  return { build: (at) => build(at ?? null), hold, move, takeOut, land, slot(s) { slot = s; }, get busy() { return load !== null; }, drop };
}

// ── scans ───────────────────────────────────────────────────────────────────────────────

const SPLATS = /\.(ply|splat|spz)$/i, figures = (n: number): string => n.toLocaleString('en');
/** What a file is as large as before nobody would wait for it: more than a phone can open, and longer than any the reader takes. */
const MOST_FILE = 700_000_000;
/** What something of this shape is likest to, as a first answer. Whether it is somebody is for whoever brings it to say. */
const likest = (s: Vec3): string => { const wide = Math.max(s[0], s[2], 1e-6), thin = Math.min(s[0], s[2]); return s[1] > wide * 1.25 ? 'statue' : thin < wide * 0.35 && s[1] > wide * 0.25 ? 'wall' : s[1] < wide * 0.12 ? 'flowers' : 'rocks'; };

/** The palette's row for a file of splats: choosing one, letting one go over the page, what is asked about it, and what of this kind is kept on this device. */
export function scanSlot(app: App, hands: Hands): Slot {
  const { ui, plv, host } = app, { h } = ui, about = 'A scan is a file of Gaussian splats: a .ply, a .splat or an .spz.';

  async function bring(file: File, at: V3 | null): Promise<void> {
    if (!app.session) throw new Refusal('nowhere', 'You are not in a place yet.', 'Walk into one first.');
    if (file.size > MOST_FILE) throw new Refusal('too-large', `${file.name} is ${weight(file.size)}, more than can be opened here.`, 'Thin it first with the tool it was made in.');
    const been = ui.tell(`Reading ${file.name}, ${weight(file.size)}.`), bytes = new Uint8Array(await file.arrayBuffer()); let c = await capture(bytes).finally(been), over = c.from.layout !== 'spz';
    const size = c.size, tall = size[1], metric = tall >= 0.1 && tall <= 30 && Math.max(...size) <= 60;
    ui.closeSheet(); if (app.surface !== 'walk') app.go('walk'); ask();

    function ask(): void {
      const picture = h('canvas', { width: 480, height: 480, role: 'img', 'aria-label': 'The scan, as it will stand', style: 'width:min(240px,62%);aspect-ratio:1;display:block;margin:0 auto' }), draw = (): void => { const to = picture.getContext('2d'); if (to) drawn(to, thinned(c.cloud, 9000), 480); };
      const kept = h('p', { class: 'says' }), tell = (): void => { kept.textContent = `${file.name} holds ${figures(c.from.splats)} ${c.from.splats === 1 ? 'splat' : 'splats'}. ${c.cloud.n < c.from.splats - c.from.crumbs ? `They are thinned to ${figures(c.cloud.n)}, since one scan may have ${figures(LIMITS.scanSplats)} at the most` : c.from.crumbs > 0 ? `${figures(c.cloud.n)} of them are kept` : 'All of them are kept'}${c.from.crumbs > 0 ? `; ${figures(c.from.crumbs)} that were stray or could not be seen are left out` : ''}. That makes ${weight(c.bytes.length)}.`; };
      const form = h('select', { id: 'scan-form' }, ...GROUPS.map(([title, forms]) => h('optgroup', { label: title }, ...forms.filter((f) => f.name !== 'waystone' && f.name !== 'motes').map((f) => h('option', { value: f.name, selected: f.name === likest(size) }, cap(one(f.name))))))), one1 = h('span', { class: 'hint' });
      const high = h('input', { id: 'scan-high', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: metric ? String(Math.round(tall * 100) / 100) : '2' });
      const whose = h('input', { id: 'scan-whose', type: 'text', autocomplete: 'off' }), living = (): boolean => ALIVE.has(form.value);
      const hint = (): void => { one1.textContent = living() ? 'A scan is one piece: it goes about, and does not move its limbs.' : `Until the file reaches somebody they see this in its place, faintly. ${FORM.get(form.value)?.foot === 'none' ? 'One can walk through it.' : 'It also says what one bumps into.'}`; };
      form.addEventListener('change', hint); hint(); tell(); draw();
      const field = (id: string, label: string, note: Child, input: HTMLElement): HTMLElement => h('div', { class: 'field' }, h('label', { for: id }, label), typeof note === 'string' ? h('span', { class: 'hint' }, note) : note, input);
      const given = plv.shared().includes(app.u), sheet = ui.sheet('A scan', [picture,
        h('div', { class: 'row', style: 'justify-content:center' }, ui.button('Turn it over', async () => { over = !over; c = await capture(bytes, { over }); draw(); tell(); }, { title: 'It is lying on its head' })),
        kept,
        h('div', { class: 'form' },
          field('scan-form', 'What is it likest to?', one1, form),
          field('scan-high', 'How tall is it, in metres?', metric ? `The file says ${Math.round(tall * 100) / 100}. That is right only if it was measured in metres.` : 'The file does not say it in metres.', high),
          field('scan-whose', 'Whose is it?', 'Whose work, or whose likeness, and on what terms it may be passed on. This is said with it, to everyone who has this world.', whose)),
        h('p', { class: 'says' }, `A scan can show a real home or a real face. ${given ? `${plv.card(app.u).name} is being given out: the file goes to whoever asks for it there, and cannot be called back.` : `Once ${plv.card(app.u).name} is given out, the file goes to whoever asks for it, and cannot be called back.`}`),
        h('p', { class: 'note' }, 'It is kept on this device and nowhere else. Keep the file you have.'),
      ], { foot: [ui.button('Take it in hand', async () => {
        const metres = Number(high.value.trim().replace(',', '.')); if (!(metres >= 0.1 && metres <= 60)) { high.focus(); throw new Refusal('no-size', 'A thing stands between 0.1 and 60 metres tall.', 'Say how tall it is, in figures.'); }
        const credit = whose.value.trim(); if (credit === '') { whose.focus(); throw new Refusal('no-credit', 'It has not been said whose scan this is.', 'If you made it, say so. If you do not know, say that.'); }
        const name = form.value, k = metres / Math.max(size[1], 1e-6), of = (v: number): number => clamp(Math.round(v * k * 100) / 100, 0.1, 60), measures: readonly [number, number, number] = [of(size[0]), metres, of(size[2])], alive = ALIVE.has(name);
        // The file is named by what is in it, so the same scan the other way up is another file.
        const made = async (): Promise<Partial<Draft>> => {
          const now = c, hash = await hashOf(now.bytes), scan = { hash, splats: now.cloud.n, bytes: now.bytes.length }; hangScan(hash, now.cloud);
          return { params: { scan, ...(alive ? { height: metres } : {}) }, more: [['scan', scan], ['credit', credit]], before: async () => { await app.scans.bring(now.bytes); }, means: `It is drawn from a scan of ${figures(scan.splats)} splats, ${weight(scan.bytes)}, and counts as ${one(name)}. Credit: ${credit.replace(/[.!?]$/, '')}.` };
        };
        const first = await made(); sheet.close();
        hands.hold({ form: name, what: 'a scan', size: measures, ...first, tools: [{ label: 'Turn over', title: 'If it is lying on its head', run: async () => { over = !over; c = await capture(bytes, { over }); return made(); } }] }, at);
      }, { kind: 'main' }), ui.button('Not now', () => sheet.close(), { kind: 'quiet' })] });
    }
  }

  const pick = (at: V3 | null): void => {
    const file = h('input', { type: 'file', accept: '.ply,.splat,.spz', hidden: true });
    file.addEventListener('change', () => { const f = file.files?.[0]; file.remove(); if (f) bring(f, at).catch(ui.wrong); }); file.addEventListener('cancel', () => file.remove());
    document.body.append(file); file.click();
  };
  /** What is kept here, with what it is of, so that room can be made. */
  async function kept(): Promise<HTMLElement | null> {
    const all = await host.shelf.scans.list().catch(() => []); if (all.length === 0) return null;
    const of = new Map<Hex, string>(); for (const c of plv.cards()) for (const s of plv.scans([c.u])) if (!of.has(s.hash)) of.set(s.hash, `${s.name}, in ${c.name}`);
    const total = all.reduce((n, x) => n + x.bytes, 0);
    return h('details', { class: 'part' }, h('summary', {}, `${all.length === 1 ? 'One is' : `${all.length} are`} kept on this device, ${weight(total)}`), h('ul', { class: 'list' }, ...all.map((x) => {
      const name = of.get(x.hash), line = h('li', {}, h('p', { class: 'says' }, name ? cap(name) : 'Nothing here is drawn from this one any more'), h('p', { class: 'meta' }, weight(x.bytes)), h('div', { class: 'row' },
        ui.button('Save it', async () => { const b = await app.scans.bytes(x.hash); if (!b) throw new Refusal('not-here', 'It is not on this device any more.', 'Open this again.'); await saved(app, `scan-${x.hash.slice(0, 8)}.spz`, b); }, { kind: 'quiet' }),
        ui.button('Take it off this device', async () => { await app.scans.forget(x.hash); line.remove(); ui.tell(name ? 'It is off this device. Until somebody who has it is here with you, the thing is drawn by its form.' : 'It is off this device.'); }, { kind: 'quiet' }))); return line;
    })));
  }
  return {
    label: 'A scan', about,
    async open(at) {
      const list = await kept(), sheet = ui.sheet('A scan', [h('p', { class: 'says' }, 'Something real, or made elsewhere, can stand here as it is: bring a file of Gaussian splats.'), h('p', { class: 'note' }, `Phones that scan save one, and so do most tools that make or clean splats. It ends in .ply, .splat or .spz.${matchMedia('(hover: hover) and (pointer: fine)').matches ? ' You can also let one go over the page, where it is to stand.' : ''}`), list], { foot: [ui.button('Choose a file', () => { sheet.close(); pick(at); }, { kind: 'main' })] });
    },
    async drop(files, at) {
      const known = files.filter((f) => SPLATS.test(f.name)), first = known[0]; if (!first) return false;
      await bring(first, at); if (known.length > 1) ui.tell(`One at a time: this is ${first.name}.`); return true;
    },
  };
}

/** Hands a file over, and says how it went. */
async function saved(app: App, name: string, bytes: Uint8Array, more = ''): Promise<void> {
  if (!await app.host.save(name, bytes)) { app.ui.tell(app.host.blind ? `If no file called ${name} has come down, it was refused here: this page is shown inside another one, and cannot tell. Open the page by itself, and save it from there.` : 'Nothing was saved: this page could not save a file here, or was told not to.'); return; }
  app.ui.tell(`Saved as ${app.host.zips ? `${name.replace(/\.[a-z]+$/, '')}.zip, with ${name} in it. Unpack it first: a viewer opens the file and not the .zip` : name}. ${more}${weight(bytes.length)}.`, { tone: 'good' });
}
/** Asks how a place is wanted as splats, and saves it. `now`: as it stands this moment, when somebody is standing in it. */
export function takeAway(app: App, u: UniverseId, now: { readonly place: Place; readonly states: Readonly<Record<Id, string>>; readonly hour: number } | null = null): void {
  const { ui, plv } = app, { h } = ui, { places } = plv.card(u), one0 = now?.place.id ?? places[0]?.id; if (one0 === undefined) throw new Refusal('nowhere', 'There is no place in this universe yet.', 'Say in the Codex where something is, and there will be one.');
  const which = h('select', { id: 'take-which' }, ...places.map((p) => h('option', { value: p.id, selected: p.id === one0 }, p.name))), sky = h('input', { type: 'checkbox' }), from = h('div', { class: 'part', hidden: true }), radio = (v: string, on: boolean): HTMLInputElement => h('input', { type: 'radio', name: 'take-as', value: v, checked: on }), spz = radio('spz', true), ply = radio('ply', false);
  const place = (): Place => (now && now.place.id === which.value ? now.place : plv.place(u, which.value));
  /** What in it is somebody's scan goes with it, and so does whose it is. */
  const scans = (p: Place): readonly { readonly hash: Hex; readonly credit: readonly string[] }[] => { const all = plv.scans([u]); return [...new Set([...p.sites.map((s) => s.params['scan']), ...p.beings.map((b) => b.look['scan'])].flatMap((v) => { const s = scanOf(v); return s ? [s.hash] : []; }))].map((hash) => ({ hash, credit: [...new Set(all.filter((s) => s.hash === hash).flatMap((s) => s.credit))] })); };
  const tell = (): void => {
    const all = scans(place()), away = all.filter((s) => !app.scans.has(s.hash)).length, credit = [...new Set(all.flatMap((s) => s.credit))]; from.hidden = all.length === 0;
    from.replaceChildren(h('p', { class: 'note' }, `${all.length === 1 ? 'One scan is' : `${all.length} scans are`} part of it.${away > 0 ? ` ${away === all.length ? all.length === 1 ? 'Its file is' : 'Their files are' : `${away} of them ${away === 1 ? 'is' : 'are'}`} not here yet, and what is drawn from ${away === 1 ? 'it' : 'them'} goes as the soft shape you see.` : ''}`), ...(credit.length > 0 ? [h('p', { class: 'says' }, `Credit: ${credit.join('; ')}`), h('p', { class: 'note' }, 'The file cannot say this. Say it wherever you show it.')] : []));
  };
  which.addEventListener('change', tell); tell();
  const line = (input: HTMLInputElement, name: string, note: string): HTMLElement => h('label', {}, input, h('span', { style: 'padding:9px 0' }, name, h('span', { class: 'hint', style: 'display:block' }, note)));
  const sheet = ui.sheet('Take this place as splats', [
    h('p', { class: 'says' }, `${now ? 'All of it, as it stands this moment' : 'All of it, as it stands when one comes to it'}, in one file. It can be opened wherever Gaussian splats are, and nobody needs this world to look at it.`),
    places.length > 1 ? h('div', { class: 'field' }, h('label', { for: 'take-which' }, 'Which place?'), which) : null,
    h('fieldset', { class: 'field' }, h('legend', {}, 'What sort of file?'), h('div', { class: 'pick' }, line(spz, '.spz', 'Small. For phones, and for showing on the web.'), line(ply, '.ply', 'About five times as large. Nearly every tool for splats reads it.'))),
    h('div', { class: 'pick' }, line(sky, 'With the sky, the far hills and the weather', 'Most viewers then stand so far back that the place is small.')),
    from, h('p', { class: 'note' }, `What goes is the look of it: no names, no claims, nothing to walk by. ${app.host.zips ? 'Here it is saved inside a .zip. Unpack that first, since viewers open the file and not the .zip.' : 'To hand on the world itself, copy the universe.'}`),
  ], { foot: [ui.button('Save it', async () => {
    const p = place(), as = ply.checked ? 'ply' as const : 'spz' as const; await Promise.all(scans(p).filter((s) => app.scans.has(s.hash)).map((s) => app.hang(s.hash)));
    const t = await takePlace(p, { as, sky: sky.checked, ...(now && now.place.id === p.id ? { states: now.states, hour: now.hour } : {}) }); await saved(app, t.name, t.bytes, `${figures(t.splats)} splats, `); sheet.close();
  }, { kind: 'main' }), ui.button('Not now', () => sheet.close(), { kind: 'quiet' })] });
}
