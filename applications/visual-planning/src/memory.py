"""Private, bounded Interego state. Stored observations are inert data."""
import base64
import hashlib
import json
import re
import sqlite3
import time
import uuid
from pathlib import Path

GRAPH="urn:graph:interego:visual-planning:v1"
NS="https://markjspivey-xwisee.github.io/interego/applications/visual-planning/vp#"
PROTO="visual-planning/1"
SCENES=("base","clutter","shape","twin","mirror","ambiguous","track")
ACTION_NAMES=("visual_run","visual_status","visual_feedback")
REPO="https://github.com/markjspivey-xwisee/interego/tree/feat/visual-planning-v1/applications/visual-planning"


class IntegrityError(RuntimeError):
    pass


def require(condition,message):
    if not condition:raise IntegrityError(message)


def pack(value):
    return json.dumps(value,ensure_ascii=True,sort_keys=True,allow_nan=False,separators=(',',':'))


def digest(value):
    return hashlib.sha256(pack(value).encode()).hexdigest()


def integer(n,cap=1000000000):
    return type(n) is int and 0<=n<=cap


def empty():
    return dict(protocol=PROTO,revision=0,episodes=[],cases={},count=0)


def validate(v):
    require(isinstance(v,dict) and set(v)==set(empty()) and v['protocol']==PROTO,
            'Unrecognized planner state')
    require(integer(v['revision']) and integer(v['count']), 'Invalid revision')
    require(isinstance(v['cases'],dict) and not set(v['cases']).difference(SCENES),'Unknown scenario')
    for c in v['cases'].values():
        require(set(c)=={'samples','mean_error_px','rejected'} and integer(c['samples'],256)
                and type(c['mean_error_px']) in (float,int) and 0<=c['mean_error_px']<=3
                and type(c['rejected']) is bool,'Invalid visual feedback aggregate')
    require(isinstance(v['episodes'],list) and len(v['episodes'])<=12,'Invalid history')
    for e in v['episodes']:
        require(set(e)=={'id','scenario','outcome','actions','probes','feedback','digest'}
                and re.fullmatch('[0-9a-f]{32}',e['id']) and re.fullmatch('[0-9a-f]{64}',e['digest'])
                and e['scenario'] in SCENES and e['feedback'] in (None,'useful','incorrect')
                and e['outcome'] in ('completed','abstained') and integer(e['probes'],4)
                and integer(e['actions'],500),'Invalid episode record')
    require(len({e['id'] for e in v['episodes']})==len(v['episodes']),'Duplicate episodes')
    return v


def project(v,event):
    """Learn only from bounded visual errors. A correction invalidates the prior."""
    v=json.loads(pack(v))
    scene=event['scenario']
    if 'rating' in event:
        for e in v['episodes']:
            if e['id']==event['id']:e['feedback']=event['rating']
        if event['rating']=='incorrect':
            v['cases'][scene]=dict(samples=0,mean_error_px=0.,rejected=True)
    else:
        e=event['episode']
        if any(row['id']==e['id'] for row in v['episodes']):return v
        v['episodes']=[e]+v['episodes'][:11]
        v['count']+=1
        if event['errors']:
            old=v['cases'].get(scene,{})
            n=old.get('samples',0)
            mean=(n*old.get('mean_error_px',0)+sum(event['errors']))/(n+len(event['errors']))
            v['cases'][scene]=dict(samples=min(256,n+len(event['errors'])),mean_error_px=round(mean,7),rejected=False)
    return validate(v)


def event_for(run):
    scene=run['variant'] if run['kind']=='plan' else 'track'
    steps=run['steps']
    metrics=run['metrics']
    errors=[round(min(3.,max(0.,float(s['residual']))),6) for s in steps if s.get('residual') is not None]
    # No frame, text goal, annotation, tracking coordinates, file name or credentials
    # are sent to the pod. Hash a minimal replayable action trace only.
    evidence=dict(id=run['id'],commands=[s.get('action') for s in steps],
                  outcome=run['status'],errors=errors)
    e=dict(id=run['id'],scenario=scene,outcome=run['status'],feedback=None,
           actions=int(metrics.get('actions',0)),probes=int(metrics.get('probes',0)),
           digest=digest(evidence))
    return dict(id=e['id'],scenario=scene,episode=e,errors=errors)


def graph_text(v):
    validate(v)
    raw=base64.urlsafe_b64encode(pack(v).encode()).decode()
    root='<'+GRAPH+'#planner>'
    triples=[]
    def put(subject,p,o):
        predicate=f'<{NS}{p}>' if p!='type' else '<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>'
        triples.append(f'{subject} {predicate} {o} .')
    put(root,'type',f'<{NS}Planner>')
    put(root,'source',f'<{REPO}>')
    put(root,'protocol',pack(PROTO))
    put(root,'revision',str(v['revision']))
    put(root,'stateDigest',pack(digest(v)))
    put(root,'state',pack(raw))
    for name in ACTION_NAMES:
        target=f'<urn:interego:visual-planning:local:{name}>'
        put(root,'offers',target)
        put(target,'type',f'<{NS}Capability>')
    for index,e in enumerate(v['episodes']):
        target='<urn:uuid:'+str(uuid.UUID(hex=e['id']))+'>'
        if index==0:put(root,'lastEpisode',target)
        put(root,'episode',target)
        put(target,'type',f'<{NS}Episode>')
        for field in ('scenario','outcome','actions','probes','feedback','digest'):
            if e[field] is not None:put(target,'evidenceDigest' if field=='digest' else field,pack(e[field]))
    return '\n'.join(triples)


def decode_descriptor(descriptor):
    g=descriptor.get('graph') or {}
    require(g.get('encrypted') is True or (not g and descriptor.get('encrypted') is True),
            'Expected an encrypted graph distribution')
    text=g.get('content') or descriptor.get('content') or ''
    def read(k):
        values=re.findall(re.escape('<'+NS+k+'>')+r'\s+"([a-zA-Z0-9_=-]+)"',text)
        require(len(values)==1,'Expected one private '+k+' field')
        return values[0]
    data=read('state')
    require(len(data)<20000,'Unexpectedly large state')
    state=validate(json.loads(base64.b64decode(data,altchars=b'-_',validate=True)))
    require(digest(state)==read('stateDigest'),'State integrity mismatch')
    return state


def incoming(status,head,descriptor=None):
    identity=(status.get('sessionAgent') or {}).get('did')
    require(isinstance(identity,str) and bool(identity),'Missing authenticated session agent')
    require(head.get('urn')==GRAPH and head.get('podUrl')==status.get('pod') and head.get('forked') is False,
            'Pod mismatch or multiple heads. Resolve the chain before publishing')
    tip=head.get('head') or {}
    if not tip:
        require(head.get('message')=='No descriptor on this pod describes the requested urn.','No unambiguous head')
        return empty(),None
    require(descriptor and descriptor.get('url')==tip['descriptorUrl'] and
            tip['descriptorUrl'].startswith(status['pod']) and tip.get('cid'),'Descriptor mismatch')
    authorship=descriptor.get('authorship') or {}
    require(authorship.get('authorshipVerified') is True and
            authorship.get('contentBinding')=='bound' and
            (authorship.get('descriptorBinding') or {}).get('bound') is True,
            'Could not verify relay attestation and content binding')
    require(identity and authorship.get('signedBy')==identity,'This private checkpoint belongs to another agent')
    return decode_descriptor(descriptor),tip['cid']


def publish_args(owner,state,cid):
    require(isinstance(owner,str) and re.fullmatch('[a-zA-Z0-9_-]{1,100}',owner),'Invalid owner pod')
    v={**state,'revision':state['revision']+1}
    args=dict(graph_iri=GRAPH,graph_content=graph_text(v),visibility='private',
              sign_authorship=True,pod_name=owner,modal_status='Asserted')
    if cid:args.update(if_match=cid,auto_supersede_prior=True)
    return args


class _Connection(sqlite3.Connection):
    def __exit__(self,*args):
        try:return super().__exit__(*args)
        finally:self.close()


class Store:
    """Per-user local outbox. Readback is the only operation marking an event synced."""
    def __init__(self,path):
        self.file=Path(path)
        self.file.parent.mkdir(exist_ok=True,parents=True)
        with self.connect() as db:
            db.executescript("""
              CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY, owner TEXT, cid TEXT, state TEXT);
              CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, value TEXT);
              CREATE TABLE IF NOT EXISTS queue(seq INTEGER PRIMARY KEY AUTOINCREMENT,payload TEXT);
              CREATE TABLE IF NOT EXISTS staged(id INTEGER PRIMARY KEY, owner TEXT, base TEXT, upto INTEGER, hash TEXT);
            """)

    def connect(self):
        return sqlite3.connect(self.file,timeout=8,isolation_level='IMMEDIATE',factory=_Connection)

    def snapshot(self):
        with self.connect() as db:
            db.execute('BEGIN')
            row=db.execute('SELECT owner,cid,state FROM checkpoint WHERE id=1').fetchone()
            owner,cid,v=(row[0],row[1],validate(json.loads(row[2]))) if row else (None,None,empty())
            pending=list(db.execute('SELECT seq,payload FROM queue ORDER BY seq'))
            for _,payload in pending:v=project(v,json.loads(payload))
            return owner,cid,v,len(pending)

    def record(self,run):
        run={**run,'verified':False,'feedback':None}
        event=event_for(run)
        project(empty(),event)
        with self.connect() as db:
            db.execute('INSERT INTO runs VALUES (?,?)',(run['id'],pack(run)))
            db.execute('INSERT INTO queue(payload) VALUES (?)',(pack(event),))
            db.execute('DELETE FROM runs WHERE rowid NOT IN (SELECT rowid FROM runs ORDER BY rowid DESC LIMIT 32)')

    def feedback(self,rid,rating):
        if rating not in ('useful','incorrect'):raise ValueError('Unknown feedback')
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT value FROM runs WHERE id=?',(rid,)).fetchone()
            if not row:raise ValueError('Unknown local run')
            r=json.loads(row[0])
            if r.get('feedback')==rating:return
            r['feedback']=rating
            r['verified']=False
            event=dict(id=rid,scenario=r['variant'] if r['kind']=='plan' else 'track',rating=rating)
            db.execute('UPDATE runs SET value=? WHERE id=?',(pack(r),rid))
            db.execute('INSERT INTO queue(payload) VALUES (?)',(pack(event),))

    def history(self,limit=6):
        with self.connect() as db:
            return [json.loads(r[0]) for r in db.execute('SELECT value FROM runs ORDER BY rowid DESC LIMIT ?',(limit,))]

    def reconcile(self,status,head,desc):
        owner=status['userId']
        remote,cid=incoming(status,head,desc)
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            old=db.execute('SELECT owner,cid,state FROM checkpoint WHERE id=1').fetchone()
            require(not old or old[0]==owner,'Wrong Interego account. Use a separate local state directory')
            staged=db.execute('SELECT owner,base,upto,hash FROM staged WHERE id=1').fetchone()
            if old:
                if cid==old[1]:
                    require(pack(remote)==old[2],'Checkpoint changed under the same content identifier')
                else:
                    require(remote['revision']>json.loads(old[2])['revision'],'Outdated or conflicting checkpoint')
            if staged and cid!=staged[1]:
                require(owner==staged[0] and digest(remote)==staged[3],'Concurrent update detected. Local events remain queued')
                ids={json.loads(x[0])['id'] for x in db.execute('SELECT payload FROM queue WHERE seq<=?',(staged[2],))}
                db.execute('DELETE FROM queue WHERE seq<=?',(staged[2],))
                for x in db.execute('SELECT payload FROM queue'):ids.discard(json.loads(x[0])['id'])
                for rid in ids:
                    row=db.execute('SELECT value FROM runs WHERE id=?',(rid,)).fetchone()
                    if row:
                        r=json.loads(row[0])
                        r['verified']=True
                        db.execute('UPDATE runs SET value=? WHERE id=?',(pack(r),rid))
                db.execute('DELETE FROM staged')
            db.execute('INSERT OR REPLACE INTO checkpoint VALUES (1,?,?,?)',(owner,cid,pack(remote)))
        return remote

    def stage(self,allow_existing=True):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT owner,cid,state FROM checkpoint WHERE id=1').fetchone()
            require(row,'Read the authenticated Interego head before syncing')
            owner,cid,s=row
            v=validate(json.loads(s))
            queued=list(db.execute('SELECT seq,payload FROM queue ORDER BY seq'))
            if not queued:return None
            active=db.execute('SELECT upto FROM staged WHERE id=1').fetchone()
            require(allow_existing or not active,
                    'A prior submission is unresolved. Read the current head before any retry')
            if active:queued=[i for i in queued if i[0]<=active[0]]
            for _,payload in queued:v=project(v,json.loads(payload))
            args=publish_args(owner,v,cid)
            v['revision']+=1
            db.execute('INSERT OR REPLACE INTO staged VALUES (1,?,?,?,?)',
                       (owner,cid,queued[-1][0],digest(v)))
            return args

    def sync(self,relay,read_only=False):
        status=relay.call('get_pod_status',{})
        def pull():
            h=relay.call('get_current_head',dict(pod_url=status['pod'],urn=GRAPH))
            require(not h.get('forked'),'Multiple graph tips')
            url=(h.get('head') or {}).get('descriptorUrl')
            require(not url or url.startswith(status['pod']),'Wrong descriptor pod')
            d=relay.call('get_descriptor',dict(url=url)) if url else None
            return self.reconcile(status,h,d)
        pull()
        if read_only:return self.snapshot()
        args=self.stage(allow_existing=False)
        if args:
            receipt=relay.call('publish_context',args)
            require(receipt.get('encrypted') is True and receipt.get('visibility')=='private'
                    and receipt.get('recipients')==1,'Unverified write receipt')
            for delay in (0,.4,1.,2.,3.,4.):
                if delay:time.sleep(delay)
                v=pull()
                if args['graph_content']==graph_text(v):break
            else:raise IntegrityError('Readback pending. Events remain queued')
        return self.snapshot()
