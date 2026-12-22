// The same answer a mind gets, laid out for the person it plays for. Interego's viewer draws any
// document of prose, a grid and buttons, so this names no Eddymoor screen: it only fills one in.
// A button is one of the door's own acts, sent under the same signature, and the answer to it
// brings the next card.

import { makeLand } from '../engine/land.mjs';
import { placeState, mendsLeft, KIND_IS } from './sense.mjs';
import { NS, RELAY_AUTH, byVerb } from '../affordances.mjs';

/** Text from the world, set down as text: a visitor chooses their own name and words. */
const plain = s => String(s ?? '').replace(/[\\`*_[\]()<>|#{}~!]/g, ' ').replace(/\s+/g, ' ').trim();
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
const a = w => (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w;

const LABEL = {
  inhabit: (p, S) => { const b = S.beings.find(x => x.id === p.being); return b ? `Live in ${b.name}, ${a(b.kind)}` : 'Live in this being'; },
  move: (p, S, land) => 'Walk to ' + (land.places[p.place]?.name || 'there'),
  cast: p => (p.word ? `Say “${p.word}” to ${p.meaning}` : upper(p.meaning)),
  ask: () => 'Show what you need',
  look: () => 'Look again',
  leave: () => 'Leave this being',
};

/** Three rows of three, north to south and west to east: roughly where each place lies. */
export function rows(places) {
  const byRow = places.map((p, i) => ({ i, x: p.x, y: p.y })).sort((p, q) => p.y - q.y || p.x - q.x), out = [];
  for (let r = 0; r < byRow.length; r += 3) out.push(...byRow.slice(r, r + 3).sort((p, q) => p.x - q.x));
  return out.map(p => p.i);
}

export function card(R, b, senses, happened, next, url) {
  const S = R.S, land = makeLand(S.seed), controls = [];
  const control = (id, action, args, when) => controls.push({
    id, label: LABEL[action](args, S, land), ...(when ? { whenToUse: upper(when) + '.' } : {}),
    descriptorUrl: url + '/api', action: NS + byVerb(action).cls, method: 'POST', executable: true, requires: [RELAY_AUTH],
    payload: { world: R.slug, action, ...args },
  });
  const here = senses ? land.places.findIndex(p => p.name === senses.you.at) : -1;
  const cells = rows(land.places).map(i => {
    const n = mendsLeft(S, land, i), is = placeState(S.places[i]);
    if (b && i !== here) control('p' + i, 'move', { place: i });
    return { label: `${land.places[i].name}: ${is}${is === 'sour' ? (n === null ? ', deep' : `, ${n} to go`) : ''}`, emphasis: i === here, ...(b && i !== here ? { control: 'p' + i } : {}) };
  });
  // Speaking plainly needs words of one's own, so it is left to the mind.
  const acts = next.filter(n => LABEL[n.action]).map(n => [n.action, n.args, n.because]);
  if (b) acts.push(['look', {}], ['leave', {}]);
  acts.forEach(([action, args, when], k) => control('n' + k, action, args, when));

  const out = [];
  if (senses) {
    const y = senses.you;
    out.push(`${upper(KIND_IS[y.kind])}. ${upper(y.mood)}, ${y.hunger}, with ${y.energy} of 100 strength.${y.fading ? ` **${y.fading}**` : ''}`);
    if (y.needs !== 'nothing just now') out.push(`It needs ${plain(y.needs)}.`);
    for (const w of senses.saidToYou || []) out.push(`> ${plain(w.from)} said: ${plain(w.text)}`);
    if (senses.near.length) out.push(['| Who | Where | Words you share |', '| --- | --- | --- |',
      ...senses.near.slice(0, 4).map(o => `| ${o.name}, ${a(o.kind)}${o.fading ? ', coming apart' : ''} | ${o.where.trim()} | ${o.sharesOfSixWords} of 6 |`)].join('\n'));
    if (senses.marvels.length) out.push('Standing near: ' + senses.marvels.map(m => `${a(m.kind)} ${plain(m.raisedBy)} raised, ${m.status === 'Asserted' ? 'witnessed' : 'not yet witnessed by anyone'}`).join('; ') + '.');
    if (S.unison || S.brink > 0.3) out.push(plain(senses.valley));
    if (S.places.some(p => placeState(p) === 'sour')) out.push('The number on a sour place is about how many mends would turn it, said one straight after another and understood. A deep one needs more than one voice.');
  } else out.push(`${S.beings.length} beings live in ${plain(R.genesis.name)}. Choose one to live in.`);
  return {
    descriptorUrl: url + '/api', title: b ? `${b.name}, ${a(b.kind)}${here >= 0 ? ', at ' + land.places[here].name : ''}` : `The door into ${plain(R.genesis.name)}`,
    body: out.join('\n\n'), controls,
    views: [
      { kind: 'grid', id: 'valley', columns: 3, cells, label: happened + (b ? ' Press a place to walk there.' : '') },
      { kind: 'grid', id: 'acts', columns: 3, cells: acts.map((_, k) => ({ label: controls.find(c => c.id === 'n' + k).label, control: 'n' + k })), label: b ? `What ${b.name} could do now` : 'Who has room for a mind' },
    ],
    links: [{ label: 'Come to the moor yourself', href: url.replace(/\/door\/.*/, '/') + '#reach=' + R.slug }],
  };
}
