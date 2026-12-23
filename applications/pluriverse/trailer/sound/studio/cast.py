"""The players, with a memory: a note asked for twice is played once (work/cache). Also `sing`: one person, one breath, a whole line."""
import hashlib, inspect, pickle, os
import perform, choir as _c
from dsp import *
from config import *
from perform import just
from choir import takes, tape, _sing, _KERNEL, _T, _P, who_can
CACHE = HOME + '/work/cache'; os.makedirs(CACHE, exist_ok=True)
def together(L):
    t = min(q[1] for q in L); y = silence(max(q[1] + len(q[0]) / SR for q in L) - t + .01); [add(y, stereo(a), b - t) for a, b in L]; return y, t
@__import__('functools').lru_cache(None)
def stamp(inst):
    f = f'{HOME}/lib/cat/{inst}.json'; return hashlib.sha1(open(f, 'rb').read()).hexdigest() if isinstance(inst, str) and os.path.exists(f) else ''
def kept(fn, *deps):
    src = ''.join(inspect.getsource(d) for d in (fn, *deps))
    if fn.__name__ in ('choir', 'sing'): src += hashlib.sha1(open(HOME + '/lib/cat/choir.json', 'rb').read()).hexdigest()
    def g(*a, **k):
        p = f"{CACHE}/{fn.__name__}-{hashlib.sha1((src + stamp(a[0]) + repr(a) + repr(sorted(k.items()))).encode()).hexdigest()[:20]}.npy"; q = p[:-4] + '.t'
        if os.path.exists(q): return np.load(p), float(open(q).read())
        r = fn(*a, **k); y, t = together(r) if isinstance(r, list) else r; np.save(p, np.asarray(y, np.float32)); open(q, 'w').write(repr(float(t))); return y, t
    return g
def sing(who, notes, vowels='ua', att=.28, rel=.6, vib=(5.1, 16, .7), wander=5.0, seed=0, breath=.04, slide=.075):
    """One person, one breath: [(pitch, start, length, dyn or [(sec, dyn)])], touching. The voice slides between notes and the mouth changes with it. Returns (stereo, start)."""
    t0 = notes[0][1]; end = notes[-1][1] + notes[-1][2] - t0; n = int((end + rel + .1) * SR); T = np.arange(n) / SR; rng = np.random.default_rng(seed + int(who[1:]) * 131); cross = lambda b: .5 + .5 * np.tanh((T - b) / (slide * .55)); S = [q[1] - t0 for q in notes]
    p = np.full(n, float(notes[0][0])); w = [np.ones(n)]; d = np.zeros(n); D = []; V = np.zeros(n)
    for i, (a, s, L, dy) in enumerate(notes):
        s -= t0; k = cross(s) if i else np.ones(n)
        if i: p += (a - notes[i - 1][0]) * k; w[-1] = w[-1] * (1 - k); w.append(k)
        dd = np.full(n, float(dy)) if np.isscalar(dy) else np.interp(T - s, [q[0] for q in dy], [q[1] for q in dy]); D.append(dd); V = np.where(T >= s, np.clip((T - s - vib[2]) / .7, 0, 1) * (L > vib[2] + .2), V)
    d = sum(a * b for a, b in zip(D, w)); V = ss.sosfiltfilt(ss.butter(1, 4, fs=SR, output='sos'), V)
    kn = rng.normal(0, 1, 3 + int(n / SR / .22)); kn = np.convolve(np.pad(kn, 1, mode='edge'), [.25, .5, .25], 'valid'); ph = np.cumsum(vib[0] * (1 + .06 * np.sin(2 * np.pi * .37 * T + rng.uniform(0, 6)))) / SR * 2 * np.pi; cents = np.interp(np.arange(n), np.linspace(0, n, len(kn)), kn) * wander + vib[1] * np.sin(ph) * V - 45 * np.exp(-T / .08); f = 440 * 2 ** ((p - 69 + cents / 100) / 12)
    mine = [q for q in takes() if q['who'] == who]; cum = np.cumsum(f) / SR; sm = np.interp(np.arange(1, int(cum[-1])), cum, np.arange(n)); out = np.zeros(n, np.float32); u = np.clip((d - .28) / .5, 0, 1); lay = {}
    for i, (a, *_r) in enumerate(notes):
        cost = lambda q, v, h: abs(q['midi'] - a) * (1.7 if a > q['midi'] else 1) + 6 * (q['vowel'] != v) + 1.5 * (q['how'] != h) + q['shake'] * .035
        for how, v, g in (('pp', vowels[0], np.cos(u * np.pi / 2)), ('forte', vowels[-1], np.sin(u * np.pi / 2))): q = min((q for q in mine if q['how'] in (how, 'straight', 'messa')), key=lambda q: cost(q, v, how)); lay[q['k']] = (q, lay.get(q['k'], (0, 0))[1] + g * w[i])
    for q, g in lay.values():
        if g.max() < .02: continue
        x, M = tape(q['k']); a, b = np.searchsorted(M, q['hold']); b = min(b, len(M) - 2); a = max(a, 1); L = b - a; per = np.median(np.diff(M)); pos = np.cumsum(np.diff(np.concatenate([sm[:1], sm])) / per) + rng.uniform(0, L * .25); tri = np.abs((pos + L) % (2 * L) - L); y = _sing(x, M, sm, (a + np.clip(tri, 0, L - 1)).astype(np.int64), 0., 0., n, _KERNEL, _T, _P); out += y * db(-23 - q['level']) * g.astype(np.float32)
    A = int(att * SR); E = np.ones(n); E[:A] = np.sin(np.linspace(0, np.pi / 2, A)) ** 1.6; o = int(end * SR); R = int(rel * SR); E[o:o + R] *= np.cos(np.linspace(0, np.pi / 2, len(E[o:o + R]))) ** 1.5; E[o + R:] = 0
    for s in S[1:]: E *= 1 - .16 * np.exp(-((T - s) / .06) ** 2)
    out *= (E * db(-26 * (1 - d) ** 1.1)).astype(np.float32); soft = np.clip((.3 - d) / .3, 0, 1) + (1 - np.minimum(1, T / max(att, .05))) * .5; out = sweep(out[:, None], 11000 * .25 ** np.clip(soft, 0, 1), .6)[:, 0]
    if breath: out += (sweep(noise(n / SR, int(rng.integers(1e6)))[:n, :1], np.full(n, 2600.), .7, 'bp')[:, 0] * E * db(-26 * (1 - d) ** 1.1 - 23) * breath * (1.6 - d)).astype(np.float32)
    return stereo(out), t0
hold = kept(perform.hold, perform._held, perform.leveller); strike = kept(perform.strike); piano = kept(perform.piano); choir = kept(_c.choir, _c.voice); sing = kept(sing)
def line(inst, notes, **kw): # kept as one
    p = f"{CACHE}/line-{hashlib.sha1((inspect.getsource(perform.line) + inspect.getsource(perform.hold) + inspect.getsource(perform._held) + stamp(inst) + repr((inst, notes)) + repr(sorted(kw.items()))).encode()).hexdigest()[:20]}.pkl"
    if os.path.exists(p): return pickle.load(open(p, 'rb'))
    r = perform.line(inst, notes, **kw); pickle.dump(r, open(p, 'wb')); return r
