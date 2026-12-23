"""Narration, score and sound together, then levelled for the web (-14 LUFS, true peak under -1 dB)."""
import io, json, zipfile, numpy as np, soundfile as sf, subprocess, re
from band import *
TAKES = zipfile.ZipFile('takes.zip'); D = 106.0; V = [(v['id'], v['at']) for v in json.load(open('plan.json'))['voice']]
music, _ = sf.read('build/audio/music.wav', dtype='float32'); fx, _ = sf.read('build/audio/sfx.wav', dtype='float32'); n = int(D * SR); fit = lambda a: np.pad(a, ((0, max(0, n - len(a))), (0, 0)))[:n]; music, fx = fit(music), fit(fx)
bus = np.zeros((n, 2), np.float32); act = np.zeros(n, np.float32); cues = []
for k, t in V:
    a, sr = sf.read(io.BytesIO(TAKES.read(f'{k}.flac')), dtype='float32'); P = .925; m = len(a); up = resample_poly(a, 2, 1); q = np.arange(0, len(up) - 2, P); j = q.astype(int); f = q - j; a = up[j] * (1 - f) + up[j + 1] * f  # a little lower and slower: an older voice
    a = bp(a[:, None], 75, None)[:, 0]; lo = bp(a[:, None], 110, 260)[:, 0]; pr = bp(a[:, None], 2600, 5200)[:, 0]; a = a + .30 * lo + .28 * pr
    # tame the esses: whatever is above 3 kHz may not stand above a third of the voice's own level
    from scipy.signal import butter, sosfiltfilt
    hs = sosfiltfilt(butter(3, 3000, 'high', fs=SR, output='sos'), a); ev = np.sqrt(np.convolve(a ** 2, np.ones(960) / 960, 'same')); lv = np.sqrt((a[ev > .02] ** 2).mean()); eh = np.sqrt(np.convolve(hs ** 2, np.ones(240) / 240, 'same')) + 1e-6; gh = np.minimum(1, .30 * lv / eh); gh = np.convolve(gh, np.hanning(300) / np.hanning(300).sum(), 'same'); a = a - hs * (1 - gh)
    e = np.sqrt(np.convolve(a ** 2, np.ones(960) / 960, 'same')) + 1e-6; T = .09; g = np.where(e > T, (e / T) ** -.45, 1); g = np.convolve(g, np.ones(1200) / 1200, 'same'); a = a * g; r = np.sqrt((a[e > .02] ** 2).mean()); a = np.tanh(a / r * .125 * 1.15) / 1.15; i = int(t * SR); a = a[:n - i]; bus[i:i + len(a)] += a[:, None]; act[max(0, i - int(.12 * SR)):i + len(a) - 2000] = 1; cues.append((k, t, round(t + len(a) / SR, 2)))
print(cues); w = int(.16 * SR); d = fftconvolve(act, np.hanning(w) / np.hanning(w).sum(), 'same'); rel = int(.5 * SR); d2 = fftconvolve(act, np.exp(-np.arange(rel) / rel * 4) / np.exp(-np.arange(rel) / rel * 4).sum())[:n]; d = np.clip(np.maximum(d, d2), 0, 1)[:, None].astype(np.float32)
IR = hall(2.2, .03, 5200, 5); vo = bus * 1.18 + wet(bus, IR) * .13
y = music * .62 * (1 - .52 * d) + fx * .62 * (1 - .40 * d) + vo
for nm, z in (('music', music * .62), ('fx', fx * .62), ('voice', vo)): print(nm, ' '.join(f'{20 * np.log10(np.sqrt((z[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9):6.1f}' for a, b in ((0, 9), (9, 15), (18, 30), (30, 35), (36, 39), (39, 45), (49.5, 54), (60, 66), (66, 69.5), (69.5, 72.5), (75, 81), (85.5, 93), (93, 97), (102, 106))))
def limit(y, c=.86, H=32):
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    p = np.abs(y).max(1); m = len(p) // H * H; pk = maximum_filter1d(np.append(p[:m].reshape(-1, H).max(1), p[m:].max(initial=0)), 13); g = np.minimum(1, c / np.maximum(pk, 1e-9)); q = np.exp(-H / (.14 * SR)); s = 1.; o = np.empty_like(g)
    for i, v in enumerate(g): s = v if v < s else v + (s - v) * q; o[i] = s
    o = uniform_filter1d(o, 7); return y * np.interp(np.arange(len(y)), (np.arange(len(o)) + .5) * H, o)[:, None].astype(np.float32)
def lufs(f): o = subprocess.run(['ffmpeg', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', o)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+)', o)[-1]), float(re.findall(r'LRA:\s+([\d.]+)', o)[-1])
g = 1.
for _ in range(3): z = limit(y * g); sf.write('build/audio/mix.wav', z.astype(np.float32), SR, subtype='PCM_24'); I, P, R_ = lufs('build/audio/mix.wav'); print('integrated', I, 'LUFS, true peak', P, 'dB, range', R_); g *= 10 ** ((-14.5 - I) / 20)
