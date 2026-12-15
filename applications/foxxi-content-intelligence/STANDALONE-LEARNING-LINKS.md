# Standalone Learning Links: isolated Foxxi Slice

This is a feature-off development slice. It is not mounted in the Foxxi bridge, does not touch production and does not establish Build Capable XCL parity.

- Author operations are signed-request adapter only. Map verified identity to owner and tenant on the server; never derive either from body fields. Ensure replay protection and bind the signature to method, route and clear payload.
- The revision resolver must authorize an immutable published rendition or content digest. It cannot simply return a mutable course ID. Existing SCORM dispatches are intentionally unchanged.
- The landing page does not register launches. A same-origin, rate-limited POST creates a pseudonymous registration pinned to the selected revision. It is an explicit launch, not a confirmed start; the engine can still refuse. To distinguish that case, reporting needs separate start and error events. The player route and launch engine remain adapter contracts.
- Outcome writes are internal only. The real adapter must close over the engine-owned attempt and bind it to the exact original registration and immutable revision. Define not-assessed separately from scored failure before broader content support.
- The pod adapter must use an authorized private resource with independently tested strong conditional-write semantics and private ACLs. Its bounded snapshot is not a high-volume data store; use tenant partitioning and indexed storage before scale. No public reporting route was added.
- The next acceptance check is one isolated integrated browser flow for author create, one stable URL and QR across replacement, no learner account, and same-registration launch and outcome with no other tenant visibility. Then add branding, reporting/export, xAPI/LRS routing and media support according to actual XCL Build capabilities.


## Approved immutable course pin
The isolated adapter binds a trusted publisher's tenant and owner to an approved artifact pointer and expected SHA-256. Its reader is supplied by the host and must enforce a byte budget while streaming and authorize only the configured private artifact origin. There is no mutable course fallback. A synthetic HTTP test opens unchanged link V1 then V2, reports a late V1 outcome under V1, and refuses changed bytes. The parser, course runner, publisher authentication and storage here remain fixtures, not production bindings.

## Native bridge fixture and production gate

Run `npm ci`, `npm run build:core`, `npm run build:leaves`, then
`node tools/smoke-foxxi-learning-links.mjs` from the workspace. The fixture launches the same bridge module and dispatch engine under a clean synthetic environment. It binds loopback only, denies non-loopback fetches, and uses a separate temporary HTTP listener for the enabled test harness. The bridge's own listener stays feature-off. The synthetic tenant, artifact approvals, and attempt ledger are not production authority. No fixture auto-mount is present in the bridge.

Before a one-tenant canary, verify the exact private tenant pod resource and a separate negative principal. Read back ACLs; deny unauthenticated and wrong-tenant resource and container reads; require strong ETags and use a fresh fixture to demonstrate one winner and one 412 for stale concurrent writes. Scope the publisher to a server-configured verified DID and tenant, with method/operation/nonce-bound signatures. Mount neither learner nor author controls on other tenants. Show the play route, reporting auth, v1/v2 digest and launch/outcome readback for one fictional learner before any wider rollout.

### Disabled-by-default mount

`FOXXI_LINK_PILOT_ENABLED=true` is an explicit single-tenant canary switch. It deliberately does nothing if the exact fictional tenant config is incomplete.

- `FOXXI_LINK_PILOT_CONFIG`: operator-controlled JSON with `fictional: true`, a single `tenant` starting with `synthetic-`, the exact recovered publisher DID, an HTTPS `privateStorage` ending in `/<tenant>/learning-links.json`, a verified `storageReceipt`, and up to eight `artifacts` (`selection`, `artifact`, `sha256`, `json`). Use only fictional preapproved course bytes; retain previously approved pins while in-flight attempts exist.
- `FOXXI_LINK_PILOT_STORAGE_BEARER`: only a secret bound to read/write the exact private fixture resource, not a broad pod or platform token. A receipt label is not proof: verify private ACL and conditional writes separately before enabling.
- Publisher requests reuse the bridge's signed envelope and must sign `operation: "POST /agent/learning-links/<action>"`, a fresh nonce and timestamp, and the action's arguments. Outer unsigned values are ignored. Nonces are consumed by the private CAS store within the timestamp window.
- Pilot play is a single-instance, one-hour disposable capability; it is not cross-restart/cross-device playback. Browser forms and JSON work without a learner account, and do not collect identifying information.
- Run `node tools/smoke-foxxi-learning-links.mjs --pilot` for the actual mounted bridge with a fake private HTTPS CAS service isolated inside the loopback process. This cannot prove real pod permissions, authorize publication or substitute for production verification.

### Dedicated SQLite canary option

The shared Interego CSS gate does not mark learning-link resources private. Its owner bearer is pod-wide and native CAS uses a different request/receipt protocol. Do not use it or the public catalog pod for this ledger. The production Foxxi bridge has no attached volume, and no dedicated role on the project’s existing PostgreSQL service was verified.

An isolated single-replica bridge can instead use `storageDirectory` ending in the exact configured fictional tenant, plus `FOXXI_LINK_PILOT_ISOLATED_SERVICE=true`. Supply neither `privateStorage` nor a bearer. The operator must verify a private persistent mount, owner-exclusive directory (0700 on Linux), and a receipt for durable isolation before enabling. SQLite keeps the nonce and attempt ledger in the process-only volume, without a network storage listener. It uses full synchronous commits, serializable write transactions and an 8 MiB snapshot cap. Do not use ephemeral container disk, a shared Windows folder, a symlink, or multiple replicas. Actual in-progress player state remains transient.

Test: `node tools/smoke-foxxi-learning-links.mjs --sqlite`. No infrastructure is provisioned by this fixture. A Railway volume may add storage charges and deployment interruption; creating a short-lived isolated canary needs explicit scope and cost verification. Do not attach a volume or change replicas on the existing production bridge to run this test.

### Bounded Railway-hosted loopback proof (not an external browser test)

The normal Dockerfile CMD remains unchanged. Only inside the approved isolated Railway service, override start command to `sh tools/foxxi-railway-canary-start.sh`. Set synthetic `FOXXI_CANARY_HOSTED_LOOPBACK=true`, `FOXXI_CANARY_COMMIT_SHA` to the exact approved source commit, and `FOXXI_CANARY_DEADLINE_UNIX` to an absolute deadline no more than 30 minutes away. Require a verified no-domain service named `foxxi-xcl-canary` in the separate `foxxi-xcl-canary` environment, one replica, no restart, and dedicated volume mounted at `/var/lib/foxxi-xcl`. Do not set production secrets; do not copy production variables.

The launcher fails closed on wrong commit, exact Railway project/environment/service IDs and names, directory, actual Linux mount, stale deadline, or advertised public/TCP route. It creates a fresh 0700 synthetic directory, launches the native bridge in a separate credential-free loopback process, checks the real browser form and report, waits for that process to exit, and independently reopens the SQLite file read-only to verify the original v1 result and nonce ledger survived. It prints only the approved minimal result/commit receipt, not identities, paths, reports, or keys. It intentionally leaves the disposable fixture on the mounted volume for cleanup. A second launch on the same volume refuses to reuse its existing fixture.

Before activation, verify no custom/public/TCP routes in the environment, workload caps, `timeout` availability in the built image, and separate scoped stop authority at the absolute deadline. Use the documented hosted exact-commit path, not an unpinned production branch or image tag. No browser parity claim without a separate authorized external browser test.

For Railway source builds set only the disposable canary's Dockerfile path to `deploy/Dockerfile.foxxi-bridge-canary`. Railway's builder rejects `RUN --network=none`; the canary counterpart does not run fixtures at build time. The bounded startup first checks the default-off bridge in the same isolated loopback fixture and then runs the enabled native/persistence flow. The existing production Dockerfile still uses its network-disabled build smoke and its normal startup. Verify generated counterpart with `node tools/check-foxxi-canary-dockerfile.mjs`.

The Railway canary counterpart also deliberately omits the separate I2IDLX native glossary/reasoner build and generated assets. The pinned publisher DUL source did not match its saved SHA-256 during Railway source builds. This omission avoids downloading it for the disposable SCORM/SQLite proof; it does not modify the pin, accept new bytes, test the glossary, or change production. The hosted runner rejects accidental inclusion of the generated outputs and labels the receipt `nativeI2idlx: false`. The local equivalent checks both the enabled and default-off paths with `--require-no-native-i2idlx`.

### Local browser contract (separate from hosted receipt)

Run `node tools/smoke-foxxi-learning-links.mjs --browser-off` and `node tools/smoke-foxxi-learning-links.mjs --browser` on the local development checkout. The browser profile is disposable. The enabled flow uses real TLS on loopback, a generated one-run certificate (not installed in a trust store), a fictional Ethereum publisher signed over the existing API, and two synthetic native course versions. It also generates and checks each version's SCORM ZIP manifest and entry point. The actual launch is the pinned native course; ZIP import and admin UI are not tested.

The learner form preserves strict POST origin validation. Its HTML response policy is `same-origin` because Chromium otherwise sends `Origin: null` under `no-referrer` and legitimately gets 403. Cross-origin referrers stay suppressed. Launch previews remain inert, alternate browser contexts stay anonymous, and a new process reopens the stored outcome (not an in-flight player resume). The test never uses any real origin, credential or network destination.

### Local owner dashboard panel

In a Vite development build only, set `VITE_FOXXI_LOCAL_LINK_PILOT=true`, `VITE_FOXXI_LOCAL_LINK_ORIGIN` to the exact HTTPS loopback bridge origin with port, and `VITE_FOXXI_LOCAL_LINK_PUBLISHER` to the fixture's checksum `did:ethr:` address. Use the existing wallet extension sign-in for that fictional account, then open the Author page. The panel is hidden without all gates. Its signer asks per operation and does not use session grants, pasted keys, a demo signer, or auth cookies. The backend remains authority. A regular production Vite build excludes the panel.

Create, copy, replace, load report and revoke operate on the selected link and approved fictional v1/v2 choices. There is no creation of actor identities or storage of wallet material. This slice does not include named learners, reporting export, a QR code, or an external LRS. It has not been tested with a physical publisher wallet or deployed.

The local owner panel can also request a CSV for one link through the same extension-signed, nonce-protected owner route. The download retains registration, pinned course reference, revision and result state, but does not add names, email, or external LRS data. Unrecorded outcomes leave the score blank rather than changing it to zero. Spreadsheet formulas are neutralized, and output has row and byte caps. The fixture does not publish this endpoint or use real learners.

Load my links and Next links opt in to one signed wallet action each. The server lists only the verified publisher and tenant's links, 25 at a time, more via opaque cursor. A page contains stable URL, revision and revocation only, not private course pointers, attempt data, or owner identity. A reload can recover a saved link through this owner-only list. It is not a tenant-wide catalog or a substitute for a QR code.

### Local publisher QR

The development-only owner panel displays and downloads an SVG QR code for the exact validated stable launch URL. The code does not contain a revision, publisher, or learner ID. A course replacement updates the server-side target without changing the QR. Revoked links remain unavailable; previously printed codes cannot be recalled. QR generation is local using pinned MIT-licensed qrcode-generator 2.0.4 (no service, telemetry, or external image). A separate jsQR decoder test verifies the exact URL and identical artwork before and after replacement. This does not verify public/mobile access to the loopback pilot, hosted publication, or learner identity tracking.

### Gate for verified learner attribution (not enabled)

The pilot intentionally reports anonymous registrations, not distinct people. The anonymous launch
does not read wallet state, an email address, a browser fingerprint, or any profile. A result must
continue to land on the immutable registration and revision that started it.

Do not mount an identified launch before the following test can run on a dedicated private origin
and fictional tenant with an authoritative directory:

1. The server looks up the stable link and reads its owner tenant and current immutable revision.
   The caller cannot choose the directory or reverse-map a self-declared DID, pod, or email. Tenant
   consent is an explicit versioned setting and is disabled unless selected; learner consent is
   explicit, separate from clicking Start, and included in the signed payload.
2. Use existing resolveSignedPrincipal direct-wallet verification and trustedAddressMap on the
   authoritative directory for that server-selected tenant. Reject delegated/session/demo auth and
   ambiguous duplicate mappings rather than accepting the delegation anchor returned by
   verifyDelegatedCaller. Bind the direct signature to the exact operation, stable link, revision,
   origin, consent version, expiry, and a one-time challenge. Consume that challenge and create
   the immutable registration atomically; stale consent, replaced revision, duplicate challenge,
   or missing directory leaves no attributed record. Never silently reinterpret a failed opt-in
   as a successful anonymous enrollment.
3. Prepare two unrelated synthetic tenants and four fixture subjects: a directly verified learner
   with matching directory enrollment, an unenrolled wallet, a member of the other tenant, and a
   delegated/demo identity. Omit all emails. Only the first can attribute and only when both
   consents are present. Also check wrong origin/scope, stale consent, replay, ambiguous enrollment,
   revoked membership, revocation between consent and commit, and cross-tenant report denial.
4. Launch anonymous in a fresh context without a wallet. Repeat twice: two unrelated attempt IDs
   and no common learner key. Launch identified twice with the matched wallet in two fresh
   contexts: same tenant-local attribution key, different attempt IDs. A test in the other tenant
   with the same wallet must not correlate. Verify restart storage and that replacing the course
   never moves an earlier registration's outcome to its new revision. Keep raw wallet IDs, emails,
   and directory data out of attempt reports and exports. Decide retention and withdrawal before
   enabling the mode.

No live identity plumbing has been connected. Existing general caller resolution can admit
other authentication modes, and the signed cmi5 endpoint writes to a learner's own pod rather
than the publishing tenant's ledger. Neither is a drop-in authority for identified direct links.
No verified hosted private origin/directory binding is currently available for this test.
