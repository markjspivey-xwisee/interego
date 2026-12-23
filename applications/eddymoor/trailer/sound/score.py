"""The score: 80 beats a minute, D Dorian, written to the cut. Every orchestral sound is a real recording; the choir is a sampled one."""
import sys, numpy as np, soundfile as sf
from band import *; from choir import sing
D = 106.0; B = .75; dry = {k: Bus(D) for k in ('low', 'str', 'win', 'brs', 'per', 'cho')}
def n(i, m, t, d, g, v=.6, pan=0, bus=None, **k): note(dry[bus or dict(vln='str', vlns='str', vlnt='str', vla='str', vlas='str', vlat='str', vc='str', vcs='str', vct='str', pizz='str', cb='low', cbs='low', solo='str', harp='win', horn='brs', bone='brs', tuba='low', flute='win', flutx='win', glock='win', mar='win')[i]], i, m, t, d, g, v, pan, **k)
def h(name, t, g, pan=0, norm=.5, start=0., dur=None, fade=.3, bus='per', rate=1.):
    a = hit(name, norm)[int(start * SR):]; 
    if rate != 1: j = np.arange(0, len(a) - 2, rate); k = j.astype(int); f = (j - k)[:, None]; a = (a[k] * (1 - f) + a[k + 1] * f).astype(np.float32)
    if dur: a = a[:int(dur * SR)].copy(); q = min(len(a), int(fade * SR)); a[-q:] *= np.linspace(1, 0, q)[:, None] ** 1.5
    dry[bus].add(a, t, g, pan)
def ahh(ch, t, d, g, sw=None, at=.6, rel=1.8): 
    x = sing([N(c) for c in ch], d, 88, rel); e = np.ones(len(x)); k = int(at * SR); e[:k] = np.sin(np.linspace(0, np.pi / 2, k)); e *= np.interp(np.linspace(0, 1, len(x)), [p for p, _ in sw], [v for _, v in sw]) if sw else 1; dry['cho'].add(x * e[:, None].astype(np.float32), t, g)
def tim(m, t, g, v=4):  # the drums as recorded sit near F sharp, B and C sharp: retuned here to D and A
    r = 1 + int(t * 4) % 2; hi = 'Timpani/Timpani%d_Hit_v%d_rr%d_Sum'
    if m == 'A': h(hi % (2, v, r), t, g, .15, rate=.902)
    else: h(hi % (3, v, r), t, g * .8, .15, rate=1.035); h(hi % (1, 3, r), t, g * .7, .05, rate=.80)
PAN = dict(vln=-.45, vla=.12, vc=.35, cb=.45)
def pad(ch, t, d, g, v=.35, sw=None, at=.5, rel=1.0):  # a chord spread through the strings, lowest first
    for k, m in enumerate(ch): m = N(m); i = 'cb' if m < 40 else 'vc' if m < 55 else 'vla' if m < 64 else 'vln'; n(i, m, t, d, g * (1.25 if i == 'cb' else 1), v, PAN[i], at=at, rel=rel, sw=sw)
def tune(i, notes, t, g, v=.6, pan=0, b=B, leg=.12, **k):
    for m, d in notes:
        if m: n(i, m, t, d * b + leg, g, v, pan, **k)
        t += d * b
    return t
TH = [[('D4', 1.5), ('E4', .5), ('F4', 1), ('A4', 1)], [('G4', 1.5), ('F4', .5), ('E4', 1), ('C4', 1)], [('D4', 1), ('F4', 1), ('A4', 1), ('C5', 1)], [('B4', 2), ('A4', 2)], [('D5', 1.5), ('C5', .5), ('A4', 1), ('F4', 1)], [('G4', 1.5), ('A4', .5), ('B4', 1), ('G4', 1)], [('A4', 1.5), ('G4', .5), ('E4', 1), ('C4', 1)]]
up = lambda ns, k: [((N(m) + k) if m else None, d) for m, d in ns]

# ── 0–9: a current under the ground ──
n('cb', 'D2', .6, 9.0, .55, .2, .3, at=2.5, rel=1.6, sw=[(0, .5), (.7, 1), (1, .9)]); n('cb', 'D1', 2.2, 7.2, .5, .2, .3, at=2.5, rel=1.5); h('bassdrum_rub1_v1', 1.0, .30, -.2); h('bassdrum_rub3_v1', 4.4, .30, .3); h('gongscrape_pp', 2.6, .22, .4)
for t, m, g in ((2.95, 'A4', .20), (4.45, 'D5', .22), (5.2, 'E5', .17), (6.0, 'A5', .22), (7.5, 'D6', .16), (8.25, 'C6', .12)): n('harp', m, t, 3, g, .6, -.25)
pad(['A3', 'D4', 'A4'], 4.6, 4.6, .30, .2, [(0, .1), (.6, 1), (1, .75)], at=2.0, rel=1.2); n('vlnt', 'E5', 5.6, 3.4, .12, .1, -.4, at=2.2, rel=1.0); n('flute', 'D5', 6.0, 1.4, .20, .5, -.1, at=.25); n('flute', 'E5', 7.35, .45, .17, .5, -.1, at=.08); n('flute', 'C5', 7.8, 1.3, .18, .5, -.1, at=.1, rel=.8); ahh(['D3', 'A3'], 5.4, 3.6, .22, [(0, .2), (.7, 1), (1, .8)], at=2)

# ── 9–18: it gathers, and something wakes (13.15) ──
for i, m, p in (('vct', 'D3', .3), ('vct', 'A3', .3), ('vlat', 'F4', .1), ('vlat', 'A4', .1), ('vlnt', 'D5', -.4), ('vlnt', 'E5', -.4)): n(i, m, 9.0, 4.15, .34, .5, p, at=.8, rel=.15, sw=[(0, .15), (.5, .35), (.85, .9), (1, 1.25)])
n('cb', 'D1', 9, 4.2, .6, .4, .3, at=1, rel=.3, sw=[(0, .5), (1, 1.2)])
for k in range(34): t = 9.3 + 3.75 * (k / 33) ** .72; n('harp', ['D4', 'F4', 'G4', 'A4', 'C5', 'D5', 'F5', 'A5'][k % 8], t, 1.0, .06 + .12 * k / 33, .6, -.5 + (k % 8) / 7)
h('susCymb1-cresc-Short_v1', 13.15 - 1.5, .30, -.2, dur=2.6, fade=1.4); tim('D', 13.15, .55); h('BDrumNewhit_v5_rr1_Sum', 13.15, .75); h('BellTree_Stroke1_v1_Sum', 13.15, .22, .3, norm=.4); n('glock', 'D6', 13.15, 2, .28, .6, .25); n('glock', 'A6', 13.18, 2, .18, .6, .3); n('mar', 'D3', 13.15, 1, .35, .6)
ahh(['D4', 'F4', 'A4', 'D5'], 13.05, 1.9, .42, [(0, .7), (.2, 1), (1, .5)], at=.12, rel=2.2); pad(['D2', 'D3', 'A3', 'F4', 'A4', 'D5'], 13.13, 2.0, .42, .5, [(0, 1), (1, .6)], at=.10, rel=1.6)
# face to face: small and close
tune('solo', [('A4', 1), ('D5', 1), ('C5', 2)], 15.0, .34, .3, -.15, at=.12); pad(['G2', 'D3', 'B3'], 15.0, 2.9, .30, .2, at=.8); n('mar', 'D4', 15.0, .6, .16, .5, .3); n('mar', 'B3', 15.75, .6, .13, .5, .3); n('mar', 'G4', 16.5, .6, .14, .5, .3); n('harp', 'G5', 17.25, 2, .16, .5, .2); n('flute', 'E5', 16.5, 1.4, .17, .5, .1, at=.2)

# ── 18–30: a parade of them ──
ROOT = [('D2', ['A3', 'D4', 'F4']), ('C2', ['G3', 'C4', 'E4']), ('F2', ['A3', 'C4', 'F4']), ('G2', ['B3', 'D4', 'G4'])]
for b, (r, ch) in enumerate(ROOT):
    t = 18 + 3 * b; pad([r] + ch, t, 2.9, .24 + .03 * b, .3, at=.35, rel=.7); 
    for q in range(4): n('pizz', N(r) + 12 * (q % 2), t + q * B, .6, .38, .7, .35)
    for q in range(8): n('mar', N(ch[(q * 2) % 3]) + 12 * (q % 4 == 3), t + q * B / 2, .4, .13 if q % 2 else .18, .6, -.3)
    for q in range(16): n('harp', N(ch[q % 3]) + 12 * (1 + (q // 3) % 2), t + q * B / 4, 1.0, .075 + .02 * (q % 4 == 0), .6, .25)
    tune('flute', up(TH[b], 12), t, .30, .5, -.1, at=.05); tune('solo', TH[b], t, .30, .55, -.35, at=.07)
    h('Triangle6-Hit_v1_rr1_Sum', t, .10, .5); tim('D' if b % 2 == 0 else 'A', t, .22, 3)
    for q in range(4): h('Tamb1-Hit_v1_rr%d_Sum' % (1 + q % 2), t + q * B + B / 2, .07, -.5)
tune('vc', TH[3], 27.0, .34, .5, .3, at=.1); h('Conga-HitN_v2_rr1_Sum', 27.37, .20, .4); h('Conga-HitN_v2_rr2_Sum', 28.12, .20, .4); n('horn', 'G3', 27, 2.6, .20, .3, .3, at=.8, sw=[(0, .4), (1, 1)])

# ── 30–39: it all streams past somebody; then it stops ──
STOP = 35.08
for i, m, p in (('vc', 'D3', .3), ('vla', 'A3', .1), ('vla', 'D4', .1), ('vln', 'F4', -.4), ('vln', 'A4', -.4)): n(i, m, 30, STOP - 30, .30, .5, p, at=.5, rel=.05, sw=[(0, .45), (.6, .8), (1, 1.3)])
n('cb', 'D1', 30, STOP - 30, .55, .5, .3, at=.4, rel=.05, sw=[(0, .6), (1, 1.2)]); tune('horn', [('D3', 1.5), ('E3', .5), ('F3', 1), ('A3', 3.6)], 30, .42, .55, .3, at=.08)
for k in range(27): t = 30 + k * B / 4 * .99; 
for k in range(27): n('vlns', ['D5', 'E5', 'F5', 'A5'][k % 4], 30 + k * .1875, .16, .16 + .012 * k, .5, -.4); n('vlas', ['D4', 'A4'][k % 2], 30 + k * .1875, .16, .15 + .010 * k, .5, .1)
h('susCymb1-cresc-Median_v1', STOP - 3.73, .42, -.1, dur=3.75, fade=.02); h('Timpani/Rolls/Timpani3_Roll_v3_rr1_Sum', 32.2, .30, dur=STOP - 32.2, fade=.03, rate=1.07); ahh(['D4', 'A4', 'D5'], 31.5, STOP - 31.5, .34, [(0, .2), (1, 1.2)], at=.8, rel=.05)
n('glock', 'A6', STOP + .02, 3, .10, .5, .3); n('harp', 'D6', 36.0, 3, .10, .5, -.2); n('vln', 'A5', 35.6, 3.3, .11, .1, -.4, at=1.2, rel=.3); n('vln', 'D6', 36.0, 2.9, .07, .1, -.4, at=1.2, rel=.3)

# ── 39–54: the ground moves ──
def drive(t0, beats, chords, g=1., mel=None):
    for q in range(beats * 4):
        t = t0 + q * B / 4; c = chords[min(len(chords) - 1, int(q / 4 / (beats / len(chords))))]; r = N(c[0]); a = 1.25 if q % 8 in (0, 3, 6) else .72
        n('vcs', r + 12, t, .17, .42 * g * a, .9, .35); n('vlas', r + 24 + (7 if q % 4 == 3 else 0), t, .17, .34 * g * a, .9, .1); n('vlns', N(c[1 + q % 3]) + 12, t, .16, .24 * g * a, .9, -.45)
        if q % 2 == 0: n('cbs', r, t, .2, .40 * g * a, .9, .4)
    for q in range(beats * 2):
        t = t0 + q * B / 2; lo = q % 8 in (0, 3, 6)
        if lo: h('BDrumNewhit_v%d_rr%d_Sum' % (6 if q % 8 == 0 else 4, 1 + q % 2), t, (.85 if q % 8 == 0 else .55) * g); tim('D' if q % 8 != 6 else 'A', t, .50 * g)
        h('Tumba-HitN_v%d_rr%d_Sum' % (3 if q % 4 == 0 else 2, 1 + q % 2), t, .24 * g, -.4); 
        if q % 4 == 2: h('Snare2-HitNS_v5_rr%d_Sum' % (1 + q // 4 % 2), t, .20 * g, .1); h('LogDrumLo_MedM_v3_rr1_Sum', t, .30 * g, .4)
        for z in (0, 1): h('Conga-HitN_v2_rr%d_Sum' % (1 + z), t + z * B / 4, .12 * g, .45)
def brass(c, t, d, g, v=.9, sw=None):
    n('tuba', N(c[0]), t, d, .50 * g, v, .3, at=.04, rel=.3, sw=sw); n('bone', N(c[0]) + 12, t, d, .40 * g, v, .2, at=.04, rel=.3, sw=sw); n('bone', N(c[0]) + 19, t, d, .30 * g, v, .35, at=.04, rel=.3, sw=sw)
    for k, m in enumerate(c[1:]): n('horn', m, t, d, .30 * g, v, -.1 - .1 * k, at=.05, rel=.35, sw=sw)
Dm, Bb, C, F, G, Am = ['D2', 'D4', 'F4', 'A4'], ['A#1', 'D4', 'F4', 'A#4'], ['C2', 'E4', 'G4', 'C5'], ['F2', 'C4', 'F4', 'A4'], ['G1', 'D4', 'G4', 'B4'], ['A1', 'C4', 'E4', 'A4']
h('gongHit_f', 39.0, .55, 0, dur=7, fade=4); h('BDrumNewhit_v7_rr1_Sum', 39.0, 1.0); h('cymbal-crash1_ff_rr1', 39.0, .34, -.3); brass(Dm, 39.0, 1.4, 1.05, sw=[(0, 1), (.5, .6), (1, .5)]); drive(39.0, 8, [Dm, Dm, Bb, C])
tune('horn', [('D4', 1.5), ('E4', .5), ('F4', 1), ('A4', 1), ('G4', 1), ('F4', .5), ('G4', .5), ('A4', 2)], 39.0 + 0, .52, .95, -.1, at=.04); tune('bone', [('D3', 1.5), ('E3', .5), ('F3', 1), ('A3', 1), ('G3', 1), ('F3', .5), ('G3', .5), ('A3', 2)], 39.0, .38, .9, .25, at=.04)
brass(Bb, 42.0, 1.4, .8); brass(C, 43.5, 1.3, .9, sw=[(0, .7), (1, 1.2)]); h('susCymb1-cresc-Short_v1', 43.0, .36, .2, dur=2.6, fade=1.0); ahh(['A3', 'D4', 'F4', 'A4'], 42.0, 2.9, .40, [(0, .5), (1, 1.1)], at=.3, rel=.8)
# the bell: thin, then whole (46.88)
BL = 47.23
h('BDrumNewhit_v5_rr2_Sum', 45.0, .6); n('vlnt', 'D5', 45.0, 2.25, .15, .1, -.4, at=.3, rel=.1); n('vlnt', 'G#4', 45.0, 2.25, .12, .1, -.4, at=.3, rel=.1); n('cb', 'D1', 45, 1.9, .4, .3, .3, at=.3, rel=.2); h('susCymb1-bow-2', 45.0, .10, .3, dur=2.2, fade=.4)
h('TB_hit_C5_v4_rr1', BL, .62, 0, rate=2 ** (2 / 12), dur=9, fade=5); h('TB_hit_C4_v4_rr1', BL, .42, 0, rate=2 ** (2 / 12), dur=8, fade=5); h('gongHit_mf', BL, .26, dur=6, fade=4); h('BDrumNewhit_v6_rr1_Sum', BL, .7); n('glock', 'F#6', BL, 2, .16, .6, .2); pad(['D2', 'D3', 'A3', 'F#4', 'A4', 'D5'], BL, 2.0, .46, .5, [(0, 1), (1, .8)], at=.08, rel=.9); ahh(['D4', 'F#4', 'A4', 'D5'], BL, 1.9, .44, at=.10, rel=1.2); brass(['D2', 'D4', 'F#4', 'A4'], BL, 1.6, .55, .5, sw=[(0, 1), (1, .3)])
# the game itself: the tune in the open
drive(49.5, 6, [F, G, Am], .82); tune('vln', up(TH[4] + TH[5][:2], 0), 49.5, .46, .8, -.4, at=.05); tune('vln', up(TH[4] + TH[5][:2], 12), 49.5, .28, .7, -.5, at=.05); tune('horn', TH[4] + TH[5][:2], 49.5, .36, .8, .1, at=.05); tune('flute', up(TH[4] + TH[5][:2], 12), 49.5, .20, .5, .1, at=.04)
for k, c in enumerate((F, G, Am)): brass(c, 49.5 + 1.5 * k, 1.35, .62)
h('cymbal-crash1_mf_rr1', 49.5, .30, .3); h('susCymb1-cresc-Short_v1', 52.5, .34, -.2, dur=1.52, fade=.03)

# ── 54–60: one of them looks at you (56.9) ──
n('mar', 'D2', 54.0, 1.2, .40, .6); h('BDrumNewhit_v5_rr1_Sum', 54.0, .6); pad(['D2', 'A2', 'E4', 'A4'], 54.0, 3.0, .24, .2, [(0, .8), (1, .5)], at=.4, rel=.4)
for q in range(3): h('BDrumNewhit_v2_rr1_Sum', 54.75 + q * B, .34)
EY = 56.9
n('vct', 'D3', 55.4, 1.5, .22, .3, .3, at=1.0, rel=.05, sw=[(0, .1), (1, 1.4)]); h('susCymb1-cresc-Short_v1', EY - 1.5, .16, .1, dur=1.55, fade=.05); n('glock', 'D7', EY, 3, .13, .5, .2); n('glock', 'A6', EY + .05, 3, .13, .5, -.2); n('harp', 'A#4', EY, 3, .24, .6, -.1); n('harp', 'F5', EY + .06, 3, .22, .6, 0); n('harp', 'D6', EY + .12, 3, .20, .6, .1); ahh(['A#2', 'F3', 'D4', 'A4'], EY - .03, 2.6, .52, [(0, .8), (.5, 1), (1, .6)], at=.25, rel=.8); pad(['A#1', 'F3', 'D4', 'A4', 'D5'], EY, 2.7, .30, .3, [(0, .8), (.6, 1), (1, .4)], at=.35, rel=.5); h('BDrumNewhit_v4_rr1_Sum', EY, .7)
tune('solo', [('D5', 1), ('E5', .5), ('A5', 2.4)], EY + .4, .24, .3, -.2, at=.15)

# ── 60–69.5: every voice the same ──
BRK = 69.5
for q in range(int((BRK - 60) / (B / 2))):
    t = 60 + q * B / 2; k = q / 25; ac = 1.2 if q % 2 == 0 else .55
    for i, m, g, p in (('vcs', 'D3', .50, .3), ('cbs', 'D2', .50, .4), ('vlas', 'D4', .30 + .25 * k, .1), ('vlns', 'D5', .12 + .32 * k, -.4)): n(i, m, t, .2, g * ac * (.55 + .55 * k), .95, p)
    if q % 2 == 0:
        tim('D', t, .34 + .40 * k); h('LogDrumLo_MedM_v3_rr1_Sum', t, .30 + .2 * k, -.3); h('BDrumNewhit_v%d_rr1_Sum' % (4 if k < .5 else 6), t, .45 + .45 * k); h('Anvil_Hit1_v1_Sum', t, .05 + .13 * k, .3); n('bone', 'D3', t, .30, .10 + .42 * k, .5 + .45 * k, .2, at=.02, rel=.12)
        if k > .3: n('tuba', 'D1', t, .34, .55 * k, .8, .3, at=.02, rel=.12); n('horn', 'D4', t, .30, .42 * k, .8, -.2, at=.02, rel=.12)
for j, (m, t0) in enumerate((('D4', 60.5), ('D5', 62.0), ('D#4', 64.0), ('E4', 65.5), ('C#5', 66.5), ('D#5', 67.5))): n('vlnt' if N(m) > 66 else 'vlat', m, t0, BRK - t0, .30, .7, -.3 + .1 * j, at=1.0, rel=.02, sw=[(0, .15), (.7, .7), (1, 1.35)])
ahh(['D3', 'D4'], 61.5, BRK - 61.5, .34, [(0, .2), (1, 1.2)], at=2, rel=.03); ahh(['D#4', 'E4', 'C#4'], 66.0, BRK - 66.0, .36, [(0, .1), (1, 1.3)], at=1, rel=.03); h('susCymb1-cresc-Long_v1', BRK - 7.42, .55, 0, dur=7.45, fade=.03); h('Timpani/Rolls/Timpani3_Roll_v5_rr1_Sum', 66.6, .5, dur=BRK - 66.6, fade=.03, rate=1.07)
h('BDrumNewhit_v7_rr1_Sum', BRK, 1.3); h('BDrumNewhit_v7_rr2_Sum', BRK + .03, 1.1, rate=.6); h('gongHit_fff', BRK, .85, dur=3.05, fade=1.1); h('cymbal-crash1_ff_rr2', BRK, .45, dur=3.0, fade=1.5); tim('D', BRK, 1.0); brass(['D1', 'D3', 'D#3', 'A3'], BRK, 2.0, 1.25, .98, sw=[(0, 1), (.5, .7), (1, .25)]); n('bone', 'D#2', BRK, 1.8, .5, .98, .1, at=.03, sw=[(0, 1), (1, .2)]); h('Timpani/Rolls/Timpani1_Roll_v5_rr1_Sum', BRK + .1, .5, dur=2.9, fade=1.4, rate=.80)

# ── 75–85.5: somebody from another valley ──
tune('solo', TH[0] + TH[1][:2] + [('D4', 2.2)], 75.6, .40, .45, -.1, b=.82, at=.10, leg=.16); n('cb', 'D2', 76.5, 5.0, .26, .2, .3, at=2, rel=1); n('harp', 'D3', 77.2, 3, .18, .5, .2); n('harp', 'A3', 79.0, 3, .16, .5, .2); n('vc', 'A2', 79.2, 2.5, .22, .2, .3, at=1.4, rel=.4)
LP = 81.85
for k in range(16): n('harp', ['D3', 'A3', 'D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6'][k], LP - .42 + k * .028, 2.5, .14 + .006 * k, .6, -.4 + k * .05)
h('BellTree_Stroke2_v1_Sum', LP - .1, .26, .3, norm=.4); n('glock', 'D6', LP, 3, .22, .6, .2); h('susCymb1-hit_mp_rr1', LP, .20, -.2, dur=5, fade=3); ahh(['D3', 'A3', 'D4', 'F#4', 'A4'], LP, 3.5, .50, [(0, .7), (1, 1.1)], at=.4, rel=.5); pad(['D2', 'D3', 'A3', 'D4', 'F#4', 'A4'], LP, 3.6, .40, .4, [(0, .6), (1, 1.2)], at=.4, rel=.3); h('BDrumNewhit_v4_rr1_Sum', LP, .8)
# nobody keeps the same time as anybody
for q in range(24): 
    t = LP + .4 + q * (B / 5) * 1.0; 
    if t < 85.3: n('mar', ['D4', 'F#4', 'A4', 'B4', 'E5'][(q * 2) % 5], t, .3, .09 + .004 * q, .6, -.5)
for q in range(14):
    t = LP + .7 + q * (B / 3); 
    if t < 85.3: n('pizz', ['D3', 'A3', 'G3', 'B3', 'E3'][q % 5], t, .4, .22, .6, .4)
for q in range(9):
    t = LP + .9 + q * (B * .7)
    if t < 85.2: n('vlns', ['A4', 'E5', 'D5', 'B4'][q % 4], t, .2, .22, .5, -.2)
tune('flutx', [('A5', .5), ('B5', .5), ('D6', 1), ('B5', .5), ('A5', .5), ('E5', 1)], LP + .75, .16, .5, .3, at=.05)
h('Timpani/Rolls/Timpani3_Roll_v3_rr1_Sum', 83.6, .34, dur=1.9, fade=.05, rate=1.07); h('susCymb1-cresc-Short_v1', 84.0, .40, 0, dur=1.55, fade=.06)

# ── 85.5–93: the whole valley ──
T1 = 85.5; h('cymbal-crash1_ff_rr1', T1, .36, -.3); h('BDrumNewhit_v7_rr1_Sum', T1, 1.0); h('gongHit_mf', T1, .3, dur=6, fade=4)
CH = [(['D2', 'D4', 'F#4', 'A4'], 4), (['G1', 'D4', 'G4', 'B4'], 4), (['A1', 'E4', 'A4', 'C#5'], 2)]; M1 = [('D5', 1.5), ('C#5', .5), ('A4', 1), ('F#4', 1), ('G4', 1.5), ('A4', .5), ('B4', 1), ('D5', 1), ('E5', 1), ('C#5', 1)]
t = T1
for c, q in CH:
    brass(c, t, q * B - .08, .74, .8); pad([c[0], N(c[0]) + 12, N(c[1]) - 12] + c[1:], t, q * B, .38, .7, at=.06, rel=.35); ahh([N(c[0]) + 24 if 0 else c[1], c[2], c[3]], t, q * B, .52, at=.08, rel=.5) if 0 else None
    x = [c[1], c[2], c[3]]; a = sing([N(m) for m in x] + [N(c[1]) - 12], q * B, 100, .6); a[:2400] *= np.linspace(0, 1, 2400)[:, None]; dry['cho'].add(a, t, .56)
    for z in range(q * 4): tt = t + z * B / 4; n('vlas', N(c[1 + z % 3]), tt, .16, .24, .8, .1); n('vcs', N(c[0]) + 12, tt, .16, .30 if z % 4 else .42, .9, .35); n('harp', N(c[1 + z % 3]) + 12 * (1 + z // 3 % 2), tt, 1, .10, .6, .3)
    for z in range(q): tim('D' if c[0] != 'A1' else 'A', t + z * B, .52 if z % 2 == 0 else .30); h('BDrumNewhit_v%d_rr1_Sum' % (6 if z % 2 == 0 else 3), t + z * B, .75 if z % 2 == 0 else .4); h('Tamb1-Hit_v2_rr%d_Sum' % (1 + z % 2), t + z * B + B / 2, .09, -.5)
    t += q * B
tune('vln', M1, T1, .52, .9, -.45, at=.05); tune('vln', up(M1, 12), T1, .40, .9, -.5, at=.05); tune('horn', M1, T1, .46, .95, .05, at=.05); tune('flute', up(M1, 12), T1, .20, .6, .15, at=.04); tune('vc', up(M1, -12), T1, .36, .9, .35, at=.06); tune('bone', up(M1, -12), T1, .22, .7, .2, at=.05); tune('glock', up(M1, 12), T1, .13, .6, .3)
h('susCymb1-cresc-Median_v1', 93 - 3.73, .55, 0, dur=3.76, fade=.05); h('Timpani/Rolls/Timpani3_Roll_v5_rr1_Sum', 91.5, .5, dur=1.5, fade=.03, rate=1.07)

# ── 93–102: the name ──
T2 = 93.0; h('cymbal-crash1_ff_rr2', T2, .42, .2); h('gongHit_f', T2, .55, dur=9, fade=6); h('BDrumNewhit_v7_rr2_Sum', T2, 1.15); tim('D', T2, .8); h('TB_hit_C5_v4_rr1', T2, .36, 0, rate=2 ** (2 / 12), dur=9, fade=6)
brass(['D2', 'A3', 'D4', 'F#4'], T2, 3.2, .95, .95, sw=[(0, 1), (.5, .7), (1, .12)]); pad(['D1', 'D2', 'A2', 'D3', 'F#3', 'A3', 'D4', 'F#4', 'A4', 'D5', 'D6'], T2, 4.4, .36, .8, [(0, 1.1), (.5, .7), (1, .25)], at=.06, rel=2.6); ahh(['D3', 'A3', 'D4', 'F#4', 'A4'], T2, 3.8, .60, [(0, 1), (1, .4)], at=.08, rel=2.4)
for k, (m, q) in enumerate((('D5', 0), ('E5', 1.5), ('F#5', 2), ('A5', 3), ('D6', 5))): n('harp', m, 96.0 + q * B, 3.5, .24, .6, -.1); n('glock', N(m) + 12, 96.0 + q * B, 2, .055, .5, .2)
n('flute', 'A4', 96.0, 1.4, .17, .5, .1, at=.3); n('flute', 'F#4', 97.4, 2.6, .17, .5, .1, at=.15, rel=1.4); pad(['D2', 'A2', 'F#3', 'A3'], 97.0, 3.2, .20, .2, [(0, .6), (.4, 1), (1, .3)], at=1.0, rel=1.4)
# ── 102–106: one more ──
S = 102.0
for t, m, g in ((.35, 'D4', .42), (.95, 'F4', .42), (1.35, 'A3', .30)): n('pizz', m, S + t, .4, g, .8, .1)
n('mar', 'D5', S + .35, .3, .22, .6, -.2); n('mar', 'F5', S + .95, .3, .22, .6, 0); n('flute', 'A5', S + 1.7, .12, .22, .5, .1, at=.01, rel=.08); n('flute', 'G5', S + 2.10, .20, .22, .5, .1, at=.01, rel=.10)
n('pizz', 'D3', S + 2.75, .5, .5, .9, .2); n('pizz', 'A3', S + 2.75, .5, .42, .9, .1); n('pizz', 'F#4', S + 2.75, .5, .42, .9, -.1); n('glock', 'D7', S + 2.76, 1.5, .24, .6, .2); h('Triangle6-Hit_v2_rr1_Sum', S + 2.76, .16, -.3, dur=1.0, fade=.6); h('BDrumNewhit_v3_rr1_Sum', S + 2.75, .4)

IR = hall(); mixv = dict(low=(1.0, .22), str=(1.0, .42), win=(1.0, .50), brs=(1.0, .40), per=(1.0, .26), cho=(1.0, .62)); out = np.zeros((int(D * SR), 2), np.float32)
for k, b in dry.items():
    x = b.a; x = bp(x, 28, None) if k in ('low', 'per') else bp(x, 70, None); g, w = mixv[k]; y = x * g + wet(x, IR) * w * 1.0; out += y; r = lambda s, e: 20 * np.log10(np.sqrt((y[int(s * SR):int(e * SR)] ** 2).mean()) + 1e-9); print(k, ' '.join(f'{r(*z):6.1f}' for z in ((0, 9), (9, 15), (18, 30), (30, 35), (39, 45), (46.9, 49), (49.5, 54), (56, 60), (60, 65), (65, 69.5), (69.5, 72.5), (75, 81), (82, 85), (85.5, 93), (93, 97)))); 
# when the current stops, the room stops with it
g = np.ones(len(out), np.float32); i = int(72.45 * SR); q = int(.05 * SR); g[i:i + q] = np.linspace(1, .0, q); j = int(74.9 * SR); g[i + q:j] = 0; g[j:j + 2400] = np.linspace(0, 1, 2400); z = int(102 * SR); g[z - int(.6 * SR):z] *= np.linspace(1, 0, int(.6 * SR)); e = np.concatenate([out[:z] * g[:z, None], out[z:]]); sf.write('build/audio/music.wav', e, SR, subtype='FLOAT'); print('peak', np.abs(e).max())
