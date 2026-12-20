import {createHash} from 'node:crypto';
type Locator=Readonly<{source:string;revision:string;section:string;passage:string}>;
type Scope=Readonly<{tenant:string;sourceId:string;revision:string}>;
type ApprovedPin=Readonly<{tenant:string;source:string;revision:string;section:string;passage:string;
 podUrl:string;resourceName:string;contentAtomUri:string;courseId:string;owner:string;scoId:string;
 startUtf16:number;endUtf16:number;bodySha256:string}>;
type NativeSnapshot=(podUrl:string,contentType:'foxxi:Course',resourceName:string)=>Promise<readonly {contentAtomUri:string;contentType:string;content:unknown}[]|null>;
const sha=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const rec=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const approvedHttpsPod=(s:string)=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.search;}catch{return false;}};
/** bind resolvePin to private, native-only authority. Pass production persistedLatticeArtifacts directly, not its resident-cache cousin. */
export function immutableCourseReader(resolvePin:(scope:Scope,loc:Locator)=>Promise<ApprovedPin|null>,snapshot:NativeSnapshot){
 return async (scope:Scope,loc:Locator)=>{
  if(scope.sourceId!==loc.source||scope.revision!==loc.revision)return null;
  try{
   const record=await resolvePin(scope,loc);
   const p=record&&Object.freeze({...record});
   if(!p||p.tenant!==scope.tenant||p.source!==loc.source||p.revision!==loc.revision||p.section!==loc.section||p.passage!==loc.passage||
    !approvedHttpsPod(p.podUrl)||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(p.resourceName)||
    !p.contentAtomUri||!p.courseId||!p.owner||!p.scoId||!/^[a-f0-9]{64}$/.test(p.bodySha256)||
    !Number.isSafeInteger(p.startUtf16)||!Number.isSafeInteger(p.endUtf16)||p.startUtf16<0||p.endUtf16<=p.startUtf16||p.endUtf16-p.startUtf16>4000)return null;
   // Snapshot has no side effects on either persistent or resident course authority.
   // Don't search by ID or current head: both old and new atoms can be in one snapshot.
   const artifacts=await snapshot(p.podUrl,'foxxi:Course',p.resourceName);
   const matches=artifacts?.filter(a=>a.contentType==='foxxi:Course'&&a.contentAtomUri===p.contentAtomUri)??[];
   const c=matches.length===1?matches[0]!.content:null;
   if(!rec(c)||c.courseId!==p.courseId||c.authoredBy!==p.owner||!Array.isArray(c.scos))return null;
   const scos=c.scos.filter(s=>rec(s)&&s.id===p.scoId);
   const body=scos.length===1?scos[0]?.body:null;
   if(typeof body!=='string'||body.length>1048576||p.endUtf16>body.length||sha(body)!==p.bodySha256)return null;
   // Keep range boundaries from splitting a surrogate pair; never normalize source.
   const low=(n:number)=>n>=0xdc00&&n<=0xdfff;
   if(low(body.charCodeAt(p.startUtf16))||low(body.charCodeAt(p.endUtf16)))return null;
   const excerpt=body.slice(p.startUtf16,p.endUtf16);
   return {sourceId:loc.source,revision:loc.revision,sections:[{sectionId:loc.section,passages:[{passageId:loc.passage,excerpt}]}]};
  }catch{return null;}
 };
}
