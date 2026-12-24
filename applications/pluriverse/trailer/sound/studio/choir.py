"""Twenty real singers (VocalSet, long notes). Each is re-sung at the pitch asked for by moving whole periods of the voice closer or further apart, so that the mouth keeps its shape and no note is ever more
than a few steps from one that person really sang. A singer can hold as long as needed, open from 'oo' to 'ah' as they get louder, and be alone. A choir is many of them, none quite together."""
import os, json, glob, functools, warnings, numpy as np
warnings.filterwarnings('ignore')
from voice import pw
from dsp import *
from dsp import _KERNEL, _T, _P
from config import *
RAW = HOME + '/dl/vocalset'; CAT = HOME + '/lib/cat/choir'

def analyse(path):
    x, r = sf.read(path, dtype='float64'); x = x.mean(1) if x.ndim > 1 else x; x = soxr.resample(x, r, SR, 'VHQ'); y = soxr.resample(x, SR, 12000); f0, t = pw.dio(y, 12000, f0_floor=75, f0_ceil=880, frame_period=5); f0 = pw.stonemask(y, f0, t, 12000)
    v = f0 > 0; 
    if v.sum() < 150: return None
    # longest voiced stretch
    e = np.flatnonzero(np.diff(np.concatenate([[0], v.astype(int), [0]]))); a, b = max(zip(e[::2], e[1::2]), key=lambda q: q[1] - q[0]); 
    if b - a < 200: return None
    f = f0[a:b]; med = np.median(f); ok = np.abs(1200 * np.log2(f / med)) < 180; f = np.where(ok, f, med); T0, T1 = a * .005, b * .005; lp = ss.sosfiltfilt(ss.butter(2, min(med * 1.6, 1500), fs=SR, output='sos'), x)
    if abs(lp.min()) > lp.max(): lp, x = -lp, -x
    per = lambda s: SR / np.interp(s / SR, T0 + np.arange(len(f)) * .005, f); c = int((T0 + T1) / 2 * SR); P = per(c); c = c - int(P) + int(np.argmax(lp[c - int(P):c + int(P)])); marks = [c]
    for d in (1, -1):
        m = c
        while True:
            P = per(m); g = m + d * P; w = int(P * .18); lo = int(g) - w
            if lo < T0 * SR + 200 or lo + 2 * w > min(T1 * SR, len(x) - 1200): break
            seg = lp[lo:lo + 2 * w + 1]; m = lo + int(np.argmax(seg)); marks.append(m) if d > 0 else marks.insert(0, m)
    M = np.array(marks, float); i = M.astype(int); y0, y1, y2 = lp[i - 1], lp[i], lp[i + 1]; M += np.clip(.5 * (y0 - y2) / (y0 - 2 * y1 + y2 - 1e-12), -.5, .5); return x.astype(np.float32), M, f, T0
def build():
    os.makedirs(CAT, exist_ok=True); out = []
    for f in sorted(glob.glob(RAW + '/*long*.wav')):
        b = os.path.basename(f)[:-4].lower().split('_'); 
        if len(b) < 4 or b[-1] not in 'aeiou' or b[2] not in ('pp', 'straight', 'forte', 'messa'): continue
        q = analyse(f)
        if q is None: print('skip', b); continue
        x, M, f0, T0 = q; 
        if len(M) < 120: continue
        a, z = int(M[0]), int(M[-1]); h = x[a:z]; n = len(h) // 2400; e = to_db(np.sqrt((h[:n * 2400] ** 2).reshape(n, -1).mean(1))); mid = np.where(e > np.percentile(e, 80) - 10)[0]; s0, s1 = a + mid[0] * 2400 + 4800, a + (mid[-1] + 1) * 2400 - 7200
        if s1 - s0 < SR: continue
        P = np.diff(M); per = np.concatenate([P, P[-1:]]); d = 1200 * np.log2(SR / per / np.median(SR / per)); sp = np.abs(np.fft.rfft(h[len(h) // 3:len(h) // 3 + 32768] * np.hanning(min(32768, len(h) - len(h) // 3)) if len(h) // 3 + 32768 <= len(h) else h, 65536)); fr = np.fft.rfftfreq(65536, 1 / SR)
        k = len(out); np.save(f'{CAT}/{k:03d}.npy', x); np.save(f'{CAT}/{k:03d}m.npy', M); noise = to_db(np.sqrt((x[:max(2400, a - 9600)] ** 2).mean())) if a > 14400 else None
        out.append(dict(k=k, who=b[0], how=b[2], vowel=b[-1], midi=round(float(69 + 12 * np.log2(np.median(SR / per) / 440)), 2), level=round(float(to_db(np.sqrt((x[s0:s1] ** 2).mean()))), 1), hold=[int(s0), int(s1)], n=len(x), shake=round(float(np.std(d)), 1), rough=round(float(np.median(np.abs(np.diff(P))) / np.median(P) * 100), 2), noise=None if noise is None else round(float(noise), 1)))
    json.dump(out, open(CAT + '.json', 'w'), indent=0); print(len(out), 'takes of', len({q['who'] for q in out}), 'singers')
    for w in sorted({q['who'] for q in out}, key=lambda s: (s[0], int(s[1:]))): t = [q for q in out if q['who'] == w]; print(f"  {w:4s} {len(t):2d} takes, notes {min(q['midi'] for q in t):.1f}..{max(q['midi'] for q in t):.1f}  middle {np.median([q['midi'] for q in t]):.1f}  shake {np.median([q['shake'] for q in t]):.0f} cents")

@functools.lru_cache(1)
def takes(): return [q for q in json.load(open(CAT + '.json')) if not q.get('bad')]
@functools.lru_cache(300)
def tape(k): return np.load(f'{CAT}/{k:03d}.npy'), np.load(f'{CAT}/{k:03d}m.npy')
@njit(cache=True, fastmath=True)
def _sing(x, M, sm, am, frac_lo, frac_hi, n, K, T, P):
    """Lay one two-period piece of the recording at every synthesis mark."""
    out = np.zeros(n, np.float32); L = len(x)
    for i in range(len(sm)):
        k = am[i]; pa = (M[min(k + 1, len(M) - 1)] - M[max(k - 1, 0)]) / (min(k + 1, len(M) - 1) - max(k - 1, 0)); c = sm[i]; a = int(np.ceil(c - pa)); b = int(np.floor(c + pa)); g = 0.0; ps = (sm[min(i + 1, len(sm) - 1)] - sm[max(i - 1, 0)]) / max(1, min(i + 1, len(sm) - 1) - max(i - 1, 0)); g = np.sqrt(ps / pa) if ps < pa else 1.0
        for j in range(max(a, 0), min(b, n - 1) + 1):
            u = (j - c) / pa; w = 0.5 + 0.5 * np.cos(np.pi * u); p = M[k] + (j - c); q = int(np.floor(p)); f = (p - q) * P; z = int(f); r = f - z
            if q < T or q >= L - T: continue
            s = 0.0
            for t in range(T): s += x[q - T // 2 + 1 + t] * (K[z, t] * (1 - r) + K[z + 1 if z < P else z, t] * r)
            out[j] += s * w * g
    return out
def voice(who, pitch, t, dur, dyn, vowels='ua', att=0.35, rel=0.5, vib=(5.2, 14, 0.9), wander=5.0, seed=0, breath=0.0, frm=None, rng=None):
    """One person, one note, mono. pitch: midi. dyn: 0..1 or [(seconds, 0..1)]. vowels: soft one first, loud one last."""
    rng = rng or np.random.default_rng(seed + hash((who, round(pitch, 2), round(t, 2))) % 99991 if False else seed + int(who[1:]) * 131 + (7 if who[0] == 'm' else 0) + int(pitch * 17) + int(t * 100)); n = int((dur + rel + .1) * SR); T = np.arange(n) / SR
    d = np.full(n, float(dyn)) if np.isscalar(dyn) else np.interp(T, [p[0] for p in dyn], [p[1] for p in dyn])
    kn = rng.normal(0, 1, 3 + int(n / SR / .22)); kn = np.convolve(np.pad(kn, 1, mode='edge'), [.25, .5, .25], 'valid'); drift = np.interp(np.arange(n), np.linspace(0, n, len(kn)), kn) * wander; ph = np.cumsum(vib[0] * (1 + .05 * np.sin(2 * np.pi * .4 * T + rng.uniform(0, 6)))) / SR * 2 * np.pi + rng.uniform(0, 6); cents = drift + rng.normal(0, wander * .4) + vib[1] * np.sin(ph) * np.clip((T - vib[2]) / .8, 0, 1) - 28 * np.exp(-T / .07)
    if frm is not None: cents += np.clip((frm - pitch) * 100, -700, 700) * np.exp(-(T / .07) ** 2)
    f = 440 * 2 ** ((pitch - 69 + cents / 100) / 12); mine = [q for q in takes() if q['who'] == who]; cum = np.cumsum(f) / SR; sm = np.interp(np.arange(1, int(cum[-1])), cum, np.arange(n)); out = np.zeros(n, np.float32)
    soft = min((q for q in mine if q['how'] in ('pp', 'straight', 'messa')), key=lambda q: abs(q['midi'] - pitch) * (1.7 if pitch > q['midi'] else 1) + 6 * (q['vowel'] != vowels[0]) + 1.5 * (q['how'] != 'pp') + q['shake'] * .035); loud = min((q for q in mine if q['how'] in ('forte', 'straight', 'messa')), key=lambda q: abs(q['midi'] - pitch) * (1.7 if pitch > q['midi'] else 1) + 6 * (q['vowel'] != vowels[-1]) + 1.5 * (q['how'] != 'forte') + q['shake'] * .035)
    u = np.clip((d - .28) / .5, 0, 1)
    for q, g in ((soft, np.cos(u * np.pi / 2)), (loud, np.sin(u * np.pi / 2))):
        if g.max() < .02: continue
        x, M = tape(q['k']); a, b = np.searchsorted(M, q['hold']); b = min(b, len(M) - 2); a = max(a, 1); L = b - a; per = np.median(np.diff(M)); step = np.diff(np.concatenate([sm[:1], sm])) / per; pos = np.cumsum(step) + rng.uniform(0, L * .25); tri = np.abs((pos + L) % (2 * L) - L); am = (a + np.clip(L - tri if rng.random() < 0 else tri, 0, L - 1)).astype(np.int64)
        y = _sing(x, M, sm, am, 0., 0., n, _KERNEL, _T, _P); out += y * db(-23 - q['level']) * g.astype(np.float32)
    A = int(att * SR); E = np.ones(n); E[:A] = np.sin(np.linspace(0, np.pi / 2, A)) ** 1.6; o = int(dur * SR); R = int(rel * SR); E[o:o + R] *= np.cos(np.linspace(0, np.pi / 2, len(E[o:o + R]))) ** 1.5; E[o + R:] = 0; out *= (E * db(-26 * (1 - d) ** 1.1)).astype(np.float32); 
    soft = np.clip((.3 - d) / .3, 0, 1) + (1 - np.minimum(1, T / max(att, .05))) * .5
    out = sweep(out[:, None], 11000 * .25 ** np.clip(soft, 0, 1), .6)[:, 0]
    if breath: out += (sweep(noise(n / SR, int(rng.integers(1e6)))[:n, :1], np.full(n, 2400.), .8, 'bp')[:, 0] * E * np.sqrt(np.maximum(d, 0)) * breath).astype(np.float32)
    return out

RANGE = {'s': (60, 84), 'a': (53, 74), 't': (47, 69), 'b': (38, 62)}
def who_can(pitch, reach=7.5):
    """Singers in order of how close their own long note was to this one."""
    m = {}; [m.setdefault(q['who'], []).append(q['midi']) for q in takes()]; r = [(min(abs(p - pitch) for p in v) + (0 if w[0] == ('f' if pitch >= 57 else 'm') else 2.5 if abs(pitch - 59) < 6 else 30), w) for w, v in m.items()]; return [w for c, w in sorted(r) if c < reach]
def choir(pitch, t, dur, dyn, n=8, vowels='ua', spread=0.8, seed=0, together=0.05, avoid=(), **kw):
    """n singers on one note. Returns (stereo, start)."""
    rng = np.random.default_rng(seed + int(pitch * 10) + int(t * 50)); ws = [w for w in who_can(pitch) if w not in avoid] or who_can(pitch, 40)[:4]; out = silence(dur + 1.6)
    for i in range(n):
        w = ws[i % len(ws)]; late = abs(rng.normal(0, together)) + (0 if i < len(ws) else .012); y = voice(w, pitch + (0 if i < len(ws) else rng.normal(0, .05)), t, dur + rng.normal(0, together), dyn, vowels, seed=seed + i * 17, wander=kw.get('wander', 7), vib=(rng.uniform(4.8, 5.8), rng.uniform(6, 20), rng.uniform(.4, 1.2)), att=kw.get('att', .45) * rng.uniform(.8, 1.2), rel=kw.get('rel', .5) * rng.uniform(.8, 1.2)); add(out, place(stereo(y), spread * (2 * ((i * .618 + rng.uniform(-.05, .05)) % 1) - 1), far=rng.uniform(.1, .4)), late, 1 / np.sqrt(n))
    return out, t
if __name__ == '__main__': build()
