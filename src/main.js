import * as THREE from 'three';
import { SparkRenderer } from '@sparkjsdev/spark';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

import { interactives, state, clamp, easeInOut, lerp, makeInteractive } from './util.js';
import { buildSky, buildEarth, buildEarthReal, buildMoon, SUN_DIR } from './sky.js';
import { buildCabin, animated, lights, ROOM, WIN } from './cabin.js';
import { buildTree, reattachBells, bells } from './tree.js';
import { buildBed } from './bed.js';
import { createFX } from './fx.js';
import { buildGifts, gifts, openGift, resetGifts, updateGifts, setToyPointMode } from './gifts.js';
import { buildShip, SHIP, DOME } from './ship.js';
import { buildRoof, ROOF } from './roof.js';
import { TREE_PHOTOS } from './tree-photo-data.js';
import { createTreeMemoryUI } from './tree-memory-ui.js';
import { FIREWORKS_SEATS } from './roof-layout.js';
import { isOutsideGreenhouse } from './roof-viewing.js';
import { createForeverMoment } from './forever.js';
import { createFinaleMusic } from './finale-music.js';
import { createMusicBoxPlayer } from './music-box-player.js';
import { createSpaceFireworks } from './fireworks.js';
import { createRooftopShow, createRooftopShowClock } from './rooftop-show.js';
import { buildRosePlanet, ROSE } from './roseplanet.js';
import { Player } from './player.js';
import { unlockAudio, setMuted, audio, getAudioContext, getFinaleMusicOutput, acquireFinaleAudioFocus, getMusicBoxOutput, onFinaleAudioFocus, sfxWhoosh, sfxWire, sfxPop, sfxChimeArp, sfxSoft, sfxBalloonPop, sfxHiss, sfxStep } from './audio.js';
import { PlanetWalker } from './planet-walk.js';
import { tr, setLang, initLang, i18n, onLanguageChange } from './i18n.js';
import { createQuestState, reduceQuest, questPage, questTargetLabel, questFeedback } from './quest.js';
import { installCoop } from './coop.js';

// The downloadable edition embeds these resources, so file:// needs no server.
const embeddedAssets = typeof __GIFT_ASSETS__ === 'undefined' ? null : __GIFT_ASSETS__;
const assetURL = (path) => embeddedAssets?.[path] || path;

initLang();
document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { setLang(b.dataset.lang); b.blur(); }));
function renderLanguageControls() {
  document.querySelectorAll('[data-lang]').forEach((button) => {
    const selected = button.dataset.lang === i18n.lang;
    button.classList.toggle('on', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}
renderLanguageControls();
onLanguageChange(renderLanguageControls);

const stage = document.getElementById('stage');
const canvas = document.getElementById('c');
const loadBar = document.getElementById('loadbar');
let loadMessage = '加载中…';
const renderLoadMessage = () => { document.getElementById('loadmsg').textContent = tr(loadMessage); };
const setLoad = (p, msg) => { loadBar.style.width = `${Math.round(p * 100)}%`; if (msg) { loadMessage = msg; renderLoadMessage(); } };
onLanguageChange(renderLoadMessage);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const app = { state };
window.__app = app;

async function init() {
  setLoad(0.05, '启动渲染器…');
  await nextFrame();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  app.renderer = renderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050302);
  app.scene = scene;
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 9000);
  camera.rotation.order = 'YXZ';
  app.camera = camera;

  // Spark gaussian splat renderer (WebGL2) — desktop LoD budget 140k
  const spark = new SparkRenderer({ renderer, lodSplatCount: 140000 });
  scene.add(spark);
  app.spark = spark;

  // warm reflection environment (makes copper read as metal, keeps the low-key mood)
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0a0604);
  const envBox = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x1a0f08, side: THREE.BackSide }));
  envScene.add(envBox);
  for (const [x, y, z, c, s] of [[0, 4.6, 0, 0xffb06a, [6, 0.2, 1]], [4.8, 1.2, -2, 0xffa050, [0.2, 1.5, 1.5]], [-4.8, 1.5, 2, 0xff9a50, [0.2, 1, 1]], [0, 2.4, -4.9, 0x4a6a8a, [2.5, 1.2, 0.2]]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3) }));
    m.position.set(x, y, z); envScene.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.55;

  setLoad(0.15, '生成深空背景…'); await nextFrame();
  const sky = buildSky(scene);
  let earth;
  try {
    setLoad(0.18, '载入地球卫星影像…');
    const tl = new THREE.TextureLoader();
    const load = (u) => new Promise((res, rej) => tl.load(assetURL(u), res, undefined, rej));
    const [day, night, brc] = await Promise.all(['textures/earth/earth_day_4096.jpg', 'textures/earth/earth_night_4096.jpg', 'textures/earth/earth_bump_roughness_clouds_4096.jpg'].map(load));
    earth = buildEarthReal(scene, { day, night, brc });
  } catch (e) {
    earth = buildEarth(scene, renderer); // procedural fallback
  }
  // earth centred in the panoramic window, sun off-screen oblique
  earth.position.set(0, 50, -480);
  const moon = buildMoon(scene);
  moon.scale.setScalar(1.6);

  setLoad(0.3, '搭建复古未来生活舱…'); await nextFrame();
  const fx = createFX(scene);
  app.fx = fx;
  fx.toggleZeroGRaw = fx.toggleZeroG;
  const cabin = buildCabin(scene, fx);
  setLoad(0.45, '装饰圣诞树…'); await nextFrame();
  const tree = buildTree(cabin, fx);
  const bed = buildBed(cabin, fx);
  app.reattachBells = () => reattachBells(fx);

  setLoad(0.6, '建造阿尔忒弥斯号外壳…'); await nextFrame();
  const ship = buildShip(scene);
  const roof = buildRoof(scene, fx, {
    photos: TREE_PHOTOS, resolveAsset: assetURL,
    onPhoto: index => app.openTreeMemory?.(index),
  });
  app.roof = roof;
  const rosePlanet = buildRosePlanet(scene);
  app.rosePlanet = rosePlanet;

  setLoad(0.72, '包装盲盒礼物…'); await nextFrame();
  let manifest = {};
  if (embeddedAssets) manifest = embeddedAssets.manifest;
  else try { const r = await fetch('./assets.json', { cache: 'no-store' }); if (r.ok) manifest = await r.json(); } catch (e) { manifest = {}; }
  buildGifts(scene, fx, manifest);
  const musicBoxPlayer = createMusicBoxPlayer({ tracks: manifest.musicBox?.tracks, volume: manifest.musicBox?.volume,
    getContext: getAudioContext, getOutput: getMusicBoxOutput });
  cabin.userData.recordPlayer.bind(musicBoxPlayer);
  onFinaleAudioFocus(focused => musicBoxPlayer.setSuppressed(focused));

  // balloons
  const balloons = buildBalloons(scene, fx);

  const reflector = null; // (floor mirror removed: its staggered refresh made the floor look like it was trembling)
  let frameNo = 0;

  // exterior lighting (faded in only outside the cabin)
  const extKey = new THREE.DirectionalLight(0xfff0dc, 0); extKey.position.set(-30, 50, -60); scene.add(extKey);
  const extRim = new THREE.DirectionalLight(0xbfd8ff, 0); extRim.position.copy(SUN_DIR).multiplyScalar(80); scene.add(extRim);
  const extAmb = new THREE.HemisphereLight(0xffe0c0, 0x201410, 0); scene.add(extAmb);

  // post: 2x MSAA render target + gentle bloom + output
  const size = new THREE.Vector2();
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 2 });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.32, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  app.composer = composer; app.bloom = bloom;

  // player
  const player = new Player(camera, canvas);
  const walker = new PlanetWalker({ camera, canvas, navigation: rosePlanet.navigation, isActive: () => app.atRose && !app.transition && !app.dialogueOpen && !app.coopPanelOpen && !app.treeMemoryOpen, onStep: () => sfxStep(.45) });
  app.player = player;
  player.setLook(0, -0.04);

  // Photo viewing is personal: it never moves or pauses the other traveller.
  const treeCenter = roof.memoryTree.group.position;
  const nearMemoryTree = () => app.started && player.level === 1 && !state.outside && !app.atRose
    && !app.transition && !app.levelBusy && !app.seated && !app.dialogueOpen && !app.coopPanelOpen
    && !isOutsideGreenhouse(camera.position, DOME)
    && Math.hypot(player.pos.x - treeCenter.x, player.pos.z - treeCenter.z) <= 3.8;
  const memoryUI = createTreeMemoryUI({
    photos: TREE_PHOTOS, resolveAsset: assetURL, canOpen: nearMemoryTree,
    onToggle: () => { if (nearMemoryTree()) roof.memoryTree.toggle(); },
    onOpenChange(open) {
      app.treeMemoryOpen = open;
      player.keys.clear(); player.vel.set(0, 0, 0);
      player.enabled = !open && !app.dialogueOpen && !app.coopPanelOpen;
      if (open && player.locked) document.exitPointerLock?.();
    },
  });
  app.openTreeMemory = index => memoryUI.open(index);
  app.closeTreeMemory = () => memoryUI.close();

  // -------- moon placement: behind the ship from the 3/4 hero camera --------
  const HERO = { target: SHIP.center.clone() };
  { const th = -2.62, ph = 0.2, r = 68; HERO.pos = new THREE.Vector3(HERO.target.x + Math.sin(th) * Math.cos(ph) * r, HERO.target.y + Math.sin(ph) * r, HERO.target.z + Math.cos(th) * Math.cos(ph) * r); }
  const heroDir = HERO.target.clone().sub(HERO.pos).normalize();
  moon.position.copy(HERO.target).addScaledVector(heroDir, 620).add(new THREE.Vector3(-150, 120, 140));
  app.HERO = HERO;

  // ---------------- resize / aspect modes ----------------
  app.aspectMode = null; // null | '9:16' | '16:9'
  function resize() {
    const W = window.innerWidth, H = window.innerHeight;
    let w = W, h = H;
    if (app.aspectMode === '9:16') { h = H; w = Math.round(H * 9 / 16); if (w > W) { w = W; h = Math.round(W * 16 / 9); } }
    else if (app.aspectMode === '16:9') { w = W; h = Math.round(W * 9 / 16); if (h > H) { h = H; w = Math.round(H * 16 / 9); } }
    stage.style.width = `${w}px`; stage.style.height = `${h}px`;
    renderer.setSize(w, h, false);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    composer.setSize(w, h);
    bloom.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const viewingSeat = app.seated && roof.seats.find(seat => seat.id === app.seatId);
    if (viewingSeat) app.placeShowFor?.(viewingSeat);
  }
  app.resize = resize;
  window.addEventListener('resize', resize); resize();

  // ---------------- interaction ----------------
  const ray = new THREE.Raycaster(); ray.far = 12;
  const hintEl = document.getElementById('hint');
  let hover = null, hoverHit = null;
  function pickAt(ndc) {
    // Three.js defaults to a one-metre line tolerance: a balloon string can
    // otherwise capture clicks on a clearly visible gift far below it.
    ray.params.Line.threshold = .018;
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(interactives.filter((o) => isShown(o)), true);
    let best = null;
    for (const h of hits) {
      if (!isShown(h.object)) continue;
      let o = h.object;
      while (o && !o.userData.interact) o = o.parent;
      if (!o || !o.userData.interact) continue;
      const ia = o.userData.interact;
      if (!ia.floor && h.distance > (ia.reach ?? 2.3)) continue;
      if (!best) { if (ia.floor) return null; best = { obj: o, hit: h, pr: ia.priority ?? 1 }; continue; }
      // a closed gift (or other higher-priority target) behind an opened toy / the tree's soft hit volume still wins,
      // so toys that popped out of the front boxes never block the boxes behind them
      if (ia.floor) break;
      // Keep distant gift guidance reachable through a held/opened plush.
      if (h.distance - best.hit.distance > (best.pr === 0 ? 6.0 : 0.9)) break;
      if ((ia.priority ?? 1) > best.pr) best = { obj: o, hit: h, pr: ia.priority ?? 1 };
    }
    return best;
  }
  // Invisible materials keep hit proxies out of the picture; object/ancestor
  // visibility still controls whether an interaction exists in the scene.
  function isShown(o) { let p = o; while (p) { if (!p.visible) return false; p = p.parent; } return true; }
  app.pickAt = pickAt;
  const center = new THREE.Vector2(0, 0);
  const roofRay = new THREE.Raycaster(); roofRay.far = 2000;
  const winGlass = scene.getObjectByName('window-glass');
  function pickSpace(ndc) {
    roofRay.setFromCamera(ndc, camera);
    roofRay.far = app.atRose ? rosePlanet.scale * 2.4 : 2000;
    const list = (app.atRose ? [rosePlanet.ground, ...rosePlanet.occluders, ...Object.values(rosePlanet.questTargets), rosePlanet.prince, rosePlanet.returnBeacon] : [...ship.roofTargets, winGlass, rosePlanet.ground]).filter((o) => o && isShown(o));
    const hits = roofRay.intersectObjects(list, true).filter((h) => isShown(h.object));
    if (!hits.length) return null;
    const o = hits[0].object;
    let target = o;
    while (target && !target.userData.questKey) target = target.parent;
    if (target?.userData.questKey) return app.atRose && inPlanetReach(target.userData.questKey) ? `quest:${target.userData.questKey}` : null;
    if (o === rosePlanet.ground) return app.atRose ? null : 'planet';
    if (o === winGlass) return 'window';
    return app.atRose ? null : 'roof';
  }
  const SPACE_LABEL = { roof: '點擊 · 降落到頂樓溫室', window: '點擊 · 穿過舷窗回到生活艙', planet: '點擊 · 前往那顆小小的星球' };
  function doClick(ndc) {
    if (app.dialogueOpen || app.coopPanelOpen || app.treeMemoryOpen) return;
    if (app.seated) { app.standUp(); return; }
    if (state.outside && !app.transition) {
      const k = pickSpace(ndc);
      if (k === 'roof') app.flyToRoof();
      else if (k === 'window') app.toggleOutside();
      else if (k === 'planet') app.flyToRose();
      else if (k?.startsWith('quest:')) app.interactQuest(k.slice(6));
      return;
    }
    if (state.outside || app.transition) return;
    const r = pickAt(ndc);
    if (r) r.obj.userData.interact.onClick?.(r.hit);
  }
  canvas.addEventListener('click', (e) => {
    if (walker.consumeDrag() || player.consumeDrag()) return; // it was a look-drag, not a click
    if (!app.started || app.dialogueOpen || app.treeMemoryOpen) return;
    unlockAudio();
    if (player.locked) { if (app.held) { const r0 = pickAt(center); if (!r0 || r0.obj.userData.interact.priority === 0) { app.putDown(); return; } } doClick(center); return; }
    if (e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    // clicking an object interacts; clicking empty space drops straight back into free-roam (mouse-look)
    if (state.outside) { if (app.atRose || orbit.moved < 6) doClick(ndc); return; }
    if (app.seated) { app.standUp(); return; }
    if (app.held) { const r0 = pickAt(ndc); if (!r0 || r0.obj.userData.interact.priority === 0) { app.putDown(); return; } }
    if (pickAt(ndc) || app.transition) doClick(ndc);
  });
  function planetLabel(target) {
    if (target === 'beacon') return 'E · 呼喚飛船';
    if (target === 'prince') return 'E · 和小王子聊聊';
    return 'E · ' + questTargetLabel(questState, target).replace(/ · 點擊/g, ' · ');
  }
  let hoverFrame = 0;
  function updateHover() {
    if (++hoverFrame % 2) return;
    if (app.dialogueOpen || app.treeMemoryOpen) { hintEl.classList.remove('show'); return; }
    if (state.outside && !app.transition && player.mouseIn) {
      const kind = pickSpace(player.mouse);
      if (kind) {
        hintEl.textContent = tr(kind.startsWith('quest:') ? planetLabel(kind.slice(6)) : SPACE_LABEL[kind]); hintEl.classList.add('show');
        const rect = canvas.getBoundingClientRect();
        hintEl.style.left = `${rect.left + (player.mouse.x + 1) / 2 * rect.width}px`;
        hintEl.style.top = `${rect.top + (1 - player.mouse.y) / 2 * rect.height + 26}px`;
        canvas.style.cursor = 'pointer';
      } else { hintEl.classList.remove('show'); canvas.style.cursor = ''; }
      return;
    }
    if (app.seated) { hintEl.textContent = tr('点击或按 WASD · 起身'); hintEl.classList.add('show'); const rect = canvas.getBoundingClientRect(); hintEl.style.left = `${rect.left + rect.width / 2}px`; hintEl.style.top = `${rect.top + rect.height - 70}px`; return; }
    if (state.outside || app.transition || (!player.locked && !player.mouseIn)) { hintEl.classList.remove('show'); return; }
    const r = pickAt(player.locked ? center : player.mouse);
    if (r) {
      const ia = r.obj.userData.interact;
      const label = ia.labelFn ? ia.labelFn(r.hit) : ia.label;
      if (!label) { hintEl.classList.remove('show'); canvas.style.cursor = ''; return; }
      hintEl.textContent = tr(label);
      hintEl.classList.add('show');
      const rect = canvas.getBoundingClientRect();
      const n = player.locked ? center : player.mouse;
      hintEl.style.left = `${rect.left + (n.x + 1) / 2 * rect.width}px`;
      hintEl.style.top = `${rect.top + (1 - n.y) / 2 * rect.height + (player.locked ? 34 : 26)}px`;
      canvas.style.cursor = 'pointer';
    } else { hintEl.classList.remove('show'); canvas.style.cursor = ''; }
  }

  // ---------------- outside / window transition ----------------
  const orbit = { target: HERO.target.clone(), theta: 0, phi: 0, radius: 80, tTheta: 0, tPhi: 0, tRadius: 80, drag: false, moved: 0 };
  function setOrbitFromCamera() {
    const d = camera.position.clone().sub(orbit.target);
    orbit.radius = orbit.tRadius = d.length();
    orbit.theta = orbit.tTheta = Math.atan2(d.x, d.z);
    orbit.phi = orbit.tPhi = Math.asin(clamp(d.y / orbit.radius, -1, 1));
  }
  app.orbit = orbit;
  canvas.addEventListener('mousedown', (e) => { orbit.moved = 0; if (state.outside && !app.atRose && !app.transition) { orbit.drag = true; orbit.lx = e.clientX; orbit.ly = e.clientY; } });
  window.addEventListener('mouseup', () => { orbit.drag = false; });
  window.addEventListener('mousemove', (e) => {
    if (!orbit.drag || !state.outside || app.atRose || app.transition) return;
    orbit.moved = (orbit.moved || 0) + Math.abs(e.clientX - orbit.lx) + Math.abs(e.clientY - orbit.ly);
    orbit.tTheta -= (e.clientX - orbit.lx) * 0.005; orbit.tPhi = clamp(orbit.tPhi + (e.clientY - orbit.ly) * 0.004, -1.3, 1.3);
    orbit.lx = e.clientX; orbit.ly = e.clientY;
  });
  canvas.addEventListener('wheel', (e) => { if (state.outside && !app.atRose) { orbit.tRadius = clamp(orbit.tRadius * (1 + Math.sign(e.deltaY) * 0.08), 18, 400); e.preventDefault(); } }, { passive: false });

  app.transition = null;
  let saved = null;
  function lookQuat(from, to) { const m = new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0)); return new THREE.Quaternion().setFromRotationMatrix(m); }
  app.toggleOutside = (opts = {}) => {
    if (app.transition) return;
    walker.leave(); player.keys.clear(); closeDialogue(); setJournal(false);
    app.atRose = false; app.endRoseEgg?.(true);
    if (app.seated) app.standUp();
    if (app.held) app.putDown();
    unlockAudio();
    if (player.locked) document.exitPointerLock?.();
    const dur = opts.dur || 3.0;
    sfxWhoosh(dur);
    if (!state.outside) {
      saved = { pos: player.pos.clone(), yaw: player.yaw, pitch: player.pitch, eye: player.eye, level: player.level };
      const start = camera.position.clone();
      const endPos = opts.endPos || HERO.pos.clone();
      const endTarget = opts.endTarget || HERO.target.clone();
      const pts = player.level === 1
        ? [start, new THREE.Vector3(DOME.x - 4, DOME.floorY + 2.6, DOME.z - 1.2), new THREE.Vector3(DOME.x - 6, DOME.floorY + 7, DOME.z - 10), new THREE.Vector3(-20, 12, -30), new THREE.Vector3(-34, 11, -40), endPos]
        : [start, new THREE.Vector3(0, WIN.cy - 0.1, -3.0), new THREE.Vector3(0, WIN.cy, -6.5), new THREE.Vector3(-10, 5, -20), new THREE.Vector3(-34, 11, -40), endPos];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const q0 = camera.quaternion.clone();
      app.transition = {
        t: 0, dur, update(u) {
          const e = easeInOut(u);
          camera.position.copy(curve.getPointAt(e));
          // look: first along the flight path out of the window, then swing back to face the ship
          const ahead = curve.getPointAt(Math.min(1, e + 0.02)).clone().add(new THREE.Vector3(0, 0, -0.01));
          const qa = lookQuat(camera.position, e < 0.98 ? ahead : endTarget);
          const qb = lookQuat(camera.position, endTarget);
          const w = clamp((e - 0.35) / 0.5, 0, 1);
          const q = qa.clone().slerp(qb, easeInOut(w));
          camera.quaternion.copy(u < 0.15 ? q0.clone().slerp(q, u / 0.15) : q);
          if (e > 0.24) state.outside = true;
        },
        done() { orbit.target.copy(endTarget); setOrbitFromCamera(); state.outside = true; },
      };
    } else {
      const start = camera.position.clone();
      const back = saved || { pos: new THREE.Vector3(0, 0, -1.6), yaw: 0, pitch: -0.05, eye: 1.66, level: 0 };
      const bf = back.level === 1 ? DOME.floorY : 0;
      const endPos = new THREE.Vector3(back.pos.x, bf + back.eye, back.pos.z);
      const curve = new THREE.CatmullRomCurve3(back.level === 1
        ? [start, new THREE.Vector3(-30, 12, -36), new THREE.Vector3(DOME.x - 6, DOME.floorY + 7, DOME.z - 10), new THREE.Vector3(DOME.x - 4, DOME.floorY + 2.6, DOME.z - 1.2), endPos]
        : [start, new THREE.Vector3(-30, 10, -38), new THREE.Vector3(-8, 4, -16), new THREE.Vector3(0, WIN.cy, -6.5), new THREE.Vector3(0, WIN.cy - 0.1, -3.2), endPos], false, 'centripetal');
      const q0 = camera.quaternion.clone();
      const qEnd = new THREE.Quaternion().setFromEuler(new THREE.Euler(back.pitch, back.yaw, 0, 'YXZ'));
      app.transition = {
        t: 0, dur, update(u) {
          const e = easeInOut(u);
          camera.position.copy(curve.getPointAt(e));
          const winC = back.level === 1 ? new THREE.Vector3(DOME.x, DOME.floorY + 1.4, DOME.z) : new THREE.Vector3(0, WIN.cy, -4.15);
          const qa = lookQuat(camera.position, e < 0.75 ? winC : camera.position.clone().add(new THREE.Vector3(0, 0, 1)));
          const q = u < 0.2 ? q0.clone().slerp(qa, u / 0.2) : e > 0.8 ? qa.clone().slerp(qEnd, (e - 0.8) / 0.2) : qa;
          camera.quaternion.copy(q);
          if (e > 0.72) state.outside = false;
        },
        done() { state.outside = false; player.level = back.level || 0; player.floorY = player.level ? DOME.floorY : 0; player.pos.copy(back.pos); player.setLook(back.yaw, back.pitch); player.eye = back.eye; },
      };
    }
  };

  // ---------------- from open space: click the greenhouse to land on the rooftop deck ----------------
  app.flyToRoof = () => {
    if (app.transition || !state.outside) return;
    walker.leave(); player.keys.clear(); closeDialogue(); setJournal(false);
    app.atRose = false; app.endRoseEgg?.(true);
    sfxWhoosh(3.2);
    const start = camera.position.clone();
    const land = new THREE.Vector3(DOME.x + DOME.len / 2 + 2.6, DOME.floorY + 1.66, DOME.z);
    const look = new THREE.Vector3(DOME.x + 2, DOME.floorY + 1.3, DOME.z);
    const mid = start.clone().lerp(land, 0.5).add(new THREE.Vector3(0, 14, 0));
    const curve = new THREE.CatmullRomCurve3([start, mid, new THREE.Vector3(land.x + 9, land.y + 4, land.z - 6), new THREE.Vector3(land.x + 3, land.y + 0.6, land.z - 1), land], false, 'centripetal');
    const q0 = camera.quaternion.clone();
    app.transition = {
      t: 0, dur: 3.2, update(u) {
        const e = easeInOut(u);
        camera.position.copy(curve.getPointAt(e));
        const q = lookQuat(camera.position, e < 0.6 ? new THREE.Vector3(DOME.x, DOME.floorY + 1.5, DOME.z) : look);
        camera.quaternion.copy(u < 0.2 ? q0.clone().slerp(q, u / 0.2) : q);
      },
      done() {
        state.outside = false;
        player.level = 1; player.floorY = DOME.floorY; player.eye = 1.66;
        player.pos.set(land.x, 0, land.z); player.lookAt(look); player.vel.set(0, 0, 0);
        fx.toast('🌿 降落在顶楼甲板 · 从拱门走进温室');
      },
    };
  };

  // ---------------- the rose planet ----------------
  const roseMsg = document.getElementById('rosemsg');
  const questTitle = document.getElementById('quest-title');
  const questObjective = document.getElementById('quest-objective');
  const questClue = document.getElementById('quest-clue');
  const questItem = document.getElementById('quest-item');
  const questRestartButton = document.getElementById('b-quest-restart');
  const journalButton = document.getElementById('b-journal');
  let questState = createQuestState();
  let questVisualStage = null;
  let dialogueSource = null;
  function setJournal(open) {
    document.body.classList.toggle('journal-open', open);
    journalButton.setAttribute('aria-expanded', String(open));
    document.getElementById('planet-journal').hidden = !open;
    if (open) journalButton.classList.remove('unread');
  }
  function renderDialogue() {
    if (!dialogueSource) return;
    document.getElementById('dialogue-speaker').textContent = tr(dialogueSource.speaker);
    document.getElementById('dialogue-text').textContent = tr(dialogueSource.text);
  }
  function showDialogue(speaker, text) {
    dialogueSource = { speaker, text }; renderDialogue();
    app.dialogueOpen = true; player.keys.clear(); player.enabled = false;
    document.getElementById('dialogue').hidden = false;
    if (player.locked) document.exitPointerLock?.();
    document.getElementById('b-dialogue-close').focus();
  }
  function closeDialogue() {
    app.dialogueOpen = false; dialogueSource = null;
    document.getElementById('dialogue').hidden = true;
    player.enabled = !app.coopPanelOpen && !app.treeMemoryOpen; player.keys.clear();
  }
  function renderQuest() {
    const page = questPage(questState, tr);
    questTitle.textContent = page.title;
    questObjective.textContent = page.objective;
    questClue.textContent = page.clue;
    questItem.textContent = page.item;
    questRestartButton.hidden = !questState.complete;
    document.getElementById('planet-journal').dataset.stage = questState.stage;
    if (questVisualStage !== questState.stage) {
      rosePlanet.setQuestVisual?.(questState.stage);
      if (questVisualStage !== null && !document.body.classList.contains('journal-open')) journalButton.classList.add('unread');
      questVisualStage = questState.stage;
    }
  }
  app.getQuestState = () => ({ ...questState });
  app.applyCoopQuest = next => {
    if(next.stage===questState.stage)return;
    const finishedNow=next.complete&&questState.stage==='water-rose';
    const reset=next.stage==='meet-fox';questState={...next};
    if(reset){app.endRoseEgg?.(true);rosePlanet.resetQuest?.();}
    renderQuest();
    // In a shared room the partner on the island sees the reveal as well.
    if(finishedNow&&app.atRose&&!app.transition)app.roseEgg();
  };
  app.coopQuestFeedback = target => showDialogue(target==='fox'?'狐狸':'旅途中的發現',questFeedback(questState,target));
  app.finishCoopQuest = (target,before) => {
    if(!app.atRose||app.transition)return;
    sfxChimeArp(659,.04);
    if(questState.complete&&target==='rose'&&inPlanetReach('rose'))app.roseEgg();
    else if(target==='fox'&&before==='meet-fox')showDialogue('狐狸',questPage(questState).clue);
    else fx.toast(target==='can'?'把水壺抱穩，沿著小徑繼續走吧。':'手記留下了一段一起探索的時光。');
  };
  app.resetQuest = () => {
    if (app.transition || !app.atRose || !questState.complete) return false;
    if(app.coop?.active){app.coop.resetQuest();return true;}
    questState = reduceQuest(questState, { type: 'reset' });
    rosePlanet.resetQuest?.(); rosePlanet.setOpen?.(false);
    app.endRoseEgg?.(true);
    renderQuest(); sfxSoft(); setJournal(false);
    fx.toast('新的旅程，從妳腳下繼續。');
    return true;
  };
  const reachPoint = new THREE.Vector3();
  function inPlanetReach(target) {
    const object = target === 'beacon' ? rosePlanet.returnBeacon : target === 'prince' ? rosePlanet.prince : rosePlanet.questTargets[target];
    if (!object || !isShown(object)) return false;
    object.getWorldPosition(reachPoint);
    return walker.canReach(reachPoint, target === 'spring' ? 1.45 : 1.2);
  }
  app.interactQuest = (target) => {
    if (!app.atRose || app.transition || app.dialogueOpen || !inPlanetReach(target)) return false;
    if (target === 'beacon') { app.toggleOutside(); return true; }
    if (target === 'prince') {
      showDialogue('小王子', questState.complete ? '謝謝妳願意為她停留。今晚的星星，好像比昨天更溫柔了。' : '我喜歡慢慢走，這樣才不會錯過草叢裡的小小聲音。妳也聽見了嗎？');
      return true;
    }
    if(app.coop?.active){app.coop.quest(target);return true;}
    const next = reduceQuest(questState, { type: 'interact', target, inReach: true });
    if (next === questState) {
      if (questState.complete && target === 'rose') app.roseEgg();
      else showDialogue(target === 'fox' ? '狐狸' : '旅途中的發現', questFeedback(questState, target));
      return false;
    }
    questState = next; renderQuest();
    hintEl.textContent = ''; hintEl.classList.remove('show'); canvas.style.cursor = '';
    sfxChimeArp(next.item === 'water-can' ? 784 : 659, .04);
    if (next.complete) app.roseEgg();
    else if (target === 'fox') showDialogue('狐狸', questPage(next).clue);
    else fx.toast(target === 'can' ? '提起水壺，裡面還是空的。手記記下了這個發現。' : '壺裡映著一小片星光。手記記下了這個發現。');
    return true;
  };
  rosePlanet.prince.userData.questKey = 'prince';
  rosePlanet.returnBeacon.userData.questKey = 'beacon';
  renderQuest(); setJournal(false);
  app.atRose = false;
  app.flyToRose = () => {
    if (app.transition || app.levelBusy || app.atRose) return;
    app.endRoseEgg?.(true);
    closeDialogue(); setJournal(false);
    if (!state.outside) {
      app.toggleOutside();
      const finish = app.transition?.done;
      if (finish) app.transition.done = () => { finish(); app.flyToRose(); };
      return;
    }
    if (player.locked) document.exitPointerLock?.();
    player.keys.clear(); orbit.drag = false;
    const pose = walker.getSpawnPose();
    const start = camera.position.clone(), q0 = camera.quaternion.clone();
    const midpoint = start.clone().lerp(pose.position, .5).add(new THREE.Vector3(0, 24, 0));
    const approach = pose.position.clone().addScaledVector(pose.up, 22);
    const curve = new THREE.CatmullRomCurve3([start, midpoint, approach, pose.position], false, 'centripetal');
    sfxWhoosh(4.5);
    app.transition = {
      t: 0, dur: 4.5,
      update(u) {
        const e = easeInOut(u); camera.position.copy(curve.getPointAt(e));
        camera.quaternion.copy(q0).slerp(pose.quaternion, e);
      },
      done() {
        app.atRose = true; walker.enter(); player.keys.clear();
        document.body.classList.add('at-rose'); renderQuest();
        fx.toast('鞋底碰到了柔軟的草。沿著小徑，慢慢走走吧。');
      },
    };
  };
  // The reveal is a moment, not a state: after the words have been written,
  // the message fades, the bell is set back over the rose and the glow ends.
  let roseEggTimers = [];
  const clearRoseEgg = () => { roseEggTimers.forEach(clearTimeout); roseEggTimers = []; };
  app.endRoseEgg = (immediate = false) => {
    clearRoseEgg();
    const close = () => { roseMsg.classList.remove('show', 'out'); roseMsg.setAttribute('aria-hidden', 'true'); rosePlanet.setOpen?.(false); };
    if (immediate) { close(); return; }
    roseMsg.classList.add('out');
    roseEggTimers.push(setTimeout(close, 950));
  };
  app.roseEgg = () => {
    if (!questState.complete || !app.atRose || app.transition) return false;
    clearRoseEgg();
    roseEggTimers.push(setTimeout(() => app.endRoseEgg(), 11000));
    const wasOpen = rosePlanet.isOpen();
    if (rosePlanet.setOpen) rosePlanet.setOpen(true);
    else if (!wasOpen) rosePlanet.toggle();
    if (!wasOpen) {
      sfxChimeArp(659, 0.07); roseEggTimers.push(setTimeout(() => sfxChimeArp(880, 0.05), 380));
      const p = rosePlanet.worldTop().addScaledVector(rosePlanet.upDir, 1.5 * (rosePlanet.scale || 1));
      fx.sparkles(p, 18, 2.2 * (rosePlanet.scale || 1)); fx.hearts(p, 12, { stagger: 1.0 });
    }
    roseMsg.classList.remove('out'); roseMsg.classList.add('show');
    roseMsg.setAttribute('aria-hidden', 'false');
    return true;
  };

  // ---------------- pick a toy up and hold it in your arms ----------------
  app.held = null;
  app.toggleHold = (toy) => {
    if (app.held === toy) { app.putDown(); return; }
    if (app.held) app.putDown();
    app.held = toy; toy.held = true; toy.floater.enabled = false;
    sfxSoft(); sfxChimeArp(1318, 0.03);
    fx.hearts(toy.wrapper.position.clone().add(new THREE.Vector3(0, 0.45, 0)), 4, { mini: true });
    fx.toast('抱起来啦 · 再点一下放下');
  };
  app.putDown = () => {
    const toy = app.held; if (!toy) return;
    app.held = null; toy.held = false;
    const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    const p = new THREE.Vector3(player.pos.x, 0, player.pos.z).addScaledVector(fwd, 0.75);
    p.x = clamp(p.x, ROOM.x0 + 0.4, ROOM.x1 - 0.5); p.z = clamp(p.z, ROOM.z0 + 1.0, ROOM.z1 - 0.5);
    toy.wrapper.position.set(p.x, 0, p.z); toy.wrapper.rotation.set(0, player.yaw, 0); toy.wrapper.scale.setScalar(1);
    toy.floater.base.copy(toy.wrapper.position); toy.floater.baseRot.set(0, player.yaw, 0); toy.floater.acc.set(0, 0, 0);
    toy.floater.enabled = true; toy.inner.position.set(0, 0, 0);
    sfxSoft(); state.shadowDirty = true;
  };
  const holdOffset = new THREE.Vector3();
  const heldFill = new THREE.PointLight(0xfff2df, 0.55, 1.7, 2);
  heldFill.visible = false; scene.add(heldFill);
  function updateHeld(t) {
    const toy = app.held; heldFill.visible = !!toy; if (!toy) return;
    heldFill.position.copy(camera.position); heldFill.position.y -= 0.04;
    const k = Math.min(1, player.vel.length() / 1.6);
    holdOffset.set(0.0, -0.46 + Math.sin(t * 7) * 0.01 * k, -0.72).applyEuler(new THREE.Euler(0, player.yaw, 0, 'YXZ'));
    const target = camera.position.clone().add(holdOffset);
    toy.wrapper.position.lerp(target, 0.35);
    toy.wrapper.rotation.set(0, player.yaw + Math.sin(t * 1.3) * 0.08, Math.sin(t * 0.9) * 0.05);
    toy.wrapper.scale.setScalar(0.82);
    state.shadowDirty = true;
  }

  // ---------------- a shared sky, then a private Christmas letter ----------------
  const foreverEl = document.getElementById('forever');
  const finaleMusic = createFinaleMusic({ clip: manifest.finaleMusic, getContext: getAudioContext, getOutput: getFinaleMusicOutput, acquireFocus: acquireFinaleAudioFocus });
  // The outdoor chairs face clear space beyond the terrace railing.
  const fireworksYaw = 0;
  const foreverMoment = createForeverMoment({
    scene,
    anchor: roof.seat.pos.clone().add(new THREE.Vector3(.12, .24, -1.55)),
    yaw: fireworksYaw,
  });
  const spaceFireworks = createSpaceFireworks({
    scene,
    anchor: roof.seat.pos.clone().add(new THREE.Vector3(0, 26, -80)),
    yaw: fireworksYaw,
  });
  // Each seat watches its own clear patch of sky: Earth and the little planet
  // stay out of frame, and the terrace view clears the deck railing. The show
  // and the greeting are re-anchored in front of whoever sits down.
  const WATCH_VIEWS = {
    terrace: { yaw: -1.08, pitch: .30, elevation: .36, distance: 72 },
  };
  const watchLook = (v, el, d) => new THREE.Vector3(-Math.sin(v.yaw) * Math.cos(el), Math.sin(el), -Math.cos(v.yaw) * Math.cos(el)).multiplyScalar(d);
  app.watchView = seat => {
    const v = WATCH_VIEWS.terrace;
    return { yaw: v.yaw, pitch: v.pitch, greeting: seat.pos.clone().add(watchLook(v, v.pitch, 1.6)) };
  };
  app.placeShowFor = seat => {
    const v = WATCH_VIEWS.terrace;
    // Keep the wide finale in frame when a tablet is turned upright.
    const distance = v.distance * Math.max(1, 1.2 / camera.aspect);
    spaceFireworks.setPlacement?.(seat.pos.clone().add(watchLook(v, v.elevation, distance)), v.yaw, v.elevation);
  };
  const rooftopShow = createRooftopShow({
    fireworks: spaceFireworks,
    soundtrack: finaleMusic,
    finale: {
      show() {
        foreverEl.classList.remove('out'); foreverEl.classList.add('show');
        foreverEl.setAttribute('aria-hidden', 'false');
        foreverMoment.enter();
      },
      hide() {
        foreverEl.classList.remove('show'); foreverEl.classList.add('out');
        foreverEl.setAttribute('aria-hidden', 'true');
        foreverMoment.exit({ immediate: true });
      },
    },
    onFinish() { sfxChimeArp(784, 0.025); },
  });
  const rooftopClock = createRooftopShowClock(rooftopShow);
  app.rooftopShow = rooftopShow; // inspection hook for the visual checks
  app.syncCoopFireworks = (show, serverNow) => rooftopClock.sync(show, serverNow);
  app.clearCoopFireworks = () => { rooftopShow.exit(); rooftopClock.reset(); };
  app.seated = false;
  app.seatId = null;
  app.sitBeside = (requestedSeat) => {
    if (app.seated || app.transition || !app.started || player.level !== 1 || app.atRose || state.outside) return false;
    const seat = roof.seats.find(item => item.id === requestedSeat?.id);
    // Only the outdoor chairs lead into the show. The left one has the solo companion.
    if (!seat || !FIREWORKS_SEATS.some(item => item.id === seat.id) || (!app.coop?.active && seat.id === 'terrace-left')) return false;
    if (Math.hypot(player.pos.x - seat.pos.x, player.pos.z - seat.pos.z) > 2.3) {
      fx.toast('走近椅子，再坐下來看看星空。'); return false;
    }
    if (app.coop?.canSit && !app.coop.canSit(seat.id)) {
      fx.toast('這個位置有人坐了，旁邊還有一張椅子。'); return false;
    }
    void finaleMusic.preload();
    app.seated = true;
    app.seatId = seat.id;
    player.vel.set(0, 0, 0);
    app.seatReturn = { pos: player.pos.clone(), yaw: player.yaw, pitch: player.pitch };
    const view = app.watchView?.(seat) ?? { yaw: fireworksYaw, pitch: .32 }, watchYaw = view.yaw, watchPitch = view.pitch;
    foreverMoment.setAnchor(view.greeting ?? seat.pos.clone().add(new THREE.Vector3(.12, .24, -1.55)), watchYaw);
    app.placeShowFor?.(seat);
    const start = camera.position.clone(), q0 = camera.quaternion.clone();
    const qEnd = new THREE.Quaternion().setFromEuler(new THREE.Euler(watchPitch, watchYaw, 0, 'YXZ'));
    if (roof.terraceBoy) roof.terraceBoy.attention = !app.coop?.active && seat.kind === 'terrace' ? 1 : 0;
    sfxSoft();
    app.transition = {
      kind: 'seat', t: 0, dur: 1.6, update(u) {
        const e = easeInOut(u);
        camera.position.lerpVectors(start, seat.pos, e);
        camera.position.y += Math.sin(e * Math.PI) * 0.08;
        camera.quaternion.copy(q0.clone().slerp(qEnd, e));
      },
      done() {
        player.seat = seat.pos.clone(); player.setLook(watchYaw, watchPitch);
        rooftopClock.advance();
        rooftopShow.watch();
        if (!app.coop?.active) rooftopClock.startLocal();
        else if (app.coop.peerSeated?.() ?? true) app.coop.fireworks();
        else fx.toast('等對方也坐下來，煙火就會一起開始。');
      },
    };
    return true;
  };
  app.standUp = () => {
    if (!app.seated || (app.transition && app.transition.kind !== 'seat')) return;
    const interrupted = app.transition?.kind === 'seat';
    if (interrupted) app.transition = null;
    app.seated = false; app.seatId = null; player.seat = null; if (roof.terraceBoy) roof.terraceBoy.attention = 0;
    app.coop?.cancelFireworks?.();
    rooftopShow.unwatch();
    const back = app.seatReturn;
    if (back) {
      player.pos.copy(back.pos);
      if (interrupted) player.setLook(back.yaw, back.pitch);
    }
    player.update(0.016);
  };
  let roofCoopMode = false;
  app.setCoopMode = (active) => {
    const next = !!active;
    if (next === roofCoopMode) return;
    // A room boundary cancels the old seat intent before changing who belongs
    // on the bench; reconnects within the same room preserve the current seat.
    if (app.seated) app.standUp();
    roofCoopMode = next;
    roof.setCoopMode(next);
    state.shadowDirty = true;
  };

  // ---------------- levels: cabin (0) <-> rooftop greenhouse (1), via the corridor lift ----------------
  const fadeEl = document.getElementById('fade');
  app.goLevel = (lvl) => {
    memoryUI.close();
    if (app.seated) app.standUp();
    if (app.held) app.putDown();
    if (app.levelBusy || state.outside || app.transition || player.level === lvl) return;
    app.levelBusy = true;
    sfxHiss(1.3); sfxSoft();
    fadeEl.classList.add('on');
    setTimeout(() => {
      if (lvl === 1) {
        player.level = 1; player.floorY = DOME.floorY;
        player.pos.set(ROOF.spawn.x, 0, ROOF.spawn.z); player.setLook(ROOF.spawnYaw, -0.05);
      } else {
        player.level = 0; player.floorY = 0;
        player.pos.set(0, 0, 3.25); player.setLook(0, -0.05);
      }
      player.vel.set(0, 0, 0); player.update(0.016);
      state.shadowDirty = true;
      setTimeout(() => { fadeEl.classList.remove('on'); app.levelBusy = false; }, 250);
      fx.toast(lvl === 1 ? '🌿 顶楼 · 深空温室' : '回到生活舱');
    }, 650);
  };

  // ---------------- engineering wireframe mode ----------------
  const wireGold = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf0b070).multiplyScalar(1.15), wireframe: true, transparent: true, opacity: 0.75 });
  const wireIvory = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf5ead6).multiplyScalar(1.05), wireframe: true, transparent: true, opacity: 0.38 });
  const wireBlue = new THREE.MeshBasicMaterial({ color: 0x6cb8ff, wireframe: true, transparent: true, opacity: 0.35 });
  const blackSky = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide });
  app.setWire = (on) => {
    if (on === state.wire) return;
    state.wire = on; sfxWire();
    document.body.classList.toggle('wire', on);
    scene.traverse((o) => {
      if (o.isSprite || o.userData.noWire) { if (on) { o.userData._v = o.visible; o.visible = false; } else if (o.userData._v !== undefined) { o.visible = o.userData._v; delete o.userData._v; } return; }
      if (!(o.isMesh) || o.isSplatMesh || o.constructor.name === 'SplatMesh') return;
      if (on) {
        const m = o.material;
        if (Array.isArray(m) ? false : m && m.visible === false) return;
        o.userData._mat = m;
        if (o.parent && o.parent.name === 'sky') o.material = blackSky;
        else if (o.parent && o.parent.name === 'earth') o.material = wireBlue;
        else if (o.name === 'moon') o.material = wireIvory;
        else {
          let p = o, isProp = false; while (p) { if (p.name === 'tree' || p.name === 'bead' || p.userData.interact) { isProp = true; break; } p = p.parent; }
          o.material = isProp ? wireIvory : wireGold;
        }
      } else if (o.userData._mat) { o.material = o.userData._mat; delete o.userData._mat; }
    });
    scene.background.set(on ? 0x000000 : 0x050302);
    setToyPointMode(on);
    bloom.strength = on ? 0.6 : 0.3;
    state.shadowDirty = true;
    fx.toast(on ? '工程线框 · 高斯点云模式' : '电影渲染模式');
  };

  // ---------------- reset ----------------
  app.resetAll = () => {
    app.giftRevealId = (app.giftRevealId || 0) + 1;
    app.held = null;
    resetGifts(fx); fx.clearBeads(); reattachBells(fx);
    if (state.zeroG) { state.zeroG = false; }
    fx.toast(`🎁 已重置 · ${gifts.length} 个盲盒重新包好啦`);
  };
  // ---------------- keyboard ----------------
  window.addEventListener('keydown', (e) => {
    if (!app.started || app.coopPanelOpen || app.treeMemoryOpen) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    unlockAudio();
    player.keys.add(e.code);
    if (app.seated && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); app.standUp(); return; }
    if (e.repeat) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (app.dialogueOpen) { player.keys.clear(); if (e.code === 'Escape' || e.code === 'KeyE') closeDialogue(); return; }
    switch (e.code) {
      case 'KeyE': e.preventDefault(); doClick(player.locked || !player.mouseIn ? center : player.mouse); break;
      case 'KeyG': if (!state.outside) fx.toggleZeroG(); break;
      case 'KeyF': if (!state.outside) player.toggleLock(); break;
      case 'KeyC': if (!state.outside) player.toggleCrouch(); break;
      case 'KeyN': if (app.atRose) setJournal(!document.body.classList.contains('journal-open')); break;
      case 'Escape': setJournal(false); document.body.classList.remove('showhelp'); document.getElementById('b-help').setAttribute('aria-expanded', 'false'); break;
      default: break;
    }
  });
  window.addEventListener('keyup', (e) => player.keys.delete(e.code));
  window.addEventListener('blur', () => player.keys.clear());

  // ---------------- UI buttons ----------------
  const bind = (id, fn) => document.getElementById(id)?.addEventListener('click', (e) => { unlockAudio(); fn(e); e.currentTarget.blur(); });
  bind('b-zero', () => { if (!state.outside) fx.toggleZeroG(); });
  bind('b-journal', () => setJournal(!document.body.classList.contains('journal-open')));
  bind('b-journal-close', () => setJournal(false));
  bind('b-quest-restart', () => app.resetQuest());
  bind('b-dialogue-close', closeDialogue);
  function renderAudioControl() {
    const button = document.getElementById('b-mute');
    button.textContent = tr(audio.muted ? '聲音：關' : '聲音：開');
    button.title = tr(audio.muted ? '開啟聲音' : '關閉聲音');
    button.setAttribute('aria-label', tr('聲音'));
    button.setAttribute('aria-pressed', String(!audio.muted));
  }
  renderAudioControl();
  bind('b-mute', () => { setMuted(!audio.muted); renderAudioControl(); });
  bind('b-help', () => { const open = document.body.classList.toggle('showhelp'); document.getElementById('b-help').setAttribute('aria-expanded', String(open)); });
  onLanguageChange(() => {
    renderQuest();
    renderDialogue();
    renderAudioControl();
    // Hover text is regenerated from the current hit on the next frame. Clear
    // the old label immediately, including when a camera move pauses picking.
    hintEl.textContent = '';
    hintEl.classList.remove('show');
    canvas.style.cursor = '';
  });
  // In-game controls release focus for walking; modal controls retain it for keyboard navigation.
  document.querySelectorAll('button').forEach((b) => { if (!b.closest('dialog')) b.addEventListener('mouseup', () => b.blur()); });
  installCoop({app,scene,camera,player,walker,rosePlanet,fx});


  // ---------------- warm-up: compile shaders before the first visible frame ----------------
  setLoad(0.86, '预编译着色器…'); await nextFrame();
  camera.position.set(0, 1.66, 2.35);
  player.update(0.016);
  renderer.compile(scene, camera);
  state.shadowDirty = true;

  // ---------------- loop ----------------
  const clock = new THREE.Clock();
  let fpsAcc = 0, fpsN = 0;
  const fpsEl = document.getElementById('fps');
  let outsideBlend = 0;
  function frame() {
    const rawDt = Math.min(clock.getDelta(), 0.05); const dt = app.fixedDt || rawDt;
    state.time += dt; const t = state.time;
    frameNo++;
    // camera control
    if (app.transition) {
      app.transition.t += dt / app.transition.dur;
      const u = Math.min(1, app.transition.t);
      app.transition.update(u);
      if (u >= 1) { const tr = app.transition; app.transition = null; tr.done(); }
    } else if (app.atRose) {
      walker.update(dt, player.keys);
    } else if (state.outside) {
      // free fly: WASD move target, Q/Z up/down, drag orbit, wheel zoom
      const k = player.keys;
      const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const sp = (k.has('ShiftLeft') ? 40 : 16) * dt;
      if (k.has('KeyW') || k.has('ArrowUp')) orbit.target.addScaledVector(fwd, sp);
      if (k.has('KeyS') || k.has('ArrowDown')) orbit.target.addScaledVector(fwd, -sp);
      if (k.has('KeyA') || k.has('ArrowLeft')) orbit.target.addScaledVector(right, -sp);
      if (k.has('KeyD') || k.has('ArrowRight')) orbit.target.addScaledVector(right, sp);
      if (k.has('KeyQ')) orbit.target.y += sp;
      if (k.has('KeyZ')) orbit.target.y -= sp;
      const kk = 1 - Math.exp(-dt * 6);
      orbit.theta += (orbit.tTheta - orbit.theta) * kk; orbit.phi += (orbit.tPhi - orbit.phi) * kk; orbit.radius += (orbit.tRadius - orbit.radius) * kk;
      camera.position.set(
        orbit.target.x + Math.sin(orbit.theta) * Math.cos(orbit.phi) * orbit.radius,
        orbit.target.y + Math.sin(orbit.phi) * orbit.radius,
        orbit.target.z + Math.cos(orbit.theta) * Math.cos(orbit.phi) * orbit.radius);
      camera.lookAt(orbit.target);
    } else {
      player.update(dt);
    }
    memoryUI.update(nearMemoryTree(), roof.memoryTree.expanded);
    // world updates
    for (const a of animated) {
      if (a.every) { a.acc += dt; if (a.acc < a.every) continue; a.acc = 0; }
      a.fn(t, dt);
    }
    rooftopClock.advance();
    rooftopShow.setVisible(app.started && (player.level === 1 || state.outside) && isOutsideGreenhouse(camera.position, DOME) && !app.atRose && !app.transition);
    tree.update(t, dt); bed.update(t, dt); ship.update(t); roof.update(t, dt, camera.position); foreverMoment.update(dt); rosePlanet.update(t, dt); updateHeld(t);
    fx.update(dt, t); updateGifts(dt, t); balloons.update(dt, t);
    app.coop.update(dt,t);
    earth.userData.uniforms.uTime.value = t;
    earth.userData.uniforms.uCloudShift.value = (earth.userData.uniforms.uCloudShift.value + dt * 0.0006) % 1;
    earth.userData.earth.rotation.y += dt * 0.0006; earth.userData.clouds.rotation.y = earth.userData.earth.rotation.y;
    sky.userData.starMat.uniforms.uTime.value = t;
    sky.position.copy(camera.position);
    ship.group.visible = !(state.wire && !state.outside && !app.transition);
    // exterior light blend
    outsideBlend += ((state.outside ? 1 : player.level === 1 ? 0.8 : 0) - outsideBlend) * Math.min(1, dt * 2.5);
    extKey.intensity = 2.4 * outsideBlend; extRim.intensity = 1.4 * outsideBlend; extAmb.intensity = 0.35 * outsideBlend;
    lights.window.intensity = 0.32 * (1 - Math.min(1, outsideBlend) * 0.8);
    // light flicker (very subtle)
    // (steady light: the old per-frame flicker made the floor near the tree look like it was trembling)
    // shadows only when something moved
    if (state.shadowDirty) { renderer.shadowMap.needsUpdate = true; state.shadowDirty = false; }
    updateHover();
    questRestartButton.disabled = !!app.transition;
    document.body.classList.toggle('at-rose', !!app.atRose);
    document.getElementById('b-zero').hidden = state.outside;
    document.body.classList.toggle('outside', state.outside && !app.atRose);
    composer.render(dt);
    // fps
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { fpsEl.textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }
  }
  setLoad(1, '准备就绪');
  const resumeRendering = () => {
    clock.getDelta();
    renderer.setAnimationLoop(document.hidden ? null : frame);
  };
  document.addEventListener('visibilitychange', resumeRendering);
  resumeRendering();
  document.getElementById('loader').classList.add('ready');
  const startBtn = document.getElementById('start');
  startBtn.addEventListener('click', () => {
    unlockAudio(); app.started = true;
    document.getElementById('loader').classList.add('gone');
    startBtn.blur();
    fx.toast('依依，聖誕快樂。這裡的每個小物，都可以走近看看。');
  });
  window.__ready = true;
}

// ---------------- balloons ----------------
function buildBalloons(scene, fx) {
  const list = [];
  const cols = [0xb3262a, 0xd8b26a, 0xefe2c8, 0x2f5a3a, 0xc46a3e];
  const geo = new THREE.SphereGeometry(0.2, 32, 24); geo.scale(1, 1.18, 1);
  const knot = new THREE.ConeGeometry(0.03, 0.05, 10);
  const spots = [[-1.2, 3.3, 1.2], [-0.5, 3.6, 0.3], [0.6, 3.4, 1.6], [-1.9, 3.5, -0.2], [1.2, 3.7, 0.4]];
  spots.forEach((p, i) => {
    const g = new THREE.Group(); g.position.set(...p);
    const mat = new THREE.MeshPhysicalMaterial({ color: cols[i], roughness: 0.25, clearcoat: 0.8, metalness: 0.1, sheen: 0.4 });
    const m = new THREE.Mesh(geo, mat); m.castShadow = false; g.add(m);
    const k = new THREE.Mesh(knot, mat); k.position.y = -0.25; k.rotation.x = Math.PI; g.add(k);
    const strG = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 12 }, (_, j) => new THREE.Vector3(Math.sin(j * 0.8) * 0.02, -0.27 - j * 0.06, 0)));
    g.add(new THREE.Line(strG, new THREE.LineBasicMaterial({ color: 0xd8c8a8 })));
    scene.add(g);
    const b = { g, home: g.position.clone(), vel: new THREE.Vector3(), lastClick: -10, popped: false, ph: Math.random() * 6 };
    list.push(b);
    makeInteractive(g, '点击 · 轻推气球（连点戳破）', (hit) => {
      const now = state.time;
      if (now - b.lastClick < 0.45) { // rapid double tap -> pop
        b.popped = true; g.visible = false;
        fx.stardust(g.position.clone(), [0xffd27a, 0xff8ab0, 0xfff0d0][i % 3], 160, 1.4);
        sfxBalloonPop();
        setTimeout(() => { b.popped = false; g.visible = true; g.position.copy(b.home); b.vel.set(0, 0, 0); }, 8000);
        return;
      }
      b.lastClick = now;
      const dir = g.position.clone().sub(window.__app.camera.position).setY(0.25).normalize();
      b.vel.addScaledVector(dir, 1.3);
      sfxSoft();
    });
  });
  return {
    list,
    update(dt, t) {
      for (const b of list) {
        if (b.popped) continue;
        const p = b.g.position;
        // spring home + bob
        const home = b.home.clone(); home.y += Math.sin(t * 0.8 + b.ph) * 0.06;
        if (state.zeroG) home.y += 0.2;
        b.vel.addScaledVector(home.sub(p), 0.6 * dt);
        b.vel.multiplyScalar(1 - 0.9 * dt);
        p.addScaledVector(b.vel, dt);
        if (p.y > ROOM.H - 0.3) { p.y = ROOM.H - 0.3; b.vel.y *= -0.6; }
        if (p.x < ROOM.x0 + 0.3) { p.x = ROOM.x0 + 0.3; b.vel.x *= -0.6; }
        if (p.x > ROOM.x1 - 0.5) { p.x = ROOM.x1 - 0.5; b.vel.x *= -0.6; }
        if (p.z < ROOM.z0 + 0.3) { p.z = ROOM.z0 + 0.3; b.vel.z *= -0.6; }
        if (p.z > ROOM.z1 - 0.3) { p.z = ROOM.z1 - 0.3; b.vel.z *= -0.6; }
        for (const o of list) { // balloon-balloon bump
          if (o === b || o.popped) continue;
          const d = p.clone().sub(o.g.position); const L = d.length();
          if (L < 0.44 && L > 1e-4) { d.multiplyScalar(1 / L); p.addScaledVector(d, (0.44 - L) / 2); const rv = b.vel.clone().sub(o.vel).dot(d); if (rv < 0) { b.vel.addScaledVector(d, -rv * 0.9); o.vel.addScaledVector(d, rv * 0.9); } }
        }
        b.g.rotation.z = Math.sin(t * 0.7 + b.ph) * 0.08 + b.vel.x * 0.3;
        b.g.rotation.x = b.vel.z * 0.3;
      }
    },
  };
}

init().catch((e) => {
  console.error(e);
  loadMessage = '初始化失败：' + (e && e.message ? e.message : e);
  renderLoadMessage();
});
