import { renderLearningLinkExport } from './standalone-learning-link-export.js';
import { LinkUnavailable, type StandaloneLearningLinks } from './standalone-learning-links.js';

type Scope = { tenant: string; owner: string };
type Input = Record<string, unknown>;
export type StandaloneLinkRouteDeps = {
  enabled?: boolean;
  origin: string;
  links: StandaloneLearningLinks;
  /** Verify a fresh signed request and derive tenant/owner server-side. */
  authenticateAuthor: (request: Request, payload: Input) => Promise<{ scope: Scope; verified: Input } | null>;
  /** Returns a canonical immutable course revision that this author can publish. */
  resolvePublishedRevision: (scope: Scope, selected: string) => Promise<string | null>;
  /** Required anonymous launch budget, keyed by trusted server-side context. */
  allowLaunch: (request: Request, id: string) => Promise<boolean>;
  /** Internal engine only; it must bind the attempt to this immutable revision. */
  startEngine: (launch: { registration: string; courseId: string; version: number }) => Promise<{ playPath: string }>;
};
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const bad = () => json({ error: 'Bad request' }, 400);
const missing = () => json({ error: 'Not found' }, 404);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_BODY = 16_384;

async function payload(request: Request): Promise<Input | null> {
  if (!/^application\/json\s*(?:;|$)/i.test(request.headers.get('content-type') ?? '') || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

/** Deliberately not mounted in the bridge. Disabled unless explicitly enabled. */
export function standaloneLinkHandler(deps: StandaloneLinkRouteDeps) {
  const origin = new URL(deps.origin).origin;
  const canonical = (id: string) => new URL('/learning-link/' + id, origin).href;
  return async (request: Request): Promise<Response> => {
    if (deps.enabled !== true) return missing();
    const path = new URL(request.url).pathname;
    const publicMatch = /^\/learning-link\/([^/]+)(\/launch)?$/.exec(path);
    const authorMatch = /^\/agent\/learning-links\/(create|replace|revoke|report|export|list)$/.exec(path);
    try {
      if (publicMatch) {
        const [, id, launch] = publicMatch;
        if (!UUID.test(id)) return missing();
        // A preview, QR crawler, or browser prefetch must never reserve a registration.
        if (!launch && request.method === 'GET') {
          return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>Foxxi Learning Link</title><main><h1>Foxxi Learning Link</h1><form method="post" action="/learning-link/' + id + '/launch"><button>Start learning</button></form></main></html>', {
            headers: { ...headers, 'Referrer-Policy': 'same-origin', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" },
          });
        }
        if (!launch || request.method !== 'POST') return missing();
        if (request.headers.get('origin') !== origin) return json({ error: 'Forbidden' }, 403);
        if (!await deps.allowLaunch(request, id)) return json({ error: 'Too many launches' }, 429);
        const registration = await deps.links.launch(id);
        const engine = await deps.startEngine(registration);
        // No caller-provided redirect or outcome. Engine play path stays on this origin.
        if (!/^\/learning-play\/[a-zA-Z0-9_-]{16,128}$/.test(engine.playPath)) throw new Error('Invalid internal engine path');
        return new Response(null, { status: 303, headers: { ...headers, Location: engine.playPath } });
      }
      if (!authorMatch || request.method !== 'POST') return missing();
      const envelope = await payload(request);
      if (!envelope) return bad();
      const principal = await deps.authenticateAuthor(request, envelope);
      if (!principal) return json({ error: 'Unauthorized' }, 401);
      const { scope: who, verified: data } = principal;
      const action = authorMatch[1];
      if (action === 'list') {
        const after = data.after;
        if (after !== undefined && (typeof after !== 'string' || !UUID.test(after))) return bad();
        const page = await deps.links.list(who, after);
        return json({ links: page.links.map(link => ({ ...link, href: canonical(link.linkId) })), next: page.next });
      }
      const id = typeof data.linkId === 'string' && UUID.test(data.linkId) ? data.linkId : null;
      if (action !== 'create' && !id) return bad();
      if (action === 'revoke') {
        await deps.links.revoke(who, id!);
        return json({ revoked: true });
      }
      if (action === 'report') return json({ attempts: await deps.links.report(who, id!) });
      if (action === 'export') {
        const attempts = await deps.links.report(who, id!);
        if (attempts.length > 10_000) return json({ error: 'Export exceeds row limit' }, 413);
        const csv = renderLearningLinkExport(attempts);
        if (Buffer.byteLength(csv) > 2 * 1024 * 1024) return json({ error: 'Export exceeds byte limit' }, 413);
        return new Response(csv, { headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="foxxi-learning-link-outcomes.csv"', 'X-Content-Type-Options': 'nosniff' } });
      }
      const selected = typeof data.course === 'string' && data.course.length <= 256 ? data.course : null;
      if (!selected) return bad();
      const pinned = await deps.resolvePublishedRevision(who, selected);
      if (!pinned) return missing();
      if (action === 'create') {
        const made = await deps.links.create(who, pinned);
        return json({ linkId: made, href: canonical(made), version: 1 }, 201);
      }
      const version = data.expectedVersion;
      if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1 || version >= Number.MAX_SAFE_INTEGER) return bad();
      return json({ href: canonical(id!), ...(await deps.links.replace(who, id!, pinned, version)) });
    } catch (err) {
      if (err instanceof LinkUnavailable) return missing();
      return json({ error: 'Learning links temporarily unavailable' }, 503);
    }
  };
}
