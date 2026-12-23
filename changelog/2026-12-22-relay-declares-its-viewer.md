## 2026-12-22 — Relay: declares that it serves views

The relay lists tools with an MCP Apps view but never declared the extension
those views belong to, `io.modelcontextprotocol/ui`. It now does, on every
connection and for both protocol generations. A developer whose cards stayed
empty in Claude reported that this was their cause
([claude-ai-mcp #165](https://github.com/anthropics/claude-ai-mcp/issues/165)).

The viewer also no longer lists `frameDomains`. It was always empty, which means
the same as leaving it out, and Claude has extra checks for custom connectors
that embed other sites.

This is the next step in finding why Claude shows "There was a problem
displaying content from interego". Claude keeps a connector's tools and views
for a while, so the connector's tool list has to be refreshed before a change
like this can show.
