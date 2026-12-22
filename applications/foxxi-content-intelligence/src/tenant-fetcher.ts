/**
 * Tenant-pod fetcher for the Foxxi vertical bridge.
 *
 * Counterpart to tenant-publisher.ts. Given a tenant pod URL + the
 * authoritative source DID, walks the pod via the substrate's standard
 * `discover()` + `fetchGraphContent()` machinery and reassembles the
 * published sections into a `FoxxiAdminPayload`-shaped value for the
 * existing enrollment / coverage / audit handlers.
 *
 * Two principles enforced here:
 *
 *   1. NO hardcoded paths. Discovery walks the pod's manifest; we
 *      filter manifest entries by `dct:conformsTo` (mirrored from the
 *      descriptor's graph) to find each section. The pod operator can
 *      relocate the underlying files freely; only the type IRIs are
 *      stable contract.
 *
 *   2. NO new substrate primitives. Everything uses the existing
 *      publish/discover/fetchGraphContent API surface. The vertical's
 *      only contribution is its own type-IRI vocabulary.
 *
 * Cache: a single in-process map keyed by (podUrl + authoritativeSource)
 * with a 60-second TTL. Hot-path bridge requests don't re-walk the pod;
 * the cache is invalidated on any error so a stale snapshot can't
 * mask a publish failure.
 */

import {
  discover,
  fetchGraphContent,
} from '@interego/solid';
import type {
  ManifestEntry,
} from '@interego/core';
import type {
  IRI,
} from '@interego/core';
import type {
  EncryptionKeyPair,
} from '@interego/core';
import { openEncryptedEnvelope } from '@interego/core';
import { TENANT_TYPES, deriveAdminKeyPair } from './tenant-publisher.js';
import { assertSafeFetchTarget, safeFetch, guardedFetchFn } from './ssrf-guard.js';

// ── Cache ─────────────────────────────────────────────────────

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  /** When the pod read that produced `value` started. A cache hit is only as fresh as this. */
  fetchedAt: number;
}

const TTL_MS = 60_000;
// Bounded (round-52): the key includes the RAW caller-supplied podUrl, and setCached runs
// pre-auth (autoFetchAdmin) even for pods that fail to resolve — so an unauthenticated caller
// looping distinct public podUrls (distinct paths / wildcard subdomains all pass the SSRF
// host guard) would grow this Map without limit → OOM. Cap it: on insert past the cap, sweep
// expired entries first (60s TTL means a flood is mostly stale), then evict oldest by insertion.
const CACHE_MAX = 2000;
const cache = new Map<string, CacheEntry<unknown>>();

function cacheKey(podUrl: string, authoritativeSource: IRI, kind: string): string {
  return `${podUrl}|${authoritativeSource}|${kind}`;
}

function getCachedEntry<T>(key: string): CacheEntry<T> | null {
  const e = cache.get(key);
  if (!e) return null;
  if (Date.now() > e.expiresAt) {
    cache.delete(key);
    return null;
  }
  return e as CacheEntry<T>;
}

function getCached<T>(key: string): T | null {
  return getCachedEntry<T>(key)?.value ?? null;
}

/**
 * Cache `value`, read from the pod starting at `fetchedAt`, unless the entry already held came
 * from a read that started later: reads overlap (a stalled hop can answer minutes late), and a
 * late-landing older read must not replace a newer one, or every hit until it expires serves data
 * the pod had already moved past (and a caller ordering copies by `fetchedAt` rejects each hit).
 */
function setCached<T>(key: string, value: T, fetchedAt: number): void {
  const held = cache.get(key);
  if (held && held.fetchedAt > fetchedAt) return;
  if (cache.size >= CACHE_MAX && !cache.has(key)) {
    const now = Date.now();
    for (const [k, e] of cache) { if (now > e.expiresAt) cache.delete(k); }
    if (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  }
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS, fetchedAt });
}

export function invalidateTenantCache(podUrl?: string): void {
  if (!podUrl) {
    cache.clear();
    return;
  }
  for (const k of cache.keys()) {
    if (k.startsWith(`${podUrl}|`)) cache.delete(k);
  }
}

// ── Discovery + fetch helpers ─────────────────────────────────

export interface TenantFetchConfig {
  podUrl: string;
  authoritativeSource: IRI;
  /** Optional fetch override (defaults to unauthenticated globalThis.fetch). */
  fetch?: typeof globalThis.fetch;
  /**
   * X25519 keypair the bridge uses to decrypt admin-only sections. Derived
   * deterministically from the same seed the publisher used (passed in as
   * `adminKeySeed`); if unset, admin-only sections will be skipped.
   */
  adminKeyPair?: EncryptionKeyPair;
  /** Convenience: pass a seed and the keypair will be derived. */
  adminKeySeed?: string;
  /**
   * Force this pod to be treated as a CLOSED tenant even if no encrypted
   * directory is currently readable. The bridge sets this for its own
   * configured tenant pod (FOXXI_TENANT_POD_URL) so a stale/undecryptable
   * directory can NEVER be silently downgraded to a self-sovereign, publicly
   * enrollable tenant. Fail-closed.
   */
  forceClosed?: boolean;
  /**
   * Called by `fetchAdminPayload`, when it composes a payload rather than serving its cache, with
   * the users of a TenantDirectory section that actually loaded, as soon as that section settles
   * (not after the slowest sibling section), and with `fetchedAt`: when the pod read that produced
   * those users started (`Date.now()` clock), which for a section-cache hit is the original read's
   * start, not the hit's. A caller keeping its own copy must order copies by `fetchedAt` and count
   * their age from it. It is never called with the empty default composed for a directory that was
   * absent or unreadable (502, timeout, no key): the composed `users: []` of a closed tenant means
   * "unknown", and a caller that keeps its own copy of the directory must not take it as "nobody".
   */
  onDirectoryLoaded?: (users: ReadonlyArray<{ user_id: string; web_id: string; wallet_address?: string }>,
    fetchedAt: number) => void;
}

function resolveAdminKeyPair(config: TenantFetchConfig): EncryptionKeyPair | undefined {
  if (config.adminKeyPair) return config.adminKeyPair;
  if (config.adminKeySeed) return deriveAdminKeyPair(config.adminKeySeed);
  return undefined;
}

/**
 * Find the manifest entry whose `conformsTo` includes the given type IRI.
 * Returns the most recently published (by validFrom desc) when multiple
 * candidates exist. Returns null when no entry matches.
 */
async function findEntry(
  config: TenantFetchConfig,
  typeIri: IRI,
  exactType = false,
): Promise<ManifestEntry | null> {
  // SSRF guard at the shared fetch layer: config.podUrl is caller-supplied on many
  // self-sovereign paths (autoFetchAdmin/autoFetchCourse/register/publish/ingest), so
  // guard it here once rather than at every caller. Blocks internal-host discover().
  await assertSafeFetchTarget(config.podUrl);
  // guardedFetchFn re-guards the manifest hop AND any redirect (discover follows 3xx
  // otherwise → a public pod can 302 its manifest to an internal host).
  const entries = await discover(config.podUrl, undefined, { fetch: guardedFetchFn(config.fetch ?? globalThis.fetch) as never });
  // Match by the type's LOCAL NAME (the `#…` suffix), not the full IRI,
  // so the tenant directory still resolves after a namespace migration —
  // pod data published under a legacy foxxi namespace stays readable.
  const localName = typeIri.split(/[#/]/).pop() ?? typeIri;
  const matching = entries.filter(e =>
    (e.conformsTo ?? []).some(c => c === typeIri || (!exactType && c.split(/[#/]/).pop() === localName)));
  if (matching.length === 0) return null;
  // Pick the most recent by validFrom; if absent, fall back to first
  // entry order in the manifest.
  matching.sort((a, b) => (b.validFrom ?? '').localeCompare(a.validFrom ?? ''));
  if (exactType && matching.length > 1 && matching[0]?.validFrom === matching[1]?.validFrom) return null;
  // `?? null` rather than a non-null assertion: the length check above already proves this is
  // present, and under noUncheckedIndexedAccess the honest spelling costs nothing.
  return matching[0] ?? null;
}

/**
 * Given a manifest entry, fetch its graph (decrypting via the admin
 * keypair if it's an admin-only section) and extract the JSON payload
 * stored in the `fxs:bundleJson` literal.
 */
async function fetchBundleJson(
  entry: ManifestEntry,
  config: TenantFetchConfig,
  citationType?: IRI,
): Promise<unknown> {
  // The entry tracks the descriptor URL; the graph lives at a separate
  // URL discoverable via the descriptor's Distribution block. Walk the
  // descriptor Turtle to find its iep:affordance / hydra:target — never
  // reconstruct the URL by filename convention.
  const fetchFn = (config.fetch ?? globalThis.fetch) as typeof globalThis.fetch;
  // SECOND-ORDER SSRF guard: descriptorUrl comes from the FETCHED manifest and graphUrl
  // from the FETCHED descriptor's hydra:target — both are attacker-influenceable pod
  // content, so a malicious pod could redirect these hops at an internal host even when
  // the top-level podUrl was public. safeFetch / guardedFetchFn re-guard EVERY hop
  // (incl. redirects), not just the initial URL (round-28).
  const descRes = await safeFetch(entry.descriptorUrl, { headers: { 'Accept': 'text/turtle' } }, fetchFn as never);
  if (!descRes.ok) {
    throw new Error(`Failed to fetch descriptor ${entry.descriptorUrl}: ${descRes.status} ${descRes.statusText}`);
  }
  const descTurtle = await descRes.text();
  const graphUrl = extractDistributionTarget(descTurtle);
  if (!graphUrl) {
    throw new Error(`Descriptor ${entry.descriptorUrl} has no hydra:target / dcat:accessURL on its iep:affordance block`);
  }

  const adminKeyPair = resolveAdminKeyPair(config);
  const { content, encrypted } = await fetchGraphContent(graphUrl, {
    fetch: guardedFetchFn(fetchFn) as never,
    ...(adminKeyPair ? { recipientKeyPair: adminKeyPair } : {}),
    ...(citationType && adminKeyPair ? {
      openEnvelope: (env: Parameters<typeof openEncryptedEnvelope>[0], url: string) => {
        const [key] = env.wrappedKeys;
        if (url !== graphUrl || env.wrappedKeys.length !== 1 ||
            key?.recipientPublicKey !== adminKeyPair.publicKey ||
            key?.senderPublicKey !== adminKeyPair.publicKey) return null;
        return openEncryptedEnvelope(env, adminKeyPair);
      },
    } : {}),
  });
  if (!content && encrypted) {
    throw new Error(`Graph at ${graphUrl} is encrypted and bridge has no recipient key (set FOXXI_ADMIN_KEY_SEED to decrypt admin sections)`);
  }
  if (!content) {
    throw new Error(`Graph at ${graphUrl} returned empty content`);
  }
  if (citationType && (!encrypted || !adminKeyPair ||
      !content.includes(' a <' + citationType + '> ;') ||
      !content.includes('<http://www.w3.org/ns/prov#wasAttributedTo> <' + config.authoritativeSource + '> ;') ||
      content.split('#bundleJson>').length !== 2)) throw new Error('citation section unavailable');
  return extractBundleJson(content);
}

/**
 * Pull the `hydra:target` (or `dcat:accessURL`) IRI from the descriptor
 * Turtle's iep:affordance block. Substrate writes both — we accept either.
 */
function extractDistributionTarget(descTurtle: string): string | null {
  // Look for `hydra:target <url>` first (substrate writes this).
  const targetMatch = descTurtle.match(/hydra:target\s+<([^>]+)>/);
  if (targetMatch?.[1]) return targetMatch[1];
  const accessMatch = descTurtle.match(/dcat:accessURL\s+<([^>]+)>/);
  if (accessMatch?.[1]) return accessMatch[1];
  return null;
}

/**
 * Pull the base64-encoded JSON payload out of the fxs:bundleJson predicate
 * in a TriG graph body. The publisher base64-encodes to sidestep Turtle's
 * string-escape grammar.
 */
function extractBundleJson(trig: string): unknown {
  // Match `<…#bundleJson> "<base64>"^^<xsd:base64Binary>` by LOCAL NAME —
  // the predicate's namespace migrated (an old non-dereferenceable placeholder host →
  // the bridge-served foxxi vocab IRI), so match `#bundleJson` regardless of namespace,
  // the same migration-tolerance findEntry() uses for conformsTo.
  const m = trig.match(/<[^>]*#bundleJson>\s+"([A-Za-z0-9+/=\s]+)"/);
  if (!m?.[1]) {
    throw new Error('Graph body has no #bundleJson literal — not a tenant-publisher artifact?');
  }
  const b64 = m[1].replace(/\s+/g, '');
  let json: string;
  try {
    json = Buffer.from(b64, 'base64').toString('utf8');
  } catch (err) {
    throw new Error(`Failed to base64-decode fxs:bundleJson: ${(err as Error).message}`);
  }
  try {
    return JSON.parse(json);
  } catch (err) {
    throw new Error(`Failed to parse fxs:bundleJson payload as JSON: ${(err as Error).message}`);
  }
}

// ── Public API ────────────────────────────────────────────────

/**
 * The message prefix `fetchSection` uses to signal a section that has NEVER BEEN PUBLISHED, as
 * opposed to one it could not read. Exported with `isSectionAbsentError` so the distinction has ONE
 * definition; it was previously a regex literal inlined at its single call site.
 */
export const SECTION_ABSENT_PREFIX = 'No descriptor with conformsTo=';

/**
 * Is this rejection "the section is not there" rather than "I could not read it"?
 *
 * ── ★★ ABSENT AND UNREADABLE MUST NOT BE THE SAME ANSWER, IN EITHER DIRECTION ───────────────
 *
 * `fetchSection` THROWS for a never-published section, so a caller that treats every rejection as
 * empty will happily overwrite a section it merely failed to read — for a whole-array section, that
 * erases every row. A caller that treats every rejection as a failure has the opposite bug: it can
 * never create the section in the first place, which is a bootstrap deadlock that looks exactly like
 * a permissions problem. Both were live here within one deploy of each other.
 *
 * Conservative on purpose: ONLY the explicit not-found shape counts as absent. An encrypted section
 * with no key, a 502, a timeout and a parse error all mean "unknown", and callers that write must
 * treat unknown as a refusal.
 */
export function isSectionAbsentError(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? err ?? '');
  return msg.startsWith(SECTION_ABSENT_PREFIX);
}

export async function fetchSection(
  typeIri: IRI,
  config: TenantFetchConfig,
): Promise<unknown> {
  return (await fetchSectionStamped(typeIri, config)).value;
}

/**
 * `fetchSection`, plus when the pod read that produced the value started (`Date.now()` clock).
 * A value served from the 60 s cache carries its original read's start, so a caller that keeps
 * the value longer than the cache does can bound its age by when the pod last showed it.
 */
export async function fetchSectionStamped(
  typeIri: IRI,
  config: TenantFetchConfig,
): Promise<{ value: unknown; fetchedAt: number }> {
  const key = cacheKey(config.podUrl, config.authoritativeSource, typeIri);
  const hit = getCachedEntry<unknown>(key);
  if (hit !== null) return { value: hit.value, fetchedAt: hit.fetchedAt };
  const fetchedAt = Date.now();
  const entry = await findEntry(config, typeIri);
  if (!entry) {
    throw new Error(`${SECTION_ABSENT_PREFIX}${typeIri} found in pod ${config.podUrl}. Tenant publish required first.`);
  }
  const payload = await fetchBundleJson(entry, config);
  setCached(key, payload, fetchedAt);
  return { value: payload, fetchedAt };
}

/**
 * Isolated linked-course authorization read. It does not read/populate the
 * existing section cache, and not one client-supplied pod or URL reaches it.
 * Other enrollment/LTI directory behavior is unchanged.
 */
export async function fetchFreshLinkedDirectory(config: TenantFetchConfig): Promise<unknown> {
  return readFreshSection(config, TENANT_TYPES.TenantDirectory, false);
}

/** Only these admin-encrypted tenant publisher sections may grant citation access. */
export async function fetchFreshCitationSection(config: TenantFetchConfig,
  kind: 'TenantDirectory' | 'AssignmentPolicySet' | 'EnrollmentEventStream'): Promise<unknown> {
  if (!['TenantDirectory', 'AssignmentPolicySet', 'EnrollmentEventStream'].includes(kind))
    throw new Error('unsupported citation section');
  return readFreshSection(config, TENANT_TYPES[kind], true);
}

async function readFreshSection(config: TenantFetchConfig, type: IRI, citation: boolean): Promise<unknown> {
  if (config.forceClosed !== true || !config.adminKeyPair) throw new Error('closed directory required');
  const pod = new URL(config.podUrl);
  if (pod.protocol !== 'https:' || pod.username || pod.password || pod.hash || pod.search) throw new Error('invalid directory root');
  const path = pod.pathname.endsWith('/') ? pod.pathname : pod.pathname + '/';
  if (path === '/') throw new Error('unscoped directory root');
  const read = config.fetch ?? globalThis.fetch;
  const bounded = AbortSignal.timeout(4000);
  const opts: TenantFetchConfig = { ...config, fetch: (input, init) => {
    const target = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    // The shared guard still checks destination network/redirects. This additionally
    // disallows descriptor/resource hops out of the trusted configured tenant pod.
    if (target.origin !== pod.origin || !target.pathname.startsWith(path) ||
        target.username || target.password || target.hash || target.search) throw new Error('directory hop out of scope');
    if (citation && (target.pathname.includes('%') || target.pathname.includes('//')))
      throw new Error('noncanonical citation path');
    const headers = new Headers(init?.headers);
    headers.set('Cache-Control','no-cache, no-store');
    return read(input,{...init,headers,cache:'no-store',signal:init?.signal?AbortSignal.any([bounded,init.signal]):bounded});
  } };
  const entry = await findEntry(opts,type,true);
  if (!entry) throw new Error('current directory unavailable');
  return fetchBundleJson(entry,opts,citation ? type : undefined);
}

/**
 * Walk the tenant pod, fetch each section by type IRI, and recompose
 * the FoxxiAdminPayload the existing handlers expect. Cached.
 */
export async function fetchAdminPayload(config: TenantFetchConfig): Promise<unknown> {
  const key = cacheKey(config.podUrl, config.authoritativeSource, 'AdminPayload');
  const hit = getCached<unknown>(key);
  if (hit !== null) return hit;
  const startedAt = Date.now();

  // Resilient composition: a tenant may have published some sections and
  // not others (e.g. the directory exists but the course catalog was never
  // published). The OLD Promise.all rejected the WHOLE admin payload if ANY
  // section was absent — which silently broke session-token verification
  // (auth needs only the directory's `users`) for the entire bridge. Fetch
  // each section independently and default a missing one to empty, so a
  // partial publish degrades gracefully instead of disabling auth.
  const SECTIONS: Array<[string, IRI]> = [
    ['catalog', TENANT_TYPES.CourseCatalog],
    ['directory', TENANT_TYPES.TenantDirectory],
    ['policies', TENANT_TYPES.AssignmentPolicySet],
    ['connections', TENANT_TYPES.ConnectorRegistry],
    ['events', TENANT_TYPES.EnrollmentEventStream],
    ['audit', TENANT_TYPES.AuditLogStream],
    ['membership', TENANT_TYPES.TenantMembership],
    ['assignments', TENANT_TYPES.TenantAssignments],
  ];
  // The composed payload is as old as the oldest section in it (a section-cache hit included).
  let oldestRead = startedAt;
  const settled = await Promise.allSettled(SECTIONS.map(([, iri]) => fetchSectionStamped(iri, config)
    .then(({ value, fetchedAt }) => {
      oldestRead = Math.min(oldestRead, fetchedAt);
      const users = iri === TENANT_TYPES.TenantDirectory ? (value as { users?: unknown } | null)?.users : undefined;
      // Hand a loaded directory over as soon as it settles: a stalled sibling section must not
      // hold it back until after a newer read has been shared.
      if (Array.isArray(users)) {
        try {
          config.onDirectoryLoaded?.(users as Array<{ user_id: string; web_id: string; wallet_address?: string }>, fetchedAt);
        } catch { /* the hook is the caller's; it cannot fail this read */ }
      }
      return value;
    })));
  const missing: string[] = [];
  const section = (i: number): unknown => {
    if (settled[i]!.status === 'fulfilled') return (settled[i] as PromiseFulfilledResult<unknown>).value;
    missing.push(SECTIONS[i]![0]);
    return undefined;
  };
  const catalog = section(0) ?? [];
  const directory = section(1) ?? { users: [], groups: [] };
  const policies = section(2) ?? [];
  const connections = section(3) ?? [];
  const events = section(4) ?? [];
  const audit = section(5) ?? [];
  const membership = section(6) ?? { users: [] };
  const publicAssignments = section(7) ?? [];
  if (missing.length > 0) {
    // eslint-disable-next-line no-console
    console.warn(`[foxxi-tenant-fetcher] tenant ${config.podUrl} is missing sections [${missing.join(', ')}] — composed admin payload with empty defaults (auth/directory still works if 'directory' is present).`);
  }

  // directory was published as { users, groups }
  const dir = directory as { users?: unknown; groups?: unknown };

  // ── Closed vs self-sovereign membership resolution ──────────────
  // A CLOSED tenant is admin-managed: its allowlist comes ONLY from the
  // encrypted TenantDirectory, and any PUBLIC TenantMembership overlay on its
  // pod is deliberately IGNORED — otherwise anyone could self-enroll into an
  // admin tenant by writing a public allowlist onto it. A SELF-SOVEREIGN
  // tenant has no encrypted directory at all; its PUBLIC TenantMembership IS
  // the authoritative allowlist, readable by any bridge with no shared key.
  //
  // "Closed" is decided by PRESENCE of a directory descriptor, NOT by whether
  // we could decrypt it, plus the bridge's forceClosed flag for its own
  // configured tenant. This FAILS CLOSED: a stale or undecryptable directory
  // (descriptor present, users empty) still suppresses the public overlay, so
  // a closed tenant can never be silently downgraded to publicly enrollable.
  const dirUsers = Array.isArray(dir.users) ? (dir.users as unknown[]) : [];
  const memUsers = (() => {
    const m = membership as { users?: unknown };
    return Array.isArray(m.users) ? (m.users as unknown[]) : [];
  })();
  const directorySettled = settled[1]!;
  const directoryPresent = directorySettled.status === 'fulfilled'
    ? true
    // Only the explicit "no descriptor found" rejection means genuinely absent;
    // any other failure (encrypted-no-key, fetch error) is treated as present.
    : !isSectionAbsentError(directorySettled.reason);
  const closed = Boolean(config.forceClosed) || directoryPresent;
  const effectiveUsers = closed ? dirUsers : memUsers;
  // Policies resolve the same way: a CLOSED tenant uses its (encrypted)
  // AssignmentPolicySet; a SELF-SOVEREIGN tenant uses its PUBLIC TenantAssignments
  // section (ingest/assign upsert it), read by any bridge with no admin key.
  const effectivePolicies = closed
    ? (Array.isArray(policies) ? policies : [])
    : (Array.isArray(publicAssignments) ? publicAssignments : []);

  const composed = {
    meta: {
      // Meta is derived from the authoritativeSource + pod URL — we
      // don't republish it, the bridge config already knows it.
      tenant: humanizeDid(config.authoritativeSource),
      tenant_pod: config.podUrl,
      tenant_id: config.authoritativeSource,
      admin_user_web_id: '',
      admin_user_name: '',
      admin_user_role: '',
    },
    catalog,
    users: effectiveUsers,
    groups: dir.groups ?? [],
    policies: effectivePolicies,
    events,
    audit,
    connections,
  };
  setCached(key, composed, oldestRead);
  return composed;
}

export async function fetchCoursePackage(
  courseId: string,
  config: TenantFetchConfig,
): Promise<unknown> {
  const key = cacheKey(config.podUrl, config.authoritativeSource, `course:${courseId}`);
  const hit = getCached<unknown>(key);
  if (hit !== null) return hit;
  const fetchedAt = Date.now();

  // For courses we need to discover among multiple CoursePackageBundle
  // entries — pick the one whose graph IRI matches this courseId. The
  // graph IRI follows the slug convention `course:<courseId>`.
  await assertSafeFetchTarget(config.podUrl); // caller-supplied pod (autoFetchCourse et al.)
  const entries = await discover(config.podUrl, undefined, { fetch: guardedFetchFn(config.fetch ?? globalThis.fetch) as never }); // re-guard manifest hop + redirects
  const matching = entries.filter(e =>
    // Local-name match — resilient to a namespace migration (see findEntry).
    (e.conformsTo ?? []).some(c => c.split(/[#/]/).pop() === 'CoursePackageBundle')
    && e.describes.some(g => g.endsWith(`:course:${courseId}`)),
  );
  if (matching.length === 0) {
    throw new Error(`No course package with id=${courseId} found in pod ${config.podUrl}`);
  }
  matching.sort((a, b) => (b.validFrom ?? '').localeCompare(a.validFrom ?? ''));
  const newest = matching[0];
  if (!newest) throw new Error(`No course package with id=${courseId} found in pod ${config.podUrl}`);
  const payload = await fetchBundleJson(newest, config);
  setCached(key, payload, fetchedAt);
  return payload;
}

function humanizeDid(did: string): string {
  // did:web:acme-training.example → "acme-training.example"
  if (did.startsWith('did:web:')) return did.slice('did:web:'.length);
  return did;
}
