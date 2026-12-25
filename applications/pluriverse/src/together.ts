/**
 * Walking together: one run on several machines, with nobody in the middle.
 *
 * Two to four people, or agents, step into the same universe at the same heads, each driving a being of their own. Everybody works out the whole run, and sends only
 * their own intents, each under the number of the turn it was given in. A run is the same wherever the same turns are given, so nothing else has to be sent.
 *
 * There are two copies of the run here. The settled one has only turns that everybody has spoken for, and is what is hashed, kept and compared. The other runs on
 * ahead of it, with your own steps as you take them and everyone else going on as they were last known to. When a turn of theirs comes that was not foreseen, it
 * goes back to the settled one and is run forward again, all between two pictures.
 *
 * Losing each other is a fork. Whoever is silent for six seconds, leaves, or comes to another world from the same steps is out of it, and each goes on alone from the
 * last turn they agree on, in a run that is as true as the other's. When some are still in step they first agree how much was heard of whoever is gone, and hand each
 * other what one of them missed.
 *
 * Nothing that comes over a channel is believed for having come. Every letter is signed; a turn is taken only from the key that drives that being, once, in order,
 * and no further ahead than anybody can be. What is refused is counted, by name where the name is proven.
 *
 * Proving who signed takes milliseconds, and anybody on the channel can send letters by the thousand. So whoever asked gives everybody who comes a word that only
 * they can read, and each letter of a walk bears a mark made with it, which takes no time to look at. Those that bear it are read first, each walker's in a line of
 * their own. A stranger can fill only the line where strangers stand.
 *
 * Time here is counted in calls of tick() and beat(), twenty to a second. There is no clock in this file.
 */
import { generateContentKey, generateKeyPair, schnorrSign, schnorrVerify, unwrapKey, wrapKeyForRecipient } from '@interego/core/crypto';
import type { EncryptionKeyPair, WrappedKey } from '@interego/core/crypto';
import type { CastMember, Driver, Hex, Id, Intent, Keys, Percept, Place, Pubkey, Sim, SimEvent, UniverseId, V3, Val, World } from './types.js';
import type { Channel } from './fed.js';
import type { Beginning } from './replay.js';
import type { Landed, Session } from './engine.js';
import { Refusal, WALKER, by, canonical, isIntent, isPlay, newKeys, sha256, short, uniq, visitorId } from './bytes.js';
import { createSim, standWith } from './sim.js';
import { ENGINE, LIMITS } from './vocab.js';

/** How many walk together at most. */
export const COMPANY = 4;
/** Turns one may run on without the others, and calls of tick() after which somebody who has not been heard is lost: six seconds. */
const AHEAD = 120, SILENT = 120;
/** Turns between two letters when there is nothing new, and when there is. A narrow road carries about nineteen pieces a second for everything that goes over it. */
const EASY = 4, QUICK = 2;
/** How long one hears both, when one of two has lost the other, before taking a side. */
const DOUBT = 40;
/** So many turns nearer somebody has to come who is far behind, to be waited for once more. */
const NEARER = 8;
/** Turns between two hashes that are compared: five seconds. */
const CHECK = 100;
/** Letters looked into at each tick, letters that wait, and the longest one that is opened. Proving who wrote one takes a few milliseconds. */
const LOOKS = 6, WAITING = 64, LETTER = 32768;
/** Letters of one walker that wait, and the longest that is looked at for its mark: they are far shorter. */
const LINE = 24, NEAR = 16384;
/** How many signatures of one and the same letter wait. */
const COPIES = 4;
/** Letters from nobody known, in five seconds, that are too many; and how many of theirs are looked into at a time from then on. */
const NOISE = 600, FEWER = 2;
/** Letters a walker may send in five seconds, about twice what anybody needs. */
const MANY = 120;
/** How often in five seconds one may set out for something, which has every machine here look for a way. Whoever takes somebody's word for it allows a few more. */
const ERRANDS = 20, LENIENT = 4;
/** What one may say at once, and how much in five seconds. */
const WORDS = 200, LINES = 6;
/** Beats between two askings, and after which an asking nobody repeats has lapsed. */
const AGAIN = 20, LAPSE = 160, ASKS = 16, HOLDS = 2 * AGAIN;
/** How a walk goes and how its letters are written. Two who differ in it cannot be in one run, so an asking says it, and binds the place it names to it. A page from before this was said finds that the place comes out otherwise, and says so. */
const SPEECH = `${ENGINE} 2`;
const bound = (from: Hex): Hex => sha256(`pluriverse walk, ${SPEECH}\n${from}`);

/** What everybody has to have the same of, before it can be one run. */
export type Ground = Omit<Beginning, 'clock' | 'cast'> & { /** Hash of the place. */ readonly from: Hex };
export type Terms = Beginning & { readonly from: Hex };
/** What this needs of whoever holds the universes. */
export interface Hearth {
  readonly me: () => Keys;
  /** Left out where nobody has said whether a person or a model decides here. The others are told as much. */
  readonly driver?: Driver | undefined;
  /** Whether others are given this universe when they lack it. */
  readonly shares: (u: UniverseId) => boolean;
  /** What has to come before a run can begin there, or null when all of it is here. */
  readonly lacks: (at: Ground) => string | null;
  /** The place, as it comes out here. */
  readonly place: (at: Ground) => Place;
  /** Firm ground at a point of a place, or near it. */
  readonly ashore: (place: Place, at: V3) => V3;
  /** A run with these people in it, of which `who` keeps only their own part. */
  readonly begin: (terms: Terms, who: Id) => Session;
}

/** Somebody asking others to walk with them. */
export interface Ask {
  readonly id: string; readonly by: Pubkey; readonly name: string; readonly yours: boolean;
  readonly u: UniverseId; readonly place: Id; readonly year: number;
  /** How many others it takes before they set out by themselves, and who has said they will come. */
  readonly want: number; readonly coming: readonly { readonly by: Pubkey; readonly name: string }[];
  /** Whether you have said you will come. */
  readonly joined: boolean;
  /** What has to come over first, in a sentence. Null: everything is here. */
  readonly need: string | null;
  /** Why you cannot go with them whatever comes over, and what would help. Null: you can. */
  readonly cannot: string | null;
}
/** Why somebody is not in step any more. `apart`: they came to another world from the same steps. `word`: they said two things for one turn. `forged`: they wrote in somebody else's name. `theirs`: they have lost you. */
export type Parting = 'silent' | 'left' | 'apart' | 'word' | 'flood' | 'forged' | 'theirs' | 'told' | 'you';
export interface Walker {
  readonly who: Id; readonly by: Pubkey; readonly name: string; readonly you: boolean; /** What they say of themselves: a person, or a model. */ readonly driver?: Driver | undefined;
  /** In the same run as you, still. */
  readonly here: boolean; readonly why: Parting | null;
  /** Turns of theirs that have not come yet. */
  readonly behind: number;
}
/** What has happened among those who walk, and not in the world. Text is for reading aloud; `said` is somebody's own words, and not to be believed for being here. */
export interface News { readonly kind: 'began' | 'said' | 'lost' | 'alone' | 'ending' | 'ended' | 'unready' | 'noise'; readonly who?: Id; readonly by?: Pubkey; readonly name?: string; readonly text: string }
export type Offence = 'forged' | 'two-words' | 'early' | 'flood' | 'giant' | 'malformed' | 'another-run' | 'wrong-hash';
export interface Refused { readonly what: Offence; /** Whose key signed it. Null where that is not known. */ readonly name: string | null; readonly by: Pubkey | null; readonly times: number; readonly says: string }

type Raw = Readonly<Record<string, unknown>>;
const HEX64 = /^[0-9a-f]{64}$/, MARK = /^[0-9a-f]{16}$/, SIG = /^[0-9a-f]{128}$/;
const raw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown, most: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= most;
const isMark = (v: unknown): v is string => typeof v === 'string' && MARK.test(v);
const fresh = (): string => newKeys('walk').pub.slice(0, 16);
/** Somebody's words on one line, without what does not show. */
const line = (s: string, most: number): string => s.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, most);
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const nameIn = (v: unknown): string => (typeof v === 'string' ? line(v, 60) : '') || 'somebody';

// Letters. b is what is signed, as it stands: {"plv":"walk","s":"<signature of b>","b":{…}}, and among those who have a word ,"m":"<mark>" before the end.
const HEAD = '{"plv":"walk","s":"', MIDDLE = '","b":', START = HEAD.length + 128 + MIDDLE.length;
const digest = (b: string): Hex => sha256(`pluriverse walk\n${b}`);
const sealed = (k: Keys, body: Raw, word?: string | null): string => { const a = `${HEAD}${schnorrSign(digest(JSON.stringify(body)), k.priv)}${MIDDLE}${JSON.stringify(body)}`; return `${a}${word ? `,"m":"${markOf(word, a)}"` : ''}}`; };
/** What only those who have the word can put at the end of a letter. It says that one of them wrote it, and not which. It is made of the signature too, so that no copy with another one bears it. */
const markOf = (word: string, letter: string): string => sha256(`pluriverse mark\n${word}\n${letter}`).slice(0, 16), TAIL = ',"m":"0123456789abcdef"}'.length;
const marked = (word: string, text: string): boolean => { const at = text.length - TAIL; return at > START && markAt(text) === at && markOf(word, text.slice(0, at)) === text.slice(at + 6, at + 22); };
/** Where the mark begins, or the end of a letter that has none. What is signed ends with a brace, and a mark does not. */
const markAt = (text: string): number => { const at = text.length - TAIL; return text.endsWith('"}') && text.startsWith(',"m":"', at) ? at : text.length - 1; };
/** What of a letter is signed. */
const within = (text: string): string => text.slice(START, markAt(text));
const isPub = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(v);
interface Letter { readonly sig: string; readonly b: string; readonly body: Raw; readonly text: string }
function opened(text: string): Letter | null {
  const sig = text.slice(HEAD.length, HEAD.length + 128), b = within(text);
  if (!SIG.test(sig) || text.slice(HEAD.length + 128, START) !== MIDDLE || !text.endsWith('}')) return null;
  try { const body: unknown = JSON.parse(b); return raw(body) ? { sig, b, body, text } : null; } catch { return null; }
}
const signedBy = (l: Letter, key: Pubkey): boolean => { try { return schnorrVerify(l.sig, digest(l.b), key); } catch { return false; } };

const SAYS: Readonly<Record<Offence, string>> = {
  'forged': 'A letter in this name that its key did not sign.', 'two-words': 'Said two different things for one turn.', 'early': 'Spoke for a turn that nobody can have come to yet.',
  'flood': 'More letters than anybody walking has need of.', 'giant': 'A letter too long to be opened.', 'malformed': 'A letter that is not one of these.',
  'another-run': 'A turn of some other walk.', 'wrong-hash': 'Came to another world from the same steps.',
};
class Tally {
  private readonly all = new Map<string, { what: Offence; name: string | null; by: Pubkey | null; times: number; says: string }>();
  add(what: Offence, who: { readonly name: string; readonly by: Pubkey } | null, says = SAYS[what]): void {
    const k = `${what} ${who?.by ?? ''}`, had = this.all.get(k);
    if (had) had.times++; else if (this.all.size < 200) this.all.set(k, { what, name: who?.name ?? null, by: who?.by ?? null, times: 1, says });
  }
  list(): readonly Refused[] { return [...this.all.values()].map((x) => ({ ...x })); }
}

interface Asked { readonly id: string; readonly by: Pubkey; readonly name: string; readonly ground: Ground; /** Whether their walks go as yours do. */ readonly alike: boolean; readonly want: number; readonly coming: Map<Pubkey, Comer>; heard: number; said: number; /** The number of the newest letter that asked it. */ z: number }
interface Comer { readonly by: Pubkey; readonly name: string; readonly mark: string; /** What the word can be closed with for them. */ readonly pub?: string | undefined; readonly member: CastMember; heard: number }
/** What somebody brings with them: whom they drive, if it is not themselves, how they look, and what they have done before. */
export interface Bring { readonly as?: Id; readonly wears?: CastMember['wears']; readonly did?: readonly string[] }

/** One end of a channel on which people ask each other along. Universes go by a Peer on the same channel, and not by this. */
export class Together {
  /** The walk you are in, or were in last. */
  walk: Walk | null = null;
  private readonly asked = new Map<string, Asked>();
  private mine: { a: Asked; readonly from: Session; readonly on: ReturnType<Session['onward']>; readonly lend: boolean; /** Somebody you said yes to and heard no more. When they come after all, that is enough to set out. */ late?: Pubkey } | null = null;
  /** The walk that began from an asking which lent its universe out. */
  private lent: Walk | null = null;
  private coming: { readonly id: string; readonly to: Pubkey; readonly mark: string; readonly bring: Bring; readonly box: EncryptionKeyPair; ready: boolean; /** What you said of yourself when you said you would come. It is what the walk has to say of you. */ told: Raw | null } | null = null;
  /** Askings that have come to a walk without you, and what is to be said of it. */
  private readonly off = new Map<string, string>();
  private go: { readonly text: string; at: number } | null = null;
  private readonly tally = new Tally();
  private readonly tidings: News[] = [];
  /** What has come and is not looked into yet: from nobody known, by what is in it, and from each who walks. */
  private readonly queue = new Map<string, string[]>(); private readonly lines = new Map<number, Letter[]>();
  /** Letters from nobody known in these five seconds, and whether they are so many that few of them are looked into. */
  private strange = 0; private loud = false;
  /** Letters looked into already. A channel may bring one twice. */
  private readonly seen = new Set<string>();
  /** What was in the last letters that were one's own, or bore the mark, or were proven. Whoever sends the same again under another signature says nothing new, and costs nothing. */
  private readonly proven = new Set<string>();
  private warned = false; private near = LOOKS; private looks = LOOKS; private arrived = 0; private beats = 0; private shut = false;
  private readonly stop: () => void;
  /** Letters and characters sent. */
  readonly sent = { letters: 0, chars: 0 };

  constructor(private readonly channel: Channel, private readonly home: Hearth) { this.stop = channel.onText((t) => { this.hear(t); }); }

  // ── asking ──
  /** Who asks to be walked with, yourself among them. */
  asks(): readonly Ask[] {
    const me = this.home.me().pub;
    // Whoever has said they will come asks nobody themselves, as far as anybody here is told.
    return [...this.asked.values()].filter((a) => !(this.coming && a === this.mine?.a)).sort((a, b) => by(a.id, b.id)).map((a) => ({
      id: a.id, by: a.by, name: a.name, yours: a.by === me, u: a.ground.u, place: a.ground.place, year: a.ground.year, want: a.want,
      coming: [...a.coming.values()].map((c) => ({ by: c.by, name: c.name })), joined: this.coming?.id === a.id, need: this.home.lacks(a.ground), cannot: a.alike ? null : `${OTHERWISE[0]} ${OTHERWISE[1]}`,
    }));
  }
  /**
   * Asks whoever is on the channel to step in where a run of yours stands. They set out by themselves when `want` others have said they will come; begin() sets out
   * with those who have. What has been done in that run has to have been kept, since the others can only begin from what is written. `lend`: the universe is given out
   * on this channel for as long as you ask or walk, and no longer, whether or not it is shared.
   */
  ask(from: Session, want = 1, lend = false): Ask {
    if (this.walk && !this.walk.over && !this.walk.alone) throw new Refusal('already-there', 'You are walking with somebody.', 'Come to an end together first, or leave them.');
    if (from.changed) throw new Refusal('not-kept', 'What you have done here is not written down, so nobody else could begin from it.', 'Keep it, and ask then.');
    if (!lend && !this.home.shares(from.u)) throw new Refusal('not-shared', 'Nobody could come: this universe is not one you share.', 'Share it, and ask then.');
    if (!Number.isInteger(want) || want < 1 || want >= COMPANY) throw new Refusal('too-many', `Up to ${COMPANY} walk together, and you are one of them.`, `Ask for 1 to ${COMPANY - 1}.`);
    const { sim } = from, me = this.home.me(), w = sim.world;
    const ground: Ground = { u: from.u, heads: uniq(from.heads), place: sim.place.id, year: w.year, ...(w.through === null ? {} : { through: w.through }), out: uniq(w.reading.out), from: sim.place.hash };
    if (this.mine) this.asked.delete(this.mine.a.id);
    const a: Asked = { id: fresh(), by: me.pub, name: me.name, ground, alike: true, want, coming: new Map(), heard: this.beats, said: -AGAIN, z: 0 };
    this.asked.set(a.id, a); this.mine = { a, from, on: from.onward(), lend }; this.coming = null;
    this.beat();
    return this.asks().find((x) => x.id === a.id) as Ask;
  }
  /** Says you will come. What you lack is fetched first, and then it is told; they set out without you if it takes too long. */
  join(id: string, bring: Bring = {}): void {
    if (this.coming?.id === id) return;
    const a = this.asked.get(id);
    if (!a || a.by === this.home.me().pub) throw new Refusal('moved-on', 'Nobody is asking that any more.', 'See who is asking now.');
    if (!a.alike) throw new Refusal('another-version', `You cannot walk with ${a.name}. ${OTHERWISE[0]}`, OTHERWISE[1]);
    if (this.walk && !this.walk.over && !this.walk.alone) throw new Refusal('already-there', 'You are walking with somebody.', 'Come to an end together first, or leave them.');
    // Two who ask each other and both say yes at the same moment would both have stopped asking. So one of them, always the same, asks on, and only of the other, and says so.
    if (!(this.mine && this.home.me().pub < a.by)) this.withdraw();
    for (const k of [...this.mine?.a.coming.keys() ?? []]) if (k !== a.by) this.mine?.a.coming.delete(k);
    this.coming = { id, to: a.by, mark: fresh(), bring, box: generateKeyPair(), ready: false, told: null };
    this.beat();
  }
  /** An asking that you did not say yes to, and that is no more since they have set out: with whom. Null where it is not known that they have. */
  went(id: string): string | null { return this.off.get(id) ?? null; }
  /**
   * You do not go with them after all. If you asked others all the while, that begins afresh: whoever had said yes to it has let go of that since, and would be waited for
   * in vain. Only where the other was heard no more it stays the same asking. They may have said yes to it and still be fetching what they lack.
   */
  private stay(same = false): void {
    const to = this.coming?.to; this.coming = null; const m = this.mine; if (!m) return; delete m.late; if (same && to !== undefined) m.late = to;
    this.asked.delete(m.a.id); m.a = { ...m.a, id: same ? m.a.id : fresh(), coming: new Map(), heard: this.beats, said: -AGAIN }; this.asked.set(m.a.id, m.a);
  }
  /** Takes back an asking of yours, or a word that you would come. */
  withdraw(): void { if (this.mine) this.asked.delete(this.mine.a.id); this.mine = null; this.coming = null; }
  /** The universe others are given here because you asked them along in it: until you take that back, or the walk is over or has lost everybody. */
  lending(): UniverseId | null {
    if (this.mine?.lend) return this.mine.a.ground.u;
    const w = this.lent;
    return w && w === this.walk && !w.over && !w.alone ? w.u : null;
  }
  /** Sets out with whoever has said they will come. */
  begin(): Walk {
    const m = this.mine;
    if (!m) throw new Refusal('nobody-asked', 'You have not asked anybody.', 'Ask first.');
    if (m.a.coming.size === 0) throw new Refusal('nobody', 'Nobody has said they will come.', 'Wait a little, or go alone.');
    // From where you stand by now, unless something has been done since that nobody else could begin from.
    const me = this.home.me(), place = m.from.sim.place, on = m.from.changed ? m.on : m.from.onward(), self = on.cast.find((x) => x.who === on.as), at = self?.at ?? place.start, comers = [...m.a.coming.values()].sort((a, b) => by(a.by, b.by));
    const taken = new Set<Id>([on.as]), members = comers.map((c, i): CastMember => {
      const lives = on.cast.find((x) => x.who === c.member.who && x.driver === 'rule'), who = lives && !taken.has(c.member.who) && theirs(c.member.who, c.by) ? c.member.who : visitorId(c.by);
      taken.add(who);
      // Beside whoever asked: at their right hand, their left, and behind them.
      const [dx, dz] = ([[900, 0], [-900, 0], [0, 900]] as const)[i] ?? [0, 0];
      return lives && who === lives.who ? { ...(({ driver: _, ...rest }) => rest)(lives), ...(c.member.driver === undefined ? {} : { driver: c.member.driver }), by: c.by, ...(c.member.did === undefined ? {} : { did: c.member.did }) } : { ...c.member, who, name: c.name, by: c.by, at: this.home.ashore(place, [at[0] + dx, at[1], at[2] + dz]) };
    });
    const cast = [...on.cast.flatMap((x): CastMember[] => (x.who === on.as ? [{ ...x, by: me.pub, ...(x.name === undefined ? {} : { name: nameIn(me.name) }) }] : taken.has(x.who) || x.driver !== 'rule' ? [] : [x])), ...members].sort((a, b) => by(a.who, b.who));
    const terms: Terms = { ...m.a.ground, clock: on.clock, cast }, marks: readonly (readonly [Pubkey, string, string])[] = [[me.pub, m.a.id, nameIn(me.name)], ...comers.map((c) => [c.by, c.mark, c.name] as const)];
    // The word, closed for each of them. Where one of them gave nothing to close it with, there is none.
    const key = comers.every((c) => c.pub !== undefined) ? generateContentKey() : null, box = generateKeyPair(), words = key ? comers.map((c) => [c.by, wrapKeyForRecipient(key, c.pub as string, box)] as const) : [];
    this.go = { text: sealed(me, { k: 'go', by: me.pub, id: m.a.id, t: terms as unknown as Raw, marks, ...(key ? { words } : {}) }), at: 0 };
    this.asked.delete(m.a.id); this.mine = null;
    const w = this.setOut(terms, marks, key?.key ?? null);
    if (m.lend) this.lent = w;
    return w;
  }
  private setOut(terms: Terms, marks: readonly (readonly [Pubkey, string, string])[], word: string | null): Walk {
    const me = this.home.me(), names = new Map(marks.map(([k, , n]) => [k, n])), mine = terms.cast.find((m) => m.by === me.pub) as CastMember;
    const w = new Walk(this.home.begin(terms, mine.who), short([terms, marks]), me, names, { post: (t) => { this.post(t); }, tally: this.tally, news: (n) => { this.tell(n); }, pulse: () => { this.pulse(); } }, word);
    for (const x of [this.mine?.a.id, this.coming?.id]) if (x !== undefined) this.asked.delete(x);
    this.mine = null; this.coming = null; this.walk = w; this.lines.clear();
    this.tell({ kind: 'began', text: `You are walking with ${listed(w.walkers.filter((x) => !x.you).map((x) => x.name))}.` });
    w.speak();
    return w;
  }

  // ── time ──
  /** To be called twenty times a second for as long as the channel is open, whether anybody is walking or not. */
  beat(): void {
    if (this.shut) return;
    this.beats++;
    if (this.beats % CHECK === 0) {
      const { walk: w } = this, was = this.loud; this.loud = this.strange > NOISE; this.strange = 0;
      if (this.loud && !was && !this.warned) { this.warned = true; this.tell({ kind: 'noise', text: `Somebody on this channel is sending more letters than anybody could read, and signs none of them as they should. ${w && !w.over && !w.alone ? w.word !== null && w.hears() ? 'They are hardly looked at any more, and so far you hear each other.' : 'You may lose each other over it. Elsewhere it would be quieter.' : 'It may take some tries to set out from here.'}` }); }
    }
    this.pulse();
    const me = this.home.me();
    for (const a of [...this.asked.values()]) if (a !== this.mine?.a && this.beats - a.heard > LAPSE) this.unasked(a, true);
    const { mine: m, coming: c } = this;
    if (m) {
      for (const x of [...m.a.coming.values()]) if (this.beats - x.heard > LAPSE) m.a.coming.delete(x.by);
      if (c ? m.a.coming.has(c.to) : m.a.coming.size >= m.a.want || (m.late !== undefined && m.a.coming.has(m.late))) this.begin();
      else if (this.beats - m.a.said >= AGAIN) { m.a.said = this.beats; m.a.heard = this.beats; this.post(sealed(me, { k: 'ask', z: this.beats, by: me.pub, name: me.name, id: m.a.id, v: SPEECH, want: m.a.want, ...(c ? { only: c.to } : {}), t: { ...m.a.ground, from: bound(m.a.ground.from) } as unknown as Raw, with: [...m.a.coming.values()].map((x) => [x.by, x.name]) })); }
    }
    const a = c ? this.asked.get(c.id) : undefined;
    if (c && a && this.beats - a.said >= AGAIN) {
      a.said = this.beats;
      if (!c.ready && this.home.lacks(a.ground) === null) {
        try { c.ready = bound(this.home.place(a.ground).hash) === a.ground.from; if (!c.ready) throw new Refusal('not-alike', 'The place they are in comes out otherwise here.', 'Look for a newer copy of the engine.'); } catch (e) {
          if (!(e instanceof Refusal)) throw e;
          this.stay(); this.tell({ kind: 'unready', text: `You cannot walk with ${a.name}. ${e.message} ${e.next}` });
          return;
        }
      }
      const { as, wears, did } = c.bring;
      if (c.ready) { c.told ??= { name: me.name, ...(this.home.driver === undefined ? {} : { driver: this.home.driver }), ...(as === undefined ? {} : { as }), ...(wears === undefined ? {} : { wears: wears as Raw }), ...(did === undefined ? {} : { did }) }; this.post(sealed(me, { k: 'come', z: this.beats, by: me.pub, id: c.id, to: c.to, m: c.mark, x: c.box.publicKey, ...c.told })); }
    }
  }
  private pulse(): void {
    this.looks = this.loud ? FEWER : LOOKS; this.near = LOOKS; this.arrived = 0;
    this.read();
    // Whoever did not hear that they set out is told again until they are heard walking.
    if (this.go && this.walk && !this.walk.heardAll() && !this.walk.over) { if (++this.go.at % AGAIN === 0) this.post(this.go.text); } else this.go = null;
    if (this.walk?.over === true) this.walk.linger();
  }
  /** What has happened among you since this was last asked. */
  news(): readonly News[] { return this.tidings.splice(0); }
  private tell(n: News): void { this.tidings.push(n); if (this.tidings.length > 100) this.tidings.shift(); }
  /** What was refused, by whom where that is proven, and how often. */
  refused(): readonly Refused[] { return this.tally.list(); }
  /** Leaves whoever you walk with, and stops listening. The channel stays open. */
  close(): void { if (this.shut) return; this.walk?.leave(); this.withdraw(); this.shut = true; this.stop(); this.queue.clear(); }
  private post(text: string): void {
    this.sent.letters++; this.sent.chars += text.length; this.known(within(text));
    // Not sent is the same as lost, and what matters is said again.
    try { void Promise.resolve(this.channel.send(text)).catch(() => undefined); } catch { /* The same. */ }
  }

  // ── listening ──
  private hear(text: unknown): void {
    if (this.shut || typeof text !== 'string' || !text.startsWith(HEAD)) return;
    if (text.length > LETTER) { this.tally.add('giant', null); return; }
    if (this.seen.has(text)) return;
    const w = this.walk;
    if (w?.word && !w.over && text.length <= NEAR && marked(w.word, text)) {
      const l = opened(text), from = l?.body['w'], line = typeof from === 'number' ? this.lines.get(from) ?? [] : [];
      // Said again by somebody else it is still nothing new.
      if (l && typeof from === 'number' && from >= 0 && from < COMPANY && !w.stale(l.body) && !line.some((x) => x.b === l.b)) { if (line.length >= LINE) line.shift(); line.push(l); this.lines.set(from, line); this.known(l.b); this.read(); }
      return;
    }
    const b = within(text); if (this.proven.has(b)) return;
    this.strange++;
    if (++this.arrived > WAITING) { this.tally.add('flood', null); return; }
    // The same letter under several signatures waits as one, the first of them foremost: a copy cannot come before what it is a copy of. Of the rest, what is newest says the most.
    const same = this.queue.get(b); if (same) { if (same.length < COPIES) same.push(text); return; }
    if (this.queue.size >= WAITING) this.queue.delete(this.queue.keys().next().value as string);
    this.queue.set(b, [text]);
    this.read();
  }
  private signed(l: Letter, key: Pubkey): boolean {
    if (!signedBy(l, key)) return false;
    this.known(l.b); return true;
  }
  private known(b: string): void { this.proven.add(b); if (this.proven.size > 1024) this.proven.delete(this.proven.values().next().value as string); }
  private saw(text: string): void { this.seen.add(text); if (this.seen.size > 512) this.seen.delete(this.seen.values().next().value as string); }
  /** So many proven at each beat: whoever sends more than that only makes others wait, and does not stop the run. */
  private read(): void {
    // Those who walk come first, one letter of each in turn.
    for (let some = true; some && !this.shut;) {
      some = false;
      for (const [i, line] of this.lines) {
        const l = line.shift(), w = this.walk; if (!l || !w || l.body['r'] !== w.run || this.seen.has(l.text) || w.stale(l.body)) { some ||= line.length > 0; continue; }
        if (this.near <= 0) { line.unshift(l); return; }
        some = true; this.saw(l.text); if (w.wearies(l.body)) continue;
        this.near--; w.hear(l.body, l.text, (key) => this.signed(l, key)); if (!this.lines.has(i)) break;
      }
    }
    while (this.looks > 0 && !this.shut) {
      const [first] = this.queue, text = first?.[1].shift();
      if (first === undefined) return;
      if (text === undefined || first[1].length === 0) this.queue.delete(first[0]);
      if (text === undefined || this.seen.has(text) || this.proven.has(first[0])) continue;
      this.saw(text);
      const l = opened(text), w = this.walk;
      if (!l) { this.tally.add('malformed', null); continue; }
      if (l.body['k'] === 'turn') {
        if (!w || l.body['r'] !== w.run) { this.known(l.b); if (w && !w.over) this.tally.add('another-run', null); continue; }
        if (w.wearies(l.body)) continue;
        this.looks--;
        w.hear(l.body, l.text, (key) => this.signed(l, key));
        continue;
      }
      const from = l.body['by'], me = this.home.me().pub;
      if (typeof from !== 'string' || !HEX64.test(from) || !isMark(l.body['id'])) { this.tally.add('malformed', null); continue; }
      if (from === me) continue;
      this.looks--;
      if (!this.signed(l, from)) { this.tally.add('forged', null); continue; }
      if (l.body['k'] === 'ask') this.heardAsk(from, l.body); else if (l.body['k'] === 'come') this.heardCome(from, l.body); else if (l.body['k'] === 'go') this.heardGo(from, l.body); else this.tally.add('malformed', { name: nameIn(l.body['name']), by: from });
    }
  }
  /** Somebody does not ask any more, or not you. Whoever has said they would come is told. */
  private unasked(a: Asked, lapsed = false): void { this.asked.delete(a.id); if (this.coming?.id === a.id) { this.stay(lapsed); this.tell({ kind: 'unready', text: `${cap(a.name)} is not asking any more.${this.mine ? ' You still are.' : ''}` }); } }
  private heardAsk(from: Pubkey, b: Raw): void {
    const id = b['id'] as string, had = this.asked.get(id), t = b['t'], name = nameIn(b['name']), want = b['want'], only = b['only'];
    const pairs = Array.isArray(b['with']) ? (b['with'] as readonly unknown[]).slice(0, COMPANY) : [], coming = new Map(pairs.flatMap((x): (readonly [Pubkey, Comer])[] => (Array.isArray(x) && typeof x[0] === 'string' && HEX64.test(x[0]) ? [[x[0], { by: x[0], name: nameIn(x[1]), mark: '', member: { who: visitorId(x[0]) }, heard: 0 }]] : [])));
    if ((had && had.by !== from) || this.off.has(id)) return;
    if (!count(want, COMPANY - 1) || want < 1 || (only !== undefined && (typeof only !== 'string' || !HEX64.test(only))) || !isPlay(playOf(t))) { this.tally.add('malformed', { name, by: from }); return; }
    // A letter from before, sent again by whoever kept it, says nothing.
    const z = count(b['z'], Number.MAX_SAFE_INTEGER) ? b['z'] : 0; if (had) { if (z <= had.z) return; had.z = z; }
    // They have said yes to somebody themselves, and wait for nobody but them.
    if (only !== undefined && only !== this.home.me().pub) { if (had) this.unasked(had); return; }
    if (had) { had.heard = this.beats; had.coming.clear(); for (const [k, c] of coming) had.coming.set(k, c); return; }
    // One asking at a time from each, and so many in all. What they asked before may be sent again by somebody else, or asked in another window of theirs, so the one that stands goes only when it is heard no more.
    const theirs1 = [...this.asked.values()].filter((a) => a.by === from); if (theirs1.some((a) => this.beats - a.heard <= HOLDS)) return;
    for (const a of theirs1) this.unasked(a);
    if (this.asked.size >= ASKS) return;
    this.asked.set(id, { id, by: from, name, ground: groundOf(t as Raw), alike: b['v'] === SPEECH, want, coming, heard: this.beats, said: -AGAIN, z });
  }
  private heardCome(from: Pubkey, b: Raw): void {
    const a = this.mine?.a, name = nameIn(b['name']), who = b['as'], driver = b['driver'], mark = b['m'], pub = isPub(b['x']) ? b['x'] : undefined;
    // Somebody else may ask under the number of your asking, and a yes to them is none to you.
    if (!a || a.id !== b['id'] || (b['to'] !== undefined && b['to'] !== a.by) || (this.coming && this.coming.to !== from)) return;
    const had = a.coming.get(from);
    if (had && had.mark === mark) { had.heard = this.beats; return; }
    const member = { who: who ?? visitorId(from), ...(driver === undefined ? {} : { driver }), name, ...(b['wears'] === undefined ? {} : { wears: b['wears'] }), ...(b['did'] === undefined ? {} : { did: b['did'] }) } as CastMember;
    if (!isMark(mark) || (driver !== undefined && driver !== 'person' && driver !== 'model') || !isPlay(playOf({ ...a.ground, cast: [member] }))) { this.tally.add('malformed', { name, by: from }); return; }
    if (a.coming.size >= COMPANY - 1 && !had) return;
    a.coming.set(from, { by: from, name, mark, pub, member, heard: this.beats });
  }
  private heardGo(from: Pubkey, b: Raw): void {
    const c = this.coming, a = this.asked.get(b['id'] as string), me = this.home.me().pub, t = b['t'], marks = b['marks'];
    if (!a || a.by !== from) return;
    const bad = (): void => { this.tally.add('malformed', { name: a.name, by: from }); };
    if (!isPlay(playOf(t)) || !raw(t) || !Array.isArray(marks) || !marks.every((m): m is [Pubkey, string, string] => Array.isArray(m) && m.length === 3 && typeof m[0] === 'string' && isMark(m[1]) && typeof m[2] === 'string')) { bad(); return; }
    const terms: Terms = { ...groundOf(t), clock: t['clock'] as number, cast: t['cast'] as readonly CastMember[] }, driven = terms.cast.filter((m) => m.driver !== 'rule'), keys = driven.map((m) => m.by);
    if (canonical({ ...groundOf(t), from: bound(terms.from) }) !== canonical(a.ground) || driven.length < 2 || driven.length > COMPANY || driven.some((m) => m.by === undefined || !theirs(m.who, m.by)) || new Set(keys).size !== keys.length || new Set(terms.cast.map((m) => m.who)).size !== terms.cast.length || canonical([...keys].sort()) !== canonical(marks.map((m) => m[0]).sort())) { bad(); return; }
    this.asked.delete(a.id); this.off.set(a.id, `${cap(a.name)} has set out with ${listed(marks.filter((m) => m[0] !== from).map((m) => nameIn(m[2])))}. You can ask them when they are back.`); if (this.off.size > ASKS) this.off.delete(this.off.keys().next().value as string);
    if (c?.id !== a.id) return;
    const mine = driven.find((m) => m.by === me);
    if (!mine) { this.stay(); this.tell({ kind: 'unready', text: `${cap(a.name)} has set out without you.` }); return; }
    // They set out with a yes of yours that you have taken back since, and have not heard the one that you gave after it.
    const late = marks.find((m) => m[0] === me)?.[1] !== c.mark; if (late || (mine.who !== visitorId(me) && mine.who !== c.bring.as)) { if (!late) bad(); this.stay(); this.tell({ kind: 'unready', text: `${cap(a.name)} has set out without you.` }); return; }
    // You sign for what is written of you, so it has to be what you said. Of somebody who lives there nothing but who drives them and what you did is yours to say.
    if (!asTold(mine, mine.who === visitorId(me), c.told ?? {}) || marks.find((m) => m[0] === me)?.[2] !== nameIn(c.told?.['name'])) { this.stay(); this.tally.add('malformed', { name: a.name, by: from }, 'Wrote down of you what you did not say.'); this.tell({ kind: 'unready', text: `You have not set out with ${a.name}. What they wrote down of you is not what you said of yourself. Go with somebody else, or ask others along yourself.` }); return; }
    const mineIn = Array.isArray(b['words']) ? (b['words'] as readonly unknown[]).find((x): x is [Pubkey, WrappedKey] => Array.isArray(x) && x[0] === me && raw(x[1])) : undefined; let word: string | null = null;
    try { word = mineIn ? unwrapKey(mineIn[1], c.box.secretKey)?.key ?? null : null; } catch { /* It is not closed as it should be, and then there is none. */ }
    try { this.setOut(terms, marks.map(([k, m, n]) => [k, m, nameIn(n)] as const), word); } catch (e) { if (!(e instanceof Refusal)) throw e; this.stay(); bad(); this.tell({ kind: 'unready', text: `You cannot walk with ${a.name}. ${e.message}` }); }
  }
}
/** Said of somebody whose walks go otherwise: why, and what would help. */
const OTHERWISE = ['They walk by another version of the engine than you, and from the same steps the two of you would come to different worlds.', 'Whoever has the older one opens the page afresh, or fetches the newest copy. Then ask again.'] as const;
/** Whether a key may drive somebody: anyone who lives there, and of those who come from outside only itself. */
const theirs = (who: Id, key: Pubkey): boolean => !who.startsWith(WALKER) || who === visitorId(key);
/** Whether somebody stands in a walk as they said they would come: under their name, looking as they do, driven as they are, with what they have done and nothing in hand. */
const asTold = (m: CastMember, self: boolean, told: Raw): boolean => canonical([m.driver ?? null, m.did ?? null, m.name ?? null, m.wears ?? null, self ? m.carries ?? null : null]) === canonical([told['driver'] ?? null, told['did'] ?? null, self ? nameIn(told['name']) : null, self ? told['wears'] ?? null : null, null]);
/** What came from outside, as the run it would begin, so that it is judged by the same measure as one that is kept. */
const playOf = (t: unknown): unknown => (raw(t) ? { engine: ENGINE, clock: 0, cast: [], ...t, ticks: 0, log: [], did: [], to: t['from'] } : null);
const groundOf = (t: Raw): Ground => ({ u: t['u'], heads: t['heads'], place: t['place'], year: t['year'], ...(t['through'] === undefined ? {} : { through: t['through'] }), out: t['out'], from: t['from'] }) as Ground;
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);

interface Mate {
  readonly i: number; readonly by: Pubkey; readonly who: Id; readonly name: string; readonly driver: Driver | undefined;
  /** They have spoken for every turn before this one, and these are the intents they gave. */
  through: number; readonly said: Map<number, Intent>;
  /** The last letter that brought turns, to be handed on: it reaches back to what everybody had. */
  last: string | null;
  /** From their newest letter: its number, what they have of each, whom they take to be gone and after how many turns, the end they have heard of. */
  n: number; heard: readonly number[]; out: string; lost: ReadonlyMap<number, { readonly x: number; /** It was the other who lost them. */ readonly theirs: boolean }>; end: number | null;
  check: { readonly at: number; readonly hash: string; readonly sums: readonly string[] } | null;
  /** Everything they gave that has been settled, in a few letters. */
  sum: string;
  why: Parting | null; quiet: number; doubt: number; letters: number; lines: number; line: number;
  /** Sixteenths of a turn that this machine is ahead of theirs, whatever the road between takes. */
  lead: number;
  /** How far behind you they were when they were last given time for catching up, and the call at which a new letter of theirs last came. */
  far: number; came: number;
}
interface Wires { readonly post: (text: string) => void; readonly tally: Tally; readonly news: (n: News) => void; readonly pulse: () => void }
interface Told { readonly key: string; tick: number }

/**
 * A run that others are in. It is a Session like any other, so whatever shows or drives one can show and drive this. What differs:
 *
 *   sim            the run as it is ahead: your own steps at once, the others as far as anybody knows.
 *   tick(n)        one turn, as a rule: none while the others are waited for, two when they are ahead. An event of yours is told when it first happens, and one of
 *                  theirs or of the world when it is settled; each once, however often it is run again. A deed that reaches past the place waits until it is settled.
 *   act            your own being only.
 *   settleDown     once you are alone in it: while others are here, time goes at one pace for everybody, and still() says when you have come to rest.
 *   changed, full, finish, onward    of the settled run, and of your part in it.
 *   finish         once it has ended for everybody, or you are alone in it. keep() asks for the end, and waits.
 */
export class Walk implements Session {
  readonly u: UniverseId; readonly heads: readonly Hex[]; readonly place: Place; readonly world: World; readonly sim: Sim; readonly who: Id;
  private readonly mates: readonly Mate[]; private readonly me: Mate;
  /** How many turns of each who is gone still count, by their number. */
  private readonly gone = new Map<number, number>();
  /** Turns settled, and turns the other copy has run. Turns given are me.through. */
  private s = 0; private d = 0;
  private dirty = false;
  private queue: Intent | null = null;
  private end: number | null = null; private endedBy = '';
  private ended = false; private gaveUp = false;
  private calls = 0; private since = 0; private urgent = true; private n = 0; private stuck = 0; private lingered = 0;
  private told: Told[] = []; private forged = 0; private farewell = 8;
  private checked = 0;
  private readonly checks = new Map<number, { readonly hash: string; readonly sums: readonly string[] }>();
  private readonly lines: { readonly n: number; readonly text: string; readonly at: number }[] = []; private spoke = 0;
  private waiting: (() => void)[] = [];
  /** For whoever wants to know what it costs. */
  readonly spent = { turns: 0, held: 0, reruns: 0, again: 0 };

  constructor(private readonly sure: Session, readonly run: string, private readonly keys: Keys, names: ReadonlyMap<Pubkey, string>, private readonly wires: Wires, /** What marks the letters of those who are in it. Null: nobody has it. */ readonly word: string | null = null) {
    ({ u: this.u, heads: this.heads, place: this.place, world: this.world, who: this.who } = sure);
    const { sim } = sure;
    this.sim = createSim(sim.place, sim.world, { cast: sim.cast, clock: sim.clock, ear: sure.who });
    const all = sim.cast.filter((m) => m.driver !== 'rule' && m.by !== undefined).sort((a, b) => by(a.by as Pubkey, b.by as Pubkey));
    this.mates = all.map((m, i): Mate => ({ i, by: m.by as Pubkey, who: m.who, name: names.get(m.by as Pubkey) ?? 'somebody', driver: m.driver, through: 0, said: new Map(), last: null, n: 0, heard: all.map(() => 0), out: '', lost: new Map(), end: null, check: null, sum: '', why: null, quiet: -SILENT, doubt: 0, letters: 0, lines: 0, line: 0, lead: 0, far: Infinity, came: -SILENT }));
    this.me = this.mates.find((m) => m.by === keys.pub) as Mate;
  }

  // ── who ──
  get walkers(): readonly Walker[] { return this.mates.map((m) => ({ who: m.who, by: m.by, name: m.name, you: m === this.me, driver: m.driver, here: !this.gone.has(m.i), why: m.why, behind: m === this.me ? 0 : Math.max(0, this.me.through - m.through) })); }
  /** Nobody else is in it any more. It is a run of your own from here on, and needs no end that others agree to. */
  get alone(): boolean { return this.gone.size === this.mates.length - 1; }
  /** It has come to its end for everybody at one turn, and can be kept. */
  get over(): boolean { return this.ended; }
  /** Turns that everybody has spoken for, and turns this one has gone. */
  get settled(): number { return this.s; }
  get turns(): number { return this.me.through; }
  /** It stands still, because somebody has not been heard for as long as one may run on. */
  get held(): boolean { return !this.ended && this.me.through - this.s >= AHEAD; }
  private others(): readonly Mate[] { return this.mates.filter((m) => m !== this.me && !this.gone.has(m.i)); }
  /** Whether everybody who is still in step has been heard within the last second. */
  hears(): boolean { return this.others().every((m) => m.quiet <= 20); }
  heardAll(): boolean { return this.others().every((m) => m.n > 0); }

  // ── what a session does ──
  get changed(): boolean { return this.sure.changed; }
  get full(): boolean { return this.sure.full; }
  perceive(who: Id = this.who): Percept { return this.sim.perceive(who); }
  act(intent: Intent, who: Id = this.who): void {
    if (this.ended) throw new Refusal('over', 'This walk has come to its end.', 'Keep your part of it, and go on from there.');
    if (who !== this.who) throw new Refusal('not-yours', 'Somebody else decides what they do.', 'Say to them what you would have them do.');
    if (!isIntent(intent)) throw new Refusal('not-an-intent', 'That is not something one can set about.', 'Walk, go, look, stop, or do a deed that is offered.');
    this.queue = intent;
  }
  settleDown(max = 1200): SimEvent[] {
    if (!this.alone) throw new Refusal('not-alone', 'Others are walking here, and time goes at one pace for everybody.', 'Act, and go on a tick at a time until you are still.');
    const out: SimEvent[] = [];
    for (let i = 0; i < max && !this.still && !this.ended; i++) out.push(...this.tick());
    return out;
  }
  /** Whether you have done what you last set about, and stand. */
  get still(): boolean { const b = this.sim.state.beings.find((x) => x.id === this.who); return this.queue === null && b?.act === 'still' && b.busy === 0 && b.path.length === 0 && b.push === null; }
  /** Asks everybody to come to an end at one and the same turn, a moment from now. Go on ticking until `over`. */
  finishTogether(): void { if (this.end === null) { this.end = this.me.through; this.endedBy = this.me.name; this.urgent = true; this.speak(); } }
  /** Your part of the run, kept. It has to have come to its end first, unless you are alone in it. */
  finish(note?: string): Landed {
    if (!this.ended) {
      if (!this.alone) throw new Refusal('not-ended', 'Others are in this run, and it has not come to its end for all of you.', 'Ask for an end and wait for it, or leave them and keep your part by yourself.');
      this.settle([]);
    }
    const r = this.sure.finish(note);
    this.ended = true;
    return r;
  }
  /** Asks for the end, waits for it, and keeps your part. It is there after a few ticks, so whoever calls tick() has to go on calling it. */
  keep(note?: string): Promise<Landed> {
    return new Promise((ok, no) => {
      this.waiting.push(() => { try { ok(this.finish(note)); } catch (e) { no(e instanceof Error ? e : new Error(String(e))); } });
      if (this.ended || this.alone) this.serve(); else this.finishTogether();
    });
  }
  private serve(): void { for (const f of this.waiting.splice(0)) f(); }
  /** Goes your own way from here. The others are told, and go on in theirs. */
  leave(): void {
    if (this.alone || this.ended || this.gaveUp) return;
    this.gaveUp = true;
    const last = this.letter();
    for (let i = 0; i < 3; i++) this.wires.post(last);
    for (const m of this.others()) this.part(m, 'you', m.through);
  }
  /** Where a run of your own goes on from here: yourself, and those who live here. Whoever walked with you is not in it. */
  onward(): ReturnType<Session['onward']> {
    const on = this.sure.onward(), theirs = new Set(this.mates.filter((m) => m !== this.me).map((m) => m.who)), lives = new Set(this.place.beings.map((b) => b.id));
    return { ...on, cast: on.cast.flatMap((m): CastMember[] => (!theirs.has(m.who) ? [m] : lives.has(m.who) ? [{ who: m.who, driver: 'rule', ...(m.at === undefined ? {} : { at: m.at }), carries: m.carries ?? [] }] : [])) };
  }
  /** Says something to those you walk with. They read it over your head. It is in no history. */
  say(text: string): void {
    const words = line(text, text.length);
    if (words.length > WORDS) throw new Refusal('too-long', `That is ${words.length} letters, and they hear ${WORDS} at a time.`, 'Say it in parts. Nothing of it was said yet.');
    if (words === '') throw new Refusal('needs-words', 'There is nothing in that.', 'Say something.');
    if (this.alone || this.ended) throw new Refusal('nobody', 'Nobody you walked with can hear you now.', 'Talk to somebody who is here.');
    if (this.lines.filter((l) => this.calls - l.at < CHECK).length >= LINES) throw new Refusal('too-long', 'That is more than anybody could listen to.', 'Give them a moment.');
    this.lines.push({ n: ++this.spoke, text: words, at: this.calls }); this.urgent = true;
  }

  // ── a tick ──
  tick(n = 1): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = 0; i < n; i++) this.turn(out, i < 4);
    return out;
  }
  private turn(out: SimEvent[], listening: boolean): void {
    this.wires.pulse();
    if (this.ended) return;
    this.calls++; this.since++;
    // Many ticks at once give nobody time to be heard, and are not silence.
    if (listening) this.watch();
    if (this.sure.full) this.finishTogether();
    let give = this.end !== null && this.me.through >= this.end ? 0 : this.me.through - this.s >= AHEAD ? 0 : 1;
    // Whoever is ahead waits a little now and then, and whoever is behind steps out, until everybody's turns fall together.
    const others = this.others();
    if (give === 1 && this.calls % 4 === 0 && others.length > 0) {
      const most = Math.max(...others.map((m) => m.lead));
      if (most >= 32) { give = 0; for (const m of others) m.lead -= 16; } else if (most <= -48 && (this.end === null || this.me.through + 1 < this.end)) { give = 2; for (const m of others) m.lead += 16; }
    }
    if (give === 0) this.spent.held++;
    let given = false;
    for (let i = 0; i < give; i++) {
      if (this.queue && (this.queue.do === 'walk' || this.queue.do === 'stop' || errands(this.me.said, this.me.through) < ERRANDS)) { this.me.said.set(this.me.through, this.queue); this.queue = null; given = true; }
      this.me.through++; this.spent.turns++;
    }
    this.settle(out);
    this.forward(out);
    if (this.since >= EASY || ((given || this.urgent) && this.since >= QUICK)) this.speak(); else if (given) this.urgent = true;
    if (this.calls % 8 === 0) this.handOn();
    this.close();
  }
  /** What everybody does in a turn, as far as is known. Whoever is gone stops where they are at the first turn of theirs that does not count. */
  private given(k: number): (readonly [Id, Intent])[] {
    return this.mates.flatMap((m): (readonly [Id, Intent])[] => { const x = this.gone.get(m.i), i = x === undefined || k < x ? m.said.get(k) : k === x ? { do: 'stop' } as const : undefined; return i ? [[m.who, i]] : []; });
  }
  /** What concerns you. That somebody has met you is for them to be told. */
  private own(e: SimEvent): boolean { return e.who === this.who || (e.on === this.who && e.kind !== 'met'); }
  private settle(out: SimEvent[]): void {
    const agreed = this.agreed();
    while (this.s < this.me.through && this.mates.every((m) => { const x = this.gone.get(m.i); return x === undefined || this.s < x ? m.through > this.s : agreed; })) {
      const k = this.s;
      for (const [who, i] of this.given(k)) this.sure.act(i, who);
      for (const m of this.mates) { const i = m.said.get(k); if (i && k < (this.gone.get(m.i) ?? Infinity)) m.sum = short([m.sum, k, i]); }
      const es = this.sure.tick(1);
      this.s++; this.stuck = 0;
      for (const e of es) {
        if (e.kind === 'world') { if (e.who === this.who) out.push(e); continue; }
        if (!this.own(e)) { if (['did', 'said', 'fell', 'changed'].includes(e.kind)) out.push(e); continue; }
        const key = keyOf(e), at = this.told.findIndex((x) => x.key === key);
        if (at === -1) out.push(e); else this.told.splice(at, 1);
      }
      if (this.s % CHECK === 0 || this.s === this.end) this.compute();
    }
    const old = this.sim.clock + this.s - AHEAD;
    if (this.told.length > 0) this.told = this.told.filter((x) => x.tick > old);
  }
  /** Runs the copy that is ahead up to the last turn given; from the settled one, when something has come that it did not know of. */
  private forward(out: SimEvent[]): void {
    const was = this.d, pool = this.dirty ? this.told : [];
    if (this.dirty) { standWith(this.sim, this.sure.sim); this.d = this.s; this.dirty = false; this.told = []; this.spent.reruns++; this.spent.again += Math.max(0, was - this.s); }
    while (this.d < this.me.through) {
      for (const e of this.sim.step(this.given(this.d))) {
        if (!this.own(e) || e.kind === 'world') continue;
        const key = keyOf(e), at = this.d < was ? pool.findIndex((x) => x.key === key) : -1;
        if (at === -1) { this.told.push({ key, tick: e.tick }); if (this.d >= this.s) out.push(e); } else { const [t] = pool.splice(at, 1); this.told.push({ ...(t as Told), tick: e.tick }); }
      }
      this.d++;
    }
    // What was told and has not come again may yet.
    this.told.push(...pool);
  }
  /** Loses whoever has not been heard for too long, and everybody when nothing moves however much is heard. */
  private watch(): void {
    for (const m of this.others()) if (++m.quiet > SILENT) this.part(m, 'silent', m.through);
    for (const q of this.others()) this.weigh(q);
    if (this.s < this.me.through && ++this.stuck > 3 * SILENT) for (const m of this.others()) this.part(m, 'silent', m.through);
    if (this.calls % CHECK === 0) for (const m of this.mates) { m.letters = 0; m.lines = 0; this.forged = 0; }
  }
  /**
   * Somebody has lost somebody whom you have not, so it cannot go on as one run for all of you. It may well be that you are about to lose them too, for the same reason.
   * Otherwise the more have it, and where it is even, whoever has lost the other goes: or anybody could part two others by saying so.
   */
  private weigh(q: Mate): void {
    const all = this.others(), say = all.filter((m) => { const l = m.lost.get(q.i), back = q.lost.get(m.i); return m !== q && l !== undefined && !(l.theirs && back?.theirs === false); });
    if (say.length === 0) { q.doubt = 0; return; }
    if (q.quiet >= SILENT / 2 || say.length > all.length - say.length) this.part(q, 'told', Math.max(q.through, ...say.map((m) => m.lost.get(q.i)?.x ?? 0)), say[0]?.name);
    else if (++q.doubt > DOUBT) for (const m of say) this.part(m, 'left', m.through, q.name);
  }
  private close(): void {
    if (this.end !== null && !this.ended && this.s === this.end && this.agreed() && this.others().every((m) => m.end === this.end)) {
      this.ended = true;
      this.wires.news({ kind: 'ended', text: this.alone ? 'The walk is over. You can keep your part of it.' : `The walk is over, for all of you at the same moment. Each can keep their own part.` });
      this.speak();
    }
    if (this.ended || this.alone) this.serve();
  }
  /** After the end: said again for as long as somebody may not have heard it. */
  linger(): void { if (!this.gaveUp && this.lingered < SILENT && ++this.lingered % 8 === 0 && !this.alone) this.speak(); }

  // ── parting ──
  private out(): string { return [...this.gone].sort((a, b) => a[0] - b[0]).map(([i, x]) => `${i}:${x}`).join(' '); }
  /** Whether everybody who is still here says the same of everybody who is not. Then it cannot change any more, and what comes after can be settled. */
  private agreed(): boolean { const mine = this.out(); return this.gone.size === 0 || this.others().every((m) => m.out === mine); }
  private part(m: Mate, why: Parting, x: number, says?: string): void {
    if (m === this.me || this.gone.has(m.i)) return;
    this.gone.set(m.i, x); m.why = why; this.urgent = true; this.sim.absent.add(m.who);
    if (x < this.d) this.dirty = true;
    if (why === 'you') return;
    const name = cap(m.name), what: Readonly<Record<Exclude<Parting, 'you'>, string>> = {
      silent: this.calls - m.came < DOUBT ? `${name} is still heard, but is too far behind to walk with you.` : `${name} has not been heard for six seconds.`, left: says === undefined ? `${name} has gone their own way.` : `${name} has lost ${says}, whom you still have, and goes their own way.`, apart: says === undefined ? `${name} came to another world than yours from the same steps, so it is two from here on.` : `${cap(says)} told ${m.name} something else than you, so ${m.name} is in another world than yours from here on.`,
      word: `${name} said two different things for one moment, so there is no telling which of them happened.`, flood: `${name} sent more than anybody could read.`, forged: `${name} wrote in somebody else's name.`, theirs: `${name} has lost you.`, told: `${cap(says ?? 'the others')} cannot hear ${m.name} any more.`,
    };
    this.wires.news({ kind: 'lost', who: m.who, by: m.by, name: m.name, text: what[why] });
    if (this.alone) this.wires.news({ kind: 'alone', text: `You have lost each other. ${this.mates.length === 2 ? 'Each of you goes on in your own.' : 'You go on in a world of your own.'}` });
  }
  /** Works out the hash of what is settled, and compares it with what the others came to. */
  private compute(): void {
    if (this.others().length === 0) return;
    this.checks.set(this.s, { hash: this.sure.sim.hash().slice(0, 16), sums: this.mates.map((m) => m.sum) });
    this.checked = this.s;
    for (const at of this.checks.keys()) if (at < this.s - 4 * CHECK) this.checks.delete(at);
    this.urgent = true;
    for (const m of this.others()) this.compare(m);
  }
  private compare(m: Mate): void {
    const c = m.check, mine = c ? this.checks.get(c.at) : undefined;
    if (!c || !mine || c.hash === mine.hash) return;
    // Somebody who told the two of you different things is why, if there is one. What they said is settled in both worlds by now, so the two of you part as well.
    const two = this.mates.find((o) => o !== this.me && c.sums[o.i] !== mine.sums[o.i]);
    if (two && !this.gone.has(two.i)) { this.wires.tally.add('two-words', two); this.part(two, 'word', two.through); }
    if (!two) this.wires.tally.add('wrong-hash', m);
    this.part(m, 'apart', m.through, two?.name);
  }

  // ── letters ──
  speak(): void {
    // Whoever goes alone says so for a moment, with why, or the others would wait to lose them.
    if (this.alone && (this.gaveUp || --this.farewell < 0)) return;
    this.since = 0; this.urgent = false; this.wires.post(this.letter());
  }
  /** Every turn that somebody may not have yet, with whatever else they should know. A lost letter is made good by the next one. */
  private letter(): string {
    const t = this.me.through, others = this.alone ? this.mates.filter((m) => m !== this.me) : this.others(), f = Math.min(t, Math.max(t - 2 * AHEAD, Math.min(...others.map((m) => m.heard[this.me.i] ?? 0)))), i: (readonly [number, Intent])[] = [], at = this.checked, c = this.checks.get(at);
    for (let k = f; k < t; k++) { const x = this.me.said.get(k); if (x) i.push([k, x]); }
    while (this.lines.length > 0 && this.calls - (this.lines[0]?.at ?? 0) > 2 * CHECK) this.lines.shift();
    const y = this.lines.filter((l) => this.calls - l.at < 40).map((l) => [l.n, l.text]);
    return sealed(this.keys, {
      k: 'turn', r: this.run, w: this.me.i, n: ++this.n, f, t, ...(i.length > 0 ? { i } : {}), a: this.mates.map((m) => m.through), ...(this.gone.size > 0 ? { o: this.out().split(' ').map((x) => (this.mates[Number(x.split(':')[0])]?.why === 'theirs' ? `${x}!` : x)).join(' ') } : {}), ...(this.end === null ? {} : { e: this.end }),
      ...(c ? { c: [at, c.hash, ...c.sums] } : {}), ...(y.length > 0 ? { y } : {}), ...(this.gaveUp ? { l: 1 } : {}),
    }, this.word);
  }
  /** Gives whoever is still here what they have not heard of somebody who is gone, in that one's own letter. */
  private handOn(): void {
    for (const [i, x] of this.gone) { const m = this.mates[i] as Mate; if (m.last !== null && this.others().some((o) => (o.heard[i] ?? 0) < Math.min(x, m.through) || !o.lost.has(i))) this.wires.post(m.last); }
  }
  /** Whether a letter is an old one of somebody who is still here, and all that is in it has come. */
  stale(b: Raw): boolean { const m = typeof b['w'] === 'number' ? this.mates[b['w']] : undefined; return m !== undefined && (m === this.me || (!this.gone.has(m.i) && typeof b['n'] === 'number' && b['n'] <= m.n)); }
  /** Whether somebody has sent so much lately, proven to be theirs, that nothing more in their name is looked into for now. */
  wearies(b: Raw): boolean {
    const m = typeof b['w'] === 'number' ? this.mates[b['w']] : undefined;
    if (!m || m === this.me || m.letters < MANY) return false;
    this.wires.tally.add('flood', m);
    if (++m.letters > 4 * MANY) this.part(m, 'flood', m.through);
    return true;
  }
  /** A letter that says it is a turn of this walk. `signed` tells whether a key wrote it. */
  hear(b: Raw, text: string, signed: (key: Pubkey) => boolean): void {
    const m = typeof b['w'] === 'number' ? this.mates[b['w']] : undefined, { tally } = this.wires;
    if (!m) { tally.add('malformed', null); return; }
    if (m === this.me && signed(m.by)) return;
    if (m === this.me || !signed(m.by)) {
      // Whoever wrote it may be one of you. To find out takes a while, so not for every one of many.
      const from = ++this.forged <= LOOKS ? this.others().find((x) => x !== m && signed(x.by)) : undefined;
      tally.add('forged', from ?? null, `A letter in ${m === this.me ? 'your name' : `the name of ${m.name}`}, ${from ? 'signed by somebody else who walks here' : 'which that key did not sign'}.`);
      if (from) this.part(from, 'forged', from.through);
      return;
    }
    m.letters++;
    const { n, f, t, a, o, e, c, y } = b, most = this.me.through + AHEAD, given = b['i'] === undefined ? [] : b['i'], bad = (): void => { tally.add('malformed', m); };
    if (!count(n, Number.MAX_SAFE_INTEGER) || !count(f, LIMITS.playTicks) || !count(t, LIMITS.playTicks) || f > t || !Array.isArray(given) || given.length > t - f || given.length > 4 * AHEAD) { bad(); return; }
    // Nobody can have gone further ahead of the last turn they have of yours than one may run on.
    if (t > most) { tally.add('early', m); return; }
    const turns = new Map<number, Intent>();
    let last = f - 1;
    for (const x of given as readonly unknown[]) {
      if (!Array.isArray(x) || x.length !== 2 || !count(x[0], t - 1) || x[0] <= last || !isIntent(x[1])) { bad(); return; }
      last = x[0]; turns.set(last, x[1]);
    }
    for (let k = f; k < Math.min(t, m.through); k++) if (canonical(turns.get(k) ?? null) !== canonical(m.said.get(k) ?? null)) {
      tally.add('two-words', m);
      const x = this.gone.get(m.i), left = this.others(), only = left.length === 1 ? left[0] : undefined;
      if (x === undefined) this.part(m, 'word', m.through);
      // Handed on by the one who is left, who was told this and not what you were: those turns will never come to be the same.
      else if (m.through < x && only) this.part(only, 'apart', only.through, m.name);
      return;
    }
    if (f <= m.through && t > m.through) {
      const x = this.gone.get(m.i) ?? Infinity, all = new Map([...m.said].filter(([k]) => k > f - CHECK));
      for (const [k, i] of turns) { all.set(k, i); if (errands(all, k + 1) > ERRANDS + LENIENT) { tally.add('flood', m, 'Set out for more things than anybody has time to.'); this.part(m, 'flood', m.through); return; } }
      for (const [k, i] of turns) if (k >= m.through) { m.said.set(k, i); if (k < this.d && k < x) this.dirty = true; }
      m.through = t; m.last = text;
    }
    // From somebody who is gone only the turns are wanted, and only from their newest letter what they think now.
    if (this.gone.has(m.i) || n <= m.n) return;
    if (!Array.isArray(a) || a.length !== this.mates.length || !a.every((x, i): x is number => count(x, i === this.me.i ? this.me.through : LIMITS.playTicks))) { bad(); return; }
    m.n = n; m.heard = a;
    // Whoever began late, or stood still for a while, is waited for as long as they come nearer. Each time has to be nearer than the last, so nobody can hold you up for good.
    const far = Math.min(this.me.through, this.end ?? Infinity) - m.through; m.came = this.calls;
    if (far <= AHEAD / 2) { m.quiet = 0; m.far = Infinity; } else if (far <= m.far - NEARER) { m.quiet = Math.min(m.quiet, 0); m.far = far; }
    // The road takes as long one way as the other, more or less, and what is left when that is taken off is how far apart the two machines are.
    m.lead += Math.trunc(((this.me.through - t - (t - (a[this.me.i] ?? 0))) * 8 - m.lead) / 8);
    if (b['l'] === 1) { m.last = text; this.part(m, 'left', m.through); return; }
    // First why, and then whom they have lost: it may be you, for the same reason.
    if (Array.isArray(c) && c.length === 2 + this.mates.length && count(c[0], LIMITS.playTicks) && c.slice(1).every((x) => typeof x === 'string' && x.length <= 16)) { m.check = { at: c[0], hash: c[1] as string, sums: c.slice(2) as string[] }; this.compare(m); }
    if (this.gone.has(m.i)) return;
    if (o !== undefined && !this.heardGone(m, o, most)) { if (!this.gone.has(m.i)) bad(); return; }
    if (e !== undefined && !this.heardEnd(m, e, most)) { bad(); return; }
    if (Array.isArray(y)) for (const x of (y as readonly unknown[]).slice(0, LINES)) {
      if (!Array.isArray(x) || !count(x[0], Number.MAX_SAFE_INTEGER) || x[0] <= m.line || typeof x[1] !== 'string') continue;
      m.line = x[0];
      if (++m.lines > LINES) { tally.add('flood', m); continue; }
      const words = line(x[1], WORDS);
      if (words !== '') this.wires.news({ kind: 'said', who: m.who, by: m.by, name: m.name, text: words });
    }
  }
  /** Whom somebody has lost, and after how many turns. Of whoever is lost to all, everybody comes to say the most that any of them said, and then it is agreed. */
  private heardGone(m: Mate, o: unknown, most: number): boolean {
    if (typeof o !== 'string' || !/^\d:\d{1,6}!?(?: \d:\d{1,6}!?)*$/.test(o)) return false;
    const said = o.split(' '), all = said.map((x) => x.replace('!', '').split(':').map(Number) as [number, number]);
    if (all.some(([i, x], k) => i >= this.mates.length || i === m.i || x > most || (k > 0 && i <= (all[k - 1]?.[0] ?? -1)))) return false;
    if (all.some(([i]) => i === this.me.i)) { this.part(m, 'theirs', m.through); return false; }
    m.out = o.replaceAll('!', ''); m.lost = new Map(all.map(([i, x], k) => [i, { x, theirs: said[k]?.endsWith('!') === true }]));
    for (const [i, x] of all) {
      const had = this.gone.get(i);
      if (had !== undefined && x > had) { this.gone.set(i, x); this.urgent = true; if (had < this.d) this.dirty = true; }
    }
    return true;
  }
  private heardEnd(m: Mate, e: unknown, most: number): boolean {
    if (!count(e, most + AHEAD)) return false;
    m.end = e;
    if (this.end === null) { this.end = Math.max(this.me.through, e); this.endedBy = m.name; this.urgent = true; this.wires.news({ kind: 'ending', who: m.who, by: m.by, name: m.name, text: `${cap(this.endedBy)} is bringing this walk to an end.` }); } else if (e > this.end) { this.end = e; this.urgent = true; }
    return true;
  }
}
/** For how many things somebody has set out in the five seconds before a turn. */
const errands = (said: ReadonlyMap<number, Intent>, turn: number): number => { let n = 0; for (let k = Math.max(0, turn - CHECK); k < turn; k++) { const i = said.get(k); if (i && i.do !== 'walk' && i.do !== 'stop') n++; } return n; };
/** An event, but for when it happened. */
const keyOf = (e: SimEvent): string => canonical([e.kind, e.who, e.on ?? null, e.deed ?? null, e.text ?? null] as Val);
