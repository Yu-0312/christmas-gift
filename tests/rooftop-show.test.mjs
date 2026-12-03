import test from 'node:test';
import assert from 'node:assert/strict';
import { createRooftopShow, createRooftopShowClock, ROOFTOP_SHOW_DURATION } from '../src/rooftop-show.js';

function fixture({ incremental = false } = {}) {
  const calls = [], finishes = [], music = [], visual = { fireworks: false, greeting: false, elapsed: 0, language: '繁體' };
  const fireworks = {
    enter({ elapsed }) { calls.push(['enter', elapsed]); visual.fireworks = true; visual.elapsed = elapsed; },
    exit(options) { calls.push(['exit', options]); visual.fireworks = false; },
    ...(incremental ? { update(dt) { calls.push(['update', dt]); visual.elapsed += dt; } }
      : { setTime(elapsed) { calls.push(['time', elapsed]); visual.elapsed = elapsed; } }),
  };
  const finale = {
    show() { calls.push(['show', visual.language]); visual.greeting = true; },
    hide() { calls.push(['hide']); visual.greeting = false; },
  };
  const soundtrack = { sync: phase => music.push(['sync', phase]), stop: () => music.push(['stop']) };
  const show = createRooftopShow({ fireworks, finale, soundtrack, onFinish: event => finishes.push(event) });
  return { show, visual, calls, finishes, music };
}
const event = (id = 'shared-1', startAt = 1_000_000) => ({ id, startAt, duration: 72 });

test('idle scene is hidden and local greeting appears exactly after all 72 seconds', () => {
  const { show, visual, finishes } = fixture();
  assert.equal(ROOFTOP_SHOW_DURATION, 72);
  show.setVisible(true); show.watch(); show.update(100);
  assert.equal(visual.fireworks, false); assert.equal(visual.greeting, false);
  const id = show.startLocal();
  assert.equal(visual.fireworks, true);
  show.update(71); show.update(.999);
  assert.equal(show.state.finished, false); assert.equal(visual.greeting, false);
  show.update(.001);
  assert.equal(show.state.elapsed, 72); assert.equal(visual.fireworks, false); assert.equal(visual.greeting, true);
  assert.deepEqual(finishes, [{ id, duration: 72 }]);
  show.update(100); show.watch(); show.setVisible(true);
  assert.equal(finishes.length, 1, 'repeated rendering cannot repeat the final callback');
});

test('leaving the seat cancels its greeting but not the visible world display', () => {
  const { show, visual, finishes } = fixture();
  show.setVisible(true); const id = show.startLocal(); show.update(20); show.unwatch();
  assert.equal(visual.fireworks, true); assert.equal(show.state.armed, false);
  show.update(52); assert.equal(visual.greeting, false); assert.equal(finishes.length, 0);
  show.watch(); assert.equal(visual.greeting, false, 'sitting after the finish is not a shortcut');
  const replay = show.startLocal(); assert.notEqual(replay, id); assert.equal(show.state.elapsed, 0);
  show.update(72); assert.equal(finishes.length, 1);
});

test('sitting again during the same show reuses its phase, and an explicit new play starts after it ends', () => {
  const { show, finishes } = fixture(); show.setVisible(true);
  const id = show.startLocal(); show.update(12); show.unwatch(); show.update(8);
  assert.equal(show.startLocal(), id); assert.equal(show.state.elapsed, 20);
  show.update(52); assert.equal(finishes.length, 1);
  const replay = show.startLocal(); assert.notEqual(replay, id); assert.equal(show.state.elapsed, 0);
  show.update(71.999); assert.equal(finishes.length, 1);
  show.update(.001); assert.equal(finishes.length, 2);
});

test('shared late join matches the server phase and only a seated watcher gets the ending', () => {
  const seated = fixture(), standing = fixture();
  for (const f of [seated, standing]) { f.show.setVisible(true); f.show.sync(event(), 1_030_000); }
  assert.equal(seated.visual.elapsed, 30); assert.equal(standing.visual.fireworks, true);
  seated.show.watch();
  for (const f of [seated, standing]) f.show.update(41.999);
  assert.equal(seated.visual.greeting, false);
  for (const f of [seated, standing]) f.show.sync(event(), 1_072_000);
  assert.equal(seated.visual.greeting, true); assert.equal(seated.finishes.length, 1);
  assert.equal(standing.visual.greeting, false); assert.equal(standing.finishes.length, 0);
});

test('an already-ended snapshot never grants a new watcher an instant greeting', () => {
  for (const watchFirst of [true, false]) {
    const { show, visual, finishes } = fixture(); show.setVisible(true);
    if (watchFirst) show.watch();
    show.sync(event(), 1_072_000);
    if (!watchFirst) show.watch();
    show.update(200); show.sync(event(), 1_272_000);
    assert.equal(show.state.finished, true); assert.equal(visual.fireworks, false);
    assert.equal(visual.greeting, false); assert.equal(finishes.length, 0);
  }
});

test('hidden/off-roof observers do not arm a final greeting; visibility resumes the current phase', () => {
  const { show, visual, calls, finishes } = fixture();
  show.watch(); show.sync(event(), 1_010_000); show.update(10);
  assert.equal(visual.fireworks, false); assert.equal(show.state.armed, false);
  show.setVisible(true); assert.equal(visual.elapsed, 20); assert.equal(show.state.armed, true);
  show.setVisible(false); show.update(4); assert.equal(visual.fireworks, false);
  show.setVisible(true); assert.equal(visual.elapsed, 24);
  assert.deepEqual(calls.filter(([kind]) => kind === 'enter'), [['enter', 20], ['enter', 24]]);
  show.update(48); assert.equal(finishes.length, 1);
  const hidden = fixture(); hidden.show.watch(); hidden.show.sync(event(), 1_010_000); hidden.show.update(62); hidden.show.setVisible(true);
  assert.equal(hidden.finishes.length, 0, 'never-visible event cannot become a final greeting');
});

test('reconnection, stale snapshots and duplicate IDs cannot rewind or finish early', () => {
  const { show, visual, finishes } = fixture(); show.setVisible(true); show.watch();
  show.sync(event(), 1_005_000); show.update(12);
  show.sync(event(), 1_006_000); assert.equal(show.state.elapsed, 17);
  assert.equal(show.sync(event(), 1_004_000), false); assert.equal(show.state.elapsed, 17);
  show.sync(event(), 1_071_999); assert.equal(visual.greeting, false);
  show.sync(event(), 1_072_000); assert.equal(finishes.length, 1);
  show.sync(event(), 1_072_001); assert.equal(finishes.length, 1);
  show.sync(event('shared-2', 1_080_000), 1_080_000); assert.equal(visual.greeting, false); assert.equal(show.state.elapsed, 0);
  assert.equal(show.sync(event(), 1_081_000), false, 'old event IDs do not replace a later replay');
  show.update(72); assert.equal(finishes.length, 2);
});

test('background resume uses elapsed wall time, finishes once, and clears particles immediately', () => {
  const { show, visual, calls, finishes } = fixture(); show.setVisible(true); show.watch();
  show.sync(event(), 1_020_000); show.update(2);
  show.sync(event(), 1_020_200);
  assert.equal(show.state.elapsed, 22, 'delayed server samples do not rewind the local phase');
  show.update(90);
  assert.equal(show.state.elapsed, 72); assert.equal(visual.greeting, true); assert.equal(finishes.length, 1);
  show.sync(event(), 1_112_000); show.update(1); assert.equal(finishes.length, 1);
  const exits = calls.filter(([kind]) => kind === 'exit');
  assert.ok(exits.length >= 2);
  for (const [, options] of exits) assert.deepEqual(options, { immediate: true }, 'no fade may depend on an update loop that has stopped');
  const newArrival = fixture(); newArrival.show.setVisible(true); newArrival.show.watch();
  newArrival.show.sync(event(), 1_112_000); newArrival.show.update(90);
  assert.equal(newArrival.finishes.length, 0, 'resuming into an already-ended event still cannot reveal a new greeting');
});

test('future shared starts, malformed durations and invalid deltas cannot bypass the duration', () => {
  const { show, visual, finishes } = fixture(); show.setVisible(true); show.watch();
  assert.equal(show.sync({ ...event(), duration: 4.8 }, 1_000_000), false);
  assert.equal(show.sync(event(), NaN), false);
  show.sync(event(), 999_000); assert.equal(visual.fireworks, false);
  show.update(1); assert.equal(visual.fireworks, true); assert.equal(show.state.elapsed, 0);
  for (const dt of [NaN, Infinity, -72]) show.update(dt);
  show.update(71.999); assert.equal(finishes.length, 0); show.update(.001); assert.equal(finishes.length, 1);
});

test('exit and disposal cancel pending endings without timers, including subsequent snapshots', () => {
  const { show, visual, finishes } = fixture(); show.setVisible(true); show.startLocal(); show.update(71);
  show.exit(); show.update(100); assert.equal(show.state.id, null); assert.equal(visual.greeting, false); assert.equal(finishes.length, 0);
  show.setVisible(true); show.watch(); show.sync(event(), 1_044_000); assert.equal(finishes.length, 0);
  show.sync(event('next', 1_050_000), 1_050_000); show.dispose(); show.dispose();
  show.update(100); show.watch(); show.setVisible(true); show.startLocal(); show.sync(event('last', 1_100_000), 1_100_000);
  assert.equal(show.state.disposed, true); assert.equal(show.state.id, null);
  assert.equal(visual.fireworks, false); assert.equal(visual.greeting, false); assert.equal(finishes.length, 0);
});

test('language changes and incremental/reduced-motion presentation do not change the 72-second timeline', () => {
  const { show, visual, calls, finishes } = fixture({ incremental: true });
  show.setVisible(true); show.startLocal(); show.update(20);
  visual.language = '简体'; show.update(51.999); assert.equal(finishes.length, 0);
  show.update(.001); assert.equal(finishes.length, 1);
  assert.deepEqual(calls.filter(([kind]) => kind === 'show'), [['show', '简体']]);
  assert.equal(show.state.elapsed, 72);
});

test('shared clock counts background HTTP sync and returning frames once, not twice', () => {
  const { show, visual, finishes } = fixture(); let now = 0;
  const clock = createRooftopShowClock(show, () => now);
  show.setVisible(true); show.watch(); clock.sync(event(), 1_000_000);
  now = 10_000; clock.advance(); assert.equal(show.state.elapsed, 10);
  // RAF is paused for 20 seconds, while background room responses still arrive.
  for (const time of [15_000, 20_000, 25_000, 30_000]) {
    now = time; clock.sync(event(), 1_000_000 + time);
    assert.equal(show.state.elapsed, time / 1000);
  }
  clock.advance(); assert.equal(show.state.elapsed, 30, 'returning RAF has no unconsumed interval');
  assert.equal(visual.greeting, false);
  now = 71_999; clock.advance(); assert.equal(finishes.length, 0);
  now = 72_000; clock.advance(); assert.equal(finishes.length, 1);
  clock.sync(event(), 1_072_000); clock.advance(); assert.equal(finishes.length, 1);
});

test('a new local or shared event cannot inherit time from before it started', () => {
  const local = fixture(); let localNow = 0;
  const localClock = createRooftopShowClock(local.show, () => localNow);
  local.show.setVisible(true); localNow = 10_000; localClock.startLocal();
  localNow = 10_016; localClock.advance(); assert.equal(local.show.state.elapsed, .016);
  localNow = 81_999; localClock.advance(); assert.equal(local.finishes.length, 0);
  localNow = 82_000; localClock.advance(); assert.equal(local.finishes.length, 1);

  const shared = fixture(); let sharedNow = 0;
  const sharedClock = createRooftopShowClock(shared.show, () => sharedNow);
  shared.show.setVisible(true); shared.show.watch(); sharedNow = 90_000;
  sharedClock.sync(event('new', 2_000_000), 2_000_000);
  sharedNow = 90_016; sharedClock.advance(); assert.equal(shared.show.state.elapsed, .016);
  assert.equal(shared.finishes.length, 0);
});

test('clock reset changes only its baseline and invalid/backward samples do not advance the event', () => {
  const { show } = fixture(); let now = 0;
  const clock = createRooftopShowClock(show, () => now); show.setVisible(true); clock.startLocal();
  now = 5_000; clock.advance(); assert.equal(show.state.elapsed, 5);
  now = 100_000; clock.reset(); assert.equal(show.state.elapsed, 5);
  now = 102_000; clock.advance(); assert.equal(show.state.elapsed, 7);
  now = NaN; assert.equal(clock.advance(), 0);
  now = 101_000; assert.equal(clock.advance(), 0);
  now = 103_000; clock.advance(); assert.equal(show.state.elapsed, 8);
});

test('soundtrack starts with the seated show and its phase continues beyond the 72-second greeting', () => {
  const { show, music, visual, finishes } = fixture(); show.setVisible(true);
  const id = show.startLocal();
  assert.deepEqual(music.at(-1), ['sync', { id, elapsed: 0, eligible: true, playing: true }]);
  const stops = music.filter(([kind]) => kind === 'stop').length;
  show.update(71.999);
  assert.deepEqual(music.at(-1), ['sync', { id, elapsed: 71.999, eligible: true, playing: true }]);
  show.update(.001);
  assert.deepEqual(music.at(-1), ['sync', { id, elapsed: 72, eligible: true, playing: false }]);
  assert.equal(visual.greeting, true); assert.equal(finishes.length, 1);
  show.update(8.39);
  assert.equal(show.state.elapsed, 72, 'the existing visual progress API remains capped');
  assert.ok(Math.abs(show.state.timelineElapsed - 80.39) < 1e-10);
  assert.ok(Math.abs(music.at(-1)[1].elapsed - 80.39) < 1e-10);
  assert.equal(music.at(-1)[1].eligible, true);
  assert.equal(music.filter(([kind]) => kind === 'stop').length, stops, 'the greeting does not cut off the song');
});

test('soundtrack eligibility excludes standing, hidden, future and already-ended arrivals', () => {
  const standing = fixture(); standing.show.setVisible(true); standing.show.sync(event(), 1_030_000);
  assert.deepEqual(standing.music.at(-1)[1], { id: 'shared-1', elapsed: 30, eligible: false, playing: true });
  standing.show.watch(); assert.equal(standing.music.at(-1)[1].eligible, true);
  const hidden = fixture(); hidden.show.watch(); hidden.show.sync(event(), 1_030_000);
  assert.equal(hidden.music.at(-1)[1].eligible, false);
  for (const phase of [-1, 72, 76]) {
    const f = fixture(); f.show.setVisible(true); f.show.watch(); f.show.sync(event(), 1_000_000 + phase * 1000);
    assert.deepEqual(f.music.at(-1)[1], { id: 'shared-1', elapsed: phase, eligible: false, playing: false });
    assert.equal(f.finishes.length, 0);
  }
});

test('every seat or room cleanup stops soundtrack even before any greeting exists', () => {
  for (const action of ['unwatch', 'hidden', 'null-snapshot', 'replace', 'exit', 'dispose']) {
    const { show, music, visual } = fixture(); show.setVisible(true); show.watch(); show.sync(event(), 1_010_000);
    const before = music.length; assert.equal(visual.greeting, false);
    if (action === 'hidden') show.setVisible(false);
    else if (action === 'null-snapshot') show.sync(null, 1_011_000);
    else if (action === 'replace') show.sync(event('next', 1_012_000), 1_012_000);
    else show[action]();
    assert.equal(music[before][0], 'stop', `${action} cancels both active and pending music`);
  }
  const { show, music } = fixture(); show.setVisible(true); show.startLocal(); show.update(72);
  const before = music.length; show.startLocal();
  assert.equal(music[before][0], 'stop', 'a replay cancels the previous song tail before starting a new one');
  assert.equal(music.at(-1)[1].elapsed, 0);
});

test('returning to an in-progress seat resumes its phase and shared corrections cannot rewind the song', () => {
  const { show, music } = fixture(); show.setVisible(true); show.watch(); show.sync(event(), 1_005_000);
  show.update(12); show.unwatch(); show.update(3); show.watch();
  assert.deepEqual(music.at(-1)[1], { id: 'shared-1', elapsed: 20, eligible: true, playing: true });
  show.sync(event(), 1_006_000); assert.equal(music.at(-1)[1].elapsed, 20);
  show.sync(event(), 1_073_000); assert.equal(music.at(-1)[1].elapsed, 73);
  show.update(1); assert.equal(music.at(-1)[1].elapsed, 74, 'post-show frames cannot rewind a shared song tail to 72');
});
