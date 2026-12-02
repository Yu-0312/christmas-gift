import * as THREE from 'three';
import { SplatMesh, dyno } from '@sparkjsdev/spark';
import { rnd, rr, srand, rbox, mesh, plaidTexture, makeInteractive, interactives, state, easeOutElastic, easeOutBack, canvasTex, roundedRectShape, roundedRectPath } from './util.js';
import { sfxBurst, sfxSoft } from './audio.js';
import { createPlush } from './plush.js';
import { createLegacyPlush } from './legacy-plush.js';
import { tr, registerTextTexture } from './i18n.js';
import { loadModelAsset } from './model-assets.js';
import { Batcher } from './batch.js';
import { fabricRelief } from './cabin.js';

// The refined six retain their indices. Six original ZIP designs are additional
// gifts, placed in the open cabin areas without changing furniture collision.
export const GIFT_DEFS = [
  { pos: [1.85, -2.65], size: [0.46, 0.38, 0.42], rot: 0.35, plaid: ['#7c1f1d', '#d8b46a', '#f0e2c4'], ribbon: 0xe8cf93, toy: 'owl', name: '聖誕雪鴞', v: { holiday: true } },
  { pos: [2.25, -1.2], size: [0.34, 0.3, 0.34], rot: -0.5, plaid: ['#2f4a37', '#b2342b', '#e9d7b0'], ribbon: 0xb3262a, toy: 'bear', name: '圍巾輕鬆熊', v: { accCol: 0x9c3028 } },
  { pos: [0.72, -2.72], size: [0.38, 0.26, 0.3], rot: 0.9, plaid: ['#c9a24a', '#6e2a1c', '#f5ead2'], ribbon: 0x7a1c1c, toy: 'bunny', name: '經典米菲兔', v: { dress: 0xe8792e } },
  { pos: [0.08, -1.45], size: [0.3, 0.34, 0.3], rot: -0.2, plaid: ['#e9dcc2', '#9c2a22', '#3b5a40'], ribbon: 0xc9a24a, toy: 'owl', name: '依依的雪鴞', v: {} },
  { pos: [-0.65, -2.45], size: [0.4, 0.24, 0.34], rot: 0.15, plaid: ['#5b1f2e', '#d9b26a', '#e9d7b0'], ribbon: 0xe0c27c, toy: 'bear', name: '聖誕輕鬆熊', v: { accCol: 0x456348 } },
  { pos: [1.1, -0.75], size: [0.32, 0.4, 0.32], rot: 1.25, plaid: ['#8a4a26', '#efe0c0', '#2c4a36'], ribbon: 0xa8221f, toy: 'bunny', name: '聖誕米菲兔', v: { dress: 0xb93c32, holiday: true } },
  { pos: [-1.65, -2.1], size: [0.46, 0.38, 0.42], rot: .35, plaid: ['#7c1f1d', '#d8b46a', '#f0e2c4'], ribbon: 0xe8cf93, toy: 'splat', legacy: true, name: '原作星塵雪鴞' },
  { pos: [-1.8, -.6], size: [.34, .30, .34], rot: -.5, plaid: ['#2f4a37', '#b2342b', '#e9d7b0'], ribbon: 0xb3262a, toy: 'bear', legacy: true, name: '原作圍巾泰迪熊', v: { fur: 0x8a5a36, light: 0xd9b48a, acc: 'scarf', accCol: 0x9c2420 } },
  { pos: [-2, 1.2], size: [.38, .26, .30], rot: .9, plaid: ['#c9a24a', '#6e2a1c', '#f5ead2'], ribbon: 0x7a1c1c, toy: 'bunny', legacy: true, name: '原作蝴蝶結垂耳兔', v: { fur: 0xf4efe8, inner: 0xf3b8bf, acc: 'bow', accCol: 0xd9566e } },
  { pos: [-.55, 1], size: [.30, .34, .30], rot: -.2, plaid: ['#e9dcc2', '#9c2a22', '#3b5a40'], ribbon: 0xc9a24a, toy: 'owl', legacy: true, name: '原作毛絨雪鴞', v: {} },
  { pos: [1.25, 1.1], size: [.40, .24, .34], rot: .15, plaid: ['#5b1f2e', '#d9b26a', '#e9d7b0'], ribbon: 0xe0c27c, toy: 'bear', legacy: true, name: '原作蝴蝶結泰迪熊', v: { fur: 0xc8955c, light: 0xf0d6b0, acc: 'bow', accCol: 0x2f5a3a } },
  { pos: [2.45, 2.55], size: [.32, .40, .32], rot: 1.25, plaid: ['#8a4a26', '#efe0c0', '#2c4a36'], ribbon: 0xa8221f, toy: 'bunny', legacy: true, name: '原作圍巾垂耳兔', v: { fur: 0xefe2cc, inner: 0xf0b0a0, acc: 'scarf', accCol: 0xc9a24a } },
];

export const gifts = [];
const T_POP = 0.14; // moment the lid pops and the effects fire

function foldedBowRibbon(points, width) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const positions = [], uvs = [], indices = [], segments = 36;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, p = curve.getPoint(t);
    const across = new THREE.Vector3(.16 * Math.sin(t * Math.PI * 2), .12 * Math.sin(t * Math.PI), 1);
    const tangent = curve.getTangent(t);
    across.addScaledVector(tangent,-across.dot(tangent)).normalize();
    const half = width * (.28 + .22 * Math.sin(t * Math.PI));
    for (const side of [-1, 1]) positions.push(...p.clone().addScaledVector(across, side * half).toArray());
    uvs.push(0, t, 1, t);
    if (i < segments) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// A loose ribbon lies on the lid, rolls over its actual rounded edge, then
// rests against the side. Both raised hems use the same surface points.
function laidRibbonTail(depth, side, top) {
  const rows = 44, pos = [], uv = [], indices = [], edges = [[], []];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    let x, y, z;
    if (t <= .78) {
      const u = t / .78;
      x = side * (.008 + .030 * Math.sin(u * Math.PI / 2));
      y = top + .004 + .011 * (1 - u) ** 4;
      z = side * (.010 + (depth / 2 - .007) * u);
    } else if (t <= .90) {
      const a = (t - .78) / .12 * Math.PI / 2;
      x = side * .038; y = top + .004 - .009 * (1 - Math.cos(a));
      z = side * (depth / 2 + .003 + .009 * Math.sin(a));
    } else {
      x = side * .038; y = top - .005 - .029 * (t - .90) / .10;
      z = side * (depth / 2 + .012);
    }
    for (const [edge, sign] of [-1, 1].entries()) {
      const p = new THREE.Vector3(x + sign * .013, y, z);
      pos.push(...p.toArray()); uv.push((sign + 1) / 2, t);
      edges[edge].push(p);
    }
    if (i < rows) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return { geometry, edges };
}

// A fabric strip follows the lid's rounded profile on its top, sides and
// underside. This replaces the solid square-edged bars used as wrapping.
function wrappedLidRibbon(span,height,acrossWidth,alongZ=false) {
  // Spend segments on the four bends rather than on the straight edges.
  const path = roundedRectPath(span,height,.010).getPoints(6); path.pop();
  const positions=[],uvs=[],indices=[];
  for(let i=0;i<path.length;i++)for(const sign of [-1,1]){
    const p=path[i];
    positions.push(alongZ ? sign*acrossWidth/2 : p.x,p.y,alongZ ? p.x : sign*acrossWidth/2);
    uvs.push((sign+1)/2,i/path.length*2);
  }
  for(let i=0;i<path.length;i++){
    const a=i*2,b=((i+1)%path.length)*2; indices.push(a,a+1,b,a+1,b+1,b);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

function recipientTagTexture() {
  const draw = (c,W,H) => {
    c.fillStyle = '#f2e5c9'; c.fillRect(0,0,W,H);
    c.strokeStyle = '#c5a674'; c.lineWidth = 3; c.strokeRect(9,9,W-18,H-18);
    c.fillStyle = '#7d292b'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '66px "Songti TC", "Noto Serif CJK TC", serif'; c.fillText(tr('給依依'),W*.55,H*.43);
    c.fillStyle = '#7b6952'; c.font = 'italic 20px Georgia, serif'; c.fillText('with love',W*.55,H*.76);
    c.fillStyle = '#89734d'; c.beginPath(); c.arc(24,H/2,6,0,Math.PI*2); c.fill();
  };
  const texture = canvasTex(384,208,draw);
  registerTextTexture(texture,()=>draw(texture.userData.ctx,384,208));
  return texture;
}

export function buildGifts(scene, fx, manifest = {}) {
  srand(9090);
  const recipientTex = recipientTagTexture();
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,226,170,1)'); gr.addColorStop(0.35, 'rgba(255,190,120,0.45)'); gr.addColorStop(1, 'rgba(255,150,90,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  GIFT_DEFS.forEach((d, i) => {
    const g = new THREE.Group();
    g.position.set(d.pos[0], 0, d.pos[1]); g.rotation.y = d.rot;
    const [w, h, dd] = d.size;
    const hb = h * 0.82, th = 0.012;
    const tex = plaidTexture(...d.plaid);
    const boxMat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: fabricRelief(2,2), bumpScale: .00018, roughness: .86 });
    const ribMat = new THREE.MeshPhysicalMaterial({ color: d.ribbon, bumpMap: fabricRelief(1,4), bumpScale: .00012, roughness: .62, metalness: 0, sheen: .42, sheenRoughness: .65, sheenColor: d.ribbon, specularIntensity: .28, side: THREE.DoubleSide });
    const inner = new THREE.Group(); g.add(inner);
    const body = new THREE.Group(); inner.add(body);
    mesh(rbox(w, th, dd, 0.004), boxMat, 0, th / 2, 0, body);
    // four hinged side panels (unfold like petals when opened)
    const panels = [];
    const mkPanel = (px, pz, pw, pd, axis, sign) => {
      const pivot = new THREE.Group(); pivot.position.set(px, 0, pz); body.add(pivot);
      mesh(rbox(pw, hb, pd, 0.004), boxMat, 0, hb / 2, 0, pivot);
      // ribbon strip running up the outside of the panel
      const out = 0.0075;
      if (axis === 'x') mesh(new THREE.BoxGeometry(.039, hb, .004), ribMat, 0, hb / 2, sign * out, pivot);
      else mesh(new THREE.BoxGeometry(.004, hb, .039), ribMat, -sign * out, hb / 2, 0, pivot);
      panels.push({ pivot, axis, sign });
    };
    mkPanel(0, dd / 2 - th / 2, w, th, 'x', 1);
    mkPanel(0, -dd / 2 + th / 2, w, th, 'x', -1);
    mkPanel(w / 2 - th / 2, 0, th, dd - 2 * th, 'z', -1);
    mkPanel(-w / 2 + th / 2, 0, th, dd - 2 * th, 'z', 1);
    // warm glow that spills out of the open box
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    glow.position.y = hb * 0.5; glow.scale.setScalar(0.001); inner.add(glow);
    // lid with ribbon bands and a creased bow
    const lid = new THREE.Group(); lid.position.y = hb; inner.add(lid);
    const lidHeight = Math.min(.052, h * .16), lidTop = lidHeight - .003;
    mesh(rbox(w + .022, lidHeight, dd + .022, .008), boxMat, 0, lidHeight / 2 - .003, 0, lid);
    mesh(wrappedLidRibbon(w+.026,lidHeight+.004,.039),ribMat,0,lidHeight/2-.003,0,lid);
    mesh(wrappedLidRibbon(dd+.026,lidHeight+.004,.039,true),ribMat,0,lidHeight/2-.003,0,lid);
    const span = Math.min(w, dd) * .29;
    const hems = new Batcher();
    for (const s of [-1, 1]) {
      const loop = foldedBowRibbon([[0, 0, 0], [s * span * .38, span * .46, -.006], [s * span * .90, span * .57, 0], [s * span, span * .28, .006], [s * span * .58, span * .08, .010], [0, 0, 0]], .034);
      const l = mesh(loop, ribMat, 0, lidTop + .012, 0, lid); l.name = 'gift-folded-bow';
      const tail = laidRibbonTail(dd, s, lidTop);
      mesh(tail.geometry, ribMat, 0, 0, 0, lid).name = 'gift-laid-ribbon-tail';
      for (const edge of tail.edges) hems.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 44, .00065, 3), ribMat);
    }
    hems.build(lid, 'gift-ribbon-hems');
    const knotGeo = rbox(.037,.025,.032,.008,3), knotPositions = knotGeo.attributes.position;
    for (let j=0;j<knotPositions.count;j++) {
      const waist = .90 + .10 * (knotPositions.getX(j)/.0185)**2;
      knotPositions.setXYZ(j,knotPositions.getX(j),knotPositions.getY(j)*waist,knotPositions.getZ(j)*waist);
    }
    knotGeo.computeVertexNormals();
    mesh(knotGeo,ribMat,0,lidTop+.014,0,lid).name = 'gift-bow-knot';
    // Place the tag at the near corner and align its reading direction with
    // the central approach. A real hole accepts the cord instead of a dark dot.
    const tagMat = new THREE.MeshStandardMaterial({map:recipientTex,roughness:.94,side:THREE.DoubleSide});
    const toward = new THREE.Vector3(-d.pos[0],0,2.35-d.pos[1]).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),-d.rot);
    const tagRoot = new THREE.Group();
    tagRoot.position.set((toward.x < 0 ? -1 : 1)*w*.26,lidTop+.0016,(toward.z < 0 ? -1 : 1)*dd*.28);
    tagRoot.rotation.y = Math.atan2(toward.x,toward.z); lid.add(tagRoot);
    const tagShape = roundedRectShape(.112,.060,.005);
    const hole = new THREE.Path(); hole.absarc(-.049,0,.0022,0,Math.PI*2,true); tagShape.holes.push(hole);
    const tagGeo = new THREE.ShapeGeometry(tagShape,6), tagPositions = tagGeo.attributes.position;
    for(let j=0;j<tagPositions.count;j++)tagGeo.attributes.uv.setXY(j,tagPositions.getX(j)/.112+.5,tagPositions.getY(j)/.060+.5);
    const tag = mesh(tagGeo,tagMat,0,0,0,tagRoot,{cast:false});
    tag.name = 'gift-recipient-tag'; tag.rotation.x = -Math.PI/2;
    tagRoot.updateMatrix();
    const cordEnd = new THREE.Vector3(-.049,.0006,0).applyMatrix4(tagRoot.matrix);
    const cordStart = new THREE.Vector3(.008,lidTop+.016,.012);
    const cordMiddle = cordStart.clone().lerp(cordEnd,.55); cordMiddle.y = lidTop+.005;
    const cord = new THREE.CatmullRomCurve3([cordStart,cordMiddle,cordEnd]);
    mesh(new THREE.TubeGeometry(cord,16,.0007,4),ribMat,0,0,0,lid,{cast:false}).name = 'gift-tag-cord';
    // All these fixed pieces share one material and move with the lid. Keep
    // the two tails separate for contact checks; no moving hinge is merged.
    const lidRibbon = new Batcher();
    for(const child of [...lid.children]) {
      if(!child.isMesh || child.material!==ribMat || child.name==='gift-laid-ribbon-tail')continue;
      child.updateMatrix(); lidRibbon.addM(child.geometry,ribMat,child.matrix,{cast:true,recv:true});
      lid.remove(child); child.geometry.dispose();
    }
    lidRibbon.build(lid,'gift-lid-ribbon-batch');
    // One continuous picking surface covers the wrapping, lid and bow. It
    // follows the floating box without changing its rendered appearance.
    const hitHeight = hb + lidTop + .012 + span * .65 + .04;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w + .06, hitHeight, dd + .06), new THREE.MeshBasicMaterial({ visible: false }));
    hit.name = `gift-interaction-volume-${i}`;
    hit.position.y = hitHeight / 2 - .01;
    inner.add(hit);
    scene.add(g);
    const gift = {
      i, def: d, g, inner, hit, body, lid, panels, glow, mats: [boxMat, ribMat, tagMat], opened: false, fired: false,
      toy: null, openT: -1, emergeT: -1, home: g.position.clone(), homeRot: g.rotation.clone(),
      lidVel: new THREE.Vector3(), lidSpin: new THREE.Vector3(),
    };
    gifts.push(gift);
    makeInteractive(inner, '點擊 · 拆開禮盒', () => {
      if (!giftInReach(gift)) return;
      openGift(gift, fx);
    }, {
      priority: 3,
      // Any box you can see from inside the cabin opens; there is no walking
      // distance to cover first, in solo play or in a shared room.
      reach: 12,
    });
    fx.addFloater(g, { hover: rr(0.9, 1.6) });
    gift.floater = fx.floaters[fx.floaters.length - 1];
  });
  gifts.forEach((gift) => { gift.toy = makeToyWrapper(scene, gift, manifest); });
  return gifts;
}

// Opening has no distance limit: anywhere in the cabin counts as in reach.
export const REACH = Infinity;
export function giftInReach(gift) {
  const p = window.__app?.player; return !!p && p.level === 0 && !!gift;
}
export function nearestGiftInReach() {
  let best = null, bd = 1e9; const p = window.__app?.player; if (!p) return null;
  for (const gf of gifts) { if (gf.opened || !giftInReach(gf)) continue; const d = Math.hypot(p.pos.x - gf.home.x, p.pos.z - gf.home.z); if (d < bd) { bd = d; best = gf; } }
  return best;
}

export function openGift(gift, fx) {
  const coop=window.__app?.coop;
  if(coop?.active&&!coop.applying)return coop.open(gift);
  if (gift.opened) return;
  gift.opened = true; gift.fired = false; gift.fx = fx;
  gift.openT = 0;
  sfxSoft();
  fx.sigil(gift.g.position, 2.4); // golden circle lights up under the box during the anticipation
  const ii = interactives.indexOf(gift.inner); if (ii >= 0) interactives.splice(ii, 1);
}

function fireEffects(gift) {
  const fx = gift.fx;
  const base = new THREE.Vector3(); gift.g.getWorldPosition(base);
  const p = base.clone(); p.y += gift.def.size[1] * 0.75;
  sfxBurst();
  fx.flash(p);
  fx.burst(p);
  fx.ring(base);
  fx.sparkles(p, 12);
  fx.hearts(p, 14 + Math.floor(rnd() * 9), { stagger: 0.35 });
  setTimeout(() => fx.spawnCandy(p, 6 + Math.floor(rnd() * 4)), 120);
  // lid launch
  // lid pops up and away from the viewer (never into the lens)
  const cam = window.__app.camera.position;
  const away = new THREE.Vector3(base.x - cam.x, 0, base.z - cam.z).normalize();
  const a = Math.atan2(away.z, away.x) + rr(-0.6, 0.6);
  gift.lidVel.set(Math.cos(a) * 0.55, 2.3, Math.sin(a) * 0.55);
  gift.lidSpin.set(rr(-5, 5), rr(-3, 3), rr(-5, 5));
  // toy emerges from inside the box
  const t = gift.toy;
  t.wrapper.position.set(gift.g.position.x, gift.g.position.y, gift.g.position.z);
  t.floater.base.set(gift.home.x, 0, gift.home.z);
  t.wrapper.visible = true; gift.emergeT = 0;
  if (t.splatT) t.splatT.value = 0;
}

function setGiftOpacity(gift, o) {
  for (const m of gift.mats) { m.transparent = o < 0.999; m.opacity = o; m.depthWrite = o > 0.5; }
}

export function resetGifts(fx) {
  for (const gift of gifts) {
    gift.opened = false; gift.fired = false; gift.openT = -1; gift.emergeT = -1;
    gift.inner.visible = true; gift.inner.scale.setScalar(1); gift.inner.rotation.set(0, 0, 0);
    gift.lid.position.set(0, gift.def.size[1] * 0.82, 0); gift.lid.rotation.set(0, 0, 0); gift.lid.scale.setScalar(1);
    gift.panels.forEach((p) => p.pivot.rotation.set(0, 0, 0));
    gift.body.scale.setScalar(1); gift.lidVel.set(0, 0, 0);
    gift.glow.material.opacity = 0; gift.glow.scale.setScalar(0.001);
    setGiftOpacity(gift, 1);
    if (!interactives.includes(gift.inner)) interactives.push(gift.inner);
    const ty = gift.toy;
    if (window.__app?.held === ty) window.__app.held = null;
    ty.held = false; ty.floater.enabled = true; ty.floater.base.set(gift.home.x, 0, gift.home.z);
    ty.wrapper.position.set(gift.home.x, 0, gift.home.z); ty.wrapper.rotation.set(0, ty.homeYaw, 0); ty.wrapper.scale.setScalar(1);
    ty.floater.baseRot.set(0, ty.homeYaw, 0); ty.floater.acc.set(0, 0, 0);
    ty.wrapper.visible = false; ty.inner.rotation.set(0, 0, 0); ty.inner.position.set(0, 0, 0);
  }
}

const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
export function updateGifts(dt, t) {
  for (const gift of gifts) {
    if (gift.openT >= 0) {
      gift.openT += dt;
      const u = gift.openT;
      const hb = gift.def.size[1] * 0.82;
      if (u < T_POP) {
        // anticipation: a tiny squash and shiver
        const k = u / T_POP;
        gift.inner.scale.set(1 + 0.05 * k, 1 - 0.08 * k, 1 + 0.05 * k);
        gift.inner.rotation.y = Math.sin(u * 90) * 0.04 * k;
      } else {
        if (!gift.fired) { gift.fired = true; fireEffects(gift); }
        const v = u - T_POP;
        const rebound = v < 0.18 ? 1 + 0.06 * Math.sin((v / 0.18) * Math.PI) : 1;
        gift.inner.scale.set(1, rebound, 1); gift.inner.rotation.y = 0;
        // lid flies up in an arc, tumbling, and fades
        gift.lidVel.y -= 5.2 * dt;
        gift.lid.position.addScaledVector(gift.lidVel, dt);
        gift.lid.rotation.x += gift.lidSpin.x * dt; gift.lid.rotation.y += gift.lidSpin.y * dt; gift.lid.rotation.z += gift.lidSpin.z * dt;
        gift.lid.scale.setScalar(Math.max(0.001, 1 - Math.max(0, v - 0.45) / 0.45));
        // petals unfold (soft overshoot)
        const o = Math.min(1, v / 0.42);
        const ang = easeOutBack(o, 1.4) * 1.92;
        for (const p of gift.panels) {
          if (p.axis === 'x') p.pivot.rotation.x = p.sign * ang; else p.pivot.rotation.z = p.sign * ang;
        }
        // inner glow blooms then fades
        const gl = Math.min(1, v / 0.12) * (1 - Math.min(1, Math.max(0, v - 0.35) / 0.6));
        gift.glow.material.opacity = gl * 0.28; gift.glow.scale.setScalar(0.22 + gl * 0.55 + v * 0.12);
        // unfolded box gently dissolves
        if (v > 0.75) {
          const f = Math.min(1, (v - 0.75) / 0.55);
          setGiftOpacity(gift, 1 - f);
          gift.body.scale.setScalar(1 - f * 0.25);
          if (f >= 1) { gift.inner.visible = false; gift.openT = -1; gift.fx.sparkles(gift.g.position.clone().add(new THREE.Vector3(0, 0.08, 0)), 6, 0.6); }
        }
      }
      state.shadowDirty = true;
    }
    const toy = gift.toy;
    if (gift.emergeT >= 0) {
      gift.emergeT += dt;
      const u = Math.min(1, gift.emergeT / 1.1);
      toy.inner.scale.setScalar(Math.max(0.001, easeOutElastic(u)));
      toy.inner.rotation.y = (1 - easeOutCubic(Math.min(1, gift.emergeT / 0.9))) * -2.2;
      toy.inner.position.y = (1 - easeOutCubic(Math.min(1, gift.emergeT / 0.6))) * -0.08;
      if (toy.splatT) { toy.splatT.value = Math.min(1, gift.emergeT / 1.6); toy.splat.updateVersion(); }
      if (gift.emergeT > 1.7) gift.emergeT = -1;
      state.shadowDirty = true;
    }
    if (toy.wrapper.visible) {
      const b = toy.breath;
      toy.body.rotation.z = toy.tilt + Math.sin(t * 1.3 + b) * (toy.straight ? 0.0 : 0.03);
      toy.body.rotation.x = Math.sin(t * 0.9 + b) * 0.03;
      toy.body.scale.set(1 - Math.sin(t * 2.1 + b) * 0.012, 1 + Math.sin(t * 2.1 + b) * 0.018, 1 - Math.sin(t * 2.1 + b) * 0.012);
      if (toy.head) toy.head.rotation.z = toy.headTilt + Math.sin(t * 1.1 + b) * (toy.straight ? 0.0 : 0.03);
    }
  }
}

// ---------------- toys ----------------
function makeToyWrapper(scene, gift, manifest) {
  const wrapper = new THREE.Group();
  wrapper.position.set(gift.home.x, 0, gift.home.z);
  // face toward room centre/spawn with varied yaw
  const yaw = Math.atan2(0 - gift.home.x, 2.4 - gift.home.z) + rr(-0.45, 0.45);
  wrapper.rotation.y = yaw;
  wrapper.visible = false;
  scene.add(wrapper);
  const inner = new THREE.Group(); wrapper.add(inner); inner.scale.setScalar(0.001);
  const body = new THREE.Group(); inner.add(body);
  const straight = gift.def.toy === 'bunny'; // bunny heads always sit level
  const toy = { wrapper, inner, body, tilt: straight ? 0 : rr(-0.05, 0.05), headTilt: straight ? 0 : (rnd() < 0.5 ? -1 : 1) * rr(0.04, 0.09), breath: rnd() * 6, head: null, points: null, mesh: null, pokeT: -1, straight };
  const fx = window.__app.fx;
  fx.addFloater(wrapper, { hover: rr(0.8, 1.7) });
  toy.floater = fx.floaters[fx.floaters.length - 1];
  const kind = gift.def.toy;
  if (kind === 'splat') {
    buildSplatToy(toy, manifest);
  } else {
    const glb = manifest.models?.[gift.i];
    const built = gift.def.legacy ? createLegacyPlush(kind, toy, gift.def.v || {}) : createPlush(kind, toy, gift.def.v || {});
    body.add(built); toy.mesh = built;
    toy.modelStatus = 'procedural';
    if (glb) toy.modelReady = applyGiftModel(glb, toy, built);
    toy.points = null; // (point-cloud mode was removed with the wireframe mode)

  }
  fitToyHitProxy(toy);
  toy.homeYaw = yaw;
  toy.name = gift.def.name;
  makeInteractive(inner, `點擊 · 抱起${toy.name}`, () => window.__app?.toggleHold(toy), { priority: 0, labelFn: () => (toy.held ? `點擊 · 放下${toy.name}` : `點擊 · 抱起${toy.name}`) });
  return toy;
}

// Hover picking runs every other frame. Ray-testing tens of thousands of plush
// pile fibres there made walking hitch, so each toy is picked through one
// invisible box that follows its body; the detailed meshes opt out of raycasts.
const noRaycast = () => {};
const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
function fitToyHitProxy(toy) {
  const model = toy.mesh; if (!model) return;
  model.traverse(o => { if (o.isMesh || o.isPoints) o.raycast = noRaycast; });
  model.updateMatrixWorld(true);
  const box = new THREE.Box3(), inverse = new THREE.Matrix4().copy(toy.body.matrixWorld).invert(), local = new THREE.Box3();
  model.traverse(o => { if ((o.isMesh || o.isPoints) && o.geometry) { o.geometry.computeBoundingBox?.(); if (o.geometry.boundingBox) { local.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(inverse); box.union(local); } } });
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(1.04), centre = box.getCenter(new THREE.Vector3());
  if (toy.hitProxy) { toy.hitProxy.geometry.dispose(); toy.hitProxy.removeFromParent(); }
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), hitMaterial);
  proxy.name = 'toy-hit-proxy'; proxy.position.copy(centre); proxy.castShadow = proxy.receiveShadow = false;
  toy.body.add(proxy); toy.hitProxy = proxy;
}

export async function applyGiftModel(entry, toy, placeholder) {
  toy.modelStatus = 'loading';
  try {
    // Keep the playable plush until every model byte has parsed and its bounds
    // have been validated. A missing or invalid file never leaves an empty box.
    const root = await loadModelAsset(entry);
    toy.body.remove(placeholder);
    // The plush materials/texture are shared, but each merged geometry belongs to this toy.
    placeholder.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    toy.body.add(root); toy.mesh = root; toy.head = null; fitToyHitProxy(toy);
    toy.modelStatus = 'imported'; toy.modelError = null; state.shadowDirty = true;
    return true;
  } catch (error) {
    toy.modelStatus = 'fallback'; toy.modelError = error.message;
    console.warn(`[models] ${toy.name ?? 'Gift'}: ${error.message} Using the procedural plush.`);
    return false;
  }
}

// ---- Gaussian splat gift: a soft, starry variation of the snowy owl ----
function buildSplatToy(toy, manifest) {
  const T = dyno.dynoFloat(0);
  const P = dyno.dynoFloat(0); // point-cloud (engineering) mode
  const opts = manifest.splat ? { url: manifest.splat } : { constructSplats: (s) => knitScene(s) };
  const splat = new SplatMesh(opts);
  splat.objectModifier = dyno.dynoBlock({ gsplat: dyno.Gsplat }, { gsplat: dyno.Gsplat }, ({ gsplat }) => {
    const d = new dyno.Dyno({
      inTypes: { gsplat: dyno.Gsplat, t: 'float', p: 'float' }, outTypes: { gsplat: dyno.Gsplat },
      statements: ({ inputs, outputs }) => dyno.unindentLines(`
        ${outputs.gsplat} = ${inputs.gsplat};
        float t = ${inputs.t};
        float e = 1.0 - pow(2.0, -9.0*t) * cos(t*9.0);
        e = clamp(e, 0.0, 1.15);
        int id = ${inputs.gsplat}.index;
        float h1 = fract(sin(float(id)*12.9898)*43758.5453);
        float h2 = fract(sin(float(id)*78.233)*12345.678);
        float h3 = fract(sin(float(id)*39.425)*24680.135);
        vec3 dir = normalize(vec3(h1-0.5, h2*0.8+0.1, h3-0.5));
        vec3 c = ${inputs.gsplat}.center;
        vec3 origin = vec3(0.0, 0.15, 0.0);
        ${outputs.gsplat}.center = mix(origin + dir*0.6*(1.0-t), c, e);
        float pm = ${inputs.p};
        ${outputs.gsplat}.scales = ${inputs.gsplat}.scales * mix(0.25, 1.0, smoothstep(0.0,0.6,t)) * mix(1.0, 0.32, pm);
        ${outputs.gsplat}.rgba.rgb = mix(${inputs.gsplat}.rgba.rgb, vec3(1.0,0.85,0.55)*0.6 + ${inputs.gsplat}.rgba.rgb*0.8, pm);
      `),
    });
    gsplat = d.apply({ gsplat, t: T, p: P }).gsplat;
    return { gsplat };
  });
  splat.updateGenerator();
  if (manifest.splat) {
    splat.initialized.then(() => {
      const bb = splat.getBoundingBox(true); const sz = bb.getSize(new THREE.Vector3());
      const s = 0.7 / Math.max(sz.y, 1e-3); splat.scale.setScalar(s);
      splat.position.y = -bb.min.y * s;
    }).catch(() => {});
  }
  toy.body.add(splat);
  toy.splat = splat; toy.splatT = T; toy.splatP = P;
  // invisible hit volume for raycast
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.5, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.24; toy.body.add(hit);
}

function knitScene(s) { owlSplats(s); }

// Fluffy snowy-owl plush as Gaussian splats: soft white feathers with dark chevron flecks,
// a pale facial disc, olive-ringed dark eyes, short beak, folded wings and tiny feet.
function owlSplats(s) {
  const c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), col = new THREE.Color();
  const push = (x, y, z, r, rgb, op = 0.95, flat = 1) => { c.set(x, y, z); sc.set(r, r * flat, r); q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)); col.setRGB(rgb[0], rgb[1], rgb[2]); s.pushSplat(c, sc, q, op, col); };
  const white = (k = 1) => [0.82 * k, 0.81 * k, 0.78 * k];
  const fleck = (x, y, z) => { // dark chevron spots, denser lower on the body
    const u = Math.sin(x * 70) * Math.sin(y * 55 + z * 30);
    return u > 0.94 && y < 0.20;
  };
  // body: egg shape with fur fuzz (shell + slight outward jitter)
  for (let i = 0; i < 28000; i++) {
    const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const fuzz = 1 + Math.pow(rnd(), 3) * 0.08;
    const x = d.x * 0.17 * fuzz, y = 0.2 + d.y * 0.2 * fuzz * (d.y < 0 ? 0.92 : 1), z = d.z * 0.155 * fuzz;
    const shade = 0.86 + 0.14 * rnd();
    push(x, y, z, 0.0075, fleck(x, y, z) ? [0.16, 0.14, 0.13] : white(shade), 0.9);
  }
  // facial disc (flattened, a touch warmer)
  for (let i = 0; i < 6500; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
    const x = Math.cos(a) * r * 0.12, y = 0.3 + Math.sin(a) * r * 0.105;
    const z = 0.14 + (1 - r * r) * 0.02;
    push(x, y, z, 0.006, white(0.95 + 0.05 * rnd()), 0.95, 0.6);
  }
  // eyes: narrow olive rings and generous black pupils, matching the plush reference
  for (const sx of [-1, 1]) {
    const ex = sx * 0.05, ey = 0.315, ez = 0.163;
    const disc = (rad, n, rgb, dz, size, dx = 0, dy = 0) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * rad; push(ex + dx + Math.cos(a) * r, ey + dy + Math.sin(a) * r, ez + dz, size, rgb, 1, 0.4); } };
    disc(0.034, 900, [0.08, 0.06, 0.05], 0.0, 0.0035);
    disc(0.027, 900, [0.32, 0.31, 0.14], 0.004, 0.0025);
    disc(0.023, 800, [0.015, 0.018, 0.013], 0.008, 0.0025);
    disc(0.002, 40, [0.9, 0.9, 0.8], 0.012, 0.0015, -0.008, 0.009);
  }
  // beak
  for (let i = 0; i < 900; i++) { const t = rnd(); const r = (1 - t) * 0.016; const a = rnd() * 6.283; push(Math.cos(a) * r, 0.275 - t * 0.03, 0.17 + t * 0.012 + Math.sin(a) * r * 0.5, 0.003, [0.2, 0.17, 0.15], 1); }
  // folded wings with darker barring
  for (const sx of [-1, 1]) for (let i = 0; i < 3600; i++) {
    const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const x = sx * 0.15 + d.x * 0.045, y = 0.17 + d.y * 0.13, z = -0.01 + d.z * 0.1;
    const bar = Math.sin(y * 90) > 0.75;
    push(x, y, z, 0.0065, bar ? [0.22, 0.2, 0.19] : white(0.9), 0.92);
  }
  // little feathered feet
  for (const sx of [-1, 1]) for (let i = 0; i < 700; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.035; push(sx * 0.055 + Math.cos(a) * r, 0.012 + rnd() * 0.02, 0.09 + Math.sin(a) * r, 0.006, white(0.9)); }
  // Soft crown scallops; snowy owls have a rounded head without ear tufts.
  for (const [phi, count, step] of [[0.3, 3, 0.8], [0.55, 4, 0.58], [0.8, 5, 0.43]]) {
    for (let k = 0; k < count; k++) for (let i = 0; i < 100; i++) {
      const along = rnd() * 2 - 1;
      const theta = (k - (count - 1) / 2) * step + along * 0.11;
      const pp = phi + Math.abs(along) * 0.035 + rr(-0.008, 0.008);
      push(Math.sin(pp) * Math.sin(theta) * 0.174, 0.2 + Math.cos(pp) * 0.208, Math.sin(pp) * Math.cos(theta) * 0.161, 0.0035, [0.055, 0.05, 0.04], 1);
    }
  }
}

export function setToyPointMode(on) {
  for (const gift of gifts) {
    const t = gift.toy; if (!t) continue;
    if (t.splatP) { t.splatP.value = on ? 1 : 0; t.splat.updateVersion(); }
    if (t.points) { t.points.visible = on; if (t.mesh) t.mesh.visible = !on; }
  }
}
