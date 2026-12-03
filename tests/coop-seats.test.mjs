import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { handleCoopRequest } from '../server/coop-api.js';
import { MemoryStore } from '../server/stores.js';
import { defaultPose, PRESENCE_TTL, ROOM_TTL } from '../server/coop-protocol.js';
import { ROOFTOP_SEATS } from '../src/roof-layout.js';
import { installCoop } from '../src/coop.js';
import { createQuestState } from '../src/quest.js';
import { state } from '../src/util.js';

const seated = seat => ({ ...defaultPose(), zone: 'roof', position: [...seat.position], seated: true, seatId: seat.id });
const standing = () => ({ ...defaultPose(), zone: 'roof', position: [7.7, 7.66, .2] });
const fireworks = id => ({ id, type: 'fireworks' });

class RacingStore extends MemoryStore {
  arm() { this.reads = 0; this.failedWrites = 0; this.gate = new Promise(resolve => { this.release = resolve; }); }
  async read(id) {
    const snapshot = await super.read(id);
    if (this.gate && this.reads < 2) {
      if (++this.reads === 2) this.release();
      await this.gate;
    }
    return snapshot;
  }
  async compareAndSwap(...args) {
    const success = await super.compareAndSwap(...args);
    if (!success) this.failedWrites++;
    return success;
  }
}

function server() {
  const store = new RacingStore(); let now = 1_800_000_000_000;
  const fetch = (url, options = {}) => handleCoopRequest(new Request(new URL(url, 'https://gift.example'), options), { store, now: () => now, crypto: webcrypto });
  const call = async (path, body) => {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const create = async () => { const result = await call('/api/rooms', { name: '小王', style: 'boy' }); assert.equal(result.status, 201); return result.body; };
  const join = async room => { const result = await call(`/api/rooms/${room.roomId}/join`, { name: '依依', style: 'girl' }); assert.equal(result.status, 200); return result.body; };
  const tick = (who, pose, commands = []) => call(`/api/rooms/${who.roomId}/tick`, { token: who.token, pose, commands });
  return { store, fetch, call, create, join, tick, advance(ms) { now += ms; } };
}

test('all legacy seats accept canonical feet but only the two outdoor chairs can start fireworks', async () => {
  for (const seat of ROOFTOP_SEATS) {
    const h = server(), self = await h.create(), peer = await h.join(self);
    const companion = ROOFTOP_SEATS.find(candidate => candidate.kind === 'terrace' && candidate.id !== seat.id);
    await h.tick(peer, seated(companion));
    const pose = seated(seat); pose.position[0] += .05;
    const response = await h.tick(self, pose, [fireworks(1)]);
    assert.equal(response.status, 200);
    assert.equal(response.body.acks[0].ok, seat.kind === 'terrace');
    if (seat.kind === 'garden') { assert.equal(response.body.acks[0].error, 'out_of_reach'); assert.equal(response.body.world.fireworks, null); }
    const accepted = response.body.players.find(player => player.id === self.selfId).pose;
    assert.equal(accepted.seatId, seat.id); assert.deepEqual(accepted.position, seat.position);
    assert.equal(accepted.seated, true); assert.equal(response.body.seatConflict, undefined);
  }
});

test('unknown, displaced, wrong-floor and non-seated seat claims are invalid, and standing visitors cannot start a show', async () => {
  const h = server(), self = await h.create(), seat = ROOFTOP_SEATS[2];
  for (const changes of [
    { seatId: 'invented-chair' }, { seatId: 1 }, { seated: false }, { zone: 'space' },
    { position: [seat.position[0] + .401, seat.position[1], seat.position[2]] },
    { position: [seat.position[0], seat.position[1] + seat.eyeHeight, seat.position[2]] },
  ]) assert.equal((await h.tick(self, { ...seated(seat), ...changes })).status, 400);
  const stood = await h.tick(self, standing(), [fireworks(1)]);
  assert.equal(stood.status, 200); assert.equal(stood.body.acks[0].error, 'not_seated');
  const far = await h.tick(self, { ...standing(), position: [-18, 7.66, 10], seated: true }, [fireworks(2)]);
  assert.equal(far.body.acks[0].error, 'out_of_reach'); assert.equal(far.body.world.fireworks, null);
});

test('two simultaneous claims of the same chair are resolved inside CAS, with one seat owner and a recoverable loser', async () => {
  const h = server(), a = await h.create(), b = await h.join(a), seat = ROOFTOP_SEATS[2];
  // Both contenders previously sent a transition pose. A rejected claim must
  // return a standing roof pose rather than leave either avatar in transit.
  await h.tick(a, { ...standing(), zone: 'transit' }); await h.tick(b, { ...standing(), zone: 'transit' });
  h.store.arm();
  const responses = await Promise.all([h.tick(a, seated(seat), [fireworks(1)]), h.tick(b, seated(seat), [fireworks(1)])]);
  assert.ok(h.store.failedWrites >= 1, 'the fixture really forced both requests to read the same revision');
  const room = await h.store.read(a.roomId);
  const owners = room.players.filter(player => player.pose.seated && player.pose.seatId === seat.id);
  assert.equal(owners.length, 1);
  const winner = owners[0], loser = room.players.find(player => player.id !== winner.id);
  for (const response of responses) assert.equal(response.status, 200, 'a seat conflict must not become a reconnect loop');
  const accepted = responses.find(response => response.body.selfId === winner.id);
  const denied = responses.find(response => response.body.selfId === loser.id);
  assert.equal(accepted.body.acks[0].error, 'waiting_partner'); assert.equal(accepted.body.seatConflict, undefined);
  assert.deepEqual(denied.body.seatConflict, { seatId: seat.id, occupiedBy: winner.id });
  assert.equal(denied.body.acks[0].error, 'not_seated'); assert.equal(loser.pose.zone, 'roof');
  assert.equal(loser.pose.seated, false); assert.equal(loser.pose.seatId, null);
  assert.notDeepEqual(loser.pose.position, winner.pose.position);
  const identity = loser.id === a.selfId ? a : b;
  const next = await h.tick(identity, seated(ROOFTOP_SEATS[3]), [fireworks(2)]);
  assert.equal(next.status, 200); assert.equal(next.body.acks[0].ok, true);
  assert.equal(next.body.seatConflict, undefined);
  assert.equal(accepted.body.world.fireworks, null); assert.ok(next.body.world.fireworks, 'taking the other chair starts the first paired show');
});

test('two different chairs can be claimed concurrently while fireworks remain one shared event', async () => {
  const h = server(), a = await h.create(), b = await h.join(a); h.store.arm();
  const results = await Promise.all([h.tick(a, seated(ROOFTOP_SEATS[2]), [fireworks(1)]), h.tick(b, seated(ROOFTOP_SEATS[3]), [fireworks(1)])]);
  for (const result of results) assert.equal(result.status, 200);
  assert.equal(results.filter(result => result.body.acks[0].error === 'waiting_partner').length, 1);
  assert.equal(results.filter(result => result.body.acks[0].ok).length, 1);
  const retry = await h.tick(a, seated(ROOFTOP_SEATS[2]), [fireworks(2)]);
  assert.deepEqual(retry.body.world.fireworks, results.find(result => result.body.acks[0].ok).body.world.fireworks);
  const room = await h.store.read(a.roomId);
  assert.deepEqual(room.players.map(player => player.pose.seatId), ['terrace-left', 'terrace-right']);
});

test('standing, leaving and presence expiry release seats, and resuming cannot revive an old claim', async () => {
  for (const release of ['stand', 'leave', 'expire']) {
    const h = server(), a = await h.create(), b = await h.join(a), seat = ROOFTOP_SEATS[1];
    await h.tick(a, seated(seat));
    const blocked = await h.tick(b, seated(seat)); assert.equal(blocked.body.seatConflict?.occupiedBy, a.selfId);
    if (release === 'stand') await h.tick(a, standing());
    if (release === 'leave') await h.call(`/api/rooms/${a.roomId}/leave`, { token: a.token });
    if (release === 'expire') {
      h.advance(PRESENCE_TTL - 1);
      assert.ok((await h.tick(b, seated(seat))).body.seatConflict);
      h.advance(1);
    }
    const claimed = await h.tick(b, seated(seat)); assert.equal(claimed.status, 200); assert.equal(claimed.body.seatConflict, undefined);
    assert.equal(claimed.body.players.find(player => player.id === b.selfId).pose.seatId, seat.id);
    const resumed = await h.call(`/api/rooms/${a.roomId}/join`, { token: a.token });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.players.find(player => player.id === a.selfId).pose.seated, false);
    const lostClaim = await h.tick(a, seated(seat)); assert.equal(lostClaim.body.seatConflict?.occupiedBy, b.selfId);
    assert.equal(lostClaim.body.players.filter(player => player.pose.seated && player.pose.seatId === seat.id).length, 1);
  }
});

test('legacy seated poses remain valid and reserve their nearby chair against new clients', async () => {
  const h = server(), a = await h.create(), b = await h.join(a), seat = ROOFTOP_SEATS[2];
  const legacy = seated(seat); delete legacy.seatId;
  const original = await h.tick(a, legacy, [fireworks(1)]);
  assert.equal(original.status, 200); assert.equal(original.body.acks[0].error, 'waiting_partner');
  assert.deepEqual(original.body.players.find(player => player.id === a.selfId).pose, legacy);
  const denied = await h.tick(b, seated(seat)); assert.equal(denied.body.seatConflict?.occupiedBy, a.selfId);
  const other = await h.tick(b, seated(ROOFTOP_SEATS[3]), [fireworks(1)]);
  assert.equal(other.body.acks[0].ok, true);
});

function adapter(t, h) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const dom = new JSDOM('<!doctype html><html><body><div id="topbar"></div><button id="start">開始</button></body></html>', { url: 'https://gift.example/#tw' });
  const values = { window: dom.window, document: dom.window.document, location: dom.window.location, history: dom.window.history,
    localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage,
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, devicePixelRatio: 1, fetch: h.fetch };
  const previous = new Map(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const savedState = { ...state }; state.outside = state.zeroG = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), modes = [], toasts = [];
  const player = { vel: new THREE.Vector3(), pos: new THREE.Vector3(7.7, 7.66, .2), floorY: 7.66, yaw: .5, level: 1, keys: new Set(), setLook() {} };
  let standups = 0;
  const app = {
    started: true, atRose: false, held: null, seated: false, seatId: null, transition: null,
    getQuestState: createQuestState, applyCoopQuest() {}, toggleHold() {}, putDown() {}, resetAll() {},
    setCoopMode(value) { modes.push(value); }, clearCoopFireworks() {}, syncCoopFireworks() {},
    standUp() { standups++; this.seated = false; this.seatId = null; player.seat = null; if (this.transition?.kind === 'seat') this.transition = null; this.coop.cancelFireworks(); },
  };
  const fx = { toggleZeroG(value) { state.zeroG = value; }, toast(value) { toasts.push(value); } };
  const rosePlanet = { root: new THREE.Group(), questTargets: {}, scale: 12.5 };
  const coop = installCoop({ app, scene, camera, player, walker: {}, rosePlanet, fx });
  t.after(() => {
    coop.dispose(); dom.window.close(); Object.assign(state, savedState);
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  function sit(seat) {
    app.seated = true; app.seatId = seat.id;
    player.seat = new THREE.Vector3(...seat.position); player.seat.y += seat.eyeHeight;
  }
  return { app, player, coop, modes, toasts, sit, get standups() { return standups; } };
}

test('the adapter sends seat feet and a fixed seated yaw, not camera height or look-around yaw', t => {
  const h = server(), f = adapter(t, h);
  for (const seat of ROOFTOP_SEATS) {
    f.sit(seat); f.player.yaw = 1.2;
    const pose = f.coop.client.getPose();
    assert.equal(pose.seatId, seat.id); assert.deepEqual(pose.position, seat.position);
    const expected = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, seat.yaw + Math.PI);
    assert.deepEqual(pose.quaternion, expected.toArray());
    f.player.yaw = -1.4; assert.deepEqual(f.coop.client.getPose().quaternion, pose.quaternion);
  }
  f.app.transition = { kind: 'seat' };
  const travelling = f.coop.client.getPose(); assert.equal(travelling.zone, 'transit'); assert.equal(travelling.seatId, undefined);
});

test('a real rejected tick stands the losing client up, cancels its show intent and does not enter reconnecting', async t => {
  const h = server(), owner = await h.create(), seat = ROOFTOP_SEATS[2];
  await h.tick(owner, seated(seat));
  const f = adapter(t, h); await f.coop.client.connect({ roomId: owner.roomId, name: '依依', style: 'girl' });
  assert.equal(f.coop.seatOccupant(seat.id)?.id, owner.selfId); assert.equal(f.coop.canSit(seat.id), false);
  assert.equal(f.coop.canSit(ROOFTOP_SEATS[3].id), true); assert.equal(f.coop.canSit('unknown'), false);
  f.sit(seat); const request = f.coop.fireworks(); await f.coop.client.tick();
  assert.equal((await request).error, 'cancelled'); assert.equal(f.standups, 1);
  assert.equal(f.app.seated, false); assert.equal(f.app.seatId, null); assert.equal(f.player.seat, null);
  assert.equal(f.coop.client.online, true); assert.equal(f.coop.active, true);
  assert.equal(f.toasts.filter(text => text.includes('座位剛被對方')).length, 1);
  await f.coop.client.tick(); assert.equal(f.standups, 1, 'the acknowledged conflict does not repeatedly eject the player');
  f.sit(ROOFTOP_SEATS[3]); await f.coop.client.tick();
  assert.equal(f.coop.seatOccupant(ROOFTOP_SEATS[3].id)?.id, f.coop.client.session.selfId);
  assert.equal(f.coop.canSit(ROOFTOP_SEATS[3].id), true, 'a stale self-owned snapshot cannot block the player from their own seat');
});

test('a delayed conflict for an old seat cannot eject a later seat, while a matching transition is cancelled safely', async t => {
  const h = server(), f = adapter(t, h); await f.coop.client.connect({ name: '依依', style: 'girl' });
  const original = f.coop.client.snapshot;
  f.sit(ROOFTOP_SEATS[3]);
  f.coop.client.accept({ ...original, seatConflict: { seatId: ROOFTOP_SEATS[2].id, occupiedBy: 'peer' } });
  assert.equal(f.standups, 0); assert.equal(f.app.seatId, ROOFTOP_SEATS[3].id);
  f.app.transition = { kind: 'seat' };
  f.coop.client.accept({ ...original, seatConflict: { seatId: ROOFTOP_SEATS[3].id, occupiedBy: 'peer' } });
  assert.equal(f.standups, 1); assert.equal(f.app.transition, null);
  assert.equal(f.coop.client.getPose().zone, 'roof'); assert.equal(f.coop.client.getPose().seated, false);
});

test('co-op mode follows the local session through join, reconnect, peer departure, leave, resume and expiry', async t => {
  const h = server(), f = adapter(t, h);
  assert.deepEqual(f.modes, [false]);
  const self = await f.coop.client.connect({ name: '小王', style: 'boy' });
  assert.deepEqual(f.modes, [false, true]);
  const peer = await h.join(self); await f.coop.client.tick();
  f.coop.client.fetchImpl = async () => { throw new Error('temporary outage'); };
  await f.coop.client.tick(); assert.equal(f.coop.client.online, false); assert.deepEqual(f.modes, [false, true]);
  f.coop.client.fetchImpl = h.fetch; await f.coop.client.tick();
  await h.call(`/api/rooms/${self.roomId}/leave`, { token: peer.token }); await f.coop.client.tick();
  assert.equal(f.coop.client.snapshot.players.length, 1); assert.deepEqual(f.modes, [false, true], 'NPC stays hidden while our room session survives');
  await f.coop.client.leave(); assert.deepEqual(f.modes, [false, true, false]);
  await f.coop.client.connect({ roomId: self.roomId, resume: true, name: '小王', style: 'boy' });
  assert.deepEqual(f.modes, [false, true, false, true]);
  h.advance(ROOM_TTL); await f.coop.client.tick();
  assert.equal(f.coop.active, false); assert.deepEqual(f.modes, [false, true, false, true, false]);
});

test('a client observing its partner-started show never automatically replays it at the end', async t => {
  const h = server(), owner = await h.create(), f = adapter(t, h);
  await f.coop.client.connect({ roomId: owner.roomId, name: '依依', style: 'girl' });
  f.sit(ROOFTOP_SEATS[3]); await f.coop.client.tick();
  assert.equal(f.coop.client.pending.length, 0, 'one seated visitor waits');
  const start = await h.tick(owner, seated(ROOFTOP_SEATS[2]), [fireworks(1)]);
  assert.equal(start.body.acks[0].ok, true);
  await f.coop.client.tick();
  assert.equal(f.coop.client.pending.length, 0, 'the observer only joins the current show');
  h.advance(72_001);
  await h.tick(owner, seated(ROOFTOP_SEATS[2])); await f.coop.client.tick();
  assert.equal(f.coop.client.pending.length, 0, 'finishing the current show does not enqueue a replay');
  assert.deepEqual(f.coop.client.snapshot.world.fireworks, start.body.world.fireworks);
});

test('a stale paired snapshot may be denied, then automatically retries once the partner actually sits again', async t => {
  const h = server(), owner = await h.create();
  await h.tick(owner, seated(ROOFTOP_SEATS[2]));
  const f = adapter(t, h); await f.coop.client.connect({ roomId: owner.roomId, name: '依依', style: 'girl' });
  f.sit(ROOFTOP_SEATS[3]); const intent = f.coop.fireworks();
  await h.tick(owner, standing()); await f.coop.client.tick();
  assert.equal((await intent).error, 'waiting_partner'); assert.equal(f.app.seated, true);
  assert.equal(f.coop.client.pending.length, 0);
  await h.tick(owner, seated(ROOFTOP_SEATS[2])); await f.coop.client.tick();
  assert.equal(f.coop.client.pending.length, 1, 'fresh paired snapshot queues one retry');
  await f.coop.client.tick();
  assert.ok(f.coop.client.snapshot.world.fireworks); assert.equal(f.coop.client.pending.length, 0);
  await f.coop.client.tick(); assert.equal(f.coop.client.pending.length, 0);
});

test('remote shadows stay idle at rest but refresh for turning, seated changes and stationary waves', async t => {
  const h = server(), peer = await h.create(), f = adapter(t, h);
  await h.tick(peer, standing());
  await f.coop.client.connect({ roomId: peer.roomId, name: '依依', style: 'girl' });
  f.coop.update(.2, 1); state.shadowDirty = false;
  f.coop.update(.2, 1.2); assert.equal(state.shadowDirty, false, 'idle shadows can be reused');
  await h.tick(peer, { ...standing(), quaternion: [0, 0, 0, 1] }); await f.coop.client.tick();
  f.coop.update(.2, 1.4); assert.equal(state.shadowDirty, true, 'rotation changes the shadow without changing position');
  await h.tick(peer, seated(ROOFTOP_SEATS[2])); await f.coop.client.tick();
  state.shadowDirty = false; f.coop.update(1, 1.6); assert.equal(state.shadowDirty, true);
  await h.tick(peer, { ...seated(ROOFTOP_SEATS[2]), wave: true }); await f.coop.client.tick();
  state.shadowDirty = false; f.coop.update(1, 1.8); assert.equal(state.shadowDirty, true);
  state.shadowDirty = false; f.coop.update(.2, 2); assert.equal(state.shadowDirty, true, 'an ongoing stationary wave continues moving the shadow');
  await h.tick(peer, seated(ROOFTOP_SEATS[2])); await f.coop.client.tick();
  state.shadowDirty = false; f.coop.update(.2, 2.2); assert.equal(state.shadowDirty, true, 'the final resting arm pose replaces the waving shadow');
});

test('the client never requests a show for an indoor seat or treats an indoor peer as ready', async t => {
  const h = server(), owner = await h.create();
  await h.tick(owner, seated(ROOFTOP_SEATS[2]));
  const f = adapter(t, h); await f.coop.client.connect({ roomId: owner.roomId, name: '依依', style: 'girl' });
  f.sit(ROOFTOP_SEATS[1]);
  assert.equal((await f.coop.fireworks()).error, 'not_seated');
  await f.coop.client.tick();
  assert.equal(f.coop.client.pending.length, 0); assert.equal(f.coop.client.snapshot.world.fireworks, null);
  f.app.standUp(); await h.tick(owner, seated(ROOFTOP_SEATS[0])); f.sit(ROOFTOP_SEATS[3]);
  await f.coop.client.tick();
  assert.equal(f.coop.peerSeated(), false); assert.equal(f.coop.client.pending.length, 0);
  const oldIndoor = seated(ROOFTOP_SEATS[0]); delete oldIndoor.seatId;
  await h.tick(owner, oldIndoor); await f.coop.client.tick();
  assert.equal(f.coop.peerSeated(), false); assert.equal(f.coop.client.pending.length, 0);
  const oldOutdoor = seated(ROOFTOP_SEATS[2]); delete oldOutdoor.seatId;
  await h.tick(owner, oldOutdoor); await f.coop.client.tick();
  assert.equal(f.coop.peerSeated(), true); assert.equal(f.coop.client.pending.length, 1);
  await f.coop.client.tick(); assert.ok(f.coop.client.snapshot.world.fireworks);
});
