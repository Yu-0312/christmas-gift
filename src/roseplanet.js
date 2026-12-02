import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rnd, rr, srand, canvasTex } from './util.js';
import { createPrince, createFox } from './story-characters.js';
import { tr, registerTextTexture } from './i18n.js';

// A small, handcrafted B-612. Local coordinates keep every prop attached to the
// same lawn; the whole diorama can then tilt towards the ship as one object.
export const ROSE = { center: new THREE.Vector3(-250, 140, -900), R: 6, S: 12.5 };
const SQUASH = 0.62;
const MAIN_PATH = [[-4.45,.75],[-3.45,1.05],[-2.95,1.72],[-1.95,1.82],[-1.05,.70],[-.25,.12],[.9,.15],[1.75,1.15],[2.7,1.50],[3.8,1.9]];
const ENTRY_PATH = [[2.45,3.90],[3.2,3.25],[3.95,2.45],[3.8,1.9]];
const ROSE_PATH = [[-1.05,.70],[-.60,.05],[-.60,-.95],[-.60,-1.9]];
const CAN_HOME = { x: 3.45, z: 1.22, yaw: -.35, lift: .10 };
// Subtle long wood fibres, generated locally; the colour is supplied by each
// timber material, so walls, chair and trim share grain without looking tiled.
const woodPixels=new Uint8Array(128*64*4);
for(let y=0;y<64;y++)for(let x=0;x<128;x++){
  const i=(y*128+x)*4,grain=Math.sin(x*.49+Math.sin(y*.07)*.8)+.35*Math.sin(x*1.73+y*.013),value=242+Math.round(grain*7);
  woodPixels[i]=woodPixels[i+1]=woodPixels[i+2]=value;woodPixels[i+3]=255;
}
const woodGrain=new THREE.DataTexture(woodPixels,128,64);woodGrain.colorSpace=THREE.SRGBColorSpace;
woodGrain.wrapS=woodGrain.wrapT=THREE.RepeatWrapping;woodGrain.magFilter=THREE.LinearFilter;woodGrain.minFilter=THREE.LinearMipmapLinearFilter;woodGrain.generateMipmaps=true;woodGrain.needsUpdate=true;

// The navigation footprint follows the same local dome and prop positions as
// the diorama. It is independent of rendering, so walking can be verified in Node.
export function createRoseNavigation(root = new THREE.Group()) {
  const radius = ROSE.R;
  const topY = (x, z) => radius * SQUASH * Math.sqrt(Math.max(0, 1 - (x * x + z * z) / (radius * radius)));
  const groundPoint = (x, z) => new THREE.Vector3(x, topY(x, z), z);
  return {
    root, radius, squash: SQUASH, walkRadius: 4.95, bodyRadius: .16,
    eyeHeight: .94, speed: .85, topY,
    normalAt(x, z, out = new THREE.Vector3()) {
      const radial = Math.sqrt(Math.max(.000001, radius * radius - x * x - z * z));
      return out.set(SQUASH * x / radial, 1, SQUASH * z / radial).normalize();
    },
    spawn: groundPoint(2.45, 3.90), spawnYaw: .55, spawnPitch: 0,
    beaconPosition: groundPoint(2.05, 4.10),
    canPosition: groundPoint(CAN_HOME.x, CAN_HOME.z),
    paths: [MAIN_PATH, ENTRY_PATH, ROSE_PATH],
    colliders: [
      { id:'shed', type:'box', x:2.87, z:.25, halfX:.74, halfZ:.58, yaw:-.35 },
      { id:'watering-can', type:'ellipse', x:CAN_HOME.x, z:CAN_HOME.z, rx:.34, rz:.20, yaw:CAN_HOME.yaw },
      { id:'pond', type:'ellipse', x:1, z:2.45, rx:1.17, rz:.84 },
      { id:'prince', type:'circle', x:-2.16, z:-.05, r:.34 },
      { id:'fox', type:'ellipse', x:-2.38, z:.93, rx:.36, rz:.54 },
      { id:'rose', type:'circle', x:-1.25, z:-.65, r:.40 },
      { id:'windbreak', type:'box', x:-1.3, z:-1.19, halfX:.40, halfZ:.08, yaw:.10 },
      { id:'chair', type:'circle', x:-3.55, z:.35, r:.38 },
      { id:'plaque', type:'box', x:-.2, z:1.15, halfX:.49, halfZ:.07, yaw:.10 },
      { id:'volcano-west', type:'circle', x:-1.5, z:-3.25, r:.96 },
      { id:'volcano-middle', type:'circle', x:.1, z:-3.65, r:.78 },
      { id:'volcano-east', type:'circle', x:2.75, z:-2.65, r:.63 },
      { id:'sapling-west', type:'circle', x:-3.1, z:-1.65, r:.18 },
      { id:'sapling-middle', type:'circle', x:1.7, z:-1.3, r:.15 },
      { id:'sapling-front', type:'circle', x:.3, z:3.9, r:.14 },
      { id:'sapling-east', type:'circle', x:4.15, z:-.85, r:.16 },
      { id:'sapling-left', type:'circle', x:-3.7, z:2.5, r:.16 },
      { id:'return-beacon', type:'circle', x:2.05, z:4.10, r:.20 },
    ],
  };
}
const NOISE = `
float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;

export function buildRosePlanet(scene) {
  srand(612);
  const C = ROSE.center, R = ROSE.R, S = ROSE.S;
  const root = new THREE.Group(); root.name = 'rose-planet';
  root.position.copy(C); root.scale.setScalar(S);
  const toShip = new THREE.Vector3(0, 2.5, 2).sub(C).normalize();
  const up = toShip.clone().lerp(new THREE.Vector3(0, 1, 0), 0.6).normalize();
  root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  scene.add(root);
  const localSun = new THREE.Vector3(-0.8, 0.85, 0.6).normalize();
  const sunLight = new THREE.PointLight(0xffdfb0, 235 * S * S, 36 * S, 2);
  sunLight.position.copy(localSun).multiplyScalar(14 * S).applyQuaternion(root.quaternion).add(C); scene.add(sunLight);
  const fill = new THREE.PointLight(0xb8d7ec, 115 * S * S, 30 * S, 2);
  fill.position.set(7, 10, -3).multiplyScalar(S).applyQuaternion(root.quaternion).add(C); scene.add(fill);

  const navigation = createRoseNavigation(root);
  const topY = navigation.topY;
  const fixed = new THREE.Group(); root.add(fixed);
  // Only rendered solid surfaces block interaction rays; never enlarge them
  // into invisible collision walls or include the story objects' own proxies.
  const occluders = [];
  const lam = (color, glow = 0.06, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.84, emissive: new THREE.Color(color).multiplyScalar(glow), ...extra });
  const mat = {
    wood: lam(0xb2834b), darkWood: lam(0x67452e), edge: lam(0xd5ad70),
    rock: lam(0x8e8168, 0.025), moss: lam(0x546e35, 0.025), cream: lam(0xf4ead2),
    gold: lam(0xb99554, 0.12, { metalness: 0.55, roughness: 0.32 }),
    green: lam(0x58824e), leaf: lam(0x609748), stem: lam(0x396a3a),
    terra: lam(0x986b4c), roof: lam(0x446f6b), black: lam(0x302e2c),
    amber: new THREE.MeshBasicMaterial({ color: 0xffdb8d }),
  };
  for(const key of ['wood','darkWood','edge']){mat[key].map=woodGrain;mat[key].roughness=.91;}
  mat.roof.roughness=.65;mat.roof.metalness=.16;
  const add = (g, geo, material, x = 0, y = 0, z = 0, scale) => {
    const m = new THREE.Mesh(geo, material); m.position.set(x, y, z);
    if (scale) m.scale.set(...scale); g.add(m); return m;
  };
  const box = (g, material, w, h, d, x, y, z) => add(g, new THREE.BoxGeometry(w, h, d), material, x, y, z);
  const ballGeo = new THREE.SphereGeometry(1, 20, 12);
  const ball = (g, material, x, y, z, sx, sy = sx, sz = sx) => add(g, ballGeo, material, x, y, z, [sx, sy, sz]);
  const rod = (g, material, a, b, r = 0.025, r2 = r) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), dir = vb.clone().sub(va);
    const mesh = add(g, new THREE.CylinderGeometry(r2, r, dir.length(), 8), material);
    mesh.position.copy(va).add(vb).multiplyScalar(0.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); return mesh;
  };
  // Rotate the parent, never the mesh: pond, labels and furniture keep their own orientation.
  const place = (obj, x, z, lift = 0, yaw = 0, parent = fixed) => {
    const anchor = new THREE.Group(); anchor.position.set(x, topY(x, z) + lift, z);
    const normal = new THREE.Vector3(x * SQUASH / R, 1, z * SQUASH / R).normalize();
    anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    anchor.rotateY(yaw); anchor.add(obj); parent.add(anchor); return anchor;
  };
  // Small contact-sensitive props use the exact ellipsoid tangent. Keeping this
  // local to feet/chair leaves the established shed and can transforms intact.
  const placeGrounded = (obj,x,z,yaw=0,parent=fixed) => {
    const anchor=place(obj,x,z,.001,yaw,parent);
    anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),navigation.normalAt(x,z));
    anchor.rotateY(yaw);return anchor;
  };

  const terrain = new THREE.SphereGeometry(R, 104, 72), pos = terrain.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); const n = v.clone().normalize();
    const cliff = 1 - THREE.MathUtils.smoothstep(n.y, 0.12, 0.57);
    const rough = (Math.sin(n.x * 15 + n.y * 6) * Math.sin(n.z * 13 - n.y * 3) * 0.095 + Math.sin(n.x * 27 + n.z * 17) * 0.038) * cliff;
    const y = v.y * SQUASH * (n.y < 0 ? 1.12 : 1);
    pos.setXYZ(i, v.x * (1 + rough), y * (1 + rough * 0.6), v.z * (1 + rough));
  }
  terrain.computeVertexNormals();
  const ground = new THREE.Mesh(terrain, new THREE.ShaderMaterial({
    uniforms: { uSun: { value: localSun } },
    vertexShader: `varying vec3 vP;varying vec3 vN;void main(){vP=position;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: NOISE + `uniform vec3 uSun;varying vec3 vP;varying vec3 vN;void main(){
      float n=noise3(vP*1.1),fine=noise3(vP*28.);vec3 normal=normalize(vN);
      // Linear color: OutputPass performs the display conversion once.
      vec3 grass=mix(vec3(.027,.067,.012),vec3(.12,.205,.040),smoothstep(.12,.85,n));
      grass*=.78+.35*fine;
      float meadow=noise3(vP*3.2+vec3(8.,2.,3.));
      grass=mix(grass,vec3(.17,.22,.058),smoothstep(.58,.84,meadow)*.28);
      float strata=vP.y*5.2+noise3(vP*1.25)*1.3+noise3(vP*3.5)*.35;
      float bands=sin(strata)*.5+.5;
      vec3 rock=mix(vec3(.065,.045,.031),vec3(.22,.155,.095),bands*.62+n*.38);
      rock=mix(rock,vec3(.28,.22,.15),smoothstep(.86,.99,bands)*.38);
      rock*=.80+.30*noise3(vP*17.);
      float moss=smoothstep(.43,.69,n)*smoothstep(-.25,1.5,vP.y)*.72;
      rock=mix(rock,vec3(.065,.10,.026),moss);
      float lawn=smoothstep(.51,.70,normal.y);
      vec3 color=mix(rock,grass,lawn);float sun=max(0.,dot(normal,uSun));
      color*=.68+.5*sun;gl_FragColor=vec4(color,1.);
    }`,
  })); root.add(ground);

  // Surface ribbons conform to the dome. Their heights are not scaled after construction.
  const ribbon = (points, width, material, lift = 0.045) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const verts = [], uv = [], idx = [], steps = 84;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = curve.getPoint(t), d = curve.getTangent(t); const side = new THREE.Vector3(-d.z, 0, d.x).normalize();
      const taper = width * (0.9 + 0.1 * Math.sin(t * 20));
      for (const s of [-1, 1]) { const a = p.clone().addScaledVector(side, taper * s / 2); verts.push(a.x, topY(a.x, a.z) + lift, a.z); uv.push(s < 0 ? 0 : 1, t * 10); }
      if (i < steps) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    return add(fixed, geo, material);
  };
  const pathMat = lam(0xc3a46f, 0.04);
  const pathPoints = MAIN_PATH;
  ribbon(pathPoints, 0.40, pathMat);
  ribbon(ENTRY_PATH, .42, pathMat);
  ribbon(ROSE_PATH, .25, pathMat);
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x7dbcc2, roughness: 0.16, metalness: 0.18, clearcoat: 1, emissive: 0x16454b, emissiveIntensity: 0.28, side: THREE.DoubleSide });
  const pondX = 1.0, pondZ = 2.45;
  // A surface patch avoids a horizontal disk disappearing inside a curved planet.
  const pondGeo = new THREE.CircleGeometry(1, 64); const pp = pondGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) { const x = pondX + pp.getX(i) * 1.03, z = pondZ - pp.getY(i) * 0.70; pp.setXYZ(i, x, topY(x, z) + 0.055, z); }
  pondGeo.computeVertexNormals(); add(fixed, pondGeo, waterMat);
  const streamPoints = [[0.55, 2.72], [-0.15, 2.9], [-1, 3.2], [-1.55, 3.8], [-2.1, 4.7], [-2.2, 5.2]];
  ribbon(streamPoints, 0.23, waterMat, 0.07);
  for (let i = 0; i < 20; i++) {
    const a = i * Math.PI / 10, x = pondX + Math.cos(a) * 1.1, z = pondZ + Math.sin(a) * 0.77;
    const stone = new THREE.Group(); ball(stone, i % 4 ? mat.rock : mat.moss, 0, 0.03, 0, rr(.09,.16), .08, rr(.08,.14)); place(stone, x, z);
  }
  // Three quiet ripples and stepping stones catch the sunset.
  const rippleMat = lam(0xc8ebde, 0.12, { transparent: true, opacity: 0.48, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const geo=new THREE.TorusGeometry(.17+i*.11,.006,6,40);geo.scale(1,.75,1);geo.rotateX(-Math.PI/2);
    const rp=geo.attributes.position;
    for(let k=0;k<rp.count;k++){const x=pondX+rp.getX(k),z=pondZ+rp.getZ(k);rp.setXYZ(k,x,topY(x,z)+.074+rp.getY(k),z);}
    geo.computeVertexNormals();add(fixed,geo,rippleMat);
  }
  // A little rock-fed trickle and a few reeds reward walking close to the
  // spring. They remain inside its existing unwalkable water footprint.
  const springStones=new THREE.Group(),springAnchor=place(springStones,1.58,2.10,.04,-.4);
  ball(springStones,mat.rock,0,.11,0,.18,.13,.14);ball(springStones,mat.moss,.10,.055,-.07,.11,.07,.10);
  springAnchor.updateMatrix();const trickleEnd=new THREE.Vector3(-.19,.035,.17).applyMatrix4(springAnchor.matrix);
  trickleEnd.y=topY(trickleEnd.x,trickleEnd.z)+.052;trickleEnd.applyMatrix4(springAnchor.matrix.clone().invert());
  const trickle=new THREE.CatmullRomCurve3([new THREE.Vector3(-.08,.19,.03),new THREE.Vector3(-.14,.17,.10),trickleEnd]);
  add(springStones,new THREE.TubeGeometry(trickle,14,.012,6),waterMat);
  const reeds=new THREE.Group();place(reeds,1.77,2.86,.045,.2);
  for(let i=0;i<3;i++){
    const x=(i-1)*.055,h=.24+i*.055;
    rod(reeds,mat.stem,[x,0,0],[x+.025,h,.018],.005,.0035);
    ball(reeds,mat.terra,x+.025,h+.035,.018,.012,.047,.012);
    const leaf=new THREE.CatmullRomCurve3([new THREE.Vector3(x,.015,0),new THREE.Vector3(x-.035,.16,.012),new THREE.Vector3(x-.085,.19,.018)]);
    add(reeds,new THREE.TubeGeometry(leaf,10,.006,5),mat.leaf);
  }
  for (let i = 0; i < 4; i++) { const p = new THREE.Group(); ball(p, mat.rock, 0, 0.04, 0, .12, .05, .10); place(p, -.40 + i * .15, 2.83 + i * .13, .06); }
  const fall = new THREE.CatmullRomCurve3([new THREE.Vector3(-2.2, topY(-2.2, 5.2) + .06, 5.2), new THREE.Vector3(-2.28, .5, 5.65), new THREE.Vector3(-2.3, -1.1, 5.7)]);
  add(fixed, new THREE.TubeGeometry(fall, 24, .08, 5), waterMat);

  // The two active volcanoes and the dormant one share a fluted ceramic-rock silhouette.
  const smokeTex = canvasTex(64, 64, (ctx, w) => { const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,246,228,.65)'); gr.addColorStop(1, 'rgba(255,246,228,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, w, w); });
  const volcanoMat = lam(0x66584a, .025), craterMat = lam(0x302a24, .025), ashMat = lam(0xa18b6c, .025), lava = lam(0xc8682e, .55);
  const volcanoes = [];
  const volcano = (x, z, s, active, form = 'spire') => {
    const g = new THREE.Group(); place(g, x, z, -.06, 0, root); g.scale.setScalar(s);
    g.name=`volcano-${form}`;
    // Each mountain has its own outline: a tall fluted peak, a broad active
    // shield and a low sleeping bowl. Their base footprints stay unchanged.
    const profiles = {
      spire: [[.76,0],[.66,.10],[.53,.23],[.40,.43],[.31,.65],[.255,.79],[.22,.83],[.17,.75],[.12,.63]],
      shield: [[.76,0],[.72,.075],[.64,.17],[.50,.30],[.34,.47],[.255,.54],[.22,.56],[.17,.48],[.12,.37]],
      dormant: [[.76,0],[.65,.065],[.51,.15],[.38,.28],[.29,.42],[.255,.49],[.22,.52],[.17,.44],[.12,.32]],
    };
    const outline=profiles[form], summit=outline[6][1], heightRatio=summit/.83;
    const profile=outline.map(p=>new THREE.Vector2(...p));
    const geo = new THREE.LatheGeometry(profile, 40), vp = geo.attributes.position;
    for (let i = 0; i < vp.count; i++) {
      const x2=vp.getX(i),z2=vp.getZ(i),y=vp.getY(i),a=Math.atan2(z2,x2);
      const f=1+.14*Math.sin(a*9+y*2.5)+.045*Math.sin(a*17-y*4);
      const lip=y>summit*.77?1:0;
      vp.setXYZ(i,x2*f,y+lip*(.035*Math.sin(a*5)+.018*Math.sin(a*11))*heightRatio,z2*f);
    }
    geo.computeVertexNormals();add(g,geo,volcanoMat);
    const rimProfile=[[.27,summit-.06*heightRatio],[.235,summit],[.19,summit-.05*heightRatio],[.17,summit-.11*heightRatio]].map(p=>new THREE.Vector2(...p));
    const rimGeo=new THREE.LatheGeometry(rimProfile,40),rp=rimGeo.attributes.position;
    for(let i=0;i<rp.count;i++){const x2=rp.getX(i),z2=rp.getZ(i),a=Math.atan2(z2,x2),f=1+.08*Math.sin(a*9+2);rp.setXYZ(i,x2*f,rp.getY(i)+(.035*Math.sin(a*5)+.018*Math.sin(a*11))*heightRatio,z2*f);}
    rimGeo.computeVertexNormals();add(g,rimGeo,ashMat);
    const disc=add(g,new THREE.CircleGeometry(.13,24),active?lava:craterMat,0,outline[8][1]+.01,0);disc.rotation.x=-Math.PI/2;
    // Basalt ribs run down the flanks; the crater is visibly concave.
    const ribs=[];
    for(let k=0;k<8;k++){
      const a=k*Math.PI/4+.14,curve=new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a)*.25,summit-.10*heightRatio,Math.sin(a)*.25),
        new THREE.Vector3(Math.cos(a+.04)*.42,outline[3][1]-.025,Math.sin(a+.04)*.42),
        new THREE.Vector3(Math.cos(a+.08)*.65,outline[1][1],Math.sin(a+.08)*.65)]);
      ribs.push(new THREE.TubeGeometry(curve,8,.018,4));
    }
    add(g,mergeGeometries(ribs,false),craterMat);ribs.forEach(geo=>geo.dispose());
    if (active) {
      const smoke = new THREE.Group(); g.add(smoke);
      const puffs = Array.from({ length: 4 }, (_, i) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xf0ded2, transparent: true, depthWrite: false })); sp.userData.ph = i / 4; smoke.add(sp); return sp; }); volcanoes.push({ puffs, smokeHeight:summit-.03 });
    }
    g.traverse(obj => { if (obj.isMesh) occluders.push(obj); });
  };
  volcano(-1.5, -3.25, 1.05, true, 'spire'); volcano(.1, -3.65, .84, true, 'shield'); volcano(2.75, -2.65, .67, false, 'dormant');

  // The hero rose stands in a little brass-trimmed stone sanctuary.
  const rose = new THREE.Group(); place(rose, -1.25, -.65, .018, .15, root); rose.scale.setScalar(.48);
  const stoneBase = add(rose, new THREE.CylinderGeometry(.72, .81, .14, 48), mat.cream, 0, .07, 0);
  const trim = add(rose, new THREE.TorusGeometry(.69, .018, 8, 48), mat.gold, 0, .15, 0); trim.rotation.x = Math.PI / 2;
  const soil = add(rose, new THREE.CylinderGeometry(.42, .46, .10, 32), mat.terra, 0, .18, 0);
  const stem = new THREE.CatmullRomCurve3([new THREE.Vector3(0,.23,0),new THREE.Vector3(.06,.6,0),new THREE.Vector3(-.025,1,0),new THREE.Vector3(0,1.33,0)]);
  add(rose, new THREE.TubeGeometry(stem, 24, .023, 7), mat.stem);
  const leafShape = new THREE.Shape(); leafShape.moveTo(0,0); leafShape.bezierCurveTo(.20,.03,.21,.22,0,.33); leafShape.bezierCurveTo(-.13,.21,-.13,.06,0,0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 10), leafMat = lam(0x4b874b, .08, { side: THREE.DoubleSide });
  const leafVeinGeometries=[];
  for (const [y,a] of [[.5,.8],[.77,-1.4],[1.02,2.3]]) {
    const l=add(rose,leafGeo,leafMat,0,y,0);l.rotation.set(.85,a,-.35);l.updateMatrix();
    const vein=new THREE.CatmullRomCurve3([new THREE.Vector3(0,.015,.002),new THREE.Vector3(.016,.14,.004),new THREE.Vector3(0,.305,.002)]);
    const geo=new THREE.TubeGeometry(vein,14,.003,5);geo.applyMatrix4(l.matrix);leafVeinGeometries.push(geo);
  }
  add(rose,mergeGeometries(leafVeinGeometries,false),mat.stem);leafVeinGeometries.forEach(geo=>geo.dispose());
  const bloom = new THREE.Group(); bloom.name='rose-bloom';bloom.position.y = 1.36;bloom.scale.set(1.22,1,1.22);rose.add(bloom);
  const petalMat = new THREE.MeshPhysicalMaterial({color:0xa91631,vertexColors:true,roughness:.76,sheen:.28,sheenColor:new THREE.Color(0xce5261),emissive:0x280109,emissiveIntensity:.09,side:THREE.DoubleSide});
  const innerPetalMat=petalMat.clone();innerPetalMat.color.set(0x8c1029);
  // Each petal grows upwards from a narrow base and curls out at its rim.
  // Three overlapping rings form a rose cup, rather than a flattened hemisphere.
  const makePetal=(width,height,opening)=>{
    const verts=[],uvs=[],colors=[],indices=[],rows=14,cols=18;
    for(let y=0;y<=rows;y++){for(let x=0;x<=cols;x++){
      let across=x/cols*2-1,v=y/rows;
      // Round the two outer rim corners into a soft petal edge. The lower cup
      // and opening angle stay the same, with no extra material or draw batch.
      if(Math.abs(across)>.70&&v>.74){const qx=(Math.abs(across)-.70)/.30,qy=(v-.74)/.26;across=Math.sign(across)*(.70+.30*qx*Math.sqrt(1-qy*qy/2));v=.74+.26*qy*Math.sqrt(1-qx*qx/2);}
      const u=across*Math.PI/2,edge=Math.sin(u);
      const px=edge*width*Math.pow(v,.62);
      const py=height*v-.055*edge*edge*v-.030*Math.pow(v,7);
      const pz=.018+opening*Math.pow(v,1.55)+.065*(1-Math.cos(u))*v;
      verts.push(px,py,pz);uvs.push(x/cols,v);
      const shade=(.70+.42*THREE.MathUtils.smoothstep(v,.12,1))*(1-.025*Math.cos(u*5+v*9)*Math.sin(v*Math.PI));
      colors.push(shade,shade*(.94+.06*v),shade*(.96+.04*v));
      if(x<cols&&y<rows){const a=y*(cols+1)+x;indices.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);}
    }}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
  };
  // One animated instance batch per ring keeps the exact overlapping cup while
  // avoiding a separate draw submission for every small petal.
  const petalRings=[],petalFrame=new THREE.Object3D();
  for(const [count,width,height,opening,phase,y] of [[7,.16,.29,.19,0,-.055],[6,.125,.34,.115,.37,-.015],[5,.075,.35,.045,.71,0]]){
    const geo=makePetal(width,height,opening);
    const mesh=new THREE.InstancedMesh(geo,count===5?innerPetalMat:petalMat,count);
    mesh.name=`rose-petal-ring-${count}`;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Contains every open/closed pose, including the ring's vertical offset.
    mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(),.60);bloom.add(mesh);
    petalRings.push({mesh,count,phase,y,tilt:count===7?.15:.07});
  }
  const updatePetals=open=>{
    for(const ring of petalRings){
      petalFrame.position.set(0,ring.y,0);
      for(let i=0;i<ring.count;i++){
        petalFrame.rotation.set(0,i/ring.count*Math.PI*2+ring.phase,0);
        petalFrame.rotateX(open*ring.tilt);petalFrame.updateMatrix();
        ring.mesh.setMatrixAt(i,petalFrame.matrix);
      }
      ring.mesh.instanceMatrix.needsUpdate=true;
    }
  };
  updatePetals(0);
  const roseCoreMat=innerPetalMat.clone();roseCoreMat.vertexColors=false;
  ball(bloom,roseCoreMat,0,.20,0,.045,.115,.045);
  for(let i=0;i<5;i++){const sepal=add(bloom,leafGeo,leafMat,0,-.08,0);sepal.scale.set(.26,.36,.35);sepal.rotation.set(1.9,i*Math.PI*2/5,0);}
  const roseGlow=new THREE.PointLight(0xffb38e,.04*S*S,3*S,2);roseGlow.position.set(0,1.55,1.0);rose.add(roseGlow);
  // A tall enough bell covers the bloom; the reveal lifts it like a tiny lantern.
  const cloche = new THREE.Group(); cloche.name='rose-cloche'; rose.add(cloche);
  // Rest on the actual lawn tangent beside the rose. Using the original
  // rose slope for the landing would bury one side of the brass rim.
  rose.parent.updateMatrix(); rose.updateMatrix();
  const roseToRoot=new THREE.Matrix4().multiplyMatrices(rose.parent.matrix,rose.matrix);
  const restGround=new THREE.Vector3(-1.15,0,.25).applyMatrix4(roseToRoot);
  restGround.y=topY(restGround.x,restGround.z);
  const restNormal=navigation.normalAt(restGround.x,restGround.z);
  const restOrientation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),restNormal)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.15));
  const CLOCHE_REST=restGround.addScaledVector(restNormal,-(.21-.018)*rose.scale.y)
    .applyMatrix4(roseToRoot.clone().invert());
  const CLOCHE_REST_ROTATION=rose.parent.quaternion.clone().invert().multiply(restOrientation);
  const bell = [new THREE.Vector2(.57, .19),new THREE.Vector2(.57,.23),new THREE.Vector2(.55,1.33)];
  for (let i = 1; i <= 18; i++) { const a = i / 18 * Math.PI / 2; bell.push(new THREE.Vector2(Math.max(.002,Math.cos(a)*.55),1.33+Math.sin(a)*.48)); }
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xe5f4eb, roughness:.02, metalness:0, transparent:true, opacity:.055, side:THREE.FrontSide, depthWrite:false, clearcoat:1, emissive:0x344c41, emissiveIntensity:.04 });
  const glass = add(cloche,new THREE.LatheGeometry(bell,48),glassMat); glass.renderOrder=3;
  const glassRim = add(cloche,new THREE.TorusGeometry(.564,.018,7,48),mat.gold,0,.21,0); glassRim.rotation.x=Math.PI/2; glassRim.name='rose-cloche-rim';
  ball(cloche,mat.gold,0,1.86,0,.055,.065,.055);
  // Draw a slim pale reflection on the bell; no opaque glass silhouette obscures the rose.
  const glintMat = new THREE.MeshBasicMaterial({color:0xfff7d9,transparent:true,opacity:.45,depthWrite:false});
  const glint = new THREE.CatmullRomCurve3([new THREE.Vector3(-.37,.40,.40),new THREE.Vector3(-.37,1.15,.40),new THREE.Vector3(-.27,1.61,.30)]);
  add(cloche,new THREE.TubeGeometry(glint,18,.008,5),glintMat);

  // Low windbreak: the red flower remains visible above the slats.
  const screen = new THREE.Group(); place(screen,-1.3,-1.19,.015,.10); screen.scale.setScalar(.55);
  for (let p = 0; p < 3; p++) { const panel=new THREE.Group(); panel.position.x=(p-1)*.47;panel.rotation.y=(p-1)*-.33;screen.add(panel);
    for(let k=0;k<5;k++) box(panel,mat.wood,.063,.70,.035,-.18+k*.09,.35,0);
    for(const y of [.12,.64]) box(panel,mat.edge,.45,.035,.045,0,y,.025);
  }

  // A chair for the forty-four sunsets, with a little prince and his fox nearby.
  const chair = new THREE.Group(),chairAnchor=placeGrounded(chair,-3.55,.35,-.9);chairAnchor.updateMatrix();
  for (let i=0;i<4;i++) box(chair,mat.wood,.48,.035,.085,0,.42,-.16+i*.105);
  for(const x of [-.2,.2])for(const z of [-.18,.18]){
    // The lawn is curved even below the tangent-aligned chair. Fit each leg's
    // end to it, rather than leaving all four feet above an imaginary plane.
    let low=-.10,high=.05;const point=new THREE.Vector3();
    for(let i=0;i<16;i++){const y=(low+high)/2;point.set(x,y,z).applyMatrix4(chairAnchor.matrix);point.y>topY(point.x,point.z)?high=y:low=y;}
    rod(chair,mat.darkWood,[x,(low+high)/2-.001,z],[x,.43,z],.027);
  }
  for(const x of [-.2,.2])rod(chair,mat.darkWood,[x,.4,-.18],[x,.94,-.29],.025);
  for(let i=0;i<3;i++){const b=box(chair,mat.wood,.45,.09,.03,0,.62+i*.12,-.22-i*.025);b.rotation.x=-.18;}
  // Human-scale story characters, independently authored for close-up inspection.
  // The rose is now below the prince's shoulder instead of towering over him.
  const prince=createPrince();placeGrounded(prince,-2.1,-.05,.30,root);
  const fox=createFox();placeGrounded(fox,-2.35,1.05,-.18,root);

  // A real little potting shed, with warm window, scalloped roof and hanging lantern.
  const shed=new THREE.Group();place(shed,2.8,.25,0,-.35);
  box(shed,mat.darkWood,1.42,.12,1.08,0,.06,0);
  for(let i=0;i<12;i++)box(shed,mat.wood,.104,.95,.045,-.605+i*.11,.59,-.48);
  for(const x of [-.68,.68]){
    box(shed,mat.darkWood,.08,1.1,.08,x,.6,-.48);box(shed,mat.darkWood,.08,1.1,.08,x,.6,.48);
    for(let i=0;i<9;i++)box(shed,mat.wood,.035,.84,.103,x,.55,-.42+i*.105);
  }
  for(const s of [-1,1]){const roof=box(shed,mat.roof,.88,.055,1.27,s*.34,1.24,0);roof.rotation.z=s*-.42;
    for(let i=0;i<9;i++){const seam=box(shed,mat.edge,.018,.025,1.29,s*(.07+i*.076),1.38-i*.034,0);seam.rotation.z=s*-.42;}}
  rod(shed,mat.edge,[0,1.42,-.65],[0,1.42,.65],.032);
  // Open front, framed glowing window at the back.
  box(shed,mat.darkWood,.56,.47,.06,-.16,.76,-.448);box(shed,mat.amber,.47,.38,.02,-.16,.76,-.408);
  box(shed,mat.edge,.025,.40,.03,-.16,.76,-.389);box(shed,mat.edge,.49,.025,.03,-.16,.76,-.389);
  for(const x of[-.415,.095])box(shed,mat.edge,.035,.44,.045,x,.76,-.382);
  box(shed,mat.edge,.57,.035,.060,-.16,.99,-.373);
  box(shed,mat.wood,.61,.045,.13,-.16,.515,-.345);
  ball(shed,mat.gold,.035,.75,-.352,.011,.025,.006);
  box(shed,mat.wood,1.14,.055,.31,0,.45,-.28);
  for(const x of [-.45,.45])rod(shed,mat.darkWood,[x,.1,-.25],[x,.45,-.25],.022);
  const lantern=new THREE.Group();lantern.position.set(.56,.85,.48);shed.add(lantern);
  rod(lantern,mat.darkWood,[0,.12,0],[0,.29,0],.012);
  add(lantern,new THREE.CylinderGeometry(.07,.09,.16,8),mat.amber,0,0,0);
  add(lantern,new THREE.ConeGeometry(.11,.08,8),mat.darkWood,0,.13,0);add(lantern,new THREE.CylinderGeometry(.10,.10,.025,8),mat.darkWood,0,-.09,0);
  for(const a of[0,Math.PI/2,Math.PI,Math.PI*1.5])rod(lantern,mat.darkWood,[Math.cos(a)*.087,-.08,Math.sin(a)*.087],[Math.cos(a)*.069,.08,Math.sin(a)*.069],.004);
  // The can belongs on a little stone outside the doorway. The shed floor and
  // wall lean with the lawn; placing it beside their unrotated bounds buried it.
  const canStone=new THREE.Group();place(canStone,CAN_HOME.x,CAN_HOME.z,.025,CAN_HOME.yaw);
  add(canStone,new THREE.CylinderGeometry(1,.96,.09,40),mat.cream,.05,.045,0,[.37,1,.24]);
  const can=new THREE.Group();can.name='watering-can';const canAnchor=place(can,CAN_HOME.x,CAN_HOME.z,CAN_HOME.lift,CAN_HOME.yaw,root);const canHome=canAnchor.position.clone();const canMat=lam(0x73918a,.07,{metalness:.45,roughness:.4});
  // Rolled thin-wall metal, a visible open neck, and a dark inset interior.
  const canProfile=[[0,.014],[.115,.014],[.128,.028],[.131,.055],[.122,.205],[.108,.246],[.100,.250],[.094,.244],[.098,.215],[.113,.052],[.106,.038],[0,.038]].map(p=>new THREE.Vector2(...p));
  add(can,new THREE.LatheGeometry(canProfile,40),canMat);
  const canInterior=lam(0x29453f,.018,{roughness:.78}),canBrass=lam(0xb4a17a,.04,{metalness:.58,roughness:.35});
  const opening=add(can,new THREE.CircleGeometry(.109,40),canInterior,0,.045,0);opening.rotation.x=-Math.PI/2;
  const mouthRim=add(can,new THREE.TorusGeometry(.101,.0065,8,40),canMat,0,.248,0);mouthRim.rotation.x=Math.PI/2;
  const bottomRim=add(can,new THREE.TorusGeometry(.123,.006,8,40),canMat,0,.026,0);bottomRim.rotation.x=Math.PI/2;
  const spoutPath=new THREE.CatmullRomCurve3([new THREE.Vector3(.105,.074,0),new THREE.Vector3(.184,.126,0),new THREE.Vector3(.264,.214,0),new THREE.Vector3(.328,.292,0)]);
  add(can,new THREE.TubeGeometry(spoutPath,28,.019,12),canMat);
  const socket=add(can,new THREE.CylinderGeometry(.025,.030,.040,20),canMat,.114,.085,0);socket.rotation.z=-.82;
  const roseHead=new THREE.Group();roseHead.position.set(.336,.303,0);roseHead.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(.64,.77,0).normalize());can.add(roseHead);
  add(roseHead,new THREE.CylinderGeometry(.051,.019,.042,32),canMat,0,0,0);
  const sprinkler=add(roseHead,new THREE.CircleGeometry(.047,32),canBrass,0,.022,0);sprinkler.rotation.x=-Math.PI/2;
  for(let i=0;i<13;i++){const a=(i%6)*Math.PI/3+(i>=6?Math.PI/6:0),r=i===12?0:(i<6?.017:.033),hole=add(roseHead,new THREE.CircleGeometry(.0027,8),canInterior,Math.cos(a)*r,.023,Math.sin(a)*r);hole.rotation.x=-Math.PI/2;}
  const handlePath=new THREE.CatmullRomCurve3([new THREE.Vector3(-.102,.212,0),new THREE.Vector3(-.197,.240,0),new THREE.Vector3(-.240,.173,0),new THREE.Vector3(-.218,.089,0),new THREE.Vector3(-.119,.068,0)]);
  add(can,new THREE.TubeGeometry(handlePath,32,.011,10),canMat);
  const gripPath=new THREE.CatmullRomCurve3([new THREE.Vector3(-.229,.206,0),new THREE.Vector3(-.240,.173,0),new THREE.Vector3(-.237,.138,0)]);
  add(can,new THREE.TubeGeometry(gripPath,12,.013,10),canInterior);
  for(const y of [.211,.070])ball(can,canBrass,-.109,y,.014,.009,.009,.006);
  // A curved copper maker's stamp follows the barrel rather than hovering over
  // it. The little leaf is decoration only, with no extra hit target or label.
  const stampSurface=(geo,lift,offsetY=0)=>{
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i)+offsetY,r=.131+(.122-.131)*(y-.055)/.15;
      p.setXYZ(i,x,y,Math.sqrt(Math.max(0,r*r-x*x))+lift);
    }geo.computeVertexNormals();return geo;
  };
  add(can,stampSurface(new THREE.CircleGeometry(.027,28),.0012,.132),canBrass);
  const stampLeaf=new THREE.Shape();stampLeaf.moveTo(-.012,.145);stampLeaf.quadraticCurveTo(.013,.146,.011,.121);stampLeaf.quadraticCurveTo(-.012,.123,-.012,.145);
  add(can,stampSurface(new THREE.ShapeGeometry(stampLeaf,10),.0023),canInterior);
  // The movable watering can keeps only three material batches.
  can.updateWorldMatrix(true,true);const canInverse=new THREE.Matrix4().copy(can.matrixWorld).invert(),canBatches=new Map();
  can.traverse(o=>{if(!o.isMesh)return;let g=o.geometry.clone();g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(canInverse,o.matrixWorld));if(g.index)g=g.toNonIndexed();const list=canBatches.get(o.material)||[];list.push(g);canBatches.set(o.material,list);});
  can.clear();for(const [material,geometries]of canBatches){add(can,mergeGeometries(geometries,false),material);geometries.forEach(g=>g.dispose());}
  // Two terracotta pots and a spade lean beside the entrance.
  const potProfile=[[.069,.055],[.078,.055],[.100,.188],[.105,.198],[.103,.208],[.094,.210],[.090,.198],[.085,.178]].map(p=>new THREE.Vector2(...p));
  for(const x of [-.88,-.61]){
    add(shed,new THREE.LatheGeometry(potProfile,20),mat.terra,x,0,.43);
    const soil=add(shed,new THREE.CircleGeometry(.089,20),mat.darkWood,x,.184,.43);soil.rotation.x=-Math.PI/2;
    for(let i=0;i<4;i++){
      const leafX=x+Math.cos(i*1.7)*.045,leafY=.24+rr(0,.09),leafZ=.43+Math.sin(i*1.7)*.045;
      rod(shed,mat.stem,[x,.182,.43],[leafX,leafY-.012,leafZ],.005,.003);
      ball(shed,mat.leaf,leafX,leafY,leafZ,.06,.04,.04);
    }
  }
  rod(shed,mat.edge,[-.77,.13,-.2],[-.90,.75,-.2],.017);ball(shed,canMat,-.77,.12,-.2,.07,.10,.023);

  // A folded picnic blanket beside a cushion, kept clear of the paths and water.
  const nook=new THREE.Group();place(nook,3.2,2.35,.02,.1);
  const blanketMat=lam(0xd8af9d);const blanket=ball(nook,blanketMat,0,.05,0,.55,.05,.36);
  for(let i=0;i<5;i++)box(nook,mat.cream,.021,.012,.61,-.39+i*.195,.095,0);
  ball(nook,mat.cream,-.37,.13,0,.17,.07,.22);
  const book=box(nook,mat.roof,.19,.04,.27,.20,.14,-.04);book.rotation.y=-.3;

  // Little baobab saplings are tended, not an impenetrable forest.
  const sap = (x,z,s) => { const g=new THREE.Group();place(g,x,z,0,rnd()*6);g.scale.setScalar(s);
    const profile=[[.16,0],[.18,.12],[.11,.36],[.05,.57]].map(p=>new THREE.Vector2(...p));add(g,new THREE.LatheGeometry(profile,14),mat.wood);
    for(let i=0;i<4;i++){const a=i*1.65;rod(g,mat.wood,[0,.40,0],[Math.cos(a)*.21,.69,Math.sin(a)*.21],.018,.012);ball(g,mat.leaf,Math.cos(a)*.20,.70,Math.sin(a)*.20,.16,.10,.15);}
  };
  [[-3.1,-1.65,1.0],[1.7,-1.3,.8],[.3,3.9,.7],[4.15,-.85,.85],[-3.7,2.5,.8]].forEach(p=>sap(...p));

  // Flowers and grass use instancing and respect the paths, pond and built areas.
  const pathSamples=navigation.paths.flatMap(points=>new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,0,z))).getPoints(100));
  const freeLawn=(x,z)=>{
    if(((x-pondX)/1.2)**2+((z-pondZ)/.9)**2<1.2)return false;
    if(pathSamples.some(p=>(x-p.x)**2+(z-p.z)**2<.15))return false;
    if((x+1.25)**2+(z+.65)**2<.35)return false;
    if((x+2.1)**2+(z+.05)**2<.15)return false;
    if((x+2.4)**2+(z-.8)**2<.42)return false;
    if(((x-CAN_HOME.x)/.60)**2+((z-CAN_HOME.z)/.45)**2<1)return false;
    if((x-navigation.beaconPosition.x)**2+(z-navigation.beaconPosition.z)**2<.18)return false;
    if(Math.abs(x-2.8)<1.1&&Math.abs(z-.25)<1.0)return false;
    if(z>2.7&&x<.7&&x>-2.6&&Math.abs(x+1.25*(z-2.6))<.35)return false;
    return true;
  };
  // Rejection sampling is bounded so a later path change cannot stall loading.
  // The fallback sits in the open lawn behind the rose, away from the footpaths.
  const sampleLawn=(radius)=>{
    for(let attempt=0;attempt<64;attempt++){
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*radius,x=Math.cos(a)*r,z=Math.sin(a)*r;
      if(freeLawn(x,z))return{x,z};
    }
    return{x:0,z:-1.8};
  };
  const matrix=new THREE.Matrix4(), quat=new THREE.Quaternion(), color=new THREE.Color();
  const flowers=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.036,0),lam(0xffffff,.12),260);
  const flowerCols=[0xf8e7bb,0xe6b9ac,0xe1cfe8,0xeecb69];
  for(let i=0;i<260;i++){const{x,z}=sampleLawn(5.15);matrix.makeTranslation(x,topY(x,z)+.055,z);flowers.setMatrixAt(i,matrix);flowers.setColorAt(i,color.set(flowerCols[i%4]));}root.add(flowers);
  // Four bent blades make each instance a grass clump, with sRGB greens rather
  // than over-bright linear values. Clustering leaves small breathing spaces.
  const bladePositions=[],bladeNormals=[];
  for(let b=0;b<4;b++){
    const a=b*2.399,dx=Math.cos(a),dz=Math.sin(a),height=.13+b*.028,width=.018;
    const points=[[-dx*width,0,-dz*width],[dx*width,0,dz*width],[dx*.018,height*.60,dz*.018],
      [dx*width,0,dz*width],[dx*.055,height,dz*.055],[dx*.018,height*.60,dz*.018]];
    for(const p of points){bladePositions.push(...p);bladeNormals.push(-dz,.15,dx);}
  }
  const bladeGeo=new THREE.BufferGeometry();bladeGeo.setAttribute('position',new THREE.Float32BufferAttribute(bladePositions,3));bladeGeo.setAttribute('normal',new THREE.Float32BufferAttribute(bladeNormals,3));
  const grassMat=lam(0xffffff,.008,{side:THREE.DoubleSide});
  const tufts=new THREE.InstancedMesh(bladeGeo,grassMat,2400);
  const grassPalette=[0x547332,0x405e27,0x66833b,0x759047,0x486d31];
  const grassCenters=Array.from({length:42},()=>sampleLawn(4.9));
  for(let i=0;i<2400;i++){
    const center=grassCenters[i%grassCenters.length];let x=center.x,z=center.z;
    for(let attempt=0;attempt<48;attempt++){
      const candidateX=center.x+rr(-.70,.70),candidateZ=center.z+rr(-.70,.70);
      if(candidateX*candidateX+candidateZ*candidateZ<=28.0&&freeLawn(candidateX,candidateZ)){x=candidateX;z=candidateZ;break;}
    }
    quat.setFromEuler(new THREE.Euler(rr(-.16,.16),rr(0,6),rr(-.16,.16)));
    const gs=rr(.70,1.45);matrix.compose(new THREE.Vector3(x,topY(x,z)+.018,z),quat,new THREE.Vector3(gs,gs,gs));tufts.setMatrixAt(i,matrix);tufts.setColorAt(i,color.set(grassPalette[i%grassPalette.length]));
  }root.add(tufts);
  const mossPatches=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),mat.moss,100);
  for(let i=0;i<100;i++){
    const a=i/100*Math.PI*2,r=rr(4.65,5.55),x=Math.cos(a)*r,z=Math.sin(a)*r;
    quat.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(x*SQUASH/R,1,z*SQUASH/R).normalize());
    matrix.compose(new THREE.Vector3(x,topY(x,z)-.035,z),quat,new THREE.Vector3(rr(.17,.38),rr(.045,.09),rr(.13,.29)));mossPatches.setMatrixAt(i,matrix);mossPatches.setColorAt(i,color.set(i%3?0xabc47a:0x6e8e4a));
  }root.add(mossPatches);
  // Chunky stones break up the grass/strata seam without expensive individual meshes.
  const rocks=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),mat.rock,100);
  for(let i=0;i<100;i++){const a=i/100*Math.PI*2,r=rr(5.05,5.65),x=Math.cos(a)*r,z=Math.sin(a)*r;quat.setFromEuler(new THREE.Euler(rnd(),rnd()*6,rnd()));matrix.compose(new THREE.Vector3(x,topY(x,z)-.06,z),quat,new THREE.Vector3(rr(.13,.35),rr(.1,.27),rr(.12,.35)));rocks.setMatrixAt(i,matrix);rocks.setColorAt(i,color.set(i%4?0xbba382:0x6c8146));}root.add(rocks);
  occluders.push(rocks);

  // Six shallow cloud banks leave air between them. Deeply overlapping soft
  // lobes form a thin layer, replacing the bright necklace of separate bubbles.
  // Opaque surfaces keep stable depth ordering in the offline WebGL renderer.
  const cloudRing=new THREE.Group();cloudRing.name='planet-cloud-banks';root.add(cloudRing);
  const cloudMat=lam(0xb2b9bc,.018,{roughness:1});
  const puffs=new THREE.InstancedMesh(new THREE.SphereGeometry(1,20,14),cloudMat,72);puffs.name='thin-cloud-banks';puffs.userData.bankCount=6;
  const cloudTint=[0xd1d6d5,0xbfcdd1,0xd8d0cb,0xc8d1d6];
  for(let i=0;i<72;i++){
    const bank=Math.floor(i/12),t=(i%12)/11,a=(bank+.18)*Math.PI/3,envelope=Math.sin(t*Math.PI),along=(t-.5)*3.3;
    const r=6.35+Math.sin(bank*2.7)*.12+Math.sin(t*Math.PI*2+bank)*.12;
    const x=Math.cos(a)*r-Math.sin(a)*along,z=Math.sin(a)*r+Math.cos(a)*along;
    const y=-1.12+Math.sin(bank*1.8)*.13+envelope*.10+Math.sin(i*2.4)*.035;
    quat.setFromAxisAngle(new THREE.Vector3(0,1,0),-a-Math.PI/2);
    matrix.compose(new THREE.Vector3(x,y,z),quat,new THREE.Vector3(.40+envelope*.40,.075+envelope*.12,.24+envelope*.25));
    puffs.setMatrixAt(i,matrix);puffs.setColorAt(i,color.set(cloudTint[bank%4]));
  }cloudRing.add(puffs);

  const drawLabel=(ctx,w,h)=>{ctx.fillStyle='#e6d2a7';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#a48453';ctx.lineWidth=6;ctx.strokeRect(12,12,w-24,h-24);ctx.textAlign='center';ctx.fillStyle='#5f5037';ctx.font='500 50px Georgia';ctx.fillText('B · 612',w/2,78);ctx.font='28px serif';ctx.fillText(tr('依依的玫瑰星球'),w/2,135);};
  const labelTex=canvasTex(512,192,drawLabel);
  registerTextTexture(labelTex,()=>drawLabel(labelTex.userData.ctx,512,192));
  const plaque=new THREE.Group();place(plaque,-.2,1.15,.03,.1);
  rod(plaque,mat.darkWood,[-.30,0,0],[-.30,.45,0],.025);rod(plaque,mat.darkWood,[.30,0,0],[.30,.45,0],.025);
  box(plaque,mat.darkWood,.96,.38,.065,0,.5,0);add(plaque,new THREE.PlaneGeometry(.91,.34),new THREE.MeshStandardMaterial({map:labelTex,roughness:.9,emissive:0x44351b,emissiveIntensity:.1}),0,.5,.035);

  // A physical landing lantern sits beside the path. It is the one familiar
  // point to return to, not a screen-space marker leading through the story.
  const beacon = new THREE.Group();
  const beaconAnchor=place(beacon,navigation.beaconPosition.x,navigation.beaconPosition.z,.015,0,root);
  beaconAnchor.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),navigation.normalAt(navigation.beaconPosition.x,navigation.beaconPosition.z));
  beaconAnchor.rotateY(2.05); // The label faces the arrival path, not the cliff.
  add(beacon,new THREE.CylinderGeometry(.23,.27,.10,32),mat.cream,0,.05,0);
  const beaconRim=add(beacon,new THREE.TorusGeometry(.232,.012,8,40),mat.gold,0,.105,0);beaconRim.rotation.x=-Math.PI/2;
  rod(beacon,mat.gold,[0,.11,0],[0,.67,0],.028,.021);
  add(beacon,new THREE.CylinderGeometry(.12,.14,.20,12),mat.amber,0,.72,0);
  add(beacon,new THREE.ConeGeometry(.18,.10,12),mat.gold,0,.88,0);
  for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5])rod(beacon,mat.gold,[Math.cos(a)*.12,.61,Math.sin(a)*.12],[Math.cos(a)*.10,.83,Math.sin(a)*.10],.009);
  const beaconGlowMaterial=new THREE.MeshBasicMaterial({color:0xffd48e,transparent:true,opacity:.42,depthWrite:false});
  const beaconHalo=add(beacon,new THREE.TorusGeometry(.20,.009,8,48),beaconGlowMaterial,0,.72,0);beaconHalo.rotation.x=Math.PI/2;
  const drawBeacon=(ctx,w,h)=>{ctx.fillStyle='#3b4940';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#d8bd82';ctx.lineWidth=5;ctx.strokeRect(5,5,w-10,h-10);ctx.fillStyle='#f3dfb6';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='500 64px serif';ctx.fillText(tr('返航信標'),w/2,h/2);};
  const beaconTexture=canvasTex(384,128,drawBeacon);registerTextTexture(beaconTexture,()=>drawBeacon(beaconTexture.userData.ctx,384,128));
  box(beacon,mat.darkWood,.43,.16,.035,0,.39,.03);
  add(beacon,new THREE.PlaneGeometry(.40,.135),new THREE.MeshStandardMaterial({map:beaconTexture,roughness:.9,emissive:0x332715,emissiveIntensity:.15}),0,.39,.049);
  const returnBeacon=add(beacon,new THREE.CylinderGeometry(.27,.27,1.0,16),new THREE.MeshBasicMaterial({visible:false}),0,.46,0);
  returnBeacon.name='planet-return-beacon';returnBeacon.userData.returnBeacon=true;

  // Merge immutable little props by material. The moving bell, petals, smoke and
  // particles stay separate, while the shed/furniture cost only a few draw calls.
  root.updateWorldMatrix(true,true);
  const batches=new Map(), rootInv=new THREE.Matrix4().copy(root.matrixWorld).invert();
  fixed.traverse(obj=>{if(!obj.isMesh)return;const geo=obj.geometry.clone();geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInv,obj.matrixWorld));const g=geo.index?geo.toNonIndexed():geo;
    if(!g.attributes.uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
    const list=batches.get(obj.material)||[];list.push(g);batches.set(obj.material,list);
  });
  root.remove(fixed);
  const nonSolidMaterials=new Set([pathMat,waterMat,rippleMat,mat.leaf]);
  for(const [material,geometries] of batches){
    const geo=mergeGeometries(geometries,false);
    if(geo){
      const mesh=add(root,geo,material);
      if(!nonSolidMaterials.has(material)&&material.visible&&!material.transparent&&material.opacity===1)occluders.push(mesh);
    }
    geometries.forEach(g=>g.dispose());
  }

  const far=new THREE.Group();far.position.copy(C).add(new THREE.Vector3(-15,10,-12).multiplyScalar(S));far.scale.setScalar(S);scene.add(far);
  ball(far,lam(0xb8ab8d,.22),0,0,0,1.15,1.05,1.15);
  for(let k=0;k<3;k++){const g=new THREE.Group();const normal=new THREE.Vector3(Math.cos(k*2.1)*.5,1,Math.sin(k*2.1)*.5).normalize();g.position.copy(normal).multiplyScalar(1.05);g.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),normal);far.add(g);rod(g,mat.wood,[0,0,0],[0,.6,0],.13,.085);ball(g,mat.leaf,0,.67,0,.34,.18,.32);}

  const state={open:0,target:0,t:0};
  const swirl=new THREE.InstancedMesh(new THREE.SphereGeometry(.035,6,4),new THREE.MeshBasicMaterial({color:0xffdaa0,transparent:true,opacity:.8}),72);swirl.visible=false;rose.add(swirl);
  const spark=Array.from({length:72},()=>({a:rnd()*Math.PI*2,r:rr(.7,2.2),y:rr(.4,2.7),s:rr(.5,1.4),speed:rr(.15,.4)}));
  const heartShape=new THREE.Shape();heartShape.moveTo(0,-.3);heartShape.bezierCurveTo(-.7,.15,-.45,.6,0,.3);heartShape.bezierCurveTo(.45,.6,.7,.15,0,-.3);
  const heart=new THREE.Mesh(new THREE.ShapeGeometry(heartShape,20),new THREE.MeshBasicMaterial({color:0xffd5a1,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));heart.position.set(0,2.35,0);heart.scale.setScalar(.5);rose.add(heart);
  const hitRose=add(rose,new THREE.CylinderGeometry(.84,.84,2.4,12),new THREE.MeshBasicMaterial({visible:false}),0,1.1,0);
  // Stable raycast proxies survive static geometry batching. Their materials are
  // invisible but the objects themselves remain visible for the quest picker.
  const targetMaterial=new THREE.MeshBasicMaterial({visible:false});
  const makeTarget=(key,x,z,y,radius,height)=>{
    const target=add(root,new THREE.CylinderGeometry(radius,radius,height,16),targetMaterial,x,topY(x,z)+y,z);
    target.name=`quest-${key}`;target.userData.questKey=key;return target;
  };
  // Attach the can's proxy to the same tilted anchor as its visible model.
  const canTarget=add(canAnchor,new THREE.CylinderGeometry(.27,.27,.42,16),targetMaterial,.025,.205,0);
  canTarget.name='quest-can';canTarget.userData.questKey='can';
  const questTargets={
    fox:makeTarget('fox',-2.35,1.05,.37,.35,.76),
    can:canTarget,
    spring:makeTarget('spring',pondX,pondZ,.10,.82,.22),
    rose:hitRose,
  };
  hitRose.userData.questKey='rose';hitRose.name='quest-rose';
  const questWater=new THREE.InstancedMesh(new THREE.SphereGeometry(.017,6,5),new THREE.MeshBasicMaterial({color:0x9cdae7,transparent:true,opacity:.75}),18);root.add(questWater);questWater.visible=false;
  const starShape=new THREE.Shape();for(let i=0;i<=10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.045:.105;const x=Math.cos(a)*r,y=Math.sin(a)*r;i?starShape.lineTo(x,y):starShape.moveTo(x,y);}
  const questStar=add(rose,new THREE.ShapeGeometry(starShape),new THREE.MeshBasicMaterial({color:0xffd482,side:THREE.DoubleSide}),0,2.1,0);questStar.visible=false;
  let questStage='meet-fox',questClock=0;
  const setQuestVisual=(stage)=>{
    questStage=stage;questClock=0;questWater.visible=false;questStar.visible=stage==='complete';
    const collected=stage==='fill-can'||stage==='water-rose'||stage==='complete';
    questTargets.can.visible=!collected;
    can.visible=stage!=='fill-can'&&stage!=='water-rose';can.rotation.set(0,0,0);canAnchor.position.copy(canHome);
    if(stage==='complete'){
      canAnchor.position.set(-.57,topY(-.57,-.35)+.37,-.35);can.rotation.z=-.56;can.rotation.y=Math.PI;
      questWater.visible=stage==='complete';
    }
  };
  const worldLocal=(x,y,z)=>root.localToWorld(new THREE.Vector3(x,y,z));
  const focusRose=()=>{root.updateWorldMatrix(true,true);return{position:worldLocal(-2.3,4.9,1.5),target:worldLocal(-1.25,4.05,-.65)};};
  const questFocus=(key)=>{
    if(key==='rose')return focusRose();
    root.updateWorldMatrix(true,true);
    const presets={fox:[[-3.8,5.1,3.1],[-2.35,topY(-2.35,1.05)+.38,1.05]],can:[[4.8,5.1,2.7],[CAN_HOME.x,topY(CAN_HOME.x,CAN_HOME.z)+.30,CAN_HOME.z]],spring:[[2.6,6.3,5.6],[pondX,topY(pondX,pondZ)+.10,pondZ]]};
    const p=presets[key];return p?{position:worldLocal(...p[0]),target:worldLocal(...p[1])}:focusRose();
  };
  return {
    root,rose,hitRose,ground,occluders,center:C,upDir:up.clone(),scale:S,prince,fox,questTargets,setQuestVisual,questFocus,navigation,returnBeacon,
    worldTop(){return rose.getWorldPosition(new THREE.Vector3());},
    // A view of the entire island, with the rose, prince, fox, pond and shed together.
    overview(){root.updateWorldMatrix(true,true);return{position:worldLocal(8.8,11.0,12.5),target:worldLocal(-.3,2.6,.2)};},
    focusRose,
    toggle(){state.target=state.target>0?0:1;state.t=0;return state.target>0;},
    isOpen:()=>state.target>0,
    setOpen(open){state.target=open?1:0;state.t=0;return !!open;},
    resetQuest(){state.target=0;state.t=0;setQuestVisual('meet-fox');},
    update(t,dt){
      beaconGlowMaterial.opacity=.38+Math.sin(t*1.6)*.10;
      beaconHalo.rotation.z=t*.18;
      questClock+=dt;
      if(questStage==='complete'){
        questWater.visible=questClock<3.1;
        can.visible=questClock<3.1;
        questStar.rotation.y=t*.6;questStar.position.y=2.1+Math.sin(t*1.7)*.07;
        if(questWater.visible){for(let i=0;i<18;i++){const k=(questClock*.8+i/18)%1;matrix.compose(new THREE.Vector3(-.82-k*.33,topY(-1.0,-.5)+.42-k*.30,-.43-k*.16),quat.identity(),new THREE.Vector3(1,1.5,1));questWater.setMatrixAt(i,matrix);}questWater.instanceMatrix.needsUpdate=true;}
      }
      state.open+=(state.target-state.open)*Math.min(1,dt*1.8);const o=state.open;
      // The bell lifts straight up, glides aside and is set down on the grass
      // beside the rose (rim on the ground); closing replays the path in reverse.
      const lift=THREE.MathUtils.smoothstep(o,0,.38),glide=THREE.MathUtils.smoothstep(o,.28,.78),land=THREE.MathUtils.smoothstep(o,.66,.995);
      const air=lift*(1-land);
      cloche.position.set(CLOCHE_REST.x*glide,THREE.MathUtils.lerp(1.75*lift,CLOCHE_REST.y,land)+.03*Math.sin(t*1.1)*air,CLOCHE_REST.z*glide);
      cloche.rotation.set(0,0,-.14*Math.sin(Math.PI*glide)*air);
      cloche.quaternion.slerp(CLOCHE_REST_ROTATION,land);
      glassMat.opacity=.055+o*.015;glassMat.emissiveIntensity=.04+o*.04;
      updatePetals(o);
      const bloomBreath=1+o*.09+Math.sin(t*1.4)*.012;bloom.scale.set(1.22*bloomBreath,bloomBreath,1.22*bloomBreath);roseGlow.intensity=(.04+o*.05)*S*S;
      for(const vo of volcanoes)for(const sp of vo.puffs){const k=(t*.12+sp.userData.ph)%1;sp.position.set(Math.sin(k*3+t*.3)*k*.19,vo.smokeHeight+k*1.25,k*.06);sp.scale.setScalar(.13+k*.4);sp.material.opacity=Math.sin(k*Math.PI)*.45;}
      cloudRing.rotation.y=t*.006;far.rotation.y=t*.035;
      swirl.visible=o>.02;heart.visible=o>.02;heart.material.opacity=o*.7;heart.rotation.y=t*.25;heart.position.y=2.5+Math.sin(t*1.4)*.08;
      if(swirl.visible){state.t+=dt;for(let i=0;i<spark.length;i++){const s=spark[i],a=s.a+state.t*s.speed;matrix.compose(new THREE.Vector3(Math.cos(a)*s.r, s.y+Math.sin(t+i)*.06,Math.sin(a)*s.r),quat.identity(),new THREE.Vector3().setScalar(s.s*o*(.75+.25*Math.sin(t*2+i))));swirl.setMatrixAt(i,matrix);}swirl.instanceMatrix.needsUpdate=true;}
    },
  };
}
