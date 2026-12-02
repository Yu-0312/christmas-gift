import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  i18n, tr, resolveLanguage, initLang, setLang,
  registerTextTexture, onLanguageChange,
} from '../src/i18n.js';
import {
  createQuestState, reduceQuest, questPage, questTargetLabel,
} from '../src/quest.js';

// Each test owns a window and restores even pre-existing host globals. Tests in
// this file are serial; no browser globals or subscriptions leak to later cases.
function domFor(t, body = '', { title = '給依依的禮物', hash = '' } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`, {
    url: `https://gift.example/${hash}`,
  });
  const globals = ['window', 'document', 'location', 'history', 'localStorage', 'Node', 'NodeFilter', 'CustomEvent'];
  const previous = new Map(globals.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const name of globals) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === 'window' ? dom.window : dom.window[name] });
  t.after(() => {
    dom.window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  return dom.window.document;
}

test('OpenCC converts character names, fabric terms and regional words both ways', () => {
  const pairs = [
    ['轻松熊 · 雪鸮 · 蓬松 · 毛毡发束', '輕鬆熊 · 雪鴞 · 蓬鬆 · 毛氈髮束'],
    ['鼠标 · 软件 · 硬盘 · 网络', '滑鼠 · 軟體 · 硬碟 · 網路'],
    ['这里有礼物，一公里外也有星星。', '這裡有禮物，一公里外也有星星。'],
  ];
  for (const [cn, tw] of pairs) {
    assert.equal(tr(cn, 'zh-TW'), tw);
    assert.equal(tr(tw, 'zh-CN'), cn);
  }
  assert.equal(tr('妳和牠一起，陪你看星星。', 'zh-CN'), '你和它一起，陪你看星星。');
  assert.equal(tr('妳和牠一起，陪你看星星。', 'zh-TW'), '妳和牠一起，陪你看星星。');
  assert.equal(tr('陪你看星星。', 'zh-TW'), '陪你看星星。', 'do not infer the gender of 你');
  assert.equal(tr('經典橘色洋裝', 'zh-CN'), '经典橘色连衣裙');
  assert.equal(tr('B · 612 / Miffy / 408 km', 'zh-CN'), 'B · 612 / Miffy / 408 km');
});

test('explicit language hashes take priority over storage, including aliases', () => {
  for (const hash of ['#tw', '#zh-tw', '#hant', '#zh-hant', '#ZH-TW']) assert.equal(resolveLanguage(hash, 'zh-CN'), 'zh-TW');
  for (const hash of ['#cn', '#zh-cn', '#hans', '#zh-hans', '#ZH-CN']) assert.equal(resolveLanguage(hash, 'zh-TW'), 'zh-CN');
  assert.equal(resolveLanguage('', 'zh-CN'), 'zh-CN');
  assert.equal(resolveLanguage('#other', 'zh-CN'), 'zh-CN');
  assert.equal(resolveLanguage('', 'zh-TW'), 'zh-TW');
  assert.equal(resolveLanguage('', 'invalid'), 'zh-TW');
  assert.equal(resolveLanguage(), 'zh-TW');
});

test('initial module language reads the real URL before a conflicting saved setting', async t => {
  domFor(t, '', { hash: '#cn' });
  localStorage.setItem('artemis-lang', 'zh-TW');
  const fresh = await import('../src/i18n.js?test-initial-hash-priority');
  assert.equal(fresh.i18n.lang, 'zh-CN');
});

test('static text, document title and accessible attributes switch and restore their source', t => {
  const doc = domFor(t, `
    <p id="copy">給依依的聖誕禮物 · 妳和牠</p>
    <input id="field" title="開啟手記" aria-label="選擇角色" placeholder="輸入妳的名字">
    <img id="image" alt="輕鬆熊與雪鴞">
    <button data-lang="zh-TW" data-notr>繁體</button>
    <button data-lang="zh-CN" data-notr>简体</button>
  `, { title: '聖誕夜 · 給妳的禮物' });
  setLang('zh-TW');
  initLang();
  const copy = doc.getElementById('copy'), field = doc.getElementById('field');
  setLang('zh-CN');
  assert.equal(copy.textContent, '给依依的圣诞礼物 · 你和它');
  assert.equal(doc.title, '圣诞夜 · 给你的礼物');
  assert.equal(field.title, '打开手记');
  assert.equal(field.getAttribute('aria-label'), '选择角色');
  assert.equal(field.placeholder, '输入你的名字');
  assert.equal(doc.getElementById('image').alt, '轻松熊与雪鸮');
  assert.equal(doc.documentElement.lang, 'zh-CN');
  assert.equal(doc.querySelector('[data-lang="zh-CN"]').getAttribute('aria-pressed'), 'true');
  assert.equal(doc.querySelector('[data-lang="zh-TW"]').getAttribute('aria-pressed'), 'false');
  assert.equal(location.hash, '#cn');
  assert.equal(localStorage.getItem('artemis-lang'), 'zh-CN');
  setLang('zh-TW');
  assert.equal(copy.textContent, '給依依的聖誕禮物 · 妳和牠');
  assert.equal(doc.title, '聖誕夜 · 給妳的禮物');
  assert.equal(field.title, '開啟手記');
  assert.equal(field.getAttribute('aria-label'), '選擇角色');
  assert.equal(field.placeholder, '輸入妳的名字');
  assert.equal(doc.getElementById('image').alt, '輕鬆熊與雪鴞');
  assert.equal(doc.documentElement.lang, 'zh-TW');
  assert.equal(doc.querySelector('[data-lang="zh-TW"]').classList.contains('on'), true);
  assert.equal(doc.querySelector('[data-lang="zh-CN"]').classList.contains('on'), false);
  assert.equal(location.hash, '#tw');
});

test('a dynamically rewritten text node becomes the new source instead of reviving old copy', t => {
  const doc = domFor(t, '<p id="copy">妳的雪鴞</p>');
  setLang('zh-TW');
  const node = doc.getElementById('copy').firstChild;
  setLang('zh-CN');
  assert.equal(node.nodeValue, '你的雪鸮');
  node.nodeValue = '換成輕鬆熊，牠陪著妳。';
  setLang('zh-TW');
  assert.equal(doc.getElementById('copy').firstChild, node, 'exercise the same text node');
  assert.equal(node.nodeValue, '換成輕鬆熊，牠陪著妳。');
  setLang('zh-CN');
  assert.equal(node.nodeValue, '换成轻松熊，它陪着你。');
  setLang('zh-TW');
  assert.equal(node.nodeValue, '換成輕鬆熊，牠陪著妳。');
  node.nodeValue = 'Preview';
  setLang('zh-CN');
  assert.equal(node.nodeValue, 'Preview', 'non-Chinese replacement must also stay current');
});

test('dynamically rewritten attributes and document title keep their new source', t => {
  const doc = domFor(t, '<button id="target" title="看看雪鴞" aria-label="看看雪鴞">看玩偶</button>');
  const target = doc.getElementById('target');
  setLang('zh-TW');
  setLang('zh-CN');
  target.setAttribute('title', '改看輕鬆熊，牠在這裡');
  target.setAttribute('aria-label', '給妳的輕鬆熊');
  doc.title = '新旅途 · 給妳';
  setLang('zh-TW');
  assert.equal(target.title, '改看輕鬆熊，牠在這裡');
  assert.equal(target.getAttribute('aria-label'), '給妳的輕鬆熊');
  assert.equal(doc.title, '新旅途 · 給妳');
  setLang('zh-CN');
  assert.equal(target.title, '改看轻松熊，它在这里');
  assert.equal(target.getAttribute('aria-label'), '给你的轻松熊');
  assert.equal(doc.title, '新旅途 · 给你');
  setLang('zh-TW');
  assert.equal(target.title, '改看輕鬆熊，牠在這裡');
  assert.equal(target.getAttribute('aria-label'), '給妳的輕鬆熊');
  assert.equal(doc.title, '新旅途 · 給妳');
});

test('data-notr exempts the complete nested subtree, including attributes', t => {
  const doc = domFor(t, `
    <section id="fixed" data-notr title="固定繁體">
      <div><span title="輕鬆熊" aria-label="雪鴞">給妳的聖誕禮物</span>
      <input placeholder="請輸入名字"><img alt="牠在這裡"></div>
    </section><p id="translated">輕鬆熊</p>
  `);
  const before = doc.getElementById('fixed').outerHTML;
  setLang('zh-CN');
  assert.equal(doc.getElementById('translated').textContent, '轻松熊');
  assert.equal(doc.getElementById('fixed').outerHTML, before);
  setLang('zh-TW');
  assert.equal(doc.getElementById('fixed').outerHTML, before);
});

test('language callbacks run after DOM translation and texture redraw; disposers unsubscribe', t => {
  const doc = domFor(t, '<p id="copy">輕鬆熊</p>');
  setLang('zh-TW');
  const order = [], texture = { needsUpdate: false };
  const removeTexture = registerTextTexture(texture, () => {
    assert.equal(doc.getElementById('copy').textContent, '轻松熊');
    assert.equal(i18n.lang, 'zh-CN');
    order.push('texture');
  });
  const removeListener = onLanguageChange(lang => {
    assert.equal(lang, 'zh-CN');
    assert.equal(doc.documentElement.lang, 'zh-CN');
    assert.equal(doc.getElementById('copy').textContent, '轻松熊');
    assert.equal(texture.needsUpdate, true);
    order.push('listener');
  });
  const eventListener = event => {
    assert.equal(event.detail.lang, 'zh-CN');
    order.push('event');
  };
  window.addEventListener('languagechange', eventListener);
  t.after(removeTexture); t.after(removeListener);
  setLang('zh-CN');
  assert.deepEqual(order, ['texture', 'listener', 'event']);
  removeTexture(); removeListener();
  window.removeEventListener('languagechange', eventListener);
  texture.needsUpdate = false;
  setLang('zh-TW');
  assert.deepEqual(order, ['texture', 'listener', 'event']);
  assert.equal(texture.needsUpdate, false);
});

test('language changes relocalise the real quest page without changing progress or inventory', t => {
  domFor(t);
  let state = createQuestState();
  for (const target of ['fox', 'can']) state = reduceQuest(state, { type: 'interact', target, inReach: true });
  Object.freeze(state);
  const snapshot = { ...state };
  setLang('zh-TW');
  const tw = questPage(state, tr);
  assert.equal(tw.target, 'spring');
  assert.equal(tw.objective, '小路另一側，有水光在石頭之間晃動。');
  setLang('zh-CN');
  const cn = questPage(state, tr);
  assert.equal(cn.objective, '小路另一侧，有水光在石头之间晃动。');
  assert.equal(questTargetLabel(state, 'spring', tr), '泉眼 · 点击装水');
  assert.equal(cn.target, tw.target);
  assert.deepEqual(state, snapshot);
  assert.equal(state.item, 'empty-can');
  setLang('zh-TW');
  assert.deepEqual(questPage(state, tr), tw);
  assert.deepEqual(state, snapshot);
  const next = reduceQuest(state, { type: 'interact', target: 'spring', inReach: true });
  assert.deepEqual(next, { stage: 'water-rose', item: 'water-can', complete: false });
  assert.equal(reduceQuest(next, { type: 'interact', target: 'rose', inReach: true }).complete, true);
});
