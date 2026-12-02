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
function owlEye(parent,sdf,x,y,radius,faceSurface=null) {
  // A shallow amber safety eye, nestled into the sculpted socket. The iris is
  // a real continuous cap; neither a black button nor a stack of glass balls.
  const rings=16,segments=48,position=[],uv=[],colors=[],indices=[];
  const pupil=new THREE.Color(0x070a07),amber=new THREE.Color(0x9c7434),inner=new THREE.Color(0x68532d),rim=new THREE.Color(0x3d4030),color=new THREE.Color();
  const surface=(px,py)=>{
    const r2=((px-x)/radius)**2+((py-y)/radius)**2;
    return (faceSurface?faceSurface(px,py):front(sdf,px,py))+.0012+.0030*Math.max(0,1-r2);
  };
  for(let ring=0;ring<=rings;ring++)for(let i=0;i<segments;i++) {
    const r=ring/rings,a=i*Math.PI*2/segments,px=x+Math.cos(a)*r*radius,py=y+Math.sin(a)*r*radius;
    position.push(px,py,surface(px,py));uv.push(.5+Math.cos(a)*r*.5,.5+Math.sin(a)*r*.5);
    if(r<.84)color.copy(pupil);
    else {
      const radial=THREE.MathUtils.smoothstep(r,.84,.90),fleck=.07*Math.sin(a*39+.6*Math.sin(a*13));
      color.copy(inner).lerp(amber,THREE.MathUtils.clamp(radial+fleck,0,1));
      color.lerp(rim,THREE.MathUtils.smoothstep(r,.93,1));
    }
    colors.push(color.r,color.g,color.b);
  }
  for(let ring=0;ring<rings;ring++)for(let i=0;i<segments;i++) {
    const a=ring*segments+i,b=ring*segments+(i+1)%segments,c=a+segments,d=b+segments;
    indices.push(a,c,b,b,c,d);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  const key='owl-amber-eye-v5';
  if(!materialCache.has(key))materialCache.set(key,new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.67,metalness:0,specularIntensity:.055,clearcoat:0}));
  const eye=mesh(parent,g,materialCache.get(key));eye.castShadow=false;eye.receiveShadow=false;
  // A restrained, soft catchlight remains legible in the dark cabin lighting.
  const glintKey='owl-eye-catchlight';
  if(!materialCache.has(glintKey))materialCache.set(glintKey,new THREE.MeshBasicMaterial({color:0xfffcec,transparent:true,opacity:.72,depthWrite:false}));
  const glint=new THREE.CircleGeometry(1,24),gp=glint.attributes.position;
  for(let i=0;i<gp.count;i++) {
    const px=x-.0052+gp.getX(i)*.00165,py=y+.0060+gp.getY(i)*.0019;
    gp.setXYZ(i,px,py,surface(px,py)+.0003);
  }
  glint.computeVertexNormals();const highlight=mesh(parent,glint,materialCache.get(glintKey));highlight.castShadow=false;highlight.receiveShadow=false;
}

// A snowy owl has a continuous white face. This field only combs the nap;
// there is no separate heart-shaped pad or contrasting facial outline.
const owlFaceWeight=(x,y)=>Math.exp(-((x/.112)**4+((y-.098)/.091)**4));
const owlFeatherSpots=[
  [.004,.207,.010,.006,-.1],[-.027,.191,.011,.007,-.28],[.033,.190,.010,.007,.22],
  [-.055,.172,.012,.007,-.37],[.007,.174,.011,.008,.16],[.066,.168,.012,.006,.36],
  [-.037,.153,.011,.008,-.19],[.039,.150,.010,.008,.24],[-.002,.136,.010,.009,-.12],
  [-.111,.133,.005,.008,-.4],[.116,.111,.005,.009,.3],
  [-.006,.002,.005,.011,-.12],[.012,-.056,.006,.012,.14],[-.010,-.074,.006,.009,-.30],
];
const owlIvory=new THREE.Color(0xf7f4eb),owlWhite=new THREE.Color(0xfffdf5),owlInk=new THREE.Color(0x42443d);
function owlDye(x,y,z,out=new THREE.Color()) {
  const frontness=THREE.MathUtils.smoothstep(z,.012,.060);
  out.copy(owlIvory).lerp(owlWhite,owlFaceWeight(x,y)*frontness*.55);
  let ink=0;
  for(const [px,py,rx,ry,a] of owlFeatherSpots) {
    const dx=x-px,dy=y-py,xx=(dx*Math.cos(a)+dy*Math.sin(a))/rx,yy=(-dx*Math.sin(a)+dy*Math.cos(a))/ry;
    const angle=Math.atan2(yy,xx),r=Math.hypot(xx,yy);
    const edge=.91+.10*Math.sin(angle*3+py*43)+.075*Math.cos(angle*7+px*53);
    if(r<1.25)ink=Math.max(ink,(1-THREE.MathUtils.smoothstep(edge-.34,edge+.23,r))*(.85+.12*Math.sin(x*1391+y*823)**2));
  }
  // Dye both the cloth and the strands: crown markings stay visible through
  // the pale nap and break into tiny fibres instead of smooth painted dots.
  out.lerp(owlInk,ink*frontness);
  return out;
}
function owlCloth(key,color=0xffffff,vertexColors=false) {
  if(!materialCache.has(key)) {
    const m=fabric(color).clone();m.vertexColors=vertexColors;m.userData.pile=false;
    m.roughness=1;m.sheen=.6;m.bumpScale=.0008;materialCache.set(key,m);
  }
  return materialCache.get(key);
}
function owlPlumage(source,{count=14000,length=.011,dye=owlDye,face=false,mask=null,seed=190612}={}) {
  // Curved, combed fibres are long enough to soften the silhouette. Each tuft
  // is four tiny triangles; all share one outward normal to avoid dark backs.
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  source.updateMatrix();
  const p=source.geometry.attributes.position,n=source.geometry.attributes.normal,index=source.geometry.index,nm=new THREE.Matrix3().getNormalMatrix(source.matrix);
  const triangleCount=(index?index.count:p.count)/3,positions=[],normals=[],colors=[],uvs=[];
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),base=new THREE.Vector3(),normal=new THREE.Vector3(),groom=new THREE.Vector3(),across=new THREE.Vector3(),color=new THREE.Color();
  const areas=new Float64Array(triangleCount);let totalArea=0;
  for(let t=0;t<triangleCount;t++) {
    const j=t*3;a.fromBufferAttribute(p,index?index.getX(j):j).applyMatrix4(source.matrix);b.fromBufferAttribute(p,index?index.getX(j+1):j+1).applyMatrix4(source.matrix);c.fromBufferAttribute(p,index?index.getX(j+2):j+2).applyMatrix4(source.matrix);
    totalArea+=b.sub(a).cross(c.sub(a)).length();areas[t]=totalArea;
  }
  for(let i=0;i<count;i++) {
    const wanted=random()*totalArea;let lo=0,hi=triangleCount-1;
    while(lo<hi){const mid=(lo+hi)>>1;if(areas[mid]<wanted)lo=mid+1;else hi=mid;}
    const tri=lo*3,ia=index?index.getX(tri):tri,ib=index?index.getX(tri+1):tri+1,ic=index?index.getX(tri+2):tri+2;
    let u=random(),v=random();if(u+v>1){u=1-u;v=1-v;}
    a.fromBufferAttribute(p,ia).applyMatrix4(source.matrix);b.fromBufferAttribute(p,ib).applyMatrix4(source.matrix);c.fromBufferAttribute(p,ic).applyMatrix4(source.matrix);
    base.copy(a).multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v);
    if(mask?.(base))continue;
    const isFace=face&&base.z>.055&&base.y>.0&&base.y<.170&&owlFaceWeight(base.x,base.y)>.35;
    if(face&&base.z>.05&&((((Math.abs(base.x)-.052)/.025)**2+((base.y-.105)/.025)**2<1.02)||(Math.abs(base.x)<.009&&base.y>.047&&base.y<.091)))continue;
    normal.fromBufferAttribute(n,ia).multiplyScalar(1-u-v);a.fromBufferAttribute(n,ib);normal.addScaledVector(a,u);a.fromBufferAttribute(n,ic);normal.addScaledVector(a,v).applyMatrix3(nm).normalize();
    if(isFace) {
      groom.set(base.x-(Math.sign(base.x)||1)*.052,base.y-.105,0);
      // Above the sockets the eyebrow fibres sweep gently toward the bridge.
      if(base.y>.122)groom.set(-base.x*.70,.055,0);
    }
    else if(base.y>.055)groom.set(random()-.5,random()-.35,random()-.5);
    else groom.set((random()-.5)*.24,-1,(random()-.5)*.18);
    groom.addScaledVector(normal,-groom.dot(normal));
    if(groom.lengthSq()<.001)groom.set(1,0,0).cross(normal);
    groom.normalize();across.crossVectors(normal,groom).normalize();
    const crown=!isFace&&base.y>.055;
    const len=length*(.55+random()*.75)*(isFace?.80:crown?1.30:1),width=.00040+random()*.00030;
    const puff=isFace?.44:crown?.96:.52;
    const points=[];
    for(const [t,w] of [[0,1],[.53,.70],[1,0]]) {
      const center=base.clone().addScaledVector(normal,.0003+len*puff*Math.sin(t*Math.PI*.52)).addScaledVector(groom,len*t*(isFace?.85:crown?.24:.70));
      for(const sign of [-1,1])points.push(center.clone().addScaledVector(across,width*w*sign));
    }
    dye(base.x,base.y,base.z,color);
    color.multiplyScalar(.975+random()*.045);
    for(const j of [0,1,2,1,3,2,2,3,4,3,5,4]) {positions.push(...points[j].toArray());normals.push(normal.x,normal.y,normal.z);colors.push(color.r,color.g,color.b);uvs.push(j<4?j%2:.5,j<2?0:j<4?.53:1);}
  }
  const key='owl-combed-plumage-v3';
  if(!materialCache.has(key)) {
    const texels=new Uint8Array(32*32*4);
    for(let y=0;y<32;y++)for(let x=0;x<32;x++){const value=Math.round(255*Math.sin(Math.PI*x/31)**.7*(1-.35*y/31)),i=(y*32+x)*4;texels[i]=texels[i+1]=texels[i+2]=value;texels[i+3]=255;}
    const alpha=new THREE.DataTexture(texels,32,32);alpha.needsUpdate=true;alpha.magFilter=alpha.minFilter=THREE.LinearFilter;
    const m=new THREE.MeshPhysicalMaterial({vertexColors:true,alphaMap:alpha,roughness:1,sheen:.7,sheenRoughness:1,specularIntensity:.18,side:THREE.DoubleSide,transparent:true,opacity:.91,depthWrite:false});
    m.forceSinglePass=true;
    m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;','// Feather nap retains its outward surface normal.'));};
    m.customProgramCacheKey=()=> 'owl-combed-nap-outward-normal-v3';materialCache.set(key,m);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  const fur=mesh(source.parent,geometry,materialCache.get(key));fur.castShadow=false;fur.receiveShadow=false;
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
  // Procedural fallback, guided by the supplied snowy-owl reference. The round
  // head and short pear-shaped belly retain a soft neck, with one continuous
  // skin surface so the face cannot read as an attached barn-owl heart mask.
  const bodySdf=(x,y,z)=>{
    let d=ellipsoid(x,y-.105,z,.136,.115,.112);
    d=smoothMin(d,ellipsoid(x,y+.067,z-.001,.146,.127,.108),.017);
    const sockets=.0080*Math.exp(-(((Math.abs(x)-.052)/.028)**2+((y-.105)/.031)**2));
    const brow=.0045*Math.exp(-(((Math.abs(x)-.035)/.040)**2+((y-.139)/.022)**2));
    return d+(sockets-brow)*THREE.MathUtils.smoothstep(z,.035,.080);
  };
  const head=group(root,[0,.204,0]);toy.head=head;
  const skinGeometry=sculpt('snowy-owl-reference-v12',bodySdf,[0,.010,0],.47,84);
  if(!skinGeometry.hasAttribute('color')) {
    const p=skinGeometry.attributes.position,colors=new Float32Array(p.count*3),color=new THREE.Color();
    for(let i=0;i<p.count;i++)owlDye(p.getX(i),p.getY(i),p.getZ(i),color).toArray(colors,i*3);
    skinGeometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  }
  const skin=mesh(head,skinGeometry,owlCloth('owl-continuous-cloth',0xffffff,true));
  owlPlumage(skin,{count:22000,length:.011,face:true});
  const faceSurface=(x,y)=>front(bodySdf,x,y);
  for(const side of [-1,1])owlEye(head,bodySdf,side*.052,.105,.0235,faceSurface);

  const bz=faceSurface(0,.070),beakSdf=(x,y,z)=>{
    const t=THREE.MathUtils.clamp((.095-y)/.049,0,1),width=.0105*(1-t*.60);
    return superEllipsoid(x,y-.070,z-(bz+.002+Math.sin(t*Math.PI)*.005),width,.025,.008,1.65);
  };
  mesh(head,sculpt('owl-beak-reference-v12',beakSdf,[0,.070,bz+.005],.070,36),fabric(0x35372f,true)).castShadow=false;
  const ivory=owlCloth('owl-wing-cloth',0xf3f0e5);
  for(const side of [-1,1]) {
    const wingRoot=group(head,[side*.139,-.045,-.001]);wingRoot.rotation.set(-.09,-side*.25,side*.16);
    const wingSdf=(x,y,z)=>{
      let d=ellipsoid(x,y,z,.044,.075,.037);
      for(let i=0;i<3;i++)d=smoothMin(d,ellipsoid(x-(i-1)*.013,y+.034+i*.007,z-.025,.016,.040-i*.003,.017),.009);
      return d;
    };
    const geometry=sculpt('owl-wing-reference-v12',wingSdf,[0,-.007,0],.20,48);
    const wing=mesh(wingRoot,geometry,ivory);
    const wingDye=(x,y,z,color)=>{
      color.set(0xf3f0e5);
      const fleck=Math.max(Math.exp(-(((x+.014)/.007)**2+((y-.022)/.004)**2)*2.3),Math.exp(-(((x-.010)/.008)**2+((y+.015)/.004)**2)*2.2),Math.exp(-(((x+.005)/.007)**2+((y+.047)/.004)**2)*2.4));
      return color.lerp(new THREE.Color(0x525a4d),fleck*THREE.MathUtils.smoothstep(z,.005,.023)*.80);
    };
    owlPlumage(wing,{count:2600,length:.011,dye:wingDye,seed:3902+(side+1)*113});
    const foot=mesh(root,new THREE.SphereGeometry(1,24,16),owlCloth('owl-charcoal-feet',0x56554f),[side*.047,.018,.024],[0,side*.10,0],[.025,.017,.030]);
    owlPlumage(foot,{count:650,length:.006,dye:(x,y,z,color)=>color.set(0x56554f),seed:915+(side+1)*19});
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
