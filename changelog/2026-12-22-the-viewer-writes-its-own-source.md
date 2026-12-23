## 2026-12-22 — Relay viewer: the Markdown and HMD source tabs are never empty

An app can answer an act with a page alone: prose, grids and buttons. The viewer
drew that page, but its Markdown tab showed only the prose, without the grids and
buttons, and its HMD source tab said "(no source)". Eddymoor's cards are such pages.

- The viewer now writes both from what the page holds: each grid as a table, then
  the prose and any other buttons, and an HMD document with the same renderer the
  rest of Interego uses. The HMD tab says that the viewer wrote it.
- What an app sends is still shown exactly as it came, both Markdown and source.
- An app has no need to send its source with every answer. For one of Eddymoor's
  cards it would add about 10 KB for the agent to read each time, to an answer of 12 KB.
- A tab with nothing to show is no longer offered.
- Long source scrolls inside the card instead of stretching it down the chat.
