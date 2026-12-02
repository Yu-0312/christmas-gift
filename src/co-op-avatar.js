import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Original adult cloth-doll avatars. Metres, +Z forward, standing soles at 0.
// No DOM, network, global material cache, SDF grids or per-frame allocations.
// The host owns root.position/quaternion; animation touches only this rig.
//
// v2.1 look: a matching pair of hand-knitted Christmas jumpers (Fair Isle chest
// band, colours swapped between the two), a wrapped striped scarf with a knot
// and fringed tails, tufted yarn hair in clumps with loose locks, a softly
// sculpted face (nose, cheeks, brow, chin), domed glossy eyes with two
// catchlights, lash lines and tapered brows, rosier cheeks, elbow patches, lace-up boots for the boy and a pleated tartan
// skirt, tights and strap shoes for the girl.
const ownedResources = new WeakMap();
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const HEAD_Y = .158, HEAD_X = .139, HEAD_Z = .122;
const TORSO = [[0, -.018], [.138, -.018], [.173, .005], [.176, .070], [.166, .210], [.187, .370], [.189, .410], [.163, .453], [.073, .493], [0, .503]];
const TORSO_SCALE = [1.06, 1, .68];

function faceRadius(y) { return HEAD_X * (1 - .19 * Math.max(0, -y / HEAD_Y) ** 1.35); }
const g2 = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
function faceRelief(x, y) {
  // Soft cloth-doll sculpt: bridge and button nose tip, full cheeks, a slight
  // brow, shallow eye beds, philtrum and a small rounded chin.
  const ax = Math.abs(x);
  return .0030 * g2(x, y, 0, -.010, .009, .020) + .0062 * g2(x, y, 0, -.025, .012, .010)
    + .0050 * g2(ax, y, .064, -.034, .028, .024) + .0018 * g2(ax, y, .046, .036, .026, .009)
    - .0020 * g2(ax, y, .048, .001, .015, .013) - .0008 * g2(x, y, 0, -.040, .005, .006)
    + .0030 * g2(x, y, 0, -.096, .026, .016);
}
function faceFront(x, y) {
  return HEAD_Z * Math.sqrt(Math.max(0, 1 - (x / faceRadius(y)) ** 2 - (y / HEAD_Y) ** 2)) + faceRelief(x, y);
}
function torsoRadius(y) {
  for (let i = 1; i < TORSO.length; i++) {
    const [r0, y0] = TORSO[i - 1], [r1, y1] = TORSO[i];
    if (y <= y1 && y >= y0) return lerp(r0, r1, (y - y0) / Math.max(1e-6, y1 - y0));
  }
  return 0;
}
// Front surface of the jumper at torso-local (x, y).
function chestFront(x, y) {
  const r = torsoRadius(y) * TORSO_SCALE[0];
  return TORSO_SCALE[2] * torsoRadius(y) * Math.sqrt(Math.max(0, 1 - (x / r) ** 2));
}

function dataTexture(size, height, paint, repeat = [1, 1], color = true) {
  const pixels = new Uint8Array(size * height * 4), c = [0, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
    paint(x, y, c); const i = (y * size + x) * 4;
    pixels[i] = c[0]; pixels[i + 1] = c[1]; pixels[i + 2] = c[2]; pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, size, height);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(...repeat);
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; if (color) texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  return texture;
}
function knitTexture() {
  return dataTexture(64, 64, (x, y, c) => {
    const u = x % 8 / 8, v = y % 12 / 12;
    const thread = Math.max(Math.exp(-(((u - .28 - .17 * v) / .12) ** 2)), Math.exp(-(((u - .72 + .17 * v) / .12) ** 2)));
    c[0] = c[1] = c[2] = Math.round(95 + 85 * thread * Math.sin(Math.PI * v));
  }, [3, 3], false);
}
function fairIsleTexture(base, accent, second) {
  // 4 motifs across; each "stitch" is a 4 px cell, so it reads as knitting.
  const b = new THREE.Color(base), a = new THREE.Color(accent), s = new THREE.Color(second);
  return dataTexture(128, 48, (x, y, c) => {
    const sx = Math.floor(x / 4), sy = Math.floor(y / 4), mx = sx % 8 - 3.5, my = sy - 5.5;
    let col = b;
    if (sy === 0 || sy === 11) col = s;
    else if (sy === 1 || sy === 10) col = (sx % 2) ? a : b;
    else if (sy >= 3 && sy <= 8) {
      const d = Math.abs(mx) + Math.abs(my);
      if (Math.abs(d - 2.5) < .6) col = a;            // diamond outline
      else if (d < .8) col = s;                         // centre stitch
      else if (sx % 8 === 0 && (sy === 3 || sy === 8)) col = s; // spacer dots
    }
    const shade = .92 + .08 * Math.sin((x % 4) / 4 * Math.PI);
    c[0] = col.r * 255 * shade; c[1] = col.g * 255 * shade; c[2] = col.b * 255 * shade;
  }, [3, 1]);
}
function tartanTexture() {
  const base = new THREE.Color(0x3d6a52), red = new THREE.Color(0xa83a40), cream = new THREE.Color(0xf0e4c8), dark = new THREE.Color(0x24402f), c2 = new THREE.Color();
  const band = t => (t % 32 < 6 ? 1 : 0) + (Math.abs(t % 32 - 18) < 1 ? 2 : 0) + (Math.abs(t % 32 - 26) < 3 ? 3 : 0);
  return dataTexture(64, 64, (x, y, c) => {
    c2.copy(base);
    for (const t of [band(x), band(y)]) {
      if (t === 1) c2.lerp(dark, .45); else if (t === 2) c2.lerp(cream, .55); else if (t === 3) c2.lerp(red, .55);
    }
    const twill = ((x + y) % 4 < 2) ? .95 : 1.03;
    c[0] = Math.min(255, c2.r * 255 * twill); c[1] = Math.min(255, c2.g * 255 * twill); c[2] = Math.min(255, c2.b * 255 * twill);
  }, [7, 2]);
}

function headGeometry(style) {
  const g = new THREE.SphereGeometry(1, 36, 26), p = g.attributes.position;
  const colors = new Float32Array(p.count * 3), skin = new THREE.Color(0xe9bc98), cheek = new THREE.Color(style === 'girl' ? 0xe48f86 : 0xdb9886), color = new THREE.Color(), lid = new THREE.Color(0xc98f78), shade = new THREE.Color(0xc79474);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) * HEAD_Y, x = p.getX(i) * faceRadius(y); let z = p.getZ(i) * HEAD_Z;
    if (z > 0) z += faceRelief(x, y) * smoothstep(z, 0, .04);
    p.setXYZ(i, x, y, z);
    const front = smoothstep(z, .02, .08), ax = Math.abs(x);
    const warmth = g2(ax, y, .068, -.030, .025, .020) * front;
    color.copy(skin).lerp(cheek, warmth * (style === 'girl' ? .58 : .40) + g2(x, y, 0, -.026, .010, .008) * front * .30);
    color.lerp(lid, g2(ax, y, .048, .016, .018, .008) * front * .22).lerp(shade, smoothstep(-y, .07, .15) * .18 + smoothstep(-z, -.02, .06) * .10);
    color.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3)); g.computeVertexNormals(); return g;
}

function hairGeometry(style) {
  // A closed double-layer cap of yarn clumps. The fringe is cut into soft
  // points; the girl's hair is parted, frames the cheeks and falls in waves
  // past the shoulders, always leaving both eyes clear.
  const girl = style === 'girl', rows = girl ? 22 : 18, cols = girl ? 48 : 52, pos = [], uv = [], colors = [], index = [];
  const base = new THREE.Color(girl ? 0x5b3a2b : 0x47301f), shine = new THREE.Color(girl ? 0x8a5a40 : 0x6b4a33), color = new THREE.Color();
  const locks = girl ? 22 : 18, part = girl ? .42 : -.55;
  const edgeAt = a => {
    const c = Math.cos(a), fringe = smoothstep(c, girl ? .55 : .05, girl ? .80 : .55);
    const tips = (1 - Math.abs(Math.sin((a - part) * (girl ? 7 : 6)))) ** (girl ? 1.6 : 2.2);
    const front = (girl ? .066 : .074) + .012 * Math.sin(a - part) - (girl ? .020 : .018) * tips;
    const backTips = (1 - Math.abs(Math.sin(a * 7.5 + .4))) ** 2;
    const back = girl ? -.300 - .030 * backTips + .045 * smoothstep(c, .2, .55) : -.072 - .010 * backTips;
    return lerp(back, front, fringe);
  };
  // The inner layer only lines the lower half, the part seen under the fringe
  // and the hair ends; the crown never shows its inside.
  const innerFrom = Math.floor(rows / 2);
  for (let layer = 0; layer < 2; layer++) for (let row = layer ? innerFrom : 0; row <= rows; row++) for (let col = 0; col <= cols; col++) {
    const a = col / cols * Math.PI * 2, t = row / rows, edge = edgeAt(a);
    const y = lerp(.180, edge, t);
    const round = Math.sqrt(Math.max(0, 1 - ((Math.max(y, -.035) - .012) / .168) ** 2));
    // Long hair flares over the shoulders and turns in at the tips.
    const flare = girl ? 1 + .17 * smoothstep(-y, .08, .24) - .05 * smoothstep(-y, .25, .33) : 1;
    const wave = girl ? .0045 * Math.sin(y * 46 + a * 2) * smoothstep(-y, .05, .2) : 0;
    const lockPhase = a * locks + (girl ? 2.4 : 3.2) * t + (a - part) * .3;
    const clump = (.0052 * Math.abs(Math.cos(lockPhase * .5)) ** .7 - .0020) * Math.sin(Math.PI * Math.min(1, t * 1.2));
    const partLine = -.004 * Math.exp(-(((a - part) / .08) ** 2)) * smoothstep(y, .09, .16);
    const shrink = layer ? .90 : 1, r = (round * flare + wave + clump + partLine);
    pos.push(Math.sin(a) * (.148 * r) * shrink, y - (layer ? .003 : 0), -.010 + Math.cos(a) * (.135 * r) * shrink);
    uv.push(col / cols, t);
    const sheen = Math.exp(-(((y - .115) / .022) ** 2)) * smoothstep(Math.cos(a), -.2, .6) * .35;
    color.copy(base).lerp(shine, sheen).multiplyScalar(.93 + .10 * Math.abs(Math.cos(lockPhase * .5)) - .05 * layer).toArray(colors, colors.length);
  }
  const span = (rows + 1) * (cols + 1), inner = (row, col) => span + (row - innerFrom) * (cols + 1) + col;
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const a = row * (cols + 1) + col, b = a + cols + 1;
    index.push(a, b, a + 1, a + 1, b, b + 1);
    if (row >= innerFrom) { const ia = inner(row, col), ib = inner(row + 1, col); index.push(ia, ia + 1, ib, ia + 1, ib + 1, ib); }
  }
  for (let col = 0; col < cols; col++) {
    const a = rows * (cols + 1) + col, b = a + 1, ia = inner(rows, col), ib = ia + 1;
    index.push(a, ia, b, b, ia, ib);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index); g.computeVertexNormals(); return g;
}

function hairShell(a, y, girl, lift = 0) {
  const round = Math.sqrt(Math.max(0, 1 - ((Math.max(y, -.035) - .012) / .168) ** 2));
  const flare = girl ? 1 + .17 * smoothstep(-y, .08, .24) - .05 * smoothstep(-y, .25, .33) : 1;
  const r = round * flare + lift;
  return [Math.sin(a) * .148 * r, y, -.010 + Math.cos(a) * .135 * r];
}
function paint(geometry, color) {
  const c = new THREE.Color(color), n = geometry.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geometry;
}
function strip(rows, cols, at, colorAt) {
  // A pillowy fabric strip; at(t, u) gives a point, u in [-1, 1] across.
  const pos = [], uv = [], col = [], idx = [], c = new THREE.Color();
  for (let r = 0; r <= rows; r++) for (let k = 0; k <= cols; k++) {
    const t = r / rows, u = k / cols * 2 - 1; pos.push(...at(t, u)); uv.push(k / cols, t * 4);
    c.set(colorAt(t)).toArray(col, col.length);
  }
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) { const a = r * (cols + 1) + k, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

/**
 * Return an owned boy/girl avatar Group. Unknown styles use boy.
 * userData.rig exposes the articulated Groups plus eyeHeight/height/seatHeight.
 * The standing floor is root y=0. Seated floor is the same origin; seat=.42m.
 */
export function createCoopAvatar(style = 'boy') {
  style = style === 'girl' ? 'girl' : 'boy';
  const girl = style === 'girl';
  const root = new THREE.Group(); root.name = `coop-avatar-${style}`;
  const resources = { geometries: new Set(), materials: new Set(), textures: new Set(), disposed: false };
  ownedResources.set(root, resources);
  const ownGeo = geometry => { resources.geometries.add(geometry); return geometry; };
  const ownMat = material => { resources.materials.add(material); return material; };
  const ownTex = texture => { resources.textures.add(texture); return texture; };
  const weave = ownTex(knitTexture());
  const cloth = (color, extra = {}) => ownMat(new THREE.MeshStandardMaterial({ color, roughness: .97, bumpMap: weave, bumpScale: .0009, ...extra }));
  const jumper = cloth(girl ? 0xf0e4cd : 0xe3d5b8), rib = cloth(girl ? 0xe0d1b6 : 0xd3c3a5);
  const band = cloth(0xffffff, { map: ownTex(girl ? fairIsleTexture(0xf0e4cd, 0xa23b42, 0x35573f) : fairIsleTexture(0xe3d5b8, 0x35573f, 0xa23b42)) });
  const scarfCloth = cloth(0xffffff, { vertexColors: true });
  const legs = cloth(girl ? 0x4b3b36 : 0x34465a, girl ? { roughness: .8, bumpScale: .0004 } : {});
  const skin = ownMat(new THREE.MeshStandardMaterial({ color: 0xe9bc98, roughness: 1 }));
  const face = ownMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1 }));
  const hair = ownMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .9 }));
  const embroidery = ownMat(new THREE.MeshStandardMaterial({ color: 0x42302a, roughness: 1 }));
  const eyeGloss = ownMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .32 }));
  const smile = ownMat(new THREE.MeshStandardMaterial({ color: girl ? 0xb25a57 : 0x9b6858, roughness: 1 }));
  const shoe = ownMat(new THREE.MeshStandardMaterial({ color: girl ? 0x7c2c33 : 0x6e4b33, roughness: girl ? .45 : .72 }));
  const sole = cloth(girl ? 0x3a2a24 : 0xdccdb0);
  const lace = girl ? null : cloth(0xeee2c8);
  const sphere = ownGeo(new THREE.SphereGeometry(1, 14, 10)), bead = ownGeo(new THREE.SphereGeometry(1, 9, 7));
  const socks = girl ? cloth(0xf4ecdc) : null, suede = girl ? null : cloth(0x8c6046, { roughness: 1, bumpScale: .0015 });
  const bone = (parent, name, position) => { const g = new THREE.Group(); g.name = name; g.position.fromArray(position); parent.add(g); return g; };
  const add = (parent, geometry, material, position = [0, 0, 0], scale = [1, 1, 1], cast = true) => {
    const m = new THREE.Mesh(geometry, material); m.position.fromArray(position); m.scale.fromArray(scale);
    m.castShadow = cast; m.receiveShadow = false; parent.add(m); return m;
  };
  const ball = (parent, material, position, scale, cast = true) => add(parent, sphere, material, position, scale, cast);
  const pebble = (parent, material, position, scale, cast = true) => add(parent, bead, material, position, scale, cast);
  const lathe = (points, segments = 24, mod = null) => {
    const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
    if (mod) {
      const p = g.attributes.position, v = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), s = mod(a, v.getY(i)); p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); }
      g.computeVertexNormals();
    }
    return ownGeo(g);
  };
  const profile = (parent, material, points, position = [0, 0, 0], scale = [1, 1, 1], segments = 24, mod = null) =>
    add(parent, lathe(points, segments, mod), material, position, scale);
  const line = (parent, material, points, radius, project = false) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    if (!project) return add(parent, ownGeo(new THREE.TubeGeometry(curve, 7, radius, 4, false)), material, undefined, undefined, false);
    const positions = [], uv = [], indices = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18, p = curve.getPoint(t), tangent = curve.getTangent(t);
      // Embroidery thread tapers at both ends instead of stopping square.
      const w = radius * (.45 + .55 * Math.sin(Math.PI * Math.min(1, .08 + t * .92)));
      for (const side of [-1, 1]) {
        const x = p.x - tangent.y * w * side, y = p.y + tangent.x * w * side;
        positions.push(x, y, faceFront(x, y) + .0008); uv.push(t, (side + 1) / 2);
      }
      if (i < 18) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = ownGeo(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(indices); g.computeVertexNormals(); return add(parent, g, material, undefined, undefined, false);
  };
  const disc = (parent, material, cx, cy, rx, ry, lift, cast = false) => {
    const positions = [cx, cy, faceFront(cx, cy) + lift], uv = [.5, .5], indices = [], segments = 20, rings = 3;
    for (let ring = 1; ring <= rings; ring++) for (let j = 0; j < segments; j++) {
      const a = j / segments * Math.PI * 2, r = ring / rings, x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
      positions.push(x, y, faceFront(x, y) + lift); uv.push(.5 + Math.cos(a) * r * .5, .5 + Math.sin(a) * r * .5);
    }
    for (let j = 0; j < segments; j++) indices.push(0, 1 + j, 1 + (j + 1) % segments);
    for (let ring = 1; ring < rings; ring++) for (let j = 0; j < segments; j++) {
      const a = 1 + (ring - 1) * segments + j, b = 1 + (ring - 1) * segments + (j + 1) % segments, c = a + segments, d = b + segments;
      indices.push(a, c, b, b, c, d);
    }
    const g = ownGeo(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(indices); g.computeVertexNormals(); return add(parent, g, material, undefined, undefined, cast);
  };

  const eye = (parent, cx, cy, rx, ry, side) => {
    // Domed embroidered eye: dark rim, warm brown iris brightening toward the
    // bottom, deep pupil and two catchlights, all one glossy piece.
    const segments = 24, rings = 6, pos = [], col = [], uvs = [], idx = [], c = new THREE.Color();
    const rim = new THREE.Color(0x24170f), iris = new THREE.Color(girl ? 0x55331f : 0x4a2f1f), low = new THREE.Color(girl ? 0xa8714a : 0x8f6542), pupil = new THREE.Color(0x120b08);
    const zAt = (x, y, r) => faceFront(x, y) + .0009 + .0016 * Math.sqrt(Math.max(0, 1 - r * r));
    const push = (u, v, r, white) => {
      const x = cx + u * rx, y = cy + v * ry; pos.push(x, y, zAt(x, y, Math.min(1, Math.hypot(u, v))) + (white ? .00035 : 0)); uvs.push(.5 + u * .5, .5 + v * .5);
      if (white) c.setHex(0xfffbf2); else c.copy(iris).lerp(low, smoothstep(-v, -.15, .75) * .85).lerp(pupil, 1 - smoothstep(r, .30, .44)).lerp(rim, smoothstep(r, .74, .92));
      c.toArray(col, col.length);
    };
    const disc = (ox, oy, sr, white) => {
      const base = pos.length / 3; push(ox, oy, Math.hypot(ox, oy), white);
      const n = white ? 10 : rings;
      for (let ring = 1; ring <= (white ? 1 : n); ring++) for (let j = 0; j < (white ? 10 : segments); j++) {
        const segs = white ? 10 : segments, a = j / segs * Math.PI * 2, r = (white ? 1 : ring / n) * sr;
        const u = ox + Math.cos(a) * r * (white ? 1 : 1 - .06 * Math.sin(a) * side), v = oy + Math.sin(a) * r;
        push(u, v, Math.hypot(u, v), white);
      }
      const segs = white ? 10 : segments;
      for (let j = 0; j < segs; j++) idx.push(base, base + 1 + j, base + 1 + (j + 1) % segs);
      if (!white) for (let ring = 1; ring < rings; ring++) for (let j = 0; j < segs; j++) {
        const a = base + 1 + (ring - 1) * segs + j, b = base + 1 + (ring - 1) * segs + (j + 1) % segs; idx.push(a, a + segs, b, b, a + segs, b + segs);
      }
    };
    disc(0, 0, 1, false); disc(-.30 * side - .02, .36, .27, true); disc(.30 * side, -.40, .12, true);
    const g = ownGeo(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return add(parent, g, eyeGloss, undefined, undefined, false);
  };
  const lock = (parent, points, width, lift = .004) => {
    // A tapered, pillowy yarn lock laid on the hair shell (a, y pairs).
    const curve = new THREE.SplineCurve(points.map(([a, y]) => new THREE.Vector2(a, y)));
    const hairBase = new THREE.Color(girl ? 0x5b3a2b : 0x47301f);
    return add(parent, ownGeo(strip(14, 4, (t, u) => {
      const p = curve.getPoint(t), w = width * Math.sin(Math.PI * Math.min(1, .15 + t * .85)) ** .8;
      const [x, y, z] = hairShell(p.x + u * w, p.y, girl, lift + .022 * Math.sqrt(Math.max(0, 1 - u * u)) * w / width * .35);
      const f = faceFront(x, y); return [x, y, Math.max(z, f + .002 + .0025 * Math.sqrt(Math.max(0, 1 - u * u)))];
    }, t => hairBase.clone().multiplyScalar(.98 + .12 * Math.sin(t * 3)).getHex())), hair);
  };

  const hips = bone(root, 'hips', [0, .93, 0]), torso = bone(hips, 'torso', [0, 0, 0]);
  ball(hips, legs, [0, -.016, 0], [.166, .105, .100]);
  // Jumper: body, ribbed hem, Fair Isle chest band and a soft roll collar.
  profile(torso, jumper, TORSO, undefined, TORSO_SCALE, 24);
  profile(torso, rib, [[0, -.024], [.171, -.024], [.179, -.012], [.179, .020], [.171, .034], [0, .034]], undefined, TORSO_SCALE, 28, a => 1 + .006 * Math.cos(a * 40));
  const bandPoints = []; for (let i = 0; i <= 6; i++) { const y = lerp(.262, .352, i / 6); bandPoints.push([torsoRadius(y) * 1.012, y]); }
  add(torso, lathe(bandPoints, 40), band, undefined, TORSO_SCALE);
  ball(torso, skin, [0, .530, 0], [.057, .088, .054]);
  const head = bone(torso, 'head', [0, .730, 0]);
  add(head, ownGeo(headGeometry(style)), face);
  add(head, ownGeo(hairGeometry(style)), hair);
  for (const side of [-1, 1]) {
    ball(head, skin, [side * .137, -.007, -.003], [.016, .026, .020]);
    const ex = side * .048, rx = girl ? .0084 : .0078, ry = girl ? .0124 : .0114;
    eye(head, ex, 0, rx, ry, side);
    // Upper lash line hugging the top of the eye, flicking out at the corner.
    line(head, embroidery, [[ex - side * rx * 1.05, ry * .30, 0], [ex - side * rx * .35, ry * 1.02, 0], [ex + side * rx * .55, ry * 1.04, 0], [ex + side * rx * 1.20, ry * .55, 0], ...(girl ? [[ex + side * rx * 1.65, ry * .85, 0]] : [])], girl ? .00125 : .00105, true);
    // A whisper of lower lid.
    line(head, smile, [[ex + side * rx * .10, -ry * 1.10, 0], [ex + side * rx * .85, -ry * .78, 0]], .00045, true);
    if (girl) for (let k = 0; k < 3; k++) line(head, embroidery, [[ex + side * rx * (.45 + k * .32), ry * (1.00 - k * .14), 0], [ex + side * rx * (.62 + k * .42), ry * (1.42 - k * .10), 0]], .00055, true);
    // Tapered brows, thicker near the nose.
    line(head, embroidery, [[side * .030, .030, 0], [side * .040, .0345, 0], [side * .052, .0355, 0], [side * .065, .031, 0]], girl ? .00105 : .00155, true);
    if (!girl) for (const [fx, fy] of [[.058, -.024], [.066, -.028], [.062, -.033], [.071, -.022]]) {
      const x = side * fx; pebble(head, smile, [x, fy, faceFront(x, fy) + .0002], [.0011, .0011, .0004], false);
    }
  }
  // Nose underline, a soft smile with tucked corners, and a lower-lip hint.
  line(head, smile, [[-.0055, -.0315, 0], [0, -.0335, 0], [.0055, -.0315, 0]], .0006, true);
  line(head, smile, girl ? [[-.016, -.0465, 0], [-.008, -.0515, 0], [0, -.0528, 0], [.008, -.0515, 0], [.016, -.0465, 0]] : [[-.021, -.0455, 0], [-.011, -.0510, 0], [0, -.0528, 0], [.011, -.0510, 0], [.021, -.0455, 0]], girl ? .0012 : .00125, true);
  for (const s of [-1, 1]) line(head, smile, [[s * (girl ? .0155 : .020), -.0440, 0], [s * (girl ? .0185 : .0235), -.0475, 0]], .0005, true);
  if (girl) for (const s of [-1, 1]) lock(head, [[s * .66, .095], [s * .78, .040], [s * .86, -.030], [s * .88, -.110], [s * .80, -.165]], .13, .010);
  else for (const [a0, a1, y1, w] of [[-.36, -.20, .060, .10], [-.06, .10, .056, .10], [.24, .38, .062, .085]]) lock(head, [[a0, .120], [lerp(a0, a1, .55), .085], [a1, y1]], w, .006);
  if (girl) {
    // Satin bow clip above the parting.
    const ribbon = ownMat(new THREE.MeshStandardMaterial({ color: 0xa8333d, roughness: .42 }));
    const clip = bone(head, 'clip', [.096, .108, .062]); clip.rotation.set(-.35, .78, -.30);
    for (const s of [-1, 1]) { const loop = pebble(clip, ribbon, [s * .017, 0, 0], [.018, .012, .006], false); loop.rotation.z = s * .22; }
    pebble(clip, ribbon, [0, 0, .002], [.0065, .008, .0065], false);
  }

  // Wrapped, striped knit scarf: a band hugging the neck, a knot and two tails.
  const scarfRed = 0x9e3238, scarfCream = 0xeadcc0;
  const loopColor = t => (Math.abs(t - .5) < .06 ? scarfCream : scarfRed);
  add(torso, ownGeo(strip(40, 10, (t, u) => {
    const a = t * Math.PI * 2, phi = (u + 1) * Math.PI, R = .058 + .010 * (1 + Math.cos(a)) * .5;
    const out = .013 * Math.sign(Math.cos(phi)) * Math.abs(Math.cos(phi)) ** .6, up = .031 * Math.sign(Math.sin(phi)) * Math.abs(Math.sin(phi)) ** .6;
    const rr = R + .012 + out;
    return [Math.sin(a) * rr * 1.06, .544 - .012 * Math.cos(a) + up, Math.cos(a) * rr];
  }, loopColor)), scarfCloth);
  const knot = add(torso, ownGeo(paint(new THREE.SphereGeometry(1, 12, 9), scarfRed)), scarfCloth, [-.030, .512, .084], [.026, .022, .015]);
  knot.rotation.z = .3;
  const tails = [[-.040, -.060, .470, .300, .050, .004], [-.020, -.004, .472, .352, .046, .013]];
  for (const [x0, x1, y0, y1, w, lift] of tails) {
    const stripe = t => (t > .74 && t < .80) || (t > .84 && t < .88) ? scarfCream : scarfRed;
    add(torso, ownGeo(strip(16, 6, (t, u) => {
      const x = lerp(x0, x1, t) + u * w * .5, y = lerp(y0, y1, t);
      return [x, y, chestFront(x, y) + .006 + lift + .007 * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - .3 * t)];
    }, stripe)), scarfCloth);
    for (let k = 0; k < 5; k++) {
      const x = x1 + (k - 2) * w * .2, y = y1 - .002, z = chestFront(x, y) + .010 + lift;
      add(torso, ownGeo(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x, y, z), new THREE.Vector3(x + .001 * (k - 2), y - .016, z + .002)]), 3, .0017, 5, false), scarfRed)), scarfCloth);
    }
  }

  const rig = { style, hips, torso, head, eyeHeight: 1.66, height: 1.84, seatHeight: .42, seatedEyeHeight: 1.25, disposed: false };
  if (girl) {
    // Pleated tartan skirt hangs from the hips; it rotates with the thighs
    // when seated so it drapes over the lap instead of cutting through it.
    const skirt = bone(hips, 'skirt', [0, 0, 0]);
    const tartan = cloth(0xffffff, { map: ownTex(tartanTexture()), bumpScale: .0006 });
    const pleat = a => { const f = (a / (Math.PI * 2) * 16 % 1 + 1) % 1; return Math.abs(f - .5) * 2; };
    profile(skirt, tartan, [[.214, -.326], [.229, -.338], [.236, -.334], [.232, -.318], [.218, -.240], [.198, -.150], [.176, -.060], [.160, .012], [.150, .036]], undefined, [1.04, 1, .80], 48,
      (a, v) => 1 + .045 * (1 - smoothstep(v, .3, .92)) * (pleat(a) - .5));
    rig.skirt = skirt;
  }
  for (const [side, prefix] of [[-1, 'left'], [1, 'right']]) {
    const arm = bone(torso, `${prefix}Arm`, [side * .204, .420, 0]);
    profile(arm, jumper, [[0, -.299], [.042, -.299], [.049, -.274], [.054, -.150], [.063, -.010], [.056, .040], [.030, .062], [0, .066]], undefined, [1, 1, 1], 20);
    const forearm = bone(arm, `${prefix}Forearm`, [0, -.280, 0]);
    profile(forearm, jumper, [[0, -.259], [.035, -.259], [.043, -.240], [.050, -.115], [.050, .013], [.034, .035], [0, .040]], undefined, [1, 1, 1], 20);
    profile(forearm, rib, [[0, -.270], [.035, -.270], [.042, -.260], [.044, -.229], [.038, -.216], [0, -.216]], undefined, [1, 1, 1], 20, a => 1 + .02 * Math.cos(a * 16));
    // Mitten-like doll hand with a separate thumb.
    ball(forearm, skin, [0, -.300, .006], [.034, .052, .026]);
    const thumb = ball(forearm, skin, [-side * .028, -.286, .016], [.012, .023, .015]); thumb.rotation.z = -side * .35;
    const leg = bone(hips, `${prefix}Leg`, [side * .103, -.025, 0]);
    profile(leg, legs, girl ? [[0, -.437], [.044, -.432], [.055, -.399], [.064, -.200], [.076, -.020], [.068, .030], [0, .052]] : [[0, -.437], [.048, -.432], [.061, -.399], [.072, -.200], [.083, -.020], [.071, .030], [0, .052]], undefined, [1, 1, .95], 20);
    const shin = bone(leg, `${prefix}Shin`, [0, -.410, 0]);
    profile(shin, legs, girl ? [[0, -.399], [.038, -.399], [.045, -.378], [.050, -.230], [.055, -.015], [.040, .025], [0, .038]] : [[0, -.399], [.043, -.399], [.051, -.378], [.055, -.230], [.061, -.015], [.043, .025], [0, .038]], undefined, [1, 1, .95], 20);
    if (girl) profile(shin, socks, [[.044, -.405], [.049, -.388], [.050, -.352], [.056, -.346], [.059, -.330], [.054, -.322], [.047, -.326]], undefined, [1, 1, .95], 20,
      (a, v) => 1 + .045 * smoothstep(v, .55, .9) * Math.abs(Math.sin(a * 6)));
    else {
      profile(shin, legs, [[.052, -.358], [.062, -.352], [.064, -.336], [.060, -.326], [.054, -.330]], undefined, [1, 1, .95], 20);
      profile(forearm, suede, [[0, -.105], [.026, -.098], [.030, -.060], [.026, -.020], [0, -.012]], [0, 0, -.043], [1, 1, .30], 10);
    }
    const foot = bone(shin, `${prefix}Foot`, [0, -.385, 0]);
    ball(foot, sole, [0, -.096, .037], [.069, .014, .132]);
    if (girl) {
      // Round-toe strap shoes over tights.
      ball(foot, shoe, [0, -.068, .042], [.062, .036, .124]);
      line(foot, shoe, [[-.050, -.040, .060], [0, -.028, .072], [.050, -.040, .060]], .0055).castShadow = true;
      pebble(foot, shoe, [side * .046, -.040, .060], [.007, .007, .005]);
    } else {
      // Lace-up boots with a padded collar.
      ball(foot, shoe, [0, -.064, .040], [.067, .042, .128]);
      profile(foot, shoe, [[.052, -.080], [.058, -.040], [.057, .010], [.060, .022], [.050, .030], [.040, .022]], [0, 0, -.004], [1, 1, .95], 20);
      for (let j = 0; j < 4; j++) line(foot, lace, [[-.024, -.030 + j * .012 - (j ? 0 : .004), .040 + j * .010 - j * j * .004], [0, -.026 + j * .012, .046 + j * .008 - j * j * .004], [.024, -.030 + j * .012 - (j ? 0 : .004), .040 + j * .010 - j * j * .004]], .0018);
    }
    Object.assign(rig, { [`${prefix}Arm`]: arm, [`${prefix}Forearm`]: forearm, [`${prefix}Leg`]: leg, [`${prefix}Shin`]: shin, [`${prefix}Foot`]: foot });
  }
  root.userData.rig = rig; root.userData.avatarStyle = style;

  // Merge only static parts on each joint, keeping every articulated Group.
  const nodes = []; root.traverse(o => { if (o.isGroup) nodes.push(o); });
  for (const parent of nodes) {
    const buckets = new Map();
    for (const child of [...parent.children]) if (child.isMesh) {
      child.updateMatrix();
      const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone(); g.applyMatrix4(child.matrix);
      const key = `${child.material.uuid}:${child.castShadow}`;
      if (!buckets.has(key)) buckets.set(key, { material: child.material, cast: child.castShadow, geometries: [] });
      buckets.get(key).geometries.push(g); child.removeFromParent();
    }
    for (const { material, cast, geometries } of buckets.values()) {
      const combined = mergeGeometries(geometries, false);
      if (!combined) throw new Error('Co-op avatar geometry attributes do not match.');
      add(parent, ownGeo(combined), material, undefined, undefined, cast); geometries.forEach(g => g.dispose());
    }
  }
  // The girl's bow clip is a fixed accessory: fold it into the head.
  for (const clip of nodes.filter(n => n.name === 'clip')) {
    clip.updateMatrix();
    for (const child of [...clip.children]) { child.geometry.applyMatrix4(clip.matrix); clip.parent.add(child); }
    clip.removeFromParent();
  }
  const used = new Set(); root.traverse(o => { if (o.isMesh) used.add(o.geometry); });
  for (const geometry of resources.geometries) if (!used.has(geometry)) { geometry.dispose(); resources.geometries.delete(geometry); }
  animateCoopAvatar(root, { time: 0 }); root.updateMatrixWorld(true); return root;
}

/** time is seconds; speed is metres/second. Set seated/wave each update. */
export function animateCoopAvatar(root, { time = 0, speed = 0, seated = false, wave = false } = {}) {
  const rig = root?.userData?.rig; if (!rig || rig.disposed) return;
  const t = Number.isFinite(time) ? time : 0, velocity = Number.isFinite(speed) ? Math.abs(speed) : 0;
  const amount = seated ? 0 : clamp(velocity / 2.4, 0, 1), phase = t * (5 + Math.min(velocity, 4) * 1.8);
  const stride = Math.sin(phase) * amount;
  rig.hips.position.y = seated ? .520 : .930 + (1 - Math.cos(phase * 2)) * .005 * amount;
  rig.hips.rotation.y = Math.sin(phase) * .035 * amount;
  rig.torso.scale.y = 1 + Math.sin(t * 1.7) * .002;
  rig.torso.rotation.set(seated ? -.035 : 0, -rig.hips.rotation.y * .45, Math.sin(phase) * .012 * amount);
  rig.head.rotation.set(Math.sin(t * .8) * .012, Math.sin(t * .37) * .025, Math.sin(t * .52) * .008);
  for (const [side, prefix] of [[-1, 'left'], [1, 'right']]) {
    const swing = stride * side;
    rig[`${prefix}Leg`].rotation.set(seated ? -Math.PI / 2 : swing * .47, 0, 0);
    rig[`${prefix}Shin`].rotation.set(seated ? Math.PI / 2 : Math.max(0, -swing) * .58, 0, 0);
    rig[`${prefix}Foot`].rotation.set(-rig[`${prefix}Leg`].rotation.x - rig[`${prefix}Shin`].rotation.x, 0, 0);
    rig[`${prefix}Arm`].rotation.set(seated ? -.40 : -swing * .40, 0, side * .085);
    rig[`${prefix}Forearm`].rotation.set(seated ? -.70 : -.06 - Math.max(0, swing) * .16, 0, 0);
  }
  if (rig.skirt) {
    // Seated: tip the skirt forward over the thighs and shorten its fall.
    rig.skirt.rotation.set(seated ? -1.52 : Math.sin(phase * 2) * .025 * amount, 0, Math.sin(phase) * .02 * amount);
    rig.skirt.scale.set(1, seated ? .9 : 1, 1);
  }
  if (wave) {
    rig.rightArm.rotation.set(-.10, 0, 2.0);
    rig.rightForearm.rotation.set(.10, 0, .95 + Math.sin(t * 7) * .20);
  }
}

/** Dispose factory-owned resources once; never traverse/dispose external assets. */
export function disposeCoopAvatar(root) {
  const resources = ownedResources.get(root); if (!resources || resources.disposed) return;
  resources.disposed = true;
  for (const geometry of resources.geometries) geometry.dispose();
  for (const material of resources.materials) material.dispose();
  for (const texture of resources.textures) texture.dispose();
  if (root.userData.rig) root.userData.rig.disposed = true;
  ownedResources.delete(root); root.removeFromParent();
}
