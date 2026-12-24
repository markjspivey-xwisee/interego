// The live valleys. The host sends what people and minds do; the engine in this page does the living, and
// its state is checked against the host's hash every thirty breaths. If the host cannot be reached, a saved
// moment is run forward from where it was.
import { step, stateHash, L } from './moor/engine/world.mjs';
import { makeLand, gap, W, H } from './moor/engine/land.mjs';
import { Chart } from './moor/client/chart.mjs';
import { partOfDay, hourName } from './moor/client/palette.mjs';

const HOST = 'https://moor-production.up.railway.app';

class Wide extends Chart {
  size() {
    super.size(); this.zoomed = true;
    const whole = Math.min((this.w - 8) / (W + 6), (this.h - 8) / (H + 6));
    this.cam.z = this.minZ = Math.max(whole, Math.min(13, this.w / 30)); // a phone gets a corner of the valley, not all of it made tiny
    this.aim?.();
  }
}

export function valleys(root) {
  const $ = q => root.querySelector(q), tabs = [...root.querySelectorAll('[data-reach]')], facts = $('[data-facts]'), note = $('[data-note]'), enter = $('[data-enter]'), name = $('[data-name]');
  const w = { S: null, land: null, you: null }, chart = new Wide($('[data-map]'));
  let slug = tabs[0].dataset.reach, seen = false, es = null, timer = 0, turn = 0, checked = 0, live = false, seenPlace = 0;
  chart.follow = false;
  chart.aim = () => { if (!w.land) return; const p = w.land.places[seenPlace]; chart.cam.x = p.x + 0.5; chart.cam.y = p.y + 0.5; };

  const line = (n, t) => `<li><b>${n}</b> ${t}</li>`;
  function tell() {
    const S = w.S, sour = S.places.filter(p => p.s >= L.sour).length, here = Object.values(S.stills).filter(s => s.here).length, minds = S.beings.filter(b => b.by).length, up = S.marvels.filter(m => m.st === 'Asserted' || (m.st === 'Hypothetical' && S.tick < m.until)).length;
    facts.innerHTML = line(S.beings.length, 'creatures') + line(sour, `of ${S.places.length} places gone sour`) + line(up, up === 1 ? 'marvel standing' : 'marvels standing') + line(live ? here : 0, here === 1 ? 'person there' : 'people there') + line(live ? minds : 0, minds === 1 ? 'AI mind living in one' : 'AI minds living there');
    if (!live) facts.querySelectorAll('li').forEach((l, i) => { if (i > 2) l.remove(); });
    name.textContent = `${tabs.find(t => t.dataset.reach === slug).textContent}, ${S.unison ? 'under the Unison' : { early: 'early morning', 'small hours': 'the small hours' }[hourName(S.tick)] || hourName(S.tick)}`;
  }
  function begin(S) {
    w.S = S; w.land = makeLand(S.seed); chart.pos.clear(); chart.f0 = chart.f1 = undefined; chart.words = []; chart.surges = []; chart.theme = partOfDay(S.tick);
    seenPlace = w.land.places.map((p, i) => [S.beings.filter(b => gap(b, p) <= 5).length, i]).sort((a, b) => b[0] - a[0])[0][1]; chart.size(); breathe();
  }
  function breathe(acts) { if (acts || !w.S) chart.tick(w, step(w.S, acts)); else chart.tick(w, null); tell(); }
  function close() { turn++; es?.close(); es = null; clearInterval(timer); timer = 0; }

  async function open() {
    close(); const mine = turn; live = false; checked = 0; note.textContent = 'Finding the valley.';
    for (const t of tabs) t.setAttribute('aria-pressed', t.dataset.reach === slug);
    enter.href = `${HOST}/#reach=${slug}`; enter.textContent = `Step into ${tabs.find(t => t.dataset.reach === slug).textContent}`;
    try {
      const a = await fetch(`${HOST}/r/${slug}/now`, { signal: AbortSignal.timeout?.(8000) }), r = await a.json(); if (mine !== turn) return;
      // A host on other laws than this page's copy would drift from it, so its valley is shown and not run.
      const same = stateHash(r.S) === r.hash; live = true; begin(r.S); note.textContent = 'This is the valley as it is now.';
      if (!same) return;
      const laws = r.reach.laws.slice(0, 12);
      es = new EventSource(`${HOST}/r/${slug}/live?from=${r.tick}&laws=${laws}`);
      es.addEventListener('lost', () => { if (mine === turn) { close(); setTimeout(() => { if (seen && mine + 1 === turn) open(); }, 3000); } });
      es.onmessage = m => {
        if (mine !== turn) return; const d = JSON.parse(m.data); if (d.t <= w.S.tick) return;
        if (d.t !== w.S.tick + 1 || (d.e || []).some(e => e.k === 'law')) return void open();
        breathe((d.e || []).filter(e => e.k === 'act').map(e => ({ act: e.a })));
        if (d.h) {
          if (stateHash(w.S) !== d.h) { close(); note.textContent = 'This is the valley as it was a moment ago.'; return; }
          checked++; note.textContent = `Live. Your browser is working this valley out for itself, and has matched the host ${['', 'once', 'twice'][checked] || `${checked} times`} so far.`;
        } else if (!checked) note.textContent = 'Live. Your browser is working this valley out for itself, and checks it against the host every thirty seconds.';
      };
    } catch {
      if (mine !== turn) return;
      const { MOMENT, SAVED } = await import('./moor/moment.mjs'); if (mine !== turn) return;
      begin(structuredClone(MOMENT[slug].S)); note.textContent = `The live moor can’t be reached from here. This is ${MOMENT[slug].name} as it was on ${new Date(SAVED).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, running on in your browser.`;
      timer = setInterval(() => breathe([]), 1000);
    }
  }
  for (const t of tabs) t.addEventListener('click', () => { slug = t.dataset.reach; open(); });
  function frame(now) { if (!seen) return; requestAnimationFrame(frame); if (w.S && chart.f1) chart.draw(w, now); }
  let shut = 0;
  new IntersectionObserver(([e]) => {
    const was = seen; seen = e.isIntersecting; clearTimeout(shut);
    if (seen && !was) { requestAnimationFrame(frame); if (!es && !timer) open(); }
    if (!seen && was) shut = setTimeout(close, 4000); // nobody is looking, so stop asking the host
  }, { rootMargin: '200px' }).observe(root);
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); else if (seen) open(); });
}
