# Hosted ownership queue on the existing signed-domain runtime

`native-queue.ts` builds application data for the already installed
`signed-domain/v1` interpreter. Queue state persists privately on the owner's pod;
the existing hosted automation supplies bounded computation. No new service,
worker identity, credential, timer, relay interpreter or restart is required.
The local SQLite example remains a separate queue implementation rehearsal.

`nativeOwnershipDocuments(charter)` returns contract, definition and pending
genesis documents. Publish them privately through the authenticated connector,
read back their signatures, exact JSON digests and singular current CIDs, then
publish `catalog(actualRefs)` using those real references. Pass each artifact's
`turtleContent` as `publish_context.graph_content`: that writer adds the named
graph container. `graphContent` is standalone TriG for inspection and must not
be nested inside another named graph. Open that catalog
with `get_descriptor` or `render_hmd` and follow its advertised controls. Accept
the responsibility through a real authenticated action before queuing work.
The original duty time is retained separately from the new acceptance time.

Assignment, jobs, claim tokens, result references and authorization history share
one signed CAS state. Revocation or replacement racing completion changes that
same head and refuses the stale writer. A unique claim token is never reused.
An abandoned claim requires an explicit owner-authorized `recover(priorToken)`;
there is no automatic lease expiry. Recovery preserves work and duty age.
The profile bounds storage to 32 jobs and 64 claims.

## Signer-bound action authority

A receipt's actor string alone does not prove who authorized an action. Every
operation requires a separate `authority` evidence descriptor. Use
`nativeActionAuthorization(id, localAction, actor, priorAuthorizationDigest,
payload, observation)` to encode the exact intent, then publish it privately as
the actual authenticated actor. The document binds the application, action,
actor and exact payload, excluding only the authority descriptor's own URL.

The contract verifies that the authority's actual signer equals the actor and
that its predecessor digest equals the state's `authorizationDigest`. Each
successful transition advances that digest in the same CAS state. Old proofs,
payload substitutions and a forged actor with another signer's proof fail.
An authentic exact intent transported by another publisher remains authorized;
the proof establishes the author of the intent, rather than the messenger.
These are relay attestations of authenticated callers, not owner-held client
signatures or new credentials.

Use the current authority graph CID as `if_match` when superseding its prior
proof, then verify readback and an unforked head. Refresh the queue and obtain a
new action control before invocation. The native interpreter rechecks the exact
state head, action evidence, guard and authorization at submission, publishes
synchronously with CAS, and verifies the successor by full replay. A committed
publication followed by failed verification must be reconciled by readback,
never blindly repeated. Request and result evidence chains need the same CAS
publication discipline.

The shared runtime now passes flat `turtleContent` to the session publisher;
standalone `graphContent` and canonical JSON/digests remain unchanged. This fixes
new state publications once that runtime is deployed. Historical receipts can
still contain nested TriG from an older writer: their signed JSON and native
replay verify, while strict RDF dataset parsing rejects that old container.
Preserve those immutable receipts and distinguish source, deployment and actual
live readback evidence. For caller-published evidence and
the legacy research ledger, use flat Turtle and verify readback with an RDF
parser as well as the signature and JSON digest.

## Work and evidence

`enqueue` takes a current signed `hosted-ownership-audit-request`. Its typed
document identifies the state graph, stable job ID, source CID, duty, versioned
workload, original duty time, exact source reference/hash and bounded audit
parameters. `nativeAuditJobId` computes the semantic ID; the contract separately
rejects duplicate `(sourceCid, duty, workload)` tuples even under a changed ID.
The worker must verify the actual source, parameter bounds and scope before it
computes. A signed statement proves authorship and integrity, not factual truth.

`claim` binds the exact previously queued request and a new token. `finish`
requires the current token, active delegate and signer-bound result, including
the request digest and typed measurement shape/root. It retains successful or
discrepant measurements as `receipt-retained`, without declaring an independent
scientific result. The runtime verifies the receipt's authorship, shape and
binding; the hosted automation actually runs the fixed `auditPartition` function.
The result must identify its actual runtime and computation evidence in the
surrounding run record. Never synthesize a result when execution is unavailable.

The fixed audit checks n=7, d=5 enumeration and cut coverage. It verifies no
certificate inequalities, general theorem, novelty, official acceptance or
causality. Independent signed outcome cycles and cross-agent acceptance remain
zero. Reporting is separate: an existing result suppresses repeated work, and
only a real delivery observation may acknowledge a report.

Keep the legacy operational research ledger, its audit history, pending duties
and evidence intact; link this queue as the authority for queue assignment and
claims. Preserve the existing automation ID, cadence and research controller.
Never create another task merely to run or recover this queue.

## Validation

`npx vitest run integrations/tests/hosted-ownership.test.ts` exercises the real
generic interpreter and replay, including authority substitution/replay,
tuple deduplication, revoked and replaced actors, fenced recovery, malformed
result refusal, discrepancy retention and a result-versus-revocation CAS race.
Descriptor signature-verifier outputs in these tests are labeled doubles;
actual hosted execution requires separate signed readbacks and run receipts.
