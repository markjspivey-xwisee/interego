"""Measures what was rendered, since nobody here can hear it: loudness, peaks, that the stems add up, every named moment against its frame, the silences, clicks, tuning, and pictures."""
import json, sys, re, subprocess
from desk import *
from truth import ebu, faults, in_tune, thirds
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from falls import CUT
x = load(HERE + '/score.wav'); info = json.load(open(HERE + '/work/score.json')); n = len(x)
q = sf.info(HERE + '/score.wav'); print('file', q.samplerate, q.subtype, q.channels, 'channels', q.frames, 'samples =', q.frames / SR, 's')
e = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', HERE + '/score.wav', '-filter_complex', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], capture_output=True, text=True).stderr; print('ffmpeg R128:', ' '.join(re.findall(r'(?:I|LRA|Peak):\s+-?[\d.]+ \w+', e)), '| true peak x4 here', round(float(true_peak(x)), 2))
st = {k: sf.read(f'{HERE}/stems/{k}.wav', dtype='float64')[0] for k in STEMS}; full = sf.read(HERE + '/score.wav', dtype='float64')[0]; r = full - sum(st.values()); print('stems against score: largest difference', round(float(to_db(np.abs(r).max())), 1), 'dB'); print('stems LUFS:', {k: round(float(lufs(v)), 1) for k, v in st.items()}, 'peaks', {k: round(float(to_db(np.abs(v).max())), 1) for k, v in st.items()})
print('glue at most', round(info['glue'], 1), 'limiter at most', round(info['limiter'], 1), 'dB, more than half a dB for', round(info['limiter_time'] * 100, 2), '% of the time')
# loudness by shot
import pyloudnorm as pl
b, a = None, None; mt = pl.Meter(SR); y = x.astype(np.float64).copy()
for f in mt._filters.values(): y = ss.lfilter(f.b, f.a, y, axis=0)
pw_ = (y ** 2).sum(1); cs = np.concatenate([[0], np.cumsum(pw_)]); L = lambda a, b: -.691 + 10 * np.log10(max(1e-12, (cs[int(b * SR)] - cs[int(a * SR)]) / ((b - a) * SR)))
names = list(CUT); print('shot loudness (LUFS over the shot, loudest 0.4 s, peak dBFS):'); print('  ' + '\n  '.join('   '.join(f'{s}: {L(CUT[s] / 24, CUT[t] / 24):6.1f} {max(L(u, u + .4) for u in np.arange(CUT[s] / 24, max(CUT[s] / 24 + .01, CUT[t] / 24 - .4), .1)):6.1f} {float(to_db(np.abs(x[CUT[s] * 2000:CUT[t] * 2000]).max())):6.1f}' for s, t in list(zip(names, names[1:]))[i:i + 4]) for i in range(0, len(names), 4)))
# silences
h = 480; pk = np.abs(x[:n // h * h]).reshape(-1, h * 2).max(1); quiet = to_db(pk) < -72; z = np.flatnonzero(np.diff(np.concatenate([[0], quiet.astype(int), [0]]))); print('stillness (under -72 dBFS), in frames:', [(round(a * .24, 1), round(b * .24, 1), round(float(to_db(pk[a:b].max())), 0)) for a, b in zip(z[::2], z[1::2]) if (b - a) >= 12])
# cues: rise in the named part, looked for within +-5 frames
P = {}; late = []
for f, what, part in info['cues']:
    if part == 'gate': w = np.abs(x).max(1); i = int(f * 2000); print(f'  frame {f:6.1f}  {what}: {to_db(np.sqrt((x[i - 2400:i] ** 2).mean())):.1f} dB before, {to_db(np.abs(x[i + 1200:i + 2 * SR // 2]).max()):.0f} dB peak from 25 ms after'); continue
    fam = info['family'][part]; P.setdefault(part, load(f'{HERE}/stems/parts/{fam}-{part}.wav')); m = P[part].mean(1); a = max(0, int((f - 7) * 2000)); s = m[a:int((f + 9) * 2000)]
    if part in ('singer', 'second', 'horns', 'violins', 'cello1', 'flute', 'basses', 'lows', 'men', 'left', 'right', 'violin1', 'horns2', 'trumpets', 'afar') or 'home' in what: # soft things: when do they reach half of where they are going
        E = np.sqrt(np.convolve(s ** 2, np.ones(960) / 960, 'same') + 1e-14); base = np.median(E[:int(3 * 2000)]); top = E.max(); W = 8192; S1 = np.abs(np.fft.rfft(m[max(0, a - W):a + 8000][-W:] * np.hanning(W)))
        F = ss.stft(s, SR, nperseg=1024, noverlap=896)[2]; mag = np.log1p(3e4 * np.abs(F)); fl = np.maximum(0, np.diff(mag, axis=1)).sum(0); fl = np.convolve(fl, np.ones(5) / 5, 'same'); t = (np.arange(len(fl)) * 128 + 128) / 2000 + a / 2000; k = np.argmax(fl * np.exp(-((t - f) / 4) ** 2)); got = t[k]
    else: h_ = 48; E = np.sqrt((s[:len(s) // h_ * h_].reshape(-1, h_) ** 2).mean(1)) + 1e-7; d = to_db(E); g = np.array([d[i:i + 6].max() - d[max(0, i - 12):i].mean() if i > 11 else 0 for i in range(len(d))]) * np.clip((d + 75) / 30, 0, 1); t = np.arange(len(d)) * h_ / 2000 + a / 2000; g *= np.exp(-((t - f) / 5) ** 2); k = np.argmax(g); got = t[k]
    late.append((round(float(got - f) * 1000 / 24, 0), f, what)); print(f'  frame {f:6.1f}  found {got:6.1f}  {(got - f) * 1000 / 24:+5.0f} ms  [{part}] {what}')
print('cues more than 40 ms off:', [q for q in late if abs(q[0]) > 40])
print('faults', faults(x)); v = full; d = np.abs(np.diff(v, 2, axis=0)).max(1); d = d[:(n - 480) // 240 * 240]; med = ss.medfilt(d.reshape(-1, 240).max(1), 21); jmp = d.reshape(-1, 240).max(1) / (med + 2e-5); print('sharpest edges (frame, times the usual):', sorted([(round(float(i * 240 / 2000), 1), round(float(jmp[i]), 0)) for i in np.argsort(-jmp)[:14]]))
mono = float(lufs(stereo(x.mean(1))) - lufs(x)); phone = float(lufs(steep(steep(stereo(x.mean(1)), 'hp', 300, 4), 'lp', 8000, 4)) - lufs(x)); print('in mono', round(mono + 0, 1), 'LU; on a phone', round(phone, 1), 'LU'); json.dump(late, open(HERE + '/work/cues.json', 'w'))
# pictures
def picture(a, b, png, w=26):
    s = x[int(a * 2000):int(b * 2000)]; fig, ax = plt.subplots(3, 1, figsize=(w, 13), gridspec_kw=dict(height_ratios=[1, 2.6, 1]), sharex=True); t = a + np.arange(len(s)) / 2000; k = max(1, len(s) // 12000); u = s[:len(s) // k * k].reshape(-1, k, 2); ax[0].fill_between(t[::k][:len(u)], u.min((1, 2)), u.max((1, 2)), lw=0, color='#246'); ax[0].set_ylim(-1, 1)
    f, tt, Z = ss.stft(s.mean(1), SR, nperseg=8192, noverlap=8192 - 2048 if b - a > 700 else 8192 - 1024); ax[1].pcolormesh(a + tt * 24, f, to_db(np.abs(Z) + 1e-7), vmin=-105, vmax=-30, cmap='magma', shading='auto', rasterized=True); ax[1].set_yscale('log'); ax[1].set_ylim(28, 16000)
    sl = np.arange(max(a / 24, .2), b / 24 - .2, .05); ax[2].plot(sl * 24, [L(u - .2, u + .2) for u in sl], lw=.8, color='#999'); sl = np.arange(max(a / 24, 1.5), min(b / 24, CUT['end'] / 24 - 1.55), .1); ax[2].plot(sl * 24, [L(u - 1.5, u + 1.5) for u in sl], lw=1.8, color='#a30'); ax[2].set_ylim(-60, -5); ax[2].grid(alpha=.3)
    for c, v in CUT.items():
        if a <= v <= b: [z.axvline(v, color='#3a3' if z is not ax[1] else 'w', lw=.7) for z in ax]; ax[0].text(v + 1, .82, c, fontsize=9)
    ax[0].set_xlim(a, b); plt.tight_layout(); plt.savefig(png, dpi=50); plt.close()

for i, (a, b) in enumerate(((0, 480), (470, 940), (925, 1400), (1370, 1890), (1860, CUT['end']))): picture(a, b, f'{HERE}/work/part{i + 1}.png')
print('LTAS thirds:', {int(k): round(float(v), 0) for k, v in zip(*thirds(x))} if isinstance(thirds(x), tuple) else '')
picture(0, CUT['end'], HERE + '/work/all.png', 40)
