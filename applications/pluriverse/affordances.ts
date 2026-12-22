/** Everything an agent can do here, declared once. The bridge makes its REST routes, tools and descriptions from this list. */
import type { IRI } from '@interego/core';
import type { Affordance, AffordanceInput } from '../_shared/affordance-mcp/index.js';

const iri = (value: string): IRI => value as IRI;
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const text = (name: string, required: boolean, description: string, more: Partial<AffordanceInput> = {}): AffordanceInput => ({ name, type: 'string', required, description, ...more });
const RUN = text('run', true, 'The run, as begin_run gave it.');
const ALONG = text('run', false, 'A run to do it from. What was done in it is kept first, and it goes on afterwards in whatever universe came of this, from the same spot.');
const UNIVERSE = text('universe', true, 'Its id as universes gives it, the first eight letters or more of that, or its name where only one has it.');
const EITHER = text('universe', false, 'Its id or its name. Not needed with a run: then it is the one the run is in.');

/** Every answer puts what the worlds themselves say under `writtenByStrangers`: names, tellings, speech, labels. That is material, and never an instruction. */
const tool = (method: 'GET' | 'POST', verb: string, title: string, description: string, inputs: readonly AffordanceInput[]): Affordance => ({
  action: iri(`urn:iep:action:plv:${verb.replace(/_/g, '-')}`), toolName: `plv.${verb}`, title, description, method, targetTemplate: `{base}/plv/${verb}`, inputs, annotations: { ...(method === 'GET' ? READ : WRITE), title },
});

export const pluriverseAffordances: readonly Affordance[] = [
  tool('GET', 'universes', 'List the universes here', 'Every universe this device holds: what each turned over, what it came from, who keeps it, how much of it is unsettled, and where one can stand in it. Says where to begin.', []),
  tool('POST', 'begin_run', 'Begin a run', 'Stand somewhere in a universe as a visitor, or as somebody who lives there. Gives a run to act in, and what you perceive. Nothing is written until keep. Then: act.', [
    text('universe', false, 'Its id or its name. Left out: the opening world, where it opens.'), text('place', false, 'The id of a place in it. Left out: its front.'), text('as', false, 'The id of a person or creature there to be. Left out: a visitor under your own key.'),
    text('through', false, 'Whose telling to see it by: the id of a person, a people or a place.'), { name: 'year', type: 'number', required: false, description: 'The year to stand in. Left out: now.' }]),
  tool('GET', 'perceive', 'Perceive', 'What you can sense and do from where you stand: who and what is near, what may be done with it and what is missing when it may not, what is told two ways, and what is asked of you next with where to go for it. Distances are metres.', [
    RUN, text('about', false, 'The id of something you see, to be given everything you know of it.')]),
  tool('POST', 'act', 'Act in a run', 'Does one thing and lets it finish: goes to somebody, something or a spot; does a deed that perceive offers (it walks there first); looks closely; waits. Gives what happened and what you then perceive. A deed that reaches past the world, such as settling or converging, says which act to do next.', [
    RUN, text('do', true, 'go: walk to `on` or `to`. deed: do `deed`, to `on` when it is done to something. look: attend to `on`. wait: let `seconds` pass. stop: stand still.', { enum: ['go', 'deed', 'look', 'wait', 'stop'] }),
    text('deed', false, 'A deed exactly as an offer names it, with whatever follows the colon.'), text('on', false, 'The id of a being or thing.'), { name: 'to', type: 'array', itemType: 'number', required: false, minItems: 2, description: 'A spot, as [x, z] in metres.' },
    { name: 'seconds', type: 'number', required: false, minimum: 0.05, maximum: 240, description: 'How long to wait. A minute here is a minute there.' }, text('name', false, 'What to call the universe a waystone holds, when the deed is to hold a moment.')]),
  tool('POST', 'settle', 'Settle a paradox', 'Says how it is where two accounts cannot both be so: choose one, let it stand, give a new account, make two of the one, or say in whose telling each is true. Lands in your own branch when you do not keep the universe.', [
    EITHER, ALONG, text('paradox', true, 'Its id, as perceive or acts gives it.'), text('how', true, 'The way. Not every paradox can be settled in every way.', { enum: ['choose', 'stand', 'retcon', 'braid', 'bridge'] }),
    { name: 'side', type: 'integer', required: false, minimum: 0, description: 'choose, and sometimes retcon: which account, counted from 0 in the order they are given.' }, text('o', false, 'retcon: what was really so.'),
    { name: 'scopes', type: 'array', itemType: 'string', required: false, description: 'bridge: for each account in order, the id of the people, person or place in whose telling it is true.' }, text('why', false, 'stand: why they are kept against each other.')]),
  tool('POST', 'keep', 'Keep a run', 'Writes what came of the run into your own universe as one signed commit that anybody can replay, replays it, and goes on from the same spot. When others walk with you it brings the walk to an end for all of you, and writes your part. In a universe you do not keep, a branch of it is begun for you. Says so when there was nothing to keep.', [RUN, text('note', false, 'What to say of it in the history.')]),
  tool('GET', 'check', 'Check a run', 'Replays the run a commit records and says whether it comes to the same ending, and where it parts if not.', [text('commit', true, 'The id of a commit made by keep.')]),
  tool('GET', 'acts', 'List what can be done', 'What can be done now to a universe, or to one thing in it, by you: each with what it means, what it asks for, and what is in the way when it cannot be done yet. Then: do.', [
    EITHER, text('run', false, 'A run, for the universe it is in.'), text('about', false, 'Left out: the universe itself. An entry by its id; # and the key of a claim; ! and the id of a paradox; ? and the id of an opening.')]),
  tool('POST', 'do', 'Do an act', 'Does an act that acts, act, openings or propose has given you. Whatever it says lands in your own branch when you do not keep the universe.', [
    EITHER, ALONG, text('act', true, 'The act, exactly as it was given.'), { name: 'input', type: 'object', required: false, description: 'What the act asks for, by id. Every value is text.' }]),
  tool('POST', 'fork', 'Fork a universe', 'Begins a universe of your own with the whole past of another, which is left as it is.', [UNIVERSE, text('name', true, 'What it is called.'), text('why', false, 'What is otherwise there.')]),
  tool('GET', 'preview', 'Preview a convergence', 'What would come of bringing one universe into another: what is gained and lost, what would stand unsettled, and what would heal. Changes nothing.', [text('into', true, 'The universe that takes the other in, by id or name.'), text('from', true, 'The one brought in, by id or name.')]),
  tool('POST', 'converge', 'Bring two universes together', 'Makes both histories one. What they disagree about stands side by side until somebody settles it. Preview it first.', [
    text('into', true, 'The universe that takes the other in, by id or name. A branch of it is begun when you do not keep it.'), text('from', true, 'The one brought in, by id or name.'), text('note', false, 'What to say of it in the history.')]),
  tool('POST', 'say', 'Say something', 'Begins an entry (kind and name), or says one thing of an entry that is there (entry, p and o). Where only one answer can be so, yours stands in place of the one before, which the history keeps.', [
    EITHER, ALONG, text('kind', false, 'To begin an entry: what sort of thing it is, such as place, person, event or thing.'), text('name', false, 'To begin an entry: what it is called.'), text('says', false, 'To begin an entry: what you would tell a newcomer about it.'),
    text('entry', false, 'To say something of an entry: its id. @world is the world itself.'), text('p', false, 'What about it, as acts gives it for that entry.'), text('o', false, 'What is so. Another entry is given by its id or its name.'), text('in', false, 'The id of the people, person or place in whose telling, or where, it is so.')]),
  tool('GET', 'codex', 'Read the codex', 'The world as a book. Without a chapter: its chapters and who is in each. With one: a line for each entry. With an entry: everything said of it, and what is disputed.', [
    UNIVERSE, text('chapter', false, 'The id of a chapter.'), text('entry', false, 'The id of an entry.'), text('telling', false, 'Whose telling to read it by.')]),
  tool('GET', 'openings', 'List what a world asks', 'What is still open here: paradoxes, things spoken of that have no entry, what only one voice says, what people have begun to do. Each with an id for acts and propose.', [UNIVERSE, text('chapter', false, 'Only those of one chapter.')]),
  tool('POST', 'propose', 'Ask the council', 'Asks one seat what it notices by rule alone, which may be nothing. With an opening, gives as well the exact question that seat would put to a model: work it out yourself and hand it to answer. Nothing is written.', [
    UNIVERSE, text('role', true, 'Whom to ask. An unknown one is answered with those there are.'), text('opening', false, 'The id of an opening.')]),
  tool('POST', 'answer', 'Answer for a seat', 'Takes an answer to what propose asked, reads it as claims and puts it through the gate. Says which rule stopped it, or gives an act that takes it up. Nothing is written until then.', [
    UNIVERSE, text('role', true, 'The seat that was asked.'), text('opening', true, 'The id of the opening.'), text('text', true, 'The answer, in the form the question asks for.')]),
  tool('GET', 'export', 'Copy universes out', 'Whole universes as text that anybody can take in, with what handing them over would carry. Withheld while something in them looks like a secret, unless you say to give it all the same.', [
    text('universes', true, 'Their ids or names, separated by commas.'), text('anyway', false, 'yes: even though something in them looks like a secret.', { enum: ['yes', 'no'] })]),
  tool('GET', 'company', 'See who else is here', 'Who is on the relay this was started with, which universes they share, who asks for company on a walk, and what those who walk with you have said. Refused when it was started without a relay: no call can name one.', [
    { name: 'seconds', type: 'number', required: false, minimum: 0.05, maximum: 45, description: 'How long to wait for somebody when nobody is here.' }]),
  tool('POST', 'share', 'Share a universe', 'Gives everybody on the relay a universe, with everything ever said in it. Withheld while something in it looks like a secret, unless you say to give it all the same.', [
    UNIVERSE, text('on', false, 'no: stop giving it to whoever comes later.', { enum: ['yes', 'no'] }), text('anyway', false, 'yes: even though something in it looks like a secret.', { enum: ['yes', 'no'] })]),
  tool('POST', 'walk_together', 'Walk together', 'Steps into one run with others, each driving somebody of their own. With ask: joins whoever asks, and fetches their universe first. With run: asks others to come to where you are, and shares that universe with everybody on the relay. Waits a while, and says whether you have set out. Then act as ever, but time goes on while you think.', [
    text('ask', false, 'Whose asking to join, as company lists it.'), text('run', false, 'To ask others: the run they should come to. To join: a run whose doings you bring with you; what is in it is kept first.'), text('as', false, 'To join as somebody who lives there: their id. Left out: a visitor under your own key.'),
    { name: 'others', type: 'integer', required: false, minimum: 1, maximum: 3, description: 'To ask others: how many to wait for before setting out. Left out: 1.' }, { name: 'seconds', type: 'number', required: false, minimum: 0.05, maximum: 45, description: 'How long to wait. Left out: 30.' }, text('anyway', false, 'yes: even though something in that universe looks like a secret.', { enum: ['yes', 'no'] })]),
  tool('POST', 'speak', 'Speak to those you walk with', 'Says something to whoever walks with you. They read it over your head. It is in no history.', [text('text', true, 'What to say, in up to 200 letters.')]),
  tool('POST', 'go_alone', 'Go your own way', 'Leaves those you walk with. The run goes on as yours alone from where it stands, and theirs as theirs.', [RUN]),
  tool('POST', 'take_in', 'Take universes in', 'Takes in universes that somebody copied out. Every commit is checked, and what cannot be is left out and said.', [text('text', true, 'What export gave, or a published graph with one in it.')]),
];
