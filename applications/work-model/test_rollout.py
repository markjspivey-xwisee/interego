"""Deterministic tests for empirical multi-step workflow retrieval."""
from datetime import datetime, timedelta, timezone
import json
import unittest

if __package__:
    from .rollout import explore
else:
    from rollout import explore


def event(minutes, app, action, project="P"):
    when = datetime(2026, 12, 2, 0, 0, tzinfo=timezone.utc) + timedelta(minutes=minutes)
    return dict(ts=when.isoformat(), app=app, action=action, project=project,
                id="opaque-private-id", payload="do not retain")


class RolloutTest(unittest.TestCase):
    def test_empirical_path_and_first_switch(self):
        events = [
            event(0, "Code", "Commit"),
            event(0, "Code", "Commit"),  # duplicate timestamp and category
            event(2, "Other", "Publish", "different"),
            event(3, "Code", "Test"),
            event(7, "Host", "Deploy"),
            event(16, "Docs", "Publish"),
            event(24, "Code", "Commit"),
            event(35, "Code", "Test"),
            event(36, "Docs", "Edit"),
            event(50, "Host", "Report"),
        ]
        result = explore(events, "P", "Code", "Commit")
        self.assertEqual(result["anchors"], 2)
        self.assertEqual(result["next"]["rows"],
                         [dict(app="Code", action="Test", n=2, p=1, median_minutes=7)])
        self.assertEqual(result["cross_app"]["observed"], 2)
        self.assertEqual(result["cross_app"]["median_minutes"], 9.5)
        self.assertEqual(result["support"], {"2": 2, "3": 2})
        paths = {tuple(s["action"] for s in r["steps"]): (r["p"], r["median_minutes"])
                 for r in result["paths"]}
        self.assertEqual(paths, {
            ("Test", "Deploy"): (0.5, 7), ("Test", "Deploy", "Publish"): (0.5, 16),
            ("Test", "Edit"): (0.5, 12), ("Test", "Edit", "Report"): (0.5, 26)})
        self.assertEqual(explore(reversed(events), "P", "Code", "Commit"), result)
        raw = json.dumps(result, allow_nan=False)
        for forbidden in ("opaque-private-id", "do not retain", "different"):
            self.assertNotIn(forbidden, raw)

    def test_cutoff_partial_followup_and_cross_project_gap(self):
        events = [
            event(0, "Code", "Commit"),
            event(120, "Host", "Deploy", "different"),
            event(1440, "Code", "Test"),
            event(1441, "Docs", "Publish"),
            event(1600, "Code", "Commit"),
        ]
        report = explore(events, "P", action="Commit")
        self.assertEqual(report["next"]["observed"], 1)
        self.assertEqual(report["next"]["median_minutes"], 1440)
        self.assertEqual(report["next"]["censored"], 1)
        self.assertEqual(report["cross_app"]["no_match"], 1)
        self.assertEqual(report["cross_app"]["censored"], 1)
        self.assertEqual(report["paths"], [])
        self.assertEqual(explore(events, "P", app="Code")["anchors"], 3)
        self.assertEqual(explore(events, "unknown")["options"], [])

    def test_competing_timestamps_do_not_imply_sequence(self):
        rows = [
            event(0, "Code", "Commit"), event(0, "Host", "Earlier"),
            event(5, "Docs", "Publish"), event(5, "Code", "Test"),
            event(12, "Code", "Other"), event(13, "Host", "Release"),
        ]
        report = explore(rows, "P", "Code", "Commit")
        self.assertEqual(report["next"]["uncertain"], 1)
        self.assertEqual(report["next"]["observed"], 0)
        self.assertEqual(report["cross_app"]["rows"][0]["action"], "Publish")
        self.assertEqual(report["paths"], [])
        rows.append(event(5, "Host", "Deploy"))
        self.assertEqual(explore(rows, "P", "Code", "Commit")["cross_app"]["uncertain"], 1)
        self.assertEqual(explore(rows, "P", "Code", "Commit")["cross_app"]["rows"], [])

    def test_absence_and_accounting(self):
        empty = explore([], "P")
        self.assertEqual(empty["anchors"], 0)
        self.assertIsNone(empty["next"]["median_minutes"])
        self.assertEqual(empty["support"], {"2": 0, "3": 0})
        events = [event(0, "A", "Act"), event(2, "A", "Act"), event(2, "A", "Vote"),
                  event(3, "B", "Read"), event(4, "A", "Act"), event(3000, "A", "Act")]
        result = explore(events, "P")
        for field in ("next", "cross_app"):
            self.assertEqual(result["anchors"],
                             sum(result[field][k] for k in ("observed", "no_match", "uncertain", "censored")))
        self.assertEqual(explore(events, "P", action="unknown")["anchors"], 0)
        with self.assertRaises(ValueError):
            explore(events, None)


if __name__ == "__main__":
    unittest.main()
