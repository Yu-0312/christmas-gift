import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import * as THREE from 'three';
import { handleCoopRequest } from '../server/coop-api.js';
import { MemoryStore } from '../server/stores.js';
import { defaultPose, FIREWORKS_SEAT, FIREWORKS_DURATION } from '../server/coop-protocol.js';
import { ROOFTOP_SEATS, FIREWORKS_SEATS, isFireworksSeatPose } from '../src/roof-layout.js';
import { buildRoof } from '../src/roof.js';
import { buildCabin } from '../src/cabin.js';
import { DOME } from '../src/ship.js';
import { colliders, collisionLevel, interactives } from '../src/util.js';

const seated = (changes = {}) => ({ ...defaultPose(), zone: 'roof', position: [...FIREWORKS_SEAT], seated: true, ...changes });
const command = id => ({ id, type: 'fireworks' });
function harness() {
  const store = new MemoryStore(); let time = 1_800_000_000_000;
  const call = async (path, body) => {
    const response = await handleCoopRequest(new Request(`https://gift.example${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }), { store, now: () => time, crypto: webcrypto });
    return { status: response.status, body: await response.json() };
  };
  const create = async () => { const r = await call('/api/rooms', { name: '小王', style: 'boy' }); assert.equal(r.status, 201); return r.body; };
  const join = async room => { const r = await call(`/api/rooms/${room.roomId}/join`, { name: '依依', style: 'girl' }); assert.equal(r.status, 200); return r.body; };
  const tick = (who, pose, commands = []) => call(`/api/rooms/${who.roomId}/tick`, { token: who.token, ...(pose ? { pose } : {}), commands });
  let partner;
  const ready = () => tick(partner, seated({ position: [...ROOFTOP_SEATS[2].position] }));
  const createPair = async () => { const self = await create(); partner = await join(self); await ready(); return self; };
  return { store, call, create, createPair, ready, join, tick, advance: ms => { time += ms; }, get time() { return time; } };
}

test('fireworks interaction anchor matches the actual roof seat, with feet on its floor', () => {
  const previousDocument = globalThis.document, oldColliders = colliders.slice(), oldInteractives = interactives.slice(), oldLevel = collisionLevel.current;
  const noop = () => {}, context = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'measureText') return () => ({ width: 100 });
    if (['createLinearGradient', 'createRadialGradient'].includes(key)) return () => ({ addColorStop: noop });
    return noop;
  } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  const scene = new THREE.Scene();
  try {
    buildCabin(scene, { toast: noop });
    const roof = buildRoof(scene, { toast: noop });
    const terraceSeat = roof.seats.find(seat => seat.id === 'terrace-right');
    assert.ok(Math.abs(FIREWORKS_SEAT[0] - terraceSeat.pos.x) < 1e-9);
    assert.ok(Math.abs(FIREWORKS_SEAT[2] - terraceSeat.pos.z) < 1e-9);
    assert.equal(FIREWORKS_SEAT[1], DOME.floorY);
    assert.ok(terraceSeat.pos.y > FIREWORKS_SEAT[1], 'seat camera height must not be sent as avatar feet');
  } finally {
    scene.traverse(object => { object.geometry?.dispose(); for (const material of [object.material].flat()) material?.dispose(); });
    colliders.splice(0, colliders.length, ...oldColliders);
    interactives.splice(0, interactives.length, ...oldInteractives);
    collisionLevel.current = oldLevel;
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
  }
});

test('only an active seated visitor within .4 metres of an outdoor chair can start fireworks', async () => {
  const h = harness(), a = await h.createPair();
  const cases = [
    [{ ...defaultPose(), seated: true }, 'wrong_zone'],
    [seated({ zone: 'space' }), 'wrong_zone'],
    [seated({ seated: false }), 'not_seated'],
    [seated({ active: false }), 'inactive'],
    [seated({ position: [FIREWORKS_SEAT[0] + .401, FIREWORKS_SEAT[1], FIREWORKS_SEAT[2]] }), 'out_of_reach'],
  ];
  for (const [i, [pose, error]] of cases.entries()) {
    const r = await h.tick(a, pose, [command(i + 1)]);
    assert.equal(r.status, 200); assert.deepEqual(r.body.acks, [{ id: i + 1, ok: false, error }]);
    assert.equal(r.body.world.fireworks, null);
  }
  const r = await h.tick(a, seated({ position: [FIREWORKS_SEAT[0] + .399, FIREWORKS_SEAT[1], FIREWORKS_SEAT[2]] }), [command(cases.length + 1)]);
  assert.equal(r.body.acks[0].ok, true); assert.equal(r.body.world.fireworks.startAt, h.time);
});

test('simultaneous starts use one CAS-selected show and never move the other visitor', async () => {
  const h = harness(), a = await h.create(), b = await h.join(a);
  const peerPose = seated({ position: [...ROOFTOP_SEATS[2].position] });
  await h.tick(a, seated()); await h.tick(b, peerPose);
  const [left, right] = await Promise.all([h.tick(a, seated(), [command(1)]), h.tick(b, peerPose, [command(1)])]);
  for (const r of [left, right]) { assert.equal(r.status, 200); assert.equal(r.body.acks[0].ok, true); }
  const show = left.body.world.fireworks;
  assert.deepEqual(right.body.world.fireworks, show);
  assert.equal(show.startAt, h.time); assert.equal(show.duration, 44); assert.equal(typeof show.id, 'string');
  const outside = { ...defaultPose(), zone: 'space', position: [20, 10, 4] };
  await h.tick(b, outside);
  const again = await h.tick(a, seated(), [command(2)]);
  assert.deepEqual(again.body.world.fireworks, show);
  assert.deepEqual(again.body.players.find(p => p.id === b.selfId).pose, outside);
  assert.equal(again.body.world.quest.stage, 'meet-fox', 'fireworks do not advance the planet story');
});

test('idempotent retries never restart a show, even after its 44-second lifetime', async () => {
  const h = harness(), a = await h.createPair();
  const first = await h.tick(a, seated(), [command(1)]), show = first.body.world.fireworks;
  h.advance(5_000);
  const retry = await h.tick(a, seated(), [command(1)]);
  assert.deepEqual(retry.body.acks, first.body.acks); assert.deepEqual(retry.body.world.fireworks, show);
  h.advance(60_000);
  const expiredRetry = await h.tick(a, seated(), [command(1)]);
  assert.deepEqual(expiredRetry.body.acks, first.body.acks); assert.deepEqual(expiredRetry.body.world.fireworks, show);
  const stored = await h.store.read(a.roomId);
  assert.equal(stored.players[0].lastCommandId, 1); assert.equal(stored.players[0].ackHistory.length, 1);
});

test('server wall clock defines duration and replay boundary; elapsed time is not accumulated per tick', async () => {
  const h = harness(), a = await h.createPair();
  assert.equal(a.serverNow, h.time); assert.equal(a.world.fireworks, null);
  const started = await h.tick(a, seated(), [command(1)]), show = started.body.world.fireworks;
  h.advance(FIREWORKS_DURATION * 1000 - 1);
  const before = await h.tick(a, seated(), [command(2)]);
  assert.equal(before.body.serverNow, show.startAt + 43_999); assert.deepEqual(before.body.world.fireworks, show);
  h.advance(1); await h.ready();
  const boundary = await h.tick(a, seated(), [command(3)]);
  assert.notEqual(boundary.body.world.fireworks.id, show.id);
  assert.equal(boundary.body.world.fireworks.startAt, show.startAt + 44_000);
  assert.equal(boundary.body.world.fireworks.duration, 44);
  h.advance(44_001);
  const observed = await h.tick(a, seated());
  assert.deepEqual(observed.body.world.fireworks, boundary.body.world.fireworks, 'polling only observes: no automatic replay');
  assert.equal(observed.body.serverNow, h.time);
});

test('fireworks timestamps, duration, IDs and state cannot be supplied by clients', async () => {
  const h = harness(), a = await h.createPair();
  for (const extra of [{ startAt: 0 }, { duration: 999 }, { value: true }, { target: 'rose' }, { position: [0, 0, 0, 0] }]) {
    const r = await h.tick(a, seated(), [{ ...command(1), ...extra }]);
    assert.equal(r.status, 400);
  }
  for (const extra of [{ serverNow: 1 }, { world: { fireworks: { id: 'client', startAt: 1, duration: 1 } } }]) {
    const r = await h.call(`/api/rooms/${a.roomId}/tick`, { token: a.token, pose: seated(), commands: [command(1)], ...extra });
    assert.equal(r.status, 400);
  }
  const started = await h.tick(a, seated(), [command(1)]);
  assert.equal(started.body.acks[0].ok, true); assert.equal(started.body.world.fireworks.startAt, h.time);
});

test('a legacy persisted room without fireworks exposes null and can start normally', async () => {
  const h = harness(), a = await h.create(), original = await h.store.read(a.roomId);
  const legacy = structuredClone(original); delete legacy.world.fireworks; legacy.revision++;
  assert.equal(await h.store.compareAndSwap(a.roomId, original.revision, legacy), true);
  const b = await h.join(a);
  assert.equal(b.world.fireworks, null); assert.equal(b.serverNow, h.time);
  h.advance(250); await h.tick(a, seated({ position: [...ROOFTOP_SEATS[2].position] }));
  const result = await h.tick(b, seated(), [command(1)]);
  assert.equal(result.body.acks[0].ok, true); assert.equal(result.body.world.fireworks.startAt, h.time);
  const observed = await h.tick(a, defaultPose());
  assert.deepEqual(observed.body.world.fireworks, result.body.world.fireworks);
  assert.equal(observed.body.players.find(p => p.id === a.selfId).pose.zone, 'cabin');
});

test('a new shared show waits for a present active seated partner, while an existing show remains joinable', async () => {
  const h = harness(), a = await h.create();
  let id = 0;
  const request = () => h.tick(a, seated(), [command(++id)]);
  assert.equal((await request()).body.acks[0].error, 'waiting_partner');
  const b = await h.join(a);
  for (const pose of [defaultPose(), seated({ seated: false }), seated({ active: false }), seated({ zone: 'transit' }), seated({ position: [-18, 7.66, 10] })]) {
    await h.tick(b, pose);
    const r = await request(); assert.equal(r.body.acks[0].error, 'waiting_partner'); assert.equal(r.body.world.fireworks, null);
  }
  await h.tick(b, seated({ position: [...ROOFTOP_SEATS[2].position] }));
  const started = await request(); assert.equal(started.body.acks[0].ok, true);
  await h.tick(b, defaultPose());
  assert.deepEqual((await request()).body.world.fireworks, started.body.world.fireworks, 'a standing partner does not abort a show already running');
  h.advance(44_000);
  assert.equal((await request()).body.acks[0].error, 'waiting_partner');
  await h.tick(b, seated({ position: [...ROOFTOP_SEATS[2].position] }));
  h.advance(25_000);
  assert.equal((await request()).body.acks[0].error, 'waiting_partner', 'an expired presence cannot launch the next show');
});

test('outdoor eligibility accepts old outdoor poses but rejects indoor, spoofed and displaced seats', () => {
  assert.deepEqual(FIREWORKS_SEATS.map(seat => seat.id), ['terrace-left', 'terrace-right']);
  for (const seat of FIREWORKS_SEATS) {
    const pose = seated({ position: [...seat.position], seatId: seat.id });
    assert.equal(isFireworksSeatPose(pose), true);
    const legacy = { ...pose }; delete legacy.seatId;
    assert.equal(isFireworksSeatPose(legacy), true);
    for (const changes of [{ seatId: 'garden-left' }, { seatId: 'unknown' }, { active: false }, { seated: false }, { zone: 'transit' }, { position: [seat.position[0], seat.position[1] + .351, seat.position[2]] }, { position: [seat.position[0], seat.position[1], seat.position[2] + .401] }, { position: [NaN, 7.66, -1.65] }]) assert.equal(isFireworksSeatPose({ ...pose, ...changes }), false);
  }
  for (const seat of ROOFTOP_SEATS.filter(seat => seat.kind === 'garden')) {
    assert.equal(isFireworksSeatPose(seated({ position: [...seat.position], seatId: seat.id })), false);
    assert.equal(isFireworksSeatPose(seated({ position: [...seat.position] })), false);
  }
});

test('both indoor and mixed indoor/outdoor pairs are refused, including legacy poses and live-show joining', async () => {
  const indoor = ROOFTOP_SEATS.filter(seat => seat.kind === 'garden');
  for (const legacy of [false, true]) for (const [own, peer, error] of [
    [indoor[0], indoor[1], 'out_of_reach'],
    [indoor[0], FIREWORKS_SEATS[0], 'out_of_reach'],
    [FIREWORKS_SEATS[0], indoor[1], 'waiting_partner'],
  ]) {
    const h = harness(), a = await h.create(), b = await h.join(a);
    const pose = seat => seated({ position: [...seat.position], ...(legacy ? {} : { seatId: seat.id }) });
    await h.tick(b, pose(peer));
    const denied = await h.tick(a, pose(own), [command(1)]);
    assert.equal(denied.body.acks[0].error, error); assert.equal(denied.body.world.fireworks, null);
    // Reaching the outdoor pair is the only change needed to start normally.
    await h.tick(b, pose(FIREWORKS_SEATS[1]));
    const started = await h.tick(a, pose(FIREWORKS_SEATS[0]), [command(2)]);
    assert.equal(started.body.acks[0].ok, true);
    const interiorJoin = await h.tick(a, pose(indoor[0]), [command(3)]);
    assert.equal(interiorJoin.body.acks[0].error, 'out_of_reach');
    assert.deepEqual(interiorJoin.body.world.fireworks, started.body.world.fireworks);
  }
});
