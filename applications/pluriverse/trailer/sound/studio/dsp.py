"""Signal tools. Everything is float32, 48 kHz, shape [n, 2] unless it says otherwise."""
import numpy as np, soundfile as sf, soxr, scipy.signal as ss, scipy.fft as sfft
from numba import njit
from config import SR

def db(x): return 10 ** (np.asarray(x) / 20)
def to_db(x): return 20 * np.log10(np.maximum(np.abs(x), 1e-12))
def stereo(x): x = np.asarray(x, np.float32); return np.repeat(x[:, None], 2, 1) if x.ndim == 1 else (np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2])
def load(path, sr=SR, start=0, frames=-1):
    x, r = sf.read(path, dtype='float32', always_2d=True, start=start, frames=frames)
    return stereo(x if r == sr else soxr.resample(x, r, sr, 'VHQ').astype(np.float32))
def save(path, x, sub='PCM_24'): sf.write(path, np.clip(x, -1, 1 - 2 ** -23), SR, subtype=sub)
def silence(sec): return np.zeros((int(round(sec * SR)), 2), np.float32)
def add(buf, x, t, g=1.0):
    """Lay x into buf at t seconds."""
    i = int(round(t * SR)); a, b = max(0, i), min(len(buf), i + len(x))
    if b > a: buf[a:b] += x[a - i:b - i] * g
    return buf
def env(points, n, curve='lin'):
    """Break points [(seconds, value)] to n samples. curve 'cos' eases, 'db' takes decibels."""
    t = np.arange(n) / SR; p = np.array(points, float); x, y = p[:, 0], p[:, 1]
    if curve == 'cos':
        k = np.clip(np.searchsorted(x, t, 'right') - 1, 0, len(x) - 2) if len(x) > 1 else np.zeros(n, int)
        if len(x) == 1: return np.full(n, y[0])
        u = np.clip((t - x[k]) / np.maximum(x[k + 1] - x[k], 1e-9), 0, 1); return y[k] + (y[k + 1] - y[k]) * (0.5 - 0.5 * np.cos(np.pi * u))
    v = np.interp(t, x, y); return db(v) if curve == 'db' else v
def fade(x, a=0.005, b=0.005):
    x = x.copy(); n, m = int(a * SR), int(b * SR)
    if n: x[:n] *= (0.5 - 0.5 * np.cos(np.pi * np.arange(n) / n))[:, None]
    if m: x[-m:] *= (0.5 + 0.5 * np.cos(np.pi * np.arange(m) / m))[:, None]
    return x

# --- playing a recording at any speed, moving speed included -------------------------------------------------------
_T, _P = 24, 512
_u = np.arange(-_T // 2 + 1, _T // 2 + 1)[None, :] - (np.arange(_P + 1) / _P)[:, None]
_KERNEL = (np.sinc(_u * 0.97) * 0.97 * np.i0(8.5 * np.sqrt(np.clip(1 - (_u / (_T / 2)) ** 2, 0, 1))) / np.i0(8.5)).astype(np.float32)
@njit(cache=True, fastmath=True)
def _read(x, pos, K, T, P):
    n, m = len(pos), len(x); out = np.zeros((n, 2), np.float32)
    for i in range(n):
        p = pos[i]; j = int(np.floor(p)); f = (p - j) * P; a = int(f); u = np.float32(f - a)
        if j < -T or j > m + T: continue
        l = r = np.float32(0)
        for k in range(T):
            q = j - T // 2 + 1 + k
            if 0 <= q < m:
                w = K[a, k] * (1 - u) + K[a + 1 if a < P else a, k] * u; l += x[q, 0] * w; r += x[q, 1] * w
        out[i, 0] = l; out[i, 1] = r
    return out
def read_at(x, pos): return _read(np.ascontiguousarray(x, np.float32), np.asarray(pos, np.float64), _KERNEL, _T, _P)
def varispeed(x, semis, n=None):
    """Play x with its pitch moved by semis (a number, or one per output sample)."""
    if np.isscalar(semis):
        r = 2 ** (semis / 12); n = n or int(len(x) / r); return read_at(x, np.arange(n) * r)
    r = 2 ** (np.asarray(semis) / 12); return read_at(x, np.concatenate([[0], np.cumsum(r[:-1])]))

# --- filters -------------------------------------------------------------------------------------------------------
def _bq(kind, f, q=0.707, g=0.0):
    A = 10 ** (g / 40); w = 2 * np.pi * min(f, SR * 0.49) / SR; c, s = np.cos(w), np.sin(w); al = s / (2 * q); r = 2 * np.sqrt(A) * al
    b, a = {'lp': ([(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + al, -2 * c, 1 - al]), 'hp': ([(1 + c) / 2, -1 - c, (1 + c) / 2], [1 + al, -2 * c, 1 - al]),
            'bp': ([al, 0, -al], [1 + al, -2 * c, 1 - al]), 'pk': ([1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]),
            'ls': ([A * ((A + 1) - (A - 1) * c + r), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - r)], [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]),
            'hs': ([A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)], [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r])}[kind]
    b, a = np.array(b), np.array(a); return np.concatenate([b / a[0], a / a[0]])
def eq(x, *bands):
    """bands: ('hp', 40), ('pk', 300, 1.0, -3), ('hs', 8000, 0.7, 2) ..."""
    return ss.sosfilt(np.array([_bq(*b) for b in bands]), x, axis=0).astype(np.float32)
def steep(x, kind, f, order=4): return ss.sosfilt(ss.butter(order, f, 'low' if kind == 'lp' else 'high', fs=SR, output='sos'), x, axis=0).astype(np.float32)
@njit(cache=True, fastmath=True)
def _svf(x, fc, q, sr, mode):
    n, c = x.shape; o = np.zeros_like(x)
    for ch in range(c):
        s1 = s2 = 0.0
        for i in range(n):
            g = np.tan(np.pi * min(fc[i], sr * 0.49) / sr); k = 1 / q[i]; h = 1 / (1 + g * (g + k))
            v = x[i, ch] - s2; a = h * (s1 + g * v); b = s2 + g * a; s1 = 2 * a - s1; s2 = 2 * b - s2
            o[i, ch] = b if mode == 0 else (a * k if mode == 1 else x[i, ch] - k * a - b)
    return o
def sweep(x, fc, q=0.707, mode='lp'):
    """A filter whose frequency moves, sample by sample, without zipper noise."""
    n = len(x); fit = lambda v: (lambda v: np.full(n, float(v)) if v.ndim == 0 else np.pad(v[:n], (0, max(0, n - len(v))), mode='edge'))(np.asarray(v, np.float64)); f = fit(fc); Q = fit(q)
    return _svf(np.ascontiguousarray(x, np.float32), f, Q, float(SR), {'lp': 0, 'bp': 1, 'hp': 2}[mode])

# --- rooms ---------------------------------------------------------------------------------------------------------
def convolve(x, ir):
    """x [n,2] through ir [m,2] (left to left, right to right) or [m,2,2] (in, out)."""
    n = len(x) + len(ir) - 1; N = sfft.next_fast_len(n, True); X = sfft.rfft(x, N, axis=0)
    if ir.ndim == 2: Y = X * sfft.rfft(ir, N, axis=0)
    else: I = sfft.rfft(ir, N, axis=0); Y = np.stack([X[:, 0] * I[:, 0, 0] + X[:, 1] * I[:, 1, 0], X[:, 0] * I[:, 0, 1] + X[:, 1] * I[:, 1, 1]], 1)
    return sfft.irfft(Y, N, axis=0)[:n].astype(np.float32)

# --- weight and glue -----------------------------------------------------------------------------------------------
@njit(cache=True, fastmath=True)
def _follow(d, at, re):
    o = np.empty_like(d); e = d[0]
    for i in range(len(d)): c = at if d[i] > e else re; e = d[i] + (e - d[i]) * c; o[i] = e
    return o
def compress(x, thr=-18, ratio=2.0, attack=0.02, release=0.25, knee=8, makeup=0.0, key=None, mix=1.0, ret_gain=False):
    k = x if key is None else key; d = to_db(np.sqrt(np.maximum(ss.lfilter([1 - np.exp(-1 / (SR * 0.004))], [1, -np.exp(-1 / (SR * 0.004))], (k ** 2).max(1)), 1e-14)))
    o = d - thr; gr = np.where(o <= -knee / 2, 0, np.where(o >= knee / 2, o, (o + knee / 2) ** 2 / (2 * knee))) * (1 - 1 / ratio)
    g = -_follow(gr.astype(np.float64), np.exp(-1 / (SR * attack)), np.exp(-1 / (SR * release))); y = x * (db(g + makeup)[:, None] * mix + (1 - mix)).astype(np.float32)
    return (y, g) if ret_gain else y
def saturate(x, drive=6.0, mix=0.5, bias=0.0):
    """Tape-like: more of it on what is loud. Run at four times the rate so that nothing folds back."""
    u = ss.resample_poly(x, 4, 1, axis=0); g = db(drive); y = np.tanh(u * g + bias) - np.tanh(bias); y = ss.resample_poly(y / g, 1, 4, axis=0)[:len(x)]
    return (x * (1 - mix) + y * mix).astype(np.float32)
def true_peak(x): return to_db(np.abs(ss.resample_poly(x, 4, 1, axis=0)).max())
def limit(x, ceiling=-1.0, look=0.0025, release=0.12):
    """Look-ahead limiter that listens at four times the rate, so what comes out of a converter stays under the ceiling as well."""
    c = db(ceiling - 0.15); up = np.abs(ss.resample_poly(x, 4, 1, axis=0)).max(1); n = len(x); pk = up[:4 * n].reshape(n, 4).max(1); need = np.minimum(1, c / np.maximum(pk, 1e-9)); L = int(look * SR)
    from scipy.ndimage import minimum_filter1d
    m = minimum_filter1d(need, 2 * L + 1); g = _follow_down(m, np.exp(-1 / (SR * release))); w = np.hanning(2 * L + 1); w /= w.sum(); g = np.minimum(ss.fftconvolve(np.pad(g, L, mode='edge'), w, 'valid'), m + 1e-9 if False else 1)
    return (x * g[:, None]).astype(np.float32), to_db(g)
@njit(cache=True)
def _follow_down(m, re):
    o = np.empty_like(m); e = 1.0
    for i in range(len(m)): e = m[i] if m[i] < e else m[i] + (e - m[i]) * re; o[i] = e
    return o

# --- place on the stage --------------------------------------------------------------------------------------------
def place(x, pan=0.0, width=1.0, far=0.0):
    """pan -1..1 by level, a little by time, and by the shadow of a head; width 0 = mono, 1 = as recorded; far 0..1 takes the air off."""
    m, s = x.mean(1), (x[:, 0] - x[:, 1]) / 2 * width; th = (pan + 1) * np.pi / 4; gl, gr = np.cos(th) * 1.414, np.sin(th) * 1.414
    L, R = (m + s) * gl, (m - s) * gr; d = int(abs(pan) * 0.00028 * SR)
    if d: L, R = (np.pad(L, (d, 0))[:len(L)], R) if pan > 0 else (L, np.pad(R, (d, 0))[:len(R)])
    y = np.stack([L, R], 1).astype(np.float32); return eq(y, ('hs', 5000, 0.6, -7 * far)) if far else y
def noise(sec, seed=0, color=0.0):
    """Two unlike channels of noise. color 0 white, -3 pink, -6 brown (dB per octave)."""
    n = int(round(sec * SR)); r = np.random.default_rng(seed); X = sfft.rfft(r.standard_normal((n, 2)), axis=0); f = np.maximum(sfft.rfftfreq(n, 1 / SR), 20); X *= ((f / 1000) ** (color / 6.02))[:, None]; y = sfft.irfft(X, n, axis=0); return (y / np.std(y)).astype(np.float32)
def lufs(x):
    import pyloudnorm as pl
    return pl.Meter(SR).integrated_loudness(x.astype(np.float64)) if len(x) > 0.5 * SR else -99.0
