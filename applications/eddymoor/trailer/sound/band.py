"""A small orchestra of real recordings (VSCO 2 Community Edition and Florestan choir, both CC0)."""
import glob, re, os, functools, numpy as np, soundfile as sf
from scipy.signal import resample_poly, butter, sosfilt, fftconvolve
SR = 48000; R = 'build/samples/vsco/'; NN = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11); rng = np.random.default_rng(7)
def N(s):
    if not isinstance(s, str): return int(s)
    m = re.match(r'([A-G])([#b]?)(\d)$', s); return NN[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)
INST = {  # folder, label offset in octaves, slow (sustained) or not
 'vln': ('Strings/Violin Section/susVib', 1, 1), 'vlns': ('Strings/Violin Section/Spic', 1, 0), 'vlnt': ('Strings/Violin Section/Trem', 1, 1), 'vla': ('Strings/Viola Section/susvib', 1, 1), 'vlas': ('Strings/Viola Section/spic', 1, 0), 'vlat': ('Strings/Viola Section/trem', 1, 1),
 'vc': ('Strings/Cello Section/susvib', 1, 1), 'vcs': ('Strings/Cello Section/spic', 1, 0), 'vct': ('Strings/Cello Section/trem', 1, 1), 'pizz': ('Strings/Cello Section/pizzT', 1, 0), 'cb': ('Strings/Solo Contrabass/SusVib', 1, 1), 'cbs': ('Strings/Solo Contrabass/Spic', 1, 0), 'solo': ('Strings/Solo Violin/Arco Vib', 0, 1), 'harp': ('Strings/Harp', 0, 0),
 'horn': ('Brass/F Horn/sus', 1, 1), 'bone': ('Brass/Tenor Trombone/sus', 1, 1), 'tuba': ('Brass/Tuba/sus', 1, 1), 'flute': ('Woodwinds/Flute/susvib', 1, 1), 'flutx': ('Woodwinds/Flute/expvib', 1, 1), 'glock': ('Percussion/Glock', 1, 0), 'mar': ('Percussion/Marimba', 1, 0)}
def vel_of(n):
    m = re.search(r'_v(\d)', n); return int(m[1]) if m else {'_p.': 1, '_f.': 3, '_mf': 2, '_mp': 1}.get(next((k for k in ('_p.', '_f.', '_mf', '_mp') if k in n), ''), 2)
@functools.lru_cache(None)
def bank(i):
    d, o, _ = INST[i]; b = {}
    for f in sorted(glob.glob(R + d + '/*.wav')):
        n = os.path.basename(f); m = re.search(r'_([A-G]#?)(\d)[_.]', n); b.setdefault(N(m[1] + m[2]) + 12 * o, {}).setdefault(vel_of(n), []).append(f)
    return b
@functools.lru_cache(None)
def load(f, slow):
    a, sr = sf.read(f, always_2d=True); a = a[:, :2] if a.shape[1] > 1 else np.repeat(a, 2, 1); a = resample_poly(a, 160, 147).astype(np.float32); e = np.abs(a).max(1); w = int(.01 * SR); e = np.convolve(e, np.ones(w) / w, 'same'); on = int(np.argmax(e > e.max() * (.10 if slow else .16))); a = a[max(0, on - (900 if slow else 240)):]
    if slow: k = a[int(.4 * SR):int(2.4 * SR)]; a = a * (.1 / (np.sqrt((k ** 2).mean()) + 1e-6))
    else: a = a * (.5 / (np.abs(a).max() + 1e-6))
    return a
rr = {}
def sample(i, midi, vel):
    b = bank(i); k = min(b, key=lambda x: (abs(x - midi), x)); L = sorted(b[k]); v = L[min(len(L) - 1, int(vel * len(L) * .999))]; fs = b[k][v]; c = rr.get((i, k, v), 0); rr[(i, k, v)] = c + 1; return load(fs[c % len(fs)], INST[i][2]), 2 ** ((midi - k) / 12)
class Bus:
    def __init__(s, dur): s.n = int(dur * SR); s.a = np.zeros((s.n, 2), np.float32)
    def add(s, x, t, g=1., pan=0.):
        i = int(round(t * SR)); 
        if i < 0: x = x[-i:]; i = 0
        x = x[:max(0, s.n - i)]
        if len(x) == 0: return
        if x.ndim == 1: x = np.repeat(x[:, None], 2, 1)
        s.a[i:i + len(x)] += x * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)], np.float32) * 1.414 * g
def read(a, ratio, n, loop):
    """Read a recording at another pitch; a held note longer than the recording is carried on by cross-fading back into it."""
    need = int(n * ratio) + 2
    if loop and need > len(a) - 2400:
        L = len(a); s0, s1, x = int(.35 * L), int(.80 * L), int(.10 * L); out = [a[:s1]]; tot = s1; w = np.linspace(0, 1, x)[:, None]
        while tot < need: 
            seg = a[s0 - x:s1].copy(); prev = out[-1]; prev[-x:] = prev[-x:] * np.cos(w * np.pi / 2) + seg[:x] * np.sin(w * np.pi / 2); seg = seg[x:]; out.append(seg); tot += len(seg)
        a = np.concatenate(out)
    p = np.arange(n) * ratio; p = p[p < len(a) - 2]; j = p.astype(int); f = (p - j)[:, None].astype(np.float32); return a[j] * (1 - f) + a[j + 1] * f
def note(bus, i, m, t, d, g=1., vel=.6, pan=0., at=None, rel=None, sw=None):
    """One note. sw is a swell: a list of (0..1 of the length, gain)."""
    m = N(m) if isinstance(m, str) else m; a, r = sample(i, m, vel); slow = INST[i][2]; at = at if at is not None else (.07 if slow else .002); rel = rel if rel is not None else (.45 if slow else .25); n = int((d + rel) * SR); x = read(a, r, n, slow); n = len(x); e = np.ones(n, np.float32); k = min(n, int(at * SR)); e[:k] *= np.sin(np.linspace(0, np.pi / 2, k)) if k else 1; q = min(n, int(rel * SR))
    if n >= int((d + rel) * SR) - 2: e[-q:] *= np.cos(np.linspace(0, np.pi / 2, q)) ** 1.5
    else: q = min(n, 2000); e[-q:] *= np.linspace(1, 0, q)
    if sw: e *= np.interp(np.linspace(0, 1, n), [p for p, _ in sw], [v for _, v in sw])
    bus.add(x * e[:, None], t + (rng.normal(0, .004) if slow else rng.normal(0, .0025)), g * (1 + rng.normal(0, .03)), pan)
@functools.lru_cache(None)
def hit(name, norm=.5):
    a, _ = sf.read(R + 'Percussion/' + name + '.wav', always_2d=True); a = a[:, :2] if a.shape[1] > 1 else np.repeat(a, 2, 1); a = resample_poly(a, 160, 147).astype(np.float32); return a * (norm / np.abs(a).max())
def bp(x, lo, hi, o=2): 
    s = butter(o, [lo, min(hi, SR * .49)], 'band', fs=SR, output='sos') if lo and hi else butter(o, lo or hi, 'high' if lo else 'low', fs=SR, output='sos'); return sosfilt(s, x, axis=0).astype(np.float32)
def hall(sec=2.8, pre=.022, dark=5200, seed=3):
    r = np.random.default_rng(seed); n = int(sec * 1.5 * SR); t = np.arange(n) / SR; o = np.zeros((n, 2)); 
    for lo, hi, T in ((60, 250, 1.15), (250, 1000, 1.0), (1000, 3000, .80), (3000, dark * 2, .48)): o += bp(r.normal(0, 1, (n, 2)), lo, hi) * np.exp(-6.9 * t / (sec * T))[:, None]
    o *= np.minimum(1, t / .03)[:, None] ** .6; p = np.zeros((int(pre * SR), 2)); e = np.zeros((n, 2))
    for _ in range(26): i = int(r.uniform(.006, .085) * SR); e[i, r.integers(0, 2)] += r.choice([-1, 1]) * r.uniform(.3, 1) * np.exp(-i / SR * 18)
    o = np.concatenate([p, o / np.sqrt((o ** 2).sum(0)) + .22 * e]); return o.astype(np.float32)
def wet(a, ir): return np.stack([fftconvolve(a[:, c], ir[:, c])[:len(a)] for c in (0, 1)], 1).astype(np.float32)
def env(n, pts): return np.interp(np.arange(n) / SR, [p for p, _ in pts], [v for _, v in pts]).astype(np.float32)
