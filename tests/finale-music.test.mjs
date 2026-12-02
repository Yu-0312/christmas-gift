import test from 'node:test';
import assert from 'node:assert/strict';
import { createFinaleMusic } from '../src/finale-music.js';
import { createRooftopShow } from '../src/rooftop-show.js';

const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const response = () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });

class Page extends EventTarget {
  hidden = false;
  listeners = new Set();
  addEventListener(type, callback) { super.addEventListener(type, callback); if (type === 'visibilitychange') this.listeners.add(callback); }
  removeEventListener(type, callback) { super.removeEventListener(type, callback); if (type === 'visibilitychange') this.listeners.delete(callback); }
  setHidden(value) { this.hidden = value; this.dispatchEvent(new Event('visibilitychange')); }
}

// Only browser/audio I/O is mocked. Actual source/gain routing and scheduling
// remain observable, and the real show controller owns when music may start.
function fixture(t, options = {}) {
  const events = [], sources = [], gains = [], page = new Page();
  const parameter = () => ({
    value: 1, calls: [],
    setValueAtTime(value, time) { this.calls.push(['set', value, time]); },
    linearRampToValueAtTime(value, time) { this.calls.push(['ramp', value, time]); },
    cancelScheduledValues(time) { this.calls.push(['cancel', time]); },
    ...(options.hold === false ? {} : { cancelAndHoldAtTime(time) { this.calls.push(['hold', time]); } }),
  });
  const node = () => ({ connections: [], disconnects: 0,
    connect(target) { this.connections.push(target); return target; },
    disconnect() { this.disconnects++; this.connections.length = 0; },
  });
  const master = { ...node(), gain: parameter() };
  const decoded = { duration: options.bufferDuration ?? 120 };
  let fetchCount = 0, decodeCount = 0, resumeCount = 0;
  const context = {
    state: options.contextState ?? 'running', currentTime: 100,
    async decodeAudioData(bytes) { decodeCount++; assert.ok(bytes instanceof ArrayBuffer); return options.decode ? options.decode(bytes) : decoded; },
    async resume() { resumeCount++; if (options.resume) await options.resume(); this.state = 'running'; },
    createBufferSource() {
      const source = { ...node(), starts: [], stops: [], loop: true, buffer: null, onended: null,
        start(...args) { if (options.startError) throw new Error('start unavailable'); this.starts.push(args); events.push(['audio-start', ...args]); },
        stop(time) { this.stops.push(time); if (options.stopError) throw new Error('already ended'); },
      };
      sources.push(source); return source;
    },
    createGain() { const gain = { ...node(), gain: parameter() }; gains.push(gain); return gain; },
  };
  const clip = Object.hasOwn(options, 'clip') ? options.clip : { url: '/test-fixture-only.mp3', start: 12, duration: 18, volume: .65 };
  const music = createFinaleMusic({ clip, page,
    getContext: () => options.getContext ? options.getContext(context) : context,
    getOutput: () => options.noOutput ? null : master,
    fetcher: url => { fetchCount++; assert.equal(url, clip.url); return options.fetcher ? options.fetcher(url) : Promise.resolve(response()); },
  });
  t.after(() => music.dispose());
  return { music, context, master, decoded, sources, gains, events, page,
    get fetchCount() { return fetchCount; }, get decodeCount() { return decodeCount; }, get resumeCount() { return resumeCount; },
  };
}

function withShow(f) {
  const plays = [], visual = { greeting: false };
  const show = createRooftopShow({
    fireworks: { enter() {}, setTime() {}, exit() {} },
    finale: {
      show() { visual.greeting = true; f.events.push(['greeting-show']); },
      hide() { visual.greeting = false; f.music.stop({ immediate: true }); f.events.push(['greeting-hide']); },
    },
    onFinish({ id }) { assert.equal(visual.greeting, true); f.events.push(['finish', id]); plays.push(f.music.play(id)); },
  });
  return { show, plays, visual };
}
const shared = (id = 'room:event-1', startAt = 1_000_000) => ({ id, startAt, duration: 44 });

test('real rooftop callbacks show the greeting at 44 seconds before playing once, and replay waits for a new ending', async t => {
  const f = fixture(t), { show, plays } = withShow(f); await f.music.preload();
  show.setVisible(true); const id = show.startLocal();
  show.update(43.999); await flush(); assert.equal(plays.length, 0); assert.equal(f.sources.length, 0);
  show.update(.001); assert.equal(await plays[0], true);
  assert.deepEqual(f.events.filter(([kind]) => ['greeting-show', 'finish', 'audio-start'].includes(kind)).map(([kind]) => kind), ['greeting-show', 'finish', 'audio-start']);
  show.update(100); show.watch(); show.setVisible(true); assert.equal(plays.length, 1);
  assert.equal(await f.music.play(id), false); assert.equal(f.sources.length, 1);
  const first = f.sources[0], next = show.startLocal(); assert.notEqual(next, id);
  assert.deepEqual(first.stops, [100]); assert.equal(f.music.state.playing, false);
  show.update(43.999); assert.equal(plays.length, 1);
  show.update(.001); assert.equal(await plays[1], true); assert.equal(f.sources.length, 2);
});

test('standing and already-ended late joins cannot play; a seated in-progress arrival can finish once', async t => {
  for (const mode of ['standing', 'late-watch-first', 'late-watch-after', 'in-progress']) {
    const f = fixture(t), { show, plays } = withShow(f); await f.music.preload(); show.setVisible(true);
    if (mode === 'late-watch-first' || mode === 'in-progress') show.watch();
    show.sync(shared(), mode.startsWith('late') ? 1_044_000 : 1_030_000);
    if (mode === 'late-watch-after') show.watch();
    if (mode === 'in-progress') { show.update(13.999); assert.equal(plays.length, 0); show.update(.001); }
    else show.update(100);
    if (mode === 'in-progress') { assert.equal(await plays[0], true); show.sync(shared(), 1_050_000); assert.equal(plays.length, 1); }
    else { assert.equal(plays.length, 0); assert.equal(f.sources.length, 0); }
    show.exit();
  }
});

test('leaving before completion prevents music, and finale hide immediately stops an already-playing clip', async t => {
  const f = fixture(t), { show, plays } = withShow(f); await f.music.preload();
  show.setVisible(true); show.startLocal(); show.update(43); show.unwatch(); show.update(1);
  assert.equal(plays.length, 0); assert.equal(f.sources.length, 0);
  show.startLocal(); show.update(44); assert.equal(await plays[0], true);
  f.context.currentTime = 104; show.unwatch();
  assert.deepEqual(f.sources[0].stops, [104]); assert.equal(f.sources[0].disconnects, 1); assert.equal(f.gains[0].disconnects, 1);
  assert.equal(f.music.state.playing, false);
  show.watch(); show.update(100); assert.equal(plays.length, 1, 'sitting again after an old ending cannot restart music');
});

test('leaving a room during loading cancels its audio, while a new event can reuse the eventual buffer', async t => {
  const loading = deferred(), f = fixture(t, { fetcher: () => loading.promise }), { show, plays } = withShow(f);
  show.setVisible(true); show.watch(); show.sync(shared(), 1_043_000); show.update(1); await flush();
  assert.equal(f.fetchCount, 1); show.exit();
  show.setVisible(true); show.watch(); show.sync(shared('new-room:event-1', 900_000), 943_000); show.update(1);
  assert.equal(plays.length, 2); loading.resolve(response());
  assert.equal(await plays[0], false); assert.equal(await plays[1], true);
  assert.equal(f.fetchCount, 1); assert.equal(f.decodeCount, 1); assert.equal(f.sources.length, 1);
  assert.equal(f.music.state.playedId, 'new-room:event-1');
});

test('shared master mute changes audibility without stopping, seeking, or restarting the clip timeline', async t => {
  const f = fixture(t); f.master.gain.value = 0;
  assert.equal(await f.music.play('muted-ending'), true);
  const source = f.sources[0], gain = f.gains[0];
  assert.equal(source.connections[0], gain); assert.equal(gain.connections[0], f.master);
  assert.equal(f.master.gain.value, 0, 'music cannot override the game sound control');
  f.context.currentTime += 5; f.master.gain.value = .62;
  assert.deepEqual(source.starts, [[100, 12, 18]]); assert.deepEqual(source.stops, []);
  assert.equal(f.sources.length, 1); assert.equal(await f.music.play('muted-ending'), false);
  f.context.currentTime += 3; f.master.gain.value = 0;
  assert.deepEqual(source.starts, [[100, 12, 18]]); assert.deepEqual(source.stops, []);
  f.context.currentTime = 118; source.onended(); assert.equal(f.music.state.playing, false);
  f.master.gain.value = .62; assert.equal(f.sources.length, 1, 'unmuting a finished clip does not allocate a new source');
});

test('hidden-page endings are silent and visibilitychange stops playback without replaying on return', async t => {
  const f = fixture(t), { show, plays } = withShow(f); await f.music.preload();
  show.setVisible(true); show.startLocal(); show.update(43); f.page.setHidden(true); show.update(1);
  assert.equal(await plays[0], false); assert.equal(f.sources.length, 0);
  f.page.setHidden(false); show.update(1); assert.equal(f.sources.length, 0);
  show.startLocal(); show.update(44); assert.equal(await plays[1], true);
  f.context.currentTime = 103; f.page.setHidden(true);
  assert.deepEqual(f.sources[0].stops, [103]); assert.equal(f.music.state.playing, false);
  f.page.setHidden(false); assert.equal(f.sources.length, 1);
});

test('loading is shared and transient synchronous failures never poison the preload cache', async t => {
  let ready = false, attempts = 0;
  const pending = deferred(), f = fixture(t, {
    getContext: context => ready ? context : null,
    fetcher: () => { if (++attempts === 1) throw new Error('temporary synchronous fetch failure'); return pending.promise; },
  });
  assert.equal(await f.music.preload(), null); ready = true;
  assert.equal(await f.music.preload(), null);
  const first = f.music.preload(), second = f.music.preload(); await flush();
  assert.equal(f.fetchCount, 2); pending.resolve(response());
  assert.equal(await first, f.decoded); assert.equal(await second, f.decoded);
  assert.equal(await f.music.preload(), f.decoded); assert.equal(f.fetchCount, 2); assert.equal(f.decodeCount, 1);
});

test('embedded audio decodes its original bytes directly without any network request', async t => {
  // Include zero and non-ASCII bytes to catch text encoding corruption at the
  // data URI boundary; Web Audio decoding itself is the browser I/O mock.
  const original = new Uint8Array([82, 73, 70, 70, 0, 1, 127, 128, 254, 255]);
  let received;
  const f = fixture(t, {
    clip: { url: `data:audio/wav;base64,${Buffer.from(original).toString('base64')}`, start: 0, duration: 4 },
    fetcher: () => { throw new Error('embedded audio must not use the network'); },
    decode: async bytes => { received = new Uint8Array(bytes.slice(0)); return { duration: 4 }; },
  });
  assert.equal(await f.music.play('offline-ending'), true);
  assert.equal(f.fetchCount, 0);
  assert.equal(f.decodeCount, 1);
  assert.deepEqual(received, original);
  assert.deepEqual(f.sources[0].starts, [[100, 0, 4]]);
});

test('missing clips and network, HTTP, decoding, resume, output, or start failures resolve quietly', async t => {
  for (const clip of [undefined, null, {}, { url: '' }]) {
    const f = fixture(t, { clip }); assert.equal(await f.music.preload(), null); assert.equal(await f.music.play('ending'), false);
    assert.equal(f.fetchCount, 0); assert.equal(f.sources.length, 0); assert.equal(f.music.state.configured, false);
  }
  for (const options of [
    { fetcher: async () => { throw new Error('offline'); } },
    { fetcher: async () => ({ ok: false }) },
    { decode: async () => { throw new Error('unsupported audio'); } },
    { bufferDuration: NaN }, { noOutput: true },
    { contextState: 'suspended', resume: async () => { throw new Error('blocked'); } },
    { contextState: 'closed' }, { startError: true },
  ]) {
    const f = fixture(t, options); assert.equal(await f.music.play('ending'), false); assert.equal(f.music.state.playing, false);
    for (const source of f.sources) assert.equal(source.disconnects, 1);
  }
});

test('clip offset, finite duration and fades are scheduled once with no looping', async t => {
  const f = fixture(t, { clip: { url: '/test-fixture-only.mp3', start: 32.5, duration: 18, volume: .7 } });
  assert.equal(await f.music.play('ending'), true);
  assert.equal(f.sources[0].buffer, f.decoded); assert.equal(f.sources[0].loop, false);
  assert.deepEqual(f.sources[0].starts, [[100, 32.5, 18]]);
  assert.deepEqual(f.gains[0].gain.calls, [['set', 0, 100], ['ramp', .7, 101.2], ['set', .7, 115.8], ['ramp', 0, 118]]);
  f.context.currentTime = 108; f.music.stop();
  assert.deepEqual(f.sources[0].stops, [108.3]);
  assert.deepEqual(f.gains[0].gain.calls.slice(-2), [['hold', 108], ['ramp', 0, 108.3]]);
});

test('short buffers, invalid intervals and the 60-second cap cannot overrun the decoded audio', async t => {
  const short = fixture(t, { bufferDuration: 10.25, clip: { url: '/test-fixture-only.mp3', start: 10, duration: 18, volume: .6 } });
  assert.equal(await short.music.play('short'), true); assert.deepEqual(short.sources[0].starts, [[100, 10, .25]]);
  assert.deepEqual(short.gains[0].gain.calls, [['set', 0, 100], ['ramp', .6, 100.0875], ['set', .6, 100.1625], ['ramp', 0, 100.25]]);
  for (const [start, duration] of [[120, 18], [121, 18], [0, 0], [0, -1]]) {
    const f = fixture(t, { clip: { url: '/test-fixture-only.mp3', start, duration } });
    assert.equal(await f.music.play('invalid'), false); assert.equal(f.sources.length, 0);
  }
  const capped = fixture(t, { clip: { url: '/test-fixture-only.mp3', start: -4, duration: 1000, volume: 2 } });
  assert.equal(await capped.music.play('bounded'), true); assert.deepEqual(capped.sources[0].starts, [[100, 0, 60]]);
  assert.equal(capped.gains[0].gain.calls[1][1], 1);
});

test('duplicate event IDs cannot allocate overlapping sources, including during loading and after stop', async t => {
  const loading = deferred(), f = fixture(t, { fetcher: () => loading.promise });
  const first = f.music.play('same'); assert.equal(await f.music.play('same'), false); await flush();
  loading.resolve(response()); assert.equal(await first, true); assert.equal(f.sources.length, 1);
  f.music.stop({ immediate: true }); assert.equal(await f.music.play('same'), false); assert.equal(f.sources.length, 1);
  assert.equal(await f.music.play('new'), true); assert.equal(f.sources.length, 2);
});

test('stop or hidden-page cancellation while awaiting AudioContext.resume cannot start stale audio', async t => {
  for (const action of ['stop', 'hidden', 'dispose']) {
    const resume = deferred(), f = fixture(t, { contextState: 'suspended', resume: () => resume.promise });
    await f.music.preload(); const playing = f.music.play('waiting'); await flush(); assert.equal(f.resumeCount, 1);
    if (action === 'stop') f.music.stop({ immediate: true });
    else if (action === 'hidden') f.page.setHidden(true);
    else f.music.dispose();
    resume.resolve(); assert.equal(await playing, false); assert.equal(f.sources.length, 0);
  }
});

test('a late ended callback from a fading old source cannot clear the newer source', async t => {
  const f = fixture(t); assert.equal(await f.music.play('first'), true);
  const old = f.sources[0], lateEnded = old.onended;
  f.context.currentTime = 102; assert.equal(await f.music.play('second'), true);
  const fresh = f.sources[1]; assert.deepEqual(old.stops, [102.3]);
  lateEnded(); assert.equal(f.music.state.playing, true); assert.equal(f.music.state.playedId, 'second');
  assert.equal(old.disconnects, 1); assert.equal(fresh.disconnects, 0);
  fresh.onended(); assert.equal(f.music.state.playing, false); assert.equal(fresh.disconnects, 1);
});

test('fallback gain cancellation and repeated disposal release owned nodes and page listeners only', async t => {
  const f = fixture(t, { hold: false }); assert.equal(f.page.listeners.size, 1);
  assert.equal(await f.music.play('ending'), true); f.context.currentTime = 101;
  f.music.dispose(); f.music.dispose();
  assert.deepEqual(f.gains[0].gain.calls.slice(-3), [['cancel', 101], ['set', 1, 101], ['ramp', 0, 101]]);
  assert.deepEqual(f.sources[0].stops, [101]); assert.equal(f.sources[0].disconnects, 1); assert.equal(f.gains[0].disconnects, 1);
  assert.equal(f.master.disconnects, 0, 'the shared game mixer belongs to audio.js');
  assert.equal(f.page.listeners.size, 0); assert.equal(f.music.state.disposed, true); assert.equal(f.music.state.loaded, false);
  assert.equal(await f.music.play('later'), false); assert.equal(await f.music.preload(), null);
  f.page.setHidden(true); assert.equal(f.sources[0].stops.length, 1);
  const ended = fixture(t, { stopError: true }); await ended.music.play('already-ended');
  ended.music.stop({ immediate: true });
  assert.equal(ended.sources[0].disconnects, 1); assert.equal(ended.gains[0].disconnects, 1);
  assert.equal(ended.music.state.playing, false, 'an already-ended source still releases its owned graph');
  const loading = deferred(), late = fixture(t, { fetcher: () => loading.promise });
  const pending = late.music.preload(); await flush(); late.music.dispose(); loading.resolve(response());
  assert.equal(await pending, null); assert.equal(late.music.state.loaded, false); assert.equal(late.sources.length, 0);
});
