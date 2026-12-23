"""python make.py: plays the score, mixes it, writes score.wav, the seven stems (a family each), every part by itself, and what is needed to check them."""
import sys, time, os, json, shutil
import score as S, levels as V, marks
from desk import *
def build(only=None, log=True):
    for f in S.SCENES:
        if only and f.__name__ not in only: continue
        t = time.time(); S.seat(f.__name__); S.m.lift = V.LIFT.get(f.__name__, {}); S.m.off = S.OFF.get(f.__name__, 0); f(); S.m.off = 0; log and print(f'{f.__name__:8s} {time.time() - t:6.1f} s', flush=True)
    m = S.m; m.trim = V.TRIM; m.auto = V.AUTO; m.gates.sort(); return m
if __name__ == '__main__':
    print('marks:', ' '.join(f'{a} {v}' for a, (v, _) in marks.WHY.items()), '| steps from', ' '.join(sorted({q['file'].split('/')[0] for q in marks.F.values()})))
    t = time.time(); m = build(); mix, fam, wet, info = m.render(V.TARGET, V.CEILING, rides=V.RIDES); print(f'mixed at {time.time() - t:.0f} s; gain {info["gain"]:.1f}, glue at most {info["glue"].min():.1f} dB, limiter at most {info["limit"].min():.1f} dB, working {float((info["limit"] < -.5).mean()) * 100:.2f} % of the time')
    g = info['limit'][:len(mix) // 2000 * 2000].reshape(-1, 2000).min(1); print('limiter by frame, where it takes more than 1.5 dB:', [(int(i), round(float(g[i]), 1)) for i in np.flatnonzero(g < -1.5)])
    save(HERE + '/score.wav', mix.astype(np.float64)); d = HERE + '/stems'; shutil.rmtree(d, True); os.makedirs(d + '/parts')
    for k, y in fam.items(): save(f'{d}/{k}.wav', y)
    for k, y in wet.items(): save(f'{d}/parts/{SEAT[k][0]}-{k}.wav', y)
    json.dump(dict(score=m.score, cues=sorted(m.cues), family={k: SEAT[k][0] for k in wet}, gates=[(a * 24, b * 24) for a, b, *_ in m.gates], glue=float(info['glue'].min()), limiter=float(info['limit'].min()), limiter_time=float((info['limit'] < -.5).mean())), open(HERE + '/work/score.json', 'w')); print(f'{time.time() - t:.0f} s')
