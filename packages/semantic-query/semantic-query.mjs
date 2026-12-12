
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// A bridge supplies a trusted adapter and a server-derived access context;
// a query never supplies an account, tenant, URL, code, or permission.
export const CONTRACT = 'urn:interego:semantic-query:v1';
export const ACTION = 'urn:interego:semantic:query';
export const PARAMETERS = {op:'discover | select | evidence',
  collection:'Collection IRI from discovery',select:'Allowed field names from discovery',
  where:'AND of up to 8 {field,op,value}; eq,lt,lte,gt,gte',
  limit:'1–48 rows; results include a bounded continuation cursor',
  cursor:'Opaque cursor for the same query and grant',evidence:'Opaque source citation from a previous result'};
export class SemanticError extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const fail=(s,c,m)=>{throw new SemanticError(s,c,m);};
const bad=m=>fail(400,'semantic_query_invalid',m);
const deny=()=>fail(403,'semantic_access_denied','This query is not covered by the current connection grant.');
const owned=(o,k)=>Object.hasOwn(o??{},k);
const obj=o=>o&&typeof o==='object'&&!Array.isArray(o);
const keys=(o,allowed)=>obj(o)&&Object.keys(o).every(k=>allowed.includes(k));
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('base64url');
const valid=(type,v)=>type==='number'?typeof v==='number'&&Number.isFinite(v):
  type==='boolean'?typeof v==='boolean':typeof v==='string'&&v.length<=512&&
  (type!=='date'||(/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?Z)?$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v.slice(0,10)));
const norm=(type,v)=>type==='date'?Date.parse(v):v;
const filter=(a,op,b)=>op==='eq'?a===b:op==='lt'?a<b:op==='lte'?a<=b:op==='gt'?a>b:a>=b;
const ops=['eq','lt','lte','gt','gte'];

export function createSemanticQuery({adapters, secret, now=Date.now}){
  if(!secret||Buffer.byteLength(secret)<32)throw new Error('A semantic token key of at least 32 bytes is required.');
  const registered=new Map();
  for(const adapter of adapters){
    if(typeof adapter?.load!=='function')throw new Error('Semantic adapter must implement load.');
    for(const description of adapter.collections??[]){
      if(typeof description.id!=='string'||registered.has(description.id)||!obj(description.fields))
        throw new Error('Invalid or duplicate semantic collection.');
      registered.set(description.id,{description,adapter});
    }
  }
  function seal(data,scope){
    const body=Buffer.from(JSON.stringify(data)).toString('base64url');
    return body+'.'+createHmac('sha256',secret).update(scope+'\0'+body).digest('base64url');
  }
  function open(token,scope,kind){
    if(typeof token!=='string'||token.length>1600||!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]{43}$/.test(token))bad('The cursor or citation is invalid.');
    const [body,mac]=token.split('.');
    const expected=createHmac('sha256',secret).update(scope+'\0'+body).digest('base64url');
    if(!timingSafeEqual(Buffer.from(mac),Buffer.from(expected)))deny();
    let data;try{data=JSON.parse(Buffer.from(body,'base64url').toString());}catch{bad('The cursor or citation is invalid.');}
    if(data.kind!==kind||!Number.isSafeInteger(data.exp)||data.exp<=now())
      fail(410,'semantic_reference_expired','This cursor or citation expired. Run the query again.');
    return data;
  }
  async function run(context,params){
    if(!obj(context)||typeof context.subject!=='string'||!context.subject||typeof context.grantId!=='string'||!context.grantId||!obj(context.grants))deny();
    const scope=digest([context.subject,context.grantee,context.grantId,context.sourceScope??null]);
    if(!obj(params))bad('Send an operation object.');
    const op=params.op??'discover', allowedFields=(id,description)=>{
      const granted=owned(context.grants,id)&&Array.isArray(context.grants[id])?context.grants[id]:[];
      return Object.fromEntries(Object.entries(description.fields).filter(([f])=>granted.includes(f)));
    };
    if(op==='discover'){
      if(!keys(params,['op']))bad('Discovery only accepts op.');
      const collections=[];
      for(const [id,{description}] of registered){
        const fields=allowedFields(id,description);
        if(Object.keys(fields).length)collections.push({...description,fields});
      }
      return {contract:CONTRACT,readOnly:true,collections,limits:{rows:48,filters:8}};
    }
    let proof=null,id=params.collection;
    if(op==='evidence'){
      if(!keys(params,['op','evidence']))bad('Evidence only accepts an evidence token.');
      proof=open(params.evidence,scope,'evidence'); id=proof.collection;
    } else if(op!=='select'||!keys(params,['op','collection','select','where','limit','cursor'])){
      bad('Choose discover, select or evidence using only documented parameters.');
    }
    if(typeof id!=='string'||!registered.has(id))deny();
    const {description,adapter}=registered.get(id), fields=allowedFields(id,description);
    if(!Object.keys(fields).length)deny();
    const selection=proof?.select??params.select??Object.keys(fields).filter(f=>!fields[f].inputOnly);
    if(!Array.isArray(selection)||!selection.length||selection.length>24||new Set(selection).size!==selection.length)bad('Select 1 to 24 distinct advertised fields.');
    if(selection.some(f=>typeof f!=='string'||!owned(fields,f)||fields[f].inputOnly))deny();
    const where=params.where??[];
    if(!Array.isArray(where)||where.length>8)bad('Use at most eight filters.');
    for(const x of where){
      if(!keys(x,['field','op','value'])||typeof x.field!=='string'||!ops.includes(x.op))bad('A filter is malformed.');
      if(!owned(fields,x.field))deny();
      const type=fields[x.field].type;
      if((x.op!=='eq'&&!['date','number'].includes(type))||!valid(type,x.value))bad('Filter value or comparison does not match the field type.');
    }
    const limit=params.limit??24;
    if(!Number.isSafeInteger(limit)||limit<1||limit>48)bad('Limit must be 1–48.');
    const queryKey=digest([id,selection,where,limit]);
    const cursor=params.cursor===undefined?null:open(params.cursor,scope,'cursor');
    if(cursor&&cursor.query!==queryKey)bad('This cursor belongs to a different query.');
    const dataset=await adapter.load(context,id,where,{operation:op});
    if(!Array.isArray(dataset?.refs)||dataset.refs.length>50000||typeof dataset.read!=='function'||typeof dataset.revision!=='string')fail(503,'semantic_source_unavailable','This source cannot currently serve a bounded view.');
    if((cursor??proof)&&(cursor??proof).revision!==dataset.revision)fail(409,'semantic_source_changed','The source changed. Restart the query.');
    const materialize=async ref=>{
      const raw=await dataset.read(ref);
      if(!raw)return null;
      if(!obj(raw.fields)||typeof raw.kind!=='string')fail(503,'semantic_source_unavailable','A source record is unavailable.');
      return raw;
    };
    const output=(raw,ref)=>{
      const projected=Object.fromEntries(selection.map(f=>[f,valid(fields[f].type,raw.fields[f])?raw.fields[f]:null]));
      const relations=selection.filter(f=>fields[f].relation&&projected[f]!==null).map(f=>({predicate:fields[f].relation,field:f,object:projected[f]}));
      return {fields:projected,sourceKind:raw.kind,relations,
        evidence:seal({kind:'evidence',collection:id,key:ref.key,revision:dataset.revision,
          select:selection,exp:now()+60*60*1000},scope)};
    };
    if(proof){
      const ref=dataset.refs.find(x=>x.key===proof.key);
      const raw=ref&&await materialize(ref);
      if(!raw)fail(404,'semantic_source_missing','The cited source is no longer available.');
      return {contract:CONTRACT,collection:id,sourceKind:raw.kind,
        sourceVersion:ref.digest??null,fields:output(raw,ref).fields,
        ...(context.includeOwnerCitation&&typeof raw.ownerRecordId==='string'?{ownerRecordId:raw.ownerRecordId}:{})};
    }
    let at=cursor?.next??0, attempted=0;const rows=[];let unavailable=false;
    while(at<dataset.refs.length&&rows.length<limit&&attempted<96){
      const ref=dataset.refs[at++];attempted++;
      const raw=await materialize(ref);
      if(!raw){unavailable=true;continue;}
      if(where.some(w=>!valid(fields[w.field].type,raw.fields[w.field])||
        !filter(norm(fields[w.field].type,raw.fields[w.field]),w.op,norm(fields[w.field].type,w.value))))continue;
      rows.push(output(raw,ref));
    }
    const next=at<dataset.refs.length?seal({kind:'cursor',query:queryKey,next:at,revision:dataset.revision,exp:now()+15*60*1000},scope):null;
    return {contract:CONTRACT,collection:id,rows,nextCursor:next,
      coverage:{source:dataset.coverage??null,queryComplete:next===null,sourceUnavailable:unavailable}};
  }
  return {query:run};
}

