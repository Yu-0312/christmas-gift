import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createPlush } from './plush.js';
import { createLegacyPlush } from './legacy-plush.js';
import { createClassicToy } from './classic-toys.js';
import { loadModelAsset } from './model-assets.js';
import { clone as cloneModel } from 'three/addons/utils/SkeletonUtils.js';
import { initLang, tr, setLang, i18n, onLanguageChange } from './i18n.js';

initLang();

const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=.95;
document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene(); scene.background=new THREE.Color('#eeebe6');
scene.environment=new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.04).texture;
scene.environmentIntensity=.25;
const camera=new THREE.PerspectiveCamera(30,innerWidth/innerHeight,.005,100);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.maxPolarAngle=Math.PI*.48;
scene.add(new THREE.HemisphereLight(0xffffff,0xb0a291,1.0));
const key=new THREE.DirectionalLight(0xfff7eb,2.3);key.position.set(-2,3,4);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-2;key.shadow.camera.right=2;key.shadow.camera.top=3;key.shadow.camera.bottom=-1;key.shadow.normalBias=.002;key.shadow.bias=-.0001;key.shadow.radius=4;scene.add(key);
const fill=new THREE.DirectionalLight(0xf0f4ff,.65);fill.position.set(3,1,1);scene.add(fill);
const rim=new THREE.DirectionalLight(0xffffff,1.8);rim.position.set(0,3,-3);scene.add(rim);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:'#eeebe6',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.001;floor.receiveShadow=true;scene.add(floor);
const names={snowman:['紅圍巾雪人','第一版禮物 · 黑炭鈕扣 · 針織圍巾與高帽'],reindeer:['金鈴小馴鹿','第一版禮物 · 發光紅鼻 · 鹿角與金色項圈'],jumperbear:['綠毛衣小熊','第一版禮物 · 奶油白小熊 · 綠色針織毛衣'],robot:['暖光小機器人','第一版禮物 · 圓角機身 · 琥珀眼燈與天線'],ginger:['薑餅小人','第一版禮物 · 糖霜花邊 · 三顆糖果鈕扣'],boy:['露台上的他','柔和微笑 · 雕塑髮束 · 奶油針織衫與熱可可'],bunny:['米菲兔','圓潤耳朵 · 黑色刺繡五官 · 經典橘色洋裝'],bear:['輕鬆熊','圓圓臉頰 · 奶油色口鼻 · 軟胖小肚子'],owl:['依依的雪鴞','圓潤白臉 · 灰色冠羽斑 · 短短小翅膀'],prince:['小王子','金色毛氈髮束 · 綠色布衣 · 柔軟黃圍巾'],fox:['狐狸','圓潤臉頰 · 奶油色胸口 · 蓬鬆白尾尖'],friends:['聖誕小夥伴','給依依的三位小小守護者'],teddy:['原作圍巾泰迪熊','雕塑布面 · 杯形耳朵 · 刺繡鼻子與針織圍巾'],lop:['原作蝴蝶結垂耳兔','垂耳內襯 · 腮紅漸層 · 緞面蝴蝶結'],plushowl:['原作毛絨雪鴞','圓滾身形 · 玻璃眼珠 · 刺繡羽斑'],story:['星球小夥伴','把星星、玫瑰，和溫柔的陪伴送給妳']};
let current=null,box=null,kind='bunny',view='front',selection=0; const cache=new Map();
const embeddedAssets=typeof __GIFT_ASSETS__==='undefined'?null:__GIFT_ASSETS__;
const manifestPromise=embeddedAssets?Promise.resolve(embeddedAssets.manifest):fetch('./assets.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
const giftIndex={snowman:1,reindeer:2,jumperbear:3,robot:4,ginger:5};
async function classicModel(k){
 const manifest=await manifestPromise,entry=manifest.models?.[giftIndex[k]];
 if(entry)try{return await loadModelAsset(entry);}catch(error){console.warn(`Model studio: ${k} keeps its local toy.`,error.message);}
 return createClassicToy(k==='jumperbear'?'bear':k,{},{});
}
const returnLink=document.getElementById('back-to-gift');
function updateReturnLink(){
 const url=new URL(returnLink.getAttribute('href'),document.baseURI);
 url.hash=i18n.lang==='zh-TW'?'tw':'cn';
 returnLink.href=url.href;
}
function refreshStudioText(){
 document.getElementById('name').textContent=tr(names[kind][0]);
 document.getElementById('detail').textContent=tr(names[kind][1]);
 document.getElementById('model-options').setAttribute('aria-label',tr('選擇角色'));
 document.getElementById('language-options').setAttribute('aria-label',tr('選擇語言'));
 document.getElementById('views').setAttribute('aria-label',tr('檢視角度'));
 renderer.domElement.setAttribute('aria-label',tr('角色預覽，拖曳旋轉，滾輪拉近'));
 document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===i18n.lang)));
 updateReturnLink();
}
onLanguageChange(refreshStudioText);
document.querySelectorAll('[data-lang]').forEach(b=>b.addEventListener('click',()=>setLang(b.dataset.lang)));
returnLink.addEventListener('click',updateReturnLink);
refreshStudioText();
async function getModel(k){
 if(cache.has(k))return cache.get(k);
 let m;
 if(k==='boy'){
  const {buildBoy}=await import('./boy.js');m=buildBoy().root;
 }else if(k==='friends'){
  m=new THREE.Group();for(const [i,p] of ['bunny','bear','owl'].entries()){const o=cloneModel(await getModel(p));o.position.x+=(i-1)*.56;m.add(o);}
 }else if(k==='story'){
  const chars=await import('./story-characters.js');m=new THREE.Group();
  const prince=chars.createPrince(),fox=chars.createFox();prince.position.x=-.30;fox.position.set(.48,0,.08);fox.rotation.y=-.12;m.add(prince,fox);
 }else if(k==='prince'||k==='fox'){
  const chars=await import('./story-characters.js');m=k==='prince'?chars.createPrince():chars.createFox();
 }else if(['snowman','reindeer','jumperbear','robot','ginger'].includes(k)){
  m=await classicModel(k);
 }else if(k==='teddy'||k==='lop'||k==='plushowl'){
  const [kindName,variant]={teddy:['bear',{fur:0x8a5a36,light:0xd9b48a,acc:'scarf',accCol:0x9c2420}],lop:['bunny',{fur:0xf4efe8,inner:0xf3b8bf,acc:'bow',accCol:0xd9566e}],plushowl:['owl',{}]}[k];
  m=createLegacyPlush(kindName,{},variant);
 }else m=createPlush(k,{},{});
 cache.set(k,m);return m;
}
function aim(){
 if(!box)return;
 const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 if(innerWidth<700)center.y+=size.y*.08;
 const fit=Math.max(size.y,size.x/camera.aspect)*.5/Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*1.45;
 const distance=fit+size.z*.7;
 camera.near=Math.max(.01,distance/80);camera.far=distance*12;camera.updateProjectionMatrix();
 const angle={front:0,three:Math.PI*.21,side:Math.PI*.5,back:Math.PI}[view];
 controls.target.set(center.x,center.y,center.z);camera.position.set(center.x+Math.sin(angle)*distance,center.y+distance*.055,center.z+Math.cos(angle)*distance);controls.minDistance=distance*.25;controls.maxDistance=distance*3;controls.update();
}
async function select(k){
 const ticket=++selection;document.getElementById('loading').hidden=false;
 const model=await getModel(k);if(ticket!==selection)return;if(current)scene.remove(current);current=model;scene.add(current);kind=k;
 box=new THREE.Box3().setFromObject(current);current.position.y-=box.min.y;box.setFromObject(current);
 refreshStudioText();
 document.querySelectorAll('[data-model]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.model===k)));
 document.getElementById('loading').hidden=true;aim();
}
document.querySelectorAll('[data-model]').forEach(b=>b.addEventListener('click',()=>select(b.dataset.model)));
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{view=b.dataset.view;document.querySelectorAll('[data-view]').forEach(c=>c.setAttribute('aria-pressed',String(c===b)));aim();}));
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);if(box)aim();});
const frame=()=>{controls.update();renderer.render(scene,camera);};
const resumeRendering=()=>renderer.setAnimationLoop(document.hidden?null:frame);
document.addEventListener('visibilitychange',resumeRendering);
resumeRendering();
select(kind);
