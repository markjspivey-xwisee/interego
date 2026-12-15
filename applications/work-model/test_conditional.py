"""Synthetic offline checks for the action-conditioned transition learner."""
from datetime import datetime, timedelta, timezone
import json
import unittest

if __package__:
    from . import conditional as c
else:
    import conditional as c


def event(minute, project="P", app="Code", action="Commit"):
    t = datetime(2026, 11, 1, tzinfo=timezone.utc) + timedelta(minutes=minute)
    return dict(ts=t.isoformat(), project=project, app=app, action=action,
                id="sensitive-identifier", outcome="not-a-target")


class ConditionalTest(unittest.TestCase):
    def test_sparse_no_elapsed_clock_or_unknown_action(self):
        empty = c.build([])
        self.assertIsNone(empty["metrics"]["model"]["accuracy"])
        one = c.build([event(0)])
        self.assertEqual(one["metrics"]["pending"], 1)
        self.assertEqual(one["metrics"]["scored"], 0)
        for project, app, action in (("P", "Code", "Commit"), ("P", "Code", "Test"),
                                     ("Missing", "Code", "Commit")):
            r = c.predict(one["model"], project, app, action)
            self.assertEqual(r["steps"], [])
            self.assertIsNone(r["quiet_p"])
            self.assertEqual(r["support"], 0)
        with self.assertRaises(ValueError):
            c.predict({}, "P", "Code", "Commit")

    def test_inclusive_quiet_boundary_and_source_watermark(self):
        early = c.build([event(0), event(1439)])
        self.assertEqual(early["metrics"]["quiet"], 0)
        self.assertEqual(early["metrics"]["repeat"]["accuracy"], 1)
        for other in ("P", "Q"):
            after = c.build([event(0), event(1440, other)])
            self.assertEqual(after["metrics"]["quiet"], 1)
            self.assertEqual(after["metrics"]["repeat"]["accuracy"], 0)
            self.assertEqual(after["metrics"]["repeat"]["quiet_brier"], 1)
            self.assertEqual(after["metrics"]["pending"], 1)
            self.assertTrue(c.predict(after["model"], "P", "Code", "Commit")["low_support"])
        short = c.build([event(0), event(1439, "Q")])
        self.assertEqual(short["metrics"]["scored"], 0)
        self.assertEqual(short["metrics"]["pending"], 2)

    def test_stored_predictions_precede_outcome_availability(self):
        # B acts before A resolves. Its score must be the forecast made before
        # A's label, even though the label is known at B's eventual scoring time.
        first = c.build([event(0, "A"), event(2, "A", "Host", "Deploy")])
        pair = c.build([event(0, "A"), event(1, "B"),
                        event(2, "A", "Host", "Deploy"), event(3, "B", "Host", "Deploy")])
        for arm in c.ARMS:
            self.assertEqual(first["metrics"][arm]["brier"], pair["metrics"][arm]["brier"])
        self.assertAlmostEqual(pair["metrics"]["model"]["brier"], 2/3)
        self.assertEqual(pair["metrics"]["model"]["n"], 2)
        self.assertEqual(pair["metrics"]["model"]["accuracy"], 0)

    def test_tied_project_actions_do_not_create_order(self):
        rows = [event(0), event(0), event(3, app="Host", action="Deploy"),
                event(3, app="Docs", action="Publish"), event(10), event(15)]
        result = c.build(rows)
        self.assertEqual(result, c.build(reversed(rows)))
        m = result["metrics"]
        self.assertEqual(m["anchors"], 3)
        self.assertEqual(m["ignored_anchors"], 1)
        self.assertEqual(m["ambiguous"], 1)
        self.assertEqual(m["pending"], 1)
        self.assertEqual(m["scored"], 1)
        self.assertEqual(m["repeat"]["accuracy"], 1)

    def test_simultaneous_other_projects_do_not_enter_label_set(self):
        rows = [event(0, "P"), event(0, "Q", "Docs", "Publish"),
                event(10, "P", "Host", "Deploy"), event(10, "Q", "Host", "Deploy")]
        report = c.build(rows)
        # Both first forecasts have only three classes (chosen, quiet, unseen).
        self.assertAlmostEqual(report["metrics"]["frequency"]["brier"], 2/3)
        self.assertAlmostEqual(report["metrics"]["model"]["quiet_brier"], 1/9)

    def test_action_and_project_support_and_latent_update(self):
        seq = [("Code", "Commit"), ("Host", "Deploy"), ("Docs", "Publish")]
        events = [event(i, "P", *seq[i%3]) for i in range(90)] + [event(90, "Q", "Docs", "Edit")]
        r = c.build(events)
        encoded = json.dumps(r, allow_nan=False)
        self.assertNotIn("sensitive-identifier", encoded)
        self.assertNotIn("not-a-target", encoded)
        m = json.loads(encoded)["model"]
        self.assertTrue(any(v != 0 for v in c.d._matrix(m)))
        self.assertGreater(r["metrics"]["model"]["accuracy"], 0.85)
        self.assertLess(r["metrics"]["model"]["brier"], r["metrics"]["frequency"]["brier"])
        for i, (app, act) in enumerate(seq):
            step = c.predict(m, "P", app, act)
            top = step["steps"][0]
            self.assertEqual((top["app"], top["action"]), seq[(i+1)%3])
            self.assertFalse(step["low_support"])
            self.assertAlmostEqual(step["quiet_p"]+sum(s["p"] for s in step["steps"])+step["other_p"], 1)
        transfer = c.predict(m, "Q", "Code", "Commit")
        self.assertEqual((transfer["support"], transfer["pooled_support"]), (0, 30))
        self.assertTrue(transfer["low_support"])
        self.assertEqual(c.predict(m, "Unseen", "Code", "Commit")["steps"], [])


if __name__ == "__main__":
    unittest.main()
