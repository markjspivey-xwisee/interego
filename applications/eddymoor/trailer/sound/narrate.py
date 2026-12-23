"""Speaks the lines in plan.json again. The takes in the film are in takes.zip; this writes new ones to build/takes/ for you to listen to and put in.
The voice is Kokoro's bf_emma, an AI voice. python sound/narrate.py [01 05 ...]"""
import json, os, sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
K = Kokoro('build/voice/kokoro-v1.0.onnx', 'build/voice/voices-v1.0.bin'); os.makedirs('build/takes', exist_ok=True); H = 240
for v in json.load(open('plan.json'))['voice']:
    if sys.argv[1:] and v['id'] not in sys.argv[1:]: continue
    a, sr = K.create(v['say'], voice='bf_emma', speed=v['speed'], lang='en-gb'); e = np.array([np.sqrt((a[i:i + H] ** 2).mean()) for i in range(0, len(a) - H, H)]); on = np.where(e > .008)[0]; i0, i1 = on[0], on[-1]
    # the voice sometimes makes a 60 ms burst before a word: cut it when a real gap follows it
    q = [i for i in range(i0 + 3, i0 + 14) if e[i] < .22 * e[i0:i].max() and e[i] < .05 * e.max() + .004]
    if q and e[i0:q[0]].max() < .6 * e.max(): i0 = q[0]
    b = a[max(0, i0 * H - 120):min(len(a), (i1 + 1) * H + 1200)].copy(); b[:120] *= np.linspace(0, 1, 120); b[-1100:] *= np.linspace(1, 0, 1100); b = np.append(b, np.zeros(1200)); sf.write(f"build/takes/{v['id']}.flac", b, sr); print(v['id'], round(len(b) / sr, 2), 's', v['say'])
