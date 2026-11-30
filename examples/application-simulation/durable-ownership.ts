/**
 * L3 responsibility composition: data for signed-domain/v1, not another
 * executor. The owner, delegate and independent evidence issuers are DIDs.
 * The contract records external effects; it never performs those effects.
 */
import {
  SIGNED_DOMAIN_RUNTIME, type ApplicationAction, type Json, type ResolvedApplicationLab,
} from '../../integrations/application-runtime/application-lab-runtime.js';
import type { RulePack } from './rule-packs.js';

export interface OwnershipCharter {
  id: string;
  area: string;
  owner: string;
  deploymentVerifier: string;
  measurementVerifier: string;
  deliveryVerifier: string;
  metric: string;
  protocol: string;
  direction: 'lower' | 'higher';
  minimumImprovement: number;
  phaseSlaHours: number;
}

const all = (...guards: Json[]): Json => ({ op: 'all', guards });
const eq = (left: Json, right: Json): Json => ({ op: 'eq', left, right });
const ne = (left: Json, right: Json): Json => ({ op: 'ne', left, right });
const none = (path: string, where: Json): Json => ({ op: 'none', path, where });
const set = (path: string, value: Json): Record<string, Json> => ({ op: 'set', path: '$state.' + path, value });
const append = (path: string, by: string, value: Json): Record<string, Json> => ({ op: 'appendUnique', path: '$state.' + path, by, value });
const input = (name: string, type: 'iri' | 'string' | 'number') => ({ name, type, required: true });

export function durableOwnership(c: OwnershipCharter): RulePack {
  const identities = [c.owner, c.deploymentVerifier, c.measurementVerifier, c.deliveryVerifier];
  if (identities.some(d => !/^did:[a-z0-9]+:.+$/i.test(d)) || new Set(identities).size !== identities.length)
    throw new Error('owner and independent evidence issuers must be distinct DIDs');
  if (!/^urn:[^\s]+$/.test(c.id) || !c.area.trim() || !c.metric.trim() || !c.protocol.trim()
    || [c.id, c.area, c.metric, c.protocol, ...identities].some(v => v.startsWith('$'))
    || !['lower', 'higher'].includes(c.direction)
    || !Number.isFinite(c.minimumImprovement) || c.minimumImprovement <= 0
    || !Number.isFinite(c.phaseSlaHours) || c.phaseSlaHours <= 0)
    throw new Error('invalid responsibility charter');
  const id = c.id;
  const action = (local: string, fields: Omit<ApplicationAction, 'actionIri'>): ApplicationAction => ({
    actionIri: id + ':' + local, method: 'POST', target: SIGNED_DOMAIN_RUNTIME, ...fields,
  });
  const owner = eq('$actor', '$state.charter.owner');
  const delegate = all(eq('$state.assignment', 'active'), eq('$actor', '$state.delegate'));
  const phase = (p: string) => all(delegate, eq('$state.phase', p));
  const enter = (p: string) => [set('phase', p), set('phaseSince', '$now')];
  const evidence = (kind: string, signer: string, ...fields: ReturnType<typeof input>[]) => ({
    inputs: [input('proof', 'iri'), ...fields],
    evidence: [{ input: 'proof', role: kind, documentType: 'ownership-' + kind,
      graphIri: id + ':evidence:' + kind, signedBy: [signer] }],
  });
  const doc = '$evidence.proof.document.';
  const common = eq(doc + 'area', '$state.charter.area');
  const measurement = all(common, eq(doc + 'metric', '$state.charter.metric'),
    eq(doc + 'protocol', '$state.charter.protocol'));
  const cycle = eq(doc + 'changeId', '$state.current.changeId');
  const measuredFields = [input('windowId', 'string'), input('value', 'number')];
  const measuredValues = all(eq(doc + 'windowId', '$payload.windowId'), eq(doc + 'value', '$payload.value'));
  const eligibleNominee = all(owner, ...identities.map(d => ne('$payload.delegate', d)));
  const proof = { url: '$evidence.proof.descriptorUrl', cid: '$evidence.proof.cid',
    digest: '$evidence.proof.documentDigest', signer: '$evidence.proof.signedBy',
    document: '$evidence.proof.document' };
  const actions = [
    action('nominate', {
      label: 'Nominate responsible delegate', inputs: [input('delegate', 'iri')],
      guard: all(eligibleNominee, eq('$state.assignment', 'unassigned')),
      effects: [set('assignment', 'pending'), set('delegate', '$payload.delegate'),
        set('nominatedAt', '$now'), set('phaseSince', '$now')],
    }),
    action('replace', {
      label: 'Transfer responsibility without resetting the work or its clock', inputs: [input('delegate', 'iri')],
      guard: all(eligibleNominee, ne('$state.assignment', 'unassigned')),
      effects: [set('assignment', 'pending'), set('delegate', '$payload.delegate'), set('nominatedAt', '$now')],
    }),
    action('accept', {
      label: 'Accept durable responsibility', guard: all(eq('$state.assignment', 'pending'), eq('$actor', '$state.delegate')),
      effects: [set('assignment', 'active'), set('acceptedAt', '$now')],
    }),
    action('revoke', {
      label: 'Suspend responsibility', guard: all(owner, ne('$state.assignment', 'revoked'), ne('$state.assignment', 'unassigned')),
      effects: [set('assignment', 'revoked'), set('revokedAt', '$now')],
    }),
    action('establish-baseline', {
      label: 'Record independently measured baseline', ...evidence('measurement', c.measurementVerifier, ...measuredFields),
      guard: all(phase('baseline'), measurement, measuredValues, eq(doc + 'kind', 'baseline')),
      effects: [set('baseline', proof), ...enter('plan')],
    }),
    action('plan', {
      label: 'Commit a bounded improvement', inputs: [input('changeId', 'iri'), input('intent', 'string')],
      guard: all(phase('plan'), none('$state.cycles', eq('$item.changeId', '$payload.changeId'))),
      effects: [set('current', { changeId: '$payload.changeId', intent: '$payload.intent',
        plannedBy: '$actor', plannedAt: '$now' }), ...enter('ship')],
    }),
    action('record-shipment', {
      label: 'Record independently attested external shipment', ...evidence('shipment', c.deploymentVerifier, input('artifactDigest', 'string')),
      guard: all(phase('ship'), common, cycle, eq(doc + 'status', 'shipped'),
        eq(doc + 'artifactDigest', '$payload.artifactDigest')),
      effects: [set('current.shipment', proof), ...enter('observe')],
    }),
    action('record-observation', {
      label: 'Record post-change measurement', ...evidence('measurement', c.measurementVerifier, ...measuredFields),
      guard: all(phase('observe'), measurement, measuredValues, cycle, eq(doc + 'kind', 'post-change'),
        eq(doc + 'artifactDigest', '$state.current.shipment.document.artifactDigest'),
        ne(doc + 'windowId', '$state.baseline.document.windowId'),
        none('$state.cycles', eq('$item.observation.document.windowId', doc + 'windowId'))),
      effects: [set('current.observation', proof), ...enter('report')],
    }),
    action('record-report', {
      label: 'Record confirmed delivery of outcome report', ...evidence('delivery', c.deliveryVerifier),
      guard: all(phase('report'), common, cycle, eq(doc + 'status', 'delivered'),
        eq(doc + 'recipient', '$state.charter.owner'),
        eq(doc + 'measurementDigest', '$state.current.observation.digest')),
      effects: [set('current.delivery', proof), set('current.reportedAt', '$now'),
        append('cycles', 'changeId', '$state.current'), set('current', null), ...enter('plan')],
    }),
  ];
  return { contract: { schema: 'interego.application.contract/v1', version: '1.0.0',
    applicationId: id, runtimeIri: SIGNED_DOMAIN_RUNTIME, actions }, initialData: {
    charter: { ...c }, assignment: 'unassigned', delegate: null, phase: 'baseline',
    phaseSince: null, nominatedAt: null, acceptedAt: null, baseline: null, current: null, cycles: [],
  } };
}

/** Read-only, deterministic interpretation of a replay-verified responsibility.
 * An observed improvement is NOT a claim of causality or sustained impact.
 * Unusable measurement records yield unknown, not a successful outcome.
 */
export function ownershipView(resolved: ResolvedApplicationLab, now: string) {
  if (!resolved.catalogCurrent || !resolved.replay.complete) throw new Error('responsibility requires current catalog and complete replay');
  const s = resolved.state.data;
  const record = (v: unknown): Record<string, Json> =>
    v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, Json> : {};
  const docOf = (v: unknown) => record(record(v).document);
  const charter = record(s.charter);
  if (resolved.state.applicationId !== charter.id || !['lower', 'higher'].includes(String(charter.direction))
    || typeof charter.minimumImprovement !== 'number' || !Number.isFinite(charter.minimumImprovement) || charter.minimumImprovement <= 0
    || typeof charter.phaseSlaHours !== 'number' || !Number.isFinite(charter.phaseSlaHours) || charter.phaseSlaHours <= 0)
    throw new Error('not a valid ownership charter');
  const time = Date.parse(now);
  if (!Number.isFinite(time)) throw new Error('explicit valid evaluation time required');
  const since = s.phaseSince ?? s.acceptedAt;
  const elapsedHours = typeof since === 'string' ? (time - Date.parse(since)) / 3_600_000 : null;
  const overdue = elapsedHours === null || !Number.isFinite(elapsedHours) || elapsedHours < 0
    ? null : elapsedHours >= charter.phaseSlaHours;
  const number = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
  const measure = (v: unknown) => {
    const d = docOf(v);
    return d.area === charter.area && d.metric === charter.metric && d.protocol === charter.protocol
      && typeof d.windowId === 'string' && d.windowId.trim() !== '' ? number(d.value) : null;
  };
  const baseline = measure(s.baseline);
  const cycles = Array.isArray(s.cycles) ? s.cycles.map(record) : [];
  const sign = charter.direction === 'lower' ? -1 : 1;
  let previous = baseline;
  const results = cycles.map(cycle => {
    const observed = measure(cycle.observation);
    const cumulative = baseline === null || observed === null ? null : number(sign * (observed - baseline));
    const incremental = previous === null || observed === null ? null : number(sign * (observed - previous));
    previous = observed;
    return { changeId: cycle.changeId, observed, cumulative, incremental,
      result: incremental === null ? 'unknown' : incremental >= (charter.minimumImprovement as number) ? 'improved'
        : incremental < 0 ? 'regressed' : 'below-threshold' };
  });
  const duties: Record<string, string> = {
    baseline: 'establish-baseline', plan: 'plan', ship: 'record-shipment',
    observe: 'record-observation', report: 'record-report',
  };
  return { applicationId: resolved.state.applicationId, head: resolved.stateHead.cid,
    assignment: s.assignment, delegate: s.delegate, phase: s.phase,
    nextDuty: s.assignment === 'active' ? duties[String(s.phase)] ?? 'review-invalid-phase'
      : s.assignment === 'pending' ? 'accept' : s.assignment === 'unassigned' ? 'nominate' : 'replace',
    overdue, elapsedHours, baseline, completedCycles: cycles.length, results,
    impact: results.at(-1)?.cumulative ?? null };
}
