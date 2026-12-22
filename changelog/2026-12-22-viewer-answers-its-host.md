## 2026-12-22 — Relay: the viewer answers its host, and works with any version it names

Two places where the HyperMarkdown viewer behaved differently from the official
MCP Apps client:

- It stopped if the host answered the opening handshake with any protocol
  version but `2026-01-26`, and so never told the host it was ready. The
  official client goes on, and so does the viewer now.
- It never replied to a request from the host. It now answers a ping and a
  teardown, and says "method not found" to anything else.

Either could leave a host waiting for a viewer that had loaded. Both were found
while looking for why Claude still showed "There was a problem displaying
content from interego" after the change to the viewer's domain. Neither is known
to be the cause.
