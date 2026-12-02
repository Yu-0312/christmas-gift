import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// An original, seated young-adult collectible. Local origin is the bench seat;
// +z is forward and the sneaker soles meet the deck at y = -.48 m.
// The rounded sculpture and painted facial details deliberately share one
// surface: there are no protruding eye shells, lip balls or tubular hair locks.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

function textile() {
  const size = 256, color = new Uint8Array(size * size * 4), height = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x % 16) / 16, v = (y % 24) / 24;
    const left = Math.exp(-(((u - (.26 + .20 * v)) / .105) ** 2));
    const right = Math.exp(-(((u - (.74 - .20 * v)) / .105) ** 2));
    const stitch = Math.max(left, right) * Math.sin(Math.PI * v) ** .3;
    const grain = Math.sin(x * 37.17 + y * 19.31) * Math.sin(x * 5.21 - y * 11.7);
    const i = (y * size + x) * 4, c = Math.round(229 + stitch * 22 + grain * 2), h = Math.round(63 + stitch * 147 + grain * 8);
    color[i] = color[i + 1] = color[i + 2] = c; color[i + 3] = 255;
    height[i] = height[i + 1] = height[i + 2] = h; height[i + 3] = 255;
  }
  const map = new THREE.DataTexture(color, size, size), bumpMap = new THREE.DataTexture(height, size, size);
  for (const texture of [map, bumpMap]) {
    texture.needsUpdate = true; texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3); texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap };
}

function add(parent, geometry, material, position = [0, 0, 0], scale = [1, 1, 1], rotation = [0, 0, 0], cast = true, receive = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.fromArray(position); mesh.scale.fromArray(scale); mesh.rotation.set(...rotation);
  mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh); return mesh;
}
function ball(parent, material, position, scale, rotation, cast = true, receive = true) {
  return add(parent, new THREE.SphereGeometry(1, 28, 20), material, position, scale, rotation, cast, receive);
}
function subgroup(parent, position = [0, 0, 0]) { const group = new THREE.Group(); group.position.fromArray(position); parent.add(group); return group; }
function curveTube(parent, material, points, radius, segments = 24, radial = 8, cast = true) {
  return add(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p))), segments, radius, radial, false), material, undefined, undefined, undefined, cast);
}

// A continuous tapered sweep replaces the overlapping cylinders/ball joints.
function sweep(parent, material, points, radii, squash = 1, segments = 32, radial = 24, startCapDepth = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p)));
  const geometry = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  const positions = geometry.attributes.position, frame = curve.computeFrenetFrames(segments, false);
  for (let row = 0; row <= segments; row++) {
    const t = row / segments, center = curve.getPointAt(t), phase = t * (radii.length - 1), a = Math.min(radii.length - 2, Math.floor(phase));
    const radius = THREE.MathUtils.lerp(radii[a], radii[a + 1], phase - a);
    for (let col = 0; col <= radial; col++) {
      const angle = col / radial * Math.PI * 2, p = center.clone()
        .addScaledVector(frame.normals[row], -Math.cos(angle) * radius)
        .addScaledVector(frame.binormals[row], Math.sin(angle) * radius * squash);
      positions.setXYZ(row * (radial + 1) + col, p.x, p.y, p.z);
    }
  }
  if (startCapDepth > 0) {
    // The seated thighs extend slightly outside the pelvis at their underside.
    // Close that hidden root with a shallow rounded cap, so the open TubeGeometry
    // cannot show triangular glimpses of the background from behind the bench.
    const allPositions = Array.from(positions.array), uv = Array.from(geometry.attributes.uv.array), indices = Array.from(geometry.index.array);
    const center = curve.getPointAt(0), tangent = curve.getTangentAt(0), rows = 4, starts = [0];
    for (let row = 1; row <= rows; row++) {
      starts.push(allPositions.length / 3);
      const angle = row / rows * Math.PI / 2, radius = radii[0] * Math.cos(angle);
      for (let col = 0; col <= radial; col++) {
        const phi = col / radial * Math.PI * 2, point = center.clone().addScaledVector(tangent, -Math.sin(angle) * startCapDepth)
          .addScaledVector(frame.normals[0], -Math.cos(phi) * radius)
          .addScaledVector(frame.binormals[0], Math.sin(phi) * radius * squash);
        allPositions.push(point.x, point.y, point.z); uv.push(-row / rows * .04, col / radial);
      }
    }
    for (let row = 0; row < rows; row++) for (let col = 0; col < radial; col++) {
      const a = starts[row] + col, b = starts[row + 1] + col, c = b + 1, d = a + 1;
      indices.push(a, d, b); if (row < rows - 1) indices.push(b, d, c);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(allPositions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices);
    geometry.deleteAttribute('normal');
  }
  geometry.computeVertexNormals(); return add(parent, geometry, material);
}

const headRY = .148;
function faceRadius(y) {
  const lower = Math.max(0, -y / headRY);
  // Preserve the young-adult head height while giving the jaw a softer oval
  // profile; the previous aggressive taper became a pointed chin up close.
  return { x: .126 * (1 - .11 * lower ** 1.35), z: .110 * (1 - .045 * lower ** 1.4) };
}
function faceRelief(x, y) {
  const cheeks = .0032 * Math.exp(-(((Math.abs(x) - .066) / .035) ** 2 + ((y + .030) / .038) ** 2));
  const bridge = .0036 * Math.exp(-((x / .014) ** 2 + ((y + .001) / .027) ** 2));
  const tip = .0086 * Math.exp(-((x / .016) ** 2 + ((y + .025) / .014) ** 2));
  const noseWings = .0018 * Math.exp(-(((Math.abs(x) - .012) / .0065) ** 2 + ((y + .029) / .0065) ** 2));
  const upperLids = .0010 * Math.exp(-(((Math.abs(x) - .044) / .023) ** 4 + ((y - .013) / .006) ** 2));
  return cheeks + bridge + tip + noseWings + upperLids;
}
function faceZ(x, y) {
  const r = faceRadius(y), inside = 1 - (x / r.x) ** 2 - (y / headRY) ** 2;
  return r.z * Math.sqrt(Math.max(0, inside)) + faceRelief(x, y);
}
function headGeometry() {
  const geometry = new THREE.SphereGeometry(1, 80, 56), p = geometry.attributes.position;
  const colors = new Float32Array(p.count * 3), warm = new THREE.Color(0xe6b38f), rose = new THREE.Color(0xdc9f84), color = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const sy = p.getY(i), y = sy * headRY, r = faceRadius(y), x = p.getX(i) * r.x;
    let z = p.getZ(i) * r.z;
    if (z > 0) z += faceRelief(x, y) * THREE.MathUtils.smoothstep(z, 0, .045);
    p.setXYZ(i, x, y, z);
    const blush = Math.exp(-(((Math.abs(x) - .065) / .028) ** 2 + ((y + .031) / .022) ** 2)) * THREE.MathUtils.smoothstep(z, .045, .075);
    color.copy(warm).lerp(rose, blush * .28).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.computeVertexNormals(); return geometry;
}

// Radial surface patches include interior vertices, not just a curved outline
// triangulated into chords that sink through the face.
function facePatch(parent, material, cx, cy, boundary, { lift = .00065, rings = 5, segments = 40, origin = [0, 0] } = {}) {
  const positions = [], uv = [], indices = [];
  for (let row = 0; row <= rings; row++) for (let col = 0; col < segments; col++) {
    const r = row / rings, [dx, dy] = boundary(col / segments * Math.PI * 2), x = cx + dx * r, y = cy + dy * r;
    positions.push(x - origin[0], y - origin[1], faceZ(x, y) + lift); uv.push(.5 + Math.cos(col / segments * Math.PI * 2) * r * .5, .5 + Math.sin(col / segments * Math.PI * 2) * r * .5);
  }
  for (let row = 0; row < rings; row++) for (let col = 0; col < segments; col++) {
    const a = row * segments + col, b = row * segments + (col + 1) % segments, c = a + segments, d = b + segments;
    if (row > 0) indices.push(a, c, b); indices.push(b, c, d);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return add(parent, geometry, material, undefined, undefined, undefined, false, false);
}
function faceLine(parent, material, points, width, lift = .0008, origin = [0, 0]) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(p[0], p[1], 0))), positions = [], uv = [], indices = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32, p = curve.getPoint(t), tangent = curve.getTangent(t), w = width * (.24 + .76 * Math.sin(Math.PI * t) ** .35) * .5;
    for (const side of [-1, 1]) {
      const x = p.x - tangent.y * w * side, y = p.y + tangent.x * w * side;
      positions.push(x - origin[0], y - origin[1], faceZ(x, y) + lift); uv.push(t, (side + 1) / 2);
    }
  }
  for (let i = 0; i < 32; i++) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return add(parent, geometry, material, undefined, undefined, undefined, false, false);
}

function hairGeometry() {
  const rows = 30, segments = 80, positions = [], uv = [], indices = [];
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= segments; col++) {
    const phi = col / segments * Math.PI * 2, frontal = Math.max(0, Math.cos(phi)) ** 1.6;
    const frontLine = .078 + .023 * Math.exp(-(((Math.sin(phi) - .30) / .25) ** 2)) - .010 * Math.exp(-(((Math.sin(phi) + .56) / .33) ** 2));
    const sideLine = .016 - .055 * Math.max(0, -Math.cos(phi));
    const boundary = sideLine * (1 - frontal) + frontLine * frontal;
    const theta = row / rows * Math.acos((boundary - .019) / .159);
    const flow = .0007 * Math.sin(phi * 10 + theta * 3.4) * Math.sin(theta) ** 2;
    const x = (.136 + flow) * Math.sin(theta) * Math.sin(phi);
    const y = .019 + .159 * Math.cos(theta);
    const z = -.005 + (.120 + flow) * Math.sin(theta) * Math.cos(phi);
    positions.push(x, y, z); uv.push(col / segments, row / rows);
  }
  for (let row = 0; row < rows; row++) for (let col = 0; col < segments; col++) {
    const a = row * (segments + 1) + col, b = a + 1, c = a + segments + 1, d = c + 1;
    if (row > 0) indices.push(a, c, b); indices.push(b, c, d);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}
function hairZ(x, y) { return Math.max(faceZ(x, y) + .005, -.005 + .120 * Math.sqrt(Math.max(0, 1 - (x / .136) ** 2 - ((y - .019) / .159) ** 2))); }
function hairSweep(parent, material, points, width, lift) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(p[0], p[1], 0))), positions = [], uv = [], indices = [], rows = 24, cols = 8;
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= cols; col++) {
    const t = row / rows, across = col / cols * 2 - 1, p = curve.getPoint(t), tangent = curve.getTangent(t);
    const w = width * Math.sin(Math.PI * t) ** .6, x = p.x - tangent.y * across * w, y = p.y + tangent.x * across * w;
    positions.push(x, y, hairZ(x, y) + .0004 + lift * (1 - across * across) * Math.sin(Math.PI * t)); uv.push(t, col / cols);
  }
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) { const a = row * (cols + 1) + col, b = a + 1, c = a + cols + 1, d = c + 1; indices.push(a, c, b, b, c, d); }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return add(parent, geometry, material, undefined, undefined, undefined, true, false);
}

function handSurface(side) {
  const ellipsoid = (x, y, z, rx, ry, rz) => (Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2) - 1) * Math.min(rx, ry, rz);
  const blend = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
  const rotation = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -side * .12, side * .08)), world = new THREE.Vector3(), offset = V(side * .065, .291, .353);
  return (px, py, pz) => {
    let d = blend(ellipsoid(px, py, pz, .022, .034, .031), ellipsoid(px + side * .010, py - .022, pz - .011, .012, .023, .016), .009);
    // The curled fingers are shallow lobes of one hand, never separate rods.
    for (const y of [.018, .005, -.008, -.021]) d = blend(d, ellipsoid(px + side * .002, py - y, pz - .021, .019, .009, .013), .005);
    world.set(px, py, pz).applyMatrix4(rotation).add(offset);
    const cupRadius = .051 + .002 * clamp((world.y - .243) / .090, 0, 1);
    const cup = Math.hypot(world.x, world.z - .356) - cupRadius;
    // A shallow concavity follows the actual cup wall, with a submillimetre
    // overlap at the interface so there is no daylight or floating fingertip.
    return -blend(-d, cup + .0006, .0015);
  };
}
function handGeometry(sdf) {
  const n = 36, size = .112, field = new MarchingCubes(n, undefined, false, false, 16000); field.isolation = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x / n - .5) * size, py = (y / n - .5) * size, pz = (z / n - .5) * size;
    field.field[x + y * n + z * n * n] = -sdf(px, py, pz);
  }
  field.update(); const geometry = new THREE.BufferGeometry(), positions = field.geometry.attributes.position.array.slice(0, field.count * 3), normals = field.geometry.attributes.normal.array.slice(0, field.count * 3);
  for (let i = 0; i < positions.length; i++) positions[i] *= size / 2;
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3)); geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(field.count * 2), 2));
  field.geometry.dispose(); return geometry;
}
function handFront(sdf, x, y) {
  let outside = .055;
  for (let z = .053; z >= -.055; z -= .002) {
    if (sdf(x, y, z) <= 0) {
      let inside = z;
      for (let i = 0; i < 14; i++) { const middle = (inside + outside) / 2; if (sdf(x, y, middle) <= 0) inside = middle; else outside = middle; }
      return (inside + outside) / 2;
    }
    outside = z;
  }
  return 0;
}

function batch(parent, excluded = new Set()) {
  parent.updateMatrixWorld(true); const inverse = parent.matrixWorld.clone().invert(), buckets = new Map(), originals = [];
  const visit = object => {
    if (excluded.has(object) || object.isSprite) return;
    if (object.isMesh) {
      const key = `${object.material.uuid}:${object.castShadow}:${object.receiveShadow}`;
      const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
      if (!buckets.has(key)) buckets.set(key, { material: object.material, cast: object.castShadow, receive: object.receiveShadow, geometries: [] });
      buckets.get(key).geometries.push(geometry); originals.push(object);
    }
    object.children.forEach(visit);
  };
  parent.children.forEach(visit);
  for (const entry of buckets.values()) {
    const geometry = mergeGeometries(entry.geometries, false);
    if (!geometry) throw new Error('Unable to merge boy sculpture surfaces.');
    add(parent, geometry, entry.material, undefined, undefined, undefined, entry.cast, entry.receive);
    entry.geometries.forEach(g => g.dispose());
  }
  originals.forEach(object => { object.removeFromParent(); object.geometry.dispose(); });
}

export function buildBoy() {
  const root = new THREE.Group(); root.name = 'boy';
  const lower = subgroup(root), upper = subgroup(root), weave = textile();
  const cloth = color => new THREE.MeshPhysicalMaterial({ color, ...weave, roughness: .96, bumpScale: .00065, sheen: .28, sheenRoughness: .95 });
  const sweater = cloth(0xe5d8bf), cuff = cloth(0xd8caae), scarf = cloth(0x81373d);
  const denim = new THREE.MeshStandardMaterial({ color: 0x29394e, roughness: .94, bumpMap: weave.bumpMap, bumpScale: .00020 });
  const seam = new THREE.MeshStandardMaterial({ color: 0x475368, roughness: 1 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0xece3d2, roughness: .84 }), sole = new THREE.MeshStandardMaterial({ color: 0xb29b7c, roughness: .96 });
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xe6b38f, roughness: .83, metalness: 0, specularIntensity: .12, sheen: .07 });
  const faceSkin = skin.clone(); faceSkin.color.set(0xffffff); faceSkin.vertexColors = true;
  const skinCrease = new THREE.MeshStandardMaterial({ color: 0xbe896e, roughness: 1 });
  const hairFinish = color => new THREE.MeshPhysicalMaterial({ color, roughness: .94, specularIntensity: .12, sheen: .12, sheenColor: new THREE.Color(0x6f5241), sheenRoughness: 1 });
  const hair = hairFinish(0x3b271e), hairLight = hairFinish(0x402b21), hairDark = hairFinish(0x38251d);
  const brow = new THREE.MeshBasicMaterial({ color: 0x443027 }), lip = new THREE.MeshBasicMaterial({ color: 0x965f53 });
  const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xe8d9bf }), iris = new THREE.MeshBasicMaterial({ color: 0x50372a }), pupil = new THREE.MeshBasicMaterial({ color: 0x211b18 });
  const glint = new THREE.MeshBasicMaterial({ color: 0xdedbc7 });

  // Relaxed thighs and shins; the sole contact plane matches the existing bench.
  ball(lower, denim, [0, .067, -.006], [.159, .078, .135]);
  for (const side of [-1, 1]) {
    sweep(lower, denim, [[side * .084, .070, .003], [side * .101, .075, .205], [side * .116, .054, .396], [side * .118, .005, .438], [side * .118, -.150, .451], [side * .121, -.378, .462]], [.077, .074, .060, .056, .050, .043], 1, 64, 24, .031);
    const hem = add(lower, new THREE.CylinderGeometry(.045, .045, .035, 28), denim, [side * .121, -.367, .462]);
    hem.rotation.x = -.045;
    curveTube(lower, seam, [[side * .168, .047, .413], [side * .165, -.15, .447], [side * .161, -.35, .465]], .0008, 18, 5, false);
    const shoeGroup = subgroup(lower, [side * .121, 0, .472]); shoeGroup.rotation.y = side * .075;
    add(shoeGroup, new RoundedBoxGeometry(.114, .025, .242, 4, .011), sole, [0, -.4675, .040]);
    ball(shoeGroup, shoe, [0, -.430, .043], [.056, .040, .116]);
    add(shoeGroup, new RoundedBoxGeometry(.070, .007, .088, 3, .009), cuff, [0, -.391, .021], undefined, [-.15, 0, 0]);
    for (let i = 0; i < 3; i++) curveTube(shoeGroup, shoe, [[-.026, -.386 - i * .002, .006 + i * .020], [0, -.382 - i * .002, .009 + i * .020], [.026, -.386 - i * .002, .006 + i * .020]], .0014, 10, 5, false);
  }

  const profile = [[0, 0], [.145, 0], [.165, .018], [.165, .105], [.166, .230], [.180, .345], [.181, .385], [.160, .433], [.105, .469], [.060, .481], [0, .485]];
  add(upper, new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 48), sweater, [0, .095, -.014], [1.05, 1, .70]);
  add(upper, new THREE.TorusGeometry(.155, .014, 10, 48), cuff, [0, .110, -.014], [1.05, .70, 1], [Math.PI / 2, 0, 0]);
  add(upper, new THREE.CylinderGeometry(.048, .055, .104, 32), skin, [0, .610, -.008], undefined, undefined, true, false);
  const cupCenter = [0, .235, .356];
  for (const side of [-1, 1]) {
    sweep(upper, sweater, [[side * .100, .470, -.010], [side * .171, .490, -.010], [side * .218, .438, .023], [side * .225, .319, .129], [side * .156, .285, .237], [side * .087, .286, .319]], [.060, .065, .063, .055, .047, .042], 1, 44);
    const wrist = V(side * .087, .286, .319), direction = V(-side * .069, .001, .082).normalize();
    const cuffProfile = [[0, -.0185], [.042, -.0185], [.044, -.014], [.043, .008], [.039, .016], [.035, .019], [0, .019]];
    const sleeveEnd = add(upper, new THREE.LatheGeometry(cuffProfile.map(p => new THREE.Vector2(...p)), 28), cuff, wrist.toArray());
    sleeveEnd.quaternion.setFromUnitVectors(V(0, 1, 0), direction);
    const hand = subgroup(upper, [side * .065, .291, .353]); hand.rotation.set(0, -side * .12, side * .08);
    const handSdf = handSurface(side);
    add(hand, handGeometry(handSdf), skin, undefined, undefined, undefined, true, false);
    // The creases lie on the same curved knuckles, rather than hovering on a
    // fixed front plane as the hand wraps around the cocoa cup.
    for (const y of [.012, -.001, -.014]) {
      const points = [-.014, -.007, 0, .007, .014].map(x => {
        const yy = y - .0012 * (1 - (x / .014) ** 2);
        return [x, yy, handFront(handSdf, x, yy) + .0002];
      });
      curveTube(hand, skinCrease, points, .00045, 16, 5, false).receiveShadow = false;
    }
  }
  add(upper, new THREE.TorusGeometry(.073, .026, 16, 48), scarf, [0, .590, -.008], [1.22, 1, 1], [Math.PI / 2 + .035, 0, .07]);
  sweep(upper, scarf, [[.067, .585, .055], [.083, .519, .107], [.071, .447, .132], [.048, .382, .135]], [.033, .034, .034, .029], .31, 28, 16);
  for (let i = 0; i < 5; i++) curveTube(upper, scarf, [[.027 + i * .010, .384, .135], [.025 + i * .010, .369, .135]], .0014, 5, 5, false);

  const mug = subgroup(upper, cupCenter), mugMat = new THREE.MeshPhysicalMaterial({ color: 0x3d6553, roughness: .55, specularIntensity: .22, clearcoat: .12 });
  const cupProfile = [[0, 0], [.043, 0], [.051, .008], [.053, .098], [.050, .105], [.046, .105], [.045, .014]];
  add(mug, new THREE.LatheGeometry(cupProfile.map(p => new THREE.Vector2(...p)), 40), mugMat);
  add(mug, new THREE.CircleGeometry(.045, 40), new THREE.MeshStandardMaterial({ color: 0x4e2f20, roughness: .72 }), [0, .096, 0], undefined, [-Math.PI / 2, 0, 0]);
  add(mug, new THREE.TorusGeometry(.026, .007, 10, 30, Math.PI), mugMat, [.050, .055, -.008], undefined, [0, 0, -Math.PI / 2]);
  for (const [x, z, angle] of [[-.016, .008, .2], [.012, .014, -.25], [.004, -.017, .1]]) add(mug, new RoundedBoxGeometry(.016, .009, .015, 2, .004), shoe, [x, .100, z], undefined, [0, angle, 0], false);

  const headPivot = subgroup(upper, [0, .610, -.004]), head = subgroup(headPivot, [0, .150, .006]);
  add(head, headGeometry(), faceSkin, undefined, undefined, undefined, true, false);
  for (const side of [-1, 1]) {
    ball(head, skin, [side * .122, -.006, -.004], [.014, .027, .018], [0, side * .16, 0], true, false);
    ball(head, skinCrease, [side * .130, -.006, .006], [.0035, .012, .008], [0, side * .16, 0], false, false);
  }
  // Both eyes blink together around the same y coordinate, so one pivot lets
  // their identical materials share draw calls without changing the animation.
  const eyeY = .005, eyePair = subgroup(head, [0, eyeY, 0]), eyes = [eyePair];
  for (const side of [-1, 1]) {
    const cx = side * .044, cy = eyeY, eye = eyePair;
    const origin = [0, cy];
    facePatch(eye, eyeWhite, cx, cy, a => [.020 * Math.cos(a), Math.sin(a) * (Math.sin(a) > 0 ? .0080 : .0060) + side * .0005 * Math.cos(a)], { origin });
    facePatch(eye, iris, cx, cy + .0003, a => [.0071 * Math.cos(a), .0065 * Math.sin(a)], { origin, lift: .0010, rings: 3, segments: 32 });
    facePatch(eye, pupil, cx, cy + .0003, a => [.0038 * Math.cos(a), .0047 * Math.sin(a)], { origin, lift: .0013, rings: 2, segments: 24 });
    facePatch(eye, glint, cx - .0022, cy + .0031, a => [.00105 * Math.cos(a), .00115 * Math.sin(a)], { origin, lift: .0016, rings: 1, segments: 14 });
    faceLine(eye, brow, [[cx - .020, cy - side * .0005], [cx - .009, cy + .0071], [cx + .006, cy + .0078], [cx + .020, cy + side * .0005]], .0013, .0016, origin);
    faceLine(head, brow, [[cx - side * .022, .034], [cx - side * .010, .0375], [cx + side * .006, .040], [cx + side * .022, .035]], .0034);
  }
  faceLine(head, lip, [[-.024, -.051], [-.012, -.055], [0, -.056], [.013, -.0545], [.024, -.050]], .0021, .0009);
  for (const side of [-1, 1]) facePatch(head, skinCrease, side * .0105, -.0327, a => [.0014 * Math.cos(a), .00055 * Math.sin(a) + side * .00025 * Math.cos(a)], { lift: .0005, rings: 2, segments: 16 });
  add(head, hairGeometry(), hair, undefined, undefined, undefined, true, false);
  // Broad low relief locks sweep from the side part, fully supported by the cap.
  for (let i = 0; i < 5; i++) hairSweep(head, i % 2 ? hair : hairLight,
    [[.034 + i * .006, .149 - i * .004], [.010 - i * .009, .137 - i * .006], [-.052 - i * .011, .118 - i * .009], [-.104 - i * .001, .074 - i * .004]], .012 + i * .0007, .0018);
  for (let i = 0; i < 3; i++) hairSweep(head, i === 1 ? hairLight : hair,
    [[.044 + i * .006, .149 - i * .003], [.079 + i * .008, .119 - i * .006], [.112 + i * .002, .069 - i * .006]], .010, .0015);
  hairSweep(head, hairDark, [[.044, .147], [.047, .125], [.052, .099], [.058, .080]], .0013, .0002);
  // Hair finishes differ only by colour. Keep those colours on the vertices
  // while batching the continuous cap and low-relief locks into one material.
  const hairPalette = new Map([[hair, hair.color.clone()], [hairLight, hairLight.color.clone()], [hairDark, hairDark.color.clone()]]);
  hair.color.set(0xffffff); hair.vertexColors = true;
  for (const object of head.children) if (object.isMesh && hairPalette.has(object.material)) {
    const color = hairPalette.get(object.material), colors = new Float32Array(object.geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    object.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); object.material = hair;
  }
  hairLight.dispose(); hairDark.dispose();

  // Very soft steam uses a local data texture: no canvas/font/network dependency.
  const steamPixels = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = (y * 32 + x) * 4, r = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5);
    steamPixels[i] = 255; steamPixels[i + 1] = 246; steamPixels[i + 2] = 230; steamPixels[i + 3] = Math.round(Math.max(0, 1 - r) ** 2 * 110);
  }
  const steamTexture = new THREE.DataTexture(steamPixels, 32, 32); steamTexture.needsUpdate = true; steamTexture.magFilter = steamTexture.minFilter = THREE.LinearFilter;
  const steam = [];
  for (let i = 0; i < 5; i++) { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTexture, transparent: true, opacity: 0, depthWrite: false })); sprite.userData.phase = i / 5; mug.add(sprite); steam.push(sprite); }

  for (const eye of eyes) batch(eye);
  batch(head, new Set(eyes)); batch(upper, new Set([headPivot])); batch(lower);
  const hit = add(root, new THREE.BoxGeometry(.56, 1.45, .79), new THREE.MeshBasicMaterial({ visible: false }), [0, .240, .235], undefined, undefined, false, false);
  hit.name = 'boy-interaction-volume';
  let blinkAt = 3.2, blinkTime = -1, yaw = 0, pitch = .025;
  const localViewer = new THREE.Vector3();
  const api = {
    root, hit, headPivot, attention: 0,
    update(t, dt, viewer) {
      const elapsed = Math.max(0, Math.min(dt, .1)), breath = Math.sin(t * 1.55);
      upper.scale.set(1 + breath * .0025, 1 + breath * .0035, 1 + breath * .003);
      let targetYaw = Math.sin(t * .21) * .055, targetPitch = .025 + Math.sin(t * .27) * .018;
      if (viewer) {
        root.updateMatrixWorld(true); headPivot.parent.worldToLocal(localViewer.copy(viewer)); localViewer.sub(headPivot.position);
        const attention = clamp(Math.max(api.attention, localViewer.length() < 2.6 ? .60 : 0), 0, 1);
        const yawLimit = THREE.MathUtils.lerp(.82, 1.05, clamp(api.attention, 0, 1));
        const aimYaw = clamp(Math.atan2(localViewer.x, localViewer.z), -yawLimit, yawLimit);
        const aimPitch = clamp(Math.atan2(-(localViewer.y - .150), Math.hypot(localViewer.x, localViewer.z)), -.24, .25);
        targetYaw = THREE.MathUtils.lerp(targetYaw, aimYaw, attention); targetPitch = THREE.MathUtils.lerp(targetPitch, aimPitch, attention);
      }
      const follow = 1 - Math.exp(-elapsed * 2.2); yaw += (targetYaw - yaw) * follow; pitch += (targetPitch - pitch) * follow;
      headPivot.rotation.set(pitch, yaw, Math.sin(t * .45) * .010 + clamp(api.attention, 0, 1) * .018 * Math.sign(yaw || 1), 'YXZ');
      blinkAt -= elapsed;
      if (blinkAt <= 0 && blinkTime < 0) { blinkTime = 0; blinkAt = 3.2 + (Math.sin(t * 2.73) + 1) * 1.4; }
      let openness = 1;
      if (blinkTime >= 0) { blinkTime += elapsed; openness = 1 - .93 * Math.sin(Math.min(1, blinkTime / .19) * Math.PI); if (blinkTime >= .19) blinkTime = -1; }
      for (const eye of eyes) eye.scale.y = openness;
      for (const sprite of steam) {
        const phase = (t * .21 + sprite.userData.phase) % 1;
        sprite.position.set(Math.sin(t * 1.2 + sprite.userData.phase * 8) * .013 * phase, .111 + phase * .22, 0);
        sprite.scale.setScalar(.025 + phase * .065); sprite.material.opacity = Math.sin(phase * Math.PI) * .24;
      }
    },
  };
  return api;
}
