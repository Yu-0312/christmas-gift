import * as THREE from 'three';
import { state, easeInOut, clamp } from './util.js';
import { shakeTree } from './tree.js';

// Scripted "director" demos for 9:16 and 16:9 recording.
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const SHOTS = {
  '16:9': {
    fov: 50,
    keys: [
      { t: 0, p: V(-1.35, 2.05, 2.5), l: V(1.5, 0.5, -1.85) },
      { t: 7.6, p: V(-0.9, 1.9, 1.9), l: V(1.6, 0.55, -1.9) },
      { t: 9.6, p: V(-0.5, 1.85, 1.35), l: V(2.4, 1.25, -2.3) },
      { t: 11.6, p: V(-0.7, 1.55, 1.2), l: V(1.4, 0.3, -1.7) },
      { t: 13.8, p: V(-1.2, 1.75, 1.9), l: V(1.5, 1.1, -1.8) },
      { t: 17.0, p: V(-0.4, 1.7, 0.8), l: V(0.6, 1.9, -3.4) },
    ],
    outside: { start: 17.2, orbitFrom: [-2.62, 0.2, 68], orbitTo: [-2.25, 0.12, 60], end: 26.6 },
    end: 27.2,
  },
  '9:16': {
    fov: 66,
    keys: [
      { t: 0, p: V(-0.25, 1.55, 1.25), l: V(1.75, 0.75, -1.9) },
      { t: 7.6, p: V(0.0, 1.5, 0.75), l: V(1.8, 0.75, -2.0) },
      { t: 9.6, p: V(0.3, 1.55, 0.35), l: V(2.7, 1.45, -2.4) },
      { t: 11.6, p: V(0.0, 1.25, 0.4), l: V(1.4, 0.3, -1.7) },
      { t: 13.8, p: V(-0.4, 1.5, 1.0), l: V(1.5, 1.3, -1.8) },
      { t: 17.0, p: V(-0.2, 1.7, 0.4), l: V(0.4, 1.9, -3.6) },
    ],
    outside: { start: 17.2, orbitFrom: [-2.62, 0.22, 96], orbitTo: [-2.25, 0.14, 86], end: 26.6 },
    end: 27.2,
  },
};

export class Director {
  constructor(app) { this.app = app; this.active = false; }
  play(mode) {
    const app = this.app;
    if (this.active || app.transition) return;
    this.mode = mode; this.shot = SHOTS[mode]; this.t = 0; this.events = [];
    this.active = true;
    if (app.player.locked) document.exitPointerLock?.();
    if (app.seated) app.standUp();
    document.body.classList.add('demo');
    // clean slate
    app.setWire(false);
    if (state.zeroG) app.fx.toggleZeroG(false);
    app.resetAll();
    state.outside = false;
    app.player.level = 0; app.player.floorY = 0;
    this.prevFov = app.camera.fov;
    app.camera.fov = this.shot.fov;
    app.aspectMode = mode; app.resize();
    app.fx.toast(mode === '9:16' ? '🎬 9:16 导演演示 · Esc 退出' : '🎬 16:9 导演演示 · Esc 退出');
    const s = this.shot;
    const ev = (t, fn) => this.events.push({ t, fn, done: false });
    // 6 blind boxes
    [0.9, 2.0, 3.1, 4.2, 5.3, 6.4].forEach((t, i) => ev(t, () => app.openGift([0, 3, 1, 4, 2, 5][i])));
    ev(9.7, () => shakeTree(app.fx));
    // pop candy beads into hearts
    [11.9, 12.4, 12.9, 13.35].forEach((t) => ev(t, () => {
      const beads = app.fx.bodies.filter((b) => b.kind === 'bead' && b.obj.position.y < 0.2);
      const cam = app.camera.position;
      beads.sort((a, b) => a.obj.position.distanceTo(cam) - b.obj.position.distanceTo(cam));
      const pick = beads[Math.floor(beads.length * 0.25)];
      if (pick) app.fx.popBead(pick);
    }));
    ev(14.2, () => app.fx.toggleZeroG(true));
    ev(16.6, () => app.fx.toggleZeroG(false));
    ev(s.outside.start, () => {
      const o = s.outside.orbitFrom; const c = app.HERO.target;
      const endPos = new THREE.Vector3(c.x + Math.sin(o[0]) * Math.cos(o[1]) * o[2], c.y + Math.sin(o[1]) * o[2], c.z + Math.cos(o[0]) * Math.cos(o[1]) * o[2]);
      app.toggleOutside({ dur: 3.0, endPos, endTarget: c.clone() });
    });
    ev(s.end, () => this.stop());
  }
  stop() {
    if (!this.active) return;
    const app = this.app;
    this.active = false;
    document.body.classList.remove('demo');
    app.setWire(false);
    app.camera.fov = this.prevFov || 62;
    app.aspectMode = null; app.resize();
    if (state.outside) { app.orbit.target.copy(app.HERO.target); const d = app.camera.position.clone().sub(app.orbit.target); app.orbit.radius = app.orbit.tRadius = d.length(); app.orbit.theta = app.orbit.tTheta = Math.atan2(d.x, d.z); app.orbit.phi = app.orbit.tPhi = Math.asin(clamp(d.y / d.length(), -1, 1)); }
    else { app.player.pos.set(app.camera.position.x, 0, app.camera.position.z); app.player.collide(); const e = new THREE.Euler().setFromQuaternion(app.camera.quaternion, 'YXZ'); app.player.setLook(e.y, e.x); }
    app.fx.toast('演示结束');
  }
  update(dt) {
    const app = this.app; const s = this.shot;
    this.t += dt;
    for (const e of this.events) if (!e.done && this.t >= e.t) { e.done = true; e.fn(); }
    if (!this.active) return;
    const cam = app.camera;
    if (this.t < s.outside.start) {
      const k = s.keys;
      let i = 0; while (i < k.length - 1 && this.t > k[i + 1].t) i++;
      const a = k[i], b = k[Math.min(i + 1, k.length - 1)];
      const u = b === a ? 1 : easeInOut(clamp((this.t - a.t) / (b.t - a.t), 0, 1));
      cam.position.lerpVectors(a.p, b.p, u);
      const l = new THREE.Vector3().lerpVectors(a.l, b.l, u);
      // subtle handheld drift
      cam.position.y += Math.sin(this.t * 0.9) * 0.01; cam.position.x += Math.sin(this.t * 0.6) * 0.012;
      cam.lookAt(l);
    } else if (!app.transition && this.t > s.outside.start + 3.05) {
      const o = s.outside;
      const u = easeInOut(clamp((this.t - o.start - 3.05) / (o.end - o.start - 3.05 + 2.5), 0, 1));
      const th = o.orbitFrom[0] + (o.orbitTo[0] - o.orbitFrom[0]) * u;
      const ph = o.orbitFrom[1] + (o.orbitTo[1] - o.orbitFrom[1]) * u;
      const r = o.orbitFrom[2] + (o.orbitTo[2] - o.orbitFrom[2]) * u;
      const c = app.HERO.target;
      cam.position.set(c.x + Math.sin(th) * Math.cos(ph) * r, c.y + Math.sin(ph) * r, c.z + Math.cos(th) * Math.cos(ph) * r);
      cam.lookAt(c);
    }
  }
}
