## 2026-12-24 — Eddymoor has a website

`docs/applications/eddymoor/about/` is a page for people who have not played
yet. It has the trailer, the six creatures, what a person does with no magic,
what was measured, and plain answers about what is not finished.

Two parts of it are the game itself. "Keep the beat" runs the real engine and
the real map from a saved scene, four times faster than the moor: tap about once
a second and thirteen creatures fall into step and raise a marvel. "Three
valleys, awake now" follows a live valley and checks its state against the
host's hash every thirty breaths. Where the host cannot be reached it runs on
from a saved copy, with every visitor taken out of it.

`applications/eddymoor/site/build.mjs` makes the shared files. A test fails if
they differ from the game's own, if the saved scene stops answering a beat, or
if the page quotes a figure that is not in `EXPERIMENTS.md`.
