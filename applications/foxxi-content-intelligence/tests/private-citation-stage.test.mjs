import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {Wallet} from 'ethers';
import express from 'express';
import {encodeToken} from '../src/auth.ts';
import {authoredPublicationDigest} from '../src/linked-native-runtime.mjs';
import {preparePrivateStage,installPrivateReader,validateStage,directEnrollment} from '../src/private-citation-stage.mjs';

// Test-only keys are generated in memory. No production account, hosted access or lease.
const actors = {operator:Wallet.createRandom(),owner:Wallet.createRandom(),learner:Wallet.createRandom()};
const principal = subject => ({subject,webId:'did:ethr:'+actors[subject].address});
const wallet = name => actors[name].address.toLowerCase();
const digest = s => createHash('sha256').update(s).digest('hex');
const iso = t=>new Date(t).toISOString();
const now = Date.now(), start = now-1000, end = now+600000;
const tenant = 'https://gate.qa.test/campus';
const viewerOrigin = 'https://foxxi.qa.test';
const identityIssuer = 'https://reader.qa.test';
const peerOrigin = 'https://meridian.qa.test';
const peer = {tenant,issuer:peerOrigin+'/',audience:identityIssuer+'/',kid:'learnerQa',fingerprint:digest('peer'),
  client:'client',deployment:'deployment',context:'context',resource:'resource'};
const c = {mode:'isolated-synthetic', enabled:true,requireAuth:true,tenant,tenantPod:tenant+'/',start,end,
  viewerOrigin,identityIssuer,peerOrigin,operator:principal('operator'),owner:principal('owner'),learner:principal('learner'),
  groupId:'fiction',eventId:'event',policyId:'policy',source:'lesson',courseId:'stage',
  ownPod:'https://gate.qa.test/eth-'+wallet('owner').slice(2,14)+'/',peer};
const users = Object.keys(actors).map(subject=>({user_id:subject,web_id:principal(subject).webId,
  status:'active',wallet_address:actors[subject].address}));
const facts = {directory:{users,groups:[{group_id:c.groupId,member_ids:['learner']}]},
  policies:[{enabled:true,policy_id:c.policyId,course_id:c.courseId,audience_group_id:c.groupId}],
  events:[{event_id:c.eventId,user_id:c.learner.subject,policy_id:c.policyId,course_id:c.courseId,
    assigned_at:iso(start),due_at:iso(end),status:'pending'}]};
test('isolated, exact tenant, separate roles and fixed deadline are mandatory',()=>{
  validateStage(c,now);
  for (const changes of [{mode:'production'},{requireAuth:false},{tenant:'other'},{end:start+1800001},
    {viewerOrigin:'https://foxxi-dashboard.interego.xwisee.com'},{owner:c.operator},{ownPod:c.tenantPod}])
    assert.throws(()=>validateStage({...c,...changes},now));
});
test('current direct event + membership + policy, never inferred public access',()=>{
  assert.equal(directEnrollment(c,facts,now),true);
  for (const mutate of [
    x=>x.directory.users.push(x.directory.users[1]), x=>x.directory.users[2].status='inactive',
    x=>x.directory.groups[0].member_ids=[], x=>x.policies[0].enabled=false,
    x=>x.events.push(x.events[0]), x=>x.events[0].event_id='new', x=>x.events[0].user_id='other',
    x=>x.events[0].status='withdrawn', x=>x.events[0].due_at=iso(now),
    x=>x.events[0].assigned_at=iso(now+1),x=>x.events[0].policy_id='wrong'
  ]) {
    const x = structuredClone(facts);
    mutate(x);
    assert.equal(directEnrollment(c,x,now),false);
  }
});

test('private HTTP adapter reads only after signed publication, consent and current assignment', async t=>{
  const db = new Map();
  const store = {
    getResource:async (k,id)=>structuredClone(db.get(k+id)??null),
    updateResource:async(k,id,mutate)=>{
      const {value,result}=mutate(structuredClone(db.get(k+id)??null));
      db.set(k+id,structuredClone(value));
      return result;
    },
  };
  let reads=0, afterRead, live = structuredClone(facts);
  const sections = {TenantDirectory:'directory',AssignmentPolicySet:'policies',EnrollmentEventStream:'events'};
  const original = 'The small violet sail.';
  const artifacts = [];
  const stage = preparePrivateStage(c,{
    nativeFor:tenantId=>tenantId===tenant?store:null,
    readSection:async k=>structuredClone(live[sections[k]]),
    readPersistedSource:async (pod,type,name)=>{
      assert.deepEqual([pod,type,name],[c.ownPod,'foxxi:Course','shared-lattice']);
      ++reads;
      if (afterRead) await afterRead();
      return structuredClone(artifacts);
    },
  });
  const sign = async (actor,payload)=>{
    const _signed_payload = JSON.stringify({...payload,service:identityIssuer+'/private/citation-command',
      agent_id:'did:ethr:'+wallet(actor),timestamp:iso(Date.now()),placement:peer});
    return {_signed_payload,_signature:await actors[actor].signMessage('sha256:'+digest(_signed_payload))};
  };
  const invoke = async(actor,payload)=>stage.command(await sign(actor,payload));
  const gateway = randomBytes(32).toString('hex');
  const app = express();
  installPrivateReader(app,stage,gateway);
  const srv = app.listen(0,'127.0.0.1');
  await once(srv,'listening');
  t.after(()=>srv.close());
  const token = async (revision='R1',url=viewerOrigin,actor='learner')=>{
    const sub = c[actor].webId, iat=iso(Date.now()),exp=iso(Date.parse(iat)+300000);
    const nonce = 'citation:'+url+'/citations/lesson/'+revision+'/page/line:'+randomBytes(8).toString('hex');
    const sig = await actors[actor].signMessage('Foxxi session\n  sub: '+sub+'\n  iat: '+iat+'\n  exp: '+exp+'\n  nonce: '+nonce);
    return encodeToken({sub,iat,exp,nonce,address:actors[actor].address,sig});
  };
  const bearer = await token();
  const get = (headers={},method='GET',path='/api/foxxi/citations/v1/lesson/R1/page/line') =>
    new Promise((resolve,reject)=>{
      const req = request({hostname:'127.0.0.1',port:srv.address().port,path,method,headers:{
        Host:'foxxi-graph-bridge.railway.internal:6080','Sec-Fetch-Site':'same-origin',
        'X-Foxxi-Citation-Gateway':gateway,Authorization:'Bearer '+bearer,...headers
      }},res=>{
        let body='';
        res.on('data',x=>body+=x);
        res.on('end',()=>resolve([res.statusCode,res.headers['cache-control'],body]));
      });
      req.on('error',reject);req.end();
    });
  const denied = [404,'private, no-store','{"status":"not-available"}'];
  const ok = [200,'private, no-store',JSON.stringify({excerpt:original})];
  const reg={action:'register',expected:0,expires:end};
  assert.equal(await invoke('owner',reg),null);
  const {peerReceipt}=await invoke('operator',reg);
  const enroll = async (revision,body,expected)=>{
    const locator={source:c.source,revision,section:'page',passage:'line'};
    const contentAtomUri='urn:fictional:'+revision;
    artifacts.push({contentAtomUri,contentType:'foxxi:Course',content:{authoredBy:c.owner.webId,
      courseId:c.courseId,scos:[{id:'chapter',body}]}});
    const pins=[{section:'page',passage:'line',resourceName:'shared-lattice',contentAtomUri,
      courseId:c.courseId,scoId:'chapter',startUtf16:0,endUtf16:body.length,bodySha256:digest(body)}];
    const pin={source:c.source,revision,digest:authoredPublicationDigest({tenant,source:c.source,revision,
      owner:c.owner.webId,ownerKey:wallet('owner'),provenance:'native-authored-v1',pins})};
    const publish={action:'record-publication',pin,pins};
    assert.equal(await invoke('operator',publish),null);
    assert.deepEqual(await invoke('owner',publish),{recorded:true});
    assert.equal(await invoke('owner',publish),null);
    const grant={action:'grant',expected,pin,peerReceipt,expires:end};
    assert.equal(await invoke('operator',grant),null);
    const {grantReceipt}=await invoke('owner',grant);
    const assign={action:'assign',pin,peerReceipt,grantReceipt,learner:{id:'learner',key:wallet('learner')},
      expected:0,locator,eventId:c.eventId,policyId:c.policyId,expires:end};
    assert.equal(await invoke('operator',{...assign,grantReceipt:randomUUID()}),null);
    assert.equal(await invoke('learner',assign),null);
    if (revision==='R1') assert.deepEqual(await get(),denied);
    assert.deepEqual(await invoke('operator',assign),{epoch:1});
    return assign;
  };
  const r1 = await enroll('R1',original,1);
  const before = reads;
  for (const headers of [{'X-Foxxi-Citation-Gateway':'bad'},{Origin:'https://other.qa.test'},
    {'Sec-Fetch-Site':'cross-site'},{Authorization:'Bearer '+await token('R2')},
    {Authorization:'Bearer '+await token('R1','https://other.qa.test')},
    {Authorization:'Bearer '+await token('R1',viewerOrigin,'owner')}]) assert.deepEqual(await get(headers),denied);
  assert.deepEqual(await get({},'POST','/private/citation-command'),denied);
  assert.deepEqual(await get({},'GET','/api/foxxi/citations/v1/lesson/R1/page/line?extra'),denied);
  assert.equal(reads,before);
  assert.deepEqual(await get(),ok);
  const r2 = await enroll('R2','An orange sail.',2);
  assert.deepEqual(await get(),ok);
  const token2 = await token('R2');
  const get2=()=>get({Authorization:'Bearer '+token2},'GET','/api/foxxi/citations/v1/lesson/R2/page/line');
  assert.deepEqual(await get2(),[200,'private, no-store','{"excerpt":"An orange sail."}']);
  const currentBindings = [...db.keys()].filter(k=>k.startsWith('foxxi-citation-version-v1'));
  const version=currentBindings.find(k=>db.get(k).pin.revision==='R1');
  const originalBinding = db.get(version);
  db.set(version,{...originalBinding,eventId:'stale-event'});
  const beforeMismatch=reads;
  assert.deepEqual(await get(),denied);
  assert.equal(reads,beforeMismatch);
  db.set(version,originalBinding);
  afterRead=()=>{live.policies[0].enabled=false;};
  assert.deepEqual(await get(),denied);
  afterRead=null;
  live=structuredClone(facts);
  const {expires,...fields}=r2;
  assert.deepEqual(await invoke('operator',{...fields,action:'unassign',expected:1}),{epoch:2});
  assert.equal(await invoke('operator',r2),null);
  assert.deepEqual(await get2(),denied);
  assert.deepEqual(await get(),ok);
  afterRead=async()=>{
    assert.ok(await invoke('owner',{action:'revoke-grant',expected:3,pin:r1.pin,peerReceipt,grantReceipt:r1.grantReceipt}));
  };
  assert.deepEqual(await get(),denied);
  afterRead=null;
  const prior = reads;
  assert.deepEqual(await get(),denied);
  assert.equal(prior,reads);
  assert.equal(JSON.stringify([...db.values()]).includes(original),false);
});
