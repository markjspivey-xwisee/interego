# Foxxi protected QA enrollment

This operator procedure applies only to the [isolated private citation plan](foxxi-private-citation-qa.md). No hosted tenant, identity session, owner consent or Meridian acceptance is recorded here. The dashboard and the ordinary bridge stay unchanged. All actions below use the private entrypoint `node --import tsx applications/foxxi-content-intelligence/bridge/private-citation.mts MODE`. No mode adds an HTTP write endpoint.

## What must already exist

- The protected QA identity service and an approved, authenticated QA gate with a new dedicated tenant root matching `/qa-[a-z0-9-]{8,56}/`. Use exact server-configured HTTPS origins `FOXXI_QA_IDENTITY_ORIGIN` and `FOXXI_QA_GATE_ORIGIN`, each with a separate QA hostname containing a `qa` DNS label. The identity server and bridge issuer are distinct. The existing destination checks still apply. Never use public production hosts, public membership, direct Docker DNS or a DNS override to satisfy them.
- Isolated operator, author and learner accounts from normal wallet sign-in on that issuer. Only use fresh fictional accounts. Each must have one wallet, a live non-guest session through the end of the lease and a matching issuer pod. The product subject comes from `/me` and is checked against the wallet in `/auth-methods/me`. Foxxi's `webId` is `did:ethr:` plus the checksummed wallet address. The Identity service separately returns an HTTPS WebID. The owner's pod must match the configured `ownPod`.
- An exclusive, bounded QA controller and credential store. Keep every session, capability and key out of logs, command arguments, images, the repository and chat. Bind origins and roles in trusted service configuration. Check that the gate enforces role-specific, path-limited capabilities and create-only conditional writes. The gate must reply 401 or 403 to anonymous reads. Its authenticated directory reader must see 404 for absent objects and 200 on successful reads. Verify the cost ceiling, external teardown deadline and outbound limits in the plan before provisioning any resources.
- A separate signed, initialized native head on the QA gate under `/citation-lrs/`. Never substitute an empty head or disable verification to initialize a stage. No ordinary user bearer confers authority over this store.

## Author and account dependencies

The account pod on this QA path is the Identity service's `u-eth-<12>/` spelling. Bind the exact `subject_pod_url` in the author's ordinary signed authoring request and verify the durable destination. A wallet-only default can select the other `eth-<12>/` spelling. Do not substitute a different source in the reader.

The ordinary authoring process must also have protected read, HEAD and conditional write access to its own lattice. Its default write authorization alone cannot perform the protected read before a create or edit. Prove an authenticated, owner-scoped authoring path or separate workload-authenticated ingress. Never relax anonymous access, share the reader's token with the authoring service, or broadly forward a user credential.

Account binding is checked at enrollment. Subsequent reads recheck the encrypted directory, policy, assignment and placement. They do not query Identity for a wallet unlink on every opening. Ensure the scoped controller withdraws access promptly on changes to an account or its wallets and test that behavior before hosted acceptance. Never leave the reader running when this cannot be enforced.

## Operator enrollment

Use the common runtime switch, closed authentication, admin WebID, scope, tenant pod, authoritative source, dashboard origin and bridge deployment URL in the plan. The QA admin encryption seed must be at least 32 characters. Use a fresh scope with distinct roles, the exact placement and a window of at most 30 minutes. Only `enroll` receives `FOXXI_QA_DIRECTORY_CREATE`. It also requires `FOXXI_QA_DIRECTORY_READ`. Do not pass the bridge private key, gateway token, native database capability or source reader credential to this process.

Pass one object on protected stdin with `sessions` keyed by `operator`, `owner`, `learner`, and `approval` containing the ordinary operator-signed `_signed_payload` and `_signature`. The operator signs these exact payload fields with their own QA wallet using the existing Foxxi signed-request protocol.

| Field | Required value |
| --- | --- |
| `action` | `create-qa-enrollment` |
| `agent_id` | Operator's lowercase wallet DID |
| `service` | Bridge issuer origin followed by `/private/citation-enrollment` |
| `identity` | Exact QA identity service origin |
| `scope` | The entire configured scope object, including all three roles, course, policy, event, placement and deadline |
| `timestamp` | Current UTC ISO instant within the lease, at most 60 seconds old |

The command checks all seven destination objects first. It uses the product publisher in memory to generate three encrypted graphs, descriptors and a single manifest. Only conditional create requests reach the gate. Every PUT must return 201. The manifest is last. The command re-reads and decrypts the published records before reporting success. A failed write can leave partial records. Quarantine and discard that disposable tenant through the authorized controller. Never overwrite or retry into it. The assignment does not grant permission to cite a passage.

## Verification and release boundary

Remove the creation credential and issuer sessions. Set separate directory and author read capabilities in `FOXXI_QA_DIRECTORY_READ` and `FOXXI_QA_AUTHOR_READ`. Supply the plan's normal signed native client settings with **read-only** native access to `preflight` and `reader`. The separate `command` process alone gets the native writer. Keep the gateway token only in the reader and Nginx.

Run `preflight` before `reader`. It checks the anonymous access barrier, reads an empty selection from the native signed head, and verifies all three current encrypted enrollment sections. It never calls the database write probe, opens a listener, grants consent or fetches a passage. A pass does not establish source readability. Continue with the actual operator placement, separate signed author publication and grant, then the exact operator assignment in the private plan. Verify hosted access in both directions through ordinary signed-in test accounts before rollout. Respect the existing lease and teardown requirements.
