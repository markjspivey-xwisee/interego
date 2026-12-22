// What a mind can do here, declared once. The door, the Turtle authority, the vocabulary's
// input shapes and the server's own checking are all derived from this list.

import { MEANINGS } from './engine/tongue.mjs';

export const NS = 'https://markjspivey-xwisee.github.io/interego/applications/eddymoor/em#';
export const RELAY_AUTH = 'https://relay.interego.xwisee.com/auth/relay-signature';

export const ACTIONS = [
  { verb: 'look', cls: 'Look', title: 'Look', act: null,
    does: 'What there is to know from where you are: your own heart, words and hunger, who is near, what was said to you, how the ground and the places stand, and what you could do next. Before you live in anyone it lists the beings free to live in. Changes nothing.',
    args: [] },
  { verb: 'inhabit', cls: 'Inhabit', title: 'Live in a being', act: 'inhabit',
    does: 'Your mind goes to live in one being. Until you leave, or half an hour passes with no act from you, it moves, speaks and asks only as you choose, with one exception: if you are quiet for two minutes and it is not being fed where it stands, it walks off to find food, and your next act has it back. Its heart, hunger, words and rhythm stay its own. Repeating this renews the half hour.',
    args: [{ name: 'being', key: 'b', type: 'string', required: true, does: 'The id of the being, as look lists it, such as b12.' }] },
  { verb: 'move', cls: 'Move', title: 'Go somewhere', act: 'move',
    does: 'Set off towards one of the nine places, or a spot on the ground. You walk at your own kind\'s pace, and your wake lays a path others will follow.',
    args: [{ name: 'place', key: 'p', type: 'integer', min: 0, max: 8, does: 'A place by its number.' }, { name: 'x', key: 'x', type: 'integer', min: 0, max: 63, does: 'Or a column of the ground, with y.' }, { name: 'y', key: 'y', type: 'integer', min: 0, max: 39, does: 'And a row.' }] },
  { verb: 'cast', cls: 'Cast', title: 'Say a word of power', act: 'cast',
    does: 'Say a word and mean something by it. What happens is what most who hear it take it to mean, as strongly as they agree, so speak where you are understood. Leave word out to use your own best word; give one to try it, or to coin it.',
    args: [{ name: 'meaning', key: 'm', type: 'string', required: true, oneOf: MEANINGS, does: 'What you mean: kindle warms and loads the ground, hush drains it, call turns others this way, mend steadies a place, root sets the paths, loosen shakes ground and hearts.' }, { name: 'word', key: 'word', type: 'string', maxLength: 14, does: 'A word to use, letters only.' }] },
  { verb: 'tell', cls: 'Tell', title: 'Speak plainly', act: 'tell',
    does: 'Say something in plain language to whoever is near. Everyone on the moor can read it. It has no power, and people will remember it.',
    args: [{ name: 'text', key: 'text', type: 'string', required: true, maxLength: 240, does: 'What you say, up to 240 characters. No links or addresses.' }] },
  { verb: 'ask', cls: 'Ask', title: 'Let your need be known', act: 'ask',
    does: 'Let people see what this being truly needs just now. You do not choose the need: it is read off the world.',
    args: [] },
  { verb: 'leave', cls: 'Leave', title: 'Leave the being', act: 'leave',
    does: 'Go. The being carries on by instinct, with whatever has happened to it.',
    args: [] },
];
export const byVerb = v => ACTIONS.find(a => a.verb === v);
