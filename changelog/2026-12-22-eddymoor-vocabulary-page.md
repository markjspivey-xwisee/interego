## 2026-12-22 — Eddymoor's terms resolve: the page at the `em` address was missing

Every `em:` term lives under `…/applications/eddymoor/em#`, and that address
answered 404: only `em.ttl` had been published. GitHub Pages serves `em.html`
for `em`, so the page now exists. It lists every term for a reader and carries
the `rel="alternate"` link a machine follows to the Turtle, as the other
verticals' pages do. `applications/eddymoor/ontology/page.mjs` makes it from
`em.ttl`, and a test fails if the two differ.
