import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createCoopUI, resizeCoopPreview } from '../src/coop-ui.js';
import { applyCoopCanVisual, installCoop } from '../src/coop.js';
import { buildRosePlanet } from '../src/roseplanet.js';
import { PlanetWalker } from '../src/planet-walk.js';
import { setLang, tr, i18n } from '../src/i18n.js';
import { state } from '../src/util.js';

function browser(t) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="topbar"></div><button id="start">開始</button></body></html>', { url: 'https://gift.example/#tw' });
  const values = { window: dom.window, document: dom.window.document, location: dom.window.location, history: dom.window.history,
    localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage,
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, devicePixelRatio: 1 };
  const previous = new Map(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event('close')); };
  dom.window.document.cleanups = [];
  const lang = i18n.lang;
  t.after(() => {
    for (const dispose of dom.window.document.cleanups) dispose();
    i18n.lang = lang; dom.window.close();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  return dom.window.document;
}

function uiFixture(t) {
  const doc = browser(t), panels = [];
  const client = { active: false, online: false, session: null, async leave() { this.active = false; this.session = null; } };
  const ui = createCoopUI({ client, onPanel: value => panels.push(value), onWave() {} });
  doc.cleanups.push(() => ui.dispose());
  return { doc, client, ui, panels };
}

test('network solo/expiry does not unlock a still-open room dialog', t => {
  const { doc, ui, panels } = uiFixture(t);
  ui.open(); ui.open();
  assert.deepEqual(panels, [true], 'reopening cannot duplicate modal/animation ownership');
  ui.status('solo'); ui.status('expired');
  assert.equal(doc.getElementById('coop-dialog').open, true);
  assert.deepEqual(panels, [true], 'network state cannot release the movement lock');
  doc.querySelector('.coop-close').click();
  assert.deepEqual(panels, [true, false]);
});

test('reconnection clears stale outage text and language switches preserve personal names', t => {
  const { doc, ui, client } = uiFixture(t);
  client.active = true; client.online = true; client.session = { roomId: 'a'.repeat(20), selfId: 'self' };
  const name = '依依與輕鬆熊';
  doc.getElementById('coop-name').value = name;
  ui.update({ players: [{ id: 'self', style: 'boy' }, { id: 'peer', name, pose: { zone: 'roof' } }] });
  ui.status('reconnecting');
  assert.match(doc.getElementById('coop-message').textContent, /連線中斷/);
  ui.status('connected');
  assert.equal(doc.getElementById('coop-message').textContent, tr('已重新連線，可以繼續一起探索。'));
  setLang('zh-CN');
  assert.equal(doc.getElementById('coop-invite').placeholder, '粘贴对方的房间链接');
  assert.equal(doc.getElementById('coop-name').value, name);
  assert.equal(doc.querySelector('#coop-badge span').textContent, `${name} · ${tr('頂樓溫室')}`);
  setLang('zh-TW');
  assert.equal(doc.getElementById('coop-invite').placeholder, '貼上對方的房間連結');
  assert.equal(doc.getElementById('coop-name').value, name);
});

test('mobile preview projects equal world distances equally in canvas pixels', () => {
  const camera=new THREE.PerspectiveCamera(34,220/260,.01,20);
  camera.position.set(0,1.05,3.8);camera.lookAt(0,1.05,0);camera.updateMatrixWorld();
  const sizes=[],preview={camera,renderer:{setSize(...args){sizes.push(args);}}};
  const canvas={clientWidth:190,clientHeight:180};
  resizeCoopPreview(preview,canvas);resizeCoopPreview(preview,canvas);
  const center=new THREE.Vector3(0,1.05,0).project(camera);
  const x=new THREE.Vector3(.2,1.05,0).project(camera),y=new THREE.Vector3(0,1.25,0).project(camera);
  const pixelsX=(x.x-center.x)*canvas.clientWidth/2,pixelsY=(y.y-center.y)*canvas.clientHeight/2;
  assert.ok(Math.abs(pixelsX-pixelsY)<1e-10,'the cloth doll must not squash when the CSS canvas changes shape');
  assert.deepEqual(sizes,[[190,180,false]],'unchanged layout does not recreate the drawing buffer');
});

function planetFixture() {
  const previous = globalThis.document, noop = () => {};
  const ctx = new Proxy({}, { get: (target, key) => key in target ? target[key] : key === 'measureText' ? () => ({ width: 100 }) : ['createLinearGradient', 'createRadialGradient'].includes(key) ? () => ({ addColorStop: noop }) : noop });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    const scene = new THREE.Scene(), planet = buildRosePlanet(scene);
    const walker = new PlanetWalker({ camera: new THREE.PerspectiveCamera(), navigation: planet.navigation });
    walker.enter(); scene.updateMatrixWorld(true);
    return { scene, planet, walker };
  } finally { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; }
}
const { scene, planet, walker } = planetFixture();
const shown = object => { for (let node = object; node; node = node.parent) if (!node.visible) return false; return true; };

test('the actual empty and filled can become visible, reachable and raycastable after its carrier leaves', () => {
  const target = planet.questTargets.can, model = planet.root.getObjectByName('watering-can');
  const home = target.getWorldPosition(new THREE.Vector3());
  for (const [stage, item] of [['fill-can', 'empty-can'], ['water-rose', 'water-can']]) {
    planet.setQuestVisual(stage);
    assert.equal(shown(model), false); assert.equal(shown(target), false);
    const world = { quest: { stage, item, complete: false }, canHolder: null };
    applyCoopCanVisual(planet, world);
    assert.equal(shown(model), true); assert.equal(shown(target), true);
    assert.deepEqual(world.quest, { stage, item, complete: false }, 'recovery preserves progress and water');
    assert.ok(target.getWorldPosition(new THREE.Vector3()).distanceTo(home) < 1e-8);
    walker.position.set(3.45, planet.navigation.topY(3.45, 2.1), 2.1);
    scene.updateMatrixWorld(true);
    const point = target.getWorldPosition(new THREE.Vector3());
    assert.equal(walker.canReach(point, 1.2), true);
    const origin = walker.getPose().position;
    const ray = new THREE.Raycaster(origin, point.clone().sub(origin).normalize(), 0, 2.4 * planet.scale);
    const objects = [planet.ground, ...planet.occluders, ...Object.values(planet.questTargets)];
    const hits = ray.intersectObjects(objects.filter(shown), true).filter(hit => shown(hit.object));
    assert.equal(hits[0]?.object, target, 'actual scenery must not block the recovered can');
    world.canHolder = 'second-player'; applyCoopCanVisual(planet, world);
    assert.equal(shown(model), false); assert.equal(shown(target), false);
  }
});

test('snapshot adapter restores an abandoned can even when the story stage does not change', t => {
  const doc=browser(t);
  const quest = { stage: 'water-rose', item: 'water-can', complete: false };
  planet.setQuestVisual(quest.stage);
  const player = { vel: new THREE.Vector3(), pos: new THREE.Vector3(), floorY: 0, yaw: 0, level: 0, keys: new Set(), setLook() {} };
  const app = { started: true, atRose: true, held: null, getQuestState: () => ({ ...quest }),
    applyCoopQuest(next) { assert.equal(next.stage, quest.stage); }, toggleHold() {}, putDown() {}, resetAll() {} };
  const fx = { toggleZeroG(value) { state.zeroG = value; }, toast() {} };
  const coop = installCoop({ app, scene, camera: new THREE.PerspectiveCamera(), player, walker, rosePlanet: planet, fx });
  doc.cleanups.push(()=>coop.dispose());
  coop.client.session = { roomId: 'b'.repeat(20), selfId: 'self', token: 'private' };
  const world = { opened: [], heldBy: [], placed: [], zeroG: false, quest, canHolder: 'self' };
  const data = { selfId: 'self', players: [{ id: 'self', style: 'boy' }], world, acks: [] };
  coop.client.accept(data);
  assert.equal(planet.questTargets.can.visible, false);
  coop.client.accept({ ...data, world: { ...world, canHolder: null } });
  assert.equal(planet.questTargets.can.visible, true);
  assert.equal(planet.root.getObjectByName('watering-can').visible, true);
  coop.client.clear();
});
