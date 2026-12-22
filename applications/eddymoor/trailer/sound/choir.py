import numpy as np, tinysoundfont, soundfile as sf
SR = 48000; PRE = (0, 52)
def sing(chord, d, vel=80, rel=1.6):
    s = tinysoundfont.Synth(samplerate=SR); i = s.sfload('build/samples/ahh.sf2'); s.program_select(0, i, *PRE)
    for m in chord: s.noteon(0, m, vel)
    a = np.frombuffer(bytes(s.generate(int(d * SR))), np.float32).reshape(-1, 2).copy()
    for m in chord: s.noteoff(0, m)
    b = np.frombuffer(bytes(s.generate(int(rel * SR))), np.float32).reshape(-1, 2).copy(); x = np.concatenate([a, b]); q = int(.4 * SR); x[-q:] *= np.linspace(1, 0, q)[:, None]; return x * (.1 / (np.sqrt((x[int(.5 * SR):int(d * SR)] ** 2).mean()) + 1e-6))
if __name__ == '__main__':
    x = sing([62, 69, 74], 3); print(x.shape, np.abs(x).max(), np.sqrt((x ** 2).mean()))
