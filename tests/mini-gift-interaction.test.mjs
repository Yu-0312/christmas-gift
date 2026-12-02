import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildCabin, animated, drawers } from '../src/cabin.js';
import { interactives, colliders } from '../src/util.js';
import { Player, STAND, CROUCH } from '../src/player.js';

// Exercise the real application's picker without booting a WebGL renderer.
// Keeping its source here, rather than a second picker implementation, also
// catches changes to visibility, priority, and reach in the main input flow.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const pickerSource = main.match(/function pickAt\(ndc\) \{[\s\S]*?\n  \}/)?.[0];
const visibilitySource = main.match(/function isShown\(o\) \{[^\n]+/)?.[0];
assert.ok(pickerSource && visibilitySource, 'main input picker is available for geometry integration tests');

function fixture(t) {
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  const lists = [interactives, colliders, animated, drawers], previousLists = lists.map(list => list.slice());
  lists.forEach(list => { list.length = 0; });
  const noop = () => {}, context = new Proxy({}, { get(object, key) {
    if (key in object) return object[key];
    if (key === 'measureText') return () => ({ width: 100 });
    if (['createLinearGradient', 'createRadialGradient'].includes(key)) return () => ({ addColorStop: noop });
    return noop;
  } });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  globalThis.window = {};
  const scene = new THREE.Scene(), bursts = [];
  const fx = new Proxy({ stardust(position, color, count) { bursts.push({ position: position.clone(), color, count }); } }, { get: (object, key) => object[key] ?? noop });
  buildCabin(scene, fx);
  const mini = interactives.find(object => object.userData.interact.label?.includes('迷你礼盒'));
  const drawer = drawers[2], front = interactives.find(object => object.userData.interact.drawer === drawer);
  assert.ok(mini && drawer && front, 'real cabin contains its bottom-drawer gift and handle');
  const camera = new THREE.PerspectiveCamera(58, 1, .01, 100);
  const pickAt = new Function('THREE', 'camera', 'interactives', `const ray = new THREE.Raycaster(); ray.far = 12; ${pickerSource}\n${visibilitySource}\nreturn pickAt;`)(THREE, camera, interactives);
  let time = 0;
  function step(frames = 1, dt = 1 / 60) {
    for (let i = 0; i < frames; i++) { time += dt; for (const entry of animated) entry.fn(time, dt); }
    scene.updateMatrixWorld(true);
  }
  function pickFrom(x, eye, target = new THREE.Box3().setFromObject(mini).getCenter(new THREE.Vector3())) {
    const player = Object.assign(Object.create(Player.prototype), { pos: new THREE.Vector3(x, 0, .33), vel: new THREE.Vector3(), level: 0 });
    player.collide();
    assert.ok(player.pos.distanceTo(new THREE.Vector3(x, 0, .33)) < 1e-9, 'test visitor stands in a legal position');
    camera.position.set(player.pos.x, eye, player.pos.z); camera.lookAt(target); camera.updateMatrixWorld(true);
    return pickAt(new THREE.Vector2());
  }
  t.after(() => {
    const geometries = new Set(), materials = new Set();
    scene.traverse(object => { if (object.geometry) geometries.add(object.geometry); for (const material of [object.material].flat()) if (material) materials.add(material); });
    for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose();
    lists.forEach((list, index) => list.splice(0, list.length, ...previousLists[index]));
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  });
  step(1, 0);
  return { scene, mini, drawer, front, bursts, step, pickFrom };
}

test('closed and partly opened drawers cannot reveal or raycast the mini gift through the cabinet', t => {
  const f = fixture(t);
  for (const opening of [0, .2, .399]) {
    f.drawer.open = f.drawer.target = opening; f.drawer.vel = 0; f.step(1, 0);
    assert.equal(f.mini.visible, false);
    for (const x of [2, 2.4, 2.68]) for (const eye of [STAND, CROUCH]) {
      assert.notEqual(f.pickFrom(x, eye)?.obj, f.mini, `gift must not be selected at opening ${opening}, x ${x}, eye ${eye}`);
    }
    f.mini.userData.interact.onClick();
    assert.equal(f.bursts.length, 0, 'callback also guards against stale picks');
  }
  f.drawer.open = f.drawer.target = 0; f.step(1, 0);
  const frontTarget = f.front.getWorldPosition(new THREE.Vector3());
  assert.equal(f.pickFrom(2, CROUCH, frontTarget)?.obj, f.front, 'the drawer itself remains clickable');
});

test('the original drawer interaction reveals a gift selectable while standing or crouching', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t);
  f.front.userData.interact.onClick(); f.step(180);
  assert.ok(Math.abs(f.drawer.open - .42) < .001); assert.equal(f.mini.visible, true);
  for (const x of [2, 2.4, 2.68]) for (const eye of [STAND, CROUCH]) {
    assert.equal(f.pickFrom(x, eye)?.obj, f.mini, `open gift is reachable at x ${x}, eye ${eye}`);
  }
  assert.equal(f.mini.children.length, 3, 'the original box and crossed ribbon geometry are retained');
  const selection = f.pickFrom(2.4, STAND);
  selection.obj.userData.interact.onClick(selection.hit);
  assert.equal(f.bursts.length, 1); assert.equal(f.bursts[0].count, 220);
  assert.equal(f.mini.visible, false); assert.equal(f.mini.userData.used, true);
  f.mini.userData.interact.onClick(); assert.equal(f.bursts.length, 1, 'one opening cannot trigger twice');
});

test('six-second restoration respects closing and reopening the actual drawer', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t);
  f.front.userData.interact.onClick(); f.step(180);
  f.mini.userData.interact.onClick();
  t.mock.timers.tick(5999); assert.equal(f.mini.visible, false); assert.equal(f.mini.userData.used, true);
  f.front.userData.interact.onClick(); f.step(180);
  assert.ok(Math.abs(f.drawer.open) < .001);
  t.mock.timers.tick(1);
  assert.equal(f.mini.userData.used, false); assert.deepEqual(f.mini.scale.toArray(), [1, 1, 1]);
  assert.equal(f.mini.visible, false, 'a timer cannot reveal the box through a closed cabinet');
  assert.notEqual(f.pickFrom(2.68, STAND)?.obj, f.mini);
  f.mini.userData.interact.onClick(); assert.equal(f.bursts.length, 1);
  f.front.userData.interact.onClick(); f.step(180);
  const selection = f.pickFrom(2.4, CROUCH); assert.equal(selection?.obj, f.mini);
  selection.obj.userData.interact.onClick(selection.hit); assert.equal(f.bursts.length, 2);
  t.mock.timers.tick(6000);
  assert.equal(f.mini.visible, true, 'an open tray still restores the original repeatable surprise');
  assert.equal(f.pickFrom(2.4, STAND)?.obj, f.mini);
  f.front.userData.interact.onClick(); f.step(180); assert.equal(f.mini.visible, false);
});
