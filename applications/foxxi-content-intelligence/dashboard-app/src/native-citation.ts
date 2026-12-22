// The browser selects only the four public identifiers. Permission, tenant,
// immutable source and the learner's current assignment belong to the bridge.
const path = /^\/citations\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})$/;

export function nativeCitationTarget(origin: string, href: string): string | null {
  try {
    const url = new URL(href);
    const match = path.exec(url.pathname);
    if (!match || url.protocol !== 'https:' || url.origin !== origin || href !== origin + url.pathname) return null;
    return origin + '/api/foxxi/citations/v1/' + match.slice(1).join('/');
  } catch { return null; }
}

export async function readNativeCitation(
  origin: string, href: string, bearer: string, signal: AbortSignal,
): Promise<string | null> {
  try {
    const target = nativeCitationTarget(origin, href);
    if (!target || !/^[A-Za-z0-9_-]{1,4096}$/.test(bearer) || signal.aborted) return null;
    const response = await fetch(target, {
      method: 'GET', mode: 'same-origin', credentials: 'omit', redirect: 'error',
      cache: 'no-store', referrerPolicy: 'no-referrer', signal,
      headers: { Authorization: 'Bearer ' + bearer, Accept: 'application/json' },
    });
    const directives = response.headers.get('cache-control')?.toLowerCase().split(',').map(x => x.trim());
    if (response.status !== 200 || response.redirected || response.url !== target || !response.body ||
        !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type') ?? '') ||
        !directives?.includes('private') || !directives.includes('no-store') || directives.includes('public')) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0, body = '';
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (signal.aborted || bytes > 16384) return null;
        body += decoder.decode(part.value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
    const value: unknown = JSON.parse(body);
    if (signal.aborted || !value || typeof value !== 'object' || Object.keys(value).length !== 1 ||
        !Object.hasOwn(value, 'excerpt') || !('excerpt' in value) || typeof value.excerpt !== 'string' ||
        value.excerpt.length > 1600 || !value.excerpt.trim()) return null;
    return value.excerpt;
  } catch { return null; }
}
