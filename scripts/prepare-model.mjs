import { lstat, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { compressTexture, dedup, listTextureSlots, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { inspectGLB } from '../src/model-assets.js';

const USAGE = 'Usage: npm run prepare:model -- input.glb output.glb [targetTriangles=40000]';

/** Prepare a self-contained GLB without adding runtime geometry decoders.
 * Always writes a new file. Eye, mouth, texture and silhouette quality still
 * require reviewing the result beside its source in the actual scene.
 */
export async function prepareModel(input, output, targetTriangles = 40000) {
  if (!input || !output) throw new Error(USAGE);
  if (!Number.isSafeInteger(targetTriangles) || targetTriangles < 1) {
    throw new Error('targetTriangles must be a positive safe integer.');
  }
  const inputPath = resolve(input), outputPath = resolve(output);
  if (inputPath === outputPath) throw new Error('Input and output must be different files; the source is never overwritten.');
  if (!/\.glb$/i.test(inputPath) || !/\.glb$/i.test(outputPath)) throw new Error('Both paths must have a .glb extension.');
  try {
    await lstat(outputPath);
    throw new Error('Output already exists. Choose a new filename; existing files are never overwritten.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const source = await readFile(inputPath);
  // Reject external resources and unsupported decoder extensions before IO,
  // so preparation never silently fetches a resource or drops a dependency.
  const before = inspectGLB(source);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const document = await io.readBinary(source);
  await document.transform(dedup(), prune(), weld());
  // Pruning can remove unused meshes. Base the ratio on the remaining asset,
  // not on discarded geometry that would make simplification too aggressive.
  let currentTriangles = 0;
  for (const mesh of document.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    const count = (primitive.getIndices() ?? primitive.getAttribute('POSITION')).getCount();
    if (primitive.getMode() === 4) currentTriangles += Math.floor(count / 3);
    else if ([5, 6].includes(primitive.getMode())) currentTriangles += Math.max(0, count - 2);
  }
  if (currentTriangles > targetTriangles) {
    await document.transform(simplify({
      simplifier: MeshoptSimplifier,
      ratio: targetTriangles / currentTriangles,
      error: .001,
    }));
  }

  for (const texture of document.getRoot().listTextures()) {
    // A texture may serve multiple slots. If any is a normal slot (including
    // clearcoatNormalTexture), never send it through lossy WebP first.
    const isNormal = listTextureSlots(texture).some(slot => /normal/i.test(slot));
    await compressTexture(texture, {
      encoder: sharp,
      targetFormat: isNormal ? 'png' : 'webp',
      resize: [1024, 1024],
      ...(isNormal ? {} : { quality: 88, effort: 60 }),
    });
  }
  // compressTexture is the per-image helper; unlike textureCompress it does
  // not maintain document-level image format extensions itself.
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension.extensionName === 'EXT_texture_avif' || extension.extensionName === 'EXT_texture_webp') extension.dispose();
  }
  if (document.getRoot().listTextures().some(texture => texture.getMimeType() === 'image/webp')) {
    document.createExtension(EXTTextureWebP).setRequired(true);
  }
  await document.transform(dedup(), prune());
  const binary = await io.writeBinary(document);
  const after = inspectGLB(binary);
  // Exclusive creation also protects against aliases, symlinks and a file
  // appearing after the earlier check. No --force mode is intentionally offered.
  await writeFile(outputPath, binary, { flag: 'wx' });
  return {
    input: inputPath, output: outputPath, targetTriangles, before, after,
    textureFormats: document.getRoot().listTextures().map(texture => ({
      name: texture.getName(), format: texture.getMimeType(), size: texture.getSize(),
    })),
  };
}

export function reportPreparation(result, log = console.log) {
  const describe = info => `${(info.bytes / 1000000).toFixed(2)} MB · ${info.triangles.toLocaleString('en-US')} triangles · ${info.textures} textures · ${info.meshes} meshes`;
  log(`Before: ${describe(result.before)}`);
  log(`After:  ${describe(result.after)}`);
  log(`Saved: ${result.output}`);
  log(`Targets: ${result.targetTriangles.toLocaleString('en-US')} triangles and 2–3 MB; these are targets, not quality guarantees.`);
  log('Conservative error limit: 0.001. It may stop above the triangle target. Textures fit within 1024 px; normal maps use lossless PNG.');
  log('Validated embedded resources and bundled-loader compatibility; no Draco, Meshopt or KTX2 runtime decoder is required.');
  log('Compare eyes, mouth, silhouette and materials with the source in the model studio and cabin before replacing a gift.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) console.log(USAGE);
  else if (args.length < 2 || args.length > 3 || args.some(arg => arg.startsWith('--'))) {
    console.error(USAGE); process.exitCode = 1;
  } else {
    prepareModel(args[0], args[1], args[2] === undefined ? 40000 : Number(args[2]))
      .then(reportPreparation)
      .catch(error => { console.error(`Model preparation failed: ${error.message}`); process.exitCode = 1; });
  }
}
