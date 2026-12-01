import * as THREE from 'three';
import { SplatMesh, dyno } from '@sparkjsdev/spark';
import { rnd, rr, heartShape, radialSprite, starFlareTexture, makeInteractive, interactives, state, colliders, clamp } from './util.js';
import { sfxPop, sfxFloat, sfxBell } from './audio.js';
import { tr, onLanguageChange } from './i18n.js';
import { ROOM } from './cabin.js';

const UP = new THREE.Vector3(0, 1, 0);

export function createFX(scene) {
  const fx = {};
  const bodies = [];
  const floaters = [];
  let zg = 0; // zero-g blend

  // ---------- toast & flash ----------
  const toastEl = document.getElementById('toast');
  let toastT = null;
  let toastSource = '';
  fx.toast = (msg) => {
    toastSource = msg;
    toastEl.textContent = tr(toastSource); toastEl.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 2600);
  };
  onLanguageChange(() => {
    if (toastEl.classList.contains('show')) toastEl.textContent = tr(toastSource);
  });
  const flashEl = document.getElementById('flash');
  const flashLight = new THREE.PointLight(0xffb0a0, 0, 6, 2); scene.add(flashLight);
  let flashT = -1;
  fx.flash = (pos) => {
    flashEl.classList.remove('go'); void flashEl.offsetWidth; flashEl.classList.add('go');
    if (pos) flashLight.position.copy(pos).add(new THREE.Vector3(0, 0.5, 0));
    flashT = 0;
  };

  // ---------- physics bodies (beads, bells, candy) ----------
  fx.addBody = (obj, { r = 0.04, vel = new THREE.Vector3(), bounce = 0.55, kind = 'bead', onBounce = null } = {}) => {
    const b = { obj, r, vel: vel.clone(), bounce, kind, onBounce, ang: new THREE.Vector3(rr(-3, 3), rr(-3, 3), rr(-3, 3)), hover: rr(0.8, 2.4), ph: rnd() * 6 };
    bodies.push(b); return b;
  };
  fx.removeBody = (obj) => { const i = bodies.findIndex((b) => b.obj === obj); if (i >= 0) bodies.splice(i, 1); };
  fx.bodies = bodies;

  // ---------- candy beads ----------
  const beadGeo = new THREE.SphereGeometry(1, 20, 14);
  const beadCols = [0xff6f91, 0xffc857, 0xff4d4d, 0xf5e6c8, 0x7fd1b9, 0xffa94d, 0xd291ff, 0x9ad0ff];
  const beadMats = beadCols.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(c).multiplyScalar(0.08) }));
  fx.spawnCandy = (pos, n = 8, spread = new THREE.Vector3(1.6, 2.2, 1.6)) => {
    for (let i = 0; i < n; i++) {
      const r = rr(0.028, 0.045);
      const m = new THREE.Mesh(beadGeo, beadMats[Math.floor(rnd() * beadMats.length)]);
      m.scale.setScalar(r); m.position.copy(pos).add(new THREE.Vector3(rr(-0.05, 0.05), rr(0, 0.08), rr(-0.05, 0.05)));
      m.castShadow = true; m.name = 'bead';
      scene.add(m);
      const a = rnd() * Math.PI * 2;
      const vel = new THREE.Vector3(Math.cos(a) * spread.x * rr(0.3, 1), spread.y * rr(0.5, 1), Math.sin(a) * spread.z * rr(0.3, 1));
      const b = fx.addBody(m, { r, vel, bounce: 0.62, kind: 'bead' });
      makeInteractive(m, '点击 · 啵！糖珠炸爱心', () => popBead(b), { priority: 2 });
    }
  };
  function popBead(b) {
    const p = b.obj.position.clone();
    sfxPop(rr(0.9, 1.25));
    fx.hearts(p, 1, { big: true });
    fx.hearts(p, 5, { mini: true });
    // shove neighbours
    for (const o of bodies) {
      if (o === b) continue;
      const d = o.obj.position.clone().sub(p); const dist = d.length();
      if (dist < 0.55 && dist > 1e-4) o.vel.add(d.normalize().multiplyScalar((0.55 - dist) * 5).add(new THREE.Vector3(0, 1.4 * (0.55 - dist) * 3, 0)));
    }
    fx.removeBody(b.obj); scene.remove(b.obj);
    const i = interactives.indexOf(b.obj); if (i >= 0) interactives.splice(i, 1);
  }
  fx.popBead = popBead;
  fx.clearBeads = () => {
    for (const b of bodies.filter((x) => x.kind === 'bead')) { fx.removeBody(b.obj); scene.remove(b.obj); const i = interactives.indexOf(b.obj); if (i >= 0) interactives.splice(i, 1); }
  };

  // ---------- 3D hearts ----------
  const heartGeo = new THREE.ExtrudeGeometry(heartShape(0.05), { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 4, curveSegments: 14 });
  heartGeo.center();
  const heartCols = [0xff7aa8, 0xffc36b, 0xff5a6e, 0xffd9a8, 0xff9ab8];
  const hearts = [];
  fx.hearts = (pos, n = 16, { big = false, mini = false, stagger = 0 } = {}) => {
    for (let i = 0; i < n; i++) {
      const c = heartCols[Math.floor(rnd() * heartCols.length)];
      const mat = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.75, roughness: 0.25, metalness: 0.35, transparent: true });
      const h = new THREE.Mesh(heartGeo, mat);
      h.position.copy(pos).add(new THREE.Vector3(rr(-0.04, 0.04), rr(-0.02, 0.05), rr(-0.04, 0.04)));
      const s = big ? 1.5 : mini ? rr(0.4, 0.62) : rr(0.6, 1.1);
      const a = rnd() * Math.PI * 2, out = big ? 0 : mini ? rr(0.15, 0.4) : rr(0.18, 0.6);
      hearts.push({ m: h, s, vel: new THREE.Vector3(Math.cos(a) * out, big ? 0.55 : rr(0.5, 1.05), Math.sin(a) * out), spin: rr(-2.4, 2.4), sway: rnd() * 6, life: -(stagger ? rnd() * stagger : 0), max: big ? 2.6 : rr(2.0, 2.8) });
      h.scale.setScalar(0.001); h.visible = hearts[hearts.length - 1].life >= 0;
      scene.add(h);
    }
  };

  // ---------- ground light ring (shockwave) ----------
  const ringMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform float uT; varying vec2 vUv;
      void main(){ float r = length(vUv-0.5)*2.0; float q = clamp(1.0-uT, 0.0, 1.0); float R = 0.15 + 0.85*(1.0-q*q*q);
        float d1 = (r-R)*22.0; float d2 = (r-R*0.82)*9.0; float band = exp(-d1*d1) + 0.35*exp(-d2*d2);
        float a = band * (1.0-uT) * smoothstep(1.0, 0.92, r);
        vec3 col = mix(vec3(1.0,0.72,0.42), vec3(1.0,0.86,0.9), r);
        gl_FragColor = vec4(col*a*2.2, a); }`,
  });
  const rings = [];
  fx.ring = (pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), ringMat());
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.012, pos.z); m.renderOrder = 6; scene.add(m);
    rings.push({ m, t: 0 });
  };

  // ---------- golden ground sigil under an opening gift ----------
  const sigilTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    g.translate(256, 256);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 250);
    glow.addColorStop(0, 'rgba(255,214,150,0.55)'); glow.addColorStop(0.35, 'rgba(255,180,110,0.18)'); glow.addColorStop(1, 'rgba(255,150,90,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 250, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,226,170,0.95)'; g.lineWidth = 3;
    for (const r of [228, 214, 150]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.lineWidth = 2;
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * 150, Math.sin(a) * 150); g.lineTo(Math.cos(a) * 214, Math.sin(a) * 214); g.stroke(); }
    // two interlocking triangles + small stars
    for (const off of [0, Math.PI]) { g.beginPath(); for (let i = 0; i <= 3; i++) { const a = off - Math.PI / 2 + i * Math.PI * 2 / 3; const x = Math.cos(a) * 150, y = Math.sin(a) * 150; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(255,236,200,1)';
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 221, Math.sin(a) * 221, i % 2 ? 2.5 : 4.5, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  })();
  const sigils = [];
  const groundLight = new THREE.PointLight(0xffc27a, 0, 3.2, 2); scene.add(groundLight);
  fx.sigil = (pos, dur = 2.2) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: sigilTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, (pos.y || 0) + 0.014, pos.z); m.renderOrder = 6; scene.add(m);
    sigils.push({ m, t: 0, dur });
    groundLight.position.set(pos.x, (pos.y || 0) + 0.25, pos.z);
  };

  // ---------- twinkling star sparkles ----------
  const sparkTex = starFlareTexture();
  const sparks = [];
  fx.sparkles = (pos, n = 10, spread = 1) => {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: rnd() < 0.7 ? 0xffe2b0 : 0xffc0d8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      s.position.copy(pos);
      const a = rnd() * Math.PI * 2, out = rr(0.15, 0.55) * spread;
      sparks.push({ s, vel: new THREE.Vector3(Math.cos(a) * out, rr(0.25, 0.85) * spread, Math.sin(a) * out), life: -rnd() * 0.25, max: rr(0.9, 1.5), size: rr(0.07, 0.16), ph: rnd() * 6 });
      scene.add(s);
    }
  };

  // ---------- stardust (points) ----------
  const dustTex = radialSprite('rgba(255,230,170,1)', 'rgba(255,180,80,0)', 64);
  const dusts = [];
  fx.stardust = (pos, color = 0xffd27a, n = 200, speed = 1.6) => {
    const p = new Float32Array(n * 3), v = [];
    for (let i = 0; i < n; i++) {
      p.set([pos.x, pos.y, pos.z], i * 3);
      const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).normalize().multiplyScalar(rr(0.2, 1) * speed);
      v.push(d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.PointsMaterial({ map: dustTex, color, size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
    dusts.push({ pts, v, life: 0, max: 1.8 });
  };

  // ---------- Spark gaussian burst pool ----------
  const bursts = [];
  const BURST_N = 6500;
  const burstCols = [[1, 0.84, 0.52], [1, 0.9, 0.68], [1, 0.95, 0.86], [1, 0.62, 0.72], [1, 0.74, 0.5], [1, 0.84, 0.52]];
  for (let k = 0; k < 3; k++) {
    const T = dyno.dynoFloat(1.0);
    const mesh = new SplatMesh({
      constructSplats: (s) => {
        const c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), col = new THREE.Color();
        for (let i = 0; i < BURST_N; i++) {
          c.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
          c.y = Math.abs(c.y) * 1.2 + 0.15;
          c.normalize().multiplyScalar(0.004 + Math.pow(rnd(), 0.75) * 0.028);
          const z = 0.0012 + Math.pow(rnd(), 2) * 0.0034; sc.set(z, z, z * rr(0.4, 1));
          const bc = burstCols[Math.floor(rnd() * burstCols.length)];
          col.setRGB(bc[0], bc[1], bc[2]);
          q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
          s.pushSplat(c, sc, q, rr(0.6, 1), col);
        }
      },
    });
    mesh.objectModifier = dyno.dynoBlock({ gsplat: dyno.Gsplat }, { gsplat: dyno.Gsplat }, ({ gsplat }) => {
      const d = new dyno.Dyno({
        inTypes: { gsplat: dyno.Gsplat, t: 'float' }, outTypes: { gsplat: dyno.Gsplat },
        statements: ({ inputs, outputs }) => dyno.unindentLines(`
          ${outputs.gsplat} = ${inputs.gsplat};
          float t = ${inputs.t};
          vec3 c = ${inputs.gsplat}.center;
          float h1 = fract(sin(float(${inputs.gsplat}.index) * 12.9898) * 43758.5453);
          float h2 = fract(sin(float(${inputs.gsplat}.index) * 78.233) * 12345.678);
          float k = 1.0 + 30.0 * (1.0 - exp(-5.2 * t));
          vec3 p = c * k;
          float ang = t * (1.8 + 3.2 * h1) * (h2 > 0.5 ? 1.0 : -1.0);
          float cs = cos(ang), sn = sin(ang);
          p.xz = vec2(cs * p.x - sn * p.z, sn * p.x + cs * p.z);
          p.y += t * (0.15 + 0.55 * h2) - 0.55 * t * t;
          ${outputs.gsplat}.center = p;
          float grow = (1.0 + 1.1 * smoothstep(0.0, 0.08, t)) * (1.0 - 0.75 * smoothstep(0.25, 1.0, t));
          ${outputs.gsplat}.scales = ${inputs.gsplat}.scales * grow;
          float tw = 0.45 + 0.55 * (0.5 + 0.5 * sin(t * 46.0 + h1 * 80.0));
          ${outputs.gsplat}.rgba.rgb *= (1.0 + 1.3 * (1.0 - smoothstep(0.0, 0.18, t))) * mix(1.0, tw, smoothstep(0.12, 0.35, t));
          ${outputs.gsplat}.rgba.a *= (1.0 - smoothstep(0.38, 1.0, t)) * smoothstep(0.0, 0.03, t + 0.005);
        `),
      });
      gsplat = d.apply({ gsplat, t: T }).gsplat;
      return { gsplat };
    });
    mesh.updateGenerator();
    mesh.visible = true; // warmed up (precompiled) in first frames, then hidden
    mesh.position.set(0, -50, 0);
    scene.add(mesh);
    bursts.push({ mesh, T, t: 1, active: false });
  }
  fx._bursts = bursts;
  let warm = 0;
  fx.burst = (pos) => {
    let b = bursts.find((x) => !x.active) || bursts[0];
    b.mesh.position.copy(pos); b.mesh.visible = true; b.t = 0; b.active = true;
  };

  // ---------- zero-g ----------
  fx.addFloater = (obj, opts = {}) => { floaters.push({ obj, base: obj.position.clone(), baseRot: obj.rotation.clone(), hover: opts.hover ?? rr(0.7, 1.8), ph: rnd() * 6, spin: new THREE.Vector3(rr(-0.6, 0.6), rr(-0.8, 0.8), rr(-0.6, 0.6)), acc: new THREE.Vector3(), enabled: true }); };
  fx.floaters = floaters;
  fx.toggleZeroG = (force) => {
    const on = force === undefined ? !state.zeroG : force;
    if (on === state.zeroG) return;
    state.zeroG = on;
    sfxFloat(on);
    fx.toast(on ? '✨ 全舱失重模式 · 开启' : '失重解除 · 重力恢复');
    if (on) for (const b of bodies) { b.vel.add(new THREE.Vector3(rr(-0.2, 0.2), rr(0.5, 1.2), rr(-0.2, 0.2))); }
    if (!on) { // bells go back on tree after zero-g off via star (requirement)
      window.__app?.reattachBells?.();
    }
  };
  fx.zg = () => zg;

  // ---------- update ----------
  const tmp = new THREE.Vector3();
  fx.update = (dt, t) => {
    // warm-up (shader precompile) then hide bursts
    if (warm < 40) { warm++; if (warm === 40) bursts.forEach((b) => { if (!b.active) b.mesh.visible = false; }); }
    for (const b of bursts) {
      if (!b.active) continue;
      b.t += dt / 1.9; b.T.value = Math.min(b.t, 1); b.mesh.updateVersion();
      if (b.t >= 1) { b.active = false; b.mesh.visible = false; }
    }
    if (flashT >= 0) { flashT += dt; flashLight.intensity = Math.max(0, 1 - flashT / 0.35) * 4.5; if (flashT > 0.35) { flashT = -1; flashLight.intensity = 0; } }
    zg += ((state.zeroG ? 1 : 0) - zg) * Math.min(1, dt * 1.4);
    // floaters
    for (const f of floaters) {
      if (!f.enabled) continue;
      const k = zg;
      f.obj.position.set(
        f.base.x + Math.sin(t * 0.4 + f.ph) * 0.12 * k,
        f.base.y + k * (f.hover + Math.sin(t * 0.7 + f.ph) * 0.12),
        f.base.z + Math.cos(t * 0.33 + f.ph) * 0.12 * k);
      f.acc.addScaledVector(f.spin, dt * k);
      f.obj.rotation.set(f.baseRot.x + f.acc.x, f.baseRot.y + f.acc.y, f.baseRot.z + f.acc.z);
      if (k < 0.002 && f.acc.lengthSq() > 0) { f.acc.multiplyScalar(0.9); }
    }
    // bodies
    for (const b of bodies) {
      const p = b.obj.position;
      if (state.zeroG) {
        b.vel.y += (b.hover - p.y) * 0.6 * dt;
        b.vel.multiplyScalar(1 - 0.6 * dt);
        b.vel.x += Math.sin(t * 0.5 + b.ph) * 0.02 * dt; b.vel.z += Math.cos(t * 0.4 + b.ph) * 0.02 * dt;
        b.obj.rotation.x += b.ang.x * 0.15 * dt; b.obj.rotation.y += b.ang.y * 0.15 * dt;
      } else {
        b.vel.y -= 9.8 * dt;
      }
      p.addScaledVector(b.vel, dt);
      // floor
      if (p.y < b.r) {
        p.y = b.r;
        if (b.vel.y < 0) {
          const sp = -b.vel.y;
          if (sp > 0.4 && b.onBounce) b.onBounce(sp);
          b.vel.y = sp > 0.25 ? sp * b.bounce : 0;
          b.vel.x *= 0.82; b.vel.z *= 0.82;
        }
        // rolling friction
        b.vel.x *= 1 - 1.2 * dt; b.vel.z *= 1 - 1.2 * dt;
        if (b.kind === 'bead') { b.obj.rotation.z -= b.vel.x / b.r * dt; b.obj.rotation.x += b.vel.z / b.r * dt; }
        else if (b.kind === 'bell') { b.obj.rotation.z += (Math.PI / 2 - b.obj.rotation.z) * Math.min(1, dt * 4); }
      } else if (!state.zeroG) {
        b.obj.rotation.x += b.ang.x * dt * 0.5; b.obj.rotation.y += b.ang.y * dt * 0.5;
      }
      if (p.y > ROOM.H - b.r) { p.y = ROOM.H - b.r; b.vel.y *= -0.5; }
      // walls
      if (p.x < ROOM.x0 + 0.05 + b.r) { p.x = ROOM.x0 + 0.05 + b.r; b.vel.x = Math.abs(b.vel.x) * 0.5; }
      if (p.x > ROOM.x1 - 0.3 - b.r) { p.x = ROOM.x1 - 0.3 - b.r; b.vel.x = -Math.abs(b.vel.x) * 0.5; }
      if (p.z < ROOM.z0 + 0.05 + b.r) { p.z = ROOM.z0 + 0.05 + b.r; b.vel.z = Math.abs(b.vel.z) * 0.5; }
      if (p.z > ROOM.z1 - 0.05 - b.r) { p.z = ROOM.z1 - 0.05 - b.r; b.vel.z = -Math.abs(b.vel.z) * 0.5; }
      // furniture (low obstacles: only when near floor)
      if (p.y < 0.5) for (const c of colliders) {
        if (c.level) continue;
        if (c.type !== 'box' || c.maxX - c.minX > 5 || c.maxZ - c.minZ > 5) continue;
        if (p.x > c.minX - b.r && p.x < c.maxX + b.r && p.z > c.minZ - b.r && p.z < c.maxZ + b.r) {
          const dl = p.x - (c.minX - b.r), dr = (c.maxX + b.r) - p.x, dn = p.z - (c.minZ - b.r), df = (c.maxZ + b.r) - p.z;
          const m = Math.min(dl, dr, dn, df);
          if (m === dl) { p.x = c.minX - b.r; b.vel.x = -Math.abs(b.vel.x) * 0.5; }
          else if (m === dr) { p.x = c.maxX + b.r; b.vel.x = Math.abs(b.vel.x) * 0.5; }
          else if (m === dn) { p.z = c.minZ - b.r; b.vel.z = -Math.abs(b.vel.z) * 0.5; }
          else { p.z = c.maxZ + b.r; b.vel.z = Math.abs(b.vel.z) * 0.5; }
        }
      }
    }
    // bead-bead separation
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      tmp.subVectors(b.obj.position, a.obj.position);
      const d = tmp.length(), min = a.r + b.r;
      if (d < min && d > 1e-5) {
        tmp.multiplyScalar(1 / d);
        const push = (min - d) / 2;
        a.obj.position.addScaledVector(tmp, -push); b.obj.position.addScaledVector(tmp, push);
        const rv = b.vel.clone().sub(a.vel).dot(tmp);
        if (rv < 0) { a.vel.addScaledVector(tmp, rv * 0.8); b.vel.addScaledVector(tmp, -rv * 0.8); }
      }
    }
    if (bodies.length || zg > 0.001 && zg < 0.999 || state.zeroG) state.shadowDirty = true;
    // hearts
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i]; h.life += dt;
      if (h.life < 0) continue;
      h.m.visible = true;
      const u = h.life / h.max;
      h.vel.x += Math.sin(h.life * 2.2 + h.sway) * 0.12 * dt;
      h.vel.multiplyScalar(1 - 0.6 * dt); h.vel.y += 0.15 * dt;
      h.m.position.addScaledVector(h.vel, dt);
      h.m.rotation.y += h.spin * dt; h.m.rotation.z = Math.sin(h.life * 3) * 0.25;
      const pop = Math.min(1, h.life / 0.25);
      h.m.scale.setScalar(h.s * (pop < 1 ? 1.25 * Math.sin(pop * Math.PI * 0.62) / 0.92 : 1));
      h.m.material.opacity = 1 - Math.max(0, (u - 0.6) / 0.4);
      if (u >= 1) { scene.remove(h.m); h.m.material.dispose(); hearts.splice(i, 1); }
    }
    // sigils (fade in, slow spin, swell, fade out) + a soft warm light pooled on the floor
    let gl = 0;
    for (let i = sigils.length - 1; i >= 0; i--) {
      const s = sigils[i]; s.t += dt; const u = s.t / s.dur;
      const a = Math.min(1, s.t / 0.25) * (1 - Math.max(0, (u - 0.55) / 0.45));
      s.m.material.opacity = a * 0.95; s.m.rotation.z = s.t * 0.6;
      s.m.scale.setScalar(0.55 + 0.6 * (1 - Math.pow(1 - Math.min(1, u * 1.6), 3)));
      gl = Math.max(gl, a);
      if (u >= 1) { scene.remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); sigils.splice(i, 1); }
    }
    groundLight.intensity = gl * 1.2;
    // rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt / 0.85; r.m.material.uniforms.uT.value = Math.min(1, r.t);
      if (r.t >= 1) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); rings.splice(i, 1); }
    }
    // sparkles
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life += dt;
      if (s.life < 0) continue;
      const u = s.life / s.max;
      s.vel.multiplyScalar(1 - 1.6 * dt); s.vel.y += 0.08 * dt;
      s.s.position.addScaledVector(s.vel, dt);
      const tw = 0.55 + 0.45 * Math.sin(s.life * 22 + s.ph);
      s.s.material.opacity = Math.sin(Math.min(1, u) * Math.PI) * tw;
      s.s.material.rotation = s.life * 1.5;
      s.s.scale.setScalar(s.size * (0.6 + 0.4 * tw));
      if (u >= 1) { scene.remove(s.s); s.s.material.dispose(); sparks.splice(i, 1); }
    }
    // dust
    for (let i = dusts.length - 1; i >= 0; i--) {
      const d = dusts[i]; d.life += dt;
      const arr = d.pts.geometry.attributes.position.array;
      for (let k = 0; k < d.v.length; k++) {
        d.v[k].multiplyScalar(1 - 1.8 * dt); d.v[k].y -= 0.25 * dt;
        arr[k * 3] += d.v[k].x * dt; arr[k * 3 + 1] += d.v[k].y * dt; arr[k * 3 + 2] += d.v[k].z * dt;
      }
      d.pts.geometry.attributes.position.needsUpdate = true;
      d.pts.material.opacity = 1 - d.life / d.max;
      if (d.life > d.max) { scene.remove(d.pts); d.pts.geometry.dispose(); dusts.splice(i, 1); }
    }
  };
  return fx;
}
