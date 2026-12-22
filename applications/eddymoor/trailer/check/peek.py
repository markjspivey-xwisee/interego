"""python check/peek.py out.jpg <columns> <width> <seconds>...   Frames as they will look in the trailer. Run cut.py first."""
import sys, json, subprocess as sp, time
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
out, cols, W, *ts = sys.argv[1:]; cols, W = int(cols), int(W); ts = [float(t) for t in ts]
P = json.load(open('plan.json'))['shots']; S = []; t = 0
for n, d in P: S.append((t, n or 'black', d)); t += d
def one(k):
    t = ts[k]; a, n, d = [s for s in S if s[0] <= t + 1e-6][-1]; f = f'build/edit/pk_{k:02d}.png'
    sp.run(['ffmpeg', '-v', 'fatal', '-y', '-ss', f'{t - a:.3f}', '-i', f'build/edit/{n}.mkv', '-vf', f"setpts=PTS-STARTPTS+{t}/TB,scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=tv:out_range=tv,format=yuv444p,curves=master='0/0.010 0.22/0.205 0.5/0.505 0.8/0.825 1/1',noise=c0s=4:c0f=t+u,pad=1920:1080:0:138:black,ass=build/edit/titles.ass:fontsdir=build/fonts,scale=in_color_matrix=bt709:out_range=pc,format=rgb24", '-frames:v', '1', f]); return Image.open(f).convert('RGB')
t0 = time.time()
with ThreadPoolExecutor(2) as ex: ims = list(ex.map(one, range(len(ts))))
h = round(W * 1080 / 1920); R = -(-len(ims) // cols); o = Image.new('RGB', (W * cols, h * R))
for k, im in enumerate(ims): o.paste(im.resize((W, h), Image.LANCZOS), (k % cols * W, k // cols * h))
o.save(out, quality=90); print(len(ims), 'frames in', round(time.time() - t0, 1), 's')
