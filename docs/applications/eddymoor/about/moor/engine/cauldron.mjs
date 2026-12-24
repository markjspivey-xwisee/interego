// The cauldron: autocatalytic sets.
//
// A reach has its own chemistry, drawn from its seed. Every reaction needs a catalyst. Put a
// few things in the pot and ask whether some set of reactions can feed itself: every reactant
// made from what is there, every catalyst made by the set. That is a RAF (reflexively
// autocatalytic, food-generated) set, and it is found with Hordijk and Steel's algorithm. If
// one exists the brew takes: it is, in a small way, alive. If not, you have made sludge.

import { pick, rnd } from './num.mjs';

export const THINGS = ['reed', 'fogglass', 'moth-silk', 'rust', 'salt', 'heron-down', 'bog oak', 'lodestone', 'honeydew', 'foxfire'];
export const DRAUGHTS = [
  { name: 'clearwater', does: 'sweetens a place that is turning' },
  { name: 'hushmilk', does: 'drains the charge from the ground around you' },
  { name: 'waybutter', does: 'fixes the wakes underfoot into a lasting way' },
  { name: 'marrowbroth', does: 'feeds every being near you' },
  { name: 'loosewine', does: 'turns two switches in every heart near you' },
  { name: 'chimesalt', does: 'draws the beings near you into one rhythm' },
];
const FOOD = THINGS.length, MADE = 14, ALL = FOOD + MADE;

export function makeChemistry(r) {
  const rx = [];
  for (let c = FOOD; c < ALL; c++) {
    const ways = 2 + pick(r, 2);
    for (let k = 0; k < ways; k++) {
      const a = pick(r, Math.min(c, FOOD + 5)), b = pick(r, c);
      const cat = [pick(r, ALL)];
      if (rnd(r) < 0.45) cat.push(pick(r, ALL));
      rx.push([a, b, c, cat]);
    }
  }
  const effect = Array.from({ length: MADE }, (_, i) => (i + pick(r, 2) * 3) % DRAUGHTS.length);
  return { rx, effect };
}

/** The largest self-sustaining set of reactions the food can support, as indices into rx. */
export function maxRAF(chem, food) {
  let live = chem.rx.map((_, i) => i);
  for (;;) {
    const have = new Set(food);
    for (let grew = true; grew;) {
      grew = false;
      for (const i of live) {
        const [a, b, c] = chem.rx[i];
        if (!have.has(c) && have.has(a) && have.has(b)) { have.add(c); grew = true; }
      }
    }
    const keep = live.filter(i => {
      const [a, b, , cat] = chem.rx[i];
      return have.has(a) && have.has(b) && cat.some(x => have.has(x));
    });
    if (keep.length === live.length) return live;
    live = keep;
  }
}
export function brew(chem, food) {
  const raf = maxRAF(chem, food);
  if (!raf.length) return { took: false, raf };
  const top = Math.max(...raf.map(i => chem.rx[i][2]));
  return { took: true, raf, effect: chem.effect[top - FOOD], strength: Math.min(6, raf.length), top };
}
