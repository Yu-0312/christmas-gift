import { createQuestState, reduceQuest } from '../src/quest.js';
import { ROOFTOP_SEATS } from '../src/roof-layout.js';

export const ROOM_TTL = 24 * 60 * 60 * 1000;
export const PRESENCE_TTL = 25 * 1000;
export const RELEASE_TTL = 30 * 1000;
export const MAX_BODY_BYTES = 8192;
export const MAX_COMMANDS = 16;
export const GIFT_POSITIONS = [[1.85,-2.65],[2.25,-1.2],[.72,-2.72],[.08,-1.45],[-.65,-2.45],[1.1,-.75],[-1.65,-2.1],[-1.8,-.6],[-2,1.2],[-.55,1],[1.25,1.1],[2.45,2.55]];
const ZONES = new Set(['cabin', 'roof', 'planet', 'space', 'transit']);
// The roof includes the hull-top walkways outside the greenhouse. These are
// HULL's outer railing collider faces, not the smaller glass dome footprint.
// Keep this renderer-free contract aligned with src/roof.js via geometry tests.
export const ROOF_BOUNDS = { x0: -21.4, x1: 19.4, z0: -3.95, z1: 12.9, floorY: 7.66 };
export const FIREWORKS_SEAT = ROOFTOP_SEATS.find(seat => seat.id === 'garden-right').position;
export const FIREWORKS_DURATION = 44; // Seconds; startAt and serverNow use Unix milliseconds.
const COMMANDS = new Set(['open', 'hold', 'drop', 'zero', 'quest', 'resetGifts', 'resetQuest', 'fireworks']);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const vector = (value, length) => Array.isArray(value) && value.length === length && value.every(Number.isFinite);
const length = p => Math.hypot(...p);
const normalized = p => { const n = length(p); return p.map(x => x / n); };
const distanceXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const yawOf = q => Math.atan2(2 * (q[0] * q[2] + q[1] * q[3]), 1 - 2 * (q[0] * q[0] + q[1] * q[1]));
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

export class ProtocolError extends Error {
  constructor(status, code, message = code) { super(message); this.status = status; this.code = code; }
}
const invalid = (code, message) => { throw new ProtocolError(400, code, message); };
export function objectBody(value, allowed) {
  if (!value || Array.isArray(value) || typeof value !== 'object') invalid('invalid_body', 'Expected a JSON object.');
  if (Object.keys(value).some(key => !allowed.includes(key))) invalid('unknown_field', 'Unknown request field.');
  return value;
}
export function cleanName(name) {
  if (typeof name !== 'string') invalid('invalid_name', 'A display name is required.');
  const result = name.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (!result || [...result].length > 16) invalid('invalid_name', 'Use a name of 1–16 characters.');
  return result;
}
export function cleanStyle(style) {
  if (style !== 'boy' && style !== 'girl') invalid('invalid_style', 'Choose boy or girl.');
  return style;
}

// These are the authored world's coordinate transforms, not camera positions.
// The lightweight protocol avoids importing rendering modules into the Worker.
export const planetTopY = (x, z) => 3.72 * Math.sqrt(Math.max(0, 1 - (x*x + z*z) / 36));
const toShip = normalized([250, -137.5, 902]);
const planetUp = normalized([toShip[0] * .4, toShip[1] * .4 + .6, toShip[2] * .4]);
const fromUp = up => normalized([up[2], 0, -up[0], 1 + up[1]]);
export const PLANET_QUATERNION = fromUp(planetUp);
function rotate(point, q) {
  const [x,y,z] = point, [qx,qy,qz,qw] = q;
  const tx = 2 * (qy*z-qz*y), ty = 2 * (qz*x-qx*z), tz = 2 * (qx*y-qy*x);
  return [x+qw*tx+qy*tz-qz*ty, y+qw*ty+qz*tx-qx*tz, z+qw*tz+qx*ty-qy*tx];
}
export function planetWorldPosition(local) {
  return rotate(local.map(v => v * 12.5), PLANET_QUATERNION).map((v,i) => v + [-250,140,-900][i]);
}
function placedTarget(x, z, lift, offset, yaw = 0) {
  const q = fromUp(normalized([x * .62 / 6, 1, z * .62 / 6]));
  const c = Math.cos(yaw), s = Math.sin(yaw), p = rotate([c*offset[0]+s*offset[2], offset[1], -s*offset[0]+c*offset[2]], q);
  return [x+p[0], planetTopY(x,z)+lift+p[1], z+p[2]];
}
export const QUEST_TARGETS = {
  fox: [-2.35, planetTopY(-2.35,1.05)+.37, 1.05],
  can: placedTarget(3.45,1.22,.10,[.025,.205,0],-.35),
  spring: [1, planetTopY(1,2.45)+.10, 2.45],
  rose: placedTarget(-1.25,-.65,.018,[0,1.1*.48,0],.15),
};

export function cleanPose(input) {
  objectBody(input, ['zone','position','quaternion','local','speed','seated','seatId','wave','active']);
  if (!ZONES.has(input.zone) || !vector(input.position,3) || !vector(input.quaternion,4)) invalid('invalid_pose', 'Pose requires a valid zone, position and quaternion.');
  if (input.position.some(v => Math.abs(v)>10000)) invalid('pose_bounds', 'Position is outside the world.');
  const qLength = length(input.quaternion);
  if (qLength < .5 || qLength > 2) invalid('invalid_pose', 'Quaternion must be normalised.');
  const speed = input.speed ?? 0;
  if (!Number.isFinite(speed) || speed < 0 || speed > 1000) invalid('invalid_pose', 'Invalid speed.');
  for (const key of ['seated','wave','active']) if (input[key] !== undefined && typeof input[key] !== 'boolean') invalid('invalid_pose', `Invalid ${key}.`);
  const [x,y,z] = input.position;
  if (input.zone === 'cabin' && (Math.abs(x)>4.3 || Math.abs(z)>4.35 || Math.abs(y)>.25)) invalid('pose_bounds', 'Cabin pose must be on the cabin floor.');
  if (input.zone === 'roof' && (x < ROOF_BOUNDS.x0 || x > ROOF_BOUNDS.x1 || z < ROOF_BOUNDS.z0 || z > ROOF_BOUNDS.z1 || Math.abs(y-ROOF_BOUNDS.floorY)>.35)) invalid('pose_bounds', 'Roof pose must be on the rooftop.');
  if (input.seatId != null) {
    const seat = ROOFTOP_SEATS.find(seat => seat.id === input.seatId);
    if (!seat || input.zone !== 'roof' || input.seated !== true) invalid('invalid_seat', 'A seat requires a seated rooftop pose and a known seat ID.');
    if (distanceXZ(input.position, seat.position) > .4) invalid('seat_position', 'Seated feet must match the requested seat.');
  }
  let local = null;
  if (input.zone === 'planet') {
    if (!vector(input.local,3)) invalid('invalid_pose', 'Planet pose requires local feet coordinates.');
    local = input.local.slice();
    if (Math.hypot(local[0],local[2])>4.96 || Math.abs(local[1]-planetTopY(local[0],local[2]))>.08) invalid('pose_bounds', 'Planet feet must stay on the lawn.');
    const expected = planetWorldPosition(local);
    if (Math.hypot(...expected.map((v,i)=>v-input.position[i]))>.35) invalid('pose_transform', 'Planet local and world feet disagree.');
  } else if (input.local != null) invalid('invalid_pose', 'Only planet poses have local coordinates.');
  return {zone:input.zone,position:input.position.slice(),quaternion:normalized(input.quaternion),local,speed,seated:input.seated??false,
    ...(input.seatId !== undefined ? {seatId:input.seatId} : {}),wave:input.wave??false,active:input.active??true};
}

export function cleanCommands(commands = []) {
  if (!Array.isArray(commands) || commands.length>MAX_COMMANDS) invalid('invalid_commands', `Send at most ${MAX_COMMANDS} commands per tick.`);
  return commands.map(command => {
    objectBody(command, ['id','type','gift','target','position','value']);
    if (!Number.isSafeInteger(command.id) || command.id < 1 || !COMMANDS.has(command.type)) invalid('invalid_command', 'Commands need a positive sequence id and supported type.');
    const allowed = ['id','type',...({open:['gift'],hold:['gift'],drop:['gift','position'],zero:['value'],quest:['target'],resetGifts:[],resetQuest:[],fireworks:[]}[command.type])];
    if (Object.keys(command).some(key=>!allowed.includes(key))) invalid('invalid_command', 'Unsupported command field.');
    if (['open','hold','drop'].includes(command.type) && (!Number.isInteger(command.gift)||command.gift<0||command.gift>=GIFT_POSITIONS.length)) invalid('invalid_gift', 'Unknown gift.');
    if (command.type==='zero' && typeof command.value!=='boolean') invalid('invalid_command', 'Zero gravity requires a boolean value.');
    if (command.type==='quest' && !Object.hasOwn(QUEST_TARGETS,command.target)) invalid('invalid_target', 'Unknown quest target.');
    if (command.position!==undefined && (!vector(command.position,4)||command.position.some(v=>Math.abs(v)>10000))) invalid('invalid_drop', 'Drop position must be [x,y,z,yaw].');
    return structuredClone(command);
  });
}

export function createWorld() {
  return {opened:Array(12).fill(false),heldBy:Array(12).fill(null),placed:Array(12).fill(null),zeroG:false,quest:createQuestState(),canHolder:null,fireworks:null};
}
export const defaultPose = () => ({zone:'cabin',position:[0,0,2.35],quaternion:[0,1,0,0],local:null,speed:0,seated:false,wave:false,active:true});
export function createParticipant(id, tokenHash, name, style, now) {
  return {id,tokenHash,name,style,lastSeen:now,left:false,pose:defaultPose(),lastCommandId:0,ackHistory:[]};
}
export function makeRoom(roomId, participant, now) {
  return {roomId,revision:1,createdAt:now,expiresAt:now+ROOM_TTL,hostId:participant.id,players:[participant],world:createWorld()};
}
const available = (player, zone) => player.pose?.zone===zone && player.pose.active && !player.left;
export function nearQuest(player, target) {
  if (!available(player,'planet') || !player.pose.local) return false;
  const point=QUEST_TARGETS[target],foot=player.pose.local;
  return distanceXZ(foot,point)<=(target==='spring'?1.45:1.2) && Math.abs(foot[1]-point[1])<=1.89;
}
function giftLocation(room, index) {
  const placed=room.world.placed[index];return placed?[placed[0],0,placed[2]]:[GIFT_POSITIONS[index][0],0,GIFT_POSITIONS[index][1]];
}
function nearGift(room, player, index) { return available(player,'cabin') && distanceXZ(player.pose.position,giftLocation(room,index))<=2.1; }
function dropPosition(player) {
  const pose=player.pose?.zone==='cabin'?player.pose:defaultPose(),yaw=yawOf(pose.quaternion);
  // Network avatars face +Z. Drop in front, with the toy facing its visitor.
  return [clamp(pose.position[0]+Math.sin(yaw)*.75,-3.7,3.6),0,clamp(pose.position[2]+Math.cos(yaw)*.75,-3.15,3.65),wrapAngle(yaw+Math.PI)];
}
function occupiedSeatId(pose) {
  if (pose?.zone !== 'roof' || !pose.seated || !pose.active) return null;
  if (pose.seatId) return pose.seatId;
  // Old clients have no seat IDs. Their actual nearby seat still blocks a new
  // claimant, while their existing seated/fireworks protocol remains accepted.
  let nearest = null, distance = .4;
  for (const seat of ROOFTOP_SEATS) {
    const next = distanceXZ(pose.position, seat.position);
    if (next < distance) { nearest = seat.id; distance = next; }
  }
  return nearest;
}
function releaseSeat(player) {
  if (player.pose?.seated || player.pose?.seatId != null) {
    player.pose = { ...player.pose, seated: false, ...(Object.hasOwn(player.pose, 'seatId') ? {seatId:null} : {}) };
  }
  delete player.seatConflict;
}
export function releaseOwnership(room, player, { gifts=true, can=true, seat=true } = {}) {
  if (gifts) room.world.heldBy.forEach((owner,index)=>{if(owner===player.id){room.world.heldBy[index]=null;room.world.placed[index]=dropPosition(player);}});
  if (can && room.world.canHolder===player.id) room.world.canHolder=null;
  if (seat) releaseSeat(player);
}
export function expireOwnership(room, now) {
  for(const player of room.players) {
    if(player.left || now-player.lastSeen>=RELEASE_TTL) releaseOwnership(room,player);
    else if(now-player.lastSeen>=PRESENCE_TTL) releaseSeat(player);
  }
}
export function applyPose(room, player, pose) {
  if (player.pose.zone==='cabin' && pose.zone!=='cabin') releaseOwnership(room,player,{gifts:true,can:false});
  if (player.pose.zone==='planet' && pose.zone!=='planet') releaseOwnership(room,player,{gifts:false,can:true});
  delete player.seatConflict;
  if (pose.seatId && pose.active) {
    const seat = ROOFTOP_SEATS.find(seat => seat.id === pose.seatId);
    const owner = room.players.find(peer => peer.id !== player.id && !peer.left && occupiedSeatId(peer.pose) === seat.id);
    if (owner) {
      player.seatConflict = {seatId:seat.id, occupiedBy:owner.id};
      // Return a valid standing pose, never a stranded transition or a second
      // seated avatar in the same slot. The client restores its walkable origin.
      const standing = player.pose.zone === 'roof' && !player.pose.seated ? player.pose.position.slice()
        : [seat.position[0], seat.position[1], seat.position[2] + 1.2];
      pose = {...pose, position:standing, seated:false, seatId:null, speed:0};
    } else pose = {...pose, position:[...seat.position], speed:0};
  } else if (!pose.active && pose.seatId) pose = {...pose, seated:false, seatId:null};
  player.pose=pose;
}

function commandError(code) { return {ok:false,error:code}; }
function execute(room, player, command, now) {
  const world=room.world,index=command.gift;
  if (!player.pose.active || player.left) return commandError('inactive');
  // Gifts open from anywhere in the cabin; holding a toy still needs arms' reach.
  if (command.type==='open' && !available(player,'cabin')) return commandError('out_of_reach');
  if (command.type==='hold' && !nearGift(room,player,index)) return commandError('out_of_reach');
  switch(command.type) {
    case 'open': world.opened[index]=true;return {ok:true};
    case 'hold':
      if(!world.opened[index])return commandError('gift_closed');
      if(world.heldBy[index] && world.heldBy[index]!==player.id)return commandError('already_held');
      if(world.heldBy.some((owner,i)=>owner===player.id&&i!==index))return commandError('hands_full');
      world.heldBy[index]=player.id;return {ok:true};
    case 'drop': {
      if(world.heldBy[index]!==player.id)return commandError('not_owner');
      if(!available(player,'cabin'))return commandError('wrong_zone');
      let p=command.position??dropPosition(player);
      if(Math.abs(p[1])>.1||p[0]<-3.8||p[0]>3.7||p[2]<-3.25||p[2]>3.75||distanceXZ(p,player.pose.position)>1.25)return commandError('invalid_drop');
      p=[clamp(p[0],-3.7,3.6),0,clamp(p[2],-3.15,3.65),wrapAngle(p[3])];
      world.placed[index]=p;world.heldBy[index]=null;return {ok:true};
    }
    case 'zero':
      if(!available(player,'cabin'))return commandError('wrong_zone');
      world.zeroG=command.value;return {ok:true};
    case 'fireworks':
      if(!available(player,'roof'))return commandError('wrong_zone');
      if(!player.pose.seated)return commandError('not_seated');
      if(!ROOFTOP_SEATS.some(seat=>distanceXZ(player.pose.position,seat.position)<=1.6))return commandError('out_of_reach');
      // The winning room CAS selects one show for both visitors. A losing
      // simultaneous start reuses it on retry; snapshots never restart it.
      if(!world.fireworks || now>=world.fireworks.startAt+FIREWORKS_DURATION*1000){
        // Read the other accepted pose inside the same room CAS. Merely
        // claiming a locally seated partner cannot start a one-person show.
        const partner=room.players.find(peer=>peer.id!==player.id&&available(peer,'roof')&&peer.pose.seated&&now-peer.lastSeen<PRESENCE_TTL&&ROOFTOP_SEATS.some(seat=>distanceXZ(peer.pose.position,seat.position)<=1.6));
        if(!partner)return commandError('waiting_partner');
        world.fireworks={id:`${room.roomId}:${player.id}:${command.id}`,startAt:now,duration:FIREWORKS_DURATION};
      }
      return {ok:true};
    case 'quest': {
      const target=command.target;
      if(!nearQuest(player,target))return commandError('out_of_reach');
      if(world.quest.complete&&target==='rose')return {ok:true};
      // A disconnected or departed carrier leaves the existing can at home.
      // Reclaiming it preserves its contents and never advances the story.
      if(target==='can' && ['fill-can','water-rose'].includes(world.quest.stage)){
        if(world.canHolder && world.canHolder!==player.id)return commandError('already_held');
        world.canHolder=player.id;return {ok:true};
      }
      if(['spring','rose'].includes(target) && !world.quest.complete && world.canHolder!==player.id)return commandError('not_can_holder');
      const next=reduceQuest(world.quest,{type:'interact',target,inReach:true});
      if(next===world.quest)return commandError(world.quest.complete?'quest_complete':'wrong_step');
      world.quest=next;
      if(target==='can')world.canHolder=player.id;
      if(next.complete)world.canHolder=null;
      return {ok:true};
    }
    case 'resetGifts':
      if(player.id!==room.hostId)return commandError('host_only');
      if(!GIFT_POSITIONS.some((_,i)=>nearGift(room,player,i)))return commandError('out_of_reach');
      world.opened.fill(false);world.heldBy.fill(null);world.placed.fill(null);world.zeroG=false;return {ok:true};
    case 'resetQuest':
      if(player.id!==room.hostId)return commandError('host_only');
      if(!nearQuest(player,'rose'))return commandError('out_of_reach');
      if(!world.quest.complete)return commandError('quest_incomplete');
      world.quest=createQuestState();world.canHolder=null;return {ok:true};
  }
}

export function applyCommands(room, player, commands, now) {
  return commands.map(command=>{
    const cached=player.ackHistory.find(ack=>ack.id===command.id);
    if(cached)return structuredClone(cached);
    if(command.id<=player.lastCommandId)return {id:command.id,ok:false,error:'stale_command'};
    if(command.id!==player.lastCommandId+1)return {id:command.id,ok:false,error:'sequence_gap'};
    const ack={id:command.id,...execute(room,player,command,now)};
    player.lastCommandId=command.id;player.ackHistory.push(ack);
    if(player.ackHistory.length>64)player.ackHistory.shift();
    return structuredClone(ack);
  });
}
export function publicSnapshot(room, self, now, acks = []) {
  return {roomId:room.roomId,selfId:self.id,hostId:room.hostId,revision:room.revision,lastCommandId:self.lastCommandId,serverNow:now,
    ...(self.seatConflict ? {seatConflict:structuredClone(self.seatConflict)} : {}),
    world:structuredClone({...room.world,fireworks:room.world.fireworks??null}),players:room.players.filter(p=>!p.left&&now-p.lastSeen<PRESENCE_TTL).map(p=>({id:p.id,name:p.name,style:p.style,pose:structuredClone(p.pose),lastSeen:p.lastSeen})),acks};
}
