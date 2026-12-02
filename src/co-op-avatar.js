import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Original adult cloth-doll avatars. Metres, +Z forward, standing soles at 0.
// No DOM, network, global material cache, SDF grids or per-frame allocations.
// The host owns root.position/quaternion; animation touches only this rig.
const ownedResources = new WeakMap();
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const HEAD_Y = .158, HEAD_X = .139, HEAD_Z = .122;

function faceRadius(y) { return HEAD_X * (1 - .13 * Math.max(0, -y / HEAD_Y) ** 1.5); }
function faceRelief(x, y) {
  return .007 * Math.exp(-((x / .016) ** 2 + ((y + .024) / .028) ** 2));
}
function faceFront(x, y) {
  return HEAD_Z * Math.sqrt(Math.max(0, 1 - (x / faceRadius(y)) ** 2 - (y / HEAD_Y) ** 2)) + faceRelief(x, y);
}

function knitTexture() {
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x % 8 / 8, v = y % 12 / 12;
    const thread = Math.max(Math.exp(-(((u - .28 - .17 * v) / .12) ** 2)), Math.exp(-(((u - .72 + .17 * v) / .12) ** 2)));
    const height = Math.round(95 + 85 * thread * Math.sin(Math.PI * v));
    const i = (y * size + x) * 4; pixels[i] = pixels[i + 1] = pixels[i + 2] = height; pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(3, 3);
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

function headGeometry() {
  const g = new THREE.SphereGeometry(1, 28, 20), p = g.attributes.position;
  const colors = new Float32Array(p.count * 3), skin = new THREE.Color(0xe7b996), cheek = new THREE.Color(0xdca18d), color = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) * HEAD_Y, x = p.getX(i) * faceRadius(y); let z = p.getZ(i) * HEAD_Z;
    if (z > 0) z += faceRelief(x, y) * smoothstep(z, 0, .04);
    p.setXYZ(i, x, y, z);
    const warmth = Math.exp(-(((Math.abs(x) - .073) / .029) ** 2 + ((y + .035) / .026) ** 2)) * smoothstep(z, .02, .08);
    color.copy(skin).lerp(cheek, warmth * .28).toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3)); g.computeVertexNormals(); return g;
}

function hairGeometry(style) {
  // A closed, softly grooved cap. The long version falls behind the cheeks to
  // the shoulders, leaving both eyes visible rather than masking the face.
  const rows = 20, cols = 36, pos = [], uv = [], colors = [], index = [];
  const base = new THREE.Color(style === 'girl' ? 0x593a2c : 0x493025), color = new THREE.Color();
  for (let layer = 0; layer < 2; layer++) for (let row = 0; row <= rows; row++) for (let col = 0; col <= cols; col++) {
    const a = col / cols * Math.PI * 2, t = row / rows, front = smoothstep(Math.cos(a), -.05, .50);
    const edge = lerp(style === 'girl' ? -.270 : -.065, .075 + .010 * Math.sin(a * 2), front);
    const y = lerp(.180, edge, t);
    const round = Math.sqrt(Math.max(0, 1 - ((Math.max(y, -.035) - .012) / .168) ** 2));
    const taper = y < -.035 ? 1 - .13 * smoothstep(-y, .035, .28) : 1;
    const groove = .0013 * Math.sin(a * 9 + t * 2.2) * Math.sin(Math.PI * t);
    const shrink = layer ? .90 : 1;
    pos.push(Math.sin(a) * (.148 * round * taper + groove) * shrink, y - (layer ? .003 : 0), -.010 + Math.cos(a) * (.135 * round * taper + groove) * shrink);
    uv.push(col / cols, t);
    color.copy(base).multiplyScalar(.97 + .03 * Math.cos(a * 9 + t * 2.2)).toArray(colors, colors.length);
  }
  const span = (rows + 1) * (cols + 1);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const a = row * (cols + 1) + col, b = a + cols + 1;
    index.push(a, b, a + 1, a + 1, b, b + 1);
    index.push(a + span, a + 1 + span, b + span, a + 1 + span, b + 1 + span, b + span);
  }
  for (let col = 0; col < cols; col++) {
    const a = rows * (cols + 1) + col, b = a + 1;
    index.push(a, a + span, b, b, a + span, b + span);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index); g.computeVertexNormals(); return g;
}

/**
 * Return an owned boy/girl avatar Group. Unknown styles use boy.
 * userData.rig exposes the articulated Groups plus eyeHeight/height/seatHeight.
 * The standing floor is root y=0. Seated floor is the same origin; seat=.42m.
 */
export function createCoopAvatar(style = 'boy') {
  style = style === 'girl' ? 'girl' : 'boy';
  const root = new THREE.Group(); root.name = `coop-avatar-${style}`;
  const resources = { geometries: new Set(), materials: new Set(), textures: new Set(), disposed: false };
  ownedResources.set(root, resources);
  const ownGeo = geometry => { resources.geometries.add(geometry); return geometry; };
  const ownMat = material => { resources.materials.add(material); return material; };
  const weave = knitTexture(); resources.textures.add(weave);
  const cloth = color => ownMat(new THREE.MeshStandardMaterial({ color, roughness: .98, bumpMap: weave, bumpScale: .0009 }));
  const cream = cloth(style === 'girl' ? 0xeee0c7 : 0xe5d8bc), rib = cloth(0xd7c7aa), red = cloth(0x963e42);
  const trousers = cloth(style === 'girl' ? 0x59515a : 0x354754);
  const skin = ownMat(new THREE.MeshStandardMaterial({ color: 0xe7b996, roughness: 1 }));
  const face = ownMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1 }));
  const hair = ownMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .98 }));
  const embroidery = ownMat(new THREE.MeshStandardMaterial({ color: 0x42302a, roughness: 1 }));
  const smile = ownMat(new THREE.MeshStandardMaterial({ color: 0x9b6858, roughness: 1 }));
  const shoe = cloth(0xebe3d3), sole = cloth(0xb8a589);
  const sphere = ownGeo(new THREE.SphereGeometry(1, 20, 14));
  const bone = (parent, name, position) => { const g = new THREE.Group(); g.name = name; g.position.fromArray(position); parent.add(g); return g; };
  const add = (parent, geometry, material, position = [0, 0, 0], scale = [1, 1, 1], cast = true) => {
    const m = new THREE.Mesh(geometry, material); m.position.fromArray(position); m.scale.fromArray(scale);
    m.castShadow = cast; m.receiveShadow = false; parent.add(m); return m;
  };
  const ball = (parent, material, position, scale, cast = true) => add(parent, sphere, material, position, scale, cast);
  const profile = (parent, material, points, position = [0, 0, 0], scale = [1, 1, 1], segments = 24) =>
    add(parent, ownGeo(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments)), material, position, scale);
  const line = (parent, material, points, radius, project = false) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    if (!project) return add(parent, ownGeo(new THREE.TubeGeometry(curve, 12, radius, 5, false)), material, undefined, undefined, false);
    const positions = [], uv = [], indices = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18, p = curve.getPoint(t), tangent = curve.getTangent(t);
      for (const side of [-1, 1]) {
        const x = p.x - tangent.y * radius * side, y = p.y + tangent.x * radius * side;
        positions.push(x, y, faceFront(x, y) + .0008); uv.push(t, (side + 1) / 2);
      }
      if (i < 18) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = ownGeo(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(indices); g.computeVertexNormals(); return add(parent, g, material, undefined, undefined, false);
  };

  const hips = bone(root, 'hips', [0, .93, 0]), torso = bone(hips, 'torso', [0, 0, 0]);
  ball(hips, trousers, [0, -.016, 0], [.166, .105, .100]);
  profile(torso, cream, [[0, -.018], [.138, -.018], [.173, .005], [.176, .070], [.166, .210], [.187, .370], [.189, .410], [.163, .453], [.073, .493], [0, .503]], undefined, [1.06, 1, .68]);
  profile(torso, rib, [[0, -.022], [.170, -.022], [.178, -.010], [.178, .015], [.170, .028], [0, .028]], undefined, [1.06, 1, .68]);
  ball(torso, skin, [0, .530, 0], [.057, .088, .054]);
  const head = bone(torso, 'head', [0, .730, 0]);
  add(head, ownGeo(headGeometry()), face);
  add(head, ownGeo(hairGeometry(style)), hair);
  for (const side of [-1, 1]) {
    ball(head, skin, [side * .137, -.007, -.003], [.016, .026, .020]);
    // Small satin-stitch eyes lie on the real face instead of projecting balls.
    const positions = [side * .048, .0, faceFront(side * .048, 0) + .001], uv = [.5, .5], indices = [];
    const segments = 20, rings = 3;
    for (let ring = 1; ring <= rings; ring++) for (let j = 0; j < segments; j++) {
      const a = j / segments * Math.PI * 2, r = ring / rings, x = side * .048 + Math.cos(a) * .0057 * r, y = Math.sin(a) * .0088 * r;
      positions.push(x, y, faceFront(x, y) + .001); uv.push(.5 + Math.cos(a) * r * .5, .5 + Math.sin(a) * r * .5);
    }
    for (let j = 0; j < segments; j++) indices.push(0, 1 + j, 1 + (j + 1) % segments);
    for (let ring = 1; ring < rings; ring++) for (let j = 0; j < segments; j++) {
      const a = 1 + (ring - 1) * segments + j, b = 1 + (ring - 1) * segments + (j + 1) % segments, c = a + segments, d = b + segments;
      indices.push(a, c, b, b, c, d);
    }
    const eye = ownGeo(new THREE.BufferGeometry()); eye.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    eye.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); eye.setIndex(indices); eye.computeVertexNormals(); add(head, eye, embroidery, undefined, undefined, false);
    line(head, embroidery, [[side * .032, .026, 0], [side * .047, .031, 0], [side * .063, .027, 0]], .0012, true);
  }
  line(head, smile, [[-.022, -.045, 0], [-.011, -.051, 0], [0, -.053, 0], [.012, -.051, 0], [.022, -.045, 0]], .00125, true);

  const scarf = add(torso, ownGeo(new THREE.TorusGeometry(.074, .022, 10, 32)), red, [0, .535, 0], [1.18, 1, 1]); scarf.rotation.x = Math.PI / 2;
  const scarfTail = profile(torso, red, [[0, -.085], [.022, -.081], [.026, -.060], [.027, .065], [.022, .086], [0, .09]], [.053, .430, .112], [1, 1, .30], 16); scarfTail.rotation.z = -.14;
  const tailVertices = scarfTail.geometry.attributes.position;
  for (let i = 0; i < tailVertices.count; i++) {
    const t = (tailVertices.getY(i) + .085) / .175;
    // Curl the upper end back into the collar; the lower knit rests on the chest.
    tailVertices.setZ(i, tailVertices.getZ(i) - .049 / .30 * smoothstep(t, .63, 1));
  }
  scarfTail.geometry.computeVertexNormals();
  for (let j = 0; j < 4; j++) line(torso, red, [[.028 + j * .011, .349, .112], [.030 + j * .011, .334, .113]], .0015);
  if (style === 'girl') {
    const clip = ball(head, red, [.100, .102, .061], [.016, .0045, .004], false); clip.rotation.z = -.50;
  }

  const rig = { style, hips, torso, head, eyeHeight: 1.66, height: 1.84, seatHeight: .42, seatedEyeHeight: 1.25, disposed: false };
  for (const [side, prefix] of [[-1, 'left'], [1, 'right']]) {
    const arm = bone(torso, `${prefix}Arm`, [side * .204, .420, 0]);
    profile(arm, cream, [[0, -.299], [.042, -.299], [.049, -.274], [.053, -.150], [.063, -.010], [.052, .043], [0, .056]], undefined, [1, 1, 1], 18);
    const forearm = bone(arm, `${prefix}Forearm`, [0, -.280, 0]);
    profile(forearm, cream, [[0, -.259], [.035, -.259], [.042, -.240], [.049, -.115], [.050, .013], [.034, .035], [0, .040]], undefined, [1, 1, 1], 18);
    profile(forearm, rib, [[0, -.268], [.034, -.268], [.041, -.258], [.043, -.229], [.037, -.218], [0, -.218]], undefined, [1, 1, 1], 18);
    ball(forearm, skin, [0, -.298, .006], [.036, .054, .027]);
    ball(forearm, skin, [-side * .029, -.288, .014], [.013, .024, .017]);
    const leg = bone(hips, `${prefix}Leg`, [side * .103, -.025, 0]);
    profile(leg, trousers, [[0, -.437], [.048, -.432], [.061, -.399], [.072, -.200], [.083, -.020], [.071, .030], [0, .052]], undefined, [1, 1, .95], 18);
    const shin = bone(leg, `${prefix}Shin`, [0, -.410, 0]);
    profile(shin, trousers, [[0, -.399], [.043, -.399], [.051, -.378], [.055, -.230], [.061, -.015], [.043, .025], [0, .038]], undefined, [1, 1, .95], 18);
    const foot = bone(shin, `${prefix}Foot`, [0, -.385, 0]);
    ball(foot, sole, [0, -.096, .037], [.069, .014, .132]);
    ball(foot, shoe, [0, -.063, .039], [.066, .041, .127]);
    for (let j = 0; j < 3; j++) line(foot, rib, [[-.026, -.025 - j * .002, .028 + j * .020], [0, -.020 - j * .002, .031 + j * .020], [.026, -.025 - j * .002, .028 + j * .020]], .0015);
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
