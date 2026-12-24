#!/usr/bin/env python3
"""Lays the words on one shot, and fades it where the edit says so.
   words.py job.json       the job is written by cut.mjs; pictures come in from one ffmpeg and go out to another.
   words.py job.json --still 12 out.png    one frame of it, to look at.

Everything on screen is measured as in SCRIPT.md: a picture 1920 wide (1920x804 inside 1920x1080), or 1080x1920. `k` is how large the output is against that, .5 for a rough cut."""
import json, subprocess, sys, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from numba import njit, prange, set_num_threads
set_num_threads(2)
INK = {'cream': (0xF3, 0xEB, 0xDD), 'ink': (0x20, 0x26, 0x2B), 'dim': (0xD9, 0xCF, 0xBE)}
col = lambda c: np.array(INK[c] if isinstance(c, str) else c, np.float32) / 255
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
clamp = lambda x, a=0., b=1.: min(b, max(a, x))

def noise(h, w, sx, sy, seed):
    """Paint grain that runs: 0..1, long one way."""
    r = np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32); r = nd.gaussian_filter(r, (sy, sx), mode='wrap'); r /= r.std() + 1e-9; return np.clip(.5 + r * .22, 0, 1)

class Set:
    """A line or lines of words, as Chromium set them, and how far inside a letter each point of them is."""
    def __init__(s, base, id):
        s.meta = json.load(open(f'{base}/{id}.json')); m = np.asarray(Image.open(f'{base}/{id}.png').convert('L'), np.float32) / 255; s.S = s.meta['S']
        s.m = m; s.d = (nd.distance_transform_edt(m > .5) - nd.distance_transform_edt(m <= .5)).astype(np.float32) / s.S      # in pixels of a 1920 picture
        s.h, s.w = m.shape

def area(a, f):
    h, w = a.shape[0] // f * f, a.shape[1] // f * f; return a[:h, :w].reshape(h // f, f, w // f, f).mean((1, 3))

class Words:
    """Words that come from thin to full: first the hearts of the thick strokes, then the letters, each in its own time, as a thing here gets its names."""
    def __init__(s, base, w, k):
        s.o = w; s.t = Set(base, w['id']); s.k = k; s.f = round(s.t.S / k); t = s.t
        # Each letter has its own die. A letter and its dot are one: what is joined when it is spread upward.
        lab, n = nd.label(nd.binary_dilation(t.m > .3, np.ones((int(t.S * 9), 1)))); die = np.random.default_rng(len(w['id']) * 31 + ord(w['id'][0])).random(n + 1).astype(np.float32); s.die = die[nd.maximum_filter(lab, 5)]
        s.g = noise(t.h, t.w, 2.4 * t.S, .32 * t.S, 7); pad = t.meta['left']; al = w.get('align', 'left'); x = w['x'] - (0 if al == 'left' else t.meta['wide'] / t.S / 2 if al == 'middle' else t.meta['wide'] / t.S)
        # y is the last baseline.
        s.left = round((x - pad / t.S) * k); s.top = round((w['y'] - (t.meta['base'] + t.meta['lead'] * (len(t.meta['item']['lines']) - 1)) / t.S) * k); s.kept = {}
        fat = nd.maximum_filter(np.maximum(t.d, 0), int(t.S * 5)); s.deep = np.clip(t.d / np.maximum(fat, .35), 0, 1)      # 1 in the heart of the stroke, 0 at its edge, however thick it is
        soft = area(t.m, s.f); r = 15 * k; s.shadow = np.clip(nd.gaussian_filter(np.pad(soft, int(4 * r)), r) * 3.0, 0, 1); s.sp = int(4 * r)
    def alpha(s, full):
        q = round(full, 3)
        if q in s.kept: return s.kept[q]
        t = s.t
        if q >= 1: a = area(t.m * (1 - .10 * smooth((s.g - .62) * 4)), s.f)
        else:
            g = np.clip(q * 1.9 - .9 * s.die, 0, 1); core = smooth((s.deep - (1 - g) * .92 + (s.g - .5) * .7 * (1 - g)) * 6 + .5) * (t.m); a = area(core * smooth(g * 2.2), s.f)
        if len(s.kept) > 40: s.kept.clear()
        s.kept[q] = a; return a
    def on(s, pic, f):
        o = s.o; rise, fall = o.get('rise', 8), o.get('fall', 4)
        if f < o['at'] or f >= o['to']: return
        up = (f - o['at'] + 1) / rise; dn = (o['to'] - f) / fall if fall else 9; full = clamp(min(up, 1)); gone = clamp(dn)
        a = s.alpha(full); 
        if gone < 1: a = s.alpha(clamp(.35 + .65 * gone)) * gone
        c = col(o.get('ink', 'cream')); sh = o.get('shade', .10) * smooth(full) * gone
        if sh > 0: lay_shade(pic, s.shadow.astype(np.float32) * np.float32(sh), s.top - s.sp, s.left - s.sp, c.mean() > .5)
        lay(pic, a.astype(np.float32) * np.float32(o.get('strong', .97)), s.top, s.left, c)

def cutout(pic, a, top, left):
    H, W = pic.shape[:2]; h, w = a.shape; y0, x0, y1, x1 = max(0, top), max(0, left), min(H, top + h), min(W, left + w)
    if y1 <= y0 or x1 <= x0: return None
    return pic[y0:y1, x0:x1], a[y0 - top:y1 - top, x0 - left:x1 - left]
def lay(pic, a, top, left, c):
    q = cutout(pic, a, top, left)
    if q: p, a = q; p += (c[None, None] - p) * a[..., None]
def lay_shade(pic, a, top, left, dark):
    q = cutout(pic, a, top, left)
    if q: p, a = q; p *= (1 - a[..., None]) if dark else 1; p += 0 if dark else (1 - p) * a[..., None]

@njit(cache=True, fastmath=True)
def paint(out, X, n, grain):
    """Brush marks laid one over another, by the same rule as the engine's own: an opaque heart, a soft edge, bristles that run along it and leave its ends ragged. X: x y cos sin long wide r g b a hard gx gy"""
    H, W = out.shape[:2]; gh, gw = grain.shape
    for i in range(n):
        x, y, c, s, L, B, r, g, b, A, hard, gx, gy = X[i]
        if A <= .004: continue
        ex, ey = abs(c) * L + abs(s) * B, abs(s) * L + abs(c) * B
        for j in range(max(0, int(y - ey)), min(H, int(y + ey) + 2)):
            for q in range(max(0, int(x - ex)), min(W, int(x + ex) + 2)):
                u, v = (q - x) * c + (j - y) * s, (j - y) * c - (q - x) * s; u /= L; v /= B; rr = (u * u + v * v) ** .5
                if rr >= 1: continue
                n0 = grain[int(gy + v * 9) % gh, int(gx + u * 26) % gw]; e = max(0., rr - hard) / (1 - hard); k = (np.exp(-4 * e * e) - .01831564) * 1.01865736
                t = min(1., max(0., (abs(u) - .12) / .83)); t = t * t * (3 - 2 * t); d = k - n0 * .6 * t; d = min(1., max(0., (d - .02) / .30)); d = d * d * (3 - 2 * d); a = A * d; m = 1 + .32 * n0 - .16
                out[j, q, 0] += (r * m - out[j, q, 0]) * a; out[j, q, 1] += (g * m - out[j, q, 1]) * a; out[j, q, 2] += (b * m - out[j, q, 2]) * a; out[j, q, 3] += (1 - out[j, q, 3]) * a

@njit(cache=True)
def reach(d, x, y, c, s, far, keep):
    """How far a stroke can run each way before it would stand out of the letter."""
    H, W = d.shape; out = [0., 0.]
    for z in range(2):
        q = 1. if z else -1.; l = 0.
        while l < far:
            a, b = int(x + q * c * (l + 1)), int(y + q * s * (l + 1))
            if a < 0 or b < 0 or a >= W or b >= H or d[b, a] < keep: break
            l += 1
        out[z] = l
    return out

class Title:
    """The name, painted: every letter is a few hundred brush marks that follow its strokes. How sure they are of themselves goes by the engine's own law (splat/renderer.ts: `focus`): each settles in its own time; what is
    not sure is thin, long, and a little away from its place; some are not there at all. So the name is a sketch while one voice says it, and stands when a second does."""
    def __init__(s, base, w, k):
        s.o = w; t = s.t = Set(base, w['id']); s.k = k; s.q = w.get('fine', 2); s.scale = s.q * k; f = t.S / s.scale; s.f = f; d = nd.zoom(t.d, 1 / f, order=1) * s.scale; s.d = d.astype(np.float32); H, W = d.shape; s.H, s.W = H, W
        m = nd.zoom(t.m, 1 / f, order=1); s.mask = m; rng = np.random.default_rng(w.get('seed', 5)); z = s.scale
        # Which way the strokes of a letter run: across the slope of the distance, made steady over a neighbourhood.
        gy, gx = np.gradient(nd.gaussian_filter(d, .5 * z)); b = 2.4 * z; xx, yy, xy = (nd.gaussian_filter(v * (d > 0), b) for v in (gx * gx, gy * gy, gx * gy)); s.way = (.5 * np.arctan2(2 * xy, xx - yy) + np.pi / 2).astype(np.float32)
        px = w.get('px', 120); C = {'dark': col(w.get('under', (0xB9, 0x9C, 0x78))), 'body': col(w.get('ink', 'cream')), 'light': np.array([1, .985, .95], np.float32)}; X = []; own = []
        def coat(gap, long, wide, colour, wander, alpha, inside, hard, order):
            ys, xs = np.mgrid[0:H:gap, 0:W:gap].astype(np.float32); ys = (ys + rng.random(ys.shape) * gap).ravel(); xs = (xs + rng.random(xs.shape) * gap).ravel(); o = rng.permutation(len(xs))
            for i in o:
                x, y = xs[i], ys[i]; a, b = int(min(W - 1, x)), int(min(H - 1, y)); e = d[b, a]
                if e < inside * z: continue
                th = s.way[b, a] + rng.normal() * .07; c, sn = np.cos(th), np.sin(th); l0, l1 = reach(s.d, x, y, c, sn, long * z, .05 * z); mid = (l1 - l0) / 2; L = max(1.3 * z, (l0 + l1) / 2 * 1.12); B = max(.55 * z, min(wide * z, e + .55 * z)); h = 1 + (rng.random() - .5) * wander
                warm = (rng.random() - .5) * wander * .35; q = colour * h * np.array([1 + warm, 1, 1 - warm], np.float32); X.append([x + c * mid, y + sn * mid, c, sn, L, B, *q, alpha, hard, rng.random() * 512, rng.random() * 256]); own.append(order)
        u = px / 120
        coat(3.2 * u * z, 26 * u, 6.0 * u, C['dark'], .22, .92, .2, .45, 0); coat(2.3 * u * z, 20 * u, 3.6 * u, C['body'], .17, .95, .3, .40, 1); coat(3.6 * u * z, 15 * u, 1.7 * u, C['light'], .10, .75, .5, .30, 2)
        s.X = np.array(X, np.float64); s.die = rng.random((len(X), 6)); s.n = len(X); s.grain = noise(256, 512, 9, .8, 3).astype(np.float64); pad = t.meta['left']; al = w.get('align', 'middle')
        x = w['x'] - (t.meta['wide'] / t.S / 2 if al == 'middle' else 0); s.left = round((x - pad / t.S) * k); s.top = round((w['y'] - t.meta['base'] / t.S) * k); s.last = None
        # Where in the word a stroke is, 0..1: the name comes true from its first letter to its last.
        s.along = np.clip((s.X[:, 0] - pad / f) / max(1, W - 2 * pad / f), 0, 1)
    def focus(s, f):
        o = s.o; k = o['focus']; 
        if f <= k[0][0]: return k[0][1]
        for a, b in zip(k, k[1:]):
            if f < b[0]: return a[1] + (b[1] - a[1]) * float(smooth((f - a[0]) / (b[0] - a[0])))
        return k[-1][1]
    def on(s, pic, f):
        o = s.o
        if f < o['at'] or f >= o['to']: return
        z = s.scale; lag = o.get('lag', 10); X = s.X.copy(); D = s.die; T = f / 24
        fc = np.array([s.focus(f - lag * i / 32) for i in range(33)]); foc = np.interp(s.along, np.linspace(0, 1, 33), fc); here = np.interp(s.along, np.linspace(0, 1, 33), [float(smooth((f - o['at'] + 1 - lag * .8 * i / 32) / o.get('rise', 12))) for i in range(33)])
        sure = np.clip(foc * 2.2 - 1.2 * D[:, 0], 0, 1); loose = 1 - sure; lost = 1 - smooth((foc - .03) / .24); big = np.maximum(X[:, 4], X[:, 5]); a = 2 * np.pi * D[:, 1:4]; w = D[:, 3:6] - .498; w /= np.linalg.norm(w, axis=1, keepdims=True) + 1e-9
        gone = (D[:, 3] < loose * o.get('few', .62)) | (D[:, 5] > here); X[:, 9] *= np.where(gone, 0, 1) * (1 - loose * o.get('thin', .5)) * np.clip((here - D[:, 5]) * 5, 0, 1)
        X[:, 0] += big * loose * (.30 * w[:, 0] + .16 * np.sin(T * .9 + a[:, 0])) + big * lost * .8 * w[:, 0]; X[:, 1] += big * loose * (.16 * w[:, 1] + .09 * np.sin(T * .7 + a[:, 1])) + big * lost * .5 * w[:, 1]
        X[:, 4] *= 1 + .25 * loose; X[:, 5] *= 1 - .45 * loose
        P = 6; out = np.zeros((s.H + 2 * P, s.W + 2 * P, 4), np.float64); X[:, 0] += P; X[:, 1] += P; paint(out, X, s.n, s.grain)
        # Once all is sure the edge of the letter is the letter's own: what the bristles left ragged is trimmed to it, all but a hair.
        firm = float(np.clip((foc.min() - .72) / .28, 0, 1)); al = out[P:-P, P:-P, 3]; rgb = out[P:-P, P:-P, :3] / np.maximum(al[..., None], 1e-6)
        if firm > 0: edge = np.clip(s.d / z * 1.0 + .62 + (noise(s.H, s.W, 5 * z, .5 * z, 11) - .5) * .8, 0, 1) if not hasattr(s, 'edge') else s.edge; s.edge = edge; al = al * (1 - firm) + np.maximum(al, .96 * (s.d > .4 * z)) * edge * firm
        q = s.q; a1 = area(al, q); c1 = np.stack([area(rgb[..., i] * al, q) for i in range(3)], -1); sh = o.get('shade', 0) * float(smooth(foc.mean())); dim = o.get('level', 1.)
        r = cutout(pic, np.dstack([c1, a1]).astype(np.float32), s.top, s.left) if False else None
        H1, W1 = pic.shape[:2]; h, w1 = a1.shape; y0, x0 = max(0, s.top), max(0, s.left); y1, x1 = min(H1, s.top + h), min(W1, s.left + w1); p = pic[y0:y1, x0:x1]; A = a1[y0 - s.top:y1 - s.top, x0 - s.left:x1 - s.left, None].astype(np.float32); C = c1[y0 - s.top:y1 - s.top, x0 - s.left:x1 - s.left].astype(np.float32)
        p *= 1 - A; p += np.minimum(C, 1) * dim

class Wall:
    """Words on the face of a thing in the world: laid on in its own perspective, word by word, the way the page writes them there: pale letters in the soot of their own burning."""
    def __init__(s, base, w, k):
        s.o = w; s.t = Set(base, w['id']); s.k = k; t = s.t; s.g = noise(t.h, t.w, 1.6 * t.S, .5 * t.S, 7); n = len(t.meta['words']); s.order = np.full((t.h, t.w), 9., np.float32)
        for i, (x0, y0, x1, y1) in enumerate(t.meta['words']): s.order[max(0, int(y0)):int(y1) + 1, max(0, int(x0 - t.S * 3)):int(x1 + t.S * 6)] = i
        fat = nd.maximum_filter(np.maximum(t.d, 0), int(t.S * 5)); s.deep = np.clip(t.d / np.maximum(fat, .35), 0, 1); s.halo = nd.gaussian_filter(t.m, 2.2 * t.S); s.soot = np.clip(nd.gaussian_filter(t.m, 9 * t.S) * 3.2, 0, 1)
    def on(s, pic, f):
        o, t = s.o, s.t
        if f < o['at'] or f >= o['to']: return
        H, W = pic.shape[:2]; age = (f - o['at']) - s.order * o.get('each', 4); g = np.clip((age + 1) / o.get('rise', 6), 0, 1); hot = np.exp(-np.maximum(age, 0) / o.get('cool', 16)) * (age > -1); gone = clamp((o['to'] - f) / max(1, o.get('fall', 1)))
        core = smooth((s.deep - (1 - g) * .95 + (s.g - .5) * .8 * (1 - g)) * 5 + .5) * t.m * smooth(g * 2); pale, fire = col('cream'), np.array([1., .62, .24], np.float32); warm = np.array([1., .80, .56], np.float32)
        base = pale * .55 + warm * .45; rgb = base[None, None] * (1 - hot[..., None]) + np.array([1., .86, .55], np.float32) * hot[..., None]; layer = np.dstack([rgb * core[..., None], core, s.halo * hot * g, s.soot * smooth(g) * o.get('soot', .55)]).astype(np.float32)
        M = np.array(o['maps'][f - o['first']], np.float64)          # from the output picture to the set words, for this frame
        warp(pic, layer, M, t.S, o.get('strong', .95) * gone, fire)

@njit(cache=True, fastmath=True, parallel=True)
def warp(pic, L, M, S, strong, fire):
    H, W = pic.shape[:2]; h, w = L.shape[:2]
    for j in prange(H):
        for i in range(W):
            acc = np.zeros(6)
            for a in range(4):
                for b in range(4):
                    x, y = i + (a + .5) / 4, j + (b + .5) / 4; q = M[2, 0] * x + M[2, 1] * y + M[2, 2]
                    if q <= 0: continue
                    u, v = (M[0, 0] * x + M[0, 1] * y + M[0, 2]) / q, (M[1, 0] * x + M[1, 1] * y + M[1, 2]) / q; ui, vi = int(u), int(v)
                    if u < 0 or v < 0 or ui >= w or vi >= h: continue
                    for z in range(6): acc[z] += L[vi, ui, z]
            if acc[3] + acc[4] + acc[5] <= 0: continue
            for z in range(3):
                p = pic[j, i, z]; p *= 1 - acc[5] / 16 * strong; p += fire[z] * acc[4] / 16 * .8 * strong; pic[j, i, z] = p * (1 - acc[3] / 16 * strong) + acc[z] / 16 * strong

KIND = {'words': Words, 'title': Title, 'wall': Wall}
def dress(job): return [KIND[w.get('kind', 'words')](job['masks'], w, job['k']) for w in job['words']]
def fade(job, f):
    k = 1.
    for a, b, x, y in job.get('fades', []):          # from frame, to frame, from level, to level
        if f >= a: k = x + (y - x) * float(smooth((f - a) / max(1, b - a)))
    return k
def frame(job, words, raw, f):
    x, y, w, h = job['pic']; pic = np.frombuffer(raw, np.uint16).astype(np.float32).reshape(h, w, 3) / 65535; full = np.zeros((job['h'], job['w'], 3), np.float32); full[y:y + h, x:x + w] = pic; k = fade(job, f)
    if k < 1: full *= k
    for o in words: o.on(full, f)
    return np.clip(full, 0, 1)
if __name__ == '__main__':
    job = json.load(open(sys.argv[1])); words = dress(job); x, y, w, h = job['pic']; size = w * h * 6; still = int(sys.argv[3]) if '--still' in sys.argv else None
    src = subprocess.Popen(job['in'], stdout=subprocess.PIPE, bufsize=size); out = None if still is not None else subprocess.Popen(job['out'], stdin=subprocess.PIPE); last = None; rng = np.random.default_rng(1)
    for i in range(job['frames']):
        raw = src.stdout.read(size)
        if len(raw) < size:
            if last is None or i < job['frames'] - 1: src.kill(); sys.exit(f"{job['name']}: only {i} of {job['frames']} pictures came in")
            raw = last                               # one frame short, at the end: the last one stands
        last = raw
        if still is not None and i != still: continue
        p = frame(job, words, raw, job['at'] + i)
        if still is not None: Image.fromarray((p * 255 + .5).astype(np.uint8)).save(sys.argv[4]); break
        out.stdin.write((p * 65535 + .5).astype(np.uint16).tobytes())
    if still is not None: src.kill(); sys.exit(0)
    src.stdout.close(); out.stdin.close(); wrote, read = out.wait(), src.wait()
    sys.exit(f"{job['name']}: the pictures did not come in to the end ({read})" if read else wrote)
