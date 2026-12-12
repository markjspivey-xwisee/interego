// A read-only graph view over a single authenticated owner's existing import index.
const TYPES = new Set(['Observation','DiagnosticReport','Condition','Procedure','MedicationRequest',
  'MedicationAdministration','AllergyIntolerance','Encounter','Immunization','CarePlan']);
const FIELDS = new Set(['view','resourceType','from','through','limit']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function invalid(message) {
  throw Object.assign(new Error(message),{status:400,code:'atlas_query_invalid'});
}
function day(value) {
  if (typeof value!=='string'||!DAY.test(value)) return null;
  const t=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?value:null;
}
function observedDay(raw) {
  if(typeof raw!=='string')return null;
  if(raw.length!==10&&!/^\d{4}-\d{2}-\d{2}T/.test(raw))return null;
  return day(raw.slice(0,10));
}
export function parsePrivateAtlasQuery(params={}) {
  if(!params||typeof params!=='object'||Array.isArray(params)||Object.keys(params).some(k=>!FIELDS.has(k)))invalid('Use only view, resourceType, from, through, and limit. Account selection is not supported.');
  const {view='overview',resourceType,from,through,limit=8}=params;
  if(!['overview','timeline'].includes(view))invalid('Choose overview or timeline.');
  if(resourceType!==undefined&&!TYPES.has(resourceType))invalid('Choose one of the documented resource types.');
  if((from!==undefined&&!day(from))||(through!==undefined&&!day(through))||(from&&through&&from>through))invalid('Use a valid date range in YYYY-MM-DD format.');
  if(!Number.isSafeInteger(limit)||limit<1||limit>12)invalid('Limit must be an integer from 1 to 12.');
  return {view,resourceType,from,through,limit};
}
function label(raw,type) {
  if (!raw || raw.resourceType!==type) return null;
  const code=type==='MedicationRequest'||type==='MedicationAdministration'?raw.medicationCodeableConcept:type==='Immunization'?raw.vaccineCode:raw.code;
  const s=code?.text??(Array.isArray(code?.coding)?code.coding.find(c=>typeof c?.display==='string')?.display:undefined);
  return typeof s==='string'&&s.trim()?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,160):null;
}
export async function queryPrivateAtlas(index,params,readOwnedRecord) {
  const q=parsePrivateAtlasQuery(params);
  const rows=[];
  for(const row of Array.isArray(index)?index:[]){
    if(row?.source!=='duke'||!TYPES.has(row.resourceType)||(q.resourceType&&row.resourceType!==q.resourceType)||typeof row.id!=='string'||row.id.length>2100)continue;
    const clinicalDate=observedDay(row.clinicalDate);
    if ((q.from||q.through)&&(!clinicalDate||(q.from&&clinicalDate<q.from)||(q.through&&clinicalDate>q.through)))continue;
    rows.push({citationId:row.id,resourceType:row.resourceType,clinicalDate});
  }
  const counts=Object.create(null);
  for(const r of rows)counts[r.resourceType]=(counts[r.resourceType]??0)+1;
  const items=[];
  if(q.view==='timeline'){
    rows.sort((a,b)=>(b.clinicalDate??'').localeCompare(a.clinicalDate??'')||a.citationId.localeCompare(b.citationId));
    for(const r of rows.slice(0,q.limit)){
      const saved=await readOwnedRecord(r.citationId);
      const valid=saved?.source==='duke'&&saved.id===r.citationId&&saved.raw?.resourceType===r.resourceType;
      if(!valid)continue;
      items.push({...r,label:label(saved.raw,r.resourceType),source:'Duke MyChart',
        interpretation:r.resourceType==='MedicationRequest'?'Prescription order; not dispensing or current use.':null});
    }
  }
  return {view:q.view,source:'duke',private:true,readOnly:true,total:rows.length,counts,items,
    hasMore:q.view==='timeline'&&rows.length>q.limit,
    coverage:'Previously synced, supported resources only. Missing records are not negative findings. No upcoming appointment feed.',
    graph:{relations:items.map(r=>({subject:r.resourceType,predicate:'hasPrivateSourceEvidence',object:r.citationId}))}};
}
export const privateAtlasQueryParameters={view:'overview | timeline (default overview)',
  resourceType:'Optional '+[...TYPES].join(' | '),from:'Optional inclusive YYYY-MM-DD clinical date',
  through:'Optional inclusive YYYY-MM-DD clinical date',limit:'Integer 1–12 (default 8); no offset or export'};
export function privateAtlasAgentEntry(base,affordance) {
  return {version:'1.0',name:'Interego Health Connections · Private Atlas',
    human:base+'/#private-atlas',profile:base+'/profile.ttl',affordances:[affordance],
    access:{account:'Use the same Interego account that owns the imports. The signed agent controller selects the account, not the request fields.',
      readOnlyOperation:true,automaticAccessGrant:false,privateRecordsInDiscovery:false},
    start:{sequence:['Ask the account owner to approve this query.','Use sign_request with this payload and a fresh random nonce.',
      'Pass the exact signed envelope to act, using profile as descriptor_url and the same action_iri. Do not copy the chart or request broader access.'],
      payload:{action:affordance.action,target:base,params:{view:'overview'},nonce:'<fresh random string of at least 16 characters>'}},
    coverage:{appointments:'not imported',prescriptions:'orders only, not fills or adherence',publicSnapshot:'not used by this interface',bulkExport:'not offered'}};
}
