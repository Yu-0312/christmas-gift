// The original gift designs from the first ZIP: a stitched teddy bear, a lop
// bunny and a round snowy-owl plush. v1.6 rebuilds them as continuous sculpted
// cloth (the same implicit-surface kit as plush.js) instead of stacked spheres:
// eyes, noses, paw pads and stitching are projected onto the real surface, the
// fur is a combed pile that stops at every sewn patch, and the scarf / bow is
// fitted to the neck of each toy.
import * as THREE from 'three';
import { plushKit } from './plush.js';

const { sculpt, front, fabric, knittedFabric, smoothMin, ellipsoid, superEllipsoid, mesh, group, stitchLine, softClothPatch, addShortPile, batch, materialCache } = plushKit;
const { clamp, smoothstep, lerp } = THREE.MathUtils;

// ---------- small SDF helpers ----------
function capsule(x, y, z, a, b, ra, rb) {
  const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - lerp(ra, rb, h);
}
const dimple = (x, y, z, cx, cy, rx, ry, depth, zFrom = .04, zTo = .08) =>
  depth * Math.exp(-(((Math.abs(x) - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)) * smoothstep(z, zFrom, zTo);
const inOval = (p, cx, cy, rx, ry) => ((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 < 1;

// ---------- sewn-in features ----------
function glassEye(parent, surface, x, y, radius, { pupil = 0x0b0706, iris = 0x2b1a10, rim = null, pupilR = .56, rimR = .84, height = .0055 } = {}) {
  // A shallow domed safety eye seated in a sculpted socket: one continuous cap
  // with a ringed iris, instead of a black ball floating in the pile.
  const rings = 14, segments = 40, pos = [], uv = [], col = [], idx = [];
  const cPupil = new THREE.Color(pupil), cIris = new THREE.Color(iris), cRim = rim === null ? null : new THREE.Color(rim), c = new THREE.Color();
  const dome = (px, py) => {
    const r2 = ((px - x) / radius) ** 2 + ((py - y) / radius) ** 2;
    return surface(px, py) + .0006 + height * Math.sqrt(Math.max(0, 1 - r2));
  };
  for (let ring = 0; ring <= rings; ring++) for (let i = 0; i < segments; i++) {
    const r = ring / rings, a = i / segments * Math.PI * 2, px = x + Math.cos(a) * r * radius, py = y + Math.sin(a) * r * radius;
    pos.push(px, py, dome(px, py)); uv.push(.5 + Math.cos(a) * r * .5, .5 + Math.sin(a) * r * .5);
    c.copy(cPupil).lerp(cIris, smoothstep(r, pupilR - .05, pupilR + .05));
    if (cRim) c.lerp(cRim, smoothstep(r, rimR - .03, rimR + .03));
    else c.multiplyScalar(1 - .35 * smoothstep(r, .86, 1));
    col.push(c.r, c.g, c.b);
  }
  for (let ring = 0; ring < rings; ring++) for (let i = 0; i < segments; i++) {
    const a = ring * segments + i, b = ring * segments + (i + 1) % segments, cc = a + segments, d = b + segments;
    if (ring > 0) idx.push(a, cc, b); idx.push(b, cc, d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const key = 'legacy-glass-eye-v6';
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .2, metalness: 0, clearcoat: 1, clearcoatRoughness: .07, specularIntensity: .55 }));
  mesh(parent, g, materialCache.get(key)).castShadow = false;
  // Two soft catchlights keep the eyes alive in the dim cabin.
  const glintKey = 'legacy-eye-glint';
  if (!materialCache.has(glintKey)) materialCache.set(glintKey, new THREE.MeshBasicMaterial({ color: 0xfffaf0, transparent: true, opacity: .82, depthWrite: false }));
  for (const [ox, oy, rr, op] of [[-.30, .34, .19, 1], [.30, -.30, .08, .55]]) {
    const glint = new THREE.CircleGeometry(1, 20), gp = glint.attributes.position;
    for (let i = 0; i < gp.count; i++) { const px = x + ox * radius + gp.getX(i) * rr * radius, py = y + oy * radius + gp.getY(i) * rr * radius * 1.1; gp.setXYZ(i, px, py, dome(px, py) + .00025); }
    glint.computeVertexNormals();
    const k = `${glintKey}:${op}`;
    if (!materialCache.has(k)) { const m = materialCache.get(glintKey).clone(); m.opacity = .82 * op; materialCache.set(k, m); }
    mesh(parent, glint, materialCache.get(k)).castShadow = false;
  }
}
function sewnNose(parent, faceSdf, key, x, y, rx, ry, rz, color, taper = .38, gloss = false) {
  // A small stuffed satin nose, slightly sunk into the face so no gap shows.
  const z0 = front(faceSdf, x, y) - rz * .35;
  const sdf = (px, py, pz) => {
    const t = clamp((py - y + ry) / (2 * ry), 0, 1);
    return superEllipsoid(px - x, py - y, pz - z0, rx * (1 - taper + taper * t), ry, rz, 2.2);
  };
  const material = gloss ? satin(color, .45) : fabric(color, true);
  const m = mesh(parent, sculpt(key, sdf, [x, y, z0], Math.max(rx, ry, rz) * 2.8, 40), material); m.castShadow = false;
  return m;
}
function satin(color, roughness = .36) {
  const key = `legacy-satin:${color}:${roughness}`;
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshPhysicalMaterial({
    color, roughness, metalness: 0, sheen: .85, sheenRoughness: .45, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), .55), clearcoat: .18, clearcoatRoughness: .5,
  }));
  return materialCache.get(key);
}

// ---------- accessories fitted to the neck ----------
function neckRing(sdf, y, gap = .003, steps = 56) {
  // Ray-march inward at the neck height to find the stuffed silhouette.
  const ring = [];
  for (let i = 0; i < steps; i++) {
    const a = i / steps * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    let r = .22;
    while (r > .01 && sdf(dx * r, y, dz * r) > 0) r -= .002;
    let lo = r, hi = r + .002;
    for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (sdf(dx * m, y, dz * m) > 0) hi = m; else lo = m; }
    ring.push({ a, r: hi + gap, dx, dz });
  }
  return ring;
}
function scarf(parent, sdf, bodySdf, y, color, side = 1) {
  const material = knittedFabric(color), ring = neckRing(sdf, y), H = .021, T = .015, M = 16, idx = [], pos = [], uv = [];
  const N = ring.length;
  for (let i = 0; i <= N; i++) {
    const p = ring[i % N], wob = 1 + .06 * Math.sin(p.a * 3 + .7);
    for (let j = 0; j <= M; j++) {
      const phi = j / M * Math.PI * 2, out = T * .5 * (1 + Math.cos(phi)) * wob, rr = p.r + out;
      pos.push(p.dx * rr, y + H * Math.sin(phi) * (1 - .12 * Math.cos(phi)), p.dz * rr); uv.push(i / N * 18, j / M * 2.5);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  mesh(parent, g, material);
  // A pillowy tail lies on the chest and follows the stuffing beneath it.
  const rows = 18, cols = 10, tp = [], tu = [], ti = [], x0 = side * .028, len = .085, w = .021;
  const tailX = t => x0 + side * .016 * t, tailY = t => y - .012 - len * t;
  for (let r = 0; r <= rows; r++) for (let cI = 0; cI <= cols; cI++) {
    const t = r / rows, u = cI / cols * 2 - 1, x = tailX(t) + u * w, yy = tailY(t);
    const z = front(bodySdf, x, yy) + .0022 + .0075 * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - .25 * t);
    tp.push(x, yy, z); tu.push(cI / cols * 2.5, t * 7);
  }
  for (let r = 0; r < rows; r++) for (let cI = 0; cI < cols; cI++) { const a = r * (cols + 1) + cI, b = a + cols + 1; ti.push(a, b, a + 1, a + 1, b, b + 1); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2)); tg.setIndex(ti); tg.computeVertexNormals();
  mesh(parent, tg, material);
  const fringe = new THREE.CylinderGeometry(.0017, .0012, .014, 6);
  for (let k = 0; k < 5; k++) {
    const x = tailX(1) + (k - 2) * w * .42, yy = tailY(1) - .006, z = front(bodySdf, x, yy) + .0035;
    mesh(parent, fringe, material, [x, yy, z], [.12, 0, (k - 2) * .07]).castShadow = false;
  }
  const tail = { x0: tailX(0), x1: tailX(1), y0: tailY(0) + .004, y1: tailY(1) - .016, w: w + .004 };
  return {
    // Pile is hidden under the knit; skip it so no fibres poke through.
    hides: p => (Math.abs(p.y - y) < H + .006) || (p.z > .03 && p.y < tail.y0 && p.y > tail.y1 && Math.abs(p.x - lerp(tail.x0, tail.x1, (tail.y0 - p.y) / (tail.y0 - tail.y1))) < tail.w),
  };
}
function bow(parent, sdf, y, color) {
  const ring = neckRing(sdf, y), zf = ring[0].r + .004;
  const bowSdf = (x, yy, z) => {
    const ax = Math.abs(x), pinch = .35 + .65 * smoothstep(ax, .004, .026);
    let d = ellipsoid(ax - .027, yy - .002 * Math.sign(x), z, .028, .019 * pinch + .002, .010);
    d = smoothMin(d, ellipsoid(x, yy, z - .003, .010, .012, .010), .006); // knot
    for (const s of [-1, 1]) d = smoothMin(d, capsule(x, yy, z * 2.6, [s * .004, -.006, .005], [s * .017, -.030, .010], .0075, .0085) / 1.6, .004);
    return d;
  };
  const m = mesh(parent, sculpt('legacy-satin-bow-v7', bowSdf, [0, -.01, 0], .1, 56), satin(color), [0, y, zf], [-.18, 0, 0]);
  m.castShadow = true;
  return { hides: p => p.z > zf - .03 && Math.abs(p.x) < .06 && p.y > y - .045 && p.y < y + .025 };
}
function accessory(parent, v, sdf, bodySdf, y) {
  if (v.acc === 'scarf') return scarf(parent, sdf, bodySdf, y, v.accCol ?? 0x9c2420, v.scarfSide ?? 1);
  if (v.acc === 'bow') return bow(parent, sdf, y, v.accCol ?? 0xd9566e);
  return { hides: () => false };
}

// ---------- the three toys ----------
function teddy(g, toy, v) {
  const furColor = v.fur ?? 0x8a5a36, lightColor = v.light ?? 0xd9b48a;
  const fur = fabric(furColor), muzzleCloth = fabric(lightColor), thread = fabric(0x2a1912, true);
  const edge = new THREE.Color(lightColor).multiplyScalar(.86).getHex();
  const HY = .352;
  const earSdf = (x, y, z, s) => {
    // Cupped ears sit fully outside the face silhouette, so their felt
    // lining is projected onto the ear and never onto the forehead.
    const ex = x - s * .094, ey = y - .092, c = Math.cos(-s * .40), sn = Math.sin(-s * .40);
    const rx = ex * c + ey * sn, ry = -ex * sn + ey * c;
    const e = ellipsoid(rx, ry, z + .008, .042, .038, .020);
    return Math.max(e, -ellipsoid(rx, ry - .003, z - .015, .027, .023, .011));
  };
  const headSdf = (x, y, z) => {
    let d = superEllipsoid(x, y, z, .121, .108, .106, 2.25);
    for (const s of [-1, 1]) d = smoothMin(d, earSdf(x, y, z, s), .013);
    return d + dimple(x, y, z, .043, .024, .015, .015, .0034, .05, .09);
  };
  const muzzleSdf = (x, y, z) => ellipsoid(x, y + .036, z - .066, .058, .043, .050);
  const faceSdf = (x, y, z) => Math.min(headSdf(x, y, z), muzzleSdf(x, y, z));
  const torsoSdf = (x, y, z) => smoothMin(ellipsoid(x, y - .150, z, .123, .138, .108), ellipsoid(x, y - .094, z - .008, .117, .088, .106), .04);
  const bodySdf = (x, y, z) => {
    let d = torsoSdf(x, y, z);
    for (const s of [-1, 1]) {
      d = smoothMin(d, capsule(x, y, z, [s * .092, .228, .004], [s * .146, .124, .060], .034, .039), .02);
      d = smoothMin(d, capsule(x, y, z, [s * .060, .070, .010], [s * .080, .052, .096], .048, .045), .022);
      d = smoothMin(d, ellipsoid(x - s * .082, y - .052, z - .110, .046, .049, .030), .02);
    }
    return d;
  };
  const head = group(g, [0, HY, 0]); toy.head = head;
  const headMesh = mesh(head, sculpt('legacy-teddy-head-v7', headSdf, [0, .02, 0], .30, 84), fur);
  const muzzle = mesh(head, sculpt('legacy-teddy-muzzle-v6', muzzleSdf, [0, -.036, .066], .14, 48), muzzleCloth);
  const body = mesh(g, sculpt('legacy-teddy-body-v7', bodySdf, [0, .15, .02], .40, 92), fur);
  // Cupped ears, foot soles, paw pads and tummy are sewn-in felt.
  for (const s of [-1, 1]) {
    softClothPatch(head, null, lightColor, edge, s * .095, .089, .018, .015, (px, py, lift) => [px, py, front((x, y, z) => earSdf(x, y, z, s), px, py) + lift]);
    softClothPatch(g, bodySdf, lightColor, edge, s * .082, .052, .029, .033);
    softClothPatch(g, bodySdf, lightColor, edge, s * .146, .120, .016, .019);
    glassEye(head, (x, y) => front(headSdf, x, y), s * .043, .024, .0135);
  }
  softClothPatch(g, bodySdf, lightColor, edge, 0, .160, .056, .062);
  sewnNose(head, faceSdf, 'legacy-teddy-nose-v6', 0, -.010, .0135, .0095, .0078, 0x2a1912, .40, true);
  stitchLine(head, faceSdf, thread, [[0, -.019], [0, -.029], [0, -.037]], .0024, .0009);
  for (const s of [-1, 1]) stitchLine(head, faceSdf, thread, [[0, -.037], [s * .008, -.045], [s * .018, -.045], [s * .025, -.038]], .0024, .0009);
  const acc = accessory(g, v, (x, y, z) => Math.min(torsoSdf(x, y, z), headSdf(x, y - HY, z)), bodySdf, .266);
  headMesh.userData.pileLength = 2.3; headMesh.userData.pileDensity = 1.5;
  headMesh.userData.pileMask = p => (p.z > .06 && (inOval({ x: Math.abs(p.x), y: p.y }, .043, .024, .019, .019) || (Math.abs(p.x) < .03 && p.y < .006 && p.y > -.05))) || (p.z > -.005 && Math.hypot(Math.abs(p.x) - .095, p.y - .089) < .021) || acc.hides({ x: p.x, y: p.y + HY, z: p.z });
  muzzle.userData.pileLength = .7; muzzle.userData.pileDensity = .8;
  muzzle.userData.pileMask = p => p.z > .06 && Math.abs(p.x) < .03 && p.y < .004 && p.y > -.05;
  body.userData.pileLength = 2.3; body.userData.pileDensity = 1.5;
  body.userData.pileMask = p => (p.z > .06 && inOval(p, 0, .160, .062, .068)) || (p.z > .09 && inOval({ x: Math.abs(p.x), y: p.y }, .082, .052, .034, .038)) || (p.z > .05 && inOval({ x: Math.abs(p.x), y: p.y }, .146, .120, .021, .024)) || acc.hides(p);
}

function lopBunny(g, toy, v) {
  const furColor = v.fur ?? 0xf4efe8, innerColor = v.inner ?? 0xf3b8bf;
  const fur = fabric(furColor), thread = fabric(0x93585a, true);
  const furEdge = new THREE.Color(furColor).lerp(new THREE.Color(innerColor), .25).getHex();
  const HY = .328;
  const headSdf = (x, y, z) => {
    let d = ellipsoid(x, y, z, .111, .099, .101);
    for (const s of [-1, 1]) d = smoothMin(d, ellipsoid(x - s * .039, y + .037, z - .060, .046, .037, .042), .03);
    d = smoothMin(d, ellipsoid(x, y + .018, z - .078, .024, .020, .026), .02);
    return d + dimple(x, y, z, .046, .012, .013, .013, .003, .05, .09);
  };
  const torsoSdf = (x, y, z) => smoothMin(ellipsoid(x, y - .138, z, .113, .128, .102), ellipsoid(x, y - .084, z - .010, .110, .080, .100), .04);
  const bodySdf = (x, y, z) => {
    let d = torsoSdf(x, y, z);
    for (const s of [-1, 1]) {
      d = smoothMin(d, capsule(x, y, z, [s * .080, .208, .020], [s * .102, .132, .082], .028, .032), .018);
      d = smoothMin(d, capsule(x, y, z, [s * .056, .062, .020], [s * .068, .036, .090], .040, .036), .02);
      d = smoothMin(d, ellipsoid(x - s * .070, y - .031, z - .112, .037, .030, .050), .018);
    }
    return d;
  };
  const earSdf = (x, y, z) => {
    const t = clamp(-y / .19, 0, 1), w = .030 + .014 * Math.sin(t * Math.PI * .8);
    let d = ellipsoid(x, y + .095, z - .004 * Math.sin(t * Math.PI), w, .098, .016);
    d = smoothMin(d, ellipsoid(x, y + .008, z, .030, .026, .021), .02);
    return Math.max(d, -ellipsoid(x, y + .100, z - .016, w * .62, .072, .009));
  };
  const head = group(g, [0, HY, 0]); toy.head = head;
  const headMesh = mesh(head, sculpt('legacy-lop-head-v6', headSdf, [0, -.01, .01], .27, 80), fur);
  const body = mesh(g, sculpt('legacy-lop-body-v6', bodySdf, [0, .14, .025], .34, 88), fur);
  const earGeometry = sculpt('legacy-lop-ear-v6', earSdf, [0, -.09, 0], .22, 64);
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = group(head, [s * .090, .060, -.010]); ear.rotation.set(-.16, s * .30, s * .30);
    const e = mesh(ear, earGeometry, fur); ears.push(e);
    softClothPatch(ear, earSdf, innerColor, furEdge, 0, -.100, .019, .066);
    e.userData.pileLength = 1.6; e.userData.pileDensity = 1.4;
    e.userData.pileMask = p => p.z > .0 && inOval({ x: p.x, y: p.y }, 0, -.100, .022, .070);
    softClothPatch(g, bodySdf, innerColor, furEdge, s * .070, .031, .021, .019);
    glassEye(head, (x, y) => front(headSdf, x, y), s * .046, .012, .0118, { iris: 0x34201a });
    // Blushed cheeks fade into the white pile rather than sitting as discs.
    softClothPatch(head, headSdf, 0xf4b7bd, furColor, s * .060, -.024, .017, .011);
  }
  sewnNose(head, headSdf, 'legacy-lop-nose-v6', 0, -.017, .0105, .0072, .0062, 0xe58591, .45, true);
  stitchLine(head, headSdf, thread, [[0, -.025], [0, -.033]], .0018, .0008);
  for (const s of [-1, 1]) stitchLine(head, headSdf, thread, [[0, -.033], [s * .006, -.039], [s * .013, -.036]], .0018, .0008);
  const tail = mesh(g, new THREE.SphereGeometry(1, 32, 22), fur, [0, .095, -.098], [0, 0, 0], [.036, .034, .030]);
  tail.userData.pileLength = 3.2; tail.userData.pileDensity = 4;
  const acc = accessory(g, v, (x, y, z) => Math.min(torsoSdf(x, y, z), headSdf(x, y - HY, z)), bodySdf, .246);
  headMesh.userData.pileLength = 1.7; headMesh.userData.pileDensity = 1.5;
  headMesh.userData.pileMask = p => (p.z > .06 && (inOval({ x: Math.abs(p.x), y: p.y }, .046, .012, .016, .016) || (Math.abs(p.x) < .018 && p.y < -.008 && p.y > -.042) || inOval({ x: Math.abs(p.x), y: p.y }, .060, -.024, .019, .013))) || acc.hides({ x: p.x, y: p.y + HY, z: p.z });
  body.userData.pileLength = 1.7; body.userData.pileDensity = 1.5;
  body.userData.pileMask = p => (p.z > .1 && inOval({ x: Math.abs(p.x), y: p.y }, .070, .031, .025, .023)) || acc.hides(p);
}

function roundOwl(g, toy) {
  const white = fabric(0xf4f1ec), mark = fabric(0x615f57, true), HY = .330;
  const faceR = (x, y) => Math.hypot(x / .116, (y + .006) / .094);
  const headSdf = (x, y, z) => {
    let d = superEllipsoid(x, y, z, .150, .121, .132, 2.3);
    const r = faceR(x, y), w = smoothstep(z, .05, .10);
    d += (.0055 * (1 - smoothstep(r, .55, 1.02)) - .0032 * Math.exp(-(((r - 1.0) / .16) ** 2))) * w;
    return d + dimple(x, y, z, .052, .0, .022, .022, .0042, .06, .10);
  };
  const bodySdf = (x, y, z) => {
    let d = ellipsoid(x, y - .150, z, .145, .138, .128);
    d = smoothMin(d, ellipsoid(x, y - .128, z - .052, .100, .104, .084), .04);
    for (const s of [-1, 1]) d = smoothMin(d, ellipsoid(x - s * .046, y - .034, z - .060, .026, .024, .030), .02);
    return d;
  };
  const wingSdf = (x, y, z) => {
    let d = ellipsoid(x, y + .045, z, .030, .086, .052);
    for (let i = 0; i < 3; i++) d = smoothMin(d, ellipsoid(x, y + .100 + i * .010, z - .018 + i * .016, .020, .036 - i * .004, .020), .012);
    return d;
  };
  const head = group(g, [0, HY, 0]); toy.head = head;
  const headMesh = mesh(head, sculpt('legacy-owl-head-v6', headSdf, [0, 0, 0], .34, 88), white);
  const body = mesh(g, sculpt('legacy-owl-body-v6', bodySdf, [0, .15, .01], .34, 84), white);
  const wingGeometry = sculpt('legacy-owl-wing-v6', wingSdf, [0, -.07, 0], .22, 56), wingSpots = [];
  for (const s of [-1, 1]) {
    const w = group(g, [s * .128, .212, -.006]); w.rotation.set(-.05, -s * .32, s * .42);
    const wing = mesh(w, wingGeometry, white); wing.userData.pileLength = 1.6;
    // Chevron markings follow the outer face of each wing.
    const wingFront = (x, y) => front(wingSdf, x, y);
    for (let k = 0; k < 4; k++) {
      const yy = -.030 - k * .026, xx = (k % 2 ? .006 : -.006);
      softClothPatch(w, wingSdf, 0x67655c, 0xb8b5ac, xx, yy, .0085, .0042, (px, py, lift) => [px, py, wingFront(px, py) + lift]);
      wingSpots.push([xx, yy]);
    }
    wing.userData.pileMask = p => p.z > .02 && wingSpots.some(([x, y]) => inOval(p, x, y, .011, .007));
    glassEye(head, (x, y) => front(headSdf, x, y), s * .052, .0, .035, { pupil: 0x0a0807, iris: 0x3d2715, rim: 0xb7b0a3, pupilR: .44, rimR: .80, height: .0068 });
  }
  // Crown and chest flecks: embroidered chevrons, never floating dots.
  const crown = [];
  crown.push([-.006, .109], [.021, .104], [-.031, .099], [.044, .093], [.004, .093], [-.052, .086], [-.018, .084], [.026, .082], [.060, .076], [-.067, .071]);
  for (const [x, y] of crown) softClothPatch(head, headSdf, 0x6a685f, 0xd2cfc6, x, y, .0058 + .0012 * Math.abs(Math.sin(x * 140)), .0028);
  const chest = [];
  for (let k = 0; k < 7; k++) chest.push([(k - 3) * .026, .090 + (k % 2) * .020]);
  for (const [x, y] of chest) softClothPatch(g, bodySdf, 0x67655c, 0xc9c6bd, x, y, .0068, .0034);
  // A short closed beak, partly tucked into the facial disc.
  const bz = front(headSdf, 0, -.026);
  const beakSdf = (x, y, z) => { const t = clamp((-.008 - y) / .036, 0, 1); return superEllipsoid(x, y + .026, z - (bz - .001 + .004 * Math.sin(t * Math.PI)), .010 * (1 - .55 * t), .018, .0075, 1.9); };
  mesh(head, sculpt('legacy-owl-beak-v6', beakSdf, [0, -.026, bz], .06, 36), satin(0x55534c, .55)).castShadow = false;
  const toes = new THREE.CapsuleGeometry(.0058, .014, 4, 10), feet = satin(0x3a332c, .6);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = s * .046 + (k - 1) * .0125, z = front(bodySdf, x, .012) + .003;
    mesh(g, toes, feet, [x, .010, z], [Math.PI / 2 - .25, 0, (k - 1) * .25]);
  }
  headMesh.userData.pileLength = 2.4; headMesh.userData.pileDensity = 1.5;
  headMesh.userData.pileMask = p => (p.z > .05 && faceR(p.x, p.y) < .98) || crown.some(([x, y]) => p.z > .05 && inOval(p, x, y, .011, .007));
  body.userData.pileLength = 2.6; body.userData.pileDensity = 1.5;
  body.userData.pileMask = p => (p.z > .05 && chest.some(([x, y]) => inOval(p, x, y, .010, .007))) || (p.y < .03 && p.z > .05);
}

export function createLegacyPlush(kind, toy, v = {}) {
  const g = new THREE.Group();
  if (kind === 'bear') teddy(g, toy, v);
  else if (kind === 'bunny') lopBunny(g, toy, v);
  else roundOwl(g, toy);
  const head = toy.head;
  addShortPile(g); batch(head); batch(g, head);
  g.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
  g.updateMatrixWorld(true); const floor = new THREE.Box3().setFromObject(g).min.y;
  for (const child of g.children) { child.position.y -= floor; child.updateMatrix(); }
  g.name = `original-${kind}`;
  return g;
}
