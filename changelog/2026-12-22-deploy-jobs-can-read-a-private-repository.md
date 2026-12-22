## 2026-12-22 — Deploys no longer depend on the repository being public

The Railway deploy jobs ran with `permissions: {}`, which was enough to check the repository out while it
was public. While it was private in December, GitHub answered "repository not found", every deploy job
failed, and merges to master stopped reaching production until it was public again.

`deploy-railway.yml` and both workflows that call it now grant `contents: read`, and so do the daily fleet
audit and the singleton settings workflow, which checked out the same way. A new test fails when a workflow
job checks the repository out, or calls one that does, without that permission.

The I2IDL-X shared-input diagnostic also restores its pinned ontology files from the verified seed, as the
other I2IDL-X workflows have since 24 November. It had not run since then, and stopped on a changed source.
