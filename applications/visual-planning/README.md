> **Vertical application — not protocol, not reference implementation.**

# Visual planning with Interego

An LLM host chooses a task, the visual model predicts what a move will do, and the planner compares candidate actions. After each move it observes the new image and replans. The owner can inspect the replay, correct the result, and carry a limited amount of experience to the next session through a private Interego graph.

The supported environments are a six-move image simulator and a virtual camera over a recorded sequence. The task space is deliberately small. Language never supplies hidden object identities or invokes arbitrary code, files, or devices. The software makes no claim to general physical understanding.

## Open the console

Use Python 3.12 with NumPy and Pillow. The following commands run from `applications/visual-planning` in an activated Python environment.

```shell
python -m pip install -r requirements.txt
python src/main.py serve --open
```

On Windows, `start.cmd` checks for an application virtual environment, the bundled Codex Python runtime, then Python on PATH. Set `VISUAL_PYTHON` to override the interpreter. The console listens on 127.0.0.1 with an automatically selected port. Close the console process with Ctrl+C. Use a trusted, single-user computer. Other processes on the same machine can access this loopback UI.

1. Choose **Ambiguous pair**, open **Run settings**, enter seed 16 and allow four probes. Run the loop. Inspect how it identifies the controlled object before making the six goal moves.
2. Try **Mirrored pair** with seed 17. All probes leave both candidates plausible. The planner abstains.
3. Try **Track a moving target**. The camera moves within the image. Replay the observed positions and inspect the costs of the five possible moves.
4. Rate an outcome only if you have assessed it. **Incorrect** resets the scene's residual estimate, or switches subsequent tracking to the protected template policy. **Useful** records a rating. It does not retrain the model.

## Language and tools

The language model in a connected MCP client reads `visual_status`, interprets the goal, calls `visual_run`, inspects the returned measurements, and explains what happened. It may request another bounded trial if the evidence warrants it. Use `visual_feedback` only for an explicit user rating. The host can also call `invoke` over stdin. The [host guide](HOST.md) includes a full private sync cycle.

```shell
python src/main.py mcp
```

Register the command in a trusted local MCP client with absolute paths. A typical client entry looks like this.

```json
{
  "mcpServers": {
    "visual-planning": {
      "command": "/absolute/path/to/python",
      "args": ["-B", "/absolute/path/to/applications/visual-planning/src/main.py", "mcp"]
    }
  }
}
```

The standalone form uses a limited command parser by default. It recognizes planning and tracking goals. Select an explicit scene and budget for reproducibility. For optional natural-language routing, use `python src/main.py serve --local-model MODEL_NAME` with a trusted, installed local Ollama model that supports structured output. This passes the goal text to the local endpoint on port 11434. The language adapter can propose a task and its settings only. The planner and tracker supply the results. No cloud model, scheduled agent, or account-wide tool registration is installed.

The optional [TypeScript bridge](bridge/README.md) uses the monorepo's shared affordance and ontology services. The Python stdio server and console run independently of Node.

## Use recorded images

```shell
python src/main.py track --folder frames --box 20 15 32 25 --horizon 3 --output trace.json
python src/main.py run --goal "Reach the target" --variant clutter --seed 42
python src/main.py status
python src/main.py export --output replay.html
```

Use a trusted local folder of 2 to 300 uniformly sized, lexically ordered JPEG or PNG images and a starting box in pixels, given as left, top, width, height. Use zero-padded names. The tracker sees only the initial annotation. Its reported centering on unlabeled footage is an estimate. The local trace includes positions and is sensitive. The replay export contains only the seven generated examples. An MCP caller cannot select a path.

## Memory and ownership

By default the profile is `~/.interego-visual`. An existing application-local `.visual-state/state.sqlite` takes precedence over that default. Set `VISUAL_STATE_DIR` or `--data DIRECTORY` for an explicit profile. Use separate profiles per owner and a single sync writer. The local SQLite file holds up to 32 rich runs, including goals, simulated images and tracking coordinates. It also holds an outbox until confirmation. Input video pixels are omitted. Protect this file with OS account permissions. It is plaintext.

The Interego checkpoint contains a total count, up to twelve recent outcomes, opaque episode IDs, evidence digests, action and probe counts, feedback, and bounded per-scenario error statistics. It omits goals, images, paths, tracking coordinates and credentials. The pod keeps its own version history. Older revisions can persist. Private encryption covers graph contents. The graph identifier and descriptor metadata may be visible. The graph's local capability URNs describe functions installed in this app. They do not grant remote access.

* **Local** keeps changes in SQLite. A disconnected local run has no confirmed Interego receipt.
* **Host sync** uses the existing authenticated Interego connector. New events wait until the host performs a sync. Each readback is checked against the authenticated session agent and staged state.
* **Direct** uses `VISUAL_RELAY_MODE=direct` and `INTEREGO_BEARER` supplied through a trusted secret manager. The runner contacts the configured Interego relay before and after changes. Do not put a bearer in source files, shell history or the browser. Use a separate profile if a different agent is the signer. Run `pull` to read only or `sync` to publish pending changes. An unresolved write blocks automatic replay.

The application composes Interego graph identity and versioning at L1, private publication and verified retrieval patterns at L2, and an application-scoped [vocabulary](ontology/vp.ttl) above L3. No core vocabulary or deployment is changed. Model weights are frozen. The episode history adjusts a bounded planning penalty and tracking fallback. This is separate from training the image encoders.

See [verification and limits](VERIFICATION.md) for measured outcomes, reproduction commands and untested paths.
