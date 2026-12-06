## 2026-12-03 — Identity: keep a device for an application with a passkey

An application whose people use it with a P-256 key held in their browser can now let a person keep that
key under their Interego owner ("Keep this player"). The person uses or makes a passkey on identity's own
`/keep` page; identity then lists the device's public key in the owner's pod at `<pod>/device-keys`, a public
JSON-LD document only identity writes, and the application checks keys against it the way it checks agents
against `<pod>/agents`. The same passkey on another device adds that device; a device removes itself with its
own key, or is removed from another device with the passkey; deleting the account deletes the list.

Off unless `DEVICE_KEEP_CLIENTS` names an application. No CORS entry, OAuth client or new secret: codes are
sealed with a key derived from `TOKEN_SIGNING_KEY`. A ceremony started by the page issues no session.
See `deploy/identity/DEVICE-KEEP.md`.
