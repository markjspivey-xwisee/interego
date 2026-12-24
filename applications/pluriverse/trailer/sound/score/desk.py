"""The desk for the trailer. Everything is laid in film frames. Each part has a seat, a family (one of the seven stems), and goes to a real room by itself. A gate is a hole in the film: what rang before it does not come back after it.
The master is one curve of gain over time, the same for every stem, so the seven stems added up are the score to the last bit but one."""
import json, shutil, gc, glob, hashlib
from studio import *
from falls import CUT
FRAMES = CUT['end']; LEN = FRAMES / FPS; fr = lambda f: f / FPS
STEMS = ['low', 'strings', 'choir', 'piano', 'metal', 'drums', 'effects']
# part: family, pan, width, how far back, to the stage, to the chapel, colour
SEAT = {
 'basses': ('low', .22, .4, .2, .20, .05, [('hp', 30), ('pk', 180, .8, -2)]), 'tuba': ('low', .2, .4, .45, .3, .05, [('hp', 30)]), 'pedal': ('low', 0, .6, .3, .25, .25, [('hp', 26)]), 'ground': ('low', 0, .7, 0, .10, .05, [('hp', 22)]), 'lows': ('low', 0, 1., .35, .2, .45, [('hp', 28)]),
 'violins': ('strings', -.42, .8, .25, .30, .10, [('hp', 170), ('pk', 3000, .6, 2.5), ('hs', 6500, .7, 5.5)]), 'violins2': ('strings', -.18, .8, .3, .32, .10, [('hp', 170), ('pk', 3000, .6, 2), ('hs', 6500, .7, 4.5)]), 'violas': ('strings', .2, .7, .3, .32, .10, [('hp', 110), ('pk', 420, .9, -1.5), ('pk', 2600, .6, 3)]), 'cellos': ('strings', .38, .7, .2, .28, .08, [('hp', 55), ('pk', 260, .8, -2.5), ('pk', 2200, .6, 3)]),
 'cello1': ('strings', .05, .5, .02, .20, .30, [('hp', 55), ('pk', 300, .9, -1.5), ('hs', 6000, .7, 1.5)]), 'violin1': ('strings', -.1, .5, .1, .2, .3, [('hp', 200), ('pk', 2800, .9, -2)]), 'left': ('strings', -.50, .5, .15, .26, .10, [('hp', 120), ('pk', 2800, .6, 2.5)]), 'right': ('strings', .50, .5, .15, .26, .10, [('hp', 120), ('pk', 2800, .6, 2.5)]),
 'horns': ('strings', -.30, .7, .5, .45, .12, [('hp', 60), ('pk', 350, .8, -2), ('hs', 2000, .6, 3)]), 'horns2': ('strings', .42, .5, .4, .42, .11, [('hp', 60), ('pk', 350, .8, -2), ('hs', 2000, .6, 3.5)]), 'trombones': ('strings', .3, .6, .5, .38, .08, [('hp', 50), ('pk', 260, .8, -2), ('hs', 2200, .6, 3)]), 'trumpets': ('strings', .14, .6, .55, .4, .1, [('hp', 150), ('hs', 3000, .6, 2.5)]), 'flute': ('strings', -.05, .5, .0, .10, .26, [('hp', 210), ('hs', 7000, .7, 1.)]),
 'choir': ('choir', 0, 1., .3, .22, .42, [('hp', 110), ('pk', 300, .8, -1.5), ('pk', 2900, .7, 2.5), ('hs', 6500, .7, 5)]), 'singer': ('choir', 0, .5, .0, .06, .26, [('hp', 140), ('hs', 7000, .7, 1.5)]), 'second': ('choir', .16, .5, .0, .06, .28, [('hp', 140), ('hs', 7000, .7, 1.)]), 'afar': ('choir', 0, 1., .4, .10, .14, [('hp', 160)]), 'men': ('choir', 0, .8, .2, .12, .42, [('hp', 80)]), 'cleft': ('choir', -.48, .5, .2, .14, .30, [('hp', 110)]), 'cright': ('choir', .48, .5, .2, .14, .30, [('hp', 110)]),
 'piano': ('piano', -.06, .85, .1, .22, .22, [('hp', 32), ('pk', 280, .8, -2)]), 'harp': ('piano', .3, .6, .3, .3, .25, [('hp', 60)]),
 'bells': ('metal', .1, .9, .3, .22, .24, [('hp', 120)]), 'glass': ('metal', 0, 1.2, .1, .18, .40, [('hp', 180)]), 'gong': ('metal', 0, 1.2, .3, .25, .2, [('hp', 60)]),
 'planks': ('drums', 0, .9, .12, .28, .05, [('hp', 38), ('hs', 2500, .6, 3), ('hs', 7000, .7, 2)]), 'timpani': ('drums', -.18, .6, .45, .42, .06, [('hp', 35), ('pk', 114, 10, -9), ('pk', 1600, .7, 3)]), 'drum': ('drums', 0, .8, .25, .32, .05, [('hp', 26)]),
 'boots': ('effects', 0, .8, .0, .08, .03, [('hp', 50)]), 'far': ('effects', 0, 1., .25, .10, .55, [('hp', 60)]), 'sky': ('effects', 0, 1., .05, .06, .08, [('hp', 60)]), 'wood': ('effects', 0, 1., .05, .22, .08, [('hp', 40)]), 'water': ('effects', 0, 1.2, 0, .04, .02, [('hp', 45)]), 'air': ('effects', 0, 1.3, 0, 0, .03, [('hp', 60)]), 'page': ('effects', 0, 1., .05, .10, .20, []), 'floor': ('effects', 0, 1.2, 0, 0, 0, [('hp', 90)]), 'fire': ('effects', 0, 1.1, 0, .08, .05, [('hp', 50)]), 'turn': ('effects', 0, 1.1, 0, .05, .05, [('hp', 28)]), 'breath': ('effects', 0, .6, 0, .04, .05, [('hp', 150)])}
os.makedirs(HERE + '/work/wet', exist_ok=True)
class Desk:
    def __init__(s): s.parts = {}; s.trim = {}; s.auto = {}; s.score = []; s.cues = []; s.gates = []; s.send = {}; s.under = []; s.squash = {}; s.lift = {}; s.off = 0
    def add(s, part, what, gain=0., pan=None):
        assert part in SEAT, part
        for y, t in (what if isinstance(what, list) else [what]):
            y = stereo(y); s.parts.setdefault(part, []).append((place(y, pan) if pan is not None else y, float(t) + fr(s.off), float(db(gain + s.lift.get(part, 0)))))
    def note(s, p, f, n, part): s.score.append([float(p), fr(f + s.off), fr(n), part])
    def cue(s, f, what, part): s.cues.append((float(f + s.off), what, part))
    def gate(s, a, b, out=2., into=0., let=(), dead=False): s.gates.append((fr(a + s.off), fr(b + s.off), fr(out), fr(into), tuple(let) + (() if dead else ('floor',)))) # only a dead one takes the floor away too
    def played(s, part): # all that a part plays, where what began before a gate does not go on after it
        b = silence(LEN + 8); H = [g for g in s.gates if part not in g[4]]
        for y, t, g in s.parts[part]:
            stop = next((a + f for a, z, f, _, _ in H if t < a - .002), None)
            if stop is not None and t + len(y) / SR > stop: y = y[:max(1, int((stop - t) * SR))]
            add(b, y, t, g)
        return b
    def render(s, target, ceiling=-1.2, hall=2.3, chapel=4.6, glue=(-17, 1.5), rides=None, only=None):
        n = int(LEN * SR); H = room('nave', hall, .012, .35, 110, -1.0); C = room('gallery', chapel, .028, 1, 170, 0); wet = {}; T = np.arange(n + 8 * SR) / SR
        for p in s.parts:
            if only and p not in only: continue
            b = s.played(p)
            fam, pan, w, far, h, c, bands = SEAT[p]; h, c = s.send.get(p, (h, c)); y = b; trim = float(db(s.trim.get(p, 0)))
            shelf = f'{HERE}/work/wet/{p}-' + hashlib.sha1(b.tobytes() + repr((SEAT[p], h, c, s.auto.get(p), s.gates, s.under, hall, chapel, s.squash.get(p), trim if p in s.squash else 0)).encode()).hexdigest()[:16] + '.npy'
            if os.path.exists(shelf): os.utime(shelf); wet[p] = np.load(shelf) * trim; continue
            if p in s.auto: y = y * env([(fr(f), v) for f, v in s.auto[p]], len(y), 'db').astype(np.float32)[:, None]
            y = eq(y, *bands) if bands else y; y = place(y, pan, w, far)
            if p in s.squash: y = compress(y * trim, *s.squash[p]) / trim
            holes = [g for g in s.gates if p not in g[4]]; out = np.zeros((n, 2), np.float32); start = 0.; into = 0.; busy = np.abs(y).max(1) > 1e-6
            for a, z, f, i, _ in holes + [(None,) * 5]: # only the stretch that sounds is worked on
                k = int(start * SR); stop = n if a is None else min(n, int((a + f) * SR) + 1); nz = np.flatnonzero(busy[k:stop]) if stop > k else []
                if len(nz):
                    i0 = k + int(nz[0]); i1 = k + int(nz[-1]) + 1; q = np.zeros((stop - i0, 2), np.float32); q[:i1 - i0] = y[i0:i1]; t = np.arange(i0, stop) / SR
                    if k: q *= (np.sin(np.clip((t - start) / max(into, .005), 0, 1) * np.pi / 2) ** 2)[:, None].astype(np.float32)
                    if a is not None: g = (.5 - .5 * np.cos(np.pi * np.interp(t, [a, a + f], [1, 0]))).astype(np.float32)[:, None]; q *= g
                    o = q.copy(); d = q[:i1 - i0]
                    for R, w in ((H, h * 1.9), (C, c * 1.7)):
                        if w: r_ = convolve(d, R)[:len(o)] * w; o[:len(r_)] += r_
                    lo = steep(o, 'lp', 110, 2); o = (o - lo + stereo(lo.mean(1)))
                    if a is not None: o *= g
                    out[i0:stop] += o
                if a is None: break
                start, into = z, i
            for a, z, pts in s.under: # below the surface: a low-pass over everything between two moments
                i0, i1 = int(fr(a) * SR), int(fr(z) * SR); seg = out[max(0, i0 - 4800):i1]
                if np.abs(seg).max() < 1e-6: continue
                fc = np.exp(np.interp(np.arange(len(seg)) / SR + max(0, i0 - 4800) / SR, [fr(q[0]) for q in pts], [np.log(q[1]) for q in pts])); v = sweep(sweep(seg, fc, .6), fc, .75); m = i0 - max(0, i0 - 4800); x = np.linspace(0, 1, 480)[:, None].astype(np.float32); keep = out[i0:i0 + 480].copy(); out[i0:i1] = v[m:]; out[i0:i0 + 480] = keep * (1 - x) + out[i0:i0 + 480] * x
            [os.remove(q) for q in glob.glob(f'{HERE}/work/wet/{p}-*.npy')]; np.save(shelf, out); wet[p] = out * trim
        gc.collect(); fam = {k: np.zeros((n, 2), np.float32) for k in STEMS}
        for p, o in wet.items(): fam[SEAT[p][0]] += o
        r = env([(fr(f), v) for f, v in rides], n, 'db').astype(np.float32) if rides else np.ones(n, np.float32); f = int(fr(6) * SR); r[-f:] = 0; g = int(fr(12) * SR); r[-f - g:-f] *= (.5 + .5 * np.cos(np.pi * np.arange(g) / g)).astype(np.float32)
        pre = sum(fam.values()) * r[:, None]; k = db(target - lufs(pre)); G = r * k
        for _ in range(6):
            y = pre * k; _, gl = compress(y, glue[0], glue[1], .03, .35, 10, 0, key=eq(y, ('hp', 90)), ret_gain=True); z = y * db(gl).astype(np.float32)[:, None]; z, li = limit(z, ceiling); d = target - lufs(z)
            if abs(d) < .03: break
            k *= db(d)
        G = (r * k * db(gl) * db(li)).astype(np.float32); fam = {a: b * G[:, None] for a, b in fam.items()}; wet = {a: b * G[:, None] for a, b in wet.items()}; mix = sum(b.astype(np.float64) for b in fam.values()); return mix, fam, wet, dict(gain=float(to_db(k)), glue=gl, limit=li)
