/**
 * Meeting somebody who is somewhere else. A link is made here, you send it by whatever way you send each other things, and whoever opens it comes into the same room
 * (src/meet.ts). Nothing is called on either side before somebody has said so.
 */
import { Refusal } from '../src/bytes.js';
import { NO_LINK, PAGE, RELAY, linkTo, newMeeting, readMeeting } from '../src/meet.js';
import type { App, Road } from './app.js';
import { askOut, comes, waits, whereIs } from './loom.js';

export interface MeetPane {
  /** The sheet with a link to send: of this room, of the one you are in, or of a new one as soon as you say so. */
  open(r?: Road): void;
  /** Somebody opened this link: says where it leads, and goes there if they want to. */
  come(link: string): void;
  /** Tells who has come since it last looked. */
  look(): void;
  /** Whether the sheet of this room is open, which says by itself who is there and who asks. */
  shows(r: Road): boolean;
}

const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** What whoever runs the relay can know of it, and what not. */
const knows = (relay: string): string => `What you say to each other goes through a relay${relay === RELAY ? ', a small server that is run for this game' : ''}, at ${relay}. It is locked on the way, and only the link opens it. Whoever runs the relay cannot read it. They can see the internet address and the browser of everybody who is there, when, and how much is sent. They can also see when the same link is used again.`;
/** A link opens this page again where others can reach it. Anywhere else it opens the one that everybody can. */
const page = (): string => (location.protocol === 'https:' && window.top === window ? `${location.origin}${location.pathname}` : PAGE);
/** A link as it is made here, whatever page it came by and whatever stood before it. Null where it is none. */
export const neat = (link: string): string | null => { const m = readMeeting(link); return m && linkTo(m, page()); };

/**
 * The room this page was in last, or was only asked into, and whether you have said not now since. Whoever has its link can read all that is said there, so the page has it
 * in mind and writes it down nowhere. What the window remembers when the page is loaded again is only that there was a room.
 */
export interface LastRoom { readonly link: string; readonly was: 'in' | 'asked'; readonly quiet?: boolean }
let last: LastRoom | null = null;
export const lastRoom = {
  get: (): LastRoom | null => last,
  put(x: LastRoom | null): void { last = x; try { if (x?.was === 'in' && x.quiet !== true) sessionStorage.setItem('plv.room', 'yes'); else sessionStorage.removeItem('plv.room'); } catch { /* Then nothing is said of it. */ } },
  /** Whether this window was in a room when its page went. */
  lost: (): boolean => { try { return sessionStorage.getItem('plv.room') === 'yes'; } catch { return false; } },
};
/** What to say on a page that may call nobody. */
export const alone = (app: Pick<App, 'company'>): Refusal => new Refusal('no-relay', 'This page can make no link and follow none.', `Open the game by itself and it can: ${PAGE}${app.company.some((r) => r.name === 'Others with this page open') ? ' Whoever has this page open too is under Company in the Loom.' : ''}`);

export function makeMeet(app: App): MeetPane {
  const { ui, plv, host } = app, { h } = ui;
  const rooms = (): Road[] => app.company.filter((r) => r.at !== undefined && readMeeting(r.at) !== null);
  /** Who else is in a room, each of them once, in however many windows they are there. */
  const others = (r: Road): { readonly by: string; readonly name: string; readonly last: number }[] => {
    if (r.channel.up?.() === false) return []; const last = new Map<string, number>(); for (const x of r.peer.stats().here) if (x.by && x.by !== plv.me.pub) last.set(x.by, Math.max(last.get(x.by) ?? 0, x.last));
    return [...last].map(([by, n]) => ({ by, name: plv.who(by).name, last: n }));
  };
  /** What whoever comes is given at once, where that is anything. */
  const gives = (): string => { const us = plv.shared().map((u) => plv.card(u).name); return us.length === 0 ? '' : ` You are giving out ${listed(us)} now, so they get ${us.length === 1 ? 'it with all of its' : 'them with all of their'} past.`; };
  /** The sheet that is open about a room, if one is. What it says itself is not told as news as well. */
  let shown: Road | null = null;

  function show(r: Road): void {
    const link = r.at!, state = h('p', { class: 'says', role: 'status' }), acts = h('div', {}), box = h('input', { type: 'text', readonly: true, value: link, 'aria-label': 'The link', onfocus: () => { box.select(); } }), share = typeof navigator.share === 'function';
    const s = ui.sheet('Meet somebody', [
      h('p', { class: 'says' }, 'Send this link to whoever you want here.'), box,
      h('div', { class: 'row' }, ui.button('Copy the link', () => app.copy(link, { what: 'The link', said: 'The link is copied. Paste it wherever you write to them.' }), { kind: 'main' }),
        share ? ui.button('Send it', async () => { try { await navigator.share({ url: link }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) await app.copy(link, { what: 'The link', said: 'This device would not send it, so it is copied. Paste it wherever you write to them.' }); } }) : null),
      state, acts,
      h('p', { class: 'note' }, 'Give the link only to people you trust. Whoever has it can come in, and could listen without being shown here. Keep this page open until they come. On a phone, come back to it after you have sent the link. If the page is loaded again, open the link yourself to go back in: the page does not keep it. The same link works another day too, when you both open it.'),
    ], { foot: [ui.button('Leave this room', async () => { if (app.along && r.together.walk === app.along && !await app.goAlone('You are about to leave the room you walk over.')) return; app.quit(r); s.close(); ui.tell('You have left the room. Its link still leads there, for whoever has it.'); }, { kind: 'quiet' })], onClose: () => { clearInterval(beat); if (shown === r) shown = null; } });
    /** Who asks whom to walk, and what can be answered. */
    let drawn = '';
    const draw = (there: number): void => {
      const asks = r.together.asks(), mine = asks.find((a) => a.yours), key = JSON.stringify([there > 0, app.along !== null, asks.map((a) => [a.id, a.name, a.joined, a.cannot, a.need, a.coming.length])]); if (key === drawn) return; drawn = key;
      acts.replaceChildren(...(app.along !== null || there === 0 ? [] : [
        ...asks.filter((a) => !a.yours).map((a) => h('div', { class: 'acts' }, h('p', { class: 'says' }, `${cap(a.name)} asks who will walk with them in ${whereIs(plv, a.u, a.place)}.`), a.cannot !== null ? h('p', { class: 'note' }, a.cannot) : a.joined ? h('p', { class: 'note' }, comes(a)) : null,
          a.cannot !== null ? null : a.joined ? ui.button('Stay here after all', () => { r.together.withdraw(); say(); }, { kind: 'quiet' }) : ui.button('Go with them', async () => { await app.come(r, a.id); say(); }, { kind: 'main' }))),
        mine ? h('div', { class: 'acts' }, h('p', { class: 'says' }, `You have asked who will walk with you. ${waits(mine)}`), mine.coming.length > 0 ? ui.button('Set out now', () => { r.together.begin(); s.close(); }, { kind: 'main' }) : null, ui.button('Ask no longer', () => { r.together.withdraw(); say(); }, { kind: 'quiet' }))
          : asks.some((a) => a.cannot === null) ? null : ui.button('Walk together', async () => { await askOut(app, r); say(); }, { kind: 'main' }),
      ]).filter((x) => x !== null));
    };
    const say = (): void => {
      const there = others(r), up = r.channel.up?.() !== false, twice = r.peer.stats().here.some((x) => x.by === plv.me.pub);
      const text = !up ? r.channel.why?.() ?? 'The relay cannot be reached. Trying again.' : there.length > 0 ? `${cap(listed(there.map((x) => x.name)))} ${there.length === 1 ? 'is' : 'are'} here.` : twice ? 'You are here twice, in two windows with one key. To try it by yourself, open the link in another browser or on another device.' : 'Nobody else is here now. You can close this box and play on. A note tells you when somebody comes.';
      if (state.textContent !== text) state.textContent = text; draw(there.length);
    };
    shown = r; say(); const beat = setInterval(say, 500);
  }

  function open(r?: Road): void {
    const had = r ?? rooms().at(-1); if (had) { show(had); return; }
    if (!host.relay) { ui.wrong(alone(app)); return; }
    let off = false; const last = lastRoom.get(), go = async (link: string): Promise<void> => { if (!await app.callMe()) return; const x = await app.reach(link, () => off); if (!x) return; s.close(); show(x); };
    const make = ui.button(last ? 'Make a new link' : 'Make a link', () => go(linkTo(newMeeting(last ? readMeeting(last.link)!.relay : RELAY), page())), { kind: last ? 'quiet' : 'main' });
    const s = ui.sheet('Meet somebody', [
      h('p', { class: 'says' }, last ? `You have the link of a room ${last.was === 'in' ? 'you were in' : 'you were asked into'}, and are not there now. Somebody may be waiting. A new link makes another room.` : 'This makes a link for you to send. Whoever opens it comes to you, wherever they are, and you can walk one world together.'),
      h('p', { class: 'note' }, `Whoever comes sees what you are called.${gives()}`), h('p', { class: 'note' }, knows(last ? readMeeting(last.link)!.relay : RELAY)),
    ], { foot: [last ? ui.button('Go in', () => go(last.link), { kind: 'main' }) : make, last ? make : null].filter((x) => x !== null), onClose: () => { off = true; } });
  }

  function come(given: string): void {
    const m = readMeeting(given), link = neat(given); if (!m || link === null) { ui.tell(NO_LINK.join(' '), { tone: 'refused' }); return; }
    const had = rooms().find((r) => r.at === link); if (had) { show(had); return; }
    if (!host.relay) { ui.wrong(alone(app)); return; }
    // The room that you are in, or were in, stays the one you can go back to.
    const before = lastRoom.get(), free = rooms().length === 0 && !(before?.was === 'in' && before.link !== link);
    let off = false, gone = false;
    const s = ui.sheet('Somebody asks you in', [
      h('p', { class: 'says' }, 'This link leads to a room for whoever has it. The person who sent it may be there already. Up to four of you can walk a world together.'),
      h('p', { class: 'note' }, `Nobody is told that you opened it until you go in. Then whoever is there sees what you are called.${gives()}`),
      h('p', { class: 'note' }, knows(m.relay)), h('p', { class: 'note' }, 'The history of your browser keeps the link, as it does every page you open.'),
    ], { foot: [ui.button('Go in', async () => { if (!await app.callMe()) return; if (!await app.reach(link, () => off)) return; gone = true; s.close(); inside(); }, { kind: 'main' }), ui.button('Not now', () => { s.close(); }, { kind: 'quiet' })], onClose: () => { off = true; if (gone) return; const x = lastRoom.get(); if (x?.link === link && rooms().length === 0) lastRoom.put({ ...x, quiet: true }); } });
    // An earlier sheet about the same link is closed by now, and has had its say.
    if (free) lastRoom.put({ link, was: before?.link === link ? before.was : 'asked' });
  }
  const inside = (): void => { ui.tell('You are in. A note tells you when somebody else is.', { tone: 'good' }); };

  /** The way back into a room, for as long as it is offered. */
  let offered: { readonly link: string; readonly off: () => void } | null = null;
  function offer(link: string, text: string, brief: string, tone: 'plain' | 'refused' = 'plain'): void {
    offered?.off(); offered = { link, off: ui.tell(text, { stay: true, brief, tone, seen: () => { offered = null; const x = lastRoom.get(); if (x?.link === link) lastRoom.put({ ...x, quiet: true }); }, act: { label: 'Go in again', run: () => { void again(link).catch(ui.wrong); } } }) };
  }
  async function again(link: string): Promise<void> {
    try { if (await app.reach(link)) inside(); } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      // A phone wakes before its network does. So the way back stays.
      lastRoom.put({ link, was: 'in' }); offer(link, `${e.message} ${e.next}`, e.message, 'refused');
    }
  }

  /** Who is in a room with you, when they were last heard there, and the news of them that still stands. */
  const met = new Map<string, { at: number; off: () => void; /** From when you walk until they are heard again after it: the last that was heard of them. */ since?: number; /** You were still walking at the last look. */ walking?: true }>(), nothing = (): void => undefined;
  /** When each room was last seen to be out of reach. */
  const away = new Map<string, number>();
  function look(): void {
    const now = Date.now(); if (offered && rooms().some((r) => r.at === offered?.link)) { offered.off(); offered = null; }
    for (const r of rooms()) for (const x of others(r)) {
      const k = `${r.at!} ${x.by}`, had = met.get(k);
      // While you walk nobody is told of. When that is over, whoever is heard again after it is. The walk may have ended because they are gone, and they still stand in the list for a while.
      if (app.along) { had?.off(); met.set(k, { at: now, off: nothing, since: x.last, walking: true }); continue; }
      if (had?.walking) { met.set(k, { at: now, off: nothing, since: x.last }); continue; }
      // Whoever asks you to walk is told of by their asking.
      const known = r.together.asks().some((a) => a.by === x.by); if (had && (had.since === undefined || x.last <= had.since)) { had.at = now; if (known) had.off(); continue; }
      met.set(k, { at: now, off: shown !== r && !known ? ui.tell(`${cap(x.name)} is here.`, { tone: 'good', stay: true, brief: `${cap(x.name)} is here.`, act: { label: 'Walk together', run: () => { void askOut(app, r).then((asked) => { if (asked) ui.tell('You have asked them. A note tells you when the walk begins.'); }).catch(ui.wrong); } } }) : nothing });
    }
    // Whoever is not there any more is told of again when they come back, and nobody is there in a room that you have left. While the relay is away nobody can be heard, and nobody has left. It takes them a moment to be heard again after it.
    for (const r of rooms()) if (r.channel.up?.() === false) away.set(r.at!, now);
    for (const [k, x] of met) if (x.at !== now) { const r = rooms().find((y) => k.startsWith(`${y.at!} `)); if (!r || now - x.at > 60_000 || now - (away.get(r.at!) ?? 0) > 10_000) { met.delete(k); x.off(); } }
  }
  return { open, come, look, shows: (r) => shown === r };
}
