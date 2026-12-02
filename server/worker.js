import { handleCoopRequest } from './coop-api.js';
import { createD1Store } from './stores.js';

// Replaced at build time. Static bytes are embedded so Sites needs only the
// documented Worker entrypoint and DB binding, not an assumed ASSETS binding.
const assets = typeof __GIFT_SITE_ASSETS__ === 'undefined' ? {} : __GIFT_SITE_ASSETS__;
const decoded = new Map();

export function assetResponse(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url).pathname); }
  catch { return new Response('Bad request', { status: 400 }); }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
  if (!asset) return new Response('Not found', { status: 404 });
  const headers = new Headers({
    'Content-Type': asset.type,
    'Cache-Control': asset.cache,
    ETag: asset.etag,
    'X-Content-Type-Options': 'nosniff',
  });
  if (request.headers.get('If-None-Match')?.split(',').map(s => s.trim()).includes(asset.etag)) {
    return new Response(null, { status: 304, headers });
  }
  if (asset.encoding) headers.set('Content-Encoding', asset.encoding);
  headers.set('Content-Length', String(asset.length));
  if (request.method === 'HEAD') return new Response(null, { headers });
  let bytes = decoded.get(pathname);
  if (!bytes) {
    const binary = atob(asset.body);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    decoded.set(pathname, bytes);
  }
  // Bytes were compressed during the build. Cloudflare must not gzip them a
  // second time (its Response constructor defaults to automatic encoding).
  return new Response(bytes, { headers, encodeBody: 'manual' });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api' || path.startsWith('/api/')) {
      if (!env?.DB) return Response.json({ error: { code: 'service_unavailable', message: 'Room service is temporarily unavailable.' } }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
      return handleCoopRequest(request, { store: createD1Store(env.DB) });
    }
    return assetResponse(request);
  },
};
