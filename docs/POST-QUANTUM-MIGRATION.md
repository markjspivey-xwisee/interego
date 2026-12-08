# Post-quantum migration: acceptance plan

Status: migration started; no production protocol has been cut over. The public TLS result does not establish origin TLS, certificate algorithm, or application-level protection.

## What to protect first

| Boundary | Evidence and next step |
| --- | --- |
| Long-lived pod shares | [Recipient encryption](../packages/core/src/crypto/encryption.ts) and the [browser vault](../packages/core/src/crypto/client-vault.ts) use X25519. Preserve the existing read path and stage a separately versioned PQ-capable key-wrap profile using a reviewed implementation and applicable interoperable specification. Do not ship a homegrown KEM combiner. Start with new synthetic shares, then test browser/SDK/relay compatibility and rewrap where authorized. Copies previously captured under the old suite cannot be retroactively protected. |
| Durable signed records | [Relay client keys](../deploy/mcp-relay/client-signing-keys.ts) accept Ed25519. Pilot a separately verifiable ML-DSA proof for the exact canonical descriptor and receipt bytes. Use [RFC 9964](https://www.rfc-editor.org/rfc/rfc9964) for JOSE/COSE where applicable; do not treat a draft composite format as finalized. Preserve historical proof bytes, verification metadata and provenance. Once a route requires a PQ proof, a valid legacy proof alone must not satisfy it. |
| Identity and devices | [WebAuthn assertion verification](../deploy/identity/passkey-authentication.ts) is bound to each relying party. Keep existing passkeys and wallet sign-in working while mapping browser, authenticator and chain support; do not substitute a backend signature and call the login itself post-quantum. Browser game keys, wallet keys and platform-provided signatures are separate boundaries. |
| Symmetric storage | Keep AES-256-GCM where already used. Review key generation, wrapping, backup, credential scope, recovery and rotation separately. The Drive pilot's extra symmetric layer does not change the inner sharing envelope or its authorship proof. |
| Transport | [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024) defines X25519MLKEM768 for TLS 1.3. On 2026-12-03, the public identity, relay and gate listeners returned that group in ServerHello and passed ordinary server certificate validation. Test each relevant client-to-edge, edge-to-origin and outbound provider leg separately. Keep authentication and key exchange results separate. Do not infer origin state from a public handshake. |

## Recipient key and sender continuity

- Generate successor encryption keys independently with the selected PQ implementation. Keep the existing wallet-derived and per-principal bridge key formats for legacy reads only; do not derive the successor solely from a classical wallet secret. Preserve the same owner and delegation constraints without making the wallet key the source of the new encryption key.
- Version browser storage and encrypted recovery separately from the recipient envelope. In a clean client, recover a legacy export and open a legacy share, then restore a separately generated successor key and open a new synthetic share through the normal pod entry point. Do not store an unencrypted backup or orphan existing recipients.
- Recipient encapsulation does not establish the sender's identity. Where the existing NaCl wrap binds a sender key, verify the expected sender against a trusted key and bind the suite, recipient, pod and object identity in the new authenticated transcript. A conflicting sender or context must fail even if that ciphertext otherwise opens. Use the reviewed protocol implementation and independent interoperability evidence, not a newly invented construction.

## Synthetic research-evidence acceptance fixture

Use fictional evidence and eight independently generated test recipients. Model the current shape (one shared payload, eight X25519-XSalsa20-Poly1305 recipient wraps, and EcdsaSecp256k1Signature2019 descriptor authorship) without copying any real artifact bytes, identities, or ciphertext. Descriptor authorship is a distinct migration target from Ed25519 relay authentication.

| Case | Pass criterion |
| --- | --- |
| Historical authorship | Frozen descriptor, proof, and graph bytes verify through the existing secp256k1 path and remain unchanged. Reject a changed descriptor or graph and a mismatched verification key. A valid historical proof never satisfies the new proof policy. |
| New authorship | The versioned ML-DSA policy verifies the canonical descriptor and authenticated context, including graph identity, content digest, and issuer/key binding. Changing any of those fields, replacing the issuer key, or dropping the required ML-DSA proof fails closed. |
| New confidentiality | Each intended fictional recipient can open the new share from a clean client using independently generated successor keys; unrelated keys fail. A payload does not qualify as PQ-confidential if any usable recipient wrap can recover that same payload key with classical-only key material. Adding a PQ wrap beside such a legacy wrap is not sufficient. |
| Mixed capability | Before publication, reject a PQ-required share with an incompatible recipient, or use a separately labeled legacy distribution under an explicit policy. Do not describe the underlying evidence as PQ-confidential while equivalent plaintext is available through a legacy distribution. Never silently downgrade. |

Keep legacy verification and authorized reads available. Use reviewed interoperable primitives and formats, and require a second implementation/client before release. This fixture is an acceptance requirement, not evidence that the runtime smoke tests verify an Interego wire profile.

## Gates for a live change

1. Record exact source revision, runtime/image, libraries, key owner, algorithm and provider leg. Use the [NIST transition guidance](https://csrc.nist.gov/pubs/ir/8547/final) for sequencing.
2. Run the isolated runtime check below, then verify wire compatibility with an independent implementation and a second client. Include exact-byte round trips, wrong key, wrong context, tampered payload, old records, rotation, recovery, and refusal of unapproved algorithms.
3. Test on synthetic data with a dedicated key and permission scope. Do not touch real credentials, deny existing account access, or rewrite historical records merely to turn a status green.
4. Document the evidence and rehearse rollback before enabling any new production profile. Enforce no silent downgrade for records and routes marked as requiring the new profile.

## Isolated runtime check

Run explicitly with Node 24.7 or later: `node --test tools/pqc/runtime-smoke.test.mjs`. Verified on Node 24.15.0/OpenSSL 3.5.5 using generated ephemeral keys. The tested local Node 22 runtime rejected ML-DSA key generation, and the [identity image](../deploy/Dockerfile.identity) defaults to a Node 22 base; capture the deployed image and runtime before assuming which primitives are available. This check does not change the production runtime, add a dependency, or introduce a wire format. It is intentionally separate from the default Node 22 test suite.
