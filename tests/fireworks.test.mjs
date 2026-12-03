import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { createSpaceFireworks, SPACE_FIREWORKS_DURATION, SPACE_FIREWORKS_SCORE } from '../src/fireworks.js';

const near = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
const create = options => createSpaceFireworks({ scene: new THREE.Scene(), anchor: new THREE.Vector3(0, 12, -70), reducedMotion: false, ...options });
function digest(geometry) {
  const hash = createHash('sha256');
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    hash.update(name); hash.update(new Uint8Array(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength));
  }
  return hash.digest('hex');
}

test('the score has seven distinct chapters and a deliberate final 24 seconds', () => {
  const events = SPACE_FIREWORKS_SCORE;
  assert.equal(SPACE_FIREWORKS_DURATION, 72);
  assert.ok(new Set(events.map(e => e.chapter)).size >= 7);
  assert.ok(new Set(events.map(e => e.kind)).size >= 7);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  const signatures = events.map(({ kind, origin, radius, tilt, palette }) => JSON.stringify({ kind, origin, radius, tilt, palette }));
  assert.equal(new Set(signatures).size, events.length, 'no identical burst reused at another time');
  assert.ok(events.every(e => e.start < 68 && e.start + e.life <= 72 + 1e-6));
  near(Math.max(...events.map(e => e.start + e.life)), 72);
  assert.ok(events.some(e => e.kind === 'heart' && e.start >= 30));
  assert.ok(events.some(e => e.kind === 'star' && e.start >= 36));
  for (let time = 48; time < 71.9; time += .25) assert.ok(events.some(e => e.start <= time && e.start + e.life > time), `late score is empty at ${time}`);
  assert.ok(Object.isFrozen(events) && events.every(Object.isFrozen));
});

test('one bounded particle buffer contains finite data, fitted static formations and safe rendering flags', () => {
  const scene = new THREE.Scene(), show = create({ scene });
  try {
    assert.equal(scene.children.length, 1); assert.equal(show.group.children.length, 1);
    const points = show.group.children[0], { geometry, material } = points, attr = geometry.attributes;
    assert.ok(points.isPoints); assert.ok(attr.position.count <= 24000);
    assert.equal(attr.position.count, show.group.userData.fireworks.particleCount);
    for (const attribute of Object.values(attr)) {
      assert.equal(attribute.count, attr.position.count);
      for (const value of attribute.array) assert.ok(Number.isFinite(value));
    }
    for (let i = 0; i < attr.position.count; i++) {
      const birth = attr.aTiming.getX(i), life = attr.aTiming.getY(i);
      assert.ok(birth >= 0 && birth < 68); assert.ok(life > 0 && birth + life <= 72.00001);
      assert.ok(attr.aTiming.getZ(i) > 0, 'drag denominator cannot be zero');
      assert.ok(attr.aStyle.getX(i) > 0 && attr.aStyle.getY(i) < 1);
      assert.ok(Math.abs(attr.position.getX(i) + attr.aFormation.getX(i)) < 42);
      assert.ok(Math.abs(attr.position.getY(i) + attr.aFormation.getY(i)) < 23);
      assert.ok(Math.abs(attr.position.getZ(i) + attr.aFormation.getZ(i)) < 8);
    }
    // Actual birth/lifetime data, not only descriptive chapter timings.
    let peak = 0;
    for (let time = 0; time < 72; time += .25) {
      let live = 0;
      for (let i = 0; i < attr.position.count; i++) if (time >= attr.aTiming.getX(i) && time < attr.aTiming.getX(i) + attr.aTiming.getY(i)) live++;
      peak = Math.max(peak, live);
      if (time >= .75 && time < 71.5) assert.ok(live > 0, `unintended empty interval at ${time}s`);
    }
    assert.ok(peak > 1000 && peak < 12000);
    assert.equal(points.castShadow, false); assert.equal(points.receiveShadow, false);
    assert.equal(material.depthWrite, false); assert.equal(material.blending, THREE.AdditiveBlending);
    assert.equal(material.fog, false); assert.equal(points.frustumCulled, false);
    assert.deepEqual(new THREE.Raycaster().intersectObject(show.group, true), []);
    const viewport = material.uniforms.uViewport.value;
    points.onBeforeRender({ getDrawingBufferSize(out) { out.set(1920, 1080); return out; } });
    assert.equal(material.uniforms.uViewport.value, viewport); near(viewport.y, 1080);
  } finally { show.dispose(); }
});

test('world-space anchor and facing are correct even under a transformed parent', () => {
  const scene = new THREE.Group(); scene.position.set(4, -2, 8); scene.rotation.set(.12, -.4, .07); scene.scale.set(1.5, .8, 1.1);
  const anchor = new THREE.Vector3(12, 22, -70), original = anchor.clone(), yaw = .37;
  const show = create({ scene, anchor, yaw });
  try {
    scene.updateMatrixWorld(true);
    near(show.group.getWorldPosition(new THREE.Vector3()).distanceTo(anchor), 0);
    const direction = new THREE.Vector3(0, 0, 1).transformDirection(show.group.matrixWorld);
    near(direction.distanceTo(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))), 0);
    near(new THREE.Vector3().setFromMatrixScale(show.group.matrixWorld).distanceTo(new THREE.Vector3(1, 1, 1)), 0);
    assert.deepEqual(anchor, original, 'the caller’s anchor is not mutated');
  } finally { show.dispose(); }
});

test('moving a running show to another seat preserves time and the full world transform',()=>{
  const scene=new THREE.Group();scene.position.set(-4,3,9);scene.rotation.set(.23,-.7,.18);scene.scale.set(.8,1.6,1.1);
  const show=create({scene});
  try{
    show.enter({elapsed:17.25,seed:'seated-pair'});
    const data=digest(show.group.children[0].geometry);
    for(const [x,y,z,yaw,tilt]of[[68,34,-30,-1.08,.36],[47,57,-26,-1,.70]]){
      const anchor=new THREE.Vector3(x,y,z),before=anchor.clone();
      assert.equal(show.setPlacement(anchor,yaw,tilt),true);scene.updateMatrixWorld(true);
      const expected=new THREE.Matrix4().compose(anchor,new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt,yaw,0,'YXZ')),new THREE.Vector3(1,1,1));
      show.group.matrixWorld.elements.forEach((value,i)=>near(value,expected.elements[i]));
      assert.deepEqual(anchor,before);near(show.elapsed,17.25);assert.equal(show.active,true);
      assert.equal(digest(show.group.children[0].geometry),data,'placement does not regenerate the shared score');
    }
    const matrix=show.group.matrix.clone();
    assert.equal(show.setPlacement(new THREE.Vector3(NaN,2,3)),false);
    assert.equal(show.setPlacement(new THREE.Vector3(),0,Infinity),false);
    assert.deepEqual(show.group.matrix,matrix);
    show.dispose();assert.equal(show.setPlacement(new THREE.Vector3()),false);
  }finally{show.dispose();}
});

test('each aerial burst has a rocket that climbs to its own centre and sheds falling sparks before the burst',()=>{
  const show=create();
  try{
    const attributes=show.group.children[0].geometry.attributes;
    let index=0,rockets=0;
    for(const event of SPACE_FIREWORKS_SCORE){
      if(event.kind!=='fan'&&event.kind!=='crackle'){
        const birth=attributes.aTiming.getX(index),flight=event.start-birth,drag=attributes.aTiming.getZ(index);
        const start=new THREE.Vector3().fromBufferAttribute(attributes.position,index);
        const velocity=new THREE.Vector3().fromBufferAttribute(attributes.aVelocity,index);
        const arrival=start.clone().addScaledVector(velocity,(1-Math.exp(-drag*flight))/drag);
        arrival.y+=.5*attributes.aTiming.getW(index)*flight*flight;
        assert.ok(flight>.85&&flight<.95);assert.ok(start.y<event.origin[1]-19);
        assert.ok(arrival.distanceTo(new THREE.Vector3(...event.origin))<.15,'rocket reaches its own burst, including gravity');
        for(let trail=0;trail<14;trail++)assert.ok(attributes.aTiming.getX(index+trail)<event.start);
        for(let spark=14;spark<28;spark++){
          assert.ok(attributes.aTiming.getX(index+spark)<event.start,'sparks are shed during the climb');
          assert.equal(attributes.aFx.getX(index+spark),-1);
        }
        for(let particle=0;particle<28;particle++){
          const rest=new THREE.Vector3().fromBufferAttribute(attributes.position,index+particle)
            .add(new THREE.Vector3().fromBufferAttribute(attributes.aFormation,index+particle));
          assert.ok(rest.distanceTo(new THREE.Vector3(...event.origin))<5e-6,'gentle-mode rockets and sparks rest at their burst centre');
        }
        index+=28;rockets++;
      }
      for(let particle=0;particle<event.count;particle++){
        assert.ok(attributes.aTiming.getX(index+particle)>=event.start-1e-5);
        if(event.kind==='crackle')assert.ok(Math.abs(attributes.position.getX(index+particle)-event.origin[0])<=event.radius+1e-6);
        else near(attributes.position.getX(index+particle),event.origin[0]);
      }
      index+=event.count;
    }
    assert.equal(index,attributes.position.count);
    assert.equal(rockets,SPACE_FIREWORKS_SCORE.filter(event=>event.kind!=='fan'&&event.kind!=='crackle').length);
  }finally{show.dispose();}
});

test('rings and chrysanthemums have one outer shell without a nested inner circle',()=>{
  const show=create();
  try{
    const attributes=show.group.children[0].geometry.attributes;
    for(const seed of [20261224,42,'shared-room']){
      show.enter({seed});let index=0;
      for(const event of SPACE_FIREWORKS_SCORE){
        if(event.kind!=='fan'&&event.kind!=='crackle')index+=28;
        let checked=0;
        for(let particle=0;particle<event.count;particle++){
          const target=new THREE.Vector3().fromBufferAttribute(attributes.aFormation,index+particle);
          if(event.kind==='ring'){
            // Undo the score's tilt and ellipse before measuring the radial band.
            target.applyAxisAngle(new THREE.Vector3(0,0,1),-event.tilt);
            const radius=Math.hypot(target.x,target.y/.76)/event.radius;
            assert.ok(radius>.98499&&radius<1.01501,`${event.id}: one ring, including every star`);checked++;
          }else if(event.kind==='chrysanthemum'&&Math.abs(event.origin[2]+target.z)<7.5-1e-5){
            // The front/back safety plane clips some stars in depth. All the
            // remaining stars must lie on the same thin spherical shell.
            const radius=target.length()/event.radius;
            assert.ok(radius>.95499&&radius<1.00001,`${event.id}: no inner pistil shell`);checked++;
          }
        }
        if(event.kind==='ring'||event.kind==='chrysanthemum')assert.ok(checked>event.count*.7,'most of the shell is measured without depth clipping');
        index+=event.count;
      }
    }
  }finally{show.dispose();}
});

test('large gaps of at least 30 seconds seek analytically, complete once at 72 and never loop', () => {
  const a = create(), b = create();
  try {
    a.update(100); near(a.elapsed, 0); assert.equal(a.active, false); assert.equal(a.finished, false);
    a.enter({ elapsed: 2.25, seed: 'shared-room' }); a.update(31.5);
    b.enter({ elapsed: 33.75, seed: 'shared-room' });
    near(a.elapsed, b.elapsed); near(a.progress, 33.75 / 72);
    const ap = a.group.children[0], bp = b.group.children[0];
    near(ap.material.uniforms.uTime.value, bp.material.uniforms.uTime.value);
    assert.equal(digest(ap.geometry), digest(bp.geometry));
    a.update(40); near(a.elapsed, 72); near(a.progress, 1);
    assert.equal(a.finished, true); assert.equal(a.active, false); assert.equal(a.group.visible, false);
    a.update(300); near(a.elapsed, 72); assert.equal(a.active, false);
    a.setTime(10); near(a.elapsed, 10); assert.equal(a.active, true, 'explicit seek can rewind a naturally ended performance');
    a.exit({ immediate: true }); a.setTime(2); assert.equal(a.active, false, 'sync cannot resurrect an exited performance');
    a.enter({ elapsed: 80 }); near(a.elapsed, 72); assert.equal(a.finished, true); assert.equal(a.active, false);
  } finally { a.dispose(); b.dispose(); }
});

test('replays reuse every object and buffer; equal seeds reproduce the score without timers', () => {
  const originalTimeout = globalThis.setTimeout;
  globalThis.setTimeout = () => { throw new Error('Fireworks must use the host clock.'); };
  let show;
  try {
    show = create();
    const points = show.group.children[0], geometry = points.geometry, material = points.material;
    const buffers = Object.fromEntries(Object.entries(geometry.attributes).map(([name, attr]) => [name, attr.array]));
    show.enter({ seed: 42 }); const first = digest(geometry);
    for (let replay = 0; replay < 8; replay++) {
      show.enter({ seed: 42 });
      for (let frame = 0; frame < 150; frame++) show.update(.5);
      assert.equal(show.finished, true); show.exit({ immediate: true });
      assert.equal(show.group.children.length, 1); assert.equal(show.group.children[0], points);
      assert.equal(points.geometry, geometry); assert.equal(points.material, material);
      assert.equal(digest(geometry), first);
      for (const [name, array] of Object.entries(buffers)) assert.equal(geometry.attributes[name].array, array);
    }
    show.enter({ seed: 43 }); assert.notEqual(digest(geometry), first);
    show.enter({ seed: 42 }); assert.equal(digest(geometry), first);
  } finally { show?.dispose(); globalThis.setTimeout = originalTimeout; }
});

test('exit has one bounded fade and immediate cleanup does not wait for another frame', () => {
  const show = create();
  try {
    show.enter({ elapsed: 20 }); show.exit(); assert.equal(show.active, true);
    const material = show.group.children[0].material;
    show.update(.4); assert.ok(material.uniforms.uOpacity.value > 0 && material.uniforms.uOpacity.value < 1);
    show.exit(); show.update(.41); assert.equal(show.active, false, 'repeated exit cannot restart the fade');
    near(show.elapsed, 20); assert.equal(show.finished, false);
    show.enter({ elapsed: 37 }); show.exit({ immediate: true });
    assert.equal(show.group.visible, false); near(material.uniforms.uOpacity.value, 0);
    show.update(35); near(show.elapsed, 37); assert.equal(show.active, false);
    assert.equal(show.setTime(NaN), false); show.update(Infinity); near(show.elapsed, 37);
  } finally { show.dispose(); }
});

test('reduced motion selects stationary formations, follows the same 72-second score and removes its media listener', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia'), listeners = new Set();
  Object.defineProperty(globalThis, 'matchMedia', { configurable: true, value: () => ({
    matches: true, addEventListener(type, callback) { assert.equal(type, 'change'); listeners.add(callback); },
    removeEventListener(type, callback) { assert.equal(type, 'change'); listeners.delete(callback); },
  }) });
  let show;
  try {
    show = createSpaceFireworks({ scene: new THREE.Scene(), anchor: new THREE.Vector3() });
    const points = show.group.children[0], formations = points.geometry.attributes.aFormation.array.slice();
    assert.equal(points.material.uniforms.uReducedMotion.value, true); assert.equal(listeners.size, 1);
    show.enter(); show.update(31); near(show.elapsed, 31); assert.equal(show.active, true);
    assert.deepEqual(points.geometry.attributes.aFormation.array, formations, 'gentle mode uses fixed formation coordinates');
    for (const callback of listeners) callback({ matches: false }); assert.equal(points.material.uniforms.uReducedMotion.value, false);
    for (const callback of listeners) callback({ matches: true }); assert.equal(points.material.uniforms.uReducedMotion.value, true);
    show.update(41); assert.equal(show.finished, true); assert.equal(show.active, false);
    show.dispose(); assert.equal(listeners.size, 0);
  } finally {
    show?.dispose();
    if (previous) Object.defineProperty(globalThis, 'matchMedia', previous); else delete globalThis.matchMedia;
  }
});

test('the actual gentle-mode shader fades safely for every score lifetime, including short rockets',()=>{
  const show=create({reducedMotion:true});
  try{
    const points=show.group.children[0],source=points.material.vertexShader;
    // Evaluate the shader's own scalar branch, not a second copy of its formula.
    const branch=source.match(/if\(uReducedMotion\)(?:\{([^{}]*\benvelope\s*=[^{}]*)\}|(envelope=[^;]*;))/);
    assert.ok(branch,'gentle-mode alpha branch is available for numeric checking');
    const evaluate=new Function('age','life','min','max','smoothstep',`let envelope;${(branch[1]||branch[2]).replace(/\bfloat\s+/g,'let ')}return envelope;`);
    const smoothstep=(start,end,value)=>{
      assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<end,'GLSL smoothstep edges must be finite and increasing');
      const t=THREE.MathUtils.clamp((value-start)/(end-start),0,1);return t*t*(3-2*t);
    };
    const lifetimes=new Set();
    const style=points.geometry.attributes.aStyle;
    for(let i=0;i<style.count;i++)lifetimes.add(style.getW(i));
    assert.ok([...lifetimes].some(life=>life<1),'short launch lifetimes are included');
    for(const life of lifetimes){
      let peak=0;
      for(let frame=0;frame<=40;frame++){
        const alpha=evaluate(life*frame/40,life,Math.min,Math.max,smoothstep);
        assert.ok(Number.isFinite(alpha)&&alpha>=0&&alpha<=.480001);peak=Math.max(peak,alpha);
        if(frame===0||frame===40)near(alpha,0);
      }
      assert.ok(peak>.35,'even short gentle-mode launches fade visibly in and out');
    }
  }finally{show.dispose();}
});

test('dispose releases only owned GPU resources once and prevents later resurrection', () => {
  const scene = new THREE.Scene(), show = create({ scene }), other = create({ scene });
  const points = show.group.children[0]; let geometryDisposals = 0, materialDisposals = 0, otherDisposals = 0;
  points.geometry.addEventListener('dispose', () => geometryDisposals++); points.material.addEventListener('dispose', () => materialDisposals++);
  other.group.children[0].geometry.addEventListener('dispose', () => otherDisposals++);
  try {
    show.enter(); show.update(7); show.dispose(); show.dispose(); show.update(40);
    assert.equal(show.enter(), false); assert.equal(show.setTime(10), false); assert.equal(show.exit(), false);
    assert.equal(show.group.parent, null); assert.equal(show.group.visible, false); assert.equal(show.group.children.length, 0);
    assert.equal(geometryDisposals, 1); assert.equal(materialDisposals, 1); assert.equal(otherDisposals, 0);
    other.enter({ elapsed: 38 }); assert.equal(other.active, true); assert.deepEqual(scene.children, [other.group]);
  } finally { show.dispose(); other.dispose(); }
});
