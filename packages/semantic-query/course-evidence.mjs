
import { createHash } from 'node:crypto';
import { SemanticError } from './semantic-query.mjs';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const bad=message=>{throw new SemanticError(400,'semantic_course_query_invalid',message);};
const denied=()=>{throw new SemanticError(403,'semantic_course_scope_required','A verified course scope is required.');};
const short=x=>typeof x==='string'?x.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,512):null;
export const COURSE_EVIDENCE_COLLECTION={
  id:'urn:interego:semantic:learning:course-evidence',label:'Course passages',model:'Course graph',
  fields:{question:{type:'string',inputOnly:true,description:'Question for existing graph retrieval; filter with eq'},
    title:{type:'string',description:'Source passage title'},
    excerpt:{type:'string',description:'Opening text of the cited passage, at most 512 characters'},
    position:{type:'number',description:'Source sequence position'},
    href:{type:'string',description:'Authorized source deep link',relation:'cites'}},
  note:'Graph-backed matches only; ungrounded fallback never counts as evidence.'
};
// readVerifiedCourse must derive the course/tenant from server authorization.
// retrieve is the existing provider graph retriever, not a competing RAG pipeline.
export function courseEvidenceAdapter({readVerifiedCourse,retrieve,linkToSlide}){
  return {collections:[COURSE_EVIDENCE_COLLECTION],async load(ctx,collection,where=[],{operation}={}){
    if(collection!==COURSE_EVIDENCE_COLLECTION.id||typeof ctx.sourceScope!=='string'||!ctx.sourceScope)denied();
    const record=await readVerifiedCourse(ctx);
    if(!record?.course||record.scope!==ctx.sourceScope||typeof record.revision!=='string')denied();
    const {course}=record;
    const slides=course.slides??[];
    if(!Array.isArray(slides)||slides.length>10000||new Set(slides.map(x=>x.id)).size!==slides.length)
      throw new SemanticError(503,'semantic_course_unavailable','The authorized course index is unavailable.');
    const refs=slides.map(slide=>({key:digest([course.courseIri,slide.id]),digest:digest(slide),slide}));
    const byId=new Map(refs.map(ref=>[ref.slide.id,ref]));
    let selected=refs,question=null,retrieval='source-only';
    if(operation==='select'){
      const query=where.filter(x=>x.field==='question');
      if(query.length!==1||query.some(x=>x.op!=='eq'||typeof x.value!=='string'||!x.value.trim()))bad('Use one non-empty question filter with eq.');
      if(query.length){
        question=query[0].value;
        const context=await retrieve({question,primary:course});
        const grounded=context?.retrievalKind==='graph'&&context.seedConcepts?.length>0;
        const matched=new Set([...(context?.seedConcepts??[]),...(context?.expandedConcepts??[])]
          .filter(c=>c.course?.courseIri===course.courseIri).map(c=>c.conceptId));
        selected=grounded?[...new Set((context.citedSlides??[]).filter(c=>c.course?.courseIri===course.courseIri)
          .map(c=>byId.get(c.slideId)).filter(ref=>ref&&ref.slide.concept_ids?.some(id=>matched.has(id))))]:[];
        retrieval=grounded&&selected.length?'graph':'no-authorized-graph-match';
      }
    }
    return {refs:selected,revision:digest([record.revision,refs.map(r=>[r.key,r.digest])]),
      coverage:{source:'course-graph',retrieval,scope:'authorized-course-only'},
      async read(ref){
        const slide=ref.slide;
        let href=null;
        const link=linkToSlide?.(record,slide.id);
        if(typeof link==='string'&&link.length<=512&&typeof record.sourceOrigin==='string'){
          const parsed=new URL(link,record.sourceOrigin);
          if(parsed.protocol==='https:'&&parsed.origin===record.sourceOrigin&&!parsed.username&&!parsed.password)href=parsed.href;
        }
        return {kind:'CoursePassage',fields:{question,title:short(slide.title),excerpt:short(slide.transcript_combined),
          position:slide.sequence_index,href}};
      }};
  }};
}

