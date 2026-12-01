import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* Character studies based on Bon Ton Toys' official Miffy dress plush,
 * San-X's standing Rilakkuma product sheet, and the supplied snowy-owl photo.
 * Heads and bodies are smooth implicit sculptures. Embroidery is projected
 * onto the actual surface, so eyes and mouths cannot sink into the stuffing.
 */
const shapeCache = new Map(), materialCache = new Map();
let textile, pileHeight;
function clothTexture() {
  if (textile) return textile;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d'), image = ctx.createImageData(256, 256);
  let seed = 4012;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = (seed >>> 24) / 255;
    const weave = Math.sin(x * 2.1 + Math.sin(y * .37)) * .6;
    const v = Math.round(241 + grain * 12 + weave), i = (y * 256 + x) * 4;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v; image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  textile = new THREE.CanvasTexture(c);
  textile.wrapS = textile.wrapT = THREE.RepeatWrapping; textile.repeat.set(3, 3);
  textile.colorSpace = THREE.SRGBColorSpace;
  return textile;
}
function pileHeightTexture() {
  if(pileHeight)return pileHeight;
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d'), im=ctx.createImageData(256,256), noise=new Float32Array(256*256);
  let seed=71930;
  for(let i=0;i<noise.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;noise[i]=(seed>>>24)/255;}
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    // Short correlated fibres, with a separate linear height signal.
    const h=(noise[y*256+x]*.5+noise[((y+1)%256)*256+x]*.3+noise[((y+2)%256)*256+x]*.2);
    const v=Math.round(35+h*190),i=(y*256+x)*4;
    im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);pileHeight=new THREE.CanvasTexture(c);pileHeight.wrapS=pileHeight.wrapT=THREE.RepeatWrapping;pileHeight.repeat.set(2.5,2.5);
  return pileHeight;
}
function fabric(color, stitch = false) {
  const key = `${color}:${stitch}`;
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshPhysicalMaterial({
    color, map: clothTexture(), bumpMap: pileHeightTexture(), bumpScale: stitch ? .00020 : .00125,
    roughness: .94, metalness: 0, sheen: stitch ? .12 : .45,
    sheenColor: new THREE.Color(0xffffff), sheenRoughness: .9,
  }));
  materialCache.get(key).userData.pile = !stitch;
  return materialCache.get(key);
}
const smoothMin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * .25;
};
function ellipsoid(x, y, z, rx, ry, rz) {
  const k0 = Math.sqrt(x*x/(rx*rx) + y*y/(ry*ry) + z*z/(rz*rz));
  const k1 = Math.sqrt(x*x/(rx**4) + y*y/(ry**4) + z*z/(rz**4));
  return k0 < 1e-8 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
}
function superEllipsoid(x, y, z, rx, ry, rz, n = 2.35) {
  return (Math.pow((Math.abs(x)/rx)**n + (Math.abs(y)/ry)**n + (Math.abs(z)/rz)**n, 1/n) - 1) * Math.min(rx,ry,rz);
}
function sculpt(key, sdf, center, size, resolution = 88) {
  if (shapeCache.has(key)) return shapeCache.get(key);
  const field = new MarchingCubes(resolution, undefined, false, false, 100000);
  field.isolation = 0;
  for (let z = 0; z < resolution; z++) for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
    const xx = center[0] + (x / resolution - .5) * size;
    const yy = center[1] + (y / resolution - .5) * size;
    const zz = center[2] + (z / resolution - .5) * size;
    field.field[x + y * resolution + z * resolution * resolution] = -sdf(xx, yy, zz);
  }
  field.update();
  const geometry = new THREE.BufferGeometry();
  const positions = field.geometry.attributes.position.array.slice(0, field.count * 3);
  const normals = field.geometry.attributes.normal.array.slice(0, field.count * 3);
  const uvs = new Float32Array(field.count * 2);
  for (let i = 0; i < field.count; i++) {
    positions[i*3] = center[0] + positions[i*3] * size / 2;
    positions[i*3+1] = center[1] + positions[i*3+1] * size / 2;
    positions[i*3+2] = center[2] + positions[i*3+2] * size / 2;
    uvs[i*2] = positions[i*3] * 3.5 + positions[i*3+2] * 2.3;
    uvs[i*2+1] = positions[i*3+1] * 4.3;
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals,3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs,2));
  geometry.computeBoundingSphere(); geometry.userData.shared = true;
  field.geometry.dispose(); shapeCache.set(key, geometry); return geometry;
}
function mesh(parent, geometry, material, position = [0,0,0], rotation = [0,0,0], scale = [1,1,1]) {
  const m = new THREE.Mesh(geometry, material); m.position.fromArray(position); m.rotation.set(...rotation); m.scale.fromArray(scale);
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function group(parent, position = [0,0,0]) { const g = new THREE.Group(); g.position.fromArray(position); parent.add(g); return g; }
function ball(parent, material, position, scale, rotation = [0,0,0]) {
  const geo = new THREE.SphereGeometry(1, 40, 28); return mesh(parent,geo,material,position,rotation,scale);
}
// Find the frontmost zero of the same signed-distance field used to sculpt.
function front(sdf, x, y) {
  let outside = .23;
  for (let z = .225; z >= -.23; z -= .005) {
    if (sdf(x,y,z) <= 0) {
      let inside = z;
      for (let k = 0; k < 17; k++) { const mid = (inside + outside) / 2; if (sdf(x,y,mid) <= 0) inside = mid; else outside = mid; }
      return (inside + outside) / 2;
    }
    outside = z;
  }
  return 0;
}
function patch(parent, sdf, material, shape, lift = .0008) {
  const geo = new THREE.ShapeGeometry(shape, 32), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, front(sdf,p.getX(i),p.getY(i)) + lift);
  geo.computeVertexNormals();
  const m = mesh(parent,geo,material); m.castShadow = false; m.receiveShadow = false; return m;
}
function ovalPatch(parent,sdf,material,x,y,rx,ry,angle=0,lift=.0008) {
  // Interior vertices matter: a boundary-only triangulation would form flat
  // chords under the curved face and hide the middle of the embroidered patch.
  const segments=48, rings=Math.max(3,Math.ceil(Math.max(rx,ry)/.003));
  const pos=[x,y,front(sdf,x,y)+lift], uv=[.5,.5], indices=[];
  for(let ring=1;ring<=rings;ring++)for(let i=0;i<segments;i++) {
    const a=i*Math.PI*2/segments, r=ring/rings, xx=Math.cos(a)*rx*r, yy=Math.sin(a)*ry*r;
    const px=x+xx*Math.cos(angle)-yy*Math.sin(angle), py=y+xx*Math.sin(angle)+yy*Math.cos(angle);
    pos.push(px,py,front(sdf,px,py)+lift);uv.push(.5+Math.cos(a)*r*.5,.5+Math.sin(a)*r*.5);
  }
  for(let i=0;i<segments;i++)indices.push(0,1+i,1+(i+1)%segments);
  for(let ring=1;ring<rings;ring++)for(let i=0;i<segments;i++) {
    const a=1+(ring-1)*segments+i,b=1+(ring-1)*segments+(i+1)%segments,c=1+ring*segments+i,d=1+ring*segments+(i+1)%segments;
    indices.push(a,c,b,b,c,d);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  const m=mesh(parent,g,material);m.castShadow=false;m.receiveShadow=false;return m;
}
function stitchLine(parent,sdf,material,points,width=.003,lift=.001) {
  // A shallow cloth ribbon follows the face, with softly rounded end caps.
  const curve = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],p[1],0)));
  const shape=new THREE.Shape(), left=[], right=[];
  for(let i=0;i<=30;i++) {
    const p=curve.getPoint(i/30), t=curve.getTangent(i/30), nx=-t.y*width/2, ny=t.x*width/2;
    left.push([p.x+nx,p.y+ny]);right.push([p.x-nx,p.y-ny]);
  }
  shape.moveTo(...left[0]);left.slice(1).forEach(p=>shape.lineTo(...p));right.reverse().forEach(p=>shape.lineTo(...p));shape.closePath();
  patch(parent,sdf,material,shape,lift);
  for(const p of [points[0],points[points.length-1]])ovalPatch(parent,sdf,material,p[0],p[1],width/2,width/2,0,lift);
}
function plushSeam(parent,sdf,material,points,width=.00065) {
  // A tiny, tone-on-tone thread line; never a painted dark contour.
  return stitchLine(parent,sdf,material,points,width,.00065);
}
function safetyEye(parent,sdf,x,y,radius) {
  // One shallow convex surface, with a narrow olive iris woven around a broad
  // black pupil. A single cap avoids both the flat decal and stacked-eye look.
  const rings=28,segments=64,position=[],uv=[],colors=[],indices=[];
  const black=new THREE.Color(0x111611),olive=new THREE.Color(0x77754b),rim=new THREE.Color(0x353c2a);
  for(let ring=0;ring<=rings;ring++)for(let i=0;i<segments;i++) {
    const r=ring/rings,a=i*Math.PI*2/segments,px=x+Math.cos(a)*r*radius,py=y+Math.sin(a)*r*radius;
    position.push(px,py,front(sdf,px,py)+.0011+.0058*(1-r*r));uv.push(.5+Math.cos(a)*r*.5,.5+Math.sin(a)*r*.5);
    const c=r<.84?black:r>.965?rim:olive;colors.push(c.r,c.g,c.b);
  }
  for(let ring=0;ring<rings;ring++)for(let i=0;i<segments;i++) {
    const a=ring*segments+i,b=ring*segments+(i+1)%segments,c=a+segments,d=b+segments;
    indices.push(a,c,b,b,c,d);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(new Float32Array(position.length),3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  if(!materialCache.has('owl-safety-eye'))materialCache.set('owl-safety-eye',new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.36,metalness:0,clearcoat:.12,clearcoatRoughness:.5}));
  const eye=mesh(parent,g,materialCache.get('owl-safety-eye'));eye.castShadow=false;eye.receiveShadow=false;
}
function batch(root, excluded = null) {
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert(), buckets=new Map(), original=[];
  const visit=o=>{
    if(o===excluded)return;
    if(o.isMesh){
      let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,o.matrixWorld));
      const key=`${o.material.uuid}:${o.castShadow}:${o.receiveShadow}`;
      if(!buckets.has(key))buckets.set(key,{material:o.material,cast:o.castShadow,receive:o.receiveShadow,geometries:[]});
      buckets.get(key).geometries.push(g); original.push(o);
    }
    o.children.forEach(visit);
  };
  root.children.forEach(visit);
  for(const {material,cast,receive,geometries} of buckets.values()) {
    const combined=mergeGeometries(geometries,false);
    if(combined){const m=mesh(root,combined,material);m.castShadow=cast;m.receiveShadow=receive;}
    geometries.forEach(g=>g.dispose());
  }
  original.forEach(o=>{o.removeFromParent();if(!o.geometry.userData.shared)o.geometry.dispose();});
}

function miffy(root,toy,variant) {
  const white=fabric(0xfffcf4), black=fabric(0x161718,true), orange=fabric(variant.dress??0xf27630);
  // Ears are full, softly tapered lobes continuously blended into the head.
  const headSdf=(x,y,z)=>{
    let d=ellipsoid(x,y,z,.121,.107,.100);
    for(const side of [-1,1]) {
      const xx=x-side*.049-side*Math.max(0,y-.08)*.055;
      d=smoothMin(d,ellipsoid(xx,y-.132,z+.003,.0375,.098,.037),.017);
    }
    return d;
  };
  const head=group(root,[0,.311,0]);toy.head=head;
  const headSkin=mesh(head,sculpt('miffy-head-v3',headSdf,[0,.06,0],.42,100),white);
  headSkin.userData.pileMask=p=>p.z>0&&((Math.abs(Math.abs(p.x)-.052)<.012&&Math.abs(p.y+.024)<.015)||(Math.abs(p.x)<.017&&p.y>-.067&&p.y<-.037));
  // Facial proportions measured against the official 24 cm dress plush.
  for(const s of [-1,1])ovalPatch(head,headSdf,black,s*.052,-.024,.0072,.010);
  stitchLine(head,headSdf,black,[[-.012,-.043],[0,-.052],[.012,-.061]],.0041);
  stitchLine(head,headSdf,black,[[.012,-.043],[0,-.052],[-.012,-.061]],.0041,.0013);
  // Rounded, padded A-line cloth body. No narrow waist or cylindrical toy arms.
  const bodySdf=(x,y,z)=>{
    const t=THREE.MathUtils.clamp((y-.06)/.18,0,1);
    let d=superEllipsoid(x,y-.14,z,.112-.035*t,.095,.071,3.1);
    for(const side of [-1,1]) {
      const xx=x-side*.101, yy=y-.184, a=side*.62;
      d=smoothMin(d,ellipsoid(xx*Math.cos(a)+yy*Math.sin(a),-xx*Math.sin(a)+yy*Math.cos(a),z,.031,.039,.035),.024);
    }
    return d;
  };
  mesh(root,sculpt(`miffy-dress-v4`,bodySdf,[0,.14,0],.30,82),orange);
  for(const s of [-1,1]) {
    ball(root,white,[s*.052,.035,.015],[.047,.036,.055]);
    ball(root,white,[s*.126,.162,.008],[.031,.029,.031],[0,0,s*.68]);
  }
  // A soft neck insert closes the cloth joint; the face stays unobstructed.
  ball(root,white,[0,.227,-.005],[.050,.026,.056]);
  return head;
}

function rilakkuma(root,toy,variant) {
  const brown=fabric(0xb68144), cream=fabric(0xfff5dc), yellow=fabric(0xe7bb35), black=fabric(0x25201b,true), seam=fabric(0xa97b45,true);
  const headSdf=(x,y,z)=>{
    // An oval stuffed cushion with full lower cheeks, rather than a box head.
    let d=ellipsoid(x,y,z,.153,.110,.110);
    d=smoothMin(d,ellipsoid(x,y+.027,z+.001,.149,.087,.108),.027);
    for(const s of [-1,1])d=smoothMin(d,ellipsoid(x-s*.120,y-.098,z+.013,.044,.045,.032),.011);
    return d;
  };
  const head=group(root,[0,.313,0]);toy.head=head;
  const headSkin=mesh(head,sculpt('rilakkuma-head-v5',headSdf,[0,.02,0],.40,104),brown);
  headSkin.userData.pileDensity=1.35;headSkin.userData.pileLength=1.25;
  headSkin.userData.pileMask=p=>p.z>0&&((p.x/.056)**2+((p.y+.046)/.036)**2<1||(Math.abs(Math.abs(p.x)-.068)<.013&&Math.abs(p.y+.024)<.014)||(Math.abs(Math.abs(p.x)-.120)<.031&&Math.abs(p.y-.101)<.033));
  for(const s of [-1,1]) {
    ovalPatch(head,headSdf,yellow,s*.120,.101,.028,.029,0,.001);
    ovalPatch(head,headSdf,black,s*.068,-.024,.0094,.0101,0,.001);
    plushSeam(head,headSdf,seam,[[s*.140,.043],[s*.148,.014],[s*.147,-.016],[s*.135,-.052]],.00065);
  }
  ovalPatch(head,headSdf,fabric(0xeee1bf,true),0,-.046,.0537,.0341,0,.0009);
  ovalPatch(head,headSdf,cream,0,-.046,.052,.0325,0,.0015);
  ovalPatch(head,headSdf,black,0,-.034,.010,.0071,0,.0020);
  stitchLine(head,headSdf,black,[[0,-.039],[0,-.051]],.0031,.0021);
  stitchLine(head,headSdf,black,[[-.013,-.060],[-.006,-.058],[0,-.050],[.006,-.058],[.013,-.060]],.0031,.0021);
  const bodySdf=(x,y,z)=>{
    let d=ellipsoid(x,y-.126,z,.111,.121,.086);
    for(const s of [-1,1]) {
      d=smoothMin(d,ellipsoid(x-s*.061,y-.042,z-.043,.052,.042,.063),.016);
      const xx=x-s*.115, yy=y-.157, a=s*.36;
      d=smoothMin(d,ellipsoid(xx*Math.cos(a)+yy*Math.sin(a),-xx*Math.sin(a)+yy*Math.cos(a),z+.003,.040,.060,.042),.024);
    }
    return d;
  };
  const bodySkin=mesh(root,sculpt('rilakkuma-body-v5',bodySdf,[0,.13,0],.37,96),brown);
  bodySkin.userData.pileDensity=1.3;bodySkin.userData.pileLength=1.25;
  bodySkin.userData.pileMask=p=>p.z>0&&((p.x/.070)**2+((p.y-.127)/.071)**2<1||(Math.abs(Math.abs(p.x)-.061)<.032&&Math.abs(p.y-.035)<.027));
  ovalPatch(root,bodySdf,fabric(0xeee1bf,true),0,.127,.0697,.0695,0,.0008);
  ovalPatch(root,bodySdf,cream,0,.127,.068,.068,0,.0014);
  for(const s of [-1,1])ovalPatch(root,bodySdf,yellow,s*.061,.034,.030,.024,0,.0012);
  ball(root,brown,[0,.088,-.082],[.025,.024,.020]);
  // The holiday colour is confined to a narrow, soft scarf below the face.
  const scarf=fabric(variant.accCol??0xa33e35);
  const collar=mesh(root,new THREE.TorusGeometry(.082,.009,16,64),scarf,[0,.218,0],[Math.PI/2,0,0],[1,.92,1]);
  collar.castShadow=true;
  const ribbonPosition=[],ribbonUv=[],ribbonIndex=[];
  for(let row=0;row<=24;row++)for(let col=0;col<=8;col++) {
    const t=row/24,u=col/8-.5,cy=.217-.066*t,cx=.087+.006*Math.sin(t*2.6),px=cx+u*.026;
    ribbonPosition.push(px,cy,front(bodySdf,px,cy)+.004+.0015*Math.cos(u*5));ribbonUv.push(col/8,row/24);
  }
  for(let row=0;row<24;row++)for(let col=0;col<8;col++){const i=row*9+col;ribbonIndex.push(i,i+9,i+1,i+1,i+9,i+10);}
  const ribbonGeometry=new THREE.BufferGeometry();ribbonGeometry.setAttribute('position',new THREE.Float32BufferAttribute(ribbonPosition,3));ribbonGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(ribbonUv,2));ribbonGeometry.setIndex(ribbonIndex);ribbonGeometry.computeVertexNormals();
  mesh(root,ribbonGeometry,scarf);
  return head;
}

function snowyOwl(root,toy) {
  const ivory=fabric(0xf2eddf), dark=fabric(0x25291f,true), beakMat=fabric(0x41443c,true);
  // Broad round upper stuffing and a short tucked-in belly form one continuous
  // plush. Shallow feather discs blend into the head instead of sitting on it.
  const bodySdf=(x,y,z)=>{
    let d=ellipsoid(x,y-.058,z,.160,.151,.136);
    d=smoothMin(d,ellipsoid(x,y+.066,z-.004,.139,.137,.127),.055);
    d=smoothMin(d,ellipsoid(x,y+.043,z-.081,.119,.112,.059),.037);
    for(const s of [-1,1])d=smoothMin(d,ellipsoid(x-s*.061,y-.072,z-.102,.074,.083,.043),.027);
    return d;
  };
  const head=group(root,[0,.211,0]);toy.head=head;
  const skinGeometry=sculpt('snowy-owl-v6',bodySdf,[0,.008,0],.49,108);
  if(!skinGeometry.hasAttribute('color')) {
    const p=skinGeometry.attributes.position,colors=new Float32Array(p.count*3),bodyColor=new THREE.Color(0xf2eddf),faceColor=new THREE.Color(0xfffefa),color=new THREE.Color();
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const disc=Math.min(((x-.061)/.074)**2+((y-.075)/.083)**2,((x+.061)/.074)**2+((y-.075)/.083)**2);
      // Feather-soft colour transitions follow the two real disc lobes. Their
      // central dip reads as a gentle V without adding a painted outline.
      const featherEdge=1-THREE.MathUtils.smoothstep(disc,.82,1.13),frontOnly=THREE.MathUtils.smoothstep(z,.075,.104);
      color.copy(bodyColor).lerp(faceColor,featherEdge*frontOnly);color.toArray(colors,i*3);
    }
    skinGeometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  }
  if(!materialCache.has('snowy-owl-disc-fabric')) {
    const m=fabric(0xffffff).clone();m.vertexColors=true;m.userData.pile=true;materialCache.set('snowy-owl-disc-fabric',m);
  }
  const headSkin=mesh(head,skinGeometry,materialCache.get('snowy-owl-disc-fabric'));
  headSkin.userData.pileDensity=1.85;headSkin.userData.pileLength=1.8;
  headSkin.userData.pileMask=p=>p.z>0&&((((Math.abs(p.x)-.061)/.029)**2+((p.y-.075)/.029)**2<1)||(Math.abs(p.x)<.012&&p.y>-.010&&p.y<.045));
  for(const s of [-1,1]) {
    safetyEye(head,bodySdf,s*.061,.075,.028);
  }
  // Short scalloped feather tips, spaced clear of the eyes like the photograph.
  for(const [y,n,step] of [[.184,3,.030],[.161,4,.031],[.138,5,.029]]) {
    for(let i=0;i<n;i++) {
      const x=(i-(n-1)/2)*step;
      stitchLine(head,bodySdf,dark,[[x-.0058,y-.001],[x,y+.0028],[x+.0058,y-.001]],.0037,.0013);
    }
  }
  // Small hooked fabric beak, its wide root tucked into the facial feather V.
  const bz=front(bodySdf,0,.022);
  const beakSdf=(x,y,z)=>{
    const t=THREE.MathUtils.clamp((.044-y)/.040,0,1), width=.010*(1-t*.65);
    return ellipsoid(x,y-.023,z-(bz+.004+Math.sin(t*Math.PI)*.007),width,.022,.009);
  };
  mesh(head,sculpt('owl-beak-v5',beakSdf,[0,.023,bz+.008],.075,48),beakMat).castShadow=false;
  for(const [x,y,a] of [[-.010,-.052,-.20],[.007,-.076,.25],[-.003,-.096,-.12]])ovalPatch(head,bodySdf,dark,x,y,.0034,.0085,a,.0014);
  for(const s of [-1,1]) {
    // Thick, downward-turned little wings sit close to the upper belly.
    const wingSdf=(x,y,z)=>ellipsoid(x,y,z,.042,.058,.043);
    const wing=mesh(head,sculpt('owl-wing-v5',wingSdf,[0,0,0],.18,56),ivory,[s*.152,.012,-.009],[0,-s*.10,s*.60]);
    wing.userData.pileDensity=1.8;wing.userData.pileLength=1.8;
    // The reference's feet disappear under the belly pile.
    ball(root,ivory,[s*.048,.018,.014],[.027,.018,.031]);
  }
  return head;
}

function addShortPile(root) {
  const sources=[];root.traverse(o=>{if(o.isMesh&&o.material.userData.pile&&(o.geometry.userData.shared||o.geometry.type==='SphereGeometry'))sources.push(o);});
  let seed=391201;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),normal=new THREE.Vector3(),base=new THREE.Vector3(),tip=new THREE.Vector3(),tangent=new THREE.Vector3(),bitangent=new THREE.Vector3();
  for(const source of sources) {
    source.updateMatrix();const p=source.geometry.attributes.position,n=source.geometry.attributes.normal,index=source.geometry.index,nm=new THREE.Matrix3().getNormalMatrix(source.matrix);
    const box=new THREE.Box3().setFromBufferAttribute(p).applyMatrix4(source.matrix),sz=box.getSize(new THREE.Vector3());
    const density=source.userData.pileDensity??1.1, lengthScale=source.userData.pileLength??1;
    const count=Math.min(16000,Math.max(500,Math.round((sz.x*sz.y+sz.y*sz.z+sz.x*sz.z)*48000*density)));
    const positions=[],normals=[],uvs=[],triangleCount=(index?index.count:p.count)/3;
    for(let i=0;i<count;i++) {
      const tri=Math.floor(random()*triangleCount)*3,ia=index?index.getX(tri):tri,ib=index?index.getX(tri+1):tri+1,ic=index?index.getX(tri+2):tri+2;
      let u=random(),v=random();if(u+v>1){u=1-u;v=1-v;}
      a.fromBufferAttribute(p,ia).applyMatrix4(source.matrix);b.fromBufferAttribute(p,ib).applyMatrix4(source.matrix);c.fromBufferAttribute(p,ic).applyMatrix4(source.matrix);
      base.copy(a).multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v);
      if(source.userData.pileMask?.(base))continue;
      normal.fromBufferAttribute(n,ia).multiplyScalar(1-u-v);a.fromBufferAttribute(n,ib);normal.addScaledVector(a,u);a.fromBufferAttribute(n,ic);normal.addScaledVector(a,v).applyMatrix3(nm).normalize();
      tangent.set(random()-.5,random()-.5,random()-.5).cross(normal).normalize();bitangent.crossVectors(normal,tangent).normalize();
      const length=(.0008+random()*.0012)*lengthScale,width=.00015*Math.sqrt(lengthScale);tip.copy(base).addScaledVector(normal,length).addScaledVector(tangent,(random()-.5)*.0007*lengthScale);
      for(const side of [tangent,bitangent]) {
        a.copy(base).addScaledVector(side,-width);b.copy(base).addScaledVector(side,width);
        for(const q of [a,b,tip]){positions.push(q.x,q.y,q.z);normals.push(normal.x,normal.y,normal.z);uvs.push(0,0);}
      }
    }
    const key=`pile:${source.material.color.getHexString()}`;
    if(!materialCache.has(key)) {
      const pile=new THREE.MeshPhysicalMaterial({color:source.material.color,roughness:1,sheen:.65,sheenRoughness:.9,sheenColor:new THREE.Color(0xffffff),side:THREE.DoubleSide,transparent:true,opacity:.86,depthWrite:false});
      // These crossed cards carry the stuffed surface's outward normal, not
      // the card plane's normal. Both faces must use that same diffuse light.
      // Three's usual back-face flip otherwise makes alternate fibres black.
      pile.forceSinglePass=true;
      pile.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;','// Pile keeps its parent surface normal on both sides.'));
      };
      pile.customProgramCacheKey=()=> 'plush-pile-outward-normal-v1';
      materialCache.set(key,pile);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    const fur=mesh(source.parent,g,materialCache.get(key));fur.castShadow=false;fur.receiveShadow=false;
  }
}

export function createPlush(kind,toy,variant={}) {
  const root=new THREE.Group();
  root.name=kind==='bunny'?'Miffy · 米菲兔':kind==='bear'?'Rilakkuma · 輕鬆熊':'依依的雪鴞';
  const head=kind==='bunny'?miffy(root,toy,variant):kind==='bear'?rilakkuma(root,toy,variant):snowyOwl(root,toy);
  addShortPile(root);batch(head);batch(root,head);
  // The cabin shadow map covers a much larger scene than these miniature faces.
  // Keep their ground shadows, but avoid coarse self-shadowing over embroidery.
  root.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
  return root;
}
