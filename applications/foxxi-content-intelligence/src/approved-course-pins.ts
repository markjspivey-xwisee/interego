import { createHash } from 'node:crypto';

type Scope = { tenant: string; owner: string };
type Approved = Readonly<Scope & { selection: string; artifact: string; sha256: string }>;
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const MAX_BYTES = 4 * 1024 * 1024;
const HEX = /^[a-f0-9]{64}$/;

/**
 * A separate, trusted publishing catalog supplies exact artifact pointers and byte digests.
 * The caller may choose only an approved selection in their verified tenant/owner scope.
 * This adapter never looks up a mutable course ID and cannot contact a caller-provided URL.
 */
export function approvedCoursePins<Course>(input: {
  approvals: readonly Approved[];
  /** Read only the exact configured artifact; enforce this byte limit while streaming. */
  readApprovedArtifact: (artifact: string, maxBytes: number) => Promise<Uint8Array | null>;
  parseCourse: (bytes: Uint8Array) => Course;
}) {
  const bySelection = new Map<string, string>();
  const byPin = new Map<string, Approved>();
  const selectKey = (scope: Scope, selection: string) => JSON.stringify([scope.tenant, scope.owner, selection]);
  for (const item of input.approvals) {
    const { tenant, owner, selection, artifact, sha256 } = item;
    if (![tenant, owner, selection, artifact].every(v => typeof v === 'string' && v.length > 0 && v.length <= 2048) ||
        !HEX.test(sha256)) throw new TypeError('Invalid approved course pin');
    const key = selectKey({ tenant, owner }, selection);
    if (bySelection.has(key)) throw new TypeError('Duplicate approved course selection');
    const pin = 'sha256:' + hash(JSON.stringify([tenant, owner, artifact, sha256]));
    bySelection.set(key, pin);
    byPin.set(pin, Object.freeze({ tenant, owner, selection, artifact, sha256 }));
  }

  async function openPinned(pin: string): Promise<Course | null> {
    const entry = byPin.get(pin);
    if (!entry) return null;
    const source = await input.readApprovedArtifact(entry.artifact, MAX_BYTES);
    if (!source || source.byteLength > MAX_BYTES) return null;
    const snapshot = Uint8Array.from(source);
    if (hash(snapshot) !== entry.sha256) return null;
    return input.parseCourse(snapshot);
  }

  return {
    async resolvePublishedRevision(scope: Scope, selection: string): Promise<string | null> {
      const pin = bySelection.get(selectKey(scope, selection));
      if (!pin || await openPinned(pin) === null) return null;
      return pin;
    },
    async mayPublish(scope: Scope, pin: string): Promise<boolean> {
      const record = byPin.get(pin);
      return !!record && record.tenant === scope.tenant && record.owner === scope.owner &&
        await openPinned(pin) !== null;
    },
    openPinned,
  };
}
