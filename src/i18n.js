import { Converter } from 'opencc-js';

// Bundled dictionaries cover both Simplified and Traditional source copy offline.
// Source text is retained separately so switching never loses pronouns or context.
const convertTW = Converter({ from: 'cn', to: 'twp' });
const convertCN = Converter({ from: 'twp', to: 'cn' });
const KEY = 'artemis-lang';
const cache = new Map();
const textures = new Set();
const listeners = new Set();
const originals = new WeakMap();
const attributes = new WeakMap();
const chinese = /[\u3400-\u9fff]/;

export function resolveLanguage(hash = '', saved = null) {
  const h = hash.toLowerCase();
  if (['#tw', '#zh-tw', '#hant', '#zh-hant'].includes(h)) return 'zh-TW';
  if (['#cn', '#zh-cn', '#hans', '#zh-hans'].includes(h)) return 'zh-CN';
  return saved === 'zh-CN' ? 'zh-CN' : 'zh-TW';
}

function initialLang() {
  let saved = null;
  try { saved = globalThis.localStorage?.getItem(KEY); } catch { /* storage may be disabled for file:// */ }
  return resolveLanguage(globalThis.location?.hash, saved);
}

export const i18n = { lang: initialLang() };

export function tr(text, lang = i18n.lang) {
  if (text == null || !chinese.test(String(text))) return text;
  const source = String(text), key = `${lang}\0${source}`;
  if (cache.has(key)) return cache.get(key);
  let result = lang === 'zh-CN' ? convertCN(source) : convertTW(source);
  // Only apply toward Simplified; never guess the gender of a source “你”.
  if (lang === 'zh-CN') result = result.replaceAll('妳', '你').replaceAll('牠', '它')
    .replaceAll('对象', '物品').replaceAll('交互', '互动').replaceAll('拖曳', '拖动').replaceAll('洋装', '连衣裙')
    .replaceAll('打开我们的圣诞夜', '开启我们的圣诞夜').replaceAll('狐狸的小请托', '狐狸的小请求');
  if (cache.size >= 2048) cache.clear();
  cache.set(key, result);
  return result;
}

export function registerTextTexture(tex, redraw) {
  const entry = { tex, redraw };
  textures.add(entry);
  return () => textures.delete(entry);
}

export function onLanguageChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function translatedRecord(previous, current) {
  const source = previous && current === previous.rendered ? previous.source : current;
  return { source, rendered: tr(source) };
}

function translateDom() {
  if (typeof document === 'undefined') return;
  const walker = document.createTreeWalker(document.body, 4, {
    acceptNode: (node) => node.parentElement?.closest('script,style,canvas,[data-notr]') ? 2 : 1,
  });
  let node;
  while ((node = walker.nextNode())) {
    if (!chinese.test(node.nodeValue) && !originals.has(node)) continue;
    const record = translatedRecord(originals.get(node), node.nodeValue);
    originals.set(node, record);
    node.nodeValue = record.rendered;
  }
  for (const element of document.querySelectorAll('[title],[aria-label],[placeholder],[alt]')) {
    if (element.closest('[data-notr]')) continue;
    const records = attributes.get(element) || new Map();
    for (const name of ['title', 'aria-label', 'placeholder', 'alt']) {
      if (!element.hasAttribute(name)) continue;
      const current = element.getAttribute(name);
      if (!chinese.test(current) && !records.has(name)) continue;
      const record = translatedRecord(records.get(name), current);
      records.set(name, record);
      element.setAttribute(name, record.rendered);
    }
    attributes.set(element, records);
  }
  const title = document.querySelector('title');
  if (title) {
    const record = translatedRecord(originals.get(title), document.title);
    originals.set(title, record);
    document.title = record.rendered;
  }
  document.documentElement.lang = i18n.lang;
  document.querySelectorAll('[data-lang]').forEach((button) => {
    const active = button.dataset.lang === i18n.lang;
    button.classList.toggle('on', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

export function setLang(lang) {
  i18n.lang = lang === 'zh-TW' ? 'zh-TW' : 'zh-CN';
  try { globalThis.localStorage?.setItem(KEY, i18n.lang); } catch { /* optional persistence */ }
  if (typeof location !== 'undefined') {
    const hash = i18n.lang === 'zh-TW' ? '#tw' : '#cn';
    try { history.replaceState(null, '', hash); }
    catch { if (location.hash !== hash) location.hash = hash; }
  }
  translateDom();
  for (const { tex, redraw } of textures) { redraw(); tex.needsUpdate = true; }
  for (const callback of listeners) callback(i18n.lang);
  if (typeof window !== 'undefined') window.dispatchEvent(new window.CustomEvent('languagechange', { detail: { lang: i18n.lang } }));
}

export function initLang() { translateDom(); }
