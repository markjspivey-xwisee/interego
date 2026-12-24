"""Listen to every sample once and write down what it really is: its true pitch in cents, its steady level, where it speaks, where it holds, where it lets go.
The performer (perform.py) then corrects each note to the pitch that was asked for, instead of trusting the file name."""
import json, os, sys, re, glob, zipfile, io, numpy as np, soundfile as sf
from dsp import *
from config import *
LIB = HOME + '/lib/cat'
os.makedirs(LIB, exist_ok=True)

def frames_db(x, h=480):
    k = len(x) // h; return to_db(np.sqrt((x[:k * h] ** 2).reshape(k, -1).mean(1)))
def true_pitch(x, base, span=90, lo=0):
    """Cents away from the MIDI note `base`, by lining a comb of partials up with the spectrum. Also how sure: comb peak over comb median, dB."""
    m = x.mean(1).astype(np.float64); n = min(len(m), 4 * SR)
    if n < SR // 8: return 0.0, 0.0
    m = m[:n] * np.blackman(n); N = 2 ** int(np.ceil(np.log2(n * 4))); S = np.abs(np.fft.rfft(m, N)); hz = SR / N; f0 = 440 * 2 ** ((base - 69) / 12); c = np.arange(-span, span + 1, 1.0)
    f = f0 * 2 ** (c / 1200); sc = np.zeros(len(c)); 
    for k in range(1, 13):
        if f0 * k > 6000: break
        b = f * k / hz; i = b.astype(int); a = S[i] * (1 - (b - i)) + S[i + 1] * (b - i); sc += np.log(a / (np.median(S[int(f0 * (k - .4) / hz):int(f0 * (k + .4) / hz)]) + 1e-12) + 1) / k ** 0.3
    j = int(np.argmax(sc)); d = 0.0
    if 0 < j < len(c) - 1: y0, y1, y2 = sc[j - 1:j + 2]; d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 - 1e-12)
    return float(c[j] + np.clip(d, -1, 1)), float(sc[j] - np.median(sc))
def study(x, base, kind):
    """kind 'hold' for bowed, blown and sung things, 'ring' for struck ones."""
    e = frames_db(x); top = np.percentile(e, 90); on = int(np.argmax(e > top - 35)); a = max(0, on * 480 - 240); x = x[a:]; e = frames_db(x)
    if kind == 'ring': c, s = true_pitch(x[int(0.05 * SR):], base) if base else (0, 0); return x, dict(cents=c, sure=s, level=float(to_db(np.sqrt((x[:int(.4 * SR)] ** 2).mean()))), n=len(x))
    loud = np.where(e > np.median(e[e > top - 15]) - 6)[0]; s0 = int(loud[0]); # when it first stands at its full height
    run = np.convolve(e, np.ones(9) / 9, 'same'); med = np.median(run[loud]); good = np.where(run > med - 7)[0]; s1 = int(good[-1]); s0 = int(good[0])
    s0 = min(s0 + 6, s1 - 10); s1 = max(s1 - 14, s0 + 10); hold = x[s0 * 480:s1 * 480]; c, su = true_pitch(hold, base)
    return x, dict(cents=c, sure=su, level=float(to_db(np.sqrt((hold ** 2).mean()))), hold=[s0 * 480, s1 * 480], n=len(x), wobble=float(np.std(run[s0:s1])))
def build(name, zones, kind):
    """zones: (audio or path, base note, layer 0.., tag)."""
    d = f'{LIB}/{name}'; os.makedirs(d, exist_ok=True); out = []
    for i, (src, base, layer, tag) in enumerate(zones):
        x = load(src) if isinstance(src, str) else src; x, q = study(x, base, kind); q.update(file=f'{d}/{i:03d}.npy', base=base, layer=layer, tag=tag); np.save(q['file'], x); out.append(q)
    json.dump(out, open(f'{LIB}/{name}.json', 'w'), indent=0)
    c = np.array([q['cents'] for q in out]); L = sorted({q['layer'] for q in out})
    print(f"{name:14s} {len(out):3d} samples, notes {min(q['base'] for q in out)}-{max(q['base'] for q in out)}, layers {L}, off pitch by median {np.median(np.abs(c)):.0f} worst {np.abs(c).max():.0f} cents, unsure {sum(q['sure'] < 1.0 for q in out)}, level {[round(float(np.median([q['level'] for q in out if q['layer'] == l])), 1) for l in L]}", flush=True)
def vsco(name, sets, kind='hold', rr=False):
    m = json.load(open(HOME + '/lib/vsco/map.json')); z = []; seen = set()
    for inst in sets:
        by = {}
        for q in m[inst]: by.setdefault(q['base'], []).append(q)
        for b, qs in sorted(by.items()):
            vs = sorted({(q['vlo'], q['vhi']) for q in qs})
            for q in qs:
                if (q['name'], b) in seen: continue
                seen.add((q['name'], b)); k = vs.index((q['vlo'], q['vhi'])); l = 0.5 if len(vs) == 1 else k / (len(vs) - 1); z.append((q['file'], b, round(l, 2), q['name']))
    build(name, z, kind)
if __name__ == '__main__':
    want = sys.argv[1:]
    J = dict(violins=lambda: vsco('violins', ['ViolinEnsSusVib']), violas=lambda: vsco('violas', ['ViolaEnsSusVib']), cellos=lambda: vsco('cellos', ['CelloEnsSusVib']), basses=lambda: vsco('basses', ['ContrabassSusVB']), bassnv=lambda: vsco('bassnv', ['ContrabassSusNV']),
        violins_trem=lambda: vsco('violins_trem', ['ViolinEnsTrem']), violas_trem=lambda: vsco('violas_trem', ['ViolaEnsTrem']), cellos_trem=lambda: vsco('cellos_trem', ['CelloEnsTrem']), basses_trem=lambda: vsco('basses_trem', ['ContrabassTrem']),
        violins_spic=lambda: vsco('violins_spic', ['ViolinEnsSpic'], 'ring'), violas_spic=lambda: vsco('violas_spic', ['ViolaEnsSpic'], 'ring'), cellos_spic=lambda: vsco('cellos_spic', ['CelloEnsSpic'], 'ring'), basses_spic=lambda: vsco('basses_spic', ['ContrabassSpic'], 'ring'),
        cellos_pizz=lambda: vsco('cellos_pizz', ['CelloEnsPizz'], 'ring'), basses_pizz=lambda: vsco('basses_pizz', ['ContrabassPizz'], 'ring'), violin=lambda: vsco('violin', ['SViolinVib']),
        horns=lambda: vsco('horns', ['FHornSus']), trombones=lambda: vsco('trombones', ['TromboneSus']), tuba=lambda: vsco('tuba', ['TubaSus']), trumpets=lambda: vsco('trumpets', ['TrumpetSus']), flute=lambda: vsco('flute', ['FluteSusNV']), clarinet=lambda: vsco('clarinet', ['ClarinetSus']), bassoon=lambda: vsco('bassoon', ['BassoonSus']), oboe=lambda: vsco('oboe', ['OboeSusNV']),
        organ=lambda: vsco('organ', ['OrganQuiet']), organ_loud=lambda: vsco('organ_loud', ['OrganLoud']), pedal=lambda: vsco('pedal', ['OrganQuietPedal']), pedal_loud=lambda: vsco('pedal_loud', ['OrganLoudPedal']),
        timpani=lambda: vsco('timpani', ['Timpani'], 'ring'), timpani_roll=lambda: vsco('timpani_roll', ['TimpaniRolls']), tubular=lambda: vsco('tubular', ['TubularBells'], 'ring'), harp=lambda: vsco('harp', ['Harp'], 'ring'), glock=lambda: vsco('glock', ['Glockenspiel'], 'ring'))
    for n in want or J: J[n]()
