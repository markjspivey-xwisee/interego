"""Whether each sound lands on the moment it belongs to, and whether anything clicks or clips."""
import numpy as np, soundfile as sf
a, sr = sf.read('build/audio/mix.wav'); m = a.mean(1); H = 480; e = np.array([np.sqrt((m[i:i + H] ** 2).mean()) for i in range(0, len(m) - H, H)]) + 1e-6; db = 20 * np.log10(e)
from scipy.signal import stft
f, t, Z = stft(m, sr, nperseg=1024, noverlap=1024 - H); M = np.log1p(80 * np.abs(Z)); fl = np.maximum(0, np.diff(M, axis=1)).sum(0); fl = np.append(0, fl)
for n, w in (('creature ignites', 13.15), ('mirrel lands', 19.95), ('everything stops', 35.08), ('surge', 39.0), ('bell rings', 47.23), ('gameplay starts', 49.5), ('cairn goes up', 51.75), ('press', 52.88), ('cairn is real', 53.44), ('eyes light', 56.9), ('Unison breaks', 69.5), ('silence', 72.48), ('lantern bloom', 81.85), ('valley', 85.5), ('title', 93.0), ('fan pops', 104.72)):
    i = int(w * 100); s = slice(i - 15, i + 16); k = i - 15 + int(np.argmax(fl[s])); print(f'{n:17s} planned {w:6.2f}  loudest onset {k / 100:6.2f}  level before {db[i - 20:i - 4].mean():6.1f} after {db[i + 3:i + 20].mean():6.1f} dB')
d = np.abs(np.diff(a, axis=0)).max(1); d2 = np.abs(np.diff(m, 2)); big = np.where(d2 > .25)[0]; print('biggest sample jump', round(float(d.max()), 3), 'at', round(int(d.argmax()) / sr, 2), '| sharp corners', len(big), sorted({round(x / sr, 1) for x in big})[:12]); print('silence 72.7-74.8:', round(float(db[7270:7480].max()), 1), 'dB peak level; end', round(float(db[-30:].max()), 1)); print('clipped samples', int((np.abs(a) > .98).sum()))
