// Pure projection of one learner's existing xAPI outcomes. Never guesses an activity ID.
const ADL = 'http://adlnet.gov/expapi/verbs/';
const obj = (x: unknown): Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {};
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function scopedProgress(input: {
  statements: readonly unknown[];
  actor: { homePage: string; name: string };
  activityId: string | readonly string[];
  // Deployment supplies a verifier for scores claimed to be graded by the LMS.
  trustsGrade: (statement: Record<string, unknown>) => boolean;
}) {
  const ids = new Set(typeof input.activityId === 'string' ? [input.activityId] : input.activityId);
  const records = input.statements.map(obj).filter(s => {
    const a = obj(s.actor), account = obj(a.account), activity = obj(s.object);
    return a.objectType === 'Agent' && account.homePage === input.actor.homePage &&
      account.name === input.actor.name && activity.objectType === 'Activity' &&
      typeof activity.id === 'string' && ids.has(activity.id) && typeof s.id === 'string' && s.id.length > 0 &&
      typeof s.timestamp === 'string' && Number.isFinite(Date.parse(s.timestamp));
  }).sort((a, b) => Date.parse(b.timestamp as string) - Date.parse(a.timestamp as string));
  const completion = records.find(s => {
    const verb = obj(s.verb).id, result = obj(s.result);
    return verb === ADL + 'completed' || ((verb === ADL + 'passed' || verb === ADL + 'failed') && result.completion === true);
  });
  const scored = records.find(s => {
    const score = obj(obj(s.result).score);
    return (obj(s.verb).id === ADL + 'passed' || obj(s.verb).id === ADL + 'failed' || obj(s.verb).id === ADL + 'scored') &&
      input.trustsGrade(s) && (finite(score.scaled) || finite(score.raw));
  });
  const score = obj(obj(scored?.result).score);
  return {
    completion: completion ? { statementId: completion.id as string } : null,
    score: scored ? {
      statementId: scored.id as string,
      ...(finite(score.scaled) ? { scaled: score.scaled } : {}),
      ...(finite(score.raw) ? { raw: score.raw } : {}),
      ...(finite(score.max) ? { max: score.max } : {}),
    } : null,
  };
}
