import {createHash,randomBytes,sign,verify,type KeyObject} from 'node:crypto';
// Types are the existing course-graph/v1 verifier port, not a dependency on Meridian's server.
type Binding=Readonly<{issuer:string;client:string;deployment:string;resourceLink:string;tenant:string;sourceId:string;revision:string}>;
type Proof=Readonly<{binding:Binding;grantId:string}>;
type Request={method:string;path:string;authorization?:string;bodyBytes:Uint8Array};
const TYPE='course-graph-request+jwt';
const id=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const nonce=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_-]{22,86}$/.test(x);
const permitted=(m:string,p:string)=>m==='POST'&&['/api/graph-federation/v1/map','/api/graph-federation/v1/evidence'].includes(p);
const b64=(v:object)=>Buffer.from(JSON.stringify(v)).toString('base64url');
const bytes=(v:string,max:number)=>{
 if(!/^[a-zA-Z0-9_-]+$/.test(v))throw Error('invalid base64url');
 const b=Buffer.from(v,'base64url');if(b.length>max||b.toString('base64url')!==v)throw Error('noncanonical');return b;
};
const decode=(v:string,max:number)=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes(v,max))) as Record<string,unknown>;
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const exact=(o:Record<string,unknown>,ks:string[])=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const httpsOrigin=(s:string)=>{try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s;}catch{return false;}};
export function signGraphRequest(i:{key:KeyObject;kid:string;issuer:string;audience:string;grantId:string;method:string;path:string;bodyBytes:Uint8Array;nowSec:number}):string{
 if(i.key.asymmetricKeyType!=='ed25519'||i.key.type!=='private'||!id(i.kid)||!id(i.grantId)||!httpsOrigin(i.issuer)||
    !httpsOrigin(i.audience)||!permitted(i.method,i.path)||i.bodyBytes.length>4096||!Number.isSafeInteger(i.nowSec))throw Error('invalid graph proof inputs');
 const h=b64({typ:TYPE,alg:'EdDSA',kid:i.kid});
 const c=b64({iss:i.issuer,aud:i.audience,iat:i.nowSec,exp:i.nowSec+30,jti:randomBytes(18).toString('base64url'),
   method:i.method,path:i.path,bodySha256:hash(i.bodyBytes),grantId:i.grantId});
 const p=h+'.'+c;return 'Bearer '+p+'.'+sign(null,Buffer.from(p),i.key).toString('base64url');
}
/** Ports must resolve only explicitly registered graph auth keys and atomically reserve jti in the shared authority. */
export function verifyGraphProof(p:{audience:string;nowSec:()=>number;
 lookup:(key:{issuer:string;kid:string;grantId:string})=>Promise<{key:KeyObject;proof:Proof}|null>;
 consume:(key:{issuer:string;kid:string;jti:string;exp:number})=>Promise<boolean>;
}): (r:Request)=>Promise<Proof|null> {
 return async r=>{
  if(!httpsOrigin(p.audience)||!permitted(r.method,r.path)||r.bodyBytes.length>4096||!r.authorization||
     r.authorization.length>4096||!r.authorization.startsWith('Bearer '))return null;
  try{
   const parts=r.authorization.slice(7).split('.');if(parts.length!==3)return null;
   const [h,b,s]=parts as [string,string,string];
   const hdr=decode(h,240), c=decode(b,2048);
   if(!exact(hdr,['typ','alg','kid'])||hdr.typ!==TYPE||hdr.alg!=='EdDSA'||!id(hdr.kid)||
      !exact(c,['iss','aud','iat','exp','jti','method','path','bodySha256','grantId'])||
      typeof c.iss!=='string'||!httpsOrigin(c.iss)||c.aud!==p.audience||!nonce(c.jti)||!id(c.grantId)||
      c.method!==r.method||c.path!==r.path||c.bodySha256!==hash(r.bodyBytes)||
      typeof c.iat!=='number'||!Number.isSafeInteger(c.iat)||typeof c.exp!=='number'||!Number.isSafeInteger(c.exp))return null;
   const now=p.nowSec();
   if(!Number.isSafeInteger(now)||c.iat>now+5||c.iat<now-45||c.exp<=now||c.exp<=c.iat||c.exp-c.iat>30)return null;
   const registered=await p.lookup({issuer:c.iss,kid:hdr.kid,grantId:c.grantId});
   if(!registered||registered.key.asymmetricKeyType!=='ed25519'||registered.key.type!=='public'||
     registered.proof.binding.issuer!==c.iss||registered.proof.grantId!==c.grantId)return null;
   const signature=bytes(s,64);
   if(signature.length!==64||!verify(null,Buffer.from(h+'.'+b),registered.key,signature))return null;
   if(!await p.consume({issuer:c.iss,kid:hdr.kid,jti:c.jti,exp:c.exp}))return null;
   return registered.proof;
  }catch{return null;}
 };
}
