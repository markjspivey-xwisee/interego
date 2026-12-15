"""A tiny convolutional joint-embedding predictor on normalized RGB crops.

The shared valid convolution yields an 8 by 8 grid of eight channels. Fit
samples four sites without replacement per pair and takes corresponding
sites from both views. Every site has the same learned 8-to-8 affine
prediction head. Both encoder paths receive prediction and spread gradients.
No target labels, tracker outputs, masks or candidate locations are inputs.
"""
import numpy as np

SIDE=8
CHANNELS=8
WIDTH=SIDE*SIDE*CHANNELS
SITES=4
GAIN=1.6
BATCH=512
EPOCHS=16


def _windows(x):
    """View each 3×3×3 receptive field as three contiguous rows of nine."""
    a=np.ascontiguousarray(x,dtype='f')
    if a.ndim!=2 or a.shape[1]!=300:
        raise ValueError('Expected n rows of 10 by 10 by 3 RGB data')
    # Last reachable float in each row is 7*30 + 7*3 + 2*30 + 8 = 299.
    return np.lib.stride_tricks.as_strided(a,shape=(len(a),8,8,3,9),
              strides=tuple(a.itemsize*k for k in (300,30,3,30,1)),
              writeable=False)


def untrained(seed):
    """The same random initial encoder and predictor used at the start of fit."""
    rng=np.random.default_rng(seed)
    w=(rng.standard_normal((27,CHANNELS))*.8/np.sqrt(27)).astype('f')
    return dict(w=w,b=np.zeros(CHANNELS,'f'),p=.7*np.eye(CHANNELS,dtype='f'),
                c=np.zeros(CHANNELS,'f'),center=np.zeros(CHANNELS,'f'))


def _spread(z):
    """Per-view penalty evaluated across sampled sites and examples."""
    n,d=z.shape
    a=z-z.mean(0)
    cov=(a.T@a)/n
    sd=np.sqrt(np.diag(cov)+1.e-4)
    np.fill_diagonal(cov,0.)
    loss=5.*np.mean((sd-1.)**2)+.4*np.sum(cov**2)/d
    g=(10.*a*((sd-1.)/sd)+1.6*(a@cov))/(n*d)
    return loss,g


def _loss_grad(m,x,y):
    xy=np.concatenate((x,y))
    h=np.tanh(xy@m['w']+m['b'])
    a,b=np.split(GAIN*h,2)
    residual=a@m['p']+m['c']-b
    la,ga=_spread(a)
    lb,gb=_spread(b)
    value=np.mean(residual**2)+.5*(la+lb)
    dr=residual*(2./residual.size)
    dz=np.concatenate((dr@m['p'].T+.5*ga,-dr+.5*gb))
    dh=GAIN*dz*(1.-h*h)
    return value,dict(w=xy.T@dh,b=dh.sum(0),p=a.T@dr,c=dr.sum(0))


def fit(x,y,seed):
    """Learn from corresponding normalized RGB views and export numeric arrays."""
    if len(x)!=len(y) or len(x)<2:
        raise ValueError('Need matching view sets of at least two patches')
    m=untrained(seed)
    rng=np.random.default_rng([seed,193])
    ranks=rng.random((len(x),64),dtype='f')
    ix=np.argpartition(ranks,SITES-1,axis=1)[:,:SITES]
    site=(np.arange(len(x))[:,None],ix//8,ix%8)
    u,v=[_windows(a)[site].reshape(-1,27) for a in (x,y)]
    avg={k:np.zeros_like(a) for k,a in m.items() if k!='center'}
    var={k:np.zeros_like(a) for k,a in avg.items()}
    steps=max(1,round(len(u)/BATCH))
    it=0
    for epoch in range(EPOCHS):
        for rows in np.array_split(rng.permutation(len(u)),steps):
            _,g=_loss_grad(m,u[rows],v[rows])
            it+=1
            lr=.006*(.1+.9*np.cos(.5*np.pi*it/(EPOCHS*steps))**2)
            alpha=lr*np.sqrt(1.-.999**it)/(1.-.9**it)
            for k,a in g.items():
                avg[k]*=.9
                avg[k]+=.1*a
                var[k]*=.999
                var[k]+=.001*a*a
                m[k]-=alpha*avg[k]/(np.sqrt(var[k])+1.e-8)
    # Center in the same sampled coordinates as training, then transform
    # the intercept so that forecast uses these centered coordinates too.
    center=.5*GAIN*(np.tanh(u@m['w']+m['b']).mean(0)+np.tanh(v@m['w']+m['b']).mean(0))
    m['center']=center
    m['c']+=center@m['p']-center
    return m


def encode(model,x):
    """Return 512 unnormalized features per patch, ordered [row,column,channel]."""
    fields=_windows(x)
    a=fields.reshape(-1,27)@model['w']
    a+=model['b']
    np.tanh(a,out=a)
    a*=GAIN
    a-=model['center']
    return a.reshape(len(x),WIDTH)


def forecast(model,z):
    """Apply the same learned head at every site of a flattened embedding."""
    a=np.asarray(z,'f')
    if a.shape[-1]!=WIDTH:
        raise ValueError('Expected a flattened 8 by 8 by 8 latent grid')
    return (a.reshape(-1,CHANNELS)@model['p']+model['c']).reshape(a.shape)


def check():
    """Directional gradients, window layout and a held-out synthetic smoke test."""
    import time
    rng=np.random.default_rng(747)
    m={k:v.astype('d') for k,v in untrained(914).items()}
    x,y=rng.normal(size=(2,71,27))
    _,grads=_loss_grad(m,x,y)
    worst=0.
    for k in grads:
        w=m[k]
        for _ in range(4):
            d=rng.normal(size=w.shape)
            d/=np.linalg.norm(d)
            step=1.e-5
            plus=_loss_grad(dict(m,**{k:w+step*d}),x,y)[0]
            minus=_loss_grad(dict(m,**{k:w-step*d}),x,y)[0]
            worst=max(worst,abs((plus-minus)/(2.*step)-(grads[k]*d).sum()))
    assert worst<1.e-7,worst
    print('16 directional checks, max absolute error',worst)
    n=16512
    x=rng.standard_normal((n,10,10,3),dtype='f')
    x=(x+np.roll(x,1,1)+np.roll(x,1,2))/np.sqrt(np.float32(3.))
    y=.92*x+.23*rng.standard_normal(x.shape,dtype='f')
    x,y=x.reshape(n,300),y.reshape(n,300)
    explicit=np.array([x[:3].reshape(3,10,10,3)[:,r:r+3,c:c+3].reshape(3,27)
                       for r in range(8) for c in range(8)]).transpose(1,0,2)
    np.testing.assert_array_equal(explicit,_windows(x[:3]).reshape(3,64,27))
    start=time.perf_counter()
    m=fit(x[:16000],y[:16000],193)
    print('16k pairs fit seconds',round(time.perf_counter()-start,4))
    a,b=encode(m,x[16000:]),encode(m,y[16000:])
    assert a.shape==b.shape==(n-16000,WIDTH) and a.dtype==b.dtype==np.float32
    err=np.mean((forecast(m,a)-b)**2)
    base=np.mean(b*b)
    val=np.linalg.eigvalsh(np.cov(a.reshape(-1,CHANNELS).T))
    print('forecast MSE',err,'mean-zero baseline',base,'min channel eigenvalue',val.min())
    assert err<base and val.min()>.05
    for size in (1,27,81):
        start=time.perf_counter()
        for _ in range(200):
            encode(m,x[:size])
        print('encode batch',size,'microseconds',round((time.perf_counter()-start)*5000,1))


if __name__=='__main__':
    check()
