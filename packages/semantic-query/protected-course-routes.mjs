import {createHmac} from 'node:crypto';
import { ACTION, SemanticError } from './semantic-query.mjs';
import { createCourseSemanticHost } from './course-semantic-host.mjs';

const DENIAL='No current read grant for this course.';
const deny=()=>{throw new SemanticError(403,'semantic_course_scope_required',DENIAL);};
const same=(a,b)=>Boolean(a&&b&&a.length===b.length&&a.every((x,i)=>x===b[i]));
const binding=g=>[g.id,g.subject,g.actor,g.scope,g.courseIri,g.revision,g.version,
  g.expiresAt,JSON.stringify([...g.fields].sort())];
const valid=(g,c,now)=>g?.active===true&&g.action===ACTION&&g.id===c.grantId&&
  g.actor===c.actor&&g.subject===c.subject&&g.scope===c.scope&&g.courseIri===c.courseIri&&
  typeof g.version==='string'&&Boolean(g.version)&&typeof g.revision==='string'&&Boolean(g.revision)&&
  Number.isFinite(g.expiresAt)&&g.expiresAt>now()&&Array.isArray(g.fields)&&g.fields.length>0;

async function readBounded(request,maxBytes){
  const reader=request.body?.getReader();
  if(!reader)throw new SemanticError(400,'invalid_request','A signed JSON request is required.');
  const chunks=[]; let length=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>maxBytes){
        await reader.cancel().catch(()=>{});
        throw new SemanticError(413,'request_too_large','Signed request exceeds the size limit.');
      }
      chunks.push(value);
    }
    try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,length)));}
    catch{throw new SemanticError(400,'invalid_request','A signed JSON request is required.');}
  }finally{reader.releaseLock();}
}

// Mount only on a private bridge with the existing signature/delegation verifier
// and a durable grant registry. verifySigned must verify exact audience/action,
// method, route, expiry, claims and parameters, and atomically consume the nonce.
// A browser opening the route cannot resolve a citation without a fresh proof.
export function createProtectedCourseRoutes({origin,queryTarget,evidenceTarget,secret,verifySigned,
  readGrant,loadExactCourse,buildGraphContext,now=Date.now}){
  if(typeof verifySigned!=='function'||typeof readGrant!=='function')throw Error('Verified identity and course policy are required.');
  if(!secret||Buffer.byteLength(secret)<32)throw Error('A route token key is required.');
  const routeSecret=createHmac('sha256',secret).update(JSON.stringify([origin,queryTarget,evidenceTarget])).digest();
  const routes=new Map();
  for(const [target,ops] of [[queryTarget,['discover','select']],[evidenceTarget,['evidence']]]){
    const url=new URL(target,origin);
    if(routes.has(url.pathname))throw Error('Use separate query and evidence paths.');
    const host=createCourseSemanticHost({origin,target:url.href,secret:routeSecret,loadExactCourse,buildGraphContext,now,
      // Citations are opaque evidence tokens, never an unprotected player URL.
      protectedSlideLink:()=>null,
      async verifyCourseGrant(envelope,descriptor){
        const c=await verifySigned(envelope.body,descriptor);
        if(c?.verified!==true||c.action!==ACTION||c.audience!==origin||c.method!==descriptor.method||
          c.target!==descriptor.target||!c.actor||!c.subject||!c.grantId||!c.scope||!c.courseIri||
          !Number.isFinite(c.expiresAt)||c.expiresAt<=now()||!ops.includes(c.params?.op))deny();
        const g=await readGrant(c.grantId);
        if(!valid(g,c,now))deny();
        const authorized={...g,fields:[...g.fields],verified:true,target:origin,params:c.params};
        // Including grant ID prevents token reuse by a parallel grant version.
        authorized.version=JSON.stringify([g.id,g.version,g.revision]);
        const gSnapshot={...g,fields:[...g.fields]};
        envelope.recheck=async()=>{
          const live=await readGrant(c.grantId);
          if(c.expiresAt<=now()||!valid(live,c,now)||!same(binding(gSnapshot),binding(live)))deny();
        };
        return authorized;
      }
    });
    routes.set(url.pathname,{host,target:url.href});
  }
  const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff'}});
  return Object.freeze({
    async dispatch(request){
      const url=new URL(request.url), route=routes.get(url.pathname);
      if(!route||url.href!==route.target)return response({error:'not_found'},404);
      if(request.method!=='POST')return response({error:'method_not_allowed'},405);
      if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
        return response({error:'unsupported_media_type'},415);
      try{
        const body=await readBounded(request,16384);
        // Mutable server-local carrier; never add properties to signed input.
        const carrier={body};
        const result=await route.host.query(carrier);
        await carrier.recheck();
        return response(result);
      }catch(e){
        if(e instanceof SemanticError)return response({error:e.code,message:e.message},e.status);
        return response({error:'semantic_course_unavailable'},503);
      }
    }
  });
}
