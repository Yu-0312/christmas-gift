import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildLuxuryMemoryTree } from '../src/luxury-memory-tree.js';
import { interactives } from '../src/util.js';

const photos = [
  { src: '/memories/a.jpg', width: 1062, height: 1410 },
  { src: '/memories/b.jpg', width: 578, height: 904 },
  { src: '/memories/c.jpg', width: 1060, height: 1402 },
  { src: '/memories/d.jpg', width: 1374, height: 1386 },
  { src: '/memories/e.jpg', width: 1158, height: 1360 },
];
const textureFor = photo => new THREE.Texture({ width: photo.width, height: photo.height });
function fixture(t, options = {}) {
  const instance = buildLuxuryMemoryTree({ photos, loadTexture: url => textureFor(photos.find(photo => photo.src === url)), ...options });
  t.after(() => instance.dispose()); return instance;
}
function finiteTree(root) {
  root.updateMatrixWorld(true); let drawObjects = 0, instances = 0;
  root.traverse(object => {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite), `${object.name}: finite matrix`);
    if (!object.geometry) return;
    drawObjects++;
    for (const attribute of Object.values(object.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite), `${object.name}: finite attributes`);
    if (object.geometry.index) assert.ok(object.geometry.index.array.every(i => i >= 0 && i < object.geometry.attributes.position.count));
    assert.equal(object.castShadow, false, 'animated tree never requires stale baked shadows to update');
    if (object.isInstancedMesh) {
      assert.ok(object.instanceMatrix.array.every(Number.isFinite)); instances += object.count;
      object.computeBoundingBox();
    }
  });
  assert.ok(drawObjects < 65, `tree uses ${drawObjects} draw objects rather than thousands of particle meshes`);
  assert.ok(instances >= 800 && instances <= 1200);
  return new THREE.Box3().setFromObject(root, true);
}

test('the assembled and expanded jewellery tree fits the rooftop envelope with finite instanced geometry', async t => {
  const tree = fixture(t); await tree.ready;
  let bounds = finiteTree(tree.group);
  assert.ok(bounds.min.y >= -.01 && bounds.max.y <= 2.9, `height ${bounds.min.y}–${bounds.max.y}`);
  assert.ok(bounds.min.x >= -1.01 && bounds.max.x <= 1.01 && bounds.min.z >= -1.01 && bounds.max.z <= 1.01, `tree footprint ${JSON.stringify(bounds)}`);
  tree.setExpanded(true);
  for (let i = 0; i < 70; i++) tree.update(i / 60, 1 / 60, new THREE.Vector3(-2, 1.66, 0));
  bounds = finiteTree(tree.group);
  assert.ok(bounds.min.x >= -1.5 && bounds.max.x <= 1.5 && bounds.min.z >= -1.01 && bounds.max.z <= 1.01, `scatter footprint ${JSON.stringify(bounds)}`);
  assert.ok(bounds.min.y >= -.01 && bounds.max.y <= 2.9, 'scatter retains dome clearance');
  tree.setExpanded(false);
  for (let i = 0; i < 70; i++) tree.update(2 + i / 60, 1 / 60);
  assert.ok(finiteTree(tree.group).max.y <= 2.9);
});

test('five intact photo textures map to their own reachable priority targets, including after movement', async t => {
  const resolved = [], clicked = [], changes = [];
  const tree = fixture(t, {
    resolveAsset: path => { resolved.push(path); return 'embedded:' + path; },
    loadTexture: url => textureFor(photos.find(photo => 'embedded:' + photo.src === url)),
    onPhoto: index => clicked.push(index), onModeChange: value => changes.push(value),
  });
  await tree.ready; assert.deepEqual(resolved, photos.map(photo => photo.src));
  assert.equal(tree.photoFrames.length, 5);
  tree.group.position.set(6.9, 7.66, 4.5); tree.update(0, .016, new THREE.Vector3(4.5, 9.32, 4.5));
  tree.group.updateMatrixWorld(true);
  for (const [index, frame] of tree.photoFrames.entries()) {
    assert.equal(frame.userData.loaded, true); assert.equal(frame.userData.photoIndex, index);
    assert.equal(frame.userData.photoSource, photos[index].src);
    const image = frame.getObjectByName('memory-photo-image');
    assert.ok(Math.abs(image.scale.x / image.scale.y - photos[index].width / photos[index].height) < 1e-12, 'full source aspect ratio is retained');
    assert.equal(image.material.map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(image.material.toneMapped, false, 'photo colours are not changed by room exposure');
    assert.equal(frame.userData.interact.priority, 3); assert.equal(frame.userData.interact.reach, 3.5);
    const center = image.getWorldPosition(new THREE.Vector3());
    const outward = new THREE.Vector3(0, 0, 1).applyQuaternion(frame.getWorldQuaternion(new THREE.Quaternion()));
    const ray = new THREE.Raycaster(center.clone().addScaledVector(outward, .5), outward.negate(), 0, 1);
    const hits = ray.intersectObject(frame, true); assert.ok(hits.length > 0, 'rendered photo is actually ray-pickable');
    let target = hits[0].object; while (target && !target.userData.interact) target = target.parent;
    assert.equal(target, frame); target.userData.interact.onClick();
  }
  assert.deepEqual(clicked, [0, 1, 2, 3, 4]);
  const hit = tree.group.getObjectByName('memory-tree-hit');
  assert.ok(interactives.includes(hit)); assert.match(hit.userData.interact.labelFn(), /綻開/);
  hit.userData.interact.onClick(); assert.equal(tree.expanded, true);
  assert.match(hit.userData.interact.labelFn(), /回到/); tree.setExpanded(true);
  tree.toggle(); assert.deepEqual(changes, [true, false], 'callbacks report actual state changes only');
});

test('reduced motion stays still while supporting explicit expand/collapse and clean resource disposal', async t => {
  const before = new Set(interactives), tree = fixture(t, { reducedMotion: true }); await tree.ready;
  const mesh = tree.group.getObjectByName('memory-tree-gold-jewels');
  const initial = mesh.instanceMatrix.array.slice();
  tree.update(40, .1); assert.deepEqual(mesh.instanceMatrix.array, initial);
  tree.setExpanded(true); assert.notDeepEqual(mesh.instanceMatrix.array, initial);
  const expanded = mesh.instanceMatrix.array.slice(); tree.update(90, .1);
  assert.deepEqual(mesh.instanceMatrix.array, expanded);
  tree.setExpanded(false); assert.deepEqual(mesh.instanceMatrix.array, initial);
  const disposalCounts = new Map();
  const registerResource = value => {
    if (!value || disposalCounts.has(value)) return;
    disposalCounts.set(value, 0); value.addEventListener('dispose', () => disposalCounts.set(value, disposalCounts.get(value) + 1));
  };
  tree.group.traverse(object => {
    // THREE.Sprite shares a built-in geometry across unrelated sprites.
    if (!object.isSprite) registerResource(object.geometry);
    for (const material of [object.material].flat().filter(Boolean)) { registerResource(material); registerResource(material.map); }
  });
  const parent = new THREE.Group(); parent.add(tree.group); tree.dispose(); tree.dispose();
  assert.equal(tree.group.parent, null);
  assert.ok([...disposalCounts.values()].every(count => count === 1), 'owned GPU resources are disposed exactly once');
  assert.deepEqual(new Set(interactives), before, 'disposed tree removes only its own interaction registrations');
});

test('unavailable images keep a decorative frame and late image loads are disposed after teardown', async t => {
  const failed = fixture(t, { loadTexture: () => Promise.reject(new Error('offline missing image')) }); await failed.ready;
  assert.ok(failed.photoFrames.every(frame => frame.userData.loadFailed && !frame.userData.loaded));
  assert.ok(finiteTree(failed.group).max.y <= 2.9);
  let complete;
  const delayed = fixture(t, { photos: photos.slice(0, 1), loadTexture: () => new Promise(resolve => { complete = resolve; }) });
  await Promise.resolve(); delayed.dispose();
  const texture = textureFor(photos[0]); let disposed = 0; texture.addEventListener('dispose', () => disposed++);
  complete(texture); await delayed.ready;
  assert.equal(disposed, 1); assert.equal(delayed.photoFrames[0].userData.loaded, false);
});
