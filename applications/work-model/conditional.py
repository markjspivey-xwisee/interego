"""Learn the next recorded project activity after an observed work action.

At each eligible anchor the input is a fixed encoding of recent project
context plus the chosen app and action. A linear transition learns the code
of the next app/action or the quiet state by online squared-error updates.
The categorical readout combines alignment with smoothed historical counts.
No intervention, causal guarantee or out-of-sample calibration is implied.
"""
from collections import defaultdict
from itertools import groupby
from math import fsum, log, sqrt

if __package__:
    from . import dynamics as d
else:
    import dynamics as d


DAY = 86_400_000_000
QUIET, NEW, TIE = "@quiet", "@new", "@simultaneous"
ARMS = ("model", "repeat", "frequency")
VERSION = "project-transition/1"


def _label(project, app, action):
    for value in (project, app, action):
        if not isinstance(value, str) or not value.strip() or len(value) > 128 or "\0" in value:
            raise ValueError("Invalid project activity")
    return app + "\0" + action


def _features(m, project, chosen):
    recent = m["recent"].get(project, [])
    terms = [("project", project, 0.55), ("action", chosen, 1.0),
             ("within", project + "\0" + chosen, 0.65)]
    if recent:
        terms.append(("pair", recent[-1] + "\0" + chosen, 0.7))
    for i, label in enumerate(reversed(recent)):
        terms.append(("lag"+str(i), label, 0.75/(i+1)))
    x = [0.0]*d.WIDTH
    for name, value, weight in terms:
        for j, v in enumerate(d._code(name, value, d.WIDTH)):
            x[j] += weight*v
    norm = sqrt(fsum(v*v for v in x)) or 1.0
    return [v/norm for v in x]


def _counts(m, project, chosen):
    return (m["pooled"].get(chosen, {}),
            m["by_project"].get(project, {}).get(chosen, {}))


def _distributions(m, project, chosen, x):
    # Only previously visible labels plus the proposed action. Peers arriving
    # at this same instant cannot add categories to this prediction.
    labels = sorted(set(m["labels"]) | {chosen, QUIET, NEW})
    frequency = d._normalize([m["counts"].get(k, 0) + 0.5 for k in labels])
    pooled, local = _counts(m, project, chosen)
    across = d._normalize([pooled.get(k, 0)+4*p for k, p in zip(labels, frequency)])
    prior = d._normalize([local.get(k, 0)+3*p for k, p in zip(labels, across)])
    y = d._forward(d._matrix(m), x)
    logits = []
    for label, p in zip(labels, prior):
        code = d._code("project-next", label, d.CODE)
        alignment = fsum(u*v for u, v in zip(y, code)) if label != NEW else 0
        logits.append(log(p) + 1.8*alignment)
    return dict(model=dict(zip(labels, d._softmax(logits))),
                repeat={k: float(k == chosen) for k in labels},
                frequency=dict(zip(labels, frequency)))


def _learn(m, scores, record, target):
    _, project, chosen, x, predictions = record
    for arm, p in predictions.items():
        guess = min((k for k in p if k != NEW), key=lambda k: (-p[k], k != chosen, k))
        s = scores[arm]
        s[0] += int(guess == target)
        s[1] += max(0.0, 1 + fsum(q*q for q in p.values()) - 2*p.get(target, p[NEW]))
        s[2] += (p[QUIET] - int(target == QUIET))**2
    d._fit_latent(m, x, {target: 1}, "project-next")
    for counts in (m["counts"], m["pooled"].setdefault(chosen, {}),
                   m["by_project"].setdefault(project, {}).setdefault(chosen, {})):
        counts[target] = counts.get(target, 0)+1


def build(events):
    """Fit and score online, ordered by target *availability* across projects.

    Same-project simultaneous actions are ambiguous, except exact duplicates.
    An unresolved final action is censored until another work event establishes
    at least 24h of follow-up, even if today's clock is already much later.
    """
    ordered = sorted((d._instant(e["ts"]), e["project"],
                      _label(e["project"], e["app"], e["action"])) for e in events)
    m = dict(version=VERSION, labels=[], recent={}, weights=None,
             counts={}, pooled={}, by_project={})
    scores = {arm: [0, 0.0, 0.0] for arm in ARMS}
    pending = {}
    anchors = ignored = ambiguous = 0
    for now, group in groupby(ordered, key=lambda r: r[0]):
        arrivals = defaultdict(set)
        for _, project, chosen in group:
            arrivals[project].add(chosen)
        resolved = []
        for project, record in list(pending.items()):
            deadline = record[0] + DAY
            if deadline <= now:
                m["recent"][project] = [QUIET]
                if deadline < now:
                    _learn(m, scores, record, QUIET)
                else:
                    resolved.append((record, QUIET))
            elif project in arrivals:
                if len(arrivals[project]) == 1:
                    resolved.append((record, next(iter(arrivals[project]))))
                else:
                    ambiguous += 1
            else:
                continue
            del pending[project]
        # Freeze predictions across all projects before learning any label
        # first available at this instant. Store the original forecast for scoring.
        new = set()
        for project, choices in arrivals.items():
            new.update(choices)
            if len(choices) == 1:
                chosen = next(iter(choices))
                x = _features(m, project, chosen)
                pending[project] = (now, project, chosen, x,
                                    _distributions(m, project, chosen, x))
                anchors += 1
            else:
                ignored += 1
                chosen = TIE
            m["recent"][project] = m["recent"].get(project, [])[-2:] + [chosen]
        m["labels"] = sorted(set(m["labels"]) | new)
        for record, target in resolved:
            _learn(m, scores, record, target)
    n = sum(m["counts"].values())
    metrics = dict(anchors=anchors, scored=n, pending=len(pending), ambiguous=ambiguous,
                   ignored_anchors=ignored, quiet=m["counts"].get(QUIET, 0))
    for arm, totals in scores.items():
        accuracy, brier, quiet_brier = [round(v/n, 8) if n else None for v in totals]
        metrics[arm] = dict(n=n, accuracy=accuracy, brier=brier, quiet_brier=quiet_brier)
    return dict(metrics=metrics, model=m)


def predict(model, project, app, action):
    """Estimate after a hypothetical step appended to the current context."""
    if model.get("version") != VERSION:
        raise ValueError("Incompatible project transition model")
    chosen = _label(project, app, action)
    pooled, local = _counts(model, project, chosen)
    result = dict(project=project, app=app, action=action,
                  support=sum(local.values()), pooled_support=sum(pooled.values()),
                  low_support=sum(local.values()) < 5,
                  quiet_p=None, steps=[], other_p=None, window_hours=24,
                  limits=("Quiet means no recorded project event before 24 hours. "
                          "Coverage gaps can look like quiet. History is observational. "
                          "Estimates with little local support rely on other projects."))
    if not pooled or project not in model["recent"]:
        result["limits"] += " No resolved examples for this app/action or unknown project."
        return result
    x = _features(model, project, chosen)
    p = _distributions(model, project, chosen, x)["model"]
    result["quiet_p"] = round(p[QUIET], 9)
    for key in sorted(model["labels"], key=lambda k: (-p[k], k))[:5]:
        next_app, next_action = key.split("\0")
        result["steps"].append(dict(app=next_app, action=next_action, p=round(p[key], 9)))
    result["other_p"] = round(max(0, 1-result["quiet_p"]-sum(r["p"] for r in result["steps"])), 9)
    return result
