"""Action-conditioned retrieval from sparse work events, without simulation.

Each path is a contiguous observed subsequence in the requested project after
the selected anchor. We do not splice together independently likely steps.
"""
from collections import Counter, defaultdict
from statistics import median

if __package__:
    from .dynamics import _instant
else:
    from dynamics import _instant


MINUTE = 60 * 1_000_000
WINDOW = 24 * 60 * MINUTE


def _check(label):
    if not isinstance(label, str) or not label.strip() or len(label) > 128 or "\0" in label:
        raise ValueError("Expected a work category")


def _step(key):
    return dict(app=key[0], action=key[1])


def _minutes(gaps):
    return round(median(gaps) / MINUTE, 3) if gaps else None


def _rank(gaps, count, limit):
    if not count:
        return []
    rows = sorted(gaps.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    return [(k, dict(n=len(v), p=round(len(v)/count, 8), median_minutes=_minutes(v)))
            for k, v in rows[:limit]]


def _summary(values, missing):
    spans = [span for gaps in values.values() for span in gaps]
    return dict(observed=len(spans), uncertain=missing["uncertain"],
                censored=missing["censored"], no_match=missing["no_match"],
                median_minutes=_minutes(spans),
                rows=[{**_step(k), **summary} for k, summary in _rank(values, len(spans), 12)])


def _next_switch(groups):
    """First later time containing another app, skipping same-app bursts."""
    lookup = {}
    for i in range(len(groups)-1, -1, -1):
        after = i + 1
        for app in {a for a, _ in groups[i]}:
            if after < len(groups) and all(a == app for a, _ in groups[after]):
                lookup[(i, app)] = lookup[(after, app)]
            else:
                lookup[(i, app)] = after
    return lookup


def explore(events, project, app=None, action=None):
    """Observed next action, app switch and paths within 24h of an anchor.

    All matches stay inside one project. Each unique (time, app, action)
    counts once in that project. Other projects set only the stream endpoint
    used to identify partial follow-up. An earlier match that is ambiguous
    stops that query. It is never replaced by a later, clearer observation.
    """
    _check(project)
    for value in (app, action):
        if value is not None:
            _check(value)
    timeline = defaultdict(set)
    latest = None
    for row in events:
        stamp = _instant(row["ts"])
        latest = stamp if latest is None else max(latest, stamp)
        if row["project"] == project:
            _check(row["app"])
            _check(row["action"])
            timeline[stamp].add((row["app"], row["action"]))
    times = sorted(timeline)
    groups = [timeline[t] for t in times]
    options = Counter(pair for group in groups for pair in group)
    choices = [{**_step(key), "n": n}
               for key, n in sorted(options.items(), key=lambda v: (-v[1], v[0]))]
    switches = _next_switch(groups)
    next_steps, switched = defaultdict(list), defaultdict(list)
    next_missed, switch_missed = Counter(), Counter()
    paths = {2: defaultdict(list), 3: defaultdict(list)}
    anchors = 0
    for i, start in enumerate(times):
        for source, verb in sorted(groups[i]):
            if (app is not None and app != source) or (action is not None and action != verb):
                continue
            anchors += 1
            for j, samples, missing, other in (
                (i+1, next_steps, next_missed, False),
                (switches[(i, source)], switched, switch_missed, True),
            ):
                if j >= len(times) or times[j]-start > WINDOW:
                    reason = "censored" if latest-start < WINDOW else "no_match"
                    missing[reason] += 1
                    continue
                pairs = {pair for pair in groups[j] if not other or pair[0] != source}
                if len(pairs) != 1:
                    missing["uncertain"] += 1
                    continue
                samples[next(iter(pairs))].append(times[j]-start)

            trace = []
            for j in range(i+1, min(i+4, len(times))):
                if times[j]-start > WINDOW or len(groups[j]) != 1:
                    break
                trace.append(next(iter(groups[j])))
                if len(trace) >= 2:
                    paths[len(trace)][tuple(trace)].append(times[j]-start)

    examples, support = [], {}
    for depth, values in paths.items():
        count = sum(len(spans) for spans in values.values())
        support[str(depth)] = count
        for steps, summary in _rank(values, count, 5):
            examples.append(dict(steps=[_step(k) for k in steps], **summary))
    return dict(project=project, app=app, action=action, window_hours=24,
                anchors=anchors, options=choices, next=_summary(next_steps, next_missed),
                cross_app=_summary(switched, switch_missed),
                paths=examples, support=support,
                limits=("Recorded associations only. Each time, app and action counts once per project. "
                        "Fractions use unambiguous matches of the same type or path length. "
                        "Gaps start at the anchor. Competing simultaneous matches are uncertain. "
                        "No match means none recorded within 24 hours. Censored means the stream "
                        "ended earlier. Missing records cannot establish inactivity or causation."))
