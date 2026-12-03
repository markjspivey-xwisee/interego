# Bring your own storage: encrypted pod snapshots

Use any folder you control: ordinary disk, external drive, or a folder synced by OneDrive or Google Drive for desktop. This tool writes a **closed, encrypted snapshot**, not a live Solid data directory. It does not connect to, list, authenticate to, or modify a cloud account or a live pod. Sync and cloud retention are controlled by the chosen drive client. Verify the synced copy after another device downloads it; local readback is not proof of cloud replication.

## What the tool preserves

An explicit inventory of resource files already exported into a private staging directory, including any graph, original descriptor, detached proof, and related files you select. Each entry records its exact canonical IRI, media type, SHA-256, and bytes. The archive does not rewrite RDF, JSON-LD, IRIs, signatures, or CIDs. Alias IRIs remain separate even if their bytes are identical. Files are authenticated as a complete set with scrypt and AES-256-GCM; secret, inventory, and digests are not stored in plaintext inside the archive. No database, new dependency, or extra service is required. A public key or agent credentials are not harvested. An authenticated byte-for-byte restore is not a signature trust verdict, and import does not repoint a live pod.

## Run with Node 22+

Create an inventory JSON file beside the exported files. Work from a consistent exported revision, not an active storage directory. Never include a credential, private signing key, auth registry, or any material you did not intend to back up. Include a proof alongside the record if it is separate.

```json
[
  {"iri":"https://pod.example/descriptor.ttl","mediaType":"text/turtle","file":"descriptor.ttl"},
  {"iri":"https://pod.example/descriptor.ttl.sig.json","mediaType":"application/json","file":"descriptor.sig.json"}
]
```

Pipe the same strong passphrase from a trusted password prompt or password manager into each command via stdin. Do not put the passphrase in shell history, CLI arguments, the inventory, or the synced folder. On PowerShell 7, for example:

```powershell
(Read-Host 'Snapshot passphrase' -MaskInput) | node tools/pod-snapshot/pod-snapshot.mjs backup .\exports\inventory.json "C:\Users\me\OneDrive\InteregoBackups"
(Read-Host 'Snapshot passphrase' -MaskInput) | node tools/pod-snapshot/pod-snapshot.mjs verify .\snapshot.ie-pod
(Read-Host 'Snapshot passphrase' -MaskInput) | node tools/pod-snapshot/pod-snapshot.mjs restore .\snapshot.ie-pod .\private-recovery
```

Output folders must already exist. Restore to a private non-synced directory: its contents are the original resource bytes, potentially plaintext. Tool output reports the new path, resource count, and archive digest. Restore creates a fresh subdirectory, validates the archive before writing anything there, and produces an inventory mapping each original IRI to a digest-named file. Neither operation replaces an earlier snapshot. Archive budget: 256 resources and 16 MiB total raw resource data. A failed/damaged archive must not be treated as recovered.

## Scope and next integration

This is the portable, provider-neutral backup layer. It is separate from the Windows app’s notes-specific key-bearing backup; the two formats are not interchangeable. There is no full live pod exporter, automatic restore into CSS, key recovery, always-on sync, or native provider OAuth here. Keep canonical addresses, authorization, inbox, and conditional manifest updates on the authoritative pod service. A future primary store adapter can map immutable graph digests to Drive objects behind that service, but must prove collision/concurrency behavior, lost credentials, provider outage handling, and verified recovery across a fresh runtime before any live migration.

`node --test tools/pod-snapshot/snapshot.test.mjs` exercises the CLI, byte-preservation, signature survival, wrong-passphrase and corruption handling, and concurrent snapshots.
