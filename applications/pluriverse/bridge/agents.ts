/** Who is calling the bridge, and what each of them has. Every agent has a key, worlds, runs and a name of its own, kept in a folder, so that two of them are two voices and a stopped bridge loses nothing. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Express, Response } from 'express';
import type { AffordanceHandler } from '../../_shared/vertical-bridge/index.js';
import { refuse } from '../../_shared/vertical-bridge/refusal.js';
import { pluriverseAffordances, signedAffordances } from '../affordances.js';
import { newKeys, plainly, readKeys, short, writeKeys } from '../src/bytes.js';
import { Pluriverse, Refusal } from '../src/engine.js';
import type { Channel } from '../src/fed.js';
import type { Keys, UniverseId } from '../src/types.js';
import { Company, loadWorlds, refused, sit, type Opens, type Road, type Stood } from './handlers.js';

const KEY = 'me.txt', WORLDS = 'universes.txt', STOOD = 'stood.json';
/** Agents held ready at once. Whoever has not been heard from for longest is put away, and is there again when they call. */
const LIVE = 16;
/** Without a word for so long, whoever went by a name is taken to have gone, and somebody may say that they are that one. Whoever has no name to come back by is waited for longer, since nobody else can say they are them. */
const GONE = 15 * 60_000, DAY = 24 * 60 * 60_000;
/** Signed requests are good for five minutes either side of their time. What is remembered longer than that cannot come again. */
const SPENT = 11 * 60_000;

// ── a folder ──

/** Lets one program at a time write in a folder. A lock older than any writing takes was left by one that stopped. */
function locked<T>(dir: string, fn: () => T): T {
  const lock = join(dir, '.lock'), wait = new Int32Array(new SharedArrayBuffer(4));
  for (let tries = 0; ; tries++) {
    try { mkdirSync(lock); break; } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      let age = 0; try { age = Date.now() - statSync(lock).mtimeMs; } catch { continue; }
      if (age > 10_000) rmSync(lock, { recursive: true, force: true }); else if (tries > 100) throw new Refusal('not-kept', 'Another program is writing in the same folder.', 'Try again in a moment.'); else Atomics.wait(wait, 0, 0, 20);
    }
  }
  try { return fn(); } finally { rmSync(lock, { recursive: true, force: true }); }
}
/** Does something to a folder. Where that cannot be done, whoever named the folder is told so, and why. */
function usable<T>(dir: string, fn: () => T): T {
  try { return fn(); } catch (e) {
    const { code, path } = e as NodeJS.ErrnoException; if (e instanceof Refusal || code === undefined || path === undefined) throw e;
    throw new Refusal('not-kept', code === 'EEXIST' || code === 'ENOTDIR' ? `Nothing can be kept in ${dir}: there is a file where a folder has to be.` : code === 'ENOSPC' ? `There is no room left to write in ${dir}.` : code === 'EISDIR' ? `${path} is a folder, and has to be a file.` : `This program may not write or read in ${dir} (${code}).`, 'Give a folder it may use as PLURIVERSE_HOME.');
  }
}
/** Whole or not at all: a program stopped while it writes leaves what was there. */
const write = (file: string, text: string): void => { const next = `${file}.new`; writeFileSync(next, text, { mode: 0o600 }); renameSync(next, file); };

/** One key, and whatever whoever has it has made or taken in. The folder is begun the first time there is something to put in it, or by whoever is about to. The worlds that come with the engine are not written down again. */
export class Shelf {
  private given = new Map<UniverseId, string>(); private last = ''; private seen = '';
  /** Where whoever this is left off in each world. It is theirs alone, and part of no universe. */
  readonly stood = new Map<UniverseId, Stood>();
  private stoodAt = new Map<UniverseId, string>();
  constructor(readonly dir: string) {}
  /**
   * `claim`: whoever comes first writes their key down before anything is signed with it. Without that, two programs that begin a folder at once would each sign with a key
   * of their own, and what the first one made would have a keeper whose key nobody has.
   */
  key(otherwise: () => Keys, claim = false): Keys {
    const f = join(this.dir, KEY), there = (): Keys | null => (existsSync(f) ? readKeys(readFileSync(f, 'utf8')) : null), had = there();
    if (had || !claim) return had ?? otherwise();
    return usable(this.dir, () => { mkdirSync(this.dir, { recursive: true, mode: 0o700 }); return locked(this.dir, () => { const now = there(); if (now) return now; const made = otherwise(); write(f, writeKeys(made)); return made; }); });
  }
  /** Called when the worlds that come with the engine are there, and nothing else is. */
  open(plv: Pluriverse): void {
    this.given = new Map([...plv.store.charters.keys()].map((u) => [u, plv.store.heads(u).join()]));
    this.read(plv); this.recall(); this.last = this.mark(plv);
  }
  /** Reads where they left off, but for the worlds they have been in since: another program may have written it. What cannot be read is as if it were not there, and they begin those worlds in their branch. */
  private recall(): void {
    let all: unknown; try { all = JSON.parse(readFileSync(join(this.dir, STOOD), 'utf8')); } catch { return; }
    if (!Array.isArray(all)) return;
    for (const x of all as readonly (readonly [UniverseId, Stood])[]) {
      if (!Array.isArray(x) || typeof x[0] !== 'string' || typeof x[1]?.u !== 'string' || !Array.isArray(x[1].been) || typeof x[1].on?.place !== 'string' || typeof x[1].on.as !== 'string' || !Number.isSafeInteger(x[1].on.clock) || !Array.isArray(x[1].on.cast)) continue;
      const mine = this.stood.get(x[0]); if (mine === undefined || JSON.stringify(mine) === this.stoodAt.get(x[0])) { this.stood.set(x[0], x[1]); this.stoodAt.set(x[0], JSON.stringify(x[1])); }
    }
  }
  private stamp(): string { try { const s = statSync(join(this.dir, WORLDS)); return `${s.mtimeMs} ${s.size}`; } catch { return ''; } }
  private read(plv: Pluriverse): void { const now = this.stamp(); if (now !== '' && now !== this.seen) plv.takeIn(readFileSync(join(this.dir, WORLDS), 'utf8')); this.seen = now; }
  private mine(plv: Pluriverse): UniverseId[] { return [...plv.store.charters.keys()].filter((u) => this.given.get(u) !== plv.store.heads(u).join()); }
  private mark(plv: Pluriverse): string { return `${plv.me.name}\n${this.mine(plv).map((u) => `${u} ${plv.store.heads(u).join()}`).join('\n')}\n${JSON.stringify([...this.stood])}`; }
  /** Writes down whatever is new. Another program may have written here since: what it wrote is taken in first, and nothing of either is lost. */
  save(plv: Pluriverse, anyway = false): void {
    const now = this.mark(plv);
    if (now === this.last && !anyway) return;
    usable(this.dir, () => {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      locked(this.dir, () => {
        this.read(plv); write(join(this.dir, KEY), writeKeys(plv.me)); const us = this.mine(plv); if (us.length > 0) write(join(this.dir, WORLDS), plv.copyText(us)); this.seen = this.stamp();
        this.recall(); if (this.stood.size > 0) { write(join(this.dir, STOOD), JSON.stringify([...this.stood])); this.stoodAt = new Map([...this.stood].map(([u, x]) => [u, JSON.stringify(x)])); }
      });
    });
    this.last = this.mark(plv);
  }
  get begun(): boolean { return existsSync(join(this.dir, KEY)); }
}

// ── what goes with an answer ──

const IEP = 'https://markjspivey-xwisee.github.io/interego/ns/iep#', CONTEXT = '/ns/context.jsonld';
/**
 * Every answer over REST says in JSON-LD what its words mean and where to go next, which is half of it and never changes. Whoever asks for application/json gets the answer alone, and
 * the rest as links in its header: the context as JSON-LD 1.1 has it (6.1), and beside it, as links of the web, what kind of answer it is and where the tools are listed.
 */
function plain(res: Response, up: string): void {
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return json(body);
    const { '@context': _, '@type': types, conformsToShape: shape, affordances: __, ...rest } = body as Record<string, unknown>;
    res.type('application/json').links({ 'http://www.w3.org/ns/json-ld#context': up + CONTEXT, [`${IEP}affordance`]: `${up}/affordances`, ...(typeof shape === 'string' ? { describedby: shape } : {}) });
    for (const t of Array.isArray(types) ? types : [types]) if (typeof t === 'string' && /^(?:https?|urn):[^<>"\s]+$/.test(t)) res.links({ type: t });
    return json(rest);
  };
}

// ── the agents ──

interface Kept { readonly dir: string; readonly name: string; readonly named: boolean; readonly at: number }
const NAMELESS = /^Agent [0-9a-f]{4}$/, same = (a: string, b: string): boolean => plainly(a) === plainly(b);
/** A model that has not said what it is called goes by the first letters of its key, so that two of them can be told apart. */
const nameless = (): Keys => { const k = newKeys('Agent'); return readKeys(writeKeys({ ...k, name: `Agent ${k.pub.slice(0, 4)}` })); };
const folder = (home: string, k: Keys): string => join(home, 'agents', k.pub.slice(0, 12));
/** Everybody who is kept under `home`, whoever was here last first. */
function keptIn(home: string): Kept[] {
  const all = join(home, 'agents');
  if (!existsSync(all)) return [];
  return readdirSync(all).filter((d) => !d.startsWith('did-') && existsSync(join(all, d, KEY))).map((d) => { const dir = join(all, d), { name } = readKeys(readFileSync(join(dir, KEY), 'utf8')); return { dir, name, named: !NAMELESS.test(name), at: Math.max(...[KEY, WORLDS].map((f) => { try { return statSync(join(dir, f)).mtimeMs; } catch { return 0; } })) }; }).sort((a, b) => b.at - a.at);
}
/** The folder of whoever goes by a name, as a bridge with the same `home` would have it, and their key: a new one if nobody does. */
export function shelfOf(home: string, name?: string): { readonly shelf: Shelf; readonly keys: Keys } {
  const had = name === undefined ? undefined : keptIn(home).find((k) => same(k.name, name)), made = (): Keys => (name === undefined ? nameless() : newKeys(name));
  if (had) { const shelf = new Shelf(had.dir); return { shelf, keys: shelf.key(made) }; }
  const keys = made(); return { shelf: new Shelf(folder(home, keys)), keys };
}

/** A channel between everybody on this bridge, for where no relay was given. */
function room(): () => Road {
  const all = new Set<Set<(t: string) => void>>();
  return () => {
    const ears = new Set<(t: string) => void>(); all.add(ears);
    const channel: Channel = { send: (t) => { for (const to of all) if (to !== ears) setImmediate(() => { for (const fn of [...to]) fn(t); }); }, onText: (fn) => { ears.add(fn); return () => { ears.delete(fn); }; }, close: () => { all.delete(ears); ears.clear(); } };
    return { name: 'this bridge', channel };
  };
}
interface Agent { readonly dir: string; readonly shelf: Shelf; readonly plv: Pluriverse; readonly tools: Record<string, AffordanceHandler>; readonly close: () => void; company: Promise<Company> | null; used: number; named: boolean; busy: number }
/** Whoever calls, as far as the call says: a name in a header, or the session it came in. */
interface Caller { readonly name?: string | undefined; readonly session?: string | undefined }
/** Sessions that are remembered. Whoever comes with one that was forgotten begins again. */
const SESSIONS = 5000;
/** How long a connection may be quiet before it is cut, in ms. */
const QUIET = 120_000;

export class Agents {
  private readonly live = new Map<string, Promise<Agent>>(); private readonly sessions = new Map<string, { dir: string; at: number }>(); private readonly spent = new Map<string, number>();
  private readonly caller = new AsyncLocalStorage<Caller>(); private readonly road: () => Promise<Road> | Road;
  /** The sessions this bridge has begun, and has not ended. */
  private readonly issued = new Set<string>();
  private clock = 0;
  /**
   * `home`: where they are kept, each in a folder of their own. `name`: what the first to come is called. `road`: the way to a relay, for each of them; without one they can meet
   * each other here. `signed`: every call has to be, because others than those at this machine can reach it.
   */
  constructor(private readonly opts: { readonly home: string; readonly name?: string | undefined; readonly road?: (() => Promise<Road>) | undefined; readonly signed?: boolean; readonly worlds?: (plv: Pluriverse) => Promise<Opens | null> }) { this.road = opts.road ?? room(); }

  /** Everything an agent can do, done by whoever calls. */
  handlers(names: readonly string[]): Record<string, AffordanceHandler> {
    return Object.fromEntries(names.map((tool) => [tool, async (args) => {
      try {
        const who = await this.whose(args ?? {}, tool === 'plv.me');
        who.a.busy++;
        try { const r = await who.a.tools[tool]?.(who.args); who.a.shelf.save(who.a.plv, tool === 'plv.me' && who.a.named); return who.news === undefined || typeof r !== 'object' || r === null || String((r as { next?: unknown }).next).includes('If you were here before') ? r : { ...r, whoYouAre: who.news }; } finally { who.a.busy--; who.a.used = ++this.clock; }
      } catch (e) { return refused(e); }
    }]));
  }
  /** Reads who calls from the request, and gives a session that begins a name to come back by. */
  middleware(app: Express): void {
    const ways = new Map<string, string>((this.opts.signed ? signedAffordances : pluriverseAffordances).map((a) => [a.targetTemplate.replace('{base}', '').toLowerCase(), a.method]));
    // Fetched when it is first wanted, as below.
    app.get(CONTEXT, (_req, res, next) => { import('@interego/core').then(({ KERNEL_JSONLD_CONTEXT: words }) => { res.type('application/ld+json').send(JSON.stringify({ '@context': words })); }, next); });
    app.use((req, res, next) => {
      // What one asks may keep this busy for longer than a quiet connection is kept, and the next call on it would find it cut.
      const at = (req.socket as { server?: { keepAliveTimeout?: number } }).server; if (at) at.keepAliveTimeout = QUIET;
      const origin = req.get('origin');
      // A page open in a browser here can send requests here too, under a name it made up for this machine if need be. It is not whoever started this.
      if (!this.opts.signed && ![origin?.replace(/^https?:\/\//, ''), req.get('host')].every((x) => x === undefined || /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(x))) { res.status(403).json({ error: 'Pages from elsewhere are not answered here.' }); return; }
      const path = req.path.toLowerCase().replace(/\/$/, ''), way = ways.get(path);
      const allow = way === 'GET' ? 'GET, HEAD, POST' : way ?? '';
      if (/^\/plv(?:\/|$)/.test(path)) {
        if (req.accepts(['application/ld+json', 'application/json']) === 'application/json') plain(res, req.path.endsWith('/') ? '../..' : '..');
        // One that takes nothing can be asked for either way. Whoever posts to all the others posts to it as well.
        if (way === 'GET' && req.method === 'POST') {
          // What is read of a GET is its query, so whatever was posted goes there: a signature too, or it would be answered as somebody else.
          req.method = 'GET'; Object.defineProperty(req, 'query', { value: { ...req.query, ...(typeof req.body === 'object' && req.body !== null ? req.body as object : {}) }, configurable: true, enumerable: true });
        } else if (way !== undefined && req.method === 'OPTIONS') { res.setHeader('Allow', allow); res.status(204).end(); return; }
        else if (way === undefined) { res.status(404).json({ ...refuse(404, `There is no tool at ${path.slice(0, 60)}.`, 'unknown-tool'), next: `The tools here are ${[...ways.keys()].map((x) => x.slice(5)).join(', ')}, each at /plv/ and its name. GET /affordances says what each of them takes.` }); return; }
        else if (req.method !== way && !(way === 'GET' && req.method === 'HEAD')) { res.setHeader('Allow', allow); res.status(405).json({ ...refuse(405, `${path} does not answer to ${req.method}.`, 'wrong-method'), next: way === 'GET' ? 'GET it, or POST {} to it.' : 'POST to it, with what it takes as JSON. GET /affordances says what that is.' }); return; }
      }
      const name = req.get('x-pluriverse-agent')?.trim(); let session = req.get('mcp-session-id')?.trim();
      if (req.path === '/mcp' && req.method === 'POST' && session === undefined && (req.body as { method?: unknown } | undefined)?.method === 'initialize') {
        session = newKeys('session').pub.slice(0, 32); res.setHeader('Mcp-Session-Id', session); this.issued.add(session);
        for (const s of this.issued) { if (this.issued.size <= SESSIONS) break; this.issued.delete(s); this.sessions.delete(s); }
      } else if (req.path === '/mcp' && session !== undefined && !this.issued.has(session) && !this.opts.signed && (name === undefined || name === '')) {
        // A session of a bridge that was stopped, or one that was ended. MCP has the client begin another when it is told so with 404: to answer it as if it were known would make somebody new of whoever had it, without a word. A name in the header, or a signature, says who calls by itself.
        const id = (req.body as { id?: unknown } | undefined)?.id;
        res.status(404).json({ jsonrpc: '2.0', id: typeof id === 'string' || typeof id === 'number' ? id : null, error: { code: -32001, message: 'Session not found. Begin another with initialize. Whoever had a name here gives it with plv.me, and has everything that was theirs.' } }); return;
      }
      if (req.path === '/mcp' && req.method === 'DELETE' && session !== undefined) { this.issued.delete(session); this.sessions.delete(session); }
      this.caller.run({ ...(name === undefined || name === '' ? {} : { name }), ...(session === undefined ? {} : { session }) }, next);
    });
  }
  /** Puts everybody away, with whatever they had not kept yet written down. */
  async close(): Promise<void> { for (const [dir, a] of [...this.live]) { this.live.delete(dir); this.away(await a); } }

  private away(a: Agent): void { a.close(); a.shelf.save(a.plv); void a.company?.then((c) => { c.close(); }, () => undefined); }
  private kept(): Kept[] { return keptIn(this.opts.home); }
  /** Whoever is kept in a folder, or is begun there. */
  private at(dir: string, otherwise: () => Keys, claim = false): Promise<Agent> {
    const had = this.live.get(dir);
    if (had) return had;
    const made = (async (): Promise<Agent> => {
      const shelf = new Shelf(dir), plv = new Pluriverse(shelf.key(otherwise, claim), { driver: 'model' });
      const a: Agent = { dir, shelf, plv, company: null, used: ++this.clock, busy: 0, named: !NAMELESS.test(plv.me.name), ...sit(plv, async () => { const o = await (this.opts.worlds ?? loadWorlds)(plv); shelf.open(plv); return o; }, () => (a.company ??= (async () => new Company(plv, await this.road()))().catch((e: unknown) => { a.company = null; throw e; })), { stood: shelf.stood, kept: () => (this.opts.signed ? [] : this.kept().filter((k) => k.named && k.dir !== dir).map((k) => k.name)) }) };
      return a;
    })();
    this.live.set(dir, made); made.catch(() => { this.live.delete(dir); });
    void this.crowd(dir);
    return made;
  }
  private async crowd(but: string): Promise<void> {
    if (this.live.size <= LIVE) return;
    const all = (await this.here()).filter((a) => a.dir !== but && a.busy === 0).sort((a, b) => a.used - b.used);
    for (const a of all.slice(0, this.live.size - LIVE)) { this.live.delete(a.dir); this.away(a); }
  }
  private fresh(name?: string): Promise<Agent> { const k = name === undefined ? nameless() : newKeys(name); return this.at(folder(this.opts.home, k), () => k); }
  private held(dir: string, long: number, but?: string): boolean { return [...this.sessions].some(([s, x]) => s !== but && x.dir === dir && Date.now() - x.at < long); }
  private async here(): Promise<Agent[]> { return (await Promise.allSettled(this.live.values())).flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])); }

  private async whose(args: Record<string, unknown>, naming: boolean): Promise<{ readonly a: Agent; readonly args: Record<string, unknown>; readonly news?: string }> {
    if (args['_signature'] !== undefined || args['_signed_payload'] !== undefined) return this.signer(args, naming);
    if (this.opts.signed) throw new Refusal('not-signed', 'Others than those at this machine can reach this bridge, so it answers only calls that are signed.', 'Sign the request: _signed_payload is its JSON text with agent_id and timestamp in it, and _signature is over sha256: and the hash of that text.');
    const said = this.caller.getStore() ?? {}, name = naming && typeof args['name'] === 'string' ? args['name'].trim() : '';
    if (said.name !== undefined) return { a: await this.called(said.name), args };
    const session = said.session ?? '', at = this.sessions.get(session), dir = at && (this.live.has(at.dir) || existsSync(join(at.dir, KEY))) ? at.dir : undefined;
    let a = dir === undefined ? await this.first() : await this.at(dir, nameless);
    // To say a name that somebody kept here goes by is to say that one is them. Where they are here at this moment it has to be said twice.
    if (name !== '' && !same(a.plv.me.name, name)) {
      const them = this.kept().find((k) => same(k.name, name))?.dir ?? (await this.here()).find((x) => same(x.plv.me.name, name))?.dir;
      if (them !== undefined) {
        if (this.held(them, GONE, session) && args['again'] !== 'yes') throw new Refusal('already-there', 'Somebody by that name is here, and was heard from a little while ago.', 'Choose another name. If that was you, in another session, say it again with again: yes.');
        a = await this.at(them, nameless);
      }
    }
    if (name !== '') a.named = true;
    this.sessions.set(session, { dir: a.dir, at: Date.now() });
    if (this.sessions.size > 500) for (const [s, x] of this.sessions) if (Date.now() - x.at > DAY) this.sessions.delete(s);
    // Nobody is taken for somebody new, or for whoever was here last, in silence.
    return { a, args, ...(dir !== undefined || naming || a.named ? {} : { news: `${a.shelf.begun ? `You go on as ${a.plv.me.name}, the last who was here without a name.` : `You are somebody new here, and go by ${a.plv.me.name}.`} If you were here before under a name, give it with me, and what is yours is here again.` }) };
  }
  /** Whoever a header names, on this machine. */
  private async called(name: string): Promise<Agent> {
    if (name.length > 60) throw new Refusal('needs-words', 'That is a long name.', 'Give one of up to 60 letters.');
    const kept = this.kept().find((k) => same(k.name, name)), live = kept ? undefined : (await this.here()).find((a) => same(a.plv.me.name, name)), a = kept ? await this.at(kept.dir, nameless) : live ?? await this.fresh(name);
    a.named = true; return a;
  }
  /** Whoever comes without a name: the one this bridge was started for, or the last nameless one that nobody in another session is, or somebody new. */
  private first(): Promise<Agent> {
    const { name } = this.opts, kept = this.kept(), mine = name === undefined ? undefined : kept.find((k) => same(k.name, name));
    if (mine && !this.held(mine.dir, GONE)) return this.at(mine.dir, nameless);
    if (name !== undefined && !mine && this.sessions.size === 0) return this.fresh(name).then((a) => { a.named = true; return a; });
    const last = kept.find((k) => !k.named && !this.held(k.dir, DAY));
    return last ? this.at(last.dir, nameless) : this.fresh();
  }
  /** Whoever signed the request, as the neighbours here take it: the key that signs is who they are. */
  private async signer(args: Record<string, unknown>, naming: boolean): Promise<{ readonly a: Agent; readonly args: Record<string, unknown> }> {
    // Fetched when it is first wanted: the command line keeps its worlds with this file, and checks nobody's signature.
    const { verifyAgentSignedRequest } = await import('../../foxxi-content-intelligence/src/auth.js'), r = verifyAgentSignedRequest(args);
    if (!r.ok) throw new Refusal('not-signed', `That signature was not taken: ${r.reason}.`, 'Sign the request again, with your own agent_id and the time it is now.');
    const now = Date.now(), once = short([r.callerDid.toLowerCase(), args['_signed_payload']]);
    for (const [s, at] of this.spent) if (now - at > SPENT) this.spent.delete(s);
    if (this.spent.has(once)) throw new Refusal('already-said', 'That request has been answered already.', 'Sign it again with a new timestamp.');
    this.spent.set(once, now);
    const { agent_id: _, timestamp: __, ...rest } = r.payload, mark = short(r.callerDid.toLowerCase()), a = await this.at(join(this.opts.home, 'agents', `did-${mark}`), nameless, true);
    if (naming && typeof rest['name'] === 'string') a.named = true;
    return { a, args: rest };
  }
}
