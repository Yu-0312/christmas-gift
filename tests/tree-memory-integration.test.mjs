import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { Player } from '../src/player.js';
import { colliders } from '../src/util.js';
import { DOME } from '../src/ship.js';
import { isOutsideGreenhouse } from '../src/roof-viewing.js';
import { createTreeMemoryUI } from '../src/tree-memory-ui.js';
import { TREE_PHOTOS } from '../src/tree-photo-data.js';

// Exercise the host's production callbacks; only WebGL, audio and room transport
// are boundaries. The album and local movement use their real implementations.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const coop = readFileSync(new URL('../src/coop.js', import.meta.url), 'utf8');
function between(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `production callback remains available: ${start}`);
  return source.slice(a, b);
}
function evaluate(source, bindings) {
  return new Function(...Object.keys(bindings), source)(...Object.values(bindings));
}
const albumSource = between(main, '  const treeCenter =', '\n\n  // -------- moon placement:');
const keyboardSource = between(main, "  window.addEventListener('keydown'", "  window.addEventListener('keyup'");
const clickSource = between(main, "  canvas.addEventListener('click'", '  function planetLabel(');
const doClickSource = between(main, '  function doClick(', "  canvas.addEventListener('click'");
const dialogueSource = between(main, '  function closeDialogue()', '  function renderQuest()');
const coopUISource = between(coop, '  ui=createCoopUI(', '\n  return api;');

function fixture(t) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><canvas id="game"></canvas><div id="dialogue"></div></body></html>', { url: 'https://gift.example/#tw' });
  const previous = new Map(['window', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event('close')); };
  const previousColliders = colliders.slice(); colliders.length = 0;
  let unlocks = 0, toggles = 0;
  document.exitPointerLock = () => { unlocks++; };
  const canvas = document.getElementById('game'), camera = new THREE.PerspectiveCamera();
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  const player = new Player(camera, canvas); player.level = 1; player.floorY = DOME.floorY;
  player.pos.set(DOME.x + 1.2, 0, DOME.z + 2); player.setLook(0, 0);
  player.update(0);
  const app = { started: true, atRose: false, seated: false, transition: null, levelBusy: false, dialogueOpen: false, coopPanelOpen: false };
  const state = { outside: false, time: 0 };
  const roof = { memoryTree: { group: new THREE.Group(), expanded: false, toggle() { toggles++; this.expanded = !this.expanded; } } };
  roof.memoryTree.group.position.set(DOME.x + 1.2, DOME.floorY, DOME.z);
  const { memoryUI, nearMemoryTree } = evaluate(`${albumSource}\nreturn { memoryUI, nearMemoryTree };`, {
    app, player, camera, DOME, isOutsideGreenhouse, state, roof, TREE_PHOTOS, assetURL: src => `./${src}`, createTreeMemoryUI, document,
  });
  t.after(() => {
    memoryUI.dispose(); dom.window.close(); colliders.splice(0, colliders.length, ...previousColliders);
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  return { app, player, state, roof, camera, canvas, memoryUI, nearMemoryTree, window: dom.window, document,
    unlocks: () => unlocks, toggles: () => toggles };
}

test('main opens a real photo album only beside the rooftop tree and outside conflicting activities', t => {
  const f = fixture(t), { app, player, state, roof, memoryUI } = f;
  const initial = player.pos.clone();
  const denied = [
    ['before starting', app, 'started', false], ['cabin floor', player, 'level', 0],
    ['space flight', state, 'outside', true], ['planet', app, 'atRose', true],
    ['camera transition', app, 'transition', { kind: 'flight' }], ['lift', app, 'levelBusy', true],
    ['fireworks seat', app, 'seated', true], ['story dialogue', app, 'dialogueOpen', true],
    ['room dialogue', app, 'coopPanelOpen', true],
  ];
  for (const [label, target, key, value] of denied) {
    const before = target[key]; target[key] = value;
    assert.equal(app.openTreeMemory(2), false, label); assert.equal(memoryUI.isOpen, false, label);
    assert.equal(player.enabled, true, `${label}: rejected open cannot acquire the movement lock`);
    target[key] = before;
  }
  player.pos.set(roof.memoryTree.group.position.x + 3.801, 0, roof.memoryTree.group.position.z);
  assert.equal(app.openTreeMemory(2), false, 'the album cannot open remotely from the far side of the roof');
  player.pos.copy(initial);
  const cameraPosition = f.camera.position.clone();
  f.camera.position.z = DOME.z + DOME.r + 1;
  assert.equal(app.openTreeMemory(2), false, 'the album cannot open through the greenhouse glass');
  f.camera.position.copy(cameraPosition);
  assert.equal(app.openTreeMemory(2), true); assert.equal(memoryUI.isOpen, true);
  assert.equal(f.document.querySelector('.tm-counter').textContent, '03 / 05');
  assert.ok(f.document.querySelector('.tm-photo').src.endsWith(TREE_PHOTOS[2].src));
  app.closeTreeMemory(); assert.equal(memoryUI.isOpen, false);
});

test('opening photos stops local inertia and clears keys without changing the other player', t => {
  const f = fixture(t), { app, player, camera } = f;
  const peerCanvas = f.document.createElement('canvas'); peerCanvas.getBoundingClientRect = f.canvas.getBoundingClientRect;
  const peer = new Player(new THREE.PerspectiveCamera(), peerCanvas);
  peer.level = 1; peer.floorY = DOME.floorY; peer.pos.copy(player.pos).add(new THREE.Vector3(1, 0, 0)); peer.setLook(0, 0);
  peer.keys.add('KeyW');
  player.keys.add('KeyW'); player.vel.set(1, 0, -1); player.locked = true;
  player.update(0); const before = player.pos.clone(), peerBefore = peer.pos.clone(), cameraBefore = camera.position.clone();
  assert.equal(app.openTreeMemory(0), true);
  assert.equal(app.treeMemoryOpen, true); assert.equal(player.enabled, false);
  assert.equal(player.keys.size, 0); assert.equal(player.vel.lengthSq(), 0); assert.equal(f.unlocks(), 1);
  for (let i = 0; i < 8; i++) { player.update(.016); peer.update(.016); }
  assert.ok(player.pos.equals(before)); assert.ok(camera.position.equals(cameraBefore));
  assert.ok(peer.pos.distanceTo(peerBefore) > .01); assert.equal(peer.enabled, true);
  assert.equal(app.seated, false); assert.equal(app.transition, null, 'opening a photograph cannot start a seat or flight transition');
  app.closeTreeMemory(); assert.equal(player.enabled, true); assert.equal(player.keys.size, 0);
  player.update(.016); assert.ok(player.pos.equals(before), 'closing cannot resume a stale held walking key');
});

test('main keyboard and canvas callbacks cannot interact behind an open photo', t => {
  const f = fixture(t), { app, player, state } = f;
  let actions = 0, keydown, click;
  const action = () => { actions++; }, center = new THREE.Vector2();
  Object.assign(app, { held: {}, standUp: action, putDown: action, flyToRoof: action, toggleOutside: action, flyToRose: action, interactQuest: action });
  const pickAt = () => { actions++; return { obj: { userData: { interact: { onClick: action } } } }; };
  const doClick = evaluate(`${doClickSource}\nreturn doClick;`, { app, state, pickAt, pickSpace: () => { actions++; return 'roof'; } });
  evaluate(keyboardSource, { window: { addEventListener: (event, callback) => { assert.equal(event, 'keydown'); keydown = callback; } },
    app, player, state, unlockAudio: action, doClick, center, fx: { toggleZeroG: action }, setJournal: action, closeDialogue: action, document: f.document });
  evaluate(clickSource, { canvas: { addEventListener: (event, callback) => { assert.equal(event, 'click'); click = callback; }, getBoundingClientRect: f.canvas.getBoundingClientRect },
    walker: { consumeDrag: () => false }, player, app, unlockAudio: action, center, pickAt, doClick, THREE, state, orbit: { moved: 0 } });
  app.openTreeMemory(0);
  for (const code of ['KeyW', 'ArrowUp', 'KeyE', 'KeyG', 'KeyF', 'KeyC', 'Space']) {
    keydown({ code, target: f.canvas, preventDefault: action, repeat: false });
  }
  for (const locked of [false, true]) { player.locked = locked; click({ button: 0, clientX: 400, clientY: 300 }); }
  app.seated = true; doClick(center);
  assert.equal(actions, 0, 'no behind-dialogue pick, stand, drop, audio unlock or game shortcut');
  assert.equal(player.keys.size, 0);
  f.document.querySelector('.tm-next').click();
  assert.equal(f.document.querySelector('.tm-counter').textContent, '02 / 05', 'album controls still work while game input is locked');
  app.seated = false; app.closeTreeMemory();
  keydown({ code: 'KeyW', target: f.canvas, preventDefault: action, repeat: false });
  assert.ok(player.keys.has('KeyW'), 'normal exploration resumes after closing');
});

test('room and story dialogue close callbacks cannot release a remaining photo lock', t => {
  const f = fixture(t), { app, player } = f;
  const onPanel = evaluate(`let ui, waveUntil;\n${coopUISource}\nreturn ui.onPanel;`, {
    app, player, client: {}, createCoopUI: options => options, fx: { toast() {} }, document: f.document,
  });
  const closeDialogue = evaluate(`let dialogueSource;\n${dialogueSource}\nreturn closeDialogue;`, { app, player, document: f.document });
  app.openTreeMemory(0); onPanel(true); onPanel(false);
  assert.equal(app.coopPanelOpen, false); assert.equal(app.treeMemoryOpen, true); assert.equal(player.enabled, false);
  app.dialogueOpen = true; closeDialogue();
  assert.equal(app.dialogueOpen, false); assert.equal(app.treeMemoryOpen, true); assert.equal(player.enabled, false);
  onPanel(true); app.closeTreeMemory();
  assert.equal(player.enabled, false, 'closing photos cannot unlock an open room panel either');
  onPanel(false); assert.equal(player.enabled, true);
  app.openTreeMemory(0); app.dialogueOpen = true; app.closeTreeMemory();
  assert.equal(player.enabled, false); closeDialogue(); assert.equal(player.enabled, true);
});

test('the actual frame still updates the world and co-op while the personal album is open', t => {
  const f = fixture(t), { app, player, camera, state, memoryUI, nearMemoryTree, roof } = f;
  const updates = [], updater = name => ({ update: () => updates.push(name) });
  roof.update = () => updates.push('roof'); app.coop = updater('coop');
  const frameBody = between(main, '    const rawDt = Math.min(clock.getDelta()', '    earth.userData.uniforms.uTime.value = t;');
  const frame = evaluate(`let frameNo = 0; return () => { ${frameBody} };`, {
    app, player, camera, state, roof, memoryUI, nearMemoryTree, DOME, THREE,
    clock: { getDelta: () => .016 }, animated: [], walker: updater('walker'),
    rooftopClock: { advance: () => updates.push('clock') }, rooftopShow: { setVisible() {} }, isOutsideGreenhouse: () => false,
    tree: updater('tree'), bed: updater('bed'), ship: updater('ship'), foreverMoment: updater('forever'), rosePlanet: updater('planet'),
    fx: updater('fx'), balloons: updater('balloons'), updateHeld: () => updates.push('held'), updateGifts: () => updates.push('gifts'),
  });
  app.openTreeMemory(0); const before = player.pos.clone(); frame(); frame();
  assert.equal(updates.filter(name => name === 'coop').length, 2, 'the peer keeps receiving rendering updates');
  assert.equal(updates.filter(name => name === 'clock').length, 2, 'the shared fireworks clock is not paused');
  assert.equal(updates.filter(name => name === 'roof').length, 2, 'the living tree remains animated');
  assert.ok(player.pos.equals(before)); assert.equal(memoryUI.isOpen, true);
});

test('host mouseup behavior preserves album focus so keyboard paging keeps working after a click', t => {
  const f = fixture(t);
  const binding = main.split('\n').find(line => line.includes("document.querySelectorAll('button').forEach") && line.includes('mouseup'));
  assert.ok(binding, 'host button focus binding exists');
  evaluate(binding, { document: f.document });
  f.app.openTreeMemory(3);
  const next = f.document.querySelector('.tm-next');
  next.focus();
  next.dispatchEvent(new f.window.MouseEvent('mouseup', { bubbles: true }));
  next.click();
  assert.equal(f.document.activeElement, next, 'clicking in the modal must not blur to inert page content');
  assert.equal(f.document.querySelector('.tm-counter').textContent, '05 / 05');
  f.document.activeElement.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  assert.equal(f.document.querySelector('.tm-counter').textContent, '04 / 05');
  assert.equal(f.player.enabled, false);
});
