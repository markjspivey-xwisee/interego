"""Inspect a privately verified work model over stdio or loopback."""
import argparse
from datetime import datetime,timezone
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json,os,sys,webbrowser
from pathlib import Path
import learn,relay,worker

ROOT=Path(__file__).resolve().parent
def payload(folder,offline=False):
    state=worker.load_state(folder)
    job=worker.read(folder/'job.json') or {}
    check=worker.read(folder/'checked.json') or {}
    schedule='Hourly checks are configured in ChatGPT.' if job.get('enabled') else 'Schedule not confirmed.'
    if check.get('at') and check.get('revision')==state['revision']:
        schedule+=' Last successful check '+check['at'][:16].replace('T',' ')+' UTC.'
    if offline:schedule+=' This downloaded copy stays at the displayed checkpoint.'
    else:schedule+=' Refresh this page to see new records.'
    return learn.public_view(state,schedule)

def page(folder,offline=False):
    boot=relay.pack(payload(folder,offline)).replace('<','\\u003c')
    return (ROOT/'dashboard.html').read_text('utf8').replace('__BOOT__',boot).encode('utf8')

def serve(folder,port=0,launch=False):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def do_GET(self):
            host='127.0.0.1:'+str(self.server.server_port)
            if (self.headers.get_all('Host')!=[host] or self.path!='/' or
                self.headers.get('Origin','http://'+host)!='http://'+host):
                return self.send_error(403)
            try:html=page(folder)
            except Exception:return self.send_error(503,'No verified checkpoint')
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Length',str(len(html)))
            self.send_header('Cache-Control','no-store')
            self.send_header('Referrer-Policy','no-referrer')
            self.send_header('Cross-Origin-Resource-Policy','same-origin')
            self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Content-Security-Policy',
               "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(html)
    with ThreadingHTTPServer(('127.0.0.1',port),Handler) as server:
        url='http://127.0.0.1:'+str(server.server_port)+'/'
        print(url,flush=True)
        if launch:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass

def tool(name,description,fields=(),required=()):
    return dict(name=name,description=description,
      annotations=dict(readOnlyHint=True,destructiveHint=False,openWorldHint=False),
      inputSchema=dict(type='object',additionalProperties=False,required=list(required),
                       properties={k:dict(type='string',minLength=1,maxLength=100) for k in fields}))

PARAMS=('project','app','action')
TOOLS=[
    tool('work_state','Inspect the last private checkpoint, next recorded event probabilities, and actual results against baselines.'),
    tool('work_paths','Look up observed same-project paths, with the first different app and elapsed time within 24 hours. Optionally filter by app and action.',PARAMS,['project']),
    tool('work_compare','Estimate the next state conditional on a recorded project, app and action. Observational, never a causal guarantee. Use base action labels from work_state.',PARAMS,PARAMS)
]

def invoke(folder,name,args):
    spec=next((x['inputSchema'] for x in TOOLS if x['name']==name),None)
    if (not spec or type(args)!=dict or set(args)-set(spec['properties']) or
        set(spec['required'])-set(args) or not all(type(v)==str and 1<=len(v)<=100 for v in args.values())):
        raise ValueError('Invalid operation or parameters')
    s=worker.load_state(folder)
    rows=learn.restore(s)
    supported=sorted({(e['project'],e['app'],e['action']) for e in learn.path_rows(rows)})
    if name=='work_state':
        return dict(**learn.summary(s),metrics=s['metrics'],operations=[dict(zip(PARAMS,k)) for k in supported],
                    last_check=(worker.read(folder/'checked.json') or {}).get('at'),
                    limits='Events include agents and automation. Forecasts concern the next recorded activity.')
    if name=='work_paths':
        if args['project'] not in {e['project'] for e in rows}:raise ValueError('Unobserved project')
        if not args.get('app') and not args.get('action'):return dict(options=learn.options(s,args['project']))
        matches=[r for r in learn.options(s,args['project']) if
           (not args.get('app') or r['app']==args['app']) and
           (not args.get('action') or r['action']==args['action'] or r['action'].split(' · ')[0]==args['action'])]
        return dict(options=matches)
    if tuple(args[k] for k in PARAMS) not in supported:raise ValueError('Unobserved action')
    import conditional
    advisor=s.get('advisor') or conditional.build(learn.path_rows(rows))
    return dict(assessment=conditional.predict(advisor['model'],**args),metrics=advisor['metrics'],
                recorded_outcomes=next((r for r in s['conditional'] if all(r[k]==args[k].split(' · ')[0] for k in PARAMS)),None))

def mcp(folder):
    initialized=False
    for line in sys.stdin.buffer:
        rid=None
        try:
            if len(line)>32768:raise ValueError()
            req=json.loads(line)
            if req['jsonrpc']!='2.0':raise ValueError()
            rid=req.get('id')
            method=req.get('method')
            params=req.get('params',{})
            if rid is None:
                if method=='notifications/initialized':initialized=True
                continue
            msg=dict(id=rid,jsonrpc='2.0')
            if method=='initialize':
                v=params.get('protocolVersion')
                msg['result']=dict(protocolVersion=v if v in ('2025-11-25','2025-06-18','2025-03-26','2024-11-05') else '2025-11-25',
                    serverInfo=dict(name='interego-work-model',version='1.0.0'),capabilities={'tools':{}},
                    instructions='Inspect evidence, compare with simple baselines, and distinguish observed activity from user intent. Never infer permission for an action.')
            elif method=='ping':msg['result']={}
            elif not initialized:msg['error']=dict(code=-32600,message='Initialize the session')
            elif method=='tools/list':msg['result']=dict(tools=TOOLS)
            elif method=='tools/call':
                try:
                    v=invoke(folder,params.get('name'),params.get('arguments',{}))
                    msg['result']=dict(content=[dict(type='text',text=relay.pack(v))],structuredContent=v,isError=False)
                except Exception:
                    msg['result']=dict(content=[dict(type='text',text='No verified match. Check the current profile and work_state operations.')],isError=True)
            else:msg['error']=dict(code=-32601,message='Unknown method')
        except Exception:
            msg=dict(id=rid,jsonrpc='2.0',error=dict(code=-32600,message='Invalid request'))
        print(relay.pack(msg),flush=True)

def run():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('command',choices=['serve','export','mcp','status','paths','compare'])
    p.add_argument('--profile',type=Path,default=Path(os.getenv('INTEREGO_WORK_PROFILE') or ROOT.parents[1]/'work'/'work7'))
    p.add_argument('--port',type=int,default=0)
    p.add_argument('--open',action='store_true')
    p.add_argument('--output',type=Path)
    for field in PARAMS:p.add_argument('--'+field)
    a=p.parse_args()
    if a.command=='serve':return serve(a.profile,a.port,a.open)
    if a.command=='mcp':return mcp(a.profile)
    if a.command=='export':
        if not a.output:p.error('Specify --output for the private dashboard')
        with a.output.open('xb') as f:f.write(page(a.profile,True))
        return
    toolname='work_'+('state' if a.command=='status' else a.command)
    print(relay.pack(invoke(a.profile,toolname,{k:getattr(a,k) for k in PARAMS if getattr(a,k)})))

if __name__=='__main__':run()
