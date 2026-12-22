/** Narrow single-placement private QA process. A checked config limits the cohort.
 * The config is never sufficient to grant enrollment, source consent or authority.
 * No command path is installed on the HTTP application. */
import { timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import { recoverSignedRequest, trustedAddressMap } from './auth.ts';
import { immutableCourseReader } from './immutable-linked-course.ts';
import { authoredPublicationDigest, graphNativeRecordKey, GRAPH_RECORD_KIND } from './linked-native-runtime.mjs';
import { prepareFoxxiOwnerStartup } from './owner-startup.mts';
import { tenantIdOf } from './tenant-context.ts';

const id = x => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(x);
const hex = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
const exact = (x, fields) => !!x && typeof x === 'object' && !Array.isArray(x) &&
  Object.keys(x).length === fields.length && fields.every(k => Object.hasOwn(x,k));
const one = (rows, test) => {
  if (!Array.isArray(rows)) return null;
  const hits = rows.filter(test);
  return hits.length === 1 ? hits[0] : null;
};
const key = person => person.webId.slice('did:ethr:'.length).toLowerCase();
const stamp = x => typeof x === 'string' && Number.isSafeInteger(Date.parse(x)) &&
  new Date(x).toISOString() === x ? Date.parse(x) : NaN;
const peerFields = ['tenant','issuer','audience','kid','fingerprint','client','deployment','context','resource'];
const who = ['operator','owner','learner'];
const schema = 'foxxi-graph-runtime/v1';
const route = '/api/foxxi/citations/v1/';
const requireOK = ok => { if (!ok) throw Error('citation stage unavailable'); };
const isOrigin = s => { try { const u = new URL(s); return u.protocol === 'https:' && u.origin === s; } catch { return false; } };
const isQA = s => isOrigin(s) && new URL(s).hostname.split('.').includes('qa') &&
  !/(?:^|\.)(?:xwisee\.com|ai\.studio|invalid)$/.test(new URL(s).hostname);

export function validateStage(c, now) {
  requireOK(c?.enabled === true && c.requireAuth === true && c.mode === 'isolated-synthetic' &&
    isQA(c.viewerOrigin) && isQA(c.identityIssuer) && isQA(c.peerOrigin) &&
    new Set([c.viewerOrigin,c.identityIssuer,c.peerOrigin]).size === 3 &&
    Number.isSafeInteger(c.start) && Number.isSafeInteger(c.end) && c.start <= now && now < c.end &&
    c.end - c.start <= 30 * 60_000);
  const pod = new URL(c.tenantPod);
  requireOK(isQA(pod.origin) && pod.href === c.tenantPod && c.tenantPod === pod.origin + pod.pathname &&
    /^\/[a-z0-9_-]{1,64}\/$/.test(pod.pathname) && c.tenant === tenantIdOf(c.tenantPod) &&
    [c.source,c.courseId,c.policyId,c.eventId,c.groupId].every(id));
  for (const k of who) requireOK(exact(c[k],['subject','webId']) && id(c[k].subject) &&
    typeof c[k].webId === 'string' && /^did:ethr:0x[a-fA-F0-9]{40}$/.test(c[k].webId));
  requireOK(new Set(who.map(k => c[k].subject)).size === 3 && new Set(who.map(k => key(c[k]))).size === 3);
  const segment = 'eth-' + key(c.owner).slice(2,14);
  requireOK([segment, 'u-' + segment].some(s => c.ownPod === pod.origin + '/' + s + '/') && c.ownPod !== c.tenantPod);
  requireOK(exact(c.peer,peerFields) && c.peer.tenant === c.tenant && c.peer.issuer === c.peerOrigin + '/' &&
    c.peer.audience === c.identityIssuer + '/' && hex(c.peer.fingerprint) &&
    ['client','deployment','context','resource','kid'].every(k => id(c.peer[k])));
}

function member(users, person) {
  const address = key(person);
  const row = one(users, u => u.user_id === person.subject || u.web_id === person.webId ||
    u.wallet_address?.toLowerCase() === address);
  return !!row && row.user_id === person.subject && row.web_id === person.webId && row.status === 'active' &&
    row.wallet_address?.toLowerCase() === address && trustedAddressMap([row]).get(address)?.userId === person.subject;
}

/** Explicit live membership AND a single assigned enrollment event under the exact policy.
 * Ignore audience tags and the public overlay. Ambiguity (including replacement) denies. */
export function directEnrollment(c, {directory, policies, events}, now) {
  if (!(c.start <= now && now < c.end) || !who.every(k => member(directory?.users,c[k]))) return false;
  const group = one(directory.groups, g => g.group_id === c.groupId);
  const policy = one(policies, p => p.policy_id === c.policyId);
  const event = one(events, e => e.event_id === c.eventId ||
    (e.user_id === c.learner.subject && e.course_id === c.courseId));
  return !!group && Array.isArray(group.member_ids) &&
    group.member_ids.filter(x=>x===c.learner.subject).length === 1 &&
    policy?.course_id === c.courseId && policy.enabled === true && policy.audience_group_id === c.groupId &&
    event?.event_id === c.eventId && event.user_id === c.learner.subject && event.course_id === c.courseId &&
    event.policy_id === c.policyId && event.status === 'pending' && event.completed_at == null &&
    stamp(event.assigned_at) <= now && now < stamp(event.due_at);
}

export function preparePrivateStage(config, {nativeFor, readSection, readPersistedSource, clock = Date.now}) {
  const c = structuredClone(config);
  validateStage(c,clock());
  const live = () => c.start <= clock() && clock() < c.end;
  const store = nativeFor(c.tenant);
  requireOK(store?.getResource && store?.updateResource);
  const directory = () => readSection('TenantDirectory');
  const readFreshDirectory = async tenant => {
    if (tenant !== c.tenant || !live()) return null;
    const users = (await directory())?.users;
    // Only exact configured principals are eligible for either role, with no alias collisions.
    return who.filter(k => member(users,c[k])).map(k => users.find(row => row.user_id === c[k].subject));
  };
  const enrolled = async () => {
    const [dir, policies, events] = await Promise.all([directory(),readSection('AssignmentPolicySet'),
      readSection('EnrollmentEventStream')]);
    return directEnrollment(c, {directory:dir,policies,events}, clock());
  };
  const actor = {id:c.learner.subject, key:key(c.learner)};
  const bindingKind = 'foxxi-citation-version-v1';
  const versionKey = revision => graphNativeRecordKey(bindingKind,c.tenant,c.source,revision);
  const binding = pin => ({pin,courseId:c.courseId,owner:c.owner,operator:c.operator,learner:c.learner,
    origin:c.viewerOrigin,peer:c.peer,eventId:c.eventId,policyId:c.policyId,groupId:c.groupId,start:c.start,end:c.end});
  const readNativeLearner = async ({placement,pin,learner}) =>
    live() && same(placement,c.peer) && same(learner,actor) && pin.source === c.source &&
    id(pin.revision) && hex(pin.digest) &&
    same(await store.getResource(bindingKind,versionKey(pin.revision)),binding(pin)) && await enrolled() && live();
  const verifyCitationSession = (session,path) => {
    const issued = stamp(session.iat), expires = stamp(session.exp), now = clock();
    const prefix = 'citation:' + c.viewerOrigin + '/citations/' + path.slice(route.length) + ':';
    return live() && path.startsWith(route) && session.sub === c.learner.webId &&
      issued >= c.start && issued <= now && now < expires && expires-issued <= 5*60_000 &&
      session.nonce.startsWith(prefix) && /^[a-f0-9]{16}$/.test(session.nonce.slice(prefix.length));
  };
  const service = c.identityIssuer + '/private/citation-command';
  const startup = prepareFoxxiOwnerStartup({
    enabled:true,requireAuth:true,tenant:c.tenant,viewerOrigin:c.viewerOrigin,identityIssuer:c.identityIssuer,
    ownPod:c.ownPod,commandAudience:service,adminWebId:c.operator.webId,fixedPeer:c.peer,
    nativeFor:t=>t===c.tenant && live()?store:null,readFreshDirectory,readNativeLearner,
    readPersistedSource,verifyCitationSession,clock,
  });
  requireOK(startup);
  const addressOf = (kind,...parts) => graphNativeRecordKey(kind,c.tenant,...parts);
  const publicationKey = pin => addressOf(GRAPH_RECORD_KIND.sourcePublication,pin.source,pin.revision,pin.digest);
  const assignmentKey = l => addressOf(GRAPH_RECORD_KIND.sourceAssignment,actor.id,l.source,l.revision,l.section,l.passage);
  const validPin = p => exact(p,['source','revision','digest']) && p.source === c.source && id(p.revision) && hex(p.digest);

  // This command never accepts course text. Match every pointer to the persisted author's
  // own immutable atom, exact SCO and verified body hash before recording metadata.
  const recordPublication = async (p, fresh) => {
    requireOK(validPin(p.pin) && Array.isArray(p.pins));
    const publication = {schema,tenant:c.tenant,...p.pin,provenance:'native-authored-v1',
      owner:c.owner.webId,ownerKey:key(c.owner),state:'immutable-verified',pins:p.pins};
    requireOK(authoredPublicationDigest(publication) === p.pin.digest);
    for (const part of p.pins) {
      requireOK(part.courseId === c.courseId && part.resourceName === 'shared-lattice');
      const loc = {source:c.source,revision:p.pin.revision,section:part.section,passage:part.passage};
      const read = immutableCourseReader(async()=>({tenant:c.tenant,...loc,...part,
        owner:publication.owner,podUrl:c.ownPod}), readPersistedSource);
      requireOK(await read({tenant:c.tenant,sourceId:c.source,revision:loc.revision},loc));
    }
    requireOK(member((await directory()).users,c.owner));
    // Freeze the mapping from a public source/revision to one digest, even across retries.
    await store.updateResource(bindingKind,versionKey(p.pin.revision),current=>{
      const value=binding(p.pin);
      requireOK(fresh() && (current === null || same(current,value)));
      return {value,result:true};
    });
    return store.updateResource(GRAPH_RECORD_KIND.sourcePublication,publicationKey(p.pin),current=>{
      requireOK(fresh() && current === null);
      return {value:publication,result:{recorded:true}};
    });
  };

  async function command(body) {
    try {
      requireOK(live() && exact(body,['_signature','_signed_payload']) &&
        typeof body._signed_payload === 'string' && body._signed_payload.length <= 16384 &&
        typeof body._signature === 'string' && body._signature.length <= 2048);
      const r = recoverSignedRequest(body);
      requireOK(r.ok && !r.sessionKey);
      const p = r.payload;
      const participant = ['record-publication','grant','revoke-grant'].includes(p.action) ? c.owner : c.operator;
      const fresh = () => live() && stamp(p.timestamp) >= c.start && stamp(p.timestamp) <= clock() &&
        clock() - stamp(p.timestamp) <= 60_000;
      requireOK(fresh() && r.signer.toLowerCase() === key(participant) && r.agentId === 'did:ethr:' + key(participant) &&
        p.service === service && same(p.placement,c.peer) && member((await directory()).users,participant));
      if (['register','revoke-peer','grant','revoke-grant'].includes(p.action)) {
        if (p.action === 'register' || p.action === 'grant') requireOK(p.expires <= c.end);
        if (p.action.endsWith('grant')) requireOK(validPin(p.pin));
        return await startup.privateOwnerCommand(body);
      }
      const common = ['action','agent_id','timestamp','placement','service','pin'];
      if (p.action === 'record-publication' && exact(p,[...common,'pins'])) return await recordPublication(p,fresh);
      const assign = p.action === 'assign';
      requireOK((assign || p.action === 'unassign') && exact(p,[...common,'learner','eventId','policyId',
        'locator','expected','peerReceipt','grantReceipt',...(assign?['expires']:[])]) &&
        validPin(p.pin) && exact(p.locator,['source','revision','section','passage']) &&
        p.locator.source === p.pin.source && p.locator.revision === p.pin.revision &&
        id(p.locator.section) && id(p.locator.passage) && same(p.learner,actor) &&
        p.eventId === c.eventId && p.policyId === c.policyId && uuid(p.peerReceipt) && uuid(p.grantReceipt));
      if (assign) {
        requireOK(p.expected === 0 && Number.isSafeInteger(p.expires) && p.expires <= c.end &&
          await startup.eligible({placement:c.peer,pin:p.pin,learner:actor,peerReceipt:p.peerReceipt,grantReceipt:p.grantReceipt}));
        const pub = await store.getResource(GRAPH_RECORD_KIND.sourcePublication,publicationKey(p.pin));
        requireOK(pub?.tenant === c.tenant && pub.ownerKey === key(c.owner) &&
          authoredPublicationDigest(pub) === p.pin.digest && pub.pins.some(r => r.courseId === c.courseId &&
          r.section === p.locator.section && r.passage === p.locator.passage));
      }
      return await store.updateResource(GRAPH_RECORD_KIND.sourceAssignment,assignmentKey(p.locator),current=>{
        requireOK(fresh());
        if (assign) {
          requireOK(current === null && clock() < p.expires);
          const value = {schema,tenant:c.tenant,subject:actor.id,key:actor.key,epoch:1,state:'assigned',
            locator:p.locator,peer:c.peer,pin:p.pin,peerReceipt:p.peerReceipt,grantReceipt:p.grantReceipt,
            issuedAt:clock(),expires:p.expires};
          return {value,result:{epoch:1}};
        }
        requireOK(p.expected === 1 && current?.state === 'assigned' && current.epoch === 1 &&
          same(current.locator,p.locator) && same(current.pin,p.pin) && same(current.peer,c.peer) &&
          current.subject === actor.id && current.key === actor.key &&
          current.peerReceipt === p.peerReceipt && current.grantReceipt === p.grantReceipt);
        return {value:{...current,state:'withdrawn',epoch:2},result:{epoch:2}};
      });
    } catch { return null; }
  }
  return Object.freeze({command, viewerRead:startup.viewerRead, live, origin:c.viewerOrigin});
}

export function installPrivateReader(app, stage, gateway) {
  requireOK(hex(gateway));
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('case sensitive routing',true);
  app.use((req,res,next)=>{
    res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Vary':'Authorization','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
    const token = req.get('X-Foxxi-Citation-Gateway');
    if (req.method !== 'GET' || req.get('Host') !== 'foxxi-graph-bridge.railway.internal:6080' ||
      req.get('Sec-Fetch-Site') !== 'same-origin' || (req.get('Origin') !== undefined && req.get('Origin') !== stage.origin) ||
      !hex(token) || !timingSafeEqual(Buffer.from(token),Buffer.from(gateway)) || !stage.live())
      return res.status(404).json({status:'not-available'});
    next();
  });
  app.get(route + ':source/:revision/:section/:passage',(req,res,next)=>{
    Promise.resolve(stage.viewerRead(req,res)).catch(next);
  });
  app.use((_req,res)=>res.status(404).json({status:'not-available'}));
  app.use((_err,_req,res,_next)=>res.status(404).json({status:'not-available'}));
}
