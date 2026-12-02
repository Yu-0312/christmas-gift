import * as THREE from 'three';
import { Batcher } from './batch.js';
import { rnd, rr, srand, canvasTex, noiseSpeckle, rbox, roundedRectShape, roundedRectPath, textTexture } from './util.js';
import { WIN } from './cabin.js';

export const SHIP = { center: new THREE.Vector3(-2, 1.5, 4.5) };
// rooftop greenhouse dome (walkable upper level)
export const DOME = { x: 5.7, z: 4.5, len: 18, r: 3.3, floorY: 7.66, doorHalf: 1.05, doorH: 2.55 };
export const HULL = { x0: -22, x1: 20, z0: -4.55, z1: 13.5, top: 7.6 };

// A closed thin shell has an inner bowl, outer back and solid lip. The old
// single sphere cap disappeared when seen from the open side of the antenna.
export function antennaDishGeometry(radius, angle, thickness = .018) {
  const profile = [];
  for (let i = 0; i <= 28; i++) {
    const a = i / 28 * angle;
    profile.push(new THREE.Vector2(Math.sin(a) * radius, Math.cos(a) * radius));
  }
  for (let i = 28; i >= 0; i--) {
    const a = i / 28 * angle;
    profile.push(new THREE.Vector2(Math.sin(a) * (radius - thickness), Math.cos(a) * (radius - thickness)));
  }
  profile.push(profile[0].clone());
  return new THREE.LatheGeometry(profile.reverse(), 48);
}

function hullTexture(base, seed = 1) {
  return canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // plating
    for (let y = 0; y < h; y += 64) {
      let x = (y / 64) % 2 ? -40 : 0;
      while (x < w) {
        const pw = 80 + Math.random() * 140;
        const v = Math.random() * 18 - 9;
        g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 235 : 0},${v > 0 ? 200 : 0},${Math.abs(v) / 260})`;
        g.fillRect(x, y, pw, 64);
        g.fillStyle = 'rgba(30,18,8,0.55)'; g.fillRect(x, y, 2, 64);
        x += pw;
      }
      g.fillStyle = 'rgba(30,18,8,0.6)'; g.fillRect(0, y, w, 2);
      g.fillStyle = 'rgba(255,235,205,0.18)'; g.fillRect(0, y + 2, w, 1);
    }
    // grime streaks
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,25,12,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 10 + Math.random() * 90); }
    // warning stripes & stencil blocks
    for (let i = 0; i < 6; i++) {
      const x = Math.random() * w, y = Math.floor(Math.random() * 8) * 64 + 20;
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#2a1a10' : '#d98c3a'; g.fillRect(x + k * 10, y, 10, 22); }
    }
    noiseSpeckle(g, w, h, 9000, 0.14); noiseSpeckle(g, w, h, 3000, 0.08, true);
  });
}

export function buildShip(scene) {
  srand(31415);
  const ship = new THREE.Group(); ship.name = 'ship';
  scene.add(ship);
  const B = new Batcher();
  const hullTex = hullTexture('#a07c58');
  hullTex.wrapS = hullTex.wrapT = THREE.RepeatWrapping;
  const hull = new THREE.MeshStandardMaterial({ map: hullTex, roughness: 0.62, metalness: 0.55 });
  const hullDark = new THREE.MeshStandardMaterial({ map: hullTexture('#6e5038'), roughness: 0.55, metalness: 0.65 });
  const armor = new THREE.MeshStandardMaterial({ map: hullTexture('#c39a6c'), roughness: 0.57, metalness: 0.48, flatShading: true });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1b1916, roughness: 0.45, metalness: 0.85 });
  const copper = new THREE.MeshStandardMaterial({ color: 0xc8956a, roughness: 0.32, metalness: 0.9 });
  const copperDark = new THREE.MeshStandardMaterial({ color: 0x6e472d, roughness: 0.4, metalness: 0.85 });
  const amberWin = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb062).multiplyScalar(1.7) });
  const invisible = new THREE.MeshBasicMaterial({ visible: false });

  // main hull body: port face replaced by plate with the cabin window opening
  const X0 = -22, X1 = 20, Y0 = -4.2, Y1 = 7.6, Z0 = -4.55, Z1 = 13.5;
  const bw = X1 - X0, bh = Y1 - Y0, bd = Z1 - Z0;
  const boxGeo = new THREE.BoxGeometry(bw, bh, bd, 1, 1, 1);
  const uv = boxGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.5);
  const body = new THREE.Mesh(boxGeo, [hull, hull, hull, hullDark, hull, invisible]);
  body.position.set((X0 + X1) / 2, (Y0 + Y1) / 2, (Z0 + Z1) / 2);
  ship.add(body);
  // port plate with window hole
  const plate = new THREE.Shape();
  plate.moveTo(X0, Y0); plate.lineTo(X1, Y0); plate.lineTo(X1, Y1); plate.lineTo(X0, Y1); plate.lineTo(X0, Y0);
  plate.holes.push(roundedRectPath(WIN.w + 0.66, WIN.h + 0.66, WIN.r + 0.12, 0, WIN.cy));
  const plateGeo = new THREE.ShapeGeometry(plate, 24);
  const puv = plateGeo.attributes.uv; for (let i = 0; i < puv.count; i++) puv.setXY(i, puv.getX(i) / 14, puv.getY(i) / 6);
  const plateMesh = new THREE.Mesh(plateGeo, hull);
  plateMesh.position.z = Z0;
  plateMesh.material = hull.clone(); plateMesh.material.side = THREE.DoubleSide;
  ship.add(plateMesh);
  // outer window collar (thick copper ring seen from outside)
  const collar = roundedRectShape(WIN.w + 1.4, WIN.h + 1.4, WIN.r + 0.4, 0, WIN.cy);
  collar.holes.push(roundedRectPath(WIN.w + 0.66, WIN.h + 0.66, WIN.r + 0.12, 0, WIN.cy));
  B.add(new THREE.ExtrudeGeometry(collar, { depth: 0.35, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 16 }), copperDark, [0, 0, Z0 - 0.35]);
  // tunnel between hull plate and cabin frame
  const tunnel = roundedRectShape(WIN.w + 0.7, WIN.h + 0.7, WIN.r + 0.14, 0, WIN.cy);
  tunnel.holes.push(roundedRectPath(WIN.w + 0.62, WIN.h + 0.62, WIN.r + 0.1, 0, WIN.cy));
  B.add(new THREE.ExtrudeGeometry(tunnel, { depth: 0.5, bevelEnabled: false, curveSegments: 16 }), copperDark, [0, 0, Z0 - 0.02]);

  // chamfer strakes along hull edges
  for (const [y, z] of [[Y1, Z0], [Y0, Z0], [Y1, Z1], [Y0, Z1]]) {
    const g = new THREE.CylinderGeometry(0.9, 0.9, bw, 6); g.rotateZ(Math.PI / 2);
    B.add(g, armor, [(X0 + X1) / 2, y, z]);
  }

  // faceted armored bow (wedge)
  const bowLen = 17;
  const bowGeo = new THREE.CylinderGeometry(0.12, 1, bowLen, 6, 4);
  bowGeo.rotateZ(Math.PI / 2);
  bowGeo.rotateX(Math.PI / 6);
  const bp = bowGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i), z = bp.getZ(i), x = bp.getX(i);
    // shape cross-section into hull rect & make it chisel-like (sharper on the bottom)
    const t = (x + bowLen / 2) / bowLen; // 0 at tip side? (x negative = tip after rotate)
    bp.setY(i, y * (bh / 2 + 0.6) + (1 - t) * 0.0 - (y < 0 ? 0 : 0));
    bp.setZ(i, z * (bd / 2 + 0.6));
  }
  bowGeo.computeVertexNormals();
  const bow = new THREE.Mesh(bowGeo, armor);
  bow.position.set(X0 - bowLen / 2 + 0.5, (Y0 + Y1) / 2 + 0.3, (Z0 + Z1) / 2);
  ship.add(bow);
  // bow keel blade + armor ribs
  // armor collar where the bow meets the hull
  B.add(rbox(1.2, bh + 1.6, bd + 1.6, .28, 3), copperDark, [X0 - 0.2, (Y0 + Y1) / 2, (Z0 + Z1) / 2]);

  // inclined bridge with 8 amber windows
  const bridgeProf = new THREE.Shape();
  bridgeProf.moveTo(-21, 0); bridgeProf.lineTo(-7, 0); bridgeProf.lineTo(-7, 3.3); bridgeProf.lineTo(-14.5, 3.3); bridgeProf.lineTo(-21, 0);
  const bridgeGeo = new THREE.ExtrudeGeometry(bridgeProf, { depth: 11, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 2 });
  B.add(bridgeGeo, hull, [0, Y1, -1]);
  const slopeAng = Math.atan2(3.3, 6.5);
  for (let i = 0; i < 8; i++) {
    const z = -0.2 + i * 1.3 + 0.1;
    const cx = -17.75, cy = Y1 + 1.65;
    B.add(new THREE.BoxGeometry(1.4, 0.06, 0.95), amberWin, [cx - 0.08, cy + 0.06, z + 0.4], [0, 0, slopeAng], [1, 1, 1], { cast: false });
    B.add(new THREE.BoxGeometry(1.55, 0.04, 1.1), copperDark, [cx - 0.1, cy + 0.02, z + 0.4], [0, 0, slopeAng]);
  }
  // sensor mast + antenna dishes
  B.add(new THREE.CylinderGeometry(0.15, 0.2, 4, 12), steel, [-10, Y1 + 5, 3]);
  B.add(new THREE.CylinderGeometry(.22, .28, .15, 16), copperDark, [-10, Y1 + 6.92, 3]);
  B.add(new THREE.SphereGeometry(.13, 16, 10), amberWin, [-10, Y1 + 7.04, 3], [0, 0, 0], [1, .72, 1], { cast: false });
  const dishAnchor = new THREE.Vector3(-9, Y1 + 5.4, 7.5);
  const dishRotation = new THREE.Euler(Math.PI * .75, 0, .3);
  const dishJoint = new THREE.Vector3(0, .98, 0).applyEuler(dishRotation).add(dishAnchor);
  const dishBaseY = Y1 + 3.35, dishStandHeight = dishJoint.y - dishBaseY;
  B.add(new THREE.CylinderGeometry(.08, .11, dishStandHeight, 16), steel, [dishJoint.x, dishBaseY + dishStandHeight / 2, dishJoint.z]);
  B.add(new THREE.CylinderGeometry(.20, .22, .06, 24), copperDark, [dishJoint.x, dishBaseY + .03, dishJoint.z]);
  B.add(new THREE.SphereGeometry(.09, 16, 10), copperDark, dishJoint.toArray());
  B.add(antennaDishGeometry(.9, Math.PI / 2), copper, dishAnchor.toArray(), [Math.PI * .75, 0, .3]);

  // ARTEMIS nameplate — clean, uncropped, on port side
  const nameTex = canvasTex(2048, 360, (g, w, h) => {
    g.fillStyle = '#2a1a10'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d8a46a'; g.lineWidth = 10; g.strokeRect(20, 20, w - 40, h - 40);
    g.font = 'bold 210px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ffb062'; g.shadowBlur = 18; g.fillStyle = '#ffd29a';
    g.fillText('A R T E M I S', w / 2, h / 2 - 12);
    g.shadowBlur = 0; g.font = 'bold 44px monospace'; g.fillStyle = '#d8a46a';
    g.fillText('DEEP SPACE RESEARCH VESSEL · ASV-1224 · NOEL', w / 2, h - 48);
  });
  const nameplate = new THREE.Mesh(new THREE.PlaneGeometry(11, 11 * 360 / 2048), new THREE.MeshBasicMaterial({ map: nameTex, toneMapped: false, color: 0xdddddd }));
  nameplate.position.set(-13.2, 5.1, Z0 - 0.05); nameplate.rotation.y = Math.PI;
  ship.add(nameplate);

  // three rows of capsule portholes (copper frames, amber glass)
  const capGeo = new THREE.CapsuleGeometry(0.3, 0.7, 6, 16); capGeo.rotateZ(Math.PI / 2); capGeo.scale(1, 1, 0.3);
  const frameGeo = new THREE.CapsuleGeometry(0.42, 0.75, 6, 16); frameGeo.rotateZ(Math.PI / 2); frameGeo.scale(1, 1, 0.3);
  const caps = [];
  for (const y of [-2.4, 2.4, 5.95]) {
    for (let x = -19.5; x <= 18.5; x += 1.9) {
      if (y === 2.4 && Math.abs(x) < 5.4) continue;
      if (y === 5.95 && x < -15.5 && x > -19) continue;
      if (y > 5 && x > -19 && x < -7.5) continue; // nameplate zone
      caps.push([x, y]);
    }
  }
  const capMesh = new THREE.InstancedMesh(capGeo, amberWin, caps.length);
  const frameMesh = new THREE.InstancedMesh(frameGeo, copper, caps.length);
  const m4 = new THREE.Matrix4();
  caps.forEach(([x, y], i) => {
    m4.makeTranslation(x, y, Z0 - 0.08); capMesh.setMatrixAt(i, m4);
    m4.makeTranslation(x, y, Z0 - 0.02); frameMesh.setMatrixAt(i, m4);
  });
  ship.add(frameMesh, capMesh);

  // greenhouse dome along the spine (amber glass, glowing tree inside)
  const domeLen = DOME.len, domeR = DOME.r, domeX = DOME.x, domeZ = DOME.z;
  const domeGlass = new THREE.MeshStandardMaterial({ color: 0xffc58a, emissive: 0xff9a40, emissiveIntensity: 0.12, transparent: true, opacity: 0.16, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(domeR, domeR, domeLen, 40, 1, true, -Math.PI / 2, Math.PI), domeGlass);
  dome.rotation.z = Math.PI / 2; dome.rotation.y = 0; dome.position.set(domeX, Y1, domeZ); dome.renderOrder = 3;
  ship.add(dome);
  const roofTargets = [dome];
  // -x end: rounded glass cap (lift hatch inside)
  const capEnd = new THREE.Mesh(new THREE.SphereGeometry(domeR, 32, 16, 0, Math.PI, 0, Math.PI / 2), domeGlass);
  capEnd.position.set(domeX - domeLen / 2, Y1, domeZ); capEnd.rotation.set(0, -Math.PI / 2, 0); capEnd.renderOrder = 3; ship.add(capEnd);
  roofTargets.push(capEnd);
  // +x end: flat glass end wall with an open arched doorway onto the hull-top deck
  const endWall = new THREE.Shape(), shoulder = DOME.doorH - DOME.doorHalf;
  // One continuous U-shaped outline makes the opening reach the deck. The
  // entrance is an open arch, never a closed glass panel or a raised sill.
  endWall.moveTo(-domeR, 0); endWall.absarc(0, 0, domeR, Math.PI, 0, true);
  endWall.lineTo(DOME.doorHalf, 0); endWall.lineTo(DOME.doorHalf, shoulder);
  endWall.absarc(0, shoulder, DOME.doorHalf, 0, Math.PI, false);
  endWall.lineTo(-DOME.doorHalf, 0); endWall.lineTo(-domeR, 0);
  const ew = new THREE.Mesh(new THREE.ShapeGeometry(endWall, 32), domeGlass);
  ew.name = 'greenhouse-open-east-arch';
  ew.rotation.y = Math.PI / 2; ew.position.set(domeX + domeLen / 2, Y1, domeZ); ew.renderOrder = 3; ship.add(ew);
  roofTargets.push(ew);
  // copper door frame + amber threshold light
  const frameShape = new THREE.Shape();
  const fo = DOME.doorHalf + 0.12;
  frameShape.moveTo(-fo, 0); frameShape.lineTo(-fo, shoulder);
  frameShape.absarc(0, shoulder, fo, Math.PI, 0, true); frameShape.lineTo(fo, 0);
  frameShape.lineTo(DOME.doorHalf, 0); frameShape.lineTo(DOME.doorHalf, shoulder);
  frameShape.absarc(0, shoulder, DOME.doorHalf, 0, Math.PI, false); frameShape.lineTo(-DOME.doorHalf, 0); frameShape.lineTo(-fo, 0);
  B.add(new THREE.ExtrudeGeometry(frameShape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 20 }), copper, [domeX + domeLen / 2 - 0.09, Y1, domeZ], [0, Math.PI / 2, 0]);
  for (const dz of [-DOME.doorHalf + .15, DOME.doorHalf - .15]) {
    B.add(new THREE.BoxGeometry(.65, .012, .055), amberWin, [domeX + domeLen / 2, DOME.floorY + .007, domeZ + dz], [0, 0, 0], [1, 1, 1], { cast: false });
  }
  for (let i = 0; i <= 12; i++) {
    const x = domeX - domeLen / 2 + i * domeLen / 12;
    B.add(new THREE.TorusGeometry(domeR, 0.07, 6, 30, Math.PI), copperDark, [x, Y1, domeZ], [0, Math.PI / 2, 0]);
  }
  B.add(new THREE.CylinderGeometry(0.08, 0.08, domeLen, 6), copperDark, [domeX, Y1 + domeR, domeZ], [0, 0, Math.PI / 2]);
  // greenhouse interior is built in roof.js (walkable level)

  // greebles on top / port / starboard
  for (let i = 0; i < 160; i++) {
    const side = rnd();
    const w = rr(0.3, 2.2), h = rr(0.15, 0.7), d = rr(0.3, 1.8);
    const mat = rnd() < 0.5 ? hullDark : rnd() < 0.5 ? steel : hull;
    if (side < 0.45) {
      continue; // hull top is a walkable deck now (props + colliders live in roof.js)
      const x = rr(X0 + 1, X1 - 1), z = rr(Z0 + 0.6, Z1 - 0.6);
      if (z > domeZ - domeR - 0.5 && z < domeZ + domeR + 0.5 && x > domeX - domeLen / 2 - 1 && x < domeX + domeLen / 2 + 1) continue;
      if (x < -6.5 && x > -21.5 && z < 10.5) continue;
      B.add(new THREE.BoxGeometry(w, h, d), mat, [x, Y1 + h / 2, z]);
    } else if (side < 0.75) {
      const x = rr(X0 + 1, X1 - 1), y = rr(Y0 + 0.5, Y1 - 0.5);
      if (Math.abs(y + 2.4) < 0.7 || Math.abs(y - 2.4) < 0.7 || Math.abs(y - 5.95) < 0.7) continue;
      if (Math.abs(x) < 5.5 && y > -1 && y < 5.5) continue;
      if (x < -7 && y > 3.8) continue;
      B.add(rbox(w, h * 0.8, .2, .045, 2), mat, [x, y, Z0 - 0.1]);
    } else {
      const x = rr(X0 + 1, X1 - 1), y = rr(Y0 + 0.5, Y1 - 0.5);
      B.add(rbox(w, h, .3, .055, 2), mat, [x, y, Z1 + 0.15]);
    }
  }
  // longitudinal pipes on port side
  for (const [y, r] of [[0.0, 0.12], [-0.4, 0.09], [6.9, 0.14]]) B.add(new THREE.CylinderGeometry(r, r, bw - 2, 10), copper, [(X0 + X1) / 2, y, Z0 - 0.2], [0, 0, Math.PI / 2]);

  // mid-rear trapezoid solar wings with black-steel truss
  const panelTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1a2238'; g.fillRect(0, 0, w, h);
    const n = 8;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 20 + Math.random() * 18;
      g.fillStyle = `rgb(${v * 1.1 + 10},${v * 1.4 + 18},${v * 2.4 + 50})`; g.fillRect(i * w / n + 3, j * h / n + 3, w / n - 6, h / n - 6);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(i * w / n + 3, j * h / n + 3, w / n - 6, 2);
    }
    g.strokeStyle = '#b8874f'; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * w / n, 0); g.lineTo(i * w / n, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / n); g.lineTo(w, i * h / n); g.stroke(); }
  });
  panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping;
  const panelMat = new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide, emissive: 0x0a1020 });
  for (const s of [-1, 1]) {
    const root = s < 0 ? Z0 - 0.5 : Z1 + 0.5;
    const len = 19;
    const tr = new THREE.Shape();
    tr.moveTo(6, 0); tr.lineTo(18, 0); tr.lineTo(15.5, len); tr.lineTo(8.5, len); tr.lineTo(6, 0);
    const tg = new THREE.ShapeGeometry(tr);
    const tuv = tg.attributes.uv; for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) / 3, tuv.getY(i) / 3);
    tg.rotateX(s < 0 ? -Math.PI / 2 : Math.PI / 2);
    const panel = new THREE.Mesh(tg, panelMat);
    panel.position.set(0, 1.5, root + (s < 0 ? -1.2 : 1.2)); panel.rotation.x = s * -0.12;
    ship.add(panel);
    // truss beams
    const beam = (a, b, r = 0.09) => {
      const dir = new THREE.Vector3().subVectors(b, a); const L = dir.length();
      const geo = new THREE.BoxGeometry(r * 2, L, r * 2);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      B.addM(geo, steel, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
    };
    const zz = (t) => root + s * (1.2 + t * len * Math.cos(.12));
    const yy = (t) => 1.5 + t * len * Math.sin(.12) + .10;
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, xa = 6 + 2.5 * t, xb = 18 - 2.5 * t;
      beam(new THREE.Vector3(xa, yy(t), zz(t)), new THREE.Vector3(xb, yy(t), zz(t)));
      if (k < 6) {
        const t2 = (k + 1) / 6;
        beam(new THREE.Vector3(xa, yy(t), zz(t)), new THREE.Vector3(6 + 2.5 * t2, yy(t2), zz(t2)));
        beam(new THREE.Vector3(xb, yy(t), zz(t)), new THREE.Vector3(18 - 2.5 * t2, yy(t2), zz(t2)));
        beam(new THREE.Vector3(xa, yy(t), zz(t)), new THREE.Vector3(18 - 2.5 * t2, yy(t2), zz(t2)), 0.06);
      }
    }
    beam(new THREE.Vector3(12, 1.85, s < 0 ? Z0 : Z1), new THREE.Vector3(12, yy(1), zz(1)), 0.16);
    B.add(new THREE.CylinderGeometry(0.6, 0.6, 1.2, 16), copperDark, [12, 1.85, s < 0 ? Z0 - 0.7 : Z1 + 0.7], [Math.PI / 2, 0, 0]);
  }

  // belly: open pipe rack + twin cylindrical fuel tanks
  const tankMat = new THREE.MeshStandardMaterial({ map: hullTexture('#cfa877'), roughness: 0.45, metalness: 0.5 });
  for (const z of [1.0, 8.0]) {
    B.add(new THREE.CapsuleGeometry(1.75, 17, 8, 24), tankMat, [5, Y0 - 3.0, z], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 6; i++) B.add(new THREE.TorusGeometry(1.8, 0.1, 6, 28), copperDark, [-2.5 + i * 3, Y0 - 3.0, z], [0, Math.PI / 2, 0]);
  }
  for (let i = 0; i < 9; i++) {
    const x = -6 + i * 2.7;
    B.add(new THREE.BoxGeometry(0.2, 1.4, 0.2), steel, [x, Y0 - 0.7, 1.0]);
    B.add(new THREE.BoxGeometry(0.2, 1.4, 0.2), steel, [x, Y0 - 0.7, 8.0]);
    B.add(new THREE.BoxGeometry(0.18, 0.18, 9.5), steel, [x, Y0 - 1.25, 4.5]);
  }
  for (const [y, z, r] of [[Y0 - 1.1, 3.0, 0.16], [Y0 - 1.1, 3.6, 0.1], [Y0 - 1.1, 5.6, 0.14], [Y0 - 1.5, 4.5, 0.2]]) B.add(new THREE.CylinderGeometry(r, r, 26, 10), copper, [5, y, z], [0, 0, Math.PI / 2]);

  // stern: open truss to segmented cylindrical main engine
  const trussA = X1, trussB = X1 + 8;
  for (let a = 0; a < 6; a++) {
    const ang = (a / 6) * Math.PI * 2;
    const p1 = new THREE.Vector3(trussA, 1.6 + Math.sin(ang) * 4.5, 4.5 + Math.cos(ang) * 6.5);
    const p2 = new THREE.Vector3(trussB, 1.6 + Math.sin(ang) * 3.2, 4.5 + Math.cos(ang) * 3.2);
    const dir = p2.clone().sub(p1);
    B.addM(new THREE.BoxGeometry(0.25, dir.length(), 0.25), steel, new THREE.Matrix4().compose(p1.clone().add(p2).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1)));
    const ang2 = ((a + 1) / 6) * Math.PI * 2;
    const p3 = new THREE.Vector3(trussB, 1.6 + Math.sin(ang2) * 3.2, 4.5 + Math.cos(ang2) * 3.2);
    const d2 = p3.clone().sub(p1);
    B.addM(new THREE.BoxGeometry(0.14, d2.length(), 0.14), steel, new THREE.Matrix4().compose(p1.clone().add(p3).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d2.normalize()), new THREE.Vector3(1, 1, 1)));
  }
  B.add(new THREE.TorusGeometry(3.3, 0.25, 8, 24), copperDark, [trussB, 1.6, 4.5], [0, Math.PI / 2, 0]);
  // engine segments
  const segs = [[trussB, 3.0, 3.2], [trussB + 3.2, 3.3, 2.8], [trussB + 6.2, 3.05, 2.6]];
  for (const [x, r, L] of segs) {
    B.add(new THREE.CylinderGeometry(r, r, L, 32), hull, [x + L / 2, 1.6, 4.5], [0, 0, Math.PI / 2]);
    B.add(new THREE.TorusGeometry(r + 0.05, 0.16, 8, 32), copper, [x + 0.1, 1.6, 4.5], [0, Math.PI / 2, 0]);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; B.add(new THREE.BoxGeometry(L * 0.8, 0.18, 0.3), hullDark, [x + L / 2, 1.6 + Math.sin(a) * (r + 0.05), 4.5 + Math.cos(a) * (r + 0.05)], [a, 0, 0]); }
  }
  const nozX = trussB + 8.8;
  const nozPts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; nozPts.push(new THREE.Vector2(2.2 + Math.pow(t, 1.6) * 1.9, t * 4)); }
  // Rolled nozzle lip and an inner liner form a closed, physical shell.
  nozPts.push(new THREE.Vector2(4.14, 4.04), new THREE.Vector2(4.02, 4.08));
  for (let i = 16; i >= 0; i--) { const t = i / 16; nozPts.push(new THREE.Vector2(2.2 + Math.pow(t, 1.6) * 1.9 - .10, t * 4)); }
  const noz = new THREE.LatheGeometry(nozPts, 48); noz.rotateZ(-Math.PI / 2);
  B.add(noz, copperDark, [nozX, 1.6, 4.5]);
  B.add(new THREE.CircleGeometry(2.3, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa860).multiplyScalar(2.2) }), [nozX + 0.3, 1.6, 4.5], [0, Math.PI / 2, 0], [1, 1, 1], { cast: false });
  // small side engines
  for (const z of [-2.5, 11.5]) {
    B.add(new THREE.CylinderGeometry(1.0, 1.1, 5, 20), hullDark, [X1 + 2.5, 1.6, z], [0, 0, Math.PI / 2]);
    B.add(new THREE.CircleGeometry(0.85, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa860).multiplyScalar(1.8) }), [X1 + 5.02, 1.6, z], [0, Math.PI / 2, 0], [1, 1, 1], { cast: false });
  }
  B.build(ship, 'ship-static');

  // soft diffuse warm-orange plasma plumes (layered fresnel shells, no hard cone)
  const plumeMat = (alpha, col) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uA: { value: alpha }, uC: { value: new THREE.Color(col) } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform float uA; uniform vec3 uC; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float along = clamp(vUv.y, 0.0, 1.0); float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float flick = 0.85 + 0.15*sin(uTime*23.0 + along*30.0) * sin(uTime*7.0);
        float a = f * pow(1.0-along, 1.8) * smoothstep(0.0,0.06,along) * uA * flick;
        vec3 c = mix(uC*1.6, vec3(1.0,0.95,0.85), pow(1.0-along, 6.0));
        gl_FragColor = vec4(c*a, a); }`,
  });
  const plumes = [];
  const addPlume = (x, z, r, L, a) => {
    for (const [k, al, col] of [[1, a, 0xff8a3a], [0.6, a * 1.2, 0xffb070], [1.6, a * 0.45, 0xff6a2a]]) {
      const len = L * (0.7 + k * 0.3);
      const g = new THREE.CylinderGeometry(r * k * 0.25, r * k, len, 32, 1, true);
      g.rotateZ(-Math.PI / 2); g.translate(len / 2, 0, 0); // big end at nozzle (x=0), tip toward +x
      const pm = plumeMat(al, col); const m = new THREE.Mesh(g, pm); m.userData.noWire = true; m.position.set(x, 1.6, z); m.renderOrder = 4; ship.add(m); plumes.push(pm);
    }
  };
  addPlume(nozX + 0.3, 4.5, 2.2, 22, 1.4);
  addPlume(X1 + 5.05, -2.5, 0.85, 9, 0.8);
  addPlume(X1 + 5.05, 11.5, 0.85, 9, 0.8);
  const glowTex = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,200,140,0.9)'); gr.addColorStop(0.3, 'rgba(255,140,60,0.35)'); gr.addColorStop(1, 'rgba(255,100,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const engGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  engGlow.position.set(nozX + 3, 1.6, 4.5); engGlow.scale.setScalar(14); ship.add(engGlow);
  const engLight = new THREE.PointLight(0xff8a3a, 60, 40, 2); engLight.position.set(nozX + 6, 1.6, 4.5); ship.add(engLight);

  // hull navigation lights
  const navs = [];
  for (const [x, y, z, c] of [[X0 - bowLen + 1.2, 1.9, 4.5, 0xff5040], [X1, Y1 + 0.4, Z0, 0xffb062], [X1, Y1 + 0.4, Z1, 0x80ffb0], [-10, Y1 + 7, 3, 0xff5040]]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.set(x, y, z); s.scale.setScalar(1.6); ship.add(s); navs.push(s);
  }

  ship.traverse((o) => { if (roofTargets.includes(o)) o.userData.roofTarget = true; });
  return {
    group: ship, roofTargets,
    update(t) {
      for (const p of plumes) p.uniforms.uTime.value = t;
      engGlow.material.opacity = 0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 5.3);
      navs.forEach((n, i) => { n.material.opacity = (Math.sin(t * 2 + i * 1.7) > 0.6) ? 1 : 0.15; });
    },
  };
}
