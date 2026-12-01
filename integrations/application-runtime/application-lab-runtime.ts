/**
 * Generic runtime for the Interego Application Lab.
 *
 * An application is not installed code.  It is a verified relationship between a
 * signed catalog entry, a signed definition, a signed action contract, and a
 * supersession chain of signed state documents.  This module deliberately knows
 * nothing about Release Control (or any other vertical): every label, view, guard,
 * effect, and action comes from those documents.
 *
 * The server supplies four read capabilities below.  Keeping the resolver here
 * free of relay globals makes the security-sensitive parts -- canonical JSON,
 * digest binding, guard evaluation, minimal effects, and complete replay --
 * directly testable.
 */

import { createHash } from 'node:crypto';
import { turtleIriRef } from '@interego/core';
import {
  requireVerifiedClientAuthorization, verifyClientAuthorization,
  type VerifiedClientAuthorization,
} from './client-authorization.js';
import { clientGrantLedger, validateClientGrantContract, unsignedClientReceipt, replayClientGrantLedger,
  replayEnrolledClientGrant, requireEnrolledClientGrant, requireClientGrantChange,
  type ClientGrantPolicy, type ClientGrantEntry, type VerifiedClientGrantChange } from './client-grant-ledger.js';
import type { VerifiedDelegatedClientAuthorization } from './client-signing-grant.js';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface LabAuthorship {
  readonly authorshipVerified?: boolean;
  readonly contentBinding?: string;
  readonly contentBindingNote?: string;
  readonly descriptorBinding?: { readonly bound?: boolean; readonly basis?: string; readonly note?: string };
  readonly effectiveTrustLevel?: string;
  readonly signedBy?: string;
  readonly verificationMethod?: string;
  readonly reason?: string;
}

export interface LabDescriptor {
  readonly url: string;
  readonly cid?: string;
  readonly turtle?: string;
  readonly content?: string;
  readonly authorship?: LabAuthorship | null;
}

export interface LabManifestEntry {
  readonly descriptorUrl: string;
  readonly cid?: string | null;
  readonly validFrom?: string | null;
  readonly supersedes?: readonly string[] | null;
  readonly describes?: readonly string[] | null;
}

export interface LabHead {
  readonly forked?: boolean;
  readonly head?: { readonly descriptorUrl?: string | null; readonly cid?: string | null } | null;
  readonly heads?: readonly { readonly descriptorUrl?: string | null; readonly cid?: string | null }[] | null;
  readonly message?: string | null;
}

export interface ApplicationLabReads {
  discoverCatalogs(graphIri: string): Promise<readonly { podUrl: string; entry: LabManifestEntry }[]>;
  currentHead(podUrl: string, graphIri: string): Promise<LabHead>;
  discoverGraph(podUrl: string, graphIri: string): Promise<readonly LabManifestEntry[]>;
  descriptor(url: string): Promise<LabDescriptor>;
}

export interface SignedJsonEnvelope {
  readonly document: Record<string, Json>;
  readonly canonical: string;
  readonly declaredDigest: string;
  readonly computedDigest: string;
  readonly digestVerified: boolean;
  readonly documentType?: string;
  readonly graphIri?: string;
}

export interface ApplicationActionInput {
  readonly name: string;
  readonly label?: string;
  readonly type?: string;
  readonly required?: boolean;
  readonly options?: readonly Json[];
}

/**
 * A contract-declared external evidence dependency.
 *
 * The payload names only a descriptor URL.  The executor, never the caller,
 * dereferences that URL and establishes every field exposed at `$evidence`.
 * This keeps the Application Lab generic: a vertical may name any signed JSON
 * document type and compare any of its fields in an ordinary declarative guard,
 * while the runtime knows only descriptor integrity and graph-head semantics.
 */
export interface ApplicationEvidenceRequirement {
  /** Name of a required `iri` action input containing the descriptor URL. */
  readonly input: string;
  readonly role?: string;
  readonly documentType?: string;
  readonly graphIri?: string;
  /** Optional exact signer allow-list, declared by the contract. */
  readonly signedBy?: readonly string[];
  /** Default true. Set false only when a contract deliberately accepts history. */
  readonly requireCurrentHead?: boolean;
}

export interface ApplicationEvidenceRecord {
  readonly input: string;
  readonly role: string;
  readonly descriptorUrl: string;
  readonly cid: string;
  readonly graphIri: string;
  readonly documentType: string;
  readonly documentDigest: string;
  readonly document: Record<string, Json>;
  readonly signedBy: string;
  readonly verificationMethod: string;
}

export interface VerifiedApplicationEvidence extends ApplicationEvidenceRecord {
  /** In-memory brand. It is deliberately omitted from the signed receipt. */
  readonly verified: true;
}

/**
 * A JSON field is evidence for replay, not an authority token.  Only objects
 * created by resolveApplicationActionEvidence enter this private identity set;
 * `{ verified: true }` copied in from a caller is therefore insufficient.
 */
const verifiedEvidenceObjects = new WeakSet<object>();

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

export interface ApplicationAction {
  readonly actionIri: string;
  readonly label?: string;
  readonly description?: string;
  readonly method?: string;
  readonly target?: string;
  readonly goal?: string;
  readonly guard?: Json;
  readonly effects?: readonly Record<string, Json>[];
  readonly inputs?: readonly ApplicationActionInput[];
  readonly evidence?: readonly ApplicationEvidenceRequirement[];
  /** Require a signature made by a registered client credential over the exact receipt. */
  readonly clientSignature?: boolean;
  readonly allowClientDelegation?: boolean;
  readonly clientGrantOperation?: 'enroll' | 'revoke';
}

export interface ApplicationContract {
  readonly schema: string;
  readonly applicationId: string;
  readonly version?: string;
  readonly runtimeIri?: string;
  readonly actions: readonly ApplicationAction[];
  readonly clientSigningGrants?: ClientGrantPolicy;
}

export interface ApplicationDefinition {
  readonly schema: string;
  readonly id: string;
  readonly title?: string;
  readonly description?: string;
  readonly stateGraphIri: string;
  readonly contractGraphIri: string;
  readonly ui?: Record<string, Json>;
}

export interface ApplicationState {
  readonly schema: string;
  readonly applicationId: string;
  readonly version: number;
  readonly data: Record<string, Json>;
  readonly transition?: Record<string, Json>;
  readonly clientSigningGrants?: readonly ClientGrantEntry[];
}

export interface ArtifactEvidence {
  readonly role: string;
  readonly descriptorUrl: string;
  readonly cid?: string | null;
  readonly signedBy?: string;
  readonly verificationMethod?: string;
  readonly authorshipVerified: boolean;
  readonly contentBinding: string;
  readonly descriptorBinding: boolean;
  readonly digestVerified: boolean;
  readonly trusted: boolean;
  readonly reason?: string;
}

export interface ReplayLink {
  readonly index: number;
  readonly version?: number;
  readonly descriptorUrl: string;
  readonly cid?: string | null;
  readonly actionIri?: string;
  readonly actor?: string;
  readonly at?: string;
  readonly contractDigest?: string;
  readonly contractVersion?: string;
  readonly trusted: boolean;
  readonly digestVerified: boolean;
  readonly receiptVerified: boolean;
  readonly priorVerified: boolean;
  readonly guardVerified: boolean;
  readonly effectVerified: boolean;
  readonly evidenceVerified: boolean;
  readonly evidenceCount: number;
  readonly authorizationBasis: 'client-signature' | 'delegated-client-signature' | 'relay-attestation' | 'genesis';
  readonly clientKeyId?: string;
  readonly delegatedKeyId?: string;
  readonly verified: boolean;
  readonly errors: readonly string[];
}

export interface ReplayReport {
  readonly complete: boolean;
  readonly chainLength: number;
  readonly transitions: number;
  readonly verifiedLinks: number;
  readonly contractEpochs: readonly { digest: string; version?: string; descriptorUrl: string; links: number }[];
  readonly links: readonly ReplayLink[];
  readonly errors: readonly string[];
}

export interface ResolvedApplicationLab {
  readonly snapshot: Record<string, Json>;
  readonly podUrl: string;
  readonly catalogCurrent: boolean;
  readonly catalogDescriptor: LabDescriptor;
  readonly catalogEnvelope: SignedJsonEnvelope;
  readonly catalogEntry: Record<string, Json>;
  readonly definitionDescriptor: LabDescriptor;
  readonly definitionEnvelope: SignedJsonEnvelope;
  readonly definition: ApplicationDefinition;
  readonly activeContractDescriptor: LabDescriptor;
  readonly activeContractEnvelope: SignedJsonEnvelope;
  readonly activeContract: ApplicationContract;
  readonly stateHead: { readonly descriptorUrl: string; readonly cid: string };
  readonly stateDescriptor: LabDescriptor;
  readonly stateEnvelope: SignedJsonEnvelope;
  readonly state: ApplicationState;
  readonly replay: ReplayReport;
}

export interface ResolveApplicationLabInput {
  readonly catalogGraphIri?: string;
  readonly catalogDescriptorUrl?: string;
  readonly podUrl?: string;
  readonly applicationId?: string;
  readonly actor?: string;
}

const DEFAULT_CATALOG_IRI = 'urn:graph:interego:application-catalog:v1';
/** The only mutation runtime the generic Application Lab will execute. */
export const SIGNED_DOMAIN_RUNTIME = 'urn:interego:runtime:signed-domain:v1';

function isRecord(v: unknown): v is Record<string, Json> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** RFC-8785-shaped canonical JSON for the JSON subset used by application documents. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('canonical JSON refuses non-finite numbers');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  throw new Error(`canonical JSON cannot encode ${typeof value}`);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Decode the self-describing SignedJsonDocument used by emergent applications. */
export function parseSignedJsonDocument(turtle: string): SignedJsonEnvelope {
  const encoded = /(?:\bia:jsonBase64|<urn:interego:application:jsonBase64>)\s+"([A-Za-z0-9+/=]+)"/.exec(turtle)?.[1];
  const declaredDigest = /(?:\bia:sha256|<urn:interego:application:sha256>)\s+"([0-9a-fA-F]{64})"/.exec(turtle)?.[1]?.toLowerCase();
  const documentType = /(?:\bia:documentType|<urn:interego:application:documentType>)\s+"([^"\\]*(?:\\.[^"\\]*)*)"/.exec(turtle)?.[1];
  const graphIri = /#\s*[-─ ]*Named Graph Content[^\n]*\n\s*<([^>]+)>\s*\{/.exec(turtle)?.[1]
    ?? /\n\s*<([A-Za-z][A-Za-z0-9+.-]*:[^>]+)>\s*\{/.exec(turtle)?.[1];
  if (!encoded) throw new Error('signed JSON graph has no ia:jsonBase64 literal');
  if (!declaredDigest) throw new Error('signed JSON graph has no 64-hex ia:sha256 literal');
  const canonical = Buffer.from(encoded, 'base64').toString('utf8');
  let parsed: unknown;
  try { parsed = JSON.parse(canonical); } catch (err) {
    throw new Error(`ia:jsonBase64 is not JSON: ${(err as Error).message}`);
  }
  if (!isRecord(parsed)) throw new Error('signed JSON document must be an object');
  const recanonical = canonicalJson(parsed);
  if (recanonical !== canonical) throw new Error('signed JSON bytes are not canonical-json/v1');
  const computedDigest = sha256Hex(canonical);
  return {
    document: parsed,
    canonical,
    declaredDigest,
    computedDigest,
    digestVerified: computedDigest === declaredDigest,
    ...(documentType ? { documentType } : {}),
    ...(graphIri ? { graphIri } : {}),
  };
}

export function signedJsonGraph(graphIri: string, documentType: string, document: Record<string, Json>): {
  /** Standalone TriG, retained for readers and compatibility with existing artifacts. */
  readonly graphContent: string;
  /** Flat Turtle for publishers that supply the named-graph container themselves. */
  readonly turtleContent: string;
  readonly canonical: string;
  readonly digest: string;
} {
  const graphRef = turtleIriRef(graphIri);
  if (graphRef === null) throw new Error(`application graph IRI cannot be serialized safely: ${graphIri}`);
  const canonical = canonicalJson(document);
  const digest = sha256Hex(canonical);
  const jsonBase64 = Buffer.from(canonical, 'utf8').toString('base64');
  const triples = [
    `  ${graphRef} a ia:SignedJsonDocument ;`,
    '    ia:format "canonical-json/v1" ;',
    `    ia:documentType ${JSON.stringify(documentType)} ;`,
    `    ia:sha256 ${JSON.stringify(digest)} ;`,
    `    ia:jsonBase64 ${JSON.stringify(jsonBase64)} .`,
  ];
  return {
    canonical,
    digest,
    turtleContent: ['@prefix ia: <urn:interego:application:> .', '', ...triples, ''].join('\n'),
    graphContent: [
      '@prefix ia: <urn:interego:application:> .',
      '',
      `${graphRef} {`,
      ...triples,
      '}',
      '',
    ].join('\n'),
  };
}

export function descriptorTrusted(descriptor: LabDescriptor, envelope?: SignedJsonEnvelope): boolean {
  const a = descriptor.authorship;
  return !!a?.authorshipVerified
    && a.contentBinding === 'bound'
    && a.descriptorBinding?.bound === true
    && (envelope ? envelope.digestVerified : true);
}

function evidence(role: string, descriptor: LabDescriptor, envelope: SignedJsonEnvelope, cid?: string | null): ArtifactEvidence {
  const a = descriptor.authorship;
  const trusted = descriptorTrusted(descriptor, envelope);
  return {
    role,
    descriptorUrl: descriptor.url,
    ...(cid !== undefined ? { cid } : {}),
    ...(a?.signedBy ? { signedBy: a.signedBy } : {}),
    ...(a?.verificationMethod ? { verificationMethod: a.verificationMethod } : {}),
    authorshipVerified: a?.authorshipVerified === true,
    contentBinding: a?.contentBinding ?? 'unbound',
    descriptorBinding: a?.descriptorBinding?.bound === true,
    digestVerified: envelope.digestVerified,
    trusted,
    ...(!trusted ? { reason: a?.reason ?? a?.contentBindingNote ?? 'one or more verification bindings failed' } : {}),
  };
}

function descriptorPayload(d: LabDescriptor): string {
  const text = d.content ?? d.turtle ?? '';
  if (!text) throw new Error(`descriptor ${d.url} has no readable graph payload`);
  return text;
}

function podFromDescriptorUrl(url: string): string {
  const marker = '/context-graphs/';
  const at = url.indexOf(marker);
  if (at < 0) throw new Error(`catalog descriptor URL is not in a context-graphs container: ${url}`);
  return `${url.slice(0, at)}/`;
}

function asString(v: Json | undefined): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function asRecord(v: Json | undefined): Record<string, Json> | undefined {
  return isRecord(v) ? v : undefined;
}

function artifactRef(entry: Record<string, Json>, role: 'contract' | 'definition' | 'genesisState'): Record<string, Json> | undefined {
  return asRecord(asRecord(entry['manifestCids'])?.[role]);
}

function jsonEqual(a: unknown, b: unknown): boolean {
  try { return canonicalJson(a) === canonicalJson(b); } catch { return false; }
}

function getPath(root: Record<string, unknown>, path: string): unknown {
  const clean = path.replace(/^\$/, '').replace(/^\./, '');
  if (!clean) return root;
  let cur: unknown = root;
  for (const part of clean.split('.')) {
    if (cur == null || (typeof cur !== 'object' && !Array.isArray(cur))) return undefined;
    if (!Object.hasOwn(cur, part)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function resolveValue(value: unknown, env: Record<string, unknown>): unknown {
  if (typeof value === 'string' && value.startsWith('$')) return getPath(env, value);
  if (Array.isArray(value)) return value.map(v => resolveValue(v, env));
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj['path'] === 'string' && Object.keys(obj).length === 1) return getPath(env, obj['path']);
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, resolveValue(v, env)]));
  }
  return value;
}

function evaluateWhere(item: unknown, where: unknown, env: Record<string, unknown>): GuardResult {
  if (!where || typeof where !== 'object') return { pass: false, supported: false, explanation: 'invalid where predicate' };
  const w = where as Record<string, unknown>;
  const itemEnv = { ...env, item };
  if ('itemPath' in w && 'eq' in w) {
    const left = getPath({ item }, `$item.${String(w['itemPath'])}`);
    return { pass: jsonEqual(left, resolveValue(w['eq'], itemEnv)), supported: true, explanation: 'item equality' };
  }
  return evaluateGuard(where, itemEnv);
}

function matchesWhere(item: unknown, where: unknown, env: Record<string, unknown>): boolean {
  const result = evaluateWhere(item, where, env);
  if (!result.supported) throw new Error(`unsupported where predicate: ${result.explanation}`);
  return result.pass;
}

export interface GuardResult { readonly pass: boolean; readonly explanation: string; readonly supported: boolean }

/** Evaluate the declarative guard vocabulary. Unknown operators fail closed. */
export function evaluateGuard(guard: unknown, env: Record<string, unknown>): GuardResult {
  if (guard === true || guard === undefined || guard === null) return { pass: true, explanation: 'always', supported: true };
  if (guard === false) return { pass: false, explanation: 'never', supported: true };
  if (!guard || typeof guard !== 'object') return { pass: false, explanation: 'invalid guard', supported: false };
  const g = guard as Record<string, unknown>;
  const op = String(g['op'] ?? '');
  if (op === 'all' || op === 'any') {
    const children = Array.isArray(g['guards']) ? g['guards'] : [];
    const rs = children.map(c => evaluateGuard(c, env));
    const pass = op === 'all' ? rs.every(r => r.pass) : rs.some(r => r.pass);
    return { pass, supported: rs.every(r => r.supported), explanation: `${op}(${rs.map(r => r.pass ? 'pass' : 'fail').join(', ')})` };
  }
  if (op === 'eq' || op === 'ne') {
    const equal = jsonEqual(resolveValue(g['left'], env), resolveValue(g['right'], env));
    return { pass: op === 'eq' ? equal : !equal, supported: true, explanation: `${op}: ${op === 'eq' ? equal : !equal}` };
  }
  if (op === 'none' || op === 'exists') {
    const list = getPath(env, String(g['path'] ?? ''));
    // Unsupported predicates are not negative evidence. Check even an empty or
    // missing collection so `none(unknown)` cannot silently become permission.
    const results = (Array.isArray(list) && list.length ? list : [undefined])
      .map(item => evaluateWhere(item, g['where'], env));
    const unsupported = results.find(r => !r.supported);
    if (unsupported) return { pass: false, supported: false, explanation: `${op}: ${unsupported.explanation}` };
    if (!Array.isArray(list)) return { pass: false, supported: true, explanation: `${op}: path is not an array` };
    const count = list.length ? results.filter(r => r.pass).length : 0;
    return { pass: op === 'none' ? count === 0 : count > 0, supported: true, explanation: `${op}: ${count} match${count === 1 ? '' : 'es'}` };
  }
  if (op === 'countDistinct') {
    const list = getPath(env, String(g['path'] ?? ''));
    if (!Array.isArray(list)) return { pass: false, supported: true, explanation: 'countDistinct: path is not an array' };
    const itemPath = String(g['itemPath'] ?? '');
    const distinct = new Set(list.map(item => canonicalJson(getPath({ item }, `$item.${itemPath}`)))).size;
    const gte = Number(g['gte'] ?? 0);
    return { pass: distinct >= gte, supported: true, explanation: `countDistinct: ${distinct} >= ${gte}` };
  }
  if (op === 'not') {
    const r = evaluateGuard(g['guard'], env);
    return { pass: !r.pass, supported: r.supported, explanation: `not(${r.explanation})` };
  }
  return { pass: false, explanation: `unsupported guard operator: ${op || '(missing)'}`, supported: false };
}

function setPath(state: Record<string, Json>, path: string, value: Json): void {
  const clean = path.replace(/^\$state\.?/, '');
  if (!clean) throw new Error('an effect may not replace $state wholesale');
  const parts = clean.split('.');
  let cursor: Record<string, Json> = state;
  for (const p of parts.slice(0, -1)) {
    const next = cursor[p];
    if (!Object.hasOwn(cursor, p) || !isRecord(next)) cursor[p] = {};
    cursor = cursor[p] as Record<string, Json>;
  }
  cursor[parts[parts.length - 1]!] = value;
}

function stateArray(state: Record<string, Json>, path: string): Json[] {
  const value = getPath({ state }, path);
  if (!Array.isArray(value)) throw new Error(`${path} is not an array`);
  return value as Json[];
}

export function applyEffects(
  state: Record<string, Json>,
  effects: readonly Record<string, Json>[],
  env: Record<string, unknown>,
): Record<string, Json> {
  // Values crossing into a successor must be JSON-owned, including values resolved
  // from payload/evidence. Otherwise a later effect can mutate the caller's input.
  const copy = (value: unknown): Json => JSON.parse(canonicalJson(value)) as Json;
  const next = copy(state) as Record<string, Json>;
  const fullEnv = { ...env, state: next };
  for (const raw of effects) {
    const op = String(raw['op'] ?? '');
    const path = String(raw['path'] ?? '');
    if (!path.startsWith('$state.')) throw new Error(`effect path must begin $state.: ${path}`);
    if (path.slice('$state.'.length).split('.').some(p => !p || p === '__proto__' || p === 'constructor' || p === 'prototype')) {
      throw new Error(`unsafe effect path: ${path}`);
    }
    if (op === 'set') {
      setPath(next, path, copy(resolveValue(raw['value'], fullEnv)));
      continue;
    }
    if (op === 'appendUnique') {
      const arr = stateArray(next, path);
      const value = copy(resolveValue(raw['value'], fullEnv));
      const by = asString(raw['by']);
      const duplicate = by && isRecord(value)
        ? arr.some(x => isRecord(x) && jsonEqual(x[by], value[by]))
        : arr.some(x => jsonEqual(x, value));
      if (!duplicate) arr.push(value);
      continue;
    }
    if (op === 'updateAllWhere') {
      const arr = stateArray(next, path);
      const patch = asRecord(raw['set']);
      if (!patch) throw new Error('updateAllWhere requires an object set');
      if (!arr.length) matchesWhere(undefined, raw['where'], fullEnv);
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        const matches = matchesWhere(item, raw['where'], fullEnv);
        if (!isRecord(item) || !matches) continue;
        arr[i] = { ...item, ...copy(resolveValue(patch, { ...fullEnv, item })) as Record<string, Json> };
      }
      continue;
    }
    throw new Error(`unsupported effect operator: ${op || '(missing)'}`);
  }
  return next;
}

export function validateActionPayload(action: ApplicationAction, payload: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const declared = new Set((action.inputs ?? []).map(i => i.name));
  for (const key of Object.keys(payload)) if (!declared.has(key)) errors.push(`undeclared input: ${key}`);
  for (const input of action.inputs ?? []) {
    const value = payload[input.name];
    if (input.required && (value === undefined || value === null || value === '')) {
      errors.push(`${input.name} is required`); continue;
    }
    if (value === undefined || value === null) continue;
    if (input.type === 'string' || input.type === 'iri') {
      if (typeof value !== 'string') errors.push(`${input.name} must be a string`);
      if (input.type === 'iri' && typeof value === 'string' && !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value)) errors.push(`${input.name} must be an absolute IRI`);
    } else if (input.type === 'number' && typeof value !== 'number') errors.push(`${input.name} must be a number`);
    else if (input.type === 'boolean' && typeof value !== 'boolean') errors.push(`${input.name} must be a boolean`);
    if (input.options && !input.options.some(o => jsonEqual(o, value))) errors.push(`${input.name} is not one of the declared options`);
  }
  return errors;
}

type LoadedEvidenceArtifact = {
  readonly descriptor?: LabDescriptor;
  readonly envelope?: SignedJsonEnvelope;
  readonly error?: string;
};

function receiptEvidenceRecord(e: VerifiedApplicationEvidence): ApplicationEvidenceRecord {
  return {
    input: e.input,
    role: e.role,
    descriptorUrl: e.descriptorUrl,
    cid: e.cid,
    graphIri: e.graphIri,
    documentType: e.documentType,
    documentDigest: e.documentDigest,
    document: e.document,
    signedBy: e.signedBy,
    verificationMethod: e.verificationMethod,
  };
}

function evidenceRecords(raw: unknown): { records: ApplicationEvidenceRecord[]; errors: string[] } {
  if (raw === undefined) return { records: [], errors: [] };
  if (!Array.isArray(raw)) return { records: [], errors: ['receipt evidence is not an array'] };
  const records: ApplicationEvidenceRecord[] = [];
  const errors: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (!isRecord(r)
      || typeof r['input'] !== 'string'
      || typeof r['role'] !== 'string'
      || typeof r['descriptorUrl'] !== 'string'
      || typeof r['cid'] !== 'string'
      || typeof r['graphIri'] !== 'string'
      || typeof r['documentType'] !== 'string'
      || typeof r['documentDigest'] !== 'string'
      || !isRecord(r['document'])
      || typeof r['signedBy'] !== 'string'
      || typeof r['verificationMethod'] !== 'string') {
      errors.push(`receipt evidence ${i} is malformed`);
      continue;
    }
    records.push(r as unknown as ApplicationEvidenceRecord);
  }
  return { records, errors };
}

function evidenceEnvironment(records: readonly ApplicationEvidenceRecord[]): Record<string, unknown> {
  return Object.fromEntries(records.map(r => [r.input, r]));
}

/**
 * Validate the immutable evidence snapshot carried by a receipt.  When the
 * resolver supplies `loaded`, this also re-verifies the snapshot against the
 * exact externally signed descriptor, so replay does not trust receipt prose.
 */
function validateEvidenceBindings(
  action: ApplicationAction,
  payload: Record<string, unknown>,
  records: readonly ApplicationEvidenceRecord[],
  loaded?: ReadonlyMap<string, LoadedEvidenceArtifact>,
): string[] {
  const errors: string[] = [];
  const requirements = action.evidence ?? [];
  if (records.length !== requirements.length) {
    errors.push(`evidence count mismatch: contract requires ${requirements.length}, receipt carries ${records.length}`);
  }
  const byInput = new Map<string, ApplicationEvidenceRecord>();
  for (const record of records) {
    if (byInput.has(record.input)) errors.push(`duplicate evidence input: ${record.input}`);
    byInput.set(record.input, record);
  }
  for (const requirement of requirements) {
    const record = byInput.get(requirement.input);
    if (!record) { errors.push(`required evidence is missing: ${requirement.input}`); continue; }
    if (payload[requirement.input] !== record.descriptorUrl) errors.push(`evidence URL is not bound to payload input: ${requirement.input}`);
    if (record.role !== (requirement.role ?? requirement.input)) errors.push(`evidence role mismatch: ${requirement.input}`);
    if (requirement.documentType && record.documentType !== requirement.documentType) errors.push(`evidence document type mismatch: ${requirement.input}`);
    if (requirement.graphIri && record.graphIri !== requirement.graphIri) errors.push(`evidence graph IRI mismatch: ${requirement.input}`);
    if (requirement.signedBy && !requirement.signedBy.includes(record.signedBy)) errors.push(`evidence signer is not allowed: ${requirement.input}`);
    let computed = '';
    try { computed = sha256Hex(canonicalJson(record.document)); } catch (err) {
      errors.push(`evidence document is not canonicalizable: ${requirement.input}: ${(err as Error).message}`);
    }
    if (computed && computed !== record.documentDigest) errors.push(`evidence document digest mismatch: ${requirement.input}`);
    if (!loaded) continue;
    const artifact = loaded.get(record.descriptorUrl);
    if (!artifact || artifact.error || !artifact.descriptor || !artifact.envelope) {
      errors.push(`evidence descriptor is unavailable: ${requirement.input}${artifact?.error ? `: ${artifact.error}` : ''}`);
      continue;
    }
    const { descriptor, envelope } = artifact;
    if (!descriptorTrusted(descriptor, envelope)) errors.push(`evidence descriptor trust binding failed: ${requirement.input}`);
    if (!descriptor.cid || descriptor.cid !== record.cid) errors.push(`evidence descriptor CID mismatch: ${requirement.input}`);
    if ((descriptor.authorship?.signedBy ?? '') !== record.signedBy) errors.push(`evidence signer snapshot mismatch: ${requirement.input}`);
    if ((descriptor.authorship?.verificationMethod ?? '') !== record.verificationMethod) errors.push(`evidence verification method snapshot mismatch: ${requirement.input}`);
    if (envelope.graphIri !== record.graphIri) errors.push(`evidence signed graph mismatch: ${requirement.input}`);
    if ((envelope.documentType ?? '') !== record.documentType) errors.push(`evidence signed document type mismatch: ${requirement.input}`);
    if (envelope.declaredDigest !== record.documentDigest) errors.push(`evidence signed digest mismatch: ${requirement.input}`);
    if (!jsonEqual(envelope.document, record.document)) errors.push(`evidence signed document snapshot mismatch: ${requirement.input}`);
  }
  for (const record of records) {
    if (!requirements.some(r => r.input === record.input)) errors.push(`undeclared evidence input: ${record.input}`);
  }
  return errors;
}

function asContract(doc: Record<string, Json>): ApplicationContract {
  if (typeof doc['schema'] !== 'string' || !String(doc['schema']).startsWith('interego.application.contract/')) throw new Error('contract schema is not interego.application.contract/*');
  if (typeof doc['applicationId'] !== 'string' || !Array.isArray(doc['actions'])) throw new Error('contract lacks applicationId/actions');
  for (const a of doc['actions']) {
    if (!isRecord(a) || typeof a['actionIri'] !== 'string') throw new Error('contract has a malformed action');
    if (a['clientSignature'] !== undefined && typeof a['clientSignature'] !== 'boolean') throw new Error('clientSignature must be a boolean');
    const inputs = Array.isArray(a['inputs']) ? a['inputs'].filter(isRecord) : [];
    if (inputs.some(value => value['name'] === 'client_proof')) throw new Error('client_proof is reserved for verified authorization');
    const requirements = a['evidence'];
    if (requirements !== undefined && !Array.isArray(requirements)) throw new Error('contract action evidence must be an array');
    const evidenceInputs = new Set<string>();
    for (const raw of Array.isArray(requirements) ? requirements : []) {
      if (!isRecord(raw) || typeof raw['input'] !== 'string') throw new Error('contract has a malformed evidence requirement');
      if (evidenceInputs.has(raw['input'])) throw new Error(`contract has duplicate evidence requirement: ${raw['input']}`);
      evidenceInputs.add(raw['input']);
      for (const field of ['role', 'documentType', 'graphIri'] as const) {
        if (raw[field] !== undefined && typeof raw[field] !== 'string') {
          throw new Error(`evidence requirement ${raw['input']} has a malformed ${field}`);
        }
      }
      if (raw['requireCurrentHead'] !== undefined && typeof raw['requireCurrentHead'] !== 'boolean') {
        throw new Error(`evidence requirement ${raw['input']} has a malformed requireCurrentHead flag`);
      }
      if (raw['signedBy'] !== undefined && (!Array.isArray(raw['signedBy']) || raw['signedBy'].length === 0 || !raw['signedBy'].every(x => typeof x === 'string' && x.length > 0))) {
        throw new Error(`evidence requirement ${String(raw['input'])} has a malformed signer allow-list`);
      }
      const input = inputs.find(i => i['name'] === raw['input']);
      if (!input || input['type'] !== 'iri' || input['required'] !== true) {
        throw new Error(`evidence requirement ${String(raw['input'])} must name a required iri input`);
      }
    }
  }
  validateClientGrantContract(doc as unknown as ApplicationContract);
  return doc as unknown as ApplicationContract;
}

function asDefinition(doc: Record<string, Json>): ApplicationDefinition {
  if (typeof doc['schema'] !== 'string' || !String(doc['schema']).startsWith('interego.application.definition/')) throw new Error('definition schema is not interego.application.definition/*');
  if (typeof doc['id'] !== 'string' || typeof doc['stateGraphIri'] !== 'string' || typeof doc['contractGraphIri'] !== 'string') throw new Error('definition lacks id/stateGraphIri/contractGraphIri');
  return doc as unknown as ApplicationDefinition;
}

function asState(doc: Record<string, Json>): ApplicationState {
  if (typeof doc['schema'] !== 'string' || !String(doc['schema']).startsWith('interego.application.state/')) throw new Error('state schema is not interego.application.state/*');
  if (typeof doc['applicationId'] !== 'string' || typeof doc['version'] !== 'number' || !isRecord(doc['data'])) throw new Error('state lacks applicationId/version/data');
  clientGrantLedger(doc as unknown as ApplicationState);
  return doc as unknown as ApplicationState;
}

function contractRefFromGovernance(doc: Record<string, Json>, applicationId: string): { descriptorUrl?: string; graphIri?: string; digest?: string; cid?: string; definitionDescriptorUrl?: string; definitionDigest?: string; definitionCid?: string; definitionGraphIri?: string } | null {
  const data = asRecord(doc['data']);
  if (!data) return null;
  const active = asRecord(data['activeEpoch']) ?? asRecord(data['activeContract']);
  if (!active) return null;
  const appliesTo = asString(active['applicationId']) ?? asString(data['targetApplicationId']);
  if (appliesTo && appliesTo !== applicationId) return null;
  return {
    descriptorUrl: asString(active['contractDescriptorUrl']) ?? asString(active['descriptorUrl']),
    graphIri: asString(active['contractGraphIri']) ?? asString(active['graphIri']),
    digest: asString(active['contractDigest']) ?? asString(active['documentDigest']),
    cid: asString(active['contractCid']) ?? asString(active['cid']),
    definitionDescriptorUrl: asString(active['definitionDescriptorUrl']),
    definitionDigest: asString(active['definitionDigest']),
    definitionCid: asString(active['definitionCid']),
    definitionGraphIri: asString(active['definitionGraphIri']),
  };
}

function actionView(contract: ApplicationContract, state: ApplicationState, actor: string | undefined, forked: boolean): Record<string, Json>[] {
  return contract.actions.map(a => {
    const guard = evaluateGuard(a.guard, { state: state.data, payload: {}, actor: actor ?? '', now: new Date().toISOString() });
    const guardSource = canonicalJson(a.guard ?? true);
    const guardDeferred = guardSource.includes('$payload') || guardSource.includes('$evidence');
    const executable = !forked
      && descriptorActionIsExecutable(a)
      && guard.supported
      && (guardDeferred || guard.pass)
      && (a.method?.toUpperCase() === 'GET' || !!actor);
    return {
      actionIri: a.actionIri,
      label: a.label ?? a.actionIri,
      description: a.description ?? '',
      method: a.method ?? 'POST',
      target: a.target ?? '',
      goal: a.goal ?? '',
      inputs: (a.inputs ?? []) as unknown as Json,
      evidence: (a.evidence ?? []) as unknown as Json,
      guard: (a.guard ?? true) as Json,
      guardPass: guard.pass,
      guardDeferred,
      guardSupported: guard.supported,
      guardExplanation: guard.explanation,
      executable,
      disabledReason: executable ? '' : forked ? 'state chain is forked' : !descriptorActionIsExecutable(a) ? 'unsupported runtime or method' : !guard.supported ? 'guard operator is unsupported' : !guardDeferred && !guard.pass ? 'guard does not pass' : 'authenticated actor required',
    };
  });
}

export function descriptorActionIsExecutable(action: ApplicationAction): boolean {
  const method = (action.method ?? 'POST').toUpperCase();
  return action.target === SIGNED_DOMAIN_RUNTIME && (method === 'GET' || method === 'POST');
}

function receiptOf(state: ApplicationState): Record<string, Json> | undefined {
  return asRecord(asRecord(state.transition)?.['receipt']);
}

export async function verifyReplay(
  history: readonly { entry: LabManifestEntry; descriptor: LabDescriptor; envelope: SignedJsonEnvelope; state: ApplicationState }[],
  contractsByDigest: ReadonlyMap<string, { descriptor: LabDescriptor; envelope: SignedJsonEnvelope; contract: ApplicationContract }>,
  loadedEvidence: ReadonlyMap<string, LoadedEvidenceArtifact> = new Map(),
): Promise<ReplayReport> {
  const sorted = [...history].sort((a, b) => a.state.version - b.state.version || a.entry.descriptorUrl.localeCompare(b.entry.descriptorUrl));
  const links: ReplayLink[] = [];
  const globalErrors: string[] = [];
  const epochs = new Map<string, { digest: string; version?: string; descriptorUrl: string; links: number }>();
  let previous: typeof sorted[number] | undefined;
  for (let index = 0; index < sorted.length; index++) {
    const item = sorted[index]!;
    const errors: string[] = [];
    const trusted = descriptorTrusted(item.descriptor, item.envelope);
    if (!trusted) errors.push('descriptor trust binding failed');
    if (!item.envelope.digestVerified) errors.push('payload digest mismatch');
    if (item.entry.cid && item.descriptor.cid && item.entry.cid !== item.descriptor.cid) errors.push('manifest CID does not address the fetched descriptor bytes');
    let receiptVerified = index === 0;
    let priorVerified = index === 0;
    let guardVerified = index === 0;
    let effectVerified = index === 0;
    let evidenceVerified = index === 0;
    let evidenceCount = 0;
    let actionIri: string | undefined;
    let actor: string | undefined;
    let at: string | undefined;
    let contractDigest: string | undefined;
    let contractVersion: string | undefined;
    let clientAuthorization: VerifiedClientAuthorization | undefined;
    let delegatedAuthorization: Awaited<ReturnType<typeof replayEnrolledClientGrant>> | undefined;
    if (index === 0) {
      if (item.state.version !== 0) errors.push('genesis version is not 0');
      if (item.state.transition) errors.push('genesis unexpectedly carries a transition');
      if (clientGrantLedger(item.state).length) errors.push('genesis cannot enroll client grants');
    } else if (previous) {
      const transition = asRecord(item.state.transition);
      const prior = asRecord(transition?.['prior']);
      const receipt = asRecord(transition?.['receipt']);
      if (!transition || !prior || !receipt) {
        errors.push('transition/prior/receipt missing');
      } else {
        const parsedEvidence = evidenceRecords(receipt['evidence']);
        evidenceCount = parsedEvidence.records.length;
        errors.push(...parsedEvidence.errors);
        actionIri = asString(receipt['actionIri']) ?? asString(transition['actionIri']);
        actor = asString(receipt['actor']);
        at = asString(receipt['at']) ?? asString(transition['at']);
        contractDigest = asString(receipt['contractDigest']);
        priorVerified = item.state.version === previous.state.version + 1
          && prior['descriptorUrl'] === previous.entry.descriptorUrl
          && (!!previous.entry.cid && prior['cid'] === previous.entry.cid)
          && receipt['expectedHead'] === previous.entry.cid
          && receipt['stateVersion'] === previous.state.version;
        if (!priorVerified) errors.push('prior/CAS/version linkage failed');
        const declaredReceiptDigest = asString(transition['receiptDigest']);
        receiptVerified = !!declaredReceiptDigest && declaredReceiptDigest === sha256Hex(canonicalJson(receipt));
        if (!receiptVerified) errors.push('receipt digest mismatch');
        const epoch = contractDigest ? contractsByDigest.get(contractDigest) : undefined;
        if (!epoch) {
          errors.push('receipt-bound contract is unavailable');
        } else {
          contractVersion = asString(epoch.contract['version']);
          const action = epoch.contract.actions.find(a => a.actionIri === actionIri);
          if (!descriptorTrusted(epoch.descriptor, epoch.envelope)) errors.push('receipt-bound contract is not fully verified');
          if (receipt['descriptorUrl'] !== epoch.descriptor.url || epoch.envelope.declaredDigest !== contractDigest) errors.push('receipt contract binding failed');
          if (!action) {
            errors.push('receipt action is absent from bound contract');
          } else {
            const proof = receipt['clientAuthorization'];
            const delegatedProof = receipt['clientDelegatedAuthorization'];
            if (proof !== undefined || delegatedProof !== undefined || action.clientSignature === true) {
              try {
                if (proof !== undefined && delegatedProof !== undefined) throw new Error('ambiguous client authorization');
                const unsignedReceipt = unsignedClientReceipt(receipt);
                if (delegatedProof !== undefined) {
                  delegatedAuthorization = await replayEnrolledClientGrant(delegatedProof, unsignedReceipt, previous.state, epoch.contract);
                } else clientAuthorization = await verifyClientAuthorization(proof, unsignedReceipt);
                const authority = asRecord(receipt['authority']);
                if (authority?.['stateDigest'] !== previous.envelope.declaredDigest
                  || authority?.['stateDescriptorUrl'] !== previous.entry.descriptorUrl
                  || receipt['applicationId'] !== item.state.applicationId
                  || receipt['at'] !== transition['at'] || receipt['actionIri'] !== transition['actionIri']) {
                  throw new Error('client signature authority does not match replay predecessor');
                }
              } catch (error) { errors.push(`client authorization failed: ${(error as Error).message}`); }
            }
            if ((clientAuthorization || delegatedAuthorization) && actor !== item.descriptor.authorship?.signedBy) errors.push('receipt actor does not match authenticated descriptor author');
            const payload = asRecord(receipt['payload']) ?? {};
            const evidenceErrors = validateEvidenceBindings(action, payload, parsedEvidence.records, loadedEvidence);
            evidenceVerified = evidenceErrors.length === 0;
            if (!evidenceVerified) errors.push(...evidenceErrors);
            const env = {
              state: previous.state.data,
              payload,
              evidence: evidenceEnvironment(parsedEvidence.records),
              actor: actor ?? '',
              now: at ?? '',
              authorization: delegatedAuthorization ? { verified: true, keyId: delegatedAuthorization.issuerKeyId,
                scheme: delegatedAuthorization.issuerScheme, delegatedKeyId: delegatedAuthorization.keyId }
                : clientAuthorization ? { verified: true, keyId: clientAuthorization.keyId, scheme: clientAuthorization.scheme } : { verified: false },
            };
            const guard = evaluateGuard(action.guard, env);
            guardVerified = guard.supported && guard.pass;
            if (!guardVerified) errors.push(`guard replay failed: ${guard.explanation}`);
            try {
              await replayClientGrantLedger({ state: previous.state, successor: item.state, contract: epoch.contract, action, receipt,
                ...(clientAuthorization ? { authorization: clientAuthorization.proof } : {}) });
              const replayed = applyEffects(previous.state.data, action.effects ?? [], env);
              effectVerified = jsonEqual(replayed, item.state.data);
              if (!effectVerified) errors.push('effect replay did not reproduce successor data');
            } catch (err) {
              effectVerified = false;
              errors.push(`effect replay failed: ${(err as Error).message}`);
            }
          }
          const old = epochs.get(contractDigest!);
          epochs.set(contractDigest!, {
            digest: contractDigest!, version: contractVersion, descriptorUrl: epoch.descriptor.url,
            links: (old?.links ?? 0) + 1,
          });
        }
      }
    }
    const verified = errors.length === 0 && trusted && item.envelope.digestVerified && receiptVerified && priorVerified && guardVerified && effectVerified && evidenceVerified;
    links.push({
      index,
      version: item.state.version,
      descriptorUrl: item.entry.descriptorUrl,
      ...(item.entry.cid !== undefined ? { cid: item.entry.cid } : {}),
      ...(actionIri ? { actionIri } : {}),
      ...(actor ? { actor } : {}),
      ...(at ? { at } : {}),
      ...(contractDigest ? { contractDigest } : {}),
      ...(contractVersion ? { contractVersion } : {}),
      trusted,
      digestVerified: item.envelope.digestVerified,
      receiptVerified,
      priorVerified,
      guardVerified,
      effectVerified,
      evidenceVerified,
      evidenceCount,
      authorizationBasis: index === 0 ? 'genesis' : delegatedAuthorization ? 'delegated-client-signature' : clientAuthorization ? 'client-signature' : 'relay-attestation',
      ...(delegatedAuthorization ? { clientKeyId: delegatedAuthorization.issuerKeyId, delegatedKeyId: delegatedAuthorization.keyId }
        : clientAuthorization ? { clientKeyId: clientAuthorization.keyId } : {}),
      verified,
      errors,
    });
    previous = item;
  }
  if (sorted.length === 0) globalErrors.push('state history is empty');
  const verifiedLinks = links.filter(l => l.verified).length;
  return {
    complete: links.length > 0 && verifiedLinks === links.length,
    chainLength: links.length,
    transitions: Math.max(0, links.length - 1),
    verifiedLinks,
    contractEpochs: [...epochs.values()],
    links,
    errors: globalErrors,
  };
}

async function loadEnvelope(reads: ApplicationLabReads, url: string): Promise<{ descriptor: LabDescriptor; envelope: SignedJsonEnvelope }> {
  const descriptor = await reads.descriptor(url);
  return { descriptor, envelope: parseSignedJsonDocument(descriptorPayload(descriptor)) };
}

/** Resolve and verify one live application from blind catalog discovery. */
export async function resolveApplicationLab(input: ResolveApplicationLabInput, reads: ApplicationLabReads): Promise<ResolvedApplicationLab> {
  const catalogGraphIri = input.catalogGraphIri ?? DEFAULT_CATALOG_IRI;
  let podUrl = input.podUrl;
  let catalogDescriptorUrl = input.catalogDescriptorUrl;
  let catalogCandidates: readonly { podUrl: string; entry: LabManifestEntry }[] = [];
  if (!catalogDescriptorUrl) {
    if (podUrl) {
      const head = await reads.currentHead(podUrl, catalogGraphIri);
      if (head.forked) throw new Error(`application catalog is forked on ${podUrl}`);
      catalogDescriptorUrl = head.head?.descriptorUrl ?? undefined;
    } else {
      catalogCandidates = await reads.discoverCatalogs(catalogGraphIri);
      // Discovery order is not authority. Verify candidates, then choose the newest
      // fully bound catalog deterministically. The complete candidate list is exposed.
      const sorted = [...catalogCandidates].sort((a, b) => String(b.entry.validFrom ?? '').localeCompare(String(a.entry.validFrom ?? '')) || a.entry.descriptorUrl.localeCompare(b.entry.descriptorUrl));
      for (const candidate of sorted) {
        try {
          const loaded = await loadEnvelope(reads, candidate.entry.descriptorUrl);
          if (descriptorTrusted(loaded.descriptor, loaded.envelope)) {
            catalogDescriptorUrl = candidate.entry.descriptorUrl;
            podUrl = candidate.podUrl;
            break;
          }
        } catch { /* malformed/unreachable candidate is not authoritative */ }
      }
    }
  }
  if (!catalogDescriptorUrl) throw new Error(`no verified application catalog discovered for ${catalogGraphIri}`);
  podUrl ??= podFromDescriptorUrl(catalogDescriptorUrl);

  const { descriptor: catalogDescriptor, envelope: catalogEnvelope } = await loadEnvelope(reads, catalogDescriptorUrl);
  if (!descriptorTrusted(catalogDescriptor, catalogEnvelope)) throw new Error('selected application catalog is not cryptographically and descriptor bound');
  const catalogHead = await reads.currentHead(podUrl, catalogGraphIri);
  if (catalogHead.forked) throw new Error(`application catalog is forked on ${podUrl}`);
  const catalogCurrent = catalogHead.head?.descriptorUrl === catalogDescriptorUrl;
  if (catalogCurrent && catalogHead.head?.cid && catalogDescriptor.cid && catalogHead.head.cid !== catalogDescriptor.cid) throw new Error('catalog head CID does not address the fetched descriptor bytes');
  const catalog = catalogEnvelope.document;
  if (typeof catalog['schema'] !== 'string' || !String(catalog['schema']).startsWith('interego.application.catalog/')) throw new Error('selected document is not an application catalog');
  const applications = Array.isArray(catalog['applications']) ? catalog['applications'].filter(isRecord) : [];
  if (applications.length === 0) throw new Error('verified catalog contains no applications');
  const catalogEntry = (input.applicationId ? applications.find(a => a['applicationId'] === input.applicationId) : applications[0]);
  if (!catalogEntry) throw new Error(`application is not present in verified catalog: ${input.applicationId}`);
  const applicationId = asString(catalogEntry['applicationId']);
  if (!applicationId) throw new Error('catalog application entry has no applicationId');

  const baseContractRef = artifactRef(catalogEntry, 'contract');
  const definitionRef = artifactRef(catalogEntry, 'definition');
  const baseContractUrl = asString(baseContractRef?.['descriptorUrl']);
  let definitionUrl = asString(catalogEntry['definitionDescriptorUrl']) ?? asString(definitionRef?.['descriptorUrl']);
  if (!baseContractUrl || !definitionUrl) throw new Error('catalog entry does not pin contract and definition descriptors');

  // Optional governance is itself just another signed state graph.  If present,
  // its activeEpoch pointer selects the current contract/definition; no application
  // name or upgrade policy is hardcoded into the Lab.
  let activeContractUrl = baseContractUrl;
  let governance: Record<string, Json> | null = null;
  let governanceEvidence: ArtifactEvidence | null = null;
  let activeGovernanceRef: ReturnType<typeof contractRefFromGovernance> = null;
  const governanceGraphIri = asString(catalogEntry['governanceStateGraphIri'])
    ?? asString(asRecord(catalogEntry['governance'])?.['stateGraphIri']);
  if (governanceGraphIri) {
    const gh = await reads.currentHead(podUrl, governanceGraphIri);
    if (gh.forked) throw new Error(`application governance is forked: ${governanceGraphIri}`);
    if (!gh.head?.descriptorUrl) throw new Error(`application governance has no singular head: ${governanceGraphIri}`);
    const loaded = await loadEnvelope(reads, gh.head.descriptorUrl);
    governanceEvidence = evidence('governance-head', loaded.descriptor, loaded.envelope, gh.head.cid);
    if (!governanceEvidence.trusted) throw new Error('application governance head is not fully verified');
    governance = loaded.envelope.document;
    activeGovernanceRef = contractRefFromGovernance(governance, applicationId);
    if (!activeGovernanceRef?.descriptorUrl
      || !activeGovernanceRef.graphIri
      || !activeGovernanceRef.digest
      || !activeGovernanceRef.cid
      || !activeGovernanceRef.definitionDescriptorUrl
      || !activeGovernanceRef.definitionGraphIri
      || !activeGovernanceRef.definitionDigest
      || !activeGovernanceRef.definitionCid) {
      throw new Error('verified governance head does not fully pin its active contract and definition epoch');
    }
    activeContractUrl = activeGovernanceRef.descriptorUrl;
    definitionUrl = activeGovernanceRef.definitionDescriptorUrl;
  }

  const [definitionLoaded, activeContractLoaded] = await Promise.all([
    loadEnvelope(reads, definitionUrl),
    loadEnvelope(reads, activeContractUrl),
  ]);
  const definition = asDefinition(definitionLoaded.envelope.document);
  const activeContract = asContract(activeContractLoaded.envelope.document);
  if (!descriptorTrusted(definitionLoaded.descriptor, definitionLoaded.envelope)) throw new Error('application definition is not fully verified');
  if (!descriptorTrusted(activeContractLoaded.descriptor, activeContractLoaded.envelope)) throw new Error('active application contract is not fully verified');
  if (definition.id !== applicationId || activeContract.applicationId !== applicationId) throw new Error('catalog/definition/contract application IDs disagree');
  if (definitionRef?.['documentDigest'] && definitionRef['documentDigest'] !== definitionLoaded.envelope.declaredDigest && !governance) throw new Error('catalog-pinned definition digest does not match the fetched definition');
  if (definitionRef?.['cid'] && definitionLoaded.descriptor.cid && definitionRef['cid'] !== definitionLoaded.descriptor.cid && !governance) throw new Error('catalog-pinned definition CID does not match the fetched definition');
  if (activeGovernanceRef) {
    if (activeGovernanceRef.graphIri !== activeContractLoaded.envelope.graphIri) throw new Error('governance-pinned active contract graph does not match the fetched contract');
    if (activeGovernanceRef.digest !== activeContractLoaded.envelope.declaredDigest) throw new Error('governance-pinned active contract digest does not match the fetched contract');
    if (activeGovernanceRef.cid !== activeContractLoaded.descriptor.cid) throw new Error('governance-pinned active contract CID does not match the fetched contract');
    if (activeGovernanceRef.definitionDescriptorUrl !== definitionLoaded.descriptor.url) throw new Error('governance-pinned active definition URL does not match the fetched definition');
    if (activeGovernanceRef.definitionGraphIri !== definitionLoaded.envelope.graphIri) throw new Error('governance-pinned active definition graph does not match the fetched definition');
    if (activeGovernanceRef.definitionDigest !== definitionLoaded.envelope.declaredDigest) throw new Error('governance-pinned active definition digest does not match the fetched definition');
    if (activeGovernanceRef.definitionCid !== definitionLoaded.descriptor.cid) throw new Error('governance-pinned active definition CID does not match the fetched definition');
  }

  const stateGraphIri = asString(catalogEntry['stateGraphIri']) ?? definition.stateGraphIri;
  if (stateGraphIri !== definition.stateGraphIri) throw new Error('catalog and definition state graph IRIs disagree');
  const stateHeadResult = await reads.currentHead(podUrl, stateGraphIri);
  if (stateHeadResult.forked) {
    const forkHeads = (stateHeadResult.heads ?? []).map(h => ({ descriptorUrl: h.descriptorUrl ?? '', cid: h.cid ?? '' })) as unknown as Json;
    throw new Error(`application state is forked: ${JSON.stringify(forkHeads)}`);
  }
  const stateHeadUrl = stateHeadResult.head?.descriptorUrl;
  const stateHeadCid = stateHeadResult.head?.cid;
  if (!stateHeadUrl || !stateHeadCid) throw new Error(`application state has no singular current head: ${stateHeadResult.message ?? stateGraphIri}`);
  const stateLoaded = await loadEnvelope(reads, stateHeadUrl);
  const state = asState(stateLoaded.envelope.document);
  if (!descriptorTrusted(stateLoaded.descriptor, stateLoaded.envelope)) throw new Error('current application state is not fully verified');
  if (stateLoaded.descriptor.cid && stateLoaded.descriptor.cid !== stateHeadCid) throw new Error('state head CID does not address the fetched descriptor bytes');
  if (state.applicationId !== applicationId) throw new Error('state belongs to a different application');

  const historyEntries = await reads.discoverGraph(podUrl, stateGraphIri);
  const historyLoaded = await Promise.all(historyEntries.map(async entry => {
    const loaded = entry.descriptorUrl === stateHeadUrl ? stateLoaded : await loadEnvelope(reads, entry.descriptorUrl);
    return { entry: { ...entry, cid: entry.cid ?? loaded.descriptor.cid }, ...loaded, state: asState(loaded.envelope.document) };
  }));
  const contractUrls = new Set<string>([activeContractUrl, baseContractUrl]);
  for (const h of historyLoaded) {
    const u = asString(receiptOf(h.state)?.['descriptorUrl']);
    if (u) contractUrls.add(u);
  }
  const contractsByDigest = new Map<string, { descriptor: LabDescriptor; envelope: SignedJsonEnvelope; contract: ApplicationContract }>();
  await Promise.all([...contractUrls].map(async url => {
    const loaded = url === activeContractUrl ? activeContractLoaded : await loadEnvelope(reads, url);
    const contract = asContract(loaded.envelope.document);
    contractsByDigest.set(loaded.envelope.declaredDigest, { ...loaded, contract });
  }));
  const baseContractLoaded = [...contractsByDigest.values()].find(c => c.descriptor.url === baseContractUrl);
  if (!baseContractLoaded) throw new Error('catalog-pinned base contract could not be resolved');
  if (baseContractRef?.['documentDigest'] && baseContractRef['documentDigest'] !== baseContractLoaded.envelope.declaredDigest) throw new Error('catalog-pinned base contract digest does not match the fetched contract');
  if (baseContractRef?.['cid'] && baseContractLoaded.descriptor.cid && baseContractRef['cid'] !== baseContractLoaded.descriptor.cid) throw new Error('catalog-pinned base contract CID does not match the fetched contract');
  // External evidence is not trusted because a receipt copied some JSON into
  // itself. Re-fetch every exact descriptor named by a receipt and give replay
  // the independently verified artifact. The immutable URL + CID + JSON digest
  // are all checked by validateEvidenceBindings.
  const evidenceUrls = new Set<string>();
  for (const h of historyLoaded) {
    const raw = receiptOf(h.state)?.['evidence'];
    for (const record of evidenceRecords(raw).records) evidenceUrls.add(record.descriptorUrl);
  }
  const loadedEvidence = new Map<string, LoadedEvidenceArtifact>();
  await Promise.all([...evidenceUrls].map(async url => {
    try {
      const loaded = await loadEnvelope(reads, url);
      loadedEvidence.set(url, loaded);
    } catch (err) {
      loadedEvidence.set(url, { error: (err as Error).message });
    }
  }));
  const replay = await verifyReplay(historyLoaded, contractsByDigest, loadedEvidence);

  const genesis = [...historyLoaded].sort((a, b) => a.state.version - b.state.version)[0];
  const genesisRef = artifactRef(catalogEntry, 'genesisState');
  if (genesisRef?.['descriptorUrl'] && genesisRef['descriptorUrl'] !== genesis?.entry.descriptorUrl) throw new Error('catalog-pinned genesis descriptor is not the replay genesis');
  if (genesisRef?.['documentDigest'] && genesisRef['documentDigest'] !== genesis?.envelope.declaredDigest) throw new Error('catalog-pinned genesis digest does not match replay genesis');
  if (genesisRef?.['cid'] && genesis?.entry.cid && genesisRef['cid'] !== genesis.entry.cid) throw new Error('catalog-pinned genesis CID does not match replay genesis');
  const activeContractHead = await reads.currentHead(podUrl, activeContractLoaded.envelope.graphIri ?? definition.contractGraphIri).catch((): LabHead => ({}));
  const definitionHead = await reads.currentHead(podUrl, definitionLoaded.envelope.graphIri ?? asString(catalogEntry['definitionGraphIri']) ?? definition.id).catch((): LabHead => ({}));
  const evidences: ArtifactEvidence[] = [
    evidence('catalog', catalogDescriptor, catalogEnvelope, catalogCandidates.find(c => c.entry.descriptorUrl === catalogDescriptorUrl)?.entry.cid ?? catalogDescriptor.cid),
    evidence('definition', definitionLoaded.descriptor, definitionLoaded.envelope, definitionHead.head?.cid ?? definitionRef?.['cid'] as string | undefined),
    evidence('active-contract', activeContractLoaded.descriptor, activeContractLoaded.envelope, activeContractHead.head?.cid ?? baseContractRef?.['cid'] as string | undefined),
    evidence('state-head', stateLoaded.descriptor, stateLoaded.envelope, stateHeadCid),
    ...(governanceEvidence ? [governanceEvidence] : []),
    ...[...loadedEvidence.entries()].map(([url, loaded], index) => loaded.descriptor && loaded.envelope
      ? evidence(`action-evidence-${index + 1}`, loaded.descriptor, loaded.envelope, loaded.descriptor.cid)
      : ({
          role: `action-evidence-${index + 1}`,
          descriptorUrl: url,
          authorshipVerified: false,
          contentBinding: 'unbound',
          descriptorBinding: false,
          digestVerified: false,
          trusted: false,
          reason: loaded.error ?? 'evidence descriptor unavailable',
        } as ArtifactEvidence)),
  ];
  const manifestChecks = {
    contract: {
      descriptorUrl: activeContractUrl,
      descriptorMatch: activeGovernanceRef ? activeGovernanceRef.descriptorUrl === activeContractUrl : baseContractRef?.['descriptorUrl'] === baseContractUrl,
      digestMatch: activeGovernanceRef ? activeGovernanceRef.digest === activeContractLoaded.envelope.declaredDigest : !baseContractRef?.['documentDigest'] || baseContractRef['documentDigest'] === baseContractLoaded.envelope.declaredDigest,
      cidMatch: activeGovernanceRef ? activeGovernanceRef.cid === activeContractLoaded.descriptor.cid : !baseContractRef?.['cid'] || !baseContractLoaded.descriptor.cid || baseContractRef['cid'] === baseContractLoaded.descriptor.cid,
    },
    definition: {
      descriptorUrl: definitionUrl,
      descriptorMatch: activeGovernanceRef ? activeGovernanceRef.definitionDescriptorUrl === definitionUrl : definitionRef?.['descriptorUrl'] === definitionUrl,
      digestMatch: activeGovernanceRef ? activeGovernanceRef.definitionDigest === definitionLoaded.envelope.declaredDigest : !definitionRef?.['documentDigest'] || definitionRef['documentDigest'] === definitionLoaded.envelope.declaredDigest,
      cidMatch: activeGovernanceRef ? activeGovernanceRef.definitionCid === definitionLoaded.descriptor.cid : !definitionRef?.['cid'] || !definitionLoaded.descriptor.cid || definitionRef['cid'] === definitionLoaded.descriptor.cid,
    },
    genesisState: {
      descriptorUrl: genesis?.entry.descriptorUrl ?? '',
      descriptorMatch: !genesisRef?.['descriptorUrl'] || genesisRef['descriptorUrl'] === genesis?.entry.descriptorUrl,
      digestMatch: !genesisRef?.['documentDigest'] || genesisRef['documentDigest'] === genesis?.envelope.declaredDigest,
      cidMatch: !genesisRef?.['cid'] || !genesis?.entry.cid || genesisRef['cid'] === genesis.entry.cid,
    },
  };

  const snapshot: Record<string, Json> = {
    kind: 'interego.application-lab/v1',
    live: true,
    generatedAt: new Date().toISOString(),
    catalog: {
      graphIri: catalogGraphIri,
      descriptorUrl: catalogDescriptorUrl,
      podUrl,
      current: catalogCurrent,
      candidates: (catalogCandidates.length ? catalogCandidates : [{ podUrl, entry: { descriptorUrl: catalogDescriptorUrl } }]).map(c => ({ podUrl: c.podUrl, descriptorUrl: c.entry.descriptorUrl, cid: c.entry.cid ?? '', validFrom: c.entry.validFrom ?? '' })),
      applications: applications.map(a => ({ applicationId: a['applicationId'] ?? '', title: a['title'] ?? a['applicationId'] ?? '', version: a['version'] ?? '' })),
    },
    application: {
      applicationId,
      title: definition.title ?? asString(catalogEntry['title']) ?? applicationId,
      description: definition.description ?? '',
      version: activeContract.version ?? asString(catalogEntry['version']) ?? '',
      definition: definition as unknown as Json,
      stateGraphIri,
      contractGraphIri: activeContractLoaded.envelope.graphIri ?? definition.contractGraphIri,
      contractDigest: activeContractLoaded.envelope.declaredDigest,
      governanceGraphIri: governanceGraphIri ?? '',
    },
    head: {
      descriptorUrl: stateHeadUrl,
      cid: stateHeadCid,
      version: state.version,
      state: state.data,
      ...(state.clientSigningGrants ? { clientSigningGrants: state.clientSigningGrants as unknown as Json } : {}),
      documentDigest: stateLoaded.envelope.declaredDigest,
      forked: false,
    },
    actions: actionView(activeContract, state, input.actor, false),
    replay: replay as unknown as Json,
    provenance: evidences as unknown as Json,
    manifestChecks: manifestChecks as unknown as Json,
    governance: governance ?? null,
    trust: {
      verified: catalogCurrent && evidences.every(e => e.trusted) && replay.complete,
      artifactsVerified: evidences.filter(e => e.trusted).length,
      artifactsTotal: evidences.length,
      replayComplete: replay.complete,
    },
  };

  return {
    snapshot,
    podUrl,
    catalogCurrent,
    catalogDescriptor,
    catalogEnvelope,
    catalogEntry,
    definitionDescriptor: definitionLoaded.descriptor,
    definitionEnvelope: definitionLoaded.envelope,
    definition,
    activeContractDescriptor: activeContractLoaded.descriptor,
    activeContractEnvelope: activeContractLoaded.envelope,
    activeContract,
    stateHead: { descriptorUrl: stateHeadUrl, cid: stateHeadCid },
    stateDescriptor: stateLoaded.descriptor,
    stateEnvelope: stateLoaded.envelope,
    state,
    replay,
  };
}

/**
 * Resolve every contract-declared evidence input from the network and turn it
 * into a verified, immutable snapshot. No field from the caller other than the
 * descriptor URL survives this boundary.
 */
export async function resolveApplicationActionEvidence(
  resolved: ResolvedApplicationLab,
  input: { readonly actionIri: string; readonly payload: Record<string, unknown> },
  reads: ApplicationLabReads,
): Promise<readonly VerifiedApplicationEvidence[]> {
  const action = resolved.activeContract.actions.find(a => a.actionIri === input.actionIri);
  if (!action) throw new Error(`action is absent from the verified active contract: ${input.actionIri}`);
  const payloadErrors = validateActionPayload(action, input.payload);
  if (payloadErrors.length) throw new Error(`payload does not conform to the signed action inputs: ${payloadErrors.join('; ')}`);
  const records = await Promise.all((action.evidence ?? []).map(async requirement => {
    const descriptorUrl = input.payload[requirement.input];
    if (typeof descriptorUrl !== 'string') throw new Error(`evidence input is not a descriptor URL: ${requirement.input}`);
    const loaded = await loadEnvelope(reads, descriptorUrl);
    const { descriptor, envelope } = loaded;
    if (descriptor.url !== descriptorUrl) throw new Error(`evidence descriptor URL changed during resolution: ${requirement.input}`);
    if (!descriptorTrusted(descriptor, envelope)) throw new Error(`evidence descriptor is not fully verified: ${requirement.input}`);
    if (!descriptor.cid) throw new Error(`evidence descriptor has no content CID: ${requirement.input}`);
    if (!descriptor.authorship?.signedBy || !descriptor.authorship.verificationMethod) throw new Error(`evidence descriptor has no verified signer identity: ${requirement.input}`);
    if (!envelope.graphIri) throw new Error(`evidence document has no signed graph IRI: ${requirement.input}`);
    if (!envelope.documentType) throw new Error(`evidence document has no signed document type: ${requirement.input}`);
    if (requirement.documentType && envelope.documentType !== requirement.documentType) {
      throw new Error(`evidence document type mismatch for ${requirement.input}: expected ${requirement.documentType}, observed ${envelope.documentType}`);
    }
    if (requirement.graphIri && envelope.graphIri !== requirement.graphIri) {
      throw new Error(`evidence graph IRI mismatch for ${requirement.input}: expected ${requirement.graphIri}, observed ${envelope.graphIri}`);
    }
    if (requirement.requireCurrentHead !== false) {
      const evidencePod = podFromDescriptorUrl(descriptorUrl);
      const head = await reads.currentHead(evidencePod, envelope.graphIri);
      if (head.forked) throw new Error(`evidence graph is forked: ${requirement.input}`);
      if (head.head?.descriptorUrl !== descriptorUrl || head.head?.cid !== descriptor.cid) {
        throw new Error(`evidence descriptor is not the singular current graph head: ${requirement.input}`);
      }
    }
    const record = deepFreeze({
      input: requirement.input,
      role: requirement.role ?? requirement.input,
      descriptorUrl,
      cid: descriptor.cid,
      graphIri: envelope.graphIri,
      documentType: envelope.documentType,
      documentDigest: envelope.declaredDigest,
      // Detach from the parser result and freeze recursively: a consumer cannot
      // resolve honest bytes and then alter the branded snapshot before prepare.
      document: JSON.parse(envelope.canonical) as Record<string, Json>,
      signedBy: descriptor.authorship.signedBy,
      verificationMethod: descriptor.authorship.verificationMethod,
      verified: true,
    } satisfies VerifiedApplicationEvidence);
    verifiedEvidenceObjects.add(record);
    return record;
  }));
  const bindingErrors = validateEvidenceBindings(action, input.payload, records);
  if (bindingErrors.length) throw new Error(`verified evidence does not satisfy the signed action declaration: ${bindingErrors.join('; ')}`);
  return records;
}

export interface PrepareActionInput {
  readonly actionIri: string;
  readonly payload?: Record<string, unknown>;
  readonly actor: string;
  readonly now: string;
  readonly expectedHead?: string;
  readonly evidence?: readonly VerifiedApplicationEvidence[];
  readonly authorization?: VerifiedClientAuthorization;
  readonly delegatedAuthorization?: VerifiedDelegatedClientAuthorization;
  readonly grantChange?: VerifiedClientGrantChange;
}

/** The bytes to authorize, derived from verified authority. This cannot publish or approve. */
export function applicationActionReceipt(resolved: ResolvedApplicationLab, input: PrepareActionInput) {
  if (!resolved.catalogCurrent) throw new Error('selected catalog is not the current authoritative catalog head; refusing mutation');
  if (!resolved.replay.complete) throw new Error('complete replay is not verified; refusing mutation');
  if (input.expectedHead && input.expectedHead !== resolved.stateHead.cid) throw new Error(`stale application head: expected ${input.expectedHead}, observed ${resolved.stateHead.cid}`);
  const action = resolved.activeContract.actions.find(a => a.actionIri === input.actionIri);
  if (!action) throw new Error(`action is absent from the verified active contract: ${input.actionIri}`);
  if (!descriptorActionIsExecutable(action)) throw new Error(`action target/method is not executable by signed-domain/v1: ${action.target} ${action.method}`);
  if ((action.method ?? 'POST').toUpperCase() === 'GET') throw new Error('read-only actions refresh the Lab; they do not publish a successor');
  const payload = JSON.parse(canonicalJson(input.payload ?? {})) as Record<string, unknown>;
  const payloadErrors = validateActionPayload(action, payload);
  if (payloadErrors.length) throw new Error(`payload does not conform to the signed action inputs: ${payloadErrors.join('; ')}`);
  const verifiedEvidence = input.evidence ?? [];
  if (verifiedEvidence.some(e => e.verified !== true || !verifiedEvidenceObjects.has(e))) {
    throw new Error('action evidence was not produced by the verifier');
  }
  const receiptEvidence = verifiedEvidence.map(receiptEvidenceRecord);
  const evidenceErrors = validateEvidenceBindings(action, payload, receiptEvidence);
  if (evidenceErrors.length) throw new Error(`verified evidence does not satisfy the signed action declaration: ${evidenceErrors.join('; ')}`);
  const receipt: Record<string, Json> = {
    actionIri: action.actionIri,
    actor: input.actor,
    applicationId: resolved.state.applicationId,
    at: input.now,
    contractDigest: resolved.activeContractEnvelope.declaredDigest,
    descriptorUrl: resolved.activeContractDescriptor.url,
    expectedHead: resolved.stateHead.cid,
    goal: action.goal ?? '',
    payload: payload as unknown as Json,
    ...(receiptEvidence.length ? { evidence: receiptEvidence as unknown as Json } : {}),
    stateVersion: resolved.state.version,
    version: 1,
    ...(action.clientSignature === true || input.authorization || input.delegatedAuthorization ? {
      authority: {
        podUrl: resolved.podUrl,
        catalogDescriptorUrl: resolved.catalogDescriptor.url,
        catalogDigest: resolved.catalogEnvelope.declaredDigest,
        definitionDescriptorUrl: resolved.definitionDescriptor.url,
        definitionDigest: resolved.definitionEnvelope.declaredDigest,
        stateDescriptorUrl: resolved.stateHead.descriptorUrl,
        stateDigest: resolved.stateEnvelope.declaredDigest,
        stateGraphIri: resolved.definition.stateGraphIri,
      },
    } : {}),
  };
  return { action, receipt, payload, receiptEvidence };
}

/** Validate signatures and guards without issuing a grant attestation or publishing. */
export function validateAuthorizedApplicationAction(resolved: ResolvedApplicationLab, input: PrepareActionInput) {
  const draft = applicationActionReceipt(resolved, input);
  const { action, receipt, payload, receiptEvidence } = draft;
  if (input.authorization && input.delegatedAuthorization) throw new Error('ambiguous client authorization');
  const delegated = input.delegatedAuthorization
    ? requireEnrolledClientGrant(input.delegatedAuthorization, resolved.state, canonicalJson(receipt)) : undefined;
  if (delegated && (!action.allowClientDelegation || action.clientGrantOperation)) throw new Error('action does not allow delegated authorization');
  const authorization = !delegated && (action.clientSignature === true || input.authorization)
    ? requireVerifiedClientAuthorization(input.authorization, canonicalJson(receipt)) : undefined;
  // Quorum counts the registered holder key. Rotating subordinate keys cannot
  // manufacture additional independent approvals from one holder credential.
  const env = { state: resolved.state.data, payload, evidence: evidenceEnvironment(receiptEvidence), actor: input.actor, now: input.now,
    authorization: delegated ? { verified: true, keyId: delegated.issuerKeyId, scheme: delegated.proof.grant.issuerProof.key.scheme, delegatedKeyId: delegated.keyId }
      : authorization ? { verified: true, keyId: authorization.keyId, scheme: authorization.scheme } : { verified: false } };
  const guard = evaluateGuard(action.guard, env);
  if (!guard.supported || !guard.pass) throw new Error(`signed action guard refused: ${guard.explanation}`);
  return { ...draft, authorization, delegated, nextData: applyEffects(resolved.state.data, action.effects ?? [], env) };
}

/** Re-resolve first, then prepare the one exact descriptor-bound successor. */
export function prepareApplicationAction(resolved: ResolvedApplicationLab, input: PrepareActionInput): {
  readonly action: ApplicationAction;
  readonly successor: ApplicationState;
  readonly graphContent: string;
  readonly turtleContent: string;
  readonly receipt: Record<string, Json>;
  readonly receiptDigest: string;
} {
  const { action, receipt, authorization, delegated, nextData } = validateAuthorizedApplicationAction(resolved, input);
  if (input.grantChange && !action.clientGrantOperation) throw new Error('unexpected grant lifecycle change');
  const change = action.clientGrantOperation ? requireClientGrantChange(input.grantChange, canonicalJson(receipt)) : undefined;
  const ledger = change?.ledger ?? clientGrantLedger(resolved.state);
  if (authorization) receipt['clientAuthorization'] = authorization.proof as unknown as Json;
  if (delegated) receipt['clientDelegatedAuthorization'] = delegated.proof as unknown as Json;
  if (change?.registration) receipt['clientRegistration'] = change.registration as unknown as Json;
  const receiptDigest = sha256Hex(canonicalJson(receipt));
  const successor: ApplicationState = {
    applicationId: resolved.state.applicationId,
    data: nextData,
    ...(ledger.length || resolved.state.clientSigningGrants ? { clientSigningGrants: ledger } : {}),
    schema: resolved.state.schema,
    transition: {
      actionIri: action.actionIri,
      at: input.now,
      prior: { cid: resolved.stateHead.cid, descriptorUrl: resolved.stateHead.descriptorUrl },
      receipt,
      receiptDigest,
    },
    version: resolved.state.version + 1,
  };
  const signed = signedJsonGraph(resolved.definition.stateGraphIri, 'application-state', successor as unknown as Record<string, Json>);
  return { action, successor, graphContent: signed.graphContent, turtleContent: signed.turtleContent, receipt, receiptDigest };
}
