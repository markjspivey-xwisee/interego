"""Who is how loud where: K-weighted level of every part in every shot, for the parts within 30 dB of the loudest one there."""
import glob, os, sys
from desk import *
from falls import CUT
import pyloudnorm as pl
Q = 16000; mt = pl.Meter(Q); names = list(CUT); T = {}
for p in sorted(glob.glob(HERE + '/stems/parts/*.wav')):
    y = sf.read(p, dtype='float64')[0]; y = soxr.resample(y, SR, Q, 'QQ')
    for f in mt._filters.values(): y = ss.lfilter(f.b, f.a, y, axis=0)
    c = np.concatenate([[0], np.cumsum((y ** 2).sum(1))]); T[os.path.basename(p)[:-4].split('-')[1]] = [-.691 + 10 * np.log10(max(1e-12, (c[min(len(c) - 1, CUT[b] * Q // 24)] - c[CUT[a] * Q // 24]) / ((CUT[b] - CUT[a]) * Q / 24))) for a, b in zip(names, names[1:])]
for i, s in enumerate(names[:-1]):
    L = sorted(((v[i], k) for k, v in T.items()), reverse=True); print(s, end=' '); print('  '.join(f'{k} {v:.0f}' for v, k in L if v > L[0][0] - 26 and v > -62))
