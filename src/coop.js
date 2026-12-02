import * as THREE from 'three';
import { CoopClient } from './coop-client.js';
import { createCoopFireworksIntent } from './coop-fireworks.js';
import { createCoopUI } from './coop-ui.js';
import { createCoopAvatar, animateCoopAvatar, disposeCoopAvatar } from './co-op-avatar.js';
import { gifts, openGift, resetGifts } from './gifts.js';
import { state } from './util.js';
import { tr } from './i18n.js';
import { ROOFTOP_SEATS } from './roof-layout.js';

// Story progress and possession are separate: after a carrier leaves, the
// same empty/filled can returns to its home without replaying a quest step.
export function applyCoopCanVisual(rosePlanet, world) {
  if (!['fill-can', 'water-rose'].includes(world.quest.stage)) return;
  const target = rosePlanet.questTargets?.can;
  const model = target?.parent?.getObjectByName('watering-can');
  const available = world.canHolder == null;
  if ((target && target.visible !== available) || (model && model.visible !== available)) state.shadowDirty = true;
  if (target) target.visible = available;
  if (model) model.visible = available;
}

export function installCoop({ app, scene, camera, player, walker, rosePlanet, fx }) {
  const lastShadowPos = new THREE.Vector3(1e9, 0, 0), lastShadowQ = new THREE.Quaternion();
  let lastShadowSeated = null, lastShadowWave = false;
  let pairRequested = false, pairCycle = 0;
  let ui, snapshot = null, remote = null, remoteId = null, remoteStyle = null, waveUntil = 0, applying = false, lastZone = null;
  let previousLocal = null, previousSample = 0, lastShadowTime = -Infinity;
  let coopMode = null;
  const rawHold=app.toggleHold,rawDrop=app.putDown,rawReset=app.resetAll,rawZero=fx.toggleZeroG;
  const pos=new THREE.Vector3(),q=new THREE.Quaternion(),yaw=new THREE.Quaternion(),rootQ=new THREE.Quaternion(),offset=new THREE.Vector3();
  const targetPosition=new THREE.Vector3(),targetQuaternion=new THREE.Quaternion();
  function getPose(){
    const zone=app.transition?'transit':app.atRose?'planet':state.outside?'space':player.level===1?'roof':'cabin';
    let local=null,speed=player.vel.length();
    if(zone==='planet'){
      local=walker.position.toArray();walker.localToWorld(walker.position,pos);
      rosePlanet.root.getWorldQuaternion(rootQ);yaw.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,walker.yaw+Math.PI);q.copy(rootQ).multiply(yaw);
      const now=performance.now()/1000;speed=previousLocal&&previousSample?walker.position.distanceTo(previousLocal)/Math.max(.05,now-previousSample)*1.66/.94:0;
      previousLocal=walker.position.clone();previousSample=now;
    }else{
      previousLocal=null;pos.set(player.pos.x,player.floorY,player.pos.z);
      if(app.seated&&player.seat)pos.set(player.seat.x,player.floorY,player.seat.z);
      const seat = zone === 'roof' && app.seated ? ROOFTOP_SEATS.find(seat => seat.id === app.seatId) : null;
      if(seat)pos.fromArray(seat.position);
      if(zone==='space'||zone==='transit')pos.copy(camera.position).add(new THREE.Vector3(0,-1.66,0));
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,(seat?.yaw??player.yaw)+Math.PI);
    }
    return {zone,position:pos.toArray(),quaternion:q.toArray(),local,speed:Math.min(speed,5),seated:!!app.seated,
      ...(zone==='roof'&&app.seated&&app.seatId ? {seatId:app.seatId} : {}),wave:performance.now()<waveUntil,active:!!app.started};
  }
  function syncCoopMode(){
    const enabled=!!client.session;
    if(coopMode!==enabled){coopMode=enabled;app.setCoopMode?.(enabled);}
  }
  const client=new CoopClient({getPose,onSnapshot:applySnapshot,onStatus(kind){syncCoopMode();ui?.status(kind);if(kind==='solo'||kind==='expired')cleanupRemote();else if(kind==='connected')fireworksIntent.connected();}});
  const fireworksIntent=createCoopFireworksIntent({
    client,
    canStart:()=>!!app.started&&!!app.seated&&!!player.seat&&!app.transition&&!app.atRose&&!state.outside&&player.level===1,
    onWaiting:()=>fx.toast('正在重新連線；留在座位上，連上後會開始煙火。'),
    onDenied:ack=>fx.toast(ack.error==='waiting_partner'?'等對方也坐下來，煙火就會一起開始。':'煙火還沒開始。請起身，再坐到椅子上。'),
  });
  function cancelPair() { pairRequested=false; pairCycle++; fireworksIntent.cancel(); }
  function requestPair() {
    const cycle=pairCycle; pairRequested=true;
    return fireworksIntent.request().then(ack=>{
      // A stale peer snapshot can race their standing up. The next fresh
      // paired snapshot may retry, without forcing either visitor to reseat.
      if(cycle===pairCycle&&!ack.ok&&['waiting_partner','request_failed','disconnected'].includes(ack.error))pairRequested=false;
      return ack;
    });
  }
  async function command(type,fields={}){
    const ack=await client.command(type,fields);
    if(!ack.ok){
      const code=typeof ack.error==='string'?ack.error:ack.error?.code;
      fx.toast(code==='disconnected'?'正在重新連線，請等我們找回彼此。':code==='already_held'?'這件物品正由對方拿著。':code==='hands_full'?'先放下懷裡的玩偶，再抱另一隻吧。':code==='host_only'?'重新開始由房主操作。':'走近物品後再試試；它可能正由對方拿著。');
    }
    return ack;
  }
  function cleanupRemote(){
    syncCoopMode();
    cancelPair();
    app.clearCoopFireworks?.();
    if(remote){scene.remove(remote);disposeCoopAvatar(remote);remote=null;remoteId=null;state.shadowDirty=true;}
    // Return any remote-held toy to its last known cabin position when leaving.
    for(const gift of gifts){if(gift.toy.held&&gift.toy!==app.held){gift.toy.held=false;gift.toy.floater.enabled=true;gift.toy.wrapper.scale.setScalar(1);}}
    const stage=app.getQuestState().stage;
    if(['fill-can','water-rose'].includes(stage))rosePlanet.setQuestVisual?.(stage);
    snapshot=null;
  }
  function applySnapshot(data){
    const previous=snapshot;snapshot=data;applying=true;
    try{
      syncCoopMode();
      if(data.seatConflict?.seatId===app.seatId && app.seated){
        fireworksIntent.cancel();
        app.standUp?.();
        fx.toast('這個座位剛被對方坐下了，換旁邊的座位一起看吧。');
      }
      if(!previous&&!app.started&&data.players[0]?.id!==data.selfId){player.pos.set(.9,0,1.25);player.setLook(2.5,-.04);player.vel.set(0,0,0);}
      const world=data.world;
      if(gifts.some((gift,i)=>gift.opened&&!world.opened[i]))resetGifts(fx);
      for(const [i,gift]of gifts.entries()){
        if(world.opened[i]&&!gift.opened){
          if(previous)openGift(gift,fx);
          else { // Late arrival: already-unwrapped gifts need no replayed burst.
            openGift(gift,fx);gift.openT=-1;gift.emergeT=-1;gift.fired=true;gift.inner.visible=false;
            gift.toy.wrapper.visible=true;gift.toy.inner.scale.setScalar(1);if(gift.toy.splatT){gift.toy.splatT.value=1;gift.toy.splat?.updateVersion();}
          }
        }
        const toy=gift.toy,holder=world.heldBy[i];
        if(holder===data.selfId){
          if(app.held!==toy){if(app.held)rawDrop();rawHold(toy);}
        }else{
          if(app.held===toy){app.held=null;toy.held=false;}
          toy.held=!!holder;toy.floater.enabled=!holder;
          if(!holder){
            const placed=world.placed[i];
            if(placed){toy.floater.base.set(placed[0],placed[1],placed[2]);toy.floater.baseRot.set(0,placed[3],0);toy.floater.acc.set(0,0,0);}
            toy.wrapper.scale.setScalar(1);
          }
        }
      }
      if(state.zeroG!==world.zeroG)rawZero(world.zeroG);
      app.applyCoopQuest?.(world.quest);
      applyCoopCanVisual(rosePlanet, world);
      app.syncCoopFireworks?.(world.fireworks ?? null, data.serverNow);
      // The shared show starts only once both visitors have sat down. Whoever
      // sits second (or notices the other has) sends the one request.
      {
        const other=data.players.find(p=>p.id!==data.selfId&&!p.left);
        const otherSeated=!!other?.pose?.active&&other.pose.zone==='roof'&&!!other.pose.seated;
        const live=!!world.fireworks&&data.serverNow<world.fireworks.startAt+(world.fireworks.duration??44)*1000;
        if(!app.seated)pairRequested=false;
        // Observing the partner's show consumes this sitting cycle too. Without
        // this latch the observer starts another show at the 44-second boundary.
        else if(live&&player.seat&&!app.transition)pairRequested=true;
        else if(otherSeated&&!live&&!pairRequested&&player.seat&&!app.transition)requestPair();
      }
      const peer=data.players.find(p=>p.id!==data.selfId);
      if(peer&&(!remote||peer.id!==remoteId||peer.style!==remoteStyle)){
        if(remote){scene.remove(remote);disposeCoopAvatar(remote);}
        remote=createCoopAvatar(peer.style);remoteId=peer.id;remoteStyle=peer.style;scene.add(remote);lastZone=null;lastShadowPos.set(1e9,0,0);state.shadowDirty=true;
      }
      if(!peer&&remote)remote.visible=false;
      ui?.update(data);
    }finally{applying=false;}
  }
  app.toggleHold=toy=>{
    if(!client.active||applying)return rawHold(toy);
    const gift=gifts.find(g=>g.toy===toy);if(!gift)return;
    command(app.held===toy?'drop':'hold',{gift:gift.i});
  };
  app.putDown=()=>{
    if(!client.active||applying)return rawDrop();
    const gift=gifts.find(g=>g.toy===app.held);if(gift)command('drop',{gift:gift.i});
  };
  app.resetAll=()=>client.active&&!applying?command('resetGifts'):rawReset();
  fx.toggleZeroG=force=>client.active&&!applying?command('zero',{value:force===undefined?!state.zeroG:!!force}):rawZero(force);
  const api={
    get active(){return client.active;},get applying(){return applying;},client,
    open(gift){return command('open',{gift:gift.i});},
    fireworks(){return requestPair();},
    peerSeated(){const other=snapshot?.players.find(p=>p.id!==client.session?.selfId&&!p.left);return !!other?.pose?.active&&other.pose.zone==='roof'&&!!other.pose.seated;},
    cancelFireworks(){cancelPair();},
    seatOccupant(id){
      if(!client.session)return null;
      return snapshot?.players.find(person=>{
        const pose=person.pose;
        if(!pose?.active||pose.zone!=='roof'||!pose.seated)return false;
        if(pose.seatId)return pose.seatId===id;
        let closest=null,distance=.4;
        for(const seat of ROOFTOP_SEATS){const next=Math.hypot(pose.position[0]-seat.position[0],pose.position[2]-seat.position[2]);if(next<distance){closest=seat.id;distance=next;}}
        return closest===id;
      })??null;
    },
    canSit(id){const owner=api.seatOccupant(id);return ROOFTOP_SEATS.some(seat=>seat.id===id)&&(!owner||owner.id===client.session?.selfId);},
    async quest(target){
      const before=app.getQuestState().stage;
      if(['fill-can','water-rose'].includes(before)&&['spring','rose'].includes(target)&&snapshot?.world.canHolder!==client.session?.selfId){
        fx.toast(snapshot?.world.canHolder?'水壺在同行的人手裡，讓對方照顧這一步吧。':'水壺回到小屋外了。把它拿穩，再繼續走吧。');
        return false;
      }
      const ack=await command('quest',{target});if(ack.ok)app.finishCoopQuest?.(target,before);else app.coopQuestFeedback?.(target);return ack.ok;
    },
    resetQuest(){return command('resetQuest');},
    dispose(){client.clear();cleanupRemote();ui?.dispose();},
    update(dt,time){
      const peer=snapshot?.players.find(p=>p.id!==client.session?.selfId);
      if(!remote||!peer?.pose)return;
      const pose=peer.pose,ourZone=app.atRose?'planet':state.outside?'space':player.level===1?'roof':'cabin';
      const wasVisible=remote.visible;
      remote.visible=!!pose.active&&pose.zone!=='transit'&&pose.zone===ourZone&&!!app.started;
      if(wasVisible!==remote.visible)state.shadowDirty=true;
      if(!remote.visible)return;
      targetPosition.fromArray(pose.position);targetQuaternion.fromArray(pose.quaternion);
      if(lastZone!==pose.zone||remote.position.distanceTo(targetPosition)>20){remote.position.copy(targetPosition);remote.quaternion.copy(targetQuaternion);}else{const alpha=1-Math.exp(-dt*12);remote.position.lerp(targetPosition,alpha);remote.quaternion.slerp(targetQuaternion,alpha);}
      lastZone=pose.zone;remote.scale.setScalar(pose.zone==='planet'?rosePlanet.scale*.94/1.66:1);
      animateCoopAvatar(remote,{time,speed:pose.speed,seated:pose.seated,wave:pose.wave});
      for(const [i,holder]of snapshot.world.heldBy.entries())if(holder===peer.id&&gifts[i].toy.wrapper.visible){
        const toy=gifts[i].toy;offset.set(0,1.14,.47).applyQuaternion(remote.quaternion).add(remote.position);
        toy.wrapper.position.copy(offset);toy.wrapper.quaternion.copy(remote.quaternion).multiply(yaw.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,Math.PI));toy.wrapper.scale.setScalar(.82);
      }
      // The scene has many shadow casters. Refresh at most every .12 seconds
      // while the doll moves, turns, sits or waves; an idle pose can reuse it.
      const changed=remote.position.distanceToSquared(lastShadowPos)>.0009||remote.quaternion.angleTo(lastShadowQ)>.025||pose.seated!==lastShadowSeated||pose.wave!==lastShadowWave;
      if(time-lastShadowTime>=.12&&(changed||pose.speed>.05||pose.wave)){
        state.shadowDirty=true;lastShadowTime=time;lastShadowPos.copy(remote.position);lastShadowQ.copy(remote.quaternion);lastShadowSeated=pose.seated;lastShadowWave=pose.wave;
      }
    },
  };
  app.coop=api;
  syncCoopMode();
  ui=createCoopUI({client,onPanel(open){app.coopPanelOpen=open;player.keys.clear();player.enabled=!open&&!app.dialogueOpen;if(open&&player.locked)document.exitPointerLock?.();},onWave(){waveUntil=performance.now()+2400;fx.toast('向對方揮揮手。');}});
  return api;
}
