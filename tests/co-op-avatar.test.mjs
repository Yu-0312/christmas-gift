import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCoopAvatar, animateCoopAvatar, disposeCoopAvatar } from '../src/co-op-avatar.js';

const near = (a, b, epsilon = 1e-5) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
function resourcesOf(root) {
  const resources = new Set();
  root.traverse(o => {
    if (o.geometry) resources.add(o.geometry);
    if (o.material) {
      resources.add(o.material);
      for (const value of Object.values(o.material)) if (value?.isTexture) resources.add(value);
    }
  });
  return resources;
}

for (const style of ['boy', 'girl']) test(`${style} has the shared floor/eye contract and finite, bounded game geometry`, () => {
  const root = createCoopAvatar(style), rig = root.userData.rig;
  try {
    assert.equal(root.name, `coop-avatar-${style}`);
    assert.equal(rig.style, style);
    let meshes = 0, triangles = 0;
    root.traverse(o => {
      if (!o.isMesh) return;
      meshes++; triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
      for (const attr of Object.values(o.geometry.attributes)) for (const value of attr.array) assert.ok(Number.isFinite(value));
      assert.equal(o.receiveShadow, false, 'miniature cloth faces avoid coarse cabin self-shadow');
    });
    assert.ok(meshes <= 32 && triangles < 18000, `${meshes} meshes / ${triangles} triangles`);
    const bounds = new THREE.Box3().setFromObject(root);
    near(bounds.min.y, 0); near(bounds.max.y, 1.84);
    near(rig.head.getWorldPosition(new THREE.Vector3()).y, 1.66);
    assert.ok(bounds.getSize(new THREE.Vector3()).x < .62);
    for (const key of ['hips', 'torso', 'head', 'leftArm', 'rightArm', 'leftForearm', 'rightForearm', 'leftLeg', 'rightLeg', 'leftShin', 'rightShin', 'leftFoot', 'rightFoot']) {
      assert.ok(rig[key]?.isGroup, key);
      assert.ok(root.getObjectById(rig[key].id), `${key} remains in hierarchy`);
    }
    const embroidery = rig.head.children.find(o => o.isMesh && o.material.color.getHex() === 0x42302a);
    assert.ok(embroidery, 'eyes and eyebrows exist on the front of the head');
    for (const z of Array.from(embroidery.geometry.attributes.normal.array).filter((_, i) => i % 3 === 2)) assert.ok(z > .5);
  } finally { disposeCoopAvatar(root); }
});

test('walking, seated posture and waving preserve the network-owned root transform and soles', () => {
  const root = createCoopAvatar('girl'), rig = root.userData.rig;
  try {
    root.position.set(3, 5, -7); root.rotation.y = .63; root.scale.setScalar(.95); root.updateMatrix();
    const transform = root.matrix.clone();
    for (let frame = 0; frame < 720; frame++) {
      animateCoopAvatar(root, { time: frame / 60, speed: 2.2, wave: frame > 360 });
      root.updateMatrixWorld(true); assert.deepEqual(root.matrix.elements, transform.elements);
      root.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
    }
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1);
    for (let frame = 0; frame < 180; frame++) {
      animateCoopAvatar(root, { time: frame / 60, speed: 2.2 }); root.updateMatrixWorld(true);
      for (const foot of [rig.leftFoot, rig.rightFoot]) assert.ok(new THREE.Box3().setFromObject(foot).min.y > -1e-5, 'toes do not cut into the floor mid-stride');
    }
    animateCoopAvatar(root, { time: .2, speed: 2 });
    assert.ok(rig.leftLeg.rotation.x * rig.rightLeg.rotation.x < 0, 'legs alternate');
    assert.ok(rig.leftArm.rotation.x * rig.leftLeg.rotation.x < 0, 'arms counter-swing');
    animateCoopAvatar(root, { time: 0, speed: 3, seated: true }); root.updateMatrixWorld(true);
    near(new THREE.Box3().setFromObject(root).min.y, 0);
    near(rig.leftLeg.rotation.x, -Math.PI / 2); near(rig.leftShin.rotation.x, Math.PI / 2);
    // A slight seated torso lean places the eyes about 1.25 m above the floor.
    near(rig.head.getWorldPosition(new THREE.Vector3()).y, rig.seatedEyeHeight, .002);
    animateCoopAvatar(root, { time: 1, seated: true, wave: true });
    assert.ok(rig.rightArm.rotation.z > 1.9);
    animateCoopAvatar(root, { time: 0, speed: 0 });
    near(rig.hips.position.y, .93); near(rig.rightArm.rotation.z, .085); near(rig.leftLeg.rotation.x, 0);
    animateCoopAvatar(root, { time: Infinity, speed: NaN }); root.updateMatrixWorld(true);
    root.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  } finally { disposeCoopAvatar(root); }
});

test('dispose is idempotent, leaves external resources intact and cannot break another avatar', () => {
  const root = createCoopAvatar('boy'), other = createCoopAvatar('girl');
  const ours = resourcesOf(root), others = resourcesOf(other), counts = new Map();
  for (const resource of ours) { counts.set(resource, 0); resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1)); }
  let otherDisposals = 0; for (const resource of others) resource.addEventListener('dispose', () => otherDisposals++);
  const externalTexture = new THREE.Texture(), externalMaterial = new THREE.MeshBasicMaterial({ map: externalTexture }), externalGeometry = new THREE.BoxGeometry(.01, .01, .01);
  let externalDisposals = 0;
  for (const resource of [externalTexture, externalMaterial, externalGeometry]) resource.addEventListener('dispose', () => externalDisposals++);
  root.add(new THREE.Mesh(externalGeometry, externalMaterial)); const scene = new THREE.Group(); scene.add(root, other);
  try {
    disposeCoopAvatar(root); disposeCoopAvatar(root);
    assert.equal(root.parent, null); assert.equal(root.userData.rig.disposed, true);
    for (const count of counts.values()) assert.equal(count, 1, 'each owned resource disposed once');
    assert.equal(otherDisposals, 0); assert.equal(externalDisposals, 0);
    const pose = root.userData.rig.rightArm.rotation.clone(); animateCoopAvatar(root, { time: 3, wave: true });
    assert.deepEqual(root.userData.rig.rightArm.rotation.toArray(), pose.toArray());
    animateCoopAvatar(other, { time: 2, speed: 1 }); other.updateMatrixWorld(true);
    assert.ok(new THREE.Box3().setFromObject(other).max.y > 1.8);
    assert.equal(other.parent, scene);
  } finally {
    disposeCoopAvatar(other); externalGeometry.dispose(); externalMaterial.dispose(); externalTexture.dispose();
  }
});

test('unknown styles use boy and animation/disposal tolerate unrelated objects', () => {
  const root = createCoopAvatar('unsupported');
  assert.equal(root.userData.rig.style, 'boy'); disposeCoopAvatar(root);
  const foreign = new THREE.Group(); animateCoopAvatar(foreign, { time: 1 }); disposeCoopAvatar(foreign);
  animateCoopAvatar(null); disposeCoopAvatar(null);
});
