## 2026-12-21 — A revocation removes only the card its agent published, and a studio launch must say who is in the learner's place

**Agent directory.** `revoke_agent` removed a pod's directory card whichever of the pod's agents was
revoked, so revoking an old surface dropped the card another surface had published. It now removes the
card only when the revoked agent is the one that published it, or is named by the card's own id. The
decision is made after any publish in flight for that agent has settled. The signed document at the card
IRI is still left standing by a revocation, and the tool description and `AGENT-DIRECTORY.md` now say so
instead of calling it the same removal as `withdraw_agent_card`.

**Practice studio.** `studio.start_session` took a missing `learnerPlace` as `person`. Every caller signs
with a key, so an agent that left the field out got a launch Practice Evidence would read as a person's
attempt. The field is now required and a request without it is refused with a 400.

Found in the post-merge review of #998 and #995.
