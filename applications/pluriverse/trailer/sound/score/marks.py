"""The moments the sound must share with the picture and which a new filming can move. Each is taken from the shots themselves (feet.json) or from the list of the film (build/edit.json), else it is the number written here.
A number in marks.json, beside this file, wins over all of them, e.g. {"PRESS": 206}. Film frames. `python marks.py` prints them and says where each came from."""
import json, os
from falls import film_falls, CUT, SRC, BUILD, SHOTS, FPS
F = film_falls(); WHY = {}
def me(n): return next(p for p in F[n]['who'].values() if p['me']) if n in F else None
def act(n, what): # the first frame in which the one in red does a thing
    p = me(n); return p and next((CUT[n] + float(t[0]) * FPS for t, a in zip(p['track'], p['act']) if a == what and t[0] >= 0), None)
def mark(name, got, else_, lo=-1e9, hi=1e9, why=''):
    ok = got is not None and lo <= got <= hi; v = round(float(got), 1) if ok else else_; WHY[name] = (v, why if ok else 'written here' + ('' if got is None else f' (the shot says {got:.1f}, which is out of bounds)')); return v
_o = json.load(open(SRC + '/marks.json')) if os.path.exists(SRC + '/marks.json') else {}
_e = json.load(open(BUILD + '/edit.json')) if os.path.exists(BUILD + '/edit.json') else {'shots': []}
def fade_out(n): # the first frame in which the picture of a shot is black, out of the list of the film
    s = next((s for s in _e['shots'] if s['n'] == n), {}); return next((CUT[n] + f[1] for f in s.get('fades', []) if f[3] == 0), None)
_t = me('01b'); _sea = F['01b']['sea'] if '01b' in F else None
TOUCH = mark('TOUCH', next((CUT['01b'] + float(q[0]) * FPS for q in _t['track'] if q[0] >= 0 and q[2] < _sea), None) if _t else None, 53.7, 46, 80, '01b: their feet reach the water')
_f = act('01b', 'fallen'); WET = mark('WET', _f and _f + 7.4, 65, TOUCH + 4, 86, '01b: they have tipped over, and the water closes')
def pressed(): # the finger goes down in the page's own shot file, 04.json, of which 04a shows the beginning
    p = SHOTS + '/04.json'; h = json.load(open(p)).get('hands', []) if os.path.exists(p) else []; a = next((x.get('from', 0) for x in _e['shots'] if x['n'] == '04a'), 0); return CUT['04a'] + h[0]['at'] * FPS - a if h else None
PRESS = mark('PRESS', pressed(), CUT['04a'] + 33, CUT['04a'] + 12, CUT['04b'] - 1, '04.json: the finger goes down')
def told(n, what): # the first frame of a shot in which a thing is done, out of the tale that film/told.mjs --save has written down (film/told.json; a tick is 1.2 frames)
    p = SRC + '/../../film/told.json'; q = json.load(open(p)).get(n, {}) if os.path.exists(p) else {}; return next((CUT[n] + int(s.split()[0]) * 1.2 for s in q.get('said', []) if what in s), None)
BURN = mark('BURN', told('14', 'burning'), CUT['14'] + 4, CUT['14'], CUT['14'] + 14, '14: the spoon is given to the fire (told.json)')
_f = act('21', 'fallen'); GIVE = mark('GIVE', _f and min(_f - .2, CUT['23'] - 2.7), CUT['23'] - 7, CUT['21'] + 40, CUT['23'] - 1, '21: the sketch lets them through (they go on the cut itself; the crack is heard just before it)')
_g = F.get('21', {}).get('gather') or None
def _seen(k, v=.28): # when what comes is as much there as v
    for a, b in zip(k, k[1:]):
        if a[1] <= v <= b[1]: return a[0] + (b[0] - a[0]) * (v - a[1]) / max(1e-6, b[1] - a[1])
COMES = mark('COMES', _g and _seen(_g) is not None and CUT['21'] + _seen(_g) * FPS or None, GIVE - 7, CUT['21'] + 12, GIVE - 3, '21: the bridge begins to be seen')
SAY = mark('SAY', act('21', 'deed'), CUT['21'] + 6, CUT['21'], CUT['21'] + 30, '21: they kneel')
_f = act('24a', 'deed'); NAMES = mark('NAMES', _f and _f + 22.8, CUT['24a'] + 36, CUT['24a'] + 20, CUT['24b'], '24a: they have gone down, and both names are given')
BLACK = mark('BLACK', fade_out('31'), CUT['31'] + 40, CUT['31'] + 30, CUT['31'] + 48, '31: the list of the film goes to black')
for k, v in _o.items(): assert k in WHY, k; globals()[k] = v; WHY[k] = (v, 'marks.json')
if __name__ == '__main__':
    for k, (v, w) in WHY.items(): print(f'{k:7s} {v:7.1f}  {w}')
    print('steps from:', ' '.join(f'{n}<{q["file"]}' for n, q in F.items()))
