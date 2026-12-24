"""What an ear would complain of first, measured: `python ears.py [score folder [cuts]]`. Loudness by shot (stereo, mono, telephone), the master's hand, the bands, the first and the second voice of 25 against all the rest,
the horns note by note, how alike repeated strokes are, clicks and cliffs, tuning by part, the glass that climbs alone, the grind of 20 and 28."""
import sys, json, glob, numpy as np, soundfile as sf, scipy.signal as ss, pyloudnorm as pl
from place import HERE, STUDIO
R = sys.argv[1] if len(sys.argv) > 1 else HERE; SR = 48000
if len(sys.argv) > 2: CUT = json.load(open(sys.argv[2]))
else: from falls import CUT
I = json.load(open(R + '/work/score.json')); S = [tuple(q) for q in I['score']]; fam = I['family']; X = sf.read(R + '/score.wav', dtype='float32')[0]; END = CUT['end'] / 24; _c = {}
def part(k):
    if k not in _c: _c.clear() if len(_c) > 6 else None; _c[k] = sf.read(f'{R}/stems/parts/{fam[k]}-{k}.wav', dtype='float32')[0]
    return _c[k]
db = lambda x: 20 * np.log10(np.maximum(np.abs(x), 1e-9)); hz = lambda p: 440 * 2 ** ((p - 69) / 12); NN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']; nm = lambda p: f'{NN[int(round(p)) % 12]}{int(round(p)) // 12 - 1}'
def K(y):
    for g in pl.Meter(SR)._filters.values(): y = ss.lfilter(g.b, g.a, y, axis=0)
    return y
def st(x): p = K(x.astype(float)) ** 2; p = p.sum(1) if p.ndim > 1 else 2 * p; c = np.concatenate([[0], np.cumsum(p)]); return lambda a, b: -.691 + 10 * np.log10(max(1e-12, (c[int(min(b, END) * SR)] - c[int(max(a, 0) * SR)]) / ((b - a) * SR)))
print('=== loudness by shot: stereo, mono against it, on a telephone (280 to 9000 Hz, one ear)')
mono = X.mean(1); Ls, Lm, Lp = st(X), st(mono), st(ss.sosfilt(ss.butter(4, [280, 9000], 'band', fs=SR, output='sos'), mono)); C = list(CUT.items()); row = []
for (n, a), (_, b) in zip(C, C[1:]): row.append(f'{n:4s}{Ls(a / 24, b / 24):6.1f}{Lm(a / 24, b / 24) - Ls(a / 24, b / 24):+5.1f}{Lp(a / 24, b / 24):6.1f}')
print('\n'.join('   '.join(row[i:i + 5]) for i in range(0, len(row), 5)))
z = [('burst 16a-18b', '16a', '18c', 0, 0), ('glass alone', '18c', '20a', 0, 0), ('20c from the E flat', '20c', '21', 46, 0), ('the run 25a-c', '25a', '25d', 0, 0), ('the run 25d-f', '25d', '25g', 0, 0), ('the ground 27', '27', '28', 0, -6), ('under water', '01b', '03', 24, 0), ('under water, after the splash', '01b', '03', 38, 0)]
print('  '.join(f'{k}: {Ls((CUT[a] + p) / 24, (CUT[b] + q) / 24):.1f}/{Lp((CUT[a] + p) / 24, (CUT[b] + q) / 24):.1f}' for k, a, b, p, q in z), ' (stereo/telephone)')
print('=== bands, dB against the whole'); B = [(20, 45), (45, 90), (90, 180), (180, 350), (350, 700), (700, 1400), (1400, 2800), (2800, 5600), (5600, 11000), (11000, 20000)]; print(' ' * 10, ' '.join(f'{b:>6d}' for _, b in B))
for k, a, b, p, q in z[:1] + z[2:6]:
    f, P = ss.welch(X[(CUT[a] + p) * 2000:(CUT[b] + q) * 2000], SR, nperseg=8192, axis=0); P = P.sum(1); print(f'{k[:20]:20s}', ' '.join(f'{10 * np.log10(P[(f >= lo) & (f < hi)].sum() / P.sum()):6.1f}' for lo, hi in B))
N = 1 << 16; F = np.fft.rfftfreq(N, 1 / SR)
def spec(m, a, b): s = m[int(a * 2000):int(b * 2000)]; return np.abs(np.fft.rfft(s * np.hanning(len(s)), N)) ** 2
def against(group, key, A, B_, title, alone=()): # partial by partial, each in its own critical band
    m = sum(part(g).mean(1).astype(float) for g in group); r = X.mean(1).astype(float) - m; o = []
    for p, t, l, k in sorted(S, key=lambda q: q[1]):
        a, b = t * 24, (t + l) * 24
        if k != key or not A - 2 <= a < B_ or b - a < 3: continue
        a1 = a + min(4, (b - a) * .25); b1 = min(b - .5, a + 30); P, Q = spec(m, a1, b1), spec(r, a1, b1); v = []
        for h in range(1, 11):
            c = hz(p) * h; e = 24.7 * (4.37 * c / 1000 + 1)
            if c > 9000: break
            w = (F > c - e / 2) & (F < c + e / 2); v.append((10 * np.log10(P[w].sum() / (Q[w].sum() + 1e-12) + 1e-12), 10 * np.log10(P[w].sum() + 1e-12)))
        top = max(q[1] for q in v); n = [h + 1 for h, q in enumerate(v) if q[0] > -3 and q[1] > top - 35]; o.append(f"{a:.0f} {nm(p)} {' '.join(f'{q[0]:+.0f}' for q in v[:6])} | {len(n)}, of them {len([h for h in n if hz(p) * h > 280])} on a telephone")
    print(title); [print('   ', q) for q in o]
print('=== a voice against everything else: its first six partials (dB, each in its own critical band) | how many stand out (more than -3 dB)')
against(['horns', 'trumpets', 'violins', 'violins2'], 'horns', CUT['25a'] - 20, CUT['28'], 'the tune in 25 and 27, all who play it')
if 'horns2' in fam: against(['horns2', 'trombones', 'second'], 'horns2', CUT['25a'], CUT['27'], 'the second voice of the round in 25, all who have it'); against(['trumpets'], 'trumpets', CUT['27'], CUT['28'], '27: the trumpets'); against(['violins', 'choir'], 'violins', CUT['27'] + 30, CUT['28'], '27: the third entry')
against(['second'], 'second', CUT['05'] - 84, CUT['05'], '04'); against(['second'], 'second', CUT['30'] + 40, CUT['31'], '30: the second voice'); against(['singer'], 'singer', CUT['29'], CUT['31'], '29 and 30: the singer'); against(['singer'], 'singer', CUT['31'], CUT['31'] + 50, '31')
print('=== the horns note by note, level (dB)'); h = part('horns'); prev = None; o = []
for p, t, l, k in sorted(S, key=lambda q: q[1]):
    if k == 'horns' and t * 24 >= CUT['25a'] - 20: s = h[int((t + min(.1, l / 4)) * SR):int((t + l) * SR)]; v = float(db(np.sqrt((s ** 2).mean()))); o.append(f'{t * 24:.0f} {nm(p)} {v:.1f}' + (f' ({v - prev:+.1f})' if prev is not None else '')); prev = v
print('  ' + ', '.join(o))
print('=== is it the same recording again (1.00 = the same): the middle of all pairs, the most alike')
def alike(p, T, b=.18, hp=None):
    x = part(p).mean(1).astype(float); x = ss.sosfiltfilt(ss.butter(3, hp, 'high', fs=SR, output='sos'), x) if hp else x; W = [x[int(f * 2000):int(f * 2000 + b * SR)] for f in T]; W = [w - w.mean() for w in W]; n = len(W); C_ = [np.abs(ss.fftconvolve(W[i], W[j][::-1])[len(W[i]) - 720:len(W[i]) + 720]).max() / np.sqrt((W[i] ** 2).sum() * (W[j] ** 2).sum() + 1e-20) for i in range(n) for j in range(i + 1, n)]; near = [np.abs(ss.fftconvolve(W[i], W[i + 1][::-1])[len(W[i]) - 720:len(W[i]) + 720]).max() / np.sqrt((W[i] ** 2).sum() * (W[i + 1] ** 2).sum() + 1e-20) for i in range(n - 1)]; return f'{np.median(C_):.2f}, {max(C_):.2f}; one and the next {np.median(near):.2f}'
r = CUT['25a']; bt = [CUT[n] for n in ('16a', '16b', '16c', '17a', '17b', '18a', '18b')]; ac = [r + k for k in (0, 18, 30, 36, 54, 66, 78, 90, 102, 120, 132)]
for t, p, T in (('burst', 'drum', bt), ('burst', 'timpani', bt), ('burst', 'planks', bt), ('the run', 'drum', ac), ('the run', 'timpani', ac), ('the run', 'planks', ac), ('between the beats', 'planks', list(range(r + 3, r + 141, 6))), ('07 to 13', 'planks', [402, 420, 438, 456, 528, 564, 600, 636, 672, 792, 810, 828]), ('the run', 'violins', list(range(r, r + 140, 6)))): print(f'  {p:8s} {t:18s} {alike(p, T)}' + (f'   above 150 Hz: {alike(p, T, hp=150)}' if p in ('drum', 'timpani') else ''))
sp = [q for q in S if q[3] == 'violas' and r <= q[1] * 24 < r + 140 and q[2] * 24 <= 6.1]; print('  short violas in the run: every written stroke lies within ±14 ms of its place (by the code)', len(sp))
print('=== breaks in the wave (frame, how many times its neighbours, dB of the break, level before, after), and what is cut off while loud (frame, before, 20 ms after)')
def breaks(x):
    x = x.astype(float); d = np.abs(np.diff(x, 3, axis=0)).max(1); h = 48; k = len(d) // h; D = d[:k * h].reshape(k, h).max(1); med = ss.medfilt(D, 41); lev = np.sqrt((x[:k * h] ** 2).sum(1).reshape(k, h).mean(1)); q = D / (med + 3e-6); o = []
    for j in np.flatnonzero((q > 25) & (D > 2e-4)):
        a = lev[max(0, j - 10):j - 1].mean() if j > 2 else 0; b = lev[j + 2:j + 12].mean()
        if b < a * 1.2 + 1e-6: o.append((round(j * h / 2000, 1), round(float(q[j])), round(float(db(D[j]))), round(float(db(a))), round(float(db(b)))))
    m = []; [m.append(q) for q in sorted(o, key=lambda q: -q[1]) if all(abs(q[0] - z[0]) > 1.5 for z in m)]
    e = db(np.sqrt((x[:len(x) // 480 * 480] ** 2).sum(1).reshape(-1, 480).mean(1))); g = []
    for j in range(2, len(e) - 2):
        if e[j - 1] > -48 and e[j + 1] < e[j - 1] - 16 and e[j - 2] - e[j - 1] < 4 and (not g or j * .24 - g[-1][0] > 1): g.append((round(j * .24, 1), round(float(e[j - 1])), round(float(e[j + 1]))))
    return m[:6], g[:12]
print('  whole mix', *breaks(X)); [print(f'  {p:9s}', *b) for p in sorted(fam) for b in [breaks(part(p))] if (b[0] or b[1]) and np.abs(part(p)).max() > 1e-5]
print('=== tuning by part (cents from what is written)'); N2 = 1 << 17; F2 = np.fft.rfftfreq(N2, 1 / SR)
for k in sorted({q[3] for q in S}):
    m = part(k).mean(1).astype(float); res = []
    for p, t, l, kk in S:
        a, l = t * 24, l * 24
        if kk != k or (l < 6 and k not in ('flute', 'singer')): continue
        a1 = a + min(3, l * .25); b1 = min(a + l - 1, a + 40); s = m[int(a1 * 2000):int(b1 * 2000)]
        if len(s) < 3000 or np.abs(s).max() < 1e-5: continue
        P = np.abs(np.fft.rfft(s * np.hanning(len(s)), N2)); top = db(P[(F2 > 40) & (F2 < 6000)].max()); q = []
        for h_ in range(1, 9):
            c = hz(p) * h_; i = np.flatnonzero((F2 >= c * 2 ** (-70 / 1200)) & (F2 <= c * 2 ** (70 / 1200)))
            if len(i) < 3: continue
            j = i[np.argmax(P[i])]
            if j in (i[0], i[-1]) or db(P[j]) < top - 35: continue
            q.append((1200 * np.log2(F2[j] / c), P[j]))
        if q: q = np.array(q); res.append((float((q[:, 0] * q[:, 1]).sum() / q[:, 1].sum()), round(a), nm(p)))
    if res: v = np.array([r_[0] for r_ in res]); print(f'  {k:9s} {len(v):3d} notes, middle {np.median(v):+5.1f}, spread {np.std(v):4.1f}, worst', [(b, c, round(a)) for a, b, c in sorted(res, key=lambda q: -abs(q[0]))[:3]])
print('=== the glass that climbs alone: the new note against the loudest older one, in the glass; and against the loudest thing from 300 to 4000 Hz in the mix (dB)'); g = part('glass').mean(1).astype(float); x = X.mean(1).astype(float); old = []; o = []
for n, p in zip(('16a', '16b', '16c', '17a', '17b', '18a', '18b', '18c', '18d', '18e'), (74, 77.16, 81.02, 84.18, 75.12, 77.16, 78.98, 81.02, 82.14, 84.18)):
    a = CUT[n]; f = lambda m, q: db(np.sqrt(spec(m, a + .5, a + 6)[(F > hz(q) * .985) & (F < hz(q) * 1.015)].max())); P = spec(x, a + .5, a + 6)[(F > 300) & (F < 4000)]
    if n in ('18a', '18b', '18c', '18d', '18e'): o.append(f'{n} {nm(p)} {f(g, p) - max(f(g, q) for q in old if abs(q - p) > .5):+.1f} {f(x, p) - db(np.sqrt(P.max())):+.1f}')
    old.append(p)
print('  ' + '   '.join(o))
sys.path.insert(1, STUDIO)
from rough import rough
f = lambda a, b: rough(X, a / 24, b / 24); c, q = CUT['20c'], CUT['28']; print('=== grind, measured in the mix (Plomp and Levelt): one chord', f(c - 78, c - 52), ' both at once', f(c + 14, c + 42), ' from the E flat on', f(c + 58, c + 92), ' 27', f(CUT['27'] + 24, CUT['27'] + 74), ' the map', f(q + 34, q + 64))
