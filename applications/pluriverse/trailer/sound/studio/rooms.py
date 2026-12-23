"""Halls. Four-channel measurements of a real gothic chapel turned into left and right, cleaned of the noise under their tails, and cut to the length a scene needs."""
import glob
from dsp import *
from config import *
A = HOME + '/dl/aachen'
EDGES = [0] + [float(56 * 2 ** (i / 2)) for i in range(17)] + [23000]
def bands(): return list(zip(EDGES[:-1], EDGES[1:]))
def split(x):
    """Bands that add up again to what went in."""
    N = sfft.next_fast_len(len(x) + SR); X = sfft.rfft(x, N, axis=0); f = sfft.rfftfreq(N, 1 / SR); o = []; lo = np.ones(len(f))
    e = [b[1] for b in bands()][:-1]; prev = np.zeros(len(f))
    for c in e + [None]:
        cur = np.ones(len(f)) if c is None else np.clip(0.5 - np.log2(np.maximum(f, 1) / c) * 4, 0, 1); cur = np.sin(cur * np.pi / 2) ** 2 if c else cur; o.append(sfft.irfft(X * (cur - prev)[:, None], N, axis=0)[:len(x)]); prev = cur
    return o
def decay(b, real):
    """Reverberation time from the backward sum, -5 to -25 dB, and where the noise begins."""
    e = (b ** 2).sum(1); h = 480; k = len(e) // h; E = 10 * np.log10(e[:k * h].reshape(k, h).mean(1) + 1e-20); m = real // h; nf = np.median(E[m * 4 // 5:m - 4]); pk = E.max(); i0 = int(np.argmax(E)); on = np.where(E[i0:] < nf + 9)[0]; stop = i0 + (int(on[0]) if len(on) else k - i0)
    s = np.cumsum(e[:stop * h][::-1])[::-1]; S = 10 * np.log10(s / s.max() + 1e-20); a, c = np.argmax(S < -5), np.argmax(S < -25)
    if c <= a: c = np.argmax(S < -15); 
    sl = (S[c] - S[a]) / ((c - a) / SR + 1e-9) if c > a else -60; return -60 / sl, stop * h, pk - nf
def clean(x, sec=8.0, seed=0):
    """Past the point where a band sinks into noise, go on with noise of our own that dies at the band's own rate."""
    n = int(sec * SR); real = min(len(x), n); x = np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]; out = np.zeros((n, 2)); T = []; G = split(np.random.default_rng(seed).standard_normal((n, 2)))
    for k, b in enumerate(split(x)):
        t60, st, snr = decay(b, real); T.append(round(float(t60), 2)); st = min(st, n - 1); w = int(0.12 * SR); st = max(st, w + 1); ref = np.sqrt((b[max(0, st - w):st] ** 2).mean(0)); g = G[k] / G[k].std(0)
        tl = np.arange(n) - st; e = 10 ** (-3 * tl / SR / t60); X = np.clip((np.arange(n) - (st - w)) / w, 0, 1); y = b * np.cos(X * np.pi / 2)[:, None] + g * ref * (e * np.sin(X * np.pi / 2))[:, None]; out += y
    return out.astype(np.float32), T
def bformat(path, ang=55, card=0.27, turn=0):
    """Two virtual microphones, `card` 1 = all round, 0 = figure of eight."""
    x, r = sf.read(path, dtype='float64'); assert r == SR; W, X, Y = x[:, 0] * np.sqrt(2), x[:, 1], x[:, 2]; o = []
    for s in (1, -1): a = np.radians(turn + s * ang); o.append(card * W + (1 - card) * (X * np.cos(a) + Y * np.sin(a)))
    return np.stack(o, 1)
def flat(x, W):
    """Take the loudspeaker's own colour out: the first 80 ms, smoothed to a third of an octave, turned upside down within 9 dB."""
    s = start(W[:, None]); N = 8192; f = np.fft.rfftfreq(N, 1 / SR); P = np.abs(np.fft.rfft(W[s:s + 3840] * np.hanning(7680)[3840:], N)) ** 2; g = np.array([P[(f > a / 1.26) & (f < a * 1.26)].mean() if a > 40 else np.nan for a in np.maximum(f, 41)]); g = 10 * np.log10(g); ref = np.mean(g[(f > 200) & (f < 4000)]); c = np.clip(ref - g, -9, 9); c[f < 50] = c[np.argmax(f >= 50)]; c[f > 14000] = c[np.argmax(f >= 14000)]
    h = np.fft.irfft(10 ** (c / 20), N); h = np.roll(h, 1024)[:2048] * np.hanning(2048); return np.stack([ss.fftconvolve(x[:, i], h)[1024:1024 + len(x)] for i in range(x.shape[1])], 1), c
def start(x): m = np.abs(x).max(1); return int(np.argmax(m > m.max() * 0.1))
def make():
    import json; rep = {}
    # near = a listener in the nave and a source on the floor; high = a source up in the gallery, for voices
    for name, L, R in [('nave', 'Nikolauskapelle_Source1_BRIR/S1-Do_R6', 'Nikolauskapelle_Source1_BRIR/S1-Do_R9'), ('far', 'Nikolauskapelle_Source2_BRIR/S2-Do_R4', 'Nikolauskapelle_Source2_BRIR/S2-Do_R8'), ('gallery', 'Nikolauskapelle_Source3_BRIR/S3-Do_R5', 'Nikolauskapelle_Source3_BRIR/S3-Do_R7')]:
        both = []
        for i, f in enumerate((L, R)):
            raw, _ = sf.read(f'{A}/{f}.wav'); x, col = flat(bformat(f'{A}/{f}.wav'), raw[:, 0]); s = start(x); y, T = clean(x[max(0, s - 24):], seed=11 * i); y = steep(y, 'hp', 28, 2); y /= np.sqrt((y ** 2).sum() / 2); both.append(y)
            rep[name + 'LR'[i]] = T
        # a source on the left is heard mostly through the first pair, one on the right through the second: [in, out]
        ir = np.stack([both[0], both[1]], 1); np.save(f'{HOME}/lib/room_{name}.npy', ir.astype(np.float32))
    json.dump(rep, open(HOME + '/lib/rooms.json', 'w')); [print(k, 'T60 by band', v) for k, v in rep.items()]
def room(name, t60=None, predelay=0.0, early=1.0, lowcut=None, top=None):
    """A room from the shelf; t60 shortens it (2.2 is a scoring stage, 4.6 the chapel as measured)."""
    ir = np.load(f'{HOME}/lib/room_{name}.npy').copy(); n = len(ir); t = np.arange(n) / SR
    if t60: ir *= (10 ** (-3 * t * (1 / t60 - 1 / 4.6)))[:, None, None].astype(np.float32); ir = ir[:int(min(n, t60 * 1.6 * SR))]
    if early != 1: ir *= np.interp(t[:len(ir)], [0, .03, .09], [early, early, 1])[:, None, None].astype(np.float32)
    f = [b for b in [('hp', lowcut) if lowcut else None, ('hs', 6000, 0.6, top) if top else None] if b]
    if f: ir = np.stack([eq(ir[:, i], *f) for i in (0, 1)], 1)
    ir[-SR // 4:] *= np.linspace(1, 0, SR // 4)[:, None, None]
    ir /= np.sqrt((ir ** 2).sum() / 2); return np.pad(ir, ((int(predelay * SR), 0), (0, 0), (0, 0))).astype(np.float32)
if __name__ == '__main__':
    make()
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(2, 3, figsize=(18, 8))
    for j, nm in enumerate(['nave', 'far', 'gallery']):
        ir = np.load(f'{HOME}/lib/room_{nm}.npy'); m = ir[:, 0]; k = len(m) // 480; ax[0][j].plot(np.arange(k) / 100, 10 * np.log10((m[:k * 480] ** 2).reshape(k, -1).mean(1) + 1e-16)); ax[0][j].set_title(nm + ' energy'); ax[0][j].set_ylim(-150, -30); ax[0][j].grid(alpha=.3)
        ax[1][j].specgram(m[:, 0] + 1e-9 * np.random.randn(len(m)), 2048, SR, noverlap=1024, vmin=-190, vmax=-70, cmap='magma'); ax[1][j].set_ylim(0, 16000)
        a, b = m[int(.1 * SR):, 0], m[int(.1 * SR):, 1]; print(nm, 'late left/right likeness', round(float(np.corrcoef(a, b)[0, 1]), 3), 'direct+early share', round(float((m[:int(.08 * SR)] ** 2).sum() / (m ** 2).sum()), 3))
    plt.tight_layout(); plt.savefig(HOME + '/work/rooms.png', dpi=55)
