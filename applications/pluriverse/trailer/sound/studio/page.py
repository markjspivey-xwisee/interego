"""Sounds of the page itself (made by page_sounds.mjs out of web/sound.ts)."""
import os, functools, subprocess
from dsp import *
from config import *
@functools.lru_cache(None)
def quote(name, trim=True):
    """quote('vouch-3'), quote('bell'), quote('step-wood'), quote('air-wind') ..."""
    x = np.fromfile(f'{HOME}/lib/page/{name}.f32', np.float32).reshape(-1, 2).copy()
    if trim and not name.startswith('air'): x = x[int(.01 * SR):]; e = np.where(np.abs(x).max(1) > 1e-4)[0]; x = x[:e[-1] + 480]; x[-480:] *= np.linspace(1, 0, 480)[:, None]
    return x
if __name__ == '__main__':
    for f in sorted(os.listdir(HOME + '/lib/page')): x = quote(f[:-4]); print(f"{f[:-4]:12s} {len(x)/SR:5.2f} s peak {to_db(abs(x).max()):6.1f} dB  {lufs(np.pad(x,((0,max(0,SR-len(x))),(0,0)))):6.1f} LUFS")
