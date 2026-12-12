# Interego semantic query contract (v1)

Use a service's advertised `urn:interego:semantic:query` action with its existing authenticated transport. Interego clients follow the service descriptor, obtain an owner-approved scope, then sign the payload required by that service. The runtime package contains no tenant, person, provider, or agent names. It never accepts a caller-chosen principal or data URL.

1. `{"op":"discover"}` returns accessible collection and field descriptions, including type and relationship labels. It does not read source rows.
2. `{"op":"select","collection":"<discovered IRI>","select":["at","value","unit"],"where":[{"field":"at","op":"gte","value":"2026-01-01"}],"limit":24}` returns typed rows, authorized relation projections, coverage and signed source references. Use only advertised fields. To plot, select the series identifier, dates, values, unit code, and comparator where available. Split different concepts/units and represent inequalities rather than plotting them as exact values.
3. Reuse the exact plan with its returned `cursor` to continue. Do not stop at an empty page if there is a cursor. Coverage and source-read errors can make a response partial even after pagination.
4. `{"op":"evidence","evidence":"<reference from an authorized row>"}` resolves the exact source revision and same field projection under the current grant. The owner browser may open the original authenticated record separately.

The adapter contract is a trusted local capability. Its `load(context, collection)` returns ordered bounded refs, a reproducible source revision, source coverage and a `read(ref)` hook. Do not copy data into a new store. Implementations must pre-scope by owner, tenant, course, or provider grant, never accept a query-provided scope, and preserve record revisions. The runtime additionally rejects unapproved projection/filter fields, validates typed predicates, bounds pages and source reads, binds cursor/citations to subject, grantee, grant version and source revision, and fails on stale continuations. These are integrity-protected opaque references, not encryption or permission by possession. The health adapter excludes document bodies and raw unrestricted properties; source coverage is distinct from a successful query. Grant restrictions are enforced at admission, not retroactively on reads that already started or copies already made.

This version returns structured facts and named relationships for clients to compose. It is not unrestricted SPARQL, an inference service, a remote join execution engine, or natural-language medical advice. Its source adapters are FHIR R4 imported records and xAPI statement reads; the xAPI adapter is a tested integration seam, not yet a mounted live Foxxi or Meridian endpoint. No health data should enter the learning adapter; shared logic is not shared permissions. Adding adapters does not require changes to the runtime.

## Health Connections

Enable deployment with `HEALTH_SEMANTIC_QUERY_ENABLED=true` on an existing private Health Connections service. Stable expiry-bound references use a purpose-separated key derived from the already-required record encryption key. Without this flag, the ability is not advertised or accessible. Any prior semantic-only restrictions continue to be enforced.

Sign in as the owner, open **Private semantic explorer and agent access**, pick permitted collections and fields, and grant the exact agent DID. Default UI grants are 24 hours, revoke immediately at admission, and intentionally leave that DID restricted to semantic reads rather than reviving legacy raw-record or write operations. There is no implicit grant to an existing agent. This does not touch source permissions or import unsynced appointments. Document references expose metadata only. Run from repo root:

```sh
node --test packages/semantic-query/semantic-query.test.mjs applications/health-bridge/test/*.test.mjs
```



## Connect an existing course retriever without building another Ask

course-evidence.mjs adapts evidence supplied by an existing graph retriever. Configure a host function readVerifiedCourse(context) that resolves an authenticated and course-scoped immutable source, e.g. {course,scope,revision,sourceOrigin}. For Foxxi, wire retrieve straight to buildGraphContext in applications/foxxi-content-intelligence/src/agentic-rag.ts and use the existing approved SCO link resolver for linkToSlide. Do not pass learner messages or private data into Foxxi's unauthenticated/demo Ask routes. No remote model is needed.

Expose the course-evidence collection only after the existing course authorization check. Grant the question input and specific projected fields. Submit a select with a question equality filter. The adapter accepts only actual graph hits with seed concepts, reloads passage text from the authorized current course, and drops any peer course from the retriever response. If the question has no authorized graph match it returns no evidence rather than mistaking intro/fallback material for an answer. The calling agent supplies its own answer and citations, or can use Foxxi’s existing Ask UI unchanged. No cross-tenant broadening, role-based prompting or unauthenticated model endpoint is added here. This adapter is tested with fictional stand-ins for the trusted source/retriever and is not yet mounted in Foxxi.


### Native Foxxi rehearsal

`course-semantic-host.mjs` binds the shared action and origin, then requires an existing verified course grant with signed parameters, current expiry, subject, exact course IRI/revision, and field scope. A trusted host must supply a verifier that rechecks current authorization and transport anti-replay, an exact revision loader (no anonymous course resolver or caller-selected pod), and a **protected** slide link resolver that independently enforces that same course scope. This seam does not mount or advertise a production route by itself.

The native fixture runs the actual pinned Foxxi buildGraphContext source. Its role/transport and course data are fictional, and unrelated identity and model ports are disabled. It covers an exact source-cited passage, wrong subject/scope/target or revision, real retrieval fallback, and the subtler case where a graph seed exists but only unrelated fallback slides were returned. File SHA-256 is pinned to the tested source so syntax or runtime changes cannot silently change that evidence. On Node 22.15+ with TypeScript installed, run:

```sh
node --test packages/semantic-query/native-foxxi.fixture.mjs
```



### Protected course route draft

`protected-course-routes.mjs` supplies separate POST dispatch for discovery/query and evidence resolution. It accepts signed requests only. It requires deployment-specific adapters for the native signed-envelope verifier, a durable current course grant lookup, and an exact immutable course-source loader. Verifier output binds audience, target, method, action, the exact course/subject/actor/grant, and parameters. The grant is checked before data access and again before returning a result. A citation is an opaque reference requiring a separately signed request and the same current grant and source revision. No public player link, bearer-by-link access, or reuse of a signed SCORM package download is authorized.

The independent HTTP fixture uses a fictional signer, nonce set, and grant registry. Production mounting requires the native verifier with atomic replay protection, a durable course-grant issuer/store independent of download grants, and a revision-bound course loader with no publishing side effects. These ports are not wired to a production router by this branch.
