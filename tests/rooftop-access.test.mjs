import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCabin } from '../src/cabin.js';
import { buildRoof, ROOF } from '../src/roof.js';
import { buildShip, DOME, HULL } from '../src/ship.js';
import { ROOFTOP_SEATS, FIREWORKS_SEATS } from '../src/roof-layout.js';
import { Player, RADIUS } from '../src/player.js';
import { colliders, collisionLevel, interactives } from '../src/util.js';

function fixture(t) {
  const previousDocument=globalThis.document,previousWindow=globalThis.window;
  const oldColliders=colliders.slice(),oldInteractives=interactives.slice(),oldLevel=collisionLevel.current;
  const noop=()=>{},context=new Proxy({}, {get(target,key){
    if(key in target)return target[key];
    if(key==='measureText')return ()=>({width:100});
    if(['createLinearGradient','createRadialGradient'].includes(key))return ()=>({addColorStop:noop});
    return noop;
  }});
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>context})};
  const chosen=[];globalThis.window={__app:{sitBeside:seat=>chosen.push(seat.id)}};
  colliders.length=interactives.length=0;
  const scene=new THREE.Scene();buildCabin(scene,{toast:noop});const ship=buildShip(scene),roof=buildRoof(scene,{toast:noop});scene.updateMatrixWorld(true);
  t.after(()=>{
    scene.traverse(object=>{object.geometry?.dispose();for(const material of [object.material].flat())material?.dispose();});
    colliders.splice(0,colliders.length,...oldColliders);interactives.splice(0,interactives.length,...oldInteractives);collisionLevel.current=oldLevel;
    if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
    if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
  });
  const meshes=[];scene.traverse(object=>{if(object.isMesh && object.material?.visible!==false)meshes.push(object);});
  return {scene,ship,roof,chosen,meshes};
}

function walk(player, points, visited=[]) {
  for(const [x,z]of points){
    const start=player.pos.clone(),end=new THREE.Vector3(x,0,z),steps=Math.ceil(start.distanceTo(end)/.035);
    for(let i=1;i<=steps;i++){
      const intended=start.clone().lerp(end,i/steps);player.pos.copy(intended);player.collide();
      assert.ok(player.pos.distanceTo(intended)<1e-8,`actual collision at ${intended.x.toFixed(3)},${intended.z.toFixed(3)}`);
      visited.push(intended.clone());
    }
  }
  return visited;
}

test('real rooftop scene exposes an open doorway and two outdoor, mode-aware seats',async t=>{
  const {ship,roof,chosen,meshes}=fixture(t);
  const terraceSpecs=FIREWORKS_SEATS;
  await t.test('only outdoor seat IDs and eye positions are exposed, with an outdoor default',()=>{
    assert.deepEqual(roof.seats.map(seat=>seat.id),terraceSpecs.map(seat=>seat.id));
    assert.equal(roof.seat.id,'terrace-right');assert.equal(roof.seats.length,2);
    for(const seat of roof.seats){
      const spec=ROOFTOP_SEATS.find(spec=>spec.id===seat.id);
      assert.deepEqual(seat.pos.toArray(),[spec.position[0],spec.position[1]+spec.eyeHeight,spec.position[2]]);
      assert.equal(seat.hit.userData.rooftopSeatId,seat.id);assert.equal(seat.yaw,0);
      assert.ok(interactives.includes(seat.hit));
    }
  });

  await t.test('greenhouse benches remain visible scenery without an indoor person or seating interaction',()=>{
    assert.equal(roof.boy,undefined);
    assert.equal(roof.group.getObjectByName('boy'),undefined);
    const people=[];roof.group.traverse(object=>{if(object.name==='boy-interaction-volume')people.push(object);});
    assert.deepEqual(people,[roof.terraceBoy.hit],'the only person is the outdoor companion');
    for(const id of ['garden-left','garden-right']){
      assert.equal(roof.group.getObjectByName(`rooftop-seat-hit-${id}`),undefined);
      assert.ok(!interactives.some(object=>object.userData.rooftopSeatId===id),'legacy indoor coordinates do not create a scene interaction');
    }
    const benchRay=new THREE.Raycaster(new THREE.Vector3(2.2,DOME.floorY+.7,5.81),new THREE.Vector3(0,-1,0),0,.3);
    const bench=benchRay.intersectObjects(meshes,false).find(hit=>hit.object.material.visible!==false);
    assert.ok(bench,'the existing greenhouse bench still has a rendered seat surface');
    assert.ok(Math.abs(bench.point.y-(DOME.floorY+.54))<.01,'the original upholstered bench cushion is preserved');
  });

  await t.test('both solo and co-op modes hide unavailable targets as well as guarding callbacks',()=>{
    const terraceLeft=roof.seats.find(seat=>seat.id==='terrace-left');
    assert.equal(roof.terraceBoy.root.visible,true);assert.equal(terraceLeft.hit.visible,false);
    terraceLeft.hit.userData.interact.onClick();assert.deepEqual(chosen,[]);
    roof.terraceBoy.hit.userData.interact.onClick();assert.deepEqual(chosen,['terrace-right']);chosen.length=0;
    roof.setCoopMode(true);
    assert.equal(roof.terraceBoy.root.visible,false);assert.equal(roof.terraceBoy.hit.visible,false);
    roof.terraceBoy.hit.userData.interact.onClick();assert.deepEqual(chosen,[],'hidden terrace NPC callback is inert');
    for(const seat of roof.seats){assert.equal(seat.hit.visible,true);seat.hit.userData.interact.onClick();}
    assert.deepEqual(chosen,terraceSpecs.map(seat=>seat.id));chosen.length=0;
    roof.setCoopMode(false);terraceLeft.hit.userData.interact.onClick();assert.deepEqual(chosen,[]);
    assert.equal(terraceLeft.hit.visible,false);assert.equal(roof.terraceBoy.root.visible,true);
  });

  await t.test('the solo terrace companion rests on the chair with both soles at deck height',()=>{
    roof.terraceBoy.root.updateWorldMatrix(true,true);
    const bounds=new THREE.Box3();
    roof.terraceBoy.root.traverse(object=>{
      if(!object.isMesh||object.material?.visible===false)return;
      object.geometry.computeBoundingBox();
      bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
    });
    assert.ok(Math.abs(bounds.min.y-DOME.floorY)<.006,'the rendered shoes must not float above or sink into the deck');
    assert.ok(Math.abs(roof.terraceBoy.root.position.x-9)<.01,'the companion remains centred on the left cushion');
  });

  await t.test('walk from ROOF.spawn through the arch to each terrace chair and back, using real Player.collide',()=>{
    const player=Object.assign(Object.create(Player.prototype),{pos:ROOF.spawn.clone(),vel:new THREE.Vector3(),level:1});
    const outward=[[4.9,4.5],[5.2,3.3],[8.6,3.3],[8.6,4.5],[15.95,4.5],[15.95,-.95],[11.45,-.95],[11.45,-2.65]];
    const visited=walk(player,outward);
    for(const seat of roof.seats.filter(seat=>seat.kind==='terrace')){
      walk(player,[[seat.pos.x,-2.65]],visited);
      assert.ok(Math.hypot(player.pos.x-seat.pos.x,player.pos.z-seat.pos.z)<1.1);
      const eye=player.pos.clone().setY(DOME.floorY+1.66),aim=seat.hit.getWorldPosition(new THREE.Vector3());
      const ray=new THREE.Raycaster(eye,aim.sub(eye).normalize(),0,2.4);
      assert.ok(ray.intersectObject(seat.hit).length,'chair is clickable from its walkable front approach');
    }
    walk(player,[[11.45,-2.65],...outward.slice().reverse(),[ROOF.spawn.x,ROOF.spawn.z]],visited);
    assert.ok(player.pos.distanceTo(ROOF.spawn)<1e-8);
    assert.ok(visited.some(p=>p.x<DOME.x+DOME.len/2)&&visited.some(p=>p.x>DOME.x+DOME.len/2),'route genuinely crosses the door, not just the outer deck');
    for(const zOffset of [-.65,0,.65]){
      player.pos.set(13.7,0,DOME.z+zOffset);walk(player,[[15.7,DOME.z+zOffset],[13.7,DOME.z+zOffset]]);
    }
    assert.ok(DOME.doorHalf-RADIUS>.65,'the arch retains comfortable shoulder clearance');
  });

  await t.test('rendered glass and copper do not close the doorway at standing head or body height',()=>{
    const shipMeshes=[];ship.group.traverse(object=>{if(object.isMesh)shipMeshes.push(object);});
    for(const direction of [-1,1])for(const z of [-.65,0,.65])for(const height of [.2,.9,1.66,1.85]){
      const x=DOME.x+DOME.len/2-direction;
      const ray=new THREE.Raycaster(new THREE.Vector3(x,DOME.floorY+height,DOME.z+z),new THREE.Vector3(direction,0,0),0,2);
      assert.equal(ray.intersectObjects(shipMeshes,false).length,0,`arch is visibly open at z offset ${z}, height ${height}`);
    }
    const wall=ship.group.getObjectByName('greenhouse-open-east-arch');assert.ok(wall);
    const blocked=new THREE.Raycaster(new THREE.Vector3(13.7,DOME.floorY+.5,DOME.z+1.5),new THREE.Vector3(1,0,0),0,2);
    assert.ok(blocked.intersectObject(wall).length,'glass remains present outside the real entrance');
  });

  await t.test('the outdoor route has actual timber beneath it, and both chairs are grounded with clear forward views',()=>{
    const timber=roof.terrace.group.children.filter(object=>object.name==='roof-terrace-timber-and-lights');
    for(const [x,z]of[[14.7,4.5],[15.95,3],[15.95,0],[14,-.95],[11.5,-.95],[9,-2.65],[10.5,-2.65]]){
      const ray=new THREE.Raycaster(new THREE.Vector3(x,DOME.floorY+.2,z),new THREE.Vector3(0,-1,0),0,.3);
      const hit=ray.intersectObjects(timber,false)[0];assert.ok(hit,`wood surface at ${x},${z}`);
      assert.ok(Math.abs(hit.point.y-DOME.floorY)<.01,'timber is level with the walking floor');
    }
    for(const seat of roof.seats.filter(seat=>seat.kind==='terrace')){
      const chair=roof.terrace.chairGroups.get(seat.id),bounds=new THREE.Box3().setFromObject(chair);
      assert.ok(Math.abs(bounds.min.y-HULL.top)<1e-5,'chair feet begin at the hull surface');
      assert.ok(bounds.max.y>DOME.floorY+.9,'chairs have a full backrest');
      const ray=new THREE.Raycaster(seat.pos,new THREE.Vector3(0,0,-1),0,20);
      const opaque=ray.intersectObjects(meshes,false).filter(hit=>!hit.object.material.transparent && hit.object.material.visible!==false);
      assert.equal(opaque.length,0,'seated horizontal outlook is not blocked by lamps, chair parts or machinery');
    }
  });

  await t.test('new arch, timber and upholstered chairs have finite positions and normals',()=>{
    const objects=[];roof.terrace.group.traverse(object=>{if(object.isMesh)objects.push(object);});
    objects.push(ship.group.getObjectByName('greenhouse-open-east-arch'));
    for(const object of objects)for(const key of ['position','normal']){
      const attribute=object.geometry.getAttribute(key);assert.ok(attribute,`${object.name} has ${key}`);
      assert.ok(attribute.array.every(Number.isFinite),`${object.name} ${key} values are finite`);
    }
  });
});
