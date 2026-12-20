import type {KeyObject} from 'node:crypto';
import {signGraphRequest} from './graph-auth.js';
import {validateMeridianProtectedLink as validate} from './meridian-protected-link.js';

type Profile = NonNullable<Parameters<typeof validate>[0]>;
type Action = 'map'|'evidence';
type Scope = Readonly<{tenantId:string; peerId:string; ltiIssuer:string; ltiClientId:string; ltiDeploymentId:string; ltiContextId:string; ltiResourceLinkId:string; sourceId:string; revision:string}>;
type Grant = Readonly<{id:string; action:Action; scope:Scope; issuer:string; expiresAt:number; links:Profile}>;
type Ports = Readonly<{enabled:boolean; nowSec:()=>number; kid:string; key:KeyObject;
  // Backed by authoritative scoped placement and grants. This must return current state, not a cached flag.
  authorize:(scope:Scope,action:Action)=>Promise<Grant|null>;
  transport:(url:string,init:RequestInit)=>Promise<Response>;
}>;
type Dict=Record<string,unknown>;
const sid=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const str=(x:unknown,n:number):x is string=>typeof x==='string'&&!!x.trim()&&x.length<=n;
const obj=(x:unknown):x is Dict=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const exact=(x:unknown,ks:string[]):x is Dict=>obj(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const KEYS=['tenantId','peerId','ltiIssuer','ltiClientId','ltiDeploymentId','ltiContextId','ltiResourceLinkId','sourceId','revision'] as const;
function same(a:Scope,b:Scope){return KEYS.every(k=>str(a[k],512)&&a[k]===b[k]);}
function denied():never{throw Error('Meridian graph read not available');}
function origin(s:string):boolean{try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s;}catch{return false;}}
async function parse(r:Response):Promise<unknown>{
 if(r.status!==200||r.redirected||!r.body||
    !/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')??'')||
    !['private','no-store'].every(v=>(r.headers.get('cache-control')??'').toLowerCase().split(',').some(x=>x.trim()===v))) {
   await r.body?.cancel(); return denied();
 }
 const reader=r.body.getReader(), chunks:Uint8Array[]=[]; let n=0;
 try {
   while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>131072)return denied();chunks.push(value);}
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));
 } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createFoxxiMeridianClient(ports:Ports){
 async function query(scope:Scope,action:Action,selection?:Readonly<{sectionId:string;question:string}>){
  try {
   const bound=Object.freeze({...scope});
   const sectionId=selection?.sectionId, question=selection?.question;
   if(!ports.enabled||!sid(bound.sourceId)||!sid(bound.revision)||!same(bound,bound)||
      (action==='evidence'&&(!sid(sectionId)||!str(question,1500))))return denied();
   const current=async()=>{
    const g=await ports.authorize(bound,action);
    if(!g||g.action!==action||!same(bound,g.scope)||!sid(g.id)||!g.links.enabled||!origin(g.links.origin)||
       !Number.isSafeInteger(g.expiresAt)||g.expiresAt<=ports.nowSec())return denied();
    return {id:g.id,issuer:g.issuer,links:structuredClone(g.links)};
   };
   const grant=await current();
   if(action==='evidence'&&!grant.links.mappings.some(m=>m.kind!=='module'&&m.wireSectionId===sectionId&&
      m.sourceId===bound.sourceId&&m.revision===bound.revision))return denied();
   const path='/api/graph-federation/v1/'+action, url=grant.links.origin+path;
   const body=Buffer.from(JSON.stringify({sourceId:bound.sourceId,revision:bound.revision,...(action==='evidence'?{sectionId,question}:{})}));
   const authorization=signGraphRequest({key:ports.key,kid:ports.kid,issuer:grant.issuer,audience:grant.links.origin,grantId:grant.id,method:'POST',path,bodyBytes:body,nowSec:ports.nowSec()});
   const r=await ports.transport(url,{method:'POST',body,headers:{authorization,'content-type':'application/json',accept:'application/json','cache-control':'no-store'},redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});
   if(r.url&&r.url!==url){await r.body?.cancel();return denied();}
   const raw=await parse(r);
   const rechecked=await current();
   if(grant.id!==rechecked.id||grant.issuer!==rechecked.issuer||grant.links.origin!==rechecked.links.origin)return denied();
   if(!obj(raw)||raw.schema!=='course-graph/v1'||raw.sourceId!==bound.sourceId||raw.revision!==bound.revision)return denied();
   const link=(section:string,href:string)=>{
    const wire={action,sectionId:section,href,sourceId:bound.sourceId,revision:bound.revision};
    const old=validate(grant.links,wire), current=validate(rechecked.links,wire);
    return old&&current===old?old:denied();
   };
   if(action==='map'){
    if(!exact(raw,['schema','sourceId','revision','title','sections','edges'])||!str(raw.title,300)||
       !Array.isArray(raw.sections)||raw.sections.length>128||!Array.isArray(raw.edges)||raw.edges.length>256)return denied();
    const ids=new Set<string>(['course:'+bound.sourceId]);
    const sections=raw.sections.map(s=>{
     if(!exact(s,['sectionId','title','href'])||!sid(s.sectionId)||!str(s.title,300)||!str(s.href,1024)||ids.has(s.sectionId))return denied();
     ids.add(s.sectionId);
     return {sectionId:s.sectionId,title:s.title,href:link(s.sectionId,s.href)};
    });
    const edges=raw.edges.map(e=>{
     if(!exact(e,['from','to','kind'])||typeof e.from!=='string'||typeof e.to!=='string'||!ids.has(e.from)||!ids.has(e.to)||!sid(e.kind))return denied();
     return {from:e.from,to:e.to,kind:e.kind};
    });
    return {schema:raw.schema,sourceId:bound.sourceId,revision:bound.revision,title:raw.title,sections,edges};
   }
   if(!exact(raw,['schema','sourceId','revision','status','answer','citations'])||
      !Array.isArray(raw.citations)||raw.citations.length>8)return denied();
   if(raw.status==='no-evidence'&&raw.citations.length===0&&typeof raw.answer==='string'&&raw.answer.length<=1000)
     return {schema:raw.schema,sourceId:bound.sourceId,revision:bound.revision,status:raw.status,answer:null,citations:[]};
   if(raw.status!=='grounded'||!str(raw.answer,3000)||!raw.citations.length)return denied();
   const citations=raw.citations.map(c=>{
    if(!exact(c,['sourceId','revision','sectionId','title','href','excerpt'])||
       c.sourceId!==bound.sourceId||c.revision!==bound.revision||c.sectionId!==sectionId||!sid(c.sectionId)||
       !str(c.title,300)||!str(c.href,1024)||!str(c.excerpt,1600))return denied();
    return {sourceId:bound.sourceId,revision:bound.revision,sectionId:c.sectionId,title:c.title,href:link(c.sectionId,c.href),excerpt:c.excerpt};
   });
   // Display source evidence rather than arbitrary unstated peer prose.
   return {schema:raw.schema,sourceId:bound.sourceId,revision:bound.revision,status:raw.status,answer:citations[0]!.excerpt,citations};
  } catch {return denied();}
 }
 return {map:(scope:Scope)=>query(scope,'map'), evidence:(scope:Scope,sectionId:string,question:string)=>query(scope,'evidence',{sectionId,question})};
}
