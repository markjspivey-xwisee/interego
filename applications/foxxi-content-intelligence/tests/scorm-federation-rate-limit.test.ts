import express from 'express';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { createScormFederationRateLimit } from '../src/scorm-federation.js';

it('shares the private federation request budget across manifest and ZIP routes', async () => {
  const app = express();
  const limiter = createScormFederationRateLimit(2);
  let handled = 0;
  app.get(['/manifest', '/scorm.zip'], limiter, (_req, res) => {
    handled++;
    res.sendStatus(200);
  });
  app.get('/unrelated', (_req, res) => { res.sendStatus(200); });
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
    const base = 'http://127.0.0.1:' + address.port;
    const request = async (path: string) => {
      const response = await fetch(base + path);
      await response.text();
      return response;
    };
    expect((await request('/manifest')).status).toBe(200);
    expect((await request('/scorm.zip')).status).toBe(200);
    const throttled = await request('/manifest');
    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(throttled.headers.get('Cache-Control')).toBe('private, no-store');
    expect(throttled.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(handled).toBe(2);
    expect((await request('/unrelated')).status).toBe(200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
