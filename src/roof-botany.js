import * as THREE from 'three';
import { Batcher } from './batch.js';
import { rnd, rr, canvasTex } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A leaf grows from the origin along +Y. Its cupped blade has a real midrib
// and gently drooping tip; it is not a detached ellipsoid.
function leafGeometry(kind) {
  const rows = kind === 'rosemary' ? 4 : kind === 'petal' ? 16 : 14, cols = kind === 'rosemary' ? 2 : 8;
  const positions = [], uv = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    let width = Math.pow(Math.sin(Math.PI * t), kind === 'petal' ? .52 : kind === 'eucalyptus' ? .6 : .85);
    if (kind === 'petal') width *= .62 + .38 * t;
    if (kind === 'holly') width *= .82 + .18 * Math.cos(t * Math.PI * 8);
    width = Math.max(.006, width);
    for (let i = 0; i <= cols; i++) {
      const s = i / cols * 2 - 1;
      positions.push(s * width, t, Math.sin(t * Math.PI) * (.14 + s * s * .16) - .19 * t * t);
      uv.push(i / cols, t);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

function addStem(batch, points, radius, material, segments = 6) {
  const curve = new THREE.CatmullRomCurve3(points);
  batch.add(new THREE.TubeGeometry(curve, segments, radius, radius <= .003 ? 3 : 5, false), material);
  return curve;
}

function instanceSet(geometry, material) {
  const matrices = [], colors = [];
  return {
    add(position, quaternion, scale, color) {
      matrices.push(new THREE.Matrix4().compose(position, quaternion, scale));
      colors.push(new THREE.Color(color));
    },
    build(parent, name) {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, colors[i]); });
      mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = true;
      mesh.computeBoundingBox(); mesh.computeBoundingSphere(); parent.add(mesh);
      return mesh;
    },
  };
}

/** Six planted beds share five leaf/flower draw calls and one berry draw call. */
export function buildWinterPlanting(parent, beds, { soil, metal }) {
  const group = new THREE.Group(); group.name = 'roof-winter-planting'; parent.add(group);
  const B = new Batcher();
  const stem = new THREE.MeshStandardMaterial({ color: 0x536b59, roughness: .96 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x73654d, roughness: .95 });
  const vein = new THREE.MeshStandardMaterial({ color: 0xabc2af, roughness: 1 });
  const pollen = new THREE.MeshStandardMaterial({ color: 0xcfb76d, roughness: .8 });
  const potMat = new THREE.MeshPhysicalMaterial({ color: 0xb9c9bd, roughness: .47, metalness: 0, clearcoat: .18, clearcoatRoughness: .48 });
  const leafTexture = canvasTex(128, 256, (c, w, h) => {
    c.fillStyle = '#dce3db'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#bac8ba'; c.lineWidth = 1;
    for (let n = 1; n < 10; n++) for (const side of [-1, 1]) { c.beginPath(); c.moveTo(w / 2, n * 23); c.quadraticCurveTo(w / 2 + side * 20, n * 23 - 10, w / 2 + side * 55, n * 23 - 25); c.stroke(); }
    c.strokeStyle = '#edf0e5'; c.lineWidth = 2; c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke();
  });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: leafTexture, roughness: .87, side: THREE.DoubleSide });
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, side: THREE.DoubleSide });
  const sets = Object.fromEntries(['eucalyptus', 'rosemary', 'holly', 'basal', 'petal'].map(kind => [kind, instanceSet(leafGeometry(kind), kind === 'petal' ? petalMat : leafMat)]));
  const berries = instanceSet(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .45 }));
  const identity = new THREE.Quaternion();
  const attachments = [];

  function blade(kind, base, direction, length, halfWidth, color, normalHint = UP) {
    const along = direction.clone().normalize();
    let across = new THREE.Vector3().crossVectors(along, normalHint);
    if (across.lengthSq() < .001) across.crossVectors(along, V(0, 0, 1));
    across.normalize();
    const normal = new THREE.Vector3().crossVectors(across, along).normalize();
    const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, normal));
    sets[kind].add(base, rotation, V(halfWidth, length, length), color);
    return { along, normal };
  }

  function leafPair(kind, curve, t, angle, length, width, color, ribs = false) {
    const junction = curve.getPoint(t);
    for (const side of [-1, 1]) {
      const direction = V(Math.cos(angle) * side, .13 + t * .17 + Math.sin(angle * 2.1) * .075, Math.sin(angle) * side).normalize();
      const base = junction.clone().addScaledVector(direction, .018);
      addStem(B, [junction, junction.clone().lerp(base, .5), base], .0025, stem, 2);
      const { along, normal } = blade(kind, base, direction, length, width, color);
      if (ribs) {
        // Follow the actual cupped midline; a straight three-point rib lifted
        // away from the drooping blade near its tip in oblique close views.
        const rib = Array.from({ length: 13 }, (_, i) => {
          const u = i / 12 * .90;
          return base.clone().addScaledVector(along, length * u)
            .addScaledVector(normal, length * (Math.sin(u * Math.PI) * .14 - .19 * u * u) + .0007);
        });
        addStem(B, rib, .00085, vein, 16);
      }
      attachments.push({ kind, junction: junction.toArray(), base: base.toArray() });
    }
  }

  function eucalyptus(base, height, phase) {
    for (let s = 0; s < 3; s++) {
      const a = phase + s * 2.35, h = height * (s === 0 ? 1 : .77 + s * .045);
      const lean = .09 + s * .025;
      const tip = base.clone().add(V(Math.cos(a) * lean, h, Math.sin(a) * lean));
      const curve = addStem(B, [base, base.clone().add(V(Math.cos(a) * lean * .20, h * .44, Math.sin(a) * lean * .20)), tip], .006 - s * .0008, wood, 9);
      for (let n = 0; n < 6; n++) {
        const t = .16 + n * .145, size = (1 - t * .42) * rr(.17, .205);
        leafPair('eucalyptus', curve, t, a + n * Math.PI * .52, size, size * .43, [0x7b9d96, 0x91aca1, 0x698f8b][(n + s) % 3], n % 2 === 0);
      }
    }
  }

  function rosemary(base, height, phase) {
    for (let s = 0; s < 5; s++) {
      const a = phase + s * 2.4, reach = .075 + (s % 2) * .025, h = height * rr(.78, 1);
      const curve = addStem(B, [base, base.clone().add(V(Math.cos(a) * reach * .45, h * .55, Math.sin(a) * reach * .45)), base.clone().add(V(Math.cos(a) * reach, h, Math.sin(a) * reach))], .0037, stem, 5);
      for (let n = 0; n < 6; n++) leafPair('rosemary', curve, .20 + n * .135, a + n * .38, rr(.065, .085), .007, n % 2 ? 0x446b64 : 0x2c5048);
    }
  }

  function holly(base, phase) {
    for (let s = 0; s < 3; s++) {
      const a = phase + s * 2.3, h = .40 + s * .045;
      const curve = addStem(B, [base, base.clone().add(V(Math.cos(a) * .025, h * .45, Math.sin(a) * .025)), base.clone().add(V(Math.cos(a) * .11, h, Math.sin(a) * .11))], .005, wood, 7);
      for (let n = 0; n < 4; n++) leafPair('holly', curve, .27 + n * .2, a + n * 1.15, .14 - n * .012, .040 - n * .003, n % 2 ? 0x315d4a : 0x214b40, n === 1);
      const node = curve.getPoint(.76);
      for (let n = 0; n < 4; n++) {
        const angle = a + n * 1.7;
        const center = node.clone().add(V(Math.cos(angle) * .034, -.012 + n * .009, Math.sin(angle) * .034));
        addStem(B, [node, node.clone().lerp(center, .5), center], .002, stem, 2);
        berries.add(center, identity, V(.023, .025, .023), n % 2 ? 0xa83135 : 0xbd4340);
        B.add(new THREE.SphereGeometry(.0035, 6, 4), wood, center.clone().add(V(0, .024, 0)).toArray(), [0, 0, 0], [1, .4, 1]);
      }
    }
  }

  function whiteFlowers(base, phase) {
    for (let n = 0; n < 5; n++) {
      const a = phase + n * 1.3;
      blade('basal', base, V(Math.cos(a), .45, Math.sin(a)), .15, .034, n % 2 ? 0x47756b : 0x527e70);
    }
    for (let s = 0; s < 3; s++) {
      const a = phase + s * 2.2, h = .25 + s * .045;
      const top = base.clone().add(V(Math.cos(a) * .075, h, Math.sin(a) * .075));
      addStem(B, [base, base.clone().lerp(top, .5).add(V(0, .025, 0)), top], .0035, stem, 6);
      const normal = V(Math.cos(a) * .35, .9, Math.sin(a) * .35).normalize();
      const xAxis = new THREE.Vector3().crossVectors(normal, V(0, 0, 1)).normalize();
      const zAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
      for (let p = 0; p < 5; p++) {
        const angle = p * Math.PI * 2 / 5;
        const radial = xAxis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(zAxis, Math.sin(angle)).addScaledVector(normal, .15);
        blade('petal', top, radial, .062, .030, p % 2 ? 0xf7f4e9 : 0xe7eee5, normal);
      }
      B.add(new THREE.SphereGeometry(.013, 10, 6), pollen, top.clone().addScaledVector(normal, .01).toArray(), [0, 0, 0], [1, .7, 1]);
      // Small, connected stamens give the flower a centre without a large
      // featureless bead. Shared materials remain batched across all beds.
      for (let n = 0; n < 7; n++) {
        const a = n / 7 * Math.PI * 2;
        const root = top.clone().addScaledVector(xAxis, Math.cos(a) * .013)
          .addScaledVector(zAxis, Math.sin(a) * .013);
        const tip = root.clone().addScaledVector(normal, .016);
        addStem(B, [root, root.clone().lerp(tip, .5), tip], .0008, pollen, 2);
        B.add(new THREE.SphereGeometry(.0022, 6, 4), pollen, tip.toArray());
      }
    }
  }

  const potProfile = [[.105, 0], [.12, .018], [.15, .19], [.167, .205], [.17, .23], [.151, .238], [.142, .214], [.13, .035], [.105, .025], [.105, 0]];
  const potGeo = new THREE.LatheGeometry(potProfile.map(p => new THREE.Vector2(...p)), 40);
  const pebble = new THREE.IcosahedronGeometry(.017, 0);
  for (const [index, bed] of beds.entries()) {
    const { x, z, width, soilY, side } = bed;
    const count = 8;
    for (let k = 0; k < count; k++) {
      const px = x - width / 2 + .30 + k * (width - .60) / (count - 1) + Math.sin(k * 2.4 + index) * .045;
      const phase = index * 1.27 + k * 2.4;
      const base = V(px, soilY, z - side * (.03 + Math.sin(k * 1.8 + index) * .11));
      if (k === 3) {
        B.add(potGeo, potMat, base.toArray());
        B.add(new THREE.TorusGeometry(.159, .007, 6, 28), metal, [base.x, base.y + .225, base.z], [Math.PI / 2, 0, 0]);
        B.add(new THREE.CylinderGeometry(.142, .142, .018, 24), soil, [base.x, base.y + .205, base.z]);
        eucalyptus(base.clone().add(V(0, .214, 0)), .76, phase);
      } else if (k === 0 || k === 7) eucalyptus(base, (k === 0 ? .71 : .59) + (index % 3) * .035, phase);
      else if (k === 1 || k === 5) rosemary(base, .29 + (index % 2) * .035, phase);
      else if (k === 4) holly(base, phase);
      else whiteFlowers(base, phase);
    }
    for (let n = 0; n < 26; n++) B.add(pebble, n % 3 ? soil : wood, [x + rr(-width / 2 + .13, width / 2 - .13), soilY + .004, z + rr(-.25, .25)], [rnd(), rnd(), rnd()], [rr(.8, 1.8), .38, rr(.7, 1.3)], { cast: false });
  }
  for (const [kind, set] of Object.entries(sets)) set.build(group, `roof-${kind}-leaves`);
  berries.build(group, 'roof-holly-berries');
  B.build(group, 'roof-botany-stems-and-pots');
  group.userData.leafAttachments = attachments;
  return group;
}

// A flattened thirteen-needle fan: connected tapered needles, with thickness and
// outward normals. It reads as a small twig rather than a long conical spike.
function firSprayGeometry() {
  const p = [], idx = [];
  const needle = (base, tip, width) => {
    const dir = tip.clone().sub(base).normalize(), side = new THREE.Vector3(-dir.y, dir.x, 0).multiplyScalar(width);
    const a = base.clone().add(side), b = base.clone().sub(side), c = base.clone().add(V(0, 0, .0025)), k = p.length / 3;
    for (const v of [a, b, c, tip]) p.push(v.x, v.y, v.z);
    idx.push(k, k+3, k+1, k, k+2, k+3, k+1, k+3, k+2, k, k+1, k+2);
  };
  needle(V(0, 0, 0), V(0, .118, 0), .003);
  for (let i = 0; i < 6; i++) for (const side of [-1, 1]) needle(V(0, .012 + i * .015, 0), V(side * (.037 - i * .0035), .052 + i * .015, 0), .003);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}

/** Full, scalloped fir boughs. The same envelope anchors the wire and bulbs. */
export function buildWinterFir(tree, { height = 2.55, radius = .95 } = {}) {
  const B = new Batcher(), scaleY = height / 2.55;
  const bark = new THREE.MeshStandardMaterial({ color: 0x5f4b32, roughness: .95 });
  const colors = [0x2b5546, 0x315e4b, 0x3a6852];
  const firTexture = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#6b8170'; c.fillRect(0, 0, w, h);
    for (let n = 0; n < 1800; n++) { const x = rnd() * w, y = rnd() * h; c.strokeStyle = n % 3 ? 'rgba(30,61,42,.12)' : 'rgba(239,247,219,.18)'; c.lineWidth = .6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + rr(-5, 5), y - rr(3, 11)); c.stroke(); }
  });
  firTexture.wrapS = firTexture.wrapT = THREE.RepeatWrapping; firTexture.repeat.set(4, 2);
  const foliage = colors.map(color => new THREE.MeshStandardMaterial({ color, map: firTexture, bumpMap: firTexture, bumpScale: .002, roughness: 1 }));
  const needles = instanceSet(new THREE.ConeGeometry(.011, .125, 4).translate(0, .0625, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }));
  const sprays = instanceSet(firSprayGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide }));
  const tiers = [.65, .98, 1.30, 1.62, 1.93, 2.20].map((y, i) => ({
    y: y * scaleY, h: [.64, .60, .56, .51, .43, .35][i] * scaleY,
    r: radius * [1, .84, .68, .52, .36, .19][i],
    branches: 12 - i, phase: i * 1.18,
  }));
  const profile = [[-.22, .14], [-.13, .68], [-.04, .93], [.10, .88], [.30, .72], [.56, .44], [1, .012]];
  const modulation = (tier, a) => 1 + .13 * Math.cos(a * tier.branches + tier.phase) + .045 * Math.sin(a * 3 + tier.phase);
  const tips = [];
  for (const [level, tier] of tiers.entries()) {
    const p = [], uv = [], indices = [], seg = 72;
    for (const [y, r] of profile) for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2, radial = tier.r * r * modulation(tier, a);
      p.push(Math.cos(a) * radial, tier.y + tier.h * y, Math.sin(a) * radial); uv.push(j / seg, y);
    }
    for (let i = 0; i < profile.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(indices); geo.computeVertexNormals();
    geo.scale(.88, 1, .88);
    B.add(geo, foliage[level % foliage.length]);
    // Short sprays emerge from the bough surface, breaking up the smooth core.
    // Each starts slightly inside the envelope so the roots cannot float.
    for (let spray = 0; spray < 1000 - level * 90; spray++) {
      const angle = spray * 2.399963 + level, u = rr(-.11, .86);
      let ring = 0;
      while (ring < profile.length - 2 && u > profile[ring + 1][0]) ring++;
      const [y0, r0] = profile[ring], [y1, r1] = profile[ring + 1];
      const reach = tier.r * THREE.MathUtils.lerp(r0, r1, (u - y0) / (y1 - y0)) * modulation(tier, angle);
      const root = V(Math.cos(angle) * (reach * .89 - .007), tier.y + tier.h * u, Math.sin(angle) * (reach * .89 - .007));
      const direction = V(Math.cos(angle) * .48, -.85 + .10 * Math.sin(angle * 4), Math.sin(angle) * .48).normalize();
      const across = V(-Math.sin(angle), 0, Math.cos(angle)), normal = across.clone().cross(direction).normalize();
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, direction, normal)), size = rr(.82, 1.1) * (1 - level * .06);
      sprays.add(root, q, V(size, size, size), colors[(spray + level) % colors.length]);
    }
    for (let b = 0; b < tier.branches; b++) {
      const a = (b * Math.PI * 2 - tier.phase) / tier.branches;
      const reach = tier.r * modulation(tier, a);
      const tip = V(Math.cos(a) * reach, tier.y - tier.h * .10, Math.sin(a) * reach);
      const curve = addStem(B, [V(0, tier.y + tier.h * .36, 0), V(Math.cos(a) * reach * .54, tier.y + tier.h * .14, Math.sin(a) * reach * .54), tip], .011 - level * .0012, bark, 8);
      tips.push({ point: tip, angle: a, tier: level });
      for (let node = 1; node <= 7; node++) {
        const t = node / 8, junction = curve.getPoint(t);
        for (const side of [-1, 1]) {
          const sideAngle = a + side * .73, length = (.10 + (1 - t) * .13) * (1 - level * .065);
          const twigTip = junction.clone().add(V(Math.cos(sideAngle) * length, .03, Math.sin(sideAngle) * length));
          const twig = addStem(B, [junction, junction.clone().lerp(twigTip, .55).add(V(0, .013, 0)), twigTip], .0026, foliage[(level + 1) % 3], 3);
          for (let n = 0; n < 3; n++) for (const fan of [-1, 0, 1]) {
            const origin = twig.getPoint((n + .4) / 3.4);
            const dir = V(Math.cos(sideAngle + fan * .7), .35 + (n % 2) * .3, Math.sin(sideAngle + fan * .7)).normalize();
            const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
            const size = rr(.65, 1.05) * (1 - level * .055);
            needles.add(origin, q, V(size, size, size), colors[(n + node + level) % colors.length]);
          }
        }
      }
    }
  }
  B.add(new THREE.CylinderGeometry(.022, .075, height - .33, 12), bark, [0, (height + .33) / 2, 0]);
  const meshes = B.build(tree, 'roof-fir-boughs');
  needles.build(tree, 'roof-fir-needles');
  sprays.build(tree, 'roof-fir-short-sprays');
  const surfaceRadius = (heightAt, angle) => {
    let radiusAt = 0;
    for (const tier of tiers) for (let i = 0; i < profile.length - 1; i++) {
      const [y0, r0] = profile[i], [y1, r1] = profile[i + 1];
      const h0 = tier.y + y0 * tier.h, h1 = tier.y + y1 * tier.h;
      if (heightAt >= h0 && heightAt <= h1) radiusAt = Math.max(radiusAt, tier.r * THREE.MathUtils.lerp(r0, r1, (heightAt - h0) / (h1 - h0)) * modulation(tier, angle));
    }
    return radiusAt;
  };
  return { tips, surfaceRadius, meshes };
}
