# How much each frame differs from the middle of its neighbours: flicker.py <folder of frames> [from]. Slow humps are movement; one tall frame is a jump. The worst three and their difference go to <folder>/../worst.png
import os
import sys,glob,numpy as np,subprocess
from PIL import Image
def load(p,w,h):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','rawvideo','-pix_fmt','rgb48le','-'],capture_output=True).stdout; return np.frombuffer(r,np.uint16).astype(np.float32).reshape(h,w,3)/65535
d=sys.argv[1]; fs=sorted(glob.glob(d+'/f*.png')); w,h=Image.open(fs[0]).size; a=[load(f,w,h) for f in fs]; e=[np.abs(a[i]-(a[i-1]+a[i+1])/2) for i in range(1,len(a)-1)]
print(' '.join('%d:%.4f'%(i+1,x.mean()) for i,x in enumerate(e))); worst=int(np.argmax([x.mean() for x in e[int(sys.argv[2]) if len(sys.argv)>2 else 0:]]))+(int(sys.argv[2]) if len(sys.argv)>2 else 0); print('worst',worst+1)
Image.fromarray((np.clip(np.concatenate([a[worst],a[worst+1],a[worst+2],e[worst]*4]),0,1)*255).astype(np.uint8)).resize((960,int(h*4*960/w))).save(os.path.join(os.path.dirname(os.path.abspath(d)),'worst.png'))
