import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {Wallet} from 'ethers';
import {qaStorage,confirmHead,provision,authorQa} from '../src/private-citation-enrollment.mjs';

const secret=()=>randomBytes(32).toString('hex');
const roles=['operator','owner','learner'];
const gate='https://gate.qa.test',identity='https://identity.qa.test';
const tenant=gate+'/qa-fictitious',issuer='https://reader.qa.test',peer='https://peer.qa.test';
function setup(){
  const env={FOXXI_QA_GATE_ORIGIN:gate,FOXXI_QA_IDENTITY_ORIGIN:identity,FOXXI_ADMIN_KEY_SEED:secret(),
    FOXXI_QA_DIRECTORY_READ:secret(),FOXXI_QA_DIRECTORY_CREATE:secret()};
  const signers={},sessions={};
  const c={mode:'isolated-synthetic',enabled:true,requireAuth:true,start:Date.now()-1000,end:Date.now()+300000,
    tenant,tenantPod:tenant+'/',identityIssuer:issuer,viewerOrigin:'https://foxxi.qa.test',peerOrigin:peer,
    courseId:'lesson',groupId:'team',policyId:'current',eventId:'assigned',source:'course',
    peer:{tenant,issuer:peer+'/',audience:issuer+'/',kid:'qa',fingerprint:secret(),
      client:'client',deployment:'deployment',context:'context',resource:'resource'}};
  for(const role of roles){
    const actor=signers[role]=Wallet.createRandom();
    sessions[role]=secret();
    c[role]={subject:'u-eth-'+actor.address.toLowerCase().slice(2,14),webId:'did:ethr:'+actor.address};
  }
  c.ownPod=gate+'/'+c.owner.subject+'/';
  const request=async(role='operator',scope=c)=>{
    const actor=signers[role];
    const _signed_payload=JSON.stringify({agent_id:'did:ethr:'+actor.address.toLowerCase(),
      timestamp:new Date().toISOString(),scope,identity,action:'create-qa-enrollment',
      service:issuer+'/private/citation-enrollment'});
    const _signature=await actor.signMessage('sha256:'+createHash('sha256').update(_signed_payload).digest('hex'));
    return {sessions,approval:{_signed_payload,_signature}};
  };
  const files=new Map(),flags={},calls=[];
  const fetch=async(url,init)=>{
    const auth=init.headers.get('Authorization');
    const method=init.method;
    const response=(status,body=null,headers={})=>new Response(body,{status,headers});
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    calls.push(method);
    if(url.startsWith(identity+'/')){
      assert.equal(method,'GET');
      const role=roles.find(k=>'Bearer '+sessions[k]===auth);
      assert.ok(role);
      const userId=c[role].subject;
      if(url===identity+'/me')return Response.json({userId,webId:identity+'/users/'+userId+'/profile#me',
        podUrl:gate+'/'+userId+'/',tokenExpiresAt:new Date(flags.expired?Date.now()-2000:c.end+5000).toISOString(),
        ...(flags.guest?{provisionalPlay:{}}:{})});
      assert.equal(url,identity+'/auth-methods/me');
      return Response.json({userId,walletAddresses:[flags.mismatch?signers.owner.address:signers[role].address]});
    }
    assert.ok(url.startsWith(gate+'/'));
    if(!auth)return response(flags.public?200:403);
    if(url.startsWith(c.ownPod)){
      assert.ok(auth==='Bearer '+env.FOXXI_QA_AUTHOR_READ && method==='GET');
      return response(200,'source');
    }
    assert.ok(url.startsWith(c.tenantPod));
    if(method==='PUT'){
      assert.ok(auth==='Bearer '+env.FOXXI_QA_DIRECTORY_CREATE);
      assert.equal(init.headers.get('If-None-Match'),'*');
      if(flags.conflict||files.has(url))return response(412);
      files.set(url,{body:init.body,type:init.headers.get('Content-Type')});
      return response(201);
    }
    assert.equal(method,'GET');
    assert.ok(auth==='Bearer '+env.FOXXI_QA_DIRECTORY_READ);
    const x=files.get(url);
    return x?response(200,x.body,{'Content-Type':x.type,ETag:'"test"'}):response(404);
  };
  return {c,env,request,fetch,flags,files,calls,sessions,signers};
}

test('ordinary account bindings, exact admin assignment, create-only encrypted readback, no implicit consent',async()=>{
  const {c,env,request,fetch,files,calls}=setup();
  const packet=await request();
  assert.deepEqual(await provision(c,env,packet,fetch),{enrollment:'verified',consentGranted:false});
  assert.equal(files.size,7);
  assert.equal([...files.keys()].at(-1),c.tenantPod+'.well-known/context-graphs');
  assert.equal([...files.keys()].filter(u=>u.endsWith('.envelope.jose.json')).length,3);
  for(const {body} of files.values())for(const role of roles)assert.ok(!body.includes(c[role].subject));
  await assert.rejects(provision(c,env,packet,fetch));
  assert.equal(calls.filter(x=>x==='PUT').length,7);
  assert.ok(!calls.includes('DELETE'));
  delete env.FOXXI_QA_DIRECTORY_CREATE;
  Object.assign(env,{FOXXI_QA_AUTHOR_READ:secret(),FOXXI_LRS_NATIVE_REQUIRE_SIGNED_HEAD:'1',
    FOXXI_LRS_NATIVE_POD_URL:gate+'/citation-lrs/',FOXXI_LRS_NATIVE_CAPABILITY:secret()});
  const storage=qaStorage(c,env,fetch);
  const read=await storage.reader();
  const src=c.ownPod+'foxxi-lattice/shared-lattice.holon.json';
  assert.equal((await read(src)).status,200);
  const before=calls.length;
  await assert.rejects(read(src+'?variant'));
  await assert.rejects(read(c.tenantPod+'.well-known/context-graphs'));
  await assert.rejects(read(src,{method:'POST'}));
  assert.equal(calls.length,before);
  const facts=await storage.readEnrollment();
  assert.equal(facts.events[0].user_id,c.learner.subject);
  assert.equal(facts.directory.users[2].web_id,c.learner.webId);
  files.delete(c.tenantPod+'foxxi/enrollment-events-graph.envelope.jose.json');
  await assert.rejects(storage.readEnrollment());
  assert.equal(calls.filter(x=>x==='PUT').length,7);
});
test('no writes for public ingress, guest, expired session, wallet mismatch, prior object or foreign scope',async()=>{
  for(const problem of ['public','guest','expired','mismatch','prior','scope','role','duplicate','wrong-origin']){
    const {c,env,request,fetch,files,calls,flags,sessions}=setup();
    flags[problem]=true;
    if(flags.prior)files.set(c.tenantPod+'foxxi/assignment-policies.ttl',{body:'old',type:'text/turtle'});
    if(flags.duplicate)sessions.owner=sessions.operator;
    if(flags['wrong-origin'])env.FOXXI_QA_GATE_ORIGIN='https://other.qa.test';
    const packet=await request(flags.role?'learner':'operator',flags.scope?{...c,courseId:'other'}:c);
    await assert.rejects(provision(c,env,packet,fetch));
    assert.ok(calls.every(x=>x==='GET'),problem);
  }
});
test('a concurrent creation stops without replacing any object or publishing a manifest',async()=>{
  const {c,env,request,fetch,flags,files,calls}=setup();
  flags.conflict=true;
  await assert.rejects(provision(c,env,await request(),fetch));
  assert.equal(calls.filter(x=>x==='PUT').length,1);
  assert.equal(files.size,0);
});
test('head check requests no records and rejects missing or inconsistent signed head results',async()=>{
  const {c}=setup();
  const pod=gate+'/citation-lrs/';
  const snapshot={scope:{pod,headUrl:pod+'foxxi/lrs/native/head'},revision:'r1',reference:{revision:'r1'},
    records:new Map(),selectedRecordKeys:[]};
  const run=overrides=>confirmHead(c,{readHeadRecords:async keys=>{assert.deepEqual(keys,[]);return {...snapshot,...overrides};}});
  await run({});
  for(const bad of [{revision:null},{reference:null},{scope:{pod:tenant}},{selectedRecordKeys:['unexpected']},
    {reference:{revision:'r0'}},{records:new Map([['x',{}]])}])await assert.rejects(run(bad));
  await assert.rejects(confirmHead(c,{readHeadRecords:async()=>{throw Error('signed head rejected');}}));
});

test('fresh signed QA authoring preserves old encrypted atoms, blocks stale edits and never implies consent',async t=>{
  const {immutableCourseReader}=await import('../src/immutable-linked-course.ts');
  const {persistedLatticeArtifacts}=await import('../src/foundation-shared-lattice.ts');
  const {c,env,request,fetch,flags,sessions,signers}=setup();
  await provision(c,env,await request(),fetch);
  delete env.FOXXI_QA_DIRECTORY_CREATE;
  env.FOXXI_QA_AUTHOR_READ=secret();
  env.FOXXI_QA_AUTHOR_WRITE=secret();
  process.env.FOXXI_WALLET_SEED=env.FOXXI_WALLET_SEED=secret();
  t.after(()=>{delete process.env.FOXXI_WALLET_SEED});
  const url=c.ownPod+'foxxi-lattice/shared-lattice.holon.json';
  let data=null,tag=null,writes=0;
  const firstBody='A fictional ship has a triangular sail.';
  const secondBody='The fictional ship now has a square sail.';
  const gateTransport=async(target,init)=>{
    const {method,headers}=init;
    if(target!==url)return fetch(target,init);
    assert.equal(init.credentials,'omit');
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    if(!headers.has('Authorization'))return new Response(null,{status:flags.public?200:403});
    if(method==='PUT'){
      assert.equal(headers.get('Authorization'),'Bearer '+env.FOXXI_QA_AUTHOR_WRITE);
      assert.equal(headers.get('If-Match'),tag);
      assert.equal(headers.get('If-None-Match'),tag===null?'*':null);
      assert.ok(!init.body.includes(firstBody) && !init.body.includes(secondBody));
      writes++;
      tag='"v'+writes+'"';
      data=init.body;
      return new Response(null,{status:writes===1?201:204,headers:{ETag:tag}});
    }
    assert.equal(headers.get('Authorization'),'Bearer '+env.FOXXI_QA_AUTHOR_READ);
    assert.ok(['GET','HEAD'].includes(method));
    return data===null?new Response(null,{status:404}):new Response(method==='HEAD'?null:data,
      {headers:{ETag:tag,'Content-Type':'application/json'}});
  };
  async function input(previous,body,role='owner'){
    const actor=signers[role];
    const _signed_payload=JSON.stringify({action:'author-qa-course',service:issuer+'/private/citation-author',
      agent_id:'did:ethr:'+actor.address.toLowerCase(),timestamp:new Date().toISOString(),scope:c,identity,
      previous,title:'Fictional QA course',scoId:'a',body});
    const _signature=await actor.signMessage('sha256:'+createHash('sha256').update(_signed_payload).digest('hex'));
    return {session:sessions[role],approval:{_signed_payload,_signature}};
  }
  const initial=await input(null,firstBody);
  await assert.rejects(authorQa(c,env,await input(null,firstBody,'operator'),gateTransport));
  await assert.rejects(authorQa(c,env,{...initial,session:sessions.learner},gateTransport));
  await assert.rejects(authorQa(c,{...env,FOXXI_QA_AUTHOR_WRITE:env.FOXXI_QA_AUTHOR_READ},initial,gateTransport));
  flags.public=true;
  await assert.rejects(authorQa(c,env,initial,gateTransport));
  flags.public=false;
  assert.equal(writes,0);
  const first=await authorQa(c,env,initial,gateTransport);
  assert.equal(first.consentGranted,false);
  assert.equal(first.etag,'"v1"');
  assert.equal(JSON.stringify(first).includes(firstBody),false);
  await assert.rejects(authorQa(c,env,initial,gateTransport));
  const second=await authorQa(c,env,await input(first.etag,secondBody),gateTransport);
  assert.equal(second.etag,'"v2"');
  assert.notEqual(second.contentAtomUri,first.contentAtomUri);
  await assert.rejects(authorQa(c,env,await input(first.etag,'Stale change'),gateTransport));
  assert.equal(writes,2);
  const locator={source:c.source,revision:'R1',section:'page',passage:'line'};
  const open=immutableCourseReader(async()=>({...locator,tenant:c.tenant,courseId:c.courseId,owner:c.owner.webId,
    podUrl:c.ownPod,resourceName:'shared-lattice',contentAtomUri:first.contentAtomUri,scoId:'a',
    bodySha256:first.bodySha256,startUtf16:0,endUtf16:firstBody.length}),
    (pod,type,name)=>persistedLatticeArtifacts(pod,type,name,async(target,init)=>{
      assert.equal(String(target),url);
      assert.equal(init?.method??'GET','GET');
      return new Response(data,{headers:{ETag:tag,'Content-Type':'application/json'}});
    }));
  const result=await open({tenant:c.tenant,sourceId:c.source,revision:'R1'},locator);
  assert.equal(result?.sections[0].passages[0].excerpt,firstBody);
});
