import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { handleCoopRequest } from './coop-api.js';
import { MemoryStore } from './stores.js';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4',
};

// This local QA server shares the production HTTP handler. Its MemoryStore is
// intentionally process-local; restarting it clears rooms. It is not hosting.
export function createLocalServer({ directory = resolve(project, 'dist'), store = new MemoryStore() } = {}) {
  return createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url || '/', `http://${incoming.headers.host || 'localhost'}`);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        const chunks = []; let length = 0;
        for await (const chunk of incoming) {
          length += chunk.length;
          if (length > 65536) {
            outgoing.writeHead(413, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            outgoing.end('{"error":{"code":"payload_too_large","message":"Request body exceeds 64 KB."}}'); return;
          }
          chunks.push(chunk);
        }
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
          if (value != null) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
        }
        const method = incoming.method || 'GET';
        const body = method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks);
        const request = new Request(url, { method, headers, body });
        const response = await handleCoopRequest(request, { store, crypto: webcrypto });
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer())); return;
      }
      if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
        outgoing.writeHead(405, { Allow: 'GET, HEAD' }); outgoing.end(); return;
      }
      let pathname;
      try { pathname = decodeURIComponent(url.pathname); }
      catch { outgoing.writeHead(400); outgoing.end('Bad request'); return; }
      if (pathname.split('/').some(part => part.startsWith('.')) || pathname.startsWith('/server/')) {
        outgoing.writeHead(404); outgoing.end('Not found'); return;
      }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const root = await realpath(directory);
      const file = await realpath(resolve(root, `.${pathname}`));
      const rel = relative(root, file);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !(await stat(file)).isFile()) {
        outgoing.writeHead(404); outgoing.end('Not found'); return;
      }
      const bytes = await readFile(file);
      outgoing.writeHead(200, {
        'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': bytes.length, 'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      outgoing.end(incoming.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      const missing = error?.code === 'ENOENT' || error?.code === 'ENOTDIR';
      if (!outgoing.headersSent) outgoing.writeHead(missing ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      outgoing.end(missing ? 'Not found' : 'Local server error');
      if (!missing) console.error(error);
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (flag, fallback) => { const i = args.indexOf(flag); return i < 0 ? fallback : args[i + 1]; };
  const port = Number(value('--port', process.env.PORT || 4201));
  const host = value('--host', '0.0.0.0');
  if (!Number.isInteger(port) || port < 0 || port > 65535 || !host) throw new Error('Invalid --port or --host');
  const server = createLocalServer();
  server.listen(port, host, () => console.log(`Local co-op QA: http://localhost:${server.address().port} (temporary in-memory rooms; not a hosted deployment)`));
  const stop = () => { server.close(); server.closeAllConnections(); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
}
