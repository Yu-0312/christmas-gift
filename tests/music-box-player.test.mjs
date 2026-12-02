import test from 'node:test';
import assert from 'node:assert/strict';
import { createMusicBoxPlayer } from '../src/music-box-player.js';

const tracks = [
  { url: '/music/one.mp3', title: '第一首', artist: '甲' },
  { url: '/music/two.mp3', title: '第二首', artist: '乙' },
  { url: '/music/three.mp3', title: '第三首', artist: '丙' },
];
const durations = [0, 183, 217, 242];
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

function node() {
  return {
    connections: [], disconnects: 0,
    connect(destination) { this.connections.push(destination); return destination; },
    disconnect() { this.disconnects++; this.connections.length = 0; },
  };
}

// Fake only the browser/audio/network boundaries. The product owns all queue,
// offset, cancellation and suppression logic. AudioBufferSourceNode is one-shot
// and dispatches ended after both natural completion and stop, as in Web Audio.
function harness(t, options = {}) {
  const requests = [], decodes = [], sources = [], gains = [], states = [];
  const master = node(), page = new EventTarget(); page.hidden = false;
  const context = {
    currentTime: 0, state: 'running', resumes: 0, suspends: 0, closes: 0,
    async resume() { this.resumes++; this.state = 'running'; },
    async suspend() { this.suspends++; this.state = 'suspended'; },
    async close() { this.closes++; this.state = 'closed'; },
    createGain() {
      const gain = node();
      gain.gain = { value: 1, setValueAtTime(value) { this.value = value; },
        setTargetAtTime(value) { this.value = value; }, linearRampToValueAtTime(value) { this.value = value; }, cancelScheduledValues() {} };
      gains.push(gain); return gain;
    },
    createBufferSource() {
      const source = Object.assign(node(), {
        buffer: null, loop: false, onended: null, starts: [], stops: 0,
        start(when = 0, offset = 0) { assert.equal(this.starts.length, 0, 'an AudioBufferSourceNode cannot be restarted'); this.starts.push({ when, offset }); },
        stop() { this.stops++; queueMicrotask(() => this.onended?.()); },
        finish() { queueMicrotask(() => this.onended?.()); },
      });
      sources.push(source); return source;
    },
    decodeAudioData(bytes) {
      assert.ok(bytes instanceof ArrayBuffer, 'decoder receives encoded audio bytes');
      const id = new Uint8Array(bytes)[0], result = deferred();
      const buffer = { id, duration: durations[id], sampleRate: 48000, numberOfChannels: 2, length: durations[id] * 48000 };
      const entry = { id, bytes: [...new Uint8Array(bytes)], buffer, ...result }; decodes.push(entry);
      if (!options.manualDecode) result.resolve(buffer);
      return result.promise;
    },
  };
  const fetcher = (url, init) => {
    const result = deferred(), id = tracks.findIndex(track => track.url === url) + 1;
    const request = { url, init, ...result,
      respond(status = 200) { result.resolve({ ok: status >= 200 && status < 300, status, arrayBuffer: async () => new Uint8Array([id, 10, 20]).buffer }); },
    };
    requests.push(request); if (!options.manualFetch) request.respond();
    return result.promise;
  };
  const player = createMusicBoxPlayer({ tracks: options.tracks ?? tracks, getContext: () => context, getOutput: () => master, fetcher, page, volume: .7 });
  player.subscribe(state => states.push({ ...state }));
  t.after(() => player.dispose());
  return { player, context, master, page, requests, decodes, sources, gains, states };
}

test('subscribe immediately reports metadata, and the full three-song playlist advances only on natural completion then loops', async t => {
  const h = harness(t), { player, context } = h;
  assert.equal(h.states.length, 1); assert.equal(player.state.status, 'idle');
  assert.equal(player.state.total, 3); assert.equal(player.state.index, 0);
  assert.equal(player.state.title, '第一首'); assert.equal(player.state.artist, '甲');
  assert.equal(h.requests.length, 0); assert.equal(h.sources.length, 0);
  await player.play();
  for (const index of [0, 1, 2]) {
    const source = h.sources.at(-1);
    assert.equal(player.state.status, 'playing'); assert.equal(player.state.index, index);
    assert.equal(source.buffer.duration, durations[index + 1]); assert.equal(source.loop, false);
    assert.equal(source.starts.length, 1); close(source.starts[0].offset, 0);
    assert.ok(source.starts[0].when <= context.currentTime, 'the selected track starts now rather than after a scheduled gap');
    const before = h.sources.length;
    context.currentTime += source.buffer.duration - 1;
    await settle(); assert.equal(h.sources.length, before, 'a complete song is not replaced by a short timer or excerpt');
    context.currentTime += 1; source.finish(); await settle();
  }
  assert.equal(player.state.index, 0); assert.equal(player.state.title, '第一首');
  assert.equal(h.sources.length, 4); assert.equal(h.sources.at(-1).buffer.id, 1);
  let calls = 0;
  const unsubscribe = player.subscribe(() => calls++); assert.equal(calls, 1);
  unsubscribe(); player.pause(); await settle(); assert.equal(calls, 1);
});

test('pause retains the precise offset and resume creates a new source without advancing from the stopped source ended event', async t => {
  const h = harness(t); await h.player.play();
  const first = h.sources[0]; h.context.currentTime = 37.25;
  close(h.player.state.position, 37.25);
  h.player.pause(); await settle();
  assert.equal(h.player.state.status, 'paused'); assert.equal(h.player.state.index, 0);
  assert.equal(first.stops, 1); close(h.player.state.position, 37.25);
  h.context.currentTime += 30; close(h.player.state.position, 37.25);
  await h.player.play();
  assert.equal(h.sources.length, 2); assert.notEqual(h.sources[1], first);
  close(h.sources[1].starts[0].offset, 37.25); assert.equal(h.requests.length, 1);
  h.context.currentTime += 8.5; close(h.player.state.position, 45.75);
  assert.equal(h.player.state.index, 0);
});

test('next is an explicit play request even from paused, starts at zero, and wraps after the third track', async t => {
  const h = harness(t); await h.player.play(); h.context.currentTime = 18; h.player.pause();
  for (const index of [1, 2, 0]) {
    await h.player.next(); await settle();
    assert.equal(h.player.state.index, index); assert.equal(h.player.state.status, 'playing');
    close(h.sources.at(-1).starts[0].offset, 0);
  }
  assert.equal(h.context.suspends, 0); assert.equal(h.context.closes, 0);
});

test('toggle starts, pauses and resumes the same song without resetting its progress', async t => {
  const h = harness(t); await h.player.toggle();
  assert.equal(h.player.state.status, 'playing'); h.context.currentTime = 12.75;
  await h.player.toggle(); await settle();
  assert.equal(h.player.state.status, 'paused'); close(h.player.state.position, 12.75);
  await h.player.toggle();
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.player.state.index, 0);
  close(h.sources.at(-1).starts[0].offset, 12.75);
});

test('pause during an outstanding fetch prevents late data from starting playback', async t => {
  const h = harness(t, { manualFetch: true }), pending = h.player.play(); await settle();
  assert.equal(h.player.state.status, 'loading'); assert.equal(h.requests.length, 1);
  h.player.pause(); h.requests[0].respond(); await pending; await settle();
  assert.equal(h.player.state.status, 'paused'); assert.equal(h.sources.length, 0);
  assert.equal(h.player.state.index, 0);
});

test('repeated play requests during loading and playback never duplicate sources or downloads', async t => {
  const h = harness(t, { manualFetch: true }), first = h.player.play();
  await h.player.play(); await settle(); assert.equal(h.requests.length, 1);
  h.requests[0].respond(); await first;
  await h.player.play(); await settle();
  assert.equal(h.sources.length, 1); assert.equal(h.requests.length, 1);
});

test('pause during decoding cannot be undone by its late AudioBuffer result', async t => {
  const h = harness(t, { manualDecode: true }), pending = h.player.play(); await settle();
  assert.equal(h.decodes.length, 1); assert.equal(h.player.state.status, 'loading');
  h.player.pause(); h.decodes[0].resolve(h.decodes[0].buffer); await pending; await settle();
  assert.equal(h.player.state.status, 'paused'); assert.equal(h.sources.length, 0);
});

test('a delayed previous song cannot overwrite a newer next request or start a second concurrent source', async t => {
  const h = harness(t, { manualFetch: true });
  const first = h.player.play(); await settle();
  const second = h.player.next(); await settle();
  assert.equal(h.requests.length, 2);
  h.requests[1].respond(); await second; await settle();
  assert.equal(h.player.state.index, 1); assert.equal(h.sources.length, 1);
  h.requests[0].respond(); await first; await settle();
  assert.equal(h.player.state.index, 1); assert.equal(h.player.state.title, '第二首');
  assert.equal(h.sources.length, 1); assert.equal(h.sources[0].buffer.id, 2);
});

test('fireworks suppression resumes wanted music at its offset but never overrides a manual pause', async t => {
  const h = harness(t); await h.player.play(); h.context.currentTime = 23.5;
  h.player.setSuppressed(true); await settle();
  assert.equal(h.player.state.status, 'paused'); close(h.player.state.position, 23.5);
  h.context.currentTime += 44; h.player.setSuppressed(false); await settle();
  assert.equal(h.player.state.status, 'playing'); close(h.sources.at(-1).starts[0].offset, 23.5);
  h.player.setSuppressed(true); await settle(); h.player.pause();
  const before = h.sources.length;
  h.player.setSuppressed(false); await settle();
  assert.equal(h.player.state.status, 'paused'); assert.equal(h.sources.length, before);
  h.player.setSuppressed(true); h.player.setSuppressed(false); await settle();
  assert.equal(h.sources.length, before, 'an already manually paused playlist does not become wanted again');
});

test('next while suppressed selects the next song but waits for suppression to end before making sound', async t => {
  const h = harness(t); await h.player.play();
  h.player.setSuppressed(true); await settle(); const before = h.sources.length;
  await h.player.next(); await settle();
  assert.equal(h.player.state.index, 1); assert.equal(h.sources.length, before);
  assert.notEqual(h.player.state.status, 'playing');
  h.player.setSuppressed(false); await settle();
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.sources.at(-1).buffer.id, 2);
  close(h.sources.at(-1).starts[0].offset, 0);
});

test('suppression during loading prevents a late decode from sounding until the show ends', async t => {
  const h = harness(t, { manualDecode: true }), pending = h.player.play(); await settle();
  h.player.setSuppressed(true); h.decodes[0].resolve(h.decodes[0].buffer); await pending; await settle();
  assert.notEqual(h.player.state.status, 'playing'); assert.equal(h.sources.length, 0);
  h.player.setSuppressed(false); await settle();
  // A cancelled load may have been retained or restarted; either is safe.
  if (h.decodes.length > 1) { h.decodes.at(-1).resolve(h.decodes.at(-1).buffer); await settle(); }
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.sources.length, 1);
});

test('a hidden page pauses only the music box, returns to its offset, and respects a pause made while hidden', async t => {
  const h = harness(t); await h.player.play(); h.context.currentTime = 11;
  h.page.hidden = true; h.page.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(h.player.state.status, 'paused'); assert.equal(h.player.state.reason, 'background');
  close(h.player.state.position, 11); h.context.currentTime += 60;
  h.page.hidden = false; h.page.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(h.player.state.status, 'playing'); close(h.sources.at(-1).starts[0].offset, 11);
  h.page.hidden = true; h.page.dispatchEvent(new Event('visibilitychange')); h.player.pause();
  const count = h.sources.length;
  h.page.hidden = false; h.page.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(h.player.state.status, 'paused'); assert.equal(h.sources.length, count);
  assert.equal(h.master.disconnects, 0); assert.equal(h.context.suspends, 0);
});

test('ending fireworks in a background tab cannot resume sound until that tab becomes visible', async t => {
  const h = harness(t); await h.player.play(); h.context.currentTime = 17;
  h.player.setSuppressed(true); h.page.hidden = true; h.page.dispatchEvent(new Event('visibilitychange'));
  const count = h.sources.length;
  h.player.setSuppressed(false); await settle();
  assert.equal(h.sources.length, count); assert.equal(h.player.state.status, 'paused');
  h.page.hidden = false; h.page.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(h.sources.length, count + 1); assert.equal(h.player.state.status, 'playing');
  close(h.sources.at(-1).starts[0].offset, 17);
});

test('an embedded offline data URI decodes locally without fetching', async t => {
  const bytes = Buffer.from([1, 10, 20]);
  const h = harness(t, { tracks: [{ url: `data:audio/mpeg;base64,${bytes.toString('base64')}`, title: '離線歌曲', artist: '甲' }] });
  await h.player.play();
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.requests.length, 0);
  assert.deepEqual(h.decodes[0].bytes, [...bytes]);
});

test('network and decode errors are reported and retryable without poisoning the song cache', async t => {
  const h = harness(t, { manualFetch: true, manualDecode: true });
  const missing = h.player.play(); await settle(); h.requests.at(-1).respond(404); await missing;
  assert.equal(h.player.state.status, 'error'); assert.ok(h.player.state.error); assert.equal(h.sources.length, 0);
  const malformed = h.player.play(); await settle(); h.requests.at(-1).respond(); await settle();
  h.decodes.at(-1).reject(new Error('Unrecognised audio')); await malformed;
  assert.equal(h.player.state.status, 'error'); assert.ok(h.player.state.error); assert.equal(h.sources.length, 0);
  const retry = h.player.play(); await settle(); h.requests.at(-1).respond(); await settle();
  h.decodes.at(-1).resolve(h.decodes.at(-1).buffer); await retry;
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.player.state.error, null);
  assert.equal(h.player.state.index, 0); assert.equal(h.sources.length, 1);
});

test('automatic advance skips an unavailable next file and plays the following full song', async t => {
  const h = harness(t, { manualFetch: true }), first = h.player.play();
  await settle(); h.requests[0].respond(); await first;
  h.context.currentTime = durations[1]; h.sources[0].finish(); await settle();
  assert.equal(h.requests.at(-1).url, tracks[1].url);
  h.requests.at(-1).respond(404); await settle();
  assert.equal(h.requests.at(-1).url, tracks[2].url);
  h.requests.at(-1).respond(); await settle();
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.player.state.index, 2);
  assert.equal(h.sources.length, 2); assert.equal(h.sources.at(-1).buffer.duration, durations[3]);
  close(h.sources.at(-1).starts[0].offset, 0);
});

test('an empty playlist reports an error without creating audio or making a network request', async t => {
  const h = harness(t, { tracks: [] }); await h.player.play();
  assert.equal(h.player.state.total, 0); assert.equal(h.player.state.status, 'error');
  assert.ok(h.player.state.error); assert.equal(h.requests.length, 0); assert.equal(h.sources.length, 0);
});

test('the decoded buffer cache retains no more than two completed songs', async t => {
  const h = harness(t); await h.player.play(); await h.player.next();
  h.player.pause(); await h.player.play();
  assert.equal(h.decodes.length, 2, 'resuming a cached song should not decode it again');
  await h.player.next(); assert.equal(h.decodes.length, 3);
  await h.player.next(); assert.equal(h.player.state.index, 0);
  assert.equal(h.decodes.length, 4, 'returning to the oldest of three songs requires a new decode');
  assert.deepEqual(h.decodes.map(entry => entry.id), [1, 2, 3, 1]);
});

test('dispose stops only owned nodes, ignores late work, and leaves the shared audio master usable', async t => {
  const h = harness(t, { manualFetch: true });
  const pending = h.player.play(); await settle();
  h.player.dispose(); const count = h.states.length;
  h.requests[0].respond(); await pending; await settle();
  assert.equal(h.sources.length, 0); assert.equal(h.states.length, count, 'disposed subscriptions cannot receive stale loading results');
  h.player.dispose(); await h.player.play(); await h.player.next(); h.player.setSuppressed(false); await settle();
  assert.equal(h.sources.length, 0); assert.equal(h.requests.length, 1);
  assert.equal(h.master.disconnects, 0); assert.equal(h.context.closes, 0); assert.equal(h.context.suspends, 0);
  h.page.hidden = false; h.page.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(h.states.length, count); assert.equal(h.requests.length, 1);

  const playing = harness(t); await playing.player.play();
  const source = playing.sources[0]; playing.player.dispose(); await settle();
  assert.equal(source.stops, 1); assert.ok(source.disconnects > 0);
  assert.equal(playing.master.disconnects, 0); assert.equal(playing.context.closes, 0); assert.equal(playing.context.suspends, 0);
});
