import { createHash, randomUUID } from 'node:crypto';

const PEER = ['tenant','issuer','audience','kid','fingerprint','client','deployment','context','resource'];
const PIN = ['source','revision','digest'];
const OPS = new Set(['register','revoke-peer','grant','revoke-grant']);
const HEX = /^[a-f0-9]{64}$/;
const KEY = /^0x[a-f0-9]{40}$/;
const DID = /^did:ethr:0x[a-f0-9]{40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KIND = 'foxxi-graph-placement-v1';
const DENY = Symbol('graph authority denied');
const MAX_LEASE = 60 * 60_000;
const MAX_COMMAND_AGE = 60_000;
const MAX_ENTRIES = 32;
const own = (o,k) => Object.hasOwn(o,k);
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const exactKeys = (x,keys) => obj(x) && Object.keys(x).length === keys.length && keys.every(k=>own(x,k));
const equal = (a,b,f) => !!a && !!b && f.every(k => own(a,k)&&own(b,k)&&a[k]===b[k]);
const select = (o,f) => Object.fromEntries(f.map(k=>[k,o[k]]));
const string = (s,max=512) => typeof s === 'string' && s.length>0 && s.length<=max && s===s.trim() && !/[\u0000-\u001f\u007f]/u.test(s);
const tick = t => Number.isSafeInteger(t) && t >= 0;
const keyOf = (o,f) => createHash('sha256').update(JSON.stringify(f.map(k=>o[k]))).digest('hex');
const isCanonicalHttps = s => {
  if (!string(s)) return false;
  try {const u=new URL(s);return u.protocol==='https:' && !u.username && !u.password && !u.search && !u.hash && u.href===s;}
  catch{return false;}
};
const validPeer = t => obj(t) && PEER.every(k=>string(t[k])) && HEX.test(t.fingerprint) &&
  isCanonicalHttps(t.issuer) && isCanonicalHttps(t.audience);
const validPin = t => obj(t) && PIN.every(k=>string(t[k])) && HEX.test(t.digest);
const operatorCommand = op => op==='register'||op==='revoke-peer';
const active = (r,now) => r.state==='active'&&r.issuedAt<=now&&now<r.expires;
const samePrincipal = (a,b)=>a.id===b.id||a.key===b.key;
const actorValid = a => exactKeys(a,['id','key']) && string(a.id) && KEY.test(a.key);
const receiptValid = (r,extras) => obj(r) &&
  exactKeys(r,['actor','receipt','state','issuedAt','expires',...extras,...(r.state==='revoked'?['revokedAt']:[])]) &&
  actorValid(r.actor) && UUID.test(r.receipt) && tick(r.issuedAt) &&
  tick(r.expires) && r.expires>r.issuedAt && r.expires-r.issuedAt<=MAX_LEASE &&
  (r.state==='active'||(r.state==='revoked'&&tick(r.revokedAt)&&r.revokedAt>=r.issuedAt));
const stateValid = (cur, p) => {
  if (!exactKeys(cur,['version','placement','peer','grants'])||!tick(cur.version)||cur.version===0||
    !exactKeys(cur.placement,PEER)||!equal(cur.placement,p,PEER)||!receiptValid(cur.peer,[])||
    !Array.isArray(cur.grants)||cur.grants.length>MAX_ENTRIES) return false;
  const revisions=new Set(), receipts=new Set([cur.peer.receipt]);
  for (const g of cur.grants) {
    if(!receiptValid(g,['pin','peerReceipt'])||!exactKeys(g.pin,PIN)||!validPin(g.pin)||!UUID.test(g.peerReceipt)||
       (g.peerReceipt===cur.peer.receipt && (g.issuedAt<cur.peer.issuedAt||g.expires>cur.peer.expires||samePrincipal(g.actor,cur.peer.actor))))return false;
    const k=keyOf(g.pin,PIN);
    if(revisions.has(k)||receipts.has(g.receipt))return false;
    revisions.add(k);receipts.add(g.receipt);
  }
  return true;
};

/** Draft server-side composition. Not imported by bridge and has no routes. The fixed placement
 *   comes from the configured rehearsal policy, not an LTI launch or decoded unsigned browser JSON.
 *   nativeFor is bridge nativeResourcesFor scoped explicitly to that configured tenant.
 *   readDirectory returns fresh authoritative user rows for only that tenant, null if unreadable.
 *   readOwnPublication must resolve an exact source-owned immutable ledger receipt, then verify the
 *   canonical content digest, not trust a first-author cache or the caller's chosen URL.
 *   readLearner must use a fresh exact direct Native enrollment / placement, not group guesses. */
export function createFoxxiGraphAuthority({
  enabled, fixedPlacement, commandAudience, adminWebId, recoverSignedRequest, trustedAddressMap,
  readDirectory, nativeFor, readOwnPublication, readLearner, now = Date.now,
}) {
  const approved = validPeer(fixedPlacement) && exactKeys(fixedPlacement,PEER)
    ? Object.freeze({...fixedPlacement}) : null;
  const configured = enabled === true && approved && isCanonicalHttps(commandAudience) && string(adminWebId) &&
    [recoverSignedRequest,trustedAddressMap,readDirectory,nativeFor,readOwnPublication,readLearner,now].every(fn=>typeof fn==='function');
  const fresh = (p,t) => tick(t) && p.when<=t && t-p.when<=MAX_COMMAND_AGE;

  async function actorFor(expectedKey,op) {
    const users = await readDirectory(approved.tenant);
    if (!Array.isArray(users)) return null;
    const owners=users.filter(u=>typeof u.wallet_address==='string'&&u.wallet_address.toLowerCase()===expectedKey);
    if(owners.length!==1 || owners[0].status!=='active')return null;
    const mapped = trustedAddressMap(owners).get(expectedKey);
    if(!mapped||!string(mapped.userId)||!string(mapped.webId)||
       users.filter(u=>u.user_id===mapped.userId||u.web_id===mapped.webId).length!==1)return null;
    if(operatorCommand(op)&&mapped.webId!==adminWebId)return null;
    return {id:mapped.userId,key:expectedKey};
  }

  async function change(body) {
    try{
      // Closed graph-consent envelope. The general verifier's DIRECT mode may also represent a
      // session-delegated grant; reject that envelope before invoking the existing verifier.
      if(!configured || !exactKeys(body,['_signature','_signed_payload'])||
        !string(body._signature,2048)||typeof body._signed_payload!=='string'||body._signed_payload.length>16_384) return null;
      const r=recoverSignedRequest(body);
      if(!r?.ok||r.sessionKey!==undefined||typeof r.signer!=='string'||typeof r.agentId!=='string')return null;
      const signer=r.signer.toLowerCase(), p=r.payload;
      if(!KEY.test(signer)||!DID.test(r.agentId)||r.agentId!=='did:ethr:'+signer||!obj(p)||!OPS.has(p.action))return null;
      const op=p.action, issue=op==='register'||op==='grant', onPin=!operatorCommand(op);
      const extras=op==='register'?['expires']:op==='revoke-peer'?['peerReceipt']:op==='grant'?['peerReceipt','expires','pin']:['peerReceipt','grantReceipt','pin'];
      if(!exactKeys(p,['agent_id','timestamp','service','action','placement','expected',...extras])||
         p.agent_id!==r.agentId||p.service!==commandAudience||!exactKeys(p.placement,PEER)||!equal(p.placement,approved,PEER)||
         !tick(p.expected)||p.expected===Number.MAX_SAFE_INTEGER||(op!=='register'&&!UUID.test(p.peerReceipt))||
         (op==='revoke-grant'&&!UUID.test(p.grantReceipt))||
         (onPin&&(!exactKeys(p.pin,PIN)||!validPin(p.pin)))) return null;
      const when=Date.parse(p.timestamp);
      if(!tick(when)||new Date(when).toISOString()!==p.timestamp||!fresh({when},now()))return null;
      const logical = {when};
      let by = await actorFor(signer,op);
      if(!by)return null;
      const native = nativeFor(approved.tenant);
      if(!native||typeof native.updateResource!=='function')return null;
      if(op==='grant'){
        const publication=await readOwnPublication({tenant:approved.tenant,key:signer,did:r.agentId,pin:{...p.pin}});
        if(!exactKeys(publication,['tenant','ownerKey','source','revision','digest','provenance','state'])||
           publication.tenant!==approved.tenant||publication.ownerKey!==signer||
           publication.provenance!=='native-authored-v1'||publication.state!=='immutable-verified'||
           !equal(publication,p.pin,PIN)) return null;
        const liveActor=await actorFor(signer,op);
        if(!liveActor||!equal(liveActor,by,['id','key']))return null;
        by=liveActor;
      }
      const receipt=issue?randomUUID():null;
      const stateKey=keyOf(approved,PEER);
      return await native.updateResource(KIND,stateKey,current=>{
        const at=now();
        if(!fresh(logical,at)||(current!==null&&!stateValid(current,approved))||
           (current?.version??0)!==p.expected||
           (issue&&(!tick(p.expires)||p.expires<=at||p.expires-at>MAX_LEASE||
            current?.peer.receipt===receipt||current?.grants.some(g=>g.receipt===receipt))))throw DENY;
        let peer=current?.peer??null;
        const grants=current?.grants.slice()??[];
        const issued=()=>({actor:by,receipt,state:'active',issuedAt:at,expires:p.expires});
        if(op==='register'){
          if(peer && peer.state!=='revoked' && at<peer.expires)throw DENY;
          peer=issued();
        }else{
          if(!peer||peer.receipt!==p.peerReceipt)throw DENY;
          if(op==='revoke-peer'){
            if(peer.state!=='active'||!equal(by,peer.actor,['id','key']))throw DENY;
            peer={...peer,state:'revoked',revokedAt:at};
          }else{
            const ix=grants.findIndex(g=>equal(g.pin,p.pin,PIN));
            const prev=ix<0?null:grants[ix];
            if(op==='grant'){
              // One immutable pin may never silently become a new permission after a
              // revoke/expiry. Different revision digests can coexist within this placement.
              if(!active(peer,at)||samePrincipal(by,peer.actor)||p.expires>peer.expires||prev||grants.length>=MAX_ENTRIES)throw DENY;
              grants.push({...issued(),pin:select(p.pin,PIN),peerReceipt:p.peerReceipt});
            }else{
              if(!prev||prev.state!=='active'||prev.receipt!==p.grantReceipt||
                 prev.peerReceipt!==p.peerReceipt||!equal(by,prev.actor,['id','key']))throw DENY;
              grants[ix]={...prev,state:'revoked',revokedAt:at};
            }
          }
        }
        const value={version:p.expected+1,placement:approved,peer,grants};
        if(!stateValid(value,approved))throw DENY;
        return {value,result:{version:value.version,peerReceipt:peer.receipt,...(op==='grant'?{grantReceipt:receipt}:{})}};
      });
    }catch{return null;}
  }

  /** Trusted bridge-only call following verified peer and learner authentication.
   *   Request the exact peer and grant receipts in addition to the source pin. The same check
   *   must be repeated after source I/O immediately before emitting a protected excerpt. */
  async function mayRead({placement,pin,peerReceipt,grantReceipt,learner}) {
    try{
      if(!configured||!exactKeys(placement,PEER)||!equal(placement,approved,PEER)||
         !exactKeys(pin,PIN)||!validPin(pin)||!UUID.test(peerReceipt)||!UUID.test(grantReceipt)||!actorValid(learner))return false;
      const native=nativeFor(approved.tenant);
      if(!native||(await readLearner({placement:approved,pin:select(pin,PIN),learner:{...learner}}))!==true)return false;
      const head=await native.getResource(KIND,keyOf(approved,PEER)), at=now();
      if(!tick(at)||!stateValid(head,approved)||!active(head.peer,at)||head.peer.receipt!==peerReceipt||samePrincipal(learner,head.peer.actor))return false;
      const g=head.grants.find(x=>equal(x.pin,pin,PIN));
      return !!g&&g.peerReceipt===peerReceipt&&g.receipt===grantReceipt&&active(g,at)&&!samePrincipal(learner,g.actor);
    }catch{return false;}
  }
  return Object.freeze({change,mayRead});
}
