"""Blind, borderless camera benchmark for action-conditioned visual learning.

Public inputs for the learner are the uint8 frames, action IDs and goal frames.
The numeric state and diagnostic functions are for simulation/evaluation only.
Each row is one independent scene. Steps and goals return copies. There is no
velocity memory for the actor. Actions 0, 1, 2, 3 are +x, +y, -x, -y in world
coordinates. One step is 1.8 world units. The camera is a fixed similarity per
clip, centered at world (0, 0). Pixel centers are indexed from 0 through 39,
positive x right, positive y down. All screen distances below use that grid.

Limits: invisible camera-aligned center bounds prevent leaving the view. The
distractor follows a prescribed ellipse and can temporarily occlude the actor,
without interacting. Static obstacles are impenetrable disks. The 'shape'
stress test changes only the rendered silhouette, retaining circular physics.
The 'clutter' stress test increases static count from 1-3 to 4-6. No board,
outline, role-specific appearance, shadow or goal marker is drawn.
"""
from functools import lru_cache
import numpy as np

MAX_OBJECTS = 8
STEP = 1.8
_BOUND = 16.1
_MID = 19.5
_PAD = -100.0
# State: 8 screen xy pairs, camera basis x, screen radius, last contact,
# orbit center, orbit major vector, axis ratio, phase, rate, sky level,
# signed contrast, texture selection, count (including the two mobile bodies).
_WIDTH = 31
_VARIANTS = ('base', 'shape', 'clutter')


def _orbit(x, phi):
    c = np.cos(phi)
    s = np.sin(phi) * x[:, 24:25]
    u, v = x[:, 22:23], x[:, 23:24]
    return np.stack((x[:, 20:21] + u*c - v*s, x[:, 21:22] + v*c + u*s), axis=-1)


def _sample(x, rng, slots, path=None):
    """Uniform rejection sampling. Exclude all centers in slots, plus any path."""
    result = np.empty((len(x), 2))
    remaining = np.arange(len(x))
    forbidden = x[:, slots].reshape(len(x), -1, 2) if len(x) else None
    separation = 2*x[:, 18] + 0.7
    for _ in range(256):
        if not len(remaining):
            return result
        p = rng.uniform(_MID - _BOUND, _MID + _BOUND, (len(remaining), 2))
        d = separation[remaining, None]
        delta = forbidden[remaining] - p[:, None]
        good = (np.einsum('ijk,ijk->ij', delta, delta) >= d*d).all(axis=1)
        if path is not None:
            # The buffer exceeds the maximum chord sagitta plus the small
            # distance error from using an endpoint instead of the arc.
            delta = path[remaining] - p[:, None]
            good &= (np.einsum('ijk,ijk->ij', delta, delta) >= (d+0.3)**2).all(axis=1)
        result[remaining[good]] = p[good]
        remaining = remaining[~good]
    raise RuntimeError('Could not sample nonoverlapping centers')


def reset(rng, n, variant='base'):
    """Sample n independent scenes using a numpy.random.Generator."""
    if variant not in _VARIANTS:
        raise ValueError('variant must be base, shape, or clutter')
    x = np.zeros((n, _WIDTH))
    x[:, :16] = _PAD
    x[:, 30] = rng.integers(3, 6, n) + (3 if variant == 'clutter' else 0)
    angle = rng.uniform(0, 2*np.pi, n)
    scale = rng.uniform(.88, 1.12, n)
    x[:, 16] = scale*np.cos(angle)
    x[:, 17] = scale*np.sin(angle)
    x[:, 18] = 2.4*scale
    # A random tilted ellipse, fully contained in the camera.
    angle = rng.uniform(0, 2*np.pi, n)
    major = rng.uniform(6., 10.5, n)
    x[:, 22] = major*np.cos(angle)
    x[:, 23] = major*np.sin(angle)
    x[:, 24] = rng.uniform(.65, 1., n)
    extent = np.hypot(x[:, 22:24], x[:, 23:21:-1]*x[:, 24:25])
    x[:, 20:22] = _MID + rng.uniform(-1., 1., (n, 2))*(_BOUND - extent)
    x[:, 25] = rng.uniform(0, 2*np.pi, n)
    x[:, 26] = rng.choice([-1., 1.], n)*rng.uniform(1.3, 2., n)/major
    x[:, 2:4] = _orbit(x, x[:, 25:26])[:, 0]
    path = _orbit(x, (np.arange(32)*np.pi/16)[None])
    for j in range(2, MAX_OBJECTS):
        idx = np.flatnonzero(x[:, 30] > j)
        if len(idx):
            x[idx, 2*j:2*j+2] = _sample(x[idx], rng, slice(4, 16), path[idx])
    x[:, :2] = _sample(x, rng, slice(2, 16))
    sign = rng.choice([-1, 1], n)
    x[:, 27] = 127.5 - sign*rng.uniform(33., 80., n)
    x[:, 28] = sign*rng.uniform(80., 140., n)
    x[:, 29] = rng.integers(0, 64, n)
    return x


def centers(x):
    """Screen xy: actor, distractor, fixed objects, then NaN pairs."""
    p = x[:, :16].reshape(-1, MAX_OBJECTS, 2).copy()
    p[p == _PAD] = np.nan
    return p


def position(x):
    """Actor xy in world units, where one step is STEP units in free space."""
    u, v = x[:, 16], x[:, 17]
    a, b = (x[:, :2] - _MID).T
    return np.stack((a*u + b*v, b*u - a*v), axis=1)/(u*u + v*v)[:, None]


def axes(x):
    """Actual screen xy displacement rows for free +x and +y steps."""
    u, v = x[:, 16], x[:, 17]
    return STEP*np.stack((u, v, -v, u), axis=1).reshape(-1, 2, 2)


def contact(x):
    """True when the last action met an obstacle or the camera limit."""
    return x[:, 19].astype(bool)


def without_posts(x):
    """Evaluation-only intervention. Preserve both movers, limits and pose."""
    y=x.copy()
    y[:,4:16]=_PAD
    y[:,30]=2
    return y


def _hit(x, start, move):
    """First segment-circle intersection time in [0,1], or 1 if clear."""
    delta = x[:, 4:16].reshape(-1, 6, 2) - start[:, None]
    dot = np.einsum('ijk,ik->ij', delta, move)
    norm2 = np.einsum('ij,ij->i', move, move)[:, None]
    gap = np.einsum('ijk,ijk->ij', delta, delta) - (2*x[:, 18:19])**2
    disc = dot*dot - norm2*gap
    valid = (dot > 1e-10) & (disc > 1e-12)
    t = np.where(valid, (dot - np.sqrt(np.maximum(0., disc))) /
                 np.maximum(norm2, 1e-20), 1.)
    first = t.argmin(axis=1)
    return np.clip(t[np.arange(len(t)), first], 0., 1.), first


def step(x, a):
    """Return next states. Sweep to first impact, slide along its tangent,
    stopping at a second impact. Hard screen limits also allow sliding."""
    a = np.asarray(a)
    if a.shape != (len(x),) or a.dtype.kind not in 'iu' or np.any(a > 3) or np.any(a < 0):
        raise ValueError('expected a vector of integer action IDs in 0..3')
    y = x.copy()
    y[:, 25] = (x[:, 25] + x[:, 26]) % (2*np.pi)
    y[:, 2:4] = _orbit(y, y[:, 25:26])[:, 0]
    movement = axes(x)[np.arange(len(x)), a % 2]
    movement[a >= 2] *= -1
    start = x[:, :2]
    target = start + movement
    y[:, :2] = np.clip(target, _MID-_BOUND, _MID+_BOUND)
    y[:, 19] = (target != y[:, :2]).any(axis=1)
    move = y[:, :2] - start
    t, obstacle = _hit(x, start, move)
    idx = np.flatnonzero(t < 1.)
    if len(idx):
        y[idx, 19] = 1
        touch = start[idx] + move[idx]*t[idx, None]
        center = x[:, 4:16].reshape(-1, 6, 2)[idx, obstacle[idx]]
        normal = (touch - center)/(2*x[idx, 18:19])
        rest = y[idx, :2] - touch
        tangent = rest - (normal*rest).sum(axis=1, keepdims=True)*normal
        # Shorten the slide to stay within view without redirecting it
        # through the disk. Then check the tangent against the other disks.
        edge = _MID + np.copysign(_BOUND, tangent)
        wall = np.abs(edge-touch)/np.maximum(np.abs(tangent), 1e-14)
        tangent *= np.minimum(1., wall.min(axis=1, keepdims=True))
        t2, _ = _hit(x[idx], touch, tangent)
        y[idx, :2] = touch + tangent*t2[:, None]
    return y


def goals(x, rng):
    """Reposition only the actor, independently of its current xy.
    This samples valid destinations. It does not guarantee reachability."""
    y = x.copy()
    y[:, :2] = _sample(x, rng, slice(2, 16))
    y[:, 19] = 0.
    return y


@lru_cache(maxsize=4)
def _rasters(size):
    # Fixed local generator keeps rendering deterministic and side-effect free.
    tex = np.random.default_rng(39027).integers(-5, 6, (64, 40, 40), dtype=np.int8)
    j = ((np.arange(size)+.5)*40/size).astype(np.intp)
    tex = tex[:, j[:, None], j].astype(np.float32)
    half = int(np.ceil(3.23*size/40))
    offsets = np.arange(-half, half+1, dtype=np.int32)
    return tex, offsets


def render(x, variant='base', size=40):
    """Return (n, size, size) monochrome uint8 images. Pass the same variant
    as reset. 'shape' uses diamonds. 'base' and 'clutter' use disks."""
    if variant not in _VARIANTS:
        raise ValueError('variant must be base, shape, or clutter')
    if size < 1:
        raise ValueError('size must be positive')
    tex, offsets = _rasters(size)
    frames = np.empty((len(x), size, size), dtype=np.uint8)
    batch = max(1, 2048000//(size*size))
    for k in range(0, len(x), batch):
        z = x[k:k+batch]
        p = z[:, :16].reshape(-1, MAX_OBJECTS, 2)
        i, j = np.nonzero(p[:, :, 0] > _PAD)
        xy = (p[i, j].astype(np.float32)+.5)*(size/40)-.5
        patch = np.rint(xy).astype(np.int32)[:, :, None] + offsets
        d = patch.astype(np.float32) - xy[:, :, None]
        dx, dy = d[:, 0, None, :], d[:, 1, :, None]
        r = z[i, 18, None, None].astype(np.float32)*(size/40)
        if variant == 'shape':
            alpha = .5 + (1.2*r - np.abs(dx) - np.abs(dy))*.70710678
        else:
            alpha = .5 + r - np.sqrt(dx*dx + dy*dy)
        np.clip(alpha, 0., 1., out=alpha)
        np.clip(patch, 0, size-1, out=patch)
        cover = np.zeros((len(z), size, size), dtype=np.float32)
        np.maximum.at(cover, (i[:, None, None], patch[:, 1, :, None],
                              patch[:, 0, None, :]), alpha)
        cover *= z[:, 28, None, None].astype(np.float32)
        cover += tex[z[:, 29].astype(np.intp)]
        cover += z[:, 27, None, None].astype(np.float32)
        np.rint(cover, out=cover)
        frames[k:k+batch] = cover
    return frames
