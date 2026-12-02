import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectGLB } from '../src/model-assets.js';
import { inspectManifestModels } from './model-assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function report(name, info) {
  console.log(`${name}: ${(info.bytes / 1048576).toFixed(2)} MiB · ${info.triangles.toLocaleString()} triangles · ${info.meshes} meshes · ${info.materials} materials · ${info.textures} textures`);
  if (info.bytes > 20 * 1048576 || info.triangles > 200000 || info.materials > 16 || info.textures > 8) {
    console.warn('  Large asset: reduce mesh/material/texture counts in the authoring tool, then check it in the actual game.');
  }
  if (info.animations) console.warn('  Animation clips are present; the gift uses the exported static pose.');
}

export async function checkModels(files = []) {
  let failed = false;
  if (files.length) {
    for (const name of files) {
      try { report(name, inspectGLB(await readFile(resolve(name)))); }
      catch (error) { console.error(`${name}: ${error.message}`); failed = true; }
    }
  } else {
    const manifest = JSON.parse(await readFile(resolve(root, 'public/assets.json'), 'utf8'));
    const { valid, errors } = await inspectManifestModels(manifest, resolve(root, 'public'));
    for (const item of valid) report(`Gift ${item.key} (${item.path})`, item.info);
    for (const item of errors) { console.error(`Gift ${item.key}: ${item.message}`); failed = true; }
    if (!valid.length && !errors.length) console.log('No external GLB models declared. All gifts use the existing procedural plush models.');
  }
  console.log('Checks cover GLB structure, embedded resources and bundled-loader compatibility. Visual quality, rigging and GPU performance still require a browser preview. No geometry was modified.');
  return !failed;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkModels(process.argv.slice(2)).then(ok => { if (!ok) process.exitCode = 1; }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
