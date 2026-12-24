"""How much a sound grinds: every pair of strong partials closer than a critical band beats, and is counted by the curve of Plomp and Levelt (as put in numbers by Sethares), against the energy present. Not a matter of taste; a matter of ears."""
import sys
from truth import *
def rough(x, t0, t1, win=.5):
    r = []
    for t in np.arange(t0, t1 - win, win):
        P = sorted(partials(x, t, t + win, floor=-34))
        if len(P) < 2: continue
        f = np.array([p[0] for p in P]); a = 10 ** (np.array([p[1] for p in P]) / 20); i, j = np.triu_indices(len(f), 1); s = .24 / (.0207 * f[i] + 18.96); d = f[j] - f[i]; r.append((np.minimum(a[i], a[j]) * (np.exp(-3.51 * s * d) - np.exp(-5.75 * s * d))).sum() / (a ** 2).sum() ** .5 / len(f) ** .5)
    return round(float(np.mean(r)), 4)
if __name__ == '__main__':
    x = load(sys.argv[1]); [print(q, rough(x, *map(float, q.split('-')))) for q in sys.argv[2:]]
