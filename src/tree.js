import * as THREE from 'three';
import { rnd, rr, srand, mesh, makeInteractive, addCircleCollider, starShape, starFlareTexture, knitTexture, radialSprite, canvasTex, state } from './util.js';
import { candyCane } from './cabin.js';
import { Batcher } from './batch.js';
import { sfxBell, sfxSoft } from './audio.js';

export const TREE = { x: 3.05, z: -2.45, H: 2.75, R: 0.92 };
export const bells = [];
export const treeState = { wobX: 0, wobZ: 0, vX: 0, vZ: 0 };

function spiralRibbon(radiusAt, height, width, edgeOffset) {
  const positions = [], uvs = [], indices = [], segments = 240;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, h = 0.2 + t * height * 0.81;
    const a = t * Math.PI * 6.6 + 0.7;
    for (const side of [-1, 1]) {
      const y = h + edgeOffset + side * width / 2;
      // Both edges follow their own canopy height; sharing the centre radius
      // left the upper edge floating and the lower edge buried in foliage.
      const r = radiusAt(y) * 1.045 + (edgeOffset ? .001 : 0);
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push((side + 1) / 2, t * 20);
    }
    if (i < segments) { const j = i * 2; indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// A short fir branchlet: paired fine needles follow a curved central shoot.
// It lies along the bough rather than pointing out as a long solid cone.
function firSprigGeometry() {
  const positions = [], indices = [], uvs = [];
  function blade(root, tip, halfWidth) {
    const direction = tip.clone().sub(root).normalize();
    const side = new THREE.Vector3(-direction.y, direction.x, 0).multiplyScalar(halfWidth);
    const middle = root.clone().lerp(tip, .46); middle.z += .002;
    const start = positions.length / 3;
    for (const p of [root, middle.clone().add(side), tip, middle.clone().sub(side)]) positions.push(...p.toArray());
    uvs.push(.5,0,0,.46,.5,1,1,.46);
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  blade(new THREE.Vector3(0,0,0),new THREE.Vector3(0,.164,.006),.0018);
  for (let row = 0; row < 7; row++) for (const sign of [-1,1]) {
    const y = .012 + row * .018, spread = .038 - row * .0024;
    blade(new THREE.Vector3(0,y,.004*Math.sin(row*.6)),
      new THREE.Vector3(sign*spread,y+.032-row*.001,.008 + (row%2)*.002),.0035);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function firSurfaceTexture(relief = false) {
  const texture = canvasTex(256,256,(c,W,H) => {
    c.fillStyle = relief ? '#727272' : '#102e22'; c.fillRect(0,0,W,H);
    for (let i = 0; i < 390; i++) {
      const x = (i*73.31)%W, y = (i*41.73)%H, lean = i%2 ? 1 : -1;
      c.strokeStyle = relief ? (i%3 ? '#868686' : '#666666') : ['#183b2c','#204531','#153527'][i%3];
      c.lineWidth = 1 + (i%3)*.25; c.beginPath(); c.moveTo(x,y);
      c.lineTo(x+lean*(3+i%5),y+8+i%7); c.stroke();
    }
  }, { repeat:[5,2],srgb:!relief,aniso:8 });
  return texture;
}

export function buildTree(room, fx) {
  srand(777);
  const g = new THREE.Group(); g.name = 'tree';
  g.position.set(TREE.x, 0, TREE.z);
  room.add(g);
  const body = new THREE.Group(); body.position.y = 0.26; g.add(body); // wobbling part
  const H = TREE.H - 0.26, R = TREE.R;
  const radiusAt = (h) => R * Math.pow(Math.max(0, 1 - h / H), 0.9) * (0.95 + 0.05 * Math.cos(h * 20));

  // woven skirt / basket base
  const basketTex = knitTexture('#b88a55'); basketTex.repeat.set(6, 1);
  const basketMat = new THREE.MeshStandardMaterial({ map: basketTex, roughness: 0.95 });
  mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.28, 32), basketMat, 0, 0.14, 0, g);
  mesh(new THREE.TorusGeometry(0.42, 0.035, 10, 32), basketMat, 0, 0.28, 0, g).rotation.x = Math.PI / 2;
  const skirtMat = new THREE.MeshStandardMaterial({ map: knitTexture('#7a2220', '#e8d3ad'), roughness: 1, side: THREE.DoubleSide });
  skirtMat.map.repeat.set(5, 1);
  const skirt = mesh(new THREE.CylinderGeometry(0.42, 0.95, 0.05, 40, 1, true), skirtMat, 0, 0.03, 0, g);
  const skirtTrim = mesh(new THREE.TorusGeometry(0.94, 0.018, 8, 64), new THREE.MeshStandardMaterial({ color: 0xd3b17a, roughness: 0.78 }), 0, 0.008, 0, g);
  skirtTrim.rotation.x = Math.PI / 2;
  // trunk
  const branchMat = new THREE.MeshStandardMaterial({ color: 0x3b2614, roughness: .9 });
  mesh(new THREE.CylinderGeometry(.022, .09, H - .04, 10), branchMat, 0, (H - .04) / 2, 0, body);

  // inner mass tiers
  const massMat = new THREE.MeshStandardMaterial({ map: firSurfaceTexture(), bumpMap: firSurfaceTexture(true), bumpScale: .003, roughness: .98 });
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const h0 = Math.pow(i / tiers, 1.05) * H * .91 + .055;
    const r = radiusAt(h0) * .82, th = H / tiers * (1.40 - i * .035), phase = i * 1.19;
    const bough = new THREE.ConeGeometry(r, th, 40, 5, true), pos = bough.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), z = pos.getZ(j), radius = Math.hypot(x, z), t = THREE.MathUtils.clamp(pos.getY(j) / th + .5, 0, 1);
      if (radius < 1e-6) continue;
      const a = Math.atan2(z, x), scallop = 1 + .045 * Math.cos(a * (11 - i) + phase);
      const curved = Math.pow(Math.max(.0001, 1 - t), .78) / Math.max(.0001, 1 - t);
      pos.setXYZ(j, x * scallop * curved, pos.getY(j) - .018 * Math.cos(a * (11 - i) + phase) * (1 - t) ** 2, z * scallop * curved);
    }
    bough.computeVertexNormals();
    const c = mesh(bough, massMat, 0, h0 + th / 2, 0, body); c.name = 'cabin-fir-bough';
  }

  // Fine overlapping sprays form the visible surface; dark inset boughs only
  // close small gaps. Preserve the old random placement stream for ornaments.
  const needleGeo = firSprigGeometry();
  const needleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .93, metalness: 0, side: THREE.DoubleSide });
  const N = 2800;
  const needles = new THREE.InstancedMesh(needleGeo, needleMat, N);
  needles.name = 'cabin-fir-sprigs';
  needles.castShadow = true; needles.receiveShadow = true;
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const basis = new THREE.Matrix4(), across = new THREE.Vector3(), along = new THREE.Vector3(), normal = new THREE.Vector3();
  const colA = new THREE.Color(0x143b2b), colB = new THREE.Color(0x2a5641), colC = new THREE.Color(0x41624d), col = new THREE.Color();
  const surface = []; // ornament coordinates remain identical to Round 2
  for (let i = 0; i < 4200; i++) {
    const hRaw = Math.pow(rnd(), 0.8) * H * 0.96;
    const tierH = H / 9, ti = Math.floor(hRaw / tierH), local = (hRaw - ti * tierH) / tierH;
    const h = ti * tierH + local * tierH;
    const r = radiusAt(h) * rr(.8,1), a = rnd() * Math.PI * 2;
    const lean = rr(-.12,.12), variation = rr(.8,1.2);
    col.copy(colA).lerp(rnd() < .5 ? colB : colC, rnd() * .85);
    if (i < N) {
      // Branchlets sit almost tangent to the drooping canopy; each individual
      // needle is only 3–5 cm, avoiding a radial hedgehog silhouette.
      const radius = radiusAt(h) * .925 + (r / Math.max(.0001,radiusAt(h)) - .8) * .10;
      v.set(Math.cos(a)*radius,h,Math.sin(a)*radius);
      across.set(-Math.sin(a),0,Math.cos(a));
      along.set(Math.cos(a)*(.42+lean),-.91,Math.sin(a)*(.42+lean)).normalize();
      normal.crossVectors(across,along).normalize();
      basis.makeBasis(across,along,normal); q.setFromRotationMatrix(basis);
      const scale = (.72 + .30 * Math.min(1,r/R)) * variation;
      s.set(scale,scale,scale); mtx.compose(v,q,s);
      needles.setMatrixAt(i,mtx); needles.setColorAt(i,col);
    }
    if (local > .5 && h > .12) surface.push({h,a,r:radiusAt(h)*1.015});
  }
  body.add(needles);

  // micro snow dust on branches
  const snowN = 900, sp = new Float32Array(snowN * 3);
  for (let i = 0; i < snowN; i++) {
    const h = rnd() * H * 0.95, a = rnd() * 6.283, r = radiusAt(h) * rr(0.75, 1.0);
    sp.set([Math.cos(a) * r, h + 0.02, Math.sin(a) * r], i * 3);
  }
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  body.add(new THREE.Points(snowG, new THREE.PointsMaterial({ color: 0xf4efe6, size: 0.012, sizeAttenuation: true, transparent: true, opacity: 0.85 })));

  // warm 2600K bulbs on spiral strings
  const BN = 240;
  const bulbGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, BN);
  const bulbPos = [];
  const bc = new THREE.Color();
  for (let i = 0; i < BN; i++) {
    const t = i / BN;
    const h = 0.12 + t * H * 0.88;
    const a = t * Math.PI * 2 * 7;
    const r = radiusAt(h) * 1.035;
    const p = new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r);
    mtx.makeTranslation(p.x, p.y, p.z); bulbs.setMatrixAt(i, mtx);
    bc.setRGB(1.0, 0.68 + rnd() * 0.08, 0.32 + rnd() * 0.06).multiplyScalar(2.4 + rnd() * 1.2);
    bulbs.setColorAt(i, bc);
    bulbPos.push(p);
  }
  body.add(bulbs);
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bulbPos), 480, 0.003, 4), new THREE.MeshStandardMaterial({ color: 0x303528, roughness: 0.85 }), 0, 0, 0, body, { cast: false });

  // A continuous velvet ribbon follows the boughs, with a narrow champagne edge.
  const velvet = new THREE.MeshStandardMaterial({ color: 0x7d2030, roughness: 0.88, side: THREE.DoubleSide });
  const ribbonGold = new THREE.MeshStandardMaterial({ color: 0xc4a064, metalness: 0.55, roughness: 0.42, side: THREE.DoubleSide });
  mesh(spiralRibbon(radiusAt, H, 0.062, 0), velvet, 0, 0, 0, body).name = 'cabin-tree-velvet-ribbon';
  for (const edge of [-1, 1]) mesh(spiralRibbon(radiusAt, H, 0.005, edge * 0.028), ribbonGold, 0, 0, 0, body);
  // a few cross-star flares on nearest bulbs (toward the room)
  const flareTex = starFlareTexture();
  const flares = [];
  const front = bulbPos.map((p, i) => ({ p, i, d: (p.x * -0.75 + p.z * 0.66) })).sort((a, b) => b.d - a.d).slice(0, 16);
  for (const f of front) {
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
    spr.position.copy(f.p); spr.scale.setScalar(rr(0.07, 0.11)); spr.userData.ph = rnd() * 6; body.add(spr); flares.push(spr);
  }
  // inner glow sprite (tree core)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialSprite('rgba(255,170,80,0.55)', 'rgba(255,120,40,0)', 256), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.28 }));
  glow.position.set(0, H * 0.4, 0); glow.scale.set(1.8, 2.6, 1); body.add(glow);

  // glass baubles
  const ballGeo = new THREE.SphereGeometry(0.055, 20, 14);
  const ballMat = new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.62, envMapIntensity: 1.4 });
  const ballCols = [0x9e2630, 0xc9a86c, 0xe8dcc4, 0x8f3043, 0x69806a];
  const balls = new THREE.InstancedMesh(ballGeo, ballMat, 58);
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.017, 0.014, 8), ribbonGold, 58);
  const branchBatch = new Batcher();
  const anchors = [];
  const meshTop = object => {
    object.updateMatrix();
    const positions = object.geometry.attributes.position, top = new THREE.Vector3(0, -Infinity, 0), point = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(object.matrix);
      if (point.y > top.y) top.copy(point);
    }
    return top;
  };
  function hangFromBranch(itemTop) {
    const anchor = itemTop.clone().add(new THREE.Vector3(0, .025, 0));
    const root = new THREE.Vector3(0, Math.min(H - .045, anchor.y + .035), 0);
    const middle = root.clone().lerp(anchor, .6).add(new THREE.Vector3(0, .018, 0));
    branchBatch.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([root, middle, anchor]), 8, .0045, 5), branchMat);
    branchBatch.add(new THREE.CylinderGeometry(.0008, .0008, .025, 4), ribbonGold, [anchor.x, anchor.y - .0125, anchor.z]);
    anchors.push({ branch: anchor.toArray(), item: itemTop.toArray() });
  }
  for (let i = 0; i < 58; i++) {
    const sfc = surface[Math.floor(rnd() * surface.length)];
    const sc = rr(0.7, 1.4) * (1 - sfc.h / H * 0.4);
    const bp = new THREE.Vector3(Math.cos(sfc.a) * sfc.r, sfc.h - 0.04, Math.sin(sfc.a) * sfc.r);
    mtx.compose(bp, q.identity(), s.set(sc, sc, sc));
    balls.setMatrixAt(i, mtx); balls.setColorAt(i, col.set(ballCols[i % ballCols.length]));
    bp.y += 0.057 * sc; mtx.compose(bp, q, s); caps.setMatrixAt(i, mtx);
    hangFromBranch(bp.clone().add(new THREE.Vector3(0, .007 * sc, 0)));
  }
  balls.castShadow = true; body.add(balls, caps);

  // candy canes
  for (let i = 0; i < 9; i++) {
    const sfc = surface[Math.floor(rnd() * surface.length)];
    const cc = candyCane(0.13);
    cc.position.set(Math.cos(sfc.a) * sfc.r, sfc.h - 0.1, Math.sin(sfc.a) * sfc.r);
    cc.rotation.y = -sfc.a + Math.PI / 2; body.add(cc);
    hangFromBranch(meshTop(cc));
  }
  // 3D snowflake ornaments
  const flakeShape = new THREE.Shape();
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r = i % 2 ? 0.018 : 0.06; i ? flakeShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : flakeShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const flakeGeo = new THREE.ExtrudeGeometry(flakeShape, { depth: 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 });
  const flakeMat = new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.3, metalness: 0.4, emissive: 0x332a20 });
  for (let i = 0; i < 9; i++) {
    const sfc = surface[Math.floor(rnd() * surface.length)];
    const f = mesh(flakeGeo, flakeMat, Math.cos(sfc.a) * (sfc.r + 0.02), sfc.h - 0.05, Math.sin(sfc.a) * (sfc.r + 0.02), body);
    f.rotation.y = -sfc.a + Math.PI / 2;
    hangFromBranch(meshTop(f));
  }
  // metal bells (detachable)
  const bellProfile = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; bellProfile.push(new THREE.Vector2(0.012 + Math.pow(t, 2.2) * 0.05 + (t > 0.9 ? (t - 0.9) * 0.08 : 0), 0.07 - t * 0.07)); }
  const bellGeo = new THREE.LatheGeometry(bellProfile, 24);
  const bellMat = new THREE.MeshStandardMaterial({ color: 0xd9ad55, metalness: 1, roughness: 0.22, side: THREE.DoubleSide, envMapIntensity: 1.5 });
  const bellAngles = [-0.4, 0.4, 1.1, -1.0, 2.0, -0.1, 0.8, -0.7, 1.6, 0.2];
  for (let i = 0; i < 10; i++) {
    const h = 0.35 + (i / 10) * H * 0.7;
    const a = Math.PI * 0.75 + bellAngles[i]; // facing room
    const r = radiusAt(h) * 0.95;
    const bell = new THREE.Group();
    mesh(bellGeo, bellMat, 0, 0, 0, bell);
    mesh(new THREE.SphereGeometry(0.012, 8, 6), bellMat, 0, 0.0, 0, bell);
    mesh(new THREE.TorusGeometry(0.01, 0.003, 6, 12), bellMat, 0, 0.075, 0, bell);
    const home = new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r);
    bell.position.copy(home);
    bell.scale.setScalar(1.15);
    body.add(bell);
    bells.push({ obj: bell, home, attached: true, parent: body, freq: 1200 + i * 90 });
    hangFromBranch(home.clone().add(new THREE.Vector3(0, .088 * 1.15, 0)));
  }
  branchBatch.build(body, 'cabin-fir-branches-and-hangers');
  body.userData.ornamentAnchors = anchors;

  // topper star
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.15, 0.065), { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  starGeo.center();
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb040, emissiveIntensity: 2.2, metalness: 0.6, roughness: 0.3 });
  const star = mesh(starGeo, starMat, 0, H + 0.1, 0, body, { cast: false });
  star.rotation.y = -0.7;
  const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: 0xffd090, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  starGlow.scale.setScalar(0.75); starGlow.position.copy(star.position); body.add(starGlow);
  const starHit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  starHit.position.copy(star.position); body.add(starHit);
  makeInteractive(starHit, '点击 · 开关全舱失重', () => fx.toggleZeroG(), { priority: 3 });

  // tree body click target
  const hit = new THREE.Mesh(new THREE.ConeGeometry(R * 0.78, H - 0.45, 12), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.3 + (H - 0.45) / 2; body.add(hit);
  makeInteractive(hit, '点击 · 摇一摇圣诞树', () => shakeTree(fx), { priority: 0 });

  addCircleCollider(TREE.x, TREE.z, 0.62, 'tree');
  return {
    group: g, body, star, starGlow, flares,
    update(t, dt) {
      // spring wobble
      const k = 40, c = 3.2;
      treeState.vX += (-k * treeState.wobX - c * treeState.vX) * dt;
      treeState.vZ += (-k * treeState.wobZ - c * treeState.vZ) * dt;
      treeState.wobX += treeState.vX * dt; treeState.wobZ += treeState.vZ * dt;
      body.rotation.x = treeState.wobX; body.rotation.z = treeState.wobZ;
      if (Math.abs(treeState.vX) + Math.abs(treeState.vZ) > 0.002) state.shadowDirty = true;
      star.rotation.y += dt * 0.4;
      starGlow.material.rotation = t * 0.2;
      starGlow.scale.setScalar(0.7 + Math.sin(t * 2.1) * 0.06);
      for (const f of flares) f.material.opacity = 0.55 + 0.4 * Math.sin(t * 2.3 + f.userData.ph);
      glow.material.opacity = 0.26 + 0.04 * Math.sin(t * 1.3);
    },
  };
}

let shakeCount = 0;
export function shakeTree(fx) {
  treeState.vX += rr(-0.9, 0.9) + 0.6; treeState.vZ += rr(-0.9, 0.9) - 0.5;
  sfxSoft();
  const attached = bells.filter((b) => b.attached);
  attached.forEach((b, i) => setTimeout(() => detachBell(b, fx), 120 + i * 170));
  shakeCount++;
}

function detachBell(b, fx) {
  if (!b.attached) return;
  const wp = new THREE.Vector3(); b.obj.getWorldPosition(wp);
  const wq = new THREE.Quaternion(); b.obj.getWorldQuaternion(wq);
  window.__app.scene.add(b.obj);
  b.obj.position.copy(wp); b.obj.quaternion.copy(wq);
  b.attached = false;
  sfxBell(b.freq, 0.18);
  const out = new THREE.Vector3(wp.x - TREE.x, 0, wp.z - TREE.z).normalize();
  fx.addBody(b.obj, {
    r: 0.05, vel: new THREE.Vector3(out.x * rr(0.4, 1.0), rr(0.2, 0.9), out.z * rr(0.4, 1.0)), bounce: 0.45, kind: 'bell',
    onBounce: (speed) => { if (speed > 1.2) sfxBell(b.freq * rr(0.98, 1.02), Math.min(0.08, speed * 0.03)); },
  });
}

export function reattachBells(fx) {
  for (const b of bells) {
    if (b.attached) continue;
    fx.removeBody(b.obj);
    b.parent.add(b.obj); b.obj.position.copy(b.home); b.obj.rotation.set(0, 0, 0);
    b.attached = true;
  }
}
