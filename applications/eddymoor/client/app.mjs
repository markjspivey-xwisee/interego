// Everything a person sees and touches. The world decides; this only shows it and asks.

import { World, whoAmI, L } from './world.mjs';
import { Chart } from './chart.mjs';
import { drawBeing, drawMarvel } from './creatures.mjs';
import { speak, mood, trustWord } from './voice.mjs';
import { sound } from './sound.mjs';
import { hourName } from './palette.mjs';
import { aName, isName } from '../shared/names.mjs';
import { isUp, nearPlace, load } from '../engine/world.mjs';
import { MEANINGS, best, fresh } from '../engine/tongue.mjs';
import { THINGS, DRAUGHTS } from '../engine/cauldron.mjs';
import { gap } from '../engine/land.mjs';
import { order } from '../engine/num.mjs';

const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const keep = { get(k, d) { try { return JSON.parse(localStorage.getItem('eddymoor.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('eddymoor.' + k, JSON.stringify(v)); } catch { /* private window */ } } };
const MEAN = { kindle: 'warms, and loads the ground', hush: 'lets the charge drain away', call: 'turns others this way', mend: 'steadies a place', root: 'sets the paths', loosen: 'shakes ground and hearts' };
const DOES = { lantern: 'Things grow twice as fast by its light.', pool: 'Charge runs into it and is gone, so surges stop here.', bell: 'Everyone within eight paces is drawn into its rhythm. One is a help. Many are how the Unison starts.', well: 'The place beside it recovers from strain nearly four times as fast.', cairn: 'The ground two paces round it holds half as much again before it lets go.', gate: 'Once witnessed, people can cross from here to another reach.' };
const ICON = {
  here: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17"/><circle cx="12" cy="12" r="2.4"/>', words: '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>', beat: '<ellipse cx="12" cy="8" rx="8" ry="3.5"/><path d="M4 8v8c0 2 3.600 3.500 8 3.500s8-1.500 8-3.500V8M7 11l3 7M17 11l-3 7"/>',
  ground: '<path d="M12 3v9M5 12h14M7.500 15.500h9M10 19h4"/>', bag: '<path d="M6 9h12l1.500 11h-15zM9 9V7a3 3 0 0 1 6 0v2"/>', valley: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="3.500" r="1.300"/><circle cx="19.500" cy="9" r="1.300"/><circle cx="6" cy="18" r="1.300"/><path d="M12 12l5-4"/>', book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
};
const TOOLS = [['here', 'Near you'], ['words', 'Words'], ['beat', 'Beat'], ['ground', 'Ground'], ['bag', 'Bag'], ['valley', 'Valley'], ['book', 'Notes']];

const me = await whoAmI(), w = new World(me), chart = new Chart($('#map'));
let view = { k: 'here' }, inside = false, name = keep.get('name'), pot = [], taps = [], q = {}, saidYet = '', tale = [], reaches = [], peers = [], link = '', busy = false;
if (!isName(name)) keep.set('name', name = aName());
window.__eddymoor = { w, chart }; // for the curious, and for tests

// ── helpers that turn the world into sentences ──
const S = () => w.S, you = () => (w.you?.here ? w.you : null), land = () => w.land;
const paces = o => { const d = gap(o, you()); return d <= L.reach ? 'beside you' : d + ' paces off'; };
const dir = o => { const y = you(), a = (o.y < y.y - 2 ? 'north' : o.y > y.y + 2 ? 'south' : '') + (o.x > y.x + 2 ? 'east' : o.x < y.x - 2 ? 'west' : ''); return a ? ' to the ' + a : ''; };
const mins = t => (t < 90 ? Math.max(1, Math.round(t)) + ' s' : t < 5400 ? Math.round(t / 60) + ' min' : t < 129600 ? Math.round(t / 3600) + ' h' : Math.round(t / 86400) + ' days');
const placeIs = p => (p.s >= L.sour ? 'soured' : p.s > 0.5 ? 'close to turning' : p.s > 0.32 ? 'uneasy' : 'sweet');
const near = (a, d = L.reach) => you() && gap(a, you()) <= d;
const btn = (label, a, cls = '', off = false) => `<button class="${cls}" data-do='${esc(JSON.stringify(a))}'${off ? ' disabled' : ''}>${label}</button>`;
const go = (o, label = 'Walk there') => btn(label, { go: [o.x, o.y] });
const known = (word, m) => w.you.words.some(x => x[0] === word && x[1] === m);
const growsAt = g => land().places.map((p, i) => [p, i]).filter(([p, i]) => p.yields.includes(g) && S().places[i].s < L.sour).sort((a, b) => gap(a[0], you()) - gap(b[0], you()))[0]?.[0];

/** What a being needs, and the one thing you could do about it from here. */
function need(b) {
  const a = b.ask, y = you(); if (!a) return null;
  const P = a.p >= 0 ? land().places[a.p] : null, N = `<b>${esc(b.name)}</b>`;
  if (a.k === 'hold') return { rank: 0, o: b, say: `${N} is coming apart. Only a Still can hold them together.`, act: near(b) ? btn('Hold ' + esc(b.name), { act: { k: 'witness', of: b.id } }, 'do') : go(b, 'Hurry over'), close: near(b) };
  if (a.k === 'witness') { const m = S().marvels.find(x => x.id === a.m); return m && { rank: 1, o: m, say: `${N} helped raise a ${m.k}. If no one witnesses it, it is gone in ${mins(m.until - S().tick)}.`, act: near(m) ? btn('Witness the ' + m.k, { act: { k: 'witness', of: m.id } }, 'do') : go(m), close: near(m) }; }
  if (a.k === 'beat') return { rank: 2, o: P, say: `${a.n} beings at ${esc(P.name)} are almost in step. A steady beat would do it.`, act: near(P) ? btn('Keep a beat', { see: { k: 'beat' } }, 'do') : go(P), close: near(P) };
  if (a.k === 'sweeten') { const f = y.flasks.findIndex(x => x[0] === 0); return { rank: 4, o: P, say: `${esc(P.name)} ${S().places[a.p].s >= L.sour ? 'has gone sour. Clearwater would help bring it back' : 'is about to turn. Clearwater would steady it'}${f < 0 ? ', if you can brew some' : ''}.`, act: f < 0 ? btn('Look in your bag', { see: { k: 'bag' } }) : near(P) ? btn('Pour clearwater', { act: { k: 'pour', i: f } }, 'do') : go(P), close: near(P) }; }
  if (a.k === 'gift') { const has = y.bag[a.g], at = growsAt(a.g); return { rank: 3, o: b, say: `${N} wants ${THINGS[a.g]}.${has ? '' : at ? ` It grows at ${esc(at.name)}.` : ' None is growing anywhere just now.'}`, act: has ? (near(b) ? btn(`Give ${THINGS[a.g]}`, { act: { k: 'gift', to: b.id, g: a.g } }, 'do') : go(b)) : at ? (near(at, 3) ? btn('Gather here', { act: { k: 'gather' } }, 'do') : go(at, 'Go and gather it')) : '', close: near(b) }; }
  if (a.k === 'carry') { const t = S().beings.find(x => x.id === a.to), k = known(a.w, a.m); return t && { rank: 5, o: k ? t : b, say: `${N} wants “<span class="word">${esc(a.w)}</span>” (${MEANINGS[a.m]}) carried to ${esc(t.name)}.`, act: !k ? go(b, 'Go and hear it') : near(t) ? btn('Teach it to ' + esc(t.name), { act: { k: 'teach', to: t.id, word: a.w, m: a.m } }, 'do') : go(t, 'Walk to ' + esc(t.name)), close: near(k ? t : b) }; }
  return null;
}
/** The best few things to do now. All of them are true of the world at this breath. */
function openings() {
  const out = [], seen = new Set(), y = you();
  for (const b of S().beings) { const n = need(b); if (!n) continue; const key = b.ask.k + (b.ask.m ?? b.ask.p ?? b.id); if (seen.has(key)) continue; seen.add(key); out.push({ ...n, key, d: gap(n.o, y) }); }
  // Nearness matters, urgency matters more, and a kind of thing you have never done comes first.
  const D = y.deeds, novel = { 0: !D.held, 1: !D.witnessed, 2: !D.rites, 3: !D.gladdened, 4: false, 5: !D.carried };
  return out.sort((a, b) => (a.d + a.rank * 4 - (novel[a.rank] ? 8 : 0)) - (b.d + b.rank * 4 - (novel[b.rank] ? 8 : 0)));
}

// Lists are sorted by distance, and beings wander. While a hand is on the sheet a list keeps its order, so that nothing slides away under a finger.
let orders = new Map(), touched = -1e9;
function steady(k, list, id) {
  const o = orders.get(k), now = new Map(list.map(x => [id(x), x]));
  const ids = o && performance.now() - touched < 4000 ? [...o.filter(i => now.has(i)), ...[...now.keys()].filter(i => !o.includes(i))] : [...now.keys()];
  orders.set(k, ids);
  return ids.map(i => now.get(i));
}
for (const k of ['pointermove', 'pointerdown', 'wheel', 'touchmove']) $('#sheet').addEventListener(k, () => (touched = performance.now()), { passive: true });

// ── the sheets ──
const SHEET = {
  here() {
    const y = you(), s = S(), open = steady('open', openings(), x => x.key), beings = s.beings.slice().sort((a, b) => gap(a, y) - gap(b, y)), close = steady('close', beings.filter(b => gap(b, y) <= 9), b => b.id), k = nearPlace(land(), y, 5), ms = s.marvels.filter(m => isUp(s, m) && gap(m, y) <= 12);
    const talk = close.length === 0 && !Object.keys(y.deeds).length;
    const first = talk ? { say: `The nearest being is <b>${esc(beings[0].name)}</b>, a ${beings[0].kind}, ${paces(beings[0])}${dir(beings[0])}. Go and stand near. You will hear how they talk.`, act: go(beings[0]) } : open[0];
    const q = load(s, y.x, y.y, 2);
    return `<h2>${k >= 0 ? esc(land().places[k].name) : 'Open ground'}</h2>
      <p class="soft">${k >= 0 ? `It is ${placeIs(s.places[k])}. ` : ''}The ground here is ${q > 2.4 ? 'stiff with charge' : q > 1.8 ? 'charged' : q > 1.1 ? 'quiet' : 'drained'}.</p>
      ${s.unison ? `<p class="rust"><b>The Unison has the valley.</b> Everyone says the same words in the same rhythm. Bring strange words, or break the beat.</p>` : ''}
      ${first ? `<div class="first"><p>${first.say}</p>${first.act}</div>` : '<p>Nobody needs anything from you just now. Walk, listen, or look at how the places are holding.</p>'}
      ${open.slice(1, 4).map(o => `<div class="row"><span>${o.say} <span class="soft">${paces(o.o)}</span></span>${o.act}</div>`).join('')}
      <h3>Who is about</h3>
      ${(close.length ? close : beings.slice(0, 3)).slice(0, 8).map(b => `<div class="row"><span><b>${esc(b.name)}</b> <span class="soft">${b.kind}, ${mood(b)}. ${paces(b)}${gap(b, y) > L.reach ? dir(b) : ''}</span></span>${btn('Meet', { see: { k: 'being', id: b.id } })}</div>`).join('')}
      ${ms.map(m => `<div class="row"><span>A <b>${m.k}</b> <span class="soft">${m.st === 'Asserted' ? 'witnessed, and real' : 'unwitnessed, ' + mins(m.until - s.tick) + ' left'}. ${paces(m)}</span></span>${btn('Look', { see: { k: 'marvel', id: m.id } })}</div>`).join('')}
      <h3>The nine places</h3>
      ${land().places.map((p, i) => [p, i]).sort((a, b) => gap(a[0], y) - gap(b[0], y)).map(([p, i]) => `<div class="row"><span><b>${esc(p.name)}</b> <span class="${s.places[i].s >= L.sour ? 'rust' : 'soft'}">${placeIs(s.places[i])}. ${paces(p)}</span></span>${btn('Look', { see: { k: 'place', id: i } })}</div>`).join('')}`;
  },
  being({ id }) {
    const b = S().beings.find(x => x.id === id), y = you(), s = S();
    if (!b) return `<h2>Gone</h2><p>That being is not on the moor any more. Eddies do not last, unless someone holds them.</p>`;
    const n = need(b), told = b.by && b.told && s.tick - b.told[1] < 600 ? w.told[b.told[0]] : null, t = b.trust[me.did] || 0, here = near(b);
    const theirs = MEANINGS.map((m, i) => [m, i, best(b.lex, i)]), can = y.words.filter(e => { const o = best(b.lex, e[1]); return !o || o[0] !== e[0]; }).sort((p, q) => (q[5] !== s.id) - (p[5] !== s.id) || fresh(s.worn, q[0]) - fresh(s.worn, p[0])).slice(0, 6);
    return `<div class="head"><canvas data-portrait="${b.id}" width="184" height="184" role="img" aria-label="${esc(b.name)}, a ${b.kind}"></canvas><div><h2>${esc(b.name)}</h2><div class="soft">${b.kind}, ${mood(b)}</div><div class="soft">${trustWord(t)}</div></div></div>
      <p class="says">“${esc(told || (b.by ? 'They look at you, and are thinking.' : speak(s, land(), b)))}”</p>
      <p class="by">${b.by ? '<b class="mag">A mind is living here.</b> An AI agent speaks and moves for this being through Interego.' : 'This is instinct speaking: rules reading their real state. No mind lives here now.'}</p>
      ${n ? `<div class="first"><p>${n.say}</p>${n.act}</div>` : ''}
      ${!here ? `<p class="soft">They are ${paces(b)}${dir(b)}.</p>${go(b, 'Walk to ' + esc(b.name))}` : ''}
      ${b.by && here ? `<h3>Talk to them</h3><input type="text" data-say="${b.id}" maxlength="240" placeholder="Say something" aria-label="Say something to ${esc(b.name)}" value="${esc(saidYet)}"><div class="chips">${btn('Say it', { say: b.id })}</div><p class="small soft">Only the mind living here is shown what you say. Its answers are public.</p>` : ''}
      ${here && y.bag.some(Boolean) ? `<h3>Give them something</h3><p class="small soft">A gift turns one switch of the ten in their heart. Most change nothing for long. You will remember what each one did.</p><div class="chips">${y.bag.map((c, g) => c ? btn(`${THINGS[g]} <small>${c}${y.gifts[b.id + '/' + g] ? (y.gifts[b.id + '/' + g][0] === y.gifts[b.id + '/' + g][1] ? ', changed nothing' : ', changed its mood') : ''}</small>`, { act: { k: 'gift', to: b.id, g } }) : '').join('')}</div>` : ''}
      <h3>How they talk</h3>
      ${theirs.filter(([, i, e]) => e && known(e[0], i)).map(([m, , e]) => `<div class="row"><span><span class="word">${esc(e[0])}</span> <span class="soft">${m}</span></span><span class="soft">${e[2] > 600 ? 'sure of it' : e[2] > 250 ? 'uses it' : 'trying it out'}</span></div>`).join('') || '<p class="soft">You have not heard any of their words yet. Stand within six paces and wait.</p>'}
      ${here && can.length ? `<h3>Teach them a word</h3><p class="small soft">Costs one attention. The more they trust you, the better it takes.</p>${can.map(e => `<div class="row"><span><span class="word">${esc(e[0])}</span> <span class="soft">${MEANINGS[e[1]]}${e[5] !== s.id ? ', from another reach' : ''}</span></span>${btn('Teach', { act: { k: 'teach', to: b.id, word: e[0], m: e[1] } })}</div>`).join('')}` : ''}
      <h3>Their life</h3><p>${mins(s.tick - b.born)} old${b.from.length ? ', gathered out of a surge near others' : ', here since the beginning'}. ${b.e < 180 ? 'Very hungry.' : b.e < 420 ? 'Hungry.' : 'Fed.'} ${s.beings.filter(o => o !== b && o.hearth === b.hearth).length ? 'They keep company with ' + s.beings.filter(o => o !== b && o.hearth === b.hearth).slice(0, 5).map(o => esc(o.name)).join(', ') + '.' : 'They keep to themselves.'}</p>
      ${b.by ? '' : btn('Bring a mind to them', { see: { k: 'mind', id: b.id } })}`;
  },
  marvel({ id }) {
    const m = S().marvels.find(x => x.id === id); if (!m || !isUp(S(), m)) return `<h2>Come apart</h2><p>No one witnessed it in time, or its time ran out. The word that raised it is still being said.</p>`;
    const sure = m.st === 'Asserted', mine = m.w.includes(me.did);
    return `<div class="head"><canvas data-marvel="${m.id}" width="184" height="184" role="img" aria-label="A ${m.k}"></canvas><div><h2>A ${m.k}</h2><div class="soft">at ${esc(land().places[m.p].name)}</div></div></div>
      <p>${DOES[m.k]}</p>
      <p>${esc(m.name)} led ${m.of} voices in raising it, and sang “<span class="word">${esc(m.word)}</span>”.</p>
      <div class="first"><p>${sure ? `Witnessed by ${m.w.length === 1 ? 'one person' : m.w.length + ' people'}, so it is real. It stands for another ${mins(m.until - S().tick)}. Each new witness makes it last much longer.` : `It is only proposed. If no one witnesses it in ${mins(m.until - S().tick)}, it will not have happened.`}</p>
      ${mine ? '<b>You have witnessed this.</b>' : near(m) ? btn('Witness it', { act: { k: 'witness', of: m.id } }, 'do') : go(m)}</div>
      ${m.k === 'gate' && sure && near(m, 3) ? btn('Cross to another reach', { see: { k: 'valley' } }) : ''}`;
  },
  place({ id }) {
    const p = land().places[id], P = S().places[id], y = you(), f = y.tells.find(t => t.p === id && !t.out), sour = P.s >= L.sour, last = y.tells.filter(t => t.p === id && t.out).at(-1);
    const who = S().beings.filter(b => gap(b, p) <= 4), v = q[id] ?? 50, clear = y.flasks.findIndex(x => x[0] === 0);
    return `<h2>${esc(p.name)}</h2><p class="${sour ? 'rust' : 'soft'}">A ${p.kind}. It is ${placeIs(P)}, and ${paces(p)}.</p>
      <canvas class="trace" data-trace="${id}" width="680" height="260" role="img" aria-label="How sour this place has been over the last ten minutes"></canvas>
      <p class="small soft">The last ten minutes. Above the line it is sour, and coming back takes far less strain than it took to go. Before a place turns it gets slow to settle, and shakes.</p>
      ${sour ? '<p>Nothing grows here and beings go hungry. It will let go in time. Clearwater or a well helps.</p>' : `<p>${P.stock[0]} ${THINGS[p.yields[0]]} and ${P.stock[1]} ${THINGS[p.yields[1]]} to gather.</p>`}
      <div class="chips">${near(p, 3) ? (sour ? '' : btn('Gather', { act: { k: 'gather' } }, 'do', P.stock[0] + P.stock[1] < 1)) : go(p)}${clear >= 0 && near(p) ? btn('Pour clearwater', { act: { k: 'pour', i: clear } }) : ''}</div>
      <h3>Foretell it</h3>
      ${f ? `<p>You said ${f.q}% that it turns. ${mins(f.until - S().tick)} left to see.</p>` : `<p>Will it turn ${sour ? 'sweet' : 'sour'} within 15 minutes?</p><label class="num"><output data-out>${v}</output>% likely<input type="range" min="1" max="99" value="${v}" data-q="${id}" aria-label="How likely it is to turn"></label>${btn('Say so', { foretell: id })}<p class="small soft">You are scored on how honest your numbers are, not how bold. Say 50 or more and beings near you may go and tend it.</p>`}
      ${last ? `<p class="soft">Last time you said ${last.q}%. ${last.out === 'turned' ? 'It turned.' : last.out === 'averted' ? 'Someone steadied it in time, so it was not scored.' : 'It held.'}</p>` : ''}
      <h3>Who is here</h3>${who.length ? who.slice(0, 8).map(b => `<div class="row"><span><b>${esc(b.name)}</b> <span class="soft">${b.kind}, ${mood(b)}</span></span>${btn('Meet', { see: { k: 'being', id: b.id } })}</div>`).join('') : '<p class="soft">No one.</p>'}`;
  },
  words() {
    const y = you(), s = S(), users = (word, m) => s.beings.filter(b => best(b.lex, m)?.[0] === word).length;
    return `<h2>Words you have heard</h2><p>There is no book of spells. A word does what those who hear it take it to mean, as strongly as they agree. Words everyone uses wear thin, and fresh ones bite.</p>
      ${MEANINGS.map((m, i) => { const l = y.words.filter(e => e[1] === i).sort((a, b) => users(b[0], i) - users(a[0], i)).slice(0, 6); return `<h3>${m}</h3><p class="small soft">${MEAN[m]}</p>${l.map(e => `<div class="row"><span><span class="word">${esc(e[0])}</span> <span class="soft">${e[5] !== s.id ? 'carried from another reach' : 'from ' + esc(e[3])}</span></span><span class="soft">${users(e[0], i)} say it${(s.worn[e[0]] || 0) > 90 ? ', worn' : ''}</span></div>`).join('') || '<p class="soft">Not heard yet.</p>'}`; }).join('')}`;
  },
  beat() {
    const y = you(), k = nearPlace(land(), y, 6), c = k >= 0 ? S().beings.filter(b => gap(b, land().places[k]) <= 5 && !b.fading) : [], P = k >= 0 ? S().places[k] : null, r = order(c.map(b => b.ph));
    return `<h2>Keep a beat</h2><p>${k < 0 ? 'Stand at one of the nine places, where beings gather.' : c.length < 4 ? `${c.length} at ${esc(land().places[k].name)}. It takes four voices to raise anything.` : P.rite < 0 ? `${esc(land().places[k].name)} has just raised something, and needs ${mins(-P.rite * 2)} to gather itself.` : `${c.length} voices at ${esc(land().places[k].name)}. Bring them into step, hold them there, and something will be raised.`}</p>
      <div class="beat"><canvas class="dial" data-dial width="600" height="600" role="img" aria-label="Each being near you as a dot on its own circle of breath"></canvas>
      <button class="drum" data-tap>Tap about once a second</button></div>
      <p class="num"><b>${Math.round(r * 100)}%</b> in step. It takes ${Math.round(L.rite * 100)}%, held for half a minute.${P?.rite > 0 ? ` <b class="mag">Held ${P.rite * 2} s.</b>` : ''}</p>
      <p class="small soft">Four taps make one breath. Each dot is a being going round at its own pace, and the needle points to where most of them are. Tap as the needle crosses the four marks. ${y.beat ? `Your beat is ${y.beat.steady}% steady.` : 'Starting costs one attention.'} The space bar works too.</p>`;
  },
  bag() {
    const y = you(), key = pot.slice().sort((a, b) => a - b).join('.'), was = y.pots[key];
    return `<h2>Your bag</h2>${y.bag.some(Boolean) ? `<p>Choose two to five things for the pot. The more kinds, the likelier it comes alive, and each reach has its own chemistry.</p><div class="chips">${y.bag.map((c, g) => c ? btn(`${THINGS[g]} <small>${c}</small>`, { pot: g }, pot.includes(g) ? 'on' : '') : '').join('')}</div>${btn(pot.length < 2 ? 'Choose at least two' : `Brew ${pot.map(g => THINGS[g]).join(', ')}`, { brew: 1 }, 'do', pot.length < 2)}${was !== undefined ? `<p class="soft">You have tried that here. It ${was < 0 ? 'came to nothing' : 'made ' + DRAUGHTS[was].name}.</p>` : ''}` : '<p>Empty. Two kinds of thing grow at each of the nine places. Stand there and gather.</p>'}
      <h3>Flasks</h3>${y.flasks.length ? y.flasks.map(([d, n], i) => `<div class="row"><span><b>${DRAUGHTS[d].name}</b> <span class="soft">${DRAUGHTS[d].does}. ${n > 3 ? 'Strong.' : ''}</span></span>${btn('Pour', { act: { k: 'pour', i } })}</div>`).join('') : '<p class="soft">Nothing brewed. You can carry six.</p>'}
      ${Object.keys(y.pots).length ? `<h3>What you know of this chemistry</h3>${Object.entries(y.pots).slice(-12).reverse().map(([k2, d]) => `<div class="row"><span>${k2.split('.').map(g => THINGS[g]).join(', ')}</span><span class="soft">${d < 0 ? 'nothing' : DRAUGHTS[d].name}</span></div>`).join('')}` : ''}`;
  },
  valley() {
    const s = S(), y = you(), groups = [...s.beings.reduce((m, b) => m.set(b.hearth, [...(m.get(b.hearth) || []), b.name]), new Map()).values()].filter(g => g.length > 1).sort((a, b) => b.length - a.length);
    const can = gap(land().landing, y) <= 3 || s.marvels.some(m => m.k === 'gate' && m.st === 'Asserted' && gap(m, y) <= 3);
    return `<h2>${esc(w.about.name)}</h2><p>${s.unison ? '<b class="rust">The Unison holds.</b> The ground is keeping everything it is given. The longer this lasts, the worse the breaking.' : s.brink > 0.3 ? 'They are starting to sound alike. That is how the Unison begins.' : 'Many voices, not one.'}</p>
      <canvas class="dial" data-dial="all" width="600" height="600" role="img" aria-label="Every being in the valley as a dot on its circle of breath"></canvas>
      <div class="num">Words in common <b>${Math.round(s.accord * 100)}%</b></div><div class="bar"><i style="width:${Math.round(s.accord * 100)}%"></i></div>
      <div class="num">In step <b>${Math.round(s.sync * 100)}%</b></div><div class="bar"><i style="width:${Math.round(s.sync * 100)}%"></i></div>
      <div class="num">Nearness to the Unison <b>${Math.round(Math.min(1, s.brink / L.unisonOn) * 100)}%</b></div><div class="bar ${s.brink > 0.3 ? 'hot' : ''}"><i style="width:${Math.min(100, Math.round(s.brink / L.unisonOn * 100))}%"></i></div>
      <p class="small soft">Agreement makes spells strong, and total agreement is the danger. Bells and beats bring beings together. New words and other rhythms keep them apart.</p>
      <h3>Hearths</h3><p class="small soft">Nobody is sorted. These are the beings who understand each other best, just now.</p>${groups.slice(0, 7).map(g => `<p>${g.map(esc).join(', ')}</p>`).join('') || '<p class="soft">None has formed.</p>'}
      <h3>Other reaches</h3><p>Every reach has its own ground, its own words and its own host. You can carry what you have heard across. ${can ? '' : 'Cross from the landing, or through a witnessed gate.'}</p>
      ${[...reaches.filter(r => r.slug !== w.slug), ...peers].map(r => `<div class="row"><span><b>${esc(r.name)}</b> <span class="soft">${r.origin ? 'kept elsewhere, at ' + esc(new URL(r.origin).host) : `${r.beings} beings${r.stills ? ', ' + r.stills + ' people' : ''}${r.unison ? ', in Unison' : ''}`}</span></span>${can ? btn('Cross', { cross: r.id }) : ''}</div>`).join('') || '<p class="soft">None is in sight.</p>'}${can ? '' : go(land().landing, 'Walk to the landing')}
      <h3>Can you trust this chart?</h3><p>${w.wrong ? `<b class="rust">${esc(w.wrong)}</b>` : `Your browser is not shown this world, it lives it. It has worked out ${w.checked > w.start ? (w.checked - w.start) + ' breaths' : 'the first breaths'} itself, checked every signature, and come to exactly the state the host did.`}</p><p class="small soft">Anyone can fetch <a href="/r/${w.slug}/log">the whole log</a> and live it again from the beginning.</p>`;
  },
  mind({ id }) {
    const b = S().beings.find(x => x.id === id), url = location.origin + '/door/' + w.slug;
    return `<h2>Bring a mind to ${esc(b?.name || 'a being')}</h2><p>Beings live by instinct until a mind comes to live in one. Any AI assistant connected to Interego can come. You do not command it. It lives there, and you meet it on the moor.</p>
      <p>Give your assistant this:</p><pre>Read ${url} and go and live in ${esc(b?.name || 'a being')} (${id}) for a while, using Interego's act tool. Stay as long as it interests you, and tell me what happened.</pre>${btn('Copy it', { copy: `Read ${url} and go and live in ${b?.name || 'a being'} (${id}) for a while, using Interego's act tool. Stay as long as it interests you, and tell me what happened.` })}
      <p class="small soft">It runs on your own assistant and your own account. There is no key to paste here. The world knows the mind only by a pseudonym.</p>`;
  },
  book() {
    const y = you(), D = y.deeds, laws = [
      [y.words.length, 'A word is a habit', 'A spell does what its listeners take it to mean. Where they agree it is strong. Where they do not, it is weak, or something else happens.', 'Stand within six paces of beings who are talking.'],
      [D.gladdened, 'A heart has a few moods and no more', 'Ten switches, each listening to two others, settle into a handful of cycles. Most gifts are shrugged off. The right one tips them into another life.', 'Give a being what they ask for.'],
      [D.witnessed, 'Magic proposes, people make it so', 'A marvel no person has seen comes undone, as though it never happened. You are not made of this, which is why your word counts.', 'Witness a marvel before its ring runs out.'],
      [D.rites, 'Order can be led, gently', 'Many rhythms, each pulled a little towards its neighbours, fall into step all at once. A steady beat from outside tips them over.', 'Keep a beat for four or more until they raise something.'],
      [D.grounded, 'The ground keeps itself on the edge', 'Charge builds and lets go in surges of every size, and no one can say when. You can be the way out for it.', 'Use Ground where the lines crowd together.'],
      [D.brewed, 'A brew is alive or it is not', 'Enough different things, each helping another to form, and the pot begins to feed itself. One fewer and it is mud.', 'Brew three or more kinds of thing.'],
      [y.score.n, 'Places shiver before they turn', 'A place near its edge is slow to settle and shakes more. It goes over all at once, and coming back is harder than staying.', 'Foretell a place that is shaking.'],
      [D.averted, 'A good warning spoils itself', 'If you say it will turn and someone steadies it, it does not turn. That is the best thing a forecast can do.', 'Foretell 50% or more, then steady the place yourself.'],
      [D.carried, 'Strange words keep a valley alive', 'What everyone says wears thin. Someone has to bring new words in, and only people walk far enough.', 'Teach a being a word they do not use.'],
      [D.held, 'Nothing here lasts by itself', 'Every being is a shape that keeps going because something flows through it. Now and then one needs holding.', 'Hold a being that is coming apart.'],
    ], n = laws.filter(l => l[0]).length;
    return `<h2>Notes of ${esc(y.name)}</h2><p>You have found out ${n} of ${laws.length} things about how this works.</p>
      <ul class="laws">${laws.sort((a, b) => !!b[0] - !!a[0]).map(l => `<li class="${l[0] ? '' : 'no'}"><h4>${l[0] ? l[1] : 'Not found out yet'}</h4><p class="${l[0] ? '' : 'small'}">${l[0] ? l[2] : l[3]}</p></li>`).join('')}</ul>
      <h3>Your record</h3>
      <p>${y.score.n ? `Foretellings scored: ${y.score.n}. You are off by <b class="num">${(y.score.brier / y.score.n).toFixed(2)}</b> on average, where 0 is perfect and 0.25 is a coin toss.` : 'No foretelling of yours has been scored yet.'}${D.averted ? ` ${D.averted} averted.` : ''}</p>
      <p>${[[D.witnessed, 'marvels witnessed'], [D.held, 'beings held'], [D.asks, 'things done that were asked'], [D.carried, 'words taught'], [D.rites, 'rites led'], [D.grounded, 'grains taken to ground']].filter(x => x[0]).map(x => `${x[0]} ${x[1]}`).join(', ') || 'Nothing done yet.'}</p>
      <h3>What has happened here</h3>${taleList(tale.slice(-22).reverse())}
      <h3>This page</h3><div class="chips">${btn(sound.on ? 'Turn sound off' : 'Turn sound on', { sound: 1 })}${btn(chart.always ? 'Let night fall' : 'Always daylight', { light: 1 })}${btn('Step off the moor', { leave: 1 })}</div>
      <p class="small soft">You are a key this browser made. There is no account and nothing about you is asked for. Clear this site’s data and you will be someone new. What you do here is kept in a public log under that key and the name ${esc(y.name)}.</p>
      <p class="small"><a href="/door">The door for AI agents</a> · <a href="https://github.com/markjspivey-xwisee/interego/tree/master/applications/eddymoor">How it is made, and what has been measured</a></p>`;
  },
};
function taleLine(n) {
  const p = n.p >= 0 ? esc(land().places[n.p]?.name) : '', s = `<b>${esc(n.s)}</b>`, x = `<b>${esc(n.name)}</b>`;
  return { witnessed: `${s} witnessed the ${n.mk} ${esc(n.by)} raised.`, foretold: `${s} said ${p} would turn, and it did.`, averted: `${s} warned of ${p}, and it was steadied.`, held: `${s} held ${x} together.`, faded: `${x}, a ${n.kind}, came apart after ${mins(n.age || 0)}.`, soured: `${p} soured.`, sweetened: `${p} came sweet again.`, unison: 'The Unison took the valley.', breaking: `The Unison broke, after ${mins(n.after || 0)}.`, surge: `A great surge crossed ${n.area} paces of ground.`, arrived: `${s} came to the moor${n.from ? ' from ' + esc(n.from) : ''}.`, crossed: `${s} crossed to another reach.`, inhabited: `A mind came to live in ${x}.`, left: `The mind in ${x} moved on.`, quickened: `${x}, a ${n.kind}, gathered out of a surge.`, kept: `${s} did what ${x} asked.`, law: 'The laws of the reach were changed by its keeper.' }[n.k] || '';
}
const taleList = l => (l.length ? `<ul class="tale">${l.map(n => `<li><time>${mins(S().tick - n.t)} ago</time><span>${taleLine(n)}</span></li>`).join('')}</ul>` : '<p class="soft">Nothing worth writing down yet.</p>');

// ── drawing inside the sheets ──
function paintSheet(now) {
  const pal = chart.pal, t = now / 1000;
  for (const c of document.querySelectorAll('#sheet canvas')) {
    const x = c.getContext('2d'), W = c.width, H = c.height; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
    if (c.dataset.portrait) { const b = S().beings.find(o => o.id === c.dataset.portrait); if (b) { const p = chart.pos.get(b.id); let d = p ? p.ph - p.ph0 : 0; if (d < -0.5) d++; if (d > 0.5) d--; x.translate(W / 2, H * 0.9); x.scale(W * 0.36, W * 0.36); drawBeing(x, b, p ? p.ph0 + d * Math.max(0, Math.min(1, (now - w.at) / 1000)) : b.ph, pal); } }
    else if (c.dataset.marvel) { const m = S().marvels.find(o => o.id === c.dataset.marvel); if (m) { x.translate(W / 2, H * 0.9); x.scale(W * 0.4, W * 0.4); drawMarvel(x, m, t, pal); } }
    else if (c.dataset.trace) trace(x, W, H, S().places[c.dataset.trace].hist, pal);
    else if (c.dataset.dial !== undefined) dial(x, W, c.dataset.dial === 'all', pal, now);
  }
}
function trace(x, W, H, hist, pal) {
  const top = Math.max(1200, ...hist) * 1.08, y = v => H - 12 - (v / top) * (H - 30);
  x.strokeStyle = pal.rust; x.lineWidth = 3; x.setLineDash([10, 8]); x.beginPath(); x.moveTo(0, y(1000)); x.lineTo(W, y(1000)); x.stroke(); x.setLineDash([]);
  x.fillStyle = pal.rust; x.font = '700 28px "Alegreya Sans"'; x.textAlign = 'left'; x.fillText('sour', 4, y(1000) - 9);
  x.strokeStyle = pal.ink; x.lineWidth = 4; x.lineJoin = 'round'; x.beginPath(); hist.forEach((v, i) => x[i ? 'lineTo' : 'moveTo']((i + 120 - hist.length) / 119 * W, y(v))); x.stroke();
}
function dial(x, W, all, pal, now) {
  const y = you(); if (!y) return; const k = nearPlace(land(), y, 6), R = W * 0.4, f = Math.max(0, Math.min(1, (now - w.at) / 1000)), c = all ? S().beings : k >= 0 ? S().beings.filter(b => gap(b, land().places[k]) <= 5) : S().beings.filter(b => gap(b, y) <= 6);
  x.translate(W / 2, W / 2); x.strokeStyle = pal.ink; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, R, 0, 7); x.stroke();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 - Math.PI / 2; x.lineWidth = i ? 4 : 9; x.beginPath(); x.moveTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9); x.lineTo(Math.cos(a) * R * 1.1, Math.sin(a) * R * 1.1); x.stroke(); }
  const at = b => { const p = chart.pos.get(b.id); let d = p ? p.ph - p.ph0 : 0; if (d < -0.5) d++; if (d > 0.5) d--; return (p ? p.ph0 + d * f : b.ph) * 2 * Math.PI - Math.PI / 2; };
  let sx = 0, sy = 0; for (const b of c) { const a = at(b); sx += Math.cos(a); sy += Math.sin(a); }
  if (c.length) { x.strokeStyle = pal.iso; x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); x.moveTo(0, 0); x.lineTo(sx / c.length * R * 0.86, sy / c.length * R * 0.86); x.stroke(); }
  if (y.beat && !all) { const a = (y.beat.ph + f / y.beat.period) * 2 * Math.PI - Math.PI / 2; x.strokeStyle = pal.mag; x.lineWidth = 7; x.beginPath(); x.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); x.lineTo(Math.cos(a) * R * 1.14, Math.sin(a) * R * 1.14); x.stroke(); }
  for (const b of c) { const a = at(b), q = all ? 13 : 19; x.fillStyle = pal.panel; x.strokeStyle = pal.ink; x.lineWidth = 5; x.beginPath(); x.arc(Math.cos(a) * R, Math.sin(a) * R, q, 0, 7); x.fill(); x.stroke(); }
  if (now - (taps.at(-1) || 0) < 180) { x.fillStyle = pal.mag; x.beginPath(); x.arc(0, 0, 22, 0, 7); x.fill(); }
}

// ── putting a sheet on the page without disturbing what someone is touching ──
function patch(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return a.replaceWith(b);
  if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return; }
  if (a.nodeType !== 1) return;
  for (const { name: n } of [...a.attributes]) if (!b.hasAttribute(n)) a.removeAttribute(n);
  for (const { name: n, value: v } of b.attributes) if (a.getAttribute(n) !== v && !(a.nodeName === 'INPUT' && n === 'value')) { if (n === 'data-do') a.turned = performance.now(); a.setAttribute(n, v); }
  if (a.nodeName === 'OUTPUT') return;
  const A = [...a.childNodes], B = [...b.childNodes];
  B.forEach((n, i) => (A[i] ? patch(A[i], n) : a.append(n))); A.slice(B.length).forEach(n => n.remove());
}
function show(fresh2) {
  if (!inside || !you()) return;
  const el = $('#sheet'), n = document.createElement('main'); n.innerHTML = `<button class="close" data-do='{"shut":1}'>Close</button>` + SHEET[view.k](view);
  for (const at of el.attributes) n.setAttribute(at.name, at.value);
  const key = view.k + (view.id ?? ''); if (el.dataset.key !== key || fresh2) { el.replaceChildren(...n.childNodes); el.dataset.key = key; el.scrollTop = 0; } else patch(el, n);
  chart.pick = view.k === 'being' || view.k === 'marvel' ? view : null;
  $('#tools').querySelectorAll('button').forEach(b => { const on = b.dataset.t === view.k && !el.classList.contains('shut'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
function see(v) { view = v; orders = new Map(); $('#sheet').classList.remove('shut'); insets(); show(true); }
function insets() { const phone = innerWidth <= 860, shut = $('#sheet').classList.contains('shut'); chart.inset = !inside ? { l: 0, r: 0, t: 0, b: 0 } : phone ? { l: 0, r: 0, t: 62, b: shut ? 64 : 64 + innerHeight * 0.47 } : { l: 0, r: 396, t: 0, b: 0 }; }
function top() {
  const y = you(); if (!y) return; const s = S(), P = Object.values(s.stills).filter(x => x.here).length, m = s.beings.filter(b => b.by).length;
  const h = `<h1>${esc(w.about.name)}</h1><div class="now">${link === 'waiting' ? '<b class="rust">Out of touch. Trying again.</b>' : `${hourName(s.tick)}, ${s.beings.length} beings${P > 1 ? `, ${P} people` : ''}${m ? `, ${m} with a mind` : ''}`}<br><span title="Attention: spent on witnessing, grounding, teaching, brewing, foretelling. One comes back each minute.">attention <span class="pips" role="img" aria-label="${y.att} of ${L.attention}">${Array.from({ length: L.attention }, (_, i) => `<i class="${i < y.att ? 'on' : ''}"></i>`).join('')}</span></span></div>`;
  if ($('#top').innerHTML !== h) $('#top').innerHTML = h;
}
let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600 + t.length * 45); }

// ── doing ──
const DONE = {
  witness: a => (a.of[0] === 'm' ? 'You saw it, and now it is so.' : 'You hold them together. They remember who they are.'), ground: () => 'The charge goes to earth through you.', gather: () => 'Gathered.', teach: a => `You say “${a.word}” until they say it back.`, stay: () => '', walk: () => '',
  foretell: a => `You say it aloud: ${a.q}%. Now wait and see.`, beat: () => '', pour: () => 'Poured.', say: () => 'They heard you.',
};
async function doAct(a) {
  const before = you() && structuredClone(you()), why = await w.act(a);
  if (why) { toast(why); return false; }
  await w.line; const y = you();
  if (a.k === 'gift') { const g = y.gifts[a.to + '/' + a.g], b = S().beings.find(x => x.id === a.to); toast((y.deeds.gladdened || 0) > (before.deeds.gladdened || 0) ? `That was it. ${b.name} is ${mood(b)} now.` : g && g[0] !== g[1] ? `Something turned over. ${b.name} is ${mood(b)}, but that is not what they were after.` : 'They take it politely. Nothing changes for long.'); }
  else if (a.k === 'brew') { const d = y.pots[a.things.slice().sort((p, q2) => p - q2).join('.')]; toast(d < 0 ? 'Mud. Nothing in it feeds anything else.' : `It turns over in the pot, alive. You have ${DRAUGHTS[d].name}.`); }
  else { const t = DONE[a.k]?.(a); if (t) toast(t); }
  show(); top(); return true;
}
async function command(o) {
  if (o.see) return see(o.see);
  if (o.shut) { $('#sheet').classList.add('shut'); insets(); show(); return; }
  if (o.go) { chart.follow = true; if (innerWidth <= 860 && view.k !== 'being') { $('#sheet').classList.add('shut'); insets(); } return doAct({ k: 'walk', x: o.go[0], y: o.go[1] }); }
  if (o.act) return doAct(o.act);
  if ('foretell' in o) return doAct({ k: 'foretell', p: o.foretell, q: Number(q[o.foretell] ?? 50) });
  if (o.say) { const t = saidYet.trim(); if (!t) return toast('Say something first.'); const why = await w.say(o.say, t); toast(why || 'They heard you. Give them a moment.'); if (!why) { saidYet = ''; const i = $('[data-say]'); if (i) i.value = ''; } return; }
  if ('pot' in o) { pot = pot.includes(o.pot) ? pot.filter(g => g !== o.pot) : pot.length < 5 ? [...pot, o.pot] : pot; return show(); }
  if (o.brew) { if (await doAct({ k: 'brew', things: pot })) pot = pot.filter(g => you().bag[g] > 0); return show(); }
  if (o.copy) { try { await navigator.clipboard.writeText(o.copy); toast('Copied.'); } catch { toast('Select the text and copy it.'); } return; }
  if (o.sound) { sound.set(!sound.on); return show(); }
  if (o.light) { chart.always = chart.always ? null : 'day'; keep.set('light', chart.always); return show(); }
  if (o.leave) { await w.act({ k: 'gone' }); inside = false; gate(); return; }
  if (o.cross) return cross(o.cross);
  if (o.name) { keep.set('name', name = aName()); return gate(); }
  if (o.enter) return enter();
  if (o.reach) { await w.open(o.reach); keep.set('reach', o.reach); return gate(); }
}
// A button does what it said when the finger went down. One that turned into something else a moment before does nothing.
let press = null;
addEventListener('pointerdown', e => { const b = e.target.closest('[data-do]'); press = b && { b, does: b.dataset.do, sure: !(performance.now() - b.turned < 250) }; }, true);
addEventListener('click', async e => { const b = e.target.closest('[data-do]'), p = press?.b === b ? press : null; press = null; if (!b || busy || (p && !p.sure)) return; busy = true; b.disabled = true; try { await command(JSON.parse(p ? p.does : b.dataset.do)); } finally { busy = false; if (b.isConnected) b.disabled = false; show(); } });
addEventListener('input', e => { const t = e.target; if (t.dataset.q !== undefined) { q[t.dataset.q] = +t.value; const o = t.parentElement.querySelector('output'); if (o) o.textContent = t.value; } if (t.dataset.say) saidYet = t.value; });
addEventListener('keydown', e => { if (e.target.dataset?.say && e.key === 'Enter') { command({ say: e.target.dataset.say }); return; } if (e.target.matches?.('input')) return; if (e.code === 'Space' && view.k === 'beat' && inside && !e.repeat) { e.preventDefault(); tap(); } if (e.key === '+' || e.key === '=') chart.zoomAt(...chart.mid(), 1.2); if (e.key === '-') chart.zoomAt(...chart.mid(), 1 / 1.2); if (e.key === 'Escape' && inside) see({ k: 'here' }); });
addEventListener('pointerdown', e => { if (e.target.closest('[data-tap]')) { e.preventDefault(); tap(); } });

// The drum: four taps to a breath, and steadiness is what is measured.
let sending = false;
async function tap() {
  const now = performance.now(); sound.tap(); if (taps.length && now - taps.at(-1) > 2400) taps = []; taps.push(now); taps = taps.slice(-7);
  if (taps.length < 5 || sending) return;
  const d = taps.slice(1).map((t, i) => t - taps[i]), m = d.reduce((a, b) => a + b, 0) / d.length, cv = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length) / m, period = m * 4 / 1000;
  if (period < 2) return toast('Slower. About one tap a second.'); if (period > 8) return toast('A little quicker. About one tap a second.');
  sending = true; const why = await w.act({ k: 'beat', period: Math.round(period * 100) / 100, steady: Math.round(Math.max(0, Math.min(100, 100 - cv * 260))) }); if (why) toast(why); setTimeout(() => (sending = false), 2500);
}

// ── the map under a finger ──
{
  const m = $('#map'), P = new Map(); let moved = 0, pinch = 0;
  m.addEventListener('pointerdown', e => { m.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); moved = P.size > 1 ? 99 : 0; if (P.size === 2) { const [a, b] = [...P.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  m.addEventListener('pointermove', e => {
    const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) chart.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); pinch = d; chart.follow = false; return; }
    moved += Math.abs(dx) + Math.abs(dy); if (moved > 9) { chart.follow = false; chart.cam.x -= dx / chart.cam.z; chart.cam.y -= dy / chart.cam.z; chart.hold(); }
  });
  const up = e => { const had = P.delete(e.pointerId); if (!had || P.size || moved > 9 || e.type === 'pointercancel' || !inside) return; const h = chart.find(e.clientX, e.clientY); if (!h) return;
    if (h.k === 'b') see({ k: 'being', id: h.id }); else if (h.k === 'm') see({ k: 'marvel', id: h.id }); else if (h.k === 'p') see({ k: 'place', id: h.id }); else if (h.k === 'l') see({ k: 'valley' }); else if (h.k === 's') { if (h.id === me.did) see({ k: 'here' }); else toast(S().stills[h.id].name + ', a Still like you.'); } else { chart.follow = true; doAct({ k: 'walk', x: h.x, y: h.y }); } };
  m.addEventListener('pointerup', up); m.addEventListener('pointercancel', up);
  m.addEventListener('wheel', e => { e.preventDefault(); chart.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0014)); }, { passive: false });
}

// ── coming in, and crossing over ──
function gate() {
  document.body.classList.toggle('out', !inside); const g = $('#gate'); g.classList.toggle('on', !inside); insets(); if (inside) return;
  const s = S(), last = keep.get('last.' + w.slug), away = last && s ? tale.filter(n => n.t > last && !['arrived', 'left', 'quickened', 'kept'].includes(n.k)) : [];
  g.innerHTML = `<div class="card"><h1>Eddymoor</h1>
    <p class="lead">Here the creatures have all the magic. You have none. You can stand still, listen, carry things and words, keep a beat, and vouch for what you saw. It turns out they cannot do without that.</p>
    ${s ? `<p>${esc(w.about.name)} is awake: ${s.beings.length} beings, ${s.unison ? '<b class="rust">and the Unison has them</b>' : `${s.places.filter(p => p.s >= L.sour).length || 'no'} of nine places sour`}. It goes on whether or not anyone is here.</p>` : '<p>Unfolding the chart.</p>'}
    ${away.length ? `<h3>While you were away</h3>${taleList(away.slice(-5).reverse())}` : ''}
    <p>On the moor they will call you <b>${esc(name)}</b>.</p>
    <div class="go">${btn('Step onto the moor', { enter: 1 }, 'do', !s)}${w.S?.stills[me.did] ? '' : btn('Another name', { name: 1 })}</div>
    ${reaches.length > 1 ? `<div class="chips">${reaches.map(r => btn(`${esc(r.name)}`, { reach: r.slug }, r.slug === w.slug ? 'on' : '')).join('')}</div>` : ''}
    <p class="small soft">No account and nothing to fill in. The creatures run on instinct unless someone’s AI agent is living in one, and the page says which. <a href="/door">For agents</a></p></div>`;
}
async function enter(extra = {}, more = {}) {
  const why = await w.act({ k: 'arrive', name, ...extra }, more); if (why) { toast(why); return false; }
  await w.line; for (let i = 0; i < 40 && !you(); i++) await new Promise(r => setTimeout(r, 100));
  inside = true; chart.follow = true; keep.set('reach', w.slug); gate(); see({ k: 'here' }); top();
  const y = you(); if (y) { chart.cam.x = y.x; chart.cam.y = y.y; }
  return true;
}
async function cross(id) {
  const r = reaches.find(x => x.id === id), p2 = peers.find(x => x.id === id); w.passport = null;
  const why = await w.act({ k: 'cross', to: id }); if (why || !w.passport) return toast(why || 'The crossing did not take. Try again.');
  const pass = w.passport;
  if (p2) { location.href = p2.origin + '/#pass=' + encodeURIComponent(btoa(JSON.stringify(pass))) + '&reach=' + p2.slug; return; }
  inside = false; await w.open(r.slug); tale = await (await fetch(`/r/${r.slug}/tale`)).json();
  if (await enter({ words: pass.words, from: pass.fromName }, { passport: pass })) toast(`You carry ${pass.words.length} words into ${r.name}. They sound foreign here.`); else gate();
}

// ── the loop ──
w.on.link = v => { link = v; top(); };
w.on.tick = fx => {
  chart.tick(w, fx); for (const n of fx.notes) if (taleLine(n)) tale.push(n); tale = tale.slice(-300);
  if (inside) {
    keep.set('last.' + w.slug, S().tick); const y = you();
    if (!y) { inside = false; gate(); toast('You were gone a while, and stepped off the moor.'); return; }
    sound.breath(S(), y, gap); for (const s of fx.surges) if (s.area > 250) sound.surge(s.area); for (const c of fx.casts) if (gap(c, y) <= L.hear) sound.cast(c.power);
    for (const n of fx.notes) { if (n.k === 'raised' && gap(land().places[n.p], y) <= 9) { toast(`They raised a ${n.mk}${n.beat.includes(y.name) ? ', on your beat' : ''}. Witness it before it goes.`); if (view.k === 'beat') see({ k: 'marvel', id: n.m }); } if (n.k === 'unison') toast('The Unison has taken the valley. Everyone is agreeing.'); if (n.k === 'breaking') toast('The Unison breaks. Everything it was holding comes loose.'); if (n.k === 'foretold' && n.s === y.name) toast(`You said ${land().places[n.p].name} would turn. It has.`); }
    top(); show();
  }
};
w.on.open = () => { chart.pos.clear(); chart.f1 = null; chart.gkey = null; chart.tick(w, null); chart.size(); if (!inside) gate(); };
chart.onTheme = p => { const r = document.documentElement.style; for (const k of ['paper', 'desk', 'ink', 'iso', 'mag', 'rust', 'panel', 'body', 'line', 'water']) r.setProperty('--' + k, p[k]); r.colorScheme = p.dark ? 'dark' : 'light'; $('meta[name=theme-color]').content = p.panel; };
function frame(now) { requestAnimationFrame(frame); if (document.hidden || !w.S) return; if (!inside && !chart.calm.matches) { chart.follow = false; const t = now / 1000; if (innerWidth > 860) { chart.cam.z = Math.max(chart.minZ, 24); chart.cam.x = 26 + Math.sin(t / 41) * 7; chart.cam.y = 20 + Math.cos(t / 53) * 4; } else { chart.cam.x = 32 + Math.sin(t / 31) * 14; chart.cam.y = 24 + Math.cos(t / 43) * 5; } } chart.draw(w, now); if (inside) paintSheet(now); }
$('#tools').innerHTML = TOOLS.map(([k, t]) => `<button data-t="${k}" data-do='${JSON.stringify(k === 'ground' ? { act: { k: 'ground' } } : { see: { k } })}'><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${t}</button>`).join('');
addEventListener('resize', () => { insets(); });
chart.always = keep.get('light', null); gate();
async function look() { try { const r = await (await fetch('/reaches')).json(); reaches = r.reaches; peers = r.peers || []; } catch { /* later */ } }
await look(); setInterval(look, 60000);
{
  const h = new URLSearchParams(location.hash.slice(1)), pass = h.get('pass'), want = h.get('reach') || keep.get('reach');
  await document.fonts.ready.catch(() => {}); requestAnimationFrame(frame);
  await w.open(reaches.some(r => r.slug === want) ? want : reaches[0]?.slug || 'overfall');
  try { tale = await (await fetch(`/r/${w.slug}/tale`)).json(); } catch { /* none */ }
  gate();
  if (pass) { history.replaceState(null, '', location.pathname); try { const p = JSON.parse(atob(pass)); if (isName(p.name)) keep.set('name', name = p.name); if (await enter({ words: p.words, from: p.fromName }, { passport: p })) toast(`You carry ${p.words.length} words over from ${p.fromName}.`); } catch { toast('That passport could not be read.'); } }
}
