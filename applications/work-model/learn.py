"""Private work activity model. Storage is restricted to allowlisted event categories."""
from collections import Counter
from datetime import datetime, timezone, timedelta
import re
from copy import deepcopy
import dynamics, relay, rollout, conditional

DAYS, LIMIT = 28, 650
PROJECTS = {'Interego','Meridian','FLINT','Vortex Run','Foxxi','Fieldwork','JEPA','Mathematics'}
ACTIONS = {
  'GitHub':{'Commit'},
  'ChatGPT':{'Package saved','Artifact saved','Media saved'},
  'Sites':{'Preview','Publish'},
  'Railway':{'Deployment started','Deployment result'}}
OUTCOMES={'Failed','Succeeded','Crashed'}
KEYS=('id','ts','project','app','action','outcome')


def require(ok, message):
    if not ok: raise ValueError(message)


def instant(t):
    dt=datetime.fromisoformat(t.replace('Z','+00:00'))
    require(dt.tzinfo is not None,'Time zone required')
    return dt.astimezone(timezone.utc)


def stamp(dt):
    return dt.isoformat(timespec='milliseconds').replace('+00:00','Z')


def validate(e):
    require(set(e)==set(KEYS) and re.fullmatch('[0-9a-f]{24}',e['id']),'Invalid event identity')
    require(e['project'] in PROJECTS and e['action'] in ACTIONS.get(e['app'],()),'Unknown event category')
    require(e['ts']==stamp(instant(e['ts'])),'Use UTC milliseconds')
    known=e['action'] in ('Deployment result','Preview','Publish')
    require((e['outcome'] in OUTCOMES) if known else (e['outcome'] is None),'Unexpected outcome type')
    return e


def normalize(row):
    require(set(row)==set(KEYS) and isinstance(row['id'],str)
            and re.fullmatch('[a-zA-Z0-9._-]{4,240}',row['id']),'Unrecognized source key')
    raw=[row[k] for k in ('app','project','action','id')]
    e=dict(row,id=relay.digest(raw)[:24],ts=stamp(instant(row['ts'])))
    return validate(e)


def restore(state):
    if state is None:return []
    rows=[validate(dict(zip(KEYS,r,strict=True))) for r in state['ledger']]
    require(len(rows)==state['count']<=LIMIT and relay.digest(state['ledger'])==state['fingerprint'],
            'History and fingerprint disagree')
    require(len({r['id'] for r in rows})==len(rows),'Duplicate rows in checkpoint')
    require(rows==sorted(rows,key=lambda r:(r['ts'],r['id'])),'Unordered history')
    return rows


def live_score(prior,previous,rows,sealed=None):
    """One sealed project prediction per complete poll. Backfills never earn credit."""
    zero=dict(tested=0,correct=0,frequency=0,repeat=0)
    if not prior:return zero
    score=deepcopy(prior.get('forward',zero))
    if not sealed:return score
    later=[r for r in rows if r['ts']>max(sealed,prior['updated'])]
    if not previous or not later:return score
    choices={e['project'] for e in later if e['ts']==later[0]['ts']}
    lasts={e['project'] for e in previous if e['ts']==previous[-1]['ts']}
    if len(choices)!=1 or len(lasts)!=1:return score
    actual=choices.pop()
    most=Counter(r['project'] for r in previous)
    score['tested']+=1
    score['correct']+=int(actual==prior['prediction']['project'][0]['label'])
    score['repeat']+=int(actual==lasts.pop())
    score['frequency']+=int(actual==min(most,key=lambda k:(-most[k],k)))
    return score


def fit(prior, batch, sealed=None):
    require(not batch.get('errors') and all(n is not None for n in batch['coverage'].values()),
            'Incomplete connector read. No checkpoint will be replaced')
    now=instant(batch['asOf'])
    if prior: require(now>=instant(prior['updated']),'Refusing a stale collection')
    start=now-timedelta(days=DAYS)
    previous=restore(prior)
    combined={r['id']:r for r in previous if start<=instant(r['ts'])}
    pending={}
    for raw in batch['rows']:
        e=normalize(raw)
        require(instant(e['ts'])<=now,'Unexpected future event')
        if instant(e['ts'])<start:continue
        earlier=pending.get(e['id'])
        require(not earlier or earlier==e,'Conflicting source records in one batch')
        pending[e['id']]=e
    for k,e in pending.items():
        old=combined.get(k)
        # An existing terminal record can change, e.g. a service later crashes.
        if not old or old['ts']<e['ts']: combined[k]=e
        elif old['ts']==e['ts']:require(old==e,'Conflicting event at same timestamp')
    rows=sorted(combined.values(),key=lambda r:(r['ts'],r['id']))[-LIMIT:]
    require(rows,'No in-scope events. Preserve the prior checkpoint')
    ledger=[[r[k] for k in KEYS] for r in rows]
    fingerprint=relay.digest(ledger)
    if prior and prior['fingerprint']==fingerprint:
        if prior.get('advisor',{}).get('model',{}).get('version')==conditional.VERSION:return prior
        return dict(prior,revision=prior['revision']+1,updated=stamp(now),
                    advisor=conditional.build(path_rows(rows)),fit_method='add project dynamics')
    # A complete append is incremental. Rebuild on backfill, window eviction or correction.
    if previous and rows[:len(previous)]==previous and len(rows)>len(previous) and \
       rows[len(previous)]['ts']>previous[-1]['ts'] and prior.get('model',{}).get('version')==dynamics.VERSION:
        result=dynamics.update(prior['model'],rows[len(previous):])
        method='incremental'
    else:
        result=dynamics.train(rows)
        method='chronological replay'
    return dict(version=1,revision=prior['revision']+1 if prior else 1,updated=stamp(now),
                count=len(rows),sources=dict(Counter(r['app'] for r in rows)),horizon_days=DAYS,
                fingerprint=fingerprint,ledger=ledger,fit_method=method,
                forward=live_score(prior,previous,rows,sealed),advisor=conditional.build(path_rows(rows)),**result)


def path_rows(rows):
    return [dict(e,action=e['action']+' · '+e['outcome']) if e['outcome'] else e for e in rows]


def options(state,project=None):
    rows=path_rows(restore(state))
    keys=Counter((e['project'],e['app'],e['action']) for e in rows if project is None or e['project']==project)
    advisor=state.get('advisor') or conditional.build(rows)
    return [dict(rollout.explore(rows,*key),projection=conditional.predict(advisor['model'],*key))
            for key in sorted(keys,key=lambda k:(-keys[k],k))]


def public_view(state,schedule):
    # Private dashboard. Omit all keys, endpoints, raw identifiers and model parameters.
    result={k:state[k] for k in ('updated','count','revision','sources','prediction','metrics','conditional','forward')}
    result.update(verified=True,schedule=schedule,paths=options(state),
                  advisor=(state.get('advisor') or conditional.build(path_rows(restore(state))))['metrics'],
                  events=[{k:v for k,v in e.items() if k!='id'} for e in restore(state)],
                  notes=[
        'The model predicts the next recorded project event. Agent work and automated builds count.',
        'The latest 28 days or 650 events are retained in each checkpoint. Connector history limits can omit older records.',
        'A burst of commits or related saves can make repeat predictions look strong. Each event counts separately.',
        'Removed deployments have no inferred result. Unobserved or missing records are not failures.',
        'Forecasts describe recorded sequences. They cannot establish the effect of a proposed action.'])
    return result


def summary(state):
    return {k:state[k] for k in ('revision','updated','count','sources','forward','prediction','fit_method')}
