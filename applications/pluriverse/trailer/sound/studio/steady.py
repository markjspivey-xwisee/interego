"""The stretch a note is held on must be level. Where a recording swells or dies inside it by more than 5 dB, the stretch is cut to the longest part that does not."""
import json,glob,os
from dsp import *
from config import *
bad=tot=0
for p in sorted(glob.glob(HOME+'/lib/cat/*.json')):
    n=os.path.basename(p)[:-5]
    if n in('choir','metal','crotales','thai','glock','harp','tubular','timpani') or n.endswith(('spic','pizz')): continue
    Q=json.load(open(p)); c=[]
    for q in Q:
        if 'hold' not in q: continue
        x=np.load(q['file'],mmap_mode='r'); a,b=q.get('hold0',q['hold']); q['hold0']=[a,b]; h=4800; y=np.asarray(x[a:b],np.float64); y=y.reshape(len(y),-1); k=len(y)//h; tot+=1
        if k<4: continue
        e=to_db(np.sqrt((y[:k*h]**2).reshape(k,-1).mean(1))+1e-9); e=np.convolve(np.pad(e,2,mode='edge'),np.ones(5)/5,'valid'); best=(0,0); i=0
        for i in range(k):
            lo=hi=e[i]; j=i
            while j<k and max(hi,e[j])-min(lo,e[j])<=5: lo,hi=min(lo,e[j]),max(hi,e[j]); j+=1
            if j-i>best[1]-best[0]: best=(i,j)
        z=np.asarray(x[a:],np.float64).reshape(len(x)-a,-1); m=len(z)//2400; ez=to_db(np.sqrt((z[:m*2400]**2).reshape(m,-1).mean(1))+1e-9); md=np.median(e[best[0]:best[1]]); j=(best[1]*2)
        while j<m and ez[j]>md-5: j+=1
        q['rel']=int(a+max(best[1]*2,j-1)*2400)
        r=e.max()-e.min(); q['hold']=[int(a+best[0]*h),int(a+best[1]*h)] if r>5 else [a,b]
        if r>5: bad+=1; c.append((q['tag'],round(float(r),1),round((b-a)/SR,1),round((best[1]-best[0])*h/SR,1)))
    json.dump(Q,open(p,'w'))
    if c: print(f'{n:12s} {len(c):3d} of {len(Q)} swell or die; range dB, seconds held before and after:',c[:4])
print(bad,'of',tot)
