/**
 * Pluriverse from the command line: `npx tsx applications/pluriverse/tools/cli.ts help`.
 * Your key and whatever you have made are kept in PLURIVERSE_HOME (~/.pluriverse unless said), which is begun the first time something is written.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Company, createPluriverseHandlers, dial, loadWorlds, openRelay } from '../bridge/handlers.js';
import { newKeys, readKeys, writeKeys } from '../src/bytes.js';
import { Pluriverse, Refusal, type Landed } from '../src/engine.js';
import { hashOf, scanOf } from '../src/scans.js';
import type { UniverseId } from '../src/types.js';
import { openScan } from '../splat/cloud.js';
import { hangScan, takePlace } from '../splat/paint.js';

/** Where it reads and writes, so that a test can stand in for a terminal. */
export interface Desk { readonly out: (s: string) => void; readonly lines: AsyncIterable<string>; readonly home: string; readonly terminal: boolean; readonly width?: number }

const HELP = `Pluriverse

  list                                     the universes here
  read <universe> [chapter or entry]       the codex, or one part of it        --as <id>: as that telling has it
  play [universe]                          stand in it and act, a line at a time; help says what a line can be
                                           --place <id>  --as <id>  --script <file>
                                           --with <address>: with whoever else is on that relay
  relay [--port <n>]                       starts a relay on this machine, for others to meet on
                                           --host <address>: other than this machine only   --word <word>: the end of its address
  fork <universe> <name> [what is otherwise there]
  diff <universe> <universe>               what each says that the other does not
  converge <into> <from> [--yes]           what would come of it; with --yes, does it
  check <commit or universe>               replays the runs in it
  export <universe>... --out <file>        as text anybody can take in         --anyway: though it looks like it holds a secret
  import <file>                            takes in what somebody exported
  book <universe> [--out <file>]           the whole world as one text
  splats <universe> [place] --out <file>   a place as a .spz, .ply or .splat that any splat viewer opens
                                           --sky: with its sky and far hills   --density <0.1 to 3>

A universe is named by its name, in quotes when it has spaces, or by the start of its id.`;
const LINES = `  look [thing]        what is here, or one thing closely
  go <thing>          walk to somebody or something, or to a spot: go 25 31
  <number>            do the offer with that number
  do <offer>          do the first offer whose words begin so, or a deed by its id: do vouch:... sworn-bridge
  wait [seconds]
  choose <number> [answers, with | between them]    after something that is yours to say
  keep                write down what came of it
  quit                keep it, and go
 With --with, and others there:
  company [seconds]   who is there, and who asks
  together [others]   ask them to walk with you, or join whoever asks. This shares the universe you stand in
  say <words>         to those you walk with; it is not kept
  alone               go your own way`;

interface Seen { readonly place: string; readonly hour: number; readonly at: readonly number[]; readonly doing: string; readonly carries: readonly { readonly name: string }[]; readonly sees: readonly { readonly id: string; readonly name: string; readonly far: number; readonly to: string; readonly doing?: string; readonly says?: string }[];
  readonly offers: readonly { readonly deed: string; readonly on?: string; readonly name: string; readonly account?: string; readonly ready: boolean; readonly need?: string }[]; readonly quests: readonly { readonly title: string; readonly done: boolean; readonly now?: string; readonly at?: readonly number[]; readonly from: string }[] }
interface Choice { readonly act: string; readonly label: string; readonly means: string; readonly ready: boolean; readonly need?: string; readonly asks?: readonly { readonly id: string; readonly label: string; readonly required: boolean; readonly options?: readonly { readonly value: string; readonly label: string }[] }[] }
interface Answer { readonly kind?: string; readonly run?: string; readonly universe?: string; readonly commit?: string | null; readonly check?: { readonly result: string; readonly why: string };
  readonly writtenByStrangers: { readonly what?: string; readonly next?: string; readonly happened?: readonly { readonly name: string; readonly kind: string; readonly text: string }[]; readonly perceive?: Seen; readonly choices?: readonly Choice[]; readonly wouldBe?: object; readonly held?: string; readonly crossed?: string; readonly name?: string; readonly note?: string; readonly did?: string; readonly company?: readonly { readonly kind: string; readonly name?: string; readonly text: string }[]; readonly here?: readonly { readonly name: string; readonly universes: readonly { readonly name: string }[] }[]; readonly asks?: readonly { readonly ask: string; readonly name: string }[] }
  readonly walking?: unknown; readonly asks?: readonly { readonly ask: string; readonly yours: boolean }[]; readonly nowDo?: string }

export async function main(argv: readonly string[], desk: Desk): Promise<number> {
  const words: string[] = [], flags = new Map<string, string>(), BARE = new Set(['yes', 'anyway', 'help', 'sky']);
  for (let i = 0; i < argv.length; i++) { const a = argv[i] as string; if (!a.startsWith('--')) words.push(a); else if (BARE.has(a.slice(2))) flags.set(a.slice(2), 'yes'); else flags.set(a.slice(2), argv[++i] ?? ''); }
  const [command = 'help', ...rest] = words, width = desk.width ?? 100, bold = (s: string): string => (desk.terminal ? `\u001b[1m${s}\u001b[0m` : s), faint = (s: string): string => (desk.terminal ? `\u001b[2m${s}\u001b[0m` : s);
  /** Letters that would move the cursor or change its colour are for this program to print, and not for a world. */
  const clean = (s: string): string => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
  const wrap = (s: string, indent = 0): string => clean(s).split('\n').map((line) => { const out: string[] = []; let at = ''; for (const w of line.split(' ')) { if (at !== '' && at.length + w.length + 1 > width - indent) { out.push(at); at = w; } else at = at === '' ? w : `${at} ${w}`; } return [...out, at].map((l) => ' '.repeat(indent) + l).join('\n'); }).join('\n');
  const say = (s = '', indent = 0): void => { desk.out(`${wrap(s, indent)}\n`); }, head = (s: string): void => { desk.out(`${bold(clean(s))}\n`); }, aside = (s: string, indent = 0): void => { desk.out(`${faint(wrap(s, indent))}\n`); };
  if (command === 'help' || flags.has('help')) { desk.out(`${HELP}\n`); return 0; }

  const KEY = join(desk.home, 'me.txt'), WORLDS = join(desk.home, 'universes.txt'), plv = new Pluriverse(existsSync(KEY) ? readKeys(readFileSync(KEY, 'utf8')) : newKeys('Somebody at a keyboard'));
  const opens = await loadWorlds(plv), heads = (u: UniverseId): string => plv.store.heads(u).join(), given = new Map([...plv.store.charters.keys()].map((u) => [u, heads(u)]));
  if (existsSync(WORLDS)) plv.takeIn(readFileSync(WORLDS, 'utf8'));
  /** The worlds that come with the engine are not written down again. */
  const save = (): void => { mkdirSync(desk.home, { recursive: true, mode: 0o700 }); if (!existsSync(KEY)) writeFileSync(KEY, writeKeys(plv.me), { mode: 0o600 }); writeFileSync(WORLDS, plv.copyText([...plv.store.charters.keys()].filter((u) => given.get(u) !== heads(u)))); };
  const universe = (said: string | undefined): UniverseId => {
    if (said === undefined) throw new Refusal('needs-words', 'Which universe?', 'Give its name, or the start of its id. list shows them.');
    const all = [...plv.store.charters.values()], ids = all.filter((c) => /^[0-9a-f]{6,}$/.test(said) && c.id.startsWith(said)), found = ids.length > 0 ? ids : all.filter((c) => c.name.toLowerCase() === said.toLowerCase());
    if (found.length === 1) return (found[0] as (typeof found)[number]).id;
    throw new Refusal('unknown-universe', found.length === 0 ? `Nothing here goes by ${said}.` : `${found.length} universes here go by ${said}.`, found.length === 0 ? 'list shows what there is.' : `Give an id: ${found.map((c) => c.id.slice(0, 12)).join(', ')}.`);
  };
  const name = (u: UniverseId): string => plv.store.charters.get(u)?.name ?? u, some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
  const landed = (r: Landed): void => { save(); say(r.commit ? `${r.forked ? 'In a branch that is yours' : 'In'}: ${name(r.u)}. ${r.commit.note ?? ''}` : 'Nothing was written.'); if (r.commit) aside(`commit ${r.commit.id}`); };

  const list = (): number => {
    for (const c of plv.cards()) {
      const from = c.from.map(name), stand = c.places.map((p) => p.id);
      head(c.name); say(c.why, 2);
      aside([c.u.slice(0, 12), c.how === 'root' ? 'begun from nothing' : c.how === 'fork' ? `left ${from.join(', ')}` : `${from.join(' and ')}, brought together`, `${some(c.facts, 'claim')}, ${c.open} unsettled`, stand.length === 0 ? 'nowhere to stand yet' : `stand in ${stand.join(', ')}`, ...(c.mine ? ['yours'] : []), ...(c.missing > 0 ? [`${some(c.missing, 'commit')} missing`] : [])].join('; '), 2);
    }
    return 0;
  };
  const read = (): number => {
    const u = universe(rest[0]), chapters = plv.codex(u, flags.get('as')), what = rest[1], ch = chapters.find((c) => c.id === what), every = chapters.flatMap((c) => c.entries), hits = every.filter((e) => e.name.toLowerCase() === what?.toLowerCase()), entry = every.find((e) => e.id === what) ?? hits[0];
    if (what === undefined) {
      head(name(u));
      for (const c of chapters) { say(`${c.title} (${c.id}): ${c.entries.length === 0 ? 'nothing yet' : some(c.entries.length, 'entry', 'entries')}`); if (c.entries.length > 0) aside(c.entries.map((e) => e.name).join(', '), 2); }
      return 0;
    }
    if (ch) { head(ch.title); for (const e of ch.entries) { say(`${e.name}${e.disputed > 0 ? ' (disputed)' : ''}`, 2); if (e.lead) aside(e.lead.text, 4); } return 0; }
    if (!entry) throw new Refusal('unknown-entry', `There is no chapter or entry ${what} in ${name(u)}.`, 'Leave it out to see the chapters.');
    head(entry.name);
    for (const x of [...(entry.lead ? [entry.lead] : []), ...entry.body]) say(x.text, 2);
    if (entry.spoken.length > 0) { say(); aside('Elsewhere:', 2); for (const x of entry.spoken) say(x.text, 2); }
    const others = hits.filter((e) => e.id !== entry.id);
    if (others.length > 0) aside(`Of the same name: ${others.map((e) => `${e.id} (${e.kind})`).join(', ')}`);
    return 0;
  };
  const fork = (): number => { const u = plv.fork(universe(rest[0]), { name: rest[1] ?? '', ...(rest[2] === undefined ? {} : { why: rest[2] }) }); save(); say(`Begun: ${name(u)}. It has everything ${name(universe(rest[0]))} had, and goes its own way from here.`); aside(u); return 0; };
  const claims = (title: string, xs: readonly string[]): void => { if (xs.length === 0) return; head(`${title} (${xs.length})`); for (const x of xs.slice(0, 40)) say(x, 2); if (xs.length > 40) aside(`and ${xs.length - 40} more`, 2); };
  const diff = (): number => {
    const a = universe(rest[0]), b = universe(rest[1]), d = plv.compare(a, b), wa = plv.words(a), wb = plv.words(b);
    say(d.same ? `${name(a)} and ${name(b)} say the same.` : `${name(a)} and ${name(b)} have ${some(d.shared, 'claim')} in common.`);
    claims(`Only in ${name(a)}`, d.onlyA.map((f) => wa.claim(f))); claims(`Only in ${name(b)}`, d.onlyB.map((f) => wb.claim(f)));
    claims(`Unsettled only in ${name(a)}`, d.paradoxA.map((p) => p.says)); claims(`Unsettled only in ${name(b)}`, d.paradoxB.map((p) => p.says));
    return 0;
  };
  const converge = (): number => {
    const into = universe(rest[0]), from = universe(rest[1]), p = plv.preview(into, from), w = plv.words(from), here = plv.words(into);
    claims('Gained', p.gained.map((f) => w.claim(f))); claims('Lost', p.lost.map((x) => here.claim(x.fact))); claims('What would hold here from then on', p.turns.map((f) => w.claim(f))); claims('Where your name would stand', p.names.map((x) => x.says));
    claims('Would stand unsettled', p.opened.map((x) => x.says)); claims('Would heal', p.healed.map((x) => x.says)); claims('It asks to be read otherwise, which is left out', p.asks.map((x) => x.says));
    if (!flags.has('yes')) { aside('Nothing was changed. Say it again with --yes to do it.'); return 0; }
    landed(plv.converge(into, from)); return 0;
  };
  const check = (): number => {
    const what = rest[0] ?? '', one = [...plv.store.commits.values()].filter((c) => what.length >= 8 && c.id.startsWith(what)), of = one.length > 0 ? one : (() => { const past = plv.store.closure(plv.store.heads(universe(rest[0]))); return [...past].flatMap((id) => plv.store.commits.get(id) ?? []); })(), runs = of.filter((c) => c.play !== undefined);
    if (runs.length === 0) { say(one.length > 0 ? 'Nobody walked anywhere in that commit.' : 'Nobody has walked here and kept it.'); return 0; }
    let wrong = 0;
    for (const c of runs) { const r = plv.verify(c.id); if (r.result !== 'same') wrong++; say(`${c.id.slice(0, 12)}  ${r.result}. ${r.why}`); if (c.note !== undefined) aside(c.note, 2); }
    say(`${runs.length - wrong} of ${some(runs.length, 'run')} came to the same ending.`);
    return wrong === 0 ? 0 : 1;
  };
  const file = (): string => { const f = flags.get('out'); if (f === undefined || f === '') throw new Refusal('needs-words', 'Where to?', 'Say --out and the name of a file.'); return f; };
  const give = (): number => {
    const to = file(), us = rest.length === 0 ? [universe(undefined)] : rest.map(universe), m = plv.manifest(us);
    say(`${m.universes.join(', ')}: ${some(m.commits, 'commit')} by ${some(m.keys, 'key')}, with everything ever said in them.`);
    if (m.takenBack.length > 0) claims('Taken back since, and still in the history', m.takenBack);
    if (m.alarms.length > 0) { claims('This looks like a secret', m.alarms); if (!flags.has('anyway')) { say('Not written. Say it again with --anyway if it is not one.'); return 1; } }
    if (m.scans.files > 0) say(m.scans.says);
    writeFileSync(to, plv.copyText(us)); say(`Written: ${to}`); return 0;
  };
  const takeIn = (): number => {
    if (rest[0] === undefined) throw new Refusal('needs-words', 'Which file?', 'Give the file somebody exported.');
    const had = new Set(plv.store.charters.keys()), r = plv.takeIn(readFileSync(rest[0], 'utf8')), fresh = [...plv.store.charters.values()].filter((c) => !had.has(c.id));
    save(); say(`${some(r.added.commits, 'new commit')}${fresh.length === 0 ? '' : `, and ${fresh.map((c) => c.name).join(', ')}`}.`);
    claims('Not taken', r.refused.map((x) => `${x.why} ${x.next}`));
    return 0;
  };
  const book = (): number => { const t = plv.book(universe(rest[0])); if (flags.has('out')) { writeFileSync(file(), t); say(`Written: ${file()}`); } else desk.out(`${clean(t)}\n`); return 0; };

  const splats = async (): Promise<number> => {
    const u = universe(rest[0]), to = file(), as = (['spz', 'ply', 'splat'] as const).find((x) => to.toLowerCase().endsWith(`.${x}`)), places = plv.card(u).places, place = places.find((p) => p.id === (rest[1] ?? places[0]?.id)), dense = Number(flags.get('density') ?? 1);
    if (!as) throw new Refusal('needs-words', 'What sort of file?', 'End its name in .spz, .ply or .splat.');
    if (!place) throw new Refusal('unknown-place', rest[1] === undefined ? `There is nowhere to stand in ${name(u)} yet.` : `There is no place ${rest[1]} in ${name(u)}.`, 'list shows the places there are.');
    if (!(dense >= 0.1 && dense <= 3)) throw new Refusal('needs-words', 'How dense?', 'Say a number from 0.1 to 3.');
    const p = plv.place(u, place.id), named = new Set([...p.sites, ...p.beings].flatMap((x) => scanOf('params' in x ? x.params['scan'] : x.look['scan'])?.hash ?? [])); let away = 0;
    // Files of scans may be put beside the worlds, each named by its hash.
    for (const h of named) { const f = join(desk.home, 'scans', `${h}.spz`), b = existsSync(f) ? new Uint8Array(readFileSync(f)) : null; if (b && await hashOf(b) === h) hangScan(h, await openScan(b)); else away++; }
    const t = await takePlace(p, { as, density: dense, sky: flags.has('sky') });
    writeFileSync(to, t.bytes); say(`${place.name}, as ${some(t.splats, 'splat')}. Written: ${to}`);
    if (away > 0) aside(`${some(away, 'scan')} in it ${away === 1 ? 'is' : 'are'} not here, and ${away === 1 ? 'is' : 'are'} drawn by form. Put the files in ${join(desk.home, 'scans')}, each named by its hash and .spz.`);
    return 0;
  };

  /** Standing in a world. It has what an agent has, and nothing more: the bridge's own tools, called here. */
  const play = async (): Promise<number> => {
    const others = flags.has('with') ? new Company(plv, await dial(flags.get('with') ?? '')) : null;
    try { return await stand(others); } finally { others?.close(); }
  };
  const stand = async (others: Company | null): Promise<number> => {
    const tools = createPluriverseHandlers(plv, () => Promise.resolve(opens), others), ask = async (verb: string, args: Record<string, unknown>): Promise<Answer> => await tools[`plv.${verb}`]?.(args) as Answer;
    let now: Seen | undefined, choices: readonly Choice[] = [];
    const offers = (): void => {
      now?.offers.slice(0, 14).forEach((o, i) => { say(`${String(i + 1).padStart(2)}  ${o.name}${o.account === undefined ? '' : `: ${o.account}`}`, 2); if (!o.ready && o.need !== undefined) aside(o.need, 6); });
    };
    const quest = (): void => { const q = now?.quests.find((x) => !x.done); if (q?.now !== undefined) say(`${q.title}. ${q.now}${q.at ? ` (${q.at.join(' ')})` : ''}`); };
    const show = (): void => { if (!now) return; say(`${now.place}, ${String(Math.floor(now.hour)).padStart(2, '0')}:${String(Math.floor((now.hour % 1) * 60)).padStart(2, '0')}. You are ${now.doing} at ${now.at.join(' ')}${now.carries.length > 0 ? `, with ${now.carries.map((x) => x.name).join(', ')}` : ''}.`); for (const x of now.sees) say(`${x.name}, ${x.far} m ${x.to}${x.doing === undefined ? '' : `, ${x.doing}`}`, 2); };
    /** Words of somebody else's, marked as theirs. */
    const heard = (xs: Answer['writtenByStrangers']['company']): void => { for (const x of xs ?? []) say(x.kind === 'said' ? `${x.name ?? 'Somebody'} says: ${x.text}` : x.text, 2); };
    const answer = (r: Answer): void => {
      const w = r.writtenByStrangers;
      if (r.kind === 'refusal') { say(`${w.what ?? ''} ${w.next ?? ''}`); return; }
      heard(w.company);
      for (const e of w.happened ?? []) say(e.kind === 'said' && e.name !== 'you' ? `${e.name}: ${e.text}` : e.kind === 'met' ? `You meet ${e.text}` : e.text, 2);
      for (const t of [w.held, w.crossed, w.did]) if (t !== undefined) say(t);
      now = w.perceive ?? now; choices = w.choices ?? [];
      if (r.nowDo !== undefined && choices.length === 0) say(r.nowDo);
      if (choices.length > 0) { say('This is yours to say.'); choices.forEach((c, i) => { say(`${i + 1}  ${c.label}`, 2); aside(c.ready ? c.means : c.need ?? '', 5); for (const x of c.asks ?? []) aside(`${x.label}${x.options ? ` One of: ${x.options.slice(0, 12).map((y) => y.value).join(', ')}` : ''}${x.required ? '' : ' (may be left out)'}`, 5); }); } else { offers(); quest(); }
    };
    const find = (said: string): string => { const l = said.toLowerCase(), all = now?.sees ?? []; return (all.find((x) => x.id === said) ?? all.find((x) => x.name.toLowerCase().includes(l)))?.id ?? said; };
    const began = await ask('begin_run', { ...(rest[0] === undefined ? {} : { universe: universe(rest[0]) }), ...(flags.has('place') ? { place: flags.get('place') } : {}), ...(flags.has('as') ? { as: flags.get('as') } : {}) });
    if (began.kind === 'refusal') { answer(began); return 1; }
    let run = began.run; now = began.writtenByStrangers.perceive; show(); answer(began); aside('help says what can be typed.');
    const keep = async (): Promise<void> => { const r = await ask('keep', { run }); if (r.kind === 'refusal') { answer(r); return; } heard(r.writtenByStrangers.company); if (r.commit) { save(); say(`Kept in ${r.writtenByStrangers.name ?? ''}. ${r.writtenByStrangers.note ?? ''} ${r.check?.why ?? ''}`); aside(`commit ${r.commit}`); } else say('Nothing to keep.'); };
    const script = flags.get('script'), lines = script === undefined ? desk.lines : readFileSync(script, 'utf8').split('\n');
    /** Does one line. False when it was the last. */
    const one = async (line: string): Promise<boolean> => {
      const [verb = '', ...more] = line.split(/\s+/), what = more.join(' ');
      if (line === '' || line.startsWith('%')) return true;
      if (script !== undefined || !desk.terminal) aside(`> ${line}`);
      const pick = /^\d+$/.test(verb) ? now?.offers[Number(verb) - 1] : verb === 'do' ? now?.offers.find((o) => o.name.toLowerCase().startsWith(what.toLowerCase())) : undefined;
      if (verb === 'quit') return false;
      if (verb === 'help') { desk.out(`${LINES}\n`); return true; }
      if (verb === 'keep') { await keep(); return true; }
      if (verb === 'company') {
        const r = await ask('company', what === '' ? {} : { seconds: Number(what) });
        if (r.kind === 'refusal') { answer(r); return true; }
        const { here = [], asks = [], company } = r.writtenByStrangers;
        say(here.length === 0 ? 'Nobody else is here yet.' : `Here: ${here.map((x) => `${x.name}${x.universes.length === 0 ? '' : `, who shares ${x.universes.map((u) => u.name).join(', ')}`}`).join('; ')}.`);
        for (const x of asks) say(r.asks?.find((a) => a.ask === x.ask)?.yours === true ? 'You ask for company.' : `${x.name} asks for company. Type together to go along.`, 2);
        heard(company); return true;
      }
      if (verb === 'together') {
        const c = await ask('company', {}), theirs = c.asks?.find((a) => !a.yours);
        if (c.kind === 'refusal') { answer(c); return true; }
        const r = await ask('walk_together', { run, ...(theirs ? { ask: theirs.ask } : {}), ...(what === '' ? {} : { others: Number(what) }), seconds: 45, ...(flags.has('anyway') ? { anyway: 'yes' } : {}) });
        run = r.run ?? run; answer(r); if (r.walking === false) say('Nobody has set out with you yet. Type together again to wait longer.');
        return true;
      }
      if (verb === 'say') { const r = await ask('speak', { text: what }); if (r.kind === 'refusal') answer(r); else heard(r.writtenByStrangers.company); return true; }
      if (verb === 'alone') { answer(await ask('go_alone', { run })); return true; }
      if (verb === 'look' && what === '') { show(); offers(); quest(); return true; }
      if (verb === 'choose') {
        const c = choices[Number(more[0]) - 1], said = more.slice(1).join(' ').split('|').map((x) => x.trim());
        if (!c) { say('There is no such choice. The numbers are beside them.'); return true; }
        const r = await ask('do', { run, act: c.act, input: Object.fromEntries((c.asks ?? []).map((x, i) => [x.id, said[i] ?? '']).filter(([, v]) => v !== '')) });
        answer(r.kind === 'refusal' ? { ...r, writtenByStrangers: { ...r.writtenByStrangers, choices } } : r); if (r.commit) save(); return true;
      }
      const spot = more.map(Number), args = pick ? { do: 'deed', deed: pick.deed, ...(pick.on === undefined ? {} : { on: pick.on }) } : verb === 'do' ? { do: 'deed', deed: more[0] ?? '', ...(more[1] === undefined ? {} : { on: more[1] }) }
        : verb === 'go' ? (spot.length === 2 && spot.every(Number.isFinite) ? { do: 'go', to: spot } : { do: 'go', on: find(what) }) : verb === 'wait' ? { do: 'wait', seconds: what === '' ? 5 : Number(what) } : verb === 'look' ? { do: 'look', on: find(what) } : null;
      if (!args) { say(`Nothing is called ${verb} here. help says what can be typed.`); return true; }
      answer(await ask('act', { run, ...args }));
      return true;
    };
    const prompt = (): void => { if (desk.terminal && script === undefined) desk.out('> '); };
    prompt();
    // Somebody at a keyboard hears the others without having to ask.
    const ear = others && desk.terminal && script === undefined ? setInterval(() => { void ask('company', {}).then((r) => { heard(r.writtenByStrangers.company); }); }, 1000) : null;
    try { for await (const raw of lines) { if (!await one(raw.trim())) break; prompt(); } } finally { if (ear) clearInterval(ear); }
    await keep(); save();
    return 0;
  };

  const relay = async (): Promise<number> => {
    const port = Number(flags.get('port') ?? 0), host = flags.get('host'), word = flags.get('word');
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Refusal('needs-words', 'Which port?', 'Give a number up to 65535, or leave it out.');
    const r = await openRelay({ port, ...(host === undefined ? {} : { host }), ...(word === undefined ? {} : { word }) });
    say(r.address);
    say(`Whoever has this address hears everything that is said on it, and it keeps nothing. ${host === undefined ? 'Only programs on this machine can reach it.' : 'Other machines may be able to reach it. What goes over it is signed, and is not secret.'}`);
    aside('Give it with play --with, in PLURIVERSE_RELAY to the bridge, or under Join a relay in the page. It goes on until you stop it.');
    await new Promise<void>((ok) => { process.once('SIGINT', () => { ok(); }); process.once('SIGTERM', () => { ok(); }); });
    await r.close(); return 0;
  };

  const commands: Readonly<Record<string, () => number | Promise<number>>> = { list, read, play, relay, fork, diff, converge, check, export: give, import: takeIn, book, splats };
  try {
    const go = Object.hasOwn(commands, command) ? commands[command] : undefined;
    if (!go) { say(`There is no command ${command}.`); desk.out(`${HELP}\n`); return 2; }
    return await go();
  } catch (e) { if (!(e instanceof Refusal)) throw e; say(`${e.message} ${e.next}`); return 1; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const terminal = process.stdout.isTTY === true && process.env['NO_COLOR'] === undefined;
  // Whoever reads this may stop reading, as head does. That is not a fault.
  process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code !== 'EPIPE') throw e; });
  process.exitCode = await main(process.argv.slice(2), {
    out: (s) => { process.stdout.write(s); }, home: process.env['PLURIVERSE_HOME'] ?? join(homedir(), '.pluriverse'), terminal, width: Math.min(100, process.stdout.columns ?? 100),
    // Made when it is first asked for: a command that reads no lines must not wait for any.
    lines: { [Symbol.asyncIterator]: () => createInterface({ input: process.stdin })[Symbol.asyncIterator]() },
  });
}
