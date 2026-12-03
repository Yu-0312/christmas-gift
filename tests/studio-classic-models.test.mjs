import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exercise the studio's real selection callbacks without a WebGL context.
const source = readFileSync(new URL('../src/model-studio.js', import.meta.url), 'utf8');
const loading = source.slice(source.indexOf('const giftIndex='), source.indexOf('const returnLink='));
const selection = source.slice(source.indexOf('async function getModel('), source.indexOf('function aim()'));
function studio(loadModelAsset) {
  const manifestPromise = Promise.resolve({ models: { 1: 'snowman.glb', 3: 'jumper.glb' } });
  return new Function('manifestPromise', 'loadModelAsset', 'cache', 'createClassicToy', 'createPlush',
    `${loading}\n${selection}\nreturn getModel;`)(manifestPromise, loadModelAsset, new Map(),
    kind => ({ type: 'classic', kind }), kind => ({ type: 'plush', kind }));
}

test('classic studio loads the matching gift asset without leaking it into the old plush previews', async () => {
  const requests = [], getModel = studio(async path => { requests.push(path); return { path }; });
  assert.deepEqual(await getModel('snowman'), { path: 'snowman.glb' });
  assert.deepEqual(await getModel('jumperbear'), { path: 'jumper.glb' });
  for (const kind of ['bunny', 'bear', 'owl']) assert.deepEqual(await getModel(kind), { type: 'plush', kind });
  assert.deepEqual(requests, ['snowman.glb', 'jumper.glb']);
  const first = await getModel('snowman');
  assert.equal(await getModel('snowman'), first, 'reselecting reuses the loaded model');
  assert.equal(requests.length, 2);
});

test('missing or failed classic studio assets keep the matching supplied toy', async t => {
  const getModel = studio(async () => { throw new Error('fixture: model unavailable'); });
  t.mock.method(console, 'warn', () => {});
  assert.deepEqual(await getModel('snowman'), { type: 'classic', kind: 'snowman' });
  assert.deepEqual(await getModel('jumperbear'), { type: 'classic', kind: 'bear' });
  assert.deepEqual(await getModel('robot'), { type: 'classic', kind: 'robot' });
});
