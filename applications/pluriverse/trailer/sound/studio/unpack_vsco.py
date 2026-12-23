"""Unpacks the VSCO 2 instruments (Renoise containers, FLAC inside) and writes a plain map: file, key range, velocity range, base note, gain."""
import zipfile,glob,os,json,re,sys
import xml.etree.ElementTree as ET
from config import HOME as S
out={}
for x in sorted(glob.glob(S+'/dl/vsco/*.xrni')):
    n=os.path.basename(x)[:-5]; d=f'{S}/lib/vsco/{n}'; os.makedirs(d,exist_ok=True)
    z=zipfile.ZipFile(x); r=ET.fromstring(z.read('Instrument.xml')); files=sorted(f for f in z.namelist() if f.startswith('SampleData/'))
    m=[]
    for i,s in enumerate(r.findall('.//SampleGenerator/Samples/Sample')):
        f=[q for q in files if re.match(rf'SampleData/Sample{i:02d} ',q)]
        if not f: continue
        o=f'{d}/{i:02d}.flac'; open(o,'wb').write(z.read(f[0]))
        g=lambda t:s.findtext(t); k=s.find('Mapping'); 
        m.append(dict(file=o,name=g('Name'),vol=float(g('Volume')),pan=float(g('Panning')),tr=int(g('Transpose')),ft=int(g('Finetune')),loop=g('LoopMode'),ls=int(g('LoopStart')),le=int(g('LoopEnd')),base=int(k.findtext('BaseNote')),lo=int(k.findtext('NoteStart')),hi=int(k.findtext('NoteEnd')),vlo=int(k.findtext('VelocityStart')),vhi=int(k.findtext('VelocityEnd'))))
    out[n]=m
json.dump(out,open(S+'/lib/vsco/map.json','w'),indent=0)
for n,m in out.items(): print(n,len(m),'keys',min(q['lo'] for q in m),max(q['hi'] for q in m),'vel',sorted({(q['vlo'],q['vhi']) for q in m})[:6],m[0]['loop'])
