/**
 * The check that the suite actually RAN, because a suite that runs almost nothing already
 * looked exactly like success.
 *
 * ── WHAT HAPPENED ────────────────────────────────────────────────────────────
 *
 * `tests/workspace-adversarial.test.ts`'s AXIS A enumerates 76,800 configurations and used to
 * do it in one uninterrupted synchronous turn — 66,847 ms measured. `vitest.config.ts` pinned
 * `singleThread`/`singleFork` then (vitest 3), so every file shared that worker, and vitest's
 * birpc request deadline is 60 s. The main process's reply to `onTaskUpdate` sat unread in the
 * blocked worker's queue until the deadline expired, the worker was torn down, and `npx vitest run
 * tests/` printed:
 *
 *   Test Files  2 passed (185)
 *   Tests       169 passed (169)
 *   Errors      1 error
 *
 * 183 files and roughly 2,400 tests never executed. The word beside every number was
 * "passed", and `.github/workflows/bridge-typecheck.yml:158` runs exactly that command — so
 * what CI reads is a summary describing about one percent of the suite.
 *
 * ★ AND IT IS A RACE, WHICH IS THE WORST PART. The same command on the same tree also ran
 * clean at 181/185. AXIS A's block was 66.8 s against a 60 s deadline, so machine load
 * decided the outcome. The three checks below do not depend on losing that race to be worth
 * having: whatever kills a run early, they refuse to let the summary describe it as a pass.
 *
 * The enumeration is fixed at its own site (it yields now; see `YIELD_EVERY` there). This
 * file exists because THE NEXT ONE WILL NOT BE THAT TEST. Any long synchronous loop, any
 * worker that segfaults, any pool that dies half way through produces the same shape, and the
 * shape is what has to be unsurvivable — not the one instance of it.
 *
 * ── THE THREE CHECKS, AND WHY EACH IS SEPARATE ───────────────────────────────
 *
 * 1. UNHANDLED ERRORS FAIL THE RUN. vitest already sets `process.exitCode = 1` for these
 *    (`_checkUnhandledErrors`), so this is belt-and-braces on the exit code — but the exit
 *    code was never the problem. `Errors 1 error` under `169 passed` reads as a footnote. It
 *    is restated here in the loud form, next to the count of what did not run, because the
 *    two facts are one fact and printing them apart is how this was missed.
 *
 * 2. EVERY MODULE VITEST PLANNED MUST HAVE FINISHED. This is the exact defect above and the
 *    only check that catches it. It needs no floor and no configuration: vitest tells us how
 *    many specifications it started with, and `pending`/`queued` at the end means the run
 *    stopped early. It applies to every invocation, narrowed or not — a single-file run that
 *    dies mid-file is the same lie at a smaller scale.
 *
 * 3. A WHOLE-TREE RUN MUST FIND THE WHOLE TREE. Check 2 is blind to a run that never planned
 *    the files at all: if an `include` glob stops matching after a directory move, vitest
 *    plans 3 files, runs 3 files, and every count agrees with itself. So {@link
 *    MIN_TEST_MODULES} is a number written down, in the same spirit as `lint-gate.mjs`'s
 *    `MIN_FILES` and for the same reason — that gate exists because `eslint` exits 0 when it
 *    lints nothing.
 *
 * ── WHY CHECK 3 DOES NOT NEED TO KNOW ABOUT CLI FILTERS ──────────────────────
 *
 * A floor cannot fire on `npx vitest run tests/crypto.test.ts` without making the guard the
 * thing people work around, and reimplementing vitest's filter semantics to find out what a
 * given invocation "should" have selected would be a second copy of `filterFiles` drifting
 * against the first.
 *
 * Neither is necessary. `vitest.globTestSpecifications()` with no arguments returns what the
 * config's globs match across the tree, filters ignored — 185 here. So the run declares
 * itself: if it planned every file in the tree, it is a whole-tree run and the floor applies;
 * if it planned fewer, somebody narrowed it deliberately and it does not. A broken glob is
 * still caught, because it shrinks the tree total and the planned count together, leaving
 * them equal — which is precisely the case the floor is a floor for.
 *
 * ── WIRING ───────────────────────────────────────────────────────────────────
 * Wired in `vitest.config.ts` under `reporters`, so it is present however vitest was
 * invoked. There is no environment variable to switch it off; an escape hatch on a gate is
 * the gate.
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This file lives in `tools/`, so its parent directory is the repo root. */
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * The floor on how many test modules a whole-tree run must plan, and how far below the real
 * tree it is allowed to sit. The allowance absorbs ordinary file deletion without letting a
 * coverage collapse through.
 *
 * Ratcheted 175 → 179 by hand once already: 175 was set when the globs matched 185, and by
 * the time anyone looked the tree was 189, so the untouched floor had silently widened to a
 * 14-module allowance. A glob that stopped matching an entire directory of 12 suites would
 * have planned 177, agreed with itself, cleared the floor, and reported a green whole-tree
 * run over a tree missing a directory.
 *
 * ★ THAT CORRECTION IS NO LONGER SOMETHING ANYONE HAS TO REMEMBER. `treeTotal` was already
 * computed a few lines below and used ONLY to decide whether the run had been narrowed —
 * never compared against this number. So the floor could only ever be corrected by a human
 * noticing, and drift in the safe-looking direction was invisible by construction. The
 * drift check below closes that, in the same spirit as `typecheck-gate.mjs`'s per-file pins
 * and `lint-gate.mjs`'s baseline: a pin that only tightens when somebody remembers is a pin
 * that never tightens. The failure names the number to write, so the fix is a one-line
 * commit.
 */
// ★ EXPORTED SO THE SELF-TEST DERIVES ITS FIXTURES INSTEAD OF RESTATING THESE NUMBERS.
//
// tests/vitest-run-integrity.test.ts used to hard-code 200 / 400 / "to 390" to match the
// floor of the day. Raising the floor 200 -> 205 then turned its own control case red — the
// honest-whole-tree fixture built exactly 200 modules, which is now BELOW the floor — and a
// self-test that fails whenever the thing it tests is legitimately tightened is a self-test
// people edit to match rather than read. Two sources of truth for one number, and the gate's
// whole purpose is to have one.
// 205 -> 206: the ratchet the check above asks for, not a bound raised to make a red go
// away. The tree grew to 216 modules (tests/line-endings-are-normalised.test.ts landed with
// the .gitattributes normalisation), which put the floor 11 below reality and past
// FLOOR_ALLOWANCE, so the reporter failed the run and named the number to write.
// 206 -> 208: the same ratchet, fired twice more by the same check as this round's two new
// self-tests landed — tests/modal-lattice-spec.test.ts (the TLA+ spec's theorems, previously
// evaluated by nothing) and tests/changelog-lint.test.ts (CHANGELOG.md's claims about itself,
// checked by nothing). The tree reached 218 and the reporter named 208 both times.
// 212 -> 214: the same ratchet, fired twice by the two files that closed the shared-workspace
// client's largest gaps — tests/workspace-desktop-renderer.test.ts (the desktop renderer, which
// until it landed had NO automated test at all and was named as the gap most likely to let a
// defect through) and tests/workspace-client-membership.test.ts (the create/invite/accept/canvas
// half of the module, which had just moved out of the published artifact's hand-written script).
// The tree reached 224 and the reporter named 214.
// 214 -> 218: the same ratchet, fired by the round that added the Discord bot — one root suite
// for the delegation half of the workspace client and three under
// applications/shared-workspace/discord/tests (the gateway protocol client, the link index, and
// what the bot is allowed to SAY about what it wrote). The tree reached 228.
// 220 -> 222: the round that made an agent a DELEGATE rather than a second name for the person
// added two suites. tests/workspace-client-delegates.test.ts covers the identity, the two-sided
// ceiling, the triples an entry carries, and the reader that tells a delegate's entry from its
// delegator's. applications/shared-workspace/discord/tests/record.test.ts covers the line that
// had to NOT move in the same round: a chat conduit relays words a person typed, so the entry is
// theirs, and that is driven through the real record path rather than asserted on a sentence.
// The tree reached 232.
// 222 -> 223: the round that moved the delegate down out of the shared-workspace vertical into
// `@interego/core`, where the delegation model it belongs to already lived. `tests/core-delegate.
// test.ts` is the one new suite: it asserts function IDENTITY across the two import paths — which
// a re-implementation cannot satisfy however closely it agrees — and covers the read-back pair
// (`publishDelegation` / `revokeDelegation`) that had no coverage at all before the move.
// The tree reached 233.
// 223 -> 224: the round that judged five writers naming a pod OWNER in the author position and
// changed four of them. `applications/agent-collective/tests/pod-publisher-attribution.test.ts`
// is the one new suite, and it exists because `recordCrossAgentAudit` had NO coverage of the
// value it wrote: its only caller in the suite is a live-pod test that skips when the pod is
// unreachable and asserts nothing about attribution, so the defect was invisible.
// The tree reached 234.
// 224 -> 225: bounding the pod manifest with a linked archive chain.
// `tests/bounded-manifest.test.ts` is the one new suite. It exists because the property the
// design turns on — every existing reader still works, and a reader that sees a short view can
// TELL — is not observable from any single function's unit test: it is a claim about the write
// staying bounded, the roll-over itself staying bounded, the chain reading back whole, and
// recovery producing the same count twice. Those are four different call paths agreeing.
// The tree reached 235.
// 225 -> 226: putting the Discord bot's `src/main.ts` under test.
// `applications/shared-workspace/discord/tests/main-wiring.test.ts` is the one new suite. It
// exists because the WIRING between the Discord half and the substrate half was covered by
// nothing: the gateway suite drives frames into a class that has no substrate, the record suite
// drives the substrate with no gateway, and the file deciding which frame reaches which
// substrate call — with what deps, at which ephemerality, delivered where — sat between them
// untested. It could not be tested at all until `main` stopped being module-private and
// self-invoking, because importing it WAS launching the bot.
// The tree reached 236.
// 226 -> 227: pinning the OAuth client name the Discord bot signs in under.
// `applications/shared-workspace/discord/tests/identity.test.ts` is the one new suite. The relay
// bakes the OAuth `client_name` into the agent DID it issues, so the bot's permanent identity —
// the string every participant pastes into `register_agent` and stores world-readably on their
// own pod — was decided by an argument `BotSession.open()` did not pass, and it therefore shipped
// under `mintBearer`'s default: the name of the disposable drivers in the sibling `tools/`
// directory. Nothing failed, which is why nothing caught it. The new suite drives the real SIWE
// ceremony over an injected `fetch` and reads the name off the `/register` body, because that is
// the only copy of it the relay ever sees.
// The tree reached 237.
// 232 -> 233: pinning the law that lets the deploy gate be SCOPED to one service.
// `tests/railway-scoped-check-is-not-weaker.test.ts` is the new suite. The deploy path used to
// end with a FLEET-WIDE `railway-pins.mjs --check`, so a `discord` rollout failed because `css`
// was behind, and the step — red by design after any merge — was twice dismissed in one session
// as "the documented always-red step" while the relay was genuinely behind on its own bundled
// code. The gate now asks the same predicate about the one service it deployed. The new suite
// pins `hasDisagreement(rows) === rows.some(r => hasDisagreement([r]))` over the power set of a
// mixed fleet, because a cross-row rule added later would pass both a single-row and a
// whole-fleet test while making the scoped gate blind to it.
// ★ The floor was ALSO 10 behind a tree of 242 before this suite existed — at exactly the
// allowance, so the next test file added anywhere was going to trip it regardless of what it was.
// The tree reached 243.
// 233 -> 234: the one thing allowed to turn a red pin green.
// `tests/deploy-bundle-scope.test.ts` is the new suite. Scoping the deploy gate did not cure
// the always-red disease, it moved it: the very commit that shipped the scoped gate touched
// only `.github/`, `tools/` and `tests/` — paths no service bundles — and turned all sixteen
// rows of the new scheduled audit red. `refineFreshness` rewrites BEHIND to `equivalent` when
// the drift touches nothing the service copies into its image, which makes the audit passable
// and also makes it, structurally, a false-green generator if it errs permissively. Every test
// in the suite is about the DIRECTION of a mistake. It was written after one: `tracked()` used
// `existsSync`, so css's gitignored `packages/pgsl-store/dist` passed the untracked-source
// guard because a local build had created it, and every change under `pgsl-store/src` went
// unseen.
// The tree reached 245 — `applications/shared-workspace/discord/tests/gateway-liveness.test.ts`,
// which spawns a real child process to prove the bot survives a gateway close.
// The tree reached 247 — `applications/shared-workspace/discord/tests/spoken-by.test.ts`, which
// pins the two things `MESSAGE_CREATE` carried and the bot discarded: the reply reference, so a
// person can address an agent the way Discord means it, and the attachment names, so posting a
// picture stops writing nothing and saying nothing.
// 237 -> 238: `applications/shared-workspace/discord/tests/mentions.test.ts`, which pins the form
// of addressing Discord actually has — `@agent <name>`, carried by a role that grants nothing and
// contains nobody.
// 238 -> 239: `applications/shared-workspace/discord/tests/drawing.test.ts`. An agent asked for a
// picture said it had no such capability; it has one — a model DRAWS, SVG is text, and writing
// text needs no permission. That file pins the projection into Discord and what will not render.
// 282 -> 283: `tests/whose-record-is-a-different-question.test.ts`. "Whose pod am I" and "whose
// record am I asking for" were one field, so on the relay route a review answered with the
// caller's data under another subject's name.
// 283 -> 284: `tests/a-retirement-published-as-an-absence.test.ts`. An agent was un-enrolled for
// having written nothing, which is the state every agent starts in, and the removal was published
// as the row's absence — indistinguishable from never having enrolled.
// 284 -> 285: `tests/enrolling-a-pod-that-is-not-there.test.ts`. An agent enrolled a pod that does
// not exist, three ways, and was told `durable: true` three times.
// 285 -> 286: `tests/a-minted-identifier-is-not-a-fetch-target.test.ts`. The relay composed pod
// identifiers against the internal CSS host and handed out URLs `assertPublicPodUrl` refuses.
// 286 -> 287: `tests/the-host-was-discarded-not-checked.test.ts`. `toInternalPodUrl` rewrote ANY
// host onto our store instead of only our store's other spelling, which made the relay's key
// handout a path-prefix test — a decryption oracle over every graph encrypted to the relay key.
// 299 -> 306: not one file — the floor had drifted 16 below a tree that grew to 315 while
// nobody looked, which is exactly the widening-allowance failure this check was added to
// catch. The two new files are `tests/the-suite-does-not-reach-every-answer.test.ts` and
// `tests/the-rules-engine-past-the-suite.test.ts`: six mutants survived a FULL score on the
// W3C SHACL-SPARQL suite, and those two files are where the behaviours a conformance suite
// does not ask about are pinned.
// 305 -> 306: the second of that pair, named by this check on the next whole-tree run.
// 306 -> 307: `tests/a-constraint-that-only-ran-at-the-top.test.ts`. Two whole constraint
// families — `sh:sparql` and the SPARQL-based constraint components — were evaluated only for
// shapes the driver reached DIRECTLY, so a shape reached through sh:node / sh:not / sh:or /
// sh:xone enforced nothing while looking fully constrained. Found by a reviewer told to
// refute, not by a failing test: the conformance suite was already at 44 of 44.
// 311 -> 315: four modules from the round that stopped fixing FINDINGS and started fixing the
// CLASS. A 169-site census found 119 defective sites no reviewer had named, because three rounds of
// per-finding fixes each closed the sites their prompt named and re-committed the same defect at a
// sibling site nobody did. The four: `workspace-epoch` (one ordering guard for both shells — an
// identity guard is not an ordering guard, and two folds of the same workspace share a generation),
// `workspace-seat-standing` (an unestablished read is not an authoritative absence, enforced by type),
// `workspace-artifact-teardown`, and `workspace-desktop-delegate-key`.
// 315 -> 316: `tests/every-gate-script-is-invoked.test.ts`. THE THIRD gate found running in no
// workflow at all — after the security-txt expiry helper and the conformance runner, each closed
// by adding a step and neither by adding a check. It derives the gate scripts from package.json
// and the invocations from the workflows' own `run:` values, so a gate added tomorrow is covered
// the day it is added. Its first draft read the raw YAML and scored a COMMENT about
// `npm run lint:all` as an invocation — a gate credited to a sentence describing its absence.
// 316 -> 317: `tests/the-sweep-missed-the-signed-positions.test.ts`, from the raw-IRI
// interpolation sweep — the signed positions the first pass walked past.
// 318 -> 334: the floor was not raised for a while, so this jump is sixteen modules and only
// THREE of them are from the round that tripped it. Named honestly rather than attributed to
// one change: `every-published-ontology-parses` (an unparseable ontology shipped past two green
// gates — neither owns a parser), `list-practice-reads-the-pod` (the agp handler that stopped
// being a stub, plus the case that a 404 manifest is a DEFINITE empty practice while a 5xx is
// "could not tell"), and `images-json-counts-only-your-own-row` (a recipe input judged per row,
// after the first fix excluded the whole file on runtime-inertness grounds and would have let a
// repointed Dockerfile deploy as "no change"). The other thirteen accumulated across earlier
// rounds without anyone moving the floor, which is exactly what this allowance check is for:
// it went red BEFORE the next addition broke CI, not after.
// Two simulation regression modules bring the tracked tree to 363; retain headroom
// inside the proportional allowance rather than arming the next addition to fail.
// The MCP sealed-interface regression brings the tree to 370 modules; retain headroom.
// The uniform-HMD regression brings the tracked tree to 372; pin the measured floor.
// 416 -> 437, measured by CI on the tree that tripped the allowance: the credential-link reader's
// module (`credential-by-link`) is the one that used the last of it, and the twenty before it are
// the verticals' tests from the rounds since the last pin.
// 437 -> 459, measured by CI on the tree that tripped the allowance: the SCORM projection's
// module (`composition-scorm`) used the last of it. The twenty-one before it are Foxxi's
// composable-content, cmi5-launch and LTI rounds since the last pin, and none was removed.
// 459 -> 482, measured on the tree that tripped the allowance: the SCORM package importer's
// module (`a-scorm-package-folds-into-composable-content`) used the last of it. The twenty-two
// before it are Foxxi's rounds since the last pin (the dashboard's Learn, Work and Author pages
// and its browser bundle, the record's voids and partial reads, what the store kept, session
// keys, and hosted SCORM packages), and none was removed.
// 482 -> 509, measured on the tree that tripped the allowance: the Foxxi ontology-engineering
// round's five modules (`each-alignment-is-published-as-a-mapping-set`,
// `every-ns-document-is-one-graph-in-every-form`, `ns-documents-are-negotiated-by-accept`,
// `an-enterprise-learner-record-reads-as-rdf`, `the-lrs-admin-reads-its-vocabularies-as-rdf`) used
// the last of it. The twenty-two before them are the rounds since the last pin (each authoring
// tool's own export read in its own model, package question banks and typed answers, the base
// running without verticals, the extension catalog, the deploy and rebuild triggers), and none
// was removed.
// 510 -> 539: measured after the native storage/recovery and own-subject activity
// rounds. The tree's declared-module floor had exceeded its allowed slack; no
// test module was removed or excluded to make this check pass.
// 539 -> 567, measured on the tree that tripped the allowance (567 modules, 28 above the floor).
// The gate named 540, the least it would accept, but that leaves no headroom, which
// tests/vitest-run-integrity.test.ts refuses. The work-redesign and practice-evidence sign-in
// round added four modules (the relay-delegated verifier and the web UI sign-in, two per
// vertical); the rest are the rounds since the last pin. None was removed.
// Native identity and Windows diagnostics crossed the measured drift allowance.
// 590 -> 620: measured with the integrity test's exact tracked :(glob) includes.
// Foxxi's lti-platform-readiness, lti-platform-publication and lti-platform-rate-limit
// regression modules consumed the remaining headroom. Pin the expanded tree;
// no modules were removed, excluded or skipped to meet the floor.
// 620 -> 653, measured with the integrity test's tracked :(glob) includes on the merge of
// master (4beb1fa9) into the first-party Hosted Terms clients branch: 653 modules, 33 above
// 620, past the 31 of slack. The gate named 622, the least it would accept, but that leaves
// no headroom (the 539 -> 567 note above), and the live drivers' opt-in adds two more
// modules. The five new ones are this branch's desktop, relay-agent and pod-desktop terms
// tests. Nothing was removed, excluded or skipped.
// Enrolled-learning security modules plus the current master bring the exact
// tracked tree to 663. Retain every module; no include or assertion was removed.
// 2026-11-13: the tracked tree reached 698 (the statement-marker and compressed-lattice tests among
// them), which used the whole 34 of slack over 664, so the next module would have failed CI.
// 672 leaves seven modules of headroom. Nothing was removed, excluded or skipped.
// 2026-11-14: the tracked tree reached 706 with the coached-world tests, the whole 34 of slack
// over 672. 680 leaves eight modules of headroom. Nothing was removed, excluded or skipped.
// 2026-11-14: the tracked tree reached 714 with the voice, general-guest and ABAC tests, the whole
// 34 of slack over 680. 690 leaves ten modules of headroom. Nothing was removed, excluded or skipped.
// 2026-11-15: the tracked tree reached 725 with the profile add-and-remove durability test, the
// whole 35 of slack over 690. 700 leaves ten modules of headroom. Nothing was removed, excluded or skipped.
// 2026-11-17: the tracked tree reached 735 with the multi-agent Solid server's expired-sweep test, the
// whole 35 of slack over 700. 710 leaves ten modules of headroom. Nothing was removed, excluded or skipped.
// 2026-11-18: the tracked tree reached 747 with the sealed guest record and guest-rule tests, one
// past the 35 of slack over 710. 721 leaves ten modules of headroom. Nothing was removed, excluded or skipped.
// 2026-11-20: the tracked tree reached 758 with the test of a unit served from an approved outside
// address, the whole 37 of slack over 721. 748 leaves ten modules of headroom. Nothing was removed, excluded or skipped.
// 2026-12-22: the tracked tree reached 788 with the Eddymoor and Pluriverse tests, past the 38 of slack
// over 748. 778 leaves ten modules above it. Nothing was removed, excluded or skipped.
export const MIN_TEST_MODULES = 778;

/**
 * How far below the real module count MIN_TEST_MODULES may sit before that is itself a
 * failure — the same rule `tools/lint-gate.mjs` applies to its six UNLINTED_FRONTIER roots
 * and, since the same commit as this, to MIN_FILES: 5% of the floor, never less than 5.
 *
 * ★★ IT WAS A FLAT 10, AND A FLAT ALLOWANCE AGAINST A GROWING TREE ARMS ITSELF. On
 * 0f78e56a the tree held 328 modules against a floor of 318, so `treeTotal - floor` was
 * EXACTLY 10 and the check is `> 10`: the next test module added anywhere under the include
 * globs would have failed CI, for the crime of existing. `tools/lint-gate.mjs` was armed
 * identically on the same commit (520 files against MIN_FILES = 510). Neither had anything
 * wrong with it. A cardinality floor fires on GROWTH — which is this repo's normal state,
 * +79% of tracked files in the 26 days to 2026-08-26 — while the only thing it is FOR is
 * DISAPPEARANCE. Proportional slack fires on neither. 318 -> 16 of slack.
 *
 * ★ AND MOST OF THE EDITS IT COST WERE NEVER DEMANDED. A census of the last 250 commits
 * found 34 that changed only this line, and reconstructing the gate's own arithmetic against
 * each shows the great majority were under the allowance and would have passed untouched —
 * the floor was being kept in step by hand as a coverage log, not raised because the gate
 * asked. The gate NAMES the number to write when it genuinely fires; until it does, leaving
 * this alone is correct and always was.
 *
 * ★ DUPLICATED FROM lint-gate.mjs RATHER THAN IMPORTED, DELIBERATELY. That module imports
 * `eslint`; this one imports node builtins and nothing else, and it runs as a vitest reporter
 * inside every single run. Pulling a linter into this module graph to share a one-line
 * formula would trade a gate's independence for a de-duplication — and a gate that stops
 * resolving is a gate that stops gating. The two are pinned equal by
 * `tests/vitest-run-integrity.test.ts` instead, which is the layer where the dependency is
 * free. If you change the rule, change it there and let that test tell you about this one.
 */
const floorTolerance = pin => Math.max(5, Math.ceil(pin * 0.05));

export const FLOOR_ALLOWANCE = floorTolerance(MIN_TEST_MODULES);

/**
 * States that mean the module was actually taken to a conclusion. `pending` and `queued` are
 * the other two `TestModuleState` values and both mean vitest never got to it — which is the
 * whole finding, so they are named by exclusion rather than by a list that could go stale
 * against a future state vitest adds.
 */
const FINISHED = new Set(['passed', 'failed', 'skipped']);

/** How many unfinished module paths to print before saying "and N more". */
const NAME_LIMIT = 10;

/**
 * ── ★ THE README'S "Test Suites" TABLE, CHECKED AGAINST THE RUN THAT PRODUCES IT ──────
 *
 * README.md ships a nineteen-row table of `| suite | Tests | Coverage |`, and the middle
 * column is a hand-typed count. NINE OF THE NINETEEN WERE FALSE at the commit this check
 * landed on — measured, not suspected:
 *
 *   solid.test.ts          20 -> 44     encryption-zk.test.ts   30 -> 50
 *   crypto.test.ts         25 -> 32     pgsl.test.ts            31 -> 34
 *   affordance.test.ts     23 -> 26     federation.test.ts      21 -> 24
 *   context-graphs.test.ts 44 -> 46     sdk-extractors.test.ts  17 -> 19
 *   pgsl-coherence.test.ts  9 -> 10
 *
 * Nobody mis-edited anything. Every one of those suites simply GREW a test and the table
 * did not, which is what a hand-maintained number does — the same decay that produced
 * `lint-gate.mjs`'s "(47 files pinned)" job label and `derivation-lint.mjs`'s 41/41. The
 * repair for those two was the same as this one: the thing that PRODUCES the number is the
 * only thing that can honestly assert it, so it asserts it.
 *
 * This is the cheapest possible home for the check. The counts exist in `testModules`
 * already; reading them costs nothing, and this reporter is wired into `vitest.config.ts`
 * so it runs however vitest was invoked — including `.github/workflows/bridge-typecheck.yml`,
 * which runs the whole tree and therefore checks every row.
 *
 * ★ TWO CHECKS, BECAUSE THEY FAIL FOR DIFFERENT REASONS AND ONE IS BLIND WITHOUT THE OTHER.
 *
 *   1. COUNT, for rows whose module actually ran. A narrowed run (`npx vitest run
 *      tests/crypto.test.ts`) checks the one row it can and says nothing about the rest —
 *      the same principle as the tree floor above, which declines to fire on a run somebody
 *      narrowed deliberately. Anything else makes the guard the thing people work around.
 *
 *   2. EXISTENCE, for EVERY row, run or not. A suite that is deleted or renamed leaves a
 *      phantom row that check 1 can never see, because a module that does not exist is a
 *      module that never runs — the row would sit there being wrong forever, and the run
 *      would stay green. This is an `fs` stat, so it costs nothing and applies always.
 *
 * And the shape check: if the table stops matching the row pattern entirely, that is
 * reported too. A claim this gate cannot find is a claim nobody checks, which is the state
 * that produced the nine stale numbers. Reword the table and update `SUITE_ROW` in the same
 * commit — or delete the column, which is also an honest answer.
 */
const README = 'README.md';

/**
 * A `| `name.test.ts` | 44 | description |` row. Anchored on the backticked filename and a
 * bare integer so it cannot match the Specifications table further down, whose second cell
 * is prose. `m` because a markdown table is line-oriented.
 *
 * `g` is safe HERE only because the single reader below uses `matchAll`, which clones the
 * regex. Do not add a `.test()` or `.exec()` caller: a module-level /g regex carries
 * `lastIndex` between those calls and would silently skip every other row.
 */
const SUITE_ROW = /^\|\s*`([A-Za-z0-9._-]+\.test\.ts)`\s*\|\s*(\d+)\s*\|/gm;

/**
 * The failure paragraphs for the README table, given the rows it states and what the run
 * measured.
 *
 * Text and callbacks in, so `tests/vitest-run-integrity.test.ts` can hand it a stale table
 * without running nineteen suites; the live call passes the real README and the real module
 * counts, so the tested function and the running function are the same one rather than a
 * copy. A double that stood in for this could not express a stale count at all.
 *
 * @param {string} readmeText          contents of README.md
 * @param {Map<string,number>} measured  basename -> tests collected, for modules that ran
 * @param {(file: string) => boolean} suiteExists  does `tests/<file>` exist on disk
 * @returns {string[]} failure paragraphs, empty when the table is true
 */
export function readmeSuiteFailures(readmeText, measured, suiteExists) {
  const rows = [...readmeText.matchAll(SUITE_ROW)];
  if (rows.length === 0) {
    return [
      `${README} no longer contains a "Test Suites" table this gate can read (no `
      + '`| `x.test.ts` | <n> |` row matched). Either the table was reworded — update '
      + 'SUITE_ROW in tools/vitest-run-integrity.mjs in the same commit — or the counts '
      + 'were deleted, which is fine, but then delete the rest of this check too. What is '
      + 'refused is a table of numbers with nothing able to contradict them.',
    ];
  }
  const failures = [];
  for (const [, file, claimed] of rows) {
    if (!suiteExists(file)) {
      failures.push(
        `${README}'s Test Suites table lists \`${file}\`, and tests/${file} does not exist. `
        + 'A renamed or deleted suite leaves a row that no run can ever check, because a '
        + 'module that does not exist is a module that never runs. Fix the row or drop it.',
      );
      continue;
    }
    const actual = measured.get(file);
    // Not run in this invocation: existence is all this run can honestly assert.
    if (actual === undefined) continue;
    if (actual !== Number(claimed)) {
      failures.push(
        `${README} says \`${file}\` has ${claimed} tests; this run collected ${actual}. `
        + `Write ${actual} in the table. The number is not decoration — nine of these `
        + 'nineteen rows were stale before this check existed, and every one of them went '
        + 'stale by a suite growing a test.',
      );
    }
  }
  return failures;
}

/**
 * How many modules THIS invocation will run, given every specification vitest hands the
 * reporter and the shard it was started with.
 *
 * ★ UNDER `--shard=i/n` vitest hands `onTestRunStart` EVERY specification that survived the
 * filters and runs only this shard's slice of them. bridge-typecheck.yml's "everything else,
 * second half" (2026-09-23) planned 420, ran 210, and this gate called the other 210 "never
 * finished" — the worst kind of red, one whose obvious fix is to weaken the unfinished check.
 * The slice is vitest's own. Planning that slice keeps the check meaning what it says inside the
 * shard: a shard whose worker dies still reports fewer modules than its slice, and still fails
 * here.
 *
 * ★ AND THE SLICE IS VITEST 4's, WHICH IS NOT VITEST 3's. Vitest 3 cut ceil(total / n) per shard
 * and left the last one short (10 files in 4 shards: 3, 3, 3, 1). Vitest 4's
 * `BaseSequencer.calculateShardRange` gives every shard floor(total / n) and the first
 * total % n shards one more (3, 3, 2, 2). The two agree for every total at n = 2, which is all
 * bridge-typecheck.yml uses, so nothing in CI moved; at n = 4 the old formula would plan 3 for a
 * shard that runs 2 and call a healthy shard short.
 */
export function shardPlan(total, shard) {
  const count = Number(shard?.count);
  const index = Number(shard?.index);
  if (!(count > 1) || !(index >= 1) || index > count) return total;
  return Math.floor(total / count) + (index <= total % count ? 1 : 0);
}
export default class RunIntegrityReporter {
  onInit(vitest) {
    this.vitest = vitest;
  }

  onTestRunStart(specifications) {
    // Captured here rather than counted from `testModules` at the end: a module that was
    // never reached may not be in that array at all, and the count of what was PLANNED is
    // the only number that survives the worker dying.
    this.planned = shardPlan(specifications.length, this.vitest?.config?.shard);
  }

  async onTestRunEnd(testModules, unhandledErrors, reason) {
    const failures = [];

    if (unhandledErrors.length > 0) {
      const first = unhandledErrors[0];
      failures.push(
        `${unhandledErrors.length} unhandled error(s) escaped the run. An error outside a test `
        + 'is not a footnote under a green summary — it usually means a worker died, and a '
        + 'dead worker takes every test it had not reached yet with it.\n'
        + `      ${String(first?.message ?? first).split('\n')[0]}`,
      );
    }

    const planned = this.planned ?? testModules.length;
    const unfinished = [];
    const seen = new Set();
    for (const m of testModules) {
      seen.add(m.moduleId);
      if (!FINISHED.has(m.state())) unfinished.push(`${m.moduleId} (${m.state()})`);
    }
    // Modules vitest planned and then never reported on at all. `planned - seen.size` rather
    // than a set difference because `onTestRunStart`'s specifications and `onTestRunEnd`'s
    // modules are different object shapes, and the count is the part that matters.
    const missing = planned - seen.size;

    // ★ Ctrl-C is the one incomplete run that is not a defect. Reported, never failed: a
    // human who stopped the run already knows, and failing here would train people to
    // disbelieve this block.
    if (reason === 'interrupted') {
      if (missing > 0 || unfinished.length > 0) {
        console.error(
          `run integrity: the run was INTERRUPTED with ${missing + unfinished.length} of `
          + `${planned} module(s) unfinished. Not treated as a failure — but nothing below `
          + 'this line was tested.',
        );
      }
      return;
    }

    if (missing > 0 || unfinished.length > 0) {
      const shown = unfinished.slice(0, NAME_LIMIT);
      failures.push(
        `${missing + unfinished.length} of ${planned} planned test module(s) never finished. `
        + 'The summary above counts only the ones that did, so it is reporting on a fraction '
        + 'of the suite and calling it a pass.\n'
        + (shown.length > 0
          ? `      ${shown.join('\n      ')}\n`
          : '')
        + (unfinished.length > NAME_LIMIT ? `      …and ${unfinished.length - NAME_LIMIT} more\n` : '')
        + (missing > 0
          ? `      ${missing} more were planned and never reported on at all — the usual cause `
            + 'is the worker being torn down mid-run.'
          : ''),
      );
    }

    // ★ SCOPED TO THE REPO ROOT, BECAUSE THE FLOOR IS A FACT ABOUT THIS REPO'S TREE AND NOT
    // ABOUT WHATEVER ROOT VITEST RESOLVED. `npx vitest run --root mcp-server` still loads
    // this config — vitest walks up to find it — so the reporter runs with `include`
    // re-resolved against mcp-server/, where `tests/**` matches 2 files and the other three
    // globs match nothing. With no filename that is planned=2, treeTotal=2,
    // `planned >= treeTotal`, and the floor fires claiming a 200-module tree "shrank" to 2.
    // `.github/workflows/bridge-typecheck.yml` escapes that only because the line happens to
    // name a file (planned=1 < treeTotal=2) — deleting that filename would turn CI red for a
    // defect that does not exist.
    const atRepoRoot = resolve(this.vitest.config.root) === resolve(REPO_ROOT);

    let treeSpecs;
    let treeTotal;
    try {
      // No arguments: the config's `include` globs across the whole tree, CLI filters ignored.
      treeSpecs = await this.vitest.globTestSpecifications();
      treeTotal = treeSpecs.length;
    } catch (err) {
      // Fail closed. If the guard cannot establish how big the tree is, it cannot say the run
      // covered it, and "could not check" must not read the same as "checked and fine".
      failures.push(
        'the tree total could not be established, so the floor below could not be applied: '
        + `${err instanceof Error ? err.message : String(err)}`,
      );
      treeSpecs = undefined;
      treeTotal = undefined;
    }

    if (atRepoRoot && treeTotal !== undefined && planned >= treeTotal && planned < MIN_TEST_MODULES) {
      failures.push(
        `this run planned ${planned} test module(s) — the whole tree, so nothing narrowed it — `
        + `and the floor is ${MIN_TEST_MODULES}. Either the tree really did shrink that far, in `
        + 'which case lower MIN_TEST_MODULES in tools/vitest-run-integrity.mjs and say why, or '
        + "an `include` glob in vitest.config.ts stopped matching and most of the suite is no "
        + 'longer being collected at all.',
      );
    }

    // ★ THE RATCHET THE FLOOR NEVER HAD. The number above is hand-written, and until now the
    // only thing keeping it honest was somebody remembering — it reached 14 modules of slack
    // that way, more than the two smallest `include` roots put together. The tree size is
    // already in hand on every whole-tree run, so the staleness is CHECKED rather than
    // trusted, and the message carries the replacement number.
    if (atRepoRoot && treeTotal !== undefined && treeTotal - MIN_TEST_MODULES > FLOOR_ALLOWANCE) {
      failures.push(
        `the tree holds ${treeTotal} test module(s) but MIN_TEST_MODULES is ${MIN_TEST_MODULES} `
        + `— ${treeTotal - MIN_TEST_MODULES} below it, past the ${FLOOR_ALLOWANCE} of slack this `
        + 'floor is allowed. A floor that drifts far below reality stops being a floor. Raise '
        + `MIN_TEST_MODULES in tools/vitest-run-integrity.mjs to ${treeTotal - FLOOR_ALLOWANCE}.`,
      );
    }

    // ★ AND THE CHECK NO SCALAR FLOOR CAN MAKE, AT ANY VALUE. `include` is four globs, and
    // two of them match a handful of modules each. A broken glob shrinks `planned` and
    // `treeTotal` TOGETHER — that is stated in this file's header as the design's strength —
    // so the scalar floor is the only remaining defence, and any floor with enough slack to
    // absorb ordinary deletion carries more slack than the two smallest roots combined.
    // Measured on this reporter: `integrations/**` and `mcp-server/tests/**` could BOTH stop
    // matching entirely and the gate stayed silent. That is exactly the "an `include` glob
    // stopped matching after a directory move" case check 3 names as its whole purpose, so
    // presence is checked per glob, where the signal is unambiguous.
    if (atRepoRoot && treeSpecs !== undefined) {
      for (const pattern of (this.vitest.projects ?? []).flatMap(p => p.config.include ?? [])) {
        // The literal leading segments — everything before the first wildcard — i.e. the
        // directory the glob is rooted at. Matching whole globs would mean a second copy of
        // vitest's glob semantics drifting against the first, which this file already refuses.
        const segments = pattern.split('/');
        const firstWildcard = segments.findIndex(s => s.includes('*'));
        const prefix = (firstWildcard === -1 ? segments.slice(0, -1) : segments.slice(0, firstWildcard)).join('/');
        // A glob rooted at the top of the tree names no directory of its own; the floor and
        // the drift check already cover it, and treating '' as a prefix matches everything.
        if (prefix === '') continue;
        const matched = treeSpecs.some(s => {
          const rel = relative(this.vitest.config.root, s.moduleId).split(sep).join('/');
          return rel === prefix || rel.startsWith(`${prefix}/`);
        });
        if (!matched) {
          failures.push(
            `the \`include\` glob \`${pattern}\` in vitest.config.ts matches no test module at `
            + 'all, so nothing under it is being collected. It is one of the smaller roots, '
            + 'which is why the total can stay above the floor while every test it named is '
            + 'gone — the silent, green coverage loss this file exists to refuse.',
          );
        }
      }
    }

    // ★ THE README'S TEST-SUITES TABLE. See readmeSuiteFailures above for what was measured.
    //
    // NOT gated on `atRepoRoot`: the claim is about `tests/*.test.ts` in THIS repo, and a
    // module that ran is a module whose count is known no matter which root vitest resolved.
    // A run under `--root mcp-server` simply measures none of them and the loop checks
    // existence only, which is the honest answer for that invocation.
    const measured = new Map();
    const TESTS_DIR = join(REPO_ROOT, 'tests');
    for (const m of testModules) {
      // `children.allTests()` is the collected-test generator. Guarded because the reporter
      // is also driven by tests/vitest-run-integrity.test.ts with minimal module doubles, and
      // because a module vitest never reached has no collection to report — neither is a
      // README defect and neither may throw out of a reporter.
      if (typeof m.moduleId !== 'string' || !FINISHED.has(m.state())) continue;
      if (resolve(dirname(m.moduleId)) !== resolve(TESTS_DIR)) continue;
      const all = m.children?.allTests?.();
      if (!all) continue;
      measured.set(basename(m.moduleId), [...all].length);
    }
    try {
      const readmeText = readFileSync(join(REPO_ROOT, README), 'utf8');
      failures.push(...readmeSuiteFailures(
        readmeText,
        measured,
        file => existsSync(join(TESTS_DIR, file)),
      ));
    } catch (err) {
      // Fail closed, like the tree-total branch above: "could not check" must not read the
      // same as "checked and fine".
      failures.push(
        `${README} could not be read, so its Test Suites table could not be checked: `
        + `${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (failures.length === 0) return;

    process.exitCode = 1;
    console.error([
      '',
      '★ RUN INTEGRITY GATE FAILED — the numbers above do not describe the whole suite',
      '',
      ...failures.map(f => `  ${f}`),
      '',
      `(${planned} module(s) planned${treeTotal === undefined ? '' : `, ${treeTotal} in the tree`}.)`,
      'See tools/vitest-run-integrity.mjs for what each check is guarding against.',
      '',
    ].join('\n'));
  }
}
