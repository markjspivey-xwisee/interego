"""The soloists (TinySOL, Ircam: three strengths, string by string) and the metal (Iowa: bowed vibraphone, crotales, gongs, tam-tams, cymbals)."""
import glob, sys
from catalogue import *
N = {'C': 0, 'Db': 1, 'C#': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}
def midi(s): m = re.match(r'([A-G][b#]?)(-?\d)', s); return 12 * (int(m[2]) + 1) + N[m[1]]
def sol(name, folder, lo=0, hi=127, every=1):
    z = []; best = {}
    for f in sorted(glob.glob(f'{HOME}/dl/tinysol/{folder}/ordinario/*.wav')):
        m = re.match(r'[^-]+-ord-([A-G]#?\d)-(pp|mf|ff)-(\w+)-(\w+)', os.path.basename(f)); 
        if not m or m[4].startswith('R') : pass
        if not m: continue
        b = midi(m[1]); l = {'pp': 0.0, 'mf': 0.5, 'ff': 1.0}[m[2]]
        if not lo <= b <= hi or (b, l) in best: continue
        best[b, l] = 1; z.append((f, b, l, os.path.basename(f)[:-4]))
    build(name, z, 'hold')
def iowa(name, folder, pat, kind='ring'):
    z = []
    for f in sorted(glob.glob(f'{HOME}/dl/iowa_x/{folder}/*.aif')):
        m = re.search(pat, os.path.basename(f)); z.append((f, midi(m[1]) if m and m.groups() else 60, 0.5, os.path.basename(f)[:-11]))
    build(name, z, kind)
def loose(name, files):
    """Things without a pitch: keep them as they are, name them, note how long and how loud."""
    d = f'{LIB}/{name}'; os.makedirs(d, exist_ok=True); o = []
    for f in files: x = load(f); x, q = study(x, 0, 'ring'); q.update(file=f"{d}/{os.path.basename(f).split('.stereo')[0]}.npy", tag=os.path.basename(f).split('.stereo')[0], base=60, layer=.5); np.save(q['file'], x); o.append(q); print('  ', q['tag'], round(q['n'] / SR, 1), 's', round(q['level'], 1))
    json.dump(o, open(f'{LIB}/{name}.json', 'w'), indent=0)
J = dict(cello1=lambda: sol('cello1', 'Strings/Violoncello', 36, 81), violin1=lambda: sol('violin1', 'Strings/Violin', 55, 98), viola1=lambda: sol('viola1', 'Strings/Viola', 48, 88), bass1=lambda: sol('bass1', 'Strings/Contrabass', 28, 62), horn1=lambda: sol('horn1', 'Brass/Horn', 34, 74), tuba1=lambda: sol('tuba1', 'Brass/Bass_Tuba', 26, 60), trombone1=lambda: sol('trombone1', 'Brass/Trombone', 34, 72), flute1=lambda: sol('flute1', 'Winds/Flute', 59, 98), clar1=lambda: sol('clar1', 'Winds/Clarinet_Bb', 50, 90),
    vibebow=lambda: iowa('vibebow', 'Vibraphone.bow', r'\.([A-G]b?\d)\.', 'hold'), crotales=lambda: iowa('crotales', 'Crotale.ff', r'\.([A-G]b?\d)\.'), thai=lambda: iowa('thai', 'thaigong.ff', r'\.([A-G]b?\d)\.'),
    metal=lambda: loose('metal', sorted(glob.glob(HOME + '/dl/iowa_x/SusCym.bowed/*.aif')) + sorted(glob.glob(HOME + '/dl/iowa_x/SusCym.rolls.ff/*mallet*.aif')) + sorted(glob.glob(HOME + '/dl/iowa_x/Orchcrash.ff/*.aif')) + sorted(glob.glob(HOME + '/dl/iowa/*tamtam*.aif')) + sorted(glob.glob(HOME + '/dl/iowa/*gong*.aif'))))
if __name__ == '__main__': [J[n]() for n in (sys.argv[1:] or J)]
