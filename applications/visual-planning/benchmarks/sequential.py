"""Paired smoke test of cross-episode memory in the visual planner.

Run from this folder with python sequential.py [path-to-src].
No credentials, network, user data, database, images, or remote state.
"""
from pathlib import Path
import hashlib
import json
import statistics
import sys


HERE=Path(__file__).resolve().parent
APP=(Path(sys.argv[1]) if len(sys.argv)>1 else HERE.parent/'src').resolve()
sys.path.insert(0,str(APP))
import engine
import memory
import world

FIRST=81000
N=64
TOL=1e-5


def avg(vals):
    return round(statistics.fmean(vals),9) if vals else None


def summarize(pairs):
    both=[(a,b) for a,b in pairs if a['status']==b['status']=='completed']
    diffs=[a['metrics']['final_distance']-b['metrics']['final_distance'] for a,b in both]
    def by_arm(i):
        trials=[p[i] for p in pairs]
        scores=[p[i]['metrics'] for p in both]
        return dict(abstained=sum(t['status']=='abstained' for t in trials),
                    used_history=sum(t['memory_used'] for t in trials),
                    start=avg([s['initial_distance'] for s in scores]),
                    final=avg([s['final_distance'] for s in scores]),
                    excess=avg([s['excess'] for s in scores]),
                    optimal=sum(s['optimal'] for s in scores))
    up=sum(d>TOL for d in diffs)
    down=sum(d<-TOL for d in diffs)
    return dict(pairs=len(pairs),both_completed=len(both),
                status_disagreements=sum(a['status']!=b['status'] for a,b in pairs),
                actions_changed=sum(a['commands']!=b['commands'] for a,b in both),
                reset=by_arm(0),history=by_arm(1),
                history_better=up,history_worse=down,ties=len(both)-up-down,
                mean_distance_reduction=avg(diffs),
                max_distance_reduction=round(max([0.]+diffs),9) if diffs else None,
                max_distance_increase=round(max([0.]+[-d for d in diffs]),9) if diffs else None)


def fingerprint():
    files=['engine.py','memory.py','world.py']
    paths=[APP/name for name in files]
    vendor=APP/'vendor'/'discovery'
    paths+=[vendor/(name+'.py') for name in ('vision','dynamics','world','identify')]
    paths+=[vendor/'runs'/'601'/(name+'.npz') for name in ('vision','geometry','full','blind')]
    return {p.relative_to(APP).as_posix():hashlib.sha256(p.read_bytes()).hexdigest()
            for p in paths}


def run():
    files=fingerprint()
    state=memory.empty()
    rows=[]
    for seed in range(FIRST,FIRST+N):
        for variant in world.VARIANTS:
            task=dict(kind='plan',goal='Reach the target',seed=seed,variant=variant,
                      horizon=6,probe_budget=4)
            reset=engine.execute(task,memory.empty(),frames=False)
            history=engine.execute(task,state,frames=False)
            assert reset['variant']==history['variant']==variant and not reset['memory_used']
            assert reset['history']==history['history']
            assert reset.get('actor')==history.get('actor')
            assert reset.get('goal_xy')==history.get('goal_xy')
            assert reset['metrics']['probes']==history['metrics']['probes']
            if reset['status']==history['status']=='completed':
                assert reset['metrics']['initial_distance']==history['metrics']['initial_distance']
                assert reset['metrics']['optimal_distance']==history['metrics']['optimal_distance']
            rows.append((reset,history))
            # Only the history arm updates, only after the pair has finished.
            state=memory.project(state,memory.event_for(history))
        if (seed-FIRST+1)%16==0:print('Pairs',len(rows),flush=True)
    assert state['count']==N*len(world.VARIANTS)
    end=fingerprint()
    report=dict(protocol="Fixed ascending seeds. Each seed runs all six scenarios. "
                 "Both arms replan from observed images after each action. Reset starts "
                 "each trial empty. History applies memory.project(memory.event_for(run)) "
                 "after each trial to a fresh, isolated in-memory state. Only previous "
                 "same-scenario observation residuals affect risk. No human labels, "
                 "language model or live service. Distances in simulator world units on "
                 "joint completions only. Counts of abstention include all attempts. "
                 "Lower final distance is better. Ties within 1e-5. Shared starts "
                 "across variants and history dependence preclude IID inference.",
                seeds=[FIRST,FIRST+N-1],horizon=6,probe_budget=4,
                overall=summarize(rows),
                scenarios={v:summarize([p for p in rows if p[0]['variant']==v]) for v in world.VARIANTS},
                learned=state['cases'],source_sha256=files,
                modified_files_during_run=[k for k in files if files[k]!=end[k]])
    print(report['overall'])
    (HERE/'sequential.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n',encoding='utf8')


if __name__=='__main__': run()
