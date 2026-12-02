// Original gift designs recovered from the user's first ZIP, retained on request.
// The five-round refined Miffy / Rilakkuma / owl live separately in plush.js.
import * as THREE from 'three';
import { Batcher } from './batch.js';
import { rnd, rr, rbox, mesh, knitTexture, canvasTex } from './util.js';

const furCache = new Map();
const ellipseFront = (x, y, center, radii) => center[2] + radii[2] * Math.sqrt(Math.max(0, 1 - ((x - center[0]) / radii[0]) ** 2 - ((y - center[1]) / radii[1]) ** 2));
function clothOval(parent, material, surface, cx, cy, rx, ry, lift = .00055, loft = .0009) {
  // A sewn patch follows every interior point of the stuffing. A flattened
  // sphere at a fixed depth leaves its outer edge hovering above a round paw.
  const segments = 32, rings = 8, positions = [cx, cy, surface(cx, cy) + lift + loft], uv = [.5, .5], indices = [];
  for (let ring = 1; ring <= rings; ring++) for (let col = 0; col < segments; col++) {
    const r = ring / rings, a = col / segments * Math.PI * 2, x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
    positions.push(x, y, surface(x, y) + lift + loft * (1 - r * r)); uv.push(.5 + Math.cos(a) * r * .5, .5 + Math.sin(a) * r * .5);
  }
  for (let col = 0; col < segments; col++) indices.push(0, 1 + col, 1 + (col + 1) % segments);
  for (let ring = 1; ring < rings; ring++) for (let col = 0; col < segments; col++) {
    const a = 1 + (ring - 1) * segments + col, b = 1 + (ring - 1) * segments + (col + 1) % segments, c = a + segments, d = b + segments;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
  const patch = mesh(geometry, material, 0, 0, 0, parent, { cast: false, recv: false }); patch.userData.embroidery = true; return patch;
}
function furLayerMaterial(color, layer, layers, len, den) {
  const key = `${color}-${layer}-${layers}-${len}-${den}`;
  if (furCache.has(key)) return furCache.get(key);
  const t = (layer + 1) / layers;
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uL = { value: t }; sh.uniforms.uLen = { value: len }; sh.uniforms.uDen = { value: den };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uL; uniform float uLen; varying vec3 vFP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position; transformed += normalize(objectNormal) * uLen * uL;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uL; uniform float uDen; varying vec3 vFP;\nfloat fh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec3 fc = floor(vFP * uDen); vec3 ff = fract(vFP * uDen) - 0.5; float hh = fh(fc);\n if (hh < uL * 0.9 || length(ff) > 0.55 * (1.0 - uL * 0.6)) discard;\n vec4 diffuseColor = vec4( diffuse * (0.6 + 0.4 * uL), opacity );');
  };
  m.customProgramCacheKey = () => 'plush-fur';
  furCache.set(key, m);
  return m;
}
function furGeometry(source, displacement) {
  if (!source.userData.furCutout) return source.geometry;
  // Clip only the fur shells above a sewn foot patch. Test after the exact
  // shell displacement, so fibres from its sides cannot lean over the centre.
  source.updateMatrix();
  const geometry = source.geometry, p = geometry.attributes.position, n = geometry.attributes.normal, uv = geometry.attributes.uv;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(source.matrix), positions = [], normals = [], uvs = [];
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const covered = vertex => {
    point.copy(vertex.p).applyMatrix4(source.matrix);
    normal.copy(vertex.n).applyMatrix3(normalMatrix).normalize();
    return source.userData.furCutout(point.addScaledVector(normal, displacement));
  };
  const middle = (a, b) => ({ p: a.p.clone().add(b.p).multiplyScalar(.5), n: a.n.clone().add(b.n).normalize(), uv: a.uv.clone().add(b.uv).multiplyScalar(.5) });
  const emit = (a, b, c, depth) => {
    const flags = [a, b, c].map(covered), center = { p: a.p.clone().add(b.p).add(c.p).multiplyScalar(1 / 3), n: a.n.clone().add(b.n).add(c.n).normalize(), uv: a.uv };
    if (flags.every(Boolean)) return;
    if ((flags.some(Boolean) || covered(center)) && depth < 2) {
      const ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
      emit(a, ab, ca, depth + 1); emit(ab, b, bc, depth + 1); emit(ca, bc, c, depth + 1); emit(ab, bc, ca, depth + 1); return;
    }
    if (covered(center)) return;
    for (const v of [a, b, c]) { positions.push(...v.p.toArray()); normals.push(...v.n.toArray()); uvs.push(...v.uv.toArray()); }
  };
  for (let i = 0; i < (geometry.index?.count ?? p.count); i += 3) {
    const vertices = [0, 1, 2].map(offset => {
      const j = geometry.index ? geometry.index.getX(i + offset) : i + offset;
      return { p: new THREE.Vector3().fromBufferAttribute(p, j), n: new THREE.Vector3().fromBufferAttribute(n, j), uv: new THREE.Vector2().fromBufferAttribute(uv, j) };
    });
    emit(...vertices, 0);
  }
  const clipped = new THREE.BufferGeometry(); clipped.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  clipped.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); clipped.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); return clipped;
}
function addFur(root, { layers = 6, len = 0.009, den = 260 } = {}) {
  const targets = [];
  root.traverse((o) => { if (o.isMesh && o.material && o.material.userData && o.material.userData.fur) targets.push(o); });
  for (const o of targets) {
    const col = o.material.userData.furColor;
    for (let i = 0; i < layers; i++) {
      const s = new THREE.Mesh(furGeometry(o, len * (i + 1) / layers), furLayerMaterial(col, i, layers, len, den));
      s.position.copy(o.position); s.quaternion.copy(o.quaternion); s.scale.copy(o.scale);
      s.castShadow = false; s.receiveShadow = false; s.renderOrder = 1; s.userData.furShell = true;
      o.parent.add(s);
    }
  }
}

export function createLegacyPlush(kind, toy, v = {}) {
  const g = new THREE.Group();
  const furTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const s = Math.random(); c.fillStyle = `rgba(${s < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.09})`; c.fillRect(Math.random() * w, Math.random() * h, 1, 2 + Math.random() * 3); }
  });
  furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping; furTex.repeat.set(3, 3);
  const plush = (color, sheen = 0xffffff) => { const c = new THREE.Color(color); const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b; const mm = new THREE.MeshPhysicalMaterial({ color, map: furTex, roughness: 0.92, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(sheen).multiplyScalar(0.55), emissive: lum > 0.75 ? new THREE.Color(0x8fa6c4).multiplyScalar(0.12) : new THREE.Color(0) }); mm.userData.fur = true; mm.userData.furColor = color; return mm; };
  const M = (c, r = 0.4, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });
  const sph = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1, parent = g, seg = 28) => { const m = mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), mat, x, y, z, parent); m.scale.set(sx, sy, sz); return m; };
  const eyeMat = M(0x14100d, 0.12), shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blush = new THREE.MeshStandardMaterial({ color: 0xf2949a, roughness: 0.8, transparent: true, opacity: 0.55, depthWrite: false });
  const stitch = M(0x3a2418, 0.7);
  const head = new THREE.Group(); toy.head = head;
  const buttonEyes = (parent, y, z0, spread, r) => {
    const z = z0 + 0.012; // sit proud of the fur pile
    for (const s of [-1, 1]) {
      sph(r, eyeMat, s * spread, y, z, 1, 1.05, 0.55, parent, 20);
      sph(r * 0.3, shine, s * spread - r * 0.25, y + r * 0.35, z + r * 0.5, 1, 1, 0.5, parent, 10);
    }
  };
  const accessory = (y, rad) => {
    if (v.acc === 'scarf') {
      const sm = new THREE.MeshStandardMaterial({ map: knitTexture('#' + new THREE.Color(v.accCol).getHexString(), '#efe2c8'), roughness: 1 });
      const t = mesh(new THREE.TorusGeometry(rad, 0.026, 14, 36), sm, 0, y, 0, g); t.rotation.x = Math.PI / 2;
      mesh(rbox(0.05, 0.12, 0.02, 0.01), sm, rad * 0.55, y - 0.06, rad * 0.8, g).rotation.z = 0.25;
    } else if (v.acc === 'bow') {
      const bm = M(v.accCol, 0.35, { metalness: 0.1 });
      for (const s of [-1, 1]) { const l = mesh(new THREE.TorusGeometry(0.03, 0.012, 10, 20), bm, s * 0.032, y, rad * 0.95, g); l.scale.set(1, 0.65, 0.5); l.rotation.z = s * 0.4; }
      sph(0.014, bm, 0, y, rad * 0.98, 1, 1, 1, g, 12);
    }
  };

  if (kind === 'bear') {
    // classic stitched teddy: rounded body, jointed limbs, button eyes, embroidered nose & smile
    const fur = plush(v.fur ?? 0x8a5a36, 0xffe0c0), light = plush(v.light ?? 0xd9b48a, 0xfff0e0);
    light.userData.fur = false;
    sph(0.13, fur, 0, 0.15, 0, 1, 1.08, 0.92);
    sph(0.085, light, 0, 0.14, 0.090, 1, 1.1, 0.62); // tummy patch
    for (const s of [-1, 1]) {
      const paw = sph(0.055, fur, s * 0.085, 0.04, 0.07, 1, 0.8, 1.35);
      paw.userData.furCutout = p => p.z > .07 && ((p.x - s * .085) / .0315) ** 2 + ((p.y - .035) / .0295) ** 2 < 1;
      clothOval(g, light, (x, y) => ellipseFront(x, y, [s * .085, .040, .070], [.055, .044, .07425]), s * .085, .035, .030, .028);
      const arm = sph(0.045, fur, s * 0.135, 0.17, 0.035, 0.85, 1.45, 0.9); arm.rotation.z = s * 0.45; arm.rotation.x = -0.35;
    }
    // The old rigid front arc protruded as black spikes above and below the
    // belly patch. Keep a quiet, properly fitted seam on the back instead.
    const seamColor = new THREE.Color(v.fur ?? 0x8a5a36).multiplyScalar(.76), backSeam = [];
    for (const y of [.065, .095, .130, .165, .200, .235, .260]) backSeam.push(new THREE.Vector3(0, y, -ellipseFront(0, y, [0, .150, 0], [.130, .1404, .1196]) - .0008));
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(backSeam), 28, .0010, 5), M(seamColor, 1), 0, 0, 0, g, { cast: false, recv: false }).userData.embroidery = true;
    head.position.y = 0.355; g.add(head);
    sph(0.12, fur, 0, 0, 0, 1.06, 0.96, 0.98, head);
    for (const s of [-1, 1]) { sph(0.045, fur, s * 0.095, 0.085, -0.01, 1, 1, 0.55, head); sph(0.028, light, s * 0.095, 0.085, 0.01, 1, 1, 0.35, head, 20); }
    sph(0.06, light, 0, -0.035, 0.095, 1.15, 0.85, 0.75, head);     // muzzle
    sph(0.018, eyeMat, 0, -0.012, 0.142, 1.3, 0.85, 0.75, head, 16); // embroidered nose
    const smileC = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.022, -0.055, 0.135), new THREE.Vector3(0, -0.068, 0.14), new THREE.Vector3(0.022, -0.055, 0.135)]);
    mesh(new THREE.TubeGeometry(smileC, 12, 0.0028, 6), stitch, 0, 0, 0, head);
    mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.026, 6), stitch, 0, -0.04, 0.142, head);
    buttonEyes(head, 0.025, 0.103, 0.045, 0.016);
    for (const s of [-1, 1]) mesh(new THREE.CircleGeometry(0.018, 16), blush, s * 0.075, -0.03, 0.098, head).rotation.y = s * 0.55;
    accessory(0.265, 0.09);
  } else if (kind === 'bunny') {
    // lop-eared bunny: long floppy ears hanging down the sides, pink nose, whiskers, fluffy tail
    const fur = plush(v.fur ?? 0xf4efe8, 0xffffff), inner = plush(v.inner ?? 0xf3b8bf, 0xffd0d8);
    const footCloth = inner.clone(); footCloth.userData.fur = false;
    sph(0.12, fur, 0, 0.14, 0, 1, 1.12, 0.95);
    sph(0.07, fur, 0, 0.12, 0.07, 1, 1.05, 0.6);
    for (const s of [-1, 1]) {
      const paw = sph(0.05, fur, s * 0.075, 0.035, 0.08, 0.9, 0.7, 1.55);
      paw.userData.furCutout = p => p.z > .08 && ((p.x - s * .075) / .0275) ** 2 + ((p.y - .030) / .0195) ** 2 < 1;
      clothOval(g, footCloth, (x, y) => ellipseFront(x, y, [s * .075, .035, .080], [.045, .035, .0775]), s * .075, .030, .026, .018);
      const arm = sph(0.036, fur, s * 0.11, 0.15, 0.07, 0.85, 1.4, 0.9); arm.rotation.x = -0.6; arm.rotation.z = s * 0.25;
    }
    sph(0.04, fur, 0, 0.12, -0.12, 1, 1, 1, g, 24); // pom tail
    head.position.y = 0.33; g.add(head);
    sph(0.115, fur, 0, 0, 0, 1.08, 0.95, 1.0, head);
    for (const s of [-1, 1]) { sph(0.05, fur, s * 0.045, -0.04, 0.085, 1, 0.8, 0.8, head, 24); } // cheeks
    // lop ears: hinge at the crown, drooping down beside the face
    for (const s of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(s * 0.082, 0.072, -0.008); ear.rotation.set(0.1, 0, -s * 2.68); head.add(ear);
      sph(0.045, fur, 0, 0.1, 0, 0.78, 2.35, 0.45, ear);
      sph(0.032, inner, 0, 0.1, 0.016, 0.62, 2.05, 0.25, ear, 24);
    }
    sph(0.015, M(0xe9808e, 0.35), 0, -0.022, 0.126, 1.3, 0.85, 0.8, head, 16); // nose
    const mouth = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.018, -0.052, 0.108), new THREE.Vector3(-0.006, -0.058, 0.112), new THREE.Vector3(0, -0.044, 0.114), new THREE.Vector3(0.006, -0.058, 0.112), new THREE.Vector3(0.018, -0.052, 0.108)]);
    mesh(new THREE.TubeGeometry(mouth, 16, 0.0022, 6), M(0x9a5a5a, 0.6), 0, 0, 0, head);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const wh = mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.07, 4), M(0xd8cfc6, 0.5), s * 0.06, -0.035 + k * 0.009, 0.1, head);
      wh.rotation.z = Math.PI / 2 + s * (k - 1) * 0.18; wh.rotation.y = s * 0.35;
    }
    buttonEyes(head, 0.015, 0.1, 0.048, 0.015);
    for (const s of [-1, 1]) mesh(new THREE.CircleGeometry(0.02, 16), blush, s * 0.07, -0.025, 0.095, head).rotation.y = s * 0.6;
    accessory(0.255, 0.082);
  } else if (kind === 'owl') {
    // snowy-owl plush after the reference photo: big round head nearly as wide as the body,
    const white = plush(0xf4f1ec, 0xffffff);
    const faceWhite = plush(0xf7f4ef, 0xffffff); faceWhite.userData.fur = false; // short-pile face so the eyes stay visible
    const spotMat = M(0x636159, 0.84);
    sph(0.14, white, 0, 0.15, 0, 1.05, 1.0, 0.95);                 // body
    sph(0.1, white, 0, 0.13, 0.06, 1.0, 1.05, 0.7);                // fluffy chest
    for (const s of [-1, 1]) {                                     // wings held a little open
      const w = new THREE.Group(); w.position.set(s * 0.12, 0.2, -0.01); w.rotation.z = s * 0.55; w.rotation.y = s * -0.25; g.add(w);
      sph(0.06, white, s * 0.04, -0.06, 0, 0.55, 1.45, 1.0, w);
      for (let k = 0; k < 4; k++) { const dy = -.053 + k * .03; const zz = .06 * Math.sqrt(Math.max(0, 1 - (dy / .087) ** 2)); sph(.007, spotMat, s * .04, -.06 + dy, zz + .006, 1.25, .65, .28, w, 12); }
    }
    for (let k = 0; k < 7; k++) { const xx = (k - 3) * .025; const yy = .08 + (k % 2) * .018; const zz = .06 + .07 * Math.sqrt(Math.max(0, 1 - (xx / .1) ** 2 - ((yy - .13) / .105) ** 2)); sph(.006, spotMat, xx, yy, zz + .006, 1.3, .65, .28, g, 12); } // attached chest embroidery
    const footMat = M(0x3a332c, .85);
    for (const s of [-1, 1]) {
      // Short feathered ankles actually meet the underside of the belly. The
      // former toe row sat far forward with several centimetres of daylight.
      sph(.022, white, s * .045, .031, .055, 1.15, 1.10, 1.40, g, 20);
      for (let k = 0; k < 3; k++) sph(.011, footMat, s * .045 + (k - 1) * .013, .012, .086, 1, .8, 1.5, g, 10);
    }
    head.position.y = 0.33; g.add(head);
    sph(0.135, faceWhite, 0, 0, 0, 1.12, 0.92, 1.0, head);             // big round head
    sph(0.108, faceWhite, 0, -0.01, 0.058, 1.12, 0.9, 0.55, head);      // soft facial disc (short pile)
    // Crown flecks follow the actual head ellipsoid; the original ZIP placed
    // these above the crown, so they appeared detached from the toy.
    for (const [theta, count] of [[.45, 3], [.69, 4], [.90, 5]]) for (let k = 0; k < count; k++) {
      const angle = (k - (count - 1) / 2) * .34;
      const point = new THREE.Vector3(.1512 * Math.sin(theta) * Math.sin(angle), .1242 * Math.cos(theta), .135 * Math.sin(theta) * Math.cos(angle));
      clothOval(head, spotMat, (x, y) => ellipseFront(x, y, [0, 0, 0], [.1512, .1242, .135]), point.x, point.y, .0085, .0045, .00055, .00025);
    }
    // large glossy eyes: soft grey rim, dark iris, catchlights
    for (const s of [-1, 1]) {
      sph(0.037, M(0xbab2a6, 0.6), s * 0.052, 0.0, 0.112, 1, 1, 0.4, head, 24);
      sph(0.031, M(0x0d0907, 0.08, { metalness: 0.2 }), s * 0.052, 0.0, 0.121, 1, 1, 0.5, head, 28);
      sph(0.017, M(0x3a2414, 0.1), s * 0.052, 0.0, 0.129, 1, 1, 0.4, head, 20);
      sph(0.0065, shine, s * 0.052 - 0.01, 0.011, 0.136, 1, 1, 0.5, head, 10);
      sph(0.003, shine, s * 0.052 + 0.008, -0.009, 0.136, 1, 1, 0.5, head, 8);
    }
    // A small closed bird beak, softly tapered and partly buried in the face.
    // The original long open tube read as a dangling nose from three-quarter.
    const beakMat = M(0x57564f, .87), beak = new THREE.SphereGeometry(1, 28, 18), bp = beak.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const t = (1 - bp.getY(i)) * .5;
      bp.setXYZ(i, bp.getX(i) * .010 * (1 - .50 * t), -.025 + bp.getY(i) * .018, .135 + Math.sin(t * Math.PI) * .004 - .004 * t * t + bp.getZ(i) * .006);
    }
    beak.computeVertexNormals(); mesh(beak, beakMat, 0, 0, 0, head, { cast: false, recv: false }).userData.embroidery = true;
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.userData.embroidery; o.receiveShadow = false; } });
  addFur(g, kind === 'owl' ? { layers: 2, len: 0.01, den: 360 } : { layers: 2, len: 0.007, den: 380 });
  // Preserve the original shapes, while merging static parts per material.
  // The head remains a separate node for the original breathing/tilt animation.
  const merge = (parent, preserve) => {
    parent.updateWorldMatrix(true, true);
    const inverse = parent.matrixWorld.clone().invert(), batch = new Batcher(), remove = [];
    for (const child of [...parent.children]) {
      if (child === preserve) continue;
      child.traverse(o => { if (o.isMesh) batch.addM(o.geometry, o.material, inverse.clone().multiply(o.matrixWorld), { cast: o.castShadow, recv: false }); });
      remove.push(child);
    }
    remove.forEach(o => parent.remove(o));batch.build(parent, 'original-plush-batch');
  };
  merge(head); merge(g, head);
  g.updateMatrixWorld(true);const floor = new THREE.Box3().setFromObject(g).min.y;
  for (const child of g.children) { child.position.y -= floor; child.updateMatrix(); }
  g.name = `original-${kind}`;
  return g;
}
