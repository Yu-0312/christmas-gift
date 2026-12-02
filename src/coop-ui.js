import * as THREE from 'three';
import { createCoopAvatar, animateCoopAvatar, disposeCoopAvatar } from './co-op-avatar.js';
import { tr, onLanguageChange, initLang } from './i18n.js';
import { ONLINE_ORIGIN } from './coop-client.js';

export function resizeCoopPreview(preview, canvas) {
  const width=canvas.clientWidth||220,height=canvas.clientHeight||260;
  if(preview.width===width&&preview.height===height)return;
  preview.width=width;preview.height=height;
  preview.renderer.setSize(width,height,false);
  preview.camera.aspect=width/height;preview.camera.updateProjectionMatrix();
}

export function createCoopUI({ client, onPanel, onWave }) {
  const style = document.createElement('style');
  style.textContent = `
  #coop-dialog{color:#f8ebd8;background:#242620;border:1px solid #ba9a6266;border-radius:24px;padding:0;width:min(650px,calc(100vw - 32px));max-height:90vh;box-shadow:0 28px 90px #0009}
  #coop-dialog::backdrop{background:#090a08b8;backdrop-filter:blur(8px)}
  #coop-dialog form{padding:28px;display:grid;grid-template-columns:220px 1fr;gap:24px}#coop-dialog h2{font:500 27px/1.4 'Songti TC',serif;margin:0 0 10px;color:#ffe8be}
  #coop-dialog p{font:14px/1.7 system-ui;color:#d9cbb5;margin:0 0 18px}#coop-dialog label{display:block;font:14px/1.6 system-ui;margin:16px 0 7px}#coop-dialog input{width:100%;box-sizing:border-box;background:#141a16;border:1px solid #94856888;border-radius:11px;color:#fff4e2;padding:12px;font:16px system-ui}
  #coop-dialog button{font:14px system-ui;min-height:44px;padding:10px 16px;border:1px solid #a9947166;border-radius:12px;color:#f9ead3;background:#ffffff09;cursor:pointer}#coop-dialog button:disabled{opacity:.5;cursor:wait}#coop-dialog button:focus-visible,#coop-dialog input:focus-visible{outline:3px solid #eac685;outline-offset:3px}
  #coop-dialog .primary{background:#e7c58d;color:#30291f;border-color:#e7c58d}#coop-dialog .coop-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}#coop-dialog .coop-avatar{background:radial-gradient(ellipse 80% 60% at 50% 34%,#f3e3c6 0%,#d8c09b 46%,#8f7a5d 100%);border-radius:18px;overflow:hidden;align-self:start;position:relative;box-shadow:inset 0 0 0 1px #fff3dc33}#coop-preview{display:block;width:100%;height:300px}#coop-dialog .coop-outfit{margin:0!important;padding:0 12px;text-align:center;font:12px/1.5 system-ui!important;color:#4b3d2c!important;min-height:18px}#coop-dialog .coop-choice{display:flex;padding:10px 10px 12px;gap:8px}#coop-dialog .coop-choice button{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 6px 7px;background:#2d2922e6;color:#f9ead3;border-color:#a9947144;transition:background .2s,transform .2s}#coop-dialog .coop-choice button:hover:not(:disabled){transform:translateY(-1px)}#coop-dialog .coop-choice [aria-pressed=true]{background:#fff3de;color:#342b21;border-color:#e7c58d;box-shadow:0 0 0 2px #e7c58d88}#coop-dialog .coop-portrait{width:62px;height:62px;border-radius:50%;background:radial-gradient(circle at 50% 38%,#fbefdc,#cdb491);box-shadow:inset 0 -6px 12px #6d593f33;object-fit:cover}#coop-dialog .coop-portrait:not([src]){visibility:hidden;height:0}
  #coop-dialog .coop-top{display:flex;justify-content:space-between;gap:12px;align-items:start}#coop-dialog .coop-close{padding:5px 12px;min-width:44px}#coop-dialog [hidden]{display:none!important}#coop-message{min-height:26px;margin-top:16px!important;color:#f4d4a0!important}#coop-dialog .coop-privacy{font-size:12px;color:#b6b4a5;margin:16px 0 0}
  #coop-badge{position:fixed;z-index:27;top:22px;left:22px;max-width:300px;display:flex;align-items:center;gap:10px;background:#20261ee8;color:#f3e7cf;border:1px solid #d1ba8855;border-radius:18px;padding:9px 13px;font:13px/1.5 system-ui;backdrop-filter:blur(12px)}#coop-badge[hidden]{display:none}#coop-wave{background:none;border:1px solid #a9997666;color:inherit;padding:6px 10px;border-radius:10px;min-height:40px;cursor:pointer}
  #start-together{display:block;margin:14px auto 0;border:1px solid #bba07188;color:#e9d3b1;background:#ffffff08;border-radius:14px;min-height:44px;padding:10px 22px;font:15px system-ui;cursor:pointer}
  @media(max-width:700px){#coop-dialog form{grid-template-columns:1fr;padding:22px;gap:18px}#coop-dialog .coop-avatar{display:grid;grid-template-columns:48% 1fr;align-items:center}#coop-preview{width:100%;height:210px;grid-row:span 2}#coop-dialog .coop-outfit{grid-column:2}#coop-dialog .coop-choice{flex-direction:row;padding:8px}#coop-dialog .coop-portrait{width:52px;height:52px}#coop-badge{top:78px;left:12px;font-size:12px;max-width:calc(100vw - 50px)}#coop-dialog h2{font-size:24px}}
  `;
  document.head.append(style);
  const dialog = document.createElement('dialog'); dialog.id = 'coop-dialog'; dialog.setAttribute('aria-labelledby','coop-heading');
  dialog.innerHTML = `<form method="dialog"><div class="coop-avatar"><canvas id="coop-preview" aria-label="自己選擇的布偶角色"></canvas><p class="coop-outfit" id="coop-outfit" data-notr></p><div class="coop-choice" role="group" aria-label="選擇角色"><button type="button" data-style="boy" aria-pressed="true"><img class="coop-portrait" data-portrait="boy" alt=""><span>男孩</span></button><button type="button" data-style="girl" aria-pressed="false"><img class="coop-portrait" data-portrait="girl" alt=""><span>女孩</span></button></div></div><div><div class="coop-top"><h2 id="coop-heading">一起走，慢慢看</h2><button class="coop-close" type="button" aria-label="關閉雙人設定">關閉</button></div><p>選一位小小的自己，把另一個位置留給喜歡的人。</p><label for="coop-name">你的名字</label><input id="coop-name" maxlength="16" autocomplete="nickname" placeholder="旅人" data-notr><div id="coop-join-field"><label for="coop-invite">邀請連結</label><input id="coop-invite" type="text" autocomplete="off" spellcheck="false" placeholder="貼上對方的房間連結" data-notr></div><div class="coop-actions"><button id="coop-create" class="primary" type="button">建立雙人房間</button><button id="coop-join" type="button">加入房間</button></div><div id="coop-sharing" hidden><label for="coop-link">把這個連結交給對方</label><input id="coop-link" readonly data-notr><div class="coop-actions"><button id="coop-copy" class="primary" type="button">複製邀請連結</button><button id="coop-leave" type="button">離開房間</button></div></div><p id="coop-message" role="status" aria-live="polite" data-notr></p><p class="coop-privacy">一間房間，兩位旅人。收到連結的人可以加入；房間保留 24 小時。單人探索不需要連線。</p></div></form>`;
  document.body.append(dialog);
  const badge=document.createElement('div');badge.id='coop-badge';badge.hidden=true;badge.innerHTML='<span data-notr></span><button id="coop-wave" type="button">揮揮手</button>';document.body.append(badge);
  const topButton=document.createElement('button');topButton.id='b-coop';topButton.textContent=tr('一起玩');topButton.setAttribute('aria-haspopup','dialog');document.getElementById('topbar').prepend(topButton);
  const startButton=document.createElement('button');startButton.id='start-together';startButton.textContent=tr('邀請一個人，同行');startButton.type='button';document.getElementById('start').after(startButton);
  const OUTFITS={boy:'費爾島毛衣 · 綁帶短靴',girl:'費爾島毛衣 · 格紋百褶裙'};
  const el=id=>document.getElementById(id);let selected='boy',message='',status='solo',snapshot=null,previousFocus=null,preview=null,raf=null;
  const inviteId = value => { try { return new URL(value,location.href).searchParams.get('room') || ''; } catch { return ''; } };
  const originalRoom=new URL(location.href).searchParams.get('room');
  if(originalRoom)el('coop-invite').value=location.href;
  function setMessage(value){message=value;el('coop-message').textContent=tr(value);}
  function render(){
    const active=client.active;
    // Inputs opt out of DOM translation to preserve user names and URLs, so
    // translate only their authored placeholders explicitly.
    el('coop-name').placeholder=tr('旅人');
    el('coop-invite').placeholder=tr('貼上對方的房間連結');
    el('coop-sharing').hidden=!active;el('coop-join-field').hidden=active;
    for(const id of ['coop-create','coop-join'])el(id).hidden=active;
    el('coop-name').disabled=active;dialog.querySelectorAll('[data-style]').forEach(b=>{b.disabled=active;b.setAttribute('aria-pressed',String(b.dataset.style===selected));});
    badge.hidden=!active;
    if(active){
      const url=new URL(location.protocol==='file:'?ONLINE_ORIGIN:location.href);url.searchParams.set('room',client.session.roomId);el('coop-link').value=url.href;
      const peer=snapshot?.players.find(p=>p.id!==client.session.selfId);
      const zones={cabin:'生活艙',roof:'頂樓溫室',planet:'小小星球',space:'艙外',transit:'旅途中'};
      badge.firstElementChild.textContent=status==='reconnecting'?tr('正在重新連線…'):peer?`${peer.name} · ${tr(zones[peer.pose?.zone]||'準備出發')}`:tr('另一個位置，等著你');
      el('coop-wave').disabled=!client.online;
    }
    el('coop-message').textContent=tr(message);
    el('coop-outfit').textContent=tr(OUTFITS[selected]||'');
  }
  function initPreview(){
    if(preview)return;
    if(!globalThis.WebGLRenderingContext&&!globalThis.WebGL2RenderingContext){el('coop-preview').hidden=true;return;}
    try{
      const renderer=new THREE.WebGLRenderer({canvas:el('coop-preview'),alpha:true,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(220,260,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
      const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(28,220/300,.01,20);camera.position.set(0,1.08,4.0);camera.lookAt(0,1.0,0);
      scene.add(new THREE.HemisphereLight(0xfff1dc,0x6b5b4c,2.2));const key=new THREE.DirectionalLight(0xffe6c0,2.7);key.position.set(-2,4,4);scene.add(key);const fill=new THREE.DirectionalLight(0xdbe6ff,1.1);fill.position.set(2.5,1.5,1);scene.add(fill);const rim=new THREE.DirectionalLight(0xfff4e0,1.6);rim.position.set(1,3,-3);scene.add(rim);
      // A soft contact shadow keeps the doll standing on the card.
      const shadowTex=new THREE.CanvasTexture((()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,2,32,32,32);r.addColorStop(0,'rgba(60,40,20,.45)');r.addColorStop(1,'rgba(60,40,20,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return c;})());
      const shadow=new THREE.Mesh(new THREE.PlaneGeometry(.9,.5),new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.002;scene.add(shadow);
      const model=createCoopAvatar(selected);scene.add(model);preview={renderer,scene,camera,model,shadow,shadowTex};
      renderPortraits();
    }catch{el('coop-preview').hidden=true;}
  }
  function renderPortraits(){
    // Head-and-shoulders thumbnails for the two choice cards, rendered once.
    const {renderer,scene}=preview,camera=new THREE.PerspectiveCamera(26,1,.01,10);camera.position.set(.20,1.63,.80);camera.lookAt(0,1.60,0);
    preview.model.visible=false;preview.shadow.visible=false;renderer.setSize(128,128,false);
    for(const kind of ['boy','girl']){
      const doll=createCoopAvatar(kind);scene.add(doll);animateCoopAvatar(doll,{time:0});renderer.render(scene,camera);
      try{const img=dialog.querySelector(`[data-portrait=${kind}]`);if(img)img.src=renderer.domElement.toDataURL('image/png');}catch{}
      scene.remove(doll);disposeCoopAvatar(doll);
    }
    preview.model.visible=true;preview.shadow.visible=true;preview.width=preview.height=0;
  }
  function frame(t){
    if(!dialog.open)return;
    if(preview){
      resizeCoopPreview(preview,el('coop-preview'));
      // Slow turntable and an occasional wave hello.
      const s=t/1000;preview.model.rotation.y=.32+Math.sin(s*.45)*.42;
      animateCoopAvatar(preview.model,{time:s,speed:0,wave:s%8>5.6});preview.renderer.render(preview.scene,preview.camera);
    }
    raf=requestAnimationFrame(frame);
  }
  function open(){
    if(location.protocol==='file:'){location.href=ONLINE_ORIGIN;return;}
    if(dialog.open)return;
    previousFocus=document.activeElement;dialog.showModal();onPanel(true);initPreview();render();raf=requestAnimationFrame(frame);el('coop-name').focus();
  }
  function close(){dialog.close();}
  dialog.addEventListener('close',()=>{cancelAnimationFrame(raf);onPanel(false);previousFocus?.focus();});
  dialog.querySelector('.coop-close').onclick=close;topButton.onclick=open;startButton.onclick=open;
  dialog.querySelectorAll('[data-style]').forEach(button=>button.onclick=()=>{selected=button.dataset.style;if(preview){preview.scene.remove(preview.model);disposeCoopAvatar(preview.model);preview.model=createCoopAvatar(selected);preview.scene.add(preview.model);}render();});
  async function connect(join){
    const roomId=join?inviteId(el('coop-invite').value):null;
    if(join&&!/^[a-zA-Z0-9_-]{12,64}$/.test(roomId)){setMessage('請貼上完整的房間邀請連結。');return;}
    for(const id of ['coop-create','coop-join'])el(id).disabled=true;
    try{await client.connect({roomId,name:el('coop-name').value.trim()||'旅人',style:selected,resume:true});const url=new URL(location.href);url.searchParams.set('room',client.session.roomId);history.replaceState(null,'',url);setMessage('已進入房間。關閉這張卡片，就能繼續漫步。');render();}
    catch(e){setMessage(e.code==='invalid_name'?'名字請使用一到十六個字。':e.status===409?'房間已經有兩位旅人了。':e.status===404||e.status===410?'這個房間已結束，請建立新的邀請。':'暫時無法連線，請稍後再試。');}
    finally{for(const id of ['coop-create','coop-join'])el(id).disabled=false;}
  }
  el('coop-create').onclick=()=>connect(false);el('coop-join').onclick=()=>connect(true);
  el('coop-copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('coop-link').value);setMessage('邀請已複製，把它傳給想一起玩的那個人。');}catch{el('coop-link').select();setMessage('請複製上方已選取的邀請連結。');}};
  el('coop-leave').onclick=async()=>{await client.leave();const u=new URL(location.href);u.searchParams.delete('room');history.replaceState(null,'',u);snapshot=null;setMessage('已回到單人探索。');render();};
  el('coop-wave').onclick=()=>onWave();
  const unsubscribe=onLanguageChange(render);
  initLang();
  if(originalRoom)queueMicrotask(open);
  return {
    open,
    update(data){snapshot=data;const self=data?.players.find(p=>p.id===client.session?.selfId);if(self)selected=self.style;render();},
    status(kind){
      const previous=status;status=kind;
      if(kind==='connecting')setMessage('正在準備同行的房間…');
      if(kind==='reconnecting')setMessage('連線中斷，正在找回彼此。共用物品會在恢復連線後才能操作。');
      if(kind==='connected'&&previous==='reconnecting')setMessage('已重新連線，可以繼續一起探索。');
      if(kind==='expired')setMessage('這個房間已結束，可以重新建立邀請。');
      // The modal, not network status, owns the movement lock.
      render();
    },
    dispose(){unsubscribe();cancelAnimationFrame(raf);if(dialog.open)close();if(preview){disposeCoopAvatar(preview.model);preview.shadow.geometry.dispose();preview.shadow.material.dispose();preview.shadowTex.dispose();preview.renderer.dispose();}dialog.remove();badge.remove();topButton.remove();startButton.remove();style.remove();},
  };
}
