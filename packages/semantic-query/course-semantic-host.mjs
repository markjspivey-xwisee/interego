
import { createSemanticQuery, SemanticError, CONTRACT, ACTION, PARAMETERS } from './semantic-query.mjs';
import { courseEvidenceAdapter, COURSE_EVIDENCE_COLLECTION } from './course-evidence.mjs';

// Private hosting seam. The bridge supplies an existing signed-envelope verifier
// AND a read-only course grant resolver; a valid signature alone is not a grant.
// No production router is assumed by this module.
export function createCourseSemanticHost({origin,target,secret,verifyCourseGrant,loadExactCourse,
    buildGraphContext,protectedSlideLink,now=Date.now}){
  const base=new URL(origin), endpoint=new URL(target,base);
  if(base.protocol!=='https:'||base.origin!==origin||endpoint.origin!==origin||endpoint.search||endpoint.hash||
    [verifyCourseGrant,loadExactCourse,buildGraphContext,protectedSlideLink].some(x=>typeof x!=='function'))
    throw Error('Configure a canonical origin, verifier, bound read and existing graph retrieval.');
  const description=Object.freeze({action:ACTION,target:endpoint.href,method:'POST',readOnly:true,contract:CONTRACT,parameters:PARAMETERS});
  const engine=createSemanticQuery({secret,now,adapters:[courseEvidenceAdapter({
    readVerifiedCourse: async ctx=>{
      const asset=await loadExactCourse(ctx.authorization);
      if(!asset||asset.scope!==ctx.sourceScope||asset.course?.courseIri!==ctx.authorization.courseIri||
          asset.revision!==ctx.authorization.revision||asset.sourceOrigin!==origin)
        throw new SemanticError(403,'semantic_course_scope_required','No current course grant for this source.');
      return asset;
    },
    retrieve:({question,primary})=>buildGraphContext({question,primary,federation:[]}),
    linkToSlide:(record,slideId)=>protectedSlideLink(record,slideId)
  })]});
  const deny=()=>{throw new SemanticError(403,'semantic_course_scope_required','No current course grant for this source.');};
  return {description,async query(envelope){
    const a=await verifyCourseGrant(envelope,description);
    if(!a?.verified||a.action!==ACTION||a.target!==origin||!a.subject||!a.actor||
      !a.scope||!a.courseIri||!a.revision||!a.version||!Number.isFinite(a.expiresAt)||a.expiresAt<=now()||
      !Array.isArray(a.fields)||!a.fields.length||!a.params||typeof a.params!=='object'||Array.isArray(a.params))deny();
    const supported=COURSE_EVIDENCE_COLLECTION.fields;
    if(a.fields.some(field=>typeof field!=='string'||!Object.hasOwn(supported,field)))deny();
    return engine.query({subject:a.subject,grantee:a.actor,grantId:a.version,sourceScope:a.scope,authorization:a,
      grants:{[COURSE_EVIDENCE_COLLECTION.id]:[...new Set(a.fields)]}},a.params);
  }};
}

