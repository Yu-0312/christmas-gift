// Simplified (default) / Traditional Chinese switch.
// All UI text is authored in Simplified Chinese; Traditional is produced with a
// character + phrase map generated offline with OpenCC (s2twp) for every string in this project.
import ZH from './zhmap.json';

const PHRASES = Object.entries(ZH.p).sort((a, b) => b[0].length - a[0].length);
const CHARS = ZH.c;
const KEY = 'artemis-lang';

function initialLang() {
  const h = (location.hash || '').toLowerCase();
  if (h === '#tw' || h === '#zh-tw' || h === '#hant') return 'zh-TW';
  if (h === '#cn' || h === '#zh-cn' || h === '#hans') return 'zh-CN';
  try { const v = localStorage.getItem(KEY); if (v === 'zh-TW' || v === 'zh-CN') return v; } catch (e) { /* storage unavailable */ }
  return 'zh-TW'; // This Christmas gift is for 依依; keep the language switch available.
}

export const i18n = { lang: initialLang() };
const textures = [];
const original = new WeakMap();

export function tr(s) {
  if (i18n.lang !== 'zh-TW' || !s) return s;
  let out = String(s);
  for (const [k, v] of PHRASES) if (out.includes(k)) out = out.split(k).join(v);
  return out.replace(/[一-鿿]/g, (c) => CHARS[c] || c);
}

// canvas textures whose text must follow the language
export function registerTextTexture(tex, redraw) { textures.push({ tex, redraw }); }

function translateDom() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && (/^(SCRIPT|STYLE|CANVAS)$/.test(n.parentElement.tagName) || n.parentElement.hasAttribute('data-notr')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    if (!/[一-鿿]/.test(n.nodeValue) && !original.has(n)) continue;
    if (!original.has(n)) original.set(n, n.nodeValue);
    n.nodeValue = tr(original.get(n));
  }
  document.querySelectorAll('[title]:not([data-notr])').forEach((el) => {
    if (!el.dataset.titleZh) el.dataset.titleZh = el.getAttribute('title');
    el.setAttribute('title', tr(el.dataset.titleZh));
  });
  if (!document.documentElement.dataset.titleZh) document.documentElement.dataset.titleZh = document.title;
  document.title = tr(document.documentElement.dataset.titleZh);
  document.documentElement.lang = i18n.lang;
  document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === i18n.lang));
  const sw = document.getElementById('b-lang');
  if (sw) sw.textContent = i18n.lang === 'zh-TW' ? '简' : '繁';
}

export function setLang(lang) {
  i18n.lang = lang === 'zh-TW' ? 'zh-TW' : 'zh-CN';
  try { localStorage.setItem(KEY, i18n.lang); } catch (e) { /* ignore */ }
  translateDom();
  for (const t of textures) { t.redraw(); t.tex.needsUpdate = true; }
}

export function initLang() { translateDom(); }
