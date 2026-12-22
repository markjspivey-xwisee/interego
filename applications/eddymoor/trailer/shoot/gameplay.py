"""The four and a half seconds of the real game, from the frames shoot/replay.mjs drew. Four cuts on the beat: keeping time, the wonder going up, the press, and it is real."""
import subprocess as sp
from PIL import Image
# clip, first frame, frames, and the part of the picture shown at the start and at the end
CUTS = [('a', 0, 36, (0, 0, 1, 1), (.10, .02, .92, .92)), ('b', 6, 36, (.02, 0, .98, .96), (.12, .10, .80, .80)), ('k', 0, 18, (.04, .04, .96, .96), (.16, .16, .84, .84)), ('d', 0, 18, (.12, .10, .80, .80), (.17, .15, .70, .70))]
f = sp.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1920x804', '-r', '24', '-i', '-', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '15', '-pix_fmt', 'yuv444p', 'shoot/gameplay.mkv'], stdin=sp.PIPE)
for n, a, c, p, q in CUTS:
    for i in range(c):
        im = Image.open(f'build/play/{n}_{a + i:03d}.png').convert('RGB'); W, H = im.size; u = i / c; x, y, w, h = [s + (e - s) * u for s, e in zip(p, q)]; w = min(w, 1 - x); h = min(h, 1 - y); w = h = min(w, h); f.stdin.write(im.resize((1920, 804), Image.LANCZOS, box=(x * W, y * H, (x + w) * W, (y + h) * H)).tobytes())
f.stdin.close(); assert f.wait() == 0
