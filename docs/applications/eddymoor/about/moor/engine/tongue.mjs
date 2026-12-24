// Tongue: magic words mean what the listeners take them to mean.
//
// No word has power of its own. A being speaks; everyone in earshot takes the word some way;
// what happens is what most of them took it to mean, and it happens as strongly as they agree.
// Then everyone adjusts. This is Steels' naming game with consequences, and it is why there is
// no book of spells: there are only habits, and they differ from one valley to the next.

import { rnd, weighted } from './num.mjs';
import { coinWord } from './land.mjs';

export const MEANINGS = ['kindle', 'hush', 'call', 'mend', 'root', 'loosen'];
export const M = MEANINGS.length;

// A lexicon is a list of [word, meaning, strength 1..1000].
export function best(lex, m) {
  let b = null;
  for (const e of lex) if (e[1] === m && (!b || e[2] > b[2])) b = e;
  return b;
}
/** Words wear. One that everyone uses all day has little left in it; a new or foreign one bites. */
export const tune = { wear: 72, tired: 0.4, own: 1 };
export const fresh = (worn, w) => tune.wear / (tune.wear + (worn[w] || 0));
function choose(lex, m, worn) {
  let b = null, bs = 0;
  for (const e of lex) if (e[1] === m) { const s = e[2] * fresh(worn, e[0]); if (s > bs) { bs = s; b = e; } }
  return b;
}
export function takes(lex, word) {
  let b = null;
  for (const e of lex) if (e[0] === word && (!b || e[2] > b[2])) b = e;
  return b ? b[1] : -1;
}
export function learn(lex, word, m, by, cap) {
  let known = false;
  for (const e of lex) {
    if (e[0] === word && e[1] === m) { e[2] = Math.min(1000, e[2] + by); known = true; }
    else if (e[0] === word) e[2] -= by >> 1;
    else if (e[1] === m) e[2] -= by >> 2;
  }
  if (!known) lex.push([word, m, 2 * by]);
  for (let i = lex.length - 1; i >= 0; i--) if (lex[i][2] <= 0) lex.splice(i, 1);
  while (lex.length > cap) {
    let k = 0;
    for (let i = 1; i < lex.length; i++) if (lex[i][2] < lex[k][2]) k = i;
    lex.splice(k, 1);
  }
}
export function doubt(lex, word, m, by) {
  for (let i = lex.length - 1; i >= 0; i--) {
    if (lex[i][0] === word && lex[i][1] === m && (lex[i][2] -= by) <= 0) lex.splice(i, 1);
  }
}

/**
 * One utterance. Returns { word, meant, meaning, agree, heard, share, coined }.
 * `meaning` is what happens; `meant` is what the speaker wanted.
 */
export function utter(r, sounds, speaker, hearers, meant, { newWords = true, word = null, still = false, expect = null, worn = {} } = {}) {
  let coined = null;
  if (!word) {
    const have = choose(speaker.lex, meant, worn);
    if (!have || (newWords && rnd(r) < (have && fresh(worn, have[0]) < tune.tired ? 1 / 12 : 1 / 80))) {
      word = coinWord(r, sounds, have ? have[0] : null);
      coined = have ? have[0] : '';
    } else word = have[0];
  }
  // Whoever makes a word believes in it.
  if (coined !== null) { if (coined) doubt(speaker.lex, coined, meant, 500); learn(speaker.lex, word, meant, 400, 24); }
  const f = fresh(worn, word);
  worn[word] = (worn[word] || 0) + 2;
  const votes = new Array(M).fill(0);
  votes[meant] += still ? 0 : tune.own;
  // A listener who has never heard the word guesses it from the situation, or lets it pass.
  const took = hearers.map(h => {
    const t = takes(h.lex, word);
    return t >= 0 || !expect || rnd(r) < 0.35 ? t : weighted(r, expect);
  });
  for (const t of took) if (t >= 0) votes[t]++;
  let meaning = meant;
  for (let m = 0; m < M; m++) if (votes[m] > votes[meaning]) meaning = m;
  let agree = 0;
  hearers.forEach((h, i) => {
    if (took[i] === meaning) agree++;
    // You learn best from those you already sound like (Axelrod), so strangers stay strange.
    // Quillets collect words from anyone.
    const by = h.kind === 'quillet' ? 90 : 12 + 24 * alike(speaker.lex, h.lex);
    learn(h.lex, word, meaning, by, h.kind === 'quillet' ? 24 : 14);
  });
  if (!still) {
    if (meaning === meant) learn(speaker.lex, word, meant, 90, speaker.kind === 'quillet' ? 24 : 14);
    else { doubt(speaker.lex, word, meant, 170); learn(speaker.lex, word, meaning, 60, 24); }
  }
  return { word, meant, meaning, agree, heard: hearers.length, share: votes[meaning] / (hearers.length + tune.own), coined, fresh: f };
}

/** For how many of the six meanings two beings would use the same word. */
export function alike(a, b) {
  let n = 0;
  for (let m = 0; m < M; m++) { const x = best(a, m), y = best(b, m); if (x && y && x[0] === y[0]) n++; }
  return n;
}

/** How far a crowd shares its words: the average popularity of the most popular word for each meaning. */
export function accord(beings) {
  if (beings.length < 2) return 0;
  let sum = 0;
  for (let m = 0; m < M; m++) {
    const n = new Map();
    for (const b of beings) { const e = best(b.lex, m); if (e) n.set(e[0], (n.get(e[0]) || 0) + 1); }
    sum += Math.max(0, ...n.values()) / beings.length;
  }
  return sum / M;
}
