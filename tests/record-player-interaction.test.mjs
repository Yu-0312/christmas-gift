import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildCabin, animated, drawers, recordState } from '../src/cabin.js';
import { interactives, colliders } from '../src/util.js';
import { Player, STAND, CROUCH } from '../src/player.js';
import { i18n, setLang } from '../src/i18n.js';

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const pickerSource = main.match(/function pickAt\(ndc\) \{[\s\S]*?\n  \}/)?.[0];
const visibilitySource = main.match(/function isShown\(o\) \{[^\n]+/)?.[0];
assert.ok(pickerSource && visibilitySource);
const titles = ['Mistletoe', 'All I Want For Christmas Is You', 'Santa Tell Me'];

function transport(extra = {}) {
  const listeners = new Set();
  const player = {
    state: { status: 'idle', index: 0, title: titles[0], total: titles.length, reason: null, position: 0 },
    toggles: 0, skips: 0,
    emit(patch) { this.state = { ...this.state, ...patch }; for (const fn of listeners) fn(this.state); },
    subscribe(fn) { listeners.add(fn); fn(this.state); return () => listeners.delete(fn); },
    toggle() {
      this.toggles++;
      this.emit({ status: ['playing', 'loading'].includes(this.state.status) ? 'paused' : 'loading', reason: null });
    },
    next() { this.skips++; const index = (this.state.index + 1) % this.state.total; this.emit({ status: 'loading', index, title: titles[index] ?? 'Last Christmas', reason: null }); },
    ...extra,
  };
  return Object.assign(player, { listeners });
}

function fixture(t) {
  const previous = new Map(['document', 'window'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const lists = [interactives, colliders, animated, drawers], previousLists = lists.map(list => list.slice());
  const previousRecord = { ...recordState }, previousLang = i18n.lang;
  lists.forEach(list => { list.length = 0; });
  const noop = () => {}, context = new Proxy({}, { get(object, key) {
    if (key in object) return object[key];
    if (key === 'measureText') return () => ({ width: 100 });
    if (['createLinearGradient', 'createRadialGradient'].includes(key)) return () => ({ addColorStop: noop });
    return noop;
  } });
  globalThis.document = {
    createElement: () => ({ getContext: () => context }), body: {}, documentElement: {},
    createTreeWalker: () => ({ nextNode: () => null }), querySelectorAll: () => [], querySelector: () => null,
  };
  globalThis.window = { dispatchEvent: noop, CustomEvent: class { constructor(type) { this.type = type; } } };
  const scene = new THREE.Scene(), toasts = [];
  const fx = new Proxy({ toast: text => toasts.push(text) }, { get: (object, key) => object[key] ?? noop });
  const cabin = buildCabin(scene, fx);
  const record = scene.getObjectByName('record-player'), next = scene.getObjectByName('record-next');
  const platter = scene.getObjectByName('record-platter'), lamp = scene.getObjectByName('record-status-lamp');
  assert.ok(record && next && platter && lamp && cabin.userData.recordPlayer);
  const camera = new THREE.PerspectiveCamera(58, 1, .01, 100);
  const pickAt = new Function('THREE', 'camera', 'interactives', `const ray = new THREE.Raycaster(); ray.far = 12; ${pickerSource}\n${visibilitySource}\nreturn pickAt;`)(THREE, camera, interactives);
  let time = 0;
  function step(frames = 1, dt = 1 / 60) {
    for (let i = 0; i < frames; i++) { time += dt; for (const entry of animated) entry.fn(time, dt); }
    scene.updateMatrixWorld(true);
  }
  function pick(target, eye) {
    const position = new THREE.Vector3(-1.05, 0, 2.72);
    const player = Object.assign(Object.create(Player.prototype), { pos: position.clone(), vel: new THREE.Vector3(), level: 0 });
    player.collide(); assert.ok(player.pos.distanceTo(position) < 1e-9, 'the visitor stands in the real cabin aisle');
    camera.position.copy(position); camera.position.y = eye;
    camera.lookAt(target); camera.updateMatrixWorld(true);
    return pickAt(new THREE.Vector2());
  }
  t.after(() => {
    cabin.userData.recordPlayer.dispose();
    const geometries = new Set(), materials = new Set(), textures = new Set();
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      for (const material of [object.material].flat()) if (material) {
        materials.add(material); for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    for (const item of [...geometries, ...materials, ...textures]) item.dispose();
    lists.forEach((list, index) => list.splice(0, list.length, ...previousLists[index]));
    Object.assign(recordState, previousRecord); i18n.lang = previousLang;
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  step(1, 0);
  return { scene, cabin, record, next, platter, lamp, toasts, step, pick,
    bind: player => cabin.userData.recordPlayer.bind(player), dispose: () => cabin.userData.recordPlayer.dispose() };
}

test('the real record player follows confirmed playback, natural track changes and failure without optimistic spinning', async t => {
  const f = fixture(t); setLang('zh-TW');
  await f.record.userData.interact.onClick(); assert.match(f.toasts.at(-1), /正在準備/); assert.equal(recordState.on, false);
  const player = transport(), before = f.toasts.length; assert.equal(f.bind(player), true);
  assert.equal(f.toasts.length, before, 'an initial subscription is silent');
  const spin = f.platter.rotation.y;
  await f.record.userData.interact.onClick(); f.step(30);
  assert.equal(player.toggles, 1); assert.equal(recordState.status, 'loading'); assert.equal(recordState.on, false);
  assert.equal(f.platter.rotation.y, spin); assert.match(f.toasts.at(-1), /正在載入 · Mistletoe/);
  player.emit({ status: 'playing' }); f.step(30);
  assert.equal(recordState.on, true); assert.notEqual(f.platter.rotation.y, spin);
  assert.equal(f.lamp.material.color.getHex(), 0xff9a3c); assert.match(f.record.userData.interact.labelFn(), /暫停 · Mistletoe/);
  player.emit({ index: 1, title: titles[1], position: 0 });
  assert.match(f.toasts.at(-1), /All I Want For Christmas Is You · 2\/3/);
  const announcements = f.toasts.length; player.emit({ position: 1 }); player.emit({ position: 2 });
  assert.equal(f.toasts.length, announcements, 'playhead updates do not spam the toast');
  player.emit({ status: 'error', error: 'private low-level failure' }); f.step(180);
  assert.equal(recordState.on, false); assert.ok(recordState.arm < .001);
  assert.match(f.toasts.at(-1), /重試/); assert.doesNotMatch(f.toasts.at(-1), /private low-level/);
  await f.record.userData.interact.onClick(); assert.equal(player.toggles, 2); assert.equal(player.state.index, 1);
  player.emit({ status: 'playing' }); player.emit({ status: 'paused', reason: 'finale' });
  assert.equal(recordState.on, false); assert.match(f.toasts.at(-1), /煙火的配樂/);
});

test('actual application raycasting selects the disc and physical next key while standing or crouching', async t => {
  const f = fixture(t), player = transport(); f.bind(player);
  for (const eye of [STAND, CROUCH]) {
    const nextPoint = f.next.getWorldPosition(new THREE.Vector3());
    assert.equal(f.pick(nextPoint, eye)?.obj, f.next, `next key remains distinct at eye height ${eye}`);
    const discPoint = f.platter.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .01, 0));
    assert.equal(f.pick(discPoint, eye)?.obj, f.record, `disc retains play/pause at eye height ${eye}`);
  }
  const picked = f.pick(f.next.getWorldPosition(new THREE.Vector3()), STAND);
  await picked.obj.userData.interact.onClick(picked.hit);
  assert.equal(player.skips, 1); assert.equal(player.toggles, 0); assert.equal(player.state.index, 1);
  assert.equal(recordState.on, false, 'a skip waits for the new track to start');
  player.emit({ status: 'playing' }); assert.equal(recordState.on, true);
  player.emit({ status: 'paused', index: 3, title: 'Last Christmas', total: 4 });
  assert.match(f.record.userData.interact.labelFn(), /4\/4/);
  await f.next.userData.interact.onClick();
  assert.equal(player.state.index, 0); assert.equal(player.state.status, 'loading', 'next starts playback even from pause');
});

test('record hints translate live and stale player notifications cannot survive rebinding or disposal', async t => {
  const f = fixture(t), first = transport(); f.bind(first);
  first.emit({ status: 'playing' }); setLang('zh-CN');
  assert.match(f.record.userData.interact.labelFn(), /暂停 · Mistletoe/); assert.match(f.next.userData.interact.labelFn(), /换曲并播放/);
  first.emit({ status: 'paused' }); assert.match(f.toasts.at(-1), /已暂停/);
  setLang('zh-TW'); assert.match(f.record.userData.interact.labelFn(), /繼續播放/); assert.match(f.next.userData.interact.labelFn(), /換曲並播放/);
  const stale = [...first.listeners][0];
  let reject;
  first.next = () => new Promise((resolve, no) => { reject = no; });
  const pending = f.next.userData.interact.onClick();
  const second = transport({ state: { status: 'playing', index: 2, title: titles[2], total: 3 } });
  assert.equal(f.bind(second), true); assert.equal(first.listeners.size, 0);
  stale({ status: 'error', title: 'obsolete' }); reject(new Error('old request')); await pending;
  assert.equal(recordState.title, titles[2]); assert.equal(recordState.on, true);
  const latest = [...second.listeners][0]; f.dispose(); f.dispose();
  assert.equal(second.listeners.size, 0); assert.equal(recordState.on, false);
  latest({ status: 'playing', title: 'disposed' }); await f.record.userData.interact.onClick();
  assert.equal(recordState.on, false); assert.equal(second.toggles, 0);
  assert.equal(f.bind(first), false);
});
