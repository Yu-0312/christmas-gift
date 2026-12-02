import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { inspectGLB } from '../src/model-assets.js';
import { prepareModel, reportPreparation } from '../scripts/prepare-model.mjs';

// Real, dense curved geometry and embedded PNGs, built independently of the
// preparation code. No geometry, encoder, filesystem or parser is mocked.
async function denseFixture() {
  const doc = new Document(), buffer = doc.createBuffer(), positions = [], normals = [], uvs = [], indices = [];
  const divisions = 80;
  for (let y = 0; y <= divisions; y++) for (let x = 0; x <= divisions; x++) {
    const u = x / divisions, v = y / divisions, px = u * 2 - 1, py = v * 2 - 1;
    const dzdx = .08 * Math.PI * Math.cos(px * Math.PI) * Math.cos(py * Math.PI);
    const dzdy = -.08 * Math.PI * Math.sin(px * Math.PI) * Math.sin(py * Math.PI);
    const length = Math.hypot(dzdx, dzdy, 1);
    positions.push(px, py, .08 * Math.sin(px * Math.PI) * Math.cos(py * Math.PI));
    normals.push(-dzdx / length, -dzdy / length, 1 / length); uvs.push(u, v);
  }
  for (let y = 0; y < divisions; y++) for (let x = 0; x < divisions; x++) {
    const a = y * (divisions + 1) + x, b = a + 1, c = a + divisions + 1, d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const pixels = Buffer.from(Array.from({ length: 8 * 8 * 3 }, (_, i) => (i * 37) % 256));
  const colorPNG = await sharp(pixels, { raw: { width: 8, height: 8, channels: 3 } })
    .resize(2048, 1024, { kernel: 'nearest' }).png().toBuffer();
  const normalPixels = Buffer.from([127, 127, 255, 135, 128, 254, 127, 134, 254, 128, 128, 255]);
  const normalPNG = await sharp(normalPixels, { raw: { width: 2, height: 2, channels: 3 } }).png().toBuffer();
  const color = doc.createTexture('cloth').setImage(colorPNG).setMimeType('image/png');
  const normal = doc.createTexture('shared-normal').setImage(normalPNG).setMimeType('image/png');
  const material = doc.createMaterial('cloth').setBaseColorTexture(color).setNormalTexture(normal).setRoughnessFactor(.9);
  // Shared non-normal use must not cause this normal map to be lossy encoded.
  material.setOcclusionTexture(normal);
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uvs)))
    .setIndices(accessor('SCALAR', new Uint32Array(indices))).setMaterial(material);
  const node = doc.createNode('Authored placement').setMesh(doc.createMesh().addPrimitive(primitive)).setTranslation([.2, .4, -.1]);
  doc.createScene().addChild(node);
  return { bytes: await new NodeIO().writeBinary(doc), normalPixels };
}

test('preparation reduces dense geometry, preserves normal pixels and parses a portable textured GLB without overwriting files', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'gift-prepare-model-'));
  try {
    const input = join(temporary, 'source.glb'), output = join(temporary, 'prepared.glb');
    const fixture = await denseFixture(); await writeFile(input, fixture.bytes);
    const result = await prepareModel(input, output, 2000), bytes = await readFile(output);
    assert.equal(result.before.triangles, 12800);
    assert.ok(result.after.triangles > 0 && result.after.triangles < result.before.triangles / 2);
    assert.ok(result.after.bytes < result.before.bytes);
    assert.deepEqual(inspectGLB(bytes), result.after);
    assert.deepEqual(await readFile(input), Buffer.from(fixture.bytes));

    const parsed = await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(bytes);
    assert.deepEqual(parsed.getRoot().listNodes()[0].getTranslation(), [.2, .4, -.1]);
    const material = parsed.getRoot().listMaterials()[0], color = material.getBaseColorTexture(), normal = material.getNormalTexture();
    assert.equal(color.getMimeType(), 'image/webp');
    assert.equal(normal.getMimeType(), 'image/png');
    assert.equal(material.getOcclusionTexture(), normal);
    assert.deepEqual(await sharp(normal.getImage()).removeAlpha().raw().toBuffer(), fixture.normalPixels);
    const colorMeta = await sharp(color.getImage()).metadata();
    assert.equal(colorMeta.width, 1024); assert.equal(colorMeta.height, 512);
    assert.ok(parsed.getRoot().listExtensionsRequired().some(ext => ext.extensionName === 'EXT_texture_webp'));
    const messages = []; reportPreparation(result, message => messages.push(message));
    assert.match(messages.join('\n'), /targets, not quality guarantees/);

    await assert.rejects(prepareModel(input, output, 2000), /already exists/);
    await assert.rejects(prepareModel(input, input, 2000), /different files/);
    await assert.rejects(prepareModel(input, join(temporary, 'invalid.glb'), -1), /positive safe integer/);
    assert.deepEqual(await readFile(output), bytes);
    assert.deepEqual(await readFile(input), Buffer.from(fixture.bytes));
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
