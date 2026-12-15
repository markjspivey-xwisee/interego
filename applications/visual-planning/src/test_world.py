"""Run with python -m unittest test_world from the application directory."""
import base64
from collections import Counter
import io
import itertools
import json
import math
import sys
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

if __package__:
    from . import world
else:
    import world


class WorldTest(unittest.TestCase):
    def test_replay_and_exhaustive_oracle(self):
        result = world.solve(13, "base", horizon=6)
        json.dumps(result, allow_nan=False)
        self.assertEqual(result["status"], "completed")
        self.assertEqual(len(result["frames"]), 15)
        self.assertEqual(len(result["steps"]), 6)
        scene = world._Scene(13, "base")
        for a in result["history"]:
            scene.move(a)
        goal = scene.reveal()
        self.assertEqual(result["goal_frame"], world._png(goal))
        goal_xy = world._sim.position(scene.goal)
        # Independent flat enumeration, instead of recursive branching.
        commands = np.array(list(itertools.product(range(4), repeat=6)))
        x = np.repeat(scene.state, len(commands), axis=0)
        for a in commands.T:
            x = world._sim.step(x, a)
        costs = np.linalg.norm(world._sim.position(x)-goal_xy, axis=1)
        m = result["metrics"]
        self.assertAlmostEqual(m["optimal_distance"], costs.min())
        self.assertAlmostEqual(m["baseline_distance"], costs[np.where(
            (commands == result["open_loop"]).all(1))[0][0]])
        self.assertGreater(m["changed"], 0)
        self.assertLess(m["final_distance"], m["baseline_distance"])
        self.assertTrue(m["optimal"])
        for i, event in enumerate(result["steps"]):
            self.assertEqual(event["frame"], 9+i)
            self.assertEqual(event["kind"], "execute")
            self.assertEqual(len(event["plan"]), 6-i)
            self.assertEqual(len(event["alternatives"]), 4)
            best = min(event["alternatives"], key=lambda t:t["score"])
            self.assertEqual(event["action"], best["action"])
            self.assertEqual(event["plan"], best["plan"])
            image = scene.move(event["action"])
            encoded = result["frames"][event["frame"]].split(",")[1]
            decoded = np.asarray(Image.open(io.BytesIO(base64.b64decode(encoded))))
            np.testing.assert_array_equal(image, decoded)
        self.assertAlmostEqual(float(np.linalg.norm(world._sim.position(scene.state)-goal_xy)),
                               m["final_distance"])

    def test_ambiguous_probe_and_abstention(self):
        # The two environments have the same first 9 frames and commands.
        # With no probe, neither policy can know which object will respond.
        with patch.object(world._Scene, "reveal", side_effect=AssertionError("Goal seen too early")):
            mirror = world.solve(17, "mirror", probe_budget=4)
            no_probe = world.solve(17, "ambiguous", probe_budget=0)
        for r in [mirror, no_probe]:
            self.assertEqual(r["status"], "abstained")
            self.assertIsNone(r["goal_frame"])
            self.assertIsNone(r["metrics"]["final_distance"])
            self.assertEqual(r["metrics"]["actions"], 0)
            json.dumps(r, allow_nan=False)
        self.assertEqual(mirror["frames"][:9], no_probe["frames"])
        self.assertEqual(mirror["metrics"]["probes"], 4)
        ambiguous = world.solve(17, "ambiguous")
        self.assertEqual(ambiguous["status"], "completed")
        self.assertEqual(ambiguous["frames"][:9], mirror["frames"][:9])
        self.assertGreaterEqual(ambiguous["metrics"]["probes"], 2)
        self.assertEqual(ambiguous["steps"][0]["kind"], "probe")

    def test_no_future_position_access(self):
        # Make hidden outputs useless before scoring. State is still required
        # to draw the next frame, but the learner cannot use the position API.
        audit = world._Scene.audit
        score_only = False
        original = world._sim.position
        def guarded(x):
            if not score_only:
                raise AssertionError("Policy requested simulator coordinates")
            return original(x)
        def scoring(scene,*args):
            nonlocal score_only
            score_only = True
            return audit(scene,*args)
        with patch.object(world._sim, "position", guarded), \
                patch.object(world._sim, "centers", side_effect=AssertionError("Hidden label access")), \
                patch.object(world._Scene, "audit", scoring):
            result = world.solve(16, "ambiguous", frames=False)
        self.assertEqual(result["status"], "completed")
        self.assertTrue(score_only)
        self.assertEqual(result["frames"], [])

    def test_real_memory_effect(self):
        first = world.solve(42, "clutter", frames=False)
        second = world.solve(42, "clutter", memory=first["memory"], frames=False)
        self.assertEqual(first["memory"]["samples"], 6)
        self.assertEqual(second["memory"]["samples"], 12)
        self.assertGreater(second["metrics"]["risk_penalty"], first["metrics"]["risk_penalty"])
        self.assertNotEqual(first["commands"], second["commands"])
        self.assertEqual(first["actor"], second["actor"])
        self.assertEqual(first["goal"], second["goal"])
        self.assertEqual(second, world.solve(42, "clutter", memory=first["memory"], frames=False))

    def test_failure_kept_in_record(self):
        # No guarantee that feedback always improves the baseline.
        x = world.solve(29, "base", frames=False)
        self.assertGreater(x["metrics"]["final_distance"], x["metrics"]["baseline_distance"])
        self.assertFalse(x["metrics"]["optimal"])

    def test_variants_and_bounds(self):
        for kind in world.VARIANTS:
            r = world.solve(17, kind, horizon=1, frames=False)
            self.assertLessEqual(r["metrics"]["actions"], 1)
            self.assertLessEqual(r["metrics"]["probes"], 4)
            self.assertTrue(math.isfinite(r["metrics"]["confidence"]))
            json.dumps(r, allow_nan=False)
        for kw in (dict(seed=-1), dict(seed=2**32), dict(seed=True),
                   dict(seed=1.3), dict(horizon=0), dict(horizon=7),
                   dict(probe_budget=-1), dict(probe_budget=5), dict(variant="live"),
                   dict(frames=1)):
            with self.assertRaises(ValueError):
                world.solve(**kw)
        for bad in (None, [], {"mean_error_px":float("nan"),"samples":1},
                    {"samples":"not numeric","mean_error_px":1},
                    {"samples":1,"mean_error_px":-1},
                    {"samples":9999,"mean_error_px":1}):
            self.assertEqual(world._prior(bad),(0,0.))


def sweep():
    """Repeat paired six-move smoke tests, with labels exposed only after solve."""
    total=Counter()
    print("Seeds 1000 through 1063. Pairing by seed across variants.")
    for variant in world.VARIANTS:
        counts=Counter()
        for seed in range(1000,1064):
            r=world.solve(seed,variant,frames=False)
            json.dumps(r,allow_nan=False)
            m=r["metrics"]
            counts[r["status"]]+=1
            counts["probed"]+=int(m["probes"]>0)
            if r["status"]=="completed":
                counts["optimal"]+=int(m["optimal"])
                delta=m["final_distance"]-m["baseline_distance"]
                counts["better" if delta < -1.e-5 else "worse" if delta > 1.e-5 else "tied"]+=1
                scene=world._Scene(seed,variant)
                for cmd in r["history"]+[s["action"] for s in r["steps"] if s["kind"]=="probe"]:
                    scene.move(cmd)
                truth=world._sim.centers(scene.state)[0,0]
                counts["actor_within_1.5_px"]+=int(world._norm(truth-r["actor"])<1.5)
        print(variant,dict(counts),flush=True)
        total.update(counts)
    print("All",dict(total))


if __name__=="__main__":
    if sys.argv[1:]==["--sweep"]:
        sweep()
    else:
        unittest.main()
