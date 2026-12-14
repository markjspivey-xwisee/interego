import type { LearningLinkSnapshot, LearningLinkStore } from './standalone-learning-links.js';

export class LearningLinkStorageUnavailable extends Error {}

const MAX_BYTES = 8 * 1024 * 1024;
type StoreFetch = (url: string, options: RequestInit) => Promise<Response>;
const map = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);

async function boundedText(response: Response): Promise<string> {
  if (!response.body) throw new LearningLinkStorageUnavailable('Missing link snapshot');
  const reader = response.body.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        throw new LearningLinkStorageUnavailable('Snapshot exceeds limit');
      }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

export class PodLearningLinkStore implements LearningLinkStore {
  private readonly resource: string;
  constructor(resource: string, private readonly authenticatedFetch: StoreFetch) {
    const parsed = new URL(resource);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new TypeError('Expected explicit deployment-configured pod resource');
    }
    this.resource = parsed.href;
  }

  async transact<T>(update: (draft: LearningLinkSnapshot) => T): Promise<T> {
    for (let i = 0; i < 5; i++) {
      const response = await this.authenticatedFetch(this.resource, {
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      let draft: LearningLinkSnapshot;
      let condition: Record<string, string>;
      if (response.status === 404) {
        draft = { links: {}, attempts: {} };
        condition = { 'If-None-Match': '*' };
      } else {
        const tag = response.headers.get('etag');
        if (!response.ok || !tag || !/^"[^"\r\n]*"$/.test(tag)) {
          throw new LearningLinkStorageUnavailable('Conditional pod read unavailable');
        }
        const raw = await boundedText(response);
        try { draft = JSON.parse(raw); }
        catch { throw new LearningLinkStorageUnavailable('Invalid link snapshot'); }
        if (!map(draft) || !map(draft.links) || !map(draft.attempts)) {
          throw new LearningLinkStorageUnavailable('Invalid link snapshot');
        }
        condition = { 'If-Match': tag };
      }
      const before = JSON.stringify(draft);
      const result = update(draft);
      const body = JSON.stringify(draft);
      if (body === before) return result;
      if (Buffer.byteLength(body) > MAX_BYTES) throw new LearningLinkStorageUnavailable('Snapshot exceeds limit');
      const write = await this.authenticatedFetch(this.resource, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', ...condition }, body,
        redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (write.ok) return result;
      if (write.status !== 412) throw new LearningLinkStorageUnavailable('Conditional pod write unavailable');
    }
    throw new LearningLinkStorageUnavailable('Link snapshot changed repeatedly');
  }
}
