import { DOME } from '../src/ship.js';
import { isOutsideGreenhouse } from '../src/roof-viewing.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFinaleMusic } from '../src/finale-music.js';
import { createRooftopShow, createRooftopShowClock, ROOFTOP_SHOW_DURATION } from '../src/rooftop-show.js';

const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 16; i++) await Promise.resolve(); };
const response = () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
const songDuration = 52 + 1 / 3;
const songClip = { url: '/test-fixture-only.mp3', start: 190, duration: songDuration, volume: .85 };
const delayedClip = { ...songClip, startAtShow: 28 };
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should equal ${expected}`);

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
    now: options.now ?? (() => 0), acquireFocus: options.acquireFocus,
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
  const finishes = [], visual = { greeting: false };
  const show = createRooftopShow({
    fireworks: { enter() {}, setTime() {}, exit() {} },
    soundtrack: f.music,
    finale: {
      show() { visual.greeting = true; f.events.push(['greeting-show']); },
      hide() { visual.greeting = false; f.events.push(['greeting-hide']); },
    },
    onFinish({ id }) { assert.equal(visual.greeting, true); f.events.push(['finish', id]); finishes.push(id); },
  });
  return { show, finishes, visual };
}
const shared = (id = 'room:event-1', startAt = 1_000_000) => ({ id, startAt, duration: ROOFTOP_SHOW_DURATION });

test('the 72-second show cues Mistletoe at 28 seconds and keeps its tail behind the final greeting', async t => {
  const focus = [];
  const f = fixture(t, { clip: delayedClip, bufferDuration: 300, acquireFocus: () => { focus.push(true); return () => focus.push(false); } });
  const { show, finishes, visual } = withShow(f); await f.music.preload();
  show.setVisible(true); const id = show.startLocal();
  await flush(); assert.equal(f.sources.length, 0); assert.deepEqual(focus, []);
  assert.equal(f.music.state.playedId, null, 'preloading cannot consume the pending cue');
  show.update(27.999); await flush(); assert.equal(f.sources.length, 0); assert.deepEqual(focus, []);
  show.update(.001);
  await flush(); assert.deepEqual(f.sources[0].starts, [[100, 190, songDuration]]);
  assert.deepEqual(focus, [true]);
  show.update(43.999); await flush(); assert.equal(finishes.length, 0); assert.equal(visual.greeting, false);
  show.update(.001); assert.equal(finishes.length, 1); assert.equal(visual.greeting, true);
  assert.deepEqual(f.events.filter(([kind]) => ['greeting-show', 'finish', 'audio-start'].includes(kind)).map(([kind]) => kind), ['audio-start', 'greeting-show', 'finish']);
  assert.deepEqual(f.sources[0].stops, [], 'the 72-second greeting does not truncate the song');
  show.update(songDuration - 44); assert.equal(f.sources.length, 1);
  closeTo(show.state.timelineElapsed, delayedClip.startAtShow + songDuration);
  f.sources[0].onended(); assert.equal(f.music.state.playing, false);
  assert.deepEqual(focus, [true, false]);
  show.update(100); show.watch(); show.setVisible(true); await flush(); assert.equal(finishes.length, 1);
  assert.equal(await f.music.play(id), false); assert.equal(f.sources.length, 1);
  const next = show.startLocal(); assert.notEqual(next, id); await flush();
  assert.equal(f.sources.length, 1); show.update(28); await flush();
  assert.equal(f.sources.length, 2); assert.deepEqual(f.sources[1].starts, [[100, 190, songDuration]]);
  show.update(43.999); assert.equal(finishes.length, 1);
  show.update(.001); assert.equal(finishes.length, 2);
});

test('standing and already-ended late joins cannot play; a seated in-progress arrival can finish once', async t => {
  for (const mode of ['standing', 'late-watch-first', 'late-watch-after', 'in-progress']) {
    const f = fixture(t, { clip: songClip, bufferDuration: 300 }), { show, finishes } = withShow(f); await f.music.preload(); show.setVisible(true);
    if (mode === 'late-watch-first' || mode === 'in-progress') show.watch();
    show.sync(shared(), mode.startsWith('late') ? 1_072_000 : 1_030_000);
    if (mode === 'late-watch-after') show.watch();
    await flush();
    if (mode === 'in-progress') {
      assert.equal(f.sources.length, 1); assert.equal(f.sources[0].starts[0][1], 220); closeTo(f.sources[0].starts[0][2], songDuration - 30);
      show.update(41.999); assert.equal(finishes.length, 0); show.update(.001);
    }
    else show.update(100);
    if (mode === 'in-progress') { assert.equal(finishes.length, 1); show.sync(shared(), 1_078_000); assert.equal(finishes.length, 1); assert.equal(f.sources.length, 1); }
    else { assert.equal(finishes.length, 0); assert.equal(f.sources.length, 0); }
    show.exit();
  }
});

test('delayed shared arrivals use the show cue rather than skipping 28 seconds of the song', async t => {
  for (const phase of [12, 27, 28, 40, 71, 72, 78]) {
    const f = fixture(t, { clip: delayedClip, bufferDuration: 300 }), { show } = withShow(f);
    await f.music.preload(); show.setVisible(true); show.watch();
    show.sync(shared(), 1_000_000 + phase * 1000); await flush();
    if (phase < 28) {
      assert.equal(f.sources.length, 0); show.update(28 - phase); await flush();
      assert.deepEqual(f.sources[0].starts, [[100, songClip.start, songDuration]]);
    } else if (phase < ROOFTOP_SHOW_DURATION) {
      assert.equal(f.sources.length, 1);
      assert.deepEqual(f.sources[0].starts, [[100, songClip.start + phase - 28, songDuration - (phase - 28)]]);
    } else assert.equal(f.sources.length, 0, 'a late post-show watcher cannot claim the greeting or its music');
  }
});

test('delayed music resumes from the shared clock after backgrounding before or after the cue', async t => {
  for (const [hiddenAt, returnAt] of [[10, 27], [10, 28], [10, 50], [10, 73], [35, 50], [35, 73]]) {
    let milliseconds = 0;
    const focus = [];
    const f = fixture(t, { clip: delayedClip, bufferDuration: 300, now: () => milliseconds,
      acquireFocus: () => { focus.push(true); return () => focus.push(false); } });
    const { show } = withShow(f), clock = createRooftopShowClock(show, () => milliseconds);
    await f.music.preload(); show.setVisible(true); clock.startLocal();
    milliseconds = hiddenAt * 1000; clock.advance(); await flush();
    const previousSources = f.sources.length;
    assert.equal(previousSources, hiddenAt >= 28 ? 1 : 0);
    f.page.setHidden(true); assert.equal(f.music.state.playing, false);
    assert.deepEqual(focus, hiddenAt >= 28 ? [true, false] : []);
    milliseconds = returnAt * 1000; f.context.currentTime = 100 + returnAt;
    f.page.setHidden(false); clock.advance(); await flush();
    if (returnAt >= 28 && returnAt < ROOFTOP_SHOW_DURATION) {
      assert.equal(f.sources.length, previousSources + 1);
      assert.deepEqual(f.sources.at(-1).starts, [[100 + returnAt, songClip.start + returnAt - 28, songDuration - (returnAt - 28)]]);
    } else {
      assert.equal(f.sources.length, previousSources, `${hiddenAt}s → ${returnAt}s cannot start audio`);
      assert.equal(f.music.state.playing, false);
    }
  }
});

test('leaving before the cue cannot leave scheduled music or duck the music box', async t => {
  for (const action of ['unwatch', 'hidden', 'null-snapshot', 'exit', 'dispose', 'page-hidden']) {
    const focus = [];
    const f = fixture(t, { clip: delayedClip, bufferDuration: 300,
      acquireFocus: () => { focus.push(true); return () => focus.push(false); } });
    const { show } = withShow(f);
    await f.music.preload(); show.setVisible(true); show.startLocal(); show.update(27); await flush();
    assert.equal(f.fetchCount, 1); assert.equal(f.sources.length, 0);
    if (action === 'hidden') show.setVisible(false);
    else if (action === 'null-snapshot') show.sync(null, 1_027_000);
    else if (action === 'page-hidden') f.page.setHidden(true);
    else show[action]();
    show.update(60); await flush();
    assert.equal(f.sources.length, 0, action); assert.deepEqual(focus, [], action);
  }
});

test('delayed pending loading and resume use the latest clip phase, including the greeting tail', async t => {
  for (const phase of [40, 74, 28 + songDuration, 28 + songDuration + 1]) {
    let milliseconds = 0;
    const loading = deferred(), resume = deferred();
    const f = fixture(t, { clip: delayedClip, bufferDuration: 300, now: () => milliseconds,
      fetcher: () => loading.promise, contextState: 'suspended', resume: () => resume.promise });
    const { show } = withShow(f); show.setVisible(true); show.startLocal();
    void f.music.preload(); await flush();
    show.update(28); await flush(); loading.resolve(response()); await flush();
    assert.equal(f.resumeCount, 1); assert.equal(f.sources.length, 0);
    show.update(phase - 29); milliseconds = 1000; resume.resolve(); await flush();
    const clipPhase = phase - 28;
    assert.equal(f.fetchCount, 1); assert.equal(f.decodeCount, 1);
    if (clipPhase < songDuration) {
      assert.equal(f.sources.length, 1); closeTo(f.sources[0].starts[0][1], songClip.start + clipPhase);
      closeTo(f.sources[0].starts[0][2], songDuration - clipPhase);
    } else assert.equal(f.sources.length, 0, 'a load past the delayed song end cannot start stale audio');
  }
});

test('standing and resitting a delayed show resumes the clip phase and releases the old focus', async t => {
  const focus = [];
  const f = fixture(t, { clip: delayedClip, bufferDuration: 300,
    acquireFocus: () => { const id = f.sources.length; focus.push(['take', id]); return () => focus.push(['release', id]); } });
  const { show } = withShow(f); show.setVisible(true); const id = show.startLocal();
  show.update(28); await flush(); const first = f.sources[0], firstEnd = first.onended;
  show.update(7); show.unwatch(); show.update(5); show.watch(); await flush();
  assert.equal(show.state.id, id); assert.deepEqual(first.stops, [100.3]); assert.equal(f.sources.length, 2);
  assert.deepEqual(f.sources[1].starts, [[100, songClip.start + 12, songDuration - 12]]);
  firstEnd(); assert.equal(f.music.state.playing, true);
  assert.deepEqual(focus, [['take', 1], ['take', 2], ['release', 1]]);
  show.update(32); assert.equal(show.state.greetingVisible, true); await flush(); assert.equal(f.sources.length, 2);
});

test('leaving stops the song before or after the greeting and sitting after an old ending cannot restart it', async t => {
  const f = fixture(t, { clip: songClip, bufferDuration: 300 }), { show, finishes } = withShow(f); await f.music.preload();
  show.setVisible(true); show.startLocal(); await flush(); show.update(71); show.unwatch(); show.update(1);
  assert.equal(finishes.length, 0); assert.deepEqual(f.sources[0].stops, [100.3]);
  show.watch(); await flush(); assert.equal(f.sources.length, 1);
  show.startLocal(); await flush(); show.update(72); assert.equal(finishes.length, 1);
  f.context.currentTime = 104; show.unwatch();
  assert.deepEqual(f.sources[1].stops, [104.3]);
  assert.equal(f.music.state.playing, false);
  show.watch(); show.update(100); await flush(); assert.equal(f.sources.length, 2, 'sitting again after an old ending cannot restart music');
});

test('leaving a room during loading cancels its audio, while a new event can reuse the eventual buffer', async t => {
  const loading = deferred(), f = fixture(t, { clip: songClip, bufferDuration: 300, fetcher: () => loading.promise }), { show } = withShow(f);
  show.setVisible(true); show.watch(); show.sync(shared(), 1_043_000); show.update(1); await flush();
  assert.equal(f.fetchCount, 1); show.exit();
  show.setVisible(true); show.watch(); show.sync(shared('new-room:event-1', 900_000), 943_000); show.update(1);
  loading.resolve(response()); await flush();
  assert.equal(f.fetchCount, 1); assert.equal(f.decodeCount, 1); assert.equal(f.sources.length, 1);
  assert.equal(f.music.state.playedId, 'new-room:event-1');
  assert.equal(f.sources[0].starts[0][1], 234); closeTo(f.sources[0].starts[0][2], songDuration - 44);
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

test('visibilitychange stops playback and returning after an ended show does not resume its tail', async t => {
  const f = fixture(t, { clip: songClip, bufferDuration: 300 }), { show } = withShow(f); await f.music.preload();
  show.setVisible(true); show.startLocal(); await flush(); show.update(71); f.page.setHidden(true); show.update(1);
  assert.deepEqual(f.sources[0].stops, [100]); assert.equal(f.music.state.playing, false);
  f.page.setHidden(false); show.update(1); await flush(); assert.equal(f.sources.length, 1);
  show.startLocal(); await flush(); assert.equal(f.sources.length, 2);
  f.context.currentTime = 103; f.page.setHidden(true);
  assert.deepEqual(f.sources[1].stops, [103]); assert.equal(f.music.state.playing, false);
  f.page.setHidden(false); assert.equal(f.sources.length, 2);
});

for (const returnAt of [73, 30]) test(`host frame returning from background at ${returnAt}s uses the current show phase before starting music`, async t => {
  // Exercise the two actual host render-stage calls. Copying their intended
  // order into this test would let a later main.js regression pass unnoticed.
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const worldUpdates = source.slice(source.indexOf('    // world updates'), source.indexOf('    tree.update(t, dt)'));
  const calls = worldUpdates.match(/^    rooftop(?:Show\.setVisible|Clock\.advance)\([^\n]*$/gm);
  assert.equal(calls?.length, 2, 'the host frame must expose its show clock and visibility calls');
  const frame = new Function('rooftopShow', 'rooftopClock', 'app', 'player', 'state', 'camera', 'DOME', 'isOutsideGreenhouse', calls.join('\n'));
  let milliseconds = 0;
  const focus = [];
  const f = fixture(t, {
    clip: songClip, bufferDuration: 300, now: () => milliseconds,
    acquireFocus: () => { focus.push(true); return () => focus.push(false); },
  });
  const { show, finishes } = withShow(f);
  const clock = createRooftopShowClock(show, () => milliseconds);
  t.after(() => show.dispose());
  const hostFrame = () => frame(show, clock,
    { started: true, atRose: false, transition: null }, { level: 1 }, { outside: false }, { position: { x: 10.5, y: 8.88, z: -1.65 } }, DOME, isOutsideGreenhouse);
  await f.music.preload(); hostFrame(); clock.startLocal(); await flush();
  assert.equal(f.sources.length, 1); assert.deepEqual(focus, [true]);
  milliseconds = 10000; f.context.currentTime = 110; hostFrame();
  f.page.setHidden(true);
  assert.equal(f.music.state.playing, false); assert.deepEqual(focus, [true, false]);
  // No requestAnimationFrame callback runs while this tab is backgrounded.
  milliseconds = returnAt * 1000; f.context.currentTime = 100 + returnAt;
  f.page.setHidden(false); hostFrame(); await flush();
  closeTo(show.state.timelineElapsed, returnAt);
  if (returnAt >= ROOFTOP_SHOW_DURATION) {
    assert.equal(show.state.finished, true); assert.equal(finishes.length, 1);
    assert.equal(f.sources.length, 1, 'an ended display must not allocate a fresh source for the remaining song tail');
    assert.equal(f.music.state.playing, false);
    assert.deepEqual(focus, [true, false], 'returning must not suppress the music box again after the display ended');
  } else {
    assert.equal(show.state.finished, false); assert.equal(finishes.length, 0);
    assert.equal(f.sources.length, 2, 'an ongoing display can resume listening');
    assert.deepEqual(f.sources[1].starts, [[100 + returnAt, songClip.start + returnAt, songDuration - returnAt]]);
    assert.deepEqual(focus, [true, false, true]);
  }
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

test('late playback adds all decode and context-resume delay to the requested show offset', async t => {
  let now = 1_000;
  const loading = deferred(), resume = deferred();
  const f = fixture(t, { clip: songClip, bufferDuration: 300, now: () => now,
    fetcher: () => loading.promise, contextState: 'suspended', resume: () => resume.promise });
  const pending = f.music.play('late-arrival', { elapsed: 10 }); await flush();
  now = 4_000; loading.resolve(response()); await flush(); assert.equal(f.resumeCount, 1);
  now = 6_000; resume.resolve(); assert.equal(await pending, true);
  assert.equal(f.sources[0].starts[0][1], 205); closeTo(f.sources[0].starts[0][2], songDuration - 15);

  let phase = 12;
  const secondLoad = deferred(), explicit = fixture(t, { clip: songClip, bufferDuration: 300, now: () => now, fetcher: () => secondLoad.promise });
  const second = explicit.music.play('corrected-phase', { elapsed: 1, getElapsed: () => phase });
  await flush(); phase = 31; now = 10_000; secondLoad.resolve(response());
  assert.equal(await second, true); assert.equal(explicit.sources[0].starts[0][1], 221);
  closeTo(explicit.sources[0].starts[0][2], songDuration - 31);
});

test('pending synchronized playback consumes the latest phase without duplicate fetches or sources', async t => {
  let now = 0;
  const loading = deferred(), resume = deferred();
  const f = fixture(t, { clip: songClip, bufferDuration: 300, now: () => now,
    fetcher: () => loading.promise, contextState: 'suspended', resume: () => resume.promise });
  const sync = elapsed => f.music.sync({ id: 'shared', elapsed, eligible: true, playing: elapsed < ROOFTOP_SHOW_DURATION });
  assert.equal(sync(10), true); await flush();
  now = 2_000; sync(14); sync(14); loading.resolve(response()); await flush();
  assert.equal(f.resumeCount, 1); assert.equal(f.sources.length, 0);
  now = 5_000; sync(20); now = 6_000; resume.resolve(); await flush();
  assert.equal(f.fetchCount, 1); assert.equal(f.decodeCount, 1); assert.equal(f.sources.length, 1);
  assert.equal(f.sources[0].starts[0][1], 211); closeTo(f.sources[0].starts[0][2], songDuration - 21);
  sync(21); sync(44); sync(50); await flush();
  assert.equal(f.sources.length, 1); assert.deepEqual(f.sources[0].stops, []);
});

test('an immediate song can finish loading mid-show, but a load past its clip end never starts', async t => {
  for (const phase of [45, songDuration, songDuration + 1]) {
    const loading = deferred(), f = fixture(t, { clip: songClip, bufferDuration: 300, fetcher: () => loading.promise });
    const { show, finishes } = withShow(f); show.setVisible(true); show.startLocal(); await flush();
    show.update(phase); assert.equal(finishes.length, 0);
    loading.resolve(response()); await flush();
    if (phase < songDuration) {
      assert.equal(f.sources.length, 1); assert.equal(f.sources[0].starts[0][1], 235);
      closeTo(f.sources[0].starts[0][2], songDuration - phase);
    } else { assert.equal(f.sources.length, 0); assert.equal(f.music.state.playing, false); }
  }
  for (const elapsed of [-1, NaN, Infinity]) {
    const f = fixture(t, { clip: songClip, bufferDuration: 300 });
    assert.equal(await f.music.play('invalid-phase', { elapsed }), false); assert.equal(f.sources.length, 0);
  }
});

test('standing and resitting during the same show resumes the current offset; duplicate frames never restart', async t => {
  const f = fixture(t, { clip: songClip, bufferDuration: 300 }), { show } = withShow(f);
  show.setVisible(true); const id = show.startLocal(); await flush();
  const first = f.sources[0], lateEnd = first.onended;
  show.update(10); show.unwatch(); show.update(5); show.watch(); await flush();
  assert.equal(show.state.id, id); assert.equal(f.sources.length, 2);
  assert.equal(f.sources[1].starts[0][1], 205); closeTo(f.sources[1].starts[0][2], songDuration - 15);
  lateEnd(); assert.equal(f.music.state.playing, true);
  for (let i = 0; i < 30; i++) show.update(.2);
  await flush(); assert.equal(f.sources.length, 2);
  f.sources[1].onended(); show.update(.1); await flush();
  assert.equal(f.sources.length, 2, 'a naturally ended clip cannot restart from repeated eligible snapshots');
});

test('every show exit cancels a pending song even when the greeting has never appeared', async t => {
  for (const action of ['unwatch', 'hidden', 'null-snapshot', 'exit', 'dispose', 'page-hidden']) {
    const loading = deferred(), f = fixture(t, { clip: songClip, bufferDuration: 300, fetcher: () => loading.promise });
    const { show, visual } = withShow(f); show.setVisible(true); show.startLocal(); await flush();
    assert.equal(visual.greeting, false); assert.equal(f.fetchCount, 1);
    if (action === 'hidden') show.setVisible(false);
    else if (action === 'null-snapshot') show.sync(null, 1_000_000);
    else if (action === 'page-hidden') f.page.setHidden(true);
    else show[action]();
    loading.resolve(response()); await flush();
    assert.equal(f.sources.length, 0, action); assert.equal(f.music.state.playing, false);
  }
});

test('audio focus is owned once per source and released once after end, interruption or failed start', async t => {
  let acquired = 0; const released = [];
  const f = fixture(t, { acquireFocus: () => { const id = ++acquired; return () => released.push(id); } });
  assert.equal(await f.music.play('first'), true); assert.equal(acquired, 1);
  const firstEnd = f.sources[0].onended; firstEnd(); firstEnd(); assert.deepEqual(released, [1]);
  assert.equal(await f.music.play('second'), true); const staleEnd = f.sources[1].onended;
  f.music.stop({ immediate: true }); staleEnd(); assert.deepEqual(released, [1, 2]);
  assert.equal(await f.music.play('third'), true); const thirdEnd = f.sources[2].onended;
  assert.equal(await f.music.play('fourth'), true); thirdEnd(); thirdEnd();
  assert.deepEqual(released, [1, 2, 3]); assert.equal(f.music.state.playing, true);
  f.music.dispose(); assert.deepEqual(released, [1, 2, 3, 4]);
  let failedRelease = 0;
  const failure = fixture(t, { startError: true, acquireFocus: () => () => failedRelease++ });
  assert.equal(await failure.music.play('cannot-start'), false); assert.equal(failedRelease, 1);
});
