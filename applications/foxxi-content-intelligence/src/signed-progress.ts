import type { VerifyPrivateCaller } from './private-performance-auth.js';

export async function signedProgressInput(body: unknown, verify: VerifyPrivateCaller) {
  const caller = await verify(body, false);
  if (!caller.ok) return caller;
  const p = caller.payload;
  if (['learner', 'learner_did', 'subject_did', 'pod_url', 'learner_pod_url', 'course_pod', 'author_did', 'learner_kind', 'catalog_kind']
    .some(k => Object.hasOwn(p, k))) return { ok: false as const, status: 403, error: 'This endpoint only reads the signer’s own authored-course record.' };
  const c = p.course_id, s = p.section_id;
  if (p.purpose !== 'foxxi.scorm.own-progress' || typeof c !== 'string' || !c || c.length > 240 ||
      (s !== undefined && (typeof s !== 'string' || !s || s.length > 240))) {
    return { ok: false as const, status: 400, error: 'A valid signed authored-course progress request is required.' };
  }
  return { ok: true as const, did: caller.callerDid, courseId: c, sectionId: s as string | undefined };
}
