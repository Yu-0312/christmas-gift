import * as THREE from 'three';
import { colliders, clamp, lerp } from './util.js';
import { sfxStep } from './audio.js';

export const STAND = 1.66, CROUCH = 0.78, RADIUS = 0.27;

export class Player {
  constructor(camera, dom) {
    this.camera = camera; this.dom = dom;
    this.pos = new THREE.Vector3(0, 0, 2.35);
    this.yaw = 0; this.pitch = -0.06; this.tYaw = 0; this.tPitch = -0.06;
    this.eye = STAND; this.crouch = false;
    this.level = 0; this.floorY = 0;
    this.vel = new THREE.Vector3();
    this.keys = new Set();
    this.rDrag = false; this.locked = false;
    this.bob = 0; this.stepAcc = 0; this.enabled = true; this.edgeLook = false;
    this.mouse = new THREE.Vector2(0, 0); this.mouseIn = false;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    // drag-to-look: right button, left button, or touch. A left press that moves
    // more than a few pixels becomes a look-drag and does NOT fire an interaction click.
    this.dragId = null; this.dragDist = 0; this.dragBtn = -1; this.wasDrag = false;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', (e) => {
      if (this.locked || window.__app?.state?.outside) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      this.dragId = e.pointerId; this.dragBtn = e.button; this.dragDist = 0;
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.rDrag = true;
      try { dom.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    const endDrag = (e) => {
      if (e.pointerId !== this.dragId) return;
      this.wasDrag = this.dragDist > 6;
      this.dragId = null; this.rDrag = false;
      dom.classList.remove('dragging');
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('pointermove', (e) => {
      const r = dom.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.mouseIn = true;
      if (!this.enabled) return;
      if (this.locked) {
        this.tYaw -= e.movementX * 0.0022; this.tPitch -= e.movementY * 0.0022;
      } else if (this.rDrag && e.pointerId === this.dragId) {
        const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
        this.dragDist += Math.abs(dx) + Math.abs(dy);
        // ignore the first few pixels of a left/touch press so plain clicks never nudge the view
        if (this.dragBtn === 2 || this.dragDist > 6) {
          const s = e.pointerType === 'touch' ? 0.005 : 0.0034;
          this.tYaw -= dx * s; this.tPitch -= dy * s;
          dom.classList.add('dragging');
        }
        this.lastX = e.clientX; this.lastY = e.clientY;
      }
      this.tPitch = clamp(this.tPitch, -1.35, 1.35);
    });
    dom.addEventListener('pointerleave', () => { this.mouseIn = false; });
    dom.addEventListener('pointerenter', () => { this.mouseIn = true; });
    // keyboard look (Q/E are taken outside; use , and . or J/L as alternates)
    this.lookKeys = { KeyJ: -1, KeyL: 1, Comma: -1, Period: 1 };
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
      document.body.classList.toggle('locked', this.locked);
    });
  }
  setLook(yaw, pitch) { this.yaw = this.tYaw = yaw; this.pitch = this.tPitch = pitch; }
  lookAt(target) {
    const d = target.clone().sub(this.camera.position);
    this.setLook(Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)));
  }
  requestLock() { if (!this.locked) this.toggleLock(); }
  toggleLock() {
    if (this.locked) { document.exitPointerLock?.(); return true; }
    try {
      const p = this.dom.requestPointerLock?.();
      if (p && p.catch) p.catch(() => window.__app?.fx.toast('当前环境不允许锁定鼠标 · 可直接拖动画面转头'));
      return true;
    } catch (e) { window.__app?.fx.toast('当前环境不允许锁定鼠标 · 可直接拖动画面转头'); return false; }
  }
  toggleCrouch() { this.crouch = !this.crouch; }
  consumeDrag() { const d = this.wasDrag; this.wasDrag = false; return d; }
  update(dt) {
    if (this.enabled) {
      const ks = this.keys;
      const yawIn = (ks.has('KeyJ') || ks.has('Comma') ? 1 : 0) - (ks.has('KeyL') || ks.has('Period') ? 1 : 0);
      const pitIn = (ks.has('KeyI') ? 1 : 0) - (ks.has('KeyK') ? 1 : 0);
      this.tYaw += yawIn * 1.6 * dt; this.tPitch = clamp(this.tPitch + pitIn * 1.2 * dt, -1.35, 1.35);
      // free-roam without holding anything: resting the cursor near the left/right edge turns the view
      if (!this.locked && !this.rDrag && this.mouseIn && this.edgeLook) {
        const ax = Math.abs(this.mouse.x);
        if (ax > 0.78 && Math.abs(this.mouse.y) < 0.8) this.tYaw -= Math.sign(this.mouse.x) * Math.pow((ax - 0.78) / 0.22, 1.5) * 1.5 * dt;
      }
    }
    const k = 1 - Math.exp(-dt * (this.locked ? 30 : 11));
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    // seated: look around freely, no walking
    if (this.seat) {
      this.camera.position.copy(this.seat);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      this.vel.set(0, 0, 0);
      return;
    }
    // movement
    let fx = 0, fz = 0;
    if (this.enabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fz += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) fx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) fx += 1;
    }
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = (this.crouch ? 0.9 : run ? 3.1 : 1.65);
    const dir = new THREE.Vector3(fx, 0, fz);
    if (dir.lengthSq() > 0) dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiplyScalar(speed);
    this.vel.lerp(dir, 1 - Math.exp(-dt * (dir.lengthSq() > 0 ? 7 : 8)));
    const prev = this.pos.clone();
    this.pos.addScaledVector(this.vel, dt);
    this.collide();
    const moved = Math.hypot(this.pos.x - prev.x, this.pos.z - prev.z);
    // head-bob (restrained) + footsteps
    if (moved > 1e-4) {
      this.bob += moved * (run ? 6.5 : 7.5);
      this.stepAcc += moved;
      const stride = run ? 0.75 : 0.6;
      if (this.stepAcc > stride) { this.stepAcc = 0; sfxStep(this.crouch ? 0.5 : run ? 1.1 : 0.8); }
    }
    // A soft sway rather than a step-by-step bounce; it eases in and out with
    // speed so starting and stopping never jolts the view.
    this.bobAmt = (this.bobAmt ?? 0) + (Math.min(1, this.vel.length() / 1.6) - (this.bobAmt ?? 0)) * (1 - Math.exp(-dt * 5));
    const bobAmt = this.bobAmt;
    const targetEye = this.crouch ? CROUCH : STAND;
    this.eye += (targetEye - this.eye) * (1 - Math.exp(-dt * 7));
    this.camera.position.set(this.pos.x, this.floorY + this.eye + Math.sin(this.bob) * 0.0045 * bobAmt, this.pos.z);
    this.camera.rotation.set(0, 0, 0, 'YXZ');
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw; this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }
  collide() {
    const p = this.pos;
    for (let it = 0; it < 3; it++) {
      for (const c of colliders) {
        if ((c.level || 0) !== this.level) continue;
        if (c.type === 'box') {
          const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
          let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
          if (d2 < RADIUS * RADIUS) {
            if (d2 < 1e-8) { // inside: push out along shallowest axis
              const opts = [[p.x - c.minX, -1, 0], [c.maxX - p.x, 1, 0], [p.z - c.minZ, 0, -1], [c.maxZ - p.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];
              p.x += opts[1] * (opts[0] + RADIUS); p.z += opts[2] * (opts[0] + RADIUS);
            } else {
              const d = Math.sqrt(d2), push = RADIUS - d; p.x += dx / d * push; p.z += dz / d * push; // slide along normal
              const n = new THREE.Vector3(dx / d, 0, dz / d); const vn = this.vel.dot(n); if (vn < 0) this.vel.addScaledVector(n, -vn);
            }
          }
        } else {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + RADIUS;
          if (d < m && d > 1e-6) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); }
        }
      }
    }
  }
}
