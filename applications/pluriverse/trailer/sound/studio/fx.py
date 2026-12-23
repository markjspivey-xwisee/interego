"""The effects. Each is made of real recordings, the page's own sounds, and one idea taken from the thing itself:
a claim is a cloud of chance that narrows as people stand behind it, so here a tone is a band of noise whose width closes until it is a note."""
import os, sys, json
from perform import *
from page import quote
from rooms import room
import choir as ch
from functools import lru_cache

IOWA = HOME + '/dl/iowa/'
@lru_cache(64)
def reel(name, t, d, hp=70, f=.006): x = load(IOWA + name + '.aif'); return fade(steep(x[int(t * SR):int((t + d) * SR)], 'hp', hp, 4), f, min(.05, d / 4))
@lru_cache(8)
def breath(kind='in'):
    x = load(HOME + '/dl/vocalset/f3_long_inhaled_a.wav'); y = eq(steep(x[int(3.8 * SR):int(4.41 * SR)], 'hp', 180, 4), ('hs', 6000, .7, 3)); y = fade(y, .09, .12); return y / np.abs(y).max() * .5
@lru_cache(8)
def hall(kind): return {'stage': lambda: room('nave', 2.0, .01, .4, 90), 'chapel': lambda: room('gallery', 4.6, .02, 1, 140), 'close': lambda: room('nave', .7, .003, .8, 120)}[kind]()
def wet(x, kind='stage', much=.3, tail=3.0): y = np.pad(x, ((0, int(tail * SR)), (0, 0))); return y + convolve(y, hall(kind))[:len(y)] * much * 1.8
def norm(x, peak=-3.0): x = steep(x, "hp", 22, 2); return x * (db(peak) / max(1e-9, np.abs(x).max()))

@njit(cache=True, fastmath=True)
def _cloud(phase_step, bw, sure, amp, seed, sr):
    """One partial: a carrier times (sure + slow complex noise). The noise is as fast as the band is wide, so `bw` in hertz is the width of the cloud."""
    np.random.seed(seed); n = len(bw); o = np.zeros((n, 2), np.float32); ph = np.random.random() * 6.283
    for c in range(2):
        a1 = b1 = a2 = b2 = 0.0; p = ph
        for i in range(n):
            k = 1 - np.exp(-3.1416 * bw[i] / sr); s = np.sqrt(max(1.0, 2.0 / max(k, 1e-6)))
            a1 += k * (np.random.standard_normal() * s - a1); b1 += k * (np.random.standard_normal() * s - b1); a2 += k * 1.0 * (a1 - a2); b2 += k * (b1 - b2); p += phase_step[i]; q = np.sqrt(max(0.0, 1 - sure[i] * sure[i])); o[i, c] = amp[i] * ((sure[i] + q * a2) * np.cos(p) - q * b2 * np.sin(p))
    return o
def cloud(hz, sure, amp, seed=0, wide=.45):
    """sure 0..1 over time: 0 is a wash of paint about the note, 1 is the note."""
    sure = np.asarray(sure, float); hz = np.broadcast_to(np.asarray(hz, float), sure.shape); return _cloud(2 * np.pi * hz / SR, hz * wide * (1 - sure) ** 2 + .3, sure ** 1.5, np.asarray(amp, float), seed, float(SR))

def creak(sec, rate, seed=0, tone=1.0):
    """Wood taking a weight: it sticks and slips, `rate` times a second ([(t, hz)]), and every slip knocks on real planks."""
    rng = np.random.default_rng(seed); K = [reel('Wood2', 122.05, .09, 90), reel('Wood2', 123.75, .09, 90), reel('Wood1', 132.85, .08, 90), reel('Wood1', 155.95, .10, 90)]; out = silence(sec + .4); t = 0.0
    while t < sec:
        r = np.interp(t, [p[0] for p in rate], [p[1] for p in rate]); k = K[int(rng.integers(4))]; g = np.sin(np.pi * min(1, (t + .02) / sec)) ** .6 * rng.uniform(.35, 1); add(out, varispeed(k, tone * -5 + rng.normal(0, .5)), t, g * .8 / max(1, r / 22)); t += 1 / max(4, r * np.exp(rng.normal(0, .12)))
    rub = sweep(noise(sec + .4, seed, -3), np.interp(np.arange(len(out)) / SR, [0, sec / 2, sec], [300, 900, 350]), 3, 'bp') * env([(0, 0), (sec * .5, 1), (sec, 0), (sec + .4, 0)], len(out), 'cos')[:, None] * .05; return eq(out + rub.astype(np.float32), ('hp', 70), ('pk', 240, 1, 3), ('pk', 1100, 1.2, 2), ('hs', 6000, .7, -4))

# --- the list ------------------------------------------------------------------------------------------------------
def sworn(n=1, voice=None):
    """A name is given: a breath, a plank taking the weight, and the page's own chord with one more note in it. n = how many now stand behind it."""
    o = silence(9); add(o, wet(breath(), 'close', .12, .4), .0, .55); w = silence(1.6); add(w, quote('step-wood'), .0, 1.1); add(w, varispeed(reel('Wood1', 155.95, .3), -7), .004, .5); add(w, varispeed(reel('Wood2', 122.0, .5), -12), .006, .38); y, _ = strike('timpani', 38, 0, .28); add(w, y[:SR], .002, .22); add(o, wet(w, 'stage', .22, 1.5), .78)
    add(o, wet(creak(.75, [(0, 11), (.25, 30), (.75, 9)], n), 'close', .2, .6), .9, .5); add(o, wet(quote(f'vouch-{n}'), 'chapel', .35), .84, .8); return norm(o, -4)
def turning(sec=5.0):
    """The world turns over into its sibling: the air is drawn out of one place, goes round the head once, and is let into another. The page's own crossing is at the centre."""
    n = int(round((sec + 3) * SR)); T = np.arange(n) / SR; u = np.clip(T / sec, 0, 1); mid = sec * .52; sp = np.exp(-((T - mid) / (sec * .22)) ** 2); o = silence(sec + 3)
    a = noise(sec + 3, 5, -3)[:n].mean(1); f = 140 + 2300 * sp ** 1.5; w = sweep(a[:, None], f, 2.2, 'bp')[:, 0] * (.05 + sp) * .5; w2 = sweep(noise(sec + 3, 6, -6)[:n, :1], 60 + 500 * sp, .8, 'lp')[:, 0] * sp * .7
    az = 2 * np.pi * (u ** 2 * (3 - 2 * u)); pan = np.sin(az); front = .5 + .5 * np.cos(az); s = w * (.55 + .45 * front); L, R = s * np.sqrt((1 - pan) / 2), s * np.sqrt((1 + pan) / 2); d = (np.maximum(0, pan) * .0006 * SR); i = np.arange(n); o += np.stack([read_at(stereo(L), i - d)[:, 0], read_at(stereo(R), i - (np.maximum(0, -pan) * .0006 * SR))[:, 0]], 1) * 1.3; o += stereo(w2) * .8
    tb = [q for q in zones('metal') if q['tag'] == '40tamtam.bow'][0]; m = audio(tb['file']); m = varispeed(m / np.abs(m).max(), -5)[:int(sec * SR)]; m = eq(m, ('pk', 1480, 9, -20), ('pk', 2960, 6, -10), ('lp', 6000)); add(o, fade(m[::-1][:int(mid * SR)], .8, .05), 0, .28); add(o, fade(m[:int((sec + 2 - mid) * SR)], .02, 1.5), mid, .32)
    add(o, quote('cross'), mid - .85, 1.6)
    for k, (r, late) in enumerate([(1, 0), (3 / 2, .05), (2, .1)]): c = np.clip((T - mid) / (sec * .3), 0, 1); o += cloud(146.83 * r * 2 ** ((1 - c) * -1 / 12 * (1 if k % 2 else -1)), .35 + .6 * c, .10 * np.exp(-((T - mid - .4) / 1.5) ** 2), 70 + k)
    return norm(fade(wet(o, 'chapel', .25, 1.5), .3, 2.0), -4)
def late(delay=2.6):
    """Light that has to travel. A match is struck, near and dry; nothing; and then, `delay` seconds afterwards, it gets here: from the red end up, and soft at the edge."""
    o = silence(delay + 7); s = silence(.7); add(s, sweep(noise(.5, 3, 0), np.interp(np.arange(int(.5 * SR)), [0, 3000, 24000], [5200, 2600, 900]), 1.2, 'bp') * env([(0, 0), (.004, 1), (.05, .35), (.4, 0), (.5, 0)], int(.5 * SR), 'cos')[:, None].astype(np.float32), 0, .4); add(s, quote('fire')[:int(.5 * SR)], .02, 1.2); add(o, s, 0.05, .55)
    n = int(round((delay + 7) * SR)); T = np.arange(n) / SR - delay; rise = np.clip(T / 1.1, 0, 1); 
    for k, r in enumerate([1, 3 / 2, 2, 5 / 2, 3, 15 / 4, 9 / 2, 6]): on = np.clip((T - .11 * k) / .9, 0, 1) ** 1.5; o += cloud(293.66 * r / 2, .25 + .75 * np.clip((T - .11 * k) / 1.6, 0, 1), on * np.exp(-np.maximum(T - .9, 0) / (2.6 - .18 * k)) * .11 / (1 + .16 * k), 40 + k)
    for p, t, g in [(62, 0, .5), (69, .12, .42), (74, .2, .34)]: y, t0 = hold('vibebow', p, delay + t, 3.2, [(0, .1), (.9, .9), (3.2, .2)], att=.7, desks=1, solo=True, tail=2.2); add(o, y, t0, g)
    y, _ = strike('crotales', just(8), 0, .5); add(o, eq(y, ('hp', 900)), delay + .55, .05); return norm(wet(fade(o, 0, 3.2), 'chapel', .42, 2), -4)
def ash(sec=6.0, word=1):
    """What was burnt is read. Grains, falling; then they fall the other way, towards one note, and somebody not there says it under their breath."""
    n = int(round((sec + 2) * SR)); T = np.arange(n) / SR; u = np.clip(T / sec, 0, 1); o = silence(sec + 2); rng = np.random.default_rng(8); G = [reel('PaperBags', a, .05 + .02 * k, 300, .004) for k, a in enumerate([49.98, 59.85, 61.72, 65.98, 67.36, 69.6, 71.9, 81.95])]
    for i in range(420): t = sec * rng.beta(1.6, 1.4); g = G[int(rng.integers(8))]; g = varispeed(g[::-1] if t > sec * .45 else g, rng.uniform(-9, 7) * (1 - t / sec * .7)); add(o, place(g, rng.uniform(-1, 1) * (1 - .6 * t / sec)), t, .10 * rng.uniform(.15, 1) ** 2 * (1.0 - .5 * t / sec))
    add(o, quote('write-2.5'), sec * .28, 2.2); add(o, quote('step-ash'), .0, 1.4); add(o, quote('step-ash')[::-1], sec * .84, .8)
    fire = np.tile(quote('air-ashfall')[:int(sec / 2 * SR) + 1], (3, 1))[:n]; o += fire * env([(0, 0), (1, 1), (sec, .4), (sec + 1.8, 0)], n, 'cos').astype(np.float32)[:, None] * 2.0
    for k, r in enumerate([1, 3 / 2, 2, 3]): o += cloud(146.83 * r, np.clip((u - .25) / .7, 0, 1) ** .7, .055 / (1 + .4 * k) * np.clip((u - .2) / .5, 0, 1) * np.interp(T, [0, sec, sec + 2], [1, 1, 0]), 20 + k, .8)
    for i, w in enumerate(['f8', 'm3', 'f5']): v = ch.voice(w, 62 - (12 if w[0] == 'm' else 0), 0, sec * .36, [(0, .05), (sec * .25, .28), (sec * .36, .1)], 'uo', att=.9, rel=1.0, seed=i, breath=.06); add(o, stereo(v), sec * .6 + .13 * i, .5)
    return norm(wet(o, 'chapel', .3, 2), -5)
def solid(sec=4.5, n=5):
    """Paint going from wet to firm. The chord of the page begins as strokes of noise as wide as the brush, and each narrows into its note; when they are all sure of themselves there is a knock, and it is a thing."""
    N = int(round((sec + 4) * SR)); T = np.arange(N) / SR; o = silence(sec + 4); C = [1, 3 / 2, 2, 5 / 2, 3, 15 / 4, 9 / 2, 5, 6][:n]; rng = np.random.default_rng(4)
    for k, r in enumerate(C): c = np.clip((T - sec * .12 * k / max(1, n - 1) * 3) / (sec * .66), 0, 1); s = c ** 1.6; o += cloud(146.83 * r, s, .13 / np.sqrt(1 + .5 * k) * np.interp(T, [0, .4, sec, sec + 4], [0, 1, 1, 0]) ** 1.3 * (.55 + .45 * s), 10 + k, .7)
    for i in range(9): # strokes, wet at first
        t = sec * .72 * (i / 9) ** .85; L = rng.uniform(.28, .5); m = int(round(L * SR)); w = np.clip(1 - t / (sec * .8), 0, 1); st = sweep(noise(L, 100 + i, -2), np.geomspace(rng.uniform(500, 900), rng.uniform(1500, 3600), m), .8 + 1.5 * (1 - w), 'bp') * (np.sin(np.linspace(0, np.pi, m)) ** 1.4 * (.75 + .25 * np.sin(np.linspace(0, 80 * L, m) * 2 * np.pi / 2)))[:, None].astype(np.float32); add(o, place(st, rng.uniform(-.7, .7)), t, .11 * (.4 + .6 * w))
        for j in range(int(3 * w)): d = int(.05 * SR); f0 = rng.uniform(500, 1300); q = np.arange(d) / SR; add(o, place(stereo(np.sin(2 * np.pi * np.cumsum(f0 * (1 + 9 * q)) / SR) * np.exp(-q / .012)), rng.uniform(-.6, .6)), t + rng.uniform(.05, L), .03 * w)
    k = silence(1); add(k, quote('step-stone'), 0, 1.0); add(k, varispeed(reel('Wood1', 132.85, .25), -5), .002, .5); add(k, varispeed(reel('Books', 13.4, .5, 45), -4), .003, .6); add(o, wet(k, 'stage', .3, 1.5), sec * .86, .8); return norm(wet(o, 'chapel', .2, 1), -4)
def fails(names=0):
    """A step, a complaint, and then the bridge is not there: it does not explode, it stops being so. What you hear last is the air where it was."""
    o = silence(9); add(o, quote('step-wood'), 0, 1.2); add(o, quote('step-wood'), .62, 1.35); add(o, creak(.95, [(0, 9), (.35, 24), (.95, 46)], 3, 1.3), .72, .9); cr = silence(2.2); add(cr, varispeed(reel('Wood2', 126.55, .65, 60), -8), 0, 1.0); add(cr, varispeed(reel('Wood2', 129.42, .5, 60), -3), .035, .55); add(cr, varispeed(reel('Wood2', 110.1, 2.2), -10)[::-1][:SR], .1, .35); y, _ = strike('timpani', 38, 0, .8); add(cr, varispeed(y, -7)[:2 * SR], .01, .55); add(o, wet(cr, 'stage', .3, 2), 1.7, .85)
    rng = np.random.default_rng(2); K = [(122.0, .5), (123.7, .42)]
    for i in range(11): t = 1.95 + 2.3 * (i / 11) ** 1.3; a, d = K[i % 2]; b = place(varispeed(reel('Wood2', a, d), rng.uniform(-13, -4)), rng.uniform(-.9, .9), far=min(1, i / 9)); m = np.exp(-i / 5); add(o, wet(b, 'chapel', .25 + i * .09, 2.5), t, .5 * m)
    n = len(o); T = np.arange(n) / SR; o = sweep(o, np.interp(T, [0, 2.0, 3.4, 5], [16000, 16000, 1500, 500]), .7); a = quote('air-calm')[:n] + .5 * quote('air-wind')[:n]; a = np.pad(a, ((0, n - len(a)), (0, 0))) if len(a) < n else a; o += a * env([(0, .15), (1.8, .2), (2.8, 1.6), (5.5, 1.5), (9, 0)], n, 'cos').astype(np.float32)[:, None]
    f = np.clip((T - 1.9) / 1.6, 0, 1); o += cloud(np.geomspace(146.83, 73.4, n) if False else 146.83 * 2 ** (-f), 1 - f, .16 * np.interp(T, [0, 1.6, 1.8, 3.6, 4], [0, 0, 1, 0, 0]), 90); return norm(o, -3)
def deep(root=36.71, long=5.0):
    """One very deep hit: D, two octaves below the page's own. A real bass drum, a kettle drum and a big gong with their weight taken down, over a tone that settles; and enough of its harmonics that a phone knows it happened."""
    n = int(round((long + 4) * SR)); T = np.arange(n) / SR; o = np.zeros((n, 2), np.float32); f = root * (1 + 1.1 * np.exp(-T / .035) + .10 * np.exp(-T / .25)); ph = 2 * np.pi * np.cumsum(f) / SR; e = np.minimum(1, T / .004) * np.exp(-T / (long * .24)); sub = np.sin(ph) * e + .36 * np.sin(2 * ph) * np.exp(-T / .9) * np.minimum(1, T / .004) + .13 * np.sin(3 * ph) * np.exp(-T / .55) + .07 * np.sin(4 * ph) * np.exp(-T / .4); o += stereo(sub) * .85; real = np.zeros((n, 2), np.float32)
    bd = [q for q in json.load(open(HOME + '/lib/vsco/map.json'))['GM-StylePerc'] if q['name'].startswith('bdrumnewhit_v5')]
    for i, (q, st) in enumerate([(bd[0], -4), (bd[1], -7)]): y = varispeed(load(q['file']), st); y = y * np.exp(-np.arange(len(y)) / SR / .55)[:, None].astype(np.float32); add(real, place(y / np.abs(y).max(), (-.25, .25)[i]), .001 * i, .55)
    y, _ = strike('timpani', 38 + 12 * np.log2(root / 36.71), 0, 1.0); add(real, y / np.abs(y).max(), .002, .35); g = [q for q in zones('metal') if q['tag'] == '40tamtam.ff'][0]; g = audio(g['file'])[:n]; g = steep(varispeed(g / np.abs(g).max(), -7, n), 'hp', 90, 4); real += sweep(g, 5200 * np.exp(-T / .9) + 260, .7) * env([(0, 1), (long, .5), (long + 3.8, 0)], n, 'cos').astype(np.float32)[:, None] * .5
    add(real, varispeed(reel('Books', 13.4, .8, 40), -9), .0, .5); real = eq(real, ('pk', 420, .6, 5), ('pk', 1300, .7, 4)); o += real * 1.5; o = saturate(o, 6, .6); lo = steep(o, 'lp', 100, 2); o = o - lo + stereo(lo.mean(1)); o = o + convolve(o, hall('stage'))[:n] * .42; return norm(fade(o, 0, 2.5), -1.5)
def still(before=2.0, hole=1.6, after=2.0):
    """One silence. Nothing is quiet until something that was always there stops, so the air of the page is let in, unnoticed, and then taken away. Lay it under a cut, or use the gate that comes with it (Mix.render silence_at)."""
    n = int((before + hole + after) * SR); a = (quote('air-calm') + .4 * quote('air-wind'))[:n] * 1.6; T = np.arange(n) / SR; a = wet(a, 'stage', .9, 0); return a * np.interp(T, [0, before * .5, before - .045, before, before + hole, before + hole + .9, before + hole + after], [0, 1, 1, 0, 0, 1, 0]).astype(np.float32)[:, None]
ALL = dict(sworn_1=lambda: sworn(1), sworn_2=lambda: sworn(2), sworn_5=lambda: sworn(5), turning=turning, late=late, ash=ash, solid=solid, fails=fails, deep=deep, still=still)
def ready(name):
    p = f'{HOME}/fx/{name}.wav'
    if not os.path.exists(p): os.makedirs(HOME + '/fx', exist_ok=True); save(p, ALL[name]())
    return load(p)
if __name__ == '__main__':
    from truth import report
    os.makedirs(HOME + '/fx', exist_ok=True)
    for k in sys.argv[1:] or ALL: x = ALL[k](); e = np.where(np.abs(x).max(1) > db(-66))[0]; x = fade(x[:min(len(x), e[-1] + SR // 10)], 0, .1) if k != 'still' else x; p = f'{HOME}/fx/{k}.wav'; save(p, x); R = report(p, title='effect: ' + k, quiet=True); print(f"{k:9s} {R['seconds']:5.1f} s  {R['loudness']:6.1f} LUFS  peak {R['true_peak']:5.1f}  faults {R['faults'] or 'none'}  clicks {R['clicks'] or 'none'}  mono loss {R['lost_in_mono_LU']}  phone {R['phone_LU_below']} below  stillness {R['stillness'][:3]}", flush=True)
