import * as THREE from 'three';
import { knitTexture, canvasTex, noiseSpeckle, rnd, rr } from './util.js';

// A carefully proportioned, stylised young man sitting on a bench with a mug of cocoa.
// Built procedurally (no external model): sculpted head, layered hair, knit sweater, scarf, jeans, sneakers.
// Local space: origin = seat surface under his hips, facing +z.
export function buildBoy() {
  const root = new THREE.Group(); root.name = 'boy';
  const body = new THREE.Group(); root.add(body);

  // ---------- materials ----------
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xf0c6a2, roughness: 0.55, sheen: 0.35, sheenColor: new THREE.Color(0xffb69a), sheenRoughness: 0.6 });
  const skinShade = new THREE.MeshPhysicalMaterial({ color: 0xe2ad8a, roughness: 0.6 });
  const sweaterTex = knitTexture('#e8dcc6', '#8e2a24'); sweaterTex.wrapS = sweaterTex.wrapT = THREE.RepeatWrapping; sweaterTex.repeat.set(3, 1.4);
  const sweater = new THREE.MeshStandardMaterial({ map: sweaterTex, roughness: 0.95 });
  const sleeveTex = knitTexture('#e8dcc6'); sleeveTex.wrapS = sleeveTex.wrapT = THREE.RepeatWrapping; sleeveTex.repeat.set(1.5, 2);
  const sleeve = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.95 });
  const scarfTex = knitTexture('#9c2420', '#e9d3a8'); scarfTex.wrapS = scarfTex.wrapT = THREE.RepeatWrapping; scarfTex.repeat.set(4, 1);
  const scarf = new THREE.MeshStandardMaterial({ map: scarfTex, roughness: 1 });
  const denimTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2b3a58'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < h; i += 2) { g.fillStyle = `rgba(255,255,255,${i % 4 ? 0.03 : 0.06})`; g.fillRect(0, i, w, 1); }
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(180,200,230,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 1); }
    noiseSpeckle(g, w, h, 1500, 0.1);
  });
  denimTex.wrapS = denimTex.wrapT = THREE.RepeatWrapping;
  const denim = new THREE.MeshStandardMaterial({ map: denimTex, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf2ece2, roughness: 0.55 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.55, metalness: 0.05 });
  const hairHi = new THREE.MeshStandardMaterial({ color: 0x3e2819, roughness: 0.5 });
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xf6f1ea, roughness: 0.25 });
  const iris = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.2 });
  const pupil = new THREE.MeshBasicMaterial({ color: 0x080504 });
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const brow = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.8 });
  const lip = new THREE.MeshStandardMaterial({ color: 0xc27e72, roughness: 0.5 });
  const blush = new THREE.MeshStandardMaterial({ color: 0xf2a08e, roughness: 0.7, transparent: true, opacity: 0.35, depthWrite: false });

  const add = (geo, mat, p, r = [0, 0, 0], s = [1, 1, 1], parent = body) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  const limb = (a, b, r0, r1, mat, parent = body, seg = 24) => {
    const dir = new THREE.Vector3().subVectors(b, a); const L = dir.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, seg, 4);
    const m = new THREE.Mesh(g, mat); m.castShadow = true;
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    parent.add(m);
    const ja = new THREE.Mesh(new THREE.SphereGeometry(r0, seg, 16), mat); ja.position.copy(a); parent.add(ja);
    const jb = new THREE.Mesh(new THREE.SphereGeometry(r1, seg, 16), mat); jb.position.copy(b); parent.add(jb);
    ja.castShadow = jb.castShadow = true;
    return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---------- legs (seated: thighs forward, shins down) ----------
  for (const s of [-1, 1]) {
    const hip = V(s * 0.095, 0.085, 0.0), knee = V(s * 0.11, 0.1, 0.42), ankle = V(s * 0.115, -0.38, 0.47);
    limb(hip, knee, 0.082, 0.062, denim);
    limb(knee, ankle, 0.058, 0.045, denim);
    add(new THREE.TorusGeometry(0.047, 0.012, 8, 24), denim, [ankle.x, ankle.y + 0.03, ankle.z], [Math.PI / 2, 0, 0]); // turned-up hem
    // sneaker
    const shoe = new THREE.Group(); shoe.position.set(ankle.x, -0.445, ankle.z + 0.05); body.add(shoe);
    add(new THREE.SphereGeometry(0.06, 24, 16), shoeMat, [0, 0.02, 0.02], [0, 0, 0], [0.95, 0.65, 1.95], shoe);
    add(new THREE.BoxGeometry(0.105, 0.022, 0.25), soleMat, [0, -0.02, 0.025], [0, 0, 0], [1, 1, 1], shoe);
    add(new THREE.TorusGeometry(0.03, 0.006, 6, 12), new THREE.MeshStandardMaterial({ color: 0x9c2420 }), [0, 0.055, -0.02], [Math.PI / 2.4, 0, 0], [1, 1, 1], shoe);
  }
  // pelvis
  add(new THREE.SphereGeometry(0.15, 32, 20), denim, [0, 0.09, 0.0], [0, 0, 0], [1.15, 0.62, 0.95]);

  // ---------- torso: sculpted lathe (waist→chest→shoulders), slightly reclined ----------
  const torso = new THREE.Group(); torso.position.set(0, 0.1, -0.01); torso.rotation.x = -0.07; body.add(torso);
  const prof = [[0.0, 0.0], [0.155, 0.0], [0.152, 0.08], [0.148, 0.16], [0.158, 0.26], [0.172, 0.34], [0.176, 0.4], [0.165, 0.45], [0.12, 0.49], [0.06, 0.505], [0.0, 0.51]];
  const latheG = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 40);
  const chest = add(latheG, sweater, [0, 0, 0], [0, 0, 0], [1.08, 1, 0.68], torso);
  // ribbed hem
  add(new THREE.TorusGeometry(0.155, 0.018, 10, 40), sleeve, [0, 0.01, 0], [Math.PI / 2, 0, 0], [1.08, 0.68, 1], torso);
  // neck
  add(new THREE.CylinderGeometry(0.046, 0.052, 0.11, 24), skin, [0, 0.55, 0.005], [0, 0, 0], [1, 1, 1], torso);
  // scarf wrapped around neck + hanging tail
  add(new THREE.TorusGeometry(0.07, 0.034, 14, 36), scarf, [0, 0.505, 0.0], [Math.PI / 2 + 0.08, 0, 0], [1.15, 1, 1], torso);
  add(new THREE.TorusGeometry(0.066, 0.03, 14, 36), scarf, [0, 0.535, 0.0], [Math.PI / 2 - 0.05, 0, 0.1], [1.1, 1, 1], torso);
  const tail = add(new THREE.BoxGeometry(0.075, 0.24, 0.022), scarf, [0.05, 0.38, 0.095], [0.18, 0, 0.12], [1, 1, 1], torso);
  add(new THREE.BoxGeometry(0.078, 0.03, 0.024), new THREE.MeshStandardMaterial({ color: 0xe9d3a8, roughness: 1 }), [0.0, -0.13, 0.0], [0, 0, 0], [1, 1, 1], tail);

  // ---------- arms: elbows bent, both hands cradling a mug on the lap ----------
  const mugPos = V(0.0, 0.25, 0.33);
  for (const s of [-1, 1]) {
    const sh = V(s * 0.19, 0.53, -0.02), el = V(s * 0.215, 0.29, 0.1), wr = V(s * 0.085, 0.26, 0.31);
    limb(sh, el, 0.058, 0.05, sleeve);
    limb(el, wr, 0.05, 0.044, sleeve);
    add(new THREE.TorusGeometry(0.043, 0.012, 8, 20), sleeve, [wr.x, wr.y, wr.z], [0, Math.PI / 2 - s * 0.6, 0]); // cuff
    // hand: palm + thumb + curled fingers around the mug
    const hand = new THREE.Group(); hand.position.set(s * 0.058, mugPos.y - 0.005, mugPos.z - 0.005); hand.rotation.y = s * -0.5; body.add(hand);
    add(new THREE.SphereGeometry(0.036, 20, 14), skin, [0, 0, 0], [0, 0, 0], [0.75, 1.0, 1.15], hand);
    for (let f = 0; f < 4; f++) add(new THREE.CapsuleGeometry(0.0095, 0.032, 4, 10), skin, [-s * 0.018, 0.03 - f * 0.019, 0.032], [0, 0, Math.PI / 2], [1, 1, 1], hand);
    add(new THREE.CapsuleGeometry(0.011, 0.03, 4, 10), skin, [s * 0.012, 0.03, 0.03], [0.6, 0, s * 0.4], [1, 1, 1], hand);
  }
  // mug of cocoa
  const mug = new THREE.Group(); mug.position.copy(mugPos).add(V(0, -0.055, 0.0)); body.add(mug);
  const mugMat = new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 0.35 });
  add(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.04, 0), new THREE.Vector2(0.044, 0.01), new THREE.Vector2(0.044, 0.1), new THREE.Vector2(0.04, 0.1), new THREE.Vector2(0.04, 0.012)], 28), mugMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], mug);
  add(new THREE.CircleGeometry(0.04, 24), new THREE.MeshStandardMaterial({ color: 0x4a2414, roughness: 0.2 }), [0, 0.085, 0], [-Math.PI / 2, 0, 0], [1, 1, 1], mug);
  add(new THREE.TorusGeometry(0.026, 0.007, 8, 16, Math.PI), mugMat, [0.044, 0.05, 0], [0, 0, -Math.PI / 2], [1, 1, 1], mug);

  // ---------- head (sculpted from a deformed sphere: jaw taper, cheekbones, chin) ----------
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.6, 0.01); torso.add(headPivot);
  const head = new THREE.Group(); head.position.set(0, 0.105, 0.01); headPivot.add(head);
  const hg = new THREE.SphereGeometry(0.1, 64, 48);
  const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const ny = y / 0.1;
    // narrower jaw toward chin, fuller cranium
    if (ny < 0) { const k = 1 - 0.32 * Math.pow(-ny, 1.4); x *= k; z *= 1 - 0.12 * Math.pow(-ny, 1.6); }
    y *= 1.16;
    // flatten the back slightly and push the face plane forward
    if (z > 0) z *= 1.04 + 0.04 * (1 - Math.abs(ny)); else z *= 0.97;
    // chin point
    if (ny < -0.75 && z > 0) z += 0.012 * (-ny - 0.75) / 0.25;
    // cheekbones
    const cheek = Math.exp(-Math.pow((ny + 0.12) / 0.18, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.06) / 0.03, 2)) * (z > 0 ? 1 : 0);
    x += Math.sign(x) * cheek * 0.004; z += cheek * 0.004;
    hp.setXYZ(i, x, y, z);
  }
  hg.computeVertexNormals();
  add(hg, skin, [0, 0, 0], [0, 0, 0], [0.92, 1, 1], head);
  // ears
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.022, 16, 12), skin, [s * 0.091, -0.005, -0.005], [0, s * 0.3, 0], [0.45, 1.05, 0.8], head);
    add(new THREE.SphereGeometry(0.012, 12, 8), skinShade, [s * 0.094, -0.005, 0.0], [0, s * 0.3, 0], [0.3, 0.8, 0.6], head);
  }
  // nose (bridge + soft tip + nostrils)
  add(new THREE.CapsuleGeometry(0.0085, 0.03, 6, 12), skin, [0, -0.005, 0.098], [0.32, 0, 0], [1, 1, 0.9], head);
  add(new THREE.SphereGeometry(0.014, 16, 12), skin, [0, -0.026, 0.108], [0, 0, 0], [1.15, 0.9, 1], head);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.007, 10, 8), skinShade, [s * 0.009, -0.032, 0.103], [0, 0, 0], [1.2, 0.6, 1], head);
  // eyes with lids for blinking
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(s * 0.036, 0.012, 0.084); head.add(eye);
    add(new THREE.SphereGeometry(0.0145, 20, 14), eyeWhite, [0, 0, 0], [0, 0, 0], [1.25, 0.82, 0.7], eye);
    const ir = add(new THREE.SphereGeometry(0.0085, 18, 12), iris, [0, 0, 0.0075], [0, 0, 0], [1, 1, 0.5], eye);
    add(new THREE.SphereGeometry(0.0042, 12, 8), pupil, [0, 0, 0.0112], [0, 0, 0], [1, 1, 0.4], eye);
    add(new THREE.SphereGeometry(0.0018, 8, 6), glint, [s * -0.002 + 0.002, 0.0035, 0.0128], [0, 0, 0], [1, 1, 1], eye);
    // upper lid (skin shell that slides down to blink)
    const lid = add(new THREE.SphereGeometry(0.0158, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), skin, [0, 0.0005, 0.0], [-0.25, 0, 0], [1.28, 0.62, 0.78], eye);
    // lash line
    add(new THREE.TorusGeometry(0.0165, 0.0013, 6, 20, Math.PI), brow, [0, 0.0015, 0.003], [-0.35, 0, 0], [1.15, 0.75, 1], eye);
    eyes.push({ eye, lid, ir });
    // brow — soft arched
    const bc = new THREE.CatmullRomCurve3([V(s * 0.018, 0.04, 0.094), V(s * 0.038, 0.047, 0.092), V(s * 0.058, 0.042, 0.082)]);
    add(new THREE.TubeGeometry(bc, 12, 0.0042, 6), brow, [0, 0, 0], [0, 0, 0], [1, 1, 1], head);
    // cheek blush
    add(new THREE.CircleGeometry(0.016, 16), blush, [s * 0.052, -0.03, 0.084], [0, s * 0.45, 0], [1.3, 0.8, 1], head);
  }
  // gentle smile + lower lip
  const smile = new THREE.CatmullRomCurve3([V(-0.022, -0.053, 0.093), V(-0.008, -0.059, 0.099), V(0.008, -0.059, 0.099), V(0.022, -0.053, 0.093)]);
  add(new THREE.TubeGeometry(smile, 16, 0.0028, 6), lip, [0, 0, 0], [0, 0, 0], [1, 1, 1], head);
  add(new THREE.SphereGeometry(0.012, 14, 10), lip, [0, -0.064, 0.094], [0, 0, 0], [1.3, 0.45, 0.6], head);

  // ---------- hair: skull cap + layered, swept fringe clumps ----------
  const capG = new THREE.SphereGeometry(0.108, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.58);
  add(capG, hair, [0, 0.022, -0.008], [-0.18, 0, 0], [0.96, 1.08, 1.04], head);
  add(new THREE.SphereGeometry(0.1, 32, 24), hair, [0, 0.0, -0.03], [0, 0, 0], [0.95, 1.08, 0.96], head); // back of head
  const clump = (start, dir, len, rad, mat) => {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      pts.push(start.clone().addScaledVector(dir, len * t).add(V(0, -t * t * len * 0.35, 0)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 14, rad, 8);
    // taper toward the tip
    const p = g.attributes.position; const center = new THREE.Vector3();
    const segs = 15, radial = 9;
    for (let i = 0; i < segs; i++) {
      const t = i / (segs - 1); curve.getPointAt(t, center);
      const k = 1 - t * 0.85;
      for (let j = 0; j < radial; j++) {
        const idx = i * radial + j; if (idx >= p.count) continue;
        const v = new THREE.Vector3(p.getX(idx), p.getY(idx), p.getZ(idx)).sub(center).multiplyScalar(k).add(center);
        p.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    g.computeVertexNormals();
    return add(g, mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], head);
  };
  // fringe swept to one side
  for (let i = 0; i < 14; i++) {
    const t = i / 13, x = -0.065 + t * 0.13;
    const start = V(x * 0.9, 0.105 - Math.abs(x) * 0.2, 0.045);
    const dir = V(0.35 + rr(-0.1, 0.1), -0.55, 0.75).normalize();
    clump(start, dir, rr(0.06, 0.085), rr(0.011, 0.016), i % 3 ? hair : hairHi);
  }
  // crown & side layers
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const start = V(Math.sin(a) * 0.07, 0.11 - (Math.cos(a) < 0 ? 0.01 : 0), Math.cos(a) * 0.06 - 0.01);
    const dir = V(Math.sin(a) * 0.8, -0.5, Math.cos(a) * 0.55).normalize();
    if (Math.cos(a) > 0.7) continue; // keep the face clear
    clump(start, dir, rr(0.07, 0.11), rr(0.014, 0.02), i % 4 ? hair : hairHi);
  }
  // sideburns
  for (const s of [-1, 1]) clump(V(s * 0.085, 0.04, 0.03), V(s * 0.1, -1, 0.15).normalize(), 0.045, 0.01, hair);

  // ---------- steam from the mug ----------
  const steamTex = canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,248,236,0.5)'); gr.addColorStop(1, 'rgba(255,248,236,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const steam = [];
  for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.ph = i / 8; mug.add(s); steam.push(s); }

  // hit volume for interaction
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.35, 0.7), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(0, 0.2, 0.15); root.add(hit);

  // ---------- animation ----------
  let nextBlink = 2 + Math.random() * 3, blinkT = -1;
  const look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0 };
  const tmp = new THREE.Vector3();
  const api = {
    root, hit, headPivot,
    attention: 0, // 0..1 how much he turns to the player
    update(t, dt, viewer) {
      // breathing
      const br = Math.sin(t * 1.6);
      torso.scale.set(1 + br * 0.006, 1 + br * 0.01, 1 + br * 0.012);
      // look at viewer when near, otherwise gaze out at Earth with small idle motion
      root.updateMatrixWorld();
      let ty = Math.sin(t * 0.23) * 0.12, tp = 0.12 + Math.sin(t * 0.31) * 0.04;
      if (viewer) {
        tmp.copy(viewer); headPivot.parent.worldToLocal(tmp);
        const d = tmp.clone().sub(headPivot.position);
        const dist = d.length();
        const want = Math.max(this.attention, dist < 2.6 ? 0.65 : 0);
        const yawTo = Math.atan2(d.x, d.z), pitchTo = Math.atan2(-(d.y - 0.1), Math.hypot(d.x, d.z));
        ty = ty * (1 - want) + Math.max(-1.1, Math.min(1.1, yawTo)) * want;
        tp = tp * (1 - want) + Math.max(-0.4, Math.min(0.35, pitchTo)) * want;
      }
      look.yaw += (ty - look.yaw) * Math.min(1, dt * 2.2);
      look.pitch += (tp - look.pitch) * Math.min(1, dt * 2.2);
      headPivot.rotation.set(look.pitch, look.yaw, Math.sin(t * 0.5) * 0.025 + this.attention * 0.12 * Math.sign(look.yaw || 1), 'YXZ');
      // blink
      nextBlink -= dt;
      if (nextBlink <= 0 && blinkT < 0) { blinkT = 0; nextBlink = 2.5 + Math.random() * 3.5; }
      let lidY = 0.62;
      if (blinkT >= 0) { blinkT += dt; const k = Math.sin(Math.min(1, blinkT / 0.16) * Math.PI); lidY = 0.62 + k * 0.62; lidRot = -0.25 + k * 1.1; if (blinkT > 0.16) blinkT = -1; }
      for (const e of eyes) { e.lid.scale.y = lidY; e.lid.rotation.x = blinkT >= 0 ? lidRot : -0.25; }
      // steam
      for (const s of steam) {
        const p = (t * 0.22 + s.userData.ph) % 1;
        s.position.set(Math.sin(t * 1.2 + s.userData.ph * 9) * 0.015 * p, 0.1 + p * 0.26, 0);
        s.scale.setScalar(0.03 + p * 0.08); s.material.opacity = Math.sin(p * Math.PI) * 0.2;
      }
    },
  };
  let lidRot = -0.25;
  root.traverse((o) => { if (o.isMesh && o !== hit) { o.castShadow = true; o.receiveShadow = true; } });
  return api;
}
