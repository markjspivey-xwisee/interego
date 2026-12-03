import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { representationDigest } from './resource.js';

export interface ExternalPayloadRef {
  store: string;
  object: string;
}
export interface LivePayloadStore {
  readonly id: string;
  put(bytes: Uint8Array): Promise<ExternalPayloadRef>;
  get(ref: ExternalPayloadRef, expectedBytes: number): Promise<Uint8Array>;
}
export interface LivePayloadPolicy {
  readonly payloads: LivePayloadStore;
  readonly selects: (pod: string, path: string, mediaType: string) => boolean;
}
export const MAX_LIVE_PAYLOAD = 1024 * 1024;
const VERSION = Buffer.from('IEPG1');
const FILE_ID = /^[A-Za-z0-9_-]{1,250}$/u;
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

async function readBounded(response: Response, limit: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Drive returned no response body');
  let size = 0;
  const parts: Uint8Array[] = [];
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > limit) throw new Error('Drive response exceeds the payload limit');
      parts.push(part.value);
    }
    return Buffer.concat(parts, size);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** One owner and one vault key per instance. Authorization/refresh is owned by
 * the host; this adapter never broadens the grant beyond appDataFolder itself. */
export class GoogleDriveLivePayloads implements LivePayloadStore {
  private readonly vaultKey: Buffer;
  constructor(
    readonly id: string,
    vaultKey: Uint8Array,
    private readonly accessToken: () => Promise<string>,
    private readonly request: typeof fetch = fetch,
  ) {
    if (!FILE_ID.test(id) || vaultKey.length !== 32) throw new Error('Invalid Drive vault configuration');
    this.vaultKey = Buffer.from(vaultKey);
  }
  private async call(url: string, init: RequestInit): Promise<Response> {
    const token = await this.accessToken();
    if (!token) throw new Error('Drive access grant unavailable');
    const headers = new Headers(init.headers);
    headers.set('Authorization', 'Bearer ' + token);
    const response = await this.request(url, { ...init, headers, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Google Drive payload operation failed (' + response.status + ')');
    }
    return response;
  }
  async put(bytes: Uint8Array): Promise<ExternalPayloadRef> {
    if (bytes.length > MAX_LIVE_PAYLOAD) throw new Error('Live Drive payload exceeds the 1 MiB limit');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.vaultKey, iv);
    cipher.setAAD(Buffer.from('interego-live-payload-v1:' + this.id));
    const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const sealed = Buffer.concat([VERSION, iv, cipher.getAuthTag(), ciphertext]);
    const boundary = 'iepg-' + randomUUID();
    const metadata = JSON.stringify({ name: 'interego-' + randomUUID() + '.payload', parents: ['appDataFolder'], mimeType: 'application/octet-stream' });
    const body = Buffer.concat([
      Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata +
        '\r\n--' + boundary + '\r\nContent-Type: application/octet-stream\r\n\r\n'),
      sealed, Buffer.from('\r\n--' + boundary + '--\r\n'),
    ]);
    const response = await this.call(DRIVE_UPLOAD + '?uploadType=multipart&fields=id', {
      method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body,
    });
    const parsed = JSON.parse((await readBounded(response, 4096)).toString('utf8')) as { id?: unknown };
    if (typeof parsed.id !== 'string' || !FILE_ID.test(parsed.id)) throw new Error('Drive did not return a valid file ID');
    const ref = { store: this.id, object: parsed.id };
    if (representationDigest(await this.get(ref, bytes.length)) !== representationDigest(bytes)) {
      throw new Error('Drive payload readback mismatch');
    }
    return ref;
  }
  async get(ref: ExternalPayloadRef, expectedBytes: number): Promise<Uint8Array> {
    if (ref.store !== this.id || !FILE_ID.test(ref.object) || !Number.isSafeInteger(expectedBytes)
        || expectedBytes < 0 || expectedBytes > MAX_LIVE_PAYLOAD) throw new Error('Invalid Drive payload reference');
    const overhead = VERSION.length + 12 + 16;
    const response = await this.call(DRIVE_API + '/files/' + ref.object + '?alt=media', { method: 'GET' });
    const sealed = await readBounded(response, expectedBytes + overhead);
    if (sealed.length !== expectedBytes + overhead || !sealed.subarray(0, VERSION.length).equals(VERSION)) {
      throw new Error('Invalid sealed Drive payload');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.vaultKey, sealed.subarray(VERSION.length, VERSION.length + 12));
    decipher.setAAD(Buffer.from('interego-live-payload-v1:' + this.id));
    decipher.setAuthTag(sealed.subarray(VERSION.length + 12, overhead));
    return Buffer.concat([decipher.update(sealed.subarray(overhead)), decipher.final()]);
  }
}
