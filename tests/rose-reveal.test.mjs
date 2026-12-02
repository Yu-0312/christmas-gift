import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';

// Exercise the actual main callbacks, replacing only DOM, audio and wall time.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const reveal = main.slice(main.indexOf('let roseEggTimers ='), main.indexOf('// ---------------- pick a toy up'));
const applyQuest = main.match(/app\.applyCoopQuest = [\s\S]*?\n  \};/)[0];
const complete = { stage: 'complete', item: 'none', complete: true };
function fixture() {
  const dom = new JSDOM('<div id="rosemsg" aria-hidden="true"></div>');
  const roseMsg = dom.window.document.querySelector('#rosemsg');
  let now = 0, nextId = 0, open = false;
  const timers = new Map(), sounds = [], app = { atRose: true, transition: null };
  const setTimeout = (fn, ms) => { const id = ++nextId; timers.set(id, { fn, at: now + ms }); return id; };
  const clearTimeout = id => timers.delete(id);
  const rosePlanet = { isOpen: () => open, setOpen: value => { open = value; }, resetQuest() {},
    worldTop: () => new THREE.Vector3(), upDir: new THREE.Vector3(0, 1, 0), scale: 1 };
  const fx = { sparkles() {}, hearts() {} };
  const state = new Function('app', 'roseMsg', 'rosePlanet', 'fx', 'setTimeout', 'clearTimeout', 'sfxChimeArp', 'renderQuest',
    `let questState = ${JSON.stringify(complete)}; ${reveal}\n${applyQuest}\nreturn { setQuest: q => {questState=q;} };`)
    (app, roseMsg, rosePlanet, fx, setTimeout, clearTimeout, (...args) => sounds.push(args), () => {});
  function advance(ms) {
    const until = now + ms;
    for (;;) {
      const first = [...timers].filter(([,timer]) => timer.at <= until).sort((a,b) => a[1].at-b[1].at)[0];
      if (!first) break;
      timers.delete(first[0]); now = first[1].at; first[1].fn();
    }
    now = until;
  }
  return { app, roseMsg, timers, sounds, advance, setQuest: state.setQuest, open: () => open };
}

test('rose reveal requires completed exploration and fades, closes and releases timers after its moment', () => {
  const f = fixture();
  f.setQuest({ stage: 'water-rose', complete: false }); assert.equal(f.app.roseEgg(), false);
  f.setQuest(complete); f.app.atRose = false; assert.equal(f.app.roseEgg(), false);
  f.app.atRose = true; f.app.transition = {}; assert.equal(f.app.roseEgg(), false);
  f.app.transition = null; assert.equal(f.app.roseEgg(), true);
  assert.equal(f.open(), true); assert.equal(f.roseMsg.getAttribute('aria-hidden'), 'false');
  f.advance(10999); assert.equal(f.roseMsg.classList.contains('out'), false);
  f.advance(1); assert.equal(f.roseMsg.classList.contains('out'), true);
  f.advance(950); assert.equal(f.open(), false); assert.equal(f.roseMsg.getAttribute('aria-hidden'), 'true');
  assert.equal(f.timers.size, 0);
});

test('revisiting the rose during its fade cancels the old close without ending the new moment', () => {
  const f = fixture(); f.app.roseEgg(); f.advance(11200);
  f.app.roseEgg(); assert.equal(f.roseMsg.classList.contains('out'), false);
  f.advance(750); assert.equal(f.open(), true); assert.equal(f.roseMsg.getAttribute('aria-hidden'), 'false');
  f.advance(11200); assert.equal(f.open(), false); assert.equal(f.timers.size, 0);
});

test('leaving or resetting cancels delayed sound and prevents a stale reveal timer changing a later visit', () => {
  const f = fixture(); f.app.roseEgg(); f.advance(100); f.app.endRoseEgg(true);
  assert.equal(f.open(), false); assert.equal(f.timers.size, 0);
  f.advance(12000); assert.equal(f.sounds.length, 1, 'no late chime after leaving the planet');
  f.app.roseEgg(); f.setQuest({ stage: 'water-rose', complete: false });
  f.app.applyCoopQuest({ stage: 'meet-fox', item: 'none', complete: false });
  assert.equal(f.open(), false); assert.equal(f.timers.size, 0);
});

test('co-op completion reveals once for an island participant, while late arrival or another zone stays quiet', () => {
  for (const atRose of [false, true]) {
    const f = fixture(); f.app.atRose = atRose; f.setQuest({ stage: 'water-rose', complete: false });
    f.app.applyCoopQuest(complete); assert.equal(f.open(), atRose);
    const count = f.timers.size; f.app.applyCoopQuest(complete); assert.equal(f.timers.size, count);
  }
  const late = fixture(); late.setQuest({ stage: 'meet-fox', complete: false });
  late.app.applyCoopQuest(complete); assert.equal(late.open(), false);
});
