"""Looks for a jump where two separately drawn pieces of a shot meet. Near 1 is an ordinary step from one frame to the next. Cuts, flashes and the gate falling show up too, and should."""
import subprocess as sp, glob, re, numpy as np
from concurrent.futures import ThreadPoolExecutor
F = sorted(glob.glob('build/shots/s*.mkv')); W, H = 240, 100
def rd(f): b = sp.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True).stdout; return np.frombuffer(b, np.uint8).reshape(-1, H, W).astype(np.float32)
with ThreadPoolExecutor(2) as ex: D = dict(zip(F, ex.map(rd, F)))
S = {}
for f in F: n, a = re.search(r'(s\d+)_(\d+)', f).groups(); S.setdefault(n, []).append((int(a), D[f]))
for n, L in S.items():
    v = np.concatenate([x for _, x in sorted(L, key=lambda z: z[0])]); d = np.abs(np.diff(v, axis=0)).mean((1, 2)); med = np.array([np.median(d[max(0, i - 5):i + 6]) for i in range(len(d))]) + .15; r = d / med; odd = [(i + 1, round(float(r[i]), 1), 'SEAM' if (i + 1) % 36 == 0 else '') for i in np.where(r > 2.2)[0]]; blk = int((v.mean((1, 2)) < 2).sum()); print(n, len(v), 'frames', 'seam ratios', [round(float(r[k - 1]), 2) for k in range(36, len(v), 36)], 'other jumps', odd[:8], 'black', blk)
