# Google Drive live graph payload pilot

This opt-in CSS/PGSL path writes an owner's new encrypted graph envelopes to the app's Google Drive `appDataFolder` using [Drive API multipart uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads). It reads the stored file back before committing the pod head. On reads, the pod retrieves, authenticates and checks those exact bytes against the committed digest. Normal descriptors, permissions, manifests, inbox, and RDF projections stay in PGSL. Existing inline graph heads stay readable. AppData limits access to the application; it is not a user-shared folder.

This is a **dual-write pilot**, not a migration or a PostgreSQL capacity reduction. PGSL still keeps canonical atoms to enforce existing transactional commits, structural queries and compatibility. Opted-in reads do not silently fall back to the retained PGSL copy when the Drive file is missing or tampered with. Do not enable this on a live owner pod without explicit consent, key recovery, production OAuth/refresh integration, and a real second-client Google Drive acceptance. No OneDrive provider is implemented here.

## Operator configuration for an isolated pilot

Leave unset by default. Set all four values together for one owner:

- `PGSL_DRIVE_POD_URL`: the exact canonical pod URL with a trailing slash. Only its default `context-graphs/*.envelope.jose.json` resources using the encrypted envelope media type are selected.
- `PGSL_DRIVE_VAULT_ID`: a stable identifier unique to this owner vault and key.
- `PGSL_DRIVE_VAULT_KEY_FILE`: a protected read-only file of exactly 32 random bytes. Keep a separate secure backup. Never share it with the Drive account or another owner vault.
- `PGSL_DRIVE_TOKEN_FILE`: a protected file populated and refreshed out of band with a token from the intended owner and app, using only `https://www.googleapis.com/auth/drive.appdata`. No credential is committed to the repo or sent with a redirect.

The 1 MiB cap bounds pilot memory and upload size. Each externally stored object is independently AES-GCM encrypted before upload, even though this route already selects encrypted graph envelopes. Writes refuse unavailable storage before the DB commit. Uploads which lose the later DB compare-and-set can leave unreferenced encrypted objects; there is no Drive deletion/GC in this pilot. Never garbage-collect Drive objects before a reference audit. Plan restore/re-attachment before removing this configuration; committed external heads fail closed without the matching vault.

Local test: `npx tsx --test integrations/pgsl-css-accessor/test/live-drive.it.ts`. The test uses the real LDP/PGSL storage path and a simulated Google API; no Google credentials, cloud upload, hosted cutover or production pod is used.
