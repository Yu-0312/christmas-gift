import { build } from 'vite';
import { readFile, writeFile, readdir, mkdir, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const config = JSON.parse(await readFile(resolve(root, '.openai/hosting.json'), 'utf8'));
if (!config.project_id || config.d1 !== 'DB' || config.static != null) {
  throw new Error('Sites co-op build requires project_id, d1="DB", and no static configuration');
}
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
const assets = {};
async function collect(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const entry of entries) {
    // Never embed a preceding build's Worker, hosting metadata, source maps,
    // dotfiles or symlinks. Re-running this build cannot recursively grow it.
    if (entry.name.startsWith('.') || entry.name.endsWith('.map') || (!prefix && entry.name === 'server')) continue;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { await collect(join(directory, entry.name), relative); continue; }
    if (!entry.isFile()) throw new Error(`Unsupported static asset: ${relative}`);
    const bytes = await readFile(join(directory, entry.name));
    const compressed = gzipSync(bytes, { level: 9 });
    const useGzip = compressed.length + 32 < bytes.length;
    const body = useGzip ? compressed : bytes;
    const hashedAsset = /^assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[^/]+$/.test(relative);
    assets[`/${relative}`] = {
      type: types[extname(relative).toLowerCase()] || 'application/octet-stream',
      cache: relative.endsWith('.html') ? 'no-cache' : hashedAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      etag: `"${createHash('sha256').update(bytes).digest('hex').slice(0, 24)}"`,
      encoding: useGzip ? 'gzip' : null,
      length: body.length,
      body: body.toString('base64'),
    };
  }
}
await collect(dist);
if (!assets['/index.html'] || !assets['/model-studio.html']) throw new Error('Build the Vite game before the Sites Worker');
const result = await build({
  configFile: false, root, publicDir: false, logLevel: 'warn',
  define: { __GIFT_SITE_ASSETS__: JSON.stringify(assets) },
  build: {
    target: 'es2022', write: false, minify: true,
    lib: { entry: resolve(root, 'server/worker.js'), formats: ['es'], fileName: () => 'index.js' },
  },
});
const outputs = (Array.isArray(result) ? result : [result]).flatMap(item => item.output);
const chunks = outputs.filter(item => item.type === 'chunk');
if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length) {
  throw new Error('Expected a self-contained Sites Worker ES module');
}
await mkdir(resolve(dist, 'server'), { recursive: true });
await mkdir(resolve(dist, '.openai'), { recursive: true });
await writeFile(resolve(dist, 'server/index.js'), chunks[0].code);
await writeFile(resolve(dist, '.openai/hosting.json'), `${JSON.stringify(config, null, 2)}\n`);
await rm(resolve(dist, '.openai/drizzle'), { recursive: true, force: true });
await cp(resolve(root, 'drizzle'), resolve(dist, '.openai/drizzle'), { recursive: true });
console.log(`Sites Worker: ${Object.keys(assets).length} embedded assets; ${(Buffer.byteLength(chunks[0].code) / 1048576).toFixed(2)} MiB. No deployment was performed.`);
