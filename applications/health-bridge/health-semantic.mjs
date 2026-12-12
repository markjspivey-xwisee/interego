
import { createHash, randomUUID } from 'node:crypto';
import { ACTION, CONTRACT, PARAMETERS, createSemanticQuery, SemanticError } from '../../packages/semantic-query/semantic-query.mjs';
import { FHIR_COLLECTIONS, fhirImportAdapter } from '../../packages/semantic-query/semantic-adapters.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('base64url');
const allFields=Object.fromEntries(FHIR_COLLECTIONS.map(d=>[d.id,Object.keys(d.fields)]));
const fail=(status,code,text)=>{throw new SemanticError(status,code,text);};
const iso=v=>new Date(v).toISOString();
export function privateHealthSemantic({base, secret, loadOwner, saveOwner, record, restrictAgent, isRestricted, locked, now}){
  const query=createSemanticQuery({secret,now,adapters:[fhirImportAdapter({
    source:'duke',readIndex:c=>c.owner.records,readRecord:(c,id)=>record(c.actor,id),
    coverage:(c,type)=>{
      const provider=c.owner.sources?.duke;
      const entries=(Array.isArray(provider?.coverage)?provider.coverage:[]).filter(x=>x?.resourceType===type||x?.type===type);
      const states=entries.map(x=>x.status).filter(s=>['complete','unsupported','denied','truncated','error','binding-error','synced','success','ok','empty','partial'].includes(s));
      return {state:states.length?[...new Set(states)]:['not-verified'],lastSync:provider?.lastSync??null,
        connectionState:provider?.connected?'connected':'not-connected',
        note:'Previously imported source records only. Missing data is not a negative finding.'};
    }
  })]});
  const summary=g=>({agentId:g.agentId,grants:g.grants,expiresAt:iso(g.until)});
  async function manage(actor, body){
    if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'semantic_grant_invalid','Specify a grant operation.');
    const {op='list',agentId,grants,hours=24}=body;
    const accepted={list:['op'],set:['op','agentId','grants','hours'],revoke:['op','agentId']};
    if(!Object.hasOwn(accepted,op)||Object.keys(body).some(k=>!accepted[op].includes(k)))
      fail(400,'semantic_grant_invalid','Use list, set, or revoke with documented fields.');
    return locked(actor,async()=>{
      const owner=await loadOwner(actor), active=(owner.semanticGrants??[]).filter(x=>x.until>now());
      if(op==='list')return {grants:active.map(summary),restrictedAgents:owner.semanticOnlyAgents??[],collections:FHIR_COLLECTIONS};
      if(typeof agentId!=='string'||!/^did:web:[A-Za-z0-9.-]+:agents:[A-Za-z0-9._-]{1,180}$/.test(agentId))
        fail(400,'semantic_grant_invalid','Enter the verified Interego DID of the agent.');
      const others=active.filter(g=>g.agentId!==agentId);
      if(op==='revoke'){owner.semanticGrants=others;await saveOwner(actor,owner);return {revoked:true};}
      if(!grants||typeof grants!=='object'||Array.isArray(grants)||!Object.keys(grants).length||!Number.isSafeInteger(hours)||hours<1||hours>168||others.length>=12)
        fail(400,'semantic_grant_invalid','Select allowed fields and a grant duration from 1 to 168 hours.');
      for(const [id,names] of Object.entries(grants)){
        if(!Object.hasOwn(allFields,id)||!Array.isArray(names)||!names.length||names.length>16||
          new Set(names).size!==names.length||names.some(x=>typeof x!=='string'||!allFields[id].includes(x)))
          fail(400,'semantic_grant_invalid','A field or collection is not advertised.');
      }
      const restricted=new Set(owner.semanticOnlyAgents??[]);
      if(restricted.size>=24&&!restricted.has(agentId))fail(400,'semantic_grant_invalid','The account has reached its restricted agent limit.');
      await restrictAgent(actor,agentId);
      restricted.add(agentId);owner.semanticOnlyAgents=[...restricted];
      const g={agentId,grants,until:now()+hours*3600000,generation:randomUUID()};
      owner.semanticGrants=[...others,g];await saveOwner(actor,owner);return summary(g);
    });
  }
  async function run(actor,params,browser=false){
    return locked(actor,async()=>{
      const owner=await loadOwner(actor);
      const grant=browser?{grants:allFields,generation:'authenticated-owner-browser'}:
        (owner.semanticGrants??[]).find(g=>g.agentId===actor.agentId&&g.until>now());
      if(!grant||(!browser&&!actor.agentId))fail(403,'semantic_grant_required','The owner must authorize this agent for private semantic queries.');
      return query.query({subject:actor.principal,grantee:browser?'owner-browser':actor.agentId,
        grantId:sha([grant.generation,grant.grants]),grants:grant.grants,actor,owner,includeOwnerCitation:browser},params);
    });
  }
  async function legacyAllowed(actor,operation){
    await locked(actor,async()=>{
      if(await isRestricted(actor))fail(403,'semantic_only_agent','This agent is limited to the private semantic query interface.');
    });
    return operation();
  }
  return {legacyAllowed,contract:CONTRACT,affordance:{action:ACTION,target:base+'/actions',method:'POST',readOnly:true,contract:CONTRACT,
    description:'Discover and query explicitly authorized semantic collections. Returns typed facts and private citations.',
    parameters:PARAMETERS},run,manage};
}

