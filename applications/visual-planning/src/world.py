"""A bounded command-and-image task with a frozen object-space JEPA.

The simulator is the only actuator. The policy receives observations, its
previous actions, and a goal image after identifying the actor. No sensor or
device interfaces are exposed. The oracle only scores committed action logs.
"""
import base64
import importlib.util
import io
import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent / "vendor" / "discovery"
VARIANTS = ("base", "clutter", "shape", "twin", "ambiguous", "mirror")
HISTORY = 8


def _isolated(stem):
    spec = importlib.util.spec_from_file_location("_hybrid_discovery_" + stem, ROOT / (stem + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _weights(name):
    with np.load(ROOT / "runs" / "601" / (name + ".npz"), allow_pickle=False) as data:
        return {key: data[key] for key in data.files}


_sim = _isolated("world")
_vision = _isolated("vision")
_id = _isolated("identify")
_dyn = _isolated("dynamics")
_visual = _weights("vision")
_geometry = _weights("geometry")
_full = _weights("full")
_blind = _weights("blind")


def _xy(z):
    return [round(float(x), 5) for x in z] if np.isfinite(z).all() else None


def _png(image):
    with io.BytesIO() as f:
        Image.fromarray(image).save(f, "PNG")
        return "data:image/png;base64," + base64.b64encode(f.getvalue()).decode("ascii")


def _norm(x):
    return np.linalg.norm(x, axis=-1)


def _prior(memory):
    """Only a bounded residual statistic can influence future planning."""
    if not isinstance(memory, dict):
        return 0, 0.
    n, e = memory.get("samples"), memory.get("mean_error_px")
    if type(n) is not int or not 1 <= n <= 256:
        return 0, 0.
    if type(e) not in (int, float) or not 0 <= e <= 3:
        return 0, 0.
    return n, float(e)


class _Scene:
    """Synthetic teacher and evaluator. Hidden states never leave the class."""
    def __init__(self, seed, variant):
        rnd = np.random.SeedSequence(seed).spawn(4)
        self.variant = variant
        self.appearance = variant if variant in ("shape", "clutter") else "base"
        self.state = _sim.reset(np.random.default_rng(rnd[0]), 1, self.appearance)
        self.other = np.random.default_rng(rnd[1])
        self.goal_rng = np.random.default_rng(rnd[2])
        self.commands = np.random.default_rng(rnd[3]).permutation(HISTORY) % 4
        self.tick = 0

    def view(self):
        return _sim.render(self.state, self.appearance)[0]

    def move(self, cmd):
        before = self.state
        self.state = _sim.step(before, np.array([cmd]))
        if self.variant in ("twin", "ambiguous", "mirror"):
            mirror = self.variant == "mirror" or (
                self.variant == "ambiguous" and self.tick < HISTORY)
            alt = cmd if mirror else int(self.other.integers(4))
            clone = before.copy()
            clone[:, :2] = before[:, 2:4]
            self.state[:, 2:4] = _sim.step(clone, np.array([alt]))[:, :2]
        self.tick += 1
        return self.view()

    def reveal(self):
        self.start = self.state.copy()
        self.goal = _sim.goals(self.start, self.goal_rng)
        return _sim.render(self.goal, self.appearance)[0]

    def audit(self, original, blind, executed):
        """After action selection, exhaustively score equal-length plans.

        The moving distractor cannot interact with the controlled body.
        """
        def dist(x):
            return _norm(_sim.position(x) - _sim.position(self.goal))
        def score(plan):
            x = self.start
            for act in plan:
                x = _sim.step(x, np.array([act]))
            return float(dist(x)[0])
        last = float(dist(self.state)[0])
        if not math.isclose(last, score(executed), abs_tol=1.e-8):
            raise AssertionError("Logged commands and executed trajectory disagree")
        x = self.start
        for _ in executed:
            x = _sim.step(np.repeat(x, 4, axis=0), np.tile(np.arange(4), len(x)))
        optimum = float(dist(x).min())
        return dict(initial_distance=float(dist(self.start)[0]), final_distance=last,
                    baseline_distance=score(original[:len(executed)]),
                    blind_distance=score(blind[:len(executed)]),
                    optimal_distance=optimum, excess=max(0., last - optimum),
                    optimal=last <= optimum + 1.e-5)


def _tracks(slots, commands):
    """Assess competing command-consistent tracks before a goal is visible.

    Confidence measures residual separation and observation coverage.
    It is a diagnostic score, not an empirical probability. Require at least
    two observations that discriminate the best explanation from its rival.
    """
    seq = np.stack(slots)
    acts = np.asarray(commands, dtype=int)
    guess = _id.infer(_geometry, seq[None], acts[None])
    motion = guess["motion"][0]
    unit = float(_geometry["unit"])
    last = seq[-1]
    finite = np.isfinite(last[:, 0])
    # Independently find persistent features, even if selected by a bad fit.
    dist = _norm(seq[:, None] - last[None, :, None])
    stable = ((dist < .29 * unit).any(2).mean(0) >= .74) & finite
    fixed, mobile = last[stable], last[finite & ~stable]
    result = dict(fixed=fixed, mobile=mobile, motion=motion, confidence=0.,
                  valid=False, actor=None, reason="Insufficient moving evidence")
    if len(mobile) < 2 or not guess["valid"][0]:
        return result
    # Backwards, each candidate follows its own nearest-neighbour track.
    # Large jumps are invalid even if a later position matches perfectly.
    path = [mobile]
    for frame in seq[-2::-1]:
        pts = frame[np.isfinite(frame[:, 0])]
        if len(pts) == 0:
            return result
        nearest = _norm(path[-1][:, None] - pts[None]).argmin(1)
        path.append(pts[nearest])
    path = np.stack(path[::-1])
    cur, nxt = path[:-1], path[1:]
    n = len(mobile)
    pred = _dyn.predict(_full, cur.reshape(-1, 2), np.repeat(motion[acts], n, axis=0),
                        np.repeat(fixed[None], n * len(acts), axis=0)).reshape(cur.shape)
    errors = _norm(pred - nxt) / unit
    plausible = (errors < .45) & (_norm(nxt-cur) < 1.75 * unit)
    quality = np.mean(1. / (1. + (errors / .30) ** 2), 0)
    best = int(quality.argmax())
    # With mutually indistinguishable paths, the system cannot choose.
    wins = np.sum(plausible[:, best, None] & (errors > .68), axis=0)
    margin = int(np.delete(wins, best).min())
    coverage = float(plausible[:, best].mean())
    confidence = float(np.clip(coverage * min(1., margin / 3.), 0., 1.))
    result.update(confidence=confidence)
    if margin < 2:
        result["reason"] = "Multiple objects still explain the commands"
    elif coverage < .70:
        result["reason"] = "Insufficient agreement with predicted motion"
    elif _norm(mobile[best] - guess["actor"][0]) > .5 * unit:
        result["reason"] = "Track association disagrees with the command estimate"
    else:
        result.update(valid=True, actor=mobile[best], reason="Commands distinguish one track")
    return result


def _probe(estimate, commands):
    """Prefer a move expected to be visible for every candidate."""
    p, motion, fixed = (estimate[k] for k in ("mobile", "motion", "fixed"))
    scores = np.zeros(4)
    if len(p) and np.any(motion):
        pred = _dyn.predict(_full, np.repeat(p, 4, axis=0), np.tile(motion, (len(p), 1)),
                            np.repeat(fixed[None], 4 * len(p), axis=0)).reshape(len(p), 4, 2)
        scores = _norm(pred-p[:, None]).min(0)
    # Break ties in favor of under-sampled commands.
    scores -= .12 * np.bincount(commands, minlength=4)
    return int(scores.argmax())


def _plan(p, motion, fixed, goal, horizon, penalty, model):
    """Compare every prefix. Propagate only learned predictions."""
    pos = p[None]
    risk = np.zeros(1)
    first = None
    for _ in range(horizon):
        v = np.tile(motion, (len(pos), 1))
        before = np.repeat(pos, 4, axis=0)
        pos = _dyn.predict(model, before, v, np.repeat(fixed[None], len(v), axis=0))
        # Departure from an unobstructed step signals a trajectory sensitive
        # to contact. Use this as a prior risk proxy, not a collision oracle.
        risk = np.repeat(risk, 4) + _norm(pos-before-v)
        if first is None:
            first = pos.copy()
    dist = _norm(pos-goal)
    cost = dist + penalty * risk
    width = 4**(horizon-1)
    choices = []
    for cmd, offset in enumerate(cost.reshape(4, width).argmin(1)):
        idx = int(cmd * width + offset)
        plan = [int(a) for a in np.base_repr(idx, base=4).zfill(horizon)]
        choices.append(dict(action=cmd, plan=plan, predicted=_xy(first[cmd]),
                            endpoint=_xy(pos[idx]), score=float(cost[idx]),
                            distance_px=float(dist[idx]), risk_px=float(risk[idx])))
    return min(choices, key=lambda c:c["score"]), choices


def _observe(slots, fixed, predicted):
    """Match the next image while rejecting occlusion and near ties."""
    candidates = slots[np.isfinite(slots[:, 0])]
    if len(fixed):
        candidates = candidates[(_norm(candidates[:, None]-fixed) > .55*_geometry["unit"]).all(1)]
    if len(candidates) == 0:
        return None
    errors = _norm(candidates - predicted)
    order = errors.argsort()
    if errors[order[0]] > 1.60 * _geometry["unit"]:
        return None
    if len(order) > 1 and errors[order[1]]-errors[order[0]] < .33 * _geometry["unit"]:
        return None
    return candidates[order[0]]


def solve(seed=17, variant="base", horizon=6, memory=None, *, probe_budget=4, frames=True):
    """Use camera observations and action history to plan a synthetic task.

    The baseline is the original full-model plan executed without later
    observations. The blind baseline also removes the pair interaction
    pathway. Distances reported only after actions are in world units.
    """
    for key, x, lo, hi in (("seed",seed,0,2147483647),("horizon",horizon,1,6),
                           ("probe_budget",probe_budget,0,4)):
        if type(x) is not int or not lo <= x <= hi:
            raise ValueError(f"{key} must be an integer from {lo} through {hi}")
    if type(variant) is not str or variant not in VARIANTS:
        raise ValueError("Unknown simulator variant")
    if type(frames) is not bool:
        raise ValueError("frames must be a boolean")
    count, mean = _prior(memory)
    penalty = .02 + min(.28, .20 * mean)
    scene = _Scene(seed, variant)
    commands = [int(x) for x in scene.commands]
    images = [scene.view()]
    images.extend(scene.move(cmd) for cmd in commands)
    slots = list(_vision.decode(_visual, np.stack(images)))
    estimate = _tracks(slots, commands)
    steps = []
    metrics = dict(initial_distance=None, final_distance=None, baseline_distance=None,
                   blind_distance=None, optimal_distance=None, excess=None, optimal=None,
                   probes=0, actions=0, confidence=estimate["confidence"],
                   initial_confidence=estimate["confidence"], risk_penalty=penalty)
    result = dict(seed=seed, variant=variant, horizon=horizon, status="abstained",
                  reason="", metrics=metrics, steps=steps, history=commands.copy(),
                  frames=[], goal_frame=None, goal=None, actor=None,
                  memory=dict(samples=count, mean_error_px=mean))
    def finish(reason):
        result["reason"] = reason
        if frames:
            result["frames"] = [_png(im) for im in images]
        return result
    while not estimate["valid"] and metrics["probes"] < probe_budget:
        action = _probe(estimate, commands)
        reason = estimate["reason"]
        commands.append(action)
        images.append(scene.move(action))
        slots.append(_vision.decode(_visual, images[-1][None])[0])
        estimate = _tracks(slots, commands)
        metrics["probes"] += 1
        metrics["confidence"] = estimate["confidence"]
        steps.append(dict(kind="probe", action=action, frame=len(images)-1,
                          predicted=None, observed=_xy(estimate["actor"]) if estimate["valid"] else None,
                          confidence=estimate["confidence"], alternatives=[], plan=[action],
                          residual=None, reason=reason))
    if not estimate["valid"]:
        return finish(estimate["reason"])
    actor = estimate["actor"]
    motion, fixed = estimate["motion"], estimate["fixed"]
    result.update(actor=_xy(actor), motion=[_xy(v) for v in motion],
                  stationary=[_xy(v) for v in fixed])
    goal_image = scene.reveal()
    # Target image differs in only one position. Selection is already fixed.
    end = _vision.decode(_visual, goal_image[None])[0]
    end = end[np.isfinite(end[:,0])]
    rest = np.vstack([fixed,estimate["mobile"][_norm(estimate["mobile"]-actor)>.01]])
    if not len(rest) or not len(end):
        return finish("Cannot locate the target in the goal image")
    gap = _norm(end[:,None]-rest).min(1)
    if len(end) > 1 and np.partition(gap, -2)[-2] > .8 * _geometry["unit"]:
        return finish("Multiple goal locations remain plausible")
    goal = end[gap.argmax()]
    result["goal"] = _xy(goal)
    if frames:
        result["goal_frame"] = _png(goal_image)
    executed=[]
    original=None
    blind,_ = _plan(actor,motion,fixed,goal,horizon,penalty,_blind)
    prior_plan=None
    residuals=[]
    lost=False
    for k in range(horizon):
        chosen, alternatives = _plan(actor,motion,fixed,goal,horizon-k,penalty,_full)
        if original is None:
            original=chosen["plan"]
        reason="Compare all predicted trajectories"
        if prior_plan is not None:
            reason=("New observation changes the preferred action" if chosen["action"]!=prior_plan[1]
                    else "New observation confirms the next action")
        prior_plan=chosen["plan"]
        cmd=chosen["action"]
        executed.append(cmd)
        images.append(scene.move(cmd))
        observed=_observe(_vision.decode(_visual,images[-1][None])[0],fixed,chosen["predicted"])
        residual=None
        if observed is not None:
            residual=float(_norm(observed-chosen["predicted"]))
            residuals.append(residual)
        else:
            lost=True
        steps.append(dict(kind="execute",frame=len(images)-1,action=cmd,
                          predicted=chosen["predicted"], observed=None if lost else _xy(observed),
                          confidence=0. if lost else float(estimate["confidence"]/(1.+residual)),
                          residual=residual,reason=reason,alternatives=alternatives,
                          plan=chosen["plan"]))
        if lost:
            break
        actor=observed
    metrics.update(scene.audit(original,blind["plan"],executed))
    metrics.update(actions=len(executed),
                   changed=sum(a["action"]!=b for a,b in zip(
                       [s for s in steps if s["kind"]=="execute"], original)))
    result.update(open_loop=original, commands=executed)
    if residuals:
        mean=(count*mean+sum(min(e,3.) for e in residuals))/(count+len(residuals))
        result["memory"]=dict(samples=min(256,count+len(residuals)),mean_error_px=mean)
    if lost:
        return finish("Visual association became ambiguous, so further actions stopped")
    result["status"]="completed"
    return finish("Completed the action budget and compared against the simulator optimum")
