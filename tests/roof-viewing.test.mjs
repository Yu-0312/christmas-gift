import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DOME } from '../src/ship.js';
import { ROOFTOP_SEATS } from '../src/roof-layout.js';
import { isOutsideGreenhouse } from '../src/roof-viewing.js';
import { createRooftopShow, createRooftopShowClock } from '../src/rooftop-show.js';

test('greenhouse viewing boundary excludes the interior and doorway but includes both terrace chairs', () => {
  for (const seat of ROOFTOP_SEATS) {
    const [x, y, z] = seat.position;
    assert.equal(isOutsideGreenhouse({ x, y: y + seat.eyeHeight, z }, DOME), seat.kind === 'terrace');
  }
  const inside = [
    { x: DOME.x, y: DOME.floorY + 1.66, z: DOME.z },
    { x: DOME.x + DOME.len / 2, y: DOME.floorY + 1.66, z: DOME.z },
    { x: DOME.x - DOME.len / 2 - DOME.r + .25, y: DOME.floorY + 1.66, z: DOME.z },
  ];
  for (const position of inside) assert.equal(isOutsideGreenhouse(position, DOME), false);
  assert.equal(isOutsideGreenhouse({ x: 15.95, y: 9.32, z: 4.5 }, DOME), true);
  assert.equal(isOutsideGreenhouse({ x: DOME.x, y: DOME.floorY + DOME.r + 2, z: DOME.z }, DOME), true);
  assert.equal(isOutsideGreenhouse({ x: NaN, y: 9.32, z: 4.5 }, DOME), false);
});

test('actual host frame hides an ongoing show inside and resumes its current phase outdoors', () => {
  const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const frameSource = source.slice(source.indexOf('    // world updates'), source.indexOf('    tree.update(t, dt)'));
  const calls = frameSource.match(/^    rooftop(?:Show\.setVisible|Clock\.advance)\([^\n]*$/gm);
  assert.equal(calls.length, 2);
  const frame = new Function('rooftopShow', 'rooftopClock', 'app', 'player', 'state', 'camera', 'DOME', 'isOutsideGreenhouse', calls.join('\n'));
  let now = 0, rendered = false, greeting = false;
  const entries = [];
  const show = createRooftopShow({
    fireworks: { enter: ({ elapsed }) => { rendered = true; entries.push(elapsed); }, setTime() {}, exit: () => { rendered = false; } },
    finale: { show: () => { greeting = true; }, hide: () => { greeting = false; } },
  });
  const clock = createRooftopShowClock(show, () => now);
  const app = { started: true, atRose: false, transition: null }, player = { level: 1 }, state = { outside: false };
  const camera = { position: { x: DOME.x, y: 9.32, z: DOME.z } };
  const update = seconds => { now = seconds * 1000; frame(show, clock, app, player, state, camera, DOME, isOutsideGreenhouse); };
  update(0); clock.sync({ id: 'outdoor-shared', startAt: 1000, duration: 72 }, 6000);
  assert.equal(rendered, false); assert.equal(show.state.visible, false);
  update(4); assert.deepEqual(entries, []);
  camera.position = { x: 10.5, y: 9.32, z: -2.85 }; update(5);
  assert.equal(rendered, true); assert.equal(show.state.timelineElapsed, 10);
  camera.position = { x: DOME.x, y: 9.32, z: DOME.z }; update(7);
  assert.equal(rendered, false); assert.equal(greeting, false);
  camera.position = { x: 10.5, y: 9.32, z: -2.85 }; update(12);
  assert.equal(rendered, true); assert.equal(show.state.id, 'outdoor-shared');
  assert.deepEqual(entries, [10, 17], 'walking back outside resumes instead of replaying the opening');
  app.atRose = true; update(13); assert.equal(rendered, false);
  show.dispose();
});
