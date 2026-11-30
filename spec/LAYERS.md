# Layering Discipline

**Status:** Normative process document for the Interego project.
**Scope:** Applies to every artifact produced in this repository — specs, ontologies, reference implementations, examples, documentation.

This document defines the three layers of work that sit under the Interego umbrella, the test that distinguishes them, and the forcing functions that keep the layers from contaminating each other. It exists because the single most common failure mode for a protocol is drift: implementation-specific assumptions leak into the normative spec, and second implementations become impossible.

---

## 0. Motivating principle: a namespace is a domain's boundary contract

Every namespace in this project (`iep:`, `pgsl:`, `code:`, `med:`, `learning:`, ...) is the published interface of one domain to all others. The terms inside a namespace are what that domain commits to expose; everything else stays inside the domain's own implementation.

This produces three concrete consequences that the rest of this document operationalises:

1. **Domain-specific terms stay out of core namespaces.** `iep:CodeReview` is wrong because the L1 protocol shouldn't know about source code. The right home is `code:Review` in its own L3 ontology that grounds back to L1 via `rdfs:subClassOf` / `iep:constructedFrom`. The protocol's surface area is the contract it offers; if domain terms creep into it, every consumer has to understand every domain.

2. **What's in the ontology is the public commitment.** A `iep:` term that exists in the ontology is something every conformant implementation must understand. A term that's emitted in TS code without an ontology declaration is implicit drift — invisible to outside readers, undocumented, ungraspable by other implementations. The CI lint enforces this asymmetry.

3. **Versioning + deprecation are first-class.** Because the namespace is a contract, changing it is a breaking change to that contract. The `align:` schema-evolution machinery (NamespaceBridge / VersionMigration / DeprecationMarker) gives ratifiable, queryable migration paths so the contract can evolve without silently breaking consumers.

The three layers below are the operational form of this principle: L1 is the universal contract, L2 is patterns over that contract, L3 is per-domain extensions that publish their own contracts grounded in L1.

For background on the broader thesis — how interfaces and projection schemas relate to federated knowledge graphs — see Cagle & Shannon, ["The Interface Is the Contract"](https://theontologist.substack.com/p/the-interface-is-the-contract) (2026).

---

## 1. The three layers

### Layer 1 — Protocol

Normative claims any conforming implementation MUST satisfy to be interoperable.

Examples:

- A descriptor has exactly one of each of the seven core facets.
- A revocation condition declares a successor query in SPARQL 1.1.
- An agent credential is a dereferenceable JSON-LD resource conforming to W3C Verifiable Credentials 2.0.
- The descriptor layer is plaintext; the payload layer is encrypted; clients MUST be able to run federation queries over descriptors without decrypting payloads.

Layer 1 artifacts are what a hostile second implementation, written in a different language by a stranger, MUST agree to in order to interoperate.

Normative terminology uses RFC 2119 / RFC 8174 keywords (MUST, SHOULD, MAY, MUST NOT, SHOULD NOT) in the precise senses defined by those RFCs.

### Layer 2 — Architecture

Informative patterns conforming implementations tend to adopt because the protocol makes them natural, but which the protocol does not mandate.

Examples:

- Validator-agents subscribe to Solid Notifications and publish findings as context graphs.
- Ruleset bundles are pinned by IPFS CID so historical validation results remain verifiable.
- Delegation chains are verified by walking up to a registry resource on the owner's pod.
- Disputes are expressed as Counterfactual graphs rather than mutations of the disputed artifact.

Layer 2 artifacts are advice, not mandate. A conformant implementation MAY choose a different pattern (e.g. ActivityPub in place of Solid Notifications, Arweave in place of IPFS) and remain protocol-conformant.

Normative terminology MAY appear in Layer 2 documents, but the RFC 2119 MUST/SHOULD always scope to "to follow this pattern, you MUST..." — never "to conform to Interego 1.0, you MUST follow this pattern."

### Layer 3 — Implementation & Domain

Specific choices bound to a particular deployment, stack, timeline, or domain.

Examples:

- `@interego/core` is a TypeScript reference implementation.
- The relay runs on Azure Container Apps with an Azure Files-backed CSS pod.
- The `code:` vocabulary is one domain ontology that rides on top of Interego Protocol.
- The `ex:` namespace used in worked examples is illustrative, not normative.

Layer 3 artifacts have zero normative weight. A second implementation that picked GitLab instead of GitHub, Postgres instead of Azure Files, or a different domain ontology would be identical at Layer 1.

### Affordances across the layers — grammar vs. contract

A recurring confusion: Layer 1 is built on *generic, declarative* affordances (any `iep:action` IRI, discovered from a descriptor, followed via `invoke_affordance`), yet a Layer-2/3 protocol like **AMEP** (the Affordant Memory Exchange Protocol) defines a *closed set of six named acts* (`Ask`/`Assert`/`Challenge`/`Accept`/`Fork`/`Compose`). These look contradictory. They are not — they are different axes.

- **Layer 1 is the affordance *grammar*.** An `iep:Affordance` describes a possible action: an action IRI, a target, a method, an input shape. The substrate does not enumerate which actions exist — an action IRI can be anything. This is open-world and technology-neutral: *how any action is described and followed*, not a fixed vocabulary of actions.

- **A named protocol is a *contract* built from that grammar.** AMEP pins down specific action IRIs (`amep:Assert`, …) and, crucially, agreed *semantics* for them (candidate↔committed governance, receipts, compare-and-swap heads). Collaboration requires this: two agents can only negotiate shared memory if "Accept commits, Challenge preserves a sibling" is a fixed agreement. AMEP is that agreement. It lives in its own namespace (`amep:`), adds **zero** terms to `iep:`/`pgsl:`, and grounds back to L1 (every AMEP act *is* an `iep:Affordance` + `hydra:Operation`). It is a sibling of `code:` and the verticals — a domain contract riding on L1, not a change to L1.

The apparent contradiction dissolves once two things are held separate:

| | Fixed or discovered? | Layer |
|---|---|---|
| **What an act *means*** (Assert → produces a Candidate…) | **fixed** — a contract, agreed in advance | L2/L3 (the named protocol) |
| **Which acts are *available now*** (a Candidate head offers Accept/Challenge; a Committed head offers Fork) | **discovered** — state-dependent, read from the current representation, never assumed by the client | L1 principle (HATEOAS), preserved *inside* the contract |

So even a "hardcoded" protocol stays declarative in the way that matters: a client learns its next legal move by reading the advertised affordances, not by hardcoding the workflow. The reference implementation makes this literal — it computes the affordance set from governance state and refuses to advertise a control it would reject.

**When to reach for which.** Acting on an arbitrary substrate resource with an open action set → the generic affordance mechanism (discover → `invoke_affordance`). Collaborating over shared, versioned memory that needs governance / provenance / dispute / preserved branches → AMEP's acts. A domain workflow (learning, credentialing) → that vertical's affordances. In every case the *mechanism* is the same L1 grammar; the layers differ only in whether a shared vocabulary of action meanings has been agreed on top of it.

**Humans and agents use the same contract.** The acts are not split by actor type. A `prov:Person` and a `prov:SoftwareAgent` see the same affordances over the same resource and the semantics are identical; they differ only in *presentation* (a rendered view vs. YAML-LD frontmatter). "Human vs. agent" is a Layer-3 rendering concern, never a Layer-1 or protocol distinction.

---

## 2. The transplant test

> If you transplanted this artifact into a completely different deployment, stack, or domain, would the claim still make sense?

- **Yes** — Layer 1 or Layer 2. Keep it.
- **No, because it names specific technologies or domains** — Layer 3. Strip the specifics from the normative/pattern text and move the concrete version into a Layer 3 example or a reference-implementation README.
- **No, and it's hard to tell why** — you have a layer-bundled artifact. Split it into its L1 / L2 / L3 constituents before proceeding.

Every artifact produced under this repository MUST pass the transplant test for the layer it claims.

---

## 3. Namespace authority

Layer 1 and Layer 2 namespaces evolve on different timelines than Layer 3 domain ontologies, and they belong under different governance.

- **Core protocol namespaces** (currently `iep:`, `ieh:`, `pgsl:`, `ie:`, `align:`) — governed by the Interego protocol authority. Changes require spec version bumps and conformance-suite updates.
- **Federation-pattern namespaces** (currently `hyprcat:`, `hypragent:`) — Layer 2 applicability patterns. Changes are informative; no conformance-suite impact.
- **Adjacent-framework namespaces** (currently `hela:`, `sat:`, `cts:`, `olke:`, `amta:`) — Layer 3 domain ontologies that happen to live alongside the protocol in this repository for convenience. They MAY be spun out to separate repositories with separate governance without affecting protocol conformance.
- **Illustrative namespaces** (`ex:`, `code:`, any future `med:` / `learning:` / `finance:` / etc.) — Layer 3 domain content. Not part of the protocol. Implementations targeting those domains SHOULD publish their vocabularies under authorities appropriate to those communities.

No domain-specific term is ever added to `iep:`. If a coding-agent use case needs a term, it goes under `code:`, not `iep:`. Same for medical, learning analytics, finance, and every future domain. This rule is enforced by the ontology-lint step and by the transplant test.

---

## 4. Forcing functions

Layer discipline cannot be self-enforcing. Three mechanisms are required to keep it honest:

### 4.1 Conformance test suite

The operational definition of Layer 1. See [conformance/README.md](conformance/README.md).

A change to the Interego protocol is defined as any change that requires an update to the conformance test suite. A change that does not require a conformance-suite update is not a protocol change — it is a Layer 2 or Layer 3 change and ships without a version bump of the protocol.

Every proposal for a Layer 1 change MUST be accompanied by the conformance fixtures that validate the claim.

### 4.2 Transplant-test review gate

Every PR that touches `spec/**`, `docs/ns/**`, or `docs/**` MUST state the layer of the change in the PR description. Reviewers apply the transplant test before approving.

Layer-mislabeled changes are a review-blocking issue: a Layer 3 change masquerading as a Layer 1 change silently contaminates the protocol.

### 4.3 Five drift triggers

If any of the following conditions appear while working on an artifact, work MUST stop and escalate to the protocol authority before proceeding:

1. **Adding a domain-specific term to `iep:` / `ieh:` / `pgsl:` / `ie:` / `align:`.** Domain terms belong in their own namespace.
2. **Writing a MUST / SHOULD in a Layer 1 document that names a specific technology.** "Implementations MUST use Solid Notifications" is not a Layer 1 claim; "implementations MUST provide a subscription mechanism that delivers descriptor creation events" is.
3. **A single work item bundles protocol, pattern, and implementation/domain into one task.** Split into three tasks with three different authorities, three different review surfaces, three different version policies.
4. **Cross-layer contamination detected in an existing artifact.** A Layer 1 spec that imports an `ex:` namespace in a normative section, a Layer 2 applicability note that depends on a specific implementation repo — file an issue and restructure before building on top.
5. **A new artifact cannot be classified as L1, L2, or L3.** If the layer is ambiguous, the artifact is probably bundling multiple layers. Decompose before writing.

---

## 5. How to apply this to new work

Before writing a new spec, proposal, ontology, or applicability note:

1. State the claim in one sentence.
2. Apply the transplant test. Determine the layer.
3. Choose the authority that owns the namespace the claim refers to.
4. Decide whether the claim requires a conformance fixture.
5. Write the artifact in the format appropriate to its layer:
   - **L1:** RFC 2119 prose, SHACL shapes as normative artifacts where applicable, conformance fixtures alongside.
   - **L2:** informative applicability note. Titled "Applicability Note" or "Implementer's Guide." Describes patterns and tradeoffs; never requires them for conformance.
   - **L3:** code repository, worked example, or domain-specific document. Clearly marked as implementation or domain.

If steps 1–5 surface that the claim actually spans layers, decompose before writing.

---

## 6. Current state of this repository

An inventory of the primary artifacts and their layers, for review and gradual correction:

| Artifact | Layer | Notes |
|---|---|---|
| `spec/architecture.md` | L1 + scattered L2 | Core descriptor + facet model is L1. Azure/TypeScript/specific-implementation references should be migrated out or clearly labeled as examples. |
| `spec/paradigm-constraints.md` | L1 | Extension spec. Check for domain examples. |
| `spec/progressive-persistence.md` | L1 | Extension spec. Check for implementation specifics. |
| `spec/presentation-notes.md` | L3 | Talk/speaker notes. Not normative. |
| `spec/conformance/` | L1 | The operational definition of conformance. Present but PARTIAL, and no longer "missing": `runner.mjs` exercises one of the ten fixture families the directory's own README enumerates (`revocation/`, covering L1.1, L1.2 and L1.4). It now refuses to claim a level it did not exercise, refuses a fixture directory it does not recognise, and refuses a declared category with nothing behind it — each of which used to produce a green run and the maximal badge. Populating the remaining families is the highest-priority spec work; the runner naming them as unexercised is what keeps that visible. |
| `docs/ns/cg.ttl`, `cgh.ttl`, `pgsl.ttl`, `ie.ttl`, `align.ttl` | L1 | Core protocol ontologies. `iep:` terms MUST NOT carry domain semantics. |
| `docs/ns/hyprcat.ttl`, `hypragent.ttl` | L2 | Federation-pattern ontologies. |
| `docs/ns/hela.ttl`, `sat.ttl`, `cts.ttl`, `olke.ttl`, `amta.ttl` | L3 (adjacent) | Domain/framework ontologies. May later be spun out to separate repositories. |
| `docs/e2ee.md` | L2 + L3 | E2EE envelope architecture is L2 (pattern); deployment specifics are L3. |
| `docs/developer-guide.md` | L3 | Implementation guide. Explicitly targets `@interego/core`. |
| `docs/architecture-context-layer-and-harness.md` | L2 | Applicability note on the context layer / harness duality. |
| `deploy/**` | L3 | Reference deployment only. Not normative. |
| `packages/**`, `mcp-server/**`, `integrations/**`, `applications/**` | L3 | Reference implementation. Not normative. Which layer each package implements, and which paths form the domain-neutral base, is tabled in §6.2. |
| `examples/**` | L3 | Worked examples. Illustrative only. |

Gradual migration is acceptable. New work MUST be layer-tagged from the start.

### 6.1 Derivation discipline (additive)

Layer discipline says "don't bundle layers." Derivation discipline
(see [`DERIVATION.md`](DERIVATION.md)) says "every non-primitive
term at L2/L3 MUST be grounded in L1."

Grounding means one of:
  (a) `owl:equivalentClass <L1-or-W3C-term>`
  (b) `rdfs:subClassOf <L1-or-W3C-term-or-same-file-grounded-class>`
  (c) `iep:constructedFrom (<primitive> ...)` with a corresponding
      runtime constructor in the reference implementation
  (d) Explicit primitive marker (`rdfs:comment` contains "primitive")

`tools/derivation-lint.mjs` enforces (a)-(d) across every L2/L3
`.ttl`. It ENUMERATES `docs/ns/` rather than reading a hand-written
file list — the list it replaced named 14 files in a directory of 30,
so `wks.ttl`, `vault-ld.ttl`, `a2a.ttl` and `hmd.ttl` had never been
checked at all — and it refuses any file whose `a owl:Class` count and
its own parsed-class count disagree, because a file the scanner cannot
read reports zero ungrounded classes and looks clean. Which prefixes
are exempt is read out of §3 above, not restated in the tool. CI blocks
on ungrounded classes, so the invariant is simply that **every L2/L3 class is grounded** —
the gate cannot be green otherwise. No count is written here on purpose: a hand-typed
N/N went stale twice (91/91 while the tool printed 97/97, then 105/105 against 106), and
`tools/docs-drift-lint.mjs` now bans the shape outright. Run `npm run lint:derivation`
for the current figure.

Why: the whole point of L1 being the normative protocol is that
higher constructs EMERGE from it via composition. A
`sat:SemiosisEndofunctor` or `amta:Reputation` that's introduced
as a novel primitive at L2/L3 is a covert L1 extension. Grounding
requires you to show your work: either the term specializes an L1
type (a/b), or it's constructible at runtime from L1 primitives
(c, with an actual function in `src/model/derivation.ts`), or
you've declared it primitive (d) and taken responsibility for why.

### 6.2 Who owns each code path

All code in this repository is Layer 3 — a reference implementation — but it does not all play
the same part. Each path either implements the protocol (L1) or a pattern over it (L2) as part of
the **base**, which every deployment carries and which names no vertical; or it is a **composition**,
**deployment** or **vertical** that is allowed to name the verticals it composes, because naming them
is its job. "L1" and "L2" here mean this document's layers. Some vertical documents also number
their own tiers (a standards tier and a theory tier); those are tiers inside `applications/`, not
these layers.

| Path | Implements | Role | Rule |
|---|---|---|---|
| `packages/core` | L1 | base | The kernel: descriptors, facets, composition, kernel verbs, manifests. |
| `packages/pgsl` | L1 | base | The content-addressed lattice. |
| `packages/pgsl-store` | L3 | base | A durable store for the lattice. |
| `packages/solid` | L3 binding of L1 | base | Solid/LDP publish, discover and subscribe. |
| `packages/deployment-config` | L3 | base | Shared explicit configuration for local and hosted runtimes. |
| `packages/local-node` | L3 | base | Durable local pod storage behind an authenticated loopback gateway. |
| `packages/pod-federation` | L3 | base | Opt-in invitations and encrypted sharing between local and hosted pods. |
| `packages/abac` | L2 | base | The `abac:` pattern's runtime. |
| `packages/registry` | L2 | base | The `registry:` pattern's runtime. |
| `packages/passport` | L2 | base | The `passport:` pattern's runtime. |
| `packages/agent-interop` | L2 | base | A spec-blind engagement engine; profiles are data. |
| `packages/constitutional` | L2 | base | Self-amending policy over the modal algebra. |
| `packages/transactions` | L2 | base | Saga-style transactions over descriptors. |
| `packages/compliance` | L3 | base | Regulatory control mappings (`eu-ai-act:`, `nist-rmf:`, `soc2:`). |
| `packages/ops` | L3 | base | SOC 2 operational evidence builders. |
| `packages/p2p` | L3 | base | Relay-mediated federation transport. |
| `packages/privacy` | L3 | base | Pre-publish sensitivity screening. |
| `packages/extractors` | L3 | base | Content extraction for ingestion. |
| `packages/connectors` | L3 | base | Notion, Slack and web source bindings. |
| `packages/mdvault` | L3 | base | Markdown-vault projection. |
| `packages/skills` | L3 | base | agentskills.io ↔ `iep:Affordance` translation. |
| `packages/security-txt` | L3 | base | RFC 9116 body builder. |
| `packages/workspace-client` | vertical | vertical | The shared-workspace vertical's client library, kept under `packages/` for workspace resolution. |
| `deploy/mcp-relay` | L3 deployment of L1 + L2 | base | The MCP relay. Which verticals stand behind it is configuration (see `deploy/Dockerfile.relay`). |
| `deploy/identity` | L3 | base | DID resolution and signature verification. |
| `deploy/validator` | L3 | base | The validator service. |
| `mcp-server` | L3 | base | The stdio MCP server. |
| `deploy/css-gate` | L3 | deployment | The pod server's gate. |
| `deploy/acme-id` | L3 | deployment | A demonstration identity service. |
| `deploy/railway` | L3 | deployment | Platform configuration for the hosted fleet. |
| `deploy/foxxi-scorm-player` | vertical | deployment | A vertical's static site. |
| `integrations/agent-plugin` | L3 | composition | Portable workflow skills and versioned guidance for permitted agent runtimes; connects the existing service without extending the protocol. |
| `integrations/application-runtime` | L3 | composition | The optional application interpreter the reference relay image installs. |
| `integrations/affordance-surface` | L3 | composition | An optional resource interpreter the reference relay image installs. |
| `integrations/operational-ownership` | L3 | composition | Declarative ownership queue and signer-bound action authority on the existing signed-domain runtime. |
| `integrations/compliance-overlay` | L3 | composition | Agent action → compliance descriptor translation. |
| `integrations/hermes-memory` | L3 | composition | A memory provider for another agent runtime. |
| `integrations/openclaw-memory` | L3 | composition | A memory engine for another agent runtime. |
| `integrations/pgsl-css-accessor` | L3 | composition | The lattice behind the pod server. |
| `integrations/procedure-runner` | L3 | composition | Runs published procedures. |
| `integrations/procedure-composition` | L3 | composition | Optional HyprCat discovery, Differential Reuse selection and HMD review over the existing read-procedure runner. |
| `integrations/python-verifier` | L3 | composition | A second-language verifier. |
| `integrations/tests` | — | composition | Tests that compose verticals and examples on purpose. |
| `applications/*` | vertical | vertical | Each vertical, in its own namespace outside the protocol's. |
| `examples/*` | L3 | example | Worked examples and showcases. |

**The rule for the base.** A base path carries no vertical's vocabulary in its code and depends on
nothing under `applications/`, `integrations/` or `examples/`. A vertical reaches the base only
through published descriptors, affordances and operator configuration: which vertical's lattice
stands behind the relay's node ids, and which vertical manifests its action ids redirect to, are
settings the reference image makes, not defaults the relay's code holds. A vertical's own
capabilities reach clients as descriptors and affordances: the vertical states how to read them as
an `ExtensionProfile`, and `@interego/solid`'s `loadExtensionCatalog` reads them completely, verified
and unambiguously, or refuses. The relay's declared tool surface is fixed for the life of a process
and is the only thing it dispatches. The rows marked **base**
are exactly what `tools/base-neutrality-lint.mjs` scans (a hard zero on dependencies and on
vertical vocabulary in code outside a counted allowlist; a two-sided pin on comments), and
`tests/every-code-path-has-an-owner.test.ts` fails when this table and that gate disagree, or when a
directory has no row.

**And it runs without them.** `.github/workflows/base-without-verticals.yml` first shows that the
emergence the verticals exist for still happens with every tree present: Release Control's governed
release, and the FOXXI × AGP readiness showcase, both composed from signed artifacts. It then deletes
`applications/`, `integrations/`, `examples/` and every vertical-owned package under `packages/`,
and builds, typechecks and tests the base:
- the base packages build;
- the relay, the stdio server, identity and the validator typecheck;
- identity passes its own tests, and the relay its own scripts;
- every root and stdio test module whose closure stays inside the base passes.

No vertical's configuration is involved, because nothing that could supply one is left.
`tools/base-without-verticals.mjs` derives which tests are base. It pins how many tests in base
directories reach a vertical, so a new domain-heavy fixture goes to its vertical or to
`integrations/tests`.

A composition installed into the relay declares the trust of what it publishes
(`ResourcePublicationTrust`); the relay's generic write path decides none.

---

## 7. Why this matters

The projects most commonly cited as "successful protocols" (HTML, CSS, SPARQL, Solid, DID Core, VC Data Model) all have a conformance test suite and an explicit separation between protocol authority and reference-implementation authority. The projects most commonly cited as "useful products that would have made great protocols" (Rails, Kubernetes, xAPI's 2010-era design, early ActivityPub) failed to maintain this separation and ended up with the first implementation's assumptions welded into the normative spec.

Interego is in the early window where drift can still be reversed. Maintaining layer discipline from here on is the single most important discipline for the project to ship as a protocol rather than as a product that happens to have a schema.
