// What a being says when no mind is living in it. Every line is chosen by something true of it
// at this breath: what it needs, what it feels, what it has just done. The page always says
// that this is instinct speaking, so nobody takes a rule for a mind.

import { MEANINGS } from '../engine/tongue.mjs';
import { THINGS } from '../engine/cauldron.mjs';
import { landscape, moodOf, moodName } from '../engine/hearts.mjs';
import { nearPlace, L } from '../engine/world.mjs';

const pick = (a, n) => a[Math.abs(n) % a.length];
const OWN = {
  wickerwight: { hold: 'I’m coming unbound. Stand close. Just be sure of me.', witness: 'We made that. It’s only half here until one of you looks at it properly.', beat: 'We nearly have it. We keep missing each other. Could you keep time?', sweeten: '%p is going off. I can smell it in the stems.', gift: 'Have you any %g? Something in me is stuck and I think that would shift it.', carry: '“%w.” That’s how I say %m. Take it to %n for me, they’ve never heard it.', idle: ['Mind the ember.', 'There ought to be a light here.', 'I was taller this morning.'], hungry: 'Thin. All stalk.' },
  lull: { hold: 'I can’t find my edges. Will you stay? You always know where you stop.', witness: 'Oh, look at it. Please look at it. It goes if nobody does.', beat: 'We’re so close to being one breath. Would you hold it steady for us?', sweeten: 'It’s sad at %p. It’s about to be worse than sad.', gift: 'I keep dreaming of %g. Is that strange?', carry: 'Say “%w” to %n. It means %m. They’ll feel less far away.', idle: ['Come a little nearer.', 'Everyone’s over there. Why is everyone over there?', 'I heard you walking. You sound like nothing else here.'], hungry: 'I’m only sleeves today.' },
  thrumble: { hold: 'Going quiet. Don’t like it. Stay.', witness: 'Made a thing. Needs your eyes.', beat: 'Mm. Mm. No. Mm. You count.', sweeten: '%p. Wrong note.', gift: '%g. If you’ve got it.', carry: '“%w.” Means %m. Tell %n.', idle: ['Mmmm.', 'Ground’s full. Feel that?', 'Sit.'], hungry: 'Hollow.' },
  quillet: { hold: 'I’m scattering, I’m scattering, hold on to me, quick!', witness: 'Did you see it? You have to see it! It doesn’t count unless you see it!', beat: 'They’re all nearly together, it’s driving me mad, tap something, tap anything!', sweeten: 'Don’t stop long at %p. It’s about to turn, everyone says so. Well, I say so.', gift: '%g! Do you have %g? I’d give you a word for some %g. I’d give you nine words.', carry: 'New one: “%w”! It’s %m! Run and tell %n before I do!', idle: ['I know a word you don’t.', 'Can’t stop. Stopping.', 'You’re very slow. I like it.'], hungry: 'Starving. Actually starving.' },
  cairnback: { hold: 'I have stood nine hundred winters in a day. I would like one more. Stand here.', witness: 'It is well made. It is not yet so. You decide that.', beat: 'Four of us, and four opinions about when. Settle it.', sweeten: 'There is a crack in %p. It will go all at once. They always do.', gift: 'A little %g, set in the right place, would move me.', carry: 'We say “%w”. We mean %m. %n should know how it is said here.', idle: ['Mind your feet.', 'The ground is holding more than it says.', 'You are nearly as still as I am.'], hungry: 'Worn.' },
  mirrel: { hold: 'I’m running out. Cup your hands. Not really. Just stand there.', witness: 'That’s a wish until you look at it. Go on. Make it a fact.', beat: 'We’re all lapping at different shores. Give us a tide.', sweeten: 'I’ve been mending %p all morning. It’s winning.', gift: 'You wouldn’t have %g on you. No. Would you?', carry: 'Pour “%w” in %n’s ear. It’s %m. It’ll do them good.', idle: ['I was in the mere. Now I’m here. Nobody asks how.', 'Everything runs down to somewhere.', 'You cast no ripple at all. It’s unnerving.'], hungry: 'Low water.' },
};
const fill = (t, o) => t.replace(/%([pgwmn])/g, (_, k) => o[k]);

export function speak(S, land, b) {
  const V = OWN[b.kind], a = b.ask, n = parseInt(b.id.slice(1), 10) + Math.floor(S.tick / 90);
  if (b.fading) return V.hold;
  if (S.unison) return pick(['We are well. We are all well. We are all well.', 'Everyone agrees. It is so easy now.', 'Yes. Yes. Yes. Yes.'], n);
  const sour = i => `${land.places[i].name} used to be sweet. Now nothing will grow until it lets go. Clearwater would loosen its grip.`;
  if (a?.k === 'sweeten' && S.places[a.p].s >= L.sour) return sour(a.p);
  if (a) return fill(V[a.k], { p: a.p >= 0 ? land.places[a.p].name : '', g: a.g >= 0 ? THINGS[a.g] : '', w: a.w, m: MEANINGS[a.m], n: a.name });
  if (b.e < 180) return V.hungry;
  if (b.said && S.tick - b.said[3] < 25 && b.said[1] !== b.said[2]) return `I said “${b.said[0]}”. I meant ${MEANINGS[b.said[1]]}. They heard ${MEANINGS[b.said[2]]}. Look at the state of it.`;
  const k = nearPlace(land, b, 5);
  if (k >= 0 && S.places[k].s >= L.sour) return sour(k);
  return pick(V.idle, n);
}
export const mood = b => moodName(landscape(b.heart).moods.get(moodOf(b)).feel);
export const trustWord = n => (n >= 200 ? 'would follow you anywhere' : n >= 100 ? 'trusts you' : n >= 40 ? 'is glad to see you' : n > 0 ? 'has noticed you' : n < 0 ? 'is wary of you' : 'does not know you');
