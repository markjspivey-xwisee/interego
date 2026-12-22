/** Isolated QA operator support. No production route imports this module.
 * No defaults to public pods, demo profiles or local subject derivation. */
import {isDeepStrictEqual as same} from 'node:util';
import {getAddress} from 'ethers';
import {recoverSignedRequest} from './auth.ts';
import {assertSafeFetchTarget} from './ssrf-guard.ts';
import {directEnrollment,validateStage} from './private-citation-stage.mjs';
import {deriveAdminKeyPair,publishTenantDirectory,publishAssignmentPolicies,
  publishEnrollmentEventStream} from './tenant-publisher.ts';
import {fetchFreshCitationSection} from './tenant-fetcher.ts';

const check = value=>{if(!value) throw Error('QA enrollment unavailable');};
const iso = ms=>new Date(ms).toISOString();
const roles=['operator','owner','learner'];
const names=['TenantDirectory','AssignmentPolicySet','EnrollmentEventStream'];
const manifest='.well-known/context-graphs';
const paths=['tenant-directory','assignment-policies','enrollment-events'].flatMap(x=>[
  'foxxi/'+x+'-graph.envelope.jose.json','foxxi/'+x+'.ttl']).concat(manifest);
const urlOf = x=>typeof x==='string'?x:x instanceof URL?x.href:x.url;
const qa = origin=>{
  const u=new URL(origin);
  check(u.origin===origin && u.protocol==='https:' && u.hostname.split('.').includes('qa') &&
    !/(^|\.)(xwisee\.com|ai\.studio|invalid)$/.test(u.hostname));
};
function separate(tokens){
  check(new Set(tokens).size===tokens.length &&
    tokens.every(t=>typeof t==='string' && /^[A-Za-z0-9._~+/-]{20,16384}={0,2}$/.test(t)));
}
async function send(transport,url,cap,method='GET',accept='application/json',object){
  await assertSafeFetchTarget(url);
  const headers=new Headers({Accept:accept,'Cache-Control':'no-cache, no-store'});
  if(cap) headers.set('Authorization','Bearer '+cap);
  if(object){
    headers.set('If-None-Match','*');
    headers.set('Content-Type',object.type);
  }
  const r=await transport(url,{method,headers,body:object?.body,credentials:'omit',
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)});
  check(!r.redirected && (!r.url||r.url===url) && (r.status<300 || r.status>=400));
  return r;
}
async function protectedOnly(transport,url){
  const r=await send(transport,url,null);
  await r.body?.cancel();
  check(r.status===401 || r.status===403);
}
export function qaStorage(c,env,transport=globalThis.fetch){
  validateStage(c,Date.now());
  const gate=env.FOXXI_QA_GATE_ORIGIN;
  qa(gate);
  check(new URL(c.tenantPod).origin===gate && ![c.viewerOrigin,c.identityIssuer,c.peerOrigin].includes(gate));
  const dir=env.FOXXI_QA_DIRECTORY_READ,seed=env.FOXXI_ADMIN_KEY_SEED;
  separate([dir]);
  check(typeof seed==='string' && seed.length>=32 && seed!==dir);
  const urls=paths.map(path=>c.tenantPod+path);
  const get=(allowed,cap)=>async (input,init={})=>{
    validateStage(c,Date.now());
    const url=urlOf(input);
    check((init.method??input?.method??'GET')==='GET' && !init.body && allowed.includes(url));
    return send(transport,url,cap,'GET',new Headers(init.headers).get('accept')??'*/*');
  };
  const config={podUrl:c.tenantPod,forceClosed:true,authoritativeSource:'did:web:'+new URL(gate).hostname,
    adminKeyPair:deriveAdminKeyPair(seed),fetch:get(urls,dir)};
  const readSection=kind=>fetchFreshCitationSection(config,kind);
  async function readEnrollment(){
    const [directory,policies,events]=await Promise.all(names.map(readSection));
    const result={directory,policies,events};
    validateStage(c,Date.now());
    check(directEnrollment(c,result,Date.now()));
    return result;
  }
  return {readSection,readEnrollment,async reader(){
    const src=env.FOXXI_QA_AUTHOR_READ;
    separate([dir,src,env.FOXXI_LRS_NATIVE_CAPABILITY]);
    check(!env.FOXXI_QA_DIRECTORY_CREATE && ![dir,src,env.FOXXI_LRS_NATIVE_CAPABILITY].includes(env.FOXXI_CITATION_GATEWAY_TOKEN));
    const author=c.ownPod+'foxxi-lattice/shared-lattice.holon.json';
    const native=gate+'/citation-lrs/';
    check(env.FOXXI_LRS_NATIVE_POD_URL===native && native!==c.tenantPod && native!==c.ownPod &&
      env.FOXXI_LRS_NATIVE_REQUIRE_SIGNED_HEAD==='1');
    // Do not send a credential or read private data to check the unauthenticated gate.
    for(const url of [...urls,author,native+'foxxi/lrs/native/head']) await protectedOnly(transport,url);
    return get([author],src);
  }};
}

/** Read an empty selection through the signed native client. No ready() write probe. */
export async function confirmHead(c,client){
  validateStage(c,Date.now());
  const pod=new URL(c.tenantPod).origin+'/citation-lrs/';
  await assertSafeFetchTarget(pod);
  const head=await client.readHeadRecords([]);
  check(head.scope.pod===pod && head.scope.headUrl===pod+'foxxi/lrs/native/head' &&
    !!head.revision && head.reference?.revision===head.revision &&
    head.records.size===0 && same(head.selectedRecordKeys,[]));
  validateStage(c,Date.now());
}

async function account(c,role,identity,token,transport){
  const {subject,webId}=c[role];
  const wallet=getAddress(webId.slice('did:ethr:'.length));
  check(webId==='did:ethr:'+wallet && subject==='u-eth-'+wallet.toLowerCase().slice(2,14));
  async function summary(path){
    const r=await send(transport,identity+path,token);
    check(r.status===200 && /^application\/json\b/i.test(r.headers.get('content-type')??''));
    const row=await r.json();
    check(row.userId===subject);
    return row;
  }
  const me=await summary('/me');
  const pod=new URL(c.tenantPod).origin+'/'+subject+'/';
  check(me.podUrl===pod && pod!==c.tenantPod && (role!=='owner'||pod===c.ownPod) &&
    me.webId===identity+'/users/'+subject+'/profile#me' && !Object.hasOwn(me,'provisionalPlay') &&
    Date.parse(me.tokenExpiresAt)>=c.end);
  const methods=await summary('/auth-methods/me');
  check(Array.isArray(methods.walletAddresses) && methods.walletAddresses.length===1 &&
    getAddress(methods.walletAddresses[0])===wallet);
  return {user_id:subject,web_id:webId,wallet_address:wallet,status:'active'};
}

// Build the publisher's real encrypted descriptors in memory. Its replacement
// DELETEs never reach a pod. Send only create-if-absent objects, manifest last.
async function prepare(c,seed,facts){
  const files=new Map();
  const config={podUrl:c.tenantPod,authoritativeSource:'did:web:'+new URL(c.tenantPod).hostname,
    adminWebId:c.operator.webId,adminKeySeed:seed,
    fetch:async(input,init={})=>{
      const url=urlOf(input);
      check(url.startsWith(c.tenantPod));
      const path=url.slice(c.tenantPod.length);
      if(init.method==='DELETE')return new Response(null,{status:404});
      check(paths.includes(path));
      if(init.method==='PUT'){
        check((!files.has(path)||path===manifest) && typeof init.body==='string');
        files.set(path,{body:init.body,type:new Headers(init.headers).get('content-type')});
        return new Response(null,{status:201});
      }
      check((init.method??'GET')==='GET');
      const x=files.get(path);
      return x?new Response(x.body,{headers:{'Content-Type':x.type,ETag:'"local"'}}):new Response(null,{status:404});
    }};
  await publishTenantDirectory(facts.directory,config);
  await publishAssignmentPolicies(facts.policies,config);
  await publishEnrollmentEventStream(facts.events,config);
  check(paths.every(path=>files.get(path)?.body && files.get(path)?.type));
  return files;
}

export async function provision(c,env,{sessions,approval},transport=globalThis.fetch){
  const storage=qaStorage(c,env,transport);
  const identity=env.FOXXI_QA_IDENTITY_ORIGIN;
  qa(identity);
  check(![env.FOXXI_QA_GATE_ORIGIN,c.identityIssuer,c.peerOrigin,c.viewerOrigin].includes(identity) &&
    !env.FOXXI_LRS_NATIVE_CAPABILITY && !env.FOXXI_QA_AUTHOR_READ && !env.FOXXI_CITATION_GATEWAY_TOKEN &&
    !env.FOXXI_BRIDGE_PRIVATE_KEY && /^\/qa-[a-z0-9-]{8,56}\/$/.test(new URL(c.tenantPod).pathname));
  const writer=env.FOXXI_QA_DIRECTORY_CREATE,reader=env.FOXXI_QA_DIRECTORY_READ;
  separate([writer,reader,...roles.map(k=>sessions[k])]);
  check(same(Object.keys(approval).sort(),['_signature','_signed_payload']));
  const signed=recoverSignedRequest(approval);
  const signer=c.operator.webId.slice('did:ethr:'.length);
  check(signed.ok && !signed.sessionKey && signed.signer===signer);
  const timestamp=signed.payload.timestamp;
  check(same(signed.payload,{action:'create-qa-enrollment',service:c.identityIssuer+'/private/citation-enrollment',
    agent_id:'did:ethr:'+signer.toLowerCase(),timestamp,identity,scope:c}));
  const at=Date.parse(timestamp);
  const fresh=()=>{
    const now=Date.now();
    validateStage(c,now);
    check(iso(at)===timestamp && at>=c.start && at<=now && now-at<=60000);
  };
  fresh();
  // Both authorizations are issued to a single disposable pod by the QA gate.
  // 401/403, ambiguous absence, a prior manifest or even one partial object blocks creation.
  for(const path of [manifest,...paths.slice(0,-1)]){
    const url=c.tenantPod+path;
    await protectedOnly(transport,url);
    const r=await send(transport,url,reader);
    await r.body?.cancel();
    check(r.status===404);
  }
  const users=await Promise.all(roles.map(role=>account(c,role,identity,sessions[role],transport)));
  const facts={directory:{users,groups:[{group_id:c.groupId,member_ids:[c.learner.subject]}]},
    policies:[{enabled:true,policy_id:c.policyId,course_id:c.courseId,audience_group_id:c.groupId}],
    events:[{event_id:c.eventId,user_id:c.learner.subject,policy_id:c.policyId,course_id:c.courseId,
      assigned_at:timestamp,due_at:iso(c.end),status:'pending'}]};
  check(directEnrollment(c,facts,Date.now()));
  const files=await prepare(c,env.FOXXI_ADMIN_KEY_SEED,facts);
  for(const path of paths){
    fresh();
    const response=await send(transport,c.tenantPod+path,writer,'PUT','*/*',files.get(path));
    await response.body?.cancel();
    check(response.status===201);
  }
  for(const path of paths)await protectedOnly(transport,c.tenantPod+path);
  check(same(await storage.readEnrollment(),facts));
  return {enrollment:'verified',consentGranted:false};
}

/**
 * One-shot, owner-signed fictional authoring for a disposable QA pod only.
 * Receives no grant, publication, gateway, native LRS or directory write authority.
 * The private stage never starts the ordinary multi-route bridge to create a course.
 */
export async function authorQa(c,env,{session,approval},transport=globalThis.fetch){
  const storage=qaStorage(c,env,transport);
  const identity=env.FOXXI_QA_IDENTITY_ORIGIN;
  qa(identity);
  const read=env.FOXXI_QA_AUTHOR_READ,write=env.FOXXI_QA_AUTHOR_WRITE;
  separate([session,read,write,env.FOXXI_QA_DIRECTORY_READ]);
  check(![env.FOXXI_QA_GATE_ORIGIN,c.identityIssuer,c.peerOrigin,c.viewerOrigin].includes(identity) &&
    /^\/qa-[a-z0-9-]{8,56}\/$/.test(new URL(c.tenantPod).pathname) &&
    !env.FOXXI_POD_WRITE_SECRET && !env.FOXXI_GATE_INTERNAL_URL && !env.FOXXI_QA_DIRECTORY_CREATE &&
    !env.FOXXI_LRS_NATIVE_CAPABILITY && !env.FOXXI_CITATION_GATEWAY_TOKEN && !env.FOXXI_BRIDGE_PRIVATE_KEY &&
    typeof env.FOXXI_WALLET_SEED==='string' && env.FOXXI_WALLET_SEED.length>=32 &&
    env.FOXXI_WALLET_SEED===process.env.FOXXI_WALLET_SEED &&
    new Set([session,read,write,env.FOXXI_QA_DIRECTORY_READ,env.FOXXI_WALLET_SEED,env.FOXXI_ADMIN_KEY_SEED]).size===6);
  check(same(Object.keys(approval).sort(),['_signature','_signed_payload']));
  const signed=recoverSignedRequest(approval);
  const signer=c.owner.webId.slice('did:ethr:'.length);
  check(signed.ok && !signed.sessionKey && signed.signer===signer);
  const {timestamp,previous,title,scoId,body}=signed.payload;
  check(same(signed.payload,{action:'author-qa-course',service:c.identityIssuer+'/private/citation-author',
    agent_id:'did:ethr:'+signer.toLowerCase(),timestamp,scope:c,identity,previous,title,scoId,body}));
  const etag=x=>typeof x==='string' && /^"[A-Za-z0-9_.:-]{1,128}"$/.test(x);
  check((previous===null||etag(previous)) && typeof title==='string' && title.trim() && title.length<=120 &&
    typeof scoId==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(scoId) &&
    typeof body==='string' && body.trim() && body.length<=4000);
  const fresh=()=>{
    const now=Date.now(),at=Date.parse(timestamp);
    validateStage(c,now);
    check(iso(at)===timestamp && at>=c.start && at<=now && now-at<=60000);
  };
  const url=c.ownPod+'foxxi-lattice/shared-lattice.holon.json';
  fresh();
  await protectedOnly(transport,url);
  await account(c,'owner',identity,session,transport);
  await storage.readEnrollment();
  // Reading the encrypted owner object is necessary to preserve its prior atoms.
  // A reader cannot PUT. A writer cannot replace without the owner's exact signed ETag.
  let attempted=false,written=false,observed,after;
  const scoped=async(input,init={})=>{
    fresh();
    const method=init.method??'GET';
    check(urlOf(input)===url && ['GET','HEAD','PUT'].includes(method));
    await assertSafeFetchTarget(url);
    const h=new Headers(init.headers);
    check(!h.has('Authorization') && !h.has('cookie'));
    const headers=new Headers({Accept:'application/json','Cache-Control':'no-store'});
    const put=method==='PUT';
    if(put){
      check(!attempted && observed===previous && typeof init.body==='string' &&
        h.get('Content-Type')==='application/json' &&
        h.get('If-None-Match')===(previous===null?'*':null) && h.get('If-Match')===previous);
      attempted=true;
      await storage.readEnrollment();
      await account(c,'owner',identity,session,transport);
      await protectedOnly(transport,url);
      headers.set('Content-Type','application/json');
      headers.set(previous===null?'If-None-Match':'If-Match',previous??'*');
    }else check(!init.body);
    fresh();
    headers.set('Authorization','Bearer '+(put?write:read));
    const r=await transport(url,{method,headers,body:put?init.body:undefined,credentials:'omit',
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4000)});
    check(!r.redirected && (!r.url||r.url===url));
    if(put){
      check(previous===null?r.status===201:[200,204].includes(r.status));
      written=true;
    }else{
      const tag=r.status===404?null:r.headers.get('etag');
      check(r.status===404 || (r.status===200 && etag(tag)));
      if(!written){check(previous===tag);observed=tag}
      else {check(tag!==null && tag!==previous);after=tag}
    }
    return r;
  };
  const {composeIntoSharedLattice,persistedLatticeArtifacts}=await import('./foundation-shared-lattice.ts');
  const snapshot=()=>persistedLatticeArtifacts(c.ownPod,'foxxi:Course','shared-lattice',scoped);
  const before=await snapshot();
  check(Array.isArray(before) && observed===previous && (previous===null?before.length===0:before.length>0) &&
    before.every(a=>a.content?.authoredBy===c.owner.webId && a.content.courseId===c.courseId));
  const content={courseId:c.courseId,title,authoredBy:c.owner.webId,masteryScore:0.7,scos:[{id:scoId,title,body}]};
  check(!before.some(a=>same(a.content,content)));
  const result=await composeIntoSharedLattice({podUrl:c.ownPod,agentDid:c.owner.webId,
    label:c.owner.subject,content,contentType:'foxxi:Course',publishDescriptor:false,fetch:scoped,
    terms:[c.owner.webId,'urn:foxxi:qa:authored',c.identityIssuer+'/courses/'+c.courseId]});
  check(written && result?.persisted===true);
  const rows=await snapshot();
  check(etag(after) && rows?.length===before.length+1 &&
    before.every(a=>rows.some(b=>same(a,b))));
  const matches=rows.filter(a=>same(a.content,content));
  check(matches.length===1 && !!matches[0].contentAtomUri);
  await protectedOnly(transport,url);
  fresh();
  const {createHash}=await import('node:crypto');
  return {authored:true,consentGranted:false,etag:after,contentAtomUri:matches[0].contentAtomUri,
    bodySha256:createHash('sha256').update(body,'utf8').digest('hex')};
}
