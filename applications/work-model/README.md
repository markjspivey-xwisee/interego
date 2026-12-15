> **Vertical application — not protocol, not reference implementation.**

# Interego work model

A private, event-based model for selected engineering projects. A trusted host reads activity from connected apps. A local Python learner predicts subsequent events. Interego retains the signed, encrypted model, its evidence and its evaluation. The console and MCP tools are read-only. No web service is exposed to the public.

## Questions the model answers

* Which project, app or action is likely to appear next across the whole stream?
* Given a particular event on one project, what usually followed on that project? How long did it take? Which other app appeared first?
* Given the recent context and a proposed event, what does the model predict will appear next on that project over 24 hours?

Use these answers to review evidence. A forecast grants no authority to make a change. An observed sequence cannot establish that an action caused the next event. The unit of analysis is project activity. People, assistants, continuous integration and automatic publications can all contribute.

## Run the installed profile

Use Python 3.12. No package installation is needed. Run from the repository root.

```shell
python applications/work-model/main.py serve --open
python applications/work-model/main.py status
python applications/work-model/main.py paths --project Meridian --app GitHub --action Commit
python applications/work-model/main.py compare --project Foxxi --app Railway --action "Deployment started"
python applications/work-model/main.py export --output private-snapshot.html
```

Windows users can double-click `start.cmd` in this directory. The loopback server chooses a port and reads the latest verified local profile each time the page loads. Reload to see changes. Use only on a trusted single-user device. Other local processes may reach the loopback server. An export is a private, offline snapshot. Keep it out of public storage.

For an MCP client use the absolute path to Python and the arguments `-B /absolute/path/to/main.py mcp --profile /absolute/private/folder`. The tools are `work_state`, `work_paths` and `work_compare`. Use the returned operations list to select project, app and action labels. The tools cannot initiate synchronization, change a deployment or grant permission. The language model can use this evidence when asked to plan or explain.

## Connector host

The repository excludes live profiles, account IDs and credentials. An empty checkout has no access to the owner's history. The installed host uses `work/work7` relative to the workspace, outside the application source. The CLI accepts `INTEREGO_WORK_PROFILE` or `--profile` for a different trusted directory. Keep one sync writer per profile.

The connector host loads the reviewed local function expressions in `collect.js` and `sync.js` after checking pinned source and configuration hashes. The synchronization function takes the authenticated host tool set, the collector function, private configuration and optional settings containing `root` and `dir`. Those paths must be relative to the workspace. Modes `read` and `dry` recover the verified head and can calculate an update without publishing. The default sync stages, writes, and verifies by canonical readback. The worker adapter uses the Windows host's bundled Python. Credentials remain with connected tools. Never run code received from a graph or app document.

The example configuration shows the mapping format. Use an authenticated GitHub login that matches the configured owner. Map repositories to the fixed project vocabulary. Map Sites project IDs to labels. Map Railway project IDs to pairs of project label and service prefix, or null for the prefix only in a dedicated project. Use the connected Railway link ID. Restrict ChatGPT work file queries to specific filename prefixes. The local host must have the relevant connector permissions. Schedule through a trusted host with access to this directory. An unavailable computer, disconnected app or failed check can delay learning. Pause the task named **Interego work model** to stop future checks. Pausing does not erase prior state.

## Data boundaries

The host reduces responses to selected app and project categories, action type, provider time and reported result. It uses provider keys transiently to deduplicate. It drops commit text, filenames, source code, logs, raw URLs, author identities and file contents before training. The host does not capture screens, keyboard input, browser history or other desktop activity. ChatGPT searches only generated artifacts with configured work prefixes. Stored categories and timing remain sensitive.

The profile caches opaque published Site IDs for lookups, the approved source configuration, confirmation records and model data in plaintext. Temporary host inbox files can contain provider keys and private readbacks. The worker consumes and removes them. The encrypted Interego graph holds derived IDs, timestamps, categories, observed results, scores and fitted model parameters. It omits source keys and raw text. The active window is up to 650 events within 28 days. Historical Interego versions can outlive this window. Project access removal does not automatically purge earlier observations.

The graph `urn:graph:interego:work-model:v1` uses Interego identity, descriptor chains and private distribution with an application [vocabulary](wm.ttl). Only the calling agent is the recipient. The connector verifies the relay signature. The worker checks the signer, content and descriptor binding, application scope, canonical state, digest and revision. It trusts the authenticated host. JSON from an arbitrary source cannot authenticate itself. Forks, an uncertain write or a competing record block the next write. Inspect the head and pending digest before resolving a conflict. There is no public fallback.

## Learning and evaluation

The first predictor encodes observed categories as deterministic vectors and learns a transition to the next event embedding by normalized least mean squares. It blends the resulting ranking with frequency, repetition, recency and transition counts. It scores each timestamp group before incorporating its labels. Incremental updates accept strictly later groups. Backfills, corrections and rolling window changes trigger chronological replay.

The second predictor takes recent activity on one project and the current action as input. It learns an embedding for the next same-project action or a 24-hour gap. Only resolved observations update its weights. Tied, conflicting actions and incomplete follow-up are counted separately. The desktop explorer also reports empirical one-, two- and three-step paths and first cross-app transitions. Several starts can share a single later event. Do not count those as independent successes.

This is a predictive model of structured work events with fixed encodings and learned transitions. It does not retrain the earlier visual JEPA or the LLM. The forward score separately checks the first unambiguous later project after a verified checkpoint against the stored prediction, repeating the last project and the historical mode. Backfills do not earn credit. Labels can arrive late and provider timestamps may differ from actual human action times.

Coverage is bounded. Each collection reads up to 100 recent commits per configured repository, 50 recent Railway deployments per project, 50 saved versions per Site with at most 18 uncached status lookups per Site, and 100 matching ChatGPT file results. Railway start times and terminal update times are distinct observations. Removed deployments receive no inferred outcome. The latest recorded Site status may omit earlier attempts. A missing record cannot prove inactivity.

## Reproduce the checks

```shell
python -B -m unittest discover -s applications/work-model -p "test_*.py"
node --test applications/work-model/test_collect.mjs
```

Tests use fixtures and no credentials. They cover simultaneous updates, incremental versus replay equivalence, sparse outcomes, forecast timing, cross-app paths, source filtering, privacy, forked heads and failed readback. A separate live host check is necessary for each deployment.
