"""Bounded task execution for a language host. No device or shell actions."""
import os
for _k in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[_k]='1'
from datetime import datetime,timezone
from pathlib import Path
from uuid import uuid4
import re
import numpy as np
from memory import GRAPH,Store,pack
import world
import perception


def number(a,k,default,lo,hi):
    v=a.get(k,default)
    if type(v) is not int or not lo<=v<=hi:raise ValueError(f'{k} must be {lo} to {hi}')
    return v


def compile_task(a):
    if not isinstance(a,dict) or set(a)-{'goal','variant','kind','seed','horizon','probe_budget'}:
        raise ValueError('Unknown goal input')
    text=a.get('goal')
    if not isinstance(text,str) or not 1<=len(text.strip())<=400:
        raise ValueError('Enter a goal of up to 400 characters')
    g=text.strip().lower()
    kind=a.get('kind','auto')
    if kind=='auto':
        if re.search(r'\b(track|follow|center|camera|keep in view|steer)\b',g):kind='track'
        elif re.search(r'\b(plan|target|navigate|move|reach|avoid|route|goal|probe|explore|obstacles?|twin|clutter|mirror)\b',g):kind='plan'
        else:raise ValueError('Choose a simulation plan or a virtual camera tracking goal')
    if kind not in ('plan','track'):raise ValueError('Unknown visual task')
    variant=a.get('variant','base')
    if variant not in world.VARIANTS:raise ValueError('Unsupported scenario')
    if variant=='base':
        for key,expr in [('mirror',r'mirror|inseparable'),('ambiguous',r'ambiguous|probe|resolve'),
                         ('clutter',r'clutter|crowded'),('twin',r'twin'),('shape',r'diamond')]:
            if re.search(expr,g):variant=key;break
    h=number(a,'horizon',3 if kind=='track' else 6,1,6)
    probes=number(a,'probe_budget',4,0,4)
    if 'without probing' in g or 'no probes' in g:probes=0
    return dict(goal=text.strip(),kind=kind,variant=variant,horizon=h,
                seed=number(a,'seed',11 if kind=='track' else 17,0,2147483647),probe_budget=probes)


def execute(a,prior=None,host=False,frames=True,inputs=None):
    spec=compile_task(a)
    scene=spec['variant'] if spec['kind']=='plan' else 'track'
    case=(prior or {}).get('cases',{}).get(scene,{})
    used=bool(case.get('samples',0)) if scene!='track' else bool(case.get('rejected'))
    base=dict(id=uuid4().hex,time=datetime.now(timezone.utc).isoformat(timespec='seconds'),
              language='LLM host' if host else 'Local commands',verified=False,
              feedback=None,memory_used=used,**spec)
    if spec['kind']=='track':
        synthetic=inputs is None
        if synthetic:
            images,box,labels=perception.demo(seed=spec['seed'],steps=24,return_truth=True)
        else:
            images,box=inputs
        policy='protected' if case.get('rejected') else 'hybrid'
        r=perception.run(images,box,horizon=spec['horizon'],policy=policy)
        m=r['summary']
        trace=r['trace']
        preview=[perception.snapshot(images[t['frame']],t) for t in trace] if frames and synthetic else []
        if synthetic:
            truth=np.asarray(labels,dtype=float)
            tracked=np.array([t['box'] for t in trace])
            center=truth[:,:2]+truth[:,2:]/2
            error=np.linalg.norm(tracked[:,:2]+tracked[:,2:]/2-center,axis=1)
            camera=np.array([t['camera'] for t in trace])
            m['demo_mean_error_px']=round(float(np.mean(error)),6)
            m['demo_centered_fraction']=float((np.abs(center[1:]-camera[1:])<=truth[0,2:]/2).all(1).mean())
            m['demo_fixed_centered_fraction']=float((np.abs(center[1:]-camera[0])<=truth[0,2:]/2).all(1).mean())
        summary=f"Processed {m['frames']} frames. {m['uncertain_frames']} uncertain, {m['lost_frames']} lost."
        if not synthetic:summary+=' Camera centering is an estimate.'
        base.update(summary=summary,metrics=m,steps=trace,frames=preview,goal_frame=None,
                    status='abstained' if m['lost_frames'] else 'completed',
                    retention=r['retention'],reason='The camera moves only inside the recorded image sequence.',
                    source='demo' if synthetic else 'local input')
    else:
        if inputs is not None:raise ValueError('Provide a tracking task for recorded frames')
        result=world.solve(seed=spec['seed'],variant=scene,horizon=spec['horizon'],
                           probe_budget=spec['probe_budget'],memory=case,frames=frames)
        result['goal_xy']=result.pop('goal',None)
        base.update(result)
        m=base['metrics']
        if base['status']=='completed':
            base['summary']=(f"Distance fell from {m['initial_distance']:.2f} to {m['final_distance']:.2f}."
                if m['initial_distance']>m['final_distance'] else
                f"Distance changed from {m['initial_distance']:.2f} to {m['final_distance']:.2f}.")
            base['summary']+=f" Best possible in {spec['horizon']} moves was {m['optimal_distance']:.2f}."
        else:base['summary']=f"Stopped after {m['probes']} probes and {m['actions']} goal moves. {base['reason']}."
    pack(base)
    return base


def compact(r):
    keys=('id','time','status','kind','variant','seed','horizon','probe_budget','reason',
          'metrics','retention','summary','memory_used','verified','feedback','language','source')
    return {**{k:r.get(k) for k in keys if k in r},
            'decisions':[{k:s[k] for k in ('action','reason','residual','confidence','next_action','state','alternatives')
                            if k in s} for s in r['steps'][:12]]}


class Application:
    def __init__(self,path,connected=False):
        self.store=Store(path)
        self.connected=connected

    def sync(self,read_only=False):
        if self.connected:
            from transport import Relay
            with Relay() as relay:self.store.sync(relay,read_only=read_only)

    def status(self):
        owner,cid,v,n=self.store.snapshot()
        return dict(mode='connected' if self.connected else 'host' if owner else 'local',
            verified=bool(cid) and n==0,checkpoint_verified=bool(cid),encrypted=bool(cid),revision=v['revision'],pending=n,
            graph=GRAPH,language='Local commands',episodes=v['count'],
            learned_scenarios={k:c['samples'] for k,c in v['cases'].items()})

    def run(self,args,host=False,inputs=None,language=None):
        self.sync()
        _,_,prior,_=self.store.snapshot()
        run=execute(args,prior,host=host,frames=inputs is None,inputs=inputs)
        if language:run['language']=language
        self.store.record(run)
        self.sync()
        return next(r for r in self.store.history(32) if r['id']==run['id'])

    def invoke(self,req):
        if not isinstance(req,dict) or set(req)-{'tool','arguments'}:raise ValueError('Invalid request')
        tool=req.get('tool')
        args=req.get('arguments',{})
        if not isinstance(args,dict):raise ValueError('Arguments must be an object')
        if tool=='visual_run':
            return dict(episode=compact(self.run(args,host=True)),memory=self.status())
        if tool=='visual_feedback':
            if set(args)!={'id','rating'} or not re.fullmatch(r'[a-f0-9]{32}',args['id']):raise ValueError('Invalid feedback')
            self.sync()
            self.store.feedback(args['id'],args['rating'])
            self.sync()
            return self.status()
        if tool=='visual_status' and not args:
            self.sync(read_only=True)
            return dict(memory=self.status(),recent=self.store.snapshot()[2]['episodes'][:6])
        raise ValueError('Unsupported visual tool')
