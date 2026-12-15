"""Unsupervised action geometry and clip-specific inference, with no scene API."""
import numpy as np


def sq(a):
    return np.sum(a*a,axis=-1)


def links(x,limit):
    # Match mutual nearest neighbors independently for each adjacent pair.
    p=x[:,:-1]
    q=x[:,1:]
    dist=sq(q[:,:,:,None]-p[:,:,None])
    dist=np.where(np.isfinite(dist),dist,np.inf)
    src=dist.argmin(-1)
    reverse=np.take_along_axis(dist.argmin(-2),src,axis=2)
    valid=(dist.min(-1)<limit**2)&(reverse==np.arange(x.shape[2]))
    delta=q-np.take_along_axis(p,src[...,None],axis=2)
    return np.where(valid[...,None],delta,0.),valid


def geometry(x,actions,bandwidth):
    """Classical scaling of median squared changes of summed visual flow."""
    k=int(actions.max())+1
    d=np.zeros((k,k))
    delta,ok=links(x,3.5*bandwidth)
    flow=delta.sum(2)
    accel=sq(np.diff(flow,axis=1))
    a,b=actions[:,:-1],actions[:,1:]
    for i in range(k):
        for j in range(i):
            use=((a==i)&(b==j))|((b==i)&(a==j))
            d[i,j]=d[j,i]=np.median(accel[use])
    h=np.eye(k)-np.ones((k,k))/k
    eigen,basis=np.linalg.eigh(-.5*h@d@h)
    code=basis[:,-2:]*np.sqrt(np.maximum(eigen[-2:],1e-7))
    unit=float(np.sqrt(sq(code).mean()))
    return dict(code=(code/unit).astype('f'),unit=np.float32(unit),
                distances=d,spectrum=eigen[::-1])


def calibrate(g,x,actions):
    """Robust similarity fit by consensus over local motion hypotheses.

    For every moving correspondence, estimate the complex gain that would
    explain it. Choose the handedness and gain supported by the most steps.
    The command basis is learned up to an arbitrary orthogonal transform.
    """
    unit=g['unit']
    n,t=actions.shape
    delta,ok=links(x,1.85*unit)
    # Up to three strongest displacements at each step vote. Zero votes
    # cannot represent a frame of reference.
    energy=sq(delta)
    index=np.argsort(-energy,axis=2)[:,:,:3]
    z=np.take_along_axis(delta,index[...,None],axis=2)
    z=(z[...,0]+1j*z[...,1])/unit
    proto=g['code'][:,0]+1j*g['code'][:,1]
    code=np.stack([proto,proto.conj()])
    u=code[:,actions].transpose(1,0,2)
    vote=z[:,None]/u[...,None]
    hypothesis=vote.reshape(n,2,-1)
    ok=(abs(hypothesis)>.48)&(abs(hypothesis)<1.5)
    dev=abs(hypothesis[:,:,:,None,None]-vote[:,:,None])
    similarity=1./(1.+(dev/.19)**2)
    support=similarity.max(4).sum(3)*ok
    win=support.reshape(n,-1).argmax(-1)
    i=np.arange(n)
    parity,ix=win//(3*t),win%(3*t)
    best=hypothesis[i,parity,ix]
    accepted=ok[i,parity,ix]
    v=vote[i,parity]
    for _ in range(3):
        deviation=abs(v-best[:,None,None])
        j=deviation.argmin(2)
        obs=np.take_along_axis(v,j[...,None],axis=2)[...,0]
        weight=1./(1.+(abs(obs-best[:,None])/.22)**4)
        best=(obs*weight).sum(1)/weight.sum(1).clip(1e-6)
    gain=np.where(accepted,best,0.)
    motion=gain[:,None]*code[parity]*unit
    return np.stack([motion.real,motion.imag],-1).astype('f'),accepted


def infer(g,x,actions):
    """Infer the controlled track and persistent locations before any goal."""
    n,t=actions.shape
    j=np.arange(n)
    vec,valid=calibrate(g,x,actions)
    moves=vec[j[:,None],actions]
    # Dynamic programming over all possible associations, with a bounded
    # penalty for occlusion or mismatches. Positive evidence requires motion.
    unit=g['unit']
    present=np.isfinite(x[...,0])
    evidence=np.where(present[:,0],0.,-100.)
    for k in range(t):
        delta=(x[:,k+1,:,None]-x[:,k,None])/unit
        mismatch=sq(delta-moves[:,k,None,None]/unit)
        score=1.6/(1.+mismatch/.10)-.55-.15*np.minimum(6,mismatch)
        score=np.where(np.isfinite(score),score,-100.)
        evidence=np.maximum((score+evidence[:,None]).max(2),evidence.max(1)[:,None]-1.8)
        evidence=np.where(present[:,k+1],evidence,-100.)
    last=x[:,-1]
    # An unchanging feature must be close to a detection in most frames.
    e=sq(last[:,None,:,None]-x[:,:,None])
    stay=(e<(.29*unit)**2).any(3).mean(1)
    sel=(evidence-2.*stay).argmax(1)
    actor=last[j,sel]
    tracked=np.isfinite(actor[:,0])&valid
    stable=(stay>=.74)&(np.arange(last.shape[1])!=sel[:,None])
    b=np.where(stable[...,None],last,np.nan)
    return dict(actor=actor,sel=sel,motion=vec,valid=tracked,static=b)


def follow(g,s,frames,actions):
    """Track next observations for training. No access to the simulator.

    Follow locally continuous detections after excluding persistent ones.
    Matching uses current location, not predicted destination, so blocked
    steps can provide targets that disagree with the action-only predictor.
    """
    n,t=actions.shape
    p=s['actor'].copy()
    b=s['static']
    unit=g['unit']
    j=np.arange(n)
    good=s['valid'].copy()
    rows=[]
    for k in range(t):
        pts=frames[:,k]
        v=s['motion'][j,actions[:,k]]
        fixed=(sq(pts[:,:,None]-b[:,None])<(.55*unit)**2).any(2)
        dist=sq(pts-p[:,None])
        cost=np.where(~fixed&np.isfinite(dist),dist,np.inf)
        pos=cost.argmin(1)
        q=pts[j,pos]
        good &= cost[j,pos]<(1.65*unit)**2
        rows.append((p[good],v[good],b[good],q[good]))
        p=q
    return tuple(np.concatenate(chunk) for chunk in zip(*rows))


def target(g,s,slots):
    # The goal changes one location. Match it against all non-actor locations
    # in the last observation, ignoring the already selected actor.
    start,goal=slots
    ignore=np.arange(start.shape[1])==s['sel'][:,None]
    d=sq(goal[:,:,None]-start[:,None])
    cost=np.where(np.isfinite(d)&~ignore[:,None],d,np.inf).min(-1)
    cost=np.where(np.isfinite(goal[...,0]),cost,-1.)
    return goal[np.arange(len(goal)),cost.argmax(1)]
