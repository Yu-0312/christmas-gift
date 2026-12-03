import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { inspectManifestModels } from './model-assets.mjs';
import { inspectFinaleAudio } from './finale-audio.mjs';
import { inspectMusicBoxAudio } from './music-box-assets.mjs';
import { checkTreePhotoPackaging } from './tree-photo-assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const offlineFiles = ['開始遊玩.html', '角色工作室.html'];
const earthFiles = ['day', 'night', 'bump_roughness_clouds'].map(name => `textures/earth/earth_${name}_4096.jpg`);
const fontFile = 'fonts/GreatVibes-Regular.ttf';
const targetResource = /(?:^|\/)(?:textures\/earth(?:\/|$)|fonts\/GreatVibes[^/]*|audio(?:\/|$)|photos(?:\/|$))/i;
const escapeRE = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const withoutComments = html => html.replace(/<!--[\s\S]*?-->/g, '');
const attributes = tag => new Map([...tag.matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
  .map(match => [match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '']));
const scripts = html => [...html.matchAll(/<script\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/script\s*>/gi)];
const tags = html => [...html.matchAll(/<(script|link|img|source|video|audio|iframe|object)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)];
const cssURLs = css => [...css.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)/gi)].map(m => m[1] ?? m[2] ?? m[3]);
const localURL = value => value && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value);

// Static packaging checks only. This does not run WebGL or browser interactions.
export function checkOfflineHtml(name, source) {
  const html = withoutComments(source), blocks = scripts(html);
  assert(blocks.some(([, , code]) => code.trim()), `${name}: missing inline JavaScript`);
  for (const [, attrs, code] of blocks) {
    const a = attributes(attrs);
    assert(!a.has('src'), `${name}: script src must be inlined`);
    const type = a.get('type') ?? '';
    if (!type || /^(?:text|application)\/javascript$/i.test(type)) new Script(code, { filename: name });
  }
  const markup = html.replace(/<script\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/script\s*>/gi, '');
  for (const [, kind, attrs] of tags(markup)) {
    const a = attributes(attrs);
    assert(!(kind.toLowerCase() === 'link' && /(?:^|\s)modulepreload(?:\s|$)/i.test(a.get('rel') ?? '')), `${name}: modulepreload must be inlined`);
    for (const key of ['src', 'href', 'poster', 'data', 'srcset']) {
      const value = a.get(key) ?? '';
      assert(!targetResource.test(value), `${name}: unresolved ${key} resource: ${value}`);
    }
  }
  for (const value of cssURLs(markup)) assert(!targetResource.test(value), `${name}: unresolved CSS resource: ${value}`);

  for (const [, , code] of blocks) {
    // Match URL consumers, not arbitrary quoted strings: embedded asset-map
    // keys and the array of keys passed through the resolver are intentional.
    const consumer = /(?:\b(?:fetch|import)\s*\(|\bnew\s+(?:URL|Request|Audio)\s*\(|\.\s*(?:load|loadAsync|setPath|setResourcePath)\s*\(|\.\s*(?:src|href)\s*=)\s*(["'`])([^"'`\r\n]*)\1/g;
    for (const [, , value] of code.matchAll(consumer)) assert(!targetResource.test(value), `${name}: unresolved JavaScript URL: ${value}`);
    for (const value of cssURLs(code)) assert(!targetResource.test(value), `${name}: unresolved JavaScript CSS URL: ${value}`);
    for (const [, quote, key] of code.matchAll(/(["'`])((?:\.\/)?textures\/earth\/[^"'`]+)\1/g)) {
      const embedded = new RegExp(`(["'\x60])${escapeRE(key.replace(/^\.\//, ''))}\\1\\s*:\\s*(["'\x60])data:image/jpeg;base64,[A-Za-z0-9+/=]+\\2`);
      assert(embedded.test(code), `${name}: Earth lookup key has no embedded data: ${key}`);
    }
  }
}

export async function checkFinaleAudioPackaging(manifest, publicDir, gameHtml) {
  const audio = await inspectFinaleAudio(manifest, publicDir);
  if (!audio) return;
  const expected = `data:${audio.mime};base64,${audio.bytes.toString('base64')}`;
  assert(gameHtml.includes(expected), `開始遊玩.html: missing or altered embedded ${audio.path}`);
}

export async function checkMusicBoxAudioPackaging(manifest, publicDir, gameHtml) {
  const playlist = await inspectMusicBoxAudio(manifest, publicDir);
  if (!playlist) return;
  for (const audio of playlist.tracks) {
    const expected = `data:${audio.mime};base64,${audio.bytes.toString('base64')}`;
    assert(gameHtml.includes(expected), `開始遊玩.html: missing or altered embedded musicBox.tracks[${audio.index}] ${audio.path}`);
  }
}

async function file(path) {
  assert((await stat(path)).isFile(), `Missing release file: ${relative(root, path)}`);
  const bytes = await readFile(path);
  assert(bytes.length, `Empty release file: ${relative(root, path)}`);
  return bytes;
}

async function verifyLocalReference(base, value) {
  if (!localURL(value)) return;
  const pathname = decodeURIComponent(value.split(/[?#]/, 1)[0]);
  const dist = resolve(root, 'dist');
  const path = pathname.startsWith('/') ? resolve(dist, `.${pathname}`) : resolve(dirname(base), pathname);
  assert(path.startsWith(`${dist}${sep}`), `Reference escapes dist: ${value}`);
  await file(path);
}

async function verifyDist() {
  for (const name of ['index.html', 'model-studio.html']) {
    const path = resolve(root, 'dist', name), html = withoutComments((await file(path)).toString());
    assert(scripts(html).some(([, attrs]) => attributes(attrs).has('src')), `dist/${name}: missing application entry`);
    for (const [, kind, attrs] of tags(html)) {
      const a = attributes(attrs), key = kind.toLowerCase() === 'link' ? 'href' : 'src';
      if (a.has(key)) await verifyLocalReference(path, a.get(key));
    }
    for (const value of cssURLs(html)) await verifyLocalReference(path, value);
  }
  async function publicFiles(dir, prefix = '') {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const name = `${prefix}${entry.name}`;
      if (entry.isDirectory()) await publicFiles(resolve(dir, entry.name), `${name}/`);
      else assert((await file(resolve(root, 'dist', name))).equals(await file(resolve(dir, entry.name))), `dist/${name}: public asset differs`);
    }
  }
  await publicFiles(resolve(root, 'public'));
  const assets = resolve(root, 'dist/assets'), entries = await readdir(assets);
  assert(entries.some(name => name.endsWith('.js')), 'dist/assets: missing JavaScript bundles');
  for (const name of entries.filter(name => /\.(?:js|css)$/.test(name))) {
    const path = resolve(assets, name), text = (await file(path)).toString();
    if (name.endsWith('.css')) for (const value of cssURLs(text)) await verifyLocalReference(path, value);
    else for (const [, value] of text.matchAll(/(?:\b(?:import|export)\s*(?:[\w$*{},\s]*?\bfrom\s*)?|\bimport\s*\()\s*["'](\.[^"']+)["']/g)) await verifyLocalReference(path, value);
  }
}

async function main() {
  for (const name of ['README.md', 'README.zh-CN.md', '先讀我.txt', '先读我.txt']) await file(resolve(root, name));
  for (const name of offlineFiles) checkOfflineHtml(name, (await file(resolve(root, name))).toString());
  const game = (await file(resolve(root, offlineFiles[0]))).toString();
  // Check exact public bytes as well as URL syntax; a truncated data URI is not
  // a complete offline release even if every script has been inlined.
  for (const name of earthFiles) {
    const expected = `data:image/jpeg;base64,${(await file(resolve(root, 'public', name))).toString('base64')}`;
    assert(game.includes(expected), `${offlineFiles[0]}: missing or altered embedded ${name}`);
  }
  assert(game.includes(`data:font/ttf;base64,${(await file(resolve(root, 'public', fontFile))).toString('base64')}`), `${offlineFiles[0]}: missing or altered embedded font`);
  const manifest=JSON.parse(await readFile(resolve(root,'public/assets.json'),'utf8'));
  await checkFinaleAudioPackaging(manifest, resolve(root, 'public'), game);
  await checkMusicBoxAudioPackaging(manifest, resolve(root, 'public'), game);
  await checkTreePhotoPackaging(resolve(root, 'public'), game);
  const models=await inspectManifestModels(manifest,resolve(root,'public'));
  assert(models.errors.length===0,`Declared model assets are not portable: ${models.errors.map(x=>x.key+': '+x.message).join('; ')}`);
  for(const {bytes,path} of models.valid)for(const name of offlineFiles){
    assert((await file(resolve(root,name))).toString().includes(`data:model/gltf-binary;base64,${bytes.toString('base64')}`),`${name}: missing embedded ${path}`);
  }
  await verifyDist();
  console.log('Release packaging checks passed: 2 offline HTML files and complete dist. No browser test was run.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`Release check failed: ${error.message}`); process.exitCode = 1; });
}
