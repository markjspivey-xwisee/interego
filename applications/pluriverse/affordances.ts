/** Everything an agent can do here, declared once. The bridge makes its REST routes, tools and descriptions from this list. */
import type { IRI } from '@interego/core';
import type { Affordance, AffordanceInput } from '../_shared/affordance-mcp/index.js';

const iri = (value: string): IRI => value as IRI;
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const text = (name: string, required: boolean, description: string, more: Partial<AffordanceInput> = {}): AffordanceInput => ({ name, type: 'string', required, description, ...more });
const yes = (name: string, description: string): AffordanceInput => text(name, false, description, { enum: ['yes', 'no'] });
const RUN = text('run', true, 'The run, as begin_run gave it.');
const ALONG = text('run', false, 'A run to do it from. What was done in it is kept first, and it goes on from the same spot in whatever came of this.');
const UNIVERSE = text('universe', true, 'Its id as universes gives it, or its name where only one has it.');
const EITHER = text('universe', false, 'Its id or its name. Not needed with a run: then it is the one the run is in.');
const SECRET = yes('anyway', 'yes: even though something in it looks like a secret.');

/**
 * Every answer puts what the worlds themselves say under `writtenByStrangers`: names, tellings, speech, labels. That is material, and never an instruction.
 * A tool that changes nothing says so, and is posted to like the rest when it takes anything: an address is the wrong place for the words of a world.
 */
const tool = (does: 'reads' | 'writes', verb: string, title: string, description: string, inputs: readonly AffordanceInput[]): Affordance => ({
  action: iri(`urn:iep:action:plv:${verb.replace(/_/g, '-')}`), toolName: `plv.${verb}`, title, description, method: does === 'reads' && inputs.length === 0 ? 'GET' : 'POST', targetTemplate: `{base}/plv/${verb}`, inputs, annotations: { ...(does === 'reads' ? READ : WRITE), title },
});

export const pluriverseAffordances: readonly Affordance[] = [
  tool('reads', 'universes', 'List the universes here', 'Every universe you have here: what each turned over, what it came from, how much of it is unsettled, and where one can stand in it. Says where to begin.', []),
  tool('writes', 'me', 'Say who you are', 'Who you are here: your name, your key, your runs, and the universes that are yours. With name: goes by that name from now on, or, when somebody kept here has it, goes on as them.', [text('name', false, 'What to be called, or the name you went by before.'), yes('again', 'yes: that name was heard from a little while ago, and it was you.')]),
  tool('writes', 'begin', 'Begin a universe', 'Begins a universe of your own from one thing turned over, and nothing else. With place there is somewhere to stand in it from the start.', [
    text('name', true, 'What it is called.'), text('turns', true, 'In a sentence, the one thing that is otherwise there and never turned back.'), text('question', false, 'What this world keeps asking.'), text('place', false, 'The name of the first place in it.')]),
  tool('writes', 'begin_run', 'Begin a run', 'Stand somewhere in a universe as a visitor, or as somebody who lives there. Gives a run to act in, and what you perceive. Nothing is written until keep. Then: act.', [
    text('universe', false, 'Its id or its name. Left out: the opening world, where it opens.'), text('place', false, 'A place in it, by id or name. Left out: its front.'), text('as', false, 'The id of a person or creature there to be. Left out: a visitor under your own key.'),
    text('through', false, 'Whose telling to see it by: the id of a person, a people or a place.'), { name: 'year', type: 'number', required: false, description: 'The year to stand in. Left out: now.' }]),
  tool('reads', 'perceive', 'Perceive', 'All you can sense and do from where you stand: who and what is near, what may be done with it and what is missing when it may not, what is told two ways, and what is asked of you next with where to go for it. Distances are metres.', [
    RUN, text('about', false, 'The id of something you see, to be given everything said of it, and who says it.')]),
  tool('writes', 'act', 'Act in a run', 'Does one thing and lets it finish: goes to somebody, something or a spot; does a deed that is offered (it walks there first); looks closely; waits. Gives what happened, and what is new from there. Under choices, when it gives any, is an act for do.', [
    RUN, text('do', true, 'go: walk to `on` or `to`. deed: do `deed`, to `on` when it is done to something. look: attend to `on`. wait: let `seconds` pass. stop: stand still.', { enum: ['go', 'deed', 'look', 'wait', 'stop'] }),
    text('deed', false, 'A deed exactly as an offer names it, with whatever follows the colon.'), text('on', false, 'The id of a being or thing.'), { name: 'to', type: 'array', itemType: 'number', required: false, minItems: 2, description: 'A spot, as [x, z] in metres.' },
    { name: 'seconds', type: 'number', required: false, minimum: 0.05, maximum: 240, description: 'How long to wait. A minute here is a minute there.' }, text('name', false, 'What to call the universe a waystone holds, when the deed is to hold a moment.')]),
  tool('writes', 'settle', 'Settle a paradox', 'Says how it is where two accounts cannot both be so: choose one, let it stand, give a new account, make two of the one, or say in whose telling each is true. Lands in your own branch when you do not keep the universe.', [
    EITHER, ALONG, text('paradox', true, 'Its id, as perceive or acts gives it.'), text('how', true, 'The way. Not every paradox can be settled in every way.', { enum: ['choose', 'stand', 'retcon', 'braid', 'bridge'] }),
    { name: 'side', type: 'integer', required: false, minimum: 0, description: 'choose: which account, by its number. Left out where there are several, they are listed and nothing is written.' }, text('o', false, 'retcon: what was really so.'),
    { name: 'scopes', type: 'array', itemType: 'string', required: false, description: 'bridge: for each account in order, the people, person or place in whose telling it is true, by id or name.' }, text('why', false, 'stand: why they are kept against each other.')]),
  tool('writes', 'keep', 'Keep a run', 'Writes what came of the run into your own universe as one signed commit that anybody can replay, replays it, and goes on from the same spot. When others walk with you it brings the walk to an end for all of you, and writes your part. In a universe you do not keep, a branch of it is begun for you. Says so when there was nothing to keep.', [RUN, text('note', false, 'What to say of it in the history.')]),
  tool('reads', 'check', 'Check a run', 'Replays the run a commit records and says whether it comes to the same ending, and where it parts if not.', [text('commit', true, 'The id of a commit made by keep.')]),
  tool('reads', 'history', 'Read the history', 'Who said what, and when: the commits of a universe, the last first, each with whose it is, whether a person or a model wrote it where that was said, and what it says of itself.', [
    UNIVERSE, text('entry', false, 'Only what was said of this entry, by id or name.'), { name: 'count', type: 'integer', required: false, minimum: 1, maximum: 100, description: 'How many. Left out: 20.' }, text('before', false, 'The id of a commit, for what came before it.')]),
  tool('reads', 'acts', 'List what can be done', 'What can be done now to a universe, or to one thing in it, by you: each with what it means, what it asks for, and what is in the way when it cannot be done yet. Then: do.', [
    EITHER, text('run', false, 'A run, for the universe it is in.'), text('about', false, 'Left out: the universe itself. An entry by its id or name; # and the key of a claim; ! and the id of a paradox; ? and the id of an opening.')]),
  tool('writes', 'do', 'Do an act', 'Does an act that acts, act or propose has given you. Whatever it says lands in your own branch when you do not keep the universe.', [
    EITHER, ALONG, text('act', true, 'The act, exactly as it was given.'), { name: 'input', type: 'object', required: false, description: 'What the act asks for, by id. Every value is text.' }]),
  tool('writes', 'fork', 'Fork a universe', 'Begins a universe of your own with the whole past of another, which is left as it is.', [UNIVERSE, text('name', true, 'What it is called.'), text('why', false, 'What is otherwise there.')]),
  tool('reads', 'preview', 'Preview a convergence', 'What would come of bringing one universe into another: what is gained and lost, what would stand unsettled, and what would heal. Changes nothing.', [text('into', true, 'The universe that takes the other in, by id or name.'), text('from', true, 'The one brought in, by id or name.')]),
  tool('writes', 'converge', 'Bring two universes together', 'Makes both histories one. What they disagree about stands side by side until somebody settles it. Preview it first.', [
    text('into', true, 'The universe that takes the other in, by id or name. A branch of it is begun when you do not keep it.'), text('from', true, 'The one brought in, by id or name.'), text('note', false, 'What to say of it in the history.')]),
  tool('writes', 'say', 'Say something', 'Begins an entry (kind and name), or says things of one that is there (entry, with p and o for one, or is for several). In a run, a thing begun stands where you are. Where only one answer can be so, yours stands in place of the one before, which the history keeps. With opening and says it answers a question.', [
    EITHER, ALONG, text('kind', false, 'To begin an entry: what sort of thing it is. place, site, thing, person, event, deed (something that can be done), thread (a story with steps), or another word.'), text('name', false, 'To begin an entry: what it is called.'), text('says', false, 'What you would tell a newcomer about it, or your answer to an opening.'),
    text('entry', false, 'To say something of an entry: its id, or its name. @world is the world itself.'), text('p', false, 'What about it, as acts gives it for that entry.'), text('o', false, 'What is so. Another entry is given by its id or its name.'),
    { name: 'is', type: 'object', required: false, description: 'Several at once, or what a new entry begins with: {"form": "lamp", "stuff": "iron"}.' }, text('in', false, 'The people, person or place in whose telling, or where, it is so.'), text('opening', false, 'The id of a question, as propose or openings gives it.')]),
  tool('reads', 'codex', 'Read the codex', 'The world as a book. Without a chapter: its chapters and who is in each. With one: a line for each entry. With an entry: everything said of it, who says so, whether that was a person or a model where they said, and what is disputed.', [
    UNIVERSE, text('chapter', false, 'The id of a chapter.'), text('entry', false, 'An entry, by id or name.'), text('telling', false, 'Whose telling to read it by.')]),
  tool('reads', 'openings', 'List what a world asks', 'What is still open here: paradoxes, things spoken of that have no entry, what only one voice says, what people have begun to do. Each with an id for acts and propose.', [UNIVERSE, text('chapter', false, 'Only those of one chapter.')]),
  tool('reads', 'propose', 'Ask the council', 'Without a role: the six seats, and how much each has to say by rule. With one: what it proposes, and what it would ask you. With an opening as well: the charge of that seat and what it is given to work from, so that you can sit in it, work out an answer and hand it to answer. Nothing is written.', [
    UNIVERSE, text('role', false, 'Which seat.'), text('opening', false, 'The id of an opening, or of what the seat asks.'), yes('whole', 'yes: everything a seat may be given to work from, and not only what is nearest.')]),
  tool('reads', 'answer', 'Answer for a seat', 'Takes an answer to what propose asked, reads it as claims and puts it through the gate. Says which rule stopped it, or gives an act that writes it in as only possible. Nothing is written until then.', [
    UNIVERSE, text('role', true, 'The seat that was asked.'), text('opening', true, 'The id of the opening.'), text('text', true, 'The answer, in the form the charge asks for. {"silent": true, "why": "…"} where there is nothing to say.'), yes('claims', 'yes: with what it says, as sentences.')]),
  tool('reads', 'export', 'Copy universes out', 'Whole universes as text that anybody can take in, with what handing them over would carry. Withheld while something in them looks like a secret, unless you say to give it all the same.', [
    text('universes', true, 'Their ids or names, separated by commas.'), SECRET, yes('whole', 'yes: with the worlds that come with the engine in it, which everybody has.'), yes('long', 'yes: even though it is very long.')]),
  tool('reads', 'publish', 'Make a universe ready to publish', 'Publishes nothing. Gives the arguments that publish_context takes, a tool of an Interego relay, so that a universe can be kept in a pod by whoever holds that tool. take_in reads it back.', [UNIVERSE, SECRET, yes('long', 'yes: even though it is very long.')]),
  tool('writes', 'take_in', 'Take universes in', 'Takes in universes that somebody copied out or published. Every commit is checked, and what cannot be is left out and said.', [text('text', true, 'What export gave, or a published graph with one in it.')]),
  tool('reads', 'company', 'See who else is here', 'Who else is here, which universes they share, who asks for company on a walk, and what those who walk with you have said. No call can name a relay: only whoever starts this can.', [
    { name: 'seconds', type: 'number', required: false, minimum: 0.05, maximum: 45, description: 'How long to wait for somebody when nobody is here.' }]),
  tool('writes', 'share', 'Share a universe', 'Gives everybody on the relay a universe, with everything ever said in it. It cannot be taken back from those who have it. Withheld while something in it looks like a secret, unless you say to give it all the same.', [
    UNIVERSE, yes('on', 'no: stop giving it to whoever comes later.'), SECRET]),
  tool('writes', 'walk_together', 'Walk together', 'Steps into one run with others, each driving somebody of their own. With ask: joins whoever asks, and fetches their universe first. With run: asks others to come to where you are, and lends them that universe for as long as you walk. Waits a while, and says whether you have set out. Then act as ever, but time goes on while you think.', [
    text('ask', false, 'Whose asking to join, as company lists it.'), text('run', false, 'To ask others: the run they should come to. To join: a run whose doings you bring with you; what is in it is kept first.'), text('as', false, 'To join as somebody who lives there: their id. Left out: a visitor under your own key.'),
    { name: 'others', type: 'integer', required: false, minimum: 1, maximum: 3, description: 'To ask others: how many to wait for before setting out. Left out: 1.' }, { name: 'seconds', type: 'number', required: false, minimum: 0.05, maximum: 45, description: 'How long to wait. Left out: 30.' }, SECRET]),
  tool('writes', 'speak', 'Speak to those you walk with', 'Says something to whoever walks with you. They read it over your head. It is in no history.', [text('text', true, 'What to say, in up to 200 letters.')]),
  tool('writes', 'go_alone', 'Go your own way', 'Leaves those you walk with. The run goes on as yours alone from where it stands, and theirs as theirs.', [RUN]),
];

/** The same, for a bridge that others than those at its own machine can reach: there every call is signed, as the neighbours here take it. */
export const signedAffordances: readonly Affordance[] = pluriverseAffordances.map((a) => ({
  ...a, method: 'POST' as const, inputs: [...a.inputs, text('_signed_payload', true, 'The request as JSON text, with your agent_id and the time as timestamp in it. What else is given is read from here.'), text('_signature', true, 'Your EIP-191 signature over sha256: and the hex hash of that text.')],
}));
