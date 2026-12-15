"""Offline visual feedback for the Interego hybrid.

Supply frames and the initial target's zero-based [left, top, width, height]
box. run() accepts an iterator of uint8 RGB arrays or PIL images. For a live
stream, build VisualTracker(first_frame, box) and call observe(frame) for
each subsequent frame. Every action steers only a simulated crop.

The retained quantity is a fixed template score under the supplied symmetric
model. Its six powers do not predict six physical video frames. The separate
camera planner uses estimated motion and replans on every observation.
"""
from __future__ import annotations

import base64
from copy import deepcopy
from functools import lru_cache
import hashlib
from io import BytesIO
from itertools import product
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

if __package__:
    from .vendor.real5 import local
    from .vendor.real5.inputs import normalize, samples
else:
    from vendor.real5 import local
    from vendor.real5.inputs import normalize, samples


_DATA = Path(__file__).resolve().parent / "vendor" / "real5" / "results"
_DIGESTS = {
    "801/local.npz": "023d8a82d28bfc2cc6c43560274bdde3f74bb80d76c3fb4f163058fbf44b0a11",
    "801/spectrum_full.npz": "28e2667bd5b2dd88d21612c5525f8c661a11a3b9827362d12631be34b851bef4",
    "actuator.npy": "004ebcd83694a1d26b59ff5ec1afc624ac8540cbd760fba6e0d417122eab3cbc",
}
_NAMES = ("down", "left", "hold", "right", "up")
_HOLD = 2
_PHYSICAL = np.array([[0, 4], [-4, 0], [0, 0], [4, 0], [0, -4]], float)
_SIDE, _MID, _BOX = 64, 31.5, 16
_POLICIES = ("hybrid", "protected", "jepa", "fixed")


def _read(name):
    raw = (_DATA / name).read_bytes()
    if hashlib.sha256(raw).hexdigest() != _DIGESTS[name]:
        raise ValueError(f"Model checksum mismatch for {name}")
    data = np.load(BytesIO(raw), allow_pickle=False)
    if name.endswith("npy"):
        return data
    with data:
        return {k: data[k] for k in data.files}


@lru_cache(maxsize=1)
def _models():
    spectrum = _read("801/spectrum_full.npz")
    return (_read("801/local.npz"), spectrum, np.linalg.inv(spectrum["encoder"]),
            _read("actuator.npy").astype(float))


def _image(frame):
    if isinstance(frame, Image.Image):
        frame = frame.convert("RGB")
    f = np.asarray(frame)
    if f.dtype != np.uint8 or f.ndim != 3 or f.shape[2] != 3 or min(f.shape[:2]) < 8:
        raise ValueError("Expected a PIL image or a uint8 RGB frame at least 8 × 8")
    return f


def _box(value, dims):
    b = np.asarray(value)
    if b.shape != (4,) or b.dtype.kind not in "iuf":
        raise ValueError("Provide an initial numeric [left, top, width, height] box")
    b = b.astype(float)
    if (not np.isfinite(b).all() or np.any(b[:2] < 0) or np.any(b[2:] < 3)
            or np.any(b[:2]+b[2:] > dims)):
        raise ValueError("Initial target must be at least 3 × 3 and inside the image")
    return b


def _unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-12)


def _xywh(center, size):
    return np.round(np.r_[center-(size-1)*.5, size], 5).tolist()


def _patches(view, boxes):
    crops = np.array(boxes, dtype="f", copy=True)
    crops[:, 2:] *= 1.12
    return normalize(samples(view, None, crops))


def _featureless(patch):
    # A spatially constant colored crop can have nonzero cross-channel norm.
    return bool(np.max(np.ptp(patch.reshape(-1, 3), axis=0)) < .001)


class ProtectedTemplate:
    """Preserve the initial score from experiment 05 in a 32-coordinate state."""
    def __init__(self, template):
        _, m, inv, _ = _models()
        w, mu, lam = m["encoder"], m["mean"], m["gain"]
        self.anchor = _unit(np.asarray(template, dtype=float))
        if _featureless(template) or not np.linalg.norm(self.anchor) > .999:
            raise ValueError("Initial target has no visible contrast")
        self.scale = np.sqrt(len(lam))
        s = inv @ self.anchor / self.scale
        full_readout = s[:, None] * (lam[:, None] ** np.arange(7))
        vectors = []

        def append(v):
            if vectors:
                a = np.array(vectors)
                for _ in range(2):
                    v = v - a.T @ (a @ v)
            length = np.linalg.norm(v)
            if length > 1e-11:
                vectors.append(v / length)

        for v in full_readout.T:
            append(v)
        self.required = len(vectors)
        for index in np.argsort(-np.abs(lam)):
            if len(vectors) == 32:
                break
            e = np.zeros_like(lam)
            e[index] = 1
            append(e)
        q = np.column_stack(vectors)
        b = q.T @ (lam[:, None] * q)
        u = q.T @ s
        readouts = []
        for _ in range(7):
            readouts.append(u)
            u = b @ u
        self.readout = np.column_stack(readouts)
        self.encoder = w @ q
        self.mu = mu
        self.bias = float(mu @ self.anchor / self.scale)
        self.defect = float(np.max(np.abs(q @ self.readout - full_readout)))
        if not self.defect < 1.e-8:
            raise ArithmeticError("Fixed query failed the retention check")
        self.max_error = 0.

    def project(self, patches):
        x = _unit(np.asarray(patches, dtype=float))
        state = (self.scale * x-self.mu) @ self.encoder
        # Evaluate the compressed readouts. Use the raw template only for a
        # numerical integrity check, never to choose a candidate.
        readouts = state @ self.readout
        readouts[:, 0] += self.bias
        self.max_error = max(self.max_error, float(np.max(abs(readouts[:, 0]-x @ self.anchor))))
        if self.max_error > 1.e-8:
            raise ArithmeticError("Compressed template drift exceeded tolerance")
        return state, readouts


@lru_cache(maxsize=6)
def _sequences(horizon):
    return np.array(list(product(range(5), repeat=horizon)), dtype=int)


def _plan(mapping, horizon, target, velocity, camera, size, dims):
    """Minimize discounted center error plus motion cost over every rollout."""
    plans = _sequences(horizon)
    pos = np.broadcast_to(camera, (len(plans), 2))
    cost = np.zeros(len(plans))
    for j, cmd in enumerate(plans.T, 1):
        # A crop movement induces the opposite signed change in image position.
        pos = np.clip(pos - mapping[cmd] * (size / _BOX), 0., dims-1)
        delta = (target + j*velocity - pos) / size
        cost += (.84**(j-1)) * ((delta*delta).sum(1) + .009*(cmd != _HOLD))
    best = [float(cost[plans[:, 0] == cmd].min()) for cmd in range(5)]
    order = sorted(range(5), key=lambda i: (best[i], i != _HOLD, i))
    return order[0], [{"action": _NAMES[i], "cost": round(best[i], 6)} for i in order]


def _grid(n, radius, scales=(1.,)):
    values = np.linspace(-radius, radius, n)
    return np.array([(x, y, s, s) for x in values for y in values for s in scales])


_COARSE = _grid(11, .84)
_WIDE = _grid(17, 1.80)
_FINE = _grid(3, .084, (.94, 1., 1.06))


class VisualTracker:
    """Causal local search and receding-horizon virtual camera control.

    Each trace row records the actuator command applied before that frame,
    plus the newly recommended action. Uncertainty is a heuristic based on
    scores and rival peaks. It is not a calibrated probability.
    """
    def __init__(self, frame, box, horizon=3, policy="hybrid"):
        frame = _image(frame)
        self.dims = np.array(frame.shape[1::-1])
        b = _box(box, self.dims)
        if isinstance(horizon, bool) or not isinstance(horizon, (int, np.integer)) or not 1 <= horizon <= 6:
            raise ValueError("Camera horizon must be an integer from 1 to 6")
        if policy not in _POLICIES:
            raise ValueError(f"Policy must be one of {_POLICIES}")
        self.policy, self.horizon = policy, int(horizon)
        self.size = b[2:].copy()
        self.target = b[:2] + (self.size-1)*.5
        self.velocity = np.zeros(2)
        self.initial = self.size.copy()
        self.scale = self.initial/_BOX
        self.camera = self.target.copy()
        self.net, _, _, self.actuator = _models()
        crop = self._view(frame, self.camera)
        x = _patches(crop, [[_MID, _MID, _BOX, _BOX]])
        self.retained = ProtectedTemplate(x[0])
        self.retained.project(x)
        features = local.encode(self.net, x)
        self.anchor = _unit(features[0])
        self.expected = _unit(local.forecast(self.net, features)[0])
        self.trace = []
        self.misses = 0
        self._log("initialize", "locked", 1., 1., None)

    def _view(self, frame, center):
        box = np.r_[center, self.scale * _SIDE]
        return samples(frame, None, box[None], _SIDE)[0]

    def _log(self, action, state, score, jepa, margin):
        move, alternatives = _plan(self.actuator, self.horizon, self.target,
                                    self.velocity, self.camera, self.initial, self.dims)
        self.move = _HOLD if self.policy == "fixed" or state != "locked" else move
        delta = (self.target-self.camera)/self.initial
        row = dict(frame=len(self.trace), box=_xywh(self.target, self.size),
                   camera=self.camera.round(5).tolist(), viewport=_xywh(self.camera, self.scale*_SIDE),
                   action=action, next_action=_NAMES[self.move], state=state,
                   alternatives=alternatives, estimated_error=round(float(np.linalg.norm(delta)), 6),
                   estimated_centered=bool(state == "locked" and np.max(abs(delta)) <= .5),
                   anchor_similarity=round(float(score), 6), jepa_similarity=round(float(jepa), 6),
                   peak_margin=None if margin is None else round(float(margin), 6))
        self.trace.append(row)
        return deepcopy(row)

    def observe(self, frame):
        """Execute the previously selected move, then process one new frame."""
        frame = _image(frame)
        if tuple(self.dims) != frame.shape[1::-1]:
            raise ValueError("Every frame must have the original dimensions")
        # Only this virtual sensor adapter knows the physical actuator.
        camera = np.clip(self.camera + _PHYSICAL[self.move] * self.scale, 0., self.dims-1)
        view = self._view(frame, camera)
        position = (self.target + .75*self.velocity - camera)/self.scale + _MID
        prior = np.r_[position, self.size/self.scale]
        center = prior
        coarse = _COARSE if self.misses == 0 else _WIDE
        motion_weight = .14 if self.misses == 0 else .03
        for offsets in (coarse, _FINE):
            boxes = offsets * np.tile(center[2:], 2)
            boxes[:, :2] = np.clip(boxes[:, :2]+center[:2], 0, _SIDE-1)
            boxes[:, 2:] = boxes[:, 2:].clip(_BOX*.4, _BOX*2.45)
            x = _patches(view, boxes)
            _, outputs = self.retained.project(x)
            rgb = outputs[:, 0]
            enc = local.encode(self.net, x)
            feats = _unit(enc)
            jepa = feats @ (.58*self.anchor + .42*self.expected)
            if self.policy == "protected":
                appearance = rgb
            elif self.policy == "jepa":
                appearance = jepa
            else:
                appearance = .55*rgb + .45*jepa
            residual = (boxes[:, :2]-prior[:2])/prior[2:]
            score = appearance - motion_weight*(residual**2).sum(1) - .011*(offsets[:, 2] != 1)
            winner = int(score.argmax())
            center = boxes[winner]
            if offsets is coarse:
                far = np.linalg.norm((boxes[:, :2]-center[:2])/prior[2:], axis=1) >= .45
                margin = float(score[winner]-score[far].max()) if far.any() else 0.

        peak = float(appearance[winner])
        observed = camera + (center[:2]-_MID)*self.scale
        state = "locked"
        # Gating avoids adapting to a blank image or a visually ambiguous peak.
        if (_featureless(x[winner]) or peak < .28 or np.any(observed < 0)
                or np.any(observed >= self.dims)):
            state = "lost"
        elif margin < .028 or peak < .48:
            state = "uncertain"
        if state == "locked":
            self.velocity = np.clip(.46*self.velocity + .54*(observed-self.target),
                                    -.6*self.initial, .6*self.initial)
            self.target = observed
            self.size = center[2:] * self.scale
            self.expected = _unit(local.forecast(self.net, enc[winner:winner+1])[0])
            self.misses = 0
        else:
            self.misses += 1
            self.velocity *= .4
        self.camera = camera
        return self._log(_NAMES[self.move], state, rgb[winner], jepa[winner], margin)

    def result(self):
        """Numeric telemetry only. No images, patches, embeddings or input paths."""
        last = self.trace[-1]
        rows = self.trace[1:]
        def average(k):
            return round(float(np.mean([r[k] for r in rows])), 6) if rows else None
        uncertain = sum(r["state"] != "locked" for r in rows)
        return dict(
            model=dict(name="JEPA local with protected template", seed=801,
                       local_features=512, virtual_only=True, sha256=_DIGESTS.copy()),
            retention=dict(input_width=300, retained_width=32, powers=6,
                           mandatory=self.retained.required, basis_error=self.retained.defect,
                           max_score_error=self.retained.max_error,
                           scope="Fixed starting template under the fitted symmetric operator"),
            summary=dict(frames=len(self.trace), actions=len(rows), policy=self.policy,
                         horizon=self.horizon, plans_per_decision=5**self.horizon,
                         confident_fraction=round(1-uncertain/len(rows), 6) if rows else None,
                         uncertain_frames=uncertain, lost_frames=sum(r["state"] == "lost" for r in rows),
                         mean_estimated_error=average("estimated_error"),
                         estimated_centered_fraction=average("estimated_centered"),
                         final_box=last["box"].copy(), final_camera=last["camera"].copy()),
            trace=deepcopy(self.trace))


def run(frames, box, horizon=3, policy="hybrid"):
    """Track provided images with local model weights and a virtual actuator."""
    stream = iter(frames)
    first = next(stream, None)
    if first is None:
        raise ValueError("Provide an initial image")
    sensor = VisualTracker(first, box, horizon=horizon, policy=policy)
    for frame in stream:
        sensor.observe(frame)
    return sensor.result()


def demo(seed=11, steps=24, return_truth=False):
    """Reproducible synthetic scene with two similar markers and camera drift."""
    if isinstance(steps, bool) or not isinstance(steps, (int, np.integer)) or not 2 <= steps <= 512:
        raise ValueError("Demo length must be between 2 and 512")
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[:140, :196]
    shade = (3*rng.standard_normal(xx.shape)+8*np.sin(xx*.085+yy*.04)
             + 9*((xx % 17 == 0) | (yy % 17 == 0)))
    field = (np.array([24, 43, 51])+shade[..., None]).clip(0,255).astype("uint8")
    frames, boxes = [], []
    for u in np.linspace(0, 1, steps):
        drift = np.rint([7*np.sin(5*u), 4*np.sin(9*u)]).astype(int)
        x,y = 18+drift
        im = Image.fromarray(field[y:y+104, x:x+160])
        draw = ImageDraw.Draw(im)
        for is_target, left, top in [
            (False, 119-88*u, 73-14*u),
            (True, 17+98*u, 29+9*np.sin(2*np.pi*u)),
        ]:
            px,py = (np.rint([left,top]).astype(int)-drift).tolist()
            body = (241,169,60) if is_target else (225,157,62)
            draw.rounded_rectangle((px,py,px+19,py+17), radius=4,fill=body,
                                   outline=(244,228,176),width=1)
            shift = 4 if is_target else 10
            draw.rectangle((px+shift,py+4,px+shift+5,py+13),fill=(38,57,62))
            draw.line((px+4,py+8,px+15,py+8),fill=(255,238,180),width=2)
            if is_target:
                boxes.append([px,py,20,18])
        frames.append(np.asarray(im))
    result = (np.stack(frames),boxes[0].copy())
    return (*result, boxes) if return_truth else result


def snapshot(frame, step):
    """Create an annotated local PNG for a UI. This exposes the frame pixels."""
    image = Image.fromarray(_image(frame)).copy()
    draw = ImageDraw.Draw(image)
    for b,color in [(step["viewport"],"#79caff"),
                    (step["box"],"#65ffaf" if step["state"]=="locked" else "#ffc160")]:
        x,y,w,h=b
        draw.rectangle((x,y,x+w-1,y+h-1),outline=color,width=1)
    cx,cy=step["camera"]
    draw.line((cx-2,cy,cx+2,cy),fill="#79caff")
    draw.line((cx,cy-2,cx,cy+2),fill="#79caff")
    buf=BytesIO()
    image.save(buf,format="PNG")
    return "data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode("ascii")
