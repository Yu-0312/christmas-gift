import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { createClassicToy, knitTreeAndPenguin } from '../src/classic-toys.js';
import { GIFT_DEFS } from '../src/gifts.js';
import { srand } from '../src/util.js';

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const models = [];
before(() => {
  globalThis.document = { createElement() {
    const styles = new Set(), context = new Proxy({}, {
      get: (object, key) => object[key] ?? (() => {}),
      set(object, key, value) { if (key === 'fillStyle') styles.add(value); object[key] = value; return true; },
    });
    return { styles, getContext: () => context };
  } };
  for (const definition of GIFT_DEFS.filter(d => d.toy !== 'splat')) {
    const toy = {}, root = createClassicToy(definition.toy, toy, definition.v);
    models.push({ definition, toy, root });
  }
});
after(() => {
  const resources = new Set();
  for (const { root } of models) root.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    for (const material of [object.material].flat().filter(Boolean)) {
      resources.add(material); if (material.map) resources.add(material.map);
    }
  });
  for (const resource of resources) resource.dispose();
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
  else delete globalThis.document;
});

test('every classic gift has finite, gift-sized render geometry and a movable head', () => {
  for (const { definition, toy, root } of models) {
    let triangles = 0;
    root.traverse(object => {
      if (!object.isMesh) return;
      const geometry = object.geometry, count = geometry.attributes.position.count;
      for (const attribute of Object.values(geometry.attributes)) {
        assert.ok(attribute.array.every(Number.isFinite), `${definition.name}: finite vertex attributes`);
      }
      if (geometry.index) assert.ok(geometry.index.array.every(index => index >= 0 && index < count), `${definition.name}: valid vertex indices`);
      triangles += (geometry.index?.count ?? count) / 3;
    });
    // Bound accidental detail explosions while allowing changes to the design.
    assert.ok(triangles > 0 && triangles < 60000, `${definition.name}: per-gift mesh budget`);
    const bounds = new THREE.Box3().setFromObject(root, true), size = bounds.getSize(new THREE.Vector3());
    assert.ok(size.x > .1 && size.x < .65 && size.y > .35 && size.y < .85 && size.z > .1 && size.z < .5, `${definition.name}: fits a handheld gift`);
    assert.ok(bounds.min.y >= -.03, `${definition.name}: feet remain near the gift origin`);
    assert.equal(toy.head.parent, root, `${definition.name}: animation owns a head pivot`);
    assert.ok(toy.head.children.length > 0 && toy.head.position.y > .2);
    root.updateMatrixWorld(true);
    const body = root.children.filter(child => child !== toy.head);
    const bodyMatrices = body.map(child => child.matrixWorld.clone());
    const originalHead = toy.head.matrixWorld.clone();
    for (const tilt of [-.12, .12]) {
      toy.head.rotation.z = tilt; root.updateMatrixWorld(true);
      assert.ok(!toy.head.matrixWorld.equals(originalHead), `${definition.name}: head responds to animation`);
      body.forEach((child, index) => assert.ok(child.matrixWorld.equals(bodyMatrices[index]), `${definition.name}: head motion preserves body placement`));
      root.traverse(object => assert.ok(object.matrixWorld.elements.every(Number.isFinite)));
    }
    toy.head.rotation.z = 0; root.updateMatrixWorld(true);
  }
});

function palette(root) {
  const values = new Set();
  root.traverse(object => {
    for (const material of [object.material].flat().filter(Boolean)) {
      if (material.color) values.add(material.color.getHexString());
      if (material.map) values.add([...material.map.image.styles].sort().join('|'));
    }
  });
  return [...values].sort();
}

test('the second colourway changes each classic toy without changing its physical size', () => {
  for (const kind of new Set(models.map(model => model.definition.toy))) {
    const pair = models.filter(model => model.definition.toy === kind);
    assert.equal(pair.length, 2, `${kind}: both gift colourways are covered`);
    assert.notDeepEqual(palette(pair[0].root), palette(pair[1].root), `${kind}: colourway is visibly distinct`);
    const boxes = pair.map(model => new THREE.Box3().setFromObject(model.root, true));
    assert.ok(boxes[0].equals(boxes[1]), `${kind}: colourway keeps gift sizing consistent`);
    if (kind === 'snowman' || kind === 'bear') {
      const fabrics = pair.map(model => { let result; model.root.traverse(object => { if (object.material?.map) result = object.material.map; }); return result; });
      assert.ok(fabrics.every(Boolean));
      assert.notEqual(fabrics[0], fabrics[1], `${kind}: cached knit textures retain their colourway`);
    }
  }
});

function measureSplats(variant) {
  const geometryHash = createHash('sha256'), colourHash = createHash('sha256');
  const geometry = new Float64Array(11), colour = new Float64Array(3);
  const geometryBytes = Buffer.from(geometry.buffer), colourBytes = Buffer.from(colour.buffer);
  const bounds = new THREE.Box3(); let count = 0;
  srand(9090);
  knitTreeAndPenguin({ pushSplat(center, scales, rotation, opacity, color) {
    count++;
    geometry.set([...center.toArray(), ...scales.toArray(), ...rotation.toArray(), opacity]);
    colour.set([color.r, color.g, color.b]);
    assert.ok(geometry.every(Number.isFinite) && colour.every(Number.isFinite), 'finite Gaussian attributes');
    assert.ok(scales.x > 0 && scales.y > 0 && scales.z > 0 && Math.max(scales.x, scales.y, scales.z) < .02, 'positive fibre-sized Gaussian');
    assert.ok(Math.abs(rotation.length() - 1) < 1e-6, 'unit Gaussian quaternion');
    assert.ok(opacity > 0 && opacity <= 1 && colour.every(value => value >= 0 && value <= 1.1));
    // Three standard deviations includes the visible fibre edge, not just centers.
    bounds.expandByPoint(center.clone().addScaledVector(scales, -3));
    bounds.expandByPoint(center.clone().addScaledVector(scales, 3));
    geometryHash.update(geometryBytes); colourHash.update(colourBytes);
  } }, variant);
  return { count, bounds, geometry: geometryHash.digest('hex'), colour: colourHash.digest('hex') };
}

test('both tree-and-penguin splats fit a gift, stay finite and preserve colourway geometry', () => {
  const pair = GIFT_DEFS.filter(definition => definition.toy === 'splat').map(definition => measureSplats(definition.v));
  assert.equal(pair.length, 2);
  for (const sample of pair) {
    assert.ok(sample.count > 0 && sample.count <= 100000, 'per-gift Gaussian budget');
    assert.ok(new THREE.Box3(new THREE.Vector3(-.4, -.03, -.3), new THREE.Vector3(.4, .8, .3)).containsBox(sample.bounds), 'complete tree, star and penguin fit the display envelope');
  }
  assert.equal(pair[0].count, pair[1].count);
  assert.equal(pair[0].geometry, pair[1].geometry, 'colourway changes preserve the full Gaussian arrangement');
  assert.notEqual(pair[0].colour, pair[1].colour, 'green-hat penguin has distinct Gaussian colours');
});
