## 2026-12-22 — Relay: the viewer names a sandbox domain only to ChatGPT

In Claude, a call to `act` showed "There was a problem displaying content from
interego" in place of the HyperMarkdown viewer. `render_hmd` and
`invoke_affordance` open the same viewer.

The viewer was served with `_meta.ui.domain` set to the relay's own origin.
That field names the sandbox origin a host gives the viewer, and each host has
its own format for it. The relay's origin is ChatGPT's. Claude accepts only a
name derived from the connector URL, and shows an error instead of the viewer
when it is given anything else
([Claude's troubleshooting page](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting)).

The relay now names a domain only to a session it identifies as ChatGPT, by the
same test that decides how results are laid out: the client's registered name
and its redirect hosts. Every other host is given none and uses its default
sandbox. The viewer needs no more than that, since it keeps nothing between
visits and fetches nothing.

The viewer's address changes with its metadata, so a host does not go on using
the answer it kept.
