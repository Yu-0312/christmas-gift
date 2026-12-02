import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batcher } from './batch.js';
import {
  C, rnd, rr, srand, pick, canvasTex, panelTexture, floorGridTexture, screenTexture, drawScreen,
  textTexture, radialSprite, rbox, mesh, roundedRectShape, roundedRectPath, makeInteractive, addBoxCollider,
  addCircleCollider, noiseSpeckle, knitTexture, state, clamp, starShape,
} from './util.js';
import { sfxSlide, sfxHiss, sfxSoft, sfxPop } from './audio.js';
import { tr, registerTextTexture } from './i18n.js';

export const ROOM = { W: 8.2, D: 8.3, H: 4.8, x0: -4.1, x1: 4.1, z0: -4.15, z1: 4.15 };
export const WIN = { w: 6.0, h: 2.5, cy: 2.42, r: 0.38, z: -4.15 };

export const M = {}; // shared materials
function makeMaterials() {
  const wallTex = panelTexture('#e2bf94', { cells: [3, 3] });
  const wallDarkTex = panelTexture('#a88462', { cells: [2, 4], grime: 0.3 });
  M.wall = new THREE.MeshStandardMaterial({ map: wallTex, color: 0xffffff, roughness: 0.72, metalness: 0.28 });
  M.wallDark = new THREE.MeshStandardMaterial({ map: wallDarkTex, roughness: 0.65, metalness: 0.35 });
  M.module = new THREE.MeshStandardMaterial({ map: panelTexture('#9c7a58', { cells: [1, 1], grime: 0.35 }), roughness: 0.6, metalness: 0.45 });
  M.moduleLight = new THREE.MeshStandardMaterial({ map: panelTexture('#c9a57c', { cells: [1, 1], grime: 0.3 }), roughness: 0.62, metalness: 0.38 });
  M.copper = new THREE.MeshStandardMaterial({ color: C.copper, roughness: 0.34, metalness: 0.88 });
  M.copperDark = new THREE.MeshStandardMaterial({ color: C.copperDark, roughness: 0.42, metalness: 0.85 });
  M.bronzeDoor = new THREE.MeshStandardMaterial({ map: panelTexture('#5d3e27', { cells: [1, 2], grime: 0.4 }), roughness: 0.45, metalness: 0.8 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.45, metalness: 0.8 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 0.5, metalness: 0.4 });
  M.amber = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.amber).multiplyScalar(1.05) });
  M.amberSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.amber).multiplyScalar(0.55) });
  M.warmLamp = new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: 0xffb062, emissiveIntensity: 1.6, roughness: 0.8 });
  M.cream = new THREE.MeshStandardMaterial({ color: C.cream, roughness: 0.95, metalness: 0 });
  M.fabricDark = new THREE.MeshPhysicalMaterial({ color: 0x302a26, bumpMap: fabricRelief(), bumpScale: .0006, roughness: .96, sheen: .28, sheenRoughness: 1, specularIntensity: .12 });
  M.walnut = new THREE.MeshStandardMaterial({ map: woodTexture('#3a2416'), roughness: .70, metalness: 0 });
  M.walnutLight = new THREE.MeshStandardMaterial({ map: woodTexture('#6a4429'), roughness: .66, metalness: 0 });
  for (const mat of [M.walnut, M.walnutLight]) {
    mat.bumpMap = mat.map.clone(); mat.bumpMap.colorSpace = THREE.NoColorSpace;
    mat.bumpScale = .0008; mat.map.anisotropy = mat.bumpMap.anisotropy = 8;
  }
  M.plantGreen = new THREE.MeshStandardMaterial({ color: 0x2e5a2a, roughness: 0.7, side: THREE.DoubleSide });
  M.ivy = new THREE.MeshStandardMaterial({ color: 0x1f4a22, roughness: 0.65, side: THREE.DoubleSide });
  M.pot = new THREE.MeshStandardMaterial({ color: 0x8c4a2e, roughness: 0.85 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.9 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xece4d6, roughness: 0.4, metalness: 0.1 });
}

// Fine warp/weft relief is a data texture, separate from fabric colour. Low
// contrast and mipmaps keep the weave quiet at room distance.
const fabricReliefCache = new Map();
export function fabricRelief(repeatX = 4, repeatY = 4) {
  const key = `${repeatX}:${repeatY}`;
  if (!fabricReliefCache.has(key)) {
    const texture = canvasTex(128, 128, (c, W, H) => {
      c.fillStyle = '#808080'; c.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) {
        const over = ((x + y) / 8) % 2 === 0;
        c.fillStyle = '#909090'; c.fillRect(x + 1, y + 1, over ? 6 : 2, over ? 2 : 6);
        c.fillStyle = '#717171'; c.fillRect(x + 2, y + 5, 5, 1);
      }
    }, { repeat: [repeatX, repeatY], srgb: false, aniso: 8 });
    fabricReliefCache.set(key, texture);
  }
  return fabricReliefCache.get(key);
}

function satinFloorRoughness() {
  return canvasTex(256, 256, (c, W, H) => {
    c.fillStyle = '#dadada'; c.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) {
      const value = 213 + ((x * 7 + y * 3) % 17);
      c.fillStyle = `rgb(${value},${value},${value})`; c.fillRect(x + 2, y + 2, 12, 12);
      c.fillStyle = '#f4f4f4'; c.fillRect(x + 5, y + 5, 6, 6);
    }
  }, { repeat: [4, 4], srgb: false, aniso: 8 });
}

function woodTexture(base) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${Math.random() < 0.5 ? '20,10,5' : '120,80,50'},${Math.random() * 0.25})`;
      g.lineWidth = Math.random() * 2 + 0.5;
      g.beginPath(); const y = Math.random() * h; g.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 4);
      g.stroke();
    }
    noiseSpeckle(g, w, h, 800, 0.1);
  });
}

function scaleUV(geo, su, sv = su) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

// A sewn cushion has broad, softly crowned faces, rather than a flat box with
// round corners. Transform the existing smooth normals with the deformation.
function cushionGeometry(w, h, d, puff = .025) {
  const geo = rbox(w, h, d, Math.min(w, h, d) * .44, 5);
  const p = geo.attributes.position, n = geo.attributes.normal, normal = new THREE.Vector3();
  const k = 2 * puff / h;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.max(0, 1 - (2*x/w)**2), az = Math.max(0, 1 - (2*z/d)**2);
    const fx = ax**1.5, fz = az**1.5, stretch = 1 + k*fx*fz;
    const dx = y*k*(-12*x/w**2)*Math.sqrt(ax)*fz;
    const dz = y*k*(-12*z/d**2)*Math.sqrt(az)*fx;
    const ny = n.getY(i) / stretch;
    normal.set(n.getX(i)-dx*ny, ny, n.getZ(i)-dz*ny).normalize();
    p.setY(i, y*stretch); n.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geo;
}

function cushionPiping(w, d, radius, thickness = .0035) {
  const points = roundedRectPath(w, d, radius).getSpacedPoints(80);
  points.pop();
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.x, 0, p.y)), true);
  return new THREE.TubeGeometry(curve, 96, thickness, 5, true);
}

export const animated = []; // functions(dt, t)
export const lights = {};

export function buildCabin(scene, fx) {
  srand(20261224);
  makeMaterials();
  RectAreaLightUniformsLib.init();
  const room = new THREE.Group(); room.name = 'cabin';
  scene.add(room);
  const B = new Batcher();

  buildShell(room, B);
  buildWindow(room, B);
  buildConsole(room, B);
  buildModuleWall(room, B);
  buildCeilingDetail(room, B);
  buildDesk(room, B, fx);
  buildDoor(room, B, fx);
  buildBackLeft(room, B, fx);
  buildBackRight(room, B);
  buildIvy(room);
  buildFloorClutter(room);
  buildLights(room);

  B.build(room, 'cabin-static');
  // collision: walls
  addBoxCollider(-10, -10, ROOM.x0 + 0.05, 10); addBoxCollider(ROOM.x1 - 0.05, -10, 10, 10);
  addBoxCollider(-10, -10, 10, ROOM.z0 + 0.05); addBoxCollider(-10, ROOM.z1 - 0.05, 10, 10);
  return room;
}

// ---------------- shell ----------------
function buildShell(room, B) {
  const { x0, x1, z0, z1, H } = ROOM;
  // floor (charcoal metal grating)
  const floorMat = new THREE.MeshStandardMaterial({ map: floorGridTexture(), roughnessMap: satinFloorRoughness(), color: 0xcab49a, roughness: .90, metalness: .24, envMapIntensity: .20 });
  floorMat.map.repeat.set(4, 4); floorMat.roughnessMap.repeat.set(4, 4);
  floorMat.map.anisotropy = 8; floorMat.roughnessMap.anisotropy = 8;
  const floor = mesh(new THREE.PlaneGeometry(ROOM.W, ROOM.D), floorMat, 0, 0, 0, room, { cast: false });
  floor.rotation.x = -Math.PI / 2; floor.name = 'floor';
  makeInteractive(floor, null, null, { floor: true });

  // front wall with window hole
  const fs = new THREE.Shape();
  fs.moveTo(x0, 0); fs.lineTo(x1, 0); fs.lineTo(x1, H); fs.lineTo(x0, H); fs.lineTo(x0, 0);
  fs.holes.push(roundedRectPath(WIN.w + 0.02, WIN.h + 0.02, WIN.r, 0, WIN.cy));
  const fg = scaleUV(new THREE.ShapeGeometry(fs, 24), 1 / 2.6);
  B.add(fg, M.wall, [0, 0, z0]);
  // back wall
  const bw = scaleUV(new THREE.PlaneGeometry(ROOM.W, H), ROOM.W / 2.6, H / 2.6);
  B.add(bw, M.wall, [0, H / 2, z1], [0, Math.PI, 0]);
  // left wall
  const lw = scaleUV(new THREE.PlaneGeometry(ROOM.D, H), ROOM.D / 2.6, H / 2.6);
  B.add(lw, M.wall, [x0, H / 2, 0], [0, Math.PI / 2, 0]);
  // right wall (behind modules, darker)
  B.add(scaleUV(new THREE.PlaneGeometry(ROOM.D, H), ROOM.D / 2, H / 2), M.wallDark, [x1, H / 2, 0], [0, -Math.PI / 2, 0]);
  // ceiling
  B.add(scaleUV(new THREE.PlaneGeometry(ROOM.W, ROOM.D), 3, 3), M.wallDark, [0, H, 0], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false });

  // skirting & corner ribs
  const skirt = rbox(ROOM.W, 0.16, 0.06, 0.02);
  B.add(skirt, M.copperDark, [0, 0.08, z1 - 0.03]);
  B.add(rbox(ROOM.D, 0.16, 0.06, 0.02), M.copperDark, [x0 + 0.03, 0.08, 0], [0, Math.PI / 2, 0]);
  for (const [x, z] of [[x0 + 0.1, z0 + 0.1], [x1 - 0.1, z0 + 0.1], [x0 + 0.1, z1 - 0.1], [x1 - 0.1, z1 - 0.1]]) {
    B.add(rbox(0.2, H, 0.2, 0.04), M.copperDark, [x, H / 2, z]);
  }
  // wall ribs on left & back walls
  for (const z of [-1.9, 0.55, 2.4]) B.add(rbox(0.1, H, 0.14, 0.03), M.copperDark, [x0 + 0.07, H / 2, z]);
  for (const x of [-2.2, 2.2 - 1.05]) B.add(rbox(0.14, H, 0.1, 0.03), M.copperDark, [x - 0.05, H / 2, z1 - 0.05]);
  // horizontal pipes along left/back wall near ceiling
  const pipeGeo = new THREE.CylinderGeometry(0.035, 0.035, ROOM.D - 0.4, 12);
  B.add(pipeGeo, M.copper, [x0 + 0.14, H - 0.22, 0], [Math.PI / 2, 0, 0]);
  B.add(pipeGeo, M.copperDark, [x0 + 0.24, H - 0.3, 0], [Math.PI / 2, 0, 0]);
  const pipeGeo2 = new THREE.CylinderGeometry(0.04, 0.04, ROOM.W - 0.4, 12);
  B.add(pipeGeo2, M.copper, [0, H - 0.2, z1 - 0.15], [0, 0, Math.PI / 2]);
  for (let i = 0; i < 9; i++) { // pipe clamps
    B.add(rbox(0.06, 0.14, 0.2, 0.01), M.steel, [x0 + 0.17, H - 0.26, -3.6 + i * 0.9]);
  }
  // amber thin light strips at ceiling-wall junction
  const strip = new THREE.BoxGeometry(1, 0.018, 0.018);
  B.add(strip, M.amber, [0, H - 0.06, z1 - 0.04], [0, 0, 0], [ROOM.W - 0.5, 1, 1], { cast: false, recv: false });
  B.add(strip, M.amber, [x0 + 0.04, H - 0.06, 0], [0, Math.PI / 2, 0], [ROOM.D - 0.5, 1, 1], { cast: false, recv: false });
  B.add(strip, M.amberSoft, [x0 + 0.04, 0.2, 0.7], [0, Math.PI / 2, 0], [4.5, 1, 1], { cast: false, recv: false });
  B.add(strip, M.amberSoft, [0, 0.2, z1 - 0.04], [0, 0, 0], [ROOM.W - 0.6, 1, 1], { cast: false, recv: false });
}

// ---------------- window ----------------
function buildWindow(room, B) {
  const { w, h, cy, r, z } = WIN;
  // stepped bevel frame: outer + inner ring
  const ring = (ow, oh, iw, ih, depth, rad, bevel) => {
    const s = roundedRectShape(ow, oh, rad + 0.12);
    s.holes.push(roundedRectPath(iw, ih, rad));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 16 });
  };
  B.add(ring(w + 0.7, h + 0.7, w + 0.02, h + 0.02, 0.12, r, 0.03), M.copperDark, [0, cy, z]);
  B.add(ring(w + 0.32, h + 0.32, w - 0.06, h - 0.06, 0.2, r - 0.04, 0.025), M.copper, [0, cy, z - 0.22]);
  B.add(ring(w + 0.12, h + 0.12, w - 0.2, h - 0.2, 0.06, r - 0.1, 0.015), M.copper, [0, cy, z - 0.3]);
  // window mullion bolts
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const x = Math.cos(a) * (w / 2 + 0.24), y = cy + Math.sin(a) * (h / 2 + 0.24);
    const bx = clamp(x, -w / 2 - 0.2, w / 2 + 0.2), by = clamp(y, cy - h / 2 - 0.2, cy + h / 2 + 0.2);
    B.add(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10), M.copper, [bx, by, z + 0.17], [Math.PI / 2, 0, 0]);
  }
  // glass — clear center, frosted edges, scratches, cold blue sheen
  const glassTex = canvasTex(1024, 512, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    // edge frost
    for (let i = 0; i < 9000; i++) {
      const edge = Math.random();
      let x, y;
      const side = Math.floor(Math.random() * 4);
      const d = Math.pow(Math.random(), 2.2) * 70;
      if (side === 0) { x = Math.random() * W; y = d; } else if (side === 1) { x = Math.random() * W; y = H - d; }
      else if (side === 2) { x = d; y = Math.random() * H; } else { x = W - d; y = Math.random() * H; }
      const rr2 = 0.6 + Math.random() * 2.6 * (1 - d / 70);
      g.fillStyle = `rgba(225,240,255,${0.04 + 0.12 * (1 - d / 70) * edge})`;
      g.beginPath(); g.arc(x, y, rr2, 0, 7); g.fill();
    }
    // fine scratches
    g.strokeStyle = 'rgba(220,235,255,0.07)'; g.lineWidth = 0.7;
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * W, y = Math.random() * H, a = Math.random() * Math.PI, L = 10 + Math.random() * 80;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    }
    // cold blue diagonal sheen
    const lg = g.createLinearGradient(0, 0, W, H);
    lg.addColorStop(0, 'rgba(108,184,255,0.06)'); lg.addColorStop(0.45, 'rgba(108,184,255,0.0)');
    lg.addColorStop(0.62, 'rgba(160,210,255,0.035)'); lg.addColorStop(1, 'rgba(108,184,255,0.05)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
  });
  const glassMat = new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const gs = roundedRectShape(w + 0.02, h + 0.02, r);
  const gg = new THREE.ShapeGeometry(gs, 24);
  // normalize uv
  const uv = gg.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (w + 0.02) + 0.5, uv.getY(i) / (h + 0.02) + 0.5);
  const glass = new THREE.Mesh(gg, glassMat);
  glass.position.set(0, cy, z - 0.2); glass.renderOrder = 5; glass.name = 'window-glass';
  room.add(glass);
  // invisible click target slightly inside
  const target = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, h - 0.3), new THREE.MeshBasicMaterial({ visible: false }));
  target.position.set(0, cy, z - 0.1); room.add(target);
  makeInteractive(target, '点击 · 穿窗飞出舱外', () => window.__app?.toggleOutside());

  // window top: twin micro readout screens + warm strip + light string + copper pipes
  const top = cy + h / 2 + 0.42;
  // (no readout screens above the window — just the warm strip, light string and copper pipes)
  B.add(new THREE.BoxGeometry(1, 0.02, 0.02), M.amber, [0, top + 0.3, z + 0.08], [0, 0, 0], [w + 0.4, 1, 1], { cast: false });
  // light string catenary over the top edge of window
  const bulbs = [];
  for (let seg = 0; seg < 4; seg++) {
    const xa = -w / 2 + seg * (w / 4), xb = xa + w / 4;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, x = xa + (xb - xa) * t;
      const y = cy + h / 2 + 0.2 - Math.sin(t * Math.PI) * 0.16;
      bulbs.push([x, y, z + 0.22]);
    }
  }
  const bulbGeo = new THREE.SphereGeometry(0.018, 8, 6);
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc27a).multiplyScalar(2.2) }), bulbs.length);
  const mm = new THREE.Matrix4();
  bulbs.forEach((p, i) => { mm.makeTranslation(p[0], p[1], p[2]); bulbMesh.setMatrixAt(i, mm); });
  room.add(bulbMesh);
  const wireCurve = new THREE.CatmullRomCurve3(bulbs.map((p) => new THREE.Vector3(p[0], p[1] + 0.02, p[2])));
  B.add(new THREE.TubeGeometry(wireCurve, 120, 0.004, 4), M.black, [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false });
  // three bent copper pipes at top right
  for (let i = 0; i < 3; i++) {
    const o = i * 0.11;
    const pts = [
      new THREE.Vector3(w / 2 + 0.55 + o, 1.2, z + 0.12 + o * 0.3),
      new THREE.Vector3(w / 2 + 0.55 + o, cy + h / 2 + 0.2 - o, z + 0.12 + o * 0.3),
      new THREE.Vector3(w / 2 + 0.35 + o * 0.5, cy + h / 2 + 0.55 - o, z + 0.18 + o * 0.3),
      new THREE.Vector3(w / 2 - 0.4, cy + h / 2 + 0.72 - o * 0.6, z + 0.2 + o * 0.3),
      new THREE.Vector3(w / 2 - 1.4, cy + h / 2 + 0.78 - o * 0.6, z + 0.2 + o * 0.3),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
    B.add(new THREE.TubeGeometry(curve, 60, 0.032 - i * 0.004, 10), i === 1 ? M.copperDark : M.copper);
  }
}

// ---------------- console under window ----------------
function buildConsole(room, B) {
  const W = 6.4;
  const prof = new THREE.Shape();
  prof.moveTo(0, 0); prof.lineTo(0.82, 0); prof.lineTo(0.82, 0.6); prof.lineTo(0.78, 0.66);
  prof.lineTo(0.38, 0.9); prof.lineTo(0, 0.9); prof.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  scaleUV(geo, 0.8);
  // rotate so profile X -> +z, extrude -> x
  B.add(geo, M.moduleLight, [W / 2, 0, ROOM.z0], [0, -Math.PI / 2, 0]);
  addBoxCollider(-W / 2 - 0.05, ROOM.z0, W / 2 + 0.05, ROOM.z0 + 0.85, 'console');
  // kick plate recess
  B.add(new THREE.BoxGeometry(W - 0.1, 0.12, 0.05), M.black, [0, 0.06, ROOM.z0 + 0.82]);
  // slope group
  const slope = new THREE.Group();
  const a = Math.atan2(0.24, 0.4); // slope angle
  slope.position.set(0, 0.78, ROOM.z0 + 0.58);
  slope.rotation.x = -(Math.PI / 2 - a);
  room.add(slope); slope.updateMatrixWorld(true);
  const slopeAdd = (geo, mat, p, r = [0, 0, 0], s = [1, 1, 1]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    B.addM(geo, mat, slope.matrixWorld.clone().multiply(m));
  };
  // twin telemetry screens (cyan/amber)
  const screens = [];
  for (const [x, kind] of [[-1.55, 'cyan'], [1.35, 'amber']]) {
    slopeAdd(rbox(1.0, 0.36, 0.05, 0.02), M.black, [x, 0, 0.01]);
    const tex = screenTexture(kind, 256, 96);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.28), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xaaaaaa }));
    s.position.set(x, 0, 0.04); slope.add(s); screens.push([tex, kind]);
  }
  animated.push({ every: 0.2, acc: 0, fn: (t) => screens.forEach(([tx, k]) => { drawScreen(tx.userData.ctx, 256, 96, k, t * 0.8); tx.needsUpdate = true; }) });
  // Discover a destination on the physical console, instead of a travel menu.
  const astrolabe = new THREE.Group(); astrolabe.position.set(0, 0, .07); slope.add(astrolabe);
  mesh(new THREE.CylinderGeometry(.25, .28, .045, 40), M.copper, 0, 0, 0, astrolabe).rotation.x = Math.PI / 2;
  const chartTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#172c30'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#b9a278'; g.lineWidth = 1;
    for (const r of [57, 86, 112]) { g.beginPath(); g.arc(128,128,r,0,Math.PI*2); g.stroke(); }
    for (let i=0;i<28;i++) { const a=i*2.399,r=45+(i*17%60); g.fillStyle='#efe2b3';g.beginPath();g.arc(128+Math.cos(a)*r,128+Math.sin(a)*r,i%5===0?2:1,0,7);g.fill(); }
    g.fillStyle='#f1dfb1';g.textAlign='center';g.font='18px Georgia';g.fillText('B · 612',128,225);
  });
  mesh(new THREE.CircleGeometry(.237,48),new THREE.MeshBasicMaterial({map:chartTex}),0,0,.025,astrolabe);
  const globe = new THREE.Group(); globe.position.z=.16;astrolabe.add(globe);
  mesh(new THREE.SphereGeometry(.105,32,24),new THREE.MeshStandardMaterial({color:0x7eaf94,roughness:.85,emissive:0x27483a,emissiveIntensity:.45}),0,0,0,globe);
  const arc=mesh(new THREE.TorusGeometry(.16,.006,6,64),M.copper,0,0,0,globe);arc.rotation.x=.5;arc.rotation.y=.35;
  const chartHit=mesh(new THREE.SphereGeometry(.27,12,10),new THREE.MeshBasicMaterial({visible:false}),0,0,.1,astrolabe);
  makeInteractive(chartHit,'星圖 · 有一顆星正在等妳',()=>window.__app?.flyToRose());
  animated.push({fn:(t)=>{globe.rotation.y=t*.15;globe.position.z=.16+Math.sin(t*.8)*.008;}});
  // knobs
  for (let i = 0; i < 5; i++) {
    const x = -0.6 + i * 0.22;
    slopeAdd(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 20), M.black, [x, 0.07, 0.03], [Math.PI / 2, 0, 0]);
    slopeAdd(new THREE.CylinderGeometry(0.03, 0.035, 0.035, 16), M.copper, [x, 0.07, 0.06], [Math.PI / 2, 0, 0]);
    slopeAdd(new THREE.BoxGeometry(0.008, 0.03, 0.01), M.amber, [x, 0.085, 0.08]);
  }
  // button array
  const btnCols = [0xd28b3a, 0x3a3532, 0x8e2f24, 0x3a3532, 0xc9b48f];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
    const mat = new THREE.MeshStandardMaterial({ color: btnCols[(i + j * 2) % btnCols.length], roughness: 0.5, emissive: (i + j) % 4 === 0 ? 0x552200 : 0x000000 });
    slopeAdd(rbox(0.07, 0.05, 0.04, 0.01), mat, [-0.55 + i * 0.1, -0.1 - j * 0.08, 0.02]);
  }
  // slider panel right
  for (let i = 0; i < 4; i++) {
    slopeAdd(new THREE.BoxGeometry(0.012, 0.24, 0.01), M.black, [2.35 + i * 0.12, 0, 0.01]);
    slopeAdd(rbox(0.05, 0.03, 0.03, 0.008), M.copper, [2.35 + i * 0.12, -0.08 + rnd() * 0.16, 0.03]);
  }
  slopeAdd(new THREE.BoxGeometry(2.6, 0.01, 0.01), M.amberSoft, [-0.05, -0.2, 0.012]);
  // front face: frosted warm square lamps + dot grille
  const grille = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#6e5440'; g.fillRect(0, 0, w, h);
    for (let x = 4; x < w; x += 8) for (let y = 4; y < h; y += 8) { g.fillStyle = '#120c08'; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
  });
  const grilleMat = new THREE.MeshStandardMaterial({ map: grille, roughness: 0.6, metalness: 0.5 });
  for (const x of [-2.2, 0, 2.2]) {
    B.add(new THREE.PlaneGeometry(1.4, 0.3), grilleMat, [x, 0.3, ROOM.z0 + 0.83]);
  }
  for (const x of [-2.95, -1.1, 1.1, 2.95]) {
    B.add(rbox(0.22, 0.22, 0.04, 0.03), M.copperDark, [x, 0.36, ROOM.z0 + 0.835]);
    B.add(rbox(0.16, 0.16, 0.03, 0.025), M.warmLamp, [x, 0.36, ROOM.z0 + 0.85], [0, 0, 0], [1, 1, 1], { cast: false });
  }
  // shelf: 3 potted plants
  const leaf = new THREE.SphereGeometry(0.05, 6, 4); leaf.scale(1, 0.25, 0.5);
  [-2.6, 0.1, 2.6].forEach((x, k) => {
    const pz = ROOM.z0 + 0.2;
    B.add(new THREE.CylinderGeometry(0.11, 0.08, 0.16, 18), M.pot, [x, 0.98, pz]);
    B.add(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 18), M.black, [x, 1.068, pz]);
    for (let i = 0; i < 26 + k * 6; i++) {
      const ang = rnd() * Math.PI * 2, rad = rnd() * 0.15, hh = 1.07 + rnd() * 0.28;
      B.add(leaf, M.plantGreen, [x + Math.cos(ang) * rad, hh, pz + Math.sin(ang) * rad * 0.6], [rr(-0.6, 0.6), ang, rr(-0.8, 0.8)], [1 + rnd(), 1, 1]);
    }
  });
}

// ---------------- right module relief wall ----------------
function buildModuleWall(room, B) {
  const x = ROOM.x1;
  const rects = [];
  const split = (z0, y0, z1, y1, d) => {
    const w = z1 - z0, h = y1 - y0;
    if (d > 5 || (w < 1.0 && h < 1.0) || (d > 2 && rnd() < 0.18)) { rects.push([z0, y0, z1, y1]); return; }
    if (w > h ? rnd() < 0.8 : rnd() < 0.2) { const m = z0 + w * rr(0.3, 0.7); split(z0, y0, m, y1, d + 1); split(m, y0, z1, y1, d + 1); }
    else { const m = y0 + h * rr(0.3, 0.7); split(z0, y0, z1, m, d + 1); split(z0, m, z1, y1, d + 1); }
  };
  split(ROOM.z0 + 0.25, 0.15, ROOM.z1 - 0.25, ROOM.H - 0.25, 0);
  const slitGeo = new THREE.BoxGeometry(1, 1, 1);
  for (const [z0, y0, z1, y1] of rects) {
    const w = z1 - z0 - 0.05, h = y1 - y0 - 0.05, cz = (z0 + z1) / 2, cy = (y0 + y1) / 2;
    if (w < 0.12 || h < 0.12) continue;
    const depth = rr(0.07, 0.24);
    const mat = rnd() < 0.5 ? M.module : M.moduleLight;
    B.add(rbox(depth, h, w, Math.min(0.05, w / 4, h / 4), 2), mat, [x - depth / 2, cy, cz]);
    const fx = x - depth - 0.003;
    const kind = rnd();
    if (kind < 0.32 && h > 0.25) { // amber light slit(s)
      const n = 1 + Math.floor(rnd() * 2);
      for (let i = 0; i < n; i++) {
        const vertical = rnd() < 0.5;
        if (vertical) B.add(slitGeo, M.amber, [fx, cy, cz - w * 0.3 + i * w * 0.15], [0, 0, 0], [0.01, h * 0.7, 0.012], { cast: false });
        else B.add(slitGeo, M.amber, [fx, cy - h * 0.3 + i * h * 0.12, cz], [0, 0, 0], [0.01, 0.012, w * 0.75], { cast: false });
      }
    } else if (kind < 0.55 && h > 0.2) { // louvre vents
      const n = Math.floor(h / 0.05);
      for (let i = 0; i < Math.min(n, 14); i++) B.add(slitGeo, M.black, [fx, y0 + 0.06 + i * 0.045, cz], [0, 0, 0], [0.012, 0.018, w * 0.7], { cast: false });
    } else if (kind < 0.68 && w > 0.3 && h > 0.22) { // mini screen
      const sw = Math.min(w * 0.7, 0.45), sh = Math.min(h * 0.5, 0.25);
      B.add(new THREE.PlaneGeometry(sw, sh), rnd() < 0.5 ? screenMatCyan() : screenMatAmber(), [fx - 0.002, cy, cz], [0, -Math.PI / 2, 0], [1, 1, 1], { cast: false });
    } else if (kind < 0.8 && w > 0.3 && h > 0.35) { // vertical instrument sliders
      const n = Math.min(5, Math.floor(w / 0.08));
      for (let i = 0; i < n; i++) {
        const sz = cz - (n - 1) * 0.04 + i * 0.08;
        B.add(slitGeo, M.black, [fx, cy, sz], [0, 0, 0], [0.012, h * 0.6, 0.012], { cast: false });
        B.add(rbox(0.03, 0.04, 0.035, 0.008), M.copper, [fx - 0.01, cy + rr(-h * 0.25, h * 0.25), sz]);
      }
    } else { // rivets / knobs
      for (const [dz, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        B.add(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8), M.copper, [fx, cy + dy * (h / 2 - 0.05), cz + dz * (w / 2 - 0.05)], [0, 0, Math.PI / 2]);
      }
      if (rnd() < 0.5) B.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), M.amberSoft, [fx, cy, cz], [0, 0, Math.PI / 2], [1, 1, 1], { cast: false });
    }
  }
  addBoxCollider(ROOM.x1 - 0.3, ROOM.z0, ROOM.x1, ROOM.z1, 'modules');
}
let _scC, _scA;
function screenMatCyan() { return _scC || (_scC = new THREE.MeshBasicMaterial({ map: screenTexture('cyan', 128, 80), color: 0x999999 })); }
function screenMatAmber() { return _scA || (_scA = new THREE.MeshBasicMaterial({ map: screenTexture('amber', 128, 80), color: 0x999999 })); }

function buildCeilingDetail(room, B) {
  const H = ROOM.H;
  for (const z of [-2.6, -0.3, 2.0]) B.add(rbox(ROOM.W - 0.3, 0.14, 0.22, 0.03), M.copperDark, [0, H - 0.07, z]);
  for (const x of [-1.6, 1.6]) B.add(rbox(0.18, 0.1, ROOM.D - 0.4, 0.03), M.copperDark, [x, H - 0.05, 0]);
  // recessed warm ceiling panels
  for (const [x, z] of [[0, 0.85], [0, -1.45], [-2.8, 1.0]]) {
    B.add(rbox(1.0, 0.04, 1.0, 0.03), M.black, [x, H - 0.02, z]);
    B.add(new THREE.PlaneGeometry(0.85, 0.85), new THREE.MeshBasicMaterial({ color: 0x6b4a2c }), [x, H - 0.045, z], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false });
  }
}

// ---------------- desk with drawers ----------------
export const drawers = [];
function buildDesk(room, B, fx) {
  const x0 = 3.0, x1 = 3.85, z0 = -1.35, z1 = 0.7, top = 0.76;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, dz = z1 - z0, dx = x1 - x0;
  B.add(rbox(dx + 0.06, 0.05, dz + 0.04, 0.018, 4), M.walnutLight, [cx, top, cz]);
  // Flush end-grain dowels read as joined wood, without raised metal rivets.
  for(const x of [x0+.055,x1-.055])for(const z of [z0+.085,z1-.085])
    B.add(new THREE.CylinderGeometry(.0065,.0065,.001,10),M.walnut,[x,top+.02475,z]);
  B.add(new THREE.BoxGeometry(dx - 0.05, 0.03, dz - 0.1), M.copperDark, [cx, top - 0.04, cz]);
  // A recessed brass edge and small end brackets tie the wood top to its frame.
  B.add(rbox(.008,.009,dz-.08,.003),M.copper,[x0-.026,top-.009,cz]);
  // legs (left end)
  for (const [lx, lz] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.06, z0 + 0.06]]) B.add(rbox(0.05, top - 0.03, 0.05, 0.01), M.copperDark, [lx, (top - 0.03) / 2, lz]);
  addBoxCollider(x0 - 0.02, z0 - 0.02, x1, z1 + 0.02, 'desk');
  // drawer cabinet at the +z end
  const cab = { z0: z1 - 0.72, z1: z1 - 0.02 };
  const cabZ = (cab.z0 + cab.z1) / 2, cabW = cab.z1 - cab.z0;
  // Build a hollow carcass: an open drawer now reveals an actual recess instead
  // of sliding through the front of a solid metal block.
  const cabinetHeight=top-.05;
  B.add(rbox(.035,cabinetHeight,cabW,.012),M.module,[x1-.018,cabinetHeight/2,cabZ]);
  for(const side of [-1,1]){
    B.add(rbox(dx-.02,cabinetHeight,.035,.012),M.module,[cx+.01,cabinetHeight/2,cabZ+side*(cabW/2-.018)]);
    B.add(rbox(.055,.10,.045,.008),M.copperDark,[cx+side*(dx/2-.06),top-.086,z0+.06]);
  }
  for(const y of [.025,.24,.465,.695])B.add(rbox(dx-.04,.018,cabW-.05,.006),M.copperDark,[cx,y,cabZ]);
  B.add(rbox(.012,cabinetHeight-.06,cabW-.065,.004),M.black,[x1-.041,cabinetHeight/2,cabZ]);
  const dh = 0.21;
  const items = [
    (g) => { // polaroid of earth
      const tex = canvasTex(256, 300, (c, w, h) => {
        c.fillStyle = '#f3ece0'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#05070c'; c.fillRect(16, 16, w - 32, w - 32);
        const gr = c.createRadialGradient(w / 2 - 20, 110, 10, w / 2, 128, 90);
        gr.addColorStop(0, '#7fc0ff'); gr.addColorStop(0.6, '#2b6cc0'); gr.addColorStop(1, '#0b2350');
        c.fillStyle = gr; c.beginPath(); c.arc(w / 2, 128, 88, 0, 7); c.fill();
        c.fillStyle = 'rgba(190,140,80,0.85)'; c.beginPath(); c.ellipse(w / 2 - 15, 120, 30, 42, 0.4, 0, 7); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.7)';
        for (let i = 0; i < 14; i++) { c.beginPath(); c.ellipse(w / 2 + rr(-70, 70), 128 + rr(-70, 70), rr(8, 26), rr(3, 7), rr(0, 3), 0, 7); c.fill(); }
        c.fillStyle = '#3a2a1a'; c.font = 'italic 22px serif'; c.textAlign = 'center';
        c.fillText('Home · Dec 2026', w / 2, 278);
      });
      const p = mesh(new THREE.PlaneGeometry(0.16, 0.19), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0, 0.015, 0, g);
      p.rotation.set(-Math.PI / 2, 0, 0.3);
    },
    (g) => { // candy canes
      for (let i = 0; i < 3; i++) { const c = candyCane(0.16); c.position.set(-0.08 + i * 0.07, 0.02, rr(-0.05, 0.05)); c.rotation.set(Math.PI / 2, 0, rr(-0.4, 0.4)); g.add(c); }
    },
    (g, drawer) => { // hidden mini gift
      const box = new THREE.Group();
      mesh(rbox(0.12, 0.1, 0.12, 0.01), new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.7, roughness: 0.3 }), 0, 0.05, 0, box);
      mesh(new THREE.BoxGeometry(0.125, 0.104, 0.025), new THREE.MeshStandardMaterial({ color: 0x7a1c1c }), 0, 0.05, 0, box);
      mesh(new THREE.BoxGeometry(0.025, 0.104, 0.125), new THREE.MeshStandardMaterial({ color: 0x7a1c1c }), 0, 0.05, 0, box);
      g.add(box);
      // The cabin picker raycasts interactive objects, not the solid desktop.
      // Reveal this small box only once its tray has cleared the cabinet front.
      const updateVisibility = () => { box.visible = drawer.open >= 0.40 && !box.userData.used; };
      drawer.updateContents = updateVisibility;
      updateVisibility();
      makeInteractive(box, '点击 · 打开迷你礼盒', () => {
        if (drawer.open < 0.40 || !box.visible || box.userData.used) return;
        const p = new THREE.Vector3(); box.getWorldPosition(p);
        fx.stardust(p, 0xffd27a, 220); sfxPop(1.3); box.userData.used = true;
        box.scale.setScalar(0.001); updateVisibility();
        setTimeout(() => { box.scale.setScalar(1); box.userData.used = false; updateVisibility(); }, 6000);
      });
    },
  ];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const y = 0.13 + (2 - i) * (dh + 0.015);
    g.position.set(x0 - 0.005, y, cabZ);
    room.add(g);
    // front panel
    const front = mesh(rbox(0.03, dh, cabW - 0.04, 0.01), M.moduleLight, 0, 0, 0, g);
    const hardware=new Batcher();
    // Rounded pull with two anchored sockets and space for fingertips.
    for(const side of [-1,1])hardware.add(rbox(.012,.040,.033,.006),M.copperDark,[-.019,.02,side*.108]);
    const pullCurve=new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.024,.02,-.108),new THREE.Vector3(-.052,.02,-.104),
      new THREE.Vector3(-.059,.02,-.080),new THREE.Vector3(-.059,.02,.080),
      new THREE.Vector3(-.052,.02,.104),new THREE.Vector3(-.024,.02,.108),
    ]);
    hardware.add(new THREE.TubeGeometry(pullCurve,28,.009,8),M.copper);
    mesh(new THREE.BoxGeometry(0.01, 0.02, 0.18), M.amberSoft, -0.016, -0.07, 0, g);
    // tray
    const tray = new THREE.Group(); tray.position.set(dx / 2 - 0.02, -dh / 2 + 0.02, 0); g.add(tray);
    mesh(new THREE.BoxGeometry(dx - 0.1, 0.01, cabW - 0.08), M.black, 0, 0, 0, tray);
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(dx - 0.1, dh - 0.04, 0.01), M.copperDark, 0, dh / 2 - 0.02, s * (cabW / 2 - 0.045), tray);
    mesh(new THREE.BoxGeometry(0.01, dh - 0.04, cabW - 0.08), M.copperDark, dx / 2 - 0.05, dh / 2 - 0.02, 0, tray);
    // rails
    for(const side of [-1,1]){
      hardware.add(rbox(dx-.1,.016,.012,.003,1),M.steel,[tray.position.x,tray.position.y+.06,side*(cabW/2-.03)]);
      hardware.add(rbox(dx-.16,.007,.007,.002,1),M.copper,[tray.position.x,tray.position.y+.06,side*(cabW/2-.022)]);
    }
    hardware.build(g,'drawer-hardware');
    const content = new THREE.Group(); content.position.set(-0.05, 0.005, 0); tray.add(content);
    const d = { g, open: 0, target: 0, vel: 0, x0: g.position.x };
    items[i](content, d);
    drawers.push(d);
    makeInteractive(front, '点击 · 拉开抽屉', () => {
      d.target = d.target > 0 ? 0 : 0.42; sfxSlide(d.target > 0);
    }, { drawer: d });
  }
  animated.push({
    fn: (t, dt) => {
      for (const d of drawers) { // damped spring (soft-close)
        const k = 90, c = 16;
        d.vel += (k * (d.target - d.open) - c * d.vel) * dt;
        d.open += d.vel * dt;
        d.g.position.x = d.x0 - d.open;
        d.updateContents?.();
      }
    },
  });

  // Handmade cocoa service: glazed ceramic, embroidered coaster and warm steam.
  const coasterMat = new THREE.MeshStandardMaterial({ map: knitTexture('#d7bd8d'), roughness: 1 });
  mesh(new THREE.CylinderGeometry(0.105, 0.107, 0.007, 40), coasterMat, 3.35, top + 0.029, -0.55, room);
  const mug = new THREE.Group(); mug.name = 'cabin-cocoa-mug'; mug.position.set(3.35, top + .0325, -0.55); mug.scale.setScalar(1.45); mug.rotation.y = 0.4; room.add(mug);
  const mugMat = new THREE.MeshStandardMaterial({ color: 0x963744, roughness: 0.28 });
  mugMat.name = 'cocoa-glazed-ceramic';
  // Turned pottery profile: rounded foot, gently swelling wall, a rolled lip,
  // and an inner wall that continues all the way into the closed cup bottom.
  const mugProfile=[[0,.003],[.035,.003],[.041,.005],[.045,.011],[.048,.027],[.050,.072],[.051,.101],[.0505,.109],[.049,.113],[.047,.115],[.045,.113],[.044,.109],[.0445,.101],[.043,.072],[.041,.026],[.037,.017],[0,.017]].map(p=>new THREE.Vector2(...p));
  const lathe = new THREE.LatheGeometry(mugProfile,48);
  mesh(lathe, mugMat, 0, 0, 0, mug);
  const rimProfile = [[.0508,.109],[.0493,.113],[.047,.1153],[.0447,.113],[.0437,.109]].map(p => new THREE.Vector2(...p));
  mesh(new THREE.LatheGeometry(rimProfile, 48), M.cream, 0, 0, 0, mug);
  const mugFoot=mesh(new THREE.TorusGeometry(.035,.003,8,40),mugMat,0,.003,0,mug);mugFoot.rotation.x=Math.PI/2;
  const handleCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(.046,.092,0),new THREE.Vector3(.074,.094,0),new THREE.Vector3(.087,.076,0),
    new THREE.Vector3(.084,.050,0),new THREE.Vector3(.070,.035,0),new THREE.Vector3(.045,.035,0),
  ]);
  // The handle flares into the cup at both ends instead of using separate
  // spherical join pieces, preserving a clear opening for fingers.
  const handleGeometry = new THREE.TubeGeometry(handleCurve, 32, .0075, 10);
  const hp = handleGeometry.attributes.position;
  for (let ring = 0; ring <= 32; ring++) {
    const t = ring / 32, center = handleCurve.getPointAt(t);
    const flare = 1 + .48 * (Math.exp(-t * 16) + Math.exp(-(1 - t) * 16));
    for (let j = 0; j <= 10; j++) {
      const i = ring * 11 + j, point = new THREE.Vector3().fromBufferAttribute(hp, i).sub(center).multiplyScalar(flare).add(center);
      hp.setXYZ(i, point.x, point.y, point.z);
    }
  }
  handleGeometry.computeVertexNormals();
  mesh(handleGeometry, mugMat, 0, 0, 0, mug);
  const cocoaMat=new THREE.MeshStandardMaterial({color:0x4a2414,roughness:.23});
  mesh(new THREE.CircleGeometry(.0444,40),cocoaMat,0,.098,0,mug).rotation.x=-Math.PI/2;
  const meniscus=mesh(new THREE.TorusGeometry(.04335,.00125,6,40),cocoaMat,0,.0985,0,mug);meniscus.rotation.x=Math.PI/2;
  for(const [x,z,a] of [[-.018,-.011,.22],[.012,-.016,-.32],[.005,.018,.48]]){
    const marshmallow=mesh(rbox(.018,.016,.018,.006,3),M.cream,x,.103,z,mug);marshmallow.rotation.y=a;
  }
  const cinnamonMat = new THREE.MeshStandardMaterial({ color: 0x986046, roughness: 0.9 });
  const cinnamon = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 8), cinnamonMat, 0.029, 0.111, -0.013, mug);
  cinnamon.rotation.z = -0.25;
  const mugStarGeometry=new THREE.ShapeGeometry(starShape(.016,.007)),ms=mugStarGeometry.attributes.position;
  for(let i=0;i<ms.count;i++){
    const z=ms.getX(i),y=.057+ms.getY(i),radius=.048+(y-.027)/(.072-.027)*.002;
    ms.setXYZ(i,-Math.sqrt(radius*radius-z*z)-.0006,y,z);
  }
  mugStarGeometry.computeVertexNormals();
  mesh(mugStarGeometry,new THREE.MeshStandardMaterial({color:0xf1d9a9,roughness:.5,side:THREE.DoubleSide}),0,0,0,mug,{cast:false});
  // Keep the close-up ceramic detail economical; steam remains independent.
  const mugBatch=new Batcher();
  for(const part of [...mug.children]){
    if(!part.isMesh)continue;
    part.updateMatrix();mugBatch.addM(part.geometry,part.material,part.matrix,{cast:part.castShadow,recv:part.receiveShadow});
    mug.remove(part);part.geometry.dispose();
  }
  mugBatch.build(mug,'cocoa-service');
  // steam
  const steamTex = radialSprite('rgba(255,245,230,0.5)', 'rgba(255,245,230,0)', 64);
  const steam = [];
  for (let i = 0; i < 10; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData.phase = i / 10; mug.add(s); steam.push(s);
  }
  animated.push({
    fn: (t) => steam.forEach((s) => {
      const p = (t * 0.25 + s.userData.phase) % 1;
      s.position.set(Math.sin(t * 1.3 + s.userData.phase * 9) * 0.02 * p, 0.12 + p * 0.3, Math.cos(t + s.userData.phase * 7) * 0.015 * p);
      s.scale.setScalar(0.04 + p * 0.1); s.material.opacity = Math.sin(p * Math.PI) * 0.22;
    }),
  });
  // cookies on plate
  const plateProfile=[[0,0],[.069,0],[.087,.003],[.103,.010],[.111,.017],[.110,.021],[.106,.023],[.099,.019],[.086,.012],[.068,.008],[0,.008]].map(p=>new THREE.Vector2(...p));
  B.add(new THREE.LatheGeometry(plateProfile,48),M.white,[3.4,top+.025,-.95]);
  const cookieMat = new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (g) => { g.fillStyle = '#b07a3e'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 9; i++) { g.fillStyle = '#3b2212'; g.beginPath(); g.arc(Math.random() * 64, Math.random() * 64, 3 + Math.random() * 3, 0, 7); g.fill(); } }), roughness: 0.8 });
  for(const [x,z,y,a] of [[-.035,-.020,.041,.2],[.035,.020,.041,1.1],[0,0,.053,2.4],[.008,-.004,.065,3.1]]){
    const cookie=mesh(new THREE.CylinderGeometry(.04,.04,.012,24),cookieMat,3.4+x,top+y,-.95+z,room);cookie.rotation.y=a;
  }
  const biscuit = new THREE.ExtrudeGeometry(starShape(0.048, 0.026), { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.002, bevelSegments: 2 });
  const biscuitMesh = mesh(biscuit, new THREE.MeshStandardMaterial({ color: 0xc7965b, roughness: 0.9 }), 3.382, top + 0.071, -0.925, room);
  biscuitMesh.rotation.x = -Math.PI / 2;
  const icing = mesh(new THREE.ShapeGeometry(starShape(0.04, 0.021)), M.cream, 3.382, top + 0.0852, -0.925, room); icing.rotation.x = -Math.PI / 2;
  // A shallow, hollow spoon bowl and joined handle both touch the tabletop.
  const spoon = new THREE.Group(); spoon.name = 'cabin-spoon';
  spoon.position.set(3.205,top+.025,-.611); spoon.rotation.y = -.25; room.add(spoon);
  const spoonProfile = [[0,.0012],[.006,.0014],[.013,.0024],[.020,.0042],[.022,.0048],[.0225,.0042],[.020,.0034],[.013,.0013],[.006,.0002],[0,0]].map(p=>new THREE.Vector2(...p));
  const spoonBatch = new Batcher();
  spoonBatch.add(new THREE.LatheGeometry(spoonProfile,28),M.copper,[0,0,0],[0,0,0],[.7,1,1]);
  spoonBatch.add(rbox(.012,.004,.110,.002,3),M.copper,[0,.002,.071]);
  spoonBatch.build(spoon,'cabin-spoon-metal');

  // The card is part of the cabin itself, so the gift feels made for 依依.
  const drawCard = (g, w, h) => {
    g.fillStyle = '#efe4cf'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b89560'; g.lineWidth = 3; g.strokeRect(22, 22, w - 44, h - 44);
    g.fillStyle = '#274b43'; g.fillRect(42, 42, w - 84, 122);
    g.fillStyle = '#d7b77c';
    for (let i = 0; i < 22; i++) { const x = 62 + (i * 137 % 516), y = 60 + (i * 43 % 85); g.beginPath(); g.arc(x, y, i % 5 === 0 ? 2.6 : 1.3, 0, Math.PI * 2); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '30px Georgia, serif'; g.fillText('A CHRISTMAS AMONG THE STARS', w / 2, 108);
    g.fillStyle = '#6e2636'; g.font = 'bold 64px "PingFang TC", "Microsoft JhengHei", sans-serif'; g.fillText(tr('給依依'), w / 2, 238);
    g.fillStyle = '#705b42'; g.font = '30px "PingFang TC", sans-serif'; g.fillText(tr('願每一顆星，都為妳閃亮'), w / 2, 324);
    g.font = '22px Georgia, serif'; g.fillText('MERRY CHRISTMAS  ·  2026', w / 2, 401);
  };
  const cardTex = canvasTex(640, 480, drawCard);
  registerTextTexture(cardTex, () => drawCard(cardTex.userData.ctx, 640, 480));
  const card = new THREE.Group(); card.name = 'cabin-christmas-card'; card.position.set(3.61, top + 0.175, 0.22); card.rotation.set(0, -Math.PI / 2 + 0.18, 0); room.add(card);
  mesh(rbox(0.4, 0.3, 0.012, 0.009), M.cream, 0, 0, 0, card);
  mesh(new THREE.PlaneGeometry(0.394, 0.294), new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.85 }), 0, 0, 0.007, card, { cast: false });
  mesh(rbox(0.26, 0.03, 0.07, 0.009), M.copperDark, 0, -0.135, 0, card);
  makeInteractive(card, '輕觸 · 給依依的聖誕卡', () => { sfxSoft(); fx.toast('依依，願每一顆星都為妳閃亮。聖誕快樂 ♡'); });
  // clock
  const clockTex = canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = '#0b0806'; g.fillRect(0, 0, w, h);
    g.font = 'bold 72px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff9a3c'; g.shadowBlur = 12; g.fillStyle = '#ffb25e'; g.fillText('13:14', w / 2, h / 2 + 4);
  });
  const clock = new THREE.Group(); clock.name = 'cabin-desk-clock'; clock.position.set(3.65, top + 0.08, -1.12); clock.rotation.y = -Math.PI / 2 + 0.35; room.add(clock);
  mesh(rbox(0.22, 0.1, 0.07, 0.02), M.walnut, 0, 0, 0, clock);
  mesh(new THREE.PlaneGeometry(0.18, 0.065), new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false }), 0, 0, 0.036, clock);
  const clockFeet = new Batcher();
  for(const x of [-.072,.072])clockFeet.add(rbox(.030,.006,.028,.002,2),M.rubber,[x,-.052,0]);
  clockFeet.build(clock,'cabin-clock-feet');
  // desk lamp glow point (cocoa light island) handled in lights
}

export function candyCane(len = 0.2) {
  const tex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#f4efe6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8231f';
    for (let y = -64; y < h + 64; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 24); g.lineTo(w, y + 38); g.lineTo(0, y + 14); g.fill(); }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 3);
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, len * 0.75, 0)];
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push(new THREE.Vector3(-len * 0.15 + Math.cos(a) * len * 0.15, len * 0.75 + Math.sin(a) * len * 0.15, 0)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const radius=len*.045, pieces=[new THREE.TubeGeometry(curve,32,radius,10)];
  // Candy has rounded solid ends, not the open ends of a pipe. Hemispheres
  // share the tube's exact endpoint/radius and remain part of one Mesh.
  for(const end of [0,1]){
    const cap=new THREE.SphereGeometry(radius,10,6,0,Math.PI*2,0,Math.PI/2);
    const frameIndex=end*32, tangent=pieces[0].tangents[frameIndex].clone().multiplyScalar(end===0?-1:1);
    const frame=new THREE.Matrix4().makeBasis(pieces[0].normals[frameIndex],tangent,pieces[0].binormals[frameIndex]);
    cap.applyMatrix4(frame);
    if(frame.determinant()<0)for(let j=0;j<cap.index.count;j+=3){const v=cap.index.getX(j+1);cap.index.setX(j+1,cap.index.getX(j+2));cap.index.setX(j+2,v);}
    cap.translate(...curve.getPoint(end).toArray());pieces.push(cap);
  }
  const geometry=mergeGeometries(pieces,false);pieces.forEach(p=>p.dispose());
  const candy=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({map:tex,roughness:.3}));
  candy.name='cabin-solid-candy-cane';return candy;
}

// ---------------- back wall door ----------------
function buildDoor(room, B, fx) {
  const z = ROOM.z1;
  const g = new THREE.Group(); g.position.set(0, 0, z); g.rotation.y = Math.PI; room.add(g);
  g.updateMatrixWorld(true);
  const addL = (geo, mat, p, r = [0, 0, 0], s = [1, 1, 1]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    B.addM(geo, mat, g.matrixWorld.clone().multiply(m));
  };
  // heavy frame
  const fr = roundedRectShape(2.3, 3.2, 0.42, 0, 1.6);
  fr.holes.push(roundedRectPath(1.7, 2.65, 0.32, 0, 1.42));
  addL(new THREE.ExtrudeGeometry(fr, { depth: 0.14, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 14 }), M.copperDark, [0, 0, 0]);
  // door slab
  const ds = roundedRectShape(1.7, 2.65, 0.32, 0, 1.42);
  addL(new THREE.ExtrudeGeometry(ds, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 14 }), M.bronzeDoor, [0, 0, 0.02]);
  // horizontal reinforcement bands & rivets
  for (const y of [0.45, 2.45]) addL(rbox(1.5, 0.12, 0.05, 0.02), M.copperDark, [0, y, 0.13]);
  for (let i = 0; i < 12; i++) addL(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 8), M.copper, [-0.66 + i * 0.12, 0.45, 0.16], [Math.PI / 2, 0, 0]);
  // status light strip
  addL(new THREE.BoxGeometry(0.02, 1.8, 0.02), M.amber, [1.0, 1.5, 0.15], [0, 0, 0], [1, 1, 1], { cast: false });
  addL(new THREE.BoxGeometry(0.02, 1.8, 0.02), M.amber, [-1.0, 1.5, 0.15], [0, 0, 0], [1, 1, 1], { cast: false });
  // sign above
  const signTex = textTexture('深空温室走廊 · GREENHOUSE', { w: 1024, h: 128, font: 'bold 58px sans-serif', color: '#ffbf72', bg: '#140d08', glow: 14 });
  const sign = mesh(new THREE.PlaneGeometry(1.4, 0.175), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, color: 0xcccccc }), 0, 3.45, 0.16, g, { cast: false });
  // handwheel lock (interactive)
  const wheel = new THREE.Group(); wheel.position.set(0, 1.35, 0.22); g.add(wheel);
  mesh(new THREE.TorusGeometry(0.3, 0.032, 14, 48), M.copper, 0, 0, 0, wheel);
  for (let i = 0; i < 4; i++) { const s = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.58, 10), M.copperDark, 0, 0, 0, wheel); s.rotation.z = i * Math.PI / 4 * 2 + Math.PI / 4; }
  mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.08, 20), M.copper, 0, 0, 0.02, wheel).rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; mesh(new THREE.SphereGeometry(0.028, 10, 8), M.copperDark, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0, wheel); }
  const wheelState = { spin: 0, target: 0 };
  makeInteractive(wheel, '点击 · 旋转手轮 · 上顶楼温室', () => {
    wheelState.target += Math.PI * 2; sfxHiss(1.6);
    fx.toast('深空温室走廊 · 已解锁 🎄 正在上升…');
    setTimeout(() => window.__app?.goLevel(1), 900);
  });
  animated.push({ fn: (t, dt) => { wheelState.spin += (wheelState.target - wheelState.spin) * Math.min(1, dt * 2.2); wheel.rotation.z = wheelState.spin; } });
  // pine wreath on door (upper)
  const wreath = new THREE.Group(); wreath.position.set(0, 2.2, 0.2); g.add(wreath);
  const needle = new THREE.ConeGeometry(0.018, 0.12, 4); needle.rotateX(Math.PI / 2);
  const nm = new THREE.InstancedMesh(needle, new THREE.MeshStandardMaterial({ color: 0x1e4224, roughness: 0.8 }), 700);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, rad = 0.26 + rr(-0.07, 0.07), zz = rr(-0.04, 0.05);
    e.set(rr(-1.2, 1.2), rr(-1.2, 1.2), a + rr(-1, 1)); q.setFromEuler(e);
    mtx.compose(new THREE.Vector3(Math.cos(a) * rad, Math.sin(a) * rad, zz), q, new THREE.Vector3(1, 1, 1)); nm.setMatrixAt(i, mtx);
  }
  wreath.add(nm);
  const berry = new THREE.MeshStandardMaterial({ color: 0xa3161a, roughness: 0.25 });
  for (let i = 0; i < 22; i++) { const a = rnd() * Math.PI * 2; mesh(new THREE.SphereGeometry(0.018, 8, 6), berry, Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0.06, wreath); }
  // bow
  const bowMat = new THREE.MeshStandardMaterial({ color: 0x8e1a1d, roughness: 0.5 });
  for (const s of [-1, 1]) { const l = mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16), bowMat, s * 0.06, -0.26, 0.07, wreath); l.scale.set(1, 0.6, 0.5); }
  mesh(new THREE.SphereGeometry(0.025, 8, 8), bowMat, 0, -0.26, 0.08, wreath);
  for (const side of [-1, 1]) {
    const tail = new THREE.Shape();
    tail.moveTo(side * 0.012, -0.27); tail.quadraticCurveTo(side * 0.025, -0.33, side * 0.075, -0.4);
    tail.lineTo(side * 0.058, -0.388); tail.lineTo(side * 0.044, -0.418);
    tail.quadraticCurveTo(side * 0.006, -0.34, -side * 0.009, -0.276); tail.closePath();
    mesh(new THREE.ExtrudeGeometry(tail, { depth: 0.005, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1 }), bowMat, 0, 0, 0.069, wreath);
  }
  addBoxCollider(-1.2, ROOM.z1 - 0.3, 1.2, ROOM.z1, 'door');
}

// ---------------- back-left: rug, sofa, floor lamp, record player ----------------
export const recordState = { on: false, spin: 0, arm: 0, status: 'idle', index: 0, title: '', total: 0 };
function buildBackLeft(room, B, fx) {
  // terracotta geometric rug
  const rugTex = canvasTex(512, 384, (g, w, h) => {
    g.fillStyle = '#8a3b26'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9a26b'; g.lineWidth = 6; g.strokeRect(18, 18, w - 36, h - 36);
    g.strokeStyle = '#4a1d12'; g.lineWidth = 10; g.strokeRect(36, 36, w - 72, h - 72);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      const x = 80 + i * 70, y = 80 + j * 72;
      g.fillStyle = (i + j) % 2 ? '#c46a3e' : '#5e2618';
      g.beginPath(); g.moveTo(x, y - 26); g.lineTo(x + 26, y); g.lineTo(x, y + 26); g.lineTo(x - 26, y); g.fill();
      g.fillStyle = '#e3b37c'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    }
    noiseSpeckle(g, w, h, 6000, 0.18);
  });
  B.add(new THREE.BoxGeometry(2.7, 0.012, 2.0), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 1 }), [-2.55, 0.006, 2.85], [0, 0, 0], [1, 1, 1], { cast: false });
  // sofa (against back wall, facing window)
  const sx = -2.55, sz = 3.62;
  B.add(rbox(1.75, 0.22, 0.85, 0.04), M.walnut, [sx, 0.17, sz]);
  const upholsteryWelt=new THREE.MeshStandardMaterial({color:0x685646,roughness:.94});
  B.add(cushionGeometry(1.5,.20,.75,.03),M.fabricDark,[sx,.38,sz-.02]);
  B.add(cushionPiping(1.5,.75,.088),upholsteryWelt,[sx,.392,sz-.02]);
  const backTilt=[-Math.PI/2-.12,0,0];
  B.add(cushionGeometry(1.5,.20,.62,.027),M.fabricDark,[sx,.66,sz+.3],backTilt);
  B.add(cushionPiping(1.5,.62,.088),upholsteryWelt,[sx,.66,sz+.3],backTilt);
  for (const s of [-1, 1]) {
    B.add(rbox(.11, .36, .85, .043), M.walnut, [sx + s * .82, .45, sz]);
    B.add(rbox(.145, .04, .88, .019, 4), M.walnutLight, [sx + s * .82, .65, sz]);
    for(const end of [-1,1])B.add(new THREE.CylinderGeometry(.0055,.0055,.001,10),M.walnut,[sx+s*.82,.66975,sz+end*.34]);
    for(const y of [.35,.56])B.add(new THREE.CylinderGeometry(.009,.009,.004,10),M.copper,[sx+s*.82,y,sz-.426],[Math.PI/2,0,0]);
  }
  for (const [lx, lz] of [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]]) B.add(new THREE.CylinderGeometry(0.025, 0.02, 0.08, 10), M.copper, [sx + lx, 0.04, sz + lz]);
  // throw pillow + knit blanket
  const pillowMat=new THREE.MeshPhysicalMaterial({map:knitTexture('#7d1f1c','#e9d6b4'),bumpMap:fabricRelief(2,2),bumpScale:.0005,roughness:.98,sheen:.25,sheenRoughness:1,specularIntensity:.1});
  const pillowPose=[-Math.PI/2-.22,.18,.10],pillowPosition=[sx-.45,.64,sz+.10];
  B.add(cushionGeometry(.39,.13,.36,.032),pillowMat,pillowPosition,pillowPose);
  B.add(cushionPiping(.39,.36,.057,.0025),upholsteryWelt,pillowPosition,pillowPose);
  const blanketMat=new THREE.MeshPhysicalMaterial({map:knitTexture('#d9c3a0'),bumpMap:fabricRelief(),bumpScale:.00065,roughness:1,sheen:.32,sheenRoughness:1,specularIntensity:.1,side:THREE.DoubleSide});
  const drapePath=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,.500,.16),new THREE.Vector3(0,.505,-.10),
    new THREE.Vector3(0,.485,-.33),new THREE.Vector3(0,.440,-.40),
    new THREE.Vector3(0,.280,-.448),new THREE.Vector3(0,.190,-.46),
  ]);
  const drapePoint=(u,t)=>{
    const point=drapePath.getPointAt(t),tangent=drapePath.getTangentAt(t);
    const normal=new THREE.Vector3(0,-tangent.z,tangent.y).normalize();
    const fold=(Math.sin(u*Math.PI*6+t*1.8)*.0045+Math.sin(u*Math.PI*10-t)*.0025);
    const crown=x=>Math.max(0,1-(2*x/1.5)**2)**1.5;
    point.y+=.03*(crown(.33+u*.52)-crown(.33))*Math.max(0,1-(2*(point.z+.02)/.75)**2)**1.5;
    point.x=.33+u*.52;
    return point.addScaledVector(normal,fold);
  };
  const drape=new THREE.PlaneGeometry(1,1,20,32),dp=drape.attributes.position;
  for(let i=0;i<dp.count;i++){const p=drapePoint(dp.getX(i),dp.getY(i)+.5);dp.setXYZ(i,p.x,p.y,p.z);}
  drape.computeVertexNormals();B.add(drape,blanketMat,[sx,0,sz]);
  // Narrow rolled hems follow the same cloth surface; fringe hangs freely below.
  for(const u of [-.5,.5]){
    const curve=new THREE.CatmullRomCurve3(Array.from({length:25},(_,i)=>drapePoint(u,i/24)));
    B.add(new THREE.TubeGeometry(curve,36,.003,5),blanketMat,[sx,0,sz]);
  }
  const lowerHem=new THREE.CatmullRomCurve3(Array.from({length:21},(_,i)=>drapePoint(i/20-.5,1)));
  B.add(new THREE.TubeGeometry(lowerHem,28,.003,5),blanketMat,[sx,0,sz]);
  for(let i=0;i<13;i++){
    const p=drapePoint(i/12-.5,1),curl=Math.sin(i*1.7)*.005;
    const fringe=new THREE.CatmullRomCurve3([p,p.clone().add(new THREE.Vector3(curl,-.024,-.002)),p.clone().add(new THREE.Vector3(curl*.6,-.045,-.006))]);
    B.add(new THREE.TubeGeometry(fringe,6,.0025,4),blanketMat,[sx,0,sz]);
  }
  addBoxCollider(sx - 0.92, sz - 0.45, sx + 0.92, ROOM.z1, 'sofa');
  // floor lamp (corner)
  const lx = -3.72, lz = 3.78;
  B.add(new THREE.CylinderGeometry(0.17, 0.2, 0.04, 28), M.copperDark, [lx, 0.02, lz]);
  B.add(new THREE.CylinderGeometry(0.014, 0.014, 1.6, 10), M.copper, [lx, 0.82, lz]);
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0xf6dcb3, emissive: 0xffa04a, emissiveIntensity: 0.9, roughness: 1, side: THREE.DoubleSide });
  B.add(new THREE.CylinderGeometry(0.17, 0.25, 0.32, 28, 1, true), shadeMat, [lx, 1.7, lz], [0, 0, 0], [1, 1, 1], { cast: false });
  B.add(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe0b0 }), [lx, 1.63, lz], [0, 0, 0], [1, 1, 1], { cast: false });
  addCircleCollider(lx, lz, 0.25);
  // record player on side table
  const tx = -1.42, tz = 3.72;
  B.add(rbox(0.6, 0.04, 0.5, 0.012), M.walnutLight, [tx, 0.58, tz]);
  for (const [a, b] of [[-0.25, -0.2], [0.25, -0.2], [-0.25, 0.2], [0.25, 0.2]]) B.add(new THREE.CylinderGeometry(0.018, 0.014, 0.56, 8), M.copperDark, [tx + a, 0.28, tz + b]);
  B.add(rbox(0.5, 0.012, 0.4, 0.005), M.walnut, [tx, 0.16, tz]);
  addBoxCollider(tx - 0.32, tz - 0.27, tx + 0.32, ROOM.z1, 'rtable');
  const rp = new THREE.Group(); rp.position.set(tx, 0.6, tz); room.add(rp);
  rp.name = 'record-player';
  mesh(rbox(0.46, 0.1, 0.36, 0.015), M.walnut, 0, 0.05, 0, rp);
  mesh(new THREE.BoxGeometry(0.44, 0.005, 0.34), M.black, 0, 0.101, 0, rp);
  const vinylTex = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, w);
    for (let r = 30; r < 128; r += 2) { g.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.04})`; g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
    g.fillStyle = '#b02a24'; g.beginPath(); g.arc(128, 128, 36, 0, 7); g.fill();
    g.fillStyle = '#f2d39a'; g.font = 'bold 14px serif'; g.textAlign = 'center'; g.fillText('NOEL', 128, 124); g.fillText('♪', 128, 142);
    g.fillStyle = '#000'; g.beginPath(); g.arc(128, 128, 3, 0, 7); g.fill();
  });
  const platter = new THREE.Group(); platter.position.set(-0.05, 0.11, 0); rp.add(platter);
  platter.name = 'record-platter';
  const vinyl = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.006, 48), new THREE.MeshStandardMaterial({ map: vinylTex, roughness: 0.25, metalness: 0.3 }), 0, 0.005, 0, platter);
  const arm = new THREE.Group(); arm.position.set(0.17, 0.13, -0.12); rp.add(arm);
  mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.04, 12), M.copper, 0, -0.01, 0, arm);
  const armBar = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 8), M.copper, -0.03, 0.015, 0.1, arm);
  armBar.rotation.set(Math.PI / 2, 0, 0.3);
  mesh(rbox(0.025, 0.012, 0.04, 0.004), M.black, -0.065, 0.01, 0.2, arm);
  const lamp = mesh(new THREE.SphereGeometry(0.01, 8, 6), new THREE.MeshBasicMaterial({ color: 0x331100 }), 0.19, 0.08, 0.16, rp);
  lamp.name = 'record-status-lamp';
  // A small physical transport key, kept separate from the disc's play/pause
  // hit area so either interaction works with the existing pointer and E key.
  const nextKey = new THREE.Group(); nextKey.name = 'record-next'; nextKey.position.set(.167, .055, -.188); rp.add(nextKey);
  mesh(rbox(.066, .050, .018, .009, 4), M.copper, 0, 0, 0, nextKey);
  const nextMark = mesh(new THREE.PlaneGeometry(.044, .025), new THREE.MeshBasicMaterial({
    map: textTexture('▶|', { w: 128, h: 64, font: 'bold 42px sans-serif', color: '#24150b' }), transparent: true,
  }), 0, 0, -.0095, nextKey, { cast: false });
  nextMark.rotation.y = Math.PI;
  const nextHit = mesh(new THREE.BoxGeometry(.085, .067, .035), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, -.001, nextKey, { cast: false });
  nextHit.name = 'record-next-hit';

  let player = null, unsubscribe = null, disposed = false, binding = 0;
  let snapshot = { status: 'idle', index: 0, title: '', total: 0, reason: null };
  const trackCopy = () => snapshot.title ? `${snapshot.title}${snapshot.total ? ` · ${snapshot.index + 1}/${snapshot.total}` : ''}` : tr('聖誕歌單');
  const playLabel = () => tr(`${snapshot.status === 'playing' ? '暫停' : snapshot.status === 'loading' ? '載入中 · 點擊暫停' : snapshot.status === 'paused' ? '繼續播放' : snapshot.status === 'error' ? '重試播放' : '播放'} · ${trackCopy()}`);
  const nextLabel = () => tr(snapshot.total === 1 ? `重新播放 · ${trackCopy()}` : '下一首 · 換曲並播放');
  function updateRecord(value, announce = false) {
    const previous = snapshot;
    snapshot = { ...snapshot, ...value };
    Object.assign(recordState, { on: snapshot.status === 'playing', status: snapshot.status,
      index: snapshot.index, title: snapshot.title, total: snapshot.total });
    lamp.material.color.set(recordState.on ? 0xff9a3c : snapshot.status === 'loading' ? 0x8c5927 : snapshot.status === 'error' ? 0x7d2e21 : 0x331100);
    const changed = ['status', 'index', 'title', 'reason'].some(key => snapshot[key] !== previous[key]);
    if (!announce || !changed) return;
    if (snapshot.status === 'playing') fx.toast(tr(`♪ 正在播放 · ${trackCopy()}`));
    else if (snapshot.status === 'loading') fx.toast(tr(`正在載入 · ${trackCopy()}`));
    else if (snapshot.status === 'paused') fx.toast(tr(snapshot.reason === 'finale' ? '八音盒暫停了，先聽煙火的配樂。' : `已暫停 · ${trackCopy()}`));
    else if (snapshot.status === 'error') fx.toast(tr('這首歌暫時無法播放。點擊唱片重試，或用右側銅鍵換下一首。'));
  }
  async function command(method) {
    if (disposed) return;
    if (!player) { fx.toast(tr('曲目正在準備，請稍候再試。')); return; }
    const current = player, ticket = binding;
    sfxSoft();
    try { await current[method](); }
    catch {
      if (!disposed && player === current && binding === ticket) updateRecord({ status: 'error' }, true);
    }
  }
  makeInteractive(rp, '點擊 · 播放黑膠八音盒', () => command('toggle'), { labelFn: playLabel });
  makeInteractive(nextKey, '下一首 · 換曲並播放', () => command('next'), { labelFn: nextLabel, priority: 2 });
  updateRecord(snapshot);
  const animation = {
    fn: (t, dt) => {
      if (disposed) return;
      const target = recordState.on ? 1 : 0;
      recordState.arm += (target - recordState.arm) * Math.min(1, dt * 3);
      arm.rotation.y = recordState.arm * 0.45;
      recordState.spin += dt * recordState.arm * 3.5;
      platter.rotation.y = -recordState.spin;
    },
  };
  animated.push(animation);
  // The cabin is built before the asset manifest arrives. Binding later keeps
  // transport ownership in main/audio and makes failed loads visible in-world.
  room.userData.recordPlayer = {
    bind(controller) {
      if (disposed) return false;
      unsubscribe?.(); unsubscribe = null; player = null; binding++;
      updateRecord({ status: 'idle', index: 0, title: '', total: 0, reason: null });
      if (!controller || !['toggle', 'next', 'subscribe'].every(key => typeof controller[key] === 'function')) return false;
      player = controller;
      const ticket = binding; let initial = true;
      const stop = controller.subscribe(value => {
        if (!disposed && binding === ticket) updateRecord(value, !initial);
      });
      initial = false; unsubscribe = typeof stop === 'function' ? stop : null;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true; binding++; unsubscribe?.(); unsubscribe = null; player = null;
      updateRecord({ status: 'idle', title: '', total: 0 });
      const index = animated.indexOf(animation); if (index !== -1) animated.splice(index, 1);
    },
  };
}

// ---------------- back-right: lockers + helmet ----------------
function buildBackRight(room, B) {
  const lockTex = canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#8c6a4b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(40,25,10,${Math.random() * 0.15})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 30 + Math.random() * 90); }
    for (let y = 40; y < 120; y += 9) { g.fillStyle = '#1b120b'; g.fillRect(24, y, 80, 4); }
    for (let y = 390; y < 470; y += 9) { g.fillStyle = '#1b120b'; g.fillRect(24, y, 80, 4); }
    g.fillStyle = '#e3c79a'; g.fillRect(30, 160, 68, 26);
    g.fillStyle = '#2a1a0e'; g.font = 'bold 16px monospace'; g.fillText('EVA-0' + Math.ceil(Math.random() * 9), 34, 179);
    noiseSpeckle(g, w, h, 1500, 0.2);
  });
  const lockerMat = new THREE.MeshStandardMaterial({ map: lockTex, roughness: 0.55, metalness: 0.5 });
  for (let i = 0; i < 3; i++) {
    const x = 1.55 + i * 0.7, z = ROOM.z1 - 0.32;
    B.add(rbox(0.66, 2.5, 0.6, 0.04), M.copperDark, [x, 1.25, z]);
    B.add(rbox(0.58, 2.38, 0.04, 0.03), lockerMat, [x, 1.25, z - 0.3], [0, Math.PI, 0]);
    B.add(rbox(0.03, 0.3, 0.05, 0.01), M.copper, [x + 0.22, 1.3, z - 0.34]);
    B.add(new THREE.BoxGeometry(0.4, 0.012, 0.012), M.amberSoft, [x, 2.38, z - 0.33], [0, 0, 0], [1, 1, 1], { cast: false });
  }
  addBoxCollider(1.18, ROOM.z1 - 0.65, 3.6, ROOM.z1, 'lockers');
  // helmet on low plinth
  const hx = 3.25, hz = 2.75;
  B.add(rbox(0.5, 0.55, 0.5, 0.04), M.module, [hx, 0.275, hz]);
  B.add(new THREE.BoxGeometry(0.44, 0.015, 0.015), M.amber, [hx, 0.5, hz - 0.255], [0, 0, 0], [1, 1, 1], { cast: false });
  const helmet = new THREE.Group(); helmet.position.set(hx, 0.55 + 0.19, hz); helmet.rotation.y = -2.4; room.add(helmet);
  mesh(new THREE.SphereGeometry(0.2, 40, 30), new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.45, metalness: 0.1 }), 0, 0, 0, helmet);
  const visor = mesh(new THREE.SphereGeometry(0.205, 40, 30, -0.9, 1.8, 0.75, 1.1), new THREE.MeshStandardMaterial({ color: 0x9c6a2a, roughness: 0.05, metalness: 1.0, envMapIntensity: 1.6 }), 0, 0, 0, helmet);
  visor.rotation.y = Math.PI / 2;
  mesh(new THREE.TorusGeometry(0.17, 0.03, 12, 32), M.copperDark, 0, -0.17, 0, helmet).rotation.x = Math.PI / 2;
  mesh(rbox(0.06, 0.08, 0.03, 0.01), M.amberSoft, -0.2, 0.02, 0, helmet);
  addBoxCollider(hx - 0.3, hz - 0.3, hx + 0.3, hz + 0.3, 'plinth');
}

// ---------------- ivy above bed ----------------
function buildIvy(room) {
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0); leafShape.bezierCurveTo(0.03, 0.02, 0.035, 0.06, 0, 0.08); leafShape.bezierCurveTo(-0.035, 0.06, -0.03, 0.02, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 3);
  const count = 2600;
  const im = new THREE.InstancedMesh(leafGeo, M.ivy, count);
  im.castShadow = true;
  const colorA = new THREE.Color(0x1d4a22), colorB = new THREE.Color(0x33662c);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  let n = 0;
  // planter trough at ceiling
  const trough = mesh(rbox(1.3, 0.14, 2.4, 0.03), M.copperDark, -3.4, ROOM.H - 0.12, -1.7, room);
  const strands = 46;
  for (let s = 0; s < strands && n < count; s++) {
    const x = -3.4 + rr(-0.6, 0.6), z = -1.7 + rr(-1.15, 1.15);
    const len = rr(0.6, 1.7) * (Math.abs(z + 1.7) < 0.8 ? 1.0 : 0.8);
    const sway = rr(0, 6);
    const per = Math.floor(len * 38);
    for (let i = 0; i < per && n < count; i++) {
      const t = i / per;
      const y = ROOM.H - 0.15 - t * len;
      const px = x + Math.sin(t * 5 + sway) * 0.05 + rr(-0.04, 0.04), pz = z + Math.cos(t * 4 + sway) * 0.05 + rr(-0.04, 0.04);
      e.set(rr(-0.6, 0.6) + Math.PI, rnd() * Math.PI * 2, rr(-0.8, 0.8)); q.setFromEuler(e);
      const sc = rr(0.8, 1.4) * (1 - t * 0.35);
      mtx.compose(new THREE.Vector3(px, y, pz), q, new THREE.Vector3(sc, sc, sc));
      im.setMatrixAt(n, mtx); im.setColorAt(n, c.copy(colorA).lerp(colorB, rnd())); n++;
    }
  }
  // dense canopy at trough
  while (n < count) {
    const px = -3.4 + rr(-0.75, 0.75), pz = -1.7 + rr(-1.3, 1.3), y = ROOM.H - 0.2 - rnd() * 0.2;
    e.set(rr(0, Math.PI), rnd() * 6.28, rr(-1, 1)); q.setFromEuler(e);
    mtx.compose(new THREE.Vector3(px, y, pz), q, new THREE.Vector3(1.2, 1.2, 1.2));
    im.setMatrixAt(n, mtx); im.setColorAt(n, c.copy(colorA).lerp(colorB, rnd())); n++;
  }
  im.count = n;
  room.add(im);
}

// ---------------- floor clutter ----------------
function buildFloorClutter(room) {
  // curled ribbons
  const ribbonMats = [0xb3262a, 0xd9b26a, 0xe8d3a8, 0xa8781f].map((c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide }));
  const ribbonSpots = [[-0.9, 1.2], [0.6, 0.3], [1.8, 2.0], [-1.6, -0.2], [-0.2, -1.4], [2.4, 0.9], [-2.2, 1.7], [0.9, -2.4], [-0.6, 2.6]];
  for (const [x, z] of ribbonSpots) {
    const pts = [];
    const turns = rr(1.5, 3.5), rad = rr(0.025, 0.05), len = rr(0.3, 0.6), a0 = rnd() * 6;
    for (let i = 0; i <= 80; i++) {
      const t = i / 80, a = a0 + t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a0) * t * len + Math.cos(a) * rad, rad + Math.sin(a) * rad * 0.9, Math.sin(a0) * t * len + Math.sin(a) * rad * 0.3));
    }
    const geo = ribbonStrip(pts, 0.018);
    const m = mesh(geo, pick(ribbonMats), x, 0.002, z, room);
    m.rotation.y = rnd() * 6;
  }
  // metallic confetti
  const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.018, 0.012), new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }), 420);
  const cols = [0xd8b26e, 0xe9dcc0, 0xb33a2e, 0xc98b4f];
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  for (let i = 0; i < 420; i++) {
    let x, z;
    do { x = rr(-3.4, 3.2); z = rr(-3.2, 3.4); } while (Math.abs(x) < 0.4 && z > 2.0);
    e.set(-Math.PI / 2 + rr(-0.2, 0.2), 0, rnd() * 6.28); q.setFromEuler(e);
    mtx.compose(new THREE.Vector3(x, 0.003, z), q, new THREE.Vector3(1, 1, 1));
    conf.setMatrixAt(i, mtx); conf.setColorAt(i, col.set(pick(cols)));
  }
  conf.receiveShadow = true;
  room.add(conf);
  // pine cones
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x5a3519, roughness: 0.9 });
  const scale = new THREE.ConeGeometry(0.012, 0.02, 4);
  for (const [x, z] of [[1.0, -1.9], [-0.4, 0.9], [2.0, 1.3], [-1.9, -0.9], [0.2, -0.6], [-2.3, 2.1]]) {
    const pc = new THREE.Group(); pc.position.set(x, 0.035, z); pc.rotation.set(Math.PI / 2 - 0.1, rnd() * 6, rr(-0.3, 0.3));
    const sm = new THREE.InstancedMesh(scale, coneMat, 60);
    for (let i = 0; i < 60; i++) {
      const t = i / 60, a = i * 2.4, r = Math.sin(t * Math.PI) * 0.03 + 0.008;
      e.set(0.9, 0, 0); q.setFromEuler(new THREE.Euler(Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2));
      mtx.compose(new THREE.Vector3(Math.cos(a) * r, -0.04 + t * 0.09, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1));
      sm.setMatrixAt(i, mtx);
    }
    sm.castShadow = true; pc.add(sm); room.add(pc);
  }
}

function ribbonStrip(pts, width) {
  const pos = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0), tan = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    tan.subVectors(b, a).normalize();
    side.crossVectors(tan, up).normalize().multiplyScalar(width / 2);
    if (side.lengthSq() < 1e-8) side.set(width / 2, 0, 0);
    const p = pts[i];
    pos.push(p.x - side.x, p.y - side.y + 0.0, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
    if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------------- lighting ----------------
function buildLights(room) {
  // low global fill (pressed down ~35%)
  const hemi = new THREE.HemisphereLight(0xffc89a, 0x2a1a10, 0.42 * 0.65);
  room.add(hemi); lights.hemi = hemi;
  // main warm key with soft shadow
  const key = new THREE.SpotLight(0xffb46b, 38, 12, 1.15, 0.85, 1.6);
  key.position.set(0.2, 4.55, 0.4);
  key.target.position.set(0.3, 0, -0.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 6;
  key.shadow.camera.near = 0.5; key.shadow.camera.far = 9;
  room.add(key); room.add(key.target); lights.key = key;
  // 4 warm light islands
  const isl = (name, color, intensity, dist, x, y, z) => { const l = new THREE.PointLight(color, intensity, dist, 2); l.position.set(x, y, z); room.add(l); lights[name] = l; return l; };
  isl('bed', 0xffa95a, 3.2, 4.5, -3.6, 1.05, -3.2);
  isl('tree', 0xffb65e, 5.5, 5.5, 3.05, 1.2, -2.45);
  isl('desk', 0xffa04a, 2.2, 3.0, 3.35, 1.15, -0.6);
  isl('floorLamp', 0xffa95a, 4.2, 5.0, -3.6, 1.6, 3.65);
  // Soft reflected light at the gift corner keeps the small embroidered faces readable.
  isl('giftFill', 0xffead6, 3.0, 7.0, 0.9, 1.4, 2.4);
  // bedside lamp object
  const bl = new THREE.Group(); bl.position.set(-3.68, 0.62, -3.25); room.add(bl);
  mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.04, 20), M.copperDark, 0, 0.02, 0, bl);
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 8), M.copper, 0, 0.15, 0, bl);
  mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.16, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6dcb3, emissive: 0xffa04a, emissiveIntensity: 1.0, side: THREE.DoubleSide }), 0, 0.33, 0, bl, { cast: false });
  mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0b0 }), 0, 0.29, 0, bl, { cast: false });
  // nightstand
  const ns = mesh(rbox(0.5, 0.6, 0.45, 0.03), M.walnut, -3.68, 0.3, -3.25, room);
  addBoxCollider(-4.1, -3.5, -3.4, -3.0, 'nightstand');
  // cold earth-blue rim from the window (very restrained)
  const rect = new THREE.RectAreaLight(0x6cb8ff, 0.32, WIN.w, WIN.h);
  rect.position.set(0, WIN.cy, WIN.z - 0.25); rect.lookAt(0, -0.6, -1.2);
  room.add(rect); lights.window = rect;
  const coolFill = new THREE.PointLight(0x6cb8ff, 0.35, 3.2, 2); coolFill.position.set(0, 2.6, -3.2); room.add(coolFill); lights.cool = coolFill;
}
