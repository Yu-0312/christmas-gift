import * as THREE from 'three';
import { Batcher } from './batch.js';
import { DOME, HULL } from './ship.js';
import { buildBoy } from './boy.js';
import { M, candyCane } from './cabin.js';
import {
  rnd, rr, srand, canvasTex, noiseSpeckle, rbox, mesh, makeInteractive, addBoxCollider, addCircleCollider,
  collisionLevel, starShape, starFlareTexture, textTexture, knitTexture,
} from './util.js';
import { sfxBell, sfxSoft } from './audio.js';

// Walkable rooftop greenhouse under the amber glass dome on the ship's spine.
export const ROOF = {
  spawn: new THREE.Vector3(DOME.x - 9.4, 0, DOME.z), spawnYaw: -Math.PI / 2, // facing +x toward the tree
};

export function buildRoof(scene, fx) {
  srand(5150);
  const FY = DOME.floorY, cx = DOME.x, cz = DOME.z, halfL = DOME.len / 2, R = DOME.r;
  const g = new THREE.Group(); g.name = 'roof'; scene.add(g);
  const B = new Batcher();

  // ---- warm timber deck (rectangle + round ends under the end caps) ----
  const deckTex = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#5a3a22'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      const v = Math.random() * 30 - 15;
      c.fillStyle = `rgb(${110 + v},${72 + v * 0.7},${42 + v * 0.5})`; c.fillRect(0, y + 1, w, 30);
      for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(40,22,10,${Math.random() * 0.18})`; c.fillRect(0, y + 2 + Math.random() * 28, w, 1); }
      c.fillStyle = 'rgba(20,10,4,0.75)'; c.fillRect(0, y, w, 2);
      const seam = Math.random() * w; c.fillRect(seam, y, 2, 32);
    }
    noiseSpeckle(c, w, h, 3000, 0.12);
  });
  deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-halfL, -R + 0.15); deckShape.lineTo(halfL, -R + 0.15);
  deckShape.absarc(halfL, 0, R - 0.15, -Math.PI / 2, Math.PI / 2, false);
  deckShape.lineTo(-halfL, R - 0.15);
  deckShape.absarc(-halfL, 0, R - 0.15, Math.PI / 2, Math.PI * 1.5, false);
  const deckGeo = new THREE.ShapeGeometry(deckShape, 24);
  const duv = deckGeo.attributes.uv; for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) / 2.2, duv.getY(i) / 2.2);
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.7, metalness: 0.05 });
  const deck = mesh(deckGeo, deckMat, cx, FY, cz, g, { cast: false });
  makeInteractive(deck, null, null, { floor: true });
  // copper edge trim
  B.add(new THREE.BoxGeometry(DOME.len, 0.06, 0.08), M.copperDark, [cx, FY + 0.03, cz - R + 0.12]);
  B.add(new THREE.BoxGeometry(DOME.len, 0.06, 0.08), M.copperDark, [cx, FY + 0.03, cz + R - 0.12]);

  // ---- raised planter beds along both sides ----
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 1 });
  const leafGeo = new THREE.SphereGeometry(0.06, 7, 5); leafGeo.scale(1, 0.3, 0.55);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, 2600); leaves.castShadow = false;
  const fruitMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
  const fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 10, 8), fruitMat, 260);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  let nl = 0, nf = 0;
  const greens = [0x2f5a2a, 0x3f6e33, 0x264a22, 0x4d7a3a];
  const beds = [];
  for (const side of [-1, 1]) {
    for (const [x0, x1] of [[-6.8, -2.6], [-1.4, 2.2], [3.8, 8.0]]) {
      const bx = cx + (x0 + x1) / 2, bw = x1 - x0, bz = cz + side * (R - 0.75);
      beds.push([bx, bz, bw]);
      B.add(rbox(bw, 0.5, 0.75, 0.05), M.walnut, [bx, FY + 0.25, bz]);
      B.add(new THREE.BoxGeometry(bw - 0.1, 0.03, 0.65), soilMat, [bx, FY + 0.512, bz]);
      B.add(new THREE.BoxGeometry(bw, 0.03, 0.03), M.amberSoft, [bx, FY + 0.08, bz - side * 0.39], [0, 0, 0], [1, 1, 1], { cast: false });
      // plants: bushes of leaves, some with little tomatoes / berries
      const clumps = Math.floor(bw * 2.2);
      for (let k = 0; k < clumps; k++) {
        const px = bx - bw / 2 + 0.25 + (k + 0.5) * ((bw - 0.5) / clumps), pz = bz + rr(-0.15, 0.15);
        const hgt = rr(0.25, 0.75), n = Math.floor(rr(30, 55));
        const base = greens[Math.floor(rnd() * greens.length)];
        for (let i = 0; i < n && nl < leaves.count; i++) {
          const t = Math.pow(rnd(), 0.7), a = rnd() * Math.PI * 2, rad = (1 - t * 0.6) * 0.2 * rnd();
          e.set(rr(-0.8, 0.8), a, rr(-0.8, 0.8)); q.setFromEuler(e);
          const sc = rr(0.8, 1.5);
          mtx.compose(new THREE.Vector3(px + Math.cos(a) * rad, FY + 0.5 + t * hgt, pz + Math.sin(a) * rad), q, new THREE.Vector3(sc, sc, sc));
          leaves.setMatrixAt(nl, mtx); leaves.setColorAt(nl, col.set(base).offsetHSL(0, 0, rr(-0.05, 0.06))); nl++;
        }
        if (rnd() < 0.45) for (let i = 0; i < 6 && nf < fruit.count; i++) {
          const a = rnd() * 6.28, rad = rr(0.08, 0.2);
          mtx.makeTranslation(px + Math.cos(a) * rad, FY + 0.55 + rnd() * hgt * 0.8, pz + Math.sin(a) * rad);
          fruit.setMatrixAt(nf, mtx); fruit.setColorAt(nf, col.set(rnd() < 0.7 ? 0xc0281e : 0xe8a23a)); nf++;
        }
      }
      collisionLevel.current = 1;
      addBoxCollider(bx - bw / 2, bz - 0.4, bx + bw / 2, bz + 0.4, 'bed-planter');
      collisionLevel.current = 0;
    }
  }
  leaves.count = nl; fruit.count = nf;
  g.add(leaves, fruit);

  // ---- centre tree (instanced needles, warm bulbs, star) ----
  const tree = new THREE.Group(); tree.position.set(cx + 1.2, FY, cz); g.add(tree);
  const TH = 2.55, TR = 0.95;
  B.add(new THREE.CylinderGeometry(0.62, 0.7, 0.32, 32), M.walnut, [cx + 1.2, FY + 0.16, cz]);
  B.add(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 32), soilMat, [cx + 1.2, FY + 0.33, cz]);
  mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0x3b2614 }), 0, 0.9, 0, tree);
  const needleGeo = new THREE.ConeGeometry(0.032, 0.22, 5); needleGeo.translate(0, 0.11, 0);
  const needles = new THREE.InstancedMesh(needleGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), 3600);
  const up = new THREE.Vector3(0, 1, 0), cA = new THREE.Color(0x173d1f), cB = new THREE.Color(0x356a30);
  const rAt = (h) => TR * Math.pow(1 - h / TH, 0.95);
  for (let i = 0; i < 3600; i++) {
    const h = 0.35 + Math.pow(rnd(), 0.8) * (TH - 0.35) * 0.97;
    const local = ((h * 3.4) % 1);
    const r = rAt(h) * (0.55 + 0.45 * local) * rr(0.8, 1.05), a = rnd() * 6.283;
    const dir = new THREE.Vector3(Math.cos(a), -0.35 - local * 0.4, Math.sin(a)).normalize();
    q.setFromUnitVectors(up, dir);
    mtx.compose(new THREE.Vector3(Math.cos(a) * r * 0.55, h, Math.sin(a) * r * 0.55), q, new THREE.Vector3(1, 0.6 + r, 1));
    needles.setMatrixAt(i, mtx); needles.setColorAt(i, col.copy(cA).lerp(cB, rnd()));
  }
  needles.castShadow = false; tree.add(needles);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 240);
  for (let i = 0; i < 240; i++) {
    const t = i / 240, h = 0.45 + t * (TH - 0.5), a = t * Math.PI * 2 * 8, r = rAt(h) * rr(0.88, 1);
    mtx.makeTranslation(Math.cos(a) * r, h, Math.sin(a) * r); bulbs.setMatrixAt(i, mtx);
    bulbs.setColorAt(i, col.setRGB(1, 0.66, 0.3).multiplyScalar(1.4 + rnd() * 0.5));
  }
  tree.add(bulbs);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 16, 12), new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.7 }), 46);
  const bc = [0x9e1b1f, 0xc9a24a, 0xe8dcc4, 0x2e5a4a];
  for (let i = 0; i < 46; i++) { const h = rr(0.5, TH - 0.4), a = rnd() * 6.28, r = rAt(h) * 0.92; mtx.makeTranslation(Math.cos(a) * r, h - 0.04, Math.sin(a) * r); balls.setMatrixAt(i, mtx); balls.setColorAt(i, col.set(bc[i % 4])); }
  tree.add(balls);
  for (let i = 0; i < 6; i++) { const h = rr(0.6, 2.0), a = rnd() * 6.28, r = rAt(h) * 0.95; const cc = candyCane(0.12); cc.position.set(Math.cos(a) * r, h - 0.08, Math.sin(a) * r); cc.rotation.y = -a + Math.PI / 2; tree.add(cc); }
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.13, 0.055), { depth: 0.035, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }); starGeo.center();
  const star = mesh(starGeo, new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb040, emissiveIntensity: 2.0, metalness: 0.6, roughness: 0.3 }), 0, TH + 0.08, 0, tree, { cast: false });
  const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: starFlareTexture(), color: 0xffd090, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
  starGlow.scale.setScalar(0.55); starGlow.position.copy(star.position); tree.add(starGlow);
  const treeHit = new THREE.Mesh(new THREE.ConeGeometry(TR * 0.8, TH - 0.3, 10), new THREE.MeshBasicMaterial({ visible: false }));
  treeHit.position.y = 0.35 + (TH - 0.3) / 2; tree.add(treeHit);
  const wob = { x: 0, v: 0 };
  makeInteractive(treeHit, '点击 · 摇一摇温室圣诞树', () => { wob.v += 1.2; [1318, 1568, 1760].forEach((f, i) => sfxBell(f, 0.08, i * 0.12)); });
  collisionLevel.current = 1; addCircleCollider(cx + 1.2, cz, 0.75, 'roof-tree'); collisionLevel.current = 0;

  // ---- string lights draped along every glass rib ----
  const ribBulbs = [];
  const ribs = 13;
  for (let i = 0; i <= ribs - 1; i++) {
    const x = cx - halfL + i * DOME.len / 12;
    for (let k = 1; k < 16; k++) {
      const a = (k / 16) * Math.PI;
      ribBulbs.push([x, FY - 0.06 + Math.sin(a) * (R - 0.12), cz + Math.cos(a) * (R - 0.12)]);
    }
  }
  // two garlands along the ridge
  for (const off of [-0.9, 0.9]) for (let k = 0; k <= 60; k++) {
    const x = cx - halfL + k * DOME.len / 60;
    const sag = Math.sin((k % 5) / 5 * Math.PI) * 0.12;
    ribBulbs.push([x, FY + Math.sqrt(R * R - off * off) - 0.2 - sag, cz + off]);
  }
  const rb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), ribBulbs.length);
  ribBulbs.forEach((p, i) => { mtx.makeTranslation(p[0], p[1], p[2]); rb.setMatrixAt(i, mtx); rb.setColorAt(i, col.setRGB(1, 0.66, 0.3).multiplyScalar(1.1 + (i % 3) * 0.15)); });
  g.add(rb);

  // ---- benches, lanterns, telescope, sign, lift hatch ----
  for (const [bx, rot] of [[cx - 3.2, 0], [cx + 5.2, 0]]) {
    for (const side of [-1, 1]) {
      const bz = cz + side * 1.35;
      B.add(rbox(1.3, 0.06, 0.4, 0.02), M.walnutLight, [bx, FY + 0.45, bz]);
      B.add(rbox(1.3, 0.35, 0.05, 0.02), M.walnutLight, [bx, FY + 0.68, bz + side * 0.2], [side * -0.15, 0, 0]);
      for (const lx of [-0.55, 0.55]) B.add(new THREE.BoxGeometry(0.05, 0.42, 0.35), M.copperDark, [bx + lx, FY + 0.21, bz]);
      collisionLevel.current = 1; addBoxCollider(bx - 0.65, bz - 0.22, bx + 0.65, bz + 0.22, 'bench'); collisionLevel.current = 0;
    }
    // knit cushion
    B.add(rbox(0.4, 0.06, 0.35, 0.025, 2), new THREE.MeshStandardMaterial({ map: knitTexture('#7d1f1c', '#e9d6b4'), roughness: 1 }), [bx - 0.3, FY + 0.5, cz - 1.35]);
  }
  const lanternGlass = new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: 0xffa050, emissiveIntensity: 1.4, roughness: 0.6 });
  const lanterns = [];
  for (const [lx, lz] of [[cx - 7.6, cz - 1.9], [cx - 7.6, cz + 1.9], [cx + 8.3, cz - 1.9], [cx + 8.3, cz + 1.9], [cx - 0.8, cz - 1.95], [cx + 3.4, cz + 1.95]]) {
    B.add(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 16), M.copperDark, [lx, FY + 0.02, lz]);
    B.add(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 16), lanternGlass, [lx, FY + 0.17, lz], [0, 0, 0], [1, 1, 1], { cast: false });
    B.add(new THREE.ConeGeometry(0.13, 0.1, 16), M.copperDark, [lx, FY + 0.35, lz]);
    lanterns.push([lx, lz]);
  }
  // greenhouse sign on the end arch
  const signTex = textTexture('深空温室 · DEEP SPACE GREENHOUSE', { w: 1024, h: 128, font: 'bold 54px sans-serif', color: '#ffbf72', bg: '#140d08', glow: 12 });
  const sign = mesh(new THREE.PlaneGeometry(2.2, 0.275), new THREE.MeshBasicMaterial({ map: signTex, color: 0xcccccc }), cx + halfL - 0.2, FY + 2.55, cz, g, { cast: false });
  sign.rotation.y = -Math.PI / 2;
  // lift hatch back down to the cabin
  const hatch = new THREE.Group(); hatch.position.set(cx - halfL - 1.6, FY, cz); g.add(hatch);
  mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 40), M.copperDark, 0, 0.03, 0, hatch);
  mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.07, 40), M.bronzeDoor, 0, 0.04, 0, hatch);
  const ring = mesh(new THREE.TorusGeometry(0.56, 0.018, 8, 48), M.amber, 0, 0.075, 0, hatch, { cast: false }); ring.rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) { const s = mesh(new THREE.BoxGeometry(0.9, 0.02, 0.05), M.copper, 0, 0.08, 0, hatch); s.rotation.y = i * Math.PI / 4; }
  const hatchHit = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.3, 16), new THREE.MeshBasicMaterial({ visible: false }));
  hatchHit.position.y = 0.1; hatch.add(hatchHit);
  makeInteractive(hatchHit, '点击 · 乘电梯回生活舱', () => window.__app?.goLevel(0));
  // railing post + panel beside the hatch
  B.add(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 10), M.copper, [cx - halfL - 1.6 + 0.75, FY + 0.5, cz - 0.6]);
  B.add(rbox(0.22, 0.3, 0.06, 0.02), M.black, [cx - halfL - 1.6 + 0.75, FY + 1.05, cz - 0.6]);
  B.add(new THREE.BoxGeometry(0.12, 0.04, 0.01), M.amber, [cx - halfL - 1.6 + 0.75, FY + 1.1, cz - 0.565], [0, 0, 0], [1, 1, 1], { cast: false });

  B.build(g, 'roof-static');

  // ---- warm light islands for the greenhouse ----
  for (const [lx, ly, lz, inten] of [[cx + 1.2, FY + 1.4, cz, 9], [cx - 6.2, FY + 2.0, cz, 8], [cx + 7.5, FY + 2.0, cz, 8], [cx - 2.0, FY + 2.2, cz, 5]]) {
    const l = new THREE.PointLight(0xffa95a, inten, 9, 2); l.position.set(lx, ly, lz); g.add(l);
  }

  // ================= hull-top deck outside the greenhouse =================
  const H = HULL, top = H.top;
  const D = new Batcher();
  // walkway plating + railings around the hull edge
  const deckPlate = new THREE.MeshStandardMaterial({ map: deckTex, color: 0x8a7a6a, roughness: 0.6, metalness: 0.4 });
  for (const [x0, x1, z0, z1] of [[cx + halfL, H.x1 - 0.4, cz - 0.9, cz + 0.9], [-6.4, H.x1 - 0.4, H.z0 + 0.5, H.z0 + 2.1], [-6.4, H.x1 - 0.4, H.z1 - 2.1, H.z1 - 0.5]]) {
    const pg = new THREE.PlaneGeometry(x1 - x0, z1 - z0); const uv = pg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 2.2, uv.getY(i) * (z1 - z0) / 2.2);
    D.add(pg, deckPlate, [(x0 + x1) / 2, top + 0.012, (z0 + z1) / 2], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false });
  }
  const railPosts = [];
  const railLine = (a, b) => {
    const len = a.distanceTo(b), n = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i <= n; i++) railPosts.push(a.clone().lerp(b, i / n));
    for (const hgt of [0.55, 1.05]) {
      const dir = b.clone().sub(a);
      const g2 = new THREE.CylinderGeometry(0.025, 0.025, len, 8);
      const q2 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      D.addM(g2, M.copper, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5).setY(top + hgt), q2, new THREE.Vector3(1, 1, 1)));
    }
    const dir = b.clone().sub(a);
    const q3 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    D.addM(new THREE.CylinderGeometry(0.012, 0.012, len, 6), M.amber, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5).setY(top + 1.08), q3, new THREE.Vector3(1, 1, 1)), { cast: false });
  };
  const edge = 0.35;
  railLine(new THREE.Vector3(-6.4, 0, H.z0 + edge), new THREE.Vector3(H.x1 - edge, 0, H.z0 + edge));
  railLine(new THREE.Vector3(-6.4, 0, H.z1 - edge), new THREE.Vector3(H.x1 - edge, 0, H.z1 - edge));
  railLine(new THREE.Vector3(H.x1 - edge, 0, H.z0 + edge), new THREE.Vector3(H.x1 - edge, 0, H.z1 - edge));
  railLine(new THREE.Vector3(H.x0 + edge, 0, H.z0 + edge), new THREE.Vector3(-21.6, 0, H.z0 + edge));
  railLine(new THREE.Vector3(H.x0 + edge, 0, H.z1 - edge), new THREE.Vector3(-21.6, 0, H.z1 - edge));
  railLine(new THREE.Vector3(H.x0 + edge, 0, H.z0 + edge), new THREE.Vector3(H.x0 + edge, 0, H.z1 - edge));
  for (const p of railPosts) D.add(new THREE.CylinderGeometry(0.035, 0.04, 1.1, 10), M.copperDark, [p.x, top + 0.55, p.z]);
  // glowing bollards along the walkways
  const bollardGlow = new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: 0xffa050, emissiveIntensity: 1.6, roughness: 0.6 });
  for (let x = -4; x < H.x1 - 1; x += 3.2) for (const z of [H.z0 + 1.0, H.z1 - 1.0]) {
    D.add(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 14), M.copperDark, [x, top + 0.2, z]);
    D.add(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 14), bollardGlow, [x, top + 0.36, z], [0, 0, 0], [1, 1, 1], { cast: false });
  }
  // deck equipment (each with a collider): vents, crates, a small dish
  const props = [[-3.2, H.z1 - 3.2, 1.0, 0.6, 1.4], [16.5, H.z1 - 3.0, 1.6, 0.9, 1.0], [17.2, H.z0 + 3.0, 1.2, 0.7, 1.2], [-4.0, H.z0 + 3.1, 1.4, 0.5, 0.9]];
  collisionLevel.current = 1;
  for (const [px, pz, w, hgt, d] of props) {
    D.add(rbox(w, hgt, d, 0.05), M.module, [px, top + hgt / 2, pz]);
    for (let k = 0; k < 4; k++) D.add(new THREE.BoxGeometry(w * 0.8, 0.02, 0.03), M.black, [px, top + hgt * 0.3 + k * hgt * 0.15, pz + d / 2 + 0.005]);
    addBoxCollider(px - w / 2 - 0.05, pz - d / 2 - 0.05, px + w / 2 + 0.05, pz + d / 2 + 0.05, 'deck-prop');
  }
  // dish antenna
  D.add(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 12), M.steel, [18.3, top + 0.6, cz + 2.4]);
  D.add(new THREE.SphereGeometry(0.75, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), M.copper, [18.3, top + 1.35, cz + 2.4], [-2.2, 0.3, 0]);
  addCircleCollider(18.3, cz + 2.4, 0.5, 'dish');
  collisionLevel.current = 0;

  // brass telescope on a little observation platform at the port rail, aimed at Earth
  const tx = cx - 1.5, tz = H.z0 + 1.35;
  D.add(new THREE.CylinderGeometry(0.75, 0.8, 0.08, 32), M.copperDark, [tx, top + 0.04, tz]);
  D.add(new THREE.TorusGeometry(0.76, 0.015, 6, 40), M.amber, [tx, top + 0.085, tz], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false });
  const tele = new THREE.Group(); tele.position.set(tx, top + 0.08, tz); g.add(tele);
  for (let i = 0; i < 3; i++) {
    const a2 = i * 2.094;
    const leg = mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.12, 8), M.copperDark, Math.sin(a2) * 0.15, 0.53, -Math.cos(a2) * 0.15, tele);
    leg.rotation.set(-Math.cos(a2) * 0.26, 0, -Math.sin(a2) * 0.26);
  }
  mesh(new THREE.SphereGeometry(0.045, 16, 12), M.copper, 0, 1.08, 0, tele);
  const earthDir = new THREE.Vector3(0, 50, -480).sub(new THREE.Vector3(tx, top + 1.1, tz)).normalize();
  const tube = new THREE.Group(); tube.position.y = 1.1; tele.add(tube);
  tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), earthDir);
  const tubeMesh = mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.95, 24), M.copper, 0, 0, -0.12, tube); tubeMesh.rotation.x = Math.PI / 2;
  mesh(new THREE.TorusGeometry(0.073, 0.013, 8, 24), M.copperDark, 0, 0, -0.6, tube);
  mesh(new THREE.TorusGeometry(0.06, 0.01, 8, 24), M.copperDark, 0, 0, 0.1, tube);
  mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 12), M.black, 0, 0, 0.41, tube).rotation.x = Math.PI / 2;
  const teleHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), new THREE.MeshBasicMaterial({ visible: false })); teleHit.position.y = 0.7; tele.add(teleHit);
  makeInteractive(teleHit, '点击 · 用望远镜看看地球', () => {
    sfxSoft(); fx.toast('🔭 望远镜对准了地球 · 今晚是平安夜');
    window.__app?.player.lookAt(new THREE.Vector3(0, 50, -480));
  });
  collisionLevel.current = 1; addCircleCollider(tx, tz, 0.45, 'tele'); collisionLevel.current = 0;
  D.build(g, 'roof-deck');

  // ================= the boy on the bench =================
  const boy = buildBoy();
  const benchX = cx - 3.2, benchZ = cz + 1.35;
  boy.root.position.set(benchX - 0.3, FY + 0.48, benchZ - 0.04);
  boy.root.rotation.y = Math.PI; // facing -z: across the aisle, out through the glass toward Earth
  g.add(boy.root);
  const seat = { pos: new THREE.Vector3(benchX + 0.34, FY + 0.48 + 0.74, benchZ - 0.02), yaw: 0.12, pitch: 0.1 };
  makeInteractive(boy.hit, '点击 · 坐到他身边', () => window.__app?.sitBeside(seat), { priority: 2 });

  // ================= colliders for the rooftop level =================
  collisionLevel.current = 1;
  // hull edge (railings) and the raised bridge block
  addBoxCollider(-80, -80, 80, H.z0 + 0.6, 'hull-edge');
  addBoxCollider(-80, H.z1 - 0.6, 80, 80, 'hull-edge');
  addBoxCollider(-80, -80, H.x0 + 0.6, 80, 'hull-edge');
  addBoxCollider(H.x1 - 0.6, -80, 80, 80, 'hull-edge');
  addBoxCollider(-21.5, -1.4, -6.55, 10.4, 'bridge');
  // greenhouse glass: long side walls
  addBoxCollider(cx - halfL, cz - R - 0.12, cx + halfL + 0.1, cz - R + 0.42, 'glass');
  addBoxCollider(cx - halfL, cz + R - 0.42, cx + halfL + 0.1, cz + R + 0.12, 'glass');
  // -x rounded cap: ring of small circles approximates the curved glass
  for (let a = Math.PI / 2; a <= Math.PI * 1.5 + 1e-3; a += 0.12) addCircleCollider(cx - halfL + Math.cos(a) * (R - 0.15), cz + Math.sin(a) * (R - 0.15), 0.22, 'glass');
  // +x flat end wall with an open doorway
  addBoxCollider(cx + halfL - 0.12, cz - R - 0.12, cx + halfL + 0.12, cz - DOME.doorHalf + 0.05, 'glass');
  addBoxCollider(cx + halfL - 0.12, cz + DOME.doorHalf - 0.05, cx + halfL + 0.12, cz + R + 0.12, 'glass');
  collisionLevel.current = 0;

  return {
    group: g,
    boy, seat,
    update(t, dt, viewer) {
      boy.update(t, dt, viewer);
      wob.v += (-30 * wob.x - 2.5 * wob.v) * dt; wob.x += wob.v * dt;
      tree.rotation.z = wob.x * 0.06; tree.rotation.x = wob.x * 0.03;
      star.rotation.y += dt * 0.4;
      starGlow.material.rotation = t * 0.2;
    },
  };
}
