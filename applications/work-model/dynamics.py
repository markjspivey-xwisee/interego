"""Bounded, replayable next-event learner. Only Python's standard library.

The latent predictor minimizes next-embedding squared error by normalized LMS.
The sparse event attributes have fixed, deterministic bipolar encodings. Only
the state transition is learned, not the target or input encoder. A causal
mixture also considers locked baselines, recent frequency and transition counts.

All examples sharing an instant are predicted before any is incorporated.
Labels must already be known at their event time. Outcomes never enter the
context encoder. Scores describe the next *recorded* event, not the person's
intention, all of their activity, or the causal effect of changing workflows.
"""
import base64
from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
from functools import lru_cache
from hashlib import sha256
from itertools import groupby
from math import exp, fsum, log, sqrt
import struct


VERSION = "work-dynamics/1"
FIELDS = ("project", "app", "action")
TARGETS = FIELDS + ("outcome",)
EXPERTS = ("frequency", "repeat", "recent", "transition", "latent")
REPORT = ("model", "repeat", "frequency", "latent")
WIDTH, CODE, SCALE = 20, 12, 4096
LIMIT, STEP_LIMIT = 24, 96


def _head():
    # Index zero is the escape symbol for an unseen or capacity-limited label.
    return dict(labels=[None], counts=[0], recent=[0.0], links={}, previous=None,
                weights=None, log_mass=[0.0]*len(EXPERTS))


def _empty():
    return dict(version=VERSION, events=0, last_us=None, context=None, steps=[],
                heads={k: _head() for k in TARGETS},
                scores={k: {m: [0, 0, 0.0, 0.0, {}] for m in REPORT} for k in TARGETS})


@lru_cache(maxsize=512)
def _code(name, value, size):
    raw = sha256((name + "\0" + value).encode("utf-8")).digest()
    scale = 1.0 / sqrt(size)
    return tuple(scale if v & 1 else -scale for v in raw[:size])


def _context(rows):
    # Encode the entire simultaneous group, without inventing an order within it.
    counts = Counter((field, row[field]) for row in rows for field in FIELDS)
    counts.update(("pair", r["project"] + "\0" + r["app"]) for r in rows)
    x = [0.0] * WIDTH
    for (name, label), n in sorted(counts.items()):
        for i, v in enumerate(_code(name, label, WIDTH)):
            x[i] += n * v
    norm = sqrt(fsum(v*v for v in x)) or 1.0
    return [round(v / norm, 9) for v in x]


def _matrix(h):
    if h["weights"] is None:
        return [0.0] * (WIDTH * CODE)
    raw = base64.b64decode(h["weights"], validate=True)
    return [v / SCALE for v in struct.unpack("<%dh" % (WIDTH * CODE), raw)]


def _forward(w, x):
    return [fsum(a*b for a, b in zip(w[i:i+WIDTH], x))
            for i in range(0, len(w), WIDTH)]


def _fit_latent(h, x, target, field):
    if x is None or not target:
        return
    w = _matrix(h)
    y = _forward(w, x)
    z = [0.0] * CODE
    n = sum(target.values())
    for label, count in sorted(target.items()):
        for i, v in enumerate(_code(field, label, CODE)):
            z[i] += v * count / n
    # Input states have unit norm. Quantize after every update for exact replay.
    for i in range(CODE):
        step = 0.18 * (z[i] - y[i])
        for j, v in enumerate(x):
            w[i*WIDTH+j] += step * v
    q = [max(-32767, min(32767, round(v * SCALE))) for v in w]
    h["weights"] = base64.b64encode(struct.pack("<%dh" % len(q), *q)).decode("ascii")


def _normalize(values):
    total = fsum(values)
    return [v/total for v in values]


def _softmax(values):
    best = max(values)
    return _normalize([exp(v-best) for v in values])


def _expert(h, field, x):
    labels = h["labels"]
    freq = _normalize([n+0.5 for n in h["counts"]])
    previous = h["previous"]
    repeat = [0.1*p + 0.9*(i == previous) for i, p in enumerate(freq)] if previous else freq
    recent = _normalize([n+3*p for n, p in zip(h["recent"], freq)])
    key = str(previous)
    row = h["links"].get(key, {})
    transition = _normalize([row.get(str(i), 0)+3*p for i, p in enumerate(freq)])
    latent = freq
    if h["weights"] is not None and x is not None:
        y = _forward(_matrix(h), x)
        logits = [log(freq[0])]
        for i, label in enumerate(labels[1:], 1):
            alignment = fsum(v*t for v, t in zip(y, _code(field, label, CODE)))
            logits.append(0.55*log(freq[i]) + 4.0*alignment)
        latent = _softmax(logits)
    dist = dict(frequency=freq, repeat=repeat, recent=recent,
                transition=transition, latent=latent)
    weights = _softmax(h["log_mass"])
    dist["model"] = [fsum(p*w for p, w in zip(values, weights))
                     for values in zip(*(dist[name] for name in EXPERTS))]
    return dist


def _index(h, label):
    try:
        return h["labels"].index(label)
    except ValueError:
        return 0


def _choice(h, p):
    # Resolve ties by the label, never by opaque event ID or by a future count.
    return min(range(1, len(p)), key=lambda i: (-p[i], h["labels"][i]))


def _score(record, h, p, true_index):
    chosen = _choice(h, p)
    hit = int(chosen == true_index)
    confidence = p[chosen]
    record[0] += 1
    record[1] += hit
    record[2] += max(0.0, 1 + fsum(a*a for a in p) - 2*p[true_index])
    record[3] -= log(max(1e-15, p[true_index]))
    bucket = record[4].setdefault(str(min(9, int(confidence*10))), [0, 0.0])
    bucket[0] += 1
    bucket[1] += confidence - hit


def _metrics(record):
    n, hits, brier, loss, bins = record
    def average(x):
        return round(x/n, 8) if n else None
    return dict(n=n, accuracy=average(hits), brier=average(brier),
                log_loss=average(loss), ece=average(fsum(abs(b[1]) for b in bins.values())))


def _observe(h, field, x, target, losses):
    if not target:
        return
    _fit_latent(h, x, target, field)
    n = sum(target.values())
    if losses:
        raw = [0.97*old - 0.5*losses[name]/n
               for name, old in zip(EXPERTS, h["log_mass"])]
        peak = max(raw)
        h["log_mass"] = [round(max(-12, v-peak), 10) for v in raw]
    for label in sorted(target):
        if label not in h["labels"] and len(h["labels"]) <= LIMIT:
            h["labels"].append(label)
            h["counts"].append(0)
            h["recent"].append(0.0)
    h["recent"] = [round(0.94*v, 9) for v in h["recent"]]
    for label, count in sorted(target.items()):
        i = _index(h, label)
        h["counts"][i] += count
        h["recent"][i] += count
        if h["previous"]:
            row = h["links"].setdefault(str(h["previous"]), {})
            row[str(i)] = row.get(str(i), 0) + count
    h["previous"] = _index(h, min(target, key=lambda s: (-target[s], s)))


def _rank(labels, p):
    order = sorted(range(1, len(p)), key=lambda i: (-p[i], labels[i]))
    return [dict(label=labels[i], p=round(p[i], 9)) for i in order[:5]]


def _key(row):
    return tuple(row[k] for k in FIELDS)


def _record_steps(state, rows):
    by_key = {tuple(s[:3]): s for s in state["steps"]}
    for r in sorted(rows, key=_key):
        k = _key(r)
        if k not in by_key:
            if len(by_key) >= STEP_LIMIT:
                continue
            by_key[k] = list(k) + [0, {}]
            state["steps"].append(by_key[k])
        entry = by_key[k]
        entry[3] += 1
        if r.get("outcome"):
            i = str(_index(state["heads"]["outcome"], r["outcome"]))
            entry[4][i] = entry[4].get(i, 0) + 1


def _posterior(state, key):
    h = state["heads"]["outcome"]
    prior = _normalize([n+0.5 for n in h["counts"]])
    local = next((s[4] for s in state["steps"] if tuple(s[:3]) == key), {})
    n = sum(local.values())
    return n, _normalize([local.get(str(i), 0) + 3*p for i, p in enumerate(prior)])


def forecast(model, project, app, action):
    """Observed associations for one step, shrunk to the pooled outcome rate.

    No exact match with labeled prior observations returns no outcome estimate.
    """
    n, p = _posterior(model, (project, app, action))
    result = _rank(model["heads"]["outcome"]["labels"], p) if n else []
    return dict(n=n, outcomes=result)


def _batch(state, rows, us):
    # Phase 1. Score against one immutable prefix. Unknown labels share the
    # escape bin for log loss/Brier and are always misses for top-1 accuracy.
    x = state["context"]
    updates = {}
    for k in TARGETS:
        h = state["heads"][k]
        labels = Counter()
        loss = Counter()
        predictions = _expert(h, k, x)
        for row in rows:
            label = row.get(k)
            if not label:
                continue
            labels[label] += 1
            if len(h["labels"]) == 1:
                continue
            i = _index(h, label)
            if k == "outcome":
                # Predict a label conditional on the observed step, before
                # learning its outcome. The mixture forecasts only FIELDS.
                predictions["model"] = _posterior(state, _key(row))[1]
            for name in REPORT:
                _score(state["scores"][k][name], h, predictions[name], i)
            for name in EXPERTS:
                loss[name] -= log(max(1e-15, predictions[name][i]))
        updates[k] = (labels, loss)
    # Phase 2. Learn once from this instant. No pair of simultaneous events
    # becomes a spurious directional transition.
    for k, (labels, loss) in updates.items():
        _observe(state["heads"][k], k, x, labels, loss)
    _record_steps(state, rows)
    state["context"] = _context(rows)
    state["events"] += len(rows)
    state["last_us"] = us


def _snapshot(state):
    scored = state["scores"]["project"]["model"][0]
    metrics = dict(events=state["events"], scored=scored)
    prediction = dict(other={}, outcome=[], step=None)
    marginals = {}
    for field, h in state["heads"].items():
        metrics[field] = {m: _metrics(state["scores"][field][m]) for m in REPORT}
        if field in FIELDS:
            p = _expert(h, field, state["context"])["model"]
            marginals[field] = dict(zip(h["labels"], p))
            prediction[field] = _rank(h["labels"], p)
            prediction["other"][field] = round(max(0, 1-sum(r["p"] for r in prediction[field])), 9)
    # Project the independent marginals onto a previously observed combination.
    # This is a recommendation ranking only, not a joint probability.
    steps = state["steps"]
    conditional = []
    if steps:
        def rank(s):
            score = fsum(log(max(1e-15, marginals[f].get(v, 0.0))) for f, v in zip(FIELDS, s))
            return (-score, -s[3], tuple(s[:3]))
        best = min(steps, key=rank)
        prediction["step"] = dict(zip(FIELDS, best))
        prediction["step"]["n"] = best[3]
        prediction["outcome"] = forecast(state, *best[:3])["outcomes"]
        for s in sorted(steps, key=lambda s: (-sum(s[4].values()), tuple(s[:3])))[:16]:
            if s[4]:
                conditional.append({**dict(zip(FIELDS, s)), **forecast(state, *s[:3])})
    return dict(prediction=prediction, metrics=metrics, model=state, conditional=conditional)


def _instant(ts):
    t = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    if t.tzinfo is None:
        raise ValueError("A timezone is required")
    td = t - datetime(1970, 1, 1, tzinfo=timezone.utc)
    return (td.days*86400 + td.seconds)*1000000 + td.microseconds


def update(model, events):
    """Append strictly later complete timestamp batches to a model snapshot.

    Replay the deduplicated source table with train() when backfilling or
    changing a label. IDs remain in the caller's table, outside this model.
    """
    state = deepcopy(model)
    if state.get("version") != VERSION:
        raise ValueError("Incompatible work model")
    seen = set()
    prepared = []
    for e in events:
        if not isinstance(e, dict) or not isinstance(e.get("id"), str) or not e["id"]:
            raise ValueError("Each event needs a stable ID")
        if e["id"] in seen:
            raise ValueError("Deduplicate events before training")
        seen.add(e["id"])
        for k in TARGETS:
            v = e.get(k)
            if k == "outcome" and v in (None, ""):
                continue
            if not isinstance(v, str) or not 1 <= len(v) <= 128 or not v.strip() or "\0" in v:
                raise ValueError("Invalid event category")
        us = _instant(e["ts"])
        if state["last_us"] is not None and us <= state["last_us"]:
            raise ValueError("Late or duplicate timestamp. Replay the full history.")
        prepared.append((us, e))
    prepared.sort(key=lambda item: (item[0], _key(item[1]), item[1].get("outcome") or ""))
    for us, group in groupby(prepared, key=lambda pair: pair[0]):
        _batch(state, [e for _, e in group], us)
    return _snapshot(state)


def train(events):
    """Prequential evaluation followed by the next prediction. Replayable."""
    return update(_empty(), events)
