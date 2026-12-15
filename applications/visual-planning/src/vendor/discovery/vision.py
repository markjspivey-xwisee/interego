"""Learn a shared appearance atom and sparse locations from grayscale clips.

The representation prior is a convolutional dictionary with repeated compact
features. There is no supplied mask, segmentation label, count, color, camera
model or object radius. All learned quantities are frozen after fitting.
"""
import numpy as np

CAP=12  # storage bound on responses, not an expected count


def contrast(im):
    # Align contrast polarity per frame. A sparse bright or dark component is
    # possible. No inference-time reference image or goal is needed.
    f=im.reshape(len(im),-1).astype('f')
    m=np.median(f,axis=1,keepdims=True)
    f-=m
    k=max(4,f.shape[1]//140)
    v=np.partition(f,[k,f.shape[1]-k],axis=1)
    lo=v[:,:k].mean(1)
    hi=v[:,-k:].mean(1)
    signed=np.where(-lo>hi,lo,hi)
    return (f/np.where(abs(signed)>.01,signed,1.)[:,None]).reshape(im.shape)


def learn(frames):
    """Contrast mixture, then patch consensus centered on temporal activity."""
    s=frames.shape[-1]
    pair=contrast(frames[:1024,:2].reshape(-1,s,s)).reshape(-1,2,s,s)
    a=pair[:,0]
    vals=a.ravel()[::5].copy()
    # One-dimensional two-means fitted to unsigned-class-aligned intensities.
    lo,hi=np.quantile(vals,[.5,.99])
    for _ in range(12):
        use=vals>(lo+hi)*.5
        lo,hi=vals[~use].mean(),vals[use].mean()
    cut=np.float32(.5*(lo+hi))
    act=(a-pair[:,1]).clip(0)*a.clip(0)
    where=act.reshape(len(act),-1).argmax(1)
    r=s//8
    yy,xx=np.mgrid[-r:r+1,-r:r+1]
    i=np.arange(len(a))[:,None,None]
    x,y=where%s,where//s
    for _ in range(3):
        ax=x[:,None,None]+xx
        ay=y[:,None,None]+yy
        patch=a[i,ay.clip(0,s-1),ax.clip(0,s-1)]
        mask=np.maximum(0,patch-.6*cut)*np.exp(-(xx**2+yy**2)/float(r*r))
        mass=mask.sum((1,2))+1.e-6
        x=x+np.rint((mask*xx).sum((1,2))/mass).astype(int)
        y=y+np.rint((mask*yy).sum((1,2))/mass).astype(int)
    # Robust shared prototype. Suppress nonrecurring features and estimate
    # the spatial bandwidth from the learned profile.
    atom=np.median(patch,axis=0).astype('f')
    atom=np.maximum(atom-lo,0)
    width=np.sqrt((atom*(xx**2+yy**2)).sum()/(2*atom.sum()))
    kernel=atom**2
    kernel/=kernel.sum()
    return dict(cut=cut,atom=atom,kernel=kernel,bandwidth=np.float32(width),low=lo)


def smooth(x,k):
    n,h,w=x.shape
    r=len(k)//2
    size=(h+2*r,w+2*r)
    f=np.fft.rfft2(x,s=size,axes=(1,2))
    K=np.fft.rfft2(k[::-1,::-1],s=size,axes=(0,1))
    return np.fft.irfft2(f*K,s=size,axes=(1,2))[:,r:r+h,r:r+w].astype('f')


def decode_batch(p,images):
    n,h,w=images.shape
    x=contrast(images)
    z=np.maximum(x-p['low'],0)
    response=smooth(z,p['kernel'])
    padded=np.pad(response,[(0,0),(1,1),(1,1)],constant_values=-1)
    peak=response>.85*(p['cut']-p['low'])
    for j in range(3):
        for i in range(3):
            if (j,i)!=(1,1):
                other=padded[:,j:j+h,i:i+w]
                peak &= (response>other if (j,i)<(1,1) else response>=other)
    # Keep the strongest local responses up to the storage cap.
    score=np.where(peak,response,-1.).reshape(n,-1)
    idx=np.argpartition(-score,CAP,axis=1)[:,:CAP]
    ii=np.arange(n)[:,None]
    idx=idx[ii,np.argsort(-score[ii,idx],axis=1)]
    ok=score[ii,idx]>0
    b,s=np.nonzero(ok)
    ind=idx[b,s]
    cx=ind%w
    cy=ind//w
    # Refine coordinates using positive contrast inside the template footprint.
    r=min(len(p['atom'])//2,int(np.ceil(2.4*p['bandwidth'])))
    off=np.arange(-r,r+1)
    y=cy[:,None,None]+off[None,:,None]
    xj=cx[:,None,None]+off[None,None,:]
    px=z[b[:,None,None],y.clip(0,h-1),xj.clip(0,w-1)]
    weights=np.maximum(px-.4*(p['cut']-p['low']),0)
    weights*=((xj>=0)&(y>=0)&(xj<w)&(y<h))
    xhat,yhat=cx.astype('f'),cy.astype('f')
    for _ in range(3):
        d2=(xj-xhat[:,None,None])**2+(y-yhat[:,None,None])**2
        wt=weights*np.maximum(0,1.-d2/(2.55*p['bandwidth'])**2)
        mass=wt.sum((1,2)).clip(1.e-6)
        xhat=(wt*xj).sum((1,2))/mass
        yhat=(wt*y).sum((1,2))/mass
    loc=np.full((n,CAP,2),np.nan,'f')
    loc[b,s,0]=xhat
    loc[b,s,1]=yhat
    return loc


def decode(p,frames):
    x=frames.reshape(-1,*frames.shape[-2:])
    out=[decode_batch(p,x[i:i+256]) for i in range(0,len(x),256)]
    return np.concatenate(out).reshape(*frames.shape[:-2],CAP,2)
