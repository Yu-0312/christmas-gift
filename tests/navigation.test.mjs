import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRoseNavigation } from '../src/roseplanet.js';
import { PlanetWalker, isWalkable, moveOnPlanet } from '../src/planet-walk.js';

const close = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const groundPoint = (nav, x, z) => new THREE.Vector3(x, nav.topY(x, z), z);

test('walking height lies on the actual ellipsoid and its up vector is a surface normal', () => {
  const nav = createRoseNavigation();
  for (const [x, z] of [[0, 0], [2.45, 3.9], [-4, .7], [.5, -4.2]]) {
    const y = nav.topY(x, z), normal = nav.normalAt(x, z);
    close((x*x + z*z) / nav.radius**2 + (y / (nav.radius * nav.squash))**2, 1);
    close(normal.length(), 1);
    const h = .0001;
    const tangentX = new THREE.Vector3(2*h, nav.topY(x+h, z) - nav.topY(x-h, z), 0);
    const tangentZ = new THREE.Vector3(0, nav.topY(x, z+h) - nav.topY(x, z-h), 2*h);
    close(normal.dot(tangentX.normalize()), 0);
    close(normal.dot(tangentZ.normalize()), 0);
  }
  assert.equal(nav.topY(nav.radius + 1, 0), 0);
});

test('the lawn boundary remains safe after long movement and all scenery footprints block walking', () => {
  const nav = createRoseNavigation();
  for (const obstacle of nav.colliders) {
    assert.equal(isWalkable(nav, obstacle.x, obstacle.z), false, obstacle.id);
  }
  const clear = { ...nav, colliders: [] };
  const edge = nav.walkRadius - nav.bodyRadius;
  for (const direction of [[40, 0], [-40, 20], [0, -40]]) {
    const end = moveOnPlanet(clear, groundPoint(nav, 0, 0), new THREE.Vector3(direction[0], 0, direction[1]));
    close(Math.hypot(end.x, end.z), edge);
    close(end.y, nav.topY(end.x, end.z));
    assert.ok(isWalkable(clear, end.x, end.z));
  }
  assert.equal(isWalkable(nav, NaN, 0), false);
  assert.equal(isWalkable(nav, 6, 0), false);
});

test('continuous collision prevents tunnelling through circles, ponds and walls, and permits sliding', () => {
  const base = createRoseNavigation();
  for (const obstacle of [
    { type:'circle', x:0, z:0, r:.6 },
    { type:'ellipse', x:0, z:0, rx:.9, rz:.4 },
    { type:'box', x:0, z:0, halfX:.6, halfZ:1 },
  ]) {
    const nav = { ...base, colliders:[obstacle] };
    const end = moveOnPlanet(nav, groundPoint(nav, -2, 0), new THREE.Vector3(4, 0, 0));
    assert.ok(end.x < -.74, `crossed ${obstacle.type}`);
    assert.ok(isWalkable(nav, end.x, end.z));
  }
  const wall = { ...base, colliders:[{ type:'box', x:0, z:0, halfX:.6, halfZ:1 }] };
  const end = moveOnPlanet(wall, groundPoint(wall, -1, -.8), new THREE.Vector3(1, 0, 1.4));
  assert.ok(end.x <= -.76 + 1e-7);
  assert.ok(end.z > .55, 'walking along a wall should not freeze movement');
  assert.ok(isWalkable(wall, end.x, end.z));
});

test('the visible footpaths remain clear and every story location is reachable from the landing', () => {
  const nav = createRoseNavigation();
  assert.ok(isWalkable(nav, nav.spawn.x, nav.spawn.z));
  assert.ok(nav.spawn.distanceTo(groundPoint(nav, -2.35, 1.05)) > 5, 'arrival should begin away from the fox');
  for (const points of nav.paths) {
    const path = new THREE.CatmullRomCurve3(points.map(([x,z]) => new THREE.Vector3(x, 0, z)));
    for (const p of path.getPoints(160)) assert.ok(isWalkable(nav, p.x, p.z), `blocked path at ${p.x},${p.z}`);
  }

  // Flood-fill pedestrian clearance, with midpoint checks preventing diagonal
  // corner-cutting. This detects blocked routes after scenery layout changes.
  const step = .16, span = 30, nodes = new Map();
  const key = (x,z) => `${x},${z}`;
  for (let x=-span;x<=span;x++) for (let z=-span;z<=span;z++) {
    if (isWalkable(nav, x*step, z*step)) nodes.set(key(x,z), {x,z});
  }
  const start = [...nodes.values()].sort((a,b) => Math.hypot(a.x*step-nav.spawn.x,a.z*step-nav.spawn.z)-Math.hypot(b.x*step-nav.spawn.x,b.z*step-nav.spawn.z))[0];
  const queue=[start], visited=new Set([key(start.x,start.z)]);
  for (let cursor=0;cursor<queue.length;cursor++) {
    const current=queue[cursor];
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const x=current.x+dx,z=current.z+dz,k=key(x,z);
      if (visited.has(k)||!nodes.has(k)||!isWalkable(nav,(current.x+dx*.5)*step,(current.z+dz*.5)*step)) continue;
      visited.add(k);queue.push(nodes.get(k));
    }
  }
  for (const [name,x,z] of [['fox',-2.35,1.05],['can',nav.canPosition.x,nav.canPosition.z],['spring',1,2.45],['rose',-1.25,-.65],['beacon',nav.beaconPosition.x,nav.beaconPosition.z]]) {
    assert.ok(queue.some(p=>Math.hypot(p.x*step-x,p.z*step-z)<1.1), `${name} has no reachable interaction position`);
  }
});

test('camera and interaction transforms respect a tilted, scaled planet and its parent', () => {
  const parent=new THREE.Group(),root=new THREE.Group();parent.add(root);
  parent.position.set(11,-4,27);parent.rotation.set(.12,.45,-.18);
  root.position.set(-250,140,-900);root.scale.setScalar(12.5);
  root.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(-.24,.73,.64).normalize());
  const nav=createRoseNavigation(root),camera=new THREE.PerspectiveCamera(),walker=new PlanetWalker({camera,navigation:nav});
  camera.position.set(1,2,3);
  const preview=walker.getSpawnPose();assert.deepEqual(camera.position.toArray(),[1,2,3]);
  walker.enter();close(camera.position.distanceTo(preview.position),0);
  const localEye=nav.spawn.clone().add(new THREE.Vector3(0,nav.eyeHeight,0));
  close(walker.worldToLocal(camera.position).distanceTo(localEye),0);
  close(walker.worldToLocal(walker.localToWorld(nav.spawn)).distanceTo(nav.spawn),0);
  const cameraForward=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
  close(cameraForward.dot(preview.target.clone().sub(camera.position).normalize()),1);
  close(camera.up.dot(preview.up),1);
  const worldRotation=root.getWorldQuaternion(new THREE.Quaternion());
  const fixedUp=new THREE.Vector3(0,1,0).applyQuaternion(worldRotation);
  close(camera.up.dot(fixedUp),1);
  for(const [x,z] of [[-4,.7],[.5,-4.2],[2.45,3.9]]){
    const foot=groundPoint(nav,x,z),pose=walker.poseAt(foot,.4,-.3);
    const localPosition=walker.worldToLocal(pose.position);
    close(localPosition.x,x);close(localPosition.z,z);close(localPosition.y,foot.y+nav.eyeHeight);
    close(pose.up.dot(fixedUp),1);
    const localRotation=worldRotation.clone().invert().multiply(pose.quaternion);
    close(new THREE.Vector3(1,0,0).applyQuaternion(localRotation).y,0);
  }
  assert.ok(walker.canReach(walker.localToWorld(nav.spawn.clone().add(new THREE.Vector3(.7,.3,0))),1));
  assert.equal(walker.canReach(walker.localToWorld(nav.spawn.clone().add(new THREE.Vector3(1.5,0,0))),1),false);
  assert.equal(walker.canReach(walker.localToWorld(nav.spawn.clone().add(new THREE.Vector3(0,4,0))),1),false);
  walker.leave();assert.deepEqual(camera.up.toArray(),[0,1,0]);
  assert.equal(walker.canReach(walker.localToWorld(nav.spawn)),false);
});

test('keyboard walking has a stable human pace, normalised diagonal speed and an explicit active gate', () => {
  const base=createRoseNavigation();
  const nav={...base,colliders:[],spawn:groundPoint(base,0,0),spawnYaw:0,spawnPitch:0};
  const walk=(keys)=>{
    const walker=new PlanetWalker({camera:new THREE.PerspectiveCamera(),navigation:nav});walker.enter();
    for(let i=0;i<20;i++)walker.update(.05,new Set(keys));
    close(walker.position.y,nav.topY(walker.position.x,walker.position.z));
    return walker.position;
  };
  const straight=walk(['KeyW']),diagonal=walk(['KeyW','KeyD']),arrow=walk(['ArrowUp']);
  close(straight.distanceTo(nav.spawn),.85,.004);
  close(diagonal.distanceTo(nav.spawn),straight.distanceTo(nav.spawn),.001);
  close(arrow.distanceTo(straight),0);
  let allowed=false;
  const camera=new THREE.PerspectiveCamera(),walker=new PlanetWalker({camera,navigation:nav,isActive:()=>allowed});walker.enter();
  const before=camera.position.clone();walker.update(.1,new Set(['KeyW','KeyJ']));close(before.distanceTo(camera.position),0);
  allowed=true;for(let i=0;i<12;i++)walker.update(.05,new Set(['KeyW','KeyJ','KeyI']));
  assert.ok(walker.position.x<0&&walker.targetYaw>0&&walker.targetPitch>0);
  walker.leave();const stopped=walker.position.clone();walker.update(.1,new Set(['KeyW']));close(stopped.distanceTo(walker.position),0);
});

test('drag-to-look never activates outside the planet and suppresses only a real drag click', () => {
  class Canvas extends EventTarget {
    classList={add(){},remove(){}};
    setPointerCapture(){} releasePointerCapture(){}
  }
  const canvas=new Canvas(),nav=createRoseNavigation();
  let allowed=true;
  const walker=new PlanetWalker({camera:new THREE.PerspectiveCamera(),canvas,navigation:nav,isActive:()=>allowed});
  const pointer=(type,x,y)=>{const event=new Event(type);Object.assign(event,{pointerId:1,pointerType:'mouse',button:0,clientX:x,clientY:y});canvas.dispatchEvent(event);};
  const gesture=(distance)=>{pointer('pointerdown',0,0);pointer('pointermove',distance,0);pointer('pointerup',distance,0);};
  gesture(30);assert.equal(walker.targetYaw,nav.spawnYaw);assert.equal(walker.consumeDrag(),false);
  walker.enter();gesture(3);assert.equal(walker.consumeDrag(),false);
  gesture(30);assert.ok(walker.targetYaw<nav.spawnYaw);assert.equal(walker.consumeDrag(),true);assert.equal(walker.consumeDrag(),false);
  allowed=false;const stopped=walker.targetYaw;gesture(50);assert.equal(walker.targetYaw,stopped);
  walker.dispose();assert.equal(walker.active,false);
});
