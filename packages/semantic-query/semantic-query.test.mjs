
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSemanticQuery } from './semantic-query.mjs';
import { fhirImportAdapter, FHIR_COLLECTIONS, xapiStatementAdapter, XAPI_COLLECTION } from './semantic-adapters.mjs';
const O=FHIR_COLLECTIONS.find(x=>x.label==='Observation').id;
const X=XAPI_COLLECTION.id;
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const observation=(id,value,at)=>{const raw={resourceType:'Observation',id,code:{coding:[{system:'urn:example:test',code:'pulse'}]},valueQuantity:{value,unit:'bpm',system:'http://unitsofmeasure.org',code:'/min'},privateNote:'not for export'};
  return {source:'duke',id,resourceType:'Observation',clinicalDate:at,digest:fingerprint(raw),raw};};
const statement=(id,value,scope,at)=>({scope,id,digest:'fixture-'+id,at,statement:{id,timestamp:at,actor:{name:'hidden fixture'},
  verb:{id:'urn:example:xapi:assessed'},object:{id:'urn:example:activity:beacon'},result:{score:{scaled:value},completion:true}}});
const selected=['at','value','unit'];
function prepare(){
  const health=[observation('obs-1',78,'2026-01-14T11:08:04Z'),observation('obs-2',76,'2026-01-13T11:08:04Z')];
  const other=observation('foreign',9999,'2026-01-15T11:08:04Z');
  const learning=[statement('st-1',0.9,'tenant-A / course-X','2026-01-14T11:08:04Z'),statement('st-2',0.2,'tenant-B / course-X','2026-01-15T11:08:04Z')];
  const lm=xapiStatementAdapter({list:async()=>learning,read:async(c,id)=>learning.find(x=>x.id===id)});
  const fm=fhirImportAdapter({source:'duke',readIndex:async c=>c.subject==='A'?health:[other],readRecord:async(c,id)=>
    (c.subject==='A'?health:[other]).find(x=>x.id===id)});
  let time=Date.parse('2026-02-01T00:00Z');
  const engine=createSemanticQuery({adapters:[fm,lm],secret:Buffer.alloc(32,15),now:()=>time});
  const ctx={subject:'A',grantee:'agent-1',grantId:'grant-1',sourceScope:'tenant-A / course-X',grants:{[O]:selected,[X]:[...selected,'object']}};
  return {engine,ctx,health,learning,advance:ms=>{time+=ms;}};
}
const isStatus=n=>e=>e.status===n;
test('one unchanged discovery-driven chart client works over FHIR and xAPI', async()=>{
  const {engine,ctx}=prepare();
  async function chartClient(id){
    const discovered=await engine.query(ctx,{op:'discover'});
    const descriptor=discovered.collections.find(d=>d.id===id);
    assert.ok(descriptor.fields.value && descriptor.fields.unit);
    const plan={op:'select',collection:descriptor.id,select:selected,where:[{field:'at',op:'gte',value:'2026-01-01'}],limit:1};
    const first=await engine.query(ctx,plan), rows=[...first.rows];
    if(first.nextCursor)rows.push(...(await engine.query(ctx,{...plan,cursor:first.nextCursor})).rows);
    const proof=await engine.query(ctx,{op:'evidence',evidence:rows[0].evidence});
    assert.deepEqual(proof.fields,rows[0].fields);
    assert.ok(proof.sourceVersion);
    return rows.map(r=>r.fields);
  }
  assert.deepEqual((await chartClient(O)).map(x=>[x.value,x.unit]),[[78,'bpm'],[76,'bpm']]);
  assert.deepEqual((await chartClient(X)).map(x=>[x.value,x.unit]),[[0.9,'xAPI scaled score']]);
});
test('forbidden fields cannot be inferred through filters or collections',async()=>{
  const {engine,ctx}=prepare();
  for(const p of [{collection:O,select:['privateNote']},{collection:O,select:['value'],where:[{field:'label',op:'eq',value:'sensitive'}]},
    {collection:'urn:other',select:['value']}]) await assert.rejects(engine.query(ctx,{op:'select',...p}),isStatus(403));
  await assert.rejects(engine.query(ctx,{op:'select',collection:O,owner:'B'}),isStatus(400));
  await assert.rejects(engine.query(ctx,{op:'select',collection:O,limit:500}),isStatus(400));
  await assert.rejects(engine.query(ctx,{op:'select',collection:O,where:[{field:'at',op:'gte',value:'2026-02-30'}]}),isStatus(400));
  const empty=await engine.query({...ctx,grants:{}},{op:'discover'});
  assert.deepEqual(empty.collections,[]);
});
test('citations and cursors are scoped to the caller, effective grant, plan and source revision',async()=>{
  const {engine,ctx,health,advance}=prepare();
  const p={op:'select',collection:O,select:selected,limit:1};
  const first=await engine.query(ctx,p), token=first.rows[0].evidence;
  assert.ok(first.nextCursor);
  for(const other of [{...ctx,subject:'B'},{...ctx,grantee:'other'},{...ctx,grantId:'replaced'}]){
    await assert.rejects(engine.query(other,{op:'evidence',evidence:token}),isStatus(403));
    await assert.rejects(engine.query(other,{...p,cursor:first.nextCursor}),isStatus(403));
  }
  await assert.rejects(engine.query(ctx,{...p,select:['value'],cursor:first.nextCursor}),isStatus(400));
  health.push(observation('changed',77,'2026-02-01T00:00:00Z'));
  await assert.rejects(engine.query(ctx,{op:'evidence',evidence:token}),isStatus(409));
  advance(61*60*1000);
  await assert.rejects(engine.query(ctx,{op:'evidence',evidence:token}),isStatus(410));
});
test('concept relations are emitted only for authorized, selected structured fields',async()=>{
  const {engine,ctx,learning}=prepare();
  const q={op:'select',collection:X,select:['object','value']};
  const output=await engine.query(ctx,q);
  assert.deepEqual(output.rows[0].relations,[{predicate:'about',field:'object',object:'urn:example:activity:beacon'}]);
  const copy=await engine.query(ctx,{...q,select:['value']});assert.deepEqual(copy.rows[0].relations,[]);
  learning[0].voided=true;
  const missing=await engine.query(ctx,q);assert.deepEqual(missing.rows,[]);assert.equal(missing.coverage.sourceUnavailable,true);
});

