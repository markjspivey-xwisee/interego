/** Languages: sounds, words, and how they drift when a people parts. */
import type { Id, Val, World } from './types.js';
import { uniq } from './bytes.js';
import { die, tag } from './fixed.js';
import { isRef } from './vocab.js';

export interface Tongue {
  readonly id: Id; readonly name: string; readonly onsets: readonly string[]; readonly vowels: readonly string[]; readonly codas: readonly string[]; readonly shape: string;
  readonly shifts: readonly (readonly [string, string, string])[]; readonly parent?: Tongue;
  /** Words its writers have given, by sense. */
  readonly words: Readonly<Record<string, string>>;
  /** For a written word that was made from another: what it was made from, oldest first, by sense. */
  readonly roots?: Readonly<Record<string, readonly { readonly tongue: string; readonly form: string }[]>>;
}
type Shift = readonly [string, string, string];
type Kind = 'word' | 'person' | 'place';
type Step = { readonly tongue: string; readonly form: string };

// ── what a tongue sounds like when nobody has said ──────────────────────────────────────

interface Sounds { readonly onsets: readonly string[]; readonly vowels: readonly string[]; readonly codas: readonly string[]; readonly shape: string }
const list = (s: string): readonly string[] => s.split(' ').map((x) => (x === '-' ? '' : x));
const sounds = (onsets: string, vowels: string, codas: string, shape = 'CVC'): Sounds => ({ onsets: list(onsets), vowels: list(vowels), codas: list(codas), shape });
/** Each hangs together by itself, and no two are easily taken for each other. */
const MOUTHS: readonly Sounds[] = [
  sounds('l m n v s th f r w h', 'a e i o ia ae', '- l n r s th nd'),
  sounds('k g br dr sk h t st gr v', 'a o u y au', 'rk g n r lt nd m sk'),
  sounds('p t k m n l h w r', 'a e i o u ai', '-', 'CV'),
  sounds('b d w h th cl f st m tr', 'e o a u i', 'ck rn ld th m n ll st'),
  sounds('c m b d p tr rh gw n l', 'a e i o y', 'dd n r th l ch -'),
  sounds('s t v j r l h m n p', 'a i ie u o', 's n t l - ks'),
  sounds('b d f g m n r s t gl', 'a e o i au', 'ss r l nt x n -'),
];
/** Rarer mouths, for a tongue whose own name has such a letter in it. */
const FAR: readonly Sounds[] = [
  sounds('z j sh ch m d r b k', 'a i u e', 'z n r sh m -'),
  sounds('t tl x ch qu m n c p', 'a e i o', 'l tl n c x -'),
];
const mouthOf = (id: Id, name: string): Sounds => {
  const seed = tag(id), from = /[xzqj]/i.test(name) ? FAR : MOUTHS, m = from[die(seed, 1, 0, 0, from.length)] as Sounds;
  const some = (xs: readonly string[], n: number): readonly string[] => { const kept = xs.filter((_, i) => die(seed, 2, n, i, 4) > 0); return kept.length > 2 ? kept : xs; };
  return { onsets: some(m.onsets, 0), vowels: m.vowels, codas: some(m.codas, 1), shape: m.shape };
};

/** Vowels move together, and a is always one of them, so that most words show it. Each set is in an order that keeps two of them from falling into one. */
const TURNS: readonly (readonly Shift[])[] = [
  [['o', 'u', 'any'], ['a', 'o', 'any'], ['uu', 'u', 'any']],
  [['e', 'i', 'any'], ['a', 'e', 'any'], ['ii', 'i', 'any']],
  [['a', 'au', 'any'], ['aui', 'oi', 'any'], ['auu', 'au', 'any'], ['aue', 'ae', 'any'], ['iau', 'io', 'any'], ['u', 'o', 'start']],
  [['a', 'ae', 'any'], ['aei', 'ei', 'any'], ['aeu', 'eu', 'any'], ['aee', 'ae', 'any'], ['iae', 'ie', 'any'], ['o', 'a', 'any']],
  [['a', 'e', 'any'], ['ee', 'e', 'any'], ['o', 'a', 'any']],
];
const HEADS: readonly Shift[] = [
  ['th', 'd', 'any'], ['th', 't', 'any'], ['qu', 'k', 'any'], ['k', 'h', 'start'], ['p', 'f', 'any'], ['b', 'v', 'any'], ['s', 'sh', 'start'], ['w', 'v', 'any'], ['v', 'w', 'start'], ['f', 'v', 'any'],
  ['h', '', 'start'], ['d', 't', 'start'], ['g', 'k', 'any'], ['ch', 'sh', 'any'], ['t', 'd', 'start'], ['m', 'b', 'start'], ['l', 'r', 'start'],
];
const TAILS: readonly Shift[] = [
  ['rn', 'r', 'end'], ['nd', 'n', 'end'], ['ld', 'l', 'end'], ['ck', 'k', 'end'], ['rk', 'r', 'end'], ['lt', 'l', 'end'], ['th', 's', 'end'], ['m', 'n', 'end'], ['s', 'r', 'end'], ['ll', 'l', 'end'], ['rr', 'r', 'end'], ['t', 'd', 'end'], ['n', 'm', 'end'],
];
/** What a daughter changed, where nobody has said: vowels, a consonant or two, and the end of a word, out of what her mother has. */
const partingOf = (id: Id, from: Sounds): readonly Shift[] => {
  const seed = tag(id), heads = HEADS.filter(([x]) => from.onsets.some((o) => o === x || (x.length > 1 && o.includes(x)))), tails = TAILS.filter(([x]) => from.codas.some((c) => c.endsWith(x)));
  const first = heads[die(seed, 3, 0, 0, heads.length)], rest = heads.filter((h) => h[0] !== first?.[0] && h[1] !== first?.[0] && h[0] !== first?.[1]);
  return [first, rest[die(seed, 3, 1, 0, rest.length)], tails[die(seed, 3, 2, 0, tails.length)], ...(TURNS[die(seed, 3, 3, 0, TURNS.length)] ?? [])].filter((s): s is Shift => s !== undefined);
};

// ── reading one out of a world ──────────────────────────────────────────────────────────

const field = (v: Val | undefined, k: string): Val | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Readonly<Record<string, Val>>)[k] : undefined);
const strings = (v: Val | undefined): readonly string[] | undefined => {
  const xs = typeof v === 'string' ? v.split(/[\s,]+/) : Array.isArray(v) ? (v as readonly Val[]).filter((x): x is string => typeof x === 'string') : [];
  return xs.length > 0 ? xs.map((x) => x.trim().toLowerCase()) : undefined;
};
const shiftsIn = (v: Val | undefined): readonly Shift[] => (Array.isArray(v) ? (v as readonly Val[]).flatMap((x): Shift[] => {
  if (!Array.isArray(x)) return [];
  const [a, b, where] = x as readonly Val[];
  return typeof a === 'string' && a !== '' && typeof b === 'string' ? [[a, b, typeof where === 'string' && where !== '' ? where : 'any']] : [];
}) : []);

/** A sense as it is looked up: "a grave", "The grave." and "grave" are one. */
const senseKey = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '').replace(/^(?:an?|the|to) (?=\S)/, '');
/** "To put up with; also, the pin an oar turns on" is two senses of one word. */
const sensesOf = (s: string): readonly string[] => uniq([s, senseKey(s), ...s.split(/[;,]\s*(?:and\s+)?also,?\s+/).map(senseKey)]);
const own = <T>(r: Readonly<Record<string, T>> | undefined, k: string): T | undefined => (r && Object.hasOwn(r, k) ? r[k] : undefined);
const lookUp = <T>(r: Readonly<Record<string, T>> | undefined, sense: string): T | undefined => own(r, sense) ?? own(r, senseKey(sense));

const known = new WeakMap<World, Map<Id, Tongue | null>>();
export function tongueOf(world: World, id: Id): Tongue | null { return tongue(world, id, []); }
function tongue(world: World, id: Id, above: readonly Id[]): Tongue | null {
  let had = known.get(world);
  if (!had) known.set(world, had = new Map());
  const was = had.get(id);
  if (was !== undefined) return was;
  if (world.get(id, 'kind') !== 'tongue') return null;
  // Two tongues said to come from each other: whoever asks gets the first as its own mother's end.
  const up = world.get(id, 'parent'), parent = isRef(up) && up.ref !== id && !above.includes(up.ref) ? tongue(world, up.ref, [...above, id]) ?? undefined : undefined;

  const words: Record<string, string> = {}, roots: Record<string, readonly Step[]> = {};
  for (const w of world.kind('word')) {
    const of = world.get(w, 'of-tongue'), sense = world.text(w, 'sense').trim(), form = world.text(w, 'name').trim();
    if (!isRef(of) || of.ref !== id || sense === '' || form === '') continue;
    const line: Step[] = [], met = new Set<Id>([w]);
    for (let r = world.get(w, 'root'); isRef(r) && !met.has(r.ref); r = world.get(r.ref, 'root')) {
      met.add(r.ref);
      const t = world.get(r.ref, 'of-tongue'), said = world.text(r.ref, 'name').trim();
      if (said !== '') line.unshift({ tongue: isRef(t) ? world.text(t.ref, 'name', t.ref) : '', form: said });
    }
    for (const s of sensesOf(sense)) if (!Object.hasOwn(words, s)) { words[s] = form; if (line.length > 0) roots[s] = line; }
  }

  const said = world.get(id, 'sounds'), name = world.text(id, 'name', id), shape = field(said, 'shape'), told = shiftsIn(world.get(id, 'shifts'));
  const base: Sounds = parent ?? mouthOf(id, name), shifts = told.length > 0 || !parent ? told : partingOf(id, parent);
  const at = (xs: readonly string[], end: 'start' | 'end' | ''): readonly string[] => uniq(xs.map((x) => (x === '' ? x : change(x, shifts.filter(([, , w]) => w === 'any' || w === end)))));
  const t: Tongue = {
    id, name, shifts, words, roots, ...(parent ? { parent } : {}),
    onsets: strings(field(said, 'onsets')) ?? at(base.onsets, 'start'), vowels: strings(field(said, 'vowels')) ?? at(base.vowels, ''), codas: strings(field(said, 'codas')) ?? at(base.codas, 'end'),
    shape: typeof shape === 'string' && /V/i.test(shape) ? shape : base.shape,
  };
  // One reached by way of its own daughter is only half read, and is not kept.
  if (above.length === 0 || parent !== undefined || !isRef(up)) had.set(id, t);
  return t;
}

// ── words ───────────────────────────────────────────────────────────────────────────────

/** The same dice for the same slot of the same word, whoever throws them. */
const pick = (xs: readonly string[], seed: number, sense: number, turn: number, slot: number): string => xs[die(seed, sense, turn, slot, xs.length)] ?? '';
/** What would be read as something else. */
const RUDE = /cunt|fu[ck]|shit|co(?:c|ck|k)$|^di[ck]+$|twat|tits?$|^ar+se?$|^an(?:al|us)|ni+g|fag|^cum|slut|wank|p[ie]+ss?$|^rap|^nazi|kike|spic$|^homo/;
const capital = (s: string): string => s.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Which sounds go where, out of a shape such as CVC(VC): what is in brackets is there half the time, and a short shape is said twice more often than not. */
function skeleton(shape: string, die2: (slot: number, n: number) => number): string {
  let n = 0;
  const once = shape.toUpperCase().replace(/\(([^()]*)\)/g, (_, x: string) => (die2(90 + n++, 2) === 0 ? x : '')).replace(/[^CV]/g, '') || 'CV';
  const beats = once.split('V').length - 1;
  return beats > 1 ? once : once.endsWith('C') ? (die2(95, 3) === 0 ? once : once + once) : once + once + (die2(96, 3) === 0 ? once : '');
}
function mint(t: Tongue, sense: string): string {
  const seed = tag(t.id), key = tag(sense), taken = new Set(Object.values(t.words).map((w) => w.toLowerCase())), firm = t.onsets.filter((x) => x !== ''), closed = t.codas.filter((x) => x !== '');
  let last = '';
  for (let turn = 0; turn < 60; turn++) {
    const d = (slot: number, n: number): number => die(seed, key, turn, slot, n), bones = skeleton(t.shape, d);
    let w = '', open = true;
    for (let i = 0; i < bones.length; i++) {
      const v = bones[i] === 'V', next = bones[i + 1], head = !v && next === 'V';
      if (v) { w += pick(t.vowels, seed, key, turn, i); open = true; continue; }
      if (head) {
        // Between two beats there is always something to say, and not too much of it.
        const inside = w !== '', xs = inside ? firm.filter((x) => x !== 'qu' && (open || (x.length < 2 && !w.endsWith(x)))) : t.onsets;
        w += pick(xs.length > 0 ? xs : t.onsets, seed, key, turn, i);
      } else if (next === undefined) w += pick(t.codas, seed, key, turn, i);
      else { const x = d(i + 40, 2) === 0 ? '' : pick(closed.filter((c) => /^(?:.|th|sh|ch|ll|rr|ss)$/.test(c)), seed, key, turn, i); w += x; open = x === ''; }
    }
    last = w || last;
    const bare = w.replace(/qu/g, 'q');
    if (w.length >= 3 && w.length <= 9 && !/(.)\1\1/.test(w) && !/[aeiouy]{3}|uu|ii|yy|[iy]y|y[iy]/.test(bare) && !w.includes('quu') && !/[^aeiouy]{4}/.test(bare) && !RUDE.test(w) && !taken.has(w)) return w;
  }
  return last || 'a';
}
/** Two halves of a name put together so that they can be said. */
const meet = (a: string, b: string): string => `${/[aeiouy]$/.test(a) && a.length > 3 ? a.replace(/[aeiouy]$/, '') : /[aeiouy]$/.test(a) ? `${a}r` : a}${b}`;
/** The ends of names in a tongue: a few for people, a few for places, and never the same for both. */
const ending = (t: Tongue, sense: string, kind: Kind): string => {
  const seed = tag(t.id), slot = kind === 'place' ? 0 : 10, which = slot + die(seed, tag(sense), 7, slot, 3), closed = t.codas.filter((x) => x !== '' && x.length < 3), v = t.vowels.filter((x) => x.length === 1);
  const end = pick(v.length > 0 ? v : t.vowels, seed, 11, 0, which), c = pick(closed, seed, 12, 0, which);
  return kind === 'place' ? (c === '' ? `${pick(t.onsets.filter((x) => x.length === 1), seed, 13, 0, which)}${end}` : `${end}${c}`) : c !== '' && die(seed, 14, 0, which, 2) === 0 ? `${end}${c}` : end;
};
/** Without its capital, the form a sense has here: written, handed down, or coined where the line begins. */
function formOf(t: Tongue, sense: string, kind: Kind): string {
  const written = lookUp(t.words, sense);
  if (written !== undefined) return written;
  if (t.parent) return drift(formOf(t.parent, sense, kind), t.shifts);
  const word = mint(t, senseKey(sense));
  if (kind === 'word') return word;
  const end = ending(t, senseKey(sense), kind), name = meet(word, end);
  // A long word is name enough by itself, and so is one that ends as such names do.
  return RUDE.test(name) || word.length > 7 || word.endsWith(end) || (end.length > 1 && word.endsWith(end.slice(1)) && word.length > 4) ? word : name;
}
/**
 * A word for a sense. The same tongue and sense always give the same word. A word someone has written always wins, here and in every daughter, which
 * shifts it; only a sense with no word is coined.
 */
export function coin(t: Tongue, sense: string, kind: Kind = 'word'): string { const f = formOf(t, sense, kind); return kind === 'word' ? f : capital(f); }

const change = (word: string, shifts: readonly Shift[]): string => {
  let w = word;
  for (const [from, to, where] of shifts) {
    if (from === '') continue;
    const said = where === 'start' ? (w.startsWith(from) ? to + w.slice(from.length) : w)
      : where === 'end' ? (w.endsWith(from) ? w.slice(0, -from.length) + to : w)
        : where === 'middle' ? w.slice(0, 1) + w.slice(1, -1).split(from).join(to) + (w.length > 1 ? w.slice(-1) : '')
          : w.split(from).join(to);
    // A change may wear a word down and never wears it away.
    if (said !== '') w = said;
  }
  return w;
};
/** Applies sound changes in order. */
export function drift(word: string, shifts: Tongue['shifts']): string {
  // A capital is a matter of spelling: what was the first letter may not be any more.
  return word.split(/(\s+)/).map((x) => { const low = x.toLowerCase(), now = change(low, shifts); return low !== x && x.slice(0, 1) !== low.slice(0, 1) ? capital(now) : now; }).join('');
}
/** Steps from a root form to this tongue's, for showing how a name came to be. */
export function etymology(t: Tongue, sense: string, kind: Kind = 'word'): readonly Step[] {
  const here = { tongue: t.name, form: coin(t, sense, kind) };
  if (lookUp(t.words, sense) !== undefined) return [...(lookUp(t.roots, sense) ?? []), here];
  if (t.parent) return [...etymology(t.parent, sense, kind), here];
  return kind === 'word' ? [here] : [{ tongue: t.name, form: coin(t, sense) }, here];
}
