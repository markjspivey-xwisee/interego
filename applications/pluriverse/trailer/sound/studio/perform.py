"""Players. A note asks for a pitch, a moment, a length and how loud it is as it goes along; a section answers as a section would:
two recordings of the same section crossfading as it gets louder, bows that change at different times, tuning that is never quite still, joined notes joined."""
import json, functools, numpy as np
from dsp import *
from config import *

D3 = 50.0
def just(ratio, root=D3): return root + 12 * np.log2(ratio)
A4 = 69.0
# What the measured pitch of a kettle drum is: its second mode, which the comb of a stretched string cannot find.
DRUMS = {'timpani1': -55, 'timpani2': 80, 'timpani3': 50, 'timpani4': 45, 'timpani5': 60}

@functools.lru_cache(None)
def zones(inst):
    z = json.load(open(f'{HOME}/lib/cat/{inst}.json'))
    for q in z:
        for k, v in DRUMS.items():
            if q['tag'].startswith(k): q['cents'] = v
    return z
@functools.lru_cache(400)
def audio(path): return np.load(path)
@functools.lru_cache(400)
def leveller(path, a, b, much=0.75):
    """A slow hand on the fader inside one held recording, so that a wobble in one take does not read as a swell nobody asked for."""
    x = audio(path); h = 480; k = len(x) // h; e = to_db(np.sqrt((x[:k * h] ** 2).reshape(k, -1).mean(1)) + 1e-9); w = np.hanning(61); w /= w.sum(); s = np.convolve(np.pad(e, 30, mode='edge'), w, 'valid')
    med = np.median(s[a // h:b // h]); g = np.clip((med - s) * much, -7, 7); g[:a // h] = g[a // h]; g[b // h:] = g[min(b // h, k - 1)]; return g.astype(np.float32)
def pick(inst, pitch, layer, skip=0):
    z = [q for q in zones(inst) if q['layer'] == layer]; z.sort(key=lambda q: abs(q['base'] + q['cents'] / 100 - pitch)); return z[min(skip, len(z) - 1)]
def layers(inst, pitch=None):
    L = sorted({q['layer'] for q in zones(inst)})
    if pitch is None: return L
    return [l for l in L if min(abs(q['base'] - pitch) for q in zones(inst) if q['layer'] == l) <= 3.5] or L

LOUD = {'': 0.0}
def gain_of(d, span=34.0): return db(-span * (1 - np.clip(d, 0, 1.05)) ** 1.15)

def _held(q, semis, n, on, att, off, rng, solo):
    """One recording, stretched over as long as it takes by going back into its own middle, let go of with its own last breath."""
    x = audio(q['file']); a, b = q['hold']; cum = np.concatenate([[0], np.cumsum(2 ** (semis[:-1] / 12))]); out = np.zeros((n, 2), np.float32); A = int(att * SR)
    s0 = max(0, a - A) if not on else max(0, a + int(rng.uniform(0.02, 0.35) * SR)); X = int((0.09 if solo else 0.7) * SR); t = 0; src = float(s0); w = np.ones(n, np.float32); pieces = []
    end = off + int(0.05 * SR)
    while t < end:
        room = b - src; m = np.searchsorted(cum, cum[t] + max(room, SR * 0.4)); stop = min(int(m), end + X); pieces.append((t, stop, src))
        if stop >= end + X or m >= n: break
        nt = max(stop - X, t + SR // 5); lo, hi = a, max(a + 1, a + (b - a) // 2); cand = float(rng.integers(lo, hi))
        if solo: # land where the wave already is
            here = x[int(min(src + cum[nt] - cum[t], len(x) - 2000)):][:1500].mean(1); seg = x[int(cand):int(cand) + 1500 + 1200].mean(1); c = np.correlate(seg, here, 'valid') if len(seg) > len(here) else np.array([0]); cand += float(np.argmax(c))
        t, src = nt, cand
    lv = leveller(q['file'], a, b)
    for k, (t0, t1, s) in enumerate(pieces):
        t1 = min(t1, n); pos = s + cum[t0:t1] - cum[t0]; y = read_at(x, pos) * db(np.interp(pos / 480, np.arange(len(lv)), lv)).astype(np.float32)[:, None]; g = np.ones(t1 - t0, np.float32); f = min(X, len(g))
        if k: r = np.linspace(0, 1, f); g[:f] *= r if solo else np.sin(r * np.pi / 2)
        if k < len(pieces) - 1: r = np.linspace(1, 0, f); g[-f:] *= r if solo else np.sin(r * np.pi / 2)
        out[t0:t1] += y * g[:, None]
    # the release that was recorded
    R = min(q['n'] - 1, q.get('rel', b + int(0.13 * SR))); L = min(n - off, int((q['n'] - R))); F = int(0.07 * SR)
    fo = np.ones(n, np.float32); fo[off:off + F] = np.cos(np.linspace(0, np.pi / 2, len(fo[off:off + F]))); fo[off + F:] = 0; out *= fo[:, None]
    if L > F: y = read_at(x, R + (cum[off:off + L] - cum[off])); g = np.ones(L, np.float32); g[:F] = np.sin(np.linspace(0, np.pi / 2, F)); g[-F:] *= np.linspace(1, 0, F); out[off:off + L] += y * db(lv[min(R // 480, len(lv) - 1)]).astype(np.float32) * g[:, None]
    f = max(int(0.004 * SR), int(A * 0.8)); out[:f] *= (np.sin(np.linspace(0, np.pi / 2, f)) ** 2)[:, None]
    return out * db(-23 - q['level'])

def hold(inst, pitch, t, dur, dyn, att=0.18, desks=2, solo=False, vib=None, frm=None, to=None, joined=False, seed=0, tail=1.6, sway=3.0, span=34.0, bright=0.0):
    """Returns (audio, start). dyn: a number 0..1 or [(seconds from t, 0..1)]. frm/to: pitch it slides in from / leaves towards. joined: no new bow."""
    rng = np.random.default_rng(seed + int(pitch * 97) + int(t * 1000)); lead = min(0.32 * att, 0.12); n = int((lead + dur + tail) * SR); T = np.arange(n) / SR - lead; dur_n = int((lead + dur) * SR); off = min(dur_n, n - 1)
    d = np.full(n, float(dyn)) if np.isscalar(dyn) else np.interp(T, [p[0] for p in dyn], [p[1] for p in dyn]); w = max(1, int(.05 * SR)); d = np.convolve(np.pad(d, w // 2, mode='edge'), np.ones(w) / w, 'same')[w // 2:w // 2 + n]
    bend = np.zeros(n)
    if frm is not None: bend += np.clip(frm - pitch, -3, 3) * 0.55 * np.exp(-np.maximum(T, 0) / 0.045)
    if to is not None: u = np.clip((T - (dur - 0.09)) / 0.12, 0, 1); bend += np.clip(to - pitch, -3, 3) * 0.45 * u * u * (3 - 2 * u)
    if vib: hz, cents, wait = vib; ph = 2 * np.pi * np.cumsum(hz * (1 + 0.06 * np.sin(2 * np.pi * 0.37 * T + rng.uniform(0, 6)))) / SR; bend += cents / 100 * np.sin(ph) * np.clip((T - wait) / 0.7, 0, 1)
    L = layers(inst, pitch); A = [0.5] if len(L) == 1 else list(np.linspace(0.24, 0.88, len(L))); out = np.zeros((n, 2), np.float32)
    for k in range(desks):
        jit = 0 if k == 0 else int(rng.uniform(0.005, 0.028) * SR); kn = np.cumsum(rng.normal(0, 1, 2 + int(n / SR / 0.35))); kn = kn - np.linspace(kn[0], kn[-1], len(kn)); drift = np.interp(np.arange(n), np.linspace(0, n, len(kn)), np.clip(kn, -2.5, 2.5)) * sway / 2.5 / 100 + rng.normal(0, sway * 0.35) / 100
        for i, l in enumerate(L):
            u = (d - A[i]) / ((A[i + 1] - A[i]) if i < len(L) - 1 else 1); v = (A[i] - d) / ((A[i] - A[i - 1]) if i else 1)
            g = np.cos(np.clip(u, 0, 1) * np.pi / 2) if i < len(L) - 1 else np.ones(n); g = g * (np.cos(np.clip(v, 0, 1) * np.pi / 2) if i else 1)
            if g.max() < 0.02: continue
            q = pick(inst, pitch, l, k); s = pitch - (q['base'] + q['cents'] / 100) + drift + bend; y = _held(q, s, n - jit, joined, att * rng.uniform(.9, 1.15), max(1, off - jit), rng, solo)
            y = place(y, (-1) ** k * 0.12 if desks > 1 else 0); out[jit:] += y * g[jit:, None].astype(np.float32) * (0.78 if k == 0 else 0.6)
    soft = np.clip((0.34 - d) / 0.34, 0, 1)
    if soft.max() > 0.02: out = sweep(out, 14000 * (0.12 ** soft), 0.6)
    if bright: out = eq(out, ('hs', 3000, 0.6, bright))
    return out * gain_of(d, span)[:, None].astype(np.float32), t - lead

def line(inst, notes, **kw):
    """A voice: [(pitch, start, length, dyn)], joined where they touch. Returns a list of (audio, start)."""
    r = []
    for i, (p, t, d, v) in enumerate(notes):
        prev = notes[i - 1] if i else None; nxt = notes[i + 1] if i < len(notes) - 1 else None; j = prev is not None and prev[1] + prev[2] > t - 0.03; k = nxt is not None and t + d > nxt[1] - 0.03
        kk = dict(kw); kk['att'] = 0.09 if j else kw.get('att', 0.18); r.append(hold(inst, p, t, d + (0.05 if k else 0), v, joined=j, frm=prev[0] if j and abs(prev[0] - p) < 5.5 else None, to=nxt[0] if k and abs(nxt[0] - p) < 5.5 else None, **kk))
    return r

def strike(inst, pitch, t, v, seed=0, damp=None, desks=1, soften=True):
    """Struck, plucked or short-bowed. The nearest recording by loudness, then a little darker or lighter to land between two of them."""
    rng = np.random.default_rng(seed + int(t * 1000) + int(pitch * 31)); L = layers(inst); u = np.clip(v, 0, 1) * (len(L) - 1); l = L[int(round(u))]; out = []
    for k in range(desks):
        z = sorted((q for q in zones(inst) if q['layer'] == l), key=lambda q: (round(abs(q['base'] + q['cents'] / 100 - pitch), 0), rng.random())); q = z[k % len(z)] if desks > 1 else z[0]
        y = varispeed(audio(q['file']), pitch - (q['base'] + q['cents'] / 100) + rng.normal(0, 0.02)) * db(-20 - q['level']) * gain_of(v, 30)
        if soften: y = eq(y, ('hs', 2500, 0.6, float(np.clip((u - round(u)) * 5, -5, 5))))
        if damp is not None: n = int(damp * SR); y = y[:n + int(.25 * SR)].copy(); y[n:] *= (np.cos(np.linspace(0, np.pi / 2, len(y) - n)) ** 2)[:, None] if len(y) > n else 1
        out.append((place(y, (-1) ** k * 0.15 if desks > 1 else 0) * (0.72 if desks > 1 else 1), t + (rng.uniform(0, 0.014) if k else 0)))
    return out if desks > 1 else out[0]

# --- piano: sixteen strengths of touch, every third note ------------------------------------------------------------
PIANO = HOME + '/dl/sal/AccurateSalamanderGrandPianoV6.2beta2_48khz24bit'
@functools.lru_cache(1)
def _keys():
    import re
    o = {}; gt = 0; off = 0; kc = 0
    for ln in open(PIANO + '/sfz_daw/Accurate-SalamanderGrandPiano_flat.Recommended.sfz', errors='ignore'):
        ln = ln.split('//')[0]
        if '<group>' in ln: m = re.search(r'tune=(-?\d+)', ln); gt = int(m[1]) if m else 0; m = re.search(r'offset=(\d+)', ln); off = int(m[1]) if m else 0
        if '<region>' in ln and 'sample=' in ln:
            m = re.search(r'sample=(\S+\.wav)', ln)
            if not m or not re.search(r'\d+_[A-G]#?\d+v\d+\.wav', m[1]): continue
            f = lambda k, z=0: float(r[1]) if (r := re.search(k + r'=([-+]?[\d.]+)', ln)) else z
            for key in range(int(f('lokey')), int(f('hikey')) + 1): o.setdefault(key, []).append((int(f('lovel', 1)), int(f('hivel', 127)), PIANO + '/48khz24bit/' + m[1].split('\\')[-1].split('/')[-1], f('volume'), f('pitch_keycenter') , f('tune', gt), int(f('offset', off))))
    return o
@functools.lru_cache(200)
def _wav(p): return load(p)
def piano(pitch, t, v, damp=None, seed=0, soft=0.0):
    key = int(round(pitch)); vel = int(np.clip(1 + 126 * v, 1, 127)); r = [q for q in _keys()[key] if q[0] <= vel <= q[1]][0]; lo, hi, f, vol, kc, tune, off = r
    y = varispeed(_wav(f)[off:], pitch - kc + tune / 100) * db(vol) * (0.35 + 0.65 * v) * 2.2
    if soft: y = eq(y, ('hs', 1800, 0.6, -9 * soft), ('lp', 9000 * (1 - .55 * soft)))
    if damp is not None: n = int(damp * SR); y = y[:n + int(.35 * SR)].copy(); m = len(y) - n; y[n:] *= (np.cos(np.linspace(0, np.pi / 2, m)) ** 2)[:, None] if m > 0 else 1
    return y, t
