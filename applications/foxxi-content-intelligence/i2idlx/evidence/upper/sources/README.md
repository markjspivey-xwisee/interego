# Pinned DOLCE+DnS Ultralite source

`dul.ttl` is the byte-identical DUL v4.2 Turtle source used by this workbench's existing evidence manifest. DUL was authored by Aldo Gangemi. Original publisher: [Ontology Design Patterns](http://www.ontologydesignpatterns.org/ont/dul/DUL.owl). License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) as recorded in the existing manifest.

Recovered without transformation from the [2026-10-09 publisher capture](https://web.archive.org/web/20261009092905id_/http://www.ontologydesignpatterns.org/ont/dul/DUL.owl). SHA-256: `e5f6429596d2c7014730bad85aaaa9c39530235f27f596cd0e7ce85e6bbcba66`. The publisher endpoint subsequently returned different RDF/XML bytes, so cold builds now seed the original verified Turtle locally. The manifest pin, publisher IRI, and expected 1,917 triples are unchanged.

Keep the source and manifest in sync only as part of a reviewed ontology update. Run `node --test tools/seed-pinned-dul.test.mjs` from the i2idlx directory to verify the local source and rejection behavior.
