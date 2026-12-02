import * as THREE from 'three';
import { Batcher } from './batch.js';
import { DOME, HULL, antennaDishGeometry } from './ship.js';
import { buildBoy } from './boy.js';
import { M, candyCane } from './cabin.js';
import { buildWinterPlanting, buildWinterFir } from './roof-botany.js';
import { buildRoofTerrace } from './roof-terrace.js';
import { ROOFTOP_SEATS } from './roof-layout.js';
import { tr } from './i18n.js';
import {
  srand, canvasTex, noiseSpeckle, rbox, mesh, makeInteractive, addBoxCollider, addCircleCollider,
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

  // ---- warm timber deck (flat east exit, rounded west glass cap) ----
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
  deckShape.lineTo(halfL, R - .15);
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
  const soilTexture = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#45372a'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1700; i++) { const v = 35 + Math.random() * 50; c.fillStyle = `rgb(${v},${v * .80},${v * .61})`; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
  }); soilTexture.wrapS = soilTexture.wrapT = THREE.RepeatWrapping; soilTexture.repeat.set(5, 2);
  const soilMat = new THREE.MeshStandardMaterial({ map: soilTexture, color: 0xb5a597, roughness: 1 });
  const mtx = new THREE.Matrix4(), col = new THREE.Color();
  const beds = [];
  for (const side of [-1, 1]) {
    for (const [x0, x1] of [[-6.8, -2.6], [-1.4, 2.2], [3.8, 8.0]]) {
      const bx = cx + (x0 + x1) / 2, bw = x1 - x0, bz = cz + side * (R - 0.75);
      beds.push({ x: bx, z: bz, width: bw, side, soilY: FY + .49 });
      // Separate timber walls, recessed soil, brass lips and grounded feet.
      B.add(rbox(bw - .08, .08, .66, .018), M.walnut, [bx, FY + .12, bz]);
      for (const dz of [-.345, .345]) {
        B.add(rbox(bw, .39, .06, .016), M.walnut, [bx, FY + .315, bz + dz]);
        B.add(rbox(bw + .015, .026, .075, .008), M.copper, [bx, FY + .514, bz + dz]);
        B.add(new THREE.BoxGeometry(bw - .08, .012, .005), M.copperDark, [bx, FY + .30, bz + dz + Math.sign(dz) * .032]);
      }
      for (const dx of [-bw / 2 + .035, bw / 2 - .035]) {
        B.add(rbox(.07, .39, .64, .012), M.walnut, [bx + dx, FY + .315, bz]);
        B.add(rbox(.08, .026, .74, .008), M.copper, [bx + dx, FY + .514, bz]);
        B.add(new THREE.ShapeGeometry(starShape(.025, .011)), M.copper, [bx + dx, FY + .335, bz - side * .379], [0, side < 0 ? 0 : Math.PI, 0], [1, 1, 1], { cast: false });
        for (const dz of [-.29, .29]) {
          B.add(rbox(.07, .12, .07, .01), M.copperDark, [bx + dx, FY + .06, bz + dz]);
          B.add(new THREE.SphereGeometry(.012, 8, 6), M.copper, [bx + dx, FY + .43, bz + Math.sign(dz) * .378], [0, 0, 0], [1, 1, .35]);
        }
      }
      B.add(new THREE.BoxGeometry(bw - .14, .06, .63), soilMat, [bx, FY + .46, bz]);
      B.add(new THREE.BoxGeometry(bw, 0.03, 0.03), M.amberSoft, [bx, FY + 0.08, bz - side * 0.39], [0, 0, 0], [1, 1, 1], { cast: false });
      collisionLevel.current = 1;
      addBoxCollider(bx - bw / 2, bz - 0.4, bx + bw / 2, bz + 0.4, 'bed-planter');
      collisionLevel.current = 0;
    }
  }
  buildWinterPlanting(g, beds, { soil: soilMat, metal: M.copper });

  // ---- centre tree (instanced needles, warm bulbs, star) ----
  const tree = new THREE.Group(); tree.name = 'roof-christmas-tree'; tree.position.set(cx + 1.2, FY, cz); g.add(tree);
  const TH = 2.55, TR = 0.95;
  B.add(new THREE.CylinderGeometry(0.62, 0.7, 0.32, 32), M.walnut, [cx + 1.2, FY + 0.16, cz]);
  B.add(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 32), soilMat, [cx + 1.2, FY + 0.33, cz]);
  for (const h of [.055, .285]) B.add(new THREE.TorusGeometry(h < .1 ? .684 : .636, .014, 6, 40), M.copper, [cx + 1.2, FY + h, cz], [Math.PI / 2, 0, 0]);
  const fir = buildWinterFir(tree, { height: TH, radius: TR });
  const garlandPoints = [];
  for (let i = 0; i <= 360; i++) {
    const t = i / 360, h = .64 + t * 1.78, a = t * Math.PI * 2 * 5;
    const r = fir.surfaceRadius(h, a) + .014;
    garlandPoints.push(new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r));
  }
  const cable = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(garlandPoints), 360, .004, 5, false), new THREE.MeshStandardMaterial({ color: 0x354b39, roughness: .7 }), 0, 0, 0, tree, { cast: false });
  cable.name = 'roof-tree-light-cable';
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 144);
  bulbs.name = 'roof-tree-lights';
  for (let i = 0; i < bulbs.count; i++) {
    const p = garlandPoints[Math.round(i / (bulbs.count - 1) * 360)];
    mtx.makeTranslation(p.x, p.y, p.z); bulbs.setMatrixAt(i, mtx);
    bulbs.setColorAt(i, col.setRGB(1, .78, .49).multiplyScalar(1.12 + (i % 3) * .10));
  }
  tree.add(bulbs);
  const ornamentTips = fir.tips.filter((tip, i) => tip.tier < 5 && i % 2 === 0);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .28, metalness: .52 }), ornamentTips.length);
  balls.name = 'roof-tree-ornaments';
  const bc = [0x9e1b1f, 0xc9a24a, 0xe8dcc4, 0x2e5a4a];
  const ornaments = new Batcher();
  ornamentTips.forEach(({ point }, i) => {
    mtx.makeTranslation(point.x, point.y - .082, point.z); balls.setMatrixAt(i, mtx); balls.setColorAt(i, col.set(bc[i % 4]));
    ornaments.add(new THREE.CylinderGeometry(.0015, .0015, .040, 4), M.copper, [point.x, point.y - .020, point.z]);
    ornaments.add(new THREE.CylinderGeometry(.012, .013, .010, 8), M.copper, [point.x, point.y - .040, point.z]);
  });
  tree.add(balls);
  ornaments.build(tree, 'roof-tree-ornament-hooks');
  for (let i = 0; i < 6; i++) { const { point, angle } = fir.tips[3 + i * 7]; const cc = candyCane(0.12); cc.position.copy(point).add(new THREE.Vector3(0, -.10, 0)); cc.rotation.y = -angle + Math.PI / 2; tree.add(cc); }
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
    const wirePoints = Array.from({ length: 33 }, (_, n) => {
      const a = n / 32 * Math.PI;
      return new THREE.Vector3(x, FY - .06 + Math.sin(a) * (R - .12), cz + Math.cos(a) * (R - .12));
    });
    B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePoints), 40, .0045, 4), M.copperDark, [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false });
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
  for (const off of [-.9, .9]) {
    const cord = Array.from({ length: 121 }, (_, k) => {
      const u = k / 2, sag = Math.sin((u % 5) / 5 * Math.PI) * .12;
      return new THREE.Vector3(cx - halfL + u * DOME.len / 60, FY + Math.sqrt(R * R - off * off) - .2 - sag, cz + off);
    });
    B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord), 180, .004, 4), M.copperDark, [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false });
  }
  const rb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), ribBulbs.length);
  ribBulbs.forEach((p, i) => { mtx.makeTranslation(p[0], p[1], p[2]); rb.setMatrixAt(i, mtx); rb.setColorAt(i, col.setRGB(1, 0.66, 0.3).multiplyScalar(1.1 + (i % 3) * 0.15)); });
  g.add(rb);

  // ---- benches, lanterns, telescope, sign, lift hatch ----
  for (const bx of [cx - 3.2, cx + 5.2]) {
    for (const side of [-1, 1]) {
      const bz = cz + side * 1.35;
      const sharedBench = bx === cx - 3.2 && side === 1;
      const benchX = sharedBench ? 2.64 : bx, width = sharedBench ? 1.95 : 1.3;
      const legOffset = sharedBench ? .82 : .55;
      // Keep the .48 seat surface; the shared bench has room for both people.
      for (let slat = 0; slat < 4; slat++) B.add(rbox(width, .06, .092, .012), M.walnutLight, [benchX, FY + .45, bz - .151 + slat * .101]);
      for (let slat = 0; slat < 3; slat++) {
        const y = .57 + slat * .112;
        B.add(rbox(width, .095, .045, .011), M.walnutLight, [benchX, FY + y, bz + side * (.205 + (y - .48) * .12)], [-side * .12, 0, 0]);
      }
      for (const lx of [-legOffset, legOffset]) {
        B.add(rbox(.045, .40, .32, .016), M.copperDark, [benchX + lx, FY + .22, bz]);
        B.add(rbox(.065, .032, .36, .012), M.copperDark, [benchX + lx, FY + .016, bz]);
        B.add(rbox(.035, .49, .035, .009), M.copperDark, [benchX + lx, FY + .59, bz + side * .22], [-side * .12, 0, 0]);
        for (const z of [-.15, .15]) B.add(new THREE.SphereGeometry(.009, 8, 6), M.copper, [benchX + lx, FY + .482, bz + z], [0, 0, 0], [1, .3, 1]);
      }
      B.add(rbox(width - .22, .04, .035, .008), M.copperDark, [benchX, FY + .19, bz + side * .11]);
      if (sharedBench) {
        const fabric = new THREE.MeshStandardMaterial({ map: knitTexture('#69867b', '#d1d9c7'), roughness: 1 });
        for (const x of [2.2, 3.08]) B.add(rbox(.68, .06, .35, .028, 3), fabric, [x, FY + .51, bz]);
      }
      collisionLevel.current = 1; addBoxCollider(benchX - width / 2, bz - .22, benchX + width / 2, bz + .22, 'bench'); collisionLevel.current = 0;
    }
    // knit cushion
    B.add(rbox(0.4, 0.06, 0.35, 0.025, 2), new THREE.MeshStandardMaterial({ map: knitTexture('#7d1f1c', '#e9d6b4'), roughness: 1 }), [bx - 0.3, FY + 0.5, cz - 1.35]);
  }
  const lanternGlass = new THREE.MeshPhysicalMaterial({ color: 0xffebcf, emissive: 0xffa050, emissiveIntensity: .16, transparent: true, opacity: .20, depthWrite: false, roughness: .22, clearcoat: .5 });
  const candleWax = new THREE.MeshStandardMaterial({ color: 0xf3e1bd, roughness: .82 });
  const candleFlame = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffce83).multiplyScalar(1.7) });
  const lanterns = [];
  for (const [lx, lz] of [[cx - 7.6, cz - 1.9], [cx - 7.6, cz + 1.9], [cx + 8.3, cz - 1.9], [cx + 8.3, cz + 1.9], [cx - 0.8, cz - 1.95], [cx + 3.4, cz + 1.95]]) {
    B.add(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 16), M.copperDark, [lx, FY + 0.02, lz]);
    B.add(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 16), lanternGlass, [lx, FY + 0.17, lz], [0, 0, 0], [1, 1, 1], { cast: false });
    B.add(new THREE.ConeGeometry(0.13, 0.1, 16), M.copperDark, [lx, FY + 0.35, lz]);
    B.add(new THREE.CylinderGeometry(.047, .052, .15, 16), candleWax, [lx, FY + .115, lz]);
    B.add(new THREE.CylinderGeometry(.002, .002, .018, 5), M.black, [lx, FY + .198, lz]);
    B.add(new THREE.SphereGeometry(1, 10, 8), candleFlame, [lx, FY + .226, lz], [0, 0, -.13], [.012, .030, .012], { cast: false });
    for (let bar = 0; bar < 4; bar++) {
      const a = bar * Math.PI / 2 + Math.PI / 4;
      B.add(new THREE.CylinderGeometry(.009, .009, .28, 6), M.copperDark, [lx + Math.cos(a) * .091, FY + .18, lz + Math.sin(a) * .091]);
    }
    B.add(new THREE.TorusGeometry(.092, .008, 6, 20), M.copper, [lx, FY + .30, lz], [Math.PI / 2, 0, 0]);
    B.add(new THREE.TorusGeometry(.052, .008, 6, 20, Math.PI), M.copperDark, [lx, FY + .395, lz]);
    lanterns.push([lx, lz]);
  }
  // greenhouse sign on the end arch
  const signTex = textTexture('← 觀星露台 · TERRACE', { w: 1024, h: 128, font: 'bold 56px sans-serif', color: '#f1dfbf', bg: '#26352f', glow: 3 });
  const sign = mesh(new THREE.PlaneGeometry(2.1, 0.2625), new THREE.MeshBasicMaterial({ map: signTex, color: 0xeeeeee }), cx + halfL - 0.2, FY + 2.86, cz, g, { cast: false });
  sign.name = 'greenhouse-terrace-sign';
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
  for (const [lx, ly, lz, inten] of [[cx + 1.2, FY + 1.4, cz, 7], [cx - 6.2, FY + 2.0, cz, 7], [cx + 7.5, FY + 2.0, cz, 7], [cx - 2.0, FY + 2.2, cz, 5]]) {
    const l = new THREE.PointLight(0xffebcf, inten, 9, 2); l.position.set(lx, ly, lz); g.add(l);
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
  const dishAnchor = new THREE.Vector3(18.3, top + 1.35, cz + 2.4);
  const dishRotation = new THREE.Euler(-2.2, .3, 0);
  const dishJoint = new THREE.Vector3(0, .82, 0).applyEuler(dishRotation).add(dishAnchor);
  const dishStandHeight = dishJoint.y - top;
  D.add(new THREE.CylinderGeometry(.08, .12, dishStandHeight, 16), M.steel, [dishJoint.x, top + dishStandHeight / 2, dishJoint.z]);
  D.add(new THREE.CylinderGeometry(.17, .17, .045, 24), M.copperDark, [dishJoint.x, top + .0225, dishJoint.z]);
  D.add(new THREE.SphereGeometry(.075, 16, 10), M.copperDark, dishJoint.toArray());
  D.add(antennaDishGeometry(.75, Math.PI / 2.6), M.copper, dishAnchor.toArray(), [-2.2, .3, 0]);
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
  const tubeMesh = mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.95, 32, 1, true), M.copper, 0, 0, -0.12, tube); tubeMesh.rotation.x = Math.PI / 2;
  mesh(new THREE.TorusGeometry(0.073, 0.013, 8, 24), M.copperDark, 0, 0, -0.6, tube);
  mesh(new THREE.TorusGeometry(0.06, 0.01, 8, 24), M.copperDark, 0, 0, 0.1, tube);
  // A recessed optical element replaces the closed brass cylinder end.
  // Both front and rear rims have actual thickness, visible when walking past.
  const lensWell = mesh(new THREE.CylinderGeometry(.063, .063, .045, 32, 1, true), M.black, 0, 0, -.567, tube);
  lensWell.rotation.x = Math.PI / 2;
  const lensMaterial = new THREE.MeshPhysicalMaterial({ color: 0x507b85, roughness: .14, metalness: .25, clearcoat: 1, clearcoatRoughness: .08 });
  const lens = mesh(new THREE.SphereGeometry(1, 32, 16), lensMaterial, 0, 0, -.579, tube, { cast: false });
  lens.name = 'telescope-recessed-objective'; lens.scale.set(.060, .060, .007);
  mesh(new THREE.TorusGeometry(.052, .005, 6, 32), M.copperDark, 0, 0, .35, tube);
  mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 12), M.black, 0, 0, 0.41, tube).rotation.x = Math.PI / 2;
  mesh(new THREE.TorusGeometry(.018, .003, 6, 24), M.copperDark, 0, 0, .482, tube);
  const teleHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), new THREE.MeshBasicMaterial({ visible: false })); teleHit.position.y = 0.7; tele.add(teleHit);
  makeInteractive(teleHit, '点击 · 用望远镜看看地球', () => {
    sfxSoft(); fx.toast('🔭 望远镜对准了地球 · 今晚是平安夜');
    window.__app?.player.lookAt(new THREE.Vector3(0, 50, -480));
  });
  collisionLevel.current = 1; addCircleCollider(tx, tz, 0.45, 'tele'); collisionLevel.current = 0;
  D.build(g, 'roof-deck');
  const terrace = buildRoofTerrace(g, ROOFTOP_SEATS, deckTex);

  // ================= the boy on the bench =================
  const boy = buildBoy();
  const benchX = cx - 3.2, benchZ = cz + 1.35;
  boy.root.position.set(benchX - 0.3, FY + 0.48, benchZ - 0.04);
  boy.root.rotation.y = Math.PI; // facing -z: across the aisle, out through the glass toward Earth
  g.add(boy.root);
  let coopMode = false;
  const seats = ROOFTOP_SEATS.map(spec => ({ ...spec, pos: new THREE.Vector3(...spec.position).add(new THREE.Vector3(0, spec.eyeHeight, 0)), pitch: .1 }));
  const seat = seats.find(item => item.id === 'garden-right');
  for (const item of seats) {
    const outdoor = item.kind === 'terrace';
    const hit = new THREE.Mesh(new THREE.BoxGeometry(outdoor ? .79 : .76, outdoor ? 1.02 : .62, outdoor ? .84 : .44), new THREE.MeshBasicMaterial({ visible: false }));
    hit.name = `rooftop-seat-hit-${item.id}`;
    hit.position.set(item.position[0], FY + (outdoor ? .54 : .57), item.position[2]);
    hit.userData.rooftopSeatId = item.id; g.add(hit); item.hit = hit;
    item.available = item.id !== 'garden-left' && item.id !== 'terrace-left';
    const label = () => tr(outdoor ? '坐下 · 看露台的星空' : '坐下 · 並肩看星星');
    makeInteractive(hit, null, () => {
      if (!item.available || ((item.id === 'garden-left' || item.id === 'terrace-left') && !coopMode)) return;
      globalThis.window?.__app?.sitBeside(item);
    }, { priority: 2, labelFn: label });
  }
  makeInteractive(boy.hit, '点击 · 坐到他身边', () => { if (!coopMode) globalThis.window?.__app?.sitBeside(seat); }, { priority: 2 });
  // In solo play the same companion is already waiting on the terrace too, in
  // the left chair, so either pair of seats has someone to watch the sky with.
  const terraceBoy = buildBoy(), terraceLeft = seats.find(item => item.id === 'terrace-left'), terraceRight = seats.find(item => item.id === 'terrace-right');
  const benchOffset = boy.root.position.clone().sub(new THREE.Vector3(...seats.find(item => item.id === 'garden-left').position));
  // Keep this seated model's sole plane on the deck; its pelvis settles into
  // the cushion instead of hovering five centimetres above the floor.
  terraceBoy.root.position.set(terraceLeft.position[0] + benchOffset.x, FY + .48, terraceLeft.position[2] + benchOffset.z - .02);
  terraceBoy.root.rotation.y = Math.PI; terraceBoy.root.name = 'terrace-companion';
  g.add(terraceBoy.root);
  makeInteractive(terraceBoy.hit, '点击 · 坐到他身边', () => { if (!coopMode) globalThis.window?.__app?.sitBeside(terraceRight); }, { priority: 2 });
  function setCoopMode(active) {
    coopMode = !!active;
    boy.root.visible = boy.hit.visible = !coopMode;
    terraceBoy.root.visible = terraceBoy.hit.visible = !coopMode;
    for (const id of ['garden-left', 'terrace-left']) { const left = seats.find(item => item.id === id); left.available = left.hit.visible = coopMode; }
  }
  setCoopMode(false);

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
    boy, terraceBoy, seat, seats, terrace, setCoopMode,
    update(t, dt, viewer) {
      if (boy.root.visible) boy.update(t, dt, viewer);
      if (terraceBoy.root.visible) terraceBoy.update(t, dt, viewer);
      wob.v += (-30 * wob.x - 2.5 * wob.v) * dt; wob.x += wob.v * dt;
      tree.rotation.z = wob.x * 0.06; tree.rotation.x = wob.x * 0.03;
      star.rotation.y += dt * 0.4;
      starGlow.material.rotation = t * 0.2;
    },
  };
}
