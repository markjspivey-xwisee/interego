/**
 * Pluriverse from the command line: `npx tsx applications/pluriverse/tools/cli.ts help`.
 * Your key and whatever you have made are kept in PLURIVERSE_HOME (~/.pluriverse unless said), which is begun the first time something is written.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { pluriverseAffordances } from '../affordances.js';
import { Agents, Shelf, shelfOf } from '../bridge/agents.js';
import { byCommand, inside, overBridge, refusal, seat as sitIn, walk as walkAs, type Hands, type Mind, type Reply, type Turns } from '../bridge/drive.js';
import { Company, createPluriverseHandlers, dial, loadWorlds, meantBy, openRelay } from '../bridge/handlers.js';
import { likeliest, newKeys, plainly } from '../src/bytes.js';
import { gist, kept } from '../src/codex.js';
import { Pluriverse, Refusal, type Landed } from '../src/engine.js';
import { linkTo, newMeeting, readMeeting } from '../src/meet.js';
import { twoWays } from '../src/multiverse.js';
import { outright } from '../src/replay.js';
import { hashOf, scanOf } from '../src/scans.js';
import type { Driver, Fact, UniverseId } from '../src/types.js';
import { openScan } from '../splat/cloud.js';
import { hangScan, takePlace } from '../splat/paint.js';

/**
 * Where it reads and writes, so that a test can stand in for a terminal. `typed`: whether somebody is typing here, as far as can be told. `driver`: who drives it, where that was said.
 */
export interface Desk { readonly out: (s: string) => void; readonly lines: AsyncIterable<string>; readonly home: string; readonly terminal: boolean; readonly typed?: boolean; readonly driver?: string | undefined; readonly width?: number; readonly signal?: AbortSignal }

const HELP = `Pluriverse

  list                                     the universes here
  read <universe> [chapter or entry]       the codex, or one part of it        --as <who>: as that telling has it
                                           --all: with how it ends and how it works
  play [universe]                          stand in it and act, a line at a time; help says what a line can be
                                           Where you have been before you go on where you left off. --original: as it was written
                                           --place <place>  --as <who>  --script <file>
                                           --with <link or address>: with whoever else is at that meeting, or on that relay
  begin <name> --turns <what it turns over>   a universe of your own           --question <words>  --place <its first place>
                                           --now <year>: whatever is built or born later is still to come
  say <universe> <entry> <what> <words>    says something of an entry: say "My Row" Marta wants "One quiet loaf."
  say <universe> --kind <kind> --name <name> [--says <words>] [--is <json>]    begins an entry
                                           A deed is given on, does and costs that way, and a story step, with done: begin one, and it says how
  council <universe> [seat]                what the six seats have to say, and what they would ask you
                                           --say <words>: your answer  --name <name>: what it is called  --take <n>: writes one in
  history <universe> [entry]               who wrote what, and whether a person or a model did where they said
  fork <universe> <name> [what is otherwise there]
  diff <universe> <universe>               what each says that the other does not
  converge <into> <from> [--yes]           what would come of it; with --yes, does it, and says where each thing that is unsettled can be walked up to
  check <commit or universe>               replays the runs in it
  export <universe>... --out <file>        as text anybody can take in         --anyway: though it looks like it holds a secret
  import <file>                            takes in what export or publish wrote, or a published graph
  publish <universe> [--out <file>]        what the publish_context tool of an Interego relay takes, to keep it in a pod. Sends nothing
  book <universe> [--out <file>]           the whole world as somebody would read it
                                           --change: with its workings, to be changed and given back in the page's Codex
  splats <universe> [place] --out <file>   a place as a .spz, .ply or .splat that any splat viewer opens
                                           --sky: with its sky and far hills   --density <0.1 to 3>
  meet                                     makes a link that somebody else can open, wherever they are, to meet you
                                           --at <its host>: over a relay of your own in the internet, made with deploy/Dockerfile.pluriverse-relay
  relay [--port <n>]                       starts a relay on this machine for whoever has its address. meet makes no links for it
                                           --host <its address>: for other machines too   --word <word>: the end of its address

An agent of yours can do any of this, and say so with --model <name>: it has a key and universes of its own then. It can also be run from here, a turn at a time.
Its command is given each charge on its standard input and answers on its standard output.

  seat <universe> [seat] --run <command>   sits it in one seat of your council, or in all six in turn. What passes the gate is written in as only possible
                                           --share: with --with, gives whoever is there the universe and every answer
  walk [universe] --run <command>          walks it through a world, and keeps what comes of that    --aim <what it is to do>  --place <place>
                                           --together: with whoever else is there, as it is with --with

  For both: --times <turns>  --every <seconds between them>  --patience <seconds it may take>  --model <what it goes by>
            --with <link or address>: over a relay   --bridge <address>: by a bridge that is running, where its worlds are kept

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

interface Seen { readonly place: string; readonly hour: number; readonly at: readonly number[]; readonly doing?: string; readonly carries?: readonly { readonly name: string }[]; readonly sees?: readonly { readonly id: string; readonly name: string; readonly far: number; readonly to: string; readonly doing?: string; readonly says?: string }[];
  readonly offers?: readonly { readonly deed: string; readonly on?: string; readonly name: string; readonly account?: string; readonly need?: string }[]; readonly quests?: readonly { readonly title: string; readonly done?: boolean; readonly now?: string; readonly at?: readonly number[] }[] }
interface Choice { readonly act: string; readonly label: string; readonly means: string; readonly need?: string; readonly asks?: readonly { readonly id: string; readonly label: string; readonly optional?: boolean; readonly oneOf?: string | readonly string[] | Readonly<Record<string, string>> }[] }
interface Answer { readonly kind?: string; readonly run?: string; readonly universe?: string; readonly commit?: string | null; readonly check?: { readonly result: string; readonly why: string };
  readonly writtenByStrangers: { readonly happened?: readonly { readonly name: string; readonly kind: string; readonly text: string }[]; readonly perceive?: Seen; readonly choices?: readonly Choice[]; readonly lists?: Readonly<Record<string, readonly string[] | Readonly<Record<string, string>>>>; readonly wouldBe?: object; readonly held?: string; readonly crossed?: string; readonly name?: string; readonly note?: string; readonly did?: string; readonly company?: readonly { readonly kind: string; readonly name?: string; readonly text: string }[]; readonly here?: readonly { readonly name: string; readonly universes: Readonly<Record<string, string>> }[]; readonly asks?: readonly { readonly ask: string; readonly name: string }[] }
  readonly goesOn?: string; readonly walking?: unknown; readonly unreachable?: string; readonly asks?: readonly { readonly ask: string; readonly yours: boolean; readonly cannot?: string }[]; readonly nowDo?: string }

/** Does what one line at a terminal asks for. What cannot be done is said in a sentence, wherever it comes to light. */
export async function main(argv: readonly string[], desk: Desk): Promise<number> {
  try { return await carryOut(argv, desk); } catch (e) { if (!(e instanceof Refusal)) throw e; desk.out(`${e.message} ${e.next}\n`); return 1; }
}
async function carryOut(argv: readonly string[], desk: Desk): Promise<number> {
  const words: string[] = [], flags = new Map<string, string>(), BARE = new Set(['yes', 'anyway', 'help', 'sky', 'share', 'together', 'all', 'change', 'original']);
  for (let i = 0; i < argv.length; i++) { const a = argv[i] as string; if (!a.startsWith('--')) words.push(a); else if (BARE.has(a.slice(2))) flags.set(a.slice(2), 'yes'); else flags.set(a.slice(2), argv[i + 1]?.startsWith('--') === false ? argv[++i] as string : ''); }
  const [command = 'help', ...rest] = words, width = desk.width ?? 100, bold = (s: string): string => (desk.terminal ? `\u001b[1m${s}\u001b[0m` : s), faint = (s: string): string => (desk.terminal ? `\u001b[2m${s}\u001b[0m` : s);
  /** Letters that would move the cursor or change its colour are for this program to print, and not for a world. */
  const clean = (s: string): string => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
  const wrap = (s: string, indent = 0): string => clean(s).split('\n').map((line) => { const out: string[] = []; let at = ''; for (const w of line.split(' ')) { if (at !== '' && at.length + w.length + 1 > width - indent) { out.push(at); at = w; } else at = at === '' ? w : `${at} ${w}`; } return [...out, at].map((l) => ' '.repeat(indent) + l).join('\n'); }).join('\n');
  const say = (s = '', indent = 0): void => { desk.out(`${wrap(s, indent)}\n`); }, head = (s: string): void => { desk.out(`${bold(clean(s))}\n`); }, aside = (s: string, indent = 0): void => { desk.out(`${faint(wrap(s, indent))}\n`); };
  if (command === 'help' || flags.has('help')) { desk.out(`${HELP}\n`); return 0; }

  // Who drives it is said as far as it is known. Lines out of a file could be anybody's, and nothing is claimed for them.
  const model = flags.get('model'), driver: Driver | null = model !== undefined || desk.driver === 'model' || command === 'seat' ? 'model' : desk.driver === 'person' || (desk.typed === true && !flags.has('script')) ? 'person' : null;
  /** What only looks leaves nothing behind. Anything else may sign, and settles first whose key this folder has. */
  const looks = ['list', 'read', 'history', 'diff', 'check', 'publish', 'export', 'book', 'splats', 'relay', 'meet'].includes(command);
  const own = new Shelf(desk.home), { shelf, keys } = model === undefined || command === 'walk' ? { shelf: own, keys: own.key(() => newKeys(desk.typed === true ? 'Somebody at a keyboard' : 'Somebody'), !looks) } : shelfOf(desk.home, model.trim() === '' ? undefined : model);
  const plv = new Pluriverse(keys, { driver }), mine = join(desk.home, 'universes.txt');
  /** The worlds that come with the engine and, for an agent of yours, those that you have. */
  const worlds = async (to: Pluriverse): ReturnType<typeof loadWorlds> => { const o = await loadWorlds(to); if (existsSync(mine)) to.takeIn(readFileSync(mine, 'utf8')); return o; };
  const opens = await (shelf === own ? loadWorlds : worlds)(plv); shelf.open(plv);
  const save = (): void => { shelf.save(plv); };
  /** What an agent has on a bridge, for what is asked here. */
  const hands = (company: Company | null = null, saves = true): Hands => { const tools = createPluriverseHandlers(plv, () => Promise.resolve(opens), company, { stood: shelf.stood }); return async (verb, args) => { const r = await tools[`plv.${verb}`]?.({ ...args }) as Reply; if (saves) save(); return r; }; };
  const universe = (said: string | undefined): UniverseId => {
    if (said === undefined) throw new Refusal('needs-words', 'Which universe?', 'Give its name, or the start of its id. list shows them.');
    return meantBy(plv, said, 'list shows what there is.');
  };
  /** That what somebody did to a universe is not in it, but in the branch beside it. */
  const elsewhere = (u: UniverseId): void => { const b = plv.beside(u); if (b !== null && b !== u) aside(`This is ${name(u)} as it was written. What you did to it is in ${name(b)} (${b.slice(0, 12)}).`); };
  /** What is in a file that somebody named, or that it is not to be had. */
  const lookIn = (f: string, what: string): string => { try { return readFileSync(f, 'utf8'); } catch (e) { const { code } = e as NodeJS.ErrnoException; throw new Refusal('no-file', code === 'ENOENT' ? `There is no file ${f} here.` : code === 'EISDIR' ? `${f} is a folder, and not a file.` : `The file ${f} cannot be read.`, what); } };
  const putIn = (f: string, x: string | Uint8Array): void => { try { writeFileSync(f, x); } catch (e) { const { code } = e as NodeJS.ErrnoException; throw new Refusal('no-file', code === 'ENOENT' ? `There is no folder to put ${f} in.` : code === 'EISDIR' ? `${f} is a folder, and not a file.` : `${f} cannot be written to.`, 'Give --out the path to a file in a folder that is there.'); } };
  const name = (u: UniverseId): string => plv.title(u), some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
  const landed = (r: Landed): void => { save(); say(r.commit ? `${r.forked ? 'In a branch that is yours' : 'In'}: ${name(r.u)}. ${r.commit.note ?? ''}` : 'Nothing was written.'); if (r.commit) aside(`commit ${r.commit.id}`); };

  const list = (): number => {
    for (const c of plv.cards()) {
      const from = c.from.map(name), stand = c.places.map((p) => `${p.name} [${p.id}]`);
      head(c.name); say(c.why, 2);
      aside([c.u.slice(0, 12), c.how === 'root' ? 'begun from nothing' : c.how === 'fork' ? `left ${from.join(', ')}` : `${from.join(' and ')}, brought together`, `${some(c.facts, 'claim')}, ${c.open} unsettled`, stand.length === 0 ? 'nowhere to stand yet' : `stand in ${stand.join(', ')}`, ...(c.mine ? ['yours'] : []), ...(c.missing > 0 ? [`${some(c.missing, 'commit')} missing`] : [])].join('; '), 2);
    }
    return 0;
  };
  const read = (): number => {
    const u = universe(rest[0]), chapters = plv.codex(u, flags.get('as')), what = rest[1], ch = chapters.find((c) => c.id === what), every = chapters.flatMap((c) => c.entries), hits = what === undefined ? [] : every.filter((e) => plainly(e.name) === plainly(what)), entry = every.find((e) => e.id === what || what?.endsWith(` [${e.id}]`) === true) ?? hits.find((e) => e.name === what) ?? hits[0];
    if (what === undefined) {
      head(name(u)); elsewhere(u);
      for (const c of chapters) { say(`${c.title} (${c.id}): ${c.entries.length === 0 ? 'nothing yet' : some(c.entries.filter((e) => !e.bare).length, 'entry', 'entries')}`); if (c.entries.length > 0) aside(c.entries.filter((e) => !e.bare).map((e) => e.name).join(', '), 2); }
      return 0;
    }
    if (ch) { head(ch.title); const also = ch.entries.filter((e) => e.bare), hushed = ch.entries.filter((e) => e.hushed); for (const e of ch.entries.filter((x) => !x.bare && !x.hushed)) { say(`${e.name}${e.disputed > 0 ? ' (disputed)' : ''}`, 2); if (e.lead) aside(e.lead.text, 4); } if (hushed.length > 0) say(kept(hushed), 2); if (also.length > 0) say(`Also here: ${[...new Set(also.map((e) => e.name))].join(', ')}.`, 2); return 0; }
    if (!entry) { const within = every.filter((e) => what.length > 2 && plainly(e.name).includes(plainly(what))).slice(0, 6), one = within.length > 0 ? null : likeliest(what, every.map((e) => e.name)), near = one === null ? within : every.filter((e) => e.name === one).slice(0, 1); throw new Refusal('unknown-entry', `There is no chapter or entry ${what} in ${name(u)}.`, near.length > 0 ? `There is ${near.map((e) => e.name).join(', ')}.` : 'Leave it out to see the chapters.'); }
    head(entry.name);
    if (entry.lead) { say(entry.lead.text, 2); if (entry.by.length > 0) aside(`${entry.first ? `${entry.first.map((k) => plv.who(k).name).join(' and ')}, told apart by ` : ''}${entry.by.map((k) => plv.who(k).name).join(' and ')}`, 2); }
    if (entry.body.length > 0) say(entry.body.map((x) => x.text).join(' '), 2);
    if (entry.spoken.length > 0) { say(); aside('Elsewhere:', 2); for (const x of entry.spoken) say(x.text, 2); }
    const more = (title: string, xs: readonly { readonly text: string }[]): void => { if (xs.length > 0) { say(); aside(title, 2); for (const x of xs) say(x.text, 2); } };
    if (flags.has('all')) { more(entry.kind === 'thread' ? 'How it ends:' : 'Only found out later:', entry.later); more('How it works:', entry.works); }
    else if (entry.later.length + entry.works.length > 0) { say(); aside(`${[...(entry.later.length > 0 ? [entry.kind === 'thread' ? 'how it ends' : 'what is only found out later'] : []), ...(entry.works.length > 0 ? ['how it works'] : [])].join(' and ').replace(/^h|^w/, (x) => x.toUpperCase())}: --all tells it.`, 2); }
    const others = hits.filter((e) => e.id !== entry.id);
    if (others.length > 0) aside(`Of the same name: ${others.map((e) => `the ${e.kind} ${e.name} [${e.id}]`).join(', ')}`);
    return 0;
  };
  const fork = (): number => { const u = plv.fork(universe(rest[0]), { name: rest[1] ?? '', ...(rest[2] === undefined ? {} : { why: rest[2] }) }); save(); say(`Begun: ${name(u)}. It has everything ${name(universe(rest[0]))} had, and goes its own way from here.`); aside(u); aside(`play "${name(u)}" stands you in it, and say "${name(u)}" <entry> <what> <words> changes it. converge "${name(universe(rest[0]))}" "${name(u)}" would bring it back.`); return 0; };
  const claims = (title: string, xs: readonly string[]): void => { if (xs.length === 0) return; head(`${title} (${xs.length})`); for (const x of xs.slice(0, 40)) say(x, 2); if (xs.length > 40) aside(`and ${xs.length - 40} more`, 2); };
  /** Claims out of a whole world: what is worth hearing, first things first, and the rest counted. */
  const worth = (title: string, u: UniverseId, w: ReturnType<Pluriverse['words']>, facts: readonly Fact[]): void => { const g = gist(plv.view(u), facts); claims(title, g.told.map((f) => w.claim(f))); if (g.smaller > 0) aside(`${g.told.length > 0 ? 'and ' : `${title}: `}${g.smaller.toLocaleString('en')} smaller ${g.smaller === 1 ? 'thing' : 'things'}`, g.told.length > 0 ? 2 : 0); };
  const diff = (): number => {
    const a = universe(rest[0]), b = universe(rest[1]), d = plv.compare(a, b), wa = plv.words(a), wb = plv.words(b);
    say(d.same ? `${name(a)} and ${name(b)} say the same.` : `${name(a)} and ${name(b)} have ${some(d.shared, 'claim')} in common.`);
    claims(`Unsettled only in ${name(a)}`, d.paradoxA.map((p) => p.says)); claims(`Unsettled only in ${name(b)}`, d.paradoxB.map((p) => p.says));
    worth(`Only in ${name(a)}`, a, wa, d.onlyA); worth(`Only in ${name(b)}`, b, wb, d.onlyB);
    return 0;
  };
  const converge = (): number => {
    const into = universe(rest[0]), from = universe(rest[1]), p = plv.preview(into, from), w = plv.words(from), here = plv.words(into);
    const turns = new Set(p.turns.map((f) => f.k)), ways = twoWays(p.opened), own = plv.card(into).mine ? null : plv.beside(into);
    if (own !== null && own !== into) aside(`This is held against ${name(own)}, which is your branch of ${name(into)}, and that is where it would go.`);
    if (p.years) say(`It is the year ${p.years.here} in ${name(into)}, and ${p.years.there} in ${name(from)}. Everything stays in the year of the world it came from, until somebody settles which year it is.`);
    if (p.way) say(`A way would open from ${here.name(p.way.from)} to ${w.name(p.way.to)}, and one could walk from the one world into the other.`);
    claims('What would hold here from then on', p.turns.map((f) => w.claim(f))); claims('Where your name would stand', p.names.map((x) => x.says)); claims('What would be told two ways', ways.differ.map((x) => x.says)); claims('Disputes that would be over', p.healed.map((x) => x.says)); if (!flags.has('yes')) claims('Unsettled already, and still so', p.held.filter((x) => !x.held).map((x) => x.says));
    worth('What would be gained', from, w, p.gained.filter((f) => !turns.has(f.k))); worth('What would no longer stand', into, here, p.lost.map((x) => x.fact)); claims('What one side has stopped saying, and the other still says', ways.stopped); claims('It asks to be read otherwise, which is left out', p.asks.filter((x) => !p.quiet.includes(x.dot)).map((x) => (x.bears === undefined ? x.says : `${x.says} ${x.bears}`)));
    if (p.quiet.length > 0) aside(`With it ${p.quiet.length === 1 ? 'comes a rule' : `come ${p.quiet.length} rules`} about things that only ${name(from)} speaks of. Nothing said here changes by ${p.quiet.length === 1 ? 'it' : 'them'}.`);
    if (!flags.has('yes')) { aside('Nothing was changed. Say it again with --yes to do it.'); return 0; }
    const r = plv.converge(into, from), { open } = plv.view(r.u); landed(r);
    // What is argued about stands in a place, as one body told two ways or as a marker, or it stands nowhere and nobody can walk up to it.
    const stands = new Map(open.length === 0 ? [] : plv.card(r.u).places.flatMap((at) => plv.place(r.u, at.id).sites.flatMap((s) => (s.side && !s.side.out ? [[s.side.paradox, at] as const] : [])))), met = open.filter((x) => stands.has(x.id)), nowhere = open.filter((x) => !stands.has(x.id)), first = stands.get(met[0]?.id ?? '');
    claims('Unsettled in it now, and to be walked up to', met.map((x) => `${x.says} It stands in ${stands.get(x.id)?.name ?? ''} [${stands.get(x.id)?.id ?? ''}].`)); claims('Unsettled in it now, and standing in no place', nowhere.map((x) => x.says));
    if (open.length === 0) aside(`Nothing in it is unsettled. play "${name(r.u)}" stands you in it.`);
    if (first) aside(`To settle one: play "${name(r.u)}" --place ${first.id}, go to what is argued about, do settle, and choose, with its number, one of the ways it lists.`);
    if (nowhere.length > 0) aside('What stands in no place is settled in the Codex of the page, or by plv.settle on the bridge.');
    return 0;
  };
  const check = (): number => {
    const what = rest[0] ?? '', one = [...plv.store.commits.values()].filter((c) => what.length >= 8 && c.id.startsWith(what)), of = one.length > 0 ? one : (() => { const past = plv.store.closure(plv.store.heads(universe(rest[0]))); return [...past].flatMap((id) => plv.store.commits.get(id) ?? []); })(), runs = of.filter((c) => c.play !== undefined);
    if (runs.length === 0) { say(one.length > 0 ? 'Nobody walked anywhere in that commit.' : 'Nobody has walked here and kept it.'); return 0; }
    let wrong = 0, unknown = 0;
    for (const c of runs) { const r = plv.verify(c.id); if (r.result === 'different') wrong++; else if (r.result !== 'same') unknown++; say(`${c.id.slice(0, 12)}  ${r.result}. ${r.why}`); if (c.note !== undefined) aside(c.note, 2); for (const x of r.unproved) aside(outright(x) ? x : `Taken on trust: ${x}`, 2); }
    say(`${runs.length - wrong - unknown} of ${some(runs.length, 'run')} came to the same ending.${unknown === 0 ? '' : ` ${unknown} could not be checked here, which says nothing against ${unknown === 1 ? 'it' : 'them'}.`}`);
    return wrong === 0 ? 0 : 1;
  };
  const file = (): string => { const f = flags.get('out'); if (f === undefined || f === '') throw new Refusal('needs-words', 'Where to?', 'Say --out and the name of a file.'); return f; };
  const give = (): number => {
    const to = file(), us = rest.length === 0 ? [universe(undefined)] : rest.map(universe), m = plv.manifest(us);
    say(`${m.universes.join(', ')}: ${some(m.commits, 'commit')} by ${some(m.keys, 'key')}, with everything ever said in them.`);
    if (m.takenBack.length > 0) claims('Taken back since, and still in the history', m.takenBack);
    if (m.alarms.length > 0) { claims('This looks like a secret', m.alarms); if (!flags.has('anyway')) { say('Not written. Say it again with --anyway if it is not one.'); return 1; } }
    if (m.scans.files > 0) say(m.scans.says);
    putIn(to, plv.copyText(us)); say(`Written: ${to}`); if (us.length === 1 && us[0] !== undefined) elsewhere(us[0]); aside('Whoever is given that file takes it in with import, or in the Loom of the page under Take one in.'); return 0;
  };
  const takeIn = (): number => {
    if (rest[0] === undefined) throw new Refusal('needs-words', 'Which file?', 'Give the file somebody exported.');
    const had = new Set(plv.store.charters.keys()), r = plv.takeIn(lookIn(rest[0], 'Give the path to what export or publish wrote.')), fresh = [...plv.store.charters.values()].filter((c) => !had.has(c.id));
    save(); say(r.added.commits + fresh.length + r.refused.length + r.parked.length === 0 ? 'All of it was here already.' : `${some(r.added.commits, 'new commit')}${fresh.length === 0 ? '' : `, and ${fresh.map((c) => name(c.id)).join(', ')}`}.`);
    claims('Not taken', r.refused.map((x) => `${x.why} ${x.next}`));
    if (r.parked.length > 0) say(`${some(r.parked.length, 'commit')} ${r.parked.length === 1 ? 'waits' : 'wait'} for something that was left out or never came. Ask for the text again from whoever made it.`);
    return 0;
  };
  const book = (): number => { const u = universe(rest[0]), t = flags.has('change') ? plv.book(u) : plv.reading(u, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })); if (flags.has('out')) { putIn(file(), t); say(`Written: ${file()}`); elsewhere(u); } else desk.out(`${clean(t)}\n`); return 0; };

  const splats = async (): Promise<number> => {
    const u = universe(rest[0]), to = file(), as = (['spz', 'ply', 'splat'] as const).find((x) => to.toLowerCase().endsWith(`.${x}`)), places = plv.card(u).places, place = rest[1] === undefined ? places[0] : places.find((p) => p.id === rest[1] || p.name.toLowerCase() === rest[1]?.toLowerCase()), dense = Number(flags.get('density') ?? 1);
    if (!as) throw new Refusal('needs-words', 'What sort of file?', 'End its name in .spz, .ply or .splat.');
    if (!place) throw new Refusal('unknown-place', rest[1] === undefined ? `There is nowhere to stand in ${name(u)} yet.` : `There is no place ${rest[1]} in ${name(u)}.`, 'list shows the places there are.');
    if (!(dense >= 0.1 && dense <= 3)) throw new Refusal('needs-words', 'How dense?', 'Say a number from 0.1 to 3.');
    const p = plv.place(u, place.id), named = new Set([...p.sites, ...p.beings].flatMap((x) => scanOf('params' in x ? x.params['scan'] : x.look['scan'])?.hash ?? [])); let away = 0;
    // Files of scans may be put beside the worlds, each named by its hash.
    for (const h of named) { const f = join(desk.home, 'scans', `${h}.spz`), b = existsSync(f) ? new Uint8Array(readFileSync(f)) : null; if (b && await hashOf(b) === h) hangScan(h, await openScan(b)); else away++; }
    const t = await takePlace(p, { as, density: dense, sky: flags.has('sky') });
    putIn(to, t.bytes); say(`${place.name}, as ${some(t.splats, 'splat')}. Written: ${to}`);
    if (away > 0) aside(`${some(away, 'scan')} in it ${away === 1 ? 'is' : 'are'} not here, and ${away === 1 ? 'is' : 'are'} drawn by form. Put the files in ${join(desk.home, 'scans')}, each named by its hash and .spz.`);
    return 0;
  };

  /** Standing in a world. It has what an agent has, and nothing more: the bridge's own tools, called here. */
  const play = async (): Promise<number> => {
    const others = flags.has('with') ? new Company(plv, await dial(flags.get('with') ?? '')) : null;
    try { return await stand(others); } finally { others?.close(); }
  };
  const stand = async (others: Company | null): Promise<number> => {
    const tools = hands(others, false), ask = async (verb: string, args: Record<string, unknown>): Promise<Answer> => await tools(verb, args) as unknown as Answer;
    let now: Seen | undefined, choices: readonly Choice[] = [], /** Whether the numbers shown last stand by the choices, and not by the offers. */ mine = false;
    const offers = (): void => { mine = false; now?.offers?.slice(0, 14).forEach((o, i) => { say(`${String(i + 1).padStart(2)}  ${o.name}${o.account === undefined ? '' : `: ${o.account}`}`, 2); if (o.need !== undefined) aside(o.need, 6); }); };
    const quest = (): void => { const q = now?.quests?.find((x) => x.done !== true && x.now !== undefined); if (q) say(`${q.title}. ${q.now ?? ''}${q.at ? ` (${q.at.join(' ')})` : ''}`); };
    const show = (): void => { if (!now) return; say(`${now.place}, ${String(Math.floor(now.hour)).padStart(2, '0')}:${String(Math.floor((now.hour % 1) * 60)).padStart(2, '0')}. You are ${now.doing ?? 'standing'} at ${now.at.join(' ')}${now.carries ? `, with ${now.carries.map((x) => x.name).join(', ')}` : ''}.`); for (const x of now.sees ?? []) say(`${x.name}, ${x.far} m ${x.to}${x.doing === undefined ? '' : `, ${x.doing}`}`, 2); };
    /** Words of somebody else's, marked as theirs. */
    const heard = (xs: Answer['writtenByStrangers']['company']): void => { for (const x of xs ?? []) say(x.kind === 'said' ? `${x.name ?? 'Somebody'} says: ${x.text}` : x.text, 2); };
    const past = (r: Answer): void => { heard(r.writtenByStrangers.company); for (const e of r.writtenByStrangers.happened ?? []) say(e.kind === 'said' && e.name !== 'you' ? `${e.name}: ${e.text}` : e.kind === 'met' ? `You meet ${e.text}` : e.text, 2); };
    const answer = async (r: Answer): Promise<void> => {
      const no = refusal(r as unknown as Reply);
      if (no !== null) { say(no); return; }
      past(r); const w = r.writtenByStrangers;
      for (const t of [w.held, w.crossed, w.did]) if (t !== undefined) say(t);
      choices = w.choices ?? [];
      // An act tells only what is new. Here the whole of it stands on the screen each time.
      const all = await ask('perceive', { run }); if (all.kind !== 'refusal') { past(all); now = all.writtenByStrangers.perceive ?? now; }
      if (r.nowDo !== undefined && choices.length === 0) say(r.nowDo);
      if (choices.length === 0) { offers(); quest(); return; }
      mine = true; say('This is yours to say. Type choose, a number, and what it asks for, with | between two answers.');
      const oneOf = (x: NonNullable<Choice['asks']>[number]): readonly string[] => { const o = typeof x.oneOf === 'string' ? w.lists?.[x.oneOf] : x.oneOf; return o === undefined ? [] : Array.isArray(o) ? o as readonly string[] : Object.keys(o); };
      choices.forEach((c, i) => { say(`${i + 1}  ${c.label}`, 2); aside(c.need ?? c.means, 5); for (const x of c.asks ?? []) { const of = oneOf(x); aside(`${x.label}${of.length > 0 ? ` One of: ${of.slice(0, 12).join(', ')}` : ''}${x.optional === true ? ' (may be left out)' : ''}`, 5); } });
    };
    const find = (said: string): string => { const l = plainly(said), all = now?.sees ?? []; return (all.find((x) => x.id === said) ?? all.find((x) => plainly(x.name) === l) ?? all.find((x) => plainly(x.name).includes(l)))?.id ?? said; };
    const script = flags.get('script'), lines = script === undefined ? desk.lines : lookIn(script, 'Give --script the path to a file with a line for each thing to do.').split('\n');
    const began = await ask('begin_run', { ...(flags.has('original') ? { original: 'yes' } : {}), ...(rest[0] === undefined ? {} : { universe: universe(rest[0]) }), ...(flags.has('place') ? { place: flags.get('place') } : {}), ...(flags.has('as') ? { as: flags.get('as') } : {}) });
    let run = began.run;
    if (began.kind === 'refusal') { await answer(began); return 1; }
    if (typeof began.goesOn === 'string') { const u = [...plv.store.charters.keys()].find((x) => x.startsWith(began.universe ?? '-')); say(`You have been here before, and go on in ${u === undefined ? 'your branch' : name(u)}, where what you did is. --original stands you in it as it was written.`); }
    now = began.writtenByStrangers.perceive; show(); await answer(began); aside('help says what can be typed.');
    const keep = async (): Promise<void> => { const r = await ask('keep', { run }); if (r.kind === 'refusal') { await answer(r); return; } heard(r.writtenByStrangers.company); if (r.commit) { save(); say(`Kept in ${r.writtenByStrangers.name ?? ''}. ${r.writtenByStrangers.note ?? ''} ${r.check?.why ?? ''}`); aside(`commit ${r.commit}`); } else say('Nothing to keep.'); };
    /** Does one line. False when it was the last. */
    const one = async (line: string): Promise<boolean> => {
      const [verb = '', ...more] = (mine && /^\d+(?:\s|$)/.test(line) ? `choose ${line}` : line).split(/\s+/), what = more.join(' ');
      if (line === '' || line.startsWith('%')) return true;
      if (script !== undefined || !desk.terminal) aside(`> ${line}`);
      const pick = /^\d+$/.test(verb) ? now?.offers?.[Number(verb) - 1] : verb === 'do' ? now?.offers?.find((o) => plainly(o.name).startsWith(plainly(what))) : undefined;
      if (verb === 'quit') return false;
      if (verb === 'help') { desk.out(`${LINES}\n`); return true; }
      if (verb === 'keep') { await keep(); return true; }
      if (verb === 'company') {
        const r = await ask('company', what === '' ? {} : { seconds: Number(what) });
        if (r.kind === 'refusal') { await answer(r); return true; }
        const { here = [], asks = [], company } = r.writtenByStrangers;
        say(r.unreachable !== undefined ? `${r.unreachable} Until it is back nobody can be heard.` : here.length === 0 ? 'Nobody else is here yet.' : `Here: ${here.map((x) => `${x.name}${Object.keys(x.universes).length === 0 ? '' : `, who shares ${Object.values(x.universes).join(', ')}`}`).join('; ')}.`);
        for (const x of asks) { const a = r.asks?.find((y) => y.ask === x.ask); say(a?.yours === true ? 'You ask for company.' : `${x.name} asks for company. ${a?.cannot ?? 'Type together to go along.'}`, 2); }
        heard(company); return true;
      }
      if (verb === 'together') {
        const c = await ask('company', {}), theirs = c.asks?.find((a) => !a.yours && a.cannot === undefined);
        if (c.kind === 'refusal') { await answer(c); return true; }
        const r = await ask('walk_together', { run, ...(theirs ? { ask: theirs.ask } : {}), ...(what === '' ? {} : { others: Number(what) }), seconds: 45, ...(flags.has('anyway') ? { anyway: 'yes' } : {}) });
        run = r.run ?? run; await answer(r); if (r.walking === false) say(r.unreachable !== undefined ? `${r.unreachable} Type together again when it is back.` : 'Nobody has set out with you yet. Type together again to wait longer.');
        return true;
      }
      if (verb === 'say') { const r = await ask('speak', { text: what }); if (refusal(r as unknown as Reply)?.startsWith('Nobody is walking with you.') === true) say('Nobody is walking with you. company says who is here, and together asks them.'); else if (r.kind === 'refusal') await answer(r); else heard(r.writtenByStrangers.company); return true; }
      if (verb === 'alone') { await answer(await ask('go_alone', { run })); return true; }
      if (verb === 'look' && what === '') { show(); offers(); quest(); return true; }
      if (verb === 'choose') {
        const c = choices[Number(more[0]) - 1], said = more.slice(1).join(' ').split('|').map((x) => x.trim());
        if (!c) { say('There is no such choice. The numbers are beside them.'); return true; }
        const r = await ask('do', { run, act: c.act, input: Object.fromEntries((c.asks ?? []).map((x, i) => [x.id, said[i] ?? '']).filter(([, v]) => v !== '')) });
        if (r.kind === 'refusal') { say(refusal(r as unknown as Reply) ?? ''); return true; }
        run = r.run ?? run; await answer(r); if (r.commit) save(); return true;
      }
      const spot = more.map(Number), args = pick ? { do: 'deed', deed: pick.deed, ...(pick.on === undefined ? {} : { on: pick.on }) } : verb === 'do' ? { do: 'deed', deed: more[0] ?? '', ...(more[1] === undefined ? {} : { on: more[1] }) }
        : verb === 'go' ? (spot.length === 2 && spot.every(Number.isFinite) ? { do: 'go', to: spot } : { do: 'go', on: find(what) }) : verb === 'wait' ? { do: 'wait', seconds: what === '' ? 5 : Number(what) } : verb === 'look' ? { do: 'look', on: find(what) } : null;
      if (/^\d+$/.test(verb)) { const n = Math.min(14, now?.offers?.length ?? 0); say(n === 0 ? 'Nothing is offered where you stand, so there are no numbers. look says what there is, and go walks to it.' : `Here the numbers go from 1 to ${n}. look shows them again.`); return true; }
      if (!args) { say(`Nothing is called ${verb} here. help says what can be typed.`); return true; }
      await answer(await ask('act', { run, ...args }));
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

  const meet = (): number => {
    const at = flags.get('at')?.trim().replace(/^(?:wss?|https?):\/\//i, '').replace(/\/+$/, ''), link = linkTo(newMeeting(at)), m = readMeeting(link);
    if (!m && at?.includes('/')) throw new Refusal('no-address', 'That is the address of a relay without rooms, so no link can be made for it.', 'Give the others the address itself. They join with play --with and that address.');
    if (!m) throw new Refusal('no-address', 'That is not an address a relay could have.', 'Give its host alone: relay.example.org, or relay.example.org:8443.');
    say(link);
    say(`Whoever opens this comes into one room with everybody else who has it. The page asks them first. The link does not run out and cannot be taken back: to be rid of somebody, make a new one. What is said there is sealed under a key that is only in the link. Whoever runs the relay at ${m.relay} can see the internet address of everybody who is there, with which program, when, and how much is sent, and when the same link is used again. They cannot read it.`);
    aside('Go there yourself with play --with, and the link in quotes, or open it. For an agent, give it to the bridge as PLURIVERSE_RELAY.');
    return 0;
  };
  const relay = async (): Promise<number> => {
    const port = Number(flags.get('port') ?? 0), host = flags.get('host')?.trim(), word = flags.get('word');
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Refusal('needs-words', 'Which port?', 'Give a number up to 65535, or leave it out.');
    const r = await openRelay({ port, ...(host === undefined ? {} : { host }), ...(word === undefined ? {} : { word }) });
    say(r.address);
    say(`Whoever has this address hears everything that is said on it, and it keeps nothing. ${host === undefined ? 'Only programs on this machine can reach it: relay --host <the address of this machine> lets others in.' : 'Other machines may be able to reach it. What goes over it is signed, and is not secret.'}`);
    aside('Give it with play --with, in PLURIVERSE_RELAY to the bridge, or under Join a relay in the page: a page opened from a file can reach it. One that came over https can reach a relay on the same machine, once its browser is allowed to, and any other only at an address that begins with wss, which needs a proxy with a certificate in front of this. It goes on until you stop it.');
    await new Promise<void>((ok) => { process.once('SIGINT', () => { ok(); }); process.once('SIGTERM', () => { ok(); }); });
    await r.close(); return 0;
  };

  const word = (x: unknown): string => (typeof x === 'string' ? x : ''), must = (r: Reply): Reply => { const no = refusal(r); if (no !== null) throw new Refusal('not-done', no, ''); return r; };
  /** What came of something that was written. */
  const wrote = (r: Reply): number => { const u = word(r['universe']), c = [...plv.store.charters.keys()].find((x) => x.startsWith(u)); say(r['commit'] === null ? 'All of that is said here already.' : `${r['forked'] === true ? 'In a branch that is yours' : 'In'}: ${c === undefined ? u : name(c)}. ${word(inside(r)['note'])}`); for (const x of ['stillToCome', 'noLongerHere']) if (typeof inside(r)[x] === 'string') say(word(inside(r)[x])); if (typeof r['entry'] === 'string') aside(`entry ${r['entry']}`);
    for (const x of (inside(r)['cannotYet'] ?? []) as readonly string[]) say(x);
    // The bridge's own words about what comes next, with the command in the place of the tool.
    const next = word(r['how']), here = `"${c === undefined ? u : name(c)}"`, it = word(r['entry']), rest1 = /says the rest at once\. ?([^]*)$/.exec(next)?.[1], forms = /o one of: ([^.]*)\./.exec(next)?.[1];
    if (r['commit'] !== null) aside(rest1 !== undefined ? `Nothing can come of it yet. say ${here} ${it} --is '${flags.get('kind')?.toLowerCase() === 'thread' ? '{"step": …}' : flags.get('kind')?.toLowerCase() === 'law' ? '{"on": …, "does": …, "each": "dusk"}' : '{"on": …, "does": …, "costless-because": …}'}' says the rest at once, and says so when something in it can never work. ${rest1}` : forms !== undefined ? `It has no shape. say ${here} ${it} form <one of these> gives it one: ${forms}.` : `read ${here}${it === '' ? '' : ` ${it}`} shows how it stands, and play ${here} stands you in it.`);
    return 0; };
  const begin = async (): Promise<number> => {
    const r = must(await hands()('begin', { name: rest[0], turns: flags.get('turns'), question: flags.get('question'), place: flags.get('place'), ...(flags.has('now') ? { now: flags.get('now') } : {}) }));
    say(`Begun: ${word(inside(r)['name'])}. It is yours, and has nothing in it but what you said.`); aside(word(r['universe'])); aside(flags.has('place') ? 'say puts things in it, council says what it lacks, and play stands you there.' : 'say with --kind place gives it somewhere to stand, and council says what it lacks.'); return 0;
  };
  const tell = async (): Promise<number> => {
    const [u, entry, p, ...words1] = rest, o = words1.join(' '), of = (k: string): Record<string, string> => (flags.has(k) ? { [k]: flags.get(k) ?? '' } : {});
    return wrote(must(await hands()('say', { universe: universe(u), ...(entry === undefined ? {} : { entry }), ...(p === undefined ? {} : { p, o }), ...of('kind'), ...of('name'), ...of('says'), ...of('is'), ...of('in') })));
  };
  interface Offer { readonly by?: string; readonly act?: string; readonly title: string; readonly why?: string; readonly claims: readonly string[] }
  const council = async (): Promise<number> => {
    const u = universe(rest[0]), role = rest[1], ask = hands();
    if (role === undefined) {
      const seats = must(await ask('propose', { universe: u }))['seats'] as readonly { readonly role: string; readonly name: string; readonly has: number; readonly waiting?: number; readonly fromOthers?: number }[];
      for (const s of seats) say(`${s.name} (${s.role}): ${s.has === 0 ? 'nothing by rule, and a question' : some(s.has, 'proposal')}${s.waiting === undefined ? '' : `. ${some(s.waiting, 'proposal')} written in, and waiting to be taken up`}${s.fromOthers === undefined ? '' : `. ${some(s.fromOthers, 'offer')} of others here`}`);
      aside(`council "${name(u)}" ${seats[0]?.role ?? ''} says what that seat has.`); return 0;
    }
    const r = must(await ask('propose', { universe: u, role })), w = inside(r), open = (w['waiting'] ?? []) as readonly Offer[], others = (w['fromOthers'] ?? []) as readonly Offer[], all = [...open, ...others, ...w['proposals'] as readonly Offer[]], asks = w['asks'] as { readonly id: string; readonly says: string } | undefined;
    if (flags.has('take')) { const p = all[Number(flags.get('take')) - 1]; if (!p) throw new Refusal('moved-on', 'There is no proposal with that number.', `There ${all.length === 1 ? 'is 1' : `are ${all.length}`}.`); if (p.act === undefined) throw new Refusal('not-yours-to-decide', `${p.title} is written in already, and waits for a person.`, String((p.by === undefined ? r['waits'] : r['othersOffer']) ?? 'Ask for another.')); return wrote(must(await ask('do', { universe: u, act: p.act }))); }
    if (flags.has('say')) { if (!asks) throw new Refusal('moved-on', 'That seat asks nothing now.', 'say says something of any entry.'); return wrote(must(await ask('say', { universe: u, opening: asks.id, says: flags.get('say'), ...(flags.has('name') ? { name: flags.get('name') } : {}) }))); }
    all.forEach((p, i) => { say(`${i + 1}  ${p.title}`); aside(p.by !== undefined ? `Offered by ${p.by}. It is only possible until somebody takes it up.` : i < open.length ? 'It is written in, as only possible, and nobody has taken it up.' : p.why ?? '', 3); for (const c of p.claims) say(c, 3); });
    if (all.length > 0) aside(others.length > 0 ? '--take and a number writes one in, or takes it up where it is written in already.' : '--take and a number writes one in.'); else say('By rule alone, nobody in that seat has anything to say. That is an answer too.');
    if (asks) { say(`It would ask: ${asks.says}`); aside('--say and your words answers it.'); }
    return 0;
  };
  const history = async (): Promise<number> => {
    const r = must(await hands()('history', { universe: universe(rest[0]), ...(rest[1] === undefined ? {} : { entry: rest[1] }), count: 100 })), all = inside(r)['commits'] as readonly { readonly commit: string; readonly by: string; readonly driver?: string; readonly for?: string; readonly saysItIsFor?: string; readonly says: number; readonly note: string }[];
    for (const c of all) { say(c.note === '' ? some(c.says, 'claim') : c.note); aside(`${c.commit}, by ${c.by}${c.driver === undefined ? '' : `, a ${c.driver}`}${c.for === undefined ? '' : `, for ${c.for}`}${c.saysItIsFor === undefined ? '' : `, who says it is for ${c.saysItIsFor}`}`, 2); }
    if (Number(r['count']) > all.length) aside(`and ${Number(r['count']) - all.length} before that`);
    return 0;
  };
  const publish = async (): Promise<number> => {
    const r = must(await hands()('publish', { universe: universe(rest[0]), long: 'yes', ...(flags.has('anyway') ? { anyway: 'yes' } : {}) })), w = inside(r), alarms = w['alarms'] as readonly string[] | undefined, out = w['args'];
    if (out === undefined) { claims('This looks like a secret', alarms ?? []); say('Not given. Say it again with --anyway if it is not one.'); return 1; }
    const t = JSON.stringify(out);
    if (!flags.has('out')) { desk.out(`${t}\n`); return 0; }
    putIn(file(), t); elsewhere(universe(rest[0])); say(`Written: ${file()}. Nothing was sent: give what is in it to the publish_context tool of an Interego relay.`); return 0;
  };

  // ── an agent of yours, run from here ──
  const turnsOf = (most: number): Turns => {
    const n = (k: string, otherwise: number): number => { const x = flags.has(k) ? Number(flags.get(k)) : otherwise; if (!(x >= 0)) throw new Refusal('needs-words', `--${k} is not a number.`, `Give --${k} in digits.`); return x; };
    return { times: n('times', most), every: n('every', 0), tell: say, signal: desk.signal };
  };
  const mind = (): Mind => {
    const c = flags.get('run'), n = Number(flags.get('patience') ?? 300);
    if (c === undefined || c.trim() === '') throw new Refusal('needs-words', 'What runs your agent?', 'Give --run and a command that reads its standard input and answers on its standard output.');
    if (!(n > 0)) throw new Refusal('needs-words', 'How long may it take?', 'Give --patience in seconds.');
    return byCommand(c, n, desk.signal);
  };
  /** What it goes by where nothing was said: what its command is called. */
  const called = (): string => (model !== undefined && model.trim() !== '' ? model.trim() : (/^(?:\S*[/\\])?([^\s/\\]+)/.exec(flags.get('run') ?? '')?.[1] ?? 'Agent').slice(0, 60));
  const road = flags.get('with'), far = flags.get('bridge');
  const seat = async (): Promise<number> => {
    const m = mind(), role = rest[1] === 'all' ? undefined : rest[1], turns = turnsOf(12);
    if (rest[0] === undefined) universe(undefined);
    if (far !== undefined) { const r = await sitIn(overBridge(far, called()), m, { ...turns, universe: rest[0] ?? '', role, share: flags.has('share') }); say(`${r.written === 0 ? 'Nothing was' : some(r.written, 'proposal')} written in, in ${r.universe}, under the name ${called()} on that bridge.`); return 0; }
    const company = road === undefined ? null : new Company(plv, await dial(road));
    try {
      const ask = hands(company);
      // A universe that somebody else shares takes a moment to come over.
      if (company) for (let i = 0; i < 10 && refusal(await ask('openings', { universe: rest[0] ?? '' })) !== null; i++) { await ask('company', { seconds: 1 }); await new Promise((ok) => setTimeout(ok, 500)); }
      if (flags.has('share') && company) say('Whoever is there with you is given this universe, with everything ever said in it. It cannot be taken back.');
      const r = await sitIn(ask, m, { ...turns, universe: rest[0] ?? '', role, share: company !== null && flags.has('share') });
      say(r.written === 0 ? 'Nothing was written in.' : `${some(r.written, 'proposal')} written in as only possible, in ${name(universe(r.universe))}, until a person takes ${r.written === 1 ? 'it' : 'them'} up.`); return 0;
    } finally { company?.close(); save(); }
  };
  const walk = async (): Promise<number> => {
    const m = mind(), o = { ...turnsOf(20), universe: rest[0], place: flags.get('place'), aim: flags.get('aim'), together: flags.has('together') || road !== undefined };
    if (far !== undefined) { const r = await walkAs(overBridge(far, called()), m, o); say(`It is in ${r.universe}, under the name ${called()} on that bridge.`); return 0; }
    // It walks as somebody of its own, and has whatever you have.
    const agents = new Agents({ home: desk.home, name: called(), ...(road === undefined ? {} : { road: () => dial(road) }), worlds }), all = agents.handlers(pluriverseAffordances.map((a) => a.toolName)), ask: Hands = async (verb, args) => await all[`plv.${verb}`]?.({ ...args }) as Reply;
    try {
      const r = await walkAs(ask, m, o);
      if (!r.kept) return 0;
      const t = inside(await ask('export', { universes: r.universe, long: 'yes' }))['text'];
      if (typeof t !== 'string') { say('Something in it looks like a secret, so it stays with your agent.'); return 0; }
      plv.takeIn(t); save(); say(`It is among your universes: ${name(universe(r.universe))}.`); return 0;
    } finally { await agents.close(); }
  };

  const commands: Readonly<Record<string, () => number | Promise<number>>> = { list, read, play, begin, say: tell, council, history, publish, seat, walk, meet, relay, fork, diff, converge, check, export: give, import: takeIn, book, splats };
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
  // An agent that is being run is let go of, and what it did is kept. Said twice, it is the end.
  const stopped = new AbortController(); if (process.argv[2] === 'seat' || process.argv[2] === 'walk') process.once('SIGINT', () => { stopped.abort(); });
  process.exitCode = await main(process.argv.slice(2), {
    out: (s) => { process.stdout.write(s); }, home: process.env['PLURIVERSE_HOME'] ?? join(homedir(), '.pluriverse'), terminal, typed: process.stdin.isTTY === true, driver: process.env['PLURIVERSE_DRIVER'], signal: stopped.signal, width: Math.min(100, process.stdout.columns ?? 100),
    // Made when it is first asked for: a command that reads no lines must not wait for any.
    lines: { [Symbol.asyncIterator]: () => createInterface({ input: process.stdin })[Symbol.asyncIterator]() },
  });
}
