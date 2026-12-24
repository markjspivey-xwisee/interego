#!/usr/bin/env python3
"""Makes the looks: one 3D table for each world (.cube, 33 a side, for ffmpeg's lut3d or any grading program) and two plates of grain. They go to build/grade; --looks makes the tables without the grain. Everything here is made from numbers; nothing is taken from anybody.

A look is worked out on light, not on code values: the picture is undone to linear light, exposed, given a film's curve in stops round middle grey (a straight middle, a toe that goes down to real black, a long
shoulder so that lamps and fires roll off and never clip), then coloured: shadows one way and lights another, dense colours darker as dyes are, and a few hues steered."""
import numpy as np, os, subprocess, sys
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../build/grade'); os.makedirs(here, exist_ok=True); N = 33
LOOKS = {
  # exposure in stops, slope of the middle, how far under and over middle grey the ends lie (stops), tint of shadows / lights (added, and taken off green-wise so that grey keeps its weight), saturation in shadows / middle / lights, hue moves
  'vouchsafe':  dict(ev=-0.42, slope=1.44, toe=5.4, top=2.70, cold=(-.034, .000, .036), warm=(.026, .004, -.022), sat=(.82, 1.10, 1.02), hue=[(345, 50, 6, .90), (22, 30, -2, 1.02), (75, 50, 6, .84), (190, 60, 6, 1.25)]),
  'latterlight':dict(ev=-0.38, slope=1.36, toe=5.8, top=3.10, cold=(-.022, .002, .024), warm=(.036, .012, -.040), sat=(.86, .96, .96), hue=[(245, 50, -16, .86), (290, 50, -20, .72), (40, 40, -4, 1.10)]),
  'ashenmere':  dict(ev=-0.08, slope=1.34, toe=5.6, top=3.05, cold=(-.016, .000, .022), warm=(.034, .008, -.036), sat=(.84, .96, 1.04), hue=[(20, 40, 2, 1.10), (338, 38, 12, .74), (2, 26, 9, 1.0), (290, 60, -14, .58), (235, 50, -8, .84)]),
  'loom':       dict(ev=-0.10, slope=1.26, toe=6.2, top=3.10, cold=(-.012, .000, .018), warm=(.018, .008, -.020), sat=(.80, 1.02, .94), hue=[(235, 40, -5, .92), (30, 40, 0, 1.06)]),
  'plain':      dict(ev=-0.30, slope=1.30, toe=5.8, top=2.95, cold=(-.010, .000, .012), warm=(.012, .004, -.014), sat=(.80, .98, .94), hue=[]),
}
W = np.array([.2627, .678, .0593])
def curve(x, slope, toe, top):
    """Stops from middle grey to stops from middle grey: slope in the middle, bending to end `toe` under and `top` over (white)."""
    hi = lambda v, L: L * np.tanh(v / L * (1 + 0.18 * (v / L)))   # a long shoulder
    lo = lambda v, L: -v if L is None else -(v + 0.045 * v ** 2)   # the toe goes on down, a little faster than straight: real black
    y = np.where(x >= 0, hi(np.maximum(x, 0) * slope, top), 0) + np.where(x < 0, lo(np.maximum(-x, 0) * slope, None), 0); return y
def hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1); d = mx - mn; h = np.zeros_like(mx); m = d > 1e-9; r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    i = m & (mx == r); h[i] = ((g - b)[i] / d[i]) % 6; i = m & (mx == g) & (mx != r); h[i] = (b - r)[i] / d[i] + 2; i = m & (mx == b) & (mx != r) & (mx != g); h[i] = (r - g)[i] / d[i] + 4; return h * 60, np.where(mx > 1e-9, d / np.maximum(mx, 1e-9), 0), mx
def rgbof(h, s, v):
    k = lambda n: (n + h / 60) % 6; f = lambda n: v - v * s * np.maximum(0, np.minimum(np.minimum(k(n), 4 - k(n)), 1)); return np.stack([f(5), f(3), f(1)], -1)
def look(v, o):
    lin = np.maximum(v, 0) ** 2.2 * 2 ** o['ev']; Y = np.maximum(lin @ W, 1e-6); x = np.log2(Y / .18); y = curve(x, o['slope'], o['toe'], o['top']); out = .18 * 2 ** y
    # Most of the curve is laid on the weight of a colour, and some on each of the three, as film has it: bright colours go pale by themselves.
    each = .18 * 2 ** curve(np.log2(np.maximum(lin, 1e-6) / .18), o['slope'], o['toe'], o['top']); c = .55 * lin * (out / Y)[..., None] + .45 * each
    c = np.minimum(c, 4); g = np.clip(c, 0, None) ** (1 / 2.2); w = np.clip(g @ W, 0, 1)
    lo, hi = np.clip(1 - w / .42, 0, 1) ** 1.3 * np.clip(w / .06, 0, 1), np.clip((w - .38) / .5, 0, 1) ** 1.2
    g = g + lo[..., None] * np.array(o['cold']) + hi[..., None] * np.array(o['warm'])
    a, b, d = o['sat']; s = np.where(w < .35, a + (b - a) * np.clip(w / .35, 0, 1), b + (d - b) * np.clip((w - .35) / .6, 0, 1)); g = (g @ W)[..., None] + (g - (g @ W)[..., None]) * s[..., None]
    h, sa, va = hsv(np.clip(g, 0, 1.6))
    for at, wide, turn, k in o['hue']: q = np.clip(1 - np.abs((h - at + 180) % 360 - 180) / wide, 0, 1); q = q * q * (3 - 2 * q) * np.clip(sa / .12, 0, 1); h = (h + turn * q) % 360; sa = sa * (1 + (k - 1) * q)
    va = va * (1 - .16 * np.clip(sa - .35, 0, 1) ** 1.2); g = rgbof(h, np.clip(sa, 0, 1), va)
    return np.where(g > .9, .9 + .1 * np.tanh((g - .9) / .1), np.maximum(g, 0))   # the last tenth is rounded off
def cube(name, o):
    a = np.linspace(0, 1, N); b, g, r = np.meshgrid(a, a, a, indexing='ij'); t = look(np.stack([r, g, b], -1).reshape(-1, 3), o)
    with open(os.path.join(here, name + '.cube'), 'w') as f: f.write(f'TITLE "{name}"\nLUT_3D_SIZE {N}\n' + '\n'.join('%.6f %.6f %.6f' % tuple(x) for x in np.clip(t, 0, 1)) + '\n')
def grain(name, w, h, n=36):
    """Fine grain: noise of two sizes, soft at the pixel, the same every time. Middle grey is none."""
    rng = np.random.default_rng(1893); p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{w}x{h}', '-r', '24', '-i', '-', '-c:v', 'ffv1', '-level', '3', '-g', '1', os.path.join(here, name)], stdin=subprocess.PIPE)
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]; f = np.hypot(fx, fy); band = np.exp(-(f / .30) ** 2) * (1 - np.exp(-(f / .05) ** 2)) + .25 * np.exp(-(f / .12) ** 2) * (1 - np.exp(-(f / .02) ** 2))
    for _ in range(n): z = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * band, s=(h, w)); p.stdin.write(np.clip(128 + z / z.std() * 26, 0, 255).astype(np.uint8).tobytes())
    p.stdin.close(); p.wait()
def corners():
    y, x = np.mgrid[-1:1:540j, -1:1:960j]; r = x * x * .75 + y * y * .45; v = 1 - .30 * np.clip(r - .12, 0, None) ** 1.25; p = np.repeat((np.clip(v, 0, 1) * 65535).astype('<u2')[..., None], 3, -1)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', '960x540', '-i', '-', '-pix_fmt', 'rgb48be', os.path.join(here, 'corners.png')], input=p.tobytes(), check=True)
for k, o in LOOKS.items(): cube(k, o)
corners()
if '--looks' not in sys.argv: grain('grain-wide.mkv', 1920, 1080); grain('grain-tall.mkv', 1080, 1920)
