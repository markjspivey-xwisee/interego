import {createHash} from 'node:crypto';

const SCOPES=['tenantId','peerId','ltiIssuer','ltiClientId','ltiDeploymentId','ltiContextId','ltiResourceLinkId','sourceId','revision'];
const PEER=['tenant','issuer','audience','kid','fingerprint','client','deployment','context','resource'];
const LOC=['source','revision','section','passage'];
const HEX=/^[a-f0-9]{64}$/, KEY=/^0x[a-f0-9]{40}$/, RID=/^[a-zA-Z0-9_-]{1,128}$/;
const NATIVE='foxxi-native-graph-v1';
export const GRAPH_RECORD_KIND=Object.freeze({
  receiverAssignment:'foxxi-graph-receiver-assignment-v1', receiverConsent:'foxxi-graph-receiver-consent-v1',
  sourceAssignment:'foxxi-graph-source-assignment-v1', sourcePublication:'foxxi-graph-source-publication-v1',
});
export function graphNativeRecordKey(kind,...parts){
 return createHash('sha256').update(JSON.stringify([NATIVE,kind,...parts])).digest('hex');
}
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const yes=x=>x===true;
const text=(x,max=512)=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
const id=x=>typeof x==='string'&&RID.test(x);
const url=(x,origin=false)=>{
  if(!text(x))return false;
  try{const p=new URL(x);return p.protocol==='https:'&&!p.username&&!p.password&&!p.search&&!p.hash&&(origin?p.origin===x:(p.href===x||p.origin===x));}
  catch{return false;}
};
const tick=n=>Number.isSafeInteger(n)&&n>=0;
const active=(x,now)=>tick(now)&&tick(x.issuedAt)&&tick(x.expires)&&x.issuedAt<=now&&now<x.expires;
const select=(x,keys)=>Object.fromEntries(keys.map(k=>[k,x[k]]));
const equal=(x,y,keys)=>!!x&&!!y&&keys.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(y,k)&&x[k]===y[k]);
const scopeOk=s=>exact(s,SCOPES)&&SCOPES.every(k=>text(s[k]))&&url(s.ltiIssuer)&&id(s.sourceId)&&id(s.revision);
const locOk=l=>exact(l,LOC)&&LOC.every(k=>id(l[k]));
const peerOk=p=>exact(p,PEER)&&PEER.every(k=>text(p[k]))&&url(p.issuer)&&url(p.audience)&&HEX.test(p.fingerprint);
const PINS=['section','passage','resourceName','contentAtomUri','courseId','scoId','startUtf16','endUtf16','bodySha256'];
const validPin=p=>exact(p,PINS)&&id(p.section)&&id(p.passage)&&typeof p.resourceName==='string'&&
 /^[a-z0-9][a-z0-9-]{0,63}$/.test(p.resourceName)&&text(p.contentAtomUri,1024)&&text(p.courseId)&&text(p.scoId)&&
 typeof p.bodySha256==='string'&&HEX.test(p.bodySha256)&&tick(p.startUtf16)&&tick(p.endUtf16)&&p.endUtf16>p.startUtf16&&p.endUtf16-p.startUtf16<=1600;
export function authoredPublicationDigest(p){
 if(!p||![p.tenant,p.source,p.revision,p.owner,p.ownerKey].every(k=>text(k))||
   !KEY.test(p.ownerKey)||p.owner.toLowerCase()!=='did:ethr:'+p.ownerKey||
   p.provenance!=='native-authored-v1'||!Array.isArray(p.pins)||!p.pins.length||p.pins.length>8||
   p.pins.some(x=>!validPin(x)))return null;
 const ordered=p.pins.map(r=>PINS.map(k=>r[k])).sort((x,y)=>{const a=x[0]+'\n'+x[1],b=y[0]+'\n'+y[1];return a<b?-1:a>b?1:0;});
 if(new Set(ordered.map(x=>x[0]+'\n'+x[1])).size!==ordered.length)return null;
 return graphNativeRecordKey('native-authored-publication',p.tenant,p.source,p.revision,p.owner,p.ownerKey,p.provenance,ordered);
}
const schema='foxxi-graph-runtime/v1';
/** All ports are product-owned closures. Only the intended configured auth-private host, private
 * native namespaces, and dedicated signed graph transport may supply them. No caller-selected
 * URL/tenant/key, launch/grade permission, demo identity, sealed fallback or write route. */
export function composeFoxxiNativeGraph({
 enabled, tenant, audience, nativeFor, clock=Date.now, receiver, source,
}){
 if(!yes(enabled)||!text(tenant)||!url(audience,true)||typeof nativeFor!=='function'||typeof clock!=='function')return null;
 const native=()=>{const n=nativeFor(tenant);return n&&typeof n.getResource==='function'&&typeof n.updateResource==='function'?n:null;};
 const get=async(kind,...parts)=>{
   try{return await native()?.getResource(kind,graphNativeRecordKey(kind,tenant,...parts))??null;}catch{return null;}
 };
 const currentActor=(actor,needKey)=>actor&&actor.tenantId===tenant&&id(actor.subject)&&text(actor.sessionEpoch,256)&&
  (!needKey||typeof actor.key==='string'&&KEY.test(actor.key));
 let linkedAsk, protectedSource;

 // Receiver authority is not Foxxi's source consent: each directional ledger has a distinct kind.
 if(receiver&&url(receiver.origin,true)&&receiver.origin!==audience&&url(receiver.issuer,true)&&receiver.issuer!==receiver.origin&&
    id(receiver.kid)&&receiver.key?.type==='private'&&receiver.key.asymmetricKeyType==='ed25519'&&
    typeof receiver.makeSignedEvidenceClient==='function'&&typeof receiver.transport==='function'){
   async function consent(scope,action){
     if(action!=='evidence'||!scopeOk(scope)||scope.tenantId!==tenant)return null;
     const r=await get(GRAPH_RECORD_KIND.receiverConsent,...SCOPES.map(k=>scope[k]));
     if(!exact(r,['schema','state','epoch','scope','grantId','issuer','peerOrigin','signingKeyId','issuedAt','expires','mappings'])||
       r.schema!==schema||r.state!=='active'||!tick(r.epoch)||!scopeOk(r.scope)||!equal(r.scope,scope,SCOPES)||
       !id(r.grantId)||r.issuer!==receiver.issuer||r.peerOrigin!==receiver.origin||r.signingKeyId!==receiver.kid||
       !active(r,clock())||!Array.isArray(r.mappings)||r.mappings.length<1||r.mappings.length>128)return null;
     const out=[];
     for(const m of r.mappings){
       if(!exact(m,['sourceId','revision','wireSectionId','courseId','moduleId','targetSectionId','passageIds'])||
          !['sourceId','revision','wireSectionId','courseId','moduleId','targetSectionId'].every(k=>id(m[k]))||
          m.sourceId!==scope.sourceId||m.revision!==scope.revision||!Array.isArray(m.passageIds)||m.passageIds.length>128||
          !m.passageIds.length||new Set(m.passageIds).size!==m.passageIds.length||
          m.passageIds.some(p=>typeof p!=='string'||!/[A-Za-z0-9_-]/.test(p)||!/^([A-Za-z0-9_-]{1,80})(?::[0-9]{1,8})?$/.test(p)))return null;
       out.push({...m,passageIds:[...m.passageIds]});
     }
     if(new Set(out.map(m=>m.wireSectionId)).size!==out.length)return null;
     return {id:r.grantId,action:'evidence',scope:{...scope},issuer:r.issuer,expiresAt:Math.floor(r.expires/1000),
       links:{enabled:true,origin:r.peerOrigin,mappings:out},epoch:r.epoch};
   }
   const client=receiver.makeSignedEvidenceClient({enabled:true,nowSec:()=>Math.floor(clock()/1000),key:receiver.key,kid:receiver.kid,
     authorize:consent,transport:async(target,init)=>{
       if(target!==receiver.origin+'/api/graph-federation/v1/evidence')throw Error('unregistered graph endpoint');
       return receiver.transport(target,init);
     }});
   linkedAsk=Object.freeze({
     graph:Object.freeze({evidence:(scope,section,question)=>client.evidence(scope,section,question)}),
     resolve:async(actor,loc)=>{
       if(!currentActor(actor,false)||!exact(loc,['placement','selection'])||!id(loc.placement)||!id(loc.selection))return null;
       const r=await get(GRAPH_RECORD_KIND.receiverAssignment,actor.subject,loc.placement,loc.selection);
       if(!exact(r,['schema','tenant','subject','placement','selection','state','epoch','scope','section','grantId','issuedAt','expires'])||
          r.schema!==schema||r.tenant!==tenant||r.subject!==actor.subject||r.placement!==loc.placement||r.selection!==loc.selection||
          r.state!=='assigned'||!tick(r.epoch)||!scopeOk(r.scope)||r.scope.tenantId!==tenant||!id(r.section)||!active(r,clock()))return null;
       const g=await consent(r.scope,'evidence');
       if(!g||g.id!==r.grantId||!g.links.mappings.some(m=>m.wireSectionId===r.section))return null;
       return {generation:graphNativeRecordKey('receiver-generation',r.epoch,g.epoch,g.id),providerOrigin:g.links.origin,
         placement:{scope:select(r.scope,SCOPES),sectionId:r.section}};
     },
   });
 }
 // Source authority is a separate direction. Trust exact ordinary actor (which supplies a
 // verified wallet key). Assignment and publication are native rows, and mayRead retains the
 // previously tested independent prospective grant plus its pre/post live learner check.
 if(source&&typeof source.makeImmutableReader==='function'&&typeof source.readPersistedSource==='function'&&
    typeof source.makeAuthority==='function'&&url(source.ownPod)&&peerOk(source.fixedPeer)&&source.fixedPeer.tenant===tenant){
   async function publication(pin){
     if(!exact(pin,['source','revision','digest'])||!id(pin.source)||!id(pin.revision)||!HEX.test(pin.digest))return null;
     const p=await get(GRAPH_RECORD_KIND.sourcePublication,pin.source,pin.revision,pin.digest);
     if(!exact(p,['schema','tenant','source','revision','digest','provenance','owner','ownerKey','state','pins'])||
       p.schema!==schema||p.tenant!==tenant||!equal(p,pin,['source','revision','digest'])||
       p.state!=='immutable-verified'||authoredPublicationDigest(p)!==pin.digest)return null;
     return p;
   }
   const readOwnPublication=async input=>{
     const p=input?.tenant===tenant?await publication(input.pin):null;
     if(!p||p.ownerKey!==input.key||!text(input.did)||input.did.toLowerCase()!==p.owner.toLowerCase())return null;
     // Read immutable source proof before issuing consent. A request-scoped map
     // avoids fetching the same encrypted resource twice; it is never persisted.
     const fetched=new Map();
     for(const r of p.pins){
       const loc={source:p.source,revision:p.revision,section:r.section,passage:r.passage};
       const read=source.makeImmutableReader(async(bound,asked)=>bound.tenant===tenant&&bound.sourceId===p.source&&
         bound.revision===p.revision&&equal(asked,loc,LOC)?{tenant,...loc,...r,podUrl:source.ownPod,owner:p.owner}:null,
         async(pod,type,name)=>{
           if(pod!==source.ownPod||type!=='foxxi:Course'||name!==r.resourceName)return null;
           if(!fetched.has(name))fetched.set(name,source.readPersistedSource(pod,type,name));
           return fetched.get(name);
         });
       if(!await read({tenant,sourceId:p.source,revision:p.revision},loc))return null;
     }
     return {tenant,ownerKey:p.ownerKey,source:p.source,revision:p.revision,digest:p.digest,provenance:p.provenance,state:p.state};
   };
   const authority=source.makeAuthority({readOwnPublication});
   if(!authority||typeof authority.mayRead!=='function'||typeof authority.change!=='function')return linkedAsk?Object.freeze({linkedAsk}):null;
   async function sourceSnapshot(actor,loc){
     if(!currentActor(actor,true)||!locOk(loc))return null;
     const assign=await get(GRAPH_RECORD_KIND.sourceAssignment,actor.subject,...LOC.map(k=>loc[k]));
     if(!exact(assign,['schema','tenant','subject','key','epoch','state','locator','peer','pin','peerReceipt','grantReceipt','issuedAt','expires'])||
       assign.schema!==schema||assign.tenant!==tenant||assign.subject!==actor.subject||assign.key!==actor.key||!tick(assign.epoch)||
       assign.state!=='assigned'||!active(assign,clock())||!locOk(assign.locator)||!equal(assign.locator,loc,LOC)||
       !peerOk(assign.peer)||!equal(assign.peer,source.fixedPeer,PEER)||
       !exact(assign.pin,['source','revision','digest'])||assign.pin.source!==loc.source||assign.pin.revision!==loc.revision||!HEX.test(assign.pin.digest)||
       !id(assign.peerReceipt)||!id(assign.grantReceipt))return null;
     const p=await publication(assign.pin);
     if(!p)return null;
     const choices=p.pins.filter(r=>r.section===loc.section&&r.passage===loc.passage);
     if(choices.length!==1)return null;
     const pin=choices[0];
     const authority={placement:select(assign.peer,PEER),pin:{...assign.pin},peerReceipt:assign.peerReceipt,grantReceipt:assign.grantReceipt,
       learner:{id:actor.subject,key:actor.key}};
     return {authority,pin:{tenant,...loc,...pin,podUrl:source.ownPod,owner:p.owner},ownerKey:p.ownerKey,epoch:assign.epoch};
   }
   const sameSnapshot=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const delegatedKeys=['pinDigest','peerReceipt','grantReceipt','assignmentEpoch','ltiIssuer','ltiClient','ltiDeployment','ltiContext','ltiResource'];
   const matchingDelegation=(row,wanted)=>wanted===undefined||exact(wanted,delegatedKeys)&&
       row.authority.pin.digest===wanted.pinDigest&&row.authority.peerReceipt===wanted.peerReceipt&&row.authority.grantReceipt===wanted.grantReceipt&&
       row.epoch===wanted.assignmentEpoch&&row.authority.placement.issuer===wanted.ltiIssuer&&row.authority.placement.client===wanted.ltiClient&&
       row.authority.placement.deployment===wanted.ltiDeployment&&row.authority.placement.context===wanted.ltiContext&&row.authority.placement.resource===wanted.ltiResource;
   async function authorized(actor,loc,expected){
      if(!currentActor(actor,true)||!locOk(loc))return null;
      const pinned=await sourceSnapshot(actor,loc);
      return pinned&&matchingDelegation(pinned,expected)&&await authority.mayRead(pinned.authority)===true?pinned:null;
   }
   protectedSource=Object.freeze({
     // Keep mutation in the existing authenticated private owner worker only, never an HTTP route.
     ownerCommand:authority.change,
     authorize:async(authenticate,loc,expected)=>{
       try{return !!await authorized(await authenticate(),loc,expected);}catch{return false;}
     },
     read:async(authenticate,loc,expected)=>{
       try{
        const actor=await authenticate();
        if(!currentActor(actor,true)||!locOk(loc))return null;
        const first=await authorized(actor,loc,expected);
        if(!first)return null;
        const read=source.makeImmutableReader(async(bound,wanted)=>
          bound.tenant===tenant&&bound.sourceId===loc.source&&bound.revision===loc.revision&&equal(wanted,loc,LOC)?{...first.pin}:null,
          async(pod,type,name)=>pod===source.ownPod&&type==='foxxi:Course'&&name===first.pin.resourceName
            ? source.readPersistedSource(pod,type,name):null);
        const data=await read({tenant,sourceId:loc.source,revision:loc.revision},loc);
        const next=await authenticate();
        if(!currentActor(next,true)||!equal(actor,next,['tenantId','subject','key','sessionEpoch']))return null;
        const last=await authorized(next,loc,expected);
        if(!sameSnapshot(first,last))return null;
        const section=data?.sourceId===loc.source&&data?.revision===loc.revision&&Array.isArray(data.sections)?
          data.sections.filter(s=>s.sectionId===loc.section):[];
        const exactText=section.length===1&&Array.isArray(section[0].passages)?section[0].passages.filter(p=>p.passageId===loc.passage):[];
        return exactText.length===1&&typeof exactText[0].excerpt==='string'&&exactText[0].excerpt.length<=1600&&!!exactText[0].excerpt.trim()?{excerpt:exactText[0].excerpt}:null;
       }catch{return null;}
     }
   });
 }
 return linkedAsk||protectedSource?Object.freeze({linkedAsk,protectedSource}):null;
}
