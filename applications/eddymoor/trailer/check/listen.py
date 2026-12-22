"""What a speech recogniser hears in the finished mix: if it catches every line, so will people."""
import numpy as np, soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import resample_poly
a, sr = sf.read('build/audio/mix.wav'); x = resample_poly(a.mean(1), 1, 3).astype(np.float32); m = WhisperModel('build/whisper', device='cpu', compute_type='int8', cpu_threads=1)
for a0, a1 in ((0, 14), (18, 30.2), (30, 39), (41, 50.5), (53.5, 60), (60, 69), (75, 83), (96, 101)):
    print(a0, a1, '|', ' '.join(s.text.strip() for s in m.transcribe(x[int(a0 * 16000):int(a1 * 16000)], beam_size=5, language='en')[0]), flush=True)
