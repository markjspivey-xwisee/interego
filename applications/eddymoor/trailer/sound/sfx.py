"""Everything that is not music: wind, water, stone, wings, whispers. Made from noise and tones, except the whispers, which are the narration's own voices with the pitch taken out."""
import numpy as np, soundfile as sf, os
from band import *; from scipy.signal import stft, istft
D = 106.0; fx = Bus(D); far = Bus(D); r = np.random.default_rng(11); TAU = 2 * np.pi
ns = lambda d, c=2: r.normal(0, 1, (int(d * SR), c)).astype(np.float32); T = lambda d: np.arange(int(d * SR)) / SR
def shape(x, pts): return x * env(len(x), pts)[:, None]
def sweep_bp(d, f, q=1.2, c=2):  # noise through a band that moves: f is a list of (time, Hz)
    x = ns(d, c); n = len(x); fc = np.exp(env(n, [(t, np.log(v)) for t, v in f])); y = np.zeros_like(x); lo = np.zeros(c); bnd = np.zeros(c); H = 48; o = np.zeros_like(x)
    f_, t_, Z = stft(x.T, SR, nperseg=1024, noverlap=768); c_ = np.interp(t_ * SR, np.arange(n), fc); w = np.exp(-(np.log2((f_[:, None] + 1) / c_[None]) * q) ** 2 * 1.4); _, o = istft(Z * w[None], SR, nperseg=1024, noverlap=768); return o.T[:n].astype(np.float32)
def nrm(x, p=.5): return x * (p / (np.abs(x).max() + 1e-9))
def pan(x, a, b): p = np.linspace(a, b, len(x)); return np.stack([x[:, 0] * np.cos((p + 1) * np.pi / 4), x[:, 1] * np.sin((p + 1) * np.pi / 4)], 1).astype(np.float32) * 1.3
def whoosh(t, d, f0, f1, g, a=-.6, b=.6, pk=.5): fx.add(pan(shape(nrm(sweep_bp(d, [(0, f0), (d * pk, f1), (d, f0 * .7)], 1.3)), [(0, 0), (d * pk, 1), (d, 0)]), a, b), t, g)
def boom(t, f0, f1, d, g): x = T(d); f = f1 + (f0 - f1) * np.exp(-x * 5); y = np.sin(TAU * np.cumsum(f) / SR) * np.exp(-x * 3.2 / d) * np.minimum(1, x / .004); fx.add(np.tanh(y * 1.6)[:, None].repeat(2, 1).astype(np.float32), t, g)
def grains(t, d, n, f, g, dens=None, w=.03):  # sparks, spray, gravel
    b = Bus(d + .5)
    for _ in range(n): u = r.random() if dens is None else dens(r.random()); k = int(w * SR * r.uniform(.4, 1.6)); s = np.sin(TAU * r.uniform(*f) * np.arange(k) / SR) * np.exp(-np.arange(k) / k * 5); b.add(s.astype(np.float32), u * d, r.uniform(.2, 1), r.uniform(-.8, .8))
    fx.add(b.a, t, g)
# wind over everything, with the shape of the story in it
w = np.zeros((int(D * SR), 2), np.float32); base = ns(D); 
for lo, hi, g, sp in ((90, 260, 1., .11), (260, 700, .8, .17), (700, 1900, .35, .23)):
    b = bp(base, lo, hi); k = np.interp(np.arange(len(b)) / SR, np.arange(0, D + 2, .5), .55 + .45 * np.sin(np.arange(0, D + 2, .5) * TAU * sp + lo) * np.sin(np.arange(0, D + 2, .5) * .37 + hi)); w += b / b.std() * k[:, None] * g
W = env(len(w), [(0, 0), (1.4, .8), (5, 1), (9, .8), (13, 1.2), (13.4, .5), (18, .5), (30, .7), (33, 1.7), (35.06, 2.6), (35.12, .05), (39, .03), (39.1, 1.3), (45, .8), (54, .5), (60, .35), (69.4, .15), (69.5, 1.6), (72.4, 1.8), (72.5, 0), (74.8, 0), (76, .9), (81.8, .8), (85.5, .6), (93, .5), (100, .2), (102, .1), (102.4, .35), (105.4, .35), (105.6, 0)]); fx.add((w * W[:, None]).astype(np.float32), 0, .012)
# the current itself: a slow electric murmur
x = T(9.); y = sum(np.sin(TAU * f * x + np.sin(TAU * .3 * x + f)) / (k + 1) for k, f in enumerate((73.4, 110.2, 146.9, 220.4))); fx.add(shape((y * (.6 + .4 * np.sin(TAU * 5.3 * x)))[:, None].repeat(2, 1).astype(np.float32), [(0, 0), (1.5, .3), (5, 1), (9, 0)]), .5, .020)
# the eddy winding up
s = sweep_bp(4.1, [(0, 500), (2, 900), (4.1, 3200)], 1.6); n = len(s); ph = np.cumsum(env(n, [(0, .6), (4.1, 5.5)])) / SR * TAU; s = nrm(s) * np.stack([.55 + .45 * np.sin(ph), .55 - .45 * np.sin(ph)], 1); fx.add(shape(s.astype(np.float32), [(0, 0), (2.4, .4), (4.0, 1), (4.1, 0)]), 9.05, .30); grains(9.6, 3.6, 260, (2200, 6800), .05, lambda u: u ** .5)
boom(13.15, 130, 44, 1.6, .5); whoosh(13.10, 1.1, 300, 1500, .34, 0, 0, .12); grains(13.2, 4.6, 120, (1500, 5200), .035, lambda u: u ** 1.6, .008); grains(15.0, 3, 70, (900, 3800), .035, None, .006)
# water
def splash(t, g, p): a = sweep_bp(1.3, [(0, 2600), (.25, 1300), (1.3, 600)], .7); fx.add(pan(shape(nrm(a), [(0, 0), (.02, 1), (.18, .5), (.6, .14), (1.3, 0)]), p, p), t, g); grains(t + .08, 1.1, 60, (700, 2600), g * .16, lambda u: u ** 1.5, .022); boom(t, 170, 70, .4, g * .5)
splash(18.0, .34, -.5); whoosh(18.3, 1.5, 400, 1300, .16, -.6, .5); splash(19.95, .40, .5)
# stone feet on a ridge
for i in range(3):
    for k in range(6): 
        t = 21.0 + k * .5 + i * .17; 
        if t < 23.9: a = ns(.22); y = bp(a, 180, 900) * np.exp(-T(.22) * 32)[:, None]; fx.add(nrm(y), t, .15 - .02 * i, (i - 1) * .4); fx.add(hit('LogDrumLo_MedM_v2_rr%d_Sum' % (1 + k % 2)), t, .10, (i - 1) * .4)
# the hum of a thrumble, felt first
x = T(3.0); a = np.clip(.5 + .5 * np.sin(x * .75 * TAU), 0, 1) ** 3; y = sum(np.sin(TAU * 55 * k * x + .4 * np.sin(TAU * 5 * x)) / k ** .8 for k in range(1, 9)) * (.55 + .45 * np.sin(TAU * 23 * x)); fx.add(shape((y * (.15 + a))[:, None].repeat(2, 1).astype(np.float32), [(0, 0), (.1, 1), (2.8, 1), (3, 0)]), 24.0, .052)
def chirp(t, f0, f1, d, g, p=0, v=0): x = T(d); f = f0 + (f1 - f0) * (x / d) ** .8 + v * np.sin(TAU * 28 * x); y = (np.sin(TAU * np.cumsum(f) / SR) + .25 * np.sin(2 * TAU * np.cumsum(f) / SR)) * np.sin(np.pi * np.clip(x / d, 0, 1)) ** .7; fx.add(y.astype(np.float32), t, g, p)
def flutter(t, d, g, p=0, rate=26): x = T(d); y = bp(ns(d), 500, 3800) * ((.5 + .5 * np.sin(TAU * rate * x)) ** 3 * np.sin(np.pi * x / d))[:, None]; fx.add(nrm(y), t, g, p)
def fan(t, g): b = sweep_bp(.36, [(0, 900), (.30, 4200), (.36, 3000)], .9); fx.add(shape(nrm(b), [(0, 0), (.04, .5), (.26, 1), (.36, 0)]), t, g); [fx.add(shape(bp(ns(.02), 1500, 7000), [(0, 1), (.02, 0)]), t + .03 + k * .022, g * .10) for k in range(13)]
chirp(27.02, 2300, 3300, .07, .10, -.2); chirp(27.12, 2700, 3700, .08, .10, -.2); fan(27.28, .30); flutter(27.7, .5, .10)
whoosh(28.5, 1.6, 250, 700, .14, -.5, .5); x = T(1.6); fx.add(shape(((np.sin(TAU * (392 * x + .9 * np.sin(TAU * 4.6 * x) / 4.6)) + .5 * np.sin(TAU * 523.3 * x))[:, None].repeat(2, 1)).astype(np.float32), [(0, 0), (.6, 1), (1.6, 0)]), 28.45, .030)
# streaming past, and then not
for k in range(7): whoosh(30.2 + k * .68, 1.2, 380 + 60 * k, 1500 + 220 * k, .07 + .022 * k, r.choice([-.9, .9]), r.choice([-.2, .2]), .55)
# (nothing at all) one breath, one slow heart
for t in (36.0, 37.5): boom(t, 62, 44, .30, .26); boom(t + .22, 56, 40, .30, .16)
# the surge
boom(39.0, 110, 30, 2.4, .8); a = sweep_bp(3.2, [(0, 160), (1.2, 900), (3.2, 260)], .7); fx.add(pan(shape(nrm(a), [(0, 0), (.05, .7), (1.3, 1), (3.2, 0)]), -.7, .7), 39.0, .42); grains(39.1, 2.8, 300, (1800, 6000), .040)
for k in range(4): boom(42 + k * .75, 90, 46, .4, .34)
whoosh(42.9, 1.7, 300, 2600, .26, -.3, .3, .72); a = bp(ns(1.6), 50, 420); fx.add(shape(nrm(a), [(0, 0), (.9, 1), (1.6, 0)]), 43.0, .30); boom(44.1, 95, 38, .9, .5); grains(43, 1.8, 160, (2500, 7000), .045, lambda u: u ** .7)
x = T(2.3); y = sum(np.sin(TAU * f * x + 3 * np.sin(TAU * 7 * x)) for f in (1174.7, 1661, 1244)) * (r.random(len(x) // 2400 + 1).repeat(2400)[:len(x)] > .5); fx.add(shape(bp(y[:, None].repeat(2, 1).astype(np.float32), 700, 5000), [(0, 0), (.2, 1), (2.2, 1), (2.3, 0)]), 45.0, .010); whoosh(46.75, .9, 500, 2400, .20, -.2, .2, .55)
# the game: a tap on the drum, the wonder going up, the press that makes it so
for t in [49.5 + x - 53.9 for x in [53.51, 54.63, 55.81, 56.97] if 53.9 <= x < 55.4] + [51.0 + x - 56.25 for x in [53.51, 54.63, 55.81, 56.97] if 56.25 <= x < 57.75]: fx.add(hit('LogDrumHi_MedM_v2_rr1_Sum'), t, .22, .3)
whoosh(51.35, .9, 500, 2200, .16, -.2, .2, .45); grains(51.75, .8, 60, (2200, 5200), .040, lambda u: u ** 1.5)
c = ns(.03); fx.add(nrm(bp(c, 1200, 6000) * np.exp(-T(.03) * 160)[:, None]), 52.88, .20, .2); grains(53.44, .8, 90, (2600, 7000), .050, lambda u: u ** 1.7); boom(53.44, 120, 58, .7, .30)
# the eyes light
x = T(1.6); y = np.sin(TAU * np.cumsum(env(len(x), [(0, 110), (.35, 293.7), (1.6, 293.7)])) / SR) + .5 * np.sin(TAU * np.cumsum(env(len(x), [(0, 220), (.35, 587.3), (1.6, 587.3)])) / SR); fx.add(shape(y[:, None].repeat(2, 1).astype(np.float32), [(0, 0), (.33, 1), (.6, .4), (1.6, 0)]), 56.55, .055); boom(56.9, 80, 44, .8, .4)
# one word, over and over
from kokoro_onnx import Kokoro
K = Kokoro('build/voice/kokoro-v1.0.onnx', 'build/voice/voices-v1.0.bin'); VO = ['bf_alice', 'bf_emma', 'bf_isabella', 'bf_lily', 'bm_daniel', 'bm_fable', 'bm_george', 'bm_lewis']
def whisper(v, sp):
    a, sr = K.create('Mend.', voice=v, speed=sp, lang='en-gb'); a = resample_poly(a, 2, 1).astype(np.float32); f, t, Z = stft(a, SR, nperseg=1200, noverlap=900); M = np.log(np.abs(Z) + 1e-7); C = np.fft.irfft(M, axis=0); L = 42; C[L:-L] = 0; E = np.exp(np.fft.rfft(C, axis=0).real); E *= (np.clip(f / 900, .12, 1.6) ** .9)[:, None]; m = np.abs(Z).sum(0); m = m / m.max(); _, _, Q = stft(r.normal(0, 1, len(a) + 1200), SR, nperseg=1200, noverlap=900); q = min(Z.shape[1], Q.shape[1]); _, y = istft(E[:, :q] * Q[:, :q] * (m[:q] > .02), SR, nperseg=1200, noverlap=900); e = np.convolve(np.abs(a), np.ones(960) / 960, 'same'); on = int(np.argmax(e > e.max() * .15)); return nrm(np.repeat(y[max(0, on - 600):, None], 2, 1).astype(np.float32)), nrm(np.repeat(a[max(0, on - 600):, None], 2, 1))
WH = [whisper(v, .8) for v in VO]
for q in range(12):
    t = 60 + q * .75; k = q / 11; V = 3 + int(5 * k)
    if q % 2 and k < .55: continue
    for j in range(V): y, a = WH[(j * 3) % 8]; p = (j / max(1, V - 1) * 2 - 1) * .85; fx.add(y, t - .05, .085 + .095 * k, p); far.add(a, t - .05, .012 + .040 * k, p)
for q in range(13):
    t = 60 + q * .75; 
    if t < 69.4: a = ns(.35); y = bp(a, 60, 700) * np.exp(-T(.35) * 16)[:, None]; fx.add(nrm(y), t, .16 + .02 * q)
for t in (66, 66.75, 67.5, 68.25): whoosh(t - .12, .4, 500, 3000, .20, -.2, .2, .4)
whoosh(66.5, 3.05, 120, 2600, .34, -.2, .2, .985)
# the ground lets go
boom(69.5, 95, 24, 3.0, 1.25); boom(69.56, 210, 40, 1.0, .6); a = bp(ns(3.0), 35, 500); fx.add(shape(nrm(a), [(0, 0), (.02, 1), (.8, .55), (2.9, .75), (2.97, 0)]), 69.5, .60); a = sweep_bp(3.0, [(0, 3500), (.5, 900), (2.9, 4200)], .5); fx.add(shape(nrm(a), [(0, 0), (.01, 1), (.5, .25), (2.9, .9), (2.96, 0)]), 69.5, .34); grains(69.6, 2.6, 420, (600, 4200), .055)
x = T(2.9); fx.add(shape(((np.sin(TAU * 3136 * x) + .6 * np.sin(TAU * 3141 * x))[:, None].repeat(2, 1)).astype(np.float32), [(0, 1), (.4, .8), (2.9, 0)]), 72.46, .010)
# one pair of feet, one lantern
for k in range(12):
    t = 75.18 + k * .5435
    if t < 81.0: a = ns(.30); y = bp(a, 900, 5200) * (np.exp(-T(.30) * 14) * np.minimum(1, T(.30) / .03))[:, None] + bp(a, 70, 260) * 3 * np.exp(-T(.30) * 26)[:, None]; fx.add(nrm(y), t, .05 + .010 * k, .3 - .04 * k); 
    if k % 2 == 0 and t < 81: chirp(t + .12, 1500, 1750, .10, .010 + .001 * k, .3)
whoosh(81.0, .9, 300, 1200, .12, 0, 0, .8); boom(81.85, 120, 46, 1.4, .45); whoosh(81.8, 2.6, 260, 2200, .30, -.4, .4, .3); grains(81.9, 3.4, 240, (2300, 7200), .040)
for t, f, p in ((83.0, 2500, -.4), (83.35, 2900, -.4), (84.1, 2300, .5), (84.55, 3100, .1), (86.2, 2700, -.5), (86.4, 3200, -.5), (88.1, 2500, .5), (89.0, 3000, -.2), (90.3, 2600, .3)): chirp(t, f, f * 1.3, .08, .045, p); chirp(t + .11, f * 1.15, f * 1.4, .06, .035, p)
# the lines run together
grains(93.0, 3.4, 260, (2000, 7600), .035, lambda u: u ** .8); whoosh(93.0, 2.6, 400, 2600, .20, -.7, .7, .7); boom(93.0, 105, 34, 2.2, .7)
# the quillet, again
S = 102.0; flutter(S + .33, .40, .13, -.6, 30); a = ns(.12); th = nrm(bp(a, 90, 600) * np.exp(-T(.12) * 40)[:, None]); fx.add(th, S + .75, .26, -.4); flutter(S + .93, .40, .13, -.3, 30); fx.add(th, S + 1.35, .30, 0); chirp(S + 1.62, 2500, 2500, .06, .10); chirp(S + 2.06, 2300, 3500, .20, .13, 0, 90); fan(S + 2.70, .46); chirp(S + 2.98, 3100, 4100, .07, .12); chirp(S + 3.08, 3300, 4300, .08, .12)
IR = hall(2.4, .02, 5200, 9); y = fx.a + wet(fx.a, IR) * .16 + far.a * .5 + wet(far.a, IR) * .9; z = np.ones(len(y), np.float32); z[int(72.48 * SR):int(74.95 * SR)] = .0; i = int(72.48 * SR); keep = fx.a[i:int(74.95 * SR)].copy(); y = y * z[:, None]; y[i:i + len(keep)] += keep; sf.write('build/audio/sfx.wav', y, SR, subtype='FLOAT'); print('sfx peak', np.abs(y).max())
