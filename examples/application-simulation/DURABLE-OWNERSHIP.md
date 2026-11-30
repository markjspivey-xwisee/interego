# Durable delegate ownership (L3 composition)

Source requirement: [Anvisha's IC-agent criteria, 2026-11-28](https://x.com/anvisha/status/2126826598804643876).
An agent is not the system of record for its own job. A durable responsibility
is a signed application state and a charter defining scope, accountable owner,
independent issuers, one comparable measurement protocol, direction, threshold,
and phase deadline. A new delegate must accept the role; a transfer preserves
unfinished work, history, and the clock. The human owner can suspend it.

## Executable reference

`durableOwnership(charter)` emits the existing `signed-domain/v1` contract and
genesis data. It adds no kernel vocabulary, scheduler, databases, transport, or
special-case interpreter. The Application Lab resolves the signed catalog,
contract, state and replay; generic guards determine the authorized next
transition for the authenticated actor. The ordinary CAS preparation, signing
and publication path must commit changes in a hosted installation.

| Transition | Required authority/evidence |
| --- | --- |
| nominate / replace / revoke | Owner actor; replacement preserves in-flight state |
| accept | Nominated actor, separate from independent evidence issuers |
| establish-baseline | Measurement issuer, exact metric and protocol, typed observed value and window |
| plan | Accepted delegate, unused change ID and bounded intent |
| record-shipment | Deployment issuer, exact area, change ID and artifact digest |
| record-observation | Measurement issuer, same protocol, exact change and artifact, fresh window and typed value |
| record-report | Delivery issuer, exact change, measurement document digest, owner recipient |
| next plan | Prior report delivery recorded; all previous cycles retained |

`ownershipView(resolved, now)` is a deterministic, read-only projection over
the current catalog and completely replay-verified state. It exposes the
outstanding duty and its elapsed time, completed cycles, baseline-relative and
incremental differences. A regression remains visible even after a positive
first cycle; malformed/nonfinite measurements are unknown rather than wins.
Outcome differences are observations, not a causal estimate. A trusted issuer
must independently validate data quality, comparable windows, sufficient samples,
artifact contents and receipt semantics; cryptographic binding alone does not
establish truth. The fixed charter is illustrative, and cannot authorize external
writes by itself. DID nomination must be checked against an enrolled identity
and its actual grant by the hosting runtime; an IRI alone is not delegation.

## Verify

```sh
npm ci
npm run build:core
npm run build:leaves
npx vitest run integrations/tests/durable-ownership.test.ts
```

The acceptance trajectory covers owner-only assignment, independent issuer
allow-lists, copied evidence refusal, stale heads, handoff mid-cycle, revocation,
two outcomes including a regression, and cold reconstruction through complete
replay. It uses the existing offline fixture adapter: real canonical JSON
digests, **test-double** signatures and CIDs, zero external changes. It does
not prove hosted identity or authorization, actual delivery, production liveness,
or measured business improvement.

## Production composition (not implemented by this reference)

- Publish the contract and genesis using the existing signed application catalog
  with owner-authorized publisher and client signing grants. Map owners/delegates
  to actual DIDs and independently verify scope and revocation at every write.
- Use a Factory durable queue worker or another authorized harness to discover
  the current state and outstanding duty, claim via an atomic lease, deduplicate
  by state CID and action, and retry/reconcile on failure. Do not equate a
  heartbeat with completion. Re-read the authoritative head before action.
- Connect least-privilege external shipping, monitoring and communication
  adapters that actually emit independently signed evidence. On uncertain
  external outcomes, reconcile provider state before retrying; do not blindly
  repeat side effects.
- Make stale duties discoverable and route them through existing Interego
  inbox/notification mechanisms. Verify delivery and distinguish attempted
  notification from delivered report. Resolve forked or unavailable state rather
  than guessing or silently resetting deadlines.
- Pilot on one noncritical real workstream, measure outcomes for a predeclared
  observation horizon, include counter-metrics, costs and failures, and test
  takeover after a cold restart and a revoked actor. No claims of IC parity
  until that evidence exists.

The contract records external effects; it does not execute them. The
application is portable across agent runtimes because the signed state,
charter, evidence and receipts, not the conversation history, define the role.
