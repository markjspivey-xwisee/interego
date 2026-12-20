import {createVirtualCourseAsk} from './linked-course-ask.js';

export const FOXXI_LINKED_ASK = '/api/linked-course/v1/ask';
const MAX_UP=6500, MAX_DOWN=64_000;
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const str=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max;
const token=x=>str(x,128)&&/^[a-zA-Z0-9_-]+$/.test(x);
const jsonType=h=>/^application\/json(?:\s*;|$)/i.test(h??'');
const noStore=h=>['private','no-store'].every(k=>(h??'').split(',').some(t=>t.trim().toLowerCase()===k));
function httpsOrigin(v){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&u.origin===v;}catch{return false;}}
function requestFields(x){
 if(!exact(x,['placement','selection','question'])||!token(x.placement)||!token(x.selection)||!str(x.question,1500)||!x.question.trim())return null;
 return {placement:x.placement,selection:x.selection,question:x.question.trim()};
}
async function readBounded(body,limit){
 if(!body)throw Error('missing payload');
 const reader=body.getReader(), chunks=[];let n=0;
 try{for(;;){const c=await reader.read();if(c.done)break;
  n+=c.value.byteLength;if(n>limit)throw Error('payload bound');chunks.push(c.value);
 }
 const buffer=new Uint8Array(n);let at=0;for(const c of chunks){buffer.set(c,at);at+=c.byteLength;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
const headers={'cache-control':'private, no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','referrer-policy':'no-referrer','vary':'Authorization, Cookie, Origin'};
const outcome=(body,status=200)=>new Response(JSON.stringify(body),{headers,status});
const unavailable=()=>outcome({status:'not-available'},404);
function actor(a){return a&&[a.subject,a.tenantId,a.sessionEpoch,a.issuer].every(v=>str(v,256))?{subject:a.subject,tenantId:a.tenantId,sessionEpoch:a.sessionEpoch,issuer:a.issuer}:null;}
const identical=(x,y)=>!!x&&!!y&&x.subject===y.subject&&x.tenantId===y.tenantId&&x.sessionEpoch===y.sessionEpoch&&x.issuer===y.issuer;
function safeResult(x,providerOrigin){
 if(!exact(x,['status','answer','citations'])||!Array.isArray(x.citations)||x.citations.length>8)return null;
 if(x.status==='no-evidence')return x.answer===null&&x.citations.length===0?{status:'no-evidence',answer:null,citations:[]}:null;
 if(x.status!=='grounded'||!str(x.answer,1600)||!x.citations.length)return null;
 const citations=[];
 for(const c of x.citations){
  if(!exact(c,['sourceId','revision','sectionId','title','href','excerpt'])||
    ![c.sourceId,c.revision,c.sectionId].every(token)||!str(c.title,300)||!str(c.href,1024)||!str(c.excerpt,1600))return null;
  try{
   const u=new URL(c.href), section=u.searchParams.get('section'), passage=u.searchParams.get('p');
   const fields=[...u.searchParams.keys()];
   if(u.protocol!=='https:'||u.origin!==providerOrigin||u.username||u.password||u.href!==c.href||
      !/^\/courses\/[A-Za-z0-9_-]{1,128}\/modules\/[A-Za-z0-9_-]{1,128}$/.test(u.pathname)||
      fields.join(',')!=='section,p,rev'||!token(section)||!(typeof passage==='string'&&/^[A-Za-z0-9_-]{1,80}(?::[0-9]{1,8})?$/.test(passage))||
      u.searchParams.get('rev')!==c.revision||u.hash!=='#section-'+section)return null;
  }catch{return null;}
  citations.push({sourceId:c.sourceId,revision:c.revision,sectionId:c.sectionId,title:c.title,href:c.href,excerpt:c.excerpt});
 }
 if(x.answer!==citations[0].excerpt)return null;
 return {status:'grounded',answer:citations[0].excerpt,citations};
}

/** Unmounted, single-turn, read-only handler. Never compose a legacy ask, transcript, RAG trace
 * or context event. Ports are trusted server integrations, not caller payload. Fixture only.
 * authenticate rechecks current ordinary browser session and tenant (including epoch).
 * resolve rechecks exact native learner enrollment/placement, pinned owner policy, with an
 * opaque generation and provider origin; no browser-selected source/URL. Graph is the existing
 * dedicated evidence client with pre/post provider grant checks, no traces or imports. */
export function createIsolatedFoxxiLinkedAsk({
  enabled, origin, authenticate, admit, resolve,
}){
 const ready=enabled===true&&httpsOrigin(origin)&&
 [authenticate,admit,resolve].every(f=>typeof f==='function');
 if(!ready)return async()=>unavailable();
 return async req=>{
  try{
   if(req.method!=='POST'||req.url!==origin+FOXXI_LINKED_ASK||req.headers.get('origin')!==origin||
      !jsonType(req.headers.get('content-type'))||req.signal.aborted)return unavailable();
   const login=Object.freeze({authorization:req.headers.get('authorization'),cookie:req.headers.get('cookie'),origin});
   const user=actor(await authenticate(login));
   if(!user||await admit({tenantId:user.tenantId,subject:user.subject})!==true)return unavailable();
   const body=requestFields(await readBounded(req.body,MAX_UP));
   if(!body)return unavailable();
   const locator=Object.freeze({placement:body.placement,selection:body.selection});
   let bound=null;
   const ask=createVirtualCourseAsk({
    enabled:true,
    authenticate:async ()=>user,
    resolve:async(candidate,loc)=>{
      if(!identical(user,candidate)||req.signal.aborted||
        loc.placement!==locator.placement||loc.selection!==locator.selection)return null;
      const fresh=actor(await authenticate(login));
      if(!identical(user,fresh))return null;
      const current=await resolve(fresh,locator);
      if(!current||!str(current.generation,256)||!httpsOrigin(current.providerOrigin)||
        current.providerOrigin===origin||!current.placement||typeof current.evidence!=='function'||req.signal.aborted)return null;
      if(bound&&(bound.generation!==current.generation||bound.providerOrigin!==current.providerOrigin))return null;
      bound={generation:current.generation,providerOrigin:current.providerOrigin,evidence:current.evidence};
      return current.placement;
    },
    graph:{evidence:(...args)=>{if(!bound?.evidence)throw Error('linked scope unavailable');return bound.evidence(...args);}},
   });
   const result=await ask(req,body);
   if(!bound||!result||req.signal.aborted)return unavailable();
   const safe=safeResult(result,bound.providerOrigin);
   return safe?outcome(safe):unavailable();
  }catch{return unavailable();}
 };
}

/** Browser-only replacement view, not a ChatPanel history integration. Wire clear() on
 * sign-out, route unmount and pagehide; render only plain text with explicit canonical anchors.
 * The UI never forwards previous view text, model/system messages, notebook state or LLM config. */
export function createLinkedSingleTurnController({origin,providerOrigin,post,session,view}){
 const ready=httpsOrigin(origin)&&httpsOrigin(providerOrigin)&&origin!==providerOrigin&&
   [post,session,view].every(f=>typeof f==='function');
 if(!ready)return Object.freeze({clear(){},async ask(){return false;}});
 let pending=null;
 function clear(){pending?.abort();pending=null;view(null);}
 return Object.freeze({
  clear,
  async ask(candidate){
   clear();
   const input=requestFields(candidate), current=session();
   if(!input||!current||!str(current.bearer,4096)||!str(current.epoch,256))return false;
   const signal=new AbortController();pending=signal;
   try{
    const reply=await post(origin+FOXXI_LINKED_ASK,{
     method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
     signal:signal.signal,headers:{authorization:'Bearer '+current.bearer,'content-type':'application/json',accept:'application/json','cache-control':'no-store'},
     body:JSON.stringify(input),
    });
    if(reply.status!==200||reply.redirected||(reply.url&&reply.url!==origin+FOXXI_LINKED_ASK)||
       !jsonType(reply.headers.get('content-type'))||!noStore(reply.headers.get('cache-control'))){
       await reply.body?.cancel();return false;
    }
    const raw=await readBounded(reply.body,MAX_DOWN), fresh=session();
    if(signal.signal.aborted||pending!==signal||!fresh||fresh.epoch!==current.epoch||fresh.bearer!==current.bearer)return false;
    const plain=safeResult(raw,providerOrigin);
    if(!plain)return false;
    view(plain);
    return true;
   }catch{return false;}
   finally{if(pending===signal)pending=null;}
  }
 });
}
