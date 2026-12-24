# compare.py engine.png ours.png [sheet.png] [ordered.png: ours in the engine's order] [fine.png: the engine in whole floats] : how far apart two pictures are, in steps of 8 bits. Ours has 16 bits and no darkening toward the corners, so that is put on it here, as FINISH in splat/renderer.ts does it.
import sys,subprocess,numpy as np
from PIL import Image
def load(p,w,h):
    # What has 8 bits is read as it is: ffmpeg makes 16 of them a step too dark from 128 up.
    i=Image.open(p)
    if open(p,'rb').read(25)[24]==8: return np.asarray(i.convert('RGB')).astype(np.float32)/255
    r=subprocess.run(['ffmpeg','-v','error','-i',p,'-f','rawvideo','-pix_fmt','rgb48le','-'],capture_output=True).stdout
    return np.frombuffer(r,np.uint16).astype(np.float32).reshape(h,w,3)/65535
w,h=Image.open(sys.argv[1]).size; y,x=np.mgrid[0:h,0:w]; v=(1-.28*(((x+.5)/w-.5)**2+((y+.5)/h-.5)**2))[...,None].astype(np.float32); A=np.round(load(sys.argv[1],w,h)*255)
def say(name,p):
    B=np.round(load(p,w,h)*v*255); d=np.abs(A-B); m=d.max(2); i=np.unravel_index(m.argmax(),m.shape)
    print(f'  {name}: mean {d.mean():.3f} of 255, signed {(B-A).mean():+.3f}; same to the step {100*(m==0).mean():.1f}%, within 1 {100*(m<=1).mean():.2f}%, within 4 {100*(m<=4).mean():.2f}%; 99 of 100 under {np.quantile(m,.99):.0f}, 999 of 1000 under {np.quantile(m,.999):.0f}; worst {m.max():.0f} at {i[1]},{i[0]}'); return B,d
B,d=say('ours against the engine',sys.argv[2]); more={p.split('/')[-1]:p for p in sys.argv[4:]}
if 'ordered.png' in more: say("the same, ours in the engine's own order",more['ordered.png'])
if len(more)>1: A0=A; A=np.round(load(more['fine.png'],w,h)*255); say('and the engine in whole floats',more['ordered.png']); A=A0
if len(sys.argv)>3: Image.fromarray(np.concatenate([A,B,np.clip(d*8,0,255)]).astype(np.uint8)).save(sys.argv[3])
