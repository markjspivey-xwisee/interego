"""Offline regression tests for causality, forecasting and replay."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
import math
import unittest

if __package__:
    from . import dynamics as d
else:
    import dynamics as d


def row(i, group=None, outcome=None):
    ts = datetime(2026, 11, 1, tzinfo=timezone.utc) + timedelta(minutes=i if group is None else group)
    event = {"id": f"secret-identity-{i}", "ts": ts.isoformat(),
             "app": ("Code", "Design", "Deploy")[i%3],
             "project": ("One", "Two", "Three")[i%3],
             "action": ("commit", "edit", "release")[i%3]}
    if outcome is not None:
        event["outcome"] = outcome
    return event


class DynamicsTest(unittest.TestCase):
    def test_empty_and_sparse(self):
        r = d.train([])
        self.assertIsNone(r["prediction"]["step"])
        self.assertEqual(r["prediction"]["project"], [])
        self.assertEqual(r["metrics"]["events"], 0)
        self.assertIsNone(r["metrics"]["action"]["latent"]["accuracy"])
        single = d.train([row(0)])
        self.assertEqual(single["metrics"]["scored"], 0)
        self.assertEqual(single["prediction"]["app"][0]["label"], "Code")
        self.assertEqual(single["prediction"]["outcome"], [])
        self.assertEqual(single["conditional"], [])
        self.assertEqual(d.forecast(single["model"], "One", "Code", "commit"),
                         dict(n=0, outcomes=[]))

    def test_new_label_is_not_known_at_prediction_time(self):
        result = d.train([row(0), row(1)])
        # Each arm saw exactly one project at prediction time. P(known) is
        # 0.75 under half-count smoothing of the known and unknown classes.
        f = result["metrics"]["project"]["frequency"]
        self.assertEqual(f["n"], 1)
        self.assertEqual(f["accuracy"], 0.0)
        self.assertEqual(f["ece"], 0.75)
        self.assertAlmostEqual(f["log_loss"], -math.log(0.25))
        self.assertAlmostEqual(f["brier"], 2*0.75**2)
        for field in d.FIELDS:
            for arm in d.REPORT:
                self.assertEqual(result["metrics"][field][arm]["accuracy"], 0)

    def test_batches_are_scored_against_frozen_prefix(self):
        first = [row(0), row(3, group=0)]
        second = [row(1), row(4, group=1), row(7, group=1)]
        result = d.train(first + second)
        self.assertEqual(result["metrics"]["scored"], 3)
        for field in d.FIELDS:
            for arm in d.REPORT:
                self.assertEqual(result["metrics"][field][arm]["accuracy"], 0)
        self.assertEqual(result, d.train(reversed(first+second)))
        for i, e in enumerate(first+second):
            e["id"] = str(90-i)
            e["ts"] = datetime.fromisoformat(e["ts"]).astimezone(
                timezone(timedelta(hours=-5))).isoformat()
        self.assertEqual(result, d.train(first + second))

    def test_resume_is_exact_and_preserves_original(self):
        events = [row(i, group=i//3, outcome=("ok" if i%2 else "retry") if i%4 else None)
                  for i in range(100)]
        prefix = d.train(events[:45])
        state = json.loads(json.dumps(prefix["model"], allow_nan=False))
        actual = d.update(state, events[45:])
        self.assertEqual(state, prefix["model"])
        self.assertEqual(actual, d.train(events))
        self.assertEqual(actual, d.update(actual["model"], []))
        with self.assertRaises(ValueError):
            d.update(prefix["model"], [events[42]])
        with self.assertRaises(ValueError):
            d.update(prefix["model"], [row(103, group=14)])

    def test_only_observed_labelled_actions_support_outcome_association(self):
        events = [row(i, outcome=("failure" if i%3==1 else "ok") if i%3!=2 else None)
                  for i in range(42)]
        observed = d.train(events)
        one = d.forecast(observed["model"], "Two", "Design", "edit")
        self.assertEqual(one["n"], 14)
        self.assertEqual(one["outcomes"][0]["label"], "failure")
        self.assertGreater(one["outcomes"][0]["p"], 0.85)
        for k in (("Three", "Deploy", "release"), ("One", "Code", "release")):
            self.assertEqual(d.forecast(observed["model"], *k)["outcomes"], [])
        self.assertEqual(observed["metrics"]["outcome"]["model"]["n"], 27)
        unlabelled = d.train([row(i) for i in range(42)])
        for field in d.FIELDS:
            self.assertEqual(observed["metrics"][field], unlabelled["metrics"][field])
            self.assertEqual(observed["prediction"][field], unlabelled["prediction"][field])
        self.assertEqual(observed["prediction"]["step"], unlabelled["prediction"]["step"])

    def test_learns_repeated_motif_without_ids_or_message_content(self):
        events = [dict(row(i), message="private note", url="sensitive-path") for i in range(90)]
        saved = deepcopy(events)
        result = d.train(events)
        self.assertEqual(events, saved)
        raw = json.dumps(result, allow_nan=False)
        for forbidden in ("private note", "sensitive-path", "secret-identity-"):
            self.assertNotIn(forbidden, raw)
        step = result["prediction"]["step"]
        self.assertEqual((step["project"], step["app"], step["action"]), ("One", "Code", "commit"))
        for field in d.FIELDS:
            comparison = result["metrics"][field]
            self.assertGreater(comparison["model"]["accuracy"], 0.80)
            self.assertGreater(comparison["latent"]["accuracy"], 0.80)
            self.assertLess(comparison["model"]["brier"], comparison["frequency"]["brier"])
            self.assertLess(comparison["model"]["log_loss"], comparison["repeat"]["log_loss"])
            self.assertTrue(any(abs(v)>0 for v in d._matrix(result["model"]["heads"][field])))

    def test_bounded_vocabulary_and_omitted_mass(self):
        result = d.train([dict(row(i), project="p"+str(i)) for i in range(110)])
        model, pred = result["model"], result["prediction"]
        self.assertLessEqual(len(model["steps"]), d.STEP_LIMIT)
        self.assertEqual(len(model["heads"]["project"]["labels"]), 1 + d.LIMIT)
        self.assertEqual(len(pred["project"]), 5)
        for field in d.FIELDS:
            self.assertAlmostEqual(sum(v["p"] for v in pred[field]) + pred["other"][field], 1)
            for arm in d.REPORT:
                s = result["metrics"][field][arm]
                self.assertTrue(0 <= s["ece"] <= 1 and 0 <= s["brier"] <= 2)
                self.assertEqual(s["n"], 109)
        self.assertGreater(pred["other"]["project"], 0)

    def test_bad_data_fails_closed(self):
        for bad in ([row(2),row(2)], [dict(row(1), ts="2026-11-01")],
                    [dict(row(2), project="")], [dict(row(3), outcome={})],
                    [dict(row(4), app="test\0invalid")], [dict(row(8), id=None)]):
            with self.assertRaises(ValueError):
                d.train(bad)
        with self.assertRaises(ValueError):
            d.update({"version": "unknown"}, [])


if __name__ == "__main__":
    unittest.main()
