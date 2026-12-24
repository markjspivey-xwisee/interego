#!/usr/bin/env python3
"""python check/contrast.py [wide|tall] [shot,...] : how well the words can be read in the clips of the small film. For each word on the screen, in the finished picture and where its letters really stand: the light of the letters
against the ground close round them (a ring 3 to 12 points wide), as the web's rule reckons it (L1+.05)/(L2+.05). The ground is taken at its lighter quarter, not at its mean. Looked at six times while the words are whole.
--full: in the clips of the full film; --stills: in the full-size stills of check/frames.sh. Words set on a wall in the world (14: check/wall.py) and the title out of strokes (30) are not measured here. In the vertical it also says when words stand where a telephone covers them."""
import json, os, subprocess, sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
H = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../build'); E = json.load(open(H + '/edit.json')); sides = [a for a in sys.argv[1:] if a in ('wide', 'tall')] or ['wide', 'tall']; only = [x for a in sys.argv[1:] if a not in ('wide', 'tall') and a[0] != '-' for x in a.split(',')]; STILLS = '--stills' in sys.argv; FULL = '--full' in sys.argv or STILLS; k = 1 if FULL else .5
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); bad = hid = 0
for side in sides:
    W, h = [int(v * k) for v in ((1080, 1920) if side == 'tall' else (1920, 1080))]; seen = {}; D = f"{H}/clips/{'full' if FULL else 'small'}{'-tall' if side == 'tall' else ''}"
    for w in E['words']:
        n = w['shot']; i = seen.get(n, 0); seen[n] = i + 1; st = E['styles'][w['style']]
        if only and n not in only: continue
        if 'wall' in w: continue
        o = {**st, **w, **(st.get(side) or {}), **(w.get(side) or {})}; id = f"{n}-{i}" + ('t' if side == 'tall' else ''); m = json.load(open(f"{H}/type/{id}.json")); S = m['S']
        if side == 'tall':   # what a telephone lays over a vertical film: a bar over the top 220 points, the caption under 1540, the buttons at the right from 950 on
            Wd = m['wide'] / S; x = o['x'] - (0 if o.get('align', 'left') == 'left' and w['style'] != 'name' else Wd / (2 if o.get('align') != 'right' else 1)); box = (x, o['y'] - (len(m['item']['lines']) - 1) * m['lead'] / S - .66 * o['px'], x + Wd, o['y'] + .24 * o['px'])
            if box[1] < 220 or box[2] > 950 or box[3] > 1540: hid += 1; print(f"tall {n:4s} UNDER THE TELEPHONE'S OWN SIGNS: x {box[0]:.0f} to {box[2]:.0f}, y {box[1]:.0f} to {box[3]:.0f}   {' '.join(m['item']['lines'])[:40]}")
        if w['style'] == 'name': continue
        a = np.asarray(Image.open(f"{H}/type/{id}.png").convert('L'), float) / 255
        z = nd.zoom(a, k / S, order=1); al = o.get('align', 'left'); x = o['x'] - (0 if al == 'left' else m['wide'] / S / (2 if al == 'middle' else 1)); left = round((x - m['left'] / S) * k); top = round((o['y'] + (0 if side == 'tall' else 138) - (m['base'] + m['lead'] * (len(m['item']['lines']) - 1)) / S) * k)
        if not STILLS and not os.path.exists(f'{D}/{n}.mkv'): print(n, 'no clip'); continue
        have = sorted(int(q[len(n) + 1:-4]) for q in os.listdir(f'{H}/work/frames-{side}') if q.startswith(n + '-') and q.endswith('.png')) if STILLS else []
        if STILLS and not have: continue
        t0, t1 = o['at'] + o.get('rise', 7) + 2, o['to'] - o.get('fall', 4) - 1; worst = (99,)
        for f in [q for q in have if t0 - 1 <= q <= t1] if STILLS else np.unique(np.linspace(t0, max(t0, t1), 6).astype(int)):
            if STILLS: pic = np.asarray(Image.open(f'{H}/work/frames-{side}/{n}-{f}.png').convert('RGB'), float) / 255
            else: raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{max(0, f / 24 - .008):.4f}', '-i', f'{D}/{n}.mkv', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE).stdout; pic = np.frombuffer(raw, np.uint8).reshape(h, W, 3) / 255.;
            Y = lin(pic) @ np.array([.2126, .7152, .0722]); big = np.zeros((h, W)); y0, x0 = max(0, top), max(0, left); y1, x1 = min(h, top + z.shape[0]), min(W, left + z.shape[1]); big[y0:y1, x0:x1] = z[y0 - top:y1 - top, x0 - left:x1 - left]
            far = nd.distance_transform_edt(big < .1); ring = (far > 3 * k) & (far < 12 * k)
            for q, (a0, b0, a1, b1) in enumerate(m['words']):
                s = np.s_[max(0, top + int(b0 / S * k)):top + int(b1 / S * k) + 1, max(0, left + int(a0 / S * k) - 4):left + int(a1 / S * k) + 5]; ink, g = Y[s][big[s] > .85], Y[s][ring[s]]
                if len(ink) < 5 or len(g) < 5: continue
                L = np.median(ink); c = (L + .05) / (np.percentile(g, 75) + .05) if o.get('ink') != 'ink' else (np.percentile(g, 25) + .05) / (L + .05)
                if c < worst[0]: worst = (c, int(f), q)
        text = ' '.join(o.get('lines') or [o['text']]); word = text.split()[worst[2]] if len(worst) > 2 and worst[2] < len(text.split()) else '?'; out = x < 0 or x + m['wide'] / S > (1080 if side == 'tall' else 1920); bad += worst[0] < 4
        print(f"{side} {n:4s} {worst[0]:5.1f} to 1 at frame {worst[1] if len(worst) > 1 else '-'} on '{word}'   x {x:.0f} to {x + m['wide'] / S:.0f}{'  OVER THE EDGE' if out else ''}{'  UNDER 4' if worst[0] < 4 else ''}   {text[:40]}")
print('under 4 to 1:', bad, '  words where a telephone covers them:', hid)
