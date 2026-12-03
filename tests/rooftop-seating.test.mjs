import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Player } from '../src/player.js';
import { colliders, easeInOut } from '../src/util.js';
import { ROOFTOP_SEATS, FIREWORKS_SEATS } from '../src/roof-layout.js';
import { createSpaceFireworks } from '../src/fireworks.js';

// Run the production callbacks with real Three.js camera math and Player;
// only presentation, room transport and audio boundaries are replaced.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const extract = name => {
  const source = main.match(new RegExp(`app\\.${name} = [\\s\\S]*?\\n  \\};`))?.[0];
  assert.ok(source, `main provides ${name}`); return source;
};
const views = main.slice(main.indexOf('const WATCH_VIEWS ='), main.indexOf('const rooftopShow ='));
const source = `${views}\n${extract('sitBeside')}\n${extract('standUp')}\nlet roofCoopMode = false;\n${extract('setCoopMode')}`;

function fixture(t, { active = false } = {}) {
  const previous = new Map(['window', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const oldColliders = colliders.slice(); colliders.length = 0;
  const noop = () => {}, window = new EventTarget(), document = new EventTarget(), dom = new EventTarget();
  const classes = { add: noop, remove: noop, toggle: noop };
  document.body = { classList: classes }; dom.style = {}; dom.classList = classes;
  dom.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 720 });
  globalThis.window = window; globalThis.document = document;
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, .05, 9000), player = new Player(camera, dom);
  player.level = 1; player.floorY = 7.66;
  const seats = ROOFTOP_SEATS.map(seat => ({ ...seat, pos: new THREE.Vector3(...seat.position).add(new THREE.Vector3(0, seat.eyeHeight, 0)) }));
  const calls = [], messages = [], anchors = [], modes = [], placements = [];
  let occupied = null;
  const state = { outside: false, shadowDirty: false }, app = { started: true, atRose: false, seated: false, seatId: null, transition: null };
  const roof = { seats, terraceBoy: { attention: 0 }, setCoopMode: value => modes.push(value) };
  app.coop = {
    active, canSit: id => occupied !== id,
    fireworks() { calls.push(['fireworks', { seated: app.seated, seatId: app.seatId, position: player.seat?.toArray(), transitioning: !!app.transition }]); },
    cancelFireworks: () => calls.push(['cancel']),
  };
  const bindings = {
    THREE, FIREWORKS_SEATS, app, player, roof, state, camera, fx: { toast: text => messages.push(text) },
    finaleMusic: { preload: () => { calls.push(['preload']); return Promise.resolve(null); } },
    foreverMoment: { setAnchor: (position, yaw) => anchors.push({ position: position.clone(), yaw }) },
    spaceFireworks: { setPlacement: (position, yaw, tilt) => placements.push({ position: position.clone(), yaw, tilt }) },
    fireworksYaw: 0, sfxSoft: noop, easeInOut,
    rooftopClock: { advance: () => calls.push(['advance']), startLocal: () => calls.push(['local']) },
    rooftopShow: { watch: () => calls.push(['watch']), unwatch: () => calls.push(['unwatch']) },
  };
  new Function(...Object.keys(bindings), source)(...Object.values(bindings));
  if (active) app.setCoopMode(true);
  function approach(seat, distance = 1) {
    player.pos.set(seat.pos.x, 0, seat.pos.z - distance); player.setLook(.4, -.15); player.update(0);
  }
  function finish() {
    if (!app.transition) return false;
    const transition = app.transition; transition.update(1);
    // This is the production frame ordering: clear the transition before done
    // samples a seated co-op pose and sends the fireworks request.
    app.transition = null; transition.done(); return true;
  }
  t.after(() => {
    colliders.splice(0, colliders.length, ...oldColliders);
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  return { app, player, camera, roof, state, calls, messages, anchors, modes, placements, approach, finish,
    occupy: id => { occupied = id; } };
}

test('each outdoor seat uses its canonical camera endpoint and local constellation anchor', t => {
  const f = fixture(t);
  // Solo: a companion already sits in the left chair; the right chair is the player's.
  const companion = f.roof.seats.find(item => item.id === 'terrace-left');
  f.approach(companion); assert.equal(f.app.sitBeside(companion), false);
  for (const seat of f.roof.seats.filter(item => item.id === 'terrace-right')) {
    f.approach(seat);
    const before = f.calls.length;
    assert.equal(f.app.sitBeside({ id: seat.id, pos: new THREE.Vector3(999, 999, 999) }), true);
    assert.equal(f.app.seatId, seat.id); assert.equal(f.app.transition.kind, 'seat');
    assert.deepEqual(f.calls.slice(before).map(([kind]) => kind), ['preload'], 'the walk-to-seat transition cannot start the show early');
    const view = f.app.watchView(seat);
    assert.ok(f.anchors.at(-1).position.distanceTo(view.greeting) < 1e-10);
    assert.equal(f.anchors.at(-1).yaw, view.yaw); assert.equal(f.roof.terraceBoy.attention, f.app.coop.active ? 0 : 1);
    const placement = f.placements.at(-1), offset = placement.position.clone().sub(seat.pos);
    assert.ok(Math.abs(offset.length() - 72) < 1e-10);
    assert.ok(offset.y > 24 && offset.x > 50, 'terrace fireworks occupy the clear elevated eastern sky');
    assert.equal(placement.yaw, view.yaw);
    assert.equal(f.finish(), true);
    assert.ok(f.camera.position.distanceTo(seat.pos) < 1e-10);
    const direction = new THREE.Vector3(); f.camera.getWorldDirection(direction);
    assert.ok(direction.distanceTo(view.greeting.clone().sub(seat.pos).normalize()) < 1e-10);
    assert.ok(f.player.seat.distanceTo(seat.pos) < 1e-10);
    assert.deepEqual(f.calls.slice(before).map(([kind]) => kind), ['preload', 'advance', 'watch', 'local']);
    f.app.standUp(); assert.equal(f.app.seatId, null); assert.equal(f.player.seat, null);
  }
});

test('upright tablet and phone views keep the expanded fireworks within the seated camera', t => {
  const f = fixture(t), seat = f.roof.seats.find(item => item.id === 'terrace-right');
  const show = createSpaceFireworks({ scene: new THREE.Scene(), anchor: new THREE.Vector3() });
  t.after(() => show.dispose());
  const a = show.group.children[0].geometry.attributes;
  f.approach(seat); f.app.sitBeside(seat); f.finish();
  for (const aspect of [16 / 9, 4 / 3, 3 / 4, 9 / 16]) {
    f.camera.aspect = aspect; f.camera.updateProjectionMatrix(); f.camera.updateMatrixWorld(true);
    const callsBefore = f.calls.length;
    f.app.placeShowFor(seat);
    const p = f.placements.at(-1);
    show.setPlacement(p.position, p.yaw, p.tilt); show.group.updateMatrixWorld(true);
    for (let i = 0; i < a.position.count; i++) {
      const life = a.aTiming.getY(i), drag = a.aTiming.getZ(i), gravity = a.aTiming.getW(i);
      for (const fraction of [.15, .35, .55, .7]) {
        const age = life * fraction, travel = (1 - Math.exp(-drag * age)) / drag;
        const point = new THREE.Vector3().fromBufferAttribute(a.position, i)
          .addScaledVector(new THREE.Vector3().fromBufferAttribute(a.aVelocity, i), travel);
        point.y += .5 * gravity * age * age;
        point.applyMatrix4(show.group.matrixWorld).project(f.camera);
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, `particle ${i} at ${aspect} remains in frame`);
      }
    }
    assert.equal(f.calls.length, callsBefore, 'reframing does not start, stop or replay the show');
  }
});

test('the first room visitor waits in the seat until the companion is also seated', t => {
  const f = fixture(t, { active: true }), seat = f.roof.seats.find(item => item.id === 'terrace-right');
  f.app.coop.peerSeated = () => false;
  f.approach(seat); assert.equal(f.app.sitBeside(seat), true); f.finish();
  assert.ok(f.player.seat.equals(seat.pos));
  assert.equal(f.calls.filter(([kind]) => kind === 'fireworks' || kind === 'local').length, 0);
  assert.match(f.messages.at(-1), /等對方也坐下來/);
});

test('seating rejects invalid locations, foreign seats and occupied seats before touching presentation', t => {
  const f = fixture(t), seat = f.roof.seats.find(item => item.id === 'terrace-right');
  const cases = [
    { setup: () => { f.player.level = 0; }, restore: () => { f.player.level = 1; } },
    { setup: () => { f.app.started = false; }, restore: () => { f.app.started = true; } },
    { setup: () => { f.app.atRose = true; }, restore: () => { f.app.atRose = false; } },
    { setup: () => { f.state.outside = true; }, restore: () => { f.state.outside = false; } },
    { setup: () => { f.app.transition = { kind: 'flight' }; }, restore: () => { f.app.transition = null; } },
    { setup: () => f.approach(seat, 2.301), restore() {} },
    { setup: () => f.occupy(seat.id), restore: () => f.occupy(null) },
  ];
  for (const check of cases) {
    f.approach(seat); check.setup(); const before = f.calls.length;
    assert.equal(f.app.sitBeside(seat), false); assert.equal(f.calls.length, before);
    assert.equal(f.app.seated, false); assert.equal(f.player.seat, undefined);
    check.restore();
  }
  f.approach(seat);
  for (const invalid of [null, {}, { id: 'unknown', pos: seat.pos }, { id: 'terrace-right-duplicate', pos: seat.pos }]) {
    assert.equal(f.app.sitBeside(invalid), false);
  }
  assert.equal(f.anchors.length, 0);
  assert.equal(f.app.sitBeside(seat), true); assert.equal(f.app.sitBeside(seat), false, 'a repeated click cannot create another transition');
});

test('solo reserves the companion seat, while room mode permits both outdoor seats only', t => {
  const f = fixture(t), left = f.roof.seats.find(item => item.id === 'terrace-left');
  f.approach(left); assert.equal(f.app.sitBeside(left), false);
  f.app.coop.active = true; f.app.setCoopMode(true);
  for (const seat of f.roof.seats.filter(item => item.kind === 'terrace')) {
    f.approach(seat); assert.equal(f.app.sitBeside(seat), true); f.finish();
    const [kind, pose] = f.calls.at(-1); assert.equal(kind, 'fireworks');
    assert.deepEqual(pose, { seated: true, seatId: seat.id, position: seat.pos.toArray(), transitioning: false });
    assert.equal(f.roof.terraceBoy.attention, 0);
    f.app.standUp();
  }
  assert.equal(f.calls.filter(([kind]) => kind === 'local').length, 0);
});

test('switching solo/room mode mid-seat cancels the transition and cannot start its old show', t => {
  const f = fixture(t), seat = f.roof.seats.find(item => item.id === 'terrace-right');
  for (const active of [true, false]) {
    f.approach(seat); const original = f.player.pos.clone(), yaw = f.player.yaw, pitch = f.player.pitch;
    assert.equal(f.app.sitBeside(seat), true); f.app.transition.update(.55);
    const before = f.calls.length;
    f.app.coop.active = active; f.app.setCoopMode(active);
    assert.equal(f.app.transition, null); assert.equal(f.app.seated, false); assert.equal(f.app.seatId, null); assert.equal(f.player.seat, null);
    assert.ok(f.player.pos.distanceTo(original) < 1e-10); assert.equal(f.player.yaw, yaw); assert.equal(f.player.pitch, pitch);
    assert.deepEqual(f.calls.slice(before).map(([kind]) => kind), ['cancel', 'unwatch']);
    assert.equal(f.finish(), false, 'the frame loop has no old seat transition left to complete');
    assert.equal(f.modes.at(-1), active);
  }
  assert.equal(f.calls.filter(([kind]) => ['watch', 'local', 'fireworks'].includes(kind)).length, 0);
});

test('same-room reconnection preserves both an arriving and an already-seated watcher', t => {
  const f = fixture(t, { active: true }), seat = f.roof.seats.find(item => item.id === 'terrace-left');
  f.approach(seat); assert.equal(f.app.sitBeside(seat), true);
  const transition = f.app.transition, before = f.calls.length;
  f.app.setCoopMode(true);
  assert.equal(f.app.transition, transition); assert.equal(f.app.seated, true); assert.equal(f.calls.length, before);
  f.finish(); const seatedCalls = f.calls.length;
  f.app.setCoopMode(true); f.app.setCoopMode(true);
  assert.equal(f.calls.length, seatedCalls); assert.equal(f.app.seatId, seat.id); assert.ok(f.player.seat.equals(seat.pos));
  assert.deepEqual(f.modes, [true]); assert.equal(f.calls.filter(([kind]) => kind === 'fireworks').length, 1);
});

test('standing after a completed seat restores the real Player foot position and cancels pending fireworks', t => {
  const f = fixture(t, { active: true }), seat = f.roof.seats.find(item => item.id === 'terrace-right');
  f.approach(seat); const original = f.player.pos.clone();
  f.app.sitBeside(seat); f.finish(); f.app.standUp();
  assert.equal(f.app.seated, false); assert.equal(f.app.seatId, null); assert.equal(f.player.seat, null);
  assert.ok(f.player.pos.equals(original)); assert.equal(f.camera.position.y, f.player.floorY + f.player.eye);
  assert.deepEqual(f.calls.slice(-2).map(([kind]) => kind), ['cancel', 'unwatch']);
  const after = f.calls.length; f.app.standUp(); assert.equal(f.calls.length, after, 'repeated stand-up is harmless');
});

for (const active of [false, true]) test(`indoor seats cannot preload or start fireworks in ${active ? 'co-op' : 'solo'}`, t => {
  const f = fixture(t, { active });
  for (const seat of f.roof.seats.filter(item => item.kind === 'garden')) {
    f.approach(seat);
    assert.equal(f.app.sitBeside(seat), false);
    assert.equal(f.app.seated, false);
    assert.equal(f.app.transition, null);
  }
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.placements, []);
});
