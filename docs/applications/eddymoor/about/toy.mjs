// The beat you can try on the page. It is the game's own engine and the game's own map, four breaths to the second.
import { step, act, L } from './moor/engine/world.mjs';
import { makeLand, gap } from './moor/engine/land.mjs';
import { order } from './moor/engine/num.mjs';
import { Chart } from './moor/client/chart.mjs';
import { TINT, drawMarvel } from './moor/client/creatures.mjs';
import { PAL } from './moor/client/palette.mjs';
import { sound } from './moor/client/sound.mjs';
import { SCENE, PLACE } from './moor/scene.mjs';

const SPEED = 4, TAU = Math.PI * 2, HZ = { wickerwight: 392, lull: 587.3, thrumble: 98, quillet: 880, cairnback: 146.8, mirrel: 293.7 };
const land = makeLand(SCENE.seed), P = land.places[PLACE], pal = PAL.day, calm = matchMedia('(prefers-reduced-motion: reduce)');
const copy = () => { const S = structuredClone(SCENE); act(S, land, { k: 'arrive', did: 'you', name: 'You' }); Object.assign(S.stills.you, { x: P.x + 4, y: P.y + 2 }); return S; };
export const choir = S => S.beings.filter(b => gap(b, P) <= 5 && !b.fading);

class Near extends Chart {
  size() { super.size(); this.zoomed = true; this.cam.z = Math.min(56, Math.max(this.w / 15, this.h / 13)); }
  beingMarks() {} // what they are asking for cannot be fetched from here
  speak(c, p, z, now, still) { super.speak(c, p, z, performance.now(), still); } // words fade in real time, or nobody could read them
}

export function toy(root) {
  const $ = q => root.querySelector(q), say = $('[data-say]'), pct = $('[data-pct]'), bar = $('[data-bar]'), dial = $('[data-dial]'), tapB = $('[data-tap]'), keep = $('[data-keep]'), see = $('[data-see]'), ear = $('[data-ear]');
  const w = { S: copy(), land, get you() { return this.S.stills.you; } }, chart = new Near($('[data-map]'));
  chart.follow = false; chart.always = chart.theme = 'day'; chart.cam.x = P.x + 0.5; chart.cam.y = P.y + 0.3; chart.size();
  let vt = 0, last = 0, due = 0, taps = [], started = 0, playing = false, phase = 'idle', marvel = null, keeping = 0, told = '';
  const turn = p => { phase = root.dataset.phase = p; };
  const tell = t => { if (t !== told) { told = t; say.textContent = t; } };
  const show = (...on) => { for (const b of [tapB, keep, see, $('[data-again]'), $('[data-play]')]) b.hidden = !on.includes(b); };

  function reset() {
    w.S = copy(); chart.pos.clear(); chart.f1 = chart.f0 = undefined; chart.words = []; chart.surges = []; started = w.S.tick; taps = []; marvel = null; turn('idle'); clearInterval(keeping); keeping = 0; keep.textContent = 'Keep time for me';
    tell(`${choir(w.S).length} creatures, each at its own pace. Tap about once a second.`); show(tapB, keep); breath();
  }
  function breath() {
    const fx = step(w.S); vt += 1000; chart.tick(w, fx);
    for (const s of chart.surges) if (s.at === chart.at) s.at = vt;
    chart.at = vt;
    if (sound.on) for (const b of choir(w.S)) { const left = (1 - b.ph) / b.om; if (left <= 1) sound.note(HZ[b.kind] * (1 + ((parseInt(b.id.slice(1), 10) % 5) - 2) * 0.004), 0.22, left / SPEED, 0.35); }
    const c = choir(w.S), r = c.length > 3 ? order(c.map(b => b.ph)) : 0, held = Math.max(0, w.S.places[PLACE].rite) / L.long;
    if (phase === 'idle' || phase === 'beat') { pct.textContent = `${Math.round(r * 100)}%`; bar.style.transform = `scaleX(${held})`; }
    for (const n of fx.notes) if (n.k === 'raised' && n.p === PLACE) {
      marvel = w.S.marvels.find(m => m.id === n.m); turn('raised'); clearInterval(keeping); keeping = 0;
      // In the game you walk to it. Here you are put within reach.
      if (gap(marvel, w.you) > L.reach) Object.assign(w.you, { x: marvel.x, y: marvel.y, path: [] });
      dial.setAttribute('aria-label', `The ${marvel.k} they raised`); tell(`They raised a ${marvel.k}, on your beat. You’re the only one who has seen it.`); show(see);
      // Whoever was drumming is still drumming. The next tap must not vouch for something they have not looked at yet.
      see.disabled = true; setTimeout(() => { see.disabled = false; if (phase === 'raised' && (document.activeElement === document.body || root.contains(document.activeElement))) see.focus({ preventScroll: true }); }, 1300);
    }
    if (phase === 'beat') {
      if (held > 0.15) tell('They have it. Hold them there.');
      else if (performance.now() - last > 45000) return reset();
    }
    if (phase === 'idle' && w.S.tick - started > 100) reset();
    if (phase === 'raised' && w.S.tick >= marvel.until - 1) { turn('gone'); tell(`No one vouched for the ${marvel.k}, and it came apart.`); show($('[data-again]'), $('[data-play]')); }
  }
  function tap() {
    if (phase !== 'idle' && phase !== 'beat') return;
    const now = performance.now(); playing = true; if (sound.on) sound.tap();
    if (now - last > 2600) taps = [];
    last = now; taps.push(now); taps = taps.slice(-6); tapB.classList.remove('hit'); void tapB.offsetWidth; tapB.classList.add('hit');
    if (taps.length < 3) return tell(taps.length === 1 ? 'And again.' : 'And again, at the same pace.');
    const d = taps.slice(1).map((t, i) => t - taps[i]), m = d.reduce((a, b) => a + b, 0) / d.length, cv = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length) / m, period = m * SPEED / 1000, steady = Math.round(100 - cv * 260);
    if (period < 3.1) return tell('A little slower. About one tap a second.');
    if (period > 5.4) return tell('A little quicker. About one tap a second.');
    if (act(w.S, land, { k: 'beat', did: 'you', period: Math.round(period * 100) / 100, steady })) return;
    if (phase === 'idle') turn('beat');
    if (w.S.places[PLACE].rite <= 2) tell(steady < 60 ? 'Steadier. They follow an even beat best.' : 'They can hear you. Keep going.');
  }
  // A finger, a mouse, a key, or a switch that only clicks: each counts once, at the moment it lands.
  let landed = 0;
  tapB.addEventListener('pointerdown', () => { landed = performance.now(); tap(); });
  tapB.addEventListener('keydown', e => { if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); landed = performance.now(); tap(); } });
  tapB.addEventListener('click', () => { if (performance.now() - landed > 700) tap(); });
  keep.addEventListener('click', () => { if (keeping) { clearInterval(keeping); keeping = 0; keep.textContent = 'Keep time for me'; return; } keep.textContent = 'Let me do it'; taps = []; tap(); keeping = setInterval(tap, 1000); });
  see.addEventListener('click', () => {
    const why = act(w.S, land, { k: 'witness', did: 'you', of: marvel.id }); if (why) return tell(why);
    turn('real'); tell(`Now the ${marvel.k} is real, and it will stand for twelve hours. Unseen, it would have come apart in fifteen minutes.`); show($('[data-again]'), $('[data-play]')); $('[data-again]').focus({ preventScroll: true });
  });
  $('[data-again]').addEventListener('click', () => { reset(); tapB.focus({ preventScroll: true }); });
  ear.addEventListener('click', () => { sound.set(!sound.on); ear.setAttribute('aria-pressed', sound.on); ear.textContent = sound.on ? 'Sound is on' : 'Hear them'; });

  const dx = dial.getContext('2d');
  function clock(f) {
    const D = dial.width, R = D * 0.37; dx.setTransform(1, 0, 0, 1, 0, 0); dx.clearRect(0, 0, D, D); dx.translate(D / 2, D / 2); dx.lineCap = 'round';
    if (marvel) { // what they raised takes the dial's place: dashed until somebody has vouched for it
      if (phase === 'raised') { dx.strokeStyle = pal.mag; dx.lineWidth = D * 0.014; dx.beginPath(); dx.arc(0, 0, R * 1.12, -TAU / 4, -TAU / 4 + TAU * Math.max(0, (marvel.until - w.S.tick - f) / L.omenLife)); dx.stroke(); }
      if (phase !== 'gone') { dx.translate(0, D * 0.26); dx.scale(D * 0.3, D * 0.3); drawMarvel(dx, marvel, calm.matches ? 0 : performance.now() / 1000, pal); }
      return;
    }
    dx.strokeStyle = pal.ink; dx.lineWidth = D * 0.006; dx.beginPath(); dx.arc(0, 0, R, 0, TAU); dx.stroke(); dx.lineWidth = D * 0.016; dx.beginPath(); dx.moveTo(0, -R * 1.12); dx.lineTo(0, -R * 0.88); dx.stroke();
    const c = choir(w.S), at = b => { const p = chart.pos.get(b.id); if (!p) return b.ph * TAU - TAU / 4; let d = p.ph - p.ph0; if (d < -0.5) d++; if (d > 0.5) d--; return (p.ph0 + d * f) * TAU - TAU / 4; };
    let sx = 0, sy = 0; for (const b of c) { const a = at(b); sx += Math.cos(a); sy += Math.sin(a); }
    dx.strokeStyle = pal.iso; dx.lineWidth = D * 0.022; dx.beginPath(); dx.moveTo(0, 0); dx.lineTo(sx / c.length * R * 0.84, sy / c.length * R * 0.84); dx.stroke();
    const y = w.you.beat; if (y && phase === 'beat') { const a = (y.ph + f / y.period) * TAU - TAU / 4; dx.strokeStyle = pal.mag; dx.lineWidth = D * 0.012; dx.beginPath(); dx.moveTo(Math.cos(a) * R * 0.25, Math.sin(a) * R * 0.25); dx.lineTo(Math.cos(a) * R * 1.12, Math.sin(a) * R * 1.12); dx.stroke(); }
    for (const b of c) { const a = at(b); dx.fillStyle = TINT[b.kind][0]; dx.strokeStyle = pal.ink; dx.lineWidth = D * 0.009; dx.beginPath(); dx.arc(Math.cos(a) * R, Math.sin(a) * R, D * 0.034, 0, TAU); dx.fill(); dx.stroke(); }
  }
  let seen = false, prev = 0;
  function frame(now) {
    if (!seen) return; requestAnimationFrame(frame);
    const dt = Math.min(250, now - prev); prev = now;
    if (!calm.matches || playing) { due += dt * SPEED / 1000; while (due >= 1) { due--; breath(); } }
    const f = Math.min(1, due); chart.draw(w, vt + f * 1000); clock(f);
  }
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { prev = performance.now(); requestAnimationFrame(frame); } if (!seen && sound.on) ear.click(); }, { rootMargin: '80px' }).observe(root);
  reset(); chart.draw(w, vt); clock(0);
  return { w, tap, get phase() { return phase; } };
}
