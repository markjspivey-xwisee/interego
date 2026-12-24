"""What a composer who cannot hear needs to be told, without flattery.
  python truth.py mix.wav [--cues cues.json] [--stems dir] [--score score.json] [--out name]
cues.json: [[seconds, "what happens in the picture"], ...]   score.json: [[pitch(midi, may be a fraction), start, length, "part"], ...]
Prints a report and writes <name>.png and <name>.json. Every number that has a yardstick is shown beside it: two public-domain orchestral recordings, measured the same way."""
import sys, os, re, json, glob, subprocess, argparse, numpy as np
from dsp import *
from config import *

def ebu(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true:framelog=info', '-f', 'null', '-'], capture_output=True, text=True).stderr
    f = lambda k: float(m[-1]) if (m := re.findall(k, r)) else float('nan'); L = [(float(a), float(b), float(c)) for a, b, c in re.findall(r't:\s*([\d.]+)\s+TARGET:\S+ LUFS\s+M:\s*(-?[\d.]+|nan)\s+S:\s*(-?[\d.]+|nan)', r)]
    return dict(I=f(r'I:\s+(-?[\d.]+) LUFS'), LRA=f(r'LRA:\s+(-?[\d.]+) LU'), TP=f(r'Peak:\s+(-?[\d.]+) dBFS'), curve=L)
def stft(x, n=8192, h=1024):
    w = np.hanning(n); p = np.pad(x, (n // 2, n // 2)); k = 1 + (len(p) - n) // h; i = np.arange(k)[:, None] * h; o = np.empty((k, n // 2 + 1), np.float32)
    for a in range(0, k, 256): o[a:a + 256] = np.abs(np.fft.rfft(p[i[a:a + 256] + np.arange(n)] * w, axis=1)) * 2 / w.sum()
    return o
THIRDS = 25 * 2 ** (np.arange(0, 30) / 3)
def thirds(x):
    """Average spectrum in thirds of an octave, loud parts only (upper half of frames), level taken out."""
    S = (stft(x.mean(1)) ** 2 + stft((x[:, 0] - x[:, 1]) / 2) ** 2); f = np.fft.rfftfreq(8192, 1 / SR); e = S.sum(1); S = S[e >= np.median(e)].mean(0); o = np.array([S[(f >= c / 1.1225) & (f < c * 1.1225)].sum() if c > 30 else S[(f >= c / 1.1225) & (f < max(c * 1.1225, c + 6))].sum() for c in THIRDS]); o = 10 * np.log10(o + 1e-14); return o - 10 * np.log10((10 ** (o / 10)).sum())
def bark(f): return 13 * np.arctan(.00076 * f) + 3.5 * np.arctan((f / 7500) ** 2)
def excite(x, n=4096, h=2048):
    """Energy in 48 half-Bark bands, frame by frame, and what each frame's bands hide of one another."""
    S = stft(x.mean(1), n, h) ** 2 + stft((x[:, 0] - x[:, 1]) / 2, n, h) ** 2; f = np.fft.rfftfreq(n, 1 / SR); b = np.minimum((bark(f) * 2).astype(int), 47); B = np.zeros((len(S), 48)); [np.add(B[:, k], S[:, b == k].sum(1), out=B[:, k]) for k in range(48)]
    d = (np.arange(48)[:, None] - np.arange(48)[None, :]) / 2; sp = np.where(d >= 0, -d * 14, d * 27.0); return B, B @ (10 ** (sp / 10)).T
def width(x):
    m = stft(x.mean(1)) ** 2; s = stft((x[:, 0] - x[:, 1]) / 2) ** 2; f = np.fft.rfftfreq(8192, 1 / SR); return {f'{a}-{b}': round(float(10 * np.log10((s[:, (f >= a) & (f < b)].sum() + 1e-14) / (m[:, (f >= a) & (f < b)].sum() + 1e-14))), 1) for a, b in [(20, 120), (120, 500), (500, 2000), (2000, 8000), (8000, 16000)]}
def faults(x):
    o = []; 
    if not np.isfinite(x).all(): o.append('not a number somewhere')
    dc = np.abs(x.mean(0)).max(); o += [f'DC {to_db(dc):.0f} dB'] if dc > 1e-3 else []; cl = int((np.abs(x) > 0.9999).sum()); o += [f'{cl} samples at full scale'] if cl else []
    # a click: one or two samples that the samples round them do not foresee
    m = steep(x, 'hp', 7000, 4); e = np.abs(m).max(1); w = 240; k = len(e) // w; E = e[:k * w].reshape(k, w); pk = E.max(1); body = np.sort(E, 1)[:, int(w * .8)]; nb = np.minimum(np.roll(pk, 1), np.roll(pk, -1)); c = np.where((pk > db(-58)) & (pk > 9 * body) & (pk > 7 * nb))[0]
    clicks = [round(float((i * w + int(np.argmax(E[i]))) / SR), 3) for i in c]; h = 2400; k = len(x) // h; r = to_db(np.sqrt((x[:k * h] ** 2).reshape(k, -1).mean(1))); q = r < -60; sp = []; i = 0
    while i < k:
        if q[i]:
            j = i
            while j < k and q[j]: j += 1
            if j - i >= 6: sp.append((round(i * h / SR, 2), round(j * h / SR, 2), round(float(r[i:j].max()), 1)))
            i = j
        i += 1
    return o, clicks, sp
def onsets(x):
    """Moments when something new begins, to a millisecond or two: short-time energy in five bands rising faster than it was."""
    h = 48; out = np.zeros(len(x) // h); 
    for lo, hi in [(30, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 16000)]:
        y = ss.sosfilt(ss.butter(3, [lo, hi], 'band', fs=SR, output='sos'), x.mean(1)); e = to_db(np.sqrt(np.convolve(y ** 2, np.ones(240) / 240, 'same')[::h][:len(out)]) + 3e-4); d = np.maximum(0, e[15:] - e[:-15]); out[7:7 + len(d)] += np.maximum(0, d - 4)
    pk, _ = ss.find_peaks(out, height=8, distance=70); return [(round(float(p / 1000), 3), round(float(out[p]), 1)) for p in pk]
def partials(x, t0, t1, lo=55, hi=2500, floor=-45):
    m = x[int(t0 * SR):int(t1 * SR)].mean(1); n = len(m); N = 2 ** int(np.ceil(np.log2(n * 2))); S = to_db(np.abs(np.fft.rfft(m * np.blackman(n), N)) + 1e-12); f = SR / N; top = S[int(lo / f):int(hi / f)].max(); pk, _ = ss.find_peaks(S[:int(hi / f)], height=top + floor, prominence=9); o = []
    for p in pk:
        if p * f < lo: continue
        a, b, c = S[p - 1:p + 2]; o.append(((p + .5 * (a - c) / (a - 2 * b + c)) * f, S[p] - top))
    return o
UNPITCHED = ('foley', 'air', 'drums', 'sub', 'timpani', 'metal', 'bells', 'speech')
def in_tune(x, score, step=.5, win=1.0, tail=3.5):
    """Where the energy round each written partial really sits (vibrato and all), in cents from the note; and how much of what rings belongs to no written note, sounding or still dying away in the room."""
    T = len(x) / SR; n = int(win * SR); N = 4 * n; f = np.fft.rfftfreq(N, 1 / SR); W = np.blackman(n); m = x.mean(1); off = []; strange = belong = 0.; odd = {}
    for t in np.arange(0, T - win, step):
        now = [p for p, a, d, _ in score if a + .2 < t + win * .5 < a + d]; lately = [p for p, a, d, _ in score if a < t + win and a + d + tail > t]
        if not lately: continue
        X = np.abs(np.fft.rfft(m[int(t * SR):int(t * SR) + n] * W, N)) ** 2; hz = lambda p: 440 * 2 ** ((p - 69) / 12); want = np.array(sorted({hz(p) * k for p in lately for k in range(1, 17)})); top = X[(f > 60) & (f < 5000)].max()
        for p in set(now):
            for k in range(1, 7):
                F = hz(p) * k; g = np.abs(f - F) < max(F * .035, 5)
                if any(abs(1200 * np.log2(w / F)) < 130 and abs(1200 * np.log2(w / F)) > 4 for w in want) or X[g].max() < top * 1e-3: continue
                c = (X[g] * f[g]).sum() / X[g].sum(); off.append((1200 * np.log2(c / F), np.sqrt(X[g].sum()), p))
        for a, l in partials(x, t, t + win, floor=-26):
            e = 10 ** (l / 10) * top; c = np.abs(1200 * np.log2(a / want)).min()
            if c > 70 and np.abs(a - want).min() > 9: strange += e; odd.setdefault(int(round(12 * np.log2(a / 440) + 69)), []).append((round(float(t), 1), round(float(a), 1), round(float(l), 1)))
            else: belong += e
    if not off: return None
    c, w = np.array([q[0] for q in off]), np.array([q[1] for q in off]); P = {}
    for q in off: P.setdefault(round(q[2], 2), []).append(q)
    worst = sorted(((abs(np.average([a[0] for a in v], weights=[a[1] for a in v])), k) for k, v in P.items()), reverse=True)[:3]
    return dict(mean_abs_cents=round(float(np.average(np.abs(c), weights=w)), 1), lean_cents=round(float(np.average(c, weights=w)), 1), worst_notes=[(k, round(float(a), 1)) for a, k in worst], strange_share=round(float(strange / (strange + belong + 1e-20)), 4), strangers={k: v[:3] for k, v in sorted(odd.items(), key=lambda q: -sum(10 ** (a[2] / 10) for a in q[1]))[:4]})

def jumps(stems, score):
    """A part that leaps where no note was written: the mark of a bad loop, a bad edit or a voice cut off. Looks above 1.5 kHz, where a seam shows first."""
    r = []
    for p in sorted(glob.glob(stems + '/*.wav')):
        n = os.path.basename(p)[:-4]; on = [a for _, a, d, q in score if q == n] + [a + d for _, a, d, q in score if q == n]
        if n in UNPITCHED or not on: continue
        x = steep(load(p).mean(1)[:, None], 'hp', 1500, 4)[:, 0]; h = 480; k = len(x) // h; e = to_db(np.sqrt((x[:k * h].reshape(k, h) ** 2).mean(1)) + 1e-9); e = np.convolve(np.pad(e, 2, mode='edge'), np.ones(5) / 5, 'valid'); d = e[8:] - e[:-8]; i = 0
        while i < len(d):
            t = (i + 4) / 100
            if abs(d[i]) > 10 and max(e[i], e[i + 8]) > max(-78, np.percentile(e, 95) - 30) and min(abs(t - o) for o in on) > .3: r.append((n, round(t, 2), round(float(d[i]), 1))); i += 30
            i += 1
    return r

def reference():
    p = HOME + '/lib/reference.json'
    if os.path.exists(p): return json.load(open(p))
    R = {}
    for f in sorted(glob.glob(HOME + '/dl/ref/*.mp3')):
        w = HOME + '/work/ref.wav'; subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f, '-t', '300', '-ar', str(SR), '-ac', '2', w]); x = load(w); e = ebu(w); R[os.path.basename(f)] = dict(thirds=thirds(x).tolist(), width=width(x), I=e['I'], LRA=e['LRA'], TP=e['TP'], crest=round(float(to_db(np.abs(x).max()) - to_db(np.sqrt((x ** 2).mean()))), 1))
    json.dump(R, open(p, 'w')); return R

def report(path, cues=None, stems=None, score=None, out=None, title=None, quiet=False):
    x = load(path); T = len(x) / SR; e = ebu(path); out = out or os.path.splitext(path)[0]; R = dict(file=path, seconds=round(T, 2), loudness=e['I'], range=e['LRA'], true_peak=e['TP'], crest=round(float(to_db(np.abs(x).max()) - to_db(np.sqrt((x ** 2).mean()))), 1)); f, clicks, still = faults(x); R.update(faults=f, clicks=clicks, stillness=still, width=width(x))
    l, r = x[:, 0], x[:, 1]; R['left_right_likeness'] = round(float(np.corrcoef(l, r)[0, 1]), 3); R['balance_dB'] = round(float(10 * np.log10((l ** 2).sum() / (r ** 2).sum())), 2); mono = stereo(x.mean(1)); R['lost_in_mono_LU'] = round(lufs(x) - lufs(mono), 2) # a lone centre source loses nothing
    phone = steep(steep(mono, 'hp', 350, 4), 'lp', 9000, 2); R['phone_LU_below'] = round(lufs(x) - lufs(phone), 1); on = onsets(x); R['onsets'] = on
    if cues: R['cues'] = [(t, w, round((min(on, key=lambda o: abs(o[0] - t))[0] - t) * 1000) if on else None) for t, w in cues]
    if score:
        y = x
        if stems: y = sum(load(p) for p in glob.glob(stems + '/*.wav') if os.path.basename(p)[:-4] not in UNPITCHED)
        R['tuning'] = in_tune(y, score)
    S = {}; R['jumps'] = jumps(stems, score) if stems and score else []
    if stems:
        files = sorted(glob.glob(stems + '/*.wav')); ex = {os.path.basename(p)[:-4]: excite(load(p)) for p in files}; tot = sum(v[0] for v in ex.values()); tots = sum(v[1] for v in ex.values()); aud = {}
        for n, (B, H) in ex.items():
            others = tots - H; active = B.sum(1) > max(B.sum(1).max() * 1e-4, 1e-10); hear = (B > others * 10 ** (-.6)) & (B > 1e-10); share = (B * hear).sum(1) / (B.sum(1) + 1e-20); aud[n] = share
            hog = {m: float((ex[m][1] * (B / (B.sum(1, keepdims=True) + 1e-20))).sum(1)[active].mean()) for m in ex if m != n}; S[n] = dict(active_s=round(float(active.sum() * 2048 / SR), 1), heard=round(float(share[active].mean()) if active.any() else 0, 2), buried_share=round(float((share[active] < .15).mean()) if active.any() else 0, 2), covered_by=max(hog, key=hog.get) if hog else None, level=round(lufs(load([p for p in files if os.path.basename(p)[:-4] == n][0])), 1))
        R['parts'] = S
    ref = reference(); th = thirds(x); lo = np.min([v['thirds'] for v in ref.values()], 0) if ref else th; hi = np.max([v['thirds'] for v in ref.values()], 0) if ref else th; R['thirds'] = [round(float(v), 1) for v in th]
    R['colour'] = {k: round(float(10 * np.log10((10 ** (th[(THIRDS >= a) & (THIRDS < b)] / 10)).sum()) - (10 * np.log10((10 ** (lo[(THIRDS >= a) & (THIRDS < b)] / 10)).sum()) + 10 * np.log10((10 ** (hi[(THIRDS >= a) & (THIRDS < b)] / 10)).sum())) / 2), 1) for k, a, b in [('sub<60', 20, 60), ('low 60-200', 60, 200), ('body 200-600', 200, 600), ('voice 600-2.5k', 600, 2500), ('edge 2.5-6k', 2500, 6000), ('air 6-16k', 6000, 16000)]}
    draw(x, e, R, lo, hi, th, out + '.png', cues, title or os.path.basename(path), aud if stems else None); json.dump(R, open(out + '.json', 'w'), indent=1, default=float)
    if not quiet: say(R)
    return R
def say(R):
    print(f"\n{R['file']}  {R['seconds']} s\n loudness {R['loudness']} LUFS, range {R['range']} LU, true peak {R['true_peak']} dBTP, peak over average {R['crest']} dB\n faults {R['faults'] or 'none'}; clicks {R['clicks'] or 'none'}; jumps with no note written {R.get('jumps') or 'none'}; stillness (below -60 dB) {R['stillness'] or 'none'}\n left/right likeness {R['left_right_likeness']}, balance {R['balance_dB']} dB, lost in mono {R['lost_in_mono_LU']} LU, on a phone's speaker {R['phone_LU_below']} LU quieter\n side against middle, dB {R['width']}\n colour against two real orchestral recordings, dB {R['colour']}")
    if R.get('tuning'): print(' tuning', R['tuning'])
    if R.get('cues'): print(' cues, ms away:', '; '.join(f'{w} {d:+d}' for _, w, d in R['cues'] if d is not None))
    if R.get('parts'): print(' parts:'); [print(f"   {n:12s} {q['level']:6.1f} LUFS  plays {q['active_s']:5.1f} s  heard {q['heard']:.2f}  buried {q['buried_share']:.2f} of the time, mostly under {q['covered_by']}") for n, q in R['parts'].items()]
def draw(x, e, R, lo, hi, th, png, cues, title, aud):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    T = len(x) / SR; k = 5 if aud else 4; fig = plt.figure(figsize=(17, 13 if aud else 11), facecolor='#fbfaf7'); g = fig.add_gridspec(k, 4, height_ratios=[1, 2.6, 1, .9][:k - 0] + ([1.3] if aud else []), hspace=.42, wspace=.28); ink = '#22303a'
    def marks(a):
        for t, w in cues or []: a.axvline(t, color='#b3402e', lw=.8, alpha=.8)
        a.set_xlim(0, T)
    a = fig.add_subplot(g[0, :]); h = 240; n = len(x) // h; q = x[:n * h].reshape(n, h, 2); tt = np.arange(n) * h / SR
    for c, o in ((0, .5), (1, -.5)): a.fill_between(tt, o + q[:, :, c].min(1) / 2, o + q[:, :, c].max(1) / 2, color=ink, lw=0)
    a.set_yticks([.5, -.5], ['left', 'right']); a.set_ylim(-1, 1); a.set_title(f"{title}    {R['loudness']} LUFS, range {R['range']} LU, true peak {R['true_peak']} dBTP", loc='left', fontsize=12); marks(a)
    for t, w in cues or []: a.text(t + T * .002, .97, w, fontsize=7, color='#b3402e', va='top')
    a = fig.add_subplot(g[1, :]); S = 20 * np.log10(stft(x.mean(1), 8192, 512) + 1e-7); f = np.fft.rfftfreq(8192, 1 / SR); fy = np.geomspace(25, 18000, 420); i = fy / f[1]; j = i.astype(int); M = S[:, j] * (1 - (i - j)) + S[:, j + 1] * (i - j); a.imshow(M.T, origin='lower', aspect='auto', extent=[0, T, 0, 1], cmap='magma', vmin=-105, vmax=-22, interpolation='bilinear'); yt = [50, 100, 200, 500, 1000, 2000, 5000, 10000]; a.set_yticks([np.log(v / 25) / np.log(18000 / 25) for v in yt], [str(v) for v in yt]); a.set_ylabel('Hz'); marks(a)
    a = fig.add_subplot(g[2, :]); L = np.array(e['curve']) if e['curve'] else np.zeros((1, 3)); a.plot(L[:, 0], np.maximum(L[:, 1], -60), color=ink, lw=1, label='momentary (0.4 s)'); a.plot(L[:, 0], np.maximum(L[:, 2], -60), color='#c98a2b', lw=1.6, label='short term (3 s)'); a.axhline(R['loudness'], color='#7a8b94', lw=.8, ls='--'); a.set_ylim(-60, 0); a.set_ylabel('LUFS'); a.legend(fontsize=8, loc='lower right'); a.grid(alpha=.25); marks(a)
    a = fig.add_subplot(g[3, :2]); a.fill_between(THIRDS, lo - 1, hi + 1, color='#cfd8dc', label='two real orchestras'); a.plot(THIRDS, th, color='#b3402e', lw=1.8, label='this'); a.set_xscale('log'); a.set_ylim(-60, 0); a.set_xlim(25, 18000); a.set_ylabel('dB of whole'); a.set_xlabel('Hz'); a.legend(fontsize=8); a.grid(alpha=.25)
    a = fig.add_subplot(g[3, 2]); w = R['width']; a.bar(range(5), list(w.values()), color=ink); a.set_xticks(range(5), list(w), fontsize=7); a.set_ylabel('side minus middle, dB'); a.grid(alpha=.25)
    a = fig.add_subplot(g[3, 3]); a.scatter(x[::97, 0] - x[::97, 1], x[::97, 0] + x[::97, 1], s=.5, color=ink, alpha=.25); a.set_xlim(-1.2, 1.2); a.set_ylim(-2, 2); a.set_xticks([]); a.set_yticks([]); a.set_xlabel('left . right')
    if aud:
        a = fig.add_subplot(g[4, :]); n = list(aud); a.imshow(np.array([aud[m] for m in n]), aspect='auto', extent=[0, T, len(n), 0], cmap='cividis', vmin=0, vmax=1, interpolation='nearest'); a.set_yticks(np.arange(len(n)) + .5, n, fontsize=8); a.set_title('how much of each part gets past the others (yellow: all of it, blue: none or silent)', fontsize=9, loc='left'); marks(a)
    fig.savefig(png, dpi=72, bbox_inches='tight'); plt.close(fig)
if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('wav'); p.add_argument('--cues'); p.add_argument('--stems'); p.add_argument('--score'); p.add_argument('--out'); a = p.parse_args()
    report(a.wav, json.load(open(a.cues)) if a.cues else None, a.stems, json.load(open(a.score)) if a.score else None, a.out)
