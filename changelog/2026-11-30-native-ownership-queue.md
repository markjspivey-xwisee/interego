## 2026-11-30 — Hosted ownership queue through existing signed-domain actions

Add a bounded L3 queue policy for the existing hosted automation. Assignment,
claims and retained receipts share one private signed CAS state. Every action
requires exact signer-bound authorization linked to the preceding intent;
revocation, replacement and owner recovery fence old completions without
resetting duty age. Duplicate source/duty/workload tuples are refused. Bootstrap
helpers and interpreter integration tests require no new service, credential,
kernel rule or scheduler. Retained same-owner measurements remain distinct from
independent outcome evidence.
