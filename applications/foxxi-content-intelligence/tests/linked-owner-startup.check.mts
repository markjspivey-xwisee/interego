import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Wallet} from 'ethers';
import {authoredPublicationDigest,graphNativeRecordKey,GRAPH_RECORD_KIND} from '../src/linked-native-runtime.mjs';
import {prepareFoxxiOwnerStartup} from '../src/owner-startup.mts';
import {encodeToken} from '../src/auth.ts';
import {once} from 'node:events';
import express from 'express';
const h=(s)=>createHash('sha256').update(s).digest('hex');
const tenant='qa-beacon', now=Date.now(), clock=()=>now, ownPod='https://qa-pod.example/beacon/', commandAudience='https://qa-owner.example/';
const make=(id)=>{const wallet=Wallet.createRandom(),key=wallet.address.toLowerCase(),did='did:ethr:'+key;
return {wallet,key,did,id,entry:{user_id:id,web_id:did,wallet_address:key,status:'active'}};};
const admin=make('operator'), owner=make('author'), learner=make('qa-learner');
const fixedPeer={tenant,issuer:'https://peer.example/',audience:commandAudience,kid:'test-key',fingerprint:h('test'),client:'cl',deployment:'dep',context:'ctx',resource:'res'};
const text='Beacon QA immutable original passage', loc={source:'beacon',revision:'rv1',section:'s1',passage:'p1'};
const pins=[{section:loc.section,passage:loc.passage,resourceName:'beacon-native',contentAtomUri:'urn:qa:atom',courseId:'beacon',scoId:'chapter',startUtf16:0,endUtf16:text.length,bodySha256:h(text)}];
const schema='foxxi-graph-runtime/v1', pub={schema,tenant,source:loc.source,revision:loc.revision,owner:owner.did,ownerKey:owner.key,provenance:'native-authored-v1',state:'immutable-verified',pins};
const pin={source:loc.source,revision:loc.revision,digest:authoredPublicationDigest(pub)};
const rows=new Map(), slot=(kind,...parts)=>kind+':'+graphNativeRecordKey(kind,tenant,...parts);
rows.set(slot(GRAPH_RECORD_KIND.sourcePublication,pin.source,pin.revision,pin.digest),{...pub,digest:pin.digest});
const native={getResource:async(k,id)=>structuredClone(rows.get(k+':'+id)??null),
 updateResource:async(k,id,change)=>{const next=change(structuredClone(rows.get(k+':'+id)??null));rows.set(k+':'+id,structuredClone(next.value));return next.result;}};
let assigned=false, publishedReads=0;
const api=prepareFoxxiOwnerStartup({enabled:true,requireAuth:true,identityIssuer:'https://qa-identity.example',tenant,viewerOrigin:'https://qa-view.example',ownPod,fixedPeer,nativeFor:t=>t===tenant?native:null,
 readFreshDirectory:async(t)=>t===tenant?[admin.entry,owner.entry,learner.entry]:null,
 readNativeLearner:async(p)=>assigned&&p.learner.id===learner.id&&p.learner.key===learner.key&&p.pin.digest===pin.digest,
 readPersistedSource:async(pod,type,name)=>{assert.equal(pod,ownPod);assert.equal(type,'foxxi:Course');assert.equal(name,pins[0].resourceName);publishedReads++;
 return [{contentAtomUri:pins[0].contentAtomUri,contentType:type,content:{courseId:'beacon',authoredBy:owner.did,scos:[{id:'chapter',body:text}]}}];},
 adminWebId:admin.did,commandAudience,clock});
async function sign(by,body){const _signed_payload=JSON.stringify({agent_id:by.did,timestamp:new Date(now).toISOString(),service:commandAudience,placement:fixedPeer,...body});return {_signed_payload,_signature:await by.wallet.signMessage('sha256:'+h(_signed_payload))};}
const peer=await api.privateOwnerCommand(await sign(admin,{action:'register',expected:0,expires:now+50000}));assert.equal(peer.version,1);
const grant=await api.privateOwnerCommand(await sign(owner,{action:'grant',expected:1,peerReceipt:peer.peerReceipt,pin,expires:now+40000}));assert.equal(grant.version,2);assert.ok(grant.grantReceipt);assert.equal(publishedReads,1);
assert.ok(api);
const app=express();
app.get('/api/foxxi/citations/v1/:source/:revision/:section/:passage',api.viewerRead);
const server=app.listen(0,'127.0.0.1'); await once(server,'listening');
const addr=server.address();
const url='http://127.0.0.1:'+addr.port+'/api/foxxi/citations/v1/'+Object.values(loc).join('/');
const credential=async(p)=>{
 const body={sub:p.did,iat:new Date(now).toISOString(),exp:new Date(now+60000).toISOString(),nonce:'ordinary-beacon-browser',address:p.key};
 const msg='Foxxi session\n  sub: '+body.sub+'\n  iat: '+body.iat+'\n  exp: '+body.exp+'\n  nonce: '+body.nonce;
 return encodeToken({...body,sig:await p.wallet.signMessage(msg)});
};
const session=await credential(learner), another=await credential(owner);
const ask=(token)=>fetch(url,{headers:token?{authorization:'Bearer '+token}:{}});
try{
 assert.equal((await ask(session)).status,404);
 const assignment={schema,tenant,subject:learner.id,key:learner.key,epoch:1,state:'assigned',locator:loc,peer:fixedPeer,pin,peerReceipt:peer.peerReceipt,grantReceipt:grant.grantReceipt,issuedAt:now,expires:now+30000};
 rows.set(slot(GRAPH_RECORD_KIND.sourceAssignment,learner.id,...Object.values(loc)),assignment);assigned=true;
 assert.equal((await ask()).status,404);assert.equal((await ask(another)).status,404);
 const r=await ask(session);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(await r.json(),{excerpt:text});
 assert.equal((await fetch(url,{method:'POST'})).status,404);
 const withdraw=await api.privateOwnerCommand(await sign(owner,{action:'revoke-grant',expected:2,peerReceipt:peer.peerReceipt,grantReceipt:grant.grantReceipt,pin}));assert.equal(withdraw.version,3);
 assert.equal((await ask(session)).status,404);assert.equal(publishedReads,2);
 console.log('PASS: private signed operator/owner grants, explicit learner, ordinary signed Express reader, exact immediate read, POST not mounted, owner withdrawal; synthetic directory/snapshot and native CAS interface.');
}finally{await new Promise(resolve=>server.close(resolve));}
