import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildRosePlanet } from '../src/roseplanet.js';
import { PlanetWalker, isWalkable } from '../src/planet-walk.js';

// Only canvas painting is stubbed. These checks raycast the actual assembled
// and material-batched scene, including its tilted/scaled world transform.
function buildFixture() {
  const previousDocument = globalThis.document;
  const noop = () => {};
  const context = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop: noop });
      if (key === 'measureText') return () => ({ width: 100 });
      return noop;
    },
  });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  try {
    const scene = new THREE.Scene();
    const planet = buildRosePlanet(scene);
    const walker = new PlanetWalker({ camera: new THREE.PerspectiveCamera(), navigation: planet.navigation });
    walker.enter();
    scene.updateMatrixWorld(true);
    return { scene, planet, walker };
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

const { scene, planet, walker } = buildFixture();
const shown = object => {
  for (let node = object; node; node = node.parent) if (!node.visible) return false;
  return true;
};

function aimAtCan(x, z, { requireReach = true } = {}) {
  planet.resetQuest();
  const nav = planet.navigation;
  assert.ok(isWalkable(nav, x, z), 'regression position must be walkable');
  walker.position.set(x, nav.topY(x, z), z);
  scene.updateMatrixWorld(true);
  const target = planet.questTargets.can.getWorldPosition(new THREE.Vector3());
  const inReach = walker.canReach(target, 1.2);
  if (requireReach) assert.ok(inReach, 'the can must be close enough to interact');
  const origin = walker.getPose().position;
  const ray = new THREE.Raycaster(origin, target.clone().sub(origin).normalize(), 0, 2.4 * planet.scale);
  const targets = [planet.ground, ...Object.values(planet.questTargets), planet.prince, planet.returnBeacon];
  const hits = objects => ray.intersectObjects(objects.filter(shown), true).filter(hit => shown(hit.object));
  return { inReach, targetHits: hits(targets), sceneHits: hits([...planet.occluders, ...targets]) };
}

test('planet occluders are existing opaque rendered surfaces, without interaction proxies', () => {
  assert.ok(planet.occluders.length > 0);
  assert.equal(new Set(planet.occluders).size, planet.occluders.length);
  for (const mesh of planet.occluders) {
    assert.ok(mesh.isMesh);
    assert.ok(shown(mesh));
    assert.equal(mesh.material.visible, true);
    assert.equal(mesh.material.transparent, false);
    assert.equal(mesh.material.opacity, 1);
    let ancestor = mesh;
    while (ancestor && ancestor !== planet.root) {
      assert.equal(ancestor.userData.questKey, undefined);
      assert.equal(ancestor.userData.returnBeacon, undefined);
      ancestor = ancestor.parent;
    }
    assert.equal(ancestor, planet.root, 'occlusion must use the actual rendered scene');
  }
  assert.ok(planet.occluders.some(mesh => mesh.isInstancedMesh), 'physical perimeter rocks are included');
  assert.ok(planet.occluders.every(mesh => !mesh.isInstancedMesh || mesh.geometry.type === 'DodecahedronGeometry'), 'grass, flowers, moss patches and clouds do not block interaction');
});

test('the actual shed wall hides the outside can when approached from behind the building', () => {
  const { inReach, targetHits, sceneHits } = aimAtCan(3.2, -.8, { requireReach: false });
  assert.equal(inReach, false, 'the visitor must walk around to the front');
  assert.equal(targetHits[0]?.object, planet.questTargets.can, 'without scenery this ray incorrectly selects the can');
  assert.ok(planet.occluders.includes(sceneHits[0]?.object), 'the visible shed surface must be the first hit');
  assert.ok([0xb2834b, 0x67452e].includes(sceneHits[0].object.material.color.getHex()), 'the obstruction is the wooden shed wall or frame');
  assert.ok(sceneHits[0].distance < targetHits[0].distance);
});

test('the complete can is above the lawn and does not intersect the actual wooden shed geometry', () => {
  planet.resetQuest(); scene.updateMatrixWorld(true);
  const can = planet.root.getObjectByName('watering-can');
  const inverseCan = new THREE.Matrix4().copy(can.matrixWorld).invert();
  const inverseRoot = new THREE.Matrix4().copy(planet.root.matrixWorld).invert();
  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  let clearance = Infinity;
  can.traverse(mesh => {
    if (!mesh.isMesh) return;
    const toCan = new THREE.Matrix4().multiplyMatrices(inverseCan, mesh.matrixWorld);
    const toRoot = new THREE.Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld);
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      bounds.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(toCan));
      point.fromBufferAttribute(positions, i).applyMatrix4(toRoot);
      clearance = Math.min(clearance, point.y - planet.navigation.topY(point.x, point.z));
    }
  });
  assert.ok(clearance > .07, 'the metal body, spout and handle must clear the lawn and its grass');
  const triangle = new THREE.Triangle(); let intersections = 0;
  for (const mesh of planet.occluders) {
    if (![0xb2834b, 0x67452e].includes(mesh.material.color?.getHex())) continue;
    const transform = new THREE.Matrix4().multiplyMatrices(inverseCan, mesh.matrixWorld);
    const positions = mesh.geometry.attributes.position, indices = mesh.geometry.index;
    for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
      for (const [offset, vertex] of [[0, triangle.a], [1, triangle.b], [2, triangle.c]]) {
        vertex.fromBufferAttribute(positions, indices ? indices.getX(i + offset) : i + offset).applyMatrix4(transform);
      }
      if (bounds.intersectsTriangle(triangle)) intersections++;
    }
  }
  assert.equal(intersections, 0, 'no wooden wall or floor may pass through the can silhouette');
});

test('body, rim, spout and handle are unobstructed from three reachable approaches outside the doorway', () => {
  planet.resetQuest(); scene.updateMatrixWorld(true);
  const can = planet.root.getObjectByName('watering-can'), nav = planet.navigation;
  const features = { body: [0, .14, .13], rim: [0, .25, 0], spout: [.336, .303, 0], handle: [-.24, .17, 0], base: [0, .04, .13] };
  for (const [x, z] of [[3.5, 2.1], [2.7, 1.65], [4, 1.7]]) {
    const { sceneHits } = aimAtCan(x, z);
    assert.equal(sceneHits[0]?.object, planet.questTargets.can, `the can must be selectable from ${x},${z}`);
    walker.position.set(x, nav.topY(x, z), z);
    const origin = walker.getPose().position;
    for (const [name, position] of Object.entries(features)) {
      const target = can.localToWorld(new THREE.Vector3(...position));
      const ray = new THREE.Raycaster(origin, target.clone().sub(origin).normalize(), 0, origin.distanceTo(target) - .01);
      const obstructions = ray.intersectObjects([planet.ground, ...planet.occluders], true).filter(hit => shown(hit.object));
      assert.equal(obstructions.length, 0, `${name} must be visible from ${x},${z}`);
    }
  }
});

test('the unobstructed front of the shed still allows taking a nearby can', () => {
  const { targetHits, sceneHits } = aimAtCan(3.50, 1.70);
  assert.equal(targetHits[0]?.object, planet.questTargets.can);
  assert.equal(sceneHits[0]?.object, planet.questTargets.can, 'real surfaces must not create an invisible wall at the open front');
});

test('the carried can stays out of the world until watering, then disappears after the animation', () => {
  const can = planet.root.getObjectByName('watering-can');
  assert.ok(can);
  planet.resetQuest();
  const home = can.parent.position.clone();
  assert.equal(can.visible, true);
  for (const stage of ['fill-can', 'water-rose']) {
    planet.setQuestVisual(stage);
    assert.equal(can.visible, false, `${stage}: the can belongs in inventory`);
    assert.equal(planet.questTargets.can.visible, false, `${stage}: the collected proxy must not be selectable`);
    assert.deepEqual(can.parent.position, home, `${stage}: no can appears beside the rose early`);
  }
  planet.setQuestVisual('complete');
  assert.equal(can.visible, true);
  assert.equal(planet.questTargets.can.visible, false);
  assert.ok(can.parent.position.distanceTo(home) > 1);
  planet.update(3.2, 3.2);
  assert.equal(can.visible, false);
  planet.resetQuest();
  assert.equal(can.visible, true);
  assert.equal(planet.questTargets.can.visible, true);
  assert.deepEqual(can.parent.position, home);
});

test('the opened cloche rests beside the rose without burying its rim and closes along the same path',()=>{
  const cloche=planet.rose.getObjectByName('rose-cloche'),rim=planet.rose.getObjectByName('rose-cloche-rim');
  assert.ok(cloche&&rim);planet.setOpen(false);for(let i=0;i<600;i++)planet.update(i/60,1/60);
  assert.ok(cloche.position.length()<1e-6);assert.ok(cloche.quaternion.angleTo(new THREE.Quaternion())<1e-6);
  planet.setOpen(true);let highest=0;
  for(let i=0;i<600;i++){
    planet.update(i/60,1/60);highest=Math.max(highest,cloche.position.y);
    assert.ok(cloche.position.toArray().every(Number.isFinite));
    assert.ok(cloche.quaternion.toArray().every(Number.isFinite));
  }
  assert.ok(highest>1.2,'the bell lifts clear of the bloom before landing');
  assert.ok(cloche.position.x<-1,'the resting bell is beside the rose');
  scene.updateMatrixWorld(true);
  const transform=new THREE.Matrix4().copy(planet.root.matrixWorld).invert().multiply(rim.matrixWorld),point=new THREE.Vector3();
  let minGap=Infinity;
  const positions=rim.geometry.attributes.position;
  for(let i=0;i<positions.count;i++){
    point.fromBufferAttribute(positions,i).applyMatrix4(transform);
    const gap=point.y-planet.navigation.topY(point.x,point.z);
    assert.ok(gap>=-1e-5,'no side of the rendered brass rim may enter the lawn');minGap=Math.min(minGap,gap);
  }
  assert.ok(minGap<.008,'the resting rim must stay close to the lawn');
  planet.setOpen(false);for(let i=0;i<600;i++)planet.update(i/60,1/60);
  assert.ok(cloche.position.length()<1e-6);assert.ok(cloche.quaternion.angleTo(new THREE.Quaternion())<1e-6);
});
