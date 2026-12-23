#!/usr/bin/env python3
"""Writes build/edit.json, the list of the film: which shots, in which order, how long, which grade; and every word on the screen, when and where. Frames, 24 a second. Also build/cuts.json, the frame each shot begins at, for the score.
Two voices and no more: what the film says stands upright, what is said or written in the worlds leans, letter for letter. All of it light, with a soft shade behind it, but for 11 and 12 in the vertical, where they stand on snow: there they are dark.
    python3 film/edit.py --no-address     leaves the address under the title out, and moves nothing else"""
import json, os, sys
BUILD = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../build'); os.makedirs(BUILD, exist_ok=True)
ADDRESS = '--no-address' not in sys.argv
WHERE = ['markjspivey-xwisee.github.io', '/interego/applications/pluriverse']
V, L, A = 'vouchsafe', 'latterlight', 'ashenmere'
SHOTS = [('01a', 42, V), ('01b', 72, V), ('03', 60, V), ('04a', 36, 'none'), ('04b', 48, 'none'), ('05', 78, V), ('06', 66, V), ('07', 72, V), ('08', 42, V), ('09a', 30, L), ('09b', 72, L), ('10', 84, L), ('11', 36, L), ('12', 54, L), ('13', 66, A), ('14', 72, A), ('15', 168, A),
         ('16a', 18, A), ('16b', 12, L), ('16c', 12, A), ('17a', 12, A), ('17b', 12, L), ('18a', 6, V), ('18b', 6, V), ('18c', 6, L), ('18d', 6, L), ('18e', 6, A),
         ('20a', 36, V), ('20b', 48, V), ('20c', 96, V), ('21', 84, V), ('23', 96, V), ('24a', 42, V), ('24b', 42, V), ('25a', 36, V), ('25b', 18, V), ('25c', 24, V), ('25d', 24, V), ('25e', 18, V), ('25f', 12, V), ('25g', 24, V), ('27', 84, V), ('28', 90, 'loom'), ('29', 66, V), ('30', 150, V), ('31', 138, V)]
FLAT = {'stops': -.2, 'levels': [.09, .9]} # the strait from above lies in haze: its blacks are taken down
PAGE = {'grain': 0, 'reel': '04', 'page': {'tall': '04v.json'}, 'cropTall': [1080, 1920, 0, 0]}
MORE = {'01b': {'stops': -.35}, '03': {'stops': -.1}, '05': {'stops': -.28}, '06': {'stops': .15}, '04a': {**PAGE, 'crop': [1600, 670, 900, 350]}, '04b': {**PAGE, 'from': 63, 'fromTall': 86, 'crop': [2484, 1040, 76, 200]}, '07': {'stops': -.1}, '08': {'stops': -.1}, '29': {'stops': .05}, '13': {'stops': .1}, '20a': FLAT, '20b': FLAT, '20c': FLAT, '21': {'stops': -.25}, '23': {'stops': .35}, '24b': {'reel': '24a', 'from': 42},
        **{n: {'levels': [.05, .95]} for n in ('25a', '25b', '25c', '25d', '25e', '25f', '25g')}, '27': {**FLAT, 'stops': -.1}, '30': {'stops': .5, 'fades': [[118, 142, 1, 0]]}, '31': {'stops': .35, 'hold': 96, 'fades': [[34, 35, 1, 0]]}}
line = {'weight': 500, 'px': 64, 'lead': 1.14, 'ink': 'cream', 'shade': .34, 'rise': 7, 'fall': 4, 'wide': {'x': 96, 'y': 716}, 'tall': {'px': 74, 'x': 84, 'y': 640}}
under = {'face': 'normal', 'weight': 500, 'ink': 'cream', 'align': 'middle', 'shade': 0}
styles = {'ours': {'face': 'normal', **line}, 'world': {'face': 'italic', **line}, 'wall': {'kind': 'wall', 'face': 'italic', 'weight': 500, 'px': 44, 'lead': 1.16, 'rise': 6, 'fall': 2, 'each': 1, 'cool': 16}, 'name': {'kind': 'title', 'face': 'normal', 'weight': 500, 'px': 150, 'track': 0.0, 'align': 'middle'}, 'under': {**under, 'px': 56, 'rise': 8, 'fall': 6}, 'where': {**under, 'px': 30, 'rise': 4, 'fall': 0},
          'credit': {'face': 'normal', 'weight': 500, 'px': 30, 'lead': 1.42, 'ink': 'cream', 'align': 'middle', 'shade': 0, 'rise': 1, 'fall': 0}}
W = []
SOON = {'rise': 4}   # long lines on short shots: they stand from the first frame to the last, and come quickly
# In the vertical a telephone covers the top 220 points, everything under 1540, and the right edge from 950 on (its bar, its caption, its buttons): no word stands there. check/contrast.py says so if one does.
def say(shot, style, a, b, text, wide=None, tall=None, **k): t = text.split(' / '); W.append({'shot': shot, 'style': style, 'at': a, 'to': b, **({'text': t[0]} if len(t) == 1 else {'lines': t}), **({'wide': wide if isinstance(wide, dict) else dict(zip('xy', wide))} if wide else {}), **({'tall': tall if isinstance(tall, dict) else dict(zip('xy', tall))} if tall else {}), **k})
say('01b', 'ours', 27, 72, 'Two people swore to it. / Now one does.', (760, 690), {'x': 84, 'y': 1430, 'px': 70, 'lines': ['Two people', 'swore to it.', 'Now one does.']}, shade=.9, fall=0)   # not before the last of the cloak is gone: nobody is there, and then it is said why
say('03', 'world', 1, 60, 'That bridge has / one name on it. / It needs two.', (1400, 596), {'x': 340, 'y': 1500, 'px': 62}, shade=.95, **SOON)
say('05', 'world', 1, 78, 'A thing is as solid / as the people who / will swear to it.', (1404, 616), {'x': 84, 'y': 470, 'px': 70, 'ink': 'ink', 'shade': .4, 'lines': ['A thing is as solid', 'as the people who', 'will swear to it.']}, shade=1, **SOON)
say('07', 'world', 1, 72, 'I want two people to say / that they have met me.', {'x': 1170, 'y': 750, 'shade': 1}, {'x': 470, 'y': 1270, 'px': 66, 'lines': ['I want two people', 'to say that they', 'have met me.']}, shade=.95, **SOON)
say('08', 'ours', 4, 41, 'Elsewhere, nobody did.', (1170, 740), {'x': 470, 'y': 1196, 'px': 66, 'lines': ['Elsewhere,', 'nobody did.']}, shade=.8)
say('09b', 'ours', 4, 68, 'Light is slow here.', (1230, 112))
say('10', 'world', 4, 84, 'He has been dead three years. / He is getting farther off.', {'x': 96, 'y': 716, 'at': 10}, {'x': 64, 'y': 1500, 'px': 60, 'shade': .97}, **SOON)
say('11', 'ours', 2, 35, 'Her parents met in the war.', (1100, 664), {'x': 84, 'y': 800, 'px': 70, 'ink': 'ink', 'shade': .4, 'lines': ['Her parents', 'met in', 'the war.']}, shade=.95)
say('12', 'ours', 4, 52, 'Here, there was no war.', (1100, 664), {'x': 84, 'y': 720, 'px': 70, 'ink': 'ink', 'shade': .4, 'lines': ['Here, there', 'was no war.']}, shade=.8)
say('13', 'ours', 1, 66, 'Here you burn a spoon / to hear what it knew.', (96, 640), {'x': 84, 'y': 1500, 'px': 70, 'shade': .7, 'lines': ['Here you burn', 'a spoon to hear', 'what it knew.']}, shade=.5, **SOON)
W.append({'shot': '14', 'style': 'wall', 'at': 6, 'to': 72, 'lines': ['He said her name', 'into the bowl of me', 'to see if it would hold.'], 'wall': {'at': [-13.98, 5.7, -9.15], 'turn': 105, 'metres': .44, 'flip': True}, 'fall': 0, 'tall': {'wall': {'at': [-14.45, 6.0, -7.45], 'turn': 105, 'metres': .58, 'flip': True}}})
say('15', 'ours', 4, 44, 'Turn the world.', (1300, 700), {'x': 64, 'y': 1500, 'px': 66, 'shade': .7, 'lines': ['Turn', 'the world.']})
say('20a', 'world', 2, 35, 'Low bridge.', (640, 446), {'x': 250, 'y': 1330, 'px': 70, 'shade': .85}, shade=.6); say('20b', 'world', 2, 47, 'High bridge.', (1290, 476), {'x': 830, 'y': 1330, 'px': 70, 'shade': .85}, align='right', shade=.6); say('20c', 'world', 48, 94, 'There were always two bridges.', (960, 566), {'x': 540, 'y': 1420, 'px': 66, 'lines': ['There were always', 'two bridges.']}, align='middle', shade=.6)
say('21', 'ours', 8, 66, 'Say there is a third.', (96, 530), {'x': 84, 'y': 1150, 'px': 70, 'lines': ['Say there', 'is a third.'], 'shade': .97}, shade=.95)
say('23', 'world', 14, 88, 'Ask somebody to stand / behind it with you.', {'x': 80, 'y': 640, 'px': 58}, {'x': 452, 'y': 1500, 'px': 56, 'shade': .8, 'lines': ['Ask somebody', 'to stand', 'behind it', 'with you.']}, shade=.5)
say('28', 'ours', 14, 86, 'Go in / anywhere. / Say otherwise.', (96, 716), {'x': 84, 'y': 352, 'px': 70, 'lines': ['Go in anywhere.', 'Say otherwise.']}, shade=.6)
say('29', 'world', 8, 63, 'Hello. We have met.', (1170, 740), {'x': 470, 'y': 1120, 'px': 60}, shade=.5)
W.append({'shot': '30', 'style': 'name', 'at': 24, 'to': 150, 'text': 'PLURIVERSE', 'wide': {'x': 960, 'y': 330}, 'tall': {'x': 540, 'y': 640, 'px': 104}, 'focus': [[24, .03], [42, .09], [48, .09], [66, 1]], 'pairs': [.2] * 9 + [0]})
say('30', 'under', 48, 92, 'It opens in a browser.', (960, 426), (540, 740)); say('30', 'under', 94, 150, 'Bring somebody.', (960, 426), (540, 740), fall=0)
if ADDRESS: say('30', 'where', 95, 150, ''.join(WHERE), {'x': 960, 'y': 488, 'px': 35}, {'x': 540, 'y': 900, 'px': 58, 'lines': WHERE}, shade=.5)   # stands whole for 51 frames, 2.1 s
say('31', 'world', 43, 86, "No names, that's a view.", (960, 420), (540, 940), align='middle', shade=0, rise=2, fall=2)
W.append({'shot': '31', 'style': 'credit', 'when': 'score', 'at': 88, 'to': 138, 'lines': ['Sound made from recordings by Ircam (TinySOL), VocalSet, Alexander Holm and Chisato Yamauchi (Salamander piano),', 'and the St. Nicholas Chapel room responses of Zerwas and Kayku. CC BY 4.0 and 3.0; altered.'], 'wide': {'x': 960, 'y': 392}, 'tall': {'x': 540, 'y': 840, 'px': 42, 'lines': ['Sound made from recordings by', 'Ircam (TinySOL), VocalSet,', 'Alexander Holm and Chisato', 'Yamauchi (Salamander piano), and', 'the St. Nicholas Chapel room', 'responses of Zerwas and Kayku.', 'CC BY 4.0 and 3.0; altered.']}})
shots = [{'n': n, 'frames': f, 'look': l, **MORE.get(n, {})} for n, f, l in SHOTS]
json.dump({'fps': 24, 'frames': sum(f for _, f, _ in SHOTS), 'score': 'score/score.wav', 'styles': styles, 'shots': shots, 'words': W}, open(BUILD + '/edit.json', 'w'), indent=1)
t = 0; at = {}
for n, f, _ in SHOTS: at[n] = t; t += f
json.dump({**at, 'end': t}, open(BUILD + '/cuts.json', 'w'))
if __name__ == '__main__':
    print(t, 'frames', round(t / 24, 2), 's'); print(' '.join(f'{k}:{v}' for k, v in at.items())); assert all(v % 6 == 0 for v in at.values()) and t == 2322
    assert {k: at[k] for k in ('01b', '03', '04a', '04b', '05', '06', '21', '23', '24a', '24b', '25a', '27', '28', '29', '30', '31')} == {'01b': 42, '03': 114, '04a': 174, '04b': 210, '05': 258, '06': 336, '21': 1374, '23': 1458, '24a': 1554, '24b': 1596, '25a': 1638, '27': 1794, '28': 1878, '29': 1968, '30': 2034, '31': 2184}   # the score is written for these: move one, and sound/score/falls.py and score.py must follow
    for w in W:
        if w['style'] in ('ours', 'world', 'under', 'wall'): c = len(' '.join(w.get('lines') or [w['text']])); r = c / ((w['to'] - w['at']) / 24); print(f"  {w['shot']:4s} {c:3d} letters, {(w['to'] - w['at']) / 24:.2f} s, {r:.1f} a second{'  FAST' if r > 20 else ''}")
