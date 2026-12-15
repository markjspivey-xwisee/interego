"""Data loading and real-video pair generation. Training never reads any labels."""
import os
for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[key]='1'
from pathlib import Path
import csv,hashlib
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parent
DATA=ROOT/'data2'
OUT=ROOT/'results'
SEEDS=(801,802,803)
TEST=('Car4','Crossing','Girl','Surfer')
FRESH=('Basketball','Bolt','DragonBaby')


def sources():
    with (ROOT/'sources.csv').open(encoding='utf-8',newline='') as f:
        return list(csv.DictReader(f))


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_frames(name,down=None):
    frames=[]
    for r in sources():
        if r['clip']!=name or not r['file'].endswith('.jpg'):continue
        path=ROOT/r['file']
        assert checksum(path)==r['sha256']
        with Image.open(path) as image:
            im=image.convert('RGB')
            if down: im=im.resize((down,down),Image.Resampling.BILINEAR)
            frames.append(np.asarray(im))
    return np.stack(frames)


def test_set(name):
    assert name in TEST+FRESH
    frames=read_frames(name)
    rows=[r for r in sources() if r['clip']==name]
    path=DATA/name/'groundtruth_rect.txt'
    assert checksum(path)==next(r['sha256'] for r in rows if r['file'].endswith('.txt'))
    idx=[int(Path(r['file']).stem)-1 for r in rows if r['file'].endswith('.jpg')]
    delim=',' if ',' in path.read_text().splitlines()[0] else None
    boxes=np.loadtxt(path,dtype='f',delimiter=delim)[idx]
    # The OTB files use a 1-indexed top left corner. Convert to 0-indexed
    # pixel-center coordinates for bilinear sampling.
    boxes[:,:2]+=(boxes[:,2:]-1)*.5-1
    assert len(boxes)==len(frames) and (boxes[:,2:]>0).all()
    return frames,boxes


def train_set():
    from decoder.decode import decode
    path=ROOT/'raw/cockatoo.mp4'
    assert checksum(path)==next(r['sha256'] for r in sources() if r['clip']=='Cockatoo')
    cockatoo=decode(path,96)
    bedroom=read_frames('Bedroom',96)
    assert len(cockatoo)==280 and len(bedroom)==80
    return [cockatoo,bedroom]


def samples(images,t,boxes,side=10):
    """Bilinear crop from a stack of frames or a single image."""
    h,w=images.shape[-3:-1]
    grid=(np.arange(side,dtype='f')+.5)/side-.5
    cx,cy,bw,bh=boxes.astype('f',copy=False).T
    x=(cx[:,None]+bw[:,None]*grid).clip(0,w-1.001)
    y=(cy[:,None]+bh[:,None]*grid).clip(0,h-1.001)
    x0=x.astype('i')
    y0=y.astype('i')
    u=(x-x0.astype('f'))[:,None,:,None]
    v=(y-y0.astype('f'))[:,:,None,None]
    x0=x0[:,None,:]
    y0=y0[:,:,None]
    if t is not None: t=t[:,None,None]
    def at(dy,dx):
        if t is None:return images[y0+dy,x0+dx]
        return images[t,y0+dy,x0+dx]
    return (1-v)*((1-u)*at(0,0)+u*at(0,1))+v*((1-u)*at(1,0)+u*at(1,1))


def normalize(crops):
    x=crops.reshape(len(crops),-1).astype('f')
    x-=x.mean(1,keepdims=True)
    return x/np.sqrt((x*x).mean(1,keepdims=True)+16.)


def make_views(f,n,seed,train=True):
    assert f.shape[1:]==(96,96,3)
    rng=np.random.default_rng(seed)
    t=rng.integers(0,len(f)-3,n)
    lag=rng.integers(1,4,n)
    wh=np.exp(rng.uniform(np.log(11.),np.log(46.),(n,2)))
    center=wh/2+rng.random((n,2))*(95-wh)
    box=np.column_stack((center,wh))
    x=samples(f,t,box)
    if train:
        box[:,:2]+=rng.normal(size=(n,2))*.035*wh
        box[:,2:]*=np.exp(rng.normal(size=(n,1))*.05)
    y=samples(f,t+lag,box)
    still=samples(f,t,box)
    if train:
        for group in [(x,),(y,still)]:
            exposure=rng.uniform(.83,1.17,(n,1,1,1)).astype('f')
            shift=rng.normal(0,3,(n,1,1,3)).astype('f')
            for q in group:
                q*=exposure
                q+=shift
        # Partial masking of context crops, shared by every training arm.
        j=np.flatnonzero(rng.random(n)<.45)
        u,v=rng.integers(0,8,(2,len(j)))
        x[j[:,None,None],u[:,None,None]+np.arange(3)[None,:,None],
          v[:,None,None]+np.arange(3)[None,None,:]]=x[j].mean((1,2))[:,None,None]
    return tuple(normalize(z) for z in (x,y,still))


def pairs(seed,clips):
    raw=[make_views(f,8192,seed*10+j) for j,f in enumerate(clips)]
    return tuple(np.concatenate(items) for items in zip(*raw))


def write(path,rows):
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('w',newline='',encoding='utf-8') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
