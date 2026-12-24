#!/usr/bin/env python3
"""Writes every shot of the film into build/shots/*.json, for the painter. Change this file, not those. `python3 film/shots.py [names]`
Metres in the place: x east, y up, z south. Seconds of the shot for keys; ticks (20 a second) for what is done."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../build/shots'); S = {}
HERO, FRIEND, FR = 'traveller 7716', 'traveller 4330', 'voice:traveller 4330'
def shot(n, frames, world, cam, tall, run=(), **k):
    S[n] = {'name': n, 'seconds': round(frames / 24, 4), 'density': 1.6, 'nearCut': k.pop('nearCut', 1), 'world': {'voice': HERO, **world}, 'camera': cam, 'vertical': tall, **({'run': list(run)} if run else {}), **k}
def cam(eye, aim, mm, **k):
    f = lambda q: [[0, q]] if not isinstance(q[0], (list, tuple)) else [list(x) for x in q]
    return {'eye': f(eye), 'aim': f(aim), 'mm': mm, **k}
go = lambda t, x, z, who=None: [t, {'do': 'go', 'to': [x, z]}] + ([who] if who else [])
deed = lambda t, d, on, who=None: [t, {'do': 'deed', 'deed': d, 'on': on}] + ([who] if who else [])
def hard(at, hour, acts=(), cast=(), facing=768, universe='vouchsafe', place='hard', **k):
    w = {'pack': 'vouchsafe', 'universe': universe, 'place': place, 'at': at, 'facing': facing, 'hour': hour, **k}
    if acts: w['acts'] = list(acts)
    if cast: w['cast'] = list(cast)
    return w
def friend(x, z, facing=768): return {'who': FR, 'at': [x, z], 'facing': facing}
NEAR = .25   # how far people may come forward in the order of painting where something goes by before them, or the water closes over them. The page has 2.5 m, so that no sand lies over their feet; a rail or the sea nearer than that would be behind them
lean = lambda side, keys, on='sworn-bridge', ease='none': [{'on': on, 'side': side, 'keys': keys, 'ease': ease}]
B, M = 'sworn-bridge', 'bridge~aa11bb'
both = lambda v: {'walker': v, FR: v}
def two_of(fine): return dict(detail=both(fine))   # the film's two people, in finer strokes
# ── one: they fall, they learn why, they cross ──
two = [{'do': 'vouch', 'on': B, 'by': FRIEND}]
RUN = [go(0, -10, 21), deed(61, 'unvouch', B, FR)]
X = -2.3   # where they go in: past the shadow that Wren's hut throws over the deck in the morning
W01 = hard([X + 13.7, 21], 290, two, [friend(-19.6, 21.5, 256)])
W01a = {**W01, 'hour': 680}   # the sun stands before them, so that there is a face; the fall is filmed by the morning's light
shot('01a', 42, W01a, cam([[0, [-.767, 3.7, 20.75]], [1.75, [-5.132, 3.8, 20.75]]], [[0, [6.833, 4.35, 21]], [1.75, [-.132, 4.35, 21]]], 28), cam([[0, [-.767, 3.9, 20.75]], [1.75, [-5.132, 4.0, 20.75]]], [[0, [6.833, 4.35, 21]], [1.75, [-.132, 4.45, 21]]], 33), RUN, **{'from': 33}, nearCut=.3, hem=True, **two_of(4), account=lean('in', [[0, 1]]))
shot('01b', 72, W01, cam([[0, [X - 3.8, 2.0, 26.6]], [1.25, [X - 3.5, 1.75, 26.3]], [3, [X - 3.0, 1.35, 25.4]]], [[0, [X, 3.0, 21]], [1.25, [X, 1.7, 21]], [3, [X + .2, 1.6, 20.6]]], 32), cam([[0, [X - 3.6, 1.9, 27.4]], [1.25, [X - 3.6, 1.9, 27.4]], [3, [X - 3.3, 1.6, 26.6]]], [[0, [X, 3.1, 21]], [1.25, [X, 2.2, 21]], [3, [X, 2.0, 21]]], 38), RUN, **{'from': 69}, pace=[[0, .9, 'stop'], [.08, .10, 'stop'], [.62, .10, 'stop'], [.8, .5, 'stop']], settling=.25, account=lean('in', [[0, 1, 'stop'], [.45, 0, 'stop']]), ahead={'walker': NEAR}, gather=[{'on': 'walker', 'keys': [[.92, 1], [1.1, 0]], 'ease': 'none'}])   # they float where they fell, and the water of the page does not close over them: here they are gone before the words come
W03 = hard([21.4, 20.8], 290, cast=[{'who': 'wren', 'at': [19.7, 23.75]}])   # Wren takes a step toward them before the shot begins, and so has turned to them, and to us: who lives in a place looks where they last went
shot('03', 60, W03, cam([[0, [26.3, 5.0, 21.95]], [2.5, [25.2, 4.85, 21.8]]], [8, 3.2, 20.9], 30), cam([[0, [26.6, 5.1, 22.1]], [2.5, [25.8, 5.05, 22]]], [10, 3.4, 21.45], 28), [go(2, 20.9, 22.95, 'wren')], **{'from': 56}, detail={'wren': 3}, account=lean('out', [[0, .45]]))
W05 = hard([20.2, 20.9], 290, cast=[{'who': 'wren', 'at': [20.5, 22.9]}])
shot('05', 78, W05, cam([[0, [25.6, 4.75, 20.4]], [3.25, [23.7, 4.45, 20.5]]], [4, 2.9, 20.9], 28), cam([[0, [25.2, 5.0, 21.6]], [3.25, [23.5, 4.7, 21.4]]], [2, 2.9, 19.25], 32), [deed(4, 'vouch', B), go(64, -10, 21)], **{'from': 36}, **{**two_of(3), 'detail': {**both(3), 'wren': 3}})
shot('06', 66, hard([20, 21], 290, [{'do': 'vouch', 'on': B}]), cam([[0, [14.2, 4.6, 24.1]], [2.75, [2.1, 4.1, 23.8]]], [[0, [9.6, 3.9, 20.8]], [2.75, [-1.6, 3.9, 20.8]]], 30), cam([[0, [14.6, 4.9, 23.0]], [2.75, [3.7, 4.6, 23.2]]], [[0, [9.1, 4.0, 20.3]], [2.75, [-1.8, 4.0, 20.2]]], 34), [go(0, -14, 21)], **{'from': 44}, **two_of(3), account=lean('in', [[0, 1]]))
# ── two: what else is like that ──
WR = ([28.1, 4.45, 28.0], [24.28, 4.3, 30.8]); WT = ([28.57, 4.48, 30.02], [24.6, 4.15, 30.88])
# Low morning sun, so that it comes under the brim; and one person has sworn to Wren already, as the bridge has one name. With none the engine draws a face that falls to crumbs.
# Wren stands where they always stood, but has come a step or so from the north-west, and so has the face to us: from the side the far eye and the edge of the cheek stood off the head
CAME = [{'who': 'wren', 'at': [24.1, 32.3]}]
TURNS = [go(2, 24.8, 31.3, 'wren')]
shot('07', 72, hard([40, 40], 295, [{'do': 'sworn', 'on': 'wren', 'many': 1}], CAME), cam([[0, [28.65, 4.5, 27.75]], [2.95, WR[0], 'stop']], [[0, [24.0, 4.27, 30.95]], [2.95, WR[1], 'stop']], 70), cam([[0, [29.2, 4.56, 29.85]], [2.95, WT[0], 'stop']], WT[1], 50), TURNS, **{'from': 40}, walker='hidden', detail={'wren': 10}, loosen=.15)
shot('08', 42, hard([40, 40], 299, universe='hush'), cam(*WR, 70), cam(*WT, 50), walker='hidden')
def lat(place, at, hour, acts=(), cast=(), facing=0, universe='trunk'):
    w = {'pack': 'latterlight', 'universe': universe, 'place': place, 'at': at, 'facing': facing, 'hour': hour}
    if acts: w['acts'] = list(acts)
    if cast: w['cast'] = list(cast)
    return w
L9 = [go(10, -26.6, 5.9), go(94, -27.2, 6.0)]
shot('09a', 30, lat('strand', [-43.2, 6.6], 835, facing=256), cam([-38.4, 2.9, 8.3], [-43.0, 3.1, 6.4], 32), cam([-38.4, 2.9, 8.3], [-43.0, 3.4, 6.4], 40), L9, **{'from': 8}, seen='walker', ground={'reach': 0}, hem='bare')
shot('09b', 72, lat('strand', [-43.2, 6.6], 835, facing=256), cam([[0, [-11.5, 4.6, 2.6]], [3, [-12.3, 4.5, 2.8]]], [-43.2, 2.6, 7.4], 80), cam([[0, [-22.6, 3.7, 4.7]], [3, [-23.4, 3.6, 5.0]]], [[0, [-43.2, 3.2, 7.2]], [1.2, [-43.2, 3.2, 7.85]]], 50), L9, **{'from': 78}, pace=[[0, 1, 'stop'], [.85, 1, 'stop'], [1.05, .45, 'stop']], seen='walker', ground={'reach': 0}, detail={'walker': 3})
shot('10', 84, lat('strand', [20, 20], 850, [{'do': 'sworn', 'on': 'linnet', 'many': 8}], [{'who': 'linnet', 'at': [-13.6, -47.6], 'facing': 0}]), cam([[-.5, [-15.7, 5.3, -51.4]], [3.5, [-14.3, 5.75, -43.2]]], [[-.5, [-16.0, 5.15, -55.4]], [3.5, [-15.6, 5.2, -55.4]]], 36, ease='in-out', aimEase='in-out'), cam([[-.5, [-15.7, 5.3, -51.2]], [3.5, [-14.5, 5.9, -42.6]]], [[-.5, [-16.0, 5.3, -55.4]], [3.5, [-13.9, 5.7, -55.4]]], 40, ease='in-out', aimEase='in-out'), walker='hidden', hide=['last-of-rafe~in'], seen='camera', **{'from': 170}, ground={'reach': 0}, detail={'linnet': 4, 'last-of-rafe': 5}, account=lean('out', [[0, 1]], on='last-of-rafe'))   # the engine shows the universe's own account of him too, eight metres behind the one the shot is about
P = ([7.0, 1.75, -5.1], [2.4, 1.6, .1]); PT = ([6.8, 1.75, -4.8], [2.7, 1.95, 0])
shot('11', 36, lat('fifth-post', [40, 40], 455), cam([[0, [6.4, 1.7, -3.2]], [1.45, P[0], 'stop']], [[0, [2.2, 1.55, .0]], [1.45, P[1], 'stop']], 35), cam([[0, [6.3, 1.7, -3.0]], [1.45, PT[0], 'stop']], PT[1], 40), walker='hidden', seen='camera', **{'from': 10}, ground={'reach': 0}, detail={'pim': 3})
shot('12', 54, lat('fifth-post', [40, 40], 455, universe='bells'), cam(*P, 35), cam(*PT, 40), walker='hidden', seen='camera', **{'from': 52}, ground={'reach': 0}, detail={'pim': 3})
def ash(place, universe='ashenmere', at=None, facing=0):
    w = {'pack': 'ashenmere', 'universe': universe, 'place': place, 'facing': facing}
    if at: w['at'] = at
    return w
BURN = [deed(4, 'take', 'a:spoon'), deed(66, 'burning', 'a:spoon')]
# Isel says that she will only stand where she is, and she does: the lens is behind her shoulder, and long enough to leave out the green fire beside the red one.
shot('13', 66, ash('x:lib-l3', at=[-8, -9.4]), cam([[0, [-1.2, 3.5, -6.65]], [2.75, [-1.6, 3.45, -6.75]]], [-7.9, 3.0, -9.15], 43), cam([[0, [-1.2, 3.75, -6.7]], [2.75, [-1.6, 3.7, -6.6]]], [-7.9, 3.1, -9.45], 32), BURN, **{'from': 34}, detail={'a:spoon': 6, 'walker': 3, 'a:isel': 3})
shot('14', 72, ash('x:lib-l3', at=[-8, -9.4]), cam([[0, [.9, 3.6, -9.8]], [3, [.1, 3.6, -9.75]]], [-13, 4.05, -9.15], 42), cam([[0, [-.8, 4.1, -6.95]], [3, [-1.15, 4.12, -6.9]]], [-13, 4.75, -9.85], 34), BURN, **{'from': 122}, detail={'walker': 2, 'a:isel': 2})
shot('15', 168, ash('x:lib-l1', at=[-.4, 12.2]), cam([[0, [-.4, 4.5, 17.6]], [7, [-.4, 4.5, 16.7]]], [-.4, 6.6, -8], 22), cam([[0, [-.4, 5.4, 18.0]], [7, [-.4, 5.4, 17.0]]], [-.4, 8.6, -8], 28), density=2, nearCut=2, turn={'to': ['quarantine', 'fracture', 'contact', 'reforged'], 'keys': [[1.4, 0, 'stop'], [2.1, 1, 'stop'], [3.05, 1, 'stop'], [3.7, 2, 'stop'], [4.47, 2, 'stop'], [5.03, 3, 'stop'], [5.6, 3, 'stop'], [6.1, 4, 'stop']]})
# ── the burst: other places in the same three worlds, dark to light, shorter and shorter ──
def flash(n, frames, world, a, b, aim, mm, aim2=None, tall=None, **k):
    T = round(frames / 24, 3); shot(n, frames, world, cam([[0, a], [T, b]], [[0, aim], [T, aim2 or aim]], mm), cam([[0, a], [T, b]], [[0, aim], [T, aim2 or aim]], round(mm * 1.25), **(tall or {})), walker='hidden', **k)
air = dict(seen='camera', ground={'reach': 0})
flash('16a', 18, ash('x:catalog-vault', 'contact'), [.6, 3.6, 19.5], [.2, 3.3, 11.5], [-.4, 2.7, -14], 24)
S['16a']['vertical']['eye'] = [[0, [.55, 3.6, 18.3]], [.75, [.2, 3.3, 11.5]]]   # a little farther in than the wide: from 19.5 the ground at the lower edge was not painted in the first frame
flash('16b', 12, lat('the-wait', [40, 40], 880, universe='quiet'), [5.4, 8.1, 5.6], [3.0, 8.0, 4.6], [-10, 8.9, 1.3], 28, **air)
S['16b']['vertical'] = cam([[0, [5.4, 8.1, 5.6]], [.5, [3.0, 8.0, 4.6]]], [[0, [-10, 9.4, 4.4]], [.5, [-10, 9.4, 4.4]]], 34)   # the house, and not the plain beside it
flash('16c', 12, ash('x:catalog-vault', 'contact'), [5.4, 4.3, -5.6], [8.8, 4.5, -7.2], [13.2, 4.7, -8.2], 26)
flash('17a', 12, ash('thorn:v4', 'thornveil'), [9.6, 3.0, 16], [6.4, 3.0, 14.4], [-2.5, 3.2, -4], 26)
flash('17b', 12, lat('the-wait', [40, 40], 740), [10.5, 8.0, 13], [8.6, 11.0, 10.5], [0, 11.5, -9], 24, **air)
flash('18a', 6, hard([40, 40], 340, universe='winter-assize', place='harbour'), [19, 7.2, 6.4], [17.2, 6.8, 4.4], [10, 5.4, -8], 26)
flash('18b', 6, hard([40, 40], 340, universe='two-doors', place='list-hall'), [-6.5, 3.0, -8.6], [-8.7, 2.9, -9.6], [-15.2, 2.7, -11.1], 26)
flash('18c', 6, lat('strand', [40, 40], 420, universe='early'), [9, 7.0, -4], [7, 6.8, -7.5], [0, 8, -21], 24, **air)
flash('18d', 6, lat('fifth-post', [40, 40], 420, universe='quiet'), [16, 5, 16], [14, 4.8, 13.6], [0, 3, 0], 24, **air)
flash('18e', 6, ash('a:evenwater', 'glassdeep'), [2.2, 3.4, 15], [1.8, 3.2, 12.4], [.5, 3.0, -7], 26)
# ── three: nobody has to be wrong, and nobody can do it alone ──
HOLD = {'do': 'hold', 'stone': 'hard-stone', 'name': 'held'}
LO, HI = [f'somebody of the low side {i}' for i in range(1, 6)], [f'somebody of the high side {i}' for i in range(1, 6)]
low = [{'do': 'vouch', 'on': B, 'side': '[0,21]', 'by': x} for x in LO]; high = [{'do': 'vouch', 'on': B, 'side': '[-4,-20]', 'in': 'held', 'by': x} for x in HI]
QUARREL = [HOLD, *low, *high]; BOTH = [{'act': {'do': 'converge', 'from': 'held'}}, {'act': {'do': 'settle', 'paradox': 'aef85e588e5ca5f5', 'how': 'braid'}}]
HELD = [{**a, 'in': a.get('in', 'vouchsafe')} for a in QUARREL]
SETTLED = [HOLD, low[0], high[0], BOTH[0]['act'], BOTH[1]['act']]
crowd = lambda names, pts: [{'who': 'voice:' + n, 'at': list(p), 'facing': 768} for n, p in zip(names, pts)]
CL, CH = [(20.5, 19.6), (21.6, 21.0), (20.8, 22.6), (22.9, 22.2), (22.6, 19.9)], [(20.0, -18.6), (21.2, -20.2), (20.4, -21.6), (22.6, -19.4), (22.2, -21.2)]
def push(a, b, wide, tall):
    """One slow push through 20a, 20b and 20c: the piece of it from frame a to frame b, with a key every 12 frames. It starts and ends softly."""
    s = lambda f: (lambda t: t * t * (3 - 2 * t))(f / 180); k = [*range(a, b, 12), b]; mix = lambda p, q, f: [round(x + (y - x) * s(f), 3) for x, y in zip(p, q)]
    one = lambda e0, e1, a0, a1, mm: cam([[round((f - a) / 24, 3), mix(e0, e1, f)] for f in k], [[round((f - a) / 24, 3), mix(a0, a1, f)] for f in k], mm)
    return one(*wide), one(*tall)
P20 = (([45, 18.5, .3], [30, 10.5, .3], [-6, 0, .3], [-10, 2.2, .3], 20), ([26, 55, .3], [17, 50, .3], [-13, 3, .3], [-17, 3, .3], 21.5))   # vertical: from over the bank, so that the strait fills the lower half and the bridges run into its corners
shot('20a', 36, hard([25, 4.2], 372, QUARREL, crowd(LO, CL)), *push(0, 36, *P20), walker='hidden', account=lean('in', [[0, 1]]))
shot('20b', 48, hard([25, 4.2], 372, HELD, crowd(HI, CH), universe='held'), *push(36, 84, *P20), walker='hidden', account=lean('in', [[0, 1]]))
shot('20c', 96, hard([25, 4.2], 372, QUARREL, crowd(LO + HI, CL + CH)), *push(84, 180, *P20), [[4, BOTH[0]], [17, BOTH[1]]], walker='hidden', keep=.6, account=lean('in', [[0, 1], [.5, 1], [.9, 0]]))   # `keep`: the bridge that is told anew stands on as it was until the new telling has come over it; without that both went to mist at frame 34, as if both were lost
SAY = {'do': 'say', 'ops': [{'op': 'say', 's': M, 'p': p, 'o': o} for p, o in (('kind', 'site'), ('form', 'bridge'), ('name', 'the middle bridge'), ('within', {'ref': 'hard'}), ('at', [7, 0]), ('size', [3, 1.2, 32]), ('turn', 90))], 'note': 'A bridge.'}
ONE = [*SETTLED, SAY, {'do': 'vouch', 'on': M}]; TWO = [*ONE, {'do': 'vouch', 'on': M, 'by': FRIEND}]
def comes(at, pace=1, on=M): return [{'on': on, 'keys': [[at, 0], [round(at + 1.5 / pace, 3), 1]], 'ease': 'none'}]   # a thing takes a second and a half of the world's time to come to be, as on the page
shot('21', 84, hard([25.6, .9], 368, [*SETTLED, SAY]), cam([[0, [30.2, 6.7, 1.85]], [3.5, [28.2, 6.4, 1.7]]], [8, 3.1, .1], 26), cam([[0, [30.6, 6.9, 1.3]], [3.5, [28.6, 6.7, 1.2]]], [8, 4.0, .2], 28), [deed(7, 'vouch', M), go(43, 8, .3)], gather=[{'on': M, 'keys': [[1.5, 0], [2.6, .45], [3.5, .56]], 'ease': 'none'}], pace=[[0, 1, 'stop'], [2.95, 1, 'stop'], [3.05, .5, 'stop']], settling=.3, ahead={'walker': [[2.6, 2.5], [2.8, NEAR]]}, **two_of(4))   # on the sand as the page has it; on the bridge its strokes may lie over their feet, which is how one sees that it does not hold
SAID = [*SETTLED, SAY]
shot('23', 96, hard([24.6, 1.1], 755, SETTLED, [friend(39.0, -4.0)]), cam([[0, [19.9, 4.95, 2.05]], [4, [20.7, 5.0, 1.65]]], [[0, [25.2, 5.05, -.455]], [4, [25.2, 5.05, -.497]]], 38), cam([[0, [19.2, 4.9, 1.2]], [4, [20.0, 5.0, .9]]], [[0, [25.2, 5.9, -.1]], [4, [25.2, 5.9, .2]]], 34), [go(6, 24.8, -.7, FR)], **{'from': 34}, **two_of(5))
W24 = lambda hour: hard([23.9, .75], hour, SAID, [friend(23.9, -.75)]); KNEEL = [deed(12, 'vouch', M), deed(12, 'vouch', M, FR)]
shot('24a', 84, W24(292), cam([[0, [27.6, 6.3, .1]], [3.5, [26.6, 6.15, .05]]], [8, 3.4, 0], 26), cam([[0, [28.0, 6.3, .1]], [3.5, [27.2, 6.1, .05]]], [10, 5.3, -.5], 26), KNEEL, gather=comes(1.5, 1), settling=.4, **two_of(4))   # one take from behind: they go down, they get up, the bridge comes. 24a is its first half and 24b its second (`reel` in edit.py): there is no cut to be seen between them. The faces are in 23
GO2 = [go(4, -10, .6), go(8, -10, -.6, FR)]; dawn = 334
W25 = hard([17, .8], dawn, TWO, [friend(17.8, -.8)])
def along25(n, frm, frames, eye, aim, mm, tall=None, v=3.98, start=17.0, hour=296, **k):
    """A camera that goes with the two of them: eye and aim are measured from the one in red, who runs west at v metres a second. From behind it is filmed at 296, when the red is red; from before them at 690, when the sun is on their faces."""
    T = frames / 24; at = lambda t: start - v * ((frm - 4) / 20 + t) + .35; mv = lambda q: [[0, [round(at(0) + q[0], 3), q[1], q[2]]], [round(T, 3), [round(at(T) + (q[3] if len(q) > 3 else q[0]), 3), q[4] if len(q) > 4 else q[1], q[5] if len(q) > 5 else q[2]]]]
    t2 = tall or (eye, aim, round(mm * 1.35)); shot(n, frames, {**W25, 'hour': hour}, cam(mv(eye), mv(aim), mm), cam(mv(t2[0]), mv(t2[1]), t2[2], **(t2[3] if len(t2) > 3 else {})), GO2, **{'from': frm}, **k)
FACE, BACK = dict(nearCut=.3, hour=690, **two_of(5)), dict(nearCut=.3, **two_of(4))
along25('25a', 14, 36, (4.6, 2.9, 7.6), (-.9, 5.0, 0), 32, tall=((4.6, 2.9, 8.2), (.2, 5.0, 0), 36), **two_of(4))
along25('25b', 32, 18, (-4.7, 5.5, -.4, -4.3, 5.5, -.4), (.4, 6.25, .05), 74, tall=((-4.2, 5.45, 1.5, -3.9, 5.45, 1.5), (1, 6.52, .06), 58), **FACE)   # chest and head: the fists are under the edge
along25('25c', 40, 24, (6.1, 5.0, -.1, 5.0, 5.0, -.1), (-10, 5.8, -.1), 26, tall=((5.0, 5.3, -.15, 4.5, 5.3, -.15), (-10, 6.9, -.2), 31, {'shutter': 360}), **BACK)
along25('25d', 60, 24, (-5.2, 5.0, -.2, -3.6, 5.0, -.2), (2, 5.6, 0), 28, tall=((-4.7, 4.8, -.2, -3.9, 4.8, -.2), (2, 6.7, .34), 40), hem=True, **FACE)
along25('25e', 74, 18, (1.9, 5.75, 3.1), (-1.2, 5.35, -.2), 30, **BACK)
along25('25f', 84, 12, (-4.2, 5.5, .8, -4.0, 5.5, .8), (1, 6.325, -.15), 72, tall=((-3.4, 5.5, 1.6, -3.2, 5.5, 1.6), (1, 6.52, 0), 59), **FACE)   # the two faces again, nearer, from the other side; the lens hardly comes nearer, and the shutter is short, so that they stay faces
along25('25g', 88, 24, (5.8, 6.1, -.3, 4.3, 6.25, -.3), (-12, 5.2, -.3), 24, tall=((5.3, 5.9, -.25, 4.6, 6.0, -.25), (-12, 6.2, .1), 35), **BACK)   # by the light of 25a, c and e: the light changes on the downbeat, with 27, and not before
S['25f']['camera']['shutter'] = S['25f']['vertical']['shutter'] = 90
ALL = [{'who': 'voice:' + n, 'at': [21 - 3 * i + i % 2, 21 + (.6 if i % 2 else -.6)], 'facing': 768} for i, n in enumerate(LO)] + [{'who': 'voice:' + n, 'at': [22 - 3 * i + i % 2, -20 + (.6 if i % 2 else -.6)], 'facing': 768} for i, n in enumerate(HI)]   # the ten who quarrelled, five on each of the old bridges
EVERY = [*GO2, *[go(14 + 2 * i, -10, 21, 'voice:' + n) for i, n in enumerate(LO)], *[go(15 + 2 * i, -10, -20, 'voice:' + n) for i, n in enumerate(HI)]]
shot('27', 84, hard([17, .8], 372, TWO, [friend(17.8, -.8), *ALL]), cam([[0, [19.2, 6.3, 0]], [1.2, [27, 10, .3]], [3.25, [42, 16.5, -.6], 'stop'], [3.5, [42, 16.5, -.6]]], [[0, [2, 5.0, 0]], [1.2, [-4, 4.4, 0]], [3.25, [-14, 4.6, 1.9], 'stop'], [3.5, [-14, 4.6, 1.9]]], 20), cam([[0, [19.2, 6.6, 0]], [1.2, [27, 12, .3]], [3.25, [40, 22, .3], 'stop'], [3.5, [40, 22, .3]]], [[0, [2, 5.6, 0]], [1.2, [-3, 5.8, .1]], [3.25, [-6, 6.5, .3], 'stop'], [3.5, [-6, 6.5, .3]]], 19.5), EVERY, **{'from': 22}, **two_of(4))
# ── four: how big it is, and whose turn it is ──
shot('28', 90, {'pack': ['vouchsafe', 'latterlight', 'ashenmere'], 'universe': 'vouchsafe', 'place': 'hard'}, cam([[0, [-92, 64, -2]], [1.8, [-172, 98, 18]], [3.75, [-262, 126, 62]]], [[0, [-55.5, 54, -29]], [1.8, [-39, 44, -29]], [3.75, [2, 36, -32]]], 28, ease='in-out', aimEase='in-out', sway=.3), cam([[0, [-92, 64, -2]], [3.75, [-240, 124, 66]]], [[0, [-52.2, 55, -20]], [3.75, [2, 70, 0]]], 29), loom={'fine': [.5, .3]})   # it begins this far to the left so that no thread lies under the words when they come
shot('29', 66, hard([40, 40], 845, [{'do': 'sworn', 'on': 'wren', 'many': 2}], CAME), cam(*WR, 70), cam(*WT, 50), TURNS, **{'from': 40}, walker='hidden', detail={'wren': 4}, pace=.8)
shot('30', 150, hard([8.4, .5], 870, TWO, [friend(7.2, .5, 0)], facing=0), cam([[0, [14.6, 5.2, -5.4]], [6.25, [16.6, 5.3, -7.0]]], [[0, [6.7, 7.2, 2.2]], [5.5, [6.7, 7.9, 2.2], 'stop']], 30), cam([[0, [8.3, 5, 16]], [6.25, [8.3, 5.1, 18]]], [7.8, 8.2, 0], 36), **two_of(3))
shot('31', 42, hard([26, .6], 885, SAID), cam([[0, [27.0, 7.1, 7.2]], [1.6, [24.0, 6.7, 6.0]]], [[0, [23.2, 5.2, .2]], [.45, [22.8, 5.1, .2]], [1.6, [17.6, 4.3, 0]]], 25), cam([[0, [27.7, 7.8, 7.4]], [1.6, [25.8, 7.4, 6.2]]], [[0, [23.6, 5.1, .2]], [.45, [23.3, 5.1, .2]], [1.6, [18.6, 4.5, .1]]], 27), [go(6, 12, .3)], **{'from': 3}, **two_of(3), gather=[{'on': M, 'keys': [[0, .6]], 'ease': 'none'}], ahead={'walker': [[.75, 2.5], [.95, NEAR]]})
# The page itself, by hands.mjs: what the bridge has, the button that gives it one's name, and what it does then. `voice` makes the page's walker the same person as in every other shot.
OPEN = [{'tap': '#offer button', 'until': {'says': 'Stand behind the sworn bridge'}, 'wait': .8, 'most': 16}]   # hands.mjs waits for what it wants to see and does not count its presses, since the page may have a card more or less
SHEET = {'js': "(()=>{let e=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Stand behind the sworn'));while(e&&!(e.scrollHeight>e.clientHeight+20&&getComputedStyle(e).overflowY!=='visible'))e=e.parentElement;if(e)e.scrollTop=%d;})()"}
def page(n, frames, view, top, about, wait=9.5, way=((20.5, 21),), press=1.125):   # `way`: where they walk to, one place after another. The page's camera takes its side from how they came
    S[n] = {'name': n, 'seconds': round(frames / 24, 4), 'about': about, 'voice': HERO, 'view': view, 'open': 'Vouchsafe', 'before': [*OPEN, *[{'go': list(q)} for q in way], {'wait': wait}, {'js': SHEET['js'] % top}, {'wait': .3}], 'hands': [{'at': press, 'rest': .08, 'for': .37, 'from': [170, 10], 'tap': {'says': 'Stand behind the sworn bridge'}}]}   # it comes in along the button, not over the words under it. It goes down at frame 27 and lifts at 36, and the page acts when it lifts: so the sheet has not begun to go when 04a ends
page('04', 132, {'w': 960, 'h': 560, 'dpr': 2.6667, 'touch': True}, 215, 'The real page, lying on its side: 2560x1493, of which a piece 1920x804 is shown, point for point. 04a and 04b are two pieces of this one filming.', way=((24.5, 18.8), (15.4, 22.8)))   # close beside the bridge, or it is not in the picture while the sheet is open
page('04v', 134, {'w': 405, 'h': 720, 'dpr': 2.6667, 'touch': True}, 190, 'The real page on a phone: 1080x1920. 04a and 04b are two pieces of this one filming. The finger lifts so late in 04a that the sheet has not begun to go when it ends: behind it people stand close to the lens.', way=((24.5, 18.8), (20.3, 20.6)))   # from the north: then they stand beside the bridge when the answer comes, and near enough to be somebody
for n, k in {'01b': 3, '06': 2, '09a': 3, '21': 2, '25a': 2, '25b': 2, '25c': 2, '25e': 2, '25f': 2, '25g': 2, '31': 2}.items(): S[n]['passes'] = k   # what goes fast is drawn at more moments of the frame: so many times the usual eight
os.makedirs(OUT, exist_ok=True); want = sys.argv[1:]
for n, s in S.items():
    if not want or n in want: json.dump(s, open(f'{OUT}/{n}.json', 'w'), indent=1)
if __name__ == '__main__': print(len(S), 'shots,', sum(round(s['seconds'] * 24) for s in S.values()), 'frames')
