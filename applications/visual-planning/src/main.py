"""Local command line, host-assisted handoff, HTTP console and MCP stdio entry."""
import os
import sys
import argparse
import json
from pathlib import Path
from engine import Application,execute,compact
from memory import pack
from interface import mcp,safe_error


ROOT=Path(__file__).resolve().parent


def examples():
    specs=[('base',13,'Take the shortest available route to the target'),
           ('shape',17,'Navigate among diamonds'),('clutter',42,'Find a path through clutter'),
           ('twin',17,'Find the controlled twin and reach the goal'),
           ('ambiguous',16,'Probe to distinguish both moving objects'),
           ('mirror',17,'Test whether both objects mirror every command'),
           ('track',11,'Track the object with the virtual camera')]
    runs=[]
    for variant,seed,goal in specs:
        spec=dict(goal=goal,seed=seed,kind='track' if variant=='track' else 'plan',
                  variant=variant if variant!='track' else 'base')
        runs.append(execute(spec))
    return runs


def read_input(limit=65536):
    raw=sys.stdin.buffer.read(limit+1)
    if len(raw)>limit:raise ValueError('Request too large')
    return json.loads(raw)


def recorded(folder,box):
    from PIL import Image
    import numpy as np
    base=Path(folder).resolve(strict=True)
    files=sorted(x for x in base.iterdir() if x.suffix.lower() in ('.png','.jpeg','.jpg') and
                 x.is_file() and not x.is_symlink() and x.resolve().parent==base)
    if not 2<=len(files)<=300:raise ValueError('Expected 2 to 300 JPEG or PNG frames')
    images=[]
    total=0
    for f in files:
        with Image.open(f) as im:
            total+=im.width*im.height
            if total>85_000_000 or im.width*im.height>8_500_000:raise ValueError('Use smaller frames')
            images.append(np.asarray(im.convert('RGB')))
    return images,box


def run():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=('invoke','mcp','serve','status','sync','pull','import-head',
                                         'stage','export','track','run','examples'))
    parser.add_argument('--data',type=Path)
    parser.add_argument('--goal',default='Plan a path to the target')
    parser.add_argument('--kind',default='auto')
    parser.add_argument('--seed',type=int,default=17)
    parser.add_argument('--variant',default='base')
    parser.add_argument('--horizon',type=int,default=6)
    parser.add_argument('--probes',type=int,default=4)
    parser.add_argument('--port',type=int,default=0)
    parser.add_argument('--open',action='store_true')
    parser.add_argument('--local-model')
    parser.add_argument('--output',type=Path)
    parser.add_argument('--folder',type=Path)
    parser.add_argument('--box',type=float,nargs=4)
    opts=parser.parse_args()
    profile=ROOT.parent/'.visual-state'
    default=profile if (profile/'state.sqlite').is_file() else Path.home()/'.interego-visual'
    state_dir=opts.data or Path(os.getenv('VISUAL_STATE_DIR') or default)
    app=Application(state_dir/'state.sqlite',connected=os.getenv('VISUAL_RELAY_MODE')=='direct')
    action=opts.action
    if action=='mcp':return mcp(app)
    if action=='invoke':
        result=app.invoke(read_input(16384))
    elif action=='run':
        result=compact(app.run(dict(goal=opts.goal,kind=opts.kind,variant=opts.variant,seed=opts.seed,
                                    horizon=opts.horizon,probe_budget=opts.probes)))
    elif action=='track':
        if not opts.folder or opts.box is None:raise ValueError('Use --folder and --box left top width height')
        r=app.run(dict(goal='Track the specified starting box',kind='track',horizon=opts.horizon),
                  inputs=recorded(opts.folder,opts.box))
        if opts.output:
            with opts.output.open('x',encoding='utf8') as f:f.write(pack(r))
        result=compact(r)
    elif action in ('status','sync','pull'):
        if action!='status' and not app.connected:raise ValueError('Use the authenticated host handoff or configure direct mode')
        app.sync(read_only=action!='sync')
        result=app.status()
    elif action=='import-head':
        data=read_input(2097152)
        app.store.reconcile(data['status'],data['head'],data.get('descriptor'))
        result=app.status()
    elif action=='stage':
        result=app.store.stage()
    elif action=='examples':
        result=[compact(x) for x in examples()]
    elif action in ('serve','export'):
        from console_server import Console
        ui=Console(app,examples(),opts.local_model)
        if action=='serve':return ui.serve(opts.port,opts.open)
        if not opts.output:raise ValueError('Specify --output for an offline replay')
        opts.output.write_bytes(ui.page(True))
        result={'offline':True,'examples':7}
    print(pack(dict(result=result)))


if __name__=='__main__':
    try:run()
    except Exception as exc:
        print(pack(dict(error=safe_error(exc))))
        if len(sys.argv)<2 or sys.argv[1]!='invoke':sys.exit(1)
