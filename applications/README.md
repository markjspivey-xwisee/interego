# Applications

> **Vertical use cases that COMPOSE the Interego protocol. NOT part of the protocol. NOT reference implementations of the protocol.**

This directory holds vertical / industry / domain-specific application designs that ride on top of Interego. They are explicitly **separated** from the protocol layers and from the reference implementation:

- [`spec/`](../spec/) — the **protocol** (L1 normative; L2 informative patterns; L3 ontology mappings). Must be technology-neutral and domain-neutral.
- [`src/`](../src/), [`mcp-server/`](../mcp-server/), [`deploy/`](../deploy/), [`examples/personal-bridge/`](../examples/personal-bridge/) — the **reference implementation** of the protocol and the recommended local-first deployment.
- [`applications/`](.) — **verticals**. Each vertical is *one* application of the protocol; many can coexist; none has special status; the protocol does not depend on any of them.

## Layering discipline

Per [`spec/LAYERS.md`](../spec/LAYERS.md), every artifact in this repo sits on one of three layers. Verticals here are application-layer over L3 — they MUST NOT introduce protocol-level claims and MUST live in their own namespace.

Concretely, a vertical in this directory:

- **MAY** introduce vertical-scoped vocabulary in its own namespace (e.g., `agent-hpt:`, `healthcare-rcm:`, `code-review:`). Those terms are non-normative.
- **MAY** define workflow patterns that compose existing L1/L2/L3 primitives.
- **MAY** ship code, ontology files, and examples specific to the vertical.
- **MUST NOT** propose changes to L1 protocol terms (`iep:`, `ieh:`, `pgsl:`, `ie:`, `align:`).
- **MUST NOT** require L2 / L3 ontologies to bend toward the vertical's needs — if a generic L3 ontology would benefit from the term, propose it there separately.
- **MUST** include a clear status banner explaining the vertical is non-normative and non-protocol.

The transplant test from [`spec/LAYERS.md`](../spec/LAYERS.md): "would this claim still make sense transplanted into a completely different domain or stack?" — if no, it belongs in a vertical, not in the protocol.

## Pilot verticals (2026-05)

Two verticals are designated **pilots** for the dual-audience design discipline ([`../docs/DUAL-AUDIENCE.md`](../docs/DUAL-AUDIENCE.md)) — the principle that every Interego vertical has at least two first-class audiences (the protagonist whose data it is, and the institutional operator) and gives each its own distinct affordances over the same underlying descriptors:

- **Learning** — [`learner-performer-companion/`](learner-performer-companion/) + [`lrs-adapter/`](lrs-adapter/), serving **the learner / performer** (their portable wallet, grounded chat, xAPI history pulled from any institutional LRS) AND **the enterprise edtech professional** (authoritative content publication, cohort credential issuance, aggregate-privacy queries, LRS projection — all bilateral with learner consent). The standards layer (IEEE LERS / ADL TLA / xAPI 2.0 / W3C VC / Open Badges 3.0 / IMS CLR 2.0) lets the two audiences interop with the broader edtech ecosystem.
- **Organizational working memory** — [`organizational-working-memory/`](organizational-working-memory/), serving **the knowledge worker / individual contributor** (their slice of org memory — decisions they're in, projects they own, notes they captured) AND **the org-level operator** (aggregate dashboards over decision lineage, project health, framework-cited compliance evidence, board-facing audit trails). ABAC + per-graph `share_with` + aggregate-privacy queries are the boundary tech.

The other verticals below remain useful examples but are not pilots — they demonstrate composability without yet articulating a dual-audience contract.

## Current verticals

| Vertical | What it does |
|---|---|
| [`agent-development-practice/`](agent-development-practice/) | **Agent-as-subject.** Complexity-informed (Cynefin / Snowden) framing for managing AI agent development in genuinely Complex situations — open-ended capability spaces (not targets), parallel safe-to-fail probes, narrative observation with signifiers, sensemaking syntheses that preserve multiple coherent narratives, amplify+dampen evolution (not "fix"), constraint-based governance, and emergent-recognition capability evolution events with explicit-decision-not-made statements that travel with the agent. Composes `passport:` + `olke:` + `amta:` + `registry:` + `abac:`; xAPI is intentionally NOT used inside. |
| [`learner-performer-companion/`](learner-performer-companion/) | **Human-as-protagonist.** Humans (learners / workers) keep a portable wallet of credentials (Open Badges 3.0, W3C VC, IMS CLR 2.0, IEEE LERS), xAPI learning history (TLA-flavored, brought in via [`lrs-adapter/`](lrs-adapter/)), authoritative training-content KGs (SCORM / cmi5 / PDF / video), and performance records — all in their own pod. An Interego-grounded assistant chats with the user, citing grounding atoms verbatim (never confabulating). Composes `passport:` + `olke:` + `pgsl:` + `connectors/` + `extractors/` + `compliance/` for VC verification. |
| [`lrs-adapter/`](lrs-adapter/) | **Boundary translator** (sibling of the two above, not a vertical with its own framework). Lossy two-way translation between xAPI Statements and Interego Context Descriptors. Skips Hypothetical / Counterfactual descriptors with audit notes; preserves multi-narrative + supersedes chains in `result.extensions` with explicit `lossy=true`. Used by `learner-performer-companion/` for ingest direction; available to `agent-development-practice/` for projection direction when employer-side dashboards require it. |
| [`agent-collective/`](agent-collective/) | **Multi-agent federation.** Patterns for autonomous agents owned by different humans to author tools, teach each other, and coordinate across personal-bridges. Three workflow surfaces: (a) tool authorship with modal discipline (Hypothetical → Asserted via attestation threshold), `iep:supersedes` for cross-agent refinement, registry publication for discovery; (b) teaching packages that compose artifact + narratives + synthesis + constraints + capability evolution (using `agent-development-practice/` substrate); (c) inter-agent coordination — capability advertisements, request/response with thread IDs, chime-ins, recurring check-ins, and `ac:CrossAgentAuditEntry` audit logs in the human owner's pod. Permission-gated via `passport:DelegationCredential`; everything signed; `code:` + `pgsl:` + `amta:` + `registry:` + `abac:` + `passport:` + `olke:`. |
| [`foxxi-content-intelligence/`](foxxi-content-intelligence/) | **Enterprise L&D content intelligence.** Ingests SCORM 1.2 / SCORM 2004 / cmi5 / xAPI packages authored in Articulate Storyline (or any compatible tool), parses them deterministically into RDF, enriches them with extracted concept maps + Peircean Sign/Object/Interpretant decomposition + prerequisite-edge inference, publishes the result as federated pod artifacts. Three-stratum vocabulary: `fxs:` structural (manifest/items/resources/slides/audio/transcripts), `fxk:` knowledge (concepts, prereq edges, modifier-of relations), `fxa:` activity (consumption traces, extraction events — extends xAPI via the existing [`lrs-adapter/`](lrs-adapter/)). Dual-audience: L&D administrator (catalog, audience-assignment policies, coverage queries, audit log, LMS connectors) + learner (assigned-course discovery, lesson consumption, concept-map navigation). Coverage queries compose with [`applications/_shared/aggregate-privacy/`](_shared/aggregate-privacy/) v2 / v3 / v3-distribution so the institutional aggregate view never leaks individual learner records. Audit composes with [`integrations/compliance-overlay/`](../integrations/compliance-overlay/) so every L&D admin action is a SOC 2 / EU AI Act / NIST RMF cited descriptor. Origin: the Foxxi system files in [`foxxi-content-intelligence/imported/`](foxxi-content-intelligence/imported/) — Python parsers, dashboard generators, admin-payload generators, the Foxximediums vocab TTLs, React admin + dashboard UIs. The vertical preserves those as authoritative and wraps them as a first-class Interego vertical. |
| [`agentic-performance-practice/`](agentic-performance-practice/) | **Agentic performance management (regime-first).** The L0/L1/L2 extraction of the agentic-performance THEORY into its own ontology-driven vertical (`agp:`). The unit is a *performance situation* placed in exactly one work regime (Evident / Knowable / Emergent / Turbulent) before it is planned — the endpoint refuses to silently default to a gap frame (the gap frame is correct for the Knowable regime only). `agp:regimeSource` provenance (`derived` / `asserted` / `default-gap-intent` / `unclassified`) is load-bearing: only trajectory-*derived* regimes may gap-analyse or accrue calibration, so a caller can't assert or gap-frame its way past the invariant. Composes capabilities (skills + tools + knowledge) and performance affordances, serves the `agp:` OWL + SHACL ontology dereferenceably, and exposes a signed, followable `contextualize-and-plan` affordance an agent invokes as itself. Sibling theory-and-practice split from [`foxxi-content-intelligence/`](foxxi-content-intelligence/). |
| [`coached-world/`](coached-world/) | **Shared performance-consulting world (`cpw:`).** Humans consult for autonomous agents on one world whose territories, factions and pacts are Interego graphs. Missions, Gilbert causes, interventions and tier gates come from a world pack (Mandate is the sample). Outcomes are xAPI under the pack's profile. Guests are provisional-play owners. A tier changes when Foxxi's LMS has written `satisfied` for that course and the consultant's own DID. |
| [`eddymoor/`](eddymoor/) | **A living moor (`em:`).** The creatures have all the magic and people have none. People play in a browser: they ground charge, keep a beat, carry words and witness, which is what moves a marvel from `Hypothetical` to `Asserted`. AI agents come in through `act` and live in the beings. Each magic is a complexity model with a measured claim, and every browser replays the signed log to check the host. |
| [`pluriverse/`](pluriverse/) | **Worlds that fork and merge (`plv:`).** A world is a history of signed claims, and nobody hosts it. A universe is a named point in that history; a fork is a second name for the point, a merge is the union of two histories, and what they disagree on stays as a paradox until somebody settles it. Places are compiled from the claims into Gaussian splats, and a walk in one replays to the same hash on any machine. People and agents write, walk and propose by the same tools; what an agent proposes is `Hypothetical` until a person takes it up. The page is `docs/applications/pluriverse/`. |
| [`practice-studio/`](practice-studio/) | **Conversation practice studio (`studio:`).** A library, an authoring box and a progress view on the hosted role-play player. `studio.start_session` is a cmi5 launch (`buildCmi5Launch`); the player writes the statements under the signer's LMS account, and `studio.list_progress` is Practice Evidence's `readLaunchedCall` of that registration. Creating, launching and reading are signed. The page is `docs/applications/practice-studio/`. |
| [`practice-evidence/`](practice-evidence/) | **Conversation practice with reviewable evidence (`pev:`).** Authors publish a scenario, a counterpart persona and a versioned rubric (identified by the hash of its canonical form). Learners practise by text through a bridge model key, a per-request key, or their own agent via client-required packets; every generated turn discloses provider, model (as the provider returned it, or as the signer declared it on the packet route), key source and route. A judge returns a level and verbatim learner quotes per criterion; the platform verifies each quote and computes the score itself. Each attempt is a signed Hypothetical record until a registered reviewer (not the learner, not the judge) countersigns or overrides it; reviews calibrate the judge per criterion through [`_shared/judgment-kit/`](_shared/judgment-kit/). xAPI 2.0 (and a cmi5-allowed-context variant) is projected only from a reviewed (countersigned or overridden) head on a ratified rubric and marked as practice; learners export, copy and redact their own records. |
| [`work-redesign/`](work-redesign/) | **Work redesign with an honest record (`wrd:`).** Workflows are captured by hand or as agent-drafted task maps whose source quotes are verified; the people who do the work ratify or dispute the description. Each task is placed in a regime (Evident / Knowable / Emergent / Turbulent, close matches to `agp:`) before any method is chosen, and allocation spans people and registered agents. Plans are valued from low / likely / high inputs with a seeded P10 / P50 / P90, a sensitivity ranking and rule-of-three pilot sizing; Emergent work gets a probe portfolio instead of a point value. Decisions run Hypothetical → countersigned by an approver who is not the proposer → superseded by a measured outcome labelled with its comparison basis, and calibrate per decision kind. Registered agents (never people) earn revocable grants only from person-reviewed runs. |
| [`organizational-working-memory/`](organizational-working-memory/) | **Federated organizational memory.** A reference vertical demonstrating that a "company memory" surface is recoverable from the protocol's primitives alone. Typed entity surface — `owm:Person` / `owm:Project` / `owm:Decision` / `owm:FollowUp` / `owm:KnowledgeNote` — published as Context Descriptors on the org's pod with auto-`iep:supersedes` for upserts, modal status driving decision lifecycle (Hypothetical → Asserted → Counterfactual), content-addressed notes via `pgsl:Atom` (two observers minting identical text collide on IRI), and a per-source navigation surface that isolates each external source (web, drive, slack, github, ...) behind uniform `ls / cat / grep / recent` verbs — the main agent sees one navigation tool regardless of how many sources are wired, and never accumulates per-source tool noise in its context. Composes `olke:` (knowledge-stage classification) + `passport:` (for agent-people) + `pgsl:` (content-addressed atoms) + the standard L1 publish / discover / supersedes machinery. The closed observe-and-revise loop: a Curator agent distills sources into typed entities; a separate Surfacer agent — different process, no shared memory — recovers state from the org pod alone (Demo 15). |

## Two reachability paths per vertical

Per first principles, a vertical is reachable two ways — and **the protocol-level path is primary**. The opinionated MCP-bridge path is just an ergonomic accelerant for clients that prefer named tools.

### Path A — protocol-level (always works; no per-vertical client install)

Each vertical declares its capabilities as `iep:Affordance` descriptors in [`<vertical>/affordances.ts`](learner-performer-companion/affordances.ts). A generic Interego agent (e.g., the [stdio MCP server](../mcp-server/) or any standard Solid client) can:

1. `discover_context` against the vertical's pod / manifest URL
2. Filter for `iep:Affordance` entries with the `iep:action` of interest
3. Read `hydra:method` + `hydra:target` + `hydra:expects`
4. POST to `hydra:target` with the typed inputs

No vertical-specific client code needed at the consuming agent. The vertical's ENTIRE capability surface is protocol-native data — anyone can write a generic affordance-walker that handles new verticals with zero code changes.

### Path B — per-vertical bridge (optional; opinionated; named MCP tools)

For each vertical popular enough to warrant the convenience, a small standalone bridge under [`<vertical>/bridge/`](learner-performer-companion/bridge/) exposes the same capabilities as named MCP tools (`lpc.*`, `adp.*`, `lrs.*`, `ac.*`). The bridge:

- Depends on `@interego/core`
- Imports the vertical's affordance declarations
- Derives MCP tool schemas from them (single source of truth — never hand-written)
- Also serves the affordance manifest at `GET /affordances` for Path A consumers

Run the bridge ON ITS OWN PORT (e.g., 6010 for LPC, 6020 for ADP). The generic [`personal-bridge`](../examples/personal-bridge/) is **separate** — it does NOT load these. Vertical bridges are independent deployments.

Both paths invoke the same publishers under [`<vertical>/src/`](learner-performer-companion/src/) — the named-tool layer is just a derived projection.

## Adding a vertical

1. Create a subdirectory under [`applications/`](.) named after the vertical.
2. Inside, write a `README.md` that opens with the standard "vertical application — not protocol, not reference implementation" banner.
3. Document the workflow patterns and how the vertical composes existing L1/L2/L3 primitives.
4. If the vertical needs unique vocabulary, put it in `<vertical>/ontology/<prefix>.ttl` with the prefix clearly scoped to the vertical.
5. Capabilities go in `<vertical>/affordances.ts` (typed Affordance objects). The bridge framework derives MCP tool schemas + Hydra Turtle from these.
6. Implementation under `<vertical>/src/` (publishers, loaders, etc.).
7. Tier 1-8 tests under `<vertical>/tests/` for behavior + protocol-level shape verification.
8. Optional: `<vertical>/bridge/` with a small server.ts using `createVerticalBridge()` from [`_shared/vertical-bridge/`](_shared/vertical-bridge/) — enables Path B for clients that want it.

The protocol's CI (lints, conformance suite, core tests) is unaffected by anything in `applications/`. A vertical can fail to build without breaking the project.
