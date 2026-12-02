import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { inspectGLB, loadModelAsset, normalizeModelScene, resolveModelURL } from '../src/model-assets.js';
import { applyGiftModel } from '../src/gifts.js';
import { embedManifestModels, readPublicModel } from '../scripts/model-assets.mjs';

const fixture = await readFile(new URL('./fixtures/portable-pyramid.glb', import.meta.url));
const dataURL = bytes => `data:model/gltf-binary;base64,${bytes.toString('base64')}`;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

// Change only the JSON of the independently hand-authored GLB fixture.
function alteredFixture(change) {
  const length = fixture.readUInt32LE(12), json = JSON.parse(fixture.subarray(20, 20 + length));
  change(json);
  const encoded = Buffer.from(JSON.stringify(json)), padded = Buffer.alloc(Math.ceil(encoded.length / 4) * 4, 0x20); encoded.copy(padded);
  const tail = fixture.subarray(20 + length), result = Buffer.alloc(20 + padded.length + tail.length);
  fixture.copy(result, 0, 0, 20); result.writeUInt32LE(result.length, 8); result.writeUInt32LE(padded.length, 12);
  padded.copy(result, 20); tail.copy(result, 20 + padded.length); return result;
}

test('a real embedded GLB parses without network access, keeps authored transforms and fits to the floor', async () => {
  const info = inspectGLB(fixture); assert.equal(info.triangles, 6); assert.equal(info.vertices, 5);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Offline model must not fetch a URL.'); };
  try {
    const model = await loadModelAsset({ url: dataURL(fixture), height: .72, yaw: .47 });
    const bounds = new THREE.Box3().setFromObject(model, true), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
    close(size.y, .72); close(bounds.min.y, 0); close(center.x, 0); close(center.z, 0);
    assert.deepEqual(model.getObjectByName('AuthoredTransform').scale.toArray(), [2, 1.5, .5]);
    close(model.rotation.y, .47); assert.equal(model.userData.modelAsset.triangles, 6);
  } finally { globalThis.fetch = originalFetch; }
});

test('served GLBs use the Vite base path and report missing files instead of replacing the gift', async () => {
  const requests = [], originalFetch = globalThis.fetch, origin = 'https://fixture.invalid';
  // Replace transport only; the real GLTFLoader still parses the response bytes.
  globalThis.fetch = async url => {
    requests.push(url);
    return url === `${origin}/nested/gift/models/fixture.glb`
      ? new Response(fixture, { status: 200, headers: { 'content-type': 'model/gltf-binary' } })
      : new Response('missing', { status: 404 });
  };
  try {
    const options = { baseURL: '/nested/gift/', documentURL: `${origin}/another/page.html` };
    assert.equal(resolveModelURL('/models/fixture.glb', options), `${origin}/nested/gift/models/fixture.glb`);
    assert.equal(resolveModelURL('models/fixture.glb', { baseURL: './', documentURL: `${origin}/nested/gift/index.html` }), `${origin}/nested/gift/models/fixture.glb`);
    const model = await loadModelAsset('models/fixture.glb', options); close(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y, .5);
    await assert.rejects(loadModelAsset('models/missing.glb', options), /404/);
    assert.deepEqual(requests, [`${origin}/nested/gift/models/fixture.glb`, `${origin}/nested/gift/models/missing.glb`]);
  } finally { globalThis.fetch = originalFetch; }
});

test('offline packaging embeds exact model bytes and settings, and warns before dropping unavailable entries', async () => {
  const temporary = await mkdtemp(resolve(tmpdir(), 'gift-model-assets-')), publicDir = resolve(temporary, 'public'), warnings = [];
  try {
    await mkdir(resolve(publicDir, 'models'), { recursive: true }); await writeFile(resolve(publicDir, 'models/fixture.glb'), fixture);
    const original = { models: { 0: 'models/fixture.glb', 2: { url: '/models/fixture.glb', height: .81, yaw: 1.2 }, 3: 'models/missing.glb' } };
    const result = await embedManifestModels(original, publicDir, { warn: message => warnings.push(message) });
    assert.equal(result.manifest.models[0], dataURL(fixture));
    assert.deepEqual(result.manifest.models[2], { url: dataURL(fixture), height: .81, yaw: 1.2 });
    assert.equal(result.manifest.models[3], undefined); assert.equal(result.errors.length, 1);
    assert.match(warnings[0], /Gift 3.*Not embedded.*procedural/); assert.equal(original.models[0], 'models/fixture.glb');
    const model = await loadModelAsset(result.manifest.models[2]); close(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y, .81);
    await writeFile(resolve(temporary, 'outside.glb'), fixture); await symlink(resolve(temporary, 'outside.glb'), resolve(publicDir, 'models/link.glb'));
    await assert.rejects(readPublicModel('models/link.glb', publicDir), /leaves public/);
    await assert.rejects(readPublicModel('https://example.invalid/model.glb', publicDir), /cannot be packaged/);
  } finally { await rm(temporary, { recursive: true, force: true }); }
});

test('external textures, missing buffers, decoder dependencies and truncated models are rejected before parsing', () => {
  assert.throws(() => inspectGLB(fixture.subarray(0, fixture.length - 1)), /length/);
  assert.throws(() => inspectGLB(alteredFixture(json => { json.buffers[0].uri = 'mesh.bin'; })), /must be embedded/);
  assert.throws(() => inspectGLB(alteredFixture(json => { json.images = [{ uri: 'fur.png' }]; })), /must be embedded/);
  assert.throws(() => inspectGLB(alteredFixture(json => { json.bufferViews[0].byteLength = 9999; })), /exceeds its buffer/);
  assert.throws(() => inspectGLB(alteredFixture(json => { json.extensionsRequired = ['KHR_draco_mesh_compression']; })), /not bundled/);
  assert.throws(() => inspectGLB(alteredFixture(json => { json.meshes[0].primitives[0].extensions = { EXT_meshopt_compression: {} }; })), /external decoder/);
});

test('imported transparent surfaces do not write depth or shadows, and imported lights do not alter the room', () => {
  const scene = new THREE.Group(), opaque = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial());
  const glass = new THREE.Mesh(new THREE.SphereGeometry(.2), new THREE.MeshStandardMaterial({ transparent: true, opacity: .3 }));
  scene.add(opaque, glass, new THREE.PointLight(), new THREE.PerspectiveCamera());
  normalizeModelScene(scene);
  assert.equal(opaque.castShadow, true); assert.equal(opaque.receiveShadow, false);
  assert.equal(glass.castShadow, false); assert.equal(glass.receiveShadow, false); assert.equal(glass.material.depthWrite, false);
  assert.equal(scene.children.length, 2);
});

test('gift replacement is atomic: invalid GLBs retain the procedural model and valid GLBs replace it', async () => {
  const body = new THREE.Group(), placeholder = new THREE.Mesh(new THREE.BoxGeometry(.2, .5, .2), new THREE.MeshStandardMaterial());
  body.add(placeholder); let disposed = false; placeholder.geometry.addEventListener('dispose', () => { disposed = true; });
  const toy = { body, mesh: placeholder, name: 'Test gift', head: placeholder };
  const originalWarn = console.warn, warnings = []; console.warn = message => warnings.push(message);
  try {
    assert.equal(await applyGiftModel(dataURL(Buffer.from('not a GLB')), toy, placeholder), false);
    assert.equal(toy.modelStatus, 'fallback'); assert.equal(toy.mesh, placeholder); assert.equal(placeholder.parent, body); assert.equal(disposed, false);
    assert.match(warnings[0], /Using the procedural plush/);
    assert.equal(await applyGiftModel(dataURL(fixture), toy, placeholder), true);
    assert.equal(toy.modelStatus, 'imported'); assert.notEqual(toy.mesh, placeholder); assert.equal(placeholder.parent, null); assert.equal(disposed, true); assert.equal(toy.head, null);
  } finally { console.warn = originalWarn; }
});
