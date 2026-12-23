#!/usr/bin/env python3
"""python check/wall.py [--full] : how well the words on the wall in 14 can be read. They lie on a wall that moves in the picture, so their place is not known; the letters are found as what is thin and lighter than all around it. Their light against the lighter quarter of the ground close round them, as in contrast.py. 4 to 1 is wanted. Pictures of what was taken for letters: build/work/wall-<side>.png, to be looked at."""
import os, subprocess, sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
H = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../build'); full = '--full' in sys.argv; lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
for side, box in (('wide', (.5, .12, 1, .6)), ('tall', (0, .1, 1, .62))):
    f0 = f"{H}/clips/{'full' if full else 'small'}{'-tall' if side == 'tall' else ''}/14.mkv"; r = []
    if not os.path.exists(f0): continue
    W, h = map(int, subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f0], capture_output=True, text=True).stdout.strip().split(',')[:2]); k = W / (1080 if side == 'tall' else 1920)
    for f in (24, 36, 48, 60, 70):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{f / 24 - .008:.4f}', '-i', f0, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE).stdout; p = np.frombuffer(raw, np.uint8).reshape(h, W, 3) / 255; Y = lin(p) @ np.array([.2126, .7152, .0722])
        g = nd.gaussian_filter(np.sqrt(Y), .5); top = g - nd.grey_opening(g, int(14 * k) | 1); m = (top > .18) & (p.min(2) > .45); m[:int(box[1] * h)] = m[int(box[3] * h):] = 0; m[:, :int(box[0] * W)] = m[:, int(box[2] * W):] = 0
        near = nd.uniform_filter(m.astype(float), int(90 * k)) > .03; m &= near; far = nd.distance_transform_edt(~m); ring = (far > 3 * k) & (far < 12 * k); c = (np.percentile(Y[m], 50) + .05) / (np.percentile(Y[ring], 75) + .05) if m.sum() > 30 else 0; r.append((round(float(c), 1), f))
        if f == 48: a = (p * 255).astype(np.uint8).copy(); a[m] = (0, 255, 0); Image.fromarray(np.concatenate([(p * 255).astype(np.uint8), a], 1)).save(f'{H}/work/wall-{side}.png')
    print(side, '14 on the wall:', ', '.join(f'{c} at {f}' for c, f in r))
