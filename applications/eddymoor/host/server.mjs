// One small server for any number of reaches. Anyone can run it; see README.md.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Reach, passportId, LAWS } from './reach.mjs';

const say = (...a) => process.stdout.write(a.join(' ') + '\n');
import { openEnvelope } from './ethr.mjs';
import { sense, openTo, freeBeings, placeState, mended } from './sense.mjs';
import { card } from './card.mjs';
import * as ttl from './turtle.mjs';
import { ACTIONS, NS, byVerb } from '../affordances.mjs';
import { actText } from '../shared/chain.mjs';
import { IS_DID, sign, verify } from '../shared/did.mjs';
import { isName } from '../shared/names.mjs';
import { canon, digest } from '../engine/hash.mjs';
import { STILL_ACTS, fending, nearPlace } from '../engine/world.mjs';
import { makeLand } from '../engine/land.mjs';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const UNDER = LAWS.slice(0, 12);
const text = (n, max) => typeof n === 'string' && n.length <= max;
const int = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
// What each act of a Still must look like. An act with anything else in it is refused, so
// what is in the log is exactly what the person's key signed.
const id = v => text(v, 12) && /^[bm]\d+$/.test(v);
const FORM = {
  walk: { x: v => int(v, 0, 63), y: v => int(v, 0, 39) }, stay: {}, ground: {}, gather: {}, gone: {},
  witness: { of: id }, gift: { to: id, g: v => int(v, 0, 9) },
  teach: { to: id, word: v => text(v, 14) && /^[a-z]+$/.test(v), m: v => int(v, 0, 5) },
  beat: { period: v => typeof v === 'number' && v >= 2 && v <= 8, steady: v => int(v, 0, 100) },
  foretell: { p: v => int(v, 0, 8), q: v => int(v, 1, 99) },
  brew: { things: v => Array.isArray(v) && v.length <= 5 && v.every(x => int(x, 0, 9)) }, pour: { i: v => int(v, 0, 5) },
  say: { to: id, h: v => text(v, 24) && /^[0-9a-f]{24}$/.test(v) }, cross: { to: v => text(v, 40) },
  arrive: { name: isName },
};
if (STILL_ACTS.some(k => !FORM[k])) throw new Error('an act has no form');

/** Words people and minds put into the world: short, plain, and pointing nowhere else. */
export function plain(s, max = 240) {
  const t = String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return { why: 'Say something first.' };
  if (t.length > max) return { why: `Keep it under ${max} characters.` };
  if (/https?:|www\.|\b[\w.-]+@[\w-]+\.\w|\b[\w-]+\.(com|net|org|io|gg|co|xyz|info|ru|cn|app|dev|link|me|tv)\b|(\+?\d[\s().-]*){9,}/i.test(t)) return { why: 'No links, addresses or phone numbers on the moor.' };
  return { text: t };
}

export async function serve({ data, port = 0, reaches, peers = [], origin = '', trustProxy = false, clock = 200 }) {
  fs.mkdirSync(data, { recursive: true });
  const saltFile = path.join(data, 'salt');
  if (!fs.existsSync(saltFile)) fs.writeFileSync(saltFile, randomBytes(32).toString('hex'), { mode: 0o600 });
  const salt = fs.readFileSync(saltFile, 'utf8');
  const all = [];
  const peerFile = path.join(data, 'peers.json'), known = new Map(fs.existsSync(peerFile) ? JSON.parse(fs.readFileSync(peerFile, 'utf8')) : []);
  const spent = new Map(), buckets = new Map();
  const find = slug => all.find(r => r.slug === slug);

  function allow(key, per, burst) {
    const now = Date.now(), b = buckets.get(key) || { n: burst, at: now };
    b.n = Math.min(burst, b.n + (now - b.at) / 1000 * per); b.at = now;
    if (buckets.size > 20000) for (const [k, v] of buckets) if (now - v.at > 600000) buckets.delete(k);
    buckets.set(key, b);
    if (b.n < 1) return false;
    b.n--; return true;
  }
  const ipOf = req => createHash('sha256').update(salt + ((trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress)).digest('hex').slice(0, 16);
  const mindOf = (R, agent) => 'mind:' + createHmac('sha256', salt).update(R.id + '|' + agent).digest('hex').slice(0, 24);

  // ── a Still's act ──
  async function stillAct(R, req, post) {
    const { act: a, sig, text: words, passport } = post || {};
    const bad = why => ({ code: 400, why });
    if (!a || typeof a !== 'object' || typeof sig !== 'string' || !Object.hasOwn(FORM, a.k)) return bad('There is no such act.');
    const form = FORM[a.k], extra = a.k === 'arrive' && a.words !== undefined ? ['words', 'from'] : [];
    const want = ['did', 'k', 'n', 'w', ...Object.keys(form), ...extra].sort();
    if (Object.keys(a).sort().join() !== want.join()) return bad('That act is not in the form this reach takes.');
    if (a.w !== R.id) return bad('That was signed for another reach.');
    if (!IS_DID.test(a.did)) return bad('That is not a name this reach can check.');
    for (const k in form) if (!form[k](a[k])) return bad('That act is not in the form this reach takes: ' + k + '.');
    if (!int(a.n, 1, 9e15) || Math.abs(Date.now() - a.n) > 120000) return bad('Your clock and the moor\'s are more than two minutes apart. Check the time on this device.');
    if (a.n <= (R.lastN.get(a.did) || 0)) return bad('That act has been sent before.');
    if (!allow('did:' + a.did, 2, 12)) return { code: 429, why: 'Slower. The moor takes about two things a second from one person.' };
    if (!R.S.stills[a.did] && !allow('new:' + ipOf(req), 1 / 60, 40)) return { code: 429, why: 'Too many newcomers from one place. Try again in a minute.' };
    if (!(await verify(a.did, actText(a), sig))) return { code: 403, why: 'That signature does not match.' };
    let said;
    if (a.k === 'say') {
      const p = plain(words);
      if (p.why) return bad(p.why);
      if (digest(p.text).slice(0, 24) !== a.h) return bad('The words do not match what was signed.');
      said = p.text;
    }
    let spend = null;
    if (extra.length) {
      const why = await checkPassport(R, a, passport);
      if (why) return bad(why);
      spend = passportId(passport);
      if (spent.has(spend)) return bad('That passport has been used.');
      spent.set(spend, Date.now());
      for (const [k, t] of spent) if (Date.now() - t > 3600000) spent.delete(k);
    }
    R.lastN.set(a.did, a.n);
    if (R.lastN.size > 5000) for (const k of R.lastN.keys()) if (!R.S.stills[k]) R.lastN.delete(k);
    const r = await R.submit(a, { sig, text: said });
    if (r.why && spend) spent.delete(spend);
    const out = { code: r.why ? 409 : 200, why: r.why, t: r.t };
    if (!r.why && a.k === 'cross') out.passport = await passportFor(R, a);
    return out;
  }
  /** Signed by the reach you leave: these are words you really heard there. */
  async function passportFor(R, a) {
    const s = R.S.stills[a.did];
    const best = s.words.slice().sort((x, y) => y[2] - x[2]).slice(0, 24).map(w => [w[0], w[1], 1, w[3], 0, w[5]]);
    const p = { v: 1, from: R.id, fromName: R.genesis.name, host: R.host.did, to: a.to, name: s.name, words: best, exp: Date.now() + 600000 };
    p.sig = await sign(R.host.key, canon(p));
    return p;
  }
  async function checkPassport(R, a, p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.words)) return 'That passport cannot be read.';
    const { sig, ...rest } = p, peer = all.find(r => r.id === p.from) || known.get(p.from);
    const host = peer?.host?.did || peer?.host;
    if (!host || host !== p.host) return 'That passport comes from a reach this one does not know.';
    if (p.to !== R.id || !(p.exp > Date.now())) return 'That passport is out of date, or was for another reach.';
    if (canon(p.words) !== canon(a.words) || a.from !== p.fromName) return 'That passport does not match what you carry.';
    if (p.words.length > 24 || !p.words.every(w => Array.isArray(w) && w.length === 6 && text(w[0], 14) && /^[a-z]+$/.test(w[0]) && int(w[1], 0, 5) && text(w[3], 24) && text(w[5], 16))) return 'That passport cannot be read.';
    return (await verify(host, canon(rest), sig)) ? null : 'That passport was not signed by the reach it names.';
  }

  // ── a mind's act, through the door ──
  async function mindAct(R, verb, post, base) {
    const A = byVerb(verb);
    if (!A) return { code: 404, happened: 'There is no such act here.', acts: ACTIONS.map(a => a.verb) };
    let o; try { o = openEnvelope(post); } catch (e) { return { code: 401, happened: e.message }; }
    if (o.body.world !== R.slug || o.body.action !== verb) return { code: 400, happened: `Sign world "${R.slug}" and action "${verb}" inside the payload, so it can be used for nothing else.` };
    if (spent.has(o.env)) return { code: 409, happened: 'That envelope has been used.' };
    const did = mindOf(R, o.agent);
    if (!allow(did, 0.5, 20)) return { code: 429, happened: 'Slower. The world moves one breath a second.' };
    const a = { did, k: A.act };
    for (const x of A.args) {
      let v = o.body[x.name];
      if (v === undefined || v === null || v === '') { if (x.required) return { code: 400, happened: `${x.name} is needed. ${x.does}` }; continue; }
      if (x.type === 'integer') { v = Number(v); if (!int(v, x.min, x.max)) return { code: 400, happened: `${x.name} is a whole number from ${x.min} to ${x.max}.` }; }
      else if (!text(v, 400)) return { code: 400, happened: `${x.name} should be text.` };
      if (x.oneOf && !x.oneOf.includes(v)) return { code: 400, happened: `${x.name} is one of ${x.oneOf.join(', ')}.` };
      a[x.key] = v;
    }
    let said, why = null;
    if (verb === 'tell') { const p = plain(a.text); if (p.why) return { code: 400, happened: p.why }; said = p.text; delete a.text; a.h = digest(said).slice(0, 24); }
    if (verb === 'cast' && a.word) { a.word = a.word.toLowerCase().replace(/[^a-z]/g, '').slice(0, 14); if (a.word.length < 2) return { code: 400, happened: 'That is not a word anyone could say.' }; }
    if (verb === 'move' && a.p === undefined && (a.x === undefined || a.y === undefined)) return { code: 400, happened: 'Give a place by its number, or both x and y.' };
    const land = makeLand(R.S.seed), was = R.S.beings.find(x => x.by === did), at = was ? nearPlace(land, was, 5) : -1, before = at >= 0 ? placeState(R.S.places[at]) : null, strayed = was && fending(R.S, land, was);
    if (A.act) { spent.set(o.env, Date.now()); why = (await R.submit(a, { env: o.env, sig: o.sig, text: said })).why; }
    const b = R.S.beings.find(x => x.by === did);
    let happened = why || null;
    if (!why && verb === 'cast' && b?.said) {
      const m = ['kindle', 'hush', 'call', 'mend', 'root', 'loosen'];
      happened = b.said[1] === b.said[2] ? `You said "${b.said[0]}", and it was taken as you meant it: ${m[b.said[1]]}.` : `You said "${b.said[0]}", meaning ${m[b.said[1]]}. They took it to mean ${m[b.said[2]]}, and that is what happened.`;
      if (b.said[2] === 3) happened += mended(R.S, land, at, before);
    }
    happened ||= { look: b ? (strayed ? `You were quiet, and ${b.name} was not being fed, so it is looking for food by itself. Your next act has it back.` : 'You look about you.') : 'You are nobody yet. These are the beings with room for a mind.', inhabit: b && `You are living in ${b.name}, a ${b.kind}.`, move: `You set off.`, tell: 'You said it.', ask: 'What you need can be seen now.', leave: 'You are gone from it. It goes on by instinct.' }[verb] || 'Done.';
    const url = `${base}/door/${R.slug}`, senses = b ? sense(R, b) : null, next = openTo(R, b);
    return {
      code: why ? 409 : 200, '@context': { em: NS, happened: 'em:happened' }, '@type': 'em:Answer', happened, done: !why,
      ...(b ? { senses } : { beings: freeBeings(R.S) }),
      next: next.map(n => ({ because: n.because, descriptor_url: url + '/api', action_iri: NS + byVerb(n.action).cls, payload: { world: R.slug, action: n.action, ...n.args }, sign_payload: true })),
      everyAct: url,
      // The same answer as a card, for the person this mind plays for. A mind need not read it.
      view: card(R, b, senses, happened, next, url),
    };
  }

  // ── sending ──
  const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttl': 'text/turtle; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
  const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'strict-transport-security': 'max-age=31536000' };
  const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  function send(req, res, code, type, body, more = {}) {
    let b = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const h = { 'content-type': type, 'cache-control': 'no-cache', 'access-control-allow-origin': '*', vary: 'accept-encoding', ...SAFE, ...more };
    if (b.length > 1200 && !/woff2|png/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { b = zlib.gzipSync(b, { level: 5 }); h['content-encoding'] = 'gzip'; }
    res.writeHead(code, { ...h, 'content-length': b.length });
    res.end(req.method === 'HEAD' ? undefined : b);
  }
  const json = (req, res, code, o) => send(req, res, code, 'application/json; charset=utf-8', JSON.stringify(o));
  const files = new Map();
  function file(req, res, rel) {
    const full = path.normalize(path.join(ROOT, rel));
    if (!full.startsWith(ROOT + path.sep)) return json(req, res, 404, { why: 'Nothing here.' });
    let f = files.get(full);
    if (!f || process.env.DEV) {
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return json(req, res, 404, { why: 'Nothing here.' });
      const b = fs.readFileSync(full);
      f = { b, tag: '"' + createHash('sha256').update(b).digest('hex').slice(0, 20) + '"' }; files.set(full, f);
    }
    if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, { etag: f.tag, ...SAFE }); return res.end(); }
    const ext = path.extname(full);
    send(req, res, 200, TYPES[ext] || 'application/octet-stream', f.b, { etag: f.tag, ...(ext === '.html' ? { 'content-security-policy': CSP } : {}), ...(ext === '.woff2' ? { 'cache-control': 'public, max-age=31536000, immutable' } : {}) });
  }
  const read = req => new Promise((ok, no) => {
    let n = 0; const c = [];
    req.on('data', d => { n += d.length; if (n > 16384) { no(new Error('too long')); req.destroy(); } else c.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c).toString('utf8'))); } catch { no(new Error('not JSON')); } });
    req.on('error', no);
  });

  function live(R, req, res, q) {
    if (R.listeners.size >= 600) return json(req, res, 503, { why: 'The reach is full of watchers.' });
    // A breath's id carries the laws it was lived under. A page coming back under others must be told, or it goes on with the old engine.
    const back = req.headers['last-event-id'], [at, laws] = back ? String(back).split('.') : [q.get('from'), q.get('laws') || UNDER];
    const from = Number(at) || R.S.tick, oldest = R.ring[0]?.t ?? Infinity;
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', 'access-control-allow-origin': '*', ...SAFE });
    const as = IS_DID.test(q.get('as') || '') ? q.get('as') : null;
    const L = {
      as,
      tell: m => { if (res.writableLength > 2e6) return res.destroy(); res.write(`id: ${m.t}.${UNDER}\ndata: ${JSON.stringify(m)}\n\n`); },
      lost: () => { res.write('event: lost\ndata: {}\n\n'); },
    };
    // Too far behind to be caught up from memory: fetch the whole world again.
    if (laws !== UNDER || (from < R.S.tick && from + 1 < oldest)) L.lost();
    else for (const m of R.ring) if (m.t > from) L.tell(m);
    R.listeners.add(L);
    req.on('close', () => R.listeners.delete(L));
  }
  const reachList = base => ({
    '@context': { em: NS }, laws: LAWS, reaches: all.map(r => ({ ...r.about(), url: `${base}/r/${r.slug}`, door: `${base}/door/${r.slug}` })),
    peers: [...known.values()],
  });

  async function route(req, res) {
    const base = origin || `http://${req.headers.host}`, u = new URL(req.url, base), p = decodeURIComponent(u.pathname), seg = p.split('/').filter(Boolean);
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' }); return res.end(); }
    const get = req.method === 'GET' || req.method === 'HEAD';
    if (!get && req.method !== 'POST') return json(req, res, 405, { why: 'GET or POST.' });
    if (get) {
      if (p === '/') return file(req, res, 'client/index.html');
      if (p === '/health') return json(req, res, all.length && all.every(r => r.ready) ? 200 : 503, { ok: all.every(r => r.ready), laws: LAWS, reaches: all.map(r => ({ slug: r.slug, tick: r.S.tick, behind: r.due() - r.S.tick })) });
      if (p === '/reaches') return json(req, res, 200, reachList(base));
      if (p === '/robots.txt') return send(req, res, 200, 'text/plain', 'User-agent: *\nAllow: /\n');
      if (p === '/ns') return file(req, res, 'ontology/em.ttl');
      if (['client', 'engine', 'shared'].includes(seg[0]) && seg.length <= 3) return file(req, res, seg.join('/'));
      if (p === '/door' || p === '/interego') return send(req, res, 200, 'text/markdown; charset=utf-8', ttl.door(all[0], base, all));
    }
    const R = find(seg[1]);
    if (R && !R.ready) return json(req, res, 503, { why: 'The reach is waking up. Give it a moment.' });
    if (seg[0] === 'door' && R) {
      if (get && !seg[2]) return send(req, res, 200, 'text/markdown; charset=utf-8', ttl.door(R, base, all));
      if (get && seg[2] === 'api') return send(req, res, 200, 'text/turtle; charset=utf-8', ttl.api(R, base));
      if (!get && seg[2]) { const { code, ...o } = await mindAct(R, seg[2], await read(req), base); return json(req, res, code, o.view ? o : { ...o, message: o.happened }); }
      return json(req, res, 404, { why: 'POST a signed Interego envelope to an act.', acts: ACTIONS.map(a => `${base}/door/${R.slug}/${a.verb}`), authority: `${base}/door/${R.slug}/api` });
    }
    if (seg[0] === 'r' && R) {
      const what = seg.slice(2).join('/');
      if (!get) {
        if (what !== 'act') return json(req, res, 404, { why: 'Nothing here.' });
        const { code, ...o } = await stillAct(R, req, await read(req)); return json(req, res, code, o);
      }
      if (what === '') return json(req, res, 200, { ...R.about(), door: `${base}/door/${R.slug}`, log: `${base}/r/${R.slug}/log` });
      if (what === 'now') return send(req, res, 200, 'application/json; charset=utf-8', R.now());
      if (what === 'live') return live(R, req, res, u.searchParams);
      if (what === 'genesis') return json(req, res, 200, R.genesis);
      if (what === 'seal') return json(req, res, 200, R.lastSeal || {});
      if (what === 'tale') { const since = Number(u.searchParams.get('since')) || 0; return json(req, res, 200, R.tale.filter(n => n.t > since).slice(-200)); }
      if (what === 'log' || /^epoch-\d+\.json$/.test(what)) {
        const f = what === 'log' ? R.file('log.jsonl') : R.file(what);
        if (!fs.existsSync(f)) return what === 'log' ? send(req, res, 200, 'application/jsonl', '') : json(req, res, 404, { why: 'Nothing here.' });
        if (!allow('log:' + ipOf(req), 1 / 10, 6)) return json(req, res, 429, { why: 'The log is long. Try again in a moment.' });
        res.writeHead(200, { 'content-type': 'application/jsonl; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-cache', ...SAFE });
        return fs.createReadStream(f, { end: Math.max(0, fs.statSync(f).size - 1) }).pipe(res);
      }
      if (what === '.well-known/context-graphs') return send(req, res, 200, 'text/turtle; charset=utf-8', ttl.manifest(R, base));
      if (what === 'about.ttl') return send(req, res, 200, 'text/turtle; charset=utf-8', ttl.reachDoc(R, base));
      const m = what.match(/^marvels\/(m\d+)\.ttl$/) && R.S.marvels.find(x => x.id === seg[3].slice(0, -4));
      if (m) return send(req, res, 200, 'text/turtle; charset=utf-8', ttl.marvelDoc(R, base, m));
    }
    return json(req, res, 404, { why: 'Nothing here.' });
  }
  const server = http.createServer((req, res) => {
    route(req, res).catch(e => { if (!res.headersSent) json(req, res, /JSON|too long|URI/.test(e.message) ? 400 : 500, { why: /JSON|too long|URI/.test(e.message) ? 'That could not be read.' : 'Something went wrong here.' }); else res.destroy(); if (!/JSON|too long|URI|aborted/.test(e.message)) say(e.stack); });
  });
  server.keepAliveTimeout = 75000;
  await new Promise(ok => server.listen(port, ok));

  for (const c of reaches) all.push(await Reach.open(data, c));
  // Each reach lives on its own clock. One that has slept catches up without holding up the rest.
  const tick = setInterval(() => { for (const R of all) R.advance().catch(e => say(R.slug, e.stack)); }, clock);

  // The river: what a reach loses to its water arrives downstream as a tide.
  const flowed = new Map();
  const river = setInterval(async () => {
    for (const c of reaches) {
      const R = find(c.slug); if (!c.upstream || !R.ready) continue;
      try {
        const up = find(c.upstream), seal = up ? up.lastSeal : await (await fetch(c.upstream + '/seal', { signal: AbortSignal.timeout(8000) })).json();
        if (!seal?.h) continue;
        const was = flowed.get(c.slug); flowed.set(c.slug, seal);
        if (was && seal.t > was.t && seal.lost > was.lost) await R.submit({ k: 'tide', n: Math.min(300, Math.round((seal.lost - was.lost) / 8)), from: up ? up.id : c.upstream, seal: seal.h.slice(0, 16) });
      } catch { /* upstream is quiet; so is the river */ }
    }
  }, 30000);
  // People whose window has closed are not left standing on the moor.
  const sweep = setInterval(() => {
    for (const R of all) {
      if (!R.ready) continue;
      const on = new Set([...R.listeners].map(l => l.as));
      for (const s of Object.values(R.S.stills)) if (s.here && !on.has(s.did) && R.S.tick - s.last > 120) R.submit({ k: 'gone', did: s.did });
    }
  }, 20000);
  // Other hosts' reaches. A reach's key is remembered the first time it is seen, and a different one later is refused.
  async function meet() {
    for (const url of peers) try {
      const d = await (await fetch(url + '/reaches', { signal: AbortSignal.timeout(8000) })).json();
      for (const r of (d.reaches || []).slice(0, 30)) {
        if (!text(r.id, 16) || !IS_DID.test(r.host) || find(r.slug)?.id === r.id) continue;
        const k = known.get(r.id);
        if (k && k.host !== r.host) { say('peer reach', r.id, 'now claims another key; keeping the first'); continue; }
        known.set(r.id, { id: r.id, slug: String(r.slug).slice(0, 40), name: String(r.name).slice(0, 40), host: r.host, origin: url, laws: String(r.laws).slice(0, 64) });
      }
      fs.writeFileSync(peerFile, JSON.stringify([...known]));
    } catch { /* not home */ }
  }
  meet(); const meeting = setInterval(meet, 600000);
  return {
    server, all, port: server.address().port, known, meet,
    async close() { for (const t of [tick, river, sweep, meeting]) clearInterval(t); server.closeAllConnections(); await new Promise(r => server.close(r)); for (const R of all) if (R.ready) { while (R.busy) await new Promise(r => setTimeout(r, 5)); R.save(); } },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const E = process.env, conf = JSON.parse(fs.readFileSync(E.REACHES || path.join(ROOT, 'reaches.json'), 'utf8'));
  const origin = (E.ORIGIN || (E.RAILWAY_PUBLIC_DOMAIN ? 'https://' + E.RAILWAY_PUBLIC_DOMAIN : '')).replace(/\/$/, '');
  const s = await serve({ data: E.DATA || E.RAILWAY_VOLUME_MOUNT_PATH || path.join(ROOT, 'data'), port: Number(E.PORT) || 6240, reaches: conf, origin, trustProxy: !!(E.TRUST_PROXY || E.RAILWAY_PUBLIC_DOMAIN), peers: (E.PEERS || '').split(',').map(x => x.trim().replace(/\/$/, '')).filter(Boolean) });
  say('Eddymoor on ' + (origin || 'http://localhost:' + s.port) + '  laws ' + LAWS.slice(0, 12));
  const stop = async () => { await s.close(); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
