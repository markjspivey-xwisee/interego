"""One person singing a line in one breath. Every note is the nearest note of one slow scale that this singer really sang, moved by a tone or so and made longer or shorter where it is held; the voice slides from one to the next."""
import functools
from studio import *
from voice import pw
from cast import _sing, _KERNEL, _T, _P
VS = SOUND + '/dl/scales/'
def held(f0):
    """The held notes in a track of pitch, as [from, to, midi] in steps of 5 ms, and the pitch itself in midi."""
    m = np.where(f0 > 0, 69 + 12 * np.log2(np.maximum(f0, 1) / 440), np.nan); k = 41; pad = np.pad(m, k // 2, constant_values=np.nan); w = np.lib.stride_tricks.sliding_window_view(pad, k); s = np.nanmedian(w, 1); s[np.isnan(m)] = np.nan
    r = []; i = 0
    while i < len(s):
        if np.isnan(s[i]): i += 1; continue
        j = i
        while j < len(s) and not np.isnan(s[j]) and abs(s[j] - np.nanmedian(s[i:j + 1])) < .55: j += 1
        if j - i >= 30: r.append([i, j, float(np.nanmedian(m[i:j]))])
        i = max(j, i + 1)
    return r, m
@functools.lru_cache(20)
def scale(name):
    """(recording, period marks, seconds and midi of the pitch, five notes [(from, to, midi)] in seconds)"""
    x, r = sf.read(VS + name, dtype='float64'); x = x.mean(1) if x.ndim > 1 else x; x = soxr.resample(x, r, SR, 'VHQ'); y = soxr.resample(x, SR, 12000); f0, t = pw.dio(y, 12000, f0_floor=110, f0_ceil=700, frame_period=5); f0 = pw.stonemask(y, f0, t, 12000)
    N, m = held(f0); q = min((N[i:i + 5] for i in range(len(N) - 4)), key=lambda q: np.abs(np.diff([a[2] for a in q]) - [-2, -1, -2, -2]).max()); a, b = q[0][0], q[-1][1]; f = f0[a:b].copy(); z = f > 0; f = np.interp(np.arange(len(f)), np.flatnonzero(z), f[z]); T0 = a * .005; T1 = b * .005
    lp = ss.sosfiltfilt(ss.butter(3, np.median(f0[q[0][0]:q[0][1]]) * 1.3, fs=SR, output='sos'), x); per = lambda s: SR / np.interp(s / SR, T0 + np.arange(len(f)) * .005, f)
    if abs(lp.min()) > lp.max(): lp, x = -lp, -x
    c = int((q[0][0] + q[0][1]) / 2 * .005 * SR); P = per(c); c = c - int(P) + int(np.argmax(lp[c - int(P):c + int(P)])); M = [c]
    for d in (1, -1):
        m_ = c
        while True:
            P = per(m_); g = m_ + d * P; w = int(P * .2); lo = int(g) - w
            if lo < T0 * SR + 50 or lo + 2 * w > min(T1 * SR, len(x) - 1200): break
            m_ = lo + int(np.argmax(lp[lo:lo + 2 * w + 1])); M.append(m_) if d > 0 else M.insert(0, m_)
    M = np.array(M, float); i = M.astype(int); y0, y1, y2 = lp[i - 1], lp[i], lp[i + 1]; M += np.clip(.5 * (y0 - y2) / (y0 - 2 * y1 + y2 - 1e-12), -.5, .5)
    lev = to_db(np.sqrt((x[int(T0 * SR):int(T1 * SR)] ** 2).mean())); return x.astype(np.float32), M, (T0 + np.arange(len(f)) * .005, 69 + 12 * np.log2(f / 440)), [(s * .005, e * .005, p) for s, e, p in q], lev
def phrase(name, notes, dyn, att=.06, rel=.5, slide=.085, vib=(5.0, 12, .9), seed=0, breath=.03, cut=None, wander=4.0, scoop=22):
    """Any line, by one person: every note is the nearest note of one and the same recorded scale, and the voice slides from one to the next. notes: [(midi, start, length)], touching. dyn: [(film seconds, 0..1)]."""
    x, M, _, Q, lev = scale(name); t0 = notes[0][1]; end = notes[-1][1] + notes[-1][2] - t0; n = int((end + rel + .2) * SR); T = np.arange(n) / SR; rng = np.random.default_rng(seed + 77); p = np.full(n, float(notes[0][0])); w = [np.ones(n)]; bend = np.zeros(n); V = np.zeros(n)
    for i, (a, s, L) in enumerate(notes):
        s -= t0; V = np.where(T >= s, np.clip((T - s - vib[2]) / .9, 0, 1) * (L > vib[2] + .3), V)
        if not i: continue
        g = slide * (.8 if abs(a - notes[i - 1][0]) < 2.5 else 1.); k = .5 + .5 * np.tanh((T - s - .012) / (g * .55)); p += (a - notes[i - 1][0]) * k; w[-1] = w[-1] * (1 - k); w.append(k); bend -= scoop * np.sign(a - notes[i - 1][0]) * np.exp(-((T - s - .10) / .06) ** 2) * (T > s)
    V = ss.sosfiltfilt(ss.butter(1, 4, fs=SR, output='sos'), V); kn = np.convolve(rng.normal(0, 1, 6 + int(n / SR / .24)), [.25, .5, .25], 'same'); ph = np.cumsum(vib[0] * (1 + .05 * np.sin(2 * np.pi * .33 * T + 1))) / SR * 2 * np.pi
    f = 440 * 2 ** ((p - 69 + (bend + wander * np.interp(T, np.linspace(0, T[-1], len(kn)), kn) + vib[1] * np.sin(ph) * V) / 100) / 12); cum = np.cumsum(f) / SR; sm = np.interp(np.arange(1, int(cum[-1])), cum, np.arange(n)); out = np.zeros(n, np.float32)
    for (a, s, L), k in zip(notes, w):
        q = min(Q, key=lambda q: abs(q[2] + 1.5 - a)); lo, hi = np.searchsorted(M, [(q[0] + .16 * (q[1] - q[0])) * SR, (q[0] + .86 * (q[1] - q[0])) * SR]); N_ = hi - lo; pos = np.cumsum(np.diff(np.concatenate([sm[:1], sm])) / np.median(np.diff(M[lo:hi]))) + rng.uniform(0, N_ * .3); am = lo + np.clip(np.abs((pos + N_) % (2 * N_) - N_), 0, N_ - 1); seg = x[int(M[lo]):int(M[hi])]; out += _sing(x, M, sm, am.astype(np.int64), 0., 0., n, _KERNEL, _T, _P) * float(db(-23 - to_db(np.sqrt((seg ** 2).mean())))) * k.astype(np.float32)
    d = np.interp(T + t0, [q[0] for q in dyn], [q[1] for q in dyn]); E = np.ones(n); A = int(att * SR); E[:A] = np.sin(np.linspace(0, np.pi / 2, A)) ** 1.6; i, R = int(end * SR), int(rel * SR); E[i:i + R] *= np.cos(np.linspace(0, np.pi / 2, len(E[i:i + R]))) ** 1.5; E[i + R:] = 0
    for _, s, _ in notes[1:]: E *= 1 - .14 * np.exp(-((T - (s - t0)) / .055) ** 2)
    if cut is not None: j = int((cut - t0) * SR); c = 240; E[j:j + c] *= np.linspace(1, 0, c); E[j + c:] = 0
    out = out * db(-26 * (1 - d) ** 1.1).astype(np.float32); soft = np.clip((.3 - d) / .3, 0, 1); out = sweep(out[:, None], 12000 * .3 ** soft, .6)[:, 0]
    if breath: out += (sweep(noise(n / SR + .1, seed + 3)[:n, :1], np.full(n, 2600.), .7, 'bp')[:, 0] * db(-26 * (1 - d) ** 1.1 - 23) * breath * (1.6 - d)).astype(np.float32)
    return stereo((out * E).astype(np.float32)), t0
if __name__ == '__main__':
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fr = lambda f: f / 24; Dn = lambda r: just(r) + 12; N = [(Dn(1), fr(6), fr(18)), (Dn(3/2), fr(24), fr(30)), (Dn(9/8), fr(54), fr(6)), (Dn(4/3), fr(60), fr(18)), (Dn(5/4), fr(78), fr(18)), (Dn(1), fr(96), fr(72))]; L = ['scales-f3_scales_straight_o.wav', 'scales-f7_scales_straight_o.wav']; fig, ax = plt.subplots(len(L), 2, figsize=(24, 4 * len(L)))
    for a, s in zip(ax, L):
        y, t = phrase(s, N, [(0, .5), (1, .62), (3, .6), (4, .6), (6.8, .2)], rel=.8); b = silence(8); add(b, y, t); m = b.mean(1); a[0].specgram(m + 1e-6 * np.random.randn(len(m)), 4096, SR, noverlap=3584, vmin=-150, vmax=-50, cmap='magma'); a[0].set_ylim(0, 6000); a[0].set_title(s); z = soxr.resample(m.astype(np.float64), SR, 12000); f0, tt = pw.dio(z, 12000, f0_floor=110, f0_ceil=700, frame_period=5); f0 = pw.stonemask(z, f0, tt, 12000); a[1].plot(tt, np.where(f0 > 0, 69 + 12 * np.log2(np.maximum(f0, 1) / 440), np.nan), lw=1); [a[1].hlines(p, s_, s_ + l, color='r', lw=.6) for p, s_, l in N]; a[1].set_ylim(60, 71); a[1].grid(alpha=.3)
        for p, s_, l in N: k = (tt > s_ + .1) & (tt < s_ + l - .05) & (f0 > 0); print(s[7:9], round(p, 2), 'off by', round(float(np.median(69 + 12 * np.log2(f0[k] / 440)) - p) * 100, 1), 'cents', round(float(to_db(np.sqrt((m[int((s_ + .08) * SR):int((s_ + l - .05) * SR)] ** 2).mean()))), 1), 'dB')
    plt.tight_layout(); plt.savefig(HERE + '/work/sung.png', dpi=45)
