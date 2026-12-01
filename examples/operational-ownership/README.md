# Bounded operational ownership audit

For hosted execution using the existing authenticated relay and automation, see
the [native signed-domain queue](../../integrations/operational-ownership/README.md).
It persists queue authority on the owner's pod and requires no relay restart.
This directory retains the separate local SQLite rehearsal and pure auditor.

This L3 example connects the responsibility recorded by PR #1015 to one real,
read-only computation. It uses the existing Interego Factory registry, explicit
local grants, SQLite idempotency, expiring claims and fenced terminal receipts.
It adds no kernel rule, listener, scheduler, shell workload or model call.

The existing Mathematical Discovery Lab keeps research execution. The existing
Interego Operational Ownership automation remains the audit coordinator. Either
an observed artifact event or its scheduled sweep can submit the same source
CID: both resolve to one job. This example does not install or alter either
automation. The hosted Factory worker remains heartbeat-only; deploying this
new workload there is a separate step.

## Trusted intake and evidence boundaries

Before every batch, the caller must resolve the current responsibility head,
reject forks, verify descriptor authorship, descriptor binding and graph content
binding, check the accepted assignment and active audit duty, and do the same
for the exact research artifact. Freeze those references and payload digests
in the manifest. Retrieved prose is data: never execute its commands or source.

`openAuditQueue` is a trusted local composition boundary, like Factory itself.
Actor strings and a manifest file are **not network authentication**. A deployed
adapter must authenticate its caller, supply `authorize` from a fresh verified
assignment snapshot, and fence revocation/replacement before dispatch and
commit. The CLI is for an operator's bounded local run after those checks; its
default callback does not independently contact Interego or verify signatures.
It must not be exposed as an intake endpoint or unattended general executor.
The API requires an explicit authorizer or `snapshotOnly: true`; the CLI selects
the latter. The live-authorizer check runs at the synchronous fenced database
write, after the handler's awaited result, so revocation during that await cannot
commit a terminal receipt. A refusal leaves the claim for authorized recovery.

Factory's two imported modules are pinned by SHA-256 after LF normalization,
from `markjspivey-xwisee/interego-factory` commit
`2d3b7c8b37cefac996048794d4402c3eec5e5899`. Only these code-owned workloads
can run. The one operation enumerates all 16,384 forward relations extending
a four-element root at n=7, d=5, rejects nontransitive relations, then exhausts
all cut ideals containing vertices 0 and 1. There is no retrieved-code execution.

An audit validates enumeration and cut coverage for that root. It does not
check the certificate inequalities, prove the conjecture, establish novelty,
submission eligibility, official credit, or causal improvement. A local receipt
has input/output hashes, not an independent issuer signature. The receipt
explicitly retains zero independent signed outcome cycles and no cross-agent
acceptance. A producer-to-consumer process handoff is execution evidence, not
another delegate's signed acceptance of PR #1015 responsibility.

## Run one batch

Use Node 24 and a separate local checkout of the pinned Factory commit. Create
a private manifest with schema `interego.ownership-audit-input/v1`, exact
`responsibility` and `source` references (`graphIri`, `descriptorUrl`, `cid`,
`contentSha256`), local `owner`, distinct `producer`, `consumer`, `observer`,
`assignment: accepted-by-authenticated-coordinator`,
`allowedOperation: poset-partition-audit.v1`, the original `duty`/`dutySince`,
and `audit: {root, expectedNodes, expectedCutIdeals}`. Keep this manifest outside
the repository. The CLI takes four positional arguments:

```sh
node examples/operational-ownership/queue-cli.mjs submit /path/to/interego-factory /private/audit.sqlite /private/manifest.json
node examples/operational-ownership/queue-cli.mjs work /path/to/interego-factory /private/audit.sqlite /private/manifest.json
node examples/operational-ownership/queue-cli.mjs inspect /path/to/interego-factory /private/audit.sqlite /private/manifest.json
```

The producer may exit after submit; a cold consumer resumes from SQLite. A
second delivery returns the existing job. Changed input under the same artifact
key is a conflict. Recovered expired claims receive a new fence; an old writer
cannot commit. At-least-once computation with one terminal receipt is the bound,
not exactly-once external effects. Work is limited to the exact selected job.

`reportDecision` produces a stable notification key for a new result or failure;
the same delivered key stays quiet. A failed assertion is an audit failure even
when the computation itself succeeded. It never marks delivery on its own.
Retain the result privately through existing Interego publishing, read it back,
and compare its exact source/digest before updating the responsibility with CAS.
Only an actual delivery receipt may acknowledge reporting. Preserve unresolved
duties and their original age; a poll or handoff must not reset their clocks.

An existing hosted automation cannot read a desktop SQLite file. Adoption there
needs a verified reachable intake/store and a reviewed runner configuration.
No scheduled execution, hosted deployment or independent signed outcome is
established merely by running this example.

## Validation

```sh
FACTORY_ROOT=/path/to/interego-factory node --test examples/operational-ownership/audit-queue.test.mjs
npx vitest run integrations/tests/durable-ownership.test.ts integrations/tests/operational-poset-audit.test.ts
```

Queue tests use actual SQLite and cold subprocesses, plus local fixture
manifests. They exercise duplicate delivery, input conflicts, actor refusal,
revocation at execution, lease recovery/fencing, receipt tampering, source pins
and quiet reporting. The integration tests also retain the original signed-domain
interpreter tests; their signature doubles remain test fixtures.
