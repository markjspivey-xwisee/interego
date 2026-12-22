import {createHash} from 'node:crypto';
import {decodeToken,trustedAddressMap,verifySessionToken} from './auth.ts';
import {preparePrivateOwnerWorker} from './owner-worker.mts';

import type {Request,Response} from 'express';

interface NativeResources {
 getResource<T>(kind:string,id:string):Promise<T|null>;
 updateResource<T,R>(kind:string,id:string,mutate:(current:T|null)=>{value:T|null;result:R}):Promise<R>;
}
type DirectoryRow=Readonly<{user_id:string;web_id:string;status:string;wallet_address?:string}>;
type Startup = Readonly<{
 enabled:boolean;requireAuth:boolean;tenant:string;viewerOrigin:string;identityIssuer:string;
 ownPod:string;commandAudience:string;adminWebId:string;fixedPeer:Readonly<Record<string,string>>;
 nativeFor:(tenant:string)=>NativeResources|null;
 readFreshDirectory:(tenant:string)=>Promise<readonly DirectoryRow[]|null>;
 readNativeLearner:(input:unknown)=>Promise<boolean>;
 readPersistedSource:(pod:string,type:'foxxi:Course',name:string)=>Promise<readonly {contentAtomUri:string;contentType:string;content:unknown}[]|null>;
 verifyCitationSession?:(session:{sub:string;iat:string;exp:string;nonce:string},path:string)=>boolean;
 clock:()=>number;
}>;
const id=/^[A-Za-z0-9_-]{1,128}$/;
const origin=(s:string)=>{try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s;}catch{return false;}};

/** Compose only in trusted startup; `nativeFor` is the bridge nativeResourcesFor, never a sealed fallback.
 * Returns the signed owner command to its private worker separately from the Express reader. */
export function prepareFoxxiOwnerStartup(config:Startup){
 if(config.requireAuth!==true || config.enabled!==true || !origin(config.viewerOrigin) || !origin(config.identityIssuer) ||
    typeof config.nativeFor!=='function' || typeof config.readFreshDirectory!=='function')return null;
 const nativeFor=(tenant:string)=>{
   if(tenant!==config.tenant)return null;
   const store=config.nativeFor(tenant);
   return store&&typeof store.getResource==='function'&&typeof store.updateResource==='function'?store:null;
 };
 if(!nativeFor(config.tenant))return null;
 const worker=preparePrivateOwnerWorker({...config,nativeFor});
 if(!worker)return null;
 const identity=async(authorization:string|undefined,path:string)=>{
   try {
    const token=/^Bearer ([\w-]{1,4096})$/.exec(authorization??'')?.[1];
    if(!token)return null;
    const users=await config.readFreshDirectory(config.tenant);
    if(!Array.isArray(users))return null;
    const v=verifySessionToken(token,trustedAddressMap(users));
    if(!v.ok||Date.parse(v.token.exp)<=Date.now()||!id.test(v.callerUserId))return null;
    if(config.verifyCitationSession && config.verifyCitationSession(v.token,path)!==true)return null;
    const key=v.token.address.toLowerCase();
    const matches=users.filter(u=>u.user_id===v.callerUserId||u.web_id===v.callerDid||u.wallet_address?.toLowerCase()===key);
    const u=matches[0];
    if(matches.length!==1||u.status!=='active'||u.user_id!==v.callerUserId||u.web_id!==v.callerDid||u.wallet_address?.toLowerCase()!==key)return null;
    return {issuer:config.identityIssuer,tenantId:config.tenant,subject:u.user_id,key,sessionEpoch:createHash('sha256').update(token).digest('base64url')};
   }catch{return null;}
 };
 const viewerRead=async(req:Request,res:Response)=>{
   res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Authorization'});
   const unavailable=()=>res.status(404).json({status:'not-available'});
   const [source,revision,section,passage]=Object.values(req.params);
   if(req.method!=='GET'||![source,revision,section,passage].every(v=>typeof v==='string'&&id.test(v))||
      req.originalUrl!=='/api/foxxi/citations/v1/'+[source,revision,section,passage].join('/'))return unavailable();
   const citation=await worker.read(()=>identity(req.get('authorization'),req.originalUrl),{source,revision,section,passage});
   if (citation && config.verifyCitationSession) {
     const token=decodeToken(req.get('authorization')?.slice(7) ?? '');
     if (!token || !config.verifyCitationSession(token,req.originalUrl))return unavailable();
   }
   return citation ? res.json(citation) : unavailable();
 };
 return Object.freeze({eligible:worker.eligible,privateOwnerCommand:worker.command,viewerRead});
}
