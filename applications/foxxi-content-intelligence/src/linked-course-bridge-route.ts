import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import type {RequestHandler} from 'express';
import {verifySessionToken, trustedAddressMap} from './auth.js';
import {createIsolatedFoxxiLinkedAsk, FOXXI_LINKED_ASK, type LinkedActor, type LinkedSourceRuntime} from './linked-course-boundary.mjs';

export {FOXXI_LINKED_ASK};

type FreshDirectoryRow=Readonly<{user_id:string; web_id:string; status:string; wallet_address?:string}>;
export function provideLinkedBrowserIdentity(config:Readonly<{
  tenantId:string;
  identityIssuer?:string;
  loadFreshUsers:()=>Promise<readonly FreshDirectoryRow[]>;
}>) {
  return async ({authorization}:Readonly<{authorization:string|null}>):Promise<LinkedActor|null>=>{
    try{
      const encoded=/^Bearer ([\w-]{1,4096})$/.exec(authorization??'')?.[1];
      if(!encoded||!config.tenantId||!config.identityIssuer)return null;
      const realm=new URL(config.identityIssuer);
      if(realm.protocol!=='https:'||realm.username||realm.password||realm.search||realm.hash||
         (realm.href!==config.identityIssuer&&realm.origin!==config.identityIssuer))return null;
      const users=await config.loadFreshUsers();
      const verified=verifySessionToken(encoded,trustedAddressMap(users));
      if(!verified.ok||Date.parse(verified.token.exp)<=Date.now())return null;
      const matches=users.filter(u=>u.user_id===verified.callerUserId||u.web_id===verified.callerDid||
        u.wallet_address?.toLowerCase()===verified.token.address.toLowerCase());
      if(matches.length!==1)return null;
      const member=matches[0]!;
      if(member.status!=='active'||member.user_id!==verified.callerUserId||member.web_id!==verified.callerDid||
         member.wallet_address?.toLowerCase()!==verified.token.address.toLowerCase())return null;
      return {issuer:config.identityIssuer,subject:verified.callerUserId,tenantId:config.tenantId,
        sessionEpoch:createHash('sha256').update(encoded).digest('base64url')};
    }catch{return null;}
  };
}

// Reserved route, but no real native authority or HTTPS rehearsal binding is implied.
// Inactive requests stop before constructing a raw request or hitting identity/native I/O.
export function foxxiLinkedCourseRoute(config:Readonly<{
  enabled:boolean; origin:string; authenticate:ReturnType<typeof provideLinkedBrowserIdentity>;
  sourceRuntime?:LinkedSourceRuntime;
}>):RequestHandler {
  const rt=config.sourceRuntime;
  const ready=config.enabled&&!!rt;
  const route=ready?createIsolatedFoxxiLinkedAsk({enabled:true,origin:config.origin,authenticate:config.authenticate,
    // The bridge mounts its standard metadata-only forwarded limiter before this handler.
    admit:()=>true,resolve:(actor,locator)=>rt.resolve(actor,locator)}):null;
  return async (req,res)=>{
    const stop=()=>{
      if(!req.destroyed)req.resume();
      if(!res.writableEnded&&!res.headersSent)res.status(404).json({status:'not-available'});
    };
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    if(!route||req.originalUrl!==FOXXI_LINKED_ASK||req.method!=='POST')return stop();
    const abort=new AbortController();
    const discard=()=>abort.abort();
    req.once('aborted',discard);
    res.once('close',discard);
    try{
      const headers=new Headers();
      for(const name of ['authorization','origin','content-type']){
        const value=req.get(name);if(value)headers.set(name,value);
      }
      const inbound={method:'POST',headers,body:Readable.toWeb(req) as ReadableStream<Uint8Array>,duplex:'half',signal:abort.signal} satisfies RequestInit & {duplex:'half'};
      const result=await route(new Request(config.origin+FOXXI_LINKED_ASK,inbound));
      if(abort.signal.aborted||res.writableEnded)return;
      result.headers.forEach((value,name)=>res.setHeader(name,value));
      res.status(result.status);
      res.end(await result.text());
    }catch{stop();}
    finally{req.off('aborted',discard);res.off('close',discard);}
  };
}

