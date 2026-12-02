import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const EMPTY_KEYS = new Set();
const EPSILON = 1e-8;
const clamp = THREE.MathUtils.clamp;

function obstacleCoordinates(obstacle, x, z) {
  const c = Math.cos(obstacle.yaw || 0), s = Math.sin(obstacle.yaw || 0);
  const dx = x - obstacle.x, dz = z - obstacle.z;
  return { x: c * dx - s * dz, z: s * dx + c * dz, c, s };
}

function overlaps(obstacle, x, z, radius) {
  const p = obstacleCoordinates(obstacle, x, z);
  if (obstacle.type === 'box') {
    const dx = p.x - clamp(p.x, -obstacle.halfX, obstacle.halfX);
    const dz = p.z - clamp(p.z, -obstacle.halfZ, obstacle.halfZ);
    return dx * dx + dz * dz < radius * radius - EPSILON;
  }
  const rx = (obstacle.rx ?? obstacle.r) + radius;
  const rz = (obstacle.rz ?? obstacle.r) + radius;
  return (p.x / rx) ** 2 + (p.z / rz) ** 2 < 1 - EPSILON;
}

/** Collision checks are in planet-local units, independent of its world scale. */
export function isWalkable(navigation, x, z, radius = navigation.bodyRadius) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const edge = navigation.walkRadius - radius;
  if (x * x + z * z > edge * edge + EPSILON) return false;
  return !navigation.colliders.some((obstacle) => overlaps(obstacle, x, z, radius));
}

function pushOut(obstacle, point, radius) {
  const p = obstacleCoordinates(obstacle, point.x, point.z);
  let x = p.x, z = p.z;
  if (obstacle.type === 'box') {
    const closestX = clamp(x, -obstacle.halfX, obstacle.halfX);
    const closestZ = clamp(z, -obstacle.halfZ, obstacle.halfZ);
    const dx = x - closestX, dz = z - closestZ, distance = Math.hypot(dx, dz);
    if (distance >= radius) return;
    if (distance > EPSILON) {
      x = closestX + dx / distance * radius;
      z = closestZ + dz / distance * radius;
    } else if (obstacle.halfX - Math.abs(x) < obstacle.halfZ - Math.abs(z)) {
      x = (Math.sign(x) || 1) * (obstacle.halfX + radius);
    } else {
      z = (Math.sign(z) || 1) * (obstacle.halfZ + radius);
    }
  } else {
    const rx = (obstacle.rx ?? obstacle.r) + radius;
    const rz = (obstacle.rz ?? obstacle.r) + radius;
    const distance = Math.hypot(x / rx, z / rz);
    if (distance >= 1) return;
    if (distance > EPSILON) { x /= distance; z /= distance; }
    else if (rx < rz) x = rx;
    else z = rz;
  }
  point.x = obstacle.x + p.c * x + p.s * z;
  point.z = obstacle.z - p.s * x + p.c * z;
}

function constrain(navigation, point, radius) {
  const edge = navigation.walkRadius - radius;
  // Project repeatedly so a wall at the edge cannot push a visitor off the lawn.
  for (let pass = 0; pass < 6; pass++) {
    const distance = Math.hypot(point.x, point.z);
    if (distance > edge) { point.x *= edge / distance; point.z *= edge / distance; }
    for (const obstacle of navigation.colliders) pushOut(obstacle, point, radius);
  }
  return point;
}

/** Move continuously, with small collision steps to prevent tunnelling. */
export function moveOnPlanet(navigation, position, delta, out = new THREE.Vector3()) {
  out.copy(position);
  const radius = navigation.bodyRadius;
  const length = Math.hypot(delta.x, delta.z);
  const steps = Math.max(1, Math.ceil(length / Math.min(.04, radius * .35)));
  const dx = delta.x / steps, dz = delta.z / steps;
  const candidate = new THREE.Vector3();
  for (let step = 0; step < steps; step++) {
    candidate.copy(out); candidate.x += dx; candidate.z += dz;
    constrain(navigation, candidate, radius);
    // Narrow or overlapping scenery may have no valid projection. Stay at the
    // last safe position rather than teleporting through it or onto the cliffs.
    if (isWalkable(navigation, candidate.x, candidate.z, radius)) out.copy(candidate);
  }
  out.y = navigation.topY(out.x, out.z);
  return out;
}

/**
 * A first-person walker on the little planet. No global app/window state is read.
 * `position`, movement speed and interaction ranges use planet-local units.
 * The host owns keyboard state and provides isActive() during camera transitions.
 */
export class PlanetWalker {
  constructor({ camera, canvas = null, navigation, isActive = () => true, onStep = null }) {
    if (!camera || !navigation?.root || typeof navigation.topY !== 'function') {
      throw new TypeError('PlanetWalker needs a camera and planet navigation data.');
    }
    this.camera = camera;
    this.canvas = canvas;
    this.navigation = navigation;
    this.isActive = isActive;
    this.onStep = onStep;
    this.position = navigation.spawn.clone();
    this.active = false;
    this.yaw = this.targetYaw = navigation.spawnYaw;
    this.pitch = this.targetPitch = navigation.spawnPitch ?? -.05;
    this.stepDistance = 0;
    this.dragId = null;
    this.dragDistance = 0;
    this.wasDrag = false;
    this.previousCameraUp = camera.up.clone();
    this.listeners = [];
    this.direction = new THREE.Vector3();
    this.surfaceRotation = new THREE.Quaternion();
    this.bindInput();
  }

  get engaged() { return this.active && this.isActive(); }

  localToWorld(point, out = new THREE.Vector3()) {
    this.navigation.root.updateWorldMatrix(true, false);
    return this.navigation.root.localToWorld(out.copy(point));
  }

  worldToLocal(point, out = new THREE.Vector3()) {
    this.navigation.root.updateWorldMatrix(true, false);
    return this.navigation.root.worldToLocal(out.copy(point));
  }

  poseAt(position, yaw, pitch) {
    const root = this.navigation.root;
    root.updateWorldMatrix(true, false);
    const foot = new THREE.Vector3(position.x, this.navigation.topY(position.x, position.z), position.z);
    // Follow the curved ground with the feet while keeping a stable horizon.
    // Surface normals affect walking speed, not the visitor's head orientation.
    const localRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const eye = foot.clone().addScaledVector(UP, this.navigation.eyeHeight);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(localRotation);
    const worldRotation = root.getWorldQuaternion(new THREE.Quaternion());
    return {
      position: this.localToWorld(eye),
      quaternion: worldRotation.clone().multiply(localRotation),
      target: this.localToWorld(eye.clone().addScaledVector(forward, 2)),
      up: UP.clone().applyQuaternion(worldRotation).normalize(),
    };
  }

  getSpawnPose() { return this.poseAt(this.navigation.spawn, this.navigation.spawnYaw, this.navigation.spawnPitch ?? -.05); }
  getPose() { return this.poseAt(this.position, this.yaw, this.pitch); }

  applyPose() {
    const pose = this.getPose();
    this.camera.position.copy(pose.position);
    this.camera.quaternion.copy(pose.quaternion);
    this.camera.up.copy(pose.up);
    return pose;
  }

  enter({ reset = true } = {}) {
    if (!this.active) this.previousCameraUp.copy(this.camera.up);
    this.active = true;
    this.endDrag(); this.wasDrag = false; this.stepDistance = 0;
    if (reset) {
      this.position.copy(this.navigation.spawn);
      this.setLook(this.navigation.spawnYaw, this.navigation.spawnPitch ?? -.05);
    }
    this.position.y = this.navigation.topY(this.position.x, this.position.z);
    return this.applyPose();
  }

  leave() {
    this.active = false;
    this.endDrag(); this.wasDrag = false;
    this.camera.up.copy(this.previousCameraUp);
  }

  setLook(yaw, pitch) {
    this.yaw = this.targetYaw = yaw;
    this.pitch = this.targetPitch = clamp(pitch, -1.25, 1.25);
  }

  canReach(worldPoint, range = 1.25) {
    if (!this.engaged || !worldPoint || !(range >= 0)) return false;
    const local = this.worldToLocal(worldPoint);
    if (![local.x, local.y, local.z].every(Number.isFinite)) return false;
    return Math.hypot(local.x - this.position.x, local.z - this.position.z) <= range
      && Math.abs(local.y - this.position.y) <= this.navigation.eyeHeight + .95;
  }

  update(dt, keys = EMPTY_KEYS) {
    if (!this.engaged) return;
    const elapsed = clamp(Number.isFinite(dt) ? dt : 0, 0, .1);
    const left = keys.has('KeyJ') || keys.has('Comma'), right = keys.has('KeyL') || keys.has('Period');
    this.targetYaw += (Number(left) - Number(right)) * 1.6 * elapsed;
    this.targetPitch = clamp(this.targetPitch + (Number(keys.has('KeyI')) - Number(keys.has('KeyK'))) * 1.2 * elapsed, -1.25, 1.25);
    const smooth = 1 - Math.exp(-elapsed * 14);
    this.yaw += (this.targetYaw - this.yaw) * smooth;
    this.pitch += (this.targetPitch - this.pitch) * smooth;

    const strafe = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    const ahead = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    this.direction.set(strafe, 0, -ahead);
    if (this.direction.lengthSq()) {
      this.surfaceRotation.setFromUnitVectors(UP, this.navigation.normalAt(this.position.x, this.position.z));
      const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const speed = (this.navigation.speed ?? .85) * (running ? 1.35 : 1);
      this.direction.normalize().applyAxisAngle(UP, this.yaw).applyQuaternion(this.surfaceRotation).multiplyScalar(speed * elapsed);
      const previous = this.position.clone();
      moveOnPlanet(this.navigation, this.position, this.direction, this.position);
      this.stepDistance += previous.distanceTo(this.position);
      if (this.stepDistance >= .38) { this.stepDistance %= .38; this.onStep?.(); }
    }
    // No camera bob: the small curved surface already changes the horizon gently.
    this.applyPose();
  }

  bindInput() {
    if (!this.canvas) return;
    const listen = (type, fn) => { this.canvas.addEventListener(type, fn); this.listeners.push([type, fn]); };
    listen('pointerdown', (event) => {
      if (!this.engaged || (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2)) return;
      this.dragId = event.pointerId; this.dragDistance = 0; this.wasDrag = false;
      this.lastX = event.clientX; this.lastY = event.clientY;
      try { this.canvas.setPointerCapture(event.pointerId); } catch { /* optional capture */ }
    });
    listen('pointermove', (event) => {
      if (!this.engaged || event.pointerId !== this.dragId) return;
      const dx = event.clientX - this.lastX, dy = event.clientY - this.lastY;
      this.dragDistance += Math.abs(dx) + Math.abs(dy);
      if (this.dragDistance > 6) {
        const sensitivity = event.pointerType === 'touch' ? .0045 : .0034;
        this.targetYaw -= dx * sensitivity;
        this.targetPitch = clamp(this.targetPitch - dy * sensitivity, -1.25, 1.25);
        this.canvas.classList?.add('dragging');
      }
      this.lastX = event.clientX; this.lastY = event.clientY;
    });
    const end = (event) => { if (event.pointerId === this.dragId) this.endDrag(); };
    listen('pointerup', end); listen('pointercancel', end); listen('lostpointercapture', end);
    listen('contextmenu', (event) => { if (this.engaged) event.preventDefault(); });
  }

  endDrag() {
    if (this.dragId != null) {
      const pointerId = this.dragId;
      this.dragId = null;
      this.wasDrag = this.dragDistance > 6;
      try { this.canvas?.releasePointerCapture(pointerId); } catch { /* already released */ }
    }
    this.canvas?.classList?.remove('dragging');
  }

  consumeDrag() { const wasDrag = this.wasDrag; this.wasDrag = false; return wasDrag; }

  dispose() {
    this.leave();
    for (const [type, fn] of this.listeners) this.canvas.removeEventListener(type, fn);
    this.listeners.length = 0;
  }
}
