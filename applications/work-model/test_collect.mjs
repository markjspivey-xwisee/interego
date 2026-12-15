import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const collect=runInNewContext(readFileSync(new URL('./collect.js',import.meta.url),'utf8'));
const config={owner:'test',repos:{example:'Interego'},railway:{demo:['Foxxi','foxxi-']},
              sites:{work:'FLINT'},artifacts:{'JEPA-':'JEPA'}};
const ts='2026-12-11T12:00:00Z',later='2026-12-11T12:03:00Z';
const now=Date.parse(later)+200;
const canary='SHOULD_NOT_BE_RETAINED';
function mock(name,args){
  const commands={
    github_get_user_login:{login:'test'},
    github_search_commits:{commits:[
      {sha:'abc0',created_at:ts,repository_full_name:'test/example',message:canary},
      {sha:'abc1',created_at:ts,repository_full_name:'someone/example'},
      {sha:'abc2',created_at:'2025-01-01T00:00:00Z',repository_full_name:'test/example'}]},
    railway_list_services:{services:[{name:'foxxi-demo',id:'mine'}]},
    railway_list_deployments:{deployments:[
      {id:'run1',createdAt:ts,updatedAt:later,status:'REMOVED',serviceId:'mine'},
      {id:'run2',createdAt:ts,updatedAt:later,status:'FAILED',serviceId:'mine',failure:canary},
      {id:'run3',createdAt:ts,updatedAt:later,status:'FAILED',serviceId:'other'}]},
    library_search:{results:[{name:'JEPA-'+canary+'.zip',modified_at:ts,file_id:'demo'},
                             {name:'Other-'+canary,modified_at:ts,file_id:'other'}]},
    sites_list_site_versions:{items:[{project_id:'work',deployment_id:'real0'}]},
    sites_get_deployment_status:{id:'real0',project_id:'work',title:canary,type:'publish',status:'succeeded',updated_at:later},
  };
  if(!Object.hasOwn(commands,name))throw Error('Unexpected connector');
  return commands[name];
}
test('only authorized labels survive. Removed deployments have no inferred result',async()=>{
  const x=await collect(mock,config,[],now);
  assert.equal(x.rows.length,6);
  assert.equal(x.errors.length,0);
  assert.equal(x.rows.filter(r=>r.outcome).length,2);
  assert.equal(x.rows.find(r=>r.outcome==='Failed').ts,new Date(later).toISOString());
  assert(!JSON.stringify(x).includes(canary));
});
test('previously resolved sites are skipped and failed reads are explicit',async()=>{
  const x=await collect((n,a)=>{if(n==='library_search'||n==='sites_get_deployment_status')throw Error(canary);return mock(n,a)},config,['real0'],now);
  assert.equal(x.errors.length,1);
  assert.equal(x.errors[0],'ChatGPT');
  assert(!JSON.stringify(x).includes(canary));
});
test('reject a different GitHub owner',async()=>{
  await assert.rejects(collect(mock,{...config,owner:'other'},[],now),/Wrong GitHub account/);
});
