import * as THREE from 'three';
import { rnd, rr, srand, mesh, rbox, makeInteractive, addBoxCollider, knitTexture, canvasTex, noiseSpeckle, state, easeInOut, roundedRectPath } from './util.js';
import { M, fabricRelief } from './cabin.js';
import { sfxSoft, sfxPop, sfxBell } from './audio.js';

export const BED = { cx: -3.32, cz: -1.85, w: 1.5, len: 2.2, top: 0.6 };

// Closed, stuffed linen forms with a pinched sewn edge. Unlike a bevelled box,
// the broad faces bow into the filling and the corner gathers follow the seam.
function sewnPillow(parent, width, height, depth, material, position, rotation) {
  const group = new THREE.Group(); group.position.set(...position); group.rotation.set(...rotation); parent.add(group);
  const geometry = new THREE.SphereGeometry(1, 64, 36), p = geometry.attributes.position;
  const signed = (v, power) => Math.sign(v) * Math.abs(v) ** power;
  for (let i = 0; i < p.count; i++) {
    const y = Math.max(-1, Math.min(1, p.getY(i))), angle = Math.atan2(p.getZ(i), p.getX(i));
    const radial = Math.sqrt(Math.max(0, 1-y*y)), shell = radial ** .52;
    const x = signed(Math.cos(angle), .52) * width * .5 * shell;
    const z = signed(Math.sin(angle), .52) * depth * .5 * shell;
    const edge = Math.exp(-Math.abs(y)*12);
    const gathers = Math.sin(angle*12 + .6) * .0035 * edge * (1-Math.exp(-Math.abs(y)*38));
    p.setXYZ(i, x, signed(y,.82)*height*.5 + gathers, z);
    // Planar textile coordinates avoid the sphere's pinched rings on the
    // broad stuffed faces; the sewn edge hides the side projection.
    geometry.attributes.uv.setXY(i, x / width + .5, z / depth + .5);
  }
  geometry.computeVertexNormals();
  mesh(geometry, material, 0, 0, 0, group);
  const seamPoints = [];
  for(let i=0;i<96;i++) { const a=i/96*Math.PI*2; seamPoints.push(new THREE.Vector3(signed(Math.cos(a),.52)*width*.501,0,signed(Math.sin(a),.52)*depth*.501)); }
  const seam = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPoints,true),128,.0022,6,true);
  mesh(seam,new THREE.MeshStandardMaterial({color:0xd8c4a8,roughness:1}),0,0,0,group,{cast:false});
  return group;
}

export function buildBed(room, fx) {
  srand(4242);
  const g = new THREE.Group(); g.position.set(BED.cx, 0, BED.cz); room.add(g);
  const { w, len, top } = BED;
  // platform
  mesh(rbox(w + 0.08, 0.36, len + 0.08, 0.04), M.walnut, 0, 0.2, 0, g);
  mesh(rbox(w - .12, .04, len - .12, .012), M.copperDark, 0, .02, 0, g).name = 'bed-grounded-plinth';
  mesh(rbox(w + 0.1, 0.04, len + 0.1, 0.015), M.copperDark, 0, 0.39, 0, g);
  mesh(new THREE.BoxGeometry(0.012, 0.012, len - 0.1), M.amberSoft, w / 2 + 0.05, 0.06, 0, g, { cast: false });
  // mattress
  mesh(rbox(w, 0.2, len, 0.07, 3), new THREE.MeshStandardMaterial({ color: 0xe9dcc6, roughness: 0.95 }), 0, 0.5, 0, g);
  const mattressBinding = new THREE.MeshStandardMaterial({ color: 0xd8c6aa, roughness: 1 });
  for (const y of [.445, .555]) {
    const path = roundedRectPath(w - .01, len - .01, .065).getPoints(64).map(p => new THREE.Vector3(p.x, y, p.y));
    if (path[0].distanceToSquared(path[path.length - 1]) < 1e-12) path.pop();
    const trim = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, true), 96, .0025, 5, true), mattressBinding, 0, 0, 0, g, { cast: false });
    trim.name = 'bed-mattress-binding';
  }
  // headboard (window side, -z)
  mesh(rbox(w + 0.14, 1.1, 0.1, 0.04), M.copperDark, 0, 0.75, -len / 2 - 0.08, g);
  const headboardLinen = new THREE.MeshPhysicalMaterial({ color: 0xcdb08a, bumpMap: fabricRelief(3,3), bumpScale: .0005, roughness: .98, sheen: .25, sheenRoughness: 1, specularIntensity: .1 });
  for (let i = 0; i < 3; i++) {
    const pad = sewnPillow(g, w / 3 - .055, .105, .56, headboardLinen, [-w / 3 + i * w / 3, .92, -len / 2 - .012], [Math.PI / 2, 0, 0]);
    pad.name = 'bed-soft-headboard';
  }
  // pillows
  const pillowMat = new THREE.MeshPhysicalMaterial({ color: 0xf3e3c8, bumpMap: fabricRelief(3,3), bumpScale: .0004, roughness: .97, sheen: .45, sheenRoughness: 1, specularIntensity: .12 });
  sewnPillow(g,.63,.19,.44,pillowMat,[-.33,top+.115,-len/2+.30],[.23,.05,.025]);
  sewnPillow(g,.62,.18,.43,pillowMat,[.34,top+.11,-len/2+.30],[.21,-.06,-.025]);
  sewnPillow(g,.41,.145,.30,new THREE.MeshPhysicalMaterial({map:knitTexture('#8e2a24','#efe0c4'),bumpMap:fabricRelief(2,2),bumpScale:.0005,roughness:1,sheen:.35,specularIntensity:.1}),[.05,top+.225,-len/2+.48],[.48,.1,.05]);

  // postcard hidden under the duvet near the foot
  const cardTex = canvasTex(512, 340, (c, W, H) => {
    c.fillStyle = '#efe2c8'; c.fillRect(0, 0, W, H);
    noiseSpeckle(c, W, H, 3000, 0.08);
    c.strokeStyle = '#9c2a22'; c.lineWidth = 8; c.strokeRect(14, 14, W - 28, H - 28);
    c.strokeStyle = '#2f5a3a'; c.lineWidth = 3; c.strokeRect(26, 26, W - 52, H - 52);
    c.fillStyle = '#8e1f1b'; c.font = 'italic bold 64px "Brush Script MT", "Segoe Script", cursive'; c.textAlign = 'center';
    c.fillText('Merry Christmas', W / 2, 150);
    c.fillStyle = '#3a2a1a'; c.font = 'italic 26px Georgia, serif';
    c.fillText('from 408 km above home', W / 2, 205);
    c.fillText('— Artemis crew, 2026', W / 2, 245);
    c.fillStyle = '#c9a24a'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(140 + i * 58, 290, 5, 0, 7); c.fill(); }
  });
  const card = mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.7 }), 0.1, top + 0.006, len / 2 - 0.28, g, { cast: false });
  card.rotation.set(-Math.PI / 2, 0, 0.12 + Math.PI);

  // ---------------- duvet (high-subdivision cloth) ----------------
  const NX = 70, NS = 84;
  const drape = 0.24, hw = w / 2 + 0.01;
  const s0 = -len / 2 + 0.55, L = len - 0.55 + 0.02; // from below pillows to foot
  const geo = new THREE.PlaneGeometry(1, 1, NX, NS);
  const pos = geo.attributes.position;
  const rest = []; // [x, s, wrinkle]
  for (let j = 0; j <= NS; j++) for (let i = 0; i <= NX; i++) {
    const u = i / NX, v = j / NS;
    const x = (u - 0.5) * 2 * (hw + drape);
    const s = v * L;
    const wr = Math.sin(x * 9 + s * 3.1) * 0.006 + Math.sin(x * 23 - s * 11 + 1.3) * 0.003 + Math.sin(s * 17 + x * 4) * 0.004 + (rnd() - 0.5) * 0.002;
    rest.push([x, s, wr]);
  }
  const duvetTex = canvasTex(512, 512, (c, W, H) => {
    c.fillStyle = '#f1d7b4'; c.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 4) { c.fillStyle = `rgba(120,90,60,${0.04 + (y % 8 ? 0 : 0.03)})`; c.fillRect(0, y, W, 1); }
    // quilting
    c.strokeStyle = 'rgba(150,115,80,0.35)'; c.lineWidth = 2; c.setLineDash([6, 5]);
    for (let x = 64; x < W; x += 128) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 64; y < H; y += 128) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.setLineDash([]);
    noiseSpeckle(c, W, H, 3000, 0.06);
  });
  duvetTex.wrapS = duvetTex.wrapT = THREE.RepeatWrapping; duvetTex.repeat.set(2, 2);
  const duvetMat = new THREE.MeshPhysicalMaterial({ map: duvetTex, bumpMap: fabricRelief(6,6), bumpScale: .00045, roughness: .96, sheen: .40, sheenRoughness: 1, specularIntensity: .12, side: THREE.DoubleSide });
  const duvet = new THREE.Mesh(geo, duvetMat);
  duvet.castShadow = true; duvet.receiveShadow = true;
  duvet.position.set(0, 0, s0);
  duvet.frustumCulled = false;
  g.add(duvet);

  const st = { fold: 0, foldTarget: 0, dents: [], dirty: true };
  const thick = 0.06;
  function shape() {
    const fa = easeInOut(st.fold);
    const foldLine = L - fa * L * 0.46;
    const rad = 0.05;
    const now = state.time;
    for (let k = 0; k < rest.length; k++) {
      const [x, s, wr] = rest[k];
      const ax = Math.abs(x);
      let px = x, py, ps = s;
      // puffy profile + side drape
      if (ax <= hw) {
        const c = 1 - Math.pow(ax / hw, 4);
        // Actual quilt loft between the stitched squares; depressions remain
        // low enough for the existing press and fold interaction to stay natural.
        const quiltU = (x/(2*(hw+drape))+.5)*8-.5, quiltV = s/L*8-.5;
        const loft = .010 * Math.sin(Math.PI*quiltU)**2 * Math.sin(Math.PI*quiltV)**2;
        py = top + 0.012 + thick * (0.55 + 0.45 * c) + wr + loft;
      } else {
        const d = ax - hw;
        const t = d / drape;
        px = Math.sign(x) * (hw + 0.035 * Math.sin(t * Math.PI * 0.5) + 0.01 * t);
        py = top + 0.012 + thick * 0.55 * (1 - t) - d * 1.05 + wr * 1.5;
      }
      // rounded foot edge
      const footD = L - s;
      if (footD < 0.06) py -= (0.06 - footD) * 0.6;
      // dents / ripples (in rest space)
      for (const dn of st.dents) {
        const dt = now - dn.t0; if (dt > 3) continue;
        const dx = x - dn.x, ds = s - dn.s; const r2 = dx * dx + ds * ds;
        const env = Math.exp(-dt * 2.6);
        py -= dn.a * Math.exp(-r2 / 0.012) * env * (0.55 + 0.45 * Math.cos(dt * 10));
        const r = Math.sqrt(r2);
        py += dn.a * 0.35 * Math.sin(r * 32 - dt * 14) * Math.exp(-dt * 2.2) * Math.exp(-r * 4) * (r > 0.03 ? 1 : 0);
      }
      // roll-back fold of the foot corner
      if (fa > 0.001 && s > foldLine) {
        const sig = s - foldLine;
        const ax2 = Math.min(1, ax / (hw + drape));
        const lift = py - top; // local height above mattress
        if (sig < Math.PI * rad) {
          const th = sig / rad;
          ps = foldLine + Math.sin(th) * (rad + lift * 0.3);
          py = top + 0.012 + thick * 0.8 + (1 - Math.cos(th)) * rad + (lift - thick * 0.7) * Math.cos(th) * 0.5;
        } else {
          ps = foldLine - (sig - Math.PI * rad);
          py = top + 0.012 + thick * 0.8 + 2 * rad + Math.max(0, lift - thick * 0.6) * 0.15 + wr * 0.5;
          if (ax > hw) { py -= (ax - hw) * 0.35; }
        }
        // ease the whole folded section smoothly by fa (keep it low and round)
      }
      pos.setXYZ(k, px, py, ps);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    state.shadowDirty = true;
  }
  shape();

  const hitToRest = (hit) => {
    const lp = g.worldToLocal(hit.point.clone());
    const uv = hit.uv; // u across, v along
    return { x: (uv.x - 0.5) * 2 * (hw + drape), s: (1 - uv.y) * L, lp };
  };
  // PlaneGeometry uv v=1 at top row j=0 -> our s=0 at j=0, so s = (1 - uv.y) * L
  makeInteractive(duvet, '点击 · 轻拍被面', (hit) => {
    const r = hitToRest(hit);
    const foldZone = st.foldTarget > 0 ? r.s > L * 0.45 : r.s > L * 0.8;
    if (foldZone) {
      st.foldTarget = st.foldTarget > 0 ? 0 : 1; sfxSoft();
      if (st.foldTarget > 0) setTimeout(() => fx.toast('💌 床垫上藏着一张 Merry Christmas 明信片'), 700);
    } else {
      st.dents.push({ x: r.x, s: r.s, t0: state.time, a: 0.035 }); if (st.dents.length > 6) st.dents.shift();
      sfxSoft();
    }
  }, {
    labelFn: (hit) => {
      const r = hitToRest(hit);
      if (st.foldTarget > 0) return r.s > L * 0.45 ? '点击 · 盖回被角' : '点击 · 轻拍被面';
      return r.s > L * 0.8 ? '点击 · 掀开被角' : '点击 · 轻拍被面';
    },
  });
  makeInteractive(card, '点击 · 盖回被角', () => { st.foldTarget = 0; sfxSoft(); });

  // ---------------- stocking rail at foot + 3 stockings ----------------
  const railZ = len / 2 + 0.07;
  mesh(new THREE.CylinderGeometry(0.018, 0.018, w + 0.1, 12), M.copper, 0, 0.98, railZ, g).rotation.z = Math.PI / 2;
  for (const sx of [-w / 2 - 0.02, w / 2 + 0.02]) mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.62, 12), M.copperDark, sx, 0.68, railZ, g);
  for (const sx of [-w / 2 - 0.02, w / 2 + 0.02]) mesh(new THREE.SphereGeometry(0.035, 12, 10), M.copper, sx, 1.0, railZ, g);
  const stockShape = new THREE.Shape();
  stockShape.moveTo(-0.07, 0); stockShape.lineTo(0.07, 0); stockShape.lineTo(0.07, -0.26);
  stockShape.quadraticCurveTo(0.075, -0.33, 0.14, -0.35); stockShape.quadraticCurveTo(0.2, -0.37, 0.19, -0.42);
  stockShape.quadraticCurveTo(0.17, -0.47, 0.06, -0.46); stockShape.quadraticCurveTo(-0.07, -0.45, -0.07, -0.33); stockShape.lineTo(-0.07, 0);
  const stockGeo = new THREE.ExtrudeGeometry(stockShape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 12 });
  const uvA = stockGeo.attributes.uv; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 3, uvA.getY(i) * 2);
  const stockMats = [
    new THREE.MeshStandardMaterial({ map: knitTexture('#7a1d1a', '#e8d6b6'), roughness: 1 }),
    new THREE.MeshStandardMaterial({ map: knitTexture('#e6d6ba', '#8a2420'), roughness: 1 }),
    new THREE.MeshStandardMaterial({ map: knitTexture('#6a1816', '#c9a24a'), roughness: 1 }),
  ];
  stockMats.forEach((m) => { m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; });
  const cuffMat = new THREE.MeshStandardMaterial({ map: knitTexture('#efe4d0'), roughness: 1 });
  const stockings = [];
  [-0.5, 0, 0.5].forEach((sx, i) => {
    // The swing pivot lies on the rail axis; the soft sock keeps its original
    // rest position while its loop stays threaded over the bar as it sways.
    const sg = new THREE.Group(); sg.name = 'bed-stocking-hanger'; sg.position.set(sx,.98,railZ); g.add(sg);
    const body = new THREE.Group(); sg.add(body);
    const st2 = mesh(stockGeo, stockMats[i], 0, -.03, .005, body); st2.rotation.y = 0; st2.scale.x = i === 1 ? -1 : 1;
    mesh(rbox(0.19, 0.075, 0.1, 0.03, 3), cuffMat, 0, -.04, .03, body);
    const loop = mesh(new THREE.TorusGeometry(.022,.004,8,20),M.copper,0,0,0,body);
    loop.name = 'bed-stocking-loop'; loop.rotation.y = Math.PI/2;
    const s = { g: sg, body, ang: 0, vel: 0 };
    stockings.push(s);
    makeInteractive(body, '点击 · 抖出糖果', () => {
      s.vel += 5 + rnd() * 2; sfxBell(1500 + i * 120, 0.1);
      const wp = new THREE.Vector3(); body.getWorldPosition(wp); wp.y -= 0.12; wp.z += 0.08;
      fx.spawnCandy(wp, 5 + Math.floor(rnd() * 3), new THREE.Vector3(0.4, 1.4, 1.2));
    });
  });

  addBoxCollider(BED.cx - w / 2 - 0.9, BED.cz - len / 2 - 0.15, BED.cx + w / 2 + 0.08, BED.cz + len / 2 + 0.16, 'bed');

  return {
    group: g, duvet,
    update(t, dt) {
      const prev = st.fold;
      st.fold += (st.foldTarget - st.fold) * Math.min(1, dt * 2.6);
      if (Math.abs(st.fold - st.foldTarget) < 0.001) st.fold = st.foldTarget;
      const dentsActive = st.dents.some((d) => t - d.t0 < 3);
      if (dentsActive || Math.abs(prev - st.fold) > 1e-5) shape();
      else if (st.dents.length && !dentsActive) { st.dents.length = 0; shape(); }
      for (const s of stockings) {
        s.vel += (-30 * s.ang - 2.2 * s.vel) * dt; s.ang += s.vel * dt; s.body.rotation.x = s.ang * 0.3;
      }
    },
  };
}
