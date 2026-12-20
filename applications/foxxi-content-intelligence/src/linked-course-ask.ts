import type {LinkedSourceRuntime, ScopedGraph as Scope} from './linked-course-boundary.mjs';
type Learner = Readonly<{subject:string;tenantId:string}>;
type Input = Readonly<{placement:string;selection:string;question:string}>;
type Placement = Readonly<{scope:Scope; sectionId:string}>;
type Ports<Request> = Readonly<{
  enabled:boolean;
  // Ordinary first-party authentication ONLY. Do not derive this from an LTI, AGS, or graph token.
  authenticate:(request:Request)=>Promise<Learner|null>;
  // Resolve server-owned placement/selection under current learner entitlement on every call.
  resolve:(learner:Learner,input:Pick<Input,'placement'|'selection'>)=>Promise<Placement|null>;
  graph:LinkedSourceRuntime['graph'];
}>;
const id=(s:unknown):s is string=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
const scopeFields=['tenantId','peerId','ltiIssuer','ltiClientId','ltiDeploymentId','ltiContextId','ltiResourceLinkId','sourceId','revision'] as const;

export function createVirtualCourseAsk<Request>(p:Ports<Request>){
 // Attach separately from the public authored-course Ask. No fallback, import, or chat transcript writes.
 return async (request:Request,raw:unknown)=>{
  if(!p.enabled||!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const q=raw as Record<string,unknown>;
  if(Object.keys(q).length!==3||!Object.hasOwn(q,'placement')||!Object.hasOwn(q,'selection')||!Object.hasOwn(q,'question')||
    !id(q.placement)||!id(q.selection)||typeof q.question!=='string'||q.question.length>1500||!q.question.trim())return null;
  const input={placement:q.placement,selection:q.selection,question:q.question};
  const locator=Object.freeze({placement:input.placement,selection:input.selection});
  try{
   const auth=await p.authenticate(request);
   if(!auth?.subject||!auth.tenantId)return null;
   const user=Object.freeze({...auth}), initial=await p.resolve(user,locator);
   if(!initial||initial.scope.tenantId!==user.tenantId||!id(initial.sectionId))return null;
   const scope=Object.freeze({...initial.scope}), sectionId=initial.sectionId;
   const evidence=await p.graph.evidence(scope,sectionId,input.question);
   const fresh=await p.resolve(user,locator);
   if(!fresh||fresh.sectionId!==sectionId||scopeFields.some(k=>scope[k]!==fresh.scope[k]))return null;
   if(!('status' in evidence))return null;
   return {status:evidence.status,answer:evidence.answer,citations:evidence.citations};
  }catch{return null;}
 };
}
