import * as THREE from 'three';

export const SPACE_FIREWORKS_DURATION = 44;
const DEFAULT_SEED = 20261224, EXIT_FADE = .8;

// A score, not an emitter loop. Every launch has its own time, shape, placement
// and palette. The final two formations finish at 44 s; nothing launches at 40+.
const score = [
  ['opening-left', 'comet-fans', 'fan', .35, 4.6, 340, [-27, -17, -3], 12, .12, ['#ffd589', '#ffeec4', '#bea7ef']],
  ['opening-right', 'comet-fans', 'fan', 1.25, 4.4, 360, [26, -16, 1], 11, -.12, ['#ec9db9', '#ffd18a']],
  ['opening-centre', 'comet-fans', 'fan', 2.4, 4.3, 300, [-2, -18, -1], 12.5, .06, ['#8cdeeb', '#fff0b5']],
  ['cyan-orbit', 'orbital-rings', 'ring', 4.8, 5.2, 480, [-21, 5, -2], 7.6, -.28, ['#78dce9', '#d1f8ec']],
  ['rose-orbit', 'orbital-rings', 'ring', 6.4, 5.4, 520, [20, 8, 2], 8.3, .36, ['#f19ac0', '#ffddcf']],
  ['tilted-orbit', 'orbital-rings', 'ring', 8.0, 4.9, 420, [0, 4, -3], 6.8, -.62, ['#b0bdf6', '#eeb9d9', '#fff0c4']],
  ['scarlet-peony', 'red-peonies', 'peony', 10.5, 5.2, 580, [-24, 5, 0], 7.8, 0, ['#d73e55', '#ef786f', '#ffce98']],
  ['ruby-peony', 'red-peonies', 'peony', 12.4, 5.2, 640, [0, 12, -2], 8.4, .15, ['#b82d51', '#e26480', '#ffe1af']],
  ['coral-peony', 'red-peonies', 'peony', 14.2, 5.3, 520, [25, 3, 2], 7.0, -.18, ['#e96161', '#f69f80', '#ffe6bd']],
  ['snow-west', 'snowflake-arms', 'snowflake', 17.1, 5.5, 360, [-23, 7, -2], 7.0, .12, ['#a3daf6', '#e8f9ff']],
  ['snow-crown', 'snowflake-arms', 'snowflake', 18.8, 5.6, 420, [1, 11, 1], 8.1, -.23, ['#f1fcff', '#b8cafa', '#b8edf1']],
  ['snow-east', 'snowflake-arms', 'snowflake', 20.3, 5.1, 360, [24, 4, -1], 6.5, .36, ['#8fcfe9', '#e3eefb']],
  ['willow-left', 'gold-willow', 'willow', 23.2, 7.5, 680, [-23, 7, -2], 9, -.18, ['#d7a84e', '#f6d184', '#fff0ba']],
  ['willow-middle', 'gold-willow', 'willow', 25.5, 8.0, 760, [0, 11, 1], 10, .05, ['#e7b55b', '#ffe4a1']],
  ['willow-right', 'gold-willow', 'willow', 27.5, 7.4, 640, [23, 6, -1], 8.6, .21, ['#cc9446', '#f5c98b', '#ffedbf']],
  ['rose-heart', 'double-heart', 'heart', 31.2, 6.3, 520, [-7.5, 2, -1], 10, -.11, ['#e796b5', '#ffd6d6']],
  ['peach-heart', 'double-heart', 'heart', 32.6, 6.0, 560, [8, 3, 1], 9.5, .12, ['#ffbd9b', '#ffe8bf', '#f2a7bc']],
  ['final-comet-west', 'gold-star-finale', 'fan', 35.3, 5.3, 260, [-29, -16, 0], 12, .28, ['#e5b663', '#fff1c2']],
  ['final-comet-east', 'gold-star-finale', 'fan', 36.0, 5.1, 260, [29, -15, -2], 11.5, -.28, ['#f3cd86', '#fff8dc']],
  ['gold-star', 'gold-star-finale', 'star', 36.8, 7.2, 680, [0, 7, 0], 10.8, 0, ['#eabc61', '#ffe5a0', '#fff4ce']],
  ['gold-halo', 'gold-star-finale', 'ring', 38.3, 5.7, 600, [0, 6, -3], 14, .19, ['#d6a14a', '#f6d693', '#fff1c2']],
].map(([id, chapter, kind, start, life, count, origin, radius, tilt, palette]) => Object.freeze({
  id, chapter, kind, start, life, count, origin: Object.freeze(origin), radius, tilt, palette: Object.freeze(palette),
}));
export const SPACE_FIREWORKS_SCORE = Object.freeze(score);
// Every burst except the low comet fans is preceded by a visible rocket climbing
// from below on a short sparkling tail, so shells read as launched, not spawned.
const ROCKET = 14, ROCKET_FLIGHT = .9;
const hasRocket = event => event.kind !== 'fan';
const COUNT = score.reduce((total, event) => total + event.count + (hasRocket(event) ? ROCKET : 0), 0);

function seedValue(seed) {
  if (typeof seed === 'string') {
    let value = 2166136261;
    for (let i = 0; i < seed.length; i++) value = Math.imul(value ^ seed.charCodeAt(i), 16777619);
    return value >>> 0;
  }
  return Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : DEFAULT_SEED;
}
function randomFor(seed) {
  let value = seed;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}
const smooth = x => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

function fillParticles(attributes, seed) {
  const random = randomFor(seed), color = new THREE.Color();
  const target = new THREE.Vector3(), velocity = new THREE.Vector3();
  let index = 0;
  const rocketColor = new THREE.Color('#ffdca8');
  for (const event of score) {
    if (hasRocket(event)) {
      const climb = 20 + random() * 6, sway = (random() - .5) * 3.2, launch = Math.max(0, event.start - ROCKET_FLIGHT);
      const flight = event.start - launch, drag = 1.4;
      for (let r = 0; r < ROCKET; r++, index++) {
        const delay = r * .03, life = Math.max(.05, flight - delay * .4), j = index * 3, k = index * 4;
        attributes.position.array.set([event.origin[0] + sway, event.origin[1] - climb, event.origin[2]], j);
        target.set(-sway, climb, 0);
        velocity.copy(target).multiplyScalar(drag / (1 - Math.exp(-drag * Math.max(.2, flight))));
        velocity.toArray(attributes.aVelocity.array, j); target.toArray(attributes.aFormation.array, j);
        color.copy(rocketColor).lerp(new THREE.Color(event.palette[0]), r / ROCKET * .5).multiplyScalar(1 - r / (ROCKET + 4)).toArray(attributes.aColor.array, j);
        attributes.aTiming.array.set([launch + delay, life, drag, -.25], k);
        attributes.aStyle.array.set([.07 - r * .0025, .16, launch, Math.max(.05, flight)], k);
      }
    }
    const palette = event.palette.map(hex => new THREE.Color(hex));
    const cos = Math.cos(event.tilt), sin = Math.sin(event.tilt);
    for (let i = 0; i < event.count; i++, index++) {
      let drag = .78, gravity = -.30, trail = .22, delay = random() * .28;
      const u = (i + random() * .7) / event.count;
      if (event.kind === 'fan') {
        const branch = i % 9, angle = (branch / 8 - .5) * 1.35 + event.tilt + (random() - .5) * .07;
        const strength = event.radius * (.82 + random() * .18);
        velocity.set(Math.sin(angle) * strength * .55, Math.cos(angle) * strength, (random() - .5) * .42);
        drag = .24; gravity = -.52; trail = .34 + random() * .18; delay = random() * .90;
        const age = .55 + u * 2.3, travel = (1 - Math.exp(-drag * age)) / drag;
        target.copy(velocity).multiplyScalar(travel); target.y += .5 * gravity * age * age;
      } else if (event.kind === 'willow') {
        // A round gold burst whose long-tailed stars then droop like willow
        // branches, instead of a tight upward crown that bloomed into a block.
        const angle = random() * Math.PI * 2 + event.tilt, speed = 6.2 + random() * 2.4;
        velocity.set(Math.cos(angle) * speed, Math.sin(angle) * speed * .85 + 1.2, (random() - .5) * 1.1);
        drag = .95; gravity = -.62; trail = .55 + random() * .30; delay = random() * .22;
        const age = 1.0 + u * (event.life - 1.6), travel = (1 - Math.exp(-drag * age)) / drag;
        target.copy(velocity).multiplyScalar(travel); target.y += .5 * gravity * age * age;
      } else {
        if (event.kind === 'ring') {
          const angle = u * Math.PI * 2, ring = i % 7 === 0 ? .63 : 1;
          const radius = event.radius * ring * (.985 + random() * .03);
          target.set(Math.cos(angle) * radius, Math.sin(angle) * radius * .76, Math.sin(angle) * 1.8);
          gravity = -.13; trail = .18;
        } else if (event.kind === 'peony') {
          const angle = random() * Math.PI * 2, vertical = random() * 2 - 1, ring = Math.sqrt(1 - vertical * vertical);
          const radius = event.radius * (.72 + random() * .28);
          target.set(Math.cos(angle) * ring * radius, vertical * radius * .90, Math.sin(angle) * ring * radius * .33);
          gravity = -.40; trail = .22 + random() * .12;
        } else if (event.kind === 'snowflake') {
          const arm = i % 6, branch = Math.floor(i / 6) % 5, along = .12 + random() * .88;
          const angle = arm / 6 * Math.PI * 2 + Math.PI / 2;
          let x = 0, y = along * event.radius;
          if (branch > 0) {
            const base = branch < 3 ? .43 : .68, side = branch % 2 ? -1 : 1;
            x = side * along * event.radius * .22;
            y = base * event.radius + along * event.radius * .18;
          }
          target.set(x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), (random() - .5) * .16);
          gravity = -.07; trail = .12; drag = 1.05;
        } else if (event.kind === 'heart') {
          const angle = u * Math.PI * 2, r = event.radius / 18;
          target.set(16 * Math.sin(angle) ** 3 * r, (13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) * r, Math.sin(angle * 2) * .35);
          target.multiplyScalar(.985 + random() * .03);
          gravity = -.045; trail = .14; drag = 1.35; delay = random() * .38;
        } else {
          // Ten alternating tips make a five-point star, with small inner rays.
          const segment = Math.floor(u * 10), t = u * 10 - segment;
          const a = Math.PI / 2 + segment * Math.PI / 5, b = a + Math.PI / 5;
          const r1 = event.radius * (segment % 2 ? .43 : 1), r2 = event.radius * (segment % 2 ? 1 : .43);
          target.set(THREE.MathUtils.lerp(Math.cos(a) * r1, Math.cos(b) * r2, t), THREE.MathUtils.lerp(Math.sin(a) * r1, Math.sin(b) * r2, t), (random() - .5) * .18);
          if (i % 8 === 0) target.multiplyScalar(.20 + random() * .53);
          gravity = -.035; trail = .16; drag = 1.30; delay = random() * .50;
        }
        const x = target.x; target.x = x * cos - target.y * sin; target.y = x * sin + target.y * cos;
        velocity.copy(target).multiplyScalar(drag / (1 - Math.exp(-drag * event.life * .52)));
      }
      const life = (event.life - delay) * (.90 + random() * .10), j = index * 3, k = index * 4;
      attributes.position.array.set(event.origin, j);
      velocity.toArray(attributes.aVelocity.array, j); target.toArray(attributes.aFormation.array, j);
      // Comet fans stack many stars along nine lines; keep each one dimmer so the
      // additive pile-up stays a soft fan, not a blown-out block under bloom.
      color.copy(palette[i % palette.length]).multiplyScalar((.86 + random() * .25) * (event.kind === 'fan' ? .5 : event.kind === 'willow' ? .7 : 1)).toArray(attributes.aColor.array, j);
      attributes.aTiming.array.set([event.start + delay, life, drag, gravity], k);
      attributes.aStyle.array.set([.095 + random() * .060, trail, event.start, event.life], k);
    }
  }
  for (const attribute of Object.values(attributes)) attribute.needsUpdate = true;
}

const vertexShader = `
  attribute vec3 aVelocity;
  attribute vec3 aFormation;
  attribute vec3 aColor;
  attribute vec4 aTiming;
  attribute vec4 aStyle;
  uniform float uTime;
  uniform float uOpacity;
  uniform bool uReducedMotion;
  uniform vec2 uViewport;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vAxis;
  varying float vHalfSpan;
  varying float vWidth;
  vec3 trajectory(float age) {
    float travel=(1.0-exp(-aTiming.z*age))/aTiming.z;
    return position+aVelocity*travel+vec3(0.0,.5*aTiming.w*age*age,0.0);
  }
  void main(){
    float age=uTime-aTiming.x;
    float life=aTiming.y;
    if(uReducedMotion){age=uTime-aStyle.z;life=aStyle.w;}
    vColor=aColor;vAlpha=0.0;vAxis=vec2(0.0,1.0);vHalfSpan=0.0;vWidth=1.0;
    if(age<0.0||age>=life||uOpacity<=0.0){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=1.0;return;}
    vec3 head=uReducedMotion?position+aFormation:trajectory(age);
    vec3 tail=uReducedMotion?head:trajectory(max(0.0,age-aStyle.y));
    vec4 headView=modelViewMatrix*vec4(head,1.0),tailView=modelViewMatrix*vec4(tail,1.0);
    if(headView.z>=-.1||tailView.z>=-.1){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=1.0;return;}
    vec4 headClip=projectionMatrix*headView,tailClip=projectionMatrix*tailView;
    vec2 delta=(headClip.xy/headClip.w-tailClip.xy/tailClip.w)*uViewport*.5;
    float span=length(delta);
    float radius=clamp(aStyle.x*uViewport.y*projectionMatrix[1][1]/max(1.0,-headView.z),1.15,6.0);
    if(uReducedMotion)radius*=1.35;
    float box=clamp(span+radius*2.0,2.0,64.0);
    gl_Position=projectionMatrix*((headView+tailView)*.5);gl_PointSize=box;
    vAxis=span>.001?delta/span:vec2(0.0,1.0);
    vHalfSpan=min(span/box,.88);vWidth=max(.06,2.0*radius/box);
    float envelope=smoothstep(0.0,.22,age)*(1.0-smoothstep(life*.55,life,age));
    // Bursts flash white-hot, then cool into their palette; long-lived stars
    // glitter as they fade instead of dimming uniformly.
    if(life>2.0){
      vColor=mix(vec3(1.0,.95,.86)*1.12,aColor,smoothstep(.04,.55,age));
      float phase=aStyle.x*977.0+aTiming.x*31.0;
      envelope*=mix(1.0,.42+.58*abs(sin(age*(17.0+aStyle.x*90.0)+phase)),smoothstep(life*.45,life*.75,age));
    }
    if(uReducedMotion)envelope=smoothstep(0.0,1.4,age)*(1.0-smoothstep(max(1.4,life-2.1),life,age))*.48;
    // Hundreds of stars share one birth point; fading them in as they leave it
    // stops the additive pile-up that bloom turned into a bright square.
    if(!uReducedMotion)envelope*=smoothstep(.25,2.4,length(head-position));
    vAlpha=envelope*uOpacity*(1.0-smoothstep(42.3,44.0,uTime));
  }`;
const fragmentShader = `
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vAxis;
  varying float vHalfSpan;
  varying float vWidth;
  void main(){
    vec2 p=vec2(gl_PointCoord.x*2.0-1.0,1.0-gl_PointCoord.y*2.0);
    float along=dot(p,vAxis),across=dot(p,vec2(-vAxis.y,vAxis.x));
    vec2 offset=vec2(max(abs(along)-vHalfSpan,0.0),across);
    float d2=dot(offset,offset),w2=vWidth*vWidth;
    float core=exp(-d2/max(.001,w2*.16));
    float glow=exp(-d2/max(.004,w2*.55))*.14;
    float tip=exp(-dot(p-vAxis*vHalfSpan,p-vAxis*vHalfSpan)/max(.001,w2*.12));
    // Fade to zero well inside the point sprite so bloom never shows its square.
    float edge=(1.0-smoothstep(.62,.98,abs(p.x)))*(1.0-smoothstep(.62,.98,abs(p.y)));
    float alpha=(core*.66+glow+tip*.26)*vAlpha*edge;
    if(alpha<.003)discard;
    gl_FragColor=vec4(vColor*(1.08+tip*.22),alpha);
    #include <colorspace_fragment>
  }`;

/**
 * One 44 s world-space score. Anchor is its centre; local +Z faces the viewer.
 * Only this module's Points/geometry/material are owned. No timers or text.
 * enter/seek use seconds; absent seed reuses the last seed. setTime cannot
 * resurrect an exited score. update accepts long gaps without replaying bursts.
 */
export function createSpaceFireworks({ scene, anchor, yaw = 0, reducedMotion } = {}) {
  if (!scene?.isObject3D) throw new TypeError('Space fireworks require a scene.');
  if (!anchor?.isVector3 || ![anchor.x, anchor.y, anchor.z, yaw].every(Number.isFinite)) throw new TypeError('Fireworks anchor/yaw must be finite.');
  const group = new THREE.Group(); group.name = 'space-fireworks'; group.visible = false;
  const world = new THREE.Matrix4();
  function place(nextAnchor, nextYaw, tilt = 0) {
    // tilt leans the burst plane back so a show high in the sky still faces the viewer.
    world.compose(nextAnchor, new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, nextYaw, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    scene.updateWorldMatrix(true, false); group.matrix.copy(scene.matrixWorld).invert().multiply(world);
    group.matrix.decompose(group.position, group.quaternion, group.scale); group.updateMatrixWorld(true);
  }
  group.matrixAutoUpdate = false; place(anchor, yaw); scene.add(group);
  group.userData.noWire = true;
  group.userData.fireworks = Object.freeze({ duration: SPACE_FIREWORKS_DURATION, particleCount: COUNT, score: SPACE_FIREWORKS_SCORE });
  const query = reducedMotion === undefined ? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  let reduce = reducedMotion ?? query?.matches ?? false;
  let cursor = 0, entered = false, exiting = false, exitAge = 0, disposed = false, seed = DEFAULT_SEED;
  const attributes = {
    position: new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3),
    aVelocity: new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3),
    aFormation: new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3),
    aColor: new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3),
    aTiming: new THREE.BufferAttribute(new Float32Array(COUNT * 4), 4),
    aStyle: new THREE.BufferAttribute(new Float32Array(COUNT * 4), 4),
  };
  fillParticles(attributes, seed);
  const geometry = new THREE.BufferGeometry(); for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 65);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uReducedMotion: { value: reduce }, uViewport: { value: new THREE.Vector2(1280, 720) } },
    vertexShader, fragmentShader, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: true, fog: false, toneMapped: false,
  });
  const points = new THREE.Points(geometry, material); points.name = 'space-firework-trails';
  points.castShadow = points.receiveShadow = false; points.frustumCulled = false; points.userData.noWire = true;
  points.raycast = () => {}; group.add(points);
  points.onBeforeRender = renderer => { renderer.getDrawingBufferSize(material.uniforms.uViewport.value); };
  function sync() {
    material.uniforms.uTime.value = cursor;
    material.uniforms.uOpacity.value = exiting ? 1 - smooth(exitAge / EXIT_FADE) : entered ? 1 : 0;
    group.visible = !disposed && cursor < SPACE_FIREWORKS_DURATION && (entered || exiting) && material.uniforms.uOpacity.value > 0;
  }
  function preferenceChanged(event) { if (!disposed) { reduce = !!event.matches; material.uniforms.uReducedMotion.value = reduce; } }
  query?.addEventListener?.('change', preferenceChanged);
  return {
    group,
    get active() { return group.visible && !disposed; },
    get finished() { return cursor >= SPACE_FIREWORKS_DURATION; },
    get progress() { return cursor / SPACE_FIREWORKS_DURATION; },
    get elapsed() { return cursor; },
    setPlacement(nextAnchor, nextYaw = 0, tilt = 0) {
      if (disposed || !nextAnchor?.isVector3 || ![nextAnchor.x, nextAnchor.y, nextAnchor.z, nextYaw, tilt].every(Number.isFinite)) return false;
      place(nextAnchor, nextYaw, tilt); return true;
    },
    enter({ elapsed = 0, seed: nextSeed = seed } = {}) {
      if (disposed) return false;
      const normalized = seedValue(nextSeed);
      if (normalized !== seed) { seed = normalized; fillParticles(attributes, seed); }
      cursor = Number.isFinite(elapsed) ? THREE.MathUtils.clamp(elapsed, 0, SPACE_FIREWORKS_DURATION) : 0;
      entered = true; exiting = false; exitAge = 0; sync(); return true;
    },
    setTime(seconds) {
      if (disposed || !Number.isFinite(seconds)) return false;
      cursor = THREE.MathUtils.clamp(seconds, 0, SPACE_FIREWORKS_DURATION); sync(); return true;
    },
    update(dt) {
      if (disposed || !Number.isFinite(dt) || dt <= 0) return;
      if (exiting) { exitAge = Math.min(EXIT_FADE, exitAge + dt); if (exitAge >= EXIT_FADE) exiting = false; }
      else if (entered && cursor < SPACE_FIREWORKS_DURATION) cursor = Math.min(SPACE_FIREWORKS_DURATION, cursor + dt);
      sync();
    },
    exit({ immediate = false } = {}) {
      if (disposed) return false;
      const wasVisible = group.visible; entered = false;
      if (immediate || !wasVisible) { exiting = false; exitAge = EXIT_FADE; }
      else if (!exiting) { exiting = true; exitAge = 0; }
      sync(); return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true; entered = exiting = false; group.visible = false; material.uniforms.uOpacity.value = 0;
      query?.removeEventListener?.('change', preferenceChanged);
      points.removeFromParent(); group.removeFromParent(); geometry.dispose(); material.dispose();
    },
  };
}
