import { readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { inspectGLB, modelSpec } from '../src/model-assets.js';

/** Resolve only public/models files; never follow a manifest or symlink outside public. */
export async function readPublicModel(entry, publicDir) {
  const spec = modelSpec(entry);
  if (/^[a-z][a-z\d+.-]*:|^\/\//i.test(spec.url) || spec.url.includes('\\')) throw new Error('Use a local models/*.glb path; remote URLs cannot be packaged offline.');
  const pathname = decodeURIComponent(spec.url.split(/[?#]/, 1)[0]).replace(/^(?:\.\/|\/)+/, '');
  if (!pathname.startsWith('models/') || extname(pathname).toLowerCase() !== '.glb') throw new Error('Model files must be .glb files inside public/models/.');
  const publicRoot = await realpath(publicDir), file = await realpath(resolve(publicRoot, pathname));
  const local = relative(publicRoot, file);
  if (isAbsolute(local) || local === '..' || local.startsWith(`..${sep}`)) throw new Error('Model path leaves public/.');
  const bytes = await readFile(file), info = inspectGLB(bytes);
  return { spec, file, path: local.split(sep).join('/'), bytes, info };
}

export async function inspectManifestModels(manifest, publicDir) {
  const entries = manifest.models ?? {}, valid = [], errors = [];
  if (typeof entries !== 'object' || entries === null || Array.isArray(entries)) {
    return { valid, errors: [{ key: 'models', message: 'models must be an object keyed by gift index 0–5.' }] };
  }
  for (const [key, entry] of Object.entries(entries)) {
    try {
      if (!/^[0-5]$/.test(key)) throw new Error('Gift model index must be 0–5.');
      valid.push({ key, entry, ...await readPublicModel(entry, publicDir) });
    } catch (error) { errors.push({ key, message: error.message }); }
  }
  return { valid, errors };
}

/** Invalid declarations are explicit warnings and retain the procedural gift. */
export async function embedManifestModels(manifest, publicDir, { warn = console.warn } = {}) {
  const report = await inspectManifestModels(manifest, publicDir), models = {};
  for (const { key, entry, spec, bytes } of report.valid) {
    const url = `data:model/gltf-binary;base64,${bytes.toString('base64')}`;
    models[key] = typeof entry === 'string' ? url : { url, height: spec.height, yaw: spec.yaw };
  }
  for (const { key, message } of report.errors) warn(`[models] Gift ${key}: ${message} Not embedded; keeping its procedural plush. Run node scripts/check-models.mjs before release.`);
  return { manifest: { ...manifest, models }, ...report };
}
