import { tr, onLanguageChange } from './i18n.js';

/** A local, keyboard-accessible album. Opening it does not change shared room state. */
export function createTreeMemoryUI({ photos, resolveAsset = src => src, onOpenChange = () => {}, onToggle = () => {}, canOpen = () => true }) {
  const style = document.createElement('style');
  style.dataset.treeMemoryStyle = '';
  style.textContent = `
  #tree-memory-nav{position:fixed;z-index:28;left:24px;bottom:66px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;max-width:calc(100vw - 48px);padding:12px 14px;border:1px solid #d5b67655;border-radius:18px;background:#15251fe8;backdrop-filter:blur(16px);box-shadow:0 12px 38px #0003;color:#f0e4cc}
  #tree-memory-nav .tm-nav-title{font:15px/1.5 'Songti TC',serif;letter-spacing:.08em;margin-right:4px}
  #tree-memory-nav button,#tree-memory-dialog button{min-height:44px;min-width:44px;padding:10px 14px;border:1px solid #c4ab7570;border-radius:10px;background:#ffffff06;color:#f6e8cd;font:14px/1.4 system-ui;cursor:pointer;transition:background .18s,border-color .18s}
  #tree-memory-nav button:hover,#tree-memory-dialog button:hover{background:#e6c78718;border-color:#dfc38b}
  #tree-memory-nav button:focus-visible,#tree-memory-dialog button:focus-visible{outline:3px solid #edcf91;outline-offset:3px}
  #tree-memory-nav .tm-primary{background:#e5c892;color:#223127;border-color:#e5c892}
  #tree-memory-nav .tm-primary:hover{background:#f0d6a5}
  #tree-memory-dialog{box-sizing:border-box;width:min(820px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:0;border:1px solid #d4b67588;border-radius:24px;background:radial-gradient(ellipse at 50% 0,#2d4034,#14221b 65%);color:#f5ebd7;box-shadow:0 32px 100px #000a;overflow:auto}
  #tree-memory-dialog::backdrop{background:#050b08c7;backdrop-filter:blur(9px)}
  #tree-memory-dialog .tm-content{padding:24px 28px 22px}
  #tree-memory-dialog .tm-heading-row{display:flex;justify-content:space-between;gap:18px;align-items:flex-start}
  #tree-memory-dialog .tm-eyebrow{margin:0 0 6px;color:#c5ac79;font:10px/1.5 Georgia,serif;letter-spacing:.20em}
  #tree-memory-dialog h2{margin:0;font:500 clamp(23px,4vw,30px)/1.4 'Songti TC',serif;letter-spacing:.035em;color:#f7e9c9}
  #tree-memory-dialog .tm-intro{margin:9px 0 19px;color:#c7c6b4;font:14px/1.7 system-ui}
  #tree-memory-dialog .tm-close{flex-shrink:0;padding:8px 12px}
  #tree-memory-dialog figure{margin:0}
  #tree-memory-dialog .tm-image-stage{position:relative;display:grid;place-items:center;height:min(51dvh,470px);min-height:140px;padding:10px;border:1px solid #b99d6266;background:#0a120f;border-radius:13px;box-shadow:inset 0 0 0 4px #d9bd7f09;overflow:hidden}
  #tree-memory-dialog .tm-photo{display:block;width:100%;height:100%;min-height:0;object-fit:contain;border-radius:4px}
  #tree-memory-dialog .tm-load-state{position:absolute;inset:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;color:#dbceb1;font:14px/1.7 system-ui}
  #tree-memory-dialog .tm-load-state p{margin:0;max-width:28em}
  #tree-memory-dialog .tm-caption{margin:11px 0 0;text-align:center;color:#c4c6b7;font:13px/1.6 system-ui;min-height:21px}
  #tree-memory-dialog .tm-paging{display:flex;align-items:center;justify-content:center;gap:22px;margin:12px 0 14px}
  #tree-memory-dialog .tm-counter{color:#e7cb91;font:14px/1.5 Georgia,serif;font-variant-numeric:tabular-nums;min-width:58px;text-align:center;letter-spacing:.12em}
  #tree-memory-dialog .tm-thumbnails{display:flex;justify-content:center;gap:10px}
  #tree-memory-dialog .tm-thumbnail{position:relative;display:grid;place-items:center;width:60px;height:66px;min-height:44px;padding:4px;border-radius:8px;background:#0b1711;overflow:hidden}
  #tree-memory-dialog .tm-thumbnail img{display:block;position:relative;z-index:1;width:100%;height:100%;object-fit:contain;min-height:0;border-radius:4px}
  #tree-memory-dialog .tm-thumbnail .tm-thumb-number{position:absolute;font:15px Georgia,serif;color:#d4b980}
  #tree-memory-dialog .tm-thumbnail[aria-pressed=true]{background:#d7b97820;border-color:#f0d49a;box-shadow:0 0 0 1px #f0d49a}
  #tree-memory-nav[hidden],#tree-memory-dialog [hidden]{display:none!important}
  @media(max-width:600px){#tree-memory-nav{left:12px;bottom:57px;max-width:calc(100vw - 24px);gap:8px;padding:10px}#tree-memory-nav .tm-nav-title{font-size:14px;width:100%}#tree-memory-nav button{font-size:13px;padding:9px 12px}#tree-memory-dialog{border-radius:19px}#tree-memory-dialog .tm-content{padding:20px 16px 18px}#tree-memory-dialog .tm-intro{font-size:13px;margin-bottom:14px}#tree-memory-dialog .tm-image-stage{height:43dvh;padding:7px}#tree-memory-dialog .tm-heading-row{gap:8px}#tree-memory-dialog .tm-paging{margin:10px 0;gap:16px}#tree-memory-dialog .tm-thumbnails{gap:8px}#tree-memory-dialog .tm-thumbnail{width:52px;height:58px}}
  @media(prefers-reduced-motion:reduce){#tree-memory-nav button,#tree-memory-dialog button{transition:none}}
  `;
  document.head.append(style);

  const nav = document.createElement('nav');
  nav.id = 'tree-memory-nav'; nav.hidden = true; nav.dataset.notr = '';
  nav.innerHTML = '<span class="tm-nav-title"></span><button type="button" class="tm-toggle"></button><button type="button" class="tm-browse tm-primary" aria-haspopup="dialog"></button>';
  const dialog = document.createElement('dialog');
  dialog.id = 'tree-memory-dialog'; dialog.dataset.notr = '';
  dialog.setAttribute('aria-labelledby', 'tree-memory-heading');
  dialog.setAttribute('aria-describedby', 'tree-memory-intro');
  dialog.innerHTML = '<section class="tm-content"><header class="tm-heading-row"><div><p class="tm-eyebrow">MOMENTS IN STARLIGHT</p><h2 id="tree-memory-heading"></h2></div><button type="button" class="tm-close"></button></header><p id="tree-memory-intro" class="tm-intro"></p><figure><div class="tm-image-stage" aria-busy="false"></div><figcaption class="tm-caption"></figcaption></figure><div class="tm-paging"><button type="button" class="tm-prev"></button><span class="tm-counter" role="status" aria-live="polite" aria-atomic="true"></span><button type="button" class="tm-next"></button></div><div class="tm-thumbnails" role="group"></div></section>';
  document.body.append(nav, dialog);
  const find = cls => dialog.querySelector(`.${cls}`);
  const closeButton = find('tm-close'), prevButton = find('tm-prev'), nextButton = find('tm-next');
  const stage = find('tm-image-stage'), caption = find('tm-caption'), counter = find('tm-counter');
  const thumbnails = find('tm-thumbnails'), toggleButton = nav.querySelector('.tm-toggle'), browseButton = nav.querySelector('.tm-browse');
  let selected = 0, opened = false, disposed = false, available = false, expanded = false;
  let previousFocus = null, loadVersion = 0, activeImage = null, loadState = 'loading', statusText = null, retryButton = null;
  const removers = [];
  const listen = (target, event, listener) => { target.addEventListener(event, listener); removers.push(() => target.removeEventListener(event, listener)); };
  const number = i => String(i + 1).padStart(2, '0');
  const wrap = index => photos.length ? ((Math.trunc(Number.isFinite(index) ? index : 0) % photos.length) + photos.length) % photos.length : 0;
  const syncNav = () => { nav.hidden = !available || opened || disposed; };

  const thumbButtons = photos.map((photo, index) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'tm-thumbnail'; button.dataset.photoIndex = String(index);
    const fallback = document.createElement('span'); fallback.className = 'tm-thumb-number'; fallback.textContent = number(index); fallback.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img'); image.alt = ''; image.decoding = 'async'; image.loading = 'lazy';
    listen(image, 'error', () => { image.hidden = true; });
    try { image.src = resolveAsset(photo.src); } catch { image.hidden = true; }
    button.append(fallback, image); thumbnails.append(button);
    listen(button, 'click', () => select(index));
    return button;
  });

  function renderLoadCopy() {
    if (!statusText) return;
    statusText.textContent = tr(loadState === 'error' ? '這張照片暫時沒能展開。可以重試，或先翻看下一張。' : '正在展開這一刻…');
    if (retryButton) retryButton.textContent = tr('重新載入');
  }
  function renderSelection() {
    const photo = photos[selected];
    counter.textContent = photos.length ? `${number(selected)} / ${String(photos.length).padStart(2, '0')}` : '00 / 00';
    counter.setAttribute('aria-label', tr(`第 ${selected + 1} 張，共 ${photos.length} 張照片`));
    caption.textContent = tr(photo?.alt ?? '');
    if (activeImage) activeImage.alt = tr(photo?.alt ?? '');
    thumbButtons.forEach((button, index) => {
      button.setAttribute('aria-label', tr(`第 ${index + 1} 張照片：${photos[index].alt}`));
      button.setAttribute('aria-pressed', String(index === selected));
    });
  }
  function renderLanguage() {
    if (disposed) return;
    nav.setAttribute('aria-label', tr('照片樹互動'));
    nav.querySelector('.tm-nav-title').textContent = tr('樹上的回憶');
    toggleButton.textContent = tr(expanded ? '把星光收回' : '讓星光散開');
    toggleButton.setAttribute('aria-pressed', String(expanded));
    browseButton.textContent = tr('翻開照片');
    dialog.querySelector('#tree-memory-heading').textContent = tr('把日常留在星光裡');
    dialog.querySelector('#tree-memory-intro').textContent = tr('五張照片，一棵只屬於我們的樹。');
    closeButton.textContent = tr('關閉'); closeButton.setAttribute('aria-label', tr('關閉照片相簿'));
    prevButton.textContent = tr('上一張'); nextButton.textContent = tr('下一張');
    thumbnails.setAttribute('aria-label', tr('選擇照片'));
    renderSelection(); renderLoadCopy();
  }
  function cancelImage() {
    loadVersion++;
    if (activeImage) activeImage.onload = activeImage.onerror = null;
    activeImage = null;
  }
  function loadSelected() {
    cancelImage();
    const version = loadVersion, photo = photos[selected];
    const image = document.createElement('img');
    activeImage = image; image.className = 'tm-photo'; image.alt = tr(photo.alt); image.hidden = true; image.decoding = 'async';
    image.width = photo.width; image.height = photo.height;
    const status = document.createElement('div'); status.className = 'tm-load-state'; status.setAttribute('role', 'status');
    statusText = document.createElement('p'); retryButton = document.createElement('button'); retryButton.type = 'button'; retryButton.hidden = true;
    retryButton.onclick = () => { if (opened && !disposed) loadSelected(); };
    status.append(statusText, retryButton); stage.replaceChildren(image, status); stage.setAttribute('aria-busy', 'true');
    loadState = 'loading'; renderLoadCopy();
    const isCurrent = () => !disposed && opened && version === loadVersion && activeImage === image;
    image.onload = () => {
      if (!isCurrent()) return;
      loadState = 'ready'; image.hidden = false; status.hidden = true; stage.setAttribute('aria-busy', 'false');
    };
    image.onerror = () => {
      if (!isCurrent()) return;
      loadState = 'error'; image.hidden = true; retryButton.hidden = false; stage.setAttribute('aria-busy', 'false'); renderLoadCopy();
    };
    try { image.src = resolveAsset(photo.src); } catch { image.onerror(); }
  }
  function select(index) {
    if (!opened || disposed || !photos.length) return;
    selected = wrap(index); renderSelection(); loadSelected();
  }
  function finishClose() {
    if (!opened) return;
    opened = false; cancelImage(); syncNav(); onOpenChange(false);
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }
  function close() {
    if (!opened) return;
    // Close the top layer before restoring focus to an otherwise inert trigger.
    if (dialog.open) dialog.close();
    finishClose();
  }
  function open(index = 0) {
    if (disposed || !photos.length || !canOpen()) return false;
    if (opened) { select(index); return true; }
    previousFocus = document.activeElement;
    dialog.showModal(); opened = true; syncNav(); onOpenChange(true); select(index); closeButton.focus({ preventScroll: true });
    return true;
  }
  listen(closeButton, 'click', close);
  listen(prevButton, 'click', () => select(selected - 1));
  listen(nextButton, 'click', () => select(selected + 1));
  listen(browseButton, 'click', () => open(selected));
  listen(toggleButton, 'click', () => { if (available && !opened && !disposed && canOpen()) onToggle(); });
  listen(dialog, 'cancel', event => { event.preventDefault(); event.stopPropagation(); close(); });
  listen(dialog, 'close', () => { if (!dialog.open) finishClose(); });
  listen(dialog, 'click', event => { if (event.target === dialog) close(); });
  listen(dialog, 'keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); select(selected - 1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); select(selected + 1); }
  });
  listen(dialog, 'keyup', event => event.stopPropagation());
  const unsubscribe = onLanguageChange(renderLanguage);
  renderLanguage();

  return {
    open, close,
    update(nextAvailable, nextExpanded) {
      if (disposed) return;
      const nextA = !!nextAvailable, nextE = !!nextExpanded;
      if (nextA === available && nextE === expanded) return;
      available = nextA; expanded = nextE;
      syncNav(); toggleButton.textContent = tr(expanded ? '把星光收回' : '讓星光散開');
      toggleButton.setAttribute('aria-pressed', String(expanded));
    },
    dispose() {
      if (disposed) return;
      close(); disposed = true; cancelImage(); unsubscribe();
      removers.forEach(remove => remove()); nav.remove(); dialog.remove(); style.remove();
    },
    get isOpen() { return opened; },
  };
}
