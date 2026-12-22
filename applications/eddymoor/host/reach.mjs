// One reach, kept: the engine, the clock, the log on disk, and whoever is listening.
//
// The reach's tick is wall time since its epoch, one a second. If the process sleeps, the
// reach lives through the missed time when it wakes, because the world does not need anyone
// watching to go on. Acts are applied at the next tick and only the ones that happened are
// written down, so the log is exactly the list of what changed the world.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createHash } from 'node:crypto';
import { begin, step, stateHash, genesisId } from '../engine/world.mjs';
import { digest } from '../engine/hash.mjs';
import { entryHash, sealText } from '../shared/chain.mjs';
import { newKey, exportKey, importKey, sign } from '../shared/did.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
export const SEAL = 300, HASH_EVERY = 30, RING = 1200;
/** The engine's own fingerprint: the laws this world runs on. */
export const LAWS = (() => {
  const dir = path.join(HERE, '../engine'), h = createHash('sha256');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.mjs')).sort()) h.update(f + '\n').update(fs.readFileSync(path.join(dir, f)));
  return h.digest('hex');
})();
// What is worth remembering after everyone present has gone home.
const TALE = new Set(['witnessed', 'foretold', 'averted', 'held', 'faded', 'soured', 'sweetened', 'unison', 'breaking', 'surge', 'arrived', 'crossed', 'inhabited', 'left', 'quickened', 'kept', 'law']);

const writeWhole = (file, text) => { fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file); };
const pause = () => new Promise(r => setImmediate(r));

export class Reach {
  constructor(dir, slug, g, id) {
    this.dir = dir; this.slug = slug; this.genesis = g; this.host = id; this.id = genesisId(g);
    this.queue = []; this.ring = []; this.listeners = new Set(); this.tale = []; this.words = new Map();
    this.head = this.id; this.seq = 0; this.lastSeal = null; this.lastN = new Map(); this.ready = false; this.notes = 0;
  }
  file(n) { return path.join(this.dir, n); }

  static async open(root, { slug, name, seed, past = 0 }) {
    const dir = path.join(root, slug);
    fs.mkdirSync(dir, { recursive: true });
    const kf = path.join(dir, 'host-key.json');
    if (!fs.existsSync(kf)) fs.writeFileSync(kf, JSON.stringify(await exportKey((await newKey(true)).key)), { mode: 0o600 });
    const id = await importKey(JSON.parse(fs.readFileSync(kf, 'utf8')));
    const gf = path.join(dir, 'genesis.json');
    if (!fs.existsSync(gf)) writeWhole(gf, JSON.stringify({ v: 1, name, seed, laws: LAWS, host: id.did, epoch: Date.now() - past * 1000 }));
    const R = new Reach(dir, slug, JSON.parse(fs.readFileSync(gf, 'utf8')), id);
    await R.restore();
    return R;
  }

  /** A line cut off by a crash was never acknowledged. Take it out, or the next one written would be joined to it. */
  mend(f) {
    if (!fs.existsSync(this.file(f))) return;
    const b = fs.readFileSync(this.file(f)), end = b.lastIndexOf(10) + 1;
    if (end < b.length) fs.truncateSync(this.file(f), end);
  }
  async restore() {
    this.mend('log.jsonl'); this.mend('tale.jsonl');
    const sf = this.file('snapshot.json');
    let laws = this.genesis.laws;
    if (fs.existsSync(sf)) {
      const s = JSON.parse(fs.readFileSync(sf, 'utf8'));
      this.S = s.S; this.seq = s.seq; this.head = s.head; laws = s.laws; this.lastSeal = s.seal; this.notes = s.notes || 0;
    } else this.S = begin(this.genesis);
    for (const l of this.lines('tale.jsonl')) this.tale.push(l);
    this.tale = this.tale.slice(-1500);
    if (this.tale.length) this.notes = Math.max(this.notes, this.tale.at(-1).n);
    if (fs.existsSync(this.file('words.json'))) this.words = new Map(JSON.parse(fs.readFileSync(this.file('words.json'), 'utf8')));
    // Everything logged after the snapshot happens again, at the ticks it happened.
    const later = [];
    if (fs.existsSync(this.file('log.jsonl'))) {
      for await (const line of readline.createInterface({ input: fs.createReadStream(this.file('log.jsonl')) })) {
        if (!line) continue;
        const e = JSON.parse(line);
        if (e.a?.n && String(e.a.did).startsWith('did:key:')) this.lastN.set(e.a.did, Math.max(e.a.n, this.lastN.get(e.a.did) || 0));
        if (e.seq >= this.seq) later.push(e);
      }
    }
    const last = later.at(-1);
    let i = 0;
    while (last && this.S.tick < last.t) {
      const now = [];
      while (i < later.length && later[i].t === this.S.tick + 1) now.push(later[i++]);
      this.remember(step(this.S, now.filter(e => e.k === 'act').map(e => ({ act: e.a }))));
      if (this.S.tick % 2000 === 0) await pause();
    }
    if (last) { this.seq = last.seq + 1; this.head = last.hash; this.lastSeal = later.filter(e => e.k === 'seal').at(-1) || this.lastSeal; }
    if (laws !== LAWS) {
      await this.seal('law');
      fs.writeFileSync(this.file('epoch-' + this.S.tick + '.json'), JSON.stringify(this.S));
    }
  }
  lines(f) {
    if (!fs.existsSync(this.file(f))) return [];
    return fs.readFileSync(this.file(f), 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  }
  append(e) {
    e.hash = entryHash(e);
    fs.appendFileSync(this.file('log.jsonl'), JSON.stringify(e) + '\n');
    this.head = e.hash; this.seq = e.seq + 1;
    return e;
  }
  async seal(k = 'seal') {
    const e = { seq: this.seq, t: this.S.tick, prev: this.head, k, h: stateHash(this.S), laws: LAWS, lost: this.S.lost };
    e.sig = await sign(this.host.key, sealText(e));
    this.append(e);
    if (k === 'seal') this.lastSeal = e;
    this.save();
    return e;
  }
  save() {
    writeWhole(this.file('snapshot.json'), JSON.stringify({ S: this.S, seq: this.seq, head: this.head, laws: LAWS, seal: this.lastSeal, notes: this.notes }));
    writeWhole(this.file('words.json'), JSON.stringify([...this.words]));
  }
  remember(fx) {
    const keep = fx.notes.filter(n => TALE.has(n.k) && n.n > this.notes);
    if (!keep.length) return;
    this.notes = keep.at(-1).n;
    this.tale.push(...keep);
    if (this.tale.length > 2000) this.tale = this.tale.slice(-1500);
    fs.appendFileSync(this.file('tale.jsonl'), keep.map(n => JSON.stringify(n)).join('\n') + '\n');
  }

  due() { return Math.floor((Date.now() - this.genesis.epoch) / 1000); }
  /** Live up to the present. Called several times a second; long gaps are lived in slices. */
  async advance() {
    if (this.busy) return;
    this.busy = true;
    try {
      const due = this.due();
      let n = 0;
      while (this.S.tick < due) {
        const last = this.S.tick + 1 === due, q = last ? this.queue.splice(0, 64) : [];
        const fx = step(this.S, q.map((x, i) => ({ seq: i, act: x.a })));
        const e = [], x = {};
        fx.done.forEach((d, i) => {
          const o = q[i];
          if (d.why === null) {
            const entry = { seq: this.seq, t: this.S.tick, prev: this.head, k: 'act', a: o.a };
            if (o.sig) entry.sig = o.sig;
            if (o.env) entry.env = o.env;
            e.push(this.append(entry));
            if (o.text) { this.words.set(o.a.h, { text: o.text, t: this.S.tick, by: o.a.did, to: o.a.to, k: o.a.k }); if (o.a.k === 'tell') x[o.a.h] = o.text; }
          }
          o.done({ why: d.why, t: this.S.tick });
        });
        while (this.words.size > 400) this.words.delete(this.words.keys().next().value);
        this.remember(fx);
        const msg = { t: this.S.tick };
        if (this.S.tick % HASH_EVERY === 0) msg.h = stateHash(this.S);
        if (this.S.tick % SEAL === 0 && due - this.S.tick < SEAL) e.push(await this.seal());
        if (e.length) msg.e = e;
        if (Object.keys(x).length) msg.x = x;
        this.ring.push(msg);
        if (this.ring.length > RING) this.ring.splice(0, 200);
        if (last) for (const l of this.listeners) l.tell(msg);
        if (++n % 400 === 0) await pause();
      }
      if (n > 5) for (const l of this.listeners) l.lost();
      this.ready = true;
    } finally { this.busy = false; }
  }
  /** Resolves once the act has been tried, at the next tick. */
  submit(a, extra = {}) {
    return new Promise(done => {
      if (this.queue.length > 400) return done({ why: 'The moor is crowded just now. Try again in a moment.' });
      this.queue.push({ a, ...extra, done });
    });
  }
  /** Everything a viewer needs to run this world itself from here on. */
  now() {
    if (this.cache?.t !== this.S.tick) this.cache = { t: this.S.tick, text: JSON.stringify({ reach: this.about(), tick: this.S.tick, head: this.head, hash: stateHash(this.S), S: this.S, told: Object.fromEntries([...this.words].filter(([, w]) => w.k === 'tell').map(([h, w]) => [h, w.text])) }) };
    return this.cache.text;
  }
  about() {
    return { slug: this.slug, id: this.id, name: this.genesis.name, seed: this.genesis.seed, host: this.host.did, laws: LAWS, epoch: this.genesis.epoch, tick: this.S.tick, beings: this.S.beings.length, stills: Object.values(this.S.stills).filter(s => s.here).length, minds: this.S.beings.filter(b => b.by).length, unison: !!this.S.unison, brink: this.S.brink };
  }
  /** What was said to a being. Only the mind living there is ever shown it. */
  heardBy(b) { return b.heard.map(([did, h, t]) => ({ did, t, text: this.words.get(h)?.text })).filter(x => x.text); }
}
export const passportId = p => digest({ ...p, sig: undefined }).slice(0, 24);
