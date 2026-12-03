import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTreeMemoryUI } from '../src/tree-memory-ui.js';
import { TREE_PHOTOS } from '../src/tree-photo-data.js';
import { i18n, setLang, tr } from '../src/i18n.js';

function setup(t, overrides = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><button id="return">回到探索</button></body></html>', { url: 'https://gift.example/#tw' });
  const previous = new Map(['window', 'document', 'location', 'history', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of previous.keys()) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'window' ? dom.window : dom.window[key] });
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event('close')); };
  const previousLang = i18n.lang; i18n.lang = 'zh-TW';
  const changes = [], toggles = [];
  const ui = createTreeMemoryUI({ photos: TREE_PHOTOS, resolveAsset: src => `/bundled/${src}`, onOpenChange: value => changes.push(value), onToggle: () => toggles.push(true), ...overrides });
  const doc = dom.window.document, dialog = doc.querySelector('#tree-memory-dialog');
  t.after(() => {
    ui.dispose(); dom.window.close(); i18n.lang = previousLang;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  });
  return { ui, doc, dialog, changes, toggles, win: dom.window, find: cls => dialog.querySelector(`.${cls}`) };
}

test('album selects every supplied photograph, wraps both directions and honors the asset resolver', t => {
  const { ui, find, dialog } = setup(t);
  assert.equal(ui.open(0), true);
  assert.equal(find('tm-counter').textContent, '01 / 05');
  for (let i = 0; i < TREE_PHOTOS.length; i++) {
    dialog.querySelector(`[data-photo-index="${i}"]`).click();
    assert.equal(find('tm-photo').getAttribute('src'), `/bundled/${TREE_PHOTOS[i].src}`);
    assert.equal(find('tm-photo').alt, tr(TREE_PHOTOS[i].alt));
    assert.equal(find('tm-counter').textContent, `0${i + 1} / 05`);
    assert.equal(dialog.querySelectorAll('.tm-thumbnail[aria-pressed="true"]').length, 1);
  }
  find('tm-next').click(); assert.equal(find('tm-counter').textContent, '01 / 05');
  find('tm-prev').click(); assert.equal(find('tm-counter').textContent, '05 / 05');
  assert.match(document.querySelector('[data-tree-memory-style]').textContent, /\.tm-photo\{[^}]*object-fit:contain/);
});

test('proximity permission, modal notifications, keyboard isolation and focus restoration are consistent', t => {
  let near = false;
  const { ui, doc, dialog, find, changes, toggles, win } = setup(t, { canOpen: () => near });
  const origin = doc.getElementById('return'); origin.focus();
  assert.equal(ui.open(), false); assert.equal(ui.isOpen, false); assert.deepEqual(changes, []);
  ui.update(true, false); doc.querySelector('.tm-toggle').click(); assert.deepEqual(toggles, []);
  near = true; doc.querySelector('.tm-toggle').click(); assert.deepEqual(toggles, [true]);
  assert.equal(ui.open(0), true); assert.equal(ui.open(1), true); assert.deepEqual(changes, [true]);
  assert.equal(doc.activeElement, find('tm-close'));
  assert.equal(doc.getElementById('tree-memory-nav').hidden, true);
  let escapedKeys = 0;
  const onKey = () => escapedKeys++;
  win.addEventListener('keydown', onKey);
  dialog.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  assert.equal(find('tm-counter').textContent, '01 / 05');
  dialog.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  assert.equal(find('tm-counter').textContent, '02 / 05');
  dialog.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'w', bubbles: true, cancelable: true }));
  dialog.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  ui.close(); assert.equal(escapedKeys, 0); assert.deepEqual(changes, [true, false]);
  assert.equal(doc.activeElement, origin); assert.equal(ui.isOpen, false); assert.equal(dialog.open, false);
  assert.equal(doc.getElementById('tree-memory-nav').hidden, false);
  win.removeEventListener('keydown', onKey);
});

test('language changes preserve the chosen photograph and idle frame updates do not mutate the DOM', t => {
  const { ui, doc, dialog, find, win } = setup(t);
  ui.update(true, true); ui.open(3);
  const image = find('tm-photo');
  setLang('zh-CN');
  assert.equal(find('tm-counter').textContent, '04 / 05');
  assert.equal(find('tm-photo'), image, 'language selection must not reload the photograph');
  assert.equal(find('tm-caption').textContent, tr(TREE_PHOTOS[3].alt, 'zh-CN'));
  assert.equal(dialog.querySelector('h2').textContent, '把日常留在星光里');
  assert.equal(doc.querySelector('.tm-toggle').textContent, '把星光收回');
  setLang('zh-TW'); assert.equal(dialog.querySelector('h2').textContent, '把日常留在星光裡');
  const observer = new win.MutationObserver(() => {});
  observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true });
  for (let i = 0; i < 120; i++) ui.update(true, true);
  assert.deepEqual(observer.takeRecords(), []);
  observer.disconnect();
});

test('failed and late image loads cannot show broken photos or overwrite a later selection', t => {
  const { ui, find, win } = setup(t);
  ui.open(0);
  const oldImage = find('tm-photo'), oldLoad = oldImage.onload, oldError = oldImage.onerror;
  find('tm-next').click();
  const currentImage = find('tm-photo');
  oldLoad(); oldError();
  assert.equal(find('tm-photo'), currentImage); assert.equal(currentImage.hidden, true);
  assert.equal(find('tm-image-stage').getAttribute('aria-busy'), 'true');
  currentImage.dispatchEvent(new win.Event('error'));
  assert.equal(currentImage.hidden, true); assert.equal(find('tm-image-stage').getAttribute('aria-busy'), 'false');
  assert.match(find('tm-load-state').textContent, /重新載入/);
  find('tm-load-state').querySelector('button').click();
  const retryImage = find('tm-photo'), retryLoad = retryImage.onload;
  assert.notEqual(retryImage, currentImage);
  retryImage.dispatchEvent(new win.Event('load'));
  assert.equal(retryImage.hidden, false); assert.equal(find('tm-load-state').hidden, true);
  ui.close(); retryLoad();
  assert.equal(ui.isOpen, false); assert.equal(retryImage.onload, null);
});

test('dispose removes controls and styles, closes once, and unsubscribes language rendering', t => {
  const { ui, doc, dialog, changes } = setup(t);
  ui.update(true, false); ui.open(2);
  const heading = dialog.querySelector('h2');
  ui.dispose(); ui.dispose();
  assert.deepEqual(changes, [true, false]);
  assert.equal(doc.querySelector('#tree-memory-nav'), null);
  assert.equal(doc.querySelector('#tree-memory-dialog'), null);
  assert.equal(doc.querySelector('[data-tree-memory-style]'), null);
  setLang('zh-CN');
  assert.equal(heading.textContent, '把日常留在星光裡', 'detached UI must not keep receiving language callbacks');
  assert.equal(ui.open(), false); ui.update(true, true);
  assert.equal(ui.isOpen, false);
});
