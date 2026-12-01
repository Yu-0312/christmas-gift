import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tr, registerTextTexture } from './i18n.js';

// ---------- deterministic random ----------
let _seed = 1337;
export function srand(s) { _seed = s >>> 0 || 1; }
export function rnd() {
  _seed ^= _seed << 13; _seed >>>= 0;
  _seed ^= _seed >>> 17;
  _seed ^= _seed << 5; _seed >>>= 0;
  return _seed / 4294967296;
}
export const rr = (a, b) => a + (b - a) * rnd();
export const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const easeOutElastic = (t) => {
  if (t <= 0) return 0; if (t >= 1) return 1;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1;
};

// ---------- palette ----------
export const C = {
  wall: 0xe9c79d, wallDark: 0xa88462, copper: 0xc8956a, copperDark: 0x6e472d,
  amber: 0xf0b070, cream: 0xf1d7b4, charcoal: 0x1d1a17, ice: 0x6cb8ff,
};

// ---------- canvas textures ----------
export function canvasTex(w, h, draw, { repeat, srgb = true, aniso = 4 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.userData.canvas = c; t.userData.ctx = g;
  return t;
}

export function noiseSpeckle(g, w, h, n, alpha, light = false) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    const s = Math.random() * 2.2 + 0.4;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

// worn metal panel texture
export function panelTexture(base = '#e9c79d', { lines = true, rivets = true, grime = 0.22, cells = [4, 4] } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // large soft grime blotches
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 90;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = Math.random() < 0.7;
      gr.addColorStop(0, dark ? `rgba(60,38,20,${grime * Math.random() * 0.6})` : `rgba(255,240,215,${0.12 * Math.random()})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // vertical streaks
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(70,45,25,${Math.random() * 0.06})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 20 + Math.random() * 120);
    }
    noiseSpeckle(g, w, h, 5000, 0.12);
    noiseSpeckle(g, w, h, 1500, 0.08, true);
    if (lines) {
      const cw = w / cells[0], ch = h / cells[1];
      for (let i = 0; i <= cells[0]; i++) {
        g.fillStyle = 'rgba(40,24,12,0.55)'; g.fillRect(i * cw - 1.5, 0, 3, h);
        g.fillStyle = 'rgba(255,235,205,0.25)'; g.fillRect(i * cw + 1.5, 0, 1, h);
      }
      for (let j = 0; j <= cells[1]; j++) {
        g.fillStyle = 'rgba(40,24,12,0.55)'; g.fillRect(0, j * ch - 1.5, w, 3);
        g.fillStyle = 'rgba(255,235,205,0.25)'; g.fillRect(0, j * ch + 1.5, w, 1);
      }
      if (rivets) {
        for (let i = 0; i < cells[0]; i++) for (let j = 0; j < cells[1]; j++) {
          for (const [ox, oy] of [[8, 8], [cw - 8, 8], [8, ch - 8], [cw - 8, ch - 8]]) {
            const x = i * cw + ox, y = j * ch + oy;
            g.fillStyle = 'rgba(50,30,15,0.6)'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
            g.fillStyle = 'rgba(255,240,220,0.5)'; g.beginPath(); g.arc(x - 0.7, y - 0.7, 1.1, 0, 7); g.fill();
          }
        }
      }
    }
  }, { repeat: [1, 1] });
}

export function floorGridTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#23201c'; g.fillRect(0, 0, w, h);
    const n = 16, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 26 + Math.random() * 10;
      g.fillStyle = `rgb(${v + 6},${v + 3},${v})`;
      g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
      g.fillStyle = 'rgba(0,0,0,0.65)';
      g.fillRect(i * s + s * 0.3, j * s + s * 0.3, s * 0.4, s * 0.4);
    }
    // plate seams
    g.fillStyle = 'rgba(120,90,60,0.35)';
    for (let i = 0; i <= 4; i++) { g.fillRect(i * w / 4 - 1, 0, 2, h); g.fillRect(0, i * h / 4 - 1, w, 2); }
    noiseSpeckle(g, w, h, 4000, 0.15, true);
    noiseSpeckle(g, w, h, 3000, 0.2);
  }, { repeat: [4, 4] });
}

export function floorRoughTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#555'; g.fillRect(0, 0, w, h);
    const n = 16, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = `rgb(${70 + Math.random() * 30},0,0)`;
      g.fillStyle = `rgb(${60 + Math.random() * 40},${60 + Math.random() * 40},${60 + Math.random() * 40})`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      g.fillStyle = '#fff'; g.fillRect(i * s + s * 0.3, j * s + s * 0.3, s * 0.4, s * 0.4);
    }
  }, { repeat: [4, 4], srgb: false });
}

export function plaidTexture(c1, c2, c3) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = c1; g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.55;
    for (let i = 0; i < 4; i++) {
      g.fillStyle = c2; g.fillRect(i * 64 + 10, 0, 22, h); g.fillRect(0, i * 64 + 10, w, 22);
      g.fillStyle = c3; g.fillRect(i * 64 + 44, 0, 5, h); g.fillRect(0, i * 64 + 44, w, 5);
    }
    g.globalAlpha = 1;
    // weave texture
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${y % 4 ? 0.05 : 0.1})`; g.fillRect(0, y, w, 1); }
    noiseSpeckle(g, w, h, 1500, 0.12);
  });
}

export function knitTexture(base, stripe) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.beginPath(); g.ellipse(x + 2, y + 4, 2, 4, 0.5, 0, 7); g.fill();
      g.beginPath(); g.ellipse(x + 6, y + 4, 2, 4, -0.5, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.beginPath(); g.ellipse(x + 2, y + 3, 1, 2.5, 0.5, 0, 7); g.fill();
    }
    if (stripe) {
      g.fillStyle = stripe;
      for (const y of [60, 76, 150, 166]) { g.globalAlpha = 0.8; g.fillRect(0, y, w, 8); }
      g.globalAlpha = 1;
    }
  }, { repeat: [1, 1] });
}

export function screenTexture(kind = 'cyan', w = 256, h = 160) {
  return canvasTex(w, h, (g) => drawScreen(g, w, h, kind, 0));
}
export function drawScreen(g, w, h, kind, t) {
  const col = kind === 'cyan' ? '#5fe4d8' : kind === 'amber' ? '#ffb25e' : '#9fd4ff';
  g.fillStyle = '#050605'; g.fillRect(0, 0, w, h);
  g.strokeStyle = col; g.fillStyle = col; g.globalAlpha = 0.25;
  for (let x = 0; x < w; x += w / 8) g.fillRect(x, 0, 1, h);
  for (let y = 0; y < h; y += h / 6) g.fillRect(0, y, w, 1);
  g.globalAlpha = 0.95; g.lineWidth = 2;
  g.beginPath();
  for (let x = 0; x <= w; x += 3) {
    const y = h * 0.55 + Math.sin(x * 0.05 + t * 2) * h * 0.16 + Math.sin(x * 0.17 + t * 5) * h * 0.05;
    x ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.font = `bold ${Math.floor(h * 0.12)}px monospace`;
  g.fillText(kind === 'cyan' ? 'O2 21.4%  CO2 .04' : 'ORBIT 408km  +7.66', 8, h * 0.17);
  g.globalAlpha = 0.7;
  for (let i = 0; i < 6; i++) g.fillRect(8 + i * (w / 7), h * 0.82, w / 10, h * 0.08 * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7 + t))));
  g.globalAlpha = 1;
  // scanlines
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
}

export function textTexture(text, { w = 512, h = 128, font = 'bold 72px sans-serif', color = '#f0b070', bg = null, glow = 0 } = {}) {
  const draw = (g) => {
    g.clearRect(0, 0, w, h);
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.save();
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (glow) { g.shadowColor = color; g.shadowBlur = glow; }
    g.fillStyle = color; g.fillText(tr(text), w / 2, h / 2);
    g.restore();
  };
  const tex = canvasTex(w, h, draw);
  if (/[\u4e00-\u9fff]/.test(text)) registerTextTexture(tex, () => draw(tex.userData.ctx));
  return tex;
}

export function radialSprite(inner = 'rgba(255,220,160,1)', outer = 'rgba(255,160,60,0)', size = 128) {
  return canvasTex(size, size, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, inner); gr.addColorStop(0.2, inner.replace(/[\d.]+\)$/, '0.6)')); gr.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.22)')); gr.addColorStop(0.7, inner.replace(/[\d.]+\)$/, '0.06)')); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });
}

export function starFlareTexture() {
  return canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c * 0.35);
    gr.addColorStop(0, 'rgba(255,240,210,1)'); gr.addColorStop(1, 'rgba(255,190,110,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const lg = dx ? g.createLinearGradient(0, c, w, c) : g.createLinearGradient(c, 0, c, w);
      lg.addColorStop(0, 'rgba(255,200,120,0)'); lg.addColorStop(0.5, 'rgba(255,235,200,0.95)'); lg.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = lg;
      if (dx) g.fillRect(0, c - 1.2, w, 2.4); else g.fillRect(c - 1.2, 0, 2.4, w);
    }
  });
}

// ---------- geometry helpers ----------
export function rbox(w, h, d, r = 0.02, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
}

export function mesh(geo, mat, x = 0, y = 0, z = 0, parent = null, { cast = true, recv = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = recv;
  if (parent) parent.add(m);
  return m;
}

export function roundedRectShape(w, h, r, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function roundedRectPath(w, h, r, cx = 0, cy = 0) {
  const s = new THREE.Path();
  const x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function heartShape(s = 1) {
  const h = new THREE.Shape();
  h.moveTo(0, -0.9 * s);
  h.bezierCurveTo(-0.15 * s, -0.7 * s, -1.0 * s, -0.25 * s, -1.0 * s, 0.25 * s);
  h.bezierCurveTo(-1.0 * s, 0.75 * s, -0.4 * s, 0.95 * s, 0, 0.5 * s);
  h.bezierCurveTo(0.4 * s, 0.95 * s, 1.0 * s, 0.75 * s, 1.0 * s, 0.25 * s);
  h.bezierCurveTo(1.0 * s, -0.25 * s, 0.15 * s, -0.7 * s, 0, -0.9 * s);
  return h;
}

export function starShape(R = 1, r = 0.45, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const rad = i % 2 ? r : R;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  return s;
}

// interactive registration
export const interactives = [];
export function makeInteractive(obj, label, onClick, extra = {}) {
  obj.userData.interact = { label, onClick, ...extra };
  interactives.push(obj);
  return obj;
}

// collision obstacles (XZ)
export const colliders = [];
export const collisionLevel = { current: 0 }; // colliders created while this is 1 belong to the rooftop level
export function addBoxCollider(minX, minZ, maxX, maxZ, tag = '') { colliders.push({ type: 'box', minX, minZ, maxX, maxZ, tag, level: collisionLevel.current }); }
export function addCircleCollider(x, z, r, tag = '') { colliders.push({ type: 'circle', x, z, r, tag, level: collisionLevel.current }); }

// shared clock-ish
export const state = {
  time: 0, zeroG: false, wire: false, shadowDirty: true, outside: false,
};
