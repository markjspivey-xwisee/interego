
import { createHash } from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('base64url');
const string=v=>typeof v==='string'&&v.trim()?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,512):null;
const asDate=v=>{
  if(typeof v!=='string')return null;
  if(/^\d{4}-\d\d-\d\d$/.test(v))return v;
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v)||!Number.isFinite(Date.parse(v)))return null;
  return new Date(v).toISOString();
};
const f=(type,description,relation)=>({type,description,...(relation?{relation}:{})});
const common={
  at:f('date','Source event date or timestamp; precision retained'),
  dateMeaning:f('string','What the reported event date means'),
  label:f('string','Source label, not inferred'),
  concept:f('string','Source concept identifier','about'),
  status:f('string','Source status, not a claim about current state')
};
const quantities={
  value:f('number','Reported numeric value; never imputed'),
  unit:f('string','Exact reported unit; do not combine unlike units'),
  unitSystem:f('string','Source coding system for the unit'),
  unitCode:f('string','Exact coded unit'),
  comparator:f('string','Source comparison qualifier, if any'),
};
const FHIR_KINDS=['Observation','Condition','DiagnosticReport','Procedure','MedicationRequest','MedicationAdministration',
  'AllergyIntolerance','Encounter','Immunization','CarePlan','Appointment','MedicationDispense','DocumentReference'];
const idFor=type=>'urn:interego:semantic:fhir:r4:'+type;
export const FHIR_COLLECTIONS=Object.freeze(FHIR_KINDS.map(type=>Object.freeze({
  id:idFor(type),label:type,model:'FHIR R4',fields:Object.freeze({...common,...(type==='Observation'?quantities:{})}),
  note:type==='MedicationRequest'?'Prescription orders only, not dispensing or adherence.':
    type==='DocumentReference'?'Source metadata only. Document and binary bodies are not returned.':
    'Previously imported source coverage only; absent records are not negative findings.'
})));
const fhirConcept=(value)=>{
  const coding=Array.isArray(value?.coding)?value.coding.find(c=>string(c?.system)&&string(c?.code)):null;
  return {label:string(value?.text??coding?.display),concept:coding?string(coding.system+'|'+coding.code):null};
};
function fhirFields(saved,meta){
  const raw=saved.raw,type=raw.resourceType;
  const code=type.startsWith('Medication')?raw.medicationCodeableConcept:type==='Immunization'?raw.vaccineCode:
    type==='DocumentReference'?raw.type:type==='AllergyIntolerance'?raw.code:raw.code;
  // Use the actual effective timestamp (when present), not retrieval time.
  const at=asDate(meta.clinicalDate??saved.clinicalDate??(type==='Appointment'?raw.start:null));
  const q=type==='Observation'?raw.valueQuantity:null;
  return {...fhirConcept(code),at,dateMeaning:string(saved.dateMeaning),
    status:string(raw.status??raw.clinicalStatus?.coding?.[0]?.code),
    ...(q?{value:q.value,unit:string(q.unit),unitSystem:string(q.system),
      unitCode:string(q.code),comparator:string(q.comparator)}:{})};
}
export function fhirImportAdapter({readIndex,readRecord,source,coverage}){
  return {collections:FHIR_COLLECTIONS,async load(context,id){
    const collection=FHIR_COLLECTIONS.find(c=>c.id===id);
    if(!collection)throw Error('Unknown FHIR collection');
    const all=await readIndex(context);
    const rows=all.filter(r=>r.source===source&&r.resourceType===collection.label&&typeof r.id==='string')
      .sort((a,b)=>String(b.clinicalDate??'').localeCompare(String(a.clinicalDate??''))||a.id.localeCompare(b.id));
    const refs=rows.map(r=>({key:hash(r.id),digest:r.digest??null,meta:r}));
    return {refs,revision:hash(refs.map(x=>[x.key,x.digest])),
      coverage:coverage?.(context,collection.label)??{source,state:'unknown'},
      async read(ref){
        const saved=await readRecord(context,ref.meta.id);
        if(!saved||saved.deleted||saved.id!==ref.meta.id||saved.source!==source||saved.raw?.resourceType!==collection.label)return null;
        // Index revision and payload must correspond; don't show a newer record under an older citation.
        if(ref.digest&&createHash('sha256').update(JSON.stringify(saved.raw)).digest('hex')!==ref.digest)return null;
        return {kind:collection.label,fields:fhirFields(saved,ref.meta),ownerRecordId:ref.meta.id};
      }};
  }};
}

const XA='urn:interego:semantic:xapi:statement';
export const XAPI_COLLECTION={id:XA,label:'Learning statements',model:'xAPI',
  fields:{at:f('date','Statement timestamp'),verb:f('string','Verb IRI','usesVerb'),object:f('string','Activity IRI','about'),
    value:f('number','Scaled score exactly as reported'),unit:f('string','Scaled score unit'),
    completed:f('boolean','Source completion assertion'),success:f('boolean','Source success assertion')},
  note:'No actor details, course content body, or LRS credentials are returned.'};
// Hooks must query the existing authenticated LRS with both verified tenant and learner/course scope.
// This adapter also discards mismatching scope tags before enabling the bridge query.
export function xapiStatementAdapter({list,read}){
  const belongs=(row,c)=>row?.scope===c.sourceScope;
  return {collections:[XAPI_COLLECTION],async load(c,id){
    if(id!==XA||typeof c.sourceScope!=='string'||!c.sourceScope)throw Error('Missing authorized learning scope');
    const refs=(await list(c)).filter(r=>belongs(r,c)&&typeof r.id==='string'&&typeof r.digest==='string')
      .sort((a,b)=>String(b.at??'').localeCompare(String(a.at??''))||a.id.localeCompare(b.id))
      .map(r=>({key:hash(r.id),digest:r.digest,id:r.id}));
    return {refs,revision:hash(refs.map(r=>[r.key,r.digest])),coverage:{source:'xAPI',state:'authorized-statements-only'},
      async read(ref){
        const row=await read(c,ref.id), s=row?.statement;
        if(!belongs(row,c)||row.digest!==ref.digest||!s||s.id!==ref.id||row.voided)return null;
        const activity=s.object?.objectType===undefined||s.object?.objectType==='Activity';
        return {kind:'Statement',fields:{at:asDate(s.timestamp),verb:string(s.verb?.id),
          object:activity?string(s.object?.id):null,value:s.result?.score?.scaled,
          unit:Number.isFinite(s.result?.score?.scaled)?'xAPI scaled score':null,
          completed:s.result?.completion,success:s.result?.success}};
      }};
  }};
}

