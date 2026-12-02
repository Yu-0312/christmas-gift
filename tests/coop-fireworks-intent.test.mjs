import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoopFireworksIntent } from '../src/coop-fireworks.js';
import { CoopClient } from '../src/coop-client.js';

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
function fixture() {
  const calls = [], notices = [];
  let eligible = true;
  const client = { active: true, online: false, generation: 1, session: { roomId: 'one', selfId: 'self' },
    command(type) { let resolve; const promise = new Promise(done => { resolve = done; }); calls.push({ type, resolve }); return promise; },
  };
  const intent = createCoopFireworksIntent({ client, canStart: () => eligible,
    onWaiting: () => notices.push('waiting'), onDenied: ack => notices.push(ack.error),
  });
  return { client, intent, calls, notices, eligible(value) { eligible = value; } };
}

test('sitting offline retains one intent and reconnecting sends it exactly once', async () => {
  const f = fixture(), first = f.intent.request();
  assert.equal(f.intent.request(), first); assert.deepEqual(f.notices, ['waiting']); assert.equal(f.calls.length, 0);
  f.client.online = true;
  f.intent.connected(); f.intent.connected(); f.intent.request();
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].type, 'fireworks');
  f.calls[0].resolve({ id: 1, ok: true });
  // Real CoopClient emits connected in the same turn as resolving the ack.
  f.intent.connected();
  assert.deepEqual(await first, { id: 1, ok: true }); assert.equal(f.calls.length, 1); assert.equal(f.intent.pending, false);
});

test('standing or leaving before reconnection cancels the pending start', async () => {
  for (const exit of ['stand', 'leave']) {
    const f = fixture(), pending = f.intent.request();
    if (exit === 'stand') f.eligible(false); else f.client.session = null;
    f.client.online = true; f.intent.connected();
    assert.deepEqual(await pending, { ok: false, error: 'cancelled' }); assert.equal(f.calls.length, 0);
  }
  const f = fixture(), pending = f.intent.request(); f.intent.cancel(); f.client.online = true; f.intent.connected();
  assert.deepEqual(await pending, { ok: false, error: 'cancelled' }); assert.equal(f.calls.length, 0);
});

test('standing then sitting while a command is in flight reuses its result without a second sequence', async () => {
  const f = fixture(); f.client.online = true;
  const cancelled = f.intent.request(); f.intent.cancel();
  const seatedAgain = f.intent.request();
  assert.notEqual(seatedAgain, cancelled); assert.equal(f.calls.length, 1);
  f.calls[0].resolve({ id: 1, ok: true });
  assert.deepEqual(await cancelled, { ok: false, error: 'cancelled' });
  assert.deepEqual(await seatedAgain, { id: 1, ok: true }); assert.equal(f.calls.length, 1);
});

test('a denied old seat command can be replaced only by a new still-valid seating intent', async () => {
  const f = fixture(); f.client.online = true;
  const old = f.intent.request(); f.intent.cancel(); const fresh = f.intent.request();
  f.calls[0].resolve({ id: 1, ok: false, error: 'not_seated' }); await flush();
  assert.equal(f.calls.length, 2); assert.deepEqual(f.notices, []);
  f.calls[1].resolve({ id: 2, ok: true }); await fresh; await old;
  const final = f.intent.request(); f.calls[2].resolve({ id: 3, ok: false, error: 'out_of_reach' });
  assert.equal((await final).ok, false); assert.deepEqual(f.notices, ['out_of_reach']);
  f.intent.connected(); assert.equal(f.calls.length, 3, 'semantic denial is not an automatic retry loop');
});

test('old-room responses cannot settle or erase a new room or resumed-session intent', async () => {
  for (const sameRoom of [false, true]) {
    const f = fixture(); f.client.online = true;
    const old = f.intent.request(); f.intent.cancel();
    f.client.generation++; f.client.session = { roomId: sameRoom ? 'one' : 'two', selfId: 'self' };
    f.client.online = false; const fresh = f.intent.request();
    f.calls[0].resolve({ ok: false, error: 'left' }); await flush();
    assert.equal(f.intent.pending, true); assert.equal(f.calls.length, 1);
    f.client.online = true; f.intent.connected(); assert.equal(f.calls.length, 2);
    f.calls[1].resolve({ id: 1, ok: true });
    assert.deepEqual(await old, { ok: false, error: 'cancelled' }); assert.deepEqual(await fresh, { id: 1, ok: true });
  }
});

test('real CoopClient retries a lost reply with one sequence and connected reentry adds no extra command', async t => {
  const requests = []; let intent;
  const client = new CoopClient({ getPose: () => ({ zone: 'roof', seated: true }),
    onStatus(kind) { if (kind === 'connected') intent.connected(); },
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body); requests.push(body);
      if (requests.length === 1) throw new Error('reply lost');
      return { ok: true, json: async () => ({ acks: [{ id: 1, ok: true }], world: { fireworks: { id: 'show', startAt: 1000, duration: 44 } } }) };
    },
  });
  t.after(() => client.clear());
  client.session = { roomId: 'one', selfId: 'self', token: 'private' }; client.online = true;
  intent = createCoopFireworksIntent({ client, canStart: () => true });
  const pending = intent.request(); clearTimeout(client.timer);
  await client.tick(); clearTimeout(client.timer);
  assert.equal(client.online, false); assert.equal(client.nextId, 2); assert.equal(client.pending.length, 1);
  await client.tick(); clearTimeout(client.timer);
  assert.deepEqual(await pending, { id: 1, ok: true });
  assert.deepEqual(requests.map(r => r.commands), [[{ type: 'fireworks', id: 1 }], [{ type: 'fireworks', id: 1 }]]);
  assert.equal(client.pending.length, 0); assert.equal(client.nextId, 2);
});
