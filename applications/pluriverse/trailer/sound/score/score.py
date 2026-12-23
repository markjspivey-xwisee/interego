"""The score of the trailer, in film frames (24 a second). One unit is 6 frames, a quarter of a second; every cut lies on one.

The theme is 1 5, 2 4 3, and then home, 1: D A, E G F#, D. A leap up a fifth, a dip, and a fourth that settles onto the third. Three units, five, one, three, three, and the rest. The last note, home, is held back
all film: it is the name nobody has given yet. It is heard broken by one person (01), asked by a flute (03), carried by a few (05, 06), broken off again on the fourth (07), minor (10), then climbing instead of coming home, by
everybody (25), with a second line six units behind it, which is the round nobody notices yet; in 27 its fifth three times, one voice for each bridge; and at the end sung as that same round by two, who both get home (29, 30).
The harmony forks where the picture does: five places leave five low notes (15); two chords a semitone apart crowd each other (20) until an E flat comes in below, both open out, and they are one chord: nobody has left out a note that was their own.
Whatever a new filming can move (steps, falls, the water, the black) comes from the shots by way of marks.py. Everything repeated is played a little otherwise each time: another take, a few thousandths of a second, a little more or less of force."""
import sys
from desk import *
from foley import *
import sung
from falls import film_falls, CUT
import choir as chm
import marks as M, perform
D, Eb, E, F, Fs, G, A, Bb, B, C, Cs = 1, 16/15, 9/8, 6/5, 5/4, 4/3, 3/2, 8/5, 5/3, 9/5, 15/8
J = just; m = Desk(); FALLS = film_falls(); rng = np.random.default_rng(5); ON_CUT = set(CUT.values())
def seat(name): global rng; import zlib; rng = np.random.default_rng(zlib.crc32(name.encode())); TOOK.clear() # every scene throws its own dice, so that a step more in one does not change another
TOOK = {}
def turn(what, n, back=2): # one of n takes, never one of the last few
    last = TOOK.setdefault(what, []); k = int(rng.choice([i for i in range(n) if i not in last[-min(back, n - 1):]])); last.append(k); return k
def dy(v): return [(fr(a), b) for a, b in v] if isinstance(v, list) else v
def put(part, inst, r, f, n, dyn, gain=0., **k): # one held note: ratio over D3, from frame f, n frames
    p = J(r); m.add(part, hold(inst, p, fr(f), fr(n), dy(dyn), **k), gain); m.note(p, f, n, part)
def tune(part, inst, N, up=1, gain=0., **k): # [(ratio, frame, frames, dyn)]
    L = [(J(r * up), fr(f), fr(n), dy(d)) for r, f, n, d in N]; m.add(part, line(inst, L, **k), gain); [m.note(J(r * up), f, n, part) for r, f, n, _ in N]
def hit(part, inst, r, f, v, gain=0., **k): # short strokes are not on the grid to the sample, except where the picture is cut
    if inst.endswith('_spic'): v = float(np.clip(v + rng.normal(0, .035), .05, 1.)); t = fr(f) + (0 if round(f + m.off) in ON_CUT and k.get('desks') is None else float(np.clip(rng.normal(0, .006), -.014, .014)) * (.4 if round(f + m.off) in ON_CUT else 1))
    else: t = fr(f)
    m.add(part, strike(inst, J(r), t, float(v), **k), gain); m.note(J(r), f, 6, part)
def kettle(r, f, v, gain=0., damp=None, late=.004): # a hand on the skin after the stroke, or not
    v = float(np.clip(v + rng.normal(0, .03), .05, 1.)); p = J(r); t = fr(f); Z = sorted((q for q in zones('timpani') if abs(q['layer'] - v) <= .5), key=lambda q: (round(abs(q['base'] - p) / 4), abs(q['layer'] - v), q['tag']))[:4]; q = Z[turn('kettle', len(Z), 2)]; y = varispeed(audio(q['file']), p - (q['base'] + q['cents'] / 100) + rng.normal(0, .05)) * db(-20 - q['level']) * perform.gain_of(v, 30); y = eq(y, ('hs', 700, .6, 5 * (v - q['layer']) + rng.normal(0, 1)))
    if damp: n = int(damp * SR); y = y[:n + int(.25 * SR)].copy(); y[n:] *= (np.cos(np.linspace(0, np.pi / 2, max(1, len(y) - n))) ** 2)[:, None][:max(0, len(y) - n)]
    m.add('timpani', (y, t + (0 if round(f + m.off) in ON_CUT else float(rng.normal(0, late)))), gain); m.note(J(r), f, 6, 'timpani')
def people(part, r, f, n, dyn, k=4, gain=0., seed=0, **kw): m.add(part, choir(J(r), fr(f), fr(n), dy(dyn), n=k, seed=seed, **kw), gain); m.note(J(r), f, n, part)
def key(r, f, v, gain=0., damp=None, soft=.3): m.add('piano', piano(J(r), fr(f), v, damp=damp, soft=soft), gain); m.note(J(r), f, 18, 'piano')
CAN = lambda f0: [(D, f0, 18), (A, f0 + 18, 30), (E, f0 + 48, 6), (G, f0 + 54, 18), (Fs, f0 + 72, 24)] # the theme as it is
def swell(x, a, b): x = x.copy(); return fade(x, a, b)

# --- wood -----------------------------------------------------------------------------------------------------------
# Knocks out of two long recordings of wood: (reel, second, length, semitones down). The strongest moment of each is found and laid on the frame, since some of them begin with a rattle.
DEEP = [('Wood1', 3.40, .30, -5), ('Wood1', 11.21, .30, -5), ('Wood1', 20.65, .16, -5), ('Wood1', 174.77, .30, -8), ('Wood1', 286.08, .30, -9), ('Wood1', 204.62, .20, -9), ('Wood2', 55.09, .30, -2), ('Wood2', 162.46, .22, -9)]
LIGHT = [('Wood1', 2.93, .28, -4), ('Wood1', 17.00, .20, 0), ('Wood1', 28.94, .20, -6), ('Wood1', 58.24, .20, -11), ('Wood2', 122.01, .28, -12), ('Wood2', 125.06, .24, -4), ('Wood2', 140.92, .22, 0), ('Wood2', 157.06, .25, 2), ('Wood2', 163.64, .22, -9), ('Wood1', 16.02, .18, 1)]
@functools.lru_cache(None)
def knock(k, low):
    a, b, d, s = (DEEP if low else LIGHT)[k]; x = fx.reel(a, b - .03, d + .06); e = np.abs(x).max(1); i = int(np.argmax(e > .35 * e.max())); x = fade(x[max(0, i - int(.003 * SR)):], .002, .05); w = np.sqrt((x[:int(.05 * SR)] ** 2).mean()); x = x * float(.22 / w); return (np.tanh(x / .6) * .6).astype(np.float32), s # the first edge of the blow a little rounder, so that it is weight and not a click
def plank(f, v, low=False, pan=0., part='planks', gain=0., jit=.003): # the drum of this film is a bridge
    x, s = knock(turn('low' if low else 'light', len(DEEP if low else LIGHT), 3), low); y = varispeed(x, s - .5 + rng.normal(0, .45)); y = eq(y, ('lp', (1500 if low else 1800) + 9000 * v)); t = fr(f) - .002 + (float(np.clip(rng.normal(0, jit), -.008, .008)) if jit else 0); g = to_db(.05 + v * .5) + rng.normal(0, .8); m.add(part, (place(y, pan), t), g + gain + (-3 if low else -4))
    if low: m.add(part, (varispeed(quote('step-wood'), rng.normal(0, .4)), t), to_db(.4 + v) + gain + rng.normal(0, .6))
BD = {(int(q['name'].split('_v')[1][0]), int(q['name'].split('_rr')[1][0])): load(q['file']) for q in json.load(open(SOUND + '/lib/vsco/map.json'))['GM-StylePerc'] if q['name'].startswith('bdrumnewhit_v')} # seven strengths, two takes of each
def drum(f, v, gain=0., semis=0): # the two takes in turn; and the skin is never struck twice in the same spot
    k = TOOK.get('skin', 0) + 1; TOOK['skin'] = k; w = int(np.clip(v + rng.choice([-1, 0, 0, 1]), 1, 7)); y = BD[(w, 1 + k % 2)]; y = varispeed(y / np.abs(y).max(), semis + float(np.clip(rng.normal(0, .35), -.7, .7))); y = eq(y, ('hs', 400, .6, rng.normal(0, 1.2))); m.add('drum', (y, fr(f) + (0 if round(f + m.off) in ON_CUT else float(rng.normal(0, .003)))), -11 + v + gain + rng.normal(0, .8))
@functools.lru_cache(None)
def plate(tag): x = audio(next(q for q in zones('metal') if q['tag'] == tag)['file']); return x / np.abs(x).max()
def cymbal(tag, f, g, hp=300, sec=5., pan=0.): # struck: laid so that it sounds on the frame
    x = plate(tag); e = np.abs(x).max(1); i = max(0, int(np.argmax(e > .3)) - int(.004 * SR)); m.add('gong', (place(steep(fade(x[i:i + int(sec * SR)], .002, .4), 'hp', hp, 2), pan), fr(f)), g)
def swelled(tag, f0, f1, g, hp=300, power=1.6): # a roll that grows from nothing and is stopped by a hand
    x = plate(tag); n = int(fr(f1 - f0) * SR); w = int(.4 * SR); e = np.convolve((x ** 2).sum(1), np.ones(w) / w, 'same'); i = int(np.clip(np.argmax(e) - n // 2, 0, len(x) - n)); y = steep(x[i:i + n], 'hp', hp, 2) * (np.linspace(0, 1, n) ** power)[:, None].astype(np.float32); m.add('gong', (fade(y, .02, .012), fr(f0)), g)
def breathe(f, g, semis=0, pan=0., part='breath', long=1.): x = varispeed(fx.breath(), semis); x = x[:int(len(x) * long)]; m.add(part, (place(fade(x, .04, .06), pan), fr(f) - len(x) / SR), g) # somebody fills their lungs, and is done with it on the frame
RUN, DOCK = [h for h, g in hits('273409') if g > -9], [h for h, g in hits('275252') if g > -9]; EARTH, SNOW, GRASS = [h for h, g in hits('353799') if g > -14], [h for h, g in hits('379212') if g > -13], [h for h, g in hits('48248') if g > -9]
def boot(f, v=.7, on='wood', part='boots', pan=0., gain=0., top=9000):
    j = int(rng.integers(1000)); o = silence(.75)
    if on == 'wood': add(o, varispeed(cut('273409', RUN[j % len(RUN)], .33, .002, .15, 45), rng.normal(-1.0, .5)), 0, .8); add(o, varispeed(cut('275252', DOCK[j % len(DOCK)], .42, .002, .2, 45), rng.normal(0, .6)), .0, .55); add(o, varispeed(fx.reel('Wood1', 155.95, .12), -8 + rng.normal(0, .6)), .0, 1.2)
    if on == 'earth': add(o, cut('353799', EARTH[j % len(EARTH)], .30, .003, .12, 60), 0, .7); add(o, cut('48248', GRASS[j % len(GRASS)], .22, .003, .1, 200), .01, .25); add(o, varispeed(cut('275252', DOCK[j % len(DOCK)], .3, .002, .15, 45), -3), 0, .25)
    if on == 'snow': add(o, cut('379212', SNOW[j % len(SNOW)], .34, .01, .12, 120), 0, .9); add(o, quote('step-snow'), 0, 1.0)
    if on == 'ash': add(o, quote('step-ash'), 0, 1.6); add(o, cut('353799', EARTH[j % len(EARTH)], .2, .004, .1, 80), 0, .3)
    o = eq(o, ('lp', 1500 + top * v)); m.add(part, (place(o, pan), fr(f)), to_db(v) + gain)
def steps(shot, who, lo, hi, on, v=.7, part='boots', pan=0., gain=0., grow=0., top=9000):
    p = next(q for w, q in FALLS[shot]['who'].items() if (q['me'] if who == 'me' else w == who)); r = []
    for t, side, *_ in p['falls']:
        f = CUT[shot] + t * FPS # in the film; what a scene lays is moved by m.off
        if lo <= f < hi: f -= m.off; boot(f, v * (.92 if side == 'L' else 1) + grow * (f + m.off - lo) / max(1, hi - lo), on, part, pan + (-.06 if side == 'L' else .06), gain, top); r.append(f)
    return r
def air(name, f0, f1, g, a=6, b=6, part='air', at=0.): # a bed: page weather or a recording, from frame to frame
    n = int(fr(f1 - f0 + b) * SR); x = quote(name) if not name.isdigit() else steep(clip(name)[int(at * SR):], 'hp', 60, 4); k = int(np.ceil(n / max(1, len(x) - SR))) + 1; o = silence(n / SR + 1); t = 0.; X = min(1.0, len(x) / SR / 4)
    for i in range(k):
        y = x.copy(); w = int(X * SR); y[:w] *= np.sin(np.linspace(0, np.pi / 2, w))[:, None].astype(np.float32) if i else 1; y[-w:] *= np.cos(np.linspace(0, np.pi / 2, w))[:, None].astype(np.float32); add(o, y, t); t += len(x) / SR - X
        if t > n / SR: break
    m.add(part, (fade(o[:n], fr(a), fr(b)), fr(f0)), g)
def gull(f, g, pan=0., k='73497', t=.0, d=1.3, semis=0, part='sky'): m.add(part, (varispeed(place(cut(k, t, d, .02, .2, 500, .5), pan, 1, .4), semis), fr(f)), g)
def slow_noise(sec, seed, a, b, q=.8, color=-3): n = int(sec * SR); return sweep(noise(sec, seed, color)[:n], np.geomspace(a, b, n), q, 'bp')

WET, SEA = M.WET, 114 # the frame in which the water closes over them; and where we are out of it again, which is a cut
# =====================================================================================================================
def s01(): # one person, running, singing. The bridge stops being so.
    N = [(J(2 * D), fr(-5), fr(23)), (J(2 * A), fr(18), fr(24)), (J(2 * E), fr(42), fr(6)), (J(2 * G), fr(48), fr(max(20, WET - 45)))]; y, t = sung.phrase(ONE, N, [(0, .56), (fr(18), .62), (fr(32), .72), (fr(43), .64), (fr(50), .72), (fr(60), .74)], rel=.3, att=.05, vib=(5, 0, 1), cut=fr(WET - .5), seed=1); k = int(-t * SR); y = fade(y[k:], .004, .004); m.add('singer', (y, 0.), 0); [m.note(p, max(0, a * 24), l * 24, 'singer') for p, a, l in N]
    m.cue(18, 'singer: the leap', 'singer')
    got = steps('01a', 'me', 0, 41, 'wood', .75, gain=0); [m.cue(f, 'boot', 'boots') for f in got if f > 5]
    m.add('wood', (fx.creak(.6, [(0, 9), (.3, 24), (.6, 46)], 3, 1.3), fr(28)), -11)
    c = silence(2.4); add(c, cut('183453', .028, .55, .001, .2, 50), 0, .7); add(c, varispeed(fx.reel('Wood2', 126.55, .65, 60), -8), .002, 1.0); add(c, varispeed(fx.reel('Wood2', 129.42, .5, 60), -3), .04, .5); y, _ = strike('timpani', 38, 0, .7); add(c, fade(varispeed(y, -7)[:2 * SR], .0, .4), .008, .5); m.add('wood', (c, fr(42)), -2); m.cue(42, 'the bridge fails', 'wood')
    for f, k, t, s, g, p in ((45, '349264', .405, -5, -5, -.35), (48.5, '349273', .435, -7, -6, .3), (52, '349271', .59, -6, -9, -.1), (56, '349264', .405, -10, -10, .45)): m.add('wood', (place(varispeed(cut(k, t, .7, .002, .4, 60), s), p, far=.4), fr(f)), g); m.add('far', (place(varispeed(cut(k, t, .7, .002, .4, 90), s), p, far=.6), fr(f)), g - 6)
    m.add('water', (cut('399577', .66, .5, .004, .3, 80), fr(M.TOUCH - .3)), -9) # their feet
    m.add('water', (cut('243519', 1.08, 2.6, .004, 1.2, 60), fr(WET - .4)), -6); m.add('water', (varispeed(cut('399577', .66, 1.2, .004, .8, 50), -5), fr(WET)), -5); m.cue(WET, 'water closes', 'water')
    air('air-sea', 0, WET + 7, -6, 0, 3); air('air-calm', 0, WET + 7, -8, 0, 3); air('360449', 0, WET + 7, -10, 0, 3, at=1.); gull(22, -27, .5)
    m.under.append((WET, SEA, [(WET, 14000), (WET + 1.5, 3000), (WET + 7, 900), (WET + 24, 650), (SEA, 700)]))
def s02(): # the picture stays above and shows that nobody is there; the sound goes down with them, until the cut to the shore
    f = WET - 1; n = int(fr(SEA - f + 8) * SR); T = np.arange(n) / SR; y = eq(noise(fr(SEA - f + 8), 9, -6)[:n], ('lp', 160), ('hp', 30)); m.add('water', (fade(y * (1 + .4 * np.sin(2 * np.pi * .31 * T))[:, None].astype(np.float32), .3, .05), fr(f - 2)), -30)
    n = SEA - f + 4; put('basses', 'basses', D / 2, f + 2, n, [(0, .05), (18, .34), (36, .36), (n, .30)], 0, att=.5, tail=.3); put('cellos', 'cellos', D, f + 5, n - 3, [(0, .03), (22, .2), (n - 3, .18)], -4, att=.7, tail=.3)
    put('cellos', 'cellos', 2 * A, f + 9, n - 7, [(0, .03), (20, .18), (n - 7, .14)], -4, att=.6, tail=.3) # what a telephone still has of it
    o = silence(fr(60)); [add(o, fx.cloud(73.42 * r, np.linspace(.35, .95, len(o)), np.interp(np.arange(len(o)) / SR, [0, .8, 2.1, 2.5], [0, 1, .8, 0]) * g, 30 + i, .5), 0) for i, (r, g) in enumerate(((1, .12), (2, .06), (3, .035)))]; m.add('ground', (o, fr(f + 3)), -6)
    H = [h for h, g in hits('332658') if g > -12]; b = f + 26 # the last of their breath comes up
    for k, d, s, p, t, g in ((3, .16, -9, .15, 0, -13), (4, .10, -5, .2, 3.4, -14), (5, .08, -3, .26, 5.6, -17), (3, .07, -2, .1, 9.8, -19)): m.add('water', (place(varispeed(cut('332658', H[k % len(H)], d, .004, .04, 60), s), p), fr(b + t)), g)
    m.cue(b, 'a bubble', 'water')
def flute(N, gain=0., puff=1., **k): # close, more breath than tone
    tune('flute', 'flute1', N, 2, gain, **{**dict(att=.07, solo=True, desks=1, sway=5, tail=.35, span=26), **k})
    for r, f, n, d in N:
        s = fr(n) + .12; q = d if np.isscalar(d) else max(b for _, b in d); y = sweep(noise(s, int(f) + 7, -2), np.full(int(s * SR), J(r * 2) and 440 * 2 ** ((J(r * 2) - 69) / 12) * 2), 1.6, 'bp') + .5 * steep(noise(s, int(f) + 9, -3), 'hp', 2500, 2); c = np.interp(np.arange(len(y)) / SR, [0, .03, .11, s - .1, s], [0, 1, .45, .30, 0]); m.add('flute', (y * c[:, None].astype(np.float32), fr(f) - .015), -40 + 10 * (q - .4) * 2 + 20 * np.log10(max(puff, 1e-3)) + gain)
def s03(): # above it again: somebody on the shore says a thing
    m.gate(131.2, 132, .75, 0)
    air('air-calm', 132, 194, -4, 2, 2); air('air-sea', 132, 194, -5, 2, 2); air('360449', 132, 194, -2, 1, 2, at=6.8); air('192766', 132, 194, -30, 2, 2, at=11.); gull(139, -21, -.55, t=.3, d=1.1); gull(176, -26, .6, '75195', 1.2, .6)
    V = [(D, 135, 4, .42), (A, 139, 12, [(0, .5), (7, .56), (12, .46)]), (E, 151, 3, .42), (G, 154, 6, .48), (Fs, 160, 10, [(0, .52), (10, .42)]), (E, 172, 3, .38), (Fs, 175, 6, .46), (E, 181, 9, [(0, .5), (9, .36)])]; flute(V, 0, 1.4); m.cue(135, 'flute: "That"', 'flute'); m.cue(139, 'flute: "bridge"', 'flute'); m.cue(181, 'flute: "two"', 'flute')
def s04(): # stillness, a breath, a touch. The voice holds its note through the answer of the page, until another joins it in 05
    f = M.PRESS; m.gate(174, 186, 1.5, 9); m.add('page', (fade(fx.ready('sworn_1')[:int(4.4 * SR)], .002, .4), fr(f) - .78), 1); m.cue(f, 'a finger: the name', 'page')
    n = 288 - f; m.add('second', sing('f9', [(J(2 * D), fr(f), fr(n), [(0, .1), (.6, .36), (fr(n) - 1.1, .35), (fr(n), .1)])], 'uo', att=.35, rel=.5, seed=4, vib=(5, 8, 1.4)), 0); m.note(J(2 * D), f, n, 'second'); put('cellos', 'cellos', D, f + 1, n + 4, [(0, .04), (26, .26), (n + 4, .22)], -3, att=.8)
def s05(): # wet paint to wood
    sec = fr(60) / .86; x = fx.solid(sec, 3); m.add('page', (fade(x[:int((sec + 1.6) * SR)], .002, .4), fr(330) - .86 * sec), -3)
    m.add('singer', sing('f3', [(J(2 * A), fr(297.8), fr(42), [(0, .2), (.6, .46), (1.75, .2)])], 'oo', att=.16, rel=.5, seed=2, vib=(5, 8, .8)), -1); m.note(J(2 * A), 300, 40, 'singer'); m.add('page', (fade(quote('vouch-2')[:int(2.4 * SR)], .001, .4), fr(300)), -13); m.cue(300, 'the second name, a fifth above', 'singer')
    for i, f in enumerate(np.linspace(288, 326, 15) + rng.normal(0, .5, 15)): plank(f, .12 + .16 * i / 15, pan=.7 - 1.4 * i / 15, part='wood', gain=-9)
    air('air-sea', 260, 372, -8, 12, 2); air('360449', 260, 372, -5, 12, 2, at=8.); gull(279, -27, -.5, t=1.4, d=.9); m.cue(330, 'it holds: the knock', 'page')
    steps('05', 'me', 294, 302, 'earth', .5, pan=.3, gain=-3); steps('05', 'me', 302, 336, 'wood', .55, pan=.2, gain=-2)
def theme1(): # 330 to 438: carried by a few, and it feels good
    t = CAN(330); d = [.40, [(0, .48), (18, .52), (30, .48)], .46, [(0, .52), (18, .54)], [(0, .55), (18, .56), (36, .44)]]; N = [(r, f, 36 if r == Fs else n, d[i]) for i, (r, f, n) in enumerate(t)]
    tune('horns', 'horn1', N, 2, 1, att=.09, desks=1); tune('violas', 'violas', [(r, f, n, .36 if i == 0 else .46) for i, (r, f, n, _) in enumerate(N)], 2, 1, att=.12); tune('violins', 'violins', [(A, 366, 12, [(0, .1), (12, .46)]), (E, 378, 6, .46), (G, 384, 18, [(0, .5), (18, .54)]), (Fs, 402, 36, [(0, .56), (18, .56), (36, .3)])], 4, -1, att=.15); m.cue(330, 'theme, carried', 'horns'); m.cue(348, 'theme: the fifth', 'horns')
    put('cellos', 'cellos', D, 330, 42, [(0, .24), (42, .36)], -2, att=.2)
    for r, f, n, v in ((D / 2, 372, 12, .55), (G / 4, 384, 18, .56), (B / 4, 402, 18, .58), (A / 4, 420, 18, .54)): put('basses', 'basses', r, f, n, [(0, v), (n, v - .1)], 0, att=.07); put('cellos', 'cellos', r * 2, f, n, [(0, v), (n, v - .1)], 0, att=.07)
    for rs, f, n in (((A, 2 * D), 372, 12), ((B, 2 * D), 384, 18), ((B, 2 * D), 402, 18), ((A, 2 * D), 420, 18)): [put('violins2', 'violins' if r > 1.4 else 'violas', r * (1 if r > 1.4 else 1), f, n, .36, -5, att=.12, seed=3) for r in rs]
    m.cue(372, 'low strings, boots on wood', 'basses'); kettle(D / 2, 372, .5, -4); drum(372, 3, -4)
    P = [(330, .5, 1), (348, .42, 1), (360, .2, 0), (366, .3, 0), (372, .72, 1), (378, .22, 0), (384, .6, 1), (390, .22, 0), (396, .5, 0), (402, .7, 1), (408, .24, 0), (414, .2, 0), (420, .6, 1), (426, .24, 0), (432, .3, 0)]; [plank(f, v, bool(l), rng.uniform(-.4, .4)) for f, v, l in P]
    ost = {372: (D, A), 384: (G / 2, B), 402: (B / 2, Fs), 420: (A / 2, D)}
    for f in range(348, 438, 6): a, b = ost[max([q for q in ost if q <= f] or [372])]; i = (f - 330) // 6; v = .26 + .2 * min(1, (f - 348) / 40); hit('cellos', 'cellos_spic', a if i % 3 == 0 else b, f, v * (1.2 if i % 3 == 0 else .85), -3, desks=2)
    steps('06', 'me', 338, 402, 'wood', .7, gain=-1); air('air-sea', 372, 438, -10, 2, 2); air('360449', 372, 438, -8, 2, 2, at=2.)
def s07(): # the pulse falls to one plank; the flute, plain; and it is not finished. Then the same place, and nobody there
    N = CAN(402); d = [.44, [(0, .5), (18, .56), (30, .48)], .46, [(0, .5), (18, .54)]]; flute([(r, f, n if r != G else 19, d[i]) for i, (r, f, n) in enumerate(N[:4])], 0, 1.0); [plank(f, .3, True, .0, gain=-4) for f in (402, 420, 438, 456)]; m.cue(402, 'flute alone, one plank', 'flute')
    put('cellos', 'cellos', D, 402, 74, [(0, .3), (30, .2), (74, .2)], -3, att=.4); put('violas', 'violas', A, 414, 62, [(0, .05), (36, .16), (62, .16)], -4, att=1.)
    for a, b in ((402, 474), (510, 520)): air('air-calm', a, b, -6 if a < 480 else -12, 6, 3); air('air-wind', a, b, -10 if a < 480 else -13, 6, 3); air('360449', a, b, -4 if a < 480 else -11, 6, 3, at=10.)
    m.gate(474, 510, 2.2, 1.)
def s09(): # light is slow: everything goes, and comes again from the back of the church a beat behind
    air('air-wind', 516, 702, -7, 3, 10); air('180328', 516, 702, -19, 6, 20)
    for i, (r, f) in enumerate(((D, 522), (A, 540), (E, 558), (G, 576))):
        key(4 * r / (1 if i else 1), f, .34, -1, soft=.5); key(2 * r, f, .26, -5, soft=.6) if i == 0 else None
        for k, g in ((18, -3), (36, -9)): y, t0 = hold('vibebow', J(4 * r), fr(f + k), fr(30), [(0, .1), (.3, .55), (1.2, .1)], att=.25, desks=1, solo=True, tail=1.); m.add('glass', (place(y, (.35 if k == 18 else -.45), far=.6), t0), g - 3); m.note(J(4 * r), f + k, 24, 'glass')
    m.cue(522, 'piano: a note', 'piano'); m.cue(540, 'and it comes back', 'piano')
    for shot, lo, hi in (('09a', 516, 546), ('09b', 546, 600)):
        for t, side, *_ in FALLS[shot]['who'][next(w for w, q in FALLS[shot]['who'].items() if q['me'])]['falls']:
            f = CUT[shot] + t * 24
            if lo <= f < hi: boot(f, .55, 'snow', pan=-.1 if side == 'L' else .1, gain=-3); boot(f + 18, .4, 'snow', 'far', .3 if side == 'L' else -.3, -5, 3000); boot(f + 36, .3, 'snow', 'far', -.4, -13, 1800)
    [plank(f, .22, True, 0, gain=-8) for f in range(528, 702, 36)] # the pulse does not stop, it is only far down
def s10(): # one cello, one line. Its end is heard only in the room
    N = [(D, 618, 18, [(0, .5), (18, .56)]), (A, 636, 24, [(0, .62), (12, .74), (24, .64)]), (E, 660, 6, .56), (G, 666, 15, [(0, .62), (15, .66)]), (F, 681, 15, [(0, .62), (7, .56), (15, .34)])]; tune('cello1', 'cello1', N, 1, 2, att=.12, solo=True, desks=1, vib=(5.2, 13, .25), tail=.25, sway=4); m.cue(618, 'cello alone', 'cello1'); m.cue(636, 'cello: the fifth', 'cello1')
def s11(): # a small bell; and then the same bell with nobody to strike it
    y, _ = strike('tubular', J(4 * D), 0, .52); z, _ = strike('glock', J(8 * D), 0, .3); b = silence(7); add(b, y, 0, 2.6); add(b, z, 0, 1.6); add(b, quote('bell'), 0, .45); m.add('bells', (b[:int(fr(36) * SR)], fr(702)), 0); m.note(J(4 * D), 702, 36, 'bells'); m.cue(702, 'a bell', 'bells'); m.gate(735.5, 738, 2.5, 0, ('air', 'far', 'sky'))
    k = int(.5 * SR); r = b[k:].copy(); r = r * (np.sin(np.clip(np.arange(len(r)) / SR / .30, 0, 1) * np.pi / 2) ** 2 * np.exp(-np.arange(len(r)) / SR / .85))[:, None].astype(np.float32); m.add('bells', (r, fr(738)), 3); m.cue(738, 'only the ring', 'bells')
    air('air-rain', 702, 780, -13, 2, 26); air('air-calm', 696, 780, -9, 6, 26); m.gate(778, 790, 8, 1)
def s13(): # what is burnt is read
    x = fade(fx.ash(4.0)[int(.45 * SR):int(3.45 * SR)], .004, .35); m.add('fire', (x, fr(846)), 2); m.cue(846, 'ash', 'fire'); air('air-ashfall', 846, 996, 0, 3, 20, 'fire'); air('410404', 846, 922, -12, 3, 6, 'fire', at=.4)
    for i, f in enumerate((846, 864, 882)): plank(f, .40 - .03 * i, True, 0, gain=-1); kettle(D / 2, f, .22, -7)
    put('basses', 'basses', D / 2, 846, 64, [(0, .1), (20, .26), (64, .2)], -2, att=.4); put('cellos', 'cellos_trem', D, 850, 60, [(0, .04), (30, .2), (60, .14)], -6, att=.6); put('cellos', 'cellos_trem', A, 854, 56, [(0, .03), (28, .17), (56, .12)], -3, att=.7, seed=3)
    steps('13', 'Isel Tarrow', 792, 830, 'ash', .45, pan=.25, gain=-3)
BURN = M.BURN # the frame in which the spoon goes into the fire
def s14(): # the fire takes one breath in, the spoon catches; one low voice; and then nobody fills it
    c = BURN; n = int(fr(8.5) * SR); u = np.linspace(0, 1, n); b = slow_noise(fr(8.5), 77, 260, 2400, 1.0) * (u ** 2.2)[:, None].astype(np.float32); f = fade(cut('378639', 3.1, 1.6, .01, .1, 60)[::-1], .01, .01)[-n:]; o = b * .35 + f * (u ** 2)[:, None].astype(np.float32) * .9; o[-240:] *= np.linspace(1, 0, 240)[:, None]; m.add('fire', (o, fr(c - 8.5)), -8); m.cue(c, 'the spoon catches', 'fire')
    m.add('fire', (cut('378639', 4.19, 1.4, .003, .9, 60), fr(c)), -10); m.add('fire', (quote('fire'), fr(c)), -2); air('409741', c + 2, 930, -2, 6, 10, 'fire'); air('410404', c + 6, 930, -16, 10, 12, 'fire', at=6.4); [plank(f, .25, True, 0, gain=-6) for f in (882, 900)]
    L = [(J(D), fr(864), fr(18), [(0, .12), (.5, .42)]), (J(A), fr(882), fr(34), [(0, .48), (.6, .52), (1.4, .10)])]; m.add('men', sing('m3', L, 'uo', att=.35, rel=.6, seed=8, vib=(4.8, 10, .7)), 0); [m.note(p, a * 24, l * 24, 'men') for p, a, l, _ in L]; m.cue(882, 'a low voice', 'men')
TURNS = (1038, 1077, 1110, 1136.5)
LOWS = [(D / 2, 996, -.0), (A / 2, 1038, -.45), (F, 1077, .45), (C / 1 / 1, 1110, -.7), (2 * Eb / 2 * 1, 1137, .7)]
def s15(): # five places, and each leaves a note
    m.add('singer', sing('f3', [(J(2 * D), fr(996), fr(120), [(0, .1), (1., .34), (5., .4)])], 'oo', att=.6, rel=.6, vib=(5, 5, 2.5), seed=5), -5); put('violin1', 'violin1', 2 * D, 996, 246, [(0, .08), (24, .34), (150, .5), (246, .74)], 1, att=.6, solo=True, desks=1, tail=.2)
    end = 1242; lv = lambda f: .34 + .42 * (f - 996) / 240
    def low(part, inst, r, f, g, pan, **k): d = [(0, .1), (9, lv(f) + .08), (end - f, .78)]; y, t = hold(inst, J(r), fr(f - .8), fr(end - f + .8), dy(d), **{**dict(att=.18, tail=.3), **k}); m.add(part, (place(y, pan), t), g); m.note(J(r), f, end - f, part)
    low('lows', 'basses', D / 2, 996, 0, 0); low('lows', 'cellos', D, 996, -4, 0)
    low('lows', 'trombones', A / 2, 1038, 5, -.4); low('lows', 'cellos', A / 2, 1038, -2, -.4, seed=2)
    low('lows', 'horns', F, 1077, 1, .45); low('lows', 'violas', F, 1077, 0, .45)
    low('lows', 'trombones', C, 1110, 3, -.6, seed=3); m.add('lows', (place(hold('organ', J(C), fr(1110), fr(132), dy([(0, .2), (132, .6)]), att=.2, desks=1, tail=.2)[0], -.6), fr(1110)), -8)
    for r, k, g in ((Eb, 5, 2), (2 * Eb, 4, -2)): people('men' if r < 1.5 else 'choir', r, 1135.4, 106.6, [(0, .3), (10, .6), (99, .9)], k, g, 31, att=.12, rel=.15)
    low('lows', 'horns', 2 * Eb / 1 / 1, 1137, 0, .6, seed=5)
    for f, w in zip(TURNS, (1.7, 1.6, 1.3, 1.3)): x = steep(fx.turning(w), 'hp', 70, 2); i = int(.52 * w * SR); m.add('turn', (fade(x[:int((w + .9) * SR)], .002, .4), fr(f) - .52 * w), -5)
    for (r, f, p), n in zip(LOWS, ('D', 'A', 'F', 'C', 'E flat')): m.cue(f, 'a place leaves its note: ' + n, 'lows' if n != 'E flat' else 'men')
    P = [1002, 1020, 1038, 1056, 1077, 1092, 1110, 1119, 1128, 1137, 1146, 1155]
    for i, f in enumerate(P):
        u = (f - 996) / 180; v = .34 + .5 * u; plank(f, v, True, 0, gain=-1); kettle(D / 2, f, .3 + .45 * u, -4, damp=.5); hit('basses', 'basses_spic', D / 2, f, .4 + .4 * u, -1); hit('cellos', 'cellos_spic', D, f, .4 + .4 * u, -1, desks=2)
        if f >= 1077: drum(f, 2 + int(2.5 * (u - .4)), -4)
        if f >= 1110: [plank(f + 4.5, .2 + .3 * u, pan=rng.uniform(-.7, .7)), hit('cellos', 'cellos_spic', A, f + 4.5, .4 + .3 * u, -3, desks=2)]
BURST = [(1098, 18, 2 * D), (1116, 12, 2 * F), (1128, 12, 2 * A), (1140, 12, 2 * C), (1152, 12, 4 * Eb), (1164, 6, 4 * F), (1170, 6, 4 * G), (1176, 6, 4 * A), (1182, 6, 4 * Bb), (1188, 6, 4 * C)]
def s16(): # ten places: under each a deep stroke, over each a glass, always higher. A beat before the two that quarrel the ground goes, and the glass climbs on by itself
    for i, (f, n, r) in enumerate(BURST):
        for up, inst, g in ((1, 'vibebow', 2), (2, 'vibebow', -5)):
            if J(r * up) > 89: continue
            y, t0 = hold(inst, J(r * up), fr(f), fr(n + 6) if f < 1152 else fr(n + 1) if f < 1164 else fr(n - .5), [(0, .8), (.2, .95), (.9, .8)], att=.02, desks=1, solo=True, tail=.6 if f < 1152 else .15 if f < 1164 else .06); m.add('glass', (place(y, (-.4, .4, -.25, .25)[i % 4]), t0), g + (-1 if f < 1164 else -3 if f < 1176 else -4) + {1164: 6, 1170: 3, 1176: 7, 1182: 1, 1188: 5}.get(f, 0)); m.note(J(r * up), f, n, 'glass')
        y, _ = strike('crotales', min(108, J(r * 8)), 0, .55); m.add('glass', (eq(y, ('hp', 900)), fr(f)), -18); m.add('glass', (sweep(noise(.5, 60 + i, 0), np.full(24000, 5200.), 2.5, 'bp') * env([(0, 0), (.012, 1), (.12, .3), (.5, 0)], 24000, 'cos')[:, None].astype(np.float32), fr(f)), -31); m.cue(f, f'glass {i + 1}', 'glass')
        if f >= 1176: continue
        v = .74 + .03 * i; plank(f, v, True, 0, jit=0); kettle(D / 2, f, v, -1, damp=.5); drum(f, 4 if i else 5, -2); hit('basses', 'basses_spic', D / 2, f, v + .05, 1); hit('cellos', 'cellos_spic', D, f, v + .05, 0, desks=2); y, _ = strike('timpani', 38 + (i % 3 - 1) * .4, 0, .8 - .06 * (i % 2), seed=int(rng.integers(1000))); m.add('drum', (fade(varispeed(y, rng.normal(-7, .3))[:int(1.6 * SR)], .0, .4), fr(f)), -8)
        for k in range(1, n // 6): hit('cellos', 'cellos_spic', (A, D)[k % 2], f + 6 * k, .6, -3, desks=2); plank(f + 6 * k, .3, pan=rng.uniform(-.7, .7))
    x = plate('40tamtam.ff'); L = int(fr(60) * SR); m.add('gong', (fade(x[:L][::-1], 1.2, .008), fr(1116)), -13)
    m.gate(1176, 1178, 1.2, 0, ('glass', 'air')); m.gate(1194, 1197, .35, 0, ('left', 'right', 'air', 'cleft', 'cright')); m.cue(1194, 'cut to the first of the two', 'left')
def s20(): # a chord with its bridge; another, a semitone off, with its own; then both at once, and neither gives way. Then one note comes in under both
    air('air-sea', 1194, 1378, -10, 1, 12); air('360449', 1194, 1378, -10, 1, 12, at=3.)
    e = 1374; low, high = (D, F, A), (Eb, G, Bb)
    def chord(part, cp, tri, f, n, d, g=0, seed=0, sing_=True):
        for i, r in enumerate(tri): put(part, 'violas' if part == 'left' and i < 2 else 'violins', 2 * r, f, n, d, g - i, att=.03 if f in (1194, 1230) else .25, seed=seed + i, tail=.12)
        put(part, 'cellos' if part == 'left' else 'violas', tri[2], f, n, d, g - 2, att=.05, seed=seed + 5, tail=.12); [people(cp, 2 * r, f + 3, n - 3, [(0, .2), (14, .42), (n - 3, .44)], 3, 0, 50 + seed + i, att=.2, rel=.10, spread=.3) for i, r in enumerate(tri[:2])] if sing_ else None
    chord('left', 'cleft', low, 1194, 35, [(0, .60), (12, .48), (35, .56)], 1); chord('right', 'cright', high, 1230, 47, [(0, .62), (12, .48), (47, .58)], 1, 10); m.cue(1230, 'the other one', 'right')
    two = lambda n: [(0, .56), (12, .60), (n - 6, .74), (n, .66)]; f = 1324; chord('left', 'cleft', low, 1278, f - 1278 + 3, two(49), 1, 20); chord('right', 'cright', high, 1284, f - 1284 + 3, two(43), 1, 30); m.cue(1278, 'both at once', 'left')
    n = e - f + 4; bloom = [(0, .2), (7, .66), (28, .68), (n, .46)] # both bridges stand: neither gives up a colour, but each makes room. Left D A F, right B flat G, below them E flat, and no two neighbours a half step apart
    for part, cp, notes in (('left', 'cleft', ((2 * D, 'violas', 1), (2 * A, 'violins', 0), (4 * F, 'violins', -2))), ('right', 'cright', ((Bb, 'violas', 1), (2 * G, 'violins', 0)))):
        for i, (r, inst, g) in enumerate(notes): put(part, inst, r, f, n, bloom, g, att=.3, seed=40 + i, tail=.3)
        for i, (r, _, _) in enumerate(notes[:2]): people(cp, r, f + 2, n - 4, [(0, .12), (14, .46), (n - 4, .36)], 3, 0, 60 + i + 5 * (part == 'right'), att=.3, rel=.3, spread=.3)
    for part, inst, r, g in (('basses', 'basses', Eb / 2, 3), ('basses', 'bassnv', Eb / 2, 0), ('lows', 'cellos', Eb / 2, 1), ('tuba', 'tuba', Eb / 2, 6), ('pedal', 'pedal', Eb / 4, 2), ('pedal', 'pedal', Eb / 2, -3)): put(part, inst, r, f, n, bloom, g, att=.14)
    t = np.arange(int(fr(n + 10) * SR)) / SR; q = 73.42 * Eb / 2; s = (np.sin(2 * np.pi * q * t) + .35 * np.sin(4 * np.pi * q * t) + .12 * np.sin(6 * np.pi * q * t)) * np.interp(t, [0, .25, 1.2, fr(n), fr(n + 9)], [0, 1, .9, .6, 0]); m.add('ground', (stereo(s), fr(f)), -17); m.note(J(Eb / 4), f, n, 'ground')
    people('men', Bb, f, n - 4, [(0, .1), (14, .5), (n - 4, .36)], 5, 0, 71, att=.3)
    m.cue(1324, 'the low E flat: one chord', 'ground'); m.gate(1374, 1384, 9, 0, ('air',))
def s21(): # one name, said alone, with one voice; nobody answers; it begins to come all the same; and it is not finished when somebody runs out on it
    x = fx.deep(36.71, 2.6); say = M.SAY + 6; g = M.GIVE; m.add('drum', (fade(x[:int(2.6 * SR)], .0, .4), fr(say)), -6); m.cue(say, 'something very low', 'drum'); air('air-calm', 1374, 1560, -8, 8, 10); air('360449', 1374, 1560, -8, 8, 10, at=12.)
    n = g - say; m.add('singer', sing('f3', [(J(2 * D), fr(say), fr(n), [(0, .1), (.8, .32), (fr(n), .42)])], 'oo', att=.5, rel=.02, seed=12, vib=(5, 6, 1.6)), -4); m.note(J(2 * D), say, n, 'singer')
    p = next(q for q in FALLS['21']['who'].values() if q['me']); on = [CUT['21'] + float(t[0]) * FPS for t in p['track'] if t[1] < 22.9]; edge = max(on[0] if on else 1e9, M.COMES) # they are on wood when they are past the shore, and it can be seen
    got = steps('21', 'me', 1390, min(edge, g + 1), 'earth', .7, pan=.2, gain=0) + steps('21', 'me', edge, g + 1, 'wood', .6, gain=-1); [m.cue(f, 'boot', 'boots') for f in got[1:]]
    for i, (n, a, b, p, v) in enumerate(((14, 500, 1900, -.3, -24), (13, 700, 2600, .25, -23), (14, 450, 2100, -.1, -22))): f = say + 10 + i * (g - 24 - say - 10) / 2; k = int(fr(n) * SR); br = .7 + .3 * np.sin(np.linspace(0, 46 * fr(n), k) * 2 * np.pi); y = slow_noise(fr(n), 300 + i, a, b, 1.4, -2)[:k] * (np.sin(np.linspace(0, np.pi, k)) ** 1.3 * br)[:, None].astype(np.float32); m.add('wood', (place(y, p), fr(f)), v)
    w = g - M.COMES; F_ = M.COMES + max(3, w - .3) * (np.linspace(0, 1, 7 if w < 12 else 11) ** .8); [plank(f, .32 + .25 * rng.random(), i % 4 == 0, rng.uniform(-.6, .6), 'wood', -3) for i, f in enumerate(F_) if f < g]; m.cue(M.COMES, 'planks', 'wood')
    c = silence(1.6); add(c, cut('183453', .028, .55, .001, .2, 50), 0, .5); add(c, varispeed(fx.reel('Wood2', 126.55, .65, 60), -5), .002, .8); m.add('wood', (c, fr(g)), -5); m.cue(g, 'it lets go', 'wood')
    y = silence(1.6); add(y, cut('346694', .54, .8, .002, .3, 40), 0, .9); add(y, varispeed(cut('48248', .56, .5, .003, .3, 90), -5), .01, .55); add(y, quote('step-peat'), .0, 1.3); m.add('boots', (y, fr(g + 6.5)), 0); m.cue(g + 6.5, 'a thud', 'boots'); m.gate(g + 1, g + 2, .8, 0, ('air', 'boots', 'wood', 'far', 'sky')); gull(g + 14, -11, .35, t=.95, d=1.25); m.cue(g + 14, 'a gull', 'sky')
def s23(): # one note, held thin; alone for two seconds; and somebody else's feet
    put('violin1', 'violin1', 2 * D, 1466, 128, [(0, .05), (30, .32), (90, .36), (102, .42), (128, .40)], 0, att=.9, solo=True, desks=1, tail=.8); put('violin1', 'violin1', 4 * D, 1480, 108, [(0, .03), (36, .16), (108, .18)], -5, att=1.2, solo=True, desks=1, tail=.8, seed=3); m.cue(1478, 'one note, thin', 'violin1')
    p = next(q for w, q in FALLS['23']['who'].items() if w == 'a friend')['falls']; k = 0
    for t, side, *_ in p:
        f = CUT['23'] + t * 24; u = np.clip((f - 1458) / 60, 0, 1); boot(f, .15 + .6 * u, 'earth', pan=.55 - .35 * u, gain=-3, top=2500 + 6000 * u); boot(f, .3 * (1 - u) + .08, 'earth', 'far', .5, -5, 2000); k += 1
        if k in (3, len(p) - 1): m.cue(f, "somebody else's feet", 'boots')
def s24(): # two names; and the pulse, from nothing, one voice more each time
    m.add('page', (quote('vouch-1')[:int(1.0 * SR)], fr(1658)), 5); m.add('page', (quote('vouch-1')[:int(1.0 * SR)], fr(1661)), 3)
    m.add('page', (fade(fx.ready('sworn_2')[:int(4.2 * SR)], .002, .4), fr(M.NAMES - m.off) - .78), 2); m.cue(M.NAMES - m.off, 'the second name', 'page')
    m.add('second', sing('m9', [(J(2 * A), fr(1674), fr(48), [(0, .2), (.5, .5), (2., .6)])], 'oa', att=.16, rel=.3, seed=6, vib=(5.2, 9, .7)), 0); m.note(J(2 * A), 1674, 48, 'second'); m.add('singer', sing('f3', [(J(2 * D), fr(1674), fr(30), [(0, .2), (.5, .46), (1.3, .5)])], 'oo', att=.2, rel=.15, seed=7), -1); m.note(J(2 * D), 1674, 30, 'singer')
    put('cellos', 'cellos', D, 1674, 48, [(0, .15), (48, .6)], 0, att=.2); put('basses', 'basses', D / 2, 1692, 30, [(0, .15), (30, .64)], 0, att=.2); put('violas', 'violas', A, 1692, 30, [(0, .1), (30, .56)], 0, att=.3)
    for i, f in enumerate(range(1674, 1722, 6)):
        v = .28 + .5 * i / 8; plank(f, v if i in (0, 3, 5) else v * .55, i in (0, 3, 5), rng.uniform(-.4, .4)); hit('cellos', 'cellos_spic', D if i in (0, 3, 5) else A, f, v, -1, desks=2)
        if i >= 3: hit('violas', 'violas_spic', 2 * D if i % 2 else A, f, v * .9, -2, desks=2)
        if i >= 5: hit('violins', 'violins_spic', 4 * D if i % 2 else 2 * A, f, v * .9, -3, desks=2)
    drum(1692, 2, -3); drum(1704, 3, -3); kettle(D / 2, 1704, .5, -3, damp=.5); m.add('timpani', hold('timpani_roll', J(A / 2), fr(1706), fr(16), [(0, .1), (fr(16), .8)], desks=1, solo=True, tail=.08), -8)
    x = plate('40tamtam.ff'); L = int(fr(40) * SR); m.add('gong', (fade(x[:L][::-1], .8, .01), fr(1722) - L / SR), -15)
    for i, (st, p, g) in enumerate(((0, -.5, 0), (-4, .45, -1), (2, -.15, -3), (-6, .2, -2), (-2, .7, -3))): breathe(1720.5 + .5 * i, -13 + g, st, p) # everybody fills their lungs
# --- 1704 to 1980: everybody ----------------------------------------------------------------------------------------
FULL = [(D, 1704, 18, [(0, .74), (18, .88)]), (A, 1722, 30, [(0, .84), (30, .80)]), (E, 1752, 6, .88), (G, 1758, 18, [(0, .82), (18, .84)]), (Fs, 1776, 24, [(0, .84), (12, .82), (24, .82)]), (A, 1800, 18, [(0, .84), (18, .86)]), (Fs, 1818, 6, .84), (B, 1824, 18, .90), (Cs, 1842, 12, .92), (2 * E, 1854, 24, [(0, .92), (24, 1.)])]
HARM = [(1722, 18, D / 2, (A, 2 * D, 2 * Fs)), (1740, 18, Fs / 2, (A, 2 * D, 2 * A)), (1758, 18, G / 2, (B, 2 * D, 2 * G)), (1776, 12, B / 2, (B, 2 * D, 2 * Fs)), (1788, 12, A / 2, (A, 2 * D, 2 * Fs)), (1800, 24, Fs / 2, (A, 2 * D, 2 * A)), (1824, 18, G / 2, (B, 2 * D, 2 * G)), (1842, 12, A / 2, (A, 2 * Cs, 2 * E)), (1854, 24, A / 2, (A, Cs, 2 * E))]
ACC = {1722: 1., 1740: .8, 1752: .7, 1758: .9, 1776: .88, 1788: .75, 1800: 1., 1812: .75, 1824: .92, 1842: .92, 1854: 1.}
def full():
    tune('horns', 'horn1', FULL, 2, 3, att=.06, desks=4); tune('trumpets', 'trumpets', [(r, f, n, (.62 if f < 1800 else .74 if f < 1824 else .86)) for r, f, n, _ in FULL[1:]], 2, -5, att=.06); tune('violins', 'violins', FULL[1:], 4, 1, att=.07); tune('violins2', 'violins', FULL[1:], 2, -1, att=.07, seed=4); tune('violas', 'violas', [q for q in FULL if q[1] < 1722], 2, 0, att=.1); m.cue(1722, 'everybody', 'violins'); m.cue(1758, 'theme: fourth', 'horns'); m.cue(1800, 'it climbs instead', 'violins')
    # and the same line, six units behind, on the right: this is the second person, and in 29 one learns that it was a round. When the first line climbs the second goes with it, a third below, as somebody does who runs beside you
    round_ = [(D, 1740, 18, .74), (A, 1758, 30, [(0, .88), (8, .92), (30, .78)]), (E, 1788, 6, .78), (G, 1794, 6, .8), (Fs, 1800, 24, [(0, .84), (24, .8)]), (G, 1824, 18, .82), (A, 1842, 30, [(0, .84), (30, .92)])]
    tune('trombones', 'trombones', round_, 1, 6, att=.07); tune('horns2', 'horn1', round_, 2, 0, att=.06, desks=3); m.cue(1758, 'the second line: its fifth', 'horns2')
    m.add('second', sing('m9', [(J(2 * D) + .0, fr(1740), fr(18), .85), (J(2 * A), fr(1758), fr(30), [(0, .95), (1.2, .8)]), (J(2 * E), fr(1788), fr(6), .84), (J(2 * G), fr(1794), fr(6), .86), (J(2 * Fs), fr(1800), fr(22), [(0, .9), (.9, .7)])], 'oa', att=.08, rel=.15, seed=9), 0); [m.note(J(2 * r), f, n, 'second') for r, f, n, _ in round_[:5]]
    for i, (f, n, b, tri) in enumerate(HARM):
        u = (f - 1722) / 156; a = .72 + .2 * u; sw = [(0, a), (n, a + .03)]; put('basses', 'basses', b / (1 if J(b / 2) < 28 else 2) if False else b / 1, f, n, sw, 0, att=.06); put('basses', 'basses', b / 2, f, n, sw, 0, att=.06) if J(b / 2) > 27 else None; put('cellos', 'cellos', b, f, n, sw, 0, att=.07); put('cellos', 'cellos', tri[0], f, n, sw, -4, att=.07, seed=2); put('tuba', 'tuba', b, f, n, sw, 2, att=.05)
        for j, r in enumerate(tri): put('violas', 'violas', r, f, n, sw, -4, att=.07, seed=j) if J(r) < 74 and j < 2 else None; put('trombones', 'trombones', r / (1 if r < 2 else 2), f, n, a - .06, 1, att=.05, seed=j) if j < 2 else None
        for j, r in enumerate(tri): people('choir', r, f, n, [(0, a - .1), (n, a)], 4, 0, 100 + 10 * i + j, att=.07, rel=.10)
    CT = [(r * 2, f, n) for r, f, n, _ in FULL[1:]]
    for i, (r, f, n) in enumerate(CT): u = (f - 1722) / 156; people('choir', r, f, n, [(0, .74 + .2 * u), (n, .8 + .2 * u)], 5, 1, 200 + i, att=.07, rel=.10)
    people('choir', 4 * E, 1854, 24, [(0, .85), (24, 1.)], 4, -1, 260, att=.12, rel=.08)
    for i, f in enumerate(range(1722, 1878, 6)):
        u = (f - 1722) / 156; f_, n_, b, tri = [h for h in HARM if h[0] <= f][-1]; ac = f in ACC; v = (ACC.get(f, .5)) * (.8 + .2 * u); plank(f, min(1, v), ac, rng.uniform(-.5, .5)); plank(f + 3, .22 + .2 * u, pan=rng.uniform(-.8, .8))
        for part, inst, r, g in (('cellos', 'cellos_spic', b * 2 if J(b) < 45 else b, 0), ('violas', 'violas_spic', tri[i % 2] * (1 if tri[i % 2] > 1.4 else 2), -1), ('violins', 'violins_spic', 2 * tri[(i + 1) % 3] if J(2 * tri[(i + 1) % 3]) < 88 else tri[2], -2)): hit(part, inst, r, f, min(1, v + .15), g, desks=2); hit(part, inst, r, f + 3, min(1, .5 + .2 * u), g - 2, desks=2)
        if ac: hit('basses', 'basses_spic', b, f, v, 1); drum(f, 5 if v > .82 else 4, -2 if f not in (1722, 1800, 1854) else 0); kettle(b if J(b) >= 41 else D / 2 * 1, f, v, -1, damp=.9 if f in (1722, 1854) else .45) if b in (D / 2, G / 2, A / 2, B / 2, Fs / 2) else None
    m.add('timpani', hold('timpani_roll', J(A / 2), fr(1854), fr(23.4), [(0, .3), (fr(23), 1.)], desks=1, solo=True, tail=.08), 0); x = plate('40tamtam.ff'); L = int(fr(58) * SR); m.add('gong', (fade(x[:L][::-1], .9, .008), fr(1878) - L / SR), -8); m.add('gong', (fade(x[:int(5 * SR)], .0, .4), fr(1722)), -17); m.add('gong', (fade(x[:int(5 * SR)], .0, .4), fr(1878)), -15)
    cymbal('18orchcrash.viennese.ff', 1722, -9, pan=-.15); swelled('18crash.mallet.roll', 1770, 1800, -20, 500, 2.); cymbal('17orchcrash.medheavy.ff', 1800, -13, pan=.2); swelled('17crash.mallet.roll', 1806, 1824, -20, 500, 2.); cymbal('18orchcrash.french.ff', 1824, -15, pan=-.3); swelled('20crash.mallet.roll', 1844, HUSH - m.off + .4, -14)
    for n in ('25a', '25b', '25c', '25d', '25e', '25f', '25g'): end = {**CUT}[list(CUT)[list(CUT).index(n) + 1]] if n != '25g' else HUSH; steps(n, 'me', CUT[n] + 1, end, 'wood', .8, pan=-.12, gain=1); steps(n, 'a friend', CUT[n] + 1, end, 'wood', .7, pan=.18, gain=0)
    steps('25g', 'me', HUSH, 1794, 'wood', 1., pan=-.35, gain=8); steps('25g', 'a friend', HUSH, 1794, 'wood', .95, pan=.35, gain=7); m.gate(HUSH - m.off, 1878, .5, 0, ('boots', 'air')); [m.cue(f - m.off, 'only their feet', 'boots') for f in sorted(PAIRS)[:1]]
PAIRS = [CUT['25g'] + t * FPS for p in FALLS['25g']['who'].values() if p['me'] or p is FALLS['25g']['who'].get('a friend') for t, *_ in p['falls'] if 1781 <= CUT['25g'] + t * FPS < 1793.5]; _q = [f for f in PAIRS if f >= 1785]; HUSH = 1785 if _q and max(_q) - min(_q) > 3 else 1781.6 # (two people's feet that come down almost together are one pair) everything stops but their feet; and if only one pair of steps would be left, two units before the ground and not one and a half
def s27(): # the ground
    f = 1878; n = 78; m.add('drum', (fx.deep(36.71, 5.), fr(f)), 2); m.cue(f, 'the ground', 'drum'); m.add('page', (quote('vouch-9'), fr(f)), -1); drum(f, 7, -1); kettle(D / 2, f, 1., -2); plank(f, 1., True, 0, jit=0); cymbal('18orchcrash.germanic.ff', f, -4, 1200, sec=6.); swelled('20crash.mallet.roll', f + 30, f + 60, -14, 900, 2.); cymbal('18orchcrash.french.ff', f + 60, -10, 1200, pan=.3)
    drum(f + 24, 4, -3); kettle(D / 2, f + 24, .6, -2, damp=1.2); plank(f + 24, .6, True, .3); drum(f + 42, 4, -1); kettle(D / 2, f + 42, .7, -1); plank(f + 42, .7, True, -.3) # a stroke for each bridge
    s = lambda a, b, c: [(0, a), (18, a - .22), (42, c - .08), (n, c + .04)]
    for part, inst, r, g in (('basses', 'basses', D / 4 * 2, 3), ('tuba', 'tuba', D / 2, 4), ('pedal', 'pedal_loud', D / 4, 2), ('pedal', 'pedal', D / 2, 0), ('cellos', 'cellos', D / 2, 1), ('cellos', 'cellos', A / 2, -1), ('trombones', 'trombones', D, 2), ('trombones', 'trombones', A, 1), ('violas', 'violas', A, -1), ('violas', 'violas', 2 * D, -1), ('violins2', 'violins', 2 * Fs, -1), ('violins', 'violins', 4 * D, 1), ('violins', 'violins', 8 * D, 2)): put(part, inst, r, f, n, s(.97, .88, .86), g, att=.05, seed=8)
    for i, (r, k, g) in enumerate(((D, 5, 0), (A, 4, 0), (2 * D, 5, 0), (2 * Fs, 4, -1), (4 * Fs, 3, -4))): people('choir', r, f, n, s(.98, .88, .86), k, g, 300 + i, att=.06, rel=.3)
    # the fifth of the theme three times, a voice for each bridge: horns on the left, trumpets on the right, and then everybody who can sing, with the violins above them
    tune('horns', 'horn1', [(D, f, 18, .84), (A, f + 18, 60, [(0, .92), (60, .97)])], 2, 4, att=.05, desks=4); m.cue(f + 18, 'the first bridge: the fifth', 'horns')
    tune('trumpets', 'trumpets', [(D, f + 24, 18, .88), (A, f + 42, 36, [(0, .9), (36, .97)])], 2, 2, att=.05); m.cue(f + 42, 'the second bridge: the fifth', 'trumpets')
    people('choir', 4 * D, f + 42, 18, .95, 6, 3, 320, att=.05); people('choir', 4 * A, f + 60, 18, .98, 6, 3, 321, att=.05); tune('violins', 'violins', [(D, f + 42, 18, [(0, .9), (18, .96)]), (A, f + 60, 18, [(0, .94), (18, .98)])], 4, 1, att=.05, seed=9); m.cue(f + 60, 'the third bridge: the fifth', 'violins')
    t = np.arange(int(fr(n + 4) * SR)) / SR; q = 36.71; m.add('ground', (stereo((np.sin(2 * np.pi * q * t) + .6 * np.sin(4 * np.pi * q * t) + .2 * np.sin(6 * np.pi * q * t)) * np.minimum(1, t / .05) * np.exp(-t / 6)), fr(f)), -15); steps('27', 'me', 1795, 1872, 'wood', .4, pan=0, gain=-6); steps('27', 'a friend', 1795, 1872, 'wood', .35, pan=.05, gain=-6)
    m.gate(1956, 1984, .45, 0, dead=True); m.cue(1956, 'dead stop', 'gate')
def s28(): # after one second of nothing: the five notes of the five places, far off, together, turned over so that E flat bears the others
    for r, inst, g, p in ((Eb / 2, 'basses', 0, 0), (D, 'cellos', -2, -.4), (A, 'violas', -3, .45), (2 * F, 'violas', -3, -.6), (2 * C, 'violins', -4, .6)):
        y, t = hold(inst, J(r), fr(2010), fr(54), dy([(0, .1), (14, .34), (34, .3), (54, .05)]), att=.5, tail=1.2); m.add('lows', (place(y, p, 1, .7), t), g + 2); m.note(J(r), 2010, 54, 'lows')
        if 46 < J(r) < 66: people('men', r, 2010, 50, [(0, .08), (16, .28), (50, .05)], 3, -3, 400, att=.6, rel=.8)
    m.cue(2016, 'five low notes, far off', 'lows')
def s29(): # the line, finished; and somebody under it, six units behind: it was a round all along
    t = 2088; flute([(D, t, 18, [(0, .36), (18, .46)]), (A, t + 18, 30, [(0, .5), (16, .56), (30, .48)]), (E, t + 48, 6, .46), (G, t + 54, 18, [(0, .5), (18, .52)]), (Fs, t + 72, 17, [(0, .5), (17, .40)]), (D, t + 96, 36, [(0, .5), (12, .46), (36, .15)])], -1, .8, tail=.7); m.cue(2106, 'flute: the fifth', 'flute'); m.cue(2184, 'flute: home', 'flute')
    s = 2124; N = [(J(2 * D), fr(s), fr(18)), (J(2 * A), fr(s + 18), fr(30)), (J(2 * E), fr(s + 48), fr(6)), (J(2 * G), fr(s + 54), fr(18)), (J(2 * Fs), fr(s + 72), fr(12)), (J(2 * D), fr(s + 84), fr(116))] # their A stands against the flute's G, and the G gives way: the same as in 25, with nobody else there
    y, a = sung.phrase(ONE, N, [(fr(s), .2), (fr(s + 12), .42), (fr(s + 30), .52), (fr(s + 50), .5), (fr(s + 60), .58), (fr(s + 84), .68), (fr(s + 108), .72), (fr(s + 160), .52), (fr(s + 200), .08)], att=.3, rel=.9, vib=(5.0, 13, .9), seed=1); m.add('singer', (y, a), 0); [m.note(p, b * 24, l * 24, 'singer') for p, b, l in N]; m.cue(2142, 'singer, under the flute', 'singer'); breathe(s - 2, -19); m.cue(2208, 'home', 'singer')
    air('air-calm', 2098, 2334, -7, 16, 14); air('air-sea', 2098, 2334, -9, 16, 14); air('360449', 2098, 2334, -4, 16, 14, at=5.)
    put('cellos', 'cellos', D, 2142, 66, [(0, .04), (30, .22), (66, .3)], -2, att=.8); put('violas', 'violas', A, 2160, 48, [(0, .03), (30, .18), (48, .24)], -3, att=.8)
def s30(): # one name; a second; and it is true
    key(D / 2, 2208, .34, 2, soft=.5); key(D, 2208, .30, 0, soft=.5); put('cellos', 'cellos', D, 2208, 120, [(0, .3), (24, .36), (120, .04)], -1, att=.12); put('basses', 'basses', D / 2, 2208, 120, [(0, .1), (24, .4), (120, .05)], 0, att=.3)
    m.add('second', sing('m9', [(J(2 * A), fr(2230.8), fr(93), [(0, .34), (.4, .54), (1.6, .56), (3.85, .06)])], 'oa', att=.10, rel=.9, seed=11, vib=(5.1, 11, .8)), 0); m.note(J(2 * A), 2232, 92, 'second'); m.cue(2232, 'the second voice: it is true', 'second')
    m.add('page', (quote('vouch-2'), fr(2232)), -5); x = fx.deep(36.71, 3.4); m.add('drum', (x, fr(2232)), -11); key(D / 2, 2232, .42, 2, soft=.4); key(A / 1, 2232, .34, 0, soft=.4); key(2 * D, 2232, .30, -2, soft=.4)
    for part, inst, r, g in (('violas', 'violas', A, -1), ('violins2', 'violins', 2 * D, -3)): put(part, inst, r, 2232, 90, [(0, .1), (20, .36), (90, .03)], g, att=.4)
    put('violins2', 'violins', 2 * A, 2262, 60, [(0, .06), (18, .34), (60, .03)], -4, att=.5); people('choir', 2 * A, 2262, 50, [(0, .06), (18, .3), (50, .04)], 3, -3, 503, att=.6, rel=1.0) # he has more than a second to himself
    breathe(2229.5, -20, -5, .16)
    for i, (r, k) in enumerate(((D, 4), (A, 4), (2 * D, 4))): people('choir', r, 2232, 80, [(0, .06), (30, .3), (80, .04)], k, -3 - 2 * (r == A), 500 + i, att=.7, rel=1.0)

DROP = M.BLACK # the picture is black, and the planks let go
AGAIN = True # under the credit somebody else comes along, far off, humming the same two notes. False leaves only the sea
def s31(): # and once more, at night, humming, on a bridge that nobody has sworn to
    end = CUT['end']; air('air-calm', 2186, end, -8, 5, 10); air('air-sea', 2186, end, -11, 5, 10); air('360449', 2186, end, -7, 5, 10, at=9.)
    N = [(J(2 * D), fr(2190), fr(12)), (J(2 * A), fr(2202), fr(DROP + 20 - 2202))]; y, t = sung.phrase(ONE, N, [(fr(2190), .3), (fr(2198), .46), (fr(2206), .52), (fr(DROP), .56), (fr(DROP + 20), .56)], rel=.3, att=.08, vib=(5, 0, 1), cut=fr(DROP + .5), seed=3); m.add('singer', (y, t), -3); m.note(N[0][0], 2190, 12, 'singer'); m.note(J(2 * A), 2202, DROP - 2202, 'singer'); m.cue(2202, 'humming', 'singer')
    p = next(q for q in FALLS['31']['who'].values() if q['me']); on = [CUT['31'] + float(t[0]) * FPS for t in p['track'] if t[1] < 23.4]; edge = on[0] if on else 2204; steps('31', 'me', 2186, edge, 'earth', .6, gain=0); steps('31', 'me', edge, DROP - 1, 'wood', .65, gain=0)
    c = silence(1.6); add(c, cut('183453', .028, .55, .001, .2, 50), 0, .5); add(c, varispeed(fx.reel('Wood2', 126.55, .65, 60), -5), .002, .8); m.add('wood', (c, fr(DROP)), -5); m.cue(DROP, 'the planks let go', 'wood')
    y = silence(1.6); add(y, cut('346694', .54, .8, .002, .3, 40), 0, .9); add(y, varispeed(cut('48248', .56, .5, .003, .3, 90), -5), .01, .55); add(y, quote('step-peat'), .0, 1.3); m.add('boots', (y, fr(DROP + 4.5)), 0); m.cue(DROP + 4.5, 'a thud', 'boots')
    m.add('breath', (fx.breath(), fr(DROP + 15)), -9); m.cue(DROP + 22, 'a breath', 'breath')
    if AGAIN: y, t = sing('m9', [(J(2 * D), fr(2279), fr(12), [(0, .2), (.5, .36)]), (J(2 * A), fr(2291), fr(24), [(0, .42), (.5, .42), (1., .16)])], 'oo', att=.12, rel=.35, seed=15, vib=(5, 5, .9)); m.add('afar', (place(steep(y, 'lp', 2600, 1), -.45, .6, .8), t), 0); m.note(J(2 * D), 2279, 12, 'afar'); m.note(J(2 * A), 2291, 24, 'afar'); m.cue(2291, 'somebody else, coming along', 'afar')
_fade = fx.fade; fx.fade = lambda x, a=.005, b=.005: _fade(x, min(a, len(x) / SR * .5), min(b, len(x) / SR * .5)) # the studio's own effects, shorter than they were made for
ONE = 'scales-f3_scales_straight_o.wav'
def floor(): # the quiet that is never nothing: a little sea air under every pause but one
    x = audio_floor(); m.add('floor', (x, 0.), -46)
def audio_floor(): n = int(LEN * SR); y = eq(noise(LEN, 4242, -4)[:n], ('lp', 5200), ('hp', 120)); g = 1 + .35 * np.sin(2 * np.pi * .11 * np.arange(n) / SR); return (y * g[:, None]).astype(np.float32)
OFF = {'s03': -18, 's05': -36, 'theme1': -36, 's13': -54, 's15': -66, 's24': -84, 'full': -84, 's27': -84, 's28': -108, 's29': -150, 's30': -150} # these scenes are written in frames of their own; this is how far each lies from the film's
SCENES = [floor, s01, s02, s03, s04, s05, theme1, s07, s09, s10, s11, s13, s14, s15, s16, s20, s21, s23, s24, full, s27, s28, s29, s30, s31]
