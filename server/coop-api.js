import {
  ProtocolError, MAX_BODY_BYTES, objectBody, cleanName, cleanStyle, cleanPose, cleanCommands,
  createParticipant, makeRoom, expireOwnership, releaseOwnership, applyPose, applyCommands, publicSnapshot,
} from './coop-protocol.js';

const encoder=new TextEncoder();
const json=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra}});
function randomHex(crypto,bytes){return [...crypto.getRandomValues(new Uint8Array(bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');}
async function tokenHash(crypto,token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw new ProtocolError(401,'invalid_token','A valid room token is required.');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token)))].map(v=>v.toString(16).padStart(2,'0')).join('');
}
async function readJSON(request){
  if(Number(request.headers.get('content-length'))>MAX_BODY_BYTES)throw new ProtocolError(413,'payload_too_large','Request body exceeds 8 KB.');
  const type=request.headers.get('content-type')?.split(';')[0].trim();
  if(type!=='application/json')throw new ProtocolError(415,'json_required','Send application/json.');
  const reader=request.body?.getReader();if(!reader)throw new ProtocolError(400,'invalid_json','A JSON body is required.');
  const chunks=[];let length=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_BODY_BYTES){await reader.cancel();throw new ProtocolError(413,'payload_too_large','Request body exceeds 8 KB.');}chunks.push(value);}
    const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch(error){if(error instanceof ProtocolError)throw error;throw new ProtocolError(400,'invalid_json','Body must contain valid JSON.');}
  finally{reader.releaseLock();}
}
function findSelf(room,hash){const player=room.players.find(p=>p.tokenHash===hash);if(!player)throw new ProtocolError(401,'invalid_token','Room token is invalid.');return player;}

export async function handleCoopRequest(request,{store,now=()=>Date.now(),crypto=globalThis.crypto}={}){
  try{
    const pathname=new URL(request.url).pathname;
    const match=pathname.match(/^\/api\/rooms(?:\/([a-f0-9]{20})\/(join|tick|leave))?\/?$/);
    if(!match)return json({error:{code:'not_found',message:'Unknown endpoint.'}},404);
    if(request.method!=='POST')return json({error:{code:'method_not_allowed',message:'Use POST.'}},405,{allow:'POST'});
    if(!store?.read||!store?.create||!store?.compareAndSwap||!crypto?.subtle)throw new Error('Co-op storage or crypto is not configured.');
    const body=await readJSON(request),time=typeof now==='function'?now():now;
    if(!Number.isFinite(time))throw new Error('Invalid server clock.');
    const [,roomId,action]=match;
    if(!roomId){
      objectBody(body,['name','style']);const name=cleanName(body.name),style=cleanStyle(body.style),token=randomHex(crypto,32),hash=await tokenHash(crypto,token);
      for(let i=0;i<8;i++){
        const player=createParticipant(randomHex(crypto,8),hash,name,style,time),room=makeRoom(randomHex(crypto,10),player,time);
        if(await store.create(room))return json({...publicSnapshot(room,player,time),token},201);
      }
      throw new ProtocolError(503,'busy','Please retry creating the room.');
    }
    objectBody(body,action==='join'?['name','style','token']:action==='tick'?['token','pose','commands']:['token']);
    const resuming=action==='join'&&body.token!==undefined;
    const hash=action==='join'&&!resuming?null:await tokenHash(crypto,body.token);
    const name=body.name!==undefined?cleanName(body.name):null,style=body.style!==undefined?cleanStyle(body.style):null;
    if(action==='join'&&!resuming&&(!name||!style))throw new ProtocolError(400,'invalid_identity','Name and style are required.');
    const pose=action==='tick'&&body.pose!==undefined?cleanPose(body.pose):null;
    const commands=action==='tick'?cleanCommands(body.commands):[];
    const newToken=action==='join'&&!resuming?randomHex(crypto,32):null;
    const newHash=newToken?await tokenHash(crypto,newToken):null;
    const newId=newToken?randomHex(crypto,8):null;
    // A losing writer re-reads and revalidates commands against the winning state.
    // Ownership is never decided from a stale read or a last-write-wins update.
    for(let attempt=0;attempt<10;attempt++){
      const current=await store.read(roomId);
      if(!current)throw new ProtocolError(404,'room_not_found','Room was not found.');
      if(time>=current.expiresAt)throw new ProtocolError(410,'room_expired','This room has expired.');
      const next=structuredClone(current);let self;
      if(action==='join'&&!resuming){
        if(next.players.length>=2)throw new ProtocolError(409,'room_full','This room already has two participants.');
        self=createParticipant(newId,newHash,name,style,time);next.players.push(self);
      }else self=findSelf(next,hash);
      expireOwnership(next,time);
      let acks=[];
      if(action==='leave'){
        releaseOwnership(next,self);self.left=true;self.pose.active=false;self.lastSeen=time;
      }else{
        const fresh=time>=self.lastSeen;
        self.left=false;self.lastSeen=Math.max(self.lastSeen,time);
        if(action==='join'){
          if(name)self.name=name;if(style)self.style=style;
          self.pose.active=true;
        }else{
          if(pose&&fresh)applyPose(next,self,pose);
          acks=applyCommands(next,self,commands,time);
        }
      }
      next.revision=current.revision+1;
      if(await store.compareAndSwap(roomId,current.revision,next)){
        const response=publicSnapshot(next,self,time,acks);
        if(action==='join')response.token=newToken??body.token;
        return json(response);
      }
    }
    throw new ProtocolError(409,'room_busy','Another update won. Retry the same commands.');
  }catch(error){
    if(error instanceof ProtocolError)return json({error:{code:error.code,message:error.message}},error.status);
    // Never return SQL, token hashes, complete room records, or stack traces.
    return json({error:{code:'server_error',message:'Room service is temporarily unavailable.'}},500);
  }
}
