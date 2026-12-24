// The live valleys. The host sends what people and minds do; the engine in this page does the living, and
// its state is checked against the host's hash every thirty breaths. If the host goes quiet the valley runs
// on from the last breath heard, or from a saved moment if none was, and the page says so.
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
  let slug = tabs[0].dataset.reach, seen = false, es = null, timer = 0, quiet = 0, again = 0, turn = 0, checked = 0, live = false, held = {}, seenPlace = 0;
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
  function close() { turn++; es?.close(); es = null; clearInterval(timer); timer = 0; clearTimeout(quiet); clearTimeout(again); }
  /** Carry on without the host, saying so, and look for it again in a minute. */
  function runOn(why) {
    es?.close(); es = null; clearTimeout(quiet); live = false; note.textContent = why; tell(); clearInterval(timer); timer = setInterval(() => breathe([]), 1000);
    clearTimeout(again); again = setTimeout(() => { if (seen) open(); }, 60000);
  }

  async function open() {
    close(); const mine = turn, title = tabs.find(t => t.dataset.reach === slug).textContent, cut = `The live moor can’t be reached just now. This is ${title} running on in your browser from the last moment it was heard.`; live = false; checked = 0; if (held.slug !== slug) note.textContent = 'Finding the valley.';
    for (const t of tabs) t.setAttribute('aria-pressed', t.dataset.reach === slug);
    enter.href = `${HOST}/#reach=${slug}`; enter.textContent = `Step into ${title}`;
    try {
      const a = await fetch(`${HOST}/r/${slug}/now`, { signal: AbortSignal.timeout?.(8000) }), r = await a.json(); if (mine !== turn) return;
      // A host on other laws than this page's copy would drift from it, so its valley is shown and not run.
      const same = stateHash(r.S) === r.hash; live = true; held = {}; begin(r.S); note.textContent = 'This is the valley as it was when this part of the page opened.';
      if (!same) return;
      held = { slug, why: cut }; // what the map is showing, and what to say of it if the host goes quiet
      const say = () => { note.textContent = `Live. Your browser is working this valley out for itself, and ${checked ? `has matched the host ${['', 'once', 'twice'][checked] || `${checked} times`} so far` : 'checks it against the host every thirty seconds'}.`; };
      say();
      // A breath comes every second. Fifteen seconds without one means the line is down, whether or not the browser has noticed.
      const listen = () => { clearTimeout(quiet); quiet = setTimeout(() => { if (mine === turn) runOn(cut); }, 15000); };
      listen();
      const laws = r.reach.laws.slice(0, 12);
      es = new EventSource(`${HOST}/r/${slug}/live?from=${r.tick}&laws=${laws}`);
      es.onerror = () => { if (mine === turn && es) note.textContent = 'Lost touch with the moor. Trying again.'; };
      es.addEventListener('lost', () => { if (mine === turn) { close(); setTimeout(() => { if (seen && mine + 1 === turn) open(); }, 3000); } });
      es.onmessage = m => {
        if (mine !== turn) return; listen(); const d = JSON.parse(m.data); if (d.t <= w.S.tick) return;
        if (d.t !== w.S.tick + 1 || (d.e || []).some(e => e.k === 'law')) return void open();
        breathe((d.e || []).filter(e => e.k === 'act').map(e => ({ act: e.a })));
        if (d.h) {
          if (stateHash(w.S) !== d.h) { close(); note.textContent = 'Your browser and the host no longer agree about this valley, so this copy has stopped.'; return; }
          checked++;
        }
        say();
      };
    } catch {
      if (mine !== turn) return;
      if (held.slug === slug) return runOn(held.why);
      const { MOMENT, SAVED } = await import('./moor/moment.mjs'); if (mine !== turn) return;
      held = { slug, why: `The live moor can’t be reached from here. This is ${title} as it was on ${new Date(SAVED).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, running on in your browser.` };
      begin(structuredClone(MOMENT[slug].S)); runOn(held.why);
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
