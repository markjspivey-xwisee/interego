"""Every take is re-sung at its own pitch and compared with the recording: is it still one clear note? The ones that are not are struck from the list."""
from choir import *
from choir import _sing, _KERNEL, _T, _P
Q=json.load(open(CAT+'.json')); 
def clear(x,f0):
    P=SR/f0; n=int(P*5); r=[]; lag=np.arange(int(P*.96),int(P*1.04)+2)
    for i in range(0,len(x)-3*n,SR//12):
        a=x[i:i+n]; e=(a*a).sum(); r.append(max((a*x[i+k:i+k+n]).sum()/np.sqrt(e*(x[i+k:i+k+n]**2).sum()+1e-15) for k in lag))
    return np.array(r) if r else np.array([0.])
bad=0
for q in Q:
    x,M=np.load(f"{CAT}/{q['k']:03d}.npy"),np.load(f"{CAT}/{q['k']:03d}m.npy"); a,b=q['hold']; f0=440*2**((q['midi']-69)/12); n=int(1.6*SR); sm=np.arange(1,int(n/SR*f0))*SR/f0; i0=np.searchsorted(M,a); am=np.minimum(i0+np.arange(len(sm)),len(M)-2).astype(np.int64); y=_sing(x,M,sm,am,0.,0.,n,_KERNEL,_T,_P); c=clear(y[4800:-4800],f0); o=clear(x[a:a+n],f0)
    q['clear']=round(float(np.percentile(c,10)),4); q['was']=round(float(np.percentile(o,10)),4); q['bad']=bool(q['clear']<.985 or q['rough']>2.5)
g=[q for q in Q if not q['bad']]; print(len(g),'kept of',len(Q)); print('struck by singer:',{w:sum(q['bad'] for q in Q if q['who']==w) for w in sorted({q['who'] for q in Q})}); print('clearness percentiles kept',np.percentile([q['clear'] for q in g],[0,10,50]),'struck',np.percentile([q['clear'] for q in Q if q['bad']],[0,50,100])); json.dump(Q,open(CAT+'.json','w'),indent=0)
