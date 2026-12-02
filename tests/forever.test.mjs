import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createForeverMoment } from '../src/forever.js';

const tick = (moment, seconds) => { for (let i = 0; i < seconds * 60; i++) moment.update(1 / 60); };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const resources = group => {
  const values = new Set();
  group.traverse(object => { if (object.geometry) values.add(object.geometry); if (object.material) values.add(object.material); });
  return [...values];
};

test('the surprise stays dormant until enter and repeats without adding resources or timers', () => {
  const originalTimeout = globalThis.setTimeout;
  globalThis.setTimeout = () => { throw new Error('The moment must be driven by its host update loop.'); };
  try {
    const scene = new THREE.Scene(), moment = createForeverMoment({ scene, anchor: new THREE.Vector3(1, 2, 3), reducedMotion: false });
    const originalResources = resources(moment.group);
    assert.equal(moment.active, false); assert.equal(moment.group.visible, false); tick(moment, 12);
    assert.equal(moment.group.visible, false); assert.equal(moment.group.children.length, 5);
    for (let visit = 0; visit < 4; visit++) {
      assert.equal(moment.enter(), true); assert.equal(moment.enter(), false);
      tick(moment, 6); assert.equal(moment.progress, 1); assert.equal(moment.active, true);
      assert.deepEqual(resources(moment.group), originalResources);
      assert.equal(scene.children.length, 1);
      moment.exit(); tick(moment, 1); assert.equal(moment.active, false); assert.equal(moment.group.visible, false);
    }
    moment.enter(); moment.update(.2); moment.exit(); moment.exit({ immediate: true }); assert.equal(moment.group.visible, false);
    moment.dispose(); assert.equal(scene.children.length, 0);
  } finally { globalThis.setTimeout = originalTimeout; }
});

test('reduced motion displays the completed constellation immediately and remains completely still', () => {
  const moment = createForeverMoment({ scene: new THREE.Scene(), anchor: new THREE.Vector3(), reducedMotion: true });
  moment.enter(); assert.equal(moment.progress, 1);
  const points = moment.group.getObjectByName('forever-stardust');
  const positions = points.geometry.attributes.position.array.slice(), alphas = points.geometry.attributes.aAlpha.array.slice();
  assert.equal([...alphas].filter(value => value > 0).length, 10, 'only fixed constellation stars are shown');
  const opacity = moment.group.getObjectByName('forever-thread-1').material.opacity;
  tick(moment, 20);
  assert.deepEqual(points.geometry.attributes.position.array, positions); assert.deepEqual(points.geometry.attributes.aAlpha.array, alphas);
  assert.equal(moment.group.getObjectByName('forever-thread-1').material.opacity, opacity);
  moment.exit(); assert.equal(moment.group.visible, false); moment.dispose();
});

test('a system reduced-motion change settles the active scene and its listener is removed on disposal', () => {
  const originalMatchMedia = globalThis.matchMedia, listeners = new Set();
  globalThis.matchMedia = query => {
    assert.equal(query, '(prefers-reduced-motion: reduce)');
    return { matches: false, addEventListener(type, fn) { assert.equal(type, 'change'); listeners.add(fn); }, removeEventListener(type, fn) { listeners.delete(fn); } };
  };
  try {
    const moment = createForeverMoment({ scene: new THREE.Scene(), anchor: new THREE.Vector3() });
    moment.enter(); tick(moment, 1); assert.ok(moment.progress < 1);
    for (const listener of listeners) listener({ matches: true });
    assert.equal(moment.reducedMotion, true); assert.equal(moment.progress, 1);
    const points = moment.group.getObjectByName('forever-stardust'), before = points.geometry.attributes.position.array.slice();
    tick(moment, 2); assert.deepEqual(points.geometry.attributes.position.array, before);
    moment.dispose(); assert.equal(listeners.size, 0);
  } finally {
    if (originalMatchMedia === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = originalMatchMedia;
  }
});

test('anchor adjustment uses world coordinates and leaves camera and unrelated scene objects alone', () => {
  const scene = new THREE.Scene(); scene.position.set(3, -2, 1); scene.rotation.y = -.3;
  const source = new THREE.Object3D(); source.position.set(-1, 4, 2); scene.add(source); scene.updateMatrixWorld(true);
  const moment = createForeverMoment({ scene, anchor: source, yaw: .5, reducedMotion: true }); moment.enter(); scene.updateMatrixWorld(true);
  close(moment.group.getWorldPosition(new THREE.Vector3()).distanceTo(source.getWorldPosition(new THREE.Vector3())), 0);
  const expectedRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), .5);
  close(moment.group.getWorldQuaternion(new THREE.Quaternion()).angleTo(expectedRotation), 0);
  const anchor = new THREE.Vector3(8, 1, -4); moment.setAnchor(anchor, -.2); scene.updateMatrixWorld(true);
  close(moment.group.getWorldPosition(new THREE.Vector3()).distanceTo(anchor), 0);
  moment.exit({ immediate: true }); moment.enter({ anchor: new THREE.Vector3(0, 3, 5), yaw: .2 }); scene.updateMatrixWorld(true);
  close(moment.group.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 3, 5)), 0);
  moment.dispose(); assert.deepEqual(scene.children, [source]);
});

test('the seated constellation occupies a restrained part of the view and has no fog, shadow or hit targets', () => {
  const scene = new THREE.Scene(), seat = { pos: new THREE.Vector3(2.84, 8.88, 5.83), yaw: .12, pitch: .1 };
  const anchor = seat.pos.clone().add(new THREE.Vector3(.12, .24, -1.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), seat.yaw));
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, .05, 100); camera.position.copy(seat.pos); camera.rotation.set(seat.pitch, seat.yaw, 0, 'YXZ'); camera.updateMatrixWorld(true);
  const originalCamera = camera.matrixWorld.clone(), moment = createForeverMoment({ scene, anchor, yaw: seat.yaw, reducedMotion: true }); moment.enter(); scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  moment.group.traverse(object => {
    assert.equal(object.castShadow, false); assert.equal(object.receiveShadow, false);
    if (object.material) { assert.equal(object.material.fog, false); assert.equal(object.material.depthWrite, false); }
    if (!object.name.startsWith('forever-thread-')) return;
    const positions = object.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) bounds.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld).project(camera));
  });
  const size = bounds.getSize(new THREE.Vector3()); assert.ok(size.x < .72 && size.y < 1.10);
  assert.ok(bounds.min.x > -.7 && bounds.max.x < .7 && bounds.min.y > -.75 && bounds.max.y < .75);
  assert.deepEqual(camera.matrixWorld, originalCamera);
  const ray = new THREE.Raycaster(camera.position, anchor.clone().sub(camera.position).normalize());
  assert.deepEqual(ray.intersectObject(moment.group, true), []);
  moment.dispose();
});

test('dispose releases each owned GPU resource exactly once and prevents resurrection', () => {
  const scene = new THREE.Scene(), moment = createForeverMoment({ scene, anchor: new THREE.Vector3(), reducedMotion: false });
  const owned = resources(moment.group), counts = new Map(owned.map(resource => [resource, 0]));
  for (const resource of owned) resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1));
  moment.enter(); tick(moment, .5); moment.dispose(); moment.dispose(); moment.update(1); assert.equal(moment.enter(), false);
  assert.equal(moment.group.visible, false); assert.equal(moment.group.children.length, 0); assert.equal(scene.children.length, 0);
  for (const count of counts.values()) assert.equal(count, 1);
});

test('the actual letter translates while hidden and visible without revealing or rebuilding it', async t => {
  // Read the shipped markup and styles: an accidental data-notr or missing
  // hiding rule must fail here, rather than pass against a duplicate fixture.
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'https://gift.example/#tw' });
  const names = ['window', 'document', 'location', 'history', 'localStorage'];
  const previous = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === 'window' ? dom.window : dom.window[name] });
  t.after(() => {
    dom.window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  // This module instance owns its own language, DOM cache and subscribers.
  const { initLang, setLang } = await import('../src/i18n.js?forever-letter-integration');
  initLang();
  const letter = document.getElementById('forever');
  const copy = letter.querySelector('.letter-copy');
  const children = [...letter.childNodes], copyNodes = [...copy.childNodes];
  const isHidden = () => {
    assert.equal(letter.getAttribute('aria-hidden'), 'true');
    assert.equal(dom.window.getComputedStyle(letter).visibility, 'hidden');
    assert.equal(letter.classList.contains('show'), false);
  };
  const verifyTW = () => {
    assert.equal(letter.querySelector('.letter-greeting').textContent, '聖誕節快樂');
    assert.equal(letter.querySelector('.letter-overline span').textContent, '給依依的一封星光信');
    assert.equal(copy.textContent, '宇宙很大，我最喜歡的風景，是妳坐在我身旁。');
    assert.equal(letter.querySelector('.letter-sign').textContent, '聖誕快樂，我的依依。');
  };
  const verifyCN = () => {
    assert.equal(letter.querySelector('.letter-greeting').textContent, '圣诞节快乐');
    assert.equal(letter.querySelector('.letter-overline span').textContent, '给依依的一封星光信');
    assert.equal(copy.textContent, '宇宙很大，我最喜欢的风景，是你坐在我身旁。');
    assert.equal(letter.querySelector('.letter-sign').textContent, '圣诞快乐，我的依依。');
  };
  isHidden(); verifyTW();
  assert.equal(letter.querySelectorAll('a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]').length, 0);
  setLang('zh-CN'); isHidden(); verifyCN();
  setLang('zh-TW'); isHidden(); verifyTW();

  // The host owns the reveal; changing language must preserve that state and
  // the nodes whose CSS animations may already be playing.
  letter.classList.add('show'); letter.setAttribute('aria-hidden', 'false');
  setLang('zh-CN'); verifyCN();
  setLang('zh-TW'); verifyTW();
  assert.equal(letter.getAttribute('aria-hidden'), 'false');
  assert.equal(dom.window.getComputedStyle(letter).visibility, 'visible');
  assert.equal(letter.classList.contains('show'), true);
  assert.deepEqual([...letter.childNodes], children);
  assert.deepEqual([...copy.childNodes], copyNodes);
  assert.equal(copy.querySelectorAll('br').length, 2);
  assert.deepEqual([...letter.querySelectorAll('[lang="en"]')].map(node => node.textContent), ['forever', 'OUR LITTLE CHRISTMAS UNIVERSE']);
});
