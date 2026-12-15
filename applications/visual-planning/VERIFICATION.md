# Verification and limitations

The test environment used Python 3.12, NumPy 2.3.5, Pillow 13 and Node 22. The planning and video weights are the frozen fits from the earlier object discovery and video studies, with seeds 601 and 801. They are included under `src/vendor`. No benchmark clips, local profiles or user credentials are included.

## What ran

| Check | Outcome |
| --- | --- |
| Python discovery | 39 passed, including real loopback requests, MCP subprocess restart, protected-score checks, outbox recovery and feedback |
| Node adapter | 8 passed, including all three calls against the Python worker |
| Interego connector | Two private revisions and five synthetic episodes, with one recipient. The host independently fetched the head and its encrypted descriptor, verified the relay's authorship and content-binding report and matched the staged state. A new database recovered revision 1 before replay. |
| Console | Checked the tracker, ambiguous pair and mirrored pair with the rendered local application. Seven generated examples are available for offline replay. |

## What the measurements support

**Planning.** On 384 synthetic trials, the image planner completed 304 and abstained on 80, including all 64 mirrored scenes. For 283 of those 304 completions it reached the best possible terminal distance from the post-probe state. Its results improved nine times and worsened six times compared with committing to the initial plan. The other 289 tied. The oracle scores actions after execution. It is unavailable to the planner. Diagnostic probes are an additional budget.

**Memory.** A selected clutter replay with seed 42 reduced distance from 0.4410 to 0.2998 after restoring six residuals from Interego. In a separate comparison, both arms replanned, one with history reset on every trial and one with sequential same-scene updates. Each arm abstained on 97 of 384 trials. Among 287 joint completions the history arm improved three distances, worsened none and tied 284 within 0.00001. Average distance fell from 8.220615 to 8.220195. Optimal finishes increased from 255 to 257. The average reduction was about 0.005%. Evidence for a general advantage remains weak. Scenarios share starting seeds and sequential updates create dependence.

**Video.** The virtual camera kept the annotated center in its tolerance region for 505 of 665 moves, compared with 317 for a fixed center. Each of 35 twenty-frame windows began with the true box. The tolerance in each axis was half the initial box size. The seven excerpts were used in earlier research. The tracker reported uncertainty on 112 frames including lost states. These correlated observations do not measure a fully autonomous detector or generalization to unseen video. The 32-dimensional protected state preserves a specified fixed-template linear score through six prediction steps. It cannot correct an inaccurate reference score.

| Clip | Controlled | Fixed | Moves |
| --- | ---: | ---: | ---: |
| Car4 | 90 | 82 | 95 |
| Crossing | 108 | 37 | 114 |
| Girl | 102 | 98 | 114 |
| Surfer | 92 | 33 | 114 |
| Basketball | 29 | 12 | 76 |
| Bolt | 43 | 26 | 76 |
| DragonBaby | 41 | 29 | 76 |

## Reproduce

```powershell
python -B -m unittest discover -s src -p "test_*.py"
python -B src/test_world.py --sweep
python -B benchmarks/sequential.py
$env:VISUAL_TEST_WORKER = "1"
$env:VISUAL_PYTHON = (Get-Command python -CommandType Application | Select-Object -First 1).Source
node --experimental-strip-types --test bridge/test.mjs
```

Use `python src/test_perception.py --evaluate-clips PATH_TO_EXCERPTS` only with a local copy of the seven source sequences, each containing `groundtruth_rect.txt` and numbered JPEG images under `img`. The evaluation function specifies sample indices and stride.

The optional direct bearer transport and local language endpoint were tested with controlled responses. The live Interego test used the authenticated host connector. The full monorepo HTTP mount and TypeScript build require the monorepo dependencies and were not run in the standalone environment. No production service, physical camera or operating-system actuator was deployed.
