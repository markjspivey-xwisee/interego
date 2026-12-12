
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { registerHooks, createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { createCourseSemanticHost } from './course-semantic-host.mjs';
import { COURSE_EVIDENCE_COLLECTION as C } from './course-evidence.mjs';

const origin='https://fixture.invalid', target=origin+'/private/course/semantic';
const action='urn:interego:semantic:query',scope='fictional-tenant/fictional-course';
const now=()=>Date.parse('2026-12-01T00:00:00Z');
function makeCourse(orphan=false){
  const id='fictional-course', iri='urn:fiction:course:fixture';
  return {courseId:id,courseIri:iri,authoritativeSource:iri,title:'Beacon lesson',courseLabel:'Fixture',
    concepts:[{id:'beacon',label:'beacon',tier:1,confidence:1,taught_in_slides:orphan?[]:['beacon-sco']}],
    slides:[
      {id:'intro',title:'Orientation',sequence_index:0,concept_ids:[],transcript_combined:'Welcome to this fictional course. This opening passage is not a claim about the requested concept.'},
      {id:'beacon-sco',title:'Beacon rotation',sequence_index:1,concept_ids:orphan?[]:['beacon'],
        transcript_combined:'Rotate the fictional beacon after 41 seconds. The prompt does not provide this number.'}
    ],modifier_pairs:[],prereq_edges:[]};
}
const status=code=>e=>e.status===code;
async function nativeRetriever(t){
  // Run the exact native graph source, without native dependencies that are
  // needed only by unrelated identity/LLM helpers. Those helpers fail if called.
  const require=createRequire(import.meta.url);
  const ts=require(process.env.SEMANTIC_TYPESCRIPT_MODULE??'typescript');
  const path=process.env.SEMANTIC_FOXXI_NATIVE_SOURCE??new URL('../../applications/foxxi-content-intelligence/src/agentic-rag.ts',import.meta.url);
  const bytes=await readFile(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'5a971775a186854e6b7e5660cd5547806f45fd69e50338ad7d528c9acd3e5f1b');
  const dir=await mkdtemp(join(tmpdir(),'semantic-native-rehearsal-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const module=join(dir,'native-graph.mjs'), url=pathToFileURL(module).href;
  const built=ts.transpileModule(bytes.toString('utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022},reportDiagnostics:true});
  assert.deepEqual(built.diagnostics,[]);
  await writeFile(module,built.outputText);
  const breakIfUsed=name=>'data:text/javascript,'+encodeURIComponent('export function '+name+'(){throw new Error("non-retrieval port invoked");}');
  const hooks=registerHooks({resolve(specifier,context,next){
    if(context.parentURL===url&&specifier==='@interego/solid')return {url:breakIfUsed('withTransientRetry'),shortCircuit:true};
    if(context.parentURL===url&&specifier==='./course-identity.js')return {url:breakIfUsed('courseIdOf'),shortCircuit:true};
    return next(specifier,context);
  }});
  let actual;
  try{actual=(await import(url)).buildGraphContext;}finally{hooks.deregister();}
  return actual;
}
test('native Foxxi graph retrieval yields proof, not fallback, through the scoped host seam',async t=>{
  const actual=await nativeRetriever(t);
  const course=makeCourse(),orphan=makeCourse(true);
  let current=course,reads=0;
  const host=createCourseSemanticHost({origin,target,secret:Buffer.alloc(32,20),now,
    // Synthetic authorization: no Foxxi, provider, pod or contact access.
    verifyCourseGrant:async(req,desc)=>{
      assert.equal(desc.target,target);
      if(req.fixtureIdentity!=='authorized')return {verified:false};
      return {...req.signedFixture,verified:true,action,subject:'fixture-owner',actor:'fixture-agent',
        fields:['question','title','excerpt','href'],version:'grant-1',expiresAt:now()+60000};
    },loadExactCourse:async()=>{
      reads++;return {scope,course:current,revision:'fixture-revision',sourceOrigin:origin};
    },buildGraphContext:actual,protectedSlideLink:(_record,id)=>origin+'/private/course/sco/'+id});
  const doQuery=(question,overrides={})=>host.query({fixtureIdentity:'authorized',signedFixture:{
    target:origin,scope,courseIri:course.courseIri,revision:'fixture-revision',
    params:{op:'select',collection:C.id,select:['title','excerpt','href'],where:[{field:'question',op:'eq',value:question}]},...overrides}});
  await assert.rejects(host.query({fixtureIdentity:'wrong'}),status(403));assert.equal(reads,0);
  await assert.rejects(doQuery('beacon',{target:'https://wrong.invalid'}),status(403));assert.equal(reads,0);
  const evidence=await doQuery('When do I rotate the beacon?');
  assert.equal(evidence.rows.length,1);
  assert.equal(evidence.rows[0].fields.href,origin+'/private/course/sco/beacon-sco');
  assert.match(evidence.rows[0].fields.excerpt,/41 seconds/);
  const proof=await doQuery('',{params:{op:'evidence',evidence:evidence.rows[0].evidence}});
  assert.deepEqual(proof.fields,evidence.rows[0].fields);
  assert.equal((await doQuery('unrelated geodesy')).rows.length,0);
  await assert.rejects(doQuery('beacon',{scope:'fictional-tenant/sibling'}),status(403));
  await assert.rejects(doQuery('beacon',{revision:'wrong-revision'}),status(403));
  current=orphan;
  assert.equal(actual({question:'beacon',primary:orphan}).retrievalKind,'graph');
  assert.ok(actual({question:'beacon',primary:orphan}).citedSlides.length>0);
  assert.equal((await doQuery('beacon')).rows.length,0);
});


test('protected HTTP routes bind signed queries and exact citations to current course policy',async t=>{
  const {createHmac,timingSafeEqual}=await import('node:crypto');
  const {createProtectedCourseRoutes}=await import('./protected-course-routes.mjs');
  const evidenceTarget=origin+'/private/course/evidence';
  const key=Buffer.alloc(32,23);
  const course=makeCourse();
  let grant={id:'allowed',active:true,action,actor:'actor',subject:'owner',scope,courseIri:course.courseIri,
    revision:'r1',version:'v1',fields:['question','excerpt'],expiresAt:now()+30000};
  let seq=0, reads=0, revokeDuringRead=false;
  const used=new Set();
  const mac=claims=>createHmac('sha256',key).update(JSON.stringify(claims)).digest('hex');
  const api=createProtectedCourseRoutes({origin,queryTarget:target,evidenceTarget,secret:Buffer.alloc(32,24),now,
    async verifySigned({claims,sig}){
      // Fictional HMAC verifier and single-process nonce set; not production.
      if(!claims||!/^\w{64}$/.test(sig??'')||!timingSafeEqual(Buffer.from(sig),Buffer.from(mac(claims))))return null;
      if(used.has(claims.nonce))return null;
      used.add(claims.nonce);
      return {...claims,verified:true};
    },
    async readGrant(id){return id===grant.id?grant:null;},
    async loadExactCourse(){
      reads++;
      if(revokeDuringRead)grant={...grant,active:false};
      return {scope,course,revision:'r1',sourceOrigin:origin};
    },
    buildGraphContext:await nativeRetriever(t)
  });
  const select={op:'select',collection:C.id,select:['excerpt'],where:[{field:'question',op:'eq',value:'beacon'}]};
  const envelope=(path=target,params=select,overrides={})=>{
    const claims={audience:origin,target:path,method:'POST',action,grantId:'allowed',actor:'actor',subject:'owner',
      scope,courseIri:course.courseIri,nonce:String(++seq),expiresAt:now()+30000,params,...overrides};
    return {claims,sig:mac(claims)};
  };
  const call=(path,json)=>api.dispatch(new Request(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(json)}));
  assert.equal((await api.dispatch(new Request(target))).status,405);
  assert.equal((await call(target,{})).status,403);
  assert.equal((await call(target,envelope(target,select,{scope:'sibling'}))).status,403);
  assert.equal((await call(target,envelope(target,select,{actor:'other-agent'}))).status,403);
  assert.equal((await call(target,envelope(target,select,{action:'urn:fiction:zip-download'}))).status,403);
  assert.equal((await call(target,envelope(evidenceTarget))).status,403);
  assert.equal((await call(target,envelope(target,{...select,select:['title']}))).status,403);
  assert.equal((await call(target,{data:'a'.repeat(16384)})).status,413);
  assert.equal(reads,0);
  const signed=envelope();
  const result=await call(target,signed);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'private, no-store');
  const {rows}=await result.json();
  assert.match(rows[0].fields.excerpt,/41 seconds/);
  assert.equal((await call(target,signed)).status,403);
  const cite={op:'evidence',evidence:rows[0].evidence};
  assert.equal((await call(target,envelope(target,cite))).status,403);
  const opened=await call(evidenceTarget,envelope(evidenceTarget,cite));
  assert.equal(opened.status,200);
  assert.deepEqual((await opened.json()).fields,rows[0].fields);
  grant={...grant,version:'v2'};
  assert.equal((await call(evidenceTarget,envelope(evidenceTarget,cite))).status,403);
  revokeDuringRead=true;
  assert.equal((await call(target,envelope())).status,403);
  const after=reads;
  assert.equal((await call(target,envelope())).status,403);
  assert.equal(reads,after);
});
