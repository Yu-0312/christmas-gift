import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { handleCoopRequest } from '../server/coop-api.js';
import { MemoryStore, D1Store } from '../server/stores.js';
import { ROOM_TTL, PRESENCE_TTL, RELEASE_TTL, GIFT_POSITIONS, QUEST_TARGETS, planetTopY, planetWorldPosition, defaultPose } from '../server/coop-protocol.js';

const cabin = (x=0,z=2.35,yaw=Math.PI) => ({...defaultPose(),position:[x,0,z],quaternion:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)]});
const planet = (x,z) => {const local=[x,planetTopY(x,z),z];return {...defaultPose(),zone:'planet',position:planetWorldPosition(local),local};};
const near = {fox:()=>planet(-2.35,1.9),can:()=>planet(4.2,1.7),spring:()=>planet(1.4,3.5),rose:()=>planet(-.6,-.65)};
function harness(store=new MemoryStore()) {
  let time=1_000_000;
  const call=async(path,body,options={})=>{
    const request=new Request(`https://gift.example${path}`,{method:options.method??'POST',headers:{'content-type':'application/json',...options.headers},body:options.method==='GET'?undefined:typeof body==='string'?body:JSON.stringify(body)});
    const response=await handleCoopRequest(request,{store,now:()=>time,crypto:webcrypto});
    return {status:response.status,headers:response.headers,body:await response.json()};
  };
  const create=async(name='小王',style='boy')=>{const r=await call('/api/rooms',{name,style});assert.equal(r.status,201);return r.body;};
  const join=async(room,name='依依',style='girl')=>{const r=await call(`/api/rooms/${room.roomId}/join`,{name,style});assert.equal(r.status,200);return r.body;};
  const tick=(who,pose,commands=[])=>call(`/api/rooms/${who.roomId}/tick`,{token:who.token,...(pose?{pose}:{}),commands});
  return {store,call,create,join,tick,advance:ms=>{time+=ms;},setTime:next=>{time=next;},get time(){return time;}};
}
const command=(id,type,extra={})=>({id,type,...extra});
const ack=(r,id=0)=>r.body.acks[id];

test('create/join authenticate two reserved identities, sanitise names and expose no private room credentials',async()=>{
  const h=harness(),a=await h.create(' \u0000小王\n '),b=await h.join(a,'\u202e依依 ');
  assert.equal(a.players[0].name,'小王');assert.equal(b.players[1].name,'依依');
  assert.equal(b.hostId,a.selfId);assert.notEqual(a.token,b.token);assert.equal(a.token.length,64);
  assert.equal(b.world.opened.length,12);assert.deepEqual(b.world.quest,{stage:'meet-fox',item:'none',complete:false});
  const third=await h.call(`/api/rooms/${a.roomId}/join`,{name:'第三位',style:'boy'});assert.equal(third.status,409);assert.equal(third.body.error.code,'room_full');
  const response=await h.tick(a,cabin());assert.equal(response.status,200);assert.equal(response.body.token,undefined);assert.ok(!JSON.stringify(response.body).includes(b.token));assert.ok(!JSON.stringify(response.body).includes('tokenHash'));
  const stored=await h.store.read(a.roomId);assert.notEqual(stored.players[0].tokenHash,a.token);
  const bad=await h.call(`/api/rooms/${a.roomId}/tick`,{token:'a'.repeat(64)});assert.equal(bad.status,401);
  const wrongRoom=await h.create('別的房主');const cross=await h.call(`/api/rooms/${a.roomId}/tick`,{token:wrongRoom.token});assert.equal(cross.status,401);
});

test('concurrent joins cannot create a third slot',async()=>{
  const h=harness(),a=await h.create();
  const result=await Promise.all(['依依','其他'].map(name=>h.call(`/api/rooms/${a.roomId}/join`,{name,style:'girl'})));
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);assert.equal((await h.store.read(a.roomId)).players.length,2);
});

test('invalid identities, arbitrary writes, malformed/oversized JSON and methods are rejected',async()=>{
  const h=harness();
  for(const name of ['', '   ','甲'.repeat(17)])assert.equal((await h.call('/api/rooms',{name,style:'boy'})).status,400);
  assert.equal((await h.call('/api/rooms',{name:'依依',style:'admin'})).status,400);
  assert.equal((await h.call('/api/rooms',{name:'依依',style:'girl',world:{opened:Array(12).fill(true)}})).status,400);
  assert.equal((await h.call('/api/rooms','{"name":')).status,400);
  assert.equal((await h.call('/api/rooms',JSON.stringify({name:'依'.repeat(4000),style:'girl'}))).status,413);
  assert.equal((await h.call('/api/rooms',{name:'依依',style:'girl'},{headers:{'content-length':'9000'}})).status,413);
  assert.equal((await h.call('/api/rooms',{name:'依依',style:'girl'},{headers:{'content-type':'text/plain'}})).status,415);
  assert.equal((await h.call('/api/rooms',null,{method:'GET'})).status,405);
  assert.equal((await h.call('/api/world',{})).status,404);
  const a=await h.create();const bad=await h.call(`/api/rooms/${a.roomId}/tick`,{token:a.token,world:{quest:{complete:true}}});assert.equal(bad.status,400);
  assert.equal((await h.tick(a,cabin(),[command(1,'setWorld')])).status,400);
  assert.equal((await h.tick(a,cabin(),[command(1,'open',{gift:0,value:true})])).status,400);
  assert.equal((await h.tick(a,cabin(),Array.from({length:17},(_,i)=>command(i+1,'zero',{value:true})))).status,400);
});

test('pose validation keeps feet on the correct floor and checks planet-local/world agreement',async()=>{
  const h=harness(),a=await h.create();
  for(const pose of [
    {...cabin(),position:[0,null,0]}, {...cabin(),position:[0,1.66,0]},
    {...cabin(),quaternion:[0,0,0,0]}, {...cabin(),position:[20000,0,0]},
    {...cabin(),zone:'roof'}, {...cabin(),speed:-1}, {...cabin(),active:'yes'},
    {...planet(2.45,3.9),position:[0,0,0]}, {...planet(2.45,3.9),local:[9,0,0]},
    {...cabin(),local:[0,0,0]},
  ])assert.equal((await h.tick(a,pose)).status,400);
  const roof={...cabin(5.7,4.5),zone:'roof',position:[5.7,7.66,4.5]};assert.equal((await h.tick(a,roof)).status,200);
  assert.equal((await h.tick(a,planet(2.45,3.9))).status,200);
});

test('gifts open from anywhere in the cabin; far holds, wrong zones and inactive visitors are refused',async()=>{
  const h=harness(),a=await h.create();
  let r=await h.tick(a,cabin(-3.5,3.5),[command(1,'open',{gift:1})]);assert.equal(ack(r).ok,true);assert.equal(r.body.world.opened[1],true);
  r=await h.tick(a,cabin(-3.5,3.5),[command(2,'hold',{gift:1})]);assert.equal(ack(r).error,'out_of_reach');
  r=await h.tick(a,{...cabin(1.85,-2.65),zone:'space'},[command(3,'open',{gift:0})]);assert.equal(ack(r).error,'out_of_reach');
  r=await h.tick(a,{...cabin(1.85,-2.65),active:false},[command(4,'open',{gift:0})]);assert.equal(ack(r).error,'inactive');
  r=await h.tick(a,cabin(1.85,-2.65),[command(5,'hold',{gift:0})]);assert.equal(ack(r).error,'gift_closed');assert.equal(r.body.world.opened[0],false);
});

test('concurrent holding is resolved by CAS, with exactly one owner and no losing overwrite',async()=>{
  const h=harness(),a=await h.create(),b=await h.join(a),pose=cabin(1.85,-2.65);
  await h.tick(a,pose,[command(1,'open',{gift:0})]);
  const result=await Promise.all([h.tick(a,pose,[command(2,'hold',{gift:0})]),h.tick(b,pose,[command(1,'hold',{gift:0})])]);
  assert.equal(result.filter(r=>ack(r).ok).length,1);assert.equal(result.filter(r=>ack(r).error==='already_held').length,1);
  const state=(await h.store.read(a.roomId)).world;assert.ok([a.selfId,b.selfId].includes(state.heldBy[0]));
});

test('one pair of arms holds one toy, only the owner drops, and +Z avatars drop forward with toy facing them',async()=>{
  const h=harness(),a=await h.create(),b=await h.join(a),pose=cabin(1.85,-2.0,0);
  let r=await h.tick(a,pose,[command(1,'open',{gift:0}),command(2,'open',{gift:1}),command(3,'hold',{gift:0}),command(4,'hold',{gift:1})]);
  assert.equal(ack(r,3).error,'hands_full');
  r=await h.tick(b,pose,[command(1,'drop',{gift:0})]);assert.equal(ack(r).error,'not_owner');
  r=await h.tick(a,pose,[command(5,'drop',{gift:0,position:[-3.5,0,3.5,0]})]);assert.equal(ack(r).error,'invalid_drop');assert.equal(r.body.world.heldBy[0],a.selfId);
  r=await h.tick(a,pose,[command(6,'drop',{gift:0})]);assert.equal(ack(r).ok,true);
  const placed=r.body.world.placed[0];assert.ok(Math.abs(placed[0]-1.85)<1e-9);assert.ok(Math.abs(placed[2]+1.25)<1e-9);assert.ok(Math.abs(Math.abs(placed[3])-Math.PI)<1e-9);
  r=await h.tick(a,cabin(1.85,-2,Math.PI),[command(7,'hold',{gift:0}),command(8,'drop',{gift:0})]);assert.ok(Math.abs(r.body.world.placed[0][2]+2.75)<1e-9);assert.ok(Math.abs(r.body.world.placed[0][3])<1e-9);
});

test('command retries replay their acknowledgements without reapplying an old command or losing sequence',async()=>{
  const h=harness(),a=await h.create(),pose=cabin(1.85,-2.65);
  const first=await h.tick(a,pose,[command(1,'open',{gift:0}),command(2,'hold',{gift:0})]);
  const drop=await h.tick(a,pose,[command(3,'drop',{gift:0})]);assert.equal(drop.body.world.heldBy[0],null);
  const retry=await h.tick(a,pose,[command(1,'open',{gift:0}),command(2,'hold',{gift:0})]);assert.deepEqual(retry.body.acks,first.body.acks);assert.equal(retry.body.world.heldBy[0],null);assert.equal(retry.body.lastCommandId,3);
  const gap=await h.tick(a,pose,[command(5,'zero',{value:true})]);assert.equal(ack(gap).error,'sequence_gap');assert.equal(gap.body.lastCommandId,3);
  await h.tick(a,pose,[command(4,'zero',{value:true})]);
  for(let id=5;id<=70;id++)await h.tick(a,pose,[command(id,'zero',{value:id%2===0})]);
  const stale=await h.tick(a,pose,[command(1,'open',{gift:0})]);assert.equal(ack(stale).error,'stale_command');assert.equal(stale.body.lastCommandId,70);
});

test('overlapping retries of the same batch consume each command sequence only once',async()=>{
  const h=harness(),a=await h.create(),pose=cabin(1.85,-2.65),commands=[command(1,'open',{gift:0}),command(2,'hold',{gift:0})];
  const [first,retry]=await Promise.all([h.tick(a,pose,commands),h.tick(a,pose,commands)]);
  assert.equal(first.status,200);assert.equal(retry.status,200);assert.deepEqual(first.body.acks,retry.body.acks);
  const stored=await h.store.read(a.roomId),self=stored.players[0];assert.equal(self.lastCommandId,2);assert.equal(self.ackHistory.length,2);assert.equal(stored.world.heldBy[0],a.selfId);
});

test('an older delayed tick does not move a visitor back or regress the presence timestamp',async()=>{
  const h=harness(),a=await h.create();h.advance(1000);await h.tick(a,cabin(1,1));
  const seen=h.time;h.setTime(seen-500);const r=await h.tick(a,cabin(-1,-1));
  assert.deepEqual(r.body.players[0].pose.position,[1,0,1]);assert.equal(r.body.players[0].lastSeen,seen);
});

test('storage errors return a generic response rather than database or credential details',async()=>{
  const h=harness(),a=await h.create();h.store.read=async()=>{throw new Error('SQL contains private-token-hash and schema');};
  const r=await h.tick(a,cabin());assert.equal(r.status,500);assert.equal(r.body.error.code,'server_error');assert.ok(!JSON.stringify(r.body).includes('private-token'));assert.ok(!JSON.stringify(r.body).includes('SQL'));
});

test('cooperative quest follows the full route and only the actual can holder can fill and water',async()=>{
  const h=harness(),a=await h.create(),b=await h.join(a);
  let r=await h.tick(a,near.rose(),[command(1,'quest',{target:'rose'})]);assert.equal(ack(r).ok,false);assert.equal(r.body.world.quest.complete,false);
  r=await h.tick(a,near.fox(),[command(2,'quest',{target:'fox'})]);assert.equal(r.body.world.quest.stage,'find-can');
  r=await h.tick(b,near.can(),[command(1,'quest',{target:'can'})]);assert.equal(r.body.world.canHolder,b.selfId);assert.equal(r.body.world.quest.stage,'fill-can');
  r=await h.tick(a,near.spring(),[command(3,'quest',{target:'spring'})]);assert.equal(ack(r).error,'not_can_holder');
  r=await h.tick(b,near.spring(),[command(2,'quest',{target:'spring'})]);assert.equal(r.body.world.quest.stage,'water-rose');
  r=await h.tick(b,near.rose(),[command(3,'quest',{target:'rose'})]);assert.equal(r.body.world.quest.complete,true);assert.equal(r.body.world.canHolder,null);
  r=await h.tick(a,cabin(),[command(4,'quest',{target:'rose'})]);assert.equal(ack(r).error,'out_of_reach');
  r=await h.tick(a,near.rose(),[command(5,'quest',{target:'rose'})]);assert.equal(ack(r).ok,true);assert.equal(r.body.world.quest.complete,true);
  assert.deepEqual(Object.keys(r.body.world.quest).sort(),['complete','item','stage']);assert.ok(!JSON.stringify(r.body.world).includes('謝謝'));
});

test('a disconnected holder disappears after 25 s and releases after 30 s, with physical can recovery and token resume',async()=>{
  const h=harness(),a=await h.create(),b=await h.join(a);
  await h.tick(b,cabin(1.85,-2.65),[command(1,'open',{gift:0}),command(2,'hold',{gift:0})]);
  h.advance(PRESENCE_TTL);let r=await h.tick(a,cabin());assert.ok(!r.body.players.some(p=>p.id===b.selfId));assert.equal(r.body.world.heldBy[0],b.selfId);
  h.advance(RELEASE_TTL-PRESENCE_TTL);r=await h.tick(a,cabin());assert.equal(r.body.world.heldBy[0],null);assert.ok(r.body.world.placed[0]);
  let resumed=await h.call(`/api/rooms/${a.roomId}/join`,{token:b.token});assert.equal(resumed.status,200);assert.equal(resumed.body.selfId,b.selfId);assert.equal(resumed.body.lastCommandId,2);
  await h.tick(a,near.fox(),[command(1,'quest',{target:'fox'})]);await h.tick(b,near.can(),[command(3,'quest',{target:'can'})]);
  await h.tick(b,near.spring(),[command(4,'quest',{target:'spring'})]);h.advance(RELEASE_TTL);
  r=await h.tick(a,near.rose(),[command(2,'quest',{target:'rose'})]);assert.equal(r.body.world.canHolder,null);assert.equal(r.body.world.quest.item,'water-can');assert.equal(ack(r).error,'not_can_holder');
  r=await h.tick(a,near.can(),[command(3,'quest',{target:'can'})]);assert.equal(r.body.world.quest.stage,'water-rose');assert.equal(r.body.world.canHolder,a.selfId);
  r=await h.tick(a,near.rose(),[command(4,'quest',{target:'rose'})]);assert.equal(r.body.world.quest.complete,true);
});

test('leaving or changing zones releases owned objects without moving the other player',async()=>{
  const h=harness(),a=await h.create(),b=await h.join(a),bp=cabin(-1,1);
  await h.tick(b,bp);await h.tick(a,cabin(1.85,-2.65),[command(1,'open',{gift:0}),command(2,'hold',{gift:0})]);
  let r=await h.tick(a,{...cabin(5.7,4.5),zone:'roof',position:[5.7,7.66,4.5]});assert.equal(r.body.world.heldBy[0],null);assert.deepEqual(r.body.players.find(p=>p.id===b.selfId).pose,bp);
  await h.tick(a,near.fox(),[command(3,'quest',{target:'fox'})]);await h.tick(a,near.can(),[command(4,'quest',{target:'can'})]);
  r=await h.tick(a,{...cabin(),zone:'transit',position:[-100,40,-200]});assert.equal(r.body.world.canHolder,null);assert.equal(r.body.world.quest.stage,'fill-can');
  r=await h.call(`/api/rooms/${a.roomId}/leave`,{token:a.token});assert.equal(r.status,200);assert.ok(!r.body.players.some(p=>p.id===a.selfId));
  const third=await h.call(`/api/rooms/${a.roomId}/join`,{name:'第三位',style:'boy'});assert.equal(third.status,409);
  const resume=await h.call(`/api/rooms/${a.roomId}/join`,{token:a.token});assert.equal(resume.body.selfId,a.selfId);
});

test('resets require the host and proximity; gift resets do not erase the planet journey',async()=>{
  const h=harness(),a=await h.create(),b=await h.join(a);
  await h.tick(a,near.fox(),[command(1,'quest',{target:'fox'})]);
  let r=await h.tick(b,cabin(),[command(1,'resetGifts')]);assert.equal(ack(r).error,'host_only');
  r=await h.tick(a,{...cabin(),zone:'space'},[command(2,'resetGifts')]);assert.equal(ack(r).error,'out_of_reach');
  r=await h.tick(a,cabin(),[command(3,'resetGifts')]);assert.equal(ack(r).ok,true);assert.equal(r.body.world.quest.stage,'find-can');
  r=await h.tick(a,near.rose(),[command(4,'resetQuest')]);assert.equal(ack(r).error,'quest_incomplete');
  await h.tick(a,near.can(),[command(5,'quest',{target:'can'})]);await h.tick(a,near.spring(),[command(6,'quest',{target:'spring'})]);await h.tick(a,near.rose(),[command(7,'quest',{target:'rose'})]);
  r=await h.tick(b,near.rose(),[command(2,'resetQuest')]);assert.equal(ack(r).error,'host_only');
  r=await h.tick(a,near.fox(),[command(8,'resetQuest')]);assert.equal(ack(r).error,'out_of_reach');
  r=await h.tick(a,near.rose(),[command(9,'resetQuest')]);assert.equal(ack(r).ok,true);assert.equal(r.body.world.quest.stage,'meet-fox');
});

test('fixed 24-hour expiry applies even to active rooms and resumed credentials',async()=>{
  const h=harness(),a=await h.create();h.advance(ROOM_TTL-1);assert.equal((await h.tick(a,cabin())).status,200);
  h.advance(1);assert.equal((await h.tick(a,cabin())).status,410);assert.equal((await h.call(`/api/rooms/${a.roomId}/join`,{token:a.token})).status,410);
});

test('protocol gift/quest coordinates match the actual authored scene and transformed planet',async()=>{
  const [{GIFT_DEFS},{buildRosePlanet},T]=await Promise.all([import('../src/gifts.js'),import('../src/roseplanet.js'),import('three')]);
  assert.deepEqual(GIFT_POSITIONS,GIFT_DEFS.map(d=>d.pos));
  const previous=globalThis.document,noop=()=>{},context=new Proxy({},{get(t,k){if(k in t)return t[k];if(k==='createRadialGradient'||k==='createLinearGradient')return()=>({addColorStop:noop});if(k==='measureText')return()=>({width:100});return noop;}});
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>context})};
  try{
    const scene=new T.Scene(),p=buildRosePlanet(scene);scene.updateMatrixWorld(true);
    for(const [key,target]of Object.entries(p.questTargets)){
      const actual=p.root.worldToLocal(target.getWorldPosition(new T.Vector3())).toArray();assert.ok(Math.hypot(...actual.map((v,i)=>v-QUEST_TARGETS[key][i]))<1e-7,key);
    }
    const local=[2.45,p.navigation.topY(2.45,3.9),3.9],world=p.root.localToWorld(new T.Vector3(...local)).toArray();assert.ok(Math.hypot(...world.map((v,i)=>v-planetWorldPosition(local)[i]))<1e-7);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

let DatabaseSync;
try { ({DatabaseSync}=await import('node:sqlite')); } catch { /* Node 20 still runs all MemoryStore protocol tests. */ }
test('D1Store executes real SQLite insert/read/CAS SQL, and simultaneous requests preserve ownership',{skip:!DatabaseSync},async()=>{
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE coop_rooms (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, state TEXT NOT NULL, expires_at INTEGER NOT NULL)');
  const db={prepare(sql){return{bind(...args){return{async first(){return sqlite.prepare(sql).get(...args)??null;},async run(){const r=sqlite.prepare(sql).run(...args);return{success:true,meta:{changes:Number(r.changes)}};}};}};}};
  try{
    const store=new D1Store(db),h=harness(store),a=await h.create(),b=await h.join(a),pose=cabin(1.85,-2.65);
    await h.tick(a,pose,[command(1,'open',{gift:0})]);
    const result=await Promise.all([h.tick(a,pose,[command(2,'hold',{gift:0})]),h.tick(b,pose,[command(1,'hold',{gift:0})])]);
    assert.equal(result.filter(r=>ack(r).ok).length,1);
    const row=sqlite.prepare('SELECT revision,state,expires_at FROM coop_rooms WHERE id=?').get(a.roomId),room=await store.read(a.roomId);
    assert.equal(row.revision,room.revision);assert.equal(row.expires_at,h.time+ROOM_TTL);assert.equal(JSON.parse(row.state).world.heldBy[0],room.world.heldBy[0]);
    const stale=structuredClone(room);stale.revision++;assert.equal(await store.compareAndSwap(a.roomId,room.revision-1,stale),false);
  }finally{sqlite.close();}
});
