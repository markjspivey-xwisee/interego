"""Real sounds from the shelf of free recordings (CC0), found by where in the file they are. Nobody has listened to them: they were chosen by their titles, their licences, and what they look like."""
import functools
from studio import *
D = SOUND + '/dl/fsd/'
@functools.lru_cache(60)
def clip(k): return load(f'{D}{k}.wav')
def cut(k, t, d, a=.004, b=.05, hp=60, peak=1.0):
    x = clip(k)[int(max(0, t) * SR):int((t + d) * SR)]; x = steep(x, 'hp', hp, 4) if hp else x; x = fade(x, a, min(b, d / 3)); return x * (peak / max(1e-6, np.abs(x).max()))
@functools.lru_cache(20)
def hits(k, floor=12, below=20, gap=.16):
    """Where things are struck in a recording: (seconds, how strong)."""
    m = np.abs(steep(clip(k), 'hp', 80, 2)).max(1); h = 240; e = to_db(m[:len(m) // h * h].reshape(-1, h).max(1) + 1e-6); lo = np.percentile(e, 20); o = []; i = 1; g = int(gap / .005)
    while i < len(e) - 4:
        w = e[i:i + 8].max()
        if w > lo + floor and w > e.max() - below and e[max(0, i - 6):i].mean() < w - 9 and e[i] > e[i - 1] + 4: o.append((i * .005 - .004, float(w - e.max()))); i += g
        else: i += 1
    return o
if __name__ == '__main__':
    for k in ('273409', '273402', '154663', '275252', '405112', '389658', '379212', '379207', '382275', '48248', '353799', '349264', '349271', '349273', '183453', '183450', '183451', '332658', '410404', '264312', '378639'): H = hits(k); print(k, len(H), H[:14])
