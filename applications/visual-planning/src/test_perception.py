"""Offline checks for the camera, temporal encoder and protected score."""
import base64
import io
import itertools
import json
from pathlib import Path
import sys
import unittest

import numpy as np
from PIL import Image

if __package__:
    from . import perception as p
else:
    import perception as p


class PerceptionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.frames, cls.box, cls.truth = p.demo(return_truth=True)

    def test_exact_score_all_six_horizons(self):
        rng = np.random.default_rng(812)
        anchor = rng.normal(size=300)
        q = p.ProtectedTemplate(anchor)
        x = rng.normal(size=(56, 300))
        x[0] *= 0
        state, result = q.project(x)
        self.assertEqual(state.shape, (56, 32))
        self.assertEqual(result.shape, (56, 7))
        self.assertLessEqual(q.required, 7)
        _, m, _, _ = p._models()
        z = (np.sqrt(300)*p._unit(x)-m["mean"]) @ m["encoder"]
        s = np.linalg.solve(m["encoder"], p._unit(anchor)/np.sqrt(300))
        for j in range(7):
            expected = z @ s
            if j == 0:
                expected += m["mean"] @ p._unit(anchor)/np.sqrt(300)
            np.testing.assert_allclose(result[:, j], expected, atol=1.e-10)
            z *= m["gain"]
        np.testing.assert_allclose(result[:, 0], p._unit(x) @ p._unit(anchor), atol=1.e-10)

    def test_simulated_camera_plans(self):
        # Enumerate all 125 commands independently, including a field boundary.
        _, _, _, shifts = p._models()
        t, v = np.array([9., 8.]), np.array([-2., 3.])
        c, size, dims = np.array([6., 9.]), np.array([16., 18.]), np.array([44, 48])
        winner, choices = p._plan(shifts, 3, t, v, c, size, dims)
        expected = dict.fromkeys(p._NAMES, float("inf"))
        for plan in itertools.product(range(5), repeat=3):
            pos = c.copy()
            loss = 0.
            for j, move in enumerate(plan):
                pos = np.clip(pos+p._PHYSICAL[move] * size/16, 0, dims-1)
                loss += .84**j*(np.square((t+(j+1)*v-pos)/size).sum()+.009*(move != 2))
            key = p._NAMES[plan[0]]
            expected[key] = min(loss, expected[key])
        self.assertEqual(p._NAMES[winner], min(expected, key=expected.get))
        for alt in choices:
            self.assertAlmostEqual(alt["cost"], expected[alt["action"]], places=5)

    def test_feedback_without_truth(self):
        # Labels were not passed to the tracker. Score the camera afterwards.
        results = {mode:p.run(self.frames, self.box, policy=mode) for mode in p._POLICIES}
        actual = np.asarray(self.truth)
        centers = actual[:, :2]+(actual[:, 2:]-1)/2
        def centered(r):
            positions = np.array([row["camera"] for row in r["trace"]])
            return (np.abs(positions-centers) <= actual[:, 2:]/2).all(1)[1:].mean()
        hybrid = results["hybrid"]
        self.assertGreater(centered(hybrid), centered(results["fixed"]))
        track = np.array([row["box"] for row in hybrid["trace"]])
        err = np.linalg.norm(track[:, :2]+(track[:, 2:]-1)/2-centers, axis=1)
        self.assertLess(err.mean(), 2.)
        self.assertTrue(all(row["action"] == "hold" for row in results["fixed"]["trace"][1:]))
        for result in results.values():
            self.assertEqual(result["summary"]["actions"], len(self.frames)-1)
            self.assertLess(result["retention"]["max_score_error"], 1.e-10)
            self.assertNotIn("data:image", json.dumps(result, allow_nan=False))
            for prev, step in zip(result["trace"], result["trace"][1:]):
                self.assertEqual(prev["next_action"], step["action"])
                self.assertEqual(len(step["alternatives"]), 5)

    def test_online_and_batch_are_causal(self):
        cutoff = 7
        full = p.run(iter(self.frames), self.box)
        tracker = p.VisualTracker(Image.fromarray(self.frames[0]), self.box)
        for frame in self.frames[1:cutoff]:
            step = tracker.observe(Image.fromarray(frame))
            step["box"][0] = -100
        self.assertEqual(full["trace"][:cutoff], tracker.result()["trace"])
        before = tracker.result()
        with self.assertRaises(ValueError):
            tracker.observe(self.frames[cutoff][:-1])
        self.assertEqual(before, tracker.result())
        first = p.run(self.frames[:1], self.box, horizon=6)
        self.assertEqual(first["summary"]["plans_per_decision"], 15625)
        self.assertIsNone(first["summary"]["estimated_centered_fraction"])

    def test_blank_view_holds_and_recovers(self):
        tracker = p.VisualTracker(self.frames[0], self.box)
        blank = np.full_like(self.frames[0], [22, 60, 90])
        lost = tracker.observe(blank)
        self.assertEqual(lost["state"], "lost")
        self.assertEqual(lost["next_action"], "hold")
        self.assertFalse(lost["estimated_centered"])
        self.assertEqual(tracker.observe(self.frames[2])["state"], "locked")

    def test_local_snapshot_is_opt_in(self):
        before = self.frames[0].copy()
        tracker = p.VisualTracker(before, self.box)
        png = p.snapshot(before, tracker.result()["trace"][0])
        self.assertTrue(png.startswith("data:image/png;base64,"))
        with Image.open(io.BytesIO(base64.b64decode(png.split(",")[1]))) as im:
            self.assertEqual(im.size, (self.frames.shape[2],self.frames.shape[1]))
        np.testing.assert_array_equal(before, self.frames[0])

    def test_reject_malformed_input(self):
        for b in ([], [1,2], [-1,0,20,30], [1,0,12,500], [1,2,3,np.nan], [0,0,2,3]):
            with self.assertRaises(ValueError):
                p.VisualTracker(self.frames[0], b)
        for bad in ([], ["image.png"], [np.zeros((20,20,3), "f")],
                    [np.full_like(self.frames[0], 80)], [np.full_like(self.frames[0], [9,11,145])]):
            with self.assertRaises(ValueError):
                p.run(bad, self.box)
        for opts in ({"horizon":0}, {"horizon":True}, {"horizon":7}, {"policy":"unknown"}):
            with self.assertRaises(ValueError):
                p.run(self.frames, self.box, **opts)


def score_public(root):
    """Optional external evaluation on the exact experiment 05 excerpts.

    python test_perception.py --evaluate-clips ../real5/data2

    Uses only local public benchmark copies. Each window gets a fresh start.
    The tracker sees one supplied box, then only the image sequence.
    """
    specs = {
        "Car4":(100,6), "Crossing":(120,1), "Girl":(120,4), "Surfer":(120,1),
        "Basketball":(80,4), "Bolt":(80,4), "DragonBaby":(80,1)
    }
    results = {}
    for clip,(count,stride) in specs.items():
        folder = Path(root)/clip
        raw = (folder/"groundtruth_rect.txt").read_text()
        labels = np.loadtxt(raw.splitlines(), delimiter="," if "," in raw else None)
        labels[:,:2] -= 1
        images = {int(j.stem):j for j in (folder/"img").glob("*.jpg")}
        scores = []
        for start in range(0,count,20):
            indices = np.arange(start,start+20)*stride
            def read():
                for i in indices:
                    with Image.open(images[i+1]) as im:
                        yield im.convert("RGB")
            initial = labels[indices[0]].copy()
            result = p.run(read(), initial)
            truth = labels[indices[1:]]
            centers = truth[:,:2] + (truth[:,2:]-1)/2
            camera = np.array([s["camera"] for s in result["trace"]])
            controlled = (np.abs(camera[1:]-centers) <= initial[2:]/2).all(1).sum()
            fixed = (np.abs(camera[:1]-centers) <= initial[2:]/2).all(1).sum()
            scores.append([int(controlled),int(fixed),len(truth),
                           result["summary"]["uncertain_frames"]])
        results[clip] = dict(first=scores[0], total=np.sum(scores, axis=0).tolist())
    return {"columns":["centered","fixed","moves","uncertain"],"videos":results}


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--evaluate-clips":
        print(json.dumps(score_public(sys.argv[2]), indent=2))
    else:
        unittest.main()
