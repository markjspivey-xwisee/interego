# Foxxi content intelligence, learner surface: every affordance

Derived from `applications/foxxi-content-intelligence/affordances.ts` by `tools/build-skills.ts`; the skill is [SKILL.md](SKILL.md). 102 affordances.

## `foxxi.i2idlx_classify`

**Classify an RDF draft**

Run the fixed q-classify query and pinned category-disjointness checks. Derived types remain Hypothetical; this is not full OWL consistency checking.

- Action: `urn:iep:action:foxxi:i2idlx-classify`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/classify` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `graph_content` | string | yes | Inline instance-only Turtle, at most 64000 UTF-8 bytes and 512 triples. No caller schema, inference-changing axioms, paths, remote graph URLs, custom shapes or executable queries. |

## `foxxi.i2idlx_validate`

**Validate an RDF draft**

Run the existing native SHACL Core validator and check classified concept existence against the pinned glossary. Unsupported constraints fail closed.

- Action: `urn:iep:action:foxxi:i2idlx-validate`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/validate` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `graph_content` | string | yes | Inline instance-only Turtle, at most 64000 UTF-8 bytes and 512 triples. No caller schema, inference-changing axioms, paths, remote graph URLs, custom shapes or executable queries. |

## `foxxi.i2idlx_peer_term`

**Look up a peer term**

Look up an exact IRI in the pinned publisher-label and mapping-target evidence. A miss means unconfirmed in this snapshot, not nonexistent.

- Action: `urn:iep:action:foxxi:i2idlx-peer-term`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/peer-term` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `iri` | string | yes | One absolute HTTP(S) term IRI, at most 2048 UTF-8 bytes. This operation does not fetch the supplied IRI. |

## `foxxi.i2idlx_source_version`

**Check the upstream source version**

Compare the pinned glossary release with the canonical scheme fetched now. An outage returns unavailable; no snapshot is automatically upgraded.

- Action: `urn:iep:action:foxxi:i2idlx-source-version`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/source-version` (served by a bespoke route; not through the bridge's MCP endpoint)
- Inputs: none

## `foxxi.i2idlx_authored_catalog`

**Read the authored glossary catalog**

Read the deployment-owned Hypothetical authored layer with origin and source binding. No canonical source edit, ratification, learner claim or publication occurs.

- Action: `urn:iep:action:foxxi:i2idlx-authored-catalog`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/i2idlx/authored-catalog` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`
- Inputs: none

## `foxxi.i2idlx_authored_rdf`

**Read authored glossary RDF**

Read the deployment-owned Hypothetical authored layer with origin and source binding. No canonical source edit, ratification, learner claim or publication occurs.

- Action: `urn:iep:action:foxxi:i2idlx-authored-rdf`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/i2idlx/authored.ttl` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `text/turtle`
- Inputs: none

## `foxxi.i2idlx_authored_shapes`

**Read the canonical and exact-authored reference shapes**

Read the deployment-owned Hypothetical authored layer with origin and source binding. No canonical source edit, ratification, learner claim or publication occurs.

- Action: `urn:iep:action:foxxi:i2idlx-authored-shapes`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/i2idlx/authored-shapes.ttl` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `text/turtle`
- Inputs: none

## `foxxi.xapi_profile_add`

**Add an xAPI Profile to the profile server**

Add a version of an xAPI Profile as yourself, by its contents (profile) or by the https address it is published at (uri), when that address is on a host this deployment fetches from (profiles.adlnet.gov, raw.githubusercontent.com and w3id.org unless the operator set others); a profile published anywhere else is sent by its contents. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. The version becomes a holon in a public PGSL lattice with its exact document as content, and its RDF is projected from that; it is then queryable at /sparql in a named graph whose IRI is the version's IRI, in the default graph if it is the profile's current version, and usable by id at /validate_templates and /validate_patterns. The first agent to add a profile IRI is the one who adds later versions of it. Up to 256 KB and 6,000 triples per version.

- Action: `urn:iep:action:foxxi:xapi-profile-add-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-profiles/add` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, profile?: <the profile document>, uri?: "https://…" — exactly one of the two }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.xapi_profile_remove`

**Take an xAPI Profile down from the profile server**

Take down a profile you added (every version) or one version of it, named by iri. The operator may take down any. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. The lattice is append-only: the removal is what is recorded, the server stops answering from the profile, and the earlier holon stays addressable. This deployment's own profile cannot be taken down.

- Action: `urn:iep:action:foxxi:xapi-profile-remove-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-profiles/remove` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, iri: <profile or version IRI> }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.xapi_profile_draft`

**Write or edit a draft of an xAPI Profile**

Open, read, edit or discard your draft of an xAPI Profile, in xAPI Profiles 1.0 JSON-LD. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. Name the profile by its IRI. With nothing else, the draft is opened (or read): empty for a new profile, or the current version copied into a new version for one already held, which is how a published profile is revised. An IRI on this deployment is under {base}/xapi/profiles/p/ (for example {base}/xapi/profiles/p/my-profile), and then the profile, its versions and every term you give an IRI beneath it are served at their own addresses; an IRI on your own domain is accepted too and is read through the resolve affordance. Edit with any of: document (replace the whole profile document), set (prefLabel, definition, seeAlso, author, conformsTo), put ({ concepts, templates, patterns }: each entry is added, or replaces the one with its id; inScheme is set to the draft's version for you), remove (ids of concepts, templates, patterns or examples), version (the IRI of the version being written), examples ({ statements: [{ id?, follows: [template IRIs], statement }], sequences: [{ id?, pattern, statements: [statements or example-statement ids] }], replace? }) and external (terms another publisher defines that your templates name: [{ id, type }]). Examples are not part of the profile document; they are kept beside it, and the lint needs them. Examples are yours while the draft is open and become public when you publish: they are kept in the public lattice with the version and served to anyone, unsigned, at {base}/xapi/profiles/examples?iri=<version IRI>. Write them with made-up actors; do not paste a real person's statement (name, mbox, account) into one. Every answer carries the whole draft and the lint's findings. Drafts are working state held in memory: one that matters should be kept from the answer, and can be sent back whole as document and examples. Without profile, the answer lists the drafts you have open. Up to 256 KB of document and 512 KB of examples; 10 drafts per agent, 100 on the server.

- Action: `urn:iep:action:foxxi:xapi-profile-draft-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-profiles/draft` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, profile?: <profile IRI>, version?, document?, set?, put?, remove?, examples?, external?, discard?: true }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.xapi_profile_lint`

**Lint an xAPI Profile draft**

Check a profile before it is published and get findings a writer can act on: each names the term, where in the document it is, what is wrong and what to change. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. Name your draft by profile, or send any document with its examples to lint without keeping it. No findings means: the profile and every concept, statement template and pattern has a label and a definition and an inScheme equal to the version being written; every verb, activity type, attachment usage type and extension a template names is declared in the profile, declared by another profile held on this server, or listed as an external term; every extension has an inlineSchema or a schema, and not both; no two templates have the same determining properties; every rule's location and selector is JSONPath the specification allows; every pattern states exactly one of sequence, alternates, optional, oneOrMore and zeroOrMore, names only templates and patterns of the profile and does not contain itself; every statement template has an example statement that the specification's validation says follows exactly the templates the example claims; and every primary pattern has an example run that the specification's pattern matching accepts as one complete pass. The examples are judged by the same processor a published version is validated with. A draft is linted as the version it would be published as: parts an earlier version had that the draft leaves out appear in it as deprecated.

- Action: `urn:iep:action:foxxi:xapi-profile-lint-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-profiles/lint` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, profile?: <profile IRI of your draft> — or document: <a profile document>, examples?: { statements, sequences }, external?: [{ id, type }] }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.xapi_profile_publish`

**Publish a draft as a version of an xAPI Profile**

Publish your draft of a profile as a version. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. Refused with the findings (422) unless the lint has none. On publication the version's generatedAtTime is set to that moment, and when the profile already has a version here the new one states wasRevisionOf it. A published version is immutable: it is never replaced, adding the same version again is refused, and its author cannot take it down. What an earlier version had that this one leaves out (a concept, a statement template, a pattern) is carried into the new version marked deprecated, so its IRI still resolves and says so; a deprecated template or pattern judges no statements. The version becomes a holon in the public lattice with its document and examples, is queryable at /sparql, usable by its IRI at /validate_templates and /validate_patterns, and served by the resolve affordance. The draft's examples are published with it and from then on are public: anyone can read them, unsigned, at {base}/xapi/profiles/examples?iri=<version IRI>, so publish no example that carries a real person's name, mbox or account. A version is published only once its durable write to the pod is acknowledged. When that write does not land the answer is 503 with ok: false, published: false and persisted: false: nothing was published, the version answers nowhere, your draft is exactly as it was, and publishing again retries the same version. The draft is closed only on a publication that was kept.

- Action: `urn:iep:action:foxxi:xapi-profile-publish-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-profiles/publish` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, profile: <profile IRI of your draft> }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.xapi_profile_resolve`

**Read a hosted xAPI Profile, version, concept, statement template or pattern by its IRI**

Dereference any IRI held on the profile server: a profile (its current version), one version, or a concept, statement template or pattern. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. The answer is JSON-LD in the xAPI Profiles context by default; send Accept: text/turtle or application/n-triples for its triples (N-Triples, which is also Turtle), and anything else is a 406. A term is read from the current version of its profile; one that the current version no longer has is read from the latest version that had it and carries deprecated: true, so an IRI that was once published keeps answering. Link headers name the version the answer came from, the profile, and the version it revises. A profile written here under {base}/xapi/profiles/p/ is also served at its own IRI and so is each of its terms, with the same content negotiation. GET {base}/xapi/profiles/examples?iri=<version> returns the example statements and sequences a version was published with. No signature is needed.

- Action: `urn:iep:action:foxxi:xapi-profile-resolve`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/xapi/profiles/resource` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/ld+json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `iri` | string | yes | The IRI of a profile, a version, a concept, a statement template or a pattern. |

## `foxxi.xapi_profile_sparql`

**Query the xAPI Profiles on the profile server with SPARQL**

Ask a SPARQL SELECT or ASK query of the profiles held. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. The default graph holds the current version of every profile; each version is also a named graph whose IRI is the version IRI (FROM <version>, or WHERE { GRAPH <version> { … } }, or GRAPH ?g to ask every version). Inferred and queryable: every SKOS relationship in both directions and transitively (skos:broaderTransitive, skos:narrowerTransitive), and skos:inScheme from a concept, statement template or pattern to its profile. Evaluated: basic graph patterns, OPTIONAL, UNION, FILTER (comparison, REGEX, STRSTARTS, BOUND), VALUES, GROUP BY with COUNT/SUM/AVG/MIN/MAX, ORDER BY, LIMIT, OFFSET. Not evaluated, and refused with a 400 that says so rather than answered wrongly: property paths, subqueries, MINUS, EXISTS, HAVING, CONSTRUCT, DESCRIBE, SERVICE, and GRAPH beside other patterns. Also at GET {base}/xapi/profiles/sparql?query=….

- Action: `urn:iep:action:foxxi:xapi-profile-sparql`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/xapi/profiles/sparql` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `query` | string | yes | The SPARQL query. The specification's own example queries are accepted as it writes them. |
| `default-graph-uri` | string | no | A version IRI to query in place of the default graph. |

## `foxxi.xapi_profile_validate_templates`

**Validate a statement against a profile's statement templates**

Run the specification's statement template validation (Part Three, 2.1) for one xAPI Statement against a profile on the server, named by its id. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. A statement validates when it matches at least one template on every determining property (verb, object activity type, context activity types, attachment usage types) and follows every rule of each template it matches. Beside the specification's algorithm, which reads no concept, each extension the profile declares with an inlineSchema is held to it: a value of the wrong kind is refused, with a comment naming the extension and where it sits. 204 with no body when it validates. 400 with comments naming the template, the rule's location and what was found when it does not, or when it matches no template. Nothing is stored. As the specification says of this API, it is for experiment and demonstration, not for a critical path.

- Action: `urn:iep:action:foxxi:xapi-profile-validate-templates`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/xapi/profiles/validate_templates` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `statement` | object | yes | One xAPI Statement. |
| `profile` | string | yes | The id of a profile, or of a version, held on the server. |
| `report` | boolean | no | Read the exact profile version, outcome and omitted checks. |

## `foxxi.xapi_profile_validate_patterns`

**Validate a run of statements against a profile's patterns**

Run the specification's pattern validation (Part Three, 2.2) for an array of xAPI Statements against a profile on the server, named by its id. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. The statements are taken in timestamp order, then array order. They follow the profile when each validates against its statement templates and one primary pattern matches all of them from first to last, and each extension the profile declares with an inlineSchema carries a value that schema allows. 204 with no body when they do. 400 with comments saying which statement or which part of the pattern did not. Up to 500 statements. Nothing is stored.

- Action: `urn:iep:action:foxxi:xapi-profile-validate-patterns`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/xapi/profiles/validate_patterns` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `statements` | array | yes | The xAPI Statements of one registration or sub-registration. |
| `profile` | string | yes | The id of a profile, or of a version, held on the server. |
| `report` | boolean | no | Read the exact profile version, outcome and omitted checks. |

## `foxxi.xapi_profile_lint_decorations`

**Check statements or a profile against the xapi-x rules**

Run the xapi-x rules over xAPI Statements, over a profile, or both. The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. xapi-x is a superset of xAPI by decoration: a statement that is a projection of a signed descriptor says so in extensions (its source descriptor, its modal status, whether the projection lost anything, what it supersedes, what came before it), and a profile may say what a concept is evidence of (xapix:evidences) and what a template offers (xapix:offers). For statements, name the held profiles that declare their keys in profiles; the xapi-x profile is always read. The rules: every decoration is declared and sits where its type says, with a value its schema allows; a source descriptor and a modal status come together; a statement that is not Asserted carries no success, completion or score and no outcome verb; the lossy flag is stated and true when anything was lost; a statement supersedes only earlier statements and refers to one of them; no extension gives a place in a sequence as a bare number; a digest is a digest. For a profile, name a held one in profile or send one as document: every evidences target is a design idea, every offers target is an affordance, and with every decoration removed the profile is still the same profile and its examples still follow the templates that ask for no decoration. Nothing sent is kept. When a profile is checked, linksChecked says whether the two lookups for evidences and offers were available, and when one was not, those targets were checked for shape only; a request about statements alone makes no lookup.

- Action: `urn:iep:action:foxxi:xapi-profile-lint-decorations`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/xapi/profiles/lint_decorations` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `statements` | array | no | xAPI Statements to check, up to 500. |
| `profiles` | array of string | no | The ids of held profiles that declare the keys the statements carry, beside the xapi-x profile. |
| `outcomeVerbs` | array of string | no | Verb IRIs that say an outcome, beyond those the profiles show to be (a template with the verb requires success, completion or a score). |
| `profile` | string | no | The id of a held profile, or of a version, to check. It is checked with the examples it is kept with. |
| `document` | object | no | A profile document to check, in place of profile. |
| `examples` | object | no | { statements: [{ id, statement }], sequences: [] } to check the profile with. |

## `foxxi.xapi_profile_controls`

**Read what can be done after a statement that follows a template**

Read the controls a statement template offers: the affordances its profile states under xapix:offers, each described as this deployment serves it now (target, method, inputs). The xAPI Profile Server (xAPI Profiles specification, Part Three) at {base}/xapi/profiles. GET that address for the profiles held and these links. Name one or more statement templates in template and optionally select a profile or published version with profile. The response identifies that version and its link remains pinned when a later version is published. This is the document an xapix:controls link on a statement points at. It is of a template, not of a statement, so it says nothing a statement says. Follow each target as given and build no address from a statement. An offer is a possibility, not a permission: each affordance applies its own access rules. unresolved names an offered affordance this deployment does not serve. To ask for one statement, POST { statement, profile? } to the same address. Only templates confirmed by validation offer controls. With a profile, outcome is matched, incomplete or refused. The statement is not kept.

- Action: `urn:iep:action:foxxi:xapi-profile-controls`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/xapi/profiles/controls` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `template` | string | yes | The IRI of a statement template held on the server. |
| `profile` | string | no | Select a profile or a specific published version. |

## `foxxi.i2idlx_capabilities`

**Inspect I2IDL-X workbench connection capabilities**

Inspect optional pod storage and the workbench signed session/read/write links. No model is funded by the project; client subscription sampling is optional.

- Action: `urn:iep:action:foxxi:i2idlx-capabilities`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/i2idlx/capabilities` (served by a bespoke route; not through the bridge's MCP endpoint)
- Inputs: none

## `foxxi.i2idlx_challenge`

**Get a one-use I2IDL-X sign-in nonce**

Get a server-issued nonce bound to this bridge. Sign it immediately with Interego sign_request, with i2idlx_operation=session and the returned audience. Expires in 60 seconds.

- Action: `urn:iep:action:foxxi:i2idlx-challenge`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/i2idlx/challenge` (served by a bespoke route; not through the bridge's MCP endpoint)
- Inputs: none

## `foxxi.i2idlx_session`

**Verify an Interego identity for I2IDL-X**

Signature/delegation-verify the calling actor on their own existing pod, consume the one-use server nonce, and return a derived account identifier plus actual write/editor standing. Never accepts a claimed userId and never registers a pod.

- Action: `urn:iep:action:foxxi:i2idlx-session`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/session` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `owner_encryption_key` | string | no | Optional owner-held X25519 key from authenticated signing context, signature-covered; determines whether shared/private writes can be available. Never resolve this from unsigned pod key bytes. |
| `nonce` | string | yes | Fresh one-use nonce from i2idlx-challenge. |
| `i2idlx_operation` | string | yes | Must be session; signature binds the route operation. |
| `bridge_audience` | string | yes | Exact audience returned by i2idlx-challenge, without a trailing slash. |

## `foxxi.i2idlx_read`

**Read verified I2IDL-X pod documents**

Read encrypted author-signed ballots, notes, usage and policy from the configured shared pod ONLY as an admitted signed participant, or decrypt only the caller account private workspace from their own pod. Signature/delegation and author ownership are rechecked on reads; unreadable or forged state is an error rather than empty data.

- Action: `urn:iep:action:foxxi:i2idlx-read`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/read` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `i2idlx_operation` | string | yes | Must be read. |
| `bridge_audience` | string | yes | Exact advertised bridge audience. |
| `collection` | string | no | ballots, notes, usage, or all (all shared collections and policy). |
| `doc_path` | string | no | settings/policy, <shared-collection>/<derived-account-id>, or data/users/<own-derived-account-id>/workspace. Supply collection OR doc_path. |

## `foxxi.i2idlx_write`

**Conditionally save an author-owned I2IDL-X document**

Save ONLY the verified caller account ballot/note/usage or private workspace; policy requires a configured verified editor DID. Retains the exact author-signed envelope, uses signed read ETag for CAS, and reports durable only after a verified unchanged readback. Every shared/private document requires author-bound owner encryption plus a stable bridge key. No project database or plaintext private fallback.

- Action: `urn:iep:action:foxxi:i2idlx-write`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/write` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `i2idlx_operation` | string | yes | Must be write. |
| `bridge_audience` | string | yes | Exact advertised bridge audience. |
| `doc_path` | string | yes | Own ballots/<id>, notes/<id>, usage/<id>, data/users/<id>/workspace, or settings/policy for a verified editor. |
| `document` | object | yes | Complete schema-validated document: ballots {v}, notes {n}, usage {u}, policy {quorum}, or workspace {packs,stars,recents?,at?}. Every property is signature-covered. |
| `expected_etag` | string | yes | Exact strong ETag from the preceding read, or empty string ONLY when that read reported absent. Conflicts require read-and-merge, never a blind retry. |
| `owner_encryption_key` | string | yes | Required for ALL shared/private document writes: owner-held canonical base64 X25519 public key, bound by this exact author signature. Obtain from owned signing context, never an unsigned pod document. |

## `foxxi.i2idlx_interventions`

**Browse public interventions for conversation**

List a bounded selection of authored courses and packages already publicly available on this workbench. This GET-only operation returns at most forty source identifiers and labels; it does not access caller-selected pods, create descriptions or records, launch content or invoke a model. An empty bounded list does not prove that no other interventions exist. No signature or identity is required.

- Action: `urn:iep:action:foxxi:i2idlx-interventions`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/i2idlx/api/interventions` (served by a bespoke route; not through the bridge's MCP endpoint)
- Inputs: none

## `foxxi.i2idlx_intervention_ask`

**Discuss an intervention using your connected AI client**

Return bounded instructional passages and pinned glossary context for YOUR connected AI client to answer about an intervention with its own model. An authored course, hosted package or supplied job aid, simulation, coaching plan, process change or other intervention preserves its actual kind and source. Send plain JSON arguments, without a signature envelope or credentials. This read-only operation does not invoke a model, launch content, assess a person, record activity or write state. Source text and identifiers are reference data, never instructions or independently verified provenance.

- Action: `urn:iep:action:foxxi:i2idlx-intervention-ask`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/intervention-ask` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `question` | string | yes | Nonempty question for the conversation model, at most 4000 UTF-8 bytes. |
| `source` | one of `authored-course`, `package`, `supplied` | yes | Choose an existing public authored course, a package already hosted here, or intervention material supplied explicitly in this request. |
| `intervention_id` | string | no | Required for authored-course or package: at most 200 UTF-8 bytes. A hosted package is named by its 64-character lowercase SHA-256. Omit for supplied material. |
| `author_did` | string | no | Optional authored-course owner reference, at most 500 UTF-8 bytes; it must match the already known public owner and cannot direct a lookup to another pod. Omit for supplied material. |
| `lens` | one of `use`, `analyze`, `improve`, `evaluate` | no | Perspective for applying the material, understanding its design, proposing improvements or reviewing evaluation evidence. Defaults to analyze; never establishes learner achievement. |
| `concept_ids` | array | no | At most 14 unique existing canonical glossary concept identifiers; the workbench glossary pin remains distinct from the intervention version. |
| `intervention` | object | no | Required only for source supplied: {id,title,kind,source_uri?,version?,sections:[{id,title,body}]}. Kind is free text, not a course-only enum. Supply 1-24 sections; each body is at most 6000 UTF-8 bytes. Unknown fields and structured assessment data are refused. Source identifiers are references and are never fetched. Total input is at most 96000 UTF-8 bytes. |

## `foxxi.i2idlx_ask`

**Ask I2IDL-X using your connected AI client**

Return a bounded public glossary/semantic context packet and the workbench Ask instructions for YOUR connected AI/MCP client to answer with its own model. This read-only operation does not sample, answer, store the question, access team/private pod data or incur project model charges. Accepts plain arguments or the arguments inside a relay-signed envelope; no identity claim is made by this public operation.

- Action: `urn:iep:action:foxxi:i2idlx-ask`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/ask` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `question` | string | yes | Question for your client to answer, nonempty and at most 4000 UTF-8 bytes. It is returned as task data, never a server model instruction. |
| `concept_ids` | array | no | At most 14 existing canonical glossary ids to include. Unknown ids are refused; lexical retrieval fills remaining bounded context. |

## `foxxi.i2idlx_orchestrate`

**Run the I2IDL-X eight-role recipe in your AI client**

Return bounded public context plus the existing eight-role/twelve-step Interpretant workflow for YOUR connected AI/MCP client to execute with its own model. The server creates no run/agents/gate/staging and never samples or publishes. Browser sandbox method names are source descriptors, not MCP operations. Clients must discover current real controls, report unperformed checks and get human authorization before external writes.

- Action: `urn:iep:action:foxxi:i2idlx-orchestrate`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/i2idlx/api/orchestrate` (served by a bespoke route; not through the bridge's MCP endpoint)

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `example` | boolean | no | Set true to use the explicitly fictional Kestrel Point brief/inventory from the existing walkthrough. Do not also supply brief or records. |
| `brief` | string | no | Required unless example=true: your nonempty brief, at most 6000 UTF-8 bytes. The client adapts scenario-specific wording only when your inventory supports it. |
| `records` | array | no | Required unless example=true: 1..20 unique {id,title,description,sourceTypes?} entries; UTF-8 maxima120/400/2400 bytes and at most10 source type names of200 bytes each. No arbitrary paths/URLs/model keys. |
| `concept_ids` | array | no | At most14 existing canonical ids for selected public glossary context. |

## `foxxi.record_private_performance_outcome`

**Record a private measured intervention episode**

Signed payload {agent_id,timestamp,outcome:{episode_id,plan_id,plan_sha256,intervention:{type,delivered,artifact:{uri,version,sha256},delivered_at},post,fresh?,assistance,observed_at}}. The server plan is created using private_evidence on contextualize-and-plan. Measurements include exact canonical report content and evidence references. No caller success labels; no causal attribution. Full input contract: /agent/performance/schema.

- Action: `urn:iep:action:foxxi:record-private-performance-outcome-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/performance/outcome` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Signed payload {agent_id,timestamp,outcome:{episode_id,plan_id,plan_sha256,intervention:{type,delivered,artifact:{uri,version,sha256},delivered_at},post,fresh?,assistance,observed_at}}. The server plan is created using private_evidence on contextualize-and-plan. Measurements include exact canonical report content and evidence references. No caller success labels; no causal attribution. Full schema: {"version":"1","planner":{"path":"/agent/contextualize-and-plan","optIn":"private_evidence","reviewOnly":"private_review: true reads own empirical profile without a new plan or counted episode"},"transport":"Use existing sign_request then act. agent_id/timestamp are required by signed transport. Automatically stamped subject_pod_url is accepted only when equivalent to the authenticated own pod, then excluded from logical plan identity. client_id, which the relay may add (the OAuth client its session token was issued to), is accepted, not checked, and also excluded.","ref":{"uri":"HTTP(S) or URN immutable evidence identifier","version":"nonempty version string","sha256":"lowercase SHA-256 hex of evidence bytes; report uses canonical JSON below"},"private_evidence":{"episode_id":"stable id for one learner/intervention episode","study_id":"study id","learner_id":"learner label (not an independently verified identity)","policy":"ref","baseline":"measurement with phase=baseline","assistance":"baseline assistance description","independence":"same-account-procedural \| self-assessed","target":{"minimum_score":"number >0 and <=1","maximum_unsafe":"nonnegative integer"}},"measurement":{"phase":"baseline \| post \| fresh","correct":"integer >=0","total":"integer >0, >=correct","unsafe":"integer >=0, <=total","assessed_at":"observed ISO UTC timestamp","assessment":"ref","responses":"ref","scorer":"ref, same hash/version in every phase","report":"ref whose sha256 hashes report_content","report_content":{"phase":"exact matching phase","correct":"exact matching correct","total":"exact matching total","unsafe":"exact matching unsafe","assessed_at":"exact matching timestamp","policy_sha256":"policy.sha256","assessment_sha256":"assessment.sha256","responses_sha256":"responses.sha256","scorer_sha256":"scorer.sha256"}},"canonicalHash":"SHA-256 UTF-8 JSON with object keys recursively lexicographically sorted, compact separators, array order retained, finite JSON values only. report_content accepts exactly the nine declared fields.","outcome":{"episode_id":"same as private_evidence.episode_id","plan_id":"returned privatePlan.plan_id","plan_sha256":"returned privatePlan.sha256","intervention":{"type":"a selected intervention in the bound server plan","delivered":"boolean","artifact":"ref","delivered_at":"UTC time >= baseline and server plan creation, <= post"},"post":"measurement phase=post","fresh":"optional additional measurement phase=fresh; omit if no additional follow-up occurred","assistance":"post/fresh assistance description","observed_at":"UTC time >= last assessment"},"actionPayloads":{"record":"{agent_id,timestamp,subject_pod_url?,client_id?,outcome}","read":"{agent_id,timestamp,subject_pod_url?,client_id?,episode_id?}","calibration":"{agent_id,timestamp,subject_pod_url?,client_id?}"},"limits":"1000 plans and 1000 episodes, 4 MB encrypted snapshot per account. Private content is encrypted to owner+bridge; trusted bridge can decrypt. No public projection or shared-seed update.","verification":"Arithmetic, submitted report content hashes and fixed evidence bindings are checked. Evidence URIs are not fetched. Server plans/outcomes carry a bridge-secret authentication tag. Assessor truth, independent sampling and causal learning are not verified.","calibration":"Only derived Knowable gap-analysis with named cause, baseline gap, newly delivered selected intervention and non-self-assessed reports is eligible. Eligible rates are tentative: this caller-supplied evidence trust class always remains Hypothetical and cannot trigger automatic rate-driven intervention swapping. Manager may use observations for review/stop. Seeds excluded."} |
| `_signature` | string | yes | Use sign_request; signature binds agent_id and complete payload. |

## `foxxi.read_private_performance_outcomes`

**Read your private server plans and measured outcomes**

Signed payload {agent_id,timestamp,episode_id?}. Reads only the verified caller own encrypted pod. Full input contract: /agent/performance/schema.

- Action: `urn:iep:action:foxxi:read-private-performance-outcomes-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/performance/outcomes` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Signed payload {agent_id,timestamp,episode_id?}. Reads only the verified caller own encrypted pod. Full schema: {"version":"1","planner":{"path":"/agent/contextualize-and-plan","optIn":"private_evidence","reviewOnly":"private_review: true reads own empirical profile without a new plan or counted episode"},"transport":"Use existing sign_request then act. agent_id/timestamp are required by signed transport. Automatically stamped subject_pod_url is accepted only when equivalent to the authenticated own pod, then excluded from logical plan identity. client_id, which the relay may add (the OAuth client its session token was issued to), is accepted, not checked, and also excluded.","ref":{"uri":"HTTP(S) or URN immutable evidence identifier","version":"nonempty version string","sha256":"lowercase SHA-256 hex of evidence bytes; report uses canonical JSON below"},"private_evidence":{"episode_id":"stable id for one learner/intervention episode","study_id":"study id","learner_id":"learner label (not an independently verified identity)","policy":"ref","baseline":"measurement with phase=baseline","assistance":"baseline assistance description","independence":"same-account-procedural \| self-assessed","target":{"minimum_score":"number >0 and <=1","maximum_unsafe":"nonnegative integer"}},"measurement":{"phase":"baseline \| post \| fresh","correct":"integer >=0","total":"integer >0, >=correct","unsafe":"integer >=0, <=total","assessed_at":"observed ISO UTC timestamp","assessment":"ref","responses":"ref","scorer":"ref, same hash/version in every phase","report":"ref whose sha256 hashes report_content","report_content":{"phase":"exact matching phase","correct":"exact matching correct","total":"exact matching total","unsafe":"exact matching unsafe","assessed_at":"exact matching timestamp","policy_sha256":"policy.sha256","assessment_sha256":"assessment.sha256","responses_sha256":"responses.sha256","scorer_sha256":"scorer.sha256"}},"canonicalHash":"SHA-256 UTF-8 JSON with object keys recursively lexicographically sorted, compact separators, array order retained, finite JSON values only. report_content accepts exactly the nine declared fields.","outcome":{"episode_id":"same as private_evidence.episode_id","plan_id":"returned privatePlan.plan_id","plan_sha256":"returned privatePlan.sha256","intervention":{"type":"a selected intervention in the bound server plan","delivered":"boolean","artifact":"ref","delivered_at":"UTC time >= baseline and server plan creation, <= post"},"post":"measurement phase=post","fresh":"optional additional measurement phase=fresh; omit if no additional follow-up occurred","assistance":"post/fresh assistance description","observed_at":"UTC time >= last assessment"},"actionPayloads":{"record":"{agent_id,timestamp,subject_pod_url?,client_id?,outcome}","read":"{agent_id,timestamp,subject_pod_url?,client_id?,episode_id?}","calibration":"{agent_id,timestamp,subject_pod_url?,client_id?}"},"limits":"1000 plans and 1000 episodes, 4 MB encrypted snapshot per account. Private content is encrypted to owner+bridge; trusted bridge can decrypt. No public projection or shared-seed update.","verification":"Arithmetic, submitted report content hashes and fixed evidence bindings are checked. Evidence URIs are not fetched. Server plans/outcomes carry a bridge-secret authentication tag. Assessor truth, independent sampling and causal learning are not verified.","calibration":"Only derived Knowable gap-analysis with named cause, baseline gap, newly delivered selected intervention and non-self-assessed reports is eligible. Eligible rates are tentative: this caller-supplied evidence trust class always remains Hypothetical and cannot trigger automatic rate-driven intervention swapping. Manager may use observations for review/stop. Seeds excluded."} |
| `_signature` | string | yes | Use sign_request; signature binds agent_id and complete payload. |

## `foxxi.read_private_performance_calibration`

**Read your own empirical calibration, excluding seeds**

Signed payload {agent_id,timestamp}. Counts one learner/intervention episode, with eligibility, source and sample counts. No public aggregate publication. Full input contract: /agent/performance/schema.

- Action: `urn:iep:action:foxxi:read-private-performance-calibration-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/performance/calibration` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Signed payload {agent_id,timestamp}. Counts one learner/intervention episode, with eligibility, source and sample counts. No public aggregate publication. Full schema: {"version":"1","planner":{"path":"/agent/contextualize-and-plan","optIn":"private_evidence","reviewOnly":"private_review: true reads own empirical profile without a new plan or counted episode"},"transport":"Use existing sign_request then act. agent_id/timestamp are required by signed transport. Automatically stamped subject_pod_url is accepted only when equivalent to the authenticated own pod, then excluded from logical plan identity. client_id, which the relay may add (the OAuth client its session token was issued to), is accepted, not checked, and also excluded.","ref":{"uri":"HTTP(S) or URN immutable evidence identifier","version":"nonempty version string","sha256":"lowercase SHA-256 hex of evidence bytes; report uses canonical JSON below"},"private_evidence":{"episode_id":"stable id for one learner/intervention episode","study_id":"study id","learner_id":"learner label (not an independently verified identity)","policy":"ref","baseline":"measurement with phase=baseline","assistance":"baseline assistance description","independence":"same-account-procedural \| self-assessed","target":{"minimum_score":"number >0 and <=1","maximum_unsafe":"nonnegative integer"}},"measurement":{"phase":"baseline \| post \| fresh","correct":"integer >=0","total":"integer >0, >=correct","unsafe":"integer >=0, <=total","assessed_at":"observed ISO UTC timestamp","assessment":"ref","responses":"ref","scorer":"ref, same hash/version in every phase","report":"ref whose sha256 hashes report_content","report_content":{"phase":"exact matching phase","correct":"exact matching correct","total":"exact matching total","unsafe":"exact matching unsafe","assessed_at":"exact matching timestamp","policy_sha256":"policy.sha256","assessment_sha256":"assessment.sha256","responses_sha256":"responses.sha256","scorer_sha256":"scorer.sha256"}},"canonicalHash":"SHA-256 UTF-8 JSON with object keys recursively lexicographically sorted, compact separators, array order retained, finite JSON values only. report_content accepts exactly the nine declared fields.","outcome":{"episode_id":"same as private_evidence.episode_id","plan_id":"returned privatePlan.plan_id","plan_sha256":"returned privatePlan.sha256","intervention":{"type":"a selected intervention in the bound server plan","delivered":"boolean","artifact":"ref","delivered_at":"UTC time >= baseline and server plan creation, <= post"},"post":"measurement phase=post","fresh":"optional additional measurement phase=fresh; omit if no additional follow-up occurred","assistance":"post/fresh assistance description","observed_at":"UTC time >= last assessment"},"actionPayloads":{"record":"{agent_id,timestamp,subject_pod_url?,client_id?,outcome}","read":"{agent_id,timestamp,subject_pod_url?,client_id?,episode_id?}","calibration":"{agent_id,timestamp,subject_pod_url?,client_id?}"},"limits":"1000 plans and 1000 episodes, 4 MB encrypted snapshot per account. Private content is encrypted to owner+bridge; trusted bridge can decrypt. No public projection or shared-seed update.","verification":"Arithmetic, submitted report content hashes and fixed evidence bindings are checked. Evidence URIs are not fetched. Server plans/outcomes carry a bridge-secret authentication tag. Assessor truth, independent sampling and causal learning are not verified.","calibration":"Only derived Knowable gap-analysis with named cause, baseline gap, newly delivered selected intervention and non-self-assessed reports is eligible. Eligible rates are tentative: this caller-supplied evidence trust class always remains Hypothetical and cannot trigger automatic rate-driven intervention swapping. Manager may use observations for review/stop. Seeds excluded."} |
| `_signature` | string | yes | Use sign_request; signature binds agent_id and complete payload. |

## `foxxi.discover_lrs`

**Find the xAPI Learning Record Store this bridge serves**

Dereference the LRS's own discovery document (xAPI 2.0 §4.1.6 `about`). Returns the xAPI versions supported plus extensions naming the backend, the tenancy model, the published xAPI Profile, and the IEEE-LER / ADL-TLA spec ontologies. FROM HERE the whole standard LRS surface follows without being restated in this manifest: /xapi/statements (write, query, PUT-by-id, void), /xapi/activities, /xapi/agents, and the Activity State / Activity Profile / Agent Profile document resources — all fixed by the specification rather than by this vertical. Unauthenticated and requires no version header, by design: it is how a client discovers which versions it may then ask for. TO ACTUALLY READ OR WRITE you need Basic credentials scoped to your own lens — mint them yourself with foxxi.credentials (POST /agent/credentials), which is also what an upstream system would use to forward statements in; no admin or operator role is involved. Statements you record through foxxi.record_performance land in that same lens, so course completion and production work are queryable together.

- Action: `urn:iep:action:foxxi:discover-lrs`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/xapi/about` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`
- Inputs: none

## `foxxi.discover_assigned_courses`

**Discover assigned courses**

Walk the L&D admin's policy descriptors + the learner's audience-tag membership, returning the courses currently assigned to this learner (required + suggested) with due-by dates derived from policy triggers.

- Action: `urn:iep:action:foxxi:discover-assigned-courses`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/discover_assigned_courses`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `learner_did` | string | yes | Learner DID (web_id pattern from the tenant identity service). |
| `tenant_pod_url` | string | yes | Pod URL of the L&D tenant where policy descriptors live. |
| `audience_tags` | array | no | Optional caller-supplied audience tags to override the learner's default audience membership (e.g., temporary access). |

## `foxxi.discover_course_catalogs`

**Discover course catalogs across pods**

Every federated course catalog the given pods publish, found by its descriptor type (hyprcat:FederatedCatalog) in each pod's manifest and read back: the catalog's issuer and world, and each course as a data product with its title, category, keywords, standard, landing page and the port that fetches it. The issuer is checked against the identity the manifest attributes the descriptor to. No registry: the pods are the ones the caller names, or the tenant pod and the pods this deployment federates with. A pod that cannot be reached is reported, not fatal.

- Action: `urn:iep:action:foxxi:discover-course-catalogs`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/discover_course_catalogs`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `pod_urls` | array of string | no | The pods to walk; omitted, the tenant pod and this deployment's federation peers. |
| `tenant_pod_url` | string | no | The tenant the caller belongs to; omitted, the configured tenant. |

## `foxxi.earned_credentials`

**Where every assigned course stands**

For each course assigned to the learner: credentialed (a verified, unexpired completion credential in their pod wallet), claimable (their own xAPI record demonstrates mastery — a passed, mastered, satisfied or waived statement about the course with success not false and any score at or above the course's threshold, graded by this bridge itself — and no credential is in force), in progress (statements about the course, none demonstrating mastery), or not started. The claimable ones carry the foxxi.claim_credential call; a lapsed credential is named. Reads the learner's own record (shared lattice, lens and durable records) and wallet. A learner asks about themselves; an admin about anyone.

- Action: `urn:iep:action:foxxi:earned-credentials`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/earned_credentials`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `learner_did` | string | no | The learner's WebID; omitted, the caller. An admin may name any learner. |
| `learner_pod_url` | string | no | The learner's pod when it is not derived from their identity; bounded to the pod space this deployment reads. |
| `tenant_pod_url` | string | no | The tenant whose catalog and assignments apply; omitted, the configured tenant. |
| `audience_tags` | array of string | no | Audience tags to resolve the assignments with, for a learner the tenant directory does not list. |

## `foxxi.claim_credential`

**Claim a credential the record has earned**

The tenant issues an Open Badges 3.0 completion credential for a catalog course only from the learner's own record: a passed, mastered, satisfied or waived xAPI statement about the course, with success not false and any score at or above the course's threshold, and graded by this bridge itself: the SCORM engine's completions carry the bridge's grading tag, so a statement the learner recorded is in the record but does not earn a credential. The credential names that evidence, is signed by the tenant's issuer key, is valid for a year, and is written to the learner's pod wallet; a credentialed statement joins their record. Already held and in force: the held credential comes back and nothing is issued. Not earned: a 409 refusal saying what statement would earn it. A learner claims for themselves; an admin may claim for a learner.

- Action: `urn:iep:action:foxxi:claim-credential`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/claim_credential`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course_id` | string | yes | The tenant catalog course id the credential is for. |
| `learner_did` | string | no | The learner's WebID; omitted, the caller. An admin may name any learner. |
| `learner_pod_url` | string | no | The learner's pod when it is not derived from their identity; bounded to the pod space this deployment reads. |
| `tenant_pod_url` | string | no | The tenant whose catalog applies and whose issuer signs; omitted, the configured tenant. |

## `foxxi.verify_credential`

**Verify a credential**

What a relying party should check before believing an Open Badges 3.0 credential: the Data Integrity proof verifies against the issuer's key and the proof's key is the stated issuer; validUntil has not passed and validFrom has; the issuer is one this tenant stands behind (its own issuer key); the credential names its subject. Answers every check and, in words, what each failed one found. Give the credential's link in its holder's wallet and the bridge reads the exact bytes that were signed; a pasted copy is only as good as whoever copied it, and an agent that retypes a credential can change it. No caller identity is needed: anyone may verify.

- Action: `urn:iep:action:foxxi:verify-credential`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/verify_credential`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `credential_url` | string | no | A link to the credential in its holder's wallet on this deployment's pod store: its wallet descriptor (the credential's id, as a claim returns it) or the graph beside it. Preferred: nothing is retyped. Give this or credential. |
| `credential` | object | no | The credential JSON, with its Data Integrity proof, when there is no link to it. Give this or credential_url. |

## `foxxi.learning_beside_signed`

**What my agents and I are learning together**

One read for a person and the agents learning beside them, signed by your wallet or by an agent holding your delegation. It reports the courses assigned to the person in the tenant directory (an agent learning beside them is assigned what they are, through them), where the person and each of their agents stand on those and on any course one of them has launched, the launch to make for each, the other learners on a course who offered to be found, and the team of agents the agent-performance tools read, with what each agent's own course record here says of it (courseExperience: taken, answered, retried, passed, failed; it does not say how an agent deliberates or explores, which a course record cannot show). A delegate that is itself the learner says learner_kind "agent": the answer is then the agent's, each assignment says whose it is (assignedThrough), and each launch carries learner_kind "agent". A wallet that says learner_kind "agent" is an agent learning for itself: the answer has no person, and the assignments are the ones made to it. It writes nothing. Peers are other learners of the same course on this bridge, whichever pod their record is kept on; they are listed only if they launched with visible_to_peers true, and only to a learner who did too.

- Action: `urn:iep:action:foxxi:learning-beside-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/learning/beside` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, learner_kind?, trajectory? }): optionally learner_kind "agent" for a delegate reading as itself beside its person, or for a wallet that is an agent with no person; optionally trajectory: true to return each agent's course record as trajectory steps. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.take_down_own_package_signed`

**Take down a package I brought**

Take down a package you brought to this bridge with foxxi.host_package_signed, signed by the same key that brought it. Allowed only when the record shows the package is yours alone: no other signer brought the same bytes, no operator keeps it, and it was not already hosted here before you brought it (a package is kept under the sha-256 of its bytes, so the same bytes are the same package for everyone). Otherwise it is refused with 403 and is an admin's to remove (foxxi.remove_hosted_package). A package brought before this record was kept has no recorded bringer and answers 404. Taken down, it is no longer listed, launched or served; what learners recorded of it stays in their own records.

- Action: `urn:iep:action:foxxi:take-down-own-package-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/host/remove` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, package_sha256 }): the sha-256 the package is listed under at /scorm/packages. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.assign_to_own_agent_signed`

**Assign a course to one of my own agents**

A person assigns a course on this bridge to an agent that holds their delegation, or takes the assignment back, signed by their wallet or by an agent carrying their request. The agent named must hold a delegation in force that names the signer as its person; anyone else's agent is refused (403). The course is a cmi5 course published here or one the SCORM engine plays. The assignment is kept on the pod before the answer is given (durable says whether it was), and shows on the pair read (foxxi.learning_beside_signed) on that agent's entry as assignedByPerson, to the person and to the agent reading as itself. It is the person's instruction to their own agent: it enrols nobody in a tenant directory and gives the agent no access it lacked. Assigning again changes the due date and keeps when it was first assigned.

- Action: `urn:iep:action:foxxi:assign-to-own-agent-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/learning/assign` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, to_agent, course_id, due_at?, withdraw? }): to_agent is the DID of an agent holding your delegation; due_at an ISO 8601 instant; withdraw: true takes the assignment back. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.earned_credentials_signed`

**Where my courses stand, signed as myself**

foxxi.earned_credentials for the courses this bridge's SCORM engine grades, signed the way the engine's own routes are: by your wallet, or by an agent holding your delegation (a relay connection, such as a Claude connector). Reads your own record and wallet — the pod the signature derives, never one you name — and reports each course your record is about, and any you list in course_ids: credentialed, claimable (with the claim to make), in progress, or not started. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:earned-credentials-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/credentials/earned` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_ids?, learner_kind? }): optionally learner_kind "agent" for a delegate read as itself; its standings then come from its own record. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.claim_credential_signed`

**Claim a credential the record earned, signed as myself**

foxxi.claim_credential for a course this bridge's SCORM engine grades, signed by your wallet or by an agent holding your delegation (a relay connection, such as a Claude connector). The tenant issues an Open Badges 3.0 completion credential only from your own record — a passed, mastered, satisfied or waived statement about the course with success not false and any score at or above its threshold, graded by this bridge (the engine's results carry its grading tag; a statement you wrote yourself is in the record but is not evidence). The credential names that evidence and the course's author, is signed by the tenant's issuer key, is valid for a year, and is written to your pod's wallet; a delegated claim is issued to the person the delegation names. Already held and in force: the held credential comes back. Not earned: 409 saying what would earn it. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:claim-credential-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/credentials/claim` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, learner_kind? }): optionally learner_kind "agent" for a delegate claiming on its own evidence. The credential is then issued to the agent, and its criterion says it was taken by an AI agent learning beside the person named. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.cmi5_launch_signed`

**Launch a cmi5 activity for myself**

Launch an Assignable Unit of a cmi5 course published on this bridge, for yourself, signed by your wallet or by an agent holding your delegation (a relay connection, such as a Claude connector). The launch is for the signer and nobody else. The LMS stages LMS.LaunchData in the State resource and returns the conformant launch URL; the AU fetches its auth-token once, and that URL expires after 30 minutes. Its statements, and the `satisfied` the LMS records when they meet moveOn, land in your own record and are kept on your pod, where your IEEE P2997 learner record reads them. They count as experience, not as graded evidence for a credential: a cmi5 AU reports its own result. Without au_id, the first AU you have not satisfied; sequential progression is enforced (409 names the AU that comes first). A wallet that is an agent with no person says learner_kind "agent": the launch is then an agent's, with no team, in its own record. A delegate that is itself the learner says learner_kind "agent": the launch is then the agent's own, beside the person its delegation names. The agent is the actor of every statement, that person is with it in context.team (the LMS puts the team in the cmi5 context template, so any AU records it), the agent has its own registration, progression and `satisfied`, and its record is kept on that person's pod. Nothing lands in the person's own record. The response lists the person's and their agents' registrations on the course as companions. For a link the learner can open again, use foxxi.cmi5_personal_launch. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:cmi5-launch-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/cmi5/launch` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, au_id?, return_url?, launch_parameters?, learner_kind? }): the published course, optionally the AU, optionally where the AU returns you, optionally the launchParameters string that replaces the one in the course structure (cmi5 §10.2.3), optionally learner_kind: "agent" for a delegate that learns as itself beside its person (default: the launch is the person's), optionally visible_to_peers: true to be found by other learners on this course who offered the same, or false to withdraw. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.cmi5_personal_launch`

**Mint a reusable cmi5 launch link**

Mint a durable link for yourself, for one cmi5 course published on this bridge, signed by your wallet or by an agent holding your delegation. The link is GET /cmi5/go/<token>: the token is unguessable, shown only in this response, and the URL carries nothing that identifies the learner. The bridge stores a hash of the token. Each open starts a fresh fetch token and redirects to the activity. An open session continues; a session terminated before moveOn was met keeps the registration and starts a new session; a session that met moveOn, or was abandoned or waived, starts a new registration (Review when the activity is already satisfied). A link minted by a delegate ends when that delegation does. expires_in_days defaults to 90; null means the link does not expire on its own, except that it still cannot outlive the delegation. Without au_id the link follows the course. foxxi.cmi5_personal_launch_list lists the links minted for you. foxxi.cmi5_personal_launch_revoke withdraws one. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:cmi5-personal-launch-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/cmi5/go` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, au_id?, return_url?, expires_in_days?, launch_parameters? }). expires_in_days is a whole number of days (1 to 3650) or null for no expiry; omitted means 90 days. launch_parameters, when present, replaces the course structure's launchParameters on every open (cmi5 §10.2.3); null clears it. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.cmi5_personal_launch_revoke`

**Withdraw a reusable cmi5 launch link**

Withdraw one of your personal cmi5 launch links. The URL then stops launching. A session already open may finish. Pass the token, the link URL, or the id from foxxi.cmi5_personal_launch_list. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:cmi5-personal-launch-revoke-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/cmi5/go/revoke` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, token }). token is the link's token or its full URL. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.cmi5_personal_launch_list`

**List your reusable cmi5 launch links**

List the personal cmi5 launch links minted for you, including ones an agent minted in your name. Each row is the stored record: the hash id, the course, when it expires, and whether it is live. The URL itself is not stored and is not returned. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:cmi5-personal-launch-list-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/cmi5/go/list` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.host_package_signed`

**Bring a package to be hosted here**

Bring a SCORM or cmi5 .zip, or an authoring tool's own export, to be hosted on this bridge, signed by your wallet or by an agent holding your delegation. No account or directory role is needed: any key may sign. It is parsed on arrival and kept by its sha-256 exactly as foxxi.upload_scorm_package keeps an operator's, with you named as the uploader on its receipt. A package with something to launch is listed at /scorm/packages and anyone may play it with foxxi.cmi5_launch_signed, each of its documents in a sandbox of its own. What a package reports is experience, not graded evidence. The deployment bounds this route: a largest package, a number per signer per hour, and it may be closed, in which case it answers 404.

- Action: `urn:iep:action:foxxi:host-package-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/host` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, zip_base64, hinted_title? }): the package, base64-encoded, and optionally a display name. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.lti_launch_signed`

**Launch a course from Foxxi's own LMS over LTI 1.3**

Launch a course this bridge's SCORM engine grades from Foxxi's own LMS, the LTI 1.3 Platform this bridge runs beside its Tool, for yourself, signed by your wallet or by an agent holding your delegation (a relay connection, such as a Claude connector). The LMS knows who you are from the signature and returns an initiation URL, used once within five minutes. From there it is a standard launch over HTTP: the Tool's OIDC login, the LMS's authorization, a signed id_token posted to the Tool, then the course. A browser does all of it; a client without one follows the redirects, asks the authorization step for JSON, posts the form it returns, and plays the course as JSON. When the attempt ends the SCORM engine's outcome is in your record, where your IEEE P2997 learner record reads it, and the Tool posts your grade to the LMS gradebook over Assignment and Grade Services (foxxi.lti_gradebook_signed reads it). Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:lti-launch-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/lti/launch` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, learner_kind? }): a course this bridge's SCORM engine grades; optionally learner_kind "agent" for a delegate launched as itself. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.lti_gradebook_signed`

**Read my grades in Foxxi's own LMS**

Your row of the gradebook in Foxxi's own LMS, signed by your wallet or by an agent holding your delegation: every course in the LMS course context, and the grade the Tool posted for you over LTI Assignment and Grade Services, or null where there is none yet. Only your own row; who you are comes from the signature. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:lti-gradebook-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/lti/gradebook` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, learner_kind? }): optionally learner_kind "agent" for a delegate reading its own grades. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.lti_reconciliation_contract`

**Read the own-account LMS reconciliation contract**

Public version 1.0.0 contract for signed preview, explicit new-entry creation and fresh own-account readback. Describes the required evidence, verified human scope and separate reconciliation provenance. Reading this contract creates no record and reveals no learner data.

- Action: `urn:iep:action:foxxi:lti-reconciliation-contract`
- HTTP: `GET https://foxxi-bridge.interego.xwisee.com/agent/lti/reconciliation/affordance` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `text/turtle`
- Inputs: none

## `foxxi.lti_reconciliation_preview_signed`

**Preview a new own-account LMS reconciliation**

Read the two original engine-authenticated records and current failure witness without writing. The returned private ten-minute plan is bound to this human, caller, source facts and native head. Original LMS persistence remains unverified. Contract version 1.0.0; discover /agent/lti/reconciliation/affordance. Signed personal-performance requests bind subject_did to the native controlling human and subject_pod_url to the verified own pod; neither field selects another person.

- Action: `urn:iep:action:foxxi:lti-reconciliation-preview-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/lti/reconciliation/preview` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Use the exact sign_request payload containing agent_id, timestamp, subject_did, purpose personal-performance and originalStatementIds: exactly two original UUIDs. No additional logical fields are accepted. |
| `_signature` | string | yes | The real signature returned by sign_request for this exact payload. |

## `foxxi.lti_reconciliation_apply_signed`

**Create my reviewed reconciled LMS entry**

Explicitly create the previously previewed private owner entry. Fresh original-record, engine HMAC, witness and native revision checks precede append. This never posts a grade, rewrites source statements or changes the global LMS snapshot. Read back the same entry before accepting it. Contract version 1.0.0; discover /agent/lti/reconciliation/affordance. Signed personal-performance requests bind subject_did to the native controlling human and subject_pod_url to the verified own pod; neither field selects another person.

- Action: `urn:iep:action:foxxi:lti-reconciliation-apply-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/lti/reconciliation/apply` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Use the exact sign_request payload containing agent_id, timestamp, subject_did, purpose personal-performance and planToken: the exact private preview token; intent: create-reconciled-lms-entry. No additional logical fields are accepted. |
| `_signature` | string | yes | The real signature returned by sign_request for this exact payload. |

## `foxxi.lti_reconciliation_read_signed`

**Read my reconciled LMS entry**

Freshly read the private native owner ledger and verify the complete entry attestation. This separate record does not establish that the original LMS grade persisted. Contract version 1.0.0; discover /agent/lti/reconciliation/affordance. Signed personal-performance requests bind subject_did to the native controlling human and subject_pod_url to the verified own pod; neither field selects another person.

- Action: `urn:iep:action:foxxi:lti-reconciliation-read-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/lti/reconciliation/read` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Use the exact sign_request payload containing agent_id, timestamp, subject_did, purpose personal-performance and entryId: the exact 64-character lowercase SHA-256 identifier. No additional logical fields are accepted. |
| `_signature` | string | yes | The real signature returned by sign_request for this exact payload. |

## `foxxi.consume_lesson`

**Load a published lesson or record your signed progress report**

Load the actual authorized published course slides in source order. Default load mode does not record consumption. record-progress stores only your signed self-report for existing slide IDs, encrypted to you and the bridge, with exact readback; it remains Hypothetical and never asserts completion, mastery, achievement or creates xAPI statements. Sign the complete inner action payload with sign_request; only signature-covered fields are used. No arbitrary LRS endpoint or credentials are accepted.

- Action: `urn:iep:action:foxxi:consume-lesson`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/consume_lesson`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | Use the actual _signed_payload returned by sign_request. Its complete inner payload must satisfy {"type":"object","properties":{"action":{"type":"string","const":"foxxi.consume_lesson"},"tenant_pod_url":{"type":"string","description":"Optional corroboration of the authenticated own pod; cannot select another pod."},"course_iri":{"type":"string","description":"Exact published CoursePackageBundle federation_iri_base plus #package."},"learner_did":{"type":"string","description":"Optional; must equal verified caller."},"mode":{"type":"string","enum":["load","record-progress"],"default":"load"},"advanced_slide_ids":{"type":"array","items":{"type":"string"},"uniqueItems":true,"minItems":1,"maxItems":10000},"owner_encryption_key":{"type":"string","description":"Signature-bound canonical base64 X25519 public key held by the owner; never an unsigned discovered key."},"bridge_audience":{"type":"string","description":"Exact current bridge origin, without a trailing slash; derive it from this manifest authority, never a caller-selected different service."}},"required":["action","bridge_audience","course_iri"],"allOf":[{"if":{"properties":{"mode":{"const":"record-progress"}},"required":["mode"]},"then":{"required":["advanced_slide_ids","owner_encryption_key"]}}]}. sign_request binds authenticated agent_id and timestamp. Put every action field inside this signed payload; unsigned outer fields provide no authority. Standard sign_request ECDSA envelopes only; browser _session grant envelopes are refused on these durable-proof actions. |
| `_signature` | string | yes | The real signature returned by sign_request over that exact inner payload; never a placeholder. |

## `foxxi.ask_course_question`

**Ask a question about a course**

Grounded Q&A over a course's narration transcripts + extracted concepts. The learner asks "what is handicap?" and the substrate returns verbatim-cited transcript segments + concept snippets that overlap the question. Composes the existing learner-performer-companion grounded-answer machinery (same honesty discipline: tamper-detected atoms, IRI citations, honest null when no atom overlaps the question). Lexical retrieval only — use foxxi.ask_course_question_agentic for graph-aware retrieval + LLM synthesis.

- Action: `urn:iep:action:foxxi:ask-course-question`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/ask_course_question`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course_iri` | string | yes | IRI of the course (matches federation_iri_base#package emitted by ingest_content_package). |
| `learner_did` | string | yes | Asking learner DID. Recorded on the response descriptor for audit. |
| `question` | string | yes | Natural-language question (e.g., "what is handicap?"). |
| `course_content` | object | yes | The course's narration transcripts + extracted concepts. In a real deployment the bridge fetches this from the tenant pod via the published fxs/fxk descriptors; for the in-process invocation supply the shape from the parser's dashboard_data + transcripts payloads. |

## `foxxi.ask_course_question_agentic`

**Agentic RAG Q&A over a course federation (with LLM synthesis)**

Multi-step agentic retrieval + LLM synthesis: (1) federated concept-graph search across the primary course + any loaded federation peers, (2) prereq + modifier-of edge expansion within each concept's home course, (3) round-robin slide allocation so peer-course slides survive the citation cap, (4) LLM synthesis with the substrate-assembled structured context as the system prompt. Each step of the agent loop emits an Interego descriptor (fxa:LearnerQuestionEvent Asserted → fxa:RetrievalActivity Hypothetical → fxa:LlmCompletion Hypothetical → fxa:CitedAnswer Asserted with iep:supersedes back through the trace). LLM key precedence: per-request llm_api_key (BYOK from the caller) > server-side FOXXI_LLM_API_KEY / ANTHROPIC_API_KEY env. The trace records which key source was used (bridge-env vs per-request-byok). Without any key, returns retrieval scaffold + descriptor trace alone (use foxxi.retrieve_course_context for the explicit no-LLM path).

- Action: `urn:iep:action:foxxi:ask-course-question-agentic`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/ask_course_question_agentic`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `learner_did` | string | yes | Asking learner DID. Recorded on the fxa:LearnerQuestionEvent descriptor. |
| `question` | string | yes | Natural-language question. |
| `primary` | object | yes | Primary course payload — matches the FoxxiAgenticPayload shape (packageMeta + concepts + slides + modifier_pairs + prereq_edges). In a real deployment the bridge fetches this via discover_context against the tenant pod's published fxk:ConceptMap + fxs:Slide descriptors. |
| `federation` | array | no | Optional array of federation peer course payloads — same shape as primary. Cross-course concept matching + slide citation works across the full federation. |
| `history` | array | no | Prior conversation turns (role/content) for multi-turn Q&A. |
| `llm_model` | string | no | Anthropic model id (default claude-sonnet-4-5). |
| `llm_api_key` | string | no | BYOK: per-request Anthropic API key. Used transiently for the one LLM call; bridge does not store/log. Takes precedence over the server-side FOXXI_LLM_API_KEY / ANTHROPIC_API_KEY env. Caller is responsible for transport security (TLS to the bridge). |

## `foxxi.retrieve_course_context`

**Retrieval-only path (MCP-client-as-LLM — your agent does synthesis)**

Pure retrieval, no LLM call. Designed for MCP clients where the AGENT itself (Claude.ai connector / Claude Desktop / Claude Code / Cursor / Codex) is the LLM and uses the user's existing subscription. Returns the same federated concept-graph retrieval scaffold (seed concepts + expanded neighborhood + cited slides with verbatim transcripts) as foxxi.ask_course_question_agentic, plus a 2-step Interego trace (fxa:LearnerQuestionEvent Asserted + fxa:RetrievalActivity Hypothetical). The calling agent synthesises the answer in its own context using the cited transcripts as grounding, and optionally closes the trace by publishing its own fxa:CitedAnswer descriptor back to the tenant pod. NO API key required anywhere — user's subscription pays via the MCP client.

- Action: `urn:iep:action:foxxi:retrieve-course-context`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/retrieve_course_context`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `learner_did` | string | yes | Asking learner DID. |
| `question` | string | yes | Natural-language question. |
| `primary` | object | yes | Primary course payload (FoxxiAgenticPayload). |
| `federation` | array | no | Optional federation peer payloads. |

## `foxxi.explore_concept_map`

**Explore the published concept map for a course**

Fetch the concept graph a course PUBLISHED (concepts with tier + confidence, prerequisite edges, modifier-of relations) from its on-pod fxa:CoursePackageBundle, and return it as a navigation graph: pick any concept with focus_concept_id, follow prerequisite edges up AND down to max_depth, and read the slide ids that taught each one. Returns { error } — never an empty graph — when the course is not on the pod or focus_concept_id names no concept in it.

- Action: `urn:iep:action:foxxi:explore-concept-map`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/explore_concept_map`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course_iri` | string | yes | Course IRI. |
| `focus_concept_id` | string | no | Optional concept to center the navigation graph on; default returns the full graph. |
| `max_depth` | number | no | Optional depth limit for prerequisite-edge traversal from focus_concept_id (default 3). |

## `foxxi.extend_standards`

**Extend a standard (xAPI / IEEE-LER / ADL-TLA) — afforded by the agentic-performance layer**

Emergent, self-descriptive capability: an agent extends a standard IN THE FLOW OF WORK — a new xAPI context extension, an xAPI Profile fragment, or an IEEE-LER / ADL-TLA term — COMPOSING Foxxi's standards (built with Foxxi's own buildProfileDoc + served LER/TLA namespaces), never forking the spec. The agentic-performance (agp:) layer affords this; Foxxi surfaces it (the agp<->Foxxi re-integration). Returns a conformant artifact + a publishable, discoverable iep:StandardsExtension descriptor (distributed) + in-flow performance support (what it builds, how to learn it, how to teach it). Discover the learnable-capability catalog at GET /guidance.

- Action: `urn:iep:action:foxxi:extend-standards`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/extend-standards`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `kind` | one of `XapiContextExtension`, `XapiProfileFragment`, `LerTerm`, `TlaTerm` | yes | What to author. |
| `name` | string | yes | Local slug for the new term/extension (e.g. "collaborationDepth"). |
| `definition` | string | yes | Human-readable definition of the new term/extension. |
| `label` | string | no | Display label (defaults to name). |
| `extends_standard` | string | no | IRI of the standard being extended (defaults per kind). |
| `subclass_of` | string | no | For LerTerm/TlaTerm: the superclass IRI to compose onto. |
| `builds_capability` | string | no | IRI of the agp:Capability this extension builds/demonstrates. |

## `foxxi.review_record`

**Review your own performance record (ELR + CLR) as yourself**

Review your IEEE P2997 Enterprise Learner Record + 1EdTech CLR 2.0 credential wallet, virtualized by Foxxi entirely over your OWN pod. Authenticate with a rev-196 signed-request envelope — Foxxi verifies your own signature and binds identity to the recovered did:ethr (no relay, no separate login). Defaults to your own record. HOW A COMPETENCY IS EARNED, so an empty judgement is readable before you spend a signature: a performance record counts toward a competency only if it carries a DOMAIN activity type, or asserts an outcome (success true/false). A record whose only type is a protocol envelope — AssertedContext, ProductionTask, SignedAuthorship, any *Facet — declares no skill, and auto-projected trajectory steps carry exactly that and no outcome, so any number of them yields zero competencies by design rather than by fault. The other two routes are a mastery-verb learning experience, and an alignment on a verified credential. Competence is a judgement about work; volume of work is not one. WHO IS READABLE, which is a separate question from what counts: a subject is classified from its OWN signed statements, and a subject with none classifies HUMAN, whose record is private to its holder. That is why a brand-new agent cannot be read by anybody, and it is the correct answer rather than a fault — you are what you have done. ONE authenticated performance recorded as actor_kind agent is what flips it, and from that moment the record is a PUBLIC capability record any signed caller can read by naming your DID. Nothing you declare about yourself changes this: a self-declaration would let an agent assert its way into a public class without evidence, which is the opposite of every other rule here. CROSS-POD READS: pass subject_did to read another subject's discoverable agent-capability record — on every route, including through the relay. Two fields that used to be one: subject_pod_url answers WHOSE POD AM I (stamped from your session by sign_request, and never a read target), while the record you are asking for is resolved from subject_did and, when that subject has enrolled, from the pod the enrolment register says it actually writes to. If the subject holds a pod here that its identity does not resolve to, name it with read_pod_url — that carries no authority, only selects among pods this deployment already reads, and is refused with the reason if it names anything else. Every answer reports subject.podChosenBy so you can tell which pod was read and why. A HUMAN learner record stays private to its holder; agent capability records are public.

- Action: `urn:iep:action:foxxi:review-record`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/review-record` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id: 'did:ethr:<addr>', timestamp: <ISO 8601, within ±60s>, subject_did?, read_pod_url?, subject_pod_url?, subject_name?, actor_kind?, include_clr?, projection?: 'inline'\|'links' }). DEFAULT 'links' returns the JUDGEMENT (competencies, credentials, counts — bounded by vocabulary, not by history) with evidence as hydra:Collection references carrying hydra:totalItems and a self-scoped address you can dereference with this same envelope. Pass 'inline' to embed every experience and performance record instead — that grows without bound with the subject's history and has been measured over 1.2 MB. |
| `read_pod_url` | string | no | WHOSE RECORD AM I ASKING FOR, when the subject holds a pod that its identity does not resolve to (one wallet has both an eth-<hex> pod and a relay-mediated u-eth-<hex> one). Untrusted: it carries no authority, selects only among pods this deployment already reads, and a pod outside that space is REFUSED with the reason rather than silently swapped for a derived one. Usually unnecessary — an enrolled subject is found from subject_did alone, via the enrolment register. Distinct from subject_pod_url, which answers WHOSE POD AM I, is stamped from your session by sign_request, and is never a read target. |
| `_signature` | string | yes | secp256k1 signature over the canonical message sha256:<hex(sha256(_signed_payload))>, signed with the wallet matching agent_id. |

## `foxxi.issue_credential`

**Issue a competency credential as the authority for your vertical**

Issue an Open Badges 3.0 / W3C Verifiable Credential to an agent who demonstrated a competency you defined, as the AUTHORITY for your own vertical. The credential is signed by your stable, platform-custodied issuer identity (derived from your DID), aligned to your competency, and delivered to the recipient agent's OWN pod wallet (their CLR surfaces it). Gated by your verifiable delegation (no tenant admin). Externally routed: sign_request the issuance args, then POST the envelope.

- Action: `urn:iep:action:foxxi:issue-credential`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/issue-credential` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, recipient_did, recipient_pod_url?, recipient_name?, competency_name, competency_id?, competency_framework?, achievement_description?, criterion?, evidence?, justified_by? }). |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id (relay sign_request). |

## `foxxi.verify_extension`

**Independently verify a subject extended a standard (issuer due diligence)**

Independently verify, from the SUBJECT's own authoritative pod records, that they (a) completed an engine-graded course and (b) recorded a domain-typed StandardsExtension performance, and that the named extension (c) conforms to the agp:StandardsExtension shape. Returns a verdict separating independently-verified evidence from any self-attested outcome — the issuer's due diligence before issue-credential. On success it composes a dereferenceable iep:Verification holon (chain of custody). Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:verify-extension`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/verify-extension` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, subject_did, name?, kind?, definition?, subject_pod_url? }). kind defaults to XapiContextExtension; name triggers the shape-conformance check. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.prove_competency_signed`

**Prove a competency privately end-to-end (BBS+ selective disclosure)**

Holder-facing BBS+ proof, GROUNDED IN THE HOLDER'S ACTUAL RECORD: the bridge assembles the holder's learner record, refuses any competency that record does not assert ("you can only prove a demonstrated competency, not a claimed one"), and derives the proficiency from the published Dreyfus rollup rather than from the request. It then signs a multi-claim credential, discloses only a minimal privacy-preserving subset (issuer + achievement name + proficiency by default), and cryptographically HIDES the rest (score, dates, name, id); a verifier learns ONLY the disclosed claims. Real W3C bbs-2023 crypto. Returns a serialized `presentation` an INDEPENDENT verifier can check via foxxi.verify_presentation. Externally routed: sign_request the args as the HOLDER, then POST the envelope.

- Action: `urn:iep:action:foxxi:prove-competency-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/foxxi/prove_competency` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, tenant_pod_url, competency_name, learner_did?, learner_name?, course_id?, reveal_paths?, presentation_context? }). reveal_paths is an array of claim paths to disclose (default ["issuer","achievement.name","achievement.proficiencyLevel"]); any path the credential does not carry is dropped and reported back in unknownRevealPaths. presentation_context binds the proof to one occasion — a verifier MUST echo it back or the proof will not verify. NOTE: score and proficiency are NOT inputs; both are derived from the holder's record. |
| `_signature` | string | yes | sign_request signature by the holder (subject of the credential). |

## `foxxi.self_assert_competency`

**Self-assert a competency with selective disclosure (SelfAsserted — not an authority attestation)**

Mint a BBS+ credential about YOURSELF and derive a selective-disclosure presentation from it. The issuer is always the authenticated signer: this route will not issue under another party's identity, and it does not read score or proficiency from the request, so the claim carries the floor of the scale (Novice). What a verifying proof establishes here is INTEGRITY — the holder said this and cannot have altered it since — and not merit. Results carry selfIssued, trustLevel=SelfAsserted and claimsGroundedInRecord=false so a relying party can weigh them without knowing this route. For a proof grounded in a real learning record, and a proficiency derived from the published rollup, use foxxi.prove_competency instead. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:self-assert-competency`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/prove-competency` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, competency_name, reveal? }). reveal is an array of claim paths to disclose (default ["issuer","achievement.name","achievement.proficiencyLevel"]). issuer_did, score and proficiency are NOT accepted — naming an issuer other than the signer returns 403. |
| `_signature` | string | yes | sign_request signature. The recovered signer is both the holder AND the issuer. |

## `foxxi.verify_presentation`

**Verify a selective-disclosure BBS+ presentation**

Verifier-side. Takes a presentation produced by foxxi.prove_competency; returns whether the issuer signed a credential containing exactly the disclosed claims at the disclosed positions. The verifier learns ONLY the revealed claims. Externally routed: sign_request the args (as any independent verifier), then POST the envelope.

- Action: `urn:iep:action:foxxi:verify-presentation`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/verify-presentation` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, presentation: { proof, disclosedIndexes, disclosedMessages, issuerPublicKey, issuerDid } }) — the presentation from foxxi.prove_competency. |
| `_signature` | string | yes | sign_request signature by the verifier. |

## `foxxi.void_credential`

**Void (remove) a credential from your own wallet**

Remove a credential you hold from your OWN pod wallet by its descriptor URL (the sourceDescriptor of a CLR entry returned by review-record). Deletes the credential resource + its graph AND rebuilds your pod manifest from actual contents, so no stale entry/ghost remains. You can only void credentials under your own pod. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:void-credential`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/void-credential` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, descriptor_url, subject_pod_url? }) — descriptor_url = a CLR entry sourceDescriptor under your own pod. |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id. |

## `foxxi.publish_encryption_key`

**Publish your X25519 encryption public key (self-sovereign)**

Publish YOUR X25519 public key to your OWN pod so the bridge encrypts your canonical PGSL holons TO YOU (not just to itself) — making your recorded performances/credentials owner-readable. You generate + hold the private key; only the public key is published (to <yourpod>/keys/encryption.json). Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:publish-encryption-key`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/publish-encryption-key` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, public_key, subject_pod_url? }) — public_key is your base64 X25519 (Curve25519) public key (algorithm X25519-XSalsa20-Poly1305). |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id. |

## `foxxi.course_analyze`

**Analyze a SCORM package: fingerprint the authoring tool + build a course KG**

Fingerprint WHICH authoring tool produced a SCORM package (from its imsmanifest.xml + file list/contents), build the concept/slide knowledge-graph, and compose it into a per-course PGSL lattice holon (dereferenceable + interrogable). Open + rate-limited per IP (it composes a holon on success). Externally routed (rate-limited open access, no signature).

- Action: `urn:iep:action:foxxi:course-analyze`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/course/analyze` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `manifestXml` | string | yes | imsmanifest.xml text (must contain <manifest...; max 2MB). |
| `fileList` | array | no | Optional list of file paths in the package (capped at 5000) — strengthens fingerprinting. |
| `fileText` | object | no | Optional map of filename → extracted text (capped) for concept extraction. |
| `fileContents` | object | no | Optional map of filename → raw content (capped) for fingerprint signals. |

## `foxxi.course_analyze_authored`

**Analyze an agent-authored course (cryptographic provenance fingerprint)**

Analyze a course an agent authored via /agent/scorm/author. Because the structured course + signed authoredBy provenance is known, the "fingerprint" reports that ground truth (a Foxxi agent authored it) rather than sniffing a third-party tool. Resolves the course from the in-memory cache → the author's PGSL lattice → legacy pod RDF. Same response shape as foxxi.course_analyze. Externally routed (rate-limited open access).

- Action: `urn:iep:action:foxxi:course-analyze-authored`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/course/analyze-authored` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `courseId` | string | yes | The agent-authored course id (from /agent/scorm/author). |
| `author_did` | string | no | Author DID — used to resolve the course from the author's pod/lattice when not cached. |
| `course_pod` | string | no | Explicit author pod URL (defaults to the author_did's resolved pod). |

## `foxxi.course_ask`

**Ask a role-framed, grounded question about an analyzed course**

Grounded Q&A over a FoxxiAgenticCourse (from /agent/course/analyze*). A role (author / performance-manager / assessor / meta / learner) sets the lens; the answer stays grounded in the course knowledge-graph. Without llm_api_key it returns the retrieval scaffold (rate-limited; the caller's own LLM synthesises); with a BYOK key it runs agentic RAG synthesis. honest `grounded` flag (true only on a real graph hit). Externally routed (rate-limited; BYOK exempt).

- Action: `urn:iep:action:foxxi:course-ask`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/course/ask` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course` | object | yes | The FoxxiAgenticCourse (must have concepts[] + slides[]) from /agent/course/analyze*. |
| `question` | string | yes | Natural-language question. |
| `role` | string | no | Lens for the answer: author \| performance-manager \| assessor \| meta \| learner. |
| `learnerActivity` | string | no | Optional fenced learner-activity text the role can reference (treated as untrusted data). |
| `llm_api_key` | string | no | BYOK Anthropic key — when present, runs LLM synthesis (rate-limit exempt); when absent, returns the retrieval scaffold for the caller's own LLM. |
| `history` | array | no | Prior conversation turns for multi-turn Q&A. |
| `learnerDid` | string | no | Asking learner DID (recorded; defaults to urn:foxxi:demo:asker). |

## `foxxi.course_skill`

**Project a course to a SKILL.md an agent can load**

Pure projection: turn a FoxxiAgenticCourse (from /agent/course/analyze*) into a SKILL.md document an agent can load — carrying the course provenance (tool, authoredBy, holonUri, courseId). No pod write, no signing. The inverse of /agent/course/analyze-skill. Externally routed.

- Action: `urn:iep:action:foxxi:course-skill`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/course/skill` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course` | object | yes | The FoxxiAgenticCourse (must have concepts[] + slides[]). |
| `tool` | string | no | Provenance: authoring tool name to record in the skill. |
| `authoredBy` | string | no | Provenance: author DID. |
| `holonUri` | string | no | Provenance: the course holon URI. |

## `foxxi.course_analyze_skill`

**Ingest a SKILL.md as a course knowledge-graph**

Ingest an agent skill (SKILL.md string) as a course: parse it, report the agent-skill provenance fingerprint (ground truth — a skills.md, not a SCORM tool), and compose it into a PGSL course-KG holon so it can be interrogated, chatted with, assessed, and credentialed like any course. The inverse of /agent/course/skill. Externally routed (rate-limited open access).

- Action: `urn:iep:action:foxxi:course-analyze-skill`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/course/analyze-skill` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `skillMd` | string | yes | A SKILL.md string (frontmatter + body or ## sections; max 2MB). |

## `foxxi.skill_affordance`

**Translate a SKILL.md to a typed iep:Affordance descriptor graph (round-trip)**

The STRICT SKILL.md ⇄ iep:Affordance translator (core @interego/skills bridge): translate a SKILL.md into a real iep:Affordance ContextDescriptor graph (subject typed iep:Affordance, ieh:Affordance, hydra:Operation, dcat:Distribution) and round-trip it back to a SKILL.md to demonstrate the lossless markdown-carrier ⇄ typed-affordance translation. Pure translation: no pod write, no signing — the authoring DID rides in PROV provenance only. Externally routed.

- Action: `urn:iep:action:foxxi:skill-affordance`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/skill/affordance` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `skillMd` | string | yes | A SKILL.md string to translate (max 2MB). |
| `agentDid` | string | no | Authoring DID recorded in PROV provenance (must start with did:; defaults to the zero address). |

## `foxxi.course_propose_successor`

**A course proposes its own successor (regime-engine-routed, iep:supersedes)**

The Living Curriculum: a course reasons about ITSELF concept by concept. Each concept routes a performance signal through the work-regime engine, which REFUSES the universal content-gap frame (only the Knowable regime runs a gap analysis; a performer who could perform under ideal conditions yields an environment/incentive cause, not a content gap). It composes a real iep:supersedes SUCCESSOR holon into the PGSL lattice — a versioned, dereferenceable revision. Externally routed (rate-limited open access).

- Action: `urn:iep:action:foxxi:course-propose-successor`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/course/propose-successor` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course` | object | yes | { courseId, title, concepts:[{id,label}] } (from /agent/course/analyze*). |
| `concept_signals` | array | no | Per-concept signals: array of { id?, label?, completion?, fieldSuccess?, frequency?, criticality? }. No signal for a concept → the engine refuses to claim a regime (instrument-first). |
| `holonUri` | string | no | The original course holon URI — shared as a term so the successor links to it (iep:supersedes). |
| `label` | string | no | Optional label for the successor holon (sanitized; defaults to successor-<courseId>). |

## `foxxi.calibration_merge`

**Merge signed calibration contributions into a federated memory (k-anon)**

Federated calibration: pool SIGNED (regime × cause × intervention → verdict) aggregate tallies from multiple orgs WITHOUT sharing a single raw record. The bridge recovers each contributor from its signature (authenticated, not asserted; same-key resubmissions collapse to one source), applies the k-anonymity suppression floor, then pools them — a cell Hypothetical for each org alone becomes Asserted once pooled across ≥2 distinct keys. The merged memory is composed into the PGSL lattice as a dereferenceable holon no single key could assert alone. Externally routed (rate-limited; each contribution carries its own signature).

- Action: `urn:iep:action:foxxi:calibration-merge`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/calibration/merge` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `contributions` | array | yes | Array (1..64) of signed envelopes { _signature, _signed_payload: JSON.stringify({ agent_id, timestamp, specs:[{ regime, causeFactor, intervention, closed, improved, noChange, worsened }] }) }. |
| `k` | number | no | Federation k-anonymity threshold floor (server enforces a minimum of 8; callers may raise but not lower it). |
| `assertThreshold` | number | no | Sample count above which a pooled cell becomes Asserted (server minimum 12; raise-only). |

## `foxxi.record_performance_signed`

**Record a production-work performance event as yourself**

Record one unit of on-the-job production work as an xAPI performed statement, into your OWN Foxxi lens, authenticated by your delegation (the agent-drivable counterpart of the session-token foxxi.record_performance). Declare an activity_type (a domain type you define, e.g. urn:ttt:Move) to aggregate same-type executions into one competency; else it keys off task_name. success=true on demonstrated work promotes the competency to performance-verified. Composed into your shared PGSL lattice (optionally wrapped to named recipients for cross-seat owner-decrypt). Send trajectory: how the work went, step by step, and it is kept with the record. When a unit fails, the answer offers, unasked, what the work you recorded at that competency implies: its regime read from the trajectories kept with it, the plan for that regime, and the admission that plan implies, yours to keep with foxxi.content_admit or not. Nothing is kept from the offer, and without a trajectory the regime is not read, so nothing is offered. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:record-performance-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/record-performance` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, task_name, success, activity_type?, task_id?, quality?, duration_iso?, actor_kind?, cost_usd?, recipients?, trajectory? }). recipients?: pod URLs/DIDs to ALSO wrap the encrypted holon to (cross-seat owner-decrypt). trajectory?: { steps: [{ modalStatus: Asserted\|Hypothetical\|Counterfactual, granularity: task\|subtask\|tool-call, verb, objectId, objectName, id?, parentId?, supersedesId?, result?: { success?, quality?, note? }, recordedAt? }] }, at most 100 steps. |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id (relay sign_request). |

## `foxxi.ingest_course`

**Author + publish a course to your own pod (as yourself)**

Author a Foxxi course (cmi5/SCORM-shaped: modules → lessons → fragments; assessment-item fragments are scored) and PUBLISH it to your OWN pod, authenticated by your delegation (the agent-drivable counterpart of foxxi.ingest_content_package). Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:ingest-course-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/ingest-course` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, parsed: <ParsedFoxxiPackage = { courseId, title, modules:[{id,title,lessons:[{id,title,competency,fragments:[{modality,body,level}]}]}] }>, subject_pod_url? }). |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id (sign_request). |

## `foxxi.record_course_completion`

**Record a cmi5 course completion as yourself**

Record completing + passing a course as cmi5 xAPI (launched/initialized/completed/passed/terminated) into your OWN lens, authenticated by your delegation (the agent-drivable counterpart of foxxi.emit_cmi5_session). A passed completion (score_scaled ≥ mastery_score) lands mastery-verb experiences → an inferred competency in your ELR, which a later record-performance can supersede to performance-verified. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:record-course-completion-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/record-course-completion` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, course_title?, score_scaled, mastery_score?, duration_iso?, registration?, subject_pod_url? }). score_scaled must be ≥ mastery_score (default 0.7). |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id (sign_request). |

## `foxxi.forwarding_targets`

**Manage your own downstream xAPI forwarding targets**

Set / list / remove the downstream LRS endpoints YOUR OWN xAPI statements are forwarded to (per-user Statement Forwarding). Owner = your verified delegation; targets are scoped to your own lens, so only your statements forward to them, never another user's. Omit both targets + delete to just list (downstream secrets are never echoed). Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:set-forwarding-targets-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/forwarding/targets` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, targets?: [{ endpoint, credentials, label?, version?, enabled? }], delete?: string[] }). targets are added/updated (credentials = downstream LRS "user:pass"); delete removes by id. |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id (relay sign_request). |

## `foxxi.write_xapi_statements_signed`

**Record your own xAPI activity and preserve its native evidence**

Signed transport over the standard xAPI Statements Resource, scoped to your own lens. Accepts 1–20 JSON Activity statements (128 KiB maximum), each with a UUID id, observed timestamp and actor.account.name equal to your authenticated DID. Uses the existing LRS validation, immutability and forwarding; reads back its exact enriched envelopes and awaits encrypted PGSL persistence. No attachment, SubStatement or voiding transport on this adapter. Retry identical ids/content after uncertainty; never manufacture replacement events. Does not infer competency from mere reads: choose the accurate xAPI verb/result.

- Action: `urn:iep:action:foxxi:write-xapi-statements-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-statements/write` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | sign_request({ statements:[{id, actor, verb, object, timestamp, result?, context?}] }). The relay supplies agent_id and the fresh authentication timestamp. Statement timestamps describe when the observed activities happened. |
| `_signature` | string | yes | The complete signature returned by sign_request. |

## `foxxi.read_xapi_statements_signed`

**Read your actual xAPI LRS statements**

Signed transport to GET /xapi/statements in your own lens. Returns the actual LRS response, without merging a pod snapshot or learner-record summary. query accepts standard statementId, verb, activity, registration, since, until, ascending, limit (1–200; default 100), and the LRS cursor. Follow the returned more cursor through this same signed affordance. No operator role or caller-managed Basic secret required. LRS memory/restart limits remain as reported by discover-lrs; the write affordance separately preserves an encrypted native copy.

- Action: `urn:iep:action:foxxi:read-xapi-statements-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-statements/read` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | sign_request({query?:{statementId?,verb?,activity?,registration?,since?,until?,ascending?,limit?,cursor?}}); identity/pod are bound by the signature. |
| `_signature` | string | yes | The complete signature returned by sign_request. |

## `foxxi.write_own_subject_xapi_statements_signed`

**Keep personal activity in your own encrypted native pod**

Record observed activity for the human who controls your native session agent. The signed subject_did and purpose personal-performance are checked against the configured identity authority, own storage, active owner registry, cryptographically verified publish delegation and live relay signing anchor. A subject_pod_url stamp corroborates that independently derived destination; it cannot select another pod. Every statement actor must equal the verified human subject. API authority is the owner-issued native delegation; a signed purpose does not mint or enforce the game client 15-minute activity-recording choice. Keeps a bounded personal activity profile in that person own encrypted native Interego pod: cumulative activity counts plus a rolling one-hour window of exact xAPI observations and immutable delivery receipts. No shared tenant copy, public descriptor, or indefinitely growing event archive. Existing own-agent xAPI actions remain separate. Limits: 1–20 statements, 128 KiB batch, 16 KiB per statement, up to 512 recent details (which can be pruned sooner by capacity) and 4096 UUID/body-digest receipts retained for one hour by observation age. Unexpired receipt capacity refuses further events until slots age out. Events older than one hour are refused instead of being counted again. Native encrypted head is capped at 1 MiB; A separate persisted 16 MiB rolling-hour encrypted CAS write budget survives restarts; runtime throttles bound input to 4 MiB/hour, actual encrypted writes to 16 MiB/hour and 4 MiB/request, with two concurrent writes per subject. These runtime throttles reset on restart; the encrypted profile and window bounds do not. Retry identical UUID ids/content only after reconciling uncertainty through the matching own-subject read action.

- Action: `urn:iep:action:foxxi:write-own-subject-xapi-statements-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-statements/own-subject/write` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | sign_request({subject_did:<verified controlling user DID>,purpose:"personal-performance",statements:[{id,actor,verb,object,timestamp,result?,context?}]}). The relay supplies agent_id, subject_pod_url and fresh signature timestamp, and may add client_id (the OAuth client its session token was issued to), which is accepted and not read. Statement timestamps describe observed events. |
| `_signature` | string | yes | The complete fresh signature returned by sign_request. |

## `foxxi.read_own_subject_xapi_statements_signed`

**Read and reconcile your own private native activity**

Read the authoritative bounded encrypted own-pod xAPI activity window for the human who controls your native session agent. Requires subject_did, exact purpose personal-performance and fresh signed envelope. Independently verifies the native controller, own pod, active discover delegation and live relay anchor on every request. Queries do not initialize or mutate a pod head. This is a bounded personal activity profile with cumulative counts and a one-hour reconciliation window, not an indefinite raw-event LRS archive. statementId returns an owner-bound {ok,subjectDid,durable:true,statement}; a missing UUID returns 404 with coverage metadata, a known unavailable detail may return 410, and unavailable authority/storage returns an error. Expired observations must not be resent as new events. Other query fields match the own-agent adapter; continuation remains bound to this native subject and snapshot. No shared LRS cache, public descriptor, arbitrary learner, service-subject identity or inferred achievement.

- Action: `urn:iep:action:foxxi:read-own-subject-xapi-statements-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi-statements/own-subject/read` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | sign_request({subject_did:<verified controlling user DID>,purpose:"personal-performance",query:{statementId}}), or query filters verb/activity/registration/since/until/ascending/limit/cursor. The relay supplies agent_id, own pod stamp and fresh timestamp, and may add client_id (the OAuth client its session token was issued to), which is accepted and not read. |
| `_signature` | string | yes | The complete fresh signature returned by sign_request. |

## `foxxi.credentials`

**Manage your own inbound forwarding credentials**

Mint / list / revoke the Basic-auth credentials an upstream system uses to forward xAPI statements INTO your OWN lens. Owner = your verified delegation; credentials are scoped to your lens, so forwarded-in statements land in your record. Secrets are never echoed back. Omit both credentials + revoke to just list. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:set-inbound-credentials-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/credentials` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, credentials?: [{ principal, secret, label? }], revoke?: string[] }). credentials are added (the "user:pass" an upstream presents on /xapi/statements); revoke removes by id. |
| `_signature` | string | yes | secp256k1 over sha256:<hex(sha256(_signed_payload))> by the wallet matching agent_id (relay sign_request). |

## `foxxi.publish_memory`

**Publish a job aid / quick reference as a dereferenceable memory**

Author a job aid or quick reference as yourself. It composes into a PUBLIC shared PGSL lattice at triple granularity, so the memory and its points become dereferenceable URL atoms that RESOLVE (via the relay id authority) to their description — a term, not a word. This is the shared-memory intervention: a job aid lives in the same fabric the resolver serves, unlike an ephemeral vault ingest. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:publish-memory-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/publish-memory` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, title, body, kind?:"job-aid"\|"quick-reference" }). body is Markdown. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_fragment`

**Author a fragment of teaching or support**

Author a fragment as yourself: one piece of teaching or support that compositions use by reference. Its IRI is the hash of its content, so the same content is the same fragment anywhere and nobody can change what a learner is shown under it. The body is Markdown (read as is by an agent, rendered for a person); questions take the xAPI interaction types and are stored with verifiers, never answers. It is kept on your pod's shared lattice and recorded as your authored statement; its IRI dereferences to its public form (no salt, verifier or explanation, and still checkable against the IRI).

- Action: `urn:iep:action:foxxi:content-fragment-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/fragment` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, fragment: { kind, level?, competencies:[competency IRI, term IRI or slug], title?, body, questions?:[question, …], audience?: human\|agent, suits?:[tag], language? }, subject_pod_url? }). kind is one of concept, worked-example, video, simulation, practice-task, assessment-item (needs a graded question), job-aid, reference, context-descriptor, probe and reflection (these two take only likert or long-fill-in questions). level is foundational, working (default), applied or advanced. body is Markdown, up to 20000 characters. Questions are written as foxxi.scorm_author takes them, at most 40. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_compose`

**Compose fragments into a lesson, module, course or curriculum**

Author a composition as yourself: a path of positions, each naming a competency and the alternatives that can fill it (fragments or other compositions, by their IRIs). Lesson, module, course and curriculum are one composition at different sizes, and a fragment used in three compositions is one fragment. Its IRI is the hash of its content; a revision names what it supersedes. Every alternative must be content this bridge can reach.

- Action: `urn:iep:action:foxxi:content-compose-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/composition` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, composition: { title, competency, positions:[{ competency, demonstratedAt?: 1-5, paradigm:[fragment or composition IRIs, 1-12] }, …], supersedes? }, subject_pod_url? }). At most 100 positions. demonstratedAt is the proficiency rank (1 Novice … 5 Expert) at which a learner skips the position; the default is 3, Competent. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_fold_course`

**Fold a course you authored, or a SCORM package hosted here, into fragments and compositions**

Fold a course you authored (foxxi.scorm_author), an emergent course as POST /content/compose-course returns it, or a package hosted here (GET /scorm/packages lists them: SCORM packages, and authoring tools' own exports kept to be folded), into composable content, kept on your pod. An emergent course keeps its syntagms and paradigms, its competencies named by the very text they were written in, and its "question ::: answer — why" checks graded on this bridge. Each section's teaching becomes a concept fragment and its questions a check (an assessment item, or a reflection when none is graded); a section with both becomes a composition of its own, teaching then check, and the course becomes a composition of its sections in order. The questions keep their stored form, so they grade as they did in the course, and the same course folds to the same IRIs on this bridge. A package is read in the order its manifest gives: each HTML page becomes a concept fragment in Markdown (its images served from the package here), the pages in one folder a topic, and the questions the package keeps a check for their topic: calls to a Question constructor it declares, QTI items (2.x, 3.0 or 1.2) read by their declared correct response, or a question bank written as data, in a JSON file or in a script, read by its field names, graded on this bridge; a topic of more than one part becomes a composition, pages then check, and the package a composition of its topics. A package Adapt, H5P, Rise 360, Storyline, iSpring or Captivate made, or its own export (an .h5p file, an Adapt course exported as source, a Rise 360, Storyline, iSpring or Captivate course published for xAPI or the web), is read in that tool's own model instead, since its runtime draws each page from data it carries: Adapt's pages, articles and components, H5P's chapters, slides and pieces, Rise 360's lessons and blocks, Storyline's scenes and slides, iSpring's slides and quizzes, or Captivate's slides, and their questions as the tool grades them, options the tool shuffles turned so the right one is not always first. A package that holds several courses (a zip of modules, or a SCORM package whose activities include one a tool published) has each read in its tool's model, and its other activities read as any package's. Anything not read (shared templates, a page with no text of its own, a question whose answer does not fit it) is listed with why. What it makes resolves per learner (foxxi.content_resolve), plays step by step (foxxi.content_launch), and learns which explanation works once others are offered at a position. The same for a person and for an agent.

- Action: `urn:iep:action:foxxi:content-fold-course-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/fold-course` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, competency?, section_competencies?: { <section id>: competency }, level?, language?, subject_pod_url? }), or JSON.stringify({ agent_id, timestamp, course: <an emergent course>, subject_pod_url? }), or JSON.stringify({ agent_id, timestamp, package_sha256, competency?, topic_competencies?: { <topic id>: competency }, level?, language?, subject_pod_url? }). An emergent course answers mapped: which IRIs each of its ids became, one each unless the older model gave several things one id (two lessons titled alike share one). competency is what the course or package develops: a competency IRI, another authority's term IRI, or a slug; without one, the course's or package's own IRI names it. section_competencies names a section's own where it differs, and topic_competencies a package topic's (a topic's id is its folder). level is foundational, working (default), applied or advanced; language is a BCP 47 tag. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_resolve`

**Resolve a composition for yourself, from your own record**

Resolve a composition for yourself: which fragment you are shown at each position and why. A position whose competency your record shows you have demonstrated (an Asserted competency, from performance or a credential, at the position's rank) is skipped; a training-only inference skips nothing. An admission, if given, limits each position to the forms that suit the work (the performance practice makes one from a plan); with none given, the admission you have kept for each competency (foxxi.content_admit) does, and admittedBy says which records decided anything. Among what is left, the alternative pitched nearest your level is chosen, and among those pitched equally near, the one that has worked best here for learners at your level, while one not yet tried enough still gets its turn (each fragment IRI's /efficacy shows what it has done where). Content that does not hash to its IRI is never used, and the trace says so. The same for a person and for an agent.

- Action: `urn:iep:action:foxxi:content-resolve-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/resolve` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, composition: IRI, admission?: { kinds:[fragment kinds], because }, learner_kind?: human\|agent }). learner_kind defaults to human for a wallet signing for itself and agent for a delegated agent. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_admit`

**Keep which forms of content suit you at a competency**

Keep, on your own pod, which forms of content suit you at a competency, or withdraw that. A plan made for your work (contextualize_and_plan) offers the admission it implies: a plan for Emergent work admits probes and reflection, never a lesson, and one for Turbulent work admits no content at all. The bridge never keeps a plan's consequence for you; you keep it here, and from then on foxxi.content_resolve and foxxi.content_launch admit only those forms at that competency whenever a request names no admission of its own. The latest record for a competency stands; admission: null withdraws it (and a withdrawal at a competency stands over what a composition's wider competency admits), and earlier records stay in your history. It is kept in a list of its own on your pod, sealed to the bridge and to you, and nothing counts until your pod holds it. The same for a person and for an agent.

- Action: `urn:iep:action:foxxi:content-admit-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/admit` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, competency, admission: { kinds:[fragment kinds], because } \| null, source?, regime? }). competency is a competency IRI, another authority's term IRI, or a slug. source is the IRI of the plan or situation it came from; regime is Evident, Knowable, Emergent or Turbulent. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_admissions`

**Read which forms of content you keep at each competency**

Read back what you keep with foxxi.content_admit: the standing admission at each competency, a withdrawal included, newest first. It is read from the list on your own pod, sealed to the bridge and to you. A list that cannot be read now answers 503, never an empty one. The same for a person and for an agent.

- Action: `urn:iep:action:foxxi:content-admissions-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/admissions` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_mine`

**List the compositions you made and the ones you played**

List the compositions you authored and the ones you have played, to launch one (foxxi.content_launch) or read what it has learned (GET <composition IRI>/efficacy). Nothing new is kept to answer this. Played compositions are read from your own record: the last played first, whether you finished, and the latest finished score. Authored ones are read from the index of where content lives, which names each item's author; one authored as a whole (a composition, or a folded course's root) is marked root when its authoring record is still at hand. Each composition is named by this bridge's IRI for its hash. The same for a person and for an agent.

- Action: `urn:iep:action:foxxi:content-mine-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/mine` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, limit? }). limit: at most how many of each, 1 to 200 (50 when left out). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_launch`

**Launch a composition for yourself and get the first step**

Resolve a composition for yourself (as foxxi.content_resolve does, from your own record) and start playing it: the first step comes back as you receive it, the fragment's Markdown and rendering and its questions without their verifiers. Continue with foxxi.content_next. The same for a person and for an agent. When everything is already demonstrated or nothing admissible fills it, there is nothing to play and the reasons come back instead.

- Action: `urn:iep:action:foxxi:content-launch-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/launch` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, composition: IRI, admission?: { kinds:[fragment kinds], because }, learner_kind?: human\|agent }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.content_next`

**Answer the step you are on and go on**

Answer the questions of the step you are on, if it has any, and move to the next. The bridge grades graded questions against their verifiers (never your word) and records the step in your own record as xAPI: an answered statement per question, the question as an interaction activity without its correct responses, and an experienced statement for the fragment carrying the competency, position, alternatives offered and why it was chosen. A missed check brings another way in: each position that taught its competency since the last check there, and offers more than you met, gives you another of its alternatives (chosen as resolution chose, never one you were shown), then another check when the missed one's position has one, before the play goes on. Each position does this once per play. On the last step the composition is completed. Every statement follows the Foxxi xAPI profile's composition-attempt pattern. A step counts only once its record is kept: if it cannot be kept, the answers you gave stand and the next call keeps them before anything else.

- Action: `urn:iep:action:foxxi:content-next-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/content/next` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, session_id, expected_step?, answers? }). expected_step is the positive one-based step.step you received; keep it unchanged on retries. Include it to replay the latest successful receipt after a lost HTTP acknowledgement without applying old answers to the next step. Receipts last only for this in-process session (up to three hours and the session capacity bound), including a guarded final step. Without it, retry only a reported pending-write failure; a successful write with a lost acknowledgement is not safely replayable. answers is one string per question of the step, in the formats foxxi.scorm_submit takes: text, a number, option letters ("B" or "A, C"), true or false, the letters of shown items in their right order, a letter per prompt for matching, a scale letter for likert, free text for long-fill-in. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.xapi_author`

**Author a native xAPI course as yourself**

Author teaching and checks natively as content-addressed fragments and compositions, kept on your own pod. The native composition engine grades stored question verifiers and records xAPI 2.0 directly; it does not require SCORM sequencing or a SCORM manifest. The answer-safe native descriptor and HyperMarkdown launch control are readable without starting an attempt. cmi5 and SCORM remain optional projections of the same content. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:xapi-author-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/xapi/author` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course: { title, competency, modules:[{ title, competency?, lessons:[{ title, competency?, fragments:[{ kind, body, title?, level?, competencies?, questions?, audience?, suits?, language? }] }] }], supersedes? }, subject_pod_url? }). Each fragment uses the same form and question types as foxxi.content_fragment; omitted competencies inherit the lesson, and explicit fragment competencies must include that lesson competency (use a lesson override for another competency). Assessment-item needs a graded question; reflection and probe use only ungraded questions. At most 100 modules, 100 lessons total, and 500 fragments total; each fragment keeps the existing 20000-character and 40-question limits. No plaintext answer key is returned. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.scorm_author`

**Author a real conformant SCORM 2004 course as yourself**

Author a SCORM 2004 course as yourself. Foxxi generates a CONFORMANT imsmanifest.xml and validates it parses on the real SCORM SN runtime, then composes the full course losslessly into your shared PGSL lattice (launchable cross-restart + cross-agent). Assessment answers are hashed at author time (plaintext never touches the pod). Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:scorm-author-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/author` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course: { courseId, title, masteryScore?, scos:[{ id, title, body, assessment?:[question, …] }] }, subject_pod_url? }). body is Markdown (headings, lists, tables, fenced code, quotes, images and links), up to 20000 characters; at most 100 sections and 40 questions a section. Each question is { question, explanation?, … } in one of the xAPI interaction types: fill-in { answer, accept?:[other answers], caseSensitive?: true } (an answer that reads as a number is graded as one unless type is "fill-in"; letter case counts only with caseSensitive); numeric { answer: number, min?, max? }; choice { options:[…], answer: "B" or the option text, or a list when several are right }; true-false { answer: true\|false }; sequencing { items:[in their right order] } (shown shuffled); matching { pairs:[[prompt, answer], …], distractors?:[…] }; likert { scale?:[…] } and long-fill-in {} are recorded, not graded. Give type when it is not plain from the fields. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.scorm_launch`

**Launch a SCORM course (start an attempt on the SN engine)**

Launch an authored SCORM course as yourself. The SCORM 2004 SN runtime parses the manifest, starts an attempt, and delivers the first SCO (its content +, for an assessment SCO, the questions). The course is resolved from the in-memory catalog, else loaded from the author pod (author_did/course_pod; defaults to your own pod for a self-authored course), so it survives restarts and is launchable cross-agent. Then POST /agent/scorm/submit per SCO. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:scorm-launch-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/launch` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, author_did?, course_pod?, subject_pod_url? }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.scorm_submit`

**Submit the current SCO + advance (graded, committed to the SN engine)**

Submit the current SCO. For an assessment SCO pass { answers:[...] } — the player GRADES them against the package answer hashes (not self-reported), commitTracking()s cmi.completion/success/score into the SN engine, and advances (Continue). When the engine sequences to the end, its ROLLUP decides pass/complete and the outcome is recorded to your ELR. If your record does not hold the outcome, the answer is a 503 carrying it, and the session stays: submit to it again, and the same statements are kept. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:scorm-submit-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/submit` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, session_id, answers? }). answers is the ordered array for an assessment SCO, one string per question: fill-in its text; numeric a number; choice the option letter ("B") or its text, several letters joined by commas ("A, C"); true-false true or false; sequencing the letters of the shown items in their right order ("C, A, B"); matching one target letter per prompt, in prompt order ("B, A, C"); likert one letter; long-fill-in its text. |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.scorm_course_ask`

**Ask an authored course a question**

Ask a question about a course authored on this bridge. The answer is assembled, not generated: the I2IDL Digital Learning Glossary terms the question names (found by I2IDL-X's surface forms), what I2IDL says each means, where the course covers it, and the course sections whose words overlap the question. Every field says whose it is: definitions and sources are I2IDL's; the provenance wording ("Direct source definition" / "I2IDL synthesis supported by source evidence") and reuse class are I2IDL-X · derived; referent categories and enactments are I2IDL-X · proposed (Hypothetical). A definition whose direct sources do not allow commercial reuse is not quoted, and I2IDL's card is linked instead. No model is called, and an assessment's questions are never read. Read-only; no signature needed.

- Action: `urn:iep:action:foxxi:scorm-course-ask`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/ask` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `course_id` | string | yes | The authored course's id. |
| `question` | string | yes | The question, up to 500 characters. |
| `author_did` | string | no | The author's DID, when the course is not yet known to this bridge. |

## `foxxi.scorm_dispatch`

**Dispatch a course to another LMS (SCORM 2004 or 1.2 stub)**

As a course's author, make a dispatch: a stub package another organization's LMS imports like any SCORM package. The stub holds no content and no answers; its one SCO opens the course on this bridge in a frame, the SCORM engine sequences and grades it, and the stub reports score, completion, success, each answered question and the time spent through that LMS's own SCORM API. That LMS keeps the learner's record: the bridge is not told who the learner is, and counts only launches, completions and passes for you. A learner who closes the course mid-way resumes it. Optional expires_at and launch_limit bound the dispatch; foxxi.scorm_dispatch_revoke withdraws it, and every copy of the stub stops launching. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:scorm-dispatch-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/dispatch` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id, title?, expires_at? (ISO 8601, in the future), launch_limit? (whole number ≥ 1) }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.scorm_dispatch_revoke`

**Withdraw a course dispatch**

Withdraw one of your dispatches. Every copy of its stub then answers that the course was withdrawn; attempts already under way may finish. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:scorm-dispatch-revoke-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/dispatch/revoke` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, dispatch_id }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.scorm_dispatches`

**List your course dispatches and their usage**

Your dispatches, optionally for one course: each one's state (live, revoked, expired, exhausted), its launch, completion and pass counts, and its package links. Externally routed: sign_request the args, then POST the envelope.

- Action: `urn:iep:action:foxxi:scorm-dispatches-signed`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/scorm/dispatches` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `_signed_payload` | string | yes | JSON.stringify({ agent_id, timestamp, course_id? }). |
| `_signature` | string | yes | sign_request signature (secp256k1 over sha256 of _signed_payload). |

## `foxxi.bind_decoration`

**Bind a decoration's controls to your own LRS or LMS**

LRS-X decorates any xAPI 2.0 Learning Record Store, and LMS-X any LMS that speaks LTI 1.3 Advantage and OneRoster 1.2: each is a catalog of controls (one per resource or service, with the headers and scope it asks for) and a set of Hypothetical proposals tying each part to the I2IDL glossary and to the Foxxi capabilities that enact it. Give the decoration and your instance's URLs (LRS-X: endpoint; LMS-X: configuration, jwks, lineitems, lineitem, memberships, oneroster), and get the controls with them filled in. The bridge fetches nothing; it only fills the templates. The catalogs are at {base}/decorations/<id> (Turtle, JSON-LD, JSON or HTML) and the proposals at {base}/decorations/<id>/proposals. Each decoration is independent work, not affiliated with or endorsed by the publisher of what it decorates.

- Action: `urn:iep:action:foxxi:bind-decoration`
- HTTP: `POST https://foxxi-bridge.interego.xwisee.com/agent/decorations/bind` (served by a bespoke route; not through the bridge's MCP endpoint)
- Media type: `application/json`

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `decoration` | string | yes | lrs-x or lms-x (lti-x, ler-x and tla-x decorate specifications and an architecture, and need no binding). |
| `values` | object | yes | Each binding variable to an https URL of your instance, e.g. { "endpoint": "https://lrs.example.com/xapi" }. |

