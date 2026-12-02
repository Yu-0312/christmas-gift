import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { CoopClient } from '../src/coop-client.js';
import { createCoopUI } from '../src/coop-ui.js';

const ROOM = 'test_room_12345678', TOKEN = 'test-private-player-token-not-an-invite';
const pose = { zone: 'cabin', position: [0, 0, 2], quaternion: [0, 0, 0, 1], speed: 0, seated: false, wave: false, active: true };
const snapshot = (extra = {}) => ({ roomId: ROOM, selfId: 'self', players: [{ id: 'self', name: '旅人', style: 'girl', pose }], world: {}, acks: [], ...extra });

// Script only the HTTP boundary: the real client owns scheduling, retries,
// command IDs and promise resolution. Tests do not emulate server game rules.
function harness(t, { dom = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const globals = ['window', 'document', 'location', 'history', 'sessionStorage', 'localStorage', 'navigator'];
  const original = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const browser = dom ? new JSDOM('<!doctype html><html><head></head><body><div id="topbar"></div><button id="start">開始</button></body></html>', { url: 'https://gift.example/game/?theme=night#tw' }) : null;
  const stored = new Map(), copied = [];
  const storage = browser?.window.sessionStorage ?? {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: key => stored.delete(key),
  };
  const values = browser ? {
    window: browser.window, document: browser.window.document, location: browser.window.location, history: browser.window.history,
    sessionStorage: storage, localStorage: browser.window.localStorage,
    navigator: { clipboard: { writeText: async value => copied.push(value) } },
  } : { document: { hidden: false }, sessionStorage: storage };
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const requests = [], snapshots = [], statuses = [];
  const client = new CoopClient({
    origin: 'https://gift.example', getPose: () => pose,
    onSnapshot: data => snapshots.push(data), onStatus: (kind, detail) => statuses.push({ kind, detail }),
    fetchImpl: (url, options) => new Promise((resolve, reject) => requests.push({
      url, options, body: JSON.parse(options.body), reject,
      respond(data, status = 200) { resolve({ ok: status >= 200 && status < 300, status, json: async () => data }); },
    })),
  });
  t.after(() => {
    client.clear(); browser?.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return { client, requests, snapshots, statuses, storage, copied, document: browser?.window.document };
}
async function connect(h, extra = {}) {
  const result = h.client.connect({ name: '旅人', style: 'girl' });
  h.requests.at(-1).respond(snapshot({ token: TOKEN, lastCommandId: 0, ...extra }));
  await result;
}

test('a lost tick reply retries the identical command ID and resolves its command once', async t => {
  const h = harness(t); await connect(h);
  let settlements = 0;
  const ack = h.client.command('hold', { gift: 2 }).then(value => { settlements++; return value; });
  const lost = h.client.tick(), first = h.requests.at(-1);
  assert.deepEqual(first.body.pose, pose);
  assert.deepEqual(first.body.commands, [{ type: 'hold', gift: 2, id: 1 }]);
  first.reject(new TypeError('Connection lost after the request was sent')); await lost;
  assert.equal(h.client.active, true); assert.equal(h.client.online, false); assert.equal(settlements, 0);
  assert.equal(h.statuses.at(-1).kind, 'reconnecting');

  const retry = h.client.tick(), second = h.requests.at(-1);
  assert.deepEqual(second.body.commands, first.body.commands, 'retry cannot allocate a new ID for the same action');
  second.respond(snapshot({ acks: [{ id: 1, ok: true }] })); await retry;
  assert.deepEqual(await ack, { id: 1, ok: true }); assert.equal(settlements, 1);

  const next = h.client.tick(), third = h.requests.at(-1);
  assert.deepEqual(third.body.commands, [], 'acknowledged action is no longer retransmitted');
  third.respond(snapshot({ acks: [{ id: 1, ok: true }] })); await next;
  assert.equal(settlements, 1, 'duplicate acknowledgements cannot repeat the completion callback');
  assert.equal(h.client.online, true);
});

test('leaving settles pending commands and ignores an already in-flight tick response', async t => {
  const h = harness(t); await connect(h);
  const ack = h.client.command('open', { gift: 4 }), flight = h.client.tick(), oldTick = h.requests.at(-1);
  const leave = h.client.leave(), leaveRequest = h.requests.at(-1);
  assert.ok(leaveRequest.url.endsWith('/leave'));
  assert.equal(h.client.active, false);
  assert.equal((await ack).ok, false);
  leaveRequest.respond({ ok: true }); await leave;
  const snapshotsBefore = h.snapshots.length, statusesBefore = h.statuses.length;
  oldTick.respond(snapshot({ acks: [{ id: 1, ok: true }] })); await flight;
  assert.equal(h.client.active, false); assert.equal(h.client.online, false); assert.equal(h.client.snapshot, null);
  assert.equal(h.snapshots.length, snapshotsBefore); assert.equal(h.statuses.length, statusesBefore);
  assert.equal(h.statuses.at(-1).kind, 'solo');
  assert.equal(JSON.parse(h.storage.getItem('christmas-room:' + ROOM)).token, TOKEN, 'same tab can resume after leaving');
  const requestsBefore = h.requests.length; t.mock.timers.tick(10000);
  assert.equal(h.requests.length, requestsBefore, 'stale response must not restart polling');
});

test('leaving while join is pending prevents its late response from reviving a room', async t => {
  const h = harness(t);
  const connection = h.client.connect({ roomId: ROOM, name: '旅人', style: 'girl' });
  const lateJoin = h.requests.at(-1);
  await h.client.leave();
  lateJoin.respond(snapshot({ token: TOKEN }));
  // Cancellation may reject or resolve without a session; neither may attach it.
  await connection.catch(() => {});
  assert.equal(h.client.active, false); assert.equal(h.client.online, false); assert.equal(h.client.snapshot, null);
  assert.equal(h.snapshots.length, 0); assert.equal(h.statuses.at(-1).kind, 'solo');
  assert.equal(h.storage.getItem('christmas-room:' + ROOM), null);
  const requestsBefore = h.requests.length; t.mock.timers.tick(10000);
  assert.equal(h.requests.length, requestsBefore);
});

for (const [savedNextId, serverLastId, expectedId] of [[3, 27, 28], [41, 27, 28]]) {
  test(`resume continues the server sequence after ${serverLastId}, regardless of stale allocated ID ${savedNextId}`, async t => {
    const h = harness(t);
    h.storage.setItem('christmas-room:' + ROOM, JSON.stringify({ roomId: ROOM, token: TOKEN, selfId: 'self', nextId: savedNextId }));
    const connection = h.client.connect({ roomId: ROOM, name: '旅人', style: 'girl', resume: true });
    const join = h.requests.at(-1);
    assert.equal(join.body.token, TOKEN, 'resume authenticates with this tab’s token');
    join.respond(snapshot({ lastCommandId: serverLastId })); await connection;
    const ack = h.client.command('open', { gift: 0 }), flight = h.client.tick(), request = h.requests.at(-1);
    assert.equal(request.body.token, TOKEN);
    assert.equal(request.body.commands[0].id, expectedId, 'discarded in-memory commands after reload must not leave a server sequence gap');
    assert.equal(JSON.parse(h.storage.getItem('christmas-room:' + ROOM)).nextId, expectedId + 1);
    request.respond(snapshot({ acks: [{ id: expectedId, ok: true }] })); await flight; assert.equal((await ack).ok, true);
  });
}

test('401 expiry releases every pending action and ends polling instead of hanging callers', async t => {
  const h = harness(t); await connect(h);
  const first = h.client.command('hold', { gift: 1 }), second = h.client.command('open', { gift: 3 });
  let firstResult, secondResult; first.then(value => { firstResult = value; }); second.then(value => { secondResult = value; });
  const flight = h.client.tick();
  h.requests.at(-1).respond({ error: { code: 'expired', message: '房間已結束' } }, 401); await flight;
  await Promise.resolve();
  assert.ok(firstResult && secondResult, 'both callers receive terminal results');
  assert.equal(firstResult.ok, false); assert.equal(secondResult.ok, false);
  assert.equal(h.client.active, false); assert.equal(h.client.online, false); assert.equal(h.client.snapshot, null);
  assert.equal(h.statuses.at(-1).kind, 'expired');
  const requestsBefore = h.requests.length; t.mock.timers.tick(10000);
  assert.equal(h.requests.length, requestsBefore);
});

test('invitation rendering and copy expose the room ID but never the player token', async t => {
  const h = harness(t, { dom: true }); await connect(h);
  const ui = createCoopUI({ client: h.client, onPanel() {}, onWave() {} });
  ui.update(h.client.snapshot);
  const value = h.document.getElementById('coop-link').value, url = new URL(value);
  assert.equal(url.searchParams.get('room'), ROOM); assert.equal(url.origin, 'https://gift.example');
  assert.equal(value.includes(TOKEN), false); assert.equal(url.searchParams.has('token'), false);
  assert.equal(h.document.body.innerHTML.includes(TOKEN), false, 'credential is not a visible or hidden DOM attribute');
  await h.document.getElementById('coop-copy').onclick();
  assert.deepEqual(h.copied, [value]); assert.equal(h.copied[0].includes(TOKEN), false);
  assert.equal(location.href.includes(TOKEN), false);
  assert.equal(JSON.parse(h.storage.getItem('christmas-room:' + ROOM)).token, TOKEN, 'credential remains private tab state');
});


test('default browser fetch retains its global receiver', async t => {
  t.mock.method(globalThis, 'fetch', async function () {
    assert.equal(this, globalThis, 'browser fetch rejects a foreign receiver');
    return { ok: true, json: async () => ({ ok: true }) };
  });
  const client = new CoopClient({ getPose: () => pose });
  assert.deepEqual(await client.request('/api/rooms', {}), { ok: true });
});

test('a new room can poll while an old room request is still in flight', async t => {
  const h = harness(t); await connect(h);
  const oldFlight = h.client.tick(), oldRequest = h.requests.at(-1);
  const leaving = h.client.leave(); h.requests.at(-1).respond({ ok: true }); await leaving;
  await connect(h, { roomId: 'new_room_12345678' });
  const newFlight = h.client.tick(), newRequest = h.requests.at(-1);
  assert.ok(newRequest.url.includes('new_room_12345678/tick'));
  oldRequest.respond(snapshot()); await oldFlight;
  assert.equal(h.client.busy, true, 'old completion cannot unlock a newer request');
  newRequest.respond(snapshot({ roomId: 'new_room_12345678' })); await newFlight;
  assert.equal(h.client.online, true); assert.equal(h.client.session.roomId, 'new_room_12345678');
});
