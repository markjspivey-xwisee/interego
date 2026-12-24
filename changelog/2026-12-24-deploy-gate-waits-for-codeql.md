## 2026-12-24 — Deploy gate: it waits an hour for the checks, not half an hour

Auto-deploy ships a commit only when every other check on it has ended green, and gave them 30 minutes. CodeQL's JavaScript scan of master, 17 to 23 minutes before Pluriverse was merged, took 26 with it and then 34 and 33 on the two merges after. Both ended green, a few minutes after the gate had refused the commit as unfinished. Neither merge changed a service, so nothing was left behind, but the next one that did could have been.

The gate now waits 60 minutes and its job may run 75, the same as the I2IDL-X release workflow. What counts as green has not changed: a check that is red, cancelled or still running at the end stops the deploy as before. `tests/ci-green-for-sha.test.ts` holds the wait to half as long again as the slowest scan seen, and the job's limit above the wait.
