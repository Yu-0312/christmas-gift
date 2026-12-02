import * as THREE from 'three';

const DURATION = 4.8, FADE_OUT = .65, SEGMENTS = 128, DUST_COUNT = 76;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const clamp01 = value => THREE.MathUtils.clamp(value, 0, 1);
const smooth = value => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const fraction = value => value - Math.floor(value);

// The two halves start together at the bottom and meet at the upper notch.
function heartPoint(side, progress, out = new THREE.Vector3()) {
  const t = Math.PI - side * Math.PI * progress;
  return out.set(
    Math.pow(Math.sin(t), 3) * .52,
    (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) / 32 * .90,
    Math.sin(progress * Math.PI) * .018,
  );
}

/**
 * A small, world-space constellation revealed only by the host calling enter().
 * anchor is its centre in world coordinates (Vector3 or Object3D); yaw turns its
 * XY plane towards the seated viewer. No timers, audio, camera or UI are owned.
 * Suggested centre: seat.pos + rotateY([.12, .24, -1.55], seat.yaw).
 */
export function createForeverMoment({ scene, anchor, yaw = 0, reducedMotion } = {}) {
  if (!scene?.isObject3D) throw new TypeError('Forever moment requires a scene.');
  const group = new THREE.Group(); group.name = 'forever-constellation'; group.visible = false;
  scene.add(group);
  let phase = 'idle', elapsed = 0, exitElapsed = 0, disposed = false;
  let currentAnchor = anchor, currentYaw = yaw;
  const query = reducedMotion === undefined ? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  let reduce = reducedMotion ?? query?.matches ?? false;
  const framePosition = new THREE.Vector3(), parentRotation = new THREE.Quaternion(), worldYaw = new THREE.Quaternion();
  const noRaycast = () => {};
  const mark = object => {
    object.castShadow = object.receiveShadow = false;
    object.userData.noWire = true; object.raycast = noRaycast;
    return object;
  };
  mark(group);

  const threadMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(0xffd28d).multiplyScalar(1.45), transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const threads = [-1, 1].map(side => {
    const points = Array.from({ length: SEGMENTS + 1 }, (_, i) => heartPoint(side, i / SEGMENTS));
    const geometry = new THREE.BufferGeometry().setFromPoints(points); geometry.setDrawRange(0, 0);
    const line = mark(new THREE.Line(geometry, threadMaterial)); line.name = `forever-thread-${side}`; group.add(line); return line;
  });

  // Two faint silk trails accompany the ascent, then disappear completely.
  const trailMaterial = threadMaterial.clone(); trailMaterial.color.multiplyScalar(.75);
  const trails = [-1, 1].map(side => {
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(-.06, -.60, .15), new THREE.Vector3(side * .22, -.39, .15),
      new THREE.Vector3(side * .38, -.23, .03), heartPoint(side, .38),
    );
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(64)); geometry.setDrawRange(0, 0);
    const line = mark(new THREE.Line(geometry, trailMaterial)); group.add(line); return line;
  });

  const stars = [
    { side: 1, progress: 0 },
    ...[-1, 1].flatMap(side => [.18, .38, .60, .80].map(progress => ({ side, progress }))),
    { side: 1, progress: 1 },
  ].map((star, index) => ({ ...star, position: heartPoint(star.side, star.progress), phase: index * 2.399 }));
  const count = DUST_COUNT + stars.length;
  const positions = new Float32Array(count * 3), sizes = new Float32Array(count), alphas = new Float32Array(count), kinds = new Float32Array(count);
  const dust = Array.from({ length: DUST_COUNT }, (_, index) => {
    const a = fraction(index * .61803398875), b = fraction(index * .754877666), side = index % 2 ? 1 : -1;
    const progress = .12 + .88 * a, target = heartPoint(side, progress);
    const source = new THREE.Vector3(-.06 + (b - .5) * .12, -.60 + (a - .5) * .045, .15 + (fraction(index * .56984) - .5) * .06);
    const finish = 1.4 + progress * 3.2, travel = 1.35 + b * .22;
    sizes[index] = .012 + b * .014;
    return {
      source, target, start: finish - travel, travel,
      control1: new THREE.Vector3(source.x + side * (.12 + b * .08), -.33, .20),
      control2: new THREE.Vector3(target.x + side * .09, target.y - .12, .03),
    };
  });
  stars.forEach((star, index) => {
    const id = DUST_COUNT + index;
    star.position.toArray(positions, id * 3); sizes[id] = star.progress === .80 ? .073 : .056; kinds[id] = 1;
  });
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  particleGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  particleGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
  particleGeometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  const particleMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uOpacity: { value: 0 }, uViewport: { value: 600 }, uColor: { value: new THREE.Color(0xffdfa4).multiplyScalar(1.45) } },
    vertexShader: `
      attribute float aSize; attribute float aAlpha; attribute float aKind;
      uniform float uViewport; varying float vAlpha; varying float vKind;
      void main(){
        vec4 viewPosition=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*viewPosition;
        gl_PointSize=clamp(aSize*uViewport*projectionMatrix[1][1]/max(.1,-viewPosition.z),1.0,36.0);
        vAlpha=aAlpha;vKind=aKind;
      }`,
    fragmentShader: `
      uniform float uOpacity; uniform vec3 uColor; varying float vAlpha; varying float vKind;
      void main(){
        vec2 p=gl_PointCoord*2.0-1.0;float r2=dot(p,p);
        float core=exp(-r2*18.0),glow=exp(-r2*3.0)*.15;
        float crossGlow=exp(-abs(p.x)*28.0)*exp(-abs(p.y)*2.8)+exp(-abs(p.y)*28.0)*exp(-abs(p.x)*2.8);
        float alpha=(core*.75+glow+crossGlow*.28*vKind)*vAlpha*uOpacity;
        if(alpha<.004)discard;
        gl_FragColor=vec4(uColor*(.85+vKind*.3),alpha);
      }`,
  });
  const points = mark(new THREE.Points(particleGeometry, particleMaterial)); points.name = 'forever-stardust'; points.frustumCulled = false;
  const bufferSize = new THREE.Vector2();
  points.onBeforeRender = renderer => { particleMaterial.uniforms.uViewport.value = renderer.getDrawingBufferSize(bufferSize).y * .5; };
  group.add(points);

  function setAnchor(nextAnchor = currentAnchor, nextYaw = currentYaw) {
    if (disposed) return false;
    if (!Number.isFinite(nextYaw)) throw new TypeError('Forever yaw must be finite.');
    if (nextAnchor?.isObject3D) nextAnchor.getWorldPosition(framePosition);
    else if (nextAnchor?.isVector3) framePosition.copy(nextAnchor);
    else throw new TypeError('Forever anchor must be a Vector3 or Object3D.');
    if (![framePosition.x, framePosition.y, framePosition.z].every(Number.isFinite)) throw new TypeError('Forever anchor must be finite.');
    currentAnchor = nextAnchor; currentYaw = nextYaw;
    scene.updateWorldMatrix(true, false); group.position.copy(scene.worldToLocal(framePosition));
    scene.getWorldQuaternion(parentRotation).invert(); worldYaw.setFromAxisAngle(Y_AXIS, nextYaw);
    group.quaternion.copy(parentRotation.multiply(worldYaw));
    return true;
  }

  function render() {
    const envelope = phase === 'exiting' ? 1 - smooth(exitElapsed / FADE_OUT) : reduce ? 1 : smooth(elapsed / .55);
    const reveal = reduce ? 1 : clamp01((elapsed - 1.4) / 3.2);
    const breathing = reduce ? 1 : .94 + Math.sin(elapsed * .72) * .06;
    threadMaterial.opacity = .62 * envelope * breathing;
    const vertices = reveal > 0 ? Math.min(SEGMENTS + 1, Math.floor(reveal * SEGMENTS) + 1) : 0;
    threads.forEach(line => line.geometry.setDrawRange(0, vertices));
    trailMaterial.opacity = reduce ? 0 : .17 * envelope * smooth((elapsed - .25) / .8) * (1 - smooth((elapsed - 2.5) / 1.6));
    const trailVertices = Math.min(65, Math.floor(clamp01((elapsed - .25) / 1.8) * 65));
    trails.forEach(line => line.geometry.setDrawRange(0, reduce ? 0 : trailVertices));
    particleMaterial.uniforms.uOpacity.value = envelope;
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i], t = clamp01((elapsed - d.start) / d.travel), s = 1 - t;
      for (let axis = 0; axis < 3; axis++) positions[i * 3 + axis] = s * s * s * d.source.getComponent(axis) + 3 * s * s * t * d.control1.getComponent(axis) + 3 * s * t * t * d.control2.getComponent(axis) + t * t * t * d.target.getComponent(axis);
      alphas[i] = reduce || elapsed <= d.start || t >= 1 ? 0 : Math.sin(t * Math.PI) * .76;
    }
    stars.forEach((star, index) => {
      const appeared = reduce ? 1 : smooth((elapsed - (1.4 + star.progress * 3.2) + .12) / .5);
      alphas[DUST_COUNT + index] = appeared * (reduce ? .86 : .82 + Math.sin(elapsed * .80 + star.phase) * .08);
    });
    particleGeometry.attributes.position.needsUpdate = true;
    particleGeometry.attributes.aAlpha.needsUpdate = true;
  }

  function enter(options = {}) {
    if (disposed) return false;
    setAnchor(options.anchor ?? currentAnchor, options.yaw ?? currentYaw);
    if (phase === 'entering' || phase === 'holding') return false;
    elapsed = reduce ? DURATION : 0; exitElapsed = 0; phase = reduce ? 'holding' : 'entering'; group.visible = true; render();
    return true;
  }

  function exit({ immediate = false } = {}) {
    if (disposed || phase === 'idle' || (phase === 'exiting' && !immediate && !reduce)) return false;
    if (immediate || reduce) { phase = 'idle'; group.visible = false; elapsed = 0; }
    else { phase = 'exiting'; exitElapsed = 0; }
    return true;
  }

  function update(dt) {
    if (disposed || phase === 'idle') return;
    const delta = Number.isFinite(dt) ? THREE.MathUtils.clamp(dt, 0, .25) : 0;
    if (phase === 'exiting') {
      exitElapsed += delta;
      if (exitElapsed >= FADE_OUT) { phase = 'idle'; group.visible = false; elapsed = 0; return; }
    } else if (!reduce) {
      elapsed += delta;
      if (elapsed >= DURATION) phase = 'holding';
    }
    if (!reduce || phase === 'exiting') render();
  }

  function setReducedMotion(value) {
    if (disposed) return;
    reduce = !!value;
    if (phase === 'idle') return;
    if (reduce) {
      if (phase === 'exiting') { phase = 'idle'; group.visible = false; elapsed = 0; return; }
      elapsed = DURATION; phase = 'holding';
    }
    render();
  }
  const motionChange = event => setReducedMotion(event.matches);
  query?.addEventListener?.('change', motionChange);
  if (query && !query.addEventListener) query.addListener?.(motionChange);

  function dispose() {
    if (disposed) return;
    disposed = true; phase = 'idle'; group.visible = false; group.removeFromParent();
    query?.removeEventListener?.('change', motionChange);
    if (query && !query.removeEventListener) query.removeListener?.(motionChange);
    for (const line of [...threads, ...trails]) line.geometry.dispose();
    threadMaterial.dispose(); trailMaterial.dispose(); particleGeometry.dispose(); particleMaterial.dispose(); group.clear();
  }

  try { setAnchor(); } catch (error) { dispose(); throw error; }
  return {
    group, enter, exit, update, dispose, setAnchor, setReducedMotion,
    get active() { return phase === 'entering' || phase === 'holding'; },
    get progress() { return phase === 'idle' ? 0 : clamp01(elapsed / DURATION); },
    get reducedMotion() { return reduce; },
  };
}
