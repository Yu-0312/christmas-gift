import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCabin } from '../src/cabin.js';
import { buildRoof } from '../src/roof.js';
import { DOME, HULL } from '../src/ship.js';
import { Player } from '../src/player.js';
import { colliders } from '../src/util.js';
import { cleanPose, defaultPose, ROOF_BOUNDS } from '../server/coop-protocol.js';
import { handleCoopRequest } from '../server/coop-api.js';
import { MemoryStore } from '../server/stores.js';

test('actual greenhouse exit and hull walkways stay connected beyond the dome footprint', async () => {
  const previousDocument = globalThis.document, originalColliders = colliders.slice(), noop = () => {};
  const context = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'measureText') return () => ({ width: 100 });
    if (['createLinearGradient', 'createRadialGradient'].includes(key)) return () => ({ addColorStop: noop });
    return noop;
  } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  try {
    colliders.length = 0;
    const scene = new THREE.Scene();
    buildCabin(scene, { toast: noop });
    buildRoof(scene, { toast: noop });
    assert.ok(colliders.filter(c => c.level === 1).length > 40, 'use the authored geometry collision set');
    for (const [key, value] of Object.entries({ x0: HULL.x0 + .6, x1: HULL.x1 - .6, z0: HULL.z0 + .6, z1: HULL.z1 - .6, floorY: DOME.floorY })) {
      assert.ok(Math.abs(ROOF_BOUNDS[key] - value) < 1e-9, `protocol ${key} matches the hull railing/floor`);
    }

    const player = Object.assign(Object.create(Player.prototype), {
      pos: new THREE.Vector3(DOME.x + DOME.len / 2 + 2.6, 0, DOME.z),
      vel: new THREE.Vector3(), level: 1,
    });
    const store = new MemoryStore();
    const call = async (path, body) => {
      const response = await handleCoopRequest(new Request(`https://gift.example${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      }), { store });
      return { status: response.status, body: await response.json() };
    };
    const created = await call('/api/rooms', { name: '甲板旅人', style: 'boy' });
    assert.equal(created.status, 201);
    const { roomId, token, selfId } = created.body;
    // Walk from the real roof landing to the east rail, then both outer decks.
    // Each point used to fail the smaller x/z bounds, despite being reachable.
    for (const [x, z] of [[19.1, 4.5], [19.1, 12.5], [-5.8, 12.5], [19.1, 12.5], [19.1, -3.5]]) {
      const start = player.pos.clone(), end = new THREE.Vector3(x, 0, z);
      const steps = Math.ceil(start.distanceTo(end) / .04);
      for (let step = 1; step <= steps; step++) {
        const intended = start.clone().lerp(end, step / steps);
        player.pos.copy(intended); player.collide();
        assert.ok(player.pos.distanceTo(intended) < 1e-8, `actual colliders allow route to ${x},${z}`);
        cleanPose({ ...defaultPose(), zone: 'roof', position: [player.pos.x, DOME.floorY, player.pos.z] });
      }
      const position = [player.pos.x, DOME.floorY, player.pos.z];
      const tick = await call(`/api/rooms/${roomId}/tick`, { token, pose: { ...defaultPose(), zone: 'roof', position }, commands: [] });
      assert.equal(tick.status, 200, `walkable deck ${x},${z} must not enter reconnecting`);
      assert.deepEqual(tick.body.players.find(p => p.id === selfId).pose.position, position);
    }
    for (const position of [[HULL.x1, DOME.floorY, DOME.z], [0, DOME.floorY, HULL.z0], [0, DOME.floorY, HULL.z1], [0, 0, DOME.z]]) {
      assert.throws(() => cleanPose({ ...defaultPose(), zone: 'roof', position }), error => error.code === 'pose_bounds', 'off-deck and wrong-floor poses remain rejected');
    }
  } finally {
    colliders.splice(0, colliders.length, ...originalColliders);
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
