import { createServer as httpsServer } from 'node:https';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';

export async function localBrowserTls(backendPort) {
  const folder = await mkdtemp(join(tmpdir(), 'foxxi-test-tls-'));
  const keyPath = join(folder, 'key.pem'), certPath = join(folder, 'cert.pem');
  let key, cert;
  try {
    execFileSync(process.env.FOXXI_FIXTURE_OPENSSL || 'openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-noenc', '-keyout', keyPath, '-out', certPath,
      '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
    ], { stdio: 'ignore', timeout: 10000, env: { PATH: process.env.PATH } });
    [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
  } finally {
    await rm(keyPath, { force: true }); await rm(certPath, { force: true }); await rmdir(folder);
  }
  const routes = [], origins = [];
  const server = httpsServer({ key, cert }, async (req, res) => {
    const path = req.url ?? '';
    if (!/^\/learning-(?:link|play)\/[A-Za-z0-9_-]+(?:\/launch)?$/.test(path)) { res.writeHead(404).end(); return; }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16_384) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      if (req.method === 'POST') origins.push(req.headers.origin);
      const headers = {};
      for (const name of ['content-type', 'origin', 'accept']) if (req.headers[name]) headers[name] = req.headers[name];
      const response = await fetch('http://127.0.0.1:' + backendPort + path, {
        method: req.method, headers, ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}), redirect: 'manual',
      });
      routes.push([req.method, path, response.status]);
      const forwarded = Object.fromEntries(response.headers);
      delete forwarded['content-encoding']; delete forwarded['content-length'];
      res.writeHead(response.status, forwarded);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(503).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, origin: 'https://127.0.0.1:' + server.address().port, routes, origins };
}
