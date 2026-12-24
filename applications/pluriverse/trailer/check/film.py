#!/usr/bin/env python3
"""python check/film.py build/film.mp4 [list]: what can be measured in a finished film. Frames, black frames, cuts that are where the list says, jumps inside a shot, repeated frames, flashes, and the sound's level."""
import json, os, subprocess, sys, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); film = sys.argv[1]; e = json.load(open(sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, '../build/edit.json'))); fps = e['fps']
w, h = map(int, subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', film], text=True).strip().split(',')[:2]); W = 320 if w > h else 180; H = round(W * h / w / 2) * 2
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', film, '-vf', f'scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, check=True).stdout; v = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(np.float32) / 255
if w > h: v = v[:, round(H * 138 / 1080):round(H * 942 / 1080)]
n = len(v); lin = v ** 2.2; Y = lin @ np.array([.2126, .7152, .0722], np.float32); mean = Y.reshape(n, -1).mean(1); d = np.zeros(n); d[1:] = np.abs(v[1:] - v[:-1]).reshape(n - 1, -1).mean(1) * 255
cuts, t = {}, 0
for s in e['shots']: cuts[t] = s['n']; t += s['frames']
print(f'{film}: {w}x{h}, {n} frames, {n / fps:.2f} s; the list says {t}'); at = sorted(cuts)
print('cuts, change against the most a frame changes near it: ' + ' '.join(f"{cuts[c]}:{d[c]:.0f}/{np.delete(d[max(0, c - 8):c + 9], min(c, 8)).max():.0f}" for c in at if c))
for i, c in enumerate(at):
    end = at[i + 1] if i + 1 < len(at) else n; q = d[c + 1:end]
    if len(q) < 6: continue
    med = np.array([np.median(q[max(0, k - 5):k + 6]) for k in range(len(q))]); odd = [(c + 1 + k, round(float(q[k]), 1), round(float(med[k]), 1)) for k in range(len(q)) if q[k] > 2.2 * med[k] + 1.2]; still = int((q < .02).sum())
    if odd or still: print(f'  {cuts[c]}: ' + (f'jumps at (frame in shot, change, usual) {[(f - c, a, b) for f, a, b in odd[:8]]} ' if odd else '') + (f'{still} frames like the one before' if still else ''))
print('black frames:', [int(k) for k in np.where(Y.reshape(n, -1).max(1) < .004)[0]][:12])
# A flash: a pair of opposite changes of a tenth of full light or more, the darker under .8, over a quarter of the picture. The rule for television and the web is no more than three in any second.
cell = Y[:, :Y.shape[1] // 8 * 8, :].reshape(n, Y.shape[1] // 8, 8, W // 8 if W % 8 == 0 else 1, -1).mean((2, 4)) if W % 8 == 0 else Y; g = cell.reshape(n, -1); worst = 0; where = 0
turns = np.zeros((n, g.shape[1]), np.int8); last = g[0].copy(); way = np.zeros(g.shape[1], np.int8)
for k in range(1, n):
    up = (g[k] - last >= .1) & (last < .8); down = (last - g[k] >= .1) & (g[k] < .8); turns[k] = np.where(up & (way != 1), 1, 0) + np.where(down & (way != -1), 1, 0); way = np.where(up, 1, np.where(down, -1, way)); last = np.where(way == 1, np.maximum(last, g[k]), np.where(way == -1, np.minimum(last, g[k]), last)); last = np.where(up | down, g[k], last)
for k in range(n - fps): m = (turns[k:k + fps].sum(0) // 2); f = np.sort(m)[::-1][len(m) // 4]; worst, where = (int(f), k) if f > worst else (worst, where)
print(f'flashes over a quarter of the picture in any one second: at most {worst} (from frame {where}); the limit is 3')
print(subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', film, '-af', 'ebur128=peak=true', '-vn', '-f', 'null', '-'], stderr=subprocess.PIPE, text=True).stderr.split('Summary:')[-1].replace('\n\n', '\n').strip())
