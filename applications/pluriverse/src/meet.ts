/**
 * Meeting somebody over a relay that strangers use too. A link carries one secret, after its #, which a browser gives to no server. Out of the secret come two things
 * that cannot be told from one another: the number of a room, which the relay is given, and a key, which it is not. Every letter is sealed with that key before it goes.
 * So whoever runs the relay can tell which addresses are in one room, with which browsers, when, and how much they say, and that a link is used again, for it is always
 * the same room. They can drop letters or send them twice. They cannot read any or write one. Whoever has the link can do both, also with letters they wrote down earlier.
 */
import { decryptContentBytes, encryptContentBytes } from '@interego/core/crypto';
import type { ContentKey } from '@interego/core/crypto';
import { sha256 } from './bytes.js';

/** A secret, and the relay at which it is a room: its host, and its port where that is another one. */
export interface Meeting { readonly secret: string; readonly relay: string }
/** The relay that is there for everybody, and the page where a link opens for whoever has nothing of this yet. */
export const RELAY = 'pluriverse-relay-production.up.railway.app', PAGE = 'https://markjspivey-xwisee.github.io/interego/applications/pluriverse/';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567', LONG = 26;
/** Whether that is the machine this runs on, where nothing has to be hidden on the way. */
const near = (host: string): boolean => /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d{1,5})?$/.test(host);

export function newMeeting(relay = RELAY): Meeting {
  // 32 letters go into a byte 8 times, so none comes up more often than another.
  return { secret: Array.from(globalThis.crypto.getRandomValues(new Uint8Array(LONG)), (x) => LETTERS.charAt(x % 32)).join(''), relay };
}
/** The meeting that a link leads to, or null where it leads to none. Only what stands after its # counts: a link may have come by way of any page. */
export function readMeeting(link: string): Meeting | null {
  const m = /#meet=([a-z2-7]{26})(?:@([a-z0-9.:[\]-]{1,200}))?$/i.exec(link.trim()); if (!m) return null;
  const relay = m[2]?.toLowerCase() ?? RELAY;
  try { if (new URL(`http://${relay}`).host !== relay && new URL(`https://${relay}`).host !== relay) return null; } catch { return null; }
  return { secret: (m[1] as string).toLowerCase(), relay };
}
export function linkTo(m: Meeting, page = PAGE): string { return `${page.replace(/#.*$/s, '')}#meet=${m.secret}${m.relay === RELAY ? '' : `@${m.relay}`}`; }
/** Where the relay has it: an address that says nothing of the secret. */
export function roomOf(m: Meeting): string { return `${near(m.relay) ? 'ws' : 'wss'}://${m.relay}/${sha256(`pluriverse room ${m.secret}`).slice(0, 32)}`; }

/** What to say of a link that leads nowhere. */
export const NO_LINK = ['That link is not right, so it leads nowhere.', 'Something is missing from it, or was added to it. Ask for it again, and open it just as it was sent.'] as const;
/** What to say of text that was given for a link or for the address of a relay, and by its look is neither. Null where it may be an address. */
export const noRoad = (text: string): readonly [string, string] | null => (/#meet=/i.test(text) ? NO_LINK
  : /^\s*https?:/i.test(text) ? ['That is neither a link to meet somebody by nor the address of a relay.', 'A link has #meet= in it. If part of it is missing, ask for it again. The address of a relay begins with ws:// or wss://.'] : null);

/** What a relay says when it lets nobody in, by the number it ends the line with. `dawn`: when its next day begins, at midnight in UTC, as the clock where you are has it. */
export function whyNot(code: number, dawn: string): readonly [string, string] | null {
  return code === 4001 ? ['That room is full.', 'Eight can be in one at a time. Try again when somebody has left, or make a link of your own.']
    : code === 4002 ? ['Too many people use the relay from your internet address.', 'That can happen where many share one, as at a school or on a phone network. Close other windows of the game, or try again later.']
      : code === 4003 ? ['The relay is full at the moment.', 'Try again in a while.']
        : code === SPENT ? ['No more can be sent today, from your internet address or over this relay.', `It starts again at ${dawn} your time.`] : null;
}
const SPENT = 4004;
/** Why a room that one was in cannot be reached, in a line, and whether waiting helps. */
export const whyGone = (code: number, dawn: string): string => { const no = whyNot(code, dawn); return code === SPENT && no ? no.join(' ') : `${no?.[0] ?? 'The relay cannot be reached.'} Trying again.`; };
/** Milliseconds a relay has to let somebody in, and after how long a silence its line is dead: it says every half minute that it is there. */
export const ANSWERS = 12_000, SILENT = 80_000;

/** How much goes into one sealed piece, in bytes; how many pieces one letter may have; how much of letters that are not whole yet is held, and of how many letters. */
const PIECE = 64_000, PIECES = 64, HELD = 8_000_000, BEGUN = 64;
const NONCE = 24;
const fromText = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toText = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };

/** Seals what goes over a relay, and opens what comes. A letter that is too long for one piece goes in several, and is given on when all of them are there. */
export class Seal {
  private readonly key: ContentKey; private readonly begun = new Map<string, { readonly parts: (Uint8Array | undefined)[]; left: number; size: number }>(); private held = 0;
  constructor(m: Meeting) { this.key = { key: toText(fromHex(sha256(`pluriverse seal ${m.secret}`))), algorithm: 'XSalsa20-Poly1305' }; }
  /** The pieces to send, in any order. None where it is longer than anything a peer writes. */
  close(text: string): Uint8Array[] {
    const all = new TextEncoder().encode(text), n = Math.max(1, Math.ceil(all.length / PIECE)); if (n > PIECES) return [];
    // Before each piece: which letter it is of, which piece, and of how many.
    const id = globalThis.crypto.getRandomValues(new Uint8Array(8));
    return Array.from({ length: n }, (_, i) => { const part = all.subarray(i * PIECE, (i + 1) * PIECE), plain = new Uint8Array(10 + part.length); plain.set(id); plain[8] = i; plain[9] = n; plain.set(part, 10); const x = encryptContentBytes(plain, this.key), nonce = fromText(x.nonce), shut = fromText(x.ciphertext), out = new Uint8Array(NONCE + shut.length); out.set(nonce); out.set(shut, NONCE); return out; });
  }
  /** The letter this piece was the last of, or null: where more is to come, or nobody with the key wrote it. */
  open(piece: Uint8Array): string | null {
    if (piece.length <= NONCE + 26 || piece.length > PIECE + 200) return null;
    const plain = decryptContentBytes({ nonce: toText(piece.subarray(0, NONCE)), ciphertext: toText(piece.subarray(NONCE)), algorithm: 'XSalsa20-Poly1305', encryptedAt: '' }, this.key); if (!plain || plain.length < 10) return null;
    const i = plain[8] as number, n = plain[9] as number, part = plain.subarray(10); if (n < 1 || n > PIECES || i >= n) return null;
    if (n === 1) return read(part);
    const id = toText(plain.subarray(0, 8)), at = this.begun.get(id) ?? { parts: new Array<Uint8Array | undefined>(n).fill(undefined), left: n, size: 0 };
    if (at.parts.length !== n || at.parts[i] !== undefined) return null;
    at.parts[i] = part; at.left--; at.size += part.length; this.held += part.length; this.begun.delete(id); this.begun.set(id, at);
    if (at.left > 0) { for (const [k, x] of this.begun) { if (this.held <= HELD && this.begun.size <= BEGUN) break; this.begun.delete(k); this.held -= x.size; } return null; }
    this.begun.delete(id); this.held -= at.size;
    const all = new Uint8Array(at.size); let o = 0; for (const x of at.parts) { all.set(x as Uint8Array, o); o += (x as Uint8Array).length; }
    return read(all);
  }
}
const fromHex = (hex: string): Uint8Array => Uint8Array.from({ length: hex.length / 2 }, (_, i) => Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16));
function read(b: Uint8Array): string | null { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return null; } }
