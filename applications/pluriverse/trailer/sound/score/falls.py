"""Footfalls out of feet.json: the moment a foot stops moving over the ground. film_falls()[shot][who] = [(seconds in the film, 'L'|'R', x, z)] ."""
import json, os, numpy as np
from place import *
# The lengths of the shots, in frames. The music is written for these. build/cuts.json, which film/edit.py writes, has the word when it is there; if it says otherwise the music does not fit, and that is said aloud.
LENGTHS = '01a 42 01b 72 03 60 04a 36 04b 48 05 78 06 66 07 72 08 42 09a 30 09b 72 10 84 11 36 12 54 13 66 14 72 15 168 16a 18 16b 12 16c 12 17a 12 17b 12 18a 6 18b 6 18c 6 18d 6 18e 6 20a 36 20b 48 20c 96 21 84 23 96 24a 42 24b 42 25a 36 25b 18 25c 24 25d 24 25e 18 25f 12 25g 24 27 84 28 90 29 66 30 150 31 138'.split()
def _table(): t = 0; o = {}; [o.__setitem__(n, t) or (t := t + int(f)) for n, f in zip(LENGTHS[::2], LENGTHS[1::2])]; o['end'] = t; return o
OURS = _table(); _p = BUILD + '/cuts.json'; CUT = json.load(open(_p)) if os.path.exists(_p) else OURS
if CUT != OURS: print('WARNING: build/cuts.json is not the cut this score was written for:', {k: (OURS.get(k), CUT.get(k)) for k in {**OURS, **CUT} if OURS.get(k) != CUT.get(k)})
def film_falls():
    J = json.load(open(HERE + '/work/feet.json')); names = list(CUT); out = {}
    for n, s in J.items():
        if n not in CUT: continue
        end = (CUT[names[names.index(n) + 1]] - CUT[n]) / FPS; out[n] = dict(sea=s['sea'], who={}, gather=s.get('gather'), file=s.get('file'))
        for k, p in s['people'].items():
            a = [q[:-1] for q in p['tr']]; act = [q[-1] for q in p['tr']]; a = np.array(a); t = a[:, 0]; keep = (t >= -.4) & (t <= end + .05); r = []
            for side, c in (('L', 5), ('R', 8)):
                v = np.hypot(np.gradient(a[:, c], t), np.gradient(a[:, c + 2], t)); body = np.hypot(np.gradient(a[:, 1], t), np.gradient(a[:, 3], t)); down = (v < .45 * np.maximum(body, .4)) & (body > .5); i = np.flatnonzero(down[1:] & ~down[:-1]) + 1
                r += [(round(float(t[j]), 3), side, round(float(a[j, c]), 2), round(float(a[j, c + 2]), 2), round(float(body[j]), 2)) for j in i if keep[j] and down[j:j + 5].all()]
            out[n]['who'][p['name']] = dict(me=p['me'], falls=sorted(r), track=a[keep][:, [0, 1, 2, 3]], act=[act[i] for i in np.flatnonzero(keep)])
    return out
if __name__ == '__main__':
    F = film_falls()
    for n, s in F.items():
        print(n, 'sea', s['sea'])
        for w, p in s['who'].items():
            if p['me'] or w in ('a friend', 'Isel Tarrow', 'Linnet Vey'):
                f = p['falls']; tr = p['track']; acts = [(round(float(tr[i, 0]), 2), a) for i, a in enumerate(p['act']) if i == 0 or a != p['act'][i - 1]]
                print('  ', w, 'frames', [round(CUT[n] + q[0] * 24, 1) for q in f], 'gaps', [round((b[0] - a[0]) * 24, 1) for a, b in zip(f, f[1:])][:8], 'speed', f[len(f) // 2][4] if f else 0, acts[:6], 'y', [round(float(v), 2) for v in tr[::60, 2]][:9], 'x', [round(float(v), 1) for v in tr[::60, 1]][:9])
