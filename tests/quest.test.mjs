import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createQuestState, reduceQuest, questPage, questTargetLabel, questFeedback,
} from '../src/quest.js';

const route = ['fox', 'can', 'spring', 'rose'];
const click = (state, target) => reduceQuest(state, { type: 'interact', target, inReach: true });
function reach(step) {
  return route.slice(0, step).reduce(click, createQuestState());
}

test('the rose cannot be revealed before all three preparations', () => {
  for (let step = 0; step < 3; step++) {
    const state = Object.freeze(reach(step));
    assert.equal(click(state, 'rose'), state);
    assert.equal(state.complete, false);
  }
  const prepared = reach(3);
  assert.equal(prepared.complete, false);
  assert.equal(click(prepared, 'rose').complete, true);
});

test('only the complete ordered route succeeds among all object permutations', () => {
  function permutations(values) {
    if (!values.length) return [[]];
    return values.flatMap((value, i) => permutations(values.filter((_, j) => j !== i)).map((tail) => [value, ...tail]));
  }
  const paths = permutations(route);
  assert.equal(paths.length, 24);
  for (const path of paths) {
    const result = path.reduce(click, createQuestState());
    assert.equal(result.complete, path.join(',') === route.join(','), `unexpected result for ${path}`);
  }
});

test('inventory reflects carrying an empty can, collecting water, and using it', () => {
  const start = Object.freeze(createQuestState());
  const metFox = Object.freeze(click(start, 'fox'));
  const carryingCan = Object.freeze(click(metFox, 'can'));
  const carryingWater = Object.freeze(click(carryingCan, 'spring'));
  const finished = click(carryingWater, 'rose');
  assert.equal(start.item, 'none');
  assert.equal(metFox.item, 'none');
  assert.equal(carryingCan.item, 'empty-can');
  assert.equal(carryingWater.item, 'water-can');
  assert.equal(finished.item, 'none');
  assert.equal(finished.complete, true);
  assert.notEqual(finished, carryingWater);
  assert.equal(carryingWater.complete, false, 'previous snapshots remain unchanged');
});

test('repeated clicks and unrelated objects cannot skip the next story step', () => {
  let state = createQuestState();
  for (const target of route) {
    state = Object.freeze(click(state, target));
    for (let repeat = 0; repeat < 5; repeat++) assert.equal(click(state, target), state);
    for (const unrelated of ['ground', 'window', 'prince', 'roof', '', undefined]) assert.equal(click(state, unrelated), state);
  }
});

test('camera controls, planet revisits, and gift reset do not solve or reset exploration', () => {
  for (let step = 0; step <= route.length; step++) {
    const state = Object.freeze(reach(step));
    for (const type of ['focus', 'overview', 'fly', 'arrive', 'gift-reset', 'complete', 'reveal']) {
      assert.equal(reduceQuest(state, { type, target: route[step] }), state);
    }
    assert.equal(reduceQuest(state, undefined), state);
    assert.equal(reduceQuest(state, {}), state);
  }
});

test('explicit replay clears inventory and returns a fresh, independent journey', () => {
  for (let step = 0; step <= route.length; step++) {
    const previous = Object.freeze(reach(step));
    const replay = reduceQuest(previous, { type: 'reset' });
    assert.deepEqual(replay, createQuestState());
    assert.notEqual(replay, previous);
    assert.equal(click(replay, 'rose').complete, false);
    assert.equal(route.reduce(click, replay).complete, true);
  }
  const first = createQuestState(), second = createQuestState();
  assert.notEqual(first, second);
});

test('the journal provides a current target without exposing the ending on arrival', () => {
  const first = questPage(createQuestState());
  assert.equal(first.target, 'fox');
  assert.doesNotMatch([first.title, first.objective, first.clue, first.focus].join(' '), /水壺|泉眼|澆水|彩蛋|I would still choose you/);
  for (let step = 0; step < route.length; step++) {
    const state = reach(step), page = questPage(state);
    assert.equal(page.target, route[step]);
    assert.ok(page.objective && page.focus && page.item && page.marker);
    assert.equal(questTargetLabel(state, page.target), page.marker);
    assert.doesNotMatch(questTargetLabel(state, 'rose'), step < 3 ? /澆水|掀開|揭開/ : /掀開|揭開/);
  }
  assert.equal(questPage(reach(4)).marker, '', 'finished journeys have no next-action marker');
});

test('contextual hints are read-only, including clicks on locked objects', () => {
  for (let step = 0; step <= route.length; step++) {
    const state = Object.freeze(reach(step));
    const before = { ...state };
    for (const target of route) {
      assert.equal(typeof questFeedback(state, target), 'string');
      assert.equal(typeof questTargetLabel(state, target), 'string');
    }
    assert.deepEqual(state, before);
  }
});


test('out-of-reach interactions never advance or reveal the journey', () => {
  for (let step = 0; step < route.length; step++) {
    const state = Object.freeze(reach(step));
    for (const inReach of [false, undefined]) {
      assert.equal(reduceQuest(state, { type: 'interact', target: route[step], inReach }), state);
    }
  }
});
