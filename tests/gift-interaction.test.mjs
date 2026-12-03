import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { buildCabin } from '../src/cabin.js';
import { buildBed } from '../src/bed.js';
import { buildTree } from '../src/tree.js';
import { buildGifts, gifts, GIFT_DEFS, giftInReach, nearestGiftInReach, openGift, resetGifts, updateGifts, applyGiftModel } from '../src/gifts.js';
import { colliders, interactives, state, rnd, rr, makeInteractive } from '../src/util.js';
import { Player } from '../src/player.js';
import { tr } from '../src/i18n.js';
import { makeRoom, createParticipant, applyCommands, defaultPose, GIFT_POSITIONS } from '../server/coop-protocol.js';

const noop = () => {};
const center = new THREE.Vector2();
const distanceXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Keep the test on the actual host picker until it has its own importable module.
// No copy of the priority, visibility or distance rules is maintained here.
async function hostInteraction(camera, player, app) {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const pick = source.match(/  function pickAt\(ndc\) \{[\s\S]*?\n  \}/)?.[0];
  const shown = source.match(/^  function isShown\(o\).+$/m)?.[0];
  assert.ok(pick && shown, 'main.js picker must remain available to the interaction regression test');
  const ray = new THREE.Raycaster(); ray.far = 12;
  const pickAt = new Function('ray', 'camera', 'interactives', 'app', `${shown}\n${pick}\nreturn pickAt;`)(ray, camera, interactives, app);
  const doSource = source.match(/  function doClick\(ndc\) \{[\s\S]*?\n  \}/)?.[0];
  const clickSource = source.slice(source.indexOf("  canvas.addEventListener('click'"), source.indexOf('  function planetLabel'));
  const heldSource = source.match(/  function updateHeld\(t\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(doSource && clickSource && heldSource, 'actual click/held paths must be exercised');
  const doClick = new Function('app', 'state', 'pickAt', 'pickSpace', `${doSource}\nreturn doClick;`)(app, state, pickAt, () => null);
  let click;
  const canvas = {
    addEventListener(name, callback) { assert.equal(name, 'click'); click = callback; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  new Function('canvas', 'walker', 'player', 'app', 'unlockAudio', 'center', 'pickAt', 'doClick', 'THREE', 'state', 'orbit', clickSource)(
    canvas, { consumeDrag: () => false }, player, app, noop, center, pickAt, doClick, THREE, state, { moved: 0 });
  const updateHeld = new Function('app', 'player', 'camera', 'THREE', 'state', 'holdOffset', 'heldFill', `${heldSource}\nreturn updateHeld;`)(
    app, player, camera, THREE, state, new THREE.Vector3(), new THREE.PointLight());
  return { pickAt, click, updateHeld };
}

function canvasMock() {
  const context = new Proxy({}, {
    get: (object, key) => key in object ? object[key]
      : /create.*Gradient/.test(key) ? () => ({ addColorStop: noop })
      : key === 'measureText' ? () => ({ width: 100 })
      : key === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      : key === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      : noop,
  });
  return { createElement: () => ({ getContext: () => context }) };
}

test('all twelve actual cabin gifts remain pickable and open from anywhere in the cabin', async t => {
  const oldGlobals = new Map(['window', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const oldState = { ...state };
  const oldInteractives = [...interactives], oldColliders = [...colliders], oldGifts = [...gifts];
  interactives.length = colliders.length = gifts.length = 0;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, .01, 2000);
  const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), level: 0, consumeDrag: () => false };
  const fx = new Proxy({
    floaters: [], toasts: [],
    toast(text) { this.toasts.push(text); },
    addFloater(obj, options = {}) {
      this.floaters.push({ obj, base: obj.position.clone(), baseRot: obj.rotation.clone(),
        hover: options.hover ?? rr(.7, 1.8), ph: rnd() * 6, acc: new THREE.Vector3(), enabled: true });
    },
  }, { get: (object, key) => object[key] ?? noop });
  globalThis.document = canvasMock();
  globalThis.window = { __app: { scene, camera, player, fx, state } };
  t.after(() => {
    const resources = new Set();
    scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      for (const material of [object.material].flat().filter(Boolean)) {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
    for (const gift of gifts) gift.toy?.splat?.dispose();
    for (const resource of resources) resource.dispose();
    interactives.splice(0, interactives.length, ...oldInteractives);
    colliders.splice(0, colliders.length, ...oldColliders);
    gifts.splice(0, gifts.length, ...oldGifts);
    Object.assign(state, oldState);
    for (const [key, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  const cabin = buildCabin(scene, fx); buildBed(cabin, fx); buildTree(cabin, fx); buildGifts(scene, fx);
  await Promise.all(gifts.map(gift => gift.toy.splat?.initialized));
  assert.equal(gifts.length, 12); assert.equal(GIFT_DEFS.length, 12);
  assert.deepEqual(GIFT_DEFS.map(gift => gift.pos), GIFT_POSITIONS, 'all twelve gifts retain their server indices and positions');
  const splatGifts = gifts.filter(gift => gift.def.toy === 'splat');
  assert.deepEqual(splatGifts.map(gift => gift.i), [0, 6]);
  for (const gift of splatGifts) assert.ok(gift.toy.splat.numSplats > 0, `${gift.def.name}: splat really instantiated`);
  // Only deferred visual/audio side effects are suppressed, never picking or gift logic.
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const { pickAt, click, updateHeld } = await hostInteraction(camera, player, window.__app);
  const walkable = (x, z) => {
    const probe = { pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), level: 0 };
    Player.prototype.collide.call(probe);
    return Math.hypot(probe.pos.x - x, probe.pos.z - z) < 1e-6;
  };
  const viewpoints = [];
  for (let ix = 0; ix <= 37; ix++) for (let iz = 0; iz <= 37; iz++) {
    const x = -3.7 + ix * .2, z = -3.7 + iz * .2;
    if (walkable(x, z)) viewpoints.push(new THREE.Vector3(x, 1.66, z));
  }
  const nearby = gift => viewpoints.filter(point => distanceXZ(point, gift.home) > .55 && distanceXZ(point, gift.home) < 2)
    .sort((a, b) => distanceXZ(a, gift.home) - distanceXZ(b, gift.home));
  const target = (gift, y = gift.def.size[1] * .58) => gift.g.localToWorld(new THREE.Vector3(0, y, 0));
  function cast(from, to) {
    camera.position.copy(from); camera.lookAt(to); camera.updateMatrixWorld(true);
    player.pos.set(from.x, 0, from.z);
    return pickAt(center);
  }
  function reset(offset = new THREE.Vector3()) {
    resetGifts(fx); player.level = 0; state.zeroG = offset.lengthSq() > 0; fx.toasts.length = 0;
    for (const gift of gifts) { gift.g.position.copy(gift.home).add(offset); gift.g.rotation.copy(gift.homeRot); gift.g.visible = true; }
    scene.updateMatrixWorld(true);
  }

  await t.test('complete non-rendered proxies cover all six faces, lower wrapping and raised ribbons', () => {
    reset(new THREE.Vector3(.12, 1.6, -.12));
    const ray = new THREE.Raycaster();
    for (const gift of gifts) {
      assert.ok(gift.hit?.isMesh, gift.def.name);
      assert.equal(gift.hit.parent, gift.inner);
      assert.equal(gift.hit.material.visible, false, 'hit proxy must not render');
      const [w, h, d] = gift.def.size;
      const probes = [
        ['left', [-.8, h * .5, 0], [-w / 2, h * .5, 0]],
        ['right', [.8, h * .5, 0], [w / 2, h * .5, 0]],
        ['front', [0, h * .5, .8], [0, h * .5, d / 2]],
        ['back', [0, h * .5, -.8], [0, h * .5, -d / 2]],
        ['bottom', [0, -.6, 0], [0, 0, 0]],
        ['top', [0, h + .7, 0], [0, h, 0]],
        ['lower wrapping', [.10, .02, .8], [.10, .02, d / 2]],
        ['raised bow', [0, h + .7, 0], [0, h + .025, 0]],
      ];
      for (const [name, origin, point] of probes) {
        const from = gift.g.localToWorld(new THREE.Vector3(...origin));
        const to = gift.g.localToWorld(new THREE.Vector3(...point));
        ray.set(from, to.clone().sub(from).normalize());
        assert.ok(ray.intersectObject(gift.hit, false).length, `${gift.def.name}: ${name}`);
      }
      const inverse = gift.inner.matrixWorld.clone().invert(), visibleBounds = new THREE.Box3();
      gift.inner.traverse(object => {
        if (!object.isMesh || object === gift.hit) return;
        object.geometry.computeBoundingBox();
        visibleBounds.union(object.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(object.matrixWorld)));
      });
      gift.hit.geometry.computeBoundingBox();
      const proxyBounds = gift.hit.geometry.boundingBox.clone().applyMatrix4(gift.hit.matrix).expandByScalar(.0001);
      assert.ok(proxyBounds.containsBox(visibleBounds), `${gift.def.name}: lid/ribbon/tag must fit inside the clickable volume`);
    }
  });

  await t.test('the real host picker selects every closed gift from 45 nearby walkable eye positions', () => {
    reset();
    for (const gift of gifts) {
      const points = nearby(gift).slice(0, 45); assert.equal(points.length, 45);
      for (const from of points) assert.equal(cast(from, target(gift))?.obj, gift.inner, `${gift.def.name} from ${from.toArray()}`);
    }
  });

  await t.test('small gifts 3 and 5 open at horizontal 2 m even when their ray hit exceeds the old 2.3 m limit', () => {
    reset();
    for (const index of [2, 4]) {
      const gift = gifts[index], aim = target(gift, .02);
      let from, picked;
      for (let i = 0; i < 72; i++) {
        const angle = i / 72 * Math.PI * 2;
        const point = new THREE.Vector3(gift.home.x + Math.sin(angle) * 2, 1.66, gift.home.z + Math.cos(angle) * 2);
        if (!walkable(point.x, point.z)) continue;
        const candidate = cast(point, aim);
        if (candidate?.obj === gift.inner && candidate.hit.distance > 2.3) { from = point; picked = candidate; break; }
      }
      assert.ok(from, `gift ${index + 1} has a real standing-eye regression viewpoint`);
      const interaction = gift.inner.userData.interact, reach = interaction.reach;
      try { interaction.reach = 2.3; assert.notEqual(cast(from, aim)?.obj, gift.inner, 'old picker limit rejects the reachable box'); }
      finally { interaction.reach = reach; }
      assert.equal(cast(from, aim)?.obj, gift.inner);
      assert.equal(giftInReach(gift), true);
      interaction.onClick(picked.hit); assert.equal(gift.opened, true);
    }
  });

  await t.test('all callbacks open in gravity and at both extremes of the 0.12 m drift / 1.6 m hover, then reset and reopen', () => {
    for (const offset of [new THREE.Vector3(), new THREE.Vector3(.12, 1.6, -.12), new THREE.Vector3(-.12, 1.6, .12)]) {
      for (let replay = 0; replay < 2; replay++) {
        reset(offset);
        for (const gift of gifts) {
          assert.equal(interactives.filter(object => object === gift.inner).length, 1, 'reset registers exactly once');
          const picked = cast(nearby(gift)[0], target(gift));
          assert.equal(picked?.obj, gift.inner, `${gift.def.name} at ${offset.toArray()}`);
          picked.obj.userData.interact.onClick(picked.hit);
          assert.equal(gift.opened, true);
          assert.equal(interactives.includes(gift.inner), false, 'opening immediately removes the clickable closed box');
          assert.notEqual(cast(camera.position.clone(), target(gift))?.obj, gift.inner);
        }
      }
    }
  });

  await t.test('far visible boxes open directly, solo or as a shared-room command', () => {
    reset(new THREE.Vector3(.12, 1.6, -.12));
    for (const coop of [false, true]) {
      reset(new THREE.Vector3(.12, 1.6, -.12));
      let commands = 0;
      if (coop) window.__app.coop = { active: true, applying: false, open: () => commands++ };
      try {
        for (const gift of gifts) {
          const candidates = viewpoints.filter(point => distanceXZ(point, gift.home) > 2.2 && distanceXZ(point, gift.home) < 3);
          const from = candidates.find(point => cast(point, target(gift))?.obj === gift.inner);
          assert.ok(from, `${gift.def.name} is visible from further away`);
          const picked = cast(from, target(gift));
          assert.equal(giftInReach(gift), true);
          const toastCount = fx.toasts.length;
          picked.obj.userData.interact.onClick(picked.hit);
          assert.equal(fx.toasts.length, toastCount, 'no walk-closer hint');
          if (!coop) assert.equal(gift.opened, true);
        }
        if (coop) assert.equal(commands, gifts.length);
      } finally { delete window.__app.coop; }
    }
  });

  await t.test('a nearby balloon string does not steal gift clicks, but aiming at the string or balloon still selects it', () => {
    reset();
    const gift = gifts[9], from = new THREE.Vector3(gift.home.x, 1.66, gift.home.z + 2), aim = target(gift);
    const direction = aim.clone().sub(from).normalize();
    const right = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 1, 0)).normalize();
    const stringCenter = from.clone().addScaledVector(direction, .35).addScaledVector(right, .5);
    const balloon = new THREE.Group(); balloon.position.copy(stringCenter);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -.18, 0), new THREE.Vector3(0, .18, 0),
    ]), new THREE.LineBasicMaterial());
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), new THREE.MeshBasicMaterial());
    sphere.position.y = .27; balloon.add(line, sphere); scene.add(balloon);
    makeInteractive(balloon, 'test balloon', noop);
    try {
      scene.updateMatrixWorld(true);
      assert.equal(cast(from, aim)?.obj, gift.inner, 'a string 0.5 m off the ray must not mask the clearly visible gift');
      assert.equal(cast(from, stringCenter)?.obj, balloon, 'deliberate string targeting still works');
      assert.equal(cast(from, sphere.getWorldPosition(new THREE.Vector3()))?.obj, balloon, 'the balloon body still works');
    } finally {
      interactives.splice(interactives.indexOf(balloon), 1); scene.remove(balloon);
      line.geometry.dispose(); line.material.dispose(); sphere.geometry.dispose(); sphere.material.dispose();
    }
  });

  await t.test('clicking a gift 4 m beyond a held plush opens it without dropping the plush, with either pointer mode', () => {
    const app = window.__app, gift = gifts[6], heldGift = gifts[9];
    Object.assign(app, { started: true, dialogueOpen: false, coopPanelOpen: false, seated: false, transition: null });
    let drops = 0, commands = 0;
    app.putDown = () => { drops++; app.held = null; };
    try {
      for (const locked of [true, false]) for (const distance of [2.2, 4]) {
        reset(); state.outside = false; player.locked = locked; drops = commands = 0;
        openGift(heldGift, fx);
        for (let step = 0; step < 120; step++) updateGifts(1 / 60, step / 60);
        const from = new THREE.Vector3(gift.home.x, 1.66, gift.home.z + distance), aim = target(gift);
        cast(from, aim);
        player.yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
        app.held = heldGift.toy; heldGift.toy.held = true;
        for (let frame = 0; frame < 60; frame++) updateHeld(0);
        scene.updateMatrixWorld(true);
        app.coop = { active: true, applying: false, open: () => commands++ };
        assert.equal(pickAt(center)?.obj, gift.inner, `held plush / ${distance} m / locked ${locked}`);
        const before = fx.toasts.length;
        click({ button: 0, clientX: 400, clientY: 300 });
        assert.equal(drops, 0); assert.equal(commands, 1);
        assert.equal(app.held, heldGift.toy); assert.equal(fx.toasts.length, before);
        delete app.coop;
      }
    } finally { delete app.coop; delete app.putDown; app.held = null; player.locked = false; }
  });

  await t.test('client and server both open from any distance in the cabin, despite drift, and reject another floor', () => {
    for (const gift of gifts) for (const distance of [2.09, 2.11, 6.5]) {
      const direction = gift.home.x > 0 ? -1 : 1;
      reset(); player.pos.copy(gift.home).add(new THREE.Vector3(direction * distance, 0, 0));
      gift.g.position.add(new THREE.Vector3(direction * .12, 1.6, 0));
      const participant = createParticipant('audit', 'test-hash', '距離測試', 'boy', 0);
      participant.pose = { ...defaultPose(), position: player.pos.toArray() };
      const room = makeRoom('test', participant, 0); room.world.zeroG = true;
      const acknowledgment = applyCommands(room, participant, [{ id: 1, type: 'open', gift: gift.i }])[0];
      assert.equal(acknowledgment.ok, true, 'server contract');
      assert.equal(giftInReach(gift), true, `${gift.def.name}: client/server agree`);
      gift.inner.userData.interact.onClick(); assert.equal(gift.opened, true);
    }
    reset(); player.level = 1;
    for (const gift of gifts) {
      player.pos.copy(gift.home); gift.inner.userData.interact.onClick();
      assert.equal(gift.opened, false); assert.equal(giftInReach(gift), false);
    }
    assert.equal(nearestGiftInReach(), null);
    player.level = 0; player.pos.set(99, 0, 99); assert.ok(nearestGiftInReach());
    player.pos.copy(gifts[0].home); assert.equal(nearestGiftInReach(), gifts[0]);
  });

  await t.test('opened toys and hidden ancestors do not intercept the remaining closed gift', () => {
    for (const remaining of gifts) {
      reset();
      for (const gift of gifts) if (gift !== remaining) openGift(gift, fx);
      // Advance actual box dissolution and toy emergence instead of faking visibility.
      for (let step = 0; step < 120; step++) updateGifts(1 / 60, step / 60);
      scene.updateMatrixWorld(true);
      for (const gift of gifts) if (gift !== remaining) {
        assert.equal(gift.inner.visible, false); assert.equal(gift.toy.wrapper.visible, true);
        assert.equal(interactives.includes(gift.inner), false);
      }
      const from = nearby(remaining)[0], aim = target(remaining);
      assert.equal(cast(from, aim)?.obj, remaining.inner, remaining.def.name);
      remaining.g.visible = false;
      assert.notEqual(cast(from, aim)?.obj, remaining.inner, 'a hidden ancestor disables the invisible-material proxy');
      remaining.g.visible = true;
      assert.equal(cast(from, aim)?.obj, remaining.inner);
    }
  });

  await t.test('snapshot application can still open all boxes remotely without the local click guard', () => {
    reset(); player.pos.set(99, 0, 99);
    let requests = 0;
    window.__app.coop = { active: true, applying: true, open: () => requests++ };
    try {
      for (const gift of gifts) { openGift(gift, fx); assert.equal(gift.opened, true); }
      assert.equal(requests, 0);
    } finally { delete window.__app.coop; }
  });

  await t.test('every mesh plush stays pickable through its body proxy without ray-testing detailed fibres', () => {
    reset();
    for (const gift of gifts) { gift.g.visible = false; gift.toy.wrapper.visible = false; }
    let held = null;
    window.__app.toggleHold = toy => { held = toy; };
    try {
      for (const gift of gifts.filter(item => item.toy.mesh)) {
        const toy = gift.toy;
        toy.wrapper.visible = true; toy.inner.scale.setScalar(1);
        updateGifts(.016, 1); scene.updateMatrixWorld(true);
        assert.ok(toy.hitProxy?.isMesh, `${gift.def.name}: a proxy exists`);
        const aim = toy.hitProxy.getWorldPosition(new THREE.Vector3());
        const original = new Map();
        toy.mesh.traverse(object => {
          if (!object.isMesh && !object.isPoints) return;
          original.set(object, object.raycast);
          // The expensive authored geometry is still visited by Three.js; its
          // opted-out raycast must contribute no hits to the real host picker.
          object.raycast = function(ray, hits) {
            const before = hits.length; original.get(this).call(this, ray, hits);
            assert.equal(hits.length, before, 'detail geometry does not test triangles');
          };
        });
        try {
          const from = nearby(gift).find(point => cast(point, aim)?.obj === toy.inner);
          assert.ok(from, `${gift.def.name}: reachable proxy can be selected`);
          const picked = cast(from, aim);
          assert.equal(picked.hit.object, toy.hitProxy);
          picked.obj.userData.interact.onClick(picked.hit); assert.equal(held, toy);
          toy.wrapper.visible = false;
          assert.notEqual(cast(from, aim)?.obj, toy.inner, 'hidden plush cannot intercept clicks');
        } finally { for (const [object, raycast] of original) object.raycast = raycast; }
      }
    } finally { delete window.__app.toggleHold; }
  });

  await t.test('both knitted tree/penguin gifts can be picked by either figure and retain independent multiplayer ownership', () => {
    reset();
    for (const gift of gifts) { gift.g.visible = false; gift.toy.wrapper.visible = false; }
    const a = createParticipant('tree-a', 'test-hash-a', '紅帽', 'boy', 0);
    const b = createParticipant('tree-b', 'test-hash-b', '綠帽', 'girl', 0);
    const room = makeRoom('tree-pair', a, 0); room.players.push(b);
    let selected = null;
    window.__app.toggleHold = toy => { selected = toy; };
    try {
      for (const [index, gift] of splatGifts.entries()) {
        const toy = gift.toy, participant = index === 0 ? a : b;
        gift.g.visible = true;
        const opening = cast(nearby(gift)[0], target(gift));
        assert.equal(opening?.obj, gift.inner);
        opening.obj.userData.interact.onClick(opening.hit);
        for (let frame = 0; frame < 120; frame++) updateGifts(1 / 60, frame / 60);
        scene.updateMatrixWorld(true);
        assert.equal(toy.wrapper.visible, true); assert.equal(gift.inner.visible, false);
        for (const [figure, point] of [['tree', [-.13, .4, 0]], ['penguin', [.16, .38, .08]]]) {
          const aim = toy.body.localToWorld(new THREE.Vector3(...point));
          const from = nearby(gift).find(point => cast(point, aim)?.obj === toy.inner);
          assert.ok(from, `${gift.def.name}: ${figure} can be reached by the host picker`);
          const picked = cast(from, aim);
          picked.obj.userData.interact.onClick(picked.hit);
          assert.equal(selected, toy, `${figure} selects the same complete gift`);
        }
        participant.pose = { ...defaultPose(), position: [gift.home.x, 0, gift.home.z + .6] };
        const ack = applyCommands(room, participant, [{ id: 1, type: 'open', gift: gift.i }, { id: 2, type: 'hold', gift: gift.i }], 0);
        assert.ok(ack.every(result => result.ok));
        assert.equal(room.world.heldBy[gift.i], participant.id);
        toy.wrapper.visible = false;
      }
      assert.equal(room.world.heldBy[0], a.id); assert.equal(room.world.heldBy[6], b.id);
      b.pose = { ...defaultPose(), position: [...a.pose.position] };
      const blocked = applyCommands(room, b, [{ id: 3, type: 'hold', gift: 0 }], 0);
      assert.equal(blocked[0].error, 'already_held');
      assert.equal(room.world.heldBy[0], a.id); assert.equal(room.world.heldBy[6], b.id);
    } finally { delete window.__app.toggleHold; }
  });

  await t.test('replacing a moved and scaled plush with a real GLB refits and disposes only its previous proxy', async () => {
    reset();
    for (const gift of gifts) { gift.g.visible = false; gift.toy.wrapper.visible = false; }
    const gift = gifts.find(item => item.def.toy !== 'splat'), toy = gift.toy, oldProxy = toy.hitProxy;
    toy.wrapper.visible = true; toy.wrapper.position.set(.35, .65, 1.25);
    toy.wrapper.rotation.set(.11, .7, -.08); toy.wrapper.scale.setScalar(.82);
    toy.inner.scale.setScalar(1); toy.body.rotation.set(.04, .13, -.02);
    scene.updateMatrixWorld(true);
    let disposed = 0; oldProxy.geometry.addEventListener('dispose', () => disposed++);
    const fixture = await readFile(new URL('./fixtures/portable-pyramid.glb', import.meta.url));
    const loaded = await applyGiftModel({ url: `data:model/gltf-binary;base64,${fixture.toString('base64')}`, height: .72, yaw: .47 }, toy, toy.mesh);
    assert.equal(loaded, true); assert.equal(disposed, 1); assert.equal(oldProxy.parent, null);
    scene.updateMatrixWorld(true);
    const visibleBounds = new THREE.Box3().setFromObject(toy.mesh, true);
    const proxyBounds = new THREE.Box3().setFromObject(toy.hitProxy, true).expandByScalar(1e-6);
    assert.ok(proxyBounds.containsBox(visibleBounds), 'imported model remains inside its proxy after parent transforms');
    const aim = toy.hitProxy.getWorldPosition(new THREE.Vector3());
    const from = new THREE.Vector3(.35, 1.66, 2.35);
    const picked = cast(from, aim);
    assert.equal(picked?.obj, toy.inner); assert.equal(picked.hit.object, toy.hitProxy);
  });
});
