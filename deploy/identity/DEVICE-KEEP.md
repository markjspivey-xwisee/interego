# Keeping a device for an application ("Keep this player")

An application whose people use it with a key held in their browser (a P-256 key in the page's storage, as Emberwake's game key, or a non-extractable one as provisional Play's) can let a person keep that key under their Interego owner with a passkey. Afterwards:

- the device's **public** key is listed in the owner's pod, in a public JSON-LD document `<pod>/device-keys` that only identity writes;
- the application checks a key against that document, as it checks an agent against `<pod>/agents`;
- the same passkey on another device (synced by the person's password manager, or used from a phone through the browser's cross-device sign-in) adds that device's key to the same owner;
- a device can be removed: by itself, with its own key; or from another device, with the passkey.

No password, no email, no OAuth client and no provider in the trust path. Identity never sees a device's private key; the application never sees the passkey, a token or a secret. This is an implementation composition, like provisional Play, not a change to the Interego protocol.

It is off unless `DEVICE_KEEP_CLIENTS` names an application:

```json
{"https://emberwake.markjspivey.workers.dev":{"name":"Emberwake","returnPath":"/keep","maxDevices":8}}
```

`name` is shown on identity's page (1 to 40 letters, digits, spaces and `.'&:-`). `returnPath` is the one path on that origin identity sends the browser back to (an absolute path of plain segments, no query or fragment; the same rule as `generalGuestReturnPath`). `maxDevices` (1 to 32, default 8) bounds the devices one owner keeps for that application. An origin must be https (http only for `localhost` and `127.0.0.1`, for tests). A malformed value stops identity at start. With the setting unset there is no page, no route, and the `keep` mark on a passkey ceremony is ignored (`device-keep-routes.test.ts`, first test).

No CORS entry is needed: the browser only navigates to identity, and the application's server calls identity server-to-server.

## Why the ceremony happens on identity's origin

A passkey is bound to its relying party's ID, identity's host (`WEBAUTHN_RP_ID`, `WEBAUTHN_RP_ORIGINS`). An application on another site cannot run a ceremony for it. So the application sends the browser to identity's `/keep` page by a top-level navigation, the person uses (or makes) their passkey there, and identity sends the browser back with a short code.

A passkey made on another relying party (the relay's sign-in window, whose RP ID is the relay's host) is not offered on identity's page; such an account adds a passkey on identity's own origin first (see the open question in the pull request).

## The hand-off

1. **The application's page** makes a `state` (20 to 128 base64url characters), keeps it for the tab, and signs with the device key (ECDSA P-256, SHA-256, raw `r || s`, base64url):

   ```text
   interego-keep-request-v1
   {audience}
   {RFC 7638 thumbprint of the device key}
   {state}
   {expiresAt, Unix seconds, at most 120 s ahead}
   {thumbprints of other devices to remove, comma-joined (empty for none)}
   ```

   It navigates to `<identity>/keep#req=<base64url JSON {audience, publicKeyJwk, state, expiresAt, remove, proof}>`. The request is in the fragment: no request line or log holds it, and the page removes it from the address at once.

2. **`GET /keep`** (identity's own origin; `frame-ancestors 'none'`, `X-Frame-Options: DENY`, one script and one style sheet by hash, `connect-src 'self'`). It shows the application's configured name and origin, what it asks, and the device's code: the first 40 bits of the thumbprint in Crockford base32 (`XXXX-XXXX`), which the application shows too. The person then uses their passkey or makes one:

   - **Use my passkey.** `POST /keep/options {req, tab}` (answered only for identity's own `Origin`) checks the request and issues a usernameless `webauthn-authenticate` challenge marked with a hash of the request **and of the tab**: the page makes a 32-byte secret that never leaves the tab until approval, and sends only its SHA-256 as `tab`. The page runs `navigator.credentials.get` and posts the assertion to the existing `POST /auth/webauthn/authenticate`, which verifies it as for any sign-in. A ceremony that carries the mark records "this owner proved itself for request *h*" and answers `{verified: true, keep: true}`: **no session is issued**.
   - **Create a passkey** (a new Interego account). The page asks `POST /keep/options` for the hash, then the existing `POST /auth/webauthn/register-options` with `{name, keep: <hash>, termsVersion?}` and `POST /auth/webauthn/register`. Only a fresh account (no bearer, no bootstrap invite) takes the mark; it is recorded and answered the same way, with no session. Hosted terms apply as for any new account.

   A bearer token is never accepted as the proof: `POST /tokens` mints a new token from any valid one, so a recent token says nothing about a passkey ceremony.

3. **`POST /keep/approve {req, tab}`** (own `Origin` only; `tab` is now the secret itself) takes the proof for exactly this request and this tab, once, within 120 s. The request alone is not enough: whoever wrote a `/keep#req=…` link knows the request and can send any `Origin` from a server, but not the secret of the tab the person used, so they cannot collect the code after the person's passkey step (held in the identity process, as the guest link's pending steps are: both requests of one person reach the same instance), and answers `{redirect: <audience><returnPath>#code=<code>&state=<state>}`. The address comes from configuration, never from the request; the page navigates there only if it is the request's audience. The code is `ikc1_<claims>.<HMAC>`: `{userId, audience, thumbprint, state, remove, exp (120 s)}` sealed with a key derived from `TOKEN_SIGNING_KEY` for this use only (HKDF, label `interego-device-keep-code-v1`). Nothing is written yet.

4. **The application's page**, back at its return path, finishes only a flow it started (the `state` it kept), and gives its server the code with the device key's signature over

   ```text
   interego-keep-exchange-v1
   {issuer}
   {code}
   ```

5. **`POST /keep/exchange {code, publicKeyJwk, proof}`** (the application's server). Identity opens the code, requires the key to be the code's and the proof to verify, reads the owner's record (a deleted account, or one holding no credential, is refused), and, under the owner's lock, reads `<pod>/device-keys` with its ETag, adds the device for that application (nothing new if it is listed), removes the listed devices of the same application, and writes conditionally (`If-Match`, or `If-None-Match: *` where there was none; three attempts on `412`). Past `maxDevices`: `409 too_many_devices`. The answer: `{kept, issuer, audience, thumbprint, userId, ownerDid, webId, name, podUrl, devicesUrl, devices, removed}`. Exchanging the same code again adds nothing.

6. **`POST /keep/leave {userId, audience, publicKeyJwk, expiresAt, proof}`**: a device removes itself, with its own key over

   ```text
   interego-keep-leave-v1
   {issuer}
   {audience}
   {userId}
   {thumbprint}
   {expiresAt}
   ```

   No passkey: a key can only give up its own power. One signed leave is used once (in the process).

7. An account's deletion (`POST /users/me/delete`) deletes its `<pod>/device-keys`, after the deletion is answered, best-effort like the agent registry's DELETE.

`GET /.well-known/device-keep` lists the applications and the proof templates.

A code changes the device list once. Exchanging it again within its 120 s answers what the first exchange answered and changes nothing, so a retry is safe and a replay does not put back a device that was removed or left since (held in the identity process, like the proofs: a replay that reaches another instance inside the window is the remaining gap).

## The device list

```json
{"@context":{"sec":"https://w3id.org/security#","dct":"http://purl.org/dc/terms/", "…": "…"},
 "@id":"<pod>device-keys","userId":"u-pk-…","controller":"did:web:<identity>:users:u-pk-…",
 "owner":{"@id":"<identity>/users/u-pk-…/profile#me","name":"Mark"},"updated":"…",
 "keys":[{"@id":"<pod>device-keys#key-<thumbprint>","@type":"sec:JsonWebKey2020","controller":"did:web:…",
          "publicKeyJwk":{"kty":"EC","crv":"P-256","x":"…","y":"…"},"thumbprint":"…","audience":"https://play.example","created":"…"}]}
```

Terms are from the W3C security vocabulary and Dublin Core; nothing is added to `iep:`. Readers match a device by its exact key and the audience. It is public, like `<pod>/agents`: anyone can see which applications an owner keeps devices for and their public keys. An owner's bearer can write it through the gate like any document of their own pod; that grants nothing an owner's agents do not already have.

## How an application verifies a device

On each request signed by a device key, read `<pod>/device-keys` (the pod host on the application's trust list; a short cache, Emberwake uses 120 s) and require the exact key for the application's own origin. Not listed (removed anywhere, account deleted): refuse. The application never trusts the browser to name the pod: the pod address comes from identity's exchange answer, and is checked again against the pod.

## Validation

`npm run test --workspace @interego/identity` runs `tests/device-keep.test.ts` (configuration, request and proof checks, codes, proofs, the list's add, remove, limit and leave) and `tests/device-keep-routes.test.ts` (the server over a stand-in pod with a software authenticator: off by default, the page's policy, keep with a new account, a second device with the same passkey, removal with the passkey, leave, an ordinary sign-in still getting its session, deletion taking the list).
