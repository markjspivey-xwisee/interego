## 2026-12-22 — The two hypermedia client test modules get their own part of the root suite

`bridge-typecheck.yml` runs the root suite in parts, each with a 30-minute limit. On this day "everything
else, first half" was cancelled at that limit on two pull requests, with no test failing. It normally
took 19 to 27 minutes, and both cancelled runs were on slow runners: in the one compared file by file,
the same tests took about 35% longer than in the next run.

`--shard` divides the suite by number of files, not by time, and `tests/hypermedia-client-cli.test.ts`
and `tests/hypermedia-client-rendering.test.ts` (310 to 435 seconds each) had both landed in that half.
They now run as a part of their own, "the two hypermedia client modules", and both "everything else"
parts exclude them. On the first run cut this way the new part took 13.0 minutes and the two halves 16.1
and 16.9. By the per-file times of six earlier runs, no part should take more than about 19 minutes, even
on the slowest of those runners.

The limit, the tests and their assertions are unchanged, and every test file still runs in exactly one
part (`tests/suite-partition.test.ts`).
