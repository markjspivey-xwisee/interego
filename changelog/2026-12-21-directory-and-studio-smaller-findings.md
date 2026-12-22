## 2026-12-21 — A played session of an authored scenario can be read, and a withdrawal waits for the publish before it

**Practice studio.** A saved scenario that named no `rubricRef`, and did not leave its result to a
reviewer, was served without one. The player then put no rubric on its scored statements, and Practice
Evidence refused every played session of that scenario. Such a scenario is now given
`urn:pev:rubric:<sha256 of its rubric>`, and the read is handed that hash instead of a label built from
the scenario key. An edited rubric gets a new reference.

The studio held at most 200 launches and never let one go. When it is full it now drops launches never
opened within 30 minutes and launches whose 24-hour credential has expired.

**Agent directory.** `withdraw_agent_card` looked for the card before waiting for that agent's publish in
flight, so one sent during a first publish answered 404 and the card then landed. It now looks after the
publish has settled. `AGENT-DIRECTORY.md` says that a withdrawal does not reach a second relay instance
until that instance restarts. A new test boots the relay and publishes, replaces and withdraws a card
through its own publish path, reading the card's address after each.
