// The world as this browser holds it. The host sends the log; the engine here does the living.

import { step, act, stateHash, L } from '../engine/world.mjs';
import { makeLand } from '../engine/land.mjs';
import { actText, checkEntry } from '../shared/chain.mjs';
import { digest } from '../engine/hash.mjs';
import { newKey, sign } from '../shared/did.mjs';

// ── who you are: a key this browser made and cannot give away ──
const db = () => new Promise((ok, no) => { const q = indexedDB.open('eddymoor', 1); q.onupgradeneeded = () => q.result.createObjectStore('me'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const dbGet = async k => { const d = await db(); return new Promise((ok, no) => { const q = d.transaction('me').objectStore('me').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
const dbPut = async (k, v) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('me', 'readwrite'); t.objectStore('me').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); };
export async function whoAmI() {
  try { const old = await dbGet('key'); if (old) return old; const k = await newKey(false); await dbPut('key', k); return k; }
  catch { return newKey(false); } // private windows may keep nothing; you are someone new next time
}

export class World {
  constructor(me) { this.me = me; this.S = null; this.checked = 0; this.wrong = null; this.told = {}; this.on = {}; this.n = 0; this.fx = null; }
  emit(k, v) { this.on[k]?.(v); }
  get you() { return this.S?.stills[this.me.did]; }
  get land() { return makeLand(this.S.seed); }

  async open(slug) {
    this.slug = slug; this.es?.close(); this.opening = (this.opening || 0) + 1;
    const mine = this.opening;
    let r;
    for (let wait = 800; ; wait = Math.min(8000, wait * 1.6)) {
      try { const a = await fetch(`/r/${slug}/now`); if (a.ok) { r = await a.json(); break; } } catch { /* offline: keep trying */ }
      this.emit('link', 'waiting');
      await new Promise(ok => setTimeout(ok, wait));
      if (mine !== this.opening) return;
    }
    if (mine !== this.opening) return;
    if (this.laws && this.laws !== r.reach.laws) return location.reload(); // the laws changed: this page's engine is the old one
    this.laws = r.reach.laws; this.about = r.reach; this.S = r.S; this.head = r.head; this.told = r.told; this.at = performance.now();
    this.start = r.tick; this.checked = 0; this.wrong = null;
    // The state you were handed must hash to what the host says it does.
    if (stateHash(this.S) !== r.hash) this.wrong = 'The host sent a world that does not match its own hash.';
    const es = this.es = new EventSource(`/r/${slug}/live?from=${r.tick}&laws=${r.reach.laws.slice(0, 12)}&as=${encodeURIComponent(this.me.did)}`);
    this.line = Promise.resolve();
    es.onopen = () => this.emit('link', 'live');
    es.onerror = () => this.emit('link', 'waiting');
    es.addEventListener('lost', () => { if (mine === this.opening) this.open(slug); });
    es.onmessage = m => { const d = JSON.parse(m.data); this.line = this.line.then(() => (mine === this.opening ? this.take(d) : null)).catch(() => { if (mine === this.opening) this.open(slug); }); };
    this.emit('open', r);
  }
  async take(m) {
    if (m.t <= this.S.tick) return;
    if (m.t !== this.S.tick + 1) return this.open(this.slug); // a breath was missed
    const acts = [];
    for (const e of m.e || []) {
      const why = await checkEntry(e, this.head, this.about.host);
      if (why) this.wrong = why;
      this.head = e.hash;
      if (e.k === 'law') return this.open(this.slug);
      if (e.k === 'act') acts.push({ act: e.a });
    }
    if (m.x) Object.assign(this.told, m.x);
    this.fx = step(this.S, acts); this.at = performance.now();
    if (m.h) { if (stateHash(this.S) === m.h) this.checked = this.S.tick; else this.wrong = `At breath ${m.t} the host's world and yours came out different.`; }
    this.emit('tick', this.fx);
  }
  /** Why an act would fail now, or null. Tried on a copy of the world. */
  would(a) { return act(structuredClone(this.S), this.land, { ...a, did: this.me.did }); }
  async act(a, more = {}) {
    if (!this.S) return 'Still arriving.';
    if (a.k !== 'arrive') { const why = this.would(a); if (why) return why; }
    this.n = Math.max(Date.now(), this.n + 1);
    const full = { ...a, did: this.me.did, w: this.about.id, n: this.n };
    try {
      const r = await fetch(`/r/${this.slug}/act`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ act: full, sig: await sign(this.me.key, actText(full)), ...more }) });
      const o = await r.json();
      if (o.passport) this.passport = o.passport;
      return o.why || null;
    } catch { return 'The moor did not hear that. Check your connection.'; }
  }
  say(to, text) { const t = text.normalize('NFC').replace(/\s+/g, ' ').trim(); return this.act({ k: 'say', to, h: digest(t).slice(0, 24) }, { text: t }); }
}
export { L };
