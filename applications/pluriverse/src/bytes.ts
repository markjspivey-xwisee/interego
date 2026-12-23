/** Canonical bytes, hashes, keys and signatures. Everything that decides an id is here. */
import { getNostrPubkey, schnorrSign, schnorrVerify, sha256Hex } from '@interego/core/crypto';
import type { Called, Charter, CharterBody, Commit, CommitBody, Head, HeadBody, Hex, Id, Intent, Keys, Op, PlayRecord, Pubkey } from './types.js';
import { GRAMMAR, ID_SHAPE, LIMITS, P_SHAPE, PREDICATES, WORLD } from './vocab.js';

/** Why something was not done, and what to do about it. The only error the engine throws on purpose. */
export class Refusal extends Error {
  constructor(readonly reason: string, message: string, readonly next: string) { super(message); this.name = 'Refusal'; }
}
export type Checked = { readonly ok: true } | { readonly ok: false; readonly why: string; readonly next: string };

const MAX_NEST = 64;
const write = (v: unknown, deep: number): string => {
  switch (typeof v) {
    case 'string': return JSON.stringify(v);
    case 'boolean': return v ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(v)) throw new Refusal('not-a-number', `${String(v)} cannot be written down.`, 'Give a finite number.');
      return v === 0 ? '0' : JSON.stringify(v);
    case 'undefined': return 'null';
    case 'object': break;
    default: throw new Refusal('not-data', `A ${typeof v} cannot be written down.`, 'Give text, numbers, yes or no, lists, or named fields.');
  }
  if (v === null) return 'null';
  if (deep >= MAX_NEST) throw new Refusal('too-deep', `This is nested more than ${MAX_NEST} deep.`, 'Say it in flatter parts.');
  if (Array.isArray(v)) {
    let out = '[';
    for (let i = 0; i < v.length; i++) out += (i ? ',' : '') + write((v as readonly unknown[])[i], deep + 1);
    return `${out}]`;
  }
  const o = v as Readonly<Record<string, unknown>>;
  let out = '';
  for (const k of Object.keys(o).sort()) { const x = o[k]; if (x !== undefined) out += `${out ? ',' : ''}${JSON.stringify(k)}:${write(x, deep + 1)}`; }
  return `{${out}}`;
};
/**
 * JSON with sorted keys, undefined members dropped, -0 written 0. Refuses NaN, Infinity, functions, bigint, and anything nested past 64.
 * In a list, where dropping would move the rest, undefined is written null, as JSON has it.
 */
export function canonical(v: unknown): string { return write(v, 0); }
/** sha256 of UTF-8 text, 64 hex. */
export function sha256(text: string): Hex { return sha256Hex(text); }
/** Content key of any value: 16 hex. For local keys, never for commit ids. */
export function short(v: unknown): string { return sha256Hex(write(v, 0)).slice(0, 16); }
/** Code-unit order. Never localeCompare: it depends on the reader's locale. */
export function by(a: string, b: string): -1 | 0 | 1 { return a < b ? -1 : a > b ? 1 : 0; }
export function uniq(xs: Iterable<string>): string[] { return [...new Set(xs)].sort(by); }
/** A name as it is looked up: whichever apostrophe, quotes, dash and capitals it was typed with. */
export const plainly = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[\u2018\u2019\u02bc\u2032\u0060\u00b4]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').trim();
/** Of some names, the one that was most likely meant by one that is not among them: the fewest letters away, where one is not within the other. Null where none is near. */
export function likeliest(said: string, names: Iterable<string>): string | null {
  const a = plainly(said).slice(0, 60); let best: string | null = null, least = Infinity;
  if (a.length < 2) return null;
  for (const n of uniq(names)) {
    const b = plainly(n).slice(0, 80), most = Math.floor(Math.max(a.length, b.length) / 3), within = (a.length > 2 && b.includes(a)) || (b.length > 3 && a.includes(b));
    if (b === '' || (!within && Math.abs(a.length - b.length) > most)) continue;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min((row[j] as number) + 1, (next[j - 1] as number) + 1, (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next; }
    const far = row[b.length] as number;
    if ((within || far <= most) && far < least) { best = n; least = far; }
  }
  return best;
}

// ── keys ────────────────────────────────────────────────────────────────────────────────

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** did:key for a public key (secp256k1, even y). */
export function didKey(pub: Pubkey): string {
  if (!HEX64.test(pub)) throw new Refusal('not-a-key', 'That is not a public key.', 'A public key is 64 characters, 0 to 9 and a to f.');
  // 0xe7 0x01 marks a secp256k1 key; 0x02 says its y is even. The first byte is not zero, so no leading ones are needed.
  let n = BigInt(`0xe70102${pub}`), out = '';
  while (n > 0n) { out = (B58[Number(n % 58n)] ?? '') + out; n /= 58n; }
  return `did:key:z${out}`;
}
/** How the id of every walker begins, who is nobody in the lore. */
export const WALKER = 'walker:';
/** What a walker who is no one in the lore is called, in a run and in the claims it leaves. An id that begins so belongs to a key, and to no other. */
export function visitorId(pub: string): Id { return `${WALKER}${pub.toLowerCase().replace(/[^0-9a-z]/g, '').slice(0, 12)}`; }
const keysFrom = (priv: Hex, name: string): Keys => { const pub = getNostrPubkey(priv); return Object.freeze({ pub, priv, did: didKey(pub), name }); };
const voices = new Map<string, Keys>();
/** Keys for a named voice, from a public phrase. Anyone can derive them: for packs, tests and demonstrations only. */
export function voice(name: string): Keys {
  let k = voices.get(name);
  if (!k) voices.set(name, k = keysFrom(sha256Hex(`pluriverse voice: ${name}`), name));
  return k;
}
/** What a key was called when this page derived it from its public phrase, if it was. */
export function voiceOf(pub: Pubkey): string | undefined { for (const k of voices.values()) if (k.pub === pub) return k.name; return undefined; }
/** Fresh private keys from the platform's random source. */
export function newKeys(name: string): Keys {
  for (;;) {
    let priv = '';
    for (const b of globalThis.crypto.getRandomValues(new Uint8Array(32))) priv += b.toString(16).padStart(2, '0');
    // One number in 2^128 is not a key.
    try { return keysFrom(priv, name); } catch { /* draw again */ }
  }
}
const proofOf = (name: string, priv: Hex): string => sha256Hex(`pluriverse key: ${JSON.stringify(name)} ${priv}`).slice(0, 8);
/** Keys as text a person can put away, and back. Refuses text that is not that. */
export function writeKeys(k: Keys): string {
  return `This is the key to a world. Whoever holds it can speak as you, so keep it where nobody else looks.\nname: ${JSON.stringify(k.name)}\nkey: ${k.priv}\ncheck: ${proofOf(k.name, k.priv)}\n`;
}
export function readKeys(text: string): Keys {
  // A mail program puts > before what it quotes. Each line is read by itself, so that a very long paste is only long.
  const lines = text.split('\n').map((l) => l.replace(/^[\s>]+/, '')), first = (shape: RegExp): string | undefined => { for (const l of lines) { const m = shape.exec(l); if (m) return m[1]; } return undefined; };
  const key = first(/^key:\s*([0-9a-fA-F]{64})\b/)?.toLowerCase(), said = first(/^name:\s*("(?:[^"\\]|\\.)*")/), check = first(/^check:\s*([0-9a-fA-F]{8})\b/)?.toLowerCase();
  if (key === undefined || said === undefined || check === undefined) throw new Refusal('not-a-key', 'That is not a saved key.', 'Paste the whole of what was saved: the lines that begin name, key and check.');
  let name: unknown;
  try { name = JSON.parse(said); } catch { name = null; }
  if (typeof name !== 'string' || proofOf(name, key) !== check) throw new Refusal('damaged-key', 'That key was copied with a mistake in it.', 'Copy it again from where it was saved.');
  try { return keysFrom(key, name); } catch { throw new Refusal('damaged-key', 'That is not a number a key can be.', 'Copy it again from where it was saved.'); }
}

// ── what may enter ──────────────────────────────────────────────────────────────────────

const HEX64 = /^[0-9a-f]{64}$/, SIG = /^[0-9a-f]{128}$/, HASH = /^[0-9a-f]{8,64}$/, DOT = /^[0-9a-f]{64}\/(?:0|[1-9][0-9]{0,3})$/;
type Obj = Readonly<Record<string, unknown>>;
class Wrong extends Error { constructor(message: string, readonly next: string) { super(message); } }
const bad = (why: string, next: string): never => { throw new Wrong(why, next); };
const obj = (v: unknown, what: string): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : bad(`${what} is not a set of named fields.`, 'Send it as it was made.'));
const list = (v: unknown, what: string, most: number, least = 0): readonly unknown[] => {
  if (!Array.isArray(v)) return bad(`${what} is not a list.`, 'Send it as it was made.');
  if (v.length > most) return bad(`${what} has ${v.length} entries; ${most} is the most.`, 'Say it in more than one part.');
  if (v.length < least) return bad(`${what} is empty.`, 'Leave it out, or put something in it.');
  return v as readonly unknown[];
};
const only = (o: Obj, what: string, known: ReadonlySet<string>): void => { for (const k of Object.keys(o)) if (!known.has(k)) bad(`${what} has a field nobody here knows: ${k.slice(0, 40)}.`, 'Send only the fields the format has.'); };
const fields = (s: string): ReadonlySet<string> => new Set(s.split(' '));
const hex = (v: unknown, what: string, shape = HEX64): string => (typeof v === 'string' && shape.test(v) ? v : bad(`${what} is not written as 0 to 9 and a to f, in full.`, 'Send it in lower case, as it was made.'));
const text = (v: unknown, what: string, most: number = LIMITS.text, least = 0): string => {
  if (typeof v !== 'string') return bad(`${what} is not text.`, 'Send it as text.');
  if (v.length > most) return bad(`${what} is ${v.length} characters long; ${most} is the most.`, 'Break it into parts.');
  return v.length < least ? bad(`${what} is empty.`, 'Give it at least one letter.') : v;
};
const id = (v: unknown, what: string): string => (typeof v === 'string' && ID_SHAPE.test(v) ? v : bad(`${what} is not a name an entry can have: ${show(v)}.`, 'Use a to z, 0 to 9 and : _ ~ . - with a letter or number first, 120 at most.'));
const pred = (v: unknown, what: string): string => (typeof v === 'string' && P_SHAPE.test(v) ? v : bad(`${what} is not a question a claim can answer: ${show(v)}.`, 'Use a to z, 0 to 9 and - with a letter first, 64 at most.'));
const whole = (v: unknown, what: string, least: number, most: number = Number.MAX_SAFE_INTEGER): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= least && v <= most ? v : bad(`${what} is not a whole number from ${least} to ${most}.`, 'Give a whole number in that range.'));
const oneOf = (v: unknown, what: string, words: readonly string[]): void => { if (typeof v !== 'string' || !words.includes(v)) bad(`${what} is ${show(v)}.`, `It can be ${words.join(', ')}.`); };
const show = (v: unknown): string => { const s = typeof v === 'string' ? JSON.stringify(v) : Array.isArray(v) ? 'a list' : v === null ? 'nothing' : typeof v === 'object' ? 'a set of fields' : String(v); return s.length > 44 ? `${s.slice(0, 40)}...` : s; };
const rising = (v: unknown, what: string, most: number, least = 0): readonly string[] => {
  const xs = list(v, what, most, least);
  xs.forEach((x, i) => { hex(x, `An entry of ${what.toLowerCase()}`); if (i > 0 && !((xs[i - 1] as string) < (x as string))) bad(`${what} are not in order, or one is there twice.`, 'Sort them and keep each once.'); });
  return xs as readonly string[];
};
const dots = (v: unknown, what: string, least = 0): void => { for (const d of list(v, what, LIMITS.over, least)) if (typeof d !== 'string' || !DOT.test(d)) bad(`${what} names ${show(d)}, which is not a saying.`, 'A saying is named by its commit, a stroke, and its place in it.'); };
const some = (o: Obj, k: string, check: (v: unknown) => void): void => { if (o[k] !== undefined) check(o[k]); };

const REF = fields('ref as');
/** A value: nested at most LIMITS.depth, where a bare word is 0 and {ref} is 1. */
const value = (v: unknown, what: string, deep = 0): void => {
  if (v === null || typeof v === 'boolean' || typeof v === 'number') return;
  if (typeof v === 'string') { text(v, what); return; }
  if (typeof v !== 'object') { bad(`${what} is not data.`, 'Give text, a number, yes or no, a list, or named fields.'); return; }
  if (deep >= LIMITS.depth) bad(`${what} is nested more than ${LIMITS.depth} deep.`, 'Give the inner part an entry of its own and point at it.');
  if (Array.isArray(v)) { for (const x of v) value(x, what, deep + 1); return; }
  const o = v as Obj;
  if (o['ref'] !== undefined) {
    id(o['ref'], `${what}: ref`); only(o, `${what}: a ref`, REF);
    some(o, 'as', (x) => { text(x, `${what}: as`, LIMITS.id); });
    return;
  }
  for (const k of Object.keys(o)) { text(k, `${what}: a field`, LIMITS.id); if (o[k] !== undefined) value(o[k], what, deep + 1); }
};

const SAY = fields('op s p o t in m axiom over because ratify'), UNSAY = fields('op over ratify'), SAME = fields('op a b over'), LAW = fields('op law over'), HOLD = fields('op dots why'), RATIFY = fields('op u dots');
const LAWS: Readonly<Record<string, ReadonlySet<string>>> = { one: fields('k p'), order: fields('k p q via back'), acyclic: fields('k p'), never: fields('k a b why'), solid: fields('k p') };
const law = (v: unknown): void => {
  const l = obj(v, 'A law'), k = l['k'], known = typeof k === 'string' && Object.hasOwn(LAWS, k) ? LAWS[k] : undefined;
  if (!known) { bad(`There is no law of the kind ${show(k)}.`, `A law is ${Object.keys(LAWS).join(', ')}.`); return; }
  only(l, 'A law', known);
  if (k === 'never') {
    for (const side of ['a', 'b']) { const x = list(l[side], `Side ${side} of a law`, 2, 2); pred(x[0], `Side ${side} of a law`); value(x[1], `Side ${side} of a law`); }
    some(l, 'why', (x) => { text(x, 'The reason of a law'); });
    return;
  }
  pred(l['p'], 'What a law is about');
  if (k === 'order') {
    pred(l['q'], 'What a law is about'); some(l, 'via', (x) => { pred(x, 'What a law follows'); });
    some(l, 'back', (x) => { if (x !== true || l['via'] === undefined) bad('A law runs back only along a link.', 'Give it a via, or leave back out.'); });
  }
};
const op = (v: unknown, i: number): void => {
  const o = obj(v, `Op ${i}`), at = `Op ${i}`;
  switch (o['op']) {
    case 'say':
      only(o, at, SAY); id(o['s'], `${at}: its subject`); pred(o['p'], `${at}: its predicate`);
      if (o['o'] === undefined) bad(`${at} says nothing: it has no value.`, 'Give it one, or take the claim back.');
      value(o['o'], `${at}: its value`);
      some(o, 't', (t) => {
        const span = list(t, `${at}: its years`, 2, 2);
        for (const y of span) if (y !== null) whole(y, `${at}: a year`, -Number.MAX_SAFE_INTEGER);
        if (typeof span[0] === 'number' && typeof span[1] === 'number' && span[0] >= span[1]) bad(`${at} ends before it begins.`, 'Years run from the first up to, and not into, the second.');
      });
      some(o, 'in', (x) => { id(x, `${at}: where it holds`); });
      some(o, 'm', (x) => { oneOf(x, `${at}: how sure it is`, ['Asserted', 'Hypothetical', 'Counterfactual']); });
      some(o, 'axiom', (x) => { if (x !== true) bad(`${at}: a claim is a founding claim or it is not.`, 'Write axiom: true, or leave it out.'); });
      some(o, 'over', (x) => { dots(x, `${at}: what it replaces`); }); some(o, 'because', (x) => { dots(x, `${at}: what it rests on`); });
      some(o, 'ratify', (x) => { hex(x, `${at}: the universe it ratifies for`); });
      return;
    case 'unsay': only(o, at, UNSAY); dots(o['over'], `${at}: what it takes back`, 1); some(o, 'ratify', (x) => { hex(x, `${at}: the universe it ratifies for`); }); return;
    case 'same': {
      only(o, at, SAME);
      const a = id(o['a'], `${at}: a name`), b = id(o['b'], `${at}: a name`);
      if (a === b) bad(`${at} says ${a} is ${a}.`, 'Give two different names.');
      for (const x of [a, b]) if (x === WORLD || PREDICATES.has(x)) bad(`${at}: ${x} is part of the grammar, and cannot be another name for something.`, 'Give the thing a name of its own first.');
      some(o, 'over', (x) => { dots(x, `${at}: what it replaces`); });
      return;
    }
    case 'law': only(o, at, LAW); law(o['law']); some(o, 'over', (x) => { dots(x, `${at}: what it replaces`); }); return;
    case 'hold': only(o, at, HOLD); dots(o['dots'], `${at}: what it lets stand`, 1); some(o, 'why', (x) => { text(x, `${at}: its reason`); }); return;
    case 'ratify': only(o, at, RATIFY); hex(o['u'], `${at}: the universe it ratifies for`); dots(o['dots'], `${at}: what it ratifies`, 1); return;
    default: bad(`${at} is of a kind nobody here knows: ${show(o['op'])}.`, 'An op is say, unsay, same, law, hold or ratify.');
  }
};

const POINT = (v: unknown, what: string, n: number): void => { for (const x of list(v, what, n, n)) whole(x, what, -Number.MAX_SAFE_INTEGER); };
const DRIVERS = ['person', 'model', 'rule'], CAUSES = ['chance', 'law', 'love'], RELATIONS = ['extends', 'forks', 'merges', 'redefines', 'references', 'translates', 'reuses'];
const PLAY = fields('engine u heads place year through out from clock cast ticks log did to part'), CAST = fields('who driver at carries name wears did by');
const INTENT: Readonly<Record<string, ReadonlySet<string>>> = { walk: fields('do x z'), look: fields('do on'), go: fields('do to'), stop: fields('do'), deed: fields('do deed on') };
const intent = (v: unknown): void => {
  const o = obj(v, 'An intent'), k = o['do'], known = typeof k === 'string' && Object.hasOwn(INTENT, k) ? INTENT[k] : undefined;
  if (!known) { bad(`Nobody can ${show(k)}.`, `An intent is ${Object.keys(INTENT).join(', ')}.`); return; }
  only(o, 'An intent', known);
  if (k === 'walk') { whole(o['x'], 'A step', -100, 100); whole(o['z'], 'A step', -100, 100); }
  if (k === 'look') id(o['on'], 'What was looked at');
  if (k === 'go') { if (Array.isArray(o['to'])) POINT(o['to'], 'Where it went', 2); else id(o['to'], 'Where it went'); }
  if (k === 'deed') { id(o['deed'], 'A deed'); some(o, 'on', (x) => { id(x, 'What a deed was done to'); }); }
};
const play = (v: unknown): void => {
  const p = obj(v, 'The run'); only(p, 'The run', PLAY);
  text(p['engine'], 'The engine of the run', LIMITS.id, 1); hex(p['u'], 'The universe of the run'); rising(p['heads'], 'The heads of the run', LIMITS.over, 1);
  id(p['place'], 'The place of the run'); whole(p['year'], 'The year of the run', -Number.MAX_SAFE_INTEGER); some(p, 'through', (x) => { id(x, 'Whose telling the run was read in'); });
  for (const k of list(p['out'], 'What the run left out', LIMITS.logEntries)) hex(k, 'A claim the run left out', HASH);
  hex(p['from'], 'Where the run began', HASH); hex(p['to'], 'Where the run ended', HASH);
  whole(p['clock'], 'The clock of the run', 0); const ticks = whole(p['ticks'], 'The length of the run', 0, LIMITS.playTicks);
  for (const x of list(p['cast'], 'The cast of the run', LIMITS.bodies)) {
    const m = obj(x, 'One of the cast'); only(m, 'One of the cast', CAST); id(m['who'], 'One of the cast'); some(m, 'driver', (x) => { oneOf(x, 'Who drove one of the cast', DRIVERS); });
    some(m, 'at', (y) => { POINT(y, 'Where one of the cast began', 3); }); some(m, 'name', (y) => { text(y, 'The name of one of the cast', LIMITS.id); });
    some(m, 'carries', (y) => { for (const z of list(y, 'What one of the cast carries', LIMITS.bodies)) id(z, 'What one of the cast carries'); });
    some(m, 'wears', (y) => { const w = obj(y, 'What one of the cast wears'); for (const k of Object.keys(w)) value(w[k], 'What one of the cast wears', 1); });
    some(m, 'did', (y) => { for (const z of list(y, 'What one of the cast had done', LIMITS.ops)) text(z, 'What one of the cast had done', LIMITS.id * 2 + 1); });
    some(m, 'by', (y) => { hex(y, 'Whose key drove one of the cast'); });
  }
  some(p, 'part', (x) => { id(x, 'Whose part of the run it is'); });
  let last = 0;
  for (const x of list(p['log'], 'The log of the run', LIMITS.logEntries)) {
    const e = list(x, 'An entry of the log', 3, 3), at = whole(e[0], 'The tick of an entry', 0, ticks); id(e[1], 'Who an entry is about'); intent(e[2]);
    if (at < last) bad('The log of the run goes back in time.', 'Send its entries in the order they happened.');
    last = at;
  }
  for (const x of list(p['did'], 'The deeds of the run', LIMITS.logEntries)) { const d = list(x, 'A deed of the run', 3, 3); id(d[0], 'Who did a deed'); id(d[1], 'A deed'); if (d[2] !== null) id(d[2], 'What a deed was done to'); }
};

const passes = (check: () => void): boolean => { try { check(); return true; } catch (e) { if (e instanceof Wrong || e instanceof Refusal) return false; throw e; } };
/** Whether what came from outside is one intent and nothing else. */
export const isIntent = (v: unknown): v is Intent => passes(() => { intent(v); });
/** Whether a commit could hold it. Anybody may write the rules a run goes by, and a rule can make of its parts what nobody could say. */
export const sayable = (v: Op): boolean => passes(() => { op(v, 0); canonical(v); });
/** Whether what came from outside has the shape of a run. It says nothing of whether the run is true. */
export const isPlay = (v: unknown): v is PlayRecord => passes(() => { play(v); });

const COMMIT = fields('v parents author ops note cause driver director links play'), CHARTER = fields('v name by keepers quorum public from how why salt'), HEAD = fields('v u heads seq by'), LINK = fields('rel to'), FROM = fields('u heads');
const version = (o: Obj): void => { if (o['v'] !== 1) bad(`This is written in version ${show(o['v'])} of the format.`, 'Only version 1 can be read here. Look for a newer copy of the engine.'); };
const commitShape = (o: Obj): void => {
  only(o, 'The commit', COMMIT); version(o); rising(o['parents'], 'Parents', LIMITS.parents); hex(o['author'], 'The author');
  list(o['ops'], 'The commit', LIMITS.ops).forEach(op);
  some(o, 'note', (x) => { text(x, 'The note'); }); some(o, 'cause', (x) => { oneOf(x, 'The cause', CAUSES); }); some(o, 'driver', (x) => { oneOf(x, 'Who decided', DRIVERS); });
  some(o, 'director', (x) => { hex(x, 'The director'); });
  some(o, 'links', (x) => { for (const l of list(x, 'The citations', LIMITS.over)) { const k = obj(l, 'A citation'); only(k, 'A citation', LINK); oneOf(k['rel'], 'A citation', RELATIONS); hex(k['to'], 'What is cited'); } });
  some(o, 'play', play);
};
const charterShape = (o: Obj): void => {
  only(o, 'The charter', CHARTER); version(o); text(o['name'], 'The name of the universe', LIMITS.id, 1); const founder = hex(o['by'], 'The founder');
  const keepers = rising(o['keepers'], 'Keepers', LIMITS.keepers, 1);
  if (!keepers.includes(founder)) bad('Whoever founds a universe must be one of its keepers.', 'Add the founder to the keepers.');
  whole(o['quorum'], 'How many keepers must agree', 1, keepers.length);
  some(o, 'public', (x) => { if (x !== true) bad('A universe is public or it is not.', 'Write public: true, or leave it out.'); });
  oneOf(o['how'], 'How the universe began', ['root', 'fork', 'converge']);
  const from = o['from'] === undefined ? [] : list(o['from'], 'What the universe came from', LIMITS.parents, 1);
  for (const x of from) { const f = obj(x, 'What the universe came from'); only(f, 'What the universe came from', FROM); hex(f['u'], 'What the universe came from'); rising(f['heads'], 'The heads it left at', LIMITS.over, 1); }
  if (o['how'] === 'root' ? from.length > 0 : o['how'] === 'fork' ? from.length !== 1 : from.length === 0) bad('How the universe began and what it came from do not agree.', 'A root comes from nothing, a fork from one universe, a convergence from one or more.');
  some(o, 'why', (x) => { text(x, 'The reason for the universe'); }); text(o['salt'], 'The salt', LIMITS.id);
};
const headShape = (o: Obj): void => { only(o, 'The head', HEAD); version(o); hex(o['u'], 'The universe'); rising(o['heads'], 'Heads', LIMITS.over, 1); whole(o['seq'], 'The count of the head', 0); hex(o['by'], 'The keeper'); };

/** Size and depth first, without recursion, so that nothing sent from outside can exhaust the stack or the memory of whoever looks at it. */
const measure = (v: unknown): void => {
  const deepest = LIMITS.depth + 6, todo: unknown[] = [v], depth: number[] = [0];
  let bytes = 0;
  while (todo.length > 0) {
    const x = todo.pop(), d = depth.pop() ?? 0;
    bytes += 1;
    if (typeof x === 'string') bytes += x.length;
    else if (typeof x === 'number') { if (!Number.isFinite(x)) bad('It has a number in it that is not one.', 'Give finite numbers.'); }
    else if (typeof x === 'object' && x !== null) {
      if (d >= deepest) bad(`It is nested more than ${deepest} deep.`, 'Say it in flatter parts.');
      const plain = Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null;
      if (!plain) bad('It has something in it that is not data.', 'Send plain data.');
      if (Array.isArray(x)) { if (x.length > LIMITS.commitBytes) bytes = Infinity; else for (const y of x) { todo.push(y); depth.push(d + 1); } }
      else for (const k of Object.keys(x)) {
        if (k === '__proto__') bad('It has a field called __proto__.', 'Give the field another name.');
        bytes += k.length + 3; todo.push((x as Obj)[k]); depth.push(d + 1);
      }
    } else if (x !== null && typeof x !== 'boolean' && x !== undefined) bad('It has something in it that is not data.', 'Send plain data.');
    if (bytes > LIMITS.commitBytes) bad(`It is larger than ${LIMITS.commitBytes} bytes.`, 'Say it in more than one commit.');
  }
};
/** How many bytes a text takes when it is written down. */
export const utf8 = (s: string): number => { let n = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c < 0xdc00 ? (i++, 4) : 3; } return n; };

/** Things made or checked by this module, whole and frozen since: they need not be checked twice. */
const sound = new WeakSet<object>();
export const isSound = (x: unknown): boolean => typeof x === 'object' && x !== null && sound.has(x);
/** Frozen, with fields in the order they are hashed in: whoever sent it, and in whatever order, whoever goes through its fields goes through them alike. */
const still = <T>(v: T): T => {
  if (typeof v !== 'object' || v === null) return (Object.is(v, -0) ? 0 : v) as T;
  if (Array.isArray(v)) return Object.freeze(Array.from(v, (x: unknown) => still(x))) as T;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v).sort()) { const x = (v as Obj)[k]; if (x !== undefined) out[k] = still(x); }
  return Object.freeze(out) as T;
};
/** A frozen copy of something that has passed its check, so that nobody who still holds the original can change what was checked. */
export function keep<T extends Commit | Charter | Head>(x: T): T {
  if (sound.has(x)) return x;
  const own = still(x);
  sound.add(own);
  return own;
}

/** What a name is signed over: the key and the name together, so that neither can be moved to another. */
const calling = (c: Omit<Called, 'sig'>): Hex => sha256(`plv name\n${canonical({ by: c.by, n: c.n, name: c.name })}`);
/** What a walker is called who has not said a name. It is not a name, and is not handed on as one. */
export const NAMELESS = 'A walker';
/** What a key calls itself, for others to be told. */
export function makeCalled(keys: Keys, n: number): Called { const body = { by: keys.pub, name: keys.name.slice(0, LIMITS.id), n }; return Object.freeze({ ...body, sig: schnorrSign(calling(body), keys.priv) }); }
export function checkCalled(x: unknown): Checked {
  try {
    const o = obj(x, 'This'); only(o, 'A name', fields('by name n sig')); hex(o['by'], 'The key it is for'); text(o['name'], 'A name', LIMITS.id, 1); whole(o['n'], 'Its count', 0);
    if (!schnorrVerify(hex(o['sig'], 'Its signature', SIG), calling(o as unknown as Called), o['by'] as string)) bad('The key it names did not say it. Nobody can name another.', 'Ask for it again from whoever goes by it.');
    return { ok: true };
  } catch (e) { return e instanceof Wrong || e instanceof Refusal ? { ok: false, why: e.message, next: e.next } : { ok: false, why: 'It could not be read.', next: 'Send plain data, as it was made.' }; }
}
const bodyOf = (o: Obj): Obj => { const body: Record<string, unknown> = {}; for (const k of Object.keys(o)) if (k !== 'id' && k !== 'sig') body[k] = o[k]; return body; };
const shaped = (body: Obj, shape: (o: Obj) => void): string => {
  measure(body); shape(body);
  const written = canonical(body);
  if (utf8(written) > LIMITS.commitBytes) bad(`It is larger than ${LIMITS.commitBytes} bytes.`, 'Say it in more than one commit.');
  return written;
};
const checked = (x: unknown, shape: (o: Obj) => void, signer: 'author' | 'by'): Checked => {
  if (isSound(x)) return { ok: true };
  try {
    measure(x);
    const o = obj(x, 'This'), body = bodyOf(o), written = shaped(body, shape);
    if (hex(o['id'], 'Its id') !== sha256(written)) bad('Its id is not the hash of what it says.', 'It was changed after it was made. Ask for it again from whoever made it.');
    if (!schnorrVerify(hex(o['sig'], 'Its signature', SIG), o['id'] as string, body[signer] as string)) bad('Whoever it names did not sign it.', 'Ask for it again from whoever made it.');
    return { ok: true };
  } catch (e) {
    if (e instanceof Wrong) return { ok: false, why: e.message, next: e.next };
    if (e instanceof Refusal) return { ok: false, why: e.message, next: e.next };
    return { ok: false, why: 'It could not be read.', next: 'Send plain data, as it was made.' };
  }
};
/** Makes, checks the shape of and signs one thing. What it refuses it refuses with the words a reader of it would have used. */
const signed = <T>(raw: Obj, shape: (o: Obj) => void, keys: Keys): T => {
  let written: string, body: Obj;
  try { measure(raw); body = still(raw); written = shaped(body, shape); } catch (e) { if (e instanceof Wrong) throw new Refusal('malformed', e.message, e.next); throw e; }
  const name = sha256(written), out = Object.freeze({ ...body, id: name, sig: schnorrSign(name, keys.priv) });
  sound.add(out);
  return out as T;
};
/** The id a commit would have, without signing it. */
export function commitId(body: Omit<CommitBody, 'v' | 'author'>, author: Pubkey): Hex {
  try { return sha256(shaped({ ...body, v: 1, author, parents: uniq(body.parents) }, commitShape)); } catch (e) { if (e instanceof Wrong) throw new Refusal('malformed', e.message, e.next); throw e; }
}
export function makeCommit(body: Omit<CommitBody, 'v' | 'author'>, keys: Keys): Commit { return signed({ ...body, v: 1, author: keys.pub, parents: uniq(body.parents) }, commitShape, keys); }
/** Founded by these keys, which must be among the keepers. Keepers are sorted and made distinct. */
export function makeCharter(body: Omit<CharterBody, 'v' | 'by'>, keys: Keys): Charter {
  const from = body.from?.map((f) => ({ u: f.u, heads: uniq(f.heads) }));
  return signed({ ...body, v: 1, by: keys.pub, keepers: uniq(body.keepers), ...(from ? { from } : {}) }, charterShape, keys);
}
export function makeHead(body: Omit<HeadBody, 'v' | 'by'>, keys: Keys): Head { return signed({ ...body, v: 1, by: keys.pub, heads: uniq(body.heads) }, headShape, keys); }
/** Whether something that goes by the id of what is here says what that says. How it is signed does not matter: the id is the hash of the rest. */
export function alike(x: unknown, held: Commit | Charter | Head): boolean {
  if (x === held) return true;
  try { return canonical(bodyOf(obj(x, 'This'))) === canonical(bodyOf(held as unknown as Obj)); } catch { return false; }
}
/**
 * Nothing from outside enters a store without this. In order: size in bytes, depth (iterative), shape, id, signature; all sizes from LIMITS.
 * Keys, ids and signatures match ^[0-9a-f]+$ exactly, so one key cannot appear as two. Subjects match ID_SHAPE, predicates P_SHAPE.
 * `same` never names @world or a predicate. No unknown fields.
 */
export function checkCommit(c: unknown): Checked { return checked(c, commitShape, 'author'); }
/** by among the keepers; keepers sorted and distinct; 1 <= quorum <= keepers.length. */
export function checkCharter(c: unknown): Checked { return checked(c, charterShape, 'by'); }
export function checkHead(h: unknown): Checked { return checked(h, headShape, 'by'); }

let grammar: Commit | undefined;
/** The one commit every world shares: the laws of the grammar. Same id for everyone, signed by a public voice. Its laws are founding claims. */
export function grammarCommit(): Commit {
  return grammar ??= makeCommit({ parents: [], ops: GRAMMAR.map((l) => ({ op: 'law', law: l })), note: 'What strangers have in common is a grammar.' }, voice('the grammar'));
}
