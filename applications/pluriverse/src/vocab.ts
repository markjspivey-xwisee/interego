/**
 * What a world can be said to contain: the chapters a worldbuilder writes, the predicates
 * each chapter uses, the forms a thing can take, and the dials a universe can turn.
 *
 * A pack may use predicates that are not here. They are kept, shown and merged like any
 * other; the compiler and the simulation only act on the ones they know.
 */
import type { Law, RGB, Val } from './types.js';

/** Ticks in a second of play. */
export const TICKS = 20;
export const ENGINE = 'plv-sim/3';
export const WORLD = '@world';
/** mm per tick at full stick for anyone driven from outside, and the pace of someone with nowhere to be. */
export const RUN = 200;
export const STROLL = 70;

/**
 * What decides whether a commit is accepted. Part of the format: two builds with different limits would never agree, so these never vary.
 */
export const LIMITS = {
  commitBytes: 262144, ops: 2000, parents: 16, over: 512, text: 8000, depth: 8, id: 120, keepers: 16,
  playTicks: 72000, logEntries: 20000, bindSteps: 20000, parked: 2000, rivals: 12, span: 400, bodies: 600,
  /** The most a scan's file may weigh, and hold. A claim of more is no scan, and a file of more is not opened. */
  scanBytes: 3_000_000, scanSplats: 60_000,
} as const;
/** An entity id, and a predicate. */
export const ID_SHAPE = /^[a-z0-9@][a-z0-9:_~.-]{0,119}$/;
export const P_SHAPE = /^[a-z][a-z0-9-]{0,63}$/;

export interface Predicate {
  readonly p: string;
  readonly label: string;
  /** Kinds of subject it is said of. '*' for any. */
  readonly of: readonly string[];
  readonly type: 'text' | 'number' | 'yes' | 'ref' | 'point' | 'size' | 'json' | 'word';
  /** Whether a subject has at most one value (a `one` law in the grammar). */
  readonly one: boolean;
  /** The question a writer is answering. */
  readonly asks: string;
  /** For json: the field that plain words go into, so a writer need never see a pattern. */
  readonly plain?: string;
}
export interface Chapter {
  readonly id: string;
  readonly title: string;
  readonly about: string;
  readonly kinds: readonly string[];
  readonly predicates: readonly Predicate[];
}

type Row = readonly [p: string, label: string, of: string, type: Predicate['type'], many: 0 | 1, asks: string, plain?: string];
const chapter = (id: string, title: string, about: string, kinds: string, rows: readonly Row[]): Chapter => ({
  id, title, about, kinds: kinds.split(' ').filter(Boolean),
  predicates: rows.map(([p, label, of, type, many, asks, plain]) => ({ p, label, of: of.split(' '), type, one: many === 0, asks, ...(plain ? { plain } : {}) })),
});

/** Chapter order is the order of the Codex. */
export const CHAPTERS: readonly Chapter[] = [
  chapter('premise', 'Premise', 'One inversion, followed all the way through.', '', [
    ['kind', 'is a', '*', 'word', 0, 'What sort of thing is it?'],
    ['name', 'name', '*', 'text', 0, 'What is it called?'],
    ['says', 'account', '*', 'text', 0, 'What would you tell a newcomer about it?'],
    ['called', 'also called', '*', 'text', 1, 'What else is it called, and by whom?'],
    ['part-of', 'part of', '*', 'ref', 1, 'What larger wholes does it belong to? As many as are true.'],
    ['inversion', 'inversion', '@world', 'text', 0, 'What one thing is turned over here, and never turned back?'],
    ['question', 'question', '@world', 'text', 0, 'What does this world keep asking?'],
    ['tone', 'tone', '@world', 'text', 0, 'How should it feel to read?'],
    ['now', 'present year', '@world', 'number', 0, 'What year is it?'],
  ]),
  chapter('physics', 'Dials', 'The physics of this universe. Turn one in a fork and walk through the difference.', '', [
    ['day', 'length of a day', '@world place', 'number', 0, 'How many seconds from dawn to dawn? 0 stops the sun.'],
    ['hour', 'opening hour', '@world place', 'number', 0, 'What time is it when you arrive? 0 to 24.'],
    ['tide', 'tide', '@world place', 'json', 0, 'How high does the sea rise, in metres, and how long does it take? {rise, seconds}'],
    ['light', 'speed of light', '@world place', 'number', 0, 'How fast does light go, in metres a second? 0 means at once.'],
    ['firm', 'witnesses to be firm', '@world place', 'number', 0, 'How many must vouch for a thing before it bears weight? 0 means none.'],
    ['word', 'names one may give', '@world place person', 'number', 0, 'How many things may one person stand behind at once? 0 means no limit.'],
    ['fade', 'trails fade', '@world place', 'number', 0, 'How many seconds until an unwalked trail loses a footfall? 0 means never.'],
    ['weather', 'weather', '@world place', 'word', 0, 'clear, mist, rain, ash, snow, or embers?'],
    ['wind', 'wind', '@world place', 'number', 0, 'How hard does it blow? 0 to 10.'],
    ['light-of', 'light', '@world place', 'json', 0, 'Colours of the sky: {sun, high, low, shade, fog, water, glow} as [r,g,b] 0-255, and far in metres.'],
    ['salt', 'grain', 'place', 'number', 0, 'Any whole number. The same place with another grain has other pebbles.'],
    ['stuff-of', 'materials', '@world place', 'json', 0, 'What things are made of here: {stone: [r,g,b], ...}'],
  ]),
  chapter('ground', 'Ground', 'Places to stand in, and the regions they lie in.', 'place region', [
    ['within', 'within', 'place region site thing person creature event', 'ref', 0, 'Where is it to be found? One place at a time; everything else it belongs to is part-of.'],
    ['lies', 'lies at', 'place region', 'point', 0, 'Where is it on the map of what it is within? [x, z] in miles from the middle; north is -z.'],
    ['span', 'span', 'place', 'number', 0, 'How many metres across? 40 to 160.'],
    ['relief', 'relief', 'place', 'json', 0, 'Shape of the land: {kind: island|valley|plain|ridge|bowl|shelf|terraces, high, rough}'],
    ['sea', 'sea level', 'place', 'number', 0, 'Where does the water stand, in metres? Omit for none.'],
    ['ground', 'ground', 'place', 'word', 0, 'grass, sand, stone, ash, snow, peat, tile or salt?'],
    ['leads', 'leads to', 'place', 'json', 1, 'Where can you go from here, and how long does it take? {to: {ref}, at: [x, z], name, days}', 'name'],
    ['start', 'arrival', 'place', 'point', 0, 'Where does a visitor arrive?'],
    ['path', 'path', 'place', 'json', 1, 'A way people walk: {points: [[x,z],...], width}'],
    ['worn', 'worn', 'place', 'json', 1, 'Where feet have made a path, in one run: {run, cells: [[x, z, n], ...]}'],
    ['mood', 'mood', 'place region', 'text', 0, 'What do people feel here before they know why?'],
  ]),
  chapter('things', 'Things', 'What stands, lies or is carried, and who made it.', 'site thing', [
    ['form', 'form', 'site thing person creature', 'word', 0, 'What shape is it?'],
    ['stuff', 'made of', 'site thing', 'word', 0, 'What is it made of?'],
    ['at', 'stands at', 'site thing person creature', 'point', 0, 'Where in its place? [x, z] metres from the middle.'],
    ['turn', 'faces', 'site thing person creature', 'number', 0, 'Which way does it face? Degrees, 0 is north.'],
    ['size', 'size', 'site thing', 'size', 0, 'Width, height, depth in metres.'],
    ['look', 'look', 'site thing person creature', 'json', 0, 'Details for whoever paints it.'],
    ['state', 'state', 'site thing person creature', 'word', 0, 'How does it stand now? A lamp is lit or out, a door open or shut, a wall whole or broken.'],
    ['owner', 'belongs to', 'site thing', 'ref', 0, 'Whose is it?'],
    ['maker', 'made by', 'site thing', 'ref', 0, 'Who made it?'],
    ['bears', 'writing', 'site thing', 'text', 0, 'What is written on it?'],
    ['vouched', 'vouched for by', 'site thing person place event', 'ref', 1, 'Who swears to it?'],
    ['roof', 'keeps off rain', 'site', 'yes', 0, 'Is what stands under it dry?'],
    ['leads-to', 'opens on', 'site', 'json', 0, 'Which universe is through it, and where in it? {universe, keeper, place}: a charter name and its keeper'],
    ['carried', 'light enough to carry', 'thing', 'yes', 0, 'Can one person lift it?'],
    ['scan', 'scan', 'site thing person creature', 'json', 0, 'Which file of splats is it drawn from? {hash, splats, bytes}: the sha256 of the file, how many splats are in it, and how long it is. The file is not in here, and is handed over by itself.'],
    ['credit', 'credited to', 'site thing person creature text', 'text', 1, 'Whose work or whose likeness is it, and on what terms may it be passed on?'],
  ]),
  chapter('life', 'Life', 'What grows and moves, and what eats what.', 'species creature', [
    ['species', 'species', 'creature', 'ref', 0, 'What is it one of?'],
    ['eats', 'eats', 'species', 'ref', 1, 'What does it live on?'],
    ['lives', 'lives in', 'species people person', 'ref', 1, 'Where is it found?'],
    ['needs', 'needs', 'species people place', 'text', 1, 'What can it not do without?'],
    ['many', 'how many', 'species people place', 'number', 0, 'How many are there?'],
  ]),
  chapter('peoples', 'Peoples', 'Who lives here, and what they do without being told.', 'people', [
    ['speaks', 'speaks', 'people person', 'ref', 1, 'What do they speak, and what do they speak only at home?'],
    ['custom', 'custom', 'people place', 'json', 1, 'What does everyone do that no one decided? {says} or {deed, on, says}', 'says'],
    ['believes', 'believes', 'people person faction', 'text', 1, 'What do they hold true that others would not?'],
    ['fears', 'fears', 'people person faction', 'text', 1, 'What do they not say aloud?'],
  ]),
  chapter('beliefs', 'Beliefs', 'What is worshipped, sung and written down, and who gains by it.', 'god faith rite text', [
    ['follows', 'follows', 'person people faction', 'ref', 1, 'Whom or what do they answer to when nobody is looking?'],
    ['asks-of', 'asks', 'god faith rite', 'text', 1, 'What does it ask of people, and what does it give back?'],
    ['denies', 'denies', 'faith people faction text', 'ref', 1, 'Whose account can it not live beside?'],
    ['teller', 'told by', 'text', 'ref', 0, 'Who tells it, and what do they gain by telling it that way?'],
  ]),
  chapter('tongues', 'Tongues', 'How the names are made, and how they drift when a people parts.', 'tongue word', [
    ['sounds', 'sounds', 'tongue', 'json', 0, 'The sounds: {onsets, vowels, codas, shape, stress}'],
    ['shifts', 'sound changes', 'tongue', 'json', 0, 'What it changed from its parent: [[from, to, where], ...]'],
    ['parent', 'parent tongue', 'tongue', 'ref', 0, 'What did it come from?'],
    ['of-tongue', 'in', 'word', 'ref', 0, 'Which language is the word in?'],
    ['sense', 'means', 'word', 'text', 0, 'What does it mean?'],
    ['root', 'comes from', 'word', 'ref', 0, 'Which older or foreign word is it made from?'],
    ['spelt', 'said', 'word', 'text', 0, 'How is it said?'],
  ]),
  chapter('history', 'History', 'What happened, in what order, and because of what.', 'event calendar', [
    ['when', 'year', 'event', 'number', 0, 'What year?'],
    ['ended', 'ended', 'event', 'number', 0, 'What year did it end?'],
    ['day-of', 'on day', 'event rite', 'number', 0, 'Which day of the year? 1 is the first.'],
    ['slack', 'give or take', 'event', 'number', 0, 'By how many years might that be wrong?'],
    ['who', 'who', 'event', 'ref', 1, 'Who was there, and as what?'],
    ['led-to', 'led to', 'event', 'ref', 1, 'What followed from it?'],
    ['born', 'born', 'person', 'number', 0, 'What year were they born?'],
    ['died', 'died', 'person', 'number', 0, 'What year did they die?'],
    ['built', 'begun', 'site thing place faction people text', 'number', 0, 'What year did it begin?'],
    ['fell', 'fell', 'site thing place faction people tongue', 'number', 0, 'What year did it end?'],
    ['zero', 'year one', 'calendar', 'number', 0, 'Which year of the world is its year one, and what happened then?'],
    ['counts-by', 'counts by', '@world people faction text', 'ref', 0, 'Whose calendar do they date things by?'],
  ]),
  chapter('powers', 'Powers', 'Who wants what, and what they would do for it.', 'faction', [
    ['holds', 'holds', 'faction person', 'ref', 1, 'What is theirs?'],
    ['rival', 'rival', 'faction person', 'ref', 1, 'Who stands in the way?'],
    ['ruler', 'ruled by', 'place region people faction site thing', 'ref', 0, 'Who rules it, and from what year to what year?'],
    ['member', 'one of', 'person faction', 'ref', 1, 'Which people or faction do they belong to?'],
    ['aim', 'aim', 'faction', 'text', 0, 'What would they call winning, and who would pay for it?'],
  ]),
  chapter('trade', 'Trade', 'What is scarce, who has it, and what it is worth.', 'good', [
    ['makes', 'makes', 'place region people faction', 'ref', 1, 'What comes from here?'],
    ['lacks', 'lacks', 'place region people faction', 'ref', 1, 'What has to be brought in?'],
    ['worth', 'worth', 'good', 'text', 0, 'What would you give for it, counted in what? Say it for a place or a year where it differs.'],
  ]),
  chapter('laws', 'Laws', 'Magic and machinery: what can be done, and what it costs. Every law here is also a verb.', 'deed law', [
    ['on', 'done to', 'deed law', 'json', 0, 'What can it be done to? A list of patterns of ?it.'],
    ['needs-that', 'needs', 'deed law', 'json', 0, 'What must be true first? A list of patterns.'],
    ['costs', 'costs', 'deed', 'json', 0, 'What is spent? A list of effects. A law with no cost needs a reason.'],
    ['does', 'does', 'deed law', 'json', 0, 'What changes? A list of effects.'],
    ['takes', 'takes', 'deed', 'number', 0, 'How many seconds?'],
    ['reach', 'reach', 'deed', 'number', 0, 'From how far, in metres?'],
    ['by', 'by', 'deed law', 'word', 0, 'Is it the work of chance, law or love?'],
    ['refuses', 'refusal', 'deed', 'text', 0, 'What is said when it cannot be done, and what to do instead?'],
    ['costless-because', 'costless because', 'deed law', 'text', 0, 'Why is this free?'],
    ['each', 'happens at each', 'law', 'word', 0, 'dawn, dusk, high or low? It happens by itself to everything it is true of.'],
    ['every', 'happens every', 'law', 'number', 0, 'How many seconds between? It happens by itself to everything it is true of.'],
    ['binds', 'binds', 'law', 'ref', 1, 'Who must keep it, and who is let off?'],
    ['broken', 'when broken', 'law', 'text', 0, 'What happens to whoever breaks it?'],
  ]),
  chapter('people', 'People', 'Those for whom the world is a problem.', 'person', [
    ['wants', 'wants', 'person creature', 'json', 1, 'What do they want badly enough to be unreasonable about? {that: pattern, says, strength}', 'says'],
    ['tells', 'says', 'person', 'json', 1, 'What will they tell you, and when? {text, when, once}', 'text'],
    ['burden', 'burden', 'person', 'text', 0, 'Why is this world hard for them in particular?'],
    ['knows', 'knows', 'person', 'ref', 1, 'Who matters to them, and as what?'],
    ['child-of', 'child of', 'person creature', 'ref', 1, 'Whose child are they, by blood or by law?'],
    ['wed', 'wed', 'person', 'ref', 1, 'Whom did they marry, and from when to when?'],
    ['calling', 'calling', 'person creature', 'text', 1, 'What do they do all day, and what title does it give them?'],
    ['owes', 'owes', 'person', 'ref', 1, 'Whom do they owe, and for what?'],
    ['wears', 'wears', 'person', 'json', 0, 'How do you know them at a distance? {cloak, skin, hair, hat, height, build, carries}'],
    ['carrying', 'carries', 'person', 'ref', 1, 'What do they have on them?'],
  ]),
  chapter('threads', 'Threads', 'Stories with a next step.', 'thread', [
    ['step', 'steps', 'thread', 'json', 0, 'What happens, in order? [{text, done: pattern, at}]', 'text'],
    ['stakes', 'stakes', 'thread', 'text', 0, 'What is lost if nobody does it?'],
    ['after', 'when it is done', 'thread', 'json', 0, 'What changes when the last step is done? A list of effects.'],
    ['lost', 'when it is lost', 'thread', 'json', 0, 'What would end it badly, and what changes then? {when: pattern, then: effects, says}'],
    ['first', 'told first', 'thread', 'yes', 0, 'Is this where a newcomer begins?'],
  ]),
];

export const PREDICATES: ReadonlyMap<string, Predicate & { readonly chapter: string }> =
  new Map(CHAPTERS.flatMap((c) => c.predicates.map((p) => [p.p, { ...p, chapter: c.id }] as const)));

/** Which chapter an entity is written up in, by its kind. */
export const CHAPTER_OF_KIND: ReadonlyMap<string, string> =
  new Map(CHAPTERS.flatMap((c) => c.kinds.map((k) => [k, c.id] as const)));

/**
 * The laws every world here begins with. They are said in one commit whose bytes never vary,
 * so any two worlds share it as an ancestor: what strangers have in common is a grammar.
 */
export const GRAMMAR: readonly Law[] = [
  ...[...PREDICATES.values()].filter((p) => p.one).map((p): Law => ({ k: 'one', p: p.p })),
  { k: 'order', p: 'born', q: 'died' },
  { k: 'order', p: 'built', q: 'fell' },
  { k: 'order', p: 'when', q: 'ended' },
  { k: 'order', p: 'born', q: 'born', via: 'child-of', back: true },
  { k: 'order', p: 'when', q: 'when', via: 'led-to' },
  { k: 'acyclic', p: 'within' },
  { k: 'acyclic', p: 'part-of' },
  { k: 'acyclic', p: 'child-of' },
  { k: 'acyclic', p: 'parent' },
  { k: 'acyclic', p: 'led-to' },
];

// ── forms ───────────────────────────────────────────────────────────────────────────────

export type Foot = 'none' | 'round' | 'box' | 'ring' | 'deck' | 'gate';
export interface Form {
  readonly name: string;
  readonly group: 'built' | 'grown' | 'body' | 'sign';
  /**
   * What it does to walking. none: nothing. round, box: blocks. ring: blocks its rim, open inside.
   * deck: raises walkable ground along its length. gate: a box with a way through the middle.
   */
  readonly foot: Foot;
  /** Default width, height, depth, metres. */
  readonly size: readonly [number, number, number];
  readonly stuff: string;
  readonly about: string;
}
const form = (name: string, group: Form['group'], foot: Foot, w: number, h: number, d: number, stuff: string, about: string): Form =>
  ({ name, group, foot, size: [w, h, d], stuff, about });

/** Every form here has a painter. A form that is not here is drawn as a slate-grey sketch: named, not yet described. */
export const FORMS: readonly Form[] = [
  form('tower', 'built', 'round', 4, 11, 4, 'stone', 'round tower, windowed. look.roof: cone|flat|broken|lantern'),
  form('house', 'built', 'box', 5, 4, 6, 'plaster', 'pitched roof, door to its front (-z of the form). look.roof stuff'),
  form('hall', 'built', 'box', 9, 7, 14, 'timber', 'long roofed hall with posts and a wide door'),
  form('wall', 'built', 'box', 10, 2.2, 0.8, 'stone', 'straight wall. look.ruin 0..1'),
  form('gate', 'built', 'gate', 6, 6, 1.6, 'stone', 'two posts and a lintel; you walk through'),
  form('bridge', 'built', 'deck', 3, 1.2, 16, 'timber', 'deck along its depth. look.broken 0..1 leaves a gap in the middle'),
  form('pier', 'built', 'deck', 2.4, 1, 14, 'timber', 'boards on posts, running out over water'),
  form('stair', 'built', 'deck', 3, 4, 8, 'stone', 'climbs height over depth, rising toward -z'),
  form('well', 'built', 'round', 1.8, 2.4, 1.8, 'stone', 'ring of stone with a roofed windlass'),
  form('mill', 'built', 'round', 5, 9, 5, 'plaster', 'with four sails that turn when state is not still'),
  form('shrine', 'built', 'box', 2, 2.8, 2, 'stone', 'small roofed niche with a light in it'),
  form('ruin', 'built', 'ring', 9, 4, 9, 'stone', 'broken ring of wall, open to enter'),
  form('tent', 'built', 'round', 3.4, 2.8, 3.4, 'cloth', 'peaked cloth on poles'),
  form('stall', 'built', 'box', 2.6, 2.6, 1.8, 'timber', 'market stall under an awning'),
  form('lamp', 'built', 'round', 0.4, 3.2, 0.4, 'iron', 'post with a light. state lit|out'),
  form('bell', 'built', 'gate', 2.4, 3.6, 1.2, 'bronze', 'bell hung in a frame you can stand under'),
  form('kiln', 'built', 'round', 2.6, 3, 2.6, 'brick', 'domed oven. state lit|out'),
  form('table', 'built', 'box', 1.8, 0.8, 0.9, 'timber', ''),
  form('shelves', 'built', 'box', 3, 2.6, 0.6, 'timber', 'full of small bright things'),
  form('loom', 'built', 'box', 2, 2, 1.4, 'timber', 'upright weaving frame with cloth on it'),
  form('statue', 'built', 'round', 1.4, 3.6, 1.4, 'stone', 'standing figure on a plinth'),
  form('stone', 'built', 'round', 1.2, 3, 0.8, 'stone', 'one standing stone. look.mark draws a glyph'),
  form('stones', 'built', 'ring', 12, 3.4, 12, 'stone', 'ring of standing stones, open inside. look.count'),
  form('cairn', 'built', 'round', 1.4, 1.2, 1.4, 'stone', 'heap of stones'),
  form('fence', 'built', 'box', 8, 1.1, 0.2, 'timber', ''),
  form('sign', 'built', 'round', 0.8, 1.8, 0.2, 'timber', 'post with a board'),
  form('boat', 'built', 'box', 1.8, 1.2, 4.6, 'timber', 'open boat; floats where the sea is deep enough. look.sail'),
  form('ship', 'built', 'box', 5, 12, 18, 'timber', 'masted hull, afloat or aground'),
  form('cart', 'built', 'box', 1.6, 1.6, 2.6, 'timber', ''),
  form('dish', 'built', 'round', 5, 5, 5, 'metal', 'a bowl turned to the sky on a stand'),
  form('dome', 'built', 'ring', 14, 8, 14, 'glass', 'ribbed glass dome with an open door to its front'),
  form('mast', 'built', 'round', 0.8, 16, 0.8, 'metal', 'tall lattice mast with a light at its head'),
  form('engine', 'built', 'box', 4, 3.4, 5, 'metal', 'a machine with a turning wheel. state running|still'),
  form('tree', 'grown', 'round', 5, 8, 5, 'leaf', 'look.kind: broad|pine|bare|willow|palm'),
  form('grove', 'grown', 'none', 16, 8, 16, 'leaf', 'many trees with room to walk between. look.count, look.kind'),
  form('hedge', 'grown', 'box', 8, 1.8, 1, 'leaf', ''),
  form('reeds', 'grown', 'none', 6, 1.8, 6, 'reed', 'tall stems that sway and part'),
  form('flowers', 'grown', 'none', 5, 0.5, 5, 'petal', ''),
  form('crop', 'grown', 'none', 12, 1, 9, 'grain', 'planted in rows'),
  form('rocks', 'grown', 'round', 3, 1.8, 3, 'rock', ''),
  form('crystal', 'grown', 'round', 2, 4, 2, 'crystal', 'cluster of glowing shafts'),
  form('thorn', 'grown', 'round', 3, 4, 3, 'crystal', 'curved spines from one root'),
  form('fungus', 'grown', 'round', 2, 2.6, 2, 'flesh', 'broad caps, faintly lit'),
  form('fire', 'grown', 'round', 1.2, 1.4, 1.2, 'ember', 'state lit|out'),
  form('pool', 'grown', 'none', 5, 0.3, 5, 'water', 'still water in a hollow'),
  form('person', 'body', 'round', 0.6, 1.75, 0.5, 'cloth', 'wears: cloak, skin, hair, hat, height, build, carries'),
  form('beast', 'body', 'round', 0.7, 1.1, 1.6, 'hide', 'four legs. look: height, neck, tail, horn, colour'),
  form('bird', 'body', 'none', 0.5, 0.4, 0.5, 'feather', 'flies in slow rounds; lands when state is still'),
  form('motes', 'body', 'none', 6, 3, 6, 'light', 'drifting lights'),
  form('bundle', 'sign', 'none', 0.5, 0.4, 0.5, 'cloth', 'something small, wrapped'),
  form('book', 'sign', 'none', 0.5, 0.2, 0.4, 'leather', ''),
  form('lantern', 'sign', 'none', 0.4, 0.5, 0.4, 'iron', 'state lit|out'),
  form('key', 'sign', 'none', 0.3, 0.2, 0.5, 'bronze', ''),
  form('jar', 'sign', 'none', 0.4, 0.6, 0.4, 'clay', ''),
  form('tool', 'sign', 'none', 0.3, 1.2, 0.3, 'iron', ''),
  form('seed', 'sign', 'none', 0.3, 0.3, 0.3, 'light', 'a small thing that glows'),
  form('waystone', 'sign', 'round', 1.1, 2.6, 0.7, 'waystone', 'holds a moment: here a universe can be branched'),
  form('rift', 'sign', 'gate', 4, 4.6, 0.8, 'rift', 'a way into another universe, which shows through it'),
];
export const FORM: ReadonlyMap<string, Form> = new Map(FORMS.map((f) => [f.name, f]));
export const UNFORMED: Form = form('unformed', 'sign', 'none', 1.6, 1.8, 1.6, 'slate', 'named, not yet described');

/** Fallback colours. A world's own `stuff-of` wins. */
export const STUFF: Readonly<Record<string, RGB>> = {
  stone: [142, 134, 122], rock: [118, 112, 106], brick: [150, 84, 62], plaster: [214, 198, 164], timber: [112, 80, 54],
  iron: [74, 76, 84], bronze: [156, 116, 60], metal: [150, 158, 166], glass: [168, 200, 206], cloth: [160, 72, 58],
  leather: [104, 66, 44], clay: [166, 104, 72], leaf: [88, 124, 58], bark: [92, 70, 52], reed: [158, 148, 88],
  petal: [208, 120, 140], grain: [206, 172, 86], crystal: [126, 190, 214], ember: [255, 142, 54], flesh: [196, 150, 140],
  hide: [138, 112, 86], feather: [60, 58, 66], light: [255, 226, 150], slate: [106, 116, 128], waystone: [120, 128, 150],
  rift: [150, 190, 255], water: [58, 104, 122], thatch: [172, 142, 84], tile: [148, 78, 56], ash: [120, 114, 118],
  grass: [104, 128, 66], sand: [204, 182, 134], snow: [226, 232, 238], peat: [70, 58, 48], salt: [216, 212, 204], skin: [190, 146, 116],
};

/** Predicates that make an entity a body in a place. */
export const BODY_KINDS: readonly string[] = ['site', 'thing', 'person', 'creature'];

/** In what part: the `as` of {ref, as}. */
export function asOf(v: Val | undefined): string | undefined {
  if (!isRef(v)) return undefined;
  const as = (v as Readonly<Record<string, unknown>>)['as'];
  return typeof as === 'string' ? as : undefined;
}
/** What a visitor may be recorded as having done in a run. Tested by thread steps as [?me, did, x]. The record of a run lists it; nothing says it as a claim. */
export const DID = ['look', 'talk', 'vouch', 'hold', 'cross', 'settle', 'converge', 'keep'] as const;

/** A file of splats that a thing is drawn from: sha256 of its bytes, how many splats are in it, and how many bytes it is, as whoever claimed it says. */
export interface Scan { readonly hash: string; readonly splats: number; readonly bytes: number }
/** What a `scan` claim names, or null when it is no scan: a hash that is none, or a file of nothing, or of more than one may hold. */
export function scanOf(v: Val | undefined): Scan | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const { hash, splats, bytes } = v as Readonly<Record<string, unknown>>, whole = (n: unknown, most: number): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= most;
  return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) && whole(splats, LIMITS.scanSplats) && whole(bytes, LIMITS.scanBytes) ? { hash, splats, bytes } : null;
}

/** What a table has under a word that somebody said. A word like `constructor` stands for something in any table of the language's own, and here for nothing. */
export const filed = <T>(table: Readonly<Record<string, T>>, word: string): T | undefined => (Object.hasOwn(table, word) ? table[word] : undefined);

export const isRef = (v: Val | undefined): v is { readonly ref: string } =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as { ref?: unknown }).ref === 'string';
