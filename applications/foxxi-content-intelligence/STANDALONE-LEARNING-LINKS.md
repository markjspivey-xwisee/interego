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
