/** Canon is usage: how far each claim has come into focus, for one reader. */
import type { Canon, Dot, Lens, Pubkey, Standing, View } from './types.js';
import type { Store } from './store.js';
import { by } from './bytes.js';
import { inside } from './view.js';
import type { Inside } from './view.js';

/** Counts everyone equally. */
export const EVEN: Lens = { name: 'even', weights: {}, other: 1000 };
/** Focus of something only agents have said and nobody has taken up. */
export const UNADOPTED = 150;

const UNHEARD: Standing = Object.freeze({ w: 0, focus: UNADOPTED, who: Object.freeze([]), said: Object.freeze([]), used: Object.freeze([]), strangers: 0 });
const readers = new WeakMap<View, WeakMap<Lens, { readonly size: number; readonly canon: Canon }>>();
/**
 * Counts the SET of keys that said a claim or built on it through `because`, transitively. Repeating yourself adds nothing. A key is not a person,
 * and this never says it is. A commit that names a director adds no voice, whatever it says; the director taking it up does. So a person and all
 * their agents weigh once, and naming somebody as your director cannot put words in their mouth.
 */
export function canon(store: Store, view: View, lens: Lens = EVEN): Canon {
  let mine = readers.get(view);
  if (!mine) readers.set(view, mine = new WeakMap());
  const had = mine.get(lens);
  // Who else a key has spoken for depends on the whole store, so a store that has grown is counted again.
  if (had && had.size === store.commits.size) return had.canon;
  const made = count(store, view, lens);
  mine.set(lens, { size: store.commits.size, canon: made });
  return made;
}

type Voice = ReturnType<Inside['voices']>[number];
function count(store: Store, view: View, lens: Lens): Canon {
  const v = inside(view), weight = (k: Pubkey): number => { const w = Object.hasOwn(lens.weights, k) ? lens.weights[k] : lens.other; return typeof w === 'number' && w > 0 ? Math.round(w) : 0; };
  // Keys that have spoken more than once anywhere here.
  const spoke = new Map<Pubkey, number>();
  for (const c of store.commits.values()) spoke.set(c.author, (spoke.get(c.author) ?? 0) + 1);

  // Every claim here, and who said it with a voice of their own. One bit for each key. After the claims come the sayings that give a reason.
  const place = new Map<Pubkey, number>(), n = view.facts.length, said = view.facts.map((f) => v.voices(f.k)), reasoned: { readonly x: Voice; readonly i: number }[] = [], at = new Map<Dot, number>();
  for (const f of view.facts) for (const p of f.who) if (!place.has(p) && weight(p) > 0) place.set(p, place.size);
  // Whoever has since said the same thing on other grounds, or on none, no longer relies on what they relied on then.
  const revised = (x: Voice): boolean => v.stands(x.dot) === false && v.endedBy(x.dot).some((d) => store.commits.get(d.slice(0, 64))?.author === x.by);
  view.facts.forEach((f, i) => { if (f.because.length > 0 || said[i]?.some((x) => x.op.because)) for (const x of said[i] ?? []) if (x.op.because && x.op.because.length > 0 && !revised(x)) { at.set(x.dot, n + reasoned.length); reasoned.push({ x, i }); } });
  const keys = [...place.keys()], words = Math.max(1, Math.ceil(keys.length / 32)), own = new Uint32Array((n + reasoned.length) * words);
  const mark1 = (to: number, x: Voice): void => { const b = place.get(x.by), o = to * words + ((b ?? 0) >> 5); if (b !== undefined && store.commits.get(x.at)?.director === undefined) own[o] = (own[o] as number) | (1 << (b & 31)); };
  said.forEach((xs, i) => { for (const x of xs) mark1(i, x); });
  reasoned.forEach(({ x }, i) => { mark1(n + i, x); });
  const all = own.slice(), above: (number[] | undefined)[] = [];

  // Whoever built on a claim is whoever said something that rests on it, and whoever built on that saying, however far up. It is the saying that is followed
  // and not what it says: a crowd that says a thing on its own account has built on nothing, and nobody gains it by saying the same and giving their own claim as the reason.
  if (reasoned.length > 0) {
    const claim = new Map(view.facts.map((f, i) => [f.k, i])), built = (on: number, by1: number): void => { const l = above[on]; if (l) l.push(by1); else above[on] = [by1]; };
    reasoned.forEach(({ x, i }, r) => {
      for (const d of x.op.because ?? []) {
        const j = claim.get(v.keyOf(d) ?? '');
        if (j === undefined || j === i || x.op.over?.includes(d)) continue;
        built(j, n + r);
        const y = at.get(d);
        if (y !== undefined) { if (y !== n + r) built(y, n + r); continue; }
        // The words it names were since said again by the same hand: that is where their reasons are now.
        const who = store.commits.get(d.slice(0, 64))?.author;
        if (v.stands(d) === false) for (const z of said[j] ?? []) { const m = at.get(z.dot); if (z.by === who && m !== undefined && m !== n + r) built(m, n + r); }
      }
    });
  }
  // Taken from the top down, one pass is enough; if people come to rest on each other in a circle, it is gone over until nothing changes.
  const order: number[] = [], mark = new Uint8Array(n + reasoned.length);
  for (let r = 0; r < mark.length; r++) {
    if (mark[r] || !above[r]) continue;
    const walk: { readonly x: number; i: number }[] = [{ x: r, i: 0 }];
    mark[r] = 1;
    while (walk.length > 0) {
      const top = walk[walk.length - 1] as { readonly x: number; i: number }, y = above[top.x]?.[top.i++];
      if (y === undefined) { order.push(top.x); walk.pop(); } else if (!mark[y]) { mark[y] = 1; walk.push({ x: y, i: 0 }); }
    }
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const x of order) for (const y of above[x] ?? []) for (let b = 0; b < words; b++) {
      const had = all[x * words + b] as number, now = had | (all[y * words + b] as number);
      if (now >>> 0 !== had) { all[x * words + b] = now; changed = true; }
    }
  }

  // Most claims have the same few voices; one standing serves them all.
  const out = new Map<string, Standing>(), known = new Map<string, Standing>();
  const listOf = (bit: (b: number) => number): readonly Pubkey[] => Object.freeze(keys.filter((_, k) => (bit(k >> 5) & (1 << (k & 31))) !== 0).sort(by));
  view.facts.forEach((f, i) => {
    const o = i * words, built = (b: number): number => all[o + b] as number, spoken = (b: number): number => own[o + b] as number;
    let key = '';
    for (let b = 0; b < words; b++) key += `${built(b)} ${spoken(b)} `;
    let s = known.get(key);
    if (!s) {
      const who = listOf(built), said = listOf(spoken);
      let w = 0, strangers = 0;
      for (const p of who) { w += weight(p); if ((spoke.get(p) ?? 0) <= 1) strangers++; }
      known.set(key, s = who.length === 0 ? UNHEARD : { w, focus: Math.round((1000 * w) / (w + 2000)), who, said, used: listOf((b) => built(b) & ~spoken(b)), strangers });
    }
    out.set(f.k, s);
  });
  return out;
}
