import {createHash,createPublicKey} from 'node:crypto';

export const LEARNER_GRAPH_EVIDENCE='/api/graph-federation/v1/evidence';
export const LEARNER_GRAPH_KIND=Object.freeze({
  outboundAssignment:'foxxi-learner-out-assignment-v1',
  outboundConsent:'foxxi-learner-out-consent-v1',
  inboundGrant:'foxxi-learner-in-grant-v1', inboundPeer:'foxxi-learner-in-peer-v1',
  replay:'foxxi-learner-proof-replay-v1',
});
const VERSION='foxxi-learner-proof/1';
const R=/^[A-Za-z0-9_-]{1,128}$/, HANDLE=/^[A-Za-z0-9_-]{32,64}$/, HEX=/^[a-f0-9]{64}$/;
const SCOPES=['tenantId','peerId','ltiIssuer','ltiClientId','ltiDeploymentId','ltiContextId','ltiResourceLinkId','sourceId','revision'];
const SRC=['tenant','issuer','client','deployment','context','resource','source','revision','section','passage'];
const BODY=['sourceId','revision','sectionId','question'];
const A=['schema','state','identityIssuer','actor','placement','selection','scope','section','grantId','epoch','issuedAt','expires'];
const C=['schema','state','grantId','identityIssuer','actor','placement','selection','scope','section','assignmentEpoch','epoch',
  'machineIssuer','kid','keyFingerprint','sourceOrigin','sourceGeneration','profile','mappings','issuedAt','expires'];
const P=['schema','state','grantId','localIdentityIssuer','localActor','localKey','localActorGeneration','nativeAssignmentEpoch',
 'matchingPeerReceipt','ownerGrantReceipt','revisionDigest','scope','registeredMachine','registeredKeyId','registeredFingerprint',
 'peerGeneration','grantGeneration','profile','trustedTitle','issuedAt','expires'];
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(i=>Object.hasOwn(x,i));
const equal=(a,b,k)=>!!a&&!!b&&k.every(i=>Object.hasOwn(a,i)&&Object.hasOwn(b,i)&&a[i]===b[i]);
const text=(s,max=512)=>typeof s==='string'&&s.length>0&&s.length<=max&&s===s.trim()&&!/[\x00-\x1f\x7f]/.test(s);
const id=s=>typeof s==='string'&&R.test(s);
const indexed=s=>typeof s==='string'&&HANDLE.test(s);
const digest=s=>typeof s==='string'&&HEX.test(s);
const ticks=t=>Number.isSafeInteger(t)&&t>=0;
const epoch=t=>ticks(t)&&t>0;
const active=(r,t)=>ticks(t)&&ticks(r.issuedAt)&&ticks(r.expires)&&r.issuedAt<=t&&t<r.expires;
const clone=structuredClone;
const dateEqual=(p,now)=>p&&active(p,now)&&p.state==='active';
const h=(value)=>createHash('sha256').update(value).digest('hex');
export function learnerGraphRecordKey(kind,tenant,...keys){return h(JSON.stringify([VERSION,kind,tenant,...keys]));}
const fp=(key)=>{try{
  if(key?.asymmetricKeyType!=='ed25519')return null;
  return h(key.export({type:'spki',format:'der'}));
}catch{return null;}};
const signedKeyMatches=(key,pub,wanted)=>{try{return pub?.type==='public'&&fp(pub)===wanted&&fp(createPublicKey(key))===wanted;}catch{return false;}};
function origin(s){try{const p=new URL(s);return p.protocol==='https:'&&p.origin===s;}catch{return false;}}
function exactHttps(s){try{const p=new URL(s);return text(s)&&p.protocol==='https:'&&!p.search&&!p.hash&&!p.username&&!p.password&&(p.origin===s||p.href===s);}catch{return false;}}
const scoped=s=>exact(s,SCOPES)&&SCOPES.every(k=>text(s[k]))&&exactHttps(s.ltiIssuer)&&id(s.sourceId)&&id(s.revision);
const sectionScope=s=>exact(s,SRC)&&SRC.every(k=>text(s[k]))&&exactHttps(s.issuer)&&['source','revision','section','passage'].every(k=>id(s[k]));
const getKey=(kind,tenant,...parts)=>learnerGraphRecordKey(kind,tenant,...parts);

function io(c){
 const store=()=>c.nativeFor(c.tenant);
 const get=async(kind,...parts)=>{const n=store();return n?.getResource ? n.getResource(kind,getKey(kind,c.tenant,...parts)):null;};
 return {store,get};
}
function shapeMappings(m,bound){
 if(!Array.isArray(m)||m.length!==1)return false;
 const x=m[0];
 return exact(x,['sourceId','revision','wireSectionId','courseId','moduleId','targetSectionId','passageIds'])&&
  x.sourceId===bound.scope.sourceId&&x.revision===bound.scope.revision&&x.wireSectionId===bound.section&&
  ['courseId','moduleId','targetSectionId'].every(k=>id(x[k]))&&
  Array.isArray(x.passageIds)&&x.passageIds.length===1&&typeof x.passageIds[0]==='string'&&
  /^[A-Za-z0-9_-]{1,80}(?::[0-9]{1,8})?$/.test(x.passageIds[0]);
}
const generation=(a,c)=>h(JSON.stringify([a.epoch,a.identityIssuer,a.actor,a.placement,a.selection,a.grantId,
 SCOPES.map(k=>a.scope[k]),a.section,a.issuedAt,a.expires,c.epoch,c.assignmentEpoch,c.machineIssuer,c.kid,c.keyFingerprint,c.sourceOrigin,
 c.sourceGeneration,c.profile,c.issuedAt,c.expires,SCOPES.map(k=>c.scope[k]),c.section,c.mappings.map(m=>[
 m.sourceId,m.revision,m.wireSectionId,m.courseId,m.moduleId,m.targetSectionId,m.passageIds])]));
/** No shared scope-only evidence function survives. Caller receives an in-process closure for one
 * previously verified local identity and one frozen assignment, never a browser ID or token. */
export function composeLearnerBoundReceiver(c){
 if(c?.enabled!==true||!text(c.tenant)||!exactHttps(c.identityIssuer)||!origin(c.sourceOrigin)||
    !origin(c.machineIssuer)||c.machineIssuer===c.sourceOrigin||!id(c.kid)||!digest(c.keyFingerprint)||
    ![c.nativeFor,c.clock,c.makeSignedEvidenceClient,c.transport].every(f=>typeof f==='function')||
    c.signingKey?.type!=='private'||!signedKeyMatches(c.signingKey,c.verificationKey,c.keyFingerprint)||
    c.profile!=='meridian-canonical-course-url-v1')return null;
 const {get}=io(c);
 async function bound(actor,loc){
  if(!actor||actor.issuer!==c.identityIssuer||actor.tenantId!==c.tenant||!id(actor.subject)||!text(actor.sessionEpoch,256)||
    !exact(loc,['placement','selection'])||!id(loc.placement)||!id(loc.selection))return null;
  const a=await get(LEARNER_GRAPH_KIND.outboundAssignment,actor.issuer,actor.subject,loc.placement,loc.selection);
  if(!exact(a,A)||a.schema!==VERSION||a.identityIssuer!==actor.issuer||a.actor!==actor.subject||a.placement!==loc.placement||
    a.selection!==loc.selection||!dateEqual(a,c.clock())||!epoch(a.epoch)||!scoped(a.scope)||a.scope.tenantId!==c.tenant||
    !id(a.section)||!indexed(a.grantId))return null;
  const g=await get(LEARNER_GRAPH_KIND.outboundConsent,a.grantId);
  if(!exact(g,C)||g.schema!==VERSION||!dateEqual(g,c.clock())||!epoch(g.epoch)||!epoch(g.sourceGeneration)||
    g.assignmentEpoch!==a.epoch||!equal(g,a,['grantId','identityIssuer','actor','placement','selection','section'])||
    !scoped(g.scope)||!equal(a.scope,g.scope,SCOPES)||g.machineIssuer!==c.machineIssuer||g.kid!==c.kid||
    g.keyFingerprint!==c.keyFingerprint||g.sourceOrigin!==c.sourceOrigin||g.profile!==c.profile||!shapeMappings(g.mappings,a))return null;
  return {a:clone(a),g:clone(g),tag:generation(a,g)};
 }
 return Object.freeze({resolve:async(actor,loc)=>{
  try{
   const own=Object.freeze({...actor}), request=Object.freeze({...loc}), live=await bound(own,request);
   if(!live)return null;
   const client=c.makeSignedEvidenceClient({enabled:true,key:c.signingKey,kid:c.kid,nowSec:()=>Math.floor(c.clock()/1000),
    authorize:async(scope,action)=>{
      if(action!=='evidence'||!equal(scope,live.a.scope,SCOPES))return null;
      const check=await bound(own,request);
      if(check?.tag!==live.tag)return null;
      return {id:check.g.grantId,action:'evidence',issuer:check.g.machineIssuer,
        scope:clone(check.a.scope),expiresAt:Math.floor(Math.min(check.g.expires,check.a.expires)/1000),
        links:{enabled:true,origin:check.g.sourceOrigin,mappings:clone(check.g.mappings)}};
    },
    transport:async(target,init)=>{
      if(target!==c.sourceOrigin+LEARNER_GRAPH_EVIDENCE)throw Error('unregistered graph destination');
      return c.transport(target,init);
    }});
   return Object.freeze({generation:live.tag,providerOrigin:live.g.sourceOrigin,
     placement:Object.freeze({scope:Object.freeze({...live.a.scope}),sectionId:live.a.section}),
     evidence:async(scope,section,q)=>{
       if(!equal(scope,live.a.scope,SCOPES)||section!==live.a.section)throw Error('graph binding changed');
       return client.evidence(scope,section,q);
     }});
  }catch{return null;}
 }});
}
function nonceConsumer(c){
 const {store}=io(c), deny=Symbol('nonce already spent');
 const identity=[c.audience,c.machineIssuer,c.kid,c.keyFingerprint,c.peerGeneration];
 return async ({issuer,kid,jti,exp})=>{
  try{
   if(issuer!==c.machineIssuer||kid!==c.kid||typeof jti!=='string'||!/^[A-Za-z0-9_-]{22,86}$/.test(jti)||!ticks(exp))return false;
   const n=store();
   if(!n||typeof n.updateResource!=='function')return false;
   const d=h(jti);
   return await n.updateResource(LEARNER_GRAPH_KIND.replay,getKey(LEARNER_GRAPH_KIND.replay,c.tenant,...identity),prior=>{
    const now=Math.floor(c.clock()/1000);
    if(!ticks(now)||exp<=now||exp>now+35)throw deny;
    if(prior!==null&&(!exact(prior,['schema','maxClock','nonces'])||prior.schema!==VERSION||!ticks(prior.maxClock)||
        now+5<prior.maxClock||!Array.isArray(prior.nonces)||prior.nonces.length>256||
        prior.nonces.some(x=>!exact(x,['key','end'])||!digest(x.key)||!ticks(x.end))||
        new Set(prior.nonces.map(x=>x.key)).size!==prior.nonces.length))throw deny;
    // Keep all still-retained signatures, even during current wall-clock drift.
    const retained=(prior?.nonces??[]).filter(x=>now<x.end);
    if(retained.length>=256||retained.some(x=>x.key===d))throw deny;
    return {value:{schema:VERSION,maxClock:Math.max(now,prior?.maxClock??0),nonces:[...retained,{key:d,end:exp+15}]},result:true};
   });
  }catch{return false;}
 };
}
/** Dedicated peer machine evidence path; separate from ordinary viewer, generic maps and LTI. */
export function composeLearnerBoundProvider(c){
 if(c?.enabled!==true||!text(c.tenant)||!origin(c.audience)||!origin(c.machineIssuer)||c.audience===c.machineIssuer||
  !exactHttps(c.localIdentityIssuer)||!origin(c.viewerOrigin)||c.registeredKey?.type!=='public'||
  !id(c.kid)||fp(c.registeredKey)!==c.keyFingerprint||!digest(c.keyFingerprint)||!epoch(c.peerGeneration)||
  ![c.nativeFor,c.clock,c.verifyGraphProof,c.readCurrentLocalActor,c.readProtected,c.authorizeProtected,c.supportsAnswer].every(f=>typeof f==='function')||
  c.profile!=='foxxi-citations-explicit-passage-v1')return null;
 const {get}=io(c), consume=nonceConsumer(c);
 async function grant(grantId, body){
   if(!indexed(grantId))return null;
   const peer=await get(LEARNER_GRAPH_KIND.inboundPeer,c.audience,c.machineIssuer,c.kid,c.keyFingerprint);
   if(!exact(peer,['schema','state','audience','machineIssuer','keyId','keyFingerprint','generation','issuedAt','expires'])||
      peer.schema!==VERSION||!dateEqual(peer,c.clock())||peer.audience!==c.audience||peer.machineIssuer!==c.machineIssuer||
      peer.keyId!==c.kid||peer.keyFingerprint!==c.keyFingerprint||peer.generation!==c.peerGeneration)return null;
   const p=await get(LEARNER_GRAPH_KIND.inboundGrant,grantId);
   if(!exact(p,P)||p.schema!==VERSION||!dateEqual(p,c.clock())||p.grantId!==grantId||
     p.localIdentityIssuer!==c.localIdentityIssuer||!id(p.localActor)||typeof p.localKey!=='string'||!/^0x[a-f0-9]{40}$/.test(p.localKey)||
     !epoch(p.localActorGeneration)||!epoch(p.nativeAssignmentEpoch)||!id(p.matchingPeerReceipt)||!id(p.ownerGrantReceipt)||
     !digest(p.revisionDigest)||!sectionScope(p.scope)||p.scope.tenant!==c.tenant||
     p.registeredMachine!==c.machineIssuer||p.registeredKeyId!==c.kid||p.registeredFingerprint!==c.keyFingerprint||
     p.peerGeneration!==c.peerGeneration||!epoch(p.grantGeneration)||p.profile!==c.profile||!text(p.trustedTitle,300)||
     body.sourceId!==p.scope.source||body.revision!==p.scope.revision||body.sectionId!==p.scope.section)return null;
   return clone(p);
 }
 const sameGrant=(a,b)=>equal(a,b,P.filter(k=>k!=='scope'))&&equal(a.scope,b.scope,SRC);
 const generic={status:404,json:{error:'not_found'}};
 const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
 const reply=(status,json)=>({status,headers,json});
 return async req=>{
  try{
   if(req.method!=='POST'||req.path!==LEARNER_GRAPH_EVIDENCE||!req.bodyBytes||req.bodyBytes.length>4096)return reply(generic.status,generic.json);
   const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(req.bodyBytes));
   if(!exact(body,BODY)||!BODY.slice(0,3).every(k=>id(body[k]))||typeof body.question!=='string'||
      body.question.length>500||!body.question.trim())return reply(generic.status,generic.json);
   const verify=c.verifyGraphProof({audience:c.audience,nowSec:()=>Math.floor(c.clock()/1000),consume,
     lookup:async({issuer,kid,grantId})=>{
       if(issuer!==c.machineIssuer||kid!==c.kid)return null;
       const p=await grant(grantId,body);
       if(!p)return null;
       const s=p.scope;
       return {key:c.registeredKey,proof:{grantId,binding:{issuer,tenant:s.tenant,client:s.client,deployment:s.deployment,resourceLink:s.resource,
         sourceId:s.source,revision:s.revision},trusted:p}};
     }});
   const proof=await verify(req);
   if(!proof?.trusted)return reply(generic.status,generic.json);
   const first=proof.trusted, s=first.scope;
   const actor=async()=>{
     const fresh=await grant(first.grantId,body);
     if(!sameGrant(first,fresh))return null;
     // This comes from the source product's independently maintained native
     // identity receipt. An opaque machine proof is not an ordinary sign-in.
     const who=await c.readCurrentLocalActor({tenant:c.tenant,identityIssuer:fresh.localIdentityIssuer,subject:fresh.localActor});
     if(!who||who.tenantId!==c.tenant||who.issuer!==fresh.localIdentityIssuer||who.subject!==fresh.localActor||
       who.key!==fresh.localKey||who.generation!==fresh.localActorGeneration||who.active!==true)return null;
     return {tenantId:who.tenantId,issuer:who.issuer,subject:who.subject,key:who.key,sessionEpoch:'source-identity-'+who.generation};
   };
   const loc={source:s.source,revision:s.revision,section:s.section,passage:s.passage};
   const pin={pinDigest:first.revisionDigest,peerReceipt:first.matchingPeerReceipt,grantReceipt:first.ownerGrantReceipt,assignmentEpoch:first.nativeAssignmentEpoch,
    ltiIssuer:s.issuer,ltiClient:s.client,ltiDeployment:s.deployment,ltiContext:s.context,ltiResource:s.resource};
   const excerpt=await c.readProtected(actor,loc,pin);
   if(!excerpt||typeof excerpt.excerpt!=='string'||excerpt.excerpt.length>1600||!excerpt.excerpt.trim())return reply(generic.status,generic.json);
   // Source-owned scoped matching only; no raw content is sent to own instrumentation.
   const support=c.supportsAnswer(body.question,excerpt.excerpt);
   if(!await c.authorizeProtected(actor,loc,pin))return reply(generic.status,generic.json);
   const common={schema:'course-graph/v1',sourceId:s.source,revision:s.revision};
   if(support!==true)return reply(200,{...common,status:'no-evidence',answer:'No matching passage was available.',citations:[]});
   return reply(200,{...common,status:'grounded',answer:excerpt.excerpt,citations:[{sourceId:s.source,revision:s.revision,sectionId:s.section,
     passageId:s.passage,title:first.trustedTitle,href:'/citations/'+[s.source,s.revision,s.section,s.passage].join('/'),excerpt:excerpt.excerpt}]});
  }catch{return reply(generic.status,generic.json);}
 };
}


/** No HTTP endpoint. Call only from the authenticated, independently approved pairing worker.
 * The approval callback must return the existing server-owned profile, never echo user fields.
 * This fixes the source opaque ID to an immutable local actor/revision assignment and owner receipt.
 * No previous identifier, including a tombstone, can be granted again. */
export function createPrivateLearnerGrantLedger(c){
 if(c?.enabled!==true||!text(c.tenant)||typeof c.nativeFor!=='function'||
    typeof c.clock!=='function'||typeof c.readApprovedPairing!=='function'||typeof c.readApprovedWithdrawal!=='function')return null;
 const {store}=io(c), reject=Symbol('private grant denied');
 return Object.freeze({
  issue:async ticket=>{
   try{
    const data=await c.readApprovedPairing(ticket);
    const fields=P.filter(k=>!['schema','state','issuedAt','grantGeneration'].includes(k));
    if(!exact(data,fields)||!indexed(data.grantId)||!sectionScope(data.scope)||data.scope.tenant!==c.tenant||!id(data.localActor)||
       !/^0x[a-f0-9]{40}$/.test(data.localKey)||!exactHttps(data.localIdentityIssuer)||!origin(data.registeredMachine)||
       ![data.registeredKeyId,data.matchingPeerReceipt,data.ownerGrantReceipt].every(id)||
       ![data.localActorGeneration,data.nativeAssignmentEpoch,data.peerGeneration].every(epoch)||
       ![data.registeredFingerprint,data.revisionDigest].every(digest)||
       data.profile!=='foxxi-citations-explicit-passage-v1'||!text(data.trustedTitle,300)||
       !ticks(data.expires))return null;
    // The verified pairing record owns the once-generated random 192-bit handle.
    // Reusing a private pairing ticket targets the same CAS key and cannot mint a second grant.
    const grantId=data.grantId, n=store();
    if(!n)return null;
    return await n.updateResource(LEARNER_GRAPH_KIND.inboundGrant,getKey(LEARNER_GRAPH_KIND.inboundGrant,c.tenant,grantId),prior=>{
       const at=c.clock();
       if(prior!==null||!ticks(at)||data.expires<=at||data.expires-at>60*60_000)throw reject;
       return {value:{...clone(data),schema:VERSION,grantId,state:'active',issuedAt:at,grantGeneration:1},result:{grantId}};
    });
   }catch{return null;}
  },
  withdraw:async ticket=>{
   try{
    const g=await c.readApprovedWithdrawal(ticket);
    if(!exact(g,['grantId','expectedGeneration','tenant'])||g.tenant!==c.tenant||!indexed(g.grantId)||!epoch(g.expectedGeneration))return false;
    const n=store();
    if(!n)return false;
    return await n.updateResource(LEARNER_GRAPH_KIND.inboundGrant,getKey(LEARNER_GRAPH_KIND.inboundGrant,c.tenant,g.grantId),p=>{
       if(!exact(p,P)||p.schema!==VERSION||p.grantId!==g.grantId||p.state!=='active'||
         p.grantGeneration!==g.expectedGeneration||p.grantGeneration===Number.MAX_SAFE_INTEGER)throw reject;
       return {value:{...p,state:'revoked',grantGeneration:p.grantGeneration+1},result:true};
    });
   }catch{return false;}
  },
 });
}

