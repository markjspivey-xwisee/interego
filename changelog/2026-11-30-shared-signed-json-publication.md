## 2026-11-30 — Publish signed application state without nested graph containers

Expose flat Turtle alongside standalone TriG in the shared signed JSON helper,
and pass the flat form to the existing session publisher. Canonical JSON,
document digests and historical receipt bytes retain their prior meaning. The
ownership composition reuses this shared primitive instead of stripping a graph
wrapper locally. Verify new state through the actual publisher and strict RDF
parser, then cold-replay its signed application history. This source fix needs
an exact-image rollout and a real live transition before deployment is claimed.
