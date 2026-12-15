"""Joint prediction in anchored slot coordinates, trained without simulator data.

z = E_theta(x), f(z,v,context) predicts E_theta(y). The same encoder is
updated on *both* sides of the prediction. This is a small object-space
model, not an end-to-end pixel encoder. An identity skip and bounded quadratic
B-spline coefficients keep each axis strictly monotone. The pair branch
sums learned vector messages with shared weights and no object ordering.
"""
import numpy as np

F=np.float32
STEP=.75                     # spacing in units of typical observed motion
LIMIT=.09                    # anchor on encoder offsets in the same units


def _basis(m,x):
    """Three nonzero quadratic B-spline coefficients at each x."""
    t=np.clip((x.ravel()-m['origin'])/STEP,0,len(m['enc'])-2.001)
    i=t.astype(np.int32)
    u=t-i.astype(F)
    return i,u


def _at(w,basis):
    i,u=basis
    return w[i]*(.5*(1-u)**2)+w[i+1]*(.5+u-u*u)+w[i+2]*(.5*u*u)


def _d_at(w,basis):
    i,u=basis
    return ((w[i+1]-w[i])*(1-u)+(w[i+2]-w[i+1])*u)/STEP


def _grad(m,basis,g):
    i,u=basis
    n=len(m['enc'])
    return (np.bincount(i,g*(.5*(1-u)**2),n)
           +np.bincount(i+1,g*(.5+u-u*u),n)
           +np.bincount(i+2,g*(.5*u*u),n)).astype(F)


def _edges(m,p,v,b):
    """Action-aligned pair features and equivariant output directions.

    Encode changes of range and orientation, plus a soft radial dictionary.
    Its coverage comes from observed neighbor distances, with no interaction
    distance or object count supplied. Work in local estimated motion units.
    """
    i,j=np.nonzero(np.isfinite(b).all(-1))
    length=np.linalg.norm(v,axis=1).clip(.35*m['scale'])
    direction=v/length[:,None]
    now=(b[i,j]-p[i])/length[i,None]
    a=direction[i]
    fwd=now-a
    r0=np.linalg.norm(now,axis=1).clip(.001)
    r1=np.linalg.norm(fwd,axis=1).clip(.001)
    if 'centers' not in m:
        nearest=np.full(len(p),np.inf,F)
        np.minimum.at(nearest,i,r1)
        good=nearest[np.isfinite(nearest)]
        typical=np.median(good) if len(good) else 1.
        m['centers']=np.linspace(0,max(typical,1.),10,dtype=F)
    c=m['centers']
    spread=np.maximum(c[-1]*.5,1.)
    weight=(length[i]/m['scale'])*np.exp(-.5*(r1/spread)**2)
    radial=fwd/r1[:,None]
    rb=np.exp(-.5*((r1[:,None]-c)/np.maximum(c[1],.5))**2)
    x=np.column_stack((rb,r0-r1,(a*radial).sum(1),
                       (a*now).sum(1)/r0,np.ones(len(i),F))).astype(F)
    return i,x,a*weight[:,None],radial*weight[:,None]


def _messages(m,e,n,first=0):
    i,x,u,w=e
    h=np.tanh(x@m['in'])
    coef=h@m['out']
    msg=u*coef[:,:1]+w*coef[:,1:]
    v=np.stack([np.bincount(i-first,a,n) for a in msg.T],axis=1).astype(F)
    return v,h


def _batch(m,p,v,y,e,first,joint):
    """Gradient of a robust latent prediction error on observed transitions."""
    a=v.ravel()
    bx,by=_basis(m,p),_basis(m,y)
    forward=p.ravel()+_at(m['enc'],bx)+a
    target=y.ravel()+_at(m['enc'],by)
    bf=_basis(m,forward)
    pred=forward+_at(m['bias'],bf)+a*_at(m['gain'],bf)
    if e is not None:
        msg,h=_messages(m,e,len(p),first)
        pred+=msg.ravel()
    residual=pred-target
    # Pseudo-Huber gradient limits the effect of track swaps.
    g=residual/np.sqrt(1+(residual/.30)**2)/len(p)
    grads=dict(bias=_grad(m,bf,g),gain=_grad(m,bf,g*a))
    if joint:
        jac=1+_d_at(m['bias'],bf)+a*_d_at(m['gain'],bf)
        grads['enc']=_grad(m,bx,g*jac)-_grad(m,by,g)+.001*m['enc']
    if e is not None:
        i,x,u,w=e
        gm=g.reshape(-1,2)[i-first]
        gc=np.column_stack(((u*gm).sum(1),(w*gm).sum(1)))
        grads['out']=h.T@gc
        grads['in']=x.T@((gc@m['out'].T)*(1-h*h))
    return grads


def fit(p,v,b,y,seed,relations=True,joint=True,epochs=55):
    """Inputs are p=current xy, v=estimated free step, b=static slots, y=next xy.

    Setting relations=False removes the pair pathway. Setting joint=False
    freezes E at the identity and leaves the predictor trainable.
    """
    p,v,b,y=[np.asarray(a,F) for a in (p,v,b,y)]
    rng=np.random.default_rng(seed)
    valid=np.isfinite(np.column_stack((p,v,y))).all(1)
    ix=rng.permutation(np.flatnonzero(valid))
    p,v,b,y=p[ix],v[ix],b[ix],y[ix]
    if not len(p):
        raise ValueError('Need finite observations')
    scale=np.array(max(np.median(np.linalg.norm(v,axis=1)),1.e-4),F)
    m=dict(scale=scale)
    e=None
    if relations:
        e=_edges(m,p,v,b)
        offsets=np.searchsorted(e[0],np.arange(len(p)+1))
        m['in']=rng.normal(0,.4,(e[1].shape[1],16)).astype(F)
        m['out']=np.zeros((16,2),F)
    p,v,y=p/scale,v/scale,y/scale
    lo,hi=np.quantile(p,[.001,.999])
    m['origin']=np.array(lo-4,F)
    knots=int(np.ceil((hi-lo+8.)/STEP))+4
    for k in ('enc','bias','gain'):
        m[k]=np.zeros(knots,F)
    avg,var={},{}
    it=0
    for epoch in range(epochs):
        lr=.008*(.10+.90*np.cos(.5*np.pi*epoch/epochs)**2)
        for start in rng.permutation(np.arange(0,len(p),384)):
            end=min(start+384,len(p))
            sub=None if e is None else tuple(a[offsets[start]:offsets[end]] for a in e)
            grads=_batch(m,p[start:end],v[start:end],y[start:end],sub,start,joint)
            it+=1
            step=lr*np.sqrt(1-.999**it)/(1-.9**it)
            for k,g in grads.items():
                avg[k]=.9*avg.get(k,0.)+.1*g
                var[k]=.999*var.get(k,0.)+.001*g*g
                m[k]-=step*avg[k]/(np.sqrt(var[k])+1.e-7)
            np.clip(m['enc'],-LIMIT,LIMIT,out=m['enc'])
    return m


def predict(m,p,v,b):
    """Predict next xy from current slots and an inferred action vector."""
    p,v,b=[np.asarray(a,F) for a in (p,v,b)]
    if len(p)>32768:
        return np.concatenate([predict(m,p[i:i+32768],v[i:i+32768],b[i:i+32768])
                               for i in range(0,len(p),32768)])
    x=p.ravel()/m['scale']
    a=v.ravel()/m['scale']
    z=x+_at(m['enc'],_basis(m,x))+a
    bf=_basis(m,z)
    pred=z+_at(m['bias'],bf)+a*_at(m['gain'],bf)
    if 'in' in m:
        pred+=_messages(m,_edges(m,p,v,b),len(p))[0].ravel()
    # E is identity plus a contraction (2*LIMIT/STEP). Five inverse iterations
    # have worst-case error <= LIMIT*(2*LIMIT/STEP)**5 in normalized units.
    x=pred
    for _ in range(5):
        x=pred-_at(m['enc'],_basis(m,x))
    return x.reshape(-1,2)*m['scale']
